import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';

// The whole site: https://ehartye.github.io/agent-suite-showcase/ (the Pages workflow publishes dist/).
const pages = ['index', 'lantern-choir/index', 'weather-engine/index', 'clockwork-orchestra/index', 'night-garden/index', 'orbit-song/index'].filter((p) =>
  existsSync(`${p}.html`),
);
export default defineConfig({
  base: '/agent-suite-showcase/',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      input: Object.fromEntries(pages.map((p) => [p.replace('/index', ''), `${p}.html`])),
      output: { manualChunks: (id) => (id.includes('node_modules/phaser') ? 'phaser' : undefined) },
    },
  },
});
