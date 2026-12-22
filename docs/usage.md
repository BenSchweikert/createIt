# Using createIt

The operation of createIt is inspired by classic desktop CAD programs such as Autodesk Inventor
2013; comparisons with Inventor below are only meant as orientation. createIt is an independent
project with no connection to Autodesk, Inc.; Autodesk and Inventor are registered trademarks of
Autodesk, Inc. This file is the reference for mouse, keyboard shortcuts and ribbon layout and grows
with every module. A German version is in [bedienung.md](bedienung.md).

UI terms below are the English labels of the app (switch the language under *Tools › Application
Options › General*).

## Mouse in the graphics window

| Action | Binding |
| --- | --- |
| Pan | drag with the middle mouse button |
| Orbit | Shift + drag with the middle mouse button |
| Zoom | mouse wheel, towards the cursor; wheel forward zooms out (Inventor default, reversible in the options) |
| Pan/Zoom/Orbit with the left button | after F2 / F3 / F4; Esc or any other command ends it, a click without dragging still selects |
| Marking menu | right mouse button (click or gesture, see below) |

The wheel default "forward = zoom out" is taken from memory. If you are used to the other
direction, change it under *Tools › Application Options › Input*.

## ViewCube

- Click a face, edge or corner: view from that direction
- Drag the cube: orbit
- House icon: home view (isometric, front-right-top)
- Top view: front edge at the bottom, as in Inventor

## Keyboard shortcuts (profile "Default")

The default profile follows the Inventor 2013 bindings.

| Key | Command | Module | Status |
| --- | --- | --- | --- |
| F2 | Pan | view-navigation | available |
| F3 | Zoom | view-navigation | available |
| F4 | Orbit | view-navigation | available |
| F5 | Previous View | view-navigation | available |
| F6 | Home View | view-navigation | available |
| Home | Zoom All | view-navigation | available |
| Esc | End command | shell | available |
| S | Create 2D Sketch | sketch-core | available |
| L | Line | sketch-core | available |
| C | Circle (center point) | sketch-core | available |
| D | General Dimension | sketch-core | available |
| Delete | Delete the selection in the sketch | sketch-core | available |
| F8 / F9 | Show / hide all constraints | sketch-core | available |
| E | Extrude (finishes an active sketch) | feature-extrude | available |
| R | Revolve | feature-revolve | available |
| Shift+S | Sweep | feature-sweep | available |
| Shift+L | Loft | feature-loft | available |
| H | Hole | feature-hole | available |
| ] | Work Plane | feature-workplane | available |
| Ctrl+Z / Ctrl+Y | Undo / Redo (in a sketch for sketch changes) | app-history | available |
| Ctrl+S / Ctrl+O | Save / Open | app-file | available |
| Ctrl+N | New (Chrome reserves the key for a new window; use the Quick Access Toolbar) | app-file | available |
| X | Trim (in a sketch) | sketch-core | available |
| P | Project Geometry (in a sketch) | sketch-core | available |
| F7 | Slice Graphics | – | planned |

The bindings follow the Inventor defaults as far as known. Differences are corrected here.

## Ribbon (part environment)

| Tab | Groups |
| --- | --- |
| 3D Model | Sketch: Create 2D Sketch · Create: Extrude, Revolve, Sweep, Coil, Loft, Emboss · Modify: Hole, Fillet, Chamfer, Shell, Thread · Pattern: Rectangular, Circular, Mirror · Work Features: Plane · Primitives: Box, Cylinder · 3D Print: Export for 3D Printing |
| Sketch (only inside a sketch) | Draw: Line, Circle, Arc, Rectangle, Project Geometry, Center Point Arc, Tangent Arc, Two Point Center Rectangle, Center to Center Slot, Polygon, Point, Fillet, Chamfer · Modify: Move, Copy, Rotate, Trim, Extend, Offset · Pattern: Rectangular, Circular, Mirror · Constrain: Dimension, Coincident, Horizontal, Vertical, Parallel, Perpendicular, Equal, Fix, Tangent, Collinear, Concentric, Symmetric (icons only, name in the tooltip) · Format: Construction · Exit: Finish Sketch |
| Assemble | Component: Place · Position: Constrain |
| Inspect | Measure · Analysis: Print Analysis · Interference: Analyze Interference |
| Tools | Options: Application Options |
| Manage | Parameters: Parameters (fx) · Insert: Import, AI Import · Drawing |
| View | Navigate: Zoom All, Home View, Pan, Zoom, Orbit, Previous View · Appearance: Half Section View |

