import { mountInstrument } from '../shell/instrument.jsx';
import { StarlaneScene } from './StarlaneScene.jsx';
import { create, step } from './core.mjs';

mountInstrument({
  slug: 'starlane-pilot', title: 'Starlane Pilot', accent: '#a4f4ff',
  song: { index: 0, name: 'Starlane Run', file: 'starlane-run.live.json' },
  howTo: 'Steer through the rings in any order. Your flight traces a constellation and plays it back.',
  keys: 'Move or drag · Arrows steer',
  stageLabel: 'Free flight between glowing constellation stars',
  camera: { fov: 38, position: [0, 0, 11.62] },
  Scene: StarlaneScene, create, step, voice: ['fm6', 'BRASS', { gainDb: -6, reverb: .4 }],
});
