import { Calibrator, RoleLearner, readRoles, applyProfile, assess, loadProfile, saveProfile, findPad, CONTROLS, LABEL, ROLES } from '../src/radio.js';

const $ = id => document.getElementById(id);
const text = (el, s) => { if (el.textContent !== s) el.textContent = s; };
const el = (tag, cls, s) => { const e = document.createElement(tag); if (cls) e.className = cls; if (s != null) e.textContent = s; return e; };

const STEPS = ['wiggle', 'neutral', 'thr', 'ail', 'ele', 'rud', 'sweep', 'settle'];
const COPY = {
  wiggle: ['Circle both sticks', 'Take each stick all the way around its edge a couple of times. This also wakes up the browser connection.'],
  neutral: ['Center everything, throttle at the bottom', 'Let the sprung sticks center themselves, pull the throttle all the way down, then press the button.', 'Sticks are centered'],
  thr: ['Throttle: push to full', 'Move only the throttle, and hold it at the top for a moment.'],
  ail: ['Aileron: hold full right', 'Move only the aileron stick to the right and hold.'],
  ele: ['Elevator: pull full back', 'Pull toward you, as if to climb, and hold.'],
  rud: ['Rudder: hold full right', 'Move only the rudder stick to the right and hold.'],
  sweep: ['Reach every corner', 'Take both sticks slowly around their full travel, touching all the stops. This records the true end points.', 'I reached every edge'],
  settle: ['Hands off', 'Throttle at the bottom, let go of the other sticks and leave the radio still for two seconds.'],
};

let pad = null, blocked = false, cal = null, profile = null, learn = null, queue = [];
let lo = [], hi = [], stamps = [], lastStamp = 0, bestHz = 0, trail = { left: [], right: [] }, shown = '';

function connect(p) {
  pad = p; lo = p.axes.map(() => Infinity); hi = p.axes.map(() => -Infinity);
  stamps = []; bestHz = 0; learn = null; queue = [];
  profile = loadProfile(p.id);
  if (profile && profile.axes !== p.axes.length) profile = null;
  cal = profile ? null : new Calibrator(p.axes.length);
  buildRaw(); shown = '';
}

// Input is polled on a timer rather than per frame so fast updates are not missed.
function poll() {
  let p = null;
  try { p = findPad(pad); } catch { blocked = true; }
  if (!p) { if (pad) { pad = null; cal = null; learn = null; shown = ''; } return; }
  if (!pad || p.id !== pad.id || p.index !== pad.index) connect(p);
  pad = p;
  const t = performance.now(), axes = [...p.axes], btn = p.buttons.map(b => b.pressed);
  if (p.timestamp !== lastStamp) { lastStamp = p.timestamp; stamps.push(t); }
  while (stamps.length && t - stamps[0] > 1000) stamps.shift();
  bestHz = Math.max(bestHz, stamps.length);
  axes.forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); });
  if (cal) {
    cal.sample(axes, t);
    if (cal.step === 'done') {
      const roles = loadProfile(p.id)?.roles; // switches survive a stick recalibration
      profile = { ...cal.profile, ...(roles && { roles }) }; cal = null; saveProfile(p.id, profile);
      if (!roles) askRoles(ROLES);
    }
  }
  if (learn) {
    learn.sample(axes, btn, t);
    if (learn.result) {
      profile.roles = { ...profile.roles, [learn.role.id]: learn.result };
      saveProfile(p.id, profile); nextRole();
    }
  }
}

function askRoles(roles) { queue = [...roles]; nextRole(); }
function nextRole() {
  const role = queue.shift();
  learn = role ? new RoleLearner(role, profile, [...pad.axes], pad.buttons.map(b => b.pressed)) : null;
  shown = '';
}
function clearRole(id) {
  const { [id]: _, ...rest } = profile.roles || {};
  profile.roles = rest; saveProfile(pad.id, profile);
}

function rolePrompt() {
  const { role, source, spot } = learn, label = spot[1];
  if (role.id === 'restart') return source && spot[0] === 'off'
    ? ['Now let go', 'If it is a switch, flip it back.'] : [role.ask, 'Hold it in, or flip it, for a second. A spring-loaded button works best.'];
  if (!source) return [role.ask, `Flip it to ${label.toUpperCase()} and leave it there.`];
  return [`${role.name}: now ${label.toLowerCase()}`, `Move the same switch to ${label.toUpperCase()} and leave it there.`];
}

