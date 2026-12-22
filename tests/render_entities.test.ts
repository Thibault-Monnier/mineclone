import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMat4 } from '../src/math/math';
import { ItemId } from '../src/registry/items';
import { EntityRenderer } from '../src/render/EntityRenderer';
import { RenderableEntity } from '../src/entities/EntityTypes';

interface EntityRendererHarness {
  gl: WebGL2RenderingContext;
  prog: WebGLProgram;
  cubeVao: WebGLVertexArrayObject;
  quadVao: WebGLVertexArrayObject;
  tmp: Float32Array;
  baseMat: Float32Array;
  handProj: Float32Array;
  uProg: Record<string, WebGLUniformLocation | null>;
  getItemTexture: (itemId: number) => WebGLTexture | null;
}

describe('EntityRenderer camera fog position', () => {
  let renderer: EntityRenderer;
  let uniform3f: ReturnType<typeof vi.fn>;
  let drawArrays: ReturnType<typeof vi.fn>;
  let modelMatrices: Float32Array[];

  beforeEach(() => {
    uniform3f = vi.fn();
    modelMatrices = [];
    drawArrays = vi.fn();
    const uniformMatrix4fv = vi.fn((location: unknown, _transpose: boolean, matrix: Float32List) => {
      if (location === 'u_model') modelMatrices.push(new Float32Array(matrix));
    });
    const gl = {
      TRIANGLES: 4,
      TEXTURE1: 1,
      TEXTURE_2D: 2,
      DEPTH_BUFFER_BIT: 0x0100,
      useProgram: vi.fn(),
      clear: vi.fn(),
      uniformMatrix4fv,
      uniform3f,
      uniform1f: vi.fn(),
      uniform1i: vi.fn(),
      uniform4fv: vi.fn(),
      uniform4f: vi.fn(),
      uniform3fv: vi.fn(),
      bindVertexArray: vi.fn(),
      drawArrays,
      activeTexture: vi.fn(),
      bindTexture: vi.fn(),
    } as unknown as WebGL2RenderingContext;
    const uniformLocation = (name: string) => name as unknown as WebGLUniformLocation;
    renderer = Object.create(EntityRenderer.prototype) as EntityRenderer;
    const harness = renderer as unknown as EntityRendererHarness;
    Object.assign(harness, {
      gl,
      prog: {} as WebGLProgram,
      cubeVao: {} as WebGLVertexArrayObject,
      quadVao: {} as WebGLVertexArrayObject,
      tmp: createMat4(),
      baseMat: createMat4(),
      handProj: createMat4(),
      uProg: Object.fromEntries(
        ['u_model', 'u_viewProj', 'u_cameraPos', 'u_tex', 'u_useTex', 'u_tint', 'u_light', 'u_hurtFlash', 'u_fogColor', 'u_fogStart', 'u_fogEnd']
          .map((name) => [name, uniformLocation(name)])
      ),
      getItemTexture: vi.fn(() => ({} as WebGLTexture)),
    });
  });

  it('uses the supplied camera position for mobs and dropped item sprites', () => {
    const camera: [number, number, number] = [128.5, 72.25, -64.5];
    const base = {
      x: 128,
      y: 70,
      z: -64,
      prevX: 128,
      prevY: 70,
      prevZ: -64,
      yaw: 0,
      pitch: 0,
      walkPhase: 0,
      walkSpeed: 0,
      hurtTimer: 0,
      onGround: true,
    };
    const entities: RenderableEntity[] = [
      { ...base, uid: 1, kind: 'pig' },
      { ...base, uid: 2, kind: 'item', itemStack: { id: ItemId.Bone, count: 1 } },
    ];

    renderer.renderEntities(entities, 1, 0, createMat4(), {} as WebGLTexture, () => 1, [0.7, 0.8, 1], 40, 100, camera);

    const cameraUniforms = uniform3f.mock.calls.filter(([location]) => location === 'u_cameraPos');
    expect(cameraUniforms.length).toBeGreaterThan(1);
    expect(cameraUniforms.every(([, x, y, z]) => [x, y, z].every((value, index) => value === camera[index]))).toBe(true);
  });

  it('uses the supplied camera position for the third-person player avatar', () => {
    const camera: [number, number, number] = [128.5, 72.25, -64.5];

    renderer.renderPlayer(128, 70, -64, 0, 0, [], createMat4(), 1, [0.7, 0.8, 1], 40, 100, camera);

    const cameraUniforms = uniform3f.mock.calls.filter(([location]) => location === 'u_cameraPos');
    expect(cameraUniforms.length).toBeGreaterThan(1);
    expect(cameraUniforms.every(([, x, y, z]) => [x, y, z].every((value, index) => value === camera[index]))).toBe(true);
  });

  it('raises food and the first-person arm while eating', () => {
    const texArray = {} as WebGLTexture;
    renderer.renderFirstPersonHand(ItemId.Apple, 0, 0, 0, 0, 1, 1, texArray);
    const idleItemModel = modelMatrices.at(-1)!;

    modelMatrices = [];
    drawArrays.mockClear();
    renderer.renderFirstPersonHand(ItemId.Apple, 0, 0, 0, 0.5, 1, 1, texArray);
    const eatingItemModel = modelMatrices.at(-1)!;

    expect(eatingItemModel[13]).toBeGreaterThan(idleItemModel[13]);
    expect(eatingItemModel[14]).toBeGreaterThan(idleItemModel[14]);
    expect(drawArrays).toHaveBeenCalledTimes(3);
  });
});