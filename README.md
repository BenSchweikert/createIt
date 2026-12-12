# createIt

Browser-based parametric part modeler for 3D printing. Its workflow is inspired by classic
desktop CAD such as Autodesk Inventor 2013: ribbon, model browser, view cube, sketch → dimension →
extrude, and familiar shortcuts. German and English user interface.

Features:

- **Sketches** with a full set of sketch tools (draw, modify, pattern), constraints and
  dimensions solved by FreeCAD's PlaneGCS, on origin planes, work planes and body faces
- **Features:** extrusion, revolution, sweep, loft, coil, hole, modelled ISO thread, fillet,
  chamfer, shell, rectangular and circular pattern, mirror, emboss text, work planes, user
  parameters with formulas, suppress, undo/redo
- **Assemblies (lightweight):** place parts as components, mate/flush/angle constraints, interference
  check
- **Drawings:** projected views with hidden lines, section view, centre lines, automatic and
  manual dimensions; PDF, SVG and DXF
- **3D printing:** STL, 3MF and STEP export with printability check and lay-flat, print analysis
  (overhang, wall thickness), clearance setting for fits; STEP/STL import; measure, section view
- **AI import** of drawings, PDFs and photos into parametric features (Claude or a local model
  behind an OpenAI-compatible server; off by default, the API key stays in the browser)
- Installable offline web app (PWA), Docker image and desktop apps for Windows, Linux and macOS

createIt is an independent project, written from scratch. It is not affiliated with, endorsed or
sponsored by Autodesk, Inc., and contains no Autodesk code, icons, images or texts. Autodesk and
Inventor are registered trademarks of Autodesk, Inc.; they are named only to describe what inspired
the operating concept.

## Screenshots

![Part modelled in createIt: base plate with bearing eye, cross hole and mounting holes, model browser on the left](docs/screenshots/model.png)

| | |
|---|---|
| ![Sketch with constraints and dimensions driven by user parameters (fx)](docs/screenshots/sketch.png) | ![Drawing with standard views, section A–A, centre lines and automatic dimensions](docs/screenshots/drawing.png) |
| Sketch with constraints and parameter-driven dimensions | Drawing: standard views, section A–A, centre lines, dimensions |
| ![Print analysis: bed contact in blue, overhang that needs supports in red](docs/screenshots/analysis.png) | ![Export for 3D printing with printability check](docs/screenshots/export.png) |
| Print analysis: bed contact (blue), overhang needing supports (red) | Export with printability check (watertight, volume, build volume) |
| ![AI import: build plan with parameters and steps, read from a pasted answer](docs/screenshots/ai-import.png) | |
| AI import: the build plan before it becomes features | |

The screenshots are taken automatically by `docs/screenshots/capture.mjs`.

## Install

- **Desktop app:** Windows, Linux (AppImage, .deb) and macOS (Apple silicon, Intel) from the
  [releases page](https://github.com/BenSchweikert/createIt/releases/latest).
- **Self-hosted:** a static nginx container, no database, no backend; all geometry runs in the
  browser and nothing is stored on the server.

  ```bash
  docker run -d -p 8080:80 --name createit ghcr.io/benschweikert/createit:latest
  ```

  or with Docker Compose:

  ```yaml
  services:
    createit:
      image: ghcr.io/benschweikert/createit:latest
      ports:
        - "8080:80"
      restart: unless-stopped
  ```

  Then open http://localhost:8080. Put it behind your reverse proxy with HTTPS to use it from
  other devices: the browser only installs the offline app (PWA) and allows clipboard access in a
  secure context.

## Getting started (from source)

```bash
./start.sh         # installs dependencies if needed, opens http://localhost:5173
./start.sh prod    # production build on http://localhost:4173
./start.sh --lan   # dev server reachable from other devices in the network
```

## Distribution

```bash
./build.sh docker      # image "createit": nginx serving the web app on port 80
docker run -d -p 8080:80 createit   # -> http://localhost:8080
./build.sh linux win   # desktop app (Electron): AppImage, .deb, Windows installer and zip
./build.sh mac         # .zip for Apple silicon and Intel (on a Mac also .dmg)
./build.sh electron    # all three platforms
```

Results land in `release/`. On Linux the Electron builds run in the `electronuserland/builder:wine`
container, so Docker is all that is needed; macOS apps are signed ad hoc there with
[rcodesign](https://github.com/indygreg/apple-platform-rs) (downloaded once, checksum pinned).
The apps carry no developer certificate: Windows SmartScreen asks once before the first start,
macOS refuses the first start and offers "Open Anyway" in System Settings › Privacy & Security.
On macOS move `createIt.app` to Applications before the first start: started from Downloads, macOS
runs it from a temporary read-only copy, where it can hang with a bouncing icon. If it still does
not start, `xattr -cr /Applications/createIt.app` removes the download quarantine. The desktop app
serves the same production build from an `app://` origin; settings and the autosave live in the
app's own profile, separate from the browser.

## Development

```bash
npm run typecheck
npm test         # unit, module conformance and architecture tests
npx playwright install chromium   # once
npm run e2e      # end-to-end tests
```

Every feature is a module in `src/modules/<id>/` that registers with the core through extension
points (commands, ribbon groups, settings, printer profiles, …). See `CLAUDE.md` for the
architecture rules and [docs/usage.md](docs/usage.md) for the mouse, keyboard and ribbon reference
(German: [docs/bedienung.md](docs/bedienung.md)).

## Third-party software

Geometry: [OpenCascade](https://dev.opencascade.org/) (LGPL-2.1 with the Open CASCADE exception)
via [replicad](https://replicad.xyz/) (MIT). Sketch solver: [PlaneGCS](https://github.com/Salusoft89/planegcs)
from FreeCAD (LGPL-2.0-or-later). Both run as separate WebAssembly files that can be replaced by a
modified build. Text: Liberation Sans (SIL Open Font License 1.1). Every build contains
`third-party-licenses.txt` with the licences of all bundled packages.

## Made with AI

createIt was built with the help of AI: large parts of the code, tests and documentation were
written with Claude (Anthropic) under the author's direction, and checked by the automated test
suite (unit, architecture and end-to-end tests) and by hand.

## License

createIt is free software under the [GNU Affero General Public License v3.0 or later](LICENSE).
If you run a modified version for others, also over a network, you have to offer them its
source code; the application menu links the source of each build (`homepage` in `package.json`).
