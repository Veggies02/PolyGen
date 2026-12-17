import * as THREE from 'three';
import type { ParametricPrimitiveType } from './modifierTypes';
import { validateParametricParams } from './modifierValidation';

export function getDefaultParamsForPrimitive(primitive: ParametricPrimitiveType): Record<string, number> {
  switch (primitive) {
    case 'box':
      return { width: 1.0, height: 1.0, depth: 1.0 };
    case 'sphere':
      return { radius: 0.5, segments: 24 };
    case 'cylinder':
      return { radius: 0.4, height: 1.0, segments: 24 };
    case 'cone':
      return { radius: 0.45, height: 1.0, segments: 24 };
    case 'torus':
      return { majorRadius: 0.45, minorRadius: 0.12, segments: 20 };
    case 'plane':
      return { width: 1.0, height: 1.0 };
    case 'rounded_box':
      return { width: 1.0, height: 0.6, depth: 1.0, bevel: 0.06 };
    case 'extruded_profile':
      return { width: 0.8, height: 0.6, depth: 0.3 };
    case 'custom_mesh':
    default:
      return { scaleX: 1.0, scaleY: 1.0, scaleZ: 1.0 };
  }
}

export function buildParametricGeometry(
  primitive: ParametricPrimitiveType,
  params: Record<string, number>
): THREE.BufferGeometry {
  const err = validateParametricParams(primitive, params);
  if (err) {
    throw new Error(err);
  }

  let geo: THREE.BufferGeometry;
  switch (primitive) {
    case 'box':
      geo = new THREE.BoxGeometry(params.width ?? 1, params.height ?? 1, params.depth ?? 1);
      break;
    case 'sphere': {
      const segs = Math.round(params.segments ?? 24);
      geo = new THREE.SphereGeometry(params.radius ?? 0.5, segs, Math.max(8, Math.round(segs * 0.75)));
      break;
    }
    case 'cylinder': {
      const segs = Math.round(params.segments ?? 24);
      geo = new THREE.CylinderGeometry(params.radius ?? 0.4, params.radius ?? 0.4, params.height ?? 1, segs);
      break;
    }
    case 'cone': {
      const segs = Math.round(params.segments ?? 24);
      geo = new THREE.ConeGeometry(params.radius ?? 0.45, params.height ?? 1, segs);
      break;
    }
    case 'torus': {
      const segs = Math.round(params.segments ?? 20);
      geo = new THREE.TorusGeometry(params.majorRadius ?? 0.45, params.minorRadius ?? 0.12, Math.max(8, segs), segs);
      break;
    }
    case 'plane':
      geo = new THREE.PlaneGeometry(params.width ?? 1, params.height ?? 1);
      break;
    case 'rounded_box': {
      const w = params.width ?? 1;
      const h = params.height ?? 0.6;
      const d = params.depth ?? 1;
      const r = params.bevel ?? 0.06;
      const iw = Math.max(0.01, w - 2 * r);
      const ih = Math.max(0.01, h - 2 * r);
      const shape = new THREE.Shape();
      shape.moveTo(-iw / 2, -ih / 2);
      shape.lineTo(iw / 2, -ih / 2);
      shape.lineTo(iw / 2, ih / 2);
      shape.lineTo(-iw / 2, ih / 2);
      shape.closePath();
      geo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.01, d - 2 * r),
        bevelEnabled: true,
        bevelThickness: r,
        bevelSize: r,
        bevelSegments: 2,
      });
      geo.center();
      break;
    }
    case 'extruded_profile': {
      const w = params.width ?? 0.8;
      const h = params.height ?? 0.6;
      const d = params.depth ?? 0.3;
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2, -h / 2);
      shape.lineTo(w / 2, -h / 2);
      shape.lineTo(w * 0.35, h / 2);
      shape.lineTo(-w * 0.35, h / 2);
      shape.closePath();
      geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
      geo.center();
      break;
    }
    case 'custom_mesh':
    default:
      geo = new THREE.BoxGeometry(1, 1, 1);
      break;
  }

  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
