import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Ban,
  Check,
  Crown,
  Globe,
  Hand,
  Image as ImageIcon,
  KeyRound,
  LayoutGrid,
  Lock,
  Megaphone,
  MessageSquareOff,
  MicOff,
  Music,
  Power,
  Search,
  Send,
  ShieldAlert,
  Sliders,
  Trash2,
  Unlock,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { clampArray, clampString, db, handleFirestoreError, OperationType } from '../firebase';
import { AngelAvatar } from './AngelAvatar';
import { isProtectedStaffProfile, VipRibbonBadge } from './VerificationBadges';
import { getEffectiveSuperVipLevel, getEffectiveVipLevel } from '../data/vipCharmSystem';
import {
  VIP_SEAT_INDEX,
  type LiveRoom,
  type PublicProfile,
  type RoomMessage,
  type RoomSeat,
  type RoomSeatInvite,
  type RoomSeatRequest,
  type RoomViewer,
} from '../types/angel';

export type HostControlsTab = 'vip' | 'invite' | 'moderation' | 'broadcast';

interface PartyHostControlsModalProps {
  open: boolean;
  onClose: () => void;
  room: LiveRoom;
  hostLevel?: number;
  allUsers: PublicProfile[];
  roomViewers: RoomViewer[];
  messages: RoomMessage[];
  initialTab?: HostControlsTab;
  initialInviteSeatIndex?: number | null;
  focusUserUid?: string | null;
  allGuestsMuted: boolean;
  onToggleMuteAll: () => void;
  onOpenMusic: () => void;
  onOpenCover: () => void;
  onRequestEndRoom: () => void;
  onClearedHistory: () => void;
  showToast: (msg: string, tone?: 'info' | 'gold' | 'error') => void;
}

interface RoomParticipant {
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  level: number;
  vipLevel: number;
  superVipLevel: number;
  seatIndex: number | null;
}

