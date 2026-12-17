import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const RECOVERY_KEY = 'polygen_recovery_session_v1';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

function saveRecoverySnapshot(storage, snapshot) {
  if (snapshot.sceneGlbBase64 && snapshot.sceneGlbBase64.length > 4_000_000) {
    storage.setItem(RECOVERY_KEY, JSON.stringify({ ...snapshot, sceneGlbBase64: null }));
    return true;
  }
  storage.setItem(RECOVERY_KEY, JSON.stringify(snapshot));
  return true;
}

function loadRecoverySnapshot(storage) {
  const raw = storage.getItem(RECOVERY_KEY);
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  return parsed && parsed.name ? parsed : null;
}

describe('GEM-09 Autosave & Crash Recovery Helpers', () => {
  it('saves, loads, and clears recovery snapshots cleanly', () => {
    const storage = createMemoryStorage();
    saveRecoverySnapshot(storage, {
      projectId: 'proj_123',
      name: 'Robot Recovery',
      prompt: 'industrial robot',
      savedAt: '2026-12-14T09:00:00Z',
      hierarchy: { id: 'root', name: 'Root', nodeType: 'assembly', visible: true, children: [] },
      sceneGlbBase64: 'Z2xURg==',
    });
    const loaded = loadRecoverySnapshot(storage);
    assert.equal(loaded.projectId, 'proj_123');
    assert.equal(loaded.sceneGlbBase64, 'Z2xURg==');
    storage.removeItem(RECOVERY_KEY);
    assert.equal(loadRecoverySnapshot(storage), null);
  });

  it('strips oversized GLB payloads (>4MB) while preserving recovery metadata', () => {
    const storage = createMemoryStorage();
    const huge = 'A'.repeat(4_100_000);
    saveRecoverySnapshot(storage, {
      projectId: null,
      name: 'Big Scene',
      prompt: null,
      savedAt: '2026-12-14T09:00:00Z',
      hierarchy: null,
      sceneGlbBase64: huge,
    });
    const loaded = loadRecoverySnapshot(storage);
    assert.equal(loaded.name, 'Big Scene');
    assert.equal(loaded.sceneGlbBase64, null);
  });
});
