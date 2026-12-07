# Golden Frame Collect

A slot prototype built on a shared math engine. Rules are in
[`docs/RULES.md`](docs/RULES.md). It started as a copy of the Claude-Proto
prototype (Golden Fortune) and keeps its theme, art, base game and tools.

The playable game (PixiJS) and the Monte Carlo simulator both call the same
presentation-free engine, so a reported return can't drift from what the player sees.

```
math/GoldenFrameCollect.xlsm           math workbook with the Excel tool macros (source of truth for data)
math/GoldenFrameCollect.xlsx           the same math without macros
math/goldenframecollect.config.json    raw export of the workbook (generated, committed)
math/goldenframecollect.config.js      the same data as a script, read by Play Offline.html
Play Offline.html                      the game in one file; opens by double-click, no Node.js needed
docs/RULES.md                 game rules the engine implements
tools/export-config.ts        Excel → JSON exporter
web/                          PixiJS game (presentation adapter over the shared engine)
src/engine/                   shared engine: config loader, RNG, evaluation, round transaction
src/sim/                      simulator, exact base-game analysis, statistics
test/                         unit, scenario, invariant and parity tests
```

## Commands

```sh
npm install                 # .npmrc sets legacy-peer-deps (works around an npm resolver bug)
npm run export-config       # after editing the workbook: validate and re-export JSON
npm test                    # engine, simulator and parity tests (a few seconds)
npm run typecheck
npm run sim -- --rounds 10000000 [--seed N] [--workers 4]
npm run dev                 # play at http://localhost:5173 (Space = spin/skip, D = debug panel)
npm run build               # static build in dist/
npm run build:offline       # rebuilds Play Offline.html
npm run build:artifact      # one-page build for the hosted artifact (dist-artifact/)
```

## Playing offline

`Play Offline.html` is the whole game in one file. Double-click it to play
in a browser; it needs no Node.js and no server. On load it reads
`math/goldenframecollect.config.js` if that file sits beside it (in the
`math` folder), so after editing the workbook, **Export Math Config** (button
or batch file) is enough: reload the page to play the new math. Without that
file it plays the math it was built with. Fonts come from the internet when
online and fall back to local fonts otherwise.

The simulator report opens with a **Game Component Summary** (RTP%, odds as
paid spins per award, average pay in credits and hit rate% for the base game,
the bonus, the full game and each feature and jackpot) and three
**payloading** tables (base game, bonus, full game): win-size bins from
0–0.5× to 300×+ bet, each with its share of that component's RTP and of its
occurrences. Odds and hit rates count paid spins; a feature row counts the
spins that triggered it, other rows the spins in which they paid. Below the
tables come exact base-game figures beside simulated ones, trigger
frequencies, feature statistics and volatility. It writes the full report to `reports/` (ignored by
git). Each run is seeded from the clock, so results differ run to run; the report
records the seed, and `--seed N` with the same workers and rounds replays a
run exactly. It also
writes the same report as tab-delimited text (`reports/sim-….txt`, copied to
`reports/sim-latest.txt`) for the Excel import.

## Windows tools (no command line)

Double-click files in the project folder:

| File | What it does |
|---|---|
| `Setup.bat` | One time (and after updating the project): checks Node.js and installs packages. |
| `Export Math Config.bat` | Writes `math/goldenframecollect.config.json` and `.config.js` from the saved workbook. Save in Excel first; the workbook can stay open. A running prototype reloads by itself. |
| `Run Simulation.bat` | Asks for rounds and seed, then simulates the exported math. |
| `Import Sim Results.bat` | Loads `reports/sim-latest.txt` into the workbook's **Sim Results** tab. To load an older report, drag it from `reports/` onto this file. |
| `Play Prototype.bat` | Starts the game and opens it in your browser. Keep its window open while playing; close it to stop. |
| `Install Excel Tools.bat` | Adds (or refreshes) the macro buttons and the Tools and Sim Results tabs in the workbook. Close Excel first. |

Typical loop: edit the math and save → **Export Math Config** (button or
batch file) → `Run Simulation.bat` → **Import Sim Results** (button or batch
file) → `Play Prototype.bat` or `Play Offline.html`.

Every data table in the workbook (Bolt Trigger, the Bronze/Silver/Gold prize
tables, Wheel, Thunderstrike Size, Jackpot, Setting) grows or shrinks by
adding rows below it or clearing rows: a table ends at its first empty row.

**How Import Sim Results.bat works.** It runs Excel from outside the
workbook. If the workbook is open in Excel, it fills in the Sim Results tab
there and you save it yourself. Otherwise it opens the workbook hidden, fills
in the tab, saves and closes it. If the workbook is open in a way it can't
reach (for example read-only), it stops with a message and changes nothing.

### Macro buttons in the workbook

`Install Excel Tools.bat` adds a **Tools** tab with buttons that do the same
jobs from inside Excel:

| Button | What it does |
|---|---|
| Export Math Config | Checks the math, saves the workbook and writes `math/goldenframecollect.config.json` and `.config.js`. |
| Import Sim Results | Loads `reports/sim-latest.txt` into the **Sim Results** tab. |
| Import Other Results… | Loads an older report you pick from `reports/`. |

The macros run entirely inside Excel: they start no other programs, which
company security settings often block. **Export Math Config** reads the math
tables, runs the same checks as the command-line exporter, and writes the
JSON itself, including the workbook's SHA-256 fingerprint. If anything is
wrong it lists every problem and writes nothing. These checks copy
`tools/export-config.ts` and `src/engine/config.ts`, so a change to the
workbook's tables needs the same change in `tools/excel/ProtoTools.bas`.

### First-time setup

