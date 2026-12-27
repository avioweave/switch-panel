// Browser smoke test for the demo page (headless Chromium via Playwright).
//   python3 -m http.server 8765 &   then   node test/browser-demo.mjs http://127.0.0.1:8765/ [out-dir]
// Clicks the pictures with the real mouse, so every input goes through the library exactly like a real panel's
// reports would (mock HID device -> SwitchPanel -> events -> pretend airplane -> setGearLights -> feature report).
// Prints a pass/fail count and exits non-zero on any failure.
// require() honors NODE_PATH (ESM imports don't), so a shared Playwright install works: NODE_PATH=... node ...
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const base = process.argv[2] || 'http://127.0.0.1:8765/';
const out = process.argv[3] || '.';
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) pass++; else fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

// mouse helpers: picture coordinates -> page coordinates of a given canvas
async function point(selector, kind, name) {
  return page.evaluate(async ([selector, kind, name]) => {
    const { controlPoint, PICTURE_W, PICTURE_H } = await import('./demo/picture.js');
    const [x, y] = controlPoint(kind, name);
    document.querySelector(selector).scrollIntoView({ block: 'center' });
    const r = document.querySelector(selector).getBoundingClientRect();
    return [r.left + x * r.width / PICTURE_W, r.top + y * r.height / PICTURE_H];
  }, [selector, kind, name]);
}
async function click(selector, kind, name) {
  const [x, y] = await point(selector, kind, name);
  await page.mouse.click(x, y);
}
// color of one pixel of a canvas, in canvas coordinates
const pixel = (selector, x, y) => page.evaluate(([s, x, y]) => [...document.querySelector(s).getContext('2d').getImageData(x, y, 1, 1).data], [selector, x, y]);
async function lightPixel(selector, name) {
  const [x, y] = await page.evaluate(async (name) => (await import('./demo/picture.js')).controlPoint('light', name), name);
  return pixel(selector, x + 8, y);                       // a bit off center, away from the letter
}
const isGreen = (p) => p[1] > 200 && p[0] < 120;
const isRed = (p) => p[0] > 200 && p[1] < 100;
const isDark = (p) => p[0] < 80 && p[1] < 80;
const wait = (ms = 250) => page.waitForTimeout(ms);

