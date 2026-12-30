import React, { useEffect, useState } from 'react';
import { Clock, Eye, Radio, RefreshCw, UserPlus, X } from 'lucide-react';
import { AngelAvatar } from './AngelAvatar';
import { formatCompactNumber } from '../data/angelCatalog';
import {
  realtimeSocket,
  type WsCoHostInvite,
  type WsEligibleCoHost,
} from '../services/realtimeSocket';

interface CoHostInviteModalProps {
  open: boolean;
  onClose: () => void;
  eligibleHosts: WsEligibleCoHost[];
  outgoingInvite: WsCoHostInvite | null;
  onInviteHost: (targetRoomId: string) => void;
  onCancelInvite: (inviteId: string) => void;
  onRefreshList: () => void;
}

export const CoHostInviteModal: React.FC<CoHostInviteModalProps> = ({
  open,
  onClose,
  eligibleHosts,
  outgoingInvite,
  onInviteHost,
  onCancelInvite,
  onRefreshList,
}) => {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!open) return;
    onRefreshList();
    const poll = window.setInterval(() => {
      onRefreshList();
    }, 4000);
    return () => window.clearInterval(poll);
  }, [open, onRefreshList]);

  useEffect(() => {
    if (!outgoingInvite) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(
        0,
        Math.ceil((outgoingInvite.expiresAt - realtimeSocket.getServerNow()) / 1000)
      );
      setSecondsLeft(rem);
    };
    tick();
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [outgoingInvite]);

  if (!open) return null;

  const handleManualRefresh = () => {
    setRefreshing(true);
    onRefreshList();
    window.setTimeout(() => setRefreshing(false), 500);
  };

  return (
    <div
      className="fixed inset-0 z-[78] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[80dvh] rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-[#F5C451]/25 flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#D99B26]/25 to-[#9B5CFF]/35 border border-[#F5C451]/50 flex items-center justify-center text-[#F5C451] shrink-0">
              <UserPlus className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm font-bold text-white truncate">
                Invite Solo Co-Host (1v1)
              </h3>
              <p className="text-[10px] text-[#9B8FC0]">
                Only active Solo Live hosts available right now
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleManualRefresh}
              aria-label="Refresh Solo Live hosts"
              className="w-8 h-8 rounded-xl bg-white/8 hover:bg-white/15 text-[#F5C451] flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Co-Host invite modal"
              className="w-8 h-8 rounded-xl bg-white/8 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Active Outgoing Invite 30s Countdown Banner */}
        {outgoingInvite && (
          <div className="px-4 pt-3">
            <div className="rounded-2xl bg-gradient-to-r from-[#D99B26]/20 via-[#1E143A] to-[#9B5CFF]/25 border border-[#F5C451]/50 p-3 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <AngelAvatar
                  src={outgoingInvite.toAvatar}
                  name={outgoingInvite.toName || 'Host'}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">
                    Inviting {outgoingInvite.toName || 'Solo Host'}...
                  </p>
                  <p className="text-[10px] text-[#F5C451] font-mono-num flex items-center gap-1 mt-0.5">
                    <Clock className="w-3 h-3" />
                    Waiting for response ({secondsLeft}s)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onCancelInvite(outgoingInvite.id)}
                className="px-3 py-1.5 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/45 text-rose-100 text-[11px] font-bold cursor-pointer shrink-0"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Active Solo Hosts List */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
          {eligibleHosts.length === 0 ? (
            <div className="rounded-2xl bg-[#0D0918] border border-white/8 p-7 text-center space-y-2">
              <Radio className="w-8 h-8 text-[#F5C451]/80 mx-auto" />
              <p className="text-xs font-bold text-white">No Solo Live hosts available right now</p>
              <p className="text-[11px] text-[#9B8FC0] leading-relaxed">
                Only active Solo Live broadcasters who are not in a Party, 1v1 Co-Host, or PK
                battle appear here.
              </p>
            </div>
          ) : (
            eligibleHosts.map((host) => {
              const isInvitingThis = outgoingInvite?.toRoomId === host.roomId;
              const disabled = Boolean(outgoingInvite);
              return (
                <div
                  key={host.roomId}
                  className="rounded-2xl bg-[#0D0918] border border-white/10 hover:border-[#F5C451]/35 p-2.5 flex items-center justify-between gap-2.5 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AngelAvatar src={host.hostAvatar} name={host.hostName} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-bold text-white truncate">{host.hostName}</p>
                        <span className="px-1.5 py-[1px] rounded bg-[#9B5CFF]/30 text-[#E5D4FF] text-[9px] font-bold font-mono-num shrink-0">
                          Lv.{host.hostLevel}
                        </span>
                      </div>
                      <p className="text-[10px] text-[#9B8FC0] truncate">{host.title}</p>
                      <div className="flex items-center gap-2 mt-0.5 text-[9px] text-[#D7CEF0] font-mono-num">
                        <span className="inline-flex items-center gap-0.5 text-[#F5C451]">
                          <Radio className="w-2.5 h-2.5" />
                          Solo Live
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Eye className="w-2.5 h-2.5 text-[#C084FC]" />
                          {formatCompactNumber(host.viewerCount)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onInviteHost(host.roomId)}
                    className={`min-h-[34px] px-3.5 rounded-xl text-[11px] font-extrabold shrink-0 transition-all ${
                      isInvitingThis
                        ? 'bg-[#9B5CFF]/35 border border-[#C084FC]/60 text-white font-mono-num'
                        : disabled
                        ? 'bg-white/8 text-white/40 cursor-not-allowed'
                        : 'bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] hover:brightness-110 active:scale-95 cursor-pointer shadow'
                    }`}
                  >
                    {isInvitingThis ? `Sent (${secondsLeft}s)` : 'Invite'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
