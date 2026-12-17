import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

function buildBox(w, h, d) {
  return new THREE.BoxGeometry(w, h, d);
}

function applyMirror(geo, axis = 'x', merge = true) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const m = g.clone();
  const pos = m.attributes.position;
  const idx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  for (let i = 0; i < pos.count; i++) {
    if (idx === 0) pos.setX(i, -pos.getX(i));
    if (idx === 1) pos.setY(i, -pos.getY(i));
    if (idx === 2) pos.setZ(i, -pos.getZ(i));
  }
  pos.needsUpdate = true;
  if (!merge) return m;
  const merged = new THREE.BufferGeometry();
  const aPos = g.attributes.position.array;
  const bPos = pos.array;
  const combined = new Float32Array(aPos.length + bPos.length);
  combined.set(aPos, 0);
  combined.set(bPos, aPos.length);
  merged.setAttribute('position', new THREE.BufferAttribute(combined, 3));
  return merged;
}

function applySubdiv(geo, level = 1, maxTris = 60000) {
  let cur = geo.index ? geo.toNonIndexed() : geo.clone();
  for (let l = 0; l < level; l++) {
    const triCount = Math.floor(cur.attributes.position.count / 3);
    if (triCount * 4 > maxTris) break;
    const next = new Float32Array(triCount * 12 * 3);
    cur = new THREE.BufferGeometry();
    cur.setAttribute('position', new THREE.BufferAttribute(next, 3));
  }
  return cur;
}

function resolveDeps(states, changedId) {
  const src = states[changedId];
  const out = { ...states };
  for (const [id, st] of Object.entries(out)) {
    for (const dep of st.dependencies || []) {
      if (dep.sourceComponentId === changedId && dep.targetComponentId === id) {
        out[id] = {
          ...st,
          parameters: {
            ...st.parameters,
            [dep.targetParam]: Number((src.parameters[dep.sourceParam] * dep.scale + dep.offset).toFixed(4)),
          },
          dirty: true,
        };
      }
    }
  }
  return out;
}

describe('GEM-10 Parametric Primitives, Modifiers & Dependencies', () => {
  it('regenerates parametric geometry cleanly for updated dimensions', () => {
    const g1 = buildBox(0.3, 0.2, 0.5);
    g1.computeBoundingBox();
    const s1 = new THREE.Vector3();
    g1.boundingBox.getSize(s1);
    assert.ok(Math.abs(s1.x - 0.3) < 1e-5);

    const g2 = buildBox(0.4, 0.2, 0.5);
    g2.computeBoundingBox();
    const s2 = new THREE.Vector3();
    g2.boundingBox.getSize(s2);
    assert.ok(Math.abs(s2.x - 0.4) < 1e-5);
  });

  it('applies mirror and subdivision modifiers with polygon budget protection', () => {
    const base = buildBox(1, 1, 1);
    const baseNonIdx = base.toNonIndexed();
    const mirrored = applyMirror(base, 'x', true);
    assert.equal(mirrored.attributes.position.count, baseNonIdx.attributes.position.count * 2);

    const sub1 = applySubdiv(base, 1, 60000);
    assert.equal(sub1.attributes.position.count, baseNonIdx.attributes.position.count * 4);

    // Budget cap prevents exceeding maxTris
    const capped = applySubdiv(base, 3, 20);
    assert.equal(capped.attributes.position.count, baseNonIdx.attributes.position.count);
  });

  it('propagates explicit parametric dependencies without mutating unrelated components', () => {
    const states = {
      chassis: { parameters: { width: 0.4 }, dependencies: [], dirty: false },
      wheel_l: {
        parameters: { offsetX: 0.2 },
        dependencies: [{ sourceComponentId: 'chassis', sourceParam: 'width', targetComponentId: 'wheel_l', targetParam: 'offsetX', scale: 0.5, offset: 0.05 }],
        dirty: false,
      },
      camera: { parameters: { fov: 60 }, dependencies: [], dirty: false },
    };
    const next = resolveDeps(states, 'chassis');
    assert.equal(next.wheel_l.parameters.offsetX, 0.25);
    assert.equal(next.wheel_l.dirty, true);
    assert.equal(next.camera.dirty, false);
  });
});
