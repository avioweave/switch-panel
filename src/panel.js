// panel.js - one switch panel (USB 06A3:0D67): its 13 switches, the magneto knob, the landing gear lever, and the
// three landing gear lights.
//
// You normally don't create these yourself: SwitchPanels (panels.js) finds the devices and hands you one
// SwitchPanel per physical panel. Everything goes through ONE WebHID device, so there is nothing to pair: one pick
// in the browser's chooser = one panel.
//
// Events (a SwitchPanel is an EventTarget; every detail also has `panel`):
//   'switch'   { control: 'BAT' | 'ALT' | ... | 'LANDING', on, initial }    a two-position switch moved
//   'magneto'  { position: 'OFF' | 'L' | 'R' | 'BOTH' | 'START', initial }  the ignition knob moved
//   'gear'     { position: 'up' | 'down', initial }                          the landing gear lever moved
//   'input'    { bytes, value, state }                                       every raw report (testers, logs)
//   'disconnect', 'log', 'error' { message }
// `history` keeps the last 60 log and error lines (with the time), including the ones from open() that happen before
// your 'connect' listener exists, so a tester can show exactly what was sent to the panel and what it answered.
// 'stuck' { message } fires when a light write gets no answer: the panel stopped answering, no more writes are sent
// until reconnect() (Chrome runs one HID request per device at a time, so a stuck write holds up everything after it).
// `initial: true` marks the first report after connecting: every switch, the knob and the lever fire once so an
// app learns where everything already is (a switch panel's switches stay where they were left).
import { REPORT_BYTES, INPUT_BYTES, SWITCH_NAMES, decodeInput, looksLikeInput, inputValue, buildReport, decodeReport, toHex } from './protocol.js';

const WRITE_TIMEOUT_MS = 2000;                 // a light write that takes longer than this is reported as an error
const FIRST_WRITE_DELAY_MS = 300;              // wait this long after opening before the first light write
export const STUCK_WORDS = 'The panel stopped answering. Unplug it and plug it back in, then click Reconnect.';

