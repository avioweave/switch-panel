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

// SwiftShader gives headless Chromium WebGL, so the 3D view is tested too
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
page.setDefaultTimeout(120000);                            // a busy host makes SwiftShader screenshots slow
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
// the 3D view: draw one frame now and report what it shows; and a brightness sum of its canvas (real pixels)
const view = (dt = 0.05) => page.evaluate((dt) => { const s = demo.view3d.render(dt); return JSON.parse(JSON.stringify(s)); }, dt);
const viewPixels = () => page.evaluate(() => {
  demo.view3d.render(0);
  const src = demo.view3d.canvas, c = document.createElement('canvas'); c.width = 160; c.height = 100;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0, 160, 100);
  const d = g.getImageData(0, 0, 160, 100).data;
  let sum = 0, distinct = new Set();
  for (let i = 0; i < d.length; i += 4) { sum += d[i] + d[i + 1] + d[i + 2]; distinct.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4)); }
  return { sum, distinct: distinct.size };
});

// a small square of the 3D canvas around a part (an anchor name, or 'pool:taxi' / 'pool:landing'): mean r, g, b and
// the raw pixels (real pixels, read back after one drawn frame)
const region = (what, r = 12) => page.evaluate(([what, r]) => {
  const v3 = demo.view3d; v3.render(0);
  const p = v3.camera.position.clone();
  if (what.startsWith('pool:')) v3.pools[what.slice(5)].getWorldPosition(p); else v3.plane.anchors[what].getWorldPosition(p);
  p.project(v3.camera);
  const src = v3.canvas, x = Math.round((p.x + 1) / 2 * src.width), y = Math.round((1 - p.y) / 2 * src.height);
  const c = document.createElement('canvas'); c.width = c.height = 2 * r;
  const g = c.getContext('2d'); g.drawImage(src, x - r, y - r, 2 * r, 2 * r, 0, 0, 2 * r, 2 * r);
  const d = g.getImageData(0, 0, 2 * r, 2 * r).data;
  let R = 0, G = 0, B = 0;
  for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; }
  const n = d.length / 4;
  return { at: [x, y], r: R / n, g: G / n, b: B / n, sum: (R + G + B) / n, px: Array.from(d) };
}, [what, r]);
// the dashboard over the bottom of the 3D view: what its gauges and lamps show (data-* set by dash.js) and how it looks
const dashNow = () => page.evaluate(() => {
  const d = document.getElementById('dash'), lit = (i) => d.querySelectorAll('.lamp')[i].classList.contains('lit');
  return { dark: d.classList.contains('dark'), volts: +d.dataset.volts, amps: +d.dataset.amps, press: +d.dataset.press, alt: d.dataset.alt, pump: d.dataset.pump, lamps: [0, 1, 2].map(lit), words: d.querySelector('svg').getAttribute('aria-label') };
});
const short = (q) => JSON.stringify({ at: q.at, r: Math.round(q.r), g: Math.round(q.g), b: Math.round(q.b) });
const settle = async (n = 8) => { for (let i = 0; i < n; i++) await view(0.1); };   // let animations (cowl flaps) finish

