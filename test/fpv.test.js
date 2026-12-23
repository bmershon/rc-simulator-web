import test from 'node:test';
import assert from 'node:assert/strict';
import { Drone, DT, QUAD, RATES, rateCurve } from '../src/fpv/drone.js';
import { massProperties, rotate, nearest } from '../src/rigid.js';
import { buildCourse, START, respawn } from '../src/fpv/course.js';
import { passes, Race, nearby } from '../src/race.js';
import { Autopilot } from '../src/fpv/autopilot.js';

const REST = { thr: 0, ail: 0, ele: 0, rud: 0 };
const fly = (d, s, sec, each) => { for (let i = 0; i < sec / DT; i++) { d.step({ ...REST, ...s }); each?.(i * DT); } return d; };
const air = (o, h = 60) => { const d = new Drone(o); d.reset([0, h, 0], 0, true); return d; };

test('sits still on the ground at zero throttle', () => {
  const d = fly(new Drone(), {}, 3);
  assert.ok(Math.hypot(...d.v) < 0.01 && Math.abs(d.p[1] - 0.035) < 0.01, `${d.p} ${d.v}`);
});

test('hovers near quarter throttle and stays level', () => {
  const d = air();
  assert.ok(d.hoverStick > 0.15 && d.hoverStick < 0.35, `hover ${d.hoverStick}`);
  fly(d, { thr: d.hoverStick }, 3);
  assert.ok(Math.abs(d.v[1]) < 0.5 && rotate(d.q, [0, 1, 0])[1] > 0.999, `${d.v}`);
});

test('sticks move the quad the way a pilot expects', () => {
  for (const mode of ['acro', 'angle']) {
    const go = s => { const d = air({ mode }); return fly(d, { thr: d.hoverStick * 1.1, ...s }, 0.25); };
    assert.ok(rotate(go({ ail: 0.4 }).q, [1, 0, 0])[1] < -0.02, `${mode}: right stick drops the right side`);
    assert.ok(rotate(go({ ele: 0.4 }).q, [0, 0, -1])[1] > 0.02, `${mode}: stick back raises the nose`);
    assert.ok(rotate(go({ rud: 0.4 }).q, [0, 0, -1])[0] > 0.02, `${mode}: right rudder turns the nose right`);
  }
});

test('rate response is quick, with little overshoot, on every axis and throttle', () => {
  const axes = { ele: [0, 1, 'max'], rud: [1, -1, 'yawMax'], ail: [2, -1, 'max'] };
  for (const thr of [0.1, 0.27, 0.8]) for (const [c, [k, sign, m]] of Object.entries(axes)) for (const s of [0.4, 1]) {
    const d = air({}, 500), r = RATES.standard, want = rateCurve(s, r.center, r[m], r.expo);
    let peak = 0, t90 = null, late = [];
    fly(d, { thr, [c]: s }, 0.8, t => {
      const w = d.w[k] * sign; peak = Math.max(peak, w);
      if (t90 === null && w > 0.9 * want) t90 = t;
      if (t > 0.5) late.push(w);
    });
    const tag = `${c} ${s} at throttle ${thr}: peak ${(peak / want).toFixed(2)}, 90% in ${t90}, late ${(Math.min(...late) / want).toFixed(2)}..${(Math.max(...late) / want).toFixed(2)}`;
    if (process.env.SHOW) console.log(tag);
    assert.ok(t90 !== null && t90 < (c === 'rud' ? 0.25 : 0.14), tag);
    assert.ok(peak < want * 1.2, tag);
    assert.ok(Math.min(...late) > want * 0.88 && Math.max(...late) < want * 1.12, tag);
  }
});

test('acro holds its angle hands-off, angle mode levels itself', () => {
  for (const [mode, level] of [['acro', false], ['angle', true]]) {
    const d = air({ mode });
    fly(d, { thr: 0.3, ail: 0.5 }, 0.3); fly(d, { thr: 0.3 }, 0.3);
    const a = rotate(d.q, [0, 1, 0])[1]; fly(d, { thr: 0.3 }, 1);
    const b = rotate(d.q, [0, 1, 0])[1];
    if (level) assert.ok(b > 0.995, `level ${b}`); else { assert.ok(a < 0.97); assert.ok(Math.abs(a - b) < 0.05, `${a} ${b}`); }
  }
});

