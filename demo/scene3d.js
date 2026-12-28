// scene3d.js - the demo's 3D quarter view: the retractable plane (Needle, from the AvioWeave Hangar package, vendored in
// demo/vendor/avioweave-hangar/ by `npm run sync-hangar`) on jacks in a hangar, seen from the front
// left and a little above, driven by the pretend airplane (airplane.js); the landing, taxi and nav lights show on
// the hangar floor. No text over the picture: the dashboard
// (dash.js) and the word list under the view carry the words.
// Returns null when the browser has no WebGL (main.js then shows the word list only).
import * as THREE from 'three';
import { buildRetractablePlane, LIVERY_PALETTES, LIVERY_PRESETS } from './vendor/avioweave-hangar/src/index.js';
import { outsideLights, hasPower, cowlOpen } from './airplane.js';

export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export function createView3d(figure, { livery = {} } = {}) {
  if (!webglAvailable()) return null;
  const canvas = figure.querySelector('canvas');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); } catch { return null; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1.4, 0.5, 200);
  const hemi = new THREE.HemisphereLight(0xdde8f5, 0x565c64, 1.2);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-6, 10, -4);
  // a soft fill from low in front, so the wheels, struts and the cowling's lower side read in the dim hangar
  const fill = new THREE.DirectionalLight(0xe6eefc, 0.5); fill.position.set(-5, 1.2, -7);
  scene.add(hemi, sun, fill);

  // the most detailed level, always; demo mode keeps the teaching glows (pitot heat, blue de-ice)
  // the device demos keep the classic red and navy stripes (the hangar's default is now the AvioWeave scheme)
  const plane = buildRetractablePlane({ ...LIVERY_PRESETS[1], ...livery, level: 'high', mode: 'demo' });
  scene.add(plane.group);

  // hangar floor: a big disc, lighter under the airplane, with faint rings, so the wheels stand out and the light
  // beams have something to land on
  const floorC = document.createElement('canvas'); floorC.width = floorC.height = 512;
  const fg = floorC.getContext('2d');
  const floorTex = new THREE.CanvasTexture(floorC); floorTex.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = plane.groundY - 0.1; scene.add(floor);
  // light on the floor: landing = narrow, bright, far ahead; taxi = wide, dimmer, close in front of the nose wheel
  // (it rides on the nose gear leg). Each is a real spot light plus a soft pool drawn on the floor, so the beam's
  // footprint shows even where the floor is dark.
  const spot = (name, color, angle, reach, distance) => {
    const s = new THREE.SpotLight(color, 0, distance, angle, 0.7, 1.5);
    s.userData = { name, reach };
    scene.add(s, s.target);
    return s;
  };
  const landingSpot = spot('landing', 0xfff4d8, 0.16, 7, 24), taxiSpot = spot('taxi', 0xffe8c0, 0.95, 1.2, 7);
  const aim = (s) => {
    plane.lamps[s.userData.name].lens.getWorldPosition(s.position);
    s.target.position.set(s.position.x, plane.groundY, s.position.z - s.userData.reach);
  };
  const poolC = document.createElement('canvas'); poolC.width = poolC.height = 128;
  { const g = poolC.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  const poolTex = new THREE.CanvasTexture(poolC); poolTex.colorSpace = THREE.SRGBColorSpace;
  const pool = (name, color, w, len, ahead) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: poolTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.x = -Math.PI / 2; m.scale.set(w, len, 1); m.visible = false; m.name = name + '-pool'; m.userData = { name, ahead };
    scene.add(m);
    return m;
  };
  const taxiPool = pool('taxi', 0xffdca8, 2.6, 2.3, 1.45), landingPool = pool('landing', 0xfff2d0, 1.1, 5.2, 6.4);
  const place = (m) => {
    plane.lamps[m.userData.name].lens.getWorldPosition(m.position);
    m.position.set(m.position.x, floor.position.y + 0.005, m.position.z - m.userData.ahead);
  };
  // nav lights: their colored light on the floor, so you can tell they are on even where the wingtip lens itself is
  // small. Red under the left wingtip light, green under the right one, a faint white behind the tail light.
  // Placed each frame from the lamps' real positions in the model (navLeft, navRight at the wingtips, tail on the
  // rudder's trailing edge); offset = meters [sideways, aft] of the lamp (the right tip sits near the frame's edge
  // in this view, so its pool stays right under it); opacity = [dim hangar, day].
  const navPools = [
    ['navLeft', 0xff2a1f, 1.3, [0, 0], [0.4, 0.08]], ['navRight', 0x22ff55, 1.3, [0, 0], [0.4, 0.08]], ['tail', 0xffffff, 1.0, [0, 0.55], [0.18, 0]],
  ].map(([lamp, color, size, offset, opacity]) => {
    const m = pool(lamp, color, size, size, 0);
    m.name = lamp + '-pool'; Object.assign(m.userData, { offset, opacity });
    return m;
  });
  const placeNav = (m) => {
    plane.lamps[m.userData.name].lens.getWorldPosition(m.position);
    m.position.set(m.position.x + m.userData.offset[0], floor.position.y + 0.005, m.position.z + m.userData.offset[1]);
  };

  let mode = 'dim';
  function setMode(m) {
    mode = m === 'day' ? 'day' : 'dim';
    const day = mode === 'day';
    scene.background = new THREE.Color(day ? 0xc9dbea : 0x0d1117);
    hemi.intensity = day ? 1.6 : 0.8; sun.intensity = day ? 2.2 : 0.6; fill.intensity = day ? 0.35 : 0.7;
    const fl = fg.createRadialGradient(256, 256, 0, 256, 256, 256);
    fl.addColorStop(0, day ? '#b4b8bc' : '#4b525b'); fl.addColorStop(0.3, day ? '#adb1b5' : '#3a4048'); fl.addColorStop(1, day ? '#a2a6aa' : '#161a20');
    fg.fillStyle = fl; fg.fillRect(0, 0, 512, 512);
    fg.strokeStyle = day ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.06)'; fg.lineWidth = 2;
    for (let r = 20; r < 256; r += 28) { fg.beginPath(); fg.arc(256, 256, r, 0, Math.PI * 2); fg.stroke(); }
    floorTex.needsUpdate = true;
    figure.classList.toggle('day', day);
    api.state.mode = mode;
  }

  // ---- size and camera: frame the whole airplane whatever the canvas shape
  const target = new THREE.Vector3(-0.85, -0.25, -0.75);   // low, so the airplane sits high in the frame above the dashboard gauges
  const dir = new THREE.Vector3(-0.5, 0.30, -0.81).normalize();   // from the front left, a little above (into the cabin)
  function resize() {
    const w = canvas.clientWidth || 600, h = canvas.clientHeight || 340;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // distance so a ~10.6 m wide, ~5 m tall airplane fits both ways
    const vfov = camera.fov * Math.PI / 180, hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const d = Math.max(3.4 / Math.tan(vfov / 2), 5.4 / Math.tan(hfov / 2)) * 0.92;
    camera.position.copy(target).addScaledVector(dir, d);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);

  // ---- per frame
  let airplane = null, last = performance.now(), raf = 0;
  function apply(a, dt) {
    const L = outsideLights(a), p = hasPower(a), day = mode === 'day';
    plane.update({ gear: a.gear, rpm: a.rpm, lights: L, avionics: p && a.switches.AVIONICS, pitotHeat: p && a.switches.PITOT, deIce: p && a.switches.DE_ICE, cowlOpen: cowlOpen(a) ? 1 : 0, cabinBright: day ? 2.2 : 1 }, dt);
    aim(landingSpot); aim(taxiSpot); place(taxiPool); place(landingPool);
    const taxi = plane.view.lights.taxiShining;
    landingSpot.intensity = L.landing ? (day ? 120 : 80) : 0;
    taxiSpot.intensity = taxi ? (day ? 5 : 16) : 0;
    taxiPool.visible = taxi; taxiPool.material.opacity = day ? 0.12 : 0.42;
    landingPool.visible = !!L.landing; landingPool.material.opacity = day ? 0.22 : 0.6;
    for (const m of navPools) { placeNav(m); m.material.opacity = m.userData.opacity[day ? 1 : 0]; m.visible = !!L.nav && m.material.opacity > 0; }
  }
  function render() {
    const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    camera.updateMatrixWorld();
    if (airplane) apply(airplane, dt);
    renderer.render(scene, camera);
    Object.assign(api.state, { gear: { ...plane.view.gear }, doors: { ...plane.view.doors }, propRpm: plane.view.rpm, propAngle: plane.view.propAngle, propDisc: plane.view.propDisc, lights: { ...plane.view.lights }, cabin: { ...plane.view.cabin }, pitotHeat: plane.view.pitotHeat, deIce: plane.view.deIce, cowl: plane.view.cowl, cowlFlap: plane.view.cowlFlap, cowlDeg: plane.view.cowlDeg, livery: plane.view.livery, frames: api.state.frames + 1 });
  }
  function loop() { render(); raf = requestAnimationFrame(loop); }

  const api = {
    plane, scene, camera, renderer, canvas, pools: { taxi: taxiPool, landing: landingPool, navLeft: navPools[0], navRight: navPools[1], tail: navPools[2] }, spots: { taxi: taxiSpot, landing: landingSpot },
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
