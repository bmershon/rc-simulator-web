// Throw a glider off the Empire State Building and see how far around Manhattan you can get.
import { Glider, DT } from '../src/air/wing.js';
import { PLANES, hasRudder } from '../src/air/planes.js';
import { City, STOPS, TOP, PARKS, SHORE, onLand } from '../src/air/city.js';
import { CityWind, WINDS, WARM } from '../src/air/wind.js';
import { Pilot } from '../src/air/pilot.js';
import { clamp, expo, headingQuat } from '../src/rigid.js';
import { Input } from '../shared/input.js';
import { Sound } from '../shared/sound.js';
import { LEVELS, getLevel, setLevel } from '../shared/level.js';
import { CityView, LIGHTS } from './city-view.js';
import { planeModel } from './models.js';
import * as T from 'three';

const $ = id => document.getElementById(id), text = (el, s) => { if (el.textContent !== s) el.textContent = s; };
const KEY = 'rc-simulator-web.glide.v1', VIEWS = { chase: 'Camera: near', far: 'Camera: far', onboard: 'Camera: on board' }, ask = new URLSearchParams(location.search);
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const set = { plane: 'dart', wind: 'breeze', light: 'golden', volume: 50, view: 'chase', map: true, ...saved.set }, best = { ...saved.best };
if (PLANES[ask.get('plane')]) set.plane = ask.get('plane'); if (LIGHTS[ask.get('light')]) set.light = ask.get('light'); if (!PLANES[set.plane]) set.plane = 'dart';
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ set, best })); } catch { /* private window */ } };
let level = getLevel(), kid = level === 'kid';
await new Promise(r => setTimeout(r, 30)); // let the page say it is loading

const spec = PLANES[set.plane], g = new Glider(spec), city = new City(), air = new CityWind(city, WINDS[kid ? 'calm' : set.wind] || WINDS.breeze), pilot = new Pilot(city);
const model = planeModel(g), view = new CityView($('view'), city, model, air, set.light, spec.eye), input = new Input(), sound = new Sound();
let playing = true, state = 'aim', demo = ask.has('demo') || ask.has('photo'), fast = 1, aim = 0, clock = 0, dist = 0, seen = new Set(), stars = 0, note = '', noteUntil = 0, owed = 0, steps = 0, near = [], ctl = { pitch: 0, roll: 0, yaw: 0, brake: 0 }, centred = false, still = 0, brakeKey = 0, climb = 0, next = null, held = 0;
const say = (s, sec = 2.5) => { note = s; noteUntil = performance.now() + sec * 1000; };

// Little kids follow a string of stars, and the air always lifts them back up to it.
const trail = []; let starMeshes = [];
const boost = { at(x, y, z, t) { const w = air.at(x, y, z, t); if (kid && trail[0]) w[1] = Math.max(-0.2, w[1]) + clamp((trail[0].p[1] - y) * 0.5 + 0.6, 0, 3.5); return w; } };
{ const s = new T.Shape(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, r = i % 2 ? 0.45 : 1; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); } const geo = new T.ExtrudeGeometry(s, { depth: 0.25, bevelSize: 0.08, bevelThickness: 0.08 }), mat = new T.MeshStandardMaterial({ color: 0xffc21a, emissive: 0xff9a10, emissiveIntensity: 0.7, roughness: 0.4 }); if (kid) starMeshes = Array.from({ length: 6 }, () => { const m = new T.Mesh(geo, mat); view.s.add(m); return m; }); }
function string() {
  while (trail.length < 6) {
    const last = trail.at(-1) || { p: g.p, h: aim, to: STOPS[1] }; let to = last.to; if (Math.hypot(to.x - last.p[0], to.z - last.p[2]) < 60) to = STOPS[(STOPS.indexOf(to) + 1) % STOPS.length];
    const want = Math.atan2(to.x - last.p[0], -(to.z - last.p[2])), h = last.h + clamp(Math.atan2(Math.sin(want - last.h), Math.cos(want - last.h)), -0.35, 0.35), d = 5 * spec.cruise + 5, x = last.p[0] + Math.sin(h) * d, z = last.p[2] - Math.cos(h) * d;
    trail.push({ p: [x, Math.max(last.p[1] - 4, 190, city.roof(x, z, 12) + 14), z], h, to });
  }
  starMeshes.forEach((m, i) => { const s = trail[i]; m.position.set(...s.p); m.rotation.y += 0.03; m.scale.setScalar((0.5 + 0.5 * spec.eye) * (i ? 0.8 : 1.15)); });
}