1. Install Node.js (LTS) from https://nodejs.org with the default options.
2. **Before extracting a downloaded zip**, right-click it → Properties →
   tick **Unblock** → OK. Otherwise Windows warns about the `.bat` files and
   Excel blocks the macros.
3. Prefer a folder outside OneDrive (e.g. `C:\work\Golden-Frame-Collect`). OneDrive
   slows down `npm install` and can lock files.
4. Double-click `Setup.bat`.

### Adding the macros to the workbook (once)

The macro code lives in `tools/excel/ProtoTools.bas`, so changes to it can be
reviewed in git.

**Automatic:** close Excel and double-click `Install Excel Tools.bat`. It
opens the workbook in a hidden Excel, imports the macros, adds the **Tools**
and **Sim Results** tabs, and saves `math/GoldenFrameCollect.xlsm`. It needs Excel's
"Trust access to the VBA project object model" setting; if that is off, it
offers to turn it on only while it runs. Run it again after `ProtoTools.bas`
changes to refresh the macros in the `.xlsm`. Then do step 5 below.

**Without Excel:** `math/GoldenFrameCollect.xlsm` is already in the
repository with the macros, the Tools tab and its buttons, and the Sim Results
tab. When `ProtoTools.bas` changes, `python3 tools/excel/vba_project.py update
math/GoldenFrameCollect.xlsm tools/excel/ProtoTools.bas` puts the new code
into the workbook without Excel (Python 3, nothing to install). It saves the
macros as source only, and Excel compiles them the next time it opens the
workbook.

**By hand:**

1. Open `math/GoldenFrameCollect.xlsx` in Excel.
2. Press **Alt+F11** to open the VBA editor → **File → Import File…** →
   choose `tools\excel\ProtoTools.bas`. Close the VBA editor.
3. Press **Alt+F8**, choose **InstallToolButtons**, click **Run**. This adds
   the **Tools** tab with the buttons.
4. **File → Save As** → type **Excel Macro-Enabled Workbook (*.xlsm)** →
   save as `math/GoldenFrameCollect.xlsm`.
5. Commit `GoldenFrameCollect.xlsm`. The exporters use the `.xlsm` whenever it
   exists, so edit the math there; `GoldenFrameCollect.xlsx` is kept as a copy without
   macros. If you change the math, update both or tell Claude which one is
   current.

If Excel shows "Microsoft has blocked macros", unblock the file (step 2 of
the first-time setup) or add the project folder under **File → Options →
Trust Center → Trust Center Settings → Trusted Locations**. The exporter
finds the math by its `Symbols` header, so the Tools and Sim Results tabs can
be in any order.

## Engine contract

- **Data:** `loadConfig(raw)` validates the exported data and returns a typed
  config. It reports every problem at once, and the exporter refuses to write
  an invalid workbook.
- **Round transaction:** `playRound(cfg, state, rng)` takes the 80 cr wager,
  adds the progressive contributions, and plays the base spin, the Golden
  Wheel and its feature, and Bolt free games to completion. It returns ordered semantic events and a win
  breakdown.
- **Settlement:** `settleRound(state, result)` credits the win. It rejects a
  stale or duplicate result.
- **Random numbers:** a `RandomSource` only supplies uint32 values. The engine
  turns them into choices itself (unbiased `randInt`, cumulative weighted
  tables).
  - `MersenneTwister` (MT19937) is for simulation and seeded replay. The
    simulator seeds it from the clock unless given `--seed`.
  - `CryptoRandom` is for live play.
  - `ScriptedRandom` and `RecordingRandom` are for tests and transcripts.
- **Units:** awards are whole credits. Progressive meters are kept in
  centicredits.

## Playable game

The game in `web/` keeps Golden Fortune's East Asian theme, laid out in
portrait (720 × 1280 design size): jackpot meters at the top, a collection pot
above the reels, and the reels at the bottom. All art is placeholder art drawn
in code: 福 禄 寿 喜 tiles, A–10 ranks, a WILD plate, the Comet, the Lightning
Bolt, the Bronze/Silver/Gold frames and the Golden Wheel.

**Controls.** SPIN or Space spins. While anything animates, Space or SPIN
skips it (coin flips included). The Golden Wheel waits for SPIN.

**Using real art.** List image files in `web/public/assets/manifest.json`.
Any symbol you leave out keeps its placeholder.

```json
{ "symbols": { "M1": "symbols/m1.png", "MB": "symbols/bolt.png", "SC1": "symbols/comet.png" },
  "valueCoin": "symbols/coin.png", "jackpotCoins": { "Major": "symbols/major.png" } }
```

Images are cell-sized (136 × 112 design pixels) and are referenced relative to
`web/public/assets/`. (The offline page always uses the drawn art.)

**Debug panel** (⚙ or the D key). Each scenario sets up the next spin; the
engine then plays the round normally.
- **Next spin:** Bolt free games with 6–15 bolts, by a random trigger, with
  bolts every spin, run to all Gold, or with a big Gold coin-flip prize; a big
  line win.
- **Golden Wheel wedge:** three Comets and the chosen wedge.
- **Presentation:** turbo.
- **Random numbers:** seeded or live.
- **Credits:** add 10,000 or 100,000.
- **Session and last round:** session RTP and the last round's breakdown, with
  a download of the round transcript.

## Public hosting (GitHub Pages)

`.github/workflows/pages.yml` runs the tests, builds the game and publishes
`dist/` to GitHub Pages on every push. To set it up the first time, open the
repository's **Settings → Pages** and set **Source** to **GitHub Actions**.
After that, the game is at `https://wstaufe-dev.github.io/Golden-Frame-Collect/`.
