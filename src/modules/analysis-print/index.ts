import { defineModule, type AnalysisDef, type BodyMesh, type CommandContext } from '@core/api';
import { AnalysisPanel } from './AnalysisPanel';
import { bedLevel, extent, OVERHANG, overhangClasses, thicknessClasses, wallThickness } from './analysis';

const ICON =
  '<path d="M4 20h16"/><path d="M6 20V9h6v4h6v7"/><path d="M12 13H8" stroke-dasharray="2 1.5"/><path d="M14 4l3 3-3 3" fill="none"/>';

const read = <T>(ctx: CommandContext, key: string, fallback: T): T => {
  try {
    return ctx.settings.get(key) as T;
  } catch {
    return fallback;
  }
};

const printerOf = (ctx: CommandContext) => ctx.contributions.get('printerProfiles', read(ctx, 'print.printerProfile', ''));

/** Downward faces steeper than the overhang angle need supports; plus size against the build volume. */
const overhang: AnalysisDef = {
  id: 'analysis-print.overhang',
  labelKey: 'analysis-print.overhang',
  descriptionKey: 'analysis-print.overhang.description',
  order: 10,
  run(bodies: BodyMesh[], ctx) {
    const angle = read(ctx, 'print.overhangAngle', 45);
    const bed = bedLevel(bodies);
    const triangleClasses = Object.fromEntries(bodies.map((b) => [b.id, overhangClasses(b, angle, bed)]));
    const notes: ReturnType<AnalysisDef['run']>['notes'] = [{ key: 'analysis-print.note.angle', values: { angle } }];
    const size = extent(bodies);
    const printer = printerOf(ctx);
    if (size) {
      notes.push({ key: 'analysis-print.note.size', values: { x: { mm: size[0] }, y: { mm: size[1] }, z: { mm: size[2] } } });
      if (printer) {
        const v = printer.buildVolume;
        const fits = size[0] <= v.x && size[1] <= v.y && size[2] <= v.z;
        notes.push({ key: fits ? 'analysis-print.note.fits' : 'analysis-print.note.tooLarge', values: { printer: printer.name }, warning: !fits });
      }
    }
    if (Object.values(triangleClasses).some((c) => c.includes(OVERHANG.overhang)))
      notes.push({ key: 'analysis-print.note.supports', warning: true });
    return {
      triangleClasses,
      classes: [
        { labelKey: 'analysis-print.class.fine', color: 0xa9b6c3 },
        { labelKey: 'analysis-print.class.overhang', color: 0xd9402b },
        { labelKey: 'analysis-print.class.bed', color: 0x3b7dd8 },
      ],
      notes,
    };
  },
};

/** Walls thinner than the minimum wall thickness (and than the nozzle). */
const thickness: AnalysisDef = {
  id: 'analysis-print.thickness',
  labelKey: 'analysis-print.thickness',
  descriptionKey: 'analysis-print.thickness.description',
  order: 20,
  run(bodies, ctx) {
    const minWall = read(ctx, 'print.minWall', 0.8);
    const nozzle = printerOf(ctx)?.nozzleDiameter ?? 0.4;
    let thinnest = Infinity;
    const triangleClasses = Object.fromEntries(
      bodies.map((b) => {
        const d = wallThickness(b);
        for (const v of d) thinnest = Math.min(thinnest, v);
        return [b.id, thicknessClasses(d, minWall, nozzle)];
      }),
    );
    const notes: ReturnType<AnalysisDef['run']>['notes'] = [
      { key: 'analysis-print.note.limits', values: { minWall: { mm: minWall }, nozzle: { mm: nozzle } } },
    ];
    if (Number.isFinite(thinnest))
      notes.push({ key: 'analysis-print.note.thinnest', values: { value: { mm: thinnest } }, warning: thinnest < minWall - 1e-6 });
    return {
      triangleClasses,
      classes: [
        { labelKey: 'analysis-print.class.fine', color: 0xa9b6c3 },
        { labelKey: 'analysis-print.class.thin', color: 0xe8a33d },
        { labelKey: 'analysis-print.class.critical', color: 0xd9402b },
      ],
      notes,
    };
  },
};

