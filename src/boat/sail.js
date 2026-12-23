// RC one-metre racing yacht: 4 kg, more than half of it a lead bulb on a deep fin.
import { G, clamp, massProperties, rotate, unrotate } from '../rigid.js';
import { Hull, makePanels, AIR, DT } from './hull.js';

const DEG = Math.PI / 180;
const PARTS = [
  ['hull and deck', 0.75, [0, 0.07, 0], [0.16, 0.1, 0.96]],
  ['radio, winch, battery', 0.4, [0, 0.05, 0.02], [0.08, 0.05, 0.2]],
  ['fin', 0.25, [0, -0.17, 0.0], [0.01, 0.34, 0.07]],
  ['lead bulb', 2.3, [0, -0.36, 0.0], [0.035, 0.035, 0.26]],
  ['mast and sails', 0.35, [0, 0.85, 0.02], [0.02, 1.5, 0.4]],
];
const BODY = massProperties(PARTS), LOW = -BODY.com[1];
export const SAIL = {
  ...BODY, length: 1, beam: 0.18, side: 0.13, deadrise: 22 * DEG, draft: 0.045 - LOW, bowRise: 0.07, bowTaper: 0.8, sternTaper: 0.35,
  area: 0.48, effort: [0, LOW + 0.64, 0.03],    // sail area m^2 and where it pushes
  finArea: 0.022, rudderArea: 0.0075, rudderAngle: 32 * DEG,
  airDrag: [0.05, 0.1, 0.03],
  balls: [-0.38, 0, 0.38].map(z => [0, LOW + 0.07, z]),
};
const FIN = [0, LOW - 0.17, 0.015], RUDDER = [0, LOW - 0.1, 0.45];

/** Lift and drag of a soft sail by angle to the wind. */
export function sailCurve(a) {
  const lift = a < 18 * DEG ? 1.45 * a / (18 * DEG) : 1.45 * Math.cos((a - 18 * DEG) / (72 * DEG) * Math.PI / 2) ** 0.8;
  return [Math.max(0, lift), 0.07 + 1.2 * Math.sin(a) ** 2];
}
/** Best boom angle for a wind this far off the bow. */
export const bestTrim = off => clamp(off - 19 * DEG, 6 * DEG, 82 * DEG);

/** Sailors change to smaller sails when it blows. */
export const rigFor = wind => Math.min(1, (4.6 / wind) ** 1.6);

export class SailBoat extends Hull {
  constructor({ autoTrim = false, help = 0, rig = 1 } = {}) { super(SAIL, makePanels(SAIL)); Object.assign(this, { autoTrim, help, rig }); this.reset([0, 0, 0]); }
  /** Launched with a gentle push, as you would from a dock: a stopped yacht cannot steer. */
  reset(p, heading = 0) { super.reset(p, heading); this.v = [Math.sin(heading * DEG), 0, -Math.cos(heading * DEG)]; this.boom = 0; this.sheet = 0.4; this.luff = 1; this.off = 0; this.from = 0; this.limit = 0; }

  /** controls.sheet: 0 = sails pulled in tight, 1 = let right out */
  drive({ go, sheet = 0.4 }, waves) {
    const B = SAIL;
    // Apparent wind in body axes: what the sail feels, from true wind plus the boat's own motion.
    const c = B.effort, m = this.moving(c), wind = m.map((x, a) => this.vb[a] - this.air[a] - x);
    const flow = Math.hypot(wind[0], wind[2]), from = this.from = Math.atan2(-wind[0], wind[2]), off = this.off = Math.abs(from); // 0 = dead ahead, + from the right
    const lee = from >= 0 ? -1 : 1;
    this.sheet += clamp(sheet - this.sheet, -DT / 0.8, DT / 0.8); // winch takes a moment
    const limit = this.limit = this.autoTrim ? Math.min(84 * DEG, bestTrim(off) + 0.8 * Math.max(0, Math.acos(clamp(this.upright, -1, 1)) - 28 * DEG)) : // ease when it leans hard
       (6 + 78 * this.sheet) * DEG;
    const want = lee * Math.min(limit, off); // the sail blows out until the sheet stops it, or flags
    this.boom += clamp(want - this.boom, -5 * DT, 5 * DT);
    const attack = off - this.boom * lee; this.luff = clamp(1 - attack / (9 * DEG), 0, 1);
    if (flow > 0.05) {
      const [cl, cd] = sailCurve(clamp(attack, 0, Math.PI / 2)), k = 0.5 * AIR * B.area * this.rig * flow * flow * (0.15 + 0.85 * Math.max(0, this.upright));
      const d = [wind[0] / flow, wind[2] / flow], l = [lee * -d[1], lee * d[0]]; // lift is square to the wind, toward the lee side
      const s = l[0] * Math.cos(this.boom) * lee + l[1] * -Math.sin(this.boom) * lee > 0 ? 1 : -1;
      this.push([k * (cd * d[0] + cl * s * l[0]), 0, k * (cd * d[1] + cl * s * l[1])], c);
    }
    // Making waves: the wall every displacement hull hits near its hull speed.
    const ahead = -this.vb[2], fn = Math.abs(ahead) / Math.sqrt(G * B.length);
    this.push([0, 0, Math.sign(ahead) * B.mass * G * 0.055 * clamp((fn - 0.22) / 0.3, 0, 2.5) ** 2 * this.wet], [0, LOW, 0]);
    this.foil(FIN, B.finArea, 0, ahead, waves, { slope: 4.2, stall: 0.36, above: 0.15, range: 0.2 });
    this.foil(RUDDER, B.rudderArea, this.steer * B.rudderAngle, ahead, waves, { slope: 3.6, stall: 0.35, above: 0.1, range: 0.15 });
    this.T[1] -= 0.25 * this.w[1]; this.T[2] -= 0.12 * this.w[2];
    // Stopped and pointing at the wind ("in irons"): steering backs the jib, which swings the bow off.
    const stuck = clamp(1.2 - Math.abs(ahead) / 0.6, 0, 1) * clamp((80 * DEG - off) / (25 * DEG), 0, 1);
    this.T[1] -= this.steer * stuck * 0.07 * flow * flow;
    if (this.help) this.push([0, 0, -this.help * clamp(go, -0.5, 1)], [0, LOW, 0.3]); // a gentle push for beginners
  }
}
