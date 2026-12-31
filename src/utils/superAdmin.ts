import { sanitizeId, toDisplayEmail } from '../firebase';

export const SUPER_ADMIN_EMAILS = [
  'saifkhokhar657@gmail.com',
  'pardaislive@gmail.com',
] as const;

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email || typeof email !== 'string') return false;
  const normalized = toDisplayEmail(email);
  return (SUPER_ADMIN_EMAILS as readonly string[]).includes(normalized);
}

const DEVICE_ID_STORAGE_KEY = 'angel_live_device_id_v1';

/**
 * Generates or retrieves a persistent device identifier for Device Ban enforcement.
 */
export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'dev_server';
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const uaHash = Array.from(navigator.userAgent || 'web')
      .reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0)
      .toString(36)
      .replace('-', 'n');
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : Math.random().toString(36).slice(2, 14) + Date.now().toString(36);
    const created = sanitizeId(`dev_${uaHash}_${rand}`).slice(0, 48);
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return sanitizeId(`dev_mem_${Date.now().toString(36)}`);
  }
}
