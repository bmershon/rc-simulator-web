// Motor and wind sound. Pilots fly throttle partly by ear, so each motor is its own voice.
export class Sound {
  start() {
    if (this.c) return this.c.resume();
    const c = this.c = new AudioContext(), out = this.out = c.createGain(); out.gain.value = 0;
    const soft = c.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 3200; soft.connect(out).connect(c.destination);
    this.motors = [0, 1, 2, 3].map(i => {
      const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.detune.value = i * 7; g.gain.value = 0;
      o.connect(g).connect(soft); o.start(); return { o, g };
    });
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), a = buf.getChannelData(0);
    for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
    const n = c.createBufferSource(); n.buffer = buf; n.loop = true;
    this.band = c.createBiquadFilter(); this.band.type = 'bandpass'; this.band.Q.value = 0.6;
    this.wind = c.createGain(); this.wind.gain.value = 0;
    n.connect(this.band).connect(this.wind).connect(out); n.start();
  }
  update(d, volume, on) {
    if (!this.c) return;
    const t = this.c.currentTime, v = Math.hypot(...d.v);
    this.out.gain.setTargetAtTime(on ? volume * 0.5 : 0, t, 0.03);
    this.motors.forEach(({ o, g }, i) => { o.frequency.setTargetAtTime(40 + d.n[i] * 1350, t, 0.008); g.gain.setTargetAtTime(0.02 + d.n[i] ** 1.5 * 0.12, t, 0.01); });
    this.band.frequency.setTargetAtTime(350 + v * 45, t, 0.05);
    this.wind.gain.setTargetAtTime(Math.min(0.5, v * v / 1600) + d.washing * 0.12, t, 0.05);
  }
}
