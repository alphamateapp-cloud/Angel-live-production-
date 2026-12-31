/**
 * Secure PIN hashing (SHA-256 via Web Crypto with deterministic fallback)
 * and safe WhatsApp deep-link utilities for Host Agencies & Coin Sellers.
 */

export async function hashSellerPin(sellerId: string, rawPin: string): Promise<string> {
  const normalized = `angel_seller_pin_v1:${sellerId}:${rawPin.trim()}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(normalized);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below if Web Crypto is unavailable in an older WebView
  }
  // Deterministic 64-hex fallback hash (never stores raw PIN)
  let h1 = 0xdeadbeef ^ normalized.length;
  let h2 = 0x41c6ce57 ^ normalized.length;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const part = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return `${part(h1)}${part(h2)}${part(h1 ^ 0x9e3779b9)}${part(h2 ^ 0x85ebca6b)}${part(
    h1 + h2
  )}${part(h1 ^ h2)}${part(h2 * 31)}${part(h1 * 17)}`;
}

export function isValidSellerPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test(pin.trim());
}

export function sanitizeWhatsAppDigits(input: string): string {
  return input.replace(/[^\d]/g, '').slice(0, 18);
}

export function buildWhatsAppUrl(phone: string, message?: string): string {
  const digits = sanitizeWhatsAppDigits(phone);
  if (!digits) return '';
  const query = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/${digits}${query}`;
}

export function formatFirestoreDateTime(ts: unknown): string {
  if (!ts) return 'Just now';
  try {
    if (typeof ts === 'string') {
      const d = new Date(ts);
      return Number.isNaN(d.getTime()) ? ts : d.toLocaleString();
    }
    if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
      const d = (ts as { toDate: () => Date }).toDate();
      return d.toLocaleString();
    }
    if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
      const d = new Date(Number((ts as { seconds: number }).seconds) * 1000);
      return d.toLocaleString();
    }
  } catch {
    // ignore
  }
  return 'Just now';
}
