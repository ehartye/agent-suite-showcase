// Marble Chime Run's 3D view: 100% agent-meshes GLBs (zero raw Three.js geometries).
// Pegboard (`marble-chime-board`), 4 pooled rotatable chime blocks (`marble-chime-block`),
// and 8 pooled falling glass marbles (`marble-chime-ball`), all reused across restarts.
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Model } from '../stage/Stage.jsx';

const BOARD_URL = `${import.meta.env.BASE_URL}models/marble-chime-board/model.glb`;
const BLOCK_URL = `${import.meta.env.BASE_URL}models/marble-chime-block/model.glb`;
const BALL_URL = `${import.meta.env.BASE_URL}models/marble-chime-ball/model.glb`;

const BOARD_NEED = [
  'frame', 'backboard',
  'hopper_0', 'hopper_1', 'hopper_2', 'hopper_3',
  'pegs',
  'tier_0', 'tier_1', 'tier_2', 'tier_3',
  'tray',
];
const BLOCK_NEED = ['chime_bar', 'mount_hub'];
const BALL_NEED = ['marble_core', 'marble_shell'];

const COL_X = [-1.5, -0.5, 0.5, 1.5];
const STRIKE_Y = 1.65;
const HOPPER_Y = 4.65;
const TRAY_Y = 0.45;
const PLAY_Z = 0.22;
const SLANT_RAD = 0.45;
const MARBLE_POOL = 8;
const LEAD_BEATS = 3.0;
const TRAIL_BEATS = 1.0;

const CAM = { x: 0, y: 2.85, z: 7.4, look: [0, 2.55, 0] };

function verifyNodes(scene, name, url, need) {
  for (const n of need) {
    if (!scene.getObjectByName(n)) throw new Error(`model ${name} (${url}) has no node "${n}"`);
  }
}

