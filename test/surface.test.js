import test from 'node:test';
import assert from 'node:assert/strict';
import { rotate, expo } from '../src/rigid.js';
import { Car, CAR } from '../src/car/car.js';
import { PowerBoat, POWER } from '../src/boat/power.js';
import { SailBoat } from '../src/boat/sail.js';
import { Crew, bestSheet } from '../src/boat/crew.js';
import { makeWaves, surface } from '../src/boat/water.js';

const DT = 1 / 500, STILL = { waves: makeWaves(0) }, FLAT = { ground: () => [0, 0, 0, 1] };
const run = (b, c, sec, world, each) => { for (let i = 0; i < sec / DT; i++) { b.step({ go: 0, steer: 0, ...c }, world); each?.(); } return b; };
const speed = b => Math.hypot(b.v[0], b.v[2]), lean = b => -Math.asin(rotate(b.q, [1, 0, 0])[1]) * 57.3; // + = right side down

test('car sits still, then accelerates, brakes, reverses and steers the right way', () => {
  const c = run(new Car(), {}, 2, FLAT);
  assert.ok(speed(c) < 0.02 && c.grounded === 4 && c.upright > 0.99);
  run(c, { go: 1 }, 4, FLAT); assert.ok(speed(c) * 3.6 > 45 && speed(c) < CAR.topSpeed, `top ${speed(c) * 3.6}`);
  const from = c.p[2]; let t = 0; while (c.v[2] < 0 && t < 3) { run(c, { go: -1 }, DT, FLAT); t += DT; }
  assert.ok(t < 1.8 && from - c.p[2] < 13, `stopped in ${from - c.p[2]} m, ${t} s`); run(c, { go: -1 }, 1.5, FLAT); assert.ok(c.v[2] > 2, 'reverses');
  const r = run(new Car(), { go: 0.4 }, 1.5, FLAT); run(r, { go: 0.4, steer: 0.6 }, 0.6, FLAT); assert.ok(rotate(r.q, [0, 0, -1])[0] > 0.2, 'right is right');
});

test('car cannot corner harder than its tyres allow', () => {
  for (const go of [0.3, 0.6, 1]) { const c = run(new Car(), { go }, 2, FLAT); let worst = 0; for (let k = 0; k < 20; k++) { const v = [...c.v]; run(c, { go, steer: 1 }, 0.1, FLAT); 
      const air = 0.5 * 1.225 * Math.hypot(...v) ** 2 / (CAR.mass * 9.81), most = CAR.grip * (1 + air * CAR.down) + air * CAR.drag; // downforce adds grip
      const g = Math.hypot(c.v[0] - v[0], c.v[2] - v[2]) / 0.1 / 9.81; worst = Math.max(worst, g); assert.ok(g < most * 1.03, `${g} g, tyres allow ${most}`);
    }
    assert.ok(worst > 0.6 && c.upright > 0.95, `${worst} g`);
  }
});

test('in the air, throttle lifts the nose and braking drops it', () => {
  const pitch = go => { const c = new Car(); c.p[1] = 4; c.v = [0, 0, -9]; c.roll = 9; run(c, { go }, 0.4, FLAT); return rotate(c.q, [0, 0, -1])[1]; };
  assert.ok(pitch(1) > 0.15 && pitch(-1) < -0.15);
});

test('boats float at a depth where the water carries their weight', () => {
  for (const b of [new PowerBoat(), new SailBoat()]) { run(b, {}, 6, STILL); assert.ok(Math.abs(b.v[1]) < 0.01 && b.upright > 0.98 && b.wet > 0.3, `${b.v} ${b.upright}`); }
});

test('speedboat climbs onto the plane, leans into turns, and settles', () => {
  const b = run(new PowerBoat(), {}, 1, STILL), rest = b.p[1], wet = b.wet; run(b, { go: 1 }, 6, STILL);
  assert.ok(speed(b) * 3.6 > 60 && speed(b) * 3.6 < 85 && b.p[1] > rest + 0.015 && b.wet < wet / 3, `${speed(b) * 3.6} km/h`);
  run(b, { go: 0.6, steer: 0.6 }, 2, STILL); assert.ok(lean(b) > 4 && b.w[1] < 0, `leans ${lean(b)}`);
});

test('hull rides the same waves that are drawn', () => {
  const world = { waves: makeWaves(0.07) }, b = run(new PowerBoat(), {}, 2, world); let worst = 0;
  run(b, {}, 8, world, () => { worst = Math.max(worst, Math.abs(b.p[1] - (POWER.draft - 0.02) - surface(world.waves, b.p[0], b.p[2], b.t)[0])); });
  assert.ok(worst < 0.06, `${worst}`);
});

