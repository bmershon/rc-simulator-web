import { applyProfile, loadProfile, readRoles, findPad } from '../src/radio.js';
import { rotate } from '../src/rigid.js';
import { Race, nearby } from '../src/race.js';
import { Drone, DT } from '../src/fpv/drone.js';
import { buildCourse, START, respawn } from '../src/fpv/course.js';
import { Autopilot } from '../src/fpv/autopilot.js';
import { Scene } from './scene.js';
import { Sound } from './sound.js';
import { MiniMap } from './map.js';
import { LEVELS, getLevel, setLevel } from '../shared/level.js';

const $ = id => document.getElementById(id);
const text = (el, s) => { if (el.textContent !== s) el.textContent = s; };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

const ask = new URLSearchParams(location.search);
const KEY = 'rc-simulator-web.fpv.v2';
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const set = { mode: 'acro', rates: 'standard', tilt: 25, fov: 95, limit: 100, volume: 50, view: 'fpv', map: true, ...saved.set };
if (!saved.lens && set.fov === 110) set.fov = 95; // the first default was too wide; move it once
const best = { ...saved.best };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ set, best, lens: 1 })); } catch { /* private window */ } };

const course = buildCourse(), drone = new Drone(), race = new Race(course.gates), pilot = new Autopilot(course.path, 10);
let level = getLevel(), stars = 0;
const scene = new Scene($('view'), course), sound = new Sound(), map = new MiniMap($('map'), course);

// menu, wait (hold until throttle is low, then raised), fly, crash
let state = 'menu', demo = false, primed = false, spot = START, clock = 0, crashAt = 0, bad = false;
let note = '', noteUntil = 0, usedMode = '', restartWas = null;

// ---- Input ----
let pad = null, profile = null;
const keys = new Set(); let keyThr = 0;
const stick = { thr: 0, ail: 0, ele: 0, rud: 0 };
let roles = {};
function poll() {
  let p = null;
  try { p = findPad(pad); } catch { /* the browser blocks controllers here */ }
  if (p && (!pad || p.id !== pad.id || p.index !== pad.index)) {
    profile = loadProfile(p.id);
    if (profile && profile.axes !== p.axes.length) profile = null;
  }
  if (!p && pad) { profile = null; roles = {}; if (state !== 'menu' && !demo) menu(); } // unplugged in flight
  pad = p;
  if (!pad || !profile) return;
  const axes = [...pad.axes];
  Object.assign(stick, applyProfile(profile, axes));
  roles = readRoles(profile, axes, pad.buttons.map(b => b.pressed));
  // Act on the flip itself, so a two-way switch works as well as a button.
  if (roles.restart === 'on' && restartWas === 'off' && state !== 'menu') restart();
  if (roles.restart) restartWas = roles.restart;
}
function keyboard(dt) {
  if (pad && profile) return;
  const axis = (a, b) => (keys.has(a) ? 1 : 0) - (keys.has(b) ? 1 : 0), ease = 1 - Math.exp(-dt * 12);
  keyThr = clamp(keyThr + axis('KeyW', 'KeyS') * dt * 0.6, 0, 1);
  stick.thr = keyThr;
  for (const [c, v] of [['ail', axis('ArrowRight', 'ArrowLeft')], ['ele', axis('ArrowDown', 'ArrowUp')], ['rud', axis('KeyD', 'KeyA')]]) stick[c] += (v * 0.6 - stick[c]) * ease;
}

// ---- Flight ----
const RATE_SWITCH = { low: 'soft', mid: 'standard', high: 'race' };
function configure() {
  const auto = demo || level === 'kid', easy = level === 'easy';
  drone.mode = auto ? 'acro' : easy ? 'angle' : roles.mode || set.mode;
  drone.rates = auto ? 'standard' : easy ? 'soft' : RATE_SWITCH[roles.rates] || set.rates;
  drone.throttleLimit = auto ? 1 : set.limit / 100;
}
function say(s, sec = 1.5) { note = s; noteUntil = clock + sec; }
function place(at) { spot = at; drone.reset(at.p, at.heading, at.flying); close = nearby(course.shapes, at.p); steps = 0; state = 'wait'; primed = false; keyThr = 0; }
function restart() { race.reset(); clock = 0; apAt = 0; note = ''; usedMode = ''; stars = 0; pilot.reset(); place(START); if (demo || level === 'kid') joinLine(); }
function joinLine() {
  const at = [0, 1.9, 22], far = p => Math.hypot(...p.map((x, i) => x - at[i]));
  pilot.k = course.path.reduce((b, p, i, P) => (far(p) < far(P[b]) ? i : b), 0); state = 'fly';
}
function begin(asDemo) { demo = asDemo; $('menu').hidden = $('craft').hidden = true; $('hud').hidden = false; sound.start(); showCam(); document.activeElement?.blur(); configure(); restart(); }
function menu() { state = 'menu'; $('menu').hidden = $('craft').hidden = false; $('hud').hidden = true; }

