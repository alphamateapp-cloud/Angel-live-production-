import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Disc3,
  EyeOff,
  Flag,
  Gift,
  Heart,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Play,
  Plus,
  Search,
  Send,
  Share2,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { formatCompactNumber } from '../data/angelCatalog';
import { clampString, db, handleFirestoreError, isOfflineError, OperationType, sanitizeId, toCompactAvatarUrl } from '../firebase';
import { AngelAvatar } from './AngelAvatar';
import { GiftBurstOverlay, GiftTrayModal } from './GiftEffects';
import { SoundDetailsModal } from './SoundDetailsModal';
import { UserSearchModal } from './UserSearchModal';
import { KycVerifiedBadge, StaffRoleBadges, VipRibbonBadge } from './VerificationBadges';
import {
  getEffectiveSuperVipLevel,
  getEffectiveVipLevel,
  hasEffectiveBlueTick,
  isKycVerified,
} from '../data/vipCharmSystem';
import { isVideoMediaUrl, resolveServerMediaUrl } from '../config/api';
import { registerNativeBackHandler } from '../utils/capacitorNative';
import type { PublicProfile, Reel, ReelComment, StoreGiftItem } from '../types/angel';

interface VideoFeedHomeProps {
  onVisitProfile: (profile: PublicProfile) => void;
  onOpenMyProfile: () => void;
  onOpenUpload: (prefillSound?: string) => void;
  initialReelId?: string | null;
  onClearInitialReel?: () => void;
}

const REPORT_REASONS = [
  'Spam or misleading content',
  'Harassment or hate speech',
  'Inappropriate or explicit content',
  'Copyright or audio infringement',
  'Dangerous or harmful activity',
];

interface VideoSlideProps {
  reel: Reel;
  index: number;
  isActive: boolean;
  isAdjacent: boolean;
  isMuted: boolean;
  authorProfile: PublicProfile;
  followStatus: 'none' | 'following' | 'friends';
  isOwnReel: boolean;
  isLiked: boolean;
  isSaved: boolean;
  isSoundSaved: boolean;
  resolvedMediaUrl: string;
  resolvedMediaType: 'video' | 'image';
  onToggleLike: () => void;
  onOpenComments: () => void;
  onToggleSave: () => void;
  onToggleSaveSound: () => void;
  onOpenShare: () => void;
  onOpenMenu: () => void;
  onOpenSoundDetails: () => void;
  onToggleFollow: () => void;
  onVisitAuthor: () => void;
  onRegisterSlide: (index: number, el: HTMLElement | null) => void;
}

