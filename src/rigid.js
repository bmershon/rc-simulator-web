// Rigid-body maths shared by everything that flies or floats. SI units, radians.
// World: x right, y up, -z forward. Body: x right, y up, -z nose. Quaternions are [x, y, z, w].
export const G = 9.81;
const DEG = Math.PI / 180;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function rotate([x, y, z, w], v) { // body to world
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
export const unrotate = (q, v) => rotate([-q[0], -q[1], -q[2], q[3]], v); // world to body
/** heading: degrees clockwise from -z */
export const headingQuat = h => [0, Math.sin(-h * DEG / 2), 0, Math.cos(-h * DEG / 2)];
/** Turn an orientation by body rates w for dt seconds. */
export function spin([x, y, z, r], w, dt) {
  const h = dt / 2;
  const q = [x + h * (r * w[0] + y * w[2] - z * w[1]), y + h * (r * w[1] + z * w[0] - x * w[2]),
    z + h * (r * w[2] + x * w[1] - y * w[0]), r - h * (x * w[0] + y * w[1] + z * w[2])];
  const len = Math.hypot(...q);
  return q.map(c => c / len);
}

/** Mass, balance point and inertia of solid parts: [name, kg, centre, size]. */
export function massProperties(parts) {
  const mass = parts.reduce((s, p) => s + p[1], 0);
  const com = [0, 1, 2].map(a => parts.reduce((s, p) => s + p[1] * p[2][a], 0) / mass);
  const inertia = [0, 1, 2].map(a => {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    return parts.reduce((s, [, m, p, d]) => s + m * ((d[b] ** 2 + d[c] ** 2) / 12 + (p[b] - com[b]) ** 2 + (p[c] - com[c]) ** 2), 0);
  });
  return { mass, com, inertia };
}

/** Distance and outward direction from a shape's surface to point p. */
export function nearest(s, p) {
  if (s.type === 'capsule') {
    const ab = s.b.map((x, i) => x - s.a[i]), ap = p.map((x, i) => x - s.a[i]);
    const L = dot(ab, ab), t = L ? clamp(dot(ap, ab) / L, 0, 1) : 0;
    const d = ap.map((x, i) => x - ab[i] * t), len = Math.hypot(...d);
    return { d: len - s.r, n: len > 1e-9 ? d.map(x => x / len) : [0, 1, 0] };
  }
  // Turned box; half sizes are [across, up, along].
  const l = unrotate(s.q, p.map((x, i) => x - s.c[i])), c = l.map((x, i) => clamp(x, -s.half[i], s.half[i]));
  const d = l.map((x, i) => x - c[i]), len = Math.hypot(...d);
  if (len > 1e-9) return { d: len, n: rotate(s.q, d.map(x => x / len)) };
  const gaps = l.map((x, i) => s.half[i] - Math.abs(x)), k = gaps.indexOf(Math.min(...gaps));
  const n = [0, 0, 0]; n[k] = Math.sign(l[k]) || 1;
  return { d: -gaps[k], n: rotate(s.q, n) };
}

/** Collide a ball fixed to a body at `at` (body axes) with a shape. Returns the impact speed. */
export function bump(b, { mass, inertia }, at, R, shape, bounce, grip) {
  const r = rotate(b.q, at), hit = nearest(shape, b.p.map((x, i) => x + r[i]));
  if (hit.d >= R) return 0;
  const n = hit.n, arm = unrotate(b.q, r.map((x, i) => x - n[i] * R));
  for (let a = 0; a < 3; a++) b.p[a] += n[a] * (R - hit.d);
  const push = (dir, limit, gain) => { // impulse along dir that changes the contact speed
    const turn = rotate(b.q, cross(b.w, arm)), v = dot(b.v.map((x, i) => x + turn[i]), dir);
    if (v >= 0) return [0, 0];
    const lever = cross(arm, unrotate(b.q, dir)), give = 1 / mass + lever.reduce((s, x, i) => s + x * x / inertia[i], 0);
    const j = Math.min(-gain * v / give, limit);
    for (let a = 0; a < 3; a++) { b.v[a] += dir[a] * j / mass; b.w[a] += lever[a] * j / inertia[a]; }
    return [j, -v];
  };
  const [j, speed] = push(n, Infinity, 1 + bounce);
  if (!j) return 0;
  const turn = rotate(b.q, cross(b.w, arm)), v = b.v.map((x, i) => x + turn[i]), vn = dot(v, n);
  const slip = v.map((x, i) => x - n[i] * vn), size = Math.hypot(...slip);
  if (size > 1e-6) push(slip.map(x => -x / size), grip * j, 1);
  return speed;
}

/** Stick exponential, as on a real radio: soft around the centre, still reaching full travel.
 *  e = 0 is a straight line, 1 is a pure cube. The small dead spot hides a centre that does not quite settle. */
export function expo(x, e, dead = 0.03) {
  const v = Math.sign(x) * clamp((Math.abs(x) - dead) / (1 - dead), 0, 1);
  return (1 - e) * v + e * v ** 3;
}
