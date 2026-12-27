// airplane-view.js - the pretend airplane seen from above: its outside lights, the propeller, the cockpit glow from
// the panel lights, and the three wheels (drawn solid when down, faint when up, half when moving).
import { outsideLights } from './airplane.js';

export const VIEW_W = 420, VIEW_H = 300;

export function drawAirplane(ctx, a) {
  const L = outsideLights(a);
  const cx = VIEW_W / 2;
  ctx.save();
  ctx.fillStyle = '#0b0f14'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // light beams first, so the airplane is drawn on top of them (landing light left wing, taxi light right wing)
  if (L.landing) beam(ctx, cx - 70, 118, 'rgba(255,250,220,0.35)', 80);
  if (L.taxi) beam(ctx, cx + 70, 118, 'rgba(255,250,220,0.25)', 80);
  // fuselage, wings, tail
  ctx.fillStyle = '#c9d1d9';
  ctx.beginPath(); ctx.ellipse(cx, 150, 22, 95, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(cx - 170, 120, 340, 34);
  ctx.fillRect(cx - 60, 228, 120, 18);
  // the wheels (drawn on top so they stay visible: green = down, red = moving, faint = up)
  wheel(ctx, cx, 78, a.gear.nose);
  wheel(ctx, cx - 40, 162, a.gear.left);
  wheel(ctx, cx + 40, 162, a.gear.right);
  // cockpit window, glowing when the panel lights are on
  ctx.fillStyle = L.panel ? '#ffb347' : '#2b3036';
  ctx.beginPath(); ctx.ellipse(cx, 100, 14, 18, 0, 0, Math.PI * 2); ctx.fill();
  // propeller: a blur disc when the engine turns, two blades when it is still
  if (a.rpm > 5) { ctx.fillStyle = 'rgba(200,210,220,0.35)'; ctx.beginPath(); ctx.ellipse(cx, 52, 48, 7, 0, 0, Math.PI * 2); ctx.fill(); }
  else { ctx.fillStyle = '#59616b'; ctx.fillRect(cx - 46, 49, 92, 6); }
  ctx.fillStyle = '#8b949e'; ctx.beginPath(); ctx.arc(cx, 54, 6, 0, Math.PI * 2); ctx.fill();
  // nav lights: red on the left wingtip, green on the right, white on the tail (seen from above, nose up)
  lamp(ctx, cx - 170, 137, L.nav ? '#ff3b2f' : null);
  lamp(ctx, cx + 170, 137, L.nav ? '#3dff6e' : null);
  lamp(ctx, cx, 246, L.nav ? '#ffffff' : null);
  if (L.strobe) { lamp(ctx, cx - 166, 128, '#ffffff', 14); lamp(ctx, cx + 166, 128, '#ffffff', 14); }
  lamp(ctx, cx, 205, L.beacon ? '#ff2020' : null, L.beacon ? 12 : 5);
  // labels
  ctx.fillStyle = '#8b949e'; ctx.font = '11px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('left wing', cx - 120, 172); ctx.fillText('right wing', cx + 120, 172);
  ctx.fillText(a.running ? `engine ${Math.round(a.rpm)} rpm` : 'engine stopped', cx, 22);
  ctx.restore();
}

function lamp(ctx, x, y, color, r = 6) {
  ctx.fillStyle = color || '#2b3036';
  if (color) { ctx.shadowColor = color; ctx.shadowBlur = 16; }
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
}

function beam(ctx, x, y, color, length) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 30, y - length); ctx.lineTo(x + 30, y - length); ctx.closePath(); ctx.fill();
}

// extension: 1 = down (solid), 0 = up (faint outline), in between = moving
function wheel(ctx, x, y, extension) {
  ctx.globalAlpha = 0.25 + 0.75 * extension;
  ctx.fillStyle = extension >= 1 ? '#3dff6e' : extension <= 0 ? '#59616b' : '#ff3b2f';
  ctx.fillRect(x - 7, y - 13, 14, 26);
  ctx.globalAlpha = 1;
}
