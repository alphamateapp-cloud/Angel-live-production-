import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

let nativeInitialized = false;

/**
 * Initializes Android/iOS native shell ergonomics when running inside Capacitor.
 * Completely safe no-op on Web browsers.
 */
export function initCapacitorNative(): void {
  if (nativeInitialized) return;
  nativeInitialized = true;

  if (!Capacitor.isNativePlatform()) return;

  // Match Angel Live dark royal theme on Android status bar
  void StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
  void StatusBar.setBackgroundColor({ color: '#0B0814' }).catch(() => undefined);
  void StatusBar.setOverlaysWebView({ overlay: false }).catch(() => undefined);

  // Hide native splash cleanly once React mounts
  void SplashScreen.hide().catch(() => undefined);

  // Android hardware back button handling: navigate history back first, otherwise minimize cleanly
  void CapApp.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack && window.history.length > 1) {
      window.history.back();
    } else {
      void CapApp.minimizeApp().catch(() => {
        void CapApp.exitApp();
      });
    }
  }).catch(() => undefined);
}
