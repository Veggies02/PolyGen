import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import * as THREE from 'three';

const TMP_OUT = path.join(process.cwd(), 'node_modules/.cache/gem13_ts_test');

execFileSync(
  'npx',
  [
    'tsc',
    '--ignoreConfig',
    '--outDir',
    TMP_OUT,
    '--module',
    'commonjs',
    '--target',
    'ES2022',
    '--skipLibCheck',
    '--esModuleInterop',
    'src/rendering/renderTypes.ts',
    'src/rendering/renderPresets.ts',
    'src/rendering/lightingManager.ts',
    'src/rendering/postProcessingManager.ts',
    'src/rendering/renderEngine.ts',
    'src/rendering/renderSerialization.ts',
  ],
  { cwd: process.cwd(), stdio: 'pipe' }
);
fs.writeFileSync(path.join(TMP_OUT, 'package.json'), '{"type":"commonjs"}');

const req = createRequire(import.meta.url);
const mod = (rel) => req(path.join(TMP_OUT, rel));

const { RENDER_PRESETS, getDefaultRenderConfig, cloneRenderConfig } = mod('renderPresets.js');
const {
  getShadowMapResolution,
  createLightConfig,
  duplicateLightConfig,
  syncLightsToGroup,
} = mod('lightingManager.js');
const { mapToneMappingMode, ColorGradeVignetteShader } = mod('postProcessingManager.js');
const { renderHighQualityImage } = mod('renderEngine.js');
const { serializeRenderConfig, deserializeRenderConfig } = mod('renderSerialization.js');

describe('GEM-13 Rendering Presets, Lighting, Post-Processing, Cancellation & Persistence', () => {
  it('provides all 5 complete rendering presets with distinct configurations', () => {
    assert.equal(RENDER_PRESETS.length, 5);
    const ids = RENDER_PRESETS.map((p) => p.id);
    assert.deepEqual(ids, [
      'studio_product',
      'luxury_product',
      'outdoor',
      'cinematic',
      'technical_cad',
    ]);
    for (const preset of RENDER_PRESETS) {
      assert.ok(preset.config.lights.length >= 2);
      assert.ok(preset.config.camera.fov > 0);
      assert.ok(preset.config.output.width >= 1024);
    }
  });

  it('creates, duplicates, and syncs Three.js lights with shadow quality resolution', () => {
    assert.equal(getShadowMapResolution('low'), 512);
    assert.equal(getShadowMapResolution('medium'), 1024);
    assert.equal(getShadowMapResolution('high'), 2048);
    assert.equal(getShadowMapResolution('ultra'), 4096);

    const spot = createLightConfig('spot', 1);
    const dup = duplicateLightConfig(spot);
    assert.notEqual(spot.id, dup.id);

    const group = new THREE.Group();
    const cfg = getDefaultRenderConfig();
    syncLightsToGroup(group, [...cfg.lights, spot, dup], cfg.shadowsAO);
    assert.equal(group.children.length, cfg.lights.filter((l) => l.enabled).length + 2);

    // Re-sync with empty list disposes & clears lights cleanly
    syncLightsToGroup(group, [], cfg.shadowsAO);
    assert.equal(group.children.length, 0);
  });

  it('maps tone mapping modes and exposes color-grading/vignette shader uniforms', () => {
    assert.equal(mapToneMappingMode('aces'), THREE.ACESFilmicToneMapping);
    assert.equal(mapToneMappingMode('neutral'), THREE.NeutralToneMapping);
    assert.equal(mapToneMappingMode('reinhard'), THREE.ReinhardToneMapping);
    assert.equal(mapToneMappingMode('none'), THREE.NoToneMapping);
    assert.ok('uSaturation' in ColorGradeVignetteShader.uniforms);
    assert.ok('uVignetteDarkness' in ColorGradeVignetteShader.uniforms);
  });

  it('serializes and deserializes render configurations with backward-compatible defaults', () => {
    const cfg = cloneRenderConfig(RENDER_PRESETS[3].config); // cinematic
    cfg.camera.fov = 28;
    cfg.output.width = 2560;
    const raw = serializeRenderConfig(cfg);
    const restored = deserializeRenderConfig(JSON.parse(JSON.stringify(raw)));
    assert.equal(restored.activePresetId, 'cinematic');
    assert.equal(restored.camera.fov, 28);
    assert.equal(restored.output.width, 2560);

    // Legacy null/empty manifest falls back to default config cleanly
    const fallback = deserializeRenderConfig(null);
    assert.equal(fallback.activePresetId, 'studio_product');
  });

  it('supports pre-aborted render cancellation cleanly', async () => {
    const ac = new AbortController();
    ac.abort();
    const res = await renderHighQualityImage(
      {},
      new THREE.Scene(),
      new THREE.PerspectiveCamera(),
      getDefaultRenderConfig(),
      undefined,
      ac.signal
    );
    assert.equal(res.status, 'cancelled');
  });
});
