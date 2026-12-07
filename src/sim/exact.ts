/**
 * Exact base-game figures, computed analytically from the strips.
 * These are an independent check on the simulator.
 *
 * - Line return: a uniform stop makes every row's symbol on a reel follow
 *   that strip's symbol frequencies, so each line has the same expected pay.
 *   Enumerating every symbol combination with the engine's own
 *   evaluateSequence gives the exact value per line, times the number of lines.
 * - Comet and bolt counts: each reel's joint (Comets, bolts) distribution
 *   comes from enumerating its stops, and the reels are independent, so the
 *   distributions are convolved. The joint form is needed because a spin
 *   that spins the wheel makes no bolt trigger draw.
 */
import { evaluateSequence, type GameConfig } from '../engine/index.ts';

export interface ExactBase {
  lineReturn: number;
  cometReturn: number;
  cometDist: number[];
  pWheel: number;
  boltDist: number[];
  pBoltAuto: number;
  pBoltDraw: number;
  pBolt: number;
  /** Chance a base spin both spins the wheel and starts Bolt free games. */
  pBoth: number;
}

function symbolFrequencies(strip: number[], nSymbols: number): number[] {
  const f = new Array<number>(nSymbols).fill(0);
  for (const s of strip) f[s] += 1 / strip.length;
  return f;
}

/** Expected pay of one line (credits). */
export function exactLinePay(cfg: GameConfig, strips: number[][]): number {
  const freqs = strips.map((s) => symbolFrequencies(s, cfg.symbols.length));
  const present = freqs.map((f) => f.map((p, s) => [s, p] as const).filter(([, p]) => p > 0));
  const seq = new Array<number>(cfg.reels);
  let ev = 0;
  const walk = (reel: number, prob: number) => {
    if (reel === cfg.reels) {
      ev += prob * evaluateSequence(cfg, seq)[2];
      return;
    }
    for (const [s, p] of present[reel]) {
      seq[reel] = s;
      walk(reel + 1, prob * p);
    }
  };
  walk(0, 1);
  return ev;
}

/** Distribution of how many `symbol`s are visible on one reel. */
export function windowCountDist(strip: number[], symbol: number, rows: number): number[] {
  const d = new Array<number>(rows + 1).fill(0);
  for (let stop = 0; stop < strip.length; stop++) {
    let n = 0;
    for (let r = 0; r < rows; r++) if (strip[(stop + r) % strip.length] === symbol) n++;
    d[n] += 1 / strip.length;
  }
  return d;
}

export function convolve(a: number[], b: number[]): number[] {
  const out = new Array<number>(a.length + b.length - 1).fill(0);
  a.forEach((x, i) => b.forEach((y, j) => (out[i + j] += x * y)));
  return out;
}

export function screenCountDist(cfg: GameConfig, strips: number[][], symbol: number): number[] {
  return strips.map((s) => windowCountDist(s, symbol, cfg.rows)).reduce(convolve, [1]);
}

/** joint[c][b]: chance of c Comets and b bolts on screen. */
export function jointCometBolt(cfg: GameConfig, strips: number[][]): number[][] {
  const size = cfg.reels * cfg.rows + 1;
  let joint = [[1]];
  for (const strip of strips) {
    const reel = Array.from({ length: cfg.rows + 1 }, () => new Array<number>(cfg.rows + 1).fill(0));
    for (let stop = 0; stop < strip.length; stop++) {
      let c = 0, b = 0;
      for (let r = 0; r < cfg.rows; r++) {
        const s = strip[(stop + r) % strip.length];
        if (s === cfg.comet) c++;
        if (s === cfg.bolt) b++;
      }
      reel[c][b] += 1 / strip.length;
    }
    const next = Array.from({ length: size }, () => new Array<number>(size).fill(0));
    joint.forEach((row, c1) => row.forEach((p1, b1) => {
      if (!p1) return;
      reel.forEach((r2, c2) => r2.forEach((p2, b2) => { if (p2) next[c1 + c2][b1 + b2] += p1 * p2; }));
    }));
    joint = next;
  }
  return joint;
}

export function exactBase(cfg: GameConfig): ExactBase {
  const strips = cfg.baseReels;
  const lineReturn = (exactLinePay(cfg, strips) * cfg.lines.length) / cfg.bet;
  const joint = jointCometBolt(cfg, strips);
  const cometDist = joint.map((row) => row.reduce((a, p) => a + p, 0));
  const boltDist = joint[0].map((_, b) => joint.reduce((a, row) => a + row[b], 0));
  const cometReturn = cometDist.reduce((a, p, n) => a + p * (cfg.cometPay[n] ?? 0), 0) / cfg.bet;
  const pWheel = cometDist.reduce((a, p, n) => a + (n >= cfg.wheelTriggerComets ? p : 0), 0);

  let pBoltAuto = 0, pBoltDraw = 0, pBoth = 0;
  joint.forEach((row, c) => row.forEach((p, b) => {
    const wheel = c >= cfg.wheelTriggerComets;
    if (b >= cfg.boltAutoTrigger) { pBoltAuto += p; if (wheel) pBoth += p; }
    else if (b > 0 && !wheel) pBoltDraw += (p * cfg.boltTriggerYes[b]) / cfg.boltTriggerTotal[b];
  }));

  return {
    lineReturn, cometReturn, cometDist, pWheel, boltDist, pBoltAuto, pBoltDraw, pBolt: pBoltAuto + pBoltDraw, pBoth,
  };
}
