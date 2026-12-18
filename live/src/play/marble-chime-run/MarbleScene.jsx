import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Model } from '../stage/Stage.jsx';
import { Batch, Dust, Glow, seeded, Softboxes, usePainting } from '../scenery/Workshop.jsx';
import { barX, barY, height, position } from './core.mjs';

const base = import.meta.env.BASE_URL + 'models/';
const palette = ['#ff8d7e', '#ffc86b', '#9dffc2', '#60eaf7'];
const plants = [], petals = [], stems = [], stamens = [];
const rand = seeded(327);
for (const side of [-1, 1]) {
  for (let i = 0; i < 72; i++) {
    const x = side * (2.92 + rand() * 8);
    const z = rand() * 7 - 4;
    const h = .6 + rand() * 3;
    const tilt = (rand() - .5) * 1.3;
    plants.push({ p: [x, .1, z], s: [.08 + rand() * .31, h, .12], r: [.2, rand() - .5, tilt],
      c: ['#146260', '#155345', '#1f8573', '#1b7479'][i%4] });
    if (i % 6 === 0) {
      stems.push({ p: [x, h / 2 - .6, z], s: [.025, h + .8, .025] });
      const y = h - .2;
      stamens.push({ p: [x, y, z], s: [.13,.15,.13] });
      for (let j = 0; j < 12; j++) {
        const a = j * Math.PI / 6;
        petals.push({ p: [x + .21 * Math.sin(a), y, z + .21 * Math.cos(a)],
          s: [.125, .31, .08], r: [.85 + .45*(j%2), a, 0, 'YXZ'], c: j%2 ? '#ff9989' : '#fff1bf' });
      }
    }
  }
}

// A painted, mist-laden grove behind the foreground reeds.
function bamboo(ctx, size) {
  const random = seeded(13);
  const g = ctx.createRadialGradient(430, 350, 10, 500, 500, 560);
  g.addColorStop(0, '#fffab5');
  g.addColorStop(.29, '#55c7a3');
  g.addColorStop(.72, '#105767');
  g.addColorStop(1, '#011f31');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 95; i++) {
    ctx.save();
    ctx.translate(random()*size, -random()*150);
    ctx.rotate(random()*.38-.19);
    ctx.globalAlpha = .045 + i * .0035;
    ctx.fillStyle = '#032c39';
    const w = 4 + random()*15;
    for (let j = 0; j < 8; j++) {
      ctx.fillRect(-w/2, j*150, w, 148);
      ctx.fillRect(-w*.62, j*150, w*1.24, 5);
      for (let k = 0; k < 5; k++) {
        const a = random()*6;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a)*27, j*150 + Math.sin(a)*27, 26, 3.8, a, 0, Math.PI*2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = i % 4 ? '#ccffe61c' : '#66fbff16';
    ctx.beginPath();
    ctx.arc(random()*size, random()*size, random()*13, 0, Math.PI*2);
    ctx.fill();
  }
}

function engraving(ctx, size) {
  ctx.scale(size/4.28, size/5);
  const g = ctx.createLinearGradient(0, 0, 0, 5);
  g.addColorStop(0, '#16414c');
  g.addColorStop(.55, '#0d293e');
  g.addColorStop(1, '#061727');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4.28, 5);
  ctx.strokeStyle = '#b6d6aa46';
  ctx.lineWidth = .009;
  for (let i = 0; i < 16; i++) {
    const x = barX(i) + 2.14, y = 5.2 - barY(i);
    for (const r of [.28, .37, .4]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x, y - .47);
    ctx.lineTo(x, y + .47);
    ctx.stroke();
    for (const dx of [-1, 1]) {
      if (Math.abs(barX(i) + dx) < 2 && i < 12) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + dx, y + .95);
        ctx.stroke();
      }
    }
  }
}

const preview = [{ from: -1, to: 0, start: 0 }, { from: 6, to: 9, start: 0 }, { from: 11, to: 14, start: 0 }];

