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
const sideNav = await pixel('#side', 404, 222);
check('NAV on: red wingtip light on the side view', isRed(sideNav), JSON.stringify(sideNav));
s = await page.evaluate(() => ({ n: document.querySelectorAll('#sideLegend li').length, bat: document.querySelector('#sideLegend li').textContent }));
check('side view legend: 12 plain-words lines, battery on', s.n === 12 && /Battery: on/.test(s.bat), JSON.stringify(s));
await click('#preview', 'gear', 'up');
await wait(400);
s = await page.evaluate(() => ({ lights: demo.previewBus.panels[0].shown, gear: demo.preview.state.gear }));
check('gear lever up: lights red while the gear moves', s.gear === 'up' && Object.values(s.lights).every((c) => c === 'red'), JSON.stringify(s));
check('nose light drawn red', isRed(await lightPixel('#preview', 'nose')));
s = await page.evaluate(() => demo.sideItems(demo.plane).find(([n]) => n === 'Wheels')[1]);
check('side view: wheels shown moving during the transit', /nose moving/.test(s), s);
await wait(4500);
s = await page.evaluate(() => demo.previewBus.panels[0].shown);
check('gear up and stowed: lights off', Object.values(s).every((c) => c === 'off'), JSON.stringify(s));
s = await page.evaluate(() => demo.sideItems(demo.plane).find(([n]) => n === 'Wheels')[1]);
check('side view: wheels folded away after the transit', /nose up/.test(s) && /main up/.test(s), s);
await page.locator('#side').screenshot({ path: `${out}/side-gear-up.png` });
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
// gear light lab on panel 2: what was sent, bit buttons, step, output report, ask, read back, log, all off, back
const card2 = '#panelList .card:nth-child(2)';
s = await page.evaluate(() => document.querySelector('#panelList .card:nth-child(2) .lightstatus').textContent);
check('card says the lights rule and the last write', /MASTER BAT is on/.test(s) && /Last sent to the panel: 07, accepted/.test(s), s);
await page.click(`${card2} .lab summary`);
await wait(150);
s = await page.evaluate(() => document.querySelector('#panelList .card:nth-child(2) .lab .lastwrite').textContent);
check('lab: Last write names the exact call and the answer', /sendFeatureReport\(0, \[07\]\) at .*accepted by the panel/.test(s), s);
await page.click(`${card2} .lab .bit[data-bit="3"]`);              // N red
await wait(150);
let lab = await page.evaluate(() => ({ b: [...demo.bus.panels[1].reports.at(-1).bytes], shown: demo.bus.panels[1].shown }));
check('lab: "N red" bit button sends 08 (nose red)', lab.b.length === 1 && lab.b[0] === 0x08 && lab.shown.nose === 'red', JSON.stringify(lab));
await page.click(`${card2} .lab .bit[data-bit="0"]`);              // + N green = yellow
await wait(150);
lab = await page.evaluate(() => demo.bus.panels[1].shown);
check('lab: N green + N red = nose yellow', lab.nose === 'yellow' && lab.left === 'off', JSON.stringify(lab));
await page.click(`${card2} .lab .next`);
await wait(150);
lab = await page.evaluate(() => ({ b: demo.bus.panels[1].reports.at(-1).bytes[0], now: document.querySelector('#panelList .card:nth-child(2) .lab .now').textContent }));
check('lab: Next steps byte 1 09 -> 0a', lab.b === 0x0a && lab.now.startsWith('byte 1 = 0a'), JSON.stringify(lab));
await page.selectOption(`${card2} .lab .how`, 'output');
await page.click(`${card2} .lab .send`);
await wait(150);
lab = await page.evaluate(() => ({ out: demo.bus.panels[1].hidDevice.outputs.map((r) => [...r.bytes]), last: document.querySelector('#panelList .card:nth-child(2) .lab .lastwrite').textContent }));
check('lab: output report choice uses sendReport', lab.out.length === 1 && lab.out[0][0] === 0x0a && /sendReport\(0, \[0a\]\)/.test(lab.last), JSON.stringify(lab));
await page.selectOption(`${card2} .lab .how`, 'feature');
await page.click(`${card2} .lab .describe`);
lab = await page.evaluate(() => document.querySelector('#panelList .card:nth-child(2) .lab .described').textContent);
check('lab: Ask the panel prints the real panel\'s descriptor', /in \(panel -> computer\): report id 0, 3 bytes/.test(lab) && /bits 0-19: 20x1 bits, data, usages 0x00090001-0x00090014/.test(lab) && /bits 20-23: 4x1 bits, PADDING \(constant\), no usage/.test(lab)
  && /feature \(both ways\): report id 0, 1 bytes/.test(lab) && /bits 0-5: 6x1 bits, data, usages 0xff000001-0xff000006/.test(lab) && /bits 6-7: 1x2 bits, PADDING \(constant\), no usage/.test(lab), lab.slice(0, 500));
