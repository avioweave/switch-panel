// AvioWeave Switch Panel (avioweave-switch-panel), part of the AvioWeave family of browser-based flight simulator
// peripherals: read the 13 switches, the magneto knob and the landing gear lever of the switch panel
// (USB 06A3:0D67) and light its three landing gear lights from a web page (WebHID). No dependencies, no build step.
export const VERSION = '0.2.1';
export { SwitchPanels, FILTERS } from './panels.js';
export { SwitchPanel, lightRoute, routeWords, STUCK_WORDS } from './panel.js';
export { createMockSwitchPanels } from './mock.js';
export {
  VENDOR_ID, PRODUCT_ID, INPUT_BYTES, REPORT_BYTES, SWITCHES, SWITCH_NAMES, MAGNETO, MAGNETO_POSITIONS, GEAR,
  GEAR_LIGHTS, LIGHT_BITS, COLORS, decodeInput, looksLikeInput, inputValue, buildReport, decodeReport, toHex,
} from './protocol.js';
