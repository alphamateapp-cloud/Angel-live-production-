import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCheck,
  Crown,
  Gift,
  Heart,
  MessageCircle,
  Radio,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { AngelAvatar } from './AngelAvatar';
import type { AppNotification, AppNotificationType, LiveRoom, PublicProfile } from '../types/angel';

interface NotificationsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenRoom: (room: LiveRoom) => void;
  onVisitProfile: (profile: PublicProfile) => void;
  onOpenChat: (chatId: string) => void;
  onOpenReel: (reelId: string) => void;
}

type NotifFilter = 'all' | 'chat' | 'gifts' | 'social' | 'live' | 'system';

const FILTER_TABS: { id: NotifFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'chat', label: 'Chat' },
  { id: 'gifts', label: 'Gifts' },
  { id: 'social', label: 'Social' },
  { id: 'live', label: 'Live' },
  { id: 'system', label: 'Official' },
];

const matchesFilter = (type: AppNotificationType, filter: NotifFilter): boolean => {
  if (filter === 'all') return true;
  if (filter === 'chat') return type === 'chat';
  if (filter === 'gifts') return type === 'gift';
  if (filter === 'social') {
    return (
      type === 'follow' ||
      type === 'like' ||
      type === 'reel_like' ||
      type === 'comment' ||
      type === 'reel_comment' ||
      type === 'cp' ||
      type === 'cp_request'
    );
  }
  if (filter === 'live') return type === 'live' || type === 'live_start' || type === 'seat_invite';
  return type === 'moderation' || type === 'warning' || type === 'system';
};

const formatTimeAgo = (ts: unknown): string => {
  let ms = 0;
  if (typeof ts === 'number') {
    ms = ts;
  } else if (ts && typeof ts === 'object' && 'toMillis' in ts) {
    ms = (ts as { toMillis: () => number }).toMillis();
  }
  if (!ms) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
};