await page.click(`${card2} .lab .readback`);
await wait(150);
lab = await page.evaluate(() => document.querySelector('#panelList .card:nth-child(2) .lab .described').textContent);
check('lab: Read back shows the feature report as hex', /Read back \(receiveFeatureReport\(0\)\): 3 bytes: [0-9a-f]{2} [0-9a-f]{2} [0-9a-f]{2}/.test(lab), lab);
await page.click(`${card2} .lab .history`);
lab = await page.evaluate(() => document.querySelector('#panelList .card:nth-child(2) .lab .described').textContent);
check('lab: Library log shows the route and every write with start and end', /Gear lights normally via sendFeatureReport, report id 0, 1 byte\(s\), from the descriptor/.test(lab) && /start sendFeatureReport\(0, \[0a\]\) 1 byte/.test(lab) && /sendFeatureReport\(0, \[0a\]\) 1 byte\(s\): accepted \(\d+ ms\)/.test(lab), lab.slice(-400));
await page.screenshot({ path: `${out}/demo-lab.png`, fullPage: true });
await page.click(`${card2} .lab .off`);
await wait(150);
lab = await page.evaluate(() => demo.bus.panels[1].shown);
check('lab: All off darkens every light', Object.values(lab).every((c) => c === 'off'), JSON.stringify(lab));
await page.click(`${card2} .lab .stop`);
await wait(200);
lab = await page.evaluate(() => demo.bus.panels[1].shown);
check('lab: Back to airplane restores three green', Object.values(lab).every((c) => c === 'green'), JSON.stringify(lab));
await page.click(`${card2} .lab summary`);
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
// byte 1 0x40 = knob on R, 0x80 = L (sources); the real panel prints OFF, R, L, BOTH/ALL, START
await page.evaluate(() => demo.bus.panels[0].raw([0x00, 0x40, 0x08]));
await wait(100);
s = await page.evaluate(() => ({ plane: demo.plane.magneto, view: demo.viewState(demo.panels.panels[0]).magneto }));
check('real panel byte 0x40 = knob on R (page shows R)', s.plane === 'R' && s.view === 'R', JSON.stringify(s));
await page.evaluate(() => demo.bus.panels[0].raw([0x00, 0x80, 0x08]));
await wait(100);
s = await page.evaluate(() => demo.plane.magneto);
check('real panel byte 0x80 = knob on L', s === 'L', s);

// ---- 2c. ?mock=1&fail=1: every light write fails; the card and the lab say so with the browser's error text
await page.goto(base + '?mock=1&panels=1&fail=1');
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#panelList .card').length === 1, null, { timeout: 10000 });
await click('#panelList .card canvas', 'switch', 'BAT');
await page.waitForFunction(() => demo.panels.panels[0].lastWrite, null, { timeout: 5000 }).catch(() => {});   // the first write waits 300 ms
await wait(300);
s = await page.evaluate(() => ({ status: document.querySelector('#panelList .lightstatus').textContent, log: [...document.querySelectorAll('#log li')].map((li) => li.textContent) }));
check('failed light write: card shows the error name and text', /Last write FAILED: NotAllowedError: Failed to write the feature report/.test(s.status), s.status);
check('failed light write: switch log reports it once, not 20 times a second', s.log.filter((t) => /Could not set the gear lights/.test(t)).length === 1, JSON.stringify(s.log));

