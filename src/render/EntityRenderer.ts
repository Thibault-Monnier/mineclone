import {
  Mat4,
  clamp,
  createMat4,
  identityMat4,
  lerp,
  rotateXMat4,
  rotateYMat4,
  rotateZMat4,
  scaleMat4,
  smoothstep,
  translateMat4,
} from '../math/math';
import { BlockId } from '../registry/blocks';
import { getItemDef, isBlockItem } from '../registry/items';
import { RenderableEntity } from '../entities/EntityTypes';
import { buildSingleBlockItemMesh } from './ChunkMesher';
import { ENTITY_FRAG, ENTITY_VERT } from './Shaders';
import { createProgram } from './SkyRenderer';

const BLOCK_ITEM_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec2 a_uv;
layout(location = 3) in float a_texLayer;

uniform mat4 u_model;
uniform mat4 u_viewProj;
uniform vec3 u_cameraPos;
out vec3 v_normal;
out vec2 v_uv;
out float v_texLayer;
out float v_dist;

void main() {
  vec4 world = u_model * vec4(a_pos, 1.0);
  vec4 clip = u_viewProj * world;
  gl_Position = clip;
  v_normal = mat3(u_model) * a_normal;
  v_uv = a_uv;
  v_texLayer = a_texLayer;
  v_dist = length(world.xyz - u_cameraPos);
}
`;

const BLOCK_ITEM_FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;

uniform sampler2DArray u_textures;
uniform vec4 u_tint;
uniform float u_light;
uniform vec3 u_fogColor;
uniform float u_fogStart;
uniform float u_fogEnd;

in vec3 v_normal;
in vec2 v_uv;
in float v_texLayer;
in float v_dist;

out vec4 fragColor;

void main() {
  vec4 texel = texture(u_textures, vec3(v_uv, v_texLayer));
  if (texel.a < 0.1) discard;
  vec3 n = normalize(v_normal);
  float dir = 0.65 + 0.35 * max(n.y * 0.8 + n.z * 0.2 + n.x * 0.15, -0.3);
  vec3 col = texel.rgb * u_tint.rgb * dir * u_light;
  float fog = clamp((v_dist - u_fogStart) / max(u_fogEnd - u_fogStart, 1.0), 0.0, 1.0);
  col = mix(col, u_fogColor, fog * fog);
  fragColor = vec4(col, texel.a * u_tint.a);
}
`;

