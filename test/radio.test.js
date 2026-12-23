import test from 'node:test';
import assert from 'node:assert/strict';
import { Calibrator, SwitchLearner, applyProfile, assess } from '../src/radio.js';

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

test('learns a 3-position switch on a spare axis and ignores the sticks', () => {
  const { cal } = run();
  const base = [0, 0, -0.8, 0, -0.8, 0], L = new SwitchLearner(cal.profile, base, [false, false]);
  let t = 0;
  const hold = (v, ail = 0) => { for (let k = 0; k < 60; k++) L.sample([ail, 0, -0.8, 0, v, 0], [false, false], t += 4); };
  hold(-0.8, 0.8); assert.equal(L.result, null);
  hold(0); hold(0.8); hold(-0.8);
  assert.equal(L.result.index, 4);
  assert.deepEqual(L.result.stops, [-0.8, 0, 0.8]);
});

test('learns a button', () => {
  const { cal } = run();
  const L = new SwitchLearner(cal.profile, Array(6).fill(0), [false, false]);
  L.sample(Array(6).fill(0), [false, true], 1);
  assert.deepEqual([L.result.type, L.result.index], ['button', 1]);
});
