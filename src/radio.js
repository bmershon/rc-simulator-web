// Radio input: finds which USB axis each stick uses, learns its travel, and
// turns raw axes into control values. No DOM here, so the tester and the
// simulator share it and it can be tested in Node.
//
// Sign convention for output (stick direction, not surface direction):
//   ail  +1 = stick right     ele +1 = stick pulled back (nose up)
//   rud  +1 = stick right     thr  0 = bottom, 1 = top

export const STORE_KEY = 'rc-simulator-web.radio.v1';
export const CONTROLS = ['thr', 'ail', 'ele', 'rud'];
export const LABEL = { thr: 'Throttle', ail: 'Aileron', ele: 'Elevator', rud: 'Rudder' };

const MOVED = 0.35;      // change that counts as a deliberate stick movement
const HOLD_MS = 400;     // stick must be held still this long to be accepted
const STILL = 0.03;      // peak-to-peak movement that counts as "still"
const SETTLE_MS = 1500;  // length of the hands-off noise measurement
const HOME = 0.15;       // how close to neutral counts as released

const span = a => Math.max(...a) - Math.min(...a);
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** Steps: wiggle -> neutral -> (thr, ail, ele, rud, each then home) -> sweep -> settle -> done */
export class Calibrator {
  constructor(axisCount) {
    this.n = axisCount;
    this.step = 'wiggle';
    this.lo = Array(axisCount).fill(Infinity);
    this.hi = Array(axisCount).fill(-Infinity);
    this.map = {};
    this.hist = [];
    this.profile = null;
  }

  /** Axes seen to travel so far. Browsers may report 0 for an axis until it first moves. */
  get travelled() { return this.lo.filter((l, i) => this.hi[i] - l > 0.7).length; }

  sample(axes, t) {
    if (this.step === 'done') return;
    this.hist.push({ t, a: axes.slice(0, this.n) });
    while (this.hist.length > 2 && t - this.hist[1].t >= SETTLE_MS) this.hist.shift();
    for (let i = 0; i < this.n; i++) {
      this.lo[i] = Math.min(this.lo[i], axes[i]);
      this.hi[i] = Math.max(this.hi[i], axes[i]);
    }

    if (this.step === 'wiggle') {
      if (this.travelled >= 4) this.go('neutral');
    } else if (this.step === 'home') {
      const back = Object.values(this.map).every(m => Math.abs(axes[m.axis] - this.rest[m.axis]) < HOME);
      if (back) this.go(CONTROLS.find(c => !this.map[c]) || 'sweep');
    } else if (CONTROLS.includes(this.step)) {
      this.detect(axes, t);
    } else if (this.step === 'sweep') {
      for (const m of Object.values(this.map)) {
        m.min = Math.min(m.min, axes[m.axis]);
        m.max = Math.max(m.max, axes[m.axis]);
      }
    } else if (this.step === 'settle') {
      this.settle(t);
    }
  }

  /** User pressed the button for steps that need one: neutral, sweep. */
  confirm() {
    if (this.step === 'neutral' && this.hist.length) {
      const last = this.hist.at(-1);
      this.rest = last.a.slice();
      this.go('thr');
    } else if (this.step === 'sweep' && this.sweepReady) {
      this.go('settle');
    }
  }

  get sweepReady() {
    return CONTROLS.every(c => {
      const m = this.map[c];
      if (!m) return false;
      if (c === 'thr') return m.max - m.min > 0.7;
      return this.rest[m.axis] - m.min > MOVED && m.max - this.rest[m.axis] > MOVED;
    });
  }

  detect(axes, t) {
    const recent = this.window(t, HOLD_MS);
    if (!recent) return;
    const used = new Set(Object.values(this.map).map(m => m.axis));
    const moved = axes.map((v, i) => ({ i, d: v - this.rest[i] }))
      .filter(m => m.i < this.n && !used.has(m.i) && Math.abs(m.d) > MOVED)
      .sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    if (!moved.length) return;
    const { i, d } = moved[0];
    if (span(recent.map(h => h.a[i])) > STILL) return;
    this.map[this.step] = {
      axis: i, sign: Math.sign(d),
      min: Math.min(axes[i], this.rest[i]), max: Math.max(axes[i], this.rest[i]),
      // Another axis following along means a mix is active, or two sticks moved.
      also: moved.slice(1).filter(m => Math.abs(m.d) > 0.5 * Math.abs(d)).map(m => m.i),
    };
    this.go('home');
  }

