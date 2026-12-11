/**
 * Small option box for sketch tools that need values (Inventor shows these as
 * mini dialogs): fillet radius, chamfer distance, polygon sides, rotation angle,
 * pattern counts and spacings, plus "Continue" for tools that work on a selection.
 */
import { useTranslation } from 'react-i18next';
import { LengthInput } from '@ui/kit';
import { SELECTION_TOOLS, type SessionState, type ToolOptions as Options } from './controller';
import { getController } from './state';

type Field = { key: keyof Options; kind: 'length' | 'count' | 'angle'; min?: number };

const FIELDS: Partial<Record<SessionState['tool'], Field[]>> = {
  polygon: [{ key: 'sides', kind: 'count', min: 3 }],
  sketchFillet: [{ key: 'radius', kind: 'length' }],
  sketchChamfer: [{ key: 'distance', kind: 'length' }],
  rotate: [{ key: 'angle', kind: 'angle' }],
  patternRect: [
    { key: 'count1', kind: 'count', min: 1 },
    { key: 'spacing1', kind: 'length' },
    { key: 'count2', kind: 'count', min: 1 },
    { key: 'spacing2', kind: 'length' },
  ],
  patternPolar: [
    { key: 'count', kind: 'count', min: 2 },
    { key: 'polarAngle', kind: 'angle' },
  ],
};

export function ToolOptions({ session }: { session: SessionState }) {
  const { t } = useTranslation();
  const controller = getController()!;
  const fields = FIELDS[session.tool] ?? [];
  const selecting = session.stage === 'select' && SELECTION_TOOLS.includes(session.tool);
  const selected = session.selected.filter((h) => h.kind === 'entity').length;
  const showOk = session.tool === 'patternRect' && session.stage === 'act';
  if (fields.length === 0 && !selecting) return null;
  return (
    <div className="sketch-options" data-testid="tool-options" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <div className="sketch-options-title">{t(`sketch-core.${session.tool}`)}</div>
      {SELECTION_TOOLS.includes(session.tool) && <div className="sketch-options-hint">{t('sketch-core.option.selected', { count: selected })}</div>}
      {fields.map((f) => (
        <label key={f.key} className="sketch-options-field">
          <span>{t(`sketch-core.option.${f.key}`)}</span>
          {f.kind === 'length' ? (
            <LengthInput name={f.key} value={session.options[f.key]} positive onChange={(mm) => mm !== null && controller.setOption(f.key, mm)} />
          ) : (
            <input
              name={f.key}
              type="number"
              step={f.kind === 'count' ? 1 : 'any'}
              min={f.min}
              defaultValue={session.options[f.key]}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && (f.min === undefined || v >= f.min)) controller.setOption(f.key, f.kind === 'count' ? Math.round(v) : v);
              }}
            />
          )}
          {f.kind === 'angle' && <span className="unit">°</span>}
        </label>
      ))}
      {selecting && (
        <button type="button" data-testid="tool-continue" disabled={selected === 0} onClick={() => controller.confirmStep()}>
          {t('sketch-core.continue')}
        </button>
      )}
      {showOk && (
        <button type="button" className="primary" data-testid="tool-ok" onClick={() => controller.confirmStep()}>
          {t('sketch-core.ok')}
        </button>
      )}
    </div>
  );
}