// ---- 1. no panel: the pretend preview panel works by itself and drives the pretend airplane
await page.goto(base);
let s0, s;
// cold load, no input at all: the panel picture, the 3D view and the dashboard are drawn on their own
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await wait(800);
s0 = await page.evaluate(() => {
  const spread = (c) => { const t = document.createElement('canvas'); t.width = 48; t.height = 30; const g = t.getContext('2d'); g.drawImage(c, 0, 0, 48, 30);
    const d = g.getImageData(0, 0, 48, 30).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; lo = Math.min(lo, v); hi = Math.max(hi, v); } return Math.round(hi - lo); };
  return { preview: spread(document.getElementById('preview')), view: spread(document.getElementById('plane3d')), frames: demo.view3d.state.frames, dash: document.querySelectorAll('#dash .gauge').length };
});
check('cold load with no input: panel picture, 3D view and dashboard all drawn', s0.preview > 100 && s0.view > 60 && s0.frames > 2 && s0.dash === 3, JSON.stringify(s0));
await page.screenshot({ path: `${out}/cold-load.png` });
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.evaluate(() => demo.view3d?.stop());   // SwiftShader: draw only when a check asks (view())
const ui = await page.evaluate(() => ({ connect: !document.getElementById('connectBox').hidden, preview: !document.getElementById('previewBox').hidden, known: demo.preview.known, rows: document.querySelectorAll('#systems tr').length }));
check('preview panel visible without hardware', ui.preview);
check('Connect shown (Chromium has WebHID on localhost)', ui.connect);
check('preview switch positions known at once (pretend panel answers the feature request)', ui.known);
check('systems table has 9 rows', ui.rows === 9, String(ui.rows));
await wait(300);
check('gear down with no battery: lights dark', isDark(await lightPixel('#preview', 'nose')));
let dsh = await dashNow();
check('dashboard dark without MASTER BAT: needles at rest, lamps off', dsh.dark && dsh.volts === 0 && dsh.amps === 0 && dsh.press === 0 && dsh.lamps.every((l) => !l), JSON.stringify(dsh));
await click('#preview', 'switch', 'BAT');
await wait(300);
dsh = await dashNow();
check('MASTER BAT on: dashboard lights up, about 24 volts, BAT ON lamp, ammeter shows the battery giving current', !dsh.dark && dsh.volts > 22 && dsh.volts < 25.5 && dsh.amps < 0 && dsh.lamps[0] && !dsh.lamps[1] && !dsh.lamps[2] && dsh.alt === 'off', JSON.stringify(dsh));
s = await page.evaluate(() => ({ lights: demo.preview.shown, mock: demo.previewBus.panels[0].shown, bat: demo.plane.switches.BAT }));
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
dsh = await dashNow();
check('FUEL PUMP on: dashboard PUMP ON lamp lit, fuel pressure needle up', dsh.pump === 'on' && dsh.lamps[2] && dsh.press > 0, JSON.stringify(dsh));
await click('#preview', 'switch', 'ALT');
await wait(250);
dsh = await dashNow();
check('MASTER ALT on with the engine running: CHARGING lamp, ammeter positive, 28 volts', dsh.alt === 'charging' && dsh.lamps[1] && dsh.amps > 0 && dsh.volts === 28, JSON.stringify(dsh));
await page.locator('#view3d .viewport').screenshot({ path: `${out}/view3d-dash-charging.png` });
await click('#preview', 'switch', 'ALT');
await click('#preview', 'switch', 'FUEL');
await wait(250);
dsh = await dashNow();
check('ALT and FUEL PUMP off again: CHARGING and PUMP ON lamps out (the running engine keeps fuel pressure)', dsh.alt === 'off' && !dsh.lamps[1] && !dsh.lamps[2] && dsh.pump === 'off' && dsh.press > 0, JSON.stringify(dsh));
await click('#preview', 'switch', 'FUEL');
let v = await view(0.1);
check('3D view: propeller turning fast shows the blur disc', v.propRpm > 2000 && v.propDisc > 0.9, JSON.stringify({ rpm: v.propRpm, disc: v.propDisc }));
const a0 = (await view(0.02)).propAngle, a1 = (await view(0.004)).propAngle;
check('3D view: propeller angle advances with the engine', a0 !== a1, `${a0} -> ${a1}`);
const flashing = await page.evaluate(() => ({ strobe: demo.plane.switches.STROBE, beacon: demo.plane.switches.BEACON }));
const nv0 = { l: await region('pool:navLeft', 10), r: await region('pool:navRight', 10) };
await click('#preview', 'switch', 'NAV');
await wait(200);
v = await view();
check('NAV on: the 3D view shows the nav lights', v.lights.nav === true, JSON.stringify(v.lights));
// nav lights tint the floor: red just outboard of the left wingtip, green of the right (real pixels)
const nv1 = { l: await region('pool:navLeft', 10), r: await region('pool:navRight', 10) };
const navPools = await page.evaluate(() => Object.fromEntries(['navLeft', 'navRight', 'tail'].map((k) => [k, demo.view3d.pools[k].visible])));
check('NAV on: red glow on the floor near the left wingtip', !flashing.strobe && !flashing.beacon && navPools.navLeft && nv1.l.r - nv0.l.r > 12 && nv1.l.r - nv0.l.r > 2 * (nv1.l.g - nv0.l.g), `${short(nv0.l)} -> ${short(nv1.l)} ${JSON.stringify(flashing)}`);
check('NAV on: green glow on the floor near the right wingtip', navPools.navRight && navPools.tail && nv1.r.g - nv0.r.g > 12 && nv1.r.g - nv0.r.g > 2 * (nv1.r.r - nv0.r.r), `${short(nv0.r)} -> ${short(nv1.r)}`);
await page.locator('#plane3d').screenshot({ path: `${out}/view3d-nav.png` });
s = await page.evaluate(() => {
  const vp = document.querySelector('#view3d .viewport');
  const text = [...vp.querySelectorAll('*')].filter((e) => !e.closest('#dash') && e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).length;
  return { tags: document.querySelectorAll('#view3d .tag, #view3d .labels, #view3d .chips').length, text, pickers: document.querySelectorAll('#pattern, #palette, #mode, #view3d select').length, mode: demo.view3d.state.mode, pattern: demo.view3d.render(0).livery.pattern };
});
check('3D view: no labels or pointers over the picture (only the dashboard), no paint or background pickers', s.tags === 0 && s.text === 0 && s.pickers === 0, JSON.stringify(s));
check('3D view: one fixed look, the default paint (stripes) in the dim hangar', s.mode === 'dim' && s.pattern === 'stripes', JSON.stringify(s));
s = await page.evaluate(() => ({ n: document.querySelectorAll('#partsList li').length, bat: document.querySelector('#partsList li').textContent }));
check('word list: 16 plain-words lines, battery on', s.n === 16 && /Battery: on/.test(s.bat), JSON.stringify(s));
s = await page.evaluate(() => {
  const help = document.getElementById('knobhelp'), r = (e) => e.getBoundingClientRect();
  const li = [...document.querySelectorAll('#partsList li')].find((l) => /^Magneto knob/.test(l.textContent));
  return { summary: help.querySelector('summary').textContent, text: help.querySelector('p').textContent, item: li?.textContent || '', helpTop: Math.round(r(help).top), stageBottom: Math.round(r(document.querySelector('.stage .panels')).bottom) };
});
check('magneto knob explained under the panel picture and in the word list (L and R = the two magnetos)', /OFF, R, L, BOTH and START/.test(s.summary) && /left \(L\) and right \(R\)/.test(s.text) && /spark plug/.test(s.text) && /BOTH: normal flying/.test(s.text) && /^Magneto knob: BOTH \(both magnetos/.test(s.item) && s.helpTop < s.stageBottom, JSON.stringify({ ...s, text: s.text.slice(0, 60) }));
await click('#preview', 'magneto', 'L');
await wait(200);
s = await page.evaluate(() => [...document.querySelectorAll('#partsList li')].find((l) => /^Magneto knob/.test(l.textContent)).textContent);
check('word list follows the knob: L = left magneto only', /^Magneto knob: L \(left magneto only\)/.test(s), s.slice(0, 50));
await click('#preview', 'magneto', 'BOTH');
await wait(200);
// the cabin: PANEL lights the seats warm; AVIONICS adds a red glow from the radio stack
const cab0 = await region('cabin', 14);
await click('#preview', 'switch', 'PANEL');
await wait(200);
v = await view();
const cab1 = await region('cabin', 14);
check('PANEL on: the cabin lights up (state + brighter seats in real pixels)', v.cabin.panel && cab1.sum > cab0.sum * 1.12, `${short(cab0)} -> ${short(cab1)}`);
await click('#preview', 'switch', 'AVIONICS');
await wait(200);
v = await view();
const cab2 = await region('cabin', 14);
check('AVIONICS on too: a red glow joins the warm light (redder cabin pixels)', v.cabin.avionics && v.cabin.panel && (cab2.r - cab2.g) > (cab1.r - cab1.g) + 3, `${short(cab1)} -> ${short(cab2)}`);
await click('#preview', 'switch', 'PANEL');
await wait(200);
await view();
const cab3 = await region('cabin', 14);
check('AVIONICS alone: red cabin glow (red well above green)', cab3.r - cab3.g > (cab0.r - cab0.g) + 6, `${short(cab0)} vs ${short(cab3)}`);
await click('#preview', 'switch', 'AVIONICS');
// real pixels: the canvas is not blank, and switching the landing light on changes it (beam + light on the floor)
const px0 = await viewPixels();
check('3D canvas is not blank (many colors)', px0.distinct > 40, JSON.stringify(px0));
await click('#preview', 'switch', 'LANDING');
await wait(200);
v = await view();
const px1 = await viewPixels();
check('LANDING on: the 3D canvas gets brighter (real pixels)', v.lights.landing && px1.sum > px0.sum * 1.02, JSON.stringify({ before: px0.sum, after: px1.sum }));
await click('#preview', 'switch', 'LANDING');
await click('#preview', 'switch', 'PITOT');
await click('#preview', 'switch', 'DE_ICE');
await wait(200);
v = await view();
check('PITOT HEAT and DE-ICE show on the 3D view', v.pitotHeat && v.deIce, JSON.stringify({ pitot: v.pitotHeat, ice: v.deIce }));
await click('#preview', 'switch', 'COWL');
await wait(200);
await settle();
v = await view();
const cw0 = await region('cowl', 12);
check('COWL up (CLOSE): cowl flaps closed in 3D (flush)', v.cowl === 0 && v.cowlDeg === 0, JSON.stringify({ cowl: v.cowl, deg: v.cowlDeg }));
await click('#preview', 'switch', 'COWL');
await wait(200);
v = await view(0.1);
check('COWL down: cowl flaps start to swing open (animated)', v.cowl === 1 && v.cowlFlap > 0 && v.cowlFlap < 1, JSON.stringify({ cowl: v.cowl, flap: v.cowlFlap }));
await settle();
v = await view();
const cw1 = await region('cowl', 12);
let cdiff = 0;
for (let i = 0; i < cw0.px.length; i += 4) cdiff += Math.abs(cw0.px[i] - cw1.px[i]) + Math.abs(cw0.px[i + 1] - cw1.px[i + 1]) + Math.abs(cw0.px[i + 2] - cw1.px[i + 2]);
cdiff /= cw0.px.length / 4;
check('COWL down: cowl flaps open about 34 degrees and the picture changes there (real pixels)', v.cowl === 1 && v.cowlDeg >= 30 && v.cowlDeg <= 36 && cdiff > 6, JSON.stringify({ deg: v.cowlDeg, meanDiff: Math.round(cdiff), at: cw0.at }));
await click('#preview', 'gear', 'up');
await wait(400);
s = await page.evaluate(() => ({ lights: demo.previewBus.panels[0].shown, gear: demo.preview.state.gear }));
check('gear lever up: lights red while the gear moves', s.gear === 'up' && Object.values(s.lights).every((c) => c === 'red'), JSON.stringify(s));
check('nose light drawn red', isRed(await lightPixel('#preview', 'nose')));
await wait(1000);
v = await view();
check('3D view: wheels part way and gear doors open during the transit', v.gear.nose > 0 && v.gear.nose < 1 && v.doors.left > 0.5, JSON.stringify({ gear: v.gear, doors: v.doors }));
s = await page.evaluate(() => demo.partItems(demo.plane).find(([n]) => n === 'Wheels')[1]);
check('word list: wheels moving during the transit', /nose moving/.test(s), s);
await page.waitForFunction(() => Object.values(demo.plane.gear).every((g) => g === 0) && Object.values(demo.previewBus.panels[0].shown || {}).every((c) => c === 'off'), null, { timeout: 60000 }).catch(() => {});   // the airplane's 50 ms timer runs slow on a busy machine: wait for the gear, not the clock
s = await page.evaluate(() => demo.previewBus.panels[0].shown);
check('gear up and stowed: lights off', Object.values(s).every((c) => c === 'off'), JSON.stringify(s));
s = await page.evaluate(() => demo.partItems(demo.plane).find(([n]) => n === 'Wheels')[1]);
check('word list: wheels folded away after the transit', /nose up/.test(s) && /main up/.test(s), s);
// folded gear stays inside the wing and the nose: every vertex of each stowed wheel and leg is below the top skin and
// above the bottom skin right over and under it (rays straight down and up onto the fuselage and wings)
await view(0.05);
s = await page.evaluate(async () => {
  const THREE = await import('three');
  const g = demo.view3d.plane.group; g.updateMatrixWorld(true);
  const shell = ['fuselage', 'wing-left', 'wing-right'].map((n) => g.getObjectByName(n));
  const ray = new THREE.Raycaster(), P = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0), up = new THREE.Vector3(0, 1, 0), out = {};
  for (const name of ['wheel-left', 'wheel-right', 'wheel-nose', 'strut-left', 'strut-right', 'strut-nose']) {
    let above = -9, below = -9, miss = 0;
    g.getObjectByName(name).traverse((m) => {
      if (!m.isMesh) return;
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        P.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        ray.set(new THREE.Vector3(P.x, 20, P.z), down); const top = ray.intersectObjects(shell, false)[0];
        ray.set(new THREE.Vector3(P.x, -20, P.z), up); const bot = ray.intersectObjects(shell, false)[0];
        if (!top || !bot) { miss++; continue; }
        above = Math.max(above, P.y - top.point.y); below = Math.max(below, bot.point.y - P.y);
      }
    });
    const b = new THREE.Box3().setFromObject(g.getObjectByName(name));
    out[name] = { above: +above.toFixed(3), below: +below.toFixed(3), miss, top: +b.max.y.toFixed(3) };
  }
  return out;
});
check('gear up: stowed wheels and legs stay inside the wings and nose (none pokes through the top or hangs below)', Object.values(s).every((r) => r.miss === 0 && r.above < -0.005 && r.below < 0.005), JSON.stringify(s));
v = await view();
check('3D view: gear up, main doors closed again', v.gear.nose === 0 && v.gear.left === 0 && v.doors.left === 0, JSON.stringify({ gear: v.gear, doors: v.doors }));
await page.locator('#plane3d').screenshot({ path: `${out}/view3d-gear-up.png` });
await click('#preview', 'switch', 'TAXI');
await wait(200);
v = await view();
check('TAXI on with the gear up: the taxi light (on the nose leg) is folded away, no beam', v.lights.taxi && !v.lights.taxiShining, JSON.stringify(v.lights));
await click('#preview', 'switch', 'TAXI');
await click('#preview', 'switch', 'BAT');                 // no electricity: the gear can't move
await click('#preview', 'switch', 'PANEL');
await click('#preview', 'switch', 'AVIONICS');
await wait(200);
v = await view();
check('PANEL and AVIONICS on with MASTER BAT off: the cabin stays dark', !v.cabin.panel && !v.cabin.avionics && !v.lights.panel, JSON.stringify(v.cabin));
dsh = await dashNow();
check('MASTER BAT off again: the dashboard goes dark', dsh.dark && dsh.volts === 0 && dsh.lamps.every((l) => !l) && /no electricity/.test(dsh.words), JSON.stringify(dsh));
await click('#preview', 'switch', 'PANEL');
await click('#preview', 'switch', 'AVIONICS');
await click('#preview', 'gear', 'down');
await wait(1000);
s = await page.evaluate(() => ({ lights: demo.previewBus.panels[0].shown, gear: { ...demo.plane.gear } }));
check('battery off: gear stays up, lights dark', Object.values(s.lights).every((c) => c === 'off') && s.gear.nose === 0, JSON.stringify(s));
await click('#preview', 'switch', 'BAT');
await page.waitForFunction(() => Object.values(demo.plane.gear).every((g) => g === 1) && Object.values(demo.previewBus.panels[0].shown || {}).every((c) => c === 'green'), null, { timeout: 60000 }).catch(() => {});
s = await page.evaluate(() => demo.previewBus.panels[0].shown);
check('battery back on: gear comes down, three green', Object.values(s).every((c) => c === 'green'), JSON.stringify(s));
// taxi light with the nose gear down: a wide pool on the floor just ahead of the nose wheel; landing: narrow and far
await view();
const tx0 = await region('pool:taxi', 16);
await click('#preview', 'switch', 'TAXI');
await wait(200);
v = await view();
const tx1 = await region('pool:taxi', 16);
check('TAXI on with the gear down: a pool of light on the floor ahead of the nose wheel (real pixels)', v.lights.taxiShining && tx1.sum > tx0.sum * 1.3 + 10, `${short(tx0)} -> ${short(tx1)}`);
await page.locator('#plane3d').screenshot({ path: `${out}/view3d-taxi.png` });
s = await page.evaluate(() => {
  const P = demo.view3d.pools, S = demo.view3d.spots, nose = demo.view3d.plane.lamps.taxi.lens.getWorldPosition(P.taxi.position.clone());
  const wing = demo.view3d.plane.lamps.landing.lens.getWorldPosition(P.taxi.position.clone());
  return { taxiWide: P.taxi.scale.x, landWide: P.landing.scale.x, taxiAhead: +(nose.z - P.taxi.position.z).toFixed(2), landAhead: +(wing.z - P.landing.position.z).toFixed(2), taxiAngle: S.taxi.angle, landAngle: S.landing.angle, taxiI: S.taxi.intensity, landI: S.landing.intensity };
});
check('taxi beam is wider and lands closer than the landing beam', s.taxiWide > 2 * s.landWide && s.taxiAhead < 2.5 && s.landAhead > 5 && s.taxiAngle > 3 * s.landAngle, JSON.stringify(s));
await click('#preview', 'switch', 'TAXI');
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
await page.waitForFunction(() => Object.values(demo.plane.gear).every((g) => g === 1) && Object.values(demo.previewBus.panels[0].shown || {}).every((c) => c === 'green'), null, { timeout: 60000 }).catch(() => {});
await page.screenshot({ path: `${out}/demo-preview.png`, fullPage: true });
await page.locator('#preview').screenshot({ path: `${out}/picture-preview.png` });
// paint: every pattern and palette renders, marks contrast with the base
s = await page.evaluate(async () => {
  const { LIVERY_PATTERNS, LIVERY_PALETTES, luminance } = await import('./demo/vendor/avioweave-hangar/src/models/needle/livery.js');
  const out = [];
  for (const pattern of LIVERY_PATTERNS) for (const colors of LIVERY_PALETTES) {
    demo.view3d.setLivery({ pattern, colors });
    const st = demo.view3d.render(0), img = demo.view3d.plane.group.getObjectByName('fuselage').material.map.image;
    const d = img.getContext('2d').getImageData(0, 0, img.width, img.height).data;
    const want = [colors.primary >> 16, (colors.primary >> 8) & 255, colors.primary & 255];
    let prim = 0;
    for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i] - want[0]) + Math.abs(d[i + 1] - want[1]) + Math.abs(d[i + 2] - want[2]) < 12) prim++;
    out.push({ pattern, name: colors.name, w: img.width, h: img.height, prim, contrast: Math.abs(luminance(colors.base) - luminance(st.livery.marks)) });
  }
  demo.view3d.setLivery({});
  return out;
});
check('paint: all 6 patterns x 16 palettes draw a 1024x256 texture with primary bands', s.length === 96 && s.every((x) => x.w === 1024 && x.h === 256 && x.prim > 200), JSON.stringify(s.filter((x) => !(x.prim > 200)).slice(0, 3)));
check('paint: registration marks contrast with every base, light or dark (> 0.45)', s.every((x) => x.contrast > 0.45), JSON.stringify(s.map((x) => x.contrast.toFixed(2))));
// no WebGL: the word list carries everything, with a one-line note, and no flat side-view drawing
await page.goto(base + '?flat=1');
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.evaluate(() => demo.view3d?.stop());   // SwiftShader: draw only when a check asks (view())
s = await page.evaluate(() => ({ note: !document.querySelector('#view3d .nogl').hidden, canvasShown: document.querySelector('#plane3d').getClientRects().length > 0, words: document.querySelectorAll('#partsList li').length, view: !!demo.view3d }));
check('without WebGL: note shown, no 3D canvas, word list still there', s.note && !s.canvasShown && s.words === 16 && !s.view, JSON.stringify(s));

