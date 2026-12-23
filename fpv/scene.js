// Everything you see. Reads the course and the drone; never changes them.
import * as T from 'three';
import { View, canvasTexture, treeMesh, DEG, V, Y } from '../shared/view.js';

const CHASE = { chase: [1.7, 0.6], far: [4.5, 2.2] }; // metres behind and above

export class Scene extends View {
  constructor(canvas, course) {
    super(canvas);
    this.shapes = course.shapes;
    this.land(course); this.obstacles(course); this.s.add(this.quad = this.makeQuad());
    this.chasePos = null;
  }

  land({ path, buildings }) {
    // Mottled turf. Fine detail matters: it is what makes speed and height readable.
    const turf = canvasTexture(512, 512, (g, w) => {
      g.fillStyle = '#66793a'; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 26000; i++) {
        g.fillStyle = `hsla(${68 + Math.random() * 28},${28 + Math.random() * 22}%,${22 + Math.random() * 26}%,.5)`;
        g.fillRect(Math.random() * w, Math.random() * w, 1 + Math.random() * 2, 2 + Math.random() * 4);
      }
    }, [170, 170]);
    const ground = new T.Mesh(new T.PlaneGeometry(1400, 1400), new T.MeshLambertMaterial({ map: turf }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; this.s.add(ground);

    // Grass tufts, thinner along the racing line.
    const blade = new T.BufferGeometry(), v = [];
    for (let k = 0; k < 4; k++) { const a = k * 1.6, x = Math.cos(a), z = Math.sin(a), o = k * 0.03 - 0.045; v.push(o - x * 0.02, 0, o - z * 0.02, o + x * 0.02, 0, o + z * 0.02, o + z * 0.06, 0.13 + k * 0.03, o - x * 0.06); }
    blade.setAttribute('position', new T.Float32BufferAttribute(v, 3));
    blade.setAttribute('normal', new T.Float32BufferAttribute(v.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const N = 42000, grass = new T.InstancedMesh(blade, new T.MeshLambertMaterial({ side: T.DoubleSide }), N);
    const m = new T.Matrix4(), q = new T.Quaternion(), col = new T.Color(), near = path.filter((_, i) => i % 6 === 0);
    for (let i = 0; i < N; i++) {
      const x = -50 + Math.random() * 140, z = -75 + Math.random() * 160;
      const worn = near.some(p => (p[0] - x) ** 2 + (p[2] - z) ** 2 < 3), pad = Math.hypot(x, z - 26) < 1.6, indoors = buildings.some(({ area: [a, b, c, e] }) => x > a - 0.2 && x < b + 0.2 && z > c - 0.2 && z < e + 0.2), k = pad || indoors ? 0 : (0.6 + Math.random()) * (worn ? 0.45 : 1);
      m.compose(V([x, 0, z]), q.setFromAxisAngle(Y, Math.random() * 6.3), V([k, k, k])); grass.setMatrixAt(i, m);
      grass.setColorAt(i, col.setHSL(0.19 + Math.random() * 0.07, 0.4, 0.25 + Math.random() * 0.16));
    }
    grass.receiveShadow = true; this.s.add(grass);

    for (const { area: [a, b, c, e] } of buildings) {
      const f = new T.Mesh(new T.PlaneGeometry(b - a, e - c), new T.MeshLambertMaterial({ color: 0x8b877e }));
      f.rotation.x = -Math.PI / 2; f.position.set((a + b) / 2, 0.015, (c + e) / 2); f.receiveShadow = true; this.s.add(f);
    }

    this.hills();
  }

  obstacles({ gates, shapes }) {
    const stripes = canvasTexture(16, 256, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f4f1ea' : '#e2551c'; g.fillRect(0, i * h / 8, w, h / 8); } });
    const mat = (o, M = T.MeshLambertMaterial) => new M(o);
    const look = { leg: mat({ color: 0x3a3f42 }), flag: mat({ color: 0xe9e4da }), trunk: mat({ color: 0x5b4634 }) };
    const lit = gates.map(() => mat({ map: stripes, emissive: 0xffc21a, emissiveIntensity: 0 }));
    const plain = mat({ map: stripes });
    this.lit = lit;
    const metal = side => canvasTexture(256, 128, (g, w, h) => {
      g.fillStyle = side < 0 ? '#2f6f8f' : '#b0432c'; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 12) { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, 0, 4, h); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 6, 0, 3, h); }
    });
    // Two-metre tiles, laid at the same scale on every wall.
    const noise = (g, w, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * w, 1 + Math.random() * 5, 1 + Math.random() * 5); } };
    const tile = draw => mat({ map: canvasTexture(256, 256, draw, [1, 1]) });
    const wall = {
      concrete: tile((g, w) => { g.fillStyle = '#aaa69d'; g.fillRect(0, 0, w, w); noise(g, w, 2600, 0.09); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, w); for (const x of [64, 192]) for (const y of [64, 192]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); } }),
      brick: tile((g, w) => { g.fillStyle = '#b9aa98'; g.fillRect(0, 0, w, w); for (let r = 0; r < 16; r++) for (let c = -1; c < 8; c++) { g.fillStyle = `hsl(${12 + Math.random() * 8},${38 + Math.random() * 12}%,${34 + Math.random() * 12}%)`; g.fillRect(c * 32 + (r % 2) * 16 + 1, r * 16 + 1, 30, 14); } noise(g, w, 900, 0.1); }),
      wood: tile((g, w) => { for (let x = 0; x < w; x += 32) { g.fillStyle = `hsl(8,${46 + Math.random() * 8}%,${29 + Math.random() * 7}%)`; g.fillRect(x, 0, 32, w); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, 0, 2, w); } noise(g, w, 700, 0.1); }),
      metal: tile((g, w) => { g.fillStyle = '#7f95a0'; g.fillRect(0, 0, w, w); for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x, 0, 5, w); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(x + 8, 0, 4, w); } noise(g, w, 500, 0.08); }),
      crate: tile((g, w) => { g.fillStyle = '#a9824f'; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(0,0,0,.3)'; for (let y = 0; y < w; y += 26) g.fillRect(0, y, w, 3); noise(g, w, 600, 0.1); }),
      roof: mat({ color: 0x5a6063 }), steel: mat({ color: 0xc79a2c }),
    };
    const tiled = half => { // map each face in metres so the pattern never stretches
      const g = new T.BoxGeometry(...half.map(x => x * 2)), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k), nx = Math.abs(n.getX(k)) > 0.5, ny = Math.abs(n.getY(k)) > 0.5;
        uv.setXY(k, (nx ? z : x) / 2, (ny ? z : y) / 2);
      }
      return g;
    };
    shapes.forEach((s, i) => {
      let mesh;
      if (s.type === 'box') {
        mesh = wall[s.look] ? new T.Mesh(tiled(s.half), wall[s.look]) : new T.Mesh(new T.BoxGeometry(...s.half.map(x => x * 2)), mat({ map: metal(s.side) }));
        mesh.position.set(...s.c); mesh.quaternion.set(...s.q);
      } else {
        const a = V(s.a), b = V(s.b), len = a.distanceTo(b);
        if (s.look === 'canopy') mesh = treeMesh(s, i);
        else {
          mesh = new T.Mesh(new T.CylinderGeometry(s.r * (s.look === 'trunk' ? 0.7 : 1), s.r, len + (s.look === 'gate' ? s.r * 1.4 : 0), 12),
            s.look === 'gate' ? (s.gate >= 0 ? lit[s.gate] : plain) : look[s.look]);
          mesh.quaternion.setFromUnitVectors(Y, b.clone().sub(a).normalize());
        }
        mesh.position.copy(a).add(b).multiplyScalar(0.5);
        if (s.look === 'flag') {
          const f = new T.Mesh(new T.PlaneGeometry(0.7, 2.2), mat({ color: 0xe2551c, side: T.DoubleSide }));
          f.position.set(s.b[0] + 0.38, s.b[1] - 1.1, s.b[2]); f.castShadow = true; this.s.add(f);
        }
      }
      mesh.castShadow = mesh.receiveShadow = true; this.s.add(mesh);
    });
    gates.forEach((g, i) => {
      const sign = canvasTexture(128, 128, (c, w) => { c.fillStyle = '#15181a'; c.fillRect(0, 0, w, w); c.fillStyle = '#fff'; c.font = 'bold 84px "Avenir Next",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(i + 1, w / 2, w / 2 + 5); });
      const m = new T.Mesh(new T.PlaneGeometry(0.6, 0.6), new T.MeshBasicMaterial({ map: sign }));
      if (g.dive) m.position.set(g.at[0] - g.n[0], g.at[1] + 0.6, g.at[2] - 2); // faces the arriving pilot
      else m.position.set(g.at[0] - g.n[0] * 0.14, g.at[1] + g.tall / 2 + 0.55, g.at[2] - g.n[2] * 0.14);
      m.rotation.y = -g.h * DEG; this.s.add(m);
    });
    const pad = new T.Mesh(new T.CircleGeometry(0.75, 40), mat({ color: 0xd9641f })); pad.rotation.x = -Math.PI / 2; pad.position.set(0, 0.012, 26); pad.receiveShadow = true; this.s.add(pad);
  }

  makeQuad() {
    const q = new T.Group(), dark = new T.MeshStandardMaterial({ color: 0x202325, roughness: 0.6 }), hot = new T.MeshStandardMaterial({ color: 0xe8251a });
    const put = (g, m, x, y, z, ry = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = true; q.add(o); return o; };
    for (const a of [45, -45]) put(new T.BoxGeometry(0.24, 0.006, 0.016), dark, 0, 0, 0, a * DEG);
    put(new T.BoxGeometry(0.04, 0.03, 0.12), dark, 0, 0.015, 0); put(new T.BoxGeometry(0.036, 0.03, 0.075), hot, 0, 0.045, 0.01);
    const blur = new T.MeshBasicMaterial({ color: 0xdddddd, transparent: true, opacity: 0.28, side: T.DoubleSide, depthWrite: false });
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      put(new T.CylinderGeometry(0.013, 0.013, 0.018, 12), hot, x * 0.078, 0.012, z * 0.078);
      const d = put(new T.CircleGeometry(0.0635, 24), blur, x * 0.078, 0.025, z * 0.078); d.rotation.x = -Math.PI / 2; d.castShadow = false;
    }
    return q;
  }

  draw(d, { tilt, fov, view, next, dt }) {
    const cam = this.cam, chase = CHASE[view];
    if (chase) fov = 90;
    this.lens(fov);
    this.quad.position.set(...d.p); this.quad.quaternion.set(...d.q); this.quad.visible = view !== 'fpv';
    if (!chase) this.chasePos = null;
    if (chase) {
      this.chase(this.quad, chase, dt);
    } else if (view === 'photo') this.photo(this.quad, [0.32, 0.12, -0.45]);
    else {
      cam.quaternion.copy(this.quad.quaternion).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), tilt * DEG));
      cam.position.set(0, 0.03, -0.05).applyQuaternion(this.quad.quaternion).add(this.quad.position);
      cam.position.y = Math.max(0.03, cam.position.y);
    }
    this.lit.forEach((m, i) => { m.emissiveIntensity = i === next ? 0.55 : 0; });
    this.render(this.quad.position);
  }
}
