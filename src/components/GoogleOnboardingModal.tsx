import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, AtSign, Check, Eye, EyeOff, Lock, User as UserIcon } from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { sanitizeUsername } from '../firebase';
import { AngelAvatar } from './AngelAvatar';

export const GoogleOnboardingModal: React.FC = () => {
  const { currentUser, completeGoogleOnboarding } = useAngelLive();

  const [displayName, setDisplayName] = useState(currentUser.displayName || '');
  const [username, setUsername] = useState(currentUser.username || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!acceptedTerms) {
      setErrorMsg('Please agree to the Terms & Conditions to continue.');
      return;
    }
    if (displayName.trim().length < 2) {
      setErrorMsg('Please enter your display name.');
      return;
    }
    const cleanUser = sanitizeUsername(username);
    if (cleanUser.length < 3) {
      setErrorMsg('Username must be at least 3 characters (letters, numbers, _ or .).');
      return;
    }
    if (password.trim().length > 0 && password.trim().length < 6) {
      setErrorMsg('Password must be at least 6 characters long (or leave blank to set later).');
      return;
    }

    setSaving(true);
    try {
      await completeGoogleOnboarding({
        displayName: displayName.trim(),
        username: cleanUser,
        password: password.trim() || undefined,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save setup details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto">
      <motion.form
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        onSubmit={handleComplete}
        className="w-full max-w-md rounded-3xl bg-[#151024] border border-[#F5C451]/30 p-6 space-y-5 shadow-2xl"
      >
        <div className="flex flex-col items-center text-center space-y-2">
          <AngelAvatar
            src={currentUser.avatarUrl}
            name={displayName || currentUser.displayName}
            size="lg"
            showFeathers
          />
          <h2 className="font-display text-xl font-bold text-white pt-2">
            Complete Your Angel Live Profile
          </h2>
          <p className="text-xs text-[#B8AED1]">
            One-time setup: customize your name, username, and optional password so you can also
            sign in with email &amp; password anytime.
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-2xl bg-rose-500/12 border border-rose-500/35 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#C8BEE3]">Display Name</label>
            <div className="relative">
              <UserIcon className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                maxLength={60}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your stage name"
                className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white focus:outline-none focus:border-[#F5C451]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#C8BEE3]">Username</label>
            <div className="relative">
              <AtSign className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                maxLength={30}
                value={username}
                onChange={(e) => setUsername(sanitizeUsername(e.target.value))}
                placeholder="your_username"
                className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white focus:outline-none focus:border-[#F5C451]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#C8BEE3]">
              Set Password <span className="text-[#8C7FB5]">(Optional, 6+ characters)</span>
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Set a password for Email login"
                className="w-full min-h-[44px] pl-10 pr-11 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white focus:outline-none focus:border-[#F5C451]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center text-[#8C7FB5] hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2.5 pt-1">
            <button
              type="button"
              role="checkbox"
              aria-checked={acceptedTerms}
              onClick={() => setAcceptedTerms((v) => !v)}
              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                acceptedTerms
                  ? 'bg-[#F5C451] border-[#F5C451] text-[#140D04]'
                  : 'bg-[#0D0918] border-white/25 text-transparent'
              }`}
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </button>
            <p className="text-xs text-[#B8AED1]">
              I agree to Angel Live Terms &amp; Conditions and Community Guidelines.
            </p>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
        >
          {saving ? 'Saving Profile...' : 'Save & Enter Angel Live'}
        </button>
      </motion.form>
    </div>
  );
};
