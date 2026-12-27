import React, { useMemo } from 'react';
import { Bell, Crown, Heart, Radio, Users, X } from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { AngelAvatar } from './AngelAvatar';
import type { LiveRoom, PublicProfile } from '../types/angel';

interface NotificationsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenRoom: (room: LiveRoom) => void;
  onVisitProfile: (profile: PublicProfile) => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  open,
  onClose,
  onOpenRoom,
  onVisitProfile,
}) => {
  const { currentUser, allUsers, rooms } = useAngelLive();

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

  const activeLiveRooms = useMemo(
    () => rooms.filter((r) => r.status === 'live' && r.hostId !== currentUser.uid).slice(0, 5),
    [rooms, currentUser.uid]
  );

  const mutualFriends = useMemo(
    () =>
      allUsers.filter(
        (u) =>
          u.uid !== currentUser.uid &&
          followingSet.has(u.uid) &&
          (u.followingIds || []).includes(currentUser.uid)
      ),
    [allUsers, followingSet, currentUser.uid]
  );

  if (!open) return null;

  const hasAlerts =
    liveFollowedRooms.length > 0 ||
    activeLiveRooms.length > 0 ||
    mutualFriends.length > 0 ||
    Boolean(currentUser.cpPartnerId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#F5C451]" />
            <h3 className="font-display text-base font-bold text-white">Notifications</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#B8AED1] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/6">
          {/* Live alerts from followed hosts */}
          {liveFollowedRooms.map((room) => (
            <button
              key={`followed_${room.id}`}
              type="button"
              onClick={() => {
                onClose();
                onOpenRoom(room);
              }}
              className="w-full px-5 py-3.5 flex items-center gap-3 hover:bg-white/[0.04] text-left cursor-pointer"
            >
              <AngelAvatar src={room.hostAvatar} name={room.hostName} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white truncate">
                  {room.hostName} is live now
                </p>
                <p className="text-[11px] text-[#B8AED1] truncate">{room.title}</p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#F5C451]/15 text-[10px] font-bold text-[#F5C451] flex items-center gap-1 shrink-0">
                <Radio className="w-3 h-3" />
                Join
              </span>
            </button>
          ))}

          {/* Mutual Friends */}
          {mutualFriends.slice(0, 4).map((friend) => (
            <button
              key={`friend_${friend.uid}`}
              type="button"
              onClick={() => {
                onClose();
                onVisitProfile(friend);
              }}
              className="w-full px-5 py-3.5 flex items-center gap-3 hover:bg-white/[0.04] text-left cursor-pointer"
            >
              <AngelAvatar src={friend.avatarUrl} name={friend.displayName} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">
                  You and {friend.displayName} are Friends
                </p>
                <p className="text-[11px] text-[#9B8FC0] truncate">
                  @{friend.username} · Lv.{friend.level}
                </p>
              </div>
              <Users className="w-4 h-4 text-[#C084FC] shrink-0" />
            </button>
          ))}

          {/* CP Bond Alert */}
          {currentUser.cpPartnerId && (
            <div className="px-5 py-3.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-rose-500/15 flex items-center justify-center shrink-0">
                <Heart className="w-4 h-4 text-rose-400 fill-rose-400" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">
                  CP Bond active with {currentUser.cpPartnerName}
                </p>
                <p className="text-[11px] text-[#9B8FC0]">
                  CP Lv.{currentUser.cpLevel || 1}
                </p>
              </div>
            </div>
          )}

          {/* Trending live broadcasts if not already listed */}
          {activeLiveRooms
            .filter((r) => !followingSet.has(r.hostId))
            .map((room) => (
              <button
                key={`live_${room.id}`}
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRoom(room);
                }}
                className="w-full px-5 py-3.5 flex items-center gap-3 hover:bg-white/[0.04] text-left cursor-pointer"
              >
                <AngelAvatar src={room.hostAvatar} name={room.hostName} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate">
                    {room.type === 'party'
                      ? 'Party Room Open'
                      : room.type === 'pk'
                      ? '1v1 PK Battle Live'
                      : 'Solo Live Stage'}{' '}
                    · {room.hostName}
                  </p>
                  <p className="text-[11px] text-[#9B8FC0] truncate">{room.title}</p>
                </div>
                <Crown className="w-4 h-4 text-[#F5C451] shrink-0" />
              </button>
            ))}

          {!hasAlerts && (
            <div className="p-10 text-center space-y-2">
              <Bell className="w-8 h-8 text-[#7E72A3] mx-auto" />
              <p className="text-sm font-semibold text-white">You are all caught up</p>
              <p className="text-xs text-[#9B8FC0]">
                Live room alerts, new friends, and gift updates will appear here.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
