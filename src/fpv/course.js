// The course: gates, obstacles and lap logic. No DOM, no renderer.
import { headingQuat } from './drone.js';
import { BUILDINGS } from './buildings.js';

const DEG = Math.PI / 180;
export const START = { p: [0, 0.035, 26], heading: 0 };

// at: centre of the opening. h: heading you fly through it, degrees clockwise from -z.
const GATES = [
  { at: [0, 1.9, 10], h: 0 },
  { at: [0, 1.9, -21], h: 0, inside: true, name: 'Barn' },
  { at: [10, 2.3, -37], h: 55 },
  { at: [22, 1.9, -46], h: 90, inside: true, name: 'Warehouse in' },
  { at: [48, 1.9, -46], h: 90, inside: true, name: 'Warehouse out' },
  { at: [58, 3.2, -36], h: 140 },
  { at: [63, 4.97, -14], h: 180, inside: true, name: 'Second floor in' },
  { at: [63, 4.97, -2], h: 180, inside: true, name: 'Second floor out' },
  { at: [59, 5, 14], h: 180, dive: true, w: 3.4, tall: 3.4, name: 'Dive' },
  { at: [49, 1.9, 34], h: 215 },
  { at: [30, 2.2, 50], h: 240 },
  { at: [4, 1.9, 60], h: 270, name: 'Containers' },
  { at: [-14, 2.4, 47], h: 335 },
];

const add = (p, ...terms) => p.map((x, i) => terms.reduce((s, [v, k]) => s + v[i] * k, x));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const capsule = (a, b, r, look) => ({ type: 'capsule', a, b, r, look });

export function makeGate({ w = 2.8, tall = 2.6, ...g }, index) {
  const s = Math.sin(g.h * DEG), c = Math.cos(g.h * DEG);
  return { ...g, index, w, tall, right: [c, 0, s],
    n: g.dive ? [0, -1, 0] : [s, 0, -c], up: g.dive ? [s, 0, -c] : [0, 1, 0] };
}

function frame(g) {
  const R = 0.12, x = g.w / 2 + R, y = g.tall / 2 + R;
  const k = [[-x, -y], [x, -y], [x, y], [-x, y]].map(([a, b]) => add(g.at, [g.right, a], [g.up, b]));
  const bars = k.map((p, i) => capsule(p, k[(i + 1) % 4], R, 'gate'));
  const legs = g.inside ? [] : (g.dive ? k : k.slice(0, 2)).filter(p => p[1] > 0.3).map(p => capsule(p, [p[0], 0, p[2]], 0.06, 'leg'));
  return [...bars, ...legs].map(b => ({ ...b, gate: g.index }));
}

export function buildCourse() {
  const gates = GATES.map(makeGate), shapes = gates.flatMap(frame);
  shapes.push(...BUILDINGS.flatMap(b => b.shapes));
  const box = gates.find(g => g.name === 'Containers');
  for (const side of [-1, 1]) shapes.push({ type: 'box', look: 'container', side, q: headingQuat(270), half: [1.2, 1.3, 3.1],
    c: [box.at[0], 1.3, box.at[2] + side * 2.95] });
  for (const [x, z] of [[-2.5, -3], [7, -28], [58.5, -22], [41, 45], [-10, 30]]) shapes.push(capsule([x, 0, z], [x, 3.6, z], 0.06, 'flag'));

  // Trees, kept clear of the racing line. Seeded, so the field is always the same.
  const path = racingLine(gates);
  let seed = 7;
  const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  for (let i = 0, made = 0; i < 2000 && made < 90; i++) {
    const x = -75 + rnd() * 190, z = -100 + rnd() * 210;
    if (path.some(p => Math.hypot(p[0] - x, p[2] - z) < 9) || Math.hypot(x, z - 26) < 12) continue;
    if (BUILDINGS.some(({ area: [x0, x1, z0, z1] }) => x > x0 - 5 && x < x1 + 5 && z > z0 - 5 && z < z1 + 5)) continue;
    const h = 5 + rnd() * 5, r = 1.5 + rnd() * 1.3;
    shapes.push(capsule([x, 0, z], [x, h - r, z], 0.16, 'trunk'), capsule([x, h - r, z], [x, h, z], r, 'canopy'));
    made++;
  }
  for (const s of shapes) { // bounding sphere, for nearby()
    s.mid = s.c || s.a.map((x, i) => (x + s.b[i]) / 2);
    s.reach = s.c ? Math.hypot(...s.half) : Math.hypot(...minus(s.a, s.b)) / 2 + s.r;
  }
  return { gates, shapes, path, buildings: BUILDINGS };
}

/** Obstacles close enough to matter for the next few steps. */
export const nearby = (shapes, p, margin = 2) => shapes.filter(s => (s.mid[0] - p[0]) ** 2 + (s.mid[1] - p[1]) ** 2 + (s.mid[2] - p[2]) ** 2 < (s.reach + margin) ** 2);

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
  reset() { this.next = 0; this.last = -1; this.began = null; this.laps = []; this.split = 0; }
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

/** Where to put the quad after a crash: hovering in front of the gate it still has to clear. */
export function respawn(gates, race) {
  if (race.last < 0) return { ...START, flying: false };
  const g = gates[race.next];
  if (g.dive) return { p: add(g.at, [g.up, -6], [[0, 1, 0], 3]), heading: g.h, flying: true };
  return { p: add(g.at, [g.n, -7]), heading: g.h, flying: true };
}