export function MarbleScene({ game, stage }) {
  const grove = usePainting(bamboo), board = usePainting(engraving);
  const collars = useRef([]), bars = useRef([]), lights = useRef([]), balls = useRef([]), cursor = useRef();
  useFrame(({ camera }, dt) => {
    const m = game.model;
    const t = stage.reducedMotion ? 0 : game.time;
    const title = ['title', 'starting'].includes(game.state);
    const h = height(camera.aspect);
    const x = title && camera.aspect > 1 ? -.165 * h * camera.aspect : 0;
    const y = 2.86 - (title && camera.aspect <= 1 ? .126 * h : 0);
    camera.position.set(x + Math.sin(t * .5) * .25, y + .22, .36 + h / .68865);
    camera.lookAt(x, y, .36);
    if (stage.models.length < 3) return;
    if (!stage.assembled) game.markAssembled();
    cursor.current.visible = m.selected >= 0;
    cursor.current.position.set(barX(m.selected), barY(m.selected), .52);
    bars.current.forEach(({ obj, bar }, i) => {
      const lit = m.hit[i] !== null;
      const flash = lit ? Math.exp(-6 * (game.beat - m.hit[i])) : 0;
      collars.current[i].visible = lit;
      const intensity = lit ? .52 : .075;
      bar.material.emissiveIntensity = intensity + flash * 1.7 + (i === m.selected ? .4 : 0);
      const target = -m.tilt[i] * .39;
      if (game.state !== 'paused') obj.rotation.z += (target - obj.rotation.z) * (stage.reducedMotion ? 1 : 1 - Math.exp(-dt * 24));
      lights.current[i].material.opacity = .12 + intensity * .25 + flash * .74;
    });
    const active = m.playing ? m.balls : preview;
    balls.current.forEach((obj, i) => {
      obj.visible = !!active[i];
      if (obj.visible) obj.position.set(...position(active[i], m.playing ? game.beat : .6 + .22 * Math.sin(t * 1.5 + 2*i)));
    });
  });

  return (
    <>
      <color attach="background" args={['#103647']} />
      <Softboxes strength={.32} />
      <hemisphereLight args={['#cbffed', '#622640', 1.3]} />
      <directionalLight position={[-4, 6, 4]} intensity={2.6} color="#fff2c8" />
      <pointLight position={[1, 4, -1]} intensity={30} color="#75ffcb" />
      <pointLight position={[-2, .9, 2]} intensity={6} color="#6adeff" />
      <mesh position={[0, 2, -6]}><planeGeometry args={[29, 25]} /><meshBasicMaterial map={grove} toneMapped={false} /></mesh>
      <Dust game={game} stage={stage} position={[0, 3, -.8]} color="#d3fff1" width={21} height={21} depth={7} size={.059} />
      <Batch items={plants}><sphereGeometry args={[1, 12, 10]} /><meshStandardMaterial roughness={.48} /></Batch>
      <Batch items={stems}><cylinderGeometry args={[1, 1, 1, 6]} /><meshStandardMaterial color="#409874" /></Batch>
      <Batch items={petals}><sphereGeometry args={[1, 8, 8]} /><meshStandardMaterial emissive="#801141" emissiveIntensity={.3} /></Batch>
      <Batch items={stamens}><sphereGeometry args={[1, 12, 8]} /><meshBasicMaterial color="#ffbe37" /></Batch>
      {[-2.29, 2.29].map(x => (
        <group key={x}>
          <mesh position={[x, -2, -.09]}>
            <cylinderGeometry args={[.16, .24, 4, 16]} />
            <meshStandardMaterial color="#0d3439" metalness={.62} />
          </mesh>
          <mesh position={[x, -.16, -.09]}>
            <cylinderGeometry args={[.18, .21, .22, 16]} />
            <meshStandardMaterial color="#dcb566" metalness={.85} />
          </mesh>
          <mesh position={[x, 2.7, .125]}>
            <boxGeometry args={[.035, 5, .025]} />
            <meshStandardMaterial color="#d9c185" metalness={.74} />
          </mesh>
        </group>
      ))}
      <Model url={base+'marble-chime-board/model.glb'} name="marble-chime-board" stage={stage}
        need={['frame', 'backboard', 'pegs', 'tray']} onReady={scene => {
          scene.getObjectByName('frame_left').material.color.set('#104d58');
          for (let i = 0; i < 4; i++) {
            const tier = scene.getObjectByName('tier_' + i);
            tier.scale.y = .21;
            tier.material.emissiveIntensity = .38;
          }
        }} />
      <mesh position={[0,2.7,.012]}>
        <planeGeometry args={[4.28,5]} /><meshBasicMaterial toneMapped={false} map={board} />
      </mesh>
      <Model url={base+'marble-chime-block/model.glb'} name="marble-chime-block" stage={stage}
        need={['chime_bar', 'mount_hub']} visible={false} onReady={scene => {
          bars.current.forEach((item, i) => {
            if (item.bar) return;
            const clone = scene.clone();
            clone.visible = true;
            const bar = item.bar = clone.getObjectByName('chime_bar');
            bar.material = bar.material.clone();
            bar.material.color.set(palette[i % 4]);
            bar.material.emissive.copy(bar.material.color);
            item.obj.add(clone);
          });
        }} />
      {game.model.tilt.map((_, i) => (
        <group key={i} position={[barX(i),barY(i),.34]}>
          <group ref={obj => { if (obj && !bars.current[i]) bars.current[i] = { obj }; }} />
          <mesh position-z={.15} ref={el => collars.current[i] = el}>
            <torusGeometry args={[.128, .026, 8, 30]} /><meshBasicMaterial color="#bafffb" />
          </mesh>
          <Glow color={palette[i % 4]} ref={el => lights.current[i] = el} scale={1.1} />
        </group>
      ))}
      <mesh ref={cursor}>
        <torusGeometry args={[.4,.015,8,48]} /><meshBasicMaterial color="#fffcb0" />
      </mesh>
      <Model url={base+'marble-chime-ball/model.glb'} name="marble-chime-ball" stage={stage}
        need={['marble_shell', 'marble_core']} visible={false} onReady={scene => {
          const shell = scene.getObjectByName('marble_shell').material;
          shell.transparent = true;
          shell.opacity = .76;
          shell.color.set('#dfffee');
          shell.roughness = .1;
          shell.metalness = .58;
          scene.getObjectByName('marble_core').material.emissive.set('#aaffef');
          balls.current.forEach(obj => {
            if (obj.children.length > 1) return;
            const clone = scene.clone();
            clone.visible = true;
            obj.add(clone);
          });
        }} />
      {[0,1,2,3].map(i => (
        <group key={i} ref={el => balls.current[i] = el}>
          <Glow color="#91fff2" scale={1} opacity={.7} />
        </group>
      ))}
    </>
  );
}
