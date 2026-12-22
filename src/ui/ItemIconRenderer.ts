import { BlockId, RenderShape, getBlockDef } from '../registry/blocks';
import { ItemId, ToolTier, getItemDef } from '../registry/items';
import { TexId } from '../textures/TexIds';
import { TextureAtlas } from '../textures/TextureAtlas';

function tierColor(tier: ToolTier): [string, string] {
  switch (tier) {
    case ToolTier.Wood:
      return ['#a87d48', '#6e4e26'];
    case ToolTier.Stone:
      return ['#9e9e9e', '#636363'];
    case ToolTier.Iron:
      return ['#e6eaee', '#8f99a3'];
    case ToolTier.Gold:
      return ['#fce844', '#b88c14'];
    case ToolTier.Diamond:
      return ['#58f0f2', '#1fa6b0'];
    default:
      return ['#cccccc', '#777777'];
  }
}

export type BlockIconKind =
  | 'cube' | 'slab' | 'stairs' | 'fence' | 'fence-gate' | 'pane' | 'door' | 'trapdoor'
  | 'torch' | 'cross' | 'crop' | 'fluid' | 'cactus' | 'bed' | 'chest' | 'ladder' | 'vine'
  | 'rail' | 'snow-layer' | 'redstone-dust' | 'lever' | 'button' | 'pressure-plate' | 'portal'
  | 'fire' | 'lantern' | 'lily-pad';

export function getBlockIconKind(shape: number): BlockIconKind {
  switch (shape) {
    case RenderShape.Slab: return 'slab';
    case RenderShape.Stairs: return 'stairs';
    case RenderShape.Fence: return 'fence';
    case RenderShape.FenceGate: return 'fence-gate';
    case RenderShape.Pane: return 'pane';
    case RenderShape.Door: return 'door';
    case RenderShape.Trapdoor: return 'trapdoor';
    case RenderShape.Torch: return 'torch';
    case RenderShape.Cross: return 'cross';
    case RenderShape.Crop: return 'crop';
    case RenderShape.Fluid: return 'fluid';
    case RenderShape.Cactus: return 'cactus';
    case RenderShape.Bed: return 'bed';
    case RenderShape.Chest: return 'chest';
    case RenderShape.Ladder: return 'ladder';
    case RenderShape.Vine: return 'vine';
    case RenderShape.Rail: return 'rail';
    case RenderShape.SnowLayer: return 'snow-layer';
    case RenderShape.RedstoneDust: return 'redstone-dust';
    case RenderShape.Lever: return 'lever';
    case RenderShape.Button: return 'button';
    case RenderShape.PressurePlate: return 'pressure-plate';
    case RenderShape.Portal: return 'portal';
    case RenderShape.Fire: return 'fire';
    case RenderShape.Lantern: return 'lantern';
    case RenderShape.LilyPad: return 'lily-pad';
    default: return 'cube';
  }
}

export class ItemIconRenderer {
  private readonly atlas: TextureAtlas;
  private readonly urlCache = new Map<number, string>();
  private readonly canvasCache = new Map<number, HTMLCanvasElement>();

  constructor(atlas: TextureAtlas) {
    this.atlas = atlas;
  }

  getIconCanvas(itemId: number): HTMLCanvasElement {
    const cached = this.canvasCache.get(itemId);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const def = getItemDef(itemId);
    if (def?.blockId !== undefined && def.id < 1000) {
      this.drawBlockIcon(ctx, def.blockId);
    } else {
      this.drawItemSprite(ctx, itemId);
    }

    this.canvasCache.set(itemId, canvas);
    return canvas;
  }

  getIconDataUrl(itemId: number): string {
    let url = this.urlCache.get(itemId);
    if (url) return url;
    url = this.getIconCanvas(itemId).toDataURL();
    this.urlCache.set(itemId, url);
    return url;
  }

