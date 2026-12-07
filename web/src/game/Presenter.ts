/**
 * Presentation adapter. Animates a RoundResult's events in order and shows
 * only values carried by those events; it never recalculates an outcome.
 */
import {
  BRONZE, GOLD, SILVER, prizeLabel, type BuildAction, type FeatureEntry, type GameConfig, type RevealedPrize, type RoundResult,
} from '../../../src/engine/index.ts';
import type { SymbolArt } from '../art/symbols.ts';
import { CELL_H, CELL_W, GRID_X, GRID_Y, money, ROWS } from '../art/theme.ts';
import type { Anim } from '../view/anim.ts';
import type { Background, Banner, CollectMeter, Hud, MessageBar, Meters, Popup } from '../view/chrome.ts';
import type { FramesView } from '../view/FramesView.ts';
import type { GridView } from '../view/GridView.ts';
import type { Lightning } from '../view/Lightning.ts';
import type { Particles } from '../view/Particles.ts';
import type { Pot } from '../view/Pot.ts';
import type { WheelView } from '../view/WheelView.ts';

export interface Views {
  background: Background;
  grid: GridView;
  frames: FramesView;
  lightning: Lightning;
  wheel: WheelView;
  meters: Meters;
  message: MessageBar;
  banner: Banner;
  popup: Popup;
  collect: CollectMeter;
  hud: Hud;
  pot: Pot;
  particles: Particles;
}

const ALL_CELLS = new Set(Array.from({ length: 15 }, (_, i) => i));

export class Presenter {
  turbo = false;

  /**
   * @param waitForSpin Resolves when the player presses SPIN (used to spin the wheel);
   *   `prompt` is shown under the reels meanwhile.
   */
  constructor(
    private readonly cfg: GameConfig,
    private readonly art: SymbolArt,
    private readonly v: Views,
    private readonly anim: Anim,
    private readonly waitForSpin: (prompt: string) => Promise<void>,
  ) {}

  private get t() {
    return this.turbo || this.anim.skipping;
  }

  /** Screen position of a cell's centre (for particles, which live on the root). */
  private screen(cell: number) {
    return { x: GRID_X + Math.floor(cell / ROWS) * CELL_W + CELL_W / 2, y: GRID_Y + (cell % ROWS) * CELL_H + CELL_H / 2 };
  }

  async present(result: RoundResult): Promise<void> {
    const { v, cfg } = this;
    v.meters.show(result.metersAtStart);
    v.hud.setWin(0);
    v.message.set('');

    let shown = 0;
    let baseStops: number[] = [];
    let baseCells = { comets: [] as number[], bolts: [] as number[] };
    let gamesLeft = 0;
    const addWin = (n: number) => { shown += n; v.hud.setWin(shown); };

    for (const e of result.events) {
      switch (e.type) {
        case 'spin': {
          if (e.mode === 'base') {
            baseStops = e.stops;
            baseCells = { comets: e.cometCells, bolts: e.boltCells };
            await this.baseSpin(e, addWin);
          } else {
            // A skip only speeds up the free game in progress, never the rest of the feature.
            this.anim.skipping = false;
            v.message.set(`FREE GAME ${e.freeGame} · ${gamesLeft - 1} LEFT`);
            await v.grid.spin(e.stops, e.grid, 'free', this.t);
            if (e.lineWins.length) {
              addWin(e.lineTotal);
              v.message.set(`FREE GAME ${e.freeGame} · WIN ${money(e.lineTotal)}`);
              await v.grid.showLineWins(e.lineWins, this.t ? 350 : 900);
              v.grid.clearWins();
            }
            if (e.builds.length) {
              await v.grid.pulse(e.boltCells, this.t ? 150 : 350);
              for (const a of e.builds) await v.frames.build(a, this.t);
            }
            v.frames.setAll(e.frames);
            if (e.gamesAdded > 0) await v.popup.show(`+${e.gamesAdded} GAME${e.gamesAdded === 1 ? '' : 'S'}`, this.t ? 250 : 700);
            gamesLeft = e.gamesLeft;
            v.message.set(`FREE GAMES LEFT: ${gamesLeft}`);
            if (e.frames.every((f) => f === GOLD)) await v.popup.show('ALL GOLD!', this.t ? 500 : 1400);
            else await this.anim.wait(this.t ? 120 : 400);
          }
          break;
        }

        case 'wheel': {
          this.anim.skipping = false;
          await v.banner.show('GOLDEN WHEEL', '3 COMETS', this.t ? 500 : 1300);
          await v.wheel.show(this.t);
          await this.waitForSpin('PRESS SPIN TO SPIN THE WHEEL');
          v.message.set('');
          await v.wheel.spinTo(e.wedgeIndex, this.t);
          await v.wheel.celebrate(e.wedgeIndex, this.t);
          const w = e.wedge;
          if (w.kind === 'jackpot') {
            void v.meters.flash(w.jackpot);
            await v.banner.show(`${prizeLabel(cfg, w).toUpperCase().replace(' X', ' ×')} JACKPOT`, money(e.amount), this.t ? 500 : 1600);
            addWin(e.amount);
          } else if (w.kind === 'credits') {
            addWin(e.amount);
            await v.banner.show('WHEEL WIN', money(e.amount), this.t ? 400 : 1300);
          }
          v.meters.show(e.meters);
          await v.wheel.hide(this.t);
          break;
        }

        case 'featureStart': {
          this.anim.skipping = false;
          gamesLeft = e.games;
          v.frames.clear();
          await v.banner.show(entryTitle(e.entry), `${e.games} FREE GAMES`, this.t ? 500 : 1400);
          await this.setup(e.entry, e.setup, baseCells.comets, e.block);
          v.frames.setAll(e.frames);
          await this.anim.wait(this.t ? 100 : 400);
          v.background.draw(true);
          v.grid.setMode('free');
          v.message.set(`FREE GAMES LEFT: ${gamesLeft}`);
          break;
        }

        case 'reveal':
          this.anim.skipping = false;
          await this.reveal(e.prizes, addWin);
          v.meters.show(e.meters);
          break;

        case 'featureEnd':
          this.anim.skipping = false;
          await v.banner.countUp(`${entryTitle(e.entry)} WIN`, e.total, this.t ? 400 : 1600);
          v.collect.hide();
          v.frames.clear();
          v.grid.dimExcept(ALL_CELLS, 1);
          v.background.draw(false);
          v.grid.setMode('base', baseStops);
          v.message.set('');
          break;

        case 'roundEnd':
          if (shown !== e.totalWin) console.error(`Presentation showed ${shown} but the round paid ${e.totalWin}`);
          v.hud.setWin(e.totalWin);
          if (e.totalWin >= cfg.bet * 20 && !this.t) await v.banner.countUp(bigWinTitle(e.totalWin / cfg.bet), e.totalWin, 2200);
          v.message.set(e.totalWin > 0 ? `WIN ${money(e.totalWin)}` : '');
          break;
      }
    }
  }

