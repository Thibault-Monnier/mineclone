import { Mat4 } from '../math/math';
import { BlockId, getBlockDef, isLeavesBlock } from '../registry/blocks';
import { TexId } from '../textures/TexIds';
import { PARTICLE_FRAG, PARTICLE_VERT } from './Shaders';
import { createProgram } from './SkyRenderer';

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  maxLife: number;
  gravity: number;
  texLayer: TexId;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  r: number;
  g: number;
  b: number;
  a: number;
}

export class ParticleSystem {
  readonly particles: Particle[] = [];
  private readonly maxParticles = 1200;
  private gl: WebGL2RenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private readonly vertexBuffer = new Float32Array(1200 * 6 * 10);
  private uTexLoc: WebGLUniformLocation | null = null;
  private uViewProjLoc: WebGLUniformLocation | null = null;
  private uCamPosLoc: WebGLUniformLocation | null = null;
  private uFogColorLoc: WebGLUniformLocation | null = null;
  private uFogStartLoc: WebGLUniformLocation | null = null;
  private uFogEndLoc: WebGLUniformLocation | null = null;
  private uLightLoc: WebGLUniformLocation | null = null;

  initGL(gl: WebGL2RenderingContext): void {
    this.gl = gl;
    this.prog = createProgram(gl, PARTICLE_VERT, PARTICLE_FRAG);
    this.uTexLoc = gl.getUniformLocation(this.prog, 'u_textures');
    this.uViewProjLoc = gl.getUniformLocation(this.prog, 'u_viewProj');
    this.uCamPosLoc = gl.getUniformLocation(this.prog, 'u_cameraPos');
    this.uFogColorLoc = gl.getUniformLocation(this.prog, 'u_fogColor');
    this.uFogStartLoc = gl.getUniformLocation(this.prog, 'u_fogStart');
    this.uFogEndLoc = gl.getUniformLocation(this.prog, 'u_fogEnd');
    this.uLightLoc = gl.getUniformLocation(this.prog, 'u_light');
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertexBuffer.byteLength, gl.DYNAMIC_DRAW);
    const stride = 10 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 20);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 36);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    if (!this.gl) return;
    if (this.prog) this.gl.deleteProgram(this.prog);
    if (this.vao) this.gl.deleteVertexArray(this.vao);
    if (this.vbo) this.gl.deleteBuffer(this.vbo);
    this.prog = null;
    this.vao = null;
    this.vbo = null;
    this.gl = null;
  }

  spawn(p: Particle): void {
    if (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }
    this.particles.push(p);
  }

  clear(): void {
    this.particles.length = 0;
  }

  spawnBlockBreak(wx: number, wy: number, wz: number, blockId: number, count = 18): void {
    const def = getBlockDef(blockId);
    const isLeaves = isLeavesBlock(blockId);
    const tex = blockId === BlockId.GrassBlock
      ? TexId.GrassTop
      : (isLeaves ? def.textures[0] : def.textures[2]) || TexId.Stone;
    const r = isLeaves ? 0.62 : 1;
    const g = isLeaves ? 0.88 : 1;
    const b = isLeaves ? 0.5 : 1;

    for (let i = 0; i < count; i++) {
      const u = (Math.floor(Math.random() * 12)) / 16;
      const v = (Math.floor(Math.random() * 12)) / 16;
      this.spawn({
        x: wx + 0.15 + Math.random() * 0.7,
        y: wy + 0.15 + Math.random() * 0.7,
        z: wz + 0.15 + Math.random() * 0.7,
        vx: (Math.random() - 0.5) * 4.2,
        vy: 1.4 + Math.random() * 3.2,
        vz: (Math.random() - 0.5) * 4.2,
        size: 0.08 + Math.random() * 0.07,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
        gravity: 14.0,
        texLayer: tex,
        u0: u, v0: v, u1: u + 0.25, v1: v + 0.25,
        r, g, b, a: 1,
      });
    }
  }

  spawnExplosion(wx: number, wy: number, wz: number, count = 45): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.3) * Math.PI;
      const spd = 2.5 + Math.random() * 9.0;
      const shade = 0.75 + Math.random() * 0.25;
      this.spawn({
        x: wx + (Math.random() - 0.5) * 1.2,
        y: wy + (Math.random() - 0.5) * 1.2,
        z: wz + (Math.random() - 0.5) * 1.2,
        vx: Math.cos(a) * Math.cos(elev) * spd,
        vy: Math.sin(elev) * spd + 2.0,
        vz: Math.sin(a) * Math.cos(elev) * spd,
        size: 0.32 + Math.random() * 0.35,
        life: 0,
        maxLife: 0.5 + Math.random() * 0.6,
        gravity: -1.5,
        texLayer: TexId.ParticleExplosion,
        u0: 0, v0: 0, u1: 1, v1: 1,
        r: shade, g: shade * 0.96, b: shade * 0.92, a: 0.85,
      });
    }
  }

  spawnFlame(wx: number, wy: number, wz: number): void {
    this.spawn({
      x: wx + (Math.random() - 0.5) * 0.12,
      y: wy,
      z: wz + (Math.random() - 0.5) * 0.12,
      vx: (Math.random() - 0.5) * 0.2,
      vy: 0.4 + Math.random() * 0.4,
      vz: (Math.random() - 0.5) * 0.2,
      size: 0.08,
      life: 0,
      maxLife: 0.45,
      gravity: 0,
      texLayer: TexId.ParticleFlame,
      u0: 0, v0: 0, u1: 1, v1: 1,
      r: 1.0, g: 0.68, b: 0.18, a: 0.95,
    });
  }

  spawnCrit(wx: number, wy: number, wz: number): void {
    for (let i = 0; i < 10; i++) {
      this.spawn({
        x: wx + (Math.random() - 0.5) * 0.5,
        y: wy + Math.random() * 0.6,
        z: wz + (Math.random() - 0.5) * 0.5,
        vx: (Math.random() - 0.5) * 3.5,
        vy: 1.5 + Math.random() * 2.5,
        vz: (Math.random() - 0.5) * 3.5,
        size: 0.1,
        life: 0,
        maxLife: 0.4,
        gravity: 4,
        texLayer: TexId.ParticleCrit,
        u0: 0, v0: 0, u1: 1, v1: 1,
        r: 1.0, g: 0.92, b: 0.35, a: 1,
      });
    }
  }

  spawnSplash(wx: number, wy: number, wz: number): void {
    for (let i = 0; i < 12; i++) {
      this.spawn({
        x: wx + (Math.random() - 0.5) * 0.5,
        y: wy,
        z: wz + (Math.random() - 0.5) * 0.5,
        vx: (Math.random() - 0.5) * 2.5,
        vy: 1.8 + Math.random() * 2.5,
        vz: (Math.random() - 0.5) * 2.5,
        size: 0.08,
        life: 0,
        maxLife: 0.45,
        gravity: 11,
        texLayer: TexId.ParticleSplash,
        u0: 0, v0: 0, u1: 1, v1: 1,
        r: 0.45, g: 0.72, b: 1.0, a: 0.85,
      });
    }
  }

  spawnHeart(wx: number, wy: number, wz: number): void {
    this.spawn({
      x: wx + (Math.random() - 0.5) * 0.6,
      y: wy + Math.random() * 0.4,
      z: wz + (Math.random() - 0.5) * 0.6,
      vx: (Math.random() - 0.5) * 0.4,
      vy: 0.9 + Math.random() * 0.6,
      vz: (Math.random() - 0.5) * 0.4,
      size: 0.14,
      life: 0,
      maxLife: 0.75,
      gravity: -0.5,
      texLayer: TexId.ParticleHeart,
      u0: 0, v0: 0, u1: 1, v1: 1,
      r: 0.95, g: 0.18, b: 0.25, a: 1,
    });
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.particles.length) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        const last = this.particles.pop()!;
        if (i < this.particles.length) this.particles[i] = last;
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      i++;
    }
  }

  render(
    viewProj: Mat4,
    camRight: [number, number, number],
    camUp: [number, number, number],
    texArray: WebGLTexture,
    camPos: [number, number, number] = [0, 0, 0],
    fogColor: [number, number, number] = [0.7, 0.8, 1],
    fogStart = 64,
    fogEnd = 128,
    light = 1.0
  ): void {
    if (!this.gl || !this.prog || !this.vao || !this.vbo || this.particles.length === 0) return;
    const gl = this.gl;

    const data = this.vertexBuffer;
    let idx = 0;

    for (const p of this.particles) {
      if (idx + 60 > data.length) break;
      const alpha = p.a * (1 - p.life / p.maxLife);
      const s = p.size * 0.5;
      const rx = camRight[0] * s, ry = camRight[1] * s, rz = camRight[2] * s;
      const ux = camUp[0] * s, uy = camUp[1] * s, uz = camUp[2] * s;

      const c0x = p.x - rx + ux, c0y = p.y - ry + uy, c0z = p.z - rz + uz;
      const c1x = p.x - rx - ux, c1y = p.y - ry - uy, c1z = p.z - rz - uz;
      const c2x = p.x + rx - ux, c2y = p.y + ry - uy, c2z = p.z + rz - uz;
      const c3x = p.x + rx + ux, c3y = p.y + ry + uy, c3z = p.z + rz + uz;

      // Tri 1: 0, 1, 2
      data[idx++] = c0x; data[idx++] = c0y; data[idx++] = c0z; data[idx++] = p.u0; data[idx++] = p.v0;
      data[idx++] = p.r; data[idx++] = p.g; data[idx++] = p.b; data[idx++] = alpha; data[idx++] = p.texLayer;
      data[idx++] = c1x; data[idx++] = c1y; data[idx++] = c1z; data[idx++] = p.u0; data[idx++] = p.v1;
      data[idx++] = p.r; data[idx++] = p.g; data[idx++] = p.b; data[idx++] = alpha; data[idx++] = p.texLayer;
      data[idx++] = c2x; data[idx++] = c2y; data[idx++] = c2z; data[idx++] = p.u1; data[idx++] = p.v1;
      data[idx++] = p.r; data[idx++] = p.g; data[idx++] = p.b; data[idx++] = alpha; data[idx++] = p.texLayer;
      // Tri 2: 0, 2, 3
      data[idx++] = c0x; data[idx++] = c0y; data[idx++] = c0z; data[idx++] = p.u0; data[idx++] = p.v0;
      data[idx++] = p.r; data[idx++] = p.g; data[idx++] = p.b; data[idx++] = alpha; data[idx++] = p.texLayer;
      data[idx++] = c2x; data[idx++] = c2y; data[idx++] = c2z; data[idx++] = p.u1; data[idx++] = p.v1;
      data[idx++] = p.r; data[idx++] = p.g; data[idx++] = p.b; data[idx++] = alpha; data[idx++] = p.texLayer;
      data[idx++] = c3x; data[idx++] = c3y; data[idx++] = c3z; data[idx++] = p.u1; data[idx++] = p.v0;
      data[idx++] = p.r; data[idx++] = p.g; data[idx++] = p.b; data[idx++] = alpha; data[idx++] = p.texLayer;
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);

    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texArray);
    gl.uniform1i(this.uTexLoc, 0);
    gl.uniformMatrix4fv(this.uViewProjLoc, false, viewProj);
    gl.uniform3f(this.uCamPosLoc, camPos[0], camPos[1], camPos[2]);
    gl.uniform3fv(this.uFogColorLoc, fogColor);
    gl.uniform1f(this.uFogStartLoc, fogStart);
    gl.uniform1f(this.uFogEndLoc, fogEnd);
    gl.uniform1f(this.uLightLoc, light);

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, idx);
    gl.drawArrays(gl.TRIANGLES, 0, idx / 10);

    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
