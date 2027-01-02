import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { motion } from 'framer-motion';
import {
  Crown,
  Eye,
  Gift,
  Radio,
  Search,
  Swords,
  Users,
  X,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { ASSETS, formatCompactNumber } from '../data/angelCatalog';
import { realtimeSocket, type WsGlobalLinkSummary } from '../services/realtimeSocket';
import {
  buildTopThreeRankMap,
  getRoomEffectiveViewers,
  getRoomTotalGifts,
  sortRoomsByTopCriteria,
} from '../utils/roomRanking';
import { AngelAvatar } from './AngelAvatar';
import { KycVerifiedBadge, StaffRoleBadges } from './VerificationBadges';
import {
  getEffectiveSuperVipLevel,
  getEffectiveVipLevel,
  hasEffectiveBlueTick,
  isKycVerified,
} from '../data/vipCharmSystem';
import type { LiveRoom, PublicProfile } from '../types/angel';

interface HomeTabProps {
  onOpenRoom: (room: LiveRoom) => void;
  onOpenSearch: () => void;
}

type LiveFeedScope = 'for_you' | 'following';
type LiveModeFilter = 'all' | 'solo' | 'pk';

const TOP_BADGE_STYLES: Record<
  1 | 2 | 3,
  { label: string; badgeClass: string; borderClass: string }
> = {
  1: {
    label: 'TOP 1',
    badgeClass:
      'bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#FDE047] text-[#140D04] shadow-[0_4px_14px_rgba(245,196,81,0.45)]',
    borderClass: 'border-[#F5C451]/70 hover:border-[#F5C451]',
  },
  2: {
    label: 'TOP 2',
    badgeClass:
      'bg-gradient-to-r from-[#7C3AED] to-[#C084FC] text-white shadow-[0_4px_14px_rgba(192,132,252,0.4)]',
    borderClass: 'border-[#C084FC]/60 hover:border-[#C084FC]',
  },
  3: {
    label: 'TOP 3',
    badgeClass:
      'bg-gradient-to-r from-amber-700 to-amber-500 text-white shadow-[0_4px_14px_rgba(217,119,6,0.4)]',
    borderClass: 'border-amber-500/55 hover:border-amber-400',
  },
};

export const HomeTab: React.FC<HomeTabProps> = ({
  onOpenRoom,
  onOpenSearch,
}) => {
  const {
    currentUser,
    allUsers,
    rooms,
    createLiveRoom,
  } = useAngelLive();

  // Default to "For You" so all live Solo & PK rooms appear immediately
  const [feedScope, setFeedScope] = useState<LiveFeedScope>('for_you');
  const [modeFilter, setModeFilter] = useState<LiveModeFilter>('all');

  const [goLiveOpen, setGoLiveOpen] = useState(false);
  const [newRoomType, setNewRoomType] = useState<'solo' | 'pk'>('solo');
  const [newRoomTitle, setNewRoomTitle] = useState('');
  const [selectedChallengerId, setSelectedChallengerId] = useState('');
  const [startingLive, setStartingLive] = useState(false);
  const [globalLinks, setGlobalLinks] = useState<WsGlobalLinkSummary[]>(() =>
    realtimeSocket.getGlobalLinks()
  );

  useEffect(() => {
    void realtimeSocket.ensureConnected();
    return realtimeSocket.subscribeGlobalLinks(setGlobalLinks);
  }, []);

  const linkByRoomId = useMemo(() => {
    const map = new Map<string, WsGlobalLinkSummary>();
    for (const link of globalLinks) {
      map.set(link.roomAId, link);
      map.set(link.roomBId, link);
    }
    return map;
  }, [globalLinks]);

  // Only Solo Live and 1v1 PK broadcasts belong to the Live tab (Party is separate)
  const rankedLiveRooms = useMemo(() => {
    const liveOnly = rooms.filter(
      (r) => r.status === 'live' && (r.type === 'solo' || r.type === 'pk')
    );
    return sortRoomsByTopCriteria(liveOnly);
  }, [rooms]);

  // Global Top 1 / Top 2 / Top 3 ranks across all active Live & PK rooms (Viewership + Gifting)
  const topThreeRankMap = useMemo(
    () => buildTopThreeRankMap(rankedLiveRooms),
    [rankedLiveRooms]
  );

  const followingSet = useMemo(
    () => new Set(currentUser.followingIds || []),
    [currentUser.followingIds]
  );

  const visibleLiveRooms = useMemo(() => {
    return rankedLiveRooms.filter((room) => {
      if (modeFilter !== 'all' && room.type !== modeFilter) return false;
      if (feedScope === 'following') {
        return (
          followingSet.has(room.hostId) ||
          (Boolean(room.pkChallengerId) && followingSet.has(room.pkChallengerId))
        );
      }
      return true;
    });
  }, [rankedLiveRooms, modeFilter, feedScope, followingSet]);

  const [extraHostProfiles, setExtraHostProfiles] = useState<Record<string, PublicProfile>>({});
  const fetchedHostUidsRef = useRef<Set<string>>(new Set());

  const userById = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    allUsers.forEach((u) => map.set(u.uid, u));
    Object.values(extraHostProfiles).forEach((u) => map.set(u.uid, u));
    return map;
  }, [allUsers, extraHostProfiles]);

  useEffect(() => {
    const missing = visibleLiveRooms
      .map((r) => r.hostId)
      .filter((uid) => uid && !userById.has(uid) && !fetchedHostUidsRef.current.has(uid));
    if (missing.length === 0) return;
    let cancelled = false;
    missing.slice(0, 15).forEach((uid) => {
      fetchedHostUidsRef.current.add(uid);
      void getDoc(doc(db, 'public_profiles', uid))
        .then((snap) => {
          if (!cancelled && snap.exists()) {
            const p = snap.data() as PublicProfile;
            setExtraHostProfiles((prev) => ({ ...prev, [uid]: p }));
          }
        })
        .catch(() => undefined);
    });
    return () => {
      cancelled = true;
    };
  }, [visibleLiveRooms, userById]);

  const getHostMeta = (room: LiveRoom) => {
    const matched = userById.get(room.hostId);
    const level = matched?.level ?? room.hostLevel ?? 1;
    const vipLevel = getEffectiveVipLevel(matched || { level, vipLevel: 0 });
    const superVipLevel = getEffectiveSuperVipLevel(matched || { level, superVipLevel: 0 });
    return {
      vipLevel,
      superVipLevel,
      level,
      activeFrameId: matched?.activeFrameId ?? '',
      avatarUrl: matched?.avatarUrl || room.hostAvatar,
      displayName: matched?.displayName || room.hostName,
      blueTick: hasEffectiveBlueTick(matched || { level }),
      kycVerified: isKycVerified(matched),
      isAngelAdmin: Boolean(matched?.isAngelAdmin),
      isAngelOfficial: Boolean(matched?.isAngelOfficial),
      isOfficialModerator: Boolean(matched?.isOfficialModerator),
    };
  };

  const handleStartLive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (startingLive) return;
    setStartingLive(true);
    try {
      const challenger = allUsers.find((u) => u.uid === selectedChallengerId) || null;
      const coverMap: Record<'solo' | 'pk', string> = {
        solo: currentUser.avatarUrl || ASSETS.soloSinger,
        pk: currentUser.avatarUrl || ASSETS.pkHost,
      };
      const created = await createLiveRoom({
        title:
          newRoomTitle.trim() ||
          (newRoomType === 'pk'
            ? `${currentUser.displayName} vs ${challenger?.displayName || 'Open PK'} · 1v1 PK`
            : `${currentUser.displayName} Live Stage`),
        type: newRoomType,
        coverUrl: coverMap[newRoomType],
        challenger,
      });
      setNewRoomTitle('');
      setSelectedChallengerId('');
      setGoLiveOpen(false);
      onOpenRoom(created);
    } finally {
      setStartingLive(false);
    }
  };

  return (
    <div className="space-y-7 pb-24 lg:pb-10">
      {/* Focal Hero Banner: Go Live & User Search */}
      <section className="relative rounded-3xl overflow-hidden border border-white/10 bg-[#151024]">
        <img
          src={ASSETS.agencyBanner}
          alt="Angel Live Stage"
          referrerPolicy="no-referrer"
          className="w-full h-52 sm:h-60 object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0814] via-[#0B0814]/65 to-transparent" />

        <div className="absolute inset-0 p-5 sm:p-7 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-[#F5C451] tracking-wide">
              Angel Live Stage · {rankedLiveRooms.length}{' '}
              {rankedLiveRooms.length === 1 ? 'Live Broadcast' : 'Live Broadcasts'}
            </p>
            <button
              type="button"
              onClick={onOpenSearch}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#151024]/85 hover:bg-[#1E1733] border border-white/15 backdrop-blur-md text-xs font-semibold text-white flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Search className="w-4 h-4 text-[#F5C451]" />
              Search Users
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-xl">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
                Solo Live Stages &amp; 1v1 PK Battles
              </h1>
              <p className="mt-1 text-sm text-[#D1C8E6]">
                Go live solo or challenge rival hosts in real-time 1v1 PK battles to reach Top 1.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setGoLiveOpen(true)}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm flex items-center justify-center gap-2 shadow-[0_8px_28px_rgba(245,196,81,0.3)] hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Radio className="w-4 h-4" />
              Go Live Now
            </button>
          </div>
        </div>
      </section>

      {/* Live & PK Now Section (For You / Following + Solo Live / 1v1 PK + Inline Top 1-3 Badges) */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="font-display text-xl font-bold text-white">Live &amp; PK Now</h2>
              <p className="text-xs text-[#9B8FC0]">
                Top 1, Top 2 &amp; Top 3 ranked live by viewership and gifting
              </p>
            </div>

            {/* Primary Feed Switch: For You (Default) & Following */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#151024] border border-white/10">
              {(
                [
                  { id: 'for_you', label: 'For You' },
                  { id: 'following', label: 'Following' },
                ] as const
              ).map((scope) => (
                <button
                  key={scope.id}
                  type="button"
                  onClick={() => setFeedScope(scope.id)}
                  className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    feedScope === scope.id
                      ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] shadow-sm'
                      : 'text-[#B8AED1] hover:text-white'
                  }`}
                >
                  {scope.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mode Filters: All | Solo Live | 1v1 PK (Party separated into Party tab) */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'All Live' },
                  { id: 'solo', label: 'Solo Live' },
                  { id: 'pk', label: '1v1 PK' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setModeFilter(tab.id)}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    modeFilter === tab.id
                      ? 'bg-[#9B5CFF]/25 border-[#C084FC]/60 text-white'
                      : 'bg-[#151024] border-white/8 text-[#B8AED1] hover:text-white hover:border-white/20'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <span className="text-xs font-mono-num text-[#9B8FC0]">
              {visibleLiveRooms.length} Live
            </span>
          </div>
        </div>

        {/* 2-Column Mobile Grid (1-2, 3-4, 5-6...) Expanding to 3-4 Columns on Desktop */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
          {visibleLiveRooms.map((room, idx) => {
            const topRank = topThreeRankMap.get(room.id);
            const rankStyle = topRank ? TOP_BADGE_STYLES[topRank] : null;
            const host = getHostMeta(room);
            const isPk = room.type === 'pk';
            const totalGifts = getRoomTotalGifts(room);
            const viewers = getRoomEffectiveViewers(room);
            const pkTotal = (room.pkHostScore || 0) + (room.pkChallengerScore || 0);
            const hostPkPct =
              pkTotal > 0
                ? Math.min(90, Math.max(10, Math.round(((room.pkHostScore || 0) / pkTotal) * 100)))
                : 50;

            return (
              <motion.article
                key={room.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.04, 0.25), duration: 0.22 }}
                whileHover={{ y: -3 }}
                onClick={() => onOpenRoom(room)}
                className={`group relative rounded-2xl overflow-hidden bg-[#151024] border transition-all cursor-pointer flex flex-col ${
                  rankStyle
                    ? rankStyle.borderClass
                    : 'border-white/10 hover:border-[#F5C451]/45'
                }`}
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#1D1633]">
                  {/* PK Dual Split Portrait vs Solo Full Portrait */}
                  {isPk ? (
                    <div className="relative grid grid-cols-2 w-full h-full">
                      <img
                        src={host.avatarUrl || room.coverUrl || ASSETS.pkHost}
                        alt={host.displayName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {room.pkChallengerAvatar ? (
                        <img
                          src={room.pkChallengerAvatar}
                          alt={room.pkChallengerName || 'PK Challenger'}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 border-l border-[#F5C451]/65"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-b from-[#2A194E] via-[#1B1136] to-[#120B24] border-l border-[#F5C451]/60 flex flex-col items-center justify-center p-2 text-center">
                          <div className="w-10 h-10 rounded-full bg-[#F5C451]/15 border border-[#F5C451]/45 flex items-center justify-center mb-1.5">
                            <Swords className="w-4 h-4 text-[#F5C451]" />
                          </div>
                          <span className="text-[10px] font-bold text-[#F5C451] leading-tight">
                            {room.pkChallengerName || 'Open PK'}
                          </span>
                        </div>
                      )}

                      {/* Center VS Emblem */}
                      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-tr from-[#D99B26] via-[#F43F5E] to-[#9B5CFF] border-2 border-white/85 flex items-center justify-center shadow-lg">
                        <span className="font-display text-[10px] font-black text-white tracking-tight">
                          VS
                        </span>
                      </div>

                      {/* Live PK Score Bar */}
                      {pkTotal > 0 && (
                        <div className="absolute bottom-[68px] left-2.5 right-2.5 h-1.5 rounded-full overflow-hidden bg-black/55 flex">
                          <div
                            style={{ width: `${hostPkPct}%` }}
                            className="h-full bg-gradient-to-r from-[#D99B26] to-[#F5C451]"
                          />
                          <div
                            style={{ width: `${100 - hostPkPct}%` }}
                            className="h-full bg-gradient-to-r from-[#C084FC] to-[#F43F5E]"
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <img
                      src={room.coverUrl || host.avatarUrl || ASSETS.soloSinger}
                      alt={room.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  )}

                  {/* Measured Contrast Scrim */}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B0814] via-[#0B0814]/30 to-black/25" />

                  {/* Top Overlay Row: Inline TOP 1 / TOP 2 / TOP 3 + Solo/1v1 PK Label (Left) & Viewers/Gifts (Right) */}
                  <div className="absolute top-2 left-2 right-2 flex items-start justify-between gap-1.5">
                    <div className="flex flex-col items-start gap-1">
                      {rankStyle && (
                        <span
                          className={`px-2 py-0.5 rounded-md font-display text-[10px] font-extrabold tracking-wide flex items-center gap-1 ${rankStyle.badgeClass}`}
                        >
                          <Crown className="w-3 h-3 shrink-0" />
                          {rankStyle.label}
                        </span>
                      )}

                      {(() => {
                        const activeLink = linkByRoomId.get(room.id);
                        const isLinkedPk = Boolean(activeLink?.pkActive);
                        const isLinkedCoHost = Boolean(activeLink && !activeLink.pkActive);
                        return (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold backdrop-blur-md border flex items-center gap-1 whitespace-nowrap ${
                              isPk || isLinkedPk
                                ? 'bg-rose-950/85 border-rose-400/50 text-rose-200'
                                : isLinkedCoHost
                                ? 'bg-[#3B1D6A]/85 border-[#C084FC]/55 text-[#F1E8FF]'
                                : 'bg-[#0B0814]/80 border-[#F5C451]/35 text-[#F5C451]'
                            }`}
                          >
                            {isPk || isLinkedPk ? (
                              <Swords className="w-2.5 h-2.5 shrink-0" />
                            ) : isLinkedCoHost ? (
                              <Users className="w-2.5 h-2.5 shrink-0" />
                            ) : (
                              <Radio className="w-2.5 h-2.5 shrink-0" />
                            )}
                            {isLinkedPk
                              ? '5m PK Live'
                              : isLinkedCoHost
                              ? '1v1 Co-Host'
                              : isPk
                              ? '1v1 PK'
                              : 'Solo Live'}
                          </span>
                        );
                      })()}
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span className="px-2 py-0.5 rounded-md bg-[#0B0814]/80 backdrop-blur-md text-[10px] font-mono-num font-semibold text-white flex items-center gap-1">
                        <Eye className="w-3 h-3 text-[#C084FC]" />
                        {formatCompactNumber(viewers)}
                      </span>

                      {totalGifts > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-[#0B0814]/80 backdrop-blur-md text-[10px] font-mono-num font-bold text-[#F5C451] flex items-center gap-1">
                          <Gift className="w-2.5 h-2.5 text-[#F5C451]" />
                          {formatCompactNumber(totalGifts)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Bottom Card Info Overlay */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 space-y-1.5">
                    <h3 className="text-xs sm:text-sm font-bold text-white truncate leading-snug drop-shadow">
                      {room.title}
                    </h3>

                    <div className="flex items-center gap-2 min-w-0">
                      <AngelAvatar
                        src={host.avatarUrl}
                        name={host.displayName}
                        size="xs"
                        frameId={host.activeFrameId}
                        showBlueTick={host.blueTick}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-semibold text-white flex items-center gap-1 flex-wrap min-w-0">
                          <span className="truncate max-w-[120px]">
                            {isPk && room.pkChallengerName
                              ? `${host.displayName} vs ${room.pkChallengerName}`
                              : host.displayName}
                          </span>
                          <StaffRoleBadges
                            isAngelAdmin={host.isAngelAdmin}
                            isAngelOfficial={host.isAngelOfficial}
                            isOfficialModerator={host.isOfficialModerator}
                            compact
                          />
                          {host.kycVerified && <KycVerifiedBadge compact />}
                        </div>
                        <p className="text-[10px] text-[#D7CEF0] truncate font-mono-num">
                          Lv.{host.level}
                          {host.superVipLevel > 0 ? (
                            <>
                              {' · '}
                              <span className="text-[#FDE047] font-bold">
                                SVIP {host.superVipLevel}
                              </span>
                            </>
                          ) : host.vipLevel > 0 ? (
                            <>
                              {' · '}
                              <span className="text-[#F5C451] font-semibold">
                                VIP {host.vipLevel}
                              </span>
                            </>
                          ) : null}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.article>
            );
          })}

          {visibleLiveRooms.length === 0 && (
            <div className="col-span-full rounded-3xl bg-[#151024] border border-white/10 p-8 sm:p-10 text-center space-y-3">
              <Radio className="w-10 h-10 text-[#F5C451] mx-auto" />
              <p className="text-base font-semibold text-white">
                {feedScope === 'following'
                  ? 'None of the hosts you follow are live right now'
                  : 'No live broadcasts active right now'}
              </p>
              <p className="text-xs text-[#9B8FC0] max-w-md mx-auto">
                {feedScope === 'following'
                  ? 'Switch back to For You to discover trending Solo Live & 1v1 PK hosts, or go live yourself.'
                  : 'Start the first Solo Live stage or 1v1 PK Battle and claim the Top 1 Broad spot.'}
              </p>
              <div className="flex items-center justify-center gap-2.5 flex-wrap pt-1">
                {feedScope === 'following' && (
                  <button
                    type="button"
                    onClick={() => setFeedScope('for_you')}
                    className="min-h-[42px] px-4 rounded-xl bg-white/8 hover:bg-white/14 text-white text-xs font-bold cursor-pointer"
                  >
                    Browse For You
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setGoLiveOpen(true)}
                  className="min-h-[42px] px-5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5" />
                  Go Live Now
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Go Live Creator Modal (Solo Live & 1v1 PK) */}
      {goLiveOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setGoLiveOpen(false)}
        >
          <form
            onSubmit={handleStartLive}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">Start Live Broadcast</h3>
              <button
                type="button"
                onClick={() => setGoLiveOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 flex items-center justify-center text-[#B8AED1] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { id: 'solo', label: 'Solo Live', sub: 'Single Host Stage', icon: Radio },
                  { id: 'pk', label: '1v1 PK', sub: 'Split-Screen Battle', icon: Swords },
                ] as const
              ).map(({ id, label, sub, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setNewRoomType(id)}
                  className={`min-h-[68px] rounded-2xl border p-3 flex flex-col items-center justify-center gap-1 text-center transition-all cursor-pointer ${
                    newRoomType === id
                      ? 'bg-[#F5C451]/15 border-[#F5C451] text-[#F5C451]'
                      : 'bg-[#0D0918] border-white/10 text-[#B8AED1] hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-xs font-bold">{label}</span>
                  <span className="text-[10px] opacity-80">{sub}</span>
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#C8BEE3]">Broadcast Title</label>
              <input
                type="text"
                maxLength={100}
                value={newRoomTitle}
                onChange={(e) => setNewRoomTitle(e.target.value)}
                placeholder={
                  newRoomType === 'pk'
                    ? 'e.g. Royal 1v1 PK Showdown'
                    : 'e.g. Evening Acoustic Live Stage'
                }
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
              />
            </div>

            {newRoomType === 'pk' && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#C8BEE3]">Select 1v1 PK Opponent</label>
                <select
                  value={selectedChallengerId}
                  onChange={(e) => setSelectedChallengerId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white focus:outline-none focus:border-[#F5C451]"
                >
                  <option value="" className="bg-[#151024]">
                    Open Challenger Seat (Any User)
                  </option>
                  {allUsers
                    .filter((u) => u.uid !== currentUser.uid)
                    .map((u) => (
                      <option key={u.uid} value={u.uid} className="bg-[#151024]">
                        {u.displayName} (Lv.{u.level} · VIP {u.vipLevel})
                      </option>
                    ))}
                </select>
              </div>
            )}

            <button
              type="submit"
              disabled={startingLive}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
            >
              {startingLive
                ? 'Starting Live...'
                : newRoomType === 'pk'
                ? 'Launch 1v1 PK Battle'
                : 'Go Live Now'}
            </button>
          </form>
        </div>
      )}

    </div>
  );
};
