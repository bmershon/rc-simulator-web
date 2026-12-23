// 5-inch FPV quad: rigid body, four motors, and a Betaflight-style flight controller.
// No DOM and no renderer, so it runs in Node tests. SI units, radians.
//
// World: x right, y up, -z forward. Body: x right, y up (thrust), -z nose.
// Positive body rates: wx nose up, wy yaw LEFT, wz roll LEFT.

import { G, clamp, cross, rotate, unrotate, headingQuat, spin, massProperties, nearest } from '../rigid.js';

export const DT = 1 / 1000;
const RHO = 1.225, DEG = Math.PI / 180;

// The airframe as a list of solid parts: [name, kg, centre, size], metres, before balancing.
// Mass, balance point and inertia all follow from this, so changing a part changes the feel.
const PARTS = [
  ['battery', 0.195, [0, 0.043, 0.004], [0.038, 0.036, 0.076]],
  ['stack and camera', 0.075, [0, 0.014, -0.012], [0.036, 0.022, 0.09]],
  ['centre plates', 0.075, [0, 0.012, 0], [0.045, 0.03, 0.15]],
  ['wiring and receiver', 0.045, [0, 0.01, 0.03], [0.04, 0.02, 0.05]],
  ...[[1, -1], [1, 1], [-1, 1], [-1, -1]].flatMap(([x, z]) => [
    ['motor and prop', 0.0375, [x * 0.078, 0.014, z * 0.078], [0.027, 0.02, 0.027]],
    ['arm and speed controller', 0.0275, [x * 0.045, 0, z * 0.045], [0.06, 0.006, 0.06]],
  ]),
];
const BODY = massProperties(PARTS);

export const QUAD = {
  mass: BODY.mass,
  inertia: BODY.inertia,  // about x (pitch), y (yaw), z (roll), kg m^2
  propHeight: 0.026 - BODY.com[1], // prop plane relative to the balance point
  arm: 0.078,             // motor offset from centre along x and along z
  maxThrust: 13,          // N per motor, standing still: about 8:1 thrust to weight
  pitchSpeed: 58,         // m/s of airflow through the prop where full-rpm thrust reaches zero
  spinUp: 0.014, spinDown: 0.013, // motor time constants, s: light props, active braking
  idle: 0.035,
  torqueRatio: 0.013,     // prop reaction torque / thrust, m
  rotorMomentum: 5e-6 * 2800, // one rotor's spin inertia times its full speed, N m s
  dragArea: [0.012, 0.015, 0.012], // Cd*A by body axis, m^2
  rotorDrag: 0.16,        // N per m/s sideways, per motor at full rpm
  discArea: 0.0127,
};

// Betaflight "actual" rates: centre sensitivity and maximum in deg/s, and expo.
export const RATES = {
  soft: { center: 90, max: 400, yawMax: 300, expo: 0.4 },
  standard: { center: 160, max: 670, yawMax: 500, expo: 0.5 },
  race: { center: 220, max: 900, yawMax: 650, expo: 0.45 },
};
export function rateCurve(x, center, max, expo) {
  const a = Math.abs(x);
  return (x * center + Math.sign(x) * Math.max(0, max - center) * a * (a ** 5 * expo + a * (1 - expo))) * DEG;
}

// roll, pitch, yaw order is replaced by body axis order: x (pitch), y (yaw), z (roll).
const PID = {
  p: [0.022, 0.13, 0.02], i: [0.16, 0.3, 0.15], d: [0.0003, 0, 0.00027], ff: [0.0006, 0.0015, 0.00055],
};
const ANGLE = { max: 50 * DEG, gain: 7 };
const MOTORS = [[1, -1, 1], [1, 1, -1], [-1, 1, 1], [-1, -1, -1]]; // sign x, sign z, yaw torque sign
const CORNERS = [];
for (const [sx, sz] of MOTORS) CORNERS.push([sx * 0.11, -0.035, sz * 0.11], [sx * 0.11, 0.04, sz * 0.11]);

