import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

interface AngelNativeDevicePluginInterface {
  enterPictureInPicture(options?: {
    aspectRatioW?: number;
    aspectRatioH?: number;
  }): Promise<{ entered?: boolean }>;
  setAutoPipEnabled(options: { enabled: boolean }): Promise<{ enabled?: boolean }>;
}

const AngelNativeDevice = registerPlugin<AngelNativeDevicePluginInterface>('AngelNativeDevice');

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function enterAndroidPictureInPicture(
  aspectRatioW = 9,
  aspectRatioH = 16
): Promise<boolean> {
  if (!isAndroidNative()) return false;
  try {
    const res = await AngelNativeDevice.enterPictureInPicture({
      aspectRatioW,
      aspectRatioH,
    });
    return Boolean(res?.entered);
  } catch {
    return false;
  }
}

export async function setAndroidAutoPip(enabled: boolean): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await AngelNativeDevice.setAutoPipEnabled({ enabled });
  } catch {
    // Non-fatal
  }
}

let nativeInitialized = false;

type NativeBackHandler = () => boolean;

interface RegisteredBackEntry {
  id: number;
  priority: number;
  handler: NativeBackHandler;
}

let nextBackHandlerId = 1;
const backHandlers: RegisteredBackEntry[] = [];

/**
 * Registers a handler for Android system back gestures (side-edge swipe) and
 * hardware/software Back buttons. Higher priority runs first; within the same
 * priority, the most recently mounted handler runs first (LIFO).
 * Return `true` to consume the back gesture and stay inside the app.
 */
export function registerNativeBackHandler(
  handler: NativeBackHandler,
  priority = 20
): () => void {
  const id = nextBackHandlerId++;
  backHandlers.push({ id, priority, handler });
  return () => {
    const idx = backHandlers.findIndex((entry) => entry.id === id);
    if (idx !== -1) {
      backHandlers.splice(idx, 1);
    }
  };
}

function dispatchNativeBack(): boolean {
  const ordered = [...backHandlers].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.id - a.id;
  });

  for (const entry of ordered) {
    try {
      if (entry.handler()) {
        return true;
      }
    } catch {
      // Ignore individual handler failures so back navigation never deadlocks
    }
  }
  return false;
}

/**
 * Initializes Android/iOS native shell ergonomics when running inside Capacitor.
 * Completely safe no-op on Web browsers.
 */
export function initCapacitorNative(): void {
  if (nativeInitialized) return;
  nativeInitialized = true;

  if (!Capacitor.isNativePlatform()) return;

  // Match Angel Live dark royal theme on Android status bar (light icons on #0B0814).
  // Note: MainActivity.java applies exact WindowInsetsCompat padding on android.R.id.content
  // across Android 8-16+, so we intentionally do NOT call setOverlaysWebView({ overlay: false })
  // which conflicts with Android 15+ edge-to-edge handling.
  void StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
  void StatusBar.setBackgroundColor({ color: '#0B0814' }).catch(() => undefined);

  // Hide native splash cleanly once React mounts
  void SplashScreen.hide().catch(() => undefined);

  // Android system back gesture & back button handling:
  // 1) Let mounted React modals, sheets, sub-views, and tabs handle back navigation first.
  // 2) Only minimize the app when at the root screen and confirmed.
  void CapApp.addListener('backButton', ({ canGoBack }) => {
    if (dispatchNativeBack()) {
      return;
    }
    if (canGoBack && window.history.length > 1) {
      window.history.back();
      return;
    }
    void CapApp.minimizeApp().catch(() => {
      void CapApp.exitApp();
    });
  }).catch(() => undefined);
}

