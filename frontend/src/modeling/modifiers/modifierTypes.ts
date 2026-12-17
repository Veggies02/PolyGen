export type ParametricPrimitiveType =
  | 'box'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'plane'
  | 'rounded_box'
  | 'extruded_profile'
  | 'custom_mesh';

export type ModifierType = 'bevel' | 'mirror' | 'array' | 'subdivision';

export interface ParameterConstraint {
  min: number;
  max: number;
  step: number;
  label: string;
  unit?: string;
}

export interface ParametricDependency {
  id: string;
  sourceComponentId: string;
  sourceParam: string;
  targetComponentId: string;
  targetParam: string;
  scale: number;
  offset: number;
}

export interface ModifierInstance {
  id: string;
  type: ModifierType;
  name: string;
  enabled: boolean;
  order: number;
  params: Record<string, any>;
  validationError?: string | null;
}

export interface ParametricComponentState {
  componentId: string;
  primitive: ParametricPrimitiveType;
  parameters: Record<string, number>;
  defaultParameters: Record<string, number>;
  units: 'm' | 'cm' | 'mm' | 'in';
  dependencies: ParametricDependency[];
  modifiers: ModifierInstance[];
  originalGeoKey?: string;
  appliedModifiers: string[];
  dirty: boolean;
}

export interface EvaluationSettings {
  debounceMs: number;
  maxSubdivTris: number;
}
