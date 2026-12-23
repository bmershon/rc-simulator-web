// Reads the calibrated radio, or the keyboard when there is none.
import { applyProfile, loadProfile, readRoles, findPad } from '../src/radio.js';
import { clamp } from '../src/rigid.js';

export class Input {
  constructor() {
    this.pad = null; this.profile = null; this.roles = {}; this.keys = new Set(); this.primed = false; this.restartWas = null;
    this.stick = { thr: 0, ail: 0, ele: 0, rud: 0 };
    addEventListener('keydown', e => { if (!e.metaKey && !e.ctrlKey && !e.altKey) this.keys.add(e.code); });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }
  get ready() { return !!(this.pad && this.profile); }

  /** Returns true when the restart switch was just flipped. */
  poll(dt) {
    let p = null;
    try { p = findPad(this.pad); } catch { /* the browser blocks controllers here */ }
    if (p && (!this.pad || p.id !== this.pad.id || p.index !== this.pad.index)) {
      this.profile = loadProfile(p.id); this.primed = false;
      if (this.profile && this.profile.axes !== p.axes.length) this.profile = null;
    }
    if (!p) { this.profile = null; this.roles = {}; }
    this.pad = p;
    if (this.ready) {
      const axes = [...p.axes];
      Object.assign(this.stick, applyProfile(this.profile, axes));
      this.roles = readRoles(this.profile, axes, p.buttons.map(b => b.pressed));
      if (this.stick.thr < 0.05) this.primed = true; // ignore a throttle that was left up
      const now = this.roles.restart, hit = now === 'on' && this.restartWas === 'off';
      if (now) this.restartWas = now;
      return hit;
    }
    const k = (...c) => (c.some(x => this.keys.has(x)) ? 1 : 0), ease = 1 - Math.exp(-dt * 9);
    const want = { ail: k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA'), ele: k('ArrowDown', 'KeyS') - k('ArrowUp', 'KeyW'), rud: 0, thr: 0 };
    for (const c in want) this.stick[c] += (want[c] - this.stick[c]) * ease;
    return false;
  }

  /** Sailing: right stick sideways is the rudder, the throttle is the sail. On the keyboard, up and
   *  down move the sail, so `ease` is a speed. */
  get sail() {
    const s = this.stick;
    return this.ready ? { steer: s.ail, thr: s.thr, ease: 0 } : { steer: s.ail, thr: null, ease: -s.ele };
  }

  /** For things that drive on a surface. Either stick steers, and either stick goes: push the
   *  right one forward, or raise the throttle. Pull the right stick back to brake or reverse. */
  get surface() {
    const s = this.stick, dead = x => (Math.abs(x) < 0.04 ? 0 : x), push = dead(-s.ele);
    const thr = this.ready && this.primed ? s.thr : 0;
    return { go: clamp(push < 0 ? push : Math.max(push, thr), -1, 1), steer: clamp(dead(s.ail) + dead(s.rud), -1, 1), thr: this.ready ? s.thr : null };
  }
}
