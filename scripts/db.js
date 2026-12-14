const DB_NAME = 'zykrave_home_db';
const DB_VERSION = 1;
const STORE_MEDIA = 'media';

let dbPromise = null;
const objectUrlCache = new Map();

function openDb() {
  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

export async function putMedia(id, blob, meta = {}) {
  const db = await openDb();
  revokeMediaUrl(id);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    const store = tx.objectStore(STORE_MEDIA);
    store.put({
      id,
      blob,
      mimeType: blob.type || meta.mimeType || 'application/octet-stream',
      name: meta.name || id,
      updatedAt: Date.now()
    });
    tx.oncomplete = () => resolve(id);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getMedia(id) {
  if (!id) return null;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readonly');
    const store = tx.objectStore(STORE_MEDIA);
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function getMediaUrl(id) {
  if (!id) return null;
  if (objectUrlCache.has(id)) {
    return objectUrlCache.get(id);
  }
  const record = await getMedia(id);
  if (!record || !(record.blob instanceof Blob)) {
    return null;
  }
  const url = URL.createObjectURL(record.blob);
  objectUrlCache.set(id, url);
  return url;
}

export function revokeMediaUrl(id) {
  if (objectUrlCache.has(id)) {
    URL.revokeObjectURL(objectUrlCache.get(id));
    objectUrlCache.delete(id);
  }
}

export async function deleteMedia(id) {
  if (!id) return;
  revokeMediaUrl(id);
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllMedia() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readonly');
    const req = tx.objectStore(STORE_MEDIA).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function clearAllMedia() {
  for (const id of objectUrlCache.keys()) {
    revokeMediaUrl(id);
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
