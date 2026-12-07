/**
 * The frame layer over the reels: builds (lightning strikes, slams, upgrades),
 * redirects (arcs), and the prize plaques of the reveal. It only animates the
 * BuildActions and prizes the engine produced.
 */
import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import { BRONZE, GOLD, SILVER, type BuildAction, type Tier } from '../../../src/engine/index.ts';
import type { FrameArt } from '../art/frames.ts';
import { C, CELL_H, CELL_W, FONT_TITLE, ROWS } from '../art/theme.ts';
import { easeInCubic, easeOutBack, easeOutCubic, linear, type Anim } from './anim.ts';
import type { Lightning } from './Lightning.ts';

export interface Point { x: number; y: number }

/** Centre of a cell in grid coordinates. */
export const cellCenter = (cell: number): Point => ({
  x: Math.floor(cell / ROWS) * CELL_W + CELL_W / 2,
  y: (cell % ROWS) * CELL_H + CELL_H / 2,
});

/** Screen-shake strength and timing by the tier a build reaches. */
const IMPACT = [0, 4, 7, 12];
const TIER_COLOR = [0xffffff, 0xf3b47a, 0xe6f0ff, 0xfff1b8];

class Slot extends Container {
  readonly glow: Sprite;
  readonly frame: Sprite;
  readonly plaque = new Container();
  tier: Tier = 0;
  constructor(glowTex: Texture) {
    super();
    this.glow = new Sprite(glowTex);
    this.glow.anchor.set(0.5);
    this.glow.blendMode = 'add';
    this.glow.tint = 0xffc94a;
    this.glow.scale.set(3.4, 2.9);
    this.glow.alpha = 0;
    this.frame = new Sprite();
    this.frame.anchor.set(0.5);
    this.frame.visible = false;
    this.addChild(this.glow, this.frame, this.plaque);
  }
}

export class FramesView extends Container {
  private readonly slots: Slot[] = [];
  private readonly sparks = new Container();
  private readonly flash = new Graphics();
  private stopGlow: () => void;

  constructor(
    private readonly art: FrameArt,
    private readonly glowTex: Texture,
    private readonly lightning: Lightning,
    private readonly anim: Anim,
    /** Shakes the reel area; strength in design pixels. */
    private readonly shake: (strength: number, ms: number) => Promise<void>,
  ) {
    super();
    for (let c = 0; c < 15; c++) {
      const s = new Slot(glowTex);
      const p = cellCenter(c);
      s.position.set(p.x, p.y);
      this.slots.push(s);
      this.addChild(s);
    }
    this.flash.rect(-20, -20, 5 * CELL_W + 40, ROWS * CELL_H + 40).fill(0xffffff);
    this.flash.alpha = 0;
    this.addChild(this.sparks, lightning, this.flash);
    // Gold frames glow softly and shimmer.
    let t = 0;
    this.stopGlow = anim.loop((dt) => {
      t += dt / 1000;
      this.slots.forEach((s, i) => {
        if (s.tier === GOLD) s.glow.alpha = 0.32 + 0.12 * Math.sin(t * 2.4 + i * 0.9);
      });
      if (Math.random() < dt / 700) {
        const golds = this.slots.filter((s) => s.tier === GOLD);
        if (golds.length) this.twinkle(golds[Math.floor(Math.random() * golds.length)]);
      }
    });
  }

  /** Shows `frames` immediately (no animation). */
  setAll(frames: readonly Tier[]) {
    frames.forEach((t, c) => this.setTier(c, t));
  }

  clear() {
    for (let c = 0; c < this.slots.length; c++) {
      this.setTier(c, 0);
      this.slots[c].plaque.removeChildren().forEach((ch) => ch.destroy());
    }
  }

  private setTier(cell: number, tier: Tier) {
    const s = this.slots[cell];
    s.tier = tier;
    s.frame.visible = tier > 0;
    if (tier > 0) s.frame.texture = this.art.frame(tier);
    s.frame.scale.set(1);
    s.frame.alpha = 1;
    s.frame.tint = 0xffffff;
    s.glow.alpha = tier === GOLD ? 0.35 : 0;
  }

  /** A strike from the sky onto a cell, then the frame lands or upgrades. */
  async build(a: BuildAction, turbo: boolean) {
    if (a.redirected) {
      const from = cellCenter(a.source);
      if (a.target < 0) { await this.lightning.fizzle(from, turbo ? 150 : 320); return; }
      await this.lightning.arc(from, cellCenter(a.target), turbo ? 180 : 380);
      await this.land(a.target, a.to, turbo);
      return;
    }
    const to = cellCenter(a.target);
    const strike = this.lightning.strike({ x: to.x + (Math.random() - 0.5) * 80, y: -360 }, to, { ms: turbo ? 160 : 300 });
    await this.anim.wait(turbo ? 40 : 90);
    await Promise.all([strike, this.land(a.target, a.to, turbo)]);
  }

