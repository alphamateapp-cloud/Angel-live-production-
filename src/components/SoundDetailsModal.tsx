import React, { useMemo } from 'react';
import { ArrowLeft, Bookmark, Disc3, Heart, Music2, Play, Plus } from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { formatCompactNumber } from '../data/angelCatalog';
import { AngelAvatar } from './AngelAvatar';
import type { PublicProfile, Reel } from '../types/angel';

interface SoundDetailsModalProps {
  soundTitle: string | null;
  sourceReel: Reel | null;
  onClose: () => void;
  onSelectReel: (reel: Reel) => void;
  onUseSound: (soundTitle: string) => void;
  onVisitProfile: (profile: PublicProfile) => void;
}

export const SoundDetailsModal: React.FC<SoundDetailsModalProps> = ({
  soundTitle,
  sourceReel,
  onClose,
  onSelectReel,
  onUseSound,
  onVisitProfile,
}) => {
  const { reels, allUsers, privateUser, sessionMediaMap, toggleSaveSound } = useAngelLive();

  const matchingReels = useMemo(() => {
    if (!soundTitle) return [];
    const target = soundTitle.trim().toLowerCase();
    return reels.filter((r) => (r.musicTitle || '').trim().toLowerCase() === target);
  }, [reels, soundTitle]);

  if (!soundTitle) return null;

  const isSaved = (privateUser.savedSounds || []).includes(soundTitle);
  const leadReel = sourceReel || matchingReels[0] || null;
  const creatorProfile = leadReel
    ? allUsers.find((u) => u.uid === leadReel.authorId) || null
    : null;
  const creatorName = creatorProfile?.displayName || leadReel?.authorName || 'Angel Live Creator';
  const creatorUsername =
    creatorProfile?.username ||
    (leadReel?.authorName || 'angel_creator').toLowerCase().replace(/\s+/g, '_');
  const artworkUrl = leadReel?.authorAvatar || '';

  return (
    <div className="fixed inset-0 z-50 bg-[#0B0814] sm:bg-black/75 sm:backdrop-blur-md flex items-stretch sm:items-center justify-center sm:p-4">
      <div className="w-full sm:max-w-lg sm:max-h-[88vh] bg-[#0F0B1C] sm:rounded-3xl sm:border sm:border-white/10 flex flex-col overflow-hidden">
        {/* Top Header */}
        <header className="px-4 py-3.5 border-b border-white/8 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to video feed"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/6 hover:bg-white/12 flex items-center justify-center text-white cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <h2 className="font-display text-base font-bold text-white truncate">Sound Details</h2>
          </div>
          <div className="w-11 shrink-0" />
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Hero Sound Card */}
          <div className="flex items-start gap-4">
            <div className="relative w-24 h-24 rounded-full bg-[#17112B] border-2 border-[#F5C451]/60 p-2 shrink-0 flex items-center justify-center shadow-[0_12px_32px_rgba(155,92,255,0.28)]">
              <div className="w-full h-full rounded-full overflow-hidden relative animate-spin-disc">
                {artworkUrl ? (
                  <img
                    src={artworkUrl}
                    alt={soundTitle}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-tr from-[#9B5CFF] to-[#F5C451] flex items-center justify-center">
                    <Disc3 className="w-8 h-8 text-[#0B0814]" />
                  </div>
                )}
                <span className="absolute inset-0 m-auto w-4 h-4 rounded-full bg-[#0F0B1C] border-2 border-[#F5C451]" />
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <h3 className="text-lg font-bold text-white leading-snug break-words">{soundTitle}</h3>

              <button
                type="button"
                onClick={() => {
                  if (creatorProfile) {
                    onClose();
                    onVisitProfile(creatorProfile);
                  }
                }}
                className="flex items-center gap-2 text-left group cursor-pointer"
              >
                <AngelAvatar src={artworkUrl} name={creatorName} size="xs" />
                <span className="text-xs font-semibold text-[#D5CBEB] group-hover:text-[#F5C451] transition-colors truncate">
                  {creatorName} · @{creatorUsername}
                </span>
              </button>

              <p className="text-xs text-[#9B8FC0] font-mono-num">
                {matchingReels.length} {matchingReels.length === 1 ? 'video' : 'videos'} using this
                sound · Original Audio
              </p>
            </div>
          </div>

          {/* Primary Actions: Save Sound & Use Sound */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => void toggleSaveSound(soundTitle)}
              className={`min-h-[46px] px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                isSaved
                  ? 'bg-[#9B5CFF]/25 border border-[#9B5CFF]/55 text-[#F2E9FF]'
                  : 'bg-white/8 hover:bg-white/14 border border-white/10 text-white'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-[#F5C451] text-[#F5C451]' : ''}`} />
              <span>{isSaved ? 'Sound Saved' : 'Save Sound'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onUseSound(soundTitle);
              }}
              className="min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-bold flex items-center justify-center gap-2 hover:brightness-110 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Use This Sound</span>
            </button>
          </div>

          {/* Videos Using This Sound */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Music2 className="w-4 h-4 text-[#F5C451]" />
                Videos with this sound
              </h4>
              <span className="text-xs text-[#9B8FC0] font-mono-num">{matchingReels.length}</span>
            </div>

            {matchingReels.length > 0 ? (
              <div className="grid grid-cols-3 gap-2">
                {matchingReels.map((reel) => {
                  const localMedia = sessionMediaMap[reel.id];
                  const mediaUrl = localMedia?.url || reel.mediaUrl;
                  const mediaType = localMedia?.mediaType || reel.mediaType;
                  return (
                    <button
                      key={reel.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectReel(reel);
                      }}
                      className="relative aspect-[9/14] rounded-xl overflow-hidden bg-[#17112B] border border-white/10 hover:border-[#F5C451]/60 group cursor-pointer"
                    >
                      {mediaType === 'video' ? (
                        <video
                          src={mediaUrl}
                          muted
                          playsInline
                          preload="metadata"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <img
                          src={mediaUrl}
                          alt={reel.caption}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                      <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/50 flex items-center justify-center text-white">
                        <Play className="w-3 h-3 fill-white" />
                      </span>
                      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between text-[11px] font-mono-num text-white">
                        <span className="flex items-center gap-1">
                          <Heart className="w-3 h-3 text-rose-400 fill-rose-400" />
                          {formatCompactNumber(reel.likesCount)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl bg-[#151024] border border-white/8 p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-white">No other videos yet</p>
                <p className="text-xs text-[#9B8FC0]">
                  Be the first to create a video using this sound.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
