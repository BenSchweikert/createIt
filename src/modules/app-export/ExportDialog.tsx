import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  formatVolume,
  useModule,
  type ExportRequest,
  type ExportResult,
  type LengthUnit,
  type PanelProps,
  type PickItem,
  type SettingValue,
} from "@core/api";
import {
  Field,
  LengthInput,
  useFormatLength,
  usePicker,
  useShowAsSelection,
} from "@ui/kit";
import { fitsBuildVolume, tessellationFor, type Resolution } from "./presets";

const UNITS: LengthUnit[] = ["mm", "cm", "m", "in"];
const RESOLUTIONS: Resolution[] = ["high", "medium", "low", "custom"];
const NO_OPTIONS: never[] = [];

type Face = Extract<PickItem, { kind: "face" }>;
const isPlanarFace = (i: PickItem): i is Face => i.kind === "face" && !!i.plane;

/**
 * Export for 3D printing: format, resolution and unit, a live printability check
 * of exactly the mesh that will be written, then download.
 */
export function ExportDialog({ onClose }: PanelProps) {
  const { services, settings, contributions } = useModule();
  const { t, i18n } = useTranslation();
  const formatLength = useFormatLength();
  const read = <T extends SettingValue>(key: string, fallback: T): T => {
    try {
      return settings.get<T>(key);
    } catch {
      return fallback;
    }
  };
  const exporters = contributions.list("exporters");
  const [exporterId, setExporterId] = useState(() => {
    const preferred = read("export.defaultFormat", "");
    return exporters.some((e) => e.id === preferred)
      ? preferred
      : (exporters[0]?.id ?? "");
  });
  const [resolution, setResolution] = useState<Resolution>(
    () => read("export.resolution", "high") as Resolution,
  );
  const [chord, setChord] = useState<number | null>(() =>
    read("export.chordTolerance", 0.01),
  );
  const [angular, setAngular] = useState<number>(() =>
    read("export.angularTolerance", 5),
  );
  const [unit, setUnit] = useState<LengthUnit>(
    () => read("export.unit", "mm") as LengthUnit,
  );
  const [options, setOptions] = useState<Record<string, SettingValue>>({});
  const [result, setResult] = useState<ExportResult | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  // A planar face (picked here or selected before) to lay on the print bed.
  const [preselected] = useState(() =>
    services
      .get("selection")
      .get()
      .filter((s): s is Face => s.kind === "face" && isPlanarFace(s))
      .slice(0, 1),
  );
  const { items: bedFaces, setItems: setBedFaces } = usePicker({
    kinds: ["face"],
    accept: isPlanarFace,
    single: true,
    initial: preselected,
  });
  useShowAsSelection(bedFaces);
  const layFlat = bedFaces[0]?.plane?.normal;
  // With several bodies, the visible ones are exported by default (Inventor: hide, then export).
  const [allBodies] = useState(() => services.get("kernel").bodies());
  const [bodyIds, setBodyIds] = useState<string[]>(() => {
    const document = services.get("document");
    const visible = allBodies
      .filter((b) => document.isBodyVisible(b.id))
      .map((b) => b.id);
    return visible.length > 0 ? visible : allBodies.map((b) => b.id);
  });
  const chosenBodies = allBodies.length > 1 ? bodyIds : null;

  const exporter = exporters.find((e) => e.id === exporterId);
  const exporterOptions = exporter?.options ?? NO_OPTIONS; // stable reference for useMemo
  const printer = contributions.get(
    "printerProfiles",
    read("print.printerProfile", ""),
  );
  const partName = services.get("document").partName();

  const request: ExportRequest | null = useMemo(() => {
    if (!exporter || chord === null) return null;
    const optionValues = Object.fromEntries(
      exporterOptions.map((o) => [o.key, options[o.key] ?? o.default]),
    );
    return {
      exporterId: exporter.id,
      name: partName,
      unit,
      tessellation: tessellationFor(resolution, {
        chordTolerance: chord,
        angularTolerance: angular,
      }),
      options: optionValues,
      ...(layFlat ? { layFlat } : {}),
      ...(chosenBodies ? { bodyIds: chosenBodies } : {}),
    };
  }, [
    exporter,
    exporterOptions,
    options,
    chord,
    angular,
    resolution,
    unit,
    partName,
    layFlat?.join(","),
    chosenBodies?.join(","),
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live check: tessellate and write exactly what will be saved.
  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    setChecking(true);
    const timer = setTimeout(() => {
      services
        .get("kernel")
        .export(request)
        .then(
          (r) => !cancelled && (setResult(r), setFailure(null)),
          (e: Error) => !cancelled && (setResult(null), setFailure(e.message)),
        )
        .finally(() => !cancelled && setChecking(false));
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [request, services]);

  const save = () => {
    if (!result || !exporter) return;
    const url = URL.createObjectURL(
      new Blob([result.data as BlobPart], { type: exporter.mimeType }),
    );
    const a = document.createElement("a");
    a.href = url;
    // A single body of several gets its number, so the parts of a print can be saved side by side.
    const single =
      chosenBodies?.length === 1
        ? allBodies.find((b) => b.id === chosenBodies[0])
        : undefined;
    a.download = `${partName}${single ? `_${single.name}` : ""}.${exporter.extension}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onClose();
  };

  const report = result?.report;
  const size = report
    ? ([0, 1, 2].map((k) => report.bbox.max[k]! - report.bbox.min[k]!) as [
        number,
        number,
        number,
      ])
    : null;
  const deviation =
    result && result.exactVolume > 0
      ? Math.abs(report!.volume - result.exactVolume) / result.exactVolume
      : 0;
  const fits =
    size && printer ? fitsBuildVolume(size, printer.buildVolume) : null;
  const ok = (value: boolean) => (
    <span className={value ? "check-ok" : "check-fail"}>
      {value ? `✓ ${t("app-export.yes")}` : `✗ ${t("app-export.no")}`}
    </span>
  );

  return (
    <form
      className="kit-form export-dialog"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div className="kit-fields">
        <Field label={t("app-export.format")}>
          <select
            name="format"
            value={exporterId}
            onChange={(e) => setExporterId(e.target.value)}
          >
            {exporters.map((e) => (
              <option key={e.id} value={e.id}>
                {t(e.labelKey)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("app-export.resolution")}>
          <select
            name="resolution"
            value={resolution}
            onChange={(e) => setResolution(e.target.value as Resolution)}
          >
            {RESOLUTIONS.map((r) => (
              <option key={r} value={r}>
                {t(`app-export.resolution.${r}`)}
              </option>
            ))}
          </select>
        </Field>
        {resolution === "custom" && (
          <>
            <Field label={t("app-export.chordTolerance")}>
              <LengthInput
                name="chordTolerance"
                value={chord ?? 0.01}
                positive
                onChange={setChord}
              />
            </Field>
            <Field label={t("app-export.angularTolerance")}>
              <input
                name="angularTolerance"
                type="number"
                min={0.5}
                max={45}
                step={0.5}
                value={angular}
                onChange={(e) =>
                  setAngular(
                    Math.min(45, Math.max(0.5, Number(e.target.value) || 5)),
                  )
                }
              />
            </Field>
          </>
        )}
        <Field label={t("app-export.unit")}>
          <select
            name="unit"
            value={unit}
            onChange={(e) => setUnit(e.target.value as LengthUnit)}
          >
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {t(`app-export.unit.${u}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("app-export.layFlat")}>
          <span data-testid="export-lay-flat">
            {layFlat
              ? t("app-export.layFlat.face")
              : t("app-export.layFlat.asModelled")}
            {layFlat && (
              <button
                type="button"
                className="link"
                onClick={() => setBedFaces([])}
              >
                {t("app-export.layFlat.reset")}
              </button>
            )}
          </span>
        </Field>
        {allBodies.length > 1 && (
          <Field label={t("app-export.bodies")}>
            <span className="export-bodies" data-testid="export-bodies">
              {allBodies.map((b) => (
                <label key={b.id}>
                  <input
                    type="checkbox"
                    name={`body-${b.name}`}
                    checked={bodyIds.includes(b.id)}
                    onChange={(e) =>
                      setBodyIds((prev) =>
                        e.target.checked
                          ? allBodies
                              .map((x) => x.id)
                              .filter((id) => id === b.id || prev.includes(id))
                          : prev.filter((id) => id !== b.id),
                      )
                    }
                  />
                  {t("app-export.body", { n: b.name })}
                </label>
              ))}
            </span>
          </Field>
        )}
        {exporterOptions.map((o) => (
          <Field key={o.key} label={t(o.labelKey)}>
            <input
              type="checkbox"
              name={o.key}
              checked={(options[o.key] ?? o.default) === true}
              onChange={(e) =>
                setOptions((prev) => ({ ...prev, [o.key]: e.target.checked }))
              }
            />
          </Field>
        ))}
      </div>

      <section
        className="export-report"
        aria-live="polite"
        data-testid="export-report"
      >
        <div className="kit-section">{t("app-export.check")}</div>
        {failure && (
          <div className="kit-error">
            {failure === "The part has no bodies to export"
              ? t("app-export.empty")
              : failure === "No bodies selected for export"
                ? t("app-export.noBodies")
                : failure}
          </div>
        )}
        {!failure && !report && <div>{t("app-export.checking")}</div>}
        {report && result && size && (
          <dl>
            <dt>{t("app-export.watertight")}</dt>
            <dd data-testid="export-watertight">
              {ok(report.watertight)}
              {!report.watertight &&
                ` (${t("app-export.openEdges", { open: report.boundaryEdges + report.nonManifoldEdges, flipped: report.inconsistentEdges })})`}
            </dd>
            <dt>{t("app-export.volume")}</dt>
            <dd data-testid="export-volume">
              {formatVolume(report.volume, "mm", 2, i18n.language)}{" "}
              <span className="muted">
                (
                {t("app-export.deviation", {
                  value:
                    deviation * 100 < 0.001
                      ? `< ${(0.001).toLocaleString(i18n.language)}`
                      : (deviation * 100).toLocaleString(i18n.language, {
                          maximumFractionDigits: 3,
                        }),
                })}
                )
              </span>
            </dd>
            <dt>{t("app-export.size")}</dt>
            <dd data-testid="export-size">
              {size.map((v) => formatLength(v)).join(" × ")}
            </dd>
            {printer && (
              <>
                <dt>{t("app-export.fits", { printer: printer.name })}</dt>
                <dd>{ok(fits === true)}</dd>
              </>
            )}
            <dt>{t("app-export.triangles")}</dt>
            <dd>{report.triangles.toLocaleString(i18n.language)}</dd>
            <dt>{t("app-export.fileSize")}</dt>
            <dd>
              {(result.data.byteLength / 1024).toLocaleString(i18n.language, {
                maximumFractionDigits: 1,
              })}{" "}
              KB
            </dd>
          </dl>
        )}
      </section>

      <div className="kit-buttons">
        <button
          type="submit"
          className="primary"
          disabled={!result || checking}
          data-testid="export-save"
        >
          {t("app-export.save")}
        </button>
        <button type="button" onClick={onClose}>
          {t("uikit.cancel")}
        </button>
      </div>
    </form>
  );
}
