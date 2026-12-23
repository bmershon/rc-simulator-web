// Wind over a city. One field drives the plane, the ribbons, the steam and the birds.
// It is a simplified picture of what really happens: air climbs the upper part of a building's windy
// side, spills down the lower part, speeds up around the corners and tumbles in the shelter behind.
// Sun-warmed places send up columns of rising air that lean with the wind.
import { clamp } from '../rigid.js';

const DEG = Math.PI / 180, CELL = 120;
/** Speed at 300 m up. Streets get much less. */
export const WINDS = {
  calm: { name: 'Calm', wind: 1, gust: 0.1, heat: 1 },
  breeze: { name: 'Breeze', wind: 2.6, gust: 0.18, heat: 0.9 },
  windy: { name: 'Windy', wind: 5, gust: 0.28, heat: 0.7 },
};
// Places that heat up: open paving, dark roofs, park lawns. [x, z, radius, strength m/s]
export const WARM = [[-135, -603, 48, 1.9], [-430, -925, 50, 2.1], [-590, 120, 60, 2], [135, 725, 42, 1.7], [372, -780, 46, 1.8], [-1318, 40, 65, 2.2], [-320, -2500, 80, 1.9], [-150, -3300, 90, 1.9], [135, 1450, 45, 1.7],
  [0, 2260, 55, 1.8], [330, -240, 42, 1.7], [-250, 420, 45, 1.8], [-60, 3300, 60, 1.8], [-150, 4480, 55, 2], [700, -500, 50, 1.6], [-125, -1290, 45, 1.7]].map(([x, z, r, up], i) => ({ x, z, r, up, phase: i * 1.7 }));

export class CityWind {
  constructor(city, { wind, gust, heat }, from = 250) {
    Object.assign(this, { speed: wind, gust, heat, from }); this.cells = new Map();
    const a = (from + 180) * DEG, wx = this.wx = Math.sin(a), wz = this.wz = -Math.cos(a);
    if (!wind) return;
    for (const s of city.shapes) { // buildings tall enough to matter, listed by the places they affect
      if (s.type !== 'box' || s.q[1]) continue; const h = s.c[1] + s.half[1]; if (h < 55 || s.half[1] * 2 < h * 0.35) continue;
      const along = Math.abs(wx) * s.half[0] + Math.abs(wz) * s.half[2], across = Math.abs(wz) * s.half[0] + Math.abs(wx) * s.half[2], L = 0.5 * Math.min(2 * across, h) + 10, tail = 2.2 * Math.min(2 * across, h) + 10;
      const b = { x: s.c[0], z: s.c[2], h, along, across, L, tail }, mx = b.x + wx * tail, mz = b.z + wz * tail, r = along + across + 2.5 * L + tail;
      for (let i = Math.floor((mx - r) / CELL); i <= Math.floor((mx + r) / CELL); i++) for (let j = Math.floor((mz - r) / CELL); j <= Math.floor((mz + r) / CELL); j++) { const k = i * 4096 + j; if (!this.cells.has(k)) this.cells.set(k, []); this.cells.get(k).push(b); }
    }
  }
  /** Where a warm column is at height y: it leans downwind. */
  column(c, y) { const k = 0.3 * this.speed * Math.sqrt(Math.max(0, y) / 300) * y / c.up; return [c.x + this.wx * k, c.z + this.wz * k]; }

  at(x, y, z, t) {
    const { wx, wz } = this, s0 = x * wx + z * wz, n0 = z * wx - x * wz;
    const u = s0 - this.speed * t, g = 1 + this.gust * (Math.sin(u * 0.045 + 1.3 * Math.sin(n0 * 0.03)) * 0.6 + Math.sin(u * 0.1 - n0 * 0.06 + 2) * 0.4);
    const U = this.speed * (clamp(y, 4, 500) / 300) ** 0.25 * g; let run = 1, up = 0, rough = 0, side = 0;
    for (const b of this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) || []) {
      const s = (x - b.x) * wx + (z - b.z) * wz, n = (z - b.z) * wx - (x - b.x) * wz, wide = n / (b.across * 1.15); if (Math.abs(wide) > 2.4) continue;
      const over = y > b.h ? Math.exp(-(y - b.h) / (0.6 * b.L)) : 1, lat = Math.exp(-(wide ** 4)), f = s + b.along, back = s - b.along;
      if (f > -4 * b.L && back < b.L * 2) { // the climb up the windy face, strongest at the roof line, and down below
        const k = Math.exp(-Math.abs(f) / b.L) * lat * over; up += k * clamp((y / b.h - 0.5) * 2.4, -0.3, 1); if (f < 0) { run *= 1 - 0.6 * k; side += k * Math.sign(n) * 0.4 * Math.min(1, Math.abs(wide)); }
      }
      if (back > 0 && back < 3 * b.tail) { const k = Math.min(1, back / 8) * Math.exp(-back / b.tail) * lat * (y > b.h ? Math.exp(-(y - b.h) / (0.25 * b.L)) : 1); run *= 1 - 0.65 * k; up -= 0.3 * k; rough = Math.max(rough, k); }
    }
    let vy = U * 0.75 * clamp(up, -0.6, 1.1);
    for (const c of WARM) {
      if (Math.abs(x - c.x) > 420 || Math.abs(z - c.z) > 420) continue; const [cx, cz] = this.column(c, y), r = Math.hypot(x - cx, z - cz) / c.r; if (r > 3) continue;
      const tall = clamp((y - 8) / 70, 0, 1) * clamp((620 - y) / 180, 0, 1); vy += this.heat * c.up * tall * (0.8 + 0.2 * Math.sin(t * 0.2 + c.phase)) * (Math.exp(-(r ** 2)) - 0.14 * Math.exp(-((r - 1.7) ** 2) * 3)); // sinking ring around it
    }
    const e = U * (0.05 + 0.22 * rough), T = t * 0.9, a = Math.sin(x * 0.21 + T * 1.7) + Math.sin(z * 0.17 - T * 1.3 + y * 0.11), b = Math.sin(y * 0.19 + T * 1.9 + x * 0.07) + Math.sin(z * 0.23 + T * 1.1), d = Math.sin(x * 0.13 - z * 0.19 + T * 1.5) + Math.sin(y * 0.15 - T);
    const go = U * run; return [go * wx - side * U * wz + e * a, vy + e * 0.7 * b, go * wz + side * U * wx + e * d];
  }
}
