// A floating hull made of a grid of bottom panels. Each panel floats, planes, slams and drags
// on its own, so planing, leaning, hopping over waves and flipping come out of the forces
// instead of being scripted. No DOM, no renderer.
import { G, clamp, cross, rotate, unrotate, headingQuat, spin, bump } from '../rigid.js';
import { surface, STILL } from './water.js';

export const DT = 1 / 500;
export const RHO = 1000, AIR = 1.225;

export function makePanels({ length, beam, side, deadrise, com, bowRise = 0.085, bowTaper = 0.72, sternTaper = 0 }, NZ = 12, NX = 4) {
  const out = [], dz = length / NZ, dx = beam / NX, tan = Math.tan(deadrise), L = length / 0.88;
  const keel = z => bowRise * clamp((-z / L - 0.05) / 0.39, 0, 1) ** 2.2 + (sternTaper ? 0.05 * clamp((z / L - 0.1) / 0.34, 0, 1) ** 2 : 0);
  const wide = z => 1 - bowTaper * clamp((-z / L - 0.02) / 0.42, 0, 1) ** 2 - sternTaper * clamp((z / L - 0.05) / 0.39, 0, 1) ** 2;
  for (let i = 0; i < NZ; i++) for (let j = 0; j < NX; j++) {
    const z = -length / 2 + (i + 0.5) * dz, k = wide(z), x = (-beam / 2 + (j + 0.5) * dx) * k, s = Math.sign(x);
    const n = [-s * tan, 1, -(keel(z + 0.01) - keel(z - 0.01)) / 0.02], l = Math.hypot(...n);
    out.push({ at: [x, keel(z) + Math.abs(x) * tan - com[1], z - com[2]], n: n.map(c => c / l), area: dz * dx * k, l,
      outer: j === 0 || j === NX - 1 ? s : 0, dz, tall: side - keel(z) * 0.35 });
  }
  return out;
}

export class Hull {
  constructor(spec, panels) { this.spec = spec; this.panels = panels; this.t = 0; }

  reset(p, heading = 0) {
    this.p = [p[0], this.spec.draft, p[2]]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.q = headingQuat(heading);
    this.steer = 0; this.impact = 0; this.wet = 1; this.slam = 0; this.aground = false;
  }
  get upright() { return rotate(this.q, [0, 1, 0])[1]; }

  /** World position and velocity through the air/water axes of a point fixed to the hull. */
  at(c) { const r = rotate(this.q, c); return [this.p[0] + r[0], this.p[1] + r[1], this.p[2] + r[2]]; }
  moving(c) { const r = cross(this.w, c), v = this.vb; return [v[0] + r[0], v[1] + r[1], v[2] + r[2]]; }
  push(f, at) { const t = cross(at, f); for (let a = 0; a < 3; a++) { this.F[a] += f[a]; this.T[a] += t[a]; } }
  dip(pos, waves, above, range) { return clamp((surface(waves, pos[0], pos[2], this.t)[0] - pos[1] + above) / range, 0, 1); }