## Sketching

1. Select an origin plane: click it in the model browser under *Origin*, or in the graphics window
   when it is visible. Then *Create 2D Sketch* (S). Without a selection the command shows the three
   planes and waits for a click (the highlighted plane is red); Esc cancels.
2. The view turns to look straight at the sketch and the *Sketch* tab appears. The origin is part of
   every sketch as a fixed point.
3. Tools stay active until Esc or right-click › OK. Lines form a chain; a click on the start point
   closes it, a double-click ends it. End points snap to existing points; nearly horizontal or
   vertical lines get "H" or "V". *Arc* = three points (start, end, point on the arc).
4. *Dimension* (D): line → length (horizontal, vertical or aligned, depending on the mouse
   position), circle → diameter, arc → radius, two points → distance. After placing it, type the
   value and press Enter. Double-click a dimension to change it. A dimension that would
   over-constrain the sketch becomes a driven (reference) dimension in parentheses.
5. The status bar shows "N dimensions needed" or "Fully Constrained"; fully constrained geometry is
   drawn dark instead of blue. Unconstrained points can be dragged with the mouse.
6. *Finish Sketch* (button or right-click), or press E to go straight to Extrude.

## More sketch tools

Values such as radius, distance, number of sides or count are in the option box at the top left of
the graphics window; createIt remembers the last values. An active tool is shaded darker in the
ribbon.

| Tool | How to use |
| --- | --- |
| Center Point Arc | center, start point, end point; the mouse movement sets the direction |
| Tangent Arc | end of a line or arc, then end point – the arc continues tangentially |
| Two Point Center Rectangle | center, then corner (construction diagonals keep the center) |
| Center to Center Slot | center, second center, width (arcs and lines tangent, center line as construction) |
| Polygon | center, corner; number of sides in the option box (regular through a construction circle and "Equal") |
| Fillet / Chamfer | click a corner where two lines meet (or both lines one after the other); Fillet adds a radius dimension |
| Project Geometry (P) | click a model edge: a line, circle or arc is projected into the sketch plane as fixed geometry |
| Trim (X) | click a segment: it is removed up to the next intersections; a circle becomes an arc, a middle piece splits the line (collinear) |
| Extend | click a line near its free end: it is extended to the next curve |
| Offset | select a chain or circle, Continue, then click where the copy should be (lines parallel, arcs concentric) |
| Move / Copy | select geometry, base point, target point |
| Rotate | select geometry, angle in the option box, click the center of rotation |
| Mirror | select geometry, click the mirror line – the copy stays linked through "Symmetric" |
| Rectangular / Circular | select geometry; count and spacing along sketch X/Y (OK), or count and angle, then click the center |
| Tangent, Collinear, Concentric, Symmetric | two curves, two lines, two circles/arcs, or two points and a symmetry line |

Tools that work on a selection take the geometry selected beforehand; without a selection you
select first (a click toggles) and confirm with *Continue* in the option box or by right-click.
Copies and patterns keep their internal constraints but are not linked to the original (unlike
Inventor); mirrored geometry is.

## Extrude

