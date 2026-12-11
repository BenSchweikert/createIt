import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type FeatureOperation, type P2, type PanelProps } from '@core/api';
import { DialogForm, Field, LengthInput, OperationPicker } from '@ui/kit';
import type { ExtrudeParams } from './params';

type Direction = ExtrudeParams['direction'];
type Extent = NonNullable<ExtrudeParams['extent']>;

const DIRECTION_ICONS: Record<Direction, string> = {
  normal: '<path d="M4 18h16"/><path d="M12 16V5M8 9l4-4 4 4"/>',
  reversed: '<path d="M4 6h16"/><path d="M12 8v11M8 15l4 4 4-4"/>',
  symmetric: '<path d="M4 12h16"/><path d="M12 10V3M9 6l3-3 3 3M12 14v7M9 18l3 3 3-3"/>',
};

const same = (a: P2, b: P2) => a[0] === b[0] && a[1] === b[1];

/**
 * Extrusion dialog as in Inventor: pick profiles in the graphics window, set the
 * distance, direction and operation. The model updates live; Cancel restores it.
 */
export function ExtrudeDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const sketch = services.get('sketch');
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const original = useRef(editId ? document.getFeature(editId) : undefined).current;
  const params = original?.params as ExtrudeParams | undefined;
  const sketchId = params?.sketchId ?? String(props.sketchId);

  const [profiles, setProfiles] = useState<P2[]>(() => {
    if (params) return params.profiles.flatMap((p): P2[] => { const r = sketch.regionContaining(sketchId, p); return r ? [r.sample] : []; });
    const regions = sketch.regions(sketchId);
    return regions.length === 1 ? [regions[0]!.sample] : [];
  });
  const [hovered, setHovered] = useState<P2 | null>(null);
  const [distance, setDistance] = useState<number | null>(params?.distance ?? 10);
  const [formula, setFormula] = useState<string | undefined>(original?.expressions?.distance);
  const [direction, setDirection] = useState<Direction>(params?.direction ?? 'normal');
  const [extent, setExtent] = useState<Extent>(params?.extent ?? 'distance');
  const [operation, setOperation] = useState<FeatureOperation>(params?.operation ?? 'join');
  const [error, setError] = useState<string | null>(null);
  const featureId = useRef<string | null>(editId);
  const transaction = useRef<{ commit(): void; cancel(): void } | null>(null);

  // One undo step for the whole dialog; closing without OK restores the model.
  useEffect(() => {
    transaction.current = document.transaction();
    return () => transaction.current?.cancel();
  }, [document]);

  // Live preview: the feature exists while the dialog is open.
  useEffect(() => {
    if (distance === null) return;
    if (profiles.length === 0) {
      if (featureId.current && !editId) {
        document.removeFeature(featureId.current);
        featureId.current = null;
      }
      return;
    }
    const next: ExtrudeParams = { sketchId, profiles, distance, extent, direction, operation };
    const expressions: Record<string, string> = formula && extent === 'distance' ? { distance: formula } : {};
    if (featureId.current && document.getFeature(featureId.current)) document.updateFeature(featureId.current, next, expressions);
    else featureId.current = document.addFeature('feature-extrude.extrude', next, expressions).id;
  }, [profiles, distance, formula, extent, direction, operation]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    sketch.highlightRegions({ featureId: sketchId, selected: profiles, hovered });
  }, [sketch, sketchId, profiles, hovered]);

  // Profile picking in the graphics window; cleanup reverts unless OK was pressed.
  useEffect(() => {
    const view = services.get('view');
    view.setInteraction({
      cursor: 'pointer',
      pointerMove: (e) => setHovered(sketch.regionAt(sketchId, e.ray)?.sample ?? null),
      pointerUp: (e) => {
        const region = sketch.regionAt(sketchId, e.ray);
        if (!region) return;
        setProfiles((prev) => (prev.some((p) => same(p, region.sample)) ? prev.filter((p) => !same(p, region.sample)) : [...prev, region.sample]));
      },
    });
    return () => {
      view.setInteraction(null);
      sketch.highlightRegions(null);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const ok = () => {
    if (profiles.length === 0) {
      setError(t('feature-extrude.noProfile'));
      return;
    }
    transaction.current?.commit();
    onClose();
  };

  return (
    <DialogForm onOk={ok} onCancel={onClose} okDisabled={distance === null} error={error}>
      <Field label={t('feature-extrude.profile')}>
        <span data-testid="profile-count">{t('feature-extrude.profiles', { count: profiles.length })}</span>
      </Field>
      <Field label={t('feature-extrude.extent')}>
        <select
          name="extent"
          value={extent}
          onChange={(e) => {
            const next = e.target.value as Extent;
            setExtent(next);
            // "To next" goes one way only.
            if (next === 'toNext' && direction === 'symmetric') setDirection('normal');
          }}
        >
          <option value="distance">{t('feature-extrude.extent.distance')}</option>
          <option value="throughAll">{t('feature-extrude.extent.throughAll')}</option>
          <option value="toNext">{t('feature-extrude.extent.toNext')}</option>
        </select>
      </Field>
      {extent === 'distance' && (
        <Field label={t('feature-extrude.distance')}>
          <LengthInput
            name="distance"
            value={distance ?? 10}
            formula={formula}
            positive
            autoFocus
            onChange={(mm, f) => {
              setDistance(mm);
              setFormula(f);
            }}
          />
        </Field>
      )}
      <Field label={t('feature-extrude.direction')}>
        <div className="operation-picker" role="radiogroup" aria-label={t('feature-extrude.direction')}>
          {(extent === 'toNext' ? (['normal', 'reversed'] as const) : (['normal', 'reversed', 'symmetric'] as const)).map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={direction === d}
              aria-label={t(`feature-extrude.direction.${d}`)}
              title={t(`feature-extrude.direction.${d}`)}
              data-direction={d}
              className={direction === d ? 'active' : undefined}
              onClick={() => setDirection(d)}
            >
              <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={1.6} dangerouslySetInnerHTML={{ __html: DIRECTION_ICONS[d] }} />
            </button>
          ))}
        </div>
      </Field>
      <Field label={t('uikit.operation')}>
        <OperationPicker value={operation} onChange={setOperation} />
      </Field>
    </DialogForm>
  );
}