export class Drone {
  constructor({ rates = 'standard', mode = 'acro', throttleLimit = 1 } = {}) {
    Object.assign(this, { rates, mode, throttleLimit });
    this.reset([0, 0.035, 0], 0);
  }

  reset(p, heading = 0, flying = false) {
    this.p = [...p]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.q = headingQuat(heading);
    this.armed = true; this.impact = 0; this.touching = false;
    const n = flying ? Math.sqrt(QUAD.mass * G / (4 * QUAD.maxThrust)) : 0;
    this.n = [n, n, n, n];
    this.gyro = [0, 0, 0]; this.gyroD = [0, 0, 0]; this.i = [0, 0, 0];
    this.sp = [0, 0, 0]; this.spSlow = [0, 0, 0];
    this.rc1 = null; this.rc2 = null; this.wash = [0, 0, 0, 0]; this.washing = 0; this.seed = 1;
  }

  /** Throttle stick that holds a level hover. */
  get hoverStick() {
    const u = Math.sqrt(QUAD.mass * G / (4 * QUAD.maxThrust)) ** 1.25;
    return clamp((u - QUAD.idle) / (1 - QUAD.idle) / this.throttleLimit, 0, 1);
  }

  random() { this.seed = (this.seed * 48271) % 2147483647; return this.seed / 1073741823.5 - 1; }

  /** Radio frames arrive about 30 times a second. Two short lags turn the steps into
   *  smooth stick motion, as Betaflight's RC smoothing does. */
  smooth(s) {
    const t = [s.thr, s.ail, s.ele, s.rud];
    if (!this.rc1) { this.rc1 = [...t]; this.rc2 = [...t]; }
    for (let i = 0; i < 4; i++) {
      const k = DT / (i ? 0.011 : 0.006); // throttle gets the lighter touch
      this.rc1[i] += (t[i] - this.rc1[i]) * k; this.rc2[i] += (this.rc1[i] - this.rc2[i]) * k; }
    return this.rc2;
  }

  setpoint(ail, ele, rud) {
    const r = RATES[this.rates], yaw = -rateCurve(rud, r.center, r.yawMax, r.expo);
    if (this.mode !== 'angle') return [rateCurve(ele, r.center, r.max, r.expo), yaw, -rateCurve(ail, r.center, r.max, r.expo)];
    // Self-level: rotate the body's up axis toward the lean the sticks ask for. Yaw turns
    // about the vertical, so the nose sweeps along the horizon even while leaning.
    const up = unrotate(this.q, [0, 1, 0]);
    const lean = Math.hypot(ail, ele), k = lean > 1 ? 1 / lean : 1;
    const pitch = Math.asin(clamp(-up[2], -1, 1)), roll = Math.atan2(up[0], up[1]);
    const ex = ele * k * ANGLE.max - pitch, ez = -ail * k * ANGLE.max - roll;
    return [clamp(ex * ANGLE.gain, -6, 6) + yaw * up[0], yaw * up[1], clamp(ez * ANGLE.gain, -8, 8) + yaw * up[2]];
  }

  controller(thr, sp) {
    const out = [0, 0, 0], soften = 1 / (1 + 0.8 * thr); // motors bite harder at high throttle
    for (let a = 0; a < 3; a++) {
      const last = this.gyro[a];
      this.gyro[a] += (this.w[a] - last) * DT / 0.0015;
      this.gyroD[a] += ((this.gyro[a] - last) / DT - this.gyroD[a]) * DT / 0.003;
      const err = sp[a] - this.gyro[a], dsp = (sp[a] - this.sp[a]) / DT;
      this.sp[a] = sp[a];
      this.spSlow[a] += (sp[a] - this.spSlow[a]) * DT / 0.03;
      // Hold back the integral during quick stick moves, which prevents bounce-back after flips.
      const relax = Math.max(0, 1 - Math.abs(sp[a] - this.spSlow[a]) / 0.7);
      this.i[a] = this.touching && thr < 0.05 ? 0 : clamp(this.i[a] + err * PID.i[a] * relax * DT, -0.25, 0.25);
      out[a] = (PID.p[a] * err + this.i[a] - PID.d[a] * this.gyroD[a] + PID.ff[a] * clamp(dsp, -150, 150)) * soften;
    }
    if (Math.abs(out[1]) > 0.4) { // yaw is weak: do not wind up while it is flat out
      out[1] = clamp(out[1], -0.4, 0.4);
      this.i[1] *= 1 - DT / 0.05;
    }
    return out;
  }

