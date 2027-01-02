import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  AudioWaveform,
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FileBadge,
  KeyRound,
  LogOut,
  Mail,
  Plus,
  Scale,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { OFFICIAL_SUPPORT_EMAIL, type LegalPolicyId } from '../data/legalPolicies';
import { toDisplayEmail } from '../firebase';
import { MAX_ACCOUNT_SLOTS } from '../utils/multiAccount';
import { AngelAvatar } from './AngelAvatar';
import { KycVerificationModal } from './KycVerificationModal';
import { LegalPolicyModal } from './LegalPolicyModal';
import { PWAInstallButton } from './PWAInstallControls';
import { VoiceChangerStudioModal } from './VoiceChangerStudioModal';
import { getVoicePreset, sanitizeVoicePreset } from '../utils/voiceChangerEngine';

interface AccountSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSuperAdmin?: () => void;
}

export const AccountSettingsModal: React.FC<AccountSettingsModalProps> = ({
  open,
  onClose,
  onOpenSuperAdmin,
}) => {
  const {
    firebaseUser,
    currentUser,
    privateUser,
    isSuperAdmin,
    hasAdminAccess,
    updateAccountPassword,
    logout,
    savedAccounts,
    activeAccountSlot,
    addAccountSlot,
    switchAccountSlot,
    removeAccountSlot,
    requestAccountDeletion,
  } = useAngelLive();

  const [kycOpen, setKycOpen] = useState(false);
  const [voiceChangerOpen, setVoiceChangerOpen] = useState(false);

  // Multi-account add form state
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [addMode, setAddMode] = useState<'email_signin' | 'email_signup'>('email_signin');
  const [addDisplayName, setAddDisplayName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addPassword, setAddPassword] = useState('');
  const [addingAccount, setAddingAccount] = useState(false);
  const [addAccountError, setAddAccountError] = useState<string | null>(null);
  const [removingSlot, setRemovingSlot] = useState<number | null>(null);

  // Password form state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<{
    type: 'error' | 'ok';
    text: string;
  } | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  // Delete account 2-step state
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Legal & safety policy viewer state
  const [activePolicyId, setActivePolicyId] = useState<LegalPolicyId | null>(null);
  const [copiedSupportEmail, setCopiedSupportEmail] = useState(false);

  if (!open) return null;

  const handleCopySupportEmail = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(OFFICIAL_SUPPORT_EMAIL);
      setCopiedSupportEmail(true);
      window.setTimeout(() => setCopiedSupportEmail(false), 2000);
    }
  };

  const hasPasswordProvider =
    firebaseUser?.providerData?.some((p) => p.providerId === 'password') ?? false;
  const hasGoogleProvider =
    firebaseUser?.providerData?.some((p) => p.providerId === 'google.com') ?? false;
  const canAddMoreAccounts = savedAccounts.length < MAX_ACCOUNT_SLOTS;

  const handleAddAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddAccountError(null);
    if (!addEmail.trim() || addPassword.length < 6) {
      setAddAccountError('Enter a valid email and password (at least 6 characters).');
      return;
    }
    if (addMode === 'email_signup' && addDisplayName.trim().length < 2) {
      setAddAccountError('Enter a display name (at least 2 characters).');
      return;
    }
    setAddingAccount(true);
    try {
      await addAccountSlot({
        mode: addMode,
        email: addEmail.trim(),
        password: addPassword,
        displayName: addDisplayName.trim() || undefined,
      });
      setAddEmail('');
      setAddPassword('');
      setAddDisplayName('');
      setAddAccountOpen(false);
    } catch (err) {
      setAddAccountError(err instanceof Error ? err.message : 'Could not add account.');
    } finally {
      setAddingAccount(false);
    }
  };

  const handleAddGoogleAccount = async () => {
    setAddAccountError(null);
    setAddingAccount(true);
    try {
      await addAccountSlot({ mode: 'google' });
      setAddAccountOpen(false);
    } catch (err) {
      setAddAccountError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setAddingAccount(false);
    }
  };

  const handleRemoveSlot = async (slotIndex: number) => {
    setRemovingSlot(slotIndex);
    try {
      await removeAccountSlot(slotIndex);
    } finally {
      setRemovingSlot(null);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus(null);
    if (newPassword.length < 6) {
      setPasswordStatus({ type: 'error', text: 'Password must be at least 6 characters long.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus({ type: 'error', text: 'Passwords do not match.' });
      return;
    }
    setSavingPassword(true);
    try {
      await updateAccountPassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setPasswordStatus({
        type: 'ok',
        text: 'Password saved! You can now sign in with your Email and Password.',
      });
    } catch (err) {
      setPasswordStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not update password.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      const ok = await requestAccountDeletion();
      if (ok) {
        setConfirmDeleteOpen(false);
        onClose();
      }
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#F5C451]" />
            Account Settings
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#B8AED1] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Account Summary */}
        <div className="rounded-2xl bg-[#0D0918] border border-white/8 p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#9B8FC0]">Angel ID</span>
            <span className="font-mono-num font-bold text-[#F5C451]">{currentUser.angelId}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#9B8FC0]">Username</span>
            <span className="font-semibold text-white">@{currentUser.username}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#9B8FC0]">Email</span>
            <span className="text-white truncate max-w-[200px]">
              {toDisplayEmail(privateUser.email || firebaseUser?.email) || '—'}
            </span>
          </div>
          <div className="flex items-center justify-between pt-1 border-t border-white/6">
            <span className="text-[#9B8FC0]">Linked Sign-In</span>
            <span className="text-[#C084FC] font-semibold">
              {[hasGoogleProvider ? 'Google' : null, hasPasswordProvider ? 'Password' : null]
                .filter(Boolean)
                .join(' · ') || 'Active'}
            </span>
          </div>
        </div>

        {/* Super-Admin-Granted Voice Changer Studio Entry */}
        {Boolean(currentUser.voiceChangerEnabled) && (() => {
          const activePresetId = sanitizeVoicePreset(currentUser.voiceChangerPreset);
          const activePreset = getVoicePreset(activePresetId);
          const isVoiceActive = activePresetId !== 'off';
          return (
            <button
              type="button"
              onClick={() => setVoiceChangerOpen(true)}
              className="w-full rounded-2xl bg-gradient-to-r from-fuchsia-500/18 via-[#1B1234] to-[#F5C451]/14 border border-fuchsia-400/40 hover:border-[#F5C451]/60 p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer shadow-[0_10px_28px_rgba(0,0,0,0.35)]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-fuchsia-500/20 border border-fuchsia-400/40 flex items-center justify-center text-fuchsia-200 shrink-0">
                  <AudioWaveform className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-white flex items-center gap-1.5">
                    Voice Changer Studio
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[9px] font-extrabold uppercase tracking-wider ${
                        isVoiceActive
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-white/10 text-[#C8BEE3]'
                      }`}
                    >
                      {isVoiceActive ? activePreset.name : 'Off'}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#C8BEE3] truncate">
                    Select voice, record &amp; test preview for Live &amp; Party rooms
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#F5C451] shrink-0" />
            </button>
          );
        })()}

        {/* Multi-Account Switcher (Up to 5 Accounts) */}
        <div className="rounded-2xl bg-[#0D0918] border border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-[#9B5CFF]/15 border border-[#C084FC]/30 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4 text-[#C084FC]" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  Multi-Account Switcher
                  <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded-md bg-white/8 text-[#F5C451]">
                    {savedAccounts.length}/{MAX_ACCOUNT_SLOTS}
                  </span>
                </p>
                <p className="text-[11px] text-[#9B8FC0]">
                  Save up to {MAX_ACCOUNT_SLOTS} accounts &amp; switch instantly
                </p>
              </div>
            </div>
            {canAddMoreAccounts && (
              <button
                type="button"
                onClick={() => {
                  setAddAccountError(null);
                  setAddAccountOpen((v) => !v);
                }}
                className="min-h-[34px] px-2.5 rounded-xl bg-[#F5C451]/15 hover:bg-[#F5C451]/25 border border-[#F5C451]/35 text-[11px] font-bold text-[#F5C451] flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {addAccountOpen ? 'Close' : 'Add'}
              </button>
            )}
          </div>

          {/* Saved Accounts List */}
          <div className="space-y-2">
            {savedAccounts.map((slot) => {
              const isActive = slot.slotIndex === activeAccountSlot;
              return (
                <div
                  key={slot.slotIndex}
                  className={`rounded-xl p-2.5 border flex items-center justify-between gap-2.5 ${
                    isActive
                      ? 'bg-[#1C1433] border-[#F5C451]/45'
                      : 'bg-white/[0.03] border-white/8'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AngelAvatar src={slot.avatarUrl} name={slot.displayName} size="xs" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{slot.displayName}</span>
                        {isActive && (
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[9px] font-extrabold shrink-0">
                            Active
                          </span>
                        )}
                      </p>
                      <p className="text-[10px] text-[#9B8FC0] truncate">
                        @{slot.username} · {slot.email || slot.angelId}
                      </p>
                    </div>
                  </div>

                  {isActive ? (
                    <span className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-300 flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  ) : (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => switchAccountSlot(slot.slotIndex)}
                        className="min-h-[32px] px-2.5 rounded-lg bg-[#F5C451] hover:brightness-110 text-[#140D04] text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                        Switch
                      </button>
                      <button
                        type="button"
                        disabled={removingSlot === slot.slotIndex}
                        onClick={() => void handleRemoveSlot(slot.slotIndex)}
                        aria-label={`Remove ${slot.displayName} from saved accounts`}
                        className="min-h-[32px] min-w-[32px] rounded-lg bg-white/5 hover:bg-rose-500/20 text-[#9B8FC0] hover:text-rose-300 flex items-center justify-center cursor-pointer disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add New Account Panel */}
          {addAccountOpen && canAddMoreAccounts && (
            <div className="pt-3 border-t border-white/10 space-y-3">
              <button
                type="button"
                disabled={addingAccount}
                onClick={() => void handleAddGoogleAccount()}
                className="w-full min-h-[42px] rounded-xl bg-white text-[#140D04] font-bold text-xs flex items-center justify-center gap-2 hover:brightness-95 transition cursor-pointer disabled:opacity-60"
              >
                <span>Continue with Google</span>
              </button>

              <div className="flex items-center gap-2 text-[10px] text-[#8C7FB5]">
                <span className="flex-1 h-px bg-white/10" />
                <span>OR USE EMAIL</span>
                <span className="flex-1 h-px bg-white/10" />
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#151024] border border-white/8">
                <button
                  type="button"
                  onClick={() => setAddMode('email_signin')}
                  className={`min-h-[32px] rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    addMode === 'email_signin'
                      ? 'bg-[#F5C451] text-[#140D04]'
                      : 'text-[#B8AED1] hover:text-white'
                  }`}
                >
                  Existing Account
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('email_signup')}
                  className={`min-h-[32px] rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    addMode === 'email_signup'
                      ? 'bg-[#F5C451] text-[#140D04]'
                      : 'text-[#B8AED1] hover:text-white'
                  }`}
                >
                  New Account
                </button>
              </div>

              {addAccountError && (
                <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-3 py-2 text-[11px] text-rose-200 flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{addAccountError}</span>
                </div>
              )}

              <form onSubmit={handleAddAccountSubmit} className="space-y-2">
                {addMode === 'email_signup' && (
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={40}
                    value={addDisplayName}
                    onChange={(e) => setAddDisplayName(e.target.value)}
                    placeholder="Display Name"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#151024] border border-white/10 text-xs text-white focus:outline-none focus:border-[#F5C451]"
                  />
                )}
                <input
                  type="email"
                  required
                  value={addEmail}
                  onChange={(e) => setAddEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#151024] border border-white/10 text-xs text-white focus:outline-none focus:border-[#F5C451]"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={addPassword}
                  onChange={(e) => setAddPassword(e.target.value)}
                  placeholder="Password (min 6 characters)"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#151024] border border-white/10 text-xs text-white focus:outline-none focus:border-[#F5C451]"
                />
                <button
                  type="submit"
                  disabled={addingAccount}
                  className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-extrabold hover:brightness-110 transition cursor-pointer disabled:opacity-60"
                >
                  {addingAccount
                    ? 'Adding & Switching...'
                    : addMode === 'email_signup'
                    ? 'Create & Switch to Account'
                    : 'Sign In & Save Account'}
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Admin Console Button (Visible to Super Admins & Assigned Sub-Admins) */}
        {hasAdminAccess && onOpenSuperAdmin && (
          <button
            type="button"
            onClick={onOpenSuperAdmin}
            className="w-full min-h-[46px] px-4 rounded-2xl bg-gradient-to-r from-rose-600/30 via-[#D99B26]/30 to-[#F5C451]/25 hover:brightness-110 border border-[#F5C451]/55 text-[#F5C451] font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <Shield className="w-4 h-4" />
            {isSuperAdmin ? 'Open Super Admin Control Center' : 'Open Admin Control Center'}
          </button>
        )}

        {/* KYC Identity Verification Card */}
        <div className="rounded-2xl bg-[#0D0918] border border-white/10 p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <FileBadge className="w-4 h-4 text-emerald-300" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">KYC Identity Verification</p>
              <p className="text-[11px] text-[#9B8FC0] capitalize">
                Status:{' '}
                <span
                  className={
                    currentUser.kycStatus === 'verified'
                      ? 'text-emerald-300 font-bold'
                      : currentUser.kycStatus === 'pending'
                      ? 'text-amber-300 font-bold'
                      : currentUser.kycStatus === 'rejected'
                      ? 'text-rose-300 font-bold'
                      : 'text-[#C8BEE3]'
                  }
                >
                  {currentUser.kycStatus || 'Unverified'}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setKycOpen(true)}
            className="min-h-[36px] px-3.5 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-bold text-[#F5C451] shrink-0 cursor-pointer"
          >
            {currentUser.kycStatus === 'verified'
              ? 'View'
              : currentUser.kycStatus === 'pending'
              ? 'Status'
              : 'Verify ID'}
          </button>
        </div>

        {/* Install Angel Live PWA App */}
        <PWAInstallButton variant="settings" />

        {/* Set or Change Password Form */}
        <form onSubmit={handlePasswordUpdate} className="space-y-3 pt-1">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#F5C451]" />
            <h4 className="text-sm font-bold text-white">
              {hasPasswordProvider ? 'Change Login Password' : 'Set Login Password'}
            </h4>
          </div>
          <p className="text-xs text-[#9B8FC0]">
            {hasPasswordProvider
              ? 'Update the password you use to sign in with your email.'
              : 'Add a password to your Google account so you can also sign in with Email & Password.'}
          </p>

          {passwordStatus && (
            <div
              className={`rounded-xl px-3 py-2.5 text-xs flex items-start gap-2 border ${
                passwordStatus.type === 'error'
                  ? 'bg-rose-500/12 border-rose-500/35 text-rose-200'
                  : 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
              }`}
            >
              {passwordStatus.type === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{passwordStatus.text}</span>
            </div>
          )}

          <div className="relative">
            <input
              type={showNewPassword ? 'text' : 'password'}
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 6 characters)"
              className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-[#0D0918] border border-white/10 text-xs text-white focus:outline-none focus:border-[#F5C451]"
            />
            <button
              type="button"
              onClick={() => setShowNewPassword((v) => !v)}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center text-[#9B8FC0] cursor-pointer"
            >
              {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <input
            type={showNewPassword ? 'text' : 'password'}
            required
            minLength={6}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm new password"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0D0918] border border-white/10 text-xs text-white focus:outline-none focus:border-[#F5C451]"
          />

          <button
            type="submit"
            disabled={savingPassword}
            className="w-full min-h-[44px] rounded-xl bg-white/10 hover:bg-white/16 text-xs font-bold text-white transition-colors cursor-pointer disabled:opacity-60"
          >
            {savingPassword
              ? 'Saving Password...'
              : hasPasswordProvider
              ? 'Update Password'
              : 'Save Password'}
          </button>
        </form>

        {/* Legal, Safety & Policies */}
        <div className="rounded-2xl bg-[#0D0918] border border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-white">Legal, Safety &amp; Policies</h4>
              <p className="text-[11px] text-[#9B8FC0]">
                Official Angel Live policies &amp; child safety standards
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            {(
              [
                {
                  id: 'privacy' as LegalPolicyId,
                  title: 'Privacy Policy',
                  desc: 'Data collection, permissions & user rights',
                  icon: ShieldCheck,
                  tone: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
                },
                {
                  id: 'account-deletion' as LegalPolicyId,
                  title: 'Account Deletion Policy',
                  desc: '15-day permanent deletion & recovery process',
                  icon: UserX,
                  tone: 'text-rose-300 bg-rose-500/15 border-rose-500/30',
                },
                {
                  id: 'child-safety' as LegalPolicyId,
                  title: 'Child Safety & Protection Standards',
                  desc: '18+ only · Zero tolerance for CSAE & CSAM',
                  icon: ShieldAlert,
                  tone: 'text-amber-300 bg-amber-500/15 border-amber-500/30',
                },
                {
                  id: 'terms' as LegalPolicyId,
                  title: 'Terms & Conditions',
                  desc: 'Platform rules, virtual coins & withdrawals',
                  icon: Scale,
                  tone: 'text-[#C084FC] bg-[#9B5CFF]/15 border-[#C084FC]/30',
                },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActivePolicyId(item.id)}
                  className="w-full min-h-[48px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/8 flex items-center justify-between gap-2.5 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${item.tone}`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{item.title}</p>
                      <p className="text-[10px] text-[#9B8FC0] truncate">{item.desc}</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#8C7FB5] shrink-0" />
                </button>
              );
            })}
          </div>

          {/* Official Support & Safety Email */}
          <div className="pt-2 border-t border-white/8 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#F5C451]/15 border border-[#F5C451]/30 flex items-center justify-center shrink-0">
                <Mail className="w-3.5 h-3.5 text-[#F5C451]" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] text-[#9B8FC0]">Official Support Email</p>
                <a
                  href={`mailto:${OFFICIAL_SUPPORT_EMAIL}`}
                  className="text-[11px] font-bold text-[#F5C451] hover:underline truncate block"
                >
                  {OFFICIAL_SUPPORT_EMAIL}
                </a>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopySupportEmail}
              className="min-h-[30px] px-2.5 rounded-lg bg-white/8 hover:bg-white/15 text-[10px] font-bold text-white flex items-center gap-1 shrink-0 cursor-pointer"
            >
              {copiedSupportEmail ? (
                <>
                  <Check className="w-3 h-3 text-emerald-300" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3 text-[#F5C451]" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        {/* Delete Account (15-Day Deactivation & Email Recovery) */}
        <div className="rounded-2xl bg-rose-950/20 border border-rose-500/25 p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0 mt-0.5">
              <Trash2 className="w-4 h-4 text-rose-300" />
            </span>
            <div className="min-w-0">
              <h4 className="text-xs font-bold text-rose-200">Delete Account</h4>
              <p className="text-[11px] text-[#B8AED1] leading-relaxed mt-0.5">
                Your account will be deactivated immediately and hidden from everyone. You have{' '}
                <span className="text-[#F5C451] font-bold">15 days</span> to recover it with an
                email verification code before permanent deletion.{' '}
                <button
                  type="button"
                  onClick={() => setActivePolicyId('account-deletion')}
                  className="text-[#F5C451] font-semibold underline cursor-pointer"
                >
                  Read Account Deletion Policy
                </button>
              </p>
            </div>
          </div>

          {!confirmDeleteOpen ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="w-full min-h-[40px] rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-bold text-rose-200 transition cursor-pointer"
            >
              Delete Account...
            </button>
          ) : (
            <div className="rounded-xl bg-[#0D0918] border border-rose-500/40 p-3 space-y-2.5">
              <div className="flex items-start gap-2 text-[11px] text-rose-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                <span>
                  Deactivate <span className="font-bold text-white">@{currentUser.username}</span>{' '}
                  now? You can verify via{' '}
                  <span className="font-semibold text-[#F5C451]">
                    {toDisplayEmail(privateUser.email || firebaseUser?.email) || 'your email'}
                  </span>{' '}
                  within 15 days to restore it.
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="min-h-[38px] rounded-xl bg-white/8 hover:bg-white/14 text-xs font-bold text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => void handleConfirmDeleteAccount()}
                  className="min-h-[38px] rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-extrabold text-white cursor-pointer disabled:opacity-60"
                >
                  {deletingAccount ? 'Deactivating...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Working Logout Button */}
        <div className="pt-4 border-t border-white/10 space-y-2">
          <button
            type="button"
            onClick={async () => {
              onClose();
              await logout();
            }}
            className="w-full min-h-[48px] rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Log Out
          </button>
          <p className="text-[11px] text-center text-[#8C7FB5]">
            Log out cleanly from this active account slot without losing your other saved accounts.
          </p>
        </div>
      </div>

      <KycVerificationModal open={kycOpen} onClose={() => setKycOpen(false)} />
      {Boolean(currentUser.voiceChangerEnabled) && (
        <VoiceChangerStudioModal
          open={voiceChangerOpen}
          onClose={() => setVoiceChangerOpen(false)}
        />
      )}
      <LegalPolicyModal
        open={activePolicyId !== null}
        initialPolicyId={activePolicyId ?? 'privacy'}
        onClose={() => setActivePolicyId(null)}
      />
    </div>
  );
};
