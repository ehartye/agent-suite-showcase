import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';

// Prefilter a small analytic studio directly into three's CubeUV layout (r186).
// This avoids rendering a room and compiling a PMREM blur pass on every visit.
function studio() {
  const width = 3 * 7 * 16, height = 4 * 64;
  const pixels = new Uint16Array(width * height * 4);
  const half = T.DataUtils.toHalfFloat;
  const dir = new T.Vector3();
  const faces = [
    (u,v) => dir.set(1,v,u), (u,v) => dir.set(-u,1,-v), (u,v) => dir.set(-u,v,1),
    (u,v) => dir.set(-1,v,-u), (u,v) => dir.set(-u,-1,v), (u,v) => dir.set(u,v,-1),
  ];
  for (let level = 6; level >= -2; level--) {
    const size = Math.max(16, 2 ** level);
    const blur = .005 * 2 ** (6 - level);
    for (let face = 0; face < 6; face++) {
      const left = Math.max(4 - level, 0) * 48 + (face % 3) * size;
      const top = height - 4 * size + (face >= 3 ? size : 0);
      for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
        const { x, y, z } = faces[face](2 * (i - .5) / (size - 2) - 1, 2 * (j - .5) / (size - 2) - 1).normalize();
        const strip = 5 * Math.exp(-((Math.abs(x) - .76) ** 2 + (y - .22) ** 2 * .09) / blur);
        const overhead = 8 * Math.exp(-(1 - y) / (blur + .14));
        const rim = 7 * Math.exp(-(1 + z) / (blur + .24));
        const light = (.45 + .34 * y) + (strip + overhead + rim) / (1 + blur * 8);
        const idx = 4 * ((top + j) * width + left + i);
        pixels[idx] = pixels[idx+1] = pixels[idx+2] = half(light);
        pixels[idx+3] = half(1);
      }
    }
  }
  const map = new T.DataTexture(pixels, width, height, T.RGBAFormat, T.HalfFloatType);
  map.mapping = T.CubeUVReflectionMapping;
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function Softboxes({ strength = 0.6 }) {
  const scene = useThree(state => state.scene);
  useLayoutEffect(() => {
    const map = studio();
    scene.environment = map;
    scene.environmentIntensity = strength;
    return () => {
      scene.environment = null;
      map.dispose();
    };
  }, [scene, strength]);
  return null;
}

export function seeded(seed) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
}

export function usePainting(draw, width = 1024, height = width) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext('2d'), width, height);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    return map;
  }, [draw, width, height]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

function radiance(ctx, size) {
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  for (const [x, a] of [[0, 1], [.1, .75], [.3, .3], [.65, .06], [1, 0]]) {
    g.addColorStop(x, 'rgba(255,255,255,' + a + ')');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
}

export function Glow({ color, opacity = .65, ...props }) {
  const map = usePainting(radiance, 128);
  return (
    <sprite {...props}>
      <spriteMaterial map={map} color={color} opacity={opacity} transparent depthWrite={false}
        blending={T.AdditiveBlending} toneMapped={false} fog={false} />
    </sprite>
  );
}

// Draw repeated ornament in one batch, with transforms authored in local coordinates.
export function Batch({ items, children, ...props }) {
  const ref = useRef();
  useLayoutEffect(() => {
    const temp = new T.Object3D();
    const color = new T.Color();
    items.forEach(({ p, s, r, c }, i) => {
      temp.position.set(...p);
      temp.scale.set(...s);
      temp.rotation.set(...(r ?? [0, 0, 0]));
      temp.updateMatrix();
      ref.current.setMatrixAt(i, temp.matrix);
      if (c) ref.current.setColorAt(i, color.set(c));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [items]);
  return <instancedMesh ref={ref} args={[null, null, items.length]} {...props}>{children}</instancedMesh>;
}

export function Dust({ game, stage, color, width, height, depth, count = 700, size = .035, ...props }) {
  const ref = useRef();
  const points = useMemo(() => {
    const rand = seeded(72);
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[3 * i] = (rand() - .5) * width;
      positions[3 * i + 1] = (rand() - .5) * height;
      positions[3 * i + 2] = (rand() - .5) * depth;
    }
    return positions;
  }, [width, height, depth, count]);
  useFrame(() => {
    if (!stage.reducedMotion) ref.current.rotation.z = game.time * .022;
  });
  return (
    <points ref={ref} {...props}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[points, 3]} />
      </bufferGeometry>
      <pointsMaterial color={color} size={size} transparent opacity={.8} blending={T.AdditiveBlending} depthWrite={false} />
    </points>
  );
}

// Each rig keeps its mixer over restarts. An action overlays the idle pose, then hands it back.
export function usePerformer(game, stage, model, idle, bone) {
  const performer = useRef();
  const bind = useMemo(() => (scene, gltf) => {
    const mixer = new T.AnimationMixer(scene);
    const actions = {};
    for (const clip of gltf.animations) {
      const action = mixer.clipAction(clip);
      if (clip.name === idle) action.play();
      else action.setLoop(T.LoopOnce, 1);
      actions[clip.name] = action;
    }
    const rig = game.rig = { model, bone, clips: Object.keys(actions), activeClip: idle, bonePos: [], boneQuat: [] };
    mixer.addEventListener('finished', () => {
      actions[idle].reset().fadeIn(.1).play();
      rig.activeClip = idle;
    });
    performer.current = {
      mixer, bone: scene.getObjectByName(bone), pos: new T.Vector3(), quat: new T.Quaternion(),
      play(name) {
        if (stage.reducedMotion) return;
        actions[rig.activeClip].fadeOut(.06);
        actions[name].reset().fadeIn(.06).play();
        rig.activeClip = name;
      },
    };
  }, [game, stage, model, idle, bone]);
  useEffect(() => () => performer.current?.mixer.stopAllAction(), []);
  useFrame((_, dt) => {
    const p = performer.current;
    if (!p) return;
    if (game.state !== 'paused' && !stage.reducedMotion) p.mixer.update(Math.min(dt, .1));
    p.bone.getWorldPosition(p.pos).toArray(game.rig.bonePos);
    p.bone.getWorldQuaternion(p.quat).toArray(game.rig.boneQuat);
  });
  return { bind, performer };
}
