import { createDefaultMaterialGraph } from './materialGraph';
import { getNodeDef } from './materialRegistry';
import type {
  MaterialAssignmentMap,
  MaterialConnection,
  MaterialGraph,
  MaterialGroup,
  MaterialNodeInstance,
} from './materialTypes';

export interface SerializedMaterialsPayload {
  schemaVersion: number;
  materials: Record<string, MaterialGraph>;
  assignments: MaterialAssignmentMap;
  activeMaterialId?: string | null;
}

export function serializeMaterialsState(
  materials: Record<string, MaterialGraph>,
  assignments: MaterialAssignmentMap,
  activeMaterialId?: string | null
): SerializedMaterialsPayload {
  return {
    schemaVersion: 1,
    materials,
    assignments: {
      byNodeId: { ...(assignments?.byNodeId || {}) },
    },
    activeMaterialId: activeMaterialId ?? null,
  };
}

export function sanitizeMaterialGraph(raw: any): MaterialGraph | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  if (!id) return null;

  const nodesRaw = Array.isArray(raw.nodes) ? raw.nodes : [];
  const nodes: MaterialNodeInstance[] = [];
  const validNodeIds = new Set<string>();

  for (const n of nodesRaw) {
    if (!n || typeof n !== 'object' || typeof n.id !== 'string' || typeof n.type !== 'string') {
      continue;
    }
    if (!getNodeDef(n.type)) continue;
    const pos =
      n.position && typeof n.position.x === 'number' && typeof n.position.y === 'number'
        ? { x: n.position.x, y: n.position.y }
        : { x: 100, y: 100 };
    nodes.push({
      id: n.id,
      type: n.type,
      label: typeof n.label === 'string' ? n.label : undefined,
      position: pos,
      inputs: n.inputs && typeof n.inputs === 'object' ? { ...n.inputs } : {},
      params: n.params && typeof n.params === 'object' ? { ...n.params } : {},
      groupId: typeof n.groupId === 'string' ? n.groupId : null,
    });
    validNodeIds.add(n.id);
  }

  if (nodes.length === 0) {
    return createDefaultMaterialGraph(typeof raw.name === 'string' ? raw.name : 'Material', id);
  }

  const connsRaw = Array.isArray(raw.connections) ? raw.connections : [];
  const connections: MaterialConnection[] = [];
  for (const c of connsRaw) {
    if (
      !c ||
      typeof c !== 'object' ||
      typeof c.id !== 'string' ||
      !validNodeIds.has(c.fromNodeId) ||
      !validNodeIds.has(c.toNodeId) ||
      typeof c.fromSocketId !== 'string' ||
      typeof c.toSocketId !== 'string'
    ) {
      continue;
    }
    connections.push({
      id: c.id,
      fromNodeId: c.fromNodeId,
      fromSocketId: c.fromSocketId,
      toNodeId: c.toNodeId,
      toSocketId: c.toSocketId,
    });
  }

  const groupsRaw = Array.isArray(raw.groups) ? raw.groups : [];
  const groups: MaterialGroup[] = groupsRaw
    .filter((g: any) => g && typeof g.id === 'string' && typeof g.name === 'string')
    .map((g: any) => ({
      id: g.id,
      name: g.name,
      color: typeof g.color === 'string' ? g.color : '#334155',
      nodeIds: Array.isArray(g.nodeIds) ? g.nodeIds.filter((nid: any) => validNodeIds.has(nid)) : [],
    }));

  return {
    id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Material',
    nodes,
    connections,
    groups,
    previewSettings: {
      shape: raw.previewSettings?.shape === 'cube' || raw.previewSettings?.shape === 'cylinder'
        ? raw.previewSettings.shape
        : 'sphere',
      resolution:
        typeof raw.previewSettings?.resolution === 'number' && raw.previewSettings.resolution >= 32
          ? raw.previewSettings.resolution
          : 256,
    },
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}

export function deserializeMaterialsState(raw: any): SerializedMaterialsPayload {
  if (!raw || typeof raw !== 'object') {
    return { schemaVersion: 1, materials: {}, assignments: { byNodeId: {} }, activeMaterialId: null };
  }
  const materials: Record<string, MaterialGraph> = {};
  const rawMats = raw.materials && typeof raw.materials === 'object' ? raw.materials : {};
  for (const [k, v] of Object.entries(rawMats)) {
    const clean = sanitizeMaterialGraph(v);
    if (clean) materials[k] = clean;
  }

  const rawAssign = raw.assignments?.byNodeId && typeof raw.assignments.byNodeId === 'object'
    ? raw.assignments.byNodeId
    : {};
  const byNodeId: Record<string, string> = {};
  for (const [nodeId, matId] of Object.entries(rawAssign)) {
    if (typeof matId === 'string' && materials[matId]) {
      byNodeId[nodeId] = matId;
    }
  }

  return {
    schemaVersion: 1,
    materials,
    assignments: { byNodeId },
    activeMaterialId:
      typeof raw.activeMaterialId === 'string' && materials[raw.activeMaterialId]
        ? raw.activeMaterialId
        : Object.keys(materials)[0] || null,
  };
}
