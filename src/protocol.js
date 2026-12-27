// protocol.js - what the switch panel (USB id 06A3:0D67, sold as the Logitech G Flight Switch Panel, formerly
// Saitek Pro Flight Switch Panel) sends and expects. Pure functions only, no browser APIs, so tests run in Node.
//
// The whole panel is ONE plain USB HID device with a single "IN" endpoint, so WebHID does everything:
//   - input reports (3 bytes): every switch, the magneto knob and the gear lever as bits        panel -> computer
//   - a feature report (1 byte): the three landing gear lights, each green, red, both or off    computer -> panel
// The panel itself knows nothing about airplanes: it reports where its switches are and lights what it is told.
//
// Reimplemented from documented behavior (no code copied); sources, all read on 2026-12-27 (details in README):
//   - bjanders "fpanels" (github.com/bjanders/fpanels, MIT): README.adoc tables for the switch bits and the
//     one-byte gear light message.
//   - Joseph D Poirier "saitek-plugin-xplane" (github.com/saitek-xplane/saitek-plugin-xplane, BSD-3-Clause):
//     panel_info.txt, "SwitchPanel" section (same switch bits, Set Feature byte 0 for the gear lights).
//   - rDybing "switchPanel" (github.com/rDybing/switchPanel, MIT): README USB listing (one HID interface, one
//     interrupt IN endpoint and no OUT endpoint, so the lights must go through a control request = feature report).

export const VENDOR_ID = 0x06a3;
export const PRODUCT_ID = 0x0d67;
export const INPUT_BYTES = 3;            // every input report: 13 switches + 5 magneto positions + 2 gear positions
export const REPORT_BYTES = 1;           // feature report payload: one byte of gear light bits

// ---------------------------------------------------------------- inputs (panel -> computer)
// The 13 two-position switches: [byte, bit mask], 1 = the switch is up (ON). Both sources agree on every bit.
// Names follow the words printed on the panel.
export const SWITCHES = {
  BAT: [0, 0x01],            // MASTER BAT: the airplane's main battery switch
  ALT: [0, 0x02],            // MASTER ALT: the alternator (the engine-driven generator)
  AVIONICS: [0, 0x04],       // AVIONICS MASTER: radios and navigation equipment
  FUEL: [0, 0x08],           // FUEL PUMP: the electric fuel pump
  DE_ICE: [0, 0x10],         // DE-ICE: removes ice from wings/propeller
  PITOT: [0, 0x20],          // PITOT HEAT: heats the airspeed tube
  COWL: [0, 0x40],           // COWL flaps: up = CLOSE (printed on the panel; saitek-plugin-xplane: "COWL CLOSE")
  PANEL: [0, 0x80],          // PANEL lights (instrument lighting)
  BEACON: [1, 0x01],         // BEACON: flashing red light
  NAV: [1, 0x02],            // NAV lights: red left wingtip, green right wingtip, white tail
  STROBE: [1, 0x04],         // STROBE: bright white flashes
  TAXI: [1, 0x08],           // TAXI light
  LANDING: [1, 0x10],        // LANDING light
};
export const SWITCH_NAMES = Object.keys(SWITCHES);

// The five-position magneto (ignition) knob, left to right as printed (OFF, L, R, BOTH/ALL, START): exactly one bit
// is set while it rests on a position. Both sources list 0x40 = R and 0x80 = L, but seen on a real panel: the
// sources' R/L bit order is reversed (knob on L sent 0x40), so the library follows the real panel.
export const MAGNETO = { OFF: [1, 0x20], L: [1, 0x40], R: [1, 0x80], BOTH: [2, 0x01], START: [2, 0x02] };
export const MAGNETO_POSITIONS = Object.keys(MAGNETO);

// The landing gear lever. fpanels and the main table of saitek-plugin-xplane: 0x04 = UP, 0x08 = DOWN. A second
// table in the same saitek-plugin-xplane file lists them the other way round, so we follow the two that agree.
// Swap with { reverseGear: true } if your panel reports it backwards.
export const GEAR = { UP: [2, 0x04], DOWN: [2, 0x08] };

