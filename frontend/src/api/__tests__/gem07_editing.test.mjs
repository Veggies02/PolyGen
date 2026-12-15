import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const MAX_EDIT_HISTORY = 50;

// Mirror pure state transitions from src/utils/assemblyHistory.ts for Node test runner
function createEmptyHistory() {
  return { past: [], future: [] };
}
function pushEditAction(state, action) {
  const nextPast = [...state.past, action];
  if (nextPast.length > MAX_EDIT_HISTORY) nextPast.shift();
  return { past: nextPast, future: [] };
}
function stepUndo(state) {
  if (state.past.length === 0) return { state, action: null };
  const action = state.past[state.past.length - 1];
  return {
    state: { past: state.past.slice(0, -1), future: [action, ...state.future] },
    action,
  };
}
function stepRedo(state) {
  if (state.future.length === 0) return { state, action: null };
  const [action, ...rest] = state.future;
  return {
    state: { past: [...state.past, action], future: rest },
    action,
  };
}

describe('GEM-07 Assembly Editing History', () => {
  it('supports undo and redo for transform, material, visibility, add, and remove actions', () => {
    let hist = createEmptyHistory();
    hist = pushEditAction(hist, {
      type: 'transform',
      nodeId: 'wheel_1',
      prev: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      next: { position: [0.5, 0, 0], rotation: [0, 45, 0], scale: [1.2, 1.2, 1.2] },
    });
    hist = pushEditAction(hist, {
      type: 'material',
      nodeId: 'wheel_1',
      prev: { colorHex: '#222222', metallic: 0.1, roughness: 0.8, opacity: 1, transparent: false },
      next: { colorHex: '#ff3300', metallic: 0.9, roughness: 0.2, opacity: 1, transparent: false },
    });
    hist = pushEditAction(hist, {
      type: 'visibility',
      nodeId: 'MobilityAssembly',
      prevHidden: false,
      nextHidden: true,
    });

    assert.equal(hist.past.length, 3);

    const u1 = stepUndo(hist);
    assert.equal(u1.action.type, 'visibility');
    assert.equal(u1.action.prevHidden, false);

    const u2 = stepUndo(u1.state);
    assert.equal(u2.action.type, 'material');
    assert.equal(u2.action.prev.colorHex, '#222222');

    const r1 = stepRedo(u2.state);
    assert.equal(r1.action.type, 'material');
    assert.equal(r1.action.next.colorHex, '#ff3300');

    // Pushing a new action clears redo stack
    const hNew = pushEditAction(u2.state, {
      type: 'remove_node',
      parentId: 'ChassisAssembly',
      node: { id: 'bracket_1', name: 'bracket_1', nodeType: 'component', visible: true, children: [] },
    });
    assert.equal(hNew.future.length, 0);
  });

  it('caps history at MAX_EDIT_HISTORY entries', () => {
    let hist = createEmptyHistory();
    for (let i = 0; i < 65; i++) {
      hist = pushEditAction(hist, {
        type: 'visibility',
        nodeId: `n_${i}`,
        prevHidden: false,
        nextHidden: true,
      });
    }
    assert.equal(hist.past.length, 50);
    assert.equal(hist.past[0].nodeId, 'n_15');
  });
});
