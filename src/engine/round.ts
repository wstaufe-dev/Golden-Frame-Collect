/**
 * The round transaction: one paid spin and every feature it leads to.
 *
 * playRound() takes the wager, plays the base spin, the Golden Wheel and any
 * free games to completion, and returns the ordered events and the total win.
 * settleRound() later credits that win. Both the playable game and the
 * simulator go through these two calls only.
 */
import { BRONZE, EMPTY, GOLD, SILVER, type FeatureEntry, type GameConfig, type Prize, type Tier } from './config.ts';
import { cellsWith, evaluateLines, windowFor } from './evaluate.ts';
import type {
  BoltTrigger, BuildAction, FeatureStartEvent, GameEvent, JackpotWin, Mode, RevealedPrize, RoundResult, SpinEvent, WinBreakdown,
} from './events.ts';
import { randInt, type RandomSource } from './rng.ts';
import { jackpotValue, type EngineState } from './state.ts';

export class SettlementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SettlementError';
  }
}

/**
 * Optional preconditions for test and debug tools. The simulator never uses
 * them. Apart from what they fix, the round plays by the normal rules.
 */
export interface RoundOptions {
  /** Base-game reel stops to use instead of drawing them. */
  forceBaseStops?: number[];
  /** Treat a 1..(auto − 1) bolt trigger draw as a Yes. */
  forceBoltDraw?: boolean;
  /** Wheel wedge (index into cfg.wheel) to use instead of drawing it. */
  forceWheelWedge?: number;
  /** Free-game stops chooser: return stops to use for this free game, or undefined to draw them. */
  forceFreeStops?: (freeGame: number, frames: readonly Tier[]) => number[] | undefined;
  /** Prize (index into the Gold prize table) for the first Gold frame revealed. */
  forceGoldPrize?: number;
}

interface Ctx {
  cfg: GameConfig;
  state: EngineState;
  src: RandomSource;
  opts: RoundOptions;
  events: GameEvent[];
  breakdown: WinBreakdown;
  jackpotWins: JackpotWin[];
}

export function playRound(cfg: GameConfig, state: EngineState, src: RandomSource, opts: RoundOptions = {}): RoundResult {
  if (state.pendingRound !== null) throw new SettlementError(`Round ${state.pendingRound} has not been settled`);
  if (state.credits < cfg.bet) throw new SettlementError(`Insufficient credits: ${state.credits} < bet ${cfg.bet}`);

  const roundId = state.roundsStarted++;
  state.pendingRound = roundId;
  state.credits -= cfg.bet;
  cfg.jackpots.forEach((j, i) => { if (j.progressive) state.meters[i] += j.incrementCenti; });
  const metersAtStart = state.meters.slice();

  const ctx: Ctx = {
    cfg, state, src, opts, events: [], jackpotWins: [],
    breakdown: { baseLines: 0, cometPays: 0, freeLines: 0, frameCredits: [0, 0, 0, 0], wheelCredits: 0, jackpots: cfg.jackpots.map(() => 0) },
  };

  const base = baseSpin(ctx);
  // Order of play: the wheel (and any feature it awards) first, then the Bolt free games.
  if (base.wheelTrigger) wheel(ctx, base);
  if (base.boltTrigger) feature(ctx, 'Bolt', base);

  let totalWin = 0;
  for (const e of ctx.events) {
    if (e.type === 'spin') totalWin += e.lineTotal + e.cometPay;
    else if (e.type === 'wheel') totalWin += e.amount;
    else if (e.type === 'reveal') totalWin += e.total;
  }
  ctx.events.push({ type: 'roundEnd', totalWin });

  return {
    roundId, bet: cfg.bet, metersAtStart, events: ctx.events, breakdown: ctx.breakdown, totalWin,
    metersAfter: state.meters.slice(), jackpotWins: ctx.jackpotWins,
  };
}

/** Credits a played round's win. Rejects results that are stale or already settled. */
export function settleRound(state: EngineState, result: RoundResult): void {
  if (state.pendingRound !== result.roundId)
    throw new SettlementError(`Round ${result.roundId} is not awaiting settlement (pending: ${state.pendingRound})`);
  state.credits += result.totalWin;
  state.pendingRound = null;
}

function drawStops(ctx: Ctx, strips: number[][], forced?: number[]): number[] {
  if (forced) {
    if (forced.length !== ctx.cfg.reels || forced.some((s, r) => !Number.isInteger(s) || s < 0 || s >= strips[r].length))
      throw new RangeError(`Forced stops ${JSON.stringify(forced)} are out of range`);
    return forced.slice();
  }
  return strips.map((s) => randInt(ctx.src, s.length));
}

