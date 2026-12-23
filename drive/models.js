// The car and the boats. Built from the same sizes the physics uses.
import * as T from 'three';
import { Y } from '../shared/view.js';
import { CAR } from '../src/car/car.js';
import { POWER } from '../src/boat/power.js';
import { SAIL } from '../src/boat/sail.js';

const paint = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.45, ...o });
const RED = paint(0xe8251a), WHITE = paint(0xf5f2ea), DARK = paint(0x1d2022, { roughness: 0.8 }), BLUE = paint(0x1f6fb5), GOLD = paint(0xffc21a), GREY = paint(0x8b949a);
function part(g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; }
const box = (x, y, z) => new T.BoxGeometry(x, y, z), rod = (r, l) => new T.CylinderGeometry(r, r, l, 10);

/** Skin stretched over cross-sections: rows of [x, y, z], mirrored left to right. */
function skin(rows, mat) {
  const v = [], ix = [], n = rows[0].length * 2, full = rows.map(r => [...r, ...r.map(([x, y, z]) => [-x, y, z]).reverse()]);
  for (const r of full) for (const p of r) v.push(...p);
  for (let i = 0; i + 1 < full.length; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n, c = a + n, d = b + n; ix.push(a, b, c, b, d, c); }
  for (const i of [0, full.length - 1]) for (let j = 1; j + 1 < n; j++) ix.push(i * n, i * n + j, i * n + j + 1);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(ix);
  const flat = g.toNonIndexed(); flat.computeVertexNormals(); mat.side = T.DoubleSide;
  return new T.Mesh(flat, mat);
}
function hull(S, mat, deck) {
  const L = S.length / 0.88, tan = Math.tan(S.deadrise), clamp = x => Math.min(1, Math.max(0, x)), rows = [], top = [];
  for (let i = 0; i <= 16; i++) {
    const z = -S.length / 2 + S.length * i / 16, f = clamp((-z / L - 0.05) / 0.39), aft = clamp((z / L - 0.1) / 0.34);
    const y = (S.bowRise ?? 0.085) * f ** 2.2 + (S.sternTaper ? 0.05 * aft ** 2 : 0);
    const half = Math.max(0.004, S.beam / 2 * (1 - (S.bowTaper ?? 0.72) * clamp((-z / L - 0.02) / 0.42) ** 2 - (S.sternTaper || 0) * clamp((z / L - 0.05) / 0.39) ** 2) * (i ? 1 : 0.3));
    const X = c => c - S.com[1], Z = z - S.com[2], rim = S.side + 0.025 * f;
    rows.push([[0, X(y), Z], [half, X(y + half * tan), Z], [half * 1.04, X(rim), Z]]); top.push([[half * 1.02, X(rim), Z], [half * 0.5, X(rim + 0.018), Z]]);
  }
  const g = new T.Group(); for (const m of [skin(rows, mat), skin(top, deck)]) { m.castShadow = m.receiveShadow = true; g.add(m); }
  return g;
}

export function carModel() {
  const g = new T.Group(), body = new T.Group(), y = -CAR.com[1]; g.add(body); body.position.set(-CAR.com[0], y, -CAR.com[2]);
  part(body, box(0.12, 0.018, 0.4), DARK, 0, 0.032, 0);
  const cab = new T.Shape(); [[-0.2, 0.045], [-0.17, 0.075], [-0.06, 0.09], [-0.02, 0.135], [0.07, 0.14], [0.14, 0.095], [0.19, 0.09], [0.19, 0.045]].forEach(([a, b], i) => cab[i ? 'lineTo' : 'moveTo'](a, b));
  const shell = new T.ExtrudeGeometry(cab, { depth: 0.11, bevelSize: 0.006, bevelThickness: 0.008, bevelSegments: 2 }); shell.translate(0, 0, -0.055); shell.rotateY(-Math.PI / 2);
  part(body, shell, RED);
  part(body, box(0.124, 0.03, 0.075), DARK, 0, 0.118, 0.02); part(body, box(0.03, 0.004, 0.37), WHITE, 0, 0.1465, 0.02).scale.z = 0.25;
  part(body, box(0.2, 0.006, 0.07), GOLD, 0, 0.17, 0.2, -0.2); for (const x of [-0.05, 0.05]) part(body, box(0.006, 0.08, 0.03), DARK, x, 0.13, 0.19);
  part(body, box(0.15, 0.012, 0.03), DARK, 0, 0.035, -0.21);
  const tyre = new T.CylinderGeometry(CAR.radius, CAR.radius, 0.045, 18); tyre.rotateZ(Math.PI / 2); const knob = box(0.046, 0.008, 0.012), rim = new T.CylinderGeometry(0.024, 0.024, 0.047, 6); rim.rotateZ(Math.PI / 2);
  g.wheels = [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([x, z]) => {
    const turn = new T.Group(), roll = new T.Group(); turn.add(roll); part(roll, tyre, DARK); part(roll, rim, WHITE);
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; part(roll, knob, DARK, 0, Math.cos(a) * CAR.radius, Math.sin(a) * CAR.radius, a); }
    turn.position.set(x * 0.105 - CAR.com[0], 0.045 + y, z * 0.142 - CAR.com[2]); g.add(turn); return { turn, roll, front: z < 0, y: 0.075 + y };
  });
  g.pose = c => g.wheels.forEach((w, i) => { w.turn.position.y = w.y - c.drop[i]; w.roll.rotation.x = -c.turn[i]; if (w.front) w.turn.rotation.y = -c.lock; });
  return g;
}

