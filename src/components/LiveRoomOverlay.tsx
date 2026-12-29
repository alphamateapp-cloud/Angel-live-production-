import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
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
  Heart,
  Image as ImageIcon,
  Lock,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Mic,
  MicOff,
  Music,
  Pause,
  Pencil,
  Play,
  Plus,
  Send,
  ShieldAlert,
  Sliders,
  Square,
  SwitchCamera,
  Swords,
  Trash2,
  Trophy,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  UserX,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { clampArray, clampString, db, handleFirestoreError, OperationType, sanitizeId } from '../firebase';
import { ASSETS, formatCompactNumber } from '../data/angelCatalog';
import { WebRtcRoomClient } from '../services/webrtcRoom';
import { CloudflareRoomSfuClient } from '../services/cloudflareSfu';
import { AnimatePresence, motion } from 'framer-motion';
import { AngelAvatar } from './AngelAvatar';
import { GiftBurstOverlay, GiftThumbnail, GiftTrayModal } from './GiftEffects';
import { AppLeaderboardModal, type LeaderboardInitialTab } from './AppLeaderboardModal';
import { PartyMusicModal, type PartyMusicTrack } from './PartyMusicModal';
import { PartyCoverModal } from './PartyCoverModal';
import { PartyHostControlsModal, type HostControlsTab } from './PartyHostControlsModal';
import {
  BlueTickBadge,
  KycVerifiedBadge,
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
import type {
  LiveRoom,
  PublicProfile,
  RoomMessage,
  RoomSeat,
  RoomSeatInvite,
  RoomSfuTrack,
  RoomViewer,
  StoreGiftItem,
  StreamEngineType,
} from '../types/angel';

interface LiveRoomOverlayProps {
  room: LiveRoom;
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

export const LiveRoomOverlay: React.FC<LiveRoomOverlayProps> = ({
  room: initialRoom,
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
    appSettings,
    storeGifts,
    sessionCoverMap,
    toggleFollow,
    sendGiftInRoom,
    togglePartySeat,
    toggleMySeatMic,
    toggleMuteAllPartyGuests,
    updateRoomCover,
    endLiveRoom,
    scheduleHostRoomAutoClose,
    cancelHostRoomAutoClose,
    startDirectChat,
    showToast,
  } = useAngelLive();

  const liveRoomMatch = rooms.find((r) => r.id === initialRoom.id);
  const room = liveRoomMatch || initialRoom;
  const wasInLiveRoomsRef = useRef<boolean>(Boolean(liveRoomMatch));
  const closingRoomRef = useRef<boolean>(false);
  const viewersLoadedRef = useRef<boolean>(false);
  const hostMissingTimerRef = useRef<number | null>(null);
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
  const [viewersSheetOpen, setViewersSheetOpen] = useState(false);
  const [selectedRoomUserUid, setSelectedRoomUserUid] = useState<string | null>(null);
  const [cardBusy, setCardBusy] = useState(false);

  const [chatInput, setChatInput] = useState('');
  const [chatComposerOpen, setChatComposerOpen] = useState(false);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  const [giftTrayOpen, setGiftTrayOpen] = useState(false);
  const [pkSide, setPkSide] = useState<'host' | 'challenger'>('host');
  const [partyGiftTargetUid, setPartyGiftTargetUid] = useState<string>(room.hostId);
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
    partyRecipientUid?: string;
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
    tier: VipTierConfig;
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
    text: string;
    isLeft?: boolean;
  } | null>(null);
  const transientJoinTimerRef = useRef<number | null>(null);
  const seenEntryIdsRef = useRef<Set<string>>(new Set());
  const entryAnnouncedRoomRef = useRef<string>('');
  const leavePostedRef = useRef<boolean>(false);
  const ejectedRef = useRef<boolean>(false);

  const [heartsCount, setHeartsCount] = useState(0);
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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const localPkVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteHostVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteChallengerVideoRef = useRef<HTMLVideoElement | null>(null);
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

  const userProfileById = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    allUsers.forEach((u) => map.set(u.uid, u));
    return map;
  }, [allUsers]);

  const onCloseRef = useRef(onClose);
  const showToastRef = useRef(showToast);
  onCloseRef.current = onClose;
  showToastRef.current = showToast;

  // Auto-close overlay cleanly if the Host ends the live room (debounced briefly so optimistic
  // instant room creation never falsely triggers close before Firestore snapshot catches up)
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
          showToastRef.current('This live broadcast has ended', 'info');
          onCloseRef.current();
        }
      }, isHost ? 2500 : 1200);
      return () => window.clearTimeout(closeTimer);
    }
  }, [liveRoomMatch, isHost]);

  // Host lifecycle: cancel pending auto-close on re-enter, send 20s live heartbeat, and auto-close room within 5s on leave
  useEffect(() => {
    if (!isHost || !firebaseUser) return;
    cancelHostRoomAutoClose(room.id);

    const sendHostHeartbeat = () => {
      if (closingRoomRef.current) return;
      void updateDoc(doc(db, 'rooms', room.id), {
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    };

    // Immediately mark room fresh on mount, then heartbeat every 20s while Host is active
    sendHostHeartbeat();
    const heartbeatInterval = window.setInterval(sendHostHeartbeat, 20_000);

    const handleHostPageExit = () => {
      closingRoomRef.current = true;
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
  }, [isHost, firebaseUser, room.id, cancelHostRoomAutoClose, scheduleHostRoomAutoClose, endLiveRoom]);

  // Viewer-side watchdog: if Host is absent from room viewers for > 4.5s, close overlay cleanly
  useEffect(() => {
    if (isHost || !firebaseUser || !viewersLoadedRef.current) return;
    const hostPresent = roomViewers.some((v) => v.uid === room.hostId);
    if (hostPresent) {
      if (hostMissingTimerRef.current !== null) {
        window.clearTimeout(hostMissingTimerRef.current);
        hostMissingTimerRef.current = null;
      }
      return;
    }
    if (hostMissingTimerRef.current === null) {
      hostMissingTimerRef.current = window.setTimeout(() => {
        hostMissingTimerRef.current = null;
        if (!closingRoomRef.current) {
          closingRoomRef.current = true;
          handleStopMusic();
          showToastRef.current('Host left — room closed', 'info');
          onCloseRef.current();
        }
      }, 4500);
    }
    return () => {
      if (hostMissingTimerRef.current !== null) {
        window.clearTimeout(hostMissingTimerRef.current);
        hostMissingTimerRef.current = null;
      }
    };
  }, [isHost, firebaseUser, roomViewers, room.hostId]);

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

  // Enforce Host Kick / Block in real time
  useEffect(() => {
    if (isHost || isSuperAdmin || ejectedRef.current) return;
    const blocked = Array.isArray(room.blockedUids) && room.blockedUids.includes(currentUser.uid);
    const kicked = Array.isArray(room.kickedUids) && room.kickedUids.includes(currentUser.uid);
    if (blocked || kicked) {
      ejectedRef.current = true;
      closingRoomRef.current = true;
      void deleteDoc(doc(db, 'rooms', room.id, 'viewers', currentUser.uid)).catch(() => undefined);
      handleStopMusic();
      showToast(
        blocked
          ? 'You have been blocked from this room by the Host'
          : 'You were kicked from the room by the Host',
        'error'
      );
      onClose();
    }
  }, [room.blockedUids, room.kickedUids, currentUser.uid, isHost, isSuperAdmin, room.id]);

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
          if (attempt < 4) {
            retryTimer = window.setTimeout(() => subscribeViewers(attempt + 1), 650 * (attempt + 1));
            return;
          }
          handleFirestoreError(err, OperationType.LIST, viewersPath);
        }
      );
    };
    subscribeViewers(0);

    const removeMyPresence = () => {
      void deleteDoc(doc(db, 'rooms', room.id, 'viewers', currentUser.uid)).catch(() => undefined);
    };
    window.addEventListener('beforeunload', removeMyPresence);
    return () => {
      disposed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener('beforeunload', removeMyPresence);
      unsubViewers?.();
      removeMyPresence();
    };
  }, [firebaseUser, currentUser.uid, room.id]);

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
            const remoteDocs = snap.docs.map((d) => d.data() as RoomSfuTrack);
            setLivePeerCount(Math.max(1, remoteDocs.length));
            void sfuClient.syncRemoteTracks(remoteDocs);
          },
          (err) => {
            if (closingRoomRef.current || disposed) return;
            if (attempt < 4) {
              retryTimer = window.setTimeout(() => {
                subscribeSfuTracks(attempt + 1);
              }, 650 * (attempt + 1));
              return;
            }
            handleFirestoreError(err, OperationType.LIST, `rooms/${room.id}/sfu_tracks`);
          }
        );
      };
      subscribeSfuTracks(0);

      const cleanupSfuDoc = () => {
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
            });
            if (cancelled) return;
            const localStream = sfuClient.getLocalStream();
            setLocalMediaStream(localStream);
            if (published) {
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

  // Bind local camera preview to Solo Live or 1v1 PK video element
  useEffect(() => {
    const hasLocalVideo = Boolean(localMediaStream && localMediaStream.getVideoTracks().length > 0);
    if (videoRef.current) {
      videoRef.current.srcObject = hasLocalVideo ? localMediaStream : null;
      if (hasLocalVideo) {
        videoRef.current.play().catch(() => undefined);
      }
    }
    if (localPkVideoRef.current) {
      localPkVideoRef.current.srcObject = hasLocalVideo ? localMediaStream : null;
      if (hasLocalVideo) {
        localPkVideoRef.current.play().catch(() => undefined);
      }
    }
  }, [localMediaStream, camOn, room.type]);

  // Bind remote Host / Challenger live camera streams in Solo & PK rooms
  useEffect(() => {
    if (remoteHostVideoRef.current) {
      const hostStream = remoteVideoStreams[room.hostId] || null;
      remoteHostVideoRef.current.srcObject = hostStream;
      if (hostStream) {
        remoteHostVideoRef.current.play().catch(() => undefined);
      }
    }
    if (remoteChallengerVideoRef.current && room.pkChallengerId) {
      const challengerStream = remoteVideoStreams[room.pkChallengerId] || null;
      remoteChallengerVideoRef.current.srcObject = challengerStream;
      if (challengerStream) {
        remoteChallengerVideoRef.current.play().catch(() => undefined);
      }
    }
  }, [remoteVideoStreams, room.hostId, room.pkChallengerId]);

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

  const resetStageComboTimer = () => {
    if (stageComboTimerRef.current) {
      window.clearTimeout(stageComboTimerRef.current);
    }
    stageComboTimerRef.current = window.setTimeout(() => {
      setStageCombo(null);
      stageComboTimerRef.current = null;
    }, 5500);
  };

  // Automatically dismiss floating on-stage Combo button the instant wallet coins run low
  useEffect(() => {
    if (stageCombo && privateUser.coins < stageCombo.gift.price) {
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

  // Subscribe to Firestore room messages (newest 80 in live order) so ALL participants
  // (Sender, Host, Seated Guests, Viewers, Listeners) receive every Gift Animation & Combo in real time
  useEffect(() => {
    if (!firebaseUser) return;
    initialMessagesLoadedRef.current = false;
    seenGiftIdsRef.current.clear();
    const path = `rooms/${room.id}/messages`;
    const q = query(
      collection(db, 'rooms', room.id, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(80)
    );
    const unsub = onSnapshot(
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
          if (
            (msg.entryType === 'vip' || msg.entryType === 'svip') &&
            !seenEntryIdsRef.current.has(msg.id)
          ) {
            seenEntryIdsRef.current.add(msg.id);
            const tier =
              msg.entryType === 'svip' && (msg.senderSuperVip || 0) > 0
                ? getSuperVipTierConfig(msg.senderSuperVip || 1)
                : getVipTierConfig(msg.senderVip || 1);
            if (tier) {
              setActiveEntryBanner({
                id: msg.id,
                uid: msg.senderId,
                name: msg.senderName,
                avatar: msg.senderAvatar || '',
                blueTick: Boolean(msg.senderBlueTick),
                tier,
              });
            }
          } else if (
            (msg.entryType === 'normal' || msg.entryType === 'left') &&
            !seenEntryIdsRef.current.has(msg.id)
          ) {
            seenEntryIdsRef.current.add(msg.id);
            showTransientJoinNotice({
              id: msg.id,
              uid: msg.senderId,
              name: msg.senderName,
              avatar: msg.senderAvatar || '',
              level: msg.senderLevel || 1,
              vip: msg.senderVip || 0,
              svip: msg.senderSuperVip || 0,
              blueTick: Boolean(msg.senderBlueTick),
              text: msg.text || (msg.entryType === 'left' ? 'left the room' : 'joined the room'),
              isLeft: msg.entryType === 'left',
            });
          }

          if (msg.giftId && !seenGiftIdsRef.current.has(msg.id)) {
            seenGiftIdsRef.current.add(msg.id);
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
            const comboMatch = msg.text?.match(/×(\d+)/);
            const comboNum = comboMatch ? Math.max(1, Number(comboMatch[1])) : 1;
            const recipientMatch = msg.text?.match(/\bto\s+(.+)$/i);
            const recipientName = recipientMatch ? recipientMatch[1].trim() : room.hostName;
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
        if (closingRoomRef.current) return;
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return () => unsub();
  }, [firebaseUser, room.id, room.hostName]);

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
    seenEntryIdsRef.current.add(joinMsgId);
    if (activeTier) {
      setActiveEntryBanner({
        id: joinMsgId,
        uid: currentUser.uid,
        name: currentUser.displayName || 'Angel User',
        avatar: currentUser.avatarUrl || '',
        blueTick: myBlueTick,
        tier: activeTier,
      });
    } else {
      showTransientJoinNotice({
        id: joinMsgId,
        uid: currentUser.uid,
        name: currentUser.displayName || 'Angel User',
        avatar: currentUser.avatarUrl || '',
        level: currentUser.level || 1,
        vip: myVip,
        svip: mySvip,
        blueTick: myBlueTick,
        text: joinText,
      });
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
      entryType,
      text: clampString(joinText, 300),
      giftId: '',
      giftName: '',
      createdAt: serverTimestamp(),
    }).catch(() => {
      // Non-blocking room join announcement
    });
  }, [firebaseUser, room.id, currentUser]);

  // Post a "left the room" notice & clear viewer presence when leaving
  const postLeaveNotice = () => {
    if (!firebaseUser || !currentUser.uid) return;
    void deleteDoc(doc(db, 'rooms', room.id, 'viewers', currentUser.uid)).catch(() => undefined);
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
      entryType: '',
      edited: false,
      text: clean,
      giftId: '',
      giftName: '',
    };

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
      for (let i = 2; i <= partyGuestCapacity; i++) {
        if (!occupied.has(i)) {
          found = i;
          break;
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
      targetSeat === 1 ? 'Joined VIP Seat #1!' : `Joined Seat #${targetSeat}!`,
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

  const handleSendGift = async (gift: StoreGiftItem): Promise<boolean> => {
    const targetUid = room.type === 'party' ? partyGiftTargetUid : undefined;
    const ok = await sendGiftInRoom(room, gift, pkSide, targetUid, 1);
    if (!ok) return false;
    setGiftTrayOpen(false);
    // Offer a quick on-stage Combo button for 5.5s if user still has coins for another hit
    if (privateUser.coins - gift.price >= gift.price) {
      setStageCombo({
        gift,
        pkSide,
        partyRecipientUid: targetUid,
        count: 1,
      });
      resetStageComboTimer();
    } else {
      setStageCombo(null);
    }
    return true;
  };

  const handleComboSendGift = async (
    gift: StoreGiftItem,
    comboCount: number
  ): Promise<boolean> => {
    const targetUid = room.type === 'party' ? partyGiftTargetUid : undefined;
    return sendGiftInRoom(room, gift, pkSide, targetUid, comboCount);
  };

  const handleStageComboTap = () => {
    if (!stageCombo) return;
    if (privateUser.coins < stageCombo.gift.price) {
      setStageCombo(null);
      showToast('Insufficient Gold Coins in your Wallet', 'error');
      return;
    }
    const nextCount = stageCombo.count + 1;
    setStageCombo((prev) => (prev ? { ...prev, count: nextCount } : null));
    resetStageComboTimer();
    void sendGiftInRoom(
      room,
      stageCombo.gift,
      stageCombo.pkSide,
      stageCombo.partyRecipientUid,
      nextCount
    );
  };

  const openPartyGiftFor = (uid: string) => {
    setPartyGiftTargetUid(uid);
    setGiftTrayOpen(true);
  };

  const openLeaderboard = (initial: LeaderboardInitialTab) => {
    setLeaderboardTab(initial);
    setLeaderboardOpen(true);
  };

  const openHostControls = (tab: HostControlsTab = 'vip', focusUid: string | null = null) => {
    setHostControlsTab(tab);
    setHostControlsFocusUid(focusUid);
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
            displayName: hostSeatData.displayName,
            seatLabel: 'Host',
            avatarUrl: hostSeatData.avatarUrl,
            giftsReceived: hostSeatData.giftsReceived || 0,
          },
          ...room.seats
            .filter((s) => s.seatIndex >= 1 && s.uid !== hostSeatData.uid)
            .sort((a, b) => a.seatIndex - b.seatIndex)
            .map((s) => ({
              uid: s.uid,
              displayName: s.displayName,
              seatLabel: s.seatIndex === 1 ? 'VIP Seat' : `Seat ${s.seatIndex}`,
              avatarUrl: s.avatarUrl,
              giftsReceived: s.giftsReceived || 0,
            })),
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

    // Always include active Host, seated guests, and registered live viewers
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

    return Array.from(map.values()).sort((a, b) => {
      if (a.isHostUser) return -1;
      if (b.isHostUser) return 1;
      if (a.seatIndex !== null && b.seatIndex === null) return -1;
      if (a.seatIndex === null && b.seatIndex !== null) return 1;
      if (a.seatIndex !== null && b.seatIndex !== null) return a.seatIndex - b.seatIndex;
      return b.superVipLevel * 20 + b.vipLevel - (a.superVipLevel * 20 + a.vipLevel);
    });
  }, [room.blockedUids, room.kickedUids, room.seats, room.hostId, room.hostName, room.hostAvatar, roomViewers, userProfileById]);

  const activeViewerCount = Math.max(liveParticipants.length, livePeerCount, 1);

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

    const fallbackProfile: PublicProfile = prof || {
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

  // Host Quick Actions from the Room User Profile Card
  const handleCardAssignVipSeat = async (target: NonNullable<typeof selectedRoomUser>) => {
    if (!isHost || target.isTargetHost || !target.seat || target.seat.seatIndex === 1) return;
    setCardBusy(true);
    try {
      const targetSeat = target.seat;
      const existingVipOccupant = room.seats.find(
        (s) => s.seatIndex === 1 && s.uid !== target.uid
      );
      const nextSeats: RoomSeat[] = room.seats.map((s) => {
        if (s.uid === target.uid) {
          return { ...s, seatIndex: 1 };
        }
        if (existingVipOccupant && s.uid === existingVipOccupant.uid) {
          return { ...s, seatIndex: targetSeat.seatIndex };
        }
        return s;
      });
      await updateDoc(doc(db, 'rooms', room.id), {
        seats: nextSeats,
        vipSeatAssigneeUid: target.uid,
        vipSeatAssigneeName: clampString(target.displayName, 60),
        updatedAt: serverTimestamp(),
      });
      showToast(`${target.displayName} promoted to VIP Seat #1!`, 'gold');
      setSelectedRoomUserUid(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    } finally {
      setCardBusy(false);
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

  return (
    <div className="fixed inset-0 z-50 w-screen h-[100dvh] min-h-[100dvh] bg-[#090612] overflow-hidden select-none">
      {/* Hidden HTML5 Audio Player for Party Music */}
      <audio
        ref={audioRef}
        onEnded={() => setIsMusicPlaying(false)}
        className="hidden"
      />

      {/* FULL-BLEED 100% EDGE-TO-EDGE BACKGROUND LAYER (Cover Photo / Full-Screen Live Video / PK Split) */}
      <div className="absolute inset-0 z-0 w-full h-full overflow-hidden">
        {room.type === 'pk' ? (
          <div className="absolute inset-0 w-full h-full grid grid-cols-2">
            <div className="relative w-full h-full overflow-hidden">
              {isHost && camOn && localMediaStream && localMediaStream.getVideoTracks().length > 0 ? (
                <video
                  ref={localPkVideoRef}
                  autoPlay
                  playsInline
                  muted
                  onLoadedMetadata={(e) => {
                    e.currentTarget.play().catch(() => undefined);
                  }}
                  className={`absolute inset-0 block w-full h-full min-w-full min-h-full object-cover object-center ${
                    cameraFacing === 'user' ? '-scale-x-100' : ''
                  }`}
                />
              ) : remoteVideoStreams[room.hostId] ? (
                <video
                  ref={remoteHostVideoRef}
                  autoPlay
                  playsInline
                  muted
                  onLoadedMetadata={(e) => {
                    e.currentTarget.play().catch(() => undefined);
                  }}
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
                <video
                  ref={localPkVideoRef}
                  autoPlay
                  playsInline
                  muted
                  onLoadedMetadata={(e) => {
                    e.currentTarget.play().catch(() => undefined);
                  }}
                  className={`absolute inset-0 block w-full h-full min-w-full min-h-full object-cover object-center ${
                    cameraFacing === 'user' ? '-scale-x-100' : ''
                  }`}
                />
              ) : room.pkChallengerId && remoteVideoStreams[room.pkChallengerId] ? (
                <video
                  ref={remoteChallengerVideoRef}
                  autoPlay
                  playsInline
                  muted
                  onLoadedMetadata={(e) => {
                    e.currentTarget.play().catch(() => undefined);
                  }}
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
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={(e) => {
                  e.currentTarget.play().catch(() => undefined);
                }}
                className={`absolute inset-0 block w-full h-full min-w-full min-h-full object-cover object-center ${
                  cameraFacing === 'user' ? '-scale-x-100' : ''
                }`}
              />
            ) : !isHost && room.type === 'solo' && remoteVideoStreams[room.hostId] ? (
              <video
                ref={remoteHostVideoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={(e) => {
                  e.currentTarget.play().catch(() => undefined);
                }}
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
        activeGift={activeGiftBurst}
        roomContext={room.type === 'party' ? 'party' : 'live'}
        contained
        bottomOffsetPx={56}
        hideSenderPill={room.type === 'party'}
      />

      {/* FOREGROUND TRANSPARENT HUD STACK (100% Height: Top Header + Upper 55% Seats + Lower 40% Comments + Single-Row Bottom Bar) */}
      <div className="relative z-10 h-full w-full max-w-3xl mx-auto flex flex-col overflow-hidden">
        {/* TOP NAVIGATION HEADER */}
        <header className="shrink-0 px-2.5 sm:px-4 pt-2 pb-1 flex items-center justify-between gap-1.5">
          {/* Left: Host DP + Name + Timer + Clickable Live Viewers Count + Rank + Follow */}
          <div className="flex items-center gap-1.5 min-w-0 bg-black/38 backdrop-blur-md border border-white/12 rounded-2xl p-1 pr-2">
            <button
              type="button"
              onClick={() => openRoomUserCard(room.hostId)}
              className="flex items-center gap-1.5 min-w-0 cursor-pointer"
            >
              <AngelAvatar
                src={hostProfile?.avatarUrl || room.hostAvatar}
                name={room.hostName}
                size="xs"
                frameId={hostProfile?.activeFrameId}
                showBlueTick={hasEffectiveBlueTick(hostProfile)}
              />
              <div className="min-w-0 text-left">
                <div className="flex items-center gap-1">
                  <p className="text-[11px] font-bold text-white truncate max-w-[78px] sm:max-w-[140px]">
                    {room.hostName}
                  </p>
                  {isKycVerified(hostProfile) && <KycVerifiedBadge compact />}
                </div>
                <p className="text-[9px] text-[#E4DCF5] font-mono-num flex items-center gap-1">
                  <span className="inline-flex items-center gap-0.5 text-[#F5C451]">
                    <Clock className="w-2.5 h-2.5" />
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
              className="h-7 px-2 rounded-xl bg-white/10 hover:bg-[#9B5CFF]/30 border border-white/15 hover:border-[#C084FC]/60 text-white flex items-center gap-1 text-[10px] font-mono-num font-bold cursor-pointer shrink-0 transition-colors"
            >
              <Eye className="w-3 h-3 text-[#C084FC]" />
              <span>{formatCompactNumber(activeViewerCount)}</span>
            </button>

            <button
              type="button"
              onClick={() => openLeaderboard('creators')}
              title="Overall App Ranking"
              aria-label="Open overall app ranking leaderboard"
              className="w-7 h-7 sm:w-auto sm:px-2 rounded-xl bg-gradient-to-r from-[#D99B26]/30 to-[#F5C451]/30 border border-[#F5C451]/45 text-[#F5C451] flex items-center justify-center gap-1 text-[10px] font-bold cursor-pointer shrink-0"
            >
              <Trophy className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Rank</span>
            </button>

            {!isHost && (
              <button
                type="button"
                onClick={() => void toggleFollow(room.hostId)}
                className={`h-7 px-2 rounded-xl text-[10px] font-bold flex items-center gap-0.5 cursor-pointer shrink-0 ${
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

          {/* Right: Top 3 Party Contributors + X Exit */}
          <div className="flex items-center gap-1.5 shrink-0">
            {room.type === 'party' && (
              <button
                type="button"
                onClick={() => openLeaderboard('contributors')}
                title="Top 3 Party Contributors"
                aria-label="View Top 3 Party Contributors"
                className="flex items-center gap-1 px-1.5 py-1 rounded-2xl bg-black/38 backdrop-blur-md border border-[#F5C451]/30 hover:border-[#F5C451]/70 transition-colors cursor-pointer"
              >
                {CONTRIBUTOR_RINGS.map((slot, idx) => {
                  const contributor = topThreeContributors[idx];
                  return (
                    <div key={slot.rank} className="relative">
                      <div
                        className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full p-[1.5px] bg-gradient-to-tr ${slot.ring}`}
                      >
                        {contributor ? (
                          contributor.avatarUrl ? (
                            <img
                              src={contributor.avatarUrl}
                              alt={contributor.displayName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full rounded-full object-cover border border-[#120C21]"
                            />
                          ) : (
                            <div className="w-full h-full rounded-full bg-[#241A42] border border-[#120C21] flex items-center justify-center text-[8px] font-bold text-[#F5C451]">
                              {getInitials(contributor.displayName)}
                            </div>
                          )
                        ) : (
                          <div className="w-full h-full rounded-full bg-[#19112E] border border-[#120C21] flex items-center justify-center text-[#9B8FC0]">
                            <Crown className="w-2.5 h-2.5 opacity-60" />
                          </div>
                        )}
                      </div>
                      <span
                        className={`absolute -bottom-1 left-1/2 -translate-x-1/2 min-w-[12px] h-[12px] px-0.5 rounded-full text-[7px] font-extrabold font-mono-num flex items-center justify-center shadow ${slot.badge}`}
                      >
                        {slot.rank}
                      </span>
                    </div>
                  );
                })}
              </button>
            )}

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
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-black/40 backdrop-blur-md border border-white/15 text-white hover:bg-rose-500/35 hover:border-rose-400/50 flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Room Title & Optional Host Broadcast Notice (Ultra-compact 1 line) */}
        {(room.roomNotice || room.type === 'party') && (
          <div className="shrink-0 px-3 pb-0.5 flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold text-white/95 truncate drop-shadow flex items-center gap-1.5">
              <span className="text-[#F5C451]">{room.title}</span>
              {room.seatsLocked && room.type === 'party' && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded bg-amber-500/25 border border-amber-400/40 text-[9px] text-amber-200 font-semibold">
                  <Lock className="w-2.5 h-2.5" />
                  Seats Locked
                </span>
              )}
            </p>
            <span className="text-[10px] font-mono-num font-bold text-[#F5C451] bg-black/35 backdrop-blur-sm px-2 py-0.5 rounded-lg border border-white/10 shrink-0">
              {privateUser.coins.toLocaleString()} Coins
            </span>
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

        {/* Special Animated VIP / Super VIP Room Entry Ribbon Banner */}
        <AnimatePresence>
          {activeEntryBanner && (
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
                  background: activeEntryBanner.tier.ribbonGradient,
                  borderColor: activeEntryBanner.tier.borderHex,
                  boxShadow: `0 10px 30px ${activeEntryBanner.tier.glowRgba}`,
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
                  frameId={activeEntryBanner.tier.frameId}
                  showBlueTick={activeEntryBanner.blueTick}
                />
                <div className="min-w-0 flex-1 relative z-10">
                  <div className="flex items-center gap-1 flex-wrap">
                    <VipRibbonBadge tierOverride={activeEntryBanner.tier} size="xs" />
                    <span
                      style={{ color: activeEntryBanner.tier.textColor }}
                      className="text-[11px] font-extrabold truncate"
                    >
                      {activeEntryBanner.name}
                    </span>
                  </div>
                  <p
                    style={{ color: activeEntryBanner.tier.textColor }}
                    className="text-[9px] font-semibold opacity-95 truncate"
                  >
                    {activeEntryBanner.tier.entryTagline}
                  </p>
                </div>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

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

        {/* UPPER ~55% PARTY STAGE: Starts Immediately Below Top Nav (Host Centered Top + Left Gift Banner + 8 or 16 Seats Underneath) */}
        {room.type === 'party' && (
          <section className="shrink-0 max-h-[55%] overflow-y-auto px-2 sm:px-4 pt-1 pb-1">
            <div className="w-full max-w-xl mx-auto">
              {/* Row 1: Left-of-Host Gift Banner | Centered Host Seat | Balancing Right Spacer */}
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 sm:gap-2.5 mb-1.5">
                {/* LEFT OF HOST DP: Party Gift Send Banner (Replaces bottom gift pill & comment spam) */}
                <div className="min-w-0 flex justify-end items-center">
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
                        className="w-full max-w-[168px] sm:max-w-[220px] text-left rounded-2xl bg-gradient-to-r from-[#1A1130]/92 via-[#2B194D]/92 to-[#D99B26]/35 backdrop-blur-md border border-[#F5C451]/60 px-2 py-1.5 shadow-[0_6px_22px_rgba(245,196,81,0.35)] flex items-center gap-1.5 cursor-pointer"
                      >
                        <GiftThumbnail
                          gift={activeGiftBurst.gift}
                          sizeClass="w-8 h-8 sm:w-9 sm:h-9 shrink-0"
                          iconClass="w-4 h-4"
                        />
                        <div className="min-w-0 flex-1 leading-tight">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="text-[10px] font-extrabold text-[#F5C451] truncate">
                              {activeGiftBurst.senderName}
                            </span>
                            {(activeGiftBurst.comboCount || 1) > 1 && (
                              <span className="px-1 py-[0.5px] rounded bg-gradient-to-r from-[#9B5CFF] to-[#F5C451] text-[#140D04] text-[8px] font-black font-mono-num shrink-0">
                                ×{activeGiftBurst.comboCount}
                              </span>
                            )}
                          </div>
                          <p className="text-[9px] text-white/95 font-semibold line-clamp-2 break-words">
                            sent <span className="text-[#FDE047]">{activeGiftBurst.gift.name}</span>
                            {typeof activeGiftBurst.coins === 'number' && activeGiftBurst.coins > 0
                              ? ` (${activeGiftBurst.coins.toLocaleString()} Coins)`
                              : ''}
                            {activeGiftBurst.recipientName
                              ? ` to ${activeGiftBurst.recipientName}`
                              : ''}
                          </p>
                        </div>
                      </motion.button>
                    )}
                  </AnimatePresence>
                </div>

                {/* CENTER: Host Seat */}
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

                  <div className="mt-0.5 flex items-center justify-center gap-1 max-w-[160px]">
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
                </div>

                {/* RIGHT: Balancing Spacer so Host DP stays centered */}
                <div aria-hidden="true" />
              </div>

              {/* Guest Seats Grid: 4 Columns, Tightly Sized for Both 8 and 16 Seats */}
              <div
                className={`grid grid-cols-4 ${
                  isSixteenSeats ? 'gap-x-1 gap-y-1 sm:gap-x-2 sm:gap-y-1.5' : 'gap-x-1.5 gap-y-2 sm:gap-x-3 sm:gap-y-2.5'
                }`}
              >
                {Array.from({ length: partyGuestCapacity }).map((_, offset) => {
                  const seatNumber = offset + 1;
                  const isVipSeat = seatNumber === 1;
                  const occupant = room.seats.find((s) => s.seatIndex === seatNumber);
                  const isMySeat = occupant?.uid === currentUser.uid;
                  const seatLabel = isVipSeat ? 'VIP Seat' : `Seat ${seatNumber}`;
                  const vipReservedForOther =
                    isVipSeat &&
                    !occupant &&
                    room.vipSeatAssigneeUid !== currentUser.uid;

                  return (
                    <div key={seatNumber} className="flex flex-col items-center min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (isHost && isVipSeat && !occupant) {
                            openHostControls('vip');
                            return;
                          }
                          if (occupant && !isMySeat) {
                            openRoomUserCard(occupant.uid);
                          } else {
                            void togglePartySeat(room, seatNumber);
                          }
                        }}
                        className="relative group cursor-pointer"
                      >
                        {isVipSeat && (
                          <span className="absolute -top-2 left-1/2 -translate-x-1/2 z-10 px-1.5 py-[1px] rounded-md bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[7px] font-extrabold uppercase tracking-wider flex items-center gap-0.5 shadow whitespace-nowrap">
                            <Crown className="w-2 h-2" />
                            VIP
                          </span>
                        )}

                        <div
                          className={`relative rounded-full flex items-center justify-center transition-all ${
                            isSixteenSeats
                              ? 'w-10 h-10 sm:w-12 sm:h-12'
                              : 'w-12 h-12 sm:w-14 sm:h-14'
                          } ${
                            occupant
                              ? speakingUids.has(occupant.uid) && !occupant.isMuted
                                ? 'p-[2px] bg-gradient-to-tr from-emerald-400 via-[#F5C451] to-emerald-400 ring-2 ring-emerald-400/75 shadow-[0_0_20px_rgba(52,211,153,0.6)] scale-[1.03]'
                                : isVipSeat
                                ? 'p-[2px] bg-gradient-to-tr from-[#F5C451] via-[#C084FC] to-[#F5C451] shadow-[0_0_16px_rgba(245,196,81,0.45)]'
                                : 'p-[2px] bg-gradient-to-tr from-[#9B5CFF] to-[#F5C451]/80'
                              : isVipSeat
                              ? 'bg-black/42 backdrop-blur-sm border border-[#F5C451]/70 hover:border-[#F5C451]'
                              : 'bg-black/38 backdrop-blur-sm border border-dashed border-white/30 hover:border-[#F5C451]/60'
                          }`}
                        >
                          {occupant ? (
                            <>
                              {occupant.avatarUrl ? (
                                <img
                                  src={occupant.avatarUrl}
                                  alt={occupant.displayName}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full rounded-full object-cover border border-[#120C21]"
                                />
                              ) : (
                                <div className="w-full h-full rounded-full bg-[#241A42] border border-[#120C21] flex items-center justify-center text-[10px] font-bold text-[#F5C451]">
                                  {getInitials(occupant.displayName)}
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
                          ) : (
                            <div
                              className={`flex flex-col items-center ${
                                isVipSeat
                                  ? 'text-[#F5C451]'
                                  : 'text-white/80 group-hover:text-[#F5C451]'
                              }`}
                            >
                              {isVipSeat ? (
                                vipReservedForOther ? (
                                  <Lock className="w-3.5 h-3.5" />
                                ) : (
                                  <Crown className="w-3.5 h-3.5" />
                                )
                              ) : room.seatsLocked ? (
                                <Lock className="w-3 h-3 opacity-80" />
                              ) : (
                                <Mic className="w-3.5 h-3.5 opacity-85" />
                              )}
                              <span className="text-[8px] font-bold leading-none mt-0.5">
                                {isVipSeat ? 'VIP' : seatNumber}
                              </span>
                            </div>
                          )}
                        </div>
                      </button>

                      {/* Occupant Name or VIP Assignee / Seat Label */}
                      <span
                        className={`mt-0.5 text-[9px] sm:text-[10px] font-semibold truncate max-w-[70px] drop-shadow ${
                          occupant
                            ? 'text-white'
                            : isVipSeat
                            ? 'text-[#F5C451]'
                            : 'text-white/85'
                        }`}
                      >
                        {occupant
                          ? isMySeat
                            ? `${occupant.displayName.split(' ')[0]} (You)`
                            : occupant.displayName
                          : isVipSeat && room.vipSeatAssigneeName
                          ? room.vipSeatAssigneeName
                          : seatLabel}
                      </span>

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
                        <span className="text-[8px] text-white/65 leading-none">
                          {isVipSeat
                            ? room.vipSeatAssigneeName
                              ? 'VIP Assigned'
                              : isHost
                              ? 'Tap Assign'
                              : 'Host VIP'
                            : room.seatsLocked
                            ? 'Locked'
                            : 'Open'}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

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
                      {myPendingInvite.seatIndex === 1
                        ? 'VIP Seat #1'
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
          {/* Transient 5.5s Normal User Join/Leave Notice (auto-disappears, never clogs comments) */}
          <AnimatePresence>
            {transientJoinNotice && (
              <motion.button
                key={transientJoinNotice.id}
                type="button"
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 24 }}
                transition={{ duration: 0.28 }}
                onClick={() => openRoomUserCard(transientJoinNotice.uid)}
                className={`w-fit max-w-[92%] rounded-2xl px-2.5 py-1 backdrop-blur-md border text-[11px] flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  transientJoinNotice.isLeft
                    ? 'bg-rose-950/55 border-rose-400/30 text-rose-100/95'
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
                  <span className="font-bold text-[#F5C451] inline-flex items-center gap-0.5 truncate max-w-[110px]">
                    {transientJoinNotice.name}
                    {transientJoinNotice.blueTick && <BlueTickBadge size="xs" />}
                  </span>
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
            )}
          </AnimatePresence>

          <div className="max-h-full overflow-y-auto space-y-1.5 pr-0.5">
            {chatOnlyMessages.map((m) => {
              const { avatar, level, svip, vip } = resolveMessageMeta(m);
              const isMine = m.senderId === currentUser.uid;
              const isRegularComment = m.senderId !== 'system';
              const canEdit = isMine && isRegularComment;
              const canDelete =
                m.senderId !== 'system' && (isMine || isHost || isSuperAdmin);

              // Regular Comment Row: DP + Name + Level + VIP/SVIP on top, comment text below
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
                      {/* Header line: Name + Level + VIP/SVIP + Edit/Delete */}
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

        {/* Sleek Transparent Comment Composer (pops up cleanly above single-row bottom bar when tapped) */}
        {chatComposerOpen && (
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

        {/* BOTTOM ~5% SINGLE-ROW TRANSPARENT CONTROL BAR (ALL BUTTONS IN ONE COMPACT LINE ON MOBILE & WEB!) */}
        <footer className="shrink-0 px-2 sm:px-4 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-1 flex-nowrap">
          {/* 1. Comment Trigger */}
          <button
            type="button"
            onClick={() => setChatComposerOpen((o) => !o)}
            title="Write comment"
            aria-label="Toggle comment input"
            className={`w-[34px] h-[34px] min-[390px]:w-9 min-[390px]:h-9 sm:w-auto sm:px-3 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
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
            className={`w-[34px] h-[34px] min-[390px]:w-9 min-[390px]:h-9 sm:w-10 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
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
            className={`w-[34px] h-[34px] min-[390px]:w-9 min-[390px]:h-9 sm:w-10 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
              speakerOn
                ? 'bg-black/42 border-white/18 text-[#F5C451] hover:border-[#F5C451]/60'
                : 'bg-rose-500/30 border-rose-400/55 text-rose-200'
            }`}
          >
            {speakerOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {/* 4, 5, 6. Host Party Buttons: Mute All, Music, Cover Photo */}
          {room.type === 'party' && isHost && (
            <>
              <button
                type="button"
                onClick={() => void toggleMuteAllPartyGuests(room)}
                title={allGuestsMuted ? 'Unmute all guests' : 'Mute all guest seats'}
                aria-label={allGuestsMuted ? 'Unmute all guests' : 'Mute all guests'}
                className={`relative w-[34px] h-[34px] min-[390px]:w-9 min-[390px]:h-9 sm:w-auto sm:px-2.5 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors ${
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
                className={`w-[34px] h-[34px] min-[390px]:w-9 min-[390px]:h-9 sm:w-auto sm:px-2.5 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors ${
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
                className="w-[34px] h-[34px] min-[390px]:w-9 min-[390px]:h-9 sm:w-auto sm:px-2.5 sm:h-10 rounded-xl bg-black/42 backdrop-blur-md border border-white/18 hover:border-[#F5C451]/60 text-[#F5C451] flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors"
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
                className={`w-[34px] h-[34px] min-[390px]:w-9 min-[390px]:h-9 sm:w-10 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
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
                  className="w-[34px] h-[34px] min-[390px]:w-9 min-[390px]:h-9 sm:w-10 sm:h-10 rounded-xl bg-black/42 backdrop-blur-md border border-white/18 text-[#F5C451] flex items-center justify-center cursor-pointer shrink-0"
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>
              )}
            </>
          )}

          {/* 7. NEW HOST CONTROLS BUTTON (VIP Seat, Invite, Kick, Block, Clear Chat, Broadcast Settings) */}
          {isHost && (
            <button
              type="button"
              onClick={() => openHostControls('vip')}
              title="Host Room Controls (VIP Seat, Invite, Moderation, Broadcast)"
              aria-label="Open Host Controls"
              className="w-[34px] h-[34px] min-[390px]:w-9 min-[390px]:h-9 sm:w-auto sm:px-2.5 sm:h-10 rounded-xl bg-[#F5C451]/22 backdrop-blur-md border border-[#F5C451]/60 hover:bg-[#F5C451]/35 text-[#F5C451] flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors"
            >
              <Sliders className="w-4 h-4" />
              <span className="hidden sm:inline text-[11px] font-bold">Controls</span>
            </button>
          )}

          {/* 8. Like / Heart */}
          <button
            type="button"
            onClick={() => setHeartsCount((c) => c + 1)}
            title="Send Like"
            aria-label="Send Like"
            className="relative w-[34px] h-[34px] min-[390px]:w-9 min-[390px]:h-9 sm:w-auto sm:px-2.5 sm:h-10 rounded-xl bg-black/42 backdrop-blur-md border border-white/18 hover:border-rose-400/60 text-white flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer shrink-0"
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

          {/* 9. Send Gift (+ Floating Rapid Stage Combo Button right above when active) */}
          <div className="relative shrink-0">
            <AnimatePresence>
              {stageCombo && privateUser.coins >= stageCombo.gift.price && (
                <motion.button
                  key="stage-combo-btn"
                  type="button"
                  initial={{ opacity: 0, scale: 0.7, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.7, y: 12 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={handleStageComboTap}
                  title={`Rapid Combo ${stageCombo.gift.name} (${stageCombo.gift.price.toLocaleString()} Coins)`}
                  className="absolute bottom-[calc(100%+10px)] right-0 z-30 flex items-center gap-1.5 pl-1.5 pr-3 py-1.5 rounded-2xl bg-gradient-to-r from-[#7C3AED] via-[#A855F7] to-[#F5C451] text-white shadow-[0_6px_26px_rgba(168,85,247,0.6)] border border-[#F5C451]/70 cursor-pointer whitespace-nowrap"
                >
                  <GiftThumbnail
                    gift={stageCombo.gift}
                    sizeClass="w-7 h-7 shrink-0"
                    iconClass="w-3.5 h-3.5"
                  />
                  <div className="text-left leading-tight">
                    <div className="flex items-center gap-0.5 text-[11px] font-black tracking-wide">
                      <Zap className="w-3 h-3 fill-current text-[#FEF08A]" />
                      <span>COMBO ×{stageCombo.count}</span>
                    </div>
                    <p className="text-[9px] font-mono-num font-bold text-[#FEF08A]">
                      {stageCombo.gift.price.toLocaleString()} Coins
                    </p>
                  </div>
                </motion.button>
              )}
            </AnimatePresence>

            <button
              type="button"
              onClick={() => setGiftTrayOpen(true)}
              title="Send Gift"
              aria-label="Send Gift"
              className="w-[34px] h-[34px] min-[390px]:w-9 min-[390px]:h-9 sm:w-auto sm:px-3.5 sm:h-10 rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-extrabold text-xs flex items-center justify-center gap-1 shadow-[0_4px_18px_rgba(245,196,81,0.4)] hover:brightness-110 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <Gift className="w-4 h-4" />
              <span className="hidden sm:inline">Gift</span>
            </button>
          </div>
        </footer>
      </div>

      {/* Host Controls Sheet (VIP Seat Assignment, Seat Invites, Kick/Block, Clear History, Broadcast Settings) */}
      {isHost && (
        <PartyHostControlsModal
          open={hostControlsOpen}
          onClose={() => setHostControlsOpen(false)}
          room={room}
          allUsers={allUsers}
          roomViewers={roomViewers}
          messages={messages}
          initialTab={hostControlsTab}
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
                  : p.seatIndex === 1
                  ? 'VIP #1'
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
                          : p.seatIndex === 1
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
                  <div className="flex items-center gap-1.5">
                    <h3 className="font-display text-base font-extrabold text-white truncate">
                      {selectedRoomUser.displayName}
                    </h3>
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
                        ? selectedRoomUser.seat.seatIndex === 1
                          ? 'VIP Seat #1'
                          : `Seat #${selectedRoomUser.seat.seatIndex}`
                        : 'Live Viewer'}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRoomUserUid(null)}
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
                      {selectedRoomUser.seat.seatIndex !== 1 && (
                        <button
                          type="button"
                          disabled={cardBusy}
                          onClick={() => void handleCardAssignVipSeat(selectedRoomUser)}
                          className="min-h-[40px] px-2.5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Crown className="w-3.5 h-3.5" />
                          Assign VIP #1
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={cardBusy}
                        onClick={() => void handleCardUnseat(selectedRoomUser)}
                        className={`min-h-[40px] px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 ${
                          selectedRoomUser.seat.seatIndex === 1 ? 'col-span-2' : ''
                        }`}
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        Unseat
                      </button>
                    </>
                  ) : room.type === 'party' ? (
                    <button
                      type="button"
                      disabled={cardBusy}
                      onClick={() => void handleCardInviteToSeat(selectedRoomUser)}
                      className="col-span-2 min-h-[40px] px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Invite to Seat
                    </button>
                  ) : null}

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
                </div>
              </div>
            )}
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
            <button
              type="button"
              onClick={() => {
                const roomIdToEnd = room.id;
                closingRoomRef.current = true;
                handleStopMusic();
                setHostExitOpen(false);
                onClose();
                void endLiveRoom(roomIdToEnd);
              }}
              className="w-full min-h-[46px] rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-bold text-white cursor-pointer"
            >
              End Live &amp; Close Room
            </button>
            <button
              type="button"
              onClick={() => {
                postLeaveNotice();
                handleStopMusic();
                setHostExitOpen(false);
                scheduleHostRoomAutoClose(room.id, 4000);
                onClose();
              }}
              className="w-full min-h-[44px] rounded-xl bg-white/8 hover:bg-white/14 text-xs font-semibold text-white cursor-pointer"
            >
              Leave Room (Auto-Closes in 5s)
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

      {/* Gift Tray Modal */}
      <GiftTrayModal
        open={giftTrayOpen}
        onClose={() => setGiftTrayOpen(false)}
        coins={privateUser.coins}
        recipientName={
          room.type === 'pk' && pkSide === 'challenger'
            ? room.pkChallengerName
            : room.type === 'party' && activePartyRecipient
            ? `${activePartyRecipient.displayName} (${activePartyRecipient.seatLabel})`
            : room.hostName
        }
        onSend={(gift) => handleSendGift(gift)}
        onComboSend={(gift, comboCount) => handleComboSendGift(gift, comboCount)}
        pkMode={room.type === 'pk'}
        pkSide={pkSide}
        onChangePkSide={setPkSide}
        hostName={room.hostName}
        challengerName={room.pkChallengerName}
        partyRecipients={partyRecipients}
        selectedPartyUid={activePartyRecipient?.uid || room.hostId}
        onSelectPartyUid={setPartyGiftTargetUid}
      />
    </div>
  );
};
