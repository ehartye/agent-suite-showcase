// Beat Check's view: the lighthouse from agent-meshes on its rock at night. Its lamp pulses on every beat of the
// song (read from the audio clock, not frames) and flashes when a tap lands. The camera circles slowly, and holds
// still under reduced motion. Views only read the game and mutate three.js objects; no React state per frame.
import { useCallback } from 'react';
import { useFrame } from '@react-three/fiber';
import { Model } from '../stage/Stage.jsx';

const LIGHTHOUSE = `${import.meta.env.BASE_URL}models/lighthouse/model.glb`;
const NEED = ['tower', 'lamp', 'lantern-glass', 'socket_beam'];
const ORBIT = { radius: 13, height: 3.4, speed: 0.05, look: [0, 2.6, 0], still: Math.PI * 0.18 };

export function BeatScene({ game, stage }) {
  const onReady = useCallback(
    (scene) => {
      const lamp = scene.getObjectByName('lamp');
      game.view.lamp = lamp;
      game.view.baseGlow = lamp.material.emissiveIntensity;
      game.markAssembled();
    },
    [game, stage],
  );

  useFrame((state) => {
    game.audio?.pump();
    const v = game.view;
    const now = game.heardNow();
    // Beat pulse and hit flash, both on the audio clock (a paused song holds them where they are).
    if (v.lamp && now != null) {
      const beat = game.band?.score ? game.band.beatAt(now) : 0;
      const phase = beat - Math.floor(beat);
      const pulse = game.state === 'playing' || game.state === 'paused' ? Math.exp(-phase * 5) : 0.2;
      const flash = v.flashAt != null ? Math.exp(-Math.max(0, now - v.flashAt) * 7) * v.flashGain : 0;
      v.lamp.material.emissiveIntensity = v.baseGlow * (0.35 + 0.45 * pulse + flash);
    }
    const cam = state.camera;
    const a = stage.reducedMotion ? ORBIT.still : ORBIT.still + (performance.now() / 1000) * ORBIT.speed;
    cam.position.set(Math.sin(a) * ORBIT.radius, ORBIT.height, Math.cos(a) * ORBIT.radius);
    cam.lookAt(...ORBIT.look);
  });

  return (
    <>
      <color attach="background" args={['#0b1226']} />
      <fog attach="fog" args={['#0b1226', 20, 70]} />
      <hemisphereLight args={['#9fb4ff', '#1a1410', 0.9]} />
      <directionalLight position={[-6, 10, 5]} intensity={1.6} color="#d6ddff" />
      <pointLight position={[0, 4.9, 0]} intensity={8} distance={14} color="#ffd36a" />
      <Model url={LIGHTHOUSE} name="lighthouse" need={NEED} stage={stage} onReady={onReady} />
    </>
  );
}
