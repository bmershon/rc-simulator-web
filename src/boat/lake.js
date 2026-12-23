// The lake both boats share: shore, island, bridge, dock and two sets of buoys.
import { clamp } from '../rigid.js';
import { makeGate, racingLine, add, bound } from '../race.js';

const FLAT = [0, 0, 0, 1], ISLE = [-18, 4];
const box = (x0, x1, y0, y1, z0, z1, look) => ({ type: 'box', look, q: FLAT, c: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2] });

/** Height of the ground, under water or above it. The shore is where it crosses zero. */
export function bed(x, z) {
  const a = Math.atan2(z, x), r = Math.hypot(x / 84, z / 54) * (1 + 0.05 * Math.sin(3 * a + 1) + 0.03 * Math.sin(5 * a));
  const out = (r - 1) * 54, land = out < 0 ? Math.max(-2.2, out * 0.28) : 2.6 * (1 - Math.exp(-out * 0.09));
  return Math.max(land, 1.5 - Math.hypot(x - ISLE[0], z - ISLE[1]) * 0.2);
}

const COURSES = {
  power: { start: { p: [-10, 0, -30], heading: 90 }, gates: [
    { at: [2, 0, -30], h: 90, w: 7 }, { at: [26, 0, -31], h: 92, w: 6 }, { at: [47, 0, -20], h: 145, w: 6 }, { at: [53, 0, 3], h: 185, w: 6 },
    { at: [38, 0, 23], h: 242, w: 6 }, { at: [12, 0, 29], h: 272, w: 6 }, { at: [-14, 0, 28], h: 270, w: 7, bare: true, name: 'Bridge' },
    { at: [-43, 0, 21], h: 305, w: 6 }, { at: [-54, 0, -3], h: 3, w: 6 }, { at: [-36, 0, -25], h: 68, w: 6 }] },
  // Wind blows from the top of the map, so the leg to buoy 2 is upwind and has to be tacked.
  sail: { start: { p: [28, 0, 21], heading: 300 }, gates: [
    { at: [22, 0, 11], h: 0, w: 13 }, { at: [22, 0, -20], h: 0, w: 13 }, { at: [38, 0, -21], h: 115, w: 9 }, { at: [45, 0, 4], h: 185, w: 9 }, { at: [36, 0, 24], h: 250, w: 9 }] },
};

export function buildLake(kind) {
  const { start, gates: raw } = COURSES[kind], gates = raw.map((g, i) => makeGate({ tall: 8, ...g }, i)), shapes = [];
  for (const g of gates) if (!g.bare) for (const s of [-1, 1]) {
    const p = add(g.at, [g.right, s * (g.w / 2 + 0.3)]);
    shapes.push({ type: 'capsule', look: 'buoy', gate: g.index, side: s, a: [p[0], -0.1, p[2]], b: [p[0], 0.45, p[2]], r: 0.28 });
  }
  // Footbridge from the island to the south shore.
  shapes.push(box(-15, -13, 2.3, 2.55, 8, 55, 'deck'));
  for (const z of [14, 23.6, 32.4, 42]) shapes.push(box(-14.6, -13.4, -2.5, 2.3, z - 0.5, z + 0.5, 'pier'));
  shapes.push(box(-15, -12.6, 0.18, 0.34, -47, -34, 'deck')); // launching dock
  for (const z of [-35, -39, -43]) for (const x of [-14.8, -12.8]) shapes.push({ type: 'capsule', look: 'post', a: [x, -2, z], b: [x, 0.7, z], r: 0.09 });

  let seed = 11; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  for (let i = 0, made = 0; i < 3000 && made < 120; i++) { // trees on the shore and the island
    const x = -125 + rnd() * 250, z = -95 + rnd() * 190, g = bed(x, z);
    if (g < 0.55 || (Math.abs(x + 14) < 5 && z > -60)) continue;
    const h = 5 + rnd() * 5, r = 1.6 + rnd() * 1.4; made++;
    shapes.push({ type: 'capsule', look: 'trunk', a: [x, g - 0.3, z], b: [x, g + h - r, z], r: 0.17 }, { type: 'capsule', look: 'canopy', a: [x, g + h - r, z], b: [x, g + h, z], r });
  }
  return { gates, shapes: bound(shapes), path: racingLine(gates), start, bed, area: [-92, 92, -60, 60] };
}