  private drawBlockIcon(ctx: CanvasRenderingContext2D, blockId: number): void {
    const b = getBlockDef(blockId);
    const tint: [number, number, number] | undefined =
      b.tint === 'grass'
        ? [132, 188, 78]
        : b.tint === 'foliage'
        ? [95, 168, 52]
        : b.tint === 'water'
        ? [63, 118, 228]
        : b.tint === 'redstone'
        ? [220, 42, 42]
        : undefined;

    const kind = getBlockIconKind(b.shape);
    const layer = (index: number, layerTint = tint) => this.atlas.renderLayerToCanvas(b.textures[index], layerTint);
    const polygon = (image: HTMLCanvasElement, points: Array<[number, number]>, shade = 0, alpha = 1) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(image, 0, 0, 32, 32);
      if (shade > 0) {
        ctx.fillStyle = `rgba(0,0,0,${shade})`;
        ctx.fillRect(0, 0, 32, 32);
      }
      ctx.restore();
    };

    if (kind === 'door') {
      ctx.drawImage(layer(0), 6, 2, 20, 14);
      ctx.drawImage(layer(1), 6, 16, 20, 14);
      ctx.strokeStyle = 'rgba(18,18,18,0.65)';
      ctx.strokeRect(6.5, 2.5, 19, 27);
      return;
    }
    if (kind === 'cross' || kind === 'crop' || kind === 'vine' || kind === 'fire') {
      ctx.drawImage(layer(0), 2, 2, 28, 28);
      return;
    }
    if (kind === 'portal') {
      ctx.fillStyle = '#21142f';
      ctx.fillRect(6, 2, 20, 28);
      ctx.drawImage(layer(0), 8, 4, 16, 24);
      ctx.strokeStyle = '#7650a0';
      ctx.strokeRect(6.5, 2.5, 19, 27);
      return;
    }
    if (kind === 'torch' || kind === 'lantern') {
      if (kind === 'torch') {
        ctx.drawImage(layer(0), 10, 8, 12, 21);
      } else {
        ctx.drawImage(layer(0), 8, 5, 16, 23);
        ctx.strokeStyle = '#55504a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(12, 5);
        ctx.lineTo(12, 2);
        ctx.lineTo(20, 2);
        ctx.lineTo(20, 5);
        ctx.stroke();
      }
      return;
    }
    if (kind === 'ladder') {
      const image = layer(0);
      ctx.drawImage(image, 7, 3, 18, 26);
      ctx.fillStyle = '#8b6338';
      for (const y of [8, 14, 20, 26]) ctx.fillRect(8, y, 16, 2);
      return;
    }
    if (kind === 'rail') {
      ctx.drawImage(layer(0), 3, 10, 26, 18);
      return;
    }
    if (kind === 'lily-pad') {
      ctx.drawImage(layer(0), 2, 13, 28, 13);
      return;
    }
    if (kind === 'bed') {
      ctx.drawImage(layer(0), 4, 8, 24, 13);
      ctx.drawImage(layer(2), 4, 17, 24, 8);
      ctx.fillStyle = '#7e5c34';
      ctx.fillRect(5, 23, 4, 5);
      ctx.fillRect(23, 23, 4, 5);
      return;
    }
    if (kind === 'trapdoor') {
      ctx.drawImage(layer(0), 4, 7, 24, 18);
      ctx.strokeStyle = 'rgba(18,18,18,0.68)';
      ctx.strokeRect(4.5, 7.5, 23, 17);
      return;
    }
    if (kind === 'fence' || kind === 'fence-gate' || kind === 'pane') {
      const image = layer(2, kind === 'pane' ? [142, 204, 218] : tint);
      if (kind === 'pane') {
        ctx.drawImage(image, 13, 3, 6, 26);
        ctx.drawImage(image, 4, 13, 24, 6);
      } else if (kind === 'fence') {
        ctx.drawImage(image, 13, 3, 6, 27);
        ctx.drawImage(image, 4, 9, 24, 5);
        ctx.drawImage(image, 4, 20, 24, 5);
      } else {
        ctx.drawImage(image, 4, 8, 5, 17);
        ctx.drawImage(image, 23, 8, 5, 17);
        ctx.drawImage(image, 8, 9, 16, 4);
        ctx.drawImage(image, 8, 20, 16, 4);
      }
      return;
    }
    if (kind === 'button') {
      ctx.drawImage(layer(0), 9, 13, 14, 7);
      ctx.strokeStyle = 'rgba(18,18,18,0.7)';
      ctx.strokeRect(9.5, 13.5, 13, 6);
      return;
    }
    if (kind === 'lever') {
      ctx.drawImage(layer(0), 6, 20, 20, 8);
      ctx.strokeStyle = '#62472c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(16, 22);
      ctx.lineTo(21, 9);
      ctx.stroke();
      ctx.fillStyle = '#9b6333';
      ctx.fillRect(19, 7, 5, 5);
      return;
    }
    if (kind === 'pressure-plate' || kind === 'snow-layer') {
      const top = layer(0);
      const left = layer(2);
      const right = layer(5);
      const y = kind === 'snow-layer' ? 22 : 20;
      polygon(top, [[16, y - 6], [28, y], [16, y + 6], [4, y]]);
      polygon(left, [[4, y], [16, y + 6], [16, y + 9], [4, y + 3]], 0.18);
      polygon(right, [[16, y + 6], [28, y], [28, y + 3], [16, y + 9]], 0.34);
      return;
    }
    if (kind === 'redstone-dust') {
      ctx.drawImage(layer(0, [228, 38, 38]), 3, 9, 26, 17);
      return;
    }
    if (kind === 'cactus') {
      ctx.drawImage(layer(0), 10, 4, 12, 8);
      ctx.drawImage(layer(2), 7, 10, 12, 19);
      ctx.drawImage(layer(5), 16, 10, 12, 19);
      ctx.strokeStyle = 'rgba(18,18,18,0.55)';
      ctx.strokeRect(7.5, 10.5, 20, 18);
      return;
    }
    if (kind === 'chest') {
      const top = layer(0);
      const left = layer(2);
      const right = layer(5);
      ctx.drawImage(top, 4, 7, 24, 12);
      ctx.drawImage(left, 4, 13, 12, 15);
      ctx.drawImage(right, 16, 13, 12, 15);
      ctx.strokeStyle = 'rgba(35,20,8,0.75)';
      ctx.beginPath();
      ctx.moveTo(4, 15);
      ctx.lineTo(28, 15);
      ctx.moveTo(16, 15);
      ctx.lineTo(16, 28);
      ctx.stroke();
      ctx.fillStyle = '#e2c36d';
      ctx.fillRect(14, 17, 4, 5);
      return;
    }
    if (kind === 'stairs') {
      const top = layer(0);
      const left = layer(2);
      const right = layer(5);
      polygon(left, [[4, 10], [16, 16], [16, 30], [4, 24]], 0.18);
      polygon(right, [[16, 16], [28, 10], [28, 24], [16, 30]], 0.34);
      polygon(left, [[4, 18], [16, 24], [16, 30], [4, 24]], 0.18);
      polygon(right, [[16, 24], [28, 18], [28, 24], [16, 30]], 0.34);
      polygon(top, [[4, 10], [16, 4], [28, 10], [16, 16]]);
      polygon(top, [[4, 18], [16, 12], [28, 18], [16, 24]]);
      return;
    }
    if (kind === 'fluid') {
      const top = layer(0);
      const left = layer(2);
      const right = layer(5);
      ctx.save();
      ctx.globalAlpha = 0.82;
      polygon(left, [[4, 10], [16, 16], [16, 25], [4, 19]], 0.12, 0.9);
      polygon(right, [[16, 16], [28, 10], [28, 19], [16, 25]], 0.2, 0.9);
      polygon(top, [[4, 10], [16, 4], [28, 10], [16, 16]], 0, 0.95);
      ctx.restore();
      return;
    }

