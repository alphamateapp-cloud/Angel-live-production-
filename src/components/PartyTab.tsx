import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { motion } from 'framer-motion';
import {
  Check,
  Crown,
  Eye,
  Gift,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Link2,
  Lock,
  Mic,
  Plus,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { ASSETS, formatCompactNumber, PARTY_COVER_THEMES } from '../data/angelCatalog';
import { uploadMediaToR2 } from '../services/r2Storage';
import {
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

interface PartyTabProps {
  onOpenRoom: (room: LiveRoom) => void;
}

const RANK_STYLES = [
  {
    rank: 1,
    label: '#1',
    border: 'border-[#F5C451]/60 hover:border-[#F5C451]',
    badge: 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]',
    accentText: 'text-[#F5C451]',
  },
  {
    rank: 2,
    label: '#2',
    border: 'border-[#C084FC]/50 hover:border-[#C084FC]',
    badge: 'bg-gradient-to-r from-[#8B5CF6] to-[#C084FC] text-white',
    accentText: 'text-[#D8B4FE]',
  },
  {
    rank: 3,
    label: '#3',
    border: 'border-amber-600/50 hover:border-amber-500',
    badge: 'bg-gradient-to-r from-amber-700 to-amber-500 text-white',
    accentText: 'text-amber-300',
  },
];

export const PartyTab: React.FC<PartyTabProps> = ({ onOpenRoom }) => {
  const {
    rooms,
    allUsers,
    currentUser,
    isSuperAdmin,
    sessionCoverMap,
    createLiveRoom,
    updateRoomCover,
    cancelHostRoomAutoClose,
    clearStuckPartyRooms,
    showToast,
  } = useAngelLive();
  const [clearingStuck, setClearingStuck] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [roomTitle, setRoomTitle] = useState('');
  const [seatCapacity, setSeatCapacity] = useState<8 | 16>(8);
  const [isPrivateParty, setIsPrivateParty] = useState(false);
  const [partyPinCode, setPartyPinCode] = useState('');
  const [coverUrl, setCoverUrl] = useState<string>(PARTY_COVER_THEMES[0].url);
  const [localCoverPreviewUrl, setLocalCoverPreviewUrl] = useState<string>('');
  const [selectedCoverFile, setSelectedCoverFile] = useState<File | null>(null);
  const [customCoverUrl, setCustomCoverUrl] = useState('');
  const [creating, setCreating] = useState(false);
  const customPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const isSixteenUnlocked = currentUser.level >= 15;

  // Strictly enforce ONE active Party Room card per Host, ranked by Viewership + Gifting
  const partyRooms = useMemo(() => {
    const activeParties = rooms.filter((r) => r.type === 'party' && r.status === 'live');
    const byHost = new Map<string, LiveRoom>();
    activeParties.forEach((room) => {
      const existing = byHost.get(room.hostId);
      if (!existing || room.id.localeCompare(existing.id) > 0) {
        byHost.set(room.hostId, room);
      }
    });
    return sortRoomsByTopCriteria(Array.from(byHost.values()));
  }, [rooms]);

  const myActivePartyRoom = useMemo(
    () => partyRooms.find((r) => r.hostId === currentUser.uid) || null,
    [partyRooms, currentUser.uid]
  );

  const handleEnterRoom = (room: LiveRoom) => {
    if (room.hostId === currentUser.uid) {
      cancelHostRoomAutoClose(room.id);
    }
    onOpenRoom(room);
  };

  const handlePrimaryPartyCta = () => {
    if (myActivePartyRoom) {
      cancelHostRoomAutoClose(myActivePartyRoom.id);
      // Enter immediately on tap, then refresh host seat in background
      onOpenRoom(myActivePartyRoom);
      void createLiveRoom({
        title: myActivePartyRoom.title,
        type: 'party',
        coverUrl: myActivePartyRoom.coverUrl || PARTY_COVER_THEMES[0].url,
        seatCapacity: myActivePartyRoom.seatCapacity === 16 ? 16 : 8,
        isPrivate: Boolean(myActivePartyRoom.isPrivate),
        pinCode: myActivePartyRoom.pinCode || '',
      });
      return;
    }
    setCreateOpen(true);
  };

  const topBroads = useMemo(() => partyRooms.slice(0, 3), [partyRooms]);
  const [extraProfiles, setExtraProfiles] = useState<Record<string, PublicProfile>>({});
  const fetchedUidsRef = useRef<Set<string>>(new Set());

  const userById = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    allUsers.forEach((u) => map.set(u.uid, u));
    Object.values(extraProfiles).forEach((u) => map.set(u.uid, u));
    return map;
  }, [allUsers, extraProfiles]);

  // Fetch any host or seated guest profile not yet in allUsers so real uploaded DPs ALWAYS show
  useEffect(() => {
    const missingUids = new Set<string>();
    partyRooms.forEach((r) => {
      if (r.hostId && !userById.has(r.hostId) && !fetchedUidsRef.current.has(r.hostId)) {
        missingUids.add(r.hostId);
      }
      r.seats.slice(0, 5).forEach((s) => {
        if (s.uid && !userById.has(s.uid) && !fetchedUidsRef.current.has(s.uid)) {
          missingUids.add(s.uid);
        }
      });
    });
    if (missingUids.size === 0) return;
    let cancelled = false;
    Array.from(missingUids)
      .slice(0, 20)
      .forEach((uid) => {
        fetchedUidsRef.current.add(uid);
        void getDoc(doc(db, 'public_profiles', uid))
          .then((snap) => {
            if (!cancelled && snap.exists()) {
              const p = snap.data() as PublicProfile;
              setExtraProfiles((prev) => ({ ...prev, [uid]: p }));
            }
          })
          .catch(() => undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [partyRooms, userById]);

  const getHostMeta = (room: LiveRoom) => {
    const matched = userById.get(room.hostId);
    const hostSeat = room.seats.find((s) => s.uid === room.hostId);
    const level = matched?.level ?? room.hostLevel ?? 1;
    const vipLevel = getEffectiveVipLevel(
      matched || { level, vipLevel: hostSeat?.vipLevel ?? 0 }
    );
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

  const handleApplyCoverUrl = (value: string) => {
    setCustomCoverUrl(value);
    const trimmed = value.trim();
    if (/^https?:\/\/.+/i.test(trimmed)) {
      setLocalCoverPreviewUrl('');
      setSelectedCoverFile(null);
      setCoverUrl(trimmed);
    }
  };

  const handleCustomPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setSelectedCoverFile(file);
    setLocalCoverPreviewUrl(objectUrl);
    setCustomCoverUrl('');
    e.target.value = '';
  };

  const handleCreateParty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    const pendingCoverFile = selectedCoverFile;
    const pendingPreviewUrl = localCoverPreviewUrl || undefined;
    const initialCoverUrl = coverUrl || PARTY_COVER_THEMES[0].url;
    const targetTitle = roomTitle.trim() || `${currentUser.displayName}'s Royal Party Room`;
    const targetCapacity = seatCapacity === 16 && isSixteenUnlocked ? 16 : 8;
    const cleanPin = isPrivateParty ? partyPinCode.replace(/\D/g, '').slice(0, 6) : '';

    if (isPrivateParty && cleanPin.length < 4) {
      setCreating(false);
      showToast('Enter a 4 to 6 digit PIN code for your Private Party', 'error');
      return;
    }

    try {
      const created = await createLiveRoom({
        title: targetTitle,
        type: 'party',
        coverUrl: initialCoverUrl,
        seatCapacity: targetCapacity,
        localCoverPreviewUrl: pendingPreviewUrl,
        isPrivate: isPrivateParty,
        pinCode: cleanPin,
      });

      setRoomTitle('');
      setSeatCapacity(8);
      setIsPrivateParty(false);
      setPartyPinCode('');
      setCustomCoverUrl('');
      setLocalCoverPreviewUrl('');
      setSelectedCoverFile(null);
      setCoverUrl(PARTY_COVER_THEMES[0].url);
      setCreateOpen(false);
      // Enter the room immediately without waiting for any cover upload
      onOpenRoom(created);

      // Upload custom cover photo to Cloudflare R2 in the background after entering room
      if (pendingCoverFile && created?.id) {
        void uploadMediaToR2(pendingCoverFile, 'covers')
          .then((r2Res) => {
            if (r2Res.uploaded && r2Res.publicUrl) {
              void updateRoomCover(created.id, r2Res.publicUrl);
            }
          })
          .catch(() => {
            // Keep local preview / preset cover silently if R2 is unavailable
          });
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-10">
      {/* Top Header Banner Card (Preserved with "Create Party Room" CTA) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-3xl bg-gradient-to-r from-[#1E1436] via-[#171129] to-[#23153C] border border-white/10 p-5 sm:p-6">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#F5C451]">
            Angel Live Party Lounges · {partyRooms.length}{' '}
            {partyRooms.length === 1 ? 'Room' : 'Rooms'} Open
          </p>
          <h1 className="font-display text-2xl font-bold text-white">
            Multi-Seat VIP Voice &amp; Party Rooms
          </h1>
          <p className="text-sm text-[#B8AED1]">
            Join any live party room, see seated hosts and viewers, or open your own room.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {isSuperAdmin && (
            <button
              type="button"
              disabled={clearingStuck}
              onClick={async () => {
                if (clearingStuck) return;
                setClearingStuck(true);
                try {
                  await clearStuckPartyRooms(true);
                } finally {
                  setClearingStuck(false);
                }
              }}
              className="min-h-[46px] px-4 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-400/45 text-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" />
              {clearingStuck ? 'Clearing...' : 'Clear Stuck'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handlePrimaryPartyCta()}
            className="min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-sm flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(245,196,81,0.28)] hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {myActivePartyRoom ? 'Enter My Party Room' : 'Create Party Room'}
          </button>
        </div>
      </div>

      {/* Top Broads Section (#1, #2, #3 Ranked by Viewership + Gifting) */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#F5C451]" />
            <h2 className="font-display text-lg sm:text-xl font-bold text-white">Top Broads</h2>
          </div>
          <span className="text-xs text-[#9B8FC0]">Top 3 by Viewers &amp; Gifts</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {RANK_STYLES.map((slot, index) => {
            const room = topBroads[index];
            if (!room) {
              return (
                <button
                  key={slot.rank}
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="rounded-2xl bg-[#151024]/80 border border-dashed border-white/12 hover:border-[#F5C451]/45 p-4 flex items-center gap-3.5 text-left transition-colors cursor-pointer"
                >
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center font-display text-sm font-bold shrink-0 ${slot.badge}`}
                  >
                    {slot.label}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-white truncate">
                      Top {slot.rank} Broad Spot
                    </p>
                    <p className="text-xs text-[#9B8FC0] truncate">
                      Create a Party Room to rank {slot.label}
                    </p>
                  </div>
                </button>
              );
            }

            const host = getHostMeta(room);
            const totalGifts = getRoomTotalGifts(room);
            const viewers = getRoomEffectiveViewers(room);

            return (
              <motion.article
                key={room.id}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.18 }}
                onClick={() => handleEnterRoom(room)}
                className={`group relative rounded-2xl overflow-hidden bg-[#151024] border ${slot.border} transition-colors cursor-pointer`}
              >
                <div className="relative h-32 w-full overflow-hidden">
                  <img
                    src={sessionCoverMap[room.id] || room.coverUrl || ASSETS.coverRoyalPalace}
                    alt={room.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D0918] via-[#0D0918]/55 to-black/20" />

                  {/* Rank + Viewership & Gifts */}
                  <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2.5 py-1 rounded-lg font-display text-xs font-bold flex items-center gap-1 shadow-md ${slot.badge}`}
                      >
                        <Crown className="w-3.5 h-3.5" />
                        {slot.label}
                      </span>
                      {room.isPrivate && room.pinCode && (
                        <span className="px-2 py-1 rounded-lg bg-[#1A102B]/85 backdrop-blur-md border border-[#F5C451]/45 text-[10px] font-bold text-[#F5C451] flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          Private
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {totalGifts > 0 && (
                        <span className="px-2 py-1 rounded-lg bg-black/65 backdrop-blur-md text-[11px] font-mono-num font-bold text-[#F5C451] flex items-center gap-1">
                          <Gift className="w-3 h-3 text-[#F5C451]" />
                          {formatCompactNumber(totalGifts)}
                        </span>
                      )}
                      <span className="px-2 py-1 rounded-lg bg-black/65 backdrop-blur-md text-[11px] font-mono-num text-white flex items-center gap-1">
                        <Eye className="w-3 h-3 text-[#C084FC]" />
                        {formatCompactNumber(viewers)}
                      </span>
                    </div>
                  </div>

                  {/* Host & Room Info */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center gap-2.5">
                    <AngelAvatar
                      src={host.avatarUrl}
                      name={host.displayName}
                      size="sm"
                      frameId={host.activeFrameId}
                      showBlueTick={host.blueTick}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold text-white truncate">{room.title}</h3>
                      <p className="text-[11px] text-[#D7CEF0] truncate font-mono-num flex items-center gap-1">
                        <span className="truncate">{host.displayName}</span>
                        {host.kycVerified && <KycVerifiedBadge compact />}
                        <span>· Lv.{host.level}</span>
                        {host.superVipLevel > 0 ? (
                          <span className="text-[#FDE047] font-bold">
                            · SVIP {host.superVipLevel}
                          </span>
                        ) : host.vipLevel > 0 ? (
                          <span className={slot.accentText}>· VIP {host.vipLevel}</span>
                        ) : null}
                      </p>
                    </div>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      </section>

      {/* All Active Party Room Cards — 2 Cards Side-by-Side on Mobile (1-2, 3-4, 5-6...) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white">
              Live Party Rooms
            </h2>
            <p className="text-xs text-[#9B8FC0]">
              Tap any room card to enter and join the live voice party
            </p>
          </div>
          <span className="text-xs font-mono-num text-[#F5C451]">
            {partyRooms.length} Active
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
          {partyRooms.map((room, idx) => {
            const host = getHostMeta(room);
            const guestCapacity = room.seatCapacity === 16 ? 16 : 8;
            const totalSeatSlots = guestCapacity + 2;
            const viewers = getRoomEffectiveViewers(room);
            const totalGifts = getRoomTotalGifts(room);

            return (
              <motion.article
                key={room.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.04, 0.25), duration: 0.24 }}
                whileHover={{ y: -3 }}
                onClick={() => handleEnterRoom(room)}
                className="group relative rounded-2xl overflow-hidden bg-[#151024] border border-white/10 hover:border-[#F5C451]/50 transition-all cursor-pointer flex flex-col"
              >
                {/* Cover Image Backdrop + Viewership + Host Info */}
                <div className="relative aspect-[4/5] sm:h-48 sm:aspect-auto w-full overflow-hidden">
                  <img
                    src={sessionCoverMap[room.id] || room.coverUrl || ASSETS.coverRoyalPalace}
                    alt={room.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#151024] via-[#151024]/45 to-black/25" />

                  {/* Top Row: Live Voice Indicator & Total Viewership / Gifts */}
                  <div className="absolute top-2 left-2 right-2 flex items-start justify-between gap-1.5">
                    <div className="flex flex-col items-start gap-1">
                      <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#0B0814]/80 backdrop-blur-md border border-[#9B5CFF]/35">
                        <div className="flex items-end gap-[2px] h-3" aria-hidden="true">
                          <span className="w-[2.5px] h-full bg-[#F5C451] rounded-full animate-audio-bar" />
                          <span
                            style={{ animationDelay: '0.2s' }}
                            className="w-[2.5px] h-full bg-[#C084FC] rounded-full animate-audio-bar"
                          />
                          <span
                            style={{ animationDelay: '0.45s' }}
                            className="w-[2.5px] h-full bg-[#F5C451] rounded-full animate-audio-bar"
                          />
                        </div>
                        <span className="text-[10px] font-bold text-white whitespace-nowrap">
                          VIP+{guestCapacity}
                        </span>
                      </div>
                      {room.isPrivate && room.pinCode && (
                        <span className="px-2 py-0.5 rounded-lg bg-[#1A102B]/85 backdrop-blur-md border border-[#F5C451]/45 text-[9.5px] font-bold text-[#F5C451] flex items-center gap-1">
                          <Lock className="w-2.5 h-2.5" />
                          Private
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <div
                        title={`${viewers} total people in this room`}
                        className="px-2 py-0.5 rounded-lg bg-[#0B0814]/80 backdrop-blur-md border border-white/10 text-[10px] font-mono-num text-white flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3 text-[#C084FC]" />
                        <span>{formatCompactNumber(viewers)}</span>
                      </div>

                      {totalGifts > 0 && (
                        <div className="px-2 py-0.5 rounded-lg bg-[#0B0814]/80 backdrop-blur-md text-[10px] font-mono-num font-bold text-[#F5C451] flex items-center gap-1">
                          <Gift className="w-2.5 h-2.5 text-[#F5C451]" />
                          <span>{formatCompactNumber(totalGifts)}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Bottom Cover Row: Host DP, Room Name, Host Name, Level & VIP */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 space-y-1.5">
                    <h3 className="text-xs sm:text-sm font-bold text-white truncate drop-shadow">
                      {room.title}
                    </h3>
                    <div className="flex items-center gap-2 min-w-0">
                      <AngelAvatar
                        src={host.avatarUrl}
                        name={host.displayName}
                        size="xs"
                        frameId={host.activeFrameId}
                        showCrown={host.vipLevel > 0 || host.superVipLevel > 0}
                        showBlueTick={host.blueTick}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-semibold text-white flex items-center gap-1 flex-wrap min-w-0">
                          <span className="truncate max-w-[115px]">{host.displayName}</span>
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

                {/* Compact Seated Mini DPs + Seat Summary Footer */}
                <div className="px-2.5 py-2.5 sm:px-3 sm:py-3 flex items-center justify-between gap-2 border-t border-white/8 bg-[#130E21]">
                  <div className="flex -space-x-1.5 shrink-0">
                    {room.seats.slice(0, 4).map((seat) => {
                      const seatProfile = userById.get(seat.uid);
                      const resolvedSeatAvatar = seatProfile?.avatarUrl || seat.avatarUrl;
                      const resolvedSeatName = seatProfile?.displayName || seat.displayName;
                      const initials = resolvedSeatName
                        .split(' ')
                        .map((p) => p[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase();
                      return (
                        <div
                          key={`${seat.uid}_${seat.seatIndex}`}
                          title={`${resolvedSeatName} (Seat ${seat.seatIndex + 1})`}
                          className="relative w-6 h-6 sm:w-7 sm:h-7 rounded-full p-[1px] bg-gradient-to-tr from-[#F5C451] to-[#9B5CFF]"
                        >
                          {resolvedSeatAvatar ? (
                            <img
                              src={resolvedSeatAvatar}
                              alt={resolvedSeatName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full rounded-full object-cover border border-[#151024]"
                            />
                          ) : (
                            <div className="w-full h-full rounded-full bg-[#241A42] border border-[#151024] flex items-center justify-center text-[9px] font-bold text-[#F5C451]">
                              {initials || 'A'}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {room.seats.length > 4 && (
                      <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#241A42] border border-[#F5C451]/40 flex items-center justify-center text-[9px] font-mono-num font-bold text-[#F5C451]">
                        +{room.seats.length - 4}
                      </div>
                    )}
                    {room.seats.length < totalSeatSlots && (
                      <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#1F1836] border border-dashed border-[#F5C451]/45 flex items-center justify-center text-[#F5C451]">
                        <Mic className="w-3 h-3" />
                      </div>
                    )}
                  </div>

                  <span className="text-[10px] sm:text-[11px] font-mono-num font-semibold text-[#C8BEE3] truncate">
                    {room.seats.length}/{totalSeatSlots}
                  </span>
                </div>
              </motion.article>
            );
          })}

          {partyRooms.length === 0 && (
            <div className="col-span-full rounded-3xl bg-[#151024] border border-white/10 p-10 text-center space-y-3">
              <Crown className="w-10 h-10 text-[#F5C451] mx-auto" />
              <p className="text-base font-semibold text-white">No Party Rooms active yet</p>
              <p className="text-xs text-[#9B8FC0]">
                Create your own multi-seat party room and appear at #1 in Top Broads.
              </p>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="min-h-[44px] px-6 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Create Party Room
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Create Party Room Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setCreateOpen(false)}
        >
          <form
            onSubmit={handleCreateParty}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-white">Create Party Room</h3>
                <p className="text-xs text-[#9B8FC0]">
                  Choose your room name and background cover picture
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#B8AED1] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Live Card Cover Preview */}
            <div className="relative h-36 rounded-2xl overflow-hidden bg-[#0D0918] border border-white/10">
              <img
                src={localCoverPreviewUrl || coverUrl || ASSETS.coverRoyalPalace}
                alt="Party room cover preview"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0D0918] via-transparent to-transparent" />
              <div className="absolute bottom-2.5 left-3 right-3 flex items-center gap-2.5">
                <AngelAvatar
                  src={currentUser.avatarUrl}
                  name={currentUser.displayName || 'Host'}
                  size="sm"
                  frameId={currentUser.activeFrameId}
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">
                    {roomTitle.trim() || `${currentUser.displayName}'s Royal Party Room`}
                  </p>
                  <p className="text-[11px] text-[#F5C451] font-mono-num">
                    Lv.{currentUser.level} · VIP {currentUser.vipLevel}
                  </p>
                </div>
              </div>
            </div>

            {/* Room Name */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#C8BEE3]">Party Room Name</label>
              <input
                type="text"
                required
                maxLength={100}
                value={roomTitle}
                onChange={(e) => setRoomTitle(e.target.value)}
                placeholder="e.g. Royal Mehfil · Open Mic Party"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
              />
            </div>

            {/* Seat Mode Selector: 1 Host + 8 Seats (All) vs 1 Host + 16 Seats (Lv.15 Unlock) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[#C8BEE3]">Seat Layout Mode</label>
                <span className="text-[11px] text-[#9B8FC0] font-mono-num">
                  Your Level: Lv.{currentUser.level}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setSeatCapacity(8)}
                  className={`rounded-2xl p-3 text-left border transition-all cursor-pointer ${
                    seatCapacity === 8
                      ? 'bg-[#F5C451]/14 border-[#F5C451] text-white'
                      : 'bg-[#0D0918] border-white/10 text-[#C8BEE3] hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-white">1 Host + 8 Seats</span>
                    {seatCapacity === 8 && (
                      <span className="w-5 h-5 rounded-full bg-[#F5C451] text-[#140D04] flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#F5C451] mt-1 font-medium">Available for All</p>
                  <p className="text-[10px] text-[#9B8FC0] mt-0.5">
                    Top Host + VIP Seat + 8 Seats
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!isSixteenUnlocked) {
                      showToast(
                        `1 Host + 16 Seats unlocks at Level 15 (Your Level: Lv.${currentUser.level})`,
                        'info'
                      );
                      return;
                    }
                    setSeatCapacity(16);
                  }}
                  className={`rounded-2xl p-3 text-left border transition-all cursor-pointer ${
                    !isSixteenUnlocked
                      ? 'bg-[#0D0918]/80 border-white/10 opacity-75 hover:border-white/20'
                      : seatCapacity === 16
                      ? 'bg-[#9B5CFF]/18 border-[#C084FC] text-white'
                      : 'bg-[#0D0918] border-white/10 text-[#C8BEE3] hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-white">1 Host + 16 Seats</span>
                    {!isSixteenUnlocked ? (
                      <span className="w-5 h-5 rounded-full bg-white/10 text-[#F5C451] flex items-center justify-center shrink-0">
                        <Lock className="w-3 h-3" />
                      </span>
                    ) : seatCapacity === 16 ? (
                      <span className="w-5 h-5 rounded-full bg-[#C084FC] text-[#140D04] flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </span>
                    ) : null}
                  </div>
                  <p
                    className={`text-[11px] mt-1 font-medium ${
                      isSixteenUnlocked ? 'text-[#D8B4FE]' : 'text-amber-300'
                    }`}
                  >
                    {isSixteenUnlocked ? 'Unlocked (Lv.15+)' : 'Unlocks at Level 15'}
                  </p>
                  <p className="text-[10px] text-[#9B8FC0] mt-0.5">
                    Top Host + VIP Seat + 16 Seats
                  </p>
                </button>
              </div>
            </div>

            {/* Room Privacy: Public vs Private Party with PIN Code */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[#C8BEE3]">Room Access</label>
                <span className="text-[11px] text-[#9B8FC0]">
                  {isPrivateParty ? 'PIN Protected' : 'Open to Everyone'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsPrivateParty(false)}
                  className={`rounded-2xl p-3 text-left border transition-all cursor-pointer ${
                    !isPrivateParty
                      ? 'bg-emerald-500/15 border-emerald-400/75 text-white'
                      : 'bg-[#0D0918] border-white/10 text-[#C8BEE3] hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-emerald-300" />
                      Public Party
                    </span>
                    {!isPrivateParty && (
                      <span className="w-5 h-5 rounded-full bg-emerald-400 text-[#071A12] flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-[#9B8FC0] mt-1">
                    Anyone can enter directly
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setIsPrivateParty(true)}
                  className={`rounded-2xl p-3 text-left border transition-all cursor-pointer ${
                    isPrivateParty
                      ? 'bg-[#F5C451]/15 border-[#F5C451] text-white'
                      : 'bg-[#0D0918] border-white/10 text-[#C8BEE3] hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#F5C451]" />
                      Private Party
                    </span>
                    {isPrivateParty && (
                      <span className="w-5 h-5 rounded-full bg-[#F5C451] text-[#140D04] flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-[#9B8FC0] mt-1">
                    PIN required to enter
                  </p>
                </button>
              </div>

              {isPrivateParty && (
                <div className="rounded-2xl bg-[#0D0918] border border-[#F5C451]/35 p-3 space-y-1.5">
                  <label className="text-[11px] font-semibold text-[#F5C451] flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    Set Party PIN Code (4–6 digits)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    required={isPrivateParty}
                    minLength={4}
                    maxLength={6}
                    value={partyPinCode}
                    onChange={(e) => setPartyPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 4–6 digit PIN (e.g. 2580)"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#151024] border border-white/12 text-sm font-mono-num tracking-[0.25em] text-white placeholder:tracking-normal placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
                  />
                  <p className="text-[10px] text-[#9B8FC0]">
                    Share this PIN only with invited friends. Others cannot enter without it.
                  </p>
                </div>
              )}
            </div>

            {/* 6 Cover Themes + Custom Device Photo / URL */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#C8BEE3] flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#F5C451]" />
                  Cover Themes (6 Themes + Custom)
                </label>
                <input
                  ref={customPhotoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleCustomPhotoUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => customPhotoInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg bg-[#9B5CFF]/25 hover:bg-[#9B5CFF]/40 border border-[#C084FC]/45 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3 h-3 text-[#F5C451]" />
                  Upload Photo
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {PARTY_COVER_THEMES.map((theme) => {
                  const selected = !localCoverPreviewUrl && coverUrl === theme.url;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => {
                        setLocalCoverPreviewUrl('');
                        setCustomCoverUrl('');
                        setCoverUrl(theme.url);
                      }}
                      className={`rounded-xl overflow-hidden border text-[10px] font-semibold transition-all cursor-pointer ${
                        selected
                          ? 'border-[#F5C451] text-[#F5C451] ring-1 ring-[#F5C451]/50'
                          : 'border-white/10 text-[#9B8FC0] hover:border-white/25'
                      }`}
                    >
                      <img
                        src={theme.url}
                        alt={theme.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-12 object-cover"
                      />
                      <span className="block py-1 truncate px-1">{theme.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <Link2 className="w-3.5 h-3.5 text-[#7E72A3] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  maxLength={480}
                  value={customCoverUrl}
                  onChange={(e) => handleApplyCoverUrl(e.target.value)}
                  placeholder="Or paste custom cover image URL (https://...)"
                  className="w-full min-h-[40px] pl-8 pr-3 rounded-xl bg-[#0D0918] border border-white/10 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm hover:brightness-110 disabled:opacity-60 transition-all cursor-pointer"
            >
              {creating ? 'Creating Room...' : 'Create Party Room'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
