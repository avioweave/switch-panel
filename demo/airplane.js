// airplane.js - a tiny pretend airplane for the demo, so the switches have something to do. Pure logic, no
// browser: the switch panel only reports switch positions; THIS file decides what they mean.
//
// It is a made-up single-engine airplane with retractable landing gear, parked on jacks in a hangar (that is how
// mechanics test landing gear, so the gear can swing up and down safely). Simplified on purpose:
//   - Everything electric needs the MASTER BAT switch on (the battery). With the engine running and MASTER ALT on,
//     the alternator recharges the battery.
//   - Starting the engine: magneto knob to START (needs battery power for the starter motor and fuel pressure from
//     the FUEL PUMP). Once it runs, the engine drives its own fuel pump, and the knob goes back to BOTH.
//   - L or R runs the engine on one magneto only: it still runs, about 75 rpm slower (pilots check this before
//     every flight). OFF stops it.
//   - The gear moves with the lever (an electric pump moves it, so it needs battery power) and takes a few seconds.
//     The gear lights: green = that wheel is down and locked, red = it is moving, dark = it is up and stowed (or
//     there is no electricity at all).
import { SWITCH_NAMES, GEAR_LIGHTS } from '../src/index.js';

const GEAR_SPEED = { nose: 0.32, left: 0.26, right: 0.29 };   // fraction of full travel per second (~3-4 s)
const AMPS = { AVIONICS: 5, FUEL: 3, DE_ICE: 8, PITOT: 10, PANEL: 1, BEACON: 1, NAV: 2, STROBE: 2, TAXI: 3, LANDING: 6 };

export function createAirplane() {
  return {
    switches: Object.fromEntries(SWITCH_NAMES.map((n) => [n, false])),
    magneto: 'OFF',
    lever: 'down',
    battery: 100,                       // percent charge
    running: false, cranking: 0, rpm: 0,
    cht: 60,                            // cylinder head temperature, °F (how hot the engine is)
    gear: { nose: 1, left: 1, right: 1 },   // 1 = down and locked, 0 = up and stowed
    time: 0,
  };
}

export const setSwitch = (a, name, on) => { a.switches[name] = !!on; };
export const setMagneto = (a, position) => { a.magneto = position; };
export const setGearLever = (a, position) => { a.lever = position; };

export const hasPower = (a) => a.switches.BAT && a.battery > 0;
export const fuelPressure = (a) => (a.switches.FUEL && hasPower(a)) || a.running;
const gearMoving = (a) => hasPower(a) && GEAR_LIGHTS.some((w) => a.gear[w] !== (a.lever === 'down' ? 1 : 0));

/** Advance the pretend airplane by dt seconds. */
export function step(a, dt) {
  a.time += dt;
  const power = hasPower(a);
  // engine and starter
  const starting = a.magneto === 'START' && power;
  if (a.running && a.magneto === 'OFF') a.running = false;
  if (!a.running && starting) {
    a.cranking += dt;
    if (a.cranking >= 1.5 && fuelPressure(a)) { a.running = true; a.cranking = 0; }
  } else if (!starting) a.cranking = 0;
  const target = a.running ? (a.magneto === 'L' || a.magneto === 'R' ? 2225 : 2300) : starting ? 150 : 0;
  a.rpm += (target - a.rpm) * Math.min(1, dt * 3);
  if (Math.abs(target - a.rpm) < 1) a.rpm = target;
  // engine temperature: open cowl flaps let more cooling air through
  const chtTarget = a.running ? (cowlOpen(a) ? 330 : 410) : 60;
  a.cht += (chtTarget - a.cht) * Math.min(1, dt * 0.15);
  // battery
  const amps = load(a);
  if (charging(a)) a.battery = Math.min(100, a.battery + dt * 0.5);
  else if (power) a.battery = Math.max(0, a.battery - dt * amps * 0.002);
  // landing gear
  if (power) {
    const want = a.lever === 'down' ? 1 : 0;
    for (const w of GEAR_LIGHTS) {
      const d = want - a.gear[w];
      a.gear[w] += Math.sign(d) * Math.min(Math.abs(d), GEAR_SPEED[w] * dt);
    }
  }
}