    // Isometric 3D block thumbnail
    const topC = this.atlas.renderLayerToCanvas(b.textures[0], b.id === BlockId.GrassBlock ? [132, 188, 78] : tint);
    const sideTint = b.tint === 'foliage' || b.tint === 'water' ? tint : undefined;
    const leftC = this.atlas.renderLayerToCanvas(b.textures[2], sideTint);
    const rightC = this.atlas.renderLayerToCanvas(b.textures[5], sideTint);

    const yCut = kind === 'slab' ? 0.5 : 1.0;

    // Top diamond
    ctx.save();
    ctx.translate(16, kind === 'slab' ? 11 : 4);
    ctx.transform(0.75, 0.375, -0.75, 0.375, 0, 0);
    ctx.drawImage(topC, 0, 0, 16, 16);
    ctx.restore();

    // Left face
    ctx.save();
    ctx.translate(4, kind === 'slab' ? 17 : 10);
    ctx.transform(0.75, 0.375, 0, 0.88 * yCut, 0, 0);
    ctx.drawImage(leftC, 0, 0, 16, 16);
    if (b.id === BlockId.GrassBlock) {
      const ov = this.atlas.renderLayerToCanvas(TexId.GrassSideOverlay, [132, 188, 78]);
      ctx.drawImage(ov, 0, 0, 16, 16);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, 0, 16, 16);
    ctx.restore();

