/**
 * Simulation statistics. Stats observe RoundResults and never decide outcomes.
 * Accumulators are plain JSON so worker results can be merged.
 */
import { breakdownTotal, GOLD, type FeatureEntry, type GameConfig, type RoundResult } from '../engine/index.ts';
import { binOf, PAYLOAD_BIN_COUNT, type ComponentDef } from './summary.ts';

/** Feature entries in report order. */
export const ENTRIES: FeatureEntry[] = ['Bolt', 'Comet Trail', 'Thunderstrike', 'Gold Rush'];
export const entryIndex = (e: FeatureEntry) => ENTRIES.indexOf(e);
export const entryLabel = (e: FeatureEntry) => (e === 'Bolt' ? 'Bolt Free Games' : e);
const CELLS = 15;

/**
 * Rows of the Game Component Summary, in report order. record() fills
 * compWin / compAwards in the same order.
 */
export function componentDefs(cfg: GameConfig): ComponentDef[] {
  return [
    { name: 'Base Game', counts: 'paid' },
    { name: 'Bonus', counts: 'triggered' },
    { name: 'Full Game', counts: 'paid' },
    { name: 'Bolt Free Games', counts: 'triggered' },
    { name: 'Golden Wheel', counts: 'triggered' },
    { name: 'Wheel Jackpot Wedges', counts: 'paid' },
    { name: 'Comet Trail', counts: 'triggered' },
    { name: 'Thunderstrike', counts: 'triggered' },
    { name: 'Gold Rush', counts: 'triggered' },
    { name: 'FG Line Wins', counts: 'paid' },
    { name: 'Bronze Frames', counts: 'paid' },
    { name: 'Silver Frames', counts: 'paid' },
    { name: 'Gold Frames', counts: 'paid' },
    ...cfg.jackpots.map((j): ComponentDef => ({ name: `${j.name} Jackpot`, counts: 'paid' })),
  ];
}

/** Upper bounds (× bet, exclusive) of the win-size buckets; the final bucket is open-ended. */
export const WIN_BUCKETS = [0, 1, 2, 5, 10, 20, 50, 100, 500, Infinity] as const;

export interface Stats {
  rounds: number;
  wagered: number;
  won: number;
  sumSq: number;
  hits: number;
  maxWin: number;
  baseLines: number;
  cometPays: number;
  freeLines: number;
  /** Frame prizes by tier (index 1..3), credits and jackpots together. */
  framePaid: number[];
  frameCredits: number[];
  wheelCredits: number;
  jackpotPaid: number[];
  jackpotHits: number[];
  /** Jackpot hits and amounts won on the wheel (the rest come from frames). */
  jackpotWheelHits: number[];
  jackpotWheelPaid: number[];
  wheelSpins: number;
  wedgeHits: number[];
  wedgePaid: number[];
  boltAuto: number;
  boltDraw: number;
  /** Spins that both spun the wheel and started Bolt free games. */
  bothTriggered: number;
  /** Per feature entry (ENTRIES order). */
  featPlays: number[];
  featGames: number[];
  featLines: number[];
  featReveal: number[];
  featExtensions: number[];
  featAllGold: number[];
  featMaxWin: number[];
  featSumSq: number[];
  /** Final frames by entry and tier: featTier[entry * 4 + tier]. */
  featTier: number[];
  /** Bolt free games: how many positions are framed at the reveal (index 0..15). */
  boltFrameCount: number[];
  /** Bolt free games: how many Golds at the reveal (index 0..15). */
  boltGoldCount: number[];
  /** Free spins with 0, 1, 2… bolts (index 0..15). */
  freeBoltCount: number[];
  redirects: number;
  redirectsWasted: number;
  winBuckets: number[];
  compWin: number[];
  compAwards: number[];
  basePayCount: number[];
  basePayWin: number[];
  bonusPayCount: number[];
  bonusPayWin: number[];
  fullPayCount: number[];
  fullPayWin: number[];
}

