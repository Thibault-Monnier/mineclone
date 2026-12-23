import {
  createMat4,
  identityMat4,
  multiplyMat4,
  rotateXMat4,
  rotateZMat4,
  scaleMat4,
  translateMat4,
  Mat4,
  clamp,
  floorMod,
  lerp,
} from '../math/math';
import { hashCoord2D } from '../math/noise';
import { DimensionId } from '../world/Chunk';
import {
  CELESTIAL_FRAG,
  CELESTIAL_VERT,
  CLOUD_FRAG,
  CLOUD_VERT,
  SKY_FRAG,
  SKY_VERT,
} from './Shaders';

export type WeatherType = 'clear' | 'rain' | 'thunder';

export interface SkyLightingState {
  skyLightLevel: number;
  skyLightTint: [number, number, number];
  fogColor: [number, number, number];
  fogBlend: number;
  zenithColor: [number, number, number];
  horizonColor: [number, number, number];
  ambientFloor: number;
  sunDir: [number, number, number];
  sunGlow: number;
  starAlpha: number;
  moonPhase: number;
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(`Shader error: ${gl.getShaderInfoLog(s)}`);
  }
  return s;
}

export function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return prog;
}

const UNIFORM_LOCATION_CACHE = new WeakMap<WebGLProgram, Map<string, WebGLUniformLocation | null>>();

function getCachedUniformLocation(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  name: string
): WebGLUniformLocation | null {
  let locations = UNIFORM_LOCATION_CACHE.get(program);
  if (!locations) {
    locations = new Map();
    UNIFORM_LOCATION_CACHE.set(program, locations);
  }
  if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
  return locations.get(name) ?? null;
}

