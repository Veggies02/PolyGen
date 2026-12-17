import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import * as THREE from 'three';

const TMP_OUT = path.join(process.cwd(), 'node_modules/.cache/gem12_ts_test');

// Compile actual frontend/src/materials/*.ts once so tests exercise real production code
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
    'src/materials/materialTypes.ts',
    'src/materials/materialRegistry.ts',
    'src/materials/materialValidation.ts',
    'src/materials/materialNode.ts',
    'src/materials/materialGraph.ts',
    'src/materials/proceduralTextures.ts',
    'src/materials/materialEvaluator.ts',
    'src/materials/materialPresets.ts',
    'src/materials/materialSerialization.ts',
    'src/materials/materialCompiler.ts',
  ],
  { cwd: process.cwd(), stdio: 'pipe' }
);
fs.writeFileSync(path.join(TMP_OUT, 'package.json'), '{"type":"commonjs"}');

const req = createRequire(import.meta.url);
const mod = (rel) => req(path.join(TMP_OUT, rel));

const {
  createDefaultMaterialGraph,
  addNodeToGraph,
  connectSocketsInGraph,
  removeNodeFromGraph,
  getDownstreamNodeIds,
} = mod('materialGraph.js');
const { createMaterialNode } = mod('materialNode.js');
const { validateMaterialGraph } = mod('materialValidation.js');
const { MaterialGraphEvaluator } = mod('materialEvaluator.js');
const {
  generateProceduralPixelBuffer,
  clearProceduralTextureCache,
} = mod('proceduralTextures.js');
const { MATERIAL_PRESETS } = mod('materialPresets.js');
const { serializeMaterialsState, deserializeMaterialsState } = mod('materialSerialization.js');
const { compileToThreeMaterial } = mod('materialCompiler.js');

describe('GEM-12 Production Material Graph, Evaluator, Textures, Presets & Persistence', () => {
  it('validates socket compatibility, rejects cycles, and computes topological order', () => {
    let g = createDefaultMaterialGraph('Test Mat', 'mat_1');
    const math = createMaterialNode('op_math', { x: 40, y: 80 }, { id: 'n_math' });
    g = addNodeToGraph(g, math);
    const bsdf = g.nodes.find((n) => n.type === 'shader_principled_bsdf');
    const out = g.nodes.find((n) => n.type === 'shader_material_output');

    const bad = connectSocketsInGraph(g, bsdf.id, 'bsdf', math.id, 'a');
    assert.ok(bad.error, 'Should reject shader -> float connection');

    const ok = connectSocketsInGraph(g, math.id, 'value', bsdf.id, 'roughness');
    assert.equal(ok.error, undefined);
    g = ok.graph;

    const val = validateMaterialGraph(g);
    assert.equal(val.valid, true);
    assert.equal(val.hasCycle, false);
    assert.ok(val.topologicalOrder.indexOf(math.id) < val.topologicalOrder.indexOf(bsdf.id));
    assert.ok(val.topologicalOrder.indexOf(bsdf.id) < val.topologicalOrder.indexOf(out.id));

    // Force a cycle with valid sockets (math -> math2 -> math) and confirm detection
    const math2 = createMaterialNode('op_math', { x: 80, y: 120 }, { id: 'n_math2' });
    const g2 = addNodeToGraph(g, math2);
    const cyclic = {
      ...g2,
      connections: [
        ...g2.connections,
        { id: 'c_m12', fromNodeId: math.id, fromSocketId: 'value', toNodeId: math2.id, toSocketId: 'a' },
        { id: 'c_m21', fromNodeId: math2.id, fromSocketId: 'value', toNodeId: math.id, toSocketId: 'a' },
      ],
    };
    const cycVal = validateMaterialGraph(cyclic);
    assert.equal(cycVal.hasCycle, true);
    assert.equal(cycVal.valid, false);
  });

  it('evaluates procedural graph with caching and downstream dirty propagation', () => {
    const evaluator = new MaterialGraphEvaluator();
    let g = createDefaultMaterialGraph('Noise Metal', 'mat_noise');
    const noise = createMaterialNode('tex_noise', { x: 40, y: 80 }, { id: 'n_noise' });
    const ramp = createMaterialNode('op_color_ramp', { x: 180, y: 80 }, { id: 'n_ramp' });
    g = addNodeToGraph(addNodeToGraph(g, noise), ramp);
    const bsdf = g.nodes.find((n) => n.type === 'shader_principled_bsdf');

    g = connectSocketsInGraph(g, noise.id, 'fac', ramp.id, 'fac').graph;
    g = connectSocketsInGraph(g, ramp.id, 'color', bsdf.id, 'baseColor').graph;

    const res1 = evaluator.evaluate(g, 64);
    assert.equal(res1.valid, true);
    assert.ok(res1.maps.baseColor, 'Should propagate procedural texture descriptor');
    assert.equal(res1.cacheHits, 0);

    // Re-evaluating unchanged graph hits cache for all nodes
    const res2 = evaluator.evaluate(g, 64);
    assert.equal(res2.cacheHits, g.nodes.length);

    const downstream = getDownstreamNodeIds(g, noise.id);
    assert.equal(downstream.has(ramp.id), true);
    assert.equal(downstream.has(bsdf.id), true);

    // Removing noise node cleanly cleans up connections
    const pruned = removeNodeFromGraph(g, noise.id);
    assert.equal(pruned.connections.some((c) => c.fromNodeId === noise.id), false);
  });

  it('generates deterministic procedural textures and hits LRU buffer cache', () => {
    clearProceduralTextureCache();
    const desc = {
      cacheKey: 'noise_test_64',
      kind: 'noise',
      width: 64,
      height: 64,
      params: { scale: 5, detail: 3, roughness: 0.5, distortion: 0.1, seed: 42 },
    };
    const first = generateProceduralPixelBuffer(desc);
    const second = generateProceduralPixelBuffer(desc);
    assert.equal(first.cacheHit, false);
    assert.equal(second.cacheHit, true);
    assert.deepEqual(first.buffer.data, second.buffer.data);
  });

  it('validates, evaluates, and compiles all 10 editable material presets into Three.js materials', () => {
    assert.equal(MATERIAL_PRESETS.length, 10);
    const evaluator = new MaterialGraphEvaluator();
    for (const preset of MATERIAL_PRESETS) {
      const graph = preset.buildGraph(`mat_${preset.id}`);
      const val = validateMaterialGraph(graph);
      assert.equal(val.valid, true, `Preset ${preset.name} should be valid`);
      const ev = evaluator.evaluate(graph, 64);
      assert.equal(ev.valid, true, `Preset ${preset.name} should evaluate`);
      const threeMat = compileToThreeMaterial(ev);
      assert.ok(threeMat instanceof THREE.MeshStandardMaterial);
      if (preset.id === 'preset_glass') {
        assert.equal(threeMat.transparent, true);
        assert.ok(threeMat.opacity < 0.5);
      }
    }
  });

  it('serializes and sanitizes material graphs & assignments for .polygen persistence', () => {
    const g = MATERIAL_PRESETS[0].buildGraph('mat_brushed');
    const payload = serializeMaterialsState(
      { [g.id]: g },
      { byNodeId: { mesh_1: g.id, missing_node: 'nonexistent' } },
      g.id
    );
    const restored = deserializeMaterialsState(JSON.parse(JSON.stringify(payload)));
    assert.ok(restored.materials[g.id]);
    assert.equal(restored.assignments.byNodeId.mesh_1, g.id);
    assert.equal(restored.assignments.byNodeId.missing_node, undefined);
  });
});
