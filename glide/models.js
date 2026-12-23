// The planes, built from the same measurements the physics uses. Every folded or hinged part is its
// own piece of paper, foam or carbon, and moves with the controls.
import * as T from 'three';
import { canvasTexture, DEG } from '../shared/view.js';

const paper = () => { // a sheet from a notebook, with a bit of a doodle
  const t = canvasTexture(1024, 1024, (c, w) => { c.fillStyle = '#fbf8ef'; c.fillRect(0, 0, w, w); c.strokeStyle = '#a9c6e6'; c.lineWidth = 2; for (let y = 0; y < w; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } c.strokeStyle = '#e88'; c.lineWidth = 3; c.beginPath(); c.moveTo(150, 0); c.lineTo(150, w); c.stroke();
    c.strokeStyle = '#2f55a4'; c.lineWidth = 6; c.lineCap = 'round'; for (const [x, y, r] of [[640, 560, 34], [390, 650, 24]]) { c.beginPath(); for (let i = 0; i <= 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * 0.45 : r; c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q); } c.stroke(); } });
  return new T.MeshStandardMaterial({ map: t, roughness: 0.95, side: T.DoubleSide, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.1 });
};
const plain = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.75, side: T.DoubleSide, emissive: color, emissiveIntensity: 0.07, ...o });

/** Part of a wing: from share a to b of the chord, between two places along it. Front edge at L0, L1. */
function slab([x0, y0, z0, c0], [x1, y1, z1, c1], a, b, thick, uv) {
  const N = thick ? 7 : 1, v = [], ix = [], t = [], bump = (s, c) => (thick ? thick * c * 2.6 * Math.sqrt(Math.max(s, 0)) * (1 - s) : 0), row = (x, y, z, c) => { for (const top of [1, -1]) for (let i = 0; i <= N; i++) { const s = a + (b - a) * i / N, yy = y + (top > 0 ? 1 : -0.35) * bump(s, c) + 0.0005 * top; v.push(x, yy, z + s * c); t.push(0.5 + x * uv, 0.5 - (z + s * c) * uv); } };
  row(x0, y0, z0, c0); row(x1, y1, z1, c1); const n = N + 1, r = n * 2;
  for (let i = 0; i < N; i++) { ix.push(i, i + 1, r + i, i + 1, r + i + 1, r + i, n + i, r + n + i, n + i + 1, n + i + 1, r + n + i, r + n + i + 1); }
  ix.push(0, r, n, r, r + n, n, N, n + N, r + N, r + N, n + N, r + n + N); for (const o of [0, r]) for (let i = 0; i < N; i++) ix.push(o + i, o + n + i, o + i + 1, o + i + 1, o + n + i, o + n + i + 1);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(t, 2)); g.setIndex(ix); const f = g.toNonIndexed(); f.computeVertexNormals(); return f;
}
/** Hang geometry on a hinge line p -> q. Turning the result by -a lifts the back edge by a. */
function hinge(g, p, q, mat) {
  const o = new T.Group(), turn = new T.Group(), P = new T.Vector3(...p), rot = new T.Quaternion().setFromUnitVectors(new T.Vector3(1, 0, 0), new T.Vector3(...q).sub(P).normalize());
  g.translate(-P.x, -P.y, -P.z); g.applyQuaternion(rot.clone().invert()); o.position.copy(P); o.quaternion.copy(rot); o.add(turn); const m = new T.Mesh(g, mat); m.castShadow = true; turn.add(m); return { o, turn, m };
}

