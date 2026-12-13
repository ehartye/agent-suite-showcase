// window.__game: the state probe every /play/ page installs before React mounts. Checks read it; nothing on the
// page depends on it. `snapshot()` returns plain data copied on demand (safe through page.evaluate). The fields are
// documented in live/src/play/PROBE.md, the interface later games build on.
import { frameStats, isReady } from '../core/loop.mjs';

/**
 * @param {{ slug: string, kind: 'game'|'demo', versions: Record<string,string>, read: () => object }} opts
 * `read()` returns the page's own fields (round, audio, hud...), merged into every snapshot.
 */
export function installProbe({ slug, kind, versions, read }) {
  // The stage writes these as it mounts and draws; the page writes `errors`, `models` and `assembled`.
  const stage = {
    assembled: false,
    assembledAtFrame: 0,
    models: [],
    backend: 'unknown',
    renderer: '',
    rendererClass: 'unknown',
    framesDrawn: 0,
    drawCalls: 0,
    steps: 0,
    frames: [],
    gl: null,
    camera: null,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
  const errors = [];
  const probe = {
    slug,
    kind,
    versions,
    stage,
    errors,
    snapshot() {
      const extra = read();
      return JSON.parse(JSON.stringify({
        slug, kind, versions,
        // Ready means drawn: two frames drawn after the models were assembled, not frames of an empty scene before.
        ready: isReady({ assembled: stage.assembled, backend: stage.backend, framesDrawn: stage.assembled ? stage.framesDrawn - stage.assembledAtFrame : 0 }),
        assembled: stage.assembled,
        models: stage.models,
        backend: stage.backend,
        renderer: stage.renderer,
        rendererClass: stage.rendererClass,
        framesDrawn: stage.framesDrawn,
        drawCalls: stage.drawCalls,
        steps: stage.steps,
        frame: frameStats(stage.frames),
        gl: stage.gl,
        camera: stage.camera,
        reducedMotion: stage.reducedMotion,
        errors,
        ...extra,
      }));
    },
    /** The page calls this once every model is mounted; frames drawn before it do not count towards ready. */
    markAssembled() {
      stage.assembledAtFrame = stage.framesDrawn;
      stage.assembled = true;
    },
    /** Frame-time samples (ms) start again from now (so a measurement covers one phase of a run). */
    resetFrames() { stage.frames.length = 0; },
    test: null, // the page adds its test hooks (labelled) here
  };
  window.addEventListener('error', (e) => errors.push(String(e.message ?? e)));
  window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason?.message ?? e.reason)));
  window.__game = probe;
  return probe;
}
