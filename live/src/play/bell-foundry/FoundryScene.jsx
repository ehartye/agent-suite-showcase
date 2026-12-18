import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Model } from '../stage/Stage.jsx';
import { Batch, Dust, Glow, Softboxes, usePainting, usePerformer } from '../scenery/Workshop.jsx';
import { beadX, height } from './core.mjs';

const base = import.meta.env.BASE_URL + 'models/';
const colors = ['#ff7652', '#ffc655', '#67ffed', '#92bdff'];
const TAU = 2 * Math.PI;
const pipes = [], cuffs = [], keys = [], inlay = [];
for (const side of [-1, 1]) {
  for (const d of [-.14, .14]) inlay.push({ p: [side * 2.05 + d, 1.72, .245], s: [.016, 2.8, .02] });
  for (const y of [.36, .51, 2.85, 2.99]) inlay.push({ p: [side * 2.05, y, 0], s: [.49, .065, .55] });
  for (let i = 0; i < 7; i++) inlay.push({ p: [side * 2.05, .76 + i * .315, .255], r: [0, 0, TAU/8], s: [.12, .12, .025] });
  for (let i = 0; i < 25; i++) {
    const x = side * (2.8 + i * .32), z = -2.5 + i * .22;
    const h = 7.9 + Math.cos(i * .9) * 1.2;
    pipes.push({ p: [x, h / 2 - 1.6, z], s: [.15, h, .15] });
    for (const y of [h - 1.68, h - 1.92, h - 2.6, .35, .52]) {
      cuffs.push({ p: [x, y, z], s: [.17, .072, .17] });
    }
    keys.push({ p: [x, h - 2.38, z + .145], s: [.07, .28, .03] });
  }
}

for (const y of [3.06, 3.22, 3.31, 3.45]) inlay.push({ p: [0, y, .28], s: [4.88, .025, .025] });
for (let i = -16; i <= 16; i++) inlay.push({ p: [i*.143, 3.38, .28], s: [.055, .055, .035], r: [0, 0, TAU / 8] });

function shadow(ctx, size) {
  const r = size/2;
  const g = ctx.createRadialGradient(r,r,0,r,r,r);
  g.addColorStop(0, '#000');
  g.addColorStop(.48, '#000a');
  g.addColorStop(1, '#0000');
  ctx.fillStyle = g;
  ctx.fillRect(0,0,size,size);
}

