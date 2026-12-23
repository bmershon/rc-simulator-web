// The lake and the dirt track. They draw the same ground, water and obstacles the physics uses.
import * as T from 'three';
import { View, canvasTexture, treeMesh, V, Y } from '../shared/view.js';
import { Flow } from '../shared/flow.js';
import { surface } from '../src/boat/water.js';
import { clamp } from '../src/rigid.js';

const lam = (color, o = {}) => new T.MeshLambertMaterial({ color, ...o });
const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const grain = (base, amount) => canvasTexture(256, 256, (g, w) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, w); for (let i = 0; i < 9000; i++) { const k = Math.round(255 - Math.random() * amount); g.fillStyle = `rgba(${k},${k},${k},.6)`; g.fillRect(Math.random() * w, Math.random() * w, 1 + Math.random() * 3, 1 + Math.random() * 3); } }, [base, base]);

/** Drops, dust and spray. */
class Puffs {
  constructor(scene, color, size, N = 420) {
    this.N = N; this.i = 0; this.p = new Float32Array(N * 3).fill(-99); this.v = new Float32Array(N * 3); this.life = new Float32Array(N);
    const g = new T.BufferGeometry(); g.setAttribute('position', this.attr = new T.BufferAttribute(this.p, 3));
    const dot = canvasTexture(32, 32, (c, w) => { const r = c.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, w, w); });
    this.m = new T.Points(g, new T.PointsMaterial({ color, size, map: dot, transparent: true, opacity: 0.75, depthWrite: false })); this.m.frustumCulled = false; scene.add(this.m);
  }
  add(p, v, life = 0.7) { const i = this.i = (this.i + 1) % this.N; this.p.set(p, i * 3); this.v.set(v, i * 3); this.life[i] = life; }
  step(dt, fall) { for (let i = 0; i < this.N; i++) if (this.life[i] > 0) { this.life[i] -= dt; this.v[i * 3 + 1] -= fall * dt; for (let a = 0; a < 3; a++) this.p[i * 3 + a] += this.v[i * 3 + a] * dt; if (this.life[i] <= 0) this.p[i * 3 + 1] = -99; } this.attr.needsUpdate = true; }
}

class World extends View {
  constructor(canvas, course, model, views) { super(canvas); this.shapes = course.shapes; this.course = course; this.views = views; this.model = model; this.s.add(model); this.hills(); this.props(); }

  props() {
    const glow = (color, i) => (this.lit[i] ??= []) && (this.lit[i][this.lit[i].push(lam(color, { emissive: 0xffc21a, emissiveIntensity: 0 })) - 1]);
    this.lit = []; const wood = lam(0x9a7b52), stone = lam(0x9b978d), bark = lam(0x5b4634), straw = lam(0xd9b65a), post = lam(0x4a4038), white = lam(0xf4f1ea);
    const put = (geo, mat, p) => { const m = new T.Mesh(geo, mat); m.position.set(...p); m.castShadow = m.receiveShadow = true; this.s.add(m); return m; };
    this.floats = [];
    this.course.shapes.forEach((s, i) => {
      if (s.type === 'box') { const m = put(new T.BoxGeometry(...s.half.map(x => 2 * x)), { deck: wood, pier: stone, bale: straw }[s.look], s.c); m.quaternion.set(...s.q); return; }
      const mid = s.a.map((x, k) => (x + s.b[k]) / 2), len = Math.hypot(...s.a.map((x, k) => x - s.b[k]));
      if (s.look === 'canopy') { const m = treeMesh(s, i); m.position.set(...mid); m.castShadow = true; this.s.add(m); return; }
      if (s.look === 'buoy') {
        const b = new T.Group(), c = glow(s.side < 0 ? 0xe8251a : 0x1f9d55, s.gate), bit = (g, mat, y) => { const m = new T.Mesh(g, mat); m.position.y = y; m.castShadow = true; b.add(m); };
        bit(new T.CylinderGeometry(0.1, 0.3, 0.75, 16), c, 0.42); bit(new T.CylinderGeometry(0.2, 0.245, 0.14, 16), white, 0.42); bit(new T.CylinderGeometry(0.33, 0.33, 0.14, 16), c, 0);
        b.position.set(s.a[0], 0, s.a[2]); this.s.add(b); this.floats.push(b); return;
      }
      put(new T.CylinderGeometry(s.r * (s.look === 'trunk' ? 0.7 : 1), s.r, len, 12), s.look === 'arch' ? glow(0xe2551c, s.gate) : s.look === 'trunk' ? bark : post, mid);
    });
    for (const g of this.course.gates) { // number boards, and a beam over each track gate
      const sign = canvasTexture(128, 128, (c, w) => { c.fillStyle = '#15181a'; c.fillRect(0, 0, w, w); c.fillStyle = '#fff'; c.font = 'bold 84px "Avenir Next",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(g.index + 1, w / 2, w / 2 + 5); });
      if (this.course.ground) {
        const beam = put(new T.BoxGeometry(g.w + 0.6, 0.3, 0.12), glow(0xf4f1ea, g.index), [g.at[0], g.at[1] + 2.35, g.at[2]]); beam.rotation.y = -g.h * Math.PI / 180;
        const m = new T.Mesh(new T.PlaneGeometry(0.6, 0.6), new T.MeshBasicMaterial({ map: sign })); m.position.set(g.at[0] - g.n[0] * 0.08, g.at[1] + 2.75, g.at[2] - g.n[2] * 0.08); m.rotation.y = -g.h * Math.PI / 180; this.s.add(m);
      }
    }
  }

  frame(b, { view, next, dt, fov = 80 }) {
    this.model.position.set(...b.p); this.model.quaternion.set(...b.q); this.time = (this.time || 0) + dt; this.model.pose(b, this.time);
    this.effects(b, dt);
    this.lit.forEach((ms, i) => ms?.forEach(m => { m.emissiveIntensity = i === next ? 0.45 + 0.2 * Math.sin(this.time * 5) : 0; }));
    this.lens(view === 'onboard' ? 95 : fov);
    if (view === 'onboard') {
      this.chasePos = null; const [y, z] = this.views.onboard;
      this.cam.quaternion.copy(this.model.quaternion).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -0.12));
      this.cam.position.set(0, y, z).applyQuaternion(this.model.quaternion).add(this.model.position);
    } else if (view === 'photo') this.photo(this.model, this.views.photo);
    else this.chase(this.model, this.views[view], dt, { snap: 6, floor: b.p[1] + 0.35 });
    this.render(this.model.position);
  }
}

