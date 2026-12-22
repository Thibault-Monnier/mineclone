import {
  AABB,
  Frustum,
  createMat4,
  identityMat4,
  lookAtMat4,
  multiplyMat4,
  perspectiveMat4,
  rotateZMat4,
} from '../math/math';
import { TexId } from '../textures/TexIds';
import { TEX_SIZE, TextureAtlas } from '../textures/TextureAtlas';
import { DimensionId, SUBCHUNK_COUNT, SUBCHUNK_H } from '../world/Chunk';
import { RenderableEntity } from '../entities/EntityTypes';
import { SubChunkMeshBuffers } from './ChunkMesher';
import { EntityRenderer } from './EntityRenderer';
import { ParticleSystem } from './ParticleSystem';
import { LINE_FRAG, LINE_VERT, TERRAIN_FRAG, TERRAIN_VERT } from './Shaders';
import { SkyLightingState, SkyRenderer, WeatherType, createProgram } from './SkyRenderer';

interface GpuPassMesh {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  quadCount: number;
}

interface SubChunkGpuSlot {
  cx: number;
  sy: number;
  cz: number;
  opaque: GpuPassMesh | null;
  cutout: GpuPassMesh | null;
  translucent: GpuPassMesh | null;
}

export interface RenderOptions {
  fovDeg: number;
  renderDistanceChunks: number;
  fancyGraphics: boolean;
  smoothLighting: boolean;
  clouds: boolean;
  showChunkBorders: boolean;
}

export interface FrameStats {
  drawCalls: number;
  visibleSubChunks: number;
  skyState: SkyLightingState;
}

const MAX_QUADS_PER_SUBCHUNK = 32768;

interface VisibleSlot {
  slot: SubChunkGpuSlot;
  distSq: number;
}

function compareVisibleSlots(a: VisibleSlot, b: VisibleSlot): number {
  return b.distSq - a.distSq;
}

const BREAK_FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray u_textures;
uniform float u_stageTex;
in vec2 v_uv;
out vec4 fragColor;
void main() {
  vec4 t = texture(u_textures, vec3(v_uv, u_stageTex));
  if (t.a < 0.05) discard;
  fragColor = t;
}
`;

const BREAK_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec2 a_uv;
uniform mat4 u_mvp;
out vec2 v_uv;
void main() {
  gl_Position = u_mvp * vec4(a_pos, 1.0);
  v_uv = a_uv;
}
`;

export class WebGLRenderer {
  readonly gl: WebGL2RenderingContext;
  readonly atlas: TextureAtlas;
  readonly sky: SkyRenderer;
  readonly particles: ParticleSystem;
  readonly entities: EntityRenderer;

  private readonly texArray: WebGLTexture;
  private readonly sharedIbo: WebGLBuffer;
  private readonly terrainProg: WebGLProgram;
  private readonly lineProg: WebGLProgram;
  private readonly lineMvpLoc: WebGLUniformLocation | null;
  private readonly lineColorLoc: WebGLUniformLocation | null;
  private readonly lineVao: WebGLVertexArrayObject;
  private readonly lineVbo: WebGLBuffer;
  private readonly lineData = new Float32Array(65536);
  private lineDataFloats = 0;
  private readonly breakProg: WebGLProgram;
  private readonly breakVao: WebGLVertexArrayObject;
  private readonly breakVbo: WebGLBuffer;
  private readonly breakTextureLoc: WebGLUniformLocation | null;
  private readonly breakMvpLoc: WebGLUniformLocation | null;
  private readonly breakStageLoc: WebGLUniformLocation | null;

  private readonly subChunkSlots = new Map<string, SubChunkGpuSlot>();
  private readonly visibleSlots: VisibleSlot[] = [];
  private readonly particleCamPos: [number, number, number] = [0, 0, 0];
  private readonly particleRight: [number, number, number] = [0, 0, 0];
  private readonly particleUp: [number, number, number] = [0, 0, 0];
  private readonly frustum = new Frustum();
  private sharedIboCapacity = MAX_QUADS_PER_SUBCHUNK;

  // Cached terrain uniforms
  private readonly uLoc: Record<string, WebGLUniformLocation | null> = {};

