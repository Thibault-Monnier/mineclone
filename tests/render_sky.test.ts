import { describe, expect, it } from 'vitest';
import { SkyRenderer } from '../src/render/SkyRenderer';

describe('SkyRenderer.computeSkyState', () => {
  it('keeps sunlight direction aligned with the rendered sunrise, noon, and sunset', () => {
    const sky = Object.create(SkyRenderer.prototype) as SkyRenderer;
    const sunrise = sky.computeSkyState(0, 'overworld', 'clear', 0, false, false);
    const noon = sky.computeSkyState(6000, 'overworld', 'clear', 0, false, false);
    const sunset = sky.computeSkyState(12000, 'overworld', 'clear', 0, false, false);

    expect(sunrise.sunDir[0]).toBeCloseTo(1);
    expect(sunrise.sunDir[1]).toBeCloseTo(0);
    expect(noon.sunDir[0]).toBeCloseTo(0);
    expect(noon.sunDir[1]).toBeCloseTo(1);
    expect(sunset.sunDir[0]).toBeCloseTo(-1);
    expect(sunset.sunDir[1]).toBeCloseTo(0);
  });

  it('wraps moon phases across eight-day cycles, including negative world time', () => {
    const sky = Object.create(SkyRenderer.prototype) as SkyRenderer;
    const getMoonPhase = (timeOfDayTicks: number) =>
      sky.computeSkyState(timeOfDayTicks, 'overworld', 'clear', 0, false, false).moonPhase;

    expect(getMoonPhase(0)).toBe(0);
    expect(getMoonPhase(3 * 24000)).toBe(3 / 8);
    expect(getMoonPhase(8 * 24000)).toBe(0);
    expect(getMoonPhase(-24000)).toBe(7 / 8);
  });

  it('blends the sky into water and lava fog colors', () => {
    const sky = Object.create(SkyRenderer.prototype) as SkyRenderer;
    const clear = sky.computeSkyState(6000, 'overworld', 'clear', 0, false, false);
    const water = sky.computeSkyState(6000, 'overworld', 'clear', 0, true, false);
    const lava = sky.computeSkyState(6000, 'overworld', 'clear', 0, false, true);

    expect(clear.fogBlend).toBe(0);
    expect(water.fogBlend).toBeGreaterThan(0.9);
    expect(lava.fogBlend).toBeGreaterThan(0.9);
    expect(water.fogColor).not.toEqual(clear.fogColor);
    expect(lava.fogColor).not.toEqual(clear.fogColor);
  });
});