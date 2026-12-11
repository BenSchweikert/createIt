import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { i18n } from 'i18next';
import { createDocumentStore } from '../core/document';
import { Registry } from '../core/registry';
import { createDocumentService } from './documentService';

function setup() {
  const registry = new Registry();
  registry.register({
    id: 'test',
    version: '1.0.0',
    translations: { de: {}, en: {} },
    contributes: { features: [{ id: 'slot', version: 1, labelKey: 'x', namePrefixKey: 'x', params: z.object({ width: z.number() }) }] },
  });
  const store = createDocumentStore('P');
  const service = createDocumentService(store, registry, { t: (k: string) => k } as unknown as i18n);
  return { store, service };
}

describe('built-in parameters', () => {
  it('re-evaluates formulas when a built-in value changes, in one undo step', () => {
    const { store, service } = setup();
    service.setBuiltinParameter('clearance', { value: 0.2, length: true });
    const slot = service.addFeature('slot', { width: 10.4 }, { width: '10 + 2 * clearance' });
    service.setBuiltinParameter('clearance', { value: 0.3, length: true });
    expect(service.getFeature(slot.id)!.params.width).toBeCloseTo(10.6, 9);
    expect(store.getState().past).toHaveLength(2);
    service.undo();
    expect(service.getFeature(slot.id)!.params.width).toBeCloseTo(10.4, 9);
    // The same value again changes nothing.
    service.redo();
    service.setBuiltinParameter('clearance', { value: 0.3, length: true });
    expect(store.getState().past).toHaveLength(2);
  });

  it('a loaded part follows the clearance of this machine without becoming dirty', () => {
    const { service } = setup();
    service.setBuiltinParameter('clearance', { value: 0.1, length: true });
    service.addFeature('slot', { width: 10.2 }, { width: '10 + 2 * clearance' });
    const json = service.serialize();
    service.setBuiltinParameter('clearance', { value: 0.25, length: true });
    service.load(json);
    expect(service.listFeatures()[0]!.params.width).toBeCloseTo(10.5, 9);
    expect(service.isDirty()).toBe(false);
    expect(service.canUndo()).toBe(false);
  });

  it('lets listeners (sketch dimensions) follow on load and on a change, each without extra undo steps', () => {
    const { store, service } = setup();
    service.setBuiltinParameter('clearance', { value: 0.1, length: true });
    const slot = service.addFeature('slot', { width: 1 });
    // Stand-in for the sketch module: writes 10 × clearance into the feature.
    service.onParametersChanged((values) => service.updateFeature(slot.id, { width: values.get('clearance')!.value * 10 }));
    const json = service.serialize();
    service.setBuiltinParameter('clearance', { value: 0.3, length: true });
    expect(service.getFeature(slot.id)!.params.width).toBeCloseTo(3, 9);
    expect(store.getState().past).toHaveLength(2);
    service.load(json);
    expect(service.listFeatures()[0]!.params.width).toBeCloseTo(3, 9);
    expect(service.isDirty()).toBe(false);
    expect(service.canUndo()).toBe(false);
  });
});
