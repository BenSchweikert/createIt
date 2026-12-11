import { defineModule, type CommandContext } from '@core/api';
import { CONSTRAINT, COMPONENT } from './assembly';
import { ComponentDialog } from './ComponentDialog';
import { ConstraintDialog } from './ConstraintDialog';
import { InterferenceDialog } from './InterferenceDialog';
import { componentParams, constraintParams } from './params';

// Own artwork.
const PLACE_ICON = '<path d="M4 8l6-3 6 3v7l-6 3-6-3z"/><path d="M4 8l6 3 6-3M10 11v7"/><path d="M19 3v6M16 6h6"/>';
const CONSTRAIN_ICON = '<rect x="3" y="13" width="10" height="7"/><rect x="11" y="4" width="10" height="7"/><path d="M8 13v-3h6M16 11v3h-6" stroke-dasharray="2 1.5"/>';
const INTERFERENCE_ICON = '<rect x="3" y="7" width="11" height="11"/><rect x="10" y="3" width="11" height="11"/><path d="M10 7h4v7h-4z" fill="currentColor" fill-opacity="0.4"/>';

let translate: (key: string, options?: Record<string, unknown>) => string = (key) => key;

/** Asks for a createIt part file and opens the place dialog with its features. */
function place(ctx: CommandContext): void {
  const input = window.document.createElement('input');
  input.type = 'file';
  input.accept = '.json,.cit.json,application/json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    const ui = ctx.services.get('ui');
    try {
      const part = ctx.services.get('document').readPart(await file.text());
      const name = file.name.replace(/\.cit\.json$|\.json$/i, '') || part.name;
      ui.openDialog('feature-component.dialog', { part: name, features: part.features });
    } catch (error) {
      ui.notify(translate('feature-component.unreadable', { name: file.name, reason: (error as Error).message }));
    }
  };
  input.click();
}

/**
 * Assemblies, lightweight: other parts placed as components (their features copied into this
 * file), assembly constraints that position them, and interference analysis. Inventor keeps
 * assemblies in their own document; here they live in the part, so everything else (export,
 * drawing, measuring) works on them unchanged.
 */
