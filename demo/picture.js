// picture.js - a simple 2D picture of the switch panel that mirrors what the library reports and what the gear
// lights were last sent. Not to scale, but laid out like the diagram in the panel's printed user manual:
//
//   - the magneto (ignition) knob at the upper left, its positions printed in an arc above it, left to right:
//     OFF, L, R, BOTH/ALL, START (seen on a real panel: L is bit 0x40 and R 0x80, the reverse of the published sources)
//   - top row: MASTER BAT. and ALT. side by side in one frame, then AVIONICS MASTER, FUEL PUMP, DE-ICE, PITOT HEAT,
//     each with "ON" printed above it
//   - bottom row: COWL on its own at the left ("CLOSE" printed above it), then the word LIGHTS written top to bottom,
//     then PANEL, BEACON, NAV., STROBE, TAXI, LANDING (the six light switches sit under the top row's six)
//   - right side: the three LANDING GEAR lights (N on top, L and R below) inside a printed triangle with cut-off
//     tips, a printed line up to the words LANDING GEAR, and at the far right the gear lever with GEAR UP printed
//     above (joined to the lever by a printed line on the right) and GEAR DOWN below
//   - BOTH/ALL is printed underlined (seen on a real panel, like the triangle and the two lines)
//
// hitTest() turns a click on the picture into a control, and nearestMagneto() turns a drag around the knob into a
// position, so the demo can work the switches with the mouse.
export const PICTURE_W = 1000, PICTURE_H = 330;

const TOP_ROW = ['BAT', 'ALT', 'AVIONICS', 'FUEL', 'DE_ICE', 'PITOT'];
const LIGHT_ROW = ['PANEL', 'BEACON', 'NAV', 'STROBE', 'TAXI', 'LANDING'];
const ALL = [...TOP_ROW, 'COWL', ...LIGHT_ROW];
// the words printed under each switch (one or two lines)
const NAME = {
  BAT: ['BAT.'], ALT: ['ALT.'], AVIONICS: ['AVIONICS', 'MASTER'], FUEL: ['FUEL', 'PUMP'], DE_ICE: ['DE-ICE'],
  PITOT: ['PITOT', 'HEAT'], COWL: ['COWL'], PANEL: ['PANEL'], BEACON: ['BEACON'], NAV: ['NAV.'], STROBE: ['STROBE'],
  TAXI: ['TAXI'], LANDING: ['LANDING'],
};
// the word printed above each switch: "ON" unless listed here (BAT and ALT share one "MASTER" heading instead)
const ABOVE = { COWL: 'CLOSE', BAT: '', ALT: '' };

const COL = { x0: 380, gap: 80, w: 54 };                    // switch columns (centers at x0 + i * gap)
const ROW = { top: 30, bottom: 182, h: 120 };               // each row: word above, switch body, name below
const COWL_X = 255;                                         // COWL's column center
const KNOB = { x: 135, y: 150, r: 50, labelR: 88 };
const MAG_ANGLES = { OFF: 205, L: 237, R: 270, BOTH: 303, START: 335 };   // degrees, screen coordinates (270 = up)
const MAG_TEXT = { BOTH: 'BOTH/ALL' };
const LIGHTS = { nose: [858, 140], left: [832, 190], right: [884, 190], r: 15 };
const LIGHT_FRAME = { top: 96, left: 790, right: 926, bottom: 218 };   // the printed triangle around the lights
const LEVER = { x: 930, y: 45, w: 50, h: 240 };
const COLOR = { green: '#3dff6e', red: '#ff3b2f', yellow: '#ffd23f', off: '#2a2f35' };
const TEXT = '#c9d1d9', DIM = '#8b949e', LIT = '#ffd166';

