import { useEffect, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import { ORIGIN_ITEMS, type OriginItem } from "../core/document";
import type { FeatureInstance } from "../core/geometry";
import type { SelectionItem } from "../core/services";
import { sameSelection } from "../core/selection";
import { commandContext, useApp } from "./context";
import { Icon } from "./Icon";

const ICONS: Record<string, string> = {
  part: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  folder: '<path d="M3 7h6l2 2h10v10H3z"/>',
  plane: '<path d="M3 15l6-8h12l-6 8z"/>',
  axis: '<path d="M4 20L20 4"/><path d="M16 4h4v4"/>',
  point: '<circle cx="12" cy="12" r="3"/>',
  end: '<path d="M5 12h14"/><path d="M5 9v6M19 9v6"/>',
  body: '<path d="M5 8l7-4 7 4v8l-7 4-7-4z"/>',
  feature: '<rect x="5" y="5" width="14" height="14" rx="1"/>',
};

function TreeIcon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg
      className="tree-icon"
      viewBox="0 0 24 24"
      width={16}
      height={16}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[name]! }}
    />
  );
}

const iconFor = (item: OriginItem) =>
  item === "center" ? "point" : item.length === 2 ? "plane" : "axis";
const isPlane = (item: OriginItem): item is "xy" | "xz" | "yz" =>
  item.length === 2;

interface MenuEntry {
  label: string;
  checked?: boolean;
  run: () => void;
}

