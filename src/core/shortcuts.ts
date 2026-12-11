import type { CommandDef } from './extensions';

const MODIFIERS = ['Ctrl', 'Alt', 'Shift', 'Meta'] as const;
type Modifier = (typeof MODIFIERS)[number];

const MODIFIER_ALIASES: Record<string, Modifier> = {
  ctrl: 'Ctrl',
  control: 'Ctrl',
  strg: 'Ctrl',
  alt: 'Alt',
  shift: 'Shift',
  meta: 'Meta',
  cmd: 'Meta',
};

const KEY_ALIASES: Record<string, string> = {
  esc: 'Escape',
  escape: 'Escape',
  del: 'Delete',
  entf: 'Delete',
  delete: 'Delete',
  pos1: 'Home',
  home: 'Home',
  end: 'End',
  enter: 'Enter',
  space: 'Space',
  ' ': 'Space',
  tab: 'Tab',
};

function normalizeKey(key: string): string {
  const lower = key.toLowerCase();
  if (KEY_ALIASES[lower]) return KEY_ALIASES[lower]!;
  if (/^f\d{1,2}$/.test(lower)) return lower.toUpperCase();
  if (key.length === 1) return key.toUpperCase();
  return key.charAt(0).toUpperCase() + key.slice(1);
}

/** Canonical form, e.g. "shift+ctrl+e" -> "Ctrl+Shift+E", "f6" -> "F6". */
export function normalizeShortcut(shortcut: string): string {
  const parts = shortcut
    .split('+')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  // "Ctrl++" style: a trailing empty part means the key itself is "+".
  if (shortcut.trim().endsWith('++')) parts.push('+');
  const mods = new Set<Modifier>();
  let key = '';
  for (const part of parts) {
    const mod = MODIFIER_ALIASES[part.toLowerCase()];
    if (mod) mods.add(mod);
    else key = normalizeKey(part);
  }
  if (!key) throw new Error(`Shortcut "${shortcut}" has no key`);
  return [...MODIFIERS.filter((m) => mods.has(m)), key].join('+');
}

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

/** Shortcut string for a keyboard event, or `null` for a bare modifier key. */
export function eventToShortcut(e: KeyLike): string | null {
  if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'CapsLock'].includes(e.key)) return null;
  const mods: Modifier[] = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  // Shift is part of printable characters already ("?" vs "/"), so only count it for named keys and letters.
  if (e.shiftKey && (e.key.length > 1 || /[a-z]/i.test(e.key))) mods.push('Shift');
  if (e.metaKey) mods.push('Meta');
  return [...mods, normalizeKey(e.key)].join('+');
}

export interface Keymap {
  /** shortcut -> command id */
  bindings: Map<string, string>;
  conflicts: { shortcut: string; commandIds: string[] }[];
}

/**
 * Builds the active keymap from the commands' default shortcuts (Inventor 2013
 * profile) plus user overrides (`null` removes a binding).
 */
export function buildKeymap(commands: CommandDef[], overrides: Record<string, string | null> = {}): Keymap {
  const byShortcut = new Map<string, string[]>();
  for (const command of commands) {
    const raw = command.id in overrides ? overrides[command.id] : command.shortcut;
    if (!raw) continue;
    const shortcut = normalizeShortcut(raw);
    byShortcut.set(shortcut, [...(byShortcut.get(shortcut) ?? []), command.id]);
  }
  const bindings = new Map<string, string>();
  const conflicts: Keymap['conflicts'] = [];
  for (const [shortcut, ids] of byShortcut) {
    if (ids.length > 1) conflicts.push({ shortcut, commandIds: ids });
    bindings.set(shortcut, ids[0]!);
  }
  return { bindings, conflicts };
}
