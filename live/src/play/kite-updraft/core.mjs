export function create() {
  return {
    notes: 0, x: .58, y: .36, bank: 0, wind: 0, distance: 0, lastNote: -1, lastBeat: -1,
    pulse: 0, progress: { label: 'Wind phrases', value: 0, goal: 5 },
    echoes: Array.from({length: 6}, () => ({ x: 0, y: 0, age: 2 })),
  };
}

// The kite follows the visitor with inertia. A sustained gust draws a figure
// eight about the tether point, so staying in one place still plays a tune.
export function step(m, input, dt, beat, play) {
  for (const echo of m.echoes) echo.age += dt;
  m.pulse = Math.max(0, m.pulse - dt * 1.9);
  if (!input.active) return;
  if (input.pressed) m.wind = 0;
  if (input.down) m.wind += dt * 2.3;
  const dx = .14 + input.x*.72 + (input.down ? .095*Math.sin(m.wind) : 0) - m.x;
  const dy = .2 + input.y*.58 - (input.down ? .085*Math.sin(2*m.wind) : 0) - m.y;
  const damping = 1 - Math.exp(-dt*7);
  m.x += dx*damping;
  m.y += dy*damping;
  m.bank += (Math.max(-.72, Math.min(.72, -dx*4)) - m.bank)*damping;
  m.distance += Math.hypot(dx,dy)*damping;
  const count = Math.floor(beat*2);
  const tone = Math.max(0, Math.round((.86-m.y)*8));
  if (input.pressed || (m.lastBeat !== count && (input.down || m.distance > .075 || tone !== m.lastNote))) {
    m.lastNote = tone;
    m.lastBeat = count;
    m.distance = 0;
    m.pulse = 1;
    const index = m.notes;
    play(tone + (input.down && index%2 ? 2 : 0), 91, .52, 56);
    const echo = m.echoes[index % m.echoes.length];
    Object.assign(echo, { x:m.x, y:m.y, age:0 });
    m.notes = index + 1;
    if (m.notes % 4 === 0) {
      m.progress.value++;
      play(0, 85, 1.6, 46);
    }
  }
}