// ---- In the hand, in the air, on the ground ----
function hold() { state = 'aim'; clock = 0; dist = 0; seen = new Set(); stars = 0; still = 0; near = []; trail.length = 0; pilot.reset(); aim = air.speed ? -0.35 : 0; held = 0; note = ''; g.t = 0; pose(); }
function pose() { const x = 32 * Math.sin(aim), z = -32 * Math.cos(aim); g.reset([x, TOP - 6, z], aim * 57.2958); g.v = [0, 0, 0]; g.speed = 0; }
function toss() { const wind = air.at(...g.p, 0), v = spec.cruise * 1.25; g.reset(g.p, aim * 57.2958, v, 0.3); g.v = g.v.map((x, i) => x + wind[i]); state = 'fly'; centred = false; say(kid ? 'Wheee!' : 'Away it goes', 1.6); }
function done(why) {
  if (demo || kid) { say(kid ? 'Again!' : why, 2); return hold(); }
  state = 'down'; const k = `${set.plane}-${set.wind}`, record = dist > (best[k] || 0); if (record) { best[k] = Math.round(dist); save(); }
  note = `${why}. ${(dist / 1000).toFixed(2)} km, ${Math.floor(clock / 60)}:${String(Math.floor(clock % 60)).padStart(2, '0')} in the air${record ? ', your best yet' : ''}. ${input.ready ? 'Space or restart switch' : 'Space'} to throw again`; noteUntil = Infinity;
}

function control(dt) {
  const s = input.stick, key = c => (input.keys.has(c) ? 1 : 0), turn = expo(s.ail, 0.6), pull = expo(s.ele, 0.6), rud = input.ready ? expo(s.rud, 0.5) : key('KeyE') - key('KeyQ');
  brakeKey += clamp(key('KeyB') - brakeKey, -dt * 3, dt * 3); const thr = input.ready ? 1 - s.thr : 0, // throttle forward is a clean wing, back is full spoiler
    brake = kid ? 0 : Math.max(brakeKey, thr < 0.04 ? 0 : thr);
  if (state === 'aim') {
    held += dt; if (demo ? held > 2.2 : false) toss(); if (!demo) { aim += turn * dt * 1.2; if (Math.abs(s.ele) < 0.25) centred = true; if (centred && s.ele < -0.6) toss(); }
    return { pitch: pull, roll: turn, yaw: rud, brake };
  }
  if (!centred && Math.abs(s.ele) < 0.2) centred = true; const el = centred ? pull : 0; // the push that threw it is not a dive
  const go = demo ? pilot.guide(g, next ? [next.x, 0, next.z] : [0, 0, 0], dt) : kid ? clamp(pilot.guide(g, trail[0]?.p || g.p, dt, 0.5) * (1 - Math.abs(turn)) + turn * 0.6, -0.6, 0.6) : 0;
  if (demo || kid) return { ...pilot.hold(g, { bank: go }), brake: 0 };
  if (level === 'easy') { const c = pilot.hold(g, { bank: turn * 0.8, fast: el < 0 ? 1 - 0.7 * el : 1 - 0.2 * el }); return { ...c, yaw: clamp(c.yaw + rud, -1, 1), brake }; }
  return { pitch: el, roll: turn, yaw: hasRudder(spec) ? rud : 0, brake };
}

