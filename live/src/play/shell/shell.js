// The game shell every /play/ page shares, in the DOM so it works with a keyboard, a screen reader and touch:
// a title panel (title, one-line how-to, options, calibration, Start), a HUD (score, combo, accuracy, the last
// judgement), a pause panel, an end panel (result, local best, Restart) and a top bar (Pause, Mute, home link).
// Fast values (score, combo) are written straight to DOM nodes; React never sees them.

export const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) n.append(kid.nodeType ? kid : document.createTextNode(kid));
  return n;
};

const STORE = 'agent-suite-showcase:play';

/** Local storage that never throws (private windows and blocked storage still play). */
export const store = {
  get(key, dflt) {
    try {
      const v = localStorage.getItem(`${STORE}:${key}`);
      return v == null ? dflt : JSON.parse(v);
    } catch {
      return dflt;
    }
  },
  set(key, v) {
    try {
      localStorage.setItem(`${STORE}:${key}`, JSON.stringify(v));
    } catch {
      /* storage blocked: the setting lasts for this visit only */
    }
  },
};

/** The player's calibration in ms (positive: their taps arrive late), shared by every game on this device. */
export const CALIBRATION_KEY = 'calibration-ms';
export const CALIBRATION_RANGE = 250;

const pct = (x) => `${(x * 100).toFixed(1)}%`;

/**
 * @param {{ slug: string, title: string, eyebrow?: string, lede?: string, howTo: string, keys?: string, options?: { id: string, label: string, items: { value: string, label: string }[], value: string }[] }} cfg
 * @param {{ start: (opts: Record<string,string>) => void, restart: () => void, pause: (paused: boolean) => void, mute: () => void, calibrate: (ms: number) => void }} on
 */
