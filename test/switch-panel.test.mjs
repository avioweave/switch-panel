// Run with:  node --test test/
// Everything here runs against the mock panel (src/mock.js); no hardware or browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SwitchPanels, createMockSwitchPanels, decodeInput, looksLikeInput, inputValue, buildReport, decodeReport, toHex,
  SWITCHES, SWITCH_NAMES, MAGNETO, MAGNETO_POSITIONS, GEAR, FILTERS,
} from '../src/index.js';

const settle = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const report = (byte, mask) => { const u8 = new Uint8Array(3); u8[byte] = mask; return u8; };
function collect(panel, type) { const list = []; panel.addEventListener(type, (e) => list.push(e.detail)); return list; }
async function setup(opts = {}, n = 1) {
  const bus = createMockSwitchPanels(n, opts);
  // tests skip the first-write wait and ask for the switch positions at open unless they test those defaults
  const panels = new SwitchPanels({ hid: bus.hid, firstWriteDelayMs: 0, readOnOpen: true, ...opts });
  return { bus, panels };
}

// ---- the bit tables from the sources (fpanels README.adoc, saitek-plugin-xplane panel_info.txt)
test('every input bit decodes to the right control', () => {
  assert.deepEqual(SWITCHES, {
    BAT: [0, 0x01], ALT: [0, 0x02], AVIONICS: [0, 0x04], FUEL: [0, 0x08], DE_ICE: [0, 0x10], PITOT: [0, 0x20],
    COWL: [0, 0x40], PANEL: [0, 0x80], BEACON: [1, 0x01], NAV: [1, 0x02], STROBE: [1, 0x04], TAXI: [1, 0x08], LANDING: [1, 0x10],
  });
  // the real panel prints OFF, R, L, BOTH/ALL, START; 0x40 = R, 0x80 = L (both sources)
  assert.deepEqual(MAGNETO, { OFF: [1, 0x20], R: [1, 0x40], L: [1, 0x80], BOTH: [2, 0x01], START: [2, 0x02] });
  assert.equal(decodeInput([0, 0x40, 0x08]).magneto, 'R');
  assert.equal(decodeInput([0, 0x80, 0x08]).magneto, 'L');
  assert.deepEqual(GEAR, { UP: [2, 0x04], DOWN: [2, 0x08] });
  assert.equal(SWITCH_NAMES.length, 13);                                 // "thirteen two position switches" (fpanels)
  for (const n of SWITCH_NAMES) {
    const s = decodeInput(report(...SWITCHES[n])).switches;
    assert.deepEqual(Object.keys(s).filter((k) => s[k]), [n], n);
  }
  for (const p of MAGNETO_POSITIONS) assert.equal(decodeInput(report(...MAGNETO[p])).magneto, p);
  assert.equal(decodeInput(report(2, 0x04)).gear, 'up');
  assert.equal(decodeInput(report(2, 0x08)).gear, 'down');
  assert.equal(decodeInput(report(2, 0x00)).gear, null);                 // lever between positions
  assert.equal(decodeInput(report(2, 0x0c)).gear, null);                 // both bits: impossible, not trusted
  assert.equal(decodeInput(new Uint8Array([0, 0x60, 0])).magneto, null); // two knob positions: not trusted
  // all 20 used bits, nothing unknown hides in the table (bits 4-7 of byte 2 are unused per both sources)
  const all = [...Object.values(SWITCHES), ...Object.values(MAGNETO), ...Object.values(GEAR)];
  assert.equal(all.reduce((n, [byte, mask]) => n | (mask << (8 * byte)), 0), 0x0fffff);
  assert.equal(inputValue(new Uint8Array([0x01, 0x20, 0x08])), 0x082001);
  assert.deepEqual(FILTERS, [{ vendorId: 0x06a3, productId: 0x0d67 }]);
});

