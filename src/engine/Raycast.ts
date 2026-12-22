import { AABB, getLookVector } from '../math/math';
import { BlockId, RenderShape, getBlockDef, getBlockSelectionBoxes } from '../registry/blocks';

export interface RaycastBlockHit {
  wx: number;
  wy: number;
  wz: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  normal: [number, number, number];
  blockId: number;
  meta: number;
  distance: number;
  boxes: readonly AABB[];
}

export interface RaycastWorld {
  getBlock(wx: number, wy: number, wz: number): number;
  getMeta(wx: number, wy: number, wz: number): number;
}

function intersectRayAABB(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  box: AABB
): { t: number; normal: [number, number, number] } | null {
  let tMin = -Infinity;
  let tMax = Infinity;
  let enterNormal: [number, number, number] = [0, 0, 0];
  let exitNormal: [number, number, number] = [0, 0, 0];

  const axes: Array<[number, number, number, number, number]> = [
    [ox, dx, box.minX, box.maxX, 0],
    [oy, dy, box.minY, box.maxY, 1],
    [oz, dz, box.minZ, box.maxZ, 2],
  ];

  for (const [o, d, bMin, bMax, axis] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < bMin || o > bMax) return null;
      continue;
    }
    const invD = 1 / d;
    let t1 = (bMin - o) * invD;
    let t2 = (bMax - o) * invD;
    let enterSign = -1;
    let exitSign = 1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      const signTmp = enterSign;
      enterSign = exitSign;
      exitSign = signTmp;
    }
    if (t1 > tMin) {
      tMin = t1;
      enterNormal = [
        axis === 0 ? enterSign : 0,
        axis === 1 ? enterSign : 0,
        axis === 2 ? enterSign : 0,
      ];
    }
    if (t2 < tMax) {
      tMax = t2;
      exitNormal = [
        axis === 0 ? exitSign : 0,
        axis === 1 ? exitSign : 0,
        axis === 2 ? exitSign : 0,
      ];
    }
    if (tMin > tMax) return null;
  }

  if (tMax < 0) return null;
  return tMin >= 0 ? { t: tMin, normal: enterNormal } : { t: tMax, normal: exitNormal };
}

/**
 * Exact Amanatides-Woo 3D DDA raycast against per-block custom selection boxes.
 */
export function raycastBlocks(
  world: RaycastWorld,
  ox: number, oy: number, oz: number,
  yaw: number, pitch: number,
  maxDist = 5.0,
  hitFluids = false
): RaycastBlockHit | null {
  const dir = getLookVector(yaw, pitch);
  const dx = dir.x, dy = dir.y, dz = dir.z;

  let vx = Math.floor(ox);
  let vy = Math.floor(oy);
  let vz = Math.floor(oz);

  const stepX = dx >= 0 ? 1 : -1;
  const stepY = dy >= 0 ? 1 : -1;
  const stepZ = dz >= 0 ? 1 : -1;

  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : 1e9;
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : 1e9;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : 1e9;

  let tMaxX = dx !== 0 ? ((dx > 0 ? vx + 1 - ox : ox - vx) * tDeltaX) : 1e9;
  let tMaxY = dy !== 0 ? ((dy > 0 ? vy + 1 - oy : oy - vy) * tDeltaY) : 1e9;
  let tMaxZ = dz !== 0 ? ((dz > 0 ? vz + 1 - oz : oz - vz) * tDeltaZ) : 1e9;

  let lastNormal: [number, number, number] = [0, 1, 0];
  let tTraveled = 0;

  const maxSteps = Math.ceil(maxDist * (Math.abs(dx) + Math.abs(dy) + Math.abs(dz))) + 3;
  for (let steps = 0; steps < maxSteps && tTraveled <= maxDist; steps++) {
    const id = world.getBlock(vx, vy, vz);
    if (id !== BlockId.Air) {
      const def = getBlockDef(id);
      if (hitFluids && def.shape === RenderShape.Fluid) {
        const meta = world.getMeta(vx, vy, vz);
        if (steps > 0 && (meta & 7) === 0 && (meta & 8) === 0) {
          const height = Math.max(0.125, 1 - (meta & 7) * 0.125);
          const boxes = [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: height, maxZ: 1 }];
          let bestT = Infinity;
          let normal: [number, number, number] = lastNormal;
          for (const box of boxes) {
            const hit = intersectRayAABB(ox - vx, oy - vy, oz - vz, dx, dy, dz, box);
            if (hit && hit.t > 1e-4 && hit.t <= maxDist && hit.t < bestT) {
              bestT = hit.t;
              normal = hit.normal;
            }
          }
          if (bestT < Infinity) {
            return {
              wx: vx,
              wy: vy,
              wz: vz,
              prevX: vx + normal[0],
              prevY: vy + normal[1],
              prevZ: vz + normal[2],
              normal,
              blockId: id,
              meta,
              distance: bestT,
              boxes,
            };
          }
        }
      }
      if (def.shape !== RenderShape.Fluid) {
        const meta = world.getMeta(vx, vy, vz);
        const boxes = getBlockSelectionBoxes(id, meta);
        let bestT = 1e9;
        let bestNorm: [number, number, number] | null = null;
        for (const box of boxes) {
          const hit = intersectRayAABB(ox - vx, oy - vy, oz - vz, dx, dy, dz, box);
          if (hit && (hit.t > 1e-4 || def.isSolid) && hit.t <= maxDist && hit.t < bestT) {
            bestT = hit.t;
            bestNorm = hit.normal;
          }
        }
        if (bestNorm) {
          const n = bestNorm;
          return {
            wx: vx, wy: vy, wz: vz,
            prevX: vx + n[0],
            prevY: vy + n[1],
            prevZ: vz + n[2],
            normal: n,
            blockId: id,
            meta,
            distance: bestT,
            boxes,
          };
        }
      }
    }

    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        tTraveled = tMaxX;
        vx += stepX;
        tMaxX += tDeltaX;
        lastNormal = [-stepX, 0, 0];
      } else {
        tTraveled = tMaxZ;
        vz += stepZ;
        tMaxZ += tDeltaZ;
        lastNormal = [0, 0, -stepZ];
      }
    } else {
      if (tMaxY < tMaxZ) {
        tTraveled = tMaxY;
        vy += stepY;
        tMaxY += tDeltaY;
        lastNormal = [0, -stepY, 0];
      } else {
        tTraveled = tMaxZ;
        vz += stepZ;
        tMaxZ += tDeltaZ;
        lastNormal = [0, 0, -stepZ];
      }
    }
  }

  return null;
}