  settle(t) {
    const w = this.window(t, SETTLE_MS);
    if (!w) return;
    const ax = CONTROLS.map(c => this.map[c].axis);
    if (ax.some(i => span(w.map(h => h.a[i])) > 0.1)) return; // still being touched
    // Released sticks must be near neutral, or we'd store a held stick as centre.
    if (ax.some(i => Math.abs(w.at(-1).a[i] - this.rest[i]) > HOME)) return;
    const controls = {};
    for (const c of CONTROLS) {
      const m = this.map[c], v = w.map(h => h.a[m.axis]);
      controls[c] = { ...m, center: mean(v), noise: span(v) };
    }
    this.profile = { version: 1, axes: this.n, controls };
    this.go('done');
  }

  window(t, ms) {
    if (t - this.hist[0].t < ms) return null;
    return this.hist.filter(h => t - h.t <= ms);
  }

  go(step) { this.step = step; this.hist = []; }
}

/** Raw axes -> { thr: 0..1, ail/ele/rud: -1..1 }, full stick always reaching full value. */
export function applyProfile(profile, axes) {
  const out = {};
  for (const c of CONTROLS) {
    const m = profile.controls[c], v = axes[m.axis] ?? m.center;
    if (c === 'thr') {
      const f = (v - m.min) / (m.max - m.min || 1);
      out.thr = clamp(m.sign > 0 ? f : 1 - f, 0, 1);
    } else {
      const d = v - m.center;
      const reach = d >= 0 ? m.max - m.center : m.center - m.min;
      out[c] = clamp((d / (reach || 1)) * m.sign, -1, 1) || 0;
    }
  }
  return out;
}

// What the switches do, asked for by job rather than by the letter on the radio.
// `spots` runs from the resting position to the far one. `mid` marks a spot that a
// two-position switch does not have.
export const ROLES = [
  { id: 'rates', name: 'Rates', ask: 'Which switch sets your rates?', spots: [['low', 'Low rates'], ['mid', 'Mid rates', 'mid'], ['high', 'High rates']] },
  { id: 'mode', name: 'Flight mode', ask: 'Which switch changes flight mode?', spots: [['angle', 'Self-level'], ['acro', 'Acro']] },
  { id: 'restart', name: 'Restart', ask: 'Which button or switch should restart a flight?', spots: [['off', 'Let go'], ['on', 'Restart']] },
  { id: 'flaps', name: 'Flaps', ask: 'Which switch is your flaps?', spots: [['up', 'Flaps up'], ['half', 'Half flaps', 'mid'], ['full', 'Full flaps']] },
  { id: 'gear', name: 'Landing gear', ask: 'Which switch is your landing gear?', spots: [['up', 'Gear up'], ['down', 'Gear down']] },
  { id: 'smoke', name: 'Smoke', ask: 'Which switch turns on smoke?', spots: [['off', 'Smoke off'], ['on', 'Smoke on']] },
];

/** Learns one role. Asks for the far position first and the resting one last, because
 *  browsers may report 0 for a switch that has not moved yet. */
export class RoleLearner {
  constructor(role, profile, axes, buttons) {
    this.role = role; this.a0 = axes.slice(); this.b0 = buttons.slice();
    this.sticks = new Set(CONTROLS.map(c => profile.controls[c].axis));
    this.taken = Object.entries(profile.roles || {}).filter(([id]) => id !== role.id);
    this.todo = role.spots.slice().reverse();
    this.source = null; this.at = {}; this.held = null; this.clash = null;
  }
  get spot() { return this.todo[0] || null; }
  get canSkipMid() { return this.spot?.[2] === 'mid'; }
  skipMid() { if (this.canSkipMid) this.todo.shift(); }
  get result() { return this.source && !this.todo.length ? { ...this.source, at: this.at } : null; }

