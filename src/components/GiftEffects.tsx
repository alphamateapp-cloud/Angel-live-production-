import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  Castle,
  Check,
  Coins,
  Crown,
  Diamond,
  Feather,
  Flower2,
  Lock,
  Send,
  Sparkles,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import {
  buildBlurredEdgeAuraStyle,
  buildFeatheredEdgeStyle,
  buildHorizontalFeatherMask,
  buildVerticalFeatherMask,
  detectGiftAnimationFormat,
  getImmediateGiftMediaUrl,
  isVideoGiftFormat,
  resolveGiftMediaUrl,
} from '../utils/giftMedia';
import type { GiftDrawerTab, GiftSection, StoreGiftItem } from '../types/angel';

export const GiftSymbolIcon: React.FC<{ symbol: StoreGiftItem['symbol']; className?: string }> = ({
  symbol,
  className = 'w-6 h-6',
}) => {
  switch (symbol) {
    case 'crown':
      return <Crown className={className} />;
    case 'rose':
      return <Flower2 className={className} />;
    case 'castle':
      return <Castle className={className} />;
    case 'diamond':
      return <Diamond className={className} />;
    case 'wings':
      return <Sparkles className={className} />;
    case 'feather':
    default:
      return <Feather className={className} />;
  }
};

/**
 * Renders a gift's uploaded PNG thumbnail if present, otherwise falls back to the themed icon badge.
 */