test('gear lights: one byte, green/red/yellow per light, both ways', () => {
  assert.equal(toHex(buildReport({})), '00');
  assert.equal(toHex(buildReport({ nose: 'green' })), '01');
  assert.equal(toHex(buildReport({ left: 'green' })), '02');
  assert.equal(toHex(buildReport({ right: 'green' })), '04');
  assert.equal(toHex(buildReport({ nose: 'red' })), '08');
  assert.equal(toHex(buildReport({ left: 'red' })), '10');
  assert.equal(toHex(buildReport({ right: 'red' })), '20');
  assert.equal(toHex(buildReport({ nose: 'yellow', left: 'yellow', right: 'yellow' })), '3f');   // xplane: 0x09/0x12/0x24 "orange"
  assert.equal(toHex(buildReport({ nose: 'green', left: 'green', right: 'green' })), '07');
  assert.throws(() => buildReport({ nose: 'blue' }), /use off, green, red or yellow/);
  for (const b of [0x00, 0x07, 0x38, 0x3f, 0x09, 0x12, 0x24, 0x15]) assert.equal(buildReport(decodeReport([b]))[0], b);
  assert.deepEqual(decodeReport([0x09 | 0x02 | 0x20]), { nose: 'yellow', left: 'green', right: 'red' });
});

test('looksLikeInput only accepts real switch reports', () => {
  assert.equal(looksLikeInput([0x00, 0x20, 0x08]), true);               // everything off, magneto OFF, gear down
  assert.equal(looksLikeInput([0xff, 0x1f | 0x80, 0x04]), true);
  assert.equal(looksLikeInput([0x07]), false);                           // a light byte is not a switch report
  assert.equal(looksLikeInput([0x00, 0x00, 0x08]), false);               // no magneto position
  assert.equal(looksLikeInput([0x00, 0x20, 0x00]), false);               // no gear position
  assert.equal(looksLikeInput([0x00, 0x20, 0x18]), false);               // unused bit set
});

test('connect: the first report fires every control once with initial: true, then only changes', async () => {
  const { bus, panels } = await setup({ getFeature: 'none' });
  let panel;
  panels.addEventListener('connect', (e) => { panel = e.detail.panel; });
  await panels.connect();
  const sw = collect(panel, 'switch'), mag = collect(panel, 'magneto'), gear = collect(panel, 'gear');
  assert.equal(panel.known, false);
  assert.equal(panel.state.magneto, null);
  const m = bus.panels[0];
  m.flip('BAT');
  assert.equal(panel.known, true);
  assert.equal(sw.length, 13);
  assert.ok(sw.every((d) => d.initial));
  assert.deepEqual(sw.filter((d) => d.on).map((d) => d.control), ['BAT']);
  assert.deepEqual(mag, [{ panel, position: 'OFF', initial: true }]);
  assert.deepEqual(gear, [{ panel, position: 'down', initial: true }]);
  m.flip('LANDING'); m.flip('BAT', false); m.setMagneto('BOTH'); m.setGear('up');
  assert.deepEqual(sw.slice(13).map((d) => [d.control, d.on, d.initial]), [['LANDING', true, false], ['BAT', false, false]]);
  assert.deepEqual(mag.slice(1).map((d) => d.position), ['BOTH']);
  assert.deepEqual(gear.slice(1).map((d) => d.position), ['up']);
  assert.deepEqual(panel.state, { switches: { ...Object.fromEntries(SWITCH_NAMES.map((n) => [n, false])), LANDING: true }, magneto: 'BOTH', gear: 'up' });
  m.raw([0, 0x00, 0x00]);                                                 // knob and lever between positions
  assert.equal(panel.state.magneto, 'BOTH');                              // keeps the last real position
  assert.equal(panel.state.gear, 'up');
});

test('readState: switch positions read on connect when the panel answers like a switch report', async () => {
  for (const mode of ['state', 'with-id']) {
    const { bus, panels } = await setup({ getFeature: mode });
    bus.panels[0].flip('NAV', true);                                       // set before connecting (not open: no report)
    bus.panels[0].setGear('up');
    let sw = [];
    panels.addEventListener('connect', (e) => { sw = collect(e.detail.panel, 'switch'); });
    const panel = await panels.connect();
    assert.equal(panel.known, true, mode);
    assert.equal(panel.state.switches.NAV, true);
    assert.equal(panel.state.gear, 'up');
    assert.equal(panel.state.magneto, 'OFF');
    assert.equal(sw.length, 13);
  }
  for (const mode of ['lights', 'none']) {                                // a wrong answer never invents switch flips
    const { panels } = await setup({ getFeature: mode });
    const panel = await panels.connect();
    assert.equal(panel.known, false, mode);
    assert.equal(panel.state.gear, null);
  }
  const { panels } = await setup({ readOnOpen: false });
  assert.equal((await panels.connect()).known, false);
  assert.equal(new SwitchPanels({ hid: createMockSwitchPanels(1).hid }).panelOptions.readOnOpen, false);   // the default
});

