// The headless game core's loop: a fixed-step accumulator and a session that owns it, outside React.
// One R3F useFrame at priority -2 calls `session.frameUpdate(delta)`; views read the session and draw at `alpha`.
// Shape after agent-engine's engine-r3f core (examples/web3d/core), written for this game: taps are not names but
// inputs stamped on the audio clock, held in the judge's latch until a step consumes them.

/** Fixed-step accumulator. `advance(dt, onStep)` runs zero or more steps and returns how many ran. */
export function createFixedLoop({ step = 1 / 60, maxSteps = 5 } = {}) {
  const EPS = 1e-9;
  let acc = 0;
  return {
    step,
    get alpha() { return Math.min(1, Math.max(0, acc / step)); },
    advance(dt, onStep) {
      acc += dt;
      let n = 0;
      while (acc >= step - EPS && n < maxSteps) { onStep(step); acc -= step; n++; }
      if (acc >= step) acc %= step; // drop the backlog after a long stall instead of spiralling
      return n;
    },
  };
}

/**
 * The game as a plain object: a fixed-step loop, pause, and the counters a probe reports.
 * `onStep(dt)` runs the rules; the game reads its own clock (the audio clock) inside it, so pausing the audio
 * pauses the game. Latched inputs live in the judge and are consumed by the first step that runs after them, so a
 * frame that runs no step (a display faster than the step) cannot lose one.
 * @param {{ step?: number, onStep: (dt: number) => void }} opts
 */
export function createSession({ step = 1 / 60, onStep }) {
  const loop = createFixedLoop({ step });
  const session = {
    loop,
    paused: false,
    steps: 0,
    frames: 0,
    framesDrawn: 0,
    drawCalls: 0,
    /** @returns {number} interpolation alpha for drawing */
    frameUpdate(delta) {
      session.frames++;
      if (session.paused) return loop.alpha;
      loop.advance(delta, (dt) => {
        onStep(dt);
        session.steps++;
      });
      return loop.alpha;
    },
    /** Call after the renderer drew a frame (three's info.render.frame: render() calls so far). */
    markDrawn(renderCallCount) { session.framesDrawn = renderCallCount; },
  };
  return session;
}

/** "Ready" means drawn: the models assembled, a known backend, and at least two frames drawn. */
export function isReady({ assembled, backend, framesDrawn }) {
  return Boolean(assembled) && Boolean(backend) && backend !== 'unknown' && framesDrawn >= 2;
}

/** p50/p95/max of frame times (ms). */
export function frameStats(frames) {
  const f = [...frames].sort((a, b) => a - b);
  if (!f.length) return null;
  return { n: f.length, p50: f[f.length >> 1], p95: f[Math.min(f.length - 1, Math.floor(f.length * 0.95))], max: f[f.length - 1] };
}

/** Software rasterisers: WebGL works on them with no error, so only the renderer string gives them away. */
export const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic|warp/i;

/** 'hardware' or 'software' from a WebGL renderer string ('unknown' when there is none). */
export function classifyRenderer(renderer) {
  if (!renderer) return 'unknown';
  return SOFTWARE_RENDERER.test(renderer) ? 'software' : 'hardware';
}

/** Console messages that are not on the allow list (each entry a substring or RegExp). */
export function consoleGate(messages, allowed = []) {
  return messages.filter((m) => !allowed.some((a) => (a instanceof RegExp ? a.test(m) : m.includes(a))));
}