export function MarbleScene({ game, stage }) {
  const blockGltf = useLoader(GLTFLoader, BLOCK_URL);
  const ballGltf = useLoader(GLTFLoader, BALL_URL);

  const blockPool = useMemo(() => {
    verifyNodes(blockGltf.scene, 'marble-chime-block', BLOCK_URL, BLOCK_NEED);
    return Array.from({ length: 4 }, () => blockGltf.scene.clone(true));
  }, [blockGltf]);

  const ballPool = useMemo(() => {
    verifyNodes(ballGltf.scene, 'marble-chime-ball', BALL_URL, BALL_NEED);
    return Array.from({ length: MARBLE_POOL }, () => {
      const clone = ballGltf.scene.clone(true);
      clone.visible = false;
      return clone;
    });
  }, [ballGltf]);

  const boardReadyRef = useRef(false);
  const boardPartsRef = useRef({ hoppers: [], tiers: [] });

  const checkAssembled = useCallback(() => {
    if (boardReadyRef.current && stage.models.includes('marble-chime-block') && stage.models.includes('marble-chime-ball')) {
      game.markAssembled();
    }
  }, [game, stage]);

  useEffect(() => {
    if (!stage.models.includes('marble-chime-block')) stage.models.push('marble-chime-block');
    if (!stage.models.includes('marble-chime-ball')) stage.models.push('marble-chime-ball');
    checkAssembled();
  }, [stage, checkAssembled]);

  const onBoardReady = useCallback(
    (scene) => {
      const hoppers = [0, 1, 2, 3].map((i) => scene.getObjectByName(`hopper_${i}`));
      const tiers = [0, 1, 2, 3].map((i) => scene.getObjectByName(`tier_${i}`));
      boardPartsRef.current = { hoppers, tiers };
      boardReadyRef.current = true;
      checkAssembled();
    },
    [checkAssembled],
  );

  useFrame((state, delta) => {
    game.audio?.pump();
    const now = game.heardNow();
    const beat = game.band?.score && now != null ? game.band.beatAt(now) : 0;
    const phase = beat - Math.floor(beat);
    const pulse = game.state === 'playing' || game.state === 'paused' ? Math.exp(-phase * 5) : 0.15;

    // Subtle camera breathing (holds still under reduced motion).
    const cam = state.camera;
    const sway = stage.reducedMotion ? 0 : Math.sin(performance.now() * 0.00035) * 0.32;
    cam.position.set(CAM.x + sway, CAM.y, CAM.z);
    cam.lookAt(...CAM.look);

    // Light unlocked pegboard tiers (tier_0..tier_3) and pulse hoppers.
    const { hoppers, tiers } = boardPartsRef.current;
    const unlocked = game.stats.barsUnlocked;
    for (let i = 0; i < tiers.length; i++) {
      const tier = tiers[i];
      if (!tier) continue;
      const lit = unlocked > i * 2 || (unlocked > 0 && i === 0);
      tier.traverse((obj) => {
        if (obj.isMesh && obj.material && 'emissiveIntensity' in obj.material) {
          obj.material.emissiveIntensity = lit ? 1.4 + 0.4 * pulse : 0.12;
        }
      });
    }
    for (let c = 0; c < hoppers.length; c++) {
      const h = hoppers[c];
      if (h) h.scale.setScalar(1 + 0.03 * pulse);
    }

    // Rotate the 4 pooled chime blocks to their current slant (-0.45 rad for /, +0.45 rad for \).
    const lerp = Math.min(1, delta * 18);
    for (let c = 0; c < 4; c++) {
      const block = blockPool[c];
      if (!block) continue;
      const targetRot = (game.view.colSlant[c] ?? game.stats.activeSlant) * SLANT_RAD;
      block.rotation.z += (targetRot - block.rotation.z) * lerp;
      const flash = game.view.colFlashAt[c] != null && now != null
        ? Math.exp(-Math.max(0, now - game.view.colFlashAt[c]) * 8) * (game.view.colFlashGain[c] || 0)
        : 0;
      block.position.set(COL_X[c], STRIKE_Y - flash * 0.06, PLAY_Z);
      block.scale.setScalar(1 + flash * 0.12);
    }

    // Position the 8 pooled falling marbles along the upcoming/recent targets.
    const targets = game.targets;
    let poolIdx = 0;
    if ((game.state === 'playing' || game.state === 'paused') && now != null && targets.length) {
      for (let i = 0; i < targets.length && poolIdx < MARBLE_POOL; i++) {
        const t = targets[i];
        const db = t.beat - beat;
        if (db > LEAD_BEATS || db < -TRAIL_BEATS) continue;
        const ball = ballPool[poolIdx++];
        ball.visible = true;
        const xBase = COL_X[t.meta.col];
        if (db >= 0) {
          // Falling from hopper to chime block.
          const u = 1 - db / LEAD_BEATS;
          const y = HOPPER_Y - (HOPPER_Y - STRIKE_Y) * (u * u);
          ball.position.set(xBase, y, PLAY_Z);
        } else {
          // Deflected off the chime block toward the tray.
          const u = Math.min(1, -db / TRAIL_BEATS);
          const y = STRIKE_Y - (STRIKE_Y - TRAY_Y) * u;
          const x = xBase + t.meta.slant * 0.45 * u;
          ball.position.set(x, y, PLAY_Z + 0.05 * u);
        }
      }
    }
    for (let i = poolIdx; i < MARBLE_POOL; i++) {
      ballPool[i].visible = false;
    }
  });

  return (
    <>
      <color attach="background" args={['#140f0c']} />
      <fog attach="fog" args={['#140f0c', 16, 48]} />
      <hemisphereLight args={['#ffe8c8', '#221712', 1.1]} />
      <directionalLight position={[4, 9, 8]} intensity={1.8} color="#fff1dc" />
      <pointLight position={[0, 3.2, 3.2]} intensity={9} distance={14} color="#f4b860" />
      <Model url={BOARD_URL} name="marble-chime-board" need={BOARD_NEED} stage={stage} onReady={onBoardReady} />
      {blockPool.map((obj, c) => (
        <primitive key={`block-${c}`} object={obj} position={[COL_X[c], STRIKE_Y, PLAY_Z]} />
      ))}
      {ballPool.map((obj, i) => (
        <primitive key={`ball-${i}`} object={obj} />
      ))}
    </>
  );
}