// ---- 1. no panel: the pretend preview panel works by itself and drives the pretend airplane
await page.goto(base);
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
const ui = await page.evaluate(() => ({ connect: !document.getElementById('connectBox').hidden, preview: !document.getElementById('previewBox').hidden, known: demo.preview.known, rows: document.querySelectorAll('#systems tr').length }));
check('preview panel visible without hardware', ui.preview);
check('Connect shown (Chromium has WebHID on localhost)', ui.connect);
check('preview switch positions known at once (pretend panel answers the feature request)', ui.known);
check('systems table has 9 rows', ui.rows === 9, String(ui.rows));
await wait(300);
check('gear down with no battery: lights dark', isDark(await lightPixel('#preview', 'nose')));
await click('#preview', 'switch', 'BAT');
await wait(300);
let s = await page.evaluate(() => ({ lights: demo.preview.shown, mock: demo.previewBus.panels[0].shown, bat: demo.plane.switches.BAT }));
check('MASTER BAT click: battery on, three green gear lights', s.bat && Object.values(s.lights).every((c) => c === 'green'), JSON.stringify(s));
check('page mirror = byte the pretend panel received', JSON.stringify(s.lights) === JSON.stringify(s.mock));
check('nose light drawn green', isGreen(await lightPixel('#preview', 'nose')));
await click('#preview', 'magneto', 'START');
await wait(2200);
s = await page.evaluate(() => ({ running: demo.plane.running, engine: document.querySelectorAll('#systems tr')[2].textContent }));
check('START without FUEL PUMP: cranks but no start', !s.running && /no fuel pressure/.test(s.engine), s.engine);
await click('#preview', 'switch', 'FUEL');
await wait(2200);
await click('#preview', 'magneto', 'BOTH');
await wait(800);
s = await page.evaluate(() => ({ running: demo.plane.running, rpm: Math.round(demo.plane.rpm), mag: demo.preview.state.magneto }));
check('FUEL PUMP + START, back to BOTH: engine running', s.running && s.mag === 'BOTH' && s.rpm > 2000, JSON.stringify(s));
await click('#preview', 'switch', 'NAV');
await wait(200);
const nav = await pixel('#airplane', 210 - 170, 137);
check('NAV on: red left wingtip on the airplane picture', isRed(nav), JSON.stringify(nav));
await click('#preview', 'gear', 'up');
await wait(400);
s = await page.evaluate(() => ({ lights: demo.previewBus.panels[0].shown, gear: demo.preview.state.gear }));
check('gear lever up: lights red while the gear moves', s.gear === 'up' && Object.values(s.lights).every((c) => c === 'red'), JSON.stringify(s));
check('nose light drawn red', isRed(await lightPixel('#preview', 'nose')));
await wait(4500);
s = await page.evaluate(() => demo.previewBus.panels[0].shown);
check('gear up and stowed: lights off', Object.values(s).every((c) => c === 'off'), JSON.stringify(s));
await click('#preview', 'switch', 'BAT');                 // no electricity: the gear can't move
await click('#preview', 'gear', 'down');
await wait(1000);
s = await page.evaluate(() => ({ lights: demo.previewBus.panels[0].shown, gear: { ...demo.plane.gear } }));
check('battery off: gear stays up, lights dark', Object.values(s.lights).every((c) => c === 'off') && s.gear.nose === 0, JSON.stringify(s));
await click('#preview', 'switch', 'BAT');
await wait(4500);
s = await page.evaluate(() => demo.previewBus.panels[0].shown);
check('battery back on: gear comes down, three green', Object.values(s).every((c) => c === 'green'), JSON.stringify(s));
// drag the knob around (OFF ... START) and the gear lever, like a hand would
async function drag(selector, from, to) {
  const a = await point(selector, ...from), b = await point(selector, ...to);
  await page.mouse.move(...a); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8);
  await page.mouse.up();
}
await drag('#preview', ['knob'], ['magneto', 'L']);
await wait(200);
s = await page.evaluate(() => ({ mag: demo.preview.state.magneto, rpm: Math.round(demo.plane.rpm) }));
check('drag the knob toward L: magneto L (engine on one magneto)', s.mag === 'L', JSON.stringify(s));
await click('#preview', 'magneto', 'BOTH');
await drag('#preview', ['gear', 'down'], ['gear', 'up']);
await wait(200);
check('drag the gear lever up: lever up', await page.evaluate(() => demo.preview.state.gear === 'up'));
await drag('#preview', ['gear', 'up'], ['gear', 'down']);
await wait(4500);
await page.screenshot({ path: `${out}/demo-preview.png`, fullPage: true });
await page.locator('#preview').screenshot({ path: `${out}/picture-preview.png` });

// ---- 2. ?mock=1: two pretend panels through Connect
await page.goto(base + '?mock=1');
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.click('#connect'); await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#panelList .card').length === 2, null, { timeout: 10000 });
check('two panel cards after two Connect clicks', true);
check('preview hidden once panels are connected', await page.evaluate(() => document.getElementById('previewBox').hidden));
const c1 = '#panelList .card:nth-child(1) canvas', c2 = '#panelList .card:nth-child(2) canvas';
await click(c1, 'switch', 'BAT');
await click(c2, 'switch', 'LANDING');
await click(c2, 'switch', 'STROBE');
await wait(400);
s = await page.evaluate(() => ({
  known: demo.panels.panels.map((p) => p.known), sw: { ...demo.plane.switches },
  shown: demo.panels.panels.map((p) => p.shown), mock: demo.bus.panels.map((m) => m.shown),
}));
check('both panels known after connect', s.known.every(Boolean));
check('panel 1 battery, panel 2 landing + strobe reach the airplane', s.sw.BAT && s.sw.LANDING && s.sw.STROBE, JSON.stringify(s.sw));
check('both panels show three green lights', s.mock.every((m) => Object.values(m).every((c) => c === 'green')), JSON.stringify(s.mock));
check('each page mirror = its panel\'s received byte', JSON.stringify(s.shown) === JSON.stringify(s.mock));
await page.click('#panelList .card:nth-child(2) .identify');
await wait(120);
s = await page.evaluate(() => demo.bus.panels[1].shown);
check('Identify on panel 2 blinks nose + left yellow', s?.nose === 'yellow' && s?.left === 'yellow' && s?.right === 'off', JSON.stringify(s));
await page.screenshot({ path: `${out}/demo-mock.png`, fullPage: true });
await wait(3200);
s = await page.evaluate(() => demo.bus.panels[1].shown);
check('after Identify: back to three green', Object.values(s).every((c) => c === 'green'), JSON.stringify(s));
await page.click('#panelList .card:nth-child(1) .forget');
await wait();
check('Disconnect & forget removes the card', await page.evaluate(() => document.querySelectorAll('#panelList .card').length === 1));

