// dash.js - a small dashboard drawn in SVG over the bottom of the 3D view: battery volts, the alternator's ammeter and
// charging lamp, and fuel pressure with the fuel pump lamp. Everything on it is electric, so it goes dark (needles at
// rest, lamps off) without MASTER BAT. dashState() is pure (reads the pretend airplane only); createDash() draws.
import { hasPower, charging, load, fuelPressure } from './airplane.js';

const clampTo = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** What the three gauges show: { power, bat: { volts, on }, alt: { amps, lamp }, fuel: { press, pump } }.
 *  lamp: 'charging' (green), 'no-charge' (amber: ALT on, engine stopped) or 'off'. */
export function dashState(a) {
  const p = hasPower(a), chg = p && charging(a);
  const volts = !p ? 0 : chg ? 28 : Math.round((22.6 + 1.6 * a.battery / 100 - Math.min(1.5, load(a) * 0.01)) * 10) / 10;
  const amps = !p ? 0 : chg ? Math.round(4 + (100 - a.battery) * 0.2) : -load(a);
  return {
    power: p,
    bat: { volts, on: p },
    alt: { amps: clampTo(amps, -60, 60), lamp: chg ? 'charging' : p && a.switches.ALT ? 'no-charge' : 'off' },
    fuel: { press: p && fuelPressure(a) ? (a.running ? 6 : 5) : 0, pump: p && !!a.switches.FUEL },
  };
}

/** Plain words for the dashboard (its accessible name and tooltip). */
export function dashWords(d) {
  if (!d.power) return 'Dashboard dark: no electricity (MASTER BAT off).';
  const lamp = { charging: 'charging', 'no-charge': 'on but not charging (engine stopped)', off: 'off' }[d.alt.lamp];
  return `Battery ${d.bat.volts} volts. Alternator ${lamp}, ammeter ${d.alt.amps > 0 ? '+' : ''}${d.alt.amps} A. ` +
    `Fuel pump ${d.fuel.pump ? 'on' : 'off'}, fuel pressure ${d.fuel.press ? 'yes' : 'none'}.`;
}

const NS = 'http://www.w3.org/2000/svg';
// one round gauge: arc from -120 to +120 degrees, value v mapped from [lo, hi]; returns its needle
function gauge(svg, cx, title, ticks) {
  const g = el(svg, 'g', { class: 'gauge', transform: `translate(${cx} 32)` });
  el(g, 'circle', { r: 21, class: 'face' });
  el(g, 'path', { d: arc(17, -120, 120), class: 'scale' });
  for (const [deg, cls] of ticks) {
    const r = (deg - 90) * Math.PI / 180;
    el(g, 'line', { x1: 14 * Math.cos(r), y1: 14 * Math.sin(r), x2: 18.5 * Math.cos(r), y2: 18.5 * Math.sin(r), class: cls || 'tick' });
  }
  const needle = el(g, 'line', { x1: 0, y1: 3, x2: 0, y2: -16, class: 'needle' });
  el(g, 'circle', { r: 2.2, class: 'hub' });
  el(g, 'text', { y: 11, class: 'unit' }).textContent = title;
  return needle;
}
function lamp(svg, cx, words) {
  const g = el(svg, 'g', { class: 'lamp', transform: `translate(${cx} 62)` });
  el(g, 'rect', { x: -21, y: -6, width: 42, height: 11, rx: 2 });
  const t = el(g, 'text', { y: 2.6 }); t.textContent = words;
  return { g, t };
}
function arc(r, a0, a1) {
  const p = (a) => { const t = (a - 90) * Math.PI / 180; return `${(r * Math.cos(t)).toFixed(2)} ${(r * Math.sin(t)).toFixed(2)}`; };
  return `M ${p(a0)} A ${r} ${r} 0 1 1 ${p(a1)}`;
}
function el(parent, name, attrs = {}) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent.append(e);
  return e;
}
const angle = (v, lo, hi) => -120 + 240 * clampTo((v - lo) / (hi - lo), 0, 1);

/** Draw the dashboard into `box` (an element); returns update(airplane). */
export function createDash(box) {
  const svg = el(box, 'svg', { viewBox: '0 0 168 72', role: 'img' });
  el(svg, 'title');
  const tiles = ['BAT', 'ALT', 'FUEL PUMP'].map((name, i) => {
    const cx = 28 + i * 56;
    el(svg, 'rect', { x: cx - 26, y: 0.5, width: 52, height: 71, rx: 4, class: 'tile' });
    el(svg, 'text', { x: cx, y: 7.5, class: 'name' }).textContent = name;
    return cx;
  });
  const vNeedle = gauge(svg, tiles[0], 'VOLTS', [[angle(24, 0, 30)], [angle(28, 0, 30), 'tick green']]);
  const aNeedle = gauge(svg, tiles[1], 'AMPS', [[-120], [0, 'tick zero'], [120]]);
  const pNeedle = gauge(svg, tiles[2], 'PRESS', [[angle(4, 0, 10), 'tick green'], [angle(7, 0, 10), 'tick green']]);
  const batLamp = lamp(svg, tiles[0], 'BAT ON'), altLamp = lamp(svg, tiles[1], 'CHARGING'), pumpLamp = lamp(svg, tiles[2], 'PUMP ON');
  let last = '';
  return function update(a) {
    const d = dashState(a), words = dashWords(d), key = JSON.stringify(d);
    if (key === last) return d;
    last = key;
    box.classList.toggle('dark', !d.power);
    box.dataset.volts = d.bat.volts; box.dataset.amps = d.alt.amps; box.dataset.press = d.fuel.press;
    box.dataset.alt = d.alt.lamp; box.dataset.pump = d.fuel.pump ? 'on' : 'off'; box.dataset.bat = d.bat.on ? 'on' : 'off';
    vNeedle.setAttribute('transform', `rotate(${angle(d.bat.volts, 0, 30)})`);
    aNeedle.setAttribute('transform', `rotate(${angle(d.alt.amps, -60, 60)})`);
    pNeedle.setAttribute('transform', `rotate(${angle(d.fuel.press, 0, 10)})`);
    batLamp.g.setAttribute('class', `lamp ${d.bat.on ? 'lit green' : ''}`);
    altLamp.g.setAttribute('class', `lamp ${d.alt.lamp === 'charging' ? 'lit green' : d.alt.lamp === 'no-charge' ? 'lit amber' : ''}`);
    altLamp.t.textContent = d.alt.lamp === 'no-charge' ? 'NO CHARGE' : 'CHARGING';
    pumpLamp.g.setAttribute('class', `lamp ${d.fuel.pump ? 'lit green' : ''}`);
    svg.querySelector('title').textContent = words;
    svg.setAttribute('aria-label', words);
    return d;
  };
}
