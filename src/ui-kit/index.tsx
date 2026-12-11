/**
 * Shared widgets for module dialogs (`@ui/kit`): length input with units,
 * Inventor-style operation buttons, field layout and OK/Cancel buttons.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { FeatureOperation } from '../core/geometry';
import { useModule } from '../core/moduleContext';
import { MM_PER, parseLength, type LengthUnit } from '../core/units';
import { isFormula } from '../core/expr';
import type { Lang, TranslationTable } from '../core/extensions';
import type { PickItem, PickKind, SelectionItem } from '../core/services';
import type { PlaneRef } from '../core/planeRef';

export const uiKitTranslations: Record<Lang, TranslationTable> = {
  de: {
    'uikit.ok': 'OK',
    'uikit.cancel': 'Abbrechen',
    'uikit.invalid': 'Ungültige Eingabe',
    'uikit.operation': 'Operation',
    'uikit.operation.join': 'Vereinigung',
    'uikit.operation.cut': 'Differenz',
    'uikit.operation.intersect': 'Schnittmenge',
    'uikit.operation.newBody': 'Neuer Volumenkörper',
  },
  en: {
    'uikit.ok': 'OK',
    'uikit.cancel': 'Cancel',
    'uikit.invalid': 'Invalid input',
    'uikit.operation': 'Operation',
    'uikit.operation.join': 'Join',
    'uikit.operation.cut': 'Cut',
    'uikit.operation.intersect': 'Intersect',
    'uikit.operation.newBody': 'New solid',
  },
};

/** The user's display unit and precision for lengths. */
export function useLengthUnit(): { unit: LengthUnit; precision: number } {
  const { settings } = useModule();
  const read = <T,>(key: string, fallback: T): T => {
    try {
      return settings.get(key) as T;
    } catch {
      return fallback;
    }
  };
  return { unit: read<LengthUnit>('units.length', 'mm'), precision: read('units.precision', 2) };
}

/** "20 mm", "12,5 mm": the user's unit, trailing zeros dropped like Inventor's edit boxes. */
export function useFormatLength() {
  const { unit, precision } = useLengthUnit();
  const { i18n } = useTranslation();
  return (mm: number) =>
    `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: precision, useGrouping: false }).format(mm / MM_PER[unit]) || 0} ${unit}`;
}

/** "120 mm²": an area in the user's length unit squared. */
export function useFormatArea() {
  const { unit, precision } = useLengthUnit();
  const { i18n } = useTranslation();
  return (mm2: number) =>
    `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: precision }).format(mm2 / MM_PER[unit] ** 2) || 0} ${unit}²`;
}

interface LengthInputProps {
  /** Value in mm. */
  value: number;
  /**
   * Called with mm, or `null` when the text is not a valid length. The second
   * argument is the formula when the text uses parameters ("breite / 2"), else undefined.
   */
  onChange: (mm: number | null, formula?: string) => void;
  name: string;
  /** Formula shown instead of the value (when the parameter was entered as one). */
  formula?: string;
  autoFocus?: boolean;
  /** Only values > 0 are valid. */
  positive?: boolean;
}

/**
 * Text field for a length; accepts "12,5", "12.5 mm", "1 in" and formulas with
 * user parameters ("breite / 2"), and shows the user's unit.
 */
export function LengthInput({ value, onChange, name, formula, autoFocus, positive }: LengthInputProps) {
  const { unit } = useLengthUnit();
  const { services } = useModule();
  const format = useFormatLength();
  const [text, setText] = useState(() => formula ?? format(value));
  const [invalid, setInvalid] = useState(false);
  const [usesFormula, setUsesFormula] = useState(!!formula);
  useEffect(() => {
    if (!usesFormula) setText(format(value));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = (raw: string) => {
    let mm = parseLength(raw, unit);
    let expression: string | undefined;
    if (mm === null && isFormula(raw)) {
      try {
        mm = services.get('document').evaluateLength(raw, unit);
        expression = raw.trim();
      } catch {
        mm = null;
      }
    }
    const ok = mm !== null && (!positive || mm > 0);
    setInvalid(!ok);
    setUsesFormula(!!expression);
    onChange(ok ? mm : null, ok ? expression : undefined);
  };
  return (
    <span className="length-input">
      {usesFormula && !invalid && <span className="fx" title={format(value)}>fx</span>}
      <input
        type="text"
        inputMode="decimal"
        name={name}
        autoFocus={autoFocus}
        className={invalid ? 'invalid' : undefined}
        aria-invalid={invalid}
        value={text}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setText(e.target.value);
          commit(e.target.value);
        }}
        onBlur={() => !invalid && !usesFormula && setText(format(value))}
      />
    </span>
  );
}

const OPERATION_ICONS: Record<FeatureOperation, string> = {
  join: '<rect x="3" y="7" width="10" height="10"/><rect x="11" y="7" width="10" height="10"/><path d="M11 12h2" />',
  cut: '<rect x="3" y="5" width="14" height="14"/><circle cx="16" cy="12" r="5" stroke-dasharray="2 2"/>',
  intersect: '<circle cx="9" cy="12" r="6" stroke-dasharray="2 2"/><circle cx="15" cy="12" r="6" stroke-dasharray="2 2"/><path d="M12 7a6 6 0 010 10a6 6 0 010-10z" fill="currentColor" fill-opacity="0.35"/>',
  newBody: '<rect x="4" y="6" width="8" height="8"/><rect x="13" y="10" width="7" height="7"/><path d="M18 3v4M16 5h4"/>',
};

