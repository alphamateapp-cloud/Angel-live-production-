import { auth } from '../firebase';
import { apiUrl } from '../config/api';

export type R2UploadFolder = 'reels' | 'covers' | 'audio' | 'gifts';

function resolveUploadMimeType(file: File): string {
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.svga')) return 'application/x-svga';
  const raw = (file.type || '').split(';')[0].trim().toLowerCase();
  if (raw) return raw;
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.mp4')) return 'video/mp4';
  if (name.endsWith('.mov')) return 'video/quicktime';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.gif')) return 'image/gif';
  return 'application/octet-stream';
}

export interface R2UploadResult {
  uploaded: boolean;
  configured: boolean;
  publicUrl?: string;
  key?: string;
  error?: string;
}

async function getAuthHeader(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Please sign in to upload media.');
  return { Authorization: `Bearer ${token}` };
}

function uploadWithXhr(
  url: string,
  method: 'PUT' | 'POST',
  file: File,
  headers: Record<string, string>,
  onProgress?: (pct: number) => void
): Promise<{ status: number; responseText: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
        onProgress(pct);
      }
    };
    xhr.onload = () => resolve({ status: xhr.status, responseText: xhr.responseText });
    xhr.onerror = () => reject(new Error('Network/CORS error during upload'));
    xhr.send(file);
  });
}

/**
 * Uploads a video, image, or audio file to Cloudflare R2.
 * 1) Requests a short-lived presigned PUT URL from /api/r2/upload-url.
 * 2) Attempts direct browser-to-R2 PUT for maximum speed and zero server bandwidth.
 * 3) If direct PUT is blocked by missing bucket CORS rules, automatically falls back
 *    to the authenticated /api/r2/upload server proxy.
 */
export async function uploadMediaToR2(
  file: File,
  folder: R2UploadFolder,
  onProgress?: (pct: number) => void
): Promise<R2UploadResult> {
  try {
    const authHeaders = await getAuthHeader();
    const contentType = resolveUploadMimeType(file);

    const prepRes = await fetch(apiUrl('/api/r2/upload-url'), {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fileName: file.name,
        contentType,
        fileSize: file.size,
        folder,
      }),
    });

    const prepData = (await prepRes.json().catch(() => ({}))) as {
      configured?: boolean;
      uploadUrl?: string;
      publicUrl?: string;
      key?: string;
      error?: string;
    };

    if (prepRes.status === 503 || prepData.configured === false) {
      return {
        uploaded: false,
        configured: false,
        error: prepData.error || 'Cloudflare R2 storage is not configured yet.',
      };
    }

    if (!prepRes.ok || !prepData.uploadUrl || !prepData.publicUrl) {
      return {
        uploaded: false,
        configured: true,
        error: prepData.error || 'Could not initialize R2 upload.',
      };
    }

    // Attempt direct browser-to-R2 presigned PUT first
    try {
      const direct = await uploadWithXhr(
        prepData.uploadUrl,
        'PUT',
        file,
        { 'Content-Type': contentType },
        onProgress
      );
      if (direct.status >= 200 && direct.status < 300) {
        onProgress?.(100);
        return {
          uploaded: true,
          configured: true,
          publicUrl: prepData.publicUrl,
          key: prepData.key,
        };
      }
    } catch {
      // Fall through to CORS-free server-side R2 upload proxy
    }

    // Fallback: Authenticated server-side upload proxy to R2
    const proxy = await uploadWithXhr(
      apiUrl('/api/r2/upload'),
      'POST',
      file,
      {
        ...authHeaders,
        'Content-Type': contentType,
        'X-Upload-Folder': folder,
      },
      onProgress
    );

    if (proxy.status >= 200 && proxy.status < 300) {
      const parsed = JSON.parse(proxy.responseText || '{}') as {
        publicUrl?: string;
        key?: string;
      };
      if (parsed.publicUrl) {
        onProgress?.(100);
        return {
          uploaded: true,
          configured: true,
          publicUrl: parsed.publicUrl,
          key: parsed.key,
        };
      }
    }

    let errMsg = 'Failed to upload file to Cloudflare R2.';
    try {
      const parsedErr = JSON.parse(proxy.responseText || '{}') as { error?: string };
      if (parsedErr.error) errMsg = parsedErr.error;
    } catch {
      // keep default
    }

    return {
      uploaded: false,
      configured: true,
      error: errMsg,
    };
  } catch (error) {
    return {
      uploaded: false,
      configured: true,
      error: error instanceof Error ? error.message : 'Unexpected R2 upload error.',
    };
  }
}

export async function fetchMediaPipelineStatus(): Promise<{
  r2Configured: boolean;
  sfuConfigured: boolean;
  turnConfigured: boolean;
}> {
  try {
    const authHeaders = await getAuthHeader();
    const res = await fetch(apiUrl('/api/media/status'), { headers: authHeaders });
    if (!res.ok) {
      return { r2Configured: false, sfuConfigured: false, turnConfigured: false };
    }
    return (await res.json()) as {
      r2Configured: boolean;
      sfuConfigured: boolean;
      turnConfigured: boolean;
    };
  } catch {
    return { r2Configured: false, sfuConfigured: false, turnConfigured: false };
  }
}
