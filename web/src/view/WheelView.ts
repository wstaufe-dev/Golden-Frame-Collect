/**
 * The Golden Wheel: a large gold wheel with gem-studded wedges and a pointer.
 * It spins to the wedge the engine drew; the wedges are drawn equal-sized
 * (their weights live in the math, not in the picture).
 */
import { Container, FillGradient, Graphics, Text } from 'pixi.js';
import { prizeLabel, type GameConfig, type WheelWedge } from '../../../src/engine/index.ts';
import { C, DESIGN_H, DESIGN_W, FONT_TITLE } from '../art/theme.ts';
import { easeOutBack, easeOutCubic, linear, type Anim } from './anim.ts';

const R = 300;
const CX = DESIGN_W / 2;
const CY = 640;

const JACKPOT_COLORS: Record<string, [number, number]> = {
  Mini: [0x2fc08e, 0x0b4a36], Minor: [0x3f8cff, 0x0f2f6e], Major: [0xff4a4a, 0x6e0a12], Grand: [0xffd84a, 0x8a5a10],
};
const FEATURE_COLORS: Record<string, [number, number]> = {
  'Comet Trail': [0xff8a2a, 0x7a2a06], Thunderstrike: [0x9a6aff, 0x2a1070], 'Gold Rush': [0xfff0a0, 0xb07a1c],
};

function wedgeColors(cfg: GameConfig, w: WheelWedge): [number, number] {
  if (w.kind === 'feature') return FEATURE_COLORS[w.feature];
  if (w.kind === 'jackpot') return JACKPOT_COLORS[cfg.jackpots[w.jackpot].name] ?? [0xaaaaaa, 0x333333];
  return [0xe0c080, 0x6a4a10];
}

export class WheelView extends Container {
  private readonly shade = new Graphics().rect(0, 0, DESIGN_W, DESIGN_H).fill({ color: 0x000000, alpha: 0.7 });
  private readonly wheel = new Container();
  private readonly bulbs = new Graphics();
  private readonly pointer = new Graphics();
  private readonly seg: number;
  private chase = 0;

