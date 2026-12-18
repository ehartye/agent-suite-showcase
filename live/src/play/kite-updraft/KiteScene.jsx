import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useLoader, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { screen } from '../stage/atmosphere.js';
import { valley, silk } from './sky.js';

const assets = ['kite-updraft-kite','kite-updraft-world','kite-updraft-gust'];
const urls = assets.map(n => import.meta.env.BASE_URL + 'models/' + n + '/model.glb');
const braid = ['#ee321e', '#ffe286', '#08768a'];
const samples = 150;

// A strip follows the last seconds of flight. Write the same vertices on
// every frame so the music and ribbons can continue indefinitely.
function Ribbons({ game, target, scale }) {
  const strips = useRef();
  const path = useMemo(() => Array.from({length:samples}, () => new THREE.Vector3()), []);
  const step = useRef(-1), round = useRef(-1);
  useFrame(() => {
    const t = game.reducedMotion ? 0 : game.time;
    if (!target.current || game.state === 'paused' || game.state === 'ended') return;
    const index = Math.floor(game.time*60);
    const width = scale.current;
    const start = target.current.position;
    if (round.current !== game.round) {
      path.forEach(p => p.copy(start));
      round.current = game.round;
    }
    if (step.current !== index) {
      for (let j=samples-1;j>0;j--) path[j].copy(path[j-1]);
      path[0].copy(start);
      step.current=index;
    }
    strips.current.children.forEach((strip, k) => {
      const pos = strip.geometry.attributes.position;
      for (let j=0;j<samples;j++) {
        const p = path[j];
        const u = j/(samples-1);
        const phase = 15*u-t*2.1+k*.42;
        const x = p.x+width*(-5*u+.22*Math.sin(phase)+.12*(k-1));
        const y = p.y-width*(.08+1.8*u+.36*Math.sin(phase*1.37)+.09*(k-1));
        const radius = width*(1-u)*(.045+.02*Math.sin(phase)+.035*game.model.pulse);
        for (let side=0;side<2;side++) {
          pos.setXYZ(j*2+side, x, y+(side*2-1)*radius, p.z-.24-u-.04*k);
        }
      }
      pos.needsUpdate = true;
    });
  });
  return <group ref={strips}>{braid.map(color=>
    <mesh key={color} frustumCulled={false}>
      <planeGeometry args={[1,1,1,samples-1]} />
      <meshBasicMaterial color={color} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>)}</group>;
}

function Meadow({ world }) {
  const trees = useRef();
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const rand = THREE.MathUtils.seededRandom;
    rand(216);
    // Place every fir on the slope of the imported valley.
    world.updateMatrixWorld(true);
    const down = new THREE.Raycaster();
    down.ray.direction.set(0,-1,0);
    const hills = world.getObjectByName('hills');
    for(let i=0;i<trees.current.count;i++) {
      const x = (rand()-.5)*30, z = -11+rand()*12;
      down.ray.origin.set(x,16,z);
      const ground = down.intersectObject(hills)[0]?.point.y ?? 0;
      const size = .18 + rand()*.62 + Math.abs(x)*.025;
      dummy.position.set(x,ground+size*.35,z);
      dummy.scale.set(size,size,size);
      dummy.updateMatrix();
      trees.current.setMatrixAt(i,dummy.matrix);
      trees.current.setColorAt(i,new THREE.Color().setHSL(.42+rand()*.08,.56,.09+rand()*.19));
    }
    trees.current.instanceMatrix.needsUpdate = true;
    trees.current.instanceColor.needsUpdate = true;
  }, [world]);
  return <instancedMesh ref={trees} args={[null,null,1300]}>
    <latheGeometry args={[[[0,-.87],[.36,-.68],[.2,-.24],[.32,-.26],[.135,.22],[.23,.18],[0,.93]].map(([x,y])=>new THREE.Vector2(x,y)),7]} />
    <meshStandardMaterial flatShading side={THREE.DoubleSide} />
  </instancedMesh>;
}

