import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type PanelProps, type Parameter } from '@core/api';
import { Field } from '@ui/kit';
import { buildActions, planParameters } from './build';
import { AiError, type AiSettings, type OpenAiSettings, type Provider, type Upload } from './ai';
import { manualPrompt, parsePlan } from './parse';
import { copyText } from './clipboard';
import { requestPlan } from './request';
import type { Plan } from './plan';

const ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp,image/gif';
/** Long edge the API works with best; larger photos are scaled down before upload. */
const MAX_EDGE = 1568;
const MAX_PDF_BYTES = 30 * 1024 * 1024;

const base64 = (buffer: ArrayBuffer) => {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

async function readUpload(file: File): Promise<Upload> {
  const type = file.type as Upload['mediaType'];
  if (type === 'application/pdf') {
    if (file.size > MAX_PDF_BYTES) throw new Error('pdfTooLarge');
    return { name: file.name, mediaType: type, data: base64(await file.arrayBuffer()) };
  }
  if (!ACCEPT.split(',').includes(type)) throw new Error('unsupported');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 3.5 * 1024 * 1024) return { name: file.name, mediaType: type, data: base64(await file.arrayBuffer()) };
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('unsupported'))), 'image/jpeg', 0.9),
  );
  return { name: file.name, mediaType: 'image/jpeg', data: base64(await blob.arrayBuffer()) };
}

type State =
  | { stage: 'input' }
  | { stage: 'running' }
  | { stage: 'result'; plan: Plan }
  | { stage: 'error'; message: string };

/**
 * KI-Import: drawings, PDFs or photos → Claude → a build plan the user reviews, then
 * sketches with dimensions, extrusions/revolutions and user parameters (one undo step).
 */
