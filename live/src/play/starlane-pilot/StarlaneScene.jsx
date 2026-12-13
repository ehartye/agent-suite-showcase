// Starlane Pilot's 3D view: 100% agent-meshes GLBs (zero raw Three.js geometries in JSX).
// Drives the rigged starfighter+pilot AnimationMixer (`fly_idle`, `bank_turn`, `barrel_roll`) and a fixed pool of 8
// gate rings that stream down the 4-lane starlane on the audio clock.
import { useCallback, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Model } from '../stage/Stage.jsx';

const SHIP_URL = `${import.meta.env.BASE_URL}models/starlane-pilot-ship/model.glb`;
const SHIP_NEED = ['root', 'ship_body', 'pilot_spine', 'pilot_head', 'pilot_arm_l', 'pilot_arm_r', 'fuselage', 'wings', 'canopy'];

const RING_URL = `${import.meta.env.BASE_URL}models/starlane-pilot-ring/model.glb`;
const RING_NEED = ['ring_frame', 'ring_glow', 'accent_frame', 'accent_glow', 'accent_fins', 'pylon'];

const LANE_X = [-3.6, -1.2, 1.2, 3.6];
const POOL_SIZE = 8;
const RING_SPEED = 18;
const RING_MIN_Z = -60;
const RING_MAX_Z = 8;

const tmpPos = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();

function setRingAccent(entry, accent) {
  if (entry.accent === accent) return;
  entry.accent = accent;
  entry.stdFrame.visible = !accent;
  entry.stdGlow.visible = !accent;
  entry.accFrame.visible = accent;
  entry.accGlow.visible = accent;
  entry.accFins.visible = accent;
}

