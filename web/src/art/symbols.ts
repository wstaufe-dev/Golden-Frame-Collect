/**
 * Original placeholder art, drawn procedurally and baked into textures.
 *
 * Any symbol can be replaced by an image file listed in
 * web/public/assets/manifest.json, e.g.
 *   { "symbols": { "M1": "symbols/m1.png", "MB": "symbols/bolt.png" }, "valueCoin": "symbols/coin.png" }
 * Paths are relative to web/public/assets/. Missing entries fall back to the art here.
 */
import { Assets, Container, FillGradient, Graphics, Text, Texture, type Renderer } from 'pixi.js';
import { C, CELL_H, CELL_W, FONT_CN, FONT_TITLE } from './theme.ts';

export interface SymbolArt {
  /** Texture for a reel symbol by name (M1…F5, WW, SC1, MB). */
  symbol(name: string): Texture;
  /** Plain gold coin face (the coin flip and prize plaques). */
  valueCoin: Texture;
  /** Coin plate for a jackpot (Mini/Minor/Major/Grand). */
  jackpotCoin(name: string): Texture;
}

interface Manifest {
  symbols?: Record<string, string>;
  valueCoin?: string;
  jackpotCoins?: Record<string, string>;
}

const W = CELL_W;
const H = CELL_H;

const vgrad = (stops: [number, number][]) =>
  new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, colorStops: stops.map(([offset, color]) => ({ offset, color })), textureSpace: 'local' });
const rgrad = (stops: [number, number][]) =>
  new FillGradient({
    type: 'radial', center: { x: 0.4, y: 0.35 }, innerRadius: 0, outerCenter: { x: 0.5, y: 0.5 }, outerRadius: 0.6,
    colorStops: stops.map(([offset, color]) => ({ offset, color })), textureSpace: 'local',
  });

const goldText = (text: string, size: number, family = FONT_TITLE, weight: '700' | '900' = '900') =>
  new Text({
    text,
    style: {
      fontFamily: family, fontSize: size, fontWeight: weight,
      fill: vgrad([[0, C.goldLight], [0.5, C.gold], [1, C.goldDark]]),
      stroke: { color: C.ink, width: Math.max(3, size / 12), join: 'round' },
      dropShadow: { color: 0x000000, alpha: 0.6, blur: 4, distance: 3, angle: Math.PI / 2 },
      padding: 12,
    },
  });

function center(t: Text, x = W / 2, y = H / 2) {
  t.anchor.set(0.5);
  t.position.set(x, y);
  return t;
}

/** Ornate tile with a Chinese character (high symbols). */
function charTile(ch: string, top: number, bottom: number): Container {
  const c = new Container();
  const pad = 8;
  const g = new Graphics()
    .roundRect(pad, pad, W - pad * 2, H - pad * 2, 16).fill(vgrad([[0, top], [1, bottom]]))
    .roundRect(pad, pad, W - pad * 2, H - pad * 2, 16).stroke({ width: 4, color: C.gold })
    .roundRect(pad + 7, pad + 7, W - (pad + 7) * 2, H - (pad + 7) * 2, 10).stroke({ width: 1.5, color: C.goldLight, alpha: 0.6 });
  // Corner knots
  for (const [x, y] of [[pad + 14, pad + 14], [W - pad - 14, pad + 14], [pad + 14, H - pad - 14], [W - pad - 14, H - pad - 14]]) {
    g.circle(x, y, 5).fill(C.gold).circle(x, y, 2).fill(bottom);
  }
  c.addChild(g, center(goldText(ch, 72, FONT_CN, '700'), W / 2, H / 2 + 2));
  return c;
}

/** Card-rank style low symbol. */
function rank(label: string, color: number): Container {
  const c = new Container();
  const g = new Graphics().ellipse(W / 2, H / 2 + 4, W * 0.34, H * 0.36).fill({ color, alpha: 0.18 });
  const t = new Text({
    text: label,
    style: {
      fontFamily: FONT_TITLE, fontSize: label.length > 1 ? 58 : 70, fontWeight: '900',
      fill: vgrad([[0, 0xffffff], [0.45, color], [1, darken(color, 0.45)]]),
      stroke: { color: C.ink, width: 6, join: 'round' },
      dropShadow: { color: 0x000000, alpha: 0.6, blur: 3, distance: 3, angle: Math.PI / 2 },
      padding: 12,
    },
  });
  c.addChild(g, center(t));
  return c;
}

