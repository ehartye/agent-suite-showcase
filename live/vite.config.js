import { defineConfig } from 'vite';

// Served at https://ehartye.github.io/agent-suite-showcase/live/ (the Pages workflow copies dist/ there).
const pages = ['index', 'lantern-choir/index', 'spike'];
export default defineConfig({
  base: '/agent-suite-showcase/live/',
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
