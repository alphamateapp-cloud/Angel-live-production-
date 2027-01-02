import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Coins,
  Heart,
  Loader2,
  Lock,
  MessageCircle,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useAngelLive } from '../context/AngelLiveContext';
import { CP_COST_BESTIE, CP_COST_COUPLE, type PublicProfile } from '../types/angel';
import { AngelAvatar } from './AngelAvatar';

interface CpBondModalProps {
  open: boolean;
  profile: PublicProfile;
  isOwnProfile: boolean;
  onClose: () => void;
  onMessagePartner?: (partner: PublicProfile) => void;
}

const HighFiveIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M12 3v3" />
    <path d="M8.5 4.5 10 7" />
    <path d="M15.5 4.5 14 7" />
    <path d="M4.5 19.5 9.2 14.8a1.5 1.5 0 0 0 0-2.1l-.4-.4a1.5 1.5 0 0 1 0-2.1l1.2-1.2a1.2 1.2 0 0 1 1.7 0l.3.3" />
    <path d="M19.5 19.5 14.8 14.8a1.5 1.5 0 0 1 0-2.1l.4-.4a1.5 1.5 0 0 0 0-2.1L14 9a1.2 1.2 0 0 0-1.7 0l-.3.3" />
    <path d="M9.5 13.5 12 11l2.5 2.5" />
  </svg>
);