export function planeModel(glider) {
  const S = glider.spec, root = new T.Group(), body = new T.Group(), com = glider.com; body.position.set(-com[0], -com[1], -com[2]); root.add(body);
  const isPaper = S.look === 'paper', isPro = S.look === 'pro', skin = isPaper ? paper() : isPro ? plain(0xf7f7f4, { roughness: 0.25 }) : plain(0xf4f2ea, { roughness: 0.98 });
  const accent = plain(isPaper ? 0xff8a1f : isPro ? 0xe8251a : 0x1f7ae0), inner = plain(isPaper ? 0xff5a8a : 0xe8251a), dark = plain(0x23272a, { roughness: 0.4 }), uv = isPaper ? 2.6 : 1;
  const moving = [], halves = [], mesh = (g, m, to = body) => { const o = new T.Mesh(g, m); o.castShadow = true; to.add(o); return o; };
  for (const s of S.surfaces) {
    const g = (s.dihedral || 0) * DEG, thick = isPaper ? 0 : s.thick || 0.08;
    for (const side of s.name === 'tips' ? [-1, 1] : s.fin ? [0] : [-1, 1]) {
      const hold = new T.Group(); if (s.fin) { hold.rotation.z = Math.PI / 2; const tip = s.name === 'tips' ? 0.137 * side : 0; hold.position.set(tip, 0, 0); } body.add(hold); if (s.name === 'wing') halves.push({ hold, side });
      const d = s.fin ? 1 : side, at = t => { const c = s.chord[0] + (s.chord[1] - s.chord[0]) * t, r = s.half * t; return s.fin ? [s.le[1] + r, 0, s.le[2] + s.sweep * t, c] : [d * (s.le[0] + r * Math.cos(g)), s.le[1] + r * Math.sin(g), s.le[2] + s.sweep * t, c]; };
      const F = s.flap, cut = F ? 1 - F.frac : 1, br = s.brake, edges = [...new Set([0, 1, ...(F ? [F.from, F.to] : []), ...(br ? [br.from, br.to] : [])])].sort((a, b) => a - b);
      for (let i = 0; i + 1 < edges.length; i++) {
        const t0 = edges[i], t1 = edges[i + 1], mid = (t0 + t1) / 2, A = at(t0), B = at(t1), flap = F && mid > F.from && mid < F.to, tab = br && mid > br.from && mid < br.to;
        if (isPaper && tab) { mesh(slab(A, B, 0, 0.42, 0, uv), skin, hold); mesh(slab(A, B, 0.66, flap ? cut : 1, 0, uv), skin, hold); mesh(slab([A[0], A[1] - 0.0012, A[2], A[3]], [B[0], B[1] - 0.0012, B[2], B[3]], 0.42, 0.66, 0, uv), inner, hold); }
        else mesh(slab(A, B, 0, flap ? cut : 1, thick, uv), isPro && s.name === 'wing' && mid > 0.95 ? accent : skin, hold);
        const lift = (p, k) => [p[0], p[1] + (thick ? thick * p[3] * 0.4 * (1 - k) * 2 * Math.sqrt(k) : 0), p[2] + p[3] * k], order = (p, q) => (d > 0 ? [p, q] : [q, p]);
        if (flap) { const h = hinge(slab(A, B, cut + 0.006, 1, thick, uv), ...order(lift(A, cut), lift(B, cut)), accent); hold.add(h.o); moving.push({ ...h, F, side: d, s }); }
        if (tab) { const p = [...A], q = [...B]; p[1] += 0.0014 + (thick ? thick * A[3] * 0.85 : 0); q[1] += 0.0014 + (thick ? thick * B[3] * 0.85 : 0); const a = isPaper ? 0.42 : 0.36, b = isPaper ? 0.66 : 0.52, h = hinge(slab(p, q, a, b, 0, uv), ...order([p[0], p[1], p[2] + p[3] * a], [q[0], q[1], q[2] + q[3] * a]), isPaper ? skin : inner); hold.add(h.o); moving.push({ ...h, brake: true, side: d, s }); }
      }
      if (isPaper && s.name === 'wing') { const pts = [[0.04, 0.02], [0.45, 0.5]].flatMap(([t, k]) => { const p = at(t); return [p[0], p[1] + 0.001, p[2] + p[3] * k]; }), e = at(0.02), f = at(0.98); pts.push(e[0], e[1] + 0.001, e[2] + 0.02, f[0], f[1] + 0.001, f[2] + f[3] * 0.3); const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(pts, 3)); hold.add(new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0xb9b19c }))); }
    }
  }
  if (S.look === 'paper' && S.parts.some(p => p[0] === 'paper clip')) { const c = new T.CatmullRomCurve3([[0, -0.022, -0.13], [0, -0.022, -0.09], [0, -0.012, -0.085], [0, -0.004, -0.09], [0, -0.004, -0.125], [0, -0.01, -0.128], [0, -0.016, -0.12], [0, -0.016, -0.097]].map(p => new T.Vector3(...p))); mesh(new T.TubeGeometry(c, 40, 0.0011, 6), plain(0x3aa0ff, { metalness: 0.6, roughness: 0.3 })); }
  if (S.look === 'paper') { const w = S.surfaces[0], k = S.surfaces[1], g = new T.BufferGeometry(), top = 0, a = w.le[2], bck = a + w.chord[0], low = k.le[1]; const v = []; for (const x of [-0.0035, 0.0035]) v.push(x, top, a, x * 0.3, low, k.le[2], x, top, bck, x * 0.3, low, k.le[2], x * 0.3, low, k.le[2] + k.chord[0], x, top, bck); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(Array.from({ length: 12 }, (_, i) => [0.5 + v[i * 3 + 1] * uv, 0.5 - v[i * 3 + 2] * uv]).flat(), 2)); g.computeVertexNormals(); mesh(g, skin); }
  if (S.look === 'foam') {
    const p = [[0, -0.34], [0.018, -0.335], [0.03, -0.31], [0.036, -0.24], [0.036, -0.02], [0.026, 0.12], [0.013, 0.3], [0.01, 0.47], [0, 0.475]].map(([r, z]) => new T.Vector2(r, z)), f = new T.LatheGeometry(p, 20); f.rotateX(Math.PI / 2); mesh(f, skin);
    const nose = new T.LatheGeometry([[0, -0.345], [0.02, -0.337], [0.031, -0.31], [0.0345, -0.28]].map(q => new T.Vector2(...q)), 20); nose.rotateX(Math.PI / 2); mesh(nose, plain(0xffb21a)); const can = mesh(new T.SphereGeometry(0.03, 18, 12), plain(0x1d3a55, { roughness: 0.15 })); can.scale.set(0.75, 0.8, 2.6); can.position.set(0, 0.022, -0.17);
    for (const x of [-1, 1]) { const st = mesh(new T.BoxGeometry(0.001, 0.012, 0.3), accent); st.position.set(0.0362 * x, 0, -0.12); }
  }
  if (isPro) {
    const p = [[0, -0.54], [0.012, -0.53], [0.026, -0.47], [0.034, -0.36], [0.034, -0.12], [0.022, 0.1], [0.012, 0.25], [0.008, 1.05], [0, 1.055]].map(([r, z]) => new T.Vector2(r, z)), f = new T.LatheGeometry(p, 20); f.rotateX(Math.PI / 2); mesh(f, dark); const n = new T.LatheGeometry([[0, -0.545], [0.0135, -0.532], [0.0275, -0.47], [0.0325, -0.4]].map(q => new T.Vector2(...q)), 20); n.rotateX(Math.PI / 2); mesh(n, accent); const py = mesh(new T.BoxGeometry(0.03, 0.045, 0.2), dark); py.position.set(0, 0.03, 0.02);
  }
  // Shown a little larger than life, so you can see your folds working from behind.
  root.pose = (b, t) => {
    const u = b.set, shown = isPaper ? 1.9 : 1.7;
    for (const m of moving) {
      if (m.brake) { m.turn.rotation.x = -u.brake * (isPaper ? 1.15 : 1.35); m.m.visible = isPaper || u.brake > 0.01; continue; }
      const f = m.F, up = ((f.pitch || 0) * (u.pitch - b.trim) + (f.roll || 0) * u.roll * m.side) * f.max * DEG * shown + (f.yaw || 0) * u.yaw * f.max * DEG * shown; m.turn.rotation.x = -up - (isPaper ? 0.05 + 0.012 * Math.sin(t * 31 + m.side * 2) * Math.min(1, b.speed / 5) : 0);
    }
    const flex = (b.load - 0.4) * (isPaper ? 0.05 : isPro ? 0.045 : 0.02); for (const h of halves) h.hold.rotation.z = h.side * Math.max(-0.2, Math.min(0.3, flex));
  };
  return root;
}
