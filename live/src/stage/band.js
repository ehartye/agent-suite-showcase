// The band: box 1 performs felucca live-scores (beeps songs arranged for felucca's four parts). Two decks take
// turns: a new song starts on the idle deck while the old one fades out, then its notes are released unheard.
// The visitor's notes lock to the harmony span sounding now.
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

const FADE_OUT = 0.3;

export class Band {
  constructor(audio, { onSection, onTrack } = {}) {
    this.audio = audio;
    this.decks = audio.decks.map((d) => ({ ...d, player: null, score: null, stopTimer: null }));
    this.active = -1;
    this.player = null;
    this.score = null;
    this.track = -1;
    this.section = null;
    this.startSec = 0;
    this.onSection = onSection;
    this.onTrack = onTrack;
    this.switching = Promise.resolve();
  }

  /** Part role by the score's part names, e.g. { pad: 0, bass: 1 }. */
  get roles() {
    return Object.fromEntries((this.score?.parts ?? []).map((p) => [p.name, p.part]));
  }

  /**
   * Start a song on the idle deck. `loop` (default true, as every piece plays) false plays the score once: a round
   * of a /play/ game ends with the song. The player's timer runs until stop(), so a round calls stop() at its end.
   */
  play(index, file, { loop = true } = {}) {
    this.switching = this.switching.then(() => this.#play(index, file, loop));
    return this.switching;
  }

  async #play(index, file, loop = true) {
    const { ctx, lib } = this.audio;
    const score = await loadScore(file);
    const next = this.active < 0 ? 0 : 1 - this.active;
    const deck = this.decks[next];
    const old = this.decks[this.active];
    // The idle deck may still be releasing an earlier song: silence it before it takes the stage.
    clearTimeout(deck.stopTimer);
    deck.player?.stop();
    deck.live.flush();
    const now = ctx.currentTime;
    const at = now + 0.08;
    deck.bus.gain.cancelScheduledValues(now);
    deck.bus.gain.setValueAtTime(0, now);
    deck.bus.gain.setValueAtTime(0, at);
    deck.bus.gain.linearRampToValueAtTime(1, at + 0.03);
    deck.score = score;
    deck.player = lib.playScore(deck.live, score, {
      loop,
      atSec: at,
      onSection: (s) => {
        if (this.decks[this.active] !== deck) return;
        this.section = s.name;
        this.onSection?.(s);
      },
    });
    if (old) {
      old.bus.gain.cancelScheduledValues(now);
      old.bus.gain.setValueAtTime(old.bus.gain.value, now);
      old.bus.gain.linearRampToValueAtTime(0, now + FADE_OUT);
      // The fading player stays on its deck until it is stopped, so a quick second switch (or stop()) reaches it.
      const player = old.player;
      old.stopTimer = setTimeout(() => {
        if (old.player !== player) return;
        player?.stop();
        old.player = null;
      }, FADE_OUT * 1000 + 40);
    }
    this.active = next;
    this.player = deck.player;
    this.score = score;
    this.track = index;
    this.section = null;
    this.startSec = at;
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

  /** Stop both decks: every note the band started is released. */
  stop() {
    for (const d of this.decks) {
      clearTimeout(d.stopTimer);
      d.player?.stop();
      d.player = null;
    }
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