test('punch-out, top speed and free fall are in the range of a real 5-inch quad', () => {
  const up = fly(air({}, 5), { thr: 1 }, 1);
  assert.ok(up.v[1] > 20 && up.v[1] < 45, `climb after 1 s: ${up.v[1]}`);
  const d = air({}, 2000); // lean 75 degrees and hold full throttle
  d.q = [Math.sin(-75 * Math.PI / 360), 0, 0, Math.cos(75 * Math.PI / 360)];
  fly(d, { thr: 1 }, 6);
  const kmh = -d.v[2] * 3.6;
  if (process.env.SHOW) console.log(`top speed ${kmh.toFixed(0)} km/h, climb after 1 s ${up.v[1].toFixed(1)} m/s`);
  assert.ok(kmh > 100 && kmh < 180, `top speed ${kmh}`);
  const f = air({}, 3000); fly(f, {}, 10);
  assert.ok(-f.v[1] > 12 && -f.v[1] < 45, `falling at ${f.v[1]}`);
});

test('dropping straight down shakes the quad, moving forward does not', () => {
  const shake = v => { const d = air({}, 300); d.v = [...v]; let m = 0; for (let i = 0; i < 400; i++) { d.v = [...v]; d.step({ ...REST, thr: d.hoverStick }); m = Math.max(m, Math.hypot(...d.w)); } return m; };
  const wash = shake([0, -7, 0]), clean = shake([0, 0, -15]);
  if (process.env.SHOW) console.log(`shake deg/s: wash ${(wash * 57.3).toFixed(1)}, clean ${(clean * 57.3).toFixed(1)}`);
  assert.ok(wash > 0.15 && wash < 3 && wash > clean * 1.5, `${wash} vs ${clean}`);
});

test('obstacles stop the quad and report the impact', () => {
  const wall = { type: 'box', q: [0, 0, 0, 1], c: [0, 5, -5], half: [5, 5, 1] };
  const pole = { type: 'capsule', a: [0, 0, -4], b: [0, 9, -4], r: 0.1 };
  for (const s of [wall, pole]) {
    const d = air({}, 5); d.v = [0, 0, -30];
    let hit = 0; for (let i = 0; i < 500; i++) { d.step({ ...REST, thr: 0.27 }, [s]); hit = Math.max(hit, d.impact); assert.ok(nearest(s, d.p).d > 0); }
    assert.ok(hit > 20 && d.v[2] > 0, `hit ${hit}`);
  }
});

test('gates count only in the right direction and inside the frame', () => {
  const { gates } = buildCourse(), g = gates[0], at = (x, z) => [x, 1.9, 10 + z];
  assert.ok(passes(g, at(0, 0.1), at(0, -0.1)));
  assert.ok(!passes(g, at(0, -0.1), at(0, 0.1)));
  assert.ok(!passes(g, at(2, 0.1), at(2, -0.1)));
});

test('respawn points are clear of obstacles', () => {
  const { gates, shapes } = buildCourse();
  for (let i = 0; i < gates.length; i++) {
    const { p } = respawn(gates, { last: (i + gates.length - 1) % gates.length, next: i });
    assert.ok(p[1] > 0.5 && shapes.every(s => nearest(s, p).d > 0.8), `gate ${i + 1}`);
  }
});

test('the autopilot laps the course through the sticks without hitting anything', () => {
  const { gates, shapes, path } = buildCourse(), d = new Drone(), race = new Race(gates), ap = new Autopilot(path);
  d.reset(START.p, START.heading);
  // Join the line behind the first gate.
  ap.k = path.reduce((b, p, i) => Math.hypot(p[0], p[1] - 1.9, p[2] - 22) < Math.hypot(path[b][0], path[b][1] - 1.9, path[b][2] - 22) ? i : b, 0);
  let s, close, t = 0, worst = 0;
  for (let i = 0; i < 150000 && race.laps.length < 2; i++, t += DT) {
    if (i % 32 === 0) s = ap.sticks(d); // same update rate as the real radio
    const a = [...d.p]; if (i % 16 === 0) close = nearby(shapes, d.p); d.step(s, close); race.update(a, d.p, t);
    if (t > 1) { worst = Math.max(worst, d.impact); assert.ok(!d.touching, `hit something before gate ${race.next + 1} at ${d.p.map(x => x.toFixed(1))}, t=${t.toFixed(1)}`); }
  }
  if (process.env.SHOW) console.log('laps', race.laps);
  assert.equal(race.laps.length, 2, `reached gate ${race.next + 1}`);
});

