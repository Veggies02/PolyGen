import type { SketchDocument } from './sketchTypes';
import { validateSketchDocument } from './sketchValidation';

export function serializeSketch(doc: SketchDocument): Record<string, any> {
  return JSON.parse(JSON.stringify(doc));
}

export function deserializeSketch(raw: unknown): SketchDocument {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Malformed sketch payload.');
  }
  const obj = raw as SketchDocument;
  const errs = validateSketchDocument(obj);
  if (errs.length > 0) {
    throw new Error(`Invalid sketch data: ${errs.join(' ')}`);
  }
  return obj;
}
