import { defineModule } from '@core/api';

/** Ribbon tabs of the part environment, in the order of Inventor 2013. */
export default defineModule({
  id: 'workspace-part',
  version: '1.0.0',
  translations: {
    de: {
      'workspace-part.tab.model': '3D-Modell',
      'workspace-part.tab.inspect': 'Prüfen',
      'workspace-part.tab.tools': 'Extras',
      'workspace-part.tab.manage': 'Verwalten',
      'workspace-part.tab.view': 'Ansicht',
    },
    en: {
      'workspace-part.tab.model': '3D Model',
      'workspace-part.tab.inspect': 'Inspect',
      'workspace-part.tab.tools': 'Tools',
      'workspace-part.tab.manage': 'Manage',
      'workspace-part.tab.view': 'View',
    },
  },
  contributes: {
    ribbonTabs: [
      { id: '3d-model', labelKey: 'workspace-part.tab.model', order: 10, environment: 'part' },
      { id: 'inspect', labelKey: 'workspace-part.tab.inspect', order: 20, environment: 'part' },
      { id: 'tools', labelKey: 'workspace-part.tab.tools', order: 30, environment: 'part' },
      { id: 'manage', labelKey: 'workspace-part.tab.manage', order: 40, environment: 'part' },
      { id: 'view', labelKey: 'workspace-part.tab.view', order: 50, environment: 'part' },
    ],
  },
});
