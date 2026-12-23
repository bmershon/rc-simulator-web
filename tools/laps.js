// Drives whole laps without a screen. Used by the tests in test/laps-*.test.js.
import assert from 'node:assert/strict';
import { Race, nearby } from '../src/race.js';
import { Helper } from '../src/helper.js';
import { Car } from '../src/car/car.js';
import { buildTrack } from '../src/car/track.js';
import { PowerBoat } from '../src/boat/power.js';
import { SailBoat, rigFor } from '../src/boat/sail.js';
import { makeWaves, Wind, WEATHER } from '../src/boat/water.js';
import { buildLake } from '../src/boat/lake.js';

const DT = 1 / 500, speed = b => Math.hypot(b.v[0], b.v[2]);
export const WINDS = Object.keys(WEATHER);
export function laps(kind, { kid, weather, laps: want = 1, limit }) {
  const car = kind === 'car', course = car ? buildTrack() : buildLake(kind), w = WEATHER[weather];
  const world = car ? { ground: course.ground } : { waves: makeWaves(w.waves), wind: new Wind(w), bed: course.bed };
  const b = car ? new Car({ power: kid ? 0.18 : 1, steady: kid ? 1 : 0 }) : kind === 'power' ? new PowerBoat({ power: kid ? 0.5 : 1 }) : new SailBoat({ autoTrim: true, help: kid ? 3 : 0, rig: rigFor(w.wind) });
  const h = new Helper(course, car ? { ahead: 1.2, react: 0.28, gain: 2.2, calm: 0.1 } : kind === 'power' ? { ahead: 3, react: 0.45 } : { ahead: 1.5, react: 0.5, gain: 2, calm: 0.6 });
  b.reset(course.start.p, course.start.heading); const race = new Race(course.gates); let t = 0, c, near;
  for (let i = 0; t < limit && race.laps.length < want; i++, t += DT) {
    if (i % 16 === 0) {
      near = nearby(course.shapes, b.p, 1.5);
      if (kid) c = { go: 1, steer: h.follow(b).steer }; // a child who only holds "go"
      else if (kind === 'sail') c = { go: 0, steer: h.sail(b, course.gates[race.next], 0) };
      else { const f = h.follow(b); c = { steer: f.steer, go: car ? Math.max(-0.6, Math.min(1, (8.5 / (1 + 1.1 * f.bend) - speed(b)) * 0.5)) : Math.max(0.45, 0.9 - 0.45 * f.bend) }; }
    }
    const a = [...b.p]; b.step(c, { ...world, shapes: near }); race.update(a, b.p, t);
    assert.ok(b.upright > 0, `${kind} flipped near gate ${race.next + 1} at ${t.toFixed(1)} s`);
  }
  if (process.env.SHOW) console.log(kind, kid ? 'kid' : 'real', weather || '', race.laps);
  assert.equal(race.laps.length, want, `${kind} only reached gate ${race.next + 1}`);
}
