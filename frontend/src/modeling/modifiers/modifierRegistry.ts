import type { ModifierInstance, ModifierType } from './modifierTypes';

export interface ModifierDefinition {
  type: ModifierType;
  label: string;
  defaultParams: Record<string, any>;
}

export const MODIFIER_REGISTRY: Record<ModifierType, ModifierDefinition> = {
  bevel: {
    type: 'bevel',
    label: 'Bevel / Chamfer',
    defaultParams: { width: 0.03, segments: 2, angleThresholdDeg: 35 },
  },
  mirror: {
    type: 'mirror',
    label: 'Mirror',
    defaultParams: { axis: 'x', space: 'local', clipping: false, merge: true, offset: 0 },
  },
  array: {
    type: 'array',
    label: 'Array',
    defaultParams: {
      count: 3,
      axis: 'x',
      relativeOffset: 1.25,
      constantOffset: 0,
      rotationOffsetDeg: 0,
      circular: false,
      circularRadius: 0.6,
    },
  },
  subdivision: {
    type: 'subdivision',
    label: 'Subdivision',
    defaultParams: { level: 1, smoothShading: true },
  },
};

export function createModifierInstance(type: ModifierType, order: number): ModifierInstance {
  const def = MODIFIER_REGISTRY[type];
  return {
    id: `mod_${type}_${Math.random().toString(36).slice(2, 8)}`,
    type,
    name: def.label,
    enabled: true,
    order,
    params: { ...def.defaultParams },
    validationError: null,
  };
}
