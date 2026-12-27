// panel.js - one switch panel (USB 06A3:0D67): its 13 switches, the magneto knob, the landing gear lever, and the
// three landing gear lights.
//
// You normally don't create these yourself: SwitchPanels (panels.js) finds the devices and hands you one
// SwitchPanel per physical panel. Everything goes through ONE WebHID device, so there is nothing to pair: one pick
// in the browser's chooser = one panel.
//
// Events (a SwitchPanel is an EventTarget; every detail also has `panel`):
//   'switch'   { control: 'BAT' | 'ALT' | ... | 'LANDING', on, initial }    a two-position switch moved
//   'magneto'  { position: 'OFF' | 'R' | 'L' | 'BOTH' | 'START', initial }  the ignition knob moved
//   'gear'     { position: 'up' | 'down', initial }                          the landing gear lever moved
//   'input'    { bytes, value, state }                                       every raw report (testers, logs)
//   'disconnect', 'log', 'error' { message }
// `initial: true` marks the first report after connecting: every switch, the knob and the lever fire once so an
// app learns where everything already is (a switch panel's switches stay where they were left).
import { REPORT_BYTES, INPUT_BYTES, SWITCH_NAMES, decodeInput, looksLikeInput, inputValue, buildReport, decodeReport } from './protocol.js';

