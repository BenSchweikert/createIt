import { defineModule } from '@core/api';
import { SectionDialog } from './SectionDialog';

// Own artwork: a cube cut diagonally, the cut face filled.
const SECTION_ICON = '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M12 4v16" stroke-dasharray="2 1.5"/><path d="M12 4l8 4v8l-8 4z" fill="currentColor" fill-opacity="0.3"/>';
const END_ICON = '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>';

/** Section view (Inventor 2013: Ansicht › Darstellung › Halbschnittansicht / Schnittansicht beenden). */
export default defineModule({
  id: 'view-section',
  version: '1.0.0',
  requires: ['view-navigation'],
  translations: {
    de: {
      'view-section.group': 'Darstellung',
      'view-section.half': 'Halbschnittansicht',
      'view-section.end': 'Schnittansicht beenden',
      'view-section.plane': 'Schnittebene',
      'view-section.planeSelected': 'Ebene gewählt',
      'view-section.planeMissing': 'Ebene oder ebene Fläche wählen',
      'view-section.offset': 'Versatz',
      'view-section.flip': 'Andere Seite zeigen',
      'view-section.hint': 'Nur die Darstellung wird geschnitten, das Modell bleibt unverändert. Schnittflächen erscheinen rot.',
    },
    en: {
      'view-section.group': 'Appearance',
      'view-section.half': 'Half Section View',
      'view-section.end': 'End Section View',
      'view-section.plane': 'Section plane',
      'view-section.planeSelected': 'Plane selected',
      'view-section.planeMissing': 'Select a plane or planar face',
      'view-section.offset': 'Offset',
      'view-section.flip': 'Show the other side',
      'view-section.hint': 'Only the display is cut; the model stays unchanged. Cut faces appear red.',
    },
  },
  contributes: {
    ribbonGroups: [{ id: 'view-section.group', tab: 'view', labelKey: 'view-section.group', order: 20 }],
    commands: [
      {
        id: 'view-section.half',
        labelKey: 'view-section.half',
        icon: SECTION_ICON,
        ribbon: { tab: 'view', group: 'view-section.group', order: 10, size: 'large' },
        isEnabled: ({ services }) => services.has('ui') && services.has('view'),
        run: ({ services }) => services.get('ui').openDialog('view-section.dialog'),
      },
      {
        id: 'view-section.end',
        labelKey: 'view-section.end',
        icon: END_ICON,
        ribbon: { tab: 'view', group: 'view-section.group', order: 20, size: 'small' },
        isEnabled: ({ services }) => services.has('view'),
        run: ({ services }) => services.get('view').setSectionPlane(null),
      },
    ],
    panels: [{ id: 'view-section.dialog', titleKey: 'view-section.half', component: SectionDialog, kind: 'floating' }],
  },
});
