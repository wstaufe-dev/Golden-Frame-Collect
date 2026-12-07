/**
 * Semantic events returned by the engine. The playable game animates them
 * in order; the simulator aggregates them. Neither recalculates their values.
 *
 * Grid positions ("cells") are numbered cell = reel * rows + row, row 0 = top,
 * so cell order is reel 1 → 5, top → bottom.
 */
import type { BlockSize, FeatureEntry, Prize, Tier, WheelWedge } from './config.ts';
import type { LineWin } from './evaluate.ts';

export type Mode = 'base' | 'free';
export type BoltTrigger = 'auto' | 'draw';

/**
 * One build action. `source` is where it came from (a bolt, a Comet's path or
 * a setup position); `target` is the position that changed (−1 if nothing
 * could change). A redirect has target ≠ source.
 */
export interface BuildAction {
  source: number;
  target: number;
  from: Tier;
  to: Tier;
  redirected: boolean;
}

export interface SpinEvent {
  type: 'spin';
  mode: Mode;
  /** 1-based free game number (0 in the base game). */
  freeGame: number;
  stops: number[];
  grid: number[];
  lineWins: LineWin[];
  lineTotal: number;
  /** Comets on screen and their award (base game only). */
  cometCount: number;
  cometPay: number;
  /** Comet positions (base game). */
  cometCells: number[];
  /** True when this base spin spins the Golden Wheel. */
  wheelTrigger: boolean;
  boltCount: number;
  boltCells: number[];
  /** Base game: set when this spin starts Bolt free games. */
  boltTrigger: BoltTrigger | null;
  /** Free games: the build actions of this spin, in resolution order. */
  builds: BuildAction[];
  /** Free games: games added by this spin's extension (0 or more). */
  gamesAdded: number;
  /** Free games: games left after this spin (including any added). */
  gamesLeft: number;
  /** Free games: the frame grid after this spin's builds (tier per cell). */
  frames: Tier[];
}

export interface WheelEvent {
  type: 'wheel';
  /** Index of the winning wedge in GameConfig.wheel. */
  wedgeIndex: number;
  wedge: WheelWedge;
  /** Credits paid by a credit or jackpot wedge (0 for a feature). */
  amount: number;
  /** Meter values (centicredits) after any jackpot award. */
  meters: number[];
}

export interface FeatureStartEvent {
  type: 'featureStart';
  entry: FeatureEntry;
  games: number;
  /** Setup actions in order: Bronze under bolts, Comet Trail builds, a Thunderstrike block, Gold Rush Golds. */
  setup: BuildAction[];
  /** Thunderstrike only: the block drawn and where it landed (top-left reel and row). */
  block: (BlockSize & { reel: number; row: number }) | null;
  /** Gold Rush: only Gold frames exist and builds follow the Gold Rush rule. */
  goldRush: boolean;
  /** The frame grid once the setup is applied. */
  frames: Tier[];
}

export interface RevealedPrize {
  cell: number;
  tier: Tier;
  prize: Prize;
  /** Credits paid: the credit value, or the jackpot amount times its multiplier. */
  amount: number;
}

export interface RevealEvent {
  type: 'reveal';
  entry: FeatureEntry;
  /** Bronze first, then Silver, then Gold; cell order within a tier. */
  prizes: RevealedPrize[];
  total: number;
  /** True when the feature ended early because every position held Gold. */
  allGold: boolean;
  meters: number[];
}

export interface FeatureEndEvent {
  type: 'featureEnd';
  entry: FeatureEntry;
  gamesPlayed: number;
  lineTotal: number;
  revealTotal: number;
  total: number;
}

export interface RoundEndEvent { type: 'roundEnd'; totalWin: number }

export type GameEvent = SpinEvent | WheelEvent | FeatureStartEvent | RevealEvent | FeatureEndEvent | RoundEndEvent;

/** Where each credit of a round's win came from. Sums to RoundResult.totalWin. */
export interface WinBreakdown {
  baseLines: number;
  cometPays: number;
  freeLines: number;
  /** Credit prizes revealed in frames, by tier (index 1..3). */
  frameCredits: number[];
  /** Credit wedges on the wheel (none in the current data, kept for generality). */
  wheelCredits: number;
  /** Jackpot awards by jackpot index (frames and wheel). */
  jackpots: number[];
}

export interface JackpotWin {
  jackpot: number;
  multiplier: number;
  amount: number;
  /** Where it was won. */
  from: 'wheel' | 'frame';
}

export interface RoundResult {
  roundId: number;
  bet: number;
  /** Meter values (centicredits) once this round's contributions are added, before any award. */
  metersAtStart: number[];
  events: GameEvent[];
  breakdown: WinBreakdown;
  totalWin: number;
  /** Meter values (centicredits) after this round's contributions and resets. */
  metersAfter: number[];
  /** Jackpot wins in this round, in award order. */
  jackpotWins: JackpotWin[];
}

export function breakdownTotal(b: WinBreakdown): number {
  let t = b.baseLines + b.cometPays + b.freeLines + b.wheelCredits;
  for (const c of b.frameCredits) t += c;
  for (const j of b.jackpots) t += j;
  return t;
}
