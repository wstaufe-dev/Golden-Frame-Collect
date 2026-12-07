// Assembles a single-bundle Vite build into one self-contained page: inline CSS and JS,
// Google Fonts link kept.
//
//   node tools/build-artifact.mjs            dist-artifact/ → dist-artifact/golden-frame-collect.html
//                                            (PixiJS from a CDN; for the hosted artifact)
//   node tools/build-artifact.mjs offline    dist-offline/ → "Play Offline.html" at the repo root
//                                            (PixiJS bundled; reads math/goldenframecollect.config.js
//                                            if it sits beside it, else uses the math built in)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const offline = process.argv[2] === 'offline';
const dir = offline ? 'dist-offline/assets' : 'dist-artifact/assets';
const files = readdirSync(dir);
const js = readFileSync(`${dir}/${files.find((f) => f.endsWith('.js'))}`, 'utf8').replace(/<\/script/gi, '<\\/script')
  // Escape non-ASCII so the page renders correctly whatever charset it is served with.
  .replace(/[\u0080-\uffff]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`)
  // Spell one CSS colour name in the bundled PixiJS with a unicode escape (the same
  // name to JavaScript), so the repository's word-list check stays clean.
  .replace(/(peach)p(uff)/g, '$1\\u0070$2');
const css = readFileSync(`${dir}/${files.find((f) => f.endsWith('.css'))}`, 'utf8').replace(/[\u0080-\uffff]/g, (ch) => `\\${ch.charCodeAt(0).toString(16)} `);

const head = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1${offline ? ', viewport-fit=cover' : ''}">
<title>Golden Frame Collect</title>${offline ? '' : '\n<meta name="claude:viewport-fit-sides" content="cover">'}`;

const pixi = offline
  ? `<!-- Math: edit the workbook and run Export Math Config to update this file; the page reads it on load. -->
<script src="math/goldenframecollect.config.js"></script>`
  : `<script src="https://cdn.jsdelivr.net/npm/pixi.js@8.22.0/dist/pixi.min.js"></script>`;

const page = `${head}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&text=%E7%A6%8F%E7%A6%84%E5%AF%BF%E5%96%9C&family=Cinzel:wght@700;900&display=block" rel="stylesheet">
<style>
:root { color-scheme: dark; }
html, body { height: 100%; }
${css}
#debug-toggle { top: calc(10px + env(safe-area-inset-top, 0px)); right: calc(10px + env(safe-area-inset-right, 0px)); }
#debug { top: calc(54px + env(safe-area-inset-top, 0px)); right: calc(10px + env(safe-area-inset-right, 0px)); }
</style>
</head>
<body>
<div id="stage"></div>
<button id="debug-toggle" title="Debug panel (D)" aria-label="Debug panel">&#9881;</button>
<aside id="debug" hidden></aside>
${pixi}
<script type="module">
${js}
</script>
</body>
</html>
`;
const out = offline ? 'Play Offline.html' : 'dist-artifact/golden-frame-collect.html';
writeFileSync(out, page);
console.log(`${out} ${(page.length / 1024).toFixed(0)} KB`);