test('reverseGear swaps the lever', async () => {
  const { bus, panels } = await setup({ reverseGear: true, getFeature: 'none' });
  const panel = await panels.connect();
  bus.panels[0].setGear('up');
  assert.equal(panel.state.gear, 'down');
});

test('setGearLights: sends one byte, merges, coalesces, skips repeats, rejects bad colors', async () => {
  const { bus, panels } = await setup({ writeMs: 3 });
  const panel = await panels.connect();
  await settle(10);
  const m = bus.panels[0];
  assert.deepEqual(m.reports, []);                                         // nothing written at open: lights stay as they are
  panel.setGearLights('red');
  panel.setGearLight('nose', 'green');
  panel.setGearLights({ left: 'green' });
  await settle(20); await panel.settled();
  assert.deepEqual(m.shown, { nose: 'green', left: 'green', right: 'red' });
  assert.deepEqual(panel.shown, m.shown);
  assert.ok(m.reports.length <= 3, `coalesced: ${m.reports.length} reports`);
  const before = m.reports.length;
  panel.setGearLights({ nose: 'green' });                                  // nothing changed: no USB traffic
  await settle(10);
  assert.equal(m.reports.length, before);
  assert.throws(() => panel.setGearLights({ right: 'purple' }), /purple/);
  assert.deepEqual(panel.output, { nose: 'green', left: 'green', right: 'red' });   // a bad call changes nothing
  panel.clear(); await settle(10);
  assert.deepEqual(m.shown, { nose: 'off', left: 'off', right: 'off' });
  assert.ok(m.reports.every((r) => r.bytes.length === 1));
});

test('feature length follows the descriptor; falls back to 1 byte without one', async () => {
  const { bus, panels } = await setup({ noDescriptor: true });
  const panel = await panels.connect();
  panel.setGearLights('green'); await settle(10);
  assert.equal(bus.panels[0].reports.at(-1).bytes.length, 1);
});

test('errors: failed open and failed light writes are explained', async () => {
  let { panels } = await setup({ failOpen: true });
  await assert.rejects(panels.connect(), /Could not open the panel/);
  const s = await setup({ failFeature: true });
  let errors = [];
  s.panels.addEventListener('connect', (e) => { errors = collect(e.detail.panel, 'error'); });   // where apps listen
  const panel = await s.panels.connect();
  panel.setGearLights('green'); await settle(10);
  assert.match(errors.at(-1).message, /Could not set the gear lights/);
});

