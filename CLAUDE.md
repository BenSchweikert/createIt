# createIt

Browser-based parametric part modeler for 3D printing. Operation is inspired by Autodesk Inventor 2013
(ribbon, model browser, ViewCube, sketch → dimension → extrude, Inventor shortcuts); public texts
(README, docs, GitHub) say "inspired by" and carry the trademark disclaimer. Public
repository (GitHub BenSchweikert/createIt, AGPL-3.0-or-later): no secrets, private hosts or personal
data in code, docs, tests or commit messages. The application menu shows version and licence and
links the source (`src/shell/buildInfo.ts`, values from `package.json` via Vite `define`); every
build writes `third-party-licenses.txt` (`build/licenses.ts`).

Reference printer: Creality Ender-3 V3 KE (Klipper), slicers Creality Print and OrcaSlicer.

## Commands

```bash
./start.sh         # what the user runs: installs deps if needed, dev server + browser (prod | --lan)
npm run dev        # Vite dev server on http://localhost:5173
npm run typecheck  # tsc -b
npm test           # Vitest (unit + conformance) and architecture check (dependency-cruiser)
npm run e2e        # Playwright (starts the dev server itself)
npm run e2e:prod   # Playwright against the production build (vite preview)
npm run build
./build.sh docker|linux|win|mac|electron|all   # Docker image / Electron apps into release/
```