export class SkyRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly skyProg: WebGLProgram;
  private readonly skyVao: WebGLVertexArrayObject;
  private readonly skyVbo: WebGLBuffer;
  private readonly celProg: WebGLProgram;
  private readonly celVao: WebGLVertexArrayObject;
  private readonly celVbo: WebGLBuffer;
  private readonly cloudProg: WebGLProgram;
  private readonly cloudVao: WebGLVertexArrayObject;
  private readonly cloudVbo: WebGLBuffer;
  private readonly cloudVertCount: number;
  private readonly rainProg: WebGLProgram;
  private readonly rainVao: WebGLVertexArrayObject;
  private readonly rainVbo: WebGLBuffer;
  private readonly rainVertices = new Float32Array(450 * 18);

  private readonly tmpMat = createMat4();
  private readonly tmpMat2 = createMat4();

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.skyProg = createProgram(gl, SKY_VERT, SKY_FRAG);
    this.celProg = createProgram(gl, CELESTIAL_VERT, CELESTIAL_FRAG);
    this.cloudProg = createProgram(gl, CLOUD_VERT, CLOUD_FRAG);
    this.rainProg = createProgram(
      gl,
      `#version 300 es
       precision highp float;
       layout(location = 0) in vec3 a_pos;
       uniform mat4 u_viewProj;
       uniform vec3 u_cameraPos;
       out float v_dist;
       void main() {
         gl_Position = u_viewProj * vec4(a_pos, 1.0);
         v_dist = length(a_pos - u_cameraPos);
       }`,
      `#version 300 es
       precision highp float;
       uniform vec4 u_color;
       uniform vec3 u_fogColor;
       uniform float u_fogStart;
       uniform float u_fogEnd;
       in float v_dist;
       out vec4 fragColor;
       void main() {
         float fog = clamp((v_dist - u_fogStart) / max(u_fogEnd - u_fogStart, 1.0), 0.0, 1.0);
         fragColor = vec4(mix(u_color.rgb, u_fogColor, fog * fog), u_color.a * (1.0 - fog * 0.8));
       }`
    );

    // Skybox unit cube
    const skyVerts = new Float32Array([
      -1,-1,-1,  1,-1,-1,  1, 1,-1,  1, 1,-1, -1, 1,-1, -1,-1,-1,
      -1,-1, 1,  1,-1, 1,  1, 1, 1,  1, 1, 1, -1, 1, 1, -1,-1, 1,
      -1, 1, 1, -1, 1,-1, -1,-1,-1, -1,-1,-1, -1,-1, 1, -1, 1, 1,
       1, 1, 1,  1, 1,-1,  1,-1,-1,  1,-1,-1,  1,-1, 1,  1, 1, 1,
      -1,-1,-1,  1,-1,-1,  1,-1, 1,  1,-1, 1, -1,-1, 1, -1,-1,-1,
      -1, 1,-1,  1, 1,-1,  1, 1, 1,  1, 1, 1, -1, 1, 1, -1, 1,-1,
    ]);
    this.skyVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.skyVao);
    this.skyVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyVbo);
    gl.bufferData(gl.ARRAY_BUFFER, skyVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    // Celestial quad
    const celVerts = new Float32Array([
      -1, -1, 0, 0, 0,
       1, -1, 0, 1, 0,
       1,  1, 0, 1, 1,
      -1, -1, 0, 0, 0,
       1,  1, 0, 1, 1,
      -1,  1, 0, 0, 1,
    ]);
    this.celVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.celVao);
    this.celVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.celVbo);
    gl.bufferData(gl.ARRAY_BUFFER, celVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);

    // Procedural blocky 3D clouds
    const cloudVerts: number[] = [];
    const grid = 28;
    const cell = 12;
    const h = 4;
    const isCloud = (gx: number, gz: number) => ((hashCoord2D(717, gx, gz) & 7) < 3) && Math.sin(gx * 0.35) + Math.cos(gz * 0.35) > -0.25;

    const pushBoxFace = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, nx: number, ny: number, nz: number) => {
      const add = (x: number, y: number, z: number) => cloudVerts.push(x, y, z, nx, ny, nz);
      if (ny > 0) {
        add(x0, y1, z0); add(x0, y1, z1); add(x1, y1, z1);
        add(x0, y1, z0); add(x1, y1, z1); add(x1, y1, z0);
      } else if (ny < 0) {
        add(x0, y0, z1); add(x0, y0, z0); add(x1, y0, z0);
        add(x0, y0, z1); add(x1, y0, z0); add(x1, y0, z1);
      } else if (nz < 0) {
        add(x1, y1, z0); add(x1, y0, z0); add(x0, y0, z0);
        add(x1, y1, z0); add(x0, y0, z0); add(x0, y1, z0);
      } else if (nz > 0) {
        add(x0, y1, z1); add(x0, y0, z1); add(x1, y0, z1);
        add(x0, y1, z1); add(x1, y0, z1); add(x1, y1, z1);
      } else if (nx < 0) {
        add(x0, y1, z0); add(x0, y0, z0); add(x0, y0, z1);
        add(x0, y1, z0); add(x0, y0, z1); add(x0, y1, z1);
      } else {
        add(x1, y1, z1); add(x1, y0, z1); add(x1, y0, z0);
        add(x1, y1, z1); add(x1, y0, z0); add(x1, y1, z0);
      }
    };

    for (let gz = -grid; gz < grid; gz++) {
      for (let gx = -grid; gx < grid; gx++) {
        if (!isCloud(gx, gz)) continue;
        const x0 = gx * cell, x1 = x0 + cell;
        const z0 = gz * cell, z1 = z0 + cell;
        pushBoxFace(x0, 0, z0, x1, h, z1, 0, 1, 0);
        pushBoxFace(x0, 0, z0, x1, h, z1, 0, -1, 0);
        if (!isCloud(gx, gz - 1)) pushBoxFace(x0, 0, z0, x1, h, z1, 0, 0, -1);
        if (!isCloud(gx, gz + 1)) pushBoxFace(x0, 0, z0, x1, h, z1, 0, 0, 1);
        if (!isCloud(gx - 1, gz)) pushBoxFace(x0, 0, z0, x1, h, z1, -1, 0, 0);
        if (!isCloud(gx + 1, gz)) pushBoxFace(x0, 0, z0, x1, h, z1, 1, 0, 0);
      }
    }

    this.cloudVertCount = cloudVerts.length / 6;
    this.cloudVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.cloudVao);
    this.cloudVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cloudVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cloudVerts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);

    this.rainVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.rainVao);
    this.rainVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.rainVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.rainVertices.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  computeSkyState(
    timeOfDayTicks: number,
    dimension: DimensionId,
    weather: WeatherType,
    lightningFlash: number,
    inWater: boolean,
    inLava: boolean
  ): SkyLightingState {
    if (inLava) {
      return {
        skyLightLevel: 0.25,
        skyLightTint: [1, 0.5, 0.2],
        fogColor: [0.6, 0.14, 0.02],
        fogBlend: 0.95,
        zenithColor: [0.55, 0.12, 0.02],
        horizonColor: [0.65, 0.18, 0.03],
        ambientFloor: 0.35,
        sunDir: [0, 1, 0],
        sunGlow: 0,
        starAlpha: 0,
        moonPhase: 0,
      };
    }

    if (dimension === 'nether') {
      return {
        skyLightLevel: 0.0,
        skyLightTint: [0.35, 0.15, 0.12],
        fogColor: [0.22, 0.045, 0.04],
        fogBlend: 0,
        zenithColor: [0.16, 0.025, 0.025],
        horizonColor: [0.25, 0.055, 0.045],
        ambientFloor: 0.22,
        sunDir: [0, 1, 0],
        sunGlow: 0,
        starAlpha: 0,
        moonPhase: 0,
      };
    }

    // Overworld 24000 ticks: 0=sunrise(6am), 6000=noon, 12000=sunset, 18000=midnight
    const dayTick = ((timeOfDayTicks % 24000) + 24000) % 24000;
    const angle = (dayTick / 24000) * Math.PI * 2;
    const sunY = Math.sin(angle);
    const sunX = Math.cos(angle);
    const sunDir: [number, number, number] = [sunX, sunY, 0];

    const daylight = clamp(sunY * 1.8 + 0.35, 0, 1);
    const rainDim = weather === 'clear' ? 1.0 : weather === 'rain' ? 0.65 : 0.45;
    const skyLightLevel = clamp(lerp(0.16, 1.0, daylight) * rainDim + lightningFlash * 0.7, 0.14, 1.2);

    // Sunset/sunrise band
    const sunGlow = clamp(1.0 - Math.abs(sunY) * 3.8, 0, 1) * (weather === 'clear' ? 1 : 0.35);
    const starAlpha = clamp((-sunY - 0.1) * 2.2, 0, 0.95) * (weather === 'clear' ? 1 : 0);

    let zenith: [number, number, number] = [
      lerp(0.025, 0.38, daylight),
      lerp(0.035, 0.62, daylight),
      lerp(0.085, 0.99, daylight),
    ];
    let horizon: [number, number, number] = [
      lerp(0.045, 0.71, daylight),
      lerp(0.06, 0.83, daylight),
      lerp(0.12, 0.99, daylight),
    ];

    if (weather !== 'clear') {
      const gray = weather === 'thunder' ? 0.25 : 0.45;
      zenith = [lerp(zenith[0], gray * 0.75, 0.65), lerp(zenith[1], gray * 0.8, 0.65), lerp(zenith[2], gray * 0.92, 0.65)];
      horizon = [lerp(horizon[0], gray * 0.85, 0.7), lerp(horizon[1], gray * 0.88, 0.7), lerp(horizon[2], gray * 0.95, 0.7)];
    }

    if (lightningFlash > 0.01) {
      zenith = [clamp(zenith[0] + lightningFlash * 0.6, 0, 1), clamp(zenith[1] + lightningFlash * 0.6, 0, 1), clamp(zenith[2] + lightningFlash * 0.7, 0, 1)];
      horizon = [clamp(horizon[0] + lightningFlash * 0.5, 0, 1), clamp(horizon[1] + lightningFlash * 0.5, 0, 1), clamp(horizon[2] + lightningFlash * 0.6, 0, 1)];
    }

    const skyLightTint: [number, number, number] = [
      lerp(0.62, 1.0, daylight) + sunGlow * 0.15,
      lerp(0.7, 0.99, daylight) - sunGlow * 0.08,
      lerp(0.95, 0.97, daylight) - sunGlow * 0.18,
    ];

    let fogColor: [number, number, number] = [...horizon];
    let fogBlend = 0;
    if (inWater) {
      fogColor = [0.07, 0.22, 0.48];
      fogBlend = 0.92;
    }

    const dayNumber = Math.floor(timeOfDayTicks / 24000);
    const moonPhase = floorMod(dayNumber, 8) / 8;

    return {
      skyLightLevel,
      skyLightTint,
      fogColor,
      fogBlend,
      zenithColor: zenith,
      horizonColor: horizon,
      ambientFloor: 0.045,
      sunDir,
      sunGlow,
      starAlpha,
      moonPhase,
    };
  }

  renderSkyAndCelestial(
    viewProjNoTrans: Mat4,
    proj: Mat4,
    viewNoTrans: Mat4,
    timeOfDayTicks: number,
    timeSec: number,
    state: SkyLightingState,
    dimension: DimensionId,
    weather: WeatherType
  ): void {
    const gl = this.gl;
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);

    const dayTick = ((timeOfDayTicks % 24000) + 24000) % 24000;
    const angle = (dayTick / 24000) * Math.PI * 2;

    // 1. Sky Dome
    gl.useProgram(this.skyProg);
    gl.uniformMatrix4fv(getCachedUniformLocation(gl, this.skyProg, 'u_viewProjNoTrans'), false, viewProjNoTrans);
    gl.uniform3fv(getCachedUniformLocation(gl, this.skyProg, 'u_zenithColor'), state.zenithColor);
    gl.uniform3fv(getCachedUniformLocation(gl, this.skyProg, 'u_horizonColor'), state.horizonColor);
    gl.uniform3fv(getCachedUniformLocation(gl, this.skyProg, 'u_sunDir'), state.sunDir);
    gl.uniform1f(getCachedUniformLocation(gl, this.skyProg, 'u_sunGlow'), state.sunGlow);
    gl.uniform1f(getCachedUniformLocation(gl, this.skyProg, 'u_starAlpha'), state.starAlpha);
    gl.uniform1f(getCachedUniformLocation(gl, this.skyProg, 'u_time'), timeSec);
    gl.uniform3fv(getCachedUniformLocation(gl, this.skyProg, 'u_fogColor'), state.fogColor);
    gl.uniform1f(getCachedUniformLocation(gl, this.skyProg, 'u_fogBlend'), state.fogBlend);
    const dayTickForStars = ((timeOfDayTicks % 24000) + 24000) % 24000;
    gl.uniform1f(getCachedUniformLocation(gl, this.skyProg, 'u_starAngle'), dayTickForStars / 24000 * Math.PI * 2);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 36);

    // 2. Sun & Moon (Overworld, clear/light rain)
    if (dimension === 'overworld' && weather !== 'thunder' && state.fogBlend < 0.99) {
      const alpha = (weather === 'clear' ? 1.0 : 0.3) * (1 - state.fogBlend);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.celProg);
      gl.bindVertexArray(this.celVao);

      // Sun
      identityMat4(this.tmpMat);
      rotateZMat4(this.tmpMat, angle - Math.PI / 2);
      translateMat4(this.tmpMat, 0, 100, 0);
      rotateXMat4(this.tmpMat, Math.PI / 2);
      scaleMat4(this.tmpMat, 12, 12, 1);
      multiplyMat4(this.tmpMat2, viewNoTrans, this.tmpMat);
      multiplyMat4(this.tmpMat, proj, this.tmpMat2);

      gl.uniformMatrix4fv(getCachedUniformLocation(gl, this.celProg, 'u_mvp'), false, this.tmpMat);
      gl.uniform4f(getCachedUniformLocation(gl, this.celProg, 'u_color'), 1.0, 0.96, 0.78, alpha);
      gl.uniform1f(getCachedUniformLocation(gl, this.celProg, 'u_isMoon'), 0);
      gl.uniform1f(getCachedUniformLocation(gl, this.celProg, 'u_moonPhase'), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // Moon (opposite side)
      identityMat4(this.tmpMat);
      rotateZMat4(this.tmpMat, angle + Math.PI / 2);
      translateMat4(this.tmpMat, 0, 100, 0);
      rotateXMat4(this.tmpMat, Math.PI / 2);
      scaleMat4(this.tmpMat, 9.5, 9.5, 1);
      multiplyMat4(this.tmpMat2, viewNoTrans, this.tmpMat);
      multiplyMat4(this.tmpMat, proj, this.tmpMat2);

      gl.uniformMatrix4fv(getCachedUniformLocation(gl, this.celProg, 'u_mvp'), false, this.tmpMat);
      gl.uniform4f(getCachedUniformLocation(gl, this.celProg, 'u_color'), 0.92, 0.95, 1.0, alpha);
      gl.uniform1f(getCachedUniformLocation(gl, this.celProg, 'u_isMoon'), 1);
      gl.uniform1f(getCachedUniformLocation(gl, this.celProg, 'u_moonPhase'), state.moonPhase);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disable(gl.BLEND);
    }

    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }

  renderClouds(
    viewProj: Mat4,
    camX: number,
    camY: number,
    camZ: number,
    timeSec: number,
    state: SkyLightingState,
    dimension: DimensionId,
    fogStart = 120,
    fogEnd = 300
  ): void {
    if (dimension !== 'overworld') return;
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);

    const cloudOffsetX = camX - timeSec * 1.4;
    const cloudOffsetZ = camZ;

    gl.useProgram(this.cloudProg);
    gl.uniformMatrix4fv(getCachedUniformLocation(gl, this.cloudProg, 'u_viewProj'), false, viewProj);
    gl.uniform3f(getCachedUniformLocation(gl, this.cloudProg, 'u_offset'), cloudOffsetX, 162, cloudOffsetZ);
    gl.uniform3f(getCachedUniformLocation(gl, this.cloudProg, 'u_cameraPos'), camX, camY, camZ);
    const c = clamp(state.skyLightLevel, 0.22, 1.0);
    gl.uniform3f(getCachedUniformLocation(gl, this.cloudProg, 'u_cloudColor'), c, c * 0.99, c * 0.98);
    gl.uniform3fv(getCachedUniformLocation(gl, this.cloudProg, 'u_fogColor'), state.fogColor);
    gl.uniform1f(getCachedUniformLocation(gl, this.cloudProg, 'u_fogStart'), fogStart);
    gl.uniform1f(getCachedUniformLocation(gl, this.cloudProg, 'u_fogEnd'), fogEnd);

    gl.bindVertexArray(this.cloudVao);
    gl.drawArrays(gl.TRIANGLES, 0, this.cloudVertCount);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  renderWeather(
    viewProj: Mat4,
    camX: number, camY: number, camZ: number,
    timeSec: number,
    weather: WeatherType,
    isSnowyBiome: boolean,
    dimension: DimensionId,
    getHeightAt?: (wx: number, wz: number) => number,
    fogStart = 60,
    fogEnd = 160,
    fogColor: [number, number, number] = [0.6, 0.7, 0.8]
  ): void {
    if (weather === 'clear' || dimension !== 'overworld') return;
    const gl = this.gl;

    const count = weather === 'thunder' ? 450 : 280;
    const verts = this.rainVertices;
    const speed = isSnowyBiome ? 3.2 : 18.0;
    const lenY = isSnowyBiome ? 0.12 : 0.65;
    const drift = isSnowyBiome ? 0.6 : 0.08;
    const weatherLayer = Math.floor(camY / 16) * 16;
    let outCount = 0;

    for (let i = 0; i < count; i++) {
      const rx = ((i * 73856093) & 1023) / 1024 - 0.5;
      const rz = ((i * 19349663) & 1023) / 1024 - 0.5;
      const phase = ((i * 83492791) & 1023) / 1024;
      const x = camX + rx * 28 + Math.sin(timeSec * 1.5 + i) * drift;
      const z = camZ + rz * 28 + Math.cos(timeSec * 1.2 + i) * drift;
      const yCycle = ((phase * 22 - timeSec * speed) % 22 + 22) % 22;
      const y = weatherLayer + 8 + yCycle;
      if (getHeightAt && y < getHeightAt(Math.floor(x), Math.floor(z))) continue;
      const width = isSnowyBiome ? 0.045 : 0.012;
      const x0 = x - width;
      const x1 = x + width;
      const y1 = y - lenY;
      const z1 = z + (isSnowyBiome ? 0.04 : 0.02);
      const o = outCount * 18;
      verts[o] = x0; verts[o + 1] = y; verts[o + 2] = z;
      verts[o + 3] = x0; verts[o + 4] = y1; verts[o + 5] = z1;
      verts[o + 6] = x1; verts[o + 7] = y1; verts[o + 8] = z1;
      verts[o + 9] = x0; verts[o + 10] = y; verts[o + 11] = z;
      verts[o + 12] = x1; verts[o + 13] = y1; verts[o + 14] = z1;
      verts[o + 15] = x1; verts[o + 16] = y; verts[o + 17] = z;
      outCount++;
    }
    if (outCount === 0) return;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.rainProg);
    gl.uniformMatrix4fv(getCachedUniformLocation(gl, this.rainProg, 'u_viewProj'), false, viewProj);
    gl.uniform3f(getCachedUniformLocation(gl, this.rainProg, 'u_cameraPos'), camX, camY, camZ);
    gl.uniform3fv(getCachedUniformLocation(gl, this.rainProg, 'u_fogColor'), fogColor);
    gl.uniform1f(getCachedUniformLocation(gl, this.rainProg, 'u_fogStart'), fogStart);
    gl.uniform1f(getCachedUniformLocation(gl, this.rainProg, 'u_fogEnd'), fogEnd);
    if (isSnowyBiome) {
      gl.uniform4f(getCachedUniformLocation(gl, this.rainProg, 'u_color'), 0.94, 0.97, 1.0, 0.85);
    } else {
      gl.uniform4f(getCachedUniformLocation(gl, this.rainProg, 'u_color'), 0.55, 0.72, 0.96, 0.55);
    }

    gl.bindVertexArray(this.rainVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.rainVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts, 0, outCount * 18);
    gl.drawArrays(gl.TRIANGLES, 0, outCount * 6);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.skyProg);
    gl.deleteProgram(this.celProg);
    gl.deleteProgram(this.cloudProg);
    gl.deleteProgram(this.rainProg);
    gl.deleteVertexArray(this.skyVao);
    gl.deleteBuffer(this.skyVbo);
    gl.deleteVertexArray(this.celVao);
    gl.deleteBuffer(this.celVbo);
    gl.deleteVertexArray(this.cloudVao);
    gl.deleteBuffer(this.cloudVbo);
    gl.deleteVertexArray(this.rainVao);
    gl.deleteBuffer(this.rainVbo);
  }
}
