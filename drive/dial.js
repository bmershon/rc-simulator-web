// The boat from above, bow up: where the wind comes from, your sail, your rudder, and a green
// mark where the sail should be. Reading it: put the blue line on the green one.
const NS = 'http://www.w3.org/2000/svg', DEG = Math.PI / 180;

export class Dial {
  constructor(svg, rudderAngle, bestTrim) {
    this.rudderAngle = rudderAngle; this.bestTrim = bestTrim;
    const add = (tag, a, to = svg) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); to.append(e); return e; };
    add('circle', { class: 'face', r: 98 });
    this.wind = add('g', {}); const w = 34 * DEG, x = 96 * Math.sin(w), y = -96 * Math.cos(w);
    add('path', { class: 'no', d: `M0 0 L${-x} ${y} A96 96 0 0 1 ${x} ${y} Z` }, this.wind); // cannot sail in here
    add('path', { class: 'wind', d: 'M0 -56 L-13 -76 L-5 -76 L-5 -95 L5 -95 L5 -76 L13 -76 Z' }, this.wind);
    add('path', { class: 'hull', d: 'M0 -52 C20 -26 20 16 13 42 L-13 42 C-20 16 -20 -26 0 -52 Z' });
    this.want = add('line', { class: 'want', x1: 0, y1: -16 }); this.sail = add('line', { class: 'sail', x1: 0, y1: -16 }); this.rud = add('line', { class: 'rud', x1: 0, y1: 42 });
  }
  /** Returns one short piece of advice. */
  draw(b, auto, radio) {
    const put = (l, a, len, y) => { l.setAttribute('x2', Math.sin(a) * len); l.setAttribute('y2', y + Math.cos(a) * len); };
    const lee = b.from >= 0 ? -1 : 1, best = this.bestTrim(b.off), off = b.off / DEG;
    this.wind.setAttribute('transform', `rotate(${b.from / DEG})`);
    put(this.want, lee * best, 54, -16); put(this.sail, b.boom, 54, -16); put(this.rud, b.steer * this.rudderAngle, 26, 42);
    this.want.style.display = auto ? 'none' : '';
    if (off < 33) return 'Turn away from the wind';
    if (auto) return '';
    const gap = (b.limit - best) / DEG;
    return gap > 11 ? `Pull the sail in: ${radio ? 'throttle down' : 'down arrow'}` : gap < -11 ? `Let the sail out: ${radio ? 'throttle up' : 'up arrow'}` : 'Good sailing!';
  }
}
