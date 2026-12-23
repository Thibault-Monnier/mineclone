import { TexId } from './TexIds';
import { hashCoord2D } from '../math/noise';

export const TEX_SIZE = 16;
export const TEX_PIXELS = TEX_SIZE * TEX_SIZE * 4;

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n | 0;
}

function setPx(buf: Uint8Array, x: number, y: number, r: number, g: number, b: number, a = 255): void {
  if (x < 0 || x >= 16 || y < 0 || y >= 16) return;
  const idx = (y * 16 + x) * 4;
  buf[idx] = clampByte(r);
  buf[idx + 1] = clampByte(g);
  buf[idx + 2] = clampByte(b);
  buf[idx + 3] = clampByte(a);
}

function getPx(buf: Uint8Array, x: number, y: number): [number, number, number, number] {
  const idx = (((y & 15) << 4) | (x & 15)) << 2;
  return [buf[idx], buf[idx + 1], buf[idx + 2], buf[idx + 3]];
}

function tintPx(buf: Uint8Array, x: number, y: number, factor: number): void {
  const idx = (((y & 15) << 4) | (x & 15)) << 2;
  buf[idx] = clampByte(buf[idx] * factor);
  buf[idx + 1] = clampByte(buf[idx + 1] * factor);
  buf[idx + 2] = clampByte(buf[idx + 2] * factor);
}

function fillNoisy(
  buf: Uint8Array,
  seed: number,
  base: [number, number, number],
  variance: number,
  streakX = 1,
  streakY = 1
): void {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h1 = ((hashCoord2D(seed, Math.floor(x / streakX), Math.floor(y / streakY)) & 255) / 255 - 0.5) * 2;
      const h2 = ((hashCoord2D(seed + 7919, x, y) & 255) / 255 - 0.5) * 2;
      const d = (h1 * 0.65 + h2 * 0.35) * variance;
      setPx(buf, x, y, base[0] + d, base[1] + d, base[2] + d, 255);
    }
  }
}

function drawOreClusters(
  buf: Uint8Array,
  baseBuf: Uint8Array,
  seed: number,
  cDark: [number, number, number],
  cMid: [number, number, number],
  cBright: [number, number, number],
  clusters = 5
): void {
  buf.set(baseBuf);
  const centers: [number, number][] = [];
  for (let i = 0; i < clusters; i++) {
    const cx = 2 + (hashCoord2D(seed, i, 1) % 12);
    const cy = 2 + (hashCoord2D(seed, i, 2) % 12);
    centers.push([cx, cy]);
  }
  for (const [cx, cy] of centers) {
    setPx(buf, cx, cy, cMid[0], cMid[1], cMid[2]);
    setPx(buf, cx + 1, cy, cBright[0], cBright[1], cBright[2]);
    setPx(buf, cx, cy + 1, cDark[0], cDark[1], cDark[2]);
    if (hashCoord2D(seed, cx, cy) & 1) {
      setPx(buf, cx - 1, cy, cDark[0], cDark[1], cDark[2]);
    }
    if (hashCoord2D(seed + 31, cx, cy) & 1) {
      setPx(buf, cx + 1, cy + 1, cMid[0], cMid[1], cMid[2]);
    }
  }
}

function drawPlanks(
  buf: Uint8Array,
  seed: number,
  base: [number, number, number]
): void {
  const joints = [6, 13, 3, 10];
  for (let y = 0; y < 16; y++) {
    const row = Math.floor(y / 4);
    const localY = y % 4;
    for (let x = 0; x < 16; x++) {
      const h = ((hashCoord2D(seed, Math.floor(x / 2), y) & 255) / 255 - 0.5) * 14;
      const rowTint = ((hashCoord2D(seed + 97, row, 0) & 31) - 16) * 0.5;
      let shade = 1.0;
      if (localY === 0) shade = 1.08;
      if (localY === 3) shade = 0.72;
      if (x === joints[row]) shade = 0.68;
      setPx(
        buf,
        x,
        y,
        (base[0] + h + rowTint) * shade,
        (base[1] + h + rowTint) * shade,
        (base[2] + h + rowTint) * shade
      );
    }
  }
}

function drawLogTop(
  buf: Uint8Array,
  seed: number,
  bark: [number, number, number],
  heart: [number, number, number]
): void {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const border = x === 0 || x === 15 || y === 0 || y === 15;
      if (border) {
        const d = ((hashCoord2D(seed, x, y) & 15) - 8) * 1.5;
        setPx(buf, x, y, bark[0] + d, bark[1] + d, bark[2] + d);
      } else {
        const ring = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        const ringShade = (Math.floor(ring) % 2 === 0 ? 0.92 : 1.04);
        const n = ((hashCoord2D(seed + 13, x, y) & 15) - 8) * 1.1;
        setPx(buf, x, y, (heart[0] + n) * ringShade, (heart[1] + n) * ringShade, (heart[2] + n) * ringShade);
      }
    }
  }
}

function drawLogSide(
  buf: Uint8Array,
  seed: number,
  bark: [number, number, number],
  isBirch = false
): void {
  if (isBirch) {
    fillNoisy(buf, seed, [224, 222, 214], 12, 2, 1);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const h = hashCoord2D(seed + 55, Math.floor(x / 3), y);
        if ((h & 31) < 4) {
          setPx(buf, x, y, 54, 52, 48);
          if (x + 1 < 16) setPx(buf, x + 1, y, 74, 72, 66);
        }
      }
    }
    return;
  }
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const groove = (hashCoord2D(seed, x, Math.floor(y / 3)) & 3) === 0 ? -18 : 0;
      const noise = ((hashCoord2D(seed + 19, x, y) & 15) - 8) * 1.6;
      setPx(buf, x, y, bark[0] + groove + noise, bark[1] + groove + noise, bark[2] + groove + noise);
    }
  }
}

function drawLeaves(buf: Uint8Array, seed: number, dense = false): void {
  // Grayscale textured leaves with cutout holes so biome foliage tint looks crisp
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const cluster = hashCoord2D(seed, Math.floor(x / 2), Math.floor(y / 2));
      const detail = hashCoord2D(seed + 41, x, y);
      const holeThreshold = dense ? 4 : 6;
      if ((detail & 15) < holeThreshold && (cluster & 3) === 0) {
        setPx(buf, x, y, 0, 0, 0, 0);
      } else {
        const v = 165 + ((cluster & 7) * 8) + ((detail & 7) * 4);
        setPx(buf, x, y, v, v, v, 255);
      }
    }
  }
}

function drawBricks(
  buf: Uint8Array,
  seed: number,
  brick: [number, number, number],
  mortar: [number, number, number],
  rowH = 4
): void {
  for (let y = 0; y < 16; y++) {
    const row = Math.floor(y / rowH);
    const localY = y % rowH;
    const offset = (row & 1) ? 4 : 0;
    for (let x = 0; x < 16; x++) {
      const brickW = rowH * 2;
      const localX = (x + offset) % brickW;
      if (localY === rowH - 1 || localX === 0) {
        const n = ((hashCoord2D(seed, x, y) & 7) - 4) * 2;
        setPx(buf, x, y, mortar[0] + n, mortar[1] + n, mortar[2] + n);
      } else {
        const brickId = Math.floor((x + offset) / brickW) + row * 8;
        const bTint = ((hashCoord2D(seed + 71, brickId, 0) & 15) - 8) * 1.4;
        const pxN = ((hashCoord2D(seed + 29, x, y) & 15) - 8) * 1.2;
        const bevel = localY === 0 ? 1.07 : 1.0;
        setPx(buf, x, y, (brick[0] + bTint + pxN) * bevel, (brick[1] + bTint + pxN) * bevel, (brick[2] + bTint + pxN) * bevel);
      }
    }
  }
}