// ---- 2d. ?mock=1&fail=feature: feature writes refused, output writes accepted; "Try all ways" says which works
await page.goto(base + '?mock=1&panels=1&fail=feature');
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#panelList .card').length === 1, null, { timeout: 10000 });
await page.click('#panelList .card .lab summary');
await page.click('#panelList .card .lab .tryall');
await page.waitForFunction(() => /accepted\. Now sending|None accepted/.test(document.querySelector('#panelList .card .lab .tries').textContent), null, { timeout: 15000 });
await wait(200);
s = await page.evaluate(() => ({ tries: document.querySelector('#panelList .card .lab .tries').textContent, outs: demo.bus.panels[0].hidDevice.outputs.map((r) => Array.from(r.bytes)), how: document.querySelector('#panelList .card .lab .how').value }));
check('try all: lists each way with the exact error or OK, feature 2 bytes both ways round', /FAILED sendFeatureReport\(0, \[07\]\) 1 byte\(s\): NotAllowedError: Failed to write the feature report/.test(s.tries) && /FAILED sendFeatureReport\(0, \[07 00\]\) 2 byte/.test(s.tries) && /FAILED sendFeatureReport\(0, \[00 07\]\) 2 byte/.test(s.tries) && /OK +sendReport\(0, \[07\]\) 1 byte\(s\): accepted/.test(s.tries) && /2 of 5 accepted/.test(s.tries)
  && /sendFeatureReport\(0, \[07\]\) 1 byte\(s\): .*the descriptor's form/.test(s.tries) && /sendReport\(0, \[07 00\]\) .*expected to be refused \(wrong size or type\)/.test(s.tries), s.tries);
check('try all: keeps sending the first way that worked (output, 1 byte)', s.how === 'output' && JSON.stringify(s.outs.at(-1)) === '[7]', JSON.stringify(s));
await page.screenshot({ path: `${out}/demo-tryall.png`, fullPage: true });

// ---- 2e. ?mock=1&hang=once: the first light write never finishes (like a real panel); the card says the panel
// stopped answering, nothing more is sent, and Reconnect (close + open) gets the lights going again
await page.goto(base + '?mock=1&panels=1&hang=once');
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#panelList .card').length === 1, null, { timeout: 10000 });
await page.waitForFunction(() => demo.panels.panels[0].stuck, null, { timeout: 8000 }).catch(() => {});
await click('#panelList .card canvas', 'switch', 'BAT');
await wait(400);
s = await page.evaluate(() => ({ stuck: demo.panels.panels[0].stuck, box: !document.querySelector('#panelList .stuckbox').hidden, text: document.querySelector('#panelList .stuckbox').textContent,
  starts: demo.panels.panels[0].history.filter((l) => / start send/.test(l)).length, calls: demo.bus.panels[0].getFeatureCalls }));
check('stuck write: card says the panel stopped answering, offers Reconnect, sends nothing more', s.stuck && s.box && /stopped answering\. Unplug it and plug it back in, then click Reconnect/.test(s.text) && s.starts === 1, JSON.stringify(s));
await page.click('#panelList .card .lab summary');
await page.click('#panelList .card .lab .tryall');
await wait(200);
s = await page.evaluate(() => ({ tries: document.querySelector('#panelList .card .lab .tries').textContent, starts: demo.panels.panels[0].history.filter((l) => / start send/.test(l)).length }));
check('Try all ways while stuck: says Reconnect first and sends nothing', /^Reconnect first/.test(s.tries) && s.starts === 1, JSON.stringify(s));
await page.click('#panelList .card .reconnect');
await page.waitForFunction(() => !demo.panels.panels[0].stuck && demo.panels.panels[0].lastWrite?.ok, null, { timeout: 8000 }).catch(() => {});
await wait(300);
s = await page.evaluate(() => ({ stuck: demo.panels.panels[0].stuck, opens: demo.bus.panels[0].hidDevice.opens, shown: demo.bus.panels[0].shown, box: !document.querySelector('#panelList .stuckbox').hidden }));
check('Reconnect: close + open, then the gear light write goes through (three green)', !s.stuck && s.opens === 2 && !s.box && Object.values(s.shown || {}).every((c) => c === 'green'), JSON.stringify(s));
await page.click('#panelList .card .lab .once');
await page.waitForFunction(() => /^(OK|FAILED|NO ANSWER)/.test(document.querySelector('#panelList .card .lab .onceresult').textContent), null, { timeout: 5000 }).catch(() => {});
s = await page.evaluate(() => document.querySelector('#panelList .card .lab .onceresult').textContent);
check('lab: Send once now makes one write and shows its answer', /^OK: sendFeatureReport\(0, \[00\]\) 1 byte\(s\) accepted in \d+ ms/.test(s), s);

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
