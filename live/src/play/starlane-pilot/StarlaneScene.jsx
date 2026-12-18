import { useCallback, useMemo, useRef, useState } from 'react';
import { createPortal, useFrame } from '@react-three/fiber';
import * as T from 'three';
import { Model } from '../stage/Stage.jsx';
import { Dust, Glow, Softboxes, usePainting, usePerformer } from '../scenery/Workshop.jsx';
import { Cosmos, Trail } from '../scenery/Cosmos.jsx';

const base = import.meta.env.BASE_URL + 'models/';
const hues = ['#74ebff', '#ffc178', '#ffe9a8', '#85fff0', '#ff84d1', '#c999ff'];

function sun(ctx, size) {
  const g = ctx.createLinearGradient(0,0,0,size);
  g.addColorStop(0,'#fff8bd');
  g.addColorStop(.46,'#ff976c');
  g.addColorStop(1,'#ff2a8e');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(size/2,size/2,size/2,0,Math.PI*2);
  ctx.fill();
  for (let i = 0; i < 14; i++) ctx.clearRect(0, size*(.43+.042*i), size, 2 + i*1.5);
}

// Closed periodic height field, one full scrolling period per tile.
function terrain() {
  const grid = new T.PlaneGeometry(60, 30, 120, 68);
  grid.rotateX(-Math.PI / 2);
  const p = grid.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i) / 30 * Math.PI * 2;
    const rise = Math.min(1, Math.max(0, (Math.abs(x) - 3) / 10));
    const peaks = 3 + 1.45 * Math.sin(x + z * 2) + Math.cos(x * 2.3 - z * 4) + .38 * Math.sin(x * 5 + z * 7);
    p.setY(i, rise * peaks + .19 * Math.cos(x * 1.2 + z * 3));
  }
  grid.computeVertexNormals();
  return grid;
}

function Valley({ game, stage }) {
  const geo = useMemo(terrain, []), map = usePainting(sun);
  const ref = useRef();
  useFrame(() => {
    if (!stage.reducedMotion) ref.current.position.z = (game.time * 1.45) % 30;
  });
  return (
    <>
      <mesh position={[0,1.25,-20]}>
        <planeGeometry args={[7.9,7.9]} /><meshBasicMaterial map={map} toneMapped={false} transparent fog={false} />
      </mesh>
      <Glow color="#ff3373" position={[0,1,-19]} scale={18} opacity={.62} />
      <group ref={ref}>
        {[0,-30].map(z => (
          <group key={z} position={[0,-4.15,z]}>
            <mesh geometry={geo}><meshStandardMaterial color="#180e31" flatShading roughness={.39} /></mesh>
            <mesh geometry={geo} position-y={.01}>
              <meshBasicMaterial color="#fd52c7" wireframe transparent opacity={.34} depthWrite={false} />
            </mesh>
          </group>
        ))}
      </group>
    </>
  );
}

// Attach the racing livery to the animated hull so stripes, cowls and lamps
// follow every bank and barrel roll with the authored wing geometry.
function Livery() {
  return <>
    {[-1,1].map(side => (
      <group key={side}>
        {[.41,1.05,1.19].map((x,i) => (
          <mesh key={x} position={[side*x,.003,-.22]}>
            <boxGeometry args={[i === 1 ? .14 : .048, .012,.72]} />
            <meshStandardMaterial color={i === 1 ? '#ff5225' : '#fff8e3'} metalness={.32} roughness={.35} />
          </mesh>
        ))}
        <mesh position={[side*.72,.04,-.25]} rotation-x={Math.PI/2}>
          <cylinderGeometry args={[.074,.105,.91,16]} />
          <meshStandardMaterial color="#94cef9" metalness={.69} roughness={.22} />
        </mesh>
        <mesh position={[side*.72,.04,-.72]}>
          <torusGeometry args={[.096,.021,8,20]} /><meshBasicMaterial color="#6efbfe" toneMapped={false} />
        </mesh>
        <Glow color="#25ddff" scale={.72} position={[side*.72,.04,-.76]} opacity={1} />
        <mesh position={[side*1.32,.25,-.26]}>
          <boxGeometry args={[.074,.026,.57]} /><meshBasicMaterial color="#5ffeff" toneMapped={false} />
        </mesh>
      </group>
    ))}
    <mesh position={[0,.314,.16]} scale={[.318,.21,.607]}>
      <sphereGeometry args={[1,40,20]} />
      <meshStandardMaterial color="#123361" metalness={.65} roughness={.14} transparent opacity={.76} />
    </mesh>
    <mesh position={[0,.314,.16]} scale={[1,1,1.87]} rotation-x={Math.PI/2}>
      <torusGeometry args={[.323,.019,8,48]} /><meshStandardMaterial color="#172039" metalness={.87} />
    </mesh>
    <mesh position={[0,0,-1.205]}>
      <torusGeometry args={[.217,.038,10,32]} /><meshStandardMaterial color="#3c4477" metalness={.73} />
    </mesh>
    <mesh position={[0,0,-1.24]}>
      <torusGeometry args={[.166,.026,10,32]} /><meshBasicMaterial color="#ff803a" />
    </mesh>
    <Glow position={[0,0,-1.26]} color="#ff6029" scale={1.36} opacity={.87} />
  </>;
}

