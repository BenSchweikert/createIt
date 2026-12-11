import { describe, expect, it } from 'vitest';
import { defineModule, type ModuleManifest } from './extensions';
import { loadModules } from './loader';
import { Registry } from './registry';
import { createSettings, memoryStorage } from './settings';
import { buildKeymap, eventToShortcut, normalizeShortcut } from './shortcuts';
import { formatAngle, formatLength, parseAngle, parseLength } from './units';
import { resolveLanguage } from './i18n';

const mod = (id: string, extra: Partial<ModuleManifest> = {}): ModuleManifest =>
  defineModule({ id, version: '1.0.0', translations: { de: {}, en: {} }, contributes: {}, ...extra });

describe('registry', () => {
  it('rejects duplicate contribution ids across modules', () => {
    const registry = new Registry();
    const cmd = { id: 'x.run', labelKey: 'x.run', run: () => {} };
    registry.register(mod('a', { contributes: { commands: [cmd] } }));
    expect(() => registry.register(mod('b', { contributes: { commands: [cmd] } }))).toThrow(/Duplicate commands id/);
    expect(registry.modules.map((m) => m.id)).toEqual(['a']);
  });

  it('sorts by order and merges translations', () => {
    const registry = new Registry();
    registry.register(
      mod('a', {
        translations: { de: { 'a.t': 'Hallo' }, en: { 'a.t': 'Hello' } },
        contributes: {
          ribbonTabs: [
            { id: 'two', labelKey: 'a.t', order: 20, environment: 'part' },
            { id: 'one', labelKey: 'a.t', order: 10, environment: 'part' },
          ],
        },
      }),
    );
    expect(registry.list('ribbonTabs').map((t) => t.id)).toEqual(['one', 'two']);
    expect(registry.translations('de')['a.t']).toBe('Hallo');
  });
});

describe('module loader', () => {
  it('loads in dependency order and skips modules with missing dependencies', () => {
    const result = loadModules([mod('c', { requires: ['b'] }), mod('b', { requires: ['a'] }), mod('a'), mod('x', { requires: ['missing'] })]);
    expect(result.loaded).toEqual(['a', 'b', 'c']);
    expect(result.skipped).toEqual([{ id: 'x', reason: 'missing-dependency', detail: 'missing' }]);
  });

  it('skips disabled modules and their dependents, and experimental ones by default', () => {
    const result = loadModules([mod('a'), mod('b', { requires: ['a'] }), mod('e', { experimental: true })], {
      disabled: ['a'],
    });
    expect(result.loaded).toEqual([]);
    expect(result.skipped.map((s) => `${s.id}:${s.reason}`).sort()).toEqual([
      'a:disabled',
      'b:missing-dependency',
      'e:experimental',
    ]);
  });

  it('detects dependency cycles', () => {
    const result = loadModules([mod('a', { requires: ['b'] }), mod('b', { requires: ['a'] })]);
    expect(result.loaded).toEqual([]);
    expect(result.skipped.every((s) => s.reason === 'dependency-cycle')).toBe(true);
  });
});

describe('settings', () => {
  const groups = [
    {
      id: 'units',
      labelKey: 'u',
      order: 1,
      fields: [
        {
          key: 'units.length',
          labelKey: 'l',
          type: 'enum' as const,
          default: 'mm',
          options: [
            { value: 'mm', labelKey: 'mm' },
            { value: 'in', labelKey: 'in' },
          ],
        },
        { key: 'units.precision', labelKey: 'p', type: 'number' as const, default: 2, min: 0, max: 6 },
        { key: 'ai.apiKey', labelKey: 'k', type: 'secret' as const, default: '' },
      ],
    },
  ];

  it('uses defaults, validates and persists', () => {
    const storage = memoryStorage();
    const settings = createSettings(groups, storage);
    expect(settings.get('units.length')).toBe('mm');
    expect(settings.set('units.length', 'km')).toBe(false);
    expect(settings.set('units.precision', 9)).toBe(false);
    expect(settings.set('units.length', 'in')).toBe(true);
    expect(storage.data).toMatchObject({ 'units.length': 'in' });
  });

  it('keeps unknown stored keys and drops invalid stored values', () => {
    const storage = memoryStorage({ 'units.length': 'xx', 'future.key': 42 });
    const settings = createSettings(groups, storage);
    expect(settings.get('units.length')).toBe('mm');
    settings.set('units.precision', 3);
    expect(storage.data).toMatchObject({ 'future.key': 42, 'units.precision': 3 });
  });

  it('never exports or imports secrets', () => {
    const settings = createSettings(groups, memoryStorage());
    settings.set('ai.apiKey', 'sk-test');
    expect(settings.exportJson()).not.toContain('sk-test');
    const report = settings.importJson(JSON.stringify({ values: { 'ai.apiKey': 'evil', 'units.precision': 4 } }));
    expect(report).toEqual({ applied: ['units.precision'], rejected: ['ai.apiKey'] });
    expect(settings.get('ai.apiKey')).toBe('sk-test');
  });

  it('rejects invalid defaults and duplicate keys', () => {
    expect(() =>
      createSettings([{ id: 'g', labelKey: 'g', order: 1, fields: [{ key: 'a', labelKey: 'a', type: 'number', default: 'x' }] }]),
    ).toThrow(/Default/);
    expect(() =>
      createSettings([
        { id: 'g', labelKey: 'g', order: 1, fields: [{ key: 'a', labelKey: 'a', type: 'boolean', default: true }] },
        { id: 'h', labelKey: 'h', order: 2, fields: [{ key: 'a', labelKey: 'a', type: 'boolean', default: true }] },
      ]),
    ).toThrow(/twice/);
  });
});

