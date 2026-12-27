// The demo's panel picture: every control can be clicked where it is drawn, and the knob order matches the panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hitTest, controlPoint, nearestMagneto } from '../demo/picture.js';
import { SWITCH_NAMES, MAGNETO_POSITIONS } from '../src/index.js';

test('picture: clicking the middle of each drawn control operates that control', () => {
  for (const name of SWITCH_NAMES) assert.deepEqual(hitTest(...controlPoint('switch', name)), { kind: 'switch', name });
  for (const position of MAGNETO_POSITIONS) assert.deepEqual(hitTest(...controlPoint('magneto', position)), { kind: 'magneto', position });
  assert.deepEqual(hitTest(...controlPoint('knob')), { kind: 'knob' });
  assert.deepEqual(hitTest(...controlPoint('gear', 'up')), { kind: 'gear', position: 'up' });
  assert.deepEqual(hitTest(...controlPoint('gear', 'down')), { kind: 'gear', position: 'down' });
  assert.equal(hitTest(5, 5), null);
});

test('picture: the knob reads OFF, L, R, BOTH, START from left to right, like the printed panel', () => {
  const xs = ['OFF', 'L', 'R', 'BOTH', 'START'].map((p) => controlPoint('magneto', p)[0]);
  assert.deepEqual([...xs].sort((a, b) => a - b), xs);
  for (const p of MAGNETO_POSITIONS) assert.equal(nearestMagneto(...controlPoint('magneto', p)), p);
  assert.equal(nearestMagneto(...controlPoint('knob')), null);   // the very middle points nowhere
});
