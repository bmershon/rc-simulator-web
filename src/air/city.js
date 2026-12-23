// Manhattan at full size: 1 unit is 1 metre. Uptown is -z and the street grid runs along the axes, so
// "east" here is Manhattan east. The Empire State Building stands at the origin.
// Landmarks are about where they belong and about the right height, not surveyed. Ordinary blocks are
// made up, to suit the neighbourhood. No DOM, no renderer.
import { clamp } from '../rigid.js';
import { bound } from '../race.js';

export const STREET = 80.4, street = n => -(n - 33.5) * STREET; // z of a street's centre line
// Avenue centre lines, 12th to 1st. ESB stands just west of Fifth.
export const AVENUES = [-1690, -1445, -1200, -955, -710, -465, -220, 65, 200, 330, 460, 590, 805, 1010];
const TURN = 29 * Math.PI / 180;
/** Latitude and longitude to metres. The grid is turned 29 degrees from true north. */
export function place(lat, lon) {
  const e = (lon + 73.9857) * 84390, n = (lat - 40.7484) * 111050;
  return [e * Math.cos(TURN) - n * Math.sin(TURN), -(e * Math.sin(TURN) + n * Math.cos(TURN))];
}
// Shoreline, clockwise from the upper west side. Rough, from a map.
export const SHORE = [[40.8035, -73.9720], [40.7895, -73.9345], [40.7770, -73.9425], [40.7590, -73.9585], [40.7490, -73.9678], [40.7440, -73.9705], [40.7355, -73.9740], [40.7270, -73.9715],
  [40.7110, -73.9775], [40.7095, -73.9915], [40.7055, -74.0010], [40.7010, -74.0095], [40.7005, -74.0150], [40.7060, -74.0190], [40.7262, -74.0118], [40.7423, -74.0100], [40.7577, -74.0045], [40.7716, -73.9945], [40.7815, -73.9880]].map(p => place(...p));
export function onLand(x, z) {
  let inside = false;
  for (let i = 0, j = SHORE.length - 1; i < SHORE.length; j = i++) { const [a, b] = SHORE[i], [c, d] = SHORE[j]; if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) inside = !inside; }
  return inside;
}
/** [x0, x1, z0, z1] */
export const PARKS = [
  { name: 'Central Park', area: [-695, 50, street(110), street(59.2)], trees: 2600 }, { name: 'Bryant Park', area: [-200, -70, street(42) + 12, street(40) - 12], trees: 60 },
  { name: 'Madison Square', area: [85, 188, street(26) + 10, street(23) - 12], trees: 50 }, { name: 'Union Square', area: [90, 185, street(17) + 10, street(14) - 14], trees: 45 },
  { name: 'Washington Square', area: [-120, 110, street(7), street(5)], trees: 70 }, { name: 'Battery Park', area: [-520, -330, 5080, 5330], trees: 80 },
];

