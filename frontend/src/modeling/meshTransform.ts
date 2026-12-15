import type { SnapConfig } from './modelingTypes';

export function snapScalar(value: number, increment: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(increment) || increment <= 0) {
    return value;
  }
  return Math.round(value / increment) * increment;
}

export function snapVec3Grid(
  vec: [number, number, number],
  increment: number
): [number, number, number] {
  return [
    Number(snapScalar(vec[0], increment).toFixed(5)),
    Number(snapScalar(vec[1], increment).toFixed(5)),
    Number(snapScalar(vec[2], increment).toFixed(5)),
  ];
}

export function findNearestPointSnap(
  point: [number, number, number],
  candidates: Array<[number, number, number]>,
  threshold: number
): [number, number, number] | null {
  let best: [number, number, number] | null = null;
  let bestDistSq = threshold * threshold;
  for (const c of candidates) {
    const dx = c[0] - point[0];
    const dy = c[1] - point[1];
    const dz = c[2] - point[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 <= bestDistSq) {
      bestDistSq = d2;
      best = c;
    }
  }
  return best;
}

export function applyPrecisionSnap(
  point: [number, number, number],
  snap: SnapConfig,
  vertexCandidates: Array<[number, number, number]> = [],
  edgeMidpointCandidates: Array<[number, number, number]> = []
): [number, number, number] {
  if (!snap.enabled) return point;
  if (snap.vertexSnap && vertexCandidates.length > 0) {
    const vHit = findNearestPointSnap(point, vertexCandidates, snap.threshold);
    if (vHit) return vHit;
  }
  if (snap.edgeSnap && edgeMidpointCandidates.length > 0) {
    const eHit = findNearestPointSnap(point, edgeMidpointCandidates, snap.threshold);
    if (eHit) return eHit;
  }
  if (snap.gridSnap) {
    return snapVec3Grid(point, snap.increment);
  }
  return point;
}
