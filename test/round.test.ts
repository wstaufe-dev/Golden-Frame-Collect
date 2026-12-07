import { describe, expect, it } from 'vitest';
import {
  BRONZE, breakdownTotal, cashIn, cashOut, createState, EMPTY, GOLD, playRound, MersenneTwister, SettlementError, settleRound, SILVER,
  type BuildAction, type GameConfig, type GameEvent, type RoundOptions, type Tier,
} from '../src/engine/index.ts';
import { customConfig, realConfig } from './helpers.ts';

const BIG = 1e12;

/** Base reels where every stop shows the given symbol on each reel (3-stop strips). */
const solidReels = (...perReel: string[]) => perReel.map((s) => [s, s, s]);
const play = (cfg: GameConfig, seed = 1, state = createState(cfg, BIG), opts: RoundOptions = {}) => {
  const result = playRound(cfg, state, new MersenneTwister(seed), opts);
  settleRound(state, result);
  return { result, state };
};
const ofType = <T extends GameEvent['type']>(events: GameEvent[], t: T) =>
  events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === t);

describe('wager, meters and settlement', () => {
  const cfg = realConfig();

  it('debits the bet and credits the win only on settlement', () => {
    const state = createState(cfg, 1000);
    const result = playRound(cfg, state, new MersenneTwister(3));
    expect(state.credits).toBe(1000 - cfg.bet);
    settleRound(state, result);
    expect(state.credits).toBe(1000 - cfg.bet + result.totalWin);
  });

  it('adds 0.56 cr to Major and 0.16 cr to Grand per paid spin', () => {
    const state = createState(cfg, BIG);
    const major = cfg.jackpots.findIndex((j) => j.name === 'Major');
    for (let i = 0; i < 10; i++) {
      const r = playRound(cfg, state, new MersenneTwister(100 + i));
      settleRound(state, r);
      if (r.jackpotWins.length) return; // a jackpot win resets a meter; the scenario below covers that
    }
    expect(state.meters[major]).toBe(5_000_000 + 10 * 56);
    expect(state.meters[cfg.grandJackpot]).toBe(100_000_000 + 10 * 16);
  });

  it('rejects stale, duplicate and out-of-order settlement', () => {
    const state = createState(cfg, BIG);
    const r1 = playRound(cfg, state, new MersenneTwister(1));
    expect(() => playRound(cfg, state, new MersenneTwister(2))).toThrow(SettlementError);
    settleRound(state, r1);
    expect(() => settleRound(state, r1)).toThrow(SettlementError);
    const r2 = playRound(cfg, state, new MersenneTwister(2));
    expect(() => settleRound(state, { ...r2, roundId: r1.roundId })).toThrow(SettlementError);
  });

  it('refuses to play without enough credits', () => {
    expect(() => playRound(cfg, createState(cfg, 79), new MersenneTwister(1))).toThrow(/Insufficient/);
  });

  it('is deterministic for a seed', () => {
    const a = play(cfg, 99).result;
    const b = play(cfg, 99).result;
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('cash in and cash out', () => {
  const cfg = realConfig();
  it('adds and removes credits between rounds only', () => {
    const state = createState(cfg, 0);
    cashIn(state, 5000);
    expect(state.credits).toBe(5000);
    const r = playRound(cfg, state, new MersenneTwister(1));
    expect(() => cashIn(state, 5000)).toThrow(/during a round/);
    expect(() => cashOut(state)).toThrow(/during a round/);
    settleRound(state, r);
    const out = cashOut(state);
    expect(out).toBe(5000 - cfg.bet + r.totalWin);
    expect(state.credits).toBe(0);
    expect(() => cashIn(state, 0)).toThrow(RangeError);
  });
});

// ---------- Golden Frame Collect rules ----------

/** 3-stop strips showing one symbol column per reel: col[r] is [top, middle, bottom]. */
const columns = (...cols: string[][]) => cols.map((c) => c.slice());
const F = ['F1', 'F2', 'F3'];
const BOLTS = ['MB', 'MB', 'MB'];
const cometTop = ['SC1', 'F2', 'F3'];

const featureStarts = (events: GameEvent[]) => ofType(events, 'featureStart');

describe('base game triggers', () => {
  it('starts Bolt free games on 6+ bolts with a Bronze frame under each', () => {
    const cfg = customConfig((r) => { r.baseReels = columns(BOLTS, BOLTS, F, F, F); });
    const { result } = play(cfg);
    const base = result.events[0];
    expect(base.type === 'spin' && base.boltTrigger).toBe('auto');
    const [start] = featureStarts(result.events);
    expect(start.entry).toBe('Bolt');
    expect(start.frames).toEqual([1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(start.games).toBe(cfg.fgGames);
  });

  it('draws for 1–5 bolts, but not on a spin that spins the wheel', () => {
    const always = (r: any) => { r.boltTrigger = r.boltTrigger.map((b: any) => ({ ...b, yes: 1, no: 0 })); };
    const noWheel = customConfig((r) => { always(r); r.baseReels = columns(['MB', 'F2', 'F3'], F, F, F, F); });
    expect(ofType(play(noWheel).result.events, 'spin')[0].boltTrigger).toBe('draw');
    const wheel = customConfig((r) => { always(r); r.baseReels = columns(['MB', 'F2', 'F3'], F, cometTop, cometTop, cometTop); });
    const e = play(wheel).result.events;
    expect(ofType(e, 'spin')[0]).toMatchObject({ wheelTrigger: true, boltTrigger: null });
    expect(ofType(e, 'wheel')).toHaveLength(1);
  });

  it('still auto-triggers on 6 bolts when the wheel spins too, wheel first', () => {
    const cfg = customConfig((r) => { r.baseReels = columns(BOLTS, BOLTS, cometTop, cometTop, cometTop); });
    const kinds = play(cfg, 5, undefined, { forceWheelWedge: 0 }).result.events.map((e) => e.type);
    expect(kinds.indexOf('wheel')).toBeLessThan(kinds.indexOf('featureStart'));
    expect(ofType(play(cfg, 5, undefined, { forceWheelWedge: 0 }).result.events, 'featureStart').map((s) => s.entry)).toEqual(['Bolt']);
  });

  it('pays Comet awards: 4 Comets 400, 5 Comets 4000', () => {
    const four = customConfig((r) => { r.baseReels = columns(F, cometTop, cometTop, cometTop, cometTop); });
    expect(ofType(play(four, 1, undefined, { forceWheelWedge: 0 }).result.events, 'spin')[0].cometPay).toBe(400);
    const five = customConfig((r) => { r.baseReels = columns(cometTop, cometTop, cometTop, cometTop, cometTop); });
    expect(ofType(play(five, 1, undefined, { forceWheelWedge: 0 }).result.events, 'spin')[0].cometPay).toBe(4000);
  });
});

describe('Golden Wheel', () => {
  const cfg = customConfig((r) => { r.baseReels = columns(F, F, cometTop, cometTop, cometTop); });
  const wedge = (label: string) => cfg.wheel.items.findIndex((w) =>
    (w.kind === 'feature' && w.feature === label) ||
    (w.kind === 'jackpot' && `${cfg.jackpots[w.jackpot].name}${w.multiplier > 1 ? ` x${w.multiplier}` : ''}` === label));

  it.each([['Mini', 1000], ['Mini x2', 2000], ['Mini x3', 3000], ['Minor', 2500], ['Minor x2', 5000], ['Minor x3', 7500]])(
    'pays %s as %i cr', (label, amount) => {
      const { result } = play(cfg, 1, undefined, { forceWheelWedge: wedge(label) });
      expect(ofType(result.events, 'wheel')[0].amount).toBe(amount);
      expect(featureStarts(result.events)).toHaveLength(0);
    });

  it('pays the Grand at its meter value and resets it', () => {
    const state = createState(cfg, BIG);
    const { result } = play(cfg, 1, state, { forceWheelWedge: wedge('Grand') });
    expect(ofType(result.events, 'wheel')[0].amount).toBe(Math.floor(result.metersAtStart[cfg.grandJackpot] / 100));
    expect(state.meters[cfg.grandJackpot]).toBe(cfg.jackpots[cfg.grandJackpot].resetCenti);
  });

  it('Comet Trail: Comets travel right, rightmost first, building every position they touch', () => {
    // Comets on reels 3, 4, 5, top row: reel 5 builds cell 12; reel 4 builds 9, 12; reel 3 builds 6, 9, 12.
    const { result } = play(cfg, 1, undefined, { forceWheelWedge: wedge('Comet Trail'), forceBaseStops: [0, 0, 0, 0, 0] });
    const [start] = featureStarts(result.events);
    expect(start.entry).toBe('Comet Trail');
    expect(start.setup.map((a) => [a.source, a.to])).toEqual([[12, 1], [9, 1], [12, 2], [6, 1], [9, 2], [12, 3]]);
  });

  it('Thunderstrike: a block of Bronze frames that fits the grid', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const [start] = featureStarts(play(cfg, seed, undefined, { forceWheelWedge: wedge('Thunderstrike') }).result.events);
      const b = start.block!;
      expect(b.row + b.rows).toBeLessThanOrEqual(3);
      expect(b.reel + b.reels).toBeLessThanOrEqual(5);
      const inBlock = (c: number) => Math.floor(c / 3) >= b.reel && Math.floor(c / 3) < b.reel + b.reels && c % 3 >= b.row && c % 3 < b.row + b.rows;
      start.frames.forEach((t, c) => expect(t).toBe(inBlock(c) ? BRONZE : EMPTY));
    }
  });

  it('Gold Rush: Comet positions start Gold and only Gold frames ever exist', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const e = play(cfg, seed, undefined, { forceWheelWedge: wedge('Gold Rush'), forceBaseStops: [0, 0, 0, 0, 0] }).result.events;
      const [start] = featureStarts(e);
      expect(start.goldRush).toBe(true);
      expect(start.frames.flatMap((t, c) => (t === GOLD ? [c] : []))).toEqual([6, 9, 12]);
      for (const s of ofType(e, 'spin').slice(1)) expect(s.frames.every((t) => t === EMPTY || t === GOLD)).toBe(true);
    }
  });
});

describe('free games', () => {
  it('a full screen of bolts fills the grid with Gold and ends early', () => {
    const cfg = customConfig((r) => {
      r.baseReels = columns(BOLTS, BOLTS, F, F, F);
      r.fgReels = columns(BOLTS, BOLTS, BOLTS, BOLTS, BOLTS);
    });
    const { result } = play(cfg);
    const spins = ofType(result.events, 'spin').filter((s) => s.mode === 'free');
    expect(spins.map((s) => s.frames.filter((t) => t === GOLD).length)).toEqual([0, 6, 15]);
    // Spin 3: 9 Silvers build to Gold first, then the 6 bolts on Golds find nothing to upgrade.
    expect(spins[2].builds.filter((a) => a.redirected).every((a) => a.target === -1)).toBe(true);
    expect(spins.map((s) => s.gamesAdded)).toEqual([1, 1, 1]);
    const reveal = ofType(result.events, 'reveal')[0];
    expect(reveal.allGold).toBe(true);
    expect(reveal.prizes).toHaveLength(15);
    expect(ofType(result.events, 'featureEnd')[0].gamesPlayed).toBe(3);
  });

  it('stops adding games at the game cap', () => {
    const cfg = customConfig((r) => {
      r.baseReels = columns(BOLTS, BOLTS, F, F, F);
      r.fgReels = columns(BOLTS, F, F, F, F); // 3 bolts every spin, all on reel 1
      r.settings['FG Game Cap'] = 8;
    });
    const spins = ofType(play(cfg).result.events, 'spin').filter((s) => s.mode === 'free');
    expect(spins).toHaveLength(8);
    expect(spins.map((s) => s.gamesAdded)).toEqual([1, 1, 0, 0, 0, 0, 0, 0]);
  });

  it('pays Mini x2 from a frame as two Minis', () => {
    const cfg = customConfig((r) => {
      r.baseReels = columns(BOLTS, BOLTS, F, F, F);
      r.fgReels = columns(F, F, F, F, F);
      r.prizeTables[0].rows = [{ entry: 'Mini x2', weight: 1 }];
    });
    const reveal = ofType(play(cfg).result.events, 'reveal')[0];
    expect(reveal.prizes.map((p) => p.amount)).toEqual([2000, 2000, 2000, 2000, 2000, 2000]);
  });
});

/** Applies a build action to a copy of `frames`, checking it follows the rules. */
function applyBuild(frames: Tier[], a: BuildAction, goldRush: boolean): void {
  if (!a.redirected) {
    expect(a.target).toBe(a.source);
    expect(frames[a.source]).toBe(a.from);
    expect(a.from).not.toBe(GOLD);
    expect(a.to).toBe(goldRush ? GOLD : a.from + 1);
  } else {
    expect(frames[a.source]).toBe(GOLD);
    const has = (t: Tier) => frames.some((x) => x === t);
    if (a.target === -1) {
      expect(goldRush ? has(EMPTY) : has(SILVER) || has(BRONZE) || has(EMPTY)).toBe(false);
      return;
    }
    expect(frames[a.target]).toBe(a.from);
    if (goldRush) expect([a.from, a.to]).toEqual([EMPTY, GOLD]);
    else if (a.from === BRONZE) { expect(has(SILVER)).toBe(false); expect(a.to).toBe(SILVER); }
    else if (a.from === EMPTY) { expect(has(SILVER) || has(BRONZE)).toBe(false); expect(a.to).toBe(BRONZE); }
    else expect([a.from, a.to]).toEqual([SILVER, GOLD]);
  }
  frames[a.target] = a.to;
}

describe('round invariants over many seeded rounds', () => {
  const real = realConfig();
  // Every base spin spins the wheel (3 Comets) and lands 2 bolts, so each wheel feature is played often.
  const wheelHeavy = customConfig((r) => { r.baseReels = columns(['MB', 'F1', 'MB'], F, cometTop, cometTop, cometTop); });

  it.each([['the real math', real, 150_000], ['a wheel on every spin', wheelHeavy, 20_000]] as const)('holds for %s', (_n, cfg, rounds) => {
    const state = createState(cfg, BIG);
    const src = new MersenneTwister(2024);
    let features = 0;
    for (let i = 0; i < rounds; i++) {
      const r = playRound(cfg, state, src);
      settleRound(state, r);
      expect(breakdownTotal(r.breakdown)).toBe(r.totalWin);

      let frames: Tier[] = [];
      let goldRush = false;
      let awarded = 0;
      let left = 0;
      for (const e of r.events) {
        if (e.type === 'featureStart') {
          features++;
          frames = new Array<Tier>(15).fill(EMPTY);
          goldRush = e.goldRush;
          for (const a of e.setup) {
            if (e.entry === 'Comet Trail') applyBuild(frames, a, false);
            else frames[a.target] = a.to;
          }
          expect(frames).toEqual(e.frames);
          awarded = left = e.games;
        } else if (e.type === 'spin' && e.mode === 'free') {
          expect(left).toBeGreaterThan(0);
          expect(frames.every((t) => t === GOLD)).toBe(false);
          // Direct builds first, then redirects of bolts on positions that were Gold at the start of the spin.
          const firstRedirect = e.builds.findIndex((a) => a.redirected);
          if (firstRedirect >= 0) expect(e.builds.slice(firstRedirect).every((a) => a.redirected)).toBe(true);
          expect(e.builds.filter((a) => a.redirected).map((a) => a.source)).toEqual(e.boltCells.filter((c) => frames[c] === GOLD));
          expect(e.builds).toHaveLength(e.boltCount);
          for (const a of e.builds) applyBuild(frames, a, goldRush);
          expect(frames).toEqual(e.frames);
          const add = e.boltCount >= cfg.fgExtensionBolts ? Math.min(cfg.fgExtensionGames, cfg.fgGameCap - awarded) : 0;
          expect(e.gamesAdded).toBe(add);
          awarded += add;
          left = left - 1 + add;
          expect(e.gamesLeft).toBe(left);
        } else if (e.type === 'reveal') {
          expect(left === 0 || frames.every((t) => t === GOLD)).toBe(true);
          expect(e.allGold).toBe(frames.every((t) => t === GOLD));
          const framed = frames.flatMap((t, c) => (t !== EMPTY ? [c] : []));
          expect(e.prizes.map((p) => p.cell).sort((a, b) => a - b)).toEqual(framed);
          expect(e.prizes.map((p) => p.tier)).toEqual([...e.prizes.map((p) => p.tier)].sort());
          for (const p of e.prizes) expect(p.tier).toBe(frames[p.cell]);
          expect(e.total).toBe(e.prizes.reduce((a, p) => a + p.amount, 0));
        }
      }
    }
    expect(features).toBeGreaterThan(rounds / 150);
  }, 120_000);
});
