export const APP_VERSION = '1.3.0';
export const APP_VERSION_CODE = 4;

export const PLAY_STORE_PACKAGE_ID = 'com.angellive.app';
export const DEFAULT_PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${PLAY_STORE_PACKAGE_ID}`;
export const DEFAULT_PLAY_STORE_MARKET_URL = `market://details?id=${PLAY_STORE_PACKAGE_ID}`;

/**
 * Normalizes version strings like "v1.3", "1.3.0", " 1.3.0-beta " into numeric parts [1, 3, 0].
 */
export function parseSemverParts(raw?: string | null): number[] | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^v/i, '').split('-')[0].split('+')[0].trim();
  if (!/^\d+(\.\d+){0,3}$/.test(cleaned)) return null;
  const parts = cleaned.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  while (parts.length < 3) parts.push(0);
  return parts;
}

/**
 * Compares two semantic version strings (e.g. "1.3.0" vs "1.2").
 * Returns 1 if `a > b`, -1 if `a < b`, and 0 if equal or unparseable.
 */
export function compareSemver(a?: string | null, b?: string | null): number {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  if (!pa || !pb) return 0;
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

/**
 * Formats a version string consistently with a leading "v" (e.g. "1.3.0" -> "v1.3.0").
 */
export function formatVersionLabel(version?: string | null): string {
  const trimmed = (version || APP_VERSION).trim();
  if (!trimmed) return `v${APP_VERSION}`;
  return /^v/i.test(trimmed) ? trimmed : `v${trimmed}`;
}

/**
 * Sanitizes Play Store URLs to safe https:// or market:// store links only.
 */
export function sanitizePlayStoreUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return DEFAULT_PLAY_STORE_URL;
  if (/^https:\/\/play\.google\.com\//i.test(trimmed) || /^market:\/\/details\?/i.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_PLAY_STORE_URL;
}