E opens Extrude for the active sketch, the sketch selected in the browser or the last unused one.
If the sketch has exactly one closed profile, it is preselected; otherwise click profiles in the
graphics window (a second click deselects). Set the extents (*Distance*, *Through All* or *To Next*
– up to the first face of the body, round ones included), the direction (1, 2, symmetric) and the
operation – the model updates immediately; Cancel restores the previous state. The sketch moves
under the extrusion in the browser. Circles inside a rectangle automatically become holes.

## Sweep (Shift+S)

Pull a profile along a path – pipe bends, cable ducts, handles. Create two sketches: the
**profile** (closed, e.g. a circle on XY) and the **path** (lines and arcs as one connected chain,
open or closed, e.g. on XZ; construction lines do not count). Shift+S finishes an active path
sketch, takes the last unused sketch with a closed profile and offers the other sketches as
*Path*. The path starts at the end closer to the profile plane; the profile should sit there.
Corners in the path stay sharp – draw arcs instead of corners for pipe bends; the arc radius must
be larger than the profile.

## Loft (Shift+L)

A body through several cross sections – transitions, funnels, adapters (round to square). Each
section is its own sketch with one closed profile without holes, usually on parallel work planes.
The dialog offers all sketches with a closed profile (in model browser order; the unused ones or
those selected in the browser are preselected). *Straight transitions (ruled)* creates planar or
straight faces between the sections (a truncated cone instead of a curved shape). Hollow
transitions: loft a solid, then *Shell*.

## Coil (3D Model › Create)

Springs, helices and modelled threads. As with Revolve, profile and axis are in one sketch (axis =
a line, usually a construction line; if there is exactly one, it is chosen automatically). The
profile turns around the axis and advances by the *Pitch* per revolution. *Type* sets which two
values apply: Pitch and Revolution, Revolution and Height, or Pitch and Height (the third is shown
below; revolutions may be fractional). *Flip direction* runs the coil the other way along the
axis, *Right Hand* / *Left Hand* sets the sense of rotation. The profile must not cross the axis and
must be smaller than the pitch along the axis, otherwise the turns overlap. For an external thread
place a triangle at the cylinder and *Join*; for an internal thread place it in the hole and *Cut*.

## Emboss (3D Model › Create › Emboss)

Put raised or engraved text on a face, e.g. labels and version numbers on printed parts, also on
shafts and in holes. Unlike Inventor, the text is typed in the dialog, not in the sketch: the
sketch only provides plane and position.

1. Create a sketch on the face (right-click › *New Sketch*). If the text should not sit at the
   sketch origin (on faces: the face center), add points – every free point gets a copy of the text.
2. *Emboss* takes the active, the selected or the last sketch.
3. *Text* (multi-line possible), *Font* Sans or Sans bold (Liberation Sans, free licence),
   *Text height* = height of the capitals, *Alignment* left/center/right of the point (always
   centered vertically), *Rotation* in degrees.
4. *Emboss from Face* (raised, join) or *Engrave from Face* (recessed, cut), *Depth*. If the sketch
   is not on an outer face (e.g. on an origin plane), *Flip direction* switches the side.

*Wrap to cylindrical face*: tick it and click the round face (shaft or hole). The sketch must be
parallel to the cylinder axis, easiest on a tangent work plane (*Plane* › round face). Every letter
is turned around the axis by its arc length, so the text keeps its length along the circumference;
*Rotation* 90° makes it run around the cylinder instead of along the axis. Wrapped text takes
noticeably longer to compute (about a quarter of a second per letter).

For FDM printing with a 0.4 mm nozzle: text height from about 5 mm, bold, depth 0.6–1 mm (2–4
layers).

## Sketch on a body face

Click a planar face of a body in the graphics window (it is highlighted on hover), then S. The
sketch lies on the face and the view turns to look straight at it. Then e.g. press E to add a boss,
or use *Cut* + *Through All* + direction 2 to cut a hole through the body. Limitation: the sketch
remembers where the face was when it was created; if the body below changes later, the sketch does
not follow (in Inventor it is bound to the face).

## Revolve

