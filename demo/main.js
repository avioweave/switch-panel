// main.js - the demo page: a pretend airplane driven by one or more switch panels.
//
//   index.html                  real panels (Chrome / Edge): click Connect panel, pick the panel
//   index.html?mock=1           two pretend panels (add &panels=3 for three): click Connect panel once per panel,
//                               then click the pictures to work their switches
//   index.html?mock=1&read=0    the same, but the pretend panels don't answer the "where are your switches?"
//                               question, so the page waits for the first flip (what happens if a real panel doesn't)
//   index.html?mock=1&asreal=1  the pretend panels' pictures behave like a real panel's (see pageControls below)
// Without any panel the page shows a pretend panel ("preview") you can click, so it works everywhere.
import { SwitchPanels, createMockSwitchPanels, decodeInput } from '../src/index.js';
import { createAirplane, setSwitch, setMagneto, setGearLever, step, gearLights, readout } from './airplane.js';
import { drawPicture, hitTest, nearestMagneto, gearAt, PICTURE_W, PICTURE_H } from './picture.js';
import { drawAirplane } from './airplane-view.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const mockCount = params.has('mock') ? Math.max(1, Math.min(8, Number(params.get('panels')) || 2)) : 0;
const bus = mockCount ? createMockSwitchPanels(mockCount, { getFeature: params.get('read') === '0' ? 'none' : 'state' }) : null;
const panels = new SwitchPanels(bus ? { hid: bus.hid } : {});
const plane = createAirplane();
const canUseHid = !!bus || (SwitchPanels.support().hid && SwitchPanels.support().secure);

// ---------------------------------------------------------------- what the panel controls do
const NAMES = { BAT: 'MASTER BAT', ALT: 'MASTER ALT', AVIONICS: 'AVIONICS MASTER', FUEL: 'FUEL PUMP', DE_ICE: 'DE-ICE', PITOT: 'PITOT HEAT', COWL: 'COWL', PANEL: 'PANEL lights', BEACON: 'BEACON', NAV: 'NAV lights', STROBE: 'STROBE', TAXI: 'TAXI light', LANDING: 'LANDING light' };
const switchWords = (name, on) => `${NAMES[name]} ${on ? (name === 'COWL' ? 'CLOSE (up)' : 'ON (up)') : name === 'COWL' ? 'open (down)' : 'off (down)'}`;

// Controls set on a real panel's picture are kept in panel.userData.over until the hardware reports that control.
const overOf = (p) => (p.userData.over ||= { switches: {}, magneto: null, gear: null });
// What the page shows and uses for one panel: the panel's own report, with on-screen settings on top.
function viewState(p) {
  const o = overOf(p);
  return { switches: { ...p.state.switches, ...o.switches }, magneto: o.magneto ?? p.state.magneto, gear: o.gear ?? p.state.gear };
}

function wire(panel, label) {
  panel.addEventListener('switch', (e) => {
    delete overOf(panel).switches[e.detail.control];          // the hardware wins over the picture
    setSwitch(plane, e.detail.control, e.detail.on);
    if (!e.detail.initial) log(`${label}: ${switchWords(e.detail.control, e.detail.on)}`);
  });
  panel.addEventListener('magneto', (e) => { overOf(panel).magneto = null; setMagneto(plane, e.detail.position); log(`${label}: magneto knob ${e.detail.initial ? 'is on' : '→'} ${e.detail.position}`); });
  panel.addEventListener('gear', (e) => { overOf(panel).gear = null; setGearLever(plane, e.detail.position); log(`${label}: gear lever ${e.detail.initial ? 'is' : '→'} ${e.detail.position}`); });
  panel.addEventListener('error', (e) => log(`${label}: ⚠ ${e.detail.message}`));
}

// What a click or drag on a picture does. A pretend panel gets its switches worked (the library then reports them
// like real hardware). A web page can't move a real panel's switches, so a real panel's picture drives the pretend
// airplane directly and remembers the on-screen setting until the real control is moved.
function mockControls(mock) {
  const now = () => decodeInput(mock.bytes);
  return {
    flip: (name) => mock.flip(name),
    setMagneto: (pos) => { if (now().magneto !== pos) mock.setMagneto(pos); },
    setGear: (pos) => { if (now().gear !== pos) mock.setGear(pos); },
  };
}
function pageControls(panel, label) {
  const o = overOf(panel);
  return {
    flip: (name) => {
      const on = !viewState(panel).switches[name];
      o.switches[name] = on; setSwitch(plane, name, on); log(`${label}: ${switchWords(name, on)} (on screen)`);
    },
    setMagneto: (pos) => { if (viewState(panel).magneto !== pos) { o.magneto = pos; setMagneto(plane, pos); log(`${label}: magneto knob → ${pos} (on screen)`); } },
    setGear: (pos) => { if (viewState(panel).gear !== pos) { o.gear = pos; setGearLever(plane, pos); log(`${label}: gear lever → ${pos} (on screen)`); } },
  };
}