export const PartyHostControlsModal: React.FC<PartyHostControlsModalProps> = ({
  open,
  onClose,
  room,
  hostLevel,
  allUsers,
  roomViewers,
  messages,
  initialTab = 'vip',
  initialInviteSeatIndex = null,
  focusUserUid = null,
  allGuestsMuted,
  onToggleMuteAll,
  onOpenMusic,
  onOpenCover,
  onRequestEndRoom,
  onClearedHistory,
  showToast,
}) => {
  const [activeTab, setActiveTab] = useState<HostControlsTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSeatForInvite, setSelectedSeatForInvite] = useState<number>(0);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmClearChat, setConfirmClearChat] = useState(false);

  // Broadcast settings form state
  const [roomTitleDraft, setRoomTitleDraft] = useState(room.title);
  const [roomNoticeDraft, setRoomNoticeDraft] = useState(room.roomNotice || '');
  const [isPrivateDraft, setIsPrivateDraft] = useState(Boolean(room.isPrivate));
  const [pinCodeDraft, setPinCodeDraft] = useState(room.pinCode || '');

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setConfirmClearChat(false);
      setRoomTitleDraft(room.title);
      setRoomNoticeDraft(room.roomNotice || '');
      setIsPrivateDraft(Boolean(room.isPrivate));
      setPinCodeDraft(room.pinCode || '');
      if (typeof initialInviteSeatIndex === 'number' && initialInviteSeatIndex >= 0) {
        setSelectedSeatForInvite(initialInviteSeatIndex);
      } else {
        setSelectedSeatForInvite(0);
      }
      if (focusUserUid) {
        const focused =
          roomViewers.find((v) => v.uid === focusUserUid) ||
          allUsers.find((u) => u.uid === focusUserUid);
        setSearchQuery(focused?.displayName || '');
      } else {
        setSearchQuery('');
      }
    }
  }, [
    open,
    initialTab,
    initialInviteSeatIndex,
    focusUserUid,
    room.title,
    room.roomNotice,
    room.isPrivate,
    room.pinCode,
    allUsers,
    roomViewers,
  ]);

  const capacity: 8 | 16 = room.seatCapacity === 16 ? 16 : 8;
  const blockedUids = useMemo(
    () => (Array.isArray(room.blockedUids) ? room.blockedUids : []),
    [room.blockedUids]
  );
  const kickedUids = useMemo(
    () => (Array.isArray(room.kickedUids) ? room.kickedUids : []),
    [room.kickedUids]
  );
  const seatInvites = useMemo(
    () => (Array.isArray(room.seatInvites) ? room.seatInvites : []),
    [room.seatInvites]
  );
  const seatRequests = useMemo(
    () => (Array.isArray(room.seatRequests) ? room.seatRequests : []),
    [room.seatRequests]
  );
  const lockedSeatIndices = useMemo(
    () => (Array.isArray(room.lockedSeatIndices) ? room.lockedSeatIndices : []),
    [room.lockedSeatIndices]
  );

  const profileByUid = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    allUsers.forEach((u) => map.set(u.uid, u));
    return map;
  }, [allUsers]);

  // Strictly scoped to users CURRENTLY INSIDE THIS BROADCAST (live viewers + seated guests; NEVER global app directory!)
  const activeRoomParticipants = useMemo<RoomParticipant[]>(() => {
    const seatByUid = new Map<string, RoomSeat>();
    room.seats.forEach((s) => {
      if (s.uid && s.uid !== room.hostId) {
        seatByUid.set(s.uid, s);
      }
    });

    const map = new Map<string, RoomParticipant>();

    // 1. Live viewers currently present inside this broadcast
    roomViewers.forEach((v) => {
      if (!v.uid || v.uid === room.hostId) return;
      const prof = profileByUid.get(v.uid);
      const seat = seatByUid.get(v.uid);
      map.set(v.uid, {
        uid: v.uid,
        displayName: prof?.displayName || v.displayName || 'Angel User',
        username: prof?.username || v.username || '',
        avatarUrl: prof?.avatarUrl || v.avatarUrl || '',
        level: prof?.level || v.level || 1,
        vipLevel: prof ? getEffectiveVipLevel(prof) : v.vipLevel || 0,
        superVipLevel: prof ? getEffectiveSuperVipLevel(prof) : v.superVipLevel || 0,
        seatIndex: seat ? seat.seatIndex : null,
      });
    });

    // 2. Any currently seated guest (in case their viewer doc is syncing)
    seatByUid.forEach((seat, uid) => {
      if (!map.has(uid)) {
        const prof = profileByUid.get(uid);
        map.set(uid, {
          uid,
          displayName: prof?.displayName || seat.displayName || 'Guest',
          username: prof?.username || '',
          avatarUrl: prof?.avatarUrl || seat.avatarUrl || '',
          level: prof?.level || 1,
          vipLevel: prof ? getEffectiveVipLevel(prof) : seat.vipLevel || 0,
          superVipLevel: prof ? getEffectiveSuperVipLevel(prof) : 0,
          seatIndex: seat.seatIndex,
        });
      }
    });

    // 3. Any viewer with a pending seat request
    seatRequests.forEach((req) => {
      if (req.uid && req.uid !== room.hostId && !map.has(req.uid)) {
        const prof = profileByUid.get(req.uid);
        map.set(req.uid, {
          uid: req.uid,
          displayName: prof?.displayName || req.displayName || 'Guest',
          username: prof?.username || '',
          avatarUrl: prof?.avatarUrl || req.avatarUrl || '',
          level: prof?.level || 1,
          vipLevel: prof ? getEffectiveVipLevel(prof) : 0,
          superVipLevel: prof ? getEffectiveSuperVipLevel(prof) : 0,
          seatIndex: null,
        });
      }
    });

    const q = searchQuery.trim().toLowerCase();
    const list = Array.from(map.values()).filter((u) => {
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      if (focusUserUid && a.uid === focusUserUid) return -1;
      if (focusUserUid && b.uid === focusUserUid) return 1;
      if (a.seatIndex === VIP_SEAT_INDEX) return -1;
      if (b.seatIndex === VIP_SEAT_INDEX) return 1;
      if ((a.seatIndex !== null) !== (b.seatIndex !== null)) {
        return a.seatIndex !== null ? -1 : 1;
      }
      return b.level - a.level;
    });

    return list;
  }, [room.seats, room.hostId, roomViewers, seatRequests, profileByUid, searchQuery, focusUserUid]);

  // Tab 1 (Top VIP Seat): Host can assign ANY active participant in this broadcast (seated guest OR live viewer!)
  const eligibleUsersForVip = useMemo(
    () => activeRoomParticipants.filter((p) => !blockedUids.includes(p.uid)),
    [activeRoomParticipants, blockedUids]
  );

  // Tab 2 (Invite): ONLY active viewers in this broadcast who are NOT yet seated & not blocked
  const inRoomViewersForInvite = useMemo(
    () =>
      activeRoomParticipants.filter(
        (p) => p.seatIndex === null && !blockedUids.includes(p.uid)
      ),
    [activeRoomParticipants, blockedUids]
  );

  if (!open) return null;

  const updateRoomFields = async (
    key: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusyKey(key);
    try {
      await updateDoc(doc(db, 'rooms', room.id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      if (successMsg) showToast(successMsg, 'gold');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    } finally {
      setBusyKey(null);
    }
  };

  // Assign ANY active room participant (viewer or seated guest) onto the Top VIP Seat (#17)
  const handleAssignVipSeat = async (user: RoomParticipant) => {
    const cleanName = clampString(user.displayName, 60);
    const currentGuestSeat = room.seats.find((s) => s.uid === user.uid);
    const oldSeatIndex = currentGuestSeat ? currentGuestSeat.seatIndex : null;
    const prevVipOccupant = room.seats.find(
      (s) => s.seatIndex === VIP_SEAT_INDEX && s.uid !== user.uid
    );

    const newVipSeat: RoomSeat = currentGuestSeat
      ? { ...currentGuestSeat, seatIndex: VIP_SEAT_INDEX }
      : {
          seatIndex: VIP_SEAT_INDEX,
          uid: user.uid,
          displayName: cleanName,
          avatarUrl: user.avatarUrl.length <= 350 ? user.avatarUrl : '',
          vipLevel: Math.max(0, Math.min(12, Math.floor(user.vipLevel || 0))),
          isMuted: false,
          giftsReceived: 0,
        };

    const nextSeats: RoomSeat[] = room.seats
      .filter((s) => s.uid !== user.uid && s.seatIndex !== VIP_SEAT_INDEX)
      .concat([newVipSeat]);

    if (prevVipOccupant && oldSeatIndex !== null && oldSeatIndex >= 1 && oldSeatIndex <= capacity) {
      nextSeats.push({ ...prevVipOccupant, seatIndex: oldSeatIndex });
    }

    const nextInvites = seatInvites.filter(
      (i) => i.uid !== user.uid && i.seatIndex !== VIP_SEAT_INDEX
    );
    const nextRequests = seatRequests.filter((r) => r.uid !== user.uid);

    await updateRoomFields(
      `vip_${user.uid}`,
      {
        vipSeatAssigneeUid: user.uid,
        vipSeatAssigneeName: cleanName,
        seats: clampArray(nextSeats, 18),
        seatInvites: nextInvites,
        seatRequests: nextRequests,
      },
      `${cleanName} assigned to the Top VIP Seat!`
    );
  };

  const handleClearVipSeat = async () => {
    const nextSeats = room.seats.filter((s) => s.seatIndex !== VIP_SEAT_INDEX);
    const nextInvites = seatInvites.filter((i) => i.seatIndex !== VIP_SEAT_INDEX);
    await updateRoomFields(
      'vip_clear',
      {
        vipSeatAssigneeUid: '',
        vipSeatAssigneeName: '',
        seats: nextSeats,
        seatInvites: nextInvites,
      },
      'Top VIP Seat cleared'
    );
  };

  const handleAcceptSeatRequest = async (req: RoomSeatRequest) => {
    const occupied = new Set(room.seats.map((s) => s.seatIndex));
    const preferred =
      req.preferredSeatIndex && req.preferredSeatIndex >= 1 && req.preferredSeatIndex <= capacity
        ? req.preferredSeatIndex
        : 0;
    let targetSeat = 0;

    if (preferred > 0 && !occupied.has(preferred) && !lockedSeatIndices.includes(preferred)) {
      targetSeat = preferred;
    } else {
      for (let i = 1; i <= capacity; i++) {
        if (!occupied.has(i) && !lockedSeatIndices.includes(i)) {
          targetSeat = i;
          break;
        }
      }
    }

    if (!targetSeat) {
      showToast('All unlocked guest seats are currently full', 'error');
      return;
    }

    const prof = profileByUid.get(req.uid);
    const cleanName = clampString(prof?.displayName || req.displayName, 60) || 'Guest';
    const cleanAvatar = (prof?.avatarUrl || req.avatarUrl || '').slice(0, 350);
    const withoutUser = room.seats.filter((s) => s.uid !== req.uid);
    const nextSeats = clampArray(
      [
        ...withoutUser,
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
    const nextRequests = seatRequests.filter((r) => r.uid !== req.uid);
    const nextInvites = seatInvites.filter((i) => i.uid !== req.uid);

    await updateRoomFields(
      `accept_req_${req.uid}`,
      {
        seats: nextSeats,
        seatRequests: nextRequests,
        seatInvites: nextInvites,
      },
      `${cleanName} accepted onto Seat #${targetSeat}!`
    );
  };

  const handleRejectSeatRequest = async (uid: string) => {
    const nextRequests = seatRequests.filter((r) => r.uid !== uid);
    await updateRoomFields(
      `reject_req_${uid}`,
      { seatRequests: nextRequests },
      'Seat request declined'
    );
  };

  const handleInviteUserToSeat = async (user: RoomParticipant) => {
    const cleanName = clampString(user.displayName, 60);
    const seatIdx = selectedSeatForInvite;
    const nextInvites: RoomSeatInvite[] = clampArray(
      [
        ...seatInvites.filter((i) => i.uid !== user.uid),
        {
          uid: user.uid,
          displayName: cleanName,
          avatarUrl: user.avatarUrl.length <= 350 ? user.avatarUrl : '',
          seatIndex: seatIdx,
          invitedAt: new Date().toISOString(),
        },
      ],
      16
    );

    const seatText = seatIdx === 0 ? 'an open seat' : `Seat #${seatIdx}`;
    await updateRoomFields(
      `inv_${user.uid}`,
      { seatInvites: nextInvites },
      `Seat invite sent to ${cleanName} (${seatText})`
    );
  };

  const handleCancelInvite = async (uid: string) => {
    const nextInvites = seatInvites.filter((i) => i.uid !== uid);
    await updateRoomFields(`cancel_${uid}`, { seatInvites: nextInvites }, 'Seat invite cancelled');
  };

  const handleRemoveFromSeat = async (user: RoomParticipant) => {
    const nextSeats = room.seats.filter((s) => s.uid !== user.uid);
    const payload: Record<string, unknown> = { seats: nextSeats };
    if (room.vipSeatAssigneeUid === user.uid) {
      payload.vipSeatAssigneeUid = '';
      payload.vipSeatAssigneeName = '';
    }
    await updateRoomFields(
      `unseat_${user.uid}`,
      payload,
      `${user.displayName} removed from seat`
    );
  };

  const handleKickUser = async (user: RoomParticipant) => {
    const targetProf = allUsers.find((u) => u.uid === user.uid);
    if (isProtectedStaffProfile(targetProf)) {
      showToast('Angel Live Admins, Officials, and Moderators cannot be kicked or blocked.', 'error');
      return;
    }
    const nextSeats = room.seats.filter((s) => s.uid !== user.uid);
    const nextKicked = clampArray(Array.from(new Set([...kickedUids, user.uid])), 100);
    const nextInvites = seatInvites.filter((i) => i.uid !== user.uid);
    const nextRequests = seatRequests.filter((r) => r.uid !== user.uid);
    const payload: Record<string, unknown> = {
      seats: nextSeats,
      kickedUids: nextKicked,
      seatInvites: nextInvites,
      seatRequests: nextRequests,
    };
    if (room.vipSeatAssigneeUid === user.uid) {
      payload.vipSeatAssigneeUid = '';
      payload.vipSeatAssigneeName = '';
    }
    await updateRoomFields(
      `kick_${user.uid}`,
      payload,
      `${user.displayName} kicked from room`
    );
    void deleteDoc(doc(db, 'rooms', room.id, 'viewers', user.uid)).catch(() => undefined);
  };

  const handleBlockUser = async (user: RoomParticipant) => {
    const targetProf = allUsers.find((u) => u.uid === user.uid);
    if (isProtectedStaffProfile(targetProf)) {
      showToast('Angel Live Admins, Officials, and Moderators cannot be kicked or blocked.', 'error');
      return;
    }
    const nextSeats = room.seats.filter((s) => s.uid !== user.uid);
    const nextBlocked = clampArray(Array.from(new Set([...blockedUids, user.uid])), 200);
    const nextInvites = seatInvites.filter((i) => i.uid !== user.uid);
    const nextRequests = seatRequests.filter((r) => r.uid !== user.uid);
    const payload: Record<string, unknown> = {
      seats: nextSeats,
      blockedUids: nextBlocked,
      seatInvites: nextInvites,
      seatRequests: nextRequests,
    };
    if (room.vipSeatAssigneeUid === user.uid) {
      payload.vipSeatAssigneeUid = '';
      payload.vipSeatAssigneeName = '';
    }
    await updateRoomFields(
      `block_${user.uid}`,
      payload,
      `${user.displayName} blocked from this room`
    );
    void deleteDoc(doc(db, 'rooms', room.id, 'viewers', user.uid)).catch(() => undefined);
  };

  const handleUnblockUser = async (uid: string) => {
    const nextBlocked = blockedUids.filter((id) => id !== uid);
    const nextKicked = kickedUids.filter((id) => id !== uid);
    await updateRoomFields(
      `unblock_${uid}`,
      { blockedUids: nextBlocked, kickedUids: nextKicked },
      'User unblocked & allowed back'
    );
  };

  const handleToggleSingleSeatLock = async (seatNumber: number) => {
    const isCurrentlyLocked = Boolean(room.seatsLocked || lockedSeatIndices.includes(seatNumber));
    if (isCurrentlyLocked) {
      // Unlock this specific seat (if all seats were locked, keep the remaining seats locked)
      const baseLocked = room.seatsLocked
        ? Array.from({ length: capacity }, (_, i) => i + 1)
        : lockedSeatIndices;
      const nextLocked = baseLocked.filter((n) => n !== seatNumber);
      await updateRoomFields(
        `lock_seat_${seatNumber}`,
        {
          seatsLocked: false,
          lockedSeatIndices: nextLocked,
        },
        `Seat #${seatNumber} unlocked`
      );
    } else {
      const nextLocked = Array.from(new Set([...lockedSeatIndices, seatNumber])).sort(
        (a, b) => a - b
      );
      const nextSeats = room.seats.filter((s) => s.seatIndex !== seatNumber);
      const nextRequests = seatRequests.filter((r) => r.preferredSeatIndex !== seatNumber);
      await updateRoomFields(
        `lock_seat_${seatNumber}`,
        {
          lockedSeatIndices: nextLocked,
          seats: nextSeats,
          seatRequests: nextRequests,
        },
        `Seat #${seatNumber} locked`
      );
    }
  };

  const resolvedHostLevel = Math.max(
    0,
    Math.floor(
      typeof hostLevel === 'number'
        ? hostLevel
        : profileByUid.get(room.hostId)?.level ?? 0
    )
  );
  const isSixteenUnlocked = resolvedHostLevel >= 15;

  const handleSwitchSeatCapacity = async (targetCapacity: 8 | 16) => {
    if (capacity === targetCapacity) return;
    if (targetCapacity === 16 && !isSixteenUnlocked) {
      showToast(
        `Reach Level 15 to unlock 16 Seats (Your Level: Lv.${resolvedHostLevel})`,
        'info'
      );
      return;
    }
    const nextSeats =
      targetCapacity === 8
        ? room.seats.filter((s) => s.seatIndex <= 8 || s.seatIndex === VIP_SEAT_INDEX)
        : room.seats;
    const nextInvites =
      targetCapacity === 8
        ? seatInvites.filter((i) => i.seatIndex <= 8 || i.seatIndex === VIP_SEAT_INDEX)
        : seatInvites;
    const nextLocked =
      targetCapacity === 8
        ? lockedSeatIndices.filter((n) => n <= 8)
        : lockedSeatIndices;

    await updateRoomFields(
      `cap_${targetCapacity}`,
      {
        seatCapacity: targetCapacity,
        seats: nextSeats,
        seatInvites: nextInvites,
        lockedSeatIndices: nextLocked,
      },
      `Switched party stage to ${targetCapacity} Guest Seats!`
    );
  };

  const handleClearCommentHistory = async () => {
    setBusyKey('clear_chat');
    try {
      const snap = await getDocs(
        query(collection(db, 'rooms', room.id, 'messages'), limit(300))
      );
      if (!snap.empty) {
        const docs = snap.docs;
        for (let i = 0; i < docs.length; i += 400) {
          const batch = writeBatch(db);
          docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      }
      setConfirmClearChat(false);
      onClearedHistory();
      showToast('Room chat history cleared', 'gold');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `rooms/${room.id}/messages`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveBroadcastSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = clampString(roomTitleDraft, 100);
    const cleanNotice = clampString(roomNoticeDraft, 200);
    if (cleanTitle.length < 2) {
      showToast('Room title must be at least 2 characters', 'error');
      return;
    }
    const cleanPin = isPrivateDraft ? pinCodeDraft.replace(/\D/g, '').slice(0, 6) : '';
    if (room.type === 'party' && isPrivateDraft && cleanPin.length < 4) {
      showToast('Enter a 4 to 6 digit PIN code for Private Party mode', 'error');
      return;
    }
    const payload: Record<string, unknown> = {
      title: cleanTitle,
      roomNotice: cleanNotice,
    };
    if (room.type === 'party') {
      payload.isPrivate = isPrivateDraft;
      payload.pinCode = cleanPin;
    }
    await updateRoomFields(
      'save_broadcast',
      payload,
      isPrivateDraft ? 'Private Party settings & PIN saved' : 'Broadcast settings updated'
    );
  };

  const restrictedList = Array.from(new Set([...blockedUids, ...kickedUids]));
  const chatMessagesCount = messages.filter((m) => !m.giftId && !m.entryType).length;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[85vh] rounded-t-3xl sm:rounded-3xl bg-[#130D22]/96 border-t sm:border border-white/15 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#D99B26] to-[#F5C451] text-[#140D04] flex items-center justify-center shrink-0">
              <Sliders className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm font-bold text-white truncate">
                Host Room Controls
              </h3>
              <p className="text-[11px] text-[#B8AED1] truncate">
                {activeRoomParticipants.length} active in room · {capacity} Seat Mode
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Host Controls"
            className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4 Compact Tabs */}
        <div className="grid grid-cols-4 gap-1 p-2 bg-[#0D0819] border-b border-white/8 shrink-0">
          {(
            [
              { id: 'vip', label: 'VIP Seat', icon: Crown },
              { id: 'invite', label: 'Invite', icon: UserPlus },
              { id: 'moderation', label: 'Moderation', icon: ShieldAlert },
              { id: 'broadcast', label: 'Broadcast', icon: Megaphone },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative py-2 px-1 rounded-xl text-[11px] font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                    : 'bg-white/[0.04] text-[#C8BEE3] hover:bg-white/[0.09]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
                {tab.id === 'invite' && seatRequests.length > 0 && (
                  <span className="absolute -top-1 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-extrabold font-mono-num flex items-center justify-center shadow">
                    {seatRequests.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {/* Search Input for VIP, Invite, and Moderation tabs */}
          {activeTab !== 'broadcast' && (
            <div className="relative">
              <Search className="w-4 h-4 text-[#9B8FC0] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeTab === 'vip'
                    ? 'Filter live viewers & seated guests...'
                    : activeTab === 'invite'
                    ? 'Filter live viewers in this room...'
                    : 'Search room audience or blocked users...'
                }
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#0B0715] border border-white/12 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
              />
            </div>
          )}

          {/* TAB 1: TOP VIP SEAT ASSIGNMENT (HOST CAN ASSIGN ANY PARTICIPANT IN ROOM) */}
          {activeTab === 'vip' && (
            <div className="space-y-3">
              <div className="rounded-2xl bg-gradient-to-r from-[#F5C451]/15 to-[#9B5CFF]/15 border border-[#F5C451]/35 p-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-[#F5C451] flex items-center gap-1">
                    <Crown className="w-3.5 h-3.5" />
                    Top VIP Seat (Host-Assigned Only)
                  </p>
                  <p className="text-xs text-white font-semibold mt-0.5 truncate">
                    {room.vipSeatAssigneeName
                      ? `Assigned to: ${room.vipSeatAssigneeName}`
                      : 'Assign any live viewer or seated guest to the Top VIP Seat'}
                  </p>
                </div>
                {room.vipSeatAssigneeUid && (
                  <button
                    type="button"
                    disabled={busyKey === 'vip_clear'}
                    onClick={() => void handleClearVipSeat()}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    Clear VIP
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {eligibleUsersForVip.length === 0 ? (
                  <div className="rounded-2xl bg-white/[0.03] border border-white/8 p-5 text-center space-y-1.5">
                    <Crown className="w-6 h-6 text-[#F5C451]/60 mx-auto" />
                    <p className="text-xs font-semibold text-white">No participants in room yet</p>
                    <p className="text-[11px] text-[#9B8FC0]">
                      Once viewers join your Party Room, you can assign anyone directly to the Top
                      VIP Seat beside you. Nobody can sit on it themselves.
                    </p>
                  </div>
                ) : (
                  eligibleUsersForVip.map((u) => {
                    const isAlreadyVip = u.seatIndex === VIP_SEAT_INDEX;
                    return (
                      <div
                        key={u.uid}
                        className="rounded-2xl bg-white/[0.04] border border-white/8 px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AngelAvatar src={u.avatarUrl} name={u.displayName} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-bold text-white truncate max-w-[130px]">
                                {u.displayName}
                              </span>
                              <span className="text-[10px] font-mono-num text-[#E5D4FF]">
                                Lv.{u.level}
                              </span>
                              {(u.superVipLevel > 0 || u.vipLevel > 0) && (
                                <VipRibbonBadge
                                  superVipLevel={u.superVipLevel || undefined}
                                  vipLevel={u.superVipLevel ? undefined : u.vipLevel}
                                  size="xs"
                                />
                              )}
                            </div>
                            <p className="text-[10px] text-[#F5C451] truncate">
                              {isAlreadyVip
                                ? 'Currently on Top VIP Seat'
                                : u.seatIndex !== null
                                ? `Seated on Seat #${u.seatIndex}`
                                : 'Live Viewer in Room'}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={busyKey === `vip_${u.uid}` || isAlreadyVip}
                          onClick={() => void handleAssignVipSeat(u)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 shrink-0 transition-colors ${
                            isAlreadyVip
                              ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 cursor-default'
                              : 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] cursor-pointer'
                          }`}
                        >
                          <Crown className="w-3 h-3" />
                          {isAlreadyVip ? 'On VIP' : 'Assign VIP'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* TAB 2: SEAT REQUESTS APPROVAL & INVITE LIVE VIEWERS */}
          {activeTab === 'invite' && (
            <div className="space-y-3">
              {/* Incoming Seat Requests Queue */}
              {seatRequests.length > 0 && (
                <div className="rounded-2xl bg-[#F5C451]/12 border border-[#F5C451]/45 p-3 space-y-2">
                  <p className="text-[11px] font-extrabold text-[#F5C451] flex items-center gap-1.5">
                    <Hand className="w-3.5 h-3.5" />
                    Seat Join Requests ({seatRequests.length})
                  </p>
                  <div className="space-y-1.5">
                    {seatRequests.map((req) => (
                      <div
                        key={req.uid}
                        className="flex items-center justify-between gap-2 bg-black/35 rounded-xl px-2.5 py-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <AngelAvatar
                            src={profileByUid.get(req.uid)?.avatarUrl || req.avatarUrl || ''}
                            name={req.displayName}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">
                              {profileByUid.get(req.uid)?.displayName || req.displayName}
                            </p>
                            <p className="text-[10px] text-[#F5C451]">
                              {req.preferredSeatIndex && req.preferredSeatIndex > 0
                                ? `Requested Seat #${req.preferredSeatIndex}`
                                : 'Requested any open seat'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyKey === `accept_req_${req.uid}`}
                            onClick={() => void handleAcceptSeatRequest(req)}
                            className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[10px] font-extrabold flex items-center gap-0.5 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `reject_req_${req.uid}`}
                            onClick={() => void handleRejectSeatRequest(req.uid)}
                            className="px-2 py-1.5 rounded-lg bg-white/12 hover:bg-rose-500/30 text-white text-[10px] font-bold cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Target Seat Selector (All Normal Seats #1..capacity) */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-[#D7CEF0]">Select Seat for Invite</p>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setSelectedSeatForInvite(0)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap cursor-pointer border ${
                      selectedSeatForInvite === 0
                        ? 'bg-[#F5C451] text-[#140D04] border-[#F5C451]'
                        : 'bg-white/[0.04] text-[#D7CEF0] border-white/10'
                    }`}
                  >
                    Auto Open Seat
                  </button>
                  {Array.from({ length: capacity }).map((_, idx) => {
                    const seatNum = idx + 1;
                    const isLocked = Boolean(room.seatsLocked || lockedSeatIndices.includes(seatNum));
                    return (
                      <button
                        key={seatNum}
                        type="button"
                        onClick={() => setSelectedSeatForInvite(seatNum)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap cursor-pointer border flex items-center gap-1 ${
                          selectedSeatForInvite === seatNum
                            ? 'bg-[#9B5CFF] text-white border-[#C084FC]'
                            : 'bg-white/[0.04] text-[#D7CEF0] border-white/10'
                        }`}
                      >
                        {isLocked && <Lock className="w-2.5 h-2.5 text-amber-300" />}
                        Seat #{seatNum}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Pending Invites */}
              {seatInvites.length > 0 && (
                <div className="rounded-2xl bg-[#9B5CFF]/12 border border-[#9B5CFF]/35 p-3 space-y-2">
                  <p className="text-[11px] font-bold text-[#E5D4FF]">
                    Pending Seat Invites ({seatInvites.length})
                  </p>
                  {seatInvites.map((inv) => (
                    <div
                      key={inv.uid}
                      className="flex items-center justify-between gap-2 text-xs bg-black/25 rounded-xl px-2.5 py-1.5"
                    >
                      <span className="text-white font-semibold truncate">
                        {inv.displayName}{' '}
                        <span className="text-[#F5C451]">
                          (
                          {inv.seatIndex === 0
                            ? 'Any Open'
                            : inv.seatIndex === VIP_SEAT_INDEX
                            ? 'Top VIP'
                            : `Seat #${inv.seatIndex}`}
                          )
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCancelInvite(inv.uid)}
                        className="text-[10px] font-bold text-rose-300 hover:text-rose-200 cursor-pointer shrink-0"
                      >
                        Cancel
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Live In-Room Viewers List */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold text-[#D7CEF0]">
                  Live Viewers In Room ({inRoomViewersForInvite.length})
                </p>
                {inRoomViewersForInvite.length === 0 ? (
                  <div className="rounded-2xl bg-white/[0.03] border border-white/8 p-5 text-center space-y-1.5">
                    <Users className="w-6 h-6 text-[#C084FC]/65 mx-auto" />
                    <p className="text-xs font-semibold text-white">
                      No waiting viewers in this broadcast
                    </p>
                    <p className="text-[11px] text-[#9B8FC0]">
                      Only viewers currently watching this live room appear here for seat invites.
                    </p>
                  </div>
                ) : (
                  inRoomViewersForInvite.map((u) => {
                    const alreadyInvited = seatInvites.some((i) => i.uid === u.uid);
                    return (
                      <div
                        key={u.uid}
                        className="rounded-2xl bg-white/[0.04] border border-white/8 px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AngelAvatar src={u.avatarUrl} name={u.displayName} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-white truncate max-w-[130px]">
                                {u.displayName}
                              </span>
                              <span className="text-[10px] font-mono-num text-[#E5D4FF]">
                                Lv.{u.level}
                              </span>
                            </div>
                            <p className="text-[10px] text-[#9B8FC0] truncate">
                              Watching live in this room
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={busyKey === `inv_${u.uid}`}
                          onClick={() => void handleInviteUserToSeat(u)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${
                            alreadyInvited
                              ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                              : 'bg-[#9B5CFF] hover:bg-[#8A44FF] text-white'
                          }`}
                        >
                          <Send className="w-3 h-3" />
                          {alreadyInvited ? 'Invited' : 'Invite'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* TAB 3: MODERATION (KICKED & BLOCKED LIST + UNBLOCK + LIVE ROOM AUDIENCE ACTIONS) */}
          {activeTab === 'moderation' && (
            <div className="space-y-3.5">
              {/* Blocked / Kicked Users List (Primary Moderation Control) */}
              <div className="rounded-2xl bg-rose-500/10 border border-rose-400/35 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-rose-200 flex items-center gap-1.5">
                    <Ban className="w-3.5 h-3.5" />
                    Kicked &amp; Blocked Users ({restrictedList.length})
                  </p>
                </div>
                {restrictedList.length === 0 ? (
                  <p className="text-[11px] text-[#C8BEE3]">
                    No users are currently kicked or blocked from this room. Tap any viewer in the
                    room to kick or block them.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {restrictedList.map((uid) => {
                      const prof = profileByUid.get(uid);
                      const isBlocked = blockedUids.includes(uid);
                      return (
                        <div
                          key={uid}
                          className="flex items-center justify-between gap-2 bg-black/35 rounded-xl px-2.5 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <AngelAvatar
                              src={prof?.avatarUrl || ''}
                              name={prof?.displayName || uid}
                              size="xs"
                            />
                            <div className="min-w-0">
                              <span className="font-semibold text-white truncate block">
                                {prof?.displayName || uid}
                              </span>
                              <span className="text-[10px] text-rose-300">
                                {isBlocked ? 'Blocked from room' : 'Kicked from room'}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busyKey === `unblock_${uid}`}
                            onClick={() => void handleUnblockUser(uid)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <UserCheck className="w-3 h-3" />
                            Unblock
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Active Audience in This Broadcast */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold text-[#D7CEF0]">
                  Active In This Broadcast ({activeRoomParticipants.length})
                </p>
                {activeRoomParticipants.length === 0 ? (
                  <p className="text-xs text-center text-[#9B8FC0] py-4">
                    No other viewers currently inside this room.
                  </p>
                ) : (
                  activeRoomParticipants.map((u) => {
                    const isBlocked = blockedUids.includes(u.uid);
                    return (
                      <div
                        key={u.uid}
                        className="rounded-2xl bg-white/[0.04] border border-white/8 px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <AngelAvatar src={u.avatarUrl} name={u.displayName} size="sm" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate max-w-[115px]">
                              {u.displayName}
                            </p>
                            <p className="text-[10px] text-[#9B8FC0] truncate">
                              Lv.{u.level}
                              {u.seatIndex === VIP_SEAT_INDEX
                                ? ' · Top VIP Seat'
                                : u.seatIndex !== null
                                ? ` · Seat #${u.seatIndex}`
                                : ' · Viewer'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {u.seatIndex !== null && (
                            <button
                              type="button"
                              disabled={busyKey === `unseat_${u.uid}`}
                              onClick={() => void handleRemoveFromSeat(u)}
                              title="Remove from seat"
                              className="px-2 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <UserMinus className="w-3 h-3" />
                              Unseat
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyKey === `kick_${u.uid}`}
                            onClick={() => void handleKickUser(u)}
                            title="Kick out of room"
                            className="px-2 py-1.5 rounded-lg bg-orange-500/20 hover:bg-orange-500/30 border border-orange-400/40 text-orange-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <UserX className="w-3 h-3" />
                            Kick
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `block_${u.uid}` || isBlocked}
                            onClick={() => void handleBlockUser(u)}
                            title="Block from re-entering room"
                            className="px-2 py-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Ban className="w-3 h-3" />
                            Block
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* TAB 4: BROADCAST SETTINGS (8 <-> 16 SEAT SHIFT, COVER, MUSIC, MUTE ALL, CLEAR CHAT, LOCKS) */}
          {activeTab === 'broadcast' && (
            <div className="space-y-3.5">
              {/* Live Seat Capacity Switcher (8 Seats <-> 16 Seats) */}
              {room.type === 'party' && (
                <div className="rounded-2xl bg-gradient-to-r from-[#9B5CFF]/14 to-[#F5C451]/14 border border-[#F5C451]/35 p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-white flex items-center gap-1.5">
                        <LayoutGrid className="w-3.5 h-3.5 text-[#F5C451]" />
                        Party Seat Layout (Shift Live)
                      </p>
                      <p className="text-[10px] text-[#C8BEE3] mt-0.5">
                        {isSixteenUnlocked
                          ? 'Switch between 8 and 16 guest seats anytime without ending your broadcast.'
                          : '8 guest seats are available now. Reach Level 15 to unlock 16 guest seats.'}
                      </p>
                    </div>
                    <span className="shrink-0 px-2 py-0.5 rounded-full bg-black/40 border border-[#F5C451]/35 text-[10px] font-bold text-[#F5C451]">
                      Lv.{resolvedHostLevel}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {([8, 16] as const).map((cap) => {
                      const active = capacity === cap;
                      const locked = cap === 16 && !isSixteenUnlocked;
                      return (
                        <button
                          key={cap}
                          type="button"
                          disabled={busyKey === `cap_${cap}`}
                          onClick={() => void handleSwitchSeatCapacity(cap)}
                          className={`min-h-[46px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer flex flex-col items-center justify-center ${
                            locked
                              ? 'bg-black/30 text-white/55 border-white/10 opacity-85 hover:border-[#F5C451]/35'
                              : active
                              ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] border-[#F5C451] shadow'
                              : 'bg-black/35 text-white/85 border-white/12 hover:border-[#F5C451]/50'
                          }`}
                        >
                          <span className="flex items-center gap-1">
                            {locked && <Lock className="w-3.5 h-3.5 text-[#F5C451]" />}
                            <span>
                              {cap} Seats {active ? '· Active' : ''}
                            </span>
                          </span>
                          {locked && (
                            <span className="text-[9px] font-semibold text-[#F5C451]/90 mt-0.5">
                              Level 15+ Required
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {!isSixteenUnlocked && (
                    <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/35 border border-[#F5C451]/25 text-[10px] font-semibold text-[#F5C451]">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>
                        Reach Level 15 to unlock 16 Seats (Your current level: Lv.{resolvedHostLevel}).
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Seats Lock All & Chat Lock Toggles */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busyKey === 'toggle_seats_lock'}
                  onClick={() =>
                    void updateRoomFields(
                      'toggle_seats_lock',
                      room.seatsLocked
                        ? { seatsLocked: false, lockedSeatIndices: [] }
                        : { seatsLocked: true },
                      room.seatsLocked
                        ? 'All guest seats unlocked'
                        : 'All guest seats locked (Invite only)'
                    )
                  }
                  className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                    room.seatsLocked
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-100'
                      : 'bg-white/[0.04] border-white/10 text-white'
                  }`}
                >
                  {room.seatsLocked ? (
                    <Lock className="w-4 h-4 text-amber-300 mb-1.5" />
                  ) : (
                    <Unlock className="w-4 h-4 text-emerald-300 mb-1.5" />
                  )}
                  <p className="text-xs font-bold">
                    {room.seatsLocked ? 'All Seats Locked' : 'Lock All Seats'}
                  </p>
                  <p className="text-[10px] text-[#B8AED1] mt-0.5">
                    {room.seatsLocked ? 'Tap to unlock all' : 'Request-to-join active'}
                  </p>
                </button>

                <button
                  type="button"
                  disabled={busyKey === 'toggle_chat_lock'}
                  onClick={() =>
                    void updateRoomFields(
                      'toggle_chat_lock',
                      { chatLocked: !room.chatLocked },
                      room.chatLocked ? 'Room comments enabled' : 'Room comments locked'
                    )
                  }
                  className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                    room.chatLocked
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-100'
                      : 'bg-white/[0.04] border-white/10 text-white'
                  }`}
                >
                  <MessageSquareOff
                    className={`w-4 h-4 mb-1.5 ${
                      room.chatLocked ? 'text-rose-300' : 'text-[#C084FC]'
                    }`}
                  />
                  <p className="text-xs font-bold">
                    {room.chatLocked ? 'Chat Muted' : 'Chat Open'}
                  </p>
                  <p className="text-[10px] text-[#B8AED1] mt-0.5">
                    {room.chatLocked ? 'Only Host can comment' : 'Everyone can chat'}
                  </p>
                </button>
              </div>

              {/* Per-Seat Lock / Unlock Grid */}
              {room.type === 'party' && (
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[#F5C451]" />
                        Individual Seat Locks
                      </p>
                      <p className="text-[10px] text-[#9B8FC0]">
                        Tap any seat below to lock or unlock it individually
                      </p>
                    </div>
                    {(room.seatsLocked || lockedSeatIndices.length > 0) && (
                      <button
                        type="button"
                        disabled={busyKey === 'unlock_all_grid'}
                        onClick={() =>
                          void updateRoomFields(
                            'unlock_all_grid',
                            { seatsLocked: false, lockedSeatIndices: [] },
                            'All seats unlocked'
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[10px] font-bold cursor-pointer shrink-0"
                      >
                        Unlock All
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {Array.from({ length: capacity }).map((_, i) => {
                      const seatNum = i + 1;
                      const isLocked = Boolean(
                        room.seatsLocked || lockedSeatIndices.includes(seatNum)
                      );
                      const occ = room.seats.find((s) => s.seatIndex === seatNum);
                      return (
                        <button
                          key={seatNum}
                          type="button"
                          disabled={busyKey === `lock_seat_${seatNum}`}
                          onClick={() => void handleToggleSingleSeatLock(seatNum)}
                          className={`py-2 px-1.5 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                            isLocked
                              ? 'bg-amber-500/22 border-amber-400/60 text-amber-200'
                              : occ
                              ? 'bg-[#9B5CFF]/18 border-[#C084FC]/45 text-white'
                              : 'bg-black/30 border-white/10 text-[#C8BEE3] hover:border-white/25'
                          }`}
                        >
                          {isLocked ? (
                            <Lock className="w-3 h-3 shrink-0" />
                          ) : (
                            <Unlock className="w-3 h-3 shrink-0 text-emerald-300" />
                          )}
                          <span>#{seatNum}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Clear Chat History Card */}
              <div className="rounded-2xl bg-rose-500/10 border border-rose-400/30 p-3 flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-rose-200 flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear Chat History ({chatMessagesCount})
                  </p>
                  <p className="text-[10px] text-[#C8BEE3] mt-0.5">
                    Wipe all live comments cleanly for everyone.
                  </p>
                </div>
                {confirmClearChat ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyKey === 'clear_chat'}
                      onClick={() => void handleClearCommentHistory()}
                      className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                    >
                      {busyKey === 'clear_chat' ? 'Clearing...' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearChat(false)}
                      className="px-2 py-1.5 rounded-xl bg-white/10 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearChat(true)}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/40 text-rose-100 text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    Clear Chat
                  </button>
                )}
              </div>

              {/* Quick Stage Shortcuts: Cover Photo, Music Deck, Mute All, End Room */}
              <div className="grid grid-cols-2 gap-2">
                {room.type === 'party' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenCover();
                      }}
                      className="min-h-[42px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[#F5C451]" />
                      Cover Photo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenMusic();
                      }}
                      className="min-h-[42px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Music className="w-3.5 h-3.5 text-[#C084FC]" />
                      Music Deck
                    </button>
                    <button
                      type="button"
                      onClick={onToggleMuteAll}
                      className="min-h-[42px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <MicOff className="w-3.5 h-3.5 text-rose-400" />
                      {allGuestsMuted ? 'Unmute All' : 'Mute All'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequestEndRoom();
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-bold text-rose-200 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" />
                  End Room
                </button>
              </div>

              {/* Room Title & Notice Form */}
              <form
                onSubmit={handleSaveBroadcastSettings}
                className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5"
              >
                <div>
                  <label className="text-[11px] font-bold text-[#D7CEF0] block mb-1">
                    Broadcast Title
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={roomTitleDraft}
                    onChange={(e) => setRoomTitleDraft(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#0B0715] border border-white/12 text-xs text-white focus:outline-none focus:border-[#F5C451]"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#D7CEF0] block mb-1">
                    Room Announcement / Notice
                  </label>
                  <textarea
                    rows={2}
                    maxLength={200}
                    value={roomNoticeDraft}
                    onChange={(e) => setRoomNoticeDraft(e.target.value)}
                    placeholder="e.g. Welcome to Angel Night Party! Respect all guests."
                    className="w-full px-3 py-2 rounded-xl bg-[#0B0715] border border-white/12 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451] resize-none"
                  />
                </div>
                {room.type === 'party' && (
                  <div className="space-y-2 pt-1 border-t border-white/8">
                    <label className="text-[11px] font-bold text-[#D7CEF0] block">
                      Room Privacy &amp; PIN Code
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setIsPrivateDraft(false)}
                        className={`min-h-[38px] rounded-xl text-[11px] font-bold border flex items-center justify-center gap-1.5 cursor-pointer ${
                          !isPrivateDraft
                            ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-200'
                            : 'bg-[#0B0715] border-white/10 text-[#9B8FC0]'
                        }`}
                      >
                        <Globe className="w-3.5 h-3.5" />
                        Public Party
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsPrivateDraft(true)}
                        className={`min-h-[38px] rounded-xl text-[11px] font-bold border flex items-center justify-center gap-1.5 cursor-pointer ${
                          isPrivateDraft
                            ? 'bg-[#F5C451]/20 border-[#F5C451] text-[#F5C451]'
                            : 'bg-[#0B0715] border-white/10 text-[#9B8FC0]'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Private Party
                      </button>
                    </div>
                    {isPrivateDraft && (
                      <div className="relative">
                        <KeyRound className="w-3.5 h-3.5 text-[#F5C451] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={pinCodeDraft}
                          onChange={(e) =>
                            setPinCodeDraft(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="Enter 4–6 digit Party PIN"
                          className="w-full min-h-[38px] pl-9 pr-3 rounded-xl bg-[#0B0715] border border-[#F5C451]/40 text-xs font-mono-num tracking-[0.2em] text-white placeholder:tracking-normal placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
                        />
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busyKey === 'save_broadcast'}
                  className="w-full min-h-[40px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-extrabold cursor-pointer"
                >
                  {busyKey === 'save_broadcast' ? 'Saving...' : 'Save Broadcast Settings'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
