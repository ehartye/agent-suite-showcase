import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import { Model } from '../stage/Stage.jsx';
import { Batch, Dust, Glow, seeded, Softboxes, usePainting, usePerformer } from '../scenery/Workshop.jsx';
import { Cosmos, Trail } from '../scenery/Cosmos.jsx';
import { heroX, star } from './core.mjs';

const base = import.meta.env.BASE_URL + 'models/';
const random = seeded(204);
const rocks = Array.from({ length: 220 }, () => {
  const x = (random() - .5) * 20;
  const s = .05 + random() ** 3 * .76;
  return { p: [x, -4.4 + random() * .94 + Math.sin(x)*.4, random() * 4 - 2],
    r: [random()*4,random()*3,random()*2], s: [s * 1.5, s, s], c: random() < .5 ? '#332248' : '#28274a' };
});

const starShape = new T.Shape();
for (let i = 0; i < 10; i++) {
  const a = i * Math.PI / 5;
  const r = i % 2 ? .09 : .21;
  starShape[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r);
}
starShape.closePath();
const starGeo = new T.ExtrudeGeometry(starShape, { depth: .034, bevelSize: .019, bevelThickness: .035, bevelSegments: 2 });

function bands(ctx, size) {
  const g = ctx.createLinearGradient(0,0,0,size);
  for (const [i,c] of ['#442952','#e16557','#ffc38c','#c46245','#f2c281','#d6756a','#622854','#df7a55','#f5d490','#9e4c65','#603155'].entries()) g.addColorStop(i/10,c);
  ctx.fillStyle = g;
  ctx.fillRect(0,0,size,size);
  const rand = seeded(231);
  for (let i = 0; i < 340; i++) {
    const y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(0,y);
    ctx.bezierCurveTo(220,y-40,620,y+45,size,y-20);
    ctx.lineWidth = 1 + rand()**4 * 16;
    ctx.strokeStyle = rand() < .6 ? '#ffdfaf21' : '#74234f2a';
    ctx.stroke();
  }
}

function paintPlanet(scene, map) {
  const planet = scene.getObjectByName('planet');
  const pos = planet.geometry.attributes.position;
  const uv = new T.BufferAttribute(new Float32Array(pos.count * 2), 2);
  for (let i = 0; i < pos.count; i++) uv.setXY(i, .5 + pos.getX(i) / 4, .5 + pos.getY(i) / 3.7);
  planet.geometry.setAttribute('uv', uv);
  planet.material.vertexColors = false;
  planet.material.map = map;
  planet.material.needsUpdate = true;
  const ring = scene.getObjectByName('planet_ring').material;
  ring.color.set('#ffc8af');
  ring.transparent = true;
  ring.opacity = .26;
  ring.depthWrite = false;
}

function sealJoints(scene) {
  if (scene.getObjectByName('waistSeal')) return;
  const geometry = new T.SphereGeometry(1, 16, 10);
  const material = new T.MeshStandardMaterial({ color: '#34344c', metalness: .46, roughness: .34 });
  for (const [name, scale, y] of [['spine', .164, -.046], ['head', .12, -.01], ['shin_l', .072, 0], ['shin_r', .072, 0]]) {
    const seal = new T.Mesh(geometry, material);
    seal.name = name === 'spine' ? 'waistSeal' : name + 'Seal';
    seal.scale.set(scale, scale * .85, scale);
    seal.position.y = y;
    scene.getObjectByName(name).add(seal);
  }
}

