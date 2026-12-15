import type {
  SketchDocument,
  SketchEntity,
  SolverDiagnostics,
} from './sketchTypes';

interface VarLayout {
  pointIndex: Map<string, number>; // pointId -> base index in x[]
  radiusIndex: Map<string, number>; // entityId -> index in x[]
  values: number[];
}

function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  if (n === 0) return [];
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivot = r;
      }
    }
    if (maxVal < 1e-12) return null;
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const diag = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      if (Math.abs(f) < 1e-15) continue;
      for (let j = col; j <= n; j++) M[r][j] -= f * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

function estimateMatrixRank(J: number[][], tol = 1e-5): number {
  const m = J.length;
  if (m === 0) return 0;
  const n = J[0].length;
  if (n === 0) return 0;
  const M = J.map((r) => [...r]);
  let rank = 0;
  let row = 0;
  for (let col = 0; col < n && row < m; col++) {
    let piv = row;
    let maxV = Math.abs(M[row][col]);
    for (let r = row + 1; r < m; r++) {
      if (Math.abs(M[r][col]) > maxV) {
        maxV = Math.abs(M[r][col]);
        piv = r;
      }
    }
    if (maxV <= tol) continue;
    const tmp = M[row];
    M[row] = M[piv];
    M[piv] = tmp;
    const div = M[row][col];
    for (let j = col; j < n; j++) M[row][j] /= div;
    for (let r = 0; r < m; r++) {
      if (r === row) continue;
      const f = M[r][col];
      if (Math.abs(f) <= tol) continue;
      for (let j = col; j < n; j++) M[r][j] -= f * M[row][j];
    }
    rank++;
    row++;
  }
  return rank;
}

function getLineEndpoints(ent: SketchEntity): [string, string] | null {
  if (ent.type === 'line') return [ent.p1, ent.p2];
  return null;
}

export function validateSketchConstraints(doc: SketchDocument): string[] {
  const entMap = new Map(doc.entities.map((e) => [e.id, e]));
  const invalid: string[] = [];
  for (const c of doc.constraints) {
    if (c.enabled === false) continue;
    const badEnt = c.entityIds.some((eid) => !entMap.has(eid));
    const badPt = c.pointIds.some((pid) => !doc.points[pid]);
    if (badEnt || badPt) {
      invalid.push(c.id);
    }
  }
  return invalid;
}

