/**
 * Frame art, drawn in code and baked to cell-sized textures: heavy, ornate
 * borders whose centre is open so the reel symbol shows through.
 *
 * - Bronze: thick dark-copper border, rivets, a plain bevel.
 * - Silver: engraved, double-bevelled, with corner filigree.
 * - Gold: the heaviest, with scrolled corners, inset gems and a soft glow.
 */
import { Container, FillGradient, Graphics, type Renderer, type Texture } from 'pixi.js';
import { CELL_H, CELL_W } from './theme.ts';

const W = CELL_W;
const H = CELL_H;

interface Metal {
  light: number;
  base: number;
  dark: number;
  deep: number;
}

export const METALS: Record<'bronze' | 'silver' | 'gold', Metal> = {
  bronze: { light: 0xf3b47a, base: 0xc0702c, dark: 0x6e3610, deep: 0x3a1a06 },
  silver: { light: 0xffffff, base: 0xc8d0dc, dark: 0x6a7484, deep: 0x2e343e },
  gold: { light: 0xfff4b8, base: 0xf3c95a, dark: 0x9a6a1c, deep: 0x4a2e06 },
};

const lin = (stops: [number, number][], vertical = true) =>
  new FillGradient({
    type: 'linear', start: { x: 0, y: 0 }, end: vertical ? { x: 0, y: 1 } : { x: 1, y: 0 },
    colorStops: stops.map(([offset, color]) => ({ offset, color })), textureSpace: 'local',
  });
const rad = (stops: [number, number][]) =>
  new FillGradient({
    type: 'radial', center: { x: 0.35, y: 0.3 }, innerRadius: 0, outerCenter: { x: 0.5, y: 0.5 }, outerRadius: 0.6,
    colorStops: stops.map(([offset, color]) => ({ offset, color })), textureSpace: 'local',
  });

/** A metal ring: outer rounded rect minus inner rounded rect, with a bevelled look. */
function ring(g: Graphics, inset: number, thickness: number, radius: number, m: Metal) {
  const x = inset, y = inset, w = W - inset * 2, h = H - inset * 2;
  g.roundRect(x, y, w, h, radius).fill(lin([[0, m.light], [0.18, m.base], [0.55, m.dark], [0.8, m.base], [1, m.deep]]));
  g.roundRect(x + thickness, y + thickness, w - thickness * 2, h - thickness * 2, Math.max(2, radius - thickness * 0.6)).cut();
  // Bevel highlights: light on the outer top edge, dark on the inner edge.
  g.roundRect(x + 1, y + 1, w - 2, h - 2, radius).stroke({ width: 1.5, color: m.light, alpha: 0.9 });
  g.roundRect(x + thickness, y + thickness, w - thickness * 2, h - thickness * 2, Math.max(2, radius - thickness * 0.6))
    .stroke({ width: 2, color: m.deep, alpha: 0.9 });
}

function rivet(g: Graphics, x: number, y: number, r: number, m: Metal) {
  g.circle(x + 0.8, y + 1, r).fill({ color: 0x000000, alpha: 0.45 });
  g.circle(x, y, r).fill(rad([[0, m.light], [0.5, m.base], [1, m.dark]]));
  g.circle(x - r * 0.3, y - r * 0.3, r * 0.35).fill({ color: 0xffffff, alpha: 0.6 });
}

function gem(g: Graphics, x: number, y: number, r: number, color: number) {
  g.circle(x, y, r + 2.5).fill(METALS.gold.dark);
  g.circle(x, y, r + 1.2).fill(METALS.gold.light);
  g.moveTo(x, y - r).lineTo(x + r, y).lineTo(x, y + r).lineTo(x - r, y).closePath().fill(rad([[0, 0xffffff], [0.35, color], [1, darken(color, 0.55)]]));
  g.moveTo(x - r * 0.35, y - r * 0.35).lineTo(x, y - r * 0.7).lineTo(x + r * 0.15, y - r * 0.2).closePath().fill({ color: 0xffffff, alpha: 0.75 });
}

/** A curling scroll in one corner; sx/sy = ±1 mirror it to each corner. */
function scroll(g: Graphics, cx: number, cy: number, sx: number, sy: number, size: number, m: Metal, width: number) {
  g.moveTo(cx, cy + sy * size)
    .bezierCurveTo(cx + sx * size * 0.1, cy + sy * size * 0.2, cx + sx * size * 0.4, cy, cx + sx * size, cy)
    .stroke({ width, color: m.dark, cap: 'round' });
  g.moveTo(cx, cy + sy * size)
    .bezierCurveTo(cx + sx * size * 0.1, cy + sy * size * 0.2, cx + sx * size * 0.4, cy, cx + sx * size, cy)
    .stroke({ width: width * 0.45, color: m.light, cap: 'round', alpha: 0.9 });
  g.circle(cx + sx * size, cy, width * 0.9).fill(m.base).circle(cx + sx * size, cy, width * 0.9).stroke({ width: 1, color: m.deep });
  g.circle(cx, cy + sy * size, width * 0.9).fill(m.base).circle(cx, cy + sy * size, width * 0.9).stroke({ width: 1, color: m.deep });
}

