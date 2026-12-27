export const MAX_ACCOUNT_SLOTS = 5;

const SLOTS_STORAGE_KEY = 'angel_live_account_slots_v1';
const ACTIVE_SLOT_STORAGE_KEY = 'angel_live_active_slot_v1';
const SKIP_SPLASH_SESSION_KEY = 'angel_live_skip_splash';

export interface SavedAccountSlot {
  slotIndex: number;
  uid: string;
  email: string;
  displayName: string;
  username: string;
  angelId: string;
  avatarUrl: string;
  lastUsedAt: number;
}

export function getSlotAppName(slotIndex: number): string | undefined {
  if (!Number.isInteger(slotIndex) || slotIndex <= 0) return undefined;
  return `angel_slot_${Math.min(MAX_ACCOUNT_SLOTS - 1, slotIndex)}`;
}

export function getActiveSlotIndex(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(ACTIVE_SLOT_STORAGE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    if (Number.isInteger(parsed) && parsed >= 0 && parsed < MAX_ACCOUNT_SLOTS) {
      return parsed;
    }
  } catch {
    // Ignore storage read error
  }
  return 0;
}

export function setActiveSlotIndex(slotIndex: number): void {
  if (typeof window === 'undefined') return;
  const clamped = Math.max(0, Math.min(MAX_ACCOUNT_SLOTS - 1, Math.floor(slotIndex)));
  try {
    window.localStorage.setItem(ACTIVE_SLOT_STORAGE_KEY, String(clamped));
  } catch {
    // Ignore storage write error
  }
}

export function loadSavedAccountSlots(): SavedAccountSlot[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SLOTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedAccountSlot =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.slotIndex === 'number' &&
              item.slotIndex >= 0 &&
              item.slotIndex < MAX_ACCOUNT_SLOTS &&
              typeof item.uid === 'string' &&
              item.uid.length > 0
          )
      )
      .slice(0, MAX_ACCOUNT_SLOTS)
      .sort((a, b) => a.slotIndex - b.slotIndex);
  } catch {
    return [];
  }
}

function persistAccountSlots(slots: SavedAccountSlot[]): SavedAccountSlot[] {
  const clean = slots.slice(0, MAX_ACCOUNT_SLOTS).sort((a, b) => a.slotIndex - b.slotIndex);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SLOTS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota errors
    }
  }
  return clean;
}

export function upsertSavedAccountSlot(entry: SavedAccountSlot): SavedAccountSlot[] {
  const existing = loadSavedAccountSlots();
  // Keep avatar metadata compact in localStorage (skip large data URLs)
  const safeAvatar =
    entry.avatarUrl && !entry.avatarUrl.startsWith('data:') && entry.avatarUrl.length <= 500
      ? entry.avatarUrl
      : '';
  const cleanEntry: SavedAccountSlot = {
    ...entry,
    avatarUrl: safeAvatar,
  };
  // Replace matching slotIndex or matching uid
  const filtered = existing.filter(
    (s) => s.slotIndex !== cleanEntry.slotIndex && s.uid !== cleanEntry.uid
  );
  return persistAccountSlots([...filtered, cleanEntry]);
}

export function removeSavedAccountSlot(slotIndex: number): SavedAccountSlot[] {
  const existing = loadSavedAccountSlots();
  const next = existing.filter((s) => s.slotIndex !== slotIndex);
  return persistAccountSlots(next);
}

export function findNextFreeSlotIndex(slots: SavedAccountSlot[] = loadSavedAccountSlots()): number | null {
  const used = new Set(slots.map((s) => s.slotIndex));
  for (let i = 0; i < MAX_ACCOUNT_SLOTS; i++) {
    if (!used.has(i)) return i;
  }
  return null;
}

export function switchToAccountSlot(slotIndex: number): void {
  setActiveSlotIndex(slotIndex);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(SKIP_SPLASH_SESSION_KEY, '1');
    } catch {
      // Ignore
    }
    window.location.reload();
  }
}

export function consumeSkipSplashFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const val = window.sessionStorage.getItem(SKIP_SPLASH_SESSION_KEY);
    if (val === '1') {
      window.sessionStorage.removeItem(SKIP_SPLASH_SESSION_KEY);
      return true;
    }
  } catch {
    // Ignore
  }
  return false;
}