export function emptyStats(cfg: GameConfig): Stats {
  const z = (n: number) => new Array<number>(n).fill(0);
  const nE = ENTRIES.length;
  const nJ = cfg.jackpots.length;
  return {
    rounds: 0, wagered: 0, won: 0, sumSq: 0, hits: 0, maxWin: 0,
    baseLines: 0, cometPays: 0, freeLines: 0, framePaid: z(4), frameCredits: z(4), wheelCredits: 0,
    jackpotPaid: z(nJ), jackpotHits: z(nJ), jackpotWheelHits: z(nJ), jackpotWheelPaid: z(nJ),
    wheelSpins: 0, wedgeHits: z(cfg.wheel.items.length), wedgePaid: z(cfg.wheel.items.length),
    boltAuto: 0, boltDraw: 0, bothTriggered: 0,
    featPlays: z(nE), featGames: z(nE), featLines: z(nE), featReveal: z(nE), featExtensions: z(nE), featAllGold: z(nE),
    featMaxWin: z(nE), featSumSq: z(nE), featTier: z(nE * 4),
    boltFrameCount: z(CELLS + 1), boltGoldCount: z(CELLS + 1), freeBoltCount: z(CELLS + 1),
    redirects: 0, redirectsWasted: 0,
    winBuckets: z(WIN_BUCKETS.length),
    compWin: z(componentDefs(cfg).length), compAwards: z(componentDefs(cfg).length),
    basePayCount: z(PAYLOAD_BIN_COUNT), basePayWin: z(PAYLOAD_BIN_COUNT),
    bonusPayCount: z(PAYLOAD_BIN_COUNT), bonusPayWin: z(PAYLOAD_BIN_COUNT),
    fullPayCount: z(PAYLOAD_BIN_COUNT), fullPayWin: z(PAYLOAD_BIN_COUNT),
  };
}

export class ReconciliationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReconciliationError';
  }
}