    // Right face
    ctx.save();
    ctx.translate(16, kind === 'slab' ? 23 : 16);
    ctx.transform(0.75, -0.375, 0, 0.88 * yCut, 0, 0);
    ctx.drawImage(rightC, 0, 0, 16, 16);
    if (b.id === BlockId.GrassBlock) {
      const ov = this.atlas.renderLayerToCanvas(TexId.GrassSideOverlay, [132, 188, 78]);
      ctx.drawImage(ov, 0, 0, 16, 16);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(0, 0, 16, 16);
    ctx.restore();

    const top = kind === 'slab' ? 11 : 4;
    const shoulder = kind === 'slab' ? 17 : 10;
    const base = kind === 'slab' ? 30.04 : 30;
    ctx.strokeStyle = 'rgba(18, 18, 18, 0.62)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(16, top);
    ctx.lineTo(28, top + 6);
    ctx.lineTo(28, base - 6);
    ctx.lineTo(16, base);
    ctx.lineTo(4, base - 6);
    ctx.lineTo(4, shoulder);
    ctx.lineTo(16, shoulder + 6);
    ctx.lineTo(28, shoulder);
    ctx.lineTo(16, top);
    ctx.moveTo(16, shoulder + 6);
    ctx.lineTo(16, base);
    ctx.stroke();
  }

  private px(ctx: CanvasRenderingContext2D, x: number, y: number, col: string, w = 1, h = 1): void {
    ctx.fillStyle = col;
    ctx.fillRect(x * 2, y * 2, w * 2, h * 2);
  }

