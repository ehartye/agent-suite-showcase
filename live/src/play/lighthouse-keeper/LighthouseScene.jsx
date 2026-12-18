import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from 'three';
import { screen } from '../stage/atmosphere.js';
import { sky, ocean } from './sea.js';

const assets = ['lighthouse', 'lighthouse-bay', 'lighthouse-ship'];
const urls = assets.map(n => import.meta.env.BASE_URL + 'models/' + n + '/model.glb');

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64,64,0,64,64,64);
  for (const [p,a] of [[0,1],[.1,.72],[.3,.3],[.7,.045],[1,0]]) g.addColorStop(p, 'rgba(255,255,255,' + a + ')');
  ctx.fillStyle = g;
  ctx.fillRect(0,0,128,128);
  return new THREE.CanvasTexture(canvas);
}

function Glow({ map, color, position, size }) {
  return <sprite position={position} scale={[size,size,1]}>
    <spriteMaterial map={map} color={color} blending={THREE.AdditiveBlending} depthWrite={false} transparent />
  </sprite>;
}

export function LighthouseScene({ game, stage }) {
  const [tower, bay, ship] = useLoader(GLTFLoader, urls);
  const skyMesh = useRef(), seaMesh = useRef(), light = useRef(), flotilla = useRef(), spotlight = useRef(), cliff = useRef();
  const glow = useMemo(glowTexture, []);
  const boats = useMemo(() => game.model.boats.map(() => ship.scene.clone()), [ship,game]);
  const uniforms = useMemo(() => ({ t:{value:0}, aspect:{value:1}, towerX:{value:0}, beamX:{value:0},
    boats:{value:game.model.boats.map(()=>new THREE.Vector4())} }), []);
  useEffect(() => {
    bay.scene.getObjectByName('sea').visible = false;
    bay.scene.getObjectByName('beam_cone').visible = false;
    for (let i=0;i<4;i++) bay.scene.getObjectByName('marker_'+i).visible = false;
    const hull = ship.scene.getObjectByName('hull').material;
    // Keep the imported deck above the new fairing.
    hull.visible = false;
    tower.scene.getObjectByName('railing').visible = false;
    const lamp = tower.scene.getObjectByName('lamp');
    lamp.material.emissiveIntensity = 8;
    stage.models = [...assets];
    game.markAssembled();
  }, [tower, bay, ship, stage, game]);

  // Fair the slatted GLB hull with a continuous, tapered keel.
  const keel = useMemo(() => {
    const points = [];
    for (const [z, width] of [[-1.55,.18],[-1.25,.45],[-.75,.615],[.65,.62],[1.15,.50],[1.76,0]]) {
      for (const [x,y] of [[-width,.57],[-width*.81,.12],[-width*.55,-.14],[width*.55,-.14],[width*.81,.12],[width,.57],[-width,.57]]) {
        points.push(x,y,z);
      }
    }
    const mesh = new THREE.PlaneGeometry(1,1,6,5);
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(points,3));
    mesh.computeVertexNormals();
    return mesh;
  }, []);
  const aim = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const aspect = camera.aspect, mobile = aspect < 1;
    const model = game.model;
    const t = stage.reducedMotion ? 0 : game.time;
    const beam = game.state === 'title' ? 0.76 + .15*Math.sin(t*.37) : model.beam;
    const x = -Math.min(.22 * aspect * 16.7, 8);
    const idle = game.state === 'title' || game.state === 'starting';
    const scale = mobile ? 1.16 : idle ? 1.23 : 1.37;
    // Drift with the swell, holding the harbor in the same frame.
    camera.position.set(.18*Math.sin(t*.57),4.65+.06*Math.sin(t*.91),18);
    camera.lookAt(0, idle ? 3.08 : 4.25, 0);
    light.current.position.set(x,1,-3);
    light.current.scale.setScalar(scale);
    cliff.current.position.set(x,0,-3);
    cliff.current.scale.set(.39,.47,.23);
    const beamX = (beam-.5)*11.3*aspect;
    const lamp = spotlight.current;
    tower.scene.getObjectByName('socket_beam').getWorldPosition(lamp.position);
    aim.set(beamX,.05,4);
    lamp.lookAt(aim);
    lamp.scale.set(1,1,lamp.position.distanceTo(aim));
    uniforms.t.value=t;
    uniforms.aspect.value=aspect;
    uniforms.towerX.value=x;
    uniforms.beamX.value=beamX;
    skyMesh.current.material.uniforms = uniforms;
    seaMesh.current.material.uniforms = uniforms;
    flotilla.current.children.forEach((group, i) => {
      const b = model.boats[i];
      const z = [3.3, 4, 2.8][i] - (idle ? 1.7 : 0);
      const s = mobile ? .56 : .94;
      group.position.set((b.x-.5)*(18-z)*.82*aspect, .085+.056*Math.sin(t*2+i), z);
      group.scale.setScalar(s);
      uniforms.boats.value[i].set(group.position.x,z,s*b.sign,Number(b.safe));
      group.rotation.set(.04*Math.cos(t*2+i),1.06*b.sign,.055*Math.sin(t*2+i));
      const lantern = group.children[1];
      group.children[5].intensity = b.charge*3 + model.horn*2;
      lantern.scale.setScalar(1.3 + b.charge*1.35 + .16*Math.sin(t*3));
      lantern.material.color.set(b.safe ? '#ffaa11' : '#43fff9');
    });
  });
  return <>
    <mesh ref={skyMesh} name="sky" frustumCulled={false} renderOrder={-5}>
      <planeGeometry args={[2,2]} />
      <shaderMaterial uniforms={uniforms} vertexShader={screen} fragmentShader={sky} depthWrite={false} />
    </mesh>
    <mesh ref={seaMesh} name="ocean" rotation-x={-Math.PI/2} position-z={-39}>
      <planeGeometry args={[300,120]} />
      <shaderMaterial uniforms={uniforms} vertexShader={`
        varying vec3 world;
        void main(){
          world=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
        }`} fragmentShader={ocean} />
    </mesh>
    <hemisphereLight args={['#97cfff','#5e4398',1.6]} />
    <directionalLight position={[6,4,2]} intensity={2.8} color="#ffdcaa" />
    <directionalLight position={[-2,4,-6]} intensity={4} color="#51f9fc" />
    <primitive object={bay.scene} ref={cliff} />
    <group ref={light}>
      <primitive object={tower.scene} />
      {[4.45,4.66].map(y => <mesh position-y={y} key={y} rotation-x={1.57}>
        <torusGeometry args={[.83,.017,5,40]} /><meshStandardMaterial color="#16233a" />
      </mesh>)}
      {Array.from({length:12},(_,i) => <mesh key={i} position={[.83*Math.sin(i*.524),4.48,.83*Math.cos(i*.524)]}>
        <cylinderGeometry args={[.015,.015,.4,5]} /><meshStandardMaterial color="#16233a" />
      </mesh>)}
      {[1.05,2.45,3.85].map((y,i)=><mesh key={y} position={[0,y,.91-i*.1]}>
        <boxGeometry args={[.13,.26,.025]} /><meshBasicMaterial color="#ffe9a5" />
      </mesh>)}
      <pointLight position={[0,4.8,.8]} color="#ffa426" intensity={7} distance={5} />
      <Glow map={glow} position={[0,4.77,.55]} color="#ffae35" size={4} />
    </group>
    <group ref={spotlight}>
      <mesh rotation-x={-Math.PI/2} position-z={.5}>
        <cylinderGeometry args={[.14,1.55,1,48,1,true]} />
        <shaderMaterial transparent depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending}
          vertexShader={`varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
          fragmentShader={`varying vec2 v; void main(){gl_FragColor=vec4(1.,.77,.34,(.12+.18*v.y)*(.42+.58*abs(cos(v.x*6.283))));}`} />
      </mesh>
    </group>
    <group ref={flotilla}>{boats.map((b,i) => <group key={i}>
      <primitive object={b} />
      <Glow map={glow} position={[0,2.98,.58]} color="#7cfffa" size={1.5} />
      <mesh geometry={keel}><meshStandardMaterial color="#872521" side={THREE.DoubleSide} flatShading /></mesh>
      {[-1,1].map(side=><group key={side} position={[side*.426,.93,-.32]}>
        {[-.35,0,.35].map(z=><mesh key={z} position-z={z}>
          <boxGeometry args={[.02,.21,.21]} /><meshBasicMaterial color="#ffdf84" />
        </mesh>)}
      </group>)}
      <pointLight intensity={0} color="#ffdd70" position={[0,1,1]} distance={3} />
    </group>)}</group>
  </>;
}
