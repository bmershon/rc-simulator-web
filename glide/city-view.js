// Manhattan in light. Every building is a plain box; the windows, brick, glass and lamps are painted
// on by one small shader, so thousands of them cost very little.
import * as T from 'three';
import { View, canvasTexture, DEG } from '../shared/view.js';
import { Flow } from '../shared/flow.js';
import { AVENUES, PARKS, SHORE, STOPS, LANDMARKS, STREET, place, onLand, street } from '../src/air/city.js';
import { WARM } from '../src/air/wind.js';

/** sun: compass bearing it shines from, and how high. The golden sun sits in line with the cross streets. */
export const LIGHTS = {
  golden: { name: 'Golden hour', sun: [269, 13], color: 0xffa95c, power: 5, sky: 0xa9bde6, land: 0x8a7462, fill: 1.5, top: [0.12, 0.24, 0.52], low: [0.98, 0.6, 0.34], fog: [500, 9500], lit: 0.16, glow: 0.5 },
  day: { name: 'Midday', sun: [205, 52], color: 0xfff1dc, power: 3.6, sky: 0xcfe2f7, land: 0x85847c, fill: 1.6, top: [0.08, 0.24, 0.6], low: [0.6, 0.73, 0.86], fog: [900, 12000], lit: 0.03, glow: 0.2 },
  night: { name: 'Night', sun: [140, 42], color: 0x9db8ff, power: 0.5, sky: 0x3a4a7c, land: 0x3d3228, fill: 0.7, top: [0.006, 0.012, 0.04], low: [0.09, 0.075, 0.12], fog: [700, 10000], lit: 0.42, glow: 1.6 },
};
const rnd = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const HASH = 'float hash(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 43.7); }';

export class CityView extends View {
  constructor(canvas, city, plane, air, look = 'golden', scale = 0.85) {
    const L = LIGHTS[look] || LIGHTS.golden; CityView.next = L; super(canvas); this.L = L; this.city = city; this.air = air; this.plane = plane; this.scale = scale; this.time = 0;
    this.cam.near = Math.min(0.5, 0.2 * scale); this.cam.far = 14000; this.s.fog = new T.Fog(new T.Color(...L.low), ...L.fog); this.tick = { value: 0 };
    this.r.shadowMap.type = T.PCFShadowMap; this.s.add(plane);
    this.towers(); this.ground(); this.water(); this.across(); this.parks(); this.extras(); this.beams(); this.steam(); this.birds();
    this.flow = new Flow(this.s, (x, y, z, t) => air.at(x, y, z, t), { count: 150, radius: 12 + scale * 14, width: 2.6, gap: 0.28, life: 9, bright: look === 'night' ? 0.6 : 1, blocked: (x, y, z) => y < 1 || city.roof(x, z) > y });
  }

