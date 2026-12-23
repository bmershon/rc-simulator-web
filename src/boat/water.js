// Wind and waves. The same numbers move the hull and the water you see, so the boat rides
// exactly what is drawn. Waves travel with the wind.
const G = 9.81, DEG = Math.PI / 180;
// [length m, share of height, degrees off the wind, phase]
const MIX = [[9, 0.34, -12, 0.3], [5.3, 0.26, 14, 2.1], [3.1, 0.18, -34, 4.4], [1.9, 0.13, 38, 1.2], [1.1, 0.09, -8, 5.5]];

/** wind: m/s, from: compass degrees it blows from (0 = from -z), waves: rough height in m */
export const WEATHER = {
  calm: { name: 'Calm', wind: 2.2, gust: 0.1, waves: 0.012 },
  breeze: { name: 'Breeze', wind: 4, gust: 0.25, waves: 0.028 },
  windy: { name: 'Windy', wind: 5.6, gust: 0.3, waves: 0.07 },
};

export function makeWaves(height, from = 0) {
  return MIX.map(([len, share, off, phase]) => {
    const k = 2 * Math.PI / len, a = (from + 180 + off) * DEG;
    return { kx: k * Math.sin(a), kz: -k * Math.cos(a), w: Math.sqrt(G * k), amp: height * share, phase };
  });
}
/** Surface height, and how fast it is rising, at a point. */
export function surface(waves, x, z, t) {
  let y = 0, vy = 0;
  for (const c of waves) { const p = c.kx * x + c.kz * z - c.w * t + c.phase; y += c.amp * Math.sin(p); vy -= c.amp * c.w * Math.cos(p); }
  return [y, vy];
}

/** Gust patches drift downwind and the direction wanders a little, as on a real lake. */
export class Wind {
  constructor({ wind, gust }, from = 0) { Object.assign(this, { speed: wind, gust, from }); }
  strength(x, z, t) { // also drawn as dark patches, see the water shader
    const a = (this.from + 180) * DEG, u = x * Math.sin(a) - z * Math.cos(a) - this.speed * t, v = x * Math.cos(a) + z * Math.sin(a);
    return 1 + this.gust * (Math.sin(u * 0.11 + 1.3 * Math.sin(v * 0.07)) * 0.6 + Math.sin(u * 0.23 - v * 0.13 + 2) * 0.4);
  }
  at(x, z, t) {
    const a = (this.from + 180 + 7 * Math.sin(t * 0.13) + 4 * Math.sin(t * 0.31 + 1)) * DEG, s = this.speed * this.strength(x, z, t);
    return [s * Math.sin(a), 0, -s * Math.cos(a)];
  }
}
export const STILL = { at: () => [0, 0, 0], strength: () => 1, speed: 0, gust: 0, from: 0 };
