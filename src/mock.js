// mock.js - pretend switch panels, for tests and for trying a page without hardware.
//
// Each one imitates what the library sees from a real panel: one HID device that sends 3-byte input reports
// (every report carries every switch, like the real panel) and accepts a 1-byte feature report for the gear lights.
// A new pretend panel starts like a parked airplane: every switch down (off), magneto OFF, gear lever DOWN.
//
//   const bus = createMockSwitchPanels(2);
//   const panels = new SwitchPanels({ hid: bus.hid });
//   const a = await panels.connect();            // the "chooser" hands out the panels in order
//   bus.panels[0].flip('BAT'); bus.panels[0].setMagneto('BOTH'); bus.panels[0].setGear('up');
//   bus.panels[0].shown  -> { nose: 'off', left: 'off', right: 'off' }   (what its gear lights show)
import { VENDOR_ID, PRODUCT_ID, SWITCHES, MAGNETO, MAGNETO_POSITIONS, GEAR, REPORT_BYTES, INPUT_BYTES, decodeReport } from './protocol.js';

const event = (type, props) => Object.assign(new Event(type), props);

// What Chrome shows in HIDDevice.collections for the real panel (read with the demo's "Ask the panel"): 20 switch
// bits + 4 padding bits in; a 1-byte feature report, report id 0, of 6 light bits (vendor page 0xff00) + 2 padding.
const range = (page, lo, hi) => ({ isRange: true, usages: [], usageMinimum: ((page << 16) | lo) >>> 0, usageMaximum: ((page << 16) | hi) >>> 0 });
const COLLECTIONS = [{
  usagePage: 0x0001, usage: 0x0000,
  inputReports: [{ reportId: 0, items: [{ reportSize: 1, reportCount: 20, ...range(0x0009, 1, 20) }, { reportSize: 1, reportCount: 4, isConstant: true, usages: [] }] }],
  featureReports: [{ reportId: 0, items: [{ reportSize: 1, reportCount: 6, ...range(0xff00, 1, 6) }, { reportSize: 2, reportCount: 1, isConstant: true, usages: [] }] }],
}];