// ---- 2. ?mock=1: two pretend panels through Connect
await page.goto(base + '?mock=1');
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.evaluate(() => demo.view3d?.stop());   // SwiftShader: draw only when a check asks (view())
await page.click('#connect'); await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#panelList .card').length === 2, null, { timeout: 10000 });
check('two panel cards after two Connect clicks', true);
check('preview hidden once panels are connected', await page.evaluate(() => document.getElementById('previewBox').hidden));
const c1 = '#panelList .card:nth-child(1) canvas', c2 = '#panelList .card:nth-child(2) canvas';
await click(c1, 'switch', 'BAT');
await click(c2, 'switch', 'LANDING');
await click(c2, 'switch', 'STROBE');
await page.waitForFunction(() => demo.bus.panels.every((m) => m.shown && Object.values(m.shown).every((c) => c === 'green')), null, { timeout: 8000 }).catch(() => {});   // first writes wait 300 ms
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
check('card says the lights rule and the last write in one line', /MASTER BAT is on/.test(s) && /last sent 07: accepted/.test(s), s);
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
await page.evaluate(() => demo.view3d?.stop());   // SwiftShader: draw only when a check asks (view())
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
await page.evaluate(() => demo.view3d?.stop());   // SwiftShader: draw only when a check asks (view())
await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#panelList .card').length === 1, null, { timeout: 10000 });
await click('#panelList .card canvas', 'switch', 'BAT');
// the first write waits 300 ms; a busy machine (SwiftShader compiling the 3D view at load) can take much longer
await page.waitForFunction(() => demo.panels.panels[0].lastWrite, null, { timeout: 20000 }).catch(() => {});
await wait(300);
s = await page.evaluate(() => ({ status: document.querySelector('#panelList .lightstatus').textContent, log: [...document.querySelectorAll('#log li')].map((li) => li.textContent) }));
check('failed light write: card shows the error name and text', /last write FAILED: NotAllowedError: Failed to write the feature report/.test(s.status), s.status);
check('failed light write: switch log reports it once, not 20 times a second', s.log.filter((t) => /Could not set the gear lights/.test(t)).length === 1, JSON.stringify(s.log));