export class EntityRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly blockProg: WebGLProgram;
  private readonly cubeVao: WebGLVertexArrayObject;
  private readonly cubeVbo: WebGLBuffer;
  private readonly quadVao: WebGLVertexArrayObject;
  private readonly quadVbo: WebGLBuffer;
  private readonly blockItemCache = new Map<number, { vao: WebGLVertexArrayObject; vbo: WebGLBuffer; count: number }>();
  private readonly itemTexCache = new Map<number, WebGLTexture>();
  private readonly itemIconPixelsProvider: ((itemId: number) => HTMLCanvasElement | null) | null;
  private readonly uProg: Record<string, WebGLUniformLocation | null> = {};
  private readonly uBlock: Record<string, WebGLUniformLocation | null> = {};

  private readonly tmp = createMat4();
  private readonly baseMat = createMat4();
  private readonly handProj = createMat4();

  constructor(
    gl: WebGL2RenderingContext,
    itemIconPixelsProvider: ((itemId: number) => HTMLCanvasElement | null) | null = null
  ) {
    this.gl = gl;
    this.itemIconPixelsProvider = itemIconPixelsProvider;
    this.prog = createProgram(gl, ENTITY_VERT, ENTITY_FRAG);
    this.blockProg = createProgram(gl, BLOCK_ITEM_VERT, BLOCK_ITEM_FRAG);
    for (const n of ['u_model', 'u_viewProj', 'u_cameraPos', 'u_tex', 'u_useTex', 'u_tint', 'u_light', 'u_hurtFlash', 'u_fogColor', 'u_fogStart', 'u_fogEnd']) {
      this.uProg[n] = gl.getUniformLocation(this.prog, n);
    }
    for (const n of ['u_textures', 'u_model', 'u_viewProj', 'u_cameraPos', 'u_tint', 'u_light', 'u_fogColor', 'u_fogStart', 'u_fogEnd']) {
      this.uBlock[n] = gl.getUniformLocation(this.blockProg, n);
    }

    // Unit cube centered at origin [-0.5..0.5]
    const cubeVerts = new Float32Array([
      // +Y
      -0.5, 0.5, -0.5, 0, 1, 0, 0, 0,  -0.5, 0.5, 0.5, 0, 1, 0, 0, 1,   0.5, 0.5, 0.5, 0, 1, 0, 1, 1,
      -0.5, 0.5, -0.5, 0, 1, 0, 0, 0,   0.5, 0.5, 0.5, 0, 1, 0, 1, 1,   0.5, 0.5, -0.5, 0, 1, 0, 1, 0,
      // -Y
      -0.5, -0.5, 0.5, 0, -1, 0, 0, 1,  -0.5, -0.5, -0.5, 0, -1, 0, 0, 0,  0.5, -0.5, -0.5, 0, -1, 0, 1, 0,
      -0.5, -0.5, 0.5, 0, -1, 0, 0, 1,   0.5, -0.5, -0.5, 0, -1, 0, 1, 0,  0.5, -0.5, 0.5, 0, -1, 0, 1, 1,
      // -Z
       0.5, 0.5, -0.5, 0, 0, -1, 0, 0,   0.5, -0.5, -0.5, 0, 0, -1, 0, 1, -0.5, -0.5, -0.5, 0, 0, -1, 1, 1,
       0.5, 0.5, -0.5, 0, 0, -1, 0, 0,  -0.5, -0.5, -0.5, 0, 0, -1, 1, 1, -0.5, 0.5, -0.5, 0, 0, -1, 1, 0,
      // +Z
      -0.5, 0.5, 0.5, 0, 0, 1, 0, 0,   -0.5, -0.5, 0.5, 0, 0, 1, 0, 1,   0.5, -0.5, 0.5, 0, 0, 1, 1, 1,
      -0.5, 0.5, 0.5, 0, 0, 1, 0, 0,    0.5, -0.5, 0.5, 0, 0, 1, 1, 1,   0.5, 0.5, 0.5, 0, 0, 1, 1, 0,
      // -X
      -0.5, 0.5, -0.5, -1, 0, 0, 0, 0, -0.5, -0.5, -0.5, -1, 0, 0, 0, 1, -0.5, -0.5, 0.5, -1, 0, 0, 1, 1,
      -0.5, 0.5, -0.5, -1, 0, 0, 0, 0, -0.5, -0.5, 0.5, -1, 0, 0, 1, 1, -0.5, 0.5, 0.5, -1, 0, 0, 1, 0,
      // +X
       0.5, 0.5, 0.5, 1, 0, 0, 0, 0,   0.5, -0.5, 0.5, 1, 0, 0, 0, 1,   0.5, -0.5, -0.5, 1, 0, 0, 1, 1,
       0.5, 0.5, 0.5, 1, 0, 0, 0, 0,   0.5, -0.5, -0.5, 1, 0, 0, 1, 1,   0.5, 0.5, -0.5, 1, 0, 0, 1, 0,
    ]);

    this.cubeVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.cubeVao);
    this.cubeVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeVbo);
    gl.bufferData(gl.ARRAY_BUFFER, cubeVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);

    // Double-sided item quad
    const quadVerts = new Float32Array([
      -0.5, 0.5, 0,  0, 0, 1,  0, 0,
      -0.5,-0.5, 0,  0, 0, 1,  0, 1,
       0.5,-0.5, 0,  0, 0, 1,  1, 1,
      -0.5, 0.5, 0,  0, 0, 1,  0, 0,
       0.5,-0.5, 0,  0, 0, 1,  1, 1,
       0.5, 0.5, 0,  0, 0, 1,  1, 0,

       0.5, 0.5, 0,  0, 0,-1,  1, 0,
       0.5,-0.5, 0,  0, 0,-1,  1, 1,
      -0.5,-0.5, 0,  0, 0,-1,  0, 1,
       0.5, 0.5, 0,  0, 0,-1,  1, 0,
      -0.5,-0.5, 0,  0, 0,-1,  0, 1,
      -0.5, 0.5, 0,  0, 0,-1,  0, 0,
    ]);
    this.quadVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.quadVao);
    this.quadVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);

    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.prog);
    gl.deleteProgram(this.blockProg);
    gl.deleteVertexArray(this.cubeVao);
    gl.deleteBuffer(this.cubeVbo);
    gl.deleteVertexArray(this.quadVao);
    gl.deleteBuffer(this.quadVbo);
    this.blockItemCache.forEach((m) => {
      gl.deleteVertexArray(m.vao);
      gl.deleteBuffer(m.vbo);
    });
    this.blockItemCache.clear();
    this.itemTexCache.forEach((t) => gl.deleteTexture(t));
    this.itemTexCache.clear();
  }

  private getBlockMesh(blockId: number): { vao: WebGLVertexArrayObject; vbo: WebGLBuffer; count: number } {
    let cached = this.blockItemCache.get(blockId);
    if (cached) return cached;
    const gl = this.gl;
    const data = buildSingleBlockItemMesh(blockId);
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = 9 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 32);
    gl.bindVertexArray(null);
    cached = { vao, vbo, count: data.length / 9 };
    this.blockItemCache.set(blockId, cached);
    return cached;
  }

  private getItemTexture(itemId: number): WebGLTexture | null {
    const existing = this.itemTexCache.get(itemId);
    if (existing) return existing;
    if (!this.itemIconPixelsProvider) return null;
    const canvas = this.itemIconPixelsProvider(itemId);
    if (!canvas) return null;
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.itemTexCache.set(itemId, tex);
    return tex;
  }

  private drawSolidBox(
    viewProj: Mat4,
    parent: Mat4,
    ox: number, oy: number, oz: number,
    sx: number, sy: number, sz: number,
    col: [number, number, number, number],
    light: number,
    hurt: number,
    fogColor: [number, number, number],
    fogStart: number,
    fogEnd: number,
    rotX = 0,
    pivotY = 0,
    camPos: [number, number, number] = [0, 0, 0],
    rotZ = 0
  ): void {
    const gl = this.gl;
    const m = this.tmp;
    m.set(parent);
    translateMat4(m, ox, oy, oz);
    if (rotX !== 0 || rotZ !== 0) {
      translateMat4(m, 0, pivotY, 0);
      if (rotX !== 0) rotateXMat4(m, rotX);
      if (rotZ !== 0) rotateZMat4(m, rotZ);
      translateMat4(m, 0, -pivotY, 0);
    }
    scaleMat4(m, sx, sy, sz);

    gl.uniformMatrix4fv(this.uProg.u_model, false, m);
    gl.uniformMatrix4fv(this.uProg.u_viewProj, false, viewProj);
    gl.uniform3f(this.uProg.u_cameraPos, camPos[0], camPos[1], camPos[2]);
    gl.uniform1f(this.uProg.u_useTex, 0);
    gl.uniform4fv(this.uProg.u_tint, col);
    gl.uniform1f(this.uProg.u_light, light);
    gl.uniform1f(this.uProg.u_hurtFlash, hurt);
    gl.uniform3fv(this.uProg.u_fogColor, fogColor);
    gl.uniform1f(this.uProg.u_fogStart, fogStart);
    gl.uniform1f(this.uProg.u_fogEnd, fogEnd);
    gl.bindVertexArray(this.cubeVao);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
  }

  private drawBlockModel(
    viewProj: Mat4,
    texArray: WebGLTexture,
    blockId: number,
    model: Mat4,
    light: number,
    tint: [number, number, number, number],
    fogColor: [number, number, number],
    fogStart: number,
    fogEnd: number,
    camPos: [number, number, number] = [0, 0, 0]
  ): void {
    const gl = this.gl;
    const mesh = this.getBlockMesh(blockId);
    gl.useProgram(this.blockProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texArray);
    gl.uniform1i(this.uBlock.u_textures, 0);
    gl.uniformMatrix4fv(this.uBlock.u_model, false, model);
    gl.uniformMatrix4fv(this.uBlock.u_viewProj, false, viewProj);
    gl.uniform3f(this.uBlock.u_cameraPos, camPos[0], camPos[1], camPos[2]);
    gl.uniform4fv(this.uBlock.u_tint, tint);
    gl.uniform1f(this.uBlock.u_light, light);
    gl.uniform3fv(this.uBlock.u_fogColor, fogColor);
    gl.uniform1f(this.uBlock.u_fogStart, fogStart);
    gl.uniform1f(this.uBlock.u_fogEnd, fogEnd);
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  renderPlayer(
    x: number,
    y: number,
    z: number,
    yaw: number,
    walkBob: number,
    armor: readonly number[],
    viewProj: Mat4,
    light: number,
    fogColor: [number, number, number],
    fogStart: number,
    fogEnd: number,
    camPos: [number, number, number]
  ): void {
    const gl = this.gl;
    gl.useProgram(this.prog);
    identityMat4(this.baseMat);
    translateMat4(this.baseMat, x, y, z);
    rotateYMat4(this.baseMat, yaw);

    const box = (
      ox: number,
      oy: number,
      oz: number,
      sx: number,
      sy: number,
      sz: number,
      color: [number, number, number, number],
      rotX = 0,
      pivotY = 0
    ) => this.drawSolidBox(viewProj, this.baseMat, ox, oy, oz, sx, sy, sz, color, light, 0, fogColor, fogStart, fogEnd, rotX, pivotY, camPos);
    const armorColor = (itemId: number): [number, number, number, number] | null => {
      const name = getItemDef(itemId)?.name.toLowerCase() ?? '';
      if (!name) return null;
      if (name.includes('leather')) return [0.48, 0.29, 0.16, 1];
      if (name.includes('iron')) return [0.72, 0.75, 0.77, 1];
      if (name.includes('gold')) return [0.96, 0.72, 0.12, 1];
      if (name.includes('diamond')) return [0.20, 0.77, 0.79, 1];
      return [0.65, 0.66, 0.69, 1];
    };

    const skin: [number, number, number, number] = [0.78, 0.56, 0.43, 1];
    const shirt: [number, number, number, number] = [0.08, 0.58, 0.62, 1];
    const pants: [number, number, number, number] = [0.22, 0.23, 0.58, 1];
    const hair: [number, number, number, number] = [0.25, 0.15, 0.08, 1];
    const step = Math.sin(walkBob) * 0.42;

    box(0, 1.53, 0, 0.5, 0.5, 0.5, skin);
    box(0, 1.78, 0, 0.51, 0.08, 0.51, hair);
    box(0, 1.58, -0.255, 0.42, 0.12, 0.012, hair);
    box(-0.11, 1.55, -0.258, 0.06, 0.055, 0.016, [0.12, 0.34, 0.68, 1]);
    box(0.11, 1.55, -0.258, 0.06, 0.055, 0.016, [0.12, 0.34, 0.68, 1]);
    box(0, 1.39, -0.259, 0.07, 0.045, 0.016, [0.54, 0.27, 0.22, 1]);

    const helmet = armorColor(armor[0] ?? 0);
    if (helmet) box(0, 1.725, 0, 0.55, 0.21, 0.55, helmet);

    box(0, 1.05, 0, 0.5, 0.74, 0.3, shirt);
    const chestplate = armorColor(armor[1] ?? 0);
    if (chestplate) box(0, 1.05, 0, 0.54, 0.7, 0.34, chestplate);

    for (const side of [-1, 1]) {
      const armX = side * 0.38;
      const swing = side * step;
      box(armX, 1.04, 0, 0.24, 0.72, 0.24, skin, swing, 0.27);
      // Shoulder pivot is 1.04 + 0.27 = 1.31 -> sleeve at 1.24 uses pivotY = 0.07
      box(armX, 1.24, 0, 0.26, 0.34, 0.26, chestplate ?? shirt, swing, 0.07);
    }

    const leggings = armorColor(armor[2] ?? 0);
    const boots = armorColor(armor[3] ?? 0);
    for (const side of [-1, 1]) {
      const legX = side * 0.13;
      const swing = -side * step;
      box(legX, 0.39, 0, 0.24, 0.78, 0.28, leggings ?? pants, swing, 0.32);
      // Hip pivot is 0.39 + 0.32 = 0.71 -> boot at 0.1 uses pivotY = 0.61
      if (boots) box(legX, 0.1, -0.025, 0.27, 0.2, 0.33, boots, swing, 0.61);
    }
    gl.bindVertexArray(null);
  }

  renderEntities(
    entities: readonly RenderableEntity[],
    alpha: number,
    timeSec: number,
    viewProj: Mat4,
    texArray: WebGLTexture,
    sampleLightAt: (x: number, y: number, z: number) => number,
    fogColor: [number, number, number],
    fogStart: number,
    fogEnd: number,
    camPos: [number, number, number]
  ): void {
    const gl = this.gl;

    for (const e of entities) {
      const x = lerp(e.prevX, e.x, alpha);
      const y = lerp(e.prevY, e.y, alpha);
      const z = lerp(e.prevZ, e.z, alpha);
      const light = sampleLightAt(x, y + 0.5, z);
      const hurt = e.hurtTimer > 0 ? Math.min(0.75, e.hurtTimer * 2.5) : 0;

      if (e.kind === 'item' && e.itemStack) {
        const age = (e.ageTicks ?? 0) * 0.05 + alpha * 0.05;
        const bob = Math.sin(age * 3.0) * 0.08 + 0.22;
        const spin = age * 1.8;
        const def = getItemDef(e.itemStack.id);
        identityMat4(this.baseMat);
        translateMat4(this.baseMat, x, y + bob, z);
        rotateYMat4(this.baseMat, spin);

        if (def?.blockId !== undefined && isBlockItem(e.itemStack.id)) {
          scaleMat4(this.baseMat, 0.28, 0.28, 0.28);
          this.drawBlockModel(viewProj, texArray, def.blockId, this.baseMat, light, [1, 1, 1, 1], fogColor, fogStart, fogEnd, camPos);
        } else {
          const itemTex = this.getItemTexture(e.itemStack.id);
          if (itemTex) {
            gl.useProgram(this.prog);
            scaleMat4(this.baseMat, 0.42, 0.42, 0.42);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, itemTex);
            gl.uniform1i(this.uProg.u_tex, 1);
            gl.uniform1f(this.uProg.u_useTex, 1);
            gl.uniformMatrix4fv(this.uProg.u_model, false, this.baseMat);
            gl.uniformMatrix4fv(this.uProg.u_viewProj, false, viewProj);
            gl.uniform3f(this.uProg.u_cameraPos, camPos[0], camPos[1], camPos[2]);
            gl.uniform4f(this.uProg.u_tint, 1, 1, 1, 1);
            gl.uniform1f(this.uProg.u_light, light);
            gl.uniform1f(this.uProg.u_hurtFlash, 0);
            gl.uniform3fv(this.uProg.u_fogColor, fogColor);
            gl.uniform1f(this.uProg.u_fogStart, fogStart);
            gl.uniform1f(this.uProg.u_fogEnd, fogEnd);
            gl.bindVertexArray(this.quadVao);
            gl.drawArrays(gl.TRIANGLES, 0, 12);
          } else {
            gl.useProgram(this.prog);
            this.drawSolidBox(viewProj, this.baseMat, 0, 0, 0, 0.22, 0.22, 0.22, [0.9, 0.85, 0.4, 1], light, 0, fogColor, fogStart, fogEnd, 0, 0, camPos);
          }
        }
        continue;
      }

      if (e.kind === 'tnt') {
        const fuse = e.fuseProgress ?? 0;
        const flash = Math.sin(fuse * 45) > 0 ? 1.5 : 1.0;
        const swell = 1.0 + Math.pow(fuse, 4) * 0.22;
        identityMat4(this.baseMat);
        translateMat4(this.baseMat, x, y + 0.5 * swell, z);
        scaleMat4(this.baseMat, swell, swell, swell);
        this.drawBlockModel(viewProj, texArray, BlockId.Tnt, this.baseMat, Math.min(1.5, light * flash), [flash, flash, flash, 1], fogColor, fogStart, fogEnd, camPos);
        continue;
      }

      if (e.kind === 'falling_block') {
        identityMat4(this.baseMat);
        translateMat4(this.baseMat, x, y + 0.5, z);
        this.drawBlockModel(viewProj, texArray, e.blockId ?? BlockId.Sand, this.baseMat, light, [1, 1, 1, 1], fogColor, fogStart, fogEnd, camPos);
        continue;
      }

      if (e.kind === 'arrow') {
        gl.useProgram(this.prog);
        identityMat4(this.baseMat);
        translateMat4(this.baseMat, x, y, z);
        rotateYMat4(this.baseMat, e.yaw);
        rotateXMat4(this.baseMat, e.pitch);
        this.drawSolidBox(viewProj, this.baseMat, 0, 0, 0, 0.05, 0.05, 0.65, [0.55, 0.4, 0.22, 1], light, 0, fogColor, fogStart, fogEnd);
        this.drawSolidBox(viewProj, this.baseMat, 0, 0, -0.32, 0.08, 0.08, 0.1, [0.78, 0.8, 0.84, 1], light, 0, fogColor, fogStart, fogEnd);
        this.drawSolidBox(viewProj, this.baseMat, 0, 0, 0.3, 0.12, 0.12, 0.12, [0.95, 0.95, 0.95, 1], light, 0, fogColor, fogStart, fogEnd);
        continue;
      }

      // Mobs!
      gl.useProgram(this.prog);
      identityMat4(this.baseMat);
      translateMat4(this.baseMat, x, y, z);
      rotateYMat4(this.baseMat, e.yaw);

      const swing = Math.sin(e.walkPhase * 1.4) * Math.min(0.8, e.walkSpeed * 0.7);
      const box = (ox: number, oy: number, oz: number, sx: number, sy: number, sz: number, col: [number, number, number, number], rx = 0, pivY = 0, rz = 0) => {
        this.drawSolidBox(viewProj, this.baseMat, ox, oy, oz, sx, sy, sz, col, light, hurt, fogColor, fogStart, fogEnd, rx, pivY, camPos, rz);
      };

      switch (e.kind) {
        case 'pig': {
          const pink: [number, number, number, number] = [0.95, 0.66, 0.66, 1];
          const snout: [number, number, number, number] = [0.98, 0.74, 0.74, 1];
          box(0, 0.58, 0, 0.62, 0.5, 0.9, pink); // body y:[0.33..0.83] z:[-0.45..0.45]
          box(0, 0.72, -0.68, 0.48, 0.48, 0.44, pink); // head z:[-0.90..-0.46]
          box(0, 0.64, -0.92, 0.24, 0.18, 0.08, snout); // snout
          box(-0.14, 0.78, -0.905, 0.08, 0.08, 0.02, [0.1, 0.1, 0.1, 1]); // L eye
          box(0.14, 0.78, -0.905, 0.08, 0.08, 0.02, [0.1, 0.1, 0.1, 1]); // R eye
          box(-0.19, 0.165, -0.32, 0.22, 0.33, 0.22, pink, swing, 0.165);
          box(0.19, 0.165, -0.32, 0.22, 0.33, 0.22, pink, -swing, 0.165);
          box(-0.19, 0.165, 0.32, 0.22, 0.33, 0.22, pink, -swing, 0.165);
          box(0.19, 0.165, 0.32, 0.22, 0.33, 0.22, pink, swing, 0.165);
          break;
        }
        case 'cow': {
          const hide: [number, number, number, number] = [0.3, 0.22, 0.17, 1];
          const spot: [number, number, number, number] = [0.85, 0.85, 0.84, 1];
          box(0, 0.9, 0, 0.72, 0.6, 1.08, hide); // body x:[-0.36..0.36] y:[0.60..1.20] z:[-0.54..0.54]
          box(0.18, 1.06, 0.1, 0.4, 0.32, 0.45, spot); // proud on +X and +Y
          box(-0.18, 0.92, -0.22, 0.4, 0.34, 0.4, spot); // proud on -X
          box(0, 1.15, -0.76, 0.5, 0.5, 0.42, hide); // head z:[-0.97..-0.55]
          box(-0.29, 1.38, -0.73, 0.08, 0.2, 0.08, [0.72, 0.7, 0.66, 1]); // horn
          box(0.29, 1.38, -0.73, 0.08, 0.2, 0.08, [0.72, 0.7, 0.66, 1]); // horn
          box(-0.16, 1.2, -0.975, 0.09, 0.09, 0.02, [0.1, 0.1, 0.1, 1]);
          box(0.16, 1.2, -0.975, 0.09, 0.09, 0.02, [0.1, 0.1, 0.1, 1]);
          box(-0.22, 0.3, -0.4, 0.22, 0.6, 0.22, hide, swing, 0.3);
          box(0.22, 0.3, -0.4, 0.22, 0.6, 0.22, hide, -swing, 0.3);
          box(-0.22, 0.3, 0.4, 0.22, 0.6, 0.22, hide, -swing, 0.3);
          box(0.22, 0.3, 0.4, 0.22, 0.6, 0.22, hide, swing, 0.3);
          break;
        }
        case 'sheep': {
          const wool: [number, number, number, number] = e.sheared ? [0.85, 0.74, 0.66, 1] : [0.94, 0.94, 0.92, 1];
          const skin: [number, number, number, number] = [0.86, 0.74, 0.65, 1];
          const headZ = e.sheared ? -0.66 : -0.74;
          box(0, 0.86, 0, e.sheared ? 0.56 : 0.76, e.sheared ? 0.48 : 0.66, e.sheared ? 0.88 : 1.0, wool);
          box(0, 1.06, headZ, 0.46, 0.44, 0.46, skin);
          box(-0.15, 1.12, headZ - 0.235, 0.09, 0.09, 0.02, [0.1, 0.1, 0.1, 1]);
          box(0.15, 1.12, headZ - 0.235, 0.09, 0.09, 0.02, [0.1, 0.1, 0.1, 1]);
          box(-0.2, 0.26, -0.34, 0.22, 0.52, 0.22, skin, swing, 0.26);
          box(0.2, 0.26, -0.34, 0.22, 0.52, 0.22, skin, -swing, 0.26);
          box(-0.2, 0.26, 0.34, 0.22, 0.52, 0.22, skin, -swing, 0.26);
          box(0.2, 0.26, 0.34, 0.22, 0.52, 0.22, skin, swing, 0.26);
          break;
        }
        case 'chicken': {
          const white: [number, number, number, number] = [0.96, 0.96, 0.96, 1];
          box(0, 0.42, 0, 0.38, 0.34, 0.48, white);
          box(0, 0.68, -0.36, 0.24, 0.32, 0.22, white);
          box(0, 0.68, -0.52, 0.2, 0.12, 0.12, [0.94, 0.76, 0.18, 1]); // beak
          box(0, 0.56, -0.48, 0.1, 0.12, 0.06, [0.85, 0.15, 0.15, 1]); // wattle
          const flap = e.onGround ? 0 : (Math.sin(timeSec * 22) * 0.5 + 0.5) * 1.1;
          box(-0.225, 0.44, 0, 0.05, 0.24, 0.36, [0.9, 0.9, 0.9, 1], 0, 0.12, -flap);
          box(0.225, 0.44, 0, 0.05, 0.24, 0.36, [0.9, 0.9, 0.9, 1], 0, 0.12, flap);
          box(-0.1, 0.125, 0, 0.08, 0.25, 0.08, [0.9, 0.72, 0.18, 1], swing, 0.125);
          box(0.1, 0.125, 0, 0.08, 0.25, 0.08, [0.9, 0.72, 0.18, 1], -swing, 0.125);
          break;
        }
        case 'zombie': {
          const skin: [number, number, number, number] = [0.32, 0.52, 0.28, 1];
          const shirt: [number, number, number, number] = [0.15, 0.56, 0.62, 1];
          const pants: [number, number, number, number] = [0.22, 0.22, 0.56, 1];
          box(0, 1.73, 0, 0.48, 0.48, 0.48, skin);
          box(-0.12, 1.75, -0.25, 0.09, 0.06, 0.02, [0.08, 0.12, 0.08, 1]);
          box(0.12, 1.75, -0.25, 0.09, 0.06, 0.02, [0.08, 0.12, 0.08, 1]);
          box(0, 1.12, 0, 0.5, 0.72, 0.26, shirt);
          // Outstretched zombie arms
          box(-0.38, 1.32, -0.26, 0.24, 0.24, 0.7, skin);
          box(0.38, 1.32, -0.26, 0.24, 0.24, 0.7, skin);
          box(-0.13, 0.375, 0, 0.23, 0.75, 0.24, pants, swing, 0.375);
          box(0.13, 0.375, 0, 0.23, 0.75, 0.24, pants, -swing, 0.375);
          break;
        }
        case 'skeleton': {
          const bone: [number, number, number, number] = [0.85, 0.85, 0.82, 1];
          box(0, 1.73, 0, 0.48, 0.48, 0.48, bone);
          box(-0.12, 1.75, -0.25, 0.1, 0.09, 0.02, [0.12, 0.12, 0.12, 1]);
          box(0.12, 1.75, -0.25, 0.1, 0.09, 0.02, [0.12, 0.12, 0.12, 1]);
          box(0, 1.12, 0, 0.46, 0.72, 0.22, [0.76, 0.76, 0.72, 1]);
          box(-0.34, 1.32, -0.24, 0.14, 0.14, 0.68, bone);
          box(0.34, 1.32, -0.24, 0.14, 0.14, 0.68, bone);
          // Skeleton bow in right hand
          box(-0.37, 1.34, -0.62, 0.06, 0.56, 0.08, [0.54, 0.36, 0.18, 1]);
          box(-0.37, 1.34, -0.55, 0.03, 0.48, 0.02, [0.85, 0.85, 0.85, 1]);
          box(-0.13, 0.375, 0, 0.14, 0.75, 0.14, bone, swing, 0.375);
          box(0.13, 0.375, 0, 0.14, 0.75, 0.14, bone, -swing, 0.375);
          break;
        }
        case 'creeper': {
          const fuse = e.fuseProgress ?? 0;
          const swell = 1 + Math.pow(fuse, 3) * 0.3;
          const flash = fuse > 0 && Math.sin(fuse * 40) > 0;
          const green: [number, number, number, number] = flash ? [0.95, 0.95, 0.95, 1] : [0.22, 0.68, 0.24, 1];
          const face: [number, number, number, number] = [0.06, 0.08, 0.06, 1];
          scaleMat4(this.baseMat, swell, 1 + (swell - 1) * 0.4, swell);
          box(0, 1.47, 0, 0.5, 0.48, 0.5, green); // head y:[1.23..1.71]
          box(-0.12, 1.54, -0.26, 0.1, 0.1, 0.02, face);
          box(0.12, 1.54, -0.26, 0.1, 0.1, 0.02, face);
          box(0, 1.40, -0.26, 0.14, 0.14, 0.02, face);
          box(-0.1, 1.32, -0.26, 0.08, 0.12, 0.02, face);
          box(0.1, 1.32, -0.26, 0.08, 0.12, 0.02, face);
          box(0, 0.84, 0, 0.5, 0.76, 0.28, green); // torso y:[0.46..1.22] z:[-0.14..0.14]
          box(-0.16, 0.225, -0.26, 0.22, 0.45, 0.22, green, swing, 0.225);
          box(0.16, 0.225, -0.26, 0.22, 0.45, 0.22, green, -swing, 0.225);
          box(-0.16, 0.225, 0.26, 0.22, 0.45, 0.22, green, -swing, 0.225);
          box(0.16, 0.225, 0.26, 0.22, 0.45, 0.22, green, swing, 0.225);
          break;
        }
        case 'spider': {
          const dark: [number, number, number, number] = [0.16, 0.14, 0.15, 1];
          const eye: [number, number, number, number] = [0.95, 0.1, 0.1, 1];
          box(0, 0.42, 0.34, 0.72, 0.5, 0.68, dark); // abdomen z:[0.00..0.68]
          box(0, 0.38, -0.02, 0.38, 0.32, 0.3, [0.19, 0.16, 0.18, 1]); // thorax connecting abdomen & head
          box(0, 0.38, -0.25, 0.46, 0.36, 0.46, [0.22, 0.18, 0.2, 1]); // head z:[-0.48..-0.02]
          // 8 red eyes (2 main + 2 outer + 4 lower)
          box(-0.11, 0.44, -0.49, 0.07, 0.06, 0.02, eye);
          box(0.11, 0.44, -0.49, 0.07, 0.06, 0.02, eye);
          box(-0.19, 0.44, -0.49, 0.05, 0.05, 0.02, eye);
          box(0.19, 0.44, -0.49, 0.05, 0.05, 0.02, eye);
          box(-0.07, 0.36, -0.49, 0.04, 0.04, 0.02, eye);
          box(0.07, 0.36, -0.49, 0.04, 0.04, 0.02, eye);
          box(-0.14, 0.36, -0.49, 0.04, 0.04, 0.02, eye);
          box(0.14, 0.36, -0.49, 0.04, 0.04, 0.02, eye);
          for (let li = 0; li < 4; li++) {
            const zOff = -0.14 + li * 0.16;
            const s = (li % 2 === 0 ? 1 : -1) * swing * 0.5;
            box(-0.56, 0.24, zOff, 0.66, 0.1, 0.1, dark, s, 0.1, 0.38);
            box(0.56, 0.24, zOff, 0.66, 0.1, 0.1, dark, -s, 0.1, -0.38);
          }
          break;
        }
      }
    }
    gl.bindVertexArray(null);
  }

  /**
   * Renders first-person right arm or held 3D item/block in view space!
   */
  renderFirstPersonHand(
    heldItemId: number,
    swingProgress: number, // 0..1
    walkBob: number,
    bowCharge: number, // 0..1
    eatProgress: number,
    aspect: number,
    light: number,
    texArray: WebGLTexture
  ): void {
    const gl = this.gl;
    gl.clear(gl.DEPTH_BUFFER_BIT);

    const proj = this.handProj;
    identityMat4(proj);
    // Narrow 70deg viewspace projection for held item
    const f = 1 / Math.tan((70 * Math.PI) / 360);
    proj[0] = f / aspect;
    proj[5] = f;
    proj[10] = -(10 + 0.1) / (10 - 0.1);
    proj[11] = -1;
    proj[14] = (-2 * 10 * 0.1) / (10 - 0.1);
    proj[15] = 0;

    const swingSin = Math.sin(swingProgress * Math.PI);
    const swingSqrt = Math.sin(Math.sqrt(swingProgress) * Math.PI);

    identityMat4(this.baseMat);
    const bobX = Math.cos(walkBob) * 0.03;
    const bobY = Math.abs(Math.sin(walkBob)) * -0.03;

    if (heldItemId <= 0) {
      // Bare Steve arm
      translateMat4(
        this.baseMat,
        0.52 - swingSqrt * 0.35 + bobX,
        -0.55 + Math.sin(swingProgress * swingProgress * Math.PI) * -0.25 + swingSin * 0.18 + bobY,
        -0.78 - swingSqrt * 0.25
      );
      rotateYMat4(this.baseMat, 0.42 + swingSqrt * 0.45);
      rotateXMat4(this.baseMat, -0.52 - swingSin * 0.65);
      rotateZMat4(this.baseMat, -0.25);

      gl.useProgram(this.prog);
      this.drawSolidBox(proj, this.baseMat, 0, 0, 0, 0.24, 0.72, 0.24, [0.78, 0.56, 0.43, 1], light, 0, [0, 0, 0], 50, 100);
      this.drawSolidBox(proj, this.baseMat, 0, -0.3, 0, 0.25, 0.25, 0.25, [0.12, 0.58, 0.62, 1], light, 0, [0, 0, 0], 50, 100);
      gl.bindVertexArray(null);
      return;
    }

    const def = getItemDef(heldItemId);
    const foodProgress = def && def.foodPoints > 0 ? clamp(eatProgress, 0, 1) : 0;
    const eatApproach = smoothstep(0, 0.22, foodProgress);
    const eatChew = Math.sin(foodProgress * Math.PI * 16);

    if (foodProgress > 0) {
      identityMat4(this.baseMat);
      translateMat4(
        this.baseMat,
        0.52 + bobX,
        -0.55 + eatApproach * 0.27 + bobY + eatChew * 0.016,
        -0.78 + eatApproach * 0.1
      );
      rotateYMat4(this.baseMat, 0.42);
      rotateXMat4(this.baseMat, -0.52 - eatApproach * 0.48 - eatChew * 0.04);
      rotateZMat4(this.baseMat, -0.25);

      gl.useProgram(this.prog);
      this.drawSolidBox(proj, this.baseMat, 0, 0, 0, 0.24, 0.72, 0.24, [0.78, 0.56, 0.43, 1], light, 0, [0, 0, 0], 50, 100);
      this.drawSolidBox(proj, this.baseMat, 0, -0.3, 0, 0.25, 0.25, 0.25, [0.12, 0.58, 0.62, 1], light, 0, [0, 0, 0], 50, 100);
      gl.bindVertexArray(null);
    }

    if (def?.blockId !== undefined && isBlockItem(heldItemId)) {
      translateMat4(
        this.baseMat,
        0.54 - swingSqrt * 0.38 + bobX,
        -0.46 + swingSin * 0.22 + bobY,
        -0.9 - swingSqrt * 0.2
      );
      rotateYMat4(this.baseMat, 0.72 + swingSqrt * 0.35);
      rotateXMat4(this.baseMat, -swingSin * 0.6);
      scaleMat4(this.baseMat, 0.38, 0.38, 0.38);
      this.drawBlockModel(proj, texArray, def.blockId, this.baseMat, light, [1, 1, 1, 1], [0, 0, 0], 50, 100);
      gl.bindVertexArray(null);
      return;
    }

    const tex = this.getItemTexture(heldItemId);
    if (tex) {
      identityMat4(this.baseMat);
      translateMat4(
        this.baseMat,
        0.48 - swingSqrt * 0.38 + bobX - bowCharge * 0.14 - eatApproach * 0.12,
        -0.38 + swingSin * 0.2 + bobY + eatApproach * 0.32 + eatChew * 0.025,
        -0.78 - swingSqrt * 0.24 + bowCharge * 0.08 + eatApproach * 0.16
      );
      rotateYMat4(this.baseMat, -0.35 + swingSqrt * 0.55 + eatApproach * 0.2);
      rotateZMat4(this.baseMat, 0.18 + swingSin * 0.72 - eatApproach * 0.4 - eatChew * 0.06);
      scaleMat4(this.baseMat, 0.48, 0.48, 0.48);

      gl.useProgram(this.prog);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(this.uProg.u_tex, 1);
      gl.uniform1f(this.uProg.u_useTex, 1);
      gl.uniformMatrix4fv(this.uProg.u_model, false, this.baseMat);
      gl.uniformMatrix4fv(this.uProg.u_viewProj, false, proj);
      gl.uniform3f(this.uProg.u_cameraPos, 0, 0, 0);
      gl.uniform4f(this.uProg.u_tint, 1, 1, 1, 1);
      gl.uniform1f(this.uProg.u_light, light);
      gl.uniform1f(this.uProg.u_hurtFlash, 0);
      gl.uniform3f(this.uProg.u_fogColor, 0, 0, 0);
      gl.uniform1f(this.uProg.u_fogStart, 50);
      gl.uniform1f(this.uProg.u_fogEnd, 100);
      gl.bindVertexArray(this.quadVao);
      gl.drawArrays(gl.TRIANGLES, 0, 12);
      gl.bindVertexArray(null);
    }
  }

}
