// Anything with wings. Each wing, tail and fin is cut into strips, and every strip feels its own
// air: its own speed, angle and gust. Rolling, damping, adverse yaw, stalling one wing first and
// being tipped by a thermal all come out of that instead of being scripted. No DOM, no renderer.
import { G, clamp, cross, massProperties, rotate, unrotate, headingQuat, spin, bump } from '../rigid.js';

export const DT = 1 / 500, AIR = 1.225;
const DEG = Math.PI / 180;

/** Cut one surface into strips. A surface is a trapezoid: le = front edge at the root [x, y, z]. */
function strips(s, n = s.fin ? 2 : 6) {
  const out = [], area = s.half * (s.chord[0] + s.chord[1]) / 2, span = s.fin ? s.half : 2 * (s.half + s.le[0]);
  const ar = s.fin ? 1.6 * s.half ** 2 / area : span ** 2 / (2 * area), slope = 2 * Math.PI / (1 + 2 / ar), g = (s.dihedral || 0) * DEG;
  for (const side of s.fin ? [1] : [-1, 1]) for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, c = s.chord[0] + (s.chord[1] - s.chord[0]) * t, z = s.le[2] + s.sweep * t, r = s.half * t;
    const x = s.fin ? 0 : side * (s.le[0] + r * Math.cos(g)), y = s.le[1] + (s.fin ? r : r * Math.sin(g));
    const has = k => (s[k] && t > s[k].from && t < s[k].to ? 1 : 0);
    out.push({ s, side, t, c, area: c * s.half / n, dy: s.half / n, at: [x, y, z + c * (s.ac || 0.25)], aft: [x, y, z + c * 0.6],
      n: s.fin ? [1, 0, 0] : [-side * Math.sin(g), Math.cos(g), 0], slope, k: 1 / (Math.PI * 0.85 * ar), flap: has('flap'), brake: has('brake'), drag: s.brake?.drag || 0,
      bite: s.flap ? Math.sqrt(s.flap.frac) * 1.15 : 0 }); // how much a flap of this depth works, thin-wing theory
  }
  return out;
}

export class Glider {
  constructor(spec) {
    this.spec = spec; this.strips = spec.surfaces.flatMap(s => strips(s)); this.controls = { pitch: 0, roll: 0, yaw: 0, brake: 0 };
    const M = massProperties(spec.parts), wing = this.strips.filter(k => k.s.name === 'wing');
    this.area = wing.reduce((a, k) => a + k.area, 0); this.span = 2 * Math.max(...wing.map(k => Math.abs(k.at[0]) + k.dy / 2)); this.mean = this.area / this.span;
    this.ar = this.span / this.mean; this.wash = 0; this.air3 = null; this.trim = 0;
    // Air has to be moved out of the way too. For a sheet of paper that is a real share of the inertia.
    this.inertia = [...M.inertia];
    for (const k of wing) { const m = AIR * Math.PI / 4 * k.c ** 2 * k.dy; this.inertia[0] += m * k.c ** 2 / 8; this.inertia[2] += m * k.at[0] ** 2; }
    this.mass = M.mass;
    // Balance it: find the point where a change of angle makes no turning force, and put the weight ahead of it.
    const f = a => { this.wash = 0; let r; for (let i = 0; i < 25; i++) r = this.still(a, 0, spec.cruise); return r; }, a = f(2 * DEG), b = f(5 * DEG);
    const neutral = -(b.T[0] - a.T[0]) / (b.F[1] - a.F[1]);
    const com = this.com = [0, M.com[1], neutral - spec.margin * this.mean];
    for (const k of this.strips) { k.at = k.at.map((x, i) => x - com[i]); k.aft = k.aft.map((x, i) => x - com[i]); }
    this.balls = spec.balls.map(p => p.map((x, i) => x - com[i]));
    this.trim = this.settle(spec.cruise);
    this.mix = clamp(this.settle(spec.cruise * spec.ease, 1) - this.trim, -1.2, 1.2); // elevator mixed in with spoiler: takes out most of the dive, so the nose dips a little
    this.reset([0, 0, 0]);
  }

