// Wind you can see: ribbons that drift on exactly the air the physics uses. Gold is climbing, blue is
// sinking, white is level. Works for any field: at(x, y, z, t) -> [x, y, z] metres a second.
import * as T from 'three';

const UP = [1, 0.74, 0.2], DOWN = [0.36, 0.62, 1], FLAT = [1, 1, 1];
export class Flow {
  constructor(scene, at, { count = 80, points = 18, radius = 25, tall = 0.6, width = 1, gap = 0.22, life = 7, bright = 0.6, blocked = null, low = -Infinity } = {}) {
    Object.assign(this, { at, count, K: points, radius, tall, width, gap, life, bright, blocked, low, frame: 0 });
    const n = count * points, g = this.g = new T.BufferGeometry(), ix = []; this.pos = new Float32Array(n * 6); this.col = new Float32Array(n * 8);
    for (let i = 0; i < count; i++) for (let k = 0; k + 1 < points; k++) { const a = (i * points + k) * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', new T.BufferAttribute(this.pos, 3)); g.setAttribute('color', new T.BufferAttribute(this.col, 4)); g.setIndex(ix);
    this.m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, fog: false, toneMapped: false })); this.m.frustumCulled = false; this.m.renderOrder = 5; scene.add(this.m);
    this.list = Array.from({ length: count }, (_, i) => ({ p: new Float32Array(points * 3), up: new Float32Array(points), v: [0, 0, 0], age: 99, life: 1, since: 0, first: i / count }));
  }
  spawn(r, c, lead, t) {
    for (let tries = 0; tries < 6; tries++) {
      const a = Math.random() * 6.283, d = this.radius * Math.sqrt(Math.random()), p = [c.x + lead[0] + Math.cos(a) * d, Math.max(this.low, c.y + lead[1] + (Math.random() * 2 - 1) * this.radius * this.tall), c.z + lead[2] + Math.sin(a) * d];
      if (this.blocked?.(...p)) continue; for (let k = 0; k < this.K; k++) r.p.set(p, k * 3); r.up.fill(0); break;
    }
    r.age = r.first * this.life; r.first = 0; r.life = this.life * (0.7 + 0.6 * Math.random()); r.since = 0; r.v = this.at(r.p[0], r.p[1], r.p[2], t);
  }
  /** focus: where the player is. moving: their velocity, so new ribbons start where they are heading. */
  update(cam, focus, moving, t, dt) {
    this.frame++; const K = this.K, lead = moving.map(v => v * 1.5), C = cam.position;
    this.list.forEach((r, i) => {
      r.age += dt; if (r.age > r.life || Math.hypot(r.p[0] - focus.x, r.p[1] - focus.y, r.p[2] - focus.z) > this.radius * 2.2) this.spawn(r, focus, lead, t);
      if ((i + this.frame) % 3 === 0) r.v = this.at(r.p[0], r.p[1], r.p[2], t);
      if ((r.since += dt) > this.gap) { r.since = 0; r.p.copyWithin(3, 0, (K - 1) * 3); r.up.copyWithin(1, 0, K - 1); }
      for (let a = 0; a < 3; a++) r.p[a] += r.v[a] * dt; r.up[0] = r.v[1];
      const env = Math.min(1, r.age / 1.2, (r.life - r.age) / 1.5) * this.bright;
      for (let k = 0; k < K; k++) {
        const o = k * 3, q = Math.min(K - 1, k + 1) * 3, l = Math.max(0, k - 1) * 3, x = r.p[o], y = r.p[o + 1], z = r.p[o + 2];
        const dx = r.p[l] - r.p[q], dy = r.p[l + 1] - r.p[q + 1], dz = r.p[l + 2] - r.p[q + 2], cx = C.x - x, cy = C.y - y, cz = C.z - z;
        let sx = dy * cz - dz * cy, sy = dz * cx - dx * cz, sz = dx * cy - dy * cx; const s = Math.hypot(sx, sy, sz) || 1, far = Math.hypot(cx, cy, cz), w = this.width * (0.0012 * far + 0.002) * (1 - 0.7 * k / K) / s; sx *= w; sy *= w; sz *= w;
        const j = (i * K + k) * 2; this.pos.set([x + sx, y + sy, z + sz, x - sx, y - sy, z - sz], j * 3);
        const m = Math.max(-1, Math.min(1, r.up[k] / 0.6)), c = m > 0 ? UP : DOWN, h = Math.abs(m), al = env * (1 - k / K) * (0.5 + 0.5 * h) * Math.min(1, far / 1.2);
        const R = FLAT[0] + (c[0] - FLAT[0]) * h, G = FLAT[1] + (c[1] - FLAT[1]) * h, B = FLAT[2] + (c[2] - FLAT[2]) * h; this.col.set([R, G, B, al, R, G, B, al], j * 4);
      }
    });
    this.g.attributes.position.needsUpdate = this.g.attributes.color.needsUpdate = true;
  }
}