function makeMock(opts, index) {
  const bytes = new Uint8Array(INPUT_BYTES);
  const set = ([byte, mask], on) => { if (on) bytes[byte] |= mask; else bytes[byte] &= ~mask; };
  set(MAGNETO.OFF, true);
  set(GEAR.DOWN, true);
  const reports = [];                               // every feature report the page sent, newest last
  let hung = false;
  let wedged = false;                               // opts.wedgeOnGetFeature: after a get feature, writes hang until reopened
  let getFeatureCalls = 0;

  const hidDevice = new EventTarget();
  Object.assign(hidDevice, {
    vendorId: VENDOR_ID, productId: PRODUCT_ID, productName: 'Switch panel (mock)', opened: false,
    collections: opts.collections || (opts.noDescriptor ? [] : COLLECTIONS),
    opens: 0,
    async open() { if (opts.failOpen) throw new DOMException('Failed to open the device.', 'NotAllowedError'); this.opened = true; this.opens++; wedged = false; },
    async close() { this.opened = false; },
    async sendFeatureReport(reportId, data) {
      if (!this.opened) throw new DOMException('The device must be opened first.', 'InvalidStateError');
      if (opts.failFeature) throw new DOMException('Failed to write the feature report.', 'NotAllowedError');
      // a write that never finishes (hangFeature true: every one; 'once': only the first, like a real panel's first
      // write right at open)
      if (opts.hangFeature === true || (opts.hangFeature === 'once' && !hung) || wedged) { hung = true; return new Promise(() => {}); }
      const u8 = new Uint8Array(data.buffer || data, data.byteOffset || 0, data.byteLength ?? data.length);
      reports.push({ reportId, bytes: u8.slice() });
      await new Promise((r) => setTimeout(r, opts.writeMs ?? 0));   // a real USB write takes a moment
    },
    // output reports: the sources say the panel takes its lights as a feature report; the mock records output
    // reports separately (the lab can try them) and does not light anything for them
    outputs: [],
    async sendReport(reportId, data) {
      if (!this.opened) throw new DOMException('The device must be opened first.', 'InvalidStateError');
      if (opts.failOutput) throw new DOMException('Failed to write the report.', 'NotAllowedError');
      const u8 = new Uint8Array(data.buffer || data, data.byteOffset || 0, data.byteLength ?? data.length);
      this.outputs.push({ reportId, bytes: u8.slice() });
    },
    // opts.getFeature: 'state' (default: answers with the switch bytes, as saitek-plugin-xplane documents),
    // 'with-id' (the same with a leading report id 0), 'lights' (answers with the light byte), 'none' (fails)
    // opts.wedgeOnGetFeature: like the real panel on a Mac behind a USB-C hub: get feature fails, and every write after
    // it hangs until the device is closed and opened again
    async receiveFeatureReport() {
      if (!this.opened) throw new DOMException('The device must be opened first.', 'InvalidStateError');
      getFeatureCalls++;
      if (opts.wedgeOnGetFeature) { wedged = true; throw new DOMException('Failed to receive the feature report.', 'NotAllowedError'); }
      const mode = opts.getFeature || 'state';
      if (mode === 'none') throw new DOMException('Failed to receive the feature report.', 'NotAllowedError');
      const out = mode === 'lights' ? (reports.at(-1)?.bytes || new Uint8Array(1)) : mode === 'with-id' ? Uint8Array.from([0, ...bytes]) : bytes.slice();
      return new DataView(out.slice().buffer);
    },
  });
  const send = () => {
    if (!hidDevice.opened) return;
    const u8 = bytes.slice();
    hidDevice.dispatchEvent(event('inputreport', { device: hidDevice, reportId: 0, data: new DataView(u8.buffer) }));
  };

  return {
    hidDevice, reports, index,
    get bytes() { return bytes.slice(); },
    /** how many times the page asked for the feature report (receiveFeatureReport) */
    get getFeatureCalls() { return getFeatureCalls; },
    /** what the real panel's gear lights would show from the last feature report (null before the first) */
    get shown() { const r = reports[reports.length - 1]; return r ? decodeReport(r.bytes) : null; },
    isOn(name) { return !!(bytes[SWITCHES[name][0]] & SWITCHES[name][1]); },
    /** flip('BAT') toggles; flip('BAT', true) = up (on), false = down (off) */
    flip(name, on = !this.isOn(name)) { set(SWITCHES[name], on); send(); },
    /** 'OFF' | 'L' | 'R' | 'BOTH' | 'START' */
    setMagneto(position) { for (const p of MAGNETO_POSITIONS) set(MAGNETO[p], p === position); send(); },
    /** 'up' | 'down' */
    setGear(position) { set(GEAR.UP, position === 'up'); set(GEAR.DOWN, position === 'down'); send(); },
    /** send any raw report, e.g. mock.raw([0x01, 0x20, 0x08]) */
    raw(arr) { bytes.set(arr.slice(0, INPUT_BYTES)); send(); },
  };
}

/**
 * n pretend panels behind one pretend navigator.hid.
 * opts: { failOpen, failFeature, hangFeature (true | 'once'), wedgeOnGetFeature, failOutput, noDescriptor,
 *         collections (your own descriptor), writeMs, getFeature }
 */
export function createMockSwitchPanels(n = 1, opts = {}) {
  const mocks = Array.from({ length: n }, (_, i) => makeMock(opts, i));
  const hid = new EventTarget();
  const granted = new Set();
  const ok = (filters) => filters?.some((f) => f.vendorId === VENDOR_ID && f.productId === PRODUCT_ID);
  for (const m of mocks) {
    m.hidDevice.forget = async () => { await m.hidDevice.close(); granted.delete(m); };
    m.unplug = () => { m.hidDevice.opened = false; hid.dispatchEvent(event('disconnect', { device: m.hidDevice })); };
    m.plugIn = () => { if (granted.has(m)) hid.dispatchEvent(event('connect', { device: m.hidDevice })); };
  }
  // The real chooser lets the user pick one device; here it hands out the first one not granted yet, or (like the
  // real chooser, which also lists panels allowed before) the first one that is not open.
  let forced = null;                                   // pickNext(i): the user picks this row in the chooser
  hid.requestDevice = async ({ filters }) => {
    if (forced !== null) { const m = mocks[forced]; forced = null; granted.add(m); return [m.hidDevice]; }
    const m = ok(filters) && (mocks.find((x) => !granted.has(x)) || mocks.find((x) => !x.hidDevice.opened));
    if (!m) return [];                                 // the user closed the chooser
    granted.add(m); return [m.hidDevice];
  };
  hid.getDevices = async () => mocks.filter((m) => granted.has(m)).map((m) => m.hidDevice);
  return { hid, panels: mocks, pickNext(i) { forced = i; } };
}