test('sailboat: fastest across the wind, gains upwind on a zigzag, stalls pointing at it', () => {
  const north = { waves: makeWaves(0), wind: { at: () => [0, 0, 4] } }, go = h => {
    const b = new SailBoat({ autoTrim: true }), a = h / 57.3; b.reset([0, 0, 0], h);
    for (let i = 0; i < 25 / DT; i++) { const f = rotate(b.q, [0, 0, -1]), e = a - Math.atan2(f[0], -f[2]); b.step({ go: 0, steer: 2.5 * Math.atan2(Math.sin(e), Math.cos(e)) + 0.5 * b.w[1] }, north); }
    return { v: speed(b), up: -b.v[2], lean: lean(b) };
  };
  const at = Object.fromEntries([0, 45, 90, 180].map(h => [h, go(h)]));
  assert.ok(at[0].up < 0.1, `straight upwind ${at[0].up}`); assert.ok(at[45].up > 0.6, `zigzag gains ${at[45].up}`);
  assert.ok(at[90].v > at[45].v && at[90].v > at[180].v); assert.ok(at[90].lean > 5, 'wind from the left leans it right');
});

test('a knocked-down sailboat comes back up by itself', () => {
  const b = new SailBoat(); b.q = [0, 0, Math.sin(0.7), Math.cos(0.7)]; run(b, {}, 6, STILL); assert.ok(b.upright > 0.97, `${b.upright}`);
});

test('car stays steady: the tail does not swing round when you steer or lift off', () => {
  const slide = c => { const r = rotate(c.q, [1, 0, 0]), f = rotate(c.q, [0, 0, -1]), d = a => c.v[0] * a[0] + c.v[2] * a[2]; return Math.abs(Math.atan2(d(r), d(f))) * 57.3; };
  for (const o of [{ power: 1 }, { power: 0.45, steady: 0.5 }]) for (const go of [0.5, 1]) {
    const c = run(new Car(o), { go }, 2.5, FLAT); let worst = 0; const watch = () => { worst = Math.max(worst, slide(c)); };
    run(c, { go, steer: 1 }, 0.4, FLAT, watch); run(c, { steer: 0.6 }, 0.6, FLAT, watch); run(c, { go }, 0.5, FLAT, watch);
    assert.ok(worst < 20 && slide(c) < 2, `slid ${worst} degrees, still ${slide(c)}`);
  }
});

test('stick exponential is soft in the middle and still reaches full travel', () => {
  assert.deepEqual([expo(1, 0.8), expo(-1, 0.8), expo(0.02, 0.8)], [1, -1, 0]);
  assert.ok(expo(0.25, 0.8) < 0.07 && expo(0.5, 0.8) < 0.2 && Math.abs(expo(0.5, 0.8) + expo(-0.5, 0.8)) < 1e-12);
  for (let x = 0.05; x < 1; x += 0.05) assert.ok(expo(x, 0.8) > expo(x - 0.05, 0.8));
});

test('the throttle moves the sail over its whole range, without a jump', () => {
  const c = new Crew(), off = 1.2; const set = thr => c.update(0.016, { thr, off });
  c.update(0.016, { thr: 0, off: 0 }); // the first moment after a launch
  const start = set(0); assert.equal(start, bestSheet(off));
  let last = start, jump = 0; for (let t = 0; t <= 1; t += 0.02) { const s = set(t); jump = Math.max(jump, Math.abs(s - last)); last = s; }
  assert.ok(set(1) === 1 && jump < 0.08, `jump ${jump}`); for (let t = 1; t > 0; t -= 0.02) set(t); assert.ok(set(0) < 1e-9);
  const d = new Crew(); d.update(0.016, { thr: 0.5, off }); const s = d.sheet; for (let i = 0; i < 500; i++) d.update(0.016, { thr: 0.5 + 0.008 * Math.sin(i), off }); assert.equal(d.sheet, s, 'jitter is ignored');
});

test('rudder alone: the sail slowly follows a turn, and stays put when you go straight', () => {
  const north = { waves: makeWaves(0), wind: { at: () => [0, 0, 4] } }, b = new SailBoat(), c = new Crew(); b.reset([0, 0, 0], 60);
  const sail = (sec, steer) => { for (let i = 0; i < sec / DT; i++) b.step({ go: 0, steer: steer(), sheet: c.update(DT, { thr: 0.3, steer: steer(), off: b.off }) }, north); };
  const hold = h => () => { const f = rotate(b.q, [0, 0, -1]), e = h / 57.3 - Math.atan2(f[0], -f[2]); return Math.max(-1, Math.min(1, 2.5 * e + 0.5 * b.w[1])); };
  sail(8, hold(60)); const close = c.sheet; sail(0.3, hold(150)); assert.ok(c.sheet - close < 0.25, 'not all at once');
  sail(10, hold(150)); assert.ok(c.sheet > close + 0.3 && speed(b) > 0.7, `${close} to ${c.sheet}, ${speed(b)} m/s`);
  const s = c.sheet; sail(2, () => 0); assert.equal(c.sheet, s);
});