  /** controls: go -1..1, steer -1..1 (right positive). world: waves, wind, shapes, bed(x, z). */
  step(controls, { waves, wind = STILL, shapes = [], bed = null }) {
    this.t += DT;
    const B = this.spec, { q, w } = this;
    this.F = [0, 0, 0]; this.T = [0, 0, 0]; this.vb = unrotate(q, this.v);
    this.steer += clamp(clamp(controls.steer, -1, 1) - this.steer, -DT / 0.12, DT / 0.12); // servo speed
    const upB = unrotate(q, [0, 1, 0]);

    let wet = 0, slam = 0; this.aground = false; this.impact = 0;
    for (const P of this.panels) {
      const pos = this.at(P.at), [level, rise] = surface(waves, pos[0], pos[2], this.t), depth = level - pos[1];
      const v = this.moving(P.at); for (let a = 0; a < 3; a++) v[a] -= rise * upB[a]; // the water moves up and down too

      // Buoyancy of the column of hull above this panel, right way up or not.
      const h = P.tall * upB[1], low = Math.min(0, h), under = clamp((depth - low) / Math.max(Math.abs(h), 0.02), 0, 1);
      if (under > 0) {
        const f = RHO * G * P.area * P.tall * under, mid = [P.at[0], P.at[1] + P.tall * (h >= 0 ? under / 2 : 1 - under / 2), P.at[2]];
        this.push(upB.map(x => x * f), mid);
        if (depth <= 0 || h < 0) { // rolled over or swamped: the deck drags hard
          const drag = 0.25 * RHO * P.area * under * (Math.hypot(...v) + 0.3); this.push(v.map(x => -x * drag), mid);
        }
      }
      if (bed) { // lake bed and shore
        const g = bed(pos[0], pos[2]) - pos[1];
        if (g > 0) {
          this.aground = true;
          const vw = rotate(q, this.moving(P.at)), fn = clamp(2500 * g - 40 * vw[1], 0, 60), k = Math.min(0.5 * fn / (Math.hypot(vw[0], vw[2]) + 1e-6), 12);
          this.push(unrotate(q, [-k * vw[0], fn, -k * vw[2]]), P.at);
        }
      }
      if (depth <= 0 || h < 0) continue;

      const film = clamp(depth / 0.012, 0, 1); wet += film;
      const speed = Math.hypot(...v), press = -(v[0] * P.n[0] + v[1] * P.n[1] + v[2] * P.n[2]);
      // Water pushed aside pushes back: this one line is planing lift, wave slam and roll damping.
      // Water cannot pull nearly as hard, because air gets in under the hull.
      const f = 0.5 * RHO * P.area * P.l * film * press * (1.15 * speed + 0.25) * (press > 0 ? 1 : 0.25);
      this.push(P.n.map(x => x * f), P.at);
      if (press > 1) slam += f * (press - 1);
      const rub = 0.5 * RHO * P.area * film * 0.0042 * speed;
      this.push(v.map((x, a) => -rub * (x + press * P.n[a])), P.at);
      if (P.outer) { // hull side, resists sliding when it is deep enough
        const deep = clamp(depth, 0, P.tall), out = v[0] * P.outer;
        if (out > 0) this.push([-P.outer * 0.5 * RHO * P.dz * deep * 1.1 * out * (Math.abs(out) + 0.35 * speed), 0, 0], P.at);
      }
    }
    this.wet = wet / this.panels.length; this.slam = slam;

    // Wind over the hull.
    const air = unrotate(q, wind.at(this.p[0], this.p[2], this.t));
    this.air = this.vb.map((x, a) => x - air[a]); // the boat's speed through the air
    const va = Math.hypot(...this.air);
    this.push(this.air.map((x, a) => -0.5 * AIR * va * B.airDrag[a] * x), [0, 0.03, 0]);
    for (let a = 0; a < 3; a++) this.T[a] -= 0.004 * w[a];

    this.drive(controls, waves);

    const Fw = rotate(q, this.F); Fw[1] -= B.mass * G;
    const gyro = cross(w, w.map((x, a) => x * B.inertia[a]));
    for (let a = 0; a < 3; a++) { this.v[a] += Fw[a] / B.mass * DT; w[a] = clamp(w[a] + (this.T[a] - gyro[a]) / B.inertia[a] * DT, -30, 30); }
    for (const sh of shapes) for (const c of B.balls) this.impact = Math.max(this.impact, bump(this, B, c, 0.11, sh, 0.3, 0.3));
    for (let a = 0; a < 3; a++) this.p[a] += this.v[a] * DT;
    this.q = spin(q, w, DT);
  }

  /** A small upright wing in the water: rudder, turn fin or keel. It stalls if asked for too much. */
  foil(c, area, angle, flow, waves, { slope = 2.4, stall = 0.3, above = 0.03, range = 0.05, dir = [1, 0, 0] } = {}) {
    const dip = this.dip(this.at(c), waves, above, range), v = this.moving(c), side = v[0] * dir[0] + v[1] * dir[1];
    if (!dip) return 0;
    const s = Math.sign(flow || 1), slip = Math.atan2(side, Math.abs(flow) + 0.05) * s, a = clamp(slip + angle, -1.5, 1.5);
    const cl = slope * Math.sin(a) * (Math.abs(a) < stall ? 1 : stall / Math.abs(a) * 0.9 + 0.1);
    const f = 0.5 * RHO * area * dip * (flow * flow + side * side), l = -f * cl * s;
    this.push([l * dir[0], l * dir[1], f * (0.01 + 1.1 * Math.sin(a) ** 2 * (Math.abs(a) < stall ? 0.3 : 1)) * s], c);
    return l;
  }
}