Profile and axis in one sketch: the axis is a line of the sketch, usually a construction line
(*Format › Construction*: applies to the selected geometry or, without a selection, to everything
drawn next; construction geometry forms no profiles). If there is exactly one construction line, R
picks it as the axis automatically. In the dialog, *Profile* / *Axis* switch the selection; choose
*Full* or *Angle* with direction 1, 2 or symmetric.

## Selecting in the graphics window

Without an active command, createIt highlights edges, faces, origin and work planes under the
cursor in red; a click selects (Ctrl/Shift: several). Edges win when the cursor is right on a
visible edge. Selected elements are blue.

A right-click in the graphics window selects the element under the cursor and opens the **marking
menu** with the matching commands: planar face › New Sketch, Shell, Work Plane; edge › Fillet,
Chamfer; origin or work plane › New Sketch, Work Plane; plus always Home View, Zoom All and Previous
View. Modules register their entries with `contextMenu` on the command.

As in Inventor, up to eight entries sit in a circle around the cursor (top, right, bottom, left,
then the diagonals), more in a list below. The top entry is always *Repeat <last command>*. Two
ways to use it:

- Click: press the right button briefly, then click the entry; Esc or a click elsewhere closes it.
- Gesture: hold the right button, drag towards the entry (it is highlighted) and release. With a
  little practice "press right, drag up" works blind = Repeat.

In a sketch the menu holds *Repeat*, *OK* (end the tool), *Finish Sketch* and Line, Circle,
Rectangle and Dimension. On Linux, Chrome opens the menu when the right button is pressed, on
Windows only when it is released; there only clicking works.

## Sketch environment

In a sketch the graphics window turns dark and the sketch geometry light (free geometry blue, fully
constrained white). A grid (spacing adapts to the zoom: 1, 2 or 5 × 10ⁿ mm) and the sketch axes X
(red) and Y (green) show the sketch plane.

## Fillet, Chamfer, Shell

Start the command (or select edges/faces first), click edges or faces – a second click deselects –
and enter radius, distance or thickness. Shell hollows the body inwards; the selected faces stay
open. While editing, the feature is temporarily suppressed so that the original edges can be
selected again; without a new selection the old edges stay. createIt remembers edges and faces by
their position (edge midpoint, face centroid). If an earlier feature changes the geometry so that
they are no longer there, the feature reports an error.

## Thread (3D Model › Modify › Thread)

Cuts a real, printable ISO thread (60° profile) into a round face – unlike Inventor, where the
thread is only displayed. Click *Thread* (or right-click a round face), then select the bolt or
hole. The size is suggested: for a **bolt** its diameter is the nominal diameter (Ø 8 → M8), for a
**hole** the minor diameter (for M8 drill or model Ø 6.8 mm). Size and pitch (coarse thread) can be
changed, e.g. only the pitch for a fine thread. *Full Length* or *Length* / *Offset*; *Start at the
other end* chooses the side where the thread runs out (the free end should be there). *Clearance
(print)* widens the groove per flank, default 0.15 mm – for a printed screw and nut give both a
clearance. If the diameter changes later, the thread follows the face.

## Hole (H)

Hole centers are points of a sketch (*Sketch › Point*), e.g. on a body face. H takes the active,
the selected or the last sketch with free points. Types: simple hole, counterbore, countersink;
depth or *Through All*; immediate preview. *With clearance (fit)* enlarges all diameters by twice
the print clearance (`clearance`) so that a pin or screw of the nominal size fits; the dialog shows
the effective diameter.

## Pattern and Mirror

Click features in the model browser (Ctrl for several) or select *Solid Bodies*. *Rectangular*: up
to two directions along X/Y/Z with count and spacing. *Circular*: around the X, Y or Z axis, count
and total angle (360° = evenly around the circle). *Mirror*: click the mirror plane in the graphics
window (origin plane, work plane or planar face).

## Work Plane (])

