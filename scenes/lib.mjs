// Shared agent-sprites generator helpers for the six concept scenes.
// Every mark is a named native shape; a scene emits one operations array.

export const T = '#00000000';
export const cellAt = (i, cols = 8) => `${Math.floor(i / cols)},${i % cols}`;
export const wave = (i, n, ph = 0) => Math.sin(2 * Math.PI * (i / n + ph));
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = Math.round;

export class P {
  constructor(ops, cell) {
    this.ops = ops;
    this.cell = cell;
    this.n = 0;
  }
  at(cell) {
    return new P(this.ops, cell);
  }
  mark(type, name, color, params) {
    const op = { command: 'draw', type, cell: this.cell, name: `${name}_${this.n++}`, ...params };
    if (color) op.color = color;
    this.ops.push(op);
  }
  fillOpts(o) {
    return o && o.pattern ? { pattern: o.pattern, color2: o.c2 ?? T } : {};
  }
  rect(name, x, y, w, h, c, o) {
    if (w <= 0 || h <= 0) return;
    this.mark('rect', name, c, { x: R(x), y: R(y), w: R(w), h: R(h), filled: true, ...this.fillOpts(o), ...(o?.erase ? { erase: true } : {}) });
  }
  px(name, x, y, c) {
    this.rect(name, x, y, 1, 1, c);
  }
  line(name, x1, y1, x2, y2, c, width) {
    this.mark('line', name, c, { x1: R(x1), y1: R(y1), x2: R(x2), y2: R(y2), ...(width > 1 ? { width } : {}) });
  }
  pline(name, pts, c, width) {
    this.mark('polyline', name, c, { points: pts.map((p) => p.map(R)), ...(width > 1 ? { width } : {}) });
  }
  poly(name, pts, c, o) {
    this.mark('polygon', name, c, { points: pts.map((p) => p.map(R)), filled: true, ...this.fillOpts(o), ...(o?.erase ? { erase: true } : {}) });
  }
  ell(name, cx, cy, rx, ry, c, o) {
    this.mark('ellipse', name, c, { cx: R(cx), cy: R(cy), rx: Math.max(1, R(rx)), ry: Math.max(1, R(ry)), filled: true, ...this.fillOpts(o), ...(o?.erase ? { erase: true } : {}) });
  }
  circ(name, cx, cy, r, c, o) {
    this.mark('circle', name, c, { cx: R(cx), cy: R(cy), r: Math.max(1, R(r)), filled: true, ...this.fillOpts(o), ...(o?.erase ? { erase: true } : {}) });
  }
  ring(name, cx, cy, r, c) {
    this.mark('circle', name, c, { cx: R(cx), cy: R(cy), r: Math.max(1, R(r)), filled: false });
  }
  erase(name, pts) {
    this.poly(name, pts, null, { erase: true });
  }
  /** Vertical gradient: solid bands with a 25/50/75% dither step between each pair. */
  vgrad(name, x, y, w, h, cols) {
    const n = cols.length;
    const band = h / n;
    for (let i = 0; i < n; i++) {
      const y0 = y + i * band;
      this.rect(name, x, y0, w, Math.ceil(band) + 1, cols[i]);
      if (i < n - 1) {
        const step = Math.max(1, Math.floor(band / 4));
        this.rect(`${name}_d`, x, y0 + band - step * 2, w, step, cols[i], { pattern: 'sparse', c2: cols[i + 1] });
        this.rect(`${name}_d`, x, y0 + band - step, w, step, cols[i + 1], { pattern: 'checker', c2: cols[i] });
        this.rect(`${name}_d`, x, y0 + band, w, step, cols[i + 1], { pattern: 'sparse', c2: cols[i] });
      }
    }
  }
  /** Dithered halo on transparent: dense core, checker middle, sparse rim. */
  glow(name, cx, cy, r, c, core) {
    this.circ(`${name}_rim`, cx, cy, r, c, { pattern: 'sparse' });
    if (r >= 4) this.circ(`${name}_mid`, cx, cy, r * 0.45, c, { pattern: 'checker' });
    if (core) this.circ(`${name}_core`, cx, cy, Math.max(1, r * 0.3), core);
  }
  stars(name, x, y, w, h, count, seed, cols) {
    const r = rng(seed);
    for (let i = 0; i < count; i++) {
      this.px(name, x + r() * w, y + r() * h, cols[Math.floor(r() * cols.length)]);
    }
  }
}

