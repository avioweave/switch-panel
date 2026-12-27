// The demo's dashboard (battery volts, alternator ammeter and lamp, fuel pressure and pump lamp): pure state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dashState, dashWords } from '../demo/dash.js';
import { createAirplane } from '../demo/airplane.js';

test('dash: dark without MASTER BAT, even with ALT and FUEL PUMP on', () => {
  const a = createAirplane();
  a.switches.ALT = a.switches.FUEL = true;
  const d = dashState(a);
  assert.deepEqual(d, { power: false, bat: { volts: 0, on: false }, alt: { amps: 0, lamp: 'off' }, fuel: { press: 0, pump: false } });
  assert.match(dashWords(d), /dark/);
});

test('dash: battery on shows about 24 volts and the battery giving current', () => {
  const a = createAirplane();
  a.switches.BAT = true;
  const d = dashState(a);
  assert.ok(d.power && d.bat.on && d.bat.volts > 22 && d.bat.volts < 25);
  assert.ok(d.alt.amps < 0);
  assert.equal(d.alt.lamp, 'off');
});

test('dash: ALT on with the engine stopped = NO CHARGE, running = CHARGING at 28 volts', () => {
  const a = createAirplane();
  a.switches.BAT = a.switches.ALT = true;
  assert.equal(dashState(a).alt.lamp, 'no-charge');
  a.running = true;
  const d = dashState(a);
  assert.equal(d.alt.lamp, 'charging');
  assert.equal(d.bat.volts, 28);
  assert.ok(d.alt.amps > 0);
});

test('dash: FUEL PUMP lamp and pressure follow the pump (and the running engine)', () => {
  const a = createAirplane();
  a.switches.BAT = true;
  assert.deepEqual(dashState(a).fuel, { press: 0, pump: false });
  a.switches.FUEL = true;
  assert.ok(dashState(a).fuel.pump && dashState(a).fuel.press > 0);
  a.switches.FUEL = false; a.running = true;
  assert.ok(!dashState(a).fuel.pump && dashState(a).fuel.press > 0);
});
