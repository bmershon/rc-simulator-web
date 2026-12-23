import test from 'node:test';
import assert from 'node:assert/strict';
import { Glider, DT } from '../src/air/wing.js';
import { PLANES, hasRudder } from '../src/air/planes.js';
import { City, STOPS, TOP, onLand } from '../src/air/city.js';
import { CityWind, WINDS, WARM } from '../src/air/wind.js';
import { Pilot } from '../src/air/pilot.js';
import { nearest } from '../src/rigid.js';

const STILL = { air: { at: () => [0, 0, 0] } }, D = 180 / Math.PI, city = new City();
const up = (k, v) => { const g = new Glider(PLANES[k]); g.reset([0, 500, 0], 0, v); return g; };
const fly = (g, c, sec, world = STILL) => { for (let i = 0; i < sec / DT; i++) g.step({ pitch: 0, roll: 0, yaw: 0, ...c }, world); return g; };
const glide = (g, c, sec) => { const p = [...g.p]; fly(g, c, sec); return Math.hypot(g.p[0] - p[0], g.p[2] - p[2]) / (p[1] - g.p[1]); };

test('each plane glides hands-off, at about the glide of the real thing', () => {
  for (const [k, lo, hi] of [['dart', 4, 7], ['floater', 6, 9], ['foam', 8, 13], ['sailplane', 20, 30]]) {
    const g = fly(up(k), {}, 15), r = glide(g, {}, 15); assert.ok(r > lo && r < hi, `${k} ${r}:1`);
    assert.ok(Math.abs(g.bank) < 0.01 && Math.abs(g.speed / PLANES[k].cruise - 1) < 0.05, `${k} ${g.speed} m/s`);
  }
});
test('stick right turns right, stick back lifts the nose, and only planes with a rudder have one', () => {
  for (const k in PLANES) {
    const r = fly(fly(up(k), {}, 2), { roll: 0.5 }, 1.2); assert.ok(r.bank > 0.25 && r.stall < 0.5, `${k} banks ${r.bank * D}`); fly(r, {}, 1.5); assert.ok(r.heading > 0.2, `${k} turned ${r.heading * D}`);
    assert.ok(fly(up(k), { pitch: 0.3 }, 0.6).nose > fly(up(k), {}, 0.6).nose + 0.03, k);
    const y = fly(up(k), { yaw: 1 }, 1.2).heading; assert.ok(hasRudder(PLANES[k]) ? y > 0.2 : Math.abs(y) < 0.01, `${k} ${y}`);
  }
});
test('spoilers bring it down steeply, and the nose dips a little', () => {
  for (const [k, most] of [['dart', 2.5], ['floater', 3], ['foam', 4], ['sailplane', 4.5]]) {
    const g = fly(up(k), {}, 6), n = g.nose; fly(g, { brake: 1 }, 4); const dip = (n - g.nose) * D; assert.ok(dip > 5 && dip < 21, `${k} dips ${dip}`);
    const r = glide(g, { brake: 1 }, 8); assert.ok(r < most && g.speed < PLANES[k].cruise && !g.stall, `${k} ${r}:1 at ${g.speed} m/s`); fly(g, {}, 5);
    let sum = 0, far = 0; for (let i = 0; i < 200; i++) { fly(g, {}, 0.1); sum += g.nose / 200; far = Math.max(far, Math.abs(g.nose - n) * D); } // it bobs for a while, as real ones do
    assert.ok(Math.abs(sum - n) * D < 2 && far < 20 && !g.stall, `${k} levels at ${(sum - n) * D}, bobs ${far}`);
  }
});
test('rising air under one wing rolls the plane away from it', () => { const g = up('foam'); fly(g, {}, 0.5, { air: { at: x => [0, x < 0 ? 1.5 : 0, 0] } }); assert.ok(g.bank > 0.05, `${g.bank * D}`); });
test('pulling too hard stalls, and it recovers by itself', () => { for (const k in PLANES) { const g = up(k); let s = 0; for (let i = 0; i < 40; i++) { fly(g, { pitch: 1 }, 0.1); s = Math.max(s, g.stall); } assert.ok(s > 0.5, `${k} ${s}`); fly(g, {}, 12); assert.ok(g.stall < 0.1 && g.upright > 0.8, k); } });

test('the city: the Empire State is clear at the top, and buildings stay on land', () => {
  assert.equal(city.roof(0, 0), 368); assert.ok(city.blocks.length > 8000); const hand = [32, TOP - 6, 0]; assert.ok(city.near(hand, 3).every(s => nearest(s, hand).d > 20));
  for (const b of city.blocks) if (!b.mark) assert.ok(onLand(b.x, b.z)); assert.ok(STOPS.length === 12);
});
test('wind climbs the windy side near the top and sinks behind', () => {
  const w = new CityWind(city, WINDS.breeze), at = (d, y) => w.at(w.wx * d, y, w.wz * d, 0);
  assert.ok(at(-60, 310)[1] > 0.5, `front ${at(-60, 310)}`); let sink = 0; for (let d = 90; d < 160; d += 10) sink += at(d, 250)[1] / 7; assert.ok(sink < 0, `behind ${sink}`);
  const c = WARM[2], [x, z] = w.column(c, 300); assert.ok(w.at(x, 300, z, 0)[1] > 1);
  for (let i = 0; i < 4000; i++) { const v = w.at(Math.sin(i) * 900, 5 + i % 450, Math.cos(i * 1.7) * 900, i); assert.ok(v.every(Number.isFinite) && Math.hypot(...v) < 9, `${v}`); }
});
test('circling in a warm column gains height', () => {
  const w = new CityWind(city, WINDS.calm), p = new Pilot(city), g = up('sailplane'), c = WARM[2], [x, z] = w.column(c, 250); g.reset([x + 22, 250, z], 0, 9); let k;
  for (let i = 0; i < 60 / DT; i++) { if (i % 16 === 0) k = p.hold(g, { bank: -0.42, fast: 0.9 }); g.step(k, { air: w }); } assert.ok(g.p[1] > 265, `${g.p[1]}`);
});
test('the helper pilot flies every plane between the towers to its first landmarks', () => {
  const w = new CityWind(city, WINDS.calm);
  for (const k in PLANES) {
    const g = new Glider(PLANES[k]), p = new Pilot(city), seen = new Set(); let near = [], c, bumps = 0; g.reset([-11, TOP - 6, -30], -20, PLANES[k].cruise * 1.2);
    for (let i = 0; i < 260 / DT; i++) {
      if (i % 16 === 0) { near = city.near(g.p, 3 + g.span); let n, d = 1e9; for (const s of STOPS) { const e = Math.hypot(g.p[0] - s.x, g.p[2] - s.z); if (e < s.r) seen.add(s.id); else if (!seen.has(s.id) && e < d) { d = e; n = s; } } c = p.hold(g, { bank: p.guide(g, [n.x, 0, n.z], 16 * DT) }); }
      g.step(c, { air: w, shapes: near }); if (g.impact > 1) bumps++;
    }
    assert.ok(seen.size >= 1 && !bumps && g.p[1] > 20, `${k} saw ${[...seen]}, ${bumps} bumps, ${g.p[1]} m`);
  }
});
