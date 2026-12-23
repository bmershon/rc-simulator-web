// Steers along the course. At full strength it is the demo driver; blended in gently it is
// the helping hand that lets a small child get round by just holding "go".
import { clamp, rotate } from './rigid.js';

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const compass = q => { const f = rotate(q, [0, 0, -1]); return Math.atan2(f[0], -f[2]); };

export class Helper {
  constructor({ path, gates }, { ahead = 2.5, react = 0.35, gain = 1.6, calm = 0.12 } = {}) { Object.assign(this, { path, gates, ahead, react, gain, calm }); this.reset(); }
  reset() { this.k = -1; this.tack = 0; }

  /** Steering that turns the vehicle toward a compass angle. */
  toward(b, angle) { return clamp(this.gain * wrap(angle - compass(b.q)) + this.calm * b.w[1], -1, 1); }

  /** Follow the line. Also returns how sharply it bends, so a driver can slow down for it. */
  follow(b) {
    const P = this.path, N = P.length, d = i => Math.hypot(P[i % N][0] - b.p[0], P[i % N][2] - b.p[2]);
    if (this.k < 0 || d(this.k) > 12) { let best = 0; for (let i = 1; i < N; i++) if (d(i) < d(best)) best = i; this.k = best; }
    for (let j = 0; j < 20 && d(this.k + 1) <= d(this.k); j++) this.k = (this.k + 1) % N;
    const speed = Math.hypot(b.v[0], b.v[2]), n = Math.max(3, Math.round(2 * (this.ahead + this.react * speed)));
    const T = P[(this.k + n) % N], a = Math.atan2(T[0] - b.p[0], -(T[2] - b.p[2]));
    const dir = i => { const p = P[i % N], q = P[(i + 4) % N]; return Math.atan2(q[0] - p[0], -(q[2] - p[2])); };
    let bend = 0; for (let i = 0; i <= 3 * n; i += 6) bend = Math.max(bend, Math.abs(wrap(dir(this.k + i + 8) - dir(this.k + i))));
    return { steer: this.toward(b, a), bend };
  }

  /** Sail to the next gate, zigzagging when it lies too close to the wind. */
  sail(b, gate, from) {
    const aim = Math.atan2(gate.at[0] + gate.n[0] * 1.5 - b.p[0], -(gate.at[2] + gate.n[2] * 1.5 - b.p[2])), up = from * Math.PI / 180, off = wrap(aim - up);
    // Too slow to steer? Bear away and get moving first. Pointing at the wind only stalls it.
    const close = (Math.hypot(b.v[0], b.v[2]) < 0.55 ? 75 : 48) * Math.PI / 180;
    if (Math.abs(off) >= close) { this.tack = Math.sign(off); return this.toward(b, aim); }
    if (!this.tack) this.tack = Math.sign(wrap(compass(b.q) - up)) || 1;
    // Stay on this tack until the gate can be reached on the other one, or we stray too wide.
    const wide = (b.p[0] - gate.at[0]) * Math.cos(up) + (b.p[2] - gate.at[2]) * Math.sin(up);
    if (wide * this.tack > 7) this.tack = -Math.sign(wide);
    return this.toward(b, up + this.tack * close);
  }
}
