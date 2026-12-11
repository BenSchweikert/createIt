/**
 * Extension points of createIt.
 *
 * Every feature of the application is a module that contributes items to these
 * extension points. The core never knows a concrete feature; it only manages the
 * contributions. Points marked "planned" are typed now so modules can be designed
 * against them, and get their full contract in the phase that implements them.
 */
import type { ComponentType } from 'react';
import type { ZodType } from 'zod';
import type { PickItem, PickKind, ServiceLocator, ServiceMap } from './services';
import type { BodyMesh } from './geometry';

export type Lang = 'de' | 'en';
export const LANGUAGES: readonly Lang[] = ['de', 'en'];

/** Flat translation table. Keys must start with the owning module id, e.g. `view-navigation.home`. */
export type TranslationTable = Record<string, string>;

export type SettingValue = string | number | boolean;

/** Read and write access to the application settings. */
export interface SettingsApi {
  get<T extends SettingValue = SettingValue>(key: string): T;
  /** Returns false (and changes nothing) when the value is invalid or the key unknown. */
  set(key: string, value: SettingValue): boolean;
  /** Called after any setting changed; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

/** Read access to what all loaded modules contributed. */
export interface ContributionReader {
  list<P extends ExtensionPoint>(point: P): Contributions[P][number][];
  get<P extends ExtensionPoint>(point: P, id: string): Contributions[P][number] | undefined;
}

export interface CommandContext {
  services: ServiceLocator;
  settings: SettingsApi;
  contributions: ContributionReader;
}

export interface RibbonPlacement {
  tab: string;
  group: string;
  order?: number;
  /** 'icon': small button without label (tooltip only), as Inventor's constraint group. */
  size?: 'large' | 'small' | 'icon';
}

/** A user-invokable action: ribbon button, shortcut, navigation bar entry. */
export interface CommandDef {
  /** Globally unique, prefixed with the module id, e.g. `view-navigation.home`. */
  id: string;
  labelKey: string;
  tooltipKey?: string;
  /**
   * Offered as "Repeat" in the marking menu after it ran (Inventor: Wiederholen). Ribbon
   * commands are repeatable unless this is false (view and settings commands).
   */
  repeatable?: boolean;
  /** Inner SVG markup for a 24x24 viewBox. Own artwork only, no Autodesk icons. */
  icon?: string;
  /** Default shortcut of the Inventor 2013 profile, e.g. `F6`, `Ctrl+Z`, `E`. */
  shortcut?: string;
  ribbon?: RibbonPlacement;
  /** Show in the navigation bar of the graphics window. */
  navbar?: { order: number };
  /** Show in the application menu (createIt button, like Inventor's "I" menu). */
  appMenu?: { order: number };
  /** Show in the quick access toolbar in the title bar. */
  quickAccess?: { order: number };
  /**
   * Show in the right-click menu of the graphics window: for the kinds of item under
   * the cursor ('none' = empty space, 'any' = always). The item is selected first.
   */
  contextMenu?: { kinds: (PickKind | 'none' | 'any')[]; order: number; labelKey?: string; when?: (item: PickItem | null) => boolean };
  /** A navigation mode command stays highlighted while its mode is active. */
  toggleMode?: string;
  run: (ctx: CommandContext) => void;
  isEnabled?: (ctx: CommandContext) => boolean;
  /**
   * The button is shown pressed (darker) while this returns true, e.g. the running sketch tool.
   * Modules call `ui.refreshCommands()` when the answer may have changed.
   */
  isActive?: (ctx: CommandContext) => boolean;
}

export interface RibbonTabDef {
  id: string;
  labelKey: string;
  order: number;
  /** Environment in which the tab is shown. */
  environment: 'part' | 'sketch';
}

export interface RibbonGroupDef {
  id: string;
  tab: string;
  labelKey: string;
  order: number;
}

export type SettingsFieldType = 'enum' | 'boolean' | 'number' | 'string' | 'secret';

export interface SettingsOption {
  value: string;
  labelKey: string;
}

export interface SettingsFieldDef {
  /** Globally unique dotted key, e.g. `units.length`. */
  key: string;
  labelKey: string;
  type: SettingsFieldType;
  default: string | number | boolean;
  /** Fixed choices for `enum`. */
  options?: SettingsOption[];
  /** Choices taken from another extension point at runtime, for `enum`. */
  optionsFrom?: 'printerProfiles' | 'materials' | 'exporters';
  min?: number;
  max?: number;
  step?: number;
  /** Physical quantity of a `number` field, stored in mm or degrees. */
  quantity?: 'length' | 'angle';
}

export interface SettingsGroupDef {
  id: string;
  labelKey: string;
  order: number;
  fields: SettingsFieldDef[];
}

export interface PrinterProfileDef {
  id: string;
  name: string;
  /** Build volume in mm. */
  buildVolume: { x: number; y: number; z: number };
  nozzleDiameter: number;
  firmware?: string;
  slicers?: string[];
}

export interface MaterialDef {
  id: string;
  name: string;
  /** Density in g/cm³, used for mass calculation. */
  density: number;
}

export interface PanelProps {
  /** Values passed to `ui.openDialog`, e.g. `{ featureId }` when editing. */
  props: Record<string, unknown>;
  onClose: () => void;
}

/** A dialog or panel component. The shell draws the frame and title. */
export interface PanelDef {
  id: string;
  titleKey: string;
  component: ComponentType<PanelProps>;
  /** `modal` blocks the window; `floating` sits over the graphics window like Inventor's feature dialogs. */
  kind?: 'modal' | 'floating';
  /** `large`: nearly the whole window (e.g. the drawing sheet); modal only. */
  size?: 'normal' | 'large';
}

/** Reserved: sketch tools contributed by other modules (the built-in ones live in sketch-core). */
export interface SketchToolDef {
  id: string;
  commandId: string;
}

/** Reserved: additional geometric constraints for the sketch solver. */
export interface SketchConstraintDef {
  id: string;
  labelKey: string;
}

/** React layer drawn over the graphics window (sketch geometry, dimensions, highlights). */
export interface OverlayDef {
  id: string;
  component: ComponentType;
  order?: number;
}

/**
 * Parametric feature. The UI side (this definition) validates parameters; the
 * geometry is built by the builder with the same id in the module's worker.ts.
 */
export interface FeatureDef {
  id: string;
  version: number;
  labelKey: string;
  /** Translation key of the name prefix for instances: "Quader" gives Quader1, Quader2 … */
  namePrefixKey: string;
  icon?: string;
  params: ZodType;
  /** Migrations keyed by the version they upgrade from. */
  migrate?: Record<number, (params: unknown) => unknown>;
  /** Panel that edits an existing instance; opened with `{ featureId }`. */
  editPanel?: string;
  /** Custom edit action instead of a panel (e.g. a sketch re-enters the sketch environment). */
  onEdit?: (ctx: CommandContext, featureId: string) => void;
  /** Label of the edit entry in the browser's context menu; default "Edit Feature". */
  editLabelKey?: string;
  /** Features this one uses up (e.g. an extrusion its sketch); the browser nests them below it. */
  consumes?: (params: Record<string, unknown>) => string[];
}

/** File export. The writer with the same id lives in the module's worker.ts. */
export interface ExporterDef {
  id: string;
  labelKey: string;
  extension: string;
  mimeType: string;
  /** Format-specific options shown in the export dialog (`key` is local, e.g. `ascii`). */
  options?: SettingsFieldDef[];
}

/** Planned: file import (STEP, later the AI import from plans and photos). */
export interface ImporterDef {
  id: string;
  labelKey: string;
  extensions: string[];
}

/** One class of an analysis result (a colour in the graphics window and a line in the legend). */
export interface AnalysisClass {
  labelKey: string;
  /** RGB colour, e.g. 0xd9402b. */
  color: number;
}

export interface AnalysisResult {
  /** Class per triangle (index into `classes`), keyed by body id, in mesh order. */
  triangleClasses: Record<string, Uint8Array>;
  /** Class 0 is "fine" and keeps a neutral colour. */
  classes: AnalysisClass[];
  /** Extra result lines: translation key plus interpolation values (`{ mm }` is shown as a length). */
  notes: { key: string; values?: Record<string, string | number | { mm: number }>; warning?: boolean }[];
}

/**
 * Analysis on the tessellated bodies (wall thickness, overhang), shown as colours in the
 * graphics window (Inventor: Prüfen › Analyse). Runs in the UI thread; keep it fast.
 */
export interface AnalysisDef {
  id: string;
  labelKey: string;
  /** Short explanation shown in the analysis panel. */
  descriptionKey?: string;
  order?: number;
  run(bodies: BodyMesh[], ctx: CommandContext): AnalysisResult;
}

export interface Contributions {
  commands: CommandDef[];
  ribbonTabs: RibbonTabDef[];
  ribbonGroups: RibbonGroupDef[];
  settings: SettingsGroupDef[];
  printerProfiles: PrinterProfileDef[];
  materials: MaterialDef[];
  panels: PanelDef[];
  sketchTools: SketchToolDef[];
  sketchConstraints: SketchConstraintDef[];
  features: FeatureDef[];
  exporters: ExporterDef[];
  importers: ImporterDef[];
  analyses: AnalysisDef[];
  overlays: OverlayDef[];
}

export type ExtensionPoint = keyof Contributions;

export const EXTENSION_POINTS: readonly ExtensionPoint[] = [
  'commands',
  'ribbonTabs',
  'ribbonGroups',
  'settings',
  'printerProfiles',
  'materials',
  'panels',
  'sketchTools',
  'sketchConstraints',
  'features',
  'exporters',
  'importers',
  'analyses',
  'overlays',
];

export interface ModuleManifest {
  /** kebab-case, equals the folder name under src/modules. */
  id: string;
  /** Semantic version of the module. */
  version: string;
  /** Ids of modules that must be loaded first. */
  requires?: string[];
  /** Experimental modules are off unless enabled in the settings. */
  experimental?: boolean;
  translations: Record<Lang, TranslationTable>;
  contributes: Partial<Contributions>;
  /**
   * Called once at start-up, after all modules are registered. A module provides
   * services here; it must not use services of the shell yet (they appear later).
   */
  activate?: (ctx: ActivationContext) => void;
}

export interface ActivationContext extends CommandContext {
  provide<K extends keyof ServiceMap>(id: K, service: ServiceMap[K]): void;
  /** Translates a key in the current language. */
  t(key: string, values?: Record<string, unknown>): string;
}

/** Identity helper that gives modules type checking and autocompletion. */
export function defineModule(manifest: ModuleManifest): ModuleManifest {
  return manifest;
}
