import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import { seeded, usePainting } from './Workshop.jsx';

// Layer value noise across scales to make a dust lane with wispy, turbulent edges.
function galaxy(ctx, w, h, sunset = false) {
  const random = seeded(sunset ? 752 : 347);
  const image = ctx.createImageData(w, h);
  const lattice = Float32Array.from({ length: 256 * 256 }, random);
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y);
    const a = (j & 255) * 256, b = ((j+1) & 255) * 256;
    const l = i & 255, r = (i+1) & 255;
    const u = x-i, v = y-j;
    return (lattice[a+l] * (1-u) + lattice[a+r] * u) * (1-v)
      + (lattice[b+l] * (1-u) + lattice[b+r] * u) * v;
  }
  for (let j = 0; j < h; j++) {
    const y = j / h;
    for (let i = 0; i < w; i++) {
      const x = i / w;
      let n = 0;
      for (let f = 4, gain = .55; f <= 512; f *= 2, gain *= .63) n += gain * (noise(x*f, y*f) - .5);
      const curve = y - .57 + (x - .5) * .51 + n * .37;
      const nebula = Math.exp(-35 * curve * curve) * Math.max(0, .65 + n * 1.8);
      const mist = Math.max(.05, .33 + n);
      const dawn = Math.exp(-Math.abs(y - .56) * 12);
      const k = 4 * (j * w + i);
      image.data[k] = sunset ? 16 + dawn * 255 + mist * 83 : 2 + mist * 33 + nebula * 115;
      image.data[k+1] = sunset ? 9 + dawn * 94 + mist * 15 : 5 + mist * 28 + nebula * 76;
      image.data[k+2] = sunset ? 42 + dawn * 92 + mist * 98 : 23 + mist * 61 + nebula * 148;
      image.data[k+3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  for (let i = 0; i < 6600; i++) {
    const x = random() * w, y = random() * h;
    const size = .34 + random() ** 7 * 1.15;
    ctx.fillStyle = i % 4 ? '#fff7eb' : '#87ddff';
    ctx.globalAlpha = .18 + random() * .82;
    ctx.beginPath();
    ctx.arc(x,y,size,0,Math.PI*2);
    ctx.fill();
    if (i % 71 === 0) {
      const g = ctx.createRadialGradient(x,y,0,x,y,18);
      g.addColorStop(0, '#e9ffffea');
      g.addColorStop(.24, '#91c7ff5c');
      g.addColorStop(1, '#87d3ff00');
      ctx.fillStyle = g;
      ctx.fillRect(x-18,y-18,36,36);
      ctx.fillStyle = '#d4f4ff9e';
      ctx.fillRect(x-.5,y-10,1,20);
      ctx.fillRect(x-6,y-.5,12,1);
    }
  }
}

const twilight = (ctx, w, h) => galaxy(ctx, w, h, true);

export function Cosmos({ sunset = false }) {
  const map = usePainting(sunset ? twilight : galaxy, 1536, 1024);
  const backdrop = useRef();
  useFrame(({ camera }) => {
    const h = Math.max(26, 26 * camera.aspect / 1.5);
    backdrop.current.scale.set(h * 1.5, h, 1);
  });
  return (
    <mesh position={[0,0,-24]} ref={backdrop}>
      <planeGeometry /><meshBasicMaterial map={map} toneMapped={false} fog={false} />
    </mesh>
  );
}

export function Trail({ game, stage, target, color, length = 48, drift = [0, 0, 0] }) {
  const ref = useRef(), lastRound = useRef(-1);
  const positions = useRef(new Float32Array(length * 3));
  const dot = useRef(new T.Object3D());
  useFrame((_, dt) => {
    if (!target.current || stage.reducedMotion || game.state === 'paused') return;
    const a = positions.current, temp = dot.current;
    const reset = lastRound.current !== game.round;
    lastRound.current = game.round;
    for (let i = length - 1; i >= 0; i--) {
      const k = i * 3;
      if (i === 0 || reset) target.current.getWorldPosition(temp.position).toArray(a, k);
      else for (let j = 0; j < 3; j++) a[k+j] = a[k+j-3] + drift[j] * dt;
      temp.position.fromArray(a,k);
      temp.scale.setScalar((1-i/length) * .085);
      temp.updateMatrix();
      ref.current.setMatrixAt(i, temp.matrix);
    }
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[null,null,length]} frustumCulled={false} visible={!stage.reducedMotion}>
      <octahedronGeometry /><meshBasicMaterial color={color} transparent opacity={.67} depthWrite={false} blending={T.AdditiveBlending} />
    </instancedMesh>
  );
}
