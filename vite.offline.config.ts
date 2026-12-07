import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config.ts';

// Single-bundle build for the offline page: PixiJS is bundled in, so the page
// needs no network (fonts fall back to local ones when offline).
export default mergeConfig(base, defineConfig({
  build: {
    outDir: '../dist-offline',
    emptyOutDir: true,
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
}));