  find(axes, buttons) {
    this.clash = null;
    const moved = [
      ...buttons.map((v, i) => v !== this.b0[i] && { type: 'button', index: i }),
      ...axes.map((v, i) => !this.sticks.has(i) && Math.abs(v - this.a0[i]) > 0.2 && { type: 'axis', index: i }),
    ].filter(Boolean);
    for (const m of moved) {
      const user = this.taken.find(([, r]) => r.type === m.type && r.index === m.index);
      if (!user) return m;
      this.clash = user[0];
    }
    return null;
  }
  sample(axes, buttons, t) {
    if (!this.todo.length) return;
    this.source ||= this.find(axes, buttons);
    if (!this.source) return;
    const v = readSource(this.source, axes, buttons);
    if (!this.held || Math.abs(v - this.held.v) > 0.03) { this.held = { v, t }; return; }
    if (t - this.held.t < 500 || Object.values(this.at).some(x => Math.abs(x - v) < 0.15)) return;
    this.at[this.todo.shift()[0]] = v;
  }
}
const readSource = (s, axes, buttons) => s.type === 'button' ? Number(!!buttons[s.index]) : axes[s.index] ?? 0;

/** Current position of every assigned switch, e.g. { gear: 'down', rates: 'mid' }. */
export function readRoles(profile, axes, buttons) {
  const out = {};
  for (const [id, r] of Object.entries(profile?.roles || {})) {
    const v = readSource(r, axes, buttons);
    const [name, x] = Object.entries(r.at).reduce((a, b) => (Math.abs(b[1] - v) < Math.abs(a[1] - v) ? b : a));
    // An untouched switch can read exactly 0. Say nothing rather than guess.
    out[id] = v === 0 && Math.abs(x) > 0.15 ? null : name;
  }
  return out;
}

/** Plain-language checks on a finished calibration. level: ok | warn */
export function assess(profile) {
  const r = [], add = (ok, title, detail) => r.push({ level: ok ? 'ok' : 'warn', title, detail });
  const pc = x => `${(x * 100).toFixed(1)}%`;
  const each = CONTROLS.map(c => ({ c, ...profile.controls[c] }));

  const mixed = each.filter(m => m.also.length);
  add(!mixed.length, 'One stick, one channel', mixed.length
    ? `${mixed.map(m => `${LABEL[m.c]} also moved axis ${m.also.join(', ')}`).join('; ')}. Use a plain airplane model with no mixes, or recalibrate moving one stick direction at a time.`
    : 'No mixing between channels.');

  const short = each.filter(m => m.max - m.min < 1.2);
  add(!short.length, 'Full travel', short.length
    ? `${short.map(m => `${LABEL[m.c]} uses ${pc((m.max - m.min) / 2)} of the range`).join('; ')}. Calibration stretches it to full, but check for low rates or reduced travel on the radio.`
    : 'Every stick uses most of the available range.');

  const lop = each.filter(m => m.c !== 'thr').filter(m => {
    const a = m.max - m.center, b = m.center - m.min;
    return Math.min(a, b) / Math.max(a, b) < 0.85;
  });
  add(!lop.length, 'Even travel both ways', lop.length
    ? `${lop.map(m => LABEL[m.c]).join(', ')} travels further one way. Check trim, sub-trim and that you reached both ends.`
    : 'Left/right and up/down travel match.');

  const worst = each.reduce((a, b) => (b.noise > a.noise ? b : a));
  add(worst.noise < 0.02, 'Steady when released',
    `Largest movement with hands off: ${pc(worst.noise / 2)} (${LABEL[worst.c].toLowerCase()}).`);
  return r;
}

export function loadProfile(padId) {
  try {
    const p = JSON.parse(localStorage.getItem(STORE_KEY) || '{}')[padId];
    return p?.version === 1 && CONTROLS.every(c => p.controls?.[c]) ? p : null;
  } catch { return null; }
}

export function saveProfile(padId, profile) {
  try {
    const all = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    all[padId] = profile;
    localStorage.setItem(STORE_KEY, JSON.stringify(all));
    return true;
  } catch { return false; }
}

/** Connected controllers. Throws if the browser blocks the Gamepad API. */
export const listPads = () => [...navigator.getGamepads()].filter(p => p && p.connected);

/** The radio to use: the current one if still there, else a Spektrum, else the first found. */
export function findPad(current) {
  const pads = listPads();
  return pads.find(q => current && q.index === current.index && q.id === current.id)
    || pads.find(q => /spektrum|nx/i.test(q.id)) || pads[0] || null;
}