  constructor(private readonly cfg: GameConfig, private readonly anim: Anim) {
    super();
    const n = cfg.wheel.items.length;
    this.seg = (Math.PI * 2) / n;
    this.wheel.position.set(CX, CY);
    this.drawWheel();
    this.drawPointer();
    const title = new Text({
      text: 'GOLDEN WHEEL',
      style: {
        fontFamily: FONT_TITLE, fontSize: 56, fontWeight: '900', letterSpacing: 4,
        fill: new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, colorStops: [{ offset: 0, color: C.goldLight }, { offset: 0.55, color: C.gold }, { offset: 1, color: C.goldDark }], textureSpace: 'local' }),
        stroke: { color: C.ink, width: 6 }, dropShadow: { color: 0x000000, alpha: 0.7, blur: 6, distance: 4, angle: Math.PI / 2 }, padding: 16,
      },
    });
    title.anchor.set(0.5);
    title.position.set(CX, CY - R - 74);
    this.addChild(this.shade, this.wheel, this.bulbs, this.pointer, title);
    this.visible = false;
    anim.loop((dt) => {
      if (!this.visible) return;
      this.chase += dt / 1000;
      this.drawBulbs();
    });
  }

  private drawWheel() {
    const g = new Graphics();
    // Rim
    g.circle(0, 0, R + 26).fill({ color: 0x000000, alpha: 0.5 });
    g.circle(0, 0, R + 22).fill(new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, colorStops: [{ offset: 0, color: C.goldLight }, { offset: 0.5, color: C.gold }, { offset: 1, color: C.goldDark }], textureSpace: 'local' }));
    g.circle(0, 0, R + 22).stroke({ width: 3, color: 0x5a3a08 });
    g.circle(0, 0, R + 2).fill(0x2a1604);
    this.cfg.wheel.items.forEach((w, i) => {
      const a0 = -Math.PI / 2 + i * this.seg;
      const a1 = a0 + this.seg;
      const [hi, lo] = wedgeColors(this.cfg, w);
      g.moveTo(0, 0).arc(0, 0, R, a0, a1).closePath().fill(new FillGradient({
        type: 'radial', center: { x: 0.5, y: 0.5 }, innerRadius: 0, outerCenter: { x: 0.5, y: 0.5 }, outerRadius: 0.5,
        colorStops: [{ offset: 0, color: lo }, { offset: 0.55, color: hi }, { offset: 1, color: lo }], textureSpace: 'local',
      }));
      g.moveTo(0, 0).lineTo(Math.cos(a0) * R, Math.sin(a0) * R).stroke({ width: 4, color: C.gold });
      // A gem at the outer edge of each divider
      const gx = Math.cos(a0) * (R + 11), gy = Math.sin(a0) * (R + 11);
      g.circle(gx, gy, 7).fill(0x5a3a08).circle(gx, gy, 5.5).fill(i % 2 ? 0xe0203a : 0x2a7aff).circle(gx - 1.5, gy - 1.5, 1.8).fill({ color: 0xffffff, alpha: 0.8 });
      // Label, reading outward along the wedge's centre line, shrunk to fit.
      const mid = a0 + this.seg / 2;
      const label = prizeLabel(this.cfg, w).toUpperCase().replace(' X', ' ×');
      const gold = w.kind === 'feature' && w.feature === 'Gold Rush';
      const t = new Text({
        text: label,
        style: {
          fontFamily: FONT_TITLE, fontSize: 30, fontWeight: '900', fill: gold ? 0x3a2404 : C.cream,
          stroke: { color: gold ? C.goldLight : C.ink, width: 5 }, padding: 6,
        },
      });
      const maxW = R * 0.66;
      if (t.width > maxW) t.scale.set(maxW / t.width);
      t.anchor.set(0.5);
      t.position.set(Math.cos(mid) * R * 0.58, Math.sin(mid) * R * 0.58);
      t.rotation = mid;
      this.wheel.addChild(t);
    });
    // Hub
    g.circle(0, 0, 56).fill(C.goldDark).circle(0, 0, 50).fill(new FillGradient({
      type: 'radial', center: { x: 0.4, y: 0.35 }, innerRadius: 0, outerCenter: { x: 0.5, y: 0.5 }, outerRadius: 0.6,
      colorStops: [{ offset: 0, color: C.goldLight }, { offset: 0.6, color: C.gold }, { offset: 1, color: C.goldDark }], textureSpace: 'local',
    }));
    g.circle(0, 0, 50).stroke({ width: 3, color: 0x5a3a08 });
    g.circle(0, 0, 20).fill(0xe0203a).circle(-6, -6, 6).fill({ color: 0xffffff, alpha: 0.7 });
    this.wheel.addChildAt(g, 0);
  }

  private drawBulbs() {
    const g = this.bulbs.clear();
    const n = 32;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const on = Math.floor(this.chase * 8 + i) % 3 === 0;
      const x = CX + Math.cos(a) * (R + 40), y = CY + Math.sin(a) * (R + 40);
      g.circle(x, y, on ? 7 : 5).fill({ color: on ? 0xfff6c0 : 0x8a6a2a, alpha: on ? 1 : 0.7 });
      if (on) g.circle(x, y, 13).fill({ color: 0xffd66a, alpha: 0.25 });
    }
  }

  private drawPointer() {
    // Drawn around its pivot (the red stud) so the settle wobble swings it from there.
    const p = this.pointer;
    p.position.set(CX, CY - R - 44);
    const grad = new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 1, y: 0 }, colorStops: [{ offset: 0, color: C.goldDark }, { offset: 0.5, color: C.goldLight }, { offset: 1, color: C.goldDark }], textureSpace: 'local' });
    p.moveTo(-26, -6).lineTo(26, -6).lineTo(0, 54).closePath().fill(grad);
    p.moveTo(-26, -6).lineTo(26, -6).lineTo(0, 54).closePath().stroke({ width: 3, color: 0x5a3a08 });
    p.circle(0, 0, 9).fill(0xe0203a).circle(0, 0, 9).stroke({ width: 2, color: 0x5a3a08 });
  }

  async show(turbo: boolean) {
    this.visible = true;
    this.alpha = 1;
    await this.anim.tween(turbo ? 200 : 500, (t) => { this.wheel.scale.set(0.3 + 0.7 * t); this.shade.alpha = t; }, easeOutBack);
  }

  /** Spins to land wedge `index` under the pointer. */
  async spinTo(index: number, turbo: boolean) {
    const start = this.wheel.rotation;
    const jitter = (Math.random() - 0.5) * this.seg * 0.6; // cosmetic: where in the wedge it stops
    let target = -(index + 0.5) * this.seg + jitter;
    const turns = Math.PI * 2 * (turbo ? 2 : 5);
    while (target < start + turns) target += Math.PI * 2;
    await this.anim.tween(turbo ? 1200 : 4600, (t) => (this.wheel.rotation = start + (target - start) * t), (t) => 1 - (1 - t) ** 4);
    // A little settle.
    await this.anim.tween(turbo ? 80 : 240, (t) => (this.pointer.rotation = 0.04 * Math.sin(t * Math.PI * 2) * (1 - t)), linear);
  }

  /** Pulses the winning wedge's label. */
  async celebrate(index: number, turbo: boolean) {
    const label = this.wheel.children[index + 1];
    const base = label.scale.x;
    await this.anim.tween(turbo ? 300 : 1100, (t) => label.scale.set(base * (1 + 0.25 * Math.sin(t * Math.PI * 3) ** 2)), linear);
    label.scale.set(base);
  }

  async hide(turbo: boolean) {
    await this.anim.tween(turbo ? 150 : 350, (t) => (this.alpha = 1 - t), easeOutCubic);
    this.visible = false;
    this.alpha = 1;
  }
}