  private async baseSpin(e: Extract<RoundResult['events'][number], { type: 'spin' }>, addWin: (n: number) => void) {
    const { v } = this;
    // Each bolt sends a crackle of sparks up into the pot as its reel stops.
    const flights: Promise<void>[] = [];
    const onReelStop = e.boltCells.length
      ? (reel: number) => {
        for (const c of e.boltCells) {
          if (Math.floor(c / ROWS) !== reel) continue;
          void v.grid.pulse([c], 300);
          flights.push(v.particles.burst(this.screen(c), v.pot.target, () => v.pot.absorb(), { turbo: this.t, count: 8 }));
        }
      }
      : undefined;
    await v.grid.spin(e.stops, e.grid, 'base', this.t, onReelStop);
    await Promise.all(flights);
    if (e.lineWins.length) {
      addWin(e.lineTotal);
      v.message.set(`WIN ${money(e.lineTotal)}`);
      await v.grid.showLineWins(e.lineWins, this.t ? 400 : 1100);
    }
    if (e.cometPay) {
      addWin(e.cometPay);
      v.message.set(`${e.cometCount} COMETS PAY ${money(e.cometPay)}`);
    }
    if (e.wheelTrigger) await v.grid.pulse(e.cometCells, this.t ? 400 : 1100);
    if (e.boltTrigger) {
      // Lightning crackles over every bolt.
      const strikes = e.boltCells.map((c, i) => this.anim.wait(i * 60).then(() => {
        const p = v.frames.center(c);
        return v.lightning.strike({ x: p.x, y: -280 }, p, { ms: this.t ? 160 : 360, scale: 0.8 });
      }));
      await Promise.all([...strikes, v.grid.pulse(e.boltCells, this.t ? 400 : 1000)]);
      if (e.boltTrigger === 'draw' && !this.t) v.message.set('LIGHTNING STRIKES!');
    }
    v.grid.clearWins();
  }

