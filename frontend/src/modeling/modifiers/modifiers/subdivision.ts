import * as THREE from 'three';

export interface SubdivisionModifierParams {
  level: number;
  smoothShading: boolean;
  maxTriangles?: number;
}

/**
 * Midpoint triangle subdivision (1 tri -> 4 tris per level) with polygon budget
 * protection and optional smooth normal averaging.
 */
export function applySubdivisionModifier(
  geo: THREE.BufferGeometry,
  params: SubdivisionModifierParams
): THREE.BufferGeometry {
  const level = Math.max(1, Math.min(3, Math.round(Number(params.level ?? 1))));
  const maxTris = params.maxTriangles ?? 60_000;

  let cur = geo.index ? geo.toNonIndexed() : geo.clone();
  for (let lv = 0; lv < level; lv++) {
    const pos = cur.attributes.position;
    const uv = cur.attributes.uv;
    const triCount = Math.floor(pos.count / 3);
    if (triCount * 4 > maxTris) {
      break; // Polygon budget protection
    }

    const nextPos = new Float32Array(triCount * 12 * 3);
    const nextUv = uv ? new Float32Array(triCount * 12 * 2) : null;
    let pOff = 0;
    let uOff = 0;

    const pushVert = (x: number, y: number, z: number, u = 0, v = 0) => {
      nextPos[pOff++] = x;
      nextPos[pOff++] = y;
      nextPos[pOff++] = z;
      if (nextUv) {
        nextUv[uOff++] = u;
        nextUv[uOff++] = v;
      }
    };

    for (let t = 0; t < triCount; t++) {
      const i0 = t * 3;
      const i1 = t * 3 + 1;
      const i2 = t * 3 + 2;
      const ax = pos.getX(i0), ay = pos.getY(i0), az = pos.getZ(i0);
      const bx = pos.getX(i1), by = pos.getY(i1), bz = pos.getZ(i1);
      const cx = pos.getX(i2), cy = pos.getY(i2), cz = pos.getZ(i2);

      const abx = (ax + bx) * 0.5, aby = (ay + by) * 0.5, abz = (az + bz) * 0.5;
      const bcx = (bx + cx) * 0.5, bcy = (by + cy) * 0.5, bcz = (bz + cz) * 0.5;
      const cax = (cx + ax) * 0.5, cay = (cy + ay) * 0.5, caz = (cz + az) * 0.5;

      const au = uv ? uv.getX(i0) : 0, av = uv ? uv.getY(i0) : 0;
      const bu = uv ? uv.getX(i1) : 0, bv = uv ? uv.getY(i1) : 0;
      const cu = uv ? uv.getX(i2) : 0, cv = uv ? uv.getY(i2) : 0;

      const abu = (au + bu) * 0.5, abv = (av + bv) * 0.5;
      const bcu = (bu + cu) * 0.5, bcv = (bv + cv) * 0.5;
      const cau = (cu + au) * 0.5, cav = (cv + av) * 0.5;

      // 4 sub-triangles
      pushVert(ax, ay, az, au, av); pushVert(abx, aby, abz, abu, abv); pushVert(cax, cay, caz, cau, cav);
      pushVert(abx, aby, abz, abu, abv); pushVert(bx, by, bz, bu, bv); pushVert(bcx, bcy, bcz, bcu, bcv);
      pushVert(cax, cay, caz, cau, cav); pushVert(bcx, bcy, bcz, bcu, bcv); pushVert(cx, cy, cz, cu, cv);
      pushVert(abx, aby, abz, abu, abv); pushVert(bcx, bcy, bcz, bcu, bcv); pushVert(cax, cay, caz, cau, cav);
    }

    const nextGeo = new THREE.BufferGeometry();
    nextGeo.setAttribute('position', new THREE.BufferAttribute(nextPos, 3));
    if (nextUv) nextGeo.setAttribute('uv', new THREE.BufferAttribute(nextUv, 2));
    cur = nextGeo;
  }

  cur.computeVertexNormals();
  if (params.smoothShading) {
    // Average normals across coincident vertices for smooth shading
    const pos = cur.attributes.position;
    const norm = cur.attributes.normal;
    const accum = new Map<string, [number, number, number]>();
    for (let i = 0; i < pos.count; i++) {
      const key = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
      const curN = accum.get(key) || [0, 0, 0];
      curN[0] += norm.getX(i);
      curN[1] += norm.getY(i);
      curN[2] += norm.getZ(i);
      accum.set(key, curN);
    }
    for (let i = 0; i < pos.count; i++) {
      const key = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
      const avg = accum.get(key)!;
      const len = Math.hypot(avg[0], avg[1], avg[2]) || 1;
      norm.setXYZ(i, avg[0] / len, avg[1] / len, avg[2] / len);
    }
    norm.needsUpdate = true;
  }
  cur.computeBoundingBox();
  cur.computeBoundingSphere();
  return cur;
}
