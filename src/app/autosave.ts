import type { DocumentService } from '../core/services';

/** The part as text, in localStorage: written synchronously, so it also survives a reload. */
const LOCAL_KEY = 'createit.autosave.v1';
/**
 * Where the latest autosave lives: absent or "local" → `LOCAL_KEY`, "idb" → IndexedDB. Kept in
 * localStorage, so clearing it (as the tests and "clear site data" do) also drops a part in
 * IndexedDB instead of resurrecting it.
 */
const WHERE_KEY = 'createit.autosave.where';
/** Larger parts (imported files of up to 100 MB) go to IndexedDB; localStorage holds about 5 MB. */
const LOCAL_LIMIT = 2_000_000;
const DB_NAME = 'createit';
const STORE = 'autosave';
const RECORD = 'part';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function read(db: IDBDatabase): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(RECORD);
    request.onsuccess = () => resolve(typeof request.result === 'string' ? request.result : undefined);
    request.onerror = () => reject(request.error);
  });
}

/** Transactions on one store run in the order they were created, so the last write wins. */
function write(db: IDBDatabase, text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(text, RECORD);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/**
 * Keeps the current part in browser storage, so a reload or crash loses nothing.
 * The file on disk is still written with Save (Ctrl+S).
 */
export async function startAutosave(document: DocumentService): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
  } catch (error) {
    console.warn('createIt: IndexedDB unavailable, large parts are not autosaved', error);
  }
  try {
    const raw = localStorage.getItem(WHERE_KEY) === 'idb' ? db && (await read(db)) : localStorage.getItem(LOCAL_KEY);
    if (raw) document.load(raw);
  } catch (error) {
    console.warn('createIt: autosave could not be restored', error);
  }

  /** Counts local writes, so a slow IndexedDB write does not override a newer local one. */
  let localWrites = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    clearTimeout(timer);
    let text: string;
    try {
      text = document.serialize();
    } catch {
      return;
    }
    if (text.length <= LOCAL_LIMIT) {
      try {
        localStorage.setItem(LOCAL_KEY, text);
        localStorage.setItem(WHERE_KEY, 'local');
        localWrites++;
        return;
      } catch {
        // Storage full: try IndexedDB.
      }
    }
    if (!db) return;
    const localBefore = localWrites;
    write(db, text).then(
      () => {
        if (localWrites !== localBefore) return;
        localStorage.setItem(WHERE_KEY, 'idb');
        localStorage.removeItem(LOCAL_KEY);
      },
      // Storage full or blocked: the session continues without autosave.
      () => undefined,
    );
  };
  document.subscribe(() => {
    clearTimeout(timer);
    timer = setTimeout(save, 400);
  });
  window.addEventListener('pagehide', save);
}
