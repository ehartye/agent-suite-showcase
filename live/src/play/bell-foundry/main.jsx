import { mountInstrument } from '../shell/instrument.jsx';
import { FoundryScene } from './FoundryScene.jsx';
import { create, step } from './core.mjs';

mountInstrument({
  slug: 'bell-foundry', title: 'Bell Foundry', accent: '#ffd684',
  song: { index: 0, name: 'Foundry Carillon', file: 'foundry-carillon.live.json' },
  howTo: 'Sweep across the bells to record a loop. Tap a glowing bead below to erase its note.',
  keys: 'Arrows aim · Space rings or erases',
  stageLabel: 'Clockwork carillon with eight recording beads',
  camera: { fov: 38, position: [0, 1.7, 7] },
  Scene: FoundryScene, create, step, voice: ['fm6', 'TUBULAR', { gainDb: -5, reverb: .32 }],
});