export function solveSketchConstraints(
  inputDoc: SketchDocument,
  maxIterations = 40,
  tolerance = 1e-4
): { sketch: SketchDocument; diagnostics: SolverDiagnostics } {
  const doc: SketchDocument = {
    ...inputDoc,
    points: Object.fromEntries(
      Object.entries(inputDoc.points).map(([k, v]) => [k, { ...v }])
    ),
    entities: inputDoc.entities.map((e) => ({ ...e })),
    constraints: inputDoc.constraints.map((c) => ({ ...c })),
  };

  const invalidIds = validateSketchConstraints(doc);
  if (invalidIds.length > 0) {
    const diag: SolverDiagnostics = {
      status: 'invalid_reference',
      iterations: 0,
      maxResidual: Infinity,
      degreesOfFreedom: Object.keys(doc.points).length * 2,
      freeVariables: Object.keys(doc.points).length * 2,
      equationCount: 0,
      conflictingConstraintIds: [],
      invalidConstraintIds: invalidIds,
      message: `Invalid constraint references detected (${invalidIds.length}).`,
    };
    doc.solverStatus = diag.status;
    doc.dof = diag.degreesOfFreedom;
    doc.diagnostics = diag;
    return { sketch: doc, diagnostics: diag };
  }

  // Collect fixed points from both point.fixed and 'fixed' constraints
  const fixedPoints = new Set<string>();
  for (const pt of Object.values(doc.points)) {
    if (pt.fixed) fixedPoints.add(pt.id);
  }
  for (const c of doc.constraints) {
    if (c.enabled !== false && c.type === 'fixed') {
      c.pointIds.forEach((pid) => fixedPoints.add(pid));
      for (const eid of c.entityIds) {
        const ent = doc.entities.find((e) => e.id === eid);
        if (ent?.type === 'line') {
          fixedPoints.add(ent.p1);
          fixedPoints.add(ent.p2);
        } else if (ent && 'center' in ent) {
          fixedPoints.add(ent.center);
        }
      }
    }
  }

  // Build free variable layout
  const layout: VarLayout = {
    pointIndex: new Map(),
    radiusIndex: new Map(),
    values: [],
  };
  for (const [pid, pt] of Object.entries(doc.points)) {
    if (!fixedPoints.has(pid)) {
      layout.pointIndex.set(pid, layout.values.length);
      layout.values.push(pt.x, pt.y);
    }
  }
  for (const ent of doc.entities) {
    if (ent.type === 'circle' || ent.type === 'arc' || ent.type === 'polygon') {
      layout.radiusIndex.set(ent.id, layout.values.length);
      layout.values.push(ent.radius);
    }
  }

  const entMap = new Map(doc.entities.map((e) => [e.id, e]));
  const activeConstraints = doc.constraints.filter((c) => c.enabled !== false && c.type !== 'fixed');

  const getPt = (pid: string, x: number[]): [number, number] => {
    const idx = layout.pointIndex.get(pid);
    if (idx !== undefined) return [x[idx], x[idx + 1]];
    const p = doc.points[pid];
    return [p.x, p.y];
  };

  const getRad = (eid: string, x: number[]): number => {
    const idx = layout.radiusIndex.get(eid);
    if (idx !== undefined) return Math.max(0.01, x[idx]);
    const e = entMap.get(eid) as any;
    return e?.radius ?? 10;
  };

  const evalResiduals = (x: number[]): { r: number[]; mapConstraint: string[] } => {
    const r: number[] = [];
    const mapConstraint: string[] = [];
    const pushEq = (val: number, cid: string) => {
      r.push(val);
      mapConstraint.push(cid);
    };

    for (const c of activeConstraints) {
      const e0 = c.entityIds[0] ? entMap.get(c.entityIds[0]) : undefined;
      const e1 = c.entityIds[1] ? entMap.get(c.entityIds[1]) : undefined;

      switch (c.type) {
        case 'coincident': {
          if (c.pointIds.length >= 2) {
            const [x1, y1] = getPt(c.pointIds[0], x);
            const [x2, y2] = getPt(c.pointIds[1], x);
            pushEq(x1 - x2, c.id);
            pushEq(y1 - y2, c.id);
          }
          break;
        }
        case 'horizontal': {
          const pts = c.pointIds.length >= 2 ? [c.pointIds[0], c.pointIds[1]] : e0 ? getLineEndpoints(e0) : null;
          if (pts) {
            const [, y1] = getPt(pts[0], x);
            const [, y2] = getPt(pts[1], x);
            pushEq(y2 - y1, c.id);
          }
          break;
        }
        case 'vertical': {
          const pts = c.pointIds.length >= 2 ? [c.pointIds[0], c.pointIds[1]] : e0 ? getLineEndpoints(e0) : null;
          if (pts) {
            const [x1] = getPt(pts[0], x);
            const [x2] = getPt(pts[1], x);
            pushEq(x2 - x1, c.id);
          }
          break;
        }
        case 'parallel':
        case 'perpendicular': {
          const l1 = e0 ? getLineEndpoints(e0) : null;
          const l2 = e1 ? getLineEndpoints(e1) : null;
          if (l1 && l2) {
            const [ax1, ay1] = getPt(l1[0], x);
            const [ax2, ay2] = getPt(l1[1], x);
            const [bx1, by1] = getPt(l2[0], x);
            const [bx2, by2] = getPt(l2[1], x);
            const ux = ax2 - ax1, uy = ay2 - ay1;
            const vx = bx2 - bx1, vy = by2 - by1;
            if (c.type === 'parallel') {
              pushEq(ux * vy - uy * vx, c.id);
            } else {
              pushEq(ux * vx + uy * vy, c.id);
            }
          }
          break;
        }
        case 'equal': {
          if (e0 && e1) {
            if (e0.type === 'line' && e1.type === 'line') {
              const [ax1, ay1] = getPt(e0.p1, x);
              const [ax2, ay2] = getPt(e0.p2, x);
              const [bx1, by1] = getPt(e1.p1, x);
              const [bx2, by2] = getPt(e1.p2, x);
              const la = Math.hypot(ax2 - ax1, ay2 - ay1);
              const lb = Math.hypot(bx2 - bx1, by2 - by1);
              pushEq(la - lb, c.id);
            } else if ('radius' in e0 && 'radius' in e1) {
              pushEq(getRad(e0.id, x) - getRad(e1.id, x), c.id);
            }
          }
          break;
        }
        case 'concentric': {
          if (e0 && e1 && 'center' in e0 && 'center' in e1) {
            const [cx1, cy1] = getPt(e0.center, x);
            const [cx2, cy2] = getPt(e1.center, x);
            pushEq(cx1 - cx2, c.id);
            pushEq(cy1 - cy2, c.id);
          }
          break;
        }
        case 'tangent': {
          if (e0 && e1) {
            const line = e0.type === 'line' ? e0 : e1.type === 'line' ? e1 : null;
            const circ = e0.type === 'circle' || e0.type === 'arc' ? e0 : e1.type === 'circle' || e1.type === 'arc' ? e1 : null;
            if (line && circ) {
              const [x1, y1] = getPt(line.p1, x);
              const [x2, y2] = getPt(line.p2, x);
              const [cx, cy] = getPt(circ.center, x);
              const rad = getRad(circ.id, x);
              const len = Math.max(1e-6, Math.hypot(x2 - x1, y2 - y1));
              const dist = Math.abs((x2 - x1) * (y1 - cy) - (x1 - cx) * (y2 - y1)) / len;
              pushEq(dist - rad, c.id);
            } else if (e0 !== e1 && 'center' in e0 && 'center' in e1) {
              const [cx1, cy1] = getPt(e0.center, x);
              const [cx2, cy2] = getPt(e1.center, x);
              const d = Math.hypot(cx2 - cx1, cy2 - cy1);
              pushEq(d - (getRad(e0.id, x) + getRad(e1.id, x)), c.id);
            }
          }
          break;
        }
        case 'symmetric': {
          if (c.pointIds.length >= 2) {
            const [x1, y1] = getPt(c.pointIds[0], x);
            const [x2, y2] = getPt(c.pointIds[1], x);
            if ((c.axis || 'x') === 'x') {
              pushEq(x1 + x2, c.id);
              pushEq(y1 - y2, c.id);
            } else {
              pushEq(x1 - x2, c.id);
              pushEq(y1 + y2, c.id);
            }
          }
          break;
        }
        case 'midpoint': {
          if (c.pointIds.length >= 1 && e0?.type === 'line') {
            const [px, py] = getPt(c.pointIds[0], x);
            const [x1, y1] = getPt(e0.p1, x);
            const [x2, y2] = getPt(e0.p2, x);
            pushEq(px - 0.5 * (x1 + x2), c.id);
            pushEq(py - 0.5 * (y1 + y2), c.id);
          }
          break;
        }
        case 'line_length':
        case 'point_distance': {
          const targetVal = Number(c.value ?? 10);
          const pts = c.pointIds.length >= 2 ? [c.pointIds[0], c.pointIds[1]] : e0 ? getLineEndpoints(e0) : null;
          if (pts) {
            const [x1, y1] = getPt(pts[0], x);
            const [x2, y2] = getPt(pts[1], x);
            pushEq(Math.hypot(x2 - x1, y2 - y1) - targetVal, c.id);
          }
          break;
        }
        case 'horizontal_distance': {
          const targetVal = Number(c.value ?? 10);
          const pts = c.pointIds.length >= 2 ? [c.pointIds[0], c.pointIds[1]] : e0 ? getLineEndpoints(e0) : null;
          if (pts) {
            const [x1] = getPt(pts[0], x);
            const [x2] = getPt(pts[1], x);
            pushEq(Math.abs(x2 - x1) - targetVal, c.id);
          }
          break;
        }
        case 'vertical_distance': {
          const targetVal = Number(c.value ?? 10);
          const pts = c.pointIds.length >= 2 ? [c.pointIds[0], c.pointIds[1]] : e0 ? getLineEndpoints(e0) : null;
          if (pts) {
            const [, y1] = getPt(pts[0], x);
            const [, y2] = getPt(pts[1], x);
            pushEq(Math.abs(y2 - y1) - targetVal, c.id);
          }
          break;
        }
        case 'circle_radius':
        case 'arc_radius': {
          if (e0 && 'radius' in e0) {
            pushEq(getRad(e0.id, x) - Number(c.value ?? 10), c.id);
          }
          break;
        }
        case 'circle_diameter': {
          if (e0 && 'radius' in e0) {
            pushEq(2 * getRad(e0.id, x) - Number(c.value ?? 20), c.id);
          }
          break;
        }
        case 'angle': {
          const l1 = e0 ? getLineEndpoints(e0) : null;
          const l2 = e1 ? getLineEndpoints(e1) : null;
          if (l1 && l2) {
            const [ax1, ay1] = getPt(l1[0], x);
            const [ax2, ay2] = getPt(l1[1], x);
            const [bx1, by1] = getPt(l2[0], x);
            const [bx2, by2] = getPt(l2[1], x);
            const ux = ax2 - ax1, uy = ay2 - ay1;
            const vx = bx2 - bx1, vy = by2 - by1;
            const mu = Math.max(1e-6, Math.hypot(ux, uy));
            const mv = Math.max(1e-6, Math.hypot(vx, vy));
            const cosTarget = Math.cos((Number(c.value ?? 90) * Math.PI) / 180);
            pushEq((ux * vx + uy * vy) / (mu * mv) - cosTarget, c.id);
          }
          break;
        }
        case 'rect_width': {
          if (e0?.type === 'rectangle') {
            const [x1] = getPt(e0.p1, x);
            const [x2] = getPt(e0.p2, x);
            pushEq(Math.abs(x2 - x1) - Number(c.value ?? 20), c.id);
          }
          break;
        }
        case 'rect_height': {
          if (e0?.type === 'rectangle') {
            const [, y1] = getPt(e0.p1, x);
            const [, y4] = getPt(e0.p4, x);
            pushEq(Math.abs(y4 - y1) - Number(c.value ?? 20), c.id);
          }
          break;
        }
      }
    }

    // Keep rectangle orthogonal & axis-aligned implicitly
    for (const ent of doc.entities) {
      if (ent.type === 'rectangle') {
        const [x1, y1] = getPt(ent.p1, x);
        const [x2, y2] = getPt(ent.p2, x);
        const [x3, y3] = getPt(ent.p3, x);
        const [x4, y4] = getPt(ent.p4, x);
        pushEq(y2 - y1, ent.id);
        pushEq(x3 - x2, ent.id);
        pushEq(y4 - y3, ent.id);
        pushEq(x4 - x1, ent.id);
      }
    }

    return { r, mapConstraint };
  };

  let x = [...layout.values];
  const nVars = x.length;
  let { r, mapConstraint } = evalResiduals(x);
  const nEq = r.length;
  let maxRes = r.reduce((acc, v) => Math.max(acc, Math.abs(v)), 0);
  let iters = 0;
  let lastJ: number[][] = [];
  const eps = 1e-6;
  let damping = 1e-4;

  for (let it = 0; it < maxIterations && nEq > 0 && nVars > 0; it++) {
    if (maxRes <= tolerance) break;
    iters = it + 1;

    // Numerical Jacobian (m x n)
    const J: number[][] = Array.from({ length: nEq }, () => new Array(nVars).fill(0));
    for (let j = 0; j < nVars; j++) {
      const xp = [...x];
      xp[j] += eps;
      const rp = evalResiduals(xp).r;
      for (let i = 0; i < nEq; i++) {
        J[i][j] = (rp[i] - r[i]) / eps;
      }
    }
    lastJ = J;

    // Normal equations: (J^T J + damping * I) dx = -J^T r
    const JTJ: number[][] = Array.from({ length: nVars }, () => new Array(nVars).fill(0));
    const negJTr: number[] = new Array(nVars).fill(0);
    for (let i = 0; i < nVars; i++) {
      for (let k = 0; k < nEq; k++) {
        negJTr[i] -= J[k][i] * r[k];
        for (let j = i; j < nVars; j++) {
          JTJ[i][j] += J[k][i] * J[k][j];
        }
      }
      for (let j = 0; j < i; j++) JTJ[i][j] = JTJ[j][i];
      JTJ[i][i] += damping;
    }

    const dx = solveLinearSystem(JTJ, negJTr);
    if (!dx) {
      damping *= 10;
      continue;
    }

    const xNext = x.map((v, i) => v + dx[i]);
    const evalNext = evalResiduals(xNext);
    const nextMax = evalNext.r.reduce((acc, v) => Math.max(acc, Math.abs(v)), 0);
    if (nextMax <= maxRes || damping > 1e4) {
      x = xNext;
      r = evalNext.r;
      mapConstraint = evalNext.mapConstraint;
      maxRes = nextMax;
      damping = Math.max(1e-7, damping * 0.5);
    } else {
      damping *= 5;
    }
  }

  // Write solved variables back into points and entities
  for (const [pid, idx] of layout.pointIndex.entries()) {
    doc.points[pid].x = Number(x[idx].toFixed(4));
    doc.points[pid].y = Number(x[idx + 1].toFixed(4));
  }
  for (const [eid, idx] of layout.radiusIndex.entries()) {
    const ent = doc.entities.find((e) => e.id === eid) as any;
    if (ent && 'radius' in ent) {
      ent.radius = Number(Math.max(0.01, x[idx]).toFixed(4));
    }
  }

  // Compute rank & DOF from final Jacobian
  if (lastJ.length === 0 && nEq > 0 && nVars > 0) {
    lastJ = Array.from({ length: nEq }, () => new Array(nVars).fill(0));
    for (let j = 0; j < nVars; j++) {
      const xp = [...x];
      xp[j] += eps;
      const rp = evalResiduals(xp).r;
      for (let i = 0; i < nEq; i++) lastJ[i][j] = (rp[i] - r[i]) / eps;
    }
  }
  const rank = estimateMatrixRank(lastJ, 1e-4);
  const dof = Math.max(0, nVars - rank);

  const conflicting: string[] = [];
  for (let i = 0; i < r.length; i++) {
    if (Math.abs(r[i]) > 1e-2 && !conflicting.includes(mapConstraint[i])) {
      conflicting.push(mapConstraint[i]);
    }
  }

  let status: SolverDiagnostics['status'] = 'under_constrained';
  let msg = `Under-constrained (${dof} DOF remaining).`;
  if (conflicting.length > 0 || maxRes > 1e-2) {
    status = 'inconsistent';
    msg = `Conflicting or non-convergent constraints (max residual ${maxRes.toFixed(4)}).`;
  } else if (nEq > nVars && rank < nEq) {
    status = 'over_constrained';
    msg = `Over-constrained sketch (${nEq} equations for ${nVars} free variables).`;
  } else if (dof === 0 && nVars > 0) {
    status = 'fully_constrained';
    msg = 'Fully constrained (0 DOF).';
  } else if (nVars === 0 && activeConstraints.length === 0) {
    status = 'fully_constrained';
    msg = 'All geometry fixed (0 DOF).';
  }

  const diagnostics: SolverDiagnostics = {
    status,
    iterations: iters,
    maxResidual: Number(maxRes.toFixed(6)),
    degreesOfFreedom: dof,
    freeVariables: nVars,
    equationCount: nEq,
    conflictingConstraintIds: conflicting,
    invalidConstraintIds: [],
    message: msg,
  };
  doc.solverStatus = status;
  doc.dof = dof;
  doc.diagnostics = diagnostics;

  return { sketch: doc, diagnostics };
}
