import { Capacitor } from '@capacitor/core';

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

/**
 * Returns true when running inside the packaged Capacitor Android / iOS native app.
 */
export function isNativeCapacitorApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Base URL for the Railway backend API.
 * - On same-origin Web hosting (Railway full-stack / local dev), returns `''` so relative `/api/...` works automatically.
 * - On Capacitor Android APK/AAB (or split Web frontend), uses `VITE_API_BASE_URL` (your Railway HTTPS URL).
 */
export function getApiBaseUrl(): string {
  return RAW_API_BASE;
}

/**
 * Resolves an API path (e.g. `/api/sfu/ice-servers`) to either a relative path (Web)
 * or full Railway HTTPS URL (Capacitor Android / external Web).
 */
export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return RAW_API_BASE ? `${RAW_API_BASE}${normalizedPath}` : normalizedPath;
}

/**
 * Resolves server-hosted media paths like `/api/gifts/media/...` cleanly on both Web and Android.
 */
export function resolveServerMediaUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith('/api/')) {
    return apiUrl(url);
  }
  return url;
}
