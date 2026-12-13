// Kite Updraft's 3D view: 100% agent-meshes GLBs (kite, valley world with 4 wind-sock towers,
// and a fixed pool of 8 pulsing updraft gust rings reused across rounds with zero leaks).
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Model } from '../stage/Stage.jsx';
import { LANE_X } from './core.mjs';

const KITE_URL = `${import.meta.env.BASE_URL}models/kite-updraft-kite/model.glb`;
const WORLD_URL = `${import.meta.env.BASE_URL}models/kite-updraft-world/model.glb`;
const GUST_URL = `${import.meta.env.BASE_URL}models/kite-updraft-gust/model.glb`;

const KITE_NEED = ['sail', 'spars', 'bridle', 'tail_0', 'tail_1', 'tail_2', 'tail_3', 'tail_4'];
const WORLD_NEED = ['hills', 'tower_0', 'tower_1', 'tower_2', 'tower_3'];
const GUST_NEED = ['gust_outer', 'gust_inner'];

const GUST_POOL_SIZE = 8;
const LOOKAHEAD_SEC = 2.4;
const PAST_SEC = 0.25;
const KITE_Z = 1.6;
const KITE_BASE_Y = 4.6;

/** Pooled gust ring instances from kite-updraft-gust GLB, allocated once at mount and reused across restarts. */
function GustPool({ stage, onReady, poolRef }) {
  const gltf = useLoader(GLTFLoader, GUST_URL);
  const instances = useMemo(() => {
    for (const n of GUST_NEED) {
      if (!gltf.scene.getObjectByName(n)) {
        throw new Error(`model kite-updraft-gust (${GUST_URL}) has no node "${n}"`);
      }
    }
    const list = [];
    for (let i = 0; i < GUST_POOL_SIZE; i++) {
      const clone = gltf.scene.clone(true);
      clone.visible = false;
      list.push(clone);
    }
    return list;
  }, [gltf]);

  useEffect(() => {
    poolRef.current = instances;
    if (!stage.models.includes('kite-updraft-gust')) stage.models.push('kite-updraft-gust');
    onReady();
  }, [instances, stage, onReady, poolRef]);

  return (
    <group name="gust-pool">
      {instances.map((obj, i) => (
        <primitive key={i} object={obj} />
      ))}
    </group>
  );
}