// Click a switch, a magneto word or a half of the gear lever; or drag the knob around, or the lever up and down.
function clickable(canvas, controls) {
  let drag = null;
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * PICTURE_W / r.width, (e.clientY - r.top) * PICTURE_H / r.height]; };
  canvas.addEventListener('pointerdown', (e) => {
    const hit = hitTest(...pos(e));
    if (!hit) return;
    canvas.setPointerCapture?.(e.pointerId);
    if (hit.kind === 'switch') controls.flip(hit.name);
    if (hit.kind === 'magneto') { controls.setMagneto(hit.position); drag = 'knob'; }
    if (hit.kind === 'knob') drag = 'knob';
    if (hit.kind === 'gear') { controls.setGear(hit.position); drag = 'gear'; }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const [x, y] = pos(e);
    if (drag === 'knob') { const p = nearestMagneto(x, y); if (p) controls.setMagneto(p); }
    if (drag === 'gear') controls.setGear(gearAt(y));
  });
  const letGo = () => { drag = null; };
  canvas.addEventListener('pointerup', letGo);
  canvas.addEventListener('pointercancel', letGo);
}

// ---------------------------------------------------------------- one card per connected panel
panels.addEventListener('connect', (e) => {
  const panel = e.detail.panel;
  const mock = bus?.panels.find((m) => m.hidDevice === panel.hidDevice);
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `<h3></h3> <button type="button" class="identify" title="Blinks this panel's number on its gear lights for 3 seconds">Identify</button>
    <button type="button" class="forget" title="Disconnect this panel and make the browser forget it">Disconnect &amp; forget</button>
    <p class="hint"></p><canvas width="${PICTURE_W}" height="${PICTURE_H}"></canvas>`;
  card.querySelector('h3').textContent = `Switch panel “${panel.id}”${mock ? ' (pretend)' : ''}`;
  card.querySelector('.identify').onclick = () => panel.identify();
  card.querySelector('.forget').onclick = () => panels.forget(panel).catch((err) => log('⚠ ' + err.message));
  panel.userData.card = card;
  panel.userData.ctx = card.querySelector('canvas').getContext('2d');
  const asReal = !mock || params.get('asreal') === '1';
  panel.userData.pretendClicks = !asReal;
  clickable(card.querySelector('canvas'), asReal ? pageControls(panel, panel.id) : mockControls(mock));
  wire(panel, panel.id);
  $('panelList').append(card);
  $('previewBox').hidden = true;                 // real (or pretend) panels replace the preview
  log(`${panel.id} connected`);
});
panels.addEventListener('disconnect', (e) => {
  e.detail.panel.userData.card?.remove();
  $('previewBox').hidden = panels.panels.length > 0;
  log(`${e.detail.panel.id} disconnected`);
});
panels.addEventListener('error', (e) => log('⚠ ' + e.detail.message));

// ---------------------------------------------------------------- the preview: a pretend panel for everyone
const previewBus = createMockSwitchPanels(1);
const previewPanels = new SwitchPanels({ hid: previewBus.hid });
previewPanels.addEventListener('connect', (e) => { wire(e.detail.panel, 'preview'); });
const preview = await previewPanels.connect();
preview.userData.ctx = $('preview').getContext('2d');
clickable($('preview'), mockControls(previewBus.panels[0]));

// ---------------------------------------------------------------- buttons on the page
$('connectBox').hidden = !canUseHid;
$('noHid').hidden = canUseHid;
$('connect').onclick = async () => {
  try { await panels.connect(); } catch (err) { if (err.name !== 'NotFoundError') log('⚠ ' + err.message); }
};
$('forgetAll').onclick = () => panels.forgetAll().then(() => log('All panels disconnected and forgotten.')).catch((err) => log('⚠ ' + err.message));
if (canUseHid) panels.reconnect();               // panels allowed on an earlier visit come back with no click

// ---------------------------------------------------------------- 20 times a second: run the airplane, light, draw
const rows = readout(plane).map(([label]) => {
  const tr = document.createElement('tr');
  tr.innerHTML = '<th></th><td class="value"></td><td class="why"></td>';
  tr.firstChild.textContent = label;
  $('systems').append(tr);
  return tr;
});
const planeCtx = $('airplane').getContext('2d');
function tick() {
  step(plane, 0.05);
  const lights = gearLights(plane);
  const all = [...panels.panels, ...($('previewBox').hidden ? [] : [preview])];
  for (const p of all) {
    p.setGearLights(lights);                     // unchanged lights are not sent again, so this is cheap
    drawPicture(p.userData.ctx, { state: viewState(p), known: p.known, sure: overOf(p).switches, shown: p.shown });
    const hint = p.userData.card?.querySelector('.hint');
    if (hint) {
      hint.textContent = p.userData.pretendClicks && p.known ? 'Pretend panel: click its switches, the magneto words or the gear lever (or drag the knob and the lever).'
        : p.known ? 'Switch positions known: the picture follows the panel. Clicking the picture works the pretend airplane too; moving the real control takes over again.'
        : 'Flip any switch once so the page learns where they all are (the panel only reports changes). Until then the picture shows “?”.';
    }
  }
  readout(plane).forEach(([, value, why], i) => {
    rows[i].children[1].textContent = value;
    rows[i].children[2].textContent = why;
  });
  drawAirplane(planeCtx, plane);
}
setInterval(tick, 50);
tick();

function log(text) {
  const logList = $('log');
  const li = document.createElement('li'); li.textContent = text;
  logList.prepend(li);
  while (logList.children.length > 14) logList.lastChild.remove();
}

// for tests and the browser console
window.demo = { plane, panels, bus, preview, previewBus, tick, viewState };
