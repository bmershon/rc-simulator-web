// Sound for everything, made on the spot. Soft rounded tones, gentle wind and water, and a touch of
// room echo. Loud and shrill parts are filtered off, and nothing starts or stops with a click.
export class Sound {
  start() {
    if (this.c) return this.c.resume();
    const c = this.c = new AudioContext(), node = (k, o = {}) => { const n = c[`create${k}`](); for (const x in o) if (n[x]?.setValueAtTime) n[x].value = o[x]; else n[x] = o[x]; return n; }; this.node = node;
    const squeeze = node('DynamicsCompressor', { threshold: -20, ratio: 4, attack: 0.01, release: 0.25 }), warm = node('BiquadFilter', { type: 'highshelf', frequency: 3200, gain: -9 }); this.out = node('Gain', { gain: 0 }); this.out.connect(warm).connect(squeeze).connect(c.destination);
    const echo = node('Convolver'), wet = node('Gain', { gain: 0.16 }), len = c.sampleRate * 1.3, room = c.createBuffer(2, len, c.sampleRate); for (let k = 0; k < 2; k++) { const d = room.getChannelData(k); let low = 0; for (let i = 0; i < len; i++) { low += ((Math.random() * 2 - 1) - low) * 0.25; d[i] = low * (1 - i / len) ** 3; } } echo.buffer = room; this.send = node('Gain', { gain: 1 }); this.send.connect(echo).connect(wet).connect(this.out);
    // Pink noise: equal strength in every octave, like real wind and water.
    const b = c.createBuffer(2, c.sampleRate * 6, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k), p = [0, 0, 0]; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; p[0] = 0.99765 * p[0] + w * 0.099; p[1] = 0.963 * p[1] + w * 0.2965; p[2] = 0.57 * p[2] + w * 1.0527; d[i] = (p[0] + p[1] + p[2] + w * 0.1848) * 0.16; } const n = 4000; for (let i = 0; i < n; i++) d[i] = d[i] * i / n + d[d.length - n + i] * (1 - i / n); }
    const noise = this.noise = node('BufferSource', { buffer: b, loop: true }); noise.loopEnd = 6 - 4000 / c.sampleRate; noise.start();
    this.hiss = {}; for (const [name, type, Q] of [['wind', 'bandpass', 0.6], ['water', 'lowpass', 0.3], ['road', 'lowpass', 0.5], ['props', 'bandpass', 0.8]]) { const f = node('BiquadFilter', { type, Q, frequency: 400 }), g = node('Gain', { gain: 0 }), sway = node('Oscillator', { frequency: { wind: 0.23, water: 0.6, road: 3.1, props: 5 }[name] }), deep = node('Gain', { gain: 0 }); sway.connect(deep).connect(g.gain); sway.start(); noise.connect(f).connect(g).connect(this.out); if (name !== 'road') g.connect(this.send); this.hiss[name] = { f, g, deep }; }
    // Motor: a few rounded partials, slightly out of tune with each other so it purrs instead of buzzing.
    this.mf = node('BiquadFilter', { type: 'lowpass', frequency: 500, Q: 0.2 }); this.mg = node('Gain', { gain: 0 }); this.mf.connect(this.mg).connect(this.out); this.mg.connect(this.send);
    this.voices = [[1, 0.5, 'sine'], [1.006, 0.35, 'triangle'], [2.003, 0.22, 'sine'], [0.5, 0.35, 'sine'], [2.99, 0.06, 'sine']].map(([m, gain, type]) => { const o = node('Oscillator', { type, frequency: 60 }), g = node('Gain', { gain }); o.connect(g).connect(this.mf); o.start(); return { o, m }; });
  }
  /** motor: { hz, load } wind, water, road, props: { level, tone } levels 0..1 */
  update({ motor = {}, ...air }, volume) {
    if (!this.c) return; const t = this.c.currentTime, to = (p, v, s = 0.08) => p.setTargetAtTime(v, t, s); to(this.out.gain, volume * 0.9, 0.12);
    const { hz = 60, load = 0 } = motor; for (const v of this.voices) to(v.o.frequency, Math.min(900, Math.max(28, hz * v.m)), 0.045); to(this.mf.frequency, 180 + hz * 1.6 + 700 * load, 0.06); to(this.mg.gain, 0.2 * load, 0.07);
    for (const k in this.hiss) { const h = this.hiss[k], { level = 0, tone = 400 } = air[k] || {}; to(h.f.frequency, tone, 0.12); to(h.g.gain, level * 0.55, 0.12); to(h.deep.gain, level * (k === 'road' ? 0.06 : 0.16), 0.2); }
  }
  /** One soft bell note. */
  note(f, when, loud, long = 0.7) {
    const t = this.c.currentTime + when; for (const [m, k, l] of [[1, 1, 1], [2.0, 0.28, 0.55], [3.01, 0.08, 0.3]]) { const o = this.node('Oscillator', { frequency: f * m }), g = this.node('Gain', { gain: 0 }); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud * k, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0004, t + long * l); o.connect(g); g.connect(this.out); g.connect(this.send); o.start(t); o.stop(t + long * l + 0.05); }
  }
  chime(notes, volume) { if (this.c && volume) notes.forEach((f, i) => this.note(f, i * 0.11, 0.16, 0.9)); }
  /** Lift meter: soft notes, higher and quicker the faster you climb. Silent when sinking. */
  vario(climb, dt) {
    if (!this.c || climb < 0.15) { this.wait = 0.2; return; } if ((this.wait = (this.wait ?? 0) - dt) > 0) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21], n = scale[Math.min(9, Math.floor(climb * 2.5))]; this.note(392 * 2 ** (n / 12), 0, 0.09, 0.32); this.wait = Math.max(0.16, 0.62 - 0.14 * climb);
  }
}
