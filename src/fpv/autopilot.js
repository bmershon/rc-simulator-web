// Flies the course through the same sticks and physics as the pilot. Used by the demo
// and by the tests, which proves the course can be flown.
import { RATES, QUAD, rateCurve } from './drone.js';
import { clamp, unrotate, rotate, cross } from '../rigid.js';

function stickFor(rate, center, max, expo) { // inverse of rateCurve
  let lo = -1, hi = 1;
  for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (rateCurve(m, center, max, expo) < rate) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

export class Autopilot {
  constructor(path, speed = 9) { this.path = path; this.speed = speed; this.reset(); }
  reset() { this.k = 0; this.shift = [0, 0]; } // shift: metres to the right of and above the line

  sticks(d) {
    const P = this.path, N = P.length, dist = i => Math.hypot(...P[i % N].map((x, a) => x - d.p[a]));
    // Track the nearest point just ahead, then aim along the line from there.
    for (let j = 0; j < 12 && dist(this.k + 1) <= dist(this.k); j++) this.k = (this.k + 1) % N;
    const line = P[this.k], next = P[(this.k + 3) % N], l0 = Math.hypot(next[0] - line[0], next[2] - line[2]) || 1, [sx, sy] = this.shift;
    const here = [line[0] - (next[2] - line[2]) / l0 * sx, line[1] + sy, line[2] + (next[0] - line[0]) / l0 * sx], a1 = P[(this.k + 3) % N], a2 = P[(this.k + 9) % N];
    const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
    const t1 = unit(a1.map((x, i) => x - line[i])), t2 = unit(a2.map((x, i) => x - a1[i]));
    const bend = Math.acos(clamp(t1[0] * t2[0] + t1[1] * t2[1] + t1[2] * t2[2], -1, 1));
    const speed = this.speed / (1 + 0.8 * bend);
    const acc = [0, 1, 2].map(i => {
      const err = here[i] - d.p[i];
      return clamp(5 * err + 3.5 * (t1[i] * speed - d.v[i]) + (t2[i] - t1[i]) * speed * speed / 3.2, -16, 16);
    });
    acc[1] = Math.max(acc[1] + 9.81, 2.5);

    const want = unit(acc), up = rotate(d.q, [0, 1, 0]);
    const axis = unrotate(d.q, cross(up, want));
    const rates = [axis[0] * 11, 0, axis[2] * 11];
    const flat = unrotate(d.q, [a2[0] - d.p[0], 0, a2[2] - d.p[2]]);
    rates[1] = clamp(-3 * Math.atan2(flat[0], -flat[2]), -3.5, 3.5);

    const vUp = unrotate(d.q, d.v)[1];
    const force = QUAD.mass * Math.max(0, acc[0] * up[0] + acc[1] * up[1] + acc[2] * up[2]) / (4 * QUAD.maxThrust);
    const b = vUp / QUAD.pitchSpeed, n = (b + Math.sqrt(b * b + 4 * force)) / 2; // thrust = n^2 - n*b
    const r = RATES[d.rates];
    return {
      thr: clamp((clamp(n, 0, 1) ** 1.25 - QUAD.idle) / (1 - QUAD.idle) / d.throttleLimit, 0, 1),
      ele: stickFor(rates[0], r.center, r.max, r.expo),
      ail: stickFor(-rates[2], r.center, r.max, r.expo),
      rud: stickFor(-rates[1], r.center, r.yawMax, r.expo),
    };
  }
}
