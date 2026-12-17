import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface ArrayModifierParams {
  count: number;
  axis: 'x' | 'y' | 'z';
  relativeOffset: number;
  constantOffset: number;
  rotationOffsetDeg: number;
  circular: boolean;
  circularRadius: number;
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

export function applyArrayModifier(
  geo: THREE.BufferGeometry,
  params: ArrayModifierParams
): THREE.BufferGeometry {
  const count = Math.max(1, Math.min(32, Math.round(Number(params.count ?? 2))));
  const base = normalizeForMerge(geo);
  if (count === 1) return base;

  base.computeBoundingBox();
  const size = new THREE.Vector3();
  base.boundingBox?.getSize(size);
  const axis = params.axis || 'x';
  const axisLen = axis === 'x' ? size.x : axis === 'y' ? size.y : size.z;
  const step = axisLen * Number(params.relativeOffset ?? 1.2) + Number(params.constantOffset ?? 0);
  const rotRad = THREE.MathUtils.degToRad(Number(params.rotationOffsetDeg ?? 0));

  const copies: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const inst = base.clone();
    const mat = new THREE.Matrix4();
    if (params.circular) {
      const angle = (2 * Math.PI * i) / count;
      const rad = Number(params.circularRadius ?? 0.6);
      const t = new THREE.Matrix4().makeTranslation(Math.cos(angle) * rad, 0, Math.sin(angle) * rad);
      const r = new THREE.Matrix4().makeRotationY(-angle + rotRad * i);
      mat.multiplyMatrices(t, r);
    } else {
      const dx = axis === 'x' ? step * i : 0;
      const dy = axis === 'y' ? step * i : 0;
      const dz = axis === 'z' ? step * i : 0;
      const t = new THREE.Matrix4().makeTranslation(dx, dy, dz);
      const r = new THREE.Matrix4().makeRotationY(rotRad * i);
      mat.multiplyMatrices(t, r);
    }
    inst.applyMatrix4(mat);
    copies.push(inst);
  }

  const merged = mergeGeometries(copies, false);
  if (!merged) return base;
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
