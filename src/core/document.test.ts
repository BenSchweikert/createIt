import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createDocumentStore } from './document';
import type { FeatureDef } from './extensions';
import { parseProject, serializeProject } from './projectFile';

const add = (store: ReturnType<typeof createDocumentStore>, n: number) =>
  store.getState().addFeature({ type: 't', version: 1, params: { n } }, 'F');
const names = (store: ReturnType<typeof createDocumentStore>) => store.getState().features.map((f) => f.name);

describe('document history', () => {
  it('undoes and redoes each change', () => {
    const doc = createDocumentStore('P');
    add(doc, 1);
    const b = add(doc, 2);
    doc.getState().updateFeature(b.id, { n: 3 });
    doc.getState().undo();
    expect(doc.getState().features[1]!.params).toEqual({ n: 2 });
    doc.getState().undo();
    expect(names(doc)).toEqual(['F1']);
    doc.getState().redo();
    doc.getState().redo();
    expect(doc.getState().features[1]!.params).toEqual({ n: 3 });
    add(doc, 4);
    expect(doc.getState().future).toEqual([]);
  });

  it('records a transaction as one step and cancels it completely', () => {
    const doc = createDocumentStore('P');
    add(doc, 1);
    doc.getState().beginTransaction();
    const f = add(doc, 2);
    doc.getState().updateFeature(f.id, { n: 5 });
    doc.getState().updateFeature(f.id, { n: 6 });
    doc.getState().commitTransaction();
    expect(doc.getState().past).toHaveLength(2);
    doc.getState().undo();
    expect(names(doc)).toEqual(['F1']);

    doc.getState().beginTransaction();
    add(doc, 7);
    doc.getState().cancelTransaction();
    expect(names(doc)).toEqual(['F1']);
    expect(doc.getState().future).toHaveLength(1); // the earlier undo is still redoable
  });

  it('restores parameters together with features on undo', () => {
    const doc = createDocumentStore('P');
    doc.getState().apply({ parameters: [{ name: 'b', unit: 'mm', expression: '10' }] });
    add(doc, 1);
    doc.getState().beginTransaction();
    doc.getState().apply({ parameters: [{ name: 'b', unit: 'mm', expression: '20' }] });
    doc.getState().updateFeature(doc.getState().features[0]!.id, { n: 2 }, { n: 'b' });
    doc.getState().commitTransaction();
    expect(doc.getState().features[0]!.expressions).toEqual({ n: 'b' });
    doc.getState().undo();
    expect(doc.getState().parameters[0]!.expression).toBe('10');
    expect(doc.getState().features[0]!.expressions).toBeUndefined();
  });

  it('tracks unsaved changes', () => {
    const doc = createDocumentStore('P');
    expect(doc.getState().features).toBe(doc.getState().saved.features);
    add(doc, 1);
    expect(doc.getState().features).not.toBe(doc.getState().saved.features);
    doc.getState().markSaved();
    expect(doc.getState().features).toBe(doc.getState().saved.features);
  });
});

describe('body visibility', () => {
  it('hides and shows bodies without an undo step and resets with a new part', () => {
    const doc = createDocumentStore('P');
    doc.getState().setBodyVisible('a', false);
    doc.getState().setBodyVisible('a', false);
    doc.getState().setBodyVisible('b', false);
    expect(doc.getState().hiddenBodies).toEqual(['a', 'b']);
    expect(doc.getState().past).toEqual([]);
    doc.getState().setBodyVisible('a', true);
    expect(doc.getState().hiddenBodies).toEqual(['b']);
    doc.getState().replace('Q', []);
    expect(doc.getState().hiddenBodies).toEqual([]);
  });
});

describe('project file', () => {
  const def: FeatureDef = {
    id: 'box',
    version: 2,
    labelKey: 'x',
    namePrefixKey: 'x',
    params: z.object({ size: z.number(), operation: z.string() }),
    migrate: { 1: (p) => ({ ...(p as object), operation: 'join' }) },
  };
  const lookup = (type: string) => (type === 'box' ? def : undefined);

  it('round-trips and migrates old feature versions', () => {
    const json = serializeProject('Teil', [
      { id: 'a', type: 'box', version: 1, name: 'Box1', params: { size: 3 } },
      { id: 'b', type: 'future.thing', version: 9, name: 'X1', params: { anything: true } },
    ]);
    const project = parseProject(json, lookup);
    expect(project.name).toBe('Teil');
    expect(project.features[0]).toMatchObject({ version: 2, params: { size: 3, operation: 'join' } });
    expect(project.features[1]).toMatchObject({ type: 'future.thing', params: { anything: true } });
    expect(project.unknownTypes).toEqual(['future.thing']);
  });

  it('rejects foreign, newer or broken files', () => {
    expect(() => parseProject('nope', lookup)).toThrow('not-json');
    expect(() => parseProject('{"format":"other"}', lookup)).toThrow('not-a-project');
    expect(() => parseProject(JSON.stringify({ format: 'createit-part', version: 99, features: [] }), lookup)).toThrow('newer-version');
    const bad = serializeProject('T', [{ id: 'a', type: 'box', version: 2, name: 'Box1', params: { size: 'x' } }]);
    expect(() => parseProject(bad, lookup)).toThrow('invalid-params:Box1');
  });
});

describe('module data', () => {
  it('is an undo step, saved in the project file and kept for unknown modules', () => {
    const doc = createDocumentStore('P');
    doc.getState().apply({ data: { 'app-drawing': { format: 'A3' } } });
    expect(doc.getState().past).toHaveLength(1);
    doc.getState().undo();
    expect(doc.getState().data).toEqual({});
    doc.getState().redo();
    const json = serializeProject('P', [], [], doc.getState().data);
    const parsed = parseProject(json, () => undefined);
    expect(parsed.data).toEqual({ 'app-drawing': { format: 'A3' } });
    // Files without data (older ones) read as empty, and none is written then.
    expect(JSON.parse(serializeProject('P', [])).data).toBeUndefined();
    expect(parseProject(serializeProject('P', []), () => undefined).data).toEqual({});
    doc.getState().replace('Q', [], [], parsed.data);
    expect(doc.getState().saved.data).toBe(doc.getState().data);
  });
});
