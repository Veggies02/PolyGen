import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type {
  BooleanOpType,
  ModelingApiResponse,
  SliceApiResponse,
  SliceKeepMode,
} from './modelingTypes';

const API_BASE = '/api';

export async function exportObjectToGlbBase64(obj: THREE.Object3D): Promise<string> {
  const exporter = new GLTFExporter();
  const clone = obj.clone(true);
  clone.updateMatrixWorld(true);
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      clone,
      (res) => resolve(res as ArrayBuffer),
      (err) => reject(err),
      { binary: true }
    );
  });
  const bytes = new Uint8Array(buffer);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function postModeling<T>(endpoint: string, payload: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${API_BASE}/mesh/modeling/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `Modeling operation '${endpoint}' failed` }));
    throw new Error(err.detail || `Modeling operation '${endpoint}' failed`);
  }
  return res.json();
}

export const modelingApi = {
  booleanOp(
    glb_a_base64: string,
    glb_b_base64: string,
    operation: BooleanOpType,
    name = 'boolean_result'
  ): Promise<ModelingApiResponse> {
    return postModeling('boolean', { glb_a_base64, glb_b_base64, operation, name });
  },

  sliceMesh(
    glb_base64: string,
    plane_normal: [number, number, number],
    plane_origin: [number, number, number],
    keep: SliceKeepMode,
    cap = true,
    name = 'sliced_mesh'
  ): Promise<SliceApiResponse> {
    return postModeling('slice', { glb_base64, plane_normal, plane_origin, keep, cap, name });
  },

  extrudeFaces(
    glb_base64: string,
    face_indices: number[],
    distance: number,
    name = 'extruded_mesh'
  ): Promise<ModelingApiResponse> {
    return postModeling('extrude', { glb_base64, face_indices, distance, name });
  },

  insetFaces(
    glb_base64: string,
    face_indices: number[],
    inset_distance: number,
    name = 'inset_mesh'
  ): Promise<ModelingApiResponse> {
    return postModeling('inset', { glb_base64, face_indices, inset_distance, name });
  },

  bevelEdges(
    glb_base64: string,
    width: number,
    segments: number,
    angle_threshold_deg = 35.0,
    name = 'beveled_mesh'
  ): Promise<ModelingApiResponse> {
    return postModeling('bevel', { glb_base64, width, segments, angle_threshold_deg, name });
  },

  sketchExtrude(
    profile_2d: Array<[number, number]>,
    plane: 'XY' | 'XZ' | 'YZ',
    depth: number,
    origin_3d: [number, number, number] = [0, 0, 0],
    name = 'sketch_extrude'
  ): Promise<ModelingApiResponse> {
    return postModeling('sketch-extrude', { profile_2d, plane, depth, origin_3d, name });
  },

  sketchRevolve(
    profile_2d: Array<[number, number]>,
    plane: 'XY' | 'XZ' | 'YZ',
    axis: 'x' | 'y',
    angle_deg: number,
    segments = 32,
    origin_3d: [number, number, number] = [0, 0, 0],
    name = 'sketch_revolve'
  ): Promise<ModelingApiResponse> {
    return postModeling('sketch-revolve', { profile_2d, plane, axis, angle_deg, segments, origin_3d, name });
  },

  sketchSweep(
    profile_2d: Array<[number, number]>,
    path_3d: Array<[number, number, number]>,
    name = 'sketch_sweep'
  ): Promise<ModelingApiResponse> {
    return postModeling('sketch-sweep', { profile_2d, path_3d, name });
  },
};
