// The controls around a piece, in the DOM so they work with a keyboard, a screen reader and touch:
// a start curtain, the track switcher, the world switcher, a few knobs, mute and the current section.

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) n.append(kid.nodeType ? kid : document.createTextNode(kid));
  return n;
};

function radioRow(label, items, onPick, keyHint) {
  const row = el('div', { class: 'rail-group', role: 'radiogroup', 'aria-label': label });
  const buttons = items.map((item, i) =>
    el('button', { type: 'button', role: 'radio', 'aria-checked': 'false', class: 'chip', 'data-i': i, onclick: () => onPick(i), title: item.blurb ?? '' }, item.name),
  );
  row.addEventListener('keydown', (e) => {
    const cur = buttons.findIndex((b) => b === document.activeElement);
    if (cur < 0) return;
    const next = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? cur + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? cur - 1 : null;
    if (next == null) return;
    e.preventDefault();
    const n = (next + buttons.length) % buttons.length;
    buttons[n].focus();
    onPick(n);
  });
  row.append(el('span', { class: 'rail-label' }, label, keyHint ? el('kbd', {}, keyHint) : null), ...buttons);
  return {
    node: row,
    select(i) {
      buttons.forEach((b, j) => {
        b.setAttribute('aria-checked', String(i === j));
        b.tabIndex = i === j ? 0 : -1;
      });
    },
  };
}

export function createHud(cfg, handlers) {
  const root = document.getElementById('hud');
  const status = el('p', { class: 'now', 'aria-live': 'polite' }, '');
  const tracks = radioRow('Song', cfg.tracks, (i) => handlers.track(i), 'T');
  const worlds = radioRow('World', cfg.worlds, (i) => handlers.world(i), 'W');
  const knobs = el('div', { class: 'rail-group knobs' });
  const knobInputs = {};
  for (const k of cfg.knobs) {
    const id = `knob-${k.id}`;
    const input = el('input', { type: 'range', id, min: 0, max: 1, step: 0.01, value: k.value, 'aria-describedby': `${id}-hint` });
    input.addEventListener('input', () => handlers.knob(k.id, Number(input.value)));
    knobInputs[k.id] = input;
    knobs.append(el('label', { class: 'knob', for: id }, el('span', {}, k.label), input, el('small', { id: `${id}-hint`, class: 'sr-only' }, k.hint ?? '')));
  }
  const mute = el('button', { type: 'button', class: 'chip mute', 'aria-pressed': 'false', onclick: () => handlers.mute() }, 'Mute');
  const rail = el(
    'nav',
    { class: 'rail', 'aria-label': `${cfg.title} controls`, hidden: true },
    el('a', { class: 'home', href: import.meta.env.BASE_URL }, '← Gallery'),
    tracks.node,
    worlds.node,
    knobs,
    mute,
  );
  const begin = el('button', { type: 'button', class: 'begin', onclick: () => handlers.start() }, cfg.begin ?? 'Begin');
  const curtain = el(
    'section',
    { class: 'curtain', 'aria-labelledby': 'piece-title' },
    el('a', { class: 'home', href: import.meta.env.BASE_URL }, '← Gallery'),
    el('p', { class: 'eyebrow' }, 'agent-sprites · agent-felucca · agent-vizard'),
    el('h1', { id: 'piece-title' }, cfg.title),
    el('p', { class: 'lede' }, cfg.lede),
    begin,
    el('p', { class: 'howto' }, cfg.howto),
    el('p', { class: 'fine' }, 'Sound plays from your speakers. Every note is synthesized live in this page.'),
  );
  root.append(curtain, rail, status);
  begin.focus();

  return {
    started() {
      curtain.remove();
      rail.hidden = false;
      document.body.classList.add('playing');
      // The stage sits above the rail, whose height depends on how its controls wrap.
      const fit = () => {
        document.documentElement.style.setProperty('--rail-h', `${rail.offsetHeight}px`);
        handlers.resized?.();
      };
      new ResizeObserver(fit).observe(rail);
      fit();
    },
    failed(message) {
      begin.disabled = false;
      begin.textContent = 'Try again';
      curtain.querySelector('.fine').textContent = message;
    },
    starting() {
      begin.disabled = true;
      begin.textContent = 'Tuning…';
    },
    track(i) { tracks.select(i); },
    world(i) { worlds.select(i); },
    knob(id, v) { if (knobInputs[id]) knobInputs[id].value = v; },
    muted(m) { mute.setAttribute('aria-pressed', String(m)); mute.textContent = m ? 'Unmute' : 'Mute'; },
    status(text) { status.textContent = text; },
  };
}
