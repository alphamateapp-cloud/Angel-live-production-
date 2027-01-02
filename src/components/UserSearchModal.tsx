import React, { useMemo, useState } from 'react';
import { ArrowLeft, Check, Crown, Search, UserCheck, UserPlus, Video, X } from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { AngelAvatar } from './AngelAvatar';
import { StaffRoleBadges } from './VerificationBadges';
import type { PublicProfile } from '../types/angel';

interface UserSearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelectUser: (profile: PublicProfile) => void;
  mode?: 'discover' | 'reels';
  onFilterReelsByUser?: (profile: PublicProfile) => void;
}

export const UserSearchModal: React.FC<UserSearchModalProps> = ({
  open,
  onClose,
  onSelectUser,
  mode = 'discover',
  onFilterReelsByUser,
}) => {
  const { allUsers, currentUser, getFollowStatus, toggleFollow, reels } = useAngelLive();
  const [queryText, setQueryText] = useState('');

  const sortedAndFiltered = useMemo(() => {
    const q = queryText.trim().toLowerCase().replace(/^@/, '');

    const scoreUser = (u: PublicProfile): number => {
      if (!q) {
        // When browsing all users without query, surface mutual friends and highest level users cleanly
        const status = getFollowStatus(u.uid);
        return (status === 'friends' ? 30 : status === 'following' ? 15 : 0) + u.vipLevel * 2 + u.level * 0.05;
      }
      const name = u.displayName.toLowerCase();
      const uname = (u.username || '').toLowerCase();
      const id = u.angelId.toLowerCase();
      const agency = (u.agencyName || '').toLowerCase();

      if (uname === q || name === q) return 1000;
      if (uname.startsWith(q)) return 800;
      if (name.startsWith(q)) return 700;
      if (uname.includes(q)) return 500;
      if (name.includes(q)) return 400;
      if (id.includes(q)) return 250;
      if (agency.includes(q)) return 150;
      return -1;
    };

    return allUsers
      .map((user) => ({ user, score: scoreUser(user) }))
      .filter((entry) => entry.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.user);
  }, [allUsers, queryText, currentUser.followingIds]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-[#0B0814] sm:bg-black/75 sm:backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl h-full sm:h-auto sm:max-h-[86vh] flex flex-col sm:rounded-3xl bg-[#0F0B1C] sm:border sm:border-white/10 overflow-hidden"
      >
        {/* Dedicated Search Top Bar */}
        <div className="px-4 py-3.5 border-b border-white/8 flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#9B8FC0] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search users by name or @username..."
              autoFocus
              className="w-full min-h-[44px] pl-10 pr-9 rounded-xl bg-[#17112B] border border-white/10 text-sm text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]/65"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => setQueryText('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center text-[#9B8FC0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Summary Sub-bar */}
        <div className="px-4 py-2.5 text-xs text-[#9B8FC0] border-b border-white/6 flex items-center justify-between shrink-0">
          <span>
            {queryText.trim()
              ? `${sortedAndFiltered.length} matching ${sortedAndFiltered.length === 1 ? 'user' : 'users'}`
              : `All registered users · ${sortedAndFiltered.length}`}
          </span>
          <span>Follow back creates Friends</span>
        </div>

        {/* User List */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/6">
          {sortedAndFiltered.map((user) => {
            const isMe = user.uid === currentUser.uid;
            const followStatus = getFollowStatus(user.uid);
            const followsMe = Boolean(user.followingIds?.includes(currentUser.uid));
            const userReelCount = reels.filter((r) => r.authorId === user.uid).length;

            return (
              <div
                key={user.uid}
                className="px-4 py-3.5 flex items-center gap-3 hover:bg-white/[0.03] transition-colors"
              >
                {/* Left Profile Tap Zone */}
                <button
                  type="button"
                  onClick={() => {
                    onSelectUser(user);
                    onClose();
                  }}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                >
                  <AngelAvatar
                    src={user.avatarUrl}
                    name={user.displayName}
                    size="md"
                    frameId={user.activeFrameId}
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <p className="text-sm font-bold text-white truncate max-w-[160px]">
                        {user.displayName} {isMe ? '(You)' : ''}
                      </p>
                      <StaffRoleBadges
                        isAngelAdmin={user.isAngelAdmin}
                        isAngelOfficial={user.isAngelOfficial}
                        isOfficialModerator={user.isOfficialModerator}
                        compact
                      />
                      {user.vipLevel > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#F5C451] shrink-0">
                          <Crown className="w-3 h-3" />
                          VIP {user.vipLevel}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[#C8BEE3] truncate">
                      @{user.username}
                    </p>

                    <p className="text-[11px] text-[#9B8FC0] font-mono-num truncate">
                      Lv.{user.level}
                      <span aria-hidden="true"> · </span>
                      {user.vipLevel > 0 ? `VIP ${user.vipLevel}` : 'VIP 0'}
                      {!isMe && (
                        <>
                          <span aria-hidden="true"> · </span>
                          {followStatus === 'friends'
                            ? 'Mutual Friends'
                            : followStatus === 'following'
                            ? 'Following'
                            : followsMe
                            ? 'Follows you'
                            : 'Not following'}
                        </>
                      )}
                    </p>
                  </div>
                </button>

                {/* Right Action Zone */}
                <div className="flex items-center gap-2 shrink-0">
                  {mode === 'reels' && onFilterReelsByUser && userReelCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onFilterReelsByUser(user);
                        onClose();
                      }}
                      aria-label={`Watch videos by ${user.displayName}`}
                      className="min-h-[40px] px-2.5 rounded-xl bg-white/6 hover:bg-white/12 text-xs font-medium text-white flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Video className="w-3.5 h-3.5 text-[#F5C451]" />
                      <span className="font-mono-num">{userReelCount}</span>
                    </button>
                  )}

                  {!isMe && (
                    <button
                      type="button"
                      onClick={() => void toggleFollow(user.uid)}
                      aria-label={
                        followStatus === 'friends'
                          ? `Friends with ${user.displayName}`
                          : followStatus === 'following'
                          ? `Following ${user.displayName}`
                          : `Follow ${user.displayName}`
                      }
                      className={`min-h-[40px] px-3.5 rounded-xl flex items-center justify-center gap-1.5 text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                        followStatus === 'friends'
                          ? 'bg-[#9B5CFF]/25 border border-[#F5C451]/45 text-[#F5C451] hover:bg-[#9B5CFF]/35'
                          : followStatus === 'following'
                          ? 'bg-white/10 border border-white/12 text-[#E8E2F8] hover:bg-white/16'
                          : 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] hover:brightness-110'
                      }`}
                    >
                      {followStatus === 'friends' ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Friends</span>
                        </>
                      ) : followStatus === 'following' ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Following</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Follow</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {sortedAndFiltered.length === 0 && (
            <div className="py-16 px-6 text-center space-y-2">
              <Search className="w-8 h-8 text-[#7E72A3] mx-auto" />
              <p className="text-sm font-semibold text-white">No matching users found</p>
              <p className="text-xs text-[#9B8FC0]">
                Try searching by display name or @username.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
