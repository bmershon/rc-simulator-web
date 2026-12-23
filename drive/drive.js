// One page for everything that stays on the ground or the water. Pick with ?v=car, power or sail.
import { Race, nearby } from '../src/race.js';
import { clamp, expo } from '../src/rigid.js';
import { Helper, compass } from '../src/helper.js';
import { Input } from '../shared/input.js';
import { Sound } from '../shared/sound.js';
import { LEVELS, getLevel, setLevel } from '../shared/level.js';
import { MiniMap } from '../fpv/map.js';
import { Dial } from './dial.js';

const $ = id => document.getElementById(id), text = (el, s) => { if (el.textContent !== s) el.textContent = s; };
const DT = 1 / 500, ask = new URLSearchParams(location.search), kind = ['car', 'power', 'sail'].includes(ask.get('v')) ? ask.get('v') : 'car';
const KEY = `rc-simulator-web.${kind}.v1`, VIEWS = { chase: 'Camera: near', far: 'Camera: far', onboard: 'Camera: on board' };
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const set = { weather: 'breeze', volume: 50, view: 'chase', map: true, trim: 'me', ...saved.set }, best = { ...saved.best };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ set, best })); } catch { /* private window */ } };
let level = getLevel();

// ---- What is different about each one ----
const GO = [['Right stick, forward', 'Go'], ['Right stick, back', kind === 'car' ? 'Brake, then reverse' : 'Reverse'], ['Either stick, sideways', 'Steer'], ['Left stick, up', 'Also go'], ['Keyboard', 'Arrow keys']];
const INFO = {
  car: { name: 'RC car', how: GO, hint: 'Push the right stick forward to drive', key: 'Hold the up arrow to drive' },
  power: { name: 'RC speedboat', how: GO, hint: 'Push the right stick forward to go', key: 'Hold the up arrow to go' },
  sail: { name: 'RC sailboat', hint: 'Push a stick sideways to turn', key: 'Left and right arrows turn',
    how: [['Right stick, sideways', 'Rudder: turns the boat'], ['Throttle, up', 'Lets the sail out'], ['Throttle, down', 'Pulls the sail in'], ['While you turn', 'The sail slowly moves itself to suit the new direction'], ['Keyboard', 'Left and right turn. Up lets the sail out, down pulls it in'],
      ['Sail across the wind', 'Let the sail about half way out'], ['Sail with the wind behind', 'Let it right out'], ['Sail toward the wind', 'Pull it in tight and zigzag, about 45° each way. No boat can sail straight at the wind']] },
}[kind];

let body, world, course, view, helper, race, cues = {};
async function build() {
  if (kind === 'car') {
    const [{ buildTrack }, { TrackWorld }, { carModel }] = await Promise.all([import('../src/car/track.js'), import('./worlds.js'), import('./models.js')]);
    course = buildTrack(); view = new TrackWorld($('view'), course, carModel()); helper = new Helper(course, { ahead: 1.2, react: 0.28, gain: 2.2, calm: 0.1 });
  } else {
    const [{ buildLake }, { LakeWorld }, M, { makeWaves, Wind, WEATHER }] = await Promise.all([import('../src/boat/lake.js'), import('./worlds.js'), import('./models.js'), import('../src/boat/water.js')]);
    cues.WEATHER = WEATHER; course = buildLake(kind); const w = WEATHER[set.weather] || WEATHER.breeze, sail = kind === 'sail';
    if (sail) { const m = await import('../src/boat/sail.js'); cues.rig = m.rigFor(w.wind); crew = new ((await import('../src/boat/crew.js')).Crew)(); cues.dial = new Dial($('dial'), m.SAIL.rudderAngle, m.bestTrim); }
    world = { waves: makeWaves(w.waves), wind: new Wind(w), bed: course.bed };
    view = new LakeWorld($('view'), course, sail ? M.sailModel(cues.rig) : M.powerModel(), { ...world, sail });
    helper = new Helper(course, sail ? { ahead: 1.5, react: 0.5, gain: 2, calm: 0.6 } : { ahead: 3, react: 0.45 });
  }
  if (kind === 'car') world = { ground: course.ground };
  await fit(); race = new Race(course.gates);
}
/** The same vehicle, tuned for the level. */
async function fit() {
  const kid = level === 'kid', real = level === 'real', old = body;
  if (kind === 'car') { const { Car } = await import('../src/car/car.js'); body = new Car({ power: kid ? 0.18 : real ? 1 : 0.45, steady: kid ? 1 : real ? 0 : 0.5 }); }
  if (kind === 'power') { const { PowerBoat } = await import('../src/boat/power.js'); body = new PowerBoat({ power: kid ? 0.5 : real ? 1 : 0.7 }); }
  if (kind === 'sail') { const { SailBoat } = await import('../src/boat/sail.js'); body = new SailBoat({ help: kid ? 3 : 0, rig: cues.rig }); }
  cues.power = body.power; if (old) body.t = old.t;
  body.reset(course.start.p, course.start.heading); document.body.classList.toggle('kid', kid);
}