export function StarlaneScene({ game, stage }) {
  const shipGroupRef = useRef(null);
  const poolGroupRef = useRef(null);
  const poolRef = useRef([]);
  const readyRef = useRef({ ship: false, ring: false });

  const checkAssembled = useCallback(() => {
    if (readyRef.current.ship && readyRef.current.ring) game.markAssembled();
  }, [game]);

  const onShipReady = useCallback(
    (scene, gltf) => {
      if (game.view.mixer) return;
      const mixer = new THREE.AnimationMixer(scene);
      const actions = {};
      const clipNames = [];
      for (const clip of gltf.animations) {
        clipNames.push(clip.name);
        const action = mixer.clipAction(clip);
        if (clip.name === 'fly_idle') {
          action.setLoop(THREE.LoopRepeat, Infinity);
        } else {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = false;
        }
        actions[clip.name] = action;
      }

      if (actions.fly_idle) {
        actions.fly_idle.play();
        game.view.activeClip = 'fly_idle';
      }

      mixer.addEventListener('finished', (ev) => {
        if (ev.action !== actions.fly_idle && actions.fly_idle) {
          actions.fly_idle.reset().fadeIn(0.15).play();
          game.view.activeClip = 'fly_idle';
        }
      });

      game.view.mixer = mixer;
      game.view.actions = actions;
      game.view.clips = clipNames;
      game.view.pilotHead = scene.getObjectByName('pilot_head');
      game.view.triggerClip = (name) => {
        const next = actions[name];
        if (!next) return;
        for (const [k, act] of Object.entries(actions)) {
          if (k !== name) act.fadeOut(0.1);
        }
        next.reset().fadeIn(0.08).play();
        game.view.activeClip = name;
      };

      readyRef.current.ship = true;
      checkAssembled();
    },
    [game, checkAssembled],
  );

  const onRingReady = useCallback(
    (scene) => {
      if (poolRef.current.length || !poolGroupRef.current) return;
      for (let i = 0; i < POOL_SIZE; i++) {
        const clone = scene.clone(true);
        clone.visible = false;
        const stdFrame = clone.getObjectByName('ring_frame');
        const stdGlow = clone.getObjectByName('ring_glow');
        const accFrame = clone.getObjectByName('accent_frame');
        const accGlow = clone.getObjectByName('accent_glow');
        const accFins = clone.getObjectByName('accent_fins');
        const entry = {
          root: clone,
          stdFrame,
          stdGlow,
          accFrame,
          accGlow,
          accFins,
          accent: null,
        };
        setRingAccent(entry, i % 4 === 0);
        poolGroupRef.current.add(clone);
        poolRef.current.push(entry);
      }
      readyRef.current.ring = true;
      checkAssembled();
    },
    [checkAssembled],
  );

  useFrame((state, delta) => {
    game.audio?.pump();
    const v = game.view;
    const dt = Math.min(delta, 0.1);

    // 1. Advance skeletal animation (paused when game is paused)
    if (v.mixer && game.state !== 'paused') {
      v.mixer.update(dt);
    }

    // 2. Smoothly fly ship to active lane
    if (shipGroupRef.current) {
      const targetX = LANE_X[game.stats.activeLane] ?? LANE_X[1];
      const curX = shipGroupRef.current.position.x;
      const dx = targetX - curX;
      shipGroupRef.current.position.x = stage.reducedMotion ? targetX : curX + dx * Math.min(1, dt * 14);
      shipGroupRef.current.rotation.z = stage.reducedMotion ? 0 : THREE.MathUtils.clamp(-dx * 0.22, -0.45, 0.45);
    }

    // 3. Export live world transform of pilot_head bone for the probe
    if (v.pilotHead) {
      v.pilotHead.updateWorldMatrix(true, false);
      v.pilotHead.getWorldPosition(tmpPos);
      v.pilotHead.getWorldQuaternion(tmpQuat);
      v.bonePos[0] = +tmpPos.x.toFixed(4);
      v.bonePos[1] = +tmpPos.y.toFixed(4);
      v.bonePos[2] = +tmpPos.z.toFixed(4);
      v.boneQuat[0] = +tmpQuat.x.toFixed(4);
      v.boneQuat[1] = +tmpQuat.y.toFixed(4);
      v.boneQuat[2] = +tmpQuat.z.toFixed(4);
      v.boneQuat[3] = +tmpQuat.w.toFixed(4);
    }

    // 4. Update pooled gate rings on the audio clock
    const pool = poolRef.current;
    if (pool.length) {
      const now = game.heardNow();
      const beat = game.band?.score && now != null ? game.band.beatAt(now) : 0;
      const phase = beat - Math.floor(beat);
      const pulse = game.state === 'playing' || game.state === 'paused' ? 0.65 + 0.65 * Math.exp(-phase * 5) : 0.7;

      if ((game.state === 'playing' || game.state === 'paused') && now != null && game.targets.length) {
        let used = 0;
        for (let i = 0; i < game.targets.length && used < pool.length; i++) {
          const t = game.targets[i];
          const z = -(t.time - now) * RING_SPEED;
          if (z < RING_MIN_Z || z > RING_MAX_Z) continue;
          const entry = pool[used++];
          entry.root.visible = true;
          entry.root.position.set(LANE_X[t.meta.lane], 0, z);
          setRingAccent(entry, t.meta.accent);
          const scale = 1 + (pulse - 0.65) * 0.06;
          entry.root.scale.setScalar(scale);
        }
        for (let i = used; i < pool.length; i++) pool[i].root.visible = false;
      } else {
        // Title / ended: display a welcoming corridor of rings ahead
        for (let i = 0; i < pool.length; i++) {
          const entry = pool[i];
          entry.root.visible = true;
          entry.root.position.set(LANE_X[i % 4], 0, -8 - i * 7);
          entry.root.scale.setScalar(1);
          setRingAccent(entry, i % 4 === 0);
        }
      }
    }

    // 5. Follow-cam behind the starfighter (gentle idle sway unless reduced motion)
    const cam = state.camera;
    const shipX = shipGroupRef.current ? shipGroupRef.current.position.x : 0;
    const tWall = performance.now() / 1000;
    const camX = stage.reducedMotion ? 0 : shipX * 0.35 + Math.sin(tWall * 0.5) * 0.4;
    const camY = stage.reducedMotion ? 3.6 : 3.6 + Math.cos(tWall * 0.38) * 0.15;
    cam.position.set(camX, camY, 8.8);
    cam.lookAt(shipX * 0.25, 0.5, -12);
  });

  return (
    <>
      <color attach="background" args={['#060b1a']} />
      <fog attach="fog" args={['#060b1a', 26, 78]} />
      <hemisphereLight args={['#8ec8ff', '#101426', 0.95]} />
      <directionalLight position={[-6, 12, 8]} intensity={1.7} color="#dcebff" />
      <pointLight position={[0, 4, -8]} intensity={10} distance={28} color="#38e8ff" />
      <pointLight position={[0, 2, 4]} intensity={6} distance={16} color="#ffaa44" />

      <group ref={shipGroupRef} position={[LANE_X[1], 0, 0]} rotation={[0, Math.PI, 0]}>
        <Model url={SHIP_URL} name="starlane-pilot-ship" need={SHIP_NEED} stage={stage} onReady={onShipReady} />
      </group>

      {/* Template ring (hidden) + pooled 8 instances */}
      <Model url={RING_URL} name="starlane-pilot-ring" need={RING_NEED} stage={stage} onReady={onRingReady} visible={false} />
      <group ref={poolGroupRef} />
    </>
  );
}
