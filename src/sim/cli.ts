/**
 * Monte Carlo simulator.
 *
 *   npm run sim -- [--rounds 10000000] [--seed N] [--workers N] [--config math/goldenframecollect.config.json]
 *
 * Without --seed, the seed comes from the clock, so every run differs. The
 * report records the seed; pass it back with --seed (and the same --workers
 * and --rounds) to replay a run exactly. Each worker runs its own
 * MersenneTwister stream (seed, workerIndex).
 * Writes a JSON report and a tab-delimited text report to reports/, and
 * copies the text report to reports/sim-latest.txt for the Excel import.
 */
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { clockSeed, prizeLabel } from '../engine/index.ts';
import { exactBase } from './exact.ts';
import { DEFAULT_CONFIG, loadConfigFile } from './load.ts';
import { componentDefs, ENTRIES, entryLabel, merge, type Stats } from './stats.ts';
import { componentTable, payloadTable, printTable, tableRows, type Table } from './summary.ts';

const args = new Map<string, string>();
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) args.set(argv[i].replace(/^--/, ''), argv[i + 1]);
const rounds = Number(args.get('rounds') ?? 10_000_000);
const seedArg = args.get('seed');
if (seedArg !== undefined && !/^\d+$/.test(seedArg)) throw new Error('--seed must be a whole number (0 to 4294967295)');
const seed = seedArg === undefined ? clockSeed() : Number(seedArg) >>> 0;
const seedSource = seedArg === undefined ? 'from the clock' : 'chosen';
const workers = Math.max(1, Math.min(Number(args.get('workers') ?? availableParallelism()), rounds));
const configPath = args.get('config') ?? DEFAULT_CONFIG;
if (!Number.isInteger(rounds) || rounds <= 0) throw new Error('--rounds must be a positive integer');

const cfg = loadConfigFile(configPath);
const exact = exactBase(cfg);
const t0 = performance.now();
let done = 0;
const tick = setInterval(() => {
  const s = (performance.now() - t0) / 1000;
  process.stderr.write(`\r  ${(done / 1e6).toFixed(1)}M / ${(rounds / 1e6).toFixed(1)}M rounds  ${(done / s / 1e6).toFixed(2)}M/s   `);
}, 1000);

const parts = await Promise.all(
  Array.from({ length: workers }, (_, w) => {
    const n = Math.floor(rounds / workers) + (w < rounds % workers ? 1 : 0);
    return new Promise<Stats>((resolve, reject) => {
      const worker = new Worker(new URL('./worker.ts', import.meta.url), {
        workerData: { configPath, seed, stream: w, rounds: n },
        execArgv: ['--import', 'tsx'],
      });
      worker.on('message', (m: { type: string; n?: number; stats?: Stats }) => {
        if (m.type === 'progress') done += m.n!;
        else if (m.type === 'done') resolve(m.stats!);
      });
      worker.on('error', reject);
      worker.on('exit', (code) => { if (code !== 0) reject(new Error(`worker ${w} exited with code ${code}`)); });
    });
  }),
);
clearInterval(tick);
process.stderr.write('\r' + ' '.repeat(60) + '\r');
const secs = (performance.now() - t0) / 1000;
const s = parts.reduce(merge);

// ---------- report ----------
const N = s.rounds;
const bet = cfg.bet;
const rtp = s.won / s.wagered;
const meanX = s.won / N / bet;
const sdX = Math.sqrt(Math.max(0, s.sumSq / N / (bet * bet) - meanX * meanX));
const ci = (1.96 * sdX) / Math.sqrt(N);
const pct = (x: number, d = 3) => `${(x * 100).toFixed(d)}%`;
const oneIn = (hits: number, of = N) => (hits ? `1 in ${fmt(of / hits)}` : `none in ${fmt(of)}`);
const fmt = (x: number) => (x >= 100 ? Math.round(x).toLocaleString('en-US') : x.toFixed(2));
const int = (x: number) => x.toLocaleString('en-US');
const pad = (t: string, n: number) => t.padEnd(n);

