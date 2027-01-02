import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Smartphone,
  X,
} from 'lucide-react';
import { apiUrl, parseJsonApiResponse } from '../config/api';
import {
  APP_VERSION,
  APP_VERSION_CODE,
  compareSemver,
  formatVersionLabel,
  sanitizePlayStoreUrl,
} from '../config/appVersion';
import { useAngelLive } from '../context/AngelLiveContext';
import { ANGEL_LOGO_URL } from '../data/angelCatalog';
import { isAndroidNative, registerNativeBackHandler } from '../utils/capacitorNative';
import {
  applyWebAppUpdate,
  checkForServiceWorkerUpdate,
  isSwUpdateReady,
  subscribeSwUpdateReady,
} from '../utils/pwaUpdateBridge';

type ServerVersionResponse = {
  webVersion?: string;
  androidVersion?: string;
  androidVersionCode?: number;
  playStoreUrl?: string;
  buildTimestamp?: string;
};

const WEB_ACK_VERSION_KEY = 'angel_live_web_updated_version_v1';
const WEB_ACK_SW_TIME_KEY = 'angel_live_web_sw_updated_at_v1';

function readStoredValue(key: string): string {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) || '' : '';
  } catch {
    return '';
  }
}

function writeStoredValue(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore restricted storage contexts
  }
}

function isWithinPostRefreshCooldown(): boolean {
  const raw = readStoredValue(WEB_ACK_SW_TIME_KEY);
  const ts = Number.parseInt(raw, 10);
  if (!Number.isFinite(ts) || ts <= 0) return false;
  return Date.now() - ts < 30_000;
}

