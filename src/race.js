// Gates, laps and the racing line. Shared by every course.
import { dot } from './rigid.js';

const DEG = Math.PI / 180;
export const add = (p, ...terms) => p.map((x, i) => terms.reduce((s, [v, k]) => s + v[i] * k, x));
export const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** at: centre of the opening. h: heading you go through it, degrees clockwise from -z. */
export function makeGate({ w = 2.8, tall = 2.6, ...g }, index) {
  const s = Math.sin(g.h * DEG), c = Math.cos(g.h * DEG);
  return { ...g, index, w, tall, right: [c, 0, s],
    n: g.dive ? [0, -1, 0] : [s, 0, -c], up: g.dive ? [s, 0, -c] : [0, 1, 0] };
}

/** Closed polyline straight through every gate, sampled about every half metre. */
export function racingLine(gates) {
  const knots = gates.flatMap(g => [add(g.at, [g.n, g.dive ? -3.5 : -3]), g.at, add(g.at, [g.n, g.dive ? 2.5 : 3])]);
  const out = [], N = knots.length;
  for (let i = 0; i < N; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map(k => knots[(i + k + N) % N]);
    const steps = Math.max(1, Math.ceil(Math.hypot(...minus(c, b)) * 2));
    // Centripetal-style tangents, scaled to segment length so short segments do not overshoot.
    const L = Math.hypot(...minus(c, b)), tan = (p, q) => { const t = minus(q, p), l = Math.hypot(...t); return t.map(x => x / l * L); };
    const m0 = tan(a, c), m1 = tan(b, d);
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      out.push(b.map((_, j) => (2 * t3 - 3 * t2 + 1) * b[j] + (t3 - 2 * t2 + t) * m0[j] + (3 * t2 - 2 * t3) * c[j] + (t3 - t2) * m1[j]));
    }
  }
  return out;
}

/** True if moving from a to b goes through the opening in the right direction. */
export function passes(g, a, b) {
  const da = dot(minus(a, g.at), g.n), db = dot(minus(b, g.at), g.n);
  if (!(da < 0 && db >= 0)) return false;
  const k = da / (da - db), hit = minus(a.map((x, i) => x + (b[i] - x) * k), g.at);
  return Math.abs(dot(hit, g.right)) < g.w / 2 && Math.abs(dot(hit, g.up)) < g.tall / 2;
}

/** The clock starts at the first gate, and a lap ends the next time you go through it. */
export class Race {
  constructor(gates) { this.gates = gates; this.reset(); }
  reset() { this.next = 0; this.last = -1; this.began = null; this.laps = []; }
  update(a, b, t) {
    if (!passes(this.gates[this.next], a, b)) return null;
    const passed = this.last = this.next;
    this.next = (this.next + 1) % this.gates.length;
    let lap = null;
    if (passed === 0) {
      if (this.began !== null) { lap = t - this.began; this.laps.push(lap); }
      this.began = t;
    }
    return { gate: passed, lap };
  }
  time(t) { return this.began === null ? 0 : t - this.began; }
}

/** Give each shape a bounding sphere, for nearby(). */
export function bound(shapes) {
  for (const s of shapes) {
    s.mid = s.c || s.a.map((x, i) => (x + s.b[i]) / 2);
    s.reach = s.c ? Math.hypot(...s.half) : Math.hypot(...minus(s.a, s.b)) / 2 + s.r;
  }
  return shapes;
}
/** Obstacles close enough to matter for the next few steps. */
export const nearby = (shapes, p, margin = 2) => shapes.filter(s => (s.mid[0] - p[0]) ** 2 + (s.mid[1] - p[1]) ** 2 + (s.mid[2] - p[2]) ** 2 < (s.reach + margin) ** 2);