export const GiftThumbnail: React.FC<{
  gift: Pick<StoreGiftItem, 'name' | 'symbol' | 'accentGradient' | 'thumbnailUrl'>;
  sizeClass?: string;
  iconClass?: string;
}> = ({ gift, sizeClass = 'w-12 h-12', iconClass = 'w-6 h-6' }) => {
  const [resolvedThumb, setResolvedThumb] = useState<string>(gift.thumbnailUrl || '');

  useEffect(() => {
    let cancelled = false;
    if (!gift.thumbnailUrl) {
      setResolvedThumb('');
      return;
    }
    void resolveGiftMediaUrl(gift.thumbnailUrl).then((u) => {
      if (!cancelled) setResolvedThumb(u);
    });
    return () => {
      cancelled = true;
    };
  }, [gift.thumbnailUrl]);

  if (resolvedThumb) {
    return (
      <div
        className={`${sizeClass} rounded-2xl bg-[#110B20]/80 border border-white/10 p-1 flex items-center justify-center overflow-hidden shadow-md`}
      >
        <img
          src={resolvedThumb}
          alt={gift.name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain drop-shadow-[0_4px_10px_rgba(245,196,81,0.35)]"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-2xl bg-gradient-to-tr ${gift.accentGradient} flex items-center justify-center text-white shadow-md`}
    >
      <GiftSymbolIcon symbol={gift.symbol} className={iconClass} />
    </div>
  );
};

/**
 * Native SVGA (.svga) player using svgaplayerweb on a responsive container.
 */
const SvgaStagePlayer: React.FC<{ url: string; className?: string }> = ({
  url,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let disposed = false;
    let playerInstance: { stopAnimation: (clear?: boolean) => void; clear: () => void } | null =
      null;
    setLoadFailed(false);

    if (!url || !containerRef.current) return;

    void (async () => {
      try {
        const mod = await import('svgaplayerweb');
        const SVGA = mod.default || mod;
        if (disposed || !containerRef.current) return;

        const player = new SVGA.Player(containerRef.current);
        const parser = new SVGA.Parser();
        player.loops = 0;
        player.clearsAfterStop = true;
        player.setContentMode('AspectFill');
        playerInstance = player;

        parser.load(
          url,
          (videoItem) => {
            if (disposed) return;
            player.setVideoItem(videoItem);
            player.startAnimation();
          },
          () => {
            if (!disposed) setLoadFailed(true);
          }
        );
      } catch {
        if (!disposed) setLoadFailed(true);
      }
    })();

    return () => {
      disposed = true;
      try {
        playerInstance?.stopAnimation(true);
        playerInstance?.clear();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [url]);

  if (loadFailed) {
    return (
      <div className="w-full h-full flex items-center justify-center text-center px-4">
        <div className="px-3 py-2 rounded-xl bg-black/60 border border-[#F5C451]/40 text-[11px] text-[#F5C451]">
          SVGA animation preview unavailable in browser CORS mode — upload via R2 or use WebM/WebP
        </div>
      </div>
    );
  }

  return <div ref={containerRef} className={`w-full h-full ${className}`} />;
};

export interface GiftStagePlayerProps {
  gift: StoreGiftItem;
  senderName: string;
  roomContext: 'party' | 'live' | 'reel';
  /**
   * Bottom offset (px) to sit cleanly above the bottom room controls/navigation bar.
   * Defaults to 68px inside live/party stages, or 0px in full-screen mode.
   */
  bottomOffsetPx?: number;
  /**
   * When true, renders positioned `absolute` inside its stage container (ideal for LiveRoomOverlay
   * behind/above seats and the Super Admin Room Preview Simulator).
   */
  contained?: boolean;
  /**
   * Key/counter to replay animation from the beginning on demand.
   */
  replayKey?: string | number;
  /**
   * Hide the sender banner pill if desired.
   */
  compactBanner?: boolean;
  /**
   * Hide the sender banner pill completely (used in Party Room where Gift Banner renders left of Host DP).
   */
  hideSenderPill?: boolean;
  /**
   * Optional combo multiplier badge (e.g. 2, 3, 5) shown next to sender banner.
   */
  comboCount?: number;
}

/**
 * Renders a gift animation inside a Live Room, Party Room, or Super Admin Room Preview.
 * - Enforces lower 60% height in Party rooms and lower 50% height in Live rooms (from bottom nav up),
 *   or 100% Full Screen when displayMode === 'full_screen'.
 * - Supports Behind Seats (z-[5]) vs Above Seats (z-30).
 * - Applies configurable semi-transparency (opacity) and feathered/blurred edges so there are no sharp box lines.
 * - Supports WebM, MP4, MOV, WebP, SVGA, GIF, PNG, and falls back to animated PNG/icon burst only when no animation exists.
 */
export const GiftStageAnimationPlayer: React.FC<GiftStagePlayerProps> = ({
  gift,
  senderName,
  roomContext,
  bottomOffsetPx = 68,
  contained = true,
  replayKey = 0,
  compactBanner = false,
  hideSenderPill = false,
  comboCount = 1,
}) => {
  const [resolvedAnimUrl, setResolvedAnimUrl] = useState<string>(() =>
    getImmediateGiftMediaUrl(gift.animationUrl)
  );
  const [animResolving, setAnimResolving] = useState<boolean>(() =>
    Boolean(gift.animationUrl && !getImmediateGiftMediaUrl(gift.animationUrl))
  );
  const [resolvedThumbUrl, setResolvedThumbUrl] = useState<string>(() =>
    getImmediateGiftMediaUrl(gift.thumbnailUrl)
  );
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const auraVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const immediateAnim = getImmediateGiftMediaUrl(gift.animationUrl);
    if (!gift.animationUrl) {
      setResolvedAnimUrl('');
      setAnimResolving(false);
    } else if (immediateAnim) {
      setResolvedAnimUrl(immediateAnim);
      setAnimResolving(false);
    } else {
      setAnimResolving(true);
      void resolveGiftMediaUrl(gift.animationUrl).then((u) => {
        if (!cancelled) {
          setResolvedAnimUrl(u);
          setAnimResolving(false);
        }
      });
    }

    const immediateThumb = getImmediateGiftMediaUrl(gift.thumbnailUrl);
    if (!gift.thumbnailUrl) {
      setResolvedThumbUrl('');
    } else if (immediateThumb) {
      setResolvedThumbUrl(immediateThumb);
    } else {
      void resolveGiftMediaUrl(gift.thumbnailUrl).then((u) => {
        if (!cancelled) setResolvedThumbUrl(u);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [gift.animationUrl, gift.thumbnailUrl]);

  const effectiveFormat =
    gift.animationFormat && gift.animationFormat !== 'none'
      ? gift.animationFormat
      : detectGiftAnimationFormat(gift.animationUrl || '');

  const isFullScreen = gift.displayMode === 'full_screen';
  const layerMode = gift.layerMode === 'behind_seats' ? 'behind_seats' : 'above_seats';
  const partyPct = Math.max(25, Math.min(100, Number(gift.partyHeightPercent ?? 60)));
  const livePct = Math.max(25, Math.min(100, Number(gift.liveHeightPercent ?? 50)));
  const heightPercent = isFullScreen
    ? 100
    : roomContext === 'party'
    ? partyPct
    : livePct;

  const opacity = Math.max(0.15, Math.min(1, Number(gift.opacity ?? 0.88)));
  const edgeBlurPx = Math.max(0, Math.min(80, Number(gift.edgeBlurPx ?? 36)));
  const blendMode = gift.blendMode === 'screen' ? 'screen' : 'normal';
  const featherStyle = buildFeatheredEdgeStyle(edgeBlurPx, opacity, blendMode);
  const verticalMask = buildVerticalFeatherMask(edgeBlurPx);
  const horizontalMask = buildHorizontalFeatherMask(edgeBlurPx);
  const auraBlurStyle = buildBlurredEdgeAuraStyle(edgeBlurPx, opacity, blendMode);
  const auraVerticalMask = buildVerticalFeatherMask(Math.min(80, Math.round(edgeBlurPx * 0.7)));
  const auraHorizontalMask = buildHorizontalFeatherMask(Math.min(80, Math.round(edgeBlurPx * 0.7)));

  const zIndexClass =
    layerMode === 'behind_seats' && roomContext === 'party'
      ? 'z-[5]'
      : contained
      ? 'z-30'
      : 'z-50';

  const positionClass = contained ? 'absolute' : 'fixed';

  // Ensure main & edge-blur aura videos start immediately on both mobile & desktop
  useEffect(() => {
    const el = videoRef.current;
    const auraEl = auraVideoRef.current;
    let unmuteCheckTimer: number | undefined;

    if (auraEl && resolvedAnimUrl) {
      auraEl.currentTime = 0;
      auraEl.muted = true;
      auraEl.play().catch(() => undefined);
    }
    if (!el || !resolvedAnimUrl) return;
    el.currentTime = 0;
    // Start muted-safe so mobile Safari/Chrome/iFrame NEVER block autoplay; try unmuting cleanly if allowed
    el.muted = true;
    el.play()
      .then(() => {
        try {
          el.muted = false;
          // Verify asynchronously (mobile Safari/Chrome may pause 1 frame after unmuting without user gesture)
          unmuteCheckTimer = window.setTimeout(() => {
            if (el.paused) {
              el.muted = true;
              void el.play().catch(() => undefined);
            }
          }, 90);
        } catch {
          el.muted = true;
        }
      })
      .catch(() => {
        el.muted = true;
        el.play().catch(() => undefined);
      });

    return () => {
      if (unmuteCheckTimer !== undefined) {
        window.clearTimeout(unmuteCheckTimer);
      }
    };
  }, [resolvedAnimUrl, replayKey]);

  const hasConfiguredAnimation = Boolean(gift.animationUrl && effectiveFormat !== 'none');
  const hasPlayableAnimation = Boolean(resolvedAnimUrl && effectiveFormat !== 'none');

  return (
    <motion.div
      key={`${gift.id}_${senderName}_${replayKey}`}
      initial={{ opacity: 0, scale: 0.96, y: 18 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 1.03, y: -10 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      style={
        isFullScreen
          ? { inset: 0, width: '100%' }
          : {
              left: 0,
              right: 0,
              width: '100%',
              bottom: `${bottomOffsetPx}px`,
              height: `${heightPercent}%`,
            }
      }
      className={`pointer-events-none ${positionClass} ${zIndexClass} flex flex-col items-stretch justify-end overflow-hidden`}
    >
      {/* Full-Width Edge-to-Edge Stage Surface with 4-Side Blurred & Feathered Room Merge */}
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
        {hasPlayableAnimation ? (
          <div
            style={{
              opacity,
              mixBlendMode: blendMode === 'screen' ? 'screen' : 'normal',
            }}
            className="relative w-full h-full overflow-hidden"
          >
            {/* Layer 1: Softly Blurred Perimeter Halo so all 4 edges (top, bottom, left, right) melt seamlessly into the room */}
            {edgeBlurPx > 0 && effectiveFormat !== 'svga' && (
              <div
                aria-hidden="true"
                style={auraVerticalMask}
                className="absolute inset-0 w-full h-full overflow-hidden"
              >
                <div
                  style={auraHorizontalMask}
                  className="w-full h-full overflow-hidden"
                >
                  {isVideoGiftFormat(effectiveFormat) ? (
                    <video
                      key={`aura_${resolvedAnimUrl}`}
                      ref={auraVideoRef}
                      src={resolvedAnimUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      preload="auto"
                      onCanPlay={(e) => {
                        e.currentTarget.muted = true;
                        e.currentTarget.play().catch(() => undefined);
                      }}
                      style={auraBlurStyle}
                      className="w-full h-full object-cover object-center"
                    />
                  ) : (
                    <img
                      src={resolvedAnimUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      style={auraBlurStyle}
                      className="w-full h-full object-cover object-center"
                    />
                  )}
                </div>
              </div>
            )}

            {/* Layer 2: Crisp Full-Width Edge-to-Edge Core with Dual-Axis (Top/Bottom + Left/Right) Feathered Dissolve */}
            <div
              style={verticalMask}
              className="relative z-[1] w-full h-full overflow-hidden"
            >
              <div
                style={horizontalMask}
                className="w-full h-full overflow-hidden"
              >
                {effectiveFormat === 'svga' ? (
                  <SvgaStagePlayer url={resolvedAnimUrl} className="w-full h-full" />
                ) : isVideoGiftFormat(effectiveFormat) ? (
                  <video
                    key={`main_${resolvedAnimUrl}`}
                    ref={videoRef}
                    src={resolvedAnimUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    preload="auto"
                    onLoadedData={(e) => {
                      e.currentTarget.play().catch(() => {
                        e.currentTarget.muted = true;
                        e.currentTarget.play().catch(() => undefined);
                      });
                    }}
                    onCanPlay={(e) => {
                      if (e.currentTarget.paused) {
                        e.currentTarget.play().catch(() => {
                          e.currentTarget.muted = true;
                          e.currentTarget.play().catch(() => undefined);
                        });
                      }
                    }}
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <img
                    src={resolvedAnimUrl}
                    alt={gift.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center"
                  />
                )}
              </div>
            </div>
          </div>
        ) : hasConfiguredAnimation && animResolving ? null : (
          /* Default Stylized Gift Burst when a gift has no custom animation or legacy local media is unavailable */
          <div
            style={featherStyle}
            className="flex flex-col items-center justify-center px-6 py-4"
          >
            <div
              className={`w-28 h-28 rounded-full bg-gradient-to-tr ${gift.accentGradient} p-1.5 shadow-[0_0_60px_rgba(245,196,81,0.6)]`}
            >
              <div className="w-full h-full rounded-full bg-[#140E24]/90 flex items-center justify-center overflow-hidden p-3 text-[#F5C451]">
                {resolvedThumbUrl ? (
                  <img
                    src={resolvedThumbUrl}
                    alt={gift.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <GiftSymbolIcon symbol={gift.symbol} className="w-14 h-14" />
                )}
              </div>
            </div>
          </div>
        )}

        {/* Compact Floating Gift Sender Pill (hidden in Party Room where Gift Banner sits left of Host DP) */}
        {!hideSenderPill && (
          <div
            className={`absolute left-1/2 -translate-x-1/2 bottom-2.5 z-10 flex items-center gap-2 rounded-2xl bg-[#120C21]/88 border border-[#F5C451]/45 backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.45)] ${
              compactBanner ? 'px-2.5 py-1.5 max-w-[92%]' : 'px-4 py-2 max-w-[90%]'
            }`}
          >
            {resolvedThumbUrl ? (
              <img
                src={resolvedThumbUrl}
                alt={gift.name}
                referrerPolicy="no-referrer"
                className="w-7 h-7 object-contain shrink-0"
              />
            ) : (
              <span
                className={`w-7 h-7 rounded-xl bg-gradient-to-tr ${gift.accentGradient} flex items-center justify-center text-white shrink-0`}
              >
                <GiftSymbolIcon symbol={gift.symbol} className="w-4 h-4" />
              </span>
            )}
            <div className="min-w-0 text-left">
              <p
                className={`${
                  compactBanner ? 'text-[10px]' : 'text-xs'
                } text-[#F5C451] font-bold truncate`}
              >
                {senderName} sent {gift.name}
              </p>
              <p
                className={`font-mono-num ${
                  compactBanner ? 'text-[9px]' : 'text-[11px]'
                } font-bold text-white leading-tight`}
              >
                +{gift.charmValue.toLocaleString()} Charm
              </p>
            </div>
            {comboCount > 1 && (
              <motion.span
                key={`combo_${replayKey}_${comboCount}`}
                initial={{ scale: 1.5, rotate: -8 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                className="shrink-0 inline-flex items-center gap-0.5 px-2.5 py-1 rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#FF9F43] text-[#140D04] font-mono-num font-black text-xs shadow-[0_0_18px_rgba(245,196,81,0.65)]"
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                ×{comboCount}
              </motion.span>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
};

export const GiftBurstOverlay: React.FC<{
  activeGift: {
    gift: StoreGiftItem;
    senderName: string;
    replayKey?: string | number;
    comboCount?: number;
  } | null;
  roomContext?: 'party' | 'live' | 'reel';
  contained?: boolean;
  bottomOffsetPx?: number;
  hideSenderPill?: boolean;
}> = ({
  activeGift,
  roomContext = 'live',
  contained = false,
  bottomOffsetPx = 68,
  hideSenderPill = false,
}) => {
  return (
    <AnimatePresence>
      {activeGift && (
        <GiftStageAnimationPlayer
          gift={activeGift.gift}
          senderName={activeGift.senderName}
          roomContext={roomContext}
          contained={contained}
          bottomOffsetPx={bottomOffsetPx}
          replayKey={activeGift.replayKey ?? activeGift.gift.id}
          comboCount={activeGift.comboCount ?? 1}
          hideSenderPill={hideSenderPill}
        />
      )}
    </AnimatePresence>
  );
};

export interface PartyGiftRecipient {
  uid: string;
  displayName: string;
  seatLabel: string;
  avatarUrl: string;
  giftsReceived: number;
}

interface GiftTrayModalProps {
  open: boolean;
  onClose: () => void;
  coins: number;
  recipientName: string;
  onSend: (gift: StoreGiftItem, targetUids?: string[]) => void | Promise<boolean | void>;
  onComboSend?: (gift: StoreGiftItem, comboCount: number) => void | Promise<boolean | void>;
  pkMode?: boolean;
  pkSide?: 'host' | 'challenger';
  onChangePkSide?: (side: 'host' | 'challenger') => void;
  hostName?: string;
  challengerName?: string;
  partyRecipients?: PartyGiftRecipient[];
  selectedPartyUid?: string;
  onSelectPartyUid?: (uid: string) => void;
  selectedPartyUids?: string[];
  onChangeSelectedPartyUids?: (uids: string[]) => void;
}

export const GIFT_DRAWER_TABS: Array<{ id: GiftDrawerTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'custom', label: 'Custom' },
  { id: 'events', label: 'Events' },
  { id: 'special', label: 'Special' },
  { id: 'cp', label: 'CP' },
  { id: 'lucky', label: 'Lucky' },
];

export function resolveGiftSection(gift: StoreGiftItem): GiftSection {
  if (gift.giftSection) return gift.giftSection;
  if (gift.id.startsWith('gift_custom_')) return 'custom';
  if (gift.category === 'romantic') return 'cp';
  if (gift.category === 'pk') return 'events';
  if (gift.price <= 100 && !gift.animationUrl) return 'lucky';
  return 'special';
}

export function isFlyingStickerGift(gift: StoreGiftItem): boolean {
  if (gift.giftEffectMode === 'flying_sticker') return true;
  if (gift.giftEffectMode === 'stage') return false;
  return resolveGiftSection(gift) === 'lucky' && !gift.animationUrl;
}

export interface FlyingGiftParticle {
  id: string;
  gift: StoreGiftItem;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  delayMs?: number;
  comboCount?: number;
}

export const FlyingGiftOverlay: React.FC<{ particles: FlyingGiftParticle[] }> = ({ particles }) => {
  if (particles.length === 0) return null;

  return (
    <div className="fixed inset-0 z-[58] pointer-events-none overflow-hidden" aria-hidden="true">
      <AnimatePresence>
        {particles.map((p) => {
          const midX = (p.fromX + p.toX) / 2 + (p.toX >= p.fromX ? -18 : 18);
          const midY = Math.min(p.fromY, p.toY) - 48;
          const delaySec = (p.delayMs || 0) / 1000;

          return (
            <React.Fragment key={p.id}>
              {/* Flying Gift Sticker Projectile (Sender DP → Recipient DP) */}
              <motion.div
                initial={{
                  x: p.fromX - 24,
                  y: p.fromY - 24,
                  scale: 0.48,
                  opacity: 0,
                  rotate: -14,
                }}
                animate={{
                  x: [p.fromX - 24, midX - 24, p.toX - 24],
                  y: [p.fromY - 24, midY - 24, p.toY - 24],
                  scale: [0.55, 1.18, 0.92, 1.15, 0.25],
                  opacity: [0, 1, 1, 1, 0],
                  rotate: [-14, 10, -4, 8, 0],
                }}
                exit={{ opacity: 0, scale: 0.2 }}
                transition={{
                  duration: 0.88,
                  delay: delaySec,
                  ease: [0.22, 1, 0.36, 1],
                  times: [0, 0.42, 0.78, 0.92, 1],
                }}
                className="fixed top-0 left-0 w-12 h-12 flex items-center justify-center will-change-transform"
              >
                {p.gift.thumbnailUrl ? (
                  <img
                    src={p.gift.thumbnailUrl}
                    alt={p.gift.name}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 object-contain drop-shadow-[0_4px_14px_rgba(245,196,81,0.75)]"
                  />
                ) : (
                  <div
                    className={`w-10 h-10 rounded-full bg-gradient-to-tr ${p.gift.accentGradient} flex items-center justify-center text-[#140D04] shadow-[0_0_20px_rgba(245,196,81,0.8)]`}
                  >
                    <GiftSymbolIcon symbol={p.gift.symbol} className="w-5 h-5" />
                  </div>
                )}
              </motion.div>

              {/* Arrival Sparkle Ring Burst right on Recipient DP */}
              <motion.div
                initial={{
                  x: p.toX - 28,
                  y: p.toY - 28,
                  scale: 0.3,
                  opacity: 0,
                }}
                animate={{
                  scale: [0.3, 1.35, 1.65],
                  opacity: [0, 0.95, 0],
                }}
                exit={{ opacity: 0 }}
                transition={{
                  duration: 0.42,
                  delay: delaySec + 0.68,
                  ease: 'easeOut',
                }}
                className="fixed top-0 left-0 w-14 h-14 rounded-full border-2 border-[#F5C451] shadow-[0_0_24px_rgba(245,196,81,0.9)] will-change-transform"
              />
            </React.Fragment>
          );
        })}
      </AnimatePresence>
    </div>
  );
};

export const GiftTrayModal: React.FC<GiftTrayModalProps> = ({
  open,
  onClose,
  coins,
  recipientName,
  onSend,
  pkMode = false,
  pkSide = 'host',
  onChangePkSide,
  hostName,
  challengerName,
  partyRecipients,
  selectedPartyUid,
  onSelectPartyUid,
  selectedPartyUids,
  onChangeSelectedPartyUids,
}) => {
  const { storeGifts } = useAngelLive();
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [activeTab, setActiveTab] = useState<GiftDrawerTab>('all');
  const [selectedGiftId, setSelectedGiftId] = useState<string | null>(null);
  const [sendingSingle, setSendingSingle] = useState<boolean>(false);

  // Resolve effective multi-select recipient UIDs in Party rooms
  const hasPartyRecipients = Boolean(partyRecipients && partyRecipients.length > 0);
  const effectiveSelectedUids = useMemo(() => {
    if (!hasPartyRecipients || !partyRecipients) return [];
    const validSet = new Set(partyRecipients.map((r) => r.uid));
    if (selectedPartyUids && selectedPartyUids.length > 0) {
      const filtered = selectedPartyUids.filter((u) => validSet.has(u));
      if (filtered.length > 0) return filtered;
    }
    if (selectedPartyUid && validSet.has(selectedPartyUid)) {
      return [selectedPartyUid];
    }
    return [partyRecipients[0].uid];
  }, [hasPartyRecipients, partyRecipients, selectedPartyUids, selectedPartyUid]);

  const allPartySelected =
    hasPartyRecipients &&
    Boolean(partyRecipients) &&
    effectiveSelectedUids.length === (partyRecipients?.length || 0);

  const recipientCount = hasPartyRecipients ? Math.max(1, effectiveSelectedUids.length) : 1;

  const updateSelectedUids = (nextUids: string[]) => {
    if (!partyRecipients || partyRecipients.length === 0) return;
    const safe = nextUids.length > 0 ? nextUids : [partyRecipients[0].uid];
    if (onChangeSelectedPartyUids) {
      onChangeSelectedPartyUids(safe);
    }
    if (onSelectPartyUid) {
      onSelectPartyUid(safe[0]);
    }
  };

  const handleToggleAllParty = () => {
    if (!partyRecipients || partyRecipients.length === 0) return;
    if (allPartySelected) {
      updateSelectedUids([partyRecipients[0].uid]);
    } else {
      updateSelectedUids(partyRecipients.map((r) => r.uid));
    }
  };

  const handleToggleSinglePartyUid = (uid: string) => {
    if (!partyRecipients || partyRecipients.length === 0) return;
    const exists = effectiveSelectedUids.includes(uid);
    if (exists) {
      if (effectiveSelectedUids.length === 1) return; // Always keep at least 1 target selected
      updateSelectedUids(effectiveSelectedUids.filter((u) => u !== uid));
    } else {
      updateSelectedUids([...effectiveSelectedUids, uid]);
    }
  };

  const filteredAndSortedGifts = useMemo(() => {
    const filtered =
      activeTab === 'all'
        ? storeGifts
        : storeGifts.filter((g) => resolveGiftSection(g) === activeTab);
    return [...filtered].sort((a, b) => {
      const diff = sortOrder === 'asc' ? a.price - b.price : b.price - a.price;
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    });
  }, [storeGifts, activeTab, sortOrder]);

  const selectedGift = useMemo(() => {
    if (!selectedGiftId) return null;
    const found = filteredAndSortedGifts.find((g) => g.id === selectedGiftId) || null;
    if (!found) return null;
    if (coins < found.price * recipientCount) return null;
    return found;
  }, [selectedGiftId, filteredAndSortedGifts, coins, recipientCount]);

  useEffect(() => {
    if (!open) {
      setSendingSingle(false);
    }
  }, [open]);

  // Auto-select first affordable gift in current section
  useEffect(() => {
    if (!open) return;
    if (selectedGift && coins >= selectedGift.price * recipientCount) return;
    const firstAffordable =
      filteredAndSortedGifts.find((g) => coins >= g.price * recipientCount) || null;
    setSelectedGiftId(firstAffordable ? firstAffordable.id : null);
  }, [open, coins, filteredAndSortedGifts, selectedGift, recipientCount]);

  if (!open) return null;

  const totalSendCost = selectedGift ? selectedGift.price * recipientCount : 0;
  const canSendSelected = Boolean(selectedGift && coins >= totalSendCost);

  const handleSendSingleClick = () => {
    if (!selectedGift || coins < totalSendCost || sendingSingle) return;
    const giftToSend = selectedGift;
    const targetsToSend = hasPartyRecipients ? [...effectiveSelectedUids] : undefined;
    setSendingSingle(true);
    void Promise.resolve(onSend(giftToSend, targetsToSend))
      .catch(() => undefined)
      .finally(() => {
        setSendingSingle(false);
      });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/25"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: '100%', opacity: 0.6 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: '100%', opacity: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[100vw] h-[52dvh] min-h-[320px] max-h-[58dvh] flex flex-col rounded-t-2xl bg-[#10091E]/88 backdrop-blur-md border-t border-white/15 shadow-[0_-10px_42px_rgba(0,0,0,0.55)] overflow-hidden"
      >
        {/* PINNED TOP ~12% CONTROL HEADER ("Zip" Bar: Recipients / Select All / Sort / Coins / Send / Sections) */}
        <div className="shrink-0 w-full max-w-full bg-[#150C28]/90 border-b border-white/12 px-2.5 sm:px-3.5 pt-2 pb-1.5 space-y-1.5 overflow-hidden">
          {/* Row 1: Seated Multi-Select (Party) OR PK/Recipient Target + Sort Up/Down + Close */}
          <div className="flex items-center justify-between gap-1.5 min-w-0">
            {hasPartyRecipients && partyRecipients ? (
              <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto no-scrollbar py-0.5">
                <button
                  type="button"
                  onClick={handleToggleAllParty}
                  className={`shrink-0 h-8 px-2.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wide flex items-center gap-1 border transition-all cursor-pointer ${
                    allPartySelected
                      ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] border-[#F5C451] shadow-sm'
                      : 'bg-white/10 text-white border-white/20 hover:bg-white/15'
                  }`}
                >
                  <Users className="w-3 h-3 shrink-0" />
                  <span>{allPartySelected ? `All (${partyRecipients.length})` : 'Select All'}</span>
                </button>

                {partyRecipients.map((seat, idx) => {
                  const isPicked = effectiveSelectedUids.includes(seat.uid);
                  const initials = seat.displayName
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase();
                  const seatBadge = seat.seatLabel.toLowerCase().includes('host')
                    ? 'H'
                    : seat.seatLabel.replace(/[^0-9]/g, '') || String(idx);

                  return (
                    <button
                      key={seat.uid}
                      type="button"
                      onClick={() => handleToggleSinglePartyUid(seat.uid)}
                      title={`${seat.displayName} (${seat.seatLabel})`}
                      className={`relative shrink-0 w-7 h-7 rounded-full transition-all cursor-pointer ${
                        isPicked
                          ? 'ring-2 ring-[#F5C451] shadow-[0_0_10px_rgba(245,196,81,0.6)] scale-105'
                          : 'opacity-55 hover:opacity-90 ring-1 ring-white/20'
                      }`}
                    >
                      {seat.avatarUrl ? (
                        <img
                          src={seat.avatarUrl}
                          alt={seat.displayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full rounded-full object-cover"
                        />
                      ) : (
                        <span className="w-full h-full rounded-full bg-[#241A42] flex items-center justify-center text-[9px] font-bold text-[#F5C451]">
                          {initials || 'A'}
                        </span>
                      )}
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 min-w-[13px] h-[13px] px-0.5 rounded-full text-[8px] font-black flex items-center justify-center border border-[#10091E] ${
                          isPicked
                            ? 'bg-[#F5C451] text-[#140D04]'
                            : 'bg-[#1F1638] text-white/90'
                        }`}
                      >
                        {isPicked ? <Check className="w-2 h-2 stroke-[3.5]" /> : seatBadge}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : pkMode && onChangePkSide ? (
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/35 border border-white/12 flex-1 min-w-0 max-w-[230px]">
                <button
                  type="button"
                  onClick={() => onChangePkSide('host')}
                  className={`flex-1 min-w-0 h-7 rounded-md text-[10px] font-bold px-2 truncate cursor-pointer transition-colors ${
                    pkSide === 'host'
                      ? 'bg-[#F5C451] text-[#140D04]'
                      : 'text-[#C8BEE3] hover:text-white'
                  }`}
                >
                  {hostName || 'Host'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangePkSide('challenger')}
                  className={`flex-1 min-w-0 h-7 rounded-md text-[10px] font-bold px-2 truncate cursor-pointer transition-colors ${
                    pkSide === 'challenger'
                      ? 'bg-[#9B5CFF] text-white'
                      : 'text-[#C8BEE3] hover:text-white'
                  }`}
                >
                  {challengerName || 'Challenger'}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <span className="text-[10px] uppercase tracking-wider text-[#B8AED1] font-semibold shrink-0">
                  To:
                </span>
                <span className="text-xs font-extrabold text-white truncate">{recipientName}</span>
              </div>
            )}

            {/* Price Sort Up/Down Toggle + Close */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                title={sortOrder === 'asc' ? 'Low to High (Tap for High to Low)' : 'High to Low (Tap for Low to High)'}
                aria-label="Toggle gift price sort order"
                className="h-8 px-2 rounded-lg bg-white/10 hover:bg-white/18 border border-white/15 text-[#F5C451] text-[10px] font-extrabold flex items-center gap-0.5 cursor-pointer"
              >
                {sortOrder === 'asc' ? (
                  <>
                    <ArrowUp className="w-3 h-3 stroke-[2.75]" />
                    <span>Low</span>
                  </>
                ) : (
                  <>
                    <ArrowDown className="w-3 h-3 stroke-[2.75]" />
                    <span>High</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close gift tray"
                className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/16 border border-white/12 flex items-center justify-center text-[#D8D0EC] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Row 2: Coins Balance + Selected Cost Summary + Primary Send Gift Button */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-black/40 border border-[#F5C451]/35 shrink-0">
                <Coins className="w-3.5 h-3.5 text-[#F5C451] shrink-0" />
                <span className="font-mono-num text-[11px] sm:text-xs font-extrabold text-[#F5C451]">
                  {coins.toLocaleString()}
                </span>
              </div>
              {selectedGift ? (
                <span className="text-[10px] text-[#E6DEF8] truncate font-semibold min-w-0">
                  {selectedGift.name}
                  {recipientCount > 1 ? (
                    <span className="text-[#F5C451] font-mono-num font-bold">
                      {' '}
                      ×{recipientCount} ({totalSendCost.toLocaleString()})
                    </span>
                  ) : null}
                </span>
              ) : (
                <span className="text-[10px] text-rose-300 font-semibold truncate">
                  Low Coins
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={!canSendSelected || sendingSingle}
              onClick={() => void handleSendSingleClick()}
              className={`h-9 px-3.5 rounded-xl font-extrabold text-[11px] flex items-center justify-center gap-1.5 transition-all shrink-0 whitespace-nowrap ${
                canSendSelected && !sendingSingle
                  ? 'bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] shadow-[0_2px_14px_rgba(245,196,81,0.45)] hover:brightness-110 active:scale-95 cursor-pointer'
                  : 'bg-white/8 border border-white/10 text-[#7B7199] cursor-not-allowed'
              }`}
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>
                {sendingSingle
                  ? 'Sending...'
                  : recipientCount > 1
                  ? `Send (${recipientCount})`
                  : 'Send Gift'}
              </span>
            </button>
          </div>

          {/* Row 3: 6 Gift Drawer Section Tabs (All / Custom / Events / Special / CP / Lucky) */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-0.5 max-w-full">
            {GIFT_DRAWER_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`shrink-0 h-7 px-2.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#F5C451] text-[#140D04] shadow-sm'
                      : 'bg-white/6 text-[#C8BEE3] hover:text-white hover:bg-white/12'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* SCROLLABLE COMPACT GIFT GRID (4-col mobile, 5-col sm, 6-col md — Supports 50–100+ Gifts Smoothly) */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 sm:px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {filteredAndSortedGifts.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-6 px-4">
              <Sparkles className="w-5 h-5 text-[#F5C451]/70 mb-1.5" />
              <p className="text-xs font-semibold text-[#C8BEE3]">
                No gifts in {GIFT_DRAWER_TABS.find((t) => t.id === activeTab)?.label} yet.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 gap-1.5 sm:gap-2 pb-2">
              {filteredAndSortedGifts.map((gift) => {
                const giftCost = gift.price * recipientCount;
                const canAfford = coins >= giftCost;
                const isSelected = canAfford && selectedGift?.id === gift.id;
                const isFly = isFlyingStickerGift(gift);

                return (
                  <button
                    key={gift.id}
                    type="button"
                    disabled={!canAfford}
                    aria-pressed={isSelected}
                    onClick={() => {
                      if (!canAfford) return;
                      setSelectedGiftId(gift.id);
                    }}
                    className={`relative group rounded-xl p-1 flex flex-col items-center text-center transition-all border ${
                      !canAfford
                        ? 'bg-black/30 border-white/5 opacity-40 grayscale cursor-not-allowed'
                        : isSelected
                        ? 'bg-[#2A1E4D]/90 border-[#F5C451] ring-1 ring-[#F5C451]/60 shadow-[0_0_16px_rgba(245,196,81,0.3)] cursor-pointer'
                        : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/10 hover:border-[#F5C451]/45 active:scale-[0.97] cursor-pointer'
                    }`}
                  >
                    {/* Tiny corner indicator */}
                    {isSelected ? (
                      <span className="absolute top-1 left-1 z-10 w-3.5 h-3.5 rounded-full bg-[#F5C451] text-[#140D04] flex items-center justify-center shadow">
                        <Check className="w-2 h-2 stroke-[3.5]" />
                      </span>
                    ) : !canAfford ? (
                      <span className="absolute top-1 left-1 z-10 w-3.5 h-3.5 rounded-full bg-black/70 text-[#B8AED1] flex items-center justify-center">
                        <Lock className="w-2 h-2" />
                      </span>
                    ) : null}

                    {isFly && (
                      <span className="absolute top-1 right-1 z-10 px-1 py-[0.5px] rounded bg-fuchsia-500/35 border border-fuchsia-300/45 text-[7px] font-black uppercase text-fuchsia-100">
                        FLY
                      </span>
                    )}

                    {/* Full-Fill PNG / SVG Sticker Box */}
                    <div className="w-full aspect-square rounded-lg bg-black/20 flex items-center justify-center overflow-hidden p-0.5">
                      {gift.thumbnailUrl ? (
                        <img
                          src={gift.thumbnailUrl}
                          alt={gift.name}
                          referrerPolicy="no-referrer"
                          className={`w-full h-full object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.5)] transition-transform ${
                            canAfford ? 'group-hover:scale-105' : ''
                          }`}
                        />
                      ) : (
                        <div
                          className={`w-10 h-10 rounded-xl bg-gradient-to-tr ${gift.accentGradient} flex items-center justify-center text-[#140D04] shadow`}
                        >
                          <GiftSymbolIcon symbol={gift.symbol} className="w-5 h-5" />
                        </div>
                      )}
                    </div>

                    {/* Gift Name + Coin Price */}
                    <span className="mt-1 text-[9.5px] font-bold text-white truncate w-full leading-tight px-0.5">
                      {gift.name}
                    </span>
                    <span
                      className={`font-mono-num text-[9.5px] font-extrabold leading-tight flex items-center justify-center gap-0.5 mt-0.5 ${
                        canAfford ? 'text-[#F5C451]' : 'text-[#8E83AC]'
                      }`}
                    >
                      <Coins className="w-2.5 h-2.5 shrink-0" />
                      <span>{gift.price.toLocaleString()}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};
