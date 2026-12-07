import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig, parseJackpotEntry, prizeLabel } from '../src/engine/index.ts';
import { realConfig, realRaw } from './helpers.ts';

describe('loadConfig on the exported workbook', () => {
  const cfg = realConfig();

  it('reads the expected shape', () => {
    expect(cfg.reels).toBe(5);
    expect(cfg.rows).toBe(3);
    expect(cfg.lines).toHaveLength(25);
    expect(cfg.bet).toBe(80);
    expect(cfg.denomCents).toBe(1);
    expect(cfg.fgReels.every((r) => !r.includes(cfg.comet))).toBe(true);
  });

  it('maps pays and Comet awards', () => {
    expect(cfg.linePay[cfg.symbolId.M1].slice(3)).toEqual([40, 200, 600]);
    expect(cfg.linePay[cfg.wild].every((p) => p === 0)).toBe(true);
    expect(cfg.cometPay).toEqual([0, 0, 0, 0, 400, 4000]);
  });

  it('turns progressive increments into whole centicredits per paid spin', () => {
    const byName = Object.fromEntries(cfg.jackpots.map((j) => [j.name, j]));
    expect(byName.Major).toMatchObject({ progressive: true, resetCenti: 5_000_000, incrementCenti: 56 });
    expect(byName.Grand).toMatchObject({ progressive: true, resetCenti: 100_000_000, incrementCenti: 16 });
    expect(byName.Mini).toMatchObject({ progressive: false, resetCenti: 100_000, incrementCenti: 0 });
  });

  it('reads the settings', () => {
    expect(cfg).toMatchObject({
      wheelTriggerComets: 3, boltAutoTrigger: 6, fgGames: 6, fgExtensionBolts: 3, fgExtensionGames: 1, fgGameCap: 50, coinFlipThreshold: 1600,
    });
  });

  it('has the agreed wheel wedges, prize ranges and Thunderstrike sizes', () => {
    expect(cfg.wheel.items.map((w) => prizeLabel(cfg, w))).toEqual([
      'Mini', 'Mini x2', 'Mini x3', 'Minor', 'Minor x2', 'Minor x3', 'Major', 'Grand', 'Comet Trail', 'Thunderstrike', 'Gold Rush',
    ]);
    const credits = (tier: number) => cfg.prizes[tier].items.flatMap((p) => (p.kind === 'credits' ? [p.credits] : []));
    const jackpots = (tier: number) => cfg.prizes[tier].items.flatMap((p) => (p.kind === 'jackpot' ? [prizeLabel(cfg, p)] : []));
    expect(Math.min(...credits(1))).toBe(40);
    expect(Math.max(...credits(1))).toBe(160);
    expect(jackpots(1)).toEqual([]);
    expect([Math.min(...credits(2)), Math.max(...credits(2))]).toEqual([160, 640]);
    expect(jackpots(2)).toEqual(['Mini', 'Mini x2', 'Minor']);
    expect([Math.min(...credits(3)), Math.max(...credits(3))]).toEqual([800, 20000]);
    expect(jackpots(3)).toEqual(['Mini', 'Mini x2', 'Minor', 'Major', 'Grand']);
    expect(cfg.thunderstrikeSizes.items).toEqual([{ rows: 2, reels: 2 }, { rows: 3, reels: 3 }, { rows: 3, reels: 5 }]);
    expect(cfg.thunderstrikeSizes.weights).toEqual([60, 30, 10]);
  });
});

describe('parseJackpotEntry', () => {
  it.each([['Mini', ['Mini', 1]], ['Mini x2', ['Mini', 2]], ['Minor ×3', ['Minor', 3]], ['Grand', ['Grand', 1]], ['Majorx2', ['Major', 2]]] as const)(
    '%s', (text, expected) => expect(parseJackpotEntry(text)).toEqual(expected));
});

describe('loadConfig validation', () => {
  const problemsFor = (patch: (raw: ReturnType<typeof realRaw>) => void): string[] => {
    const raw = realRaw();
    patch(raw);
    try {
      loadConfig(raw);
    } catch (e) {
      if (e instanceof ConfigError) return e.problems;
      throw e;
    }
    return [];
  };

  it('accepts the real config', () => expect(problemsFor(() => {})).toEqual([]));

  it('accepts tables that grow or shrink', () => {
    expect(problemsFor((r) => {
      r.lines.pop();
      r.wheel.push({ entry: 'Mini x4', weight: 10 });
      r.prizeTables[0].rows.push({ entry: 200, weight: 5 });
      r.thunderstrikeSizes.push({ size: '1x5', weight: 3 });
      r.baseReels[0].push('F1', 'F2');
    })).toEqual([]);
  });

  it.each([
    ['unknown reel symbol', (r: any) => (r.baseReels[2][5] = 'ZZ'), /Base Reel3 stop 6: unknown symbol ZZ/],
    ['Comets too close', (r: any) => { const i = r.baseReels[0].indexOf('SC1'); r.baseReels[0][i + 2] = 'SC1'; }, /Base Reel1: Comets at stops/],
    ['Comet in free games', (r: any) => (r.fgReels[1][0] = 'SC1'), /FG Reel2: Comets/],
    ['duplicate line', (r: any) => (r.lines[24] = [...r.lines[0]]), /line 25 duplicates/],
    ['row out of range', (r: any) => (r.lines[3][2] = 3), /line 4 must have 5 row indices/],
    ['missing pay row', (r: any) => r.pays.splice(0, 1), /no row for symbol M1/],
    ['zero weight', (r: any) => (r.wheel[0].weight = 0), /Wheel row 1: weight/],
    ['unknown prize jackpot', (r: any) => (r.prizeTables[1].rows[0].entry = 'Mega'), /Prize Silver row 1: unknown jackpot Mega/],
    ['unknown wheel entry', (r: any) => (r.wheel[8].entry = 'Comet Trial'), /Wheel row 9: unknown jackpot Comet Trial/],
    ['missing tier', (r: any) => r.prizeTables.pop(), /Prize Gold: table missing/],
    ['block too big', (r: any) => (r.thunderstrikeSizes[0].size = '4x2'), /does not fit/],
    ['bad block size', (r: any) => (r.thunderstrikeSizes[0].size = 'big'), /size must look like/],
    ['missing trigger row', (r: any) => r.boltTrigger.pop(), /no row for 5 bolts/],
    ['missing setting', (r: any) => delete r.settings['FG Game Cap'], /"FG Game Cap"/],
    ['fractional increment', (r: any) => (r.jackpots[2].incrementPct = 0.7001), /not a whole centicredit/],
  ])('reports %s', (_name, patch, message) => {
    expect(problemsFor(patch).join('\n')).toMatch(message);
  });

  it('reports every problem at once', () => {
    const problems = problemsFor((r) => { r.baseReels[0][0] = 'ZZ'; r.wheel[0].weight = -1; });
    expect(problems).toHaveLength(2);
  });
});
