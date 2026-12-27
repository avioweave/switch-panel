// panels.js - finds switch panels and keeps one SwitchPanel per physical panel, for any number of panels.
//
//   const panels = new SwitchPanels();
//   panels.addEventListener('connect', (e) => { const panel = e.detail.panel; ... add listeners ... });
//   button.onclick = () => panels.connect();   // shows the browser's chooser (needs a click)
//   panels.reconnect();                        // on page load: reopens panels the site may already use, no clicks
//
// Telling panels apart: WebHID gives no serial number, so each panel gets the lowest free number (panel 1,
// panel 2 ...) in the order it is opened. After a reload the browser may hand the panels back in a different
// order; panel.identify() blinks a panel's number on its own gear lights. There is no pairing step: the whole panel
// (switches AND lights) is one HID device, so one chooser pick = one complete panel.
//
// Events: 'connect' { panel }, 'disconnect' { panel }, 'error' { message }.
import { VENDOR_ID, PRODUCT_ID } from './protocol.js';
import { SwitchPanel } from './panel.js';

export const FILTERS = [{ vendorId: VENDOR_ID, productId: PRODUCT_ID }];
const isPanel = (d) => d.vendorId === VENDOR_ID && d.productId === PRODUCT_ID;

export class SwitchPanels extends EventTarget {
  /**
   * @param {object} o  { hid (default navigator.hid; tests pass a mock), reverseGear, readOnOpen (default false: a real
   *   panel's first request at open never finished, so the switch report waits for the first touch), writeTimeoutMs,
   *   firstWriteDelayMs }
   */
  constructor(o = {}) {
    super();
    this.hid = o.hid || globalThis.navigator?.hid || null;
    this.panelOptions = { reverseGear: !!o.reverseGear, readOnOpen: !!o.readOnOpen, writeTimeoutMs: o.writeTimeoutMs, firstWriteDelayMs: o.firstWriteDelayMs };
    this.panels = [];
    this.opening = new Set();                  // devices being opened right now (a plug-in event can race connect())
    if (this.hid) {
      // a panel the site was allowed to use is plugged in again: open it without a click
      this.hid.addEventListener('connect', (e) => { if (isPanel(e.device)) this._open(e.device).catch((err) => this._error(err.message)); });
      this.hid.addEventListener('disconnect', (e) => { const p = this.panels.find((x) => x.hidDevice === e.device); if (p) p.close(); });
    }
  }

  /** What this browser can do: { hid, secure } (WebHID needs Chrome or Edge, over https or localhost). */
  static support() {
    return { hid: !!globalThis.navigator?.hid, secure: globalThis.isSecureContext !== false };
  }

  _emit(type, detail) { const e = new Event(type); e.detail = detail; this.dispatchEvent(e); }
  _error(message) { this._emit('error', { message }); }

  /** Shows the browser's chooser (call it from a click). Resolves with the new SwitchPanel. */
  async connect() {
    if (!this.hid) throw new Error('This browser has no WebHID. Use Chrome or Edge on a computer.');
    const devices = await this.hid.requestDevice({ filters: FILTERS });
    if (!devices.length) throw new DOMException('No panel was picked.', 'NotFoundError');
    const fresh = devices.filter((d) => !this.panels.some((p) => p.hidDevice === d));
    if (!fresh.length) {
      // Chrome lists every switch panel under the same name, so picking the wrong row is easy
      throw new Error('That panel is already connected. Click Connect again and pick the other one in the list.');
    }
    const opened = [];
    for (const d of fresh) opened.push(await this._open(d));
    return opened[0];
  }

  /** Reopens every panel the site is already allowed to use (no chooser, no click needed). */
  async reconnect() {
    if (!this.hid) return [];
    const list = (await this.hid.getDevices()).filter(isPanel);
    const out = [];
    for (const d of list) out.push(await this._open(d).catch((e) => { this._error(e.message); return null; }));
    return out.filter(Boolean);
  }

  async _open(device) {
    const known = this.panels.find((p) => p.hidDevice === device);
    if (known || this.opening.has(device)) return known;
    this.opening.add(device);
    try {
      const number = this._freeNumber();
      const panel = new SwitchPanel(device, { ...this.panelOptions, number, id: `panel ${number}` });
      await panel.open();
      panel.addEventListener('disconnect', () => {
        this.panels = this.panels.filter((p) => p !== panel);
        this._emit('disconnect', { panel });
      });
      this.panels.push(panel);
      this._emit('connect', { panel });        // the app adds its listeners here ...
      panel._lastError = null;                 // an error from open() had no listener yet: report it again next time
      if (panel.readOnOpen) await panel.readState();   // ... then we ask where the switches are
      return panel;
    } finally { this.opening.delete(device); }
  }

  _freeNumber() { let n = 1; while (this.panels.some((p) => p.number === n)) n++; return n; }

  /** Disconnect one panel and drop the browser's permission for it (the next connect() shows the chooser). */
  async forget(panel) { await panel.forget(); }

  /** Disconnect every panel and drop every switch panel permission of this site (clean slate for testing). */
  async forgetAll() {
    for (const p of [...this.panels]) await p.forget();
    if (this.hid) for (const d of (await this.hid.getDevices()).filter(isPanel)) await d.forget?.();
  }
}
