import { describe, expect, it } from 'vitest';
import { getCameraPose, nextCameraMode } from '../src/render/Camera';

describe('Camera perspectives', () => {
  it('cycles through first person, rear third person, and front third person', () => {
    expect(nextCameraMode('first-person')).toBe('third-person-back');
    expect(nextCameraMode('third-person-back')).toBe('third-person-front');
    expect(nextCameraMode('third-person-front')).toBe('first-person');
  });

  it('keeps the first-person camera at eye height', () => {
    const pose = getCameraPose(2, 10, 4, 0.3, -0.2, 'first-person');
    expect(pose).toMatchObject({
      x: 2,
      z: 4,
      yaw: 0.3,
      pitch: -0.2,
      showPlayer: false,
    });
    expect(pose.y).toBeCloseTo(11.62);
    expect(getCameraPose(2, 10, 4, 0, 0, 'first-person', 4, 1.27).y).toBeCloseTo(11.27);
    expect(getCameraPose(2, 10, 4, 0, 0, 'first-person', 4, 0.4).y).toBeCloseTo(10.4);
  });

  it('places rear and front cameras on opposite sides and faces back toward the player', () => {
    const back = getCameraPose(0, 0, 0, 0, 0, 'third-person-back', 4);
    const front = getCameraPose(0, 0, 0, 0, 0, 'third-person-front', 4);

    expect(back).toMatchObject({ z: 4, yaw: 0, pitch: 0, showPlayer: true });
    expect(front).toMatchObject({ z: -4, yaw: Math.PI, pitch: -0, showPlayer: true });
  });

  it('uses the supplied eye height as the third-person camera pivot', () => {
    const sneaking = getCameraPose(0, 0, 0, 0, 0, 'third-person-back', 4, 1.27);
    const swimming = getCameraPose(0, 0, 0, 0, 0, 'third-person-back', 4, 0.4);

    expect(sneaking.y).toBeCloseTo(0.9);
    expect(swimming.y).toBeCloseTo(0.03);
  });

  it('clips third-person cameras before opaque walls', () => {
    const world = {
      getBlock: (_x: number, y: number, z: number) => y === 1 && z === 2 ? 1 : 0,
      getMeta: () => 0,
    };

    const camera = getCameraPose(0.5, 0, 0.5, 0, 0, 'third-person-back', 4, 1.62, world);

    expect(camera.z).toBeLessThan(2);
    expect(camera.z).toBeGreaterThan(1.5);
  });
});