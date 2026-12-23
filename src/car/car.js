// RC 1/10 four-wheel-drive buggy. Four sprung wheels on the ground, tyres with a grip limit,
// and in the air only the spinning wheels to steer the nose with. No DOM, no renderer.
import { G, clamp, cross, dot, rotate, unrotate, headingQuat, spin, massProperties, bump } from '../rigid.js';

export const DT = 1 / 500;
const PARTS = [ // [name, kg, centre, size]
  ['chassis and shell', 0.5, [0, 0.055, 0], [0.13, 0.06, 0.36]],
  ['battery', 0.3, [0.035, 0.03, 0.01], [0.047, 0.025, 0.14]],
  ['motor', 0.19, [-0.035, 0.04, 0.06], [0.04, 0.04, 0.055]],
  ['electronics', 0.12, [-0.035, 0.035, -0.05], [0.05, 0.03, 0.09]],
  ...[[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([x, z]) => ['wheel and axle', 0.14, [x * 0.105, 0.03, z * 0.142], [0.05, 0.085, 0.085]]),
];
const BODY = massProperties(PARTS);
export const CAR = {
  ...BODY, radius: 0.043, travel: 0.045, rest: 0.0,
  spring: 380, damp: 17,
  force: 26, topSpeed: 17, brake: 22, reverse: 0.4, // N at the tyres standing still, m/s, N
  grip: 1.05, rearGrip: 1.14, stiff: 9, // grippier rear tyres keep the tail behind the nose
  frontDrive: 0.56, // share of the drive sent to the front, which pulls the car straight
  steer: 27 * Math.PI / 180,
  wheelSpin: 1.8e-4, // spin inertia of all the wheels, kg m^2
  drag: 0.018, down: 0.02, // m^2
  balls: [[0, 0.03, -0.12], [0, 0.03, 0.12]],
};
const WHEELS = [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([x, z]) => ({ at: [x * 0.105 - BODY.com[0], 0.075 - BODY.com[1], z * 0.142 - BODY.com[2]], front: z < 0 }));
const SHELL = [[-0.09, 0.1, 0.1], [0.09, 0.1, 0.1], [-0.07, 0.09, -0.12], [0.07, 0.09, -0.12], [-0.1, 0.03, 0.2], [0.1, 0.03, 0.2], [-0.08, 0.03, -0.21], [0.08, 0.03, -0.21]]
  .map(c => c.map((x, a) => x - BODY.com[a]));
export const RIDE = 0.085; // height of the balance point at rest, near enough to drop in

export class Car {
  constructor({ power = 1, steady = 0 } = {}) { Object.assign(this, { power, steady }); this.t = 0; this.reset([0, 0, 0]); }
  reset(p, heading = 0) {
    this.p = [p[0], p[1] + RIDE, p[2]]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.q = headingQuat(heading);
    this.steer = 0; this.lock = 0; this.roll = 0; this.impact = 0; this.grounded = 4; this.slide = 0; this.drop = [0, 0, 0, 0]; this.turn = [0, 0, 0, 0];
  }
  get upright() { return rotate(this.q, [0, 1, 0])[1]; }

  /** controls: go -1..1 (negative brakes, then reverses), steer -1..1. world: ground(x, z) -> [height, dx, dz, grip], shapes */
  step({ go, steer }, { ground, shapes = [] }) {
    this.t += DT;
    const C = CAR, { q, w } = this, F = [0, 0, 0], T = [0, 0, 0]; // F in world axes, T in body axes
    const push = (f, c) => { const t = cross(c, unrotate(q, f)); for (let a = 0; a < 3; a++) { F[a] += f[a]; T[a] += t[a]; } };
    const vel = c => { const r = rotate(q, cross(w, c)); return [this.v[0] + r[0], this.v[1] + r[1], this.v[2] + r[2]]; };
    this.steer += clamp(clamp(steer, -1, 1) - this.steer, -DT / 0.11, DT / 0.11);
    const up = rotate(q, [0, 1, 0]), nose = rotate(q, [0, 0, -1]), speed = dot(this.v, nose), fast = Math.hypot(...this.v);
    // Softer around the centre, and less lock at speed: about what the front tyres can use.
    const most = Math.min(C.steer, Math.atan(0.284 * 1.1 * G / Math.max(fast * fast, 1)) + 0.1);
    const lock = this.lock = most * this.steer * (0.75 + 0.25 * this.steer * this.steer);

    // Motor at the tyres: strongest standing still, fading to nothing at top speed.
    const top = C.topSpeed * Math.sqrt(this.power);
    let pull;
    if (go > 0.02) pull = C.force * this.power * clamp(go - this.roll / top, -0.25, 1);
    else if (go < -0.02) pull = this.roll > 0.4 ? C.brake * go : C.force * 0.6 * clamp(go - this.roll / (top * C.reverse), -1, 0.3);
    else pull = -1.6 * clamp(this.roll, -1, 1); // drag of the motor when you let go

    this.impact = 0; this.grounded = 0; let slide = 0, sum = 0;
    WHEELS.forEach((W, i) => {
      const r = rotate(q, W.at), x = this.p[0] + r[0], y = this.p[1] + r[1], z = this.p[2] + r[2];
      const [h, gx, gz, grip = 1] = ground(x, z), l = Math.hypot(gx, 1, gz), n = [-gx / l, 1 / l, -gz / l], lean = dot(up, n);
      const reach = (y - h) * n[1] / Math.max(0.3, lean) - C.radius; // how far the wheel hangs below its mount
      this.drop[i] += (clamp(reach, 0, C.travel) - this.drop[i]) * 0.2;
      if (lean < 0.3 || reach > C.travel) return;
      const v = vel(W.at), squash = C.travel - reach;
      let load = C.spring * Math.min(squash, C.travel) - C.damp * dot(v, n) + (squash > C.travel ? 1600 * (squash - C.travel) : 0);
      load = clamp(load, 0, 140); if (!load) return;
      this.grounded++;
      const a = W.front ? lock : 0, head = rotate(q, [Math.sin(a), 0, -Math.cos(a)]);
      const f0 = head.map((x, k) => x - n[k] * dot(head, n)), fl = Math.hypot(...f0), fwd = f0.map(x => x / fl), side = cross(fwd, n);
      const vf = dot(v, fwd), vs = dot(v, side);
      // Tyre: push grows with slip up to the grip limit, and driving force uses up the same grip.
      const limit = C.grip * (W.front ? 1 : C.rearGrip) * grip * load * (1 - 0.0025 * load);
      let fs = -limit * Math.tanh(C.stiff * vs / Math.max(Math.abs(vf), 1.2)), ff = pull / 2 * (W.front ? C.frontDrive : 1 - C.frontDrive);
      const use = Math.hypot(fs, ff) / limit;
      if (use > 1) { fs /= use; ff /= use; }
      slide = Math.max(slide, clamp(Math.abs(vs) / 3 + Math.max(0, Math.abs(pull / 4) / limit - 1), 0, 1));
      push(fwd.map((x, k) => x * ff + side[k] * fs + n[k] * load), W.at.map((x, k) => x - (k === 1 ? reach + C.radius * 0.7 : 0)));
      sum += vf;
    });
    this.slide = slide;

    // Wheel speed. In the air, spinning the wheels up tips the nose up and braking tips it down.
    const before = this.roll;
    if (this.grounded) this.roll += (sum / this.grounded - this.roll) * DT / 0.02;
    else { this.roll += ((Math.abs(go) < 0.02 ? 0.6 * this.roll : clamp(go, -0.1, 1) * top) - this.roll) * DT / 0.18; T[0] += C.wheelSpin / C.radius * (this.roll - before) / DT; }
    this.turn = this.turn.map(a => a + this.roll / C.radius * DT);

    const air = 0.5 * 1.225 * fast;
    for (let a = 0; a < 3; a++) F[a] -= air * C.drag * this.v[a] + air * fast * C.down * up[a] * (this.grounded ? 1 : 0.3);
    for (let a = 0; a < 3; a++) T[a] -= 0.0012 * w[a];
    if (this.steady) { // help for beginners: resists spinning out and tipping over
      const level = cross(unrotate(q, [0, 1, 0]), [0, 1, 0]);
      T[0] -= this.steady * (0.25 * level[0] + 0.02 * w[0]); T[2] -= this.steady * (0.5 * level[2] + 0.03 * w[2]);
      const want = -speed * Math.tan(lock) / 0.284; if (this.grounded > 1) T[1] += this.steady * 0.12 * clamp(want - w[1], -4, 4);
    }

    // Shell scraping the ground when it is on its lid or bottoms out.
    for (const c of SHELL) {
      const r = rotate(q, c), g = ground(this.p[0] + r[0], this.p[2] + r[2]), deep = g[0] - this.p[1] - r[1];
      if (deep <= 0) continue;
      const v = vel(c); this.impact = Math.max(this.impact, -v[1]);
      const fn = clamp(3000 * deep - 12 * v[1], 0, 200), k = Math.min(0.45 * fn / (Math.hypot(v[0], v[2]) + 1e-6), 8);
      push([-k * v[0], fn, -k * v[2]], c);
    }

    F[1] -= C.mass * G;
    const gyro = cross(w, w.map((x, a) => x * C.inertia[a]));
    for (let a = 0; a < 3; a++) { this.v[a] += F[a] / C.mass * DT; w[a] = clamp(w[a] + (T[a] - gyro[a]) / C.inertia[a] * DT, -30, 30); }
    for (const s of shapes) for (const c of C.balls) this.impact = Math.max(this.impact, bump(this, C, c, 0.1, s, 0.25, 0.3));
    for (let a = 0; a < 3; a++) this.p[a] += this.v[a] * DT;
    this.q = spin(q, w, DT);
  }
}