  /** Mixer with airmode: attitude control has priority and throttle shifts to make room. */
  mix(thr, c) {
    let m = MOTORS.map(([sx, sz, sy]) => -sz * c[0] + sy * c[1] + sx * c[2]);
    let hi = Math.max(...m), lo = Math.min(...m);
    if (hi - lo > 1) { const k = 1 / (hi - lo); m = m.map(x => x * k); hi *= k; lo *= k; }
    const t = clamp(thr, -lo, 1 - hi);
    return m.map(x => QUAD.idle + (1 - QUAD.idle) * (t + x));
  }

  /** One 1 ms step. sticks as from applyProfile(). shapes: obstacles from course.js. */
  step(sticks, shapes = []) {
    const Q = QUAD, [thrRaw, ail, ele, rud] = this.smooth(sticks);
    const thr = clamp(thrRaw * this.throttleLimit, 0, 1);
    const u = this.armed ? this.mix(thr, this.controller(thr, this.setpoint(ail, ele, rud))) : [0, 0, 0, 0];

    const vb = unrotate(this.q, this.v), w = this.w;
    const load = (this.n[0] ** 2 + this.n[1] ** 2 + this.n[2] ** 2 + this.n[3] ** 2) / 4;
    const sag = 1 - 0.07 * load; // battery voltage drops under load
    const F = [0, 0, 0], T = [0, 0, 0];

    // Prop wash: sinking into your own disturbed air shakes the quad and costs lift.
    const induced = Math.max(3, Math.sqrt(load * Q.maxThrust / (2 * RHO * Q.discArea)));
    const sink = -vb[1] / induced, side = Math.hypot(vb[0], vb[2]) / induced;
    this.washing = clamp(1 - Math.abs(sink - 0.95) / 0.7, 0, 1) * clamp(1.4 - side, 0, 1);
    const up = rotate(this.q, [0, 1, 0]);
    const ground = up[1] > 0.5 ? 1 + Math.min(0.2, (0.0635 / (4 * Math.max(0.03, this.p[1]))) ** 2 * 4) : 1;

    let nSum = 0, rotor = 0;
    for (let i = 0; i < 4; i++) {
      const [sx, sz, sy] = MOTORS[i], x = sx * Q.arm, z = sz * Q.arm;
      const target = u[i] ** 0.8 * sag, n0 = this.n[i];
      const n = this.n[i] = n0 + (target - n0) * DT / (target > n0 ? Q.spinUp : Q.spinDown);
      nSum += n; rotor -= sy * n; // a rotor that pushes the frame left is itself turning right
      // Air moving down through the disc unloads the prop, moving up through it loads the prop.
      // Using each motor's own speed also gives natural resistance to rolling and pitching.
      // Sinking gains only about half as much lift as climbing loses, because the prop's own
      // downwash adjusts to it. Without this the quad hangs in the air when you ease off.
      let axial = vb[1] + w[2] * x - w[0] * z;
      if (vb[1] < 0) axial -= 0.5 * vb[1];
      let t = clamp(n * n - n * axial / Q.pitchSpeed, -0.3 * n * n, 1.3 * n * n) * Q.maxThrust * ground;
      this.wash[i] += (this.random() * 4 - this.wash[i]) * DT / 0.01;
      t *= 1 + this.washing * (0.35 * this.wash[i] - 0.2);
      F[1] += t;
      T[0] -= z * t; T[2] += x * t;
      T[1] += sy * (Q.torqueRatio * n * n * Q.maxThrust + Q.rotorMomentum * (n - n0) / DT);
    }

    const speed = Math.hypot(...vb);
    for (let a = 0; a < 3; a++) {
      F[a] -= 0.5 * RHO * Q.dragArea[a] * speed * vb[a];
      if (a !== 1) { // drag on the props acts at prop height, so it also tips the frame
        const f = -Q.rotorDrag * nSum * vb[a];
        F[a] += f; if (a === 2) T[0] += Q.propHeight * f; else T[2] -= Q.propHeight * f;
      }
      T[a] -= 2e-5 * Math.abs(w[a]) * w[a];
    }
    const Fw = rotate(this.q, F);
    Fw[1] -= Q.mass * G;

    this.touching = false; this.impact = 0;
    if (this.p[1] < 0.2) this.groundContact(Fw, T);

    // Euler's equations. The rotors' own spin is part of the angular momentum (precession).
    const gyro = cross(w, [w[0] * Q.inertia[0], w[1] * Q.inertia[1] + rotor * Q.rotorMomentum, w[2] * Q.inertia[2]]);
    for (let a = 0; a < 3; a++) {
      this.v[a] += Fw[a] / Q.mass * DT;
      w[a] = clamp(w[a] + (T[a] - gyro[a]) / Q.inertia[a] * DT, -60, 60);
    }
    for (const s of shapes) this.collide(s);
    for (let a = 0; a < 3; a++) this.p[a] += this.v[a] * DT;

    this.q = spin(this.q, w, DT);
  }

