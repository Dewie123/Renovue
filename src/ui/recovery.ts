// Session snapshot for crash recovery, kept in IndexedDB (in the installed app that lives in the
// app's own data folder). Unlike localStorage there is no 5 MB cap, so projects with photo
// materials are covered too. The snapshot never touches the user's real project file.
const DB = 'renoview';
const STORE = 'session';
const KEY = 'current';

export interface Snapshot {
  /** The project as .reno bytes. */
  bytes: Uint8Array;
  /** True when the snapshot holds changes that were never saved to a file. */
  dirty: boolean;
  /** The file it belongs to (Electron path or browser file name), if saved before. */
  filePath: string | null;
  name: string;
  savedAt: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const r = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(r.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export const readSnapshot = () => tx<Snapshot | undefined>('readonly', (s) => s.get(KEY));
export const writeSnapshot = (snap: Snapshot) => tx('readwrite', (s) => s.put(snap, KEY));
export const clearSnapshot = () => tx('readwrite', (s) => s.delete(KEY));