function bronzeFrame(): Container {
  const m = METALS.bronze;
  const g = new Graphics();
  g.roundRect(1, 3, W - 2, H - 2, 12).fill({ color: 0x000000, alpha: 0.35 });
  ring(g, 1, 13, 12, m);
  // Rivets around the band
  const t = 7.5;
  for (const [x, y] of [[t, t], [W - t, t], [t, H - t], [W - t, H - t], [W / 2, t], [W / 2, H - t], [t, H / 2], [W - t, H / 2],
    [W * 0.27, t], [W * 0.73, t], [W * 0.27, H - t], [W * 0.73, H - t]]) rivet(g, x, y, 3.3, m);
  return wrap(g);
}

function silverFrame(): Container {
  const m = METALS.silver;
  const g = new Graphics();
  g.roundRect(0, 3, W, H - 2, 14).fill({ color: 0x000000, alpha: 0.4 });
  ring(g, 0, 16, 14, m);
  // Second, inner bevel
  g.roundRect(7, 7, W - 14, H - 14, 9).stroke({ width: 2, color: m.dark, alpha: 0.85 });
  g.roundRect(8, 8, W - 16, H - 16, 8).stroke({ width: 1, color: m.light, alpha: 0.8 });
  // Engraving: fine ticks along the band
  for (let x = 24; x < W - 22; x += 8) {
    g.moveTo(x, 3.5).lineTo(x + 3, 6).stroke({ width: 1, color: m.dark, alpha: 0.6 });
    g.moveTo(x, H - 3.5).lineTo(x + 3, H - 6).stroke({ width: 1, color: m.dark, alpha: 0.6 });
  }
  // Corner filigree
  for (const [cx, cy, sx, sy] of [[10, 10, 1, 1], [W - 10, 10, -1, 1], [10, H - 10, 1, -1], [W - 10, H - 10, -1, -1]] as const) {
    scroll(g, cx, cy, sx, sy, 18, m, 3.2);
    g.circle(cx, cy, 5).fill(rad([[0, 0xffffff], [0.5, m.base], [1, m.dark]])).circle(cx, cy, 5).stroke({ width: 1, color: m.deep });
  }
  // Top and bottom centre crests
  for (const y of [5, H - 5]) {
    g.ellipse(W / 2, y, 12, 6).fill(rad([[0, 0xffffff], [0.5, m.base], [1, m.dark]])).ellipse(W / 2, y, 12, 6).stroke({ width: 1, color: m.deep });
  }
  return wrap(g);
}

function goldFrame(): Container {
  const m = METALS.gold;
  const g = new Graphics();
  g.roundRect(-1, 3, W + 2, H - 1, 16).fill({ color: 0x000000, alpha: 0.45 });
  ring(g, -1, 19, 16, m);
  g.roundRect(8, 8, W - 16, H - 16, 10).stroke({ width: 2.5, color: m.dark });
  g.roundRect(9.5, 9.5, W - 19, H - 19, 9).stroke({ width: 1.2, color: m.light, alpha: 0.9 });
  // Beaded band
  for (let x = 26; x <= W - 26; x += 9) { g.circle(x, 4, 1.8).fill(m.light); g.circle(x, H - 4, 1.8).fill(m.light); }
  for (let y = 24; y <= H - 24; y += 9) { g.circle(4, y, 1.8).fill(m.light); g.circle(W - 4, y, 1.8).fill(m.light); }
  // Scrolled corners with gems
  for (const [cx, cy, sx, sy] of [[11, 11, 1, 1], [W - 11, 11, -1, 1], [11, H - 11, 1, -1], [W - 11, H - 11, -1, -1]] as const) {
    scroll(g, cx, cy, sx, sy, 24, m, 4.2);
    gem(g, cx, cy, 6, 0xe0203a);
  }
  // Crest gems on each side
  gem(g, W / 2, 6, 7, 0x2a7aff);
  gem(g, W / 2, H - 6, 7, 0x1fbf6a);
  gem(g, 6, H / 2, 5, 0x2a7aff);
  gem(g, W - 6, H / 2, 5, 0x2a7aff);
  return wrap(g);
}

/** Puts the drawing in a container whose bounds are exactly the cell, so textures stay aligned. */
function wrap(g: Graphics): Container {
  const c = new Container();
  c.addChild(new Graphics().rect(-4, -4, W + 8, H + 8).fill({ color: 0x000000, alpha: 0.001 }), g);
  return c;
}

export interface FrameArt {
  /** Frame texture by tier (1 Bronze, 2 Silver, 3 Gold). Textures carry a 4 px margin on every side. */
  frame(tier: number): Texture;
  /** Margin, in design pixels, around the cell in each frame texture. */
  margin: number;
}

export function createFrameArt(renderer: Renderer): FrameArt {
  const bake = (c: Container) => renderer.generateTexture({ target: c, resolution: 2, antialias: true });
  const textures = [bronzeFrame, bronzeFrame, silverFrame, goldFrame].map((f) => bake(f()));
  return { frame: (tier) => textures[tier], margin: 4 };
}

function darken(color: number, f: number): number {
  const r = ((color >> 16) & 255) * (1 - f), g = ((color >> 8) & 255) * (1 - f), b = (color & 255) * (1 - f);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}
