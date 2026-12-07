/**
 * One reel column. It scrolls the real strip and stops exactly on the stop
 * the engine chose: the presentation never picks outcomes itself.
 */
import { BlurFilter, Container, Sprite, type Texture } from 'pixi.js';
import { CELL_H, CELL_W, ROWS } from '../art/theme.ts';
import { easeInCubic, easeOutBack, linear, type Anim } from './anim.ts';

const SPEED = 30; // symbols per second at full speed
const SPIN_BLUR = 4;

export interface ReelArt {
  symbol(id: number): Texture;
}

export class ReelView extends Container {
  private strip: number[];
  private pos = 0;
  private readonly cells: Sprite[] = [];
  private readonly blur = new BlurFilter({ strengthX: 0, strengthY: 0, quality: 2 });

  constructor(strip: number[], private readonly art: ReelArt, private readonly anim: Anim) {
    super();
    this.strip = strip;
    for (let i = 0; i < ROWS + 2; i++) {
      const s = new Sprite();
      s.anchor.set(0.5);
      s.x = CELL_W / 2;
      this.cells.push(s);
      this.addChild(s);
    }
    this.filters = [this.blur];
    this.render();
  }

  /** Switch strip (base ↔ free games) showing `stop`. */
  setStrip(strip: number[], stop: number) {
    this.strip = strip;
    this.pos = stop;
    this.render();
  }

  /** The display object at visible row 0..2 (valid when stopped). */
  spriteAt(row: number): Sprite {
    return this.cells[row + 1];
  }

  private render() {
    const len = this.strip.length;
    const base = Math.floor(this.pos);
    const frac = this.pos - base;
    for (let i = 0; i < this.cells.length; i++) {
      const idx = (((base + i - 1) % len) + len) % len;
      const s = this.cells[i];
      s.y = (i - 1 - frac) * CELL_H + CELL_H / 2;
      s.scale.set(1);
      s.texture = this.art.symbol(this.strip[idx]);
    }
  }

  /** Spin and land on `stop`. `distance` is how many symbols pass at full speed. */
  async spinTo(stop: number, delayMs: number, distance: number, isAnticipating?: () => void) {
    await this.anim.wait(delayMs);
    const p0 = this.pos;
    await this.anim.tween(110, (t) => { this.pos = p0 + 0.3 * t; this.render(); }, easeInCubic);
    this.blur.strengthY = SPIN_BLUR;
    isAnticipating?.();
    const start = stop + distance + 0.5;
    const end = stop + 0.5;
    await this.anim.tween(((start - end) / SPEED) * 1000, (t) => { this.pos = start + (end - start) * t; this.render(); }, linear);
    this.blur.strengthY = 0;
    await this.anim.tween(300, (t) => { this.pos = end + (stop - end) * t; this.render(); }, easeOutBack);
    this.pos = stop;
    this.render();
  }

  /** Immediately show `stop`. */
  snap(stop: number) {
    this.pos = stop;
    this.blur.strengthY = 0;
    this.render();
  }
}
