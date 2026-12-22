import { ItemStack } from '../registry/items';

export type MobKind =
  | 'pig'
  | 'cow'
  | 'sheep'
  | 'chicken'
  | 'zombie'
  | 'skeleton'
  | 'creeper'
  | 'spider';

export type EntityKind = MobKind | 'item' | 'arrow' | 'tnt' | 'falling_block';

export interface RenderableEntity {
  uid: number;
  kind: EntityKind;
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  yaw: number;
  pitch: number;
  walkPhase: number;
  walkSpeed: number;
  hurtTimer: number;
  onGround: boolean;
  // Mob-specific
  sheared?: boolean;
  fuseProgress?: number; // 0..1 for creeper or TNT
  // Item-specific
  itemStack?: ItemStack;
  ageTicks?: number;
  // Falling block
  blockId?: number;
}
