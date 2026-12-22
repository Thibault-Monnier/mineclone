import { describe, expect, it } from 'vitest';
import {
  Frustum,
  aabbIntersects,
  clamp,
  createMat4,
  floorMod,
  getCardinalDirection,
  getLookVector,
  lerp,
  smoothstep,
  lookAtMat4,
  multiplyMat4,
  perspectiveMat4,
} from '../src/math/math';
import { NoiseSampler, SeededRNG, hashCoord2D, hashSeed } from '../src/math/noise';

describe('Math utilities', () => {
  it('clamps, lerps, and computes positive floorMod', () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
    expect(clamp(4, 0, 10)).toBe(4);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(smoothstep(1, 1, 0)).toBe(0);
    expect(smoothstep(1, 1, 1)).toBe(1);
    expect(smoothstep(1, 1, 2)).toBe(1);
    expect(floorMod(-1, 16)).toBe(15);
    expect(floorMod(-16, 16)).toBe(0);
    expect(floorMod(17, 16)).toBe(1);
  });

  it('detects AABB intersections accurately', () => {
    const a = { minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 1 };
    const b = { minX: 0.5, minY: 0.5, minZ: 0.5, maxX: 1.5, maxY: 1.5, maxZ: 1.5 };
    const c = { minX: 1, minY: 0, minZ: 0, maxX: 2, maxY: 1, maxZ: 1 };
    expect(aabbIntersects(a, b)).toBe(true);
    expect(aabbIntersects(a, c)).toBe(false);
  });

  it('maps yaw/pitch to look vectors and cardinal directions', () => {
    const north = getLookVector(0, 0);
    expect(north.x).toBeCloseTo(0);
    expect(north.z).toBeCloseTo(-1);
    expect(getCardinalDirection(0)).toBe(0); // north
    expect(getCardinalDirection(-Math.PI / 2)).toBe(1); // east
    expect(getCardinalDirection(Math.PI)).toBe(2); // south
    expect(getCardinalDirection(Math.PI / 2)).toBe(3); // west
  });

  it('culls AABBs outside view frustum', () => {
    const proj = createMat4();
    const view = createMat4();
    const vp = createMat4();
    perspectiveMat4(proj, Math.PI / 2, 1, 0.1, 100);
    lookAtMat4(view, 0, 0, 0, 0, 0, -1, 0, 1, 0);
    multiplyMat4(vp, proj, view);
    const frustum = new Frustum();
    frustum.extractFromMatrix(vp);
    expect(frustum.intersectsAABB(-1, -1, -12, 1, 1, -10)).toBe(true);
    expect(frustum.intersectsAABB(-1, -1, 10, 1, 1, 12)).toBe(false);
  });
});

describe('Noise & PRNG', () => {
  it('produces deterministic RNG and Simplex noise sequences', () => {
    const s1 = hashSeed('minecraft');
    const s2 = hashSeed('minecraft');
    expect(s1).toBe(s2);
    expect(hashCoord2D(s1, 12, -34)).toBe(hashCoord2D(s2, 12, -34));

    const rA = new SeededRNG(s1);
    const rB = new SeededRNG(s2);
    for (let i = 0; i < 10; i++) {
      expect(rA.next()).toBe(rB.next());
    }

    const nA = new NoiseSampler(s1);
    const nB = new NoiseSampler(s2);
    expect(nA.fbm2D(12.3, -45.6, 4)).toBe(nB.fbm2D(12.3, -45.6, 4));
    expect(nA.noise3D(1.5, 2.5, 3.5)).toBe(nB.noise3D(1.5, 2.5, 3.5));
  });

  it('keeps 3D noise useful for world-generation thresholds', () => {
    const noise = new NoiseSampler(12345);
    let above62 = 0;
    let above68 = 0;
    for (let x = 0; x < 16; x++) {
      for (let y = 0; y < 16; y++) {
        for (let z = 0; z < 16; z++) {
          const value = noise.noise3D(x * 0.17, y * 0.19, z * 0.17);
          if (value > 0.62) above62++;
          if (value > 0.68) above68++;
        }
      }
    }
    expect(above62).toBeGreaterThan(20);
    expect(above68).toBeGreaterThan(5);
  });
});
