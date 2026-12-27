// side-view.js - the pretend airplane seen from its left side: a simple single-engine, low-wing propeller airplane
// (an original drawing for this demo), parked on jacks in a hangar so its landing gear can fold up and down.
// It follows the same pretend airplane as everything else on the page (airplane.js), so with a real panel connected
// it follows the real switches.
//
// What it shows: the wheels folding up and down while the gear moves; the outside lights (nav, beacon, strobe, taxi,
// landing); and small pictures for the battery, the alternator, the cowl flaps, the fuel pump, de-ice and pitot
// heat. sideItems() gives the same things as plain-words lines for the legend under the picture.
import { outsideLights, hasPower, charging, cowlOpen } from './airplane.js';

export const SIDE_W = 760, SIDE_H = 360;
const GROUND = 330;
const NOSE_GEAR = { x: 556, y: 206, len: 84 };     // where the nose wheel's leg is fixed, and its length
const MAIN_GEAR = { x: 398, y: 218, len: 72 };
const WING_TIP = [404, 222];                        // the near (left) wingtip light, seen from the side
const TAIL_LIGHT = [118, 176];
const BEACON = [300, 123];
const PITOT = [428, 226];
const COWL_HINGE = [520, 210];
const BATTERY = { x: 238, y: 162, w: 34, h: 18 };
const ALTERNATOR = [548, 182];
const FUEL_PUMP = [352, 196];

const C = { body: '#c9d1d9', edge: '#8b949e', dark: '#2b3036', text: '#c9d1d9', dim: '#6e7681', on: '#ffd166' };

/** Plain-words status of everything the side view shows: [name, state, what it means]. */
export function sideItems(a) {
  const p = hasPower(a), sw = a.switches, L = outsideLights(a);
  const wheel = (v) => (v >= 1 ? 'down' : v <= 0 ? 'up (folded away)' : 'moving');
  return [
    ['Battery', p ? 'on' : 'off', 'MASTER BAT. Everything electric needs it.'],
    ['Alternator', charging(a) ? 'charging the battery' : sw.ALT ? 'on, not charging (engine stopped)' : 'off', 'MASTER ALT. A generator the engine turns.'],
    ['Fuel pump', p && sw.FUEL ? 'running' : 'off', 'FUEL PUMP. Pushes fuel to the engine for starting.'],
    ['Cowl flaps', cowlOpen(a) ? 'open' : 'closed', 'COWL. Little doors under the engine cover: open lets cooling air out.'],
    ['De-ice', p && sw.DE_ICE ? 'on' : 'off', 'DE-ICE. Keeps ice off the wing edges and the propeller.'],
    ['Pitot heat', p && sw.PITOT ? 'on' : 'off', 'PITOT HEAT. Warms the airspeed tube under the wing.'],
    ['Nav lights', L.nav || (p && sw.NAV) ? 'on' : 'off', 'NAV. Red on the left wingtip (seen here), green on the right, white on the tail.'],
    ['Beacon', p && sw.BEACON ? 'flashing' : 'off', 'BEACON. Red flash on top: "engine about to start".'],
    ['Strobes', p && sw.STROBE ? 'flashing' : 'off', 'STROBE. Bright white flashes so others see you.'],
    ['Taxi light', L.taxi ? 'on' : 'off', 'TAXI. Lights the ground ahead.'],
    ['Landing light', L.landing ? 'on' : 'off', 'LANDING. Bright beam straight ahead.'],
    ['Wheels', `nose ${wheel(a.gear.nose)}, main ${wheel(Math.min(a.gear.left, a.gear.right))}`, 'Gear lever. Takes about 3 seconds; needs the battery.'],
  ];
}