  /** Several builds at once (a Thunderstrike block, Gold Rush ignition, a seeding of frames). */
  async landTogether(cells: number[], tier: Tier, turbo: boolean) {
    await Promise.all(cells.map((c, i) => this.anim.wait(i * (turbo ? 10 : 30)).then(() => this.land(c, tier, turbo, false))));
    await this.impact(IMPACT[tier] + 4, turbo);
  }

  /** The frame slams in (from empty) or flashes and upgrades. */
  async land(cell: number, tier: Tier, turbo: boolean, shake = true) {
    const s = this.slots[cell];
    const p = cellCenter(cell);
    const fresh = s.tier === 0;
    const k = turbo ? 0.45 : 1;
    void this.burst(p, tier, turbo);
    if (shake) void this.impact(IMPACT[tier], turbo);
    if (fresh) {
      this.setTier(cell, tier);
      s.frame.alpha = 0;
      await this.anim.tween(240 * k, (t) => { s.frame.scale.set(1.9 - 0.9 * t); s.frame.alpha = Math.min(1, t * 2); }, easeInCubic);
      await this.anim.tween(160 * k, (t) => s.frame.scale.set(1 - 0.06 * Math.sin(t * Math.PI)), linear);
    } else {
      // Flash white, swap to the new metal, pop.
      await this.anim.tween(120 * k, (t) => (s.frame.tint = mix(0xffffff, TIER_COLOR[tier], t)), linear);
      this.setTier(cell, tier);
      await this.anim.tween(320 * k, (t) => s.frame.scale.set(1.28 - 0.28 * t), easeOutBack);
    }
    // Reaching Gold is the big moment: a hold with a burst of light.
    if (tier === GOLD && !turbo) {
      void this.burst(p, GOLD, false, 26);
      await this.anim.tween(380, (t) => (s.glow.alpha = 0.35 + 0.65 * Math.sin(t * Math.PI)), linear);
    }
  }

  private async impact(strength: number, turbo: boolean) {
    await Promise.all([
      this.shake(turbo ? strength * 0.5 : strength, turbo ? 120 : 260),
      this.anim.tween(turbo ? 90 : 180, (t) => (this.flash.alpha = 0.18 * (1 - t)), linear),
    ]);
  }

  /** Sparks flying out from a point, coloured by tier. */
  private async burst(p: Point, tier: Tier, turbo: boolean, count = tier === GOLD ? 18 : tier === SILVER ? 12 : 8) {
    const parts = Array.from({ length: count }, () => {
      const s = new Sprite(this.glowTex);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.tint = tier === BRONZE ? 0xffa060 : tier === SILVER ? 0xd8ecff : 0xffd66a;
      s.position.set(p.x, p.y);
      const a = Math.random() * Math.PI * 2;
      const v = 60 + Math.random() * (tier === GOLD ? 160 : 100);
      this.sparks.addChild(s);
      return { s, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, size: 0.18 + Math.random() * 0.22 };
    });
    await this.anim.tween(turbo ? 260 : 560, (t) => {
      for (const q of parts) {
        q.s.position.set(p.x + q.vx * t, p.y + q.vy * t + 120 * t * t);
        q.s.scale.set(q.size * (1 - t));
        q.s.alpha = 1 - t;
      }
    }, easeOutCubic);
    for (const q of parts) q.s.destroy();
  }

  private twinkle(s: Slot) {
    const sp = new Sprite(this.glowTex);
    sp.anchor.set(0.5);
    sp.blendMode = 'add';
    sp.tint = 0xfff6d0;
    sp.position.set(s.x + (Math.random() - 0.5) * CELL_W * 0.9, s.y + (Math.random() < 0.5 ? -1 : 1) * CELL_H * 0.44);
    this.sparks.addChild(sp);
    void this.anim.tween(500, (t) => { sp.scale.set(0.35 * Math.sin(t * Math.PI)); sp.rotation = t; }, linear).then(() => sp.destroy());
  }

