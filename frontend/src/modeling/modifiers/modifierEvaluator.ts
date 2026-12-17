import * as THREE from 'three';
import type {
  EvaluationSettings,
  ParametricComponentState,
  ParametricDependency,
} from './modifierTypes';
import { buildParametricGeometry } from './parametricPrimitives';
import { validateModifier } from './modifierValidation';
import { applyBevelModifier } from './modifiers/bevel';
import { applyMirrorModifier } from './modifiers/mirror';
import { applyArrayModifier } from './modifiers/array';
import { applySubdivisionModifier } from './modifiers/subdivision';

const geometryCache = new Map<string, THREE.BufferGeometry>();
const latestEvalToken = new Map<string, number>();

export function clearModifierCache(componentId?: string): void {
  if (!componentId) {
    geometryCache.clear();
    return;
  }
  for (const key of geometryCache.keys()) {
    if (key.startsWith(`${componentId}::`)) {
      geometryCache.delete(key);
    }
  }
}

export function computeStateCacheKey(state: ParametricComponentState): string {
  const activeMods = state.modifiers
    .filter((m) => m.enabled)
    .sort((a, b) => a.order - b.order)
    .map((m) => ({ type: m.type, params: m.params }));
  return `${state.componentId}::${state.primitive}::${JSON.stringify(state.parameters)}::${JSON.stringify(activeMods)}`;
}

export function resolveParametricDependencies(
  states: Record<string, ParametricComponentState>,
  changedComponentId: string
): Record<string, ParametricComponentState> {
  const source = states[changedComponentId];
  if (!source) return states;

  const updated = { ...states };
  const visited = new Set<string>([changedComponentId]);
  const queue: string[] = [changedComponentId];

  while (queue.length > 0) {
    const curId = queue.shift()!;
    const curState = updated[curId];
    if (!curState) continue;

    for (const [id, st] of Object.entries(updated)) {
      const deps: ParametricDependency[] = st.dependencies || [];
      let changed = false;
      const nextParams = { ...st.parameters };
      for (const dep of deps) {
        if (dep.sourceComponentId === curId && dep.targetComponentId === id) {
          const srcVal = curState.parameters[dep.sourceParam];
          if (Number.isFinite(srcVal)) {
            nextParams[dep.targetParam] = Number((srcVal * dep.scale + dep.offset).toFixed(4));
            changed = true;
          }
        }
      }
      if (changed) {
        updated[id] = { ...st, parameters: nextParams, dirty: true };
        if (!visited.has(id)) {
          visited.add(id);
          queue.push(id);
        }
      }
    }
  }
  return updated;
}

export async function evaluateParametricComponent(
  state: ParametricComponentState,
  originalCustomGeometry?: THREE.BufferGeometry,
  evalSettings: EvaluationSettings = { debounceMs: 180, maxSubdivTris: 60_000 }
): Promise<{ geometry: THREE.BufferGeometry; fromCache: boolean; cancelled: boolean }> {
  const token = (latestEvalToken.get(state.componentId) ?? 0) + 1;
  latestEvalToken.set(state.componentId, token);

  const cacheKey = computeStateCacheKey(state);
  const cached = geometryCache.get(cacheKey);
  if (cached) {
    return { geometry: cached.clone(), fromCache: true, cancelled: false };
  }

  let geo: THREE.BufferGeometry;
  if (state.primitive === 'custom_mesh' && originalCustomGeometry) {
    geo = originalCustomGeometry.clone();
    const sx = state.parameters.scaleX ?? 1;
    const sy = state.parameters.scaleY ?? 1;
    const sz = state.parameters.scaleZ ?? 1;
    if (sx !== 1 || sy !== 1 || sz !== 1) {
      geo.scale(sx, sy, sz);
    }
  } else {
    geo = buildParametricGeometry(state.primitive, state.parameters);
  }

  const ordered = [...state.modifiers].sort((a, b) => a.order - b.order);
  for (const mod of ordered) {
    if (!mod.enabled) continue;
    const err = validateModifier(mod);
    if (err) {
      throw new Error(`${mod.name}: ${err}`);
    }
    if (latestEvalToken.get(state.componentId) !== token) {
      return { geometry: geo, fromCache: false, cancelled: true };
    }
    if (mod.type === 'bevel') {
      geo = await applyBevelModifier(geo, mod.params as any);
    } else if (mod.type === 'mirror') {
      geo = applyMirrorModifier(geo, mod.params as any);
    } else if (mod.type === 'array') {
      geo = applyArrayModifier(geo, mod.params as any);
    } else if (mod.type === 'subdivision') {
      geo = applySubdivisionModifier(geo, { ...(mod.params as any), maxTriangles: evalSettings.maxSubdivTris });
    }
  }

  if (latestEvalToken.get(state.componentId) !== token) {
    return { geometry: geo, fromCache: false, cancelled: true };
  }

  geometryCache.set(cacheKey, geo.clone());
  return { geometry: geo, fromCache: false, cancelled: false };
}