function wild(): Container {
  const c = new Container();
  const g = new Graphics();
  // Golden burst
  const cx = W / 2, cy = H / 2, rays = 16;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    const b = a + Math.PI / rays;
    g.moveTo(cx, cy).lineTo(cx + Math.cos(a) * 80, cy + Math.sin(a) * 62).lineTo(cx + Math.cos(b) * 80, cy + Math.sin(b) * 62).closePath();
  }
  g.fill({ color: C.gold, alpha: 0.35 });
  g.roundRect(14, 34, W - 28, H - 68, 14).fill(vgrad([[0, 0xe5333d], [1, C.redDark]])).roundRect(14, 34, W - 28, H - 68, 14).stroke({ width: 4, color: C.gold });
  c.addChild(g, center(goldText('WILD', 40), W / 2, H / 2 + 1));
  return c;
}

/** SC1, the Comet: a gold fireball streaking down-left with a flaming tail. */
function comet(): Container {
  const c = new Container();
  const g = new Graphics();
  const hx = W * 0.62, hy = H * 0.42;
  // Tail: layered flame streaks fanning up and to the right.
  const streak = (len: number, spread: number, width: number, color: number, alpha: number) => {
    g.moveTo(hx - width, hy + width * 0.6)
      .quadraticCurveTo(hx + len * 0.45, hy - len * 0.2 - spread, hx + len, hy - len * 0.62)
      .quadraticCurveTo(hx + len * 0.4, hy - len * 0.1 + spread * 0.3, hx + width, hy - width * 0.6)
      .closePath().fill({ color, alpha });
  };
  streak(70, 10, 26, 0xff5a1a, 0.55);
  streak(62, 4, 20, 0xff9a2a, 0.75);
  streak(50, -4, 13, 0xffd25a, 0.9);
  streak(36, -6, 7, 0xfff3c0, 0.95);
  // Head
  g.circle(hx, hy, 30).fill({ color: 0xffb02a, alpha: 0.3 });
  g.circle(hx, hy, 23).fill(rgrad([[0, 0xffffff], [0.35, 0xfff0a0], [0.75, C.gold], [1, 0xc0601a]]));
  g.circle(hx, hy, 23).stroke({ width: 2.5, color: 0x8a3a08 });
  for (const [dx, dy, r] of [[-6, -6, 4], [7, 4, 3], [-2, 9, 2.5]]) g.circle(hx + dx, hy + dy, r).fill({ color: 0xc0601a, alpha: 0.35 });
  // Sparkles
  for (const [x, y, r] of [[W * 0.2, H * 0.3, 3], [W * 0.3, H * 0.75, 2.5], [W * 0.86, H * 0.78, 2], [W * 0.45, H * 0.14, 2]]) {
    g.moveTo(x - r * 2.5, y).lineTo(x, y - r * 0.6).lineTo(x + r * 2.5, y).lineTo(x, y + r * 0.6).closePath().fill(C.goldLight);
    g.moveTo(x, y - r * 2.5).lineTo(x + r * 0.6, y).lineTo(x, y + r * 2.5).lineTo(x - r * 0.6, y).closePath().fill(C.goldLight);
  }
  const label = center(goldText('COMET', 22), W / 2, H - 16);
  c.addChild(g, label);
  return c;
}

/** MB, the Lightning Bolt: a gold bolt on a deep-blue disc with an electric rim. */
function bolt(): Container {
  const c = new Container();
  const g = new Graphics();
  const cx = W / 2, cy = H / 2, r = 48;
  g.circle(cx, cy, r + 4).fill({ color: 0x5ab4ff, alpha: 0.25 });
  g.circle(cx, cy, r).fill(rgrad([[0, 0x3a6cff], [0.6, 0x14287a], [1, 0x060c30]]));
  g.circle(cx, cy, r).stroke({ width: 4, color: C.gold });
  g.circle(cx, cy, r - 6).stroke({ width: 1.5, color: 0x9fd4ff, alpha: 0.7 });
  // Electric crackle around the rim
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2 + 0.3;
    g.moveTo(cx + Math.cos(a0) * (r - 3), cy + Math.sin(a0) * (r - 3));
    for (let k = 1; k <= 3; k++) {
      const a = a0 + k * 0.12;
      const rr = r - 3 + (k % 2 ? 5 : -4);
      g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    g.stroke({ width: 1.6, color: 0xd8f0ff, alpha: 0.85 });
  }
  // The bolt
  const pts = [[8, -40], [-18, 4], [-2, 4], [-10, 40], [20, -8], [3, -8], [14, -40]];
  const shape = (dx: number, dy: number) => { g.moveTo(cx + pts[0][0] + dx, cy + pts[0][1] + dy); for (const [x, y] of pts.slice(1)) g.lineTo(cx + x + dx, cy + y + dy); g.closePath(); };
  shape(3, 3); g.fill({ color: 0x000000, alpha: 0.45 });
  shape(0, 0); g.fill(vgrad([[0, C.goldLight], [0.45, C.gold], [1, C.goldDark]]));
  shape(0, 0); g.stroke({ width: 2.5, color: 0x5a3a08, join: 'round' });
  g.moveTo(cx + 6, cy - 34).lineTo(cx - 10, cy - 2).stroke({ width: 2, color: 0xffffff, alpha: 0.7 });
  c.addChild(g);
  return c;
}