/** Operation buttons as in Inventor's feature dialogs. */
export function OperationPicker({
  value,
  onChange,
  allowed = ['join', 'cut', 'intersect', 'newBody'],
}: {
  value: FeatureOperation;
  onChange: (operation: FeatureOperation) => void;
  allowed?: FeatureOperation[];
}) {
  const { t } = useTranslation();
  return (
    <div className="operation-picker" role="radiogroup" aria-label={t('uikit.operation')}>
      {allowed.map((op) => (
        <button
          key={op}
          type="button"
          role="radio"
          aria-checked={value === op}
          title={t(`uikit.operation.${op}`)}
          aria-label={t(`uikit.operation.${op}`)}
          data-operation={op}
          className={value === op ? 'active' : undefined}
          onClick={() => onChange(op)}
        >
          <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={1.5} dangerouslySetInnerHTML={{ __html: OPERATION_ICONS[op] }} />
        </button>
      ))}
    </div>
  );
}

/** Label + control row; the label wraps the control so clicking it focuses the input. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="kit-field">
      <span className="kit-label">{label}</span>
      <span className="kit-control">{children}</span>
    </label>
  );
}

/** Form with OK / Cancel; Enter submits, as in Inventor dialogs. */
export function DialogForm({
  children,
  onOk,
  onCancel,
  okDisabled,
  error,
}: {
  children: ReactNode;
  onOk: () => void;
  onCancel: () => void;
  okDisabled?: boolean;
  error?: string | null;
}) {
  const { t } = useTranslation();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!okDisabled) onOk();
  };
  return (
    <form className="kit-form" onSubmit={submit} onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
      <div className="kit-fields">{children}</div>
      {error && <div className="kit-error">{error}</div>}
      <div className="kit-buttons">
        <button type="submit" className="primary" disabled={okDisabled} data-testid="dialog-ok">
          {t('uikit.ok')}
        </button>
        <button type="button" onClick={onCancel}>
          {t('uikit.cancel')}
        </button>
      </div>
    </form>
  );
}

/**
 * Picks faces, edges or planes in the graphics window for a feature dialog.
 * A click adds an item, a second click removes it; picked items are shown as
 * the selection. With `single`, a click replaces the item.
 */
export function usePicker<T extends PickItem>({
  kinds,
  accept,
  active = true,
  initial = [],
  single = false,
}: {
  kinds: PickKind[];
  accept: (item: PickItem) => item is T;
  active?: boolean;
  initial?: T[];
  single?: boolean;
}) {
  const { services } = useModule();
  const [items, setItems] = useState<T[]>(initial);
  const latest = useRef(items);
  latest.current = items;

  useEffect(() => {
    if (!active) return;
    const view = services.get('view');
    view.setInteraction({
      cursor: 'pointer',
      pickKinds: kinds,
      pointerUp: (e) => {
        const item = view.pick(e.x, e.y, kinds);
        if (!item || !accept(item)) return;
        const current = latest.current;
        const has = current.some((i) => samePick(i, item));
        setItems(single ? [item] : has ? current.filter((i) => !samePick(i, item)) : [...current, item]);
      },
    });
    return () => view.setInteraction(null);
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  return { items, setItems };
}

/** Same face/edge/plane (by index or id). */
export function samePick(a: PickItem, b: PickItem): boolean {
  if (a.kind === 'face') return b.kind === 'face' && a.bodyId === b.bodyId && a.face === b.face;
  if (a.kind === 'edge') return b.kind === 'edge' && a.bodyId === b.bodyId && a.edge === b.edge;
  if (a.kind === 'workPlane') return b.kind === 'workPlane' && a.featureId === b.featureId;
  return b.kind === 'originPlane' && a.id === b.id;
}

/** Shows items as the selection while a dialog is open, and clears it afterwards. */
export function useShowAsSelection(items: SelectionItem[]) {
  const { services } = useModule();
  useEffect(() => {
    services.get('selection').set(items);
  }, [items, services]);
  useEffect(() => () => services.get('selection').set([]), [services]);
}

/** Converts a picked plane or planar face into a stored plane reference. */
export function planeRefOf(item: PickItem): PlaneRef | null {
  if (item.kind === 'originPlane') return { kind: 'origin', id: item.id };
  if (item.kind === 'workPlane') return { kind: 'workPlane', featureId: item.featureId };
  if (item.kind === 'face' && item.plane) return { kind: 'face', plane: item.plane };
  return null;
}

/** Feature ids selected in the model browser (sketches and work features excluded), live. */
export function useSelectedFeatures(exclude: (type: string) => boolean): string[] {
  const { services } = useModule();
  const read = () =>
    services
      .get('selection')
      .get()
      .flatMap((s) => (s.kind === 'feature' && !exclude(services.get('document').getFeature(s.id)?.type ?? '') ? [s.id] : []));
  const [ids, setIds] = useState<string[]>(read);
  useEffect(
    () =>
      services.get('selection').subscribe(() => {
        const next = read();
        setIds((prev) => (prev.length === next.length && prev.every((id, i) => id === next[i]) ? prev : next));
      }),
    [services], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return ids;
}

/** One undo step for the dialog; returns commit(). Closing without commit restores the part. */
export function useDialogTransaction(onStart?: () => void): () => void {
  const { services } = useModule();
  const transaction = useRef<{ commit(): void; cancel(): void } | null>(null);
  useEffect(() => {
    transaction.current = services.get('document').transaction();
    onStart?.();
    return () => transaction.current?.cancel();
  }, [services]); // eslint-disable-line react-hooks/exhaustive-deps
  return () => transaction.current?.commit();
}
