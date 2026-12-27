import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'compact' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'sidebar' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Suppress button when already running as an installed standalone PWA
  if (isInstalled) return null;

  // In non-settings spots, only render if browser offers native prompt or device is iOS
  if (variant !== 'settings' && !isInstallable && !isIOS) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'sidebar' && (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full min-h-[42px] px-3.5 rounded-xl bg-gradient-to-r from-[#D99B26]/20 via-[#F5C451]/20 to-[#9B5CFF]/20 hover:from-[#D99B26]/30 hover:to-[#9B5CFF]/30 border border-[#F5C451]/45 text-xs font-bold text-[#F5C451] flex items-center justify-center gap-2 cursor-pointer transition-all"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{isIOS ? 'Install on iPhone' : 'Install Angel Live App'}</span>
        </button>
      )}

      {variant === 'compact' && (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="min-h-[38px] px-3 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-extrabold flex items-center gap-1.5 shadow-[0_4px_16px_rgba(245,196,81,0.35)] hover:brightness-110 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install App</span>
        </button>
      )}

      {variant === 'settings' && (
        <div className="rounded-2xl bg-gradient-to-r from-[#231542] to-[#17112B] border border-[#F5C451]/35 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="Angel Live App Icon"
              className="w-11 h-11 rounded-xl border border-[#F5C451]/40 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">Install Angel Live App</p>
              <p className="text-[11px] text-[#B8AED1] truncate">
                Add to Home Screen for full-screen live &amp; party experience
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleClick()}
            className="min-h-[38px] px-3.5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install</span>
          </button>
        </div>
      )}

      {/* Guided Install Modal for iOS Safari / Manual Browser Install */}
      {showGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#151024] border border-[#F5C451]/30 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="Angel Live"
                  className="w-10 h-10 rounded-xl border border-[#F5C451]/40"
                />
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Install Angel Live
                  </h3>
                  <p className="text-[11px] text-[#9B8FC0]">
                    {isIOS ? 'iPhone / iPad (Safari)' : 'Add to Home Screen'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/5 flex items-center justify-center text-[#B8AED1] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-[#D7CEF0] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#F5C451]/20 text-[#F5C451] font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Tap the <strong className="text-white inline-flex items-center gap-1"><Share className="w-3.5 h-3.5 text-[#F5C451]" /> Share</strong> button in Safari&apos;s bottom toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#F5C451]/20 text-[#F5C451] font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#F5C451]/20 text-[#F5C451] font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>
                    Tap <strong className="text-[#F5C451]">Add</strong> to launch Angel Live like a native app!
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-[#D7CEF0] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#F5C451]/20 text-[#F5C451] font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Open the <strong className="text-white">browser menu (⋮)</strong> in Chrome or Edge.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#F5C451]/20 text-[#F5C451] font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Tap <strong className="text-[#F5C451] inline-flex items-center gap-1"><Smartphone className="w-3.5 h-3.5" /> Install app</strong> or <strong className="text-white">Add to Home screen</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-extrabold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

/**
 * Sleek dismissible mobile/desktop banner shown only when browser supports
 * 1-tap PWA install (or iOS Safari) and the app is not yet installed.
 */
export const PWAInstallBanner: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('angel_pwa_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [showIOSModal, setShowIOSModal] = useState(false);

  if (isInstalled || dismissed || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem('angel_pwa_banner_dismissed', '1');
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <>
      <div className="fixed bottom-20 lg:bottom-5 left-3 right-3 lg:left-auto lg:right-5 lg:w-[340px] z-[45] rounded-2xl bg-[#161029]/95 backdrop-blur-md border border-[#F5C451]/45 p-3 shadow-[0_14px_40px_rgba(0,0,0,0.65)] flex items-center gap-3">
        <img
          src="/pwa-192x192.png"
          alt="Angel Live"
          className="w-11 h-11 rounded-xl border border-[#F5C451]/45 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-extrabold text-white truncate">Install Angel Live</p>
          <p className="text-[10px] text-[#B8AED1] truncate">
            Fast full-screen Live, Party &amp; Reels app
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            if (isInstallable) {
              await install();
            } else {
              setShowIOSModal(true);
            }
          }}
          className="min-h-[36px] px-3 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[11px] font-extrabold shrink-0 cursor-pointer"
        >
          Install
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install banner"
          className="min-h-[32px] min-w-[32px] rounded-lg bg-white/5 hover:bg-white/10 text-[#9B8FC0] flex items-center justify-center shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {showIOSModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowIOSModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#151024] border border-[#F5C451]/30 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center gap-2.5">
              <img
                src="/pwa-192x192.png"
                alt="Angel Live"
                className="w-10 h-10 rounded-xl border border-[#F5C451]/40"
              />
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Install on iPhone / iPad
                </h3>
                <p className="text-[11px] text-[#9B8FC0]">Safari Home Screen App</p>
              </div>
            </div>
            <p className="text-xs text-[#D7CEF0] leading-relaxed">
              1. Tap the <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.
              <br />
              2. Scroll down and tap <strong className="text-[#F5C451]">Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-extrabold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[75] px-3.5 py-2 rounded-xl bg-amber-600/95 border border-amber-300/40 text-white text-xs font-semibold flex items-center gap-2 shadow-xl backdrop-blur-md">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Reconnecting when back online</span>
    </div>
  );
};
