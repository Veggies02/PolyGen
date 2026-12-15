import type { FeatureRecord } from './featureTypes';
import type { SketchDocument } from '../sketches/sketchTypes';

export function validateFeatureReferences(
  features: FeatureRecord[],
  sketches: Record<string, SketchDocument>
): FeatureRecord[] {
  const existingFeatureIds = new Set(features.map((f) => f.id));
  return features.map((f) => {
    if (f.suppressed) {
      return { ...f, status: 'suppressed', errorMessage: null };
    }
    if (f.sketchId && !sketches[f.sketchId]) {
      return { ...f, status: 'broken_ref', errorMessage: `Missing sketch '${f.sketchId}'.` };
    }
    const missingDep = f.dependencies.find((d) => !existingFeatureIds.has(d));
    if (missingDep) {
      return { ...f, status: 'broken_ref', errorMessage: `Missing dependency '${missingDep}'.` };
    }
    return { ...f, status: f.status === 'broken_ref' ? 'dirty' : f.status, errorMessage: null };
  });
}

export function toggleFeatureSuppression(features: FeatureRecord[], featureId: string): FeatureRecord[] {
  return features.map((f) =>
    f.id === featureId
      ? { ...f, suppressed: !f.suppressed, status: !f.suppressed ? 'suppressed' : 'dirty' }
      : f
  );
}

export function updateFeatureParams(
  features: FeatureRecord[],
  featureId: string,
  params: Record<string, any>
): FeatureRecord[] {
  const dirtyIds = new Set<string>([featureId]);
  // Propagate dirty state to downstream dependent features in order
  for (const f of features) {
    if (f.dependencies.some((d) => dirtyIds.has(d))) {
      dirtyIds.add(f.id);
    }
  }
  return features.map((f) => {
    if (f.id === featureId) {
      return { ...f, params: { ...f.params, ...params }, status: f.suppressed ? 'suppressed' : 'dirty' };
    }
    if (dirtyIds.has(f.id) && !f.suppressed) {
      return { ...f, status: 'dirty' };
    }
    return f;
  });
}
