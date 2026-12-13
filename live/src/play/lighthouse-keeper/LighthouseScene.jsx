// Lighthouse Keeper's R3F scene: 100% agent-meshes GLBs (zero raw Three.js geometries).
// Lighthouse on its rock at [0, 0, 0], stormy bay with 4 channel markers at z = 9,
// sweeping searchlight beam_cone attached to socket_beam, and a fixed pool of 8 ship clones
// reused across restarts so 5 restarts leak 0 geometries/textures/programs.
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Model } from '../stage/Stage.jsx';

const LIGHTHOUSE_URL = `${import.meta.env.BASE_URL}models/lighthouse/model.glb`;
const BAY_URL = `${import.meta.env.BASE_URL}models/lighthouse-bay/model.glb`;
const SHIP_URL = `${import.meta.env.BASE_URL}models/lighthouse-ship/model.glb`;

const LIGHTHOUSE_NEED = ['tower', 'lamp', 'lantern-glass', 'socket_beam'];
const BAY_NEED = ['sea', 'rocks', 'marker_0', 'marker_1', 'marker_2', 'marker_3', 'beam_cone'];
const SHIP_NEED = ['hull', 'cabin', 'mast', 'running_light'];

const SHIP_POOL_SIZE = 8;
const LANE_SPACING = 3.2;
const MARKER_Z = 9.0;
const SPAWN_Z = 21.0;
const APPROACH_BEATS = 4;

const CAM = {
  baseX: 0,
  baseY: 10.5,
  baseZ: 25.0,
  swayX: 1.6,
  swayY: 0.4,
  speed: 0.22,
  look: [0, 2.2, 5.5],
};

function laneX(lane) {
  return (lane - 1.5) * LANE_SPACING;
}

function laneYaw(lane) {
  return Math.atan2(laneX(lane), MARKER_Z);
}

/** Fixed pool of 8 ship instances cloned once at mount from the loaded GLB. */
function ShipPool({ stage, onReady }) {
  const gltf = useLoader(GLTFLoader, SHIP_URL);
  const ships = useMemo(() => {
    for (const n of SHIP_NEED) {
      if (!gltf.scene.getObjectByName(n)) {
        throw new Error(`model lighthouse-ship (${SHIP_URL}) has no node "${n}"`);
      }
    }
    const pool = [];
    for (let i = 0; i < SHIP_POOL_SIZE; i++) {
      const clone = gltf.scene.clone(true);
      clone.name = `ship_pool_${i}`;
      clone.visible = false;
      pool.push(clone);
    }
    return pool;
  }, [gltf]);

  useEffect(() => {
    if (!stage.models.includes('lighthouse-ship')) stage.models.push('lighthouse-ship');
    onReady(ships);
  }, [ships, stage, onReady]);

  return (
    <group name="ship_pool">
      {ships.map((s, i) => (
        <primitive key={i} object={s} />
      ))}
    </group>
  );
}