Electron lives in `electron/` with its own `package.json` (so the web project never downloads
Electron): `main.cjs` serves the copied web build (`electron/web/`, without `sw.js`) over the
privileged `app://createit/` scheme, sets no menu on Windows/Linux (accelerators would swallow the
app's Ctrl shortcuts) and opens external links in the system browser. On Linux `build.sh` runs
electron-builder in `electronuserland/builder:wine`, macOS there as `zip:arm64 zip:x64` (a dmg needs
macOS) with the `afterSign` hook `electron/signMac.cjs` signing the bundle ad hoc with rcodesign
(pinned version + SHA-256 in `build.sh`; electron-builder only signs on macOS).
Releases: push a tag `vX.Y.Z` (version in `package.json` first); `.github/workflows/release.yml`
builds Linux + macOS on ubuntu, Windows natively on windows-latest (Wine cannot start in the
builder container on GitHub runners), creates the GitHub release and pushes
`ghcr.io/benschweikert/createit`. `docker/nginx.conf`
must map `.mjs` (pdf.js worker) to JavaScript.

npm on this machine is Debian's npm 9 with an arborist bug; `.npmrc` sets `legacy-peer-deps=true`.
Node is 20.19, so Vitest stays on 4.x and Vite on 7.x.

Before calling a task done: `npm run typecheck && npm test && npm run e2e` must pass.
Commit at the end of every phase (user's standing request), after all checks are green.

## Architecture

- `src/core/` – small, stable core: extension point types, registry, module loader, settings,
  units, shortcuts, i18n, document store, services. Knows no concrete feature.
- `src/core/api/` – the only public API for modules (`@core/api`).
- `src/shell/` – application frame: ribbon, model browser, graphics window (three.js), ViewCube,
  status bar, options dialog. Renders whatever modules register; never imports a module.
- `src/app/` – bootstrap; discovers modules with `import.meta.glob` (no central list).
- `src/kernel/` – `GeometryKernel` interface, OpenCascade adapter (replicad), mesh check/weld.
  `src/kernel/api/` (`@kernel/api`) is the API for module worker code.
- `src/worker/` – geometry worker: `GeometryEngine` (regenerate feature list, export), discovers
  every `src/modules/*/worker.ts`. Messages typed in `src/core/workerProtocol.ts`.
- `src/ui-kit/` (`@ui/kit`) – shared dialog widgets for modules (LengthInput, OperationPicker …).
- `src/modules/<id>/` – every feature is a module (`defineModule` manifest in `index.ts`, optional
  `worker.ts` with feature builders / file writers). Folder name = id.

Sketches: `sketch-core` owns the sketch environment (controller with tools, PlaneGCS solver,
SVG overlay) and provides the `sketch` service; profiles come from `src/kernel/sketch2d.ts`
(`findRegions`), used both in the UI and in the worker. Features reference profiles by a sample
point inside the region. Tangency at a shared end point maps to PlaneGCS `angle_via_point`
(tangent + coincident would be reported as redundant). Modules can take over the left mouse button with
`view.setInteraction()`, draw with `overlays`, and provide services in `activate()`.

Features that modify a body return `{ replace, body }`; work features return `{ workPlane }`;
patterns/mirror read earlier tools via `context.toolsOf()`. Edges and faces are referenced by a
geometric fingerprint (edge midpoint, face centre, matched within 0.01 mm); transforms in replicad
delete their input, so the kernel clones first. Formulas: `src/core/expr.ts`; features keep them in
`FeatureInstance.expressions`, sketch dimensions in `expr`; `document.setParameters()` re-evaluates
all of them in one transaction (modules hook in with `onParametersChanged`).

History: every feature-list change is an undo step; dialogs with live preview wrap their changes
in `document.transaction()` (commit on OK, cancel on close). Project files: `src/core/projectFile.ts`
(format `createit-part`, per-feature `version` + `migrate`, unknown types kept).

Data flow: dialog → `services.get('document').addFeature()` (zod-validated) → document store →
kernel client (`src/app/kernelClient.ts`) → worker regenerates → geometry store → viewport and
model browser. Export: `services.get('kernel').export()` tessellates, welds, checks and writes in
the worker. OpenCascade WASM is ~23 MB (7 MB gzip) and only loaded by the worker.

Rules (enforced by tests):
- Modules import only from `@core/api`, `@ui/kit`, their own folder and npm packages; `worker.ts`
  only from `@kernel/api` (no React, no `@core/api`).
- Core depends on nothing in src; kernel only on core; shell never imports modules, kernel or
  worker; no cycles.
- Every FeatureDef has a builder and every ExporterDef a writer in the module's `worker.ts`.
- Command and ribbon group ids, and translation keys, start with the module id.
- Every text exists in German and English. UI terms follow the German and English Inventor 2013 UI
  (e.g. "Skizze fertig stellen" / "Finish Sketch", "Extrusion" / "Extrude").
- Shortcuts follow the Inventor 2013 defaults; no conflicts.
- Settings keys are global (`group.name`); lengths stored in mm, angles in degrees (settings) or
  radians (geometry). Display unit only affects display and input.
- Secrets (`type: 'secret'`, e.g. a future AI API key) stay in the browser: never exported, never
  in project files or the repo.

New module: use the project skill `/neues-modul <art> <name>`.

## Conventions

- Code, comments, commit messages in English. Everything published on GitHub (README, docs,
  release notes, repository description) defaults to English; the user manual exists as
  `docs/usage.md` (English) and `docs/bedienung.md` (German), keep both in step; the app UI stays German and English.
- Commit messages carry no AI attribution (no `Co-Authored-By: Claude`, no session links); the
  README's "Made with AI" section states the AI involvement instead.
- No Autodesk logos, icons or copied texts; own SVG icons only.
- Coordinates: Y up, front view looks along -Z (camera on +Z), as Inventor's default part template.
  Exported files keep the coordinates, so something modelled on the XY plane lies flat in the slicer.
- Tests: unit tests next to the code (`*.test.ts`), shared module checks in `tests/conformance/`,
  UI flows in `tests/e2e/`. `window.__createit` exposes read-only hooks for e2e tests.

## Phase status

1. ✅ Shell, navigation, ViewCube, options, module system, architecture test, `/neues-modul`
2. ✅ OpenCascade in a worker, primitives box/cylinder, STL/3MF export with printability check
3. ✅ Sketch environment on origin planes (PlaneGCS in the main thread), line/rectangle/circle/arc,
   constraints, dimensions, plus a first extrusion (profiles, direction, operation, live preview)
4. ✅ Revolve with construction-line axis, sketch on planar body faces (stored plane, not yet
   associative), undo/redo with transactions (document and sketch), save/open `.cit.json` with
   feature migrations, autosave in the browser, extrusion "through all", quick access toolbar
5. ✅ Hole (simple/counterbore/countersink at sketch points), fillet, chamfer, shell, rectangular
   and circular pattern, mirror, offset work planes (and tangent to cylindrical faces at an angle: `feature-workplane.tangent`, faces carry `cylinder` data from the kernel; sketches keep `planeRef` to their work plane and follow it via `resolveSketchPlane`; extrude extent `toNext` = long prism cut by the body, `kernel.piecesNear` keeps the piece at the sketch), user parameters with formulas (fx), suppress,
   edge/face/work-plane picking with pre-highlight
6. ✅ Remaining sketch tools: centre/tangent arc, centre rectangle, slot, polygon, 2D fillet and
   chamfer, project geometry (fixed), trim, extend, offset, move/copy/rotate, mirror (symmetric
   constraints), rectangular/circular sketch patterns (copies), tangent/collinear/concentric/
   symmetric constraints; pure operations in `sketch-core/ops.ts`, tool values in an option box
7. ✅ Marking menu (radial, gesture, Repeat via `CommandDef.repeatable`), print analysis
   (`analyses` extension point: per-triangle classes coloured with `view.setAnalysisColors`; module
   `analysis-print`: overhang against +Z, wall thickness by inward ray casting), PWA (manifest,
   `build/serviceWorker.ts` writes `sw.js` precaching the whole build, production only)
8. ✅ AI import (`import-ai`, Verwalten › Einfügen): files → Claude (`@anthropic-ai/sdk`, loaded
   lazily, browser call with the user's key, structured output = `plan.ts` zod schema, server-side
   refusal fallback) → `build.ts` turns the plan into dimensioned sketches, extrude/revolve and user
   parameters in one transaction. Settings `ai.*` (enabled=false, apiKey secret, model, effort,
   endpoint, confirmUpload). Provider `ai.provider`: `anthropic` (claude.ts) or `openai`
   (openai.ts: any OpenAI-compatible server, i.e. local models; fetch, `response_format`
   json_schema with a prompt-only retry, PDFs rendered to PNG with pdf.js in pdf.ts; settings
   `ai.localEndpoint`, `ai.localModel`, `ai.localApiKey`). `request.ts` dispatches and loads the
   client lazily. Provider `manual`: prompt (parse.ts `manualPrompt`) copied into claude.ai (Pro/Max
   plans have no API access), the answer pasted back and read with `parsePlan`. Extra setting
   `ai.customModel` overrides `ai.model`. E2E tests mock both APIs; the Anthropic SDK sends the key as a bearer token
9. ✅ Sweep (`feature-sweep`: profile sketch + path sketch, `pathFromSketch` chains lines/arcs,
   walked from the end near the profile plane; kernel `sweepRegions` = MakePipeShell) and loft
   (`feature-loft`: one closed profile per sketch, `kernel.loftLoops`), extrusion "To Next",
   associative sketches on work planes, tangent work planes on cylinders; coil (`feature-coil`,
   `kernel.coilRegions`: helix from replicad `makeHelix`, turned to start in the profile's half-plane,
   Frenet sweep); modelled ISO thread (`feature-thread`: groove profile in `geometry.ts` as a coil cut;
   faces carry `cylinder.span`; the boolean can miss a groove starting on the cylinder seam, so the
   worker tries several start angles until volume is removed); measure (`tool-measure`, worker
   method `measure` → `kernel.measure`: areas, lengths, radii, BRepExtrema distance, angles, body
   volume/mass with the `print.material` density); export option `layFlat` (outward normal of a
   picked planar face → mesh turned to −Z and set on Z = 0 in `kernel/mesh.ts`; export dialog is
   floating so faces can be picked); section view (`view-section`, `view.setSectionPlane`: three.js
   clipping plane on body materials, inside drawn by a BackSide cap mesh in red, picks on the
   clipped side ignored); STEP export (`export-step`: writers get `ExportBody.solid` and
   `context.kernel`; `kernel.stepFile` writes AP214 synchronously via the OCCT FS, honours `layFlat`); import (`import-file`: STEP/STL kept in the feature as deflated base64,
   `kernel.importFile`; OCCT 8's STL reader returns loose triangles, so they are sewn before MakeSolid; files up to 100 MB; STL above 60,000 triangles (denser meshes would exhaust OCCT's WASM memory) becomes a mesh body via `kernel.importMesh`: `src/kernel/hybridKernel.ts` wraps the OCCT kernel, mesh bodies (`meshBody.ts`, plain typed arrays, faces = coplanar/smooth triangle groups, hand-written faceted STEP) combine via Manifold (`manifold.ts`, manifold-3d WASM, objects deleted within each call); exact solids meeting a mesh are tessellated at 0.01 mm; fillet/chamfer/shell refuse mesh bodies and their commands are disabled when all bodies are meshes (`BodyMesh.mesh`); the worker caches imported solids by content hash; the autosave lives in IndexedDB with a marker key in localStorage; never use replicad's `shape.faces`/`shape.edges` in the kernel – they are quadratic – but `subShapes()`);
   body visibility (`document.hiddenBodies`, display only, no undo step; viewport skips hidden bodies
   when picking) and export of chosen bodies (`ExportRequest.bodyIds`, default = visible bodies);
   emboss (`feature-emboss`: text typed in the dialog, placed at free sketch points or the sketch
   origin; opentype.js lays out Liberation Sans (OFL, bundled as `?inline` data URLs so builders stay
   synchronous) into Bézier outlines, `kernel.extrudeOutlines` nests holes with `organiseBlueprints`;
   `wrap` onto a cylinder in `wrap.ts`: per glyph a radial prism turned by its arc length, each cut
   to the shell R ± depth on its own, then fused pairwise – fusing the prisms first was 6× slower);
   built-in parameters (`document.setBuiltinParameter`, reserved names, not saved with the part, all
   formulas re-evaluated on change and on load): `data-printers` provides `clearance` from the setting
   `print.clearance`; new threads and holes with `fit` use it as formula; sketch dimensions follow
   through `onParametersChanged`, which `load` also calls before starting a fresh history;
   drawing (`app-drawing`, large modal panel: worker method `project` → `kernel.project` = OCCT
   HLRBRep, view `direction` points to the viewer; `sheet.ts` lays out first angle views, overall
   dimensions, frame and title block in sheet mm (y up); `writers.ts` writes SVG, PDF 1.4 by hand
   (Helvetica, WinAnsi) and DXF R12; settings and manual dimensions are module data in the part
   (`document.getData/setData`, key = module id, undoable, `data` in the project file, kept for
   unknown modules); manual dimensions (linear, radius/diameter, angle; picking in `tool.ts`) keep
   view-model points and are dropped when a point is no longer a corner/circle of the view; the engine adds per view the
   end-on circles and side-on axes of round faces with `cylinder.sweep` ≥ 180° (centre lines,
   "n× Ø d" dimensions) and, for `section` views, cuts at the part's middle with a rotated half-space
   box and returns the cut faces' boundary (edges in the plane) for even-odd 45° hatching)
10. ✅ Assemblies, lightweight (`feature-component`, tab "Zusammenfügen"): no assembly document;
   a placed `.cit.json` is copied into the part as feature `feature-component.component`
   (features, position, Euler X→Y→Z rotation in degrees, grounded) and rebuilt in the worker by
   `context.buildPart` (nested build, depth ≤ 8) as one body with the feature's id; constraints
   (`feature-component.constraint`: mate/flush/angle on planes, mate on axes; sides stored in the
   component's own coordinates) have no geometry, `solve.ts` (sequential pre-pass +
   Levenberg–Marquardt, 6 DOF per free component) runs on the main thread and writes the
   placements (`solveAssembly`, inside the dialog's transaction); `document.readPart` parses a
   file without loading it; worker method `interference` (bounding boxes, then exact common
   volume)