// What to look for. boxes: [width, depth, from, to, dx, dz, style]. style 0 stone, 1 glass, 2 brick, 3 neon.
const B = (w, d, y0, y1, dx = 0, dz = 0, style = 0) => ({ w, d, y0, y1, dx, dz, style });
const taper = (w, d, top, n, k, style = 1) => Array.from({ length: n }, (_, i) => B(w * (1 - k * i / n), d * (1 - k * i / n), top * i / n, top * (i + 1) / n, 0, 0, style));
export const LANDMARKS = [
  { id: 'esb', name: 'Empire State Building', x: 0, z: 0, start: true, tint: 0xd8cdb8, boxes: [B(129, 57, 0, 24), B(104, 54, 24, 82), B(84, 48, 82, 104), B(76, 42, 104, 300), B(66, 37, 300, 320), B(17, 17, 320, 334), B(11, 11, 334, 368)], spire: [5.5, 368, 381, 443] },
  { id: 'bryant', name: 'Bryant Park', x: -135, z: street(41), r: 70, boxes: [B(66, 105, 0, 24, 128, 0)] },
  { id: 'times', name: 'Times Square', x: -430, z: street(45), r: 85, boxes: [B(20, 40, 0, 111, -6, 235, 3), B(34, 46, 0, 75, -72, 40, 3), B(34, 46, 0, 95, 70, -30, 3), B(32, 40, 0, 82, -72, -60, 3), B(32, 40, 0, 62, 70, 70, 3)], neon: true },
  { id: 'chrysler', name: 'Chrysler Building', x: 502, z: street(42.5), r: 90, tint: 0xcfd2d2, boxes: [B(60, 61, 0, 60), B(50, 50, 60, 120), B(33, 33, 120, 230)], crown: [33, 230, 282, 319] },
  { id: 'vanderbilt', name: 'One Vanderbilt', x: 262, z: street(42.5), r: 95, tint: 0xbfd0d8, boxes: taper(56, 58, 395, 7, 0.42), spire: [3, 395, 397, 427] },
  { id: 'grand', name: 'Grand Central', x: 372, z: street(43.2), r: 85, tint: 0xd9ccb0, boxes: [B(82, 96, 0, 34, 0, 0)] },
  { id: 'rock', name: 'Rockefeller Center', x: -125, z: street(49.5), r: 95, tint: 0xd6cbb6, boxes: [B(120, 36, 0, 75), B(100, 30, 75, 235), B(78, 28, 235, 259)] },
  { id: 'park', name: 'Central Park', x: -320, z: street(66), r: 220, boxes: [] },
  { id: 'flatiron', name: 'Flatiron Building', x: 28, z: street(22.6), r: 80, tint: 0xd8c9a8, boxes: [B(26, 18, 0, 87, 0, 20), B(19, 18, 0, 87, 3.5, 2), B(12, 16, 0, 87, 7, -15), B(5, 10, 0, 87, 10.5, -28)] },
  { id: 'garden', name: 'Madison Square Garden', x: -590, z: street(32), r: 95, tint: 0xc9b795, boxes: [], drum: [64, 46] },
  { id: 'yards', name: 'Hudson Yards', x: -1318, z: street(33), r: 120, tint: 0xb6c8d2, boxes: [...taper(58, 60, 387, 6, 0.3), ...[B(50, 52, 0, 273, 20, 150, 1), B(44, 44, 0, 305, -95, 90, 1)]] },
  { id: 'wtc', name: 'One World Trade Center', x: place(40.7130, -74.0132)[0], z: place(40.7130, -74.0132)[1], r: 130, tint: 0xb3c9d6, boxes: [B(61, 61, 0, 57, 0, 0, 1), ...taper(60, 60, 360, 6, 0.24).map(b => ({ ...b, y0: b.y0 + 57, y1: b.y1 + 57 }))], spire: [3, 417, 420, 541] },
  { id: 'bridge', name: 'Brooklyn Bridge', x: place(40.7061, -73.9969)[0], z: place(40.7061, -73.9969)[1], r: 220, boxes: [], bridge: true },
  // Skyline only: solid, but not on the list of places to visit.
  { x: 335, z: street(44.9), tint: 0xb9b6ac, boxes: [B(92, 40, 0, 246, 0, 0, 0)] }, { x: -272, z: street(42.6), tint: 0xbcd2da, boxes: taper(66, 60, 288, 5, 0.25), spire: [2.5, 288, 290, 366] },
  { x: 350, z: street(56.5), tint: 0xe6e3dc, boxes: [B(28.5, 28.5, 0, 426)] }, { x: -180, z: street(57.4), tint: 0xc9b79a, boxes: taper(26, 24, 435, 8, 0.45) }, { x: -425, z: street(57.5), tint: 0xbfd1da, boxes: [B(40, 42, 0, 100, 0, 0, 1), B(28, 32, 100, 472, 0, 0, 1)] },
  { x: 505, z: street(53.5), tint: 0xdfe3e4, boxes: [B(48, 48, 35, 279, 0, 0, 1), B(16, 16, 0, 35)] }, { x: 1085, z: street(43.5), tint: 0xa9c0bd, boxes: [B(22, 87, 0, 154, 0, 0, 1)] },
  { x: 212, z: street(23.8), tint: 0xe0dccf, boxes: [B(60, 50, 0, 40), B(26, 23, 40, 175), B(16, 14, 175, 200)], spire: [4, 200, 206, 213] }, { x: -515, z: street(33.6), tint: 0x8d979c, boxes: [B(100, 50, 0, 229, 0, 0, 1)] },
  { x: -120, z: 4350, tint: 0xa7bcc6, boxes: [B(50, 60, 0, 226, 0, 0, 1)] }, { x: 10, z: 4530, tint: 0xb2c4cc, boxes: [B(52, 52, 0, 329, 0, 0, 1)] }, { x: 180, z: 4400, tint: 0xd9d0bb, boxes: [B(60, 46, 0, 120), B(26, 26, 120, 230)], spire: [4, 230, 234, 241] }, { x: 330, z: 4830, tint: 0xd1c6b0, boxes: [B(56, 48, 0, 90), B(27, 27, 90, 255)], spire: [4, 255, 262, 290] },
];

