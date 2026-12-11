import type { DocumentService } from '../core/services';

const KEY = 'createit.autosave.v1';

/**
 * Keeps the current part in browser storage, so a reload or crash loses nothing.
 * The file on disk is still written with Save (Ctrl+S).
 */
export function startAutosave(document: DocumentService): void {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) document.load(raw);
  } catch (error) {
    console.warn('createIt: autosave could not be restored', error);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const write = () => {
    try {
      localStorage.setItem(KEY, document.serialize());
    } catch {
      // Storage full or blocked: the session continues without autosave.
    }
  };
  document.subscribe(() => {
    clearTimeout(timer);
    timer = setTimeout(write, 400);
  });
  window.addEventListener('pagehide', write);
}
