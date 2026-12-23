# RC flight sim

A browser flight simulator for fixed-wing RC, flown with a Spektrum NX7 over USB.
Physics first, graphics second: one field, one runway.

**Status:** the radio tester works. The simulator is next.

## Run it

Needs Node 18 or later. There is nothing to install.

```sh
npm start      # then open http://localhost:8080/tester/
npm test       # input logic tests
```

If port 8080 is taken: `PORT=8090 npm start`. Calibration is stored per address, so keep using the same port.

## Connect the NX7

1. On the radio, make or pick a plain airplane model: no mixes, 100% rates, no expo.
   Game Controller mode sends whatever the active model outputs.
2. System Settings, then USB Settings, then set Mode to **Game Controller**. This turns the RF signal off.
3. Plug it in with a USB cable that carries data.
4. Follow the steps in the tester. Browsers hide a controller until it is moved.

Set Mode back to **Inhibit** before you go flying, or the radio will not transmit.

Switches only appear if they are assigned to a channel on the radio.

If nothing shows up, check the AirWare version. Spektrum's change log says wired USB
simulators did not work with NX AirWare 3.13; it is fixed in later versions.

## Layout

- `src/radio.js`: axis detection, calibration, stick mapping. Shared by the tester and the simulator.
- `tester/`: the radio tester page.
- `test/`: Node tests.

## Input conventions

`applyProfile()` returns stick positions: `thr` 0 to 1; `ail` +1 right; `ele` +1 pulled back; `rud` +1 right.