export function KiteScene({ game, stage }) {
  const [kite,world,gust] = useLoader(GLTFLoader,urls);
  const flyer = useRef(), sky = useRef(), scale = useRef(1);
  const tails = useMemo(() => Array.from({length:5},(_,i)=>kite.scene.getObjectByName('tail_'+i)),[kite]);
  const rings = useMemo(() => game.model.echoes.map(() => {
    const ring = gust.scene.clone();
    ring.traverse(node => {
      if (node.isMesh) node.material = new THREE.MeshBasicMaterial({
        color: node.name === 'gust_outer' ? '#fff8d0' : '#ffcc6b', transparent:true, depthWrite:false,
      });
    });
    return ring;
  }), [game,gust]);
  useLayoutEffect(() => {
    // Stretch four printed panels between the GLB spars, with a slight
    // billow behind the bridle. The GLB sail has unfilled sections.
    const sail = kite.scene.getObjectByName('sail');
    const panels = new THREE.BufferGeometry();
    panels.setAttribute('position',new THREE.Float32BufferAttribute([
      0,.1,.2, 0,0,.95, -.65,0,.25, 0,0,-.73, .65,0,.25,
    ],3));
    panels.setIndex([0,1,2,0,2,3,0,3,4,0,4,1]);
    sail.geometry = panels;
    sail.material = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 v; void main(){v=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: silk, side: THREE.DoubleSide,
    });
    world.scene.getObjectByName('hill_center').scale.y=.42;
    world.scene.getObjectByName('hill_west').scale.y=.57;
    world.scene.getObjectByName('hill_east').scale.y=.57;
    for (let i=0;i<4;i++) {
      const tower = world.scene.getObjectByName('tower_'+i);
      tower.position.x = [-6.2,-2.8,3.5,7.9][i];
      tower.position.z = [-1,1,2,-1][i];
      tower.scale.setScalar([.73,.51,.55,.82][i]);
    }
    stage.models = [...assets];
    game.markAssembled();
  }, [kite,world,game,stage]);

  useFrame(({camera}) => {
    const m = game.model;
    const t = stage.reducedMotion ? 0 : game.time;
    camera.position.set(.21*Math.sin(t*.53),8+.075*Math.sin(t*.87),15);
    camera.lookAt(0,8,3);
    const height = 2*Math.tan(camera.fov*Math.PI/360)*12;
    const width = height*camera.aspect;
    const idle = game.state === 'title' || game.state === 'starting';
    const s = scale.current = Math.min(1.8, width*.275);
    const x = idle ? .61+.064*Math.sin(t*.84) : m.x;
    const y = idle ? .347+.042*Math.cos(t*1.23) : m.y;
    const bank = idle ? -.32+.17*Math.sin(t*.87) : m.bank;
    flyer.current.position.set((width-1.1*s)*(x-.5),8+height*(.5-y),3);
    flyer.current.scale.setScalar(s*(1+.055*m.pulse));
    flyer.current.rotation.set(.11+.07*Math.sin(1.4*t),.28*Math.cos(t*1.3),bank);
    sky.current.material.uniforms.t.value = t;
    sky.current.material.uniforms.aspect.value = camera.aspect;
    let px=0, py=-.73;
    tails.forEach((tail,i)=>{
      const bend = -.49+.47*Math.sin(t*3.8-i*.97) - bank*.45;
      px+=.42*Math.sin(bend);
      py-=.42*Math.cos(bend);
      tail.position.set(px,py,0);
      tail.rotation.z = bend;
    });
    rings.forEach((ring,i) => {
      const echo = m.echoes[i];
      const age = echo.age;
      ring.position.set((width-1.1*s)*(echo.x-.5),8+height*(.5-echo.y),2.65);
      ring.rotation.set(1.27,.23,age);
      ring.scale.setScalar(s*(.31+age*.66));
      ring.visible = age < 1.1;
      ring.traverse(node => {
        if (node.isMesh) node.material.opacity=Math.max(0,.72-age*.66);
      });
    });
  },-1);
  return <>
    <mesh ref={sky} frustumCulled={false} renderOrder={-5}>
      <planeGeometry args={[2,2]} />
      <shaderMaterial uniforms={{t:{value:0},aspect:{value:1}}} vertexShader={screen} fragmentShader={valley} depthWrite={false} />
    </mesh>
    <fog attach="fog" args={['#ffa672',12,44]} />
    <hemisphereLight args={['#fffceb','#804745',2]} />
    <directionalLight color="#fff1ba" position={[-8,4,3]} intensity={3.2} />
    <primitive object={world.scene} />
    <Meadow world={world.scene} />
    <group ref={flyer}>
      <primitive object={kite.scene} />
    </group>
    <Ribbons game={game} target={flyer} scale={scale} />
    {rings.map((ring,i)=><primitive object={ring} key={i} />)}
  </>;
}