// ---- Play ----
const input = new Input(), sound = new Sound();
let playing = true, demo = ask.has('demo'), clock = 0, note = '', noteUntil = 0, stars = 0, stuck = 0, moved = false, crew = null, map, owed = 0, steps = 0, close = [], ctl = { go: 0, steer: 0 };
function say(s, sec = 1.4) { note = s; noteUntil = performance.now() + sec * 1000; }
function restart() { race.reset(); helper.reset(); crew?.reset(); clock = 0; stars = 0; stuck = 0; moved = false; owed = 0; note = ''; body.reset(course.start.p, course.start.heading); close = nearby(course.shapes, body.p, 1.5); }
function rescue() { // back on the course at the last gate, pointing at the next one
  const g = race.last < 0 ? null : course.gates[race.last];
  if (g) body.reset([g.at[0] + g.n[0] * 1.5, course.ground ? course.ground(g.at[0] + g.n[0] * 1.5, g.at[2] + g.n[2] * 1.5)[0] : 0, g.at[2] + g.n[2] * 1.5], kind === 'sail' && Math.abs(Math.sin(g.h * Math.PI / 360)) < 0.4 ? g.h + 60 : g.h);
  else body.reset(course.start.p, course.start.heading);
  helper.reset(); crew?.reset(); stuck = 0;
}

function control(dt) {
  const s = input.surface, kid = level === 'kid', rate = { low: 0.5, mid: 0.75, high: 1 }[input.roles.rates];
  let { go, steer } = s, sheet;
  if (kind === 'sail' && !demo) {
    const h = input.sail; if (!kid) { go = 0; steer = h.steer; }
    else go = Math.max(go, 0.6); // a little push so it always gets somewhere
    steer = expo(steer, 0.8); sheet = crew.update(dt, { ...h, steer, off: body.off });
  } else steer = expo(steer, 0.55);
  if (kind === 'sail') body.autoTrim = demo || kid || set.trim === 'auto';
  if (kind !== 'sail') body.power = cues.power * (kid ? 1 : rate || 1);
  if (Math.abs(go) > 0.1 || Math.abs(steer) > 0.2) moved = true;
  if (demo) {
    const f = helper.follow(body), v = Math.hypot(body.v[0], body.v[2]);
    if (kind === 'sail') return { go: 0, steer: helper.sail(body, course.gates[race.next], 0), sheet };
    return { steer: f.steer, go: kind === 'car' ? clamp(((level === 'kid' ? 6 : 8.5) / (1 + 1.1 * f.bend) - v) * 0.5, -0.6, 1) : Math.max(0.45, 0.9 - 0.45 * f.bend) };
  }
  // Little kids: hold go and it finds its own way. Push the stick and you are in charge.
  if (kid && go >= 0) steer = clamp(steer + helper.follow(body).steer * (1 - Math.abs(steer)), -1, 1);
  return { go, steer, sheet };
}