export function record(s: Stats, r: RoundResult): void {
  // Reconcile: categorised sources must add up to the engine's total.
  const b = r.breakdown;
  const sum = breakdownTotal(b);
  if (sum !== r.totalWin) throw new ReconciliationError(`Round ${r.roundId}: breakdown ${sum} ≠ total ${r.totalWin}`);
  let jp = 0;
  for (const w of r.jackpotWins) jp += w.amount;
  if (jp !== b.jackpots.reduce((a, x) => a + x, 0)) throw new ReconciliationError(`Round ${r.roundId}: jackpot wins ≠ jackpot breakdown`);

  s.rounds++;
  s.wagered += r.bet;
  s.won += r.totalWin;
  s.sumSq += r.totalWin * r.totalWin;
  if (r.totalWin > 0) s.hits++;
  if (r.totalWin > s.maxWin) s.maxWin = r.totalWin;
  s.baseLines += b.baseLines;
  s.cometPays += b.cometPays;
  s.freeLines += b.freeLines;
  s.wheelCredits += b.wheelCredits;
  for (let t = 1; t <= 3; t++) s.frameCredits[t] += b.frameCredits[t];
  for (let i = 0; i < b.jackpots.length; i++) s.jackpotPaid[i] += b.jackpots[i];
  for (const w of r.jackpotWins) {
    s.jackpotHits[w.jackpot]++;
    if (w.from === 'wheel') { s.jackpotWheelHits[w.jackpot]++; s.jackpotWheelPaid[w.jackpot] += w.amount; }
  }

  let wheelTriggered = false;
  let wheelWin = 0;
  let wheelJackpot = 0;
  let boltWin = 0;
  let boltTriggered = false;
  const featWin = [0, 0, 0, 0];
  const featTriggered = [false, false, false, false];
  const tierPaid = [0, 0, 0, 0];
  let entry = -1;
  for (const e of r.events) {
    switch (e.type) {
      case 'spin':
        if (e.mode === 'base') {
          if (e.wheelTrigger) { s.wheelSpins++; wheelTriggered = true; }
          if (e.boltTrigger === 'auto') s.boltAuto++;
          if (e.boltTrigger === 'draw') s.boltDraw++;
          if (e.boltTrigger) boltTriggered = true;
          if (e.wheelTrigger && e.boltTrigger) s.bothTriggered++;
        } else {
          s.featGames[entry]++;
          s.featLines[entry] += e.lineTotal;
          featWin[entry] += e.lineTotal;
          if (e.gamesAdded > 0) s.featExtensions[entry]++;
          s.freeBoltCount[e.boltCount]++;
          for (const a of e.builds) if (a.redirected) { s.redirects++; if (a.target < 0) s.redirectsWasted++; }
        }
        break;
      case 'wheel':
        s.wedgeHits[e.wedgeIndex]++;
        s.wedgePaid[e.wedgeIndex] += e.amount;
        wheelWin += e.amount;
        if (e.wedge.kind !== 'feature') wheelJackpot += e.amount;
        break;
      case 'featureStart':
        entry = entryIndex(e.entry);
        s.featPlays[entry]++;
        featTriggered[entry] = true;
        break;
      case 'reveal': {
        s.featReveal[entry] += e.total;
        featWin[entry] += e.total;
        if (e.allGold) s.featAllGold[entry]++;
        let framed = 0, golds = 0;
        for (const p of e.prizes) {
          s.featTier[entry * 4 + p.tier]++;
          s.framePaid[p.tier] += p.amount;
          tierPaid[p.tier] += p.amount;
          framed++;
          if (p.tier === GOLD) golds++;
        }
        if (e.entry === 'Bolt') { s.boltFrameCount[framed]++; s.boltGoldCount[golds]++; }
        break;
      }
      case 'featureEnd':
        if (e.entry !== 'Bolt') wheelWin += e.total;
        else boltWin += e.total;
        s.featMaxWin[entry] = Math.max(s.featMaxWin[entry], e.total);
        s.featSumSq[entry] += e.total * e.total;
        entry = -1;
        break;
    }
  }

  // Game Component Summary (componentDefs order) and payloading.
  const base = b.baseLines + b.cometPays;
  const bonusTriggered = wheelTriggered || boltTriggered;
  const bonusWin = r.totalWin - base;
  const comp: [number, boolean][] = [
    [base, base > 0],
    [bonusWin, bonusTriggered],
    [r.totalWin, r.totalWin > 0],
    [boltWin, boltTriggered],
    [wheelWin, wheelTriggered],
    [wheelJackpot, wheelJackpot > 0],
    [featWin[1], featTriggered[1]],
    [featWin[2], featTriggered[2]],
    [featWin[3], featTriggered[3]],
    [b.freeLines, b.freeLines > 0],
    [tierPaid[1], tierPaid[1] > 0],
    [tierPaid[2], tierPaid[2] > 0],
    [tierPaid[3], tierPaid[3] > 0],
    ...b.jackpots.map((j): [number, boolean] => [j, j > 0]),
  ];
  comp.forEach(([win, award], i) => { s.compWin[i] += win; if (award) s.compAwards[i]++; });
  let bin = binOf(base, r.bet);
  s.basePayCount[bin]++; s.basePayWin[bin] += base;
  bin = binOf(r.totalWin, r.bet);
  s.fullPayCount[bin]++; s.fullPayWin[bin] += r.totalWin;
  if (bonusTriggered) { bin = binOf(bonusWin, r.bet); s.bonusPayCount[bin]++; s.bonusPayWin[bin] += bonusWin; }

  const x = r.totalWin / r.bet;
  let k = 0;
  if (r.totalWin > 0) { k = 1; while (x >= WIN_BUCKETS[k]) k++; }
  s.winBuckets[k]++;
}

export function merge(a: Stats, b: Stats): Stats {
  const out = structuredClone(a) as unknown as Record<string, number | number[]>;
  for (const [k, v] of Object.entries(b)) {
    if (k === 'maxWin') out[k] = Math.max(out[k] as number, v as number);
    else if (k === 'featMaxWin') out[k] = (out[k] as number[]).map((x, i) => Math.max(x, (v as number[])[i]));
    else if (Array.isArray(v)) out[k] = (out[k] as number[]).map((x, i) => x + v[i]);
    else out[k] = (out[k] as number) + (v as number);
  }
  return out as unknown as Stats;
}
