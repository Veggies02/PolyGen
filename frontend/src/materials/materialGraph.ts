import { createMaterialNode, generateStableId } from './materialNode';
import type {
  MaterialConnection,
  MaterialGraph,
  MaterialGroup,
  MaterialNodeInstance,
} from './materialTypes';
import { validateConnectionCandidate } from './materialValidation';

export function createDefaultMaterialGraph(
  name = 'Standard PBR Material',
  id?: string,
  baseColorHex = '#9aa0a8',
  metallic = 0.15,
  roughness = 0.45
): MaterialGraph {
  const bsdf = createMaterialNode('shader_principled_bsdf', { x: 240, y: 140 }, {
    id: generateStableId('bsdf'),
    inputs: {
      baseColor: baseColorHex,
      metallic,
      roughness,
      ior: 1.45,
      alpha: 1.0,
      ao: 1.0,
      normal: [0, 0, 1],
      emission: '#000000',
      emissionStrength: 0.0,
    },
  });
  const output = createMaterialNode('shader_material_output', { x: 560, y: 170 }, {
    id: generateStableId('out'),
  });

  return {
    id: id || generateStableId('mat'),
    name,
    nodes: [bsdf, output],
    connections: [
      {
        id: generateStableId('conn'),
        fromNodeId: bsdf.id,
        fromSocketId: 'bsdf',
        toNodeId: output.id,
        toSocketId: 'surface',
      },
    ],
    groups: [],
    previewSettings: { shape: 'sphere', resolution: 256 },
    updatedAt: new Date().toISOString(),
  };
}

export function addNodeToGraph(
  graph: MaterialGraph,
  node: MaterialNodeInstance
): MaterialGraph {
  return {
    ...graph,
    nodes: [...graph.nodes, node],
    updatedAt: new Date().toISOString(),
  };
}

export function removeNodeFromGraph(
  graph: MaterialGraph,
  nodeId: string
): MaterialGraph {
  return {
    ...graph,
    nodes: graph.nodes.filter((n) => n.id !== nodeId),
    connections: graph.connections.filter(
      (c) => c.fromNodeId !== nodeId && c.toNodeId !== nodeId
    ),
    groups: graph.groups.map((g) => ({
      ...g,
      nodeIds: g.nodeIds.filter((id) => id !== nodeId),
    })),
    updatedAt: new Date().toISOString(),
  };
}

export function moveNodeInGraph(
  graph: MaterialGraph,
  nodeId: string,
  position: { x: number; y: number }
): MaterialGraph {
  return {
    ...graph,
    nodes: graph.nodes.map((n) =>
      n.id === nodeId ? { ...n, position: { x: Math.round(position.x), y: Math.round(position.y) } } : n
    ),
  };
}

export function updateNodeInputValue(
  graph: MaterialGraph,
  nodeId: string,
  socketId: string,
  value: number | [number, number, number] | string
): MaterialGraph {
  return {
    ...graph,
    nodes: graph.nodes.map((n) =>
      n.id === nodeId
        ? { ...n, inputs: { ...n.inputs, [socketId]: value } }
        : n
    ),
    updatedAt: new Date().toISOString(),
  };
}

export function updateNodeParamValue(
  graph: MaterialGraph,
  nodeId: string,
  paramKey: string,
  value: any
): MaterialGraph {
  return {
    ...graph,
    nodes: graph.nodes.map((n) =>
      n.id === nodeId
        ? { ...n, params: { ...n.params, [paramKey]: value } }
        : n
    ),
    updatedAt: new Date().toISOString(),
  };
}

export function connectSocketsInGraph(
  graph: MaterialGraph,
  fromNodeId: string,
  fromSocketId: string,
  toNodeId: string,
  toSocketId: string
): { graph: MaterialGraph; added?: MaterialConnection; error?: string } {
  const check = validateConnectionCandidate(
    graph,
    fromNodeId,
    fromSocketId,
    toNodeId,
    toSocketId
  );
  if (!check.valid) {
    return { graph, error: check.reason };
  }

  // Replace any existing connection targeting the same input socket
  const filtered = graph.connections.filter(
    (c) => !(c.toNodeId === toNodeId && c.toSocketId === toSocketId)
  );
  const added: MaterialConnection = {
    id: generateStableId('conn'),
    fromNodeId,
    fromSocketId,
    toNodeId,
    toSocketId,
  };

  return {
    graph: {
      ...graph,
      connections: [...filtered, added],
      updatedAt: new Date().toISOString(),
    },
    added,
  };
}

export function removeConnectionFromGraph(
  graph: MaterialGraph,
  connectionId: string
): MaterialGraph {
  return {
    ...graph,
    connections: graph.connections.filter((c) => c.id !== connectionId),
    updatedAt: new Date().toISOString(),
  };
}

export function createGroupInGraph(
  graph: MaterialGraph,
  name: string,
  nodeIds: string[],
  color = '#334155'
): MaterialGraph {
  const validIds = nodeIds.filter((id) => graph.nodes.some((n) => n.id === id));
  if (validIds.length === 0) return graph;
  const group: MaterialGroup = {
    id: generateStableId('grp'),
    name,
    color,
    nodeIds: validIds,
  };
  return {
    ...graph,
    groups: [...graph.groups, group],
    nodes: graph.nodes.map((n) =>
      validIds.includes(n.id) ? { ...n, groupId: group.id } : n
    ),
    updatedAt: new Date().toISOString(),
  };
}

export function getDownstreamNodeIds(graph: MaterialGraph, startNodeId: string): Set<string> {
  const dirty = new Set<string>([startNodeId]);
  const queue = [startNodeId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const c of graph.connections) {
      if (c.fromNodeId === cur && !dirty.has(c.toNodeId)) {
        dirty.add(c.toNodeId);
        queue.push(c.toNodeId);
      }
    }
  }
  return dirty;
}
