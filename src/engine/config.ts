/**
 * Shared configuration loader.
 *
 * RawConfig is the JSON exported from the math workbook. loadConfig()
 * validates it and turns it into the typed, normalised GameConfig that both
 * the playable game and the simulator use. No other code reads RawConfig.
 *
 * Every table is read until its first blank row, so tables grow or shrink by
 * adding or deleting rows; nothing here assumes a table length.
 *
 * Units: awards are whole credits. Progressive meters are kept in
 * centicredits (1/100 cr) so that per-bet increments stay integers.
 */
import { WeightedTable } from './rng.ts';

export type JackpotType = 'Static' | 'Progressive';

export interface RawConfig {
  source: { file: string; sha256: string };
  symbols: string[];
  pays: { symbol: string; pays: number[] }[];
  lines: number[][];
  baseReels: string[][];
  fgReels: string[][];
  /** Chance that 1..(auto − 1) Lightning Bolts start free games. */
  boltTrigger: { count: number; yes: number; no: number }[];
  /** Frame prize tables "Prize Bronze", "Prize Silver", "Prize Gold": a credit value or a jackpot ("Mini", "Mini x2"…). */
  prizeTables: { name: string; rows: { entry: string | number; weight: number }[] }[];
  /** Golden Wheel wedges: a credit value, a jackpot ("Minor x3") or a feature ("Comet Trail"…). */
  wheel: { entry: string | number; weight: number }[];
  /** Thunderstrike block sizes, "rows x reels" (e.g. "2x2", "3x5"). */
  thunderstrikeSizes: { size: string; weight: number }[];
  jackpots: { name: string; reset: number; incrementPct: number; type: JackpotType }[];
  settings: Record<string, number>;
}

/** Frame tiers. 0 is an empty position. */
export const EMPTY = 0;
export const BRONZE = 1;
export const SILVER = 2;
export const GOLD = 3;
export type Tier = 0 | 1 | 2 | 3;
export const TIER_NAMES = ['Empty', 'Bronze', 'Silver', 'Gold'] as const;

/** Features the wheel can award. Bolt free games come from the base game trigger. */
export const FEATURES = ['Comet Trail', 'Thunderstrike', 'Gold Rush'] as const;
export type WheelFeature = (typeof FEATURES)[number];
export type FeatureEntry = 'Bolt' | WheelFeature;

export type Prize =
  | { kind: 'credits'; credits: number }
  /** A jackpot paid `multiplier` times (Mini x2 pays two Minis). */
  | { kind: 'jackpot'; jackpot: number; multiplier: number };

export type WheelWedge = Prize | { kind: 'feature'; feature: WheelFeature };

export interface BlockSize {
  rows: number;
  reels: number;
}

export interface Jackpot {
  name: string;
  progressive: boolean;
  resetCenti: number;
  /** Centicredits added to the meter on each paid spin (0 for static). */
  incrementCenti: number;
}