  /**
   * A Comet streaking right along its row: a fireball with a trail, building
   * each position as it passes (`actions` are that Comet's builds, left to right).
   */
  async cometRun(actions: BuildAction[], turbo: boolean) {
    if (!actions.length) return;
    const start = cellCenter(actions[0].target);
    const end = { x: 5 * CELL_W + 60, y: start.y };
    const parts = Array.from({ length: 9 }, (_, i) => {
      const sp = new Sprite(this.glowTex);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.tint = i === 0 ? 0xfff2c0 : 0xff8a2a;
      sp.scale.set(i === 0 ? 1.3 : 1.1 * (1 - i / 10));
      sp.alpha = i === 0 ? 1 : 0.7 * (1 - i / 9);
      this.sparks.addChild(sp);
      return sp;
    });
    const pending = [...actions];
    const landings: Promise<void>[] = [];
    const ms = (turbo ? 160 : 420) * (actions.length + 0.6);
    await this.anim.tween(ms, (t) => {
      const x = start.x - CELL_W * 0.6 + (end.x - start.x + CELL_W * 0.6) * t;
      parts.forEach((sp, i) => sp.position.set(x - i * 16, start.y + Math.sin((x - i * 16) / 22) * 3));
      while (pending.length && cellCenter(pending[0].target).x <= x) {
        const a = pending.shift()!;
        landings.push(this.land(a.target, a.to, turbo));
      }
    }, linear);
    for (const sp of parts) sp.destroy();
    await Promise.all(landings);
  }

  // ---------- Reveal ----------

  /** The big gold coin flip before a large Gold prize is shown. */
  async coinFlip(cell: number, coin: Texture, turbo: boolean) {
    const p = cellCenter(cell);
    const s = new Sprite(coin);
    s.anchor.set(0.5);
    s.position.set(p.x, p.y);
    const glow = new Sprite(this.glowTex);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.tint = 0xffd66a;
    glow.position.set(p.x, p.y);
    this.addChild(glow, s);
    const flips = turbo ? 3 : 7;
    await this.anim.tween(turbo ? 600 : 1700, (t) => {
      const lift = Math.sin(t * Math.PI);
      s.y = p.y - 70 * lift;
      const size = 0.9 + 0.7 * lift;
      s.scale.set(size * Math.cos(t * Math.PI * flips * 2), size);
      s.tint = Math.cos(t * Math.PI * flips * 2) < 0 ? 0xc89a3a : 0xffffff;
      glow.position.set(p.x, s.y);
      glow.scale.set(2 + 3 * lift);
      glow.alpha = 0.4 + 0.5 * lift;
    }, linear);
    await this.impact(10, turbo);
    s.destroy();
    glow.destroy();
  }

  /** A sheet of light across the grid, starting each reveal pass. */
  async sweep(tier: Tier, turbo: boolean) {
    const flashColor = TIER_COLOR[tier];
    const g = new Graphics();
    g.blendMode = 'add';
    this.addChild(g);
    await this.anim.tween(turbo ? 200 : 520, (t) => {
      const x = -120 + t * (5 * CELL_W + 240);
      g.clear().rect(x - 60, -10, 120, ROWS * CELL_H + 20).fill({ color: flashColor, alpha: 0.28 * Math.sin(t * Math.PI) });
    }, linear);
    g.destroy();
  }

  /** Puts a prize plaque into a frame: a credit value (in dollars) or a jackpot badge. */
  async showPrize(cell: number, label: { text: string } | { jackpot: Texture; multiplier: number }, turbo: boolean, ms = 360) {
    const s = this.slots[cell];
    const plaque = s.plaque;
    plaque.removeChildren().forEach((ch) => ch.destroy());
    if ('text' in label) {
      const bg = new Graphics().roundRect(-48, -20, 96, 40, 10).fill({ color: C.ink, alpha: 0.85 })
        .roundRect(-48, -20, 96, 40, 10).stroke({ width: 2, color: TIER_COLOR[s.tier] });
      const t = new Text({
        text: label.text,
        style: { fontFamily: FONT_TITLE, fontSize: label.text.length > 7 ? 19 : 23, fontWeight: '900', fill: C.goldLight, stroke: { color: C.ink, width: 4 }, padding: 6 },
      });
      t.anchor.set(0.5);
      plaque.addChild(bg, t);
    } else {
      const coin = new Sprite(label.jackpot);
      coin.anchor.set(0.5);
      coin.scale.set(0.82);
      plaque.addChild(coin);
      if (label.multiplier > 1) {
        const m = new Text({
          text: `×${label.multiplier}`,
          style: { fontFamily: FONT_TITLE, fontSize: 26, fontWeight: '900', fill: C.goldLight, stroke: { color: C.ink, width: 5 }, padding: 6 },
        });
        m.anchor.set(0.5);
        m.position.set(38, 30);
        plaque.addChild(m);
      }
    }
    await this.anim.tween(turbo ? ms * 0.4 : ms, (t) => plaque.scale.set(0.2 + 0.8 * t), easeOutBack);
  }

  center(cell: number): Point {
    return cellCenter(cell);
  }

  destroy() {
    this.stopGlow();
    super.destroy({ children: true });
  }
}

function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
