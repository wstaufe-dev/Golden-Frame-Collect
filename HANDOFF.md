# Golden Frame Collect — Handoff

Where the project stands, how to work on it, and what is still open.
Last updated 2026-12-07.

## Links

| | |
|---|---|
| Play (public) | https://wstaufe-dev.github.io/Golden-Frame-Collect/ |
| Play (private Claude artifact) | https://claude.ai/artifact/XVeHiSNMPJB7qT834k8Tr1 |
| Play offline | `Play Offline.html` in the repository root (double-click; no Node.js) |
| Repository | https://github.com/wstaufe-dev/Golden-Frame-Collect |
| Rules and math results | [`docs/RULES.md`](docs/RULES.md) |
| Setup, tools and commands | [`README.md`](README.md) |
| Notes for Claude sessions | [`CLAUDE.md`](CLAUDE.md) |

## What it is

A 5 × 3, 25-line slot prototype built from the Claude-Proto prototype (Golden
Fortune, commit `b97858d`). It keeps that game's theme, art, base game, lines
and pays, the simulator and the Excel tools, and replaces its features:

- **Comet** (SC1, at most one per reel): 3 or more spin the **Golden Wheel**;
  4 pay 400 cr and 5 pay 4,000 cr.
- **Golden Wheel**: Mini, Mini ×2, Mini ×3, Minor, Minor ×2, Minor ×3, Major,
  Grand, and three features: **Comet Trail**, **Thunderstrike**, **Gold Rush**.
- **Lightning Bolt** (MB): 6 or more start **Bolt free games**; 1–5 get a
  trigger draw (none on a spin that spins the wheel).
- **Free games**: each bolt builds its position empty → Bronze → Silver →
  Gold; bolts on Gold redirect. 3+ bolts add a game (cap 50). All 15 Gold ends
  the spins early.
- **Reveal**: every frame draws a prize from its tier's table (credits or a
  jackpot), Bronze, then Silver, then Gold, with a coin flip for big Gold
  prizes.
- **Jackpots**: Mini 1,000 and Minor 2,500 (static); Major 50,000 + 0.7% and
  Grand 1,000,000 + 0.2% (progressive). Bet 80 cr at 1¢.

## State

Done and pushed to `main`:

- Engine, simulator, exact base-game analysis and 85 tests (`npm test`).
- PixiJS game with the full presentation: frame builds, redirects, the
  wheel, feature intros, the tiered reveal and coin flip, skip on Space, and a
  debug panel (D) that forces each trigger, wheel wedge and reveal case.
- Math workbook `math/GoldenFrameCollect.xlsm` (macros, Tools and Sim Results
  tabs) with `GoldenFrameCollect.xlsx` as a macro-free copy. Every data table
  grows or shrinks by adding or deleting rows.
- Three builds: GitHub Pages (deployed on every push to `main`), the private
  artifact, and the offline single-file page.

Math, 100,000,000 rounds (details in `docs/RULES.md` §11):

| | Target | Result |
|---|---|---|
| RTP | 90% | 89.71% ± 0.27% |
| Bolt free games | 1 in 100, ≈ 33× | 1 in 100, 34.1× |
| Golden Wheel | 1 in 250 | 1 in 271 |
| Major | 1 in 50,000 | 1 in 52,200 |
| Grand | 1 in 2,000,000 | 1 in 2,170,000 |
| Std dev per round | 15–20× | 13.8× |

## Open items

1. **Check the macro workbook in Excel.** The `.xlsm` was assembled without
   Excel (macros stored as source; Excel compiles them on first open). It was
   checked with oletools and LibreOffice, not yet in Excel: open it, enable
   content, click **Export Math Config**, and commit the saved workbook.
2. **Math deviations to decide on** (see `docs/RULES.md` §11): the wheel is
   1 in 271 rather than 1 in 250 (limited by Comet spacing on the base reels);
   Bolt free games average 0.9 Gold frames, so all-Gold endings are rare
   there; volatility is below target.
3. **Workflow update.** GitHub warns that the Pages workflow's actions target
   Node.js 20; bump them to current versions before GitHub drops it.
4. **Real art.** All art is drawn in code. Symbols and coins can be replaced
   through `web/public/assets/manifest.json` (see README); the offline page
   always uses the drawn art.

## Working on it

Typical math loop (Windows): edit `math/GoldenFrameCollect.xlsm` → **Export
Math Config** → `Run Simulation.bat` → **Import Sim Results** → play with
`Play Prototype.bat` or `Play Offline.html` (reload it after an export).

Keep in step:

- **Math tables:** `tools/export-config.ts`, `src/engine/config.ts` and the
  VBA in `tools/excel/ProtoTools.bas` read and check the same tables. Change
  all three together.
- **Macros:** after changing `ProtoTools.bas`, refresh the workbook with
  `Install Excel Tools.bat` (Excel) or
  `python3 tools/excel/vba_project.py update math/GoldenFrameCollect.xlsm tools/excel/ProtoTools.bas`
  (no Excel), then re-export the config.
- **Builds:** after a game change, `npm test`, `npm run typecheck`,
  `npm run build:offline` (commit `Play Offline.html`), and
  `npm run build:artifact`, then republish the artifact.
- **Award logic** lives only in `src/engine/`; `web/` animates engine events.
- **Line endings:** `.bat`, `.bas` and `.ps1` files keep CRLF.

## Rule: no third-party references

The game concept came from a third-party reference document. Nothing from
that source goes into this repository: no game, studio or feature names, no
copied text or images. This covers files, file names, commit messages and
branch names. Use only this game's own names (Comet, Lightning Bolt, Golden
Wheel, Bronze/Silver/Gold frames, Comet Trail, Thunderstrike, Gold Rush), and
check before every commit.
