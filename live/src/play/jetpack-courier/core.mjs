export function create() {
  return {
    y: .5, v: 0, flight: 0, thrust: false, launched: false, pitch: -1,
    lastNote: -1, glow: 0, delivery: 0, collected: [],
    progress: { label: 'Chords sent', value: 0, goal: 4 },
  };
}

export const heroX = .29;
// At each altitude the astronaut's melody changes. Three captured stars make a chord.
export function star(i, flight) {
  return { x: heroX + .18 * (i - flight) + .18, y: .5 + .245 * Math.sin(i * .93) };
}

export function step(m, input, dt, beat, play) {
  m.thrust = input.down || input.pressed;
  if (m.thrust) m.launched = true;
  if (!m.launched) return;
  m.flight += dt * .91;
  m.glow = Math.max(0, m.glow - dt * 2);
  m.delivery = Math.max(0, m.delivery - dt);
  if (input.pressed) m.v = Math.min(-.16, m.v);
  m.v += ((m.thrust ? -.32 : .26) - m.v) * (1 - Math.exp(-dt * 6));
  m.y = Math.min(.81, Math.max(.22, m.y + m.v * dt));
  if (m.y === .81 || m.y === .22) m.v = 0;
  const pitch = Math.round((.81 - m.y) * 10);
  if ((input.pressed || pitch !== m.pitch) && beat - m.lastNote > .18) {
    play(pitch, 72, .32, 55);
    m.lastNote = beat;
    m.pitch = pitch;
  }

  const i = Math.round(m.flight - 1);
  if (i < 0 || i <= (m.collected.at(-1) ?? -1)) return;
  const target = star(i, m.flight);
  if (Math.abs(target.x - heroX) > .085 || Math.abs(target.y - m.y) > .14) return;
  m.glow = 1;
  m.collected.push(i);
  if (m.collected.length > 6) m.collected.splice(0, 3);
  if (m.collected.length % 3) play(pitch + 2, 102, .68, 60);
  else {
    m.delivery = 1;
    m.progress.value++;
    for (const n of [0, 1, 2]) play(n, 80, .95, 60);
  }
}