export function LighthouseScene({ game, stage }) {
  const readyRef = useRef({ lighthouse: false, bay: false, ships: false });
  const beamYawRef = useRef(laneYaw(0));

  const checkAssembled = useCallback(() => {
    const r = readyRef.current;
    if (r.lighthouse && r.bay && r.ships) {
      const v = game.view;
      if (v.socketBeam && v.beamCone) {
        const pos = new THREE.Vector3();
        v.socketBeam.getWorldPosition(pos);
        v.beamCone.position.copy(pos);
        v.beamCone.rotation.set(0, laneYaw(game.activeLane), 0);
      }
      game.markAssembled();
    }
  }, [game]);

  const onLighthouseReady = useCallback(
    (scene) => {
      const lamp = scene.getObjectByName('lamp');
      const socketBeam = scene.getObjectByName('socket_beam');
      game.view.lamp = lamp;
      game.view.baseGlow = lamp?.material?.emissiveIntensity ?? 1;
      game.view.socketBeam = socketBeam;
      readyRef.current.lighthouse = true;
      checkAssembled();
    },
    [game, checkAssembled],
  );

  const onBayReady = useCallback(
    (scene) => {
      game.view.beamCone = scene.getObjectByName('beam_cone');
      game.view.markers = [0, 1, 2, 3].map((i) => scene.getObjectByName(`marker_${i}`));
      readyRef.current.bay = true;
      checkAssembled();
    },
    [game, checkAssembled],
  );

  const onShipsReady = useCallback(
    (ships) => {
      game.view.ships = ships;
      readyRef.current.ships = true;
      checkAssembled();
    },
    [game, checkAssembled],
  );

  useFrame((state, delta) => {
    game.audio?.pump();
    const v = game.view;
    const now = game.heardNow();
    const beatNow = now != null && game.band?.score ? game.band.beatAt(now) : 0;

    // Lamp pulse on the beat + hit flash.
    if (v.lamp && now != null) {
      const phase = beatNow - Math.floor(beatNow);
      const pulse = game.state === 'playing' || game.state === 'paused' ? Math.exp(-phase * 5) : 0.25;
      const flash = v.flashAt != null ? Math.exp(-Math.max(0, now - v.flashAt) * 7) * v.flashGain : 0;
      v.lamp.material.emissiveIntensity = v.baseGlow * (0.35 + 0.45 * pulse + flash);
    }

    // Sweep searchlight beam_cone toward active sector.
    if (v.beamCone) {
      const targetYaw = laneYaw(game.activeLane);
      const t = stage.reducedMotion ? 1 : Math.min(1, delta * 18);
      beamYawRef.current += (targetYaw - beamYawRef.current) * t;
      v.beamCone.rotation.y = beamYawRef.current;
    }

    // Highlight active sector marker buoy.
    if (v.markers) {
      for (let i = 0; i < v.markers.length; i++) {
        const m = v.markers[i];
        if (!m) continue;
        const active = i === game.activeLane;
        const s = active ? 1.18 : 1.0;
        m.scale.set(s, s, s);
      }
    }

    // Position pooled ships along their sectors from the audio clock.
    if (v.ships) {
      for (let i = 0; i < v.ships.length; i++) v.ships[i].visible = false;
      if (game.state === 'playing' || game.state === 'paused') {
        const targets = game.targets;
        const outcomes = game.outcomes;
        for (let i = 0; i < targets.length; i++) {
          const tgt = targets[i];
          const dtBeats = tgt.beat - beatNow;
          if (dtBeats > APPROACH_BEATS || dtBeats < -1.5) continue;
          const ship = v.ships[tgt.id % SHIP_POOL_SIZE];
          if (!ship) continue;
          ship.visible = true;
          const u = 1 - dtBeats / APPROACH_BEATS; // 0 at spawn, 1 at marker_i
          const x = laneX(tgt.lane);
          const outcome = outcomes.get(tgt.id);
          let z = THREE.MathUtils.lerp(SPAWN_Z, MARKER_Z, u);
          let y = 0;
          let yaw = Math.PI; // bow points toward -Z (inward toward lighthouse/rocks)
          let roll = stage.reducedMotion ? 0 : Math.sin(beatNow * Math.PI + tgt.id) * 0.06;

          if (outcome === 'hit') {
            // Guided safely: veer gently away along +X/-X and rise slightly.
            const veer = Math.max(0, -dtBeats);
            const dir = tgt.lane < 2 ? -1 : 1;
            ship.position.set(x + dir * veer * 2.2, y + veer * 0.15, z + veer * 1.5);
            ship.rotation.set(0, yaw - dir * Math.min(0.8, veer * 0.9), roll * 0.5);
          } else if (outcome === 'miss') {
            // Missed: drifts past the marker with a heavy list.
            const drift = Math.max(0, -dtBeats);
            ship.position.set(x, -drift * 0.25, z);
            ship.rotation.set(0.1 * drift, yaw, 0.35 * Math.min(1, drift + 0.3));
          } else {
            ship.position.set(x, y, z);
            ship.rotation.set(0, yaw, roll);
          }
        }
      }
    }

    // Camera: still under reduced motion, gentle sway otherwise.
    const cam = state.camera;
    if (stage.reducedMotion) {
      cam.position.set(CAM.baseX, CAM.baseY, CAM.baseZ);
    } else {
      const t = (performance.now() / 1000) * CAM.speed;
      cam.position.set(
        CAM.baseX + Math.sin(t) * CAM.swayX,
        CAM.baseY + Math.cos(t * 0.7) * CAM.swayY,
        CAM.baseZ,
      );
    }
    cam.lookAt(...CAM.look);
  });

  return (
    <>
      <color attach="background" args={['#091224']} />
      <fog attach="fog" args={['#091224', 24, 72]} />
      <hemisphereLight args={['#9fb4ff', '#161b24', 0.95]} />
      <directionalLight position={[-8, 14, 10]} intensity={1.5} color="#d6ddff" />
      <pointLight position={[0, 5.0, 0]} intensity={9} distance={18} color="#ffd36a" />
      <Model url={LIGHTHOUSE_URL} name="lighthouse" need={LIGHTHOUSE_NEED} stage={stage} onReady={onLighthouseReady} />
      <Model url={BAY_URL} name="lighthouse-bay" need={BAY_NEED} stage={stage} onReady={onBayReady} />
      <ShipPool stage={stage} onReady={onShipsReady} />
    </>
  );
}
