import { mountInstrument } from '../shell/instrument.jsx';
import { LighthouseScene } from './LighthouseScene.jsx';
import { create, step } from './core.mjs';

mountInstrument({
  slug: 'lighthouse-keeper', title: 'Lighthouse Keeper', accent: '#ffe5a2',
  song: { index: 0, name: 'Storm Beacon', file: 'storm-beacon.live.json' },
  howTo: 'Sweep the light over a boat and linger until its lantern turns gold.',
  keys: 'Move or drag · ← → steer · Space to sound the horn',
  stageLabel: 'A beacon scans the waves for ships waiting in the moonlight.',
  voice: ['fm6', 'BRASS', { gainDb: -5, reverb: 0.48 }],
  camera: { fov: 43, position: [0, 4.65, 18], near: 0.1, far: 250 },
  Scene: LighthouseScene, create, step,
});