// ---- 2d. ?mock=1&fail=feature: feature writes refused, output writes accepted; "Try all ways" says which works
await page.goto(base + '?mock=1&panels=1&fail=feature');
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.evaluate(() => demo.view3d?.stop());   // SwiftShader: draw only when a check asks (view())
await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#panelList .card').length === 1, null, { timeout: 10000 });
await page.click('#panelList .card .lab summary');
await page.click('#panelList .card .lab .tryall');
await page.waitForFunction(() => /accepted\. Now sending|None accepted/.test(document.querySelector('#panelList .card .lab .tries').textContent), null, { timeout: 30000 });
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
await page.evaluate(() => demo.view3d?.stop());   // SwiftShader: draw only when a check asks (view())
await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#panelList .card').length === 1, null, { timeout: 10000 });
await page.waitForFunction(() => demo.panels.panels[0].stuck, null, { timeout: 20000 }).catch(() => {});   // generous: slow under load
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

// ---- 3. ?mock=1&read=0: like the real panel, it sends nothing until a switch moves. The page neither asks nor
// writes the gear lights at connect (they stay as they are); one flip reports every switch, the knob and the lever
await page.goto(base + '?mock=1&panels=1&read=0');
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.evaluate(() => demo.view3d?.stop());   // SwiftShader: draw only when a check asks (view())
// set the pretend panel's controls before it is opened: nothing is sent, like a real panel left like this
await page.evaluate(() => { const m = demo.bus.panels[0]; m.flip('BAT', true); m.flip('FUEL', true); m.setMagneto('BOTH'); m.setGear('down'); });
await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#panelList .card').length === 1, null, { timeout: 10000 });
await wait(900);                                  // well past the 300 ms settle time
s = await page.evaluate(() => ({ known: demo.panels.panels[0].known, hint: document.querySelector('#panelList .hint').textContent, waiting: document.querySelector('#panelList .hint').classList.contains('waiting'), status: document.querySelector('#panelList .lightstatus').textContent, writes: demo.bus.panels[0].reports.length, asked: demo.bus.panels[0].getFeatureCalls, bat: demo.plane.switches.BAT }));
check('silent panel: positions unknown (“?”), hint says flip any switch and the picture will match', !s.known && /Flip any switch once and the picture will match the panel/.test(s.hint) && s.waiting, JSON.stringify(s));
check('silent panel: no read and no gear light write at connect (its lights stay as they are)', s.writes === 0 && s.asked === 0 && /left as they are/.test(s.status) && !s.bat, JSON.stringify(s));
await page.screenshot({ path: `${out}/demo-unknown.png`, fullPage: false });
await page.locator('#panelList .card canvas').screenshot({ path: `${out}/picture-unknown.png` });
await page.evaluate(() => demo.bus.panels[0].flip('TAXI', true));          // one real flip on the panel
await wait(600);
s = await page.evaluate(() => ({ known: demo.panels.panels[0].known, sw: { BAT: demo.plane.switches.BAT, FUEL: demo.plane.switches.FUEL, TAXI: demo.plane.switches.TAXI }, mag: demo.plane.magneto, lever: demo.plane.lever, hint: document.querySelector('#panelList .hint').textContent, waiting: document.querySelector('#panelList .hint').classList.contains('waiting'), shown: demo.bus.panels[0].shown }));
check('first flip: every position known at once (BAT, FUEL PUMP, TAXI on, magneto BOTH, lever down)', s.known && s.sw.BAT && s.sw.FUEL && s.sw.TAXI && s.mag === 'BOTH' && s.lever === 'down', JSON.stringify(s));
check('first flip: hint gone, gear lights now follow the airplane (three green)', !/Flip any switch/.test(s.hint) && !s.waiting && s.shown && Object.values(s.shown).every((c) => c === 'green'), JSON.stringify({ hint: s.hint, shown: s.shown }));
await page.screenshot({ path: `${out}/demo-after-first-flip.png`, fullPage: false });