const rand = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const STONE = [0xb8a98f, 0xa89a86, 0xc4b7a0, 0x9c8f80, 0xb4a898], BRICK = [0x8e5a45, 0x7d4f3f, 0x9b6c55, 0x6f4b40, 0xa07a62], GLASS = [0x7f98a6, 0x92a7b1, 0x6b8494, 0xa3b3ba];
/** Usual building height here. Two peaks, midtown and downtown, and low blocks between them. */
export const usual = (x, z) => 19 + 95 * Math.exp(-(((x - 60) / 520) ** 2) - ((z + 1250) / 620) ** 2) + 105 * Math.exp(-(((x + 10) / 430) ** 2) - ((z - 4650) / 420) ** 2) + 10 * Math.exp(-(((x) / 700) ** 2) - ((z - 100) / 500) ** 2);

const CELL = 80;
export class City {
  constructor() {
    this.blocks = []; this.shapes = []; this.cells = new Map(); this.tick = 0;
    const keep = [...PARKS.map(p => p.area)];
    for (const L of LANDMARKS) {
      for (const b of L.boxes) { const x = L.x + b.dx, z = L.z + b.dz; keep.push([x - b.w / 2 - 6, x + b.w / 2 + 6, z - b.d / 2 - 6, z + b.d / 2 + 6]); this.add(x, z, b.w, b.d, b.y0, b.y1, L.tint || 0xc9bca4, b.style, L); }
      if (L.drum) { const [r, h] = L.drum; keep.push([L.x - r - 8, L.x + r + 8, L.z - r - 8, L.z + r + 8]); this.solid({ type: 'capsule', a: [L.x, -40, L.z], b: [L.x, h - r, L.z], r, look: 'drum' }); this.solid({ type: 'box', q: [0, 0, 0, 1], c: [L.x, h / 2, L.z], half: [r * 0.72, h / 2, r * 0.72], look: 'drum' }); }
      const S = L.spire || L.crown; if (S) this.solid({ type: 'capsule', a: [L.x, S[1], L.z], b: [L.x, S[3], L.z], r: L.crown ? 5 : Math.min(1.6, S[0]) });
    }
    this.fill(keep); this.bridge();
    bound(this.shapes); this.shapes.forEach(s => this.index(s));
  }
  add(x, z, w, d, y0, y1, tint, style, mark = null) {
    this.blocks.push({ x, z, w, d, y0, y1, tint, style, mark }); this.solid({ type: 'box', q: [0, 0, 0, 1], c: [x, (y0 + y1) / 2, z], half: [w / 2, (y1 - y0) / 2, d / 2] });
  }
  solid(s) { this.shapes.push(s); }