const isSet = (u8, [byte, mask]) => !!(u8[byte] & mask);

// Turn one input report into plain values:
//   { switches: { BAT: true, ALT: false, ... }, magneto: 'OFF' | 'L' | 'R' | 'BOTH' | 'START' | null,
//     gear: 'up' | 'down' | null }
// magneto / gear are null while the knob or lever sits between positions (no bit, or an impossible two bits).
export function decodeInput(bytes) {
  const u8 = toBytes(bytes);
  const switches = {};
  for (const name of SWITCH_NAMES) switches[name] = isSet(u8, SWITCHES[name]);
  const mags = MAGNETO_POSITIONS.filter((p) => isSet(u8, MAGNETO[p]));
  const up = isSet(u8, GEAR.UP), down = isSet(u8, GEAR.DOWN);
  return {
    switches,
    magneto: mags.length === 1 ? mags[0] : null,
    gear: up && !down ? 'up' : down && !up ? 'down' : null,
  };
}

// Does this look like a real switch report? Used to check the bytes we get when we ask the panel for its state
// (only one source documents that request), so a wrong guess can never invent switch flips.
export function looksLikeInput(bytes) {
  const u8 = toBytes(bytes);
  if (u8.length < INPUT_BYTES || (u8[2] & 0xf0)) return false;     // bits 4-7 of byte 2 are unused per both sources
  const d = decodeInput(u8);
  return d.magneto !== null && d.gear !== null;
}

// The 3 report bytes as one number (byte 0 lowest), handy for logs and for comparing two reports.
export function inputValue(bytes) {
  const u8 = toBytes(bytes);
  return (u8[0] | 0) | ((u8[1] | 0) << 8) | ((u8[2] | 0) << 16);
}

// ---------------------------------------------------------------- gear lights (computer -> panel)
// One byte. Each of the three lights has a green and a red LED inside; both on looks yellow (fpanels) or orange
// (saitek-plugin-xplane). Both sources agree on the bits.
export const GEAR_LIGHTS = ['nose', 'left', 'right'];
export const LIGHT_BITS = {
  nose: { green: 0x01, red: 0x08 },
  left: { green: 0x02, red: 0x10 },
  right: { green: 0x04, red: 0x20 },
};
export const COLORS = ['off', 'green', 'red', 'yellow'];

// { nose: 'green', left: 'red', right: 'off' } -> the one-byte feature report. Missing = off.
// Unknown colors are an error at once, so a typo never silently darkens a light.
export function buildReport(lights = {}) {
  let bits = 0;
  for (const name of GEAR_LIGHTS) {
    const color = lights[name] || 'off';
    if (!COLORS.includes(color)) throw new RangeError(`gear light color "${color}" (use off, green, red or yellow)`);
    if (color === 'green' || color === 'yellow') bits |= LIGHT_BITS[name].green;
    if (color === 'red' || color === 'yellow') bits |= LIGHT_BITS[name].red;
  }
  return new Uint8Array([bits]);
}

// The reverse of buildReport, for page mirrors and the mock panel: what a report would light up.
export function decodeReport(bytes) {
  const b = toBytes(bytes)[0] | 0;
  const out = {};
  for (const name of GEAR_LIGHTS) {
    const g = !!(b & LIGHT_BITS[name].green), r = !!(b & LIGHT_BITS[name].red);
    out[name] = g && r ? 'yellow' : g ? 'green' : r ? 'red' : 'off';
  }
  return out;
}

export function toHex(bytes) { return Array.from(toBytes(bytes), (b) => b.toString(16).padStart(2, '0')).join(' '); }

function toBytes(b) {
  if (b instanceof Uint8Array) return b;
  if (b instanceof DataView) return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  return new Uint8Array(b);
}
