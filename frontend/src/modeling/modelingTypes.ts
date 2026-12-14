export type SelectionMode = 'object' | 'face' | 'edge' | 'vertex';

export type MeasurementUnit = 'mm' | 'cm' | 'm' | 'in';

export type BooleanOpType = 'union' | 'difference' | 'intersection';

export type SliceAxis = 'x' | 'y' | 'z' | 'custom';

export type SliceKeepMode = 'positive' | 'negative' | 'both';

export interface SnapConfig {
  enabled: boolean;
  gridSnap: boolean;
  vertexSnap: boolean;
  edgeSnap: boolean;
  increment: number; // meters
  threshold: number; // snap capture radius in meters
}

export interface SubElementSelection {
  mode: SelectionMode;
  nodeId: string | null;
  faceIndices: number[];
  edgePairs: Array<[number, number]>;
  vertexIndices: number[];
}

export interface PrecisionMeasurementState {
  unit: MeasurementUnit;
  pointA: [number, number, number] | null;
  pointB: [number, number, number] | null;
  pointC: [number, number, number] | null; // optional 3rd point for angle measurement
  distanceMeters: number | null;
  angleDegrees: number | null;
  estimatedRadiusMeters: number | null;
  objectDimensionsMeters: [number, number, number] | null;
}

export interface ModelingApiResponse {
  success: boolean;
  glb_base64: string;
  poly_count: number;
  vertex_count: number;
  is_watertight: boolean;
  dimensions: [number, number, number];
}

export interface SliceApiResponse {
  success: boolean;
  cap: boolean;
  keep: SliceKeepMode;
  positive?: Omit<ModelingApiResponse, 'success'>;
  negative?: Omit<ModelingApiResponse, 'success'>;
}
