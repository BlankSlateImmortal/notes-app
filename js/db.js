// Thin promise wrapper around IndexedDB. Everything the app keeps lives here,
// on the device, so the app works with no connection.
const DB_NAME = 'vaults-app';
const VERSION = 2; // 2: the event log (js/events.js). A new store only: nothing existing is touched.
let dbp = null;

export function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      const has = (n) => d.objectStoreNames.contains(n);
      if (!has('notes')) d.createObjectStore('notes', { keyPath: 'id' }).createIndex('vaultId', 'vaultId');
      if (!has('blobs')) d.createObjectStore('blobs', { keyPath: 'id' }).createIndex('noteId', 'noteId');
      if (!has('vaults')) d.createObjectStore('vaults', { keyPath: 'id' });
      if (!has('outbox')) d.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
      if (!has('meta')) d.createObjectStore('meta', { keyPath: 'key' });
      if (!has('events')) d.createObjectStore('events', { keyPath: 'id' }).createIndex('at', 'at');
    };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; resolve(r.result); }; // another tab upgrading: step aside
    r.onerror = () => reject(r.error);
  });
  return dbp;
}

const req = (r) => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

async function store(name, mode = 'readonly') {
  const d = await open();
  return d.transaction(name, mode).objectStore(name);
}

export async function get(name, key) { return req((await store(name)).get(key)); }
export async function put(name, value) { return req((await store(name, 'readwrite')).put(value)); }
export async function del(name, key) { return req((await store(name, 'readwrite')).delete(key)); }
export async function clear(name) { return req((await store(name, 'readwrite')).clear()); }
export async function all(name, index, value) {
  const s = await store(name);
  return req(index ? s.index(index).getAll(value) : s.getAll());
}