const rad = (deg) => deg * Math.PI / 180;
const at = (deg, r) => [KNOB.x + Math.cos(rad(deg)) * r, KNOB.y + Math.sin(rad(deg)) * r];
const inBox = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const columnX = (name) => (name === 'COWL' ? COWL_X
  : COL.x0 + COL.gap * (TOP_ROW.includes(name) ? TOP_ROW.indexOf(name) : LIGHT_ROW.indexOf(name)));
// the clickable box of one switch: from the word above it to the name under it
function switchBox(name) {
  const y = TOP_ROW.includes(name) ? ROW.top : ROW.bottom;
  return { x: columnX(name) - COL.w / 2, y, w: COL.w, h: ROW.h };
}

/**
 * Draw the panel.
 * view: { state: { switches, magneto, gear } (like panel.state; magneto / gear null = not known yet, drawn as "?"),
 *         known: boolean (false = the switch positions were not reported yet, drawn as "?"),
 *         sure: { NAME: true } switches known anyway (set on screen), shown: { nose, left, right } colors | null }
 */
export function drawPicture(ctx, view) {
  const st = view.state || { switches: {}, magneto: null, gear: null };
  const known = view.known !== false;
  const sure = view.sure || {};
  const shown = view.shown || { nose: 'off', left: 'off', right: 'off' };
  ctx.save();
  ctx.fillStyle = '#16191d'; roundRect(ctx, 0, 0, PICTURE_W, PICTURE_H, 18); ctx.fill();
  ctx.strokeStyle = '#3a4048'; ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

  // magneto knob: the five positions printed in an arc; the knob's bar (like a key) points at the reported one
  for (const [pos, deg] of Object.entries(MAG_ANGLES)) {
    const [x, y] = at(deg, KNOB.labelR);
    ctx.strokeStyle = DIM; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(...at(deg, KNOB.r + 9)); ctx.lineTo(...at(deg, KNOB.r + 19)); ctx.stroke();
    ctx.fillStyle = st.magneto === pos ? LIT : TEXT;
    ctx.font = `${st.magneto === pos ? 800 : 600} 14px system-ui, sans-serif`;
    ctx.fillText(MAG_TEXT[pos] || pos, x, y);
    if (pos === 'BOTH') {                              // the panel prints BOTH/ALL underlined
      const w = ctx.measureText(MAG_TEXT[pos]).width;
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x - w / 2, y + 9); ctx.lineTo(x + w / 2, y + 9); ctx.stroke();
    }
  }
  disc(ctx, KNOB.x, KNOB.y, KNOB.r + 3, '#0b0d10');
  disc(ctx, KNOB.x, KNOB.y, KNOB.r, '#2b3036');
  if (st.magneto) {
    ctx.save(); ctx.translate(KNOB.x, KNOB.y); ctx.rotate(rad(MAG_ANGLES[st.magneto]));
    ctx.fillStyle = '#d0d7de'; roundRect(ctx, -KNOB.r + 8, -11, 2 * KNOB.r - 16, 22, 8); ctx.fill();   // the grip
    ctx.fillStyle = '#ff7b3a';                                                                         // its pointer
    ctx.beginPath(); ctx.moveTo(KNOB.r - 6, 0); ctx.lineTo(KNOB.r - 20, -8); ctx.lineTo(KNOB.r - 20, 8); ctx.fill();
    ctx.restore();
  } else { ctx.fillStyle = DIM; ctx.font = '22px system-ui'; ctx.fillText('?', KNOB.x, KNOB.y); }

  // the MASTER frame around BAT and ALT, and the word LIGHTS down the left of the light switches
  const m = { x: columnX('BAT') - COL.w / 2 - 6, w: COL.gap + COL.w + 12 };
  ctx.strokeStyle = '#59616b'; ctx.lineWidth = 1.5; ctx.strokeRect(m.x, ROW.top + 8, m.w, ROW.h - 34);
  ctx.fillStyle = '#16191d'; ctx.fillRect(m.x + m.w / 2 - 36, ROW.top, 72, 16);
  ctx.fillStyle = TEXT; ctx.font = '700 12px system-ui'; ctx.fillText('MASTER', m.x + m.w / 2, ROW.top + 8);
  ctx.font = '700 11px system-ui';
  [...'LIGHTS'].forEach((c, i) => ctx.fillText(c, COL.x0 - COL.gap / 2 - 6, ROW.bottom + 50 + (i - 2.5) * 13));
  // the 13 switches; MASTER BAT and ALT are drawn red, like the master switch in many real airplanes
  for (const name of ALL) {
    const on = known || sure[name] ? !!st.switches[name] : null;
    toggle(ctx, switchBox(name), name in ABOVE ? ABOVE[name] : 'ON', NAME[name], on, name === 'BAT' || name === 'ALT');
  }

  // gear lights: nose on top, left and right below, like the wheels seen from above, inside a printed triangle with
  // cut-off tips; a printed line joins the words LANDING GEAR to the triangle
  const [nx, ny] = LIGHTS.nose;
  ctx.fillStyle = TEXT; ctx.font = '700 11px system-ui'; ctx.fillText('LANDING GEAR', nx, LIGHT_FRAME.top - 34);
  ctx.strokeStyle = '#8b949e'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(nx, LIGHT_FRAME.top - 26); ctx.lineTo(nx, LIGHT_FRAME.top); ctx.stroke();
  chamferedTriangle(ctx, [nx, LIGHT_FRAME.top], [LIGHT_FRAME.left, LIGHT_FRAME.bottom], [LIGHT_FRAME.right, LIGHT_FRAME.bottom], 12);
  ctx.stroke();
  for (const w of ['nose', 'left', 'right']) {
    const [x, y] = LIGHTS[w];
    disc(ctx, x, y, LIGHTS.r + 3, '#0b0d10');
    disc(ctx, x, y, LIGHTS.r, COLOR[shown[w]] || COLOR.off);
    ctx.fillStyle = shown[w] === 'off' ? DIM : '#000'; ctx.font = '700 11px system-ui';
    ctx.fillText(w[0].toUpperCase(), x, y);
  }

  // gear lever: a wheel-shaped handle in a slot, up or down
  const cx = LEVER.x + LEVER.w / 2;
  ctx.fillStyle = TEXT; ctx.font = '700 11px system-ui';
  ctx.fillText('GEAR UP', cx, LEVER.y - 22);
  // the printed line on the right that joins GEAR UP to the lever's slot
  ctx.strokeStyle = '#8b949e'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(cx + 30, LEVER.y - 22); ctx.lineTo(cx + 36, LEVER.y - 22); ctx.lineTo(cx + 36, LEVER.y + 14); ctx.lineTo(cx + 9, LEVER.y + 14); ctx.stroke();
  ctx.fillText('GEAR DOWN', cx - 4, LEVER.y + LEVER.h + 22);
  ctx.fillStyle = '#0b0d10'; roundRect(ctx, cx - 7, LEVER.y + 10, 14, LEVER.h - 20, 7); ctx.fill();
  if (st.gear) {
    const y = st.gear === 'up' ? LEVER.y + 34 : LEVER.y + LEVER.h - 34;
    ctx.fillStyle = '#e6edf3'; roundRect(ctx, cx - 24, y - 16, 48, 32, 8); ctx.fill();   // the handle, like a wheel
    ctx.fillStyle = '#59616b'; roundRect(ctx, cx - 24, y - 3, 48, 6, 3); ctx.fill();
  } else { ctx.fillStyle = DIM; ctx.font = '22px system-ui'; ctx.fillText('?', cx, LEVER.y + LEVER.h / 2); }
  ctx.restore();
}

