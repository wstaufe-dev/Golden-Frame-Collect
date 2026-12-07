import { Application, Container } from 'pixi.js';
import bundled from '../../math/goldenframecollect.config.json';
import {
  cashIn, cashOut, createState, CryptoRandom, loadConfig, playRound, MersenneTwister, settleRound,
  type RandomSource, type RawConfig, type RoundOptions, type RoundResult,
} from '../../src/engine/index.ts';
import { createFrameArt } from './art/frames.ts';
import { createSymbolArt } from './art/symbols.ts';
import { DESIGN_H, DESIGN_W, GRID_X, GRID_Y, money, setDenomination } from './art/theme.ts';
import { scenarioOptions, type Scenario } from './debug/force.ts';
import { DebugPanel } from './debug/panel.ts';
import { Presenter } from './game/Presenter.ts';
import { Anim } from './view/anim.ts';
import { Background, Banner, CollectMeter, Hud, MessageBar, Meters, Popup, Title } from './view/chrome.ts';
import { FramesView } from './view/FramesView.ts';
import { GridView } from './view/GridView.ts';
import { Lightning } from './view/Lightning.ts';
import { Particles } from './view/Particles.ts';
import { glowTexture, Pot } from './view/Pot.ts';
import { WheelView } from './view/WheelView.ts';

/** Credits added by Cash In, and loaded into the machine at start. */
const CASH_IN = 5_000;

// The offline page loads math/goldenframecollect.config.js first, so the math can be
// changed without a rebuild; everywhere else the config built into the page is used.
const external = (window as { GOLDEN_FRAME_COLLECT_CONFIG?: RawConfig }).GOLDEN_FRAME_COLLECT_CONFIG;
const cfg = loadConfig(external ?? (bundled as RawConfig));
if (external) console.info('Math loaded from goldenframecollect.config.js');
setDenomination(cfg.denomCents);
const state = createState(cfg, 0);
cashIn(state, CASH_IN);
let rng: RandomSource = new CryptoRandom();

const app = new Application();
await app.init({ background: '#120304', antialias: true, resolution: Math.min(window.devicePixelRatio, 2), autoDensity: true, resizeTo: window });
document.getElementById('stage')!.appendChild(app.canvas);

const root = new Container();
app.stage.addChild(root);
const fit = () => {
  const s = Math.min(app.screen.width / DESIGN_W, app.screen.height / DESIGN_H);
  root.scale.set(s);
  root.position.set((app.screen.width - DESIGN_W * s) / 2, (app.screen.height - DESIGN_H * s) / 2);
};
app.renderer.on('resize', fit);
fit();

const anim = new Anim(app.ticker);
const art = await createSymbolArt(app.renderer);

const background = new Background(anim);
const glow = glowTexture(app.renderer);
const pot = new Pot(glow, anim);
const particles = new Particles(glow, anim);
const grid = new GridView(cfg, art, anim);
grid.position.set(GRID_X, GRID_Y);
const shake = async (strength: number, ms: number) => {
  await anim.tween(ms, (t) => {
    const k = strength * (1 - t);
    grid.position.set(GRID_X + (Math.random() - 0.5) * 2 * k, GRID_Y + (Math.random() - 0.5) * 2 * k);
  }, (t) => t);
  grid.position.set(GRID_X, GRID_Y);
};
const lightning = new Lightning(anim);
const frames = new FramesView(createFrameArt(app.renderer), glow, lightning, anim, shake);
grid.overlay.addChild(frames);
const wheel = new WheelView(cfg, anim);
const meters = new Meters(cfg.jackpots.map((j) => j.name), anim);
const message = new MessageBar();
const banner = new Banner(anim);
const popup = new Popup(anim);
const collect = new CollectMeter(anim);
const hud = new Hud(cfg.bet);
root.addChild(background, new Title(), meters, pot, collect, grid, particles, popup, message, hud, wheel, banner);

// Display-only starting position (not an outcome).
grid.snapTo(cfg.baseReels.map((s) => Math.floor(Math.random() * s.length)));
meters.show(state.meters);
hud.setBalance(state.credits);
message.set('PRESS SPIN TO PLAY');

/** Set while the wheel is waiting for the player to press SPIN. */
let spinWaiter: (() => void) | null = null;
/** When the current SPIN prompt appeared (taps just after it are leftover skip taps, not a respin). */
let promptAt = 0;
const waitForSpin = (prompt: string) => new Promise<void>((resolve) => {
  anim.skipping = false; // a skip earlier in the round doesn't carry into the respins
  promptAt = performance.now();
  message.set(prompt);
  hud.setSpinState('ready');
  spinWaiter = () => {
    spinWaiter = null;
    hud.setSpinState('busy');
    resolve();
  };
});
const presenter = new Presenter(cfg, art, { background, grid, frames, lightning, wheel, meters, message, banner, popup, collect, hud, pot, particles }, anim, waitForSpin);

let forced: Scenario | null = null;
let busy = false;

const panel = new DebugPanel(cfg, {
  force: (s) => { forced = s; },
  setTurbo: (on) => { presenter.turbo = on; anim.speed = on ? 2.5 : 1; },
  useSeed: (seed) => { rng = seed === null ? new CryptoRandom() : new MersenneTwister(seed); },
  addCredits: (n) => { state.credits += n; if (!busy) hud.setBalance(state.credits); refreshSpin(); },
});

function refreshSpin() {
  hud.setSpinState(busy ? 'busy' : state.credits >= cfg.bet ? 'ready' : 'disabled');
  hud.setCashEnabled(!busy);
}
refreshSpin();

async function spin() {
  if (spinWaiter) {
    if (performance.now() - promptAt < 400) return; // ignore a double-tap that was meant as SKIP
    spinWaiter();
    return;
  }
  if (busy) { anim.skipping = true; return; }
  if (state.credits < cfg.bet) { message.set(state.credits === 0 ? 'PRESS CASH IN TO PLAY' : 'INSUFFICIENT CREDITS'); return; }

  let opts: RoundOptions = {};
  if (forced) {
    const o = scenarioOptions(cfg, forced);
    if (o) opts = o;
    else console.warn('No stops found for scenario', forced);
    forced = null;
    panel.clearPending();
  }

  const result = playRound(cfg, state, rng, opts);
  current = result;
  busy = true;
  refreshSpin();
  hud.setBalance(state.credits);
  try {
    await presenter.present(result);
  } finally {
    settleRound(state, result);
    anim.skipping = false;
    busy = false;
    hud.setBalance(state.credits);
    meters.show(state.meters);
    refreshSpin();
    panel.record(result);
  }
}

hud.spinButton.on('pointertap', () => void spin());
hud.cashInButton.on('pointertap', () => {
  if (busy) return;
  cashIn(state, CASH_IN);
  hud.setBalance(state.credits);
  hud.setWin(0);
  message.set(`CASHED IN ${money(CASH_IN)}`);
  refreshSpin();
});
hud.cashOutButton.on('pointertap', async () => {
  if (busy || state.credits === 0) return;
  const amount = cashOut(state);
  hud.setBalance(0);
  hud.setWin(0);
  refreshSpin();
  await banner.countUp('CASHED OUT', amount, 1200);
  message.set('PRESS CASH IN TO PLAY');
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); void spin(); }
});

// For debugging in the console.
let current: RoundResult | null = null;
Object.assign(window, { game: { cfg, state, waitingForSpin: () => spinWaiter !== null, currentRound: () => current } });
