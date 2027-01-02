import {
  enterAndroidPictureInPicture,
  isAndroidNative,
  setAndroidAutoPip,
} from './capacitorNative';

export interface SystemPipOptions {
  videoStream?: MediaStream | null;
  title: string;
  subtitle?: string;
  avatarUrl?: string;
  isParty?: boolean;
  onExitPip?: () => void;
}

export interface SystemPipResult {
  ok: boolean;
  mode: 'android' | 'video' | 'unsupported';
  reason?: string;
}

let pipVideoEl: HTMLVideoElement | null = null;
let pipCanvasTimer: number | null = null;
let pipCanvasStream: MediaStream | null = null;
let pipLeaveHandler: (() => void) | null = null;

function stopPipCanvas(): void {
  if (pipCanvasTimer !== null) {
    window.clearInterval(pipCanvasTimer);
    pipCanvasTimer = null;
  }
  if (pipCanvasStream) {
    pipCanvasStream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // Ignore
      }
    });
    pipCanvasStream = null;
  }
}

function getOrCreatePipVideo(): HTMLVideoElement {
  if (pipVideoEl && document.body.contains(pipVideoEl)) {
    return pipVideoEl;
  }
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.autoplay = true;
  v.setAttribute('aria-hidden', 'true');
  v.style.position = 'fixed';
  v.style.width = '2px';
  v.style.height = '2px';
  v.style.opacity = '0.001';
  v.style.pointerEvents = 'none';
  v.style.left = '-9999px';
  v.style.top = '-9999px';
  document.body.appendChild(v);
  pipVideoEl = v;
  return v;
}