function valueCoin(): Container {
  // Solid gold face (no hole) so the value reads clearly.
  const c = new Container();
  const r = 50;
  c.addChild(new Graphics()
    .circle(W / 2, H / 2, r + 2).fill({ color: 0x000000, alpha: 0.35 })
    .circle(W / 2, H / 2, r).fill(rgrad([[0, C.goldLight], [0.55, C.gold], [1, C.goldDark]]))
    .circle(W / 2, H / 2, r).stroke({ width: 3, color: 0x6b4510 })
    .circle(W / 2, H / 2, r - 7).stroke({ width: 2, color: 0x8a5a14, alpha: 0.8 })
    .circle(W / 2, H / 2, r - 12).fill({ color: C.redDark, alpha: 0.85 }));
  return c;
}

function jackpotCoin(name: string): Container {
  const colors: Record<string, [number, number]> = {
    Mini: [0x3fd0a0, 0x0d5a42], Minor: [0x58a8ff, 0x123d7a], Major: [0xff6a5a, 0x7a0d12], Grand: [0xffe27a, 0x8a5a10],
  };
  const [a, b] = colors[name] ?? [0xffffff, 0x444444];
  const c = new Container();
  const r = 50;
  const g = new Graphics()
    .circle(W / 2, H / 2, r).fill(rgrad([[0, 0xffffff], [0.35, a], [1, b]]))
    .circle(W / 2, H / 2, r).stroke({ width: 4, color: C.gold })
    .circle(W / 2, H / 2, r - 8).stroke({ width: 1.5, color: C.goldLight, alpha: 0.7 });
  c.addChild(g, center(goldText(name.toUpperCase(), name.length > 4 ? 21 : 24), W / 2, H / 2));
  return c;
}

function darken(color: number, f: number): number {
  const r = ((color >> 16) & 255) * (1 - f), g = ((color >> 8) & 255) * (1 - f), b = (color & 255) * (1 - f);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

const PROCEDURAL: Record<string, () => Container> = {
  M1: () => charTile('福', 0xd62a2a, 0x6e0c12),
  M2: () => charTile('禄', 0x1d9b72, 0x0a4a36),
  M3: () => charTile('寿', 0x7d3bc0, 0x35145e),
  M4: () => charTile('喜', 0xe0781e, 0x7a3408),
  F1: () => rank('A', 0xff4d4d),
  F2: () => rank('K', 0x3fd0a0),
  F3: () => rank('Q', 0x5aa8ff),
  F4: () => rank('J', 0xc77dff),
  F5: () => rank('10', 0xffb347),
  WW: wild,
  SC1: comet,
  MB: bolt,
};

export async function createSymbolArt(renderer: Renderer): Promise<SymbolArt> {
  await document.fonts.ready;
  await Promise.all([document.fonts.load(`40px ${FONT_CN}`, '福禄寿喜'), document.fonts.load(`900 40px ${FONT_TITLE}`)]).catch(() => {});

  let manifest: Manifest = {};
  // The offline page opened from disk can't fetch files; it uses the drawn art.
  if (location.protocol !== 'file:') try {
    const res = await fetch('assets/manifest.json');
    if (res.ok) manifest = (await res.json()) as Manifest;
  } catch { /* no manifest: all procedural */ }

  const bake = (c: Container) => renderer.generateTexture({ target: c, resolution: 2, frame: undefined, antialias: true });
  const load = async (path: string | undefined, fallback: () => Container): Promise<Texture> => {
    if (path) {
      try { return await Assets.load<Texture>(`assets/${path}`); } catch (e) { console.warn(`Asset ${path} failed to load; using placeholder`, e); }
    }
    return bakeFixed(bake, fallback());
  };

  const symbols: Record<string, Texture> = {};
  for (const [name, make] of Object.entries(PROCEDURAL)) symbols[name] = await load(manifest.symbols?.[name], make);
  const valueTex = await load(manifest.valueCoin, valueCoin);
  const jackpots: Record<string, Texture> = {};
  for (const n of ['Mini', 'Minor', 'Major', 'Grand']) jackpots[n] = await load(manifest.jackpotCoins?.[n], () => jackpotCoin(n));

  return {
    symbol: (name) => symbols[name] ?? Texture.WHITE,
    valueCoin: valueTex,
    jackpotCoin: (name) => jackpots[name] ?? valueTex,
  };
}

/** Bakes a cell-sized texture regardless of the content's own bounds (keeps every symbol aligned). */
function bakeFixed(bake: (c: Container) => Texture, content: Container): Texture {
  const frame = new Container();
  frame.addChild(new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.001 }), content);
  const mask = new Graphics().rect(0, 0, W, H).fill(0xffffff);
  frame.addChild(mask);
  content.mask = mask;
  return bake(frame);
}