export function powerModel() {
  const g = hull(POWER, RED, WHITE), y = -POWER.com[1], z = -POWER.com[2];
  const cowl = part(g, new T.SphereGeometry(0.1, 20, 12), BLUE, 0, y + 0.105, z + 0.02); cowl.scale.set(0.75, 0.62, 2.1);
  const glass = part(g, new T.SphereGeometry(0.06, 16, 10), DARK, 0, y + 0.135, z - 0.08); glass.scale.set(0.8, 0.6, 1.3);
  part(g, box(0.02, 0.002, 0.3), GOLD, 0, y + 0.134, z - 0.27, 0.05);
  g.rudder = part(g, box(0.008, 0.09, 0.035), GREY, 0, y - 0.01, z + 0.5); part(g, rod(0.005, 0.12), GREY, 0, y + 0.0, z + 0.45, Math.PI / 2);
  g.prop = part(g, box(0.05, 0.012, 0.004), GOLD, 0, y - 0.02, z + 0.49); for (const x of [-0.08, 0.08]) part(g, box(0.05, 0.004, 0.03), GREY, x, y + 0.03, z + 0.45);
  g.pose = b => { g.rudder.rotation.y = b.steer * 0.42; g.prop.rotation.z += b.n * 0.9; };
  return g;
}

export function sailModel(rig = 1) {
  const g = hull(SAIL, BLUE, WHITE), y = -SAIL.com[1], z = -SAIL.com[2], tall = 1.45 * (0.6 + 0.4 * rig), deck = y + SAIL.side + 0.02;
  part(g, box(0.008, 0.36, 0.07), DARK, 0, y - 0.17, z + 0.015); const bulb = part(g, new T.SphereGeometry(0.026, 14, 10), DARK, 0, y - 0.36, z + 0.015); bulb.scale.z = 5;
  g.rudder = part(g, box(0.008, 0.2, 0.05), DARK, 0, y - 0.05, z + 0.46);
  part(g, rod(0.006, tall), GREY, 0, deck + tall / 2, z - 0.06); part(g, rod(0.0015, Math.hypot(tall * 0.85, 0.38)), GREY, 0, deck + tall * 0.42, z - 0.255, -Math.atan2(0.38, tall * 0.85) * -1);
  const cloth = new T.MeshLambertMaterial({ color: 0xfffdf4, side: T.DoubleSide, emissive: 0x555048 }), accent = new T.MeshLambertMaterial({ color: 0xe8251a, side: T.DoubleSide, emissive: 0x3a0a06 });
  // A sail is a grid whose foot is `foot` long, bellied by `belly` each frame.
  const sail = (foot, height, mat, round) => {
    const NX = 8, NY = 14, geo = new T.PlaneGeometry(1, 1, NX, NY), p = geo.attributes.position, uv = [];
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5; uv.push([u, v]); }
    const m = new T.Mesh(geo, mat); m.castShadow = true;
    m.shape = (belly, flap, t) => { uv.forEach(([u, v], i) => { const w = foot * ((1 - v) + round * v * (1 - v)); p.setXYZ(i, belly * w * 4 * 0.13 * u * (1 - u) + flap * 0.05 * u * Math.sin(u * 9 - t * 22 + v * 3), v * height, u * w); }); p.needsUpdate = true; geo.computeVertexNormals(); };
    return m;
  };
  const main = new T.Group(); main.position.set(0, deck + 0.05, z - 0.055); g.add(main); part(main, rod(0.005, 0.36), GREY, 0, 0, 0.18, Math.PI / 2);
  const big = sail(0.36, tall - 0.08, cloth, 0.55); main.add(big);
  const jib = new T.Group(); jib.position.set(0, deck + 0.04, z - 0.44); jib.rotation.order = 'YXZ'; g.add(jib); const small = sail(0.3, tall * 0.8, accent, 0.05); small.rotation.x = Math.atan2(0.36, tall * 0.85); jib.add(small);
  g.pose = (b, t) => {
    g.rudder.rotation.y = b.steer * 0.55; const a = b.boom, side = Math.sign(a) || 1; // boom swings toward the lee side
    main.rotation.y = a; jib.rotation.y = a * 0.9; big.shape(side * (1 - b.luff), b.luff, t); small.shape(side * (1 - b.luff), b.luff, t + 1);
  };
  return g;
}
