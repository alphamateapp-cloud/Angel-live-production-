import type { CSSProperties } from 'react';
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { apiUrl, resolveServerMediaUrl } from '../config/api';
import type { GiftAnimationFormat } from '../types/angel';

export const MAX_GIFT_ANIMATION_SECONDS = 10;
export const MAX_CLOUD_GIFT_BYTES = 14 * 1024 * 1024; // 14 MB max for persistent Firestore cloud storage
const CHUNK_BINARY_BYTES = 420 * 1024; // ~420 KB binary -> ~560 KB base64 (safely under 1MB Firestore doc limit)

const IDB_NAME = 'angel_live_gift_media_v1';
const IDB_STORE = 'blobs';
const FSMEDIA_PREFIX = 'fsmedia://';
const IDB_PREFIX = 'idb://';

const objectUrlCache = new Map<string, string>();
const inFlightResolves = new Map<string, Promise<string>>();

export function detectGiftAnimationFormat(source: File | string): GiftAnimationFormat {
  const raw =
    typeof source === 'string'
      ? source.trim().toLowerCase()
      : `${source.name || ''} ${source.type || ''}`.toLowerCase();

  if (!raw) return 'none';
  if (raw.includes('.svga') || raw.includes('application/x-svga')) return 'svga';
  if (raw.includes('.webm') || raw.includes('video/webm')) return 'webm';
  if (raw.includes('.mp4') || raw.includes('video/mp4')) return 'mp4';
  if (raw.includes('.mov') || raw.includes('video/quicktime')) return 'mov';
  if (raw.includes('.webp') || raw.includes('image/webp')) return 'webp';
  if (raw.includes('.gif') || raw.includes('image/gif')) return 'gif';
  if (raw.includes('.png') || raw.includes('image/png') || raw.includes('image/apng')) return 'png';
  return 'none';
}

export function formatToMimeType(format: GiftAnimationFormat, fallbackType?: string): string {
  const cleanFallback = (fallbackType || '').split(';')[0].trim().toLowerCase();
  if (cleanFallback && cleanFallback.includes('/') && cleanFallback.length <= 80) {
    return cleanFallback;
  }
  switch (format) {
    case 'webm':
      return 'video/webm';
    case 'mp4':
      return 'video/mp4';
    case 'mov':
      return 'video/quicktime';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'png':
      return 'image/png';
    case 'svga':
      return 'application/x-svga';
    default:
      return 'application/octet-stream';
  }
}

export function isVideoGiftFormat(format?: GiftAnimationFormat): boolean {
  return format === 'webm' || format === 'mp4' || format === 'mov';
}

/**
 * Reads the duration in seconds of a browser-playable video file (WebM/MP4/MOV).
 * Returns null if the browser cannot inspect metadata (e.g. SVGA or WebP).
 */
export function readVideoDurationSec(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const format = detectGiftAnimationFormat(file);
    if (!isVideoGiftFormat(format)) {
      resolve(null);
      return;
    }
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve(null);
    }, 3500);

    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const dur = Number.isFinite(video.duration) ? video.duration : null;
      cleanup();
      resolve(dur);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(null);
    };
    video.src = url;
  });
}

/**
 * Compresses a PNG thumbnail while preserving full alpha transparency.
 */
export function compressPngThumbnail(file: File, maxDim = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read PNG file.'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Invalid PNG thumbnail image.'));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const sliceSize = 0x8000;
  for (let i = 0; i < bytes.length; i += sliceSize) {
    const sub = bytes.subarray(i, i + sliceSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const len = binary.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function openGiftMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const dbInstance = req.result;
      if (!dbInstance.objectStoreNames.contains(IDB_STORE)) {
        dbInstance.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB unavailable'));
  });
}

async function idbGetBlob(key: string): Promise<Blob | null> {
  try {
    const idb = await openGiftMediaDb();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
    return blob || null;
  } catch {
    return null;
  }
}