function spinEvent(ctx: Ctx, mode: Mode, freeGame: number, stops: number[]): SpinEvent {
  const { cfg } = ctx;
  const grid = windowFor(cfg, mode === 'base' ? cfg.baseReels : cfg.fgReels, stops);
  const lineWins = evaluateLines(cfg, grid);
  let lineTotal = 0;
  for (const w of lineWins) lineTotal += w.pay;
  const boltCells = cellsWith(grid, cfg.bolt);
  return {
    type: 'spin', mode, freeGame, stops, grid, lineWins, lineTotal,
    cometCount: 0, cometPay: 0, cometCells: [], wheelTrigger: false,
    boltCount: boltCells.length, boltCells, boltTrigger: null,
    builds: [], gamesAdded: 0, gamesLeft: 0, frames: [],
  };
}

function baseSpin(ctx: Ctx): SpinEvent {
  const { cfg, src, opts } = ctx;
  const e = spinEvent(ctx, 'base', 0, drawStops(ctx, cfg.baseReels, opts.forceBaseStops));
  e.cometCells = cellsWith(e.grid, cfg.comet);
  e.cometCount = e.cometCells.length;
  e.cometPay = cfg.cometPay[e.cometCount];
  e.wheelTrigger = e.cometCount >= cfg.wheelTriggerComets;

  // Bolt trigger: automatic at 6+, otherwise a draw for 1..5, but no draw on a spin that spins the wheel.
  let trigger: BoltTrigger | null = null;
  const n = e.boltCount;
  if (n >= cfg.boltAutoTrigger) trigger = 'auto';
  else if (n > 0 && !e.wheelTrigger) {
    const yes = randInt(src, cfg.boltTriggerTotal[n]) < cfg.boltTriggerYes[n];
    if (yes || opts.forceBoltDraw) trigger = 'draw';
  }
  e.boltTrigger = trigger;

  ctx.breakdown.baseLines += e.lineTotal;
  ctx.breakdown.cometPays += e.cometPay;
  ctx.events.push(e);
  return e;
}

function wheel(ctx: Ctx, base: SpinEvent): void {
  const { cfg, opts } = ctx;
  let wedgeIndex: number;
  if (opts.forceWheelWedge !== undefined) {
    if (!cfg.wheel.items[opts.forceWheelWedge]) throw new RangeError(`Forced wheel wedge ${opts.forceWheelWedge} does not exist`);
    wedgeIndex = opts.forceWheelWedge;
  } else {
    wedgeIndex = cfg.wheel.pickIndex(ctx.src);
  }
  const wedge = cfg.wheel.items[wedgeIndex];
  let amount = 0;
  if (wedge.kind === 'credits') { amount = wedge.credits; ctx.breakdown.wheelCredits += amount; }
  else if (wedge.kind === 'jackpot') amount = awardJackpot(ctx, wedge.jackpot, wedge.multiplier, 'wheel');
  ctx.events.push({ type: 'wheel', wedgeIndex, wedge, amount, meters: ctx.state.meters.slice() });
  if (wedge.kind === 'feature') feature(ctx, wedge.feature, base);
}

// ---------- Frames ----------

/** Frame grid for one feature, with the build rules. */
class Frames {
  readonly t: Tier[];
  constructor(cells: number, readonly goldRush: boolean, private readonly src: RandomSource) {
    this.t = new Array<Tier>(cells).fill(EMPTY);
  }

  /** Places a frame directly (setup). */
  set(cell: number, tier: Tier): BuildAction {
    const from = this.t[cell];
    this.t[cell] = tier;
    return { source: cell, target: cell, from, to: tier, redirected: false };
  }

  /** A build action on `cell`: advance it, or redirect if it is already Gold. */
  build(cell: number): BuildAction {
    const from = this.t[cell];
    if (from === GOLD) return this.redirect(cell);
    const to = (this.goldRush ? GOLD : from + 1) as Tier;
    this.t[cell] = to;
    return { source: cell, target: cell, from, to, redirected: false };
  }

  /**
   * A build action on a Gold position goes elsewhere. Standard: a random Silver
   * becomes Gold, else a random Bronze becomes Silver, else a random empty
   * position becomes Bronze. Gold Rush: a random empty position becomes Gold.
   */
  redirect(source: number): BuildAction {
    const order: [Tier, Tier][] = this.goldRush ? [[EMPTY, GOLD]] : [[SILVER, GOLD], [BRONZE, SILVER], [EMPTY, BRONZE]];
    for (const [from, to] of order) {
      const candidates: number[] = [];
      for (let c = 0; c < this.t.length; c++) if (this.t[c] === from) candidates.push(c);
      if (candidates.length === 0) continue;
      const target = candidates[randInt(this.src, candidates.length)];
      this.t[target] = to;
      return { source, target, from, to, redirected: true };
    }
    return { source, target: -1, from: GOLD, to: GOLD, redirected: true };
  }

  allGold(): boolean {
    return this.t.every((x) => x === GOLD);
  }
}

