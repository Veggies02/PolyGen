import type { MaterialEditProps, SceneHierarchyNode, TransformData } from '../types';

export const MAX_EDIT_HISTORY = 50;

export type EditAction =
  | { type: 'transform'; nodeId: string; prev: TransformData; next: TransformData }
  | { type: 'material'; nodeId: string; prev: MaterialEditProps; next: MaterialEditProps; applyToSubtree?: boolean }
  | { type: 'visibility'; nodeId: string; prevHidden: boolean; nextHidden: boolean }
  | { type: 'add_node'; parentId: string | null; nodeId: string; nodeName: string }
  | { type: 'remove_node'; parentId: string | null; node: SceneHierarchyNode }
  | { type: 'replace_geometry'; nodeId: string; prevGeoKey: string; nextGeoKey: string };

export interface EditHistoryState {
  past: EditAction[];
  future: EditAction[];
}

export function createEmptyHistory(): EditHistoryState {
  return { past: [], future: [] };
}

export function pushEditAction(state: EditHistoryState, action: EditAction): EditHistoryState {
  const nextPast = [...state.past, action];
  if (nextPast.length > MAX_EDIT_HISTORY) {
    nextPast.shift();
  }
  return { past: nextPast, future: [] };
}

export function stepUndo(state: EditHistoryState): { state: EditHistoryState; action: EditAction | null } {
  if (state.past.length === 0) {
    return { state, action: null };
  }
  const action = state.past[state.past.length - 1];
  return {
    state: {
      past: state.past.slice(0, -1),
      future: [action, ...state.future],
    },
    action,
  };
}

export function stepRedo(state: EditHistoryState): { state: EditHistoryState; action: EditAction | null } {
  if (state.future.length === 0) {
    return { state, action: null };
  }
  const [action, ...rest] = state.future;
  return {
    state: {
      past: [...state.past, action],
      future: rest,
    },
    action,
  };
}
