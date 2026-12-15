import type { SketchConstraint, SketchDocument } from './sketchTypes';

export function validateSketchDocument(doc: SketchDocument): string[] {
  const errors: string[] = [];
  if (!doc.id || !doc.name) errors.push('Sketch requires a valid id and name.');
  if (!['XY', 'XZ', 'YZ'].includes(doc.plane)) errors.push(`Invalid sketch plane '${doc.plane}'.`);
  if (!Number.isFinite(doc.gridSpacing) || doc.gridSpacing <= 0) {
    errors.push('Grid spacing must be positive.');
  }
  for (const ent of doc.entities) {
    if ((ent.type === 'circle' || ent.type === 'arc' || ent.type === 'polygon') && (!Number.isFinite(ent.radius) || ent.radius <= 0)) {
      errors.push(`Entity '${ent.id}' requires a positive radius.`);
    }
    if (ent.type === 'polygon' && ent.sides < 3) {
      errors.push(`Polygon '${ent.id}' requires at least 3 sides.`);
    }
  }
  for (const c of doc.constraints) {
    if (c.value !== undefined && (!Number.isFinite(c.value) || (c.type !== 'angle' && c.value <= 0))) {
      errors.push(`Dimensional constraint '${c.id}' (${c.type}) has invalid value ${c.value}.`);
    }
  }
  return errors;
}

export function validateNewConstraint(doc: SketchDocument, c: SketchConstraint): string | null {
  if (c.value !== undefined && (!Number.isFinite(c.value) || (c.type !== 'angle' && c.value <= 0))) {
    return 'Dimensional constraint value must be positive and finite.';
  }
  const entMap = new Set(doc.entities.map((e) => e.id));
  for (const eid of c.entityIds) {
    if (!entMap.has(eid)) return `Unknown entity '${eid}' in constraint.`;
  }
  for (const pid of c.pointIds) {
    if (!doc.points[pid]) return `Unknown point '${pid}' in constraint.`;
  }
  return null;
}