function feature(ctx: Ctx, entry: FeatureEntry, base: SpinEvent): void {
  const { cfg, src, opts } = ctx;
  const cells = cfg.reels * cfg.rows;
  const goldRush = entry === 'Gold Rush';
  const frames = new Frames(cells, goldRush, src);
  const setup: BuildAction[] = [];
  let block: FeatureStartEvent['block'] = null;

  switch (entry) {
    case 'Bolt':
      for (const c of base.boltCells) setup.push(frames.set(c, BRONZE));
      break;
    case 'Comet Trail':
      // Each Comet travels right along its row, rightmost Comet first, building every position it touches.
      for (const c of [...base.cometCells].sort((a, b) => b - a)) {
        const row = c % cfg.rows;
        for (let reel = Math.floor(c / cfg.rows); reel < cfg.reels; reel++) setup.push(frames.build(reel * cfg.rows + row));
      }
      break;
    case 'Thunderstrike': {
      const size = cfg.thunderstrikeSizes.pick(src);
      const rowPlaces = cfg.rows - size.rows + 1;
      const p = randInt(src, rowPlaces * (cfg.reels - size.reels + 1));
      block = { ...size, reel: Math.floor(p / rowPlaces), row: p % rowPlaces };
      for (let r = block.reel; r < block.reel + size.reels; r++)
        for (let row = block.row; row < block.row + size.rows; row++) setup.push(frames.set(r * cfg.rows + row, BRONZE));
      break;
    }
    case 'Gold Rush':
      for (const c of base.cometCells) setup.push(frames.set(c, GOLD));
      break;
  }

  let awarded = cfg.fgGames;
  let remaining = awarded;
  ctx.events.push({ type: 'featureStart', entry, games: awarded, setup, block, goldRush, frames: frames.t.slice() });

  let played = 0;
  let lineTotal = 0;
  while (remaining > 0 && !frames.allGold()) {
    remaining--;
    played++;
    const e = spinEvent(ctx, 'free', played, drawStops(ctx, cfg.fgReels, opts.forceFreeStops?.(played, frames.t)));
    // Bolts on non-Gold positions build first (reel 1 → 5, top → bottom); then bolts on positions
    // that were Gold at the start of the spin are redirected, in the same order.
    const goldAtStart = e.boltCells.filter((c) => frames.t[c] === GOLD);
    for (const c of e.boltCells) if (!goldAtStart.includes(c)) e.builds.push(frames.build(c));
    for (const c of goldAtStart) e.builds.push(frames.redirect(c));
    if (e.boltCount >= cfg.fgExtensionBolts) {
      e.gamesAdded = Math.max(0, Math.min(cfg.fgExtensionGames, cfg.fgGameCap - awarded));
      awarded += e.gamesAdded;
      remaining += e.gamesAdded;
    }
    e.gamesLeft = remaining;
    e.frames = frames.t.slice();
    lineTotal += e.lineTotal;
    ctx.breakdown.freeLines += e.lineTotal;
    ctx.events.push(e);
  }

  // Reveal: Bronze, then Silver, then Gold; cell order within a tier.
  const prizes: RevealedPrize[] = [];
  let forcedGold = opts.forceGoldPrize;
  for (const tier of [BRONZE, SILVER, GOLD] as const) {
    for (let c = 0; c < cells; c++) {
      if (frames.t[c] !== tier) continue;
      const table = cfg.prizes[tier];
      let prize: Prize;
      if (tier === GOLD && forcedGold !== undefined) { prize = table.items[forcedGold]; forcedGold = undefined; }
      else prize = table.pick(src);
      let amount: number;
      if (prize.kind === 'credits') { amount = prize.credits; ctx.breakdown.frameCredits[tier] += amount; }
      else amount = awardJackpot(ctx, prize.jackpot, prize.multiplier, 'frame');
      prizes.push({ cell: c, tier, prize, amount });
    }
  }
  const revealTotal = prizes.reduce((a, p) => a + p.amount, 0);
  ctx.events.push({ type: 'reveal', entry, prizes, total: revealTotal, allGold: frames.allGold(), meters: ctx.state.meters.slice() });
  ctx.events.push({ type: 'featureEnd', entry, gamesPlayed: played, lineTotal, revealTotal, total: lineTotal + revealTotal });
}

/** Pays a jackpot `multiplier` times at its current value and resets a progressive meter. */
function awardJackpot(ctx: Ctx, jackpot: number, multiplier: number, from: JackpotWin['from']): number {
  const j = ctx.cfg.jackpots[jackpot];
  const amount = jackpotValue(ctx.state, jackpot) * multiplier;
  if (j.progressive) ctx.state.meters[jackpot] = j.resetCenti;
  ctx.breakdown.jackpots[jackpot] += amount;
  ctx.jackpotWins.push({ jackpot, multiplier, amount, from });
  return amount;
}