test('errors: the same failure is reported once, every write attempt is in history with its bytes and error name', async () => {
  const s = await setup({ failFeature: true });
  const panel = await s.panels.connect();
  const errors = collect(panel, 'error');
  for (let i = 0; i < 5; i++) { panel.setGearLights(i % 2 ? 'green' : 'red'); await settle(5); }
  panel.setGearLights('green'); await settle(5); panel.setGearLights('green'); await settle(5);
  assert.ok(errors.length <= 2, `errors reported ${errors.length} times`);
  assert.match(panel.history.join('\n'), /sendFeatureReport\(0, \[0[0-9]\]\) 1 byte\(s\) failed \(NotAllowedError: Failed to write/);
  assert.equal(panel.lastWrite.ok, false);
  assert.match(panel.history[0], /open: .*gear lights via sendFeatureReport, report id 0, 1 byte\(s\), from the descriptor/);   // logged before any listener
});

test('a light write that never finishes: reported after the timeout, then nothing more is sent until reconnect', async () => {
  const s = await setup({ hangFeature: true, getFeature: 'none' });
  s.panels.panelOptions.writeTimeoutMs = 50;
  let stuck = [];
  s.panels.addEventListener('connect', (e) => { stuck = collect(e.detail.panel, 'stuck'); });
  const panel = await s.panels.connect();
  const errors = collect(panel, 'error');
  panel.setGearLights('off');                                             // the app's first write (none at open)
  await settle(120);
  assert.match(errors.at(-1)?.message || panel.history.join(' '), /no answer within 0.05 s/);
  assert.equal(panel.sending, false);
  assert.equal(panel.stuck, true);
  assert.match(stuck[0]?.message, /stopped answering\. Unplug it and plug it back in, then click Reconnect/);
  const starts = () => panel.history.filter((l) => / start sendFeatureReport/.test(l)).length;
  assert.equal(starts(), 1);
  panel.setGearLights('green'); await settle(80);                          // only one write is ever outstanding
  assert.equal(starts(), 1);
  const r = await panel.tryWrite([0x07]);
  assert.equal(r.notSent, true);
  assert.match(panel.history.join('\n'), /end sendFeatureReport\(0, \[00\]\) 1 byte\(s\) after \d+ ms: no answer/);
});

test('reconnect after a stuck write: close, open, one write again', async () => {
  const s = await setup({ hangFeature: 'once', getFeature: 'none' });
  s.panels.panelOptions.writeTimeoutMs = 50;
  const panel = await s.panels.connect();
  const m = s.bus.panels[0];
  panel.setGearLights('green');
  await settle(100);
  assert.equal(panel.stuck, true);
  assert.equal(m.reports.length, 0);
  const w = await panel.reconnect();
  assert.equal(w.ok, true);
  assert.equal(panel.stuck, false);
  assert.equal(m.hidDevice.opens, 2);
  assert.deepEqual(m.reports.map((r) => toHex(r.bytes)), ['07']);
  assert.match(panel.history.join('\n'), /reconnect: closing and opening/);
  assert.match(panel.history.join('\n'), /sendFeatureReport\(0, \[07\]\) 1 byte\(s\): accepted \(\d+ ms\)/);
});

test('a panel that wedges after get feature: the library never asks on its own, so the lights keep working', async () => {
  const bus = createMockSwitchPanels(1, { wedgeOnGetFeature: true });
  const m = bus.panels[0];
  const panels = new SwitchPanels({ hid: bus.hid, firstWriteDelayMs: 0, writeTimeoutMs: 50 });   // default: readOnOpen off
  const panel = await panels.connect();
  for (const c of ['green', 'red', 'off', 'green']) { panel.setGearLights(c); await settle(10); }
  assert.equal(m.getFeatureCalls, 0, 'no automatic receiveFeatureReport');
  assert.equal(panel.stuck, false);
  assert.deepEqual(m.shown, { nose: 'green', left: 'green', right: 'green' });
  // asked on purpose (the lab's Read back): it fails and every later write hangs; the library stops and says so
  await assert.rejects(m.hidDevice.receiveFeatureReport(0), /Failed to receive the feature report/);
  panel.setGearLights('red'); await settle(100);
  assert.equal(panel.stuck, true);
  panel.setGearLights('green'); await settle(80);
  assert.equal(panel.history.filter((l) => / start /.test(l) && /\[38\]|\[07\]/.test(l)).slice(-1)[0]?.includes('[38]'), true, 'nothing sent after the stuck write');
  // reconnect (close + open) clears it
  const w = await panel.reconnect();
  assert.equal(w.ok, true);
  assert.deepEqual(m.shown, { nose: 'green', left: 'green', right: 'green' });
  assert.equal(m.getFeatureCalls, 1);
});

test('defaults for a real panel: no switch request and no light write at open, first app write waits ~300 ms, 1 byte, bits 6-7 clear', async () => {
  const bus = createMockSwitchPanels(1);
  let asked = 0;
  const orig = bus.panels[0].hidDevice.receiveFeatureReport.bind(bus.panels[0].hidDevice);
  bus.panels[0].hidDevice.receiveFeatureReport = (...a) => { asked++; return orig(...a); };
  const panels = new SwitchPanels({ hid: bus.hid });
  const t0 = Date.now();
  const panel = await panels.connect();
  assert.ok(Date.now() - t0 < 200, 'connect does not wait for the first write');
  assert.equal(asked, 0);
  assert.equal(panel.known, false);
  await settle(400);
  assert.equal(bus.panels[0].reports.length, 0, 'nothing written at open: the lights stay as they are');
  // the first write the app asks for right after open still waits for the ~300 ms settle time
  const bus2 = createMockSwitchPanels(1), p2 = await new SwitchPanels({ hid: bus2.hid }).connect();
  p2.setGearLights('green');
  await settle(150);
  assert.equal(bus2.panels[0].reports.length, 0, 'no write in the first 150 ms');
  await settle(250);
  assert.equal(bus2.panels[0].reports.length, 1);
  // the real panel's descriptor: 6 light bits + 2 padding bits = exactly 1 byte
  assert.deepEqual([panel.route.how, panel.route.reportId, panel.route.bytes], ['feature', 0, 1]);
  panel.setGearLights('yellow'); await settle(10);
  const all = bus.panels[0].reports.map((r) => [...r.bytes]);
  assert.ok(all.every((b) => b.length === 1 && (b[0] & 0xc0) === 0), JSON.stringify(all));
  assert.equal(all.at(-1)[0], 0x3f);
});

test('sendRaw / stopRaw: exact bytes (feature or output report), then back to the gear light colors', async () => {
  const { bus, panels } = await setup({ getFeature: 'none' });
  const panel = await panels.connect();
  const m = bus.panels[0];
  panel.setGearLights('green'); await settle(5);
  panel.sendRaw([0x3f]); await settle(5);
  assert.equal(toHex(m.reports.at(-1).bytes), '3f');
  assert.deepEqual(m.shown, { nose: 'yellow', left: 'yellow', right: 'yellow' });
  panel.setGearLights('red'); await settle(5);                             // app updates wait while raw is on
  assert.equal(toHex(m.reports.at(-1).bytes), '3f');
  panel.sendRaw([0x3f]); await settle(5);                                  // the same bytes again are sent again
  assert.equal(m.reports.filter((r) => toHex(r.bytes) === '3f').length, 2);
  panel.sendRaw([0x01, 0x02, 300], { how: 'output', reportId: 0 }); await settle(5);
  assert.equal(toHex(m.hidDevice.outputs.at(-1).bytes), '01 02 ff');
  assert.match(panel.history.at(-1), /sendReport\(0, \[01 02 ff\]\) 3 byte\(s\): accepted/);
  panel.stopRaw(); await settle(5);
  assert.deepEqual(m.shown, { nose: 'red', left: 'red', right: 'red' });
  assert.throws(() => panel.sendRaw([]), /at least one byte/);
});

test('lightRoute: the gear light write follows the descriptor (report id, size, feature or output)', async () => {
  const { lightRoute } = await import('../src/index.js');
  const item = (size, count, more = {}) => ({ reportSize: size, reportCount: count, ...more });
  assert.deepEqual(lightRoute({ collections: [] }), { how: 'feature', reportId: 0, bytes: 1, from: 'published sources (the browser gave no descriptor)' });
  // a feature report with its own report id and 13 bits -> that id, 2 bytes; found inside a nested collection
  let r = lightRoute({ collections: [{ inputReports: [{ reportId: 0, items: [item(1, 24)] }], children: [{ featureReports: [{ reportId: 2, items: [item(1, 6), item(1, 7, { isConstant: true })] }] }] }] });
  assert.deepEqual([r.how, r.reportId, r.bytes], ['feature', 2, 2]);
  // no feature report, an output report: sendReport with its id and size
  r = lightRoute({ collections: [{ outputReports: [{ reportId: 0, items: [item(8, 1)] }] }] });
  assert.deepEqual([r.how, r.reportId, r.bytes], ['output', 0, 1]);
  assert.match(r.from, /no feature report/);
  // the panel then writes exactly that
  const bus = createMockSwitchPanels(1, { getFeature: 'none', collections: [{ featureReports: [{ reportId: 3, items: [item(8, 2)] }] }] });
  const panel = await new SwitchPanels({ hid: bus.hid, firstWriteDelayMs: 0 }).connect();
  panel.setGearLights('green'); await settle(10);
  assert.deepEqual([bus.panels[0].reports.at(-1).reportId, toHex(bus.panels[0].reports.at(-1).bytes)], [3, '07 00']);
  const bus2 = createMockSwitchPanels(1, { getFeature: 'none', collections: [{ outputReports: [{ reportId: 0, items: [item(8, 1)] }] }] });
  const p2 = await new SwitchPanels({ hid: bus2.hid, firstWriteDelayMs: 0 }).connect();
  p2.setGearLights('red'); await settle(10);
  assert.equal(toHex(bus2.panels[0].hidDevice.outputs.at(-1).bytes), '38');
  assert.match(p2.history[0], /via sendReport, report id 0, 1 byte/);
});

test('tryWrite: one write now, with its exact error', async () => {
  const { panels } = await setup({ getFeature: 'none', failFeature: true });
  const panel = await panels.connect();
  let r = await panel.tryWrite([0x07, 0], { how: 'feature', reportId: 0 });
  assert.deepEqual([r.ok, r.call], [false, 'sendFeatureReport(0, [07 00]) 2 byte(s)']);
  assert.match(r.error, /NotAllowedError: Failed to write the feature report/);
  r = await panel.tryWrite([0x07], { how: 'output', reportId: 0 });
  assert.equal(r.ok, true);
  assert.match(panel.history.join('\n'), /try sendReport\(0, \[07\]\) 1 byte\(s\): accepted/);
});

test('identify blinks the panel number in yellow, then restores app lights set meanwhile', async () => {
  const { bus, panels } = await setup({}, 2);
  const a = await panels.connect(), b = await panels.connect();
  assert.deepEqual([a.id, b.id], ['panel 1', 'panel 2']);
  b.setGearLights('green');
  b.identify(450);
  await settle(20);
  assert.deepEqual(bus.panels[1].shown, { nose: 'yellow', left: 'yellow', right: 'off' });
  b.setGearLights({ right: 'red' });                                       // app keeps updating during identify
  await settle(330);
  assert.deepEqual(bus.panels[1].shown, { nose: 'off', left: 'off', right: 'off' });   // blink off phase
  await settle(200);
  assert.deepEqual(bus.panels[1].shown, { nose: 'green', left: 'green', right: 'red' });
  assert.equal(bus.panels[0].reports.length, 0);                           // panel 1 untouched (nothing written at open)
});

test('several panels: numbering, already-connected error, unplug, replug, forget', async () => {
  const { bus, panels } = await setup({ getFeature: 'none' }, 3);
  const a = await panels.connect(), b = await panels.connect();
  bus.pickNext(0);
  await assert.rejects(panels.connect(), /already connected/);
  bus.panels[1].flip('TAXI');
  assert.equal(b.state.switches.TAXI, true);
  assert.equal(a.state.switches.TAXI, false);
  bus.panels[0].unplug(); await settle();
  assert.deepEqual(panels.panels.map((p) => p.id), ['panel 2']);
  const c = await panels.connect();                                        // lowest free number is reused
  assert.equal(c.id, 'panel 1');
  bus.panels[0].plugIn(); await settle();                                  // allowed before: opens without a click
  assert.deepEqual(panels.panels.map((p) => p.id).sort(), ['panel 1', 'panel 2', 'panel 3']);
  await panels.forget(b);
  assert.equal(panels.panels.length, 2);
  await panels.forgetAll();
  assert.equal(panels.panels.length, 0);
  assert.deepEqual(await bus.hid.getDevices(), []);
  const again = new SwitchPanels({ hid: bus.hid });
  assert.deepEqual(await again.reconnect(), []);
});

test('reconnect reopens allowed panels without a chooser', async () => {
  const { bus, panels } = await setup({}, 2);
  await panels.connect(); await panels.connect();
  for (const p of [...panels.panels]) await p.close();
  const fresh = new SwitchPanels({ hid: bus.hid, readOnOpen: true });
  const list = await fresh.reconnect();
  assert.equal(list.length, 2);
  assert.ok(list.every((p) => p.connected && p.known));
});
