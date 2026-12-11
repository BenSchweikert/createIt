import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type FeatureOperation, type P2, type PanelProps, type SketchData } from '@core/api';
import { DialogForm, Field, OperationPicker } from '@ui/kit';
import type { SweepParams } from './params';

const same = (a: P2, b: P2) => a[0] === b[0] && a[1] === b[1];

/** Sketches that can serve as a path: they contain lines or arcs (checked fully when building). */
export function pathCandidates(features: { id: string; type: string; name: string; params: Record<string, unknown> }[], profileSketch: string) {
  return features.filter(
    (f) =>
      f.type === 'sketch-core.sketch' &&
      f.id !== profileSketch &&
      (f.params as unknown as SketchData).entities.some((e) => !e.construction && (e.kind === 'line' || e.kind === 'arc')),
  );
}

/** Sweep dialog as in Inventor: profiles of one sketch, the path from another sketch, live preview. */
export function SweepDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const sketch = services.get('sketch');
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const params = useRef(editId ? (document.getFeature(editId)?.params as SweepParams | undefined) : undefined).current;
  const sketchId = params?.sketchId ?? String(props.sketchId);
  const candidates = pathCandidates(document.listFeatures(), sketchId);

  const [profiles, setProfiles] = useState<P2[]>(() => {
    if (params) return params.profiles.flatMap((p): P2[] => { const r = sketch.regionContaining(sketchId, p); return r ? [r.sample] : []; });
    const regions = sketch.regions(sketchId);
    return regions.length === 1 ? [regions[0]!.sample] : [];
  });
  const [path, setPath] = useState<string>(params?.pathSketchId ?? candidates.at(-1)?.id ?? '');
  const [hovered, setHovered] = useState<P2 | null>(null);
  const [operation, setOperation] = useState<FeatureOperation>(params?.operation ?? 'newBody');
  const [error, setError] = useState<string | null>(null);
  const featureId = useRef<string | null>(editId);
  const transaction = useRef<{ commit(): void; cancel(): void } | null>(null);

  useEffect(() => {
    transaction.current = document.transaction();
    return () => transaction.current?.cancel();
  }, [document]);

  useEffect(() => {
    if (profiles.length === 0 || !path) {
      if (featureId.current && !editId && document.getFeature(featureId.current)) {
        document.removeFeature(featureId.current);
        featureId.current = null;
      }
      return;
    }
    const next: SweepParams = { sketchId, profiles, pathSketchId: path, operation };
    if (featureId.current && document.getFeature(featureId.current)) document.updateFeature(featureId.current, next);
    else featureId.current = document.addFeature('feature-sweep.sweep', next).id;
  }, [profiles, path, operation]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    sketch.highlightRegions({ featureId: sketchId, selected: profiles, hovered });
  }, [sketch, sketchId, profiles, hovered]);
  useEffect(() => () => sketch.highlightRegions(null), [sketch]);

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
    return () => view.setInteraction(null);
  }, [services, sketch, sketchId]);

  const ok = () => {
    if (profiles.length === 0) return setError(t('feature-sweep.noProfile'));
    if (!path) return setError(t('feature-sweep.noPath'));
    transaction.current?.commit();
    onClose();
  };

  return (
    <DialogForm onOk={ok} onCancel={onClose} error={error}>
      <Field label={t('feature-sweep.profile')}>
        <span data-testid="profile-count">{t('feature-sweep.profiles', { count: profiles.length })}</span>
      </Field>
      <Field label={t('feature-sweep.path')}>
        <select name="path" value={path} onChange={(e) => setPath(e.target.value)}>
          {!path && <option value="">{t('feature-sweep.pathMissing')}</option>}
          {candidates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('uikit.operation')}>
        <OperationPicker value={operation} onChange={setOperation} />
      </Field>
    </DialogForm>
  );
}