/** Printability analysis (Prüfen › Druckanalyse): overhang and wall thickness as colours on the part. */
export default defineModule({
  id: 'analysis-print',
  version: '1.0.0',
  requires: ['workspace-part', 'data-printers'],
  translations: {
    de: {
      'analysis-print.group': 'Analyse',
      'analysis-print.open': 'Druckanalyse',
      'analysis-print.tooltip': 'Prüft das Bauteil für den 3D-Druck: Überhänge, Auflagefläche, Wandstärke und Bauraum',
      'analysis-print.type': 'Analyse',
      'analysis-print.overhang': 'Überhang',
      'analysis-print.overhang.description': 'Druckrichtung +Z (wie im Slicer). Nach unten zeigende Flächen, die flacher als der Überhangwinkel sind, brauchen Stützstrukturen.',
      'analysis-print.thickness': 'Wandstärke',
      'analysis-print.thickness.description': 'Abstand von jeder Fläche senkrecht durch das Material zur gegenüberliegenden Fläche.',
      'analysis-print.class.fine': 'In Ordnung',
      'analysis-print.class.overhang': 'Überhang (Stützen nötig)',
      'analysis-print.class.bed': 'Auflage auf dem Druckbett',
      'analysis-print.class.thin': 'Dünner als die Mindestwandstärke',
      'analysis-print.class.critical': 'Dünner als die Düse',
      'analysis-print.note.angle': 'Überhangwinkel: {{angle}}° (Einstellung unter Optionen › Druck)',
      'analysis-print.note.size': 'Abmessungen: {{x}} × {{y}} × {{z}}',
      'analysis-print.note.fits': 'Passt in den Bauraum des {{printer}}.',
      'analysis-print.note.tooLarge': 'Zu groß für den Bauraum des {{printer}}.',
      'analysis-print.note.supports': 'Für die rot markierten Flächen braucht der Slicer Stützstrukturen.',
      'analysis-print.note.limits': 'Mindestwandstärke {{minWall}}, Düse {{nozzle}} (Optionen › Druck)',
      'analysis-print.note.thinnest': 'Dünnste Stelle: {{value}}',
      'analysis-print.noBody': 'Noch kein Körper vorhanden.',
      'analysis-print.computing': 'Wird berechnet …',
      'analysis-print.close': 'Schließen',
    },
    en: {
      'analysis-print.group': 'Analysis',
      'analysis-print.open': 'Print Analysis',
      'analysis-print.tooltip': 'Checks the part for 3D printing: overhangs, bed contact, wall thickness and build volume',
      'analysis-print.type': 'Analysis',
      'analysis-print.overhang': 'Overhang',
      'analysis-print.overhang.description': 'Build direction +Z (as in the slicer). Downward faces flatter than the overhang angle need supports.',
      'analysis-print.thickness': 'Wall Thickness',
      'analysis-print.thickness.description': 'Distance from every face straight through the material to the opposite face.',
      'analysis-print.class.fine': 'OK',
      'analysis-print.class.overhang': 'Overhang (needs supports)',
      'analysis-print.class.bed': 'On the print bed',
      'analysis-print.class.thin': 'Thinner than the minimum wall',
      'analysis-print.class.critical': 'Thinner than the nozzle',
      'analysis-print.note.angle': 'Overhang angle: {{angle}}° (set in Options › Printing)',
      'analysis-print.note.size': 'Size: {{x}} × {{y}} × {{z}}',
      'analysis-print.note.fits': 'Fits the build volume of the {{printer}}.',
      'analysis-print.note.tooLarge': 'Too large for the build volume of the {{printer}}.',
      'analysis-print.note.supports': 'The slicer needs supports for the faces marked red.',
      'analysis-print.note.limits': 'Minimum wall {{minWall}}, nozzle {{nozzle}} (Options › Printing)',
      'analysis-print.note.thinnest': 'Thinnest spot: {{value}}',
      'analysis-print.noBody': 'There is no solid yet.',
      'analysis-print.computing': 'Computing …',
      'analysis-print.close': 'Close',
    },
  },
  contributes: {
    ribbonGroups: [{ id: 'analysis-print.analysis', tab: 'inspect', labelKey: 'analysis-print.group', order: 10 }],
    commands: [
      {
        id: 'analysis-print.open',
        labelKey: 'analysis-print.open',
        tooltipKey: 'analysis-print.tooltip',
        icon: ICON,
        ribbon: { tab: 'inspect', group: 'analysis-print.analysis', order: 10, size: 'large' },
        isEnabled: ({ services }) => services.has('ui'),
        run: ({ services }) => services.get('ui').openDialog('analysis-print.panel'),
      },
    ],
    panels: [{ id: 'analysis-print.panel', titleKey: 'analysis-print.open', component: AnalysisPanel, kind: 'floating' }],
    analyses: [overhang, thickness],
  },
});
