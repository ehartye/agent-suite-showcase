// Jetpack Courier's 3D stage: 100% agent-meshes GLBs (rigged spacewalker, ringed planet, and a fixed pool of 8
// orbital beacon buoys reused across restarts). Drives ONE THREE.AnimationMixer on the spacewalker and updates
// live world bone transforms for the probe. No raw Three.js geometries in JSX; no React state per frame.
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Model } from '../stage/Stage.jsx';

const BASE = import.meta.env.BASE_URL;
const WALKER_URL = `${BASE}models/jetpack-courier-walker/model.glb`;
const PLANET_URL = `${BASE}models/jetpack-courier-planet/model.glb`;
const BUOY_URL = `${BASE}models/jetpack-courier-buoy/model.glb`;

const WALKER_NEED = ['root', 'hips', 'spine', 'head', 'arm_l', 'arm_r', 'thigh_l', 'shin_l', 'thigh_r', 'shin_r'];
const PLANET_NEED = ['planet', 'planet_ring', 'orbital_marker_0', 'orbital_marker_1'];
const BUOY_NEED = ['buoy_hull', 'landing_pad', 'solar_wings', 'beacon_lamp'];

const BUOY_POOL_SIZE = 8;
const LANE_X = [-3.3, -1.1, 1.1, 3.3];
const BEAT_Z_SPACING = 3.2;
const WALKER_Z = 2.6;
const WALKER_BASE_Y = 0.55;
const HOP_DURATION = 0.28;

const tmpPos = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();

function BuoyPool({ game, stage, onPoolReady }) {
  const gltf = useLoader(GLTFLoader, BUOY_URL);

  const pool = useMemo(() => {
    for (const n of BUOY_NEED) {
      if (!gltf.scene.getObjectByName(n)) {
        throw new Error(`model jetpack-courier-buoy (${BUOY_URL}) has no node "${n}"`);
      }
    }
    const items = [];
    for (let i = 0; i < BUOY_POOL_SIZE; i++) {
      const root = gltf.scene.clone(true);
      const lamp = root.getObjectByName('beacon_lamp');
      let baseGlow = 1.2;
      let ownedMat = null;
      if (lamp && lamp.material) {
        ownedMat = lamp.material.clone();
        lamp.material = ownedMat;
        baseGlow = ownedMat.emissiveIntensity ?? 1.2;
      }
      root.visible = false;
      items.push({ root, lamp, ownedMat, baseGlow });
    }
    return items;
  }, [gltf]);

  useEffect(() => {
    if (!stage.models.includes('jetpack-courier-buoy')) stage.models.push('jetpack-courier-buoy');
    game.view.buoys = pool;
    onPoolReady();
    return () => {
      for (const item of pool) item.ownedMat?.dispose();
    };
  }, [pool, game, stage, onPoolReady]);

  return (
    <group name="buoy-pool">
      {pool.map((item, i) => (
        <primitive key={i} object={item.root} />
      ))}
    </group>
  );
}

