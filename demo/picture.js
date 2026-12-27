// picture.js - a simple 2D picture of the switch panel (not to scale; the layout roughly follows product photos)
// that mirrors what the library reports and what the gear lights were last sent: the magneto knob, the 13
// switches, the gear lever and the three gear lights.
// hitTest() turns a click on the picture into a control, so the demo can drive pretend panels with the mouse.
export const PICTURE_W = 1000, PICTURE_H = 300;

const LABELS = {
  BAT: 'MASTER BAT', ALT: 'MASTER ALT', AVIONICS: 'AVIONICS', FUEL: 'FUEL PUMP', DE_ICE: 'DE-ICE', PITOT: 'PITOT HEAT',
  COWL: 'COWL', PANEL: 'PANEL', BEACON: 'BEACON', NAV: 'NAV', STROBE: 'STROBE', TAXI: 'TAXI', LANDING: 'LANDING',
};
const TOP_ROW = ['BAT', 'ALT', 'AVIONICS', 'FUEL', 'DE_ICE', 'PITOT'];
const BOTTOM_ROW = ['COWL', 'PANEL', 'BEACON', 'NAV', 'STROBE', 'TAXI', 'LANDING'];
const SW = { x: 235, gap: 78, w: 60, h: 92, top: 38, bottom: 178 };
const KNOB = { x: 115, y: 160, r: 40, labelR: 76 };
const MAG_ANGLES = { OFF: 200, R: 235, L: 270, BOTH: 305, START: 340 };     // degrees, screen coordinates
const LIGHTS = { nose: [855, 95], left: [825, 150], right: [885, 150], r: 16 };
const LEVER = { x: 920, y: 40, w: 60, h: 225 };
const COLOR = { green: '#3dff6e', red: '#ff3b2f', yellow: '#ffd23f', off: '#2a2f35' };

const at = (deg, r) => [KNOB.x + Math.cos(deg * Math.PI / 180) * r, KNOB.y + Math.sin(deg * Math.PI / 180) * r];
const inBox = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
function switchBox(name) {
  let i = TOP_ROW.indexOf(name);
  if (i >= 0) return { x: SW.x + i * SW.gap, y: SW.top, w: SW.w, h: SW.h };
  i = BOTTOM_ROW.indexOf(name);
  return { x: SW.x + i * SW.gap, y: SW.bottom, w: SW.w, h: SW.h };
}

/**
 * Draw the panel.
 * view: { state: panel.state ({ switches, magneto, gear }), known: boolean (false = switch positions not reported
 *         yet, drawn as "?"), shown: { nose, left, right } light colors | null }
 */