export const AppUpdateGate: React.FC = () => {
  const { appSettings, isSuperAdmin } = useAngelLive();
  const isNativeAndroid = useMemo(() => isAndroidNative(), []);

  // Installed Android native app info (read from Android PackageManager via @capacitor/app)
  const [installedAndroidVersion, setInstalledAndroidVersion] = useState<string>(APP_VERSION);
  const [installedAndroidCode, setInstalledAndroidCode] = useState<number>(APP_VERSION_CODE);
  const [androidInfoChecked, setAndroidInfoChecked] = useState<boolean>(!isNativeAndroid);

  // Web update signals + last version the user already refreshed into
  const [serverWebVersion, setServerWebVersion] = useState<string>('');
  const [acknowledgedWebVersion, setAcknowledgedWebVersion] = useState<string>(() =>
    readStoredValue(WEB_ACK_VERSION_KEY)
  );
  const [swUpdateReady, setSwUpdateReady] = useState<boolean>(() =>
    isWithinPostRefreshCooldown() ? false : isSwUpdateReady()
  );

  // UI states
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRechecking, setIsRechecking] = useState(false);
  const [webMinimized, setWebMinimized] = useState(false);
  const [adminBypassed, setAdminBypassed] = useState(false);

  // Clean up temporary ?_v=... cache-busting query param from URL bar after refresh
  useEffect(() => {
    if (typeof window === 'undefined' || isNativeAndroid) return;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('_v')) {
        url.searchParams.delete('_v');
        const cleaned = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState(window.history.state, '', cleaned || '/');
      }
    } catch {
      // Non-fatal
    }
  }, [isNativeAndroid]);

  const readInstalledAndroidInfo = useCallback(async () => {
    if (!isNativeAndroid) return;
    try {
      const info = await CapApp.getInfo();
      if (info.version && info.version.trim()) {
        setInstalledAndroidVersion(info.version.trim());
      }
      const parsedBuild = Number.parseInt(String(info.build || ''), 10);
      if (Number.isFinite(parsedBuild) && parsedBuild > 0) {
        setInstalledAndroidCode(parsedBuild);
      }
    } catch {
      // Fall back to bundled APP_VERSION / APP_VERSION_CODE
    } finally {
      setAndroidInfoChecked(true);
    }
  }, [isNativeAndroid]);

  const pollServerVersion = useCallback(async () => {
    if (isNativeAndroid) return;
    try {
      const res = await fetch(apiUrl('/api/version'), {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache',
        },
      });
      if (!res.ok) return;
      const { data, isHtmlResponse } = await parseJsonApiResponse<ServerVersionResponse>(res);
      if (isHtmlResponse) return;
      if (typeof data.webVersion === 'string' && data.webVersion.trim()) {
        setServerWebVersion(data.webVersion.trim());
      }
    } catch {
      // Offline or transient network error — ignore safely
    }
  }, [isNativeAndroid]);

  // Android native: read installed version on mount & whenever returning from Play Store
  useEffect(() => {
    if (!isNativeAndroid) return;
    void readInstalledAndroidInfo();

    let removeListener: (() => void) | null = null;
    void CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void readInstalledAndroidInfo();
      }
    })
      .then((handle) => {
        removeListener = () => {
          void handle.remove();
        };
      })
      .catch(() => undefined);

    return () => {
      removeListener?.();
    };
  }, [isNativeAndroid, readInstalledAndroidInfo]);

  // Web / PWA: subscribe to SW updates + poll /api/version on mount, focus, visibility, and 60s interval
  useEffect(() => {
    if (isNativeAndroid) return;

    const unsubSw = subscribeSwUpdateReady((ready) => {
      if (ready && !isWithinPostRefreshCooldown()) {
        setSwUpdateReady(true);
      }
    });

    void pollServerVersion();

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pollServerVersion();
        void checkForServiceWorkerUpdate();
      }
    }, 60 * 1000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void pollServerVersion();
        void checkForServiceWorkerUpdate();
      }
    };

    const handleFocus = () => {
      void pollServerVersion();
      void checkForServiceWorkerUpdate();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);

    return () => {
      unsubSw();
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
    };
  }, [isNativeAndroid, pollServerVersion]);

  // --- Evaluate Android Play Store Force Update ---
  const targetAndroidVersion = (appSettings.latestAndroidVersion || '').trim();
  const targetAndroidCode =
    typeof appSettings.latestAndroidVersionCode === 'number' &&
    Number.isFinite(appSettings.latestAndroidVersionCode)
      ? Math.floor(appSettings.latestAndroidVersionCode)
      : 0;

  const androidCodeOutdated =
    isNativeAndroid &&
    androidInfoChecked &&
    targetAndroidCode > 0 &&
    installedAndroidCode > 0 &&
    installedAndroidCode < targetAndroidCode;

  const androidSemverOutdated =
    isNativeAndroid &&
    androidInfoChecked &&
    Boolean(targetAndroidVersion) &&
    compareSemver(targetAndroidVersion, installedAndroidVersion) > 0;

  const androidUpdateRequired =
    isNativeAndroid &&
    !adminBypassed &&
    (androidCodeOutdated || androidSemverOutdated);

  const isAndroidBlocking =
    androidUpdateRequired && appSettings.forceAndroidUpdate !== false;

  // Block Android hardware/gesture Back button while Play Store force-update window is active
  useEffect(() => {
    if (!isAndroidBlocking) return;
    return registerNativeBackHandler(() => true, 999);
  }, [isAndroidBlocking]);

  // --- Evaluate Web / PWA Update ---
  // Once a user refreshes for a version, remember it so the same version never nags again;
  // it will only appear again when a strictly newer version (> effectiveInstalledWebVersion) arrives.
  const effectiveInstalledWebVersion = useMemo(() => {
    if (
      acknowledgedWebVersion &&
      compareSemver(acknowledgedWebVersion, APP_VERSION) > 0
    ) {
      return acknowledgedWebVersion;
    }
    return APP_VERSION;
  }, [acknowledgedWebVersion]);

  const firestoreWebVersion = (appSettings.latestWebVersion || '').trim();
  const newestWebVersion = useMemo(() => {
    const candidates = [serverWebVersion, firestoreWebVersion].filter(
      (v) => Boolean(v) && compareSemver(v, effectiveInstalledWebVersion) > 0
    );
    if (candidates.length === 0) return '';
    return candidates.sort((a, b) => compareSemver(b, a))[0];
  }, [serverWebVersion, firestoreWebVersion, effectiveInstalledWebVersion]);

  const webUpdateAvailable =
    !isNativeAndroid &&
    !adminBypassed &&
    (Boolean(newestWebVersion) || swUpdateReady);

  const isWebBlocking = webUpdateAvailable && Boolean(appSettings.forceWebUpdate);

  const playStoreUrl = sanitizePlayStoreUrl(appSettings.playStoreUrl);
  const releaseNotes = (appSettings.updateReleaseNotes || '').trim();

  const handleRefreshWeb = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    const targetVersion =
      newestWebVersion || serverWebVersion || firestoreWebVersion || APP_VERSION;
    writeStoredValue(WEB_ACK_VERSION_KEY, targetVersion);
    writeStoredValue(WEB_ACK_SW_TIME_KEY, String(Date.now()));
    setAcknowledgedWebVersion(targetVersion);
    setSwUpdateReady(false);
    await applyWebAppUpdate();
  };

  const handleRecheckAndroid = async () => {
    if (isRechecking) return;
    setIsRechecking(true);
    try {
      await readInstalledAndroidInfo();
    } finally {
      window.setTimeout(() => setIsRechecking(false), 500);
    }
  };

  // =========================================================================
  // 1. GOOGLE PLAY STORE ANDROID FORCE-UPDATE WINDOW
  // =========================================================================
  if (androidUpdateRequired) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="android-update-title"
        className="fixed inset-0 z-[220] bg-[#090612]/96 backdrop-blur-2xl flex items-center justify-center p-5"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="relative w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#1B1330] via-[#130D24] to-[#0E091B] border border-[#F5C451]/45 p-6 shadow-[0_28px_80px_rgba(0,0,0,0.85)] space-y-5 text-center overflow-hidden"
        >
          {/* Ambient Top Gold Glow */}
          <div className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-56 h-56 rounded-full bg-[#F5C451]/15 blur-3xl" />

          {/* Optional close button ONLY if Super Admin disabled forceAndroidUpdate */}
          {!isAndroidBlocking && (
            <button
              type="button"
              onClick={() => setAdminBypassed(true)}
              aria-label="Close update prompt"
              className="absolute top-4 right-4 min-h-[34px] min-w-[34px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#C8BEE3] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* Brand + Play Update Icon */}
          <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
            <img
              src={ANGEL_LOGO_URL}
              alt="Angel Live"
              referrerPolicy="no-referrer"
              className="w-16 h-16 object-contain drop-shadow-[0_6px_22px_rgba(245,196,81,0.45)]"
            />
            <span className="absolute -bottom-1 -right-1 w-8 h-8 rounded-2xl bg-gradient-to-br from-[#D99B26] to-[#F5C451] text-[#140D04] flex items-center justify-center shadow-lg border-2 border-[#130D24]">
              <Download className="w-4 h-4" />
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F5C451]/15 border border-[#F5C451]/35 text-[11px] font-bold uppercase tracking-wider text-[#F5C451]">
              <Smartphone className="w-3.5 h-3.5" />
              Google Play Store Update
            </div>
            <h2
              id="android-update-title"
              className="font-display text-xl font-extrabold text-white pt-1"
            >
              Update Required First
            </h2>
            <p className="text-xs text-[#C8BEE3] leading-relaxed">
              A new version of <strong className="text-white">Angel Live</strong> is now live on
              Google Play Store. Please update the app first to continue using Angel Live.
            </p>
          </div>

          {/* Version Comparison Strip */}
          <div className="flex items-center justify-center gap-2.5 p-3 rounded-2xl bg-[#0B0814]/90 border border-white/10">
            <div className="text-center">
              <p className="text-[10px] uppercase tracking-wider text-[#9B8FC0]">Installed</p>
              <p className="text-xs font-mono-num font-bold text-white/80">
                {formatVersionLabel(installedAndroidVersion)}
              </p>
              <p className="text-[10px] font-mono-num text-[#7E72A3]">
                Build #{installedAndroidCode}
              </p>
            </div>
            <ArrowRight className="w-4 h-4 text-[#F5C451] shrink-0" />
            <div className="text-center">
              <p className="text-[10px] uppercase tracking-wider text-[#F5C451]">Latest Live</p>
              <p className="text-xs font-mono-num font-extrabold text-[#F5C451]">
                {formatVersionLabel(targetAndroidVersion || installedAndroidVersion)}
              </p>
              <p className="text-[10px] font-mono-num text-emerald-300">
                Build #{targetAndroidCode || installedAndroidCode}
              </p>
            </div>
          </div>

          {/* Release Notes */}
          {releaseNotes && (
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 text-left space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> What&apos;s New
              </p>
              <p className="text-xs text-[#DDD6F3] leading-relaxed whitespace-pre-line">
                {releaseNotes}
              </p>
            </div>
          )}

          {/* Primary Play Store CTA */}
          <div className="space-y-2.5 pt-1">
            <a
              href={playStoreUrl}
              rel="noopener noreferrer"
              className="w-full min-h-[48px] px-4 rounded-2xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(245,196,81,0.35)] hover:brightness-110 active:scale-[0.99] transition-all"
            >
              <Download className="w-4 h-4" />
              Update on Google Play
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>

            <button
              type="button"
              onClick={() => void handleRecheckAndroid()}
              disabled={isRechecking}
              className="w-full min-h-[42px] px-4 rounded-xl bg-white/8 hover:bg-white/12 border border-white/10 text-xs font-bold text-[#DDD6F3] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRechecking ? 'animate-spin' : ''}`} />
              {isRechecking ? 'Checking Installed Version...' : "I've Updated — Check Again"}
            </button>

            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setAdminBypassed(true)}
                className="w-full py-1.5 text-[11px] font-semibold text-[#9B8FC0] hover:text-[#F5C451] flex items-center justify-center gap-1 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Super Admin: Bypass for this session
              </button>
            )}
          </div>
        </motion.div>
      </div>
    );
  }

  // =========================================================================
  // 2. WEB / PWA UPDATE WINDOW + COMPACT FLOATING REFRESH BAR
  // =========================================================================
  if (!webUpdateAvailable) return null;

  const displayNewVersion = newestWebVersion
    ? formatVersionLabel(newestWebVersion)
    : 'New Version';

  return (
    <AnimatePresence>
      {webMinimized && !isWebBlocking ? (
        <motion.div
          key="web-update-pill"
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[205] max-w-[94vw] rounded-2xl bg-[#1A1230]/96 border border-[#F5C451]/55 shadow-[0_14px_38px_rgba(0,0,0,0.75)] backdrop-blur-xl px-3.5 py-2 flex items-center gap-2.5"
        >
          <Sparkles className="w-4 h-4 text-[#F5C451] shrink-0" />
          <span className="text-xs font-bold text-white truncate">
            Angel Live {displayNewVersion} is live
          </span>
          <button
            type="button"
            onClick={() => void handleRefreshWeb()}
            disabled={isRefreshing}
            className="min-h-[32px] px-3 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[11px] font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer hover:brightness-110 disabled:opacity-60"
          >
            <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
            {isRefreshing ? 'Updating...' : 'Refresh'}
          </button>
        </motion.div>
      ) : (
        <motion.div
          key="web-update-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="web-update-title"
          className="fixed inset-0 z-[210] bg-black/78 backdrop-blur-md flex items-center justify-center p-5"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 14 }}
            className="relative w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#1B1330] via-[#130D24] to-[#0E091B] border border-[#F5C451]/45 p-6 shadow-[0_24px_72px_rgba(0,0,0,0.82)] space-y-5 text-center overflow-hidden"
          >
            <div className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-52 h-52 rounded-full bg-[#F5C451]/14 blur-3xl" />

            {!isWebBlocking && (
              <button
                type="button"
                onClick={() => setWebMinimized(true)}
                aria-label="Minimize update window"
                className="absolute top-4 right-4 min-h-[34px] min-w-[34px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#C8BEE3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            <div className="relative mx-auto w-16 h-16 rounded-2xl bg-[#F5C451]/15 border border-[#F5C451]/40 flex items-center justify-center text-[#F5C451] shadow-[0_0_28px_rgba(245,196,81,0.22)]">
              <Sparkles className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5C451]">
                New Update Available
              </p>
              <h2 id="web-update-title" className="font-display text-xl font-extrabold text-white">
                {displayNewVersion} Has Arrived
              </h2>
              <p className="text-xs text-[#C8BEE3] leading-relaxed">
                A new version of <strong className="text-white">Angel Live</strong> is ready.
                Refresh now to load the latest features and improvements.
              </p>
            </div>

            {/* Version Comparison */}
            <div className="flex items-center justify-center gap-3 p-3 rounded-2xl bg-[#0B0814]/90 border border-white/10">
              <div className="text-center">
                <p className="text-[10px] uppercase tracking-wider text-[#9B8FC0]">Current</p>
                <p className="text-xs font-mono-num font-bold text-white/80">
                  {formatVersionLabel(APP_VERSION)}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-[#F5C451]" />
              <div className="text-center">
                <p className="text-[10px] uppercase tracking-wider text-[#F5C451]">New Version</p>
                <p className="text-xs font-mono-num font-extrabold text-[#F5C451]">
                  {displayNewVersion}
                </p>
              </div>
            </div>

            {releaseNotes && (
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 text-left space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#F5C451]">
                  What&apos;s New
                </p>
                <p className="text-xs text-[#DDD6F3] leading-relaxed whitespace-pre-line">
                  {releaseNotes}
                </p>
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleRefreshWeb()}
                disabled={isRefreshing}
                className="w-full min-h-[48px] px-4 rounded-2xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(245,196,81,0.32)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                {isRefreshing ? 'Refreshing & Updating...' : 'Refresh & Update Now'}
              </button>

              {!isWebBlocking && (
                <button
                  type="button"
                  onClick={() => setWebMinimized(true)}
                  className="w-full min-h-[40px] rounded-xl bg-white/8 hover:bg-white/12 text-xs font-bold text-[#C8BEE3] cursor-pointer"
                >
                  Remind Me Later
                </button>
              )}

              {isWebBlocking && isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setAdminBypassed(true)}
                  className="w-full py-1.5 text-[11px] font-semibold text-[#9B8FC0] hover:text-[#F5C451] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Super Admin: Bypass for this session
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
