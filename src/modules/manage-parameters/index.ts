import { defineModule } from '@core/api';
import { ParametersDialog } from './ParametersDialog';

const ICON = '<text x="4" y="17" font-size="13" font-style="italic" font-weight="700" stroke="none" fill="currentColor">fx</text>';

/** User parameters (Inventor 2013: Verwalten › Parameter). */
export default defineModule({
  id: 'manage-parameters',
  version: '1.0.0',
  requires: ['workspace-part'],
  translations: {
    de: {
      'manage-parameters.group': 'Parameter',
      'manage-parameters.open': 'Parameter',
      'manage-parameters.name': 'Parametername',
      'manage-parameters.unit': 'Einheit',
      'manage-parameters.unit.mm': 'mm',
      'manage-parameters.unit.deg': 'Grad',
      'manage-parameters.unit.ul': 'oE',
      'manage-parameters.expression': 'Gleichung',
      'manage-parameters.value': 'Wert',
      'manage-parameters.comment': 'Kommentar',
      'manage-parameters.delete': 'Löschen',
      'manage-parameters.add': 'Zahl hinzufügen',
      'manage-parameters.newName': 'Parameter',
      'manage-parameters.empty': 'Noch keine Benutzerparameter. Sie lassen sich in jedem Längenfeld und in Skizzenbemaßungen verwenden, z. B. „breite / 2“.',
      'manage-parameters.failed': 'Diese Formeln lassen sich mit den neuen Werten nicht berechnen: {{names}}',
      'manage-parameters.builtin': 'Vorgabe (Optionen)',
      'manage-parameters.builtin.clearance': 'Spiel für Passungen, Optionen › Druck',
    },
    en: {
      'manage-parameters.group': 'Parameters',
      'manage-parameters.open': 'Parameters',
      'manage-parameters.name': 'Parameter name',
      'manage-parameters.unit': 'Unit',
      'manage-parameters.unit.mm': 'mm',
      'manage-parameters.unit.deg': 'deg',
      'manage-parameters.unit.ul': 'ul',
      'manage-parameters.expression': 'Equation',
      'manage-parameters.value': 'Value',
      'manage-parameters.comment': 'Comment',
      'manage-parameters.delete': 'Delete',
      'manage-parameters.add': 'Add Numeric',
      'manage-parameters.newName': 'Parameter',
      'manage-parameters.empty': 'No user parameters yet. They can be used in every length field and in sketch dimensions, e.g. “width / 2”.',
      'manage-parameters.failed': 'These formulas cannot be calculated with the new values: {{names}}',
      'manage-parameters.builtin': 'Preset (options)',
      'manage-parameters.builtin.clearance': 'Clearance for fits, Options › Printing',
    },
  },
  contributes: {
    ribbonGroups: [{ id: 'manage-parameters.parameters', tab: 'manage', labelKey: 'manage-parameters.group', order: 10 }],
    commands: [
      {
        id: 'manage-parameters.open',
        labelKey: 'manage-parameters.open',
        icon: ICON,
        ribbon: { tab: 'manage', group: 'manage-parameters.parameters', order: 10, size: 'large' },
        isEnabled: ({ services }) => services.has('ui'),
        run: ({ services }) => services.get('ui').openDialog('manage-parameters.dialog'),
      },
    ],
    panels: [{ id: 'manage-parameters.dialog', titleKey: 'manage-parameters.open', component: ParametersDialog, kind: 'modal' }],
  },
});
