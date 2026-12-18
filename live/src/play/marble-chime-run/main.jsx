import { mountInstrument } from '../shell/instrument.jsx';
import { MarbleScene } from './MarbleScene.jsx';
import { create, step } from './core.mjs';

mountInstrument({
  slug: 'marble-chime-run', title: 'Marble Chime Run', accent: '#81ffe3',
  song: { index: 0, name: 'Pegboard Chimes', file: 'pegboard-chimes.live.json' },
  howTo: 'Tap a chime to tilt it. Route the falling pearls through all sixteen chimes.',
  keys: 'Arrows choose · Space tilts',
  stageLabel: 'A cascade of four rows of tilting chimes',
  camera: { fov: 38, position: [0, 2.86, 10] },
  Scene: MarbleScene, create, step, voice: ['fm6', 'E.PIANO', { gainDb: -3, reverb: .42 }],
});
