import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Ban,
  Camera,
  CameraOff,
  Check,
  Clock,
  Crown,
  Disc3,
  ExternalLink,
  Eye,
  Gift,
  Hand,
  Heart,
  Image as ImageIcon,
  Lock,
  Maximize2,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Music,
  Pause,
  Pencil,
  PictureInPicture2,
  Play,
  Plus,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Smartphone,
  Square,
  SwitchCamera,
  Swords,
  Trash2,
  Trophy,
  Unlock,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  UserX,
  VideoOff,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { enterSystemPip, exitSystemPip } from '../utils/pipManager';
import { useAngelLive } from '../context/AngelLiveContext';
import { clampArray, clampString, db, handleFirestoreError, OperationType, sanitizeId } from '../firebase';
import { ASSETS, formatCompactNumber } from '../data/angelCatalog';
import { WebRtcRoomClient } from '../services/webrtcRoom';
import { CloudflareRoomSfuClient } from '../services/cloudflareSfu';
import {
  clampPitchOffset,
  clampWarmth,
  sanitizeVoicePreset,
  type VoiceChangerSettings,
} from '../utils/voiceChangerEngine';
import {
  realtimeSocket,
  type WsChatMessage,
  type WsCoHostInvite,
  type WsCoHostLinkState,
  type WsEligibleCoHost,
  type WsGiftBroadcast,
  type WsPkPending,
  type WsPkResult,
  type WsRoomViewer,
  type WsSfuTrack,
} from '../services/realtimeSocket';
import { AnimatePresence, motion } from 'framer-motion';
import { AngelAvatar } from './AngelAvatar';
import {
  FlyingGiftOverlay,
  GiftBurstOverlay,
  GiftThumbnail,
  GiftTrayModal,
  isFlyingStickerGift,
  type FlyingGiftParticle,
} from './GiftEffects';
import { AppLeaderboardModal, type LeaderboardInitialTab } from './AppLeaderboardModal';
import { PartyMusicModal, type PartyMusicTrack } from './PartyMusicModal';
import { PartyCoverModal } from './PartyCoverModal';
import { PartyHostControlsModal, type HostControlsTab } from './PartyHostControlsModal';
import { CoHostInviteModal } from './CoHostInviteModal';
import { useScreenWakeLock } from '../utils/deviceNative';
import {
  BlueTickBadge,
  isProtectedStaffProfile,
  KycVerifiedBadge,
  StaffRoleBadges,
  VipRibbonBadge,
} from './VerificationBadges';
import {
  getEffectiveSuperVipLevel,
  getEffectiveVipLevel,
  getSuperVipTierConfig,
  getVipTierConfig,
  hasEffectiveBlueTick,
  isKycVerified,
  type VipTierConfig,
} from '../data/vipCharmSystem';
import {
  VIP_SEAT_INDEX,
  type LiveRoom,
  type PublicProfile,
  type RoomMessage,
  type RoomSeat,
  type RoomSeatInvite,
  type RoomSeatRequest,
  type RoomSfuTrack,
  type RoomViewer,
  type StoreGiftItem,
  type StreamEngineType,
} from '../types/angel';

interface LiveRoomOverlayProps {
  room: LiveRoom;
  minimized?: boolean;
  onMinimize?: () => void;
  onExpand?: () => void;
  onClose: () => void;
  onVisitProfile: (profile: PublicProfile) => void;
  onMessageUser?: (profile: PublicProfile) => void;
}

function getRoomStartMs(createdAt: unknown, fallbackMs: number): number {
  if (!createdAt) return fallbackMs;
  if (typeof createdAt === 'object' && createdAt !== null) {
    const ts = createdAt as { toMillis?: () => number; seconds?: number };
    if (typeof ts.toMillis === 'function') return ts.toMillis();
    if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  }
  if (typeof createdAt === 'number' && Number.isFinite(createdAt)) return createdAt;
  return fallbackMs;
}

function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

const CONTRIBUTOR_RINGS = [
  {
    rank: 1,
    ring: 'from-[#D99B26] via-[#F5C451] to-[#FDE047]',
    badge: 'bg-[#F5C451] text-[#140D04]',
  },
  {
    rank: 2,
    ring: 'from-slate-400 via-slate-100 to-slate-300',
    badge: 'bg-slate-200 text-[#140D04]',
  },
  {
    rank: 3,
    ring: 'from-amber-800 via-amber-500 to-amber-600',
    badge: 'bg-amber-600 text-white',
  },
];

const LiveVideoView: React.FC<{
  stream: MediaStream | null | undefined;
  mirrored?: boolean;
  className?: string;
}> = ({ stream, mirrored = false, className = '' }) => {
  const elRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    el.srcObject = stream || null;
    if (stream) {
      el.play().catch(() => undefined);
    }
  }, [stream]);

  if (!stream) return null;
  return (
    <video
      ref={elRef}
      autoPlay
      playsInline
      muted
      onLoadedMetadata={(e) => {
        e.currentTarget.play().catch(() => undefined);
      }}
      className={`${className} ${mirrored ? '-scale-x-100' : ''}`}
    />
  );
};