export function KiteScene({ game, stage }) {
  const readyRef = useRef({ kite: false, world: false, gust: false });
  const kiteGroupRef = useRef(null);
  const tailsRef = useRef([]);
  const towersRef = useRef([]);
  const gustPoolRef = useRef([]);
  const kitePosRef = useRef({ x: LANE_X[1], y: KITE_BASE_Y, bank: 0 });

  const checkAssembled = useCallback(() => {
    const r = readyRef.current;
    if (r.kite && r.world && r.gust) game.markAssembled();
  }, [game]);

  const onKiteReady = useCallback(
    (scene) => {
      tailsRef.current = [0, 1, 2, 3, 4].map((i) => scene.getObjectByName(`tail_${i}`));
      readyRef.current.kite = true;
      checkAssembled();
    },
    [checkAssembled],
  );

  const onWorldReady = useCallback(
    (scene) => {
      towersRef.current = [0, 1, 2, 3].map((i) => scene.getObjectByName(`tower_${i}`));
      readyRef.current.world = true;
      checkAssembled();
    },
    [checkAssembled],
  );

  const onGustReady = useCallback(() => {
    readyRef.current.gust = true;
    checkAssembled();
  }, [checkAssembled]);

  useFrame((state, delta) => {
    game.audio?.pump();
    const dt = Math.min(delta, 0.1);
    const now = game.heardNow();
    const tWall = performance.now() / 1000;
    const reduced = stage.reducedMotion;

    const beat = game.band?.score && now != null ? game.band.beatAt(now) : 0;
    const phase = beat - Math.floor(beat);
    const beatPulse = game.state === 'playing' || game.state === 'paused' ? Math.exp(-phase * 5) : 0.25;

    // 1. Steer kite smoothly toward activeLane & altitude; sway articulated tail_0..4 in the wind.
    const targetX = LANE_X[game.flight.activeLane] ?? 0;
    const boostFlash = game.view.flashAt != null && now != null ? Math.exp(-Math.max(0, now - game.view.flashAt) * 6) * game.view.flashGain : 0;
    const targetY = KITE_BASE_Y + Math.min(2.4, game.flight.altitude * 0.04) + boostFlash * 0.55;
    const kp = kitePosRef.current;
    const lerp = Math.min(1, dt * 14);
    const dx = targetX - kp.x;
    kp.x += dx * lerp;
    kp.y += (targetY - kp.y) * Math.min(1, dt * 8);
    const targetBank = reduced ? 0 : Math.max(-0.42, Math.min(0.42, -dx * 0.22));
    kp.bank += (targetBank - kp.bank) * Math.min(1, dt * 12);

    if (kiteGroupRef.current) {
      const bob = reduced ? 0 : Math.sin(tWall * 2.4) * 0.12 + beatPulse * 0.14;
      kiteGroupRef.current.position.set(kp.x, kp.y + bob, KITE_Z);
      kiteGroupRef.current.rotation.set(0.18 + boostFlash * 0.15, 0, kp.bank);
    }

    const tails = tailsRef.current;
    const swayAmp = reduced ? 0.04 : 0.26 + beatPulse * 0.12;
    for (let i = 0; i < tails.length; i++) {
      const tail = tails[i];
      if (!tail) continue;
      const lag = i * 0.65;
      tail.rotation.z = Math.sin(tWall * 4.5 - lag) * swayAmp * (1 + i * 0.15) - kp.bank * 0.35;
      tail.rotation.x = Math.cos(tWall * 3.2 - lag) * swayAmp * 0.45;
    }

    // 2. Pulse wind-sock towers slightly on the beat.
    const towers = towersRef.current;
    for (let i = 0; i < towers.length; i++) {
      const tower = towers[i];
      if (!tower) continue;
      const active = i === game.flight.activeLane ? 1.06 : 1.0;
      const s = active + beatPulse * 0.03;
      tower.scale.set(s, 1 + beatPulse * 0.02, s);
    }

    // 3. Position pooled gust rings for upcoming targets on the audio clock.
    const pool = gustPoolRef.current;
    const targets = game.targets;
    let used = 0;
    if (now != null && (game.state === 'playing' || game.state === 'paused') && targets.length) {
      for (let i = 0; i < targets.length && used < pool.length; i++) {
        const tgt = targets[i];
        const rem = tgt.time - now;
        if (rem < -PAST_SEC) continue;
        if (rem > LOOKAHEAD_SEC) break;
        const ring = pool[used++];
        const frac = 1 - rem / LOOKAHEAD_SEC; // 0 when entering, 1 on the beat
        const lane = tgt.meta?.lane ?? 0;
        const x = LANE_X[lane] ?? 0;
        const y = 0.8 + frac * (kp.y - 0.8);
        const z = -4.2 + frac * (KITE_Z + 4.2);
        ring.visible = true;
        ring.position.set(x, y, z);
        ring.rotation.y = reduced ? 0 : tWall * 2.2 + i;
        const pulseScale = (tgt.meta?.downbeat ? 1.12 : 0.96) * (0.65 + 0.45 * Math.min(1.15, Math.max(0, frac)));
        ring.scale.setScalar(pulseScale);
      }
    }
    for (let i = used; i < pool.length; i++) {
      if (pool[i]) pool[i].visible = false;
    }

    // 4. Gentle camera framing (steady under reduced motion).
    const cam = state.camera;
    const camX = reduced ? 0 : kp.x * 0.14 + Math.sin(tWall * 0.45) * 0.45;
    const camY = reduced ? 6.2 : 6.2 + Math.cos(tWall * 0.35) * 0.16;
    cam.position.set(camX, camY, 13.8);
    cam.lookAt(camX * 0.4, 4.4, -1.5);
  });

  return (
    <>
      <color attach="background" args={['#6ec3f0']} />
      <fog attach="fog" args={['#8fd3f6', 18, 65]} />
      <hemisphereLight args={['#dff4ff', '#4b7a42', 1.15]} />
      <directionalLight position={[8, 14, 10]} intensity={1.7} color="#fff3d6" />
      <directionalLight position={[-10, 6, -6]} intensity={0.55} color="#a9e2ff" />
      <Model url={WORLD_URL} name="kite-updraft-world" need={WORLD_NEED} stage={stage} onReady={onWorldReady} />
      <group ref={kiteGroupRef} position={[LANE_X[1], KITE_BASE_Y, KITE_Z]}>
        <Model url={KITE_URL} name="kite-updraft-kite" need={KITE_NEED} stage={stage} onReady={onKiteReady} />
      </group>
      <GustPool stage={stage} onReady={onGustReady} poolRef={gustPoolRef} />
    </>
  );
}
