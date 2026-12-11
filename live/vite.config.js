import { defineConfig } from 'vite';

// Served at https://ehartye.github.io/agent-suite-showcase/live/ (the Pages workflow copies dist/ there).
export default defineConfig({
  base: '/agent-suite-showcase/live/',
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', rollupOptions: { input: { spike: 'spike.html' } } },
});
