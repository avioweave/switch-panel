// The 3D airplane's paint contract (the AvioWeave Hangar package, vendored in demo/vendor/avioweave-hangar/): pure logic, no browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIVERY_PATTERNS, LIVERY_PALETTES, LIVERY_PRESETS, DEFAULT_LIVERY, normLivery, marksColor, luminance, partColors, patternBands, paintAt, drawPaint, PAINT_W, PAINT_H } from '../demo/vendor/avioweave-hangar/src/models/needle/livery.js';

test('livery contract: six patterns (avioweave first); the original six palettes kept, in order, among sixteen (0.6.2 adds two Charcoal & Gold sets); default AvioWeave, NAVIO', () => {
  assert.deepEqual(LIVERY_PATTERNS, ['avioweave', 'stripes', 'swoosh', 'two-tone', 'ribbon', 'chevron']);
  const original = [
    ['red and navy', 0xf2f2ee, 0x9c0d12, 0x1d2a58], ['blue and gold', 0xf4f4ef, 0x1d3c78, 0xc9a227],
    ['teal and ochre', 0xf5f7f4, 0x176b72, 0xd0a446], ['brown and harvest gold', 0xf3ead2, 0x6e3a1c, 0xd9a22b],
    ['green and copper', 0xeeeae0, 0x2f5c3c, 0xb06a30], ['charcoal and orange', 0xf0f0ee, 0x363b42, 0xe0702a],
  ];
  assert.equal(LIVERY_PALETTES.length, 16);
  assert.deepEqual(LIVERY_PALETTES.filter((_, i) => i % 2 === 0).slice(1, 7).map((p) => [p.name, p.base, p.primary, p.accent]), original);
  assert.equal(LIVERY_PALETTES[0].name, 'AvioWeave');
  assert.deepEqual(normLivery({}), { fairing: 'auto', spinner: 'auto', finish: { base: 'gloss', primary: 'gloss', accent: 'gloss' }, backing: 'default', textColor: 'auto', registration: 'NAVIO', pattern: 'avioweave', wingPattern: 'avioweave', colors: { base: 0xf5f7fa, primary: 0x14295e, accent: 0x35b6ec } });
  assert.equal(normLivery({ pattern: 'toString' }).pattern, 'avioweave');      // unknown names fall back
  assert.equal(normLivery({ wingPattern: 'nope' }).wingPattern, 'avioweave');
  assert.deepEqual(LIVERY_PRESETS.map((p) => [p.name, p.pattern, p.wingPattern, p.colors.name]), [['AvioWeave', 'avioweave', 'avioweave', 'AvioWeave'], ['classic red and navy', 'stripes', 'classic', 'red and navy'], ['Charcoal & Gold', 'stripes', 'tip-bands', 'Charcoal & Gold']]);   // (Charcoal & Gold has metallic silver and gold since 0.6.3)
  // made up on purpose: a real US mark has a digit 1-9 right after the N, so the default can never be a real airplane
  assert.match(DEFAULT_LIVERY.registration, /^N/);
  assert.doesNotMatch(DEFAULT_LIVERY.registration, /^N[1-9]/);
  assert.equal(PAINT_W, 1024); assert.equal(PAINT_H, 256);
});

test('color sets: stepping through them alternates light and colored bases, with at least five different bases', () => {
  LIVERY_PALETTES.forEach((p, i) => {
    if (i % 2 === 0) assert.ok(luminance(p.base) > 0.85, `${p.name} should be a light base`);
    else assert.ok(luminance(p.base) < 0.8, `${p.name} should be a colored base`);
  });
  const hues = new Set(LIVERY_PALETTES.filter((_, i) => i % 2).map((p) => p.base));
  assert.ok(hues.size >= 5);
  // no two neighbors (including the wrap from last to first) are both light
  for (let i = 0; i < LIVERY_PALETTES.length; i++) {
    const a = LIVERY_PALETTES[i], b = LIVERY_PALETTES[(i + 1) % LIVERY_PALETTES.length];
    assert.ok(!(luminance(a.base) > 0.85 && luminance(b.base) > 0.85), `${a.name} -> ${b.name}`);
  }
});

test('registration marks contrast with the base of every palette (dark marks on light bases, light on dark)', () => {
  for (const p of LIVERY_PALETTES) {
    const m = marksColor(p);
    assert.ok(Math.abs(luminance(p.base) - luminance(m)) > 0.45, `${p.name}: ${m.toString(16)}`);
    assert.ok([p.primary, p.accent, 0x1d2a58, 0xf2f2ee].includes(m));
  }
  assert.equal(marksColor({ base: 0xf0f0f0, primary: 0xe0e0e0, accent: 0xd0d0d0 }), 0x1d2a58);   // nothing contrasts: navy
  assert.equal(marksColor({ base: 0x202020, primary: 0x303030, accent: 0x404040 }), 0xf2f2ee);   // dark base: off-white
});

test('part colors: tips, elevator, rudder primary; swoosh fin; swoosh/two-tone spinner; avioweave white spinner and tips', () => {
  const c = LIVERY_PALETTES[1];
  for (const pattern of LIVERY_PATTERNS) {
    const pc = partColors({ pattern, colors: c });
    assert.equal(pc.wingtips, c.primary); assert.equal(pc.elevator, c.primary); assert.equal(pc.rudder, c.primary);
    assert.equal(pc.fin, pattern === 'swoosh' ? c.primary : c.base, pattern);
    assert.equal(pc.spinner, pattern === 'swoosh' || pattern === 'two-tone' ? c.primary : pattern === 'avioweave' ? c.base : null, pattern);
    assert.equal(pc.propTip, pattern === 'avioweave' ? 0xf4f4f0 : 0xffd640, pattern);
  }
});

test('every pattern paints primary and accent somewhere and leaves base showing', () => {
  for (const pattern of LIVERY_PATTERNS) {
    const seen = new Set();
    for (let u = 0.01; u < 1; u += 0.02) for (let v = 0.01; v < 1; v += 0.02) seen.add(paintAt(pattern, u, v));
    assert.deepEqual([...seen].sort(), ['accent', 'base', 'primary'], pattern);
    assert.ok(patternBands(pattern).every((b) => b.outline.every(([u, v]) => Number.isFinite(u) && Number.isFinite(v))));
  }
  assert.equal(paintAt('two-tone', 0.5, 0.2), 'primary');                 // lower body
  assert.equal(paintAt('two-tone', 0.5, 0.8), 'base');
});

test('drawPaint draws the bands in canvas space (x = u * 1024, y = (1 - v) * 256)', () => {
  const calls = [];
  const g = new Proxy({}, { get: (_, k) => (k in g2 ? g2[k] : (...a) => calls.push([k, ...a])), set: (_, k, v) => { calls.push(['set ' + k, v]); return true; } });
  const g2 = {};
  drawPaint(g, { pattern: 'stripes' });
  assert.deepEqual(calls[0], ['set fillStyle', '#f5f7fa']);
  assert.deepEqual(calls[1], ['fillRect', 0, 0, 1024, 256]);
  const moves = calls.filter(([k]) => k === 'moveTo' || k === 'lineTo');
  assert.ok(moves.every(([, x, y]) => x >= 0 && x <= 1024 && y >= 0 && y <= 256));
  assert.ok(calls.some(([k, v]) => k === 'set fillStyle' && v === '#14295e'));
});

