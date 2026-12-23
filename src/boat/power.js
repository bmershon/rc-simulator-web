// RC deep-V racing boat, 0.9 m long, about 70 km/h flat out.
import { clamp, massProperties } from '../rigid.js';
import { Hull, makePanels, AIR, DT } from './hull.js';

const DEG = Math.PI / 180;
const PARTS = [ // [name, kg, centre, size]
  ['hull and deck', 1.35, [0, 0.065, 0], [0.24, 0.12, 0.86]],
  ['batteries', 1.15, [0, 0.03, -0.02], [0.13, 0.05, 0.16]],
  ['motor and mount', 0.62, [0, 0.035, 0.13], [0.06, 0.06, 0.11]],
  ['speed controller', 0.2, [0, 0.04, 0.03], [0.06, 0.03, 0.1]],
  ['driveline, rudder, struts', 0.33, [0, 0, 0.4], [0.05, 0.05, 0.16]],
];
const BODY = massProperties(PARTS), LOW = -BODY.com[1], STERN = 0.44 - BODY.com[2];
export const POWER = {
  ...BODY, length: 0.88, beam: 0.25, side: 0.1, deadrise: 20 * DEG, draft: 0.02 - LOW,
  thrust: 78, pitchSpeed: 31, spool: 0.12, reverse: 0.3, // N standing still, m/s of zero thrust, s
  propTorque: 0.004,                                      // N m of roll per N of thrust
  rudderArea: 0.0008, rudderAngle: 24 * DEG, finArea: 0.0016,
  airDrag: [0.066, 0.13, 0.022], airLift: 0.03,           // m^2
  balls: [-0.3, 0, 0.3].map(z => [0, LOW + 0.07, z]),
};
const PROP = [0, LOW - 0.022, STERN + 0.04], RUDDER = [0, LOW - 0.03, STERN + 0.09], FIN = [0, LOW + 0.004, 0.17];

export class PowerBoat extends Hull {
  constructor({ power = 1 } = {}) { super(POWER, makePanels(POWER)); this.power = power; this.reset([0, 0, 0]); }
  reset(p, heading) { super.reset(p, heading); this.n = 0; this.propWet = 1; }

  drive({ go }, waves) {
    const B = POWER, want = go < 0 ? go * B.reverse : Math.min(1, go) * this.power;
    // The prop loses bite when it comes out of the water, and slips badly from a standstill.
    const cover = this.propWet = this.dip(this.at(PROP), waves, 0.018, 0.03);
    this.n += (want - this.n) * DT / (B.spool * (0.35 + 0.65 * cover));
    const ahead = -this.moving(PROP)[2], n = this.n, bite = 0.45 + 0.55 * clamp(Math.abs(ahead) / 5, 0, 1);
    const thrust = B.thrust * cover * bite * (n >= 0 ? clamp(n * n - n * ahead / B.pitchSpeed, -0.15 * n, 1) : -n * n + n * Math.max(0, ahead) / B.pitchSpeed);
    this.push([0, 0, -thrust], PROP); this.T[2] += B.propTorque * thrust;
    this.foil(RUDDER, B.rudderArea, this.steer * B.rudderAngle, ahead + 0.25 * Math.sqrt(Math.max(0, thrust)) * cover, waves);
    this.foil(FIN, B.finArea, 0, ahead, waves);
    // Lift under a raised bow. This is what blows a fast boat over backwards.
    const va = Math.hypot(...this.air);
    if (va > 3) this.push([0, clamp(-this.air[1] / va, -1, 1) * 0.8 * AIR * va * va * B.airLift, 0], [0, 0, -0.12]);
  }
}
