import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  LogOut,
  Mail,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { toDisplayEmail } from '../firebase';
import { AngelAvatar } from './AngelAvatar';

function formatRemainingGrace(scheduledIso: string): {
  expired: boolean;
  label: string;
  targetDateLabel: string;
} {
  const scheduledMs = Date.parse(scheduledIso);
  if (!Number.isFinite(scheduledMs)) {
    return {
      expired: false,
      label: '15 days remaining',
      targetDateLabel: '15 days from deactivation',
    };
  }
  const diffMs = scheduledMs - Date.now();
  const targetDateLabel = new Date(scheduledMs).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  if (diffMs <= 0) {
    return { expired: true, label: '0d 0h remaining', targetDateLabel };
  }
  const totalHours = Math.ceil(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return {
    expired: false,
    label: `${days}d ${hours}h remaining`,
    targetDateLabel,
  };
}

export const DeactivatedAccountGate: React.FC = () => {
  const {
    firebaseUser,
    currentUser,
    privateUser,
    savedAccounts,
    activeAccountSlot,
    switchAccountSlot,
    sendAccountRecoveryCode,
    verifyAndRecoverAccount,
    finalizeExpiredDeletion,
    logout,
  } = useAngelLive();

  const [code, setCode] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [deliveryInfo, setDeliveryInfo] = useState<{
    deliveryMode: 'email' | 'preview';
    email: string;
    previewCode?: string;
  } | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const autoFinalizedRef = useRef(false);

  const scheduledFor =
    privateUser.deletionScheduledFor || currentUser.deletionScheduledFor || '';
  const grace = formatRemainingGrace(scheduledFor);
  const isExpired = currentUser.accountStatus === 'deleted' || (Boolean(scheduledFor) && grace.expired);
  const accountEmail = toDisplayEmail(privateUser.email || firebaseUser?.email);
  const otherAccounts = savedAccounts.filter((slot) => slot.slotIndex !== activeAccountSlot);

  useEffect(() => {
    if (!isExpired || autoFinalizedRef.current) return;
    autoFinalizedRef.current = true;
    setFinalizing(true);
    void finalizeExpiredDeletion().finally(() => setFinalizing(false));
  }, [isExpired, finalizeExpiredDeletion]);

  const handleSendCode = async () => {
    setStatusError(null);
    setSendingCode(true);
    try {
      const res = await sendAccountRecoveryCode();
      setDeliveryInfo(res);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not send recovery code.');
    } finally {
      setSendingCode(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError(null);
    const cleaned = code.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      setStatusError('Please enter the 6-digit verification code.');
      return;
    }
    setVerifying(true);
    try {
      const ok = await verifyAndRecoverAccount(cleaned);
      if (!ok) {
        setStatusError('Invalid or expired verification code. Please request a new code.');
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not verify recovery code.');
    } finally {
      setVerifying(false);
    }
  };

  if (isExpired) {
    return (
      <div className="min-h-screen bg-[#0B0814] text-white flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-3xl bg-[#151024] border border-rose-500/40 p-6 text-center space-y-4 shadow-2xl">
          <span className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-300">
            <Trash2 className="w-7 h-7" />
          </span>
          <h1 className="font-display text-xl font-bold text-white">
            15-Day Recovery Period Expired
          </h1>
          <p className="text-xs text-[#C8BEE3] leading-relaxed">
            The 15-day grace period for this account has ended, so your account is being permanently
            deleted.
          </p>
          <button
            type="button"
            disabled={finalizing}
            onClick={() => {
              setFinalizing(true);
              void finalizeExpiredDeletion().finally(() => setFinalizing(false));
            }}
            className="w-full min-h-[46px] rounded-xl bg-rose-600/25 hover:bg-rose-600/35 border border-rose-500/45 text-rose-100 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <LogOut className="w-4 h-4" />
            {finalizing ? 'Finalizing Permanent Deletion...' : 'Finish Deletion & Sign Out'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0814] text-white flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-3xl bg-[#151024] border border-amber-400/35 p-6 space-y-5 shadow-2xl">
        <div className="text-center space-y-2.5">
          <span className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
            <Clock className="w-7 h-7" />
          </span>
          <h1 className="font-display text-xl font-bold text-white">Account Deactivated</h1>
          <p className="text-xs text-[#C8BEE3] leading-relaxed">
            Your account <span className="text-white font-semibold">@{currentUser.username}</span>{' '}
            is hidden and scheduled for permanent deletion on{' '}
            <span className="text-[#F5C451] font-bold">{grace.targetDateLabel}</span>.
          </p>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-400/30 text-[11px] font-bold text-amber-200 font-mono-num">
            <Clock className="w-3.5 h-3.5" />
            {grace.label} to recover
          </div>
        </div>

        {/* Step 1: Send Email Verification Code */}
        <div className="rounded-2xl bg-[#0D0918] border border-white/10 p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <Mail className="w-4 h-4 text-[#F5C451] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">Recover via Email Code</p>
              <p className="text-[11px] text-[#9B8FC0] break-all">
                Send a 6-digit recovery code to{' '}
                <span className="text-[#E8E1FA] font-semibold">
                  {accountEmail || 'your account email'}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={sendingCode}
            onClick={() => void handleSendCode()}
            className="w-full min-h-[42px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-[#F5C451] transition cursor-pointer disabled:opacity-60"
          >
            {sendingCode
              ? 'Sending Recovery Code...'
              : deliveryInfo
              ? 'Resend 6-Digit Code'
              : 'Send Verification Code to Email'}
          </button>

          {deliveryInfo && (
            <div
              className={`rounded-xl p-3 text-xs space-y-1.5 border ${
                deliveryInfo.deliveryMode === 'email'
                  ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
                  : 'bg-[#22173B] border-[#F5C451]/40 text-[#F7E5B2]'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {deliveryInfo.deliveryMode === 'email'
                    ? `Code sent to ${deliveryInfo.email}`
                    : 'Recovery Code Generated'}
                </span>
              </div>
              {deliveryInfo.deliveryMode === 'preview' && deliveryInfo.previewCode && (
                <div className="pt-1 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#C8BEE3]">Verification code:</span>
                  <span className="font-mono-num text-base font-extrabold tracking-[0.22em] text-[#F5C451] px-2.5 py-0.5 rounded-lg bg-black/35 border border-[#F5C451]/35">
                    {deliveryInfo.previewCode}
                  </span>
                </div>
              )}
            </div>
          )}

          {statusError && (
            <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-3 py-2 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{statusError}</span>
            </div>
          )}

          {/* Step 2: Enter & Verify 6-Digit Code */}
          <form onSubmit={handleVerifyCode} className="space-y-2.5 pt-1">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Enter 6-digit recovery code"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#151024] border border-white/15 text-center font-mono-num text-base tracking-[0.25em] text-white focus:outline-none focus:border-[#F5C451]"
            />
            <button
              type="submit"
              disabled={verifying || code.length !== 6}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-extrabold text-xs flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(245,196,81,0.28)] hover:brightness-110 transition cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" />
              {verifying ? 'Verifying & Restoring...' : 'Verify Code & Recover Account'}
            </button>
          </form>
        </div>

        {/* Quick Switch to Other Saved Accounts */}
        {otherAccounts.length > 0 && (
          <div className="rounded-2xl bg-[#0D0918] border border-white/8 p-3.5 space-y-2">
            <p className="text-[11px] font-bold text-[#B8AED1] flex items-center gap-1.5">
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#C084FC]" />
              Switch to Another Saved Account
            </p>
            <div className="space-y-1.5">
              {otherAccounts.map((slot) => (
                <button
                  key={slot.slotIndex}
                  type="button"
                  onClick={() => switchAccountSlot(slot.slotIndex)}
                  className="w-full p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 flex items-center justify-between gap-2 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AngelAvatar src={slot.avatarUrl} name={slot.displayName} size="xs" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{slot.displayName}</p>
                      <p className="text-[10px] text-[#9B8FC0] truncate">
                        @{slot.username}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-[#F5C451] shrink-0">Switch</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => void logout()}
          className="w-full min-h-[44px] rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Log Out
        </button>
      </div>
    </div>
  );
};