// Every report line goes to the console and, as Section / Item / columns, to the text report.
const tsv: string[][] = [];
let section = 'RUN';
const heading = (title: string) => { console.log(`\n${title}`); section = title; };
const row = (label: string, ...cols: string[]) => {
  console.log('  ' + pad(label, 26) + cols.map((c) => c.padStart(16)).join(''));
  tsv.push([section, label.trim(), ...cols]);
};
const note = (text: string, ...cols: string[]) => { console.log(text); tsv.push([section, text.trim().replace(/:$/, ''), ...cols]); };

console.log(`\n${cfg.sourceFile}  (sha256 ${cfg.sourceSha256.slice(0, 12)}…)  seed ${seed} (${seedSource}), ${workers} workers`);
console.log(`${fmt(N)} rounds in ${secs.toFixed(1)} s (${(N / secs / 1e6).toFixed(2)}M rounds/s), bet ${bet} cr`);
tsv.push(['Section', 'Item', 'Value', 'Value 2']);
tsv.push([section, 'Date', new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC']);
tsv.push([section, 'Config file', cfg.sourceFile], [section, 'Config sha256', cfg.sourceSha256]);
tsv.push([section, 'Rounds', String(N)], [section, 'Seed', String(seed)], [section, 'Seed source', seedSource], [section, 'Generator', 'MT19937 Mersenne Twister'], [section, 'Workers', String(workers)]);
tsv.push([section, 'Seconds', secs.toFixed(1)], [section, 'Bet (cr)', String(bet)]);

// ---------- summary tables ----------
const tables: Table[] = [
  componentTable(componentDefs(cfg), s.compWin, s.compAwards, N, bet),
  payloadTable('Base Game Payloading', s.basePayCount, s.basePayWin),
  payloadTable('Bonus Payloading', s.bonusPayCount, s.bonusPayWin),
  payloadTable('Full Game Payloading', s.fullPayCount, s.fullPayWin),
];
for (const t of tables) printTable(t);
console.log('\n(Odds and hit rates count paid spins. Payloading bins are win ÷ bet: Min ≤ win < Max.)');

heading('RETURN TO PLAYER');
row('Total', pct(rtp), `± ${pct(ci)} (95%)`);
const wheelJackpots = s.jackpotWheelPaid.reduce((a, x) => a + x, 0);
const src: [string, number, number | null][] = [
  ['Base lines', s.baseLines, exact.lineReturn],
  ['Comet awards', s.cometPays, exact.cometReturn],
  ['Free games lines', s.freeLines, null],
  ['Bronze frame prizes', s.framePaid[1], null],
  ['Silver frame prizes', s.framePaid[2], null],
  ['Gold frame prizes', s.framePaid[3], null],
  ['Wheel jackpot wedges', wheelJackpots + s.wheelCredits, null],
  ...cfg.jackpots.map((j, i) => [`${j.name} jackpot (all)`, s.jackpotPaid[i], null] as [string, number, null]),
];
row('', 'simulated', 'exact');
for (const [label, amount, ex] of src) row(label, pct(amount / s.wagered), ex === null ? '' : pct(ex));
note('  By feature:                        RTP      plays     avg win', 'RTP', 'plays', 'avg win × bet');
ENTRIES.forEach((e, i) => {
  const win = s.featLines[i] + s.featReveal[i];
  row(`  ${entryLabel(e)}`, pct(win / s.wagered), int(s.featPlays[i]), s.featPlays[i] ? (win / s.featPlays[i] / bet).toFixed(2) : '-');
});

heading('FREQUENCIES');
row('', 'simulated', 'exact');
row('Any win', oneIn(s.hits), '');
row('Bolt free games', oneIn(s.boltAuto + s.boltDraw), `1 in ${fmt(1 / exact.pBolt)}`);
row('  from 6+ bolts', oneIn(s.boltAuto), `1 in ${fmt(1 / exact.pBoltAuto)}`);
row('  from 1–5 bolt draw', oneIn(s.boltDraw), `1 in ${fmt(1 / exact.pBoltDraw)}`);
row('Golden Wheel', oneIn(s.wheelSpins), `1 in ${fmt(1 / exact.pWheel)}`);
row('Wheel + Bolt same spin', oneIn(s.bothTriggered), exact.pBoth ? `1 in ${fmt(1 / exact.pBoth)}` : '-');
ENTRIES.forEach((e, i) => { if (i > 0) row(`  ${e}`, oneIn(s.featPlays[i]), ''); });
for (let i = 0; i < cfg.jackpots.length; i++)
  row(`${cfg.jackpots[i].name} hits`, oneIn(s.jackpotHits[i]), `${int(s.jackpotHits[i])} (wheel ${int(s.jackpotWheelHits[i])})`);

heading('GOLDEN WHEEL');
note('  Wedge                            hits      share     avg pay', 'hits', 'share', 'avg pay × bet');
cfg.wheel.items.forEach((w, i) => {
  row(`  ${prizeLabel(cfg, w)}`, int(s.wedgeHits[i]), s.wheelSpins ? pct(s.wedgeHits[i] / s.wheelSpins, 2) : '-',
    w.kind === 'feature' || !s.wedgeHits[i] ? '' : (s.wedgePaid[i] / s.wedgeHits[i] / bet).toFixed(2));
});

heading('FEATURES');
note('  Feature            games  extension%  Bronze  Silver    Gold  all-Gold   sd × bet    max × bet',
  'avg games', 'spins extended', 'avg Bronze', 'avg Silver', 'avg Gold', 'all-Gold', 'sd × bet', 'max × bet');
ENTRIES.forEach((e, i) => {
  const n = s.featPlays[i];
  if (!n) { row(`  ${entryLabel(e)}`, 'not played'); return; }
  const mean = (s.featLines[i] + s.featReveal[i]) / n;
  const sd = Math.sqrt(Math.max(0, s.featSumSq[i] / n - mean * mean));
  row(`  ${entryLabel(e)}`, (s.featGames[i] / n).toFixed(2), pct(s.featExtensions[i] / Math.max(1, s.featGames[i]), 1),
    (s.featTier[i * 4 + 1] / n).toFixed(2), (s.featTier[i * 4 + 2] / n).toFixed(2), (s.featTier[i * 4 + 3] / n).toFixed(2),
    oneIn(s.featAllGold[i], n), (sd / bet).toFixed(1), (s.featMaxWin[i] / bet).toFixed(0));
});
row('Redirects', int(s.redirects), `${int(s.redirectsWasted)} with no target`);
const boltPlays = s.featPlays[0];
note('  Bolt free games, positions framed at the reveal:');
s.boltFrameCount.forEach((n, k) => { if (n) row(`    ${k}`, pct(n / boltPlays, 2), int(n)); });
note('  Bolt free games, Gold frames at the reveal:');
s.boltGoldCount.forEach((n, k) => { if (n) row(`    ${k}`, pct(n / boltPlays, 2), int(n)); });
note('  Free spins by bolts landed:');
const freeSpins = s.freeBoltCount.reduce((a, x) => a + x, 0);
s.freeBoltCount.forEach((n, k) => { if (n) row(`    ${k}`, pct(n / freeSpins, 2), int(n)); });

heading('VOLATILITY');
row('Std dev per round', `${sdX.toFixed(2)} × bet`);
row('Max round win', `${fmt(s.maxWin / bet)} × bet`, `${fmt(s.maxWin)} cr`);

mkdirSync('reports', { recursive: true });
const out = `reports/sim-${cfg.sourceSha256.slice(0, 8)}-seed${seed}-${N}.json`;
writeFileSync(out, JSON.stringify({
  config: { file: cfg.sourceFile, sha256: cfg.sourceSha256 }, seed, workers, seconds: secs,
  rtp, rtpCi95: ci, sdPerRoundX: sdX, exactBase: exact, stats: s,
}, null, 2));
const outTxt = out.replace(/\.json$/, '.txt');
// UTF-8 with a byte-order mark and Windows line endings, so Excel and Notepad read ×, ≥ and ± correctly.
// The summary tables first, each followed by a spacer row (two empty cells, so the Excel import keeps the gap).
const spacer = ['', ''];
const rows = [...tables.flatMap((t) => [...tableRows(t), spacer]), ...tsv];
writeFileSync(outTxt, '\uFEFF' + rows.map((r) => r.map((c) => c.replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\r\n') + '\r\n');
copyFileSync(outTxt, 'reports/sim-latest.txt');
console.log(`\nReport written to ${out}`);
console.log(`Text report written to ${outTxt} (copied to reports/sim-latest.txt for the Excel import)`);
