const patterns = [
  [[.2,.62],[.32,.34],[.53,.26],[.77,.43],[.68,.72],[.45,.6]],
  [[.17,.46],[.36,.62],[.46,.28],[.64,.42],[.82,.26],[.72,.76]],
  [[.2,.28],[.45,.35],[.24,.76],[.56,.64],[.79,.72],[.74,.23]],
];

export function create() {
  return {
    x: .5, y: .77, bank: 0, rings: patterns[0], order: [], replay: -1,
    lastHit: -10, tone: -1, lastTone: -10,
    progress: { label: 'Constellations', value: 0, goal: 3 },
  };
}

export function step(m, input, dt, beat, play) {
  const dx = input.x - m.x;
  const dy = input.y - m.y;
  if (input.active) {
    const speed = Math.min(1, 1.25 * dt / Math.max(.01, Math.hypot(dx,dy)));
    m.x = Math.max(.08, Math.min(.92, m.x + dx * speed));
    m.y = Math.max(.19, Math.min(.88, m.y + dy * speed));
    m.bank += (Math.max(-.6, Math.min(.6, -dx * 5)) - m.bank) * .16;
  }
  if (m.replay >= 0) {
    const idx = Math.floor((beat - m.lastHit) * 2) - 1;
    if (idx >= m.order.length) {
      m.rings = patterns[m.progress.value % patterns.length];
      m.order = [];
      m.replay = -1;
    } else if (idx >= m.replay) {
      play(m.order[idx], 95, .36);
      m.replay++;
    }
    return;
  }
  if (!input.active) return;
  const ring = m.rings.findIndex(([x,y], i) => !m.order.includes(i) && Math.hypot(m.x-x, m.y-y) < .094);
  if (ring >= 0) {
    m.order.push(ring);
    m.lastHit = beat;
    play(ring, 100, .72);
    if (m.order.length === m.rings.length) {
      m.progress.value++;
      m.replay = 0;
    }
  } else {
    const tone = Math.round((1 - m.y) * 5 + m.x * 2);
    if ((tone !== m.tone || input.pressed) && beat - m.lastTone > .35) {
      play(tone, 54, .24, 48);
      m.tone = tone;
      m.lastTone = beat;
    }
  }
}