export default defineModule({
  id: 'feature-component',
  version: '1.0.0',
  translations: {
    de: {
      'feature-component.tab': 'Zusammenfügen',
      'feature-component.group': 'Komponente',
      'feature-component.positionGroup': 'Position',
      'feature-component.inspectGroup': 'Überlagerung',
      'feature-component.place': 'Platzieren',
      'feature-component.place.tooltip': 'Bauteil (*.cit.json) als Komponente platzieren',
      'feature-component.constrain': 'Abhängig machen',
      'feature-component.interference': 'Überlagerung analysieren',
      'feature-component.component': 'Komponente',
      'feature-component.constraint': 'Abhängigkeit',
      'feature-component.part': 'Bauteil',
      'feature-component.position.x': 'Position X',
      'feature-component.position.y': 'Position Y',
      'feature-component.position.z': 'Position Z',
      'feature-component.rotation.x': 'Drehung um X',
      'feature-component.rotation.y': 'Drehung um Y',
      'feature-component.rotation.z': 'Drehung um Z',
      'feature-component.grounded': 'Fixiert',
      'feature-component.placeHint':
        'Die Komponente wird als Kopie in dieses Bauteil übernommen. Abhängigkeiten bestimmen ihre Lage; fixierte Komponenten bleiben stehen.',
      'feature-component.invalid': 'Ungültige Länge.',
      'feature-component.unreadable': '„{{name}}“ kann nicht platziert werden: {{reason}}',
      'feature-component.unsolved': 'Die Abhängigkeiten lassen sich nicht alle gleichzeitig erfüllen.',
      'feature-component.type': 'Typ',
      'feature-component.kind.mate': 'Passend',
      'feature-component.kind.flush': 'Fluchtend',
      'feature-component.kind.angle': 'Winkel',
      'feature-component.select': 'Auswahl',
      'feature-component.offset': 'Versatz',
      'feature-component.angle': 'Winkel',
      'feature-component.pickFirst': 'Erste Fläche wählen: ebene Fläche, Zylinderfläche (Achse) oder Ebene.',
      'feature-component.pickSecond': 'Zweite Fläche wählen (an einer anderen Komponente).',
      'feature-component.problem.same-component': 'Beide Flächen gehören zum selben Teil.',
      'feature-component.problem.mixed-geometry': 'Passend verbindet zwei Ebenen oder zwei Achsen; Fluchtend nur Ebenen.',
      'feature-component.problem.angle-needs-planes': 'Ein Winkel braucht zwei ebene Flächen.',
      'feature-component.interference.computing': 'Wird berechnet …',
      'feature-component.interference.none': 'Keine Überlagerung gefunden.',
      'feature-component.interference.bodies': 'Körper',
      'feature-component.interference.volume': 'Überlagertes Volumen',
      'feature-component.close': 'Schließen',
    },
    en: {
      'feature-component.tab': 'Assemble',
      'feature-component.group': 'Component',
      'feature-component.positionGroup': 'Position',
      'feature-component.inspectGroup': 'Interference',
      'feature-component.place': 'Place',
      'feature-component.place.tooltip': 'Place a part (*.cit.json) as a component',
      'feature-component.constrain': 'Constrain',
      'feature-component.interference': 'Analyze Interference',
      'feature-component.component': 'Component',
      'feature-component.constraint': 'Constraint',
      'feature-component.part': 'Part',
      'feature-component.position.x': 'Position X',
      'feature-component.position.y': 'Position Y',
      'feature-component.position.z': 'Position Z',
      'feature-component.rotation.x': 'Rotation about X',
      'feature-component.rotation.y': 'Rotation about Y',
      'feature-component.rotation.z': 'Rotation about Z',
      'feature-component.grounded': 'Grounded',
      'feature-component.placeHint': 'The component is copied into this part. Constraints decide where it sits; grounded components stay put.',
      'feature-component.invalid': 'Invalid length.',
      'feature-component.unreadable': '"{{name}}" cannot be placed: {{reason}}',
      'feature-component.unsolved': 'The constraints cannot all be met at once.',
      'feature-component.type': 'Type',
      'feature-component.kind.mate': 'Mate',
      'feature-component.kind.flush': 'Flush',
      'feature-component.kind.angle': 'Angle',
      'feature-component.select': 'Selections',
      'feature-component.offset': 'Offset',
      'feature-component.angle': 'Angle',
      'feature-component.pickFirst': 'Select the first face: planar face, cylindrical face (axis) or plane.',
      'feature-component.pickSecond': 'Select the second face (on another component).',
      'feature-component.problem.same-component': 'Both faces belong to the same part.',
      'feature-component.problem.mixed-geometry': 'Mate joins two planes or two axes; flush only planes.',
      'feature-component.problem.angle-needs-planes': 'An angle needs two planar faces.',
      'feature-component.interference.computing': 'Computing …',
      'feature-component.interference.none': 'No interference found.',
      'feature-component.interference.bodies': 'Bodies',
      'feature-component.interference.volume': 'Interfering volume',
      'feature-component.close': 'Close',
    },
  },
  contributes: {
    ribbonTabs: [{ id: 'assemble', labelKey: 'feature-component.tab', order: 15, environment: 'part' }],
    ribbonGroups: [
      { id: 'feature-component.group', tab: 'assemble', labelKey: 'feature-component.group', order: 10 },
      { id: 'feature-component.positionGroup', tab: 'assemble', labelKey: 'feature-component.positionGroup', order: 20 },
      { id: 'feature-component.inspectGroup', tab: 'inspect', labelKey: 'feature-component.inspectGroup', order: 40 },
    ],
    commands: [
      {
        id: 'feature-component.place',
        labelKey: 'feature-component.place',
        tooltipKey: 'feature-component.place.tooltip',
        icon: PLACE_ICON,
        ribbon: { tab: 'assemble', group: 'feature-component.group', order: 10, size: 'large' },
        isEnabled: ({ services }) => services.has('ui') && services.has('document'),
        run: place,
      },
      {
        id: 'feature-component.constrain',
        labelKey: 'feature-component.constrain',
        icon: CONSTRAIN_ICON,
        ribbon: { tab: 'assemble', group: 'feature-component.positionGroup', order: 10, size: 'large' },
        isEnabled: ({ services }) => services.has('document') && services.get('document').listFeatures().some((f) => f.type === COMPONENT),
        run: ({ services }) => services.get('ui').openDialog('feature-component.constraintDialog'),
      },
      {
        id: 'feature-component.interference',
        labelKey: 'feature-component.interference',
        icon: INTERFERENCE_ICON,
        ribbon: { tab: 'inspect', group: 'feature-component.inspectGroup', order: 10, size: 'large' },
        isEnabled: ({ services }) => services.has('kernel'),
        repeatable: false,
        run: ({ services }) => services.get('ui').openDialog('feature-component.interferenceDialog'),
      },
    ],
    panels: [
      { id: 'feature-component.dialog', titleKey: 'feature-component.component', component: ComponentDialog, kind: 'floating' },
      { id: 'feature-component.constraintDialog', titleKey: 'feature-component.constrain', component: ConstraintDialog, kind: 'floating' },
      { id: 'feature-component.interferenceDialog', titleKey: 'feature-component.interference', component: InterferenceDialog, kind: 'floating' },
    ],
    features: [
      {
        id: COMPONENT,
        version: 1,
        labelKey: 'feature-component.component',
        namePrefixKey: 'feature-component.component',
        icon: PLACE_ICON,
        params: componentParams,
        editPanel: 'feature-component.dialog',
      },
      {
        id: CONSTRAINT,
        version: 1,
        labelKey: 'feature-component.constraint',
        namePrefixKey: 'feature-component.constraint',
        icon: CONSTRAIN_ICON,
        params: constraintParams,
        editPanel: 'feature-component.constraintDialog',
      },
    ],
  },
  activate: (ctx) => {
    translate = (key, options) => ctx.t(key, options);
    // Components appear and disappear with the feature list: keep "Constrain" in step.
    // The part is also restored before the shell is up: only refresh once the UI exists.
    ctx.services.get('document').subscribe(() => {
      if (ctx.services.has('ui')) ctx.services.get('ui').refreshCommands();
    });
  },
});
