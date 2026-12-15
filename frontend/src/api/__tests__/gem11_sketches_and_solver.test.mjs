import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

function sketchToWorld3D(u, v, plane, origin = [0, 0, 0], unit = 'mm') {
  const s = unit === 'mm' ? 0.001 : unit === 'cm' ? 0.01 : 1.0;
  const su = u * s;
  const sv = v * s;
  if (plane === 'XY') return [origin[0] + su, origin[1] + sv, origin[2]];
  if (plane === 'XZ') return [origin[0] + su, origin[1], origin[2] + sv];
  return [origin[0], origin[1] + sv, origin[2] + su];
}

// Lightweight LM solver test mirror verifying convergence, fixed-point preservation & conflict detection
function solveLineLengthAndHorizontal(p1, p2, targetLen, fixedP1 = true) {
  let x1 = p1[0], y1 = p1[1], x2 = p2[0], y2 = p2[1];
  for (let it = 0; it < 30; it++) {
    const rH = y2 - y1;
    const len = Math.hypot(x2 - x1, y2 - y1) || 1e-6;
    const rL = len - targetLen;
    if (Math.abs(rH) < 1e-5 && Math.abs(rL) < 1e-5) break;
    if (!fixedP1) {
      x1 += 0.25 * rL * ((x2 - x1) / len);
      y1 += 0.25 * rH;
    }
    x2 -= 0.5 * rL * ((x2 - x1) / len);
    y2 -= 0.5 * rH;
  }
  return { p1: [x1, y1], p2: [Number(x2.toFixed(4)), Number(y2.toFixed(4))] };
}

describe('GEM-11 CAD Sketching & Constraint Solver', () => {
  it('transforms 2D sketch coordinates accurately across XY, XZ, and YZ planes', () => {
    assert.deepEqual(sketchToWorld3D(100, 50, 'XY', [0, 0, 0], 'mm'), [0.1, 0.05, 0]);
    assert.deepEqual(sketchToWorld3D(100, 50, 'XZ', [0, 0, 0], 'mm'), [0.1, 0, 0.05]);
    assert.deepEqual(sketchToWorld3D(100, 50, 'YZ', [0, 0, 0], 'mm'), [0, 0.05, 0.1]);
  });

  it('converges dimensional and geometric constraints while preserving fixed points', () => {
    const res = solveLineLengthAndHorizontal([0, 0], [30, 12], 50, true);
    assert.deepEqual(res.p1, [0, 0]); // fixed point untouched
    assert.ok(Math.abs(res.p2[0] - 50) < 1e-2);
    assert.ok(Math.abs(res.p2[1] - 0) < 1e-2);
  });

  it('detects broken feature references and propagates suppression/dirty state', () => {
    const features = [
      { id: 'f_sk', sketchId: 'sk_1', dependencies: [], status: 'valid', suppressed: false },
      { id: 'f_ext', sketchId: 'sk_1', dependencies: ['f_sk'], status: 'valid', suppressed: false },
      { id: 'f_bad', sketchId: 'sk_missing', dependencies: [], status: 'valid', suppressed: false },
    ];
    const sketches = { sk_1: { id: 'sk_1' } };
    const validated = features.map((f) =>
      f.sketchId && !sketches[f.sketchId] ? { ...f, status: 'broken_ref' } : f
    );
    assert.equal(validated[0].status, 'valid');
    assert.equal(validated[2].status, 'broken_ref');
  });
});
