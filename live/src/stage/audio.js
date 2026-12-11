// One AudioContext, two feluccas. The band (box 1) performs a beeps-composed score; the hand (box 2) is the
// visitor's instrument. Both sum into one master with headroom and a safety limiter. Mute happens after the meter,
// so a muted page still measures what it would play.
import { felucca } from '../plugins.js';

const SAMPLE_RATE = 48000;

export async function startAudio({ muted = false } = {}) {
  const lib = await felucca();
  const ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' });
  if (ctx.state !== 'running') await ctx.resume();

  const bandBus = new GainNode(ctx, { gain: 1 });
  const handBus = new GainNode(ctx, { gain: 1 });
  const master = new GainNode(ctx, { gain: 0.78 });
  const limiter = new DynamicsCompressorNode(ctx, { threshold: -4, knee: 0, ratio: 20, attack: 0.002, release: 0.12 });
  const meter = new AnalyserNode(ctx, { fftSize: 2048 });
  const out = new GainNode(ctx, { gain: muted ? 0 : 1 });
  bandBus.connect(master);
  handBus.connect(master);
  master.connect(limiter).connect(meter).connect(out).connect(ctx.destination);

  const band = await lib.startFelucca({ context: ctx, destination: bandBus });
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
  const onVisibility = () => {
    if (document.hidden) ctx.suspend();
    else if (!userPaused) ctx.resume();
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    lib,
    ctx,
    band,
    hand,
    bandBus,
    handBus,
    master,
    /** Everything the visitor hears, before the mute (for pictures and checks). */
    meter,
    level: () => level(meter),
    /** The band before its bus fader: what is still ringing inside box 1. */
    bandLevel: () => level(band.analyser),
    handLevel: () => level(hand.analyser),
    get muted() { return out.gain.value === 0; },
    setMuted(m) { out.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.02); },
    pause(p) { userPaused = p; return p ? ctx.suspend() : ctx.resume(); },
    pump() { band.pump(); hand.pump(); },
    async close() {
      document.removeEventListener('visibilitychange', onVisibility);
      await band.close();
      await hand.close();
      await ctx.close();
    },
  };
}
