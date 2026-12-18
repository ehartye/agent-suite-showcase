// Pointer and keys share a continuous play surface. Keep a quick tap alive
// until the next fixed step even if both edges arrive in a single frame.
export function controls() {
  const input = { x: 0.5, y: 0.5, dx: 0, dy: 0, aspect: 1, active: false };
  const keys = { ArrowUp: 'up', ArrowDown: 'downArrow', ArrowLeft: 'left', ArrowRight: 'right', Space: 'space' };
  const taps = new Set();
  const clamp = x => Math.max(0, Math.min(1, x));
  let lastX, lastY;
  function clear() {
    taps.clear();
    for (const key of Object.values(keys)) input[key] = false;
    input.down = input.pointer = input.pressed = input.released = false;
    lastX = input.x;
    lastY = input.y;
  }
  function hold(key, value) {
    input[key] = value;
    if (value) input.active = true;
    const down = input.space || input.pointer;
    if (down !== input.down) {
      input.down = down;
      input[down ? 'pressed' : 'released'] = true;
    }
  }
  clear();
  return {
    input, clear,
    move(x, y) {
      input.active = true;
      input.x = clamp(x);
      input.y = clamp(y);
    },
    pointer: down => hold('pointer', down),
    key(code, value) {
      const key = keys[code];
      if (!key) return false;
      if (value) taps.add(key);
      hold(key, value);
      return true;
    },
    advance(dt) {
      const held = key => Number(input[key] || taps.has(key));
      input.x = clamp(input.x + (held('right') - held('left')) * dt * 0.58);
      input.y = clamp(input.y + (held('downArrow') - held('up')) * dt * 0.58);
      input.dx = input.x - lastX;
      input.dy = input.y - lastY;
      lastX = input.x;
      lastY = input.y;
    },
    consume() {
      taps.clear();
      input.pressed = input.released = false;
    },
  };
}
