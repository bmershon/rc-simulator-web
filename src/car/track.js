// Dirt track: a height map with jumps and rollers built along the racing line.
import { clamp, headingQuat } from '../rigid.js';
import { makeGate, racingLine, add, bound } from '../race.js';

const GATES = [
  { at: [-8, 0, 21], h: 90 }, { at: [14, 0, 21], h: 90, name: 'Big jump' }, { at: [29, 0, 8], h: 0 }, { at: [19, 0, -7], h: 285 },
  { at: [4, 0, -11], h: 280 }, { at: [-10, 0, -24], h: 262 }, { at: [-28, 0, -11], h: 185 }, { at: [-26, 0, 9], h: 165 },
];
export const START = { p: [-15, 0, 20.4], heading: 85 };
const X0 = -46, Z0 = -42, STEP = 0.2, NX = 460, NZ = 410, HALF = 2.4; // map corner, cell size, cells, half track width
const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

export function buildTrack() {
  const gates = GATES.map((g, i) => makeGate({ w: 4.6, tall: 6, ...g }, i)), path = racingLine(gates);
  const along = [0]; for (let i = 1; i < path.length; i++) along.push(along[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2]));
  const where = (x, z) => { let k = 0, best = 1e9; path.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[2] - z) ** 2; if (d < best) { best = d; k = i; } }); return [Math.sqrt(best), along[k]]; };
  // Bumps by distance along the track.
  const jump = where(1, 21)[1], hop = where(-3, -18)[1], rollers = where(-28.5, -4)[1], bump = where(29, 14)[1];
  const table = (u, up, flat, down, h) => u < 0 || u > up + flat + down ? 0 : h * (u < up ? (u / up) ** 1.5 // steepest at the lip, so the car is thrown up and not tipped over
     : u < up + flat ? 1 : 1 - ease((u - up - flat) / down));
  const profile = s => table(s - jump, 3.2, 1.6, 4, 0.4) + table(s - hop, 2, 0.4, 2.4, 0.18)
    + (s > rollers && s < rollers + 7.2 ? 0.032 * (1 - Math.cos((s - rollers) * 2 * Math.PI / 1.8)) : 0) + table(s - bump, 1.8, 0, 1.8, 0.09);

  const H = new Float32Array(NX * NZ), D = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = X0 + i * STEP, z = Z0 + j * STEP, [d, s] = where(x, z);
    const rolling = 0.3 * Math.sin(x * 0.07 + 1) * Math.cos(z * 0.09), edge = ease((d - HALF) / 0.9) * (1 - ease((d - HALF - 1.1) / 1.6));
    H[j * NX + i] = rolling + profile(s) * (1 - ease((d - HALF) / 0.7)) + 0.2 * edge; D[j * NX + i] = d;
  }
  const sample = (A, x, z) => {
    const u = clamp((x - X0) / STEP, 0, NX - 1.001), v = clamp((z - Z0) / STEP, 0, NZ - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * NX + i;
    const p = A[k], q = A[k + 1], r = A[k + NX], s = A[k + NX + 1];
    return [(p * (1 - a) + q * a) * (1 - b) + (r * (1 - a) + s * a) * b, ((q - p) * (1 - b) + (s - r) * b) / STEP, ((r - p) * (1 - a) + (s - q) * a) / STEP];
  };
  const ground = (x, z) => { const g = sample(H, x, z); g.push(sample(D, x, z)[0] < HALF + 0.4 ? 1 : 0.72); return g; }; // grass is slippery
  for (const g of gates) g.at[1] = ground(g.at[0], g.at[2])[0] + 0.1;

  const shapes = [];
  for (const g of gates) for (const s of [-1, 1]) { const p = add(g.at, [g.right, s * (g.w / 2 + 0.2)]); shapes.push({ type: 'capsule', look: 'arch', gate: g.index, a: [p[0], p[1] - 0.3, p[2]], b: [p[0], p[1] + 2.3, p[2]], r: 0.12 }); }
  let seed = 5; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  for (let k = 0; k < path.length; k += 9) { // straw bales on the outside of the bends
    const a = path[k], b = path[(k + 8) % path.length], c = path[(k + 16) % path.length], t1 = Math.atan2(b[0] - a[0], -(b[2] - a[2])), t2 = Math.atan2(c[0] - b[0], -(c[2] - b[2]));
    const bend = Math.atan2(Math.sin(t2 - t1), Math.cos(t2 - t1)); if (Math.abs(bend) < 0.3) continue;
    const s = -Math.sign(bend) * (HALF + 1.5), x = b[0] + Math.cos(t2) * s, z = b[2] + Math.sin(t2) * s; if (where(x, z)[0] < HALF + 1.2) continue;
    shapes.push({ type: 'box', look: 'bale', q: headingQuat(t2 * 180 / Math.PI), c: [x, ground(x, z)[0] + 0.2, z], half: [0.25, 0.25, 0.55] });
  }
  for (let i = 0, made = 0; i < 2000 && made < 70; i++) {
    const x = -70 + rnd() * 140, z = -65 + rnd() * 130; if (where(x, z)[0] < 7) continue;
    const y = ground(x, z)[0], h = 5 + rnd() * 5, r = 1.5 + rnd() * 1.4; made++;
    shapes.push({ type: 'capsule', look: 'trunk', a: [x, y - 0.3, z], b: [x, y + h - r, z], r: 0.17 }, { type: 'capsule', look: 'canopy', a: [x, y + h - r, z], b: [x, y + h, z], r });
  }
  return { gates, shapes: bound(shapes), path, start: { ...START, p: [START.p[0], ground(START.p[0], START.p[2])[0], START.p[2]] }, ground,
    edge: (x, z) => sample(D, x, z)[0], half: HALF, area: [-46, 46, -42, 40] };
}