  groundContact(Fw, T) {
    for (const c of CORNERS) {
      const r = rotate(this.q, c), depth = -(this.p[1] + r[1]);
      if (depth <= 0) continue;
      this.touching = true;
      const spin = rotate(this.q, cross(this.w, c));
      const v = [this.v[0] + spin[0], this.v[1] + spin[1], this.v[2] + spin[2]];
      this.impact = Math.max(this.impact, -v[1]);
      const fn = Math.max(0, 2000 * depth - 12 * v[1]);
      const drag = Math.min(0.6 * fn / (Math.hypot(v[0], v[2]) + 1e-6), 30);
      const f = [-drag * v[0], fn, -drag * v[2]];
      for (let a = 0; a < 3; a++) Fw[a] += f[a];
      const t = cross(c, unrotate(this.q, f));
      for (let a = 0; a < 3; a++) T[a] += t[a];
    }
  }

  collide(s) {
    const R = 0.12, hit = nearest(s, this.p);
    if (hit.d >= R) return;
    const n = hit.n, vn = this.v[0] * n[0] + this.v[1] * n[1] + this.v[2] * n[2];
    for (let a = 0; a < 3; a++) this.p[a] += n[a] * (R - hit.d);
    this.touching = true;
    if (vn >= 0) return;
    this.impact = Math.max(this.impact, -vn);
    // Bounce, plus friction at the contact point. How much it spins the quad and how much it
    // slows it depends on the real mass and inertia.
    const jn = -1.35 * vn * QUAD.mass, r = unrotate(this.q, n).map(x => -x * R);
    const spin = rotate(this.q, cross(this.w, r));
    const slip = this.v.map((v, a) => v - n[a] * vn + spin[a]), size = Math.hypot(...slip) + 1e-6;
    const roll = (QUAD.inertia[0] + QUAD.inertia[1] + QUAD.inertia[2]) / 3;
    const jt = Math.min(0.4 * jn, size / (1 / QUAD.mass + R * R / roll));
    const push = slip.map(x => -x / size * jt), turn = cross(r, unrotate(this.q, push));
    for (let a = 0; a < 3; a++) {
      this.v[a] += (n[a] * jn + push[a]) / QUAD.mass;
      this.w[a] += turn[a] / QUAD.inertia[a];
    }
  }
}
