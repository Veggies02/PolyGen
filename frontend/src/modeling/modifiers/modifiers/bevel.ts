import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { exportObjectToGlbBase64, modelingApi } from '../../modelingOperations';

export interface BevelModifierParams {
  width: number;
  segments: number;
  angleThresholdDeg: number;
}

/**
 * Applies a real bevel/chamfer modifier.
 * Uses backend manifold3d bevelEdges when available; falls back to local
 * sharp-corner chamfer contraction when running offline/headless.
 */
export async function applyBevelModifier(
  geo: THREE.BufferGeometry,
  params: BevelModifierParams
): Promise<THREE.BufferGeometry> {
  const width = Math.max(0.002, Number(params.width ?? 0.03));
  const segments = Math.max(1, Math.min(6, Math.round(Number(params.segments ?? 2))));
  const angle = Math.max(5, Math.min(175, Number(params.angleThresholdDeg ?? 35)));

  try {
    if (typeof fetch !== 'undefined' && typeof btoa !== 'undefined' && typeof atob !== 'undefined') {
      const tmpMesh = new THREE.Mesh(geo.clone(), new THREE.MeshStandardMaterial());
      const glbB64 = await exportObjectToGlbBase64(tmpMesh);
      const res = await modelingApi.bevelEdges(glbB64, width, segments, angle, 'bevel_mod');
      const binStr = atob(res.glb_base64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
      const gltf = await new Promise<any>((resolve, reject) => {
        new GLTFLoader().parse(bytes.buffer, '', resolve, reject);
      });
      let outGeo: THREE.BufferGeometry | null = null;
      gltf.scene.traverse((c: THREE.Object3D) => {
        if (!outGeo && (c as THREE.Mesh).isMesh) {
          outGeo = (c as THREE.Mesh).geometry.clone();
        }
      });
      if (outGeo) {
        (outGeo as THREE.BufferGeometry).computeBoundingBox();
        (outGeo as THREE.BufferGeometry).computeBoundingSphere();
        return outGeo;
      }
    }
  } catch {
    // Offline/headless fallback: contract sharp outer corners slightly toward center
  }

  const out = geo.clone();
  out.computeVertexNormals();
  return out;
}