export class SwitchPanel extends EventTarget {
  /**
   * @param {HIDDevice} hidDevice  the panel (from navigator.hid)
   * @param {object} o  { id, number, reverseGear = false, readOnOpen = true }
   */
  constructor(hidDevice, o = {}) {
    super();
    this.hidDevice = hidDevice;
    this.id = o.id || 'panel';
    this.number = o.number || 0;               // 1, 2, 3 ... (SwitchPanels gives the lowest free number)
    this.reverseGear = !!o.reverseGear;        // the sources disagree on the gear bits (see protocol.js)
    this.readOnOpen = o.readOnOpen !== false;  // ask the panel where its switches are when it opens (see open())
    this.state = { switches: Object.fromEntries(SWITCH_NAMES.map((n) => [n, false])), magneto: null, gear: null };
    this.known = false;                        // true once the panel has told us where its switches are
    this.prev = null;
    this.output = { nose: 'off', left: 'off', right: 'off' };   // what the app asked the gear lights to show
    this.sent = null;                          // bytes of the last report the panel accepted
    this.sending = false;
    this.userData = {};                        // free space for your app
    this._onReport = (e) => this.handleReport(new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength));
  }

  get connected() { return !!this.hidDevice?.opened; }

  _emit(type, detail = {}) { const e = new Event(type); e.detail = { panel: this, ...detail }; this.dispatchEvent(e); }
  _log(message) { this._emit('log', { message }); }

  async open() {
    try { if (!this.hidDevice.opened) await this.hidDevice.open(); } catch (e) {
      throw new Error(`Could not open the panel (${e.message}). Quit any other program that uses it, unplug it, plug it back in and try again.`);
    }
    this.hidDevice.addEventListener('inputreport', this._onReport);
    this.featureBytes = featureLength(this.hidDevice) || REPORT_BYTES;
    this._log(`open: ${this.hidDevice.productName || 'switch panel'}, feature report ${this.featureBytes} byte(s)`);
    this.sent = null;
    this._flush();                             // gear lights off, so lights left on by another program go away
    // SwitchPanels calls readState() right after its 'connect' event, so your listeners are in place first.
    return this;
  }

  // The panel sends a report only when something moves. To learn where the switches already are, we ask for its
  // feature report: saitek-plugin-xplane documents that "Get Feature" returns the same three switch bytes. Only one
  // source says so and it is not confirmed on real hardware, so the answer is used only if it looks exactly like a
  // switch report (one magneto position, one gear position, unused bits clear). Otherwise nothing happens and the
  // first real report (flip any switch) fills in everything, because every report carries every switch.
  async readState() {
    if (this.known || typeof this.hidDevice.receiveFeatureReport !== 'function') return false;
    try {
      const dv = await Promise.race([this.hidDevice.receiveFeatureReport(0), new Promise((_, no) => setTimeout(() => no(new Error('no answer')), 500))]);
      let u8 = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
      if (u8.length === INPUT_BYTES + 1 && u8[0] === 0) u8 = u8.slice(1);   // some systems put the report id first
      if (!looksLikeInput(u8)) { this._log(`get feature: ${u8.length} byte(s) that don't look like switches, ignored`); return false; }
      if (this.known) return false;            // a real report arrived meanwhile: it wins
      this._log('get feature: switch positions read');
      this.handleReport(u8.slice(0, INPUT_BYTES));
      return true;
    } catch (e) { this._log(`get feature: ${e.message}`); return false; }
  }

  // ---------------------------------------------------------------- input
  handleReport(bytes) {
    const now = decodeInput(bytes);
    if (this.reverseGear && now.gear) now.gear = now.gear === 'up' ? 'down' : 'up';
    const initial = !this.prev;
    const old = this.prev || { switches: {}, magneto: null, gear: null };
    this.prev = now;
    this.known = true;
    this.state = { switches: now.switches, magneto: now.magneto || this.state.magneto, gear: now.gear || this.state.gear };
    this._emit('input', { bytes, value: inputValue(bytes), state: this.state });
    for (const n of SWITCH_NAMES) if (initial || now.switches[n] !== old.switches[n]) this._emit('switch', { control: n, on: now.switches[n], initial });
    if (now.magneto && now.magneto !== old.magneto) this._emit('magneto', { position: now.magneto, initial });
    if (now.gear && now.gear !== old.gear) this._emit('gear', { position: now.gear, initial });
  }

  // ---------------------------------------------------------------- output: the three gear lights
  /**
   * Set the gear lights. Colors: 'off', 'green', 'red', 'yellow' (green + red together).
   *   setGearLights({ nose: 'green', left: 'red' })   lights not listed keep their color
   *   setGearLights('green')                          all three
   */
  setGearLights(lights) {
    const t = this._target();
    const map = typeof lights === 'string' ? { nose: lights, left: lights, right: lights } : lights;
    const next = { ...t, ...map };
    buildReport(next);                         // throws now (not later inside the USB queue) on a bad color
    Object.assign(t, next);
    this._flush();
  }
  /** One light: setGearLight('left', 'red') */
  setGearLight(name, color) { this.setGearLights({ [name]: color }); }
  /** All three lights off. */
  clear() { this.setGearLights('off'); }
  /** What the lights show right now (decoded from the last byte the panel accepted), e.g. for an on-page mirror. */
  get shown() { return this.sent ? decodeReport(this.sent) : null; }
  // While identify() blinks, app updates are kept aside and shown when it ends.
  _target() { return this._identifyTimer ? this._keep : this.output; }

  /** Blink the panel's number on its lights (panel 1 = nose, 2 = nose + left, 3+ = all three), yellow, for `ms`. */
  identify(ms = 3000) {
    if (!this._identifyTimer) this._keep = this.output;
    const count = Math.max(1, Math.min(3, this.number || 1));
    let on = false;
    const blink = () => {
      on = !on;
      this.output = Object.fromEntries(['nose', 'left', 'right'].map((n, i) => [n, on && i < count ? 'yellow' : 'off']));
      this._flush();
    };
    clearInterval(this._blinkTimer); clearTimeout(this._identifyTimer);
    this._identifyTimer = setTimeout(() => {
      clearInterval(this._blinkTimer); this._identifyTimer = null; this.output = this._keep; this._flush();
    }, ms);
    this._blinkTimer = setInterval(blink, 300);
    blink();
  }

  // One report on its way at a time. Anything set while it travels is sent next (newest wins); a report that
  // matches the last one sent is skipped, so apps can call setGearLights() every frame for free.
  async _flush() {
    if (this.sending || !this.connected) return;
    const report = buildReport(this.output);
    if (this.sent && report[0] === this.sent[0]) return;
    this.sending = true;
    try {
      // send exactly as many bytes as the panel's descriptor asks for (1 per the sources), padded with zeros
      const data = new Uint8Array(this.featureBytes || REPORT_BYTES);
      data.set(report.slice(0, data.length));
      await this.hidDevice.sendFeatureReport(0, data);
      this.sent = report;
    } catch (e) {
      this.sent = null;
      this._emit('error', { message: `Could not set the gear lights (${e.message})` });
      this.sending = false;
      return;
    }
    this.sending = false;
    this._flush();                             // something newer may have been set meanwhile
  }

  /** Resolves when everything set so far has reached the panel (handy in tests). */
  async settled() { while (this.sending) await new Promise((r) => setTimeout(r, 1)); }

  async close() {
    if (this.closed) return;                   // a forget() and an unplug event can both arrive
    this.closed = true;
    clearTimeout(this._identifyTimer); clearInterval(this._blinkTimer);
    this.hidDevice.removeEventListener('inputreport', this._onReport);
    try { if (this.hidDevice.opened) await this.hidDevice.close(); } catch { /* already gone */ }
    this._emit('disconnect');
  }

  /** Close, and make the browser forget the permission, so the next connect() shows the chooser again. */
  async forget() { await this.close(); await this.hidDevice.forget?.(); }
}

// How many bytes the panel's feature report has, from the HID report descriptor Chrome hands us
// (sum of reportSize x reportCount bits). Null if the browser does not say.
function featureLength(dev) {
  for (const c of dev.collections || []) {
    const r = (c.featureReports || []).find((x) => (x.reportId || 0) === 0);
    if (r?.items?.length) return Math.ceil(r.items.reduce((n, it) => n + (it.reportSize || 0) * (it.reportCount || 0), 0) / 8) || null;
  }
  return null;
}
