// Flies through the same folds and flaps you use. It holds a bank and a speed for the easier levels,
// and picks its own way between the towers for small children and the demo.
import { clamp } from '../rigid.js';

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export class Pilot {
  constructor(city) { this.city = city; this.reset(); }
  reset() { this.turn = 0; this.look = 0; }
  /** bank: radians, right positive. fast: share of cruise speed. */
  hold(g, { bank = 0, fast = 1 }) {
    const p = -g.w[2], small = clamp(4 / g.span, 0.5, 3) ** 0.5;
    const roll = clamp(1.6 * (bank - g.bank) - 0.32 / small * p, -1, 1);
    const V = g.spec.cruise, slow = g.speed / (V * fast) - 1, level = g.level - 0.07, nose = clamp(level + 0.55 * slow, -0.5, 0.35);
    const pitch = clamp(1.8 * (nose - g.nose) - 0.35 * g.w[0] + 1.1 * (1 / Math.max(0.5, Math.cos(g.bank)) - 1), -0.8, 0.9);
    const slip = Math.atan2(g.vb[0], Math.max(0.5, -g.vb[2])); // point the nose into the airflow: a coordinated turn
    return { pitch, roll, yaw: clamp(1.4 * slip + 0.25 * g.w[1] + 0.35 * bank, -1, 1) };
  }
  /** Bank to use to reach a point, turning away from anything solid ahead. */
  guide(g, to, dt, most = 0.6) {
    if ((this.look -= dt) <= 0) {
      this.look = 0.15; const track = Math.atan2(g.v[0], -g.v[2]), aim = Math.atan2(to[0] - g.p[0], -(to[2] - g.p[2])), V = Math.max(3, Math.hypot(g.v[0], g.v[2])), sink = clamp(-g.v[1] / V, -0.05, 0.3); let best = Infinity;
      for (const d of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7]) {
        const h = aim + d, turn = Math.abs(wrap(h - track)); let cost = Math.abs(d) + turn * 0.15; const far = 9 * V + 15;
        for (let s = 1; s <= 12; s++) { const r = far * s / 12, a = track + wrap(h - track) * clamp(r / (2.2 * V), 0, 1), x = g.p[0] + Math.sin(a) * r, z = g.p[2] - Math.cos(a) * r; if (this.city.roof(x, z, 4 + g.span) > g.p[1] - sink * r - 3) { cost += 5 * (1.1 - s / 12); break; } }
        if (cost < best) { best = cost; this.turn = h; }
      }
    }
    return clamp(1.1 * wrap(this.turn - Math.atan2(g.v[0], -g.v[2])), -most, most);
  }
}