Click the base plane (origin plane, work plane or planar face) and enter the offset.

**Tangent to a round face:** click a round face instead of a plane (outside of a cylinder or inside
of a hole). The plane touches the face; you can set
- *Angle around the axis*: 0° points up (+Z, away from the print bed), +X for a vertical axis;
  positive angles turn clockwise around the axis (90° for a tube along X: towards −Y),
- *Shift along the axis* (from the middle of the face),
- *Distance from the face* (0 = touches the face).
The sketch x axis runs along the cylinder axis, the sketch origin lies on the face. If the
diameter changes later (e.g. through a parameter), the plane follows.

Sketches on a work plane stay linked to it: change angle, offset or diameter, and the sketch moves
along with the features on it.

Example **branch on a tube**: a full round part (cylinder Ø 20), a work plane on its outer face,
*Distance* = length of the branch (e.g. 15); on it a sketch with a circle Ø 10 at the origin,
Extrude *To Next*, direction reversed, with *Join* – the branch ends exactly at the tube wall. Then
cut the bores of tube and branch (for the branch also *To Next*: it cuts into the inside of the
tube).

Work planes are orange in the graphics window, can be clicked and used as sketch plane (S) or
mirror plane.

## Parameters (Manage › Parameters, fx)

A table with name, unit (mm, deg, ul), equation, computed value and comment. Equations may use
other parameters (`width / 30`), functions such as `sqrt`, `min`, `max`, `sin` (degrees) and units
(`2 cm`). Circular references and unknown names are reported in the row. Formulas work in every
length field (shown as "fx") and in sketch dimensions (shown as "fx: 25"). For Extrude, primitives
and sketch dimensions createIt keeps the formula: when a parameter changes, the model follows (one
undo step). In the other dialogs the formula is evaluated on input but not stored yet.

### Print clearance "clearance"

*Tools › Application Options › Printing* holds the *Clearance for fits* (default 0.2 mm). It
depends on printer and material, not on the part, and is available in every formula as the
parameter `clearance`, e.g. a hole for an 8 mm pin: `8 + 2 * clearance`. The parameter table shows
it at the top as a preset (read-only, the name is reserved). New threads use it automatically.
Changing the setting re-evaluates all formulas, sketch dimensions included (one undo step); an
opened part takes the clearance of the computer it is opened on.

## Suppress

Right-click a feature in the model browser › *Suppress Features*: the feature stays in the list
(struck through) but is skipped when the part is built. Choosing it again lifts the suppression.

## Files, undo, recovery

- Quick Access Toolbar (title bar) and application menu: New, Open…, Save. Parts are saved as
  `<name>.cit.json` (download); when a file is opened, its name becomes the part name.
- The part is also cached continuously in the browser and restored after a reload.
- Undo/Redo: every change is one step; a feature dialog with preview counts as one step, Cancel
  discards it completely.

## Application menu

The orange "cI" icon at the top left opens the application menu (like the "I" in Inventor): New,
Open…, Save, *Export for 3D Printing*. At the bottom it shows the version and licence and links the
source code and the third-party licences.

## Primitives (simplified compared with Inventor)

Box and Cylinder are entered numerically: dimensions, center of the base (X, Y, Z) and the
operation Join / Cut / Intersect / New solid. The base lies parallel to the XY plane and the height
points in +Z – so the part lies flat on the print bed in the slicer. Lengths accept units ("1 in",
"2 cm"); without a unit the configured one applies.

## Export for 3D printing

