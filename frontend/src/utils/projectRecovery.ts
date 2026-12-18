import type { SceneHierarchyNode } from '../types';

export const RECOVERY_STORAGE_KEY = 'polygen_recovery_session_v1';

export interface RecoverySnapshot {
  projectId: string | null;
  name: string;
  prompt: string | null;
  savedAt: string;
  hierarchy: SceneHierarchyNode | null;
  sceneGlbBase64: string | null;
  parametricComponents?: Record<string, any>;
  sketches?: Record<string, any>;
  featureHistory?: any[];
  materials?: Record<string, any>;
  materialAssignments?: Record<string, any>;
  renderSettings?: Record<string, any>;
}

export function saveRecoverySnapshot(snapshot: RecoverySnapshot): boolean {
  try {
    if (snapshot.sceneGlbBase64 && snapshot.sceneGlbBase64.length > 4_000_000) {
      // Avoid exceeding localStorage quota for oversized meshes; persist metadata + hierarchy
      const slim = { ...snapshot, sceneGlbBase64: null };
      localStorage.setItem(RECOVERY_STORAGE_KEY, JSON.stringify(slim));
      return true;
    }
    localStorage.setItem(RECOVERY_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function loadRecoverySnapshot(): RecoverySnapshot | null {
  try {
    const raw = localStorage.getItem(RECOVERY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.name) return null;
    return parsed as RecoverySnapshot;
  } catch {
    return null;
  }
}

export function clearRecoverySnapshot(): void {
  try {
    localStorage.removeItem(RECOVERY_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
