// The hangar. Sizes in metres, weights in kg. The physics and the 3D models both read these numbers,
// so what you see is what flies. Lengths run back from the front: -z is the nose.
// brake = spoilers. ease = share of cruise speed the spoiler and elevator mix aims for. flap.pitch / roll / yaw say what each hinged part answers to.
const box = (name, kg, at, size) => [name, kg, at, size];

export const PLANES = {
  dart: {
    name: 'Paper dart', note: 'A letter-size sheet of card and a paper clip. Fast and steep. Folds at the back steer it. No rudder.', look: 'paper', cruise: 5, ease: 0.88, margin: 0.1, eye: 0.6,
    parts: [box('folded nose', 0.0055, [0, -0.005, -0.09], [0.03, 0.02, 0.12]), box('wings', 0.0045, [0, 0.006, 0.04], [0.19, 0.004, 0.16]), box('paper clip', 0.001, [0, -0.015, -0.1], [0.004, 0.008, 0.03])],
    surfaces: [
      { name: 'wing', le: [0.004, 0, -0.16], chord: [0.28, 0.06], half: 0.108, sweep: 0.22, dihedral: 9, ac: 0.36, rub: 0.017, stall: 0.36,
        flap: { from: 0.14, to: 0.92, frac: 0.17, max: 16, pitch: 0.5, roll: 0.3 }, brake: { from: 0.3, to: 0.66, drag: 0.25 } },
      { name: 'keel', fin: true, le: [0, -0.04, 0.0], chord: [0.1, 0.12], half: 0.04, sweep: 0, ac: 0.4, rub: 0.017 },
    ],
    body: [0.0006, 0.0008, 0.00012], balls: [[0, 0, -0.15], [0.1, 0.015, 0.1], [-0.1, 0.015, 0.1], [0, -0.025, 0.1]], ball: 0.012,
  },
  floater: {
    name: 'Paper floater', note: 'Wide wings and hardly any weight. Slow and gentle, and the wind pushes it around.', look: 'paper', cruise: 3.5, ease: 0.9, margin: 0.09, eye: 0.6,
    parts: [box('folded nose', 0.0042, [0, -0.003, -0.06], [0.16, 0.006, 0.04]), box('wings', 0.0032, [0, 0.006, 0.03], [0.27, 0.004, 0.12])],
    surfaces: [
      { name: 'wing', le: [0.004, 0, -0.085], chord: [0.175, 0.125], half: 0.142, sweep: 0.05, dihedral: 8, ac: 0.3, rub: 0.015, stall: 0.3,
        flap: { from: 0.14, to: 0.94, frac: 0.17, max: 15, pitch: 0.5, roll: 0.38 }, brake: { from: 0.3, to: 0.62, drag: 0.25 } },
      { name: 'keel', fin: true, le: [0, -0.034, -0.02], chord: [0.09, 0.11], half: 0.034, sweep: 0, ac: 0.4, rub: 0.015 },
      { name: 'tips', fin: true, le: [0, 0.02, 0.03], chord: [0.06, 0.05], half: 0.05, sweep: 0.01, rub: 0.015 },
    ],
    body: [0.0006, 0.0008, 0.0001], balls: [[0, 0, -0.075], [0.135, 0.02, 0.06], [-0.135, 0.02, 0.06], [0, -0.024, 0.08]], ball: 0.012,
  },
  foam: {
    name: 'Foam glider', note: 'The toy shop kind with radio gear fitted: ailerons, elevator, rudder and spoilers.', look: 'foam', cruise: 7.6, ease: 0.96, margin: 0.14, eye: 1.9,
    parts: [box('fuselage foam', 0.045, [0, 0, 0.05], [0.05, 0.06, 0.75]), box('battery and receiver', 0.075, [0, -0.01, -0.2], [0.03, 0.03, 0.1]), box('servos', 0.03, [0, 0, 0], [0.12, 0.02, 0.05]), box('wing', 0.07, [0, 0.03, 0.02], [0.92, 0.015, 0.14]), box('tail', 0.014, [0, 0.04, 0.42], [0.3, 0.1, 0.08])],
    surfaces: [
      { name: 'wing', le: [0.02, 0.03, -0.05], chord: [0.18, 0.12], half: 0.455, sweep: 0.035, dihedral: 5, incidence: 2.5, rub: 0.02, thick: 0.1,
        flap: { from: 0.5, to: 0.95, frac: 0.24, max: 16, roll: 1 }, brake: { from: 0.18, to: 0.48, drag: 0.36 } },
      { name: 'tail', le: [0.005, 0.01, 0.37], chord: [0.1, 0.07], half: 0.16, sweep: 0.03, rub: 0.018, thick: 0.07, flap: { from: 0.05, to: 1, frac: 0.38, max: 8, pitch: 1 } },
      { name: 'fin', fin: true, le: [0, 0.02, 0.35], chord: [0.13, 0.08], half: 0.13, sweep: 0.05, rub: 0.018, thick: 0.07, flap: { from: 0, to: 1, frac: 0.4, max: 24, yaw: 1 } },
    ],
    body: [0.02, 0.025, 0.0013], balls: [[0, -0.005, -0.33], [0.46, 0.07, 0.03], [-0.46, 0.07, 0.03], [0, 0, 0.44], [0, -0.03, 0]], ball: 0.02,
  },
  sailplane: {
    name: 'High-aspect glider', note: 'A 3.2 m moulded competition glider. Long thin wings, a flat glide and big spoilers. Plan your turns.', look: 'pro', cruise: 10, ease: 0.95, margin: 0.2, eye: 4.4,
    parts: [box('pod, battery, receiver', 0.62, [0, -0.01, -0.36], [0.06, 0.06, 0.3]), box('boom', 0.12, [0, 0, 0.45], [0.02, 0.02, 1]), box('wing', 0.82, [0, 0.05, 0.03], [2.7, 0.02, 0.16]), box('tail', 0.07, [0, 0.06, 0.95], [0.5, 0.15, 0.09])],
    surfaces: [
      { name: 'wing', le: [0.02, 0.045, -0.06], chord: [0.215, 0.1], half: 1.58, sweep: 0.055, dihedral: 5, incidence: 2, rub: 0.0105, thick: 0.08, stall: 0.2,
        flap: { from: 0.52, to: 0.97, frac: 0.25, max: 18, roll: 1 }, brake: { from: 0.16, to: 0.5, drag: 0.42 } },
      { name: 'tail', le: [0.004, 0.02, 0.88], chord: [0.095, 0.06], half: 0.29, sweep: 0.025, rub: 0.012, thick: 0.07, flap: { from: 0.03, to: 1, frac: 0.36, max: 6, pitch: 1 } },
      { name: 'fin', fin: true, le: [0, -0.01, 0.92], chord: [0.15, 0.08], half: 0.27, sweep: 0.06, rub: 0.012, thick: 0.07, flap: { from: 0, to: 1, frac: 0.42, max: 26, yaw: 1 } },
    ],
    body: [0.05, 0.06, 0.0022], balls: [[0, -0.01, -0.52], [1.57, 0.18, 0.03], [-1.57, 0.18, 0.03], [0, 0, 1.03], [0, -0.04, 0]], ball: 0.03,
  },
};
export const hasRudder = p => p.surfaces.some(s => s.flap?.yaw);
