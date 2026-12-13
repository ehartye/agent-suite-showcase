import { existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The whole site: https://ehartye.github.io/agent-suite-showcase/ (the Pages workflow publishes dist/).
// The five Phaser pieces and the /play/ section (React Three Fiber) are pages of this one app: one pin file feeds
// public/vendor, the play pages reuse src/stage/audio.js and band.js, and CI builds and publishes one dist/.
const pages = [
  'index', 'lantern-choir/index', 'weather-engine/index', 'clockwork-orchestra/index', 'night-garden/index', 'orbit-song/index',
  'play/index', 'play/beat-check/index',
  'play/lighthouse-keeper/index', 'play/bell-foundry/index', 'play/marble-chime-run/index', 'play/kite-updraft/index', 'play/jetpack-courier/index', 'play/starlane-pilot/index',
].filter((p) => existsSync(`${p}.html`));

// The /play/ probe reports the versions it was built with, read from package.json so they cannot drift.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const PLAY_VERSIONS = {
  react: pkg.dependencies.react,
  'react-dom': pkg.dependencies['react-dom'],
  three: pkg.dependencies.three,
  '@react-three/fiber': pkg.dependencies['@react-three/fiber'],
  vite: pkg.devDependencies.vite,
};

export default defineConfig({
  base: '/agent-suite-showcase/',
  plugins: [react()],
  define: { __PLAY_VERSIONS__: JSON.stringify(PLAY_VERSIONS) },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      input: Object.fromEntries(pages.map((p) => [p.replace('/index', ''), `${p}.html`])),
      output: {
        manualChunks: (id) =>
          id.includes('node_modules/phaser')
            ? 'phaser'
            : /node_modules\/(three|@react-three|react|react-dom|scheduler|its-fine|zustand|suspend-react|react-reconciler|react-use-measure)\//.test(id.replaceAll('\\', '/'))
              ? 'r3f'
              : undefined,
      },
    },
  },
});