async function idbPutBlob(key: string, blob: Blob): Promise<void> {
  try {
    const idb = await openGiftMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to store gift blob'));
    });
  } catch {
    // Ignore IndexedDB quota/privacy-mode errors; memory cache still works
  }
}

/**
 * Reads a raw Blob stored locally under an `idb://...` key (used to migrate legacy local gifts to Firestore cloud).
 */
export async function readLocalGiftBlob(idbUrl: string): Promise<Blob | null> {
  if (!idbUrl.startsWith(IDB_PREFIX)) return null;
  const key = idbUrl.slice(IDB_PREFIX.length);
  return idbGetBlob(key);
}

/**
 * Stores a local gift animation blob in IndexedDB (last-resort local-only fallback).
 */
export async function saveLocalGiftBlob(key: string, blob: Blob): Promise<string> {
  const safeKey = key.replace(/[^a-zA-Z0-9_.-]/g, '_');
  await idbPutBlob(safeKey, blob);
  const idbUrl = `${IDB_PREFIX}${safeKey}`;
  const prev = objectUrlCache.get(idbUrl);
  if (prev) URL.revokeObjectURL(prev);
  objectUrlCache.set(idbUrl, URL.createObjectURL(blob));
  return idbUrl;
}

/**
 * Uploads a gift animation file directly into Firebase Firestore (`gift_media/{mediaId}` + chunks)
 * so EVERY user, account, device, preview, and deployment plays the exact same full video permanently.
 */