export class SwitchPanel extends EventTarget {
  /**
   * @param {HIDDevice} hidDevice  the panel (from navigator.hid)
   * @param {object} o  { id, number, reverseGear = false, readOnOpen = false, writeTimeoutMs = 2000,
   *                       firstWriteDelayMs = 300 }
   */
  constructor(hidDevice, o = {}) {
    super();
    this.hidDevice = hidDevice;
    this.id = o.id || 'panel';
    this.number = o.number || 0;               // 1, 2, 3 ... (SwitchPanels gives the lowest free number)
    this.reverseGear = !!o.reverseGear;        // the sources disagree on the gear bits (see protocol.js)
    this.readOnOpen = !!o.readOnOpen;          // ask the panel where its switches are when it opens (off: see readState)
    this.state = { switches: Object.fromEntries(SWITCH_NAMES.map((n) => [n, false])), magneto: null, gear: null };
    this.known = false;                        // true once the panel has told us where its switches are
    this.prev = null;
    this.output = { nose: 'off', left: 'off', right: 'off' };   // what the app asked the gear lights to show
    this.sent = null;                          // bytes of the last report the panel accepted
    this.sending = false;
    this.raw = null;                           // sendRaw(): exact bytes to send instead of the gear light colors
    this.lastWrite = null;                     // { bytes, how, reportId, ok, error, at } of the last light write
    this.history = [];                         // recent log/error lines, see the note at the top
    this.writeTimeoutMs = o.writeTimeoutMs || WRITE_TIMEOUT_MS;
    this.firstWriteDelayMs = o.firstWriteDelayMs ?? FIRST_WRITE_DELAY_MS;
    this.stuck = false;                        // a write got no answer: nothing more is sent until reconnect()
    this._ready = false;                       // false until firstWriteDelayMs after open
    this._asked = false;                       // false until the app sets the lights (or identify / sendRaw): until
                                               // then nothing is written, so the panel's lights stay as they are
    this.userData = {};                        // free space for your app
    this._onReport = (e) => this.handleReport(new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength));
  }

  get connected() { return !!this.hidDevice?.opened; }

  _emit(type, detail = {}) { const e = new Event(type); e.detail = { panel: this, ...detail }; this.dispatchEvent(e); }
  _note(message) {
    const t = new Date();
    this.history.push(`${t.toTimeString().slice(0, 8)}.${String(t.getMilliseconds()).padStart(3, '0')} ${message}`);
    if (this.history.length > 100) this.history.shift();
  }
  _log(message) { this._note(message); this._emit('log', { message }); }
  // the same error (same `key`) is reported once, not on every retry (the demo retries 20 times a second); every
  // attempt still goes into history
  _error(message, key = message) {
    this._note('ERROR ' + message);
    if (key === this._lastError) return;
    this._lastError = key;
    this._emit('error', { message });
  }

  async open() {
    try { if (!this.hidDevice.opened) await this.hidDevice.open(); } catch (e) {
      throw new Error(`Could not open the panel (${e.message}). Quit any other program that uses it, unplug it, plug it back in and try again.`);
    }
    this.hidDevice.addEventListener('inputreport', this._onReport);
    // How the gear lights are written, sized from the panel's own report descriptor (see lightRoute below)
    this.route = lightRoute(this.hidDevice);
    this.featureBytes = this.route.bytes;
    this._log(`open: ${this.hidDevice.productName || 'switch panel'}; gear lights via ${routeWords(this.route)}`);
    this.sent = null;
    // Nothing is written at open: the panel's lights stay exactly as they are until the app sets them (a refresh used
    // to turn them off before the page even knew where the gear lever was).
    this._settle();
    // SwitchPanels calls readState() right after its 'connect' event (only with readOnOpen), so your listeners are
    // in place first.
    return this;
  }

  // The first light write waits a moment after open (on a real panel a write sent right at open never finished,
  // and every later request queued up behind it).
  _settle() {
    this._ready = false;
    clearTimeout(this._readyTimer);
    const go = () => { this._ready = true; return this._flush(); };
    if (!this.firstWriteDelayMs) return go();
    return new Promise((res) => { this._readyTimer = setTimeout(() => res(go()), this.firstWriteDelayMs); });
  }

  /**
   * After the panel stopped answering: close and reopen the device, then send the current lights again (if the app
   * has set any).
   * Resolves with `lastWrite` ({ ok, error, ... }); `stuck` is true again if that write got no answer either.
   */
  async reconnect() {
    this._log('reconnect: closing and opening the device again');
    try { if (this.hidDevice.opened) await this.hidDevice.close(); } catch (e) { this._note(`reconnect: close failed (${errWords(e)})`); }
    try { await this.hidDevice.open(); } catch (e) {
      const error = errWords(e);
      this._error(`Could not open the panel again (${error}). Unplug it, plug it back in and try again.`);
      return { ok: false, error };
    }
    this.stuck = false; this.sending = false; this.sent = null; this._sentKey = null; this._lastError = null;
    await this._settle();
    await this.settled();
    return this.lastWrite;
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
      if (!looksLikeInput(u8)) { this._log(`get feature: ${u8.length} byte(s) ${toHex(u8)} don't look like switches, ignored`); return false; }
      if (this.known) return false;            // a real report arrived meanwhile: it wins
      this._log(`get feature: switch positions read (${toHex(u8)})`);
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
    this._asked = true;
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
    this._asked = true;
    if (this.raw) this.stopRaw();              // identify shows the number, not the lab's bytes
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
    if (this.sending || this.stuck || !this._ready || !this._asked || !this.connected) return;
    const raw = this.raw;
    let data;
    if (raw) data = raw.bytes.slice();
    else {
      // send exactly as many bytes as the panel's descriptor declares (1 per the sources), padded with zeros
      data = new Uint8Array(this.route.bytes || REPORT_BYTES);
      data.set(buildReport(this.output).slice(0, data.length));
    }
    const how = raw?.how || this.route.how, reportId = raw ? raw.reportId : this.route.reportId;
    const key = `${how}:${reportId}:${toHex(data)}`;
    if (this.sent && this._sentKey === key) return;
    this.sending = true;
    const at = new Date();
    const what = `${how === 'output' ? 'sendReport' : 'sendFeatureReport'}(${reportId}, [${toHex(data)}]) ${data.length} byte(s)`;
    try {
      const ms = await this._write(how, reportId, data, what);
      this.sent = data.slice(0, REPORT_BYTES);
      this._sentKey = key;
      this._lastError = null;
      this.lastWrite = { bytes: data, how, reportId, ok: true, error: null, at, ms };
      this._log(`${what}: accepted (${ms} ms)`);
    } catch (e) {
      this.sent = null;
      this._sentKey = null;
      const err = errWords(e);
      this.lastWrite = { bytes: data, how, reportId, ok: false, error: err, at, noAnswer: !!e.noAnswer };
      this._error(`Could not set the gear lights: ${what} failed (${err})`, err);
      if (e.noAnswer) this._stuck(what);
      this.sending = false;
      return;
    }
    this.sending = false;
    this._flush();                             // something newer may have been set meanwhile
  }

  // A write got no answer. The browser's request is still pending (the timeout only stops waiting), and the browser
  // runs one request per device at a time, so anything sent now would only queue behind it: stop sending.
  _stuck(what) {
    this.stuck = true;
    this._note(`stuck: ${what} got no answer; nothing more is sent until reconnect()`);
    this._emit('stuck', { message: STUCK_WORDS });
  }

  // One write with a time limit: a write that never finishes would otherwise block every later write without a word.
  // Logs when it started and when it ended; resolves with how many ms it took. A timeout error has noAnswer: true.
  async _write(how, reportId, data, what = `${how === 'output' ? 'sendReport' : 'sendFeatureReport'}(${reportId}, [${toHex(data)}]) ${data.length} byte(s)`) {
    let timer;
    const t0 = Date.now();
    this._note(`start ${what}`);
    const write = Promise.resolve().then(() => (how === 'output' ? this.hidDevice.sendReport(reportId, data) : this.hidDevice.sendFeatureReport(reportId, data)));
    let late = false;
    write.then(() => { if (late) this._note(`late: ${what} finished after ${Date.now() - t0} ms (still waiting for reconnect)`); },
      (e) => { if (late) this._note(`late: ${what} failed after ${Date.now() - t0} ms (${errWords(e)})`); });
    try {
      await Promise.race([write, new Promise((_, no) => {
        timer = setTimeout(() => { late = true; no(Object.assign(new Error(`no answer within ${this.writeTimeoutMs / 1000} s`), { noAnswer: true })); }, this.writeTimeoutMs);
      })]);
      return Date.now() - t0;
    } catch (e) {
      this._note(`end ${what} after ${Date.now() - t0} ms: ${errWords(e)}`);
      throw e;
    } finally { clearTimeout(timer); }
  }

  /**
   * For testers: one write right now, outside the normal queue, and its result: { ok, error, call }.
   * how 'feature' | 'output'. Recorded in `history` and `lastWrite`. Does not change what the lights normally use.
   */
  async tryWrite(bytes, { how = 'feature', reportId = 0 } = {}) {
    while (this.sending) await new Promise((r) => setTimeout(r, 2));
    const data = Uint8Array.from(Array.from(bytes, (b) => Math.max(0, Math.min(255, Number(b) | 0))));
    const call = `${how === 'output' ? 'sendReport' : 'sendFeatureReport'}(${reportId}, [${toHex(data)}]) ${data.length} byte(s)`;
    if (this.stuck) return { ok: false, error: 'not sent: the panel stopped answering (Reconnect first)', call, noAnswer: false, notSent: true };
    this.sending = true;
    try {
      const ms = await this._write(how, reportId, data, call);
      this.lastWrite = { bytes: data, how, reportId, ok: true, error: null, at: new Date(), ms };
      this._log(`try ${call}: accepted (${ms} ms)`);
      return { ok: true, error: null, call, ms };
    } catch (e) {
      const error = errWords(e);
      this.lastWrite = { bytes: data, how, reportId, ok: false, error, at: new Date(), noAnswer: !!e.noAnswer };
      this._note(`try ${call}: FAILED (${error})`);
      if (e.noAnswer) this._stuck(call);
      return { ok: false, error, call, noAnswer: !!e.noAnswer };
    } finally { this.sending = false; this._sentKey = null; this.sent = null; }
  }

  /**
   * For testers: send these exact bytes and keep sending them instead of the gear light colors, until stopRaw().
   * Each byte 0-255; values the sources don't describe are allowed on purpose, to see what a real panel does.
   * opts: { how: 'feature' | 'output', reportId } (default: what the library normally uses, see `route`).
   * The number of bytes sent is the number given (the library normally sends `route.bytes`).
   */
  sendRaw(bytes, opts = {}) {
    const list = Array.from(bytes, (b) => Math.max(0, Math.min(255, Number(b) | 0)));
    if (!list.length) throw new RangeError('sendRaw needs at least one byte');
    const how = (opts.how || this.route?.how) === 'output' ? 'output' : 'feature';
    this.raw = { bytes: Uint8Array.from(list), how, reportId: opts.reportId === undefined ? (this.route?.reportId || 0) : Number(opts.reportId) | 0 };
    this._sentKey = null;                      // always send, even if the same bytes went out before
    this._asked = true;
    this._flush();
  }
  /** Go back to showing the colors set with setGearLights(). */
  stopRaw() { this.raw = null; this.sent = null; this._sentKey = null; this._flush(); }

  /** Resolves when everything set so far has reached the panel (handy in tests). */
  async settled() { while (this.sending) await new Promise((r) => setTimeout(r, 1)); }

  async close() {
    if (this.closed) return;                   // a forget() and an unplug event can both arrive
    this.closed = true;
    clearTimeout(this._identifyTimer); clearInterval(this._blinkTimer); clearTimeout(this._readyTimer);
    this.hidDevice.removeEventListener('inputreport', this._onReport);
    try { if (this.hidDevice.opened) await this.hidDevice.close(); } catch { /* already gone */ }
    this._emit('disconnect');
  }

  /** Close, and make the browser forget the permission, so the next connect() shows the chooser again. */
  async forget() { await this.close(); await this.hidDevice.forget?.(); }
}

