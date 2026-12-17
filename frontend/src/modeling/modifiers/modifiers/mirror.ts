import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface MirrorModifierParams {
  axis: 'x' | 'y' | 'z';
  space: 'local' | 'world';
  clipping: boolean;
  merge: boolean;
  offset: number;
}

function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

export function applyMirrorModifier(
  geo: THREE.BufferGeometry,
  params: MirrorModifierParams
): THREE.BufferGeometry {
  const axis = params.axis || 'x';
  const axisIdx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  const offset = Number(params.offset ?? 0);

  const orig = normalizeForMerge(geo);
  if (params.clipping) {
    const pos = orig.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const v = axisIdx === 0 ? pos.getX(i) : axisIdx === 1 ? pos.getY(i) : pos.getZ(i);
      if (v < 0) {
        if (axisIdx === 0) pos.setX(i, 0);
        if (axisIdx === 1) pos.setY(i, 0);
        if (axisIdx === 2) pos.setZ(i, 0);
      }
    }
    pos.needsUpdate = true;
  }

  const mirrored = orig.clone();
  const mPos = mirrored.attributes.position;
  for (let i = 0; i < mPos.count; i++) {
    if (axisIdx === 0) mPos.setX(i, -mPos.getX(i) + offset);
    if (axisIdx === 1) mPos.setY(i, -mPos.getY(i) + offset);
    if (axisIdx === 2) mPos.setZ(i, -mPos.getZ(i) + offset);
  }
  mPos.needsUpdate = true;

  // Reverse triangle winding so outward normals remain consistent
  for (let i = 0; i < mPos.count; i += 3) {
    const x1 = mPos.getX(i + 1), y1 = mPos.getY(i + 1), z1 = mPos.getZ(i + 1);
    mPos.setXYZ(i + 1, mPos.getX(i + 2), mPos.getY(i + 2), mPos.getZ(i + 2));
    mPos.setXYZ(i + 2, x1, y1, z1);
  }
  mirrored.computeVertexNormals();

  if (!params.merge) {
    mirrored.computeBoundingBox();
    mirrored.computeBoundingSphere();
    return mirrored;
  }

  const merged = mergeGeometries([orig, mirrored], false);
  if (!merged) return mirrored;
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
