// parts.js - every part the 3D view shows, as plain-words lines for the word list under it (and for phones, and
// for browsers without WebGL, where the word list is all there is). Pure: reads the pretend airplane only.
import { outsideLights, hasPower, charging, cowlOpen } from './airplane.js';

// the ignition (magneto) knob in plain words, for someone new to airplanes
export const MAGNETO_HELP = 'The engine has two separate ignition systems called magnetos, left (L) and right (R). ' +
  'Each one fires its own spark plug in every cylinder, so the engine keeps running if one fails. OFF: both off (the ' +
  'engine stops). R or L: only that one works; pilots use this before flight to test each one (the engine slows a ' +
  'little). BOTH: normal flying. START: turns the starter motor. On most airplanes the key springs back to BOTH when ' +
  'released; this panel\'s knob may stay on START, so turn it back to BOTH yourself.';
const MAGNETO_WORDS = {
  OFF: 'OFF (both magnetos off)', R: 'R (right magneto only)', L: 'L (left magneto only)',
  BOTH: 'BOTH (both magnetos, normal)', START: 'START (starter motor turning)',
};
const wheel = (v) => (v >= 1 ? 'down' : v <= 0 ? 'up (folded away)' : 'moving');

/** [name, state, what it means] for each part. */
export function partItems(a) {
  const p = hasPower(a), sw = a.switches, L = outsideLights(a);
  return [
    ['Battery', p ? `on, ${Math.round(a.battery)}%` : 'off', 'MASTER BAT. Everything electric needs it.'],
    ['Alternator', charging(a) ? 'charging the battery' : sw.ALT ? 'on, not charging (engine stopped)' : 'off', 'MASTER ALT. A generator the engine turns.'],
    ['Fuel pump', p && sw.FUEL ? 'running' : 'off', 'FUEL PUMP. Pushes fuel to the engine for starting.'],
    ['Propeller', a.running ? `turning, ${Math.round(a.rpm)} rpm` : a.rpm > 5 ? 'cranking (starter)' : 'still', 'Magneto knob: START cranks the engine, BOTH keeps it running, OFF stops it.'],
    ['Magneto knob', MAGNETO_WORDS[a.magneto] || a.magneto, MAGNETO_HELP],
    ['Cowl flaps', cowlOpen(a) ? 'open' : 'closed', 'COWL. Two doors on the lower back edge of the engine cover: open, they swing out and let cooling air out.'],
    ['De-ice', p && sw.DE_ICE ? 'on' : 'off', 'DE-ICE. Keeps ice off the wing and tail edges and the propeller (they glow blue).'],
    ['Panel lights', L.panel ? 'on' : 'off', 'PANEL. Warm light on the instrument panel and the seats, seen through the canopy.'],
    ['Avionics', p && sw.AVIONICS ? 'on' : 'off', 'AVIONICS MASTER. Powers the radios; their displays glow red on the panel and the seats.'],
    ['Pitot heat', p && sw.PITOT ? 'on' : 'off', 'PITOT HEAT. Warms the airspeed tube under the left wing (it glows orange).'],
    ['Nav lights', p && sw.NAV ? 'on' : 'off', 'NAV. Red on the left wingtip, green on the right, white on the tail.'],
    ['Beacon', p && sw.BEACON ? 'flashing' : 'off', 'BEACON. Red flash on top of the tail: "engine about to start".'],
    ['Strobes', p && sw.STROBE ? 'flashing' : 'off', 'STROBE. Bright white flashes on the wingtips and tail so others see you.'],
    ['Taxi light', L.taxi ? (a.gear.nose >= 1 ? 'on' : 'on, folded away with the nose gear') : 'off', 'TAXI. On the nose gear leg: a wide, dimmer beam on the ground close ahead. It folds away with the gear.'],
    ['Landing light', L.landing ? 'on' : 'off', 'LANDING. In the left wing: a narrow, bright beam far ahead.'],
    ['Wheels', `nose ${wheel(a.gear.nose)}, main ${wheel(Math.min(a.gear.left, a.gear.right))}`, 'Gear lever. About 3 seconds; needs the battery. The doors open, the legs swing, the doors close.'],
  ];
}
