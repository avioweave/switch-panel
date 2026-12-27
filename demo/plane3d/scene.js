// scene.js - the demo's 3D quarter view: the retractable plane (plane.js) on jacks in a hangar, seen from the front
// left and a little above, driven by the pretend airplane (airplane.js), plus plain-words labels over the canvas.
// Returns null when the browser has no WebGL (main.js then shows the word list only).
import * as THREE from 'three';
import { buildRetractablePlane, LIVERY_PALETTES } from './plane.js';
import { outsideLights, hasPower, charging, cowlOpen } from '../airplane.js';

export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

// Labels: which anchor, the words, whether it is "on", and where the words sit relative to the part (screen px)
const LABELS = [
  ['propeller', (a) => (a.running ? `propeller ${Math.round(a.rpm)} rpm` : a.rpm > 5 ? 'propeller cranking' : 'propeller still'), (a) => a.rpm > 5, [-70, -46]],
  ['cowl', (a) => `cowl flaps ${cowlOpen(a) ? 'open' : 'closed'}`, (a) => cowlOpen(a), [-120, 34]],
  ['noseGear', (a) => `nose wheel ${wordOf(a.gear.nose)}`, (a) => a.gear.nose > 0, [-40, 46]],
  ['mainGear', (a) => `main wheels ${wordOf(Math.min(a.gear.left, a.gear.right))}`, (a) => a.gear.left > 0, [-10, 52]],
  ['pitot', (a) => `pitot heat ${hasPower(a) && a.switches.PITOT ? 'ON' : 'off'}`, (a) => hasPower(a) && a.switches.PITOT, [-90, 40]],
  ['landing', (a) => `landing light ${outsideLights(a).landing ? 'ON' : 'off'}`, (a) => outsideLights(a).landing, [-120, -22]],
  ['taxi', (a) => `taxi light ${outsideLights(a).taxi ? 'ON' : 'off'}`, (a) => outsideLights(a).taxi, [-150, 10]],
  ['navLeft', (a) => `nav ${hasPower(a) && a.switches.NAV ? 'ON' : 'off'} · strobe ${hasPower(a) && a.switches.STROBE ? 'flashing' : 'off'}`, (a) => hasPower(a) && (a.switches.NAV || a.switches.STROBE), [-30, -40]],
  ['beacon', (a) => `beacon ${hasPower(a) && a.switches.BEACON ? 'flashing' : 'off'}`, (a) => hasPower(a) && a.switches.BEACON, [10, -26]],
  ['deIce', (a) => `de-ice ${hasPower(a) && a.switches.DE_ICE ? 'ON' : 'off'}`, (a) => hasPower(a) && a.switches.DE_ICE, [-40, -40]],
];
const wordOf = (v) => (v >= 1 ? 'down' : v <= 0 ? 'up' : 'moving');

