// The R3F stage every /play/ page shares (agent-engine engine-r3f): one <Canvas>, one useFrame at priority -2 that
// feeds the headless session's fixed-step loop, renderer counters for the probe, and GLB loading that marks the
// models assembled only once they are mounted with every node the game needs.
import { Component, Suspense, useEffect, useMemo } from 'react';
import { Canvas, useFrame, useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { classifyRenderer } from '../core/loop.mjs';

const FRAME_SAMPLES = 600;

/** The renderer string of a WebGL context: RENDERER unless it is masked, then the unmasked one from
 * WEBGL_debug_renderer_info if the browser gives it. Chromium masks RENDERER as "WebKit WebGL" and unmasks through
 * the extension. Firefox's RENDERER is a sanitised bucket ("..., or similar"); its extension is deprecated (Firefox
 * warns once when a page asks for it) and gives the same bucket by default, so a Firefox page does not ask: the
 * string is reported as it is and classified 'masked', and play-check reads the device itself on a blank page of its
 * own. A string that stays masked is reported as it is and classified 'masked'. */
export function rendererString(gl) {
  const plain = String(gl.getParameter(gl.RENDERER) ?? '');
  if (plain && classifyRenderer(plain) !== 'masked') return plain;
  if (/, or similar\s*$/i.test(plain)) return plain; // Firefox's sanitised bucket: the extension adds nothing but a warning
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const unmasked = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '') : '';
  return unmasked || plain;
}

/** The one place the fixed-step game is driven from R3F, ahead of every view; also the probe's counters. */
function Sim({ session, stage }) {
  useFrame((state, delta) => {
    stage.alpha = session.frameUpdate(Math.min(delta, 0.25));
    stage.steps = session.steps;
    const f = stage.frames;
    f.push(delta * 1000);
    if (f.length > FRAME_SAMPLES) f.shift();
    // three r186: render() bumps info.render.frame and resets `calls` at its start, so this reads the previous
    // frame's draw calls and the number of render() calls so far.
    const info = state.gl.info;
    session.drawCalls = info.render.calls;
    session.markDrawn(info.render.frame);
    stage.drawCalls = session.drawCalls;
    stage.framesDrawn = session.framesDrawn;
    stage.gl = { geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? 0, calls: info.render.calls, triangles: info.render.triangles };
    const p = state.camera.position;
    stage.camera = [p.x, p.y, p.z].map((v) => +v.toFixed(5));
  }, -2);
  return null;
}

/**
 * A GLB from agent-meshes, mounted as is. `need` lists node names the game looks up; a missing one fails the load
 * with a clear error instead of a model that silently lacks a part.
 */
export function Model({ url, name, need = [], stage, onReady, ...props }) {
  const gltf = useLoader(GLTFLoader, url);
  const scene = useMemo(() => {
    for (const n of need) if (!gltf.scene.getObjectByName(n)) throw new Error(`model ${name} (${url}) has no node "${n}"`);
    return gltf.scene;
  }, [gltf, name, url, need]);
  useEffect(() => {
    if (!stage.models.includes(name)) stage.models.push(name);
    onReady?.(scene, gltf);
  }, [scene, gltf, name, stage, onReady]);
  return <primitive object={scene} {...props} />;
}

/** A model that fails to load or assemble is reported to the page (probe errors, a visible message), not swallowed. */
class StageErrors extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err) {
    this.props.onError(String(err?.message ?? err));
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * @param {{ session: object, stage: object, onError: (msg: string) => void, camera?: object, children: any }} props
 * `stage.assembled` must be set by the page once its models are mounted (see Model's onReady).
 */
export function Stage({ session, stage, onError, camera, children }) {
  return (
    <Canvas
      dpr={[1, 2]}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      camera={camera ?? { fov: 45, near: 0.1, far: 400, position: [0, 3, 12] }}
      onCreated={({ gl, scene }) => {
        stage.three = { gl, scene }; // live objects for in-page checks; never copied into a snapshot
        const ctx = gl.getContext();
        stage.backend = gl.capabilities.isWebGL2 ? 'webgl2' : 'webgl1';
        stage.renderer = rendererString(ctx);
        stage.rendererClass = classifyRenderer(stage.renderer);
        gl.domElement.addEventListener('webglcontextlost', () => onError('webglcontextlost'));
      }}
    >
      <Sim session={session} stage={stage} />
      <StageErrors onError={onError}>
        <Suspense fallback={null}>{children}</Suspense>
      </StageErrors>
    </Canvas>
  );
}
