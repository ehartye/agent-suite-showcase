export const height = aspect => Math.max(7.36, 5.4 / aspect);
export const barX = i => i % 4 - 1.5;
export const barY = i => 4.1 - Math.floor(i / 4) * .95;
export const initial = [1,-1,1,-1, 1,1,-1,-1, 1,-1,1,-1, 1,1,-1,-1];

export function create() {
  return {
    tilt: [...initial], hit: Array(16).fill(null), selected: -1, playing: false,
    balls: [], drops: 0, lastBeat: -10,
    progress: { label: 'Chimes lit', value: 0, goal: 16 },
  };
}

export function destination(index, tilt) {
  // Rebound off a side rail if a vane sends a pearl out of bounds.
  const col = index % 4;
  const next = col + tilt;
  return index + 4 + (next < 0 || next > 3 ? 0 : tilt);
}

export function step(m, input, dt, beat, play) {
  const h = height(input.aspect);
  const x = (input.x - .5) * h * input.aspect;
  const y = 2.86 + (.5 - input.y) * h;
  const col = Math.min(3, Math.max(0, Math.floor(x + 2)));
  const row = Math.min(3, Math.max(0, Math.round((4.1 - y) / .95)));
  m.selected = row * 4 + col;
  if (input.pressed) {
    m.playing = true;
    m.tilt[m.selected] *= -1;
    play(col + (3 - row), 65, .18);
  }
  if (!m.playing) return;
  if (beat >= m.lastBeat + 1.5 - 1e-6) {
    m.balls.push({ from: -1, to: m.drops % 4, start: beat });
    m.drops++;
    m.lastBeat = beat;
  }
  for (const ball of m.balls) {
    if (beat < ball.start + 1 || ball.to >= 16) continue;
    const i = ball.to;
    if (m.hit[i] === null) m.progress.value++;
    m.hit[i] = beat;
    play(i % 4 + (3 - Math.floor(i / 4)), 88, .38);
    ball.from = i;
    ball.to = destination(i, m.tilt[i]);
    ball.start += 1;
  }
  while (m.balls[0]?.to >= 16 && beat >= m.balls[0].start + 1) m.balls.shift();
}

// A ballistic arc between consecutive chimes. Keep a committed path in flight
// so a switch can be changed for the next pearl without teleporting this one.
export function position(ball, beat) {
  const t = Math.min(1, Math.max(0, beat - ball.start));
  const dropping = ball.from < 0;
  const x = dropping ? barX(ball.to) : barX(ball.from);
  const y = dropping ? 5.58 : barY(ball.from) + .2;
  const end = ball.to >= 16 ? .48 : barY(ball.to) + .2;
  const dx = barX(ball.to) - x;
  const rebound = !dropping && !dx ? Math.sign(x) * .37 * Math.sin(Math.PI * t) : 0;
  return [x + dx * t + rebound, y + (end - y) * t * t + (dropping ? 0 : t * (1 - t) * 1.1), .38];
}
