// Renderer, sky, sun and chase camera shared by every vehicle.
import * as T from 'three';
import { nearest } from '../src/rigid.js';
import { nearby } from '../src/race.js';

export const DEG = Math.PI / 180;
export const V = p => new T.Vector3(...p), Y = new T.Vector3(0, 1, 0);
export function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

const LEAF = [0x4c6630, 0x5a7334, 0x6d7d38, 0x3f5a30].map(color => new T.MeshLambertMaterial({ color, flatShading: true }));
export function treeMesh(s, i) {
  const g = new T.IcosahedronGeometry(s.r, 2), p = g.attributes.position;
  for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), f = 0.93 + 0.09 * Math.sin(x * 4 + i) * Math.sin(y * 5) * Math.cos(z * 4 + i); p.setXYZ(k, x * f, y * f, z * f); }
  g.computeVertexNormals();
  return new T.Mesh(g, LEAF[i % 4]);
}

export class View {
  constructor(canvas) {
    this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.r.toneMapping = T.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.05;
    this.r.shadowMap.enabled = true;
    this.s = new T.Scene(); this.cam = new T.PerspectiveCamera(80, 1, 0.03, 900);
    this.s.fog = new T.Fog(0xc4d3dc, 90, 520);
    this.light(); this.shapes = []; this.chasePos = null;
  }

  light() {
    this.s.add(new T.HemisphereLight(0xcfe4f5, 0x6a7048, 1.5));
    const sun = this.sun = new T.DirectionalLight(0xffe2b8, 3.2), c = sun.shadow.camera;
    this.sunDir = new T.Vector3(-0.55, 0.62, 0.45).normalize();
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.05;
    c.left = c.bottom = -38; c.right = c.top = 38; c.near = 1; c.far = 160;
    this.s.add(sun, sun.target);
    const sky = new T.Mesh(new T.SphereGeometry(800, 32, 20), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: this.sunDir } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 sun; void main(){ vec3 v = normalize(d); float h = max(v.y, 0.), s = max(dot(v, sun), 0.);
        vec3 c = mix(vec3(.60,.70,.77), vec3(.13,.33,.62), pow(h, .55)); c += vec3(1.,.72,.4) * (pow(s, 900.) * 3. + pow(s, 9.) * .22);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
    }));
    this.s.add(this.sky = sky);
  }

  hills() {
    const g = new T.CylinderGeometry(480, 520, 60, 160, 1, true), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, p.getY(i) > 0 ? 24 + 12 * Math.sin(a * 5) + 8 * Math.sin(a * 11 + 1) + 4 * Math.sin(a * 23) : -5); }
    this.s.add(new T.Mesh(g, new T.MeshBasicMaterial({ color: 0x8399a0, side: T.BackSide, fog: false })));
  }

  /** Set the horizontal lens angle and follow window size changes. */
  lens(fov) {
    const w = innerWidth, h = innerHeight;
    if (this.w === w && this.h === h && this.fov === fov) return;
    Object.assign(this, { w, h, fov }); this.r.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.fov = Math.min(95, 2 * Math.atan(Math.tan(fov * DEG / 2) / this.cam.aspect) / DEG); this.cam.updateProjectionMatrix();
  }

  /** Follow behind and above, sliding in if something solid is in the way. */
  chase(target, [behind, above], dt, { snap = 9, floor = 0.3 } = {}) {
    const cam = this.cam, back = new T.Vector3(0, 0, 1).applyQuaternion(target.quaternion).setY(0);
    if (back.lengthSq() > 0.05) this.back = back.normalize(); // keep the last direction when pointing straight up
    const want = target.position.clone().addScaledVector(this.back || new T.Vector3(0, 0, 1), behind); want.y = Math.max(floor, want.y + above);
    this.chasePos = this.chasePos && this.chasePos.distanceTo(want) < 15 ? this.chasePos.lerp(want, 1 - Math.exp(-dt * snap)) : want;
    const walls = nearby(this.shapes, target.position.toArray(), behind + 2.5); let k = 0;
    for (; k < 24; k++) { cam.position.lerpVectors(target.position, this.chasePos, (k + 1) / 24); const p = cam.position.toArray(); if (walls.some(s => nearest(s, p).d < 0.12)) break; }
    cam.position.lerpVectors(target.position, this.chasePos, Math.max(0.12, k / 24)); cam.up.copy(Y); cam.lookAt(target.position);
  }

  /** Three-quarter front view, used to take the start page pictures (add ?photo to the address). */
  photo(target, [x, y, z]) {
    this.lens(48); this.chasePos = null; const a = new T.Euler().setFromQuaternion(target.quaternion, 'YXZ').y;
    this.cam.position.set(x, y, z).applyAxisAngle(Y, a).add(target.position); this.cam.up.copy(Y); this.cam.lookAt(target.position);
    if (y > 0.6) this.cam.lookAt(target.position.clone().add(new T.Vector3(0, 0.55, 0)));
  }

  render(focus) {
    this.sky.position.copy(this.cam.position);
    this.sun.target.position.copy(focus); this.sun.position.copy(focus).addScaledVector(this.sunDir, 80);
    this.r.render(this.s, this.cam);
  }

  /** Screen position of a point, pinned to the edge with an angle when out of view. */
  locate(p) {
    this.cam.updateMatrixWorld();
    const v = V(p).applyMatrix4(this.cam.matrixWorldInverse), behind = v.z > -0.1;
    const f = 1 / Math.tan(this.cam.fov * DEG / 2), z = Math.max(0.1, Math.abs(v.z));
    let x = v.x * f / this.cam.aspect / z, y = v.y * f / z;
    const off = behind || Math.abs(x) > 0.92 || Math.abs(y) > 0.88;
    if (off) { const k = Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.8, 1e-6); x /= k; y /= k; }
    return { x: (x + 1) / 2 * this.w, y: (1 - y) / 2 * this.h, off, angle: Math.atan2(-y * this.h, x * this.w) };
  }
}
