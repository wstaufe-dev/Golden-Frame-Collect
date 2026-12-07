/**
 * Simulator vs exact analysis: the engine's base-game behaviour must match
 * the figures computed independently from the strips.
 */
import { describe, expect, it } from 'vitest';
import { createState, playRound, MersenneTwister, settleRound } from '../src/engine/index.ts';
import { exactBase } from '../src/sim/exact.ts';
import { realConfig } from './helpers.ts';

describe('simulated base game matches exact analysis', () => {
  const cfg = realConfig();
  const exact = exactBase(cfg);
  const N = 400_000;
  const state = createState(cfg, 1e12);
  const src = new MersenneTwister(77);

  let lineSum = 0, lineSq = 0, cometSum = 0, cometSq = 0, wheel = 0, auto = 0, draw = 0;
  for (let i = 0; i < N; i++) {
    const r = playRound(cfg, state, src);
    settleRound(state, r);
    const base = r.events[0];
    if (base.type !== 'spin') throw new Error('first event must be the base spin');
    lineSum += base.lineTotal; lineSq += base.lineTotal ** 2;
    cometSum += base.cometPay; cometSq += base.cometPay ** 2;
    if (base.wheelTrigger) wheel++;
    if (base.boltTrigger === 'auto') auto++;
    if (base.boltTrigger === 'draw') draw++;
  }

  /** |observed mean − expected| in standard errors. */
  const zMean = (sum: number, sq: number, expected: number) => {
    const mean = sum / N;
    const sd = Math.sqrt(sq / N - mean * mean);
    return Math.abs(mean - expected) / (sd / Math.sqrt(N));
  };
  const zRate = (hits: number, p: number) => Math.abs(hits - N * p) / Math.sqrt(N * p * (1 - p));

  it('line return', () => expect(zMean(lineSum, lineSq, exact.lineReturn * cfg.bet)).toBeLessThan(4));
  it('Comet award return', () => expect(zMean(cometSum, cometSq, exact.cometReturn * cfg.bet)).toBeLessThan(4));
  it('wheel trigger rate', () => expect(zRate(wheel, exact.pWheel)).toBeLessThan(4));
  it('Bolt auto trigger rate', () => expect(zRate(auto, exact.pBoltAuto)).toBeLessThan(4));
  it('Bolt draw trigger rate', () => expect(zRate(draw, exact.pBoltDraw)).toBeLessThan(4));
});
