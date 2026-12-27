// main.js - the demo page: a pretend airplane driven by one or more switch panels.
//
//   index.html                  real panels (Chrome / Edge): click Connect panel, pick the panel
//   index.html?mock=1           two pretend panels (add &panels=3 for three): click Connect panel once per panel,
//                               then click the pictures to work their switches
//   index.html?mock=1&read=0    the same, but the pretend panels don't answer the "where are your switches?"
//                               question, so the page waits for the first flip (what happens if a real panel doesn't)
// Without any panel the page shows a pretend panel ("preview") you can click, so it works everywhere.
import { SwitchPanels, createMockSwitchPanels } from '../src/index.js';
import { createAirplane, setSwitch, setMagneto, setGearLever, step, gearLights, readout } from './airplane.js';
import { drawPicture, hitTest, PICTURE_W, PICTURE_H } from './picture.js';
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
function wire(panel, label) {
  panel.addEventListener('switch', (e) => {
    setSwitch(plane, e.detail.control, e.detail.on);
    if (!e.detail.initial) log(`${label}: ${NAMES[e.detail.control]} ${e.detail.on ? 'ON (up)' : 'off (down)'}`);
  });
  panel.addEventListener('magneto', (e) => { setMagneto(plane, e.detail.position); log(`${label}: magneto knob ${e.detail.initial ? 'is on' : '→'} ${e.detail.position}`); });
  panel.addEventListener('gear', (e) => { setGearLever(plane, e.detail.position); log(`${label}: gear lever ${e.detail.initial ? 'is' : '→'} ${e.detail.position}`); });
  panel.addEventListener('error', (e) => log(`${label}: ⚠ ${e.detail.message}`));
}

// Mouse on a picture -> the pretend panel's switches (only pretend panels can be clicked; a real one is mirrored)
function clickable(canvas, mock) {
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * PICTURE_W / r.width, (e.clientY - r.top) * PICTURE_H / r.height]; };
  canvas.addEventListener('pointerdown', (e) => {
    const hit = hitTest(...pos(e));
    if (hit?.kind === 'switch') mock.flip(hit.name);
    if (hit?.kind === 'magneto') mock.setMagneto(hit.position);
    if (hit?.kind === 'gear') mock.setGear(hit.position);
  });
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
  if (mock) clickable(card.querySelector('canvas'), mock);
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
clickable($('preview'), previewBus.panels[0]);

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
    drawPicture(p.userData.ctx, { state: p.state, known: p.known, shown: p.shown });
    const hint = p.userData.card?.querySelector('.hint');
    if (hint) hint.textContent = p.known ? 'Switch positions known: the picture follows the panel.' : 'Flip any switch once so the page learns where they all are (the panel only reports changes).';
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
window.demo = { plane, panels, bus, preview, previewBus, tick };
