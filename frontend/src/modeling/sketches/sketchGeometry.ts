import type {
  SketchDocument,
  SketchEntity,
  SketchPlane,
  SketchSnapTarget,
  SketchUnit,
} from './sketchTypes';

export function sketchUnitToMeters(unit: SketchUnit): number {
  switch (unit) {
    case 'mm':
      return 0.001;
    case 'cm':
      return 0.01;
    case 'in':
      return 0.0254;
    case 'm':
    default:
      return 1.0;
  }
}

export function sketchToWorld3D(
  u: number,
  v: number,
  plane: SketchPlane,
  origin3D: [number, number, number] = [0, 0, 0],
  unit: SketchUnit = 'mm'
): [number, number, number] {
  const s = sketchUnitToMeters(unit);
  const su = u * s;
  const sv = v * s;
  const [ox, oy, oz] = origin3D;
  if (plane === 'XY') return [ox + su, oy + sv, oz];
  if (plane === 'XZ') return [ox + su, oy, oz + sv];
  return [ox, oy + sv, oz + su]; // YZ
}

export function world3DToSketch(
  pt: [number, number, number],
  plane: SketchPlane,
  origin3D: [number, number, number] = [0, 0, 0],
  unit: SketchUnit = 'mm'
): [number, number] {
  const s = 1.0 / sketchUnitToMeters(unit);
  const dx = (pt[0] - origin3D[0]) * s;
  const dy = (pt[1] - origin3D[1]) * s;
  const dz = (pt[2] - origin3D[2]) * s;
  if (plane === 'XY') return [dx, dy];
  if (plane === 'XZ') return [dx, dz];
  return [dz, dy]; // YZ
}

export function lineIntersection2D(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number
): [number, number] | null {
  const denom = (ax - bx) * (cy - dy) - (ay - by) * (cx - dx);
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((ax - cx) * (cy - dy) - (ay - cy) * (cx - dx)) / denom;
  const u = -((ax - bx) * (ay - cy) - (ay - by) * (ax - cx)) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return [ax + t * (bx - ax), ay + t * (by - ay)];
  }
  return null;
}

export function collectSnapTargets(doc: SketchDocument): SketchSnapTarget[] {
  const targets: SketchSnapTarget[] = [];
  const lineSegs: Array<[number, number, number, number]> = [];

  for (const pt of Object.values(doc.points)) {
    targets.push({ kind: 'endpoint', x: pt.x, y: pt.y, refId: pt.id });
  }

  for (const ent of doc.entities) {
    if (ent.type === 'line') {
      const p1 = doc.points[ent.p1];
      const p2 = doc.points[ent.p2];
      if (p1 && p2) {
        targets.push({ kind: 'midpoint', x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5, refId: ent.id });
        lineSegs.push([p1.x, p1.y, p2.x, p2.y]);
      }
    } else if (ent.type === 'rectangle') {
      const corners = [ent.p1, ent.p2, ent.p3, ent.p4].map((id) => doc.points[id]).filter(Boolean);
      if (corners.length === 4) {
        for (let i = 0; i < 4; i++) {
          const a = corners[i];
          const b = corners[(i + 1) % 4];
          targets.push({ kind: 'midpoint', x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, refId: ent.id });
          lineSegs.push([a.x, a.y, b.x, b.y]);
        }
        targets.push({
          kind: 'center',
          x: (corners[0].x + corners[2].x) * 0.5,
          y: (corners[0].y + corners[2].y) * 0.5,
          refId: ent.id,
        });
      }
    } else if (ent.type === 'circle' || ent.type === 'arc' || ent.type === 'polygon') {
      const c = doc.points[ent.center];
      if (c) {
        targets.push({ kind: 'center', x: c.x, y: c.y, refId: ent.id });
      }
    }
  }

  for (let i = 0; i < lineSegs.length; i++) {
    for (let j = i + 1; j < lineSegs.length; j++) {
      const hit = lineIntersection2D(...lineSegs[i], ...lineSegs[j]);
      if (hit) {
        targets.push({ kind: 'intersection', x: hit[0], y: hit[1] });
      }
    }
  }

  return targets;
}

