# Project notes for Claude

## Keep the hosted game up to date

The playable game is published as a private artifact:
https://claude.ai/artifact/XVeHiSNMPJB7qT834k8Tr1

It is also public on GitHub Pages at https://wstaufe-dev.github.io/Golden-Frame-Collect/,
deployed automatically by `.github/workflows/pages.yml` on every push to `main`.

After any change that affects the game (math workbook, engine, presentation, art):

1. `npm run export-config` if the workbook changed
2. `npm test` and `npm run typecheck`
3. `npm run build:offline` (rewrites `Play Offline.html`, which is committed)
4. `npm run build:artifact` (writes `dist-artifact/golden-frame-collect.html`)
5. Republish that file to the artifact above (read it first if this
   conversation hasn't published or read it yet)
6. Commit and push

Do this without being asked, and tell the user it was republished.

## Intellectual property

The game concept came from a third-party reference document. Keep every
reference to that source, its game and its feature names out of the
repository: files, file names, commit messages and branch names. Use only
this game's own names (Comet, Lightning Bolt, Golden Wheel, Bronze/Silver/Gold
frames, Comet Trail, Thunderstrike, Gold Rush). Check before every commit.

## Working rules

- Math data lives in `math/GoldenFrameCollect.xlsm` (with `.xlsx` as a macro-free copy); rules in `docs/RULES.md`. Keep both in sync.
- If `math/GoldenFrameCollect.xlsm` exists, it is the math source and holds the
  Excel tool macros (source: `tools/excel/ProtoTools.bas`); the `.xlsx` is kept
  as a copy without macros, with matching math. Edit the `.xlsm` only with a
  tool that keeps the VBA project (e.g. openpyxl with `keep_vba=True`);
  ExcelJS drops macros, so never write the workbook back with ExcelJS.
- After changing `tools/excel/ProtoTools.bas`, update the `.xlsm` macros with
  `python3 tools/excel/vba_project.py update math/GoldenFrameCollect.xlsm tools/excel/ProtoTools.bas`
  (no Excel needed), then `npm run export-config`, since the workbook's hash changes.
- Every data table in the workbook ends at its first blank row, so it can grow
  or shrink by adding or deleting rows. Keep it that way.
- The macro **Export Math Config** builds and checks the JSON (and the `.js`
  copy the offline page reads) itself, in VBA (no outside programs: the
  designer's laptop blocks them). Its table reading and checks copy
  `tools/export-config.ts` and `src/engine/config.ts`; change all three
  together. `Export Math Config.bat` and `Import Sim Results.bat` do the same
  jobs without macros; keep them working.
- The `.bat`, `.bas` and `.ps1` files must keep CRLF line endings
  (`.gitattributes` marks them `-text`).
- All award logic belongs in `src/engine/`; `web/` only animates engine events.
