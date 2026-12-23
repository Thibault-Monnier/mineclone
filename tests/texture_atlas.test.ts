import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEX_PIXELS, TextureAtlas } from '../src/textures/TextureAtlas';
import { TexId } from '../src/textures/TexIds';

function stubCanvasDocument() {
  const createElement = vi.fn(() => {
    const context = {
      createImageData: vi.fn(() => ({ data: new Uint8ClampedArray(TEX_PIXELS) })),
      putImageData: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    return {
      width: 0,
      height: 0,
      getContext: () => context,
    } as unknown as HTMLCanvasElement;
  });
  vi.stubGlobal('document', { createElement });
  return createElement;
}

describe('TextureAtlas layer canvases', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reuses canvases for identical layer and tint pairs', () => {
    const createElement = stubCanvasDocument();
    const atlas = new TextureAtlas();

    const grass = atlas.renderLayerToCanvas(TexId.GrassTop, [132, 188, 78]);

    expect(atlas.renderLayerToCanvas(TexId.GrassTop, [132, 188, 78])).toBe(grass);
    expect(atlas.renderLayerToCanvas(TexId.GrassTop, [95, 168, 52])).not.toBe(grass);
    expect(atlas.renderLayerToCanvas(TexId.GrassTop)).not.toBe(grass);
    expect(createElement).toHaveBeenCalledTimes(3);
  });

  it('refreshes animated layer canvases without discarding static layers', () => {
    stubCanvasDocument();
    const atlas = new TextureAtlas();
    const water = atlas.renderLayerToCanvas(TexId.WaterStill);
    const stone = atlas.renderLayerToCanvas(TexId.Stone);

    atlas.updateAnimated(1);

    expect(atlas.renderLayerToCanvas(TexId.WaterStill)).not.toBe(water);
    expect(atlas.renderLayerToCanvas(TexId.Stone)).toBe(stone);
  });
});