export function findSketchSnapTarget(
  x: number,
  y: number,
  doc: SketchDocument,
  captureRadius = 6.0
): SketchSnapTarget {
  const candidates = collectSnapTargets(doc);
  let best: SketchSnapTarget | null = null;
  let bestD2 = captureRadius * captureRadius;
  for (const c of candidates) {
    const d2 = (c.x - x) ** 2 + (c.y - y) ** 2;
    if (d2 <= bestD2) {
      bestD2 = d2;
      best = c;
    }
  }
  if (best) return best;

  if (doc.snapToGrid && doc.gridSpacing > 0) {
    return {
      kind: 'grid',
      x: Math.round(x / doc.gridSpacing) * doc.gridSpacing,
      y: Math.round(y / doc.gridSpacing) * doc.gridSpacing,
    };
  }
  return { kind: 'grid', x, y };
}

/**
 * Extracts closed 2D polygon loops (in meters) from sketch entities for Extrude/Revolve/Sweep.
 */
export function extractClosedProfilesMeters(doc: SketchDocument, curveSegments = 24): Array<Array<[number, number]>> {
  const scale = sketchUnitToMeters(doc.units);
  const profiles: Array<Array<[number, number]>> = [];

  for (const ent of doc.entities) {
    if (ent.type === 'rectangle') {
      const pts = [ent.p1, ent.p2, ent.p3, ent.p4]
        .map((id) => doc.points[id])
        .filter(Boolean)
        .map((p): [number, number] => [p.x * scale, p.y * scale]);
      if (pts.length === 4) profiles.push(pts);
    } else if (ent.type === 'circle') {
      const c = doc.points[ent.center];
      if (c && ent.radius > 0) {
        const loop: Array<[number, number]> = [];
        for (let i = 0; i < curveSegments; i++) {
          const a = (2 * Math.PI * i) / curveSegments;
          loop.push([(c.x + ent.radius * Math.cos(a)) * scale, (c.y + ent.radius * Math.sin(a)) * scale]);
        }
        profiles.push(loop);
      }
    } else if (ent.type === 'polygon') {
      const c = doc.points[ent.center];
      const sides = Math.max(3, Math.round(ent.sides));
      if (c && ent.radius > 0) {
        const loop: Array<[number, number]> = [];
        const rot = (ent.rotationDeg * Math.PI) / 180;
        for (let i = 0; i < sides; i++) {
          const a = rot + (2 * Math.PI * i) / sides;
          loop.push([(c.x + ent.radius * Math.cos(a)) * scale, (c.y + ent.radius * Math.sin(a)) * scale]);
        }
        profiles.push(loop);
      }
    } else if (ent.type === 'polyline' && ent.closed && ent.pointIds.length >= 3) {
      const pts = ent.pointIds
        .map((id) => doc.points[id])
        .filter(Boolean)
        .map((p): [number, number] => [p.x * scale, p.y * scale]);
      if (pts.length >= 3) profiles.push(pts);
    }
  }

  // Also detect closed cycles formed by connected line entities
  const lineEnts = doc.entities.filter((e): e is Extract<SketchEntity, { type: 'line' }> => e.type === 'line' && !e.construction);
  if (lineEnts.length >= 3) {
    const adj = new Map<string, string[]>();
    for (const l of lineEnts) {
      adj.set(l.p1, [...(adj.get(l.p1) || []), l.p2]);
      adj.set(l.p2, [...(adj.get(l.p2) || []), l.p1]);
    }
    const visited = new Set<string>();
    for (const start of adj.keys()) {
      if (visited.has(start)) continue;
      const loopIds: string[] = [];
      let cur: string | undefined = start;
      let prev: string | null = null;
      while (cur && !visited.has(cur)) {
        visited.add(cur);
        loopIds.push(cur);
        const nbrs: string[] = (adj.get(cur) || []).filter((n) => n !== prev);
        prev = cur;
        cur = nbrs[0];
      }
      if (loopIds.length >= 3 && cur === start) {
        const pts = loopIds
          .map((id) => doc.points[id])
          .filter(Boolean)
          .map((p): [number, number] => [p.x * scale, p.y * scale]);
        if (pts.length >= 3) profiles.push(pts);
      }
    }
  }

  return profiles;
}