const errWords = (e) => `${e?.name && e.name !== 'Error' ? e.name + ': ' : ''}${e?.message || e}`;
const bitsToBytes = (r) => Math.ceil((r.items || []).reduce((n, it) => n + (it.reportSize || 0) * (it.reportCount || 0), 0) / 8);

// How to write the gear lights, from the HID report descriptor Chrome hands us (HIDDevice.collections, nested
// collections too): { how: 'feature' | 'output', reportId, bytes, from }.
//   1. the descriptor declares a feature report: use ITS report id and its size (item bits rounded up to bytes);
//   2. no feature report but an output report: use sendReport with that report's id and size;
//   3. no description at all: feature report id 0, 1 byte, as the published sources say.
// Exported for tests.
export function lightRoute(dev) {
  const all = (key) => {
    const out = [];
    const walk = (cols) => { for (const c of cols || []) { for (const r of c[key] || []) if (bitsToBytes(r) > 0) out.push(r); walk(c.children); } };
    walk(dev?.collections);
    return out;
  };
  const feature = all('featureReports'), output = all('outputReports');
  const pick = (list) => list.find((r) => (r.reportId || 0) === 0) || list[0];
  if (feature.length) { const r = pick(feature); return { how: 'feature', reportId: r.reportId || 0, bytes: bitsToBytes(r), from: 'descriptor' }; }
  if (output.length) { const r = pick(output); return { how: 'output', reportId: r.reportId || 0, bytes: bitsToBytes(r), from: 'descriptor (it declares no feature report, so an output report is tried)' }; }
  return { how: 'feature', reportId: 0, bytes: REPORT_BYTES, from: 'published sources (the browser gave no descriptor)' };
}
export const routeWords = (r) => `${r.how === 'output' ? 'sendReport' : 'sendFeatureReport'}, report id ${r.reportId}, ${r.bytes} byte(s), from the ${r.from}`;