// The panel prints CLOSE above the COWL switch (user manual) and saitek-plugin-xplane names the bit "COWL CLOSE",
// so switch up = cowl flaps closed
export const cowlOpen = (a) => !a.switches.COWL;
export const charging = (a) => hasPower(a) && a.switches.ALT && a.running;

/** Electric load in amps (what the ammeter would show the battery giving). */
export function load(a) {
  if (!hasPower(a)) return 0;
  let amps = 1;                                                     // the master relay itself
  for (const [name, n] of Object.entries(AMPS)) if (a.switches[name]) amps += n;
  if (a.magneto === 'START' && a.cranking > 0) amps += 60;           // the starter motor is hungry
  if (gearMoving(a)) amps += 15;
  return amps;
}

/** What the panel's three gear lights should show: { nose, left, right } of 'green' | 'red' | 'off'. */
export function gearLights(a) {
  const out = {};
  for (const w of GEAR_LIGHTS) out[w] = !hasPower(a) ? 'off' : a.gear[w] >= 1 ? 'green' : a.gear[w] <= 0 ? 'off' : 'red';
  return out;
}

/** Which outside lights are lit this instant (beacon and strobes flash). */
export function outsideLights(a) {
  const p = hasPower(a), t = a.time;
  return {
    nav: p && a.switches.NAV,
    beacon: p && a.switches.BEACON && t % 1 < 0.15,                 // red flash once a second
    strobe: p && a.switches.STROBE && (t % 1.2 < 0.06 || (t % 1.2 > 0.14 && t % 1.2 < 0.2)),   // white double flash
    taxi: p && a.switches.TAXI,
    landing: p && a.switches.LANDING,
    panel: p && a.switches.PANEL,
  };
}

/** Plain-words status lines for the page: [label, value, explanation]. */
export function readout(a) {
  const p = hasPower(a), sw = a.switches;
  const on = (x) => (x ? 'ON' : 'off');
  const engine = a.running ? `running, ${Math.round(a.rpm)} rpm${a.magneto === 'L' || a.magneto === 'R' ? ` (one magneto: ${a.magneto})` : ''}`
    : a.cranking > 0 ? `starter cranking${fuelPressure(a) ? '…' : ': no fuel pressure, turn FUEL PUMP on'}`
    : a.magneto === 'START' && !p ? 'starter silent: no electricity (MASTER BAT)' : 'stopped';
  const wheels = GEAR_LIGHTS.map((w) => `${w} ${a.gear[w] >= 1 ? 'down' : a.gear[w] <= 0 ? 'up' : 'moving'}`).join(', ');
  return [
    ['Electricity', p ? `${charging(a) ? 28 : 24} volts, ${charging(a) ? 'alternator charging' : `battery giving ${load(a)} A`}` : 'none (MASTER BAT off)', 'The battery powers everything electric; the alternator recharges it while the engine runs.'],
    ['Battery', `${Math.round(a.battery)}% charged`, sw.ALT && !a.running ? 'The alternator only makes power while the engine turns.' : ''],
    ['Engine', engine, a.running && a.magneto === 'START' ? 'Starter still engaged! Turn the knob back to BOTH.' : 'Magnetos make the sparks; they need no battery, so OFF is the only way to stop the engine.'],
    ['Engine temperature', `${Math.round(a.cht)} °F, cowl flaps ${cowlOpen(a) ? 'open' : 'closed'}`, 'Open cowl flaps let more air cool the engine (on the ground and climbing).'],
    ['Radios (avionics)', on(p && sw.AVIONICS), 'Pilots switch avionics on after the engine starts, so the starter\'s power dip can\'t hurt the radios.'],
    ['Fuel pressure', fuelPressure(a) ? 'yes' : 'none', a.running ? 'The running engine drives its own fuel pump.' : 'The electric FUEL PUMP gives pressure for starting.'],
    ['Pitot heat', on(p && sw.PITOT), 'Heats the little tube that measures airspeed, so ice can\'t block it.'],
    ['De-ice', on(p && sw.DE_ICE), 'Keeps ice off the wings and propeller when flying through freezing clouds.'],
    ['Landing gear', `lever ${a.lever}; ${wheels}`, p ? 'Green = down and locked, red = moving, dark = up.' : 'No electricity: the gear can\'t move and its lights stay dark.'],
  ];
}