function createPartyPipCanvasStream(options: {
  title: string;
  subtitle: string;
  avatarUrl?: string;
  isParty?: boolean;
}): MediaStream | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 240;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.captureStream !== 'function') return null;

  let avatarImg: HTMLImageElement | null = null;
  let avatarLoaded = false;
  if (options.avatarUrl) {
    const img = new Image();
    if (!options.avatarUrl.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      avatarImg = img;
      avatarLoaded = true;
    };
    img.onerror = () => {
      avatarLoaded = false;
    };
    img.src = options.avatarUrl;
  }

  let tick = 0;
  const drawFrame = () => {
    tick += 1;
    const w = canvas.width;
    const h = canvas.height;

    // Royal dark purple gradient background
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#160E2B');
    bg.addColorStop(0.55, '#241447');
    bg.addColorStop(1, '#0B0814');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle gold top accent
    const goldBar = ctx.createLinearGradient(0, 0, w, 0);
    goldBar.addColorStop(0, '#9B5CFF');
    goldBar.addColorStop(0.5, '#F5C451');
    goldBar.addColorStop(1, '#F43F5E');
    ctx.fillStyle = goldBar;
    ctx.fillRect(0, 0, w, 4);

    // Pulsing live ring around avatar
    const cx = 88;
    const cy = 122;
    const pulse = (Math.sin(tick * 0.35) + 1) * 0.5;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 48 + pulse * 8, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(245, 196, 81, ${(0.22 + pulse * 0.35).toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // Circular avatar
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 44, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (avatarLoaded && avatarImg) {
      ctx.drawImage(avatarImg, cx - 44, cy - 44, 88, 88);
    } else {
      ctx.fillStyle = '#2E1E59';
      ctx.fillRect(cx - 44, cy - 44, 88, 88);
      ctx.fillStyle = '#F5C451';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((options.title || 'A').slice(0, 2).toUpperCase(), cx, cy);
    }
    ctx.restore();

    // Avatar gold border
    ctx.beginPath();
    ctx.arc(cx, cy, 44, 0, Math.PI * 2);
    ctx.strokeStyle = '#F5C451';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // LIVE badge
    ctx.fillStyle = options.isParty ? '#7C3AED' : '#E11D48';
    ctx.beginPath();
    ctx.roundRect(152, 56, 88, 24, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(options.isParty ? 'PARTY LIVE' : 'ANGEL LIVE', 162, 68);

    // Room Title
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 19px sans-serif';
    const titleStr = (options.title || 'Angel Live').slice(0, 22);
    ctx.fillText(titleStr, 152, 108);

    // Subtitle
    ctx.fillStyle = '#C8BEE3';
    ctx.font = '500 13px sans-serif';
    const subStr = (options.subtitle || 'Live Audio & Stage Active').slice(0, 28);
    ctx.fillText(subStr, 152, 134);

    // Animated golden equalizer bars
    const barCount = 12;
    for (let i = 0; i < barCount; i++) {
      const level = Math.abs(Math.sin(tick * 0.45 + i * 0.7));
      const bh = 6 + Math.round(level * 22);
      ctx.fillStyle = i % 2 === 0 ? '#F5C451' : '#C084FC';
      ctx.fillRect(152 + i * 14, 186 - bh, 8, bh);
    }

    // Brand footer
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '600 10px sans-serif';
    ctx.fillText('Angel Live · Running in Background', 152, 212);
  };

  drawFrame();
  pipCanvasTimer = window.setInterval(drawFrame, 120);
  pipCanvasStream = canvas.captureStream(10);
  return pipCanvasStream;
}

export async function syncSystemAutoPip(enabled: boolean): Promise<void> {
  if (isAndroidNative()) {
    await setAndroidAutoPip(enabled);
  }
}

export async function exitSystemPip(): Promise<void> {
  stopPipCanvas();
  if (typeof document !== 'undefined' && document.pictureInPictureElement) {
    try {
      await document.exitPictureInPicture();
    } catch {
      // Ignore
    }
  }
}

export async function enterSystemPip(options: SystemPipOptions): Promise<SystemPipResult> {
  // 1) Native Android APK via Capacitor plugin (supports minimizing whole Angel Live into system PiP)
  if (isAndroidNative()) {
    const ok = await enterAndroidPictureInPicture(
      options.isParty ? 16 : 9,
      options.isParty ? 10 : 16
    );
    if (ok) {
      return { ok: true, mode: 'android' };
    }
  }

  // 2) Web Browser Picture-in-Picture (works for Video Live AND Party Audio via live Canvas stream)
  if (
    typeof document === 'undefined' ||
    !('pictureInPictureEnabled' in document) ||
    !document.pictureInPictureEnabled
  ) {
    return {
      ok: false,
      mode: 'unsupported',
      reason: 'Picture-in-Picture is not supported in this browser.',
    };
  }

  try {
    stopPipCanvas();
    const video = getOrCreatePipVideo();
    if (pipLeaveHandler) {
      video.removeEventListener('leavepictureinpicture', pipLeaveHandler);
      pipLeaveHandler = null;
    }

    const hasLiveVideoTrack =
      Boolean(options.videoStream) &&
      (options.videoStream?.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) ??
        false);

    const targetStream = hasLiveVideoTrack
      ? options.videoStream!
      : createPartyPipCanvasStream({
          title: options.title,
          subtitle: options.subtitle || (options.isParty ? 'Party Audio Live' : 'Live Broadcast'),
          avatarUrl: options.avatarUrl,
          isParty: options.isParty,
        });

    if (!targetStream) {
      return {
        ok: false,
        mode: 'unsupported',
        reason: 'Unable to initialize PiP video stream.',
      };
    }

    video.srcObject = targetStream;
    await video.play().catch(() => undefined);

    pipLeaveHandler = () => {
      stopPipCanvas();
      options.onExitPip?.();
    };
    video.addEventListener('leavepictureinpicture', pipLeaveHandler, { once: true });

    if (document.pictureInPictureElement !== video) {
      await video.requestPictureInPicture();
    }
    return { ok: true, mode: 'video' };
  } catch (error) {
    stopPipCanvas();
    return {
      ok: false,
      mode: 'unsupported',
      reason:
        error instanceof Error
          ? error.message
          : 'Browser blocked Picture-in-Picture — tap the PiP button directly.',
    };
  }
}
