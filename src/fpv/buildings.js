// Buildings made of solid boxes with real openings, so what you see is what you can hit.
const FLAT = [0, 0, 0, 1];
const box = (x0, x1, y0, y1, z0, z1, look, q = FLAT) => ({ type: 'box', look, q,
  c: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2] });

/** Rectangle a0..a1 by b0..b1 with rectangular holes, cut into solid pieces. */
export function cut(a0, a1, b0, b1, holes) {
  const edges = [...new Set([a0, a1, ...holes.flatMap(h => [h[0], h[1]])])].filter(x => x >= a0 && x <= a1).sort((x, y) => x - y);
  const out = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const [l, r] = [edges[i], edges[i + 1]];
    let b = b0;
    for (const h of holes.filter(h => h[0] < r && h[1] > l).sort((x, y) => x[2] - y[2])) { if (h[2] > b) out.push([l, r, b, h[2]]); b = Math.max(b, h[3]); }
    if (b < b1) out.push([l, r, b, b1]);
  }
  return out;
}
const T = 0.125; // half a wall thickness
const wallX = (z, x0, x1, y0, y1, look, holes = []) => cut(x0, x1, y0, y1, holes).map(([a, b, c, d]) => box(a, b, c, d, z - T, z + T, look));
const wallZ = (x, z0, z1, y0, y1, look, holes = []) => cut(z0, z1, y0, y1, holes).map(([a, b, c, d]) => box(x - T, x + T, c, d, a, b, look));
const slab = (y, x0, x1, z0, z1, look, holes = []) => cut(x0, x1, z0, z1, holes).map(([a, b, c, d]) => box(a, b, y - 2 * T, y, c, d, look));
const hole = (mid, w, y0, y1) => [mid - w / 2, mid + w / 2, y0, y1];

function barn() {
  const door = hole(0, 3.4, 0, 3.5), s = [
    ...wallX(-10, -4.5, 4.5, 0, 4, 'wood', [door]), ...wallX(-21, -4.5, 4.5, 0, 4, 'wood', [door]),
    ...wallZ(-4.5, -21, -10, 0, 4, 'wood', [hole(-15.5, 2.6, 0.9, 3.2)]), ...wallZ(4.5, -21, -10, 0, 4, 'wood', [hole(-15.5, 2.6, 0.9, 3.2)]),
  ];
  // Pitched roof. The gable ends are open, so you can also fly through the loft.
  const a = 28 * Math.PI / 180, len = 5.6;
  for (const side of [-1, 1]) {
    const r = box(-len / 2, len / 2, -0.08, 0.08, -6.1, 6.1, 'roof', [0, 0, Math.sin(-side * a / 2), Math.cos(a / 2)]);
    r.c = [side * len / 2 * Math.cos(a), 4 + (4.95 - len / 2) * Math.sin(a) + 0.05, -15.5];
    s.push(r);
  }
  return { name: 'Barn', area: [-4.5, 4.5, -21, -10], shapes: s };
}

function warehouse() {
  const [x0, x1, z0, z1, h] = [22, 48, -53, -39, 7], door = hole(-46, 3.4, 0, 3.5);
  const side = [hole(27, 3.4, 2.8, 5.2), hole(35, 4, 0, 4), hole(43, 3.4, 2.8, 5.2)];
  const s = [
    ...wallZ(x0, z0, z1, 0, h, 'metal', [door, hole(-46, 3.4, 4.4, 6.4)]), ...wallZ(x1, z0, z1, 0, h, 'metal', [door, hole(-46, 3.4, 4.4, 6.4)]),
    ...wallX(z0, x0, x1, 0, h, 'metal', side), ...wallX(z1, x0, x1, 0, h, 'metal', side),
    ...slab(h + 2 * T, x0, x1, z0, z1, 'roof', [[26, 32, -48, -44], [38, 44, -48, -44]]),
  ];
  for (const x of [28.5, 41.5]) for (const z of [-49.5, -42.5]) s.push(box(x - 0.2, x + 0.2, 0, h, z - 0.2, z + 0.2, 'steel'));
  for (const z of [-49.5, -42.5]) s.push(box(x0, x1, 5.6, 5.95, z - 0.15, z + 0.15, 'steel'));
  for (const [x, z, y] of [[25, -51, 0], [26.4, -51, 0], [25.6, -51, 1.2], [45, -41, 0], [45, -41, 1.2], [38.5, -51.2, 0]]) s.push(box(x - 0.6, x + 0.6, y, y + 1.2, z - 0.6, z + 0.6, 'crate'));
  return { name: 'Warehouse', area: [x0, x1, z0, z1], shapes: s };
}

// Bare concrete shell. A shaft runs through every floor and the roof.
function shell() {
  const [x0, x1, z0, z1, H] = [58, 68, -14, -2, 3.4], s = [], shaft = [64.8, 67.6, -9.6, -6.4];
  const ends = [], sides = [];
  for (let f = 0; f < 3; f++) {
    const y = f * H;
    ends.push([61.3, 64.7, y + (f ? 0.02 : 0), y + 3.12], hole(59.6, 1.7, y + 0.8, y + 2.6), hole(66.4, 1.7, y + 0.8, y + 2.6));
    sides.push(hole(-11.4, 2.4, y + 0.7, y + 2.7), hole(-8, 2.4, y + (f ? 0.7 : 0), y + 2.7), hole(-4.6, 2.4, y + 0.7, y + 2.7));
    s.push(...slab(y + H, x0, x1, z0, z1, 'concrete', [shaft]));
    for (const z of [-10.5, -5.5]) s.push(box(60.2, 60.5, y, y + H - 2 * T, z - 0.15, z + 0.15, 'concrete'));
  }
  s.push(...wallX(z0, x0, x1, 0, 3 * H, 'concrete', ends), ...wallX(z1, x0, x1, 0, 3 * H, 'concrete', ends));
  s.push(...wallZ(x0, z0, z1, 0, 3 * H, 'concrete', sides), ...wallZ(x1, z0, z1, 0, 3 * H, 'concrete', sides));
  s.push(...wallX(-8, x0, 64.5, 0, H - 2 * T, 'brick', [hole(62.4, 3.4, 0, 2.8)])); // one room divider
  return { name: 'Concrete shell', area: [x0, x1, z0, z1], shapes: s };
}

// Hollow brick tower: in at the bottom, spiral up past two half floors, out at the top.
function tower() {
  const [x0, x1, z0, z1, h] = [23, 29, -11, -5, 17], top = m => hole(m, 3, 12.6, 15.6);
  const s = [
    ...wallX(z1, x0, x1, 0, h, 'brick', [hole(26, 2.8, 0, 3), top(26)]), ...wallX(z0, x0, x1, 0, h, 'brick', [hole(26, 2.4, 6, 8.4), top(26)]),
    ...wallZ(x0, z0, z1, 0, h, 'brick', [hole(-8, 2.4, 9.4, 11.4), top(-8)]), ...wallZ(x1, z0, z1, 0, h, 'brick', [hole(-8, 2.4, 0, 3), top(-8)]),
    ...slab(4.8, x0, 25.8, z0, z1, 'concrete'), ...slab(9.2, 26.2, x1, z0, z1, 'concrete'),
  ];
  return { name: 'Tower', area: [x0, x1, z0, z1], shapes: s };
}

export const BUILDINGS = [barn(), warehouse(), shell(), tower()];
