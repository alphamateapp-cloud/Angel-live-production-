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
import type { StoreGiftItem } from '../types/angel';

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
  onSend: (gift: StoreGiftItem) => void | Promise<boolean | void>;
  onComboSend?: (gift: StoreGiftItem, comboCount: number) => void | Promise<boolean | void>;
  pkMode?: boolean;
  pkSide?: 'host' | 'challenger';
  onChangePkSide?: (side: 'host' | 'challenger') => void;
  hostName?: string;
  challengerName?: string;
  partyRecipients?: PartyGiftRecipient[];
  selectedPartyUid?: string;
  onSelectPartyUid?: (uid: string) => void;
}

export const GiftTrayModal: React.FC<GiftTrayModalProps> = ({
  open,
  onClose,
  coins,
  recipientName,
  onSend,
  onComboSend,
  pkMode = false,
  pkSide = 'host',
  onChangePkSide,
  hostName,
  challengerName,
  partyRecipients,
  selectedPartyUid,
  onSelectPartyUid,
}) => {
  const { storeGifts } = useAngelLive();
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [selectedGiftId, setSelectedGiftId] = useState<string | null>(null);
  const [comboCount, setComboCount] = useState<number>(0);
  const [sendingSingle, setSendingSingle] = useState<boolean>(false);

  const sortedGifts = useMemo(() => {
    return [...storeGifts].sort((a, b) => {
      const diff = sortOrder === 'asc' ? a.price - b.price : b.price - a.price;
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    });
  }, [storeGifts, sortOrder]);

  const affordableCount = useMemo(
    () => sortedGifts.filter((g) => coins >= g.price).length,
    [sortedGifts, coins]
  );

  const selectedGift = useMemo(() => {
    if (!selectedGiftId) return null;
    const found = sortedGifts.find((g) => g.id === selectedGiftId) || null;
    if (!found || coins < found.price) return null;
    return found;
  }, [selectedGiftId, sortedGifts, coins]);

  // Reset combo session whenever modal closes or target changes
  useEffect(() => {
    if (!open) {
      setComboCount(0);
      setSendingSingle(false);
    }
  }, [open]);

  useEffect(() => {
    setComboCount(0);
  }, [selectedGiftId, selectedPartyUid, pkSide]);

  // Auto-select the first affordable gift when opening or if current selection becomes unaffordable
  useEffect(() => {
    if (!open) return;
    if (selectedGift && coins >= selectedGift.price) return;
    const firstAffordable = sortedGifts.find((g) => coins >= g.price) || null;
    setSelectedGiftId(firstAffordable ? firstAffordable.id : null);
  }, [open, coins, sortedGifts, selectedGift]);

  if (!open) return null;

  const canSendSelected = Boolean(selectedGift && coins >= selectedGift.price);

  const handleSendSingleClick = async () => {
    if (!selectedGift || coins < selectedGift.price || sendingSingle) return;
    setSendingSingle(true);
    try {
      const result = await onSend(selectedGift);
      if (result !== false) {
        onClose();
      }
    } finally {
      setSendingSingle(false);
    }
  };

  const handleComboClick = () => {
    if (!selectedGift || !onComboSend || coins < selectedGift.price) return;
    const nextCombo = comboCount + 1;
    setComboCount(nextCombo);
    void onComboSend(selectedGift, nextCombo);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 80, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 80, opacity: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#130D22] border border-white/12 shadow-[0_-12px_48px_rgba(0,0,0,0.65)] overflow-hidden"
      >
        {/* Top Handle + Header */}
        <div className="shrink-0 px-4 pt-3 pb-3 border-b border-white/8 space-y-3 bg-[#17102B]/90">
          <div className="w-10 h-1 rounded-full bg-white/20 mx-auto sm:hidden" />

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-display text-base sm:text-lg font-bold text-white leading-tight">
                Send Stage Gift
              </h3>
              <p className="text-[11px] text-[#B8AED1] truncate mt-0.5">
                To <span className="text-white font-semibold">{recipientName}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close gift tray"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 flex items-center justify-center text-[#C8BEE3] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Live Wallet Balance + Price Sort Arrows (Low → High / High → Low) */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0D0819] border border-[#F5C451]/35 shadow-inner">
              <span className="w-6 h-6 rounded-lg bg-gradient-to-tr from-[#D99B26] to-[#F5C451] flex items-center justify-center text-[#140D04] shrink-0">
                <Coins className="w-3.5 h-3.5" />
              </span>
              <div className="leading-tight">
                <p className="text-[9px] uppercase tracking-wider text-[#A99DC9] font-semibold">
                  Wallet Balance
                </p>
                <p className="font-mono-num text-xs sm:text-sm font-extrabold text-[#F5C451]">
                  {coins.toLocaleString()}{' '}
                  <span className="text-[10px] font-semibold text-[#E8D59E]">Coins</span>
                </p>
              </div>
              <span className="ml-1 pl-2 border-l border-white/10 text-[10px] font-mono-num text-[#B8AED1]">
                {affordableCount}/{sortedGifts.length}
              </span>
            </div>

            {/* Two Explicit Price Sort Arrow Controls */}
            <div
              className="flex items-center gap-1 p-1 rounded-xl bg-[#0D0819] border border-white/10"
              role="group"
              aria-label="Sort gifts by price"
            >
              <button
                type="button"
                onClick={() => setSortOrder('asc')}
                title="Sort price Low to High"
                aria-label="Sort price Low to High"
                className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                  sortOrder === 'asc'
                    ? 'bg-[#F5C451] text-[#140D04] shadow-sm'
                    : 'text-[#B8AED1] hover:text-white hover:bg-white/5'
                }`}
              >
                <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Low</span>
              </button>
              <button
                type="button"
                onClick={() => setSortOrder('desc')}
                title="Sort price High to Low"
                aria-label="Sort price High to Low"
                className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                  sortOrder === 'desc'
                    ? 'bg-[#F5C451] text-[#140D04] shadow-sm'
                    : 'text-[#B8AED1] hover:text-white hover:bg-white/5'
                }`}
              >
                <ArrowDown className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>High</span>
              </button>
            </div>
          </div>

          {/* Party Room Seated Recipients Strip */}
          {partyRecipients && partyRecipients.length > 0 && onSelectPartyUid && (
            <div className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#9B8FC0]">
                Seated Recipient
              </p>
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                {partyRecipients.map((seat) => {
                  const selected = seat.uid === selectedPartyUid;
                  const initials = seat.displayName
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase();
                  return (
                    <button
                      key={seat.uid}
                      type="button"
                      onClick={() => onSelectPartyUid(seat.uid)}
                      className={`shrink-0 flex items-center gap-2 px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer ${
                        selected
                          ? 'bg-[#F5C451]/18 border-[#F5C451] text-white'
                          : 'bg-[#0D0918] border-white/10 text-[#C8BEE3] hover:border-white/25'
                      }`}
                    >
                      {seat.avatarUrl ? (
                        <img
                          src={seat.avatarUrl}
                          alt={seat.displayName}
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded-full object-cover"
                        />
                      ) : (
                        <span className="w-6 h-6 rounded-full bg-[#241A42] flex items-center justify-center text-[10px] font-bold text-[#F5C451]">
                          {initials || 'A'}
                        </span>
                      )}
                      <div className="text-left">
                        <p className="text-[11px] font-bold leading-tight max-w-[80px] truncate">
                          {seat.displayName}
                        </p>
                        <p className="text-[9px] text-[#F5C451] font-mono-num leading-tight">
                          {seat.seatLabel} · {seat.giftsReceived.toLocaleString()}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* PK Target Toggle */}
          {pkMode && onChangePkSide && (
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#0D0918] border border-white/10">
              <button
                type="button"
                onClick={() => onChangePkSide('host')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap px-3 truncate ${
                  pkSide === 'host'
                    ? 'bg-[#F5C451] text-[#140D04]'
                    : 'text-[#B8AED1] hover:text-white'
                }`}
              >
                Boost {hostName || 'Host'}
              </button>
              <button
                type="button"
                onClick={() => onChangePkSide('challenger')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap px-3 truncate ${
                  pkSide === 'challenger'
                    ? 'bg-[#9B5CFF] text-white'
                    : 'text-[#B8AED1] hover:text-white'
                }`}
              >
                Boost {challengerName || 'Challenger'}
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Sorted Gift Grid (Select-First; Unaffordable Gifts Strictly Disabled) */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5">
          {sortedGifts.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#9B8FC0]">
              No gifts available right now.
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5">
              {sortedGifts.map((gift) => {
                const hasAnim = Boolean(gift.animationUrl);
                const isFull = gift.displayMode === 'full_screen';
                const canAfford = coins >= gift.price;
                const isSelected = canAfford && selectedGift?.id === gift.id;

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
                    className={`relative group rounded-2xl p-2.5 flex flex-col items-center text-center transition-all border ${
                      !canAfford
                        ? 'bg-[#120D20] border-white/5 opacity-40 grayscale cursor-not-allowed'
                        : isSelected
                        ? 'bg-[#281E46] border-[#F5C451] ring-2 ring-[#F5C451]/40 shadow-[0_0_24px_rgba(245,196,81,0.25)] scale-[1.01] cursor-pointer'
                        : 'bg-[#1B1430] hover:bg-[#241B3E] border-white/10 hover:border-[#F5C451]/45 active:scale-[0.98] cursor-pointer'
                    }`}
                  >
                    {/* Selected Check Badge or Lock Badge */}
                    {isSelected ? (
                      <span className="absolute top-1.5 left-1.5 w-4 h-4 rounded-full bg-[#F5C451] text-[#140D04] flex items-center justify-center shadow">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    ) : !canAfford ? (
                      <span
                        title={`Need ${gift.price.toLocaleString()} Coins`}
                        className="absolute top-1.5 left-1.5 w-4 h-4 rounded-full bg-black/70 border border-white/15 text-[#B8AED1] flex items-center justify-center"
                      >
                        <Lock className="w-2.5 h-2.5" />
                      </span>
                    ) : null}

                    {/* Animation Format Tag */}
                    {hasAnim && (
                      <span className="absolute top-1.5 right-1.5 px-1.5 py-[1px] rounded bg-[#F5C451]/20 border border-[#F5C451]/45 text-[8px] font-extrabold uppercase text-[#F5C451]">
                        {isFull ? 'FULL' : (gift.animationFormat || 'FX').toUpperCase()}
                      </span>
                    )}

                    <div
                      className={`mt-1 transition-transform ${
                        canAfford ? 'group-hover:scale-105' : ''
                      }`}
                    >
                      <GiftThumbnail gift={gift} sizeClass="w-12 h-12" iconClass="w-6 h-6" />
                    </div>

                    <span className="mt-2 text-[11px] font-bold text-white truncate max-w-full">
                      {gift.name}
                    </span>

                    <span
                      className={`font-mono-num text-[11px] font-bold mt-0.5 ${
                        canAfford ? 'text-[#F5C451]' : 'text-[#8E83AC]'
                      }`}
                    >
                      {gift.price.toLocaleString()} Coins
                    </span>

                    {!canAfford && (
                      <span className="mt-1 text-[9px] font-semibold text-rose-300/90">
                        Low Coins
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky Bottom Action Footer: Selected Preview + Combo Button + Send Button */}
        <div className="shrink-0 px-4 py-3 border-t border-white/10 bg-[#0E091B]/95 backdrop-blur-md flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {selectedGift ? (
              <>
                <GiftThumbnail
                  gift={selectedGift}
                  sizeClass="w-10 h-10 shrink-0"
                  iconClass="w-5 h-5"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">{selectedGift.name}</p>
                  <p className="font-mono-num text-[11px] font-bold text-[#F5C451]">
                    {selectedGift.price.toLocaleString()} Coins
                  </p>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center text-rose-300 shrink-0">
                  <Lock className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-rose-200 truncate">
                    Insufficient Coins
                  </p>
                  <p className="text-[10px] text-[#9B8FC0] truncate">
                    Recharge wallet to unlock gifts
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onComboSend && (
              <motion.button
                type="button"
                whileTap={canSendSelected ? { scale: 0.92 } : undefined}
                disabled={!canSendSelected}
                onClick={handleComboClick}
                title="Rapid-send Combo without closing drawer"
                className={`min-h-[42px] px-3.5 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 transition-all ${
                  canSendSelected
                    ? 'bg-gradient-to-r from-[#7C3AED] via-[#A855F7] to-[#EC4899] text-white shadow-[0_4px_18px_rgba(168,85,247,0.45)] hover:brightness-110 cursor-pointer'
                    : 'bg-white/6 border border-white/10 text-[#6F658E] cursor-not-allowed'
                }`}
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                <span>{comboCount > 0 ? `Combo ×${comboCount}` : 'Combo'}</span>
              </motion.button>
            )}

            <button
              type="button"
              disabled={!canSendSelected || sendingSingle}
              onClick={() => void handleSendSingleClick()}
              className={`min-h-[42px] px-4 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 transition-all ${
                canSendSelected && !sendingSingle
                  ? 'bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] shadow-[0_4px_18px_rgba(245,196,81,0.45)] hover:brightness-110 active:scale-95 cursor-pointer'
                  : 'bg-white/6 border border-white/10 text-[#6F658E] cursor-not-allowed'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingSingle ? 'Sending...' : 'Send'}</span>
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
