import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Loader2,
  Mail,
  MessageCircle,
  Search,
  Send,
  Share2,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import type { ChatThread, PublicProfile } from '../types/angel';
import { AngelAvatar } from './AngelAvatar';

interface ShareProfileModalProps {
  open: boolean;
  profile: PublicProfile | null;
  onClose: () => void;
}

export const ShareProfileModal: React.FC<ShareProfileModalProps> = ({
  open,
  profile,
  onClose,
}) => {
  const { currentUser, allUsers, chats, shareProfileToInbox, showToast } = useAngelLive();

  const [copied, setCopied] = useState(false);
  const [showInboxPicker, setShowInboxPicker] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [sentKeys, setSentKeys] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    setSearchQuery('');
    setSendingKey(null);
    setSentKeys({});
    setShowInboxPicker(true);
  }, [open, profile?.uid]);

  const shareUrl = useMemo(() => {
    if (!profile) return '';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/?profile=${encodeURIComponent(profile.uid)}`;
  }, [profile]);

  const shareMessage = useMemo(() => {
    if (!profile) return '';
    const lines = [
      `Check out ${profile.displayName} (@${profile.username || 'angel'}) on Angel Live!`,
      `Angel ID: ${profile.angelId}`,
    ];
    if (profile.bio) lines.push(profile.bio);
    lines.push(shareUrl);
    return lines.join('\n');
  }, [profile, shareUrl]);

  const directPeerUids = useMemo(() => {
    const set = new Set<string>();
    chats.forEach((c) => {
      if (c.type === 'direct') {
        const peer = c.participantIds.find((id) => id !== currentUser.uid);
        if (peer) set.add(peer);
      }
    });
    return set;
  }, [chats, currentUser.uid]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.participantNames.some((n) => n.toLowerCase().includes(q))
    );
  }, [chats, searchQuery]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (u.uid === currentUser.uid) return false;
      if (directPeerUids.has(u.uid)) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.angelId.toLowerCase().includes(q)
      );
    });
  }, [allUsers, currentUser.uid, directPeerUids, searchQuery]);

  if (!open || !profile) return null;

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
  const telegramHref = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(
    `${profile.displayName} (@${profile.username || 'angel'}) on Angel Live`
  )}`;
  const smsHref = `sms:?body=${encodeURIComponent(shareMessage)}`;
  const emailHref = `mailto:?subject=${encodeURIComponent(
    `${profile.displayName} on Angel Live`
  )}&body=${encodeURIComponent(shareMessage)}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showToast('Profile link copied!', 'gold');
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      showToast('Copy unavailable — share via WhatsApp or Inbox below', 'info');
    }
  };

  const handleOtherAppsShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${profile.displayName} on Angel Live`,
          text: `${profile.displayName} (@${profile.username || 'angel'}) · ID: ${profile.angelId}`,
          url: shareUrl,
        });
        return;
      } catch {
        // Cancelled or blocked in preview iframe -> copy link gracefully
      }
    }
    await handleCopyLink();
  };

  const handleSendToChat = async (chat: ChatThread) => {
    const key = `chat:${chat.id}`;
    if (sendingKey || sentKeys[key]) return;
    setSendingKey(key);
    const ok = await shareProfileToInbox({ sharedProfile: profile, targetChat: chat });
    setSendingKey(null);
    if (ok) {
      setSentKeys((prev) => ({ ...prev, [key]: true }));
    }
  };

  const handleSendToUser = async (user: PublicProfile) => {
    const key = `user:${user.uid}`;
    if (sendingKey || sentKeys[key]) return;
    setSendingKey(key);
    const ok = await shareProfileToInbox({ sharedProfile: profile, targetUser: user });
    setSendingKey(null);
    if (ok) {
      setSentKeys((prev) => ({ ...prev, [key]: true }));
    }
  };

  const resolveChatAvatar = (chat: ChatThread) => {
    if (chat.type === 'direct') {
      const peerId = chat.participantIds.find((id) => id !== currentUser.uid);
      const peer = allUsers.find((u) => u.uid === peerId);
      if (peer?.avatarUrl) return peer.avatarUrl;
    }
    return chat.avatarUrl;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] bg-[#130D24] border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.75)] flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-[#130D24]/95 backdrop-blur-md border-b border-white/10">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Share Profile</h2>
            <p className="text-[11px] text-[#A89EC2]">
              WhatsApp, In-App Inbox & Other Apps
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share profile"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Profile Card Preview */}
          <div className="rounded-2xl bg-gradient-to-br from-[#231542] via-[#170F2E] to-[#120B24] border border-[#C084FC]/25 p-3.5 flex items-center gap-3">
            <AngelAvatar
              src={profile.avatarUrl}
              name={profile.displayName}
              size="md"
              frameId={profile.activeFrameId}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="text-sm font-bold text-white truncate">{profile.displayName}</p>
                <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#F5C451]/15 border border-[#F5C451]/35 text-[#F5C451]">
                  Lv.{profile.level}
                </span>
              </div>
              <p className="text-xs text-[#C084FC] truncate">
                @{profile.username || 'angel'} · {profile.angelId}
              </p>
              <p className="text-[10px] text-[#8E82AD] truncate mt-0.5">{shareUrl}</p>
            </div>
          </div>

          {/* Primary Share Actions */}
          <div className="grid grid-cols-4 gap-2.5">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center gap-1.5 py-3 px-2 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 hover:bg-emerald-500/25 transition text-center"
            >
              <span className="w-10 h-10 rounded-full bg-[#25D366] text-[#092112] flex items-center justify-center shadow-md">
                <MessageCircle className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-semibold text-emerald-200">WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={() => setShowInboxPicker((v) => !v)}
              className={`flex flex-col items-center gap-1.5 py-3 px-2 rounded-2xl border transition text-center ${
                showInboxPicker
                  ? 'bg-[#9B5CFF]/25 border-[#C084FC]/60'
                  : 'bg-white/[0.05] border-white/10 hover:bg-white/10'
              }`}
            >
              <span className="w-10 h-10 rounded-full bg-gradient-to-br from-[#9B5CFF] to-[#6D28D9] text-white flex items-center justify-center shadow-md">
                <Send className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-semibold text-white">In-App Inbox</span>
            </button>

            <button
              type="button"
              onClick={handleOtherAppsShare}
              className="flex flex-col items-center gap-1.5 py-3 px-2 rounded-2xl bg-white/[0.05] border border-white/10 hover:bg-white/10 transition text-center"
            >
              <span className="w-10 h-10 rounded-full bg-gradient-to-br from-[#F5C451] to-[#D97706] text-[#140B24] flex items-center justify-center shadow-md">
                <Share2 className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-semibold text-[#FDE68A]">Other Apps</span>
            </button>

            <button
              type="button"
              onClick={handleCopyLink}
              className="flex flex-col items-center gap-1.5 py-3 px-2 rounded-2xl bg-white/[0.05] border border-white/10 hover:bg-white/10 transition text-center"
            >
              <span className="w-10 h-10 rounded-full bg-white/12 text-white flex items-center justify-center">
                {copied ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
              </span>
              <span className="text-[11px] font-semibold text-[#D6CEEA]">
                {copied ? 'Copied!' : 'Copy Link'}
              </span>
            </button>
          </div>

          {/* Quick Extra External Apps */}
          <div className="flex items-center gap-2">
            <a
              href={telegramHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 py-2 px-2.5 rounded-xl bg-sky-500/12 border border-sky-400/25 hover:bg-sky-500/20 text-[11px] font-semibold text-sky-200 inline-flex items-center justify-center gap-1.5 transition"
            >
              <Send className="w-3.5 h-3.5" />
              Telegram
            </a>
            <a
              href={smsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 py-2 px-2.5 rounded-xl bg-white/[0.06] border border-white/12 hover:bg-white/12 text-[11px] font-semibold text-[#D6CEEA] inline-flex items-center justify-center gap-1.5 transition"
            >
              <Smartphone className="w-3.5 h-3.5" />
              SMS
            </a>
            <a
              href={emailHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 py-2 px-2.5 rounded-xl bg-white/[0.06] border border-white/12 hover:bg-white/12 text-[11px] font-semibold text-[#D6CEEA] inline-flex items-center justify-center gap-1.5 transition"
            >
              <Mail className="w-3.5 h-3.5" />
              Email
            </a>
          </div>

          {/* In-App Inbox Picker */}
          {showInboxPicker && (
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-[#C084FC]" />
                  <span className="text-xs font-bold text-white">Send to In-App Inbox</span>
                </div>
                <span className="text-[10px] text-[#8E82AD]">
                  {filteredChats.length + filteredUsers.length} available
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8E82AD] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search chats, friends, or Angel ID..."
                  className="w-full rounded-xl bg-[#0D081B] border border-white/15 pl-9 pr-3 py-2 text-xs text-white placeholder:text-[#7E739C] focus:outline-none focus:border-[#C084FC]"
                />
              </div>

              <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
                {filteredChats.map((chat) => {
                  const key = `chat:${chat.id}`;
                  const isSent = Boolean(sentKeys[key]);
                  const isSending = sendingKey === key;
                  return (
                    <div
                      key={chat.id}
                      className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-white/[0.04] border border-white/5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AngelAvatar
                          src={resolveChatAvatar(chat)}
                          name={chat.title}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{chat.title}</p>
                          <p className="text-[10px] text-[#8E82AD] truncate">
                            {chat.type === 'group' ? 'Group Chat' : 'Direct Inbox'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(sendingKey) || isSent}
                        onClick={() => handleSendToChat(chat)}
                        className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 transition ${
                          isSent
                            ? 'bg-emerald-500/20 border border-emerald-400/35 text-emerald-300'
                            : 'bg-[#9B5CFF] hover:bg-[#8B5CF6] text-white disabled:opacity-50'
                        }`}
                      >
                        {isSending ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : isSent ? (
                          <>
                            <Check className="w-3 h-3" />
                            Sent
                          </>
                        ) : (
                          <>
                            <Send className="w-3 h-3" />
                            Send
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}

                {filteredUsers.map((u) => {
                  const key = `user:${u.uid}`;
                  const isSent = Boolean(sentKeys[key]);
                  const isSending = sendingKey === key;
                  return (
                    <div
                      key={u.uid}
                      className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-white/[0.04] border border-white/5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AngelAvatar src={u.avatarUrl} name={u.displayName} size="xs" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {u.displayName}
                          </p>
                          <p className="text-[10px] text-[#8E82AD] truncate">
                            @{u.username || 'angel'} · {u.angelId}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(sendingKey) || isSent}
                        onClick={() => handleSendToUser(u)}
                        className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 transition ${
                          isSent
                            ? 'bg-emerald-500/20 border border-emerald-400/35 text-emerald-300'
                            : 'bg-white/12 hover:bg-[#9B5CFF] text-white disabled:opacity-50'
                        }`}
                      >
                        {isSending ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : isSent ? (
                          <>
                            <Check className="w-3 h-3" />
                            Sent
                          </>
                        ) : (
                          <>
                            <Send className="w-3 h-3" />
                            Send
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}

                {filteredChats.length === 0 && filteredUsers.length === 0 && (
                  <p className="text-center text-xs text-[#8E82AD] py-4">
                    No matching chats or users found.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
