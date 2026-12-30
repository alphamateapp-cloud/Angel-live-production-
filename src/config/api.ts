import { Capacitor } from '@capacitor/core';

function normalizeApiBase(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim()
    .replace(/\/+$/, '');
  if (!cleaned) return '';
  if (/^https?:\/\//i.test(cleaned)) {
    return cleaned;
  }
  return `https://${cleaned}`;
}

const RAW_API_BASE = normalizeApiBase(import.meta.env.VITE_API_BASE_URL || '');

const VIDEO_URL_PATTERN = /\.(mp4|webm|mov|m4v|3gp|3g2|mkv|ogv|mpeg|mpg|ts)(\?.*|#.*)?$/i;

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
 * True when running inside the native Android/iOS app without a Railway backend URL baked in.
 */
export function isNativeMissingApiBase(): boolean {
  return isNativeCapacitorApp() && !RAW_API_BASE;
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
 * Resolves a WebSocket path (e.g. `/ws`) to `wss://` or `ws://` for both Web and Capacitor Android.
 */
export function wsUrl(path = '/ws'): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (RAW_API_BASE) {
    const wsBase = RAW_API_BASE.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    return `${wsBase}${normalizedPath}`;
  }
  if (typeof window !== 'undefined' && window.location) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}${normalizedPath}`;
  }
  return `ws://localhost:3000${normalizedPath}`;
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

/**
 * Detects whether a media URL points to a video asset (e.g. Cloudflare R2 `.mp4` / `.mov` / `.webm`).
 */
export function isVideoMediaUrl(url?: string | null): boolean {
  if (!url) return false;
  return VIDEO_URL_PATTERN.test(url.trim());
}

/**
 * Safely parses JSON from an API response and detects Capacitor/SPA HTML fallbacks
 * (which happen when a native APK hits `https://localhost/api/...` with no VITE_API_BASE_URL).
 */
export async function parseJsonApiResponse<T extends Record<string, unknown>>(
  res: Response
): Promise<{ data: Partial<T>; isHtmlResponse: boolean; rawText: string }> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text().catch(() => '');
  const trimmed = rawText.trim();
  const looksLikeHtml =
    contentType.includes('text/html') ||
    /^<!doctype html/i.test(trimmed) ||
    /^<html[\s>]/i.test(trimmed);

  if (looksLikeHtml) {
    return { data: {}, isHtmlResponse: true, rawText };
  }

  if (!trimmed) {
    return { data: {}, isHtmlResponse: false, rawText: '' };
  }

  try {
    const parsed = JSON.parse(trimmed) as Partial<T>;
    return {
      data: parsed && typeof parsed === 'object' ? parsed : {},
      isHtmlResponse: false,
      rawText,
    };
  } catch {
    return { data: {}, isHtmlResponse: false, rawText };
  }
}

