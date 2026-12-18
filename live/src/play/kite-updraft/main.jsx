import { mountInstrument } from '../shell/instrument.jsx';
import { KiteScene } from './KiteScene.jsx';
import { create, step } from './core.mjs';

mountInstrument({
  slug: 'kite-updraft', title: 'Kite Updraft', accent: '#ffe4a3',
  song: { index: 0, name: 'Paper Updraft', file: 'paper-updraft.live.json' },
  howTo: 'Draw a melody in the sky. Fly higher for brighter notes, or hold to weave a loop.',
  keys: 'Drag or use arrows · Hold Space for wind',
  stageLabel: 'A painted silk kite trailing ribbons in the warm air above a mountain meadow.',
  voice: ['fm6', 'E.PIANO', { gainDb: -3, reverb: 0.5, delay: 0.25 }],
  camera: { fov: 43, position: [0, 8, 15], near: 0.1, far: 220 },
  Scene: KiteScene, create, step,
});
