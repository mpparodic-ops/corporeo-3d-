import type { CommercialProject } from '../types/commercial';

const DB_NAME = 'corporeo3d_commercial_db';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const FALLBACK_KEY = 'corporeo3d_commercial_projects_v1';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readFallback(): CommercialProject[] {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CommercialProject[]) : [];
  } catch {
    return [];
  }
}

function writeFallback(items: CommercialProject[]): void {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(items.slice(0, 12)));
  } catch {
    // Ignore storage quota errors
  }
}

export async function listCommercialProjects(): Promise<CommercialProject[]> {
  const db = await openDb();
  if (!db) {
    return readFallback().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (req.result as CommercialProject[]) ?? [];
        list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        resolve(list);
      };
      req.onerror = () => resolve(readFallback());
    } catch {
      resolve(readFallback());
    } finally {
      db.close();
    }
  });
}

export async function saveCommercialProject(project: CommercialProject): Promise<void> {
  const stamped: CommercialProject = {
    ...project,
    updatedAt: new Date().toISOString(),
  };
  const db = await openDb();
  if (!db) {
    const list = readFallback().filter((p) => p.id !== stamped.id);
    writeFallback([stamped, ...list]);
    return;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(stamped);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        const list = readFallback().filter((p) => p.id !== stamped.id);
        writeFallback([stamped, ...list]);
        resolve();
      };
    } catch {
      resolve();
    } finally {
      db.close();
    }
  });
}

export async function deleteCommercialProject(id: string): Promise<void> {
  const db = await openDb();
  if (!db) {
    writeFallback(readFallback().filter((p) => p.id !== id));
    return;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    } finally {
      db.close();
    }
  });
}

export function serializeCommercialProject(project: CommercialProject): string {
  return JSON.stringify(project, null, 2);
}

export function parseCommercialProjectJson(rawText: string): CommercialProject {
  const parsed = JSON.parse(rawText) as CommercialProject;
  if (!parsed || parsed.version !== 1 || !parsed.id || !parsed.quad || !parsed.calibration) {
    throw new Error('Archivo de proyecto .escenario.json inválido.');
  }
  return parsed;
}
