import { LEVELS, getLevel, setLevel } from '../shared/level.js';
import { Input } from '../shared/input.js';

const $ = id => document.getElementById(id), cards = [...document.querySelectorAll('.card')];
$('levels').append(...Object.entries(LEVELS).map(([k, l]) => {
  const label = document.createElement('label'), input = Object.assign(document.createElement('input'), { type: 'radio', name: 'level', value: k, checked: k === getLevel() });
  input.onchange = () => { setLevel(k); $('note').textContent = l.note; };
  label.append(input, Object.assign(document.createElement('span'), { textContent: l.name })); return label;
}));
$('note').textContent = LEVELS[getLevel()].note;

// Pick with the radio: right stick sideways to choose, forward to start.
const radio = new Input(); let centred = false, at = -1, last = performance.now();
function frame(now) {
  radio.poll((now - last) / 1000); last = now;
  $('radio').textContent = radio.ready ? 'Radio ready. Right stick: sideways to choose, forward to start.' : radio.pad ? 'Your radio needs calibrating first.' : 'Click a picture to start.';
  if (radio.ready) {
    const { ail, ele } = radio.stick;
    if (Math.abs(ail) < 0.25 && Math.abs(ele) < 0.25) centred = true;
    else if (centred && Math.abs(ail) > 0.6) { centred = false; at = at < 0 ? 0 : (at + Math.sign(ail) + cards.length) % cards.length; cards[at].focus({ focusVisible: true }); }
    else if (centred && ele < -0.7 && at >= 0) { centred = false; return cards[at].click(); }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
