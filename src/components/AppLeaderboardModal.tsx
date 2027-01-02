import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Building2, Crown, Flame, Gift, Radio, Trophy, Users, X } from 'lucide-react';
import { formatCompactNumber } from '../data/angelCatalog';
import { AngelAvatar } from './AngelAvatar';
import { StaffRoleBadges } from './VerificationBadges';
import type { Agency, LiveRoom, PublicProfile, RoomContributor } from '../types/angel';

export type LeaderboardInitialTab = 'contributors' | 'creators' | 'rooms' | 'agencies';

interface AppLeaderboardModalProps {
  open: boolean;
  initialTab?: LeaderboardInitialTab;
  onClose: () => void;
  roomContributors: RoomContributor[];
  allUsers: PublicProfile[];
  rooms: LiveRoom[];
  agencies: Agency[];
  onVisitProfile?: (profile: PublicProfile) => void;
}

const RANK_BADGE = [
  'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]',
  'bg-gradient-to-r from-slate-300 to-slate-100 text-[#140D04]',
  'bg-gradient-to-r from-amber-700 to-amber-500 text-white',
];

export const AppLeaderboardModal: React.FC<AppLeaderboardModalProps> = ({
  open,
  initialTab = 'creators',
  onClose,
  roomContributors,
  allUsers,
  rooms,
  agencies,
  onVisitProfile,
}) => {
  const [tab, setTab] = useState<LeaderboardInitialTab>(initialTab);

  React.useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  const rankedCreators = useMemo(() => {
    return [...allUsers]
      .sort((a, b) => {
        if (b.charmPoints !== a.charmPoints) return b.charmPoints - a.charmPoints;
        if (b.level !== a.level) return b.level - a.level;
        return b.followersCount - a.followersCount;
      })
      .slice(0, 25);
  }, [allUsers]);

  const rankedRooms = useMemo(() => {
    return rooms
      .filter((r) => r.status === 'live')
      .map((r) => {
        const roomGifts = (r.contributors || []).reduce((sum, c) => sum + (c.totalCoins || 0), 0);
        return { room: r, roomGifts };
      })
      .sort((a, b) => {
        if (b.roomGifts !== a.roomGifts) return b.roomGifts - a.roomGifts;
        return b.room.viewerCount - a.room.viewerCount;
      })
      .slice(0, 20);
  }, [rooms]);

  const rankedAgencies = useMemo(() => {
    return [...agencies]
      .sort((a, b) => {
        if (b.monthlyCharm !== a.monthlyCharm) return b.monthlyCharm - a.monthlyCharm;
        return b.membersCount - a.membersCount;
      })
      .slice(0, 20);
  }, [agencies]);

  if (!open) return null;

  const getInitials = (name: string) =>
    name
      .split(' ')
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'A';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 70, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 70, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[86vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#140E24] border border-[#F5C451]/25 overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-[#221540] via-[#191030] to-[#26163B] border-b border-white/10 space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#D99B26] to-[#F5C451] text-[#140D04] flex items-center justify-center shadow-[0_0_20px_rgba(245,196,81,0.35)]">
                <Trophy className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-white">
                  Angel Live Ranking
                </h3>
                <p className="text-[11px] text-[#C8BEE3]">
                  Overall App Leaderboard &amp; Room Contributors
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close ranking leaderboard"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#D7CEF0] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Tabs */}
          <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#0C0818] border border-white/10">
            {[
              { id: 'contributors' as const, label: 'Room Top', icon: Gift },
              { id: 'creators' as const, label: 'Charm', icon: Flame },
              { id: 'rooms' as const, label: 'Rooms', icon: Radio },
              { id: 'agencies' as const, label: 'Agencies', icon: Building2 },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`min-h-[36px] px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                      : 'text-[#B8AED1] hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {tab === 'contributors' && (
            <>
              {roomContributors.length === 0 ? (
                <div className="rounded-2xl bg-[#1A132F] border border-white/8 p-8 text-center space-y-2">
                  <Crown className="w-9 h-9 text-[#F5C451] mx-auto" />
                  <p className="text-sm font-bold text-white">No Contributors Yet</p>
                  <p className="text-xs text-[#9B8FC0]">
                    Send the first gift in this Party Room to claim the #1 Top Contributor spot.
                  </p>
                </div>
              ) : (
                roomContributors.map((c, idx) => {
                  const matchedProfile = allUsers.find((u) => u.uid === c.uid);
                  return (
                    <button
                      key={c.uid}
                      type="button"
                      onClick={() => {
                        if (matchedProfile && onVisitProfile) {
                          onClose();
                          onVisitProfile(matchedProfile);
                        }
                      }}
                      className="w-full rounded-2xl bg-[#1B1330] hover:bg-[#23193D] border border-white/8 p-3 flex items-center gap-3 text-left transition-colors cursor-pointer"
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold font-mono-num shrink-0 ${
                          RANK_BADGE[idx] || 'bg-white/10 text-[#C8BEE3]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      {c.avatarUrl ? (
                        <img
                          src={c.avatarUrl}
                          alt={c.displayName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover border border-[#F5C451]/45 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-[#291D48] border border-[#F5C451]/45 flex items-center justify-center text-xs font-bold text-[#F5C451] shrink-0">
                          {getInitials(c.displayName)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-sm font-bold text-white truncate max-w-[150px]">
                            {c.displayName}
                          </p>
                          {matchedProfile && (
                            <StaffRoleBadges
                              isAngelAdmin={matchedProfile.isAngelAdmin}
                              isAngelOfficial={matchedProfile.isAngelOfficial}
                              isOfficialModerator={matchedProfile.isOfficialModerator}
                              compact
                            />
                          )}
                        </div>
                        <p className="text-[11px] text-[#9B8FC0]">
                          {idx === 0
                            ? 'Top #1 Party Supporter'
                            : idx === 1
                            ? 'Top #2 Party Supporter'
                            : idx === 2
                            ? 'Top #3 Party Supporter'
                            : 'Party Contributor'}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-bold font-mono-num text-[#F5C451] flex items-center justify-end gap-1">
                          <Gift className="w-3.5 h-3.5" />
                          {formatCompactNumber(c.totalCoins)}
                        </p>
                        <p className="text-[10px] text-[#9B8FC0]">Coins</p>
                      </div>
                    </button>
                  );
                })
              )}
            </>
          )}

          {tab === 'creators' && (
            <>
              {rankedCreators.length === 0 ? (
                <div className="rounded-2xl bg-[#1A132F] border border-white/8 p-8 text-center">
                  <p className="text-sm text-[#9B8FC0]">No ranked creators yet.</p>
                </div>
              ) : (
                rankedCreators.map((u, idx) => (
                  <button
                    key={u.uid}
                    type="button"
                    onClick={() => {
                      if (onVisitProfile) {
                        onClose();
                        onVisitProfile(u);
                      }
                    }}
                    className="w-full rounded-2xl bg-[#1B1330] hover:bg-[#23193D] border border-white/8 p-3 flex items-center gap-3 text-left transition-colors cursor-pointer"
                  >
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold font-mono-num shrink-0 ${
                        RANK_BADGE[idx] || 'bg-white/10 text-[#C8BEE3]'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <AngelAvatar
                      src={u.avatarUrl}
                      name={u.displayName}
                      size="sm"
                      frameId={u.activeFrameId}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-sm font-bold text-white truncate max-w-[150px]">
                          {u.displayName}
                        </p>
                        <StaffRoleBadges
                          isAngelAdmin={u.isAngelAdmin}
                          isAngelOfficial={u.isAngelOfficial}
                          isOfficialModerator={u.isOfficialModerator}
                          compact
                        />
                      </div>
                      <p className="text-[11px] text-[#B8AED1] font-mono-num">
                        Lv.{u.level} · VIP {u.vipLevel}
                        {u.agencyName ? ` · ${u.agencyName}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold font-mono-num text-[#F5C451] flex items-center justify-end gap-1">
                        <Flame className="w-3.5 h-3.5" />
                        {formatCompactNumber(u.charmPoints)}
                      </p>
                      <p className="text-[10px] text-[#9B8FC0]">Charm</p>
                    </div>
                  </button>
                ))
              )}
            </>
          )}

          {tab === 'rooms' && (
            <>
              {rankedRooms.length === 0 ? (
                <div className="rounded-2xl bg-[#1A132F] border border-white/8 p-8 text-center">
                  <p className="text-sm text-[#9B8FC0]">No active rooms ranked right now.</p>
                </div>
              ) : (
                rankedRooms.map(({ room, roomGifts }, idx) => (
                  <div
                    key={room.id}
                    className="rounded-2xl bg-[#1B1330] border border-white/8 p-3 flex items-center gap-3"
                  >
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold font-mono-num shrink-0 ${
                        RANK_BADGE[idx] || 'bg-white/10 text-[#C8BEE3]'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <img
                      src={room.coverUrl || room.hostAvatar}
                      alt={room.title}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-xl object-cover border border-white/15 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-white truncate">{room.title}</p>
                      <p className="text-[11px] text-[#B8AED1] truncate">
                        Host: {room.hostName} · {room.viewerCount} Viewers
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold font-mono-num text-[#F5C451]">
                        {formatCompactNumber(roomGifts)}
                      </p>
                      <p className="text-[10px] text-[#9B8FC0]">Room Gifts</p>
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {tab === 'agencies' && (
            <>
              {rankedAgencies.length === 0 ? (
                <div className="rounded-2xl bg-[#1A132F] border border-white/8 p-8 text-center">
                  <p className="text-sm text-[#9B8FC0]">No talent agencies created yet.</p>
                </div>
              ) : (
                rankedAgencies.map((ag, idx) => (
                  <div
                    key={ag.id}
                    className="rounded-2xl bg-[#1B1330] border border-white/8 p-3 flex items-center gap-3"
                  >
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold font-mono-num shrink-0 ${
                        RANK_BADGE[idx] || 'bg-white/10 text-[#C8BEE3]'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#7C3AED] to-[#F5C451] flex items-center justify-center text-white shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-white truncate">{ag.name}</p>
                      <p className="text-[11px] text-[#B8AED1] flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        {ag.membersCount} Members · Owner: {ag.ownerName}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold font-mono-num text-[#F5C451]">
                        {formatCompactNumber(ag.monthlyCharm)}
                      </p>
                      <p className="text-[10px] text-[#9B8FC0]">Charm</p>
                    </div>
                  </div>
                ))
              )}
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
};
