# RC flight sim

A browser RC flight simulator, flown with a Spektrum NX7 over USB. Physics first, graphics second.

**Status:** radio setup and the FPV quad course work. Fixed-wing is next.

## Run it

Needs Node 18 or later. There is nothing to install.

```sh
npm start      # then open http://localhost:8080/
npm test       # radio, physics and course tests
```

If port 8080 is taken: `PORT=8090 npm start`. Calibration is stored per address, so keep using the same port.

## Connect the NX7

1. On the radio, make or pick a plain airplane model: no mixes, 100% rates, no expo.
   Game Controller mode sends whatever the active model outputs.
2. System Settings, then USB Settings, then set Mode to **Game Controller**. This turns the RF signal off.
3. Plug it in with a USB cable that carries data.
4. Follow the steps in radio setup. Browsers hide a controller until it is moved.

Set Mode back to **Inhibit** before you go flying, or the radio will not transmit.

Switches only appear if they are assigned to a channel on the radio.

If nothing shows up, check the AirWare version. Spektrum's change log says wired USB
simulators did not work with NX AirWare 3.13; it is fixed in later versions.

## Layout

- `src/radio.js`: calibration, stick mapping, switch jobs. Shared by every page.
- `tester/`: radio setup. Saves to this browser; the simulator reads the same profile.
- `src/fpv/`: quad physics, course, buildings and autopilot. No display code, so it all runs in Node.
- `fpv/`: the simulator page, scene and sound.
- `vendor/three/`: Three.js 0.188.0, unmodified (MIT).
- `test/`: Node tests.

## FPV quad

The physics runs at 1000 steps a second: motor lag, prop inflow, prop wash, ground effect, drag,
battery sag and a Betaflight-style rate controller.
Mass and inertia are added up from a parts list, and the props' gyroscopic effect is included. Constants are at the top of `src/fpv/drone.js`.
They are typical values for a 5-inch quad, not measurements of a particular one.
`SHOW=1 npm test` prints step response, top speed and autopilot lap times.

## Input conventions

`readRoles()` returns switch positions by job, such as `{ rates: 'mid', gear: 'down' }`.

`applyProfile()` returns stick positions: `thr` 0 to 1; `ail` +1 right; `ele` +1 pulled back; `rud` +1 right.