test('mass and inertia come from the parts and match a real 5-inch quad', () => {
  // Two point masses: easy to check by hand.
  const two = massProperties([['', 1, [1, 0, 0], [0, 0, 0]], ['', 1, [-1, 0, 0], [0, 0, 0]]]);
  assert.deepEqual([two.mass, ...two.inertia], [2, 0, 2, 2]);
  const { mass, inertia: [pitch, yaw, roll] } = QUAD;
  if (process.env.SHOW) console.log(`mass ${mass.toFixed(3)} kg, inertia g m^2: pitch ${(pitch * 1e3).toFixed(2)} yaw ${(yaw * 1e3).toFixed(2)} roll ${(roll * 1e3).toFixed(2)}`);
  assert.ok(mass > 0.6 && mass < 0.75);
  for (const x of [pitch, roll]) assert.ok(x > 0.0012 && x < 0.003, `${x}`);
  assert.ok(roll < pitch && yaw > pitch && yaw < pitch + roll, 'rolls quickest, yaws slowest');
});

test('a tumbling quad with motors off keeps its angular momentum', () => {
  const d = air({}, 2000); d.armed = false; d.n = [0, 0, 0, 0]; d.w = [4, 3, 5];
  const H = () => rotate(d.q, d.w.map((x, a) => x * QUAD.inertia[a])), h0 = H(), w0 = [...d.w];
  fly(d, {}, 0.5);
  const drift = Math.hypot(...H().map((x, a) => x - h0[a])) / Math.hypot(...h0);
  assert.ok(drift < 0.06, `drift ${drift}`); assert.ok(Math.hypot(...d.w.map((x, a) => x - w0[a])) > 0.5, 'axis wanders as it should');
});

test('acro has no lean limit: rolls, flips and inverted flight', () => {
  for (const [stick, axis, sign] of [['ail', 2, -1], ['ele', 0, 1]]) for (const dir of [1, -1]) {
    const d = air(); let turned = 0, t = 0, inverted = false;
    while (Math.abs(turned) < 4 * Math.PI && t < 3) { d.step({ ...REST, thr: 0.25, [stick]: dir }); turned += d.w[axis] * DT; t += DT; inverted ||= rotate(d.q, [0, 1, 0])[1] < -0.95; }
    assert.ok(inverted && turned * dir * sign > 0 && t < 1.6, `${stick} ${dir}: ${turned} in ${t}`);
    if (process.env.SHOW) console.log(`two full turns on ${stick} ${dir} in ${t.toFixed(2)} s`);
  }
  const d = air({}, 200); let t = 0;
  while (rotate(d.q, [0, 1, 0])[1] > -0.99 && t < 2) { d.step({ ...REST, thr: 0.2, ail: 0.7 }); t += DT; }
  fly(d, { thr: 0.1 }, 0.3); const a = rotate(d.q, [0, 1, 0]); fly(d, { thr: 0.1 }, 1); const b = rotate(d.q, [0, 1, 0]);
  assert.ok(b[1] < -0.7 && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.99, 'stays inverted until told otherwise');
});

test('momentum carries through a flip', () => {
  const d = air({}, 100); d.v = [0, 0, -15];
  let turned = 0; while (turned < 2 * Math.PI) { d.step({ ...REST, thr: 0, ail: 1 }); turned -= d.w[2] * DT; }
  assert.ok(-d.v[2] > 12.5, `forward speed after a roll: ${-d.v[2]}`);
});

test('you can fly through the buildings', () => {
  const { shapes } = buildCourse(), clear = (name, ...pts) => {
    for (let i = 0; i + 1 < pts.length; i++) for (let k = 0; k <= 100; k++) {
      const p = pts[i].map((x, a) => x + (pts[i + 1][a] - x) * k / 100), near = Math.min(...shapes.map(s => nearest(s, p).d));
      assert.ok(near > 0.45, `${name}: ${near.toFixed(2)} m clear at ${p.map(x => x.toFixed(1))}`);
    }
  };
  clear('barn', [0, 1.9, -5], [0, 1.9, -25]); clear('barn sideways', [-7, 2, -15.5], [7, 2, -15.5]); clear('barn loft', [0, 5.2, -5], [0, 5.2, -25]);
  clear('warehouse', [17, 1.9, -46], [52, 1.9, -46]); clear('warehouse side doors', [35, 2, -35], [35, 2, -57]);
  clear('warehouse skylights', [29, 11, -46], [29, 4, -46], [41, 4, -46], [41, 11, -46]);
  clear('shell shaft, roof to ground floor and out', [66.2, 13, -8], [66.2, 1.5, -8], [72, 1.5, -8]);
  for (const y of [1.5, 4.97, 8.3]) clear(`shell floor at ${y}`, [63, y, -18], [63, y, 1]);
  clear('tower', [26, 1.5, -1], [26, 1.5, -8], [27.6, 2.5, -8], [27.6, 6.8, -8], [24.6, 6.8, -8], [24.6, 14, -8], [26, 14, -8], [26, 14, -2]);
});

