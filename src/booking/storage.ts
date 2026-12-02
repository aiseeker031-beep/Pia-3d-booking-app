import type { CurrencyCode, DemoBookingRecord, GraphicsQuality, LanguageCode } from '../types';

const PREFS_KEY = 'pia3d_demo_prefs_v1';
const DB_NAME = 'pia3d_demo_bookings_db';
const STORE_NAME = 'bookings';

export interface StoredPreferences {
  currency: CurrencyCode;
  language: LanguageCode;
  quality: GraphicsQuality;
}

export function loadPreferences(): Partial<StoredPreferences> {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<StoredPreferences>;
  } catch {
    return {};
  }
}

export function savePreferences(prefs: Partial<StoredPreferences>): void {
  try {
    const merged = { ...loadPreferences(), ...prefs };
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

function openBookingsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'reference' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveDemoBooking(record: DemoBookingRecord): Promise<void> {
  const db = await openBookingsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listDemoBookings(): Promise<DemoBookingRecord[]> {
  const db = await openBookingsDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as DemoBookingRecord[]) ?? []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}