  fill(keep) {
    const free = (x0, x1, z0, z1) => !keep.some(k => x0 < k[1] && x1 > k[0] && z0 < k[3] && z1 > k[2]);
    for (let n = -36; n < 111; n++) for (let a = 0; a <= AVENUES.length; a++) {
      const z0 = street(n + 1) + 9, z1 = street(n) - 9, x0 = (AVENUES[a - 1] ?? -2150) + 14, x1 = (AVENUES[a] ?? 1700) - 14, r = rand(n * 131 + a * 7919 + 5), low = n < 14;
      for (let x = x0; x < x1 - 12;) {
        let w = Math.min((low ? 30 : 20) + r() * (low ? 55 : 42), x1 - x); if (x1 - x - w < 14) w = x1 - x;
        const deep = low || r() < 0.4 ? [[z0, z1]] : [[z0, (z0 + z1) / 2 - 1], [(z0 + z1) / 2 + 1, z1]];
        for (const [a0, a1] of deep) {
          const cx = x + w / 2, cz = (a0 + a1) / 2, d = a1 - a0; if (![[x, a0], [x + w, a0], [x, a1], [x + w, a1]].every(p => onLand(...p)) || !free(x, x + w, a0, a1)) { r(); r(); r(); continue; }
          let h = usual(cx, cz) * (0.45 + 0.9 * r() + 1.5 * r() ** 5); const own = Math.hypot(cx, cz); if (own < 260) h = Math.min(h, 45 + own * 0.22); // the Empire State stands clear of its neighbours
          h = Math.min(h, 245); const tall = h > 70, style = tall ? (r() < 0.55 ? 1 : 0) : r() < 0.6 ? 2 : 0, pick = [STONE, GLASS, BRICK][style], tint = pick[Math.floor(r() * pick.length)], W = w - 1.5 - r() * 2, D = d - 1;
          if (tall) { const k = 0.28 + 0.3 * r(), s = 0.62 + 0.22 * r(); this.add(cx, cz, W, D, 0, h * k, tint, style); this.add(cx, cz, W * s, D * s, h * k, h, tint, style); if (h > 120 && style !== 1) this.add(cx, cz, W * s * 0.6, D * s * 0.6, h, h * 1.1, tint, style); }
          else this.add(cx, cz, W, D, 0, h, tint, style);
        }
        x += w + 0.5;
      }
    }
  }
  bridge() { // two stone towers and a deck across the East River
    const [x, z] = place(40.7061, -73.9969), [u, v] = place(40.7085, -73.9995), h = Math.atan2(x - u, z - v), q = [0, Math.sin(h / 2), 0, Math.cos(h / 2)], f = [Math.sin(h), Math.cos(h)];
    this.span = { x, z, h, f, half: 243, end: 520 };
    this.solid({ type: 'box', q, c: [x, 41, z], half: [13, 1.5, 520], look: 'deck' });
    for (const s of [-1, 1]) for (const k of [-1, 0, 1]) this.solid({ type: 'box', q, c: [x + f[0] * 243 * s + f[1] * 10 * k, 42, z + f[1] * 243 * s - f[0] * 10 * k], half: [2.6, 42, 5], look: 'pier' });
  }

  index(s) {
    const r = s.type === 'box' && !s.q[1] ? [s.half[0], s.half[2]] : [s.reach, s.reach], [x, , z] = s.mid;
    for (let i = Math.floor((x - r[0]) / CELL); i <= Math.floor((x + r[0]) / CELL); i++) for (let j = Math.floor((z - r[1]) / CELL); j <= Math.floor((z + r[1]) / CELL); j++) { const k = i * 4096 + j; if (!this.cells.has(k)) this.cells.set(k, []); this.cells.get(k).push(s); }
  }
  /** Solid things within reach of a point. Looks only at the blocks around it. */
  near(p, r = 3) {
    const out = [], t = ++this.tick;
    for (let i = Math.floor((p[0] - r) / CELL); i <= Math.floor((p[0] + r) / CELL); i++) for (let j = Math.floor((p[2] - r) / CELL); j <= Math.floor((p[2] + r) / CELL); j++)
      for (const s of this.cells.get(i * 4096 + j) || []) if (s.seen !== t) { s.seen = t; if (s.q && !s.q[1] ? Math.abs(p[0] - s.c[0]) < s.half[0] + r && Math.abs(p[2] - s.c[2]) < s.half[2] + r && Math.abs(p[1] - s.c[1]) < s.half[1] + r : Math.hypot(p[0] - s.mid[0], p[1] - s.mid[1], p[2] - s.mid[2]) < s.reach + r) out.push(s); }
    return out;
  }
  /** Height of the highest roof over a point, or 0 for open ground. */
  roof(x, z, pad = 0) {
    let h = 0;
    for (const s of this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) || []) if (s.half && !s.q[1] && Math.abs(x - s.c[0]) < s.half[0] + pad && Math.abs(z - s.c[2]) < s.half[2] + pad) h = Math.max(h, s.c[1] + s.half[1]);
    return h;
  }
  get floor() { return { type: 'box', q: [0, 0, 0, 1], c: [0, -50, 0], half: [30000, 50, 30000] }; }
}
export const STOPS = LANDMARKS.filter(l => l.r);
/** Throwing spot: off the edge of the top, clear of the mast. */
export const TOP = 386;
