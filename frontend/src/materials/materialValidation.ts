import { getNodeDef } from './materialRegistry';
import type {
  GraphValidationResult,
  MaterialConnection,
  MaterialGraph,
  SocketType,
  ValidationIssue,
} from './materialTypes';

export function areSocketsCompatible(fromType: SocketType, toType: SocketType): boolean {
  if (fromType === toType) return true;
  // Numeric/color/vector implicit coercions (standard shader graph semantics)
  if (fromType === 'float' && (toType === 'color' || toType === 'vector')) return true;
  if (fromType === 'color' && (toType === 'vector' || toType === 'float')) return true;
  if (fromType === 'vector' && (toType === 'color' || toType === 'float')) return true;
  return false;
}

export function validateConnectionCandidate(
  graph: MaterialGraph,
  fromNodeId: string,
  fromSocketId: string,
  toNodeId: string,
  toSocketId: string
): { valid: boolean; reason?: string } {
  if (fromNodeId === toNodeId) {
    return { valid: false, reason: 'Cannot connect a node to itself.' };
  }

  const fromNode = graph.nodes.find((n) => n.id === fromNodeId);
  const toNode = graph.nodes.find((n) => n.id === toNodeId);
  if (!fromNode || !toNode) {
    return { valid: false, reason: 'Source or target node does not exist.' };
  }

  const fromDef = getNodeDef(fromNode.type);
  const toDef = getNodeDef(toNode.type);
  if (!fromDef || !toDef) {
    return { valid: false, reason: 'Unknown node type in connection.' };
  }

  const fromSocket = fromDef.outputs.find((s) => s.id === fromSocketId);
  const toSocket = toDef.inputs.find((s) => s.id === toSocketId);
  if (!fromSocket || !toSocket) {
    return { valid: false, reason: 'Invalid source output or target input socket.' };
  }

  if (!areSocketsCompatible(fromSocket.type, toSocket.type)) {
    return {
      valid: false,
      reason: `Incompatible socket types: ${fromSocket.type} -> ${toSocket.type}`,
    };
  }

  // Check if adding this edge would create a cycle (BFS from toNodeId following existing edges)
  const visited = new Set<string>([toNodeId]);
  const queue = [toNodeId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === fromNodeId) {
      return { valid: false, reason: 'Connection would introduce a cycle in the shader graph.' };
    }
    for (const c of graph.connections) {
      if (c.fromNodeId === cur && !visited.has(c.toNodeId)) {
        visited.add(c.toNodeId);
        queue.push(c.toNodeId);
      }
    }
  }

  return { valid: true };
}

export function validateMaterialGraph(graph: MaterialGraph): GraphValidationResult {
  const issues: ValidationIssue[] = [];
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));

  // 1. Validate node definitions
  for (const node of graph.nodes) {
    if (!getNodeDef(node.type)) {
      issues.push({
        severity: 'error',
        code: 'UNKNOWN_NODE_TYPE',
        message: `Unknown node type '${node.type}'.`,
        nodeId: node.id,
      });
    }
  }

  // 2. Validate connections & build adjacency for topological sort
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const n of graph.nodes) {
    inDegree.set(n.id, 0);
    outgoing.set(n.id, []);
  }

  const seenInputSockets = new Set<string>();
  const validConnections: MaterialConnection[] = [];

  for (const conn of graph.connections) {
    const fromNode = nodeMap.get(conn.fromNodeId);
    const toNode = nodeMap.get(conn.toNodeId);
    if (!fromNode || !toNode) {
      issues.push({
        severity: 'error',
        code: 'DANGLING_CONNECTION',
        message: `Connection references missing node(s).`,
        connectionId: conn.id,
      });
      continue;
    }
    if (conn.fromNodeId === conn.toNodeId) {
      issues.push({
        severity: 'error',
        code: 'SELF_CONNECTION',
        message: `Node '${fromNode.label || fromNode.type}' connects to itself.`,
        connectionId: conn.id,
        nodeId: fromNode.id,
      });
      continue;
    }

    const fromDef = getNodeDef(fromNode.type);
    const toDef = getNodeDef(toNode.type);
    const fromSocket = fromDef?.outputs.find((s) => s.id === conn.fromSocketId);
    const toSocket = toDef?.inputs.find((s) => s.id === conn.toSocketId);
    if (!fromSocket || !toSocket) {
      issues.push({
        severity: 'error',
        code: 'INVALID_SOCKET',
        message: `Connection references missing socket '${conn.fromSocketId}' -> '${conn.toSocketId}'.`,
        connectionId: conn.id,
      });
      continue;
    }

    if (!areSocketsCompatible(fromSocket.type, toSocket.type)) {
      issues.push({
        severity: 'error',
        code: 'TYPE_MISMATCH',
        message: `Incompatible types '${fromSocket.type}' -> '${toSocket.type}' on '${toNode.label || toDef?.label}'.`,
        connectionId: conn.id,
        nodeId: toNode.id,
      });
      continue;
    }

    const targetKey = `${conn.toNodeId}:${conn.toSocketId}`;
    if (seenInputSockets.has(targetKey)) {
      issues.push({
        severity: 'warning',
        code: 'DUPLICATE_INPUT_CONNECTION',
        message: `Input socket '${toSocket.label}' on '${toNode.label || toDef?.label}' has multiple incoming connections.`,
        connectionId: conn.id,
        nodeId: toNode.id,
      });
    }
    seenInputSockets.add(targetKey);
    validConnections.push(conn);
  }

  for (const conn of validConnections) {
    outgoing.get(conn.fromNodeId)?.push(conn.toNodeId);
    inDegree.set(conn.toNodeId, (inDegree.get(conn.toNodeId) || 0) + 1);
  }

  // 3. Kahn's topological sort
  const queue: string[] = [];
  for (const [nodeId, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(nodeId);
  }
  const topologicalOrder: string[] = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    topologicalOrder.push(cur);
    for (const next of outgoing.get(cur) || []) {
      const nextDeg = (inDegree.get(next) || 0) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }

  const hasCycle = topologicalOrder.length !== graph.nodes.length;
  if (hasCycle) {
    issues.push({
      severity: 'error',
      code: 'CYCLE_DETECTED',
      message: 'Cycle detected in material node graph. Remove circular connections.',
    });
  }

  // 4. Material Output checks
  const outputNodes = graph.nodes.filter((n) => n.type === 'shader_material_output');
  if (outputNodes.length === 0) {
    issues.push({
      severity: 'error',
      code: 'MISSING_MATERIAL_OUTPUT',
      message: 'Graph must include a Material Output node.',
    });
  } else {
    const primaryOutput = outputNodes[0];
    const hasSurface = validConnections.some(
      (c) => c.toNodeId === primaryOutput.id && c.toSocketId === 'surface'
    );
    if (!hasSurface) {
      issues.push({
        severity: 'warning',
        code: 'UNCONNECTED_SURFACE',
        message: 'Material Output Surface socket is not connected to a shader node.',
        nodeId: primaryOutput.id,
      });
    }
  }

  const hasErrors = issues.some((i) => i.severity === 'error');
  return {
    valid: !hasErrors,
    hasCycle,
    topologicalOrder,
    issues,
  };
}