export interface GameConfig {
  sourceFile: string;
  sourceSha256: string;
  reels: number;
  rows: number;
  /** Symbol names; the engine works with indices into this array. */
  symbols: string[];
  symbolId: Readonly<Record<string, number>>;
  wild: number;
  /** SC1, the Comet. */
  comet: number;
  /** MB, the Lightning Bolt. */
  bolt: number;
  /** linePay[symbol][count] in credits, count 0..reels. */
  linePay: number[][];
  /** cometPay[count] in credits, count 0..reels. */
  cometPay: number[];
  /** lines[line][reel] = row index (0 = top). */
  lines: number[][];
  baseReels: number[][];
  fgReels: number[][];
  /** boltTriggerYes[n] / boltTriggerTotal[n] = chance n bolts (1..auto − 1) start free games. */
  boltTriggerYes: number[];
  boltTriggerTotal: number[];
  /** Prize tables by tier: prizes[BRONZE], prizes[SILVER], prizes[GOLD] (index 0 unused). */
  prizes: WeightedTable<Prize>[];
  wheel: WeightedTable<WheelWedge>;
  thunderstrikeSizes: WeightedTable<BlockSize>;
  jackpots: Jackpot[];
  grandJackpot: number;
  bet: number;
  /** Value of one credit in cents (1 = a 1¢ game). Presentation only; the engine works in credits. */
  denomCents: number;
  wheelTriggerComets: number;
  boltAutoTrigger: number;
  fgGames: number;
  fgExtensionBolts: number;
  fgExtensionGames: number;
  fgGameCap: number;
  /** Presentation only: prizes of at least this many credits get the coin flip. */
  coinFlipThreshold: number;
}

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid game config:\n  - ${problems.join('\n  - ')}`);
    this.name = 'ConfigError';
  }
}

const ROWS = 3;
const WILD = 'WW';
const COMET = 'SC1';
const BOLT = 'MB';
const GRAND = 'Grand';
const TIERS = ['Bronze', 'Silver', 'Gold'] as const;
const MAX_WEIGHT_TOTAL = 2 ** 31;

const REQUIRED_SETTINGS = [
  'Bet', 'Denomination Cents', 'Wheel Trigger Comets', 'Bolt Auto Trigger', 'FG Games',
  'FG Extension Bolts', 'FG Extension Games', 'FG Game Cap', 'Coin Flip Threshold',
] as const;

/** "Mini", "Mini x2" or "Mini ×2" → [name, multiplier]; null if it isn't that shape. */
export function parseJackpotEntry(entry: string): [string, number] | null {
  const m = /^(.*?)(?:\s*[x×]\s*(\d+))?$/i.exec(entry.trim());
  if (!m || !m[1]) return null;
  return [m[1].trim(), m[2] === undefined ? 1 : Number(m[2])];
}

export function loadConfig(raw: RawConfig): GameConfig {
  const problems: string[] = [];
  const fail = (msg: string) => problems.push(msg);
  const isNonNegInt = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0;
  const isPosInt = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v > 0;

  // Symbols
  const symbols = raw.symbols;
  const symbolId: Record<string, number> = {};
  symbols.forEach((s, i) => {
    if (s in symbolId) fail(`Symbols: duplicate symbol ${s}`);
    symbolId[s] = i;
  });
  for (const s of [WILD, COMET, BOLT]) if (!(s in symbolId)) fail(`Symbols: required symbol ${s} missing`);

  // Settings
  const settings = raw.settings;
  for (const k of REQUIRED_SETTINGS) if (!isPosInt(settings[k])) fail(`Setting "${k}" must be a positive integer (got ${settings[k]})`);
  const reels = raw.baseReels.length;
  if (reels !== 5) fail(`Base reels: expected 5 reels, found ${reels}`);
  const cells = reels * ROWS;

  // Pays (the SC1 row holds the Comet awards for 3/4/5 Comets)
  const linePay = symbols.map(() => new Array<number>(reels + 1).fill(0));
  const cometPay = new Array<number>(reels + 1).fill(0);
  const paid = new Set<string>();
  for (const { symbol, pays } of raw.pays) {
    if (!(symbol in symbolId)) { fail(`Pays: unknown symbol ${symbol}`); continue; }
    if (paid.has(symbol)) fail(`Pays: duplicate row for ${symbol}`);
    paid.add(symbol);
    if (pays.length !== 3 || !pays.every(isNonNegInt)) { fail(`Pays: ${symbol} needs three non-negative integer pays (3/4/5 OAK)`); continue; }
    const target = symbol === COMET ? cometPay : linePay[symbolId[symbol]];
    pays.forEach((p, i) => (target[3 + i] = p));
  }
  for (const s of symbols) if (!paid.has(s)) fail(`Pays: no row for symbol ${s}`);
  for (const s of [WILD, BOLT]) if (s in symbolId && linePay[symbolId[s]].some((p) => p > 0))
    fail(`Pays: ${s} has line pays, but it is not a line-paying symbol`);

  // Lines (as many as the table holds)
  const lines = raw.lines;
  if (lines.length === 0) fail('Lines: table is empty');
  const seen = new Set<string>();
  lines.forEach((l, i) => {
    if (l.length !== reels || !l.every((r) => Number.isInteger(r) && r >= 0 && r < ROWS))
      fail(`Lines: line ${i + 1} must have ${reels} row indices in 0..${ROWS - 1} (got ${JSON.stringify(l)})`);
    const key = l.join(',');
    if (seen.has(key)) fail(`Lines: line ${i + 1} duplicates an earlier line (${key})`);
    seen.add(key);
  });

  // Reel strips
  const strip = (name: string, s: string[]) => {
    if (s.length < ROWS) fail(`${name}: only ${s.length} stops`);
    return s.map((sym, i) => {
      if (!(sym in symbolId)) fail(`${name} stop ${i + 1}: unknown symbol ${sym}`);
      return symbolId[sym] ?? -1;
    });
  };
  /** A Comet may show at most once per reel: no two within ROWS stops of each other (wrapping). */
  const cometSpacing = (name: string, s: string[]) => {
    const at = s.flatMap((sym, i) => (sym === COMET ? [i] : []));
    for (let k = 0; k < at.length; k++) {
      const next = k + 1 < at.length ? at[k + 1] : at[0] + s.length;
      if (at.length > 1 && next - at[k] < ROWS) { fail(`${name}: Comets at stops ${at[k] + 1} and ${(next % s.length) + 1} can show together`); return; }
    }
  };
  const baseReels = raw.baseReels.map((s, i) => { cometSpacing(`Base Reel${i + 1}`, s); return strip(`Base Reel${i + 1}`, s); });
  if (raw.fgReels.length !== reels) fail(`FG reels: expected ${reels} reels, found ${raw.fgReels.length}`);
  const fgReels = raw.fgReels.map((s, i) => {
    if (s.includes(COMET)) fail(`FG Reel${i + 1}: Comets (${COMET}) cannot appear in the free games`);
    return strip(`FG Reel${i + 1}`, s);
  });

  // Jackpots
  const bet = settings['Bet'];
  const jackpotIndex: Record<string, number> = {};
  const jackpots: Jackpot[] = raw.jackpots.map((j, i) => {
    if (j.name in jackpotIndex) fail(`Jackpot: duplicate ${j.name}`);
    jackpotIndex[j.name] = i;
    if (!isPosInt(j.reset)) fail(`Jackpot ${j.name}: reset must be a positive integer`);
    if (j.type !== 'Static' && j.type !== 'Progressive') fail(`Jackpot ${j.name}: type must be Static or Progressive (got ${j.type})`);
    const progressive = j.type === 'Progressive';
    // Increment in centicredits per paid spin = bet × 100 × pct / 100 = bet × pct.
    const incExact = bet * j.incrementPct;
    const incrementCenti = Math.round(incExact);
    if (!(j.incrementPct >= 0)) fail(`Jackpot ${j.name}: increment % must be ≥ 0`);
    else if (Math.abs(incExact - incrementCenti) > 1e-9) fail(`Jackpot ${j.name}: ${j.incrementPct}% of ${bet} cr is not a whole centicredit`);
    if (!progressive && j.incrementPct !== 0) fail(`Jackpot ${j.name}: static jackpots cannot have an increment`);
    return { name: j.name, progressive, resetCenti: j.reset * 100, incrementCenti: progressive ? incrementCenti : 0 };
  });
  if (!(GRAND in jackpotIndex)) fail(`Jackpot: ${GRAND} missing`);

  /** A credit value or a jackpot entry; null after reporting a problem. */
  const prizeOf = (entry: string | number, label: string): Prize | null => {
    if (typeof entry === 'number') {
      if (!isPosInt(entry)) { fail(`${label}: credit value must be a positive integer (got ${entry})`); return null; }
      return { kind: 'credits', credits: entry };
    }
    const parsed = parseJackpotEntry(entry);
    if (!parsed || !(parsed[0] in jackpotIndex)) { fail(`${label}: unknown jackpot ${entry}`); return null; }
    const [name, multiplier] = parsed;
    if (!isPosInt(multiplier)) { fail(`${label}: multiplier must be a positive integer`); return null; }
    return { kind: 'jackpot', jackpot: jackpotIndex[name], multiplier };
  };
  const weightTotal = (label: string, weights: number[]) => {
    if (weights.reduce((a, b) => a + b, 0) >= MAX_WEIGHT_TOTAL) fail(`${label}: weight total must be below 2^31`);
  };

  // Frame prize tables
  const prizeByName: Record<string, { items: Prize[]; weights: number[] }> = {};
  for (const { name, rows } of raw.prizeTables) {
    const label = `Prize ${name}`;
    if (!(TIERS as readonly string[]).includes(name)) { fail(`${label}: unknown tier (expected ${TIERS.join(', ')})`); continue; }
    if (name in prizeByName) fail(`${label}: duplicate table`);
    if (rows.length === 0) fail(`${label}: table is empty`);
    const items: Prize[] = [];
    const weights: number[] = [];
    rows.forEach(({ entry, weight }, i) => {
      if (!isPosInt(weight)) fail(`${label} row ${i + 1}: weight must be a positive integer (got ${weight})`);
      const p = prizeOf(entry, `${label} row ${i + 1}`);
      if (p) { items.push(p); weights.push(weight); }
    });
    weightTotal(label, weights);
    prizeByName[name] = { items, weights };
  }
  for (const t of TIERS) if (!(t in prizeByName)) fail(`Prize ${t}: table missing`);

  // Golden Wheel
  const wheelItems: WheelWedge[] = [];
  const wheelWeights: number[] = [];
  if (raw.wheel.length === 0) fail('Wheel: table is empty');
  raw.wheel.forEach(({ entry, weight }, i) => {
    const label = `Wheel row ${i + 1}`;
    if (!isPosInt(weight)) fail(`${label}: weight must be a positive integer (got ${weight})`);
    let w: WheelWedge | null;
    if (typeof entry === 'string' && (FEATURES as readonly string[]).includes(entry.trim())) w = { kind: 'feature', feature: entry.trim() as WheelFeature };
    else w = prizeOf(entry, label);
    if (w) { wheelItems.push(w); wheelWeights.push(weight); }
  });
  weightTotal('Wheel', wheelWeights);

  // Thunderstrike block sizes
  const sizeItems: BlockSize[] = [];
  const sizeWeights: number[] = [];
  if (raw.thunderstrikeSizes.length === 0) fail('Thunderstrike Size: table is empty');
  raw.thunderstrikeSizes.forEach(({ size, weight }, i) => {
    const label = `Thunderstrike Size row ${i + 1}`;
    if (!isPosInt(weight)) fail(`${label}: weight must be a positive integer (got ${weight})`);
    const m = /^\s*(\d+)\s*[x×]\s*(\d+)\s*$/i.exec(String(size));
    if (!m) { fail(`${label}: size must look like "2x2" (rows x reels), got ${size}`); return; }
    const b = { rows: Number(m[1]), reels: Number(m[2]) };
    if (b.rows < 1 || b.rows > ROWS || b.reels < 1 || b.reels > reels) { fail(`${label}: ${size} does not fit the ${ROWS} x ${reels} grid`); return; }
    sizeItems.push(b);
    sizeWeights.push(weight);
  });
  weightTotal('Thunderstrike Size', sizeWeights);

  // Bolt trigger draw for 1..auto − 1 bolts
  const auto = settings['Bolt Auto Trigger'];
  const boltTriggerYes = new Array<number>(Math.max(auto, 1)).fill(0);
  const boltTriggerTotal = new Array<number>(Math.max(auto, 1)).fill(0);
  for (const { count, yes, no } of raw.boltTrigger) {
    if (!Number.isInteger(count) || count < 1 || count >= auto) { fail(`Bolt Trigger: count ${count} outside 1..${auto - 1}`); continue; }
    if (!isNonNegInt(yes) || !isNonNegInt(no) || yes + no === 0) fail(`Bolt Trigger: count ${count} needs non-negative integer weights with a positive total`);
    if (boltTriggerTotal[count]) fail(`Bolt Trigger: duplicate row for ${count}`);
    boltTriggerYes[count] = yes;
    boltTriggerTotal[count] = yes + no;
  }
  for (let n = 1; n < auto; n++) if (!boltTriggerTotal[n]) fail(`Bolt Trigger: no row for ${n} bolts`);

  if (auto > cells) fail(`Setting "Bolt Auto Trigger" (${auto}) exceeds the ${cells} positions`);
  if (settings['Wheel Trigger Comets'] > reels) fail(`Setting "Wheel Trigger Comets" exceeds the number of reels`);
  if (settings['FG Extension Bolts'] > cells) fail(`Setting "FG Extension Bolts" exceeds the ${cells} positions`);
  if (settings['FG Game Cap'] < settings['FG Games']) fail(`Setting "FG Game Cap" must be at least "FG Games"`);

  if (problems.length) throw new ConfigError(problems);

  const tierTable = (t: string) => new WeightedTable(prizeByName[t].items, prizeByName[t].weights);
  return {
    sourceFile: raw.source.file,
    sourceSha256: raw.source.sha256,
    reels,
    rows: ROWS,
    symbols,
    symbolId,
    wild: symbolId[WILD],
    comet: symbolId[COMET],
    bolt: symbolId[BOLT],
    linePay,
    cometPay,
    lines,
    baseReels,
    fgReels,
    boltTriggerYes,
    boltTriggerTotal,
    prizes: [tierTable('Bronze'), tierTable('Bronze'), tierTable('Silver'), tierTable('Gold')],
    wheel: new WeightedTable(wheelItems, wheelWeights),
    thunderstrikeSizes: new WeightedTable(sizeItems, sizeWeights),
    jackpots,
    grandJackpot: jackpotIndex[GRAND],
    bet,
    denomCents: settings['Denomination Cents'],
    wheelTriggerComets: settings['Wheel Trigger Comets'],
    boltAutoTrigger: auto,
    fgGames: settings['FG Games'],
    fgExtensionBolts: settings['FG Extension Bolts'],
    fgExtensionGames: settings['FG Extension Games'],
    fgGameCap: settings['FG Game Cap'],
    coinFlipThreshold: settings['Coin Flip Threshold'],
  };
}

/** Short text for a prize or wedge, e.g. "400", "Mini x2", "Gold Rush". */
export function prizeLabel(cfg: GameConfig, p: Prize | WheelWedge): string {
  if (p.kind === 'credits') return String(p.credits);
  if (p.kind === 'feature') return p.feature;
  const name = cfg.jackpots[p.jackpot].name;
  return p.multiplier > 1 ? `${name} x${p.multiplier}` : name;
}