function rose(ctx, size) {
  ctx.translate(size/2, size/2);
  ctx.scale(size/2, size/2);
  ctx.lineWidth = .009;
  ctx.strokeStyle = '#40201b';
  const palette = ['#ff9951', '#ffe8aa', '#a43e2e', '#ed5324', '#ffd965', '#652943', '#d08937'];
  for (let i = 0; i < 24; i++) {
    ctx.rotate(TAU / 24);
    for (let j = 1; j <= 7; j++) {
      const r = j * .125;
      ctx.fillStyle = palette[(i % 2 + j * 2) % palette.length];
      ctx.beginPath();
      ctx.moveTo(r - .12, 0);
      ctx.lineTo(r, -r * .135);
      ctx.lineTo(r + .12, 0);
      ctx.lineTo(r, r * .135);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.strokeStyle = '#ffb250';
  for (const r of [.14, .26, .41, .8, .89, .91, .98]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
  }
}

const teeth = Array.from({ length: 80 }, (_, i) => {
  const a = i * TAU / 80;
  return { p: [Math.cos(a), Math.sin(a), 0], r: [0, 0, a], s: [.13, .04, .09] };
});

function Wheel({ game, stage, direction, ...props }) {
  const ref = useRef();
  useFrame(() => {
    if (!stage.reducedMotion) ref.current.rotation.z = direction * game.time * .064;
  });
  return (
    <group ref={ref} {...props}>
      <Batch items={teeth}><boxGeometry /><meshStandardMaterial color="#733c29" metalness={.88} roughness={.25} /></Batch>
      {[.98, .91, .36].map(r => (
        <mesh key={r}><torusGeometry args={[r, .025, 8, 96]} /><meshStandardMaterial color="#925029" metalness={.84} roughness={.24} /></mesh>
      ))}
      {[0, 1, 2, 3, 4, 5].map(i => (
        <mesh key={i} rotation-z={i * TAU / 12}><boxGeometry args={[1.85, .025, .05]} /><meshStandardMaterial color="#743326" metalness={.9} /></mesh>
      ))}
    </group>
  );
}

export function FoundryScene({ game, stage }) {
  const { bind, performer } = usePerformer(game, stage, 'bell-foundry-automaton', 'idle', 'forearm_r');
  const bells = useRef([]), beads = useRef([]), flares = useRef([]), rack = useRef(), previous = useRef(0);
  const windowMap = usePainting(rose), shade = usePainting(shadow, 128);
  useFrame(({ camera }) => {
    const t = stage.reducedMotion ? 0 : game.time;
    const m = game.model;
    const intro = game.state === 'title' || game.state === 'starting';
    const h = height(camera.aspect);
    const y = 1.7 - (intro && camera.aspect < 1 ? .12 * h : 0);
    const x = (intro && camera.aspect >= 1 ? -.115 * h * camera.aspect : 0);
    camera.position.set(x + .35 * Math.sin(t * .42), y + .5, .34 + h / .68865);
    camera.lookAt(x, y, .34);
    if (rack.current && performer.current) {
      if (!stage.assembled) game.markAssembled();
      if (previous.current !== m.strikes && m.strikes) performer.current.play(m.played < 2 ? 'strike_left' : 'strike_right');
      previous.current = m.strikes;
      for (let i = 0; i < 4; i++) {
        const { bell, clapper, halo } = bells.current[i];
        const tail = Math.exp(-m.age[i] * 3);
        const selected = m.selected === i && game.input.active;
        const swing = stage.reducedMotion ? 0 : tail * Math.sin(m.age[i] * 15) * .38;
        bell.rotation.z = swing;
        clapper.rotation.z = -swing * 1.3;
        halo.material.emissiveIntensity = .45 + tail * 5 + (selected ? 2.5 : 0);
        bell.material.emissiveIntensity = tail * .36 + (selected ? .095 : .014);
        flares.current[i].material.opacity = .1 + .55 * tail + (selected ? .18 : 0);
      }
    }
    beads.current.forEach((mesh, i) => {
      const active = (intro ? Math.floor(t * 2) : m.tick) % 8 === i;
      const note = intro ? [0, 2, null, 1, null, 3, 1, null][i] : m.loop[i];
      const color = colors[note] ?? '#635047';
      mesh.material.color.set(color);
      mesh.material.emissive.set(active ? '#fff5dc' : color);
      mesh.material.emissiveIntensity = active ? 1.8 : note == null ? .08 : .75;
      mesh.scale.setScalar(m.bead === i || active ? .16 : .115);
    });
  });
  return (
    <>
      <color attach="background" args={['#240f19']} />
      <Softboxes strength={.21} />
      <hemisphereLight args={['#ffdbc7', '#600e08', .85]} />
      <directionalLight position={[-4, 6, 4]} intensity={2.8} color="#ffdfae" />
      <pointLight position={[0, 3.4, -1.4]} intensity={19} color="#ff7619" />
      <pointLight position={[1, 1.3, 2]} intensity={4} color="#98e2ff" />
      <mesh position={[0, 3, -3.9]}>
        <planeGeometry args={[9, 9]} />
        <meshBasicMaterial color="#814661" map={windowMap} transparent toneMapped={false} />
      </mesh>
      <Glow position={[0, 2.4, -2]} color="#ff7c10" scale={10} opacity={.25} />
      <Batch items={inlay}><boxGeometry /><meshStandardMaterial color="#e5ad55" metalness={.77} roughness={.21} /></Batch>
      <Batch items={pipes}><cylinderGeometry args={[1, 1, 1, 24]} /><meshStandardMaterial color="#74372b" metalness={.89} roughness={.27} /></Batch>
      <Batch items={cuffs}><cylinderGeometry args={[1, 1, 1, 24]} /><meshStandardMaterial color="#ffbb47" metalness={.78} roughness={.2} /></Batch>
      <Batch items={keys}><boxGeometry /><meshStandardMaterial color="#221211" /></Batch>
      {[-1, 1].map(side => (
        <group key={side}>
          <Wheel game={game} stage={stage} position={[side * 4.1, 1.3, -.45]} scale={1.35} direction={side} />
          <Wheel game={game} stage={stage} position={[side * 2.6, 3.65, -.3]} scale={.91} direction={-side} />
          <Glow color="#ff4c13" scale={5} position={[side * 3.2, .4, .4]} opacity={.2} />
        </group>
      ))}
      <mesh rotation-x={-Math.PI / 2} position={[0, -.01, 0]}>
        <planeGeometry args={[55, 55]} /><meshStandardMaterial color="#251325" envMapIntensity={.015} metalness={.21} roughness={.91} />
      </mesh>
      <Dust game={game} stage={stage} position={[0, 1.4, 0]} color="#ffcf65" width={15} height={14} depth={7} size={.024} />
      {[-2.05, 0, 2.05].map(x => (
        <mesh key={x} rotation-x={-Math.PI/2} position={[x, .322, 0]}>
          <planeGeometry args={[x ? .69 : 1.3, 1.54]} />
          <meshBasicMaterial map={shade} transparent depthWrite={false} />
        </mesh>
      ))}
      <Model name="bell-foundry-automaton" url={base + 'bell-foundry-automaton/model.glb'} stage={stage}
        need={['forearm_r', 'head', 'torso']} onReady={bind} position={[0, .32, 0]} scale={.9} />
      <Glow color="#ffbe64" scale={.9} position={[0, 1.46, .41]} />
      <Model name="bell-foundry-rack" url={base + 'bell-foundry-rack/model.glb'} stage={stage}
        need={['plinth', 'arch']} onReady={scene => {
          rack.current = scene;
          scene.getObjectByName('arch_pillar_l').material.color.set('#281419');
          scene.getObjectByName('plinth').material.color.set('#281419');
          bells.current = colors.map((color, i) => {
            const bell = scene.getObjectByName('bell_' + i);
            const clapper = scene.getObjectByName('clapper_' + i);
            const halo = scene.getObjectByName('halo_' + i);
            bell.material.emissive.set(color);
            halo.material.emissive.set(color);
            return { bell, clapper, halo };
          });
        }} />
      {colors.map((color, i) => (
        <Glow key={color} ref={el => flares.current[i] = el} color={color} position={[(i - 1.5) * .9, 2.09 + i * .09, .49]} scale={1.45} />
      ))}
      {game.model.loop.map((_, i) => (
        <group key={i} position={[beadX(i), .18, .96]}>
          <mesh><torusGeometry args={[.16, .022, 8, 32]} /><meshStandardMaterial metalness={.74} color="#f0b34c" /></mesh>
          <mesh ref={el => beads.current[i] = el}><sphereGeometry args={[1, 24, 16]} /><meshStandardMaterial metalness={.45} roughness={.13} /></mesh>
        </group>
      ))}
    </>
  );
}