export function JetpackScene({ game, stage }) {
  const readyRef = useRef({ walker: false, planet: false, buoys: false });
  const mixerRef = useRef(null);
  const actionsRef = useRef({});
  const activeClipRef = useRef('float_idle');
  const armBoneRef = useRef(null);
  const walkerGroupRef = useRef(null);
  const planetRootRef = useRef(null);

  const checkAssembled = useCallback(() => {
    const r = readyRef.current;
    if (r.walker && r.planet && r.buoys) game.markAssembled();
  }, [game]);

  const onPlanetReady = useCallback(
    (scene) => {
      planetRootRef.current = scene;
      readyRef.current.planet = true;
      checkAssembled();
    },
    [checkAssembled],
  );

  const onPoolReady = useCallback(() => {
    readyRef.current.buoys = true;
    checkAssembled();
  }, [checkAssembled]);

  const onWalkerReady = useCallback(
    (scene, gltf) => {
      const mixer = new THREE.AnimationMixer(scene);
      const actions = {};
      const clipNames = [];
      for (const clip of gltf.animations ?? []) {
        const action = mixer.clipAction(clip);
        actions[clip.name] = action;
        clipNames.push(clip.name);
      }
      if (actions.float_idle) {
        actions.float_idle.setLoop(THREE.LoopRepeat, Infinity);
        actions.float_idle.play();
        activeClipRef.current = 'float_idle';
      }
      if (actions.thrust_hop) {
        actions.thrust_hop.setLoop(THREE.LoopOnce, 1);
        actions.thrust_hop.clampWhenFinished = false;
      }
      if (actions.land_brace) {
        actions.land_brace.setLoop(THREE.LoopOnce, 1);
        actions.land_brace.clampWhenFinished = false;
      }

      mixer.addEventListener('finished', (ev) => {
        const finishedName = ev.action?.getClip?.()?.name;
        if (finishedName && finishedName !== 'float_idle' && actions.float_idle) {
          actions.float_idle.reset().fadeIn(0.12).play();
          activeClipRef.current = 'float_idle';
        }
      });

      mixerRef.current = mixer;
      actionsRef.current = actions;
      armBoneRef.current = scene.getObjectByName('arm_r') ?? null;

      const triggerClip = (name) => {
        const next = actions[name];
        if (!next) return;
        const prev = actions[activeClipRef.current];
        if (prev && prev !== next) prev.fadeOut(0.08);
        next.reset().fadeIn(0.06).play();
        activeClipRef.current = name;
      };

      game.view.triggerClip = triggerClip;
      game.view.clips = clipNames;
      game.rig = {
        model: 'jetpack-courier-walker',
        clips: clipNames,
        activeClip: activeClipRef.current,
        bone: 'arm_r',
        bonePos: [0, 0, 0],
        boneQuat: [0, 0, 0, 1],
      };

      readyRef.current.walker = true;
      checkAssembled();
    },
    [game, checkAssembled],
  );

  useEffect(() => {
    return () => {
      if (mixerRef.current) {
        mixerRef.current.stopAllAction();
        mixerRef.current = null;
      }
    };
  }, []);

  useFrame((state, delta) => {
    game.audio?.pump();
    const dt = Math.min(delta, 0.1);
    const paused = game.state === 'paused';

    // 1. Advance skeletal animation mixer (paused when game is paused)
    if (mixerRef.current && !paused) {
      mixerRef.current.update(dt);
    }

    // 2. Walker hop arc & touchdown trigger
    const v = game.view;
    const wg = walkerGroupRef.current;
    if (wg) {
      const targetX = LANE_X[game.stats.activeLane] ?? 0;
      if (!paused) {
        if (v.hopT < 1) {
          v.hopT = Math.min(1, v.hopT + dt / HOP_DURATION);
          const ease = 1 - (1 - v.hopT) * (1 - v.hopT);
          v.walkerX = THREE.MathUtils.lerp(v.hopFromX, v.hopToX, ease);
          const arc = Math.sin(v.hopT * Math.PI) * 1.15;
          wg.position.set(v.walkerX, WALKER_BASE_Y + arc, WALKER_Z);
          wg.rotation.z = -(v.hopToX - v.hopFromX) * 0.08 * Math.sin(v.hopT * Math.PI);
          if (v.hopT >= 1 && !v.landed) {
            v.landed = true;
            v.triggerClip?.('land_brace');
          }
        } else {
          v.walkerX = THREE.MathUtils.lerp(v.walkerX, targetX, Math.min(1, dt * 12));
          const bob = stage.reducedMotion ? 0 : Math.sin(state.clock.elapsedTime * 2.4) * 0.08;
          wg.position.set(v.walkerX, WALKER_BASE_Y + bob, WALKER_Z);
          wg.rotation.z = THREE.MathUtils.lerp(wg.rotation.z, 0, Math.min(1, dt * 10));
        }
      }
    }

    // 3. Read live world bone transform of arm_r for the probe
    if (armBoneRef.current && game.rig) {
      armBoneRef.current.getWorldPosition(tmpPos);
      armBoneRef.current.getWorldQuaternion(tmpQuat);
      game.rig = {
        model: 'jetpack-courier-walker',
        clips: v.clips ?? [],
        activeClip: activeClipRef.current,
        bone: 'arm_r',
        bonePos: [+tmpPos.x.toFixed(4), +tmpPos.y.toFixed(4), +tmpPos.z.toFixed(4)],
        boneQuat: [+tmpQuat.x.toFixed(4), +tmpQuat.y.toFixed(4), +tmpQuat.z.toFixed(4), +tmpQuat.w.toFixed(4)],
      };
    }

    // 4. Scroll pooled orbital buoys on the audio clock
    const buoys = v.buoys;
    if (buoys && buoys.length) {
      const now = game.heardNow();
      const beat = game.band?.score && now != null ? game.band.beatAt(now) : 0;
      const phase = beat - Math.floor(beat);
      const pulse = game.state === 'playing' || game.state === 'paused' ? Math.exp(-phase * 5) : 0.25;
      const targets = game.targets;

      if (targets.length && (game.state === 'playing' || game.state === 'paused')) {
        // Find first target still visible (up to 1.5 beats behind the walker)
        let firstIdx = 0;
        while (firstIdx < targets.length && targets[firstIdx].beat < beat - 1.5) firstIdx++;

        for (let i = 0; i < buoys.length; i++) {
          const item = buoys[i];
          const t = targets[firstIdx + i];
          if (!t) {
            item.root.visible = false;
            continue;
          }
          const deltaBeats = t.beat - beat;
          if (deltaBeats > 7.5) {
            item.root.visible = false;
            continue;
          }
          item.root.visible = true;
          const x = LANE_X[t.lane] ?? 0;
          const z = WALKER_Z - deltaBeats * BEAT_Z_SPACING;
          item.root.position.set(x, -0.35, z);
          if (item.ownedMat) {
            const isLit = v.litTargets.has(t.id);
            item.ownedMat.emissiveIntensity = isLit
              ? item.baseGlow * 2.6
              : item.baseGlow * (0.4 + 0.7 * pulse);
          }
        }
      } else {
        // Title/ended showcase: arrange 4 buoys in a neat orbital row in front of the walker
        for (let i = 0; i < buoys.length; i++) {
          const item = buoys[i];
          if (i < 4) {
            item.root.visible = true;
            item.root.position.set(LANE_X[i], -0.35, WALKER_Z - 2.6 - (i % 2) * 1.4);
            if (item.ownedMat) item.ownedMat.emissiveIntensity = item.baseGlow * (0.5 + 0.4 * pulse);
          } else {
            item.root.visible = false;
          }
        }
      }
    }

    // 5. Gently rotate the ringed planet below and sway camera when motion is allowed
    if (planetRootRef.current && !paused && !stage.reducedMotion) {
      planetRootRef.current.rotation.y += dt * 0.04;
    }
    const cam = state.camera;
    if (!cam.userData.basePos) cam.userData.basePos = cam.position.clone();
    const base = cam.userData.basePos;
    if (stage.reducedMotion) {
      cam.position.copy(base);
    } else {
      const tWall = performance.now() / 1000;
      cam.position.set(base.x + Math.sin(tWall * 0.45) * 0.45, base.y + Math.cos(tWall * 0.35) * 0.16, base.z);
    }
  });

  return (
    <>
      <color attach="background" args={['#070b18']} />
      <fog attach="fog" args={['#070b18', 22, 75]} />
      <hemisphereLight args={['#a9d6ff', '#161028', 0.95]} />
      <directionalLight position={[-6, 11, 7]} intensity={1.7} color="#e2f1ff" />
      <pointLight position={[0, 3.5, 4.5]} intensity={6} distance={16} color="#6ce5ff" />

      <group position={[0, -7.2, -16]} scale={3.6} rotation={[0.18, 0.25, -0.12]}>
        <Model url={PLANET_URL} name="jetpack-courier-planet" need={PLANET_NEED} stage={stage} onReady={onPlanetReady} />
      </group>

      <group ref={walkerGroupRef} position={[LANE_X[0], WALKER_BASE_Y, WALKER_Z]} rotation={[0, Math.PI, 0]}>
        <Model url={WALKER_URL} name="jetpack-courier-walker" need={WALKER_NEED} stage={stage} onReady={onWalkerReady} />
      </group>

      <BuoyPool game={game} stage={stage} onPoolReady={onPoolReady} />
    </>
  );
}