function guide() {
  const key = blocked ? 'blocked' : !pad ? 'none' : cal ? cal.step : learn ? `role ${learn.role.id} ${learn.spot[0]}` : 'done';
  const btn = $('next');
  if (key !== shown) {
    shown = key;
    const st = $('status');
    st.classList.toggle('on', !!pad);
    text(st.lastElementChild, pad ? 'Radio connected' : 'No radio found');
    $('checks').replaceChildren(); $('again').hidden = !(profile || (cal && cal.step !== 'wiggle'));
    $('switches').hidden = !profile || !!cal || !pad;
    const at = STEPS.indexOf(key === 'home' ? CONTROLS.find(c => !cal.map[c]) || 'sweep' : key);
    $('progress').replaceChildren(...STEPS.map((_, i) => el('li', key === 'done' || key.startsWith('role') || i < at ? 'done' : i === at ? 'now' : '')));
    let c = learn && pad ? rolePrompt() : COPY[key];
    $('skip').hidden = $('stop').hidden = !(learn && pad); $('two').hidden = !(learn?.canSkipMid && pad);
    if (key === 'blocked') c = ['This browser is blocking controllers', 'Open this page directly in Chrome at http://localhost:8080/tester/ instead of inside another page.'];
    if (key === 'none') c = ['Plug in the NX7', 'On the radio open System Settings, then USB Settings, and set Mode to Game Controller. Connect it with a USB cable that carries data, then move a stick all the way around.'];
    if (key === 'home') c = ['Back to center', 'Release the sticks and bring the throttle down.'];
    if (key === 'done') {
      const checks = assess(profile), bad = checks.filter(x => x.level === 'warn').length;
      c = [bad ? 'Calibrated, with something to check' : 'Your radio is ready', 'Saved in this browser. Move the sticks and confirm each one matches the picture.'];
      $('checks').replaceChildren(...checks.map(x => { const li = el('li', x.level); li.append(el('b', '', x.title), el('span', '', x.detail)); return li; }));
    }
    text($('say'), c[0]); text($('how'), c[1]);
    btn.hidden = !c[2]; text(btn, c[2] || '');
  }
  btn.disabled = key === 'sweep' && !cal.sweepReady;
  let hint = '';
  if (key === 'none') hint = 'Still nothing? Click this page once, try another cable, and check the radio is not in Internal Storage mode.';
  if (key === 'wiggle') hint = `${Math.min(4, cal.travelled)} of 4 stick directions seen`;
  if (key === 'sweep' && !cal.sweepReady) hint = 'Not every stick has reached both ends yet.';
  if (learn && pad) hint = learn.clash && !learn.source
    ? `That one is already your ${ROLES.find(r => r.id === learn.clash).name.toLowerCase()} switch. Try another, or skip this.`
    : learn.source ? `Got it: ${learn.source.type} ${learn.source.index}` : 'Nothing happening when you flip it? Assign that switch to a channel on the radio, or skip it.';
  text($('hint'), hint);
}

function gimbal(id, x, y, live) {
  const cv = $(id), d = devicePixelRatio || 1, w = Math.round(cv.clientWidth * d);
  if (cv.width !== w) cv.width = cv.height = w;
  const g = cv.getContext('2d'), c = w / 2, R = w * 0.33, px = c + x * R, py = c - y * R;
  g.clearRect(0, 0, w, w);
  g.fillStyle = '#0d0f10'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill();
  g.fillStyle = '#24292c'; g.beginPath(); g.arc(c, c, c * 0.93, 0, 7); g.fill();
  g.fillStyle = '#15181a'; g.beginPath(); g.roundRect(c - R * 1.12, c - R * 1.12, R * 2.24, R * 2.24, R * 0.2); g.fill();
  g.strokeStyle = '#4a5257'; g.lineWidth = d;
  g.beginPath(); g.moveTo(c - R, c); g.lineTo(c + R, c); g.moveTo(c, c - R); g.lineTo(c, c + R); g.stroke();
  const tr = trail[id];
  if (live) { tr.push([x, y]); if (tr.length > 240) tr.shift(); } else tr.length = 0;
  g.fillStyle = 'rgba(232,37,26,.55)';
  for (const [a, b] of tr) g.fillRect(c + a * R - d, c - b * R - d, 2 * d, 2 * d);
  g.strokeStyle = live ? '#8d979d' : '#4a5257'; g.lineCap = 'round'; g.lineWidth = w * 0.045;
  g.beginPath(); g.moveTo(c, c); g.lineTo(px, py); g.stroke();
  g.fillStyle = live ? '#d5dbe0' : '#5d666c'; g.beginPath(); g.arc(px, py, w * 0.065, 0, 7); g.fill();
  g.fillStyle = live ? '#f3f5f6' : '#737d83'; g.beginPath(); g.arc(px - w * 0.012, py - w * 0.012, w * 0.042, 0, 7); g.fill();
}

