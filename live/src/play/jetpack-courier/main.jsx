import { mountInstrument } from '../shell/instrument.jsx';
import { JetpackScene } from './JetpackScene.jsx';
import { create, step } from './core.mjs';

mountInstrument({
  slug: 'jetpack-courier', title: 'Jetpack Courier', accent: '#ffdb84',
  song: { index: 0, name: 'Ring Buoy Hop', file: 'ring-buoy-hop.live.json' },
  howTo: 'Hold to rise, release to drift down. Gather three stars to send a chord to the satellite.',
  keys: 'Hold Space to rise',
  stageLabel: 'A one-button orbital flight through golden stars',
  camera: { fov: 38, position: [0, 0, 11.62] },
  Scene: JetpackScene, create, step, voice: ['fm6', 'E.PIANO', { gainDb: -4, reverb: .28 }],
});