const getNotifIconBadge = (type: AppNotificationType) => {
  switch (type) {
    case 'chat':
      return { Icon: MessageCircle, cls: 'bg-sky-500/20 text-sky-300 border-sky-400/35' };
    case 'gift':
      return { Icon: Gift, cls: 'bg-[#F5C451]/20 text-[#F5C451] border-[#F5C451]/40' };
    case 'follow':
      return { Icon: UserPlus, cls: 'bg-[#9B5CFF]/20 text-[#D4B3FF] border-[#9B5CFF]/40' };
    case 'like':
    case 'reel_like':
    case 'cp':
    case 'cp_request':
      return { Icon: Heart, cls: 'bg-rose-500/20 text-rose-300 border-rose-400/40' };
    case 'comment':
    case 'reel_comment':
      return { Icon: MessageCircle, cls: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-400/40' };
    case 'live':
    case 'live_start':
    case 'seat_invite':
      return { Icon: Radio, cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' };
    case 'moderation':
    case 'warning':
      return { Icon: ShieldAlert, cls: 'bg-rose-600/25 text-rose-200 border-rose-500/45' };
    default:
      return { Icon: Sparkles, cls: 'bg-amber-500/20 text-amber-300 border-amber-400/35' };
  }
};

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  open,
  onClose,
  onOpenRoom,
  onVisitProfile,
  onOpenChat,
  onOpenReel,
}) => {
  const {
    currentUser,
    allUsers,
    rooms,
    notifications,
    unreadNotificationsCount,
    notifPermission,
    enableSystemNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    clearAllNotifications,
    showToast,
  } = useAngelLive();

  const [activeFilter, setActiveFilter] = useState<NotifFilter>('all');

  const followingSet = useMemo(
    () => new Set(currentUser.followingIds || []),
    [currentUser.followingIds]
  );

  const liveFollowedRooms = useMemo(
    () =>
      rooms.filter(
        (r) =>
          r.status === 'live' &&
          r.hostId !== currentUser.uid &&
          followingSet.has(r.hostId)
      ),
    [rooms, followingSet, currentUser.uid]
  );

  const filteredNotifications = useMemo(
    () => notifications.filter((n) => matchesFilter(n.type, activeFilter)),
    [notifications, activeFilter]
  );

  if (!open) return null;

  const handleOpenNotification = (item: AppNotification) => {
    void markNotificationRead(item.id);
    onClose();

    if (item.targetRoute === 'chat') {
      onOpenChat(item.targetId);
      return;
    }
    if (item.targetRoute === 'room') {
      const targetRoom = rooms.find((r) => r.id === item.targetId && r.status === 'live');
      if (targetRoom) {
        onOpenRoom(targetRoom);
      } else {
        showToast('This live room has already ended', 'info');
      }
      return;
    }
    if (item.targetRoute === 'reel' && item.targetId) {
      onOpenReel(item.targetId);
      return;
    }
    if (item.targetRoute === 'profile') {
      const profile = allUsers.find((u) => u.uid === (item.targetId || item.senderUid));
      if (profile) {
        onVisitProfile(profile);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-[#F5C451]" />
            <h3 className="font-display text-base font-bold text-white">Notifications</h3>
            {unreadNotificationsCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-rose-500 text-white text-[10px] font-extrabold font-mono-num">
                {unreadNotificationsCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {unreadNotificationsCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllNotificationsRead()}
                title="Mark all read"
                className="min-h-[34px] px-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-[#F5C451] flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Read All
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={() => void clearAllNotifications()}
                title="Clear all notifications"
                className="min-h-[34px] min-w-[34px] rounded-xl bg-white/5 hover:bg-rose-500/20 text-[#B8AED1] hover:text-rose-300 flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="min-h-[36px] min-w-[36px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#B8AED1] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Enable Out-of-App / Device Notification Banner */}
        {notifPermission !== 'granted' && notifPermission !== 'unsupported' && (
          <div className="px-4 py-3 bg-gradient-to-r from-[#241645] via-[#1C1236] to-[#261830] border-b border-[#F5C451]/25 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-[#F5C451]/15 border border-[#F5C451]/40 flex items-center justify-center text-[#F5C451] shrink-0">
                <BellRing className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">Turn On Device Alerts</p>
                <p className="text-[11px] text-[#C8BEE3] truncate">
                  Get instant alerts for chats, gifts, live rooms & warnings even outside the app.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void enableSystemNotifications()}
              className="min-h-[34px] px-3 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[11px] font-extrabold shrink-0 cursor-pointer"
            >
              Enable
            </button>
          </div>
        )}

        {/* Filter Tabs */}
        <div className="px-4 py-2.5 border-b border-white/8 flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {FILTER_TABS.map((tab) => {
            const active = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={`min-h-[32px] px-3 rounded-xl text-[11px] font-bold shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F5C451] text-[#140D04]'
                    : 'bg-white/[0.05] text-[#C8BEE3] hover:bg-white/[0.1] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Feed Content */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/6">
          {/* Active Live Followed Rooms Quick Join */}
          {(activeFilter === 'all' || activeFilter === 'live') && liveFollowedRooms.length > 0 && (
            <div className="bg-emerald-950/20">
              <div className="px-5 py-2 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                Live Now From People You Follow
              </div>
              {liveFollowedRooms.map((room) => (
                <button
                  key={`followed_${room.id}`}
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRoom(room);
                  }}
                  className="w-full px-5 py-3 flex items-center gap-3 hover:bg-white/[0.05] text-left cursor-pointer"
                >
                  <AngelAvatar src={room.hostAvatar} name={room.hostName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-white truncate">
                      {room.hostName} is live right now
                    </p>
                    <p className="text-[11px] text-[#B8AED1] truncate">{room.title}</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-200 flex items-center gap-1 shrink-0">
                    <Radio className="w-3 h-3" />
                    Join
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Real-Time Notifications List */}
          {filteredNotifications.map((item) => {
            const { Icon, cls } = getNotifIconBadge(item.type);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleOpenNotification(item)}
                className={`w-full px-5 py-3.5 flex items-start gap-3 text-left transition-colors cursor-pointer ${
                  item.read ? 'hover:bg-white/[0.03]' : 'bg-[#1F1638]/75 hover:bg-[#261B45]'
                }`}
              >
                <div className="relative shrink-0">
                  <AngelAvatar
                    src={item.senderAvatar}
                    name={item.senderName || 'Angel Live'}
                    size="sm"
                  />
                  <span
                    className={`absolute -right-1 -bottom-1 w-5 h-5 rounded-full border flex items-center justify-center ${cls}`}
                  >
                    <Icon className="w-2.5 h-2.5" />
                  </span>
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className={`text-xs truncate ${
                        item.read ? 'font-semibold text-[#E5DDF9]' : 'font-extrabold text-white'
                      }`}
                    >
                      {item.title}
                    </p>
                    <span className="text-[10px] font-mono-num text-[#9B8FC0] shrink-0">
                      {formatTimeAgo(item.createdAt)}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#C8BEE3] leading-relaxed line-clamp-2">
                    {item.body}
                  </p>
                </div>

                {!item.read && (
                  <span className="mt-1.5 w-2 h-2 rounded-full bg-[#F5C451] shadow-[0_0_8px_rgba(245,196,81,0.9)] shrink-0" />
                )}
              </button>
            );
          })}

          {/* Empty State */}
          {filteredNotifications.length === 0 &&
            !(activeFilter === 'live' && liveFollowedRooms.length > 0) && (
              <div className="p-10 text-center space-y-2.5">
                <Bell className="w-8 h-8 text-[#7E72A3] mx-auto" />
                <p className="text-sm font-semibold text-white">You are all caught up</p>
                <p className="text-xs text-[#9B8FC0] max-w-xs mx-auto leading-relaxed">
                  New chat messages, gifts, reel likes & comments, follows, live room invites, and official alerts will show up here immediately.
                </p>
                {currentUser.cpPartnerId && activeFilter === 'all' && (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-400/25 text-[11px] text-rose-200 mt-2">
                    <Heart className="w-3.5 h-3.5 fill-rose-400 text-rose-400" />
                    CP Bond active with {currentUser.cpPartnerName} (Lv.{currentUser.cpLevel || 1})
                  </div>
                )}
                {rooms.some((r) => r.status === 'live' && r.hostId !== currentUser.uid) &&
                  activeFilter === 'all' && (
                    <div className="pt-2 flex items-center justify-center gap-1.5 text-[11px] text-[#F5C451]">
                      <Crown className="w-3.5 h-3.5" />
                      <span>
                        {rooms.filter((r) => r.status === 'live' && r.hostId !== currentUser.uid).length}{' '}
                        live rooms active right now
                      </span>
                    </div>
                  )}
              </div>
            )}
        </div>

        {/* Footer Tip */}
        <div className="px-5 py-2.5 bg-[#100B1D] border-t border-white/8 flex items-center justify-between text-[11px] text-[#9B8FC0]">
          <span className="flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#C084FC]" />
            Real-time alerts enabled
          </span>
          <span className="text-[#F5C451] font-semibold">
            {notifPermission === 'granted' ? 'Device Alerts ON' : 'In-App Alerts ON'}
          </span>
        </div>
      </div>
    </div>
  );
};
