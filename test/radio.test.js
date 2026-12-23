import test from 'node:test';
import assert from 'node:assert/strict';
import { Calibrator, RoleLearner, ROLES, readRoles, applyProfile, assess } from '../src/radio.js';

// Simulated radio: odd axis order, reversed axes, 80% travel, offset centre, noise.
const WIRE = { thr: [2, -0.8, 0], ail: [0, 0.8, 0.02], ele: [3, -0.8, -0.01], rud: [1, 0.8, 0] };
function rig(mix = false) {
  const cal = new Calibrator(6);
  let t = 0;
  const raw = s => {
    const a = Array(6).fill(0);
    for (const [c, [i, g, o]] of Object.entries(WIRE)) a[i] = s[c] * g + o + 0.003 * Math.sin(t * i + i);
    if (mix) a[4] = s.ail * 0.8;
    return a;
  };
  const rest = { thr: -1, ail: 0, ele: 0, rud: 0 };
  const hold = (s, ms) => { for (const end = t + ms; t < end; t += 4) cal.sample(raw({ ...rest, ...s }), t); };
  const sweep = () => { for (let k = 0; k < 500; k++, t += 4) { const p = k / 40; cal.sample(raw({ thr: Math.sin(p), ail: Math.cos(p), ele: Math.sin(p), rud: Math.cos(p) }), t); } };
  return { cal, raw, hold, sweep, rest };
}
function run(mix) {
  const r = rig(mix), { cal, hold, sweep } = r;
  hold({}, 300); assert.equal(cal.step, 'wiggle');
  sweep(); assert.equal(cal.step, 'neutral');
  hold({}, 300); cal.confirm();
  for (const c of ['thr', 'ail', 'ele', 'rud']) {
    assert.equal(cal.step, c);
    hold({ [c]: 1 }, 600); assert.equal(cal.step, 'home');
    hold({}, 100);
  }
  assert.equal(cal.step, 'sweep');
  assert.equal(cal.sweepReady, false);
  cal.confirm(); assert.equal(cal.step, 'sweep');
  sweep(); cal.confirm(); assert.equal(cal.step, 'settle');
  hold({ ail: 1 }, 2000); assert.equal(cal.step, 'settle', 'a held stick is not accepted as centre');
  hold({}, 3200); assert.equal(cal.step, 'done');
  return r;
}

test('finds axes and directions regardless of order or reversal', () => {
  const { cal, raw, rest } = run();
  for (const [c, [i, g]] of Object.entries(WIRE)) {
    assert.equal(cal.profile.controls[c].axis, i);
    assert.equal(cal.profile.controls[c].sign, Math.sign(g));
  }
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} vs ${b}`);
  const at = s => applyProfile(cal.profile, raw({ ...rest, ...s }));
  near(at({}).thr, 0); near(at({ thr: 1 }).thr, 1); near(at({ thr: 0 }).thr, 0.5);
  near(at({ ail: 1 }).ail, 1); near(at({ ail: -1 }).ail, -1); near(at({}).ail, 0);
  near(at({ ele: 1 }).ele, 1); near(at({ ele: -0.5 }).ele, -0.5); near(at({ rud: 1 }).rud, 1);
  assert.ok(assess(cal.profile).every(x => x.level === 'ok'));
});

test('flags a mix that moves two channels together', () => {
  const { cal } = run(true);
  assert.deepEqual(cal.profile.controls.ail.also, [4]);
  assert.equal(assess(cal.profile)[0].level, 'warn');
});

const PROFILE = { controls: { thr: { axis: 1 }, ail: { axis: 3 }, ele: { axis: 4 }, rud: { axis: 0 } } };
const role = id => ROLES.find(r => r.id === id);
function teach(id, profile, start, moves, buttons = false) {
  const a = Array(8).fill(0), b = Array(32).fill(false), put = ([i, v]) => { if (buttons) b[i] = v; else a[i] = v; };
  start.forEach(put);
  const l = new RoleLearner(role(id), profile, a, b);
  let t = 0;
  for (const m of moves) { put(m); for (let k = 0; k < 200; k++, t += 4) { a[1] = Math.sin(t); l.sample(a, b, t); } }
  return l;
}

test('learns low, mid and high rates by asking, and ignores the sticks', () => {
  // Starts at a false 0, as the browser reports before a switch first moves.
  const l = teach('rates', PROFILE, [], [[5, 0.67], [5, 0], [5, -0.67]]);
  assert.deepEqual(l.result, { type: 'axis', index: 5, at: { high: 0.67, mid: 0, low: -0.67 } });
  const p = { ...PROFILE, roles: { rates: l.result } }, at = v => readRoles(p, [0, 0, 0, 0, 0, v, 0, 0], []).rates;
  assert.deepEqual([at(-0.66), at(0.02), at(0.6)], ['low', 'mid', 'high']);
});

test('a two-position switch can skip the middle', () => {
  const l = teach('flaps', PROFILE, [[6, -0.67]], [[6, 0.67]]);
  assert.equal(l.spot[0], 'half'); l.skipMid();
  assert.equal(l.spot[0], 'up');
});

test('will not give one switch two jobs', () => {
  const p = { ...PROFILE, roles: { gear: { type: 'axis', index: 5, at: { up: -0.67, down: 0.67 } } } };
  const l = teach('smoke', p, [[5, -0.67]], [[5, 0.67]]);
  assert.equal(l.source, null); assert.equal(l.clash, 'gear');
});

test('learns a spring-loaded button', () => {
  const l = teach('restart', PROFILE, [], [[9, true], [9, false]], true);
  assert.deepEqual(l.result, { type: 'button', index: 9, at: { on: 1, off: 0 } });
});

test('an untouched switch reads as unknown instead of a guess', () => {
  const p = { ...PROFILE, roles: { gear: { type: 'axis', index: 5, at: { up: -0.67, down: 0.67 } } } };
  assert.equal(readRoles(p, Array(8).fill(0), []).gear, null);
});
