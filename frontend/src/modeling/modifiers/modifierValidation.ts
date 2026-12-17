import type {
  ModifierInstance,
  ParameterConstraint,
  ParametricPrimitiveType,
} from './modifierTypes';

export const PRIMITIVE_CONSTRAINTS: Record<ParametricPrimitiveType, Record<string, ParameterConstraint>> = {
  box: {
    width: { min: 0.01, max: 50, step: 0.05, label: 'Width', unit: 'm' },
    height: { min: 0.01, max: 50, step: 0.05, label: 'Height', unit: 'm' },
    depth: { min: 0.01, max: 50, step: 0.05, label: 'Depth', unit: 'm' },
  },
  sphere: {
    radius: { min: 0.01, max: 25, step: 0.05, label: 'Radius', unit: 'm' },
    segments: { min: 6, max: 64, step: 2, label: 'Segments' },
  },
  cylinder: {
    radius: { min: 0.01, max: 25, step: 0.05, label: 'Radius', unit: 'm' },
    height: { min: 0.01, max: 50, step: 0.05, label: 'Height', unit: 'm' },
    segments: { min: 6, max: 64, step: 2, label: 'Segments' },
  },
  cone: {
    radius: { min: 0.01, max: 25, step: 0.05, label: 'Radius', unit: 'm' },
    height: { min: 0.01, max: 50, step: 0.05, label: 'Height', unit: 'm' },
    segments: { min: 6, max: 64, step: 2, label: 'Segments' },
  },
  torus: {
    majorRadius: { min: 0.05, max: 25, step: 0.05, label: 'Major Radius', unit: 'm' },
    minorRadius: { min: 0.005, max: 10, step: 0.01, label: 'Minor Radius', unit: 'm' },
    segments: { min: 8, max: 48, step: 2, label: 'Segments' },
  },
  plane: {
    width: { min: 0.01, max: 50, step: 0.05, label: 'Width', unit: 'm' },
    height: { min: 0.01, max: 50, step: 0.05, label: 'Height', unit: 'm' },
  },
  rounded_box: {
    width: { min: 0.02, max: 50, step: 0.05, label: 'Width', unit: 'm' },
    height: { min: 0.02, max: 50, step: 0.05, label: 'Height', unit: 'm' },
    depth: { min: 0.02, max: 50, step: 0.05, label: 'Depth', unit: 'm' },
    bevel: { min: 0.002, max: 2, step: 0.005, label: 'Bevel', unit: 'm' },
  },
  extruded_profile: {
    width: { min: 0.02, max: 50, step: 0.05, label: 'Profile Width', unit: 'm' },
    height: { min: 0.02, max: 50, step: 0.05, label: 'Profile Height', unit: 'm' },
    depth: { min: 0.01, max: 50, step: 0.05, label: 'Extrude Depth', unit: 'm' },
  },
  custom_mesh: {
    scaleX: { min: 0.05, max: 20, step: 0.05, label: 'Scale X' },
    scaleY: { min: 0.05, max: 20, step: 0.05, label: 'Scale Y' },
    scaleZ: { min: 0.05, max: 20, step: 0.05, label: 'Scale Z' },
  },
};

export function validateParametricParams(
  primitive: ParametricPrimitiveType,
  params: Record<string, number>
): string | null {
  const rules = PRIMITIVE_CONSTRAINTS[primitive] || {};
  for (const [k, rule] of Object.entries(rules)) {
    const val = params[k];
    if (val === undefined) continue;
    if (!Number.isFinite(val) || val < rule.min || val > rule.max) {
      return `Parameter '${rule.label}' must be between ${rule.min} and ${rule.max}.`;
    }
  }
  if (primitive === 'torus') {
    const maj = params.majorRadius ?? 0.4;
    const min = params.minorRadius ?? 0.1;
    if (min >= maj * 0.95) {
      return 'Torus minor radius must be smaller than major radius.';
    }
  }
  if (primitive === 'rounded_box') {
    const minDim = Math.min(params.width ?? 1, params.height ?? 1, params.depth ?? 1);
    const bev = params.bevel ?? 0.05;
    if (bev >= minDim * 0.45) {
      return 'Rounded box bevel must be less than 45% of the smallest dimension.';
    }
  }
  return null;
}

export function validateModifier(mod: ModifierInstance): string | null {
  const p = mod.params || {};
  switch (mod.type) {
    case 'bevel': {
      const w = Number(p.width ?? 0.03);
      const segs = Number(p.segments ?? 2);
      if (!Number.isFinite(w) || w <= 0 || w > 1.0) return 'Bevel width must be in (0, 1.0].';
      if (!Number.isFinite(segs) || segs < 1 || segs > 6) return 'Bevel segments must be between 1 and 6.';
      return null;
    }
    case 'mirror': {
      if (!['x', 'y', 'z'].includes(String(p.axis ?? 'x'))) return 'Mirror axis must be x, y, or z.';
      return null;
    }
    case 'array': {
      const count = Number(p.count ?? 2);
      if (!Number.isInteger(count) || count < 1 || count > 32) return 'Array count must be an integer between 1 and 32.';
      return null;
    }
    case 'subdivision': {
      const lvl = Number(p.level ?? 1);
      if (!Number.isInteger(lvl) || lvl < 1 || lvl > 3) return 'Subdivision level must be between 1 and 3.';
      return null;
    }
    default:
      return `Unsupported modifier type '${mod.type}'.`;
  }
}
