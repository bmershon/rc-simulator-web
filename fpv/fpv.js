import { applyProfile, loadProfile, readRoles, findPad } from '../src/radio.js';
import { Drone, DT, rotate } from '../src/fpv/drone.js';
import { buildCourse, Race, START, respawn, nearby } from '../src/fpv/course.js';
import { Autopilot } from '../src/fpv/autopilot.js';
import { Scene } from './scene.js';
import { Sound } from './sound.js';

const $ = id => document.getElementById(id);
const text = (el, s) => { if (el.textContent !== s) el.textContent = s; };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

const KEY = 'rc-simulator-web.fpv.v2';
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const set = { mode: 'acro', rates: 'standard', tilt: 25, fov: 110, limit: 100, volume: 50, ...saved.set };
const best = { ...saved.best };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ set, best })); } catch { /* private window */ } };

const course = buildCourse(), drone = new Drone(), race = new Race(course.gates), pilot = new Autopilot(course.path, 10);
const scene = new Scene($('view'), course), sound = new Sound();

// menu, wait (hold until throttle is low, then raised), fly, crash
let state = 'menu', demo = false, chase = false, primed = false, spot = START, clock = 0, crashAt = 0, bad = false;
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
  drone.mode = demo ? 'acro' : roles.mode || set.mode;
  drone.rates = demo ? 'standard' : RATE_SWITCH[roles.rates] || set.rates;
  drone.throttleLimit = demo ? 1 : set.limit / 100;
}
function say(s, sec = 1.5) { note = s; noteUntil = clock + sec; }
function place(at) { spot = at; drone.reset(at.p, at.heading, at.flying); close = nearby(course.shapes, at.p); steps = 0; state = 'wait'; primed = false; keyThr = 0; }
function restart() { race.reset(); clock = 0; apAt = 0; note = ''; usedMode = ''; pilot.reset(); place(START); if (demo) joinLine(); }
function joinLine() {
  const at = [0, 1.9, 22], far = p => Math.hypot(...p.map((x, i) => x - at[i]));
  pilot.k = course.path.reduce((b, p, i, P) => (far(p) < far(P[b]) ? i : b), 0); state = 'fly';
}
function begin(asDemo) { demo = asDemo; $('menu').hidden = true; $('hud').hidden = false; sound.start(); document.activeElement?.blur(); configure(); restart(); }
function menu() { state = 'menu'; $('menu').hidden = false; $('hud').hidden = true; }

function lapDone(lap) {
  if (demo) return say(`Lap ${lap.toFixed(2)}`, 3);
  const k = usedMode, record = !best[k] || lap < best[k];
  if (record) { best[k] = lap; save(); }
  say(record ? `Lap ${lap.toFixed(2)}, new best` : `Lap ${lap.toFixed(2)}`, 3);
}

let ap = null, apAt = 0, close = [], steps = 0;
function step() {
  clock += DT;
  if (demo && clock >= apAt) { ap = pilot.sticks(drone); apAt = clock + 0.02; }
  const before = [...drone.p];
  drone.armed = state === 'fly';
  if (steps++ % 16 === 0) close = nearby(course.shapes, drone.p);
  drone.step(demo ? ap : stick, close);
  if (state === 'crash') return;
  const hit = race.update(before, drone.p, clock);
  if (hit) {
    if (hit.lap) lapDone(hit.lap);
    // A lap flown even partly in self-level counts as a self-level lap.
    if (hit.gate === 0) usedMode = drone.mode;
  }
  if (drone.mode === 'angle') usedMode = 'angle';
  const upside = rotate(drone.q, [0, 1, 0])[1] < 0;
  const lost = Math.hypot(drone.p[0] - 20, drone.p[2]) > 170 || drone.p[1] > 120;
  if (drone.impact > 5 || (drone.touching && upside) || lost) {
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
    if (state === 'crash' && clock - crashAt > 1.4) { if (demo) restart(); else place(respawn(course.gates, race)); }
  }
}

function hud() {
  text($('lap'), race.time(clock).toFixed(2));
  text($('best'), best[drone.mode] && !demo ? `best ${best[drone.mode].toFixed(2)}` : '');
  text($('gate'), `Gate ${race.next + 1}/${course.gates.length}`);
  text($('mode'), demo ? 'autopilot' : `${drone.mode === 'angle' ? 'self-level' : 'acro'}, ${{ soft: 'low', standard: 'mid', race: 'high' }[drone.rates]} rates`);
  text($('speed'), String(Math.round(Math.hypot(...drone.v) * 3.6)));
  text($('alt'), Math.max(0, drone.p[1] - 0.035).toFixed(1));
  const g = course.gates[race.next], at = scene.locate(g.at), m = $('mark');
  m.style.transform = `translate(${at.x}px,${at.y}px)`; m.style.setProperty('--a', `${at.angle}rad`); m.classList.toggle('off', at.off);
  text(m.lastElementChild, `${Math.round(Math.hypot(...g.at.map((x, i) => x - drone.p[i])))} m`);
  text($('msg'), state === 'wait' ? (primed ? (spot.flying ? 'Raise the throttle to carry on' : 'Raise the throttle to take off') : 'Throttle all the way down') : clock < noteUntil ? note : '');
}

function status() {
  const ok = pad && profile;
  text($('radio'), ok ? 'NX7 connected and calibrated.' : pad ? 'Radio connected, but not calibrated in this browser yet. Run radio setup first.' : 'No radio yet. Plug it in and move a stick, or use the keyboard. Self-level is much easier on keys.');
  text($('fly'), ok ? 'Fly' : 'Fly with keyboard'); $('setup').classList.toggle('main', !!pad && !ok);
}

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1); last = now;
  poll(); keyboard(dt); advance(dt);
  scene.draw(drone, { tilt: set.tilt, fov: set.fov, chase, next: race.next, dt });
  if (state === 'menu') status(); else hud();
  sound.update(drone, set.volume / 100, state === 'fly' || state === 'crash');
  requestAnimationFrame(frame);
}

// ---- Menu ----
const units = { tilt: '°', fov: '°', limit: '%', volume: '%' };
for (const f of $('settings').elements) {
  const out = f.parentElement.querySelector('output'), show = () => { if (out) out.textContent = f.value + units[f.name]; };
  f.value = set[f.name]; show();
  f.oninput = () => { set[f.name] = f.type === 'range' ? Number(f.value) : f.value; show(); save(); };
}
$('settings').onsubmit = e => e.preventDefault();
$('fly').onclick = () => begin(false);
$('demo').onclick = () => begin(true);
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'Escape' && state !== 'menu') menu();
  if (state === 'menu') return;
  keys.add(e.code);
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Space' || e.code === 'KeyR') restart();
  if (e.code === 'KeyC') chase = !chase;
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden && state !== 'menu') menu(); });

drone.reset(START.p, START.heading);
requestAnimationFrame(frame);
