import { getDefaultRenderConfig } from './renderPresets';
import type { SceneRenderConfig } from './renderTypes';

export function serializeRenderConfig(config: SceneRenderConfig): Record<string, any> {
  return {
    schemaVersion: 1,
    ...JSON.parse(JSON.stringify(config)),
  };
}

export function deserializeRenderConfig(raw: any): SceneRenderConfig {
  const def = getDefaultRenderConfig();
  if (!raw || typeof raw !== 'object') return def;

  return {
    activePresetId: raw.activePresetId || def.activePresetId,
    lights: Array.isArray(raw.lights) && raw.lights.length > 0 ? raw.lights : def.lights,
    environment: { ...def.environment, ...(raw.environment || {}) },
    shadowsAO: { ...def.shadowsAO, ...(raw.shadowsAO || {}) },
    camera: { ...def.camera, ...(raw.camera || {}) },
    backgroundGround: { ...def.backgroundGround, ...(raw.backgroundGround || {}) },
    postProcessing: { ...def.postProcessing, ...(raw.postProcessing || {}) },
    output: { ...def.output, ...(raw.output || {}) },
  };
}
