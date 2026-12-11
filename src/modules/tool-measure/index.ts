import { defineModule } from '@core/api';
import { MeasurePanel } from './MeasurePanel';

// Own artwork: a caliper-like dimension between two marks.
const ICON = '<path d="M4 5v14M20 5v14"/><path d="M4 12h16"/><path d="M7 9l-3 3 3 3M17 9l3 3-3 3"/>';

/** Measure (Inventor 2013: Prüfen › Messen): distance, angle, size, volume and mass. */
export default defineModule({
  id: 'tool-measure',
  version: '1.0.0',
  requires: ['workspace-part'],
  translations: {
    de: {
      'tool-measure.group': 'Messen',
      'tool-measure.measure': 'Messen',
      'tool-measure.hint': 'Eine oder zwei Flächen bzw. Kanten anklicken. Ein dritter Klick beginnt eine neue Messung.',
      'tool-measure.area': 'Fläche',
      'tool-measure.length': 'Länge',
      'tool-measure.diameter': 'Durchmesser',
      'tool-measure.distance': 'Minimaler Abstand',
      'tool-measure.axisDistance': 'Achsabstand',
      'tool-measure.angle': 'Winkel',
      'tool-measure.body': 'Körper',
      'tool-measure.volume': 'Volumen',
      'tool-measure.mass': 'Masse ({{material}}, voll)',
      'tool-measure.surface': 'Oberfläche',
      'tool-measure.size': 'Abmessungen (X × Y × Z)',
      'tool-measure.restart': 'Neu beginnen',
      'tool-measure.close': 'Schließen',
    },
    en: {
      'tool-measure.group': 'Measure',
      'tool-measure.measure': 'Measure',
      'tool-measure.hint': 'Click one or two faces or edges. A third click starts a new measurement.',
      'tool-measure.area': 'Area',
      'tool-measure.length': 'Length',
      'tool-measure.diameter': 'Diameter',
      'tool-measure.distance': 'Minimum distance',
      'tool-measure.axisDistance': 'Axis distance',
      'tool-measure.angle': 'Angle',
      'tool-measure.body': 'Body',
      'tool-measure.volume': 'Volume',
      'tool-measure.mass': 'Mass ({{material}}, solid)',
      'tool-measure.surface': 'Surface area',
      'tool-measure.size': 'Size (X × Y × Z)',
      'tool-measure.restart': 'Restart',
      'tool-measure.close': 'Close',
    },
  },
  contributes: {
    ribbonGroups: [{ id: 'tool-measure.group', tab: 'inspect', labelKey: 'tool-measure.group', order: 5 }],
    commands: [
      {
        id: 'tool-measure.measure',
        labelKey: 'tool-measure.measure',
        icon: ICON,
        contextMenu: { kinds: ['face', 'edge'], order: 90 },
        ribbon: { tab: 'inspect', group: 'tool-measure.group', order: 10, size: 'large' },
        isEnabled: ({ services }) => services.has('ui') && services.has('kernel'),
        run: ({ services }) => services.get('ui').openDialog('tool-measure.panel'),
      },
    ],
    panels: [{ id: 'tool-measure.panel', titleKey: 'tool-measure.measure', component: MeasurePanel, kind: 'floating' }],
  },
});
