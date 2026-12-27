// main.js - the demo page: a pretend airplane driven by one or more switch panels.
//
//   index.html                  real panels (Chrome / Edge): click Connect panel, pick the panel
//   index.html?mock=1           two pretend panels (add &panels=3 for three): click Connect panel once per panel,
//                               then click the pictures to work their switches
//   index.html?mock=1&read=0    the same, but the pretend panels don't answer the "where are your switches?"
//                               question, so the page waits for the first flip (what happens if a real panel doesn't)
//   index.html?mock=1&asreal=1  the pretend panels' pictures behave like a real panel's (see pageControls below)
//   index.html?mock=1&fail=1    the pretend panels refuse every gear light write (shows how an error looks);
//                               &fail=feature refuses only feature reports (output reports go through)
//   index.html?mock=1&hang=once the pretend panel never answers its first light write (what a real panel did):
//                               the card says it stopped answering and offers Reconnect (&hang=1: never answers)
//   index.html?flat=1           acts as if the browser had no WebGL (no 3D view, the word list carries everything)
// Without any panel the page shows a pretend panel ("preview") you can click, so it works everywhere.
import { SwitchPanels, createMockSwitchPanels, decodeInput, routeWords, STUCK_WORDS } from '../src/index.js';
import { createAirplane, setSwitch, setMagneto, setGearLever, step, gearLights, readout } from './airplane.js';
import { drawPicture, hitTest, nearestMagneto, gearAt, PICTURE_W, PICTURE_H } from './picture.js';
import { partItems, MAGNETO_HELP } from './parts.js';
import { createDash } from './dash.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const mockCount = params.has('mock') ? Math.max(1, Math.min(8, Number(params.get('panels')) || 2)) : 0;
const hang = params.get('hang');
const bus = mockCount ? createMockSwitchPanels(mockCount, { getFeature: params.get('read') === '0' ? 'none' : 'state', failFeature: !!params.get('fail'), failOutput: params.get('fail') === '1', hangFeature: hang === 'once' ? 'once' : !!hang }) : null;
// Real panels: no switch request at open (a real panel's first request never finished), the first light write waits
// 300 ms. Pretend panels answer the request like the sources say (unless &read=0).
const panels = new SwitchPanels(bus ? { hid: bus.hid, readOnOpen: params.get('read') !== '0' } : {});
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

// ---------------------------------------------------------------- gear light lab: send any bytes, see what lights
// For finding out on a real panel what it accepts: send any value as the feature report the library uses (or as an
// output report), step one byte through a range, ask the panel what it declares, read its feature report back, and
// see every write the library made with the panel's answer (accepted, or the browser's error text).
const h2 = (x) => x.toString(16).padStart(2, '0');
const BIT_NAMES = ['N green', 'L green', 'R green', 'N red', 'L red', 'R red', 'bit 6', 'bit 7'];
const MAX_BYTES = 8;

function describeDevice(dev) {
  if (!dev?.collections) return 'No device behind this picture. Open the lab on a connected panel.';
  const hex = (n, w = 4) => '0x' + ((n ?? 0) >>> 0).toString(16).padStart(w, '0');
  const lines = [`${dev.productName || 'panel'}  vendor ${hex(dev.vendorId)} product ${hex(dev.productId)}`];
  const walk = (cols, depth) => {
    for (const c of cols || []) {
      const pad = '  '.repeat(depth);
      lines.push(`${pad}collection: usage page ${hex(c.usagePage)}, usage ${hex(c.usage)}`);
      for (const [kind, list] of [['in (panel -> computer)', c.inputReports], ['out (computer -> panel)', c.outputReports], ['feature (both ways)', c.featureReports]]) {
        for (const r of list || []) {
          const bits = (r.items || []).reduce((n, it) => n + (it.reportSize || 0) * (it.reportCount || 0), 0);
          lines.push(`${pad}  ${kind}: report id ${r.reportId || 0}, ${bits / 8} bytes`);
          // each item: how many fields of how many bits, whether it is padding (constant), and what it is for (usage)
          let bit = 0;
          for (const it of r.items || []) {
            const n = (it.reportSize || 0) * (it.reportCount || 0);
            const use = it.isRange || (it.usageMinimum !== undefined && it.usages?.length === 0)
              ? `usages ${hex(it.usageMinimum, 8)}-${hex(it.usageMaximum, 8)}`
              : it.usages?.length ? `usages ${it.usages.slice(0, 8).map((u) => hex(u, 8)).join(' ')}${it.usages.length > 8 ? ' ...' : ''}` : 'no usage';
            lines.push(`${pad}    bits ${bit}-${bit + n - 1}: ${it.reportCount}x${it.reportSize} bits, ${it.isConstant ? 'PADDING (constant)' : 'data'}, ${use}`);
            bit += n;
          }
        }
      }
      walk(c.children, depth + 1);
    }
  };
  walk(dev.collections, 0);
  if (lines.length === 1) lines.push('The browser gave no description for this device.');
  return lines.join('\n');
}