export class TrackWorld extends World {
  constructor(canvas, course, model) {
    super(canvas, course, model, { chase: [1.7, 0.75], far: [4, 2.4], onboard: [0.16, 0.12], photo: [0.55, 0.3, -0.8] });
    const { ground, edge, half } = course, c = new T.Color(), dirt = new T.Color(0xa9764a), dark = new T.Color(0x835634), grass = new T.Color(0x71863f), light = new T.Color(0x8a9a4c);
    const land = (size, n, drop, inside) => {
      const g = new T.PlaneGeometry(size[1] - size[0], size[3] - size[2], ...n); g.rotateX(-Math.PI / 2); g.translate((size[0] + size[1]) / 2, 0, (size[2] + size[3]) / 2);
      const p = g.attributes.position, col = new Float32Array(p.count * 3), nor = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), [h, dx, dz] = ground(x, z); p.setY(i, h - drop); nor.setXYZ(i, -dx, 1, -dz);
        const e = inside ? edge(x, z) : 99, wear = Math.sin(e * 5 + Math.sin(x * 0.7) + Math.sin(z * 0.6)) * 0.5 + 0.5;
        c.copy(dirt).lerp(dark, wear * 0.45).lerp(grass, ease((e - half - 0.35) / 0.5)); if (e > half + 0.5) c.lerp(light, 0.5 + 0.5 * Math.sin(x * 0.31) * Math.sin(z * 0.27)); c.toArray(col, i * 3);
      }
      g.setAttribute('color', new T.BufferAttribute(col, 3)); nor.needsUpdate = true;
      const m = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true, map: grain(inside ? 40 : 300, 90) })); m.receiveShadow = true; this.s.add(m);
    };
    const A = course.area; land([A[0] + 0.3, A[1] - 0.3, A[2] + 0.3, A[3] - 0.3], [300, 270], 0, true); land([-600, 600, -600, 600], [150, 150], 0.25, false);
    this.dust = new Puffs(this.s, 0xc9a47c, 0.22);
  }
  effects(b, dt) {
    const v = Math.hypot(b.v[0], b.v[2]);
    if (b.grounded && v > 2) for (let k = 0; k < 2; k++) if (Math.random() < 0.15 + b.slide * 0.7) { const s = Math.random() < 0.5 ? -1 : 1, p = new T.Vector3(s * 0.1, -0.02, 0.16).applyQuaternion(this.model.quaternion).add(this.model.position); this.dust.add([p.x, p.y, p.z], [b.v[0] * 0.3 + Math.random() - 0.5, 0.5 + Math.random() * 0.7, b.v[2] * 0.3 + Math.random() - 0.5], 0.5 + Math.random() * 0.4); }
    this.dust.step(dt, 0.6);
  }
}