export const LiveRoomOverlay: React.FC<LiveRoomOverlayProps> = ({
  room: initialRoom,
  minimized = false,
  onMinimize,
  onExpand,
  onClose,
  onVisitProfile,
  onMessageUser,
}) => {
  const {
    rooms,
    allUsers,
    agencies,
    currentUser,
    privateUser,
    firebaseUser,
    isSuperAdmin,
    isAngelAdmin,
    isAngelOfficial,
    isOfficialModerator,
    hasModPower,
    hasAnyModPower,
    moderatorIssueWarning,
    moderatorLiveBan24h,
    moderatorSuspendUser,
    moderatorBlockAccount,
    moderatorBanDevice,
    moderatorClearRoomChat,
    createAppNotification,
    appSettings,
    storeGifts,
    sessionCoverMap,
    toggleFollow,
    sendGiftInRoom,
    togglePartySeat,
    requestPartySeat,
    cancelPartySeatRequest,
    toggleMySeatMic,
    toggleMuteAllPartyGuests,
    updateRoomCover,
    endLiveRoom,
    scheduleHostRoomAutoClose,
    cancelHostRoomAutoClose,
    setActiveOpenRoomId,
    startDirectChat,
    showToast,
  } = useAngelLive();

  // Keep screen permanently awake for BOTH Host and Viewers while inside any Live or Party room
  useScreenWakeLock(true);

  const isStaffImmune = isSuperAdmin || isAngelAdmin || isAngelOfficial || isOfficialModerator;
  const staffButtonLabel = isAngelAdmin ? 'ADMIN' : isAngelOfficial ? 'OFFICIAL' : 'MOD';

  const liveRoomMatch = rooms.find((r) => r.id === initialRoom.id);
  const room = liveRoomMatch || initialRoom;
  const wasInLiveRoomsRef = useRef<boolean>(Boolean(liveRoomMatch));
  const closingRoomRef = useRef<boolean>(false);
  const viewersLoadedRef = useRef<boolean>(false);
  const isHost = room.hostId === currentUser.uid;
  const isFollowingHost = currentUser.followingIds.includes(room.hostId);
  const partyGuestCapacity = room.seatCapacity === 16 ? 16 : 8;
  const isSixteenSeats = partyGuestCapacity === 16;
  const effectiveCoverUrl =
    sessionCoverMap[room.id] || room.coverUrl || room.hostAvatar || ASSETS.coverRoyalPalace;

  const [messages, setMessages] = useState<RoomMessage[]>([
    {
      id: 'sys_welcome',
      roomId: room.id,
      senderId: 'system',
      senderName: 'Angel Live',
      senderVip: 10,
      senderLevel: 50,
      text: `Welcome to ${room.title}! Be respectful and enjoy the live stage.`,
      giftId: '',
      giftName: '',
    },
  ]);
  const [roomViewers, setRoomViewers] = useState<RoomViewer[]>([]);
  const [wsRoomViewers, setWsRoomViewers] = useState<RoomViewer[]>([]);
  const [viewersSheetOpen, setViewersSheetOpen] = useState(false);
  const [selectedRoomUserUid, setSelectedRoomUserUid] = useState<string | null>(null);
  const [cardBusy, setCardBusy] = useState(false);
  const [modPanelOpen, setModPanelOpen] = useState(false);
  const [modActionReason, setModActionReason] = useState('');
  const [modLiveBanHours, setModLiveBanHours] = useState<number>(24);
  const [modSuspendHours, setModSuspendHours] = useState<number>(72);
  const [modBusy, setModBusy] = useState(false);
  const [cardModAction, setCardModAction] = useState<
    'warn' | 'liveban' | 'suspend' | 'block' | 'deviceban' | null
  >(null);
  const [cardModReason, setCardModReason] = useState('');
  const [cardLiveBanHours, setCardLiveBanHours] = useState<number>(24);
  const [cardSuspendHours, setCardSuspendHours] = useState<number>(72);

  // Solo Live Co-Host 1v1 & 5-Minute PK Real-Time State
  const [coHostModalOpen, setCoHostModalOpen] = useState(false);
  const [eligibleCoHosts, setEligibleCoHosts] = useState<WsEligibleCoHost[]>([]);
  const [outgoingCoHostInvite, setOutgoingCoHostInvite] = useState<WsCoHostInvite | null>(null);
  const [incomingCoHostInvite, setIncomingCoHostInvite] = useState<WsCoHostInvite | null>(null);
  const [incomingInviteSeconds, setIncomingInviteSeconds] = useState(0);
  const [activeCoHostLink, setActiveCoHostLink] = useState<WsCoHostLinkState | null>(null);
  const [incomingPkRequest, setIncomingPkRequest] = useState<WsPkPending | null>(null);
  const [incomingPkSeconds, setIncomingPkSeconds] = useState(0);
  const [coHostPkSecondsLeft, setCoHostPkSecondsLeft] = useState(0);
  const [pkResultBanner, setPkResultBanner] = useState<WsPkResult | null>(null);
  const pkResultTimerRef = useRef<number | null>(null);
  const fsSfuTracksRef = useRef<RoomSfuTrack[]>([]);
  const wsSfuTracksRef = useRef<RoomSfuTrack[]>([]);
  const lastWsGiftRef = useRef<{ sig: string; at: number } | null>(null);

  const [chatInput, setChatInput] = useState('');
  const [chatComposerOpen, setChatComposerOpen] = useState(false);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  const [giftTrayOpen, setGiftTrayOpen] = useState(false);
  const [pkSide, setPkSide] = useState<'host' | 'challenger'>('host');
  const [partyGiftTargetUid, setPartyGiftTargetUid] = useState<string>(room.hostId);
  const [partyGiftTargetUids, setPartyGiftTargetUids] = useState<string[]>([room.hostId]);
  const [flyingGifts, setFlyingGifts] = useState<FlyingGiftParticle[]>([]);
  const seenFlyingKeysRef = useRef<Set<string>>(new Set());
  const [activeGiftBurst, setActiveGiftBurst] = useState<{
    gift: StoreGiftItem;
    senderName: string;
    senderUid?: string;
    senderAvatar?: string;
    recipientName?: string;
    coins?: number;
    replayKey: string;
    comboCount?: number;
  } | null>(null);
  const [stageCombo, setStageCombo] = useState<{
    gift: StoreGiftItem;
    pkSide: 'host' | 'challenger';
    partyRecipientUids: string[];
    count: number;
  } | null>(null);
  const stageComboTimerRef = useRef<number | null>(null);
  const giftTimerRef = useRef<number | null>(null);
  const seenGiftIdsRef = useRef<Set<string>>(new Set());
  const initialMessagesLoadedRef = useRef(false);
  const storeGiftsRef = useRef<StoreGiftItem[]>(storeGifts);

  useEffect(() => {
    storeGiftsRef.current = storeGifts;
  }, [storeGifts]);
  const [activeEntryBanner, setActiveEntryBanner] = useState<{
    id: string;
    uid: string;
    name: string;
    avatar: string;
    blueTick: boolean;
    tier: VipTierConfig | null;
    isAdmin?: boolean;
    isOfficial?: boolean;
    isModerator?: boolean;
    tagline?: string;
  } | null>(null);
  const [transientJoinNotice, setTransientJoinNotice] = useState<{
    id: string;
    uid: string;
    name: string;
    avatar: string;
    level: number;
    vip: number;
    svip: number;
    blueTick: boolean;
    isAdmin?: boolean;
    isOfficial?: boolean;
    isModerator?: boolean;
    text: string;
    isLeft?: boolean;
  } | null>(null);
  const transientJoinTimerRef = useRef<number | null>(null);
  const [officialWelcomeNotice, setOfficialWelcomeNotice] = useState<{
    id: string;
    userName: string;
    isHostStart?: boolean;
  } | null>(null);
  const officialWelcomeTimerRef = useRef<number | null>(null);
  const seenEntryIdsRef = useRef<Set<string>>(new Set());
  const entryAnnouncedRoomRef = useRef<string>('');
  const leavePostedRef = useRef<boolean>(false);
  const ejectedRef = useRef<boolean>(false);

  const [heartsCount, setHeartsCount] = useState(0);
  const [floatingTapHearts, setFloatingTapHearts] = useState<
    Array<{ id: string; x: number; y: number; color: string; tilt: number; scale: number }>
  >([]);
  const lastStageTapAtRef = useRef<number>(0);
  const lastTapBurstAtRef = useRef<number>(0);
  const [micOn, setMicOn] = useState(true);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [camOn, setCamOn] = useState(
    initialRoom.type !== 'party' &&
      (initialRoom.hostId === currentUser.uid || initialRoom.pkChallengerId === currentUser.uid)
  );
  const [pkSecondsLeft, setPkSecondsLeft] = useState(295);

  // Live Party Duration Timer
  const fallbackStartRef = useRef<number>(Date.now());
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  // Modals: Leaderboard, Music, Cover Theme, Host Controls, Host Close Prompt
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardTab, setLeaderboardTab] = useState<LeaderboardInitialTab>('creators');
  const [musicOpen, setMusicOpen] = useState(false);
  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [hostControlsOpen, setHostControlsOpen] = useState(false);
  const [hostControlsTab, setHostControlsTab] = useState<HostControlsTab>('vip');
  const [hostControlsFocusUid, setHostControlsFocusUid] = useState<string | null>(null);
  const [hostExitOpen, setHostExitOpen] = useState(false);

  // Music Player State
  const [deviceTracks, setDeviceTracks] = useState<PartyMusicTrack[]>([]);
  const [currentTrack, setCurrentTrack] = useState<PartyMusicTrack | null>(null);
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);

  // Dynamic Live Streaming Engine controlled live by Super Admin (WebRTC vs Cloudflare SFU)
  const desiredEngine: StreamEngineType =
    room.type === 'party'
      ? appSettings.partyStreamEngine || 'webrtc'
      : appSettings.liveStreamEngine || 'webrtc';
  const [sfuFallbackToWebRtc, setSfuFallbackToWebRtc] = useState(false);
  const activeEngine: StreamEngineType =
    desiredEngine === 'cloudflare_sfu' && !sfuFallbackToWebRtc ? 'cloudflare_sfu' : 'webrtc';

  useEffect(() => {
    setSfuFallbackToWebRtc(false);
  }, [desiredEngine, room.id]);

  // Built-in WebRTC / Cloudflare SFU Live Voice & Video State
  const [speakingUids, setSpeakingUids] = useState<Set<string>>(new Set());
  const [audioAutoplayBlocked, setAudioAutoplayBlocked] = useState(false);
  const [localMediaStream, setLocalMediaStream] = useState<MediaStream | null>(null);
  const [remoteVideoStreams, setRemoteVideoStreams] = useState<Record<string, MediaStream>>({});
  const [livePeerCount, setLivePeerCount] = useState<number>(1);
  const [engineReadyTick, setEngineReadyTick] = useState(0);
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('user');

  const rtcRef = useRef<WebRtcRoomClient | null>(null);
  const sfuRef = useRef<CloudflareRoomSfuClient | null>(null);
  const prevEngineRef = useRef<StreamEngineType | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);

  const isPkChallenger = room.type === 'pk' && room.pkChallengerId === currentUser.uid;
  const canBroadcastVideo = room.type !== 'party' && (isHost || isPkChallenger);
  const myPartySeat = room.seats.find((s) => s.uid === currentUser.uid);
  const effectiveMicOn = room.type === 'party' && myPartySeat ? !myPartySeat.isMuted : micOn;
  const shouldPublishVoice =
    room.type === 'party'
      ? isHost || Boolean(myPartySeat)
      : isHost || isPkChallenger;
  const shouldPublishVideo = canBroadcastVideo && camOn;

  const myPendingInvite = useMemo(() => {
    const invites = Array.isArray(room.seatInvites) ? room.seatInvites : [];
    return invites.find((inv) => inv.uid === currentUser.uid) || null;
  }, [room.seatInvites, currentUser.uid]);

  const seatRequests = useMemo(
    () => (Array.isArray(room.seatRequests) ? room.seatRequests : []),
    [room.seatRequests]
  );
  const myPendingSeatRequest = useMemo(
    () => seatRequests.find((r) => r.uid === currentUser.uid) || null,
    [seatRequests, currentUser.uid]
  );
  const lockedSeatIndices = useMemo(
    () => (Array.isArray(room.lockedSeatIndices) ? room.lockedSeatIndices : []),
    [room.lockedSeatIndices]
  );
  const [hostControlsInviteSeat, setHostControlsInviteSeat] = useState<number | null>(null);
  const [hostSeatMenuIndex, setHostSeatMenuIndex] = useState<number | null>(null);
  const [seatActionBusy, setSeatActionBusy] = useState(false);

  const [fetchedProfiles, setFetchedProfiles] = useState<Record<string, PublicProfile>>({});
  const fetchedProfileUidsRef = useRef<Set<string>>(new Set());

  const userProfileById = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    allUsers.forEach((u) => map.set(u.uid, u));
    Object.values(fetchedProfiles).forEach((u) => map.set(u.uid, u));
    return map;
  }, [allUsers, fetchedProfiles]);

  const userProfileByIdRef = useRef(userProfileById);
  userProfileByIdRef.current = userProfileById;

  const myEffectiveIsAdmin = Boolean(currentUser.isAngelAdmin || isAngelAdmin);
  const myEffectiveIsOfficial = Boolean(currentUser.isAngelOfficial || isAngelOfficial);
  const myEffectiveIsMod = Boolean(
    currentUser.isOfficialModerator || (isOfficialModerator && !isSuperAdmin)
  );

  const resolveStaffFlags = (uid: string, msg?: Partial<RoomMessage>) => {
    const prof = userProfileByIdRef.current.get(uid);
    const isMe = uid === currentUser.uid;
    return {
      isAdmin: Boolean(msg?.senderIsAdmin || prof?.isAngelAdmin || (isMe && myEffectiveIsAdmin)),
      isOfficial: Boolean(
        msg?.senderIsOfficial || prof?.isAngelOfficial || (isMe && myEffectiveIsOfficial)
      ),
      isModerator: Boolean(
        msg?.senderIsModerator || prof?.isOfficialModerator || (isMe && myEffectiveIsMod)
      ),
    };
  };

  // Auto-fetch live public_profiles for Host, seated guests, viewers, commenters, and clicked users missing from allUsers
  // so real uploaded DPs and Staff Role badges (Admin/Official/Moderator) ALWAYS show!
  useEffect(() => {
    const needed = new Set<string>();
    const enqueue = (uid?: string | null) => {
      if (!uid || uid === 'system' || userProfileById.has(uid) || fetchedProfileUidsRef.current.has(uid)) {
        return;
      }
      needed.add(uid);
    };
    enqueue(room.hostId);
    if (room.pkChallengerId) enqueue(room.pkChallengerId);
    if (selectedRoomUserUid) enqueue(selectedRoomUserUid);
    room.seats.forEach((s) => enqueue(s.uid));
    (room.contributors || []).slice(0, 10).forEach((c) => enqueue(c.uid));
    roomViewers.slice(0, 20).forEach((v) => enqueue(v.uid));
    wsRoomViewers.slice(0, 20).forEach((v) => enqueue(v.uid));
    messages.slice(-30).forEach((m) => enqueue(m.senderId));

    if (needed.size === 0) return;
    let cancelled = false;
    Array.from(needed)
      .slice(0, 24)
      .forEach((uid) => {
        fetchedProfileUidsRef.current.add(uid);
        void getDoc(doc(db, 'public_profiles', uid))
          .then((snap) => {
            if (!cancelled && snap.exists()) {
              const p = snap.data() as PublicProfile;
              setFetchedProfiles((prev) => ({ ...prev, [uid]: p }));
            }
          })
          .catch(() => undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [
    room.hostId,
    room.pkChallengerId,
    room.seats,
    room.contributors,
    roomViewers,
    wsRoomViewers,
    messages,
    selectedRoomUserUid,
    userProfileById,
  ]);

  // Atomically remove current guest from their Party seat whenever they leave, get kicked, or close the tab
  const removeMyPartySeat = useCallback(async () => {
    if (room.type !== 'party' || !firebaseUser || !currentUser.uid) return;
    const myUid = currentUser.uid;
    try {
      await runTransaction(db, async (tx) => {
        const roomRef = doc(db, 'rooms', room.id);
        const snap = await tx.get(roomRef);
        if (!snap.exists()) return;
        const data = snap.data() as LiveRoom;
        if (data.status !== 'live' || data.type !== 'party') return;
        const currentSeats = Array.isArray(data.seats) ? data.seats : [];
        const hasMyGuestSeat = currentSeats.some((s) => s.uid === myUid && s.seatIndex >= 1);
        if (!hasMyGuestSeat) return;
        tx.update(roomRef, {
          seats: currentSeats.filter((s) => !(s.uid === myUid && s.seatIndex >= 1)),
          updatedAt: serverTimestamp(),
        });
      });
    } catch {
      // Non-fatal on exit
    }
  }, [room.type, room.id, firebaseUser, currentUser.uid]);
  const removeMyPartySeatRef = useRef(removeMyPartySeat);
  removeMyPartySeatRef.current = removeMyPartySeat;

  const onCloseRef = useRef(onClose);
  const showToastRef = useRef(showToast);
  onCloseRef.current = onClose;
  showToastRef.current = showToast;

  // Inform global context which room is currently open so it is NEVER falsely filtered out locally
  useEffect(() => {
    setActiveOpenRoomId(room.id);
    return () => setActiveOpenRoomId(null);
  }, [room.id, setActiveOpenRoomId]);

  // Track other active occupants in this room (used so Party rooms stay open if host leaves while others remain)
  const otherOccupantsCount = useMemo(() => {
    const uids = new Set<string>();
    roomViewers.forEach((v) => {
      if (v.uid && v.uid !== currentUser.uid) uids.add(v.uid);
    });
    wsRoomViewers.forEach((v) => {
      if (v.uid && v.uid !== currentUser.uid) uids.add(v.uid);
    });
    if (room.type === 'party') {
      room.seats.forEach((s) => {
        if (s.uid && s.uid !== currentUser.uid && s.seatIndex !== 0) {
          uids.add(s.uid);
        }
      });
    }
    return uids.size;
  }, [roomViewers, wsRoomViewers, room.type, room.seats, currentUser.uid]);
  const otherOccupantsCountRef = useRef(otherOccupantsCount);
  otherOccupantsCountRef.current = otherOccupantsCount;

  // Auto-close overlay cleanly ONLY when the room is actually ended in Firestore
  useEffect(() => {
    if (liveRoomMatch) {
      wasInLiveRoomsRef.current = true;
      return;
    }
    if (wasInLiveRoomsRef.current && !closingRoomRef.current) {
      const closeTimer = window.setTimeout(() => {
        if (!closingRoomRef.current) {
          closingRoomRef.current = true;
          handleStopMusic();
          showToastRef.current(
            room.type === 'party' ? 'This party room has closed' : 'This live broadcast has ended',
            'info'
          );
          onCloseRef.current();
        }
      }, isHost ? 2500 : 1200);
      return () => window.clearTimeout(closeTimer);
    }
  }, [liveRoomMatch, isHost, room.type]);

  // Party Room Multi-Occupant Heartbeat (Host OR designated active occupant keeps Party room alive indefinitely!)
  useEffect(() => {
    if (room.type !== 'party' || !firebaseUser) return;
    if (isHost) {
      cancelHostRoomAutoClose(room.id);
    }

    const sendPartyHeartbeat = () => {
      if (closingRoomRef.current) return;
      // Host always sends heartbeat when present; if Host left while others remain, first sorted viewer sends it
      if (!isHost) {
        const allUids = Array.from(
          new Set([
            ...roomViewers.map((v) => v.uid),
            ...wsRoomViewers.map((v) => v.uid),
            currentUser.uid,
          ])
        )
          .filter(Boolean)
          .sort();
        const hostStillHere = allUids.includes(room.hostId);
        if (hostStillHere || allUids[0] !== currentUser.uid) return;
      }
      void updateDoc(doc(db, 'rooms', room.id), {
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    };

    sendPartyHeartbeat();
    const heartbeatInterval = window.setInterval(sendPartyHeartbeat, 30_000);

    return () => {
      window.clearInterval(heartbeatInterval);
    };
  }, [room.type, room.id, room.hostId, isHost, firebaseUser, currentUser.uid, cancelHostRoomAutoClose, roomViewers, wsRoomViewers]);

  // Host lifecycle:
  // - Solo / PK: heartbeat + auto-close when Host leaves
  // - Party: NEVER auto-close while Host or ANY occupant is inside; only auto-close within 5s if completely empty!
  useEffect(() => {
    if (!isHost || !firebaseUser) return;
    cancelHostRoomAutoClose(room.id);

    if (room.type === 'party') {
      return () => {
        if (!closingRoomRef.current && otherOccupantsCountRef.current === 0) {
          scheduleHostRoomAutoClose(room.id, 5000, { onlyIfEmpty: true });
        }
      };
    }

    const sendSoloHeartbeat = () => {
      if (closingRoomRef.current) return;
      void updateDoc(doc(db, 'rooms', room.id), {
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    };

    sendSoloHeartbeat();
    const heartbeatInterval = window.setInterval(sendSoloHeartbeat, 15_000);

    const handleHostPageExit = () => {
      closingRoomRef.current = true;
      realtimeSocket.sendPartyForceClose(room.id);
      void endLiveRoom(room.id, true);
    };
    window.addEventListener('pagehide', handleHostPageExit);
    window.addEventListener('beforeunload', handleHostPageExit);

    return () => {
      window.clearInterval(heartbeatInterval);
      window.removeEventListener('pagehide', handleHostPageExit);
      window.removeEventListener('beforeunload', handleHostPageExit);
      if (!closingRoomRef.current) {
        scheduleHostRoomAutoClose(room.id, 4000);
      }
    };
  }, [isHost, firebaseUser, room.id, room.type, cancelHostRoomAutoClose, scheduleHostRoomAutoClose, endLiveRoom]);

  // Host-side Ghost Seat Auto-Pruner for Party Rooms:
  // If a seated guest disconnects or force-closes without firing leave, clear their seat within 6s automatically!
  const seatMissingSinceRef = useRef<Map<string, number>>(new Map());
  const pruningGhostSeatsRef = useRef(false);
  useEffect(() => {
    if (!isHost || room.type !== 'party' || !firebaseUser) return;
    const activeViewerUids = new Set<string>();
    roomViewers.forEach((v) => v.uid && activeViewerUids.add(v.uid));
    wsRoomViewers.forEach((v) => v.uid && activeViewerUids.add(v.uid));

    const guestSeats = room.seats.filter((s) => s.seatIndex >= 1 && s.uid && s.uid !== currentUser.uid);
    const now = Date.now();
    guestSeats.forEach((s) => {
      if (activeViewerUids.has(s.uid)) {
        seatMissingSinceRef.current.delete(s.uid);
      } else if (!seatMissingSinceRef.current.has(s.uid)) {
        seatMissingSinceRef.current.set(s.uid, now);
      }
    });
    // Clean up map entries for users no longer seated
    const seatedSet = new Set(guestSeats.map((s) => s.uid));
    Array.from(seatMissingSinceRef.current.keys()).forEach((uid) => {
      if (!seatedSet.has(uid)) seatMissingSinceRef.current.delete(uid);
    });
  }, [isHost, room.type, firebaseUser, room.seats, roomViewers, wsRoomViewers, currentUser.uid]);

  useEffect(() => {
    if (!isHost || room.type !== 'party' || !firebaseUser) return;
    const interval = window.setInterval(() => {
      if (!viewersLoadedRef.current || pruningGhostSeatsRef.current || closingRoomRef.current) return;
      const now = Date.now();
      const staleUids: string[] = [];
      seatMissingSinceRef.current.forEach((missingSince, uid) => {
        if (now - missingSince >= 6000) {
          staleUids.push(uid);
        }
      });
      if (staleUids.length === 0) return;
      pruningGhostSeatsRef.current = true;
      const staleSet = new Set(staleUids);
      void runTransaction(db, async (tx) => {
        const roomRef = doc(db, 'rooms', room.id);
        const snap = await tx.get(roomRef);
        if (!snap.exists()) return;
        const data = snap.data() as LiveRoom;
        if (data.status !== 'live' || data.type !== 'party') return;
        const prevSeats = Array.isArray(data.seats) ? data.seats : [];
        const nextSeats = prevSeats.filter((s) => !(s.seatIndex >= 1 && staleSet.has(s.uid)));
        if (nextSeats.length === prevSeats.length) return;
        tx.update(roomRef, {
          seats: nextSeats,
          updatedAt: serverTimestamp(),
        });
      })
        .catch(() => undefined)
        .finally(() => {
          staleUids.forEach((u) => seatMissingSinceRef.current.delete(u));
          pruningGhostSeatsRef.current = false;
        });
    }, 3000);
    return () => window.clearInterval(interval);
  }, [isHost, room.type, room.id, firebaseUser]);

  // Viewer-side watchdog for Solo/PK broadcasts:
  // NEVER kick viewers after 2-4s while host is actually live!
  // Only close if room is truly stale (>85s without host heartbeat, no host presence, AND no live remote media).
  const latestWatchdogStateRef = useRef({
    hostInViewers: true,
    hasActiveRemoteMedia: false,
    lastActivityMs: Date.now(),
  });
  const roomLastActivityMs = useMemo(() => {
    const parseTs = (val: unknown): number => {
      if (!val) return 0;
      if (typeof val === 'number' && Number.isFinite(val)) return val;
      if (typeof val === 'object' && val !== null) {
        const ts = val as { toMillis?: () => number; seconds?: number };
        if (typeof ts.toMillis === 'function') return ts.toMillis();
        if (typeof ts.seconds === 'number') return ts.seconds * 1000;
      }
      return 0;
    };
    return parseTs(room.updatedAt) || parseTs(room.createdAt) || 0;
  }, [room.updatedAt, room.createdAt]);

  latestWatchdogStateRef.current = {
    hostInViewers:
      roomViewers.some((v) => v.uid === room.hostId) ||
      wsRoomViewers.some((v) => v.uid === room.hostId),
    hasActiveRemoteMedia:
      Object.keys(remoteVideoStreams).length > 0 || speakingUids.size > 0,
    lastActivityMs: roomLastActivityMs,
  };

  useEffect(() => {
    if (isHost || room.type === 'party' || !firebaseUser) return;
    const checkStaleBroadcast = () => {
      if (closingRoomRef.current) return;
      const { hostInViewers, hasActiveRemoteMedia, lastActivityMs } =
        latestWatchdogStateRef.current;
      // If Host is in viewers, OR we are receiving live video/audio, broadcast is 100% LIVE
      if (hostInViewers || hasActiveRemoteMedia) return;
      if (lastActivityMs <= 0) return;
      const ageMs = Date.now() - lastActivityMs;
      if (ageMs >= 85_000) {
        closingRoomRef.current = true;
        handleStopMusic();
        if (ageMs >= 92_000) {
          void endLiveRoom(room.id, true);
        }
        showToastRef.current('This live broadcast has ended', 'info');
        onCloseRef.current();
      }
    };
    const interval = window.setInterval(checkStaleBroadcast, 10_000);
    return () => window.clearInterval(interval);
  }, [isHost, room.type, room.id, firebaseUser, endLiveRoom]);

  // Automatically unlock remote WebRTC/SFU audio playback on any tap/gesture inside the room
  useEffect(() => {
    const unlockAllAudio = () => {
      rtcRef.current?.unlockAudioPlayback();
      sfuRef.current?.unlockAudioPlayback();
    };
    window.addEventListener('pointerdown', unlockAllAudio, { capture: true, passive: true });
    window.addEventListener('touchstart', unlockAllAudio, { capture: true, passive: true });
    window.addEventListener('click', unlockAllAudio, { capture: true, passive: true });
    window.addEventListener('keydown', unlockAllAudio, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAllAudio, { capture: true });
      window.removeEventListener('touchstart', unlockAllAudio, { capture: true });
      window.removeEventListener('click', unlockAllAudio, { capture: true });
      window.removeEventListener('keydown', unlockAllAudio, { capture: true });
    };
  }, []);

  // Enforce Host Kick / Block in real time (Angel Admins, Officials, Moderators & Super Admins are strictly immune)
  useEffect(() => {
    if (isHost || isStaffImmune || ejectedRef.current) return;
    const blocked = Array.isArray(room.blockedUids) && room.blockedUids.includes(currentUser.uid);
    const kicked = Array.isArray(room.kickedUids) && room.kickedUids.includes(currentUser.uid);
    if (blocked || kicked) {
      ejectedRef.current = true;
      closingRoomRef.current = true;
      void deleteDoc(doc(db, 'rooms', room.id, 'viewers', currentUser.uid)).catch(() => undefined);
      void removeMyPartySeatRef.current();
      handleStopMusic();
      showToast(
        blocked
          ? 'You have been blocked from this room by the Host'
          : 'You were kicked from the room by the Host',
        'error'
      );
      onClose();
    }
  }, [
    room.blockedUids,
    room.kickedUids,
    currentUser.uid,
    isHost,
    isStaffImmune,
    room.id,
  ]);

  // Register live presence in rooms/{roomId}/viewers/{uid} so Viewer Count, Live Viewers Sheet, and Host Invite reflect active room participants ONLY
  useEffect(() => {
    if (!firebaseUser || !currentUser.uid) return;
    let cancelled = false;
    let retryTimer: number | null = null;
    const avatarForViewer =
      currentUser.avatarUrl && currentUser.avatarUrl.length <= 500
        ? currentUser.avatarUrl
        : '';

    const writePresence = (attempt: number) => {
      if (cancelled || closingRoomRef.current) return;
      void setDoc(doc(db, 'rooms', room.id, 'viewers', currentUser.uid), {
        id: currentUser.uid,
        roomId: room.id,
        uid: currentUser.uid,
        displayName: clampString(currentUser.displayName || 'Angel User', 60),
        username: clampString(currentUser.username || '', 30),
        avatarUrl: avatarForViewer,
        level: Math.min(50, Math.max(0, Math.floor(currentUser.level || 0))),
        vipLevel: Math.min(12, Math.max(0, getEffectiveVipLevel(currentUser))),
        superVipLevel: Math.min(6, Math.max(0, getEffectiveSuperVipLevel(currentUser))),
        blueTick: hasEffectiveBlueTick(currentUser),
        updatedAt: serverTimestamp(),
      }).catch(() => {
        if (attempt < 4 && !cancelled && !closingRoomRef.current) {
          retryTimer = window.setTimeout(() => writePresence(attempt + 1), 500 * (attempt + 1));
        }
      });
    };

    writePresence(0);
    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [
    firebaseUser,
    room.id,
    currentUser.uid,
    currentUser.displayName,
    currentUser.username,
    currentUser.avatarUrl,
    currentUser.level,
    currentUser.vipLevel,
    currentUser.superVipLevel,
    currentUser.blueTick,
  ]);

  // Remove viewer presence on room exit / tab close & subscribe to active viewers in THIS room
  useEffect(() => {
    if (!firebaseUser || !currentUser.uid) return;
    let disposed = false;
    let unsubViewers: (() => void) | null = null;
    let retryTimer: number | null = null;
    const viewersPath = `rooms/${room.id}/viewers`;

    const subscribeViewers = (attempt: number) => {
      if (disposed) return;
      unsubViewers?.();
      const viewersQ = query(collection(db, 'rooms', room.id, 'viewers'), limit(150));
      unsubViewers = onSnapshot(
        viewersQ,
        (snap) => {
          viewersLoadedRef.current = true;
          setRoomViewers(snap.docs.map((d) => d.data() as RoomViewer));
        },
        (err) => {
          if (closingRoomRef.current || disposed) return;
          if (attempt < 5) {
            retryTimer = window.setTimeout(() => subscribeViewers(attempt + 1), 650 * (attempt + 1));
            return;
          }
          console.warn(`[LiveRoomOverlay] Viewers listener closed for ${viewersPath}:`, err);
        }
      );
    };
    subscribeViewers(0);

    const removeMyPresence = () => {
      void deleteDoc(doc(db, 'rooms', room.id, 'viewers', currentUser.uid)).catch(() => undefined);
      void removeMyPartySeatRef.current();
    };
    window.addEventListener('beforeunload', removeMyPresence);
    window.addEventListener('pagehide', removeMyPresence);
    return () => {
      disposed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener('beforeunload', removeMyPresence);
      window.removeEventListener('pagehide', removeMyPresence);
      unsubViewers?.();
      removeMyPresence();
      void exitSystemPip();
    };
  }, [firebaseUser?.uid, currentUser.uid, room.id]);

  // Focus chat input when composer opens
  useEffect(() => {
    if (chatComposerOpen) {
      window.setTimeout(() => chatInputRef.current?.focus(), 60);
    }
  }, [chatComposerOpen]);

  // Live Party Timer Ticker (use primitive millisecond timestamp so Firestore Timestamp objects don't restart timer)
  const roomCreatedMs = getRoomStartMs(room.createdAt, fallbackStartRef.current);
  useEffect(() => {
    const syncTimer = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - roomCreatedMs) / 1000)));
    };
    syncTimer();
    const interval = window.setInterval(syncTimer, 1000);
    return () => window.clearInterval(interval);
  }, [room.id, roomCreatedMs]);

  // Initialize & Hot-Swap Active Media Engine (Built-in WebRTC OR Cloudflare Realtime SFU)
  useEffect(() => {
    if (!firebaseUser || !currentUser.uid) return;

    if (prevEngineRef.current && prevEngineRef.current !== activeEngine) {
      showToast(
        activeEngine === 'cloudflare_sfu'
          ? 'Switched to Cloudflare Realtime SFU engine'
          : 'Switched to Built-in WebRTC engine',
        'gold'
      );
    }
    prevEngineRef.current = activeEngine;

    if (activeEngine === 'cloudflare_sfu') {
      let unsubTracks: (() => void) | null = null;
      let retryTimer: number | null = null;
      let disposed = false;

      const writeSfuTrackDoc = async (
        published: { sfuSessionId: string; audioTrackName: string; videoTrackName: string },
        mutedState: boolean,
        attempt = 0
      ): Promise<void> => {
        if (disposed || closingRoomRef.current) return;
        try {
          await setDoc(doc(db, 'rooms', room.id, 'sfu_tracks', currentUser.uid), {
            id: currentUser.uid,
            roomId: room.id,
            uid: currentUser.uid,
            displayName: clampString(currentUser.displayName || 'Angel User', 60),
            sfuSessionId: published.sfuSessionId,
            audioTrackName: published.audioTrackName,
            videoTrackName: published.videoTrackName,
            isMuted: mutedState,
            updatedAt: serverTimestamp(),
          });
        } catch {
          if (attempt < 4 && !disposed && !closingRoomRef.current) {
            window.setTimeout(() => {
              void writeSfuTrackDoc(published, mutedState, attempt + 1);
            }, 500 * (attempt + 1));
          }
        }
      };

      const syncMergedSfuTracks = () => {
        if (disposed) return;
        const mergedMap = new Map<string, RoomSfuTrack>();
        for (const docItem of fsSfuTracksRef.current) {
          if (docItem?.uid) mergedMap.set(docItem.uid, docItem);
        }
        // WebSocket tracks take priority (sub-second updates + bridged cross-room 1v1 Co-Host track)
        for (const wsItem of wsSfuTracksRef.current) {
          if (wsItem?.uid) mergedMap.set(wsItem.uid, wsItem);
        }
        const merged = Array.from(mergedMap.values());
        setLivePeerCount(Math.max(1, merged.length));
        void sfuClient.syncRemoteTracks(merged);
      };

      const unsubWsSfuTracks = realtimeSocket.on('sfu:tracks_snapshot', (payload) => {
        if (disposed || payload.roomId !== room.id) return;
        const tracks = Array.isArray(payload.tracks) ? (payload.tracks as WsSfuTrack[]) : [];
        wsSfuTracksRef.current = tracks.map((t) => ({
          id: t.uid,
          roomId: t.roomId || room.id,
          uid: t.uid,
          displayName: t.displayName || 'Angel User',
          sfuSessionId: t.sfuSessionId,
          audioTrackName: t.audioTrackName,
          videoTrackName: t.videoTrackName,
          isMuted: Boolean(t.isMuted),
        }));
        syncMergedSfuTracks();
      });

      const sfuClient = new CloudflareRoomSfuClient(currentUser.uid, {
        onStateChange: (state, msg) => {
          if (state === 'unconfigured') {
            showToast(
              'Cloudflare SFU keys not configured yet — switching to Built-in WebRTC',
              'info'
            );
            setSfuFallbackToWebRtc(true);
          } else if (state === 'error' && msg) {
            showToast(msg, 'info');
          }
        },
        onSpeakingChange: (uids) => {
          setSpeakingUids(new Set(uids));
        },
        onAudioAutoplayBlocked: () => {
          setAudioAutoplayBlocked(true);
        },
        onAudioUnlocked: () => {
          setAudioAutoplayBlocked(false);
        },
        onSessionRepublished: (info) => {
          realtimeSocket.publishSfuTrack({
            displayName: clampString(currentUser.displayName || 'Angel User', 60),
            sfuSessionId: info.sfuSessionId,
            audioTrackName: info.audioTrackName,
            videoTrackName: info.videoTrackName,
            isMuted: !micOn,
          });
          void writeSfuTrackDoc(info, !micOn);
        },
        onRemoteStream: (uid, stream) => {
          if (stream.getVideoTracks().length > 0) {
            setRemoteVideoStreams((prev) => ({ ...prev, [uid]: stream }));
          }
        },
        onRemoteStreamRemoved: (uid) => {
          setRemoteVideoStreams((prev) => {
            if (!(uid in prev)) return prev;
            const next = { ...prev };
            delete next[uid];
            return next;
          });
        },
      });

      sfuRef.current = sfuClient;
      sfuClient.setSpeakerEnabled(speakerOn);
      setEngineReadyTick((t) => t + 1);

      const subscribeSfuTracks = (attempt: number) => {
        if (disposed) return;
        unsubTracks?.();
        const tracksQuery = query(collection(db, 'rooms', room.id, 'sfu_tracks'), limit(32));
        unsubTracks = onSnapshot(
          tracksQuery,
          (snap) => {
            fsSfuTracksRef.current = snap.docs.map((d) => d.data() as RoomSfuTrack);
            syncMergedSfuTracks();
          },
          (err) => {
            if (closingRoomRef.current || disposed) return;
            if (attempt < 5) {
              retryTimer = window.setTimeout(() => {
                subscribeSfuTracks(attempt + 1);
              }, 650 * (attempt + 1));
              return;
            }
            console.warn(`[LiveRoomOverlay] SFU tracks listener closed for rooms/${room.id}/sfu_tracks:`, err);
          }
        );
      };
      subscribeSfuTracks(0);
      if (wsSfuTracksRef.current.length > 0) {
        syncMergedSfuTracks();
      }

      const cleanupSfuDoc = () => {
        realtimeSocket.unpublishSfuTrack();
        void deleteDoc(doc(db, 'rooms', room.id, 'sfu_tracks', currentUser.uid)).catch(() => {
          // Ignore cleanup errors on exit
        });
      };

      const handleBeforeUnload = () => {
        cleanupSfuDoc();
        void sfuClient.destroy();
      };
      window.addEventListener('beforeunload', handleBeforeUnload);

      return () => {
        disposed = true;
        if (retryTimer !== null) {
          window.clearTimeout(retryTimer);
        }
        window.removeEventListener('beforeunload', handleBeforeUnload);
        unsubTracks?.();
        unsubWsSfuTracks();
        fsSfuTracksRef.current = [];
        cleanupSfuDoc();
        sfuRef.current = null;
        setLocalMediaStream(null);
        setRemoteVideoStreams({});
        void sfuClient.destroy();
      };
    }

    // Default: Built-in WebRTC Mesh/Broadcast Client (Firestore Signaling)
    const client = new WebRtcRoomClient(
      room.id,
      currentUser.uid,
      currentUser.displayName || 'Angel User',
      {
        onStateChange: (state, msg) => {
          if (state === 'error' && msg) {
            showToast(msg, 'info');
          }
        },
        onSpeakingChange: (uids) => {
          setSpeakingUids(new Set(uids));
        },
        onAudioAutoplayBlocked: () => {
          setAudioAutoplayBlocked(true);
        },
        onAudioUnlocked: () => {
          setAudioAutoplayBlocked(false);
        },
        onRemoteStream: (uid, stream) => {
          if (stream.getVideoTracks().length > 0) {
            setRemoteVideoStreams((prev) => ({ ...prev, [uid]: stream }));
          }
        },
        onRemoteStreamRemoved: (uid) => {
          setRemoteVideoStreams((prev) => {
            if (!(uid in prev)) return prev;
            const next = { ...prev };
            delete next[uid];
            return next;
          });
        },
        onPeerCountChange: (count) => {
          setLivePeerCount(Math.max(1, count));
        },
      }
    );

    rtcRef.current = client;
    client.setSpeakerEnabled(speakerOn);
    void client.start();
    setEngineReadyTick((t) => t + 1);

    const handleBeforeUnload = () => {
      void client.destroy();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      rtcRef.current = null;
      setLocalMediaStream(null);
      setRemoteVideoStreams({});
      void client.destroy();
    };
  }, [firebaseUser, currentUser.uid, room.id, activeEngine]);

  const activeVoiceChangerConfig = useMemo<VoiceChangerSettings>(
    () => ({
      enabled:
        Boolean(currentUser.voiceChangerEnabled) &&
        sanitizeVoicePreset(currentUser.voiceChangerPreset) !== 'off',
      preset: sanitizeVoicePreset(currentUser.voiceChangerPreset),
      pitchOffset: clampPitchOffset(currentUser.voiceChangerPitchOffset),
      warmth: clampWarmth(currentUser.voiceChangerWarmth),
    }),
    [
      currentUser.voiceChangerEnabled,
      currentUser.voiceChangerPreset,
      currentUser.voiceChangerPitchOffset,
      currentUser.voiceChangerWarmth,
    ]
  );

  // Sync live Voice Changer settings onto active audio engines (and instantly disable if Super Admin revokes)
  useEffect(() => {
    rtcRef.current?.setVoiceChangerSettings(activeVoiceChangerConfig);
    sfuRef.current?.setVoiceChangerSettings(activeVoiceChangerConfig);
  }, [activeVoiceChangerConfig]);

  // Publish / Unpublish Local Voice & Camera on Active Engine (WebRTC OR Cloudflare SFU)
  useEffect(() => {
    if (!firebaseUser || !currentUser.uid) return;
    let cancelled = false;

    const persistSfuTrackDoc = async (
      published: { sfuSessionId: string; audioTrackName: string; videoTrackName: string },
      attempt = 0
    ): Promise<void> => {
      if (cancelled || closingRoomRef.current) return;
      try {
        await setDoc(doc(db, 'rooms', room.id, 'sfu_tracks', currentUser.uid), {
          id: currentUser.uid,
          roomId: room.id,
          uid: currentUser.uid,
          displayName: clampString(currentUser.displayName || 'Angel User', 60),
          sfuSessionId: published.sfuSessionId,
          audioTrackName: published.audioTrackName,
          videoTrackName: published.videoTrackName,
          isMuted: !effectiveMicOn,
          updatedAt: serverTimestamp(),
        });
      } catch {
        if (attempt < 4 && !cancelled && !closingRoomRef.current) {
          window.setTimeout(() => {
            void persistSfuTrackDoc(published, attempt + 1);
          }, 500 * (attempt + 1));
        }
      }
    };

    async function syncPublish() {
      if (activeEngine === 'cloudflare_sfu') {
        const sfuClient = sfuRef.current;
        if (!sfuClient) return;
        if (shouldPublishVoice) {
          try {
            const published = await sfuClient.publishLocalMedia({
              audio: true,
              video: shouldPublishVideo,
              initialMuted: !effectiveMicOn,
              voiceChanger: activeVoiceChangerConfig,
            });
            if (cancelled) return;
            const localStream = sfuClient.getLocalStream();
            setLocalMediaStream(localStream);
            if (published) {
              realtimeSocket.publishSfuTrack({
                displayName: clampString(currentUser.displayName || 'Angel User', 60),
                sfuSessionId: published.sfuSessionId,
                audioTrackName: published.audioTrackName,
                videoTrackName: published.videoTrackName,
                isMuted: !effectiveMicOn,
              });
              await persistSfuTrackDoc(published, 0);
            }
          } catch {
            if (!cancelled) {
              setLocalMediaStream(null);
              if (shouldPublishVideo) setCamOn(false);
              showToast('Microphone permission required for live voice', 'info');
            }
          }
        } else {
          setLocalMediaStream(null);
          realtimeSocket.unpublishSfuTrack();
          await sfuClient.unpublishLocalMedia();
          await deleteDoc(doc(db, 'rooms', room.id, 'sfu_tracks', currentUser.uid)).catch(
            () => undefined
          );
        }
        return;
      }

      const client = rtcRef.current;
      if (!client) return;
      if (shouldPublishVoice) {
        try {
          const stream = await client.publishLocalMedia({
            audio: true,
            video: shouldPublishVideo,
            initialMuted: !effectiveMicOn,
            voiceChanger: activeVoiceChangerConfig,
          });
          if (cancelled) return;
          setLocalMediaStream(stream);
          if (shouldPublishVideo && (!stream || stream.getVideoTracks().length === 0)) {
            setCamOn(false);
            showToast('Camera unavailable — continuing live with voice & cover', 'info');
          }
        } catch {
          if (!cancelled) {
            setLocalMediaStream(null);
            if (shouldPublishVideo) setCamOn(false);
            showToast('Microphone permission required for live voice', 'info');
          }
        }
      } else {
        setLocalMediaStream(null);
        await client.unpublishLocalMedia();
      }
    }

    void syncPublish();
    return () => {
      cancelled = true;
    };
  }, [
    firebaseUser,
    currentUser.uid,
    room.id,
    activeEngine,
    engineReadyTick,
    shouldPublishVoice,
    shouldPublishVideo,
    activeVoiceChangerConfig,
  ]);

  // Sync live Mic Mute (including Host "Mute All") onto Active Media Engine
  useEffect(() => {
    rtcRef.current?.setLocalAudioMuted(!effectiveMicOn);
    sfuRef.current?.setLocalAudioMuted(!effectiveMicOn);
  }, [effectiveMicOn]);

  // Sync Speaker On/Off onto Active Media Engine and Party Music player
  useEffect(() => {
    rtcRef.current?.setSpeakerEnabled(speakerOn);
    sfuRef.current?.setSpeakerEnabled(speakerOn);
    const audio = audioRef.current;
    if (audio) {
      audio.muted = !speakerOn;
    }
  }, [speakerOn]);

  // Real-Time WebSocket Room Hub (sub-second presence, comments, hearts, isolated gifts, Co-Host 1v1 & 5-Min PK)
  useEffect(() => {
    if (!firebaseUser || !currentUser.uid) return;
    wsSfuTracksRef.current = [];
    void realtimeSocket.ensureConnected();

    const avatarSafe =
      currentUser.avatarUrl && currentUser.avatarUrl.length <= 500 ? currentUser.avatarUrl : '';
    realtimeSocket.joinRoom({
      roomId: room.id,
      roomType: room.type,
      title: room.title,
      hostId: room.hostId,
      hostName: room.hostName,
      hostAvatar: room.hostAvatar || '',
      hostLevel: room.hostLevel || 1,
      coverUrl: effectiveCoverUrl,
      profile: {
        displayName: clampString(currentUser.displayName || 'Angel User', 60),
        username: clampString(currentUser.username || '', 30),
        avatarUrl: avatarSafe,
        level: Math.min(50, Math.max(0, Math.floor(currentUser.level || 0))),
        vipLevel: Math.min(12, Math.max(0, getEffectiveVipLevel(currentUser))),
        superVipLevel: Math.min(6, Math.max(0, getEffectiveSuperVipLevel(currentUser))),
        blueTick: hasEffectiveBlueTick(currentUser),
      },
    });

    const unsubs: Array<() => void> = [];

    unsubs.push(
      realtimeSocket.on('room:presence', (payload) => {
        if (payload.roomId !== room.id) return;
        const viewers = Array.isArray(payload.viewers) ? (payload.viewers as WsRoomViewer[]) : [];
        viewersLoadedRef.current = true;
        setWsRoomViewers(
          viewers.map((v) => ({
            id: v.uid,
            roomId: room.id,
            uid: v.uid,
            displayName: v.displayName,
            username: v.username,
            avatarUrl: v.avatarUrl,
            level: v.level,
            vipLevel: v.vipLevel,
            superVipLevel: v.superVipLevel,
            blueTick: v.blueTick,
          }))
        );
      })
    );

    unsubs.push(
      realtimeSocket.on('room:chat', (payload) => {
        if (payload.roomId !== room.id || !payload.message) return;
        const msg = payload.message as WsChatMessage;
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev.slice(-79), msg as RoomMessage];
        });
      })
    );

    unsubs.push(
      realtimeSocket.on('room:hearts_snapshot', (payload) => {
        if (payload.roomId !== room.id) return;
        const count = Number(payload.heartsCount);
        if (Number.isFinite(count) && count > 0) {
          setHeartsCount((prev) => Math.max(prev, count));
        }
      })
    );

    unsubs.push(
      realtimeSocket.on('room:heart', (payload) => {
        if (payload.roomId !== room.id) return;
        const serverCount = Number(payload.heartsCount);
        if (payload.senderUid === currentUser.uid) {
          if (Number.isFinite(serverCount) && serverCount > 0) {
            setHeartsCount((prev) => Math.max(prev, serverCount));
          }
          return;
        }
        setHeartsCount((prev) =>
          Number.isFinite(serverCount) && serverCount > prev ? serverCount : prev + 1
        );
        // Float a remote heart up from the right edge of the screen
        if (typeof window !== 'undefined') {
          const rx = window.innerWidth - 34 - Math.random() * 44;
          const ry = window.innerHeight - 130 - Math.random() * 40;
          const heartId = `rh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const palette = ['#FB7185', '#F43F5E', '#F5C451', '#C084FC', '#F472B6'];
          const color = palette[Math.floor(Math.random() * palette.length)];
          setFloatingTapHearts((prev) => [
            ...prev.slice(-22),
            {
              id: heartId,
              x: rx,
              y: ry,
              color,
              tilt: Math.round((Math.random() - 0.5) * 34),
              scale: 0.85 + Math.random() * 0.35,
            },
          ]);
          window.setTimeout(() => {
            setFloatingTapHearts((prev) => prev.filter((h) => h.id !== heartId));
          }, 1050);
        }
      })
    );

    unsubs.push(
      realtimeSocket.on('room:gift', (payload) => {
        if (payload.roomId !== room.id || !payload.gift) return;
        const g = payload.gift as WsGiftBroadcast;
        if (seenGiftIdsRef.current.has(g.replayKey)) return;
        seenGiftIdsRef.current.add(g.replayKey);
        lastWsGiftRef.current = {
          sig: `${g.senderUid}:${g.giftId}:${g.comboCount}`,
          at: Date.now(),
        };
        const matchedGift: StoreGiftItem =
          storeGiftsRef.current.find((item) => item.id === g.giftId) || {
            id: g.giftId,
            name: g.giftName || 'Stage Gift',
            subtitle: 'Live Stage Gift',
            price: g.coins,
            charmValue: g.charmValue || g.coins,
            category: 'royal',
            accentGradient: 'from-amber-400 to-yellow-600',
            symbol: 'crown',
          };
        triggerGiftStageAnimation(matchedGift, g.senderName, g.replayKey, g.comboCount || 1, {
          senderUid: g.senderUid,
          senderAvatar: g.senderAvatar || '',
          recipientName: g.recipientName || room.hostName,
          coins: g.coins,
        });
        if (isFlyingStickerGift(matchedGift) && !seenFlyingKeysRef.current.has(g.replayKey)) {
          seenFlyingKeysRef.current.add(g.replayKey);
          const targets =
            Array.isArray(g.recipientUids) && g.recipientUids.length > 0
              ? g.recipientUids
              : [g.recipientUid || room.hostId];
          launchFlyingGift(matchedGift, g.senderUid, targets, g.comboCount || 1);
        }
      })
    );

    unsubs.push(
      realtimeSocket.on('cohost:eligible_list', (payload) => {
        const list = Array.isArray(payload.hosts) ? (payload.hosts as WsEligibleCoHost[]) : [];
        setEligibleCoHosts(list);
      })
    );

    unsubs.push(
      realtimeSocket.on('cohost:invite_sent', (payload) => {
        if (payload.invite) {
          setOutgoingCoHostInvite(payload.invite as WsCoHostInvite);
        }
      })
    );

    unsubs.push(
      realtimeSocket.on('cohost:invite_received', (payload) => {
        if (payload.invite) {
          setIncomingCoHostInvite(payload.invite as WsCoHostInvite);
        }
      })
    );

    unsubs.push(
      realtimeSocket.on('cohost:invite_rejected', (payload) => {
        setOutgoingCoHostInvite(null);
        setIncomingCoHostInvite(null);
        if (payload.byUid !== currentUser.uid) {
          const byName = typeof payload.byName === 'string' ? payload.byName : 'Host';
          showToastRef.current(`${byName} rejected your Co-Host invite`, 'info');
        }
      })
    );

    unsubs.push(
      realtimeSocket.on('cohost:invite_expired', () => {
        setOutgoingCoHostInvite(null);
        setIncomingCoHostInvite(null);
        showToastRef.current('Co-Host invite expired (30s)', 'info');
      })
    );

    unsubs.push(
      realtimeSocket.on('cohost:invite_cancelled', () => {
        setOutgoingCoHostInvite(null);
        setIncomingCoHostInvite(null);
      })
    );

    unsubs.push(
      realtimeSocket.on('cohost:state', (payload) => {
        const nextLink = (payload.link as WsCoHostLinkState | null) || null;
        setActiveCoHostLink(nextLink);
        if (nextLink) {
          setOutgoingCoHostInvite(null);
          setIncomingCoHostInvite(null);
          setCoHostModalOpen(false);
          if (!nextLink.pkPending) {
            setIncomingPkRequest(null);
          }
        }
      })
    );

    unsubs.push(
      realtimeSocket.on('cohost:ended', (payload) => {
        setActiveCoHostLink(null);
        setIncomingPkRequest(null);
        setPkResultBanner(null);
        const endedBy = typeof payload.endedBy === 'string' ? payload.endedBy : '';
        showToastRef.current(
          endedBy ? `1v1 Co-Host ended by ${endedBy}` : '1v1 Co-Host session ended',
          'info'
        );
      })
    );

    unsubs.push(
      realtimeSocket.on('cohost:error', (payload) => {
        if (typeof payload.error === 'string' && payload.error) {
          showToastRef.current(payload.error, 'info');
        }
      })
    );

    unsubs.push(
      realtimeSocket.on('pk:request_received', (payload) => {
        if (payload.request) {
          setIncomingPkRequest(payload.request as WsPkPending);
        }
      })
    );

    unsubs.push(
      realtimeSocket.on('pk:started', () => {
        setIncomingPkRequest(null);
        setPkResultBanner(null);
        showToastRef.current('5-Minute PK Battle Started!', 'gold');
      })
    );

    unsubs.push(
      realtimeSocket.on('pk:rejected', (payload) => {
        setIncomingPkRequest(null);
        const byName = typeof payload.byName === 'string' ? payload.byName : 'Co-Host';
        showToastRef.current(`${byName} declined the PK battle request`, 'info');
      })
    );

    unsubs.push(
      realtimeSocket.on('pk:expired', () => {
        setIncomingPkRequest(null);
        showToastRef.current('PK battle request expired', 'info');
      })
    );

    unsubs.push(
      realtimeSocket.on('pk:ended', (payload) => {
        if (payload.result) {
          const result = payload.result as WsPkResult;
          setPkResultBanner(result);
          if (pkResultTimerRef.current) {
            window.clearTimeout(pkResultTimerRef.current);
          }
          pkResultTimerRef.current = window.setTimeout(() => {
            setPkResultBanner(null);
            pkResultTimerRef.current = null;
          }, 8000);
        }
      })
    );

    return () => {
      unsubs.forEach((u) => u());
      if (pkResultTimerRef.current) {
        window.clearTimeout(pkResultTimerRef.current);
        pkResultTimerRef.current = null;
      }
      realtimeSocket.leaveRoom();
      setWsRoomViewers([]);
      setActiveCoHostLink(null);
      setOutgoingCoHostInvite(null);
      setIncomingCoHostInvite(null);
      setIncomingPkRequest(null);
    };
  }, [firebaseUser, currentUser.uid, room.id, room.type]);

  // Live 30s countdown for incoming Co-Host invite popup
  useEffect(() => {
    if (!incomingCoHostInvite) {
      setIncomingInviteSeconds(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(
        0,
        Math.ceil((incomingCoHostInvite.expiresAt - realtimeSocket.getServerNow()) / 1000)
      );
      setIncomingInviteSeconds(rem);
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [incomingCoHostInvite]);

  // Live 30s countdown for incoming PK request popup
  useEffect(() => {
    if (!incomingPkRequest) {
      setIncomingPkSeconds(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(
        0,
        Math.ceil((incomingPkRequest.expiresAt - realtimeSocket.getServerNow()) / 1000)
      );
      setIncomingPkSeconds(rem);
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [incomingPkRequest]);

  // Authoritative 5-minute countdown clock for active 1v1 Co-Host PK Battle
  useEffect(() => {
    const endsAt = activeCoHostLink?.pkActive?.endsAt;
    if (!endsAt) {
      setCoHostPkSecondsLeft(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((endsAt - realtimeSocket.getServerNow()) / 1000));
      setCoHostPkSecondsLeft(rem);
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [activeCoHostLink?.pkActive?.endsAt]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!currentTrack) {
      audio.pause();
      audio.removeAttribute('src');
      setIsMusicPlaying(false);
      return;
    }
    audio.src = currentTrack.audioUrl;
    audio.muted = !speakerOn;
    audio
      .play()
      .then(() => setIsMusicPlaying(true))
      .catch(() => {
        setIsMusicPlaying(false);
        showToast('Tap Play to start audio playback', 'info');
      });
  }, [currentTrack]);

  const triggerGiftStageAnimation = (
    gift: StoreGiftItem,
    senderName: string,
    keyId: string,
    comboCount = 1,
    extra?: {
      senderUid?: string;
      senderAvatar?: string;
      recipientName?: string;
      coins?: number;
    }
  ) => {
    if (giftTimerRef.current) {
      window.clearTimeout(giftTimerRef.current);
      giftTimerRef.current = null;
    }
    setActiveGiftBurst({
      gift,
      senderName,
      senderUid: extra?.senderUid,
      senderAvatar: extra?.senderAvatar,
      recipientName: extra?.recipientName || room.hostName,
      coins: extra?.coins ?? gift.price * Math.max(1, comboCount),
      replayKey: keyId,
      comboCount,
    });
    const durationSec = gift.animationUrl
      ? Math.max(1, Math.min(10, Number(gift.animationDurationSec ?? 5)))
      : Math.max(1, Math.min(10, Number(gift.animationDurationSec ?? 3)));
    giftTimerRef.current = window.setTimeout(() => {
      setActiveGiftBurst(null);
      giftTimerRef.current = null;
    }, durationSec * 1000);
  };

  const showTransientJoinNotice = (notice: {
    id: string;
    uid: string;
    name: string;
    avatar: string;
    level: number;
    vip: number;
    svip: number;
    blueTick: boolean;
    isAdmin?: boolean;
    isOfficial?: boolean;
    isModerator?: boolean;
    text: string;
    isLeft?: boolean;
  }) => {
    if (transientJoinTimerRef.current) {
      window.clearTimeout(transientJoinTimerRef.current);
      transientJoinTimerRef.current = null;
    }
    setTransientJoinNotice(notice);
    transientJoinTimerRef.current = window.setTimeout(() => {
      setTransientJoinNotice(null);
      transientJoinTimerRef.current = null;
    }, 5500);
  };

  const showOfficialPartyWelcome = (id: string, userName: string, isHostStart = false) => {
    if (room.type !== 'party') return;
    if (officialWelcomeTimerRef.current) {
      window.clearTimeout(officialWelcomeTimerRef.current);
      officialWelcomeTimerRef.current = null;
    }
    setOfficialWelcomeNotice({
      id,
      userName: userName || 'Angel User',
      isHostStart,
    });
    officialWelcomeTimerRef.current = window.setTimeout(() => {
      setOfficialWelcomeNotice(null);
      officialWelcomeTimerRef.current = null;
    }, 5000);
  };

  useEffect(() => {
    return () => {
      if (officialWelcomeTimerRef.current) {
        window.clearTimeout(officialWelcomeTimerRef.current);
        officialWelcomeTimerRef.current = null;
      }
    };
  }, []);

  const launchFlyingGift = (
    gift: StoreGiftItem,
    senderUid: string,
    targetUids: string[],
    comboCount = 1
  ) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const getCenterForUid = (uid: string): { x: number; y: number } | null => {
      if (!uid) return null;
      const safeUid = uid.replace(/["\\]/g, '');
      const el = document.querySelector(`[data-seat-uid="${safeUid}"]`);
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return null;
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    };

    const senderPt = getCenterForUid(senderUid) || { x: vw * 0.5, y: vh - 84 };
    const cleanTargets = targetUids.filter(Boolean);
    if (cleanTargets.length === 0) return;

    const batch: FlyingGiftParticle[] = cleanTargets.map((uid, idx) => {
      const targetPt = getCenterForUid(uid) || { x: vw * 0.5, y: 156 };
      return {
        id: `fly_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        gift,
        fromX: senderPt.x,
        fromY: senderPt.y,
        toX: targetPt.x,
        toY: targetPt.y,
        delayMs: idx * 70,
        comboCount,
      };
    });

    setFlyingGifts((prev) => [...prev.slice(-36), ...batch]);
    const maxDelay = (batch.length - 1) * 70;
    const idsToPrune = new Set(batch.map((b) => b.id));
    window.setTimeout(() => {
      setFlyingGifts((prev) => prev.filter((item) => !idsToPrune.has(item.id)));
    }, 1350 + maxDelay);
  };

  const resetStageComboTimer = () => {
    if (stageComboTimerRef.current) {
      window.clearTimeout(stageComboTimerRef.current);
    }
    stageComboTimerRef.current = window.setTimeout(() => {
      setStageCombo(null);
      stageComboTimerRef.current = null;
    }, 5500);
  };

  // Automatically dismiss floating on-stage Combo button the instant wallet coins run low or reach 1000
  useEffect(() => {
    if (!stageCombo) return;
    const targetCount = Math.max(1, stageCombo.partyRecipientUids.length || 1);
    const hitCost = stageCombo.gift.price * targetCount;
    if (privateUser.coins < hitCost || stageCombo.count >= 1000) {
      setStageCombo(null);
      if (stageComboTimerRef.current) {
        window.clearTimeout(stageComboTimerRef.current);
        stageComboTimerRef.current = null;
      }
    }
  }, [privateUser.coins, stageCombo]);

  useEffect(() => {
    return () => {
      if (giftTimerRef.current) {
        window.clearTimeout(giftTimerRef.current);
      }
      if (stageComboTimerRef.current) {
        window.clearTimeout(stageComboTimerRef.current);
      }
      if (transientJoinTimerRef.current) {
        window.clearTimeout(transientJoinTimerRef.current);
      }
    };
  }, []);

  const roomHostNameRef = useRef(room.hostName);
  roomHostNameRef.current = room.hostName;

  // Subscribe to Firestore room messages (newest 80 in live order) so ALL participants
  // (Sender, Host, Seated Guests, Viewers, Listeners) receive every Gift Animation & Combo in real time
  useEffect(() => {
    if (!firebaseUser?.uid) return;
    let disposed = false;
    let unsubMessages: (() => void) | null = null;
    let retryTimer: number | null = null;
    initialMessagesLoadedRef.current = false;
    seenGiftIdsRef.current.clear();
    const path = `rooms/${room.id}/messages`;

    const subscribeMessages = (attempt: number) => {
      if (disposed || closingRoomRef.current) return;
      unsubMessages?.();
      const q = query(
        collection(db, 'rooms', room.id, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(80)
      );
      unsubMessages = onSnapshot(
        q,
        (snap) => {
          const loaded = snap.docs.map((d) => d.data() as RoomMessage).reverse();

          if (!initialMessagesLoadedRef.current) {
            initialMessagesLoadedRef.current = true;
            loaded.forEach((m) => {
              if (m.giftId) seenGiftIdsRef.current.add(m.id);
              if (m.entryType) {
                seenEntryIdsRef.current.add(m.id);
              }
            });
            setMessages(loaded);
            return;
          }

          setMessages(loaded);

          const addedMessages = snap
            .docChanges()
            .filter((change) => change.type === 'added')
            .map((change) => change.doc.data() as RoomMessage)
            .reverse();

          for (const msg of addedMessages) {
            const staffFlags = resolveStaffFlags(msg.senderId, msg);
            const hasStaffRole =
              staffFlags.isAdmin || staffFlags.isOfficial || staffFlags.isModerator;

            if (
              (msg.entryType === 'vip' || msg.entryType === 'svip') &&
              !seenEntryIdsRef.current.has(msg.id)
            ) {
              seenEntryIdsRef.current.add(msg.id);
              const tier =
                msg.entryType === 'svip' && (msg.senderSuperVip || 0) > 0
                  ? getSuperVipTierConfig(msg.senderSuperVip || 1)
                  : getVipTierConfig(msg.senderVip || 1);
              if (tier || hasStaffRole) {
                setActiveEntryBanner({
                  id: msg.id,
                  uid: msg.senderId,
                  name: msg.senderName,
                  avatar: msg.senderAvatar || '',
                  blueTick: Boolean(msg.senderBlueTick),
                  tier: tier || null,
                  isAdmin: staffFlags.isAdmin,
                  isOfficial: staffFlags.isOfficial,
                  isModerator: staffFlags.isModerator,
                  tagline: tier
                    ? tier.entryTagline
                    : staffFlags.isAdmin
                    ? 'Angel Live Admin entered the broadcast'
                    : staffFlags.isOfficial
                    ? 'Angel Live Official entered the broadcast'
                    : 'Official Moderator entered the broadcast',
                });
              }
              if (room.type === 'party') {
                showOfficialPartyWelcome(msg.id, msg.senderName, false);
              }
            } else if (
              (msg.entryType === 'normal' || msg.entryType === 'left') &&
              !seenEntryIdsRef.current.has(msg.id)
            ) {
              seenEntryIdsRef.current.add(msg.id);
              if (msg.entryType === 'normal' && hasStaffRole) {
                setActiveEntryBanner({
                  id: msg.id,
                  uid: msg.senderId,
                  name: msg.senderName,
                  avatar: msg.senderAvatar || '',
                  blueTick: Boolean(msg.senderBlueTick),
                  tier: null,
                  isAdmin: staffFlags.isAdmin,
                  isOfficial: staffFlags.isOfficial,
                  isModerator: staffFlags.isModerator,
                  tagline: staffFlags.isAdmin
                    ? 'Angel Live Admin entered the broadcast'
                    : staffFlags.isOfficial
                    ? 'Angel Live Official entered the broadcast'
                    : 'Official Moderator entered the broadcast',
                });
              }
              showTransientJoinNotice({
                id: msg.id,
                uid: msg.senderId,
                name: msg.senderName,
                avatar: msg.senderAvatar || '',
                level: msg.senderLevel || 1,
                vip: msg.senderVip || 0,
                svip: msg.senderSuperVip || 0,
                blueTick: Boolean(msg.senderBlueTick),
                isAdmin: staffFlags.isAdmin,
                isOfficial: staffFlags.isOfficial,
                isModerator: staffFlags.isModerator,
                text: msg.text || (msg.entryType === 'left' ? 'left the room' : 'joined the room'),
                isLeft: msg.entryType === 'left',
              });
              if (room.type === 'party' && msg.entryType === 'normal') {
                showOfficialPartyWelcome(msg.id, msg.senderName, false);
              }
            }

            if (msg.giftId && !seenGiftIdsRef.current.has(msg.id)) {
              seenGiftIdsRef.current.add(msg.id);
              const comboMatch = msg.text?.match(/×(\d+)/);
              const comboNum = comboMatch ? Math.max(1, Number(comboMatch[1])) : 1;
              const wsSig = `${msg.senderId}:${msg.giftId}:${comboNum}`;
              // Skip if this exact gift was already played milliseconds ago via WebSocket!
              if (
                lastWsGiftRef.current &&
                lastWsGiftRef.current.sig === wsSig &&
                Date.now() - lastWsGiftRef.current.at < 3500
              ) {
                continue;
              }
              const matchedGift: StoreGiftItem =
                storeGiftsRef.current.find((g) => g.id === msg.giftId) || {
                  id: msg.giftId,
                  name: msg.giftName || 'Stage Gift',
                  subtitle: 'Live Stage Gift',
                  price: 0,
                  charmValue: 100,
                  category: 'royal',
                  accentGradient: 'from-amber-400 to-yellow-600',
                  symbol: 'crown',
                };
              const recipientMatch = msg.text?.match(/\bto\s+(.+)$/i);
              const recipientName = recipientMatch
                ? recipientMatch[1].trim()
                : roomHostNameRef.current;
              const coinsMatch = msg.text?.match(/\(([0-9,]+)\s*Coins?\)/i);
              const parsedCoins = coinsMatch
                ? Number(coinsMatch[1].replace(/,/g, ''))
                : matchedGift.price * comboNum;
              triggerGiftStageAnimation(matchedGift, msg.senderName, msg.id, comboNum, {
                senderUid: msg.senderId,
                senderAvatar: msg.senderAvatar || '',
                recipientName,
                coins: Number.isFinite(parsedCoins) ? parsedCoins : matchedGift.price * comboNum,
              });
            }
          }
        },
        (err) => {
          if (closingRoomRef.current || disposed) return;
          // Retry gracefully while parent rooms/{roomId} document finishes committing on Firestore
          if (attempt < 5) {
            retryTimer = window.setTimeout(
              () => subscribeMessages(attempt + 1),
              650 * (attempt + 1)
            );
            return;
          }
          // After retries, if room was deleted/expired, exit overlay cleanly instead of crashing the app
          console.warn(`[LiveRoomOverlay] Messages listener closed for ${path}:`, err);
        }
      );
    };

    subscribeMessages(0);
    return () => {
      disposed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      unsubMessages?.();
    };
  }, [firebaseUser?.uid, room.id]);

  // Auto-dismiss Special VIP/SVIP Entry Banner after 6.5s (5–10s transient ribbon)
  useEffect(() => {
    if (!activeEntryBanner) return;
    const t = window.setTimeout(() => setActiveEntryBanner(null), 6500);
    return () => window.clearTimeout(t);
  }, [activeEntryBanner]);

  // Announce joining the room with DP, Level, VIP & SVIP badges (shown as transient ribbon/notice, never cluttering comments)
  useEffect(() => {
    if (!firebaseUser || !currentUser.uid || entryAnnouncedRoomRef.current === room.id) return;
    entryAnnouncedRoomRef.current = room.id;

    const myVip = getEffectiveVipLevel(currentUser);
    const mySvip = getEffectiveSuperVipLevel(currentUser);
    const myBlueTick = hasEffectiveBlueTick(currentUser);
    const svipTier = mySvip > 0 ? getSuperVipTierConfig(mySvip) : null;
    const vipTier = myVip > 0 ? getVipTierConfig(myVip) : null;

    const entryType: 'svip' | 'vip' | 'normal' = svipTier
      ? 'svip'
      : vipTier
      ? 'vip'
      : 'normal';
    const joinText = svipTier
      ? svipTier.entryTagline
      : vipTier
      ? vipTier.entryTagline
      : 'joined the room';

    const joinMsgId = sanitizeId(`join_${Date.now()}_${currentUser.uid.slice(0, 6)}`);
    const activeTier = svipTier || vipTier;
    const myHasStaffRole = myEffectiveIsAdmin || myEffectiveIsOfficial || myEffectiveIsMod;
    const staffTagline = myEffectiveIsAdmin
      ? 'Angel Live Admin entered the broadcast'
      : myEffectiveIsOfficial
      ? 'Angel Live Official entered the broadcast'
      : 'Official Moderator entered the broadcast';

    seenEntryIdsRef.current.add(joinMsgId);
    if (activeTier || myHasStaffRole) {
      setActiveEntryBanner({
        id: joinMsgId,
        uid: currentUser.uid,
        name: currentUser.displayName || 'Angel User',
        avatar: currentUser.avatarUrl || '',
        blueTick: myBlueTick,
        tier: activeTier || null,
        isAdmin: myEffectiveIsAdmin,
        isOfficial: myEffectiveIsOfficial,
        isModerator: myEffectiveIsMod,
        tagline: activeTier ? activeTier.entryTagline : staffTagline,
      });
    }
    if (!activeTier) {
      showTransientJoinNotice({
        id: joinMsgId,
        uid: currentUser.uid,
        name: currentUser.displayName || 'Angel User',
        avatar: currentUser.avatarUrl || '',
        level: currentUser.level || 1,
        vip: myVip,
        svip: mySvip,
        blueTick: myBlueTick,
        isAdmin: myEffectiveIsAdmin,
        isOfficial: myEffectiveIsOfficial,
        isModerator: myEffectiveIsMod,
        text: joinText,
      });
    }

    if (room.type === 'party') {
      showOfficialPartyWelcome(joinMsgId, currentUser.displayName || 'Angel User', isHost);
    }

    const avatarForMsg =
      currentUser.avatarUrl && currentUser.avatarUrl.length <= 500
        ? currentUser.avatarUrl
        : '';

    void setDoc(doc(db, 'rooms', room.id, 'messages', joinMsgId), {
      id: joinMsgId,
      roomId: room.id,
      senderId: currentUser.uid,
      senderName: clampString(currentUser.displayName || 'Angel User', 60),
      senderVip: myVip,
      senderSuperVip: mySvip,
      senderLevel: currentUser.level || 1,
      senderAvatar: avatarForMsg,
      senderBlueTick: myBlueTick,
      senderIsAdmin: myEffectiveIsAdmin,
      senderIsOfficial: myEffectiveIsOfficial,
      senderIsModerator: myEffectiveIsMod,
      entryType,
      text: clampString(joinText, 300),
      giftId: '',
      giftName: '',
      createdAt: serverTimestamp(),
    }).catch(() => {
      // Non-blocking room join announcement
    });
  }, [
    firebaseUser,
    room.id,
    currentUser,
    myEffectiveIsAdmin,
    myEffectiveIsOfficial,
    myEffectiveIsMod,
  ]);

  // Post a "left the room" notice, immediately release Party seat, & clear viewer presence when leaving
  const postLeaveNotice = () => {
    if (!firebaseUser || !currentUser.uid) return;
    void deleteDoc(doc(db, 'rooms', room.id, 'viewers', currentUser.uid)).catch(() => undefined);
    void removeMyPartySeatRef.current();
    if (leavePostedRef.current || room.status !== 'live') {
      return;
    }
    leavePostedRef.current = true;
    const leaveMsgId = sanitizeId(`left_${Date.now()}_${currentUser.uid.slice(0, 6)}`);
    const avatarForMsg =
      currentUser.avatarUrl && currentUser.avatarUrl.length <= 500
        ? currentUser.avatarUrl
        : '';
    void setDoc(doc(db, 'rooms', room.id, 'messages', leaveMsgId), {
      id: leaveMsgId,
      roomId: room.id,
      senderId: currentUser.uid,
      senderName: clampString(currentUser.displayName || 'Angel User', 60),
      senderVip: getEffectiveVipLevel(currentUser),
      senderSuperVip: getEffectiveSuperVipLevel(currentUser),
      senderLevel: currentUser.level || 1,
      senderAvatar: avatarForMsg,
      senderBlueTick: hasEffectiveBlueTick(currentUser),
      senderIsAdmin: myEffectiveIsAdmin,
      senderIsOfficial: myEffectiveIsOfficial,
      senderIsModerator: myEffectiveIsMod,
      entryType: 'left',
      text: 'left the room',
      giftId: '',
      giftName: '',
      createdAt: serverTimestamp(),
    }).catch(() => {
      // Non-blocking leave notice
    });
  };

  // PK battle countdown timer
  useEffect(() => {
    if (room.type !== 'pk') return;
    const timer = window.setInterval(() => {
      setPkSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [room.type]);

  // Keep Comment Box clean: ONLY real chat comments (no gift logs & no permanent join/leave rows)
  const chatOnlyMessages = useMemo(
    () => messages.filter((m) => !m.giftId && !m.entryType),
    [messages]
  );

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatOnlyMessages.length]);

  const handleToggleMusicPlayPause = () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (isMusicPlaying) {
      audio.pause();
      setIsMusicPlaying(false);
    } else {
      audio
        .play()
        .then(() => setIsMusicPlaying(true))
        .catch(() => setIsMusicPlaying(false));
    }
  };

  const handleStopMusic = () => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setCurrentTrack(null);
    setIsMusicPlaying(false);
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (room.chatLocked && !isHost && !isSuperAdmin) {
      showToast('Room comments are locked by the Host', 'info');
      return;
    }
    const clean = clampString(chatInput, 300);
    if (!clean) return;
    setChatInput('');

    const msgId = sanitizeId(`rmsg_${Date.now()}`);
    const avatarForMsg =
      currentUser.avatarUrl && currentUser.avatarUrl.length <= 500
        ? currentUser.avatarUrl
        : '';
    const newMsg: RoomMessage = {
      id: msgId,
      roomId: room.id,
      senderId: currentUser.uid,
      senderName: clampString(currentUser.displayName || 'Angel User', 60),
      senderVip: getEffectiveVipLevel(currentUser),
      senderSuperVip: getEffectiveSuperVipLevel(currentUser),
      senderLevel: currentUser.level || 1,
      senderAvatar: avatarForMsg,
      senderBlueTick: hasEffectiveBlueTick(currentUser),
      senderIsModerator: myEffectiveIsMod,
      senderIsOfficial: myEffectiveIsOfficial,
      senderIsAdmin: myEffectiveIsAdmin,
      entryType: '',
      edited: false,
      text: clean,
      giftId: '',
      giftName: '',
    };

    // Broadcast immediately via WebSocket for sub-second delivery across all viewers
    realtimeSocket.sendRoomChat({
      id: msgId,
      text: clean,
      senderName: newMsg.senderName,
      senderVip: newMsg.senderVip,
      senderSuperVip: newMsg.senderSuperVip,
      senderLevel: newMsg.senderLevel,
      senderAvatar: newMsg.senderAvatar,
      senderBlueTick: newMsg.senderBlueTick,
      senderIsAdmin: newMsg.senderIsAdmin,
      senderIsOfficial: newMsg.senderIsOfficial,
      senderIsModerator: newMsg.senderIsModerator,
      entryType: '',
      edited: false,
    });
    setMessages((prev) => (prev.some((m) => m.id === msgId) ? prev : [...prev.slice(-79), newMsg]));

    if (firebaseUser) {
      try {
        await setDoc(doc(db, 'rooms', room.id, 'messages', msgId), {
          ...newMsg,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `rooms/${room.id}/messages/${msgId}`);
      }
    }
  };

  const handleSaveEditedMessage = async (msg: RoomMessage) => {
    const clean = clampString(editingText, 300);
    if (!clean) return;
    setEditingMsgId(null);
    setEditingText('');
    if (clean === msg.text) return;
    try {
      await updateDoc(doc(db, 'rooms', room.id, 'messages', msg.id), {
        text: clean,
        edited: true,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}/messages/${msg.id}`);
    }
  };

  const handleDeleteMessage = async (msg: RoomMessage) => {
    if (msg.id === 'sys_welcome') return;
    try {
      await deleteDoc(doc(db, 'rooms', room.id, 'messages', msg.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `rooms/${room.id}/messages/${msg.id}`);
    }
  };

  const handleAcceptSeatInvite = async () => {
    if (!myPendingInvite) return;
    let targetSeat = myPendingInvite.seatIndex;
    if (targetSeat === 0) {
      const occupied = new Set(room.seats.map((s) => s.seatIndex));
      let found = 0;
      for (let i = 1; i <= partyGuestCapacity; i++) {
        if (!occupied.has(i) && !lockedSeatIndices.includes(i)) {
          found = i;
          break;
        }
      }
      if (!found) {
        // Fallback to any unoccupied seat if host invited specifically while seats were locked
        for (let i = 1; i <= partyGuestCapacity; i++) {
          if (!occupied.has(i)) {
            found = i;
            break;
          }
        }
      }
      if (!found) {
        showToast('All guest seats are currently full', 'info');
        return;
      }
      targetSeat = found;
    }
    await togglePartySeat(room, targetSeat, { fromInvite: true });
    showToast(
      targetSeat === VIP_SEAT_INDEX ? 'Joined Top VIP Seat!' : `Joined Seat #${targetSeat}!`,
      'gold'
    );
  };

  const handleDeclineSeatInvite = async () => {
    if (!myPendingInvite) return;
    const nextInvites = (room.seatInvites || []).filter((inv) => inv.uid !== currentUser.uid);
    try {
      await updateDoc(doc(db, 'rooms', room.id), {
        seatInvites: nextInvites,
        updatedAt: serverTimestamp(),
      });
      showToast('Seat invite declined', 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    }
  };

  const broadcastGiftRealtime = (
    gift: StoreGiftItem,
    comboCount: number,
    targetUids?: string[]
  ) => {
    const cleanUids =
      room.type === 'party' && targetUids && targetUids.length > 0
        ? targetUids
        : room.type === 'pk' && pkSide === 'challenger' && room.pkChallengerId
        ? [room.pkChallengerId]
        : [room.hostId];

    const primaryUid = cleanUids[0] || room.hostId;
    const recipientObj =
      room.type === 'party' ? partyRecipients?.find((r) => r.uid === primaryUid) : null;
    const recipientName =
      room.type === 'party' && cleanUids.length > 1
        ? `${cleanUids.length} Seated`
        : room.type === 'pk' && pkSide === 'challenger'
        ? room.pkChallengerName || 'Challenger'
        : recipientObj?.displayName || room.hostName;

    const replayKey = `wsgift_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (isFlyingStickerGift(gift)) {
      seenFlyingKeysRef.current.add(replayKey);
      launchFlyingGift(gift, currentUser.uid, cleanUids, comboCount);
    }

    realtimeSocket.sendRoomGift({
      replayKey,
      giftId: gift.id,
      giftName: gift.name,
      senderName: clampString(currentUser.displayName || 'Angel User', 60),
      senderAvatar:
        currentUser.avatarUrl && currentUser.avatarUrl.length <= 500 ? currentUser.avatarUrl : '',
      recipientUid: primaryUid,
      recipientUids: cleanUids,
      recipientName,
      coins: gift.price * Math.max(1, cleanUids.length) * Math.max(1, comboCount),
      charmValue: (gift.charmValue || gift.price) * Math.max(1, cleanUids.length) * Math.max(1, comboCount),
      comboCount: Math.max(1, comboCount),
    });
  };

  const handleSendGift = async (
    gift: StoreGiftItem,
    explicitTargetUids?: string[]
  ): Promise<boolean> => {
    const targetUids =
      room.type === 'party'
        ? explicitTargetUids && explicitTargetUids.length > 0
          ? explicitTargetUids
          : partyGiftTargetUids.length > 0
          ? partyGiftTargetUids
          : [partyGiftTargetUid || room.hostId]
        : [room.type === 'pk' && pkSide === 'challenger' && room.pkChallengerId ? room.pkChallengerId : room.hostId];

    const totalCost = gift.price * targetUids.length;
    if (privateUser.coins < totalCost) {
      showToast('Insufficient Gold Coins in your Wallet', 'error');
      return false;
    }

    // Close the Gift Drawer immediately on Send so the user can watch the animation
    // and tap the external circular Combo button right away without manual dismissal.
    setGiftTrayOpen(false);

    const canContinueCombo = privateUser.coins - totalCost >= totalCost;
    if (canContinueCombo) {
      setStageCombo({
        gift,
        pkSide,
        partyRecipientUids: targetUids,
        count: 1,
      });
      resetStageComboTimer();
    } else {
      setStageCombo(null);
    }

    const results = await Promise.all(
      targetUids.map((uid) =>
        sendGiftInRoom(
          room,
          gift,
          pkSide,
          room.type === 'party' ? uid : undefined,
          1
        )
      )
    );
    const sentAny = results.some(Boolean);
    if (!sentAny) {
      setStageCombo(null);
      return false;
    }

    broadcastGiftRealtime(gift, 1, targetUids);
    return true;
  };

  const handleComboSendGift = async (
    gift: StoreGiftItem,
    comboCount: number
  ): Promise<boolean> => {
    const targetUid = room.type === 'party' ? partyGiftTargetUid : undefined;
    const ok = await sendGiftInRoom(room, gift, pkSide, targetUid, comboCount);
    if (ok) {
      broadcastGiftRealtime(gift, comboCount, targetUid ? [targetUid] : undefined);
    }
    return ok;
  };

  const handleStageComboTap = () => {
    if (!stageCombo) return;
    if (stageCombo.count >= 1000) {
      setStageCombo(null);
      return;
    }
    const targetUids =
      stageCombo.partyRecipientUids.length > 0 ? stageCombo.partyRecipientUids : [room.hostId];
    const hitCost = stageCombo.gift.price * targetUids.length;
    if (privateUser.coins < hitCost) {
      setStageCombo(null);
      showToast('Insufficient Gold Coins in your Wallet', 'error');
      return;
    }
    const nextCount = Math.min(1000, stageCombo.count + 1);
    setStageCombo((prev) => (prev ? { ...prev, count: nextCount } : null));
    resetStageComboTimer();

    void (async () => {
      const results = await Promise.all(
        targetUids.map((uid) =>
          sendGiftInRoom(
            room,
            stageCombo.gift,
            stageCombo.pkSide,
            room.type === 'party' ? uid : undefined,
            nextCount
          )
        )
      );
      if (results.some(Boolean)) {
        broadcastGiftRealtime(stageCombo.gift, nextCount, targetUids);
      }
    })();
  };

  const openPartyGiftFor = (uid: string) => {
    setPartyGiftTargetUid(uid);
    setPartyGiftTargetUids([uid]);
    setGiftTrayOpen(true);
  };

  const openLeaderboard = (initial: LeaderboardInitialTab) => {
    setLeaderboardTab(initial);
    setLeaderboardOpen(true);
  };

  const openHostControls = (
    tab: HostControlsTab = 'vip',
    focusUid: string | null = null,
    inviteSeatIndex: number | null = null
  ) => {
    setHostControlsTab(tab);
    setHostControlsFocusUid(focusUid);
    setHostControlsInviteSeat(inviteSeatIndex);
    setHostControlsOpen(true);
  };

  const hostSeatData =
    room.seats.find((s) => s.seatIndex === 0) ||
    room.seats.find((s) => s.uid === room.hostId) || {
      seatIndex: 0,
      uid: room.hostId,
      displayName: room.hostName,
      avatarUrl: room.hostAvatar,
      vipLevel: 0,
      isMuted: !micOn,
      giftsReceived: 0,
    };

  const vipSeatData = room.seats.find((s) => s.seatIndex === VIP_SEAT_INDEX) || null;

  const roomContributors = useMemo(() => {
    const list = Array.isArray(room.contributors) ? room.contributors : [];
    return [...list].sort((a, b) => b.totalCoins - a.totalCoins);
  }, [room.contributors]);

  const topThreeContributors = roomContributors.slice(0, 3);

  const guestSeats = room.seats.filter((s) => s.seatIndex >= 1);
  const allGuestsMuted = guestSeats.length > 0 && guestSeats.every((s) => s.isMuted);

  const partyRecipients =
    room.type === 'party'
      ? [
          {
            uid: hostSeatData.uid,
            displayName: userProfileById.get(hostSeatData.uid)?.displayName || hostSeatData.displayName,
            seatLabel: 'Host',
            avatarUrl: userProfileById.get(hostSeatData.uid)?.avatarUrl || hostSeatData.avatarUrl || '',
            giftsReceived: hostSeatData.giftsReceived || 0,
          },
          ...room.seats
            .filter((s) => s.seatIndex >= 1 && s.uid !== hostSeatData.uid)
            .sort((a, b) => {
              if (a.seatIndex === VIP_SEAT_INDEX) return -1;
              if (b.seatIndex === VIP_SEAT_INDEX) return 1;
              return a.seatIndex - b.seatIndex;
            })
            .map((s) => {
              const p = userProfileById.get(s.uid);
              return {
                uid: s.uid,
                displayName: p?.displayName || s.displayName,
                seatLabel: s.seatIndex === VIP_SEAT_INDEX ? 'VIP Seat' : `Seat ${s.seatIndex}`,
                avatarUrl: p?.avatarUrl || s.avatarUrl || '',
                giftsReceived: s.giftsReceived || 0,
              };
            }),
        ]
      : undefined;

  const activePartyRecipient =
    partyRecipients?.find((r) => r.uid === partyGiftTargetUid) || partyRecipients?.[0];

  const getInitials = (name: string) =>
    name
      .split(' ')
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'A';

  const totalPk = Math.max(1, room.pkHostScore + room.pkChallengerScore);
  const hostPct = Math.max(10, Math.min(90, Math.round((room.pkHostScore / totalPk) * 100)));
  const pkMins = String(Math.floor(pkSecondsLeft / 60)).padStart(2, '0');
  const pkSecs = String(pkSecondsLeft % 60).padStart(2, '0');

  const hostProfile = userProfileById.get(room.hostId);

  const openRoomUserCard = (uid: string) => {
    if (!uid || uid === 'system') return;
    setSelectedRoomUserUid(uid);
  };

  // Live merged & deduplicated list of participants currently inside THIS broadcast
  const liveParticipants = useMemo(() => {
    const blockedSet = new Set(room.blockedUids || []);
    const kickedSet = new Set(room.kickedUids || []);
    const seatByUid = new Map<string, RoomSeat>();
    room.seats.forEach((s) => seatByUid.set(s.uid, s));

    const map = new Map<
      string,
      {
        uid: string;
        displayName: string;
        username: string;
        avatarUrl: string;
        level: number;
        vipLevel: number;
        superVipLevel: number;
        blueTick: boolean;
        seatIndex: number | null;
        isHostUser: boolean;
      }
    >();

    const upsert = (uid: string, fallback?: Partial<RoomViewer>) => {
      if (!uid || uid === 'system') return;
      if (uid !== room.hostId && (blockedSet.has(uid) || kickedSet.has(uid))) return;
      const prof = userProfileById.get(uid);
      const seat = seatByUid.get(uid);
      const existing = map.get(uid);
      map.set(uid, {
        uid,
        displayName:
          prof?.displayName ||
          seat?.displayName ||
          fallback?.displayName ||
          existing?.displayName ||
          'Angel User',
        username: prof?.username || fallback?.username || existing?.username || '',
        avatarUrl:
          prof?.avatarUrl ||
          seat?.avatarUrl ||
          fallback?.avatarUrl ||
          existing?.avatarUrl ||
          '',
        level: prof?.level ?? fallback?.level ?? existing?.level ?? 1,
        vipLevel: prof
          ? getEffectiveVipLevel(prof)
          : fallback?.vipLevel ?? seat?.vipLevel ?? existing?.vipLevel ?? 0,
        superVipLevel: prof
          ? getEffectiveSuperVipLevel(prof)
          : fallback?.superVipLevel ?? existing?.superVipLevel ?? 0,
        blueTick: prof
          ? hasEffectiveBlueTick(prof)
          : Boolean(fallback?.blueTick ?? existing?.blueTick),
        seatIndex: seat ? seat.seatIndex : existing?.seatIndex ?? null,
        isHostUser: uid === room.hostId,
      });
    };

    // Always include active Host, seated guests, Firestore viewers, and real-time WS viewers
    upsert(room.hostId, {
      displayName: room.hostName,
      avatarUrl: room.hostAvatar,
    });
    room.seats.forEach((s) =>
      upsert(s.uid, {
        displayName: s.displayName,
        avatarUrl: s.avatarUrl,
        vipLevel: s.vipLevel,
      })
    );
    roomViewers.forEach((v) => upsert(v.uid, v));
    wsRoomViewers.forEach((v) => upsert(v.uid, v));

    return Array.from(map.values()).sort((a, b) => {
      if (a.isHostUser) return -1;
      if (b.isHostUser) return 1;
      if (a.seatIndex !== null && b.seatIndex === null) return -1;
      if (a.seatIndex === null && b.seatIndex !== null) return 1;
      if (a.seatIndex !== null && b.seatIndex !== null) return a.seatIndex - b.seatIndex;
      return b.superVipLevel * 20 + b.vipLevel - (a.superVipLevel * 20 + a.vipLevel);
    });
  }, [room.blockedUids, room.kickedUids, room.seats, room.hostId, room.hostName, room.hostAvatar, roomViewers, wsRoomViewers, userProfileById]);

  const activeViewerCount = Math.max(liveParticipants.length, livePeerCount, 1);

  // Derived 1v1 Co-Host & 5-Minute PK Perspective (Left = This Room's Host, Right = Partner Co-Host)
  const isInCoHost1v1 = room.type === 'solo' && Boolean(activeCoHostLink);
  const coHostIsRoomA = activeCoHostLink ? activeCoHostLink.roomAId === room.id : true;
  const partnerHostUid = activeCoHostLink
    ? coHostIsRoomA
      ? activeCoHostLink.hostBUid
      : activeCoHostLink.hostAUid
    : '';
  const partnerHostName = activeCoHostLink
    ? coHostIsRoomA
      ? activeCoHostLink.hostBName
      : activeCoHostLink.hostAName
    : '';
  const partnerHostAvatar = activeCoHostLink
    ? coHostIsRoomA
      ? activeCoHostLink.hostBAvatar
      : activeCoHostLink.hostAAvatar
    : '';
  const partnerHostLevel = activeCoHostLink
    ? coHostIsRoomA
      ? activeCoHostLink.hostBLevel
      : activeCoHostLink.hostALevel
    : 1;
  const coHostPkActive = activeCoHostLink?.pkActive || null;
  const coHostPkPending = activeCoHostLink?.pkPending || null;
  const coHostLeftScore = coHostPkActive
    ? coHostIsRoomA
      ? coHostPkActive.hostAScore
      : coHostPkActive.hostBScore
    : 0;
  const coHostRightScore = coHostPkActive
    ? coHostIsRoomA
      ? coHostPkActive.hostBScore
      : coHostPkActive.hostAScore
    : 0;
  const coHostPkTotal = Math.max(1, coHostLeftScore + coHostRightScore);
  const coHostLeftPct =
    coHostLeftScore === 0 && coHostRightScore === 0
      ? 50
      : Math.max(10, Math.min(90, Math.round((coHostLeftScore / coHostPkTotal) * 100)));
  const coHostPkMins = String(Math.floor(coHostPkSecondsLeft / 60)).padStart(2, '0');
  const coHostPkSecs = String(coHostPkSecondsLeft % 60).padStart(2, '0');

  const selectedRoomUser = useMemo(() => {
    if (!selectedRoomUserUid) return null;
    const uid = selectedRoomUserUid;
    const prof = userProfileById.get(uid);
    const liveEntry = liveParticipants.find((p) => p.uid === uid);
    const seat = room.seats.find((s) => s.uid === uid) || null;
    const recentMsg = [...messages].reverse().find((m) => m.senderId === uid);

    const displayName =
      prof?.displayName ||
      liveEntry?.displayName ||
      seat?.displayName ||
      recentMsg?.senderName ||
      (uid === room.hostId ? room.hostName : 'Angel User');
    const avatarUrl =
      prof?.avatarUrl ||
      liveEntry?.avatarUrl ||
      seat?.avatarUrl ||
      recentMsg?.senderAvatar ||
      (uid === room.hostId ? room.hostAvatar : '');
    const level = prof?.level ?? liveEntry?.level ?? recentMsg?.senderLevel ?? 1;
    const vipLevel = prof
      ? getEffectiveVipLevel(prof)
      : liveEntry?.vipLevel ?? recentMsg?.senderVip ?? seat?.vipLevel ?? 0;
    const superVipLevel = prof
      ? getEffectiveSuperVipLevel(prof)
      : liveEntry?.superVipLevel ?? recentMsg?.senderSuperVip ?? 0;
    const blueTick = prof
      ? hasEffectiveBlueTick(prof)
      : Boolean(liveEntry?.blueTick ?? recentMsg?.senderBlueTick);

    const resolvedStaff = resolveStaffFlags(uid, recentMsg);
    const baseProfile: PublicProfile = prof || {
      uid,
      angelId: `AG-${uid.slice(0, 6).toUpperCase()}`,
      username:
        liveEntry?.username ||
        displayName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) ||
        'angeluser',
      displayName,
      avatarUrl,
      bio: '',
      country: 'Global',
      visibility: 'public',
      onboardingCompleted: true,
      termsAccepted: true,
      level,
      xp: 0,
      vipLevel,
      superVipLevel,
      blueTick,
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
    const fallbackProfile: PublicProfile = {
      ...baseProfile,
      isAngelAdmin: resolvedStaff.isAdmin,
      isAngelOfficial: resolvedStaff.isOfficial,
      isOfficialModerator: resolvedStaff.isModerator,
    };

    return {
      uid,
      profile: fallbackProfile,
      displayName,
      avatarUrl,
      level,
      vipLevel,
      superVipLevel,
      blueTick,
      seat,
      isTargetHost: uid === room.hostId,
      isSelf: uid === currentUser.uid,
    };
  }, [selectedRoomUserUid, userProfileById, liveParticipants, room.seats, room.hostId, room.hostName, room.hostAvatar, messages, currentUser.uid]);

  // Host Quick Actions from the Room User Profile Card — Host can assign ANY active user (viewer OR seated guest) to Top VIP Seat (#17)
  const handleCardAssignVipSeat = async (target: NonNullable<typeof selectedRoomUser>) => {
    if (!isHost || target.isTargetHost || target.seat?.seatIndex === VIP_SEAT_INDEX) return;
    setCardBusy(true);
    try {
      const targetSeat = target.seat;
      const existingVipOccupant = room.seats.find(
        (s) => s.seatIndex === VIP_SEAT_INDEX && s.uid !== target.uid
      );
      const nextVipSeat: RoomSeat = targetSeat
        ? { ...targetSeat, seatIndex: VIP_SEAT_INDEX }
        : {
            seatIndex: VIP_SEAT_INDEX,
            uid: target.uid,
            displayName: clampString(target.displayName, 60),
            avatarUrl: target.avatarUrl.length <= 350 ? target.avatarUrl : '',
            vipLevel: Math.max(0, Math.min(12, Math.floor(target.vipLevel || 0))),
            isMuted: false,
            giftsReceived: 0,
          };

      const nextSeats: RoomSeat[] = room.seats
        .filter((s) => s.uid !== target.uid && s.seatIndex !== VIP_SEAT_INDEX)
        .concat([nextVipSeat]);

      if (
        existingVipOccupant &&
        targetSeat &&
        targetSeat.seatIndex >= 1 &&
        targetSeat.seatIndex <= partyGuestCapacity
      ) {
        nextSeats.push({ ...existingVipOccupant, seatIndex: targetSeat.seatIndex });
      }

      const nextInvites = (room.seatInvites || []).filter(
        (i) => i.uid !== target.uid && i.seatIndex !== VIP_SEAT_INDEX
      );
      const nextRequests = seatRequests.filter((r) => r.uid !== target.uid);

      await updateDoc(doc(db, 'rooms', room.id), {
        seats: clampArray(nextSeats, 18),
        seatInvites: nextInvites,
        seatRequests: nextRequests,
        vipSeatAssigneeUid: target.uid,
        vipSeatAssigneeName: clampString(target.displayName, 60),
        updatedAt: serverTimestamp(),
      });
      showToast(`${target.displayName} assigned to the Top VIP Seat!`, 'gold');
      setSelectedRoomUserUid(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    } finally {
      setCardBusy(false);
    }
  };

  // Host Quick Approval / Rejection for Incoming Seat Requests
  const handleHostApproveSeatRequest = async (req: RoomSeatRequest) => {
    if (!isHost) return;
    setSeatActionBusy(true);
    try {
      const occupied = new Set(room.seats.map((s) => s.seatIndex));
      const preferred =
        req.preferredSeatIndex &&
        req.preferredSeatIndex >= 1 &&
        req.preferredSeatIndex <= partyGuestCapacity
          ? req.preferredSeatIndex
          : 0;
      let targetSeat = 0;
      if (preferred > 0 && !occupied.has(preferred) && !lockedSeatIndices.includes(preferred)) {
        targetSeat = preferred;
      } else {
        for (let i = 1; i <= partyGuestCapacity; i++) {
          if (!occupied.has(i) && !lockedSeatIndices.includes(i)) {
            targetSeat = i;
            break;
          }
        }
      }
      if (!targetSeat) {
        showToast('No open unlocked seat available right now', 'error');
        return;
      }
      const prof = userProfileById.get(req.uid);
      const cleanName = clampString(prof?.displayName || req.displayName, 60) || 'Guest';
      const cleanAvatar = (prof?.avatarUrl || req.avatarUrl || '').slice(0, 350);
      const nextSeats = clampArray(
        [
          ...room.seats.filter((s) => s.uid !== req.uid),
          {
            seatIndex: targetSeat,
            uid: req.uid,
            displayName: cleanName,
            avatarUrl: cleanAvatar,
            vipLevel: prof ? getEffectiveVipLevel(prof) : 0,
            isMuted: false,
            giftsReceived: 0,
          },
        ],
        18
      );
      await updateDoc(doc(db, 'rooms', room.id), {
        seats: nextSeats,
        seatRequests: seatRequests.filter((r) => r.uid !== req.uid),
        seatInvites: (room.seatInvites || []).filter((i) => i.uid !== req.uid),
        updatedAt: serverTimestamp(),
      });
      showToast(`${cleanName} joined Seat #${targetSeat}!`, 'gold');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    } finally {
      setSeatActionBusy(false);
    }
  };

  const handleHostRejectSeatRequest = async (uid: string) => {
    if (!isHost) return;
    setSeatActionBusy(true);
    try {
      await updateDoc(doc(db, 'rooms', room.id), {
        seatRequests: seatRequests.filter((r) => r.uid !== uid),
        updatedAt: serverTimestamp(),
      });
      showToast('Seat request declined', 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    } finally {
      setSeatActionBusy(false);
    }
  };

  const handleHostToggleSingleSeatLock = async (seatNumber: number) => {
    if (!isHost) return;
    setSeatActionBusy(true);
    try {
      const isLocked = Boolean(room.seatsLocked || lockedSeatIndices.includes(seatNumber));
      if (isLocked) {
        const baseLocked = room.seatsLocked
          ? Array.from({ length: partyGuestCapacity }, (_, i) => i + 1)
          : lockedSeatIndices;
        await updateDoc(doc(db, 'rooms', room.id), {
          seatsLocked: false,
          lockedSeatIndices: baseLocked.filter((n) => n !== seatNumber),
          updatedAt: serverTimestamp(),
        });
        showToast(`Seat #${seatNumber} unlocked`, 'gold');
      } else {
        const nextLocked = Array.from(new Set([...lockedSeatIndices, seatNumber])).sort(
          (a, b) => a - b
        );
        await updateDoc(doc(db, 'rooms', room.id), {
          lockedSeatIndices: nextLocked,
          seats: room.seats.filter((s) => s.seatIndex !== seatNumber),
          seatRequests: seatRequests.filter((r) => r.preferredSeatIndex !== seatNumber),
          updatedAt: serverTimestamp(),
        });
        showToast(`Seat #${seatNumber} locked`, 'info');
      }
      setHostSeatMenuIndex(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    } finally {
      setSeatActionBusy(false);
    }
  };

  const handleHostToggleAllSeatsLock = async () => {
    if (!isHost) return;
    setSeatActionBusy(true);
    try {
      const nextAllLocked = !room.seatsLocked;
      await updateDoc(doc(db, 'rooms', room.id), {
        seatsLocked: nextAllLocked,
        ...(nextAllLocked ? {} : { lockedSeatIndices: [] }),
        updatedAt: serverTimestamp(),
      });
      showToast(
        nextAllLocked ? 'All guest seats locked' : 'All guest seats unlocked',
        'gold'
      );
      setHostSeatMenuIndex(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    } finally {
      setSeatActionBusy(false);
    }
  };

  const handleHostToggleSeatOccupantMute = async (seatNumber: number) => {
    if (!isHost) return;
    const occ = room.seats.find((s) => s.seatIndex === seatNumber);
    if (!occ) return;
    setSeatActionBusy(true);
    try {
      const nextSeats = room.seats.map((s) =>
        s.seatIndex === seatNumber ? { ...s, isMuted: !s.isMuted } : s
      );
      await updateDoc(doc(db, 'rooms', room.id), {
        seats: nextSeats,
        updatedAt: serverTimestamp(),
      });
      showToast(
        occ.isMuted ? `Unmuted ${occ.displayName}` : `Muted ${occ.displayName}`,
        'info'
      );
      setHostSeatMenuIndex(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    } finally {
      setSeatActionBusy(false);
    }
  };

  const handleHostUnseatByNumber = async (seatNumber: number) => {
    if (!isHost) return;
    const occ = room.seats.find((s) => s.seatIndex === seatNumber);
    if (!occ) return;
    setSeatActionBusy(true);
    try {
      await updateDoc(doc(db, 'rooms', room.id), {
        seats: room.seats.filter((s) => s.seatIndex !== seatNumber),
        updatedAt: serverTimestamp(),
      });
      showToast(`Removed ${occ.displayName} from Seat #${seatNumber}`, 'info');
      setHostSeatMenuIndex(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    } finally {
      setSeatActionBusy(false);
    }
  };

  const handleCardInviteToSeat = async (target: NonNullable<typeof selectedRoomUser>) => {
    if (!isHost || target.isTargetHost || target.seat) return;
    setCardBusy(true);
    try {
      const existing = Array.isArray(room.seatInvites) ? room.seatInvites : [];
      const filtered = existing.filter((i) => i.uid !== target.uid);
      const nextInvites: RoomSeatInvite[] = [
        ...filtered,
        {
          uid: target.uid,
          displayName: clampString(target.displayName, 60),
          seatIndex: 0,
          invitedAt: new Date().toISOString(),
        },
      ].slice(-16);
      await updateDoc(doc(db, 'rooms', room.id), {
        seatInvites: nextInvites,
        updatedAt: serverTimestamp(),
      });
      void createAppNotification({
        recipientUid: target.uid,
        type: 'seat_invite',
        title: 'Party Seat Invite!',
        body: `${currentUser.displayName} invited you to take a seat in "${room.title}".`,
        targetId: room.id,
        targetRoute: 'room',
      });
      showToast(`Invited ${target.displayName} to take a seat!`, 'gold');
      setSelectedRoomUserUid(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    } finally {
      setCardBusy(false);
    }
  };

  const handleCardUnseat = async (target: NonNullable<typeof selectedRoomUser>) => {
    if (!isHost || target.isTargetHost || !target.seat) return;
    setCardBusy(true);
    try {
      const nextSeats = room.seats.filter((s) => s.uid !== target.uid);
      const patch: Record<string, unknown> = {
        seats: nextSeats,
        updatedAt: serverTimestamp(),
      };
      if (room.vipSeatAssigneeUid === target.uid) {
        patch.vipSeatAssigneeUid = '';
        patch.vipSeatAssigneeName = '';
      }
      await updateDoc(doc(db, 'rooms', room.id), patch);
      showToast(`Removed ${target.displayName} from seat`, 'info');
      setSelectedRoomUserUid(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    } finally {
      setCardBusy(false);
    }
  };

  const handleCardKickOrBlock = async (
    target: NonNullable<typeof selectedRoomUser>,
    mode: 'kick' | 'block'
  ) => {
    if (!isHost || target.isTargetHost) return;
    if (isProtectedStaffProfile(target.profile)) {
      showToast('Angel Live Admins, Officials, and Moderators cannot be kicked or blocked.', 'error');
      return;
    }
    setCardBusy(true);
    try {
      const nextSeats = room.seats.filter((s) => s.uid !== target.uid);
      const nextInvites = (room.seatInvites || []).filter((i) => i.uid !== target.uid);
      const patch: Record<string, unknown> = {
        seats: nextSeats,
        seatInvites: nextInvites,
        updatedAt: serverTimestamp(),
      };
      if (room.vipSeatAssigneeUid === target.uid) {
        patch.vipSeatAssigneeUid = '';
        patch.vipSeatAssigneeName = '';
      }
      if (mode === 'kick') {
        patch.kickedUids = clampArray(
          Array.from(new Set([...(room.kickedUids || []), target.uid])),
          100
        );
      } else {
        patch.blockedUids = clampArray(
          Array.from(new Set([...(room.blockedUids || []), target.uid])),
          100
        );
      }
      await updateDoc(doc(db, 'rooms', room.id), patch);
      void deleteDoc(doc(db, 'rooms', room.id, 'viewers', target.uid)).catch(() => undefined);
      showToast(
        mode === 'block'
          ? `Blocked ${target.displayName} from this room`
          : `Kicked ${target.displayName} from this room`,
        'info'
      );
      setSelectedRoomUserUid(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    } finally {
      setCardBusy(false);
    }
  };

  const handleCardMessageUser = async (profile: PublicProfile) => {
    setSelectedRoomUserUid(null);
    if (onMessageUser) {
      onMessageUser(profile);
      return;
    }
    await startDirectChat(profile);
    showToast(`Opened inbox chat with ${profile.displayName}`, 'gold');
  };

  const resolveMessageMeta = (m: RoomMessage) => {
    const prof = userProfileById.get(m.senderId);
    const avatar = m.senderAvatar || prof?.avatarUrl || '';
    const level = m.senderLevel || prof?.level || 1;
    const svip = m.senderSuperVip ?? (prof ? getEffectiveSuperVipLevel(prof) : 0);
    const vip = m.senderVip ?? (prof ? getEffectiveVipLevel(prof) : 0);
    return { avatar, level, svip, vip, prof };
  };

  const isSoloViewer = room.type === 'solo' && !isHost;

  const spawnTapHeartAt = (clientX: number, clientY: number) => {
    const heartId = `th_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const palette = ['#FB7185', '#F43F5E', '#F5C451', '#C084FC', '#F472B6'];
    const color = palette[Math.floor(Math.random() * palette.length)];
    setFloatingTapHearts((prev) => [
      ...prev.slice(-22),
      {
        id: heartId,
        x: clientX,
        y: clientY,
        color,
        tilt: Math.round((Math.random() - 0.5) * 36),
        scale: 0.95 + Math.random() * 0.4,
      },
    ]);
    window.setTimeout(() => {
      setFloatingTapHearts((prev) => prev.filter((h) => h.id !== heartId));
    }, 1050);
  };

  const handleStageTapHeart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (room.type !== 'solo' && room.type !== 'party') return;
    if (
      giftTrayOpen ||
      hostControlsOpen ||
      viewersSheetOpen ||
      Boolean(selectedRoomUserUid) ||
      hostExitOpen ||
      leaderboardOpen ||
      coHostModalOpen ||
      musicOpen ||
      coverModalOpen ||
      modPanelOpen ||
      Boolean(incomingCoHostInvite) ||
      Boolean(incomingPkRequest)
    ) {
      return;
    }
    const targetEl = e.target as HTMLElement | null;
    if (
      targetEl?.closest(
        'button, input, textarea, form, a, header, footer, [data-no-tap-heart="true"]'
      )
    ) {
      return;
    }

    const now = Date.now();
    const isDoubleTap = now - lastStageTapAtRef.current <= 420;
    const isBurstContinuation = now - lastTapBurstAtRef.current <= 1200;
    lastStageTapAtRef.current = now;

    if (isDoubleTap || isBurstContinuation) {
      lastTapBurstAtRef.current = now;
      setHeartsCount((c) => c + 1);
      spawnTapHeartAt(e.clientX, e.clientY);
      realtimeSocket.sendRoomHeart();
    }
  };

  const handleShareBroadcast = async () => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://angellive.app';
    const shareUrl = `${origin}/?live=${encodeURIComponent(room.id)}`;
    const shareTitle = `${room.hostName} is LIVE on Angel Live`;
    const shareText = `Join ${room.hostName}'s live broadcast "${room.title}" on Angel Live!`;

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl,
        });
        showToast('Broadcast shared!', 'gold');
        return;
      }
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'AbortError') return;
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Live broadcast link copied!', 'gold');
        return;
      }
    } catch {
      // Fallback below
    }
    showToast(`Share link: ${shareUrl}`, 'info');
  };

  const activePreviewVideoStream = useMemo<MediaStream | null>(() => {
    if (room.type === 'party') return null;
    if (isHost || isPkChallenger) {
      return localMediaStream;
    }
    return (
      remoteVideoStreams[room.hostId] ||
      Object.values(remoteVideoStreams)[0] ||
      null
    );
  }, [room.type, room.hostId, isHost, isPkChallenger, localMediaStream, remoteVideoStreams]);

  const handleLaunchPip = useCallback(async () => {
    const res = await enterSystemPip({
      videoStream: activePreviewVideoStream,
      title: room.title || hostSeatData.displayName || 'Angel Live',
      subtitle:
        room.type === 'party'
          ? `${hostSeatData.displayName} · Party Audio (${activeViewerCount} live)`
          : `${hostSeatData.displayName} · ${activeViewerCount} watching`,
      avatarUrl: hostProfile?.avatarUrl || hostSeatData.avatarUrl || '',
      isParty: room.type === 'party',
    });
    if (res.ok) {
      showToast('Floating Picture-in-Picture active', 'gold');
    } else if (onMinimize) {
      onMinimize();
      showToast('Minimized into floating mini-player', 'gold');
    } else if (res.reason) {
      showToast(res.reason, 'info');
    }
  }, [
    activePreviewVideoStream,
    room.title,
    room.type,
    hostSeatData.displayName,
    hostSeatData.avatarUrl,
    hostProfile?.avatarUrl,
    activeViewerCount,
    onMinimize,
    showToast,
  ]);

  return (
    <>
      {/* In-App Floating Mini-Player ("Keep") — lets user browse Wallet, Inbox, Profile, Store, Reels while staying LIVE / Seated */}
      {minimized && (
        <motion.div
          drag
          dragMomentum={false}
          initial={{ opacity: 0, scale: 0.88, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="fixed right-3 bottom-[84px] sm:right-5 sm:bottom-6 z-[72] w-[184px] sm:w-[216px] rounded-2xl bg-[#151026]/95 border border-[#F5C451]/55 shadow-[0_14px_38px_rgba(0,0,0,0.78)] backdrop-blur-xl overflow-hidden select-none"
        >
          {/* Clickable live visual preview (tap to expand back to full-screen) */}
          <button
            type="button"
            onClick={() => onExpand?.()}
            className="relative w-full h-[108px] sm:h-[124px] bg-gradient-to-br from-[#231444] via-[#170F2B] to-[#0B0814] flex flex-col items-center justify-center overflow-hidden cursor-pointer group"
            aria-label="Expand live room"
          >
            {activePreviewVideoStream && room.type !== 'party' ? (
              <LiveVideoView
                stream={activePreviewVideoStream}
                mirrored={(isHost || isPkChallenger) && cameraFacing === 'user'}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center justify-center gap-1.5 px-2">
                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute -inset-1.5 rounded-full border-2 border-[#F5C451]/60 animate-ping opacity-40"
                  />
                  <AngelAvatar
                    src={hostProfile?.avatarUrl || hostSeatData.avatarUrl}
                    name={hostSeatData.displayName}
                    size="sm"
                    frameId={hostProfile?.activeFrameId}
                    showBlueTick={hasEffectiveBlueTick(hostProfile)}
                  />
                </div>
                <span className="text-[10px] font-bold text-white/95 truncate max-w-[160px]">
                  {room.title}
                </span>
              </div>
            )}

            {/* Top LIVE/PARTY status pill */}
            <div className="absolute top-1.5 left-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/65 backdrop-blur-sm border border-white/15">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
              <span className="text-[9px] font-extrabold text-white uppercase tracking-wider">
                {room.type === 'party' ? 'Party' : 'Live'}
              </span>
              <span className="text-[9px] font-mono-num text-[#F5C451] font-bold">
                · {formatCompactNumber(activeViewerCount)}
              </span>
            </div>

            {/* Expand indicator */}
            <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-lg bg-black/60 border border-white/15 text-white flex items-center justify-center group-hover:bg-[#F5C451] group-hover:text-[#140D04] transition-colors">
              <Maximize2 className="w-3 h-3" />
            </span>
          </button>

          {/* Mini-Player Controls Bar */}
          <div className="px-2 py-1.5 bg-[#0F0A1D] border-t border-white/10 flex items-center justify-between gap-1">
            <span className="text-[10px] font-semibold text-[#D6CEEA] truncate flex-1">
              {hostSeatData.displayName}
            </span>

            {(isHost || Boolean(myPartySeat)) && (
              <button
                type="button"
                onClick={() => {
                  if (room.type === 'party' && myPartySeat) {
                    void toggleMySeatMic(room);
                  } else {
                    setMicOn((prev) => !prev);
                  }
                }}
                title={effectiveMicOn ? 'Mute Mic' : 'Unmute Mic'}
                className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer ${
                  effectiveMicOn
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-400/35'
                }`}
              >
                {effectiveMicOn ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleLaunchPip()}
              title="Picture-in-Picture Floating Window"
              className="w-6 h-6 rounded-lg bg-white/8 hover:bg-[#9B5CFF]/30 border border-white/12 text-[#E9D5FF] flex items-center justify-center cursor-pointer"
            >
              <PictureInPicture2 className="w-3 h-3" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (isHost) {
                  onExpand?.();
                  setHostExitOpen(true);
                } else {
                  postLeaveNotice();
                  handleStopMusic();
                  onClose();
                }
              }}
              title={isHost ? 'End or Leave Room' : 'Leave Room'}
              className="w-6 h-6 rounded-lg bg-rose-600/30 hover:bg-rose-600/55 border border-rose-400/40 text-rose-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </motion.div>
      )}

      {/* Main Full-Screen Room Stage (stays mounted & playing audio/video silently underneath when minimized!) */}
      <div
        onPointerDown={minimized ? undefined : handleStageTapHeart}
        aria-hidden={minimized ? true : undefined}
        className={
          minimized
            ? 'fixed inset-0 -z-10 w-screen h-[100dvh] opacity-0 pointer-events-none overflow-hidden select-none'
            : 'fixed inset-0 z-50 w-screen h-[100dvh] min-h-[100dvh] bg-[#090612] overflow-hidden select-none'
        }
      >
      {/* Floating Full-Screen Tap-Tap Hearts Layer */}
      {floatingTapHearts.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-30 overflow-hidden">
          <AnimatePresence>
            {floatingTapHearts.map((h) => (
              <motion.div
                key={h.id}
                initial={{ opacity: 0.98, scale: 0.4, x: h.x - 16, y: h.y - 16, rotate: h.tilt }}
                animate={{
                  opacity: 0,
                  scale: h.scale * 1.45,
                  x: h.x - 16 + h.tilt * 0.9,
                  y: h.y - 150,
                  rotate: h.tilt * 1.4,
                }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
                className="absolute top-0 left-0 drop-shadow-[0_4px_14px_rgba(244,63,94,0.65)]"
              >
                <Heart className="w-8 h-8" style={{ color: h.color, fill: h.color }} />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
      {/* Hidden HTML5 Audio Player for Party Music */}
      <audio
        ref={audioRef}
        onEnded={() => setIsMusicPlaying(false)}
        className="hidden"
      />

      {/* FULL-BLEED 100% EDGE-TO-EDGE BACKGROUND LAYER (Cover Photo / Full-Screen Live Video / PK Split) */}
      <div className="absolute inset-0 z-0 w-full h-full overflow-hidden">
        {isInCoHost1v1 ? (
          <div className="absolute inset-0 w-full h-full bg-gradient-to-b from-[#130B28] via-[#0B0718] to-[#07040F]" />
        ) : room.type === 'pk' ? (
          <div className="absolute inset-0 w-full h-full grid grid-cols-2">
            <div className="relative w-full h-full overflow-hidden">
              {isHost && camOn && localMediaStream && localMediaStream.getVideoTracks().length > 0 ? (
                <LiveVideoView
                  stream={localMediaStream}
                  mirrored={cameraFacing === 'user'}
                  className="absolute inset-0 block w-full h-full min-w-full min-h-full object-cover object-center"
                />
              ) : remoteVideoStreams[room.hostId] ? (
                <LiveVideoView
                  stream={remoteVideoStreams[room.hostId]}
                  className="absolute inset-0 block w-full h-full min-w-full min-h-full object-cover object-center"
                />
              ) : (
                <img
                  src={room.hostAvatar || effectiveCoverUrl}
                  alt={room.hostName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-[#090612]/65 via-transparent to-[#090612]/40" />
            </div>
            <div className="relative w-full h-full overflow-hidden border-l-2 border-[#F5C451]/70">
              {isPkChallenger && camOn && localMediaStream && localMediaStream.getVideoTracks().length > 0 ? (
                <LiveVideoView
                  stream={localMediaStream}
                  mirrored={cameraFacing === 'user'}
                  className="absolute inset-0 block w-full h-full min-w-full min-h-full object-cover object-center"
                />
              ) : room.pkChallengerId && remoteVideoStreams[room.pkChallengerId] ? (
                <LiveVideoView
                  stream={remoteVideoStreams[room.pkChallengerId]}
                  className="absolute inset-0 block w-full h-full min-w-full min-h-full object-cover object-center"
                />
              ) : (
                <img
                  src={room.pkChallengerAvatar || effectiveCoverUrl}
                  alt={room.pkChallengerName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-[#090612]/65 via-transparent to-[#090612]/40" />
            </div>
          </div>
        ) : (
          <div className="absolute inset-0 w-full h-full overflow-hidden">
            {camOn && isHost && localMediaStream && localMediaStream.getVideoTracks().length > 0 ? (
              <LiveVideoView
                stream={localMediaStream}
                mirrored={cameraFacing === 'user'}
                className="absolute inset-0 block w-full h-full min-w-full min-h-full object-cover object-center"
              />
            ) : !isHost && room.type === 'solo' && remoteVideoStreams[room.hostId] ? (
              <LiveVideoView
                stream={remoteVideoStreams[room.hostId]}
                className="absolute inset-0 block w-full h-full min-w-full min-h-full object-cover object-center"
              />
            ) : (
              <img
                src={effectiveCoverUrl}
                alt={room.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 block w-full h-full object-cover transition-opacity duration-500"
              />
            )}
            {/* Subtle edge-only legibility scrim for Solo Live vs richer scrim for Party covers */}
            <div
              className={`absolute inset-0 pointer-events-none ${
                room.type === 'solo'
                  ? 'bg-gradient-to-b from-black/30 via-transparent to-black/45'
                  : 'bg-gradient-to-b from-[#090612]/65 via-[#090612]/28 to-[#090612]/72'
              }`}
            />
          </div>
        )}
      </div>

      {/* Stage-Contained Feathered Gift Animation Layer (Lower 60% Party / Lower 50% Live / Full Screen, Behind or Above Seats) */}
      <GiftBurstOverlay
        activeGift={
          activeGiftBurst &&
          isFlyingStickerGift(activeGiftBurst.gift) &&
          !activeGiftBurst.gift.animationUrl
            ? null
            : activeGiftBurst
        }
        roomContext={room.type === 'party' ? 'party' : 'live'}
        contained
        bottomOffsetPx={56}
        hideSenderPill={room.type === 'party'}
      />

      {/* Flying Sticker Gift Layer (Flies directly from Sender DP to Recipient Seat DP(s)) */}
      <FlyingGiftOverlay particles={flyingGifts} />

      {/* FOREGROUND TRANSPARENT HUD STACK (100% Height: Top Header + Upper 55% Seats + Lower 40% Comments + Single-Row Bottom Bar) */}
      <div className="relative z-10 h-full w-full max-w-[100vw] sm:max-w-3xl mx-auto flex flex-col overflow-hidden">
        {/* TOP NAVIGATION HEADER — Clean & Uncrowded so Full Broadcast/Host Name + Timer Are Always Visible */}
        <header className="shrink-0 w-full max-w-full px-2 sm:px-3.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1 flex items-center justify-between gap-1.5 overflow-hidden">
          {/* Left: Host DP + Full Name + Live Duration Timer + Viewers + Rank + Follow */}
          <div className="flex items-center gap-1 min-w-0 flex-1 bg-black/38 backdrop-blur-md border border-white/12 rounded-2xl p-1 pr-1.5">
            <button
              type="button"
              onClick={() => openRoomUserCard(room.hostId)}
              data-seat-uid={room.type !== 'party' ? room.hostId : undefined}
              className="flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer"
            >
              <AngelAvatar
                src={hostProfile?.avatarUrl || room.hostAvatar}
                name={room.hostName}
                size="xs"
                frameId={hostProfile?.activeFrameId}
                showBlueTick={hasEffectiveBlueTick(hostProfile)}
              />
              <div className="min-w-0 flex-1 text-left">
                <div className="flex items-center gap-1 min-w-0">
                  <p className="text-[11px] sm:text-xs font-bold text-white truncate">
                    {room.hostName}
                  </p>
                  {(() => {
                    const hostStaff = resolveStaffFlags(room.hostId);
                    return (
                      <StaffRoleBadges
                        isAngelAdmin={hostStaff.isAdmin}
                        isAngelOfficial={hostStaff.isOfficial}
                        isOfficialModerator={hostStaff.isModerator}
                        compact
                      />
                    );
                  })()}
                  {isKycVerified(hostProfile) && <KycVerifiedBadge compact />}
                </div>
                <p className="text-[9.5px] text-[#E4DCF5] font-mono-num flex items-center gap-1 leading-tight">
                  <span className="inline-flex items-center gap-0.5 text-[#F5C451] font-bold">
                    <Clock className="w-2.5 h-2.5 shrink-0" />
                    {formatDurationClock(elapsedSeconds)}
                  </span>
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setViewersSheetOpen(true)}
              title="View live participants in this broadcast"
              aria-label={`View ${activeViewerCount} live viewers`}
              className="h-6 sm:h-7 px-1.5 sm:px-2 rounded-lg bg-white/10 hover:bg-[#9B5CFF]/30 border border-white/15 text-white flex items-center gap-0.5 text-[10px] font-mono-num font-bold cursor-pointer shrink-0 transition-colors"
            >
              <Eye className="w-2.5 h-2.5 text-[#C084FC]" />
              <span>{formatCompactNumber(activeViewerCount)}</span>
            </button>

            {room.type === 'party' && (
              <div
                title="Total Party Hearts (Double-tap anywhere on screen to send hearts)"
                aria-label={`${heartsCount} hearts`}
                className="h-6 sm:h-7 px-1.5 sm:px-2 rounded-lg bg-rose-500/20 border border-rose-400/35 text-white flex items-center gap-0.5 text-[10px] font-mono-num font-bold shrink-0"
              >
                <Heart className="w-2.5 h-2.5 text-rose-400 fill-rose-400 shrink-0" />
                <span>{formatCompactNumber(heartsCount)}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => openLeaderboard('creators')}
              title="Overall App Ranking"
              aria-label="Open overall app ranking leaderboard"
              className="w-6 h-6 sm:w-auto sm:px-2 sm:h-7 rounded-lg bg-gradient-to-r from-[#D99B26]/30 to-[#F5C451]/30 border border-[#F5C451]/45 text-[#F5C451] flex items-center justify-center gap-1 text-[10px] font-bold cursor-pointer shrink-0"
            >
              <Trophy className="w-3 h-3" />
              <span className="hidden sm:inline">Rank</span>
            </button>

            {!isHost && (
              <button
                type="button"
                onClick={() => void toggleFollow(room.hostId)}
                className={`h-6 sm:h-7 px-1.5 sm:px-2 rounded-lg text-[10px] font-bold flex items-center gap-0.5 cursor-pointer shrink-0 ${
                  isFollowingHost
                    ? 'bg-white/15 text-white'
                    : 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                }`}
              >
                {isFollowingHost ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                <span className="hidden sm:inline">{isFollowingHost ? 'Following' : 'Follow'}</span>
              </button>
            )}
          </div>

          {/* Right: Compact Solo Hearts / Party Contributors + Minimize + PiP + Exit */}
          <div className="flex items-center gap-1 shrink-0">
            {room.type === 'solo' && (
              <div
                title="Live Tap-Tap Hearts"
                aria-label={`${heartsCount} hearts`}
                className="h-7 sm:h-8 px-2 rounded-xl bg-black/42 backdrop-blur-md border border-rose-400/35 text-white flex items-center gap-1 shadow-sm shrink-0"
              >
                <Heart className="w-3 h-3 text-rose-400 fill-rose-400 shrink-0" />
                <span className="text-[10px] font-mono-num font-bold">
                  {formatCompactNumber(heartsCount)}
                </span>
              </div>
            )}

            {room.type === 'party' && (
              <button
                type="button"
                onClick={() => openLeaderboard('contributors')}
                title="Top 3 Party Contributors"
                aria-label="View Top 3 Party Contributors"
                className="flex items-center gap-0.5 px-1 py-0.5 rounded-xl bg-black/38 backdrop-blur-md border border-[#F5C451]/30 hover:border-[#F5C451]/70 transition-colors cursor-pointer"
              >
                {CONTRIBUTOR_RINGS.map((slot, idx) => {
                  const contributor = topThreeContributors[idx];
                  const contributorProfile = contributor
                    ? userProfileById.get(contributor.uid)
                    : undefined;
                  const contributorAvatar =
                    contributorProfile?.avatarUrl || contributor?.avatarUrl || '';
                  const contributorName =
                    contributorProfile?.displayName || contributor?.displayName || '';
                  return (
                    <div key={slot.rank} className="relative">
                      <div
                        className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full p-[1px] bg-gradient-to-tr ${slot.ring}`}
                      >
                        {contributor ? (
                          contributorAvatar ? (
                            <img
                              src={contributorAvatar}
                              alt={contributorName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full rounded-full object-cover border border-[#120C21]"
                            />
                          ) : (
                            <div className="w-full h-full rounded-full bg-[#241A42] border border-[#120C21] flex items-center justify-center text-[7px] font-bold text-[#F5C451]">
                              {getInitials(contributorName)}
                            </div>
                          )
                        ) : (
                          <div className="w-full h-full rounded-full bg-[#19112E] border border-[#120C21] flex items-center justify-center text-[#9B8FC0]">
                            <Crown className="w-2.5 h-2.5 opacity-60" />
                          </div>
                        )}
                      </div>
                      <span
                        className={`absolute -bottom-1 left-1/2 -translate-x-1/2 min-w-[10px] h-[10px] px-0.5 rounded-full text-[6.5px] font-extrabold font-mono-num flex items-center justify-center shadow ${slot.badge}`}
                      >
                        {slot.rank}
                      </span>
                    </div>
                  );
                })}
              </button>
            )}

            {/* Keep / Minimize into Floating In-App Mini-Player */}
            {onMinimize && (
              <button
                type="button"
                onClick={onMinimize}
                title="Keep in Mini-Player (Browse app while staying live)"
                aria-label="Minimize room to mini-player"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-black/40 backdrop-blur-md border border-[#F5C451]/35 text-[#F5C451] hover:bg-[#F5C451]/20 flex items-center justify-center cursor-pointer transition-colors shrink-0"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
            )}

            {/* System Floating Picture-in-Picture (PiP) Window */}
            <button
              type="button"
              onClick={() => void handleLaunchPip()}
              title="Picture-in-Picture (Keep running over other apps)"
              aria-label="Open floating Picture-in-Picture window"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-black/40 backdrop-blur-md border border-white/15 text-[#E9D5FF] hover:bg-[#9B5CFF]/30 hover:border-[#C084FC]/50 flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (isHost) {
                  setHostExitOpen(true);
                } else {
                  postLeaveNotice();
                  handleStopMusic();
                  onClose();
                }
              }}
              aria-label={isHost ? 'End or leave live room' : 'Exit live room'}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-black/40 backdrop-blur-md border border-white/15 text-white hover:bg-rose-500/35 hover:border-rose-400/50 flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Sub-Row Directly Beneath Host Pill: Relocated Staff/Admin Button (Left) + Room Title & Coins */}
        {(hasAnyModPower || room.roomNotice || room.type === 'party') && (
          <div className="shrink-0 px-2.5 sm:px-3.5 pb-0.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              {hasAnyModPower && (
                <button
                  type="button"
                  onClick={() => {
                    setModActionReason('');
                    setModPanelOpen(true);
                  }}
                  title="Angel Live Staff Controls"
                  aria-label="Open Staff Moderation Controls"
                  className={`h-6 px-2 rounded-lg hover:brightness-110 border flex items-center gap-1 text-[9.5px] font-extrabold cursor-pointer shrink-0 ${
                    isAngelAdmin
                      ? 'bg-gradient-to-r from-[#4C1D95]/95 to-[#B45309]/90 border-[#F5C451]/80 text-[#FFFBEB] shadow-[0_0_10px_rgba(245,196,81,0.4)]'
                      : isAngelOfficial
                      ? 'bg-gradient-to-r from-[#0369A1]/95 to-[#B45309]/85 border-sky-300/80 text-white shadow-[0_0_10px_rgba(56,189,248,0.4)]'
                      : 'bg-gradient-to-r from-emerald-700/90 to-amber-700/85 border-emerald-400/70 text-[#ECFDF5] shadow-[0_0_10px_rgba(16,185,129,0.35)]'
                  }`}
                >
                  <ShieldCheck className="w-3 h-3 text-[#FDE68A]" />
                  <span>{staffButtonLabel}</span>
                </button>
              )}
              {(room.roomNotice || room.type === 'party') && (
                <p className="text-[10.5px] font-bold text-white/95 truncate drop-shadow flex items-center gap-1.5 min-w-0">
                  <span className="text-[#F5C451] truncate">{room.title}</span>
                  {room.seatsLocked && room.type === 'party' && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded bg-amber-500/25 border border-amber-400/40 text-[8.5px] text-amber-200 font-semibold shrink-0">
                      <Lock className="w-2.5 h-2.5" />
                      Locked
                    </span>
                  )}
                </p>
              )}
            </div>
            {room.type === 'party' && (
              <span className="text-[9.5px] font-mono-num font-bold text-[#F5C451] bg-black/35 backdrop-blur-sm px-2 py-0.5 rounded-lg border border-white/10 shrink-0">
                {privateUser.coins.toLocaleString()} Coins
              </span>
            )}
          </div>
        )}

        {room.roomNotice && (
          <div className="shrink-0 px-3 pb-1">
            <div className="px-2.5 py-1 rounded-xl bg-[#F5C451]/18 backdrop-blur-md border border-[#F5C451]/35 text-[10px] font-semibold text-[#FFF4D1] flex items-center gap-1.5 truncate">
              <Megaphone className="w-3 h-3 text-[#F5C451] shrink-0" />
              <span className="truncate">{room.roomNotice}</span>
            </div>
          </div>
        )}

        {/* Special Animated VIP / Super VIP / Staff (Admin, Official, Moderator) Room Entry Ribbon Banner */}
        <AnimatePresence>
          {activeEntryBanner && (() => {
            const staffGradient = activeEntryBanner.isAdmin
              ? 'linear-gradient(95deg, #3B0764 0%, #7E22CE 52%, #D97706 100%)'
              : activeEntryBanner.isOfficial
              ? 'linear-gradient(95deg, #082F49 0%, #0284C7 55%, #D97706 100%)'
              : 'linear-gradient(95deg, #064E3B 0%, #047857 55%, #B45309 100%)';
            const staffBorder = activeEntryBanner.isAdmin
              ? '#F5C451'
              : activeEntryBanner.isOfficial
              ? '#7DD3FC'
              : '#34D399';
            const staffGlow = activeEntryBanner.isAdmin
              ? 'rgba(245,196,81,0.45)'
              : activeEntryBanner.isOfficial
              ? 'rgba(56,189,248,0.45)'
              : 'rgba(16,185,129,0.45)';
            const bgGradient = activeEntryBanner.tier?.ribbonGradient || staffGradient;
            const borderHex = activeEntryBanner.tier?.borderHex || staffBorder;
            const glowRgba = activeEntryBanner.tier?.glowRgba || staffGlow;
            const textColor = activeEntryBanner.tier?.textColor || '#FFFBEB';
            const bannerTagline =
              activeEntryBanner.tagline ||
              activeEntryBanner.tier?.entryTagline ||
              'entered the broadcast';
            return (
              <motion.div
                key={activeEntryBanner.id}
                initial={{ opacity: 0, x: -70, scale: 0.94 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 70, scale: 0.96 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="absolute top-14 left-2.5 right-2.5 z-30 pointer-events-none"
              >
                <button
                  type="button"
                  onClick={() => openRoomUserCard(activeEntryBanner.uid)}
                  style={{
                    background: bgGradient,
                    borderColor: borderHex,
                    boxShadow: `0 10px 30px ${glowRgba}`,
                  }}
                  className="pointer-events-auto max-w-sm w-full text-left rounded-2xl border px-3 py-1.5 flex items-center gap-2 relative overflow-hidden cursor-pointer"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent"
                  />
                  <AngelAvatar
                    src={activeEntryBanner.avatar}
                    name={activeEntryBanner.name}
                    size="xs"
                    frameId={activeEntryBanner.tier?.frameId}
                    showBlueTick={activeEntryBanner.blueTick}
                  />
                  <div className="min-w-0 flex-1 relative z-10">
                    <div className="flex items-center gap-1 flex-wrap">
                      {activeEntryBanner.tier && (
                        <VipRibbonBadge tierOverride={activeEntryBanner.tier} size="xs" />
                      )}
                      <span
                        style={{ color: textColor }}
                        className="text-[11px] font-extrabold truncate max-w-[130px]"
                      >
                        {activeEntryBanner.name}
                      </span>
                      <StaffRoleBadges
                        isAngelAdmin={activeEntryBanner.isAdmin}
                        isAngelOfficial={activeEntryBanner.isOfficial}
                        isOfficialModerator={activeEntryBanner.isModerator}
                        compact
                      />
                    </div>
                    <p
                      style={{ color: textColor }}
                      className="text-[9px] font-semibold opacity-95 truncate"
                    >
                      {bannerTagline}
                    </p>
                  </div>
                </button>
              </motion.div>
            );
          })()}
        </AnimatePresence>

        {/* SOLO LIVE 1v1 CO-HOST & 5-MINUTE PK SPLIT-SCREEN STAGE (Starts below top header, 52dvh height) */}
        {isInCoHost1v1 && activeCoHostLink && (
          <section className="shrink-0 w-full mt-1">
            {/* Top 1v1 Bar: PK Action / End 1v1 OR Active 5-Minute PK Score Bar */}
            {coHostPkActive ? (
              <div className="px-2.5 pb-1.5 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="font-mono-num text-[#F5C451] flex items-center gap-1">
                    <Crown className="w-3 h-3" />
                    {coHostLeftScore.toLocaleString()}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#D99B26]/35 via-[#F43F5E]/40 to-[#9B5CFF]/35 border border-[#F5C451]/60 text-white font-mono-num text-[11px] flex items-center gap-1 shadow">
                    <Swords className="w-3 h-3 text-[#F5C451]" />
                    PK {coHostPkMins}:{coHostPkSecs}
                  </span>
                  <span className="font-mono-num text-[#C084FC]">
                    {coHostRightScore.toLocaleString()}
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-[#1C1235] border border-white/15 overflow-hidden flex shadow-inner">
                  <div
                    style={{ width: `${coHostLeftPct}%` }}
                    className="h-full bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#FDE047] transition-all duration-300"
                  />
                  <div
                    style={{ width: `${100 - coHostLeftPct}%` }}
                    className="h-full bg-gradient-to-r from-[#9B5CFF] via-[#C084FC] to-[#F43F5E] transition-all duration-300"
                  />
                </div>
              </div>
            ) : (
              <div className="px-2.5 pb-1.5 flex items-center justify-between gap-2">
                <span className="px-2.5 py-1 rounded-xl bg-black/45 border border-[#F5C451]/35 text-[10px] font-bold text-[#F5C451] flex items-center gap-1">
                  <Users className="w-3 h-3" />
                  1v1 Co-Host Live
                </span>
                {isHost && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={Boolean(coHostPkPending)}
                      onClick={() => realtimeSocket.requestPk()}
                      className={`h-7 px-3 rounded-xl text-[11px] font-extrabold flex items-center gap-1 transition-all ${
                        coHostPkPending
                          ? 'bg-[#9B5CFF]/35 border border-[#C084FC]/60 text-white/80 cursor-wait'
                          : 'bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#F43F5E] text-[#140D04] shadow hover:brightness-110 active:scale-95 cursor-pointer'
                      }`}
                    >
                      <Swords className="w-3.5 h-3.5" />
                      {coHostPkPending ? 'PK Sent...' : 'PK'}
                    </button>
                    <button
                      type="button"
                      onClick={() => realtimeSocket.endCoHost()}
                      className="h-7 px-2.5 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/50 text-rose-100 text-[10px] font-bold cursor-pointer"
                    >
                      End 1v1
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 50%–55% Screen Height Dual Video Split Window */}
            <div className="relative w-full h-[52dvh] max-h-[520px] min-h-[260px] grid grid-cols-2 border-y border-[#F5C451]/40 bg-[#0D081B] overflow-hidden shadow-2xl">
              {/* LEFT HALF: Current Room's Host (Host A) */}
              <div
                className={`relative w-full h-full overflow-hidden transition-shadow ${
                  speakingUids.has(room.hostId) ? 'ring-2 ring-inset ring-emerald-400/80' : ''
                }`}
              >
                {isHost && camOn && localMediaStream && localMediaStream.getVideoTracks().length > 0 ? (
                  <LiveVideoView
                    stream={localMediaStream}
                    mirrored={cameraFacing === 'user'}
                    className="absolute inset-0 block w-full h-full object-cover object-center"
                  />
                ) : remoteVideoStreams[room.hostId] ? (
                  <LiveVideoView
                    stream={remoteVideoStreams[room.hostId]}
                    className="absolute inset-0 block w-full h-full object-cover object-center"
                  />
                ) : (
                  <img
                    src={hostProfile?.avatarUrl || room.hostAvatar || effectiveCoverUrl}
                    alt={room.hostName}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}
                <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-black/70 via-transparent to-black/25" />

                <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => openRoomUserCard(room.hostId)}
                    className="min-w-0 flex items-center gap-1.5 px-2 py-1 rounded-xl bg-black/55 backdrop-blur-md border border-[#F5C451]/45 cursor-pointer"
                  >
                    <AngelAvatar
                      src={hostProfile?.avatarUrl || room.hostAvatar}
                      name={room.hostName}
                      size="xs"
                    />
                    <span className="text-[10px] font-bold text-white truncate max-w-[82px]">
                      {room.hostName}
                    </span>
                  </button>
                  {speakingUids.has(room.hostId) && (
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399] shrink-0" />
                  )}
                </div>
              </div>

              {/* RIGHT HALF: Connected Partner Co-Host (Host B) */}
              <div
                className={`relative w-full h-full overflow-hidden border-l border-[#F5C451]/55 transition-shadow ${
                  speakingUids.has(partnerHostUid) ? 'ring-2 ring-inset ring-emerald-400/80' : ''
                }`}
              >
                {partnerHostUid && remoteVideoStreams[partnerHostUid] ? (
                  <LiveVideoView
                    stream={remoteVideoStreams[partnerHostUid]}
                    className="absolute inset-0 block w-full h-full object-cover object-center"
                  />
                ) : (
                  <img
                    src={partnerHostAvatar || ASSETS.soloSinger}
                    alt={partnerHostName}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}
                <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-black/70 via-transparent to-black/25" />

                <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => openRoomUserCard(partnerHostUid)}
                    className="min-w-0 flex items-center gap-1.5 px-2 py-1 rounded-xl bg-black/55 backdrop-blur-md border border-[#C084FC]/45 cursor-pointer"
                  >
                    <AngelAvatar
                      src={partnerHostAvatar}
                      name={partnerHostName}
                      size="xs"
                    />
                    <div className="min-w-0 text-left">
                      <p className="text-[10px] font-bold text-white truncate max-w-[78px]">
                        {partnerHostName}
                      </p>
                      <p className="text-[8px] text-[#E5D4FF] font-mono-num leading-none">
                        Co-Host · Lv.{partnerHostLevel}
                      </p>
                    </div>
                  </button>
                  {speakingUids.has(partnerHostUid) && (
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399] shrink-0" />
                  )}
                </div>
              </div>

              {/* Center VS Emblem during active PK */}
              {coHostPkActive && (
                <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-gradient-to-tr from-[#D99B26] via-[#F43F5E] to-[#9B5CFF] border-2 border-white/90 flex items-center justify-center shadow-[0_0_24px_rgba(244,63,94,0.6)]">
                  <span className="font-display text-xs font-black text-white">VS</span>
                </div>
              )}

              {/* End-of-PK Result Overlay (8s) */}
              <AnimatePresence>
                {pkResultBanner && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.88 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 backdrop-blur-[3px] p-4"
                  >
                    <div className="rounded-3xl bg-gradient-to-b from-[#251748] to-[#130B26] border border-[#F5C451]/65 px-6 py-4 text-center space-y-1.5 shadow-2xl max-w-xs w-full">
                      <Trophy className="w-8 h-8 text-[#F5C451] mx-auto" />
                      <h4 className="font-display text-base font-black text-white">
                        {pkResultBanner.isDraw
                          ? 'PK Draw!'
                          : pkResultBanner.winnerUid === room.hostId
                          ? 'Victory!'
                          : `${pkResultBanner.winnerName} Wins!`}
                      </h4>
                      <p className="text-xs font-mono-num text-[#F5C451] font-bold">
                        {(coHostIsRoomA
                          ? pkResultBanner.hostAScore
                          : pkResultBanner.hostBScore
                        ).toLocaleString()}{' '}
                        vs{' '}
                        {(coHostIsRoomA
                          ? pkResultBanner.hostBScore
                          : pkResultBanner.hostAScore
                        ).toLocaleString()}
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </section>
        )}

        {/* 1v1 PK Battle Score Bar */}
        {room.type === 'pk' && (
          <div className="shrink-0 px-3 mt-1">
            <div className="rounded-2xl bg-black/48 border border-[#F5C451]/35 backdrop-blur-md p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="font-mono-num text-[#F5C451]">
                  {room.pkHostScore.toLocaleString()} pts
                </span>
                <span className="flex items-center gap-1 text-white font-mono-num">
                  <Swords className="w-3.5 h-3.5 text-[#F5C451]" />
                  1v1 PK · {pkMins}:{pkSecs}
                </span>
                <span className="font-mono-num text-[#C084FC]">
                  {room.pkChallengerScore.toLocaleString()} pts
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-[#241A3F] overflow-hidden flex">
                <div
                  style={{ width: `${hostPct}%` }}
                  className="h-full bg-gradient-to-r from-[#D99B26] to-[#F5C451] transition-all duration-300"
                />
                <div
                  style={{ width: `${100 - hostPct}%` }}
                  className="h-full bg-gradient-to-r from-[#9B5CFF] to-[#EC4899] transition-all duration-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPkSide('host');
                    setGiftTrayOpen(true);
                  }}
                  className="min-h-[32px] rounded-xl bg-[#F5C451]/20 border border-[#F5C451]/45 text-[11px] font-bold text-[#F5C451] cursor-pointer"
                >
                  Gift {room.hostName}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPkSide('challenger');
                    setGiftTrayOpen(true);
                  }}
                  className="min-h-[32px] rounded-xl bg-[#9B5CFF]/25 border border-[#9B5CFF]/45 text-[11px] font-bold text-[#E5D4FF] cursor-pointer"
                >
                  Gift {room.pkChallengerName}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* UPPER ~55% PARTY STAGE: Top Row (Host + Dedicated VIP Seat Side-by-Side) + Normal Guest Seats Grid */}
        {room.type === 'party' && (
          <section className="shrink-0 max-h-[55%] overflow-y-auto px-2 sm:px-4 pt-1 pb-1">
            <div className="w-full max-w-xl mx-auto space-y-1.5">
              {/* Row 1: Host Seat (Left-Center) + Dedicated VIP Seat (Right-Center) + Floating Gift Burst */}
              <div className="relative flex items-start justify-center pt-1 pb-0.5">
                {/* Floating Party Gift Send Banner (Never squeezes Host & VIP seats on narrow phones) */}
                <div className="pointer-events-none absolute top-0 left-0 z-20 max-w-[175px] sm:max-w-[220px]">
                  <AnimatePresence mode="wait">
                    {activeGiftBurst && (
                      <motion.button
                        key={activeGiftBurst.replayKey}
                        type="button"
                        initial={{ opacity: 0, x: -24, scale: 0.92 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={{ opacity: 0, x: -16, scale: 0.92 }}
                        transition={{ duration: 0.25, ease: 'easeOut' }}
                        onClick={() =>
                          activeGiftBurst.senderUid && openRoomUserCard(activeGiftBurst.senderUid)
                        }
                        className="pointer-events-auto w-full text-left rounded-2xl bg-gradient-to-r from-[#1A1130]/94 via-[#2B194D]/94 to-[#D99B26]/38 backdrop-blur-md border border-[#F5C451]/65 px-2 py-1.5 shadow-[0_6px_22px_rgba(245,196,81,0.35)] flex items-center gap-1.5 cursor-pointer"
                      >
                        <GiftThumbnail
                          gift={activeGiftBurst.gift}
                          sizeClass="w-7 h-7 sm:w-8 sm:h-8 shrink-0"
                          iconClass="w-3.5 h-3.5"
                        />
                        <div className="min-w-0 flex-1 leading-tight">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="text-[9.5px] font-extrabold text-[#F5C451] truncate">
                              {activeGiftBurst.senderName}
                            </span>
                            {(activeGiftBurst.comboCount || 1) > 1 && (
                              <span className="px-1 py-[0.5px] rounded bg-gradient-to-r from-[#9B5CFF] to-[#F5C451] text-[#140D04] text-[8px] font-black font-mono-num shrink-0">
                                ×{activeGiftBurst.comboCount}
                              </span>
                            )}
                          </div>
                          <p className="text-[8.5px] text-white/95 font-semibold line-clamp-2 break-words">
                            sent <span className="text-[#FDE047]">{activeGiftBurst.gift.name}</span>
                            {activeGiftBurst.recipientName
                              ? ` to ${activeGiftBurst.recipientName}`
                              : ''}
                          </p>
                        </div>
                      </motion.button>
                    )}
                  </AnimatePresence>
                </div>

                {/* CENTER PAIR: Host Seat (Left-Center) + Dedicated Host-Assigned VIP Seat (Right-Center) */}
                <div className="flex items-start justify-center gap-6 sm:gap-10">
                  {/* Host Seat (seatIndex 0) */}
                  <div className="flex flex-col items-center">
                    <button
                      type="button"
                      onClick={() => {
                        if (isHost) {
                          void togglePartySeat(room, 0);
                        } else {
                          openRoomUserCard(hostSeatData.uid);
                        }
                      }}
                      className="relative group cursor-pointer"
                      aria-label={
                        isHost
                          ? 'Toggle Host microphone'
                          : `View Host ${hostSeatData.displayName} options`
                      }
                    >
                      <span className="absolute -top-2 left-1/2 -translate-x-1/2 z-10 px-1.5 py-[1px] rounded-md bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[8px] font-extrabold uppercase tracking-wider flex items-center gap-0.5 shadow whitespace-nowrap">
                        <Crown className="w-2.5 h-2.5" />
                        Host
                      </span>

                      <div
                        data-seat-uid={hostSeatData.uid}
                        className={`rounded-full transition-all ${
                          speakingUids.has(hostSeatData.uid) && !hostSeatData.isMuted
                            ? 'ring-3 ring-emerald-400/80 shadow-[0_0_26px_rgba(52,211,153,0.65)] scale-[1.03]'
                            : ''
                        }`}
                      >
                        <AngelAvatar
                          src={hostProfile?.avatarUrl || hostSeatData.avatarUrl}
                          name={hostSeatData.displayName}
                          size={isSixteenSeats ? 'sm' : 'md'}
                          frameId={hostProfile?.activeFrameId}
                          showBlueTick={hasEffectiveBlueTick(hostProfile)}
                        />
                      </div>

                      <span className="absolute -bottom-0.5 -left-0.5 z-30 w-5 h-5 rounded-full bg-[#120C21]/95 border border-[#F5C451]/60 flex items-center justify-center shadow">
                        {hostSeatData.isMuted ? (
                          <MicOff className="w-2.5 h-2.5 text-rose-400" />
                        ) : (
                          <Mic className="w-2.5 h-2.5 text-[#F5C451]" />
                        )}
                      </span>
                    </button>

                    <div className="mt-0.5 flex items-center justify-center gap-1 max-w-[136px]">
                      <span className="text-[10px] font-bold text-white truncate drop-shadow">
                        {hostSeatData.displayName}
                      </span>
                      <button
                        type="button"
                        onClick={() => openPartyGiftFor(hostSeatData.uid)}
                        className="px-1.5 py-[1px] rounded-md bg-black/45 backdrop-blur-sm border border-[#F5C451]/45 flex items-center gap-0.5 text-[9px] font-mono-num font-bold text-[#F5C451] cursor-pointer shrink-0"
                      >
                        <Gift className="w-2.5 h-2.5" />
                        <span>{formatCompactNumber(hostSeatData.giftsReceived || 0)}</span>
                      </button>
                    </div>
                    {(() => {
                      const hf = resolveStaffFlags(hostSeatData.uid);
                      return (
                        <StaffRoleBadges
                          isAngelAdmin={hf.isAdmin}
                          isAngelOfficial={hf.isOfficial}
                          isOfficialModerator={hf.isModerator}
                          compact
                          className="mt-0.5 justify-center scale-[0.82] origin-top"
                        />
                      );
                    })()}
                  </div>

                  {/* Dedicated Top VIP Seat (seatIndex 17 — Host-Assigned Only, Nobody Can Self-Sit) */}
                  {(() => {
                    const vipOccupant = vipSeatData;
                    const isMyVipSeat = vipOccupant?.uid === currentUser.uid;
                    const vipProfile = vipOccupant ? userProfileById.get(vipOccupant.uid) : undefined;
                    const vipAvatar = vipProfile?.avatarUrl || vipOccupant?.avatarUrl || '';
                    const vipName = vipProfile?.displayName || vipOccupant?.displayName || '';
                    return (
                      <div className="flex flex-col items-center">
                        <button
                          type="button"
                          onClick={() => {
                            if (isHost) {
                              if (vipOccupant) {
                                openRoomUserCard(vipOccupant.uid);
                              } else {
                                openHostControls('vip');
                              }
                              return;
                            }
                            if (isMyVipSeat) {
                              void togglePartySeat(room, VIP_SEAT_INDEX);
                            } else if (vipOccupant) {
                              openRoomUserCard(vipOccupant.uid);
                            } else {
                              showToast(
                                'VIP Seat is Host-assigned only — only the Host can seat someone here',
                                'info'
                              );
                            }
                          }}
                          className="relative group cursor-pointer"
                          aria-label={
                            vipOccupant
                              ? `VIP Seat: ${vipName}`
                              : isHost
                              ? 'Assign VIP Seat'
                              : 'VIP Seat (Host assigned only)'
                          }
                        >
                          <span className="absolute -top-2 left-1/2 -translate-x-1/2 z-10 px-1.5 py-[1px] rounded-md bg-gradient-to-r from-[#9B5CFF] via-[#F5C451] to-[#D99B26] text-[#140D04] text-[8px] font-extrabold uppercase tracking-wider flex items-center gap-0.5 shadow whitespace-nowrap">
                            <Crown className="w-2.5 h-2.5" />
                            VIP Seat
                          </span>

                          {vipOccupant ? (
                            <div
                              data-seat-uid={vipOccupant.uid}
                              className={`rounded-full transition-all ${
                                speakingUids.has(vipOccupant.uid) && !vipOccupant.isMuted
                                  ? 'ring-3 ring-emerald-400/80 shadow-[0_0_24px_rgba(52,211,153,0.65)] scale-[1.03]'
                                  : 'ring-2 ring-[#F5C451]/75 shadow-[0_0_18px_rgba(245,196,81,0.4)]'
                              }`}
                            >
                              <AngelAvatar
                                src={vipAvatar}
                                name={vipName}
                                size={isSixteenSeats ? 'sm' : 'md'}
                                frameId={vipProfile?.activeFrameId}
                                showBlueTick={hasEffectiveBlueTick(vipProfile)}
                              />
                            </div>
                          ) : (
                            <div
                              className={`rounded-full bg-gradient-to-br from-[#231342]/80 via-[#150C2B]/85 to-[#3D2512]/70 backdrop-blur-md border-2 border-[#F5C451]/70 group-hover:border-[#F5C451] shadow-[0_0_20px_rgba(245,196,81,0.28)] flex flex-col items-center justify-center text-[#F5C451] transition-all ${
                                isSixteenSeats
                                  ? 'w-11 h-11 sm:w-12 sm:h-12'
                                  : 'w-14 h-14 sm:w-16 sm:h-16'
                              }`}
                            >
                              {isHost ? (
                                <Crown className="w-4 h-4 sm:w-5 sm:h-5 text-[#F5C451]" />
                              ) : (
                                <Lock className="w-4 h-4 sm:w-5 sm:h-5 text-[#F5C451]/90" />
                              )}
                              <span className="text-[7.5px] font-extrabold uppercase tracking-wider mt-0.5 text-[#FDE047]">
                                {isHost ? 'Assign' : 'VIP'}
                              </span>
                            </div>
                          )}

                          {vipOccupant && (
                            <span className="absolute -bottom-0.5 -right-0.5 z-30 w-5 h-5 rounded-full bg-[#120C21]/95 border border-[#F5C451]/60 flex items-center justify-center shadow">
                              {vipOccupant.isMuted ? (
                                <MicOff className="w-2.5 h-2.5 text-rose-400" />
                              ) : (
                                <Mic className="w-2.5 h-2.5 text-[#F5C451]" />
                              )}
                            </span>
                          )}
                        </button>

                        {vipOccupant ? (
                          <>
                            <div className="mt-0.5 flex items-center justify-center gap-1 max-w-[136px]">
                              <span className="text-[10px] font-bold text-[#FDE047] truncate drop-shadow">
                                {isMyVipSeat ? `${vipName.split(' ')[0]} (You)` : vipName}
                              </span>
                              <button
                                type="button"
                                onClick={() => openPartyGiftFor(vipOccupant.uid)}
                                className="px-1.5 py-[1px] rounded-md bg-black/45 backdrop-blur-sm border border-[#F5C451]/45 flex items-center gap-0.5 text-[9px] font-mono-num font-bold text-[#F5C451] cursor-pointer shrink-0"
                              >
                                <Gift className="w-2.5 h-2.5" />
                                <span>{formatCompactNumber(vipOccupant.giftsReceived || 0)}</span>
                              </button>
                            </div>
                            {(() => {
                              const vf = resolveStaffFlags(vipOccupant.uid);
                              return (
                                <StaffRoleBadges
                                  isAngelAdmin={vf.isAdmin}
                                  isAngelOfficial={vf.isOfficial}
                                  isOfficialModerator={vf.isModerator}
                                  compact
                                  className="mt-0.5 justify-center scale-[0.82] origin-top"
                                />
                              );
                            })()}
                          </>
                        ) : (
                          <span className="mt-0.5 text-[9.5px] font-semibold text-[#F5C451] drop-shadow">
                            {isHost ? 'Tap to Assign' : 'Host VIP Only'}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Host Incoming Seat Request Live Notification Bar */}
              {isHost && seatRequests.length > 0 && (
                <div className="rounded-2xl bg-gradient-to-r from-[#D99B26]/30 via-[#1B1133]/90 to-[#9B5CFF]/30 backdrop-blur-md border border-[#F5C451]/60 px-2.5 py-1.5 flex items-center justify-between gap-2 shadow-lg">
                  <button
                    type="button"
                    onClick={() => openHostControls('invite')}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <AngelAvatar
                      src={
                        userProfileById.get(seatRequests[0].uid)?.avatarUrl ||
                        seatRequests[0].avatarUrl ||
                        ''
                      }
                      name={seatRequests[0].displayName}
                      size="xs"
                    />
                    <div className="min-w-0">
                      <p className="text-[10.5px] font-bold text-white truncate">
                        <span className="text-[#F5C451]">
                          {userProfileById.get(seatRequests[0].uid)?.displayName ||
                            seatRequests[0].displayName}
                        </span>{' '}
                        requested{' '}
                        {seatRequests[0].preferredSeatIndex &&
                        seatRequests[0].preferredSeatIndex > 0
                          ? `Seat #${seatRequests[0].preferredSeatIndex}`
                          : 'a seat'}
                      </p>
                      {seatRequests.length > 1 && (
                        <p className="text-[9px] text-[#E5D4FF]">
                          +{seatRequests.length - 1} more waiting · Tap to view all
                        </p>
                      )}
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={seatActionBusy}
                      onClick={() => void handleHostApproveSeatRequest(seatRequests[0])}
                      className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[10px] font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={seatActionBusy}
                      onClick={() => void handleHostRejectSeatRequest(seatRequests[0].uid)}
                      className="px-2 py-1 rounded-lg bg-white/15 hover:bg-rose-500/35 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              )}

              {/* Guest Seats Grid: 4 Columns, All Normal Seats #1..#8 or #1..#16 */}
              <div
                className={`grid grid-cols-4 ${
                  isSixteenSeats
                    ? 'gap-x-1 gap-y-1 sm:gap-x-2 sm:gap-y-1.5'
                    : 'gap-x-1.5 gap-y-2 sm:gap-x-3 sm:gap-y-2.5'
                }`}
              >
                {Array.from({ length: partyGuestCapacity }).map((_, offset) => {
                  const seatNumber = offset + 1;
                  const occupant = room.seats.find((s) => s.seatIndex === seatNumber);
                  const isMySeat = occupant?.uid === currentUser.uid;
                  const isSeatLocked = Boolean(
                    room.seatsLocked || lockedSeatIndices.includes(seatNumber)
                  );
                  const hasMyRequestHere =
                    !occupant &&
                    !isHost &&
                    myPendingSeatRequest?.preferredSeatIndex === seatNumber;
                  const seatLabel = `Seat ${seatNumber}`;

                  return (
                    <div key={seatNumber} className="flex flex-col items-center min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (isHost) {
                            setHostSeatMenuIndex(seatNumber);
                            return;
                          }
                          if (isMySeat) {
                            void togglePartySeat(room, seatNumber);
                            return;
                          }
                          if (occupant) {
                            openRoomUserCard(occupant.uid);
                            return;
                          }
                          if (isSeatLocked) {
                            showToast(
                              room.seatsLocked
                                ? 'All seats are locked by Host'
                                : `Seat ${seatNumber} is locked by Host`,
                              'info'
                            );
                            return;
                          }
                          if (hasMyRequestHere) {
                            void cancelPartySeatRequest(room);
                          } else {
                            void requestPartySeat(room, seatNumber);
                          }
                        }}
                        className="relative group cursor-pointer"
                      >
                        <div
                          data-seat-uid={occupant?.uid}
                          className={`relative rounded-full flex items-center justify-center transition-all ${
                            isSixteenSeats
                              ? 'w-10 h-10 sm:w-12 sm:h-12'
                              : 'w-12 h-12 sm:w-14 sm:h-14'
                          } ${
                            occupant
                              ? speakingUids.has(occupant.uid) && !occupant.isMuted
                                ? 'p-[2px] bg-gradient-to-tr from-emerald-400 via-[#F5C451] to-emerald-400 ring-2 ring-emerald-400/75 shadow-[0_0_20px_rgba(52,211,153,0.6)] scale-[1.03]'
                                : 'p-[2px] bg-gradient-to-tr from-[#9B5CFF] to-[#F5C451]/80'
                              : isSeatLocked
                              ? 'bg-black/48 backdrop-blur-sm border border-amber-400/55 text-amber-200'
                              : hasMyRequestHere
                              ? 'bg-[#F5C451]/20 backdrop-blur-sm border-2 border-[#F5C451] shadow-[0_0_14px_rgba(245,196,81,0.4)]'
                              : 'bg-black/38 backdrop-blur-sm border border-dashed border-white/30 hover:border-[#F5C451]/60'
                          }`}
                        >
                          {occupant ? (
                            (() => {
                              const occupantProfile = userProfileById.get(occupant.uid);
                              const occupantAvatar =
                                occupantProfile?.avatarUrl || occupant.avatarUrl || '';
                              const occupantName =
                                occupantProfile?.displayName || occupant.displayName;
                              return (
                                <>
                                  {occupantAvatar ? (
                                    <img
                                      src={occupantAvatar}
                                      alt={occupantName}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full rounded-full object-cover border border-[#120C21]"
                                    />
                                  ) : (
                                    <div className="w-full h-full rounded-full bg-[#241A42] border border-[#120C21] flex items-center justify-center text-[10px] font-bold text-[#F5C451]">
                                      {getInitials(occupantName)}
                                    </div>
                                  )}
                                  <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#120C21] border border-white/25 flex items-center justify-center">
                                    {occupant.isMuted ? (
                                      <MicOff className="w-2.5 h-2.5 text-rose-400" />
                                    ) : (
                                      <Mic className="w-2.5 h-2.5 text-[#F5C451]" />
                                    )}
                                  </span>
                                </>
                              );
                            })()
                          ) : (
                            <div
                              className={`flex flex-col items-center ${
                                isSeatLocked
                                  ? 'text-amber-300'
                                  : hasMyRequestHere
                                  ? 'text-[#F5C451]'
                                  : 'text-white/80 group-hover:text-[#F5C451]'
                              }`}
                            >
                              {isSeatLocked ? (
                                <Lock className="w-3.5 h-3.5 opacity-90" />
                              ) : hasMyRequestHere ? (
                                <Hand className="w-3.5 h-3.5 animate-pulse" />
                              ) : (
                                <Mic className="w-3.5 h-3.5 opacity-85" />
                              )}
                              <span className="text-[8px] font-bold leading-none mt-0.5">
                                {seatNumber}
                              </span>
                            </div>
                          )}
                        </div>
                      </button>

                      {/* Occupant Name or Seat Label */}
                      <span
                        className={`mt-0.5 text-[9px] sm:text-[10px] font-semibold truncate max-w-[74px] drop-shadow ${
                          occupant
                            ? 'text-white'
                            : isSeatLocked
                            ? 'text-amber-200/90'
                            : hasMyRequestHere
                            ? 'text-[#F5C451]'
                            : 'text-white/85'
                        }`}
                      >
                        {occupant
                          ? isMySeat
                            ? `${occupant.displayName.split(' ')[0]} (You)`
                            : occupant.displayName
                          : seatLabel}
                      </span>
                      {occupant && (() => {
                        const sf = resolveStaffFlags(occupant.uid);
                        return (
                          <StaffRoleBadges
                            isAngelAdmin={sf.isAdmin}
                            isAngelOfficial={sf.isOfficial}
                            isOfficialModerator={sf.isModerator}
                            compact
                            className="justify-center scale-[0.76] origin-top -my-0.5"
                          />
                        );
                      })()}

                      {/* Compact Per-Seat Gift Counter or Status */}
                      {occupant ? (
                        <button
                          type="button"
                          onClick={() => openPartyGiftFor(occupant.uid)}
                          className="px-1.5 py-[1px] rounded bg-black/45 backdrop-blur-sm border border-[#F5C451]/35 flex items-center gap-0.5 text-[8px] font-mono-num font-bold text-[#F5C451] cursor-pointer"
                        >
                          <Gift className="w-2 h-2 shrink-0" />
                          <span>{formatCompactNumber(occupant.giftsReceived || 0)}</span>
                        </button>
                      ) : !isSixteenSeats ? (
                        <span
                          className={`text-[8px] leading-none ${
                            isSeatLocked
                              ? 'text-amber-300/90'
                              : hasMyRequestHere
                              ? 'text-[#F5C451] font-bold'
                              : 'text-white/65'
                          }`}
                        >
                          {isSeatLocked
                            ? 'Locked'
                            : hasMyRequestHere
                            ? 'Requested'
                            : isHost
                            ? 'Tap Manage'
                            : 'Request'}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Official 5-Second Auto-Dismiss Angel Live Welcome & 18+ Safety System Message (Below Party Seats) */}
        <AnimatePresence>
          {room.type === 'party' && officialWelcomeNotice && (
            <motion.div
              key={officialWelcomeNotice.id}
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.97 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="shrink-0 px-2.5 sm:px-3.5 pt-1 pb-0.5 z-20"
            >
              <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-[#1A1033]/92 via-[#241447]/92 to-[#1D1230]/92 backdrop-blur-md border border-[#F5C451]/45 px-2.5 py-1.5 shadow-[0_6px_20px_rgba(0,0,0,0.45)]">
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 w-5 h-5 rounded-lg bg-gradient-to-tr from-[#D99B26] to-[#F5C451] text-[#140D04] flex items-center justify-center shrink-0 shadow-sm">
                    <ShieldCheck className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[9.5px] font-black uppercase tracking-wider text-[#F5C451]">
                        Angel Live Official
                      </span>
                      <span className="px-1.5 py-[1px] rounded bg-rose-500/25 border border-rose-400/50 text-[8.5px] font-extrabold text-rose-200 leading-none">
                        18+ ONLY
                      </span>
                    </div>
                    <p className="text-[10.5px] sm:text-[11px] leading-snug text-[#F4EEFF] font-medium mt-0.5">
                      Welcome{' '}
                      <span className="font-extrabold text-[#FDE047]">
                        {officialWelcomeNotice.userName}
                      </span>{' '}
                      to Angel Live Party Room! Strictly 18+ — users under 18 are not allowed. Please keep the room respectful &amp; follow official community safety rules.
                    </p>
                  </div>
                </div>
                <motion.div
                  key={`welcome-bar-${officialWelcomeNotice.id}`}
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: 5, ease: 'linear' }}
                  style={{ transformOrigin: 'left center' }}
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[#F5C451] via-[#C084FC] to-[#F43F5E]"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Audio Autoplay Unlock Prompt & Active Music Mini Bar */}
        {audioAutoplayBlocked && (
          <div className="shrink-0 px-3 py-1 flex justify-center">
            <button
              type="button"
              onClick={() => {
                rtcRef.current?.unlockAudioPlayback();
                sfuRef.current?.unlockAudioPlayback();
                setAudioAutoplayBlocked(false);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[11px] font-bold flex items-center gap-1.5 shadow-lg cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Tap to Enable Live Audio
            </button>
          </div>
        )}

        {currentTrack && (
          <div className="shrink-0 px-3 py-1">
            <div className="max-w-md mx-auto rounded-xl bg-black/48 backdrop-blur-md border border-[#9B5CFF]/40 px-2.5 py-1.5 flex items-center gap-2 shadow">
              <div
                className={`w-6 h-6 rounded-full bg-gradient-to-tr from-[#9B5CFF] to-[#F5C451] flex items-center justify-center text-white shrink-0 ${
                  isMusicPlaying && speakerOn ? 'animate-spin' : ''
                }`}
                style={{ animationDuration: '5s' }}
              >
                <Disc3 className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-white truncate">{currentTrack.title}</p>
                <p className="text-[9px] text-[#D7CEF0] truncate">
                  {currentTrack.artist}
                  {!speakerOn ? ' · Speaker Off' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleMusicPlayPause}
                aria-label={isMusicPlaying ? 'Pause music' : 'Play music'}
                className="w-7 h-7 rounded-lg bg-[#F5C451] text-[#140D04] flex items-center justify-center cursor-pointer shrink-0"
              >
                {isMusicPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={handleStopMusic}
                aria-label="Stop music"
                className="w-7 h-7 rounded-lg bg-white/12 hover:bg-rose-500/30 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <Square className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}

        {/* Incoming Host Seat Invite Banner (for invited viewer) */}
        {myPendingInvite && !isHost && (
          <div className="shrink-0 px-2.5 py-1">
            <div className="rounded-2xl bg-gradient-to-r from-[#D99B26]/35 via-[#1C1235]/88 to-[#9B5CFF]/35 backdrop-blur-md border border-[#F5C451]/60 px-3 py-2 flex items-center justify-between gap-2 shadow-lg">
              <div className="min-w-0 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#F5C451] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-white truncate">
                    Host invited you to{' '}
                    <span className="text-[#F5C451]">
                      {myPendingInvite.seatIndex === VIP_SEAT_INDEX
                        ? 'Top VIP Seat'
                        : myPendingInvite.seatIndex === 0
                        ? 'an Open Seat'
                        : `Seat #${myPendingInvite.seatIndex}`}
                    </span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleAcceptSeatInvite()}
                  className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[10px] font-extrabold cursor-pointer"
                >
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeclineSeatInvite()}
                  className="px-2 py-1 rounded-lg bg-white/15 text-white text-[10px] font-semibold cursor-pointer"
                >
                  Decline
                </button>
              </div>
            </div>
          </div>
        )}

        {/* LOWER ~40% TRANSPARENT LIVE COMMENTS ONLY (Zero gift spam, transient 5.5s join notice above) */}
        <section className="flex-1 min-h-0 flex flex-col justify-end overflow-hidden px-2.5 sm:px-4 pb-1 gap-1.5">
          {/* Transient 5.5s User Join/Leave Notice (with Admin / Official / Moderator Tags) */}
          <AnimatePresence>
            {transientJoinNotice && (() => {
              const joinStaff = resolveStaffFlags(transientJoinNotice.uid, {
                senderIsAdmin: transientJoinNotice.isAdmin,
                senderIsOfficial: transientJoinNotice.isOfficial,
                senderIsModerator: transientJoinNotice.isModerator,
              });
              const isStaffNotice =
                !transientJoinNotice.isLeft &&
                (joinStaff.isAdmin || joinStaff.isOfficial || joinStaff.isModerator);
              return (
                <motion.button
                  key={transientJoinNotice.id}
                  type="button"
                  initial={{ opacity: 0, x: -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 24 }}
                  transition={{ duration: 0.28 }}
                  onClick={() => openRoomUserCard(transientJoinNotice.uid)}
                  className={`w-fit max-w-[94%] rounded-2xl px-2.5 py-1 backdrop-blur-md border text-[11px] flex items-center gap-1.5 cursor-pointer shrink-0 ${
                    transientJoinNotice.isLeft
                      ? 'bg-rose-950/55 border-rose-400/30 text-rose-100/95'
                      : isStaffNotice
                      ? joinStaff.isAdmin
                        ? 'bg-gradient-to-r from-[#3B0764]/85 via-[#581C87]/80 to-[#92400E]/75 border-[#F5C451]/70 text-[#FFFBEB] shadow-[0_4px_16px_rgba(245,196,81,0.3)]'
                        : joinStaff.isOfficial
                        ? 'bg-gradient-to-r from-[#082F49]/85 via-[#0369A1]/80 to-[#92400E]/70 border-sky-300/70 text-white shadow-[0_4px_16px_rgba(56,189,248,0.3)]'
                        : 'bg-gradient-to-r from-[#064E3B]/85 via-[#047857]/80 to-[#92400E]/70 border-emerald-400/70 text-[#ECFDF5] shadow-[0_4px_16px_rgba(16,185,129,0.3)]'
                      : 'bg-black/48 border-[#C084FC]/35 text-white/95'
                  }`}
                >
                  {transientJoinNotice.avatar ? (
                    <img
                      src={transientJoinNotice.avatar}
                      alt={transientJoinNotice.name}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover border border-white/25 shrink-0"
                    />
                  ) : (
                    <div className="w-5 h-5 rounded-full bg-[#241A42] border border-white/25 flex items-center justify-center text-[8px] font-bold text-[#F5C451] shrink-0">
                      {getInitials(transientJoinNotice.name)}
                    </div>
                  )}
                  <div className="flex items-center gap-1 flex-wrap min-w-0">
                    <span className="font-bold text-[#F5C451] inline-flex items-center gap-0.5 truncate max-w-[115px]">
                      {transientJoinNotice.name}
                      {transientJoinNotice.blueTick && <BlueTickBadge size="xs" />}
                    </span>
                    <StaffRoleBadges
                      isAngelAdmin={joinStaff.isAdmin}
                      isAngelOfficial={joinStaff.isOfficial}
                      isOfficialModerator={joinStaff.isModerator}
                      compact
                    />
                    <span className="px-1 py-[0.5px] rounded bg-[#9B5CFF]/40 text-[#F1E8FF] text-[8px] font-bold font-mono-num">
                      Lv.{transientJoinNotice.level}
                    </span>
                    {transientJoinNotice.svip > 0 ? (
                      <VipRibbonBadge superVipLevel={transientJoinNotice.svip} size="xs" />
                    ) : transientJoinNotice.vip > 0 ? (
                      <VipRibbonBadge vipLevel={transientJoinNotice.vip} size="xs" />
                    ) : null}
                    <span className={transientJoinNotice.isLeft ? 'text-rose-200' : 'text-white/90'}>
                      {transientJoinNotice.text}
                    </span>
                  </div>
                </motion.button>
              );
            })()}
          </AnimatePresence>

          <div className="max-h-full overflow-y-auto space-y-1.5 pr-0.5">
            {chatOnlyMessages.map((m) => {
              const { avatar, level, svip, vip } = resolveMessageMeta(m);
              const isMine = m.senderId === currentUser.uid;
              const isRegularComment = m.senderId !== 'system';
              const canEdit = isMine && isRegularComment;
              const canDelete =
                m.senderId !== 'system' &&
                (isMine || isHost || isSuperAdmin || hasModPower('mod.clear_chat'));
              const senderStaff = resolveStaffFlags(m.senderId, m);
              const isSenderAdmin = senderStaff.isAdmin;
              const isSenderOfficial = senderStaff.isOfficial;
              const isSenderMod = senderStaff.isModerator;

              // Regular Comment Row: DP + Name + Staff Tags + Level + VIP/SVIP on top, comment text below
              const isEditingThis = editingMsgId === m.id;
              return (
                <div
                  key={m.id}
                  className="max-w-[94%] w-fit rounded-2xl px-2.5 py-1.5 backdrop-blur-[5px] border bg-black/38 border-white/12 text-white text-[11px] leading-snug"
                >
                  <div className="flex items-start gap-2">
                    {/* User DP — opens Role-Aware Room User Profile Card */}
                    <button
                      type="button"
                      onClick={() => openRoomUserCard(m.senderId)}
                      disabled={m.senderId === 'system'}
                      className={`shrink-0 mt-0.5 ${m.senderId === 'system' ? 'cursor-default' : 'cursor-pointer'}`}
                    >
                      {avatar ? (
                        <img
                          src={avatar}
                          alt={m.senderName}
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded-full object-cover border border-[#F5C451]/40"
                        />
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-[#241A42] border border-[#F5C451]/40 flex items-center justify-center text-[9px] font-bold text-[#F5C451]">
                          {getInitials(m.senderName)}
                        </div>
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      {/* Header line: Name + Staff Badges + Level + VIP/SVIP + Edit/Delete */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 flex-wrap min-w-0">
                          <button
                            type="button"
                            onClick={() => openRoomUserCard(m.senderId)}
                            disabled={m.senderId === 'system'}
                            className={`font-bold text-[#F5C451] inline-flex items-center gap-0.5 truncate max-w-[125px] ${
                              m.senderId === 'system' ? 'cursor-default' : 'cursor-pointer hover:underline'
                            }`}
                          >
                            {m.senderName}
                            {m.senderBlueTick && <BlueTickBadge size="xs" />}
                          </button>
                          <StaffRoleBadges
                            isAngelAdmin={isSenderAdmin}
                            isAngelOfficial={isSenderOfficial}
                            isOfficialModerator={isSenderMod}
                            compact
                          />
                          {m.senderId !== 'system' && (
                            <span className="px-1 py-[0.5px] rounded bg-[#9B5CFF]/35 text-[#F1E8FF] text-[8px] font-bold font-mono-num">
                              Lv.{level}
                            </span>
                          )}
                          {svip > 0 ? (
                            <VipRibbonBadge superVipLevel={svip} size="xs" />
                          ) : vip > 0 ? (
                            <VipRibbonBadge vipLevel={vip} size="xs" />
                          ) : null}
                          {m.edited && (
                            <span className="text-[8px] text-white/55 italic">(edited)</span>
                          )}
                        </div>

                        {(canEdit || canDelete) && !isEditingThis && (
                          <div className="flex items-center gap-1 shrink-0">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMsgId(m.id);
                                  setEditingText(m.text);
                                }}
                                title="Edit my comment"
                                aria-label="Edit comment"
                                className="p-1 rounded-md bg-white/10 hover:bg-white/20 text-white/80 hover:text-[#F5C451] cursor-pointer"
                              >
                                <Pencil className="w-2.5 h-2.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteMessage(m)}
                                title="Delete comment"
                                aria-label="Delete comment"
                                className="p-1 rounded-md bg-white/10 hover:bg-rose-500/35 text-white/80 hover:text-rose-200 cursor-pointer"
                              >
                                <Trash2 className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Comment Body OR Inline Edit Input */}
                      {isEditingThis ? (
                        <div className="mt-1 flex items-center gap-1">
                          <input
                            type="text"
                            maxLength={300}
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSaveEditedMessage(m);
                              } else if (e.key === 'Escape') {
                                setEditingMsgId(null);
                              }
                            }}
                            className="flex-1 min-w-[140px] px-2 py-1 rounded-lg bg-black/55 border border-[#F5C451]/60 text-[11px] text-white focus:outline-none"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveEditedMessage(m)}
                            aria-label="Save edited comment"
                            className="p-1.5 rounded-lg bg-[#F5C451] text-[#140D04] cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            aria-label="Cancel edit"
                            className="p-1.5 rounded-lg bg-white/15 text-white cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <p className="text-[11px] text-white/95 break-words mt-0.5 drop-shadow-sm">
                          {m.text}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>
        </section>

        {/* Sleek Transparent Comment Composer (Host / Party / PK popup; Solo Live Viewer uses inline bar below) */}
        {chatComposerOpen && !isSoloViewer && (
          <form
            onSubmit={handleSendChat}
            className="shrink-0 px-2.5 sm:px-4 pb-1.5 flex items-center gap-1.5"
          >
            <input
              ref={chatInputRef}
              type="text"
              maxLength={300}
              disabled={Boolean(room.chatLocked && !isHost && !isSuperAdmin)}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={
                room.chatLocked && !isHost && !isSuperAdmin
                  ? 'Comments locked by Host...'
                  : 'Write a comment...'
              }
              className="flex-1 h-9 px-3.5 rounded-2xl bg-black/58 backdrop-blur-md border border-white/20 text-xs text-white placeholder:text-white/55 focus:outline-none focus:border-[#F5C451]"
            />
            <button
              type="submit"
              aria-label="Send comment"
              className="w-9 h-9 rounded-2xl bg-gradient-to-r from-[#9B5CFF] to-[#C084FC] text-white flex items-center justify-center cursor-pointer shrink-0 shadow"
            >
              <Send className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setChatComposerOpen(false)}
              aria-label="Close comment input"
              className="w-9 h-9 rounded-2xl bg-black/50 backdrop-blur-md border border-white/15 text-white/85 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
        )}

        {/* BOTTOM CONTROL BAR: Clean Solo Live Viewer Bar (Comment Bar + Share Broadcast + Gift Box) vs Full Host / Party Controls */}
        {isSoloViewer ? (
          <footer className="shrink-0 w-full max-w-full px-2 sm:px-4 pt-1 pb-[max(0.65rem,env(safe-area-inset-bottom))] flex items-center gap-1.5 sm:gap-2 flex-nowrap">
            {/* 1. Inline Comment Bar */}
            <form
              onSubmit={handleSendChat}
              className="flex-1 min-w-0 h-10 px-3 rounded-2xl bg-black/48 backdrop-blur-md border border-white/18 focus-within:border-[#F5C451]/70 flex items-center gap-2 transition-colors"
            >
              <MessageCircle className="w-4 h-4 text-white/65 shrink-0" />
              <input
                ref={chatInputRef}
                type="text"
                maxLength={300}
                disabled={Boolean(room.chatLocked && !isSuperAdmin)}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={
                  room.chatLocked && !isSuperAdmin
                    ? 'Comments locked by Host...'
                    : 'Say something...'
                }
                className="flex-1 min-w-0 bg-transparent text-xs text-white placeholder:text-white/60 focus:outline-none"
              />
              {chatInput.trim().length > 0 && (
                <button
                  type="submit"
                  aria-label="Send comment"
                  className="w-7 h-7 rounded-xl bg-gradient-to-r from-[#9B5CFF] to-[#C084FC] text-white flex items-center justify-center cursor-pointer shrink-0 shadow"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            {/* 2. Share Broadcast */}
            <button
              type="button"
              onClick={() => void handleShareBroadcast()}
              title="Share Live Broadcast"
              aria-label="Share Live Broadcast"
              className="w-10 h-10 sm:w-auto sm:px-3 rounded-xl bg-black/45 backdrop-blur-md border border-white/18 hover:border-[#F5C451]/60 text-white flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <Share2 className="w-4 h-4 text-[#F5C451]" />
              <span className="hidden sm:inline text-[11px] font-semibold">Share</span>
            </button>

            {/* 3. Gift Box (+ Floating Circular Rapid Stage Combo Button up to ×1000) */}
            <div className="relative shrink-0">
              <AnimatePresence>
                {stageCombo &&
                  stageCombo.count < 1000 &&
                  privateUser.coins >=
                    stageCombo.gift.price * Math.max(1, stageCombo.partyRecipientUids.length) && (
                    <motion.button
                      key="stage-combo-btn"
                      type="button"
                      initial={{ opacity: 0, scale: 0.65, y: 14 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.65, y: 14 }}
                      whileTap={{ scale: 0.88 }}
                      onClick={handleStageComboTap}
                      title={`Rapid Combo ${stageCombo.gift.name} (Up to ×1000)`}
                      className="absolute bottom-[calc(100%+12px)] right-0 z-30 w-16 h-16 rounded-full bg-gradient-to-br from-[#7C3AED] via-[#C026D3] to-[#F5C451] text-white shadow-[0_0_28px_rgba(245,196,81,0.7)] border-2 border-[#FEF08A] flex flex-col items-center justify-center cursor-pointer select-none"
                    >
                      <svg
                        key={stageCombo.count}
                        className="absolute -inset-[3px] w-[calc(100%+6px)] h-[calc(100%+6px)] -rotate-90 pointer-events-none"
                        viewBox="0 0 68 68"
                      >
                        <motion.circle
                          cx="34"
                          cy="34"
                          r="31"
                          fill="none"
                          stroke="#FEF08A"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeDasharray={195}
                          initial={{ strokeDashoffset: 0 }}
                          animate={{ strokeDashoffset: 195 }}
                          transition={{ duration: 5.5, ease: 'linear' }}
                        />
                      </svg>
                      <span className="text-[9px] font-black uppercase tracking-wider text-[#FEF08A] leading-none">
                        COMBO
                      </span>
                      <span className="font-mono-num text-sm font-black text-white leading-tight drop-shadow">
                        ×{stageCombo.count}
                      </span>
                      <span className="font-mono-num text-[8px] font-bold text-[#FEF08A] leading-none">
                        {(
                          stageCombo.gift.price * Math.max(1, stageCombo.partyRecipientUids.length)
                        ).toLocaleString()}
                      </span>
                    </motion.button>
                  )}
              </AnimatePresence>

              <button
                type="button"
                onClick={() => setGiftTrayOpen(true)}
                title="Send Gift"
                aria-label="Send Gift"
                className="w-10 h-10 sm:w-auto sm:px-3.5 rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-extrabold text-xs flex items-center justify-center gap-1 shadow-[0_4px_18px_rgba(245,196,81,0.4)] hover:brightness-110 active:scale-95 transition-all cursor-pointer shrink-0"
              >
                <Gift className="w-4 h-4" />
                <span className="hidden sm:inline">Gift</span>
              </button>
            </div>
          </footer>
        ) : (
        <footer className="shrink-0 w-full max-w-full px-2 sm:px-4 pt-1 pb-[max(0.65rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-1.5">
          {/* Scrollable Left/Center Control Rail (Evenly distributed on mobile, never pushes Gift off-screen) */}
          <div className="flex-1 min-w-0 flex items-center justify-between sm:justify-start gap-1.5 overflow-x-auto no-scrollbar py-1 px-0.5">
            {/* 1. Comment Trigger */}
            <button
              type="button"
              onClick={() => setChatComposerOpen((o) => !o)}
              title="Write comment"
              aria-label="Toggle comment input"
              className={`w-9 h-9 sm:w-auto sm:px-3 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
                chatComposerOpen
                  ? 'bg-[#9B5CFF]/45 border-[#C084FC] text-white'
                  : 'bg-black/42 border-white/18 text-white hover:border-[#F5C451]/60'
              }`}
            >
              <MessageCircle className="w-4 h-4" />
              <span className="hidden sm:inline text-[11px] font-semibold">Chat</span>
            </button>

            {/* 2. Mic On/Off */}
            <button
              type="button"
              onClick={() => {
                if (room.type === 'party' && myPartySeat) {
                  void toggleMySeatMic(room);
                } else {
                  setMicOn((m) => !m);
                }
              }}
              title={effectiveMicOn ? 'Mute my mic' : 'Unmute my mic'}
              aria-label={effectiveMicOn ? 'Mute microphone' : 'Unmute microphone'}
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                effectiveMicOn
                  ? 'bg-black/42 border-white/18 text-white hover:border-[#F5C451]/60'
                  : 'bg-rose-500/30 border-rose-400/55 text-rose-200'
              }`}
            >
              {effectiveMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>

            {/* 3. Speaker On/Off */}
            <button
              type="button"
              onClick={() => {
                const next = !speakerOn;
                setSpeakerOn(next);
                showToast(next ? 'Room Speaker ON' : 'Room Speaker OFF', 'info');
              }}
              title={speakerOn ? 'Turn speaker off' : 'Turn speaker on'}
              aria-label={speakerOn ? 'Turn speaker off' : 'Turn speaker on'}
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                speakerOn
                  ? 'bg-black/42 border-white/18 text-[#F5C451] hover:border-[#F5C451]/60'
                  : 'bg-rose-500/30 border-rose-400/55 text-rose-200'
              }`}
            >
              {speakerOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            {/* Viewer Seat Request Button (Party Viewers Not Seated Yet) */}
            {room.type === 'party' && !isHost && !myPartySeat && (
              <button
                type="button"
                onClick={() => {
                  if (myPendingSeatRequest) {
                    void cancelPartySeatRequest(room);
                  } else {
                    void requestPartySeat(room, 0);
                  }
                }}
                title={myPendingSeatRequest ? 'Cancel seat request' : 'Request a seat'}
                aria-label={myPendingSeatRequest ? 'Cancel seat request' : 'Request a seat'}
                className={`relative h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl backdrop-blur-md border flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors ${
                  myPendingSeatRequest
                    ? 'bg-[#F5C451]/28 border-[#F5C451] text-[#FDE047]'
                    : 'bg-[#9B5CFF]/30 border-[#C084FC]/60 hover:border-[#F5C451] text-white'
                }`}
              >
                <Hand className={`w-3.5 h-3.5 ${myPendingSeatRequest ? 'animate-pulse' : ''}`} />
                <span className="text-[10.5px] sm:text-[11px] font-bold whitespace-nowrap">
                  {myPendingSeatRequest ? 'Requested' : 'Request'}
                </span>
              </button>
            )}

            {/* 4, 5, 6. Host Party Buttons: Invite/Requests, Mute All, Music, Cover Photo */}
            {room.type === 'party' && isHost && (
              <>
                <button
                  type="button"
                  onClick={() => openHostControls('invite')}
                  title="Invite Viewers & Seat Requests"
                  aria-label="Invite Viewers and Seat Requests"
                  className={`relative w-9 h-9 sm:w-auto sm:px-2.5 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors ${
                    seatRequests.length > 0
                      ? 'bg-[#F5C451]/28 border-[#F5C451] text-[#FDE047]'
                      : 'bg-black/42 border-white/18 text-emerald-300 hover:border-emerald-400/60'
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  <span className="hidden sm:inline text-[11px] font-bold text-white">Invite</span>
                  {seatRequests.length > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-extrabold font-mono-num flex items-center justify-center shadow">
                      {seatRequests.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void toggleMuteAllPartyGuests(room)}
                  title={allGuestsMuted ? 'Unmute all guests' : 'Mute all guest seats'}
                  aria-label={allGuestsMuted ? 'Unmute all guests' : 'Mute all guests'}
                  className={`relative w-9 h-9 sm:w-auto sm:px-2.5 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors ${
                    allGuestsMuted
                      ? 'bg-amber-500/30 border-amber-400/65 text-amber-200'
                      : 'bg-black/42 border-white/18 text-white hover:border-rose-400/60'
                  }`}
                >
                  <Users className="w-3.5 h-3.5 text-rose-400" />
                  <span className="hidden sm:inline text-[11px] font-semibold">
                    {allGuestsMuted ? 'Unmute' : 'Mute All'}
                  </span>
                  <span className="sm:hidden absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-rose-500 text-white text-[7px] font-extrabold flex items-center justify-center">
                    {allGuestsMuted ? '!' : '×'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setMusicOpen(true)}
                  title="Party Music"
                  aria-label="Open Party Music"
                  className={`w-9 h-9 sm:w-auto sm:px-2.5 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors ${
                    currentTrack && isMusicPlaying
                      ? 'bg-[#9B5CFF]/40 border-[#C084FC] text-white'
                      : 'bg-black/42 border-white/18 text-[#C084FC] hover:border-[#C084FC]/60'
                  }`}
                >
                  <Music className="w-4 h-4" />
                  <span className="hidden sm:inline text-[11px] font-semibold text-white">Music</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCoverModalOpen(true)}
                  title="Change Cover Photo"
                  aria-label="Change Cover Photo"
                  className="w-9 h-9 sm:w-auto sm:px-2.5 sm:h-10 rounded-xl bg-black/42 backdrop-blur-md border border-white/18 hover:border-[#F5C451]/60 text-[#F5C451] flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span className="hidden sm:inline text-[11px] font-semibold text-white">Cover</span>
                </button>
              </>
            )}

            {/* Camera & Flip for Solo / PK Broadcasters */}
            {canBroadcastVideo && (
              <>
                <button
                  type="button"
                  onClick={() => setCamOn((c) => !c)}
                  title={camOn ? 'Turn camera off' : 'Turn camera on'}
                  aria-label={camOn ? 'Turn camera off' : 'Turn camera on'}
                  className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                    camOn
                      ? 'bg-[#F5C451] border-[#F5C451] text-[#140D04]'
                      : 'bg-black/42 border-white/18 text-white'
                  }`}
                >
                  {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                </button>
                {camOn && (
                  <button
                    type="button"
                    onClick={async () => {
                      const updated =
                        activeEngine === 'cloudflare_sfu'
                          ? await sfuRef.current?.flipCamera()
                          : await rtcRef.current?.flipCamera();
                      if (updated) {
                        setLocalMediaStream(new MediaStream(updated.getTracks()));
                        const nextFacing =
                          activeEngine === 'cloudflare_sfu'
                            ? sfuRef.current?.getFacingMode()
                            : rtcRef.current?.getFacingMode();
                        if (nextFacing) setCameraFacing(nextFacing);
                      }
                    }}
                    title="Switch Camera"
                    aria-label="Switch Front or Back Camera"
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-black/42 backdrop-blur-md border border-white/18 text-[#F5C451] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <SwitchCamera className="w-4 h-4" />
                  </button>
                )}
              </>
            )}

            {/* Solo Live Host Co-Host Invite Button (Only visible to Solo Live Host when not yet in 1v1) */}
            {room.type === 'solo' && isHost && !isInCoHost1v1 && (
              <button
                type="button"
                onClick={() => setCoHostModalOpen(true)}
                title="Invite Active Solo Host for 1v1 Co-Host"
                aria-label="Invite Co-Host"
                className={`relative w-9 h-9 sm:w-auto sm:px-2.5 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors ${
                  outgoingCoHostInvite
                    ? 'bg-[#9B5CFF]/45 border-[#C084FC] text-white'
                    : 'bg-gradient-to-r from-[#9B5CFF]/35 to-[#D99B26]/35 border-[#C084FC]/60 hover:border-[#F5C451] text-[#FDE047]'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                <span className="hidden sm:inline text-[11px] font-bold text-white">Co-Host</span>
                {outgoingCoHostInvite && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#F5C451] animate-pulse" />
                )}
              </button>
            )}

            {/* 7. HOST CONTROLS BUTTON (VIP Seat, Invite, Kick, Block, Clear Chat, Broadcast Settings) */}
            {isHost && (
              <button
                type="button"
                onClick={() => openHostControls('vip')}
                title="Host Room Controls (VIP Seat, Invite, Moderation, Broadcast)"
                aria-label="Open Host Controls"
                className="w-9 h-9 sm:w-auto sm:px-2.5 sm:h-10 rounded-xl bg-[#F5C451]/22 backdrop-blur-md border border-[#F5C451]/60 hover:bg-[#F5C451]/35 text-[#F5C451] flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors"
              >
                <Sliders className="w-4 h-4" />
                <span className="hidden sm:inline text-[11px] font-bold">Controls</span>
              </button>
            )}
          </div>

          {/* Right Pinned Primary Zone: PK Like + Gift (Party & Solo use full-screen double-tap & top header heart counter) */}
          <div className="shrink-0 flex items-center gap-1.5">
            {/* 8. Like / Heart (PK only — Solo & Party use full-screen Double-Tap & upper header counter) */}
            {room.type === 'pk' && (
              <button
                type="button"
                onClick={() => {
                  setHeartsCount((c) => c + 1);
                  realtimeSocket.sendRoomHeart();
                }}
                title="Send Like"
                aria-label="Send Like"
                className="relative w-9 h-9 sm:w-auto sm:px-2.5 sm:h-10 rounded-xl bg-black/42 backdrop-blur-md border border-white/18 hover:border-rose-400/60 text-white flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer shrink-0"
              >
                <Heart className="w-4 h-4 text-rose-400 fill-rose-400" />
                <span className="hidden sm:inline text-[11px] font-mono-num font-bold">
                  {heartsCount}
                </span>
                {heartsCount > 0 && (
                  <span className="sm:hidden absolute -top-1 -right-1 min-w-[15px] h-[15px] px-0.5 rounded-full bg-rose-500 text-white text-[8px] font-mono-num font-bold flex items-center justify-center">
                    {heartsCount > 99 ? '99+' : heartsCount}
                  </span>
                )}
              </button>
            )}

            {/* 9. Send Gift (+ Floating Circular Rapid Stage Combo Button up to ×1000) */}
            <div className="relative shrink-0">
              <AnimatePresence>
                {stageCombo &&
                  stageCombo.count < 1000 &&
                  privateUser.coins >=
                    stageCombo.gift.price * Math.max(1, stageCombo.partyRecipientUids.length) && (
                    <motion.button
                      key="stage-combo-btn"
                      type="button"
                      initial={{ opacity: 0, scale: 0.65, y: 14 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.65, y: 14 }}
                      whileTap={{ scale: 0.88 }}
                      onClick={handleStageComboTap}
                      title={`Rapid Combo ${stageCombo.gift.name} (Up to ×1000)`}
                      className="absolute bottom-[calc(100%+12px)] right-0 z-30 w-16 h-16 rounded-full bg-gradient-to-br from-[#7C3AED] via-[#C026D3] to-[#F5C451] text-white shadow-[0_0_28px_rgba(245,196,81,0.7)] border-2 border-[#FEF08A] flex flex-col items-center justify-center cursor-pointer select-none"
                    >
                      <svg
                        key={stageCombo.count}
                        className="absolute -inset-[3px] w-[calc(100%+6px)] h-[calc(100%+6px)] -rotate-90 pointer-events-none"
                        viewBox="0 0 68 68"
                      >
                        <motion.circle
                          cx="34"
                          cy="34"
                          r="31"
                          fill="none"
                          stroke="#FEF08A"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeDasharray={195}
                          initial={{ strokeDashoffset: 0 }}
                          animate={{ strokeDashoffset: 195 }}
                          transition={{ duration: 5.5, ease: 'linear' }}
                        />
                      </svg>
                      <span className="text-[9px] font-black uppercase tracking-wider text-[#FEF08A] leading-none">
                        COMBO
                      </span>
                      <span className="font-mono-num text-sm font-black text-white leading-tight drop-shadow">
                        ×{stageCombo.count}
                      </span>
                      <span className="font-mono-num text-[8px] font-bold text-[#FEF08A] leading-none">
                        {(
                          stageCombo.gift.price * Math.max(1, stageCombo.partyRecipientUids.length)
                        ).toLocaleString()}
                      </span>
                    </motion.button>
                  )}
              </AnimatePresence>

              <button
                type="button"
                onClick={() => setGiftTrayOpen(true)}
                title="Send Gift"
                aria-label="Send Gift"
                className="w-9 h-9 sm:w-auto sm:px-3.5 sm:h-10 rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-extrabold text-xs flex items-center justify-center gap-1 shadow-[0_4px_18px_rgba(245,196,81,0.4)] hover:brightness-110 active:scale-95 transition-all cursor-pointer shrink-0"
              >
                <Gift className="w-4 h-4" />
                <span className="hidden sm:inline">Gift</span>
              </button>
            </div>
          </div>
        </footer>
        )}
      </div>

      {/* Host Controls Sheet (VIP Seat Assignment, Seat Invites, Kick/Block, Clear History, Broadcast Settings) */}
      {isHost && (
        <PartyHostControlsModal
          open={hostControlsOpen}
          onClose={() => {
            setHostControlsOpen(false);
            setHostControlsInviteSeat(null);
          }}
          room={room}
          hostLevel={currentUser.level}
          allUsers={allUsers}
          roomViewers={roomViewers}
          messages={messages}
          initialTab={hostControlsTab}
          initialInviteSeatIndex={hostControlsInviteSeat}
          focusUserUid={hostControlsFocusUid}
          allGuestsMuted={allGuestsMuted}
          onToggleMuteAll={() => void toggleMuteAllPartyGuests(room)}
          onOpenMusic={() => setMusicOpen(true)}
          onOpenCover={() => setCoverModalOpen(true)}
          onRequestEndRoom={() => setHostExitOpen(true)}
          onClearedHistory={() => setMessages([])}
          showToast={showToast}
        />
      )}

      {/* Host Direct-Tap Seat Quick Action Sheet (Lock / Unlock Seat, Invite Viewer, Mute / Unseat, Lock All) */}
      {isHost && hostSeatMenuIndex !== null && (
        (() => {
          const seatNum = hostSeatMenuIndex;
          const occ = room.seats.find((s) => s.seatIndex === seatNum) || null;
          const isLocked = Boolean(room.seatsLocked || lockedSeatIndices.includes(seatNum));
          const occProf = occ ? userProfileById.get(occ.uid) : undefined;
          return (
            <div
              className="fixed inset-0 z-[73] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
              onClick={() => setHostSeatMenuIndex(null)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm rounded-3xl bg-[#161028] border border-white/15 p-4 sm:p-5 space-y-3 shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {occ ? (
                      <AngelAvatar
                        src={occProf?.avatarUrl || occ.avatarUrl}
                        name={occProf?.displayName || occ.displayName}
                        size="sm"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-2xl bg-[#F5C451]/15 border border-[#F5C451]/45 flex items-center justify-center text-[#F5C451] shrink-0">
                        {isLocked ? <Lock className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold text-white truncate">
                        Seat #{seatNum}{' '}
                        {occ
                          ? `· ${occProf?.displayName || occ.displayName}`
                          : isLocked
                          ? '· Locked'
                          : '· Empty'}
                      </h3>
                      <p className="text-[11px] text-[#9B8FC0]">
                        Host Seat Management
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHostSeatMenuIndex(null)}
                    aria-label="Close seat menu"
                    className="w-8 h-8 rounded-xl bg-white/8 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2">
                  {occ ? (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={seatActionBusy}
                          onClick={() => void handleHostToggleSeatOccupantMute(seatNum)}
                          className="min-h-[42px] px-3 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {occ.isMuted ? (
                            <>
                              <Mic className="w-3.5 h-3.5 text-emerald-300" />
                              Unmute Mic
                            </>
                          ) : (
                            <>
                              <MicOff className="w-3.5 h-3.5 text-rose-400" />
                              Mute Mic
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={seatActionBusy}
                          onClick={() => void handleHostUnseatByNumber(seatNum)}
                          className="min-h-[42px] px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                          Remove Seat
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const targetUid = occ.uid;
                          setHostSeatMenuIndex(null);
                          openRoomUserCard(targetUid);
                        }}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#9B5CFF]/22 hover:bg-[#9B5CFF]/35 border border-[#C084FC]/45 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#C084FC]" />
                        Open Profile / VIP / Kick
                      </button>
                      <button
                        type="button"
                        disabled={seatActionBusy}
                        onClick={() => void handleHostToggleSingleSeatLock(seatNum)}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/45 text-rose-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Lock Seat #{seatNum} (Unseat &amp; Lock)
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setHostSeatMenuIndex(null);
                          openHostControls('invite', null, seatNum);
                        }}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                        Invite Live Viewer to Seat #{seatNum}
                      </button>
                      <button
                        type="button"
                        disabled={seatActionBusy}
                        onClick={() => void handleHostToggleSingleSeatLock(seatNum)}
                        className={`w-full min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          isLocked
                            ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/45 text-emerald-200'
                            : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/45 text-amber-200'
                        }`}
                      >
                        {isLocked ? (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            Unlock Seat #{seatNum}
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            Lock Seat #{seatNum}
                          </>
                        )}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    disabled={seatActionBusy}
                    onClick={() => void handleHostToggleAllSeatsLock()}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[#D7CEF0] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {room.seatsLocked ? (
                      <>
                        <Unlock className="w-3.5 h-3.5 text-emerald-300" />
                        Unlock All Seats
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5 text-amber-300" />
                        Lock All Seats
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          );
        })()
      )}

      {/* Live Viewers Sheet (Lists everyone currently inside THIS broadcast) */}
      {viewersSheetOpen && (
        <div
          className="fixed inset-0 z-[72] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setViewersSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[78dvh] rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/14 flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#9B5CFF]/25 border border-[#C084FC]/45 flex items-center justify-center text-[#C084FC] shrink-0">
                  <Eye className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-white truncate">
                    Live Viewers ({activeViewerCount})
                  </h3>
                  <p className="text-[10px] text-[#9B8FC0]">
                    Tap any participant for profile &amp; room actions
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewersSheetOpen(false)}
                aria-label="Close live viewers list"
                className="w-8 h-8 rounded-xl bg-white/8 hover:bg-white/14 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {liveParticipants.map((p) => {
                const roleLabel = p.isHostUser
                  ? 'Host'
                  : p.seatIndex === VIP_SEAT_INDEX
                  ? 'VIP Seat'
                  : p.seatIndex !== null
                  ? `Seat #${p.seatIndex}`
                  : 'Viewer';
                return (
                  <button
                    key={p.uid}
                    type="button"
                    onClick={() => {
                      setViewersSheetOpen(false);
                      openRoomUserCard(p.uid);
                    }}
                    className="w-full rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 px-3 py-2 flex items-center justify-between gap-2.5 text-left cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AngelAvatar
                        src={p.avatarUrl}
                        name={p.displayName}
                        size="sm"
                        showBlueTick={p.blueTick}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-xs font-bold text-white truncate max-w-[140px]">
                            {p.displayName}
                          </p>
                          {(() => {
                            const pf = resolveStaffFlags(p.uid);
                            return (
                              <StaffRoleBadges
                                isAngelAdmin={pf.isAdmin}
                                isAngelOfficial={pf.isOfficial}
                                isOfficialModerator={pf.isModerator}
                                compact
                              />
                            );
                          })()}
                          <span className="px-1.5 py-[0.5px] rounded bg-[#9B5CFF]/35 text-[#F1E8FF] text-[9px] font-bold font-mono-num">
                            Lv.{p.level}
                          </span>
                          {p.superVipLevel > 0 ? (
                            <VipRibbonBadge superVipLevel={p.superVipLevel} size="xs" />
                          ) : p.vipLevel > 0 ? (
                            <VipRibbonBadge vipLevel={p.vipLevel} size="xs" />
                          ) : null}
                        </div>
                        {p.username && (
                          <p className="text-[10px] text-[#9B8FC0] truncate">@{p.username}</p>
                        )}
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 ${
                        p.isHostUser
                          ? 'bg-[#F5C451]/25 text-[#F5C451] border border-[#F5C451]/45'
                          : p.seatIndex === VIP_SEAT_INDEX
                          ? 'bg-amber-500/25 text-amber-200 border border-amber-400/45'
                          : p.seatIndex !== null
                          ? 'bg-[#9B5CFF]/25 text-[#E9D5FF] border border-[#C084FC]/40'
                          : 'bg-white/10 text-white/75'
                      }`}
                    >
                      {roleLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Role-Aware Room User Profile Action Card Modal */}
      {selectedRoomUser && (
        <div
          className="fixed inset-0 z-[74] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => setSelectedRoomUserUid(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#161028] border border-white/15 p-4 sm:p-5 space-y-4 shadow-2xl"
          >
            {/* Header & User Identity */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <AngelAvatar
                  src={selectedRoomUser.avatarUrl}
                  name={selectedRoomUser.displayName}
                  size="lg"
                  frameId={selectedRoomUser.profile.activeFrameId}
                  showBlueTick={selectedRoomUser.blueTick}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="font-display text-base font-extrabold text-white truncate">
                      {selectedRoomUser.displayName}
                    </h3>
                    <StaffRoleBadges
                      isAngelAdmin={selectedRoomUser.profile.isAngelAdmin}
                      isAngelOfficial={selectedRoomUser.profile.isAngelOfficial}
                      isOfficialModerator={selectedRoomUser.profile.isOfficialModerator}
                      compact
                    />
                    {isKycVerified(selectedRoomUser.profile) && <KycVerifiedBadge compact />}
                  </div>
                  <p className="text-[11px] text-[#A99DC9] truncate">
                    @{selectedRoomUser.profile.username} · {selectedRoomUser.profile.angelId}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-[#9B5CFF]/35 border border-[#C084FC]/45 text-[#F1E8FF] text-[10px] font-bold font-mono-num">
                      Lv.{selectedRoomUser.level}
                    </span>
                    {selectedRoomUser.superVipLevel > 0 ? (
                      <VipRibbonBadge superVipLevel={selectedRoomUser.superVipLevel} size="xs" />
                    ) : selectedRoomUser.vipLevel > 0 ? (
                      <VipRibbonBadge vipLevel={selectedRoomUser.vipLevel} size="xs" />
                    ) : null}
                    <span className="px-2 py-0.5 rounded-md bg-white/10 text-white/85 text-[10px] font-semibold">
                      {selectedRoomUser.isTargetHost
                        ? 'Room Host'
                        : selectedRoomUser.seat
                        ? selectedRoomUser.seat.seatIndex === VIP_SEAT_INDEX
                          ? 'Top VIP Seat'
                          : `Seat #${selectedRoomUser.seat.seatIndex}`
                        : 'Live Viewer'}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCardModAction(null);
                  setCardModReason('');
                  setSelectedRoomUserUid(null);
                }}
                aria-label="Close user card"
                className="w-8 h-8 rounded-xl bg-white/8 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Social & Gifting Actions (Available to ALL users when viewing another user) */}
            {!selectedRoomUser.isSelf ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void toggleFollow(selectedRoomUser.uid)}
                  className={`min-h-[42px] px-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    currentUser.followingIds.includes(selectedRoomUser.uid)
                      ? 'bg-white/12 border border-white/18 text-white'
                      : 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                  }`}
                >
                  {currentUser.followingIds.includes(selectedRoomUser.uid) ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Following
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      Follow
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleCardMessageUser(selectedRoomUser.profile)}
                  className="min-h-[42px] px-3 rounded-2xl bg-[#9B5CFF]/25 hover:bg-[#9B5CFF]/38 border border-[#C084FC]/45 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[#C084FC]" />
                  Message
                </button>

                {(selectedRoomUser.isTargetHost || Boolean(selectedRoomUser.seat)) &&
                  room.type === 'party' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedRoomUserUid(null);
                        openPartyGiftFor(selectedRoomUser.uid);
                      }}
                      className="min-h-[42px] px-3 rounded-2xl bg-[#F5C451]/18 hover:bg-[#F5C451]/28 border border-[#F5C451]/50 text-[#F5C451] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Gift className="w-3.5 h-3.5" />
                      Send Gift
                    </button>
                  )}

                <button
                  type="button"
                  onClick={() => {
                    const prof = selectedRoomUser.profile;
                    setSelectedRoomUserUid(null);
                    onVisitProfile(prof);
                  }}
                  className={`min-h-[42px] px-3 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/12 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    !(selectedRoomUser.isTargetHost || Boolean(selectedRoomUser.seat)) ||
                    room.type !== 'party'
                      ? 'col-span-2'
                      : ''
                  }`}
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#C084FC]" />
                  Full Profile
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const prof = selectedRoomUser.profile;
                  setSelectedRoomUserUid(null);
                  onVisitProfile(prof);
                }}
                className="w-full min-h-[42px] px-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#F5C451]" />
                View My Profile
              </button>
            )}

            {/* Exclusive Host Room Moderation & Seat Management Actions */}
            {isHost && !selectedRoomUser.isSelf && !selectedRoomUser.isTargetHost && (
              <div className="pt-3 border-t border-white/10 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1">
                  <ShieldAlert className="w-3 h-3" />
                  Host Controls
                </p>

                <div className="grid grid-cols-2 gap-2">
                  {room.type === 'party' && selectedRoomUser.seat ? (
                    <>
                      {selectedRoomUser.seat.seatIndex !== VIP_SEAT_INDEX && (
                        <button
                          type="button"
                          disabled={cardBusy}
                          onClick={() => void handleCardAssignVipSeat(selectedRoomUser)}
                          className="min-h-[40px] px-2.5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Crown className="w-3.5 h-3.5" />
                          Assign VIP Seat
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={cardBusy}
                        onClick={() => void handleCardUnseat(selectedRoomUser)}
                        className={`min-h-[40px] px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 ${
                          selectedRoomUser.seat.seatIndex === VIP_SEAT_INDEX ? 'col-span-2' : ''
                        }`}
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        Unseat
                      </button>
                    </>
                  ) : room.type === 'party' ? (
                    <>
                      <button
                        type="button"
                        disabled={cardBusy}
                        onClick={() => void handleCardAssignVipSeat(selectedRoomUser)}
                        className="min-h-[40px] px-2.5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Crown className="w-3.5 h-3.5" />
                        Assign VIP Seat
                      </button>
                      <button
                        type="button"
                        disabled={cardBusy}
                        onClick={() => void handleCardInviteToSeat(selectedRoomUser)}
                        className="min-h-[40px] px-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Invite Seat
                      </button>
                    </>
                  ) : null}

                  {isProtectedStaffProfile(selectedRoomUser.profile) ? (
                    <div className="col-span-2 rounded-xl bg-emerald-500/12 border border-emerald-400/40 px-3 py-2 text-[11px] text-emerald-200 font-bold flex items-center justify-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                      Angel Live Staff — Protected from Kick &amp; Block
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={cardBusy}
                        onClick={() => void handleCardKickOrBlock(selectedRoomUser, 'kick')}
                        className="min-h-[40px] px-2.5 rounded-xl bg-rose-500/18 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        Kick
                      </button>

                      <button
                        type="button"
                        disabled={cardBusy}
                        onClick={() => void handleCardKickOrBlock(selectedRoomUser, 'block')}
                        className="min-h-[40px] px-2.5 rounded-xl bg-rose-600/30 hover:bg-rose-600/45 border border-rose-500/55 text-rose-100 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Block
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Granular Staff On-the-Spot Actions (Admin / Official / Moderator — filtered by Super Admin checkboxes) */}
            {hasAnyModPower &&
              !selectedRoomUser.isSelf &&
              (!isProtectedStaffProfile(selectedRoomUser.profile) || isSuperAdmin) && (
                <div className="pt-3 border-t border-sky-400/25 space-y-2.5">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Angel Live Staff Actions
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {hasModPower('mod.warn_user') && (
                      <button
                        type="button"
                        onClick={() =>
                          setCardModAction((prev) => (prev === 'warn' ? null : 'warn'))
                        }
                        className={`flex-1 min-w-[78px] min-h-[36px] px-2 rounded-xl border text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                          cardModAction === 'warn'
                            ? 'bg-amber-500 text-[#140D04] border-amber-400'
                            : 'bg-amber-500/18 border-amber-400/40 text-amber-200'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" />
                        Warn
                      </button>
                    )}
                    {hasModPower('mod.live_ban') && (
                      <button
                        type="button"
                        onClick={() =>
                          setCardModAction((prev) => (prev === 'liveban' ? null : 'liveban'))
                        }
                        className={`flex-1 min-w-[84px] min-h-[36px] px-2 rounded-xl border text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                          cardModAction === 'liveban'
                            ? 'bg-rose-500 text-white border-rose-400'
                            : 'bg-rose-500/18 border-rose-400/40 text-rose-200'
                        }`}
                      >
                        <VideoOff className="w-3 h-3" />
                        Live Ban
                      </button>
                    )}
                    {hasModPower('mod.suspend_user') && (
                      <button
                        type="button"
                        onClick={() =>
                          setCardModAction((prev) => (prev === 'suspend' ? null : 'suspend'))
                        }
                        className={`flex-1 min-w-[84px] min-h-[36px] px-2 rounded-xl border text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                          cardModAction === 'suspend'
                            ? 'bg-red-600 text-white border-red-400'
                            : 'bg-red-600/25 border-red-500/50 text-red-100'
                        }`}
                      >
                        <Ban className="w-3 h-3" />
                        Suspend
                      </button>
                    )}
                    {hasModPower('mod.block_user') && (
                      <button
                        type="button"
                        onClick={() =>
                          setCardModAction((prev) => (prev === 'block' ? null : 'block'))
                        }
                        className={`flex-1 min-w-[88px] min-h-[36px] px-2 rounded-xl border text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                          cardModAction === 'block'
                            ? 'bg-rose-700 text-white border-rose-400'
                            : 'bg-rose-700/25 border-rose-500/55 text-rose-200'
                        }`}
                      >
                        <ShieldAlert className="w-3 h-3" />
                        Block ID
                      </button>
                    )}
                    {hasModPower('mod.device_ban') && (
                      <button
                        type="button"
                        onClick={() =>
                          setCardModAction((prev) => (prev === 'deviceban' ? null : 'deviceban'))
                        }
                        className={`flex-1 min-w-[92px] min-h-[36px] px-2 rounded-xl border text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                          cardModAction === 'deviceban'
                            ? 'bg-purple-700 text-white border-purple-400'
                            : 'bg-purple-700/25 border-purple-400/50 text-purple-200'
                        }`}
                      >
                        <Smartphone className="w-3 h-3" />
                        Device Ban
                      </button>
                    )}
                  </div>

                  {cardModAction && (
                    <div className="rounded-xl bg-[#0D0919] border border-white/12 p-2.5 space-y-2">
                      {cardModAction === 'liveban' && (
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-[#C8BEE3] font-semibold shrink-0">
                            Duration:
                          </span>
                          <select
                            value={cardLiveBanHours}
                            onChange={(e) => setCardLiveBanHours(Number(e.target.value))}
                            className="flex-1 min-h-[34px] px-2 rounded-lg bg-[#151026] border border-white/14 text-xs font-bold text-white"
                          >
                            <option value={6}>6 Hours</option>
                            <option value={12}>12 Hours</option>
                            <option value={24}>24 Hours (1 Day)</option>
                            <option value={48}>48 Hours (2 Days)</option>
                            <option value={72}>72 Hours (3 Days)</option>
                            <option value={168}>7 Days</option>
                          </select>
                        </div>
                      )}
                      {cardModAction === 'suspend' && (
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-[#C8BEE3] font-semibold shrink-0">
                            Duration:
                          </span>
                          <select
                            value={cardSuspendHours}
                            onChange={(e) => setCardSuspendHours(Number(e.target.value))}
                            className="flex-1 min-h-[34px] px-2 rounded-lg bg-[#151026] border border-white/14 text-xs font-bold text-white"
                          >
                            <option value={24}>24 Hours</option>
                            <option value={72}>3 Days</option>
                            <option value={168}>7 Days</option>
                            <option value={720}>30 Days</option>
                          </select>
                        </div>
                      )}
                      <input
                        type="text"
                        maxLength={200}
                        value={cardModReason}
                        onChange={(e) => setCardModReason(e.target.value)}
                        placeholder={
                          cardModAction === 'warn'
                            ? 'Warning reason...'
                            : cardModAction === 'liveban'
                            ? `${cardLiveBanHours}h Live Ban reason...`
                            : cardModAction === 'suspend'
                            ? 'Suspension reason...'
                            : cardModAction === 'block'
                            ? 'Permanent account block reason...'
                            : 'Hardware device ban reason...'
                        }
                        className="w-full min-h-[36px] px-3 rounded-lg bg-[#151026] border border-white/12 text-xs text-white placeholder:text-[#7E72A3]"
                      />
                      <button
                        type="button"
                        disabled={cardBusy}
                        onClick={async () => {
                          setCardBusy(true);
                          try {
                            let ok = false;
                            if (cardModAction === 'warn') {
                              ok = await moderatorIssueWarning(
                                selectedRoomUser.uid,
                                cardModReason,
                                room.id
                              );
                            } else if (cardModAction === 'liveban') {
                              ok = await moderatorLiveBan24h(
                                selectedRoomUser.uid,
                                cardModReason,
                                room.id,
                                cardLiveBanHours
                              );
                              if (ok && selectedRoomUser.isTargetHost) onClose();
                            } else if (cardModAction === 'suspend') {
                              ok = await moderatorSuspendUser(
                                selectedRoomUser.uid,
                                cardModReason,
                                cardSuspendHours
                              );
                              if (ok && selectedRoomUser.isTargetHost) onClose();
                            } else if (cardModAction === 'block') {
                              ok = await moderatorBlockAccount(
                                selectedRoomUser.uid,
                                cardModReason
                              );
                              if (ok && selectedRoomUser.isTargetHost) onClose();
                            } else if (cardModAction === 'deviceban') {
                              ok = await moderatorBanDevice(selectedRoomUser.uid, cardModReason);
                              if (ok && selectedRoomUser.isTargetHost) onClose();
                            }
                            if (ok) {
                              setCardModAction(null);
                              setCardModReason('');
                              setSelectedRoomUserUid(null);
                            }
                          } finally {
                            setCardBusy(false);
                          }
                        }}
                        className="w-full min-h-[36px] rounded-lg bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-extrabold cursor-pointer disabled:opacity-50"
                      >
                        {cardBusy
                          ? 'Applying...'
                          : cardModAction === 'warn'
                          ? 'Send Official Warning Now'
                          : cardModAction === 'liveban'
                          ? `Confirm ${cardLiveBanHours}h Live Ban`
                          : cardModAction === 'suspend'
                          ? `Suspend ID (${cardSuspendHours}h)`
                          : cardModAction === 'block'
                          ? 'Permanently Block Account'
                          : 'Issue Hardware Device Ban'}
                      </button>
                    </div>
                  )}
                </div>
              )}
          </div>
        </div>
      )}

      {/* Angel Live Staff Room Control Sheet (Admin / Official / Moderator — strictly permission-scoped) */}
      {hasAnyModPower && modPanelOpen && (
        <div
          className="fixed inset-0 z-[76] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => setModPanelOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-3xl bg-[#130E24] border border-[#F5C451]/45 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#F5C451]/18 border border-[#F5C451]/50 text-[#F5C451] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-extrabold text-white truncate">
                    {isAngelAdmin
                      ? 'Angel Live Admin Panel'
                      : isAngelOfficial
                      ? 'Angel Live Official Panel'
                      : 'Official Moderator Panel'}
                  </h3>
                  <p className="text-[11px] text-sky-300 truncate">
                    Room: {room.title} · Host: {room.hostName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModPanelOpen(false)}
                className="w-8 h-8 rounded-xl bg-white/8 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Reason Input + Quick Presets */}
            <div className="space-y-2">
              <label className="text-[11px] font-semibold text-[#C8BEE3] block">
                Action Reason (Warning, Live Ban, Suspend, Block, or Device Ban)
              </label>
              <input
                type="text"
                maxLength={200}
                value={modActionReason}
                onChange={(e) => setModActionReason(e.target.value)}
                placeholder="Enter reason (e.g. Abusive behavior, policy violation)..."
                className="w-full min-h-[40px] px-3.5 rounded-xl bg-[#0B0814] border border-white/14 text-xs text-white placeholder:text-[#7E72A3]"
              />
              <div className="flex flex-wrap gap-1.5">
                {['Abusive language', 'Inappropriate content', 'Harassment', 'Spam / Scam'].map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setModActionReason(preset)}
                      className="px-2 py-1 rounded-lg bg-white/6 hover:bg-white/12 text-[10px] text-[#D7CEF0] cursor-pointer"
                    >
                      {preset}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Room Actions */}
            {(hasModPower('mod.clear_chat') || hasModPower('mod.end_room')) && (
              <div className="space-y-2">
                {hasModPower('mod.clear_chat') && (
                  <button
                    type="button"
                    disabled={modBusy}
                    onClick={async () => {
                      setModBusy(true);
                      try {
                        const cleared = await moderatorClearRoomChat(room.id);
                        if (cleared >= 0) setMessages([]);
                      } finally {
                        setModBusy(false);
                      }
                    }}
                    className="w-full min-h-[42px] px-4 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-white text-xs font-bold flex items-center justify-between cursor-pointer disabled:opacity-50"
                  >
                    <span className="flex items-center gap-2">
                      <Trash2 className="w-4 h-4 text-[#F5C451]" />
                      Clear All Room Comment History
                    </span>
                    <span className="text-[10px] text-[#9B8FC0]">Instant</span>
                  </button>
                )}

                {hasModPower('mod.end_room') && (
                  <button
                    type="button"
                    disabled={modBusy}
                    onClick={async () => {
                      setModBusy(true);
                      try {
                        realtimeSocket.sendPartyForceClose(room.id);
                        await endLiveRoom(room.id, false);
                        setModPanelOpen(false);
                        onClose();
                      } finally {
                        setModBusy(false);
                      }
                    }}
                    className="w-full min-h-[42px] px-4 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/50 text-rose-100 text-xs font-extrabold flex items-center justify-between cursor-pointer disabled:opacity-50"
                  >
                    <span className="flex items-center gap-2">
                      <Square className="w-4 h-4 text-rose-300" />
                      Drop / Force End {room.type === 'party' ? 'Party Room' : 'Broadcast'} Now
                    </span>
                    <span className="text-[10px] text-rose-200">Close</span>
                  </button>
                )}
              </div>
            )}

            {/* Host Discipline Actions (Hidden if target Host is self or protected staff) */}
            {room.hostId !== currentUser.uid &&
              (!isProtectedStaffProfile(hostProfile) || isSuperAdmin) && (
                <div className="pt-3 border-t border-white/10 space-y-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#F5C451]">
                    Actions Against Host ({room.hostName})
                  </p>

                  {hasModPower('mod.warn_user') && (
                    <button
                      type="button"
                      disabled={modBusy}
                      onClick={async () => {
                        setModBusy(true);
                        try {
                          const ok = await moderatorIssueWarning(
                            room.hostId,
                            modActionReason,
                            room.id
                          );
                          if (ok) setModPanelOpen(false);
                        } finally {
                          setModBusy(false);
                        }
                      }}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/32 border border-amber-400/45 text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <AlertTriangle className="w-4 h-4" />
                      Send Official Warning to Host
                    </button>
                  )}

                  {hasModPower('mod.live_ban') && (
                    <div className="flex items-center gap-2">
                      <select
                        value={modLiveBanHours}
                        onChange={(e) => setModLiveBanHours(Number(e.target.value))}
                        className="min-h-[42px] px-2.5 rounded-xl bg-[#0B0814] border border-white/15 text-xs font-bold text-white"
                      >
                        <option value={6}>6 Hours</option>
                        <option value={12}>12 Hours</option>
                        <option value={24}>24 Hours</option>
                        <option value={48}>48 Hours</option>
                        <option value={72}>3 Days</option>
                        <option value={168}>7 Days</option>
                      </select>
                      <button
                        type="button"
                        disabled={modBusy}
                        onClick={async () => {
                          setModBusy(true);
                          try {
                            const ok = await moderatorLiveBan24h(
                              room.hostId,
                              modActionReason,
                              room.id,
                              modLiveBanHours
                            );
                            if (ok) {
                              setModPanelOpen(false);
                              onClose();
                            }
                          } finally {
                            setModBusy(false);
                          }
                        }}
                        className="flex-1 min-h-[42px] px-3 rounded-xl bg-rose-600/30 hover:bg-rose-600/45 border border-rose-500/55 text-rose-100 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <VideoOff className="w-4 h-4" />
                        Live Ban ({modLiveBanHours}h)
                      </button>
                    </div>
                  )}

                  {hasModPower('mod.suspend_user') && (
                    <div className="flex items-center gap-2">
                      <select
                        value={modSuspendHours}
                        onChange={(e) => setModSuspendHours(Number(e.target.value))}
                        className="min-h-[42px] px-2.5 rounded-xl bg-[#0B0814] border border-white/15 text-xs font-bold text-white"
                      >
                        <option value={24}>24 Hours</option>
                        <option value={72}>3 Days</option>
                        <option value={168}>7 Days</option>
                        <option value={720}>30 Days</option>
                      </select>
                      <button
                        type="button"
                        disabled={modBusy}
                        onClick={async () => {
                          setModBusy(true);
                          try {
                            const ok = await moderatorSuspendUser(
                              room.hostId,
                              modActionReason,
                              modSuspendHours
                            );
                            if (ok) {
                              setModPanelOpen(false);
                              onClose();
                            }
                          } finally {
                            setModBusy(false);
                          }
                        }}
                        className="flex-1 min-h-[42px] px-3 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:brightness-110 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Ban className="w-4 h-4" />
                        Suspend Host ID
                      </button>
                    </div>
                  )}

                  {(hasModPower('mod.block_user') || hasModPower('mod.device_ban')) && (
                    <div className="grid grid-cols-2 gap-2">
                      {hasModPower('mod.block_user') && (
                        <button
                          type="button"
                          disabled={modBusy}
                          onClick={async () => {
                            setModBusy(true);
                            try {
                              const ok = await moderatorBlockAccount(
                                room.hostId,
                                modActionReason
                              );
                              if (ok) {
                                setModPanelOpen(false);
                                onClose();
                              }
                            } finally {
                              setModBusy(false);
                            }
                          }}
                          className="min-h-[40px] px-2.5 rounded-xl bg-rose-800/45 hover:bg-rose-800/65 border border-rose-500/60 text-rose-100 text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Block Account
                        </button>
                      )}
                      {hasModPower('mod.device_ban') && (
                        <button
                          type="button"
                          disabled={modBusy}
                          onClick={async () => {
                            setModBusy(true);
                            try {
                              const ok = await moderatorBanDevice(room.hostId, modActionReason);
                              if (ok) {
                                setModPanelOpen(false);
                                onClose();
                              }
                            } finally {
                              setModBusy(false);
                            }
                          }}
                          className="min-h-[40px] px-2.5 rounded-xl bg-purple-800/45 hover:bg-purple-800/65 border border-purple-400/60 text-purple-100 text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          Device Ban
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

            <p className="text-[10px] text-[#9B8FC0] text-center">
              Tip: Tap any viewer, seated guest, or commenter to apply your assigned staff powers
              directly.
            </p>
          </div>
        </div>
      )}

      {/* Host Close / End Live Confirmation Sheet */}
      {hostExitOpen && isHost && (
        <div
          className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setHostExitOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#151024] border border-white/12 p-5 space-y-3"
          >
            <div className="text-center space-y-1">
              <h3 className="font-display text-base font-bold text-white">
                {room.type === 'party' ? 'Leave Party Room?' : 'Leave Live Broadcast?'}
              </h3>
              <p className="text-xs text-[#B8AED1]">
                Live duration:{' '}
                <span className="font-mono-num text-[#F5C451]">
                  {formatDurationClock(elapsedSeconds)}
                </span>
              </p>
            </div>
            {onMinimize && (
              <button
                type="button"
                onClick={() => {
                  setHostExitOpen(false);
                  onMinimize();
                }}
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer shadow"
              >
                <Minimize2 className="w-4 h-4" />
                Keep in Mini-Player (Stay Live)
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const roomIdToEnd = room.id;
                closingRoomRef.current = true;
                handleStopMusic();
                setHostExitOpen(false);
                realtimeSocket.sendPartyForceClose(roomIdToEnd);
                onClose();
                void endLiveRoom(roomIdToEnd);
              }}
              className="w-full min-h-[46px] rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-bold text-white cursor-pointer"
            >
              {room.type === 'party' ? 'End Party & Close Room' : 'End Live & Close Room'}
            </button>
            <button
              type="button"
              onClick={() => {
                postLeaveNotice();
                handleStopMusic();
                setHostExitOpen(false);
                if (room.type === 'party') {
                  if (otherOccupantsCount === 0) {
                    scheduleHostRoomAutoClose(room.id, 5000, { onlyIfEmpty: true });
                  }
                } else {
                  scheduleHostRoomAutoClose(room.id, 4000);
                }
                onClose();
              }}
              className="w-full min-h-[44px] rounded-xl bg-white/8 hover:bg-white/14 text-xs font-semibold text-white cursor-pointer px-3"
            >
              {room.type === 'party'
                ? otherOccupantsCount > 0
                  ? `Leave Room (Stays Open for ${otherOccupantsCount} ${otherOccupantsCount === 1 ? 'person' : 'people'})`
                  : 'Leave Room (Empty — Auto-Closes in 5s)'
                : 'Leave Room (Auto-Closes in 5s)'}
            </button>
            <button
              type="button"
              onClick={() => setHostExitOpen(false)}
              className="w-full min-h-[40px] rounded-xl text-xs font-medium text-[#9B8FC0] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Overall App Ranking Leaderboard & Party Contributors Modal */}
      <AppLeaderboardModal
        open={leaderboardOpen}
        initialTab={leaderboardTab}
        onClose={() => setLeaderboardOpen(false)}
        roomContributors={roomContributors}
        allUsers={allUsers}
        rooms={rooms}
        agencies={agencies}
        onVisitProfile={onVisitProfile}
      />

      {/* Host Music Deck Modal */}
      <PartyMusicModal
        open={musicOpen}
        onClose={() => setMusicOpen(false)}
        currentTrack={currentTrack}
        isPlaying={isMusicPlaying}
        deviceTracks={deviceTracks}
        onAddDeviceTracks={(added) => setDeviceTracks((prev) => [...added, ...prev])}
        onRemoveDeviceTrack={(id) => {
          if (currentTrack?.id === id) handleStopMusic();
          setDeviceTracks((prev) => prev.filter((t) => t.id !== id));
        }}
        onSelectTrack={(track) => setCurrentTrack(track)}
        onTogglePlayPause={handleToggleMusicPlayPause}
      />

      {/* Live Cover Theme & Custom Photo Picker Modal */}
      <PartyCoverModal
        open={coverModalOpen}
        onClose={() => setCoverModalOpen(false)}
        currentCoverUrl={effectiveCoverUrl}
        onSelectTheme={(url) => void updateRoomCover(room.id, url)}
        onSelectDevicePhoto={(localUrl) => void updateRoomCover(room.id, room.coverUrl, localUrl)}
      />

      {/* Solo Live Co-Host 1v1 Invite Modal (Lists ONLY Active Solo Hosts) */}
      <CoHostInviteModal
        open={coHostModalOpen}
        onClose={() => setCoHostModalOpen(false)}
        eligibleHosts={eligibleCoHosts}
        outgoingInvite={outgoingCoHostInvite}
        onInviteHost={(targetRoomId) => realtimeSocket.sendCoHostInvite(targetRoomId)}
        onCancelInvite={(inviteId) => realtimeSocket.cancelCoHostInvite(inviteId)}
        onRefreshList={() => realtimeSocket.listEligibleCoHosts()}
      />

      {/* Incoming Solo Co-Host 1v1 Invite Popup (30s Countdown + Accept / Reject) */}
      <AnimatePresence>
        {incomingCoHostInvite && isHost && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.94 }}
            className="fixed top-[max(4rem,calc(env(safe-area-inset-top)+3.25rem))] left-3 right-3 z-[80] max-w-sm mx-auto"
          >
            <div className="rounded-3xl bg-[#18102B]/96 backdrop-blur-xl border border-[#F5C451]/60 p-4 shadow-[0_14px_40px_rgba(0,0,0,0.65)] space-y-3">
              <div className="flex items-center gap-3">
                <AngelAvatar
                  src={incomingCoHostInvite.fromAvatar}
                  name={incomingCoHostInvite.fromName}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold text-[#F5C451]">
                    1v1 Co-Host Invitation
                  </p>
                  <p className="text-xs font-bold text-white truncate">
                    {incomingCoHostInvite.fromName} invited you to go 1v1 Live!
                  </p>
                  <p className="text-[10px] text-[#C8BEE3] font-mono-num flex items-center gap-1 mt-0.5">
                    <Clock className="w-3 h-3 text-[#F5C451]" />
                    Expires in {incomingInviteSeconds}s
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    realtimeSocket.respondCoHostInvite(incomingCoHostInvite.id, 'reject');
                    setIncomingCoHostInvite(null);
                  }}
                  className="min-h-[38px] rounded-xl bg-white/10 hover:bg-rose-500/30 border border-white/15 text-xs font-bold text-white cursor-pointer"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => {
                    realtimeSocket.respondCoHostInvite(incomingCoHostInvite.id, 'accept');
                    setIncomingCoHostInvite(null);
                  }}
                  className="min-h-[38px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] text-xs font-extrabold shadow cursor-pointer"
                >
                  Accept 1v1
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Incoming 5-Minute PK Battle Request Popup (Accept / Reject) */}
      <AnimatePresence>
        {incomingPkRequest && isHost && isInCoHost1v1 && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.94 }}
            className="fixed top-[max(4rem,calc(env(safe-area-inset-top)+3.25rem))] left-3 right-3 z-[80] max-w-sm mx-auto"
          >
            <div className="rounded-3xl bg-gradient-to-b from-[#2A1445]/96 to-[#160C28]/96 backdrop-blur-xl border border-[#F5C451]/70 p-4 shadow-[0_14px_40px_rgba(0,0,0,0.7)] space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#D99B26] via-[#F43F5E] to-[#9B5CFF] flex items-center justify-center text-white shrink-0 shadow">
                  <Swords className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold text-[#F5C451]">
                    5-Minute PK Challenge!
                  </p>
                  <p className="text-xs font-bold text-white truncate">
                    {incomingPkRequest.fromName} wants to start a 5-min PK Battle
                  </p>
                  <p className="text-[10px] text-[#C8BEE3] font-mono-num flex items-center gap-1 mt-0.5">
                    <Clock className="w-3 h-3 text-[#F5C451]" />
                    Respond in {incomingPkSeconds}s
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    realtimeSocket.respondPk('reject');
                    setIncomingPkRequest(null);
                  }}
                  className="min-h-[38px] rounded-xl bg-white/10 hover:bg-rose-500/30 border border-white/15 text-xs font-bold text-white cursor-pointer"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => {
                    realtimeSocket.respondPk('accept');
                    setIncomingPkRequest(null);
                  }}
                  className="min-h-[38px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#F43F5E] text-[#140D04] text-xs font-extrabold shadow cursor-pointer"
                >
                  Accept PK (5m)
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Gift Tray Modal */}
      <GiftTrayModal
        open={giftTrayOpen}
        onClose={() => setGiftTrayOpen(false)}
        coins={privateUser.coins}
        recipientName={
          room.type === 'pk' && pkSide === 'challenger'
            ? room.pkChallengerName
            : room.type === 'party' && partyGiftTargetUids.length > 1
            ? `${partyGiftTargetUids.length} Seated Participants`
            : room.type === 'party' && activePartyRecipient
            ? `${activePartyRecipient.displayName} (${activePartyRecipient.seatLabel})`
            : room.hostName
        }
        onSend={(gift, targetUids) => handleSendGift(gift, targetUids)}
        onComboSend={(gift, comboCount) => handleComboSendGift(gift, comboCount)}
        pkMode={room.type === 'pk'}
        pkSide={pkSide}
        onChangePkSide={setPkSide}
        hostName={room.hostName}
        challengerName={room.pkChallengerName}
        partyRecipients={partyRecipients}
        selectedPartyUid={activePartyRecipient?.uid || room.hostId}
        onSelectPartyUid={setPartyGiftTargetUid}
        selectedPartyUids={partyGiftTargetUids}
        onChangeSelectedPartyUids={setPartyGiftTargetUids}
      />
      </div>
    </>
  );
};