export function ModelBrowser() {
  const app = useApp();
  const { document: doc, geometry, registry, services } = app;
  const { t } = useTranslation();
  const name = useStore(doc, (s) => s.name);
  const visible = useStore(doc, (s) => s.originVisible);
  const setVisible = useStore(doc, (s) => s.setOriginVisible);
  const hiddenBodies = useStore(doc, (s) => s.hiddenBodies);
  const setBodyVisible = useStore(doc, (s) => s.setBodyVisible);
  const features = useStore(doc, (s) => s.features);
  const bodies = useStore(geometry, (s) => s.bodies);
  const errors = useStore(geometry, (s) => s.errors);
  const [originOpen, setOriginOpen] = useState(false);
  const [bodiesOpen, setBodiesOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [localSelected, setLocalSelected] = useState<string | null>(null);
  const [selection, setSelection] = useState<SelectionItem[]>(() =>
    services.get("selection").get(),
  );
  const [menu, setMenu] = useState<{
    entries: MenuEntry[];
    x: number;
    y: number;
  } | null>(null);

  useEffect(
    () => services.get("selection").subscribe(setSelection),
    [services],
  );

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  const selected = (item: SelectionItem) =>
    selection.some((s) => sameSelection(s, item));
  const select = (item: SelectionItem, e?: MouseEvent) => {
    const service = services.get("selection");
    if (e && (e.ctrlKey || e.shiftKey)) {
      service.set(
        selected(item)
          ? selection.filter((s) => !sameSelection(s, item))
          : [...selection, item],
      );
    } else {
      service.set([item]);
    }
    setLocalSelected(null);
  };

  const editFeature = (feature: FeatureInstance) => {
    const def = registry.get("features", feature.type);
    if (def?.onEdit) def.onEdit(commandContext(app), feature.id);
    else if (def?.editPanel)
      services.get("ui").openDialog(def.editPanel, { featureId: feature.id });
  };

  const featureMenu = (feature: FeatureInstance): MenuEntry[] => {
    const def = registry.get("features", feature.type);
    const entries: MenuEntry[] = [];
    if (def?.onEdit || def?.editPanel) {
      entries.push({
        label: t(def.editLabelKey ?? "shell.browser.editFeature"),
        run: () => editFeature(feature),
      });
    }
    entries.push({
      label: t("shell.browser.suppress"),
      checked: !!feature.suppressed,
      run: () =>
        services.get("document").setSuppressed(feature.id, !feature.suppressed),
    });
    entries.push({
      label: t("shell.browser.delete"),
      run: () => services.get("document").removeFeature(feature.id),
    });
    return entries;
  };

  const openMenu = (e: MouseEvent, entries: MenuEntry[]) => {
    e.preventDefault();
    setMenu({ entries, x: e.clientX, y: e.clientY });
  };

  // Features used up by a later feature (a sketch by its extrusion) are shown below it, as in Inventor.
  const consumedBy = new Map<string, string>();
  for (const feature of features) {
    for (const id of registry
      .get("features", feature.type)
      ?.consumes?.(feature.params) ?? [])
      consumedBy.set(id, feature.id);
  }
  const children = (parentId: string) =>
    features.filter((f) => consumedBy.get(f.id) === parentId);

  const featureRow = (feature: FeatureInstance) => {
    const error = errors.find((e) => e.featureId === feature.id);
    const def = registry.get("features", feature.type);
    const item: SelectionItem = { kind: "feature", id: feature.id };
    const nested = children(feature.id);
    const open = expanded.has(feature.id);
    return (
      <li
        key={feature.id}
        role="treeitem"
        aria-selected={selected(item)}
        aria-expanded={nested.length > 0 ? open : undefined}
      >
        <div
          className={`tree-row${selected(item) ? " selected" : ""}${error ? " error" : ""}${feature.suppressed ? " suppressed" : ""}`}
          data-feature={feature.name}
          title={error?.message}
          onClick={(e) => select(item, e)}
          onDoubleClick={() => editFeature(feature)}
          onContextMenu={(e) => {
            if (!selected(item)) select(item);
            openMenu(e, featureMenu(feature));
          }}
        >
          {nested.length > 0 ? (
            <span
              className="tree-toggle"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((prev) => {
                  const next = new Set(prev);
                  if (next.has(feature.id)) next.delete(feature.id);
                  else next.add(feature.id);
                  return next;
                });
              }}
            >
              {open ? "−" : "+"}
            </span>
          ) : (
            <span className="tree-toggle" />
          )}
          {def?.icon ? (
            <Icon svg={def.icon} size={16} />
          ) : (
            <TreeIcon name="feature" />
          )}
          <span className="tree-label">{feature.name}</span>
        </div>
        {nested.length > 0 && open && (
          <ul role="group">{nested.map(featureRow)}</ul>
        )}
      </li>
    );
  };

  return (
    <aside className="browser" aria-label={t("shell.browser.title")}>
      <div className="browser-header">{t("shell.browser.title")}</div>
      <ul className="tree" role="tree">
        <li role="treeitem" aria-expanded="true">
          <div className="tree-row">
            <TreeIcon name="part" />
            <span className="tree-label" data-testid="part-name">
              {name}
            </span>
          </div>
          <ul role="group">
            {bodies.length > 0 && (
              <li role="treeitem" aria-expanded={bodiesOpen}>
                <div
                  className="tree-row"
                  onClick={() => setBodiesOpen(!bodiesOpen)}
                  data-testid="bodies-folder"
                >
                  <span className="tree-toggle">{bodiesOpen ? "−" : "+"}</span>
                  <TreeIcon name="folder" />
                  <span className="tree-label">
                    {t("shell.browser.bodies", { count: bodies.length })}
                  </span>
                </div>
                {bodiesOpen && (
                  <ul role="group">
                    {bodies.map((body) => {
                      const shown = !hiddenBodies.includes(body.id);
                      return (
                        <li key={body.id} role="treeitem">
                          <div
                            className={`tree-row${shown ? "" : " hidden-item"}`}
                            data-body={body.name}
                            onContextMenu={(e) =>
                              openMenu(e, [
                                {
                                  label: t("shell.browser.visibility"),
                                  checked: shown,
                                  run: () => setBodyVisible(body.id, !shown),
                                },
                                ...(bodies.length > 1
                                  ? [
                                      {
                                        label: t("shell.browser.isolate"),
                                        run: () =>
                                          bodies.forEach((b) =>
                                            setBodyVisible(
                                              b.id,
                                              b.id === body.id,
                                            ),
                                          ),
                                      },
                                    ]
                                  : []),
                                ...(hiddenBodies.length > 0
                                  ? [
                                      {
                                        label: t("shell.browser.showAll"),
                                        run: () =>
                                          bodies.forEach((b) =>
                                            setBodyVisible(b.id, true),
                                          ),
                                      },
                                    ]
                                  : []),
                              ])
                            }
                          >
                            <span className="tree-toggle" />
                            <TreeIcon name="body" />
                            <span
                              className="tree-label"
                              title={body.mesh ? t("shell.browser.meshBodyHint") : undefined}
                            >
                              {t(body.mesh ? "shell.browser.meshBody" : "shell.browser.body", { n: body.name })}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            )}
            <li role="treeitem" aria-expanded={originOpen}>
              <div
                className="tree-row"
                onClick={() => setOriginOpen(!originOpen)}
              >
                <span className="tree-toggle">{originOpen ? "−" : "+"}</span>
                <TreeIcon name="folder" />
                <span className="tree-label">{t("shell.browser.origin")}</span>
              </div>
              {originOpen && (
                <ul role="group">
                  {ORIGIN_ITEMS.map((item) => {
                    const isSel = isPlane(item)
                      ? selected({ kind: "originPlane", id: item })
                      : localSelected === item;
                    return (
                      <li key={item} role="treeitem" aria-selected={isSel}>
                        <div
                          className={`tree-row${isSel ? " selected" : ""}${visible[item] ? "" : " hidden-item"}`}
                          data-origin={item}
                          onClick={(e) =>
                            isPlane(item)
                              ? select({ kind: "originPlane", id: item }, e)
                              : setLocalSelected(item)
                          }
                          onContextMenu={(e) => {
                            if (isPlane(item))
                              select({ kind: "originPlane", id: item });
                            openMenu(e, [
                              {
                                label: t("shell.browser.visibility"),
                                checked: visible[item],
                                run: () => setVisible(item, !visible[item]),
                              },
                            ]);
                          }}
                        >
                          <span className="tree-toggle" />
                          <TreeIcon name={iconFor(item)} />
                          <span className="tree-label">
                            {t(`shell.origin.${item}`)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
            {features.filter((f) => !consumedBy.has(f.id)).map(featureRow)}
            <li role="treeitem">
              <div className="tree-row end-of-part">
                <span className="tree-toggle" />
                <TreeIcon name="end" />
                <span className="tree-label">
                  {t("shell.browser.endOfPart")}
                </span>
              </div>
            </li>
          </ul>
        </li>
      </ul>
      {menu && (
        <div
          className="context-menu"
          role="menu"
          style={{ left: menu.x, top: menu.y }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {menu.entries.map((entry) => (
            <button
              key={entry.label}
              type="button"
              role={
                entry.checked === undefined ? "menuitem" : "menuitemcheckbox"
              }
              aria-checked={entry.checked}
              onClick={() => {
                setMenu(null);
                entry.run();
              }}
            >
              <span className="check">{entry.checked ? "✓" : ""}</span>
              {entry.label}
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
