import type { PendingMutation, ScheduleState, UserIdentity } from '../shared/types';

const DB_NAME = 'sijadwal-zaha-offline';
const DB_VERSION = 1;
const STORE_STATE = 'schedule_state';
const STORE_QUEUE = 'pending_mutations';
const STORE_PREFS = 'user_prefs';

export interface NotificationSettings {
  enabled: boolean;
  leadMinutes: number; // e.g., 5, 10, 15
  soundEnabled: boolean;
  remindBreakAndApel: boolean;
  remindPiket: boolean;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: true,
  leadMinutes: 10,
  soundEnabled: true,
  remindBreakAndApel: true,
  remindPiket: true,
};

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('IndexedDB open timeout'));
      }
    }, 1500);

    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_STATE)) {
          db.createObjectStore(STORE_STATE);
        }
        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_PREFS)) {
          db.createObjectStore(STORE_PREFS);
        }
      };
      req.onsuccess = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(req.result);
        }
      };
      req.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(req.error);
        }
      };
      req.onblocked = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error('IndexedDB blocked'));
        }
      };
    } catch (err) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    }
  });
}

export async function saveCachedScheduleState(state: ScheduleState): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readwrite');
      tx.objectStore(STORE_STATE).put(state, 'current');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      localStorage.setItem('sijadwal_zaha_state', JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }
}

export async function loadCachedScheduleState(): Promise<ScheduleState | null> {
  try {
    const db = await openDB();
    const res = await new Promise<ScheduleState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readonly');
      const req = tx.objectStore(STORE_STATE).get('current');
      req.onsuccess = () => resolve((req.result as ScheduleState) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (res) return res;
  } catch {
    // fallback below
  }
  try {
    const raw = localStorage.getItem('sijadwal_zaha_state');
    return raw ? (JSON.parse(raw) as ScheduleState) : null;
  } catch {
    return null;
  }
}

export async function enqueueOfflineMutation(mutation: PendingMutation): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      tx.objectStore(STORE_QUEUE).put(mutation);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      const current = await loadOfflineMutations();
      current.push(mutation);
      localStorage.setItem('sijadwal_zaha_queue', JSON.stringify(current));
    } catch {
      // ignore storage restrictions in sandboxed iframes
    }
  }
}

export async function loadOfflineMutations(): Promise<PendingMutation[]> {
  try {
    const db = await openDB();
    return await new Promise<PendingMutation[]>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => resolve((req.result as PendingMutation[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem('sijadwal_zaha_queue');
      return raw ? (JSON.parse(raw) as PendingMutation[]) : [];
    } catch {
      return [];
    }
  }
}

export async function removeOfflineMutation(id: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      tx.objectStore(STORE_QUEUE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      const current = (await loadOfflineMutations()).filter((m) => m.id !== id);
      localStorage.setItem('sijadwal_zaha_queue', JSON.stringify(current));
    } catch {
      // ignore storage restrictions in sandboxed iframes
    }
  }
}

export async function saveUserIdentity(user: UserIdentity): Promise<void> {
  try {
    localStorage.setItem('sijadwal_zaha_user', JSON.stringify(user));
  } catch {
    // ignore
  }
}

export function loadUserIdentity(): UserIdentity {
  try {
    const raw = localStorage.getItem('sijadwal_zaha_user');
    if (raw) {
      return JSON.parse(raw) as UserIdentity;
    }
  } catch {
    // ignore
  }
  return {
    clientId: `usr-${Math.random().toString(36).slice(2, 10)}`,
    name: 'Zainul Arifin, S.Si.',
    role: 'teacher',
    teacherCode: '24',
  };
}

export function saveNotificationSettings(settings: NotificationSettings): void {
  try {
    localStorage.setItem('sijadwal_zaha_notif', JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadNotificationSettings(): NotificationSettings {
  try {
    const raw = localStorage.getItem('sijadwal_zaha_notif');
    if (raw) return { ...DEFAULT_NOTIFICATION_SETTINGS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_NOTIFICATION_SETTINGS;
}