  private readonly projMat = createMat4();
  private readonly viewMat = createMat4();
  private readonly rollMat = createMat4();
  private readonly rolledViewMat = createMat4();
  private readonly viewNoTransMat = createMat4();
  private readonly viewProjMat = createMat4();
  private readonly viewProjNoTransMat = createMat4();
  private readonly breakModelMat = createMat4();
  private readonly breakMvpMat = createMat4();
  private lastAnimTick = -1;

  constructor(
    canvas: HTMLCanvasElement,
    itemIconProvider: ((itemId: number) => HTMLCanvasElement | null) | null = null
  ) {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 is not supported in this browser.');
    }
    this.gl = gl;
    this.atlas = new TextureAtlas();

    // 1. Build TEXTURE_2D_ARRAY
    this.texArray = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texArray);
    const flat = this.atlas.buildFlatArray();
    gl.texImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      gl.RGBA,
      TEX_SIZE,
      TEX_SIZE,
      TexId.Count,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      flat
    );
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, 3);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);

    // 2. Shared Quad IBO
    const indices = new Uint32Array(MAX_QUADS_PER_SUBCHUNK * 6);
    for (let q = 0; q < MAX_QUADS_PER_SUBCHUNK; q++) {
      const v = q * 4;
      const i = q * 6;
      indices[i] = v;
      indices[i + 1] = v + 1;
      indices[i + 2] = v + 2;
      indices[i + 3] = v;
      indices[i + 4] = v + 2;
      indices[i + 5] = v + 3;
    }
    this.sharedIbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.sharedIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    // 3. Programs
    this.terrainProg = createProgram(gl, TERRAIN_VERT, TERRAIN_FRAG);
    for (const name of [
      'u_viewProj', 'u_chunkOffset', 'u_cameraPos', 'u_time', 'u_fancyGraphics', 'u_smoothLighting',
      'u_textures', 'u_alphaCutoff', 'u_skyLightLevel', 'u_skyLightTint',
      'u_fogColor', 'u_fogStart', 'u_fogEnd', 'u_ambientFloor',
    ]) {
      this.uLoc[name] = gl.getUniformLocation(this.terrainProg, name);
    }

    this.lineProg = createProgram(gl, LINE_VERT, LINE_FRAG);
    this.lineMvpLoc = gl.getUniformLocation(this.lineProg, 'u_mvp');
    this.lineColorLoc = gl.getUniformLocation(this.lineProg, 'u_color');
    this.lineVao = gl.createVertexArray()!;
    this.lineVbo = gl.createBuffer()!;
    gl.bindVertexArray(this.lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.lineData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    // Break crack cube VAO
    this.breakProg = createProgram(gl, BREAK_VERT, BREAK_FRAG);
    this.breakTextureLoc = gl.getUniformLocation(this.breakProg, 'u_textures');
    this.breakMvpLoc = gl.getUniformLocation(this.breakProg, 'u_mvp');
    this.breakStageLoc = gl.getUniformLocation(this.breakProg, 'u_stageTex');
    const e = 0.002;
    const min = -e, max = 1 + e;
    const bv = new Float32Array([
      min, max, min, 0, 0,  min, max, max, 0, 1,  max, max, max, 1, 1,
      min, max, min, 0, 0,  max, max, max, 1, 1,  max, max, min, 1, 0,
      min, min, max, 0, 1,  min, min, min, 0, 0,  max, min, min, 1, 0,
      min, min, max, 0, 1,  max, min, min, 1, 0,  max, min, max, 1, 1,
      max, max, min, 0, 0,  max, min, min, 0, 1,  min, min, min, 1, 1,
      max, max, min, 0, 0,  min, min, min, 1, 1,  min, max, min, 1, 0,
      min, max, max, 0, 0,  min, min, max, 0, 1,  max, min, max, 1, 1,
      min, max, max, 0, 0,  max, min, max, 1, 1,  max, max, max, 1, 0,
      min, max, min, 0, 0,  min, min, min, 0, 1,  min, min, max, 1, 1,
      min, max, min, 0, 0,  min, min, max, 1, 1,  min, max, max, 1, 0,
      max, max, max, 0, 0,  max, min, max, 0, 1,  max, min, min, 1, 1,
      max, max, max, 0, 0,  max, min, min, 1, 1,  max, max, min, 1, 0,
    ]);
    this.breakVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.breakVao);
    this.breakVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.breakVbo);
    gl.bufferData(gl.ARRAY_BUFFER, bv, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);

    gl.bindVertexArray(null);

    this.sky = new SkyRenderer(gl);
    this.particles = new ParticleSystem();
    this.particles.initGL(gl);
    this.entities = new EntityRenderer(gl, itemIconProvider);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
  }

  private subKey(cx: number, sy: number, cz: number): string {
    return `${cx},${sy},${cz}`;
  }

  private createPassMesh(buf: Uint32Array): GpuPassMesh | null {
    if (buf.length === 0) return null;
    const gl = this.gl;
    const vertCount = buf.length / 3;
    const quadCount = Math.floor(vertCount / 4);
    if (quadCount <= 0) return null;
    this.ensureSharedIndexCapacity(quadCount);

    const vao = gl.createVertexArray()!;
    const vbo = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.sharedIbo);

    gl.enableVertexAttribArray(0);
    gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 12, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 12, 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribIPointer(2, 1, gl.UNSIGNED_INT, 12, 8);

    gl.bindVertexArray(null);
    return { vao, vbo, quadCount };
  }

  private ensureSharedIndexCapacity(requiredQuads: number): void {
    if (requiredQuads <= this.sharedIboCapacity) return;
    const gl = this.gl;
    while (this.sharedIboCapacity < requiredQuads) this.sharedIboCapacity *= 2;
    const indices = new Uint32Array(this.sharedIboCapacity * 6);
    for (let quad = 0; quad < this.sharedIboCapacity; quad++) {
      const vertex = quad * 4;
      const index = quad * 6;
      indices[index] = vertex;
      indices[index + 1] = vertex + 1;
      indices[index + 2] = vertex + 2;
      indices[index + 3] = vertex;
      indices[index + 4] = vertex + 2;
      indices[index + 5] = vertex + 3;
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.sharedIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  }

  private pushLineSegment(ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    if (this.lineDataFloats + 6 > this.lineData.length) return;
    const data = this.lineData;
    let offset = this.lineDataFloats;
    data[offset++] = ax;
    data[offset++] = ay;
    data[offset++] = az;
    data[offset++] = bx;
    data[offset++] = by;
    data[offset++] = bz;
    this.lineDataFloats = offset;
  }

  private drawLineData(color: [number, number, number, number]): void {
    if (this.lineDataFloats === 0) return;
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(this.lineProg);
    gl.uniformMatrix4fv(this.lineMvpLoc, false, this.viewProjMat);
    gl.uniform4f(this.lineColorLoc, color[0], color[1], color[2], color[3]);
    gl.bindVertexArray(this.lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.lineData, 0, this.lineDataFloats);
    gl.drawArrays(gl.LINES, 0, this.lineDataFloats / 3);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  private freePassMesh(mesh: GpuPassMesh | null): void {
    if (!mesh) return;
    this.gl.deleteVertexArray(mesh.vao);
    this.gl.deleteBuffer(mesh.vbo);
  }

  uploadSubChunkMesh(cx: number, sy: number, cz: number, mesh: SubChunkMeshBuffers): void {
    const key = this.subKey(cx, sy, cz);
    const old = this.subChunkSlots.get(key);
    if (old) {
      this.freePassMesh(old.opaque);
      this.freePassMesh(old.cutout);
      this.freePassMesh(old.translucent);
    }

    const opaque = this.createPassMesh(mesh.opaque);
    const cutout = this.createPassMesh(mesh.cutout);
    const translucent = this.createPassMesh(mesh.translucent);

    if (!opaque && !cutout && !translucent) {
      this.subChunkSlots.delete(key);
      return;
    }

    this.subChunkSlots.set(key, { cx, sy, cz, opaque, cutout, translucent });
  }

  unloadChunkMeshes(cx: number, cz: number): void {
    for (let sy = 0; sy < SUBCHUNK_COUNT; sy++) {
      const key = this.subKey(cx, sy, cz);
      const slot = this.subChunkSlots.get(key);
      if (slot) {
        this.freePassMesh(slot.opaque);
        this.freePassMesh(slot.cutout);
        this.freePassMesh(slot.translucent);
        this.subChunkSlots.delete(key);
      }
    }
  }

  clearAllMeshes(): void {
    this.subChunkSlots.forEach((slot) => {
      this.freePassMesh(slot.opaque);
      this.freePassMesh(slot.cutout);
      this.freePassMesh(slot.translucent);
    });
    this.subChunkSlots.clear();
  }

  dispose(): void {
    this.clearAllMeshes();
    this.sky.dispose();
    this.particles.dispose();
    this.entities.dispose();
    const gl = this.gl;
    gl.deleteTexture(this.texArray);
    gl.deleteBuffer(this.sharedIbo);
    gl.deleteProgram(this.terrainProg);
    gl.deleteProgram(this.lineProg);
    gl.deleteVertexArray(this.lineVao);
    gl.deleteBuffer(this.lineVbo);
    gl.deleteProgram(this.breakProg);
    gl.deleteVertexArray(this.breakVao);
    gl.deleteBuffer(this.breakVbo);
  }

  private updateAnimatedTextures(timeSec: number): void {
    const animTick = Math.floor(timeSec * 8);
    if (animTick === this.lastAnimTick) return;
    this.lastAnimTick = animTick;
    this.atlas.updateAnimated(timeSec);

    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texArray);
    for (const tid of [TexId.WaterStill, TexId.WaterFlow, TexId.LavaStill, TexId.LavaFlow, TexId.NetherPortal, TexId.Fire]) {
      gl.texSubImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        0,
        0,
        tid,
        TEX_SIZE,
        TEX_SIZE,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        this.atlas.getLayer(tid)
      );
    }
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }

  renderFrame(params: {
    width: number;
    height: number;
    camX: number;
    camY: number;
    camZ: number;
    yaw: number;
    pitch: number;
    rollOffset: number;
    timeSec: number;
    timeOfDayTicks: number;
    dimension: DimensionId;
    weather: WeatherType;
    lightningFlash: number;
    inWater: boolean;
    inLava: boolean;
    isSnowyBiome: boolean;
    options: RenderOptions;
    entities: readonly RenderableEntity[];
    playerAvatar: {
      x: number;
      y: number;
      z: number;
      yaw: number;
      walkBob: number;
      armor: readonly number[];
    } | null;
    alpha: number;
    sampleLightAt: (x: number, y: number, z: number) => number;
    getHeightAt?: (wx: number, wz: number) => number;
    targetBlock: { wx: number; wy: number; wz: number; boxes: readonly AABB[]; breakStage: number } | null;
    heldItemId: number;
    swingProgress: number;
    walkBob: number;
    bowCharge: number;
    eatProgress: number;
    renderHand: boolean;
  }): FrameStats {
    const gl = this.gl;
    const { width, height, camX, camY, camZ, yaw, pitch, options } = params;

    if (gl.canvas.width !== width || gl.canvas.height !== height) {
      gl.canvas.width = width;
      gl.canvas.height = height;
    }
    gl.viewport(0, 0, width, height);

    this.updateAnimatedTextures(params.timeSec);

    const aspect = width / Math.max(1, height);
    const farDist = Math.max(128, options.renderDistanceChunks * 16 + 48);
    perspectiveMat4(this.projMat, (options.fovDeg * Math.PI) / 180, aspect, 0.1, farDist);

    const cosP = Math.cos(pitch);
    const dirX = -Math.sin(yaw) * cosP;
    const dirY = Math.sin(pitch);
    const dirZ = -Math.cos(yaw) * cosP;

    // Camera right & up vectors for particles: up = cross(right, fwd)
    const fwdLen = Math.hypot(dirX, dirY, dirZ) || 1;
    const fx = dirX / fwdLen, fy = dirY / fwdLen, fz = dirZ / fwdLen;
    let rx = -fz, rz = fx;
    const rLen = Math.hypot(rx, rz) || 1;
    rx /= rLen; rz /= rLen;
    const ux = -fy * rz;
    const uy = rz * fx - rx * fz;
    const uz = fy * rx;

    lookAtMat4(
      this.viewMat,
      camX, camY, camZ,
      camX + dirX, camY + dirY, camZ + dirZ,
      0, 1, 0
    );
    if (params.rollOffset !== 0) {
      identityMat4(this.rollMat);
      rotateZMat4(this.rollMat, params.rollOffset);
      multiplyMat4(this.rolledViewMat, this.rollMat, this.viewMat);
      this.viewMat.set(this.rolledViewMat);
    }
    multiplyMat4(this.viewProjMat, this.projMat, this.viewMat);

    // No-translation view for skybox
    lookAtMat4(this.viewNoTransMat, 0, 0, 0, dirX, dirY, dirZ, 0, 1, 0);
    multiplyMat4(this.viewProjNoTransMat, this.projMat, this.viewNoTransMat);

    this.frustum.extractFromMatrix(this.viewProjMat);

    const skyState = this.sky.computeSkyState(
      params.timeOfDayTicks,
      params.dimension,
      params.weather,
      params.lightningFlash,
      params.inWater,
      params.inLava
    );

    gl.clearColor(skyState.fogColor[0], skyState.fogColor[1], skyState.fogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Sky + Sun/Moon/Stars
    this.sky.renderSkyAndCelestial(
      this.viewProjNoTransMat,
      this.projMat,
      this.viewNoTransMat,
      params.timeOfDayTicks,
      params.timeSec,
      skyState,
      params.dimension,
      params.weather
    );

    // Collect frustum-visible subchunks within render distance
    const maxChunkDistSq = Math.pow(options.renderDistanceChunks * 16 + 16, 2);
    let visibleCount = 0;
    for (const slot of this.subChunkSlots.values()) {
      const wx0 = slot.cx * 16;
      const wy0 = slot.sy * SUBCHUNK_H;
      const wz0 = slot.cz * 16;
      const dx = wx0 + 8 - camX;
      const dz = wz0 + 8 - camZ;
      const distSq2D = dx * dx + dz * dz;
      if (distSq2D > maxChunkDistSq) continue;
      if (!this.frustum.intersectsAABB(wx0, wy0, wz0, wx0 + 16, wy0 + 16, wz0 + 16)) continue;
      const dy = wy0 + 8 - camY;
      const entry = this.visibleSlots[visibleCount];
      if (entry) {
        entry.slot = slot;
        entry.distSq = distSq2D + dy * dy;
      } else {
        this.visibleSlots.push({ slot, distSq: distSq2D + dy * dy });
      }
      visibleCount++;
    }
    this.visibleSlots.length = visibleCount;
    const visible = this.visibleSlots;

    const fogEnd = params.inLava ? 6 : params.inWater ? 26 : options.renderDistanceChunks * 16 - 4;
    const fogStart = params.inLava ? 1 : params.inWater ? 2 : fogEnd * 0.62;

    // 2. Terrain Passes
    gl.useProgram(this.terrainProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texArray);
    gl.uniform1i(this.uLoc.u_textures, 0);
    gl.uniformMatrix4fv(this.uLoc.u_viewProj, false, this.viewProjMat);
    gl.uniform3f(this.uLoc.u_cameraPos, camX, camY, camZ);
    gl.uniform1f(this.uLoc.u_time, params.timeSec);
    gl.uniform1f(this.uLoc.u_fancyGraphics, options.fancyGraphics ? 1 : 0);
    gl.uniform1f(this.uLoc.u_smoothLighting, options.smoothLighting ? 1 : 0);
    gl.uniform1f(this.uLoc.u_skyLightLevel, skyState.skyLightLevel);
    gl.uniform3fv(this.uLoc.u_skyLightTint, skyState.skyLightTint);
    gl.uniform3fv(this.uLoc.u_fogColor, skyState.fogColor);
    gl.uniform1f(this.uLoc.u_fogStart, fogStart);
    gl.uniform1f(this.uLoc.u_fogEnd, fogEnd);
    gl.uniform1f(this.uLoc.u_ambientFloor, skyState.ambientFloor);

    let drawCalls = 0;

    // Pass A: Opaque
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.uniform1f(this.uLoc.u_alphaCutoff, 0.0);
    for (const { slot } of visible) {
      if (!slot.opaque) continue;
      gl.uniform3f(this.uLoc.u_chunkOffset, slot.cx * 16, slot.sy * SUBCHUNK_H, slot.cz * 16);
      gl.bindVertexArray(slot.opaque.vao);
      gl.drawElements(gl.TRIANGLES, slot.opaque.quadCount * 6, gl.UNSIGNED_INT, 0);
      drawCalls++;
    }

    // Pass B: Cutout; meshes include both windings for cross-shaped plants.
    gl.enable(gl.CULL_FACE);
    gl.uniform1f(this.uLoc.u_alphaCutoff, 0.5);
    for (const { slot } of visible) {
      if (!slot.cutout) continue;
      gl.uniform3f(this.uLoc.u_chunkOffset, slot.cx * 16, slot.sy * SUBCHUNK_H, slot.cz * 16);
      gl.bindVertexArray(slot.cutout.vao);
      gl.drawElements(gl.TRIANGLES, slot.cutout.quadCount * 6, gl.UNSIGNED_INT, 0);
      drawCalls++;
    }
    gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(null);

    // 3. Clouds
    if (options.clouds) {
      const cloudFogEnd = Math.max(64, farDist * 0.9);
      const cloudFogStart = cloudFogEnd * 0.4;
      this.sky.renderClouds(this.viewProjMat, camX, camY, camZ, params.timeSec, skyState, params.dimension, cloudFogStart, cloudFogEnd);
    }

    // 4. Entities (mobs, items, arrows, TNT)
    this.particleCamPos[0] = camX;
    this.particleCamPos[1] = camY;
    this.particleCamPos[2] = camZ;
    this.particleRight[0] = rx;
    this.particleRight[1] = 0;
    this.particleRight[2] = rz;
    this.particleUp[0] = ux;
    this.particleUp[1] = uy;
    this.particleUp[2] = uz;
    this.entities.renderEntities(
      params.entities,
      params.alpha,
      params.timeSec,
      this.viewProjMat,
      this.texArray,
      params.sampleLightAt,
      skyState.fogColor,
      fogStart,
      fogEnd,
      [camX, camY, camZ]
    );
    if (params.playerAvatar) {
      const avatar = params.playerAvatar;
      this.entities.renderPlayer(
        avatar.x,
        avatar.y,
        avatar.z,
        avatar.yaw,
        avatar.walkBob,
        avatar.armor,
        this.viewProjMat,
        params.sampleLightAt(avatar.x, avatar.y + 0.9, avatar.z),
        skyState.fogColor,
        fogStart,
        fogEnd,
        [camX, camY, camZ]
      );
    }

    // 5. Pass C: Translucent (water, ice, nether portal) sorted back-to-front
    visible.sort(compareVisibleSlots);
    gl.useProgram(this.terrainProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texArray);
    gl.uniform1i(this.uLoc.u_textures, 0);
    gl.uniform1f(this.uLoc.u_alphaCutoff, 0.0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enable(gl.CULL_FACE);
    for (const { slot } of visible) {
      if (!slot.translucent) continue;
      gl.uniform3f(this.uLoc.u_chunkOffset, slot.cx * 16, slot.sy * SUBCHUNK_H, slot.cz * 16);
      gl.bindVertexArray(slot.translucent.vao);
      gl.drawElements(gl.TRIANGLES, slot.translucent.quadCount * 6, gl.UNSIGNED_INT, 0);
      drawCalls++;
    }
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);

    // 6. Particles & Weather
    const pLight = Math.max(0.2, Math.min(1.0, params.sampleLightAt(camX, camY, camZ)));
    this.particles.render(
      this.viewProjMat,
      this.particleRight,
      this.particleUp,
      this.texArray,
      this.particleCamPos,
      skyState.fogColor,
      fogStart,
      fogEnd,
      pLight
    );
    this.sky.renderWeather(
      this.viewProjMat,
      camX, camY, camZ,
      params.timeSec,
      params.weather,
      params.isSnowyBiome,
      params.dimension,
      params.getHeightAt,
      fogStart,
      fogEnd,
      skyState.fogColor
    );

    // 7. Targeted Block Break Stage & Selection Outline
    if (params.targetBlock) {
      if (params.targetBlock.breakStage >= 0) {
        this.renderBreakStage(
          params.targetBlock.wx,
          params.targetBlock.wy,
          params.targetBlock.wz,
          params.targetBlock.boxes,
          params.targetBlock.breakStage
        );
      }
      this.renderTargetOutline(
        params.targetBlock.wx,
        params.targetBlock.wy,
        params.targetBlock.wz,
        params.targetBlock.boxes
      );
    }

    // 8. F3 Chunk Borders
    if (options.showChunkBorders) {
      this.renderChunkBorders(camX, camY, camZ);
    }

    // 9. First-Person Held Item / Arm
    if (params.renderHand) {
      const handLight = params.sampleLightAt(camX, camY, camZ);
      this.entities.renderFirstPersonHand(
        params.heldItemId,
        params.swingProgress,
        params.walkBob,
        params.bowCharge,
        params.eatProgress,
        aspect,
        handLight,
        this.texArray
      );
    }

    return {
      drawCalls,
      visibleSubChunks: visible.length,
      skyState,
    };
  }

  private renderBreakStage(wx: number, wy: number, wz: number, boxes: readonly AABB[], stage: number): void {
    const gl = this.gl;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(this.breakProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texArray);
    gl.uniform1i(this.breakTextureLoc, 0);
    gl.uniform1f(this.breakStageLoc, TexId.Destroy0 + Math.min(9, Math.max(0, stage)));
    gl.bindVertexArray(this.breakVao);
    for (const box of boxes) {
      identityMat4(this.breakModelMat);
      this.breakModelMat[0] = box.maxX - box.minX;
      this.breakModelMat[5] = box.maxY - box.minY;
      this.breakModelMat[10] = box.maxZ - box.minZ;
      this.breakModelMat[12] = wx + box.minX;
      this.breakModelMat[13] = wy + box.minY;
      this.breakModelMat[14] = wz + box.minZ;
      multiplyMat4(this.breakMvpMat, this.viewProjMat, this.breakModelMat);
      gl.uniformMatrix4fv(this.breakMvpLoc, false, this.breakMvpMat);
      gl.drawArrays(gl.TRIANGLES, 0, 36);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  private renderTargetOutline(wx: number, wy: number, wz: number, boxes: readonly AABB[]): void {
    if (boxes.length === 0) return;
    const pad = 0.003;
    this.lineDataFloats = 0;

    for (const b of boxes) {
      const x0 = wx + b.minX - pad, x1 = wx + b.maxX + pad;
      const y0 = wy + b.minY - pad, y1 = wy + b.maxY + pad;
      const z0 = wz + b.minZ - pad, z1 = wz + b.maxZ + pad;
      this.pushLineSegment(x0, y0, z0, x1, y0, z0); this.pushLineSegment(x1, y0, z0, x1, y0, z1);
      this.pushLineSegment(x1, y0, z1, x0, y0, z1); this.pushLineSegment(x0, y0, z1, x0, y0, z0);
      this.pushLineSegment(x0, y1, z0, x1, y1, z0); this.pushLineSegment(x1, y1, z0, x1, y1, z1);
      this.pushLineSegment(x1, y1, z1, x0, y1, z1); this.pushLineSegment(x0, y1, z1, x0, y1, z0);
      this.pushLineSegment(x0, y0, z0, x0, y1, z0); this.pushLineSegment(x1, y0, z0, x1, y1, z0);
      this.pushLineSegment(x1, y0, z1, x1, y1, z1); this.pushLineSegment(x0, y0, z1, x0, y1, z1);
    }
    this.drawLineData([0.05, 0.05, 0.05, 0.58]);
  }

  private renderChunkBorders(camX: number, camY: number, camZ: number): void {
    const cx = Math.floor(camX / 16) * 16;
    const cz = Math.floor(camZ / 16) * 16;
    const yMin = Math.max(0, Math.floor(camY / 16) * 16 - 32);
    const yMax = Math.min(256, yMin + 80);
    this.lineDataFloats = 0;

    for (let x = 0; x <= 16; x += 2) {
      this.pushLineSegment(cx + x, yMin, cz, cx + x, yMax, cz);
      this.pushLineSegment(cx + x, yMin, cz + 16, cx + x, yMax, cz + 16);
    }
    for (let z = 0; z <= 16; z += 2) {
      this.pushLineSegment(cx, yMin, cz + z, cx, yMax, cz + z);
      this.pushLineSegment(cx + 16, yMin, cz + z, cx + 16, yMax, cz + z);
    }
    for (let y = yMin; y <= yMax; y += 4) {
      this.pushLineSegment(cx, y, cz, cx + 16, y, cz);
      this.pushLineSegment(cx + 16, y, cz, cx + 16, y, cz + 16);
      this.pushLineSegment(cx + 16, y, cz + 16, cx, y, cz + 16);
      this.pushLineSegment(cx, y, cz + 16, cx, y, cz);
    }
    this.drawLineData([0.95, 0.85, 0.2, 0.75]);
  }

}