function step() {
  if (steps++ % 16 === 0) close = nearby(course.shapes, body.p, 1.5);
  const before = [...body.p]; clock += DT; body.step(ctl, { ...world, shapes: close });
  let hit = race.update(before, body.p, clock);
  if (!hit && level === 'kid') { // any gate counts for a child, not only the next one
    const now = race.next; for (let i = 0; i < course.gates.length && !hit; i++) if (i !== now) { race.next = i; hit = race.update(before, body.p, clock); } if (!hit) race.next = now;
  }
  if (hit) {
    stars++; const k = `${level}${kind === 'car' ? '' : `-${set.weather}`}`;
    if (level === 'kid') { say(['Yay!', 'Great!', 'Super!', 'Wow!', 'Go go go!'][stars % 5]); sound.chime([523, 659, 784, 1047], set.volume / 100); }
    else sound.chime(hit.lap ? [523, 659, 784] : [784], set.volume / 100);
    if (hit.lap && level !== 'kid' && !demo) { const record = !best[k] || hit.lap < best[k]; if (record) { best[k] = hit.lap; save(); } say(`Lap ${hit.lap.toFixed(1)}${record ? ', new best' : ''}`, 3); }
  }
  // Upside down, beached or lost: put it back.
  const slow = Math.hypot(...body.v) < 0.3, over = body.upright < 0.1, off = body.p[0] < course.area[0] || body.p[0] > course.area[1] || body.p[2] < course.area[2] || body.p[2] > course.area[3];
  const trying = Math.abs(ctl.go) > 0.3 || kind === 'sail';
  stuck = off ? 9 : over || (slow && (body.aground || trying) && (level === 'kid' || body.aground)) ? stuck + DT : 0;
  if (stuck > (over ? 1.3 : 2.5)) { say(over ? 'Flipped over' : 'Back on course'); rescue(); }
}

function hud() {
  const kid = level === 'kid';
  text($('lap'), kid ? `⭐ ${stars}` : race.time(clock).toFixed(1));
  const b = best[`${level}${kind === 'car' ? '' : `-${set.weather}`}`]; text($('best'), b && !kid ? `best ${b.toFixed(1)}` : '');
  text($('gate'), `Gate ${race.next + 1}/${course.gates.length}`); text($('mode'), demo ? 'driving itself' : LEVELS[level].name.toLowerCase());
  text($('speed'), String(Math.round(Math.hypot(body.v[0], body.v[2]) * 3.6)));
  const g = course.gates[race.next], at = view.locate([g.at[0], g.at[1] + 0.8, g.at[2]]), m = $('mark');
  m.style.transform = `translate(${at.x}px,${at.y}px)`; m.style.setProperty('--a', `${at.angle}rad`); m.classList.toggle('off', at.off);
  text(m.lastElementChild, `${Math.round(Math.hypot(g.at[0] - body.p[0], g.at[2] - body.p[2]))} m`);
  text($('msg'), performance.now() < noteUntil ? note : !moved && !demo && clock < 60 ? (kind === 'sail' && !kid ? sailHint() : input.ready ? INFO.hint : INFO.key) : '');
  if (world.wind) {
    const w = world.wind.at(body.p[0], body.p[2], body.t), cam = Math.atan2(view.cam.matrixWorld.elements[8] * -1, view.cam.matrixWorld.elements[10]);
    $('arrow').setAttribute('transform', `rotate(${(Math.atan2(w[0], -w[2]) - cam) * 180 / Math.PI + 180})`); text($('windsay'), `Wind ${Math.round(Math.hypot(...w) * 3.6)} km/h`);
  }
  if (kind === 'sail' && !kid) {
    text($('trim'), cues.dial.draw(body, body.autoTrim, input.ready));
  } else text($('trim'), '');
  if (kind === 'sail') $('dial').parentElement.hidden = kid;
}

function sailHint() {
  const mine = set.trim !== 'auto';
  if (!input.ready) return `Left and right arrows turn${mine ? '. Up and down move the sail' : ''}`;
  return `Right stick turns${mine ? '. Throttle moves the sail' : ''}`;
}

function hear() {
  const v = Math.hypot(body.v[0], body.v[2]);
  if (kind === 'car') sound.update({ motor: { hz: 60 + Math.abs(body.roll) * 14, load: 0.12 + Math.abs(ctl.go) * 0.5 }, road: { level: body.grounded ? clamp(v / 16 + body.slide * 0.5, 0, 0.9) : 0, tone: 260 + v * 28 }, wind: { level: clamp(v / 40, 0, 0.3), tone: 500 } }, on());
  if (kind === 'power') sound.update({ motor: { hz: 55 + Math.abs(body.n) * (body.propWet > 0.3 ? 150 : 210), load: 0.1 + Math.abs(body.n) * 0.55 }, water: { level: 0.12 + clamp(v / 14, 0, 0.8) * (body.wet > 0.01 ? 1 : 0.25), tone: 420 + v * 55 }, wind: { level: clamp(v / 45, 0, 0.3), tone: 480 } }, on());
  if (kind === 'sail') sound.update({ water: { level: 0.2 + clamp(v / 5, 0, 0.35), tone: 380 + v * 130 }, wind: { level: 0.12 + world.wind.speed / 30, tone: 420 }, props: { level: body.luff * 0.12, tone: 700 } }, on());
}
const on = () => (playing ? set.volume / 100 : 0);

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1); last = now;
  if (input.poll(dt)) restart();
  if (playing) { ctl = control(dt); owed = Math.min(owed + dt, 0.1); while (owed >= DT) { step(); owed -= DT; } }
  view.frame(body, { view: ask.has('photo') ? 'photo' : set.view, next: race.next, dt: playing ? dt : 0 }); hud(); hear();
  if (set.map) { const a = compass(body.q); map.draw(body.p, [Math.sin(a), 0, -Math.cos(a)], race.next); }
  if (!playing) text($('radio'), input.ready ? 'NX7 connected and calibrated.' : input.pad ? 'Radio connected, but not calibrated yet. Run radio setup.' : 'No radio yet. The arrow keys work too.');
  requestAnimationFrame(frame);
}

