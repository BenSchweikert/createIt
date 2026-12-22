import { defineModule, type CommandContext } from '@core/api';
import { shellParams } from './params';
import { ShellDialog } from './ShellDialog';

/** Every body is a mesh body (dense STL): shell cannot work on any of them. */
const onlyMeshBodies = ({ services }: CommandContext) => {
  const bodies = services.has('kernel') ? services.get('kernel').bodies() : [];
  return bodies.length > 0 && bodies.every((b) => b.mesh);
};

const ICON = '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M7 9.5l5-2.5 5 2.5v5l-5 2.5-5-2.5z" stroke-dasharray="2 1.5"/>';

/** Shell (Inventor 2013: 3D-Modell › Ändern › Wandung). */
export default defineModule({
  id: 'feature-shell',
  version: '1.0.0',
  requires: ['feature-fillet'],
  translations: {
    de: {
      'feature-shell.shell': 'Wandung',
      'feature-shell.remove': 'Entfernen',
      'feature-shell.faceCount_one': '{{count}} Fläche offen',
      'feature-shell.faceCount_other': '{{count}} Flächen offen',
      'feature-shell.thickness': 'Dicke',
      'feature-shell.hint': 'Flächen anklicken, die offen bleiben sollen (ohne Auswahl entsteht ein geschlossener Hohlkörper).',
      'feature-shell.noBody': 'Es gibt noch keinen Volumenkörper.',
    },
    en: {
      'feature-shell.shell': 'Shell',
      'feature-shell.remove': 'Remove',
      'feature-shell.faceCount_one': '{{count}} face open',
      'feature-shell.faceCount_other': '{{count}} faces open',
      'feature-shell.thickness': 'Thickness',
      'feature-shell.hint': 'Click the faces to leave open (without a selection the body becomes a closed hollow).',
      'feature-shell.noBody': 'There is no solid body yet.',
    },
  },
  contributes: {
    commands: [
      {
        id: 'feature-shell.shell',
        labelKey: 'feature-shell.shell',
        icon: ICON,
        contextMenu: { kinds: ['face'], order: 30 },
        ribbon: { tab: '3d-model', group: 'feature-fillet.modify', order: 40, size: 'small' },
        isEnabled: (ctx) => ctx.services.has('ui') && !onlyMeshBodies(ctx),
        run: ({ services }) => services.get('ui').openDialog('feature-shell.dialog'),
      },
    ],
    panels: [{ id: 'feature-shell.dialog', titleKey: 'feature-shell.shell', component: ShellDialog, kind: 'floating' }],
    features: [
      { id: 'feature-shell.shell', version: 1, labelKey: 'feature-shell.shell', namePrefixKey: 'feature-shell.shell', icon: ICON, params: shellParams, editPanel: 'feature-shell.dialog' },
    ],
  },
});