function lapDone(lap) {
  if (demo) return say(`Lap ${lap.toFixed(2)}`, 3);
  const k = usedMode, record = !best[k] || lap < best[k];
  if (record) { best[k] = lap; save(); }
  say(record ? `Lap ${lap.toFixed(2)}, new best` : `Lap ${lap.toFixed(2)}`, 3);
}

let ap = null, apAt = 0, close = [], steps = 0;
function step() {
  clock += DT;
  const kid = level === 'kid' && !demo;
  if ((demo || kid) && clock >= apAt) {
    // Little kids: push forward to fly along the course, sideways and throttle to wiggle about in it.
    if (kid) { pilot.speed = 6 * clamp(-stick.ele * 1.3, 0, 1); pilot.shift = [0.9 * stick.ail, 0.7 * stick.thr]; } else { pilot.speed = 10; pilot.shift = [0, 0]; }
    ap = pilot.sticks(drone); apAt = clock + 0.02;
  }
  const before = [...drone.p];
  drone.armed = state === 'fly';
  if (steps++ % 16 === 0) close = nearby(course.shapes, drone.p);
  drone.step(demo || kid ? ap : stick, close);
  if (state === 'crash') return;
  const hit = race.update(before, drone.p, clock);
  if (hit) {
    stars++; if (kid) say(['Yay!', 'Great!', 'Super!', 'Wow!'][stars % 4]);
    if (hit.lap && !kid) lapDone(hit.lap);
    // A lap flown even partly in self-level counts as a self-level lap.
    if (hit.gate === 0) usedMode = drone.mode;
  }
  if (drone.mode === 'angle') usedMode = 'angle';
  const upside = rotate(drone.q, [0, 1, 0])[1] < 0;
  const lost = Math.hypot(drone.p[0] - 20, drone.p[2]) > 170 || drone.p[1] > 120;
  if ((drone.impact > 5 && !kid) || (drone.touching && upside) || lost) {
    state = 'crash'; crashAt = clock; say(lost ? 'Out of range' : 'Crashed', 1.4);
  }
}

let owed = 0, last = performance.now();
function advance(dt) {
  if (state === 'menu') return;
  configure();
  if (state === 'wait') {
    if (race.began !== null) clock += dt; // a crash costs you time
    if (stick.thr < 0.05) primed = true;
    if (primed && stick.thr > (spot.flying ? drone.hoverStick * 0.9 : 0.05)) { state = 'fly'; drone.reset(spot.p, spot.heading, spot.flying); owed = 0; }
    return;
  }
  owed = Math.min(owed + dt, 0.1);
  while (owed >= DT && state !== 'wait') {
    step(); owed -= DT;
    if (state === 'crash' && clock - crashAt > 1.4) { if (demo || level === 'kid') restart(); else place(respawn(course.gates, race)); }
  }
}

function hud() {
  text($('lap'), level === 'kid' && !demo ? `⭐ ${stars}` : race.time(clock).toFixed(2));
  text($('best'), best[drone.mode] && !demo && level !== 'kid' ? `best ${best[drone.mode].toFixed(2)}` : '');
  text($('gate'), `Gate ${race.next + 1}/${course.gates.length}`);
  text($('mode'), demo ? 'autopilot' : level === 'kid' ? 'little kids' : `${drone.mode === 'angle' ? 'self-level' : 'acro'}, ${{ soft: 'low', standard: 'mid', race: 'high' }[drone.rates]} rates`);
  text($('speed'), String(Math.round(Math.hypot(...drone.v) * 3.6)));
  text($('alt'), Math.max(0, drone.p[1] - 0.035).toFixed(1));
  const g = course.gates[race.next], at = scene.locate(g.at), m = $('mark');
  m.style.transform = `translate(${at.x}px,${at.y}px)`; m.style.setProperty('--a', `${at.angle}rad`); m.classList.toggle('off', at.off);
  text(m.lastElementChild, `${Math.round(Math.hypot(...g.at.map((x, i) => x - drone.p[i])))} m`);
  text($('msg'), state === 'wait' ? (primed ? (spot.flying ? 'Raise the throttle to carry on' : 'Raise the throttle to take off') : 'Throttle all the way down') : clock < noteUntil ? note : level === 'kid' && !demo && !stars ? (pad && profile ? 'Push the right stick forward to fly' : 'Hold the up arrow to fly') : '');
}