/** What a click at picture coordinates (x, y) would operate, or null. */
export function hitTest(x, y) {
  for (const [pos, deg] of Object.entries(MAG_ANGLES)) {
    const [lx, ly] = at(deg, KNOB.labelR);
    if (Math.hypot(x - lx, y - ly) < 22) return { kind: 'magneto', position: pos };
  }
  if (Math.hypot(x - KNOB.x, y - KNOB.y) <= KNOB.r + 4) return { kind: 'knob' };   // grab the knob to turn it
  for (const name of ALL) if (inBox(switchBox(name), x, y)) return { kind: 'switch', name };
  if (inBox({ x: LEVER.x - 10, y: LEVER.y, w: LEVER.w + 20, h: LEVER.h }, x, y)) return { kind: 'gear', position: gearAt(y) };
  return null;
}

/** Dragging the knob: the position printed nearest the pointer's direction (null right at the middle). */
export function nearestMagneto(x, y) {
  if (Math.hypot(x - KNOB.x, y - KNOB.y) < 12) return null;
  const deg = (Math.atan2(y - KNOB.y, x - KNOB.x) * 180 / Math.PI + 360) % 360;
  let best = null, dist = Infinity;
  for (const [pos, a] of Object.entries(MAG_ANGLES)) {
    const d = Math.abs(((deg - a + 540) % 360) - 180);
    if (d < dist) { best = pos; dist = d; }
  }
  return best;
}

