import { getLookVector } from '../math/math';
import { getBlockCollisionBoxes } from '../registry/blocks';

export type CameraMode = 'first-person' | 'third-person-back' | 'third-person-front';
export const THIRD_PERSON_CAMERA_PIVOT_OFFSET = 0.37;

export interface CameraPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  showPlayer: boolean;
}

export interface CameraCollisionWorld {
  getBlock(wx: number, wy: number, wz: number): number;
  getMeta(wx: number, wy: number, wz: number): number;
}

function clipCameraDistance(
  world: CameraCollisionWorld,
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  maxDistance: number
): number {
  const steps = Math.ceil(maxDistance * 20);
  for (let step = 1; step <= steps; step++) {
    const distance = (maxDistance * step) / steps;
    const px = x + dx * distance;
    const py = y + dy * distance;
    const pz = z + dz * distance;
    const bx = Math.floor(px);
    const by = Math.floor(py);
    const bz = Math.floor(pz);
    for (const box of getBlockCollisionBoxes(world.getBlock(bx, by, bz), world.getMeta(bx, by, bz))) {
      if (
        px >= bx + box.minX && px <= bx + box.maxX &&
        py >= by + box.minY && py <= by + box.maxY &&
        pz >= bz + box.minZ && pz <= bz + box.maxZ
      ) {
        return Math.max(0.25, distance - 0.12);
      }
    }
  }
  return maxDistance;
}

export function nextCameraMode(mode: CameraMode): CameraMode {
  if (mode === 'first-person') return 'third-person-back';
  if (mode === 'third-person-back') return 'third-person-front';
  return 'first-person';
}

export function getCameraPose(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  mode: CameraMode,
  distance = 4,
  eyeHeight = 1.62,
  collisionWorld?: CameraCollisionWorld
): CameraPose {
  if (mode === 'first-person') {
    return { x, y: y + eyeHeight, z, yaw, pitch, showPlayer: false };
  }

  const look = getLookVector(yaw, pitch);
  const offset = mode === 'third-person-back' ? -1 : 1;
  const pivotY = y + eyeHeight - THIRD_PERSON_CAMERA_PIVOT_OFFSET;
  const cameraDistance = collisionWorld
    ? clipCameraDistance(collisionWorld, x, pivotY, z, look.x * offset, look.y * offset, look.z * offset, distance)
    : distance;
  return {
    x: x + look.x * cameraDistance * offset,
    y: pivotY + look.y * cameraDistance * offset,
    z: z + look.z * cameraDistance * offset,
    yaw: mode === 'third-person-front' ? yaw + Math.PI : yaw,
    pitch: mode === 'third-person-front' ? -pitch : pitch,
    showPlayer: true,
  };
}