export function createView3d(figure, { livery = {} } = {}) {
  if (!webglAvailable()) return null;
  const canvas = figure.querySelector('canvas');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); } catch { return null; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1.4, 0.5, 200);
  const hemi = new THREE.HemisphereLight(0xdde8f5, 0x3a3f46, 1.2);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-6, 10, -4);
  scene.add(hemi, sun);

  const plane = buildRetractablePlane(livery);
  scene.add(plane.group);
  // de-ice anchor: middle of the left wing's leading edge
  plane.anchors.deIce = plane.anchors.landing.clone(); plane.anchors.deIce.position.x -= 1.2; plane.anchors.deIce.position.z += 0.08; plane.group.add(plane.anchors.deIce);

  // hangar floor: a big disc with faint rings, so the light cones have something to land on
  const floorC = document.createElement('canvas'); floorC.width = floorC.height = 512;
  const fg = floorC.getContext('2d');
  const floorTex = new THREE.CanvasTexture(floorC); floorTex.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = plane.groundY - 0.1; scene.add(floor);
  // light on the floor: landing = narrow, bright, far ahead; taxi = wide, dim, close (it rides on the nose gear leg)
  const spot = (name, color, angle, reach, distance) => {
    const s = new THREE.SpotLight(color, 0, distance, angle, 0.6, 1.2);
    s.userData = { name, reach };
    scene.add(s, s.target);
    return s;
  };
  const landingSpot = spot('landing', 0xfff4d8, 0.2, 9, 22), taxiSpot = spot('taxi', 0xffe8c0, 0.7, 2.2, 8);
  const aim = (s) => {
    plane.lamps[s.userData.name].lens.getWorldPosition(s.position);
    s.target.position.set(s.position.x, plane.groundY, s.position.z - s.userData.reach);
  };

  let mode = 'dim';
  function setMode(m) {
    mode = m === 'day' ? 'day' : 'dim';
    const day = mode === 'day';
    scene.background = new THREE.Color(day ? 0xc9dbea : 0x0d1117);
    hemi.intensity = day ? 1.6 : 0.8; sun.intensity = day ? 2.2 : 0.6;
    fg.fillStyle = day ? '#a9adb1' : '#1a1f26'; fg.fillRect(0, 0, 512, 512);
    fg.strokeStyle = day ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.06)'; fg.lineWidth = 2;
    for (let r = 20; r < 256; r += 28) { fg.beginPath(); fg.arc(256, 256, r, 0, Math.PI * 2); fg.stroke(); }
    floorTex.needsUpdate = true;
    figure.classList.toggle('day', day);
    api.state.mode = mode;
  }

  // ---- labels over the canvas
  const overlay = figure.querySelector('.labels');
  const svg = overlay.querySelector('svg');
  const items = LABELS.map(([key, words, on, [dx, dy]]) => {
    const el = document.createElement('span'); el.className = 'tag'; el.dataset.key = key; overlay.append(el);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); svg.append(line);
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); dot.setAttribute('r', '2.5'); svg.append(dot);
    return { key, words, on, dx, dy, el, line, dot };
  });
  const chips = figure.querySelector('.chips');

  // ---- size and camera: frame the whole airplane whatever the canvas shape
  const target = new THREE.Vector3(-0.45, 1.1, -0.3);
  const dir = new THREE.Vector3(-0.66, 0.24, -0.72).normalize();   // from the front left, a little above
  function resize() {
    const w = canvas.clientWidth || 600, h = canvas.clientHeight || 340;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // distance so a ~10.6 m wide, ~5 m tall airplane fits both ways
    const vfov = camera.fov * Math.PI / 180, hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const d = Math.max(3.4 / Math.tan(vfov / 2), 5.4 / Math.tan(hfov / 2)) * 0.9;
    camera.position.copy(target).addScaledVector(dir, d);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);

  // ---- per frame
  let airplane = null, last = performance.now(), raf = 0;
  const tmp = new THREE.Vector3();
  function apply(a, dt) {
    const L = outsideLights(a), p = hasPower(a);
    plane.update({ gear: a.gear, rpm: a.rpm, lights: L, pitotHeat: p && a.switches.PITOT, deIce: p && a.switches.DE_ICE, cowlOpen: cowlOpen(a) ? 1 : 0 }, dt);
    aim(landingSpot); aim(taxiSpot);
    landingSpot.intensity = L.landing ? (mode === 'day' ? 60 : 45) : 0;
    taxiSpot.intensity = plane.view.lights.taxiShining ? (mode === 'day' ? 14 : 9) : 0;
  }
  function labels(a) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    // place each label near its part, then nudge it down (or up) until it overlaps no label placed before it
    const placed = [];
    const hits = (r) => placed.some((p) => r.x < p.x + p.w + 3 && r.x + r.w + 3 > p.x && r.y < p.y + p.h + 1 && r.y + r.h + 1 > p.y);
    const order = items.map((it) => {
      plane.anchors[it.key].getWorldPosition(tmp).project(camera);
      return { it, x: (tmp.x + 1) / 2 * w, y: (1 - tmp.y) / 2 * h, off: Math.abs(tmp.x) > 1.02 || Math.abs(tmp.y) > 1.02 || tmp.z > 1 };
    }).sort((p, q) => (p.y + p.it.dy) - (q.y + q.it.dy));
    for (const { it, x, y, off } of order) {
      it.el.hidden = off; it.line.style.display = it.dot.style.display = off ? 'none' : '';
      if (off) continue;
      const text = it.words(a), on = !!it.on(a);
      if (it.el.textContent !== text) { it.el.textContent = text; it.width = 0; }
      it.el.classList.toggle('on', on);
      const lw = it.width ||= it.el.offsetWidth || text.length * 6.5, lh = 16;
      const r = { x: Math.max(2, Math.min(w - lw - 2, x + it.dx)), y: Math.max(2, Math.min(h - lh - 2, y + it.dy - lh / 2)), w: lw, h: lh };
      for (let k = 1; k < 30 && hits(r); k++) r.y = Math.max(2, Math.min(h - lh - 2, y + it.dy - lh / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (lh + 2)));
      placed.push(r);
      const lx = r.x, ly = r.y + lh / 2 + 4;
      it.el.style.transform = `translate(${lx}px, ${r.y}px)`;
      it.line.setAttribute('x1', x); it.line.setAttribute('y1', y); it.line.setAttribute('x2', lx + 6); it.line.setAttribute('y2', ly - 4);
      it.dot.setAttribute('cx', x); it.dot.setAttribute('cy', y);
      it.line.classList.toggle('on', on); it.dot.classList.toggle('on', on);
    }
    const p = hasPower(a);
    const chipText = [
      [`battery ${p ? `on ${Math.round(a.battery)}%` : 'off'}`, p],
      [charging(a) ? 'alternator charging' : a.switches.ALT ? 'alternator on, not charging' : 'alternator off', charging(a)],
      [`fuel pump ${p && a.switches.FUEL ? 'running' : 'off'}`, p && a.switches.FUEL],
    ];
    chipText.forEach(([t, on], i) => {
      const c = chips.children[i] || chips.appendChild(document.createElement('span'));
      if (c.textContent !== t) c.textContent = t;
      c.classList.toggle('on', !!on);
    });
  }
  function render() {
    const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    camera.updateMatrixWorld();
    if (airplane) { apply(airplane, dt); labels(airplane); }
    renderer.render(scene, camera);
    Object.assign(api.state, { gear: { ...plane.view.gear }, doors: { ...plane.view.doors }, propRpm: plane.view.rpm, propAngle: plane.view.propAngle, propDisc: plane.view.propDisc, lights: { ...plane.view.lights }, pitotHeat: plane.view.pitotHeat, deIce: plane.view.deIce, cowl: plane.view.cowl, livery: plane.view.livery, frames: api.state.frames + 1 });
  }
  function loop() { render(); raf = requestAnimationFrame(loop); }

  const api = {
    plane, scene, camera, renderer, canvas,
    state: { frames: 0, mode },
    sync(a) { airplane = a; },
    /** Draw one frame now (tests); dt = seconds to advance the propeller etc. */
    render(dt) { if (dt != null) last = performance.now() - dt * 1000; render(); return api.state; },
    setLivery(l) { plane.setLivery(l); },
    setMode,
    resetCamera: () => resize(),
    start() { if (!raf) loop(); },
    stop() { cancelAnimationFrame(raf); raf = 0; },
    palettes: LIVERY_PALETTES,
  };
  resize();
  setMode('dim');
  return api;
}