  private drawItemSprite(ctx: CanvasRenderingContext2D, itemId: number): void {
    const def = getItemDef(itemId);
    if (!def) return;

    // Tools & Swords
    if (itemId >= ItemId.WoodenPickaxe && itemId <= ItemId.DiamondSword) {
      const [light, dark] = tierColor(def.toolTier);
      const kind = (itemId - ItemId.WoodenPickaxe) % 5; // 0=pick,1=axe,2=shovel,3=hoe,4=sword
      if (kind !== 4) {
        // Diagonal handle
        for (let i = 2; i <= 10; i++) {
          this.px(ctx, i, 15 - i, '#7a5428');
          this.px(ctx, i + 1, 15 - i, '#593b1a');
        }
      }
      if (kind === 0) {
        // Pickaxe head
        for (let i = 5; i <= 12; i++) this.px(ctx, i, 2, light);
        for (let i = 6; i <= 11; i++) this.px(ctx, i, 3, dark);
        this.px(ctx, 13, 3, light, 1, 7);
        this.px(ctx, 12, 4, dark, 1, 6);
      } else if (kind === 1) {
        // Axe head
        this.px(ctx, 9, 2, light, 4, 4);
        this.px(ctx, 8, 3, dark, 4, 4);
        this.px(ctx, 11, 6, light, 2, 2);
      } else if (kind === 2) {
        // Shovel head
        this.px(ctx, 10, 2, light, 4, 4);
        this.px(ctx, 11, 3, dark, 2, 2);
      } else if (kind === 3) {
        // Hoe head
        this.px(ctx, 6, 2, light, 7, 2);
        this.px(ctx, 7, 3, dark, 5, 1);
        this.px(ctx, 10, 4, '#7a5428', 2, 1);
      } else {
        // Sword
        this.px(ctx, 2, 13, '#6e4a22', 2, 2);
        this.px(ctx, 4, 11, '#583b1a', 2, 2);
        this.px(ctx, 4, 9, dark, 4, 1);
        this.px(ctx, 6, 11, dark, 1, 3);
        for (let i = 0; i < 8; i++) {
          this.px(ctx, 6 + i, 9 - i, light, 2, 2);
          this.px(ctx, 7 + i, 9 - i, dark, 1, 1);
        }
      }
      return;
    }

    // Armor
    if (itemId >= ItemId.LeatherHelmet && itemId <= ItemId.DiamondBoots) {
      const idx = (itemId - ItemId.LeatherHelmet) % 4;
      const tier = Math.floor((itemId - ItemId.LeatherHelmet) / 4);
      const colors: [string, string][] = [
        ['#9e5a32', '#6e3b1e'],
        ['#dce2e8', '#8a929a'],
        ['#fce244', '#b88a12'],
        ['#52eef2', '#1ea2aa'],
      ];
      const [c1, c2] = colors[tier];
      if (idx === 0) {
        this.px(ctx, 4, 4, c1, 8, 7);
        ctx.clearRect(12, 16, 8, 6);
        this.px(ctx, 4, 4, c2, 8, 1);
      } else if (idx === 1) {
        this.px(ctx, 2, 3, c1, 12, 5);
        this.px(ctx, 4, 5, c1, 8, 9);
        ctx.clearRect(12, 6, 8, 4);
        this.px(ctx, 5, 6, c2, 6, 2);
      } else if (idx === 2) {
        this.px(ctx, 4, 3, c1, 8, 4);
        this.px(ctx, 4, 7, c1, 3, 7);
        this.px(ctx, 9, 7, c1, 3, 7);
        this.px(ctx, 4, 3, c2, 8, 1);
      } else {
        this.px(ctx, 3, 8, c1, 4, 6);
        this.px(ctx, 9, 8, c1, 4, 6);
        this.px(ctx, 2, 12, c2, 5, 2);
        this.px(ctx, 9, 12, c2, 5, 2);
      }
      return;
    }

    // Specific iconic items
    switch (itemId) {
      case ItemId.Stick:
        for (let i = 3; i <= 12; i++) this.px(ctx, i, 15 - i, '#8c6230', 2, 2);
        return;
      case ItemId.IronNugget:
        this.px(ctx, 6, 8, '#b9c3cc', 5, 3);
        this.px(ctx, 7, 7, '#edf1f4', 3, 2);
        this.px(ctx, 8, 10, '#8b949c', 2, 1);
        return;
      case ItemId.GoldNugget:
        this.px(ctx, 6, 8, '#d7a928', 5, 3);
        this.px(ctx, 7, 7, '#ffe774', 3, 2);
        this.px(ctx, 8, 10, '#a87416', 2, 1);
        return;
      case ItemId.NetheriteScrap:
        this.px(ctx, 5, 5, '#5e5147', 7, 7);
        this.px(ctx, 6, 4, '#a18c75', 4, 3);
        this.px(ctx, 8, 8, '#332d29', 3, 3);
        return;
      case ItemId.NetheriteIngot:
        this.px(ctx, 3, 9, '#4d4744', 10, 4);
        this.px(ctx, 5, 6, '#958b7e', 7, 4);
        this.px(ctx, 7, 5, '#c2b49f', 4, 2);
        return;
      case ItemId.Snowball:
        this.px(ctx, 5, 5, '#dfeeff', 6, 6);
        this.px(ctx, 6, 4, '#ffffff', 5, 7);
        this.px(ctx, 7, 6, '#ffffff', 2, 2);
        return;
      case ItemId.Quartz:
        this.px(ctx, 5, 4, '#f2eee6', 6, 8);
        this.px(ctx, 4, 6, '#d8d2c8', 2, 4);
        this.px(ctx, 8, 5, '#ffffff', 3, 3);
        return;
      case ItemId.ClayBall:
        this.px(ctx, 5, 5, '#9b8876', 6, 6);
        this.px(ctx, 6, 4, '#c2aa91', 4, 3);
        return;
      case ItemId.Coal:
      case ItemId.Charcoal:
        this.px(ctx, 4, 4, '#2b2b2b', 8, 8);
        this.px(ctx, 5, 3, '#1b1b1b', 6, 9);
        this.px(ctx, 6, 5, '#464646', 3, 3);
        return;
      case ItemId.IronIngot:
      case ItemId.GoldIngot:
      case ItemId.CopperIngot:
      case ItemId.Brick:
      case ItemId.NetherBrick: {
        const map: Record<number, [string, string]> = {
          [ItemId.IronIngot]: ['#eceff2', '#9ba3ab'],
          [ItemId.GoldIngot]: ['#fde642', '#bd8b14'],
          [ItemId.CopperIngot]: ['#df7a48', '#8f4726'],
          [ItemId.Brick]: ['#b8543a', '#7a3322'],
          [ItemId.NetherBrick]: ['#4b2429', '#2b1418'],
        };
        const [a, b] = map[itemId];
        this.px(ctx, 3, 6, b, 10, 6);
        this.px(ctx, 4, 5, a, 8, 5);
        return;
      }
      case ItemId.Diamond:
        this.px(ctx, 5, 3, '#4df0f4', 6, 10);
        this.px(ctx, 3, 5, '#2ec8d4', 10, 6);
        this.px(ctx, 6, 5, '#b6feff', 3, 3);
        return;
      case ItemId.Emerald:
        this.px(ctx, 5, 3, '#2de065', 6, 10);
        this.px(ctx, 4, 5, '#189e40', 8, 6);
        this.px(ctx, 6, 5, '#a2ffc0', 3, 3);
        return;
      case ItemId.Redstone:
        this.px(ctx, 3, 10, '#8e111b', 3, 2);
        this.px(ctx, 6, 8, '#e21e2e', 2, 2);
        this.px(ctx, 8, 6, '#f14a42', 2, 2);
        this.px(ctx, 10, 8, '#c91c28', 2, 2);
        this.px(ctx, 12, 10, '#8e111b', 2, 2);
        return;
      case ItemId.GlowstoneDust:
        this.px(ctx, 4, 8, '#c58a22', 2, 3);
        this.px(ctx, 6, 5, '#f5ca42', 3, 4);
        this.px(ctx, 9, 8, '#fff080', 3, 3);
        this.px(ctx, 11, 5, '#dca42e', 2, 3);
        this.px(ctx, 7, 11, '#f0b832', 3, 2);
        return;
      case ItemId.Gunpowder:
        this.px(ctx, 4, 7, '#3c3a39', 3, 2);
        this.px(ctx, 7, 5, '#66615e', 2, 2);
        this.px(ctx, 9, 8, '#4b4846', 4, 2);
        this.px(ctx, 5, 10, '#6d6864', 2, 2);
        this.px(ctx, 10, 11, '#393735', 2, 2);
        return;
      case ItemId.Sugar:
        this.px(ctx, 4, 8, '#d8d8d2', 2, 2);
        this.px(ctx, 6, 6, '#ffffff', 3, 3);
        this.px(ctx, 9, 8, '#e8e8e2', 2, 2);
        this.px(ctx, 11, 6, '#ffffff', 2, 3);
        this.px(ctx, 7, 10, '#c6c8c8', 3, 2);
        return;
      case ItemId.BoneMeal:
        this.px(ctx, 4, 8, '#c8c5b9', 3, 3);
        this.px(ctx, 6, 6, '#f1eee2', 5, 4);
        this.px(ctx, 9, 9, '#e4e0d4', 3, 3);
        this.px(ctx, 5, 11, '#aaa79d', 2, 1);
        return;
      case ItemId.LapisLazuli:
        this.px(ctx, 4, 4, '#2458d6', 8, 8);
        this.px(ctx, 6, 6, '#5c94f8', 4, 4);
        return;
      case ItemId.RawIron:
      case ItemId.RawGold:
      case ItemId.RawCopper: {
        const c = itemId === ItemId.RawIron ? '#d2b49a' : itemId === ItemId.RawGold ? '#f0c832' : '#d67844';
        this.px(ctx, 4, 5, c, 8, 7);
        this.px(ctx, 6, 4, '#fff2d8', 3, 3);
        return;
      }
      case ItemId.Apple:
      case ItemId.GoldenApple:
        this.px(ctx, 7, 2, '#6c4824', 2, 3);
        this.px(ctx, 8, 3, '#4aa832', 3, 2);
        this.px(ctx, 4, 5, itemId === ItemId.GoldenApple ? '#f8d830' : '#d62626', 8, 8);
        this.px(ctx, 5, 6, itemId === ItemId.GoldenApple ? '#fff698' : '#f26262', 2, 2);
        return;
      case ItemId.Bread:
        this.px(ctx, 3, 6, '#c68a38', 10, 6);
        this.px(ctx, 4, 5, '#e2ab56', 8, 4);
        this.px(ctx, 5, 6, '#f2c87a', 2, 2);
        return;
      case ItemId.RawPorkchop:
        this.px(ctx, 5, 5, '#d97578', 7, 3);
        this.px(ctx, 4, 7, '#c94852', 9, 4);
        this.px(ctx, 6, 10, '#b93240', 5, 3);
        this.px(ctx, 6, 6, '#f2b4a5', 2, 2);
        this.px(ctx, 10, 8, '#f2b4a5', 2, 2);
        return;
      case ItemId.CookedPorkchop:
        this.px(ctx, 5, 6, '#8f4b31', 7, 3);
        this.px(ctx, 4, 8, '#b9693e', 9, 4);
        this.px(ctx, 6, 11, '#75402c', 5, 2);
        this.px(ctx, 7, 7, '#e0a36d', 3, 2);
        return;
      case ItemId.RawBeef:
        this.px(ctx, 4, 6, '#a91e34', 8, 6);
        this.px(ctx, 6, 4, '#d83b48', 6, 3);
        this.px(ctx, 5, 8, '#f0a6a0', 2, 2);
        this.px(ctx, 10, 7, '#f0a6a0', 2, 2);
        return;
      case ItemId.CookedBeef:
        this.px(ctx, 4, 7, '#6b3027', 8, 5);
        this.px(ctx, 6, 5, '#a45436', 6, 3);
        this.px(ctx, 5, 9, '#d28a54', 2, 2);
        this.px(ctx, 10, 7, '#d28a54', 2, 2);
        return;
      case ItemId.RawChicken:
        this.px(ctx, 5, 6, '#e2a29a', 6, 5);
        this.px(ctx, 8, 9, '#cc7772', 4, 3);
        this.px(ctx, 10, 11, '#f0e5d6', 4, 2);
        this.px(ctx, 13, 10, '#fff5e8', 2, 4);
        return;
      case ItemId.CookedChicken:
        this.px(ctx, 5, 6, '#c98536', 6, 5);
        this.px(ctx, 8, 9, '#a95b29', 4, 3);
        this.px(ctx, 10, 11, '#f0e5d6', 4, 2);
        this.px(ctx, 13, 10, '#fff5e8', 2, 4);
        this.px(ctx, 6, 7, '#f2c466', 2, 2);
        return;
      case ItemId.RawMutton:
        this.px(ctx, 4, 6, '#a82e3d', 9, 5);
        this.px(ctx, 6, 4, '#d45456', 5, 3);
        this.px(ctx, 7, 8, '#f1d8c6', 2, 2);
        this.px(ctx, 11, 7, '#f1d8c6', 2, 2);
        return;
      case ItemId.CookedMutton:
        this.px(ctx, 4, 7, '#71352b', 9, 5);
        this.px(ctx, 6, 5, '#a85b3d', 5, 3);
        this.px(ctx, 7, 9, '#e7bf8e', 2, 2);
        this.px(ctx, 11, 8, '#e7bf8e', 2, 2);
        return;
      case ItemId.RottenFlesh:
        this.px(ctx, 4, 6, '#536238', 8, 6);
        this.px(ctx, 6, 4, '#78833b', 5, 3);
        this.px(ctx, 5, 9, '#a14b3e', 3, 2);
        this.px(ctx, 10, 7, '#a14b3e', 2, 3);
        return;
      case ItemId.SpiderEye:
        this.px(ctx, 4, 6, '#5d1822', 8, 5);
        this.px(ctx, 6, 5, '#b52d3c', 5, 3);
        this.px(ctx, 8, 7, '#f4d45a', 2, 2);
        return;
      case ItemId.Bow:
        this.px(ctx, 9, 2, '#8b5e2e', 2, 3);
        this.px(ctx, 11, 5, '#8b5e2e', 2, 6);
        this.px(ctx, 9, 11, '#8b5e2e', 2, 3);
        this.px(ctx, 7, 3, '#d4d4d4', 1, 10);
        return;
      case ItemId.Arrow:
        for (let i = 3; i < 12; i++) this.px(ctx, i, 15 - i, '#8c6230');
        this.px(ctx, 11, 3, '#b8c0c8', 3, 3);
        this.px(ctx, 2, 12, '#f2f2f2', 3, 2);
        return;
      case ItemId.Bucket:
      case ItemId.WaterBucket:
      case ItemId.LavaBucket:
        this.px(ctx, 4, 5, '#a6aeb6', 8, 8);
        this.px(ctx, 5, 4, '#d2d8de', 6, 3);
        if (itemId === ItemId.WaterBucket) this.px(ctx, 5, 5, '#3474e8', 6, 3);
        if (itemId === ItemId.LavaBucket) this.px(ctx, 5, 5, '#f26218', 6, 3);
        return;
      case ItemId.FlintAndSteel:
        this.px(ctx, 4, 7, '#cfd6dc', 4, 6);
        this.px(ctx, 8, 4, '#44484c', 4, 5);
        return;
      case ItemId.Shears:
        this.px(ctx, 4, 9, '#d8dee4', 4, 4);
        this.px(ctx, 8, 3, '#c8d0d8', 5, 7);
        return;
      case ItemId.Compass:
        this.px(ctx, 4, 4, '#9ea6ae', 8, 8);
        this.px(ctx, 5, 5, '#32383e', 6, 6);
        this.px(ctx, 7, 6, '#e22626', 2, 4);
        return;
      case ItemId.Clock:
        this.px(ctx, 4, 4, '#f0c428', 8, 8);
        this.px(ctx, 5, 5, '#4684e8', 6, 6);
        this.px(ctx, 7, 5, '#fae244', 2, 3);
        return;
      case ItemId.WheatSeeds:
        this.px(ctx, 5, 6, '#6ca436', 2, 2);
        this.px(ctx, 9, 5, '#7cb842', 2, 2);
        this.px(ctx, 7, 10, '#6ca436', 2, 2);
        return;
      case ItemId.WheatItem:
        for (let i = 3; i < 12; i++) this.px(ctx, i, 14 - i, '#dcb442', 2, 2);
        return;
      case ItemId.Bone:
        this.px(ctx, 4, 10, '#ece8dc', 2, 3);
        this.px(ctx, 10, 3, '#ece8dc', 3, 2);
        for (let i = 5; i <= 10; i++) this.px(ctx, i, 15 - i, '#ece8dc', 2, 2);
        return;
      case ItemId.Book:
        this.px(ctx, 4, 3, '#7e4824', 8, 10);
        this.px(ctx, 5, 4, '#f0eee4', 6, 8);
        return;
      case ItemId.Paper:
        this.px(ctx, 4, 3, '#f2f2ee', 8, 10);
        this.px(ctx, 5, 5, '#cccccc', 6, 1);
        this.px(ctx, 5, 8, '#cccccc', 5, 1);
        return;
      case ItemId.Leather:
        this.px(ctx, 4, 4, '#9a582e', 8, 8);
        this.px(ctx, 5, 5, '#b86c3c', 6, 6);
        return;
      case ItemId.Feather:
        for (let i = 4; i <= 12; i++) this.px(ctx, i, 15 - i, '#eef0f2', 2, 3);
        return;
      case ItemId.String:
        this.px(ctx, 5, 4, '#f0f0f0', 6, 8);
        this.px(ctx, 6, 5, '#b8b8b8', 4, 6);
        return;
      case ItemId.Flint:
        this.px(ctx, 5, 4, '#383838', 6, 8);
        this.px(ctx, 6, 5, '#5a5a5a', 2, 3);
        return;
      case ItemId.MelonSlice:
        this.px(ctx, 4, 6, '#e04238', 8, 6);
        this.px(ctx, 4, 11, '#4ca432', 8, 2);
        return;
      default:
        // Dyes & miscellaneous items
        if (itemId >= ItemId.DyeRed && itemId <= ItemId.DyeGray) {
          const dyeCols = [
            '#c82828', '#e67818', '#f0d228', '#78c824', '#387824',
            '#188c96', '#46b2e0', '#7e30b6', '#eb88aa', '#242428', '#686e72',
          ];
          this.px(ctx, 5, 4, dyeCols[itemId - ItemId.DyeRed] ?? '#fff', 6, 8);
          return;
        }
        this.px(ctx, 4, 4, '#d8d8d8', 8, 8);
    }
  }
}