export function StarlaneScene({ game, stage }) {
  const { bind, performer } = usePerformer(game, stage, 'starlane-pilot-ship', 'fly_idle', 'pilot_head');
  const [hull,setHull] = useState(null);
  const fitShip = useCallback((scene, gltf) => {
    bind(scene, gltf);
    scene.getObjectByName('canopy').material.color.set('#278ae8');
    scene.getObjectByName('wings').material.color.set('#103582');
    setHull(scene.getObjectByName('ship_body'));
  }, [bind]);
  const exhaust = useRef(), ship = useRef(), rings = useRef([]), flashes = useRef([]), links = useRef([]);
  const prev = useRef(-1);
  useFrame(({ camera }) => {
    if (!stage.assembled && stage.models.length === 2) game.markAssembled();
    const t = stage.reducedMotion ? 0 : game.time;
    const m = game.model, title = ['title','starting'].includes(game.state);
    const w = camera.aspect * 8;
    camera.position.set(.28 * Math.sin(t * .35), .13 * Math.cos(t * .5), 11.62);
    camera.lookAt(0,0,0);
    const x = title ? .63 : m.x;
    const y = title ? (w < 8 ? .42 : .505) : m.y;
    ship.current.position.set((x-.5) * w, (.5-y) * 8, 0);
    ship.current.rotation.set(title ? .81 : .59, Math.PI + (title ? -.55 : m.bank * .5), title ? .29 : -m.bank);
    ship.current.scale.setScalar(Math.min(.76,w*.081) * (title ? 1.68 : .82));
    if (prev.current !== m.lastHit && performer.current) {
      if (m.lastHit >= 0) performer.current.play(m.replay >= 0 ? 'barrel_roll' : 'bank_turn');
      prev.current = m.lastHit;
    }
    const chosen = title ? [0,1,2,3] : m.order;
    rings.current.forEach((obj,i) => {
      const [rx, ry] = m.rings[i];
      const lit = chosen.includes(i);
      const playing = m.replay >= 0 && m.order[m.replay-1] === i;
      obj.position.set((rx-.5) * w * 1.17, (.5-ry) * 8 * 1.17, -2);
      obj.scale.setScalar(Math.min(1, .38 + w*.074) * (lit ? .56 : 1) * (playing ? 1.6 : 1));
      obj.rotation.z = (i%2 ? 1 : -1) * t * .49;
      flashes.current[i].material.opacity = playing ? 1 : lit ? .55 : .3;
    });
    links.current.forEach((mesh, i) => {
      mesh.visible = i < chosen.length-1 || (chosen.length === 6 && i === 5);
      if (!mesh.visible) return;
      const a = rings.current[chosen[i]].position;
      const b = rings.current[chosen[(i+1)%6]].position;
      mesh.position.lerpVectors(a,b,.5);
      mesh.rotation.z = Math.atan2(b.y-a.y,b.x-a.x);
      mesh.scale.x = a.distanceTo(b);
      mesh.material.color.set(hues[chosen[i]]);
    });
  });
  return (
    <>
      <Cosmos sunset />
      <fog attach="fog" args={['#b12f72', 14, 39]} />
      <Valley game={game} stage={stage} />
      <Softboxes strength={.26} />
      <hemisphereLight args={['#99aaff','#ea40af', 1.7]} />
      <directionalLight position={[-5,6,2]} intensity={2.6} color="#d6f4ff" />
      <pointLight position={[0,0,-6]} intensity={72} color="#ff7690" />
      <Dust game={game} stage={stage} color="#ffc3ee" width={23} height={23} depth={12} position={[0,0,-4]} size={.031} />
      <Model name="starlane-pilot-ring" stage={stage} url={base+'starlane-pilot-ring/model.glb'}
        need={['ring_frame','ring_glow','accent_glow','accent_frame','accent_fins','pylon']} visible={false}
        onReady={scene => {
          rings.current.forEach((root,i) => {
            if (root.getObjectByName('accent_glow')) return;
            const clone = scene.clone();
            clone.visible = true;
            clone.scale.setScalar(.25);
            const frame = clone.getObjectByName('accent_frame');
            frame.material = frame.material.clone();
            frame.material.color.set(hues[i]);
            for (const part of ['pylon','ring_glow','ring_frame']) clone.getObjectByName(part).visible = false;
            const glow = clone.getObjectByName('accent_glow');
            glow.material = glow.material.clone();
            glow.material.color.set(hues[i]);
            glow.material.emissive.copy(glow.material.color);
            root.add(clone);
          });
        }} />
      {hues.map((color,i) => (
        <group key={color}>
          <mesh ref={el => links.current[i] = el}>
            <boxGeometry args={[1,.018,.018]} /><meshBasicMaterial toneMapped={false} />
          </mesh>
          <group ref={el => rings.current[i] = el}>
            <mesh scale={[.76, 1.5, .68]} rotation-y={.6}>
              <octahedronGeometry args={[.16]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={.37} flatShading />
            </mesh>
            <Glow color={color} scale={2.4} ref={el => flashes.current[i] = el} />
            <Glow color={color} scale={[1.45,.3,1]} />
          </group>
        </group>
      ))}
      <group ref={ship}>
        <Model name="starlane-pilot-ship" stage={stage} url={base+'starlane-pilot-ship/model.glb'}
          need={['pilot_head','ship_body','pilot_spine','wings','fuselage','canopy']} onReady={fitShip} position={[0,-.45,0]} />
        {hull && createPortal(<Livery />, hull)}
        <group ref={exhaust} position={[0,0,-1.34]} />
        <Glow color="#ff593c" scale={2.15} position={[0,0,-1.26]} opacity={.83} />
        <Glow color="#ffe5a4" scale={.85} position={[0,0,-1.31]} />
        {[-1,1].map(side => <Glow key={side} position={[side*1.32,0,-.23]} color="#3ff6ff" scale={.68} />)}
      </group>
      <Trail target={exhaust} game={game} stage={stage} drift={[0,-2.6,3.3]} color="#fe83ab" length={64} />
    </>
  );
}
