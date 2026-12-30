import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

interface PullToRefreshProps {
  onRefresh: () => Promise<void>;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}

const TRIGGER_THRESHOLD = 56;
const MAX_PULL_DISTANCE = 92;

function isScrollableAtTop(target: EventTarget | null): boolean {
  if (typeof window === 'undefined') return false;
  if (window.scrollY > 2 || document.documentElement.scrollTop > 2 || document.body.scrollTop > 2) {
    return false;
  }

  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.dataset?.noPullRefresh === 'true') {
      return false;
    }
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return false;
    }
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
      el.scrollHeight > el.clientHeight + 2 &&
      el.scrollTop > 2
    ) {
      return false;
    }
    el = el.parentElement;
  }

  return true;
}

export const PullToRefresh: React.FC<PullToRefreshProps> = ({
  onRefresh,
  disabled = false,
  children,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);

  const trackingRef = useRef(false);
  const engagedRef = useRef(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const currentPullRef = useRef(0);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;

    const resetGesture = () => {
      trackingRef.current = false;
      engagedRef.current = false;
      currentPullRef.current = 0;
      if (!refreshingRef.current) {
        setPullDistance(0);
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (disabledRef.current || refreshingRef.current) return;
      if (e.touches.length !== 1) return;
      if (!isScrollableAtTop(e.target)) return;

      const touch = e.touches[0];
      trackingRef.current = true;
      engagedRef.current = false;
      startXRef.current = touch.clientX;
      startYRef.current = touch.clientY;
      currentPullRef.current = 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!trackingRef.current || disabledRef.current || refreshingRef.current) return;
      if (e.touches.length !== 1) {
        resetGesture();
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - startXRef.current;
      const dy = touch.clientY - startYRef.current;

      if (!engagedRef.current) {
        // Ignore upward scroll or horizontal swipes
        if (dy < 8) {
          if (dy < -6 || Math.abs(dx) > 12) {
            trackingRef.current = false;
          }
          return;
        }
        if (Math.abs(dx) > Math.abs(dy) * 0.85) {
          trackingRef.current = false;
          return;
        }
        if (!isScrollableAtTop(e.target)) {
          trackingRef.current = false;
          return;
        }
        engagedRef.current = true;
      }

      if (dy <= 0) {
        currentPullRef.current = 0;
        setPullDistance(0);
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      const damped = Math.min(MAX_PULL_DISTANCE, Math.round(dy * 0.46));
      currentPullRef.current = damped;
      setPullDistance(damped);
    };

    const handleTouchEnd = () => {
      if (!trackingRef.current) return;
      const releasedPull = currentPullRef.current;
      trackingRef.current = false;
      engagedRef.current = false;
      currentPullRef.current = 0;

      if (releasedPull >= TRIGGER_THRESHOLD && !refreshingRef.current && !disabledRef.current) {
        refreshingRef.current = true;
        setRefreshing(true);
        setPullDistance(54);

        const startedAt = Date.now();
        const safetyTimeout = new Promise<void>((resolve) => {
          window.setTimeout(resolve, 8000);
        });

        void Promise.race([
          Promise.resolve()
            .then(() => onRefreshRef.current())
            .catch(() => undefined),
          safetyTimeout,
        ]).finally(() => {
          const elapsed = Date.now() - startedAt;
          const remaining = Math.max(0, 420 - elapsed);
          window.setTimeout(() => {
            refreshingRef.current = false;
            setRefreshing(false);
            setPullDistance(0);
          }, remaining);
        });
      } else {
        setPullDistance(0);
      }
    };

    node.addEventListener('touchstart', handleTouchStart, { passive: true });
    node.addEventListener('touchmove', handleTouchMove, { passive: false });
    node.addEventListener('touchend', handleTouchEnd, { passive: true });
    node.addEventListener('touchcancel', resetGesture, { passive: true });

    return () => {
      node.removeEventListener('touchstart', handleTouchStart);
      node.removeEventListener('touchmove', handleTouchMove);
      node.removeEventListener('touchend', handleTouchEnd);
      node.removeEventListener('touchcancel', resetGesture);
    };
  }, []);

  const progress = Math.min(1, pullDistance / TRIGGER_THRESHOLD);
  const showIndicator = refreshing || pullDistance > 6;
  const readyToRelease = !refreshing && pullDistance >= TRIGGER_THRESHOLD;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Floating Angel Live Pull-to-Refresh Indicator */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed left-1/2 z-[55] -translate-x-1/2 transition-opacity duration-150"
        style={{
          top: 'max(0.75rem, env(safe-area-inset-top))',
          opacity: showIndicator ? Math.max(0.25, progress) : 0,
          transform: `translate(-50%, ${showIndicator ? Math.min(52, pullDistance * 0.72) : -18}px)`,
          transition:
            pullDistance === 0 || refreshing
              ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease'
              : 'none',
        }}
      >
        <div
          className={`flex items-center gap-2 px-3.5 py-2 rounded-full border shadow-[0_10px_28px_rgba(0,0,0,0.45)] backdrop-blur-md ${
            readyToRelease || refreshing
              ? 'bg-[#1D1433]/95 border-[#F5C451]/60 text-[#F5C451]'
              : 'bg-[#140E26]/92 border-white/15 text-[#E8E1FA]'
          }`}
        >
          <RefreshCw
            className={`w-4 h-4 shrink-0 ${refreshing ? 'animate-spin text-[#F5C451]' : ''}`}
            style={
              refreshing
                ? undefined
                : {
                    transform: `rotate(${Math.round(progress * 270)}deg)`,
                  }
            }
          />
          <span className="text-[11px] font-bold tracking-wide whitespace-nowrap">
            {refreshing
              ? 'Refreshing...'
              : readyToRelease
              ? 'Release to refresh'
              : 'Pull to refresh'}
          </span>
        </div>
      </div>

      {/* Subtle rubber-band content shift while pulling */}
      <div
        className="flex-1 flex flex-col min-w-0"
        style={{
          transform:
            pullDistance > 0 && !refreshing
              ? `translate3d(0, ${Math.round(pullDistance * 0.35)}px, 0)`
              : refreshing
              ? 'translate3d(0, 12px, 0)'
              : undefined,
          transition:
            pullDistance === 0 || refreshing
              ? 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)'
              : 'none',
        }}
      >
        {children}
      </div>
    </div>
  );
};