  light() {
    const L = CityView.next, [az, el] = L.sun.map(a => a * DEG); this.s.add(new T.HemisphereLight(L.sky, L.land, L.fill));
    this.sunDir = new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); const sun = this.sun = new T.DirectionalLight(L.color, L.power), c = sun.shadow.camera;
    sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.normalBias = 0.8; sun.shadow.bias = -0.0004; c.left = c.bottom = -520; c.right = c.top = 520; c.near = 50; c.far = 4200; this.s.add(sun, sun.target);
    this.sky = new T.Mesh(new T.SphereGeometry(12500, 48, 32), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { sun: { value: this.sunDir }, top: { value: new T.Vector3(...L.top) }, low: { value: new T.Vector3(...L.low) }, tint: { value: new T.Color(L.color) }, dark: { value: L.lit > 0.3 ? 1 : 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 sun, top, low, tint; uniform float dark; ${HASH}
        void main(){ vec3 v = normalize(d); float h = max(v.y, 0.), s = max(dot(v, sun), 0.); vec3 c = mix(low, top, pow(h, .42));
          float band = sin(v.x * 9. + v.z * 4. + sin(v.z * 13.) * .8) * sin(v.y * 34. + v.x * 6.); c += tint * smoothstep(.35, 1., band) * smoothstep(.03, .14, h) * smoothstep(.6, .2, h) * .16 * (1. - dark); // thin high cloud
          c += tint * (pow(s, 2500.) * 14. + pow(s, 180.) * .7 + pow(s, 9.) * .3) * mix(1., .35, dark);
          vec2 g = vec2(atan(v.x, v.z) * 170., v.y * 210.); float st = step(.9975, hash(floor(g) + 7.)) * smoothstep(.5, .1, length(fract(g) - .5)); c += dark * st * smoothstep(.08, .4, h);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); this.sky.renderOrder = -2; this.s.add(this.sky);
  }

  /** Adds painted windows to a material. Walls face along x or z, so the pattern is laid on in world metres. */
  facade(own = false) {
    const m = new T.MeshStandardMaterial({ roughness: 0.92, metalness: 0 }), L = this.L;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { tick: this.tick, sunD: { value: this.sunDir }, sunC: { value: new T.Color(L.color).multiplyScalar(L.power * 0.55) }, top: { value: new T.Vector3(...L.top) }, low: { value: new T.Vector3(...L.low) }, litK: { value: L.lit }, glowK: { value: L.glow } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 look; varying vec3 vP, vF; varying vec4 vL;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz; vF = normal; vL = look;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vP, vF; varying vec4 vL; uniform float tick, litK, glowK; uniform vec3 sunD, sunC, top, low; float winK = 0.; vec3 lamp = vec3(0.); ${HASH}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 an = abs(vF); float kind = vL.x, u = an.x > .5 ? vP.z : vP.x, glass = step(.5, kind) * step(kind, 1.5), neon = step(2.5, kind);
          if (an.y < .5) {
            vec2 size = glass > .5 ? vec2(1.7, 3.9) : vec2(3.1, 3.7), c = vec2(u, vP.y) / size, w = fwidth(c) + 1e-4, f = fract(c), id = floor(c) + floor(vL.y * 91.);
            vec2 lo = glass > .5 ? vec2(.05, .2) : vec2(.29, .26), hi = glass > .5 ? vec2(.95, .98) : vec2(.71, .82);
            vec2 e = smoothstep(lo - w, lo + w, f) * (1. - smoothstep(hi - w, hi + w, f)); float avg = (hi.x - lo.x) * (hi.y - lo.y), far = smoothstep(.35, 1.1, max(w.x, w.y));
            winK = mix(e.x * e.y, avg, far) * step(4.5, vP.y);
            diffuseColor.rgb *= .9 + .16 * hash(vec2(floor(vP.y / 11.), vL.y * 50.)); // floors weather differently
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.05, .07, .09), diffuseColor.rgb * .38, glass), winK);
            float on = step(1. - litK * (.55 + .9 * vL.y), hash(id)); on = mix(on, litK * .85, smoothstep(.6, 1.6, max(w.x, w.y)));
            lamp = mix(vec3(1., .62, .26), vec3(.95, .9, .8), hash(id + 3.)) * on * winK * glowK;
            if (vP.y < 5.) lamp += vec3(1., .7, .4) * .5 * glowK * step(.35, hash(vec2(floor(u / 7.), vL.y * 9.))) * smoothstep(1., 2., vP.y);
            if (neon > .5) { vec2 b = vec2(u / 13., vP.y / 10.), i = floor(b), q = abs(fract(b) - .5); float n = hash(i + vL.y * 17. + floor(tick * .35 + hash(i) * 5.)); vec3 k = .55 + .45 * cos(6.283 * (n + vec3(0., .33, .67)));
              float bars = .55 + .45 * step(.4, fract(vP.y * .5 + sin(u * .4 + tick * 2. + n * 9.) * .8)); lamp = k * bars * step(max(q.x, q.y), .45) * step(6., vP.y) * (1.1 + glowK * .8); winK = 0.; diffuseColor.rgb *= .3; }
          } else { diffuseColor.rgb = mix(vec3(.3, .28, .26), diffuseColor.rgb * .7, .5) * (.86 + .28 * vL.y + .05 * hash(floor(vP.xz / 4.) + vL.y)); }
          lamp += vL.w * vec3(1., .42, .12) * smoothstep(.2, 1., glowK) * (an.y < .5 ? 1. : .3); }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .35, winK);')
        .replace('#include <opaque_fragment>', `{ vec3 view = normalize(cameraPosition - vP), n = normalize(vF), r = reflect(-view, n); float fr = .06 + .94 * pow(1. - max(dot(view, n), 0.), 4.), g = step(.5, vL.x) * step(vL.x, 1.5);
          outgoingLight += winK * (mix(low, top, pow(clamp(r.y, 0., 1.), .42)) * (fr + .3 * g) + sunC * pow(max(dot(r, sunD), 0.), 90.) * 3.) + lamp; } // sky and sun mirrored in the glass
        #include <opaque_fragment>`);
    };
    return m;
  }

  towers() {
    const mat = this.facade(), tiles = new Map(); for (const b of this.city.blocks) { const k = `${Math.floor(b.x / 900)},${Math.floor(b.z / 900)}`; if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push(b); }
    const put = (list, shadow = true) => {
      const g = new T.BoxGeometry(1, 1, 1), look = new Float32Array(list.length * 4), m = new T.InstancedMesh(g, mat, list.length), M = new T.Matrix4(), c = new T.Color();
      list.forEach((b, i) => { M.makeScale(b.w, b.y1 - b.y0, b.d).setPosition(b.x, (b.y0 + b.y1) / 2, b.z); m.setMatrixAt(i, M); m.setColorAt(i, c.set(b.tint)); look.set([b.style, rnd(b.x, b.z), b.y1, b.mark?.id === 'esb' && b.y0 >= 300 ? 1 : 0], i * 4); });
      g.setAttribute('look', new T.InstancedBufferAttribute(look, 4)); m.castShadow = m.receiveShadow = shadow; m.computeBoundingSphere(); this.s.add(m); return m;
    };
    this.put = put; for (const list of tiles.values()) put(list);
  }

  ground() { // streets, crossings, pavements and moving traffic
    const s = new T.Shape(SHORE.map(([x, z]) => new T.Vector2(x, -z))), g = new T.ShapeGeometry(s); g.rotateX(-Math.PI / 2); const m = new T.MeshLambertMaterial({ color: 0xffffff }), L = this.L;
    m.onBeforeCompile = q => {
      Object.assign(q.uniforms, { tick: this.tick, ave: { value: AVENUES }, park: { value: PARKS.map(p => new T.Vector4(...p.area)) }, glowK: { value: L.glow } });
      q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(transformed, 1.)).xyz;');
      q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vP; uniform float tick, glowK, ave[${AVENUES.length}]; uniform vec4 park[${PARKS.length}]; vec3 lamp = vec3(0.); ${HASH}
        // Cars in lanes: across, along, the road's own number and its width.
        vec4 cars(float a, float l, float id, float half_, float dash){ float lane = floor((a + half_) / 3.4), dir = mod(id, 2.) < .5 ? 1. : -1.; if (abs(a) > half_ - 1.) return vec4(0.);
          float p = l * dir - tick * (7. + 4. * hash(vec2(lane, id))), n = floor(p / 13.), h = hash(vec2(n, lane * 7. + id)); vec2 q = vec2(fract((a + half_) / 3.4) - .5, fract(p / 13.) - .5) * vec2(3.4, 13.);
          float body = step(abs(q.x), .95) * step(abs(q.y), 2.3) * step(.5, h); vec3 c = h > .82 ? vec3(.95, .62, .04) : h > .7 ? vec3(.8) : h > .6 ? vec3(.05) : vec3(.3, .33, .37);
          lamp += step(.5, h) * (smoothstep(2.6, 0., length(q - vec2(0., 4.))) * vec3(1., .9, .7) * .7 + step(abs(q.x), .95) * step(abs(q.y + 2.2), .4) * vec3(1., .05, .02)) * max(0., glowK - .3); return vec4(c, body); }`)
        .replace('#include <color_fragment>', `{ float st = mod(vP.z + 40.2, ${STREET.toFixed(1)}) - 40.2, sn = floor((vP.z + 40.2) / ${STREET.toFixed(1)}), av = 1e5, an = 0.; st = mod(vP.z - ${street(33).toFixed(1)} + 40.2, ${STREET.toFixed(1)}) - 40.2;
          for (int i = 0; i < ${AVENUES.length}; i++) if (abs(vP.x - ave[i]) < abs(av)) { av = vP.x - ave[i]; an = float(i); }
          float px = max(fwidth(vP.x), fwidth(vP.z)), sharp = 1. - smoothstep(.6, 3., px); vec3 c = vec3(.34, .33, .31) * (.85 + .3 * hash(floor(vP.xz / 3.))), road = vec3(.1, .1, .105); bool A = abs(av) < 10.5, S = abs(st) < 5.6;
          if (A || S) { c = road; vec4 k = A ? cars(av, vP.z, an, 10.2, 0.) : cars(st, vP.x, sn + 20., 5.1, 0.); c = mix(c, k.rgb, k.a * sharp); if (A && !S && abs(fract(av / 3.4) - .5) > .47) c += .12 * sharp * step(.5, fract(vP.z / 9.));
            if (A && abs(abs(st) - 7.4) < 1.5) c = mix(c, vec3(.55), step(.5, fract(av / 1.3)) * sharp); if (S && !A && abs(abs(av) - 12.) < 1.3) c = mix(c, vec3(.55), step(.5, fract(st / 1.3)) * sharp); }
          else if (abs(av) < 14.5 || abs(st) < 9.2) c = vec3(.47, .45, .42);
          lamp += (A || S ? vec3(1., .5, .16) : vec3(.35, .18, .07)) * .16 * max(0., glowK - .3);
          for (int i = 0; i < ${PARKS.length}; i++) { vec4 p = park[i]; if (vP.x > p.x && vP.x < p.y && vP.z > p.z && vP.z < p.w) { float n = sin(vP.x * .021 + sin(vP.z * .013) * 2.) * sin(vP.z * .017); c = mix(vec3(.11, .17, .05), vec3(.2, .25, .08), .5 + .5 * n); if (abs(sin(vP.x * .017 + sin(vP.z * .011) * 1.7)) < .035) c = vec3(.4, .36, .28); if (i == 0 && length((vP.xz - vec2(-250., -5050.)) / vec2(230., 330.)) < 1.) c = vec3(.05, .12, .17); lamp *= .25; } }
          diffuseColor.rgb = c; }`)
        .replace('#include <opaque_fragment>', 'outgoingLight += lamp;\n#include <opaque_fragment>');
    };
    const land = new T.Mesh(g, m); land.receiveShadow = true; this.s.add(land);
  }

  water() {
    const L = this.L, g = new T.PlaneGeometry(40000, 40000); g.rotateX(-Math.PI / 2); g.translate(0, -2, 0);
    const sea = new T.Mesh(g, new T.ShaderMaterial({ depthWrite: false, uniforms: { tick: this.tick, sun: { value: this.sunDir }, sunC: { value: new T.Color(L.color) }, top: { value: new T.Vector3(...L.top) }, low: { value: new T.Vector3(...L.low) }, near: { value: L.fog[0] }, far: { value: L.fog[1] }, k: { value: Math.min(1.6, L.power * 0.5) } },
      vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
      fragmentShader: `varying vec3 p; uniform float tick, near, far, k; uniform vec3 sun, sunC, top, low; void main(){ float d = length(cameraPosition - p); vec2 s = vec2(0.);
        for (int i = 0; i < 6; i++) { float f = .05 * pow(1.9, float(i)), a = float(i) * 1.9; vec2 u = vec2(cos(a), sin(a)); s += u * .05 * cos(dot(p.xz, u) * f + tick * (.5 + .35 * float(i)) + sin(dot(p.xz, u.yx) * f * .4)) * smoothstep(2600. / (f * 60.), 0., d * .25); }
        vec3 n = normalize(vec3(-s.x, 1., -s.y)), e = normalize(cameraPosition - p), r = reflect(-e, n); r.y = abs(r.y); float fr = .03 + .97 * pow(1. - max(dot(n, e), 0.), 5.);
        vec3 c = mix(vec3(.015, .05, .06) * (.4 + k), mix(low, top, pow(r.y, .42)), clamp(fr, 0., .85)); c += sunC * k * (pow(max(dot(r, sun), 0.), 220.) * 5. + pow(max(dot(r, sun), 0.), 24.) * .35);
        gl_FragColor = vec4(mix(c, low, smoothstep(near, far, d)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })); sea.renderOrder = -1; this.s.add(sea);
  }

  across() { // New Jersey, Brooklyn and Queens, low and hazy, and the statue
    const east = [[40.80, -73.9250], [40.7800, -73.9350], [40.7560, -73.9500], [40.7420, -73.9600], [40.7290, -73.9620], [40.7120, -73.9690], [40.7050, -73.9750], [40.7045, -73.9895], [40.7010, -73.9970], [40.6900, -74.0030], [40.6750, -74.0180], [40.64, -74.02], [40.63, -73.85], [40.80, -73.85]].map(p => place(...p));
    const west = [[40.8300, -73.9700], [40.7900, -74.0000], [40.7650, -74.0200], [40.7450, -74.0240], [40.7270, -74.0330], [40.7090, -74.0350], [40.6950, -74.0560], [40.6600, -74.0900], [40.66, -74.2], [40.83, -74.15]].map(p => place(...p));
    const list = [], grey = new T.MeshLambertMaterial({ color: 0x77736a }), inside = (P, x, z) => { let k = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) k = !k; return k; };
    for (const P of [east, west]) {
      const g = new T.ShapeGeometry(new T.Shape(P.map(([x, z]) => new T.Vector2(x, -z)))); g.rotateX(-Math.PI / 2); this.s.add(new T.Mesh(g, grey)); const xs = P.map(p => p[0]), zs = P.map(p => p[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...zs), d = Math.max(...zs);
      for (let i = 0, n = 0; n < 2300 && i < 12000; i++) { const x = a + (b - a) * rnd(i, a), z = c + (d - c) * rnd(i, d); if (Math.abs(x) > 6500 || !inside(P, x, z)) continue; n++; const core = Math.min(Math.hypot(x + 2850, z - 3750), Math.hypot(x - 2060, z + 1000), Math.hypot(x - 2500, z - 5100)), h = core < 700 ? 40 + 170 * rnd(i, 3) ** 2 : 9 + 16 * rnd(i, 4); list.push({ x, z, w: 25 + 45 * rnd(i, 5), d: 25 + 45 * rnd(i, 6), y0: 0, y1: h, tint: [0x9a7b68, 0xb0a490, 0x8a959b, 0x7d5a4a][i % 4], style: h > 60 ? 1 : 2 }); }
    }
    this.put(list, false);
    const [x, z] = place(40.6892, -74.0445), green = new T.MeshLambertMaterial({ color: 0x6fa392 }), stone = new T.MeshLambertMaterial({ color: 0xb3a58c }), bit = (geo, mat, y, dx = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x + dx, y, z); this.s.add(m); return m; };
    bit(new T.CylinderGeometry(130, 135, 5, 24), stone, 0); bit(new T.CylinderGeometry(9, 14, 46, 4), stone, 24); bit(new T.CylinderGeometry(3.4, 6, 34, 12), green, 64); bit(new T.SphereGeometry(3, 12, 8), green, 83); bit(new T.CylinderGeometry(0.9, 1.3, 16, 8), green, 86, 5).rotation.z = -0.15; bit(new T.SphereGeometry(1.8, 8, 6), new T.MeshBasicMaterial({ color: 0xffc860 }), 95, 6.4);
  }

  parks() {
    const list = []; for (const p of PARKS) for (let i = 0, n = 0; n < p.trees && i < p.trees * 3; i++) { const [a, b, c, d] = p.area, x = a + 6 + (b - a - 12) * rnd(i, a), z = c + 6 + (d - c - 12) * rnd(i, d); if (Math.hypot((x + 250) / 240, (z + 5050) / 340) < 1 || !onLand(x, z)) continue; if (p.name === 'Bryant Park' && Math.abs(x + 135) < 38 && Math.abs(z + 603) < 40) continue; n++; list.push([x, z, 3.5 + 3.5 * rnd(i, 9), i]); }
    const g = new T.IcosahedronGeometry(1, 1), m = new T.InstancedMesh(g, new T.MeshLambertMaterial({ flatShading: true }), list.length), M = new T.Matrix4(), c = new T.Color(), warm = [0x5c7030, 0x6f7c33, 0x8a7f33, 0x4d632e, 0xa07a30];
    list.forEach(([x, z, r, i], k) => { M.makeScale(r, r * 1.15, r).setPosition(x, r * 1.1 + 2, z); m.setMatrixAt(k, M); m.setColorAt(k, c.set(warm[i % 5])); }); m.castShadow = m.receiveShadow = true; this.s.add(m);
  }

  extras() {
    const std = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.5, ...o }), steel = std(0xc3c8ca, { metalness: 0.5, roughness: 0.35 }), add = (g, m, x, y, z) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; this.s.add(o); return o; };
    for (const L of LANDMARKS) {
      if (L.spire) { const [r, y0, y1, y2] = L.spire; add(new T.CylinderGeometry(r * 0.6, r, y1 - y0, 16), steel, L.x, (y0 + y1) / 2, L.z); add(new T.CylinderGeometry(0.25, Math.min(1.6, r * 0.5), y2 - y1, 8), steel, L.x, (y1 + y2) / 2, L.z); const lamp = add(new T.SphereGeometry(0.9, 8, 6), new T.MeshBasicMaterial({ color: 0xff3a28 }), L.x, y2, L.z); lamp.castShadow = false; }
      if (L.drum) add(new T.CylinderGeometry(L.drum[0], L.drum[0], L.drum[1], 48), std(L.tint, { roughness: 0.9 }), L.x, L.drum[1] / 2, L.z);
      if (L.crown) { // sunburst arches in steel, with triangular windows
        const [w, y0, y1, y2] = L.crown, pts = []; for (let i = 0; i <= 14; i++) { const k = i / 14; pts.push(new T.Vector2((w / 2) * Math.sqrt(1 - k ** 1.7) * 1.05 + 1.4, y0 + (y1 - y0) * k)); } pts.push(new T.Vector2(0.15, y2));
        const paint = night => canvasTexture(512, 512, (c, s) => { c.fillStyle = night ? '#000' : '#d3d7d8'; c.fillRect(0, 0, s, s); for (let q = 0; q < 4; q++) for (let r = 0; r < 5; r++) { const n = 7 - r, y = s * (0.93 - r * 0.13), half = s / 8 * (1 - r * 0.14); if (!night) { c.strokeStyle = '#8c9496'; c.lineWidth = 3; c.beginPath(); c.ellipse((q + 0.5) * s / 4, y, half, s * 0.12, 0, Math.PI, 0); c.stroke(); } for (let i = 0; i < n; i++) { const a = Math.PI * (i + 0.5) / n, x = (q + 0.5) * s / 4 - Math.cos(a) * half * 0.8, t = y - Math.sin(a) * s * 0.085; c.fillStyle = night ? '#ffe2a0' : '#3b4448'; c.beginPath(); c.moveTo(x - 5, t + 8); c.lineTo(x + 5, t + 8); c.lineTo(x, t - 9); c.fill(); } } });
        const g = new T.LatheGeometry(pts, 32); add(g, std(0xffffff, { metalness: 0.45, roughness: 0.3, map: paint(false), emissiveMap: paint(true), emissive: 0xffd890, emissiveIntensity: this.L.glow }), L.x, 0, L.z);
      }
    }
    // Brooklyn Bridge: towers, deck and hanging cables.
    const S = this.city.span, stone = std(0xa08a6c, { roughness: 0.95 }), q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), S.h);
    for (const s of this.city.shapes) if (s.look === 'deck' || s.look === 'pier') add(new T.BoxGeometry(...s.half.map(x => x * 2)), s.look === 'deck' ? std(0x5c5650) : stone, ...s.c).quaternion.copy(q);
    for (const e of [-1, 1]) add(new T.BoxGeometry(27, 10, 10.5), stone, S.x + S.f[0] * S.half * e, 81, S.z + S.f[1] * S.half * e).quaternion.copy(q);
    const line = []; for (const side of [-11, 0, 11]) { let last; for (let d = -S.end; d <= S.end; d += 9) { const k = Math.abs(d) < S.half ? 46 + 38 * (d / S.half) ** 2 : 84 - 40 * (Math.abs(d) - S.half) / (S.end - S.half), p = [S.x + S.f[0] * d + S.f[1] * side, k, S.z + S.f[1] * d - S.f[0] * side]; if (last) line.push(...last, ...p); line.push(...p, p[0], 42, p[2]); last = p; } }
    const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(line, 3)); this.s.add(new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0x6b6258 })));
    // Rooftop water tanks, the most New York thing there is.
    const roofs = this.city.blocks.filter(b => !b.mark && b.y0 === 0 && b.style !== 1 && b.y1 < 75 && Math.hypot(b.x, b.z) < 2600 && rnd(b.x, 2) < 0.4), tank = new T.LatheGeometry([[0, 5.6], [1.9, 4.2], [1.75, 4.1], [1.75, 1.2], [0, 1.2]].map(p => new T.Vector2(...p)), 10), t = new T.InstancedMesh(tank, new T.MeshLambertMaterial({ color: 0x6d4c36, side: T.DoubleSide }), roofs.length), M = new T.Matrix4();
    roofs.forEach((b, i) => { M.makeTranslation(b.x + b.w * (rnd(b.x, 4) - 0.5) * 0.6, b.y1, b.z + b.d * (rnd(b.z, 5) - 0.5) * 0.5); t.setMatrixAt(i, M); }); t.castShadow = true; this.s.add(t);
  }

  beams() { // a shaft of light over each place to visit
    this.beam = STOPS.map(p => { const g = new T.CylinderGeometry(p.r * 0.55, p.r * 0.55, 520, 40, 1, true), u = { c: { value: new T.Color(0xffc24a) }, k: { value: 1 }, t: this.tick }; g.translate(p.x, 260, p.z);
      const m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: T.DoubleSide, fog: false, blending: T.AdditiveBlending, vertexShader: 'varying vec3 p; varying vec2 v; void main(){ p = position; v = uv; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
        fragmentShader: 'uniform vec3 c; uniform float k, t; varying vec3 p; varying vec2 v; void main(){ float rays = .6 + .4 * sin(v.x * 75. + sin(t * .4 + v.x * 12.) * 2.); gl_FragColor = vec4(c, k * rays * .13 * smoothstep(1., .35, v.y) * smoothstep(0., .1, v.y)); }' })); m.renderOrder = 3; m.frustumCulled = false; this.s.add(m); return { p, u }; });
  }

  steam() { // street steam: from up here it shows which way the wind blows, floor by floor
    const N = this.puffs = 480, at = this.vents = []; for (let i = 0; at.length < 24 && i < 300; i++) { const x = AVENUES[3 + i % 9] + 7, z = street(16 + Math.floor(rnd(i, 1) * 42)); if (Math.hypot(x, z) < 1700) at.push([x, z]); }
    this.sp = new Float32Array(N * 3); this.sa = new Float32Array(N); for (let i = 0; i < N; i++) this.sa[i] = 26 * rnd(i, 7); const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(this.sp, 3)); g.setAttribute('age', new T.BufferAttribute(this.sa, 1));
    for (let i = 0; i < N; i++) { const v = at[i % at.length]; this.sp.set([v[0], this.sa[i] * 3, v[1]], i * 3); }
    const c = new T.Color(this.L.lit > 0.3 ? 0x8a7a6c : 0xfff4e6); this.sm = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: c }, h: { value: 800 } }, vertexShader: 'attribute float age; varying float a; uniform float h; void main(){ a = age / 26.; vec4 q = modelViewMatrix * vec4(position, 1.); gl_PointSize = clamp((3. + 20. * a) * h / -q.z, 1., 220.); gl_Position = projectionMatrix * q; }',
      fragmentShader: 'varying float a; uniform vec3 c; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(c, .2 * smoothstep(1., 0., d) * smoothstep(0., .08, a) * (1. - a)); }' })); this.sm.frustumCulled = false; this.s.add(this.sm);
  }
  drift(dt) {
    const f = this.beat = (this.beat || 0) + 1; for (let i = f % 4; i < this.puffs; i += 4) { const o = i * 3; this.sa[i] += dt * 4; if (this.sa[i] > 26) { const v = this.vents[i % this.vents.length]; this.sa[i] = 0; this.sp.set([v[0], 0.5, v[1]], o); continue; } const w = this.air.at(this.sp[o], this.sp[o + 1] + 4, this.sp[o + 2], this.time); this.sp[o] += w[0] * dt * 4; this.sp[o + 1] = Math.max(0.5, this.sp[o + 1] + (w[1] * 0.6 + 2.6 - this.sa[i] * 0.06) * dt * 4); this.sp[o + 2] += w[2] * dt * 4; }
    this.sm.geometry.attributes.position.needsUpdate = this.sm.geometry.attributes.age.needsUpdate = true;
  }

  birds() { // hawks circle in rising air. Find the hawks, find the lift
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 0, -0.35, 1.3, 0.12, 0.1, 0, 0, 0.35, 0, 0, -0.35, 0, 0, 0.35, -1.3, 0.12, 0.1, 0, 0, 0.3, 0.2, 0, 0.7, -0.2, 0, 0.7], 3)); g.computeVertexNormals(); const m = new T.MeshLambertMaterial({ color: 0x4a3526, side: T.DoubleSide });
    this.hawks = WARM.flatMap((c, i) => [0, 1, 2].map(k => { const b = new T.Mesh(g, m); b.scale.setScalar(1.5); this.s.add(b); return { b, c, k, h: 90 + 80 * k + 40 * rnd(i, k), r: c.r * (0.35 + 0.18 * k), s: 0.33 - 0.05 * k, a: i * 2 + k * 2.1 }; }));
  }

  /** b: the glider. held: still in the hand. */
  frame(b, { view, dt, gone = new Set(), next = null }) {
    this.time = b.t; this.tick.value += dt; const P = this.plane; P.position.set(...b.p); P.quaternion.set(...b.q); P.pose(b, this.tick.value);
    const e = this.scale; this.shapes = this.city.near(b.p, e * 4 + 3); this.lens(view === 'onboard' ? 92 : 76);
    if (view === 'onboard') { this.chasePos = null; this.cam.quaternion.copy(P.quaternion); this.cam.position.copy(P.position).add(new T.Vector3(0, 0.16 * e, 0.45 * e).applyQuaternion(P.quaternion)); }
    else if (view === 'photo') { this.photo(P, [0.95 * e, 0.4 * e, -0.95 * e]); this.cam.lookAt(P.position); }
    else { const k = view === 'far' ? 2.6 : 1; this.chase(P, [1.15 * e * k, 0.42 * e * k], dt, { snap: 5, floor: 0.2 }); }
    this.sm.material.uniforms.h.value = this.r.domElement.height / (2 * Math.tan(this.cam.fov * DEG / 2)); if (dt) this.drift(dt); this.flow.update(this.cam, P.position, b.v, b.t, dt);
    for (const h of this.hawks) { const [x, z] = this.air.column(h.c, h.h), a = h.a + b.t * h.s; h.b.position.set(x + Math.cos(a) * h.r, h.h + 6 * Math.sin(b.t * 0.13 + h.a), z + Math.sin(a) * h.r); h.b.rotation.set(0, -a + Math.PI, 0); h.b.rotateZ(0.45); }
    for (const s of this.beam) { const done = gone.has(s.p.id), near = Math.hypot(b.p[0] - s.p.x, b.p[2] - s.p.z); s.u.c.value.set(done ? 0x46d08a : 0xffc24a); s.u.k.value = (done ? 0.25 : s.p === next ? 1.5 : 0.8) * (this.L.lit > 0.3 ? 0.8 : 1.15) * Math.min(1, Math.max(0.12, near / (s.p.r * 1.5))); }
    this.render(P.position);
  }
  render(f) { // move the shadow window in whole steps so edges do not crawl
    this.sky.position.copy(this.cam.position); const x = Math.round(f.x / 40) * 40, z = Math.round(f.z / 40) * 40, y = Math.min(150, f.y * 0.5); if (this.sx !== x || this.sz !== z) { this.sx = x; this.sz = z; this.sun.target.position.set(x, y, z); this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 2200); }
    this.r.render(this.s, this.cam);
  }
}