export async function uploadGiftMediaToFirestore(
  fileOrBlob: Blob,
  format: GiftAnimationFormat,
  fileName = 'gift_animation',
  onProgress?: (pct: number) => void
): Promise<{ uploaded: boolean; publicUrl?: string; error?: string }> {
  try {
    if (format === 'none') {
      return { uploaded: false, error: 'Unsupported gift media format.' };
    }
    const adminEmail = auth.currentUser?.email?.trim() || '';
    if (!adminEmail) {
      return { uploaded: false, error: 'Super Admin authentication required.' };
    }
    if (fileOrBlob.size <= 0) {
      return { uploaded: false, error: 'Empty gift animation file.' };
    }
    if (fileOrBlob.size > MAX_CLOUD_GIFT_BYTES) {
      return {
        uploaded: false,
        error: `Animation is ${(fileOrBlob.size / (1024 * 1024)).toFixed(1)} MB — max 14 MB for built-in cloud sync.`,
      };
    }

    onProgress?.(6);
    const buffer = await fileOrBlob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const totalBytes = bytes.byteLength;
    const totalChunks = Math.max(1, Math.ceil(totalBytes / CHUNK_BINARY_BYTES));
    if (totalChunks > 36) {
      return { uploaded: false, error: 'Animation file exceeds maximum cloud chunk limit.' };
    }

    const mimeType = formatToMimeType(format, fileOrBlob.type);
    const mediaId = `gmedia_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const cleanFileName = fileName.replace(/[^\w.\- ()]/g, '_').slice(0, 160) || `gift.${format}`;

    // 1. Write metadata doc first
    await setDoc(doc(db, 'gift_media', mediaId), {
      id: mediaId,
      mimeType,
      format,
      totalChunks,
      totalBytes,
      fileName: cleanFileName,
      uploadedBy: adminEmail.slice(0, 160),
      createdAt: serverTimestamp(),
    });
    onProgress?.(12);

    // 2. Upload chunks in small parallel batches of 3 for speed + smooth progress
    const batchSize = 3;
    let uploadedChunks = 0;
    for (let start = 0; start < totalChunks; start += batchSize) {
      const end = Math.min(totalChunks, start + batchSize);
      const writes: Promise<void>[] = [];
      for (let i = start; i < end; i += 1) {
        const slice = bytes.subarray(i * CHUNK_BINARY_BYTES, (i + 1) * CHUNK_BINARY_BYTES);
        const b64 = uint8ToBase64(slice);
        const chunkId = String(i);
        writes.push(
          setDoc(doc(db, 'gift_media', mediaId, 'chunks', chunkId), {
            id: chunkId,
            mediaId,
            index: i,
            data: b64,
          }).then(() => {
            uploadedChunks += 1;
            const pct = Math.min(98, 12 + Math.round((uploadedChunks / totalChunks) * 86));
            onProgress?.(pct);
          })
        );
      }
      await Promise.all(writes);
    }

    const fsUrl = `${FSMEDIA_PREFIX}${mediaId}`;
    const typedBlob = new Blob([bytes], { type: mimeType });
    await idbPutBlob(`fsmedia_${mediaId}`, typedBlob);
    const prev = objectUrlCache.get(fsUrl);
    if (prev) URL.revokeObjectURL(prev);
    objectUrlCache.set(fsUrl, URL.createObjectURL(typedBlob));
    onProgress?.(100);

    return { uploaded: true, publicUrl: fsUrl };
  } catch (error) {
    return {
      uploaded: false,
      error: error instanceof Error ? error.message : 'Cloud upload failed',
    };
  }
}

/**
 * Synchronously returns a playable URL if the URL is direct (HTTP/relative/data:)
 * or already resolved in the in-memory objectUrlCache, preventing fallback flashes.
 */
export function getImmediateGiftMediaUrl(url?: string): string {
  if (!url) return '';
  if (!url.startsWith(IDB_PREFIX) && !url.startsWith(FSMEDIA_PREFIX)) return url;
  return objectUrlCache.get(url) || '';
}

async function resolveFirestoreGiftMedia(fsUrl: string): Promise<string> {
  const mediaId = fsUrl.slice(FSMEDIA_PREFIX.length).trim();
  if (!mediaId) return '';

  // 1. Fast local IndexedDB cache check (zero Firestore reads after first fetch on this device!)
  const cachedBlob = await idbGetBlob(`fsmedia_${mediaId}`);
  if (cachedBlob && cachedBlob.size > 0) {
    const objectUrl = URL.createObjectURL(cachedBlob);
    objectUrlCache.set(fsUrl, objectUrl);
    return objectUrl;
  }

  // 2. Fetch metadata + all chunks in parallel from Firestore
  try {
    const [metaSnap, chunksSnap] = await Promise.all([
      getDoc(doc(db, 'gift_media', mediaId)),
      getDocs(collection(db, 'gift_media', mediaId, 'chunks')),
    ]);

    if (!metaSnap.exists() || chunksSnap.empty) {
      return '';
    }
    const meta = metaSnap.data() as {
      mimeType?: string;
      format?: GiftAnimationFormat;
      totalChunks?: number;
    };
    const chunkDocs = chunksSnap.docs
      .map((d) => d.data() as { index?: number; data?: string })
      .filter((c) => typeof c.data === 'string' && c.data.length > 0)
      .sort((a, b) => Number(a.index || 0) - Number(b.index || 0));

    if (chunkDocs.length === 0) return '';
    if (meta.totalChunks && chunkDocs.length < meta.totalChunks) {
      return '';
    }

    const parts: BlobPart[] = chunkDocs.map((c) => {
      const arr = base64ToUint8(c.data || '');
      return arr.buffer as ArrayBuffer;
    });
    const mimeType = meta.mimeType || formatToMimeType(meta.format || 'none');
    const blob = new Blob(parts, { type: mimeType });
    if (blob.size === 0) return '';

    await idbPutBlob(`fsmedia_${mediaId}`, blob);
    const objectUrl = URL.createObjectURL(blob);
    objectUrlCache.set(fsUrl, objectUrl);
    return objectUrl;
  } catch {
    return '';
  }
}

export async function resolveGiftMediaUrl(url?: string): Promise<string> {
  if (!url) return '';
  if (!url.startsWith(IDB_PREFIX) && !url.startsWith(FSMEDIA_PREFIX)) return url;

  const cached = objectUrlCache.get(url);
  if (cached) return cached;

  const existingPromise = inFlightResolves.get(url);
  if (existingPromise) return existingPromise;

  const promise = (async () => {
    if (url.startsWith(FSMEDIA_PREFIX)) {
      return resolveFirestoreGiftMedia(url);
    }
    const key = url.slice(IDB_PREFIX.length);
    const blob = await idbGetBlob(key);
    if (!blob) return '';
    const objectUrl = URL.createObjectURL(blob);
    objectUrlCache.set(url, objectUrl);
    return objectUrl;
  })().finally(() => {
    inFlightResolves.delete(url);
  });

  inFlightResolves.set(url, promise);
  return promise;
}

/**
 * Quietly pre-downloads & caches cloud gift animations in the background so
 * playback starts in 0ms the instant any user sends or receives a gift.
 */
export function prefetchGiftMediaUrls(urls: Array<string | undefined>): void {
  const unique = Array.from(
    new Set(
      urls.filter(
        (u): u is string =>
          Boolean(u) &&
          (u!.startsWith(FSMEDIA_PREFIX) || u!.startsWith(IDB_PREFIX)) &&
          !objectUrlCache.has(u!)
      )
    )
  );
  if (unique.length === 0) return;

  let cursor = 0;
  const concurrency = 2;
  const worker = async () => {
    while (cursor < unique.length) {
      const nextUrl = unique[cursor];
      cursor += 1;
      await resolveGiftMediaUrl(nextUrl).catch(() => '');
    }
  };
  for (let i = 0; i < Math.min(concurrency, unique.length); i += 1) {
    void worker();
  }
}

/**
 * Uploads gift animation or thumbnail to the Express server (secondary option when needed).
 */
export async function uploadGiftMediaToServer(
  file: File,
  onProgress?: (pct: number) => void
): Promise<{ uploaded: boolean; publicUrl?: string; error?: string }> {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) {
      return { uploaded: false, error: 'Not authenticated' };
    }
    const name = (file.name || '').toLowerCase();
    let contentType = (file.type || '').split(';')[0].trim().toLowerCase();
    if (name.endsWith('.svga')) contentType = 'application/x-svga';
    else if (!contentType) {
      if (name.endsWith('.webm')) contentType = 'video/webm';
      else if (name.endsWith('.mp4')) contentType = 'video/mp4';
      else if (name.endsWith('.mov')) contentType = 'video/quicktime';
      else if (name.endsWith('.webp')) contentType = 'image/webp';
      else if (name.endsWith('.gif')) contentType = 'image/gif';
      else if (name.endsWith('.png')) contentType = 'image/png';
    }
    if (!contentType) {
      return { uploaded: false, error: 'Unsupported gift media type' };
    }

    return await new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', apiUrl('/api/gifts/media'), true);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('Content-Type', contentType);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const parsed = JSON.parse(xhr.responseText || '{}') as {
              uploaded?: boolean;
              publicUrl?: string;
            };
            if (parsed.uploaded && parsed.publicUrl) {
              onProgress?.(100);
              resolve({ uploaded: true, publicUrl: resolveServerMediaUrl(parsed.publicUrl) });
              return;
            }
          } catch {
            // Fall through
          }
        }
        resolve({ uploaded: false, error: 'Server upload unavailable' });
      };
      xhr.onerror = () => resolve({ uploaded: false, error: 'Network error' });
      xhr.send(file);
    });
  } catch (error) {
    return {
      uploaded: false,
      error: error instanceof Error ? error.message : 'Upload failed',
    };
  }
}

/**
 * Softens TOP and BOTTOM edges smoothly into transparency so full-width gift
 * animations merge organically out of the room stage with zero horizontal cut lines.
 */
export function buildVerticalFeatherMask(edgeBlurPx = 36): CSSProperties {
  const clamped = Math.max(0, Math.min(80, Number(edgeBlurPx) || 0));
  if (clamped <= 0) return {};
  const topFade = Math.min(38, Math.max(10, Math.round(clamped * 0.72)));
  const bottomFade = Math.min(34, Math.max(8, Math.round(clamped * 0.58)));
  const topMid = Math.round(topFade * 0.45);
  const bottomMid = Math.round(bottomFade * 0.45);
  const mask = `linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0.42) ${topMid}%, rgba(0,0,0,1) ${topFade}%, rgba(0,0,0,1) ${100 - bottomFade}%, rgba(0,0,0,0.42) ${100 - bottomMid}%, rgba(0,0,0,0) 100%)`;
  return {
    maskImage: mask,
    WebkitMaskImage: mask,
  };
}

/**
 * Softens LEFT and RIGHT edges smoothly into transparency while keeping full-width
 * edge-to-edge coverage across the room stage.
 */
export function buildHorizontalFeatherMask(edgeBlurPx = 36): CSSProperties {
  const clamped = Math.max(0, Math.min(80, Number(edgeBlurPx) || 0));
  if (clamped <= 0) return {};
  const sideFade = Math.min(28, Math.max(6, Math.round(clamped * 0.45)));
  const sideMid = Math.round(sideFade * 0.45);
  const mask = `linear-gradient(to right, rgba(0,0,0,0) 0%, rgba(0,0,0,0.42) ${sideMid}%, rgba(0,0,0,1) ${sideFade}%, rgba(0,0,0,1) ${100 - sideFade}%, rgba(0,0,0,0.42) ${100 - sideMid}%, rgba(0,0,0,0) 100%)`;
  return {
    maskImage: mask,
    WebkitMaskImage: mask,
  };
}

/**
 * Creates an ambient blurred edge halo layer that sits behind the crisp feathered
 * gift core so all 4 edges (top, bottom, left, right) visually blur into the room.
 */
export function buildBlurredEdgeAuraStyle(
  edgeBlurPx = 36,
  opacity = 0.88,
  blendMode: 'normal' | 'screen' = 'normal'
): CSSProperties {
  const clamped = Math.max(0, Math.min(80, Number(edgeBlurPx) || 0));
  const clampedOpacity = Math.max(0.15, Math.min(1, Number(opacity) || 0.88));
  const blurRadius = Math.max(6, Math.min(30, Math.round(clamped * 0.42)));
  return {
    opacity: Number((clampedOpacity * 0.58).toFixed(2)),
    filter: `blur(${blurRadius}px) saturate(1.15)`,
    transform: 'scale(1.06)',
    mixBlendMode: blendMode === 'screen' ? 'screen' : 'normal',
  };
}

/**
 * Creates a smooth radial + edge feather alpha mask for fallback icon bursts.
 */
export function buildFeatheredEdgeStyle(
  edgeBlurPx = 36,
  opacity = 0.88,
  blendMode: 'normal' | 'screen' = 'normal'
): CSSProperties {
  const clampedBlur = Math.max(0, Math.min(80, Number(edgeBlurPx) || 0));
  const clampedOpacity = Math.max(0.15, Math.min(1, Number(opacity) || 0.88));
  const style: CSSProperties = {
    opacity: clampedOpacity,
    mixBlendMode: blendMode === 'screen' ? 'screen' : 'normal',
  };

  if (clampedBlur > 0) {
    const innerStop = Math.max(32, Math.round(82 - clampedBlur * 0.65));
    const midStop = Math.max(innerStop + 8, Math.round(94 - clampedBlur * 0.25));
    const mask = `radial-gradient(ellipse 92% 90% at 50% 52%, rgba(0,0,0,1) ${innerStop}%, rgba(0,0,0,0.62) ${midStop}%, rgba(0,0,0,0) 100%)`;
    style.maskImage = mask;
    style.WebkitMaskImage = mask;
  }

  return style;
}
