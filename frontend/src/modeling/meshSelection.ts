import type { MeasurementUnit, SelectionMode, SubElementSelection } from './modelingTypes';

export function createEmptySubSelection(mode: SelectionMode = 'object'): SubElementSelection {
  return {
    mode,
    nodeId: null,
    faceIndices: [],
    edgePairs: [],
    vertexIndices: [],
  };
}

export function toggleIndexSelection(list: number[], idx: number, multi: boolean): number[] {
  if (!multi) {
    return list.length === 1 && list[0] === idx ? [] : [idx];
  }
  return list.includes(idx) ? list.filter((x) => x !== idx) : [...list, idx];
}

export function toggleEdgeSelection(
  list: Array<[number, number]>,
  edge: [number, number],
  multi: boolean
): Array<[number, number]> {
  const norm: [number, number] = edge[0] <= edge[1] ? [edge[0], edge[1]] : [edge[1], edge[0]];
  const exists = list.some(([a, b]) => a === norm[0] && b === norm[1]);
  if (!multi) {
    return list.length === 1 && exists ? [] : [norm];
  }
  return exists
    ? list.filter(([a, b]) => !(a === norm[0] && b === norm[1]))
    : [...list, norm];
}

export function convertMetersToUnit(meters: number, unit: MeasurementUnit): number {
  switch (unit) {
    case 'mm':
      return meters * 1000.0;
    case 'cm':
      return meters * 100.0;
    case 'in':
      return meters / 0.0254;
    case 'm':
    default:
      return meters;
  }
}

export function computeAngleDegrees(
  pA: [number, number, number],
  pVertex: [number, number, number],
  pC: [number, number, number]
): number | null {
  const v1: [number, number, number] = [pA[0] - pVertex[0], pA[1] - pVertex[1], pA[2] - pVertex[2]];
  const v2: [number, number, number] = [pC[0] - pVertex[0], pC[1] - pVertex[1], pC[2] - pVertex[2]];
  const m1 = Math.hypot(v1[0], v1[1], v1[2]);
  const m2 = Math.hypot(v2[0], v2[1], v2[2]);
  if (m1 < 1e-8 || m2 < 1e-8) return null;
  const dot = (v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]) / (m1 * m2);
  const clamped = Math.max(-1, Math.min(1, dot));
  return Number(((Math.acos(clamped) * 180) / Math.PI).toFixed(2));
}

export function computeDistanceMeters(
  pA: [number, number, number],
  pB: [number, number, number]
): number {
  return Math.hypot(pB[0] - pA[0], pB[1] - pA[1], pB[2] - pA[2]);
}
