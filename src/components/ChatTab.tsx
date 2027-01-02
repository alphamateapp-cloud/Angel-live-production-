import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  arrayUnion,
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
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Edit3,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Mic,
  MoreVertical,
  Play,
  Plus,
  Reply,
  Search,
  Send,
  Square,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { ASSETS } from '../data/angelCatalog';
import {
  clampArray,
  clampString,
  db,
  handleFirestoreError,
  isOfflineError,
  OperationType,
  sanitizeId,
  toCompactAvatarUrl,
} from '../firebase';
import { AngelAvatar } from './AngelAvatar';
import { isProtectedStaffProfile, StaffRoleBadges } from './VerificationBadges';
import { hasEffectiveBlueTick } from '../data/vipCharmSystem';
import { registerNativeBackHandler } from '../utils/capacitorNative';
import type { ChatMessage, ChatThread, PublicProfile } from '../types/angel';

interface ChatTabProps {
  onVisitProfile: (profile: PublicProfile) => void;
  initialChatId?: string | null;
}

export const ChatTab: React.FC<ChatTabProps> = ({ onVisitProfile, initialChatId }) => {
  const {
    chats,
    allUsers,
    currentUser,
    firebaseUser,
    toggleBlock,
    startDirectChat,
    createGroupChat,
    kickGroupMember,
    deleteChatThread,
    clearChatMessages,
    recordCpInboxMessage,
    createAppNotification,
    showToast,
  } = useAngelLive();

  const [selectedChatId, setSelectedChatId] = useState<string | null>(
    initialChatId || chats[0]?.id || null
  );
  const [mobileShowThread, setMobileShowThread] = useState(Boolean(initialChatId));
  const [chatSearch, setChatSearch] = useState('');

  // Real-time Firestore messages state
  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([]);

  // Composer state
  const [composerText, setComposerText] = useState('');
  const [replyTarget, setReplyTarget] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [linkInputOpen, setLinkInputOpen] = useState(false);
  const [linkUrlDraft, setLinkUrlDraft] = useState('');
  const [photoPickerOpen, setPhotoPickerOpen] = useState(false);

  // Voice recording state
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);

  // Menus & Modals
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmChatAction, setConfirmChatAction] = useState<null | 'clear' | 'delete'>(null);
  const [groupMembersOpen, setGroupMembersOpen] = useState(false);
  const [newDirectOpen, setNewDirectOpen] = useState(false);
  const [directSearch, setDirectSearch] = useState('');
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [groupTitleDraft, setGroupTitleDraft] = useState('');
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>([]);
  const seenSentIdsRef = useRef<Set<string>>(new Set());
  const deletingChatIdRef = useRef<string | null>(null);

  const msgEndRef = useRef<HTMLDivElement | null>(null);
  const photoFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialChatId) {
      setSelectedChatId(initialChatId);
      setMobileShowThread(true);
    }
  }, [initialChatId]);

  // Android back gesture: close open chat popups or return from active thread to chat list
  useEffect(() => {
    return registerNativeBackHandler(() => {
      if (newGroupOpen) {
        setNewGroupOpen(false);
        return true;
      }
      if (newDirectOpen) {
        setNewDirectOpen(false);
        return true;
      }
      if (groupMembersOpen) {
        setGroupMembersOpen(false);
        return true;
      }
      if (linkInputOpen) {
        setLinkInputOpen(false);
        return true;
      }
      if (photoPickerOpen) {
        setPhotoPickerOpen(false);
        return true;
      }
      if (menuOpen) {
        setMenuOpen(false);
        return true;
      }
      if (mobileShowThread) {
        setMobileShowThread(false);
        return true;
      }
      return false;
    }, 30);
  }, [
    newGroupOpen,
    newDirectOpen,
    groupMembersOpen,
    linkInputOpen,
    photoPickerOpen,
    menuOpen,
    mobileShowThread,
  ]);

  const activeChat: ChatThread | undefined =
    chats.find((c) => c.id === selectedChatId) || chats[0];

  // Dynamically resolve direct chat peer so BOTH sides always see the other user's name, avatar, blue tick & staff badges
  const resolveChatDisplay = (chat: ChatThread) => {
    if (chat.type === 'group') {
      return {
        title: chat.title || 'Angel Group',
        avatarUrl: chat.avatarUrl,
        peerProfile: null as PublicProfile | null,
        subtitle: `${chat.participantIds.length} members`,
      };
    }
    const peerUid = chat.participantIds.find((id) => id !== currentUser.uid) || chat.creatorId;
    const peerProfile = allUsers.find((u) => u.uid === peerUid) || null;
    const peerIdx = chat.participantIds.findIndex((id) => id === peerUid);
    const fallbackName =
      (peerIdx >= 0 && chat.participantNames[peerIdx]) ||
      chat.title ||
      'Angel User';
    return {
      title: peerProfile?.displayName || fallbackName,
      avatarUrl: peerProfile?.avatarUrl || (chat.creatorId === currentUser.uid ? chat.avatarUrl : ''),
      peerProfile,
      subtitle: peerProfile ? `@${peerProfile.username} · ${peerProfile.angelId}` : 'Direct Chat',
    };
  };

  const activeChatDisplay = useMemo(
    () => (activeChat ? resolveChatDisplay(activeChat) : null),
    [activeChat, allUsers, currentUser.uid]
  );

  // Subscribe to real-time messages for the active Firestore chat thread
  const isActiveChatParticipant = Boolean(
    activeChat &&
      firebaseUser?.uid &&
      Array.isArray(activeChat.participantIds) &&
      activeChat.participantIds.includes(firebaseUser.uid)
  );

  useEffect(() => {
    if (!activeChat?.id || !firebaseUser?.uid || !isActiveChatParticipant) {
      setLiveMessages([]);
      return;
    }
    const chatId = activeChat.id;
    seenSentIdsRef.current.clear();
    const path = `chats/${chatId}/messages`;
    const q = query(
      collection(db, 'chats', chatId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(80)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setLiveMessages(snap.docs.map((d) => d.data() as ChatMessage));
      },
      (err) => {
        if (isOfflineError(err)) return;
        const code = (err as { code?: string })?.code || '';
        const msg = err instanceof Error ? err.message : String(err);
        if (
          deletingChatIdRef.current === chatId ||
          code === 'permission-denied' ||
          msg.toLowerCase().includes('missing or insufficient permissions')
        ) {
          // Gracefully detach if the thread was deleted by either participant or user was removed
          setLiveMessages([]);
          setSelectedChatId((cur) => (cur === chatId ? null : cur));
          setMobileShowThread(false);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return () => unsub();
  }, [activeChat?.id, isActiveChatParticipant, firebaseUser?.uid]);

  const currentMessages = liveMessages;

  // Real-time Seen Receipts: mark incoming messages & thread as seen when active thread is open
  useEffect(() => {
    if (!activeChat || !firebaseUser || !currentUser.uid) return;
    // On narrow mobile screens, only mark read once user actually opens the thread
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    if (!isDesktop && !mobileShowThread) return;

    const unseenIncoming = liveMessages.filter(
      (m) =>
        m.senderId !== currentUser.uid &&
        !(m.seenBy || []).includes(currentUser.uid) &&
        !seenSentIdsRef.current.has(m.id)
    );

    if (unseenIncoming.length > 0) {
      const batch = writeBatch(db);
      unseenIncoming.slice(0, 25).forEach((m) => {
        seenSentIdsRef.current.add(m.id);
        batch.update(doc(db, 'chats', activeChat.id, 'messages', m.id), {
          seenBy: arrayUnion(currentUser.uid),
        });
      });
      batch.commit().catch(() => {});
    }

    const threadNeedsSeen =
      Boolean(activeChat.lastSenderId) &&
      activeChat.lastSenderId !== currentUser.uid &&
      !(activeChat.seenBy || []).includes(currentUser.uid);

    if (threadNeedsSeen) {
      updateDoc(doc(db, 'chats', activeChat.id), {
        seenBy: arrayUnion(currentUser.uid),
      }).catch(() => {});
    }
  }, [
    activeChat?.id,
    activeChat?.lastSenderId,
    activeChat?.seenBy,
    liveMessages,
    firebaseUser,
    currentUser.uid,
    mobileShowThread,
  ]);

  useEffect(() => {
    msgEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentMessages.length, activeChat?.id]);

  // Voice recording timer
  useEffect(() => {
    if (!recordingVoice) {
      setRecordSeconds(0);
      return;
    }
    const timer = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recordingVoice]);

  const directPeerUid = useMemo(() => {
    if (!activeChat || activeChat.type !== 'direct') return null;
    return activeChat.participantIds.find((id) => id !== currentUser.uid) || activeChat.creatorId;
  }, [activeChat, currentUser.uid]);

  const directPeerProfile = useMemo(
    () => (directPeerUid ? allUsers.find((u) => u.uid === directPeerUid) || null : null),
    [directPeerUid, allUsers]
  );

  const isPeerProtected = isProtectedStaffProfile(directPeerProfile);
  const isPeerBlocked = directPeerUid ? currentUser.blockedIds.includes(directPeerUid) : false;

  const isGroupAdmin =
    activeChat?.type === 'group' &&
    (activeChat.adminIds.includes(currentUser.uid) || activeChat.creatorId === currentUser.uid);

  const extractMentions = (text: string): string[] => {
    const matches = text.match(/@([a-zA-Z0-9_]+)/g) || [];
    return clampArray(
      matches.map((m) => m.slice(1).slice(0, 32)),
      10
    );
  };

  const sendMessage = async (params: {
    type: ChatMessage['type'];
    text: string;
    mediaUrl?: string;
    voiceDuration?: number;
    linkUrl?: string;
  }) => {
    if (!activeChat) return;
    if (isPeerBlocked) {
      showToast('Unblock this user first to send messages', 'error');
      return;
    }

    const cleanText = clampString(params.text, 1000);
    const detectedLink =
      params.linkUrl ||
      (cleanText.match(/https?:\/\/[^\s]+/i)?.[0] ?? '');
    const effectiveType: ChatMessage['type'] =
      params.type === 'text' && detectedLink ? 'link' : params.type;

    const mentions = extractMentions(cleanText);
    const msgId = sanitizeId(`cmsg_${Date.now()}`);

    const payload: ChatMessage = {
      id: msgId,
      chatId: activeChat.id,
      senderId: currentUser.uid,
      senderName: currentUser.displayName,
      senderAvatar: toCompactAvatarUrl(currentUser.avatarUrl),
      type: effectiveType,
      text: cleanText || (effectiveType === 'voice' ? 'Voice message' : 'Photo'),
      mediaUrl: clampString(params.mediaUrl || '', 500),
      voiceDuration: params.voiceDuration || 0,
      linkUrl: clampString(detectedLink, 500),
      replyToId: replyTarget?.id || '',
      replyToSender: replyTarget?.senderName || '',
      replyToText: clampString(replyTarget?.text || '', 200),
      mentions: replyTarget
        ? clampArray(Array.from(new Set([...mentions, replyTarget.senderName])), 10)
        : mentions,
      edited: false,
      deleted: false,
      seenBy: [currentUser.uid],
    };

    setReplyTarget(null);

    if (firebaseUser) {
      try {
        await setDoc(doc(db, 'chats', activeChat.id, 'messages', msgId), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'chats', activeChat.id), {
          lastMessageText: clampString(payload.text, 200),
          lastSenderId: currentUser.uid,
          seenBy: [currentUser.uid],
          lastMessageAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        // Real-time in-app & device notifications for recipients
        const recipients = activeChat.participantIds
          .filter((id) => id !== currentUser.uid)
          .slice(0, 12);
        const notifTitle =
          activeChat.type === 'group'
            ? `${currentUser.displayName} · ${activeChat.title}`
            : currentUser.displayName;
        recipients.forEach((recipientUid) => {
          void createAppNotification({
            recipientUid,
            type: 'chat',
            title: notifTitle,
            body: clampString(payload.text, 140),
            targetId: activeChat.id,
            targetRoute: 'chat',
          });
        });

        if (activeChat.type === 'direct') {
          const peerUid = activeChat.participantIds.find((id) => id !== currentUser.uid);
          if (peerUid && peerUid === currentUser.cpPartnerId) {
            void recordCpInboxMessage(peerUid);
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `chats/${activeChat.id}/messages/${msgId}`);
      }
    }
  };

  const handleComposerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = clampString(composerText, 1000);
    if (!clean) return;

    if (editingMsg && activeChat && firebaseUser) {
      try {
        await updateDoc(doc(db, 'chats', activeChat.id, 'messages', editingMsg.id), {
          text: clean,
          edited: true,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.UPDATE,
          `chats/${activeChat.id}/messages/${editingMsg.id}`
        );
      }
      setEditingMsg(null);
      setComposerText('');
      showToast('Message edited', 'info');
      return;
    }

    setComposerText('');
    await sendMessage({ type: 'text', text: clean });
  };

  const handleDeleteSingleMessage = async (msg: ChatMessage) => {
    if (!activeChat || !firebaseUser) return;
    try {
      await deleteDoc(doc(db, 'chats', activeChat.id, 'messages', msg.id));
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `chats/${activeChat.id}/messages/${msg.id}`
      );
    }
    showToast('Message deleted', 'info');
  };

  const toggleVoiceRecording = async () => {
    if (recordingVoice) {
      setRecordingVoice(false);
      const duration = Math.max(1, recordSeconds);
      try {
        mediaRecorderRef.current?.stop();
        mediaRecorderRef.current?.stream.getTracks().forEach((t) => t.stop());
      } catch {
        // Ignore stop errors if fallback timer was used
      }
      await sendMessage({
        type: 'voice',
        text: `Voice note (${duration}s)`,
        voiceDuration: duration,
      });
      return;
    }

    setRecordingVoice(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
    } catch {
      // Allow voice-note UX even if mic permission is blocked in sandboxed preview
    }
  };

  const handlePhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = firebaseUser ? ASSETS.partyLounge : URL.createObjectURL(file);
    setPhotoPickerOpen(false);
    await sendMessage({ type: 'photo', text: `Shared photo · ${file.name}`, mediaUrl: url });
  };

  const handleSendLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = linkUrlDraft.trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    setLinkUrlDraft('');
    setLinkInputOpen(false);
    await sendMessage({
      type: 'link',
      text: normalized,
      linkUrl: normalized,
    });
  };

  const handleClearHistory = async () => {
    if (!activeChat) return;
    setMenuOpen(false);
    setConfirmChatAction(null);
    await clearChatMessages(activeChat);
  };

  const handleDeleteEntireChat = async () => {
    if (!activeChat) return;
    setMenuOpen(false);
    setConfirmChatAction(null);
    const chatToDelete = activeChat;
    const idToRemove = chatToDelete.id;
    // Detach the active message listener BEFORE deleting the parent chat document
    deletingChatIdRef.current = idToRemove;
    setLiveMessages([]);
    setSelectedChatId(chats.find((c) => c.id !== idToRemove)?.id || null);
    setMobileShowThread(false);
    try {
      await deleteChatThread(chatToDelete);
    } finally {
      if (deletingChatIdRef.current === idToRemove) {
        deletingChatIdRef.current = null;
      }
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupTitleDraft.trim()) return;
    const selectedProfiles = allUsers.filter((u) => selectedGroupMemberIds.includes(u.uid));
    const created = await createGroupChat(groupTitleDraft, selectedProfiles);
    setGroupTitleDraft('');
    setSelectedGroupMemberIds([]);
    setNewGroupOpen(false);
    setSelectedChatId(created.id);
    setMobileShowThread(true);
  };

  const filteredChats = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter((c) => {
      const display = resolveChatDisplay(c);
      const hay = [
        display.title,
        display.peerProfile?.username || '',
        display.peerProfile?.angelId || '',
        c.title,
        c.lastMessageText,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [chats, chatSearch, allUsers, currentUser.uid]);

  // Search ALL users right inside the Chat search box so any user can be found & messaged immediately
  const searchedNewUsers = useMemo(() => {
    const q = chatSearch.trim().toLowerCase().replace(/^@/, '');
    if (!q) return [];
    return allUsers
      .filter((u) => {
        if (u.uid === currentUser.uid) return false;
        const hay = `${u.displayName} ${u.username} ${u.angelId}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 12);
  }, [allUsers, chatSearch, currentUser.uid]);

  const filteredDirectModalUsers = useMemo(() => {
    const q = directSearch.trim().toLowerCase().replace(/^@/, '');
    return allUsers
      .filter((u) => {
        if (u.uid === currentUser.uid) return false;
        if (!q) return true;
        return `${u.displayName} ${u.username} ${u.angelId}`.toLowerCase().includes(q);
      })
      .slice(0, 40);
  }, [allUsers, directSearch, currentUser.uid]);

  return (
    <div className="h-[calc(100dvh-132px)] lg:h-[calc(100dvh-96px)] min-h-[540px] rounded-3xl overflow-hidden bg-[#130D22] border border-white/10 flex">
      {/* Left Conversation List (WhatsApp Style) */}
      <aside
        className={`${
          mobileShowThread ? 'hidden md:flex' : 'flex'
        } w-full md:w-80 lg:w-96 flex-col border-r border-white/8 bg-[#110B1F]`}
      >
        <div className="p-4 border-b border-white/8 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-lg font-bold text-white">Angel Chat</h1>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setNewDirectOpen(true)}
                title="New direct chat"
                className="min-h-[38px] px-3 rounded-xl bg-white/6 hover:bg-white/12 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5 text-[#F5C451]" />
                Chat
              </button>
              <button
                type="button"
                onClick={() => setNewGroupOpen(true)}
                title="Create new group"
                className="min-h-[38px] px-3 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5" />
                Group
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#8C7FB5] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={chatSearch}
              onChange={(e) => setChatSearch(e.target.value)}
              placeholder="Search chats, @username, or Angel ID..."
              className="w-full min-h-[40px] pl-9 pr-8 rounded-xl bg-[#0B0814] border border-white/10 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
            />
            {chatSearch && (
              <button
                type="button"
                onClick={() => setChatSearch('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9B8FC0] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/6">
          {filteredChats.map((chat) => {
            const active = activeChat?.id === chat.id;
            const display = resolveChatDisplay(chat);
            const isUnread = Boolean(
              chat.lastSenderId &&
                chat.lastSenderId !== currentUser.uid &&
                !(chat.seenBy || []).includes(currentUser.uid)
            );
            const isSentByMeAndSeen = Boolean(
              chat.lastSenderId === currentUser.uid &&
                (chat.seenBy || []).some((uid) => uid !== currentUser.uid)
            );
            return (
              <button
                key={chat.id}
                type="button"
                onClick={() => {
                  setSelectedChatId(chat.id);
                  setMobileShowThread(true);
                  setMenuOpen(false);
                  setConfirmChatAction(null);
                }}
                className={`w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                  active ? 'bg-[#1F1738]' : isUnread ? 'bg-[#1A1330]/80 hover:bg-[#21183B]' : 'hover:bg-white/[0.03]'
                }`}
              >
                <AngelAvatar
                  src={display.avatarUrl}
                  name={display.title}
                  size="md"
                  frameId={display.peerProfile?.activeFrameId}
                  showBlueTick={hasEffectiveBlueTick(display.peerProfile)}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className={`text-sm truncate ${isUnread ? 'font-extrabold text-white' : 'font-semibold text-white'}`}>
                        {display.title}
                      </p>
                      {display.peerProfile && (
                        <StaffRoleBadges
                          isAngelAdmin={display.peerProfile.isAngelAdmin}
                          isAngelOfficial={display.peerProfile.isAngelOfficial}
                          isOfficialModerator={display.peerProfile.isOfficialModerator}
                          compact
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isUnread && (
                        <span className="w-2.5 h-2.5 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)]" />
                      )}
                      <span className="text-[10px] font-semibold text-[#9B8FC0]">
                        {chat.type === 'group' ? `${chat.participantIds.length} members` : 'Direct'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 mt-0.5">
                    {chat.lastSenderId === currentUser.uid && (
                      isSentByMeAndSeen ? (
                        <CheckCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      ) : (
                        <Check className="w-3.5 h-3.5 text-[#8C7FB5] shrink-0" />
                      )
                    )}
                    <p className={`text-xs truncate ${isUnread ? 'text-white font-semibold' : 'text-[#9B8FC0]'}`}>
                      {chat.lastMessageText || 'Start messaging...'}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}

          {/* Direct User Search Results inside Chat Sidebar */}
          {searchedNewUsers.length > 0 && (
            <div className="bg-[#0F0A1D]">
              <div className="px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-[#F5C451] bg-white/[0.03]">
                Start Chat with Angel Live Users ({searchedNewUsers.length})
              </div>
              {searchedNewUsers.map((u) => (
                <button
                  key={`search_user_${u.uid}`}
                  type="button"
                  onClick={async () => {
                    const thread = await startDirectChat(u);
                    setChatSearch('');
                    setSelectedChatId(thread.id);
                    setMobileShowThread(true);
                  }}
                  className="w-full px-4 py-3 flex items-center gap-3 hover:bg-white/[0.05] text-left cursor-pointer"
                >
                  <AngelAvatar
                    src={u.avatarUrl}
                    name={u.displayName}
                    size="sm"
                    frameId={u.activeFrameId}
                    showBlueTick={hasEffectiveBlueTick(u)}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-xs font-bold text-white truncate">{u.displayName}</p>
                      <StaffRoleBadges
                        isAngelAdmin={u.isAngelAdmin}
                        isAngelOfficial={u.isAngelOfficial}
                        isOfficialModerator={u.isOfficialModerator}
                        compact
                      />
                    </div>
                    <p className="text-[11px] text-[#9B8FC0] truncate">
                      @{u.username} · {u.angelId}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#F5C451]/15 border border-[#F5C451]/35 text-[10px] font-bold text-[#F5C451] shrink-0">
                    Message
                  </span>
                </button>
              ))}
            </div>
          )}

          {filteredChats.length === 0 && searchedNewUsers.length === 0 && (
            <div className="p-8 text-center text-xs text-[#9B8FC0]">
              {chatSearch.trim()
                ? 'No matching chats or users found.'
                : 'No conversations yet. Search any user above or tap Chat to message someone.'}
            </div>
          )}
        </div>
      </aside>

      {/* Right Active Thread Panel */}
      <section
        className={`${
          mobileShowThread ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col bg-[#0D0919] relative min-w-0`}
      >
        {activeChat ? (
          <>
            {/* Thread Top Header */}
            <header className="px-4 py-3 bg-[#151024] border-b border-white/8 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileShowThread(false)}
                  aria-label="Back to chat list"
                  className="md:hidden min-h-[40px] min-w-[40px] rounded-xl bg-white/5 flex items-center justify-center text-white cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeChat.type === 'group') {
                      setGroupMembersOpen(true);
                    } else if (directPeerProfile) {
                      onVisitProfile(directPeerProfile);
                    }
                  }}
                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                >
                  <AngelAvatar
                    src={activeChatDisplay?.avatarUrl}
                    name={activeChatDisplay?.title || activeChat.title}
                    size="sm"
                    frameId={directPeerProfile?.activeFrameId}
                    showBlueTick={hasEffectiveBlueTick(directPeerProfile)}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h2 className="text-sm font-bold text-white truncate">
                        {activeChatDisplay?.title || activeChat.title}
                      </h2>
                      {directPeerProfile && (
                        <StaffRoleBadges
                          isAngelAdmin={directPeerProfile.isAngelAdmin}
                          isAngelOfficial={directPeerProfile.isAngelOfficial}
                          isOfficialModerator={directPeerProfile.isOfficialModerator}
                          compact
                        />
                      )}
                    </div>
                    <p className="text-[11px] text-[#9B8FC0] truncate">
                      {activeChat.type === 'group'
                        ? `${activeChat.participantNames.slice(0, 4).join(', ')}`
                        : isPeerBlocked
                        ? 'Blocked contact'
                        : activeChatDisplay?.subtitle || 'Angel Live Direct Chat'}
                    </p>
                  </div>
                </button>
              </div>

              {/* Chat Actions Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen((o) => !o);
                    setConfirmChatAction(null);
                  }}
                  aria-label="Chat options"
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#D5CBEB] cursor-pointer"
                >
                  <MoreVertical className="w-5 h-5" />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 top-12 z-30 w-60 rounded-2xl bg-[#1C1531] border border-white/12 shadow-2xl py-1.5 overflow-hidden">
                    {activeChat.type === 'group' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setGroupMembersOpen(true);
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-medium text-white hover:bg-white/8 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Users className="w-4 h-4 text-[#F5C451]" />
                        Group Members / Kick
                      </button>
                    )}

                    {activeChat.type === 'direct' && directPeerUid && !isPeerProtected && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          void toggleBlock(directPeerUid);
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-medium text-amber-300 hover:bg-white/8 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Ban className="w-4 h-4" />
                        {isPeerBlocked ? 'Unblock User' : 'Block User'}
                      </button>
                    )}

                    {confirmChatAction === 'clear' ? (
                      <div className="px-3.5 py-2.5 bg-white/[0.04] space-y-2">
                        <p className="text-[11px] text-amber-200 font-semibold">
                          Clear all messages in this chat?
                        </p>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleClearHistory()}
                            className="flex-1 py-1.5 rounded-lg bg-[#9B5CFF] text-white text-[11px] font-bold cursor-pointer"
                          >
                            Yes, Clear
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmChatAction(null)}
                            className="px-2.5 py-1.5 rounded-lg bg-white/10 text-white text-[11px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmChatAction('clear')}
                        className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#E0D7F7] hover:bg-white/8 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4 text-[#C084FC]" />
                        Clear Chat History
                      </button>
                    )}

                    {confirmChatAction === 'delete' ? (
                      <div className="px-3.5 py-2.5 bg-rose-500/10 space-y-2">
                        <p className="text-[11px] text-rose-200 font-semibold">
                          Delete this entire conversation?
                        </p>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDeleteEntireChat()}
                            className="flex-1 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Yes, Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmChatAction(null)}
                            className="px-2.5 py-1.5 rounded-lg bg-white/10 text-white text-[11px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmChatAction('delete')}
                        className="w-full px-4 py-2.5 text-left text-xs font-medium text-rose-400 hover:bg-rose-500/10 flex items-center gap-2.5 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                        Delete Entire Chat
                      </button>
                    )}
                  </div>
                )}
              </div>
            </header>

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {currentMessages.map((msg) => {
                const isMine = msg.senderId === currentUser.uid;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`group relative max-w-[85%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 space-y-1.5 ${
                        isMine
                          ? 'bg-[#352063] text-white rounded-br-sm border border-[#9B5CFF]/35'
                          : 'bg-[#19132B] text-[#F1ECF9] rounded-bl-sm border border-white/8'
                      }`}
                    >
                      {!isMine && activeChat.type === 'group' && (
                        <p className="text-[11px] font-bold text-[#F5C451]">{msg.senderName}</p>
                      )}

                      {/* Reply / Mention Quote Box */}
                      {msg.replyToText && (
                        <div className="rounded-xl bg-black/25 px-2.5 py-1.5 text-[11px] text-[#C8BEE3] border border-white/8">
                          <p className="font-bold text-[#F5C451]">@{msg.replyToSender}</p>
                          <p className="truncate">{msg.replyToText}</p>
                        </div>
                      )}

                      {/* Photo Bubble */}
                      {msg.type === 'photo' && msg.mediaUrl && (
                        <img
                          src={msg.mediaUrl}
                          alt="Shared attachment"
                          referrerPolicy="no-referrer"
                          className="rounded-xl max-h-56 w-full object-cover"
                        />
                      )}

                      {/* Voice Note Bubble */}
                      {msg.type === 'voice' && (
                        <div className="flex items-center gap-3 py-1">
                          <button
                            type="button"
                            onClick={() => {
                              setPlayingVoiceId((cur) => (cur === msg.id ? null : msg.id));
                              window.setTimeout(() => {
                                setPlayingVoiceId((cur) => (cur === msg.id ? null : cur));
                              }, Math.min(4000, Math.max(1500, msg.voiceDuration * 250)));
                            }}
                            className="w-9 h-9 rounded-full bg-[#F5C451] text-[#140D04] flex items-center justify-center shrink-0 cursor-pointer"
                            aria-label="Play voice message"
                          >
                            {playingVoiceId === msg.id ? (
                              <Square className="w-3.5 h-3.5 fill-current" />
                            ) : (
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            )}
                          </button>
                          <div className="flex items-center gap-1 flex-1 min-w-[110px]">
                            {[10, 18, 14, 24, 16, 22, 12, 20, 14, 18, 11].map((h, i) => (
                              <span
                                key={i}
                                style={{ height: `${h}px` }}
                                className={`w-1 rounded-full ${
                                  playingVoiceId === msg.id
                                    ? 'bg-[#F5C451] animate-audio-bar'
                                    : 'bg-white/35'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="font-mono-num text-[11px] text-[#D5CBEB]">
                            0:{String(msg.voiceDuration || 5).padStart(2, '0')}
                          </span>
                        </div>
                      )}

                      {/* Link Card Bubble */}
                      {msg.type === 'link' && msg.linkUrl && (
                        <a
                          href={msg.linkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2 text-xs text-[#F5C451] hover:underline break-all"
                        >
                          <ExternalLink className="w-4 h-4 shrink-0" />
                          <span>{msg.linkUrl}</span>
                        </a>
                      )}

                      {/* Message Text */}
                      {msg.text && msg.type !== 'link' && (
                        <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words">
                          {msg.text}
                        </p>
                      )}

                      {/* Footer Meta + Quick Actions (Reply/Mention, Edit, Delete) */}
                      <div className="flex items-center justify-between gap-4 pt-0.5 text-[10px] text-[#B8AED1]">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setReplyTarget(msg);
                              setComposerText((prev) =>
                                prev.includes(`@${msg.senderName.replace(/\s+/g, '')}`)
                                  ? prev
                                  : `@${msg.senderName.replace(/\s+/g, '')} ${prev}`
                              );
                            }}
                            className="hover:text-[#F5C451] flex items-center gap-0.5 cursor-pointer"
                            title="Reply & Mention"
                          >
                            <Reply className="w-3 h-3" />
                            Reply
                          </button>

                          {isMine && msg.type === 'text' && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsg(msg);
                                setComposerText(msg.text);
                              }}
                              className="hover:text-[#F5C451] flex items-center gap-0.5 cursor-pointer"
                              title="Edit message"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit
                            </button>
                          )}

                          {(isMine || isGroupAdmin) && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteSingleMessage(msg)}
                              className="hover:text-rose-400 flex items-center gap-0.5 cursor-pointer"
                              title="Delete message"
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </button>
                          )}
                        </div>

                        <span className="flex items-center gap-1 shrink-0">
                          {msg.edited && <span>(edited)</span>}
                          {isMine &&
                            ((msg.seenBy || []).some((uid) => uid !== currentUser.uid) ? (
                              <span
                                className="inline-flex items-center gap-0.5 text-sky-400 font-semibold"
                                title="Seen"
                              >
                                <CheckCheck className="w-3.5 h-3.5" />
                                <span>Seen</span>
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center gap-0.5 text-[#9B8FC0]"
                                title="Sent"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Sent</span>
                              </span>
                            ))}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}

              {currentMessages.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
                  <p className="text-sm font-semibold text-white">No messages in this chat yet</p>
                  <p className="text-xs text-[#9B8FC0]">
                    Send text, voice messages, photos, links, or @mention friends.
                  </p>
                </div>
              )}
              <div ref={msgEndRef} />
            </div>

            {/* Reply / Edit Banner */}
            {(replyTarget || editingMsg) && (
              <div className="px-4 py-2 bg-[#1B1430] border-t border-white/10 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-[#F5C451]">
                    {editingMsg
                      ? 'Editing message'
                      : `Replying & mentioning @${replyTarget?.senderName}`}
                  </p>
                  <p className="text-[#C8BEE3] truncate">
                    {editingMsg ? editingMsg.text : replyTarget?.text}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReplyTarget(null);
                    setEditingMsg(null);
                    setComposerText('');
                  }}
                  className="p-1.5 rounded-lg bg-white/8 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Blocked Banner */}
            {isPeerBlocked ? (
              <div className="p-4 bg-[#1A1128] border-t border-white/10 flex items-center justify-between gap-3">
                <p className="text-xs text-amber-300">
                  You blocked this contact. Unblock to resume messaging.
                </p>
                <button
                  type="button"
                  onClick={() => directPeerUid && void toggleBlock(directPeerUid)}
                  className="min-h-[38px] px-4 rounded-xl bg-[#F5C451] text-[#140D04] text-xs font-bold cursor-pointer"
                >
                  Unblock
                </button>
              </div>
            ) : (
              /* WhatsApp-Style Composer Bar */
              <form
                onSubmit={handleComposerSubmit}
                className="p-3 bg-[#151024] border-t border-white/8 flex items-center gap-2"
              >
                <input
                  ref={photoFileRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handlePhotoFile(e)}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => setPhotoPickerOpen(true)}
                  aria-label="Send photo"
                  className="min-h-[42px] min-w-[42px] rounded-xl bg-white/5 hover:bg-white/10 text-[#C8BEE3] hover:text-[#F5C451] flex items-center justify-center cursor-pointer"
                >
                  <ImageIcon className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setLinkInputOpen(true)}
                  aria-label="Share link"
                  className="min-h-[42px] min-w-[42px] rounded-xl bg-white/5 hover:bg-white/10 text-[#C8BEE3] hover:text-[#F5C451] flex items-center justify-center cursor-pointer"
                >
                  <Link2 className="w-5 h-5" />
                </button>

                <input
                  type="text"
                  maxLength={1000}
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  placeholder={
                    recordingVoice
                      ? `Recording voice... 0:${String(recordSeconds).padStart(2, '0')}`
                      : 'Message, @mention, or paste link...'
                  }
                  disabled={recordingVoice}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#0B0814] border border-white/10 text-xs sm:text-sm text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
                />

                {composerText.trim() ? (
                  <button
                    type="submit"
                    aria-label="Send message"
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] flex items-center justify-center cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void toggleVoiceRecording()}
                    aria-label={recordingVoice ? 'Stop & send voice note' : 'Record voice message'}
                    className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                      recordingVoice
                        ? 'bg-rose-600 text-white'
                        : 'bg-[#9B5CFF] hover:bg-[#8A44FF] text-white'
                    }`}
                  >
                    {recordingVoice ? (
                      <Square className="w-4 h-4 fill-current" />
                    ) : (
                      <Mic className="w-5 h-5" />
                    )}
                  </button>
                )}
              </form>
            )}
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center p-8 text-center">
            <p className="text-sm text-[#9B8FC0]">Select a conversation or start a new chat.</p>
          </div>
        )}
      </section>

      {/* Photo Quick Picker Modal */}
      {photoPickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setPhotoPickerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Send Photo</h3>
              <button
                type="button"
                onClick={() => setPhotoPickerOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/5 flex items-center justify-center text-[#B8AED1] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => photoFileRef.current?.click()}
              className="w-full min-h-[44px] rounded-xl bg-[#F5C451] text-[#140D04] font-bold text-xs cursor-pointer"
            >
              Upload Photo from Device
            </button>
            <div className="grid grid-cols-3 gap-2">
              {[ASSETS.partyLounge, ASSETS.soloSinger, ASSETS.reelCity].map((url, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setPhotoPickerOpen(false);
                    void sendMessage({ type: 'photo', text: 'Shared stage moment', mediaUrl: url });
                  }}
                  className="rounded-xl overflow-hidden border border-white/10 hover:border-[#F5C451] cursor-pointer"
                >
                  <img
                    src={url}
                    alt="Stage photo"
                    referrerPolicy="no-referrer"
                    className="w-full h-20 object-cover"
                  />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Share Link Modal */}
      {linkInputOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setLinkInputOpen(false)}
        >
          <form
            onSubmit={handleSendLink}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 p-5 space-y-4"
          >
            <h3 className="text-sm font-bold text-white">Share Link</h3>
            <input
              type="text"
              required
              value={linkUrlDraft}
              onChange={(e) => setLinkUrlDraft(e.target.value)}
              placeholder="https://angellive.app/party/royal"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0814] border border-white/10 text-xs text-white focus:outline-none focus:border-[#F5C451]"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#F5C451] text-[#140D04] font-bold text-xs cursor-pointer"
            >
              Send Link
            </button>
          </form>
        </div>
      )}

      {/* Group Members & Kick Modal */}
      {groupMembersOpen && activeChat && activeChat.type === 'group' && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setGroupMembersOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[80vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 overflow-hidden"
          >
            <div className="p-4 border-b border-white/8 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">{activeChat.title} Members</h3>
                <p className="text-xs text-[#9B8FC0]">
                  {activeChat.participantIds.length} active participants
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGroupMembersOpen(false)}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 flex items-center justify-center text-[#B8AED1] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/6">
              {activeChat.participantIds.map((uid, idx) => {
                const profile = allUsers.find((u) => u.uid === uid);
                const name = profile?.displayName || activeChat.participantNames[idx] || uid;
                const isSelf = uid === currentUser.uid;
                const isAdminMember = activeChat.adminIds.includes(uid);
                return (
                  <div key={uid} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <AngelAvatar src={profile?.avatarUrl} name={name} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {name} {isSelf ? '(You)' : ''}
                        </p>
                        <p className="text-[11px] text-[#9B8FC0]">
                          {isAdminMember ? 'Group Admin' : 'Member'}
                        </p>
                      </div>
                    </div>

                    {isGroupAdmin && !isSelf && (
                      <button
                        type="button"
                        onClick={() => void kickGroupMember(activeChat, uid)}
                        className="min-h-[36px] px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-semibold text-rose-300 flex items-center gap-1 cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        Kick
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* New Direct Chat Modal */}
      {newDirectOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setNewDirectOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[80vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 overflow-hidden"
          >
            <div className="p-4 border-b border-white/8 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Start Direct Chat</h3>
                <button
                  type="button"
                  onClick={() => setNewDirectOpen(false)}
                  className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 flex items-center justify-center text-[#B8AED1] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-[#8C7FB5] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={directSearch}
                  onChange={(e) => setDirectSearch(e.target.value)}
                  placeholder="Search by Name, @username, or Angel ID..."
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#0B0814] border border-white/10 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-white/6">
              {filteredDirectModalUsers.map((u) => (
                <button
                  key={u.uid}
                  type="button"
                  onClick={async () => {
                    const chat = await startDirectChat(u);
                    setSelectedChatId(chat.id);
                    setMobileShowThread(true);
                    setNewDirectOpen(false);
                    setDirectSearch('');
                  }}
                  className="w-full px-4 py-3 flex items-center gap-3 hover:bg-white/[0.04] text-left cursor-pointer"
                >
                  <AngelAvatar
                    src={u.avatarUrl}
                    name={u.displayName}
                    size="sm"
                    frameId={u.activeFrameId}
                    showBlueTick={hasEffectiveBlueTick(u)}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{u.displayName}</p>
                      <StaffRoleBadges
                        isAngelAdmin={u.isAngelAdmin}
                        isAngelOfficial={u.isAngelOfficial}
                        isOfficialModerator={u.isOfficialModerator}
                        compact
                      />
                    </div>
                    <p className="text-[11px] text-[#9B8FC0] truncate">
                      @{u.username} · {u.angelId}
                    </p>
                  </div>
                  <Plus className="w-4 h-4 text-[#F5C451] shrink-0" />
                </button>
              ))}
              {filteredDirectModalUsers.length === 0 && (
                <div className="p-8 text-center text-xs text-[#9B8FC0]">
                  No Angel Live users matched &quot;{directSearch}&quot;.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Group Modal */}
      {newGroupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setNewGroupOpen(false)}
        >
          <form
            onSubmit={handleCreateGroup}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">Create WhatsApp-Style Group</h3>
              <button
                type="button"
                onClick={() => setNewGroupOpen(false)}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 flex items-center justify-center text-[#B8AED1] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              maxLength={80}
              value={groupTitleDraft}
              onChange={(e) => setGroupTitleDraft(e.target.value)}
              placeholder="Group name (e.g. Royal PK Squad)"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0814] border border-white/10 text-xs text-white focus:outline-none focus:border-[#F5C451]"
            />
            <div className="space-y-1.5 flex-1 overflow-y-auto max-h-56">
              <p className="text-xs text-[#9B8FC0]">Select group members:</p>
              {allUsers
                .filter((u) => u.uid !== currentUser.uid)
                .map((u) => {
                  const picked = selectedGroupMemberIds.includes(u.uid);
                  return (
                    <button
                      key={u.uid}
                      type="button"
                      onClick={() =>
                        setSelectedGroupMemberIds((prev) =>
                          prev.includes(u.uid) ? prev.filter((id) => id !== u.uid) : [...prev, u.uid]
                        )
                      }
                      className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between border transition-colors cursor-pointer ${
                        picked
                          ? 'bg-[#9B5CFF]/20 border-[#9B5CFF]/50 text-white'
                          : 'bg-[#0B0814] border-white/8 text-[#C8BEE3]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <AngelAvatar src={u.avatarUrl} name={u.displayName} size="xs" />
                        <span className="text-xs font-semibold">{u.displayName}</span>
                      </div>
                      {picked && <Check className="w-4 h-4 text-[#F5C451]" />}
                    </button>
                  );
                })}
            </div>
            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-xs cursor-pointer"
            >
              Create Group
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
