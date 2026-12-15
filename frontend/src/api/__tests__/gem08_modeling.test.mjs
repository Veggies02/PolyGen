import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

function snapScalar(value, increment) {
  if (!Number.isFinite(value) || !Number.isFinite(increment) || increment <= 0) return value;
  return Math.round(value / increment) * increment;
}

function snapVec3Grid(vec, increment) {
  return [
    Number(snapScalar(vec[0], increment).toFixed(5)),
    Number(snapScalar(vec[1], increment).toFixed(5)),
    Number(snapScalar(vec[2], increment).toFixed(5)),
  ];
}

function findNearestPointSnap(point, candidates, threshold) {
  let best = null;
  let bestD2 = threshold * threshold;
  for (const c of candidates) {
    const d2 = (c[0] - point[0]) ** 2 + (c[1] - point[1]) ** 2 + (c[2] - point[2]) ** 2;
    if (d2 <= bestD2) { bestD2 = d2; best = c; }
  }
  return best;
}

function convertMetersToUnit(meters, unit) {
  if (unit === 'mm') return meters * 1000;
  if (unit === 'cm') return meters * 100;
  if (unit === 'in') return meters / 0.0254;
  return meters;
}

function computeAngleDegrees(pA, pV, pC) {
  const v1 = [pA[0] - pV[0], pA[1] - pV[1], pA[2] - pV[2]];
  const v2 = [pC[0] - pV[0], pC[1] - pV[1], pC[2] - pV[2]];
  const m1 = Math.hypot(...v1);
  const m2 = Math.hypot(...v2);
  if (m1 < 1e-8 || m2 < 1e-8) return null;
  const dot = (v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]) / (m1 * m2);
  return Number(((Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI).toFixed(2));
}

function toggleEdgeSelection(list, edge, multi) {
  const norm = edge[0] <= edge[1] ? [edge[0], edge[1]] : [edge[1], edge[0]];
  const exists = list.some(([a, b]) => a === norm[0] && b === norm[1]);
  if (!multi) return list.length === 1 && exists ? [] : [norm];
  return exists ? list.filter(([a, b]) => !(a === norm[0] && b === norm[1])) : [...list, norm];
}

describe('GEM-08 Frontend Modeling Helpers', () => {
  it('snaps coordinates to grid increments and nearest vertices', () => {
    assert.deepEqual(snapVec3Grid([0.13, -0.27, 0.49], 0.05), [0.15, -0.25, 0.5]);
    const vSnap = findNearestPointSnap([0.98, 0.02, 0.0], [[1.0, 0.0, 0.0], [2.0, 0.0, 0.0]], 0.05);
    assert.deepEqual(vSnap, [1.0, 0.0, 0.0]);
    const miss = findNearestPointSnap([0.5, 0.0, 0.0], [[1.0, 0.0, 0.0]], 0.05);
    assert.equal(miss, null);
  });

  it('computes precision measurements, angles, and unit conversions', () => {
    assert.equal(convertMetersToUnit(1.0, 'mm'), 1000);
    assert.equal(convertMetersToUnit(1.0, 'cm'), 100);
    assert.ok(Math.abs(convertMetersToUnit(0.0254, 'in') - 1.0) < 1e-6);
    assert.equal(computeAngleDegrees([1, 0, 0], [0, 0, 0], [0, 1, 0]), 90);
  });

  it('normalizes and multi-toggles edge selections', () => {
    let edges = toggleEdgeSelection([], [5, 2], false);
    assert.deepEqual(edges, [[2, 5]]);
    edges = toggleEdgeSelection(edges, [7, 3], true);
    assert.deepEqual(edges, [[2, 5], [3, 7]]);
    edges = toggleEdgeSelection(edges, [2, 5], true);
    assert.deepEqual(edges, [[3, 7]]);
  });
});