function step() {
  if (steps++ % 16 === 0) near = city.near(g.p, 3 + g.span);
  const y = g.p[1]; g.step(ctl, { air: boost, shapes: near, floor: y < 6 ? city.floor : null }); clock += DT; dist += Math.hypot(g.v[0], g.v[2]) * DT; climb += (g.v[1] - climb) * DT * 1.6;
  if (y < 0.4 && !onLand(g.p[0], g.p[2])) return done('Splash');
  still = g.touch && Math.hypot(...g.v) < 0.7 ? still + DT : 0; if (still > 0.8) done(y > 8 ? 'Landed on a roof' : 'Landed');
}
function visit() {
  for (const s of STOPS) if (!seen.has(s.id) && Math.hypot(g.p[0] - s.x, g.p[2] - s.z) < s.r) { seen.add(s.id); say(`${s.name}!`, 3); sound.chime([523, 659, 784, 1047], set.volume / 100); }
  next = null; let d = Infinity; for (const s of STOPS) { const e = Math.hypot(g.p[0] - s.x, g.p[2] - s.z); if (!seen.has(s.id) && e < d) { d = e; next = s; } }
  if (kid) { string(); const s = trail[0], q = g.p.map((x, i) => s.p[i] - x), f = [Math.sin(s.h), 0, -Math.cos(s.h)]; if (Math.hypot(...q) < 4 + 2 * spec.eye) { trail.shift(); stars++; sound.chime([[523, 659], [587, 740], [659, 880], [784, 1047]][stars % 4], set.volume / 100); if (stars % 4 === 1) say(['Yay!', 'Great!', 'Super!', 'Wow!'][Math.floor(stars / 4) % 4], 1.4); } else if (q[0] * f[0] + q[2] * f[2] < -3) trail.shift(); string(); }
}

// ---- Map: a window on the island that moves with you ----
const MAP = { x0: -2400, z0: -6600, w: 5400, h: 12400, k: 0.33 }, base = document.createElement('canvas'); base.width = MAP.w * MAP.k; base.height = MAP.h * MAP.k;
{ const c = base.getContext('2d'); c.scale(MAP.k, MAP.k); c.translate(-MAP.x0, -MAP.z0); c.fillStyle = '#33586a'; c.fillRect(MAP.x0, MAP.z0, MAP.w, MAP.h); c.fillStyle = '#2b2f31'; c.beginPath(); SHORE.forEach(p => c.lineTo(...p)); c.fill(); c.fillStyle = '#4f6b3a'; for (const { area: [a, b, d, e] } of PARKS) c.fillRect(a, d, b - a, e - d);
  for (const b of city.blocks) { const v = Math.min(1, b.y1 / 260); c.fillStyle = `rgb(${80 + 150 * v},${84 + 130 * v},${88 + 100 * v})`; c.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d); } }
function chart() {
  const c = $('map').getContext('2d'), W = 400, m = W / 1500, X = x => W / 2 + (x - g.p[0]) * m, Z = z => W / 2 + (z - g.p[2]) * m; c.fillStyle = '#33586a'; c.fillRect(0, 0, W, W); c.drawImage(base, X(MAP.x0), Z(MAP.z0), MAP.w * m, MAP.h * m);
  c.strokeStyle = '#ffc24a'; c.lineWidth = 3; c.setLineDash([5, 5]); for (const w of WARM) { const [x, z] = air.column(w, g.p[1]); c.beginPath(); c.arc(X(x), Z(z), w.r * m, 0, 7); c.stroke(); } c.setLineDash([]);
  for (const s of STOPS) { const x = clamp(X(s.x), 12, W - 12), z = clamp(Z(s.z), 12, W - 12); c.fillStyle = seen.has(s.id) ? '#46d08a' : s === next ? '#ffd23c' : '#fff'; c.beginPath(); c.arc(x, z, s === next ? 9 : 6, 0, 7); c.fill(); }
  c.save(); c.translate(W / 2, W / 2); c.rotate(g.heading); c.beginPath(); c.moveTo(0, -17); c.lineTo(11, 13); c.lineTo(0, 7); c.lineTo(-11, 13); c.closePath(); c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 3; c.fill(); c.stroke(); c.restore();
}