const VideoSlide: React.FC<VideoSlideProps> = ({
  reel,
  index,
  isActive,
  isAdjacent,
  isMuted,
  authorProfile,
  followStatus,
  isOwnReel,
  isLiked,
  isSaved,
  isSoundSaved,
  resolvedMediaUrl,
  resolvedMediaType,
  onToggleLike,
  onOpenComments,
  onToggleSave,
  onToggleSaveSound,
  onOpenShare,
  onOpenMenu,
  onOpenSoundDetails,
  onToggleFollow,
  onVisitAuthor,
  onRegisterSlide,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastTapRef = useRef<number>(0);

  const [isPaused, setIsPaused] = useState(false);
  const [isBuffering, setIsBuffering] = useState(resolvedMediaType === 'video');
  const [videoError, setVideoError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [progress, setProgress] = useState(0);
  const [expandedCaption, setExpandedCaption] = useState(false);
  const [doubleTapHeart, setDoubleTapHeart] = useState(false);

  const attemptVideoPlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || !isActive || isPaused) return;
    video.muted = isMuted;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch((err) => {
        const errName = (err as { name?: string })?.name || '';
        // Only fall back to muted playback if browser autoplay policy blocked unmuted sound
        if (errName === 'NotAllowedError' && !video.muted) {
          video.muted = true;
          video.play().catch(() => {});
        }
      });
    }
  }, [isActive, isPaused, isMuted]);

  // Reset error state when media URL changes
  useEffect(() => {
    setVideoError(false);
    setIsBuffering(resolvedMediaType === 'video');
  }, [resolvedMediaUrl, resolvedMediaType, retryCount]);

  // Sync play/pause strictly with active slide state (crucial for Android memory & smooth playback)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      if (!isActive) setIsPaused(false);
      return;
    }

    if (isActive && !isPaused) {
      attemptVideoPlay();
    } else {
      video.pause();
      if (!isActive) {
        setIsPaused(false);
      }
    }
  }, [isActive, isPaused, isAdjacent, resolvedMediaUrl, attemptVideoPlay]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = isMuted;
    }
  }, [isMuted]);

  const handleStageTap = () => {
    if (videoError) {
      setVideoError(false);
      setIsBuffering(true);
      setRetryCount((c) => c + 1);
      window.setTimeout(() => {
        videoRef.current?.load();
        attemptVideoPlay();
      }, 30);
      return;
    }
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      // Double tap to like
      if (!isLiked) {
        onToggleLike();
      }
      setDoubleTapHeart(true);
      window.setTimeout(() => setDoubleTapHeart(false), 680);
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;
    setIsPaused((prev) => !prev);
  };

  const discSpinning = isActive && !isPaused && !videoError;

  return (
    <section
      ref={(el) => onRegisterSlide(index, el)}
      data-index={index}
      className="relative w-full h-full snap-start snap-always shrink-0 bg-[#080510] overflow-hidden select-none"
    >
      {/* Full-bleed Media Layer */}
      <div
        onClick={handleStageTap}
        className="absolute inset-0 w-full h-full cursor-pointer"
      >
        {resolvedMediaType === 'video' ? (
          <video
            key={`${reel.id}_${retryCount}`}
            ref={videoRef}
            src={isAdjacent ? resolvedMediaUrl : undefined}
            loop
            playsInline
            muted={isMuted}
            preload={isActive ? 'auto' : isAdjacent ? 'metadata' : 'none'}
            onLoadStart={() => {
              setVideoError(false);
              setIsBuffering(true);
            }}
            onLoadedMetadata={() => {
              if (isActive && !isPaused) attemptVideoPlay();
            }}
            onWaiting={() => setIsBuffering(true)}
            onCanPlay={() => {
              setIsBuffering(false);
              if (isActive && !isPaused) attemptVideoPlay();
            }}
            onPlaying={() => {
              setVideoError(false);
              setIsBuffering(false);
            }}
            onError={() => {
              if (isAdjacent) {
                setIsBuffering(false);
                setVideoError(true);
              }
            }}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration > 0) {
                setProgress((v.currentTime / v.duration) * 100);
              }
            }}
            className="w-full h-full object-cover"
          />
        ) : (
          <img
            src={resolvedMediaUrl}
            alt={reel.caption}
            referrerPolicy="no-referrer"
            loading={isAdjacent ? 'eager' : 'lazy'}
            className="w-full h-full object-cover"
          />
        )}

        {/* Measured readability scrims (top + bottom) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/75 via-black/30 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-black/90 via-black/45 to-transparent"
        />

        {/* Video Buffering Indicator */}
        {resolvedMediaType === 'video' && isBuffering && !videoError && isActive && !isPaused && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-12 h-12 rounded-full bg-black/55 backdrop-blur-md flex items-center justify-center">
              <Loader2 className="w-6 h-6 text-[#F5C451] animate-spin" />
            </div>
          </div>
        )}

        {/* Video Playback Retry Overlay */}
        {resolvedMediaType === 'video' && videoError && isActive && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-6 text-center">
            <div className="w-14 h-14 rounded-full bg-black/65 backdrop-blur-md border border-[#F5C451]/45 flex items-center justify-center">
              <Play className="w-6 h-6 text-[#F5C451] fill-[#F5C451] ml-0.5" />
            </div>
            <span className="px-3.5 py-1.5 rounded-xl bg-black/70 border border-white/15 text-xs font-semibold text-white">
              Tap to retry video
            </span>
          </div>
        )}

        {/* Paused Indicator */}
        {isPaused && !videoError && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center shadow-2xl">
              <Play className="w-7 h-7 text-white fill-white ml-0.5" />
            </div>
          </div>
        )}

        {/* Double-Tap Heart Animation */}
        {doubleTapHeart && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Heart className="w-24 h-24 text-rose-500 fill-rose-500 drop-shadow-[0_0_28px_rgba(244,63,94,0.75)] animate-ping" />
          </div>
        )}
      </div>

      {/* Right-Side Vertical Action Panel (Creator DP + 6 Core Actions + Rotating Music Disc) */}
      <div className="absolute right-2 sm:right-3 bottom-4 sm:bottom-5 z-20 flex flex-col items-center gap-2 sm:gap-2.5">
        {/* Creator Avatar (DP) directly above Like button */}
        <button
          type="button"
          onClick={onVisitAuthor}
          aria-label={`Visit ${authorProfile.displayName}'s profile`}
          className="mb-1 relative flex flex-col items-center cursor-pointer active:scale-95 transition-transform"
        >
          <div className="rounded-full p-[2px] bg-gradient-to-tr from-[#F5C451] via-white/80 to-[#9B5CFF] shadow-[0_6px_18px_rgba(0,0,0,0.65)]">
            <AngelAvatar
              src={authorProfile.avatarUrl || reel.authorAvatar}
              name={authorProfile.displayName}
              size="sm"
              frameId={authorProfile.activeFrameId}
              showBlueTick={hasEffectiveBlueTick(authorProfile)}
            />
          </div>
        </button>

        {/* 1. Like */}
        <button
          type="button"
          onClick={onToggleLike}
          aria-label={isLiked ? 'Unlike video' : 'Like video'}
          className="flex flex-col items-center gap-0.5 cursor-pointer group"
        >
          <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/45 backdrop-blur-md border border-white/10 flex items-center justify-center group-active:scale-90 transition-transform">
            <Heart
              className={`w-5 h-5 sm:w-6 sm:h-6 transition-colors ${
                isLiked ? 'text-rose-500 fill-rose-500' : 'text-white'
              }`}
            />
          </span>
          <span className="text-[10.5px] sm:text-[11px] font-mono-num font-semibold text-white drop-shadow">
            {formatCompactNumber(reel.likesCount)}
          </span>
        </button>

        {/* 2. Comment */}
        <button
          type="button"
          onClick={onOpenComments}
          aria-label="Open comments"
          className="flex flex-col items-center gap-0.5 cursor-pointer group"
        >
          <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/45 backdrop-blur-md border border-white/10 flex items-center justify-center group-active:scale-90 transition-transform">
            <MessageCircle className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
          </span>
          <span className="text-[10.5px] sm:text-[11px] font-mono-num font-semibold text-white drop-shadow">
            {formatCompactNumber(reel.commentsCount)}
          </span>
        </button>

        {/* 3. Save Video */}
        <button
          type="button"
          onClick={onToggleSave}
          aria-label={isSaved ? 'Remove saved video' : 'Save video'}
          className="flex flex-col items-center gap-0.5 cursor-pointer group"
        >
          <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/45 backdrop-blur-md border border-white/10 flex items-center justify-center group-active:scale-90 transition-transform">
            <Bookmark
              className={`w-5 h-5 sm:w-6 sm:h-6 transition-colors ${
                isSaved ? 'text-[#F5C451] fill-[#F5C451]' : 'text-white'
              }`}
            />
          </span>
          <span className="text-[10.5px] sm:text-[11px] font-mono-num font-semibold text-white drop-shadow">
            {formatCompactNumber(reel.savesCount)}
          </span>
        </button>

        {/* 4. Save Sound */}
        <button
          type="button"
          onClick={onToggleSaveSound}
          aria-label={isSoundSaved ? 'Remove saved sound' : 'Save sound'}
          className="flex flex-col items-center gap-0.5 cursor-pointer group"
        >
          <span
            className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full backdrop-blur-md border flex items-center justify-center group-active:scale-90 transition-transform ${
              isSoundSaved
                ? 'bg-[#9B5CFF]/40 border-[#F5C451]/60 text-[#F5C451]'
                : 'bg-black/45 border-white/10 text-white'
            }`}
          >
            <Music2 className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
          </span>
          <span className="text-[9.5px] sm:text-[10px] font-semibold text-white drop-shadow">
            {isSoundSaved ? 'Saved' : 'Sound'}
          </span>
        </button>

        {/* 5. Share */}
        <button
          type="button"
          onClick={onOpenShare}
          aria-label="Share video"
          className="flex flex-col items-center gap-0.5 cursor-pointer group"
        >
          <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/45 backdrop-blur-md border border-white/10 flex items-center justify-center group-active:scale-90 transition-transform">
            <Share2 className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-white" />
          </span>
          <span className="text-[10.5px] sm:text-[11px] font-mono-num font-semibold text-white drop-shadow">
            {formatCompactNumber(reel.sharesCount)}
          </span>
        </button>

        {/* 6. Three-Dot Menu (Report Video & More) */}
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="More options"
          className="flex flex-col items-center gap-0.5 cursor-pointer group"
        >
          <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/45 backdrop-blur-md border border-white/10 flex items-center justify-center group-active:scale-90 transition-transform">
            <MoreHorizontal className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-white" />
          </span>
        </button>

        {/* Bottom-Right Rotating Music / Sound Disc */}
        <button
          type="button"
          onClick={onOpenSoundDetails}
          title={reel.musicTitle}
          aria-label={`Open sound details for ${reel.musicTitle}`}
          className="mt-0.5 w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-gradient-to-tr from-[#1C1431] via-[#2F2352] to-[#120C21] border-2 border-[#F5C451]/70 p-1.5 flex items-center justify-center shadow-[0_6px_22px_rgba(0,0,0,0.6)] cursor-pointer active:scale-95 transition-transform"
        >
          <div
            style={{ animationPlayState: discSpinning ? 'running' : 'paused' }}
            className="w-full h-full rounded-full overflow-hidden relative animate-spin-disc"
          >
            {reel.authorAvatar ? (
              <img
                src={reel.authorAvatar}
                alt={reel.musicTitle}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-tr from-[#9B5CFF] to-[#F5C451] flex items-center justify-center">
                <Disc3 className="w-5 h-5 text-[#0B0814]" />
              </div>
            )}
            <span className="absolute inset-0 m-auto w-2.5 h-2.5 rounded-full bg-[#0B0814] border border-[#F5C451]" />
          </div>
        </button>
      </div>

      {/* Bottom-Left Video Information Section (Display Name, @username, Follow, Description, Hashtags, Sound) */}
      <div className="absolute left-3 sm:left-4 right-16 sm:right-20 bottom-4 sm:bottom-5 z-20 space-y-2">
        {/* Creator Row: Display Name (top) + Staff/KYC/VIP Badges + Follow button, @username directly underneath */}
        <div className="flex items-start gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onVisitAuthor}
            className="min-w-0 text-left cursor-pointer group"
          >
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[15px] font-bold text-white group-hover:text-[#F5C451] transition-colors truncate max-w-[190px] drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]">
                {authorProfile.displayName}
              </span>
              <StaffRoleBadges
                isAngelAdmin={authorProfile.isAngelAdmin}
                isAngelOfficial={authorProfile.isAngelOfficial}
                isOfficialModerator={authorProfile.isOfficialModerator}
                compact
              />
              {isKycVerified(authorProfile) && (
                <KycVerifiedBadge compact />
              )}
              <VipRibbonBadge
                vipLevel={getEffectiveVipLevel(authorProfile)}
                superVipLevel={getEffectiveSuperVipLevel(authorProfile)}
                size="xs"
              />
            </div>
            <p className="text-xs font-medium text-[#E2D9F8]/95 truncate drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)] mt-0.5">
              @{authorProfile.username}
              <span className="text-[#C8BEE3]/80 font-normal"> · Lv.{authorProfile.level}</span>
            </p>
          </button>

          {!isOwnReel && (
            <button
              type="button"
              onClick={onToggleFollow}
              className={`min-h-[32px] px-3 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0 transition-all cursor-pointer whitespace-nowrap mt-0.5 ${
                followStatus === 'friends'
                  ? 'bg-[#9B5CFF]/35 border border-[#F5C451]/60 text-[#F5C451] backdrop-blur-md'
                  : followStatus === 'following'
                  ? 'bg-black/50 border border-white/25 text-white backdrop-blur-md'
                  : 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] shadow-md hover:brightness-110'
              }`}
            >
              {followStatus === 'friends' ? (
                <>
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Friends</span>
                </>
              ) : followStatus === 'following' ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Following</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Follow</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Video Description */}
        {reel.caption && (
          <button
            type="button"
            onClick={() => setExpandedCaption((prev) => !prev)}
            className="block text-left cursor-pointer"
          >
            <p
              className={`text-xs sm:text-sm text-[#F4F0FC] leading-relaxed drop-shadow ${
                expandedCaption ? '' : 'line-clamp-2'
              }`}
            >
              {reel.caption}
            </p>
          </button>
        )}

        {/* Hashtags */}
        {reel.tags.length > 0 && (
          <p className="text-xs font-semibold text-[#F5C451] flex flex-wrap gap-x-2 gap-y-0.5 drop-shadow">
            {reel.tags.map((tag) => (
              <span key={tag}>#{tag}</span>
            ))}
          </p>
        )}

        {/* Audio / Sound Line (tappable -> Sound Details) */}
        <button
          type="button"
          onClick={onOpenSoundDetails}
          className="flex items-center gap-2 text-xs text-[#E4DCF7] hover:text-[#F5C451] transition-colors max-w-full cursor-pointer"
        >
          <Music2 className="w-3.5 h-3.5 text-[#C084FC] shrink-0" />
          <span className="truncate font-medium">{reel.musicTitle}</span>
        </button>
      </div>

      {/* Ultra-slim Playback Progress Bar */}
      {resolvedMediaType === 'video' && (
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[2.5px] bg-white/15 z-30">
          <div
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
            className="h-full bg-gradient-to-r from-[#9B5CFF] to-[#F5C451] transition-[width] duration-150"
          />
        </div>
      )}
    </section>
  );
};

export const VideoFeedHome: React.FC<VideoFeedHomeProps> = ({
  onVisitProfile,
  onOpenMyProfile,
  onOpenUpload,
  initialReelId,
  onClearInitialReel,
}) => {
  const {
    reels,
    allUsers,
    chats,
    currentUser,
    privateUser,
    firebaseUser,
    sessionMediaMap,
    getFollowStatus,
    toggleFollow,
    toggleLikeReel,
    toggleSaveReel,
    toggleSaveSound,
    reportReel,
    sendGiftToReel,
    incrementReelShare,
    createAppNotification,
    showToast,
  } = useAngelLive();

  const [feedMode, setFeedMode] = useState<'for_you' | 'following'>('for_you');
  const [filterCreator, setFilterCreator] = useState<PublicProfile | null>(null);
  const [hiddenReelIds, setHiddenReelIds] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(false);

  // Modals & sheets
  const [searchOpen, setSearchOpen] = useState(false);
  const [commentsReel, setCommentsReel] = useState<Reel | null>(null);
  const [comments, setComments] = useState<ReelComment[]>([]);
  const [commentInput, setCommentInput] = useState('');

  const [soundModalData, setSoundModalData] = useState<{ title: string; reel: Reel } | null>(null);
  const [shareReel, setShareReel] = useState<Reel | null>(null);
  const [menuReel, setMenuReel] = useState<Reel | null>(null);
  const [reportTargetReel, setReportTargetReel] = useState<Reel | null>(null);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);

  const [giftReel, setGiftReel] = useState<Reel | null>(null);
  const [activeGiftBurst, setActiveGiftBurst] = useState<{
    gift: StoreGiftItem;
    senderName: string;
    replayKey: string;
  } | null>(null);
  const giftBurstTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (giftBurstTimerRef.current) {
        window.clearTimeout(giftBurstTimerRef.current);
      }
    };
  }, []);

  // Android back gesture: close open reel sheets/modals before leaving Home
  useEffect(() => {
    return registerNativeBackHandler(() => {
      if (reportTargetReel) {
        setReportTargetReel(null);
        return true;
      }
      if (menuReel) {
        setMenuReel(null);
        return true;
      }
      if (shareReel) {
        setShareReel(null);
        return true;
      }
      if (soundModalData) {
        setSoundModalData(null);
        return true;
      }
      if (giftReel) {
        setGiftReel(null);
        return true;
      }
      if (commentsReel) {
        setCommentsReel(null);
        return true;
      }
      if (searchOpen) {
        setSearchOpen(false);
        return true;
      }
      if (filterCreator) {
        setFilterCreator(null);
        return true;
      }
      if (feedMode === 'following') {
        setFeedMode('for_you');
        return true;
      }
      return false;
    }, 30);
  }, [
    reportTargetReel,
    menuReel,
    shareReel,
    soundModalData,
    giftReel,
    commentsReel,
    searchOpen,
    filterCreator,
    feedMode,
  ]);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const slideElementsRef = useRef<Map<number, HTMLElement>>(new Map());

  const getTimestampMs = (ts: unknown): number => {
    if (!ts) return 0;
    if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
      return (ts as { toMillis: () => number }).toMillis();
    }
    if (typeof ts === 'number') return ts;
    return 0;
  };

  // Intelligent For You ranking + Following (followed users & mutual friends)
  const visibleReels = useMemo(() => {
    const nonHidden = reels.filter((r) => !hiddenReelIds.includes(r.id));

    if (filterCreator) {
      return nonHidden
        .filter((r) => r.authorId === filterCreator.uid)
        .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
    }

    if (feedMode === 'following') {
      const followedSet = new Set(currentUser.followingIds);
      return nonHidden
        .filter((r) => followedSet.has(r.authorId))
        .sort((a, b) => {
          const aFriend = getFollowStatus(a.authorId) === 'friends' ? 1 : 0;
          const bFriend = getFollowStatus(b.authorId) === 'friends' ? 1 : 0;
          if (aFriend !== bFriend) return bFriend - aFriend;
          return getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt);
        });
    }

    // For You: intelligent recommendation blending engagement, recency, and social affinity
    return [...nonHidden].sort((a, b) => {
      const now = Date.now();
      const score = (r: Reel) => {
        const engagement =
          r.likesCount * 2.5 +
          r.commentsCount * 3.5 +
          r.savesCount * 3 +
          r.sharesCount * 2 +
          r.giftsValue * 0.05;
        const createdMs = getTimestampMs(r.createdAt) || now;
        const ageHours = Math.max(0, (now - createdMs) / 3600000);
        const freshness = Math.max(0, 48 - ageHours) * 1.4;
        const status = getFollowStatus(r.authorId);
        const affinity = status === 'friends' ? 16 : status === 'following' ? 8 : 0;
        const ownRecentBoost = r.authorId === currentUser.uid && ageHours < 1 ? 40 : 0;
        return engagement + freshness + affinity + ownRecentBoost;
      };
      return score(b) - score(a);
    });
  }, [reels, hiddenReelIds, filterCreator, feedMode, currentUser.followingIds, currentUser.uid, allUsers]);

  const registerSlide = useCallback((index: number, el: HTMLElement | null) => {
    if (el) {
      slideElementsRef.current.set(index, el);
    } else {
      slideElementsRef.current.delete(index);
    }
  }, []);

  const scrollToIndex = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(visibleReels.length - 1, idx));
      const el = slideElementsRef.current.get(clamped);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      setActiveIndex(clamped);
    },
    [visibleReels.length]
  );

  const onClearInitialReelRef = useRef(onClearInitialReel);
  onClearInitialReelRef.current = onClearInitialReel;

  // Jump to requested reel (e.g., from Profile or Upload or Sound Details)
  useEffect(() => {
    if (!initialReelId) return;
    setFilterCreator((prev) => (prev === null ? prev : null));
    setFeedMode((prev) => (prev === 'for_you' ? prev : 'for_you'));
    const idx = visibleReels.findIndex((r) => r.id === initialReelId);
    if (idx >= 0) {
      window.setTimeout(() => scrollToIndex(idx), 60);
      onClearInitialReelRef.current?.();
    }
  }, [initialReelId, visibleReels, scrollToIndex]);

  // Observe which vertical video slide is currently snapped in viewport
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || visibleReels.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idx = Number((entry.target as HTMLElement).dataset.index);
            if (!Number.isNaN(idx)) {
              setActiveIndex(idx);
            }
          }
        });
      },
      { root: container, threshold: 0.6 }
    );

    slideElementsRef.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [visibleReels]);

  // Keyboard navigation on desktop (ArrowUp / ArrowDown)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        searchOpen ||
        commentsReel ||
        soundModalData ||
        shareReel ||
        menuReel ||
        reportTargetReel ||
        giftReel
      ) {
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeIndex,
    scrollToIndex,
    searchOpen,
    commentsReel,
    soundModalData,
    shareReel,
    menuReel,
    reportTargetReel,
    giftReel,
  ]);

  // Live comments listener when comments drawer is open
  useEffect(() => {
    if (!commentsReel || !firebaseUser) {
      setComments([]);
      return;
    }
    const path = `reels/${commentsReel.id}/comments`;
    const q = query(
      collection(db, 'reels', commentsReel.id, 'comments'),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setComments(snap.docs.map((d) => d.data() as ReelComment));
      },
      (err) => {
        if (!isOfflineError(err)) {
          handleFirestoreError(err, OperationType.LIST, path);
        }
      }
    );
    return () => unsub();
  }, [commentsReel?.id, firebaseUser?.uid]);

  const resolveAuthorProfile = (reel: Reel): PublicProfile => {
    const found = allUsers.find((u) => u.uid === reel.authorId);
    if (found) return found;
    return {
      uid: reel.authorId,
      displayName: reel.authorName,
      username: (reel.authorName || 'angel_user').toLowerCase().replace(/[^a-z0-9_.]/g, '_'),
      angelId: 'ANGEL-HOST',
      avatarUrl: reel.authorAvatar,
      bio: '',
      country: '',
      visibility: 'public',
      onboardingCompleted: true,
      termsAccepted: true,
      level: 1,
      xp: 0,
      vipLevel: reel.authorVip || 0,
      activeFrameId: '',
      activeTagId: '',
      badges: [],
      agencyId: '',
      agencyName: '',
      cpPartnerId: '',
      cpPartnerName: '',
      cpPartnerAvatar: '',
      cpLevel: 0,
      followersCount: 0,
      followingCount: 0,
      charmPoints: 0,
      followingIds: [],
      blockedIds: [],
    };
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentsReel) return;
    const text = clampString(commentInput, 300);
    if (!text) return;
    setCommentInput('');

    const cid = sanitizeId(`cmt_${Date.now()}`);
    if (firebaseUser) {
      try {
        await setDoc(doc(db, 'reels', commentsReel.id, 'comments', cid), {
          id: cid,
          reelId: commentsReel.id,
          authorId: currentUser.uid,
          authorName: currentUser.displayName,
          authorAvatar: toCompactAvatarUrl(currentUser.avatarUrl),
          text,
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'reels', commentsReel.id), {
          commentsCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        if (commentsReel.authorId && commentsReel.authorId !== currentUser.uid) {
          void createAppNotification({
            recipientUid: commentsReel.authorId,
            type: 'reel_comment',
            title: 'New Comment on Your Video',
            body: `${currentUser.displayName}: ${text}`,
            targetId: commentsReel.id,
            targetRoute: 'reel',
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `reels/${commentsReel.id}/comments/${cid}`);
      }
    }
  };

  const handleNativeOrSheetShare = async (reel: Reel) => {
    const shareUrl = `${window.location.origin}/?video=${encodeURIComponent(reel.id)}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${reel.authorName} on Angel Live`,
          text: reel.caption,
          url: shareUrl,
        });
        await incrementReelShare(reel);
        return;
      } catch {
        // User cancelled native share or unavailable inside iframe -> fall back to Angel Live Share Sheet
      }
    }
    setShareReel(reel);
  };

  const handleShareToChat = async (chatId: string, reel: Reel) => {
    const msgId = sanitizeId(`msg_${Date.now()}`);
    const shareUrl = `${window.location.origin}/?video=${encodeURIComponent(reel.id)}`;
    try {
      await setDoc(doc(db, 'chats', chatId, 'messages', msgId), {
        id: msgId,
        chatId,
        senderId: currentUser.uid,
        senderName: currentUser.displayName,
        senderAvatar: toCompactAvatarUrl(currentUser.avatarUrl),
        type: 'link',
        text: `Shared a video by ${reel.authorName}: ${clampString(reel.caption, 120)}`,
        mediaUrl: '',
        voiceDuration: 0,
        linkUrl: clampString(shareUrl, 500),
        replyToId: '',
        replyToSender: '',
        replyToText: '',
        mentions: [],
        edited: false,
        deleted: false,
        seenBy: [currentUser.uid],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'chats', chatId), {
        lastMessageText: `Shared a video by ${reel.authorName}`,
        lastSenderId: currentUser.uid,
        seenBy: [currentUser.uid],
        lastMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await incrementReelShare(reel);
      setShareReel(null);
      showToast('Video shared to chat', 'gold');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `chats/${chatId}/messages/${msgId}`);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTargetReel || reporting) return;
    setReporting(true);
    try {
      await reportReel(reportTargetReel.id, reportReason, reportDetails);
      setHiddenReelIds((prev) => [...prev, reportTargetReel.id]);
      setReportTargetReel(null);
      setReportDetails('');
    } finally {
      setReporting(false);
    }
  };

  const handleSendReelGift = async (gift: StoreGiftItem) => {
    if (!giftReel) return;
    const targetReel = giftReel;
    setGiftReel(null);
    const ok = await sendGiftToReel(targetReel, gift);
    if (!ok) return;
    if (giftBurstTimerRef.current) {
      window.clearTimeout(giftBurstTimerRef.current);
    }
    setActiveGiftBurst({
      gift,
      senderName: currentUser.displayName,
      replayKey: `reel_${gift.id}_${Date.now()}`,
    });
    const durSec = gift.animationUrl
      ? Math.max(1, Math.min(10, Number(gift.animationDurationSec ?? 5)))
      : 3;
    giftBurstTimerRef.current = window.setTimeout(() => {
      setActiveGiftBurst(null);
      giftBurstTimerRef.current = null;
    }, durSec * 1000);
  };

  const liveCommentsReel = commentsReel
    ? reels.find((r) => r.id === commentsReel.id) || commentsReel
    : null;

  return (
    <div className="relative w-full h-[calc(100dvh-64px)] lg:h-screen bg-[#080510] flex items-center justify-center overflow-hidden">
      <GiftBurstOverlay activeGift={activeGiftBurst} />

      {/* Full-Screen Mobile / Centered Cinematic Desktop Feed Frame */}
      <div className="relative w-full h-full lg:max-w-[460px] lg:h-[calc(100dvh-32px)] lg:rounded-3xl lg:border lg:border-white/10 lg:shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden bg-[#080510]">
        {/* Top Floating Navigation: Profile (mobile) | Following / For You | Mute & Search */}
        <header className="absolute top-0 left-0 right-0 z-30 px-3.5 pt-3 pb-4 flex items-center justify-between gap-2 pointer-events-none">
          {/* Left: Quick Profile access on mobile (preserves Profile & Settings seamlessly) */}
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={onOpenMyProfile}
              aria-label="Open your profile"
              className="lg:hidden min-h-[42px] min-w-[42px] rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/15 flex items-center justify-center p-0.5 cursor-pointer"
            >
              <AngelAvatar
                src={currentUser.avatarUrl}
                name={currentUser.displayName || 'Me'}
                size="xs"
                frameId={currentUser.activeFrameId}
              />
            </button>
            <button
              type="button"
              onClick={() => setIsMuted((prev) => !prev)}
              aria-label={isMuted ? 'Unmute video audio' : 'Mute video audio'}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/10 text-white flex items-center justify-center cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-[#F5C451]" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          {/* Center: Following | For You */}
          <nav
            aria-label="Feed tabs"
            className="flex items-center gap-5 text-sm font-bold pointer-events-auto"
          >
            <button
              type="button"
              onClick={() => {
                setFilterCreator(null);
                setFeedMode('following');
                setActiveIndex(0);
                scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`min-h-[40px] py-1.5 relative transition-colors cursor-pointer whitespace-nowrap drop-shadow ${
                feedMode === 'following' && !filterCreator
                  ? 'text-white'
                  : 'text-white/60 hover:text-white/90'
              }`}
            >
              Following
              {feedMode === 'following' && !filterCreator && (
                <span className="absolute left-1/2 -translate-x-1/2 bottom-0.5 w-7 h-0.5 rounded-full bg-[#F5C451]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setFilterCreator(null);
                setFeedMode('for_you');
                setActiveIndex(0);
                scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`min-h-[40px] py-1.5 relative transition-colors cursor-pointer whitespace-nowrap drop-shadow ${
                feedMode === 'for_you' && !filterCreator
                  ? 'text-white'
                  : 'text-white/60 hover:text-white/90'
              }`}
            >
              For You
              {feedMode === 'for_you' && !filterCreator && (
                <span className="absolute left-1/2 -translate-x-1/2 bottom-0.5 w-7 h-0.5 rounded-full bg-[#F5C451]" />
              )}
            </button>
          </nav>

          {/* Right: Dedicated User Search Icon */}
          <div className="pointer-events-auto">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search Angel Live users"
              className="min-h-[42px] min-w-[42px] rounded-xl bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/10 text-white flex items-center justify-center cursor-pointer"
            >
              <Search className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Active Creator Filter Strip (when browsing a specific user's videos from Search) */}
        {filterCreator && (
          <div className="absolute top-16 left-4 right-4 z-30 flex items-center justify-between px-3.5 py-2 rounded-xl bg-[#151024]/92 border border-[#F5C451]/45 backdrop-blur-md text-xs text-white">
            <span className="truncate">
              Videos by <strong className="text-[#F5C451]">@{filterCreator.username}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setFilterCreator(null);
                setActiveIndex(0);
              }}
              className="text-[#F5C451] font-bold ml-3 cursor-pointer shrink-0"
            >
              Show All
            </button>
          </div>
        )}

        {/* Vertical Swipe Video Feed Container */}
        {visibleReels.length > 0 ? (
          <div
            ref={scrollContainerRef}
            className="w-full h-full overflow-y-scroll snap-y snap-mandatory scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {visibleReels.map((reel, idx) => {
              const authorProfile = resolveAuthorProfile(reel);
              const localMedia = sessionMediaMap[reel.id];
              const resolvedMediaUrl = resolveServerMediaUrl(localMedia?.url || reel.mediaUrl);
              const resolvedMediaType: 'video' | 'image' =
                localMedia?.mediaType ||
                (isVideoMediaUrl(resolvedMediaUrl) ? 'video' : reel.mediaType);
              const isLiked = privateUser.likedReelIds.includes(reel.id);
              const isSaved = privateUser.savedReelIds.includes(reel.id);
              const isSoundSaved = (privateUser.savedSounds || []).includes(reel.musicTitle);
              const isOwnReel = reel.authorId === currentUser.uid;
              const followStatus = getFollowStatus(reel.authorId);

              return (
                <VideoSlide
                  key={reel.id}
                  reel={reel}
                  index={idx}
                  isActive={idx === activeIndex}
                  isAdjacent={Math.abs(idx - activeIndex) <= 1}
                  isMuted={isMuted}
                  authorProfile={authorProfile}
                  followStatus={followStatus}
                  isOwnReel={isOwnReel}
                  isLiked={isLiked}
                  isSaved={isSaved}
                  isSoundSaved={isSoundSaved}
                  resolvedMediaUrl={resolvedMediaUrl}
                  resolvedMediaType={resolvedMediaType}
                  onToggleLike={() => void toggleLikeReel(reel)}
                  onOpenComments={() => setCommentsReel(reel)}
                  onToggleSave={() => void toggleSaveReel(reel)}
                  onToggleSaveSound={() => void toggleSaveSound(reel.musicTitle)}
                  onOpenShare={() => void handleNativeOrSheetShare(reel)}
                  onOpenMenu={() => setMenuReel(reel)}
                  onOpenSoundDetails={() => setSoundModalData({ title: reel.musicTitle, reel })}
                  onToggleFollow={() => void toggleFollow(reel.authorId)}
                  onVisitAuthor={() => onVisitProfile(authorProfile)}
                  onRegisterSlide={registerSlide}
                />
              );
            })}
          </div>
        ) : (
          /* Clean Empty State for Following or Empty Feed */
          <div className="w-full h-full flex flex-col items-center justify-center px-8 text-center space-y-4 bg-[radial-gradient(circle_at_50%_38%,rgba(155,92,255,0.2),rgba(8,5,16,1)_68%)]">
            <div className="w-16 h-16 rounded-2xl bg-[#17112B] border border-[#F5C451]/35 flex items-center justify-center text-[#F5C451]">
              <Play className="w-7 h-7" />
            </div>
            <div className="space-y-1.5 max-w-xs">
              <h2 className="font-display text-xl font-bold text-white">
                {feedMode === 'following'
                  ? 'No videos from followed users yet'
                  : 'No videos posted yet'}
              </h2>
              <p className="text-xs text-[#B8AED1] leading-relaxed">
                {feedMode === 'following'
                  ? 'Search and follow creators or friends to see their latest short videos here.'
                  : 'Tap the central + button to upload the very first short video on Angel Live.'}
              </p>
            </div>
            <div className="flex items-center gap-2.5 pt-1">
              {feedMode === 'following' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setSearchOpen(true)}
                    className="min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Search className="w-4 h-4" />
                    Find Users
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedMode('for_you')}
                    className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/16 text-white text-xs font-semibold cursor-pointer"
                  >
                    For You
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenUpload()}
                  className="min-h-[46px] px-6 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Upload First Video
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Desktop Up / Down Quick Stepper Controls (outside the 9:16 stage so video stays clean) */}
      {visibleReels.length > 1 && (
        <div className="hidden lg:flex flex-col gap-3 ml-5">
          <button
            type="button"
            disabled={activeIndex === 0}
            onClick={() => scrollToIndex(activeIndex - 1)}
            aria-label="Previous video"
            className="w-11 h-11 rounded-full bg-[#151024] hover:bg-[#221A3A] border border-white/10 disabled:opacity-35 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <span className="text-[11px] font-mono-num text-[#9B8FC0] text-center">
            {activeIndex + 1}/{visibleReels.length}
          </span>
          <button
            type="button"
            disabled={activeIndex >= visibleReels.length - 1}
            onClick={() => scrollToIndex(activeIndex + 1)}
            aria-label="Next video"
            className="w-11 h-11 rounded-full bg-[#151024] hover:bg-[#221A3A] border border-white/10 disabled:opacity-35 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Dedicated User Search Screen */}
      <UserSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectUser={onVisitProfile}
        mode="reels"
        onFilterReelsByUser={(creator) => {
          setFilterCreator(creator);
          setActiveIndex(0);
          scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Dedicated Sound Details Screen */}
      <SoundDetailsModal
        soundTitle={soundModalData?.title || null}
        sourceReel={soundModalData?.reel || null}
        onClose={() => setSoundModalData(null)}
        onSelectReel={(selected) => {
          setFilterCreator(null);
          setFeedMode('for_you');
          const idx = visibleReels.findIndex((r) => r.id === selected.id);
          if (idx >= 0) {
            window.setTimeout(() => scrollToIndex(idx), 50);
          }
        }}
        onUseSound={(soundTitle) => onOpenUpload(soundTitle)}
        onVisitProfile={onVisitProfile}
      />

      {/* Live Comments Bottom Sheet */}
      {liveCommentsReel && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setCommentsReel(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[75vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 overflow-hidden"
          >
            <div className="p-4 border-b border-white/8 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Comments ({formatCompactNumber(liveCommentsReel.commentsCount)})
              </h3>
              <button
                type="button"
                onClick={() => setCommentsReel(null)}
                aria-label="Close comments"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 flex items-center justify-center text-[#B8AED1] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {comments.map((c) => {
                const commenterProfile =
                  allUsers.find((u) => u.uid === c.authorId) ||
                  (c.authorId === currentUser.uid ? currentUser : null);
                return (
                  <div key={c.id} className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (commenterProfile) {
                          setCommentsReel(null);
                          if (commenterProfile.uid === currentUser.uid) {
                            onOpenMyProfile();
                          } else {
                            onVisitProfile(commenterProfile);
                          }
                        }
                      }}
                      className="shrink-0 cursor-pointer"
                    >
                      <AngelAvatar
                        src={commenterProfile?.avatarUrl || c.authorAvatar}
                        name={commenterProfile?.displayName || c.authorName}
                        size="xs"
                      />
                    </button>
                    <div className="min-w-0 flex-1 rounded-2xl bg-white/[0.04] px-3 py-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            if (commenterProfile) {
                              setCommentsReel(null);
                              if (commenterProfile.uid === currentUser.uid) {
                                onOpenMyProfile();
                              } else {
                                onVisitProfile(commenterProfile);
                              }
                            }
                          }}
                          className="text-xs font-semibold text-[#F5C451] hover:underline cursor-pointer truncate max-w-[160px]"
                        >
                          {commenterProfile?.displayName || c.authorName}
                        </button>
                        {commenterProfile && (
                          <StaffRoleBadges
                            isAngelAdmin={commenterProfile.isAngelAdmin}
                            isAngelOfficial={commenterProfile.isAngelOfficial}
                            isOfficialModerator={commenterProfile.isOfficialModerator}
                            compact
                          />
                        )}
                      </div>
                      <p className="text-xs text-[#E8E2F8] mt-0.5 leading-relaxed">{c.text}</p>
                    </div>
                  </div>
                );
              })}
              {comments.length === 0 && (
                <p className="text-center text-xs text-[#9B8FC0] py-8">
                  Be the first to comment on this video.
                </p>
              )}
            </div>

            <form
              onSubmit={handlePostComment}
              className="p-3 border-t border-white/8 flex items-center gap-2"
            >
              <input
                type="text"
                maxLength={300}
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="Add a comment..."
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#0B0814] border border-white/10 text-xs text-white focus:outline-none focus:border-[#F5C451]"
              />
              <button
                type="submit"
                aria-label="Send comment"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F5C451] text-[#140D04] flex items-center justify-center cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Share Sheet (Send to Chat or Copy Link) */}
      {shareReel && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShareReel(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">Share Video</h3>
              <button
                type="button"
                onClick={() => setShareReel(null)}
                aria-label="Close share sheet"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 flex items-center justify-center text-[#B8AED1] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {chats.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#9B8FC0]">Send to Angel Live Chat</p>
                <div className="flex items-center gap-3 overflow-x-auto pb-1">
                  {chats.slice(0, 8).map((chat) => (
                    <button
                      key={chat.id}
                      type="button"
                      onClick={() => void handleShareToChat(chat.id, shareReel)}
                      className="flex flex-col items-center gap-1.5 w-16 shrink-0 cursor-pointer group"
                    >
                      <AngelAvatar src={chat.avatarUrl} name={chat.title} size="sm" />
                      <span className="text-[11px] text-[#E0D7F7] group-hover:text-[#F5C451] truncate w-full text-center">
                        {chat.title}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={async () => {
                const url = `${window.location.origin}/?video=${encodeURIComponent(shareReel.id)}`;
                try {
                  await navigator.clipboard.writeText(url);
                } catch {
                  // Clipboard permission fallback
                }
                await incrementReelShare(shareReel);
                setShareReel(null);
              }}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              Copy Video Link
            </button>
          </div>
        </div>
      )}

      {/* Three-Dot Action Menu Sheet */}
      {menuReel && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setMenuReel(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 p-4 space-y-2"
          >
            <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-2 sm:hidden" />

            <button
              type="button"
              onClick={() => {
                const target = menuReel;
                setMenuReel(null);
                setReportTargetReel(target);
              }}
              className="w-full min-h-[46px] px-4 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 text-sm font-semibold flex items-center gap-3 cursor-pointer"
            >
              <Flag className="w-4 h-4" />
              Report Video
            </button>

            <button
              type="button"
              onClick={() => {
                const target = menuReel;
                setMenuReel(null);
                setGiftReel(target);
              }}
              className="w-full min-h-[46px] px-4 rounded-xl bg-white/5 hover:bg-white/10 text-[#F5C451] text-sm font-semibold flex items-center gap-3 cursor-pointer"
            >
              <Gift className="w-4 h-4" />
              Send Royal Gift
            </button>

            <button
              type="button"
              onClick={() => {
                setHiddenReelIds((prev) => [...prev, menuReel.id]);
                setMenuReel(null);
                showToast('We will show fewer videos like this', 'info');
              }}
              className="w-full min-h-[46px] px-4 rounded-xl bg-white/5 hover:bg-white/10 text-[#E0D7F7] text-sm font-semibold flex items-center gap-3 cursor-pointer"
            >
              <EyeOff className="w-4 h-4" />
              Not Interested
            </button>

            <button
              type="button"
              onClick={() => setMenuReel(null)}
              className="w-full min-h-[44px] px-4 rounded-xl text-xs font-semibold text-[#9B8FC0] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Report Video Modal */}
      {reportTargetReel && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setReportTargetReel(null)}
        >
          <form
            onSubmit={handleSubmitReport}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Flag className="w-4 h-4 text-rose-400" />
                Report Video
              </h3>
              <button
                type="button"
                onClick={() => setReportTargetReel(null)}
                aria-label="Close report dialog"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 flex items-center justify-center text-[#B8AED1] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-[#9B8FC0]">Select a reason for reporting this video:</p>
              {REPORT_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setReportReason(reason)}
                  className={`w-full min-h-[42px] px-3.5 rounded-xl border text-left text-xs font-medium transition-colors cursor-pointer ${
                    reportReason === reason
                      ? 'bg-rose-500/15 border-rose-400/60 text-white'
                      : 'bg-[#0D0918] border-white/8 text-[#C8BEE3] hover:border-white/20'
                  }`}
                >
                  {reason}
                </button>
              ))}
            </div>

            <textarea
              rows={2}
              maxLength={300}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Optional additional details..."
              className="w-full p-3 rounded-xl bg-[#0D0918] border border-white/10 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-rose-400"
            />

            <button
              type="submit"
              disabled={reporting}
              className="w-full min-h-[46px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold disabled:opacity-60 cursor-pointer"
            >
              {reporting ? 'Submitting...' : 'Submit Report'}
            </button>
          </form>
        </div>
      )}

      {/* Gift Tray Modal (Accessible from Three-Dot Menu) */}
      {giftReel && (
        <GiftTrayModal
          open={Boolean(giftReel)}
          onClose={() => setGiftReel(null)}
          coins={privateUser.coins}
          recipientName={giftReel.authorName}
          onSend={(gift) => void handleSendReelGift(gift)}
        />
      )}
    </div>
  );
};