function drawCobble(buf: Uint8Array, seed: number, base: [number, number, number], mossy = false): void {
  fillNoisy(buf, seed, base, 9, 2, 2);
  for (let y = 0; y < 16; y++) {
    const row = Math.floor(y / 4);
    const localY = y % 4;
    const offset = (row & 1) ? 4 : 0;
    for (let x = 0; x < 16; x++) {
      const localX = (x + offset) % 8;
      const mortar = localY === 0 || localY === 3 || localX === 0 || localX === 7 || x === 0 || x === 15;
      const idx = (y * 16 + x) * 4;
      if (mortar) {
        setPx(buf, x, y, base[0] * 0.52, base[1] * 0.52, base[2] * 0.52);
      } else {
        const variation = ((hashCoord2D(seed + 17, x, y) & 7) - 3) * 2;
        const shade = localY === 1 ? 1.12 : localY === 2 ? 0.88 : 1;
        setPx(
          buf,
          x,
          y,
          (buf[idx] + variation) * shade,
          (buf[idx + 1] + variation) * shade,
          (buf[idx + 2] + variation) * shade
        );
      }
    }
  }
  if (mossy) {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const isMortar = y % 4 === 0 || y % 4 === 3 || x === 0 || x === 15;
        if (!isMortar && ((hashCoord2D(seed + 99, x, y) & 7) < 2 || (hashCoord2D(seed + 101, Math.floor(x / 2), Math.floor(y / 2)) & 7) === 0)) {
          setPx(buf, x, y, 74 + (x & 3) * 8, 118 + (y & 3) * 8, 52);
        }
      }
    }
  }
}

function drawFlower(
  buf: Uint8Array,
  stemColor: [number, number, number],
  petalColor: [number, number, number],
  centerColor: [number, number, number],
  tall = false
): void {
  buf.fill(0);
  // Stem
  const topY = tall ? 4 : 6;
  for (let y = topY; y < 16; y++) {
    setPx(buf, 7, y, stemColor[0], stemColor[1], stemColor[2]);
    if (y % 4 === 2) setPx(buf, 8, y, stemColor[0] * 0.85, stemColor[1] * 0.85, stemColor[2] * 0.85);
  }
  // Leaves
  setPx(buf, 6, 12, stemColor[0], stemColor[1] + 15, stemColor[2]);
  setPx(buf, 5, 11, stemColor[0], stemColor[1] + 15, stemColor[2]);
  setPx(buf, 9, 10, stemColor[0], stemColor[1] + 15, stemColor[2]);
  // Petals
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) + Math.abs(dy) <= 3) {
        const c = (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && (dx === 0 || dy === 0)) ? centerColor : petalColor;
        setPx(buf, 7 + dx, topY + dy, c[0], c[1], c[2]);
      }
    }
  }
  setPx(buf, 7, topY, centerColor[0], centerColor[1], centerColor[2]);
}

function drawMineralBlock(buf: Uint8Array, seed: number, cLight: [number, number, number], cMid: [number, number, number], cDark: [number, number, number]): void {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const edge = x === 0 || y === 0 || x === 15 || y === 15;
      const inner = x === 1 || y === 1 || x === 14 || y === 14;
      const n = ((hashCoord2D(seed, x, y) & 15) - 8) * 1.2;
      if (edge) {
        setPx(buf, x, y, cDark[0] + n, cDark[1] + n, cDark[2] + n);
      } else if (inner) {
        setPx(buf, x, y, cLight[0] + n, cLight[1] + n, cLight[2] + n);
      } else {
        const diag = ((x + y) % 5 === 0) ? 12 : 0;
        setPx(buf, x, y, cMid[0] + n + diag, cMid[1] + n + diag, cMid[2] + n + diag);
      }
    }
  }
}

export class TextureAtlas {
  readonly layers: Uint8Array[] = [];
  private readonly layerCanvasCache = new Map<string, HTMLCanvasElement>();
  private animatedFrame = -1;

  constructor() {
    for (let i = 0; i < TexId.Count; i++) {
      this.layers.push(new Uint8Array(TEX_PIXELS));
    }
    this.generateAll();
  }

  getLayer(id: TexId): Uint8Array {
    return this.layers[id] ?? this.layers[TexId.Stone];
  }

  buildFlatArray(): Uint8Array {
    const out = new Uint8Array(TexId.Count * TEX_PIXELS);
    for (let i = 0; i < TexId.Count; i++) {
      out.set(this.layers[i], i * TEX_PIXELS);
    }
    return out;
  }

