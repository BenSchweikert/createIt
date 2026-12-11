import { defineModule } from '@core/api';

/** Name of the built-in parameter that carries the print clearance into formulas. */
export const CLEARANCE_PARAMETER = 'clearance';

/** Printer profiles and the printing defaults used by checks and export. */
export default defineModule({
  id: 'data-printers',
  version: '1.0.0',
  requires: ['data-materials'],
  translations: {
    de: {
      'data-printers.group': 'Druck',
      'data-printers.printer': 'Drucker',
      'data-printers.material': 'Material',
      'data-printers.minWall': 'Minimale Wandstärke',
      'data-printers.overhangAngle': 'Überhangwinkel (ab dem Stützen nötig sind)',
      'data-printers.clearance': 'Spiel für Passungen (Parameter „clearance“)',
    },
    en: {
      'data-printers.group': 'Printing',
      'data-printers.printer': 'Printer',
      'data-printers.material': 'Material',
      'data-printers.minWall': 'Minimum wall thickness',
      'data-printers.overhangAngle': 'Overhang angle (supports needed beyond)',
      'data-printers.clearance': 'Clearance for fits (parameter "clearance")',
    },
  },
  contributes: {
    printerProfiles: [
      {
        id: 'creality-ender-3-v3-ke',
        name: 'Creality Ender-3 V3 KE',
        buildVolume: { x: 220, y: 220, z: 240 },
        nozzleDiameter: 0.4,
        firmware: 'Klipper',
        slicers: ['Creality Print', 'OrcaSlicer'],
      },
    ],
    settings: [
      {
        id: 'print',
        labelKey: 'data-printers.group',
        order: 40,
        fields: [
          {
            key: 'print.printerProfile',
            labelKey: 'data-printers.printer',
            type: 'enum',
            default: 'creality-ender-3-v3-ke',
            optionsFrom: 'printerProfiles',
          },
          { key: 'print.material', labelKey: 'data-printers.material', type: 'enum', default: 'pla', optionsFrom: 'materials' },
          {
            key: 'print.minWall',
            labelKey: 'data-printers.minWall',
            type: 'number',
            quantity: 'length',
            default: 0.8,
            min: 0.1,
            max: 20,
          },
          {
            key: 'print.overhangAngle',
            labelKey: 'data-printers.overhangAngle',
            type: 'number',
            quantity: 'angle',
            default: 45,
            min: 0,
            max: 89,
          },
          {
            key: 'print.clearance',
            labelKey: 'data-printers.clearance',
            type: 'number',
            quantity: 'length',
            default: 0.2,
            min: 0,
            max: 2,
            step: 0.05,
          },
        ],
      },
    ],
  },
  activate: ({ services, settings }) => {
    // The clearance depends on printer and material, not on the part: formulas use it by name.
    const apply = () =>
      services.get('document').setBuiltinParameter(CLEARANCE_PARAMETER, { value: settings.get<number>('print.clearance'), length: true });
    apply();
    settings.subscribe(apply);
  },
});