  /** The setup of a feature: frames seeded under bolts, Comet streaks, a Thunderstrike block, Gold Rush ignition. */
  private async setup(entry: FeatureEntry, setup: BuildAction[], comets: number[], block: { rows: number; reels: number; reel: number; row: number } | null) {
    const { v } = this;
    switch (entry) {
      case 'Bolt':
        await Promise.all(setup.map((a, i) => this.anim.wait(i * (this.t ? 40 : 140)).then(() => v.frames.build(a, this.t))));
        break;
      case 'Comet Trail': {
        // The engine lists each Comet's builds together, rightmost Comet first.
        let i = 0;
        for (const c of [...comets].sort((a, b) => b - a)) {
          const n = 5 - Math.floor(c / ROWS);
          await v.frames.cometRun(setup.slice(i, i + n), this.t);
          i += n;
        }
        break;
      }
      case 'Thunderstrike': {
        if (!block) break;
        const tl = v.frames.center(block.reel * ROWS + block.row);
        const br = v.frames.center((block.reel + block.reels - 1) * ROWS + block.row + block.rows - 1);
        const mid = { x: (tl.x + br.x) / 2, y: (tl.y + br.y) / 2 };
        const strike = v.lightning.strike({ x: mid.x, y: -500 }, mid, { scale: 3, ms: this.t ? 300 : 700 });
        await this.anim.wait(this.t ? 80 : 220);
        await Promise.all([strike, v.frames.landTogether(setup.map((a) => a.target), BRONZE, this.t)]);
        break;
      }
      case 'Gold Rush':
        await v.grid.pulse(comets, this.t ? 300 : 700);
        await Promise.all(setup.map((a) => {
          const p = v.frames.center(a.target);
          return v.lightning.strike({ x: p.x, y: -300 }, p, { scale: 1.4, ms: this.t ? 200 : 450 });
        }));
        await v.frames.landTogether(setup.map((a) => a.target), GOLD, this.t);
        break;
    }
  }

  /** Bronze nearly together, Silver staggered, Gold one at a time with a coin flip for big prizes. */
  private async reveal(prizes: RevealedPrize[], addWin: (n: number) => void) {
    const { v, cfg } = this;
    v.grid.dimExcept(new Set(prizes.map((p) => p.cell)), 0.3);
    v.message.set('FRAME REVEAL');
    v.collect.start();
    for (const tier of [BRONZE, SILVER, GOLD] as const) {
      const list = prizes.filter((p) => p.tier === tier);
      if (!list.length) continue;
      await v.frames.sweep(tier, this.t);
      if (tier === BRONZE) {
        await Promise.all(list.map((p, i) => this.anim.wait(i * (this.t ? 20 : 70)).then(() => v.frames.showPrize(p.cell, this.label(p), this.t, 700))));
        await this.anim.wait(this.t ? 150 : 500);
        await Promise.all(list.map((p) => this.fly(p, addWin)));
      } else if (tier === SILVER) {
        const flights: Promise<void>[] = [];
        for (const p of list) {
          await v.frames.showPrize(p.cell, this.label(p), this.t, 450);
          flights.push(this.fly(p, addWin));
          await this.anim.wait(this.t ? 80 : 350);
        }
        await Promise.all(flights);
        await this.anim.wait(this.t ? 100 : 400);
      } else {
        for (const p of list) {
          const big = p.amount >= cfg.coinFlipThreshold || (p.prize.kind === 'jackpot' && cfg.jackpots[p.prize.jackpot].name !== 'Mini');
          if (big) await v.frames.coinFlip(p.cell, this.art.valueCoin, this.t);
          await v.frames.showPrize(p.cell, this.label(p), this.t, 500);
          if (p.prize.kind === 'jackpot') {
            void v.meters.flash(p.prize.jackpot);
            await v.banner.show(`${prizeLabel(cfg, p.prize).toUpperCase().replace(' X', ' ×')} JACKPOT`, money(p.amount), this.t ? 500 : 1600);
          }
          await this.fly(p, addWin);
          await this.anim.wait(this.t ? 100 : 500);
        }
      }
    }
    await this.anim.wait(this.t ? 150 : 600);
  }

  private label(p: RevealedPrize): { text: string } | { jackpot: import('pixi.js').Texture; multiplier: number } {
    if (p.prize.kind === 'credits') return { text: money(p.amount) };
    return { jackpot: this.art.jackpotCoin(this.cfg.jackpots[p.prize.jackpot].name), multiplier: p.prize.multiplier };
  }

  /** A prize's value flies to the pot and adds to the FRAME WINS meter. */
  private async fly(p: RevealedPrize, addWin: (n: number) => void) {
    const { v } = this;
    await v.particles.burst(this.screen(p.cell), v.pot.target, () => v.pot.absorb(), { turbo: this.t, count: p.tier === GOLD ? 16 : 8 });
    addWin(p.amount);
    await v.collect.add(p.amount, this.t ? 120 : 300);
  }
}

function entryTitle(entry: FeatureEntry): string {
  return entry === 'Bolt' ? 'BOLT FREE GAMES' : entry.toUpperCase();
}

function bigWinTitle(x: number): string {
  return x >= 100 ? 'MEGA WIN' : x >= 50 ? 'SUPER WIN' : 'BIG WIN';
}