function writeWords(w) {
  if (!w) return 'nothing sent yet';
  const call = `${w.how === 'output' ? 'sendReport' : 'sendFeatureReport'}(${w.reportId}, [${Array.from(w.bytes, h2).join(' ')}])`;
  return `${call} at ${w.at.toTimeString().slice(0, 8)}: ${w.ok ? 'accepted by the panel' : 'FAILED: ' + w.error}`;
}

function addLab(container, panel, label) {
  const box = document.createElement('details');
  box.className = 'lab';
  const route = panel.route || { how: 'feature', reportId: 0, bytes: 1, from: 'published sources' };
  const n0 = Math.max(1, Math.min(MAX_BYTES, route.bytes || 1));
  box.innerHTML = `<summary>Gear light lab: send raw bytes, ask the panel what it accepts</summary>
    <p class="hint">Normally the library sets the lights with <code>${route.how === 'output' ? 'sendReport' : 'sendFeatureReport'}(${route.reportId}, ${n0} byte${n0 > 1 ? 's' : ''})</code>
      (from the ${route.from}): byte 1 bits 01 02 04 = N L R green, 08 10 20 = N L R red (from the published sources). Here you can send any value
      and see whether the real lights change. "Last write" shows exactly what went out and what the browser answered.
      "Back to airplane" returns the lights to the pretend airplane.</p>
    <p class="lastwrite">Last write: nothing sent yet</p>
    <fieldset class="group"><legend>Send these bytes</legend>
      <p>As <select class="how"><option value="feature"${route.how === 'feature' ? ' selected' : ''}>feature report (sendFeatureReport)</option><option value="output"${route.how === 'output' ? ' selected' : ''}>output report (sendReport)</option></select>
         report id <input type="text" class="rid" size="2" maxlength="2" value="${h2(route.reportId)}" title="report id (hex); the library uses the descriptor's">
         bytes <select class="count">${Array.from({ length: MAX_BYTES }, (_, i) => `<option${i + 1 === n0 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select></p>
      <div class="byterow"><span class="rowname">bytes (hex)</span></div>
      <p class="bits">Byte 1 bits: ${BIT_NAMES.map((name, i) => `<button type="button" class="bit" data-bit="${i}" title="toggle 0x${h2(1 << i)} in byte 1 and send">${name} <small>${h2(1 << i)}</small></button>`).join(' ')}</p>
      <p><button type="button" class="once" title="One single write of these bytes, nothing before or after it: for a first try on a fresh connection">Send once now</button>
         <span class="onceresult hint">one write, then its answer: OK, the error, or no answer</span></p>
      <p><button type="button" class="send">Send these bytes</button>
         <button type="button" class="off" title="Every byte 00: all three lights off">All off</button>
         <button type="button" class="stop">Back to airplane</button></p>
      <p><button type="button" class="tryall" title="Tries each way below once with byte 1 (07 = all green if byte 1 is 00) and lists which ones the browser accepts">Try all ways</button>
         <span class="hint">feature report id 0 with 1 byte, with 2 bytes [lights 00] and [00 lights], output report id 0 with 1 and 2 bytes (and the descriptor's own, if different). Watch the real lights after each.</span></p>
      <pre class="tries"></pre>
    </fieldset>
    <fieldset class="group"><legend>Step one byte</legend>
      <p>Byte <select class="which"></select>
         from <input type="text" class="lo" size="2" maxlength="2" value="00" title="lowest value to step through (hex)">
         to <input type="text" class="hi" size="2" maxlength="2" value="3f" title="highest value to step through (hex)">
         <span class="hint">Auto steps once a second; Prev/Next step by hand (left/right arrow keys too, space = Auto/Pause).
         Steps wrap around inside the range.</span></p>
      <p class="stepper"><button type="button" class="prev" title="One value down (left arrow)">◀ Prev</button>
         <span class="now">--</span>
         <button type="button" class="next" title="One value up (right arrow)">Next ▶</button>
         <button type="button" class="auto">▶ Auto</button></p>
    </fieldset>
    <fieldset class="group"><legend>What the panel accepts</legend>
      <p class="hint">When the browser connects, the panel describes every message it can send and receive, and how
        many bytes each holds (its "report descriptor"). "Read back" asks the panel for its feature report (the
        sources say it answers with the three switch bytes); on one real panel that request failed and every light
        write after it hung until a reconnect, so the page never asks by itself. "Copy report" copies all of this
        (without asking the panel) plus the library's log so you can paste it into a message.</p>
      <p><button type="button" class="describe">Ask the panel</button>
         <button type="button" class="readback" title="Asks the panel for its feature report (receiveFeatureReport). May stop the lights until you reconnect.">Read back (may stop the lights until you reconnect)</button>
         <button type="button" class="history">Library log</button>
         <button type="button" class="copy">Copy report</button></p>
      <pre class="described"></pre>
    </fieldset>`;
  const row = box.querySelector('.byterow');
  const inputs = Array.from({ length: MAX_BYTES }, (_, i) => {
    const l = document.createElement('label');
    l.innerHTML = `${i + 1}<input type="text" size="2" maxlength="2" value="00">`;
    row.append(l);
    return l.querySelector('input');
  });
  const count = () => Number(box.querySelector('.count').value);
  const which = () => Number(box.querySelector('.which').value);
  const fillWhich = () => {
    const sel = box.querySelector('.which'), keep = Math.min(which() || 0, count() - 1);
    sel.innerHTML = '';
    for (let i = 0; i < count(); i++) sel.append(new Option(`byte ${i + 1}`, i));
    sel.value = keep;
    inputs.forEach((el, i) => { el.parentElement.hidden = i >= count(); });
  };
  fillWhich();
  const read = () => inputs.slice(0, count()).map((el) => parseInt(el.value, 16) & 0xff || 0);
  const opts = () => ({ how: box.querySelector('.how').value, reportId: parseInt(box.querySelector('.rid').value, 16) & 0xff || 0 });
  const autoBtn = box.querySelector('.auto');
  let timer = null;
  const showBits = () => box.querySelectorAll('.bit').forEach((b) => b.classList.toggle('on', !!(read()[0] & (1 << Number(b.dataset.bit)))));
  const send = (bytes) => {
    panel.sendRaw(bytes, opts()); panel.userData.raw = true; showBits();
    log(`${label}: lab sends ${opts().how} report ${opts().reportId}: ${bytes.map(h2).join(' ')}`);
  };
  const hex = (sel, dflt) => { const v = parseInt(box.querySelector(sel).value, 16); return Number.isFinite(v) ? v & 0xff : dflt; };
  const range = () => { const a = hex('.lo', 0), b = hex('.hi', 255); return a <= b ? [a, b] : [b, a]; };   // swapped if backwards
  const show = () => { const i = which(), v = read()[i], [lo, hi] = range(); box.querySelector('.now').textContent = `byte ${i + 1} = ${h2(v)} (${v}) · ${h2(lo)}-${h2(hi)}${timer ? '' : ' · paused'}`; };
  // step the chosen byte by +1 / -1 inside the range (wrapping from the top back to the bottom) and send
  const step = (d) => {
    const i = which(), [lo, hi] = range(), n = hi - lo + 1, cur = read()[i];
    const next = cur < lo || cur > hi ? (d > 0 ? lo : hi) : lo + ((cur - lo + d + n) % n);
    inputs[i].value = h2(next); send(read()); show();
  };
  const pause = () => { clearInterval(timer); timer = null; autoBtn.textContent = '▶ Auto'; show(); };
  const auto = () => { clearInterval(timer); timer = setInterval(() => step(1), 1000); autoBtn.textContent = '⏸ Pause'; send(read()); show(); };
  box.querySelector('.count').onchange = () => { pause(); fillWhich(); show(); };
  box.querySelector('.send').onclick = () => { pause(); send(read()); show(); };
  box.querySelector('.once').onclick = async () => {
    pause();
    const out = box.querySelector('.onceresult');
    out.textContent = 'sending…';
    const r = await panel.tryWrite(read(), opts());
    out.textContent = r.ok ? `OK: ${r.call} accepted in ${r.ms} ms` : r.noAnswer ? `NO ANSWER: ${r.call}: ${r.error}. ${STUCK_WORDS}` : `FAILED: ${r.call}: ${r.error}`;
    log(`${label}: send once: ${out.textContent}`);
  };
  box.querySelectorAll('.bit').forEach((b) => { b.onclick = () => { pause(); inputs[0].value = h2(read()[0] ^ (1 << Number(b.dataset.bit))); send(read()); show(); }; });
  autoBtn.onclick = () => (timer ? pause() : auto());
  box.querySelector('.prev').onclick = () => { pause(); step(-1); };
  box.querySelector('.next').onclick = () => { pause(); step(1); };
  box.querySelector('.which').onchange = () => { pause(); };
  document.addEventListener('keydown', (e) => {
    if (!box.open || ['INPUT', 'SELECT', 'BUTTON', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') { pause(); step(-1); e.preventDefault(); }
    if (e.key === 'ArrowRight') { pause(); step(1); e.preventDefault(); }
    if (e.key === ' ') { if (timer) pause(); else auto(); e.preventDefault(); }
  });
  box.querySelector('.off').onclick = () => { pause(); inputs.forEach((el) => { el.value = '00'; }); send(read()); show(); };
  const out = box.querySelector('.described');
  const describe = () => describeDevice(panel.hidDevice);
  const readBack = async () => {
    const dev = panel.hidDevice;
    if (!dev?.receiveFeatureReport) return 'This panel cannot be asked (the browser has no receiveFeatureReport).';
    try {
      const v = await dev.receiveFeatureReport(0);
      const bytes = Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), h2);
      log(`${label}: read back ${bytes.join(' ')}`);
      return `Read back (receiveFeatureReport(0)): ${bytes.length} bytes: ${bytes.join(' ')}`;
    } catch (err) { return `The panel refused to read back: ${err.name}: ${err.message}`; }
  };
  const history = () => `Gear lights normally via ${panel.route ? routeWords(panel.route) : '?'}\nLibrary log (newest last):\n${panel.history.slice(-30).join('\n') || '(empty)'}`;
  box.querySelector('.describe').onclick = () => { out.textContent = describe(); };
  box.querySelector('.readback').onclick = async () => { out.textContent = await readBack(); };
  box.querySelector('.history').onclick = () => { out.textContent = history(); };
  box.querySelector('.copy').onclick = async () => {
    const text = [`${label}: ${navigator.userAgent}`, `Gear lights normally via ${panel.route ? routeWords(panel.route) : '?'}`, `Last write: ${writeWords(panel.lastWrite)}`,
      box.querySelector('.tries').textContent, describe(), history()].filter(Boolean).join('\n\n');
    out.textContent = text;
    try { await navigator.clipboard.writeText(text); log(`${label}: report copied to the clipboard`); } catch { log(`${label}: copy did not work; select the text in the lab and copy it by hand`); }
  };
  box.querySelector('.tryall').onclick = async () => {
    pause();
    const tries = box.querySelector('.tries');
    if (panel.stuck || panel.sending) {             // never queue more writes behind one that got no answer
      tries.textContent = `Reconnect first: ${panel.stuck ? 'a write got no answer, so every new try would only wait behind it' : 'a write is still on its way'}. ${STUCK_WORDS}`;
      return;
    }
    const b1 = read()[0] || 0x07;
    // [how, report id, bytes]; feature id 0 with 2 bytes is tried both ways round ([lights, 00] and [00, lights]),
    // in case the panel wants its report id inside the data
    const pad = (n) => [b1, ...Array(n - 1).fill(0)];
    const ways = [[route.how, route.reportId, pad(n0)], ['feature', 0, [b1]], ['feature', 0, [b1, 0]], ['feature', 0, [0, b1]], ['output', 0, [b1]], ['output', 0, [b1, 0]]]
      .filter((w, i, all) => all.findIndex((x) => JSON.stringify(x) === JSON.stringify(w)) === i);
    // the descriptor's own form (1-byte feature report, id 0, on the real panel) is the right one; the others are
    // there to compare and are expected to be refused right away
    const right = JSON.stringify([route.how, route.reportId, pad(n0)]);
    const lines = [`Trying ${ways.length} ways with byte 1 = ${h2(b1)} (one every 1.5 s, watch the real lights):`];
    tries.textContent = lines.join('\n');
    let first = null;
    for (const [how, reportId, bytes] of ways) {
      const r = await panel.tryWrite(bytes, { how, reportId });
      const note = JSON.stringify([how, reportId, bytes]) === right ? '  [the descriptor\'s form: the one that should work]' : '  [expected to be refused (wrong size or type)]';
      lines.push(`${r.ok ? 'OK    ' : r.noAnswer ? 'NO ANSWER' : 'FAILED'} ${r.call}${r.ok ? `: accepted (${r.ms} ms)` : ': ' + r.error}${note}`);
      tries.textContent = lines.join('\n');
      if (r.ok && !first) first = { bytes, how, reportId };
      if (r.noAnswer || r.notSent) { lines.push(`Stopped: the panel stopped answering, so every later try would only wait behind this one. ${STUCK_WORDS}`); break; }
      await new Promise((res) => setTimeout(res, 1500));
    }
    const ok = lines.filter((l) => l.startsWith('OK')).length;
    lines.push(first ? `${ok} of ${ways.length} accepted. Now sending the first that worked again and keeping it (did the lights change?).` : 'None accepted. Copy report below and send it.');
    tries.textContent = lines.join('\n');
    log(`${label}: try all: ${ok} of ${ways.length} accepted${first ? `, first: ${first.how} report ${first.reportId}, ${first.bytes.length} byte(s)` : ''}`);
    if (first) {
      box.querySelector('.how').value = first.how; box.querySelector('.rid').value = h2(first.reportId);
      box.querySelector('.count').value = String(first.bytes.length); fillWhich();
      first.bytes.forEach((b, i) => { inputs[i].value = h2(b); });
      send(read());
    }
  };
  box.querySelector('.stop').onclick = () => { pause(); panel.stopRaw(); panel.userData.raw = false; box.querySelector('.now').textContent = '--'; log(`${label}: lab off, back to airplane`); };
  panel.userData.lab = box;
  container.append(box);
}

// ---------------------------------------------------------------- one card per connected panel
panels.addEventListener('connect', (e) => {
  const panel = e.detail.panel;
  const mock = bus?.panels.find((m) => m.hidDevice === panel.hidDevice);
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `<h3></h3> <button type="button" class="identify" title="Blinks this panel's number on its gear lights for 3 seconds">Identify</button>
    <button type="button" class="forget" title="Disconnect this panel and make the browser forget it">Disconnect &amp; forget</button>
    <p class="hint">&nbsp;</p><canvas width="${PICTURE_W}" height="${PICTURE_H}"></canvas><p class="lightstatus">&nbsp;</p>
    <p class="stuckbox" hidden><span></span> <button type="button" class="reconnect" title="Closes and opens the panel again, then tries one gear light write">Reconnect</button></p>`;
  card.querySelector('h3').textContent = `Switch panel “${panel.id}”${mock ? ' (pretend)' : ''}`;
  card.querySelector('.identify').onclick = () => panel.identify();
  card.querySelector('.forget').onclick = () => panels.forget(panel).catch((err) => log('⚠ ' + err.message));
  card.querySelector('.stuckbox span').textContent = `⚠ ${STUCK_WORDS}`;
  card.querySelector('.reconnect').onclick = async () => {
    log(`${panel.id}: reconnecting…`);
    const w = await panel.reconnect();
    log(`${panel.id}: reconnect: ${w?.ok ? 'the panel answered, gear light write accepted' : `still no luck (${w?.error || 'nothing sent'})`}`);
  };
  panel.addEventListener('stuck', () => log(`${panel.id}: ⚠ ${STUCK_WORDS}`));
  panel.userData.card = card;
  panel.userData.ctx = card.querySelector('canvas').getContext('2d');
  const asReal = !mock || params.get('asreal') === '1';
  panel.userData.pretendClicks = !asReal;
  clickable(card.querySelector('canvas'), asReal ? pageControls(panel, panel.id) : mockControls(mock));
  wire(panel, panel.id);
  addLab(card, panel, panel.id);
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
const previewPanels = new SwitchPanels({ hid: previewBus.hid, readOnOpen: true, firstWriteDelayMs: 0 });
previewPanels.addEventListener('connect', (e) => { wire(e.detail.panel, 'preview'); });
const preview = await previewPanels.connect();
preview.userData.ctx = $('preview').getContext('2d');
clickable($('preview'), mockControls(previewBus.panels[0]));
addLab($('previewBox'), preview, 'preview');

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
const legend = [];
const dash = createDash($('dash'));
$('knobhelp').querySelector('p').textContent = MAGNETO_HELP;
// start drawing now: the panel picture, the dashboard and the lists must not wait for three.js to download
setInterval(tick, 50);
tick();
// the 3D view (three.js, loaded after the rest is on screen, so a slow download or a browser without WebGL still
// gets everything else)
let view3d = null;
if (!params.has('flat')) {
  try { view3d = (await import('./plane3d/scene.js')).createView3d($('view3d')); } catch (err) { console.warn('3D view not available:', err); }
}
if (view3d) {
  view3d.sync(plane);
  view3d.start();
  // one fixed look: the default paint (white with red and navy stripes) in the dim hangar, where the lights show
  // best. view3d.setLivery() and view3d.setMode('day') stay as code-only options.
} else {
  $('view3d').classList.add('flat');
  $('view3d').querySelector('.nogl').hidden = false;
}
function tick() {
  step(plane, 0.05);
  dash(plane);
  const lights = gearLights(plane);
  const all = [...panels.panels, ...($('previewBox').hidden ? [] : [preview])];
  for (const p of all) {
    // the gear lights follow the airplane only once the panel has reported where its gear lever is: until then
    // nothing is written and the panel's lights stay as they are (unchanged lights are not sent again, so this is cheap)
    if (p.known) p.setGearLights(lights);
    drawPicture(p.userData.ctx, { state: viewState(p), known: p.known, sure: overOf(p).switches, shown: p.shown });
    const hint = p.userData.card?.querySelector('.hint');
    if (hint) {
      hint.textContent = p.userData.pretendClicks && p.known ? 'Pretend panel: click its switches, the magneto words or the gear lever.'
        : p.known ? 'The picture follows the panel. Clicking it works the airplane too, until the real control moves.'
        : 'Flip any switch once and the picture will match the panel. (The panel sends nothing until a switch moves, so until then its switches show “?”.)';
      hint.classList.toggle('waiting', !p.known);
    }
    const card = p.userData.card || $('previewBox');
    const status = card.querySelector('.lightstatus');
    if (status) { const [text, bad] = lightWords(p, lights); if (status.textContent !== text) status.textContent = text; status.title = text + ' Green = wheel down and locked, red = moving, dark = wheel up.'; status.classList.toggle('bad', bad); }
    const stuck = card.querySelector('.stuckbox');
    if (stuck) stuck.hidden = !p.stuck;
    const last = p.userData.lab?.querySelector('.lastwrite');
    if (last) last.textContent = `Last write: ${writeWords(p.lastWrite)}`;
  }
  readout(plane).forEach(([, value, why], i) => {
    rows[i].children[1].textContent = value;
    rows[i].children[2].textContent = why;
  });
  partItems(plane).forEach(([name, state, why], i) => {
    const li = legend[i] || (legend[i] = $('partsList').appendChild(document.createElement('li')));
    const text = `<b>${name}</b>: <span class="state">${state}</span> <span class="why">${why}</span>`;
    if (li.innerHTML !== text) li.innerHTML = text;
    li.classList.toggle('on', !/^off|^closed|^up|^still/i.test(state));
  });
}

// One short line under each picture: the gear lights and what really went to the panel. [text, isProblem]
function lightWords(p, lights) {
  if (p.stuck) return [`⚠ ${STUCK_WORDS}`, true];
  const what = p.raw ? 'Gear lights: the lab is sending its own bytes (“Back to airplane” stops it)'
    : !p.known ? 'Gear lights left as they are until the panel reports its switches (flip any switch)'
    : !plane.switches.BAT ? 'Gear lights dark: no electricity (MASTER BAT is off)'
    : `Gear lights ${['nose', 'left', 'right'].map((w) => `${w[0].toUpperCase()} ${lights[w]}`).join(', ')} (MASTER BAT is on)`;
  const w = p.lastWrite;
  if (w && !w.ok) return [`${what} · ⚠ last write FAILED: ${w.error} (see the lab)`, true];
  return [`${what} · ${!w ? 'nothing sent yet' : `last sent ${Array.from(w.bytes, h2).join(' ')}: accepted`}`, false];
}

function log(text) {
  const logList = $('log');
  const li = document.createElement('li'); li.textContent = text;
  logList.prepend(li);
  while (logList.children.length > 14) logList.lastChild.remove();
}

// for tests and the browser console
window.demo = { plane, panels, bus, preview, previewBus, tick, viewState, partItems, view3d };