// ---- Menu and keys ----
function pause(p) { playing = !p; $('menu').hidden = !p; $('hud').hidden = p; last = performance.now(); if (!p) { sound.start(); document.activeElement?.blur(); } }
function look() { const k = Object.keys(VIEWS); set.view = k[(k.indexOf(set.view) + 1) % k.length]; save(); text($('c-view'), VIEWS[set.view]); }
function form() {
  const F = $('settings').elements, fill = (el, o, v) => { el.replaceChildren(...Object.entries(o).map(([k, x]) => new Option(x.name, k))); el.value = v; };
  fill(F.level, LEVELS, level); F.level.onchange = async () => { level = F.level.value; setLevel(level); demo = false; await fit(); restart(); $('wind').hidden = !world.wind || (kind === 'sail' && level !== 'kid'); };
  $('weather').hidden = kind === 'car'; if (kind !== 'car') { fill(F.weather, cues.WEATHER, set.weather); F.weather.onchange = () => { set.weather = F.weather.value; save(); location.reload(); }; }
  $('sails').hidden = kind !== 'sail'; F.trim.value = set.trim; F.trim.onchange = () => { set.trim = F.trim.value; save(); };
  const out = F.volume.parentElement.querySelector('output'), show = () => { out.textContent = `${set.volume}%`; }; F.volume.value = set.volume; show(); F.volume.oninput = () => { set.volume = Number(F.volume.value); show(); save(); };
  $('settings').onsubmit = e => e.preventDefault();
  $('how').replaceChildren(...INFO.how.flatMap(([a, b]) => [Object.assign(document.createElement('dt'), { textContent: a }), Object.assign(document.createElement('dd'), { textContent: b })]));
}
$('go').onclick = () => { demo = false; pause(false); }; $('again').onclick = () => { demo = false; restart(); pause(false); }; $('demo').onclick = () => { demo = true; restart(); pause(false); };
$('options').onclick = () => pause(true); $('look').onclick = e => { look(); e.currentTarget.blur(); }; $('tomenu').onclick = () => { location.href = '../'; };
addEventListener('pointerdown', () => sound.start()); addEventListener('visibilitychange', () => { if (document.hidden && race) pause(true); });
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || !race) return; sound.start();
  if (e.code === 'Escape') return pause(playing);
  if (!playing) return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Space' || e.code === 'KeyR') restart();
  if (e.code === 'KeyC') look();
  if (e.code === 'KeyM') { set.map = !set.map; save(); $('hud').classList.toggle('nomap', !set.map); }
});

document.title = INFO.name; text($('title'), INFO.name); text($('c-view'), VIEWS[set.view] || VIEWS[set.view = 'chase']);
await build(); form(); $('wind').hidden = !world.wind || (kind === 'sail' && level !== 'kid'); $('helm').hidden = kind !== 'sail' || level === 'kid'; $('hud').classList.toggle('nomap', !set.map);
const [x0, x1, z0, z1] = kind === 'sail' ? [4, 62, -36, 38] : course.area, size = Math.max(x1 - x0, z1 - z0);
map = new MiniMap($('map'), { ...course, buildings: [] }, { x0: (x0 + x1 - size) / 2, z0: (z0 + z1 - size) / 2, size, water: kind !== 'car' && course.bed });
try { sound.start(); } catch { /* waits for a key or click */ }
last = performance.now(); requestAnimationFrame(frame);
