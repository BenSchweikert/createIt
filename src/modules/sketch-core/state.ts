import type { SketchController } from './controller';

/** The sketch controller of this app instance, created when the module is activated. */
let controller: SketchController | null = null;

export function setController(c: SketchController): void {
  controller = c;
}

export function getController(): SketchController | null {
  return controller;
}