  private generateAll(): void {
    const L = this.layers;

    // White pixel utility
    L[TexId.White].fill(255);

    // Stone & Rock
    fillNoisy(L[TexId.Stone], 101, [126, 126, 126], 16, 3, 1);
    drawCobble(L[TexId.Cobblestone], 102, [122, 122, 122], false);
    drawCobble(L[TexId.MossyCobblestone], 103, [118, 120, 116], true);
    fillNoisy(L[TexId.Granite], 104, [154, 108, 90], 20, 2, 1);
    fillNoisy(L[TexId.Diorite], 105, [188, 188, 188], 26, 2, 2);
    fillNoisy(L[TexId.Andesite], 106, [136, 138, 138], 18, 2, 2);
    fillNoisy(L[TexId.Bedrock], 107, [58, 58, 58], 38, 2, 1);

    // Dirt & Grass
    fillNoisy(L[TexId.Dirt], 108, [134, 96, 67], 18, 1, 1);
    for (let i = 0; i < 24; i++) {
      const px = hashCoord2D(1080, i, 1) & 15;
      const py = hashCoord2D(1080, i, 2) & 15;
      setPx(L[TexId.Dirt], px, py, 108, 76, 52);
    }

    // Grass Top (grayscale for biome tinting)
    fillNoisy(L[TexId.GrassTop], 109, [202, 202, 202], 24, 1, 1);

    // Grass Side (dirt base) + GrassSideOverlay (grayscale blades)
    L[TexId.GrassSide].set(L[TexId.Dirt]);
    L[TexId.GrassSideOverlay].fill(0);
    for (let x = 0; x < 16; x++) {
      const drop = 2 + (hashCoord2D(110, x, 0) % 3);
      for (let y = 0; y < drop; y++) {
        const g = 180 + ((hashCoord2D(111, x, y) & 15) * 4);
        setPx(L[TexId.GrassSideOverlay], x, y, g, g, g, 255);
      }
    }

    // Grass Side Snow
    L[TexId.GrassSideSnow].set(L[TexId.Dirt]);
    for (let x = 0; x < 16; x++) {
      const drop = 3 + (hashCoord2D(112, x, 0) % 3);
      for (let y = 0; y < drop; y++) {
        const s = 236 + (hashCoord2D(113, x, y) & 15);
        setPx(L[TexId.GrassSideSnow], x, y, s, s + 4, 255);
      }
    }

    // Podzol & Mycelium
    fillNoisy(L[TexId.PodzolTop], 114, [96, 66, 36], 18, 2, 1);
    L[TexId.PodzolSide].set(L[TexId.Dirt]);
    for (let x = 0; x < 16; x++) {
      for (let y = 0; y < 3; y++) setPx(L[TexId.PodzolSide], x, y, 92, 62, 34);
    }
    fillNoisy(L[TexId.MyceliumTop], 115, [118, 102, 114], 16, 1, 1);
    L[TexId.MyceliumSide].set(L[TexId.Dirt]);
    for (let x = 0; x < 16; x++) {
      for (let y = 0; y < 3; y++) setPx(L[TexId.MyceliumSide], x, y, 115, 100, 112);
    }

    // Sand, Sandstone, Gravel, Clay, Snow, Ice, Obsidian
    fillNoisy(L[TexId.Sand], 117, [219, 207, 163], 12, 1, 1);
    fillNoisy(L[TexId.RedSand], 118, [190, 102, 33], 14, 1, 1);
    fillNoisy(L[TexId.SandstoneTop], 119, [217, 203, 157], 10, 2, 2);
    fillNoisy(L[TexId.SandstoneBottom], 121, [202, 187, 138], 14, 1, 1);
    fillNoisy(L[TexId.SandstoneSide], 120, [214, 199, 152], 10, 3, 1);
    for (let x = 0; x < 16; x++) {
      tintPx(L[TexId.SandstoneSide], x, 3, 0.85);
      tintPx(L[TexId.SandstoneSide], x, 11, 0.85);
    }
    fillNoisy(L[TexId.Gravel], 122, [131, 127, 126], 24, 1, 1);
    fillNoisy(L[TexId.Clay], 123, [160, 166, 179], 10, 2, 1);
    fillNoisy(L[TexId.Snow], 124, [242, 248, 252], 8, 2, 1);
    fillNoisy(L[TexId.Ice], 125, [145, 188, 252], 14, 3, 1);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        L[TexId.Ice][(y * 16 + x) * 4 + 3] = 195;
      }
      setPx(L[TexId.Ice], y, y, 215, 236, 255, 220);
    }
    fillNoisy(L[TexId.PackedIce], 126, [141, 180, 250], 18, 3, 2);
    fillNoisy(L[TexId.Obsidian], 127, [22, 14, 34], 18, 2, 2);
    for (let i = 0; i < 16; i++) {
      const px = hashCoord2D(1270, i, 1) & 15;
      const py = hashCoord2D(1270, i, 2) & 15;
      setPx(L[TexId.Obsidian], px, py, 68, 36, 108);
    }

    // Ores
    drawOreClusters(L[TexId.CoalOre], L[TexId.Stone], 201, [24, 24, 24], [38, 38, 38], [56, 56, 56], 6);
    drawOreClusters(L[TexId.IronOre], L[TexId.Stone], 202, [148, 112, 88], [206, 170, 144], [228, 198, 174], 5);
    drawOreClusters(L[TexId.CopperOre], L[TexId.Stone], 203, [46, 128, 104], [198, 114, 72], [224, 142, 92], 5);
    drawOreClusters(L[TexId.GoldOre], L[TexId.Stone], 204, [178, 130, 22], [242, 212, 54], [255, 244, 132], 5);
    drawOreClusters(L[TexId.RedstoneOre], L[TexId.Stone], 205, [120, 8, 8], [216, 18, 18], [255, 76, 76], 6);
    drawOreClusters(L[TexId.LapisOre], L[TexId.Stone], 206, [18, 42, 126], [34, 82, 206], [88, 146, 245], 5);
    drawOreClusters(L[TexId.DiamondOre], L[TexId.Stone], 207, [38, 152, 166], [78, 224, 228], [176, 252, 252], 4);
    drawOreClusters(L[TexId.EmeraldOre], L[TexId.Stone], 208, [16, 132, 42], [44, 216, 86], [148, 252, 172], 4);

    // Mineral Blocks
    drawMineralBlock(L[TexId.CoalBlock], 301, [42, 42, 42], [28, 28, 28], [16, 16, 16]);
    drawMineralBlock(L[TexId.IronBlock], 302, [238, 238, 238], [218, 218, 218], [172, 172, 172]);
    drawMineralBlock(L[TexId.GoldBlock], 303, [255, 242, 118], [246, 208, 48], [198, 144, 18]);
    drawMineralBlock(L[TexId.DiamondBlock], 304, [156, 248, 246], [84, 218, 222], [38, 158, 172]);
    drawMineralBlock(L[TexId.EmeraldBlock], 305, [132, 248, 158], [46, 206, 88], [16, 138, 46]);
    drawMineralBlock(L[TexId.LapisBlock], 306, [54, 108, 226], [32, 74, 182], [20, 44, 128]);
    drawMineralBlock(L[TexId.RedstoneBlock], 307, [232, 48, 24], [182, 22, 12], [116, 12, 6]);

    // Wood Species
    drawLogTop(L[TexId.OakLogTop], 401, [102, 81, 50], [182, 146, 94]);
    drawLogSide(L[TexId.OakLogSide], 402, [104, 82, 50]);
    drawPlanks(L[TexId.OakPlanks], 403, [162, 130, 78]);
    drawLeaves(L[TexId.OakLeaves], 404);

    drawLogTop(L[TexId.BirchLogTop], 405, [215, 213, 205], [194, 172, 124]);
    drawLogSide(L[TexId.BirchLogSide], 406, [224, 222, 214], true);
    drawPlanks(L[TexId.BirchPlanks], 407, [196, 182, 126]);
    drawLeaves(L[TexId.BirchLeaves], 408);

    drawLogTop(L[TexId.SpruceLogTop], 409, [62, 42, 24], [134, 96, 56]);
    drawLogSide(L[TexId.SpruceLogSide], 410, [64, 43, 24]);
    drawPlanks(L[TexId.SprucePlanks], 411, [114, 84, 48]);
    drawLeaves(L[TexId.SpruceLeaves], 412, true);

    drawLogTop(L[TexId.JungleLogTop], 413, [86, 68, 38], [168, 126, 84]);
    drawLogSide(L[TexId.JungleLogSide], 414, [88, 70, 38]);
    drawPlanks(L[TexId.JunglePlanks], 415, [160, 115, 80]);
    drawLeaves(L[TexId.JungleLeaves], 416, true);

    drawLogTop(L[TexId.AcaciaLogTop], 417, [106, 98, 90], [176, 96, 56]);
    drawLogSide(L[TexId.AcaciaLogSide], 418, [108, 100, 92]);
    drawPlanks(L[TexId.AcaciaPlanks], 419, [168, 90, 50]);
    drawLeaves(L[TexId.AcaciaLeaves], 420);

    // Glass
    L[TexId.Glass].fill(0);
    for (let i = 0; i < 16; i++) {
      setPx(L[TexId.Glass], i, 0, 185, 218, 228);
      setPx(L[TexId.Glass], i, 15, 165, 202, 215);
      setPx(L[TexId.Glass], 0, i, 185, 218, 228);
      setPx(L[TexId.Glass], 15, i, 165, 202, 215);
    }
    setPx(L[TexId.Glass], 3, 3, 232, 246, 252);
    setPx(L[TexId.Glass], 4, 2, 232, 246, 252);
    setPx(L[TexId.Glass], 2, 4, 232, 246, 252);
    setPx(L[TexId.Glass], 12, 11, 220, 240, 248);

    // Bricks & Stone Bricks
    drawBricks(L[TexId.StoneBricks], 501, [122, 122, 122], [74, 74, 74], 8);
    drawBricks(L[TexId.MossyStoneBricks], 502, [114, 120, 110], [72, 74, 70], 8);
    for (let i = 0; i < 28; i++) {
      setPx(L[TexId.MossyStoneBricks], hashCoord2D(5021, i, 1) & 15, hashCoord2D(5021, i, 2) & 15, 76, 116, 54);
    }
    drawBricks(L[TexId.CrackedStoneBricks], 503, [120, 120, 120], [70, 70, 70], 8);
    for (let i = 3; i < 13; i++) {
      setPx(L[TexId.CrackedStoneBricks], i, 4 + (i % 3), 58, 58, 58);
    }
    drawBricks(L[TexId.Bricks], 504, [150, 76, 56], [198, 192, 182], 4);

    // Bookshelf
    L[TexId.Bookshelf].set(L[TexId.OakPlanks]);
    for (const rowY of [1, 9]) {
      for (let y = rowY; y < rowY + 6; y++) {
        for (let x = 0; x < 16; x++) {
          if (y === rowY + 5) {
            setPx(L[TexId.Bookshelf], x, y, 52, 38, 22);
          } else {
            const colors: [number, number, number][] = [
              [158, 42, 42], [44, 118, 52], [46, 86, 168], [168, 132, 44], [122, 72, 46],
            ];
            const c = colors[hashCoord2D(505, x, rowY) % colors.length];
            const topMark = y === rowY + 1 ? 30 : 0;
            setPx(L[TexId.Bookshelf], x, y, c[0] + topMark, c[1] + topMark, c[2] + topMark);
          }
        }
      }
    }

    // Crafting Table
    L[TexId.CraftingTableTop].set(L[TexId.OakPlanks]);
    for (let i = 0; i < 16; i++) {
      setPx(L[TexId.CraftingTableTop], i, 0, 86, 54, 28);
      setPx(L[TexId.CraftingTableTop], i, 15, 86, 54, 28);
      setPx(L[TexId.CraftingTableTop], 0, i, 86, 54, 28);
      setPx(L[TexId.CraftingTableTop], 15, i, 86, 54, 28);
      if (i > 1 && i < 14) {
        setPx(L[TexId.CraftingTableTop], i, 5, 72, 46, 24);
        setPx(L[TexId.CraftingTableTop], i, 10, 72, 46, 24);
        setPx(L[TexId.CraftingTableTop], 5, i, 72, 46, 24);
        setPx(L[TexId.CraftingTableTop], 10, i, 72, 46, 24);
      }
    }
    L[TexId.CraftingTableSide].set(L[TexId.OakPlanks]);
    L[TexId.CraftingTableFront].set(L[TexId.OakPlanks]);
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 16; x++) {
        setPx(L[TexId.CraftingTableSide], x, y, 96, 62, 34);
        setPx(L[TexId.CraftingTableFront], x, y, 96, 62, 34);
      }
    }
    // Tool silhouettes
    for (let y = 5; y < 12; y++) {
      setPx(L[TexId.CraftingTableSide], 5, y, 165, 170, 178);
      setPx(L[TexId.CraftingTableSide], 10, y, 165, 170, 178);
      setPx(L[TexId.CraftingTableFront], 4, y, 155, 160, 168);
      setPx(L[TexId.CraftingTableFront], 11, y, 155, 160, 168);
    }

    // Furnace
    fillNoisy(L[TexId.FurnaceTop], 510, [118, 118, 118], 14, 2, 2);
    for (let i = 0; i < 16; i++) {
      tintPx(L[TexId.FurnaceTop], i, 0, 0.8);
      tintPx(L[TexId.FurnaceTop], i, 15, 0.8);
      tintPx(L[TexId.FurnaceTop], 0, i, 0.8);
      tintPx(L[TexId.FurnaceTop], 15, i, 0.8);
    }
    drawCobble(L[TexId.FurnaceSide], 511, [116, 116, 116]);
    L[TexId.FurnaceFrontOff].set(L[TexId.FurnaceSide]);
    for (let y = 3; y <= 6; y++) {
      for (let x = 4; x <= 11; x++) setPx(L[TexId.FurnaceFrontOff], x, y, 36, 36, 36);
    }
    for (let y = 10; y <= 14; y++) {
      for (let x = 4; x <= 11; x++) setPx(L[TexId.FurnaceFrontOff], x, y, 28, 28, 28);
    }
    L[TexId.FurnaceFrontOn].set(L[TexId.FurnaceFrontOff]);
    for (let y = 10; y <= 14; y++) {
      for (let x = 4; x <= 11; x++) {
        const hot = y >= 12 ? [255, 200, 48] : [235, 96, 18];
        setPx(L[TexId.FurnaceFrontOn], x, y, hot[0], hot[1], hot[2]);
      }
    }

    // Chest
    for (const tid of [TexId.ChestTop, TexId.ChestSide, TexId.ChestFront]) {
      fillNoisy(L[tid], 520 + tid, [155, 99, 42], 8, 3, 1);
    }

    for (const tid of [TexId.ChestSide, TexId.ChestFront]) {
      for (let i = 0; i < 16; i++) {
        setPx(L[tid], i, 0, 92, 53, 22);
        setPx(L[tid], i, 15, 76, 43, 18);
        setPx(L[tid], 0, i, 76, 43, 18);
        setPx(L[tid], 15, i, 76, 43, 18);
        setPx(L[tid], 1, i, 178, 119, 53);
        setPx(L[tid], 2, i, 125, 75, 30);
        setPx(L[tid], 13, i, 178, 119, 53);
        setPx(L[tid], 14, i, 92, 53, 22);
      }
      for (let x = 2; x < 14; x++) {
        setPx(L[tid], x, 3, 188, 130, 59);
        setPx(L[tid], x, 4, 83, 47, 19);
        setPx(L[tid], x, 5, 110, 64, 25);
      }
    }

    for (let i = 0; i < 16; i++) {
      setPx(L[TexId.ChestTop], i, 0, 76, 43, 18);
      setPx(L[TexId.ChestTop], i, 15, 76, 43, 18);
      setPx(L[TexId.ChestTop], 0, i, 76, 43, 18);
      setPx(L[TexId.ChestTop], 15, i, 76, 43, 18);
      setPx(L[TexId.ChestTop], i, 1, 188, 130, 59);
      setPx(L[TexId.ChestTop], 1, i, 188, 130, 59);
      setPx(L[TexId.ChestTop], i, 14, 108, 63, 25);
      setPx(L[TexId.ChestTop], 14, i, 108, 63, 25);
    }
    for (let x = 2; x < 14; x++) {
      setPx(L[TexId.ChestTop], x, 7, 188, 130, 59);
      setPx(L[TexId.ChestTop], x, 8, 83, 47, 19);
    }
    for (let y = 2; y < 14; y++) {
      setPx(L[TexId.ChestTop], 7, y, 108, 63, 25);
      setPx(L[TexId.ChestTop], 8, y, 188, 130, 59);
    }

    for (const x of [3, 12]) {
      setPx(L[TexId.ChestSide], x, 3, 91, 83, 65);
      setPx(L[TexId.ChestSide], x, 5, 91, 83, 65);
      setPx(L[TexId.ChestFront], x, 3, 91, 83, 65);
      setPx(L[TexId.ChestFront], x, 5, 91, 83, 65);
    }
    for (let y = 3; y <= 7; y++) {
      setPx(L[TexId.ChestFront], 6, y, 78, 47, 23);
      setPx(L[TexId.ChestFront], 9, y, 78, 47, 23);
    }
    for (let x = 6; x <= 9; x++) {
      setPx(L[TexId.ChestFront], x, 3, 78, 47, 23);
      setPx(L[TexId.ChestFront], x, 7, 78, 47, 23);
    }
    for (let x = 0; x < 16; x++) {
      setPx(L[TexId.ChestFront], x, 4, 58, 38, 14);
    }
    setPx(L[TexId.ChestFront], 7, 4, 222, 211, 176);
    setPx(L[TexId.ChestFront], 8, 4, 222, 211, 176);
    setPx(L[TexId.ChestFront], 7, 5, 51, 42, 30);
    setPx(L[TexId.ChestFront], 8, 5, 51, 42, 30);
    setPx(L[TexId.ChestFront], 7, 6, 51, 42, 30);

    // TNT
    fillNoisy(L[TexId.TntTop], 530, [148, 56, 36], 16, 1, 1);
    fillNoisy(L[TexId.TntBottom], 531, [148, 56, 36], 16, 1, 1);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        if (y >= 5 && y <= 10) {
          setPx(L[TexId.TntSide], x, y, 238, 238, 232);
        } else {
          const stripe = (x & 1) ? 186 : 164;
          setPx(L[TexId.TntSide], x, y, stripe, 36, 26);
        }
      }
    }
    // White band "TNT" letters
    for (let y = 6; y <= 9; y++) {
      setPx(L[TexId.TntSide], 3, y, 24, 24, 24);
      setPx(L[TexId.TntSide], 7, y, 24, 24, 24);
      setPx(L[TexId.TntSide], 9, y, 24, 24, 24);
      setPx(L[TexId.TntSide], 12, y, 24, 24, 24);
    }
    setPx(L[TexId.TntSide], 2, 6, 24, 24, 24);
    setPx(L[TexId.TntSide], 4, 6, 24, 24, 24);
    setPx(L[TexId.TntSide], 8, 7, 24, 24, 24);
    setPx(L[TexId.TntSide], 11, 6, 24, 24, 24);
    setPx(L[TexId.TntSide], 13, 6, 24, 24, 24);

    // Pumpkin, Jack o'Lantern, Melon, Hay, Sponge, Cobweb
    fillNoisy(L[TexId.PumpkinSide], 540, [212, 122, 24], 10, 1, 4);
    for (let y = 0; y < 16; y++) {
      for (const rx of [0, 4, 8, 12]) tintPx(L[TexId.PumpkinSide], rx, y, 0.78);
    }
    L[TexId.PumpkinTop].set(L[TexId.PumpkinSide]);
    setPx(L[TexId.PumpkinTop], 7, 7, 108, 92, 42);
    setPx(L[TexId.PumpkinTop], 8, 8, 108, 92, 42);
    L[TexId.JackOLantern].set(L[TexId.PumpkinSide]);
    for (const [x, y] of [[4, 5], [5, 5], [4, 6], [10, 5], [11, 5], [11, 6], [7, 8], [4, 11], [5, 12], [6, 12], [7, 11], [8, 11], [9, 12], [10, 12], [11, 11]]) {
      setPx(L[TexId.JackOLantern], x, y, 255, 224, 82);
    }
    fillNoisy(L[TexId.MelonSide], 542, [118, 168, 36], 12, 1, 4);
    for (let y = 0; y < 16; y++) {
      for (const rx of [2, 6, 10, 14]) tintPx(L[TexId.MelonSide], rx, y, 0.65);
    }
    // Distinct radial-striped melon top
    fillNoisy(L[TexId.MelonTop], 543, [122, 174, 38], 10, 2, 2);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const dx = x - 7.5;
        const dy = y - 7.5;
        const dist = Math.hypot(dx, dy);
        if (dist < 1.3) {
          setPx(L[TexId.MelonTop], x, y, 76, 98, 28);
        } else {
          const angle = Math.atan2(dy, dx);
          const spoke = Math.abs(Math.sin(angle * 4)) < 0.22;
          if (spoke) tintPx(L[TexId.MelonTop], x, y, 0.72);
          else if (dist > 6.8) tintPx(L[TexId.MelonTop], x, y, 0.84);
        }
      }
    }
    fillNoisy(L[TexId.HayBaleSide], 544, [202, 168, 52], 14, 1, 4);
    for (let x = 0; x < 16; x++) {
      setPx(L[TexId.HayBaleSide], x, 4, 178, 44, 34);
      setPx(L[TexId.HayBaleSide], x, 11, 178, 44, 34);
    }
    fillNoisy(L[TexId.HayBaleTop], 545, [196, 162, 48], 18, 2, 2);
    fillNoisy(L[TexId.Sponge], 546, [198, 192, 74], 16, 1, 1);
    for (const [cx, cy] of [[4, 4], [11, 3], [7, 9], [12, 12], [3, 12]]) {
      setPx(L[TexId.Sponge], cx, cy, 134, 122, 32);
      setPx(L[TexId.Sponge], cx + 1, cy, 148, 136, 40);
    }

    L[TexId.Cobweb].fill(0);
    for (let i = 0; i < 16; i++) {
      setPx(L[TexId.Cobweb], i, i, 232, 232, 232, 225);
      setPx(L[TexId.Cobweb], i, 15 - i, 232, 232, 232, 225);
      setPx(L[TexId.Cobweb], 7, i, 220, 220, 220, 200);
      setPx(L[TexId.Cobweb], i, 7, 220, 220, 220, 200);
    }

    // Wool Colors
    const woolColors: [TexId, [number, number, number]][] = [
      [TexId.WoolWhite, [234, 236, 237]],
      [TexId.WoolRed, [161, 39, 34]],
      [TexId.WoolOrange, [240, 118, 19]],
      [TexId.WoolYellow, [248, 198, 39]],
      [TexId.WoolLime, [112, 185, 25]],
      [TexId.WoolGreen, [84, 109, 27]],
      [TexId.WoolCyan, [21, 137, 145]],
      [TexId.WoolLightBlue, [58, 175, 217]],
      [TexId.WoolBlue, [53, 57, 157]],
      [TexId.WoolPurple, [121, 42, 172]],
      [TexId.WoolMagenta, [189, 68, 179]],
      [TexId.WoolPink, [237, 141, 172]],
      [TexId.WoolBrown, [114, 71, 40]],
      [TexId.WoolBlack, [24, 25, 29]],
      [TexId.WoolGray, [62, 68, 71]],
      [TexId.WoolLightGray, [142, 142, 134]],
    ];
    for (const [tid, col] of woolColors) {
      fillNoisy(L[tid], 600 + tid, col, 14, 1, 1);
    }

    // Doors, Trapdoors, Torches, Lantern, Ladder, Rail, Bed
    for (const [tid, col] of [[TexId.OakDoorBottom, [154, 118, 68]], [TexId.IronDoorBottom, [210, 214, 218]]] as const) {
      drawPlanks(L[tid], 650 + tid, [...col]);
      for (let i = 0; i < 16; i++) {
        tintPx(L[tid], i, 0, 0.75);
        tintPx(L[tid], i, 15, 0.75);
        tintPx(L[tid], 0, i, 0.75);
        tintPx(L[tid], 15, i, 0.75);
      }
      setPx(L[tid], 13, 2, 48, 48, 52);
    }
    for (const [topTid, botTid, doorColor] of [
      [TexId.OakDoorTop, TexId.OakDoorBottom, [154, 118, 68]],
      [TexId.IronDoorTop, TexId.IronDoorBottom, [210, 214, 218]],
    ] as const) {
      L[topTid].set(L[botTid]);
      for (let y = 2; y <= 6; y++) {
        for (let x = 3; x <= 6; x++) setPx(L[topTid], x, y, 0, 0, 0, 0);
        for (let x = 9; x <= 12; x++) setPx(L[topTid], x, y, 0, 0, 0, 0);
      }
      setPx(L[topTid], 13, 2, doorColor[0], doorColor[1], doorColor[2]);
    }
    for (const [tid, col] of [[TexId.OakTrapdoor, [152, 116, 66]], [TexId.IronTrapdoor, [206, 212, 216]]] as const) {
      fillNoisy(L[tid], 660 + tid, [...col], 10, 2, 2);
      for (let y = 3; y <= 12; y++) {
        for (let x = 3; x <= 12; x++) {
          const opening = tid === TexId.IronTrapdoor
            ? x % 4 !== 0 && y % 4 !== 0
            : x !== 7 && x !== 8 && y !== 7 && y !== 8;
          if (opening) setPx(L[tid], x, y, 0, 0, 0, 0);
        }
      }
    }

    // Torch & Redstone Torch
    for (const [tid, headTop, headMid] of [
      [TexId.Torch, [255, 245, 152], [255, 168, 28]],
      [TexId.RedstoneTorchOn, [255, 112, 92], [220, 20, 12]],
      [TexId.RedstoneTorchOff, [98, 28, 24], [64, 18, 16]],
    ] as const) {
      L[tid].fill(0);
      for (let y = 6; y < 16; y++) {
        setPx(L[tid], 7, y, 134, 96, 52);
        setPx(L[tid], 8, y, 114, 78, 42);
      }
      for (let y = 3; y <= 6; y++) {
        const c = y <= 4 ? headTop : headMid;
        setPx(L[tid], 7, y, c[0], c[1], c[2]);
        setPx(L[tid], 8, y, c[0], c[1], c[2]);
      }
    }

    // Lantern
    L[TexId.Lantern].fill(0);
    for (let y = 2; y <= 14; y++) {
      for (let x = 5; x <= 10; x++) {
        const frame = y <= 3 || y >= 13 || x === 5 || x === 10;
        if (frame) setPx(L[TexId.Lantern], x, y, 48, 54, 62);
        else setPx(L[TexId.Lantern], x, y, 255, 204, 88);
      }
    }

    // Ladder
    L[TexId.Ladder].fill(0);
    for (let y = 0; y < 16; y++) {
      setPx(L[TexId.Ladder], 2, y, 136, 98, 56);
      setPx(L[TexId.Ladder], 3, y, 116, 82, 46);
      setPx(L[TexId.Ladder], 12, y, 136, 98, 56);
      setPx(L[TexId.Ladder], 13, y, 116, 82, 46);
      if (y === 2 || y === 6 || y === 10 || y === 14) {
        for (let x = 2; x <= 13; x++) setPx(L[TexId.Ladder], x, y, 154, 114, 64);
      }
    }

    // Rail
    L[TexId.Rail].fill(0);
    for (let y = 0; y < 16; y++) {
      if (y % 4 === 1 || y % 4 === 2) {
        for (let x = 1; x <= 14; x++) setPx(L[TexId.Rail], x, y, 132, 96, 54);
      }
      setPx(L[TexId.Rail], 3, y, 186, 192, 198);
      setPx(L[TexId.Rail], 4, y, 138, 144, 152);
      setPx(L[TexId.Rail], 11, y, 186, 192, 198);
      setPx(L[TexId.Rail], 12, y, 138, 144, 152);
    }
    // Curved rail (corner arc from bottom to right edge)
    L[TexId.RailCurved].fill(0);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const r = Math.hypot(15 - x, 15 - y);
        if (r >= 2 && r <= 14) {
          const ang = Math.atan2(15 - y, 15 - x);
          const tie = Math.floor((ang / (Math.PI * 0.5)) * 8) % 2 === 0;
          if (tie && r >= 2.5 && r <= 13.5) {
            setPx(L[TexId.RailCurved], x, y, 132, 96, 54);
          }
          if (Math.abs(r - 4) < 0.9 || Math.abs(r - 12) < 0.9) {
            const bright = Math.abs(r - 4) < 0.45 || Math.abs(r - 12) < 0.45;
            setPx(L[TexId.RailCurved], x, y, bright ? 186 : 138, bright ? 192 : 144, bright ? 198 : 152);
          }
        }
      }
    }

    // Bed
    fillNoisy(L[TexId.BedTopFoot], 670, [178, 36, 32], 10, 2, 2);
    fillNoisy(L[TexId.BedTopHead], 671, [178, 36, 32], 10, 2, 2);
    for (let y = 1; y <= 8; y++) {
      for (let x = 2; x <= 13; x++) {
        const edge = y === 1 || y === 8 || x === 2 || x === 13;
        setPx(L[TexId.BedTopHead], x, y, edge ? 196 : 238, edge ? 194 : 238, edge ? 198 : 240);
      }
    }
    fillNoisy(L[TexId.BedSideFoot], 672, [164, 34, 30], 10, 2, 2);
    fillNoisy(L[TexId.BedSideHead], 673, [230, 230, 234], 8, 2, 2);
    for (let x = 0; x < 16; x++) {
      for (let y = 10; y < 16; y++) setPx(L[TexId.BedSideFoot], x, y, 142, 108, 62);
      for (let y = 7; y < 10; y++) setPx(L[TexId.BedSideHead], x, y, 196, 194, 198);
      for (let y = 10; y < 16; y++) setPx(L[TexId.BedSideHead], x, y, 142, 108, 62);
    }

    // Tall Grass & Fern (grayscale for biome tint)
    L[TexId.TallGrass].fill(0);
    for (const [bx, h] of [[2, 10], [4, 13], [6, 11], [9, 14], [11, 10], [13, 12]]) {
      for (let y = 16 - h; y < 16; y++) {
        const shade = 155 + (15 - y) * 7;
        setPx(L[TexId.TallGrass], bx, y, shade, shade, shade, 255);
        if (y < 14 && (y & 1)) setPx(L[TexId.TallGrass], bx + 1, y, shade * 0.85, shade * 0.85, shade * 0.85, 255);
      }
    }
    // Fern (distinct feathery frond silhouette, grayscale for biome tint)
    L[TexId.Fern].fill(0);
    for (let y = 2; y < 16; y++) {
      const shade = 150 + (15 - y) * 6;
      setPx(L[TexId.Fern], 7, y, shade, shade, shade, 255);
      setPx(L[TexId.Fern], 8, y, shade * 0.92, shade * 0.92, shade * 0.92, 255);
      if (y >= 4 && y <= 14 && (y & 1) === 0) {
        const span = y <= 8 ? y - 3 : Math.max(1, 16 - y);
        for (let dx = 1; dx <= span; dx++) {
          const f = 1.0 - dx * 0.08;
          setPx(L[TexId.Fern], 7 - dx, y - Math.floor(dx / 3), shade * f, shade * f, shade * f, 255);
          setPx(L[TexId.Fern], 8 + dx, y - Math.floor(dx / 3), shade * f, shade * f, shade * f, 255);
        }
      }
    }

    // Dead Bush
    L[TexId.DeadBush].fill(0);
    for (let i = 0; i < 12; i++) {
      setPx(L[TexId.DeadBush], 7, 4 + i, 134, 96, 56, 255);
      if (i < 8) {
        setPx(L[TexId.DeadBush], 7 - Math.floor(i / 2), 6 + Math.floor(i / 2), 124, 88, 50, 255);
        setPx(L[TexId.DeadBush], 8 + Math.floor(i / 2), 5 + Math.floor(i / 2), 124, 88, 50, 255);
      }
    }

    // Flowers
    drawFlower(L[TexId.Dandelion], [62, 134, 42], [250, 224, 42], [232, 174, 18]);
    drawFlower(L[TexId.Poppy], [56, 126, 38], [218, 28, 28], [42, 22, 22]);
    drawFlower(L[TexId.BlueOrchid], [52, 122, 46], [48, 174, 242], [218, 246, 255], true);
    drawFlower(L[TexId.OxeyeDaisy], [62, 136, 44], [244, 246, 248], [242, 198, 38], true);

    // Sugar Cane
    L[TexId.SugarCane].fill(0);
    for (let y = 0; y < 16; y++) {
      for (const sx of [3, 7, 12]) {
        const node = y % 5 === 0 ? 0.78 : 1.0;
        setPx(L[TexId.SugarCane], sx, y, 165 * node, 215 * node, 125 * node, 255);
        setPx(L[TexId.SugarCane], sx + 1, y, 145 * node, 195 * node, 108 * node, 255);
      }
    }

    // Cactus
    fillNoisy(L[TexId.CactusSide], 710, [48, 118, 44], 14, 1, 2);
    for (let y = 0; y < 16; y++) {
      tintPx(L[TexId.CactusSide], 3, y, 0.78);
      tintPx(L[TexId.CactusSide], 8, y, 0.78);
      tintPx(L[TexId.CactusSide], 13, y, 0.78);
      if (y % 4 === 1) {
        setPx(L[TexId.CactusSide], 3, y, 214, 224, 178);
        setPx(L[TexId.CactusSide], 13, y, 214, 224, 178);
      }
    }
    fillNoisy(L[TexId.CactusTop], 711, [68, 142, 58], 12, 2, 2);
    fillNoisy(L[TexId.CactusBottom], 712, [44, 104, 40], 10, 2, 2);

    // Farmland & Wheat stages 0..7
    fillNoisy(L[TexId.FarmlandDry], 720, [132, 92, 62], 14, 16, 1);
    for (let x = 0; x < 16; x++) {
      for (const fy of [2, 6, 10, 14]) tintPx(L[TexId.FarmlandDry], x, fy, 0.72);
    }
    fillNoisy(L[TexId.FarmlandWet], 721, [74, 46, 28], 10, 16, 1);
    for (let x = 0; x < 16; x++) {
      for (const fy of [2, 6, 10, 14]) tintPx(L[TexId.FarmlandWet], x, fy, 0.72);
    }

    for (let stage = 0; stage < 8; stage++) {
      const tid = (TexId.Wheat0 + stage) as TexId;
      L[tid].fill(0);
      const h = 2 + Math.floor((stage / 7) * 13);
      const golden = stage >= 6;
      const c: [number, number, number] = golden ? [222, 184, 58] : [64 + stage * 12, 164, 44];
      for (const sx of [2, 5, 9, 13]) {
        for (let y = 16 - h; y < 16; y++) {
          const topTip = y < 16 - h + 3 && golden ? [242, 212, 86] : c;
          setPx(L[tid], sx, y, topTip[0], topTip[1], topTip[2], 255);
        }
      }
    }

    // LilyPad & Vines
    L[TexId.LilyPad].fill(0);
    for (let y = 2; y < 14; y++) {
      for (let x = 2; x < 14; x++) {
        const dx = x - 7.5;
        const dy = y - 7.5;
        if (dx * dx + dy * dy <= 34 && !(x > 8 && Math.abs(dy) < 1.5)) {
          setPx(L[TexId.LilyPad], x, y, 180, 212, 180, 255);
        }
      }
    }
    L[TexId.Vines].fill(0);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        if ((hashCoord2D(730, Math.floor(x / 2), Math.floor(y / 2)) & 3) !== 0 && ((x + y) % 3 !== 0)) {
          const v = 165 + (hashCoord2D(731, x, y) & 63);
          setPx(L[TexId.Vines], x, y, v, v, v, 255);
        }
      }
    }

    // Mushrooms
    L[TexId.MushroomRed].fill(0);
    L[TexId.MushroomBrown].fill(0);
    for (let y = 11; y < 16; y++) {
      setPx(L[TexId.MushroomRed], 7, y, 224, 212, 192);
      setPx(L[TexId.MushroomRed], 8, y, 208, 196, 178);
      setPx(L[TexId.MushroomBrown], 7, y, 212, 198, 174);
      setPx(L[TexId.MushroomBrown], 8, y, 196, 182, 160);
    }
    for (let y = 7; y <= 10; y++) {
      for (let x = 4; x <= 11; x++) {
        if (y === 7 && (x === 4 || x === 11)) continue;
        const spot = (x === 6 && y === 8) || (x === 10 && y === 9);
        setPx(L[TexId.MushroomRed], x, y, spot ? 245 : 212, spot ? 245 : 32, spot ? 245 : 28);
        setPx(L[TexId.MushroomBrown], x, y, 146, 108, 72);
      }
    }

    // Saplings
    for (const [tid, leafCol] of [
      [TexId.OakSapling, [62, 148, 42]],
      [TexId.BirchSapling, [108, 168, 68]],
      [TexId.SpruceSapling, [42, 98, 44]],
      [TexId.JungleSapling, [46, 168, 28]],
      [TexId.AcaciaSapling, [128, 152, 42]],
    ] as const) {
      L[tid].fill(0);
      for (let y = 8; y < 16; y++) setPx(L[tid], 7, y, 112, 78, 42, 255);
      for (let y = 4; y <= 9; y++) {
        for (let x = 4; x <= 11; x++) {
          if ((hashCoord2D(740 + tid, x, y) & 3) !== 0 && Math.abs(x - 7.5) + Math.abs(y - 6.5) < 5) {
            setPx(L[tid], x, y, leafCol[0], leafCol[1], leafCol[2], 255);
          }
        }
      }
    }

    // Redstone Dust & Lamp & Lever
    L[TexId.RedstoneDustDot].fill(0);
    L[TexId.RedstoneDustLine].fill(0);
    for (let y = 5; y <= 10; y++) {
      for (let x = 5; x <= 10; x++) {
        setPx(L[TexId.RedstoneDustDot], x, y, 235, 235, 235, 255);
      }
    }
    for (let i = 0; i < 16; i++) {
      setPx(L[TexId.RedstoneDustLine], 7, i, 235, 235, 235, 255);
      setPx(L[TexId.RedstoneDustLine], 8, i, 225, 225, 225, 255);
    }
    fillNoisy(L[TexId.RedstoneLampOff], 760, [112, 72, 42], 10, 2, 2);
    fillNoisy(L[TexId.RedstoneLampOn], 761, [242, 194, 96], 14, 2, 2);
    for (let i = 0; i < 16; i++) {
      setPx(L[TexId.RedstoneLampOff], i, 0, 56, 34, 22);
      setPx(L[TexId.RedstoneLampOff], 0, i, 56, 34, 22);
      setPx(L[TexId.RedstoneLampOn], i, 0, 146, 98, 42);
      setPx(L[TexId.RedstoneLampOn], 0, i, 146, 98, 42);
    }
    fillNoisy(L[TexId.LeverBase], 824, [102, 102, 102], 18, 3, 3);
    for (const [x, y] of [[5, 5], [10, 5], [5, 10], [10, 10]] as const) {
      setPx(L[TexId.LeverBase], x, y, 142, 142, 142);
    }
    fillNoisy(L[TexId.GlowstoneDust], 825, [235, 181, 47], 24, 2, 1);
    for (const [x, y] of [[4, 5], [9, 3], [12, 8], [6, 12], [10, 13]] as const) {
      setPx(L[TexId.GlowstoneDust], x, y, 255, 229, 113);
      if (x + 1 < 16) setPx(L[TexId.GlowstoneDust], x + 1, y, 247, 204, 67);
    }

    // Nether
    fillNoisy(L[TexId.Netherrack], 801, [112, 48, 48], 24, 2, 2);
    fillNoisy(L[TexId.SoulSand], 802, [82, 64, 52], 16, 2, 2);
    fillNoisy(L[TexId.Glowstone], 803, [218, 174, 88], 42, 2, 2);
    drawOreClusters(L[TexId.NetherQuartzOre], L[TexId.Netherrack], 804, [188, 178, 168], [234, 228, 220], [250, 248, 244], 6);
    drawBricks(L[TexId.NetherBricks], 805, [48, 24, 28], [28, 14, 16], 4);
    fillNoisy(L[TexId.Basalt], 806, [74, 73, 78], 18, 2, 1);
    fillNoisy(L[TexId.Blackstone], 807, [42, 38, 42], 18, 2, 2);
    fillNoisy(L[TexId.MagmaBlock], 808, [86, 34, 24], 16, 2, 2);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const crack = (x + Math.floor(y / 2)) % 7 === 0 || (y + Math.floor(x / 2)) % 9 === 0;
        if (crack && (hashCoord2D(809, x, y) & 3) !== 0) {
          setPx(L[TexId.MagmaBlock], x, y, 222, 90 + (hashCoord2D(810, x, y) & 31), 32);
        }
      }
    }
    fillNoisy(L[TexId.CrimsonNylium], 811, [105, 38, 48], 22, 2, 2);
    fillNoisy(L[TexId.WarpedNylium], 812, [38, 94, 86], 20, 2, 2);
    fillNoisy(L[TexId.CrimsonStem], 813, [116, 48, 58], 14, 2, 1);
    fillNoisy(L[TexId.WarpedStem], 814, [36, 112, 104], 14, 2, 1);
    fillNoisy(L[TexId.CrimsonWartBlock], 815, [142, 42, 53], 28, 2, 2);
    fillNoisy(L[TexId.WarpedWartBlock], 816, [34, 126, 112], 24, 2, 2);
    L[TexId.CrimsonNyliumSide].set(L[TexId.Netherrack]);
    L[TexId.WarpedNyliumSide].set(L[TexId.Netherrack]);
    for (let x = 0; x < 16; x++) {
      for (let y = 0; y < 5; y++) {
        if ((hashCoord2D(817, x, y) & 3) === 0) setPx(L[TexId.CrimsonNyliumSide], x, y, 116, 48, 57);
        if ((hashCoord2D(818, x, y) & 3) === 0) setPx(L[TexId.WarpedNyliumSide], x, y, 40, 120, 108);
      }
    }
    for (const [tid, base, seed] of [
      [TexId.CrimsonPlanks, [132, 58, 60] as [number, number, number], 819],
      [TexId.WarpedPlanks, [46, 114, 105] as [number, number, number], 820],
    ] as const) {
      fillNoisy(L[tid], seed, base, 12, 2, 2);
      for (let y = 0; y < 16; y++) {
        if (y % 5 === 0) {
          for (let x = 0; x < 16; x++) tintPx(L[tid], x, y, 0.62);
        }
      }
      for (const x of [3, 8, 13]) {
        for (let y = 0; y < 16; y++) tintPx(L[tid], x, y, 0.88);
      }
    }
    drawLogTop(L[TexId.CrimsonStemTop], 824, [104, 42, 52], [134, 58, 66]);
    drawLogTop(L[TexId.WarpedStemTop], 825, [32, 98, 92], [52, 132, 122]);
    // Distinct ringed basalt top
    fillNoisy(L[TexId.BasaltTop], 826, [82, 81, 88], 14, 2, 2);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        if (d > 6.5) tintPx(L[TexId.BasaltTop], x, y, 0.68);
        else if (d > 4.2 && d < 5.3) tintPx(L[TexId.BasaltTop], x, y, 0.8);
        else if (d < 2.2) tintPx(L[TexId.BasaltTop], x, y, 1.12);
      }
    }
    drawOreClusters(L[TexId.NetherGoldOre], L[TexId.Netherrack], 821, [178, 61, 38], [247, 190, 46], [255, 227, 107], 5);
    fillNoisy(L[TexId.AncientDebris], 822, [82, 72, 66], 12, 2, 2);
    for (let y = 5; y <= 10; y++) {
      for (let x = 2; x <= 13; x++) {
        if (y === 5 || y === 10 || (hashCoord2D(823, x, y) & 3) === 0) {
          setPx(L[TexId.AncientDebris], x, y, 155, 113, 76);
        }
      }
    }
    L[TexId.MagmaTop].set(L[TexId.MagmaBlock]);
    L[TexId.MagmaBottom].set(L[TexId.MagmaBlock]);
    for (let i = 0; i < 16; i++) {
      tintPx(L[TexId.MagmaTop], i, 0, 0.72);
      tintPx(L[TexId.MagmaBottom], i, 15, 0.5);
    }

    for (const [tid, stem, cap] of [
      [TexId.CrimsonFungus, [146, 50, 64], [180, 62, 70]],
      [TexId.WarpedFungus, [44, 132, 118], [57, 164, 145]],
    ] as const) {
      L[tid].fill(0);
      for (let y = 7; y < 16; y++) setPx(L[tid], 7, y, stem[0], stem[1], stem[2], 255);
      for (let y = 3; y <= 9; y++) {
        for (let x = 3; x <= 12; x++) {
          if (Math.abs(x - 7.5) + Math.abs(y - 6) <= 7 && (hashCoord2D(tid, x, y) & 3) !== 0) {
            setPx(L[tid], x, y, cap[0], cap[1], cap[2], 255);
          }
        }
      }
    }
    L[TexId.NetherSprouts].fill(0);
    for (let y = 5; y < 16; y++) {
      const spread = Math.floor((y - 5) / 3);
      for (let x = 7 - spread; x <= 8 + spread; x++) {
        if (x === 7 + spread || x === 8 - spread) {
          setPx(L[TexId.NetherSprouts], x, y, 52, 151, 129, 255);
        }
      }
    }

    L[TexId.ParticleExplosion].fill(0);
    for (let y = 2; y <= 13; y++) {
      for (let x = 2; x <= 13; x++) {
        const distance = Math.hypot(x - 7.5, y - 7.5);
        if (distance < 5.8 && (hashCoord2D(824, x, y) & 3) !== 0) {
          setPx(L[TexId.ParticleExplosion], x, y, distance < 2.8 ? 255 : 244, distance < 2.8 ? 230 : 112, 52, 255);
        }
      }
    }
    L[TexId.ParticleFlame].fill(0);
    for (let y = 2; y < 15; y++) {
      const spread = Math.max(1, Math.floor((14 - y) * 0.55));
      for (let x = 7 - spread; x <= 8 + spread; x++) {
        const inner = x >= 7 && x <= 8 && y > 5;
        setPx(L[TexId.ParticleFlame], x, y, inner ? 255 : 255, inner ? 214 : 111, inner ? 92 : 20, 255);
      }
    }
    L[TexId.ParticleCrit].fill(0);
    for (let y = 3; y <= 12; y++) {
      for (let x = 3; x <= 12; x++) {
        if (x === 7 || x === 8 || y === 7 || y === 8 || Math.abs(x - 7.5) === Math.abs(y - 7.5)) {
          setPx(L[TexId.ParticleCrit], x, y, 255, 252, 205, 255);
        }
      }
    }
    L[TexId.ParticleSplash].fill(0);
    for (let x = 2; x <= 5; x++) setPx(L[TexId.ParticleSplash], x, 5 + (x & 1), 214, 240, 255, 255);
    for (let x = 8; x <= 13; x++) setPx(L[TexId.ParticleSplash], x, 4 + (x & 1), 172, 220, 255, 255);
    for (let x = 4; x <= 12; x++) setPx(L[TexId.ParticleSplash], x, 10 + (x & 1), 224, 245, 255, 245);
    L[TexId.ParticleHeart].fill(0);
    const heartRows = ['01100110', '11111111', '11111111', '01111110', '00111100', '00011000'];
    for (let y = 0; y < heartRows.length; y++) {
      for (let x = 0; x < heartRows[y].length; x++) {
        if (heartRows[y][x] === '1') setPx(L[TexId.ParticleHeart], x + 4, y + 4, 238, 45, 59, 255);
      }
    }

    // Initial animated fluid/portal/fire frames
    this.updateAnimated(0);

    // Break stages 0..9 (branching crack lines radiating from center)
    const crackDirs: Array<[number, number]> = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
      [1, 1], [-1, -1], [1, -1], [-1, 1],
    ];
    for (let stage = 0; stage < 10; stage++) {
      const tid = (TexId.Destroy0 + stage) as TexId;
      const buf = L[tid];
      buf.fill(0);
      const maxLen = Math.ceil((stage + 1) * 0.85);
      const branches = Math.min(crackDirs.length, 3 + Math.floor(stage * 0.65));
      for (let b = 0; b < branches; b++) {
        let cx = 7 + (b & 1);
        let cy = 7 + ((b >> 1) & 1);
        const [dx, dy] = crackDirs[b];
        for (let step = 0; step < maxLen; step++) {
          if (cx >= 0 && cx < 16 && cy >= 0 && cy < 16) {
            setPx(buf, cx, cy, 18, 18, 18, 180 + stage * 5);
          }
          const jitter = (hashCoord2D(910 + b, step, 3) & 3) - 1;
          cx += dx + (dx === 0 ? jitter : 0);
          cy += dy + (dy === 0 ? jitter : 0);
          if (stage >= 4 && step === Math.floor(maxLen * 0.5)) {
            const sx = cx + dy;
            const sy = cy - dx;
            if (sx >= 0 && sx < 16 && sy >= 0 && sy < 16) {
              setPx(buf, sx, sy, 22, 22, 22, 165 + stage * 5);
            }
          }
        }
      }
    }
  }

  /** Updates animated water, lava, nether portal, and fire textures cleanly. */
  updateAnimated(timeSec: number): void {
    const t = Math.floor(timeSec * 8);
    if (t === this.animatedFrame) return;
    this.animatedFrame = t;
    for (const id of [
      TexId.WaterStill,
      TexId.WaterFlow,
      TexId.LavaStill,
      TexId.LavaFlow,
      TexId.NetherPortal,
      TexId.Fire,
    ]) {
      const prefix = `${id}:`;
      for (const key of this.layerCanvasCache.keys()) {
        if (key.startsWith(prefix)) this.layerCanvasCache.delete(key);
      }
    }

    // Water Still & Flow
    const ws = this.layers[TexId.WaterStill];
    const wf = this.layers[TexId.WaterFlow];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const wave = Math.sin((x + t * 0.4) * 0.8 + y * 0.5) * 14 + ((hashCoord2D(810, x, (y + t) & 15) & 7) - 4) * 2;
        setPx(ws, x, y, 225 + wave, 232 + wave, 246 + wave, 182);
        const fy = (y - t) & 15;
        const streak = ((x + fy) & 3) === 0 ? 18 : 0;
        setPx(wf, x, y, 215 + streak, 224 + streak, 244 + streak, 186);
      }
    }
    // Lava Still & Flow
    const ls = this.layers[TexId.LavaStill];
    const lf = this.layers[TexId.LavaFlow];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const v = Math.sin((x + t * 0.3) * 0.7) * Math.cos((y - t * 0.25) * 0.7);
        const hot = v > 0.35;
        setPx(ls, x, y, hot ? 252 : 212, hot ? 164 : 74, hot ? 34 : 14, 255);
        const fy = (y - Math.floor(t * 0.7)) & 15;
        const fHot = ((x + fy) % 5 === 0) || hot;
        setPx(lf, x, y, fHot ? 250 : 204, fHot ? 148 : 66, fHot ? 28 : 12, 255);
      }
    }
    // Nether Portal
    const np = this.layers[TexId.NetherPortal];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const swirl = Math.sin((x - 7.5) * 0.6 + t * 0.35) + Math.cos((y - 7.5) * 0.6 - t * 0.35);
        setPx(np, x, y, 128 + swirl * 35, 34 + swirl * 18, 214 + swirl * 25, 195);
      }
    }
    // Fire
    const fr = this.layers[TexId.Fire];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const h = hashCoord2D(830, x, (y + t) & 15) & 15;
        const prob = (y / 15) * 14 - Math.abs(x - 7.5) * 0.5;
        if (prob > h * 0.55) {
          const core = y > 10;
          setPx(fr, x, y, 255, core ? 228 : 122, core ? 88 : 16, 255);
        } else {
          setPx(fr, x, y, 0, 0, 0, 0);
        }
      }
    }
  }

  /** Used in UI icon rendering to read any texture layer directly. */
  renderLayerToCanvas(id: TexId, tintRGB?: [number, number, number]): HTMLCanvasElement {
    const cacheKey = `${id}:${tintRGB?.join(',') ?? 'none'}`;
    const cached = this.layerCanvasCache.get(cacheKey);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(16, 16);
    const src = this.getLayer(id);
    if (!tintRGB) {
      img.data.set(src);
    } else {
      for (let i = 0; i < TEX_PIXELS; i += 4) {
        img.data[i] = clampByte((src[i] * tintRGB[0]) / 255);
        img.data[i + 1] = clampByte((src[i + 1] * tintRGB[1]) / 255);
        img.data[i + 2] = clampByte((src[i + 2] * tintRGB[2]) / 255);
        img.data[i + 3] = src[i + 3];
      }
    }
    ctx.putImageData(img, 0, 0);
    this.layerCanvasCache.set(cacheKey, canvas);
    return canvas;
  }
}

export { getPx };
