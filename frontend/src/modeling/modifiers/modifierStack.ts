import type { ModifierInstance, ModifierType } from './modifierTypes';
import { createModifierInstance } from './modifierRegistry';
import { validateModifier } from './modifierValidation';

function reindexOrder(list: ModifierInstance[]): ModifierInstance[] {
  return list.map((m, idx) => ({ ...m, order: idx }));
}

export function addModifierToStack(stack: ModifierInstance[], type: ModifierType): ModifierInstance[] {
  const next = createModifierInstance(type, stack.length);
  return [...stack, next];
}

export function removeModifierFromStack(stack: ModifierInstance[], modifierId: string): ModifierInstance[] {
  return reindexOrder(stack.filter((m) => m.id !== modifierId));
}

export function toggleModifierInStack(stack: ModifierInstance[], modifierId: string): ModifierInstance[] {
  return stack.map((m) => (m.id === modifierId ? { ...m, enabled: !m.enabled } : m));
}

export function reorderModifierInStack(
  stack: ModifierInstance[],
  modifierId: string,
  direction: 'up' | 'down'
): ModifierInstance[] {
  const idx = stack.findIndex((m) => m.id === modifierId);
  if (idx === -1) return stack;
  const target = direction === 'up' ? idx - 1 : idx + 1;
  if (target < 0 || target >= stack.length) return stack;
  const copy = [...stack];
  const [item] = copy.splice(idx, 1);
  copy.splice(target, 0, item);
  return reindexOrder(copy);
}

export function updateModifierParamsInStack(
  stack: ModifierInstance[],
  modifierId: string,
  params: Record<string, any>
): ModifierInstance[] {
  return stack.map((m) => {
    if (m.id !== modifierId) return m;
    const updated: ModifierInstance = { ...m, params: { ...m.params, ...params } };
    updated.validationError = validateModifier(updated);
    return updated;
  });
}
