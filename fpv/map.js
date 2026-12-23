// North-up map: the course is drawn once, then the quad and the next gate go on top.
const FIELD = { x0: -32, z0: -70, size: 142 }; // metres shown, square

export class MiniMap {
  constructor(canvas, { path, buildings, gates, shapes }, { x0, z0, size, water } = FIELD) {
    this.cv = canvas; this.gates = gates;
    const w = this.w = Math.round(200 * Math.min(2, devicePixelRatio || 1)), k = this.k = w / size;
    canvas.width = canvas.height = w;
    this.base = document.createElement('canvas'); this.base.width = this.base.height = w;
    const g = this.base.getContext('2d'), x = v => (v - x0) * k, z = v => (v - z0) * k;
    g.fillStyle = 'rgba(21,24,26,.78)'; g.fillRect(0, 0, w, w);
    if (water) { g.fillStyle = 'rgba(70,140,180,.6)'; const n = 100, c = w / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (water(x0 + (i + 0.5) * size / n, z0 + (j + 0.5) * size / n) < 0) g.fillRect(i * c, j * c, c + 0.5, c + 0.5); }
    g.fillStyle = 'rgba(120,150,90,.55)';
    for (const s of shapes) if (s.look === 'canopy') { g.beginPath(); g.arc(x(s.a[0]), z(s.a[2]), s.r * k, 0, 7); g.fill(); }
    g.fillStyle = '#7d878d';
    for (const { area: [a, b, c, d] } of buildings) g.fillRect(x(a), z(c), (b - a) * k, (d - c) * k);
    for (const s of shapes) if (s.look === 'deck') g.fillRect(x(s.c[0] - s.half[0]), z(s.c[2] - s.half[2]), s.half[0] * 2 * k, s.half[2] * 2 * k);
    for (const s of shapes) if (s.look === 'container') g.fillRect(x(s.c[0] - s.half[2]), z(s.c[2] - s.half[0]), s.half[2] * 2 * k, s.half[0] * 2 * k);
    g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = w / 200; g.setLineDash([w / 50, w / 66]); g.beginPath();
    path.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](x(p[0]), z(p[2]))); g.closePath(); g.stroke();
    this.x = x; this.z = z;
  }
  gate(g, G, color, wide) {
    const [x, z, r] = [this.x(G.at[0]), this.z(G.at[2]), G.right], h = Math.max(4 * this.w / 200, G.w * 0.5 * this.k);
    g.strokeStyle = color; g.lineWidth = wide; g.beginPath(); g.moveTo(x - r[0] * h, z - r[2] * h); g.lineTo(x + r[0] * h, z + r[2] * h); g.stroke();
  }
  /** nose: where the quad points, in world axes */
  draw(p, nose, next) {
    const g = this.cv.getContext('2d'), w = this.w, u = w / 200, pad = 9 * u;
    g.clearRect(0, 0, w, w); g.drawImage(this.base, 0, 0);
    this.gates.forEach((G, i) => { if (i !== next) this.gate(g, G, '#f0693c', 2 * u); });
    const n = this.gates[next];
    this.gate(g, n, '#ffd23c', 4 * u);
    g.lineWidth = 1.5 * u; g.beginPath(); g.arc(this.x(n.at[0]), this.z(n.at[2]), 8 * u, 0, 7); g.stroke();
    // Flying off the map pins the arrow to its edge.
    const x = Math.min(w - pad, Math.max(pad, this.x(p[0]))), z = Math.min(w - pad, Math.max(pad, this.z(p[2])));
    if (Math.hypot(nose[0], nose[2]) > 0.15) this.turn = Math.atan2(nose[0], -nose[2]); // keep the last heading when pointing straight up or down
    g.save(); g.translate(x, z); g.rotate(this.turn || 0);
    g.beginPath(); g.moveTo(0, -9 * u); g.lineTo(6 * u, 7 * u); g.lineTo(0, 3.5 * u); g.lineTo(-6 * u, 7 * u); g.closePath();
    g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1.5 * u; g.fill(); g.stroke(); g.restore();
  }
}