function hud() {
  text($('score'), kid ? `⭐ ${stars}` : `${seen.size}/${STOPS.length} places`); text($('time'), kid ? '' : `${(dist / 1000).toFixed(2)} km`); text($('mode'), demo ? 'flying itself' : LEVELS[level].name.toLowerCase());
  text($('high'), String(Math.max(0, Math.round(g.p[1])))); text($('speed'), String(Math.round(g.speed * 3.6))); text($('next'), next && !kid ? next.name : '');
  const v = clamp(climb / 3, -1, 1), bar = $('lift').firstElementChild; bar.style.cssText = `height:${Math.abs(v) * 60}px;${v > 0 ? 'bottom' : 'top'}:60px;background:${v > 0 ? '#ffc24a' : '#6fa8ff'}`; text($('rate'), `${climb > 0 ? '+' : climb < -0.05 ? '−' : ''}${Math.abs(climb).toFixed(1)} m/s`); $('lift').hidden = kid;
  const to = kid ? trail[0]?.p : next && [next.x, Math.min(g.p[1], 220), next.z], m = $('mark'); m.hidden = !to || state === 'down'; if (to) { const at = view.locate(to); m.style.transform = `translate(${at.x}px,${at.y}px)`; m.style.setProperty('--a', `${at.angle}rad`); m.classList.toggle('off', at.off); text(m.lastElementChild, kid ? '' : `${Math.round(Math.hypot(to[0] - g.p[0], to[2] - g.p[2]))} m`); }
  const w = air.at(...g.p, g.t), cam = Math.atan2(-view.cam.matrixWorld.elements[8], view.cam.matrixWorld.elements[10]); $('arrow').setAttribute('transform', `rotate(${(Math.atan2(w[0], -w[2]) - cam) * 57.2958 + 180})`); text($('windsay'), `Wind ${Math.round(Math.hypot(w[0], w[2]) * 3.6)} km/h`);
  const throwIt = input.ready ? 'Right stick sideways to aim, forward to throw' : 'Left and right to aim, up arrow to throw';
  text($('msg'), performance.now() < noteUntil ? note : state === 'aim' && !demo ? (kid ? (input.ready ? 'Push the right stick forward to throw' : 'Press the up arrow to throw') : ctl.brake > 0.3 ? 'Spoilers are out. Throttle forward for a clean wing' : throwIt) : state === 'fly' && g.stall > 0.6 && !kid ? 'Stalling: let the nose drop' : '');
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1); last = now; if (input.poll(dt)) hold();
  if (playing) {
    ctl = control(dt);
    if (state === 'aim') { const s = g.set; pose(); g.set = { pitch: s.pitch + (ctl.pitch + g.trim - s.pitch) * 0.2, roll: s.roll + (ctl.roll - s.roll) * 0.2, yaw: s.yaw + (ctl.yaw - s.yaw) * 0.2, brake: s.brake + (ctl.brake - s.brake) * 0.2 }; g.t += dt; }
    else if (state === 'fly') { owed = Math.min(owed + dt * fast, 0.1 * fast); while (owed >= DT && state === 'fly') { step(); owed -= DT; } visit(); } else g.t += dt;
  }
  if (!next) visit();
  view.frame(g, { view: ask.has('photo') ? 'photo' : set.view, dt: playing ? dt : 0, gone: seen, next }); hud(); if (set.map) chart();
  const v = state === 'fly' ? g.speed / spec.cruise : 0, breeze = air.speed / 6; sound.update({ wind: { level: 0.1 + 0.22 * breeze + 0.16 * Math.min(2.2, v * v), tone: 260 + 200 * v + 30 * spec.cruise }, props: { level: 0.4 * g.set.brake * Math.min(1.5, v * v), tone: 330 }, water: { level: 0.05, tone: 240 }, road: { level: 0.09 * clamp(1.2 - g.p[1] / 300, 0.25, 1), tone: 170 } }, playing ? set.volume / 100 : 0);
  if (playing && state === 'fly' && set.volume) sound.vario(climb, dt);
  if (!playing) text($('radio'), input.ready ? 'NX7 connected and calibrated.' : input.pad ? 'Radio connected, but not calibrated yet. Run radio setup.' : 'No radio yet. The keyboard works too.');
  requestAnimationFrame(frame);
}