  /** Forces when flying straight at angle a with the elevator at e. */
  still(a, e, V, brake = 0) {
    this.F = [0, 0, 0]; this.T = [0, 0, 0]; const v = [0, -V * Math.sin(a), -V * Math.cos(a)];
    this.fly(v, [0, 0, 0], null, { pitch: e, roll: 0, yaw: 0, brake }); return { F: this.F, T: this.T };
  }
  /** Elevator setting for hands-off flight at V. This is what you do with the trim lever. */
  settle(V, brake = 0) {
    let a = 3 * DEG, e = 0; const W = this.mass * G;
    const miss = (a, e) => { let r; for (let i = 0; i < 25; i++) r = this.still(a, e, V, brake); return [(r.F[1] * Math.cos(a) - r.F[2] * Math.sin(a)) / W - 1, r.T[0] / (W * this.mean)]; };
    for (let i = 0; i < 12; i++) {
      const m = miss(a, e), h = 1e-4, A = miss(a + h, e), E = miss(a, e + h), j = [(A[0] - m[0]) / h, (E[0] - m[0]) / h, (A[1] - m[1]) / h, (E[1] - m[1]) / h], D = j[0] * j[3] - j[1] * j[2];
      a -= clamp((j[3] * m[0] - j[1] * m[1]) / D, -0.1, 0.1); e -= clamp((j[0] * m[1] - j[2] * m[0]) / D, -0.2, 0.2);
    }
    if (!brake) this.level = a;
    return e;
  }

  reset(p, heading = 0, speed = this.spec.cruise, climb = 0) {
    this.p = [...p]; this.q = headingQuat(heading); this.w = [0, 0, 0]; this.t ??= 0; this.touch = 0; this.impact = 0; this.stall = 0; this.load = 1; this.wash = 0; this.air3 = null; this.n = 0;
    const h = heading * DEG; this.v = [speed * Math.sin(h), climb, -speed * Math.cos(h)]; this.set = { pitch: this.trim, roll: 0, yaw: 0, brake: 0 }; this.vb = unrotate(this.q, this.v); this.speed = speed; this.gust = [0, 0, 0];
  }
  get upright() { return rotate(this.q, [0, 1, 0])[1]; }
  /** Bank in radians, right wing down positive. */
  get bank() { return Math.atan2(-rotate(this.q, [1, 0, 0])[1], this.upright); }
  get nose() { return Math.asin(clamp(rotate(this.q, [0, 0, -1])[1], -1, 1)); }
  get heading() { const f = rotate(this.q, [0, 0, -1]); return Math.atan2(f[0], -f[2]); }

