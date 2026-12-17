import { getNodeDef } from './materialRegistry';
import type { MaterialNodeInstance } from './materialTypes';

let nodeSeq = 1;

export function generateStableId(prefix: string): string {
  nodeSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${nodeSeq.toString(36)}`;
}

export function createMaterialNode(
  type: string,
  position: { x: number; y: number } = { x: 120, y: 120 },
  overrides?: Partial<MaterialNodeInstance>
): MaterialNodeInstance {
  const def = getNodeDef(type);
  const inputs: Record<string, number | [number, number, number] | string> = {};
  const params: Record<string, any> = {};

  if (def) {
    for (const sock of def.inputs) {
      if (sock.defaultValue !== undefined) {
        inputs[sock.id] = Array.isArray(sock.defaultValue)
          ? ([...sock.defaultValue] as [number, number, number])
          : sock.defaultValue;
      }
    }
    for (const p of def.params) {
      params[p.key] = Array.isArray(p.defaultValue)
        ? p.defaultValue.map((v: any) => (typeof v === 'object' && v !== null ? { ...v } : v))
        : p.defaultValue;
    }
  }

  return {
    id: overrides?.id || generateStableId('node'),
    type,
    label: overrides?.label || def?.label || type,
    position: { ...position },
    inputs: { ...inputs, ...(overrides?.inputs || {}) },
    params: { ...params, ...(overrides?.params || {}) },
    groupId: overrides?.groupId ?? null,
  };
}