export function createShell(cfg, on) {
  const root = document.getElementById('play');
  const stage = el('div', { id: 'stage', class: 'stage', role: 'img', 'aria-label': cfg.stageLabel ?? cfg.title });

  // Options and calibration live on the title and end panels, so they change between rounds, never during one.
  const values = Object.fromEntries((cfg.options ?? []).map((o) => [o.id, store.get(`${cfg.slug}:${o.id}`, o.value)]));
  const optionRows = (where) =>
    (cfg.options ?? []).map((o) => {
      const id = `${where}-${o.id}`;
      const select = el('select', { id, class: 'select' }, o.items.map((it) => el('option', { value: it.value }, it.label)));
      select.value = values[o.id];
      select.addEventListener('change', () => {
        values[o.id] = select.value;
        store.set(`${cfg.slug}:${o.id}`, select.value);
        for (const s of root.querySelectorAll(`select[data-option="${o.id}"]`)) s.value = select.value;
      });
      select.dataset.option = o.id;
      return el('label', { class: 'field', for: id }, el('span', {}, o.label), select);
    });

  let calibration = Math.max(-CALIBRATION_RANGE, Math.min(CALIBRATION_RANGE, Number(store.get(CALIBRATION_KEY, 0)) || 0));
  const calibrationRow = (where) => {
    const id = `${where}-calibration`;
    const input = el('input', { id, type: 'number', class: 'number', min: -CALIBRATION_RANGE, max: CALIBRATION_RANGE, step: 5, value: calibration, inputmode: 'numeric', 'aria-describedby': `${id}-hint` });
    const set = (ms) => {
      calibration = Math.max(-CALIBRATION_RANGE, Math.min(CALIBRATION_RANGE, Math.round(Number(ms) || 0)));
      store.set(CALIBRATION_KEY, calibration);
      for (const i of root.querySelectorAll('input.number[data-calibration]')) i.value = calibration;
      on.calibrate(calibration);
    };
    input.dataset.calibration = '';
    input.addEventListener('change', () => set(input.value));
    return el(
      'div',
      { class: 'field calibration' },
      el('label', { for: id }, 'Input offset (ms)'),
      el('span', { class: 'stepper' },
        el('button', { type: 'button', class: 'chip', 'aria-label': 'Offset 5 ms earlier', onclick: () => set(calibration - 5) }, '−'),
        input,
        el('button', { type: 'button', class: 'chip', 'aria-label': 'Offset 5 ms later', onclick: () => set(calibration + 5) }, '+')),
      el('small', { id: `${id}-hint`, class: 'hint' }, 'Raise it if your taps land late (for example on Bluetooth headphones), lower it if early.'),
    );
  };

  const startBtn = el('button', { type: 'button', class: 'begin', onclick: () => on.start({ ...values }) }, 'Start');
  const bestLine = el('p', { class: 'best' });
  const titlePanel = el(
    'section',
    { class: 'panel title-panel', 'aria-labelledby': 'play-title' },
    cfg.eyebrow ? el('p', { class: 'eyebrow' }, cfg.eyebrow) : null,
    el('h1', { id: 'play-title' }, cfg.title),
    cfg.lede ? el('p', { class: 'lede' }, cfg.lede) : null,
    el('p', { class: 'howto' }, cfg.howTo),
    el('div', { class: 'fields' }, optionRows('title'), calibrationRow('title')),
    startBtn,
    bestLine,
  );

  const resultBox = el('div', { class: 'result', 'aria-live': 'polite' });
  const restartBtn = el('button', { type: 'button', class: 'begin restart', onclick: () => on.restart({ ...values }) }, 'Play again');
  const endPanel = el('section', { class: 'panel end-panel', 'aria-labelledby': 'end-title', hidden: true },
    el('h2', { id: 'end-title' }, 'Round over'), resultBox, el('div', { class: 'fields' }, optionRows('end'), calibrationRow('end')), restartBtn);

  const resumeBtn = el('button', { type: 'button', class: 'begin', onclick: () => on.pause(false) }, 'Resume');
  const pausePanel = el('section', { class: 'panel pause-panel', 'aria-labelledby': 'pause-title', hidden: true },
    el('h2', { id: 'pause-title' }, 'Paused'), el('p', { class: 'howto' }, 'The song and the round wait for you.'), resumeBtn);

  const failPanel = el('section', { class: 'panel fail-panel', role: 'alert', hidden: true });

  const hud = {
    score: el('output', { class: 'hud-score' }, '0'),
    combo: el('output', { class: 'hud-combo' }, '0'),
    accuracy: el('output', { class: 'hud-accuracy' }, '–'),
    judgement: el('output', { class: 'hud-judgement' }, ''),
  };
  const hudBar = el('div', { class: 'hud', hidden: true },
    el('span', { class: 'stat' }, el('small', {}, 'Score'), hud.score),
    el('span', { class: 'stat' }, el('small', {}, 'Combo'), hud.combo),
    el('span', { class: 'stat' }, el('small', {}, 'Accuracy'), hud.accuracy),
    hud.judgement);

  const pauseBtn = el('button', { type: 'button', class: 'chip pause', 'aria-pressed': 'false', disabled: true, onclick: () => on.pause(pauseBtn.getAttribute('aria-pressed') !== 'true') }, 'Pause');
  const muteBtn = el('button', { type: 'button', class: 'chip mute', 'aria-pressed': 'false', onclick: () => on.mute() }, 'Mute');
  const bar = el('nav', { class: 'bar', 'aria-label': `${cfg.title} controls` },
    el('a', { class: 'home', href: `${import.meta.env.BASE_URL}play/` }, '← Play'),
    el('span', { class: 'bar-title' }, cfg.title),
    cfg.keys ? el('span', { class: 'keys' }, cfg.keys) : null,
    pauseBtn, muteBtn);

  root.append(stage, hudBar, bar, titlePanel, pausePanel, endPanel, failPanel);

  const showBest = (best) => {
    bestLine.textContent = best ? `Your best here: ${best.score.toLocaleString('en')} (${pct(best.accuracy)})` : '';
  };
  showBest(store.get(`${cfg.slug}:best`, null));

  let state = 'title';
  const setState = (s) => {
    state = s;
    document.body.dataset.state = s;
    titlePanel.hidden = !(s === 'title' || s === 'starting');
    hudBar.hidden = !(s === 'playing' || s === 'paused' || s === 'ended');
    pausePanel.hidden = s !== 'paused';
    endPanel.hidden = s !== 'ended';
    failPanel.hidden = s !== 'failed';
    pauseBtn.disabled = !(s === 'playing' || s === 'paused');
    pauseBtn.setAttribute('aria-pressed', String(s === 'paused'));
    startBtn.disabled = s === 'starting';
    startBtn.textContent = s === 'starting' ? 'Starting…' : 'Start';
    if (s === 'paused') resumeBtn.focus();
    if (s === 'ended') restartBtn.focus();
  };
  setState('title');

  return {
    stage,
    get state() { return state; },
    get calibration() { return calibration; },
    get options() { return { ...values }; },
    setState,
    hud(r, last) {
      hud.score.textContent = r.score.toLocaleString('en');
      hud.combo.textContent = String(r.combo);
      hud.accuracy.textContent = r.judged ? pct(r.accuracy) : '–';
      if (last) {
        hud.judgement.textContent = last.kind === 'stray' ? 'off beat' : last.kind;
        hud.judgement.dataset.kind = last.kind;
      }
    },
    /** Displayed HUD text, for the probe (what the player sees, not the model behind it). */
    hudText: () => ({ score: hud.score.textContent, combo: hud.combo.textContent, accuracy: hud.accuracy.textContent, judgement: hud.judgement.textContent }),
    resultText: () => resultBox.textContent,
    ended(r) {
      const prev = store.get(`${cfg.slug}:best`, null);
      const isBest = !prev || r.score > prev.score;
      if (isBest) store.set(`${cfg.slug}:best`, { score: r.score, accuracy: r.accuracy, at: new Date().toISOString().slice(0, 10) });
      const best = store.get(`${cfg.slug}:best`, null);
      resultBox.replaceChildren(
        el('p', { class: 'big' }, r.score.toLocaleString('en'), el('small', {}, ` of ${r.maxScore.toLocaleString('en')}`)),
        el('p', {}, `${r.counts.perfect} perfect · ${r.counts.good} good · ${r.counts.miss} missed · ${r.strays} off beat`),
        el('p', {}, `Accuracy ${pct(r.accuracy)} · longest combo ${r.maxCombo}`),
        r.meanOffsetMs != null ? el('p', { class: 'hint' }, `Your hits averaged ${Math.abs(r.meanOffsetMs).toFixed(0)} ms ${r.meanOffsetMs >= 0 ? 'late' : 'early'} with the offset applied.`) : null,
        el('p', { class: 'best' }, isBest && r.score > 0 ? 'A new best on this device.' : best ? `Best on this device: ${best.score.toLocaleString('en')}` : ''),
      );
      showBest(best);
      setState('ended');
    },
    muted(m) {
      muteBtn.setAttribute('aria-pressed', String(m));
      muteBtn.textContent = m ? 'Muted' : 'Mute';
    },
    failed(msg) {
      failPanel.replaceChildren(el('h2', {}, 'This page cannot run here'), el('p', {}, msg));
      setState('failed');
    },
  };
}
