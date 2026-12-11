// The band: box 1 performs felucca live-scores (beeps songs arranged for felucca's four parts) and switches
// between them cleanly. The visitor's notes lock to the harmony span sounding now.
import { scoreUrl } from '../plugins.js';

const cache = new Map();
export function loadScore(file) {
  if (!cache.has(file)) {
    cache.set(
      file,
      fetch(scoreUrl(file)).then((r) => {
        if (!r.ok) throw new Error(`score ${file}: HTTP ${r.status}`);
        return r.json();
      }),
    );
  }
  return cache.get(file);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Band {
  constructor(audio, { onSection, onTrack } = {}) {
    this.audio = audio;
    this.player = null;
    this.score = null;
    this.track = -1;
    this.section = null;
    this.onSection = onSection;
    this.onTrack = onTrack;
    this.switching = Promise.resolve();
  }

  /** Part role by the score's part names, e.g. { pad: 0, bass: 1 }. */
  get roles() {
    return Object.fromEntries((this.score?.parts ?? []).map((p) => [p.name, p.part]));
  }

  /** Play a track: fade the old one out, release its notes, wait for its tails, then start the new one. */
  play(index, file) {
    this.switching = this.switching.then(() => this.#play(index, file));
    return this.switching;
  }

  async #play(index, file) {
    const { ctx, band, bandBus } = this.audio;
    const score = await loadScore(file);
    if (this.player) {
      const t = ctx.currentTime;
      bandBus.gain.cancelScheduledValues(t);
      bandBus.gain.setValueAtTime(bandBus.gain.value, t);
      bandBus.gain.linearRampToValueAtTime(0, t + 0.14);
      await sleep(160);
      this.player.stop();
      this.player = null;
      band.flush();
      // Releases ring inside the worklet even with the bus closed: let them die before the new setup.
      for (let i = 0; i < 30 && this.audio.bandLevel().peak > 0.002; i++) await sleep(25);
    }
    this.score = score;
    this.track = index;
    this.section = null;
    const at = ctx.currentTime + 0.12;
    this.startSec = at;
    bandBus.gain.cancelScheduledValues(ctx.currentTime);
    bandBus.gain.setValueAtTime(1, at);
    this.player = this.audio.lib.playScore(band, score, {
      loop: true,
      atSec: at,
      onSection: (s) => {
        this.section = s.name;
        this.onSection?.(s);
      },
    });
    this.onTrack?.(index, score);
  }

  get beat() {
    return this.player?.beat ?? 0;
  }

  /** Beats since the score started at an audio time, not wrapped at the loop (for scheduling ahead). */
  beatAt(sec) {
    return this.score ? ((sec - this.startSec) * this.score.bpm) / 60 : 0;
  }

  /** Audio time of an absolute beat. */
  timeOf(beat) {
    return this.startSec + (beat * 60) / this.score.bpm;
  }

  /** Chord tones (pitch classes) sounding at an absolute beat. */
  tonesAt(beat) {
    const s = this.score;
    if (!s?.harmony?.length) return this.tones;
    const b = ((beat % s.lengthBeats) + s.lengthBeats) % s.lengthBeats;
    const h = s.harmony.find((x) => b >= x.beat && b < x.beat + x.beats) ?? s.harmony[0];
    return h.tones.length ? h.tones : this.tones;
  }

  /** Pitch classes of the chord sounding now (falls back to the score's first chord). */
  get tones() {
    const h = this.player?.harmony ?? this.score?.harmony?.[0];
    return h?.tones?.length ? h.tones : [0, 2, 4, 7, 9];
  }

  get chord() {
    return (this.player?.harmony ?? null)?.chord ?? null;
  }

  /** The chord tone nearest a MIDI note. */
  snap(midi) {
    return snapToTones(midi, this.tones);
  }

  /** The i-th chord tone upward from a MIDI floor (0 = the first tone at or above floor). */
  degree(i, floor, tonesIn = this.tones) {
    const tones = [...tonesIn].sort((a, b) => a - b);
    const start = floor - (floor % 12);
    const out = [];
    for (let o = 0; out.length <= i + tones.length; o += 12) for (const pc of tones) if (start + o + pc >= floor) out.push(start + o + pc);
    return out[i];
  }

  stop() {
    this.player?.stop();
    this.player = null;
  }
}

export function snapToTones(midi, tones) {
  let best = midi, dist = 99;
  for (let d = 0; d <= 6; d++) {
    for (const m of [midi - d, midi + d]) {
      if (tones.includes(((m % 12) + 12) % 12) && d < dist) {
        best = m;
        dist = d;
      }
    }
    if (dist < 99) break;
  }
  return best;
}