export function ImportDialog({ onClose }: PanelProps) {
  const { services, settings } = useModule();
  const { t, i18n } = useTranslation();
  const read = <T,>(key: string, fallback: T): T => {
    try {
      return settings.get(key) as T;
    } catch {
      return fallback;
    }
  };
  const enabled = read('ai.enabled', false);
  const provider = read<Provider>('ai.provider', 'anthropic');
  const apiKey = read('ai.apiKey', '');
  const local: OpenAiSettings = { endpoint: read('ai.localEndpoint', ''), model: read('ai.localModel', ''), apiKey: read('ai.localApiKey', '') };
  const anthropicModel = read('ai.customModel', '').trim() || read('ai.model', 'claude-opus-5-5');
  const configured = provider === 'manual' || (provider === 'openai' ? !!local.endpoint.trim() : !!apiKey);
  const confirmRequired = read('ai.confirmUpload', true);
  // Local server: list its models (also shows early whether it is reachable).
  const [models, setModels] = useState<{ list: string[]; chosen: string; error?: string } | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [notes, setNotes] = useState('');
  const [reference, setReference] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [answer, setAnswer] = useState('');
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [showPrompt, setShowPrompt] = useState(false);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [state, setState] = useState<State>({ stage: 'input' });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (!enabled || provider !== 'openai' || !local.endpoint.trim()) return;
    const controller = new AbortController();
    void import('./openai')
      .then(({ listModels }) => listModels(local, controller.signal))
      .then((list) => setModels({ list, chosen: local.model && !list.includes(local.model) ? local.model : local.model || list[0] || '' }))
      .catch((error: unknown) => !controller.signal.aborted && setModels({ list: [], chosen: local.model, error: (error as Error).message }));
    return () => controller.abort();
    // Settings are read once per opening of the dialog.
  }, [enabled, provider]);

  const document = services.get('document');

  if (!enabled || !configured) {
    return (
      <div className="kit-form ai-import" data-testid="ai-import">
        <div className="kit-fields">
          <p data-testid="ai-disabled">{t(!enabled ? 'import-ai.disabled' : provider === 'openai' ? 'import-ai.noServer' : 'import-ai.noKey')}</p>
          <p className="ai-hint">{t(provider === 'openai' ? 'import-ai.privacyLocal' : 'import-ai.privacy')}</p>
        </div>
        <div className="kit-buttons">
          <button
            type="button"
            className="primary"
            onClick={() => {
              onClose();
              services.get('ui').openOptions();
            }}
          >
            {t('import-ai.openOptions')}
          </button>
          <button type="button" onClick={onClose}>
            {t('import-ai.cancel')}
          </button>
        </div>
      </div>
    );
  }

  const planRequest = () => ({
    files: [] as Upload[],
    notes,
    reference,
    language: i18n.language.startsWith('de') ? 'German' : 'English',
    existingParameters: document.parameters().map((p) => p.name),
  });

  const errorMessage = (error: unknown) => {
    const code = error instanceof AiError ? error.code : (error as Error).message;
    const known = ['auth', 'rateLimit', 'refusal', 'truncated', 'invalid', 'network', 'api', 'pdfTooLarge', 'unsupported'];
    const detail = error instanceof AiError && error.message ? ` (${error.message})` : '';
    return t(known.includes(code) ? `import-ai.error.${code}` : 'import-ai.error.api') + detail;
  };

  const analyse = async () => {
    const controller = new AbortController();
    abort.current = controller;
    setState({ stage: 'running' });
    try {
      const uploads = await Promise.all(files.map(readUpload));
      const ai: AiSettings =
        provider === 'openai'
          ? { provider, openai: { ...local, model: models?.chosen ?? local.model } }
          : {
              provider: 'anthropic',
              anthropic: { apiKey, model: anthropicModel, effort: read('ai.effort', 'high'), endpoint: read('ai.endpoint', '') },
            };
      const plan = await requestPlan(
        { ...planRequest(), files: uploads },
        ai,
        controller.signal,
      );
      setState({ stage: 'result', plan });
    } catch (error) {
      if (error instanceof AiError && error.code === 'aborted') return setState({ stage: 'input' });
      setState({ stage: 'error', message: errorMessage(error) });
    }
  };

  const apply = (plan: Plan) => {
    const tx = document.transaction();
    try {
      const existing = document.parameters();
      const added = planParameters(plan).filter((p) => !existing.some((e) => e.name === p.name));
      if (added.length > 0) {
        const errors = document.setParameters([...existing, ...added] as Parameter[]);
        if (errors.size > 0) throw new Error([...errors].map(([name, message]) => `${name}: ${message}`).join('; '));
      }
      let sketchId = '';
      for (const action of buildActions(plan, (text) => document.evaluateLength(text, 'mm'))) {
        if (action.kind === 'sketch') sketchId = document.addFeature('sketch-core.sketch', action.data as unknown as Record<string, unknown>).id;
        else document.addFeature(action.type, action.params(sketchId), action.expressions);
      }
      tx.commit();
      onClose();
    } catch (error) {
      tx.cancel();
      setState({ stage: 'error', message: t('import-ai.error.apply', { message: (error as Error).message }) });
    }
  };

  if (state.stage === 'result') {
    const { plan } = state;
    return (
      <div className="kit-form ai-import" data-testid="ai-import">
        <div className="kit-fields ai-result" data-testid="ai-result">
          <p className="ai-summary">{plan.summary}</p>
          {plan.parameters.length > 0 && (
            <>
              <h4>{t('import-ai.parameters')}</h4>
              <ul>
                {plan.parameters.map((p) => (
                  <li key={p.name}>
                    <code>{p.name}</code> = {p.value} {p.unit === 'ul' ? '' : p.unit} {p.comment && <span className="ai-comment">– {p.comment}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
          <h4>{t('import-ai.steps')}</h4>
          <ol data-testid="ai-steps">
            {plan.steps.map((s, i) => (
              <li key={i}>
                {s.name} <span className="ai-comment">({t(`import-ai.step.${s.type}`)}, {t(`import-ai.operation.${s.operation}`)})</span>
              </li>
            ))}
          </ol>
          {plan.assumptions.length > 0 && (
            <>
              <h4>{t('import-ai.assumptions')}</h4>
              <ul className="ai-assumptions">
                {plan.assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="kit-buttons">
          <button type="button" className="primary" data-testid="ai-apply" onClick={() => apply(plan)}>
            {t('import-ai.apply')}
          </button>
          <button type="button" onClick={() => setState({ stage: 'input' })}>
            {t('import-ai.back')}
          </button>
        </div>
      </div>
    );
  }

  if (provider === 'manual') {
    const prompt = manualPrompt(planRequest());
    return (
      <div className="kit-form ai-import" data-testid="ai-import">
        <div className="kit-fields">
          <p className="ai-hint">{t('import-ai.manualIntro')}</p>
          <Field label={t('import-ai.notes')}>
            <textarea name="notes" rows={3} value={notes} placeholder={t('import-ai.notesPlaceholder')} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <Field label={t('import-ai.reference')}>
            <input name="reference" value={reference} placeholder={t('import-ai.referencePlaceholder')} onChange={(e) => setReference(e.target.value)} />
          </Field>
          <div className="ai-manual-actions">
            <button
              type="button"
              data-testid="ai-copy-prompt"
              onClick={() =>
                void copyText(prompt).then((ok) => {
                  setCopied(ok ? 'copied' : 'failed');
                  if (!ok) {
                    // let the user copy by hand: show the prompt with everything selected
                    setShowPrompt(true);
                    requestAnimationFrame(() => {
                      promptRef.current?.focus();
                      promptRef.current?.select();
                    });
                  }
                })
              }
            >
              {copied === 'copied' ? t('import-ai.copied') : t('import-ai.copyPrompt')}
            </button>
            <a href="https://claude.ai/new" target="_blank" rel="noreferrer noopener">
              {t('import-ai.openClaude')}
            </a>
          </div>
          {copied === 'failed' && (
            <p className="ai-hint" data-testid="ai-copy-failed">
              {t('import-ai.copyFailed')}
            </p>
          )}
          <details open={showPrompt} onToggle={(e) => setShowPrompt(e.currentTarget.open)}>
            <summary>{t('import-ai.showPrompt')}</summary>
            <textarea ref={promptRef} readOnly rows={6} value={prompt} data-testid="ai-prompt" onFocus={(e) => e.target.select()} />
          </details>
          <Field label={t('import-ai.answer')}>
            <textarea name="answer" rows={5} value={answer} placeholder={t('import-ai.answerPlaceholder')} onChange={(e) => setAnswer(e.target.value)} />
          </Field>
          {state.stage === 'error' && (
            <p className="ai-error" role="alert" data-testid="ai-error">
              {state.message}
            </p>
          )}
        </div>
        <div className="kit-buttons">
          <button
            type="button"
            className="primary"
            data-testid="ai-read-answer"
            disabled={!answer.trim()}
            onClick={() => {
              try {
                setState({ stage: 'result', plan: parsePlan(answer) });
              } catch (error) {
                setState({ stage: 'error', message: errorMessage(error) });
              }
            }}
          >
            {t('import-ai.readAnswer')}
          </button>
          <button type="button" onClick={onClose}>
            {t('import-ai.cancel')}
          </button>
        </div>
      </div>
    );
  }

  const running = state.stage === 'running';
  return (
    <div className="kit-form ai-import" data-testid="ai-import">
      <div className="kit-fields">
        <Field label={t('import-ai.files')}>
          <input
            type="file"
            name="files"
            multiple
            accept={ACCEPT}
            disabled={running}
            onChange={(e) => setFiles([...(e.target.files ?? [])])}
          />
        </Field>
        <Field label={t('import-ai.notes')}>
          <textarea name="notes" rows={3} value={notes} disabled={running} placeholder={t('import-ai.notesPlaceholder')} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Field label={t('import-ai.reference')}>
          <input name="reference" value={reference} disabled={running} placeholder={t('import-ai.referencePlaceholder')} onChange={(e) => setReference(e.target.value)} />
        </Field>
        {provider === 'openai' && (
          <Field label={t('import-ai.localModel')}>
            {models && models.list.length > 0 ? (
              <select name="model" value={models.chosen} disabled={running} onChange={(e) => setModels({ ...models, chosen: e.target.value })}>
                {[...new Set([models.chosen, ...models.list])].filter(Boolean).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : (
              <span className="ai-hint" data-testid="ai-model-status">
                {models ? (models.error ? t('import-ai.serverUnreachable', { server: local.endpoint }) : local.model || '–') : t('import-ai.connecting')}
              </span>
            )}
          </Field>
        )}
        {confirmRequired && (
          <label className="ai-confirm">
            <input type="checkbox" name="confirm" checked={confirmed} disabled={running} onChange={(e) => setConfirmed(e.target.checked)} />
            {provider === 'openai'
              ? t('import-ai.confirmLocal', { server: local.endpoint })
              : t('import-ai.confirm', { model: anthropicModel })}
          </label>
        )}
        {running && <p className="ai-running" data-testid="ai-running">{t('import-ai.running')}</p>}
        {state.stage === 'error' && (
          <p className="ai-error" role="alert" data-testid="ai-error">
            {state.message}
          </p>
        )}
      </div>
      <div className="kit-buttons">
        <button
          type="button"
          className="primary"
          data-testid="ai-analyse"
          disabled={running || files.length === 0 || (confirmRequired && !confirmed)}
          onClick={() => void analyse()}
        >
          {t('import-ai.analyse')}
        </button>
        <button type="button" onClick={() => (running ? abort.current?.abort() : onClose())}>
          {t('import-ai.cancel')}
        </button>
      </div>
    </div>
  );
}