function buildRaw() {
  $('axes').replaceChildren(...pad.axes.map((_, i) => {
    const r = el('div', 'ax'), bar = el('div', 'bar');
    bar.append(document.createElement('u'), document.createElement('s'));
    r.append(el('span', '', `Axis ${i}`), bar, el('output')); return r;
  }));
  $('buttons').replaceChildren(...pad.buttons.map((_, i) => el('span', '', String(i))));
}

function drawRaw() {
  $('copy').disabled = !pad;
  if (!pad) { text($('padline'), 'Nothing yet.'); $('axes').replaceChildren(); $('buttons').replaceChildren(); return; }
  text($('padline'), `${pad.id}. ${pad.axes.length} axes, ${pad.buttons.length} buttons, up to ${bestHz} updates a second while moving. The shaded part of each bar is the range seen so far.`);
  const role = {};
  if (profile) {
    for (const c of CONTROLS) role[profile.controls[c].axis] = LABEL[c];
    for (const x of ROLES) { const s = profile.roles?.[x.id]; if (s?.type === 'axis') role[s.index] = x.name; }
  }
  const pc = v => `${(v + 1) * 50}%`;
  [...$('axes').children].forEach((r, i) => {
    const [name, bar, out] = r.children, [seen, mark] = bar.children;
    text(name, role[i] ? `${i}: ${role[i]}` : `Axis ${i}`);
    seen.style.left = pc(lo[i]); seen.style.right = `${(1 - hi[i]) * 50}%`; mark.style.left = pc(pad.axes[i]);
    text(out, pad.axes[i].toFixed(3));
  });
  [...$('buttons').children].forEach((b, i) => b.classList.toggle('on', pad.buttons[i].pressed));
}

function buildRoles() {
  $('roles').replaceChildren(...ROLES.map(role => {
    const row = el('div', 'role'), set = el('button', '', 'Set'), clear = el('button', '', 'Clear');
    set.onclick = () => { if (pad && profile && !cal) { askRoles([role]); scrollTo({ top: 0, behavior: 'smooth' }); } };
    clear.onclick = () => { if (pad && profile) clearRole(role.id); };
    row.append(el('b', '', role.name), el('output'), set, clear);
    return row;
  }));
  $('all').onclick = () => { if (pad && profile && !cal) { askRoles(ROLES); scrollTo({ top: 0, behavior: 'smooth' }); } };
}

function drawRoles() {
  if (!pad || !profile) return;
  const now = readRoles(profile, [...pad.axes], pad.buttons.map(b => b.pressed));
  ROLES.forEach((role, i) => {
    const [, out, set, clear] = $('roles').children[i].children, has = !!profile.roles?.[role.id];
    text(out, !has ? 'Not set' : role.spots.find(s => s[0] === now[role.id])?.[1] || 'Flip it once to wake it');
    out.classList.toggle('on', has); text(set, has ? 'Change' : 'Set'); clear.hidden = !has;
  });
}

function frame() {
  guide();
  const v = pad && profile && !cal ? applyProfile(profile, [...pad.axes]) : null;
  gimbal('left', v ? v.rud : 0, v ? v.thr * 2 - 1 : -1, !!v);
  gimbal('right', v ? v.ail : 0, v ? -v.ele : 0, !!v); // stick back = down on screen
  for (const c of CONTROLS) text($(`v-${c}`), v ? `${Math.round(v[c] * 100)}%` : '–');
  drawRaw(); drawRoles();
  requestAnimationFrame(frame);
}

$('next').onclick = () => cal?.confirm();
$('again').onclick = () => { if (pad) { cal = new Calibrator(pad.axes.length); profile = null; learn = null; queue = []; shown = ''; } };
$('skip').onclick = () => nextRole();
$('two').onclick = () => { learn?.skipMid(); };
$('stop').onclick = () => { queue = []; nextRole(); };
$('copy').onclick = async () => {
  if (!pad) return;
  const report = JSON.stringify({
    id: pad.id, mapping: pad.mapping, axes: pad.axes.length, buttons: pad.buttons.length, updatesPerSecond: bestHz,
    seen: lo.map((l, i) => [+l.toFixed(3), +hi[i].toFixed(3)]), profile, checks: profile ? assess(profile) : null, browser: navigator.userAgent,
  }, null, 1);
  $('report').value = report;
  try { await navigator.clipboard.writeText(report); text($('copied'), 'Copied. Paste it to Claude.'); }
  catch { $('report').hidden = false; $('report').select(); text($('copied'), 'Press Cmd+C to copy.'); }
};

buildRoles();
setInterval(poll, 4);
requestAnimationFrame(frame);