  /** Add the air forces. v: velocity through the air in body axes. gust: extra air at each wingtip, body axes. */
  fly(v, w, gust, set) {
    const { F, T, spec } = this, push = (f, at) => { const t = cross(at, f); for (let a = 0; a < 3; a++) { F[a] += f[a]; T[a] += t[a]; } };
    let lift = 0, stall = 0;
    for (const k of this.strips) {
      const r = cross(w, k.at), u = [v[0] + r[0], v[1] + r[1], v[2] + r[2]], s = k.s;
      if (gust && !s.fin) { const f = clamp(k.at[0] / (this.span / 2), -1, 1), g = f > 0 ? gust[1] : gust[0]; for (let a = 0; a < 3; a++) u[a] -= g[a] * Math.abs(f); }
      const vf = -u[2], vn = u[0] * k.n[0] + u[1] * k.n[1], V2 = vf * vf + vn * vn, V = Math.sqrt(V2); if (V < 0.01) continue;
      const a = Math.atan2(-vn, vf) + (s.incidence || 0) * DEG - (s.name === 'tail' ? this.wash : 0), top = s.stall || 0.24;
      const lost = clamp((Math.abs(a) - top) / 0.16, 0, 1), hold = 1 - lost * lost * (3 - 2 * lost); // smooth step from attached to stalled flow
      const cl = hold * k.slope * Math.sin(a) + (1 - hold) * 1.05 * Math.sin(2 * a) - k.brake * set.brake * 0.4 * hold;
      const d = k.flap ? s.flap.max * DEG * ((s.flap.pitch || 0) * -set.pitch + (s.flap.roll || 0) * -set.roll * k.side + (s.flap.yaw || 0) * -set.yaw) : 0;
      const cf = k.slope * Math.sin(clamp(d, -0.7, 0.7)) * k.bite * (0.35 + 0.65 * hold);
      const cd = (s.rub || 0.012) + k.k * (cl + cf) ** 2 * hold + (1 - hold) * 1.9 * Math.sin(a) ** 2 + 0.5 * d * d + k.brake * set.brake * k.drag;
      const q = 0.5 * AIR * k.area * V, up = (c, at) => push([q * c * vf * k.n[0], q * c * vf * k.n[1], q * c * vn], at); // lift is square to the flow
      up(cl, k.at); if (cf) up(cf, k.aft); // a flap pushes further back than the wing does: that is what pitches a tailless plane
      const D = -q * cd; push([D * vn * k.n[0], D * vn * k.n[1], D * -vf], k.at);
      if (!s.fin) T[0] -= 0.2 * AIR * V * k.c ** 3 * k.dy * w[0];
      if (s.name === 'wing') { lift += (cl + cf) * k.area; stall = Math.max(stall, 1 - hold); }
    }
    const S = Math.hypot(...v), b = spec.body; for (let a = 0; a < 3; a++) F[a] -= 0.5 * AIR * S * v[a] * b[a];
    this.wash += (clamp(1.6 * lift / this.area / (Math.PI * this.ar), -0.3, 0.3) - this.wash) * 0.3; this.stall = stall;
  }

  /** controls: pitch (+ nose up), roll and yaw (+ right) -1..1, brake 0..1. air: at(x, y, z, t). */
  step(controls, { air, shapes = [], floor = null }) {
    this.t += DT; const { q, w, set, spec } = this, move = DT / 0.1;
    const want = { pitch: clamp(controls.pitch + this.trim + this.mix * set.brake, -1.6, 1.6), roll: clamp(controls.roll, -1, 1), yaw: clamp(controls.yaw || 0, -1, 1), brake: clamp(controls.brake || 0, 0, 1) };
    for (const c in want) set[c] += clamp(want[c] - set[c], c === 'brake' ? -move / 3 : -move, c === 'brake' ? move / 3 : move); // fingers and servos are not instant
    if (!this.air3 || this.n++ % 4 === 0) { // the air at the middle and at both wingtips
      const h = this.span * 0.45, tip = rotate(q, [h, 0, 0]), at = k => air.at(this.p[0] + tip[0] * k, this.p[1] + tip[1] * k, this.p[2] + tip[2] * k, this.t);
      const m = at(0), l = at(-1), r = at(1), rel = x => unrotate(q, x.map((c, i) => c - m[i])); this.air3 = { m, gust: [rel(l), rel(r)] };
    }
    this.gust = this.air3.m; this.F = [0, 0, 0]; this.T = [0, 0, 0];
    const va = this.vb = unrotate(q, this.v.map((x, i) => x - this.air3.m[i])); this.speed = Math.hypot(...va);
    this.fly(va, w, this.air3.gust, set); this.load += (this.F[1] / (this.mass * G) - this.load) * 0.03;
    const f = rotate(q, this.F); f[1] -= this.mass * G; const I = this.inertia, gy = cross(w, w.map((x, a) => x * I[a]));
    for (let a = 0; a < 3; a++) { this.v[a] += f[a] / this.mass * DT; w[a] = clamp(w[a] + (this.T[a] - gy[a]) / I[a] * DT, -25, 25); }
    this.impact = 0; this.touch = Math.max(0, this.touch - DT);
    const near = floor ? [...shapes, floor] : shapes, B = { mass: this.mass, inertia: I };
    for (const s of near) for (const c of this.balls) { const hit = bump(this, B, c, spec.ball, s, 0.15, 0.45); if (hit) { this.impact = Math.max(this.impact, hit); this.touch = 0.25; } }
    for (let a = 0; a < 3; a++) this.p[a] += this.v[a] * DT;
    this.q = spin(q, w, DT);
  }
}