/** The recurring vizard: navy hat with an amber band, blue robe, white beard, mint orb. */
export const WIZ = {
  hat: '#2b2a6b',
  hatLit: '#41418f',
  band: '#f5b553',
  robe: '#4a5fc1',
  robeLit: '#6f86e8',
  robeDark: '#33408f',
  trim: '#f3e9d2',
  skin: '#e7a977',
  beard: '#f3e9d2',
  orb: '#7fe0c8',
  orbHot: '#e6fff8',
  staff: '#8a5a3b',
  line: '#141233',
};

/**
 * Draw the vizard. (x, y) is the bottom centre of the robe. `size` 1 is ~12x24 px.
 * pose: { view: 'front'|'back'|'side', arms: 'down'|'up'|'forward'|'spread', staff: 'left'|'right'|'up'|null, lift, flip, orb }
 */
export function wizard(p, x, y, pose = {}, s = 1) {
  const { view = 'front', arms = 'down', staff = 'left', lift = 0, flip = false, orb = 1, tilt = 0 } = pose;
  const f = (dx) => (flip ? -dx : dx);
  y -= lift;
  const W = 6 * s; // half robe width at hem
  const top = y - 15 * s;
  // staff behind body
  const sx = x + f(-8 * s);
  const staffTop = staff === 'up' ? top - 10 * s : top - 3 * s;
  if (staff) {
    p.rect('wiz_staff', sx, staffTop, Math.max(1, s), y - staffTop, WIZ.staff);
  }
  // robe
  p.poly('wiz_robe', [[x - W, y], [x - 3 * s, top], [x + 3 * s, top], [x + W, y]], WIZ.robe);
  p.poly('wiz_robe_lit', [[x + f(1 * s), top + 1], [x + f(3 * s), top], [x + f(W), y], [x + f(2 * s), y]], view === 'back' ? WIZ.robeDark : WIZ.robeLit);
  p.rect('wiz_hem', x - W, y - Math.max(1, s), 2 * W + 1, Math.max(1, s), WIZ.trim);
  // arms / sleeves
  const sl = (dx, dy, w, h) => p.rect('wiz_sleeve', x + f(dx) - (flip ? w - 1 : 0), top + dy, w, h, WIZ.robeDark);
  if (arms === 'down') {
    sl(-5 * s, 3 * s, 2 * s, 7 * s);
    sl(3 * s, 3 * s, 2 * s, 7 * s);
  } else if (arms === 'up') {
    p.poly('wiz_sleeve', [[x - 3 * s, top + 3 * s], [x - 7 * s, top - 5 * s], [x - 5 * s, top - 6 * s], [x - 1 * s, top + 2 * s]], WIZ.robeDark);
    p.poly('wiz_sleeve', [[x + 3 * s, top + 3 * s], [x + 7 * s, top - 5 * s], [x + 5 * s, top - 6 * s], [x + 1 * s, top + 2 * s]], WIZ.robeDark);
    if (view !== 'back') {
      p.rect('wiz_hand', x - 7 * s, top - 7 * s, 2 * s, 2 * s, WIZ.skin);
      p.rect('wiz_hand', x + 5 * s, top - 7 * s, 2 * s, 2 * s, WIZ.skin);
    }
  } else if (arms === 'spread') {
    p.poly('wiz_sleeve', [[x - 3 * s, top + 3 * s], [x - 9 * s, top + 6 * s], [x - 9 * s, top + 8 * s], [x - 2 * s, top + 6 * s]], WIZ.robeDark);
    p.poly('wiz_sleeve', [[x + 3 * s, top + 3 * s], [x + 9 * s, top + 6 * s], [x + 9 * s, top + 8 * s], [x + 2 * s, top + 6 * s]], WIZ.robeDark);
    if (view !== 'back') {
      p.rect('wiz_hand', x - 11 * s, top + 6 * s, 2 * s, 2 * s, WIZ.skin);
      p.rect('wiz_hand', x + 9 * s, top + 6 * s, 2 * s, 2 * s, WIZ.skin);
    }
  } else if (arms === 'forward') {
    sl(-5 * s, 3 * s, 2 * s, 5 * s);
    sl(3 * s, 3 * s, 2 * s, 5 * s);
  }
  // head
  const hy = top - 4 * s;
  if (view === 'back') {
    p.rect('wiz_neck', x - 2 * s, hy + 1 * s, 4 * s, 3 * s, WIZ.robeDark);
    p.rect('wiz_hair', x - 3 * s, hy + 1 * s, 1 * s, 3 * s, WIZ.beard);
    p.rect('wiz_hair', x + 2 * s, hy + 1 * s, 1 * s, 3 * s, WIZ.beard);
  } else {
    p.rect('wiz_face', x - 2 * s, hy, 4 * s, 3 * s, WIZ.skin);
    p.poly('wiz_beard', [[x - 3 * s, hy + 2 * s], [x + 3 * s, hy + 2 * s], [x + f(1 * s), hy + 8 * s], [x - f(1 * s), hy + 7 * s]], WIZ.beard);
    if (view === 'front') {
      p.px('wiz_eye', x - 1 * s, hy + 1 * s, WIZ.line);
      p.px('wiz_eye', x + 1 * s, hy + 1 * s, WIZ.line);
    } else {
      p.px('wiz_eye', x + f(1 * s), hy + 1 * s, WIZ.line);
    }
  }
  // hat with a bent tip
  const hb = hy + 1 * s;
  const tipX = x + f(tilt * s + 3 * s);
  p.poly('wiz_hat', [[x - 6 * s, hb], [x - 2 * s, hb - 4 * s], [tipX - f(1 * s), hb - 10 * s], [tipX + f(3 * s), hb - 9 * s], [x + 2 * s, hb - 4 * s], [x + 6 * s, hb]], WIZ.hat);
  p.poly('wiz_hat_lit', [[x + f(1 * s), hb - 1], [x + f(2 * s), hb - 4 * s], [tipX, hb - 9 * s], [x + f(4 * s), hb]], WIZ.hatLit);
  p.rect('wiz_band', x - 4 * s, hb - 2 * s, 8 * s + 1, Math.max(1, s), WIZ.band);
  // orb
  if (staff) {
    const oy = staffTop - 1 * s;
    if (orb > 1) p.glow('wiz_orb_glow', sx, oy, (2 + orb) * s, WIZ.orb);
    p.circ('wiz_orb', sx, oy, Math.max(1, s * (orb > 1 ? 1.5 : 1)), WIZ.orb);
    p.px('wiz_orb_hot', sx, oy, WIZ.orbHot);
  }
}

/** A tiny pixie sprite: 3x3 body with a glow. */
export function pixie(p, x, y, c, bright = false) {
  if (bright) {
    p.rect('pixie', x - 1, y, 3, 1, c);
    p.rect('pixie', x, y - 1, 1, 3, c);
  } else {
    p.px('pixie', x + 1, y, c);
    p.px('pixie', x - 1, y, c);
  }
  p.px('pixie_core', x, y, '#ffffff');
}

/** Standard scene scaffold: new project sized to the art, with N cells in an 8-wide grid. */
export function newScene(name, w, h, cells) {
  return [{ command: 'new', name, size: `${w}x${h}`, rows: Math.ceil(cells / 8), cols: Math.min(8, cells), palette: 'db-32' }];
}

export function tag(ops, name, cells, fps) {
  ops.push({ command: 'group', sub: 'create', name, cells, fps });
}

export function emit(ops) {
  process.stdout.write(JSON.stringify(ops) + '\n');
}