export function drawPicture(ctx, view) {
  const st = view.state || { switches: {}, magneto: null, gear: null };
  const known = view.known !== false;
  const shown = view.shown || { nose: 'off', left: 'off', right: 'off' };
  ctx.save();
  ctx.fillStyle = '#16191d'; roundRect(ctx, 0, 0, PICTURE_W, PICTURE_H, 18); ctx.fill();
  ctx.strokeStyle = '#3a4048'; ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

  // magneto knob: five labels in an arc, the pointer aims at the reported position
  for (const [pos, deg] of Object.entries(MAG_ANGLES)) {
    const [x, y] = at(deg, KNOB.labelR);
    ctx.fillStyle = st.magneto === pos ? '#ffd166' : '#8b949e';
    ctx.font = `${st.magneto === pos ? 700 : 500} 14px system-ui, sans-serif`;
    ctx.fillText(pos, x, y);
  }
  ctx.fillStyle = '#8b949e'; ctx.font = '600 11px system-ui'; ctx.fillText('MAGNETOS', KNOB.x, KNOB.y + 62);
  disc(ctx, KNOB.x, KNOB.y, KNOB.r, '#2b3036');
  if (st.magneto) {
    const [px, py] = at(MAG_ANGLES[st.magneto], KNOB.r - 6);
    ctx.strokeStyle = '#f0f0f0'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(KNOB.x, KNOB.y); ctx.lineTo(px, py); ctx.stroke();
  } else { ctx.fillStyle = '#8b949e'; ctx.font = '16px system-ui'; ctx.fillText('?', KNOB.x, KNOB.y); }

  // the 13 switches; MASTER BAT and MASTER ALT are red on real airplanes, so they are red here too
  ctx.fillStyle = '#8b949e'; ctx.font = '600 11px system-ui';
  ctx.fillText('LIGHTS', SW.x + 3.5 * SW.gap + SW.w / 2, SW.bottom - 14);   // over PANEL ... LANDING
  for (const name of [...TOP_ROW, ...BOTTOM_ROW]) {
    const b = switchBox(name);
    toggle(ctx, b, LABELS[name], known ? !!st.switches[name] : null, name === 'BAT' || name === 'ALT');
  }

  // gear lights: nose on top, left and right below, like the wheels seen from above
  ctx.fillStyle = '#8b949e'; ctx.font = '600 11px system-ui'; ctx.fillText('GEAR', LIGHTS.nose[0], LIGHTS.nose[1] - 32);
  for (const w of ['nose', 'left', 'right']) {
    const [x, y] = LIGHTS[w];
    disc(ctx, x, y, LIGHTS.r + 3, '#0b0d10');
    disc(ctx, x, y, LIGHTS.r, COLOR[shown[w]] || COLOR.off);
    ctx.fillStyle = shown[w] === 'off' ? '#8b949e' : '#000'; ctx.font = '700 11px system-ui';
    ctx.fillText(w[0].toUpperCase(), x, y);
  }

  // gear lever: a wheel-shaped handle, up or down
  ctx.fillStyle = '#8b949e'; ctx.font = '600 11px system-ui';
  ctx.fillText('UP', LEVER.x + LEVER.w / 2, LEVER.y + 8);
  ctx.fillText('DOWN', LEVER.x + LEVER.w / 2, LEVER.y + LEVER.h - 6);
  const cx = LEVER.x + LEVER.w / 2;
  ctx.fillStyle = '#2b3036'; ctx.fillRect(cx - 5, LEVER.y + 24, 10, LEVER.h - 50);
  if (known && st.gear) {
    const y = st.gear === 'up' ? LEVER.y + 50 : LEVER.y + LEVER.h - 45;
    ctx.strokeStyle = '#d0d7de'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(cx, LEVER.y + LEVER.h / 2); ctx.lineTo(cx, y); ctx.stroke();
    disc(ctx, cx, y, 19, '#e6edf3'); disc(ctx, cx, y, 8, '#59616b');      // the handle looks like a little wheel
  } else { ctx.fillStyle = '#8b949e'; ctx.font = '16px system-ui'; ctx.fillText('?', cx, LEVER.y + LEVER.h / 2); }
  ctx.restore();
}

/** What a click at picture coordinates (x, y) would operate, or null. */
export function hitTest(x, y) {
  for (const [pos, deg] of Object.entries(MAG_ANGLES)) {
    const [lx, ly] = at(deg, KNOB.labelR);
    if (Math.hypot(x - lx, y - ly) < 22) return { kind: 'magneto', position: pos };
  }
  for (const name of [...TOP_ROW, ...BOTTOM_ROW]) if (inBox(switchBox(name), x, y)) return { kind: 'switch', name };
  if (inBox(LEVER, x, y)) return { kind: 'gear', position: y < LEVER.y + LEVER.h / 2 ? 'up' : 'down' };
  return null;
}

// Where each control's middle is, for tests that click the picture.
export function controlPoint(kind, name) {
  if (kind === 'magneto') return at(MAG_ANGLES[name], KNOB.labelR);
  if (kind === 'switch') { const b = switchBox(name); return [b.x + b.w / 2, b.y + b.h / 2]; }
  if (kind === 'gear') return [LEVER.x + LEVER.w / 2, name === 'up' ? LEVER.y + 50 : LEVER.y + LEVER.h - 45];
  if (kind === 'light') return LIGHTS[name];
  return null;
}

// ---------------------------------------------------------------- drawing helpers
// A toggle switch: label on top, a lever that points up (ON) or down (off), "?" while unknown.
function toggle(ctx, b, label, on, red) {
  ctx.fillStyle = '#c9d1d9'; ctx.font = '600 10px system-ui';
  ctx.fillText(label, b.x + b.w / 2, b.y + 8);
  ctx.fillStyle = '#0f1216'; roundRect(ctx, b.x + 14, b.y + 20, b.w - 28, b.h - 26, 6); ctx.fill();
  const cx = b.x + b.w / 2, cy = b.y + 20 + (b.h - 26) / 2;
  disc(ctx, cx, cy, 9, '#3a4048');
  if (on === null) { ctx.fillStyle = '#8b949e'; ctx.font = '14px system-ui'; ctx.fillText('?', cx, cy); return; }
  const tipY = on ? b.y + 30 : b.y + b.h - 14;
  ctx.strokeStyle = red ? '#d9433b' : '#d0d7de'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, tipY); ctx.stroke();
  ctx.fillStyle = on ? '#ffd166' : '#59616b'; ctx.font = '700 9px system-ui';
  ctx.fillText(on ? 'ON' : 'OFF', b.x + b.w - 8, on ? b.y + 30 : b.y + b.h - 12);
}

function disc(ctx, x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
