import type {
  SketchConstraint,
  SketchDocument,
  SketchEntity,
  SketchPlane,
  SketchPoint,
} from './sketchTypes';
import { solveSketchConstraints } from './sketchSolver';
import { validateNewConstraint } from './sketchValidation';

let _seq = 1;
const uid = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${_seq++}`;

export function createSketchDocument(
  name = 'Sketch 1',
  plane: SketchPlane = 'XY',
  gridSpacing = 10
): SketchDocument {
  return {
    id: uid('sketch'),
    name,
    plane,
    origin3D: [0, 0, 0],
    units: 'mm',
    gridSpacing,
    snapToGrid: true,
    points: {},
    entities: [],
    constraints: [],
    visible: true,
    editable: true,
    solverStatus: 'under_constrained',
    dof: 0,
  };
}

export function addLineToSketch(
  doc: SketchDocument,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): SketchDocument {
  const p1: SketchPoint = { id: uid('pt'), x: x1, y: y1 };
  const p2: SketchPoint = { id: uid('pt'), x: x2, y: y2 };
  const ent: SketchEntity = { id: uid('line'), type: 'line', p1: p1.id, p2: p2.id };
  const next: SketchDocument = {
    ...doc,
    points: { ...doc.points, [p1.id]: p1, [p2.id]: p2 },
    entities: [...doc.entities, ent],
  };
  return solveSketchConstraints(next).sketch;
}

export function addRectangleToSketch(
  doc: SketchDocument,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): SketchDocument {
  const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
  const p1: SketchPoint = { id: uid('pt'), x: minX, y: minY };
  const p2: SketchPoint = { id: uid('pt'), x: maxX, y: minY };
  const p3: SketchPoint = { id: uid('pt'), x: maxX, y: maxY };
  const p4: SketchPoint = { id: uid('pt'), x: minX, y: maxY };
  const ent: SketchEntity = { id: uid('rect'), type: 'rectangle', p1: p1.id, p2: p2.id, p3: p3.id, p4: p4.id };
  const next: SketchDocument = {
    ...doc,
    points: { ...doc.points, [p1.id]: p1, [p2.id]: p2, [p3.id]: p3, [p4.id]: p4 },
    entities: [...doc.entities, ent],
  };
  return solveSketchConstraints(next).sketch;
}

export function addCircleToSketch(
  doc: SketchDocument,
  cx: number,
  cy: number,
  radius: number
): SketchDocument {
  const c: SketchPoint = { id: uid('pt'), x: cx, y: cy };
  const ent: SketchEntity = { id: uid('circle'), type: 'circle', center: c.id, radius: Math.max(1, radius) };
  const next: SketchDocument = {
    ...doc,
    points: { ...doc.points, [c.id]: c },
    entities: [...doc.entities, ent],
  };
  return solveSketchConstraints(next).sketch;
}

export function addArcToSketch(
  doc: SketchDocument,
  cx: number,
  cy: number,
  radius: number,
  startAngleDeg = 0,
  endAngleDeg = 180
): SketchDocument {
  const c: SketchPoint = { id: uid('pt'), x: cx, y: cy };
  const ent: SketchEntity = {
    id: uid('arc'),
    type: 'arc',
    center: c.id,
    radius: Math.max(1, radius),
    startAngleDeg,
    endAngleDeg,
  };
  const next: SketchDocument = {
    ...doc,
    points: { ...doc.points, [c.id]: c },
    entities: [...doc.entities, ent],
  };
  return solveSketchConstraints(next).sketch;
}

export function addPolygonToSketch(
  doc: SketchDocument,
  cx: number,
  cy: number,
  radius: number,
  sides = 6
): SketchDocument {
  const c: SketchPoint = { id: uid('pt'), x: cx, y: cy };
  const ent: SketchEntity = {
    id: uid('poly'),
    type: 'polygon',
    center: c.id,
    radius: Math.max(1, radius),
    sides: Math.max(3, Math.round(sides)),
    rotationDeg: 0,
  };
  const next: SketchDocument = {
    ...doc,
    points: { ...doc.points, [c.id]: c },
    entities: [...doc.entities, ent],
  };
  return solveSketchConstraints(next).sketch;
}

export function addPolylineToSketch(
  doc: SketchDocument,
  coords: Array<[number, number]>,
  closed = false
): SketchDocument {
  const pts: Record<string, SketchPoint> = { ...doc.points };
  const ptIds: string[] = [];
  for (const [x, y] of coords) {
    const p: SketchPoint = { id: uid('pt'), x, y };
    pts[p.id] = p;
    ptIds.push(p.id);
  }
  const ent: SketchEntity = { id: uid('pline'), type: 'polyline', pointIds: ptIds, closed };
  const next: SketchDocument = { ...doc, points: pts, entities: [...doc.entities, ent] };
  return solveSketchConstraints(next).sketch;
}

export function addConstraintToSketch(
  doc: SketchDocument,
  constraint: Omit<SketchConstraint, 'id'>
): { sketch: SketchDocument; error: string | null } {
  const full: SketchConstraint = { ...constraint, id: uid('con'), enabled: true };
  const err = validateNewConstraint(doc, full);
  if (err) return { sketch: doc, error: err };
  const next: SketchDocument = { ...doc, constraints: [...doc.constraints, full] };
  return { sketch: solveSketchConstraints(next).sketch, error: null };
}

export function removeConstraintFromSketch(doc: SketchDocument, constraintId: string): SketchDocument {
  const next: SketchDocument = {
    ...doc,
    constraints: doc.constraints.filter((c) => c.id !== constraintId),
  };
  return solveSketchConstraints(next).sketch;
}

export function deleteEntityFromSketch(doc: SketchDocument, entityId: string): SketchDocument {
  const nextEnts = doc.entities.filter((e) => e.id !== entityId);
  const usedPts = new Set<string>();
  for (const e of nextEnts) {
    if (e.type === 'line') usedPts.add(e.p1).add(e.p2);
    else if (e.type === 'rectangle') usedPts.add(e.p1).add(e.p2).add(e.p3).add(e.p4);
    else if (e.type === 'polyline') e.pointIds.forEach((p) => usedPts.add(p));
    else if ('center' in e) usedPts.add(e.center);
  }
  const nextPts: Record<string, SketchPoint> = {};
  for (const [pid, pt] of Object.entries(doc.points)) {
    if (usedPts.has(pid)) nextPts[pid] = pt;
  }
  const nextCons = doc.constraints.filter(
    (c) => c.entityIds.every((id) => id !== entityId) && c.pointIds.every((pid) => usedPts.has(pid))
  );
  return solveSketchConstraints({
    ...doc,
    points: nextPts,
    entities: nextEnts,
    constraints: nextCons,
  }).sketch;
}

export function moveSketchPoint(
  doc: SketchDocument,
  pointId: string,
  x: number,
  y: number
): SketchDocument {
  const cur = doc.points[pointId];
  if (!cur || cur.fixed) return doc;
  const next: SketchDocument = {
    ...doc,
    points: { ...doc.points, [pointId]: { ...cur, x, y } },
  };
  return solveSketchConstraints(next).sketch;
}