export class LakeWorld extends World {
  constructor(canvas, course, model, { waves, wind, sail }) {
    super(canvas, course, model, sail ? { chase: [4.6, 1.7], far: [9, 4.5], onboard: [0.55, 0.75], photo: [1.9, 0.7, -1.9] } : { chase: [2.7, 1.1], far: [6.5, 3.4], onboard: [0.3, 0.3], photo: [0.95, 0.42, -1.15] });
    this.waves = waves; this.wind = wind;
    const { bed } = course, g = new T.PlaneGeometry(700, 640, 350, 320), p = g.attributes.position, col = new Float32Array(p.count * 3), c = new T.Color(); g.rotateX(-Math.PI / 2);
    const mud = new T.Color(0x4c5a45), sand = new T.Color(0xd8c190), grass = new T.Color(0x6f8640), light = new T.Color(0x8a9a4c);
    for (let i = 0; i < p.count; i++) { // finer near the water, coarser far away
      const sx = p.getX(i) / 350, sz = p.getZ(i) / 320, x = 350 * sx * (0.3 + 0.7 * sx * sx), z = 320 * sz * (0.25 + 0.75 * sz * sz), h = bed(x, z); p.setXYZ(i, x, h, z);
      c.copy(mud).lerp(sand, ease((h + 0.5) / 0.5)).lerp(grass, ease((h - 0.25) / 0.35)); if (h > 0.6) c.lerp(light, 0.5 + 0.5 * Math.sin(x * 0.21) * Math.sin(z * 0.17)); c.toArray(col, i * 3);
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeVertexNormals();
    const land = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true, map: grain(180, 80) })); land.receiveShadow = true; this.s.add(land);
    this.water(); this.spray = new Puffs(this.s, 0xffffff, sail ? 0.12 : 0.2); this.trail = []; this.wake();
    this.flow = new Flow(this.s, (x, y, z, t) => { const w = wind.at(x, z, t); return [w[0], 0.15 * Math.sin(x * 0.3 + t), w[2]]; }, { count: sail ? 46 : 30, radius: sail ? 20 : 26, tall: 0.09, low: 0.5, width: 2.2, bright: 0.85, points: 14 });
  }

  water() {
    const N = this.waves.length, w = this.waves, toward = (this.wind.from + 180) * Math.PI / 180;
    this.wet = new T.ShaderMaterial({ transparent: true, fog: false, uniforms: {
      t: { value: 0 }, k: { value: w.map(c => new T.Vector4(c.kx, c.kz, c.w, c.phase)) }, a: { value: w.map(c => c.amp) }, sun: { value: this.sunDir },
      blow: { value: new T.Vector4(Math.sin(toward), -Math.cos(toward), this.wind.speed, this.wind.gust) } },
    vertexShader: `uniform float t; uniform vec4 k[${N}]; uniform float a[${N}]; varying vec3 p; void main(){ p = position; for (int i = 0; i < ${N}; i++) p.y += a[i] * sin(k[i].x * p.x + k[i].y * p.z - k[i].z * t + k[i].w); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `uniform float t; uniform vec4 k[${N}]; uniform float a[${N}]; uniform vec3 sun; uniform vec4 blow; varying vec3 p;
      void main(){
        vec2 s = vec2(0.); for (int i = 0; i < ${N}; i++) s += a[i] * k[i].xy * cos(k[i].x * p.x + k[i].y * p.z - k[i].z * t + k[i].w);
        float u = p.x * blow.x + p.z * blow.y - blow.z * t, v = p.x * -blow.y + p.z * blow.x;
        float gust = sin(u * .11 + 1.3 * sin(v * .07)) * .6 + sin(u * .23 - v * .13 + 2.) * .4;
        float far = length(cameraPosition - p), fine = (.035 + .012 * blow.z) * (1. + .7 * gust * step(.01, blow.w)) / (1. + far * .035);
        vec2 q = p.xz; for (int i = 0; i < 4; i++) { float f = 5. + float(i) * 3.7, an = float(i) * 1.7 + .4; vec2 d = vec2(cos(an), sin(an)); s += d * fine * cos(dot(q, d) * f + t * (2. + float(i)) + sin(dot(q, d.yx) * f * .37 + t) * 1.5); }
        vec3 n = normalize(vec3(-s.x, 1., -s.y)), e = normalize(cameraPosition - p), r = reflect(-e, n); r.y = abs(r.y);
        float fr = .03 + .97 * pow(1. - max(dot(n, e), 0.), 5.);
        vec3 sky = mix(vec3(.62,.72,.79), vec3(.15,.36,.64), pow(r.y, .55)), deep = mix(vec3(.03,.17,.2), vec3(.05,.27,.29), .5 + 2.5 * p.y);
        vec3 c = mix(deep * (1. - .25 * max(gust, 0.) * step(.01, blow.w)), sky, clamp(fr, 0., .85)); c += vec3(1.,.85,.6) * pow(max(dot(r, sun), 0.), 260.) * 2.2;
        c = mix(c, vec3(.60,.70,.77), smoothstep(90., 420., far) * .7);
        gl_FragColor = vec4(c, .93);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    const g = new T.PlaneGeometry(200, 136, 400, 272); g.rotateX(-Math.PI / 2); const m = new T.Mesh(g, this.wet); m.frustumCulled = false; this.s.add(m);
  }

  wake() {
    const N = 90, g = new T.BufferGeometry(), ix = []; for (let i = 0; i < N - 1; i++) for (const o of [0, 3]) { const a = i * 6 + o; for (const j of [0, 1]) ix.push(a + j, a + j + 1, a + j + 6, a + j + 1, a + j + 7, a + j + 6); }
    this.wp = new Float32Array(N * 18); this.wc = new Float32Array(N * 24); g.setAttribute('position', new T.BufferAttribute(this.wp, 3)); g.setAttribute('color', new T.BufferAttribute(this.wc, 4)); g.setIndex(ix);
    this.wakeMesh = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide })); this.wakeMesh.frustumCulled = false; this.s.add(this.wakeMesh); this.WN = N;
  }

  effects(b, dt) {
    const t = b.t, v = Math.hypot(b.v[0], b.v[2]), sail = !!b.sheet || b.boom !== undefined, h = (x, z) => surface(this.waves, x, z, t)[0]; this.wet.uniforms.t.value = t;
    for (const f of this.floats) { f.position.y = h(f.position.x, f.position.z) - 0.02; f.rotation.set(0.12 * Math.sin(t * 1.7 + f.position.x), 0, 0.12 * Math.sin(t * 1.3 + f.position.z)); }
    // Two foam lines spreading from the stern.
    const stern = new T.Vector3(0, 0, 0.42).applyQuaternion(this.model.quaternion).add(this.model.position), head = this.trail[0];
    if (!head || Math.hypot(head.x - stern.x, head.z - stern.z) > (sail ? 0.12 : 0.35)) { const d = Math.max(v, 0.01); if (head && Math.hypot(head.x - stern.x, head.z - stern.z) > 6) this.trail = []; this.trail.unshift({ x: stern.x, z: stern.z, nx: -b.v[2] / d, nz: b.v[0] / d, t, on: b.wet > 0.02 ? clamp(v / (sail ? 2.5 : 7), 0, 1) : 0 }); if (this.trail.length > this.WN) this.trail.pop(); }
    for (let i = 0; i < this.WN; i++) {
      const w = this.trail[i] || this.trail[this.trail.length - 1], old = t - w.t, fade = (this.trail[i] ? w.on : 0) * Math.max(0, 1 - i / this.WN) * Math.max(0, 1 - old / 6);
      for (const s of [0, 1]) { const mid = (sail ? 0.05 : 0.08) + old * (sail ? 0.12 : 0.35), wide = 0.03 + old * 0.09; for (let j = 0; j < 3; j++) { const o = (s ? 1 : -1) * (mid + (j - 1) * wide), k = i * 6 + s * 3 + j, x = w.x + w.nx * o, z = w.z + w.nz * o; this.wp.set([x, h(x, z) + 0.015, z], k * 3); this.wc.set([1, 1, 1, j === 1 ? fade * 0.75 : 0], k * 4); } }
    }
    this.wakeMesh.geometry.attributes.position.needsUpdate = this.wakeMesh.geometry.attributes.color.needsUpdate = true;
    const throwUp = (x, z, n, up, out) => { for (let i = 0; i < n; i++) { const p = new T.Vector3(x * (Math.random() < 0.5 ? -1 : 1), -0.03, z).applyQuaternion(this.model.quaternion), s = Math.sign(p.x * -b.v[2] + p.z * b.v[0]) || 1, d = Math.max(v, 1); p.add(this.model.position); this.spray.add([p.x, p.y, p.z], [b.v[0] * 0.55 + s * -b.v[2] / d * out * Math.random(), up * (0.4 + Math.random()), b.v[2] * 0.55 + s * b.v[0] / d * out * Math.random()], 0.35 + Math.random() * 0.4); } };
    if (b.wet > 0.02 && !sail) { if (v > 4) throwUp(0.1, 0.05, Math.random() < v / 14 ? 1 : 0, 1, 2); if (b.n > 0.35 && b.propWet > 0.3) throwUp(0.01, 0.46, v > 6 ? 2 : 1, 0.8 + v * 0.12, 0.3); }
    if (b.slam > (sail ? 6 : 60)) throwUp(0.08, -0.2, sail ? 2 : 6, sail ? 0.8 : 1.8, sail ? 0.8 : 2.4);
    this.spray.step(dt, 7); this.flow.update(this.cam, this.model.position, b.v, b.t, dt);
  }
}
