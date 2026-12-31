import { useEffect } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';

interface AngelNativeDevicePluginInterface {
  setKeepAwake(options: { enabled: boolean }): Promise<{ active?: boolean }>;
  checkNotificationPermission(): Promise<{ granted?: boolean }>;
  requestNotificationPermission(): Promise<{ granted?: boolean; requested?: boolean }>;
  showSystemNotification(options: {
    title: string;
    body: string;
    channel?: 'default' | 'chat';
    id?: number;
  }): Promise<{ shown?: boolean; reason?: string }>;
}

const AngelNativeDevice = registerPlugin<AngelNativeDevicePluginInterface>('AngelNativeDevice');

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (event: string, cb: () => void) => void;
}

type NavigatorWakeLockContainer = {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
};

let activeWakeLockHolders = 0;
let webWakeLockSentinel: WakeLockSentinelLike | null = null;
let fallbackAudioCtx: AudioContext | null = null;

async function acquireWakeLockInternal(): Promise<void> {
  // 1. Native Android FLAG_KEEP_SCREEN_ON via Capacitor plugin (100% reliable on Android 8-16+)
  if (Capacitor.isNativePlatform()) {
    try {
      await AngelNativeDevice.setKeepAwake({ enabled: true });
    } catch {
      // Fall through to Web Wake Lock API as backup
    }
  }

  // 2. Standard Web Screen Wake Lock API (Chrome, Android WebView, Safari 16.4+, Edge)
  if (typeof navigator !== 'undefined') {
    const nav = navigator as unknown as NavigatorWakeLockContainer;
    if (nav.wakeLock && typeof nav.wakeLock.request === 'function') {
      try {
        if (!webWakeLockSentinel || webWakeLockSentinel.released) {
          webWakeLockSentinel = await nav.wakeLock.request('screen');
        }
      } catch {
        // Browser may require active visibility or user gesture; retried on visibility/touch
      }
    }
  }
}

async function releaseWakeLockInternal(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await AngelNativeDevice.setKeepAwake({ enabled: false });
    } catch {
      // Ignore release failure
    }
  }

  if (webWakeLockSentinel) {
    try {
      await webWakeLockSentinel.release();
    } catch {
      // Ignore already released sentinel
    }
    webWakeLockSentinel = null;
  }
}

/**
 * Keeps the mobile/desktop screen awake while `enabled` is true.
 * Used on BOTH Host and Viewer sides inside Live & Party rooms so the screen
 * never turns off during active broadcasts.
 */
export function useScreenWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;

    activeWakeLockHolders += 1;
    void acquireWakeLockInternal();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && activeWakeLockHolders > 0) {
        void acquireWakeLockInternal();
      }
    };

    const handleUserGesture = () => {
      if (activeWakeLockHolders > 0 && (!webWakeLockSentinel || webWakeLockSentinel.released)) {
        void acquireWakeLockInternal();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);
    window.addEventListener('pointerdown', handleUserGesture, { passive: true });
    window.addEventListener('touchstart', handleUserGesture, { passive: true });

    // Periodic gentle re-check every 25s in case the OS dropped the sentinel mid-broadcast
    const keepAliveTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && activeWakeLockHolders > 0) {
        if (!webWakeLockSentinel || webWakeLockSentinel.released) {
          void acquireWakeLockInternal();
        }
      }
    }, 25000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
      window.removeEventListener('pointerdown', handleUserGesture);
      window.removeEventListener('touchstart', handleUserGesture);
      window.clearInterval(keepAliveTimer);

      activeWakeLockHolders = Math.max(0, activeWakeLockHolders - 1);
      if (activeWakeLockHolders === 0) {
        void releaseWakeLockInternal();
      }
    };
  }, [enabled]);
}

export type DeviceNotifPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export async function getSystemNotificationPermission(): Promise<DeviceNotifPermission> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await AngelNativeDevice.checkNotificationPermission();
      return res?.granted ? 'granted' : 'default';
    } catch {
      return 'default';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission as DeviceNotifPermission;
}

export async function requestSystemNotificationPermission(): Promise<DeviceNotifPermission> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await AngelNativeDevice.requestNotificationPermission();
      if (res?.granted) return 'granted';
      // Re-check after a short delay on Android 13+ system dialog
      const check = await AngelNativeDevice.checkNotificationPermission();
      return check?.granted ? 'granted' : 'default';
    } catch {
      return 'default';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result as DeviceNotifPermission;
  } catch {
    return 'denied';
  }
}

export async function sendOutOfAppNotification(params: {
  title: string;
  body: string;
  channel?: 'default' | 'chat';
  tag?: string;
}): Promise<boolean> {
  const cleanTitle = (params.title || 'Angel Live').slice(0, 80);
  const cleanBody = (params.body || '').slice(0, 220);

  if (Capacitor.isNativePlatform()) {
    try {
      const res = await AngelNativeDevice.showSystemNotification({
        title: cleanTitle,
        body: cleanBody,
        channel: params.channel || 'default',
        id: Math.floor(Date.now() % 2147483000),
      });
      return Boolean(res?.shown);
    } catch {
      return false;
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  try {
    const n = new Notification(cleanTitle, {
      body: cleanBody,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: params.tag || `angel_${Date.now()}`,
      silent: false,
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore focus errors in iframe
      }
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

/**
 * Plays a gentle royal notification chime in-app without needing external audio files.
 */
export function playNotificationChime(kind: 'chat' | 'gift' | 'alert' = 'alert'): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!fallbackAudioCtx) {
      fallbackAudioCtx = new AudioCtx();
    }
    if (fallbackAudioCtx.state === 'suspended') {
      void fallbackAudioCtx.resume().catch(() => {});
    }
    const now = fallbackAudioCtx.currentTime;
    const osc = fallbackAudioCtx.createOscillator();
    const gain = fallbackAudioCtx.createGain();
    osc.type = kind === 'gift' ? 'triangle' : 'sine';
    const startFreq = kind === 'chat' ? 740 : kind === 'gift' ? 880 : 660;
    const endFreq = kind === 'chat' ? 988 : kind === 'gift' ? 1318 : 880;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.11);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(fallbackAudioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  } catch {
    // Non-critical audio feedback
  }
}
