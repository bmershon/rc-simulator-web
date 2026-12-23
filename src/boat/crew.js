// The crew on the sail. The throttle sets the sail; turning the rudder slowly brings it round to suit
// the new direction. Both move the same sail, so the throttle picks up from wherever it is now.
import { clamp } from '../rigid.js';
import { bestTrim } from './sail.js';

const DEG = Math.PI / 180;
/** Sail setting (0 in tight, 1 right out) that suits a wind this far off the bow. */
export const bestSheet = off => clamp((bestTrim(off) / DEG - 6) / 78, 0, 1);

export class Crew {
  constructor() { this.reset(); }
  reset() { this.sheet = null; this.stick = null; }
  /** thr: throttle 0..1, or null without a radio. ease: -1..1 from the keyboard. off: angle of the wind off the bow. */
  update(dt, { thr = null, ease = 0, steer = 0, off = 0 }) {
    const best = bestSheet(off);
    if (this.sheet === null && !off) return best; // just launched: the wind has not been felt yet
    this.sheet ??= best; // starts out set well, wherever the throttle happens to be
    if (thr !== null) {
      const edge = this.stick === 0 || this.stick === 1 ? 0.06 : 0.04, t = thr < edge ? 0 : thr > 1 - edge ? 1 : thr;
      this.stick ??= t;
      const d = t - this.stick;
      if (Math.abs(d) > 0.02) { // ignore jitter. Shares out what is left, so full stick is always full sail
        this.sheet += d > 0 ? d * (1 - this.sheet) / (1 - this.stick) : d * this.sheet / this.stick;
        this.stick = t;
      }
    }
    this.sheet += (best - this.sheet) * (1 - Math.exp(-dt * 0.8 * Math.min(1, 2 * Math.abs(steer))));
    return this.sheet = clamp(this.sheet + ease * dt * 0.6, 0, 1);
  }
}