// Checks against answers worked out by hand, not against the simulator's own past output.
const withQuad = (change, run) => { const old = { ...QUAD }; Object.assign(QUAD, change); try { return run(); } finally { Object.assign(QUAD, old); } };
const NO_AIR = { dragArea: [0, 0, 0], rotorDrag: 0, idle: 0, maxThrust: 1e-9 };

test('physics: without air it falls exactly as gravity says', () => withQuad(NO_AIR, () => {
  const d = air({}, 100); d.armed = false; d.n = [0, 0, 0, 0]; d.v = [7, 0, 0]; fly(d, {}, 2);
  assert.ok(Math.abs(100 - d.p[1] - 0.5 * 9.81 * 4) < 0.02, `fell ${100 - d.p[1]}`);
  assert.ok(Math.abs(d.p[0] - 14) < 0.01, 'keeps its sideways speed');
}));

test('physics: terminal speed is where drag equals weight', () => withQuad({ rotorDrag: 0, idle: 0 }, () => {
  const d = air({}, 5000); d.armed = false; fly(d, {}, 20);
  const want = Math.sqrt(2 * QUAD.mass * 9.81 / (1.225 * QUAD.dragArea[1]));
  assert.ok(Math.abs(-d.v[1] - want) < 0.2, `${-d.v[1]} vs ${want}`);
}));

test('physics: leaning 30 degrees at constant height accelerates at g tan 30', () => withQuad({ dragArea: [0, 0, 0], rotorDrag: 0, pitchSpeed: 1e9 }, () => {
  const a = -30 * Math.PI / 180, d = air({}, 100); d.q = [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
  const n = Math.sqrt(QUAD.mass * 9.81 / Math.cos(a) / (4 * QUAD.maxThrust)); d.n = [n, n, n, n];
  const sag = 1 - 0.07 * n * n, thr = ((n / sag) ** 1.25 - QUAD.idle) / (1 - QUAD.idle);
  fly(d, { thr }, 1);
  assert.ok(Math.abs(-d.v[2] - 9.81 * Math.tan(-a)) < 0.1, `forward ${-d.v[2]}`); assert.ok(Math.abs(d.v[1]) < 0.1, `up ${d.v[1]}`);
}));

test('physics: left and right mirror each other', () => {
  const go = s => { const d = air({}, 100); d.random = () => 0; return fly(d, { thr: 0.4, ele: -0.2, ail: 0.5 * s, rud: 0.3 * s }, 0.6); };
  const r = go(1), l = go(-1);
  for (const [a, b] of [[r.p[0], -l.p[0]], [r.p[1], l.p[1]], [r.p[2], l.p[2]]]) assert.ok(Math.abs(a - b) < 1e-6, `${r.p} vs ${l.p}`);
});

test('a chopped throttle drops the quad without floating', () => {
  const d = air({}, 100); let t = 0; while (d.p[1] > 90) { d.step(REST); t += DT; }
  if (process.env.SHOW) console.log(`10 m drop at zero throttle: ${t.toFixed(2)} s`);
  assert.ok(t < 1.56, `10 m took ${t}`); // 1.43 s with no air
});

test('easing off the throttle makes it sink promptly', () => {
  for (const [part, least] of [[0, 8.4], [0.5, 5.4], [0.75, 3]]) {
    const d = air({}, 300); fly(d, { thr: d.hoverStick }, 0.3); fly(d, { thr: d.hoverStick * part }, 1);
    if (process.env.SHOW) console.log(`throttle at ${part * 100}% of hover: sinking ${(-d.v[1]).toFixed(1)} m/s after 1 s`);
    assert.ok(-d.v[1] > least, `${part}: ${-d.v[1]}`);
  }
});

test('props spool up and down quickly', () => {
  const thrust = d => d.n.reduce((s, n) => s + n * n, 0), settle = thr => fly(air({}, 500), { thr }, 0.4);
  for (const [from, to] of [[0.7, 0], [0, 0.7]]) {
    const d = settle(from), a = thrust(d), b = thrust(settle(to)); let ms = 0;
    while (Math.abs(thrust(d) - b) > 0.1 * Math.abs(a - b) && ms < 500) { d.step({ ...REST, thr: to }); ms++; }
    assert.ok(ms < 60, `throttle ${from} to ${to}: ${ms} ms from stick to 90% of the thrust change`);
  }
});
