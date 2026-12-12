// One AudioContext and its feluccas. The band (box 1) performs a beeps-composed score on one of two decks, so a new
// song can start on the idle deck while the old one fades out and releases unheard (felucca's notes-off lets
// releases and reverb ring); the hand (box 2) is the visitor's instrument. Both sum into one master with headroom and a safety limiter. Mute happens after the meter,
// so a muted page still measures what it would play.
import { felucca } from '../plugins.js';

const SAMPLE_RATE = 48000;

// Start loading felucca's host as soon as a page imports this, so the click only has to create the context.
const feluccaLib = felucca();

export async function startAudio({ muted = false } = {}) {
  // Create and resume the context before the first await: Safari and iOS only honour the click's gesture
  // until the handler yields.
  const ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' });
  const resumed = ctx.resume();
  const lib = await feluccaLib;
  await resumed;

  const handBus = new GainNode(ctx, { gain: 1 });
  const master = new GainNode(ctx, { gain: 0.78 });
  const limiter = new DynamicsCompressorNode(ctx, { threshold: -4, knee: 0, ratio: 20, attack: 0.002, release: 0.12 });
  const meter = new AnalyserNode(ctx, { fftSize: 2048 });
  let isMuted = !!muted;
  const out = new GainNode(ctx, { gain: isMuted ? 0 : 1 });
  handBus.connect(master);
  master.connect(limiter).connect(meter).connect(out).connect(ctx.destination);

  const decks = [];
  for (let i = 0; i < 2; i++) {
    const bus = new GainNode(ctx, { gain: 0 });
    const post = new AnalyserNode(ctx, { fftSize: 2048 });
    bus.connect(master);
    bus.connect(post);
    decks.push({ live: await lib.startFelucca({ context: ctx, destination: bus }), bus, post });
  }
  const hand = await lib.startFelucca({ context: ctx, destination: handBus });

  const bufs = new Map();
  const level = (an) => {
    if (!bufs.has(an)) bufs.set(an, new Float32Array(an.fftSize));
    const buf = bufs.get(an);
    an.getFloatTimeDomainData(buf);
    let sum = 0, peak = 0;
    for (const v of buf) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
    return { rms: Math.sqrt(sum / buf.length), peak };
  };

  // A hidden tab throttles timers, so scheduled note-offs could be skipped and drone: pause the clock instead.
  let userPaused = false;
  // Some browsers refuse a resume without a fresh gesture; then the visitor's next key or tap resumes it.
  const resumeOnGesture = () => {
    if (!document.hidden && !userPaused) ctx.resume();
  };
  const onVisibility = () => {
    if (document.hidden) return ctx.suspend();
    if (userPaused) return;
    ctx.resume();
    setTimeout(() => {
      if (ctx.state === 'running') return;
      window.addEventListener('pointerdown', resumeOnGesture, { once: true, capture: true });
      window.addEventListener('keydown', resumeOnGesture, { once: true, capture: true });
    }, 300);
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    lib,
    ctx,
    decks,
    hand,
    handBus,
    master,
    /** How many dB the safety limiter is taking off right now (0 when it is idle). */
    limiting: () => limiter.reduction,
    /** Everything the visitor hears, before the mute (for pictures and checks). */
    meter,
    level: () => level(meter),
    /** The band before its faders: everything still ringing in either deck. */
    bandLevel: () => {
      const [a, b] = decks.map((d) => level(d.live.analyser));
      return { rms: Math.max(a.rms, b.rms), peak: Math.max(a.peak, b.peak) };
    },
    /** One deck after its fader: what of it is in the mix. */
    deckLevel: (i) => level(decks[i].post),
    handLevel: () => level(hand.analyser),
    get muted() { return isMuted; },
    setMuted(m) {
      isMuted = !!m;
      out.gain.setTargetAtTime(isMuted ? 0 : 1, ctx.currentTime, 0.02);
    },
    pause(p) { userPaused = p; return p ? ctx.suspend() : ctx.resume(); },
    pump() { for (const d of decks) d.live.pump(); hand.pump(); },
    async close() {
      document.removeEventListener('visibilitychange', onVisibility);
      for (const d of decks) await d.live.close();
      await hand.close();
      await ctx.close();
    },
  };
}
