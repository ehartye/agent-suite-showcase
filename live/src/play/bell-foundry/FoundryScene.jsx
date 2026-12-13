// Bell Foundry's 3D view: 100% agent-meshes GLBs (zero raw Three.js geometries).
// The rigged automaton plays `idle` by default and triggers `strike_left` (bells 0-1) or `strike_right` (bells 2-3)
// on call phrases and player answers. Each bell, clapper, and emissive halo reacts on the audio clock.
import { useCallback, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Model } from '../stage/Stage.jsx';

const AUTOMATON_URL = `${import.meta.env.BASE_URL}models/bell-foundry-automaton/model.glb`;
const RACK_URL = `${import.meta.env.BASE_URL}models/bell-foundry-rack/model.glb`;

const AUTOMATON_NEED = ['root', 'torso', 'head', 'upper_arm_l', 'forearm_l', 'upper_arm_r', 'forearm_r'];
const RACK_NEED = [
  'plinth',
  'arch',
  'bell_0',
  'bell_1',
  'bell_2',
  'bell_3',
  'clapper_0',
  'clapper_1',
  'clapper_2',
  'clapper_3',
  'halo_0',
  'halo_1',
  'halo_2',
  'halo_3',
];

const ORBIT = { radius: 9.2, height: 3.1, speed: 0.04, look: [0, 1.9, 0], still: 0.14 };
const tmpPos = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();

export function FoundryScene({ game, stage }) {
  const readyRef = useRef({ automaton: false, rack: false });

  const checkAssembled = useCallback(() => {
    if (readyRef.current.automaton && readyRef.current.rack) {
      game.markAssembled();
    }
  }, [game]);

  const onAutomatonReady = useCallback(
    (scene, gltf) => {
      const v = game.view;
      if (!v.mixer) {
        const mixer = new THREE.AnimationMixer(scene);
        const actions = {};
        const clipNames = [];
        for (const clip of gltf.animations ?? []) {
          clipNames.push(clip.name);
          const action = mixer.clipAction(clip);
          if (clip.name === 'idle') {
            action.setLoop(THREE.LoopRepeat, Infinity);
          } else {
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = false;
          }
          actions[clip.name] = action;
        }
        v.mixer = mixer;
        v.actions = actions;
        v.bone = scene.getObjectByName('forearm_r') ?? null;

        game.rig.clips = clipNames;
        game.rig.activeClip = actions.idle ? 'idle' : (clipNames[0] ?? null);
        actions.idle?.reset().play();

        mixer.addEventListener('finished', (e) => {
          const name = e.action?.getClip()?.name;
          if (name && name !== 'idle' && actions.idle) {
            actions.idle.reset().fadeIn(0.12).play();
            game.rig.activeClip = 'idle';
          }
        });

        v.triggerStrike = (bell) => {
          const clipName = bell <= 1 ? 'strike_left' : 'strike_right';
          const act = actions[clipName];
          if (!act) return;
          for (const [k, other] of Object.entries(actions)) {
            if (k !== clipName && k !== 'idle') other.stop();
          }
          act.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(0.04).play();
          game.rig.activeClip = clipName;
        };
      }
      readyRef.current.automaton = true;
      checkAssembled();
    },
    [game, checkAssembled],
  );

  const onRackReady = useCallback(
    (scene) => {
      const v = game.view;
      v.bells = [0, 1, 2, 3].map((i) => scene.getObjectByName(`bell_${i}`));
      v.clappers = [0, 1, 2, 3].map((i) => scene.getObjectByName(`clapper_${i}`));
      v.halos = [0, 1, 2, 3].map((i) => scene.getObjectByName(`halo_${i}`));
      v.haloBase = v.halos.map((h) => (h?.material?.emissiveIntensity ?? 1));
      readyRef.current.rack = true;
      checkAssembled();
    },
    [game, checkAssembled],
  );

  useFrame((state, delta) => {
    game.audio?.pump();
    const v = game.view;

    // Advance skeletal animation mixer (paused when game is paused)
    if (v.mixer && game.state !== 'paused') {
      v.mixer.update(Math.min(delta, 0.1));
    }

    // Live world transform of forearm_r bone for the probe
    if (v.bone) {
      v.bone.getWorldPosition(tmpPos);
      v.bone.getWorldQuaternion(tmpQuat);
      game.rig.bonePos = [+tmpPos.x.toFixed(5), +tmpPos.y.toFixed(5), +tmpPos.z.toFixed(5)];
      game.rig.boneQuat = [+tmpQuat.x.toFixed(5), +tmpQuat.y.toFixed(5), +tmpQuat.z.toFixed(5), +tmpQuat.w.toFixed(5)];
    }

    // Bell swing and halo glow on the audio clock
    const now = game.heardNow();
    if (v.bells && now != null) {
      for (let i = 0; i < 4; i++) {
        const hit = v.bellHits[i];
        const age = hit ? Math.max(0, now - hit.at) : 99;
        const decay = age < 4 ? Math.exp(-age * 4.5) * (hit?.gain ?? 1) : 0;
        const swing = decay * Math.sin(age * 22) * 0.24;
        if (v.bells[i]) v.bells[i].rotation.x = swing;
        if (v.clappers[i]) v.clappers[i].rotation.x = -swing * 1.4;
        if (v.halos[i]?.material) {
          v.halos[i].material.emissiveIntensity = (v.haloBase[i] ?? 1) * (0.25 + decay * 2.2);
        }
      }
    }

    // Gentle camera orbit (holds still under reduced motion)
    const cam = state.camera;
    const a = stage.reducedMotion ? ORBIT.still : ORBIT.still + Math.sin((performance.now() / 1000) * ORBIT.speed * 4) * 0.22;
    cam.position.set(Math.sin(a) * ORBIT.radius, ORBIT.height, Math.cos(a) * ORBIT.radius);
    cam.lookAt(...ORBIT.look);
  });

  return (
    <>
      <color attach="background" args={['#140d09']} />
      <fog attach="fog" args={['#140d09', 16, 48]} />
      <hemisphereLight args={['#ffd9a0', '#1d120a', 0.95]} />
      <directionalLight position={[-5, 9, 6]} intensity={1.7} color="#ffe4bd" />
      <pointLight position={[0, 3.8, 2.5]} intensity={10} distance={16} color="#ff9d42" />
      <pointLight position={[0, 2.2, -3.5]} intensity={6} distance={14} color="#68a4ff" />
      <Model
        url={AUTOMATON_URL}
        name="bell-foundry-automaton"
        need={AUTOMATON_NEED}
        stage={stage}
        onReady={onAutomatonReady}
        position={[0, 0, -1.6]}
      />
      <Model
        url={RACK_URL}
        name="bell-foundry-rack"
        need={RACK_NEED}
        stage={stage}
        onReady={onRackReady}
        position={[0, 0, 1.0]}
      />
    </>
  );
}