// ---- 4. layout: the panel picture and the 3D view on screen together, no scrolling (1440x760 and 1280x700),
// with the pretend panel and with a connected (pretend) panel's card; phones get the word list
const rectsOf = (pg) => pg.evaluate(() => {
  const r = (el) => { const b = el.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
  const panel = document.querySelector('#panelList .card canvas') || document.querySelector('#preview');
  return { panel: r(panel), view: r(document.querySelector('#plane3d')), dash: r(document.getElementById('dash')), status: r(panel.closest('.card').querySelector('.lightstatus')), vh: innerHeight, scrollY };
});
for (const [w, h] of [[1440, 760], [1280, 700]]) for (const q of ['', '?mock=1&panels=1']) {
  const pg = await browser.newPage({ viewport: { width: w, height: h } });
  pg.setDefaultTimeout(120000);
  pg.on('pageerror', (e) => errors.push(String(e)));
  await pg.goto(base + q);
  await pg.waitForFunction(() => window.demo, null, { timeout: 30000 });
  if (q) { await pg.click('#connect'); await pg.waitForFunction(() => document.querySelectorAll('#panelList .card').length === 1, null, { timeout: 10000 }); }
  await pg.waitForTimeout(400);
  const r = await rectsOf(pg);
  check(`layout ${w}x${h}${q ? ' with a connected panel' : ''}: panel picture and 3D view (with its dashboard inside) fully on screen`, r.panel[3] <= r.vh && r.view[3] <= r.vh && r.status[3] <= r.vh && r.view[0] >= r.panel[2] && r.scrollY === 0 && r.dash[0] >= r.view[0] && r.dash[2] <= r.view[2] && r.dash[1] >= r.view[1] && r.dash[3] <= r.view[3], JSON.stringify(r));
  if (w === 1440) await pg.screenshot({ path: `${out}/layout-${w}x${h}${q ? '-mock' : ''}.png` });
  if (!q) {   // night (dim hangar) with BAT and NAV on: the nav lights' red and green glow on the floor
    await pg.evaluate(() => { const m = demo.previewBus.panels[0]; m.flip('BAT', true); m.flip('NAV', true); });
    const navOn = await pg.waitForFunction(() => demo.plane.switches.BAT && demo.plane.switches.NAV && demo.view3d.pools.navLeft.visible, null, { timeout: 30000 }).then(() => true, () => false);
    await pg.waitForTimeout(600);
    const r2 = await rectsOf(pg);
    check(`layout ${w}x${h} with NAV on at night: nav glow shown, still one screen`, navOn && r2.scrollY === 0 && r2.view[3] <= r2.vh, JSON.stringify(r2));
    await pg.screenshot({ path: `${out}/layout-${w}x${h}-nav-night.png` });
  }
  await pg.close();
}
{
  const pg = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  pg.setDefaultTimeout(120000);
  await pg.goto(base);
  await pg.waitForFunction(() => window.demo, null, { timeout: 30000 });
  await pg.waitForTimeout(400);
  const r = await pg.evaluate(() => ({ labels: document.querySelectorAll('#view3d .tag, #view3d .labels').length, words: document.querySelectorAll('#partsList li').length, wide: document.documentElement.scrollWidth <= innerWidth + 1 }));
  check('phone: no labels over the 3D view, the word list carries them, no sideways scrolling', r.labels === 0 && r.words === 16 && r.wide, JSON.stringify(r));
  await pg.screenshot({ path: `${out}/layout-phone.png`, fullPage: true });
  await pg.close();
}

check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\nbrowser demo: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
