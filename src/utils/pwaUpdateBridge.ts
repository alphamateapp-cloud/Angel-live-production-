import { registerSW } from 'virtual:pwa-register';
import { isNativeCapacitorApp } from '../config/api';

type UpdateListener = (ready: boolean) => void;

let swUpdateReady = false;
let swUpdateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let swRegistrationRef: ServiceWorkerRegistration | null = null;
let initialized = false;
const listeners = new Set<UpdateListener>();

function notifyListeners(ready: boolean) {
  swUpdateReady = ready;
  listeners.forEach((listener) => {
    try {
      listener(ready);
    } catch {
      // Non-fatal
    }
  });
}

export function registerPwaUpdateBridge(): void {
  if (initialized || typeof window === 'undefined' || isNativeCapacitorApp()) return;
  initialized = true;

  try {
    swUpdateFn = registerSW({
      immediate: true,
      onNeedRefresh() {
        notifyListeners(true);
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        swRegistrationRef = registration;
        if (registration.waiting) {
          notifyListeners(true);
        }
        // Periodically check for newly deployed web builds every 60s
        window.setInterval(() => {
          if (document.visibilityState === 'visible') {
            void registration.update().catch(() => undefined);
          }
        }, 60 * 1000);
      },
    });
  } catch {
    // Service Worker unsupported or disabled in current browser context
  }
}

export function isSwUpdateReady(): boolean {
  return swUpdateReady;
}

export function subscribeSwUpdateReady(listener: UpdateListener): () => void {
  listeners.add(listener);
  if (swUpdateReady) {
    listener(true);
  }
  return () => {
    listeners.delete(listener);
  };
}

export async function checkForServiceWorkerUpdate(): Promise<void> {
  if (typeof window === 'undefined' || isNativeCapacitorApp()) return;
  try {
    if (swRegistrationRef) {
      await swRegistrationRef.update();
      if (swRegistrationRef.waiting) {
        notifyListeners(true);
      }
      return;
    }
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        swRegistrationRef = reg;
        await reg.update();
        if (reg.waiting) {
          notifyListeners(true);
        }
      }
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Activates any waiting PWA service worker, clears stale caches, and reloads the web app
 * cleanly into the latest deployed version.
 */
export async function applyWebAppUpdate(): Promise<void> {
  if (typeof window === 'undefined') return;
  notifyListeners(false);

  try {
    if (swUpdateFn) {
      await Promise.race([
        swUpdateFn(true),
        new Promise<void>((resolve) => window.setTimeout(resolve, 1800)),
      ]);
    }
  } catch {
    // Fallback to manual cache clear + reload below
  }

  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // Ignore cache API restrictions
  }

  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        regs.map(async (reg) => {
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          } else {
            await reg.update().catch(() => undefined);
          }
        })
      );
    }
  } catch {
    // Ignore SW errors
  }

  // Force fresh navigation without stale HTML cache
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('_v', String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}
