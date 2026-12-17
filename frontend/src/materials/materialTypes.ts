export type SocketType = 'float' | 'color' | 'vector' | 'shader' | 'string';

export type NodeCategory = 'input' | 'texture' | 'procedural' | 'shader';

export type AlphaMode = 'OPAQUE' | 'MASK' | 'BLEND';

export interface SocketDef {
  id: string;
  label: string;
  type: SocketType;
  defaultValue?: number | [number, number, number] | string;
  min?: number;
  max?: number;
  step?: number;
}

export interface NodeParamDef {
  key: string;
  label: string;
  type: 'select' | 'number' | 'color' | 'boolean' | 'text' | 'colorRamp';
  options?: Array<{ value: string; label: string }>;
  defaultValue: any;
  min?: number;
  max?: number;
  step?: number;
}

export interface NodeTypeDef {
  type: string;
  label: string;
  category: NodeCategory;
  description: string;
  inputs: SocketDef[];
  outputs: SocketDef[];
  params: NodeParamDef[];
}

export interface ColorRampStop {
  position: number; // 0..1
  color: string; // #rrggbb
}

export interface MaterialNodeInstance {
  id: string;
  type: string;
  label?: string;
  position: { x: number; y: number };
  inputs: Record<string, number | [number, number, number] | string>;
  params: Record<string, any>;
  groupId?: string | null;
}

export interface MaterialConnection {
  id: string;
  fromNodeId: string;
  fromSocketId: string;
  toNodeId: string;
  toSocketId: string;
}

export interface MaterialGroup {
  id: string;
  name: string;
  color: string;
  nodeIds: string[];
}

export interface MaterialGraph {
  id: string;
  name: string;
  nodes: MaterialNodeInstance[];
  connections: MaterialConnection[];
  groups: MaterialGroup[];
  previewSettings?: {
    shape: 'sphere' | 'cube' | 'cylinder';
    resolution: number;
  };
  updatedAt: string;
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  nodeId?: string;
  connectionId?: string;
}

export interface GraphValidationResult {
  valid: boolean;
  hasCycle: boolean;
  topologicalOrder: string[];
  issues: ValidationIssue[];
}

export interface ProceduralTextureDescriptor {
  cacheKey: string;
  kind: 'noise' | 'checker' | 'voronoi' | 'gradient' | 'wave' | 'image';
  width: number;
  height: number;
  params: Record<string, any>;
  colorRamp?: ColorRampStop[];
  mapping?: {
    location: [number, number, number];
    rotation: [number, number, number];
    scale: [number, number, number];
  };
  imageDataUrl?: string;
}

export interface PBRMaterialValues {
  baseColorHex: string;
  baseColorRgb: [number, number, number];
  metallic: number;
  roughness: number;
  opacity: number;
  alphaMode: AlphaMode;
  alphaCutoff: number;
  emissiveHex: string;
  emissiveIntensity: number;
  aoStrength: number;
  normalStrength: number;
  bumpStrength: number;
  displacementScale: number;
  ior: number;
}

export interface EvaluatedMaterialResult {
  materialId: string;
  valid: boolean;
  pbr: PBRMaterialValues;
  maps: {
    baseColor?: ProceduralTextureDescriptor;
    roughness?: ProceduralTextureDescriptor;
    metallic?: ProceduralTextureDescriptor;
    normal?: ProceduralTextureDescriptor;
    ao?: ProceduralTextureDescriptor;
    emissive?: ProceduralTextureDescriptor;
    bump?: ProceduralTextureDescriptor;
    displacement?: ProceduralTextureDescriptor;
  };
  unsupportedFeatures: string[];
  nodeOutputs: Record<string, Record<string, any>>;
  evaluatedOrder: string[];
  cacheHits: number;
}

export interface MaterialAssignmentMap {
  /** Maps scene nodeId -> materialId */
  byNodeId: Record<string, string>;
}

export interface BakedTextureMaps {
  materialId: string;
  resolution: number;
  baseColorDataUrl?: string;
  metallicRoughnessDataUrl?: string;
  normalDataUrl?: string;
  aoDataUrl?: string;
  emissiveDataUrl?: string;
  warnings: string[];
}
