/** Lightning strikes and arcs, drawn as jagged glowing strokes that fade out. */
import { Container, Graphics } from 'pixi.js';
import { linear, type Anim } from './anim.ts';

interface Point { x: number; y: number }

/** A jagged path from a to b; `jag` is the sideways wander, `bow` bends it (for arcs). */
function path(a: Point, b: Point, jag: number, bow = 0, segments = 12): Point[] {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const pts: Point[] = [a];
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const off = (Math.random() - 0.5) * 2 * jag * Math.sin(Math.PI * t) + bow * Math.sin(Math.PI * t);
    pts.push({ x: a.x + dx * t + nx * off, y: a.y + dy * t + ny * off });
  }
  pts.push(b);
  return pts;
}

function stroke(g: Graphics, pts: Point[], width: number, color: number, alpha: number) {
  g.moveTo(pts[0].x, pts[0].y);
  for (const p of pts.slice(1)) g.lineTo(p.x, p.y);
  g.stroke({ width, color, alpha, join: 'round', cap: 'round' });
}

export class Lightning extends Container {
  constructor(private readonly anim: Anim) {
    super();
  }

  private draw(main: Point[], branches: Point[][], scale: number): Graphics {
    const g = new Graphics();
    g.blendMode = 'add';
    for (const pts of [main, ...branches]) {
      const w = pts === main ? scale : scale * 0.5;
      stroke(g, pts, 16 * w, 0x4a8cff, 0.22);
      stroke(g, pts, 7 * w, 0x9fd4ff, 0.6);
      stroke(g, pts, 2.6 * w, 0xffffff, 1);
    }
    this.addChild(g);
    return g;
  }

  private async fade(gs: Graphics[], ms: number) {
    // Flicker on, then fade out.
    await this.anim.tween(ms, (t) => {
      const flicker = t < 0.35 ? (Math.random() < 0.75 ? 1 : 0.35) : 1 - (t - 0.35) / 0.65;
      for (const g of gs) g.alpha = flicker;
    }, linear);
    for (const g of gs) g.destroy();
  }

  /** A strike from `from` down to `to`, with a few forks. */
  async strike(from: Point, to: Point, opts: { scale?: number; ms?: number } = {}) {
    const scale = opts.scale ?? 1;
    const main = path(from, to, 26 * scale);
    const branches: Point[][] = [];
    for (let i = 0; i < 3; i++) {
      const k = 3 + Math.floor(Math.random() * 6);
      const p = main[k];
      const end = { x: p.x + (Math.random() - 0.5) * 120 * scale, y: p.y + 40 + Math.random() * 60 * scale };
      branches.push(path(p, end, 10 * scale, 0, 6));
    }
    await this.fade([this.draw(main, branches, scale), this.draw(path(from, to, 18 * scale), [], scale * 0.6)], opts.ms ?? 320);
  }

  /** A bowed arc from one point to another (a redirect). */
  async arc(from: Point, to: Point, ms = 380) {
    const bow = -Math.min(120, Math.hypot(to.x - from.x, to.y - from.y) * 0.35);
    await this.fade([this.draw(path(from, to, 12, bow, 14), [], 0.8), this.draw(path(from, to, 8, bow * 0.9, 14), [], 0.5)], ms);
  }

  /** A short fizzle around a point (a redirect with nowhere to go). */
  async fizzle(at: Point, ms = 300) {
    const gs: Graphics[] = [];
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      gs.push(this.draw(path(at, { x: at.x + Math.cos(a) * 50, y: at.y + Math.sin(a) * 40 }, 8, 0, 5), [], 0.45));
    }
    await this.fade(gs, ms);
  }
}
