import { auth } from '../firebase';
import { apiUrl, isNativeMissingApiBase, parseJsonApiResponse } from '../config/api';

export type R2UploadFolder = 'reels' | 'covers' | 'audio' | 'gifts';

function resolveUploadMimeType(
  file: File,
  hintMediaType?: 'video' | 'image'
): string {
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.svga')) return 'application/x-svga';

  const raw = (file.type || '').split(';')[0].trim().toLowerCase();
  if (raw && raw !== 'application/octet-stream') {
    if (raw === 'image/jpg') return 'image/jpeg';
    if (raw === 'video/m4v') return 'video/x-m4v';
    return raw;
  }

  if (name.endsWith('.mp4')) return 'video/mp4';
  if (name.endsWith('.m4v')) return 'video/x-m4v';
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.mov')) return 'video/quicktime';
  if (name.endsWith('.ogv')) return 'video/ogg';
  if (name.endsWith('.3gp')) return 'video/3gpp';
  if (name.endsWith('.3g2')) return 'video/3gpp2';
  if (name.endsWith('.mkv')) return 'video/x-matroska';
  if (name.endsWith('.mpeg') || name.endsWith('.mpg')) return 'video/mpeg';
  if (name.endsWith('.ts')) return 'video/mp2t';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.heic')) return 'image/heic';
  if (name.endsWith('.heif')) return 'image/heif';
  if (name.endsWith('.mp3')) return 'audio/mpeg';
  if (name.endsWith('.m4a')) return 'audio/mp4';
  if (name.endsWith('.aac')) return 'audio/aac';
  if (name.endsWith('.wav')) return 'audio/wav';
  if (name.endsWith('.ogg')) return 'audio/ogg';

  // Android MediaStore/Gallery pickers sometimes omit both file.type and extension
  if (hintMediaType === 'video') return 'video/mp4';
  if (hintMediaType === 'image') return 'image/jpeg';
  return 'video/mp4';
}

export interface R2UploadResult {
  uploaded: boolean;
  configured: boolean;
  publicUrl?: string;
  key?: string;
  error?: string;
}

async function getAuthHeader(forceRefresh = false): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken(forceRefresh);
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
    // 5-minute timeout for larger mobile videos on cellular connections
    xhr.timeout = 300000;
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
        onProgress(pct);
      }
    };
    xhr.onload = () => resolve({ status: xhr.status, responseText: xhr.responseText });
    xhr.onerror = () => reject(new Error('Network connection interrupted during upload.'));
    xhr.ontimeout = () => reject(new Error('Upload timed out. Please check your internet connection and try again.'));
    xhr.onabort = () => reject(new Error('Upload was cancelled.'));
    xhr.send(file);
  });
}

/**
 * Uploads a video, image, or audio file to Cloudflare R2.
 * 1) Requests a short-lived presigned PUT URL from /api/r2/upload-url.
 * 2) Attempts direct device-to-R2 PUT for maximum speed and zero server bandwidth.
 * 3) If direct PUT is blocked by CORS or network proxy, automatically falls back
 *    to the authenticated /api/r2/upload server proxy.
 */
export async function uploadMediaToR2(
  file: File,
  folder: R2UploadFolder,
  onProgress?: (pct: number) => void,
  hintMediaType?: 'video' | 'image'
): Promise<R2UploadResult> {
  try {
    if (!file || file.size <= 0) {
      return {
        uploaded: false,
        configured: true,
        error: 'Selected file is empty or unreadable. Please choose another video or photo.',
      };
    }

    if (isNativeMissingApiBase()) {
      return {
        uploaded: false,
        configured: true,
        error:
          'Backend server URL (VITE_API_BASE_URL) is not configured in this Android app build. Add your Railway HTTPS URL to GitHub Secrets (VITE_API_BASE_URL) and rebuild.',
      };
    }

    let authHeaders = await getAuthHeader(false);
    const contentType = resolveUploadMimeType(file, hintMediaType);

    const requestUploadUrl = (headers: Record<string, string>) =>
      fetch(apiUrl('/api/r2/upload-url'), {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: file.name || `upload_${Date.now()}`,
          contentType,
          fileSize: file.size,
          folder,
        }),
      });

    let prepRes = await requestUploadUrl(authHeaders);

    // Retry once with a fresh Firebase ID token if Android resumed with an expired token
    if (prepRes.status === 401) {
      authHeaders = await getAuthHeader(true);
      prepRes = await requestUploadUrl(authHeaders);
    }

    const { data: prepData, isHtmlResponse } = await parseJsonApiResponse<{
      configured?: boolean;
      uploadUrl?: string;
      publicUrl?: string;
      key?: string;
      error?: string;
    }>(prepRes);

    if (isHtmlResponse) {
      return {
        uploaded: false,
        configured: true,
        error:
          'App could not reach the Railway upload API (received webpage HTML instead of JSON). Verify VITE_API_BASE_URL points to your live Railway HTTPS backend.',
      };
    }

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
        error: prepData.error || `Could not initialize upload (HTTP ${prepRes.status}).`,
      };
    }

    // Attempt direct device-to-R2 presigned PUT first
    let directFailureReason = '';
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
      directFailureReason = `Direct upload HTTP ${direct.status}`;
    } catch (directErr) {
      directFailureReason =
        directErr instanceof Error ? directErr.message : 'Direct upload failed';
    }

    // Reset progress slightly before server proxy fallback
    onProgress?.(5);

    // Fallback: Authenticated server-side upload proxy to R2
    const proxy = await uploadWithXhr(
      apiUrl('/api/r2/upload'),
      'POST',
      file,
      {
        ...authHeaders,
        'Content-Type': contentType,
        'X-Upload-Folder': folder,
        'X-Media-Type': hintMediaType || (contentType.startsWith('image/') ? 'image' : 'video'),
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

    let errMsg = `Failed to upload media (HTTP ${proxy.status}).`;
    try {
      const parsedErr = JSON.parse(proxy.responseText || '{}') as { error?: string };
      if (parsedErr.error) errMsg = parsedErr.error;
    } catch {
      if (proxy.status === 413) {
        errMsg = 'Video file is too large for upload. Please choose a shorter or compressed video (max 150MB).';
      } else if (directFailureReason) {
        errMsg = `${errMsg} (${directFailureReason})`;
      }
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
      error: error instanceof Error ? error.message : 'Unexpected upload error. Please try again.',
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
