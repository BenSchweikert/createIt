---
name: neues-modul
description: Legt in createIt ein neues Modul nach Vorlage an (Befehl, Feature, Skizzenwerkzeug, Exporter, Importer, Analyse, Datenprofil oder Einstellungen) – mit Manifest, deutschen und englischen Texten und Tests. Aufruf z. B. "/neues-modul feature gewinde" oder "/neues-modul data drucker-prusa-mk4".
---

# Neues createIt-Modul anlegen

Argumente: `<art> <name>`. Fehlt etwas, frag nach Art und Zweck des Moduls.

## 1. Modul-Id festlegen

Die Id ist kebab-case und gleich dem Ordnernamen unter `src/modules/`. Präfix nach Art:

| Art | Präfix | Erweiterungspunkte |
| --- | --- | --- |
| `command` | `view-`, `app-`, `tool-` | `commands`, `ribbonGroups` |
| `feature` | `feature-` | `features`, `commands` (Phase 4) |
| `sketch-tool` | `sketch-` | `sketchTools`, `sketchConstraints`, `commands` (Phase 3) |
| `exporter` | `export-` | `exporters`, `commands` (Phase 2) |
| `importer` | `import-` | `importers`, `commands` |
| `analysis` | `analysis-` | `analyses`, `commands` (Phase 7) |
| `data` | `data-` | `printerProfiles`, `materials` |
| `settings` | wie das Thema | `settings` |

Prüfe in `src/core/extensions.ts`, ob der gebrauchte Erweiterungspunkt schon seinen vollen Vertrag hat. Ist er nur als „Planned“ markiert, erweitere zuerst den Vertrag dort (mit Tests) oder sag dem Nutzer, dass die Phase dafür noch fehlt.

## 2. Dateien anlegen

Kopiere `templates/index.ts.tmpl` nach `src/modules/<id>/index.ts` und `templates/module.test.ts.tmpl` nach `src/modules/<id>/<id>.test.ts`. Ersetze dabei:

- `__ID__` → Modul-Id
- `__LABEL_DE__` / `__LABEL_EN__` → Befehlsname wie in Inventor 2013 (deutsch/englisch)

Entferne Teile der Vorlage, die das Modul nicht braucht. Weitere Dateien (`ui/`, `worker/`, `schema.ts`, `icon`) liegen ebenfalls im Modulordner.

## 3. Regeln (werden durch Tests geprüft)

- Importe nur aus `@core/api`, aus dem eigenen Ordner und aus npm-Paketen. Nie aus anderen Modulen oder aus `src/core/*`, `src/shell/*`, `src/app/*` (`npm run lint:arch`).
- Ids von Befehlen und Ribbon-Gruppen beginnen mit `<id>.`.
- Jeder Text steht in `translations.de` **und** `translations.en`; Schlüssel beginnen mit `<id>.`. Begriffe wie in der deutschen bzw. englischen Inventor-2013-Oberfläche.
- Tastenkürzel nur nach Inventor-2013-Standard; keine Doppelbelegung (Konformitätstest).
- Einstellungen: global eindeutige Schlüssel (`gruppe.name`), gültige Standardwerte; Längen in mm mit `quantity: 'length'`, Winkel in Grad mit `quantity: 'angle'`. Geheimnisse (API-Schlüssel) mit `type: 'secret'` – sie werden nie exportiert.
- Icons: eigene SVG-Pfade für ein 24×24-Raster, keine Autodesk-Grafiken.
- Code, Kommentare und Commit-Nachrichten auf Englisch.
- Abhängigkeiten zu anderen Modulen nur über `requires` im Manifest.

## 4. Prüfen

```bash
npm run typecheck
npm test          # Unit-, Konformitäts- und Architekturtests
npm run e2e       # wenn das Modul etwas Bedienbares hinzufügt
```

Für bedienbare Funktionen einen Playwright-Ablauf in `tests/e2e/` ergänzen. Neue Tastenkürzel und Befehle in `docs/usage.md` (englisch) und `docs/bedienung.md` (deutsch) eintragen.