File type STL (binary or ASCII), 3MF or STEP (exact geometry in AP214, for other CAD programs; the
resolution does not matter for it), resolution High / Medium / Low / Custom (surface and normal
deviation as in Inventor's STL options), unit in the file. Before saving, createIt checks exactly
the mesh that will be written: closed, volume and deviation from the exact volume, size, build
volume of the configured printer.

*Place on print bed*: with the export dialog open, click a planar face in the graphics window (or
select it beforehand). The file is then turned so that this face lies at the bottom on Z = 0,
centered in X/Y; size and build volume check show the turned position. The model itself stays
unchanged. *Reset* exports as modelled again.

*Solid bodies* (only with several bodies): a tick for every body that goes into the file. The
visible bodies are preselected – so exporting a single body means hiding the others in the model
browser or unticking them here. If exactly one is selected, the file name gets its number
(`Part1_2.stl`).

## Assemblies (Assemble)

Simplified compared with Inventor: there is no separate assembly file. Other parts are *placed*
into the current part and kept there as separate solid bodies; export, drawing, measuring and
section view therefore work unchanged.

- *Place*: choose a `.cit.json` file. The part is taken over as a **copy** (the file stays
  independent; later changes to the original do not arrive automatically). Enter position and
  rotation (about X, then Y, then Z) in the dialog. *Grounded* holds the component in place; in an
  empty part the first component is grounded, otherwise the part's own bodies are the fixed
  reference. Double-click the component in the model browser to change it.
- *Constrain*: choose the type, then click two faces (selections 1 and 2):
  - *Mate*: two planar faces lie against each other (with *Offset* as a gap), or two cylindrical
    faces become coaxial (pin in hole),
  - *Flush*: two planar faces point in the same direction, with *Offset* between them,
  - *Angle*: angle between the normals of two planar faces.

  Origin and work planes can be selected as well. The components move immediately; all constraints
  are solved together, and a message appears when they contradict each other. Constraints are
  listed in the model browser and can be edited, suppressed and deleted. The assembly commands have
  no shortcuts (in the part environment P and C belong to Project Geometry and Circle).
- *Inspect › Analyze Interference*: lists visible bodies that intersect, with their common volume,
  and colours them red. Faces that only touch do not count.

## Drawing (Manage › Drawing)

Technical drawing of the part on an A4 or A3 landscape sheet with frame and title block (title =
part name, scale, material from *Options › Printing*, date, size).

- Views in first angle projection (European): front view at the top left, top view below it, left
  view to the right; optionally an isometric view. OpenCascade computes the edges exactly with
  hidden line removal; hidden edges are dashed (can be switched off, never in the isometric view).
- *Scale* automatic (largest standard scale that fits the sheet) or fixed 10:1 … 1:100.
- *Overall dimensions*: width and height on the front view, depth on the top view.
- *Diameters*: holes and shafts that appear as circles in a view get a diameter dimension with a
  leader; equal diameters are combined ("4× Ø5"). Fillets (quarter circles) are not dimensioned.
- *Centerlines*: center marks on circles, center lines on holes and shafts in the side view.
- *Side view as section A–A*: the side view becomes a section through the middle of the part, cut
  faces hatched (45°); the front view shows the cutting line with arrows and letters. *Position X*
  moves the section plane from the middle.
- *Dimension* (key **D** while the drawing window is open), like Inventor's general dimension:
  - two points (corners and circle centers snap) → distance; placed above or below the points it is
    horizontal, beside them vertical, otherwise parallel to the connection,
  - an edge, then a click into empty space → its length,
  - two non-parallel edges → angle; the sector follows the mouse position,
  - a circle rim → diameter, radius for fillets (arcs).

  A blue preview shows the dimension before it is placed. **Esc** cancels. A click on a dimension
  value selects the dimension, **Delete** or *Delete dimension* removes it; **Ctrl+Z** / **Ctrl+Y**
  also work in the drawing window. Dimensions stick to the model points and follow scale and
  layout; if a dimension no longer fits after a model change, it is hidden and reported.
- Drawing settings and dimensions are saved with the part (also in the `.cit.json` file); every
  change is an undo step.
- Save as PDF (vector, for printing at full size), SVG or DXF (R12, layers SICHTBAR, VERDECKT,
  MASSE, MITTELLINIE, RAHMEN, TEXT – for CAD and laser cutters).
- The visible solid bodies are drawn; the views are computed from the current model every time.
  Detail views do not exist yet.

## Measure (Inspect › Measure)

Click one or two faces or edges in the graphics window (also via right-click › Measure). Shown
exactly from the solid model: area, edge length, diameter of round faces and circular edges; for
two elements the minimum distance, the angle (planes/straight edges) and, for parallel round
elements, the axis distance. Below: volume, surface area, size and the mass of the body as a solid
in the configured material (Options › Printing) – the real mass depends on infill and wall
thickness in the slicer. A third click starts a new measurement.

## Section view (View › Half Section View)

Shows the part cut open, e.g. to check wall thicknesses, holes or threads inside. Choose the plane
(origin plane, work plane or planar face) – selected beforehand or clicked in the dialog –;
*Offset* moves the cut, *Show the other side* flips it. Cut faces are red; parts in front of the
cut cannot be clicked. Only the display is cut, export and model stay complete. *End Section View*
shows everything again.

## Print Analysis (Inspect › Print Analysis)

Colours the part for 3D printing and stays open while you keep working (the colouring follows every
change, undo included). The print direction is +Z, as in the slicer.

- **Overhang:** faces pointing down that are tilted more than the overhang angle (*Options ›
  Printing*, default 45° from vertical) are red – the slicer needs supports there. The contact face
  on the print bed is blue. Also shown: the size and whether the part fits the build volume of the
  configured printer.
- **Wall Thickness:** measured from every face straight through the material. Orange is thinner
  than the minimum wall thickness (*Options › Printing*, default 0.8 mm), red thinner than the
  nozzle. The thinnest spot is listed.

The legend gives the area per colour. The analysis runs on the display mesh; for very fine meshes
(many thousand triangles) the wall thickness takes a moment.

## Import (Manage › Insert › Import)

Load STEP (*.step, *.stp) or STL files (*.stl) as a body, e.g. a bought housing as a base or a part
from Printables to adapt. If there is already a body, the import is joined, otherwise a new body is
created; the operation and (for STL) the unit of the file can be changed via *Edit* on the entry
"Imported1". Files up to 100 MB can be imported; the file is stored compressed in the part.
- **STEP** is exact: holes, fillets, chamfers and sketches on its faces work as on your own bodies.
- **STL** is a triangle mesh without a unit; the mesh must be closed.
  - Up to 60,000 triangles it becomes a solid: every triangle becomes a face. Join, cut and holes
    work; fillets and chamfers on mesh edges make little sense. A mesh of 50,000 triangles takes
    about half a minute.
  - Denser meshes (typical for models from Printables, up to 100 MB and millions of triangles) stay
    a **mesh body** ("Mesh1" in the model browser). Join, cut, intersect, holes, patterns, mirror,
    measure, print analysis, section view and STL/3MF export work. Planar areas can be picked as
    sketch planes. Fillet, chamfer, shell and thread are not possible (greyed out when the part
    has only mesh bodies).
  - Combining one of your own bodies with a mesh body gives a mesh body; round faces are then
    finely faceted (0.01 mm).
  - STEP export of a mesh body writes triangle faces (at most 250,000 triangles), drawing views
    show edges and outlines without centre lines and diameters, measured distances are approximate
    (between mesh points).

## AI Import (Manage › Insert › AI Import)

Creates a parametric part from technical drawings, sketches, PDFs or photos. Claude (Anthropic) or
a local model reads the documents and returns a build plan; createIt turns it into normal sketches
with dimensions, extrusions, revolutions and user parameters – everything stays editable.

Set up under *Tools › Application Options › AI Import*:

- *Enable AI import* (off by default) and choose the *Provider*: **Anthropic Claude (cloud)**,
  **Local model (OpenAI-compatible)** or **Claude plan (Pro/Max) via claude.ai – by hand**.
- For Anthropic, enter the **Anthropic API key** (account at console.anthropic.com; costs are billed
  to this key). The key stays in this browser only: it is not in part files, not in the settings
  export and not in the repository.
- *Model*: Claude Opus 5.5 (default), Fable 5.2 (most capable, pricier), Sonnet 5.5 (faster,
  cheaper), Haiku 5.5 (cheapest), and the older Opus 5, Sonnet 5 and Opus 4.8. *Other model id*
  overrides the choice, e.g. for a newer model. *Effort*: how much Claude thinks (default High).
- **Claude plan (Pro/Max):** a claude.ai plan does not cover the API (API usage is always billed to
  a separate account at console.anthropic.com; Max, Ultra and Team plans include monthly API
  credits that can be redeemed there, Pro does not). With this provider it works by hand without a
  key: enter notes in the import dialog, *Copy prompt*, paste it into claude.ai, attach the drawings
  there and send; paste Claude's whole answer into the field *Claude's answer* and click *Read
  answer*. createIt picks out the JSON block.
- *Custom Anthropic endpoint*: leave empty; only for a future own proxy.
- For a local model enter the **server address with /v1**, e.g. `http://localhost:8080/v1`
  (llama.cpp `llama-server`), `http://localhost:11434/v1` (Ollama) or `http://localhost:1234/v1`
  (LM Studio); a server in the home network works the same way with its IP. Leaving *Local model*
  empty takes the server's first model; in the import dialog it can be chosen from the server's
  list. Local servers usually need no key. Requirements: the model must understand images (vision
  model, for llama-server with `--mmproj`), and the server must allow requests from the browser
  (CORS: llama-server and the LM Studio option "CORS"; Ollama with `OLLAMA_ORIGINS=*`). createIt
  turns PDFs into images in the browser first (up to 4 pages). Structured output uses
  `response_format`; if the server cannot do that, createIt asks a second time with the schema in
  the prompt. Small local models deliver clearly less accurate build plans than Claude – read the
  assumptions in the result carefully.
- *Ask before uploading* (on by default): analysing only starts after ticking "Send files and notes
  to Anthropic".

Workflow: choose files (PDF up to 30 MB, PNG/JPEG/WebP/GIF; large photos are scaled down), enter
notes ("holder for a 25 mm tube, wall 3 mm"), for photos give a **known dimension** ("the plate is
80 mm wide") → *Analyze*. After one or two minutes the dialog shows the build plan: parameters,
steps and the **assumptions** (estimated dimensions, omitted details). *Apply* inserts everything
into the open part – a single undo step.

Limits: the build plan only knows Extrude and Revolve of rectangles, circles and polygons, one
profile per sketch. Claude leaves out fillets, chamfers, threads and freeform surfaces and lists
them under assumptions; they can be added by hand afterwards. Dimensions from photos are estimates.

## Install and work offline

The production build (`./start.sh prod` or a published build, e.g. the Docker image) is an
installable web app: in Chrome/Edge via the install icon in the address bar. On the first visit the
browser loads everything once (about 25 MB, mostly OpenCascade) into its cache; after that createIt
also starts without a network. A new version is picked up at the next online start. The
development server (`./start.sh`) deliberately works without offline storage. The desktop apps
(see the README) need no browser at all.

## Model browser

- Expand *Origin*: YZ, XZ, XY Plane, X, Y, Z Axis, Center Point
- Right-click → *Visibility* shows or hides an element (new parts: everything hidden)
- Features: double-click or right-click → *Edit Feature* or *Edit Sketch*; right-click → *Delete*.
  A feature that cannot be computed is red; the tooltip gives the reason.
- *Solid Bodies(n)* lists the bodies; each becomes a separate object in 3MF. Right-click a body:
  *Visibility*, *Show Only This*, *Show All*. Hidden bodies cannot be clicked and are not exported
  by default; visibility is not saved in the project file.
- Esc cancels every dialog.