export function JetpackScene({ game, stage }) {
  const { bind, performer } = usePerformer(game, stage, 'jetpack-courier-walker', 'float_idle', 'arm_r');
  const walker = useRef(), stars = useRef([]), satellite = useRef(), plume = useRef(), planet = useRef();
  const clouds = usePainting(bands);
  const lamps = useRef([]), held = useRef(false), flare = useRef(), collected = useRef(), packet = useRef();
  useFrame(({ camera }) => {
    if (!stage.assembled && stage.models.length === 3) game.markAssembled();
    const t = stage.reducedMotion ? 0 : game.time;
    const w = camera.aspect * 8;
    const m = game.model;
    const title = ['title', 'starting'].includes(game.state);
    camera.position.set(Math.sin(t * .46) * .22, Math.cos(t * .35) * .09, 11.62);
    camera.lookAt(0, 0, 0);
    planet.current.position.x = w * .44;
    planet.current.scale.setScalar(Math.min(2.48, .99 + w * .14));
    const y = m.launched ? m.y : .43 + .026 * Math.sin(t * 1.6);
    walker.current.position.set((heroX - .5) * w, (.5 - y) * 8, 0);
    walker.current.rotation.z = stage.reducedMotion ? -.2 : -.24 - .52 * m.v;
    walker.current.scale.setScalar((title ? 1.22 : .91) * Math.min(1, .49 + w * .073));
    if (held.current !== m.thrust && performer.current) {
      performer.current.play(m.thrust ? 'thrust_hop' : 'land_brace');
      held.current = m.thrust;
    }
    plume.current.scale.y = m.thrust ? 1.9 + .12 * Math.cos(t * 24) : .65;
    collected.current.material.opacity = .39 * m.glow;
    const charged = m.delivery > .24 ? 3 : m.collected.length % 3;
    lamps.current.forEach((lamp,i) => {
      lamp.material.emissiveIntensity = i < charged ? 1.7 : .04;
    });
    satellite.current.position.set(.54 * w, 3.2 + Math.sin(t * 1.3) * .11, -5);
    satellite.current.rotation.z = Math.sin(t * .73) * .24;
    flare.current.material.opacity = .36 + (1 - m.delivery) * m.delivery * 3;
    packet.current.visible = m.delivery > 0;
    packet.current.position.lerpVectors(satellite.current.position, walker.current.position, m.delivery);
    const first = Math.max(0, Math.floor(m.flight - 3));
    stars.current.forEach((obj, idx) => {
      const i = first + idx;
      const p = star(i, m.flight);
      obj.visible = !m.collected.includes(i);
      obj.position.set((p.x - .5) * w, (.5 - p.y) * 8, 0);
      obj.rotation.z = Math.sin(t * 1.8 + i) * .17;
      obj.rotation.y = Math.sin(t * 1.5 + i * .5) * .71;
      obj.scale.setScalar(Math.min(1, .57 + w * .045));
    });
  });
  return (
    <>
      <Cosmos />
      <Softboxes strength={.18} />
      <hemisphereLight args={['#adb7ff', '#59357a', 1.17]} />
      <directionalLight position={[-5, 6, -2]} intensity={3.4} color="#fff5c8" />
      <pointLight position={[-2, 2, 3]} intensity={20} color="#fff3cc" />
      <pointLight position={[2,-1,1]} intensity={15} color="#58c7ff" />
      <group ref={planet} position={[4,-.08,-13]} rotation={[.02,.12,-.22]}>
        <Glow position={[0,.3,-.8]} color="#ff9460" scale={10} opacity={.86} />
        <Model name="jetpack-courier-planet" url={base+'jetpack-courier-planet/model.glb'} stage={stage}
          need={['planet','planet_ring','orbital_marker_0','orbital_marker_1']} onReady={scene => paintPlanet(scene, clouds)} />
        <group rotation={[.38,0,-.245,'ZXY']}>
          {[2.49,2.58,2.84,2.89,3.2,3.57,3.62,3.78].map((r,i) => (
            <mesh key={r} rotation-x={Math.PI/2}>
              <torusGeometry args={[r,i%3 ? .009 : .024,6,144]} />
              <meshBasicMaterial color="#ffd1af" transparent opacity={.53} depthWrite={false} />
            </mesh>
          ))}
        </group>
      </group>
      <group ref={satellite} rotation-x={.34} scale={.83}>
        <Model name="jetpack-courier-buoy" url={base+'jetpack-courier-buoy/model.glb'} stage={stage}
          need={['buoy_hull','landing_pad','solar_wings','beacon_lamp']} />
        {[-1,0,1].map((x,i) => (
          <mesh key={x} ref={el => lamps.current[i] = el} position={[x*.28, .12, .37]}>
            <sphereGeometry args={[.098,12,10]} />
            <meshStandardMaterial color="#8f4416" emissive="#ffb228" metalness={.5} />
          </mesh>
        ))}
        <Glow ref={flare} position={[0,.05,.65]} color="#8dffff" scale={3.4} />
      </group>
      <Glow ref={packet} color="#ffcf61" scale={1.6} opacity={1} />
      <Dust game={game} stage={stage} position={[0,0,-5]} color="#c1ccff" size={.031} count={900} width={28} height={28} depth={12} />
      <Batch items={rocks}><dodecahedronGeometry /><meshStandardMaterial flatShading /></Batch>
      <group ref={walker}>
        <group rotation-y={.91}>
          <Model name="jetpack-courier-walker" url={base+'jetpack-courier-walker/model.glb'} stage={stage}
            need={['arm_r','root','hips','spine','head','boot_l','boot_r']} position={[0,-1.1,0]} onReady={(scene, gltf) => {
              sealJoints(scene);
              bind(scene, gltf);
            }} />
          <Glow ref={plume} color="#4aeaff" position={[0,-.42,-.34]} scale={[.56,1,1]} opacity={.92} />
        </group>
        <Glow ref={collected} position={[0,0,.4]} color="#ffd954" scale={2.3} />
      </group>
      <Trail game={game} stage={stage} target={walker} drift={[-3,-.95,0]} color="#62eaff" />
      {Array.from({ length: 9 }, (_,i) => (
        <group key={i} ref={el => stars.current[i] = el}>
          <mesh geometry={starGeo}><meshStandardMaterial metalness={.7} roughness={.2} color="#ffd776" emissive="#ffac08" emissiveIntensity={.88} /></mesh>
          <Glow position={[0,0,-.1]} color="#ffad11" scale={1.42} opacity={.98} />
        </group>
      ))}
    </>
  );
}