// ---- Menu and keys ----
function pause(p) { playing = !p; $('menu').hidden = !p; $('hud').hidden = p; last = performance.now(); if (!p) { sound.start(); document.activeElement?.blur(); } }
const cycle = (o, k) => { const n = Object.keys(o); return n[(n.indexOf(k) + 1) % n.length]; }, look = () => { set.view = cycle(VIEWS, set.view); save(); text($('c-view'), VIEWS[set.view]); }, hurry = () => { fast = { 1: 2, 2: 4, 4: 1 }[fast]; text($('c-fast'), `Time ${fast}×`); };
const reload = () => { save(); location.search = ''; if (!location.search) location.reload(); }, swap = () => { set.plane = cycle(PLANES, set.plane); reload(); };
{ const F = $('settings').elements, fill = (el, o, v) => { el.replaceChildren(...Object.entries(o).map(([k, x]) => new Option(x.name, k))); el.value = v; };
  fill(F.plane, PLANES, set.plane); fill(F.level, LEVELS, level); fill(F.wind, WINDS, set.wind); fill(F.light, LIGHTS, set.light); text($('about'), spec.note); F.wind.disabled = kid;
  for (const k of ['plane', 'wind', 'light']) F[k].onchange = () => { set[k] = F[k].value; reload(); }; F.level.onchange = () => { setLevel(F.level.value); reload(); };
  const out = F.volume.parentElement.querySelector('output'), show = () => { out.textContent = `${set.volume}%`; }; F.volume.value = set.volume; show(); F.volume.oninput = () => { set.volume = Number(F.volume.value); show(); save(); }; $('settings').onsubmit = e => e.preventDefault();
  const how = [['Throw', 'Right stick forward, or up arrow'], ['Turn', 'Right stick sideways, or left and right arrows'], ['Nose up, down', 'Right stick back and forward, or down and up arrows'], ['Throttle, forward', 'Clean wing'], ['Throttle, back', 'Spoilers out, for the most drag. On the keyboard, hold B'], ['Rudder', hasRudder(spec) ? 'Left stick sideways, or Q and E' : 'Paper has none. Bank to turn']];
  $('how').replaceChildren(...how.flatMap(([a, b]) => [Object.assign(document.createElement('dt'), { textContent: a }), Object.assign(document.createElement('dd'), { textContent: b })])); }
$('go').onclick = () => { demo = false; pause(false); }; $('again').onclick = () => { demo = false; hold(); pause(false); }; $('demo').onclick = () => { demo = true; hold(); pause(false); }; $('options').onclick = () => pause(true); $('tomenu').onclick = () => { location.href = '../'; };
for (const [id, f] of [['look', look], ['fast', hurry], ['swap', swap]]) $(id).onclick = e => { f(); e.currentTarget?.blur(); };
addEventListener('pointerdown', () => sound.start()); addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return; sound.start(); if (e.code === 'Escape') return pause(playing); if (!playing) return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); if (e.repeat) return;
  if (e.code === 'Space' || e.code === 'KeyR') hold(); if (e.code === 'KeyC') look(); if (e.code === 'KeyF') hurry(); if (e.code === 'KeyP') swap(); if (e.code === 'KeyM') { set.map = !set.map; save(); $('hud').classList.toggle('nomap', !set.map); }
});
document.body.classList.toggle('kid', kid); $('hud').classList.toggle('nomap', !set.map); text($('c-view'), VIEWS[set.view] || VIEWS[set.view = 'chase']); text($('c-fast'), 'Time 1×'); text($('c-plane'), spec.name);
hold(); $('loading').hidden = true; $('hud').hidden = false; try { sound.start(); } catch { /* waits for a key or click */ }
last = performance.now(); requestAnimationFrame(frame);