export function drawSideView(ctx, a) {
  const L = outsideLights(a), p = hasPower(a), sw = a.switches, t = a.time;
  ctx.save();
  ctx.fillStyle = '#0b0f14'; ctx.fillRect(0, 0, SIDE_W, SIDE_H);
  ctx.strokeStyle = '#30363d'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, GROUND); ctx.lineTo(SIDE_W, GROUND); ctx.stroke();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  // light beams first, so the airplane is drawn on top (landing: straight ahead; taxi: wide, down to the floor)
  if (L.landing) beam(ctx, [474, 216], [[SIDE_W, 150], [SIDE_W, 250]], 'rgba(255,250,220,0.32)');
  if (L.taxi) beam(ctx, [470, 220], [[SIDE_W, 250], [640, GROUND]], 'rgba(255,240,200,0.24)');

  // the jacks that hold it up in the hangar (so the gear can fold up)
  jack(ctx, 372, 226); jack(ctx, 196, 196);

  // landing gear behind the body: legs fold up into the body/wing as the gear goes up
  gearLeg(ctx, MAIN_GEAR, a.gear.left, 'down');
  gearLeg(ctx, NOSE_GEAR, a.gear.nose, 'up');

  // tail: fin and the horizontal tail seen edge-on
  ctx.fillStyle = C.body; ctx.strokeStyle = C.edge; ctx.lineWidth = 1.5;
  poly(ctx, [[132, 168], [104, 92], [146, 92], [210, 158]]); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(150, 172, 52, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // body
  ctx.beginPath();
  ctx.moveTo(600, 186);
  ctx.quadraticCurveTo(592, 160, 540, 158);
  ctx.lineTo(470, 158); ctx.lineTo(432, 128); ctx.lineTo(330, 125); ctx.lineTo(182, 160); ctx.lineTo(124, 166);
  ctx.lineTo(122, 184); ctx.lineTo(220, 200); ctx.lineTo(520, 212);
  ctx.quadraticCurveTo(592, 210, 600, 186);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // the engine cover (cowling) seam
  ctx.strokeStyle = C.edge; ctx.beginPath(); ctx.moveTo(522, 158); ctx.lineTo(522, 211); ctx.stroke();
  // windows: glow when the panel lights are on
  ctx.fillStyle = L.panel ? '#ffb347' : '#3b4450';
  poly(ctx, [[462, 158], [428, 133], [398, 132], [398, 158]]); ctx.fill();
  ctx.fillStyle = '#3b4450';
  poly(ctx, [[388, 132], [336, 131], [336, 158], [388, 158]]); ctx.fill();
  // the low wing, seen from the side (an airfoil under the body)
  ctx.fillStyle = '#b1bac4'; ctx.strokeStyle = C.edge;
  ctx.beginPath(); ctx.moveTo(478, 216); ctx.quadraticCurveTo(470, 208, 440, 208); ctx.lineTo(330, 212);
  ctx.lineTo(330, 220); ctx.lineTo(440, 224); ctx.quadraticCurveTo(472, 224, 478, 216); ctx.fill(); ctx.stroke();

  // cowl flaps: a little door at the bottom back of the engine cover, hanging open or closed
  const open = cowlOpen(a), ang = open ? 0.6 : 0.05;
  ctx.strokeStyle = '#59616b'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(...COWL_HINGE); ctx.lineTo(COWL_HINGE[0] - 26 * Math.cos(ang), COWL_HINGE[1] + 26 * Math.sin(ang)); ctx.stroke();
  if (open && a.running) airflow(ctx, t);

  // propeller and spinner: a blur when the engine turns, a still blade when it doesn't
  if (a.rpm > 5) { ctx.fillStyle = 'rgba(200,210,220,0.3)'; ctx.beginPath(); ctx.ellipse(608, 186, 6, 62, 0, 0, Math.PI * 2); ctx.fill(); }
  else { ctx.fillStyle = '#59616b'; roundRect(ctx, 604, 128, 7, 116, 3); ctx.fill(); }
  ctx.fillStyle = '#8b949e'; ctx.beginPath(); ctx.ellipse(604, 186, 12, 14, 0, -Math.PI / 2, Math.PI / 2); ctx.fill();
  // de-ice: blue edges on the wing's front edge and the propeller
  if (p && sw.DE_ICE) {
    ctx.strokeStyle = '#58c4ff'; ctx.lineWidth = 3; ctx.shadowColor = '#58c4ff'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(470, 210); ctx.quadraticCurveTo(480, 216, 470, 222); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(614, 132); ctx.lineTo(614, 240); ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // pitot tube under the wing: glows orange with heat waves when pitot heat is on
  const pitotOn = p && sw.PITOT;
  ctx.strokeStyle = pitotOn ? '#ff8c3a' : '#8b949e'; ctx.lineWidth = 3;
  if (pitotOn) { ctx.shadowColor = '#ff8c3a'; ctx.shadowBlur = 10; }
  ctx.beginPath(); ctx.moveTo(...PITOT); ctx.lineTo(PITOT[0], PITOT[1] + 10); ctx.lineTo(PITOT[0] + 26, PITOT[1] + 10); ctx.stroke();
  ctx.shadowBlur = 0;
  if (pitotOn) waves(ctx, PITOT[0] + 14, PITOT[1] + 20, t);

  // battery (in the back of the body): a battery symbol, green with its charge bar when on
  const bat = BATTERY;
  ctx.fillStyle = '#161b22'; ctx.strokeStyle = p ? '#3dff6e' : '#59616b'; ctx.lineWidth = 2;
  roundRect(ctx, bat.x, bat.y, bat.w, bat.h, 3); ctx.fill(); ctx.stroke();
  ctx.fillStyle = p ? '#3dff6e' : '#59616b'; ctx.fillRect(bat.x + bat.w, bat.y + 5, 3, bat.h - 10);
  ctx.fillRect(bat.x + 3, bat.y + 3, (bat.w - 6) * Math.max(0, Math.min(1, a.battery / 100)), bat.h - 6);
  // alternator (on the engine): a lightning bolt when it charges, with power flowing back to the battery
  const chg = charging(a);
  disc(ctx, ...ALTERNATOR, 9, chg ? '#ffd23f' : '#59616b');
  ctx.fillStyle = '#0b0f14'; poly(ctx, [[ALTERNATOR[0] + 2, ALTERNATOR[1] - 7], [ALTERNATOR[0] - 4, ALTERNATOR[1] + 1], [ALTERNATOR[0], ALTERNATOR[1] + 1], [ALTERNATOR[0] - 2, ALTERNATOR[1] + 7], [ALTERNATOR[0] + 4, ALTERNATOR[1] - 1], [ALTERNATOR[0], ALTERNATOR[1] - 1]]); ctx.fill();
  if (chg) flow(ctx, [ALTERNATOR[0] - 10, ALTERNATOR[1]], [bat.x + bat.w + 4, bat.y + bat.h / 2], '#ffd23f', t);
  // fuel pump (near the wing, where the fuel tanks are): a spinning fan and fuel flowing to the engine
  const pump = p && sw.FUEL;
  disc(ctx, ...FUEL_PUMP, 9, pump ? '#7ee787' : '#59616b');
  ctx.strokeStyle = '#0b0f14'; ctx.lineWidth = 2;
  const spin = pump ? t * 12 : 0;
  for (let i = 0; i < 3; i++) { const q = spin + i * 2.094; ctx.beginPath(); ctx.moveTo(...FUEL_PUMP); ctx.lineTo(FUEL_PUMP[0] + 7 * Math.cos(q), FUEL_PUMP[1] + 7 * Math.sin(q)); ctx.stroke(); }
  if (pump) flow(ctx, [FUEL_PUMP[0] + 10, FUEL_PUMP[1]], [528, 196], '#7ee787', t);

  // outside lights
  lamp(ctx, ...WING_TIP, L.nav ? '#ff3b2f' : null);
  lamp(ctx, ...TAIL_LIGHT, L.nav ? '#ffffff' : null);
  lamp(ctx, ...BEACON, L.beacon ? '#ff2020' : null, L.beacon ? 9 : 5);
  if (L.strobe) { lamp(ctx, WING_TIP[0] + 12, WING_TIP[1], '#ffffff', 12); lamp(ctx, TAIL_LIGHT[0] - 2, TAIL_LIGHT[1] - 12, '#ffffff', 10); }
  lamp(ctx, 474, 216, L.landing ? '#fffbe0' : null, 4);
  lamp(ctx, 470, 221, L.taxi ? '#fff2c8' : null, 3);

  // labels in plain words, with thin lines to what they name
  const label = (text, x, y, to, lit) => {
    ctx.strokeStyle = '#3a4048'; ctx.lineWidth = 1;
    if (to) { ctx.beginPath(); ctx.moveTo(x, y + (y < to[1] ? 6 : -10)); ctx.lineTo(...to); ctx.stroke(); }
    ctx.fillStyle = lit ? C.on : C.text; ctx.font = `${lit ? 700 : 500} 13px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.fillText(text, x, y);
  };
  label(`battery ${p ? 'on' : 'off'}`, 255, 108, [bat.x + bat.w / 2, bat.y], p);
  label(chg ? 'alternator charging' : 'alternator', 560, 104, [ALTERNATOR[0], ALTERNATOR[1] - 10], chg);
  label(`fuel pump ${pump ? 'running' : 'off'}`, 300, 262, [FUEL_PUMP[0], FUEL_PUMP[1] + 10], pump);
  label(`cowl flaps ${open ? 'open' : 'closed'}`, 640, 282, [COWL_HINGE[0] - 16, COWL_HINGE[1] + 10], open);
  label(`pitot heat ${pitotOn ? 'on' : 'off'}`, 440, 318, [PITOT[0] + 20, PITOT[1] + 12], pitotOn);
  label(`de-ice ${p && sw.DE_ICE ? 'on' : 'off'}`, 680, 50, [614, 128], p && sw.DE_ICE);
  label(`beacon${L.beacon || (p && sw.BEACON) ? ' (flashing)' : ''}`, 330, 70, [BEACON[0], BEACON[1] - 6], p && sw.BEACON);
  label(`nav lights${L.nav ? ' on' : ''}`, 62, 130, [TAIL_LIGHT[0] - 4, TAIL_LIGHT[1] - 6], L.nav);
  label(`strobes${p && sw.STROBE ? ' flashing' : ''}`, 70, 250, [TAIL_LIGHT[0], TAIL_LIGHT[1] + 8], p && sw.STROBE);
  label(`landing / taxi lights`, 672, 318, null, L.landing || L.taxi);
  ctx.fillStyle = C.dim; ctx.font = '12px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(`engine ${a.running ? `running, ${Math.round(a.rpm)} rpm` : 'stopped'} · on jacks in a hangar`, 12, 22);
  ctx.restore();
}

// One gear leg: `ext` 1 = down, 0 = folded. Drawn folding straight up into the body (the main legs really fold
// sideways, which from the side looks like they get shorter).
function gearLeg(ctx, g, ext, how) {
  const e = Math.max(0, Math.min(1, ext));
  let wx, wy;
  if (how === 'forward') { const ang = (1 - e) * Math.PI / 2; wx = g.x + Math.sin(ang) * g.len * 0.6; wy = g.y + Math.cos(ang) * g.len * (0.25 + 0.75 * e); }
  else { wx = g.x; wy = g.y + g.len * (0.15 + 0.85 * e); }
  ctx.globalAlpha = 0.35 + 0.65 * e;
  ctx.strokeStyle = '#8b949e'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(wx, wy); ctx.stroke();
  disc(ctx, wx, wy, 16, '#1c2128'); disc(ctx, wx, wy, 7, '#59616b');
  ctx.globalAlpha = 1;
}

function jack(ctx, x, top) {
  ctx.strokeStyle = '#4a525c'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, GROUND - 12); ctx.moveTo(x - 16, GROUND); ctx.lineTo(x, GROUND - 12); ctx.lineTo(x + 16, GROUND); ctx.stroke();
}

function beam(ctx, from, [a, b], color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(...from); ctx.lineTo(...a); ctx.lineTo(...b); ctx.closePath(); ctx.fill();
}

function airflow(ctx, t) {
  ctx.strokeStyle = 'rgba(160,200,255,0.6)'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) {
    const o = ((t * 40 + i * 12) % 36);
    ctx.beginPath(); ctx.moveTo(498 - o, 224 + i * 5); ctx.lineTo(486 - o, 226 + i * 5); ctx.stroke();
  }
}

function waves(ctx, x, y, t) {
  ctx.strokeStyle = 'rgba(255,140,58,0.7)'; ctx.lineWidth = 1.5;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    for (let k = 0; k <= 10; k++) { const yy = y + k; const xx = x + i * 8 + Math.sin(k * 0.9 + t * 6) * 2; if (k) ctx.lineTo(xx, yy); else ctx.moveTo(xx, yy); }
    ctx.stroke();
  }
}

// a dashed line whose dashes march from `a` to `b` (power or fuel flowing)
function flow(ctx, a, b, color, t) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.lineDashOffset = -t * 30;
  ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.restore();
}

function lamp(ctx, x, y, color, r = 5) {
  ctx.fillStyle = color || '#2b3036';
  if (color) { ctx.shadowColor = color; ctx.shadowBlur = 16; }
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
}

function disc(ctx, x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function poly(ctx, pts) { ctx.beginPath(); ctx.moveTo(...pts[0]); for (const q of pts.slice(1)) ctx.lineTo(...q); ctx.closePath(); }
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