export const CpBondModal: React.FC<CpBondModalProps> = ({
  open,
  profile,
  isOwnProfile,
  onClose,
  onMessagePartner,
}) => {
  const {
    currentUser,
    privateUser,
    allUsers,
    incomingCpRequests,
    outgoingCpRequests,
    sendCpRequest,
    acceptCpRequest,
    rejectCpRequest,
    cancelCpRequest,
    breakCpBond,
  } = useAngelLive();

  const [selectedBondType, setSelectedBondType] = useState<'couple' | 'bestie'>(
    profile.cpBondType === 'bestie' ? 'bestie' : 'couple'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmBreak, setConfirmBreak] = useState(false);
  const [fetchedPartner, setFetchedPartner] = useState<PublicProfile | null>(null);

  const partnerFromList = useMemo(
    () => allUsers.find((u) => u.uid === profile.cpPartnerId) || null,
    [allUsers, profile.cpPartnerId]
  );

  useEffect(() => {
    const uid = profile.cpPartnerId;
    if (!uid || partnerFromList) {
      setFetchedPartner(null);
      return;
    }
    let cancelled = false;
    void getDoc(doc(db, 'public_profiles', uid))
      .then((snap) => {
        if (!cancelled && snap.exists()) {
          setFetchedPartner(snap.data() as PublicProfile);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [profile.cpPartnerId, partnerFromList]);

  const partnerUser = partnerFromList || fetchedPartner;
  const selectedCostCoins = selectedBondType === 'bestie' ? CP_COST_BESTIE : CP_COST_COUPLE;
  const hasEnoughCoins = privateUser.coins >= selectedCostCoins;

  const cpMessagesCount = Math.max(0, profile.cpMessagesCount || 0);
  const cpLevel = profile.cpPartnerId
    ? Math.max(1, profile.cpLevel || 1, 1 + Math.floor(cpMessagesCount / 100))
    : 0;
  const msgsInCurrentLevel = cpMessagesCount % 100;
  const msgsRemaining = 100 - msgsInCurrentLevel;
  const progressPercent = profile.cpPartnerId
    ? cpLevel >= 99
      ? 100
      : Math.min(100, Math.round((msgsInCurrentLevel / 100) * 100))
    : 0;

  const candidateUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (u.uid === currentUser.uid) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.angelId.toLowerCase().includes(q)
      );
    });
  }, [allUsers, currentUser.uid, searchQuery]);

  if (!open) return null;

  const isBestie = profile.cpBondType === 'bestie';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/12 overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              {isBestie ? (
                <HighFiveIcon className="w-4 h-4 text-[#F5C451]" />
              ) : (
                <Heart className="w-4 h-4 text-rose-400 fill-rose-400" />
              )}
              <span>CP Bond &amp; Level System</span>
            </h3>
            <p className="text-[11px] text-[#9B8FC0]">
              Every 100 inbox messages together = +1 CP Level
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CP modal"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#B8AED1] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Active CP Bond & Chat Level Card */}
          {profile.cpPartnerId ? (
            <div className="rounded-2xl bg-gradient-to-br from-[#2B1545] via-[#1B1134] to-[#120B22] border border-rose-400/30 p-4 space-y-4">
              <div className="flex items-center justify-center gap-3">
                <div className="flex flex-col items-center">
                  <AngelAvatar
                    src={profile.avatarUrl}
                    name={profile.displayName}
                    size="md"
                    frameId={profile.activeFrameId}
                  />
                  <p className="mt-1.5 text-xs font-bold text-white max-w-[92px] truncate">
                    {profile.displayName}
                  </p>
                </div>

                <div className="flex flex-col items-center">
                  <span
                    className={`w-9 h-9 rounded-full flex items-center justify-center border-2 border-[#120B22] shadow-lg ${
                      isBestie
                        ? 'bg-gradient-to-tr from-[#7C3AED] to-[#F5C451] text-white'
                        : 'bg-gradient-to-tr from-rose-500 to-[#F5C451] text-white'
                    }`}
                  >
                    {isBestie ? (
                      <HighFiveIcon className="w-4 h-4" />
                    ) : (
                      <Heart className="w-4 h-4 fill-white" />
                    )}
                  </span>
                  <span className="mt-1 px-2 py-0.5 rounded-full bg-[#F5C451]/15 border border-[#F5C451]/45 text-[10px] font-extrabold text-[#F5C451]">
                    CP Lv.{cpLevel}
                  </span>
                  <span className="text-[9px] font-semibold text-[#C8BEE3] uppercase mt-0.5">
                    {isBestie ? 'Friends' : 'Couple'}
                  </span>
                </div>

                <div className="flex flex-col items-center">
                  <AngelAvatar
                    src={partnerUser?.avatarUrl || profile.cpPartnerAvatar}
                    name={partnerUser?.displayName || profile.cpPartnerName}
                    size="md"
                    frameId={partnerUser?.activeFrameId}
                  />
                  <p className="mt-1.5 text-xs font-bold text-[#E9D5FF] max-w-[92px] truncate">
                    {partnerUser?.displayName || profile.cpPartnerName}
                  </p>
                </div>
              </div>

              {/* Inbox Chat Level Progress */}
              <div className="rounded-xl bg-black/25 border border-white/8 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#C8BEE3] font-semibold flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#F5C451]" />
                    Inbox Chat Bond Progress
                  </span>
                  <span className="font-mono-num font-bold text-[#F5C451]">
                    {cpLevel >= 99 ? 'MAX LEVEL' : `${msgsInCurrentLevel} / 100 msgs`}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    style={{ width: `${Math.max(progressPercent, cpMessagesCount > 0 ? 4 : 0)}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${
                      isBestie
                        ? 'bg-gradient-to-r from-[#9B5CFF] to-[#F5C451]'
                        : 'bg-gradient-to-r from-rose-500 to-[#F5C451]'
                    }`}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#9B8FC0]">
                  <span>Total Messages: {cpMessagesCount.toLocaleString()}</span>
                  <span>
                    {cpLevel >= 99
                      ? 'CP Lv.99 Master'
                      : `${msgsRemaining} more msgs to CP Lv.${cpLevel + 1}`}
                  </span>
                </div>
              </div>

              {isOwnProfile && (
                <div className="flex items-center gap-2">
                  {partnerUser && onMessagePartner && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onMessagePartner(partnerUser);
                      }}
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-gradient-to-r from-[#9B5CFF] to-[#7C3AED] hover:brightness-110 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Chat to Level Up
                    </button>
                  )}

                  {!confirmBreak ? (
                    <button
                      type="button"
                      onClick={() => setConfirmBreak(true)}
                      className="min-h-[40px] px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-xs font-bold text-rose-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Break CP
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === 'break'}
                      onClick={async () => {
                        setBusyId('break');
                        await breakCpBond();
                        setBusyId(null);
                        setConfirmBreak(false);
                      }}
                      className="min-h-[40px] px-3 rounded-xl bg-rose-600 text-xs font-bold text-white flex items-center justify-center gap-1 cursor-pointer"
                    >
                      {busyId === 'break' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        'Confirm End'
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 text-center space-y-1.5">
              <p className="text-sm font-bold text-white">No Active CP Bond Yet</p>
              <p className="text-xs text-[#9B8FC0] leading-relaxed">
                {isOwnProfile
                  ? 'Send a CP request below. Once they accept, both of your DPs link together and every 100 inbox messages increases your CP Level!'
                  : `${profile.displayName} has not linked a CP partner yet.`}
              </p>
            </div>
          )}

          {/* Own Profile: Incoming Pending Requests */}
          {isOwnProfile && incomingCpRequests.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#F5C451] flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-400" />
                Incoming CP Requests ({incomingCpRequests.length})
              </p>
              <div className="space-y-2">
                {incomingCpRequests.map((req) => {
                  const sender = allUsers.find((u) => u.uid === req.fromUid);
                  return (
                    <div
                      key={req.id}
                      className="rounded-2xl bg-rose-500/10 border border-rose-400/30 p-3 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AngelAvatar
                          src={sender?.avatarUrl || req.fromAvatar}
                          name={sender?.displayName || req.fromName}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            {sender?.displayName || req.fromName}
                          </p>
                          <p className="text-[11px] text-rose-200">
                            Requested {req.bondType === 'bestie' ? 'Friends' : 'Couple'} CP
                            {typeof req.costCoins === 'number' && req.costCoins > 0
                              ? ` · ${req.costCoins.toLocaleString()} Coins`
                              : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={Boolean(busyId)}
                          onClick={async () => {
                            setBusyId(req.id);
                            await acceptCpRequest(req);
                            setBusyId(null);
                          }}
                          className="min-h-[34px] px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-400 text-[#052414] text-xs font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          {busyId === req.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              Accept
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyId)}
                          onClick={async () => {
                            setBusyId(`rej_${req.id}`);
                            await rejectCpRequest(req);
                            setBusyId(null);
                          }}
                          className="min-h-[34px] px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#D6CEEA] cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Own Profile: Outgoing Pending Requests */}
          {isOwnProfile && outgoingCpRequests.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#C8BEE3] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#C084FC]" />
                Sent Requests ({outgoingCpRequests.length})
              </p>
              <div className="space-y-2">
                {outgoingCpRequests.map((req) => {
                  const target = allUsers.find((u) => u.uid === req.toUid);
                  return (
                    <div
                      key={req.id}
                      className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AngelAvatar
                          src={target?.avatarUrl || req.toAvatar}
                          name={target?.displayName || req.toName}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            {target?.displayName || req.toName}
                          </p>
                          <p className="text-[11px] text-[#9B8FC0]">
                            Pending {req.bondType === 'bestie' ? 'Friends' : 'Couple'}
                            {typeof req.costCoins === 'number' && req.costCoins > 0
                              ? ` · ${req.costCoins.toLocaleString()} Coins reserved`
                              : ''}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(busyId)}
                        onClick={async () => {
                          setBusyId(`can_${req.id}`);
                          await cancelCpRequest(req);
                          setBusyId(null);
                        }}
                        className="min-h-[32px] px-2.5 rounded-xl bg-white/8 hover:bg-white/15 text-[11px] font-semibold text-rose-200 cursor-pointer shrink-0"
                      >
                        Cancel &amp; Refund
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Send New CP Request (Own profile when no active CP bond) */}
          {isOwnProfile && !profile.cpPartnerId && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-white">Send CP Partner Request</p>
                <span className="text-[11px] font-mono-num font-bold text-[#F5C451] flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5" />
                  {privateUser.coins.toLocaleString()} Coins
                </span>
              </div>

              {/* Bond Type Selector with Pricing */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedBondType('couple')}
                  className={`min-h-[60px] rounded-2xl p-2.5 border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                    selectedBondType === 'couple'
                      ? 'bg-rose-500/18 border-rose-400 text-rose-100'
                      : 'bg-[#0D0918] border-white/10 text-[#B8AED1] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <Heart className="w-4 h-4 text-rose-400 fill-rose-400" />
                    Couple (GF/BF)
                  </span>
                  <span className="text-[11px] font-mono-num font-extrabold text-[#F5C451]">
                    {CP_COST_COUPLE.toLocaleString()} Coins
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBondType('bestie')}
                  className={`min-h-[60px] rounded-2xl p-2.5 border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                    selectedBondType === 'bestie'
                      ? 'bg-[#9B5CFF]/22 border-[#C084FC] text-[#E9D5FF]'
                      : 'bg-[#0D0918] border-white/10 text-[#B8AED1] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <HighFiveIcon className="w-4 h-4 text-[#F5C451]" />
                    Friends CP
                  </span>
                  <span className="text-[11px] font-mono-num font-extrabold text-[#F5C451]">
                    {CP_COST_BESTIE.toLocaleString()} Coins
                  </span>
                </button>
              </div>

              <p className="text-[11px] text-[#9B8FC0] leading-relaxed">
                Sender pays <span className="text-[#F5C451] font-bold">{selectedCostCoins.toLocaleString()} Coins</span> when accepted. Auto-refunded in full if declined or cancelled.
              </p>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8E82AD] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search user by name, @username, or ID..."
                  className="w-full rounded-xl bg-[#0D0918] border border-white/12 pl-9 pr-3 py-2 text-xs text-white placeholder:text-[#7E739C] focus:outline-none focus:border-[#C084FC]"
                />
              </div>

              <div className="divide-y divide-white/6 rounded-2xl bg-[#0D0918] border border-white/8 overflow-hidden max-h-60 overflow-y-auto">
                {candidateUsers.map((u) => {
                  const alreadyPending = outgoingCpRequests.some((r) => r.toUid === u.uid);
                  const hasPartner = Boolean(u.cpPartnerId);
                  return (
                    <div
                      key={u.uid}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-2.5 ${
                        hasPartner ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AngelAvatar src={u.avatarUrl} name={u.displayName} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {u.displayName}
                          </p>
                          <p className="text-[11px] text-[#9B8FC0] truncate">
                            @{u.username} · Lv.{u.level}
                            {hasPartner ? ' · Already in CP' : ''}
                          </p>
                        </div>
                      </div>
                      {hasPartner ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-200/85 px-2.5 py-1 rounded-lg bg-rose-500/12 border border-rose-400/25 shrink-0">
                          <Lock className="w-3 h-3" />
                          Unavailable
                        </span>
                      ) : alreadyPending ? (
                        <span className="text-[10px] font-bold text-[#F5C451] px-2.5 py-1 rounded-lg bg-[#F5C451]/12 border border-[#F5C451]/30 shrink-0">
                          Requested
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(busyId) || !hasEnoughCoins}
                          onClick={async () => {
                            setBusyId(`send_${u.uid}`);
                            await sendCpRequest(u, selectedBondType);
                            setBusyId(null);
                          }}
                          className="min-h-[32px] px-3 rounded-xl bg-gradient-to-r from-rose-500 to-[#F5C451] text-[#140B24] text-[11px] font-extrabold flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {busyId === `send_${u.uid}` ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <>
                              <Send className="w-3 h-3" />
                              {hasEnoughCoins ? 'Request' : 'Low Coins'}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
                {candidateUsers.length === 0 && (
                  <div className="p-6 text-center text-xs text-[#9B8FC0]">
                    No users found matching your search.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Visiting another user's profile: quick Send CP Request button if neither has a CP */}
          {!isOwnProfile && !profile.cpPartnerId && !currentUser.cpPartnerId && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedBondType('couple')}
                  className={`min-h-[54px] rounded-xl p-2 border flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                    selectedBondType === 'couple'
                      ? 'bg-rose-500/18 border-rose-400 text-rose-100'
                      : 'bg-[#0D0918] border-white/10 text-[#B8AED1]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-400" />
                    Couple (GF/BF)
                  </span>
                  <span className="text-[10px] font-mono-num font-extrabold text-[#F5C451]">
                    {CP_COST_COUPLE.toLocaleString()} Coins
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBondType('bestie')}
                  className={`min-h-[54px] rounded-xl p-2 border flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                    selectedBondType === 'bestie'
                      ? 'bg-[#9B5CFF]/22 border-[#C084FC] text-[#E9D5FF]'
                      : 'bg-[#0D0918] border-white/10 text-[#B8AED1]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <HighFiveIcon className="w-3.5 h-3.5 text-[#F5C451]" />
                    Friends CP
                  </span>
                  <span className="text-[10px] font-mono-num font-extrabold text-[#F5C451]">
                    {CP_COST_BESTIE.toLocaleString()} Coins
                  </span>
                </button>
              </div>
              <button
                type="button"
                disabled={Boolean(busyId) || !hasEnoughCoins}
                onClick={async () => {
                  setBusyId('visit_send');
                  await sendCpRequest(profile, selectedBondType);
                  setBusyId(null);
                }}
                className="w-full min-h-[44px] rounded-2xl bg-gradient-to-r from-rose-500 via-pink-500 to-[#F5C451] text-[#140B24] text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busyId === 'visit_send' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : hasEnoughCoins ? (
                  <>
                    <Send className="w-4 h-4" />
                    Send {selectedBondType === 'bestie' ? 'Friends' : 'Couple'} CP ({selectedCostCoins.toLocaleString()} Coins)
                  </>
                ) : (
                  <>
                    <Coins className="w-4 h-4" />
                    Need {selectedCostCoins.toLocaleString()} Coins (You have {privateUser.coins.toLocaleString()})
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
