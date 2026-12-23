# RC flight sim

A browser RC simulator for a Spektrum NX7 over USB, or a keyboard. Physics first, graphics second.
Fly a racing drone, drive an off-road car, splash about in a speedboat, sail a yacht, or throw
a paper plane off the Empire State Building.

Three levels, picked on the start page:

- **Little kids:** hold go and it steers itself round the course. Nothing ends the run.
- **Easy:** slower and steadier, you do the driving.
- **Real:** full power, no help.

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
- `src/rigid.js`, `src/race.js`: rigid-body maths, collisions, gates and laps. Shared by all of them.
- `src/car/`: buggy physics and the dirt track. `src/boat/`: hull, power boat, sailboat, wind, waves and the lake.
- `src/air/`: wings, the four gliders, Manhattan, its wind and the helper pilot. `glide/`: the glider page.
- `src/helper.js`: steering help for children, and the demo driver.
- `fpv/`: the drone page. `drive/`: the page for the car and both boats (`?v=car`, `power` or `sail`).
- `shared/`: renderer, input, level and sound. `home/`: start page files. The pictures are taken in the game with `?photo`.
- `vendor/three/`: Three.js 0.188.0, unmodified (MIT).
- `test/`: Node tests.

## FPV quad

The physics runs at 1000 steps a second: motor lag, prop inflow, prop wash, ground effect, drag,
battery sag and a Betaflight-style rate controller.
Mass and inertia are added up from a parts list, and the props' gyroscopic effect is included. Constants are at the top of `src/fpv/drone.js`.
They are typical values for a 5-inch quad, not measurements of a particular one.
`SHOW=1 npm test` prints step response, top speed and autopilot lap times.

Keys: `Space` reset, `C` camera view, `[` `]` camera tilt, `-` `=` lens, `M` map, `Esc` menu.

The start screen photo, `fpv/quad.jpg`, is [Racing Drone](https://commons.wikimedia.org/wiki/File:Racing_Drone.jpg)
by Commanderbryce, CC BY-SA 4.0, resized with metadata removed.

## Car and boats

- **Car:** four sprung wheels, tyres with a grip limit, and wheel spin that tips the nose in mid-air.
- **Boats:** the hull is a grid of panels that float, plane and slam on their own. The waves you see are the
  waves the hull feels. Wind comes in gusts, drawn as darker patches on the water.
- **Sailboat:** lift and drag from the wind as the boat feels it, a keel, a rudder and a lead bulb. It cannot
  sail within about 35 degrees of the wind. The right stick is the rudder and
  the throttle moves the sail. Turning also brings the sail slowly round to suit. Put the blue sail on the green mark.

## Gliders

- **Planes:** a paper dart, a paper floater, a foam toy-shop glider and a 3.2 m high-aspect glider. Sizes and weights
  are in `src/air/planes.js`; the physics and the 3D models both use them.
- **Physics:** each wing is cut into strips that feel their own air, so a gust under one tip rolls the plane, and
  stalls start where they should. Paper has no rudder: folds at the back steer it. Throttle forward is a clean wing, back is full spoiler.
- **Wind:** one field moves the plane, the ribbons, the steam and the hawks. Air climbs the upper windy side of tall
  buildings, sinks and tumbles behind them, and rises in warm columns. It is a simplified model, not a flow simulation.
- **Manhattan:** true scale. Landmarks are placed from memory of the street grid, to roughly the right size. Ordinary
  blocks are invented.

Keys: `Space` throw again, `P` plane, `C` camera, `F` time, `B` spoilers, `Q` `E` rudder, `M` map, `Esc` options.

## Input conventions

`readRoles()` returns switch positions by job, such as `{ rates: 'mid', gear: 'down' }`.

`applyProfile()` returns stick positions: `thr` 0 to 1; `ail` +1 right; `ele` +1 pulled back; `rud` +1 right.