/** Dragging the lever: the upper half of its slot is UP, the lower half DOWN. */
export const gearAt = (y) => (y < LEVER.y + LEVER.h / 2 ? 'up' : 'down');

// Where each control's middle is, for tests that click the picture.
export function controlPoint(kind, name) {
  if (kind === 'magneto') return at(MAG_ANGLES[name], KNOB.labelR);
  if (kind === 'knob') return [KNOB.x, KNOB.y];
  if (kind === 'switch') { const b = switchBox(name); return [b.x + b.w / 2, b.y + b.h / 2]; }
  if (kind === 'gear') return [LEVER.x + LEVER.w / 2, name === 'up' ? LEVER.y + 34 : LEVER.y + LEVER.h - 34];
  if (kind === 'light') return LIGHTS[name];
  return null;
}

// ---------------------------------------------------------------- drawing helpers
// A toggle switch: "ON" (or CLOSE) printed above, the name under it, a lever pointing up (on) or down, "?" unknown.
function toggle(ctx, b, above, name, on, red) {
  const cx = b.x + b.w / 2, body = { y: b.y + 20, h: 62 };
  if (above) {
    ctx.fillStyle = on ? LIT : DIM; ctx.font = `${on ? 800 : 600} 11px system-ui`;
    ctx.fillText(above, cx, b.y + 9);
  }
  ctx.fillStyle = TEXT; ctx.font = '600 11px system-ui';
  name.forEach((line, i) => ctx.fillText(line, cx, body.y + body.h + 14 + i * 13));
  ctx.fillStyle = '#0f1216'; roundRect(ctx, cx - 14, body.y, 28, body.h, 6); ctx.fill();
  const cy = body.y + body.h / 2;
  disc(ctx, cx, cy, 8, '#3a4048');
  if (on === null) { ctx.fillStyle = TEXT; ctx.font = '700 15px system-ui'; ctx.fillText('?', cx, cy); return; }
  const tipY = on ? body.y + 8 : body.y + body.h - 8;
  ctx.strokeStyle = red ? '#d9433b' : '#d0d7de'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, tipY); ctx.stroke();
}

// A triangle outline whose three tips are cut off straight (`cut` pixels along each side from every corner).
function chamferedTriangle(ctx, a, b, c, cut) {
  const toward = (p, q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) * cut / d, p[1] + (q[1] - p[1]) * cut / d]; };
  const pts = [toward(a, b), toward(b, a), toward(b, c), toward(c, b), toward(c, a), toward(a, c)];
  ctx.beginPath(); ctx.moveTo(...pts[0]); for (const p of pts.slice(1)) ctx.lineTo(...p); ctx.closePath();
}

function disc(ctx, x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
