export function create() {
  return {
    beam: 0.56, horn: 0, note: null, cooldown: 0, elapsed: 0,
    boats: [0.19, 0.54, 0.85].map((x, i) => ({ x, sign: i === 2 ? -1 : 1, charge: 0, safe: false })),
    progress: { label: 'Ships guided', value: 0, goal: 6 },
  };
}

export function step(m, input, dt, beat, play) {
  m.elapsed += dt;
  m.cooldown -= dt;
  m.horn = Math.max(0, m.horn - dt);
  if (input.active) {
    m.beam += (input.x - m.beam) * (1 - Math.exp(-14 * dt));
    const note = Math.round(m.beam * 7);
    if (input.pressed) {
      m.horn = 0.8;
      play(note % 3, 102, 0.7, 41);
    }
    if (note !== m.note && m.cooldown <= 0) {
      m.note = note;
      m.cooldown = 0.17;
      play(note, 72, 0.45, 52);
    }
  }
  for (const b of m.boats) {
    if (b.safe) {
      b.x += dt * b.sign * 0.145;
      if (b.x < -0.14 || b.x > 1.14) {
        b.sign *= -1;
        b.x = b.sign > 0 ? 0.08 : 0.92;
        b.safe = false;
        b.charge = 0;
      }
    } else {
      const lit = input.active && Math.abs(m.beam - b.x) < 0.104;
      b.charge = Math.max(0, b.charge + dt * (lit ? 1.45 : -0.55));
      if (b.charge >= 1) {
        b.safe = true;
        m.progress.value++;
        play(0, 100, 0.85, 48);
        play(2 + Math.floor(b.x * 3), 92, 1.2);
      }
    }
  }
}
