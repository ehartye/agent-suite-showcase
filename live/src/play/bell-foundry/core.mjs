export const height = aspect => Math.max(4.7, 5.45 / aspect);
export const beadX = i => (i - 3.5) * .48;

export function create() {
  return {
    loop: Array(8).fill(null), tick: -1, selected: -1, bead: -1, last: -1,
    age: [10, 10, 10, 10], strikes: 0, played: -1,
    progress: { label: 'Loop notes', value: 0, goal: 8 },
  };
}

export function step(m, input, dt, beat, play) {
  const h = height(input.aspect);
  const x = (input.x - .5) * h * input.aspect;
  const y = 1.7 + (.5 - input.y) * h;
  const tick = Math.floor(Math.max(0, beat));
  const slot = tick % 8;
  const erase = y < .75;
  m.bead = erase ? Math.max(0, Math.min(7, Math.round(x * (1 - .62 * .68865 / h) / .48 + 3.5))) : -1;
  m.selected = erase ? -1 : Math.max(0, Math.min(3, Math.floor(x / .9 + 2)));
  for (let i = 0; i < 4; i++) m.age[i] += dt;

  // Sound immediately, then let the clockwork repeat the gesture on the next turn.
  let bell = tick !== m.tick ? m.loop[slot] : null;
  const write = !erase && (input.pressed || (input.down && m.selected !== m.last));
  if (write) {
    bell = m.selected;
    m.loop[slot] = bell;
  } else if (erase && input.pressed) {
    m.loop[m.bead] = null;
    if (m.bead === slot) bell = null;
  }
  if (bell !== null) {
    play(bell, write ? 98 : 74, .68, 52);
    m.age[bell] = 0;
    m.strikes++;
    m.played = bell;
  }
  m.last = input.down ? m.selected : -1;
  m.tick = tick;
  m.progress.value = m.loop.filter(note => note !== null).length;
}