describe('units', () => {
  it('parses lengths with and without unit, comma or dot', () => {
    expect(parseLength('12,5', 'mm')).toBe(12.5);
    expect(parseLength('12.5mm', 'cm')).toBe(12.5);
    expect(parseLength('2 in', 'mm')).toBeCloseTo(50.8);
    expect(parseLength('1 m', 'mm')).toBe(1000);
    expect(parseLength('3', 'cm')).toBe(30);
    expect(parseLength('abc', 'mm')).toBeNull();
    expect(parseLength('3 km', 'mm')).toBeNull();
  });

  it('parses angles', () => {
    expect(parseAngle('90', 'deg')).toBeCloseTo(Math.PI / 2);
    expect(parseAngle('45°', 'rad')).toBeCloseTo(Math.PI / 4);
    expect(parseAngle('1 rad', 'deg')).toBe(1);
  });

  it('formats with the locale decimal separator', () => {
    expect(formatLength(12.5, 'mm', 2, 'de')).toBe('12,50 mm');
    expect(formatLength(25.4, 'in', 3, 'en')).toBe('1.000 in');
    expect(formatLength(-0.0001, 'mm', 2, 'en')).toBe('0.00 mm');
    expect(formatAngle(Math.PI, 'deg', 0, 'de')).toBe('180°');
  });
});

describe('shortcuts', () => {
  it('normalizes shortcuts', () => {
    expect(normalizeShortcut('shift+ctrl+e')).toBe('Ctrl+Shift+E');
    expect(normalizeShortcut('f6')).toBe('F6');
    expect(normalizeShortcut('Strg+Z')).toBe('Ctrl+Z');
    expect(normalizeShortcut('esc')).toBe('Escape');
  });

  it('maps keyboard events', () => {
    const base = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
    expect(eventToShortcut({ ...base, key: 'e' })).toBe('E');
    expect(eventToShortcut({ ...base, key: 'z', ctrlKey: true })).toBe('Ctrl+Z');
    expect(eventToShortcut({ ...base, key: 'F5' })).toBe('F5');
    expect(eventToShortcut({ ...base, key: 'Shift', shiftKey: true })).toBeNull();
    expect(eventToShortcut({ ...base, key: ']' })).toBe(']');
  });

  it('builds a keymap with overrides and reports conflicts', () => {
    const run = () => {};
    const commands = [
      { id: 'a', labelKey: 'a', shortcut: 'E', run },
      { id: 'b', labelKey: 'b', shortcut: 'R', run },
      { id: 'c', labelKey: 'c', shortcut: 'e', run },
    ];
    const keymap = buildKeymap(commands, { b: 'Ctrl+R' });
    expect(keymap.bindings.get('Ctrl+R')).toBe('b');
    expect(keymap.conflicts).toEqual([{ shortcut: 'E', commandIds: ['a', 'c'] }]);
    expect(buildKeymap(commands, { c: null }).conflicts).toEqual([]);
  });
});

describe('language', () => {
  it('resolves auto from the browser language', () => {
    expect(resolveLanguage('auto', 'de-DE')).toBe('de');
    expect(resolveLanguage('auto', 'fr-FR')).toBe('en');
    expect(resolveLanguage('de', 'en-US')).toBe('de');
  });
});