// ---- Camera ----
const VIEWS = { fpv: 'FPV camera', chase: 'Chase', far: 'Far chase' };
if (!VIEWS[set.view]) set.view = 'fpv';
let camUntil = 0;
function showCam() {
  camUntil = performance.now() + 4000;
  text($('c-view'), VIEWS[set.view]); text($('c-tilt'), `Tilt ${set.tilt}°`); text($('c-fov'), `Lens ${set.fov}°`);
  $('hud').classList.toggle('nomap', !set.map); $('cross').hidden = set.view !== 'fpv';
}
function camera(what) {
  const names = Object.keys(VIEWS), knob = what.slice(0, -1);
  if (what === 'view') set.view = names[(names.indexOf(set.view) + 1) % names.length];
  else if (what === 'map') set.map = !set.map;
  else {
    const f = $('settings').elements[knob]; // same limits and same setting as the menu slider
    f.value = set[knob] + (what.endsWith('+') ? 5 : -5); f.oninput();
    set.view = 'fpv'; // tilt and lens belong to the FPV camera, so show it
  }
  save(); showCam();
}
$('cam').onclick = e => { const b = e.target.closest('button'); if (b) { camera(b.dataset.do); b.blur(); } };
addEventListener('pointermove', () => { if (state !== 'menu') camUntil = Math.max(camUntil, performance.now() + 2500); });
const CAM_KEYS = { KeyC: 'view', KeyM: 'map', BracketLeft: 'tilt-', BracketRight: 'tilt+', Minus: 'fov-', Equal: 'fov+' };

function status() {
  const ok = pad && profile;
  text($('radio'), ok ? 'NX7 connected and calibrated.' : pad ? 'Radio connected, but not calibrated in this browser yet. Run radio setup first.' : 'No radio yet. Plug it in and move a stick, or use the keyboard. Self-level is much easier on keys.');
  text($('fly'), ok ? 'Fly' : 'Fly with keyboard'); $('setup').classList.toggle('main', !!pad && !ok);
}

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1); last = now;
  poll(); keyboard(dt); advance(dt);
  scene.draw(drone, { tilt: set.tilt, fov: set.fov, view: ask.has('photo') ? 'photo' : state === 'menu' ? 'fpv' : set.view, next: race.next, dt });
  if (state === 'menu') status(); else { hud(); $('cam').classList.toggle('idle', now > camUntil); if (set.map) map.draw(drone.p, rotate(drone.q, [0, 0, -1]), race.next); }
  sound.update(drone, set.volume / 100, state === 'fly' || state === 'crash');
  requestAnimationFrame(frame);
}

// ---- Menu ----
const units = { tilt: '°', fov: '°', limit: '%', volume: '%' };
for (const f of $('settings').elements) {
  if (f.id === 'level') continue;
  const out = f.parentElement.querySelector('output'), show = () => { if (out) out.textContent = f.value + units[f.name]; };
  f.value = set[f.name]; show();
  f.oninput = () => { set[f.name] = f.type === 'range' ? Number(f.value) : f.value; show(); save(); };
}
$('settings').onsubmit = e => e.preventDefault();
$('fly').onclick = () => begin(false);
$('demo').onclick = () => begin(true);
$('tomenu').onclick = () => { location.href = '../'; };
$('options').onclick = menu;
$('level').replaceChildren(...Object.entries(LEVELS).map(([k, l]) => new Option(l.name, k))); $('level').value = level;
$('level').onchange = () => { level = $('level').value; setLevel(level); showLevel(); };
function showLevel() { for (const n of ['mode', 'rates']) $('settings').elements[n].disabled = level !== 'real'; }
showLevel();
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'Escape' && state !== 'menu') menu();
  if (state === 'menu') return;
  keys.add(e.code);
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if (CAM_KEYS[e.code] && (!e.repeat || /[+-]$/.test(CAM_KEYS[e.code]))) camera(CAM_KEYS[e.code]);
  if (e.repeat) return;
  if (e.code === 'Space' || e.code === 'KeyR') restart();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden && state !== 'menu') menu(); });

drone.reset(START.p, START.heading);
if (ask.has('play') || ask.has('photo')) begin(ask.has('photo'));
requestAnimationFrame(frame);