// ---- 2b. ?mock=1&asreal=1: a panel's picture works like a real panel's (clicks drive the airplane directly, the
// picture changes, and the hardware's own report takes over again)
await page.goto(base + '?mock=1&panels=1&asreal=1');
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#panelList .card').length === 1, null, { timeout: 10000 });
await wait(200);
const rc = '#panelList .card canvas';
// the switch lever's tip, just under the "ON" word: light gray when the switch is up, dark when down
async function leverUp(name) {
  const [x, y] = await page.evaluate(async (n) => (await import('./demo/picture.js')).controlPoint('switch', n), name);
  const p = await pixel(rc, Math.round(x), Math.round(y - 30));
  return p[0] > 150;
}
check('real-style picture: NAV drawn down before the click', !(await leverUp('NAV')));
await click(rc, 'switch', 'NAV');
await click(rc, 'magneto', 'R');
await click(rc, 'gear', 'up');
await wait(200);
s = await page.evaluate(() => ({ nav: demo.plane.switches.NAV, mag: demo.plane.magneto, lever: demo.plane.lever, mockNav: demo.bus.panels[0].isOn('NAV'), view: demo.viewState(demo.panels.panels[0]) }));
check('on-screen clicks drive the airplane, not the panel', s.nav && s.mag === 'R' && s.lever === 'up' && !s.mockNav, JSON.stringify(s));
check('the picture follows the on-screen clicks', s.view.switches.NAV && s.view.magneto === 'R' && s.view.gear === 'up' && await leverUp('NAV'));
await page.evaluate(() => { const m = demo.bus.panels[0]; m.flip('NAV', true); m.flip('NAV', false); m.setMagneto('BOTH'); m.setGear('up'); m.setGear('down'); });
await wait(200);
s = await page.evaluate(() => ({ nav: demo.plane.switches.NAV, mag: demo.plane.magneto, lever: demo.plane.lever, view: demo.viewState(demo.panels.panels[0]) }));
check('hardware moves override the on-screen settings', !s.nav && s.mag === 'BOTH' && s.lever === 'down' && !s.view.switches.NAV && s.view.magneto === 'BOTH' && s.view.gear === 'down', JSON.stringify(s));
check('real-style picture: NAV drawn down again', !(await leverUp('NAV')));

// ---- 3. ?mock=1&read=0: the panel does not answer, so the page waits for the first flip
await page.goto(base + '?mock=1&panels=1&read=0');
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#panelList .card').length === 1, null, { timeout: 10000 });
await wait(200);
s = await page.evaluate(() => ({ known: demo.panels.panels[0].known, hint: document.querySelector('#panelList .hint').textContent }));
check('unanswered panel: positions unknown, hint says flip any switch', !s.known && /Flip any switch/.test(s.hint), JSON.stringify(s));
await page.screenshot({ path: `${out}/demo-unknown.png`, fullPage: false });
await page.locator('#panelList .card canvas').screenshot({ path: `${out}/picture-unknown.png` });
await click('#panelList .card canvas', 'switch', 'TAXI');
await wait(200);
s = await page.evaluate(() => ({ known: demo.panels.panels[0].known, taxi: demo.plane.switches.TAXI, mag: demo.plane.magneto, lever: demo.plane.lever }));
check('first flip: every position known (TAXI on, magneto OFF, lever down)', s.known && s.taxi && s.mag === 'OFF' && s.lever === 'down', JSON.stringify(s));

check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\nbrowser demo: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
