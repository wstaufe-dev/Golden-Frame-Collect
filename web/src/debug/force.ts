/**
 * Debug preconditions. Each scenario turns into RoundOptions: base stops that
 * set up a trigger, plus (where needed) a forced wheel wedge, forced free-game
 * stops or a forced Gold prize. The round is still played by the normal engine.
 */
import {
  countSymbol, evaluateLines, GOLD, windowFor, type GameConfig, type RoundOptions, type Tier,
} from '../../../src/engine/index.ts';

export type Scenario =
  | { kind: 'bolts'; count: number }
  | { kind: 'boltDraw' }
  | { kind: 'wheel'; wedge: number }
  | { kind: 'boltsEvery' }
  | { kind: 'allGold' }
  | { kind: 'coinFlip' }
  | { kind: 'bigwin' };

interface Window { stop: number; comets: number; bolts: number }

function windows(cfg: GameConfig, strips: number[][], reel: number): Window[] {
  const strip = strips[reel];
  return strip.map((_, stop) => {
    let comets = 0, bolts = 0;
    for (let r = 0; r < cfg.rows; r++) {
      const s = strip[(stop + r) % strip.length];
      if (s === cfg.comet) comets++;
      if (s === cfg.bolt) bolts++;
    }
    return { stop, comets, bolts };
  });
}

const pick = <T>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)];

/** Random base stops with exactly `comets` Comets and a bolt total in [lo, hi]. */
function baseStops(cfg: GameConfig, comets: number, lo: number, hi: number): number[] | null {
  const w = cfg.baseReels.map((_, r) => windows(cfg, cfg.baseReels, r));
  for (let i = 0; i < 50_000; i++) {
    const ws = w.map((l, r) => pick(l.filter((x) => (r < comets ? x.comets === 1 : x.comets === 0))));
    const n = ws.reduce((a, x) => a + x.bolts, 0);
    if (n >= lo && n <= hi) return ws.map((x) => x.stop);
  }
  return null;
}

/** Free-game stops with the most bolts; with `preferOpen`, bolts on non-Gold positions count first. */
function boltyFreeStops(cfg: GameConfig, frames: readonly Tier[], preferOpen: boolean): number[] {
  let best: number[] = cfg.fgReels.map(() => 0);
  let bestScore = -1;
  for (let i = 0; i < 3000; i++) {
    const stops = cfg.fgReels.map((s) => Math.floor(Math.random() * s.length));
    const grid = windowFor(cfg, cfg.fgReels, stops);
    let score = 0;
    grid.forEach((s, c) => { if (s === cfg.bolt) score += preferOpen && frames[c] === GOLD ? 1 : 10; });
    if (score > bestScore) { bestScore = score; best = stops; }
  }
  return best;
}

function bigWinStops(cfg: GameConfig): number[] | null {
  let best: number[] | null = null;
  let bestPay = -1;
  for (let i = 0; i < 4000; i++) {
    const stops = cfg.baseReels.map((s) => Math.floor(Math.random() * s.length));
    const grid = windowFor(cfg, cfg.baseReels, stops);
    if (countSymbol(grid, cfg.bolt) || countSymbol(grid, cfg.comet)) continue;
    const pay = evaluateLines(cfg, grid).reduce((a, x) => a + x.pay, 0);
    if (pay > bestPay) { bestPay = pay; best = stops; }
  }
  return best;
}

/** RoundOptions for a scenario, or null if no stops could be found. */
export function scenarioOptions(cfg: GameConfig, s: Scenario): RoundOptions | null {
  const auto = cfg.boltAutoTrigger;
  const opts = (stops: number[] | null, extra: RoundOptions = {}): RoundOptions | null => (stops ? { forceBaseStops: stops, ...extra } : null);
  switch (s.kind) {
    case 'bolts': return opts(baseStops(cfg, 0, s.count, s.count));
    case 'boltDraw': return opts(baseStops(cfg, 0, 1, auto - 1), { forceBoltDraw: true });
    case 'wheel': return opts(baseStops(cfg, cfg.wheelTriggerComets, 0, auto - 1), { forceWheelWedge: s.wedge });
    case 'boltsEvery': return opts(baseStops(cfg, 0, auto, auto + 2), { forceFreeStops: (_, f) => boltyFreeStops(cfg, f, false) });
    case 'allGold': return opts(baseStops(cfg, 0, auto, auto + 3), { forceFreeStops: (_, f) => boltyFreeStops(cfg, f, true) });
    case 'coinFlip': {
      // The largest credit prize in the Gold table, on frames built up quickly enough to reach Gold.
      const items = cfg.prizes[GOLD].items;
      let idx = 0;
      items.forEach((p, i) => { const q = items[idx]; if (p.kind === 'credits' && (q.kind !== 'credits' || p.credits > q.credits)) idx = i; });
      return opts(baseStops(cfg, 0, auto, auto + 2), { forceFreeStops: (g, f) => (g <= 4 ? boltyFreeStops(cfg, f, true) : undefined), forceGoldPrize: idx });
    }
    case 'bigwin': return opts(bigWinStops(cfg));
  }
}
