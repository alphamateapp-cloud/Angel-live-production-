import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  AtSign,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { ANGEL_LOGO_URL } from '../data/angelCatalog';
import { sanitizeUsername } from '../firebase';

export const AuthScreen: React.FC = () => {
  const { loginWithGoogle, loginWithEmail, registerWithEmail } = useAngelLive();

  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [termsModalOpen, setTermsModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleGoogleContinue = async () => {
    setErrorMsg('');
    if (mode === 'signup' && !acceptedTerms) {
      setErrorMsg('Please agree to the Angel Live Terms & Conditions before signing up.');
      return;
    }
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (mode === 'signup') {
      if (!acceptedTerms) {
        setErrorMsg('Please agree to the Terms & Conditions to create your account.');
        return;
      }
      if (displayName.trim().length < 2) {
        setErrorMsg('Please enter your full name (at least 2 characters).');
        return;
      }
      const cleanUser = sanitizeUsername(username);
      if (cleanUser.length < 3) {
        setErrorMsg('Username must be at least 3 characters (letters, numbers, _ or .).');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters long.');
        return;
      }

      setSubmitting(true);
      try {
        await registerWithEmail({
          displayName: displayName.trim(),
          username: cleanUser,
          email: email.trim(),
          password,
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not create account.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Sign In with Email + Password
    setSubmitting(true);
    try {
      await loginWithEmail(email.trim(), password);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0814] text-[#F7F4FF] flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      {/* Subtle royal ambient radial backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_18%,rgba(155,92,255,0.22),rgba(245,196,81,0.06)_38%,transparent_70%)]"
      />

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md rounded-3xl bg-[#151024] border border-white/10 p-6 sm:p-8 shadow-[0_24px_70px_rgba(0,0,0,0.6)] space-y-6"
      >
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <img
            src={ANGEL_LOGO_URL}
            alt="Angel Live"
            referrerPolicy="no-referrer"
            className="w-24 h-24 object-contain drop-shadow-[0_8px_24px_rgba(245,196,81,0.3)]"
          />
          <h1 className="font-display text-2xl font-bold text-white">
            {mode === 'signup' ? 'Join Angel Live' : 'Welcome Back'}
          </h1>
          <p className="text-xs text-[#B8AED1]">
            {mode === 'signup'
              ? 'Create your Angel Live ID for live streams, party rooms, 1v1 PK & chat'
              : 'Sign in with Google or your Email & Password'}
          </p>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#0D0918] border border-white/8">
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setErrorMsg('');
            }}
            className={`min-h-[42px] rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              mode === 'signup'
                ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                : 'text-[#B8AED1] hover:text-white'
            }`}
          >
            Sign Up
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setErrorMsg('');
            }}
            className={`min-h-[42px] rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              mode === 'signin'
                ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                : 'text-[#B8AED1] hover:text-white'
            }`}
          >
            Sign In
          </button>
        </div>

        {/* Error Message */}
        {errorMsg && (
          <div className="rounded-2xl bg-rose-500/12 border border-rose-500/35 px-3.5 py-3 flex items-start gap-2.5 text-xs text-rose-200 leading-relaxed">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Continue with Google */}
        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleGoogleContinue()}
          className="w-full min-h-[48px] px-4 rounded-xl bg-white text-[#140D04] hover:bg-neutral-100 active:scale-[0.99] font-semibold text-sm flex items-center justify-center gap-3 transition-all cursor-pointer disabled:opacity-60"
        >
          <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.09A12 12 0 0 0 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l4-3.09z"
            />
            <path
              fill="#EA4335"
              d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l4 3.09c.94-2.84 3.59-4.95 6.71-4.95z"
            />
          </svg>
          <span>Continue with Google</span>
        </button>

        {/* Divider */}
        <div className="flex items-center gap-3 text-xs text-[#7E72A3]">
          <span className="h-px flex-1 bg-white/10" />
          <span>{mode === 'signup' ? 'or sign up with email' : 'or sign in with email'}</span>
          <span className="h-px flex-1 bg-white/10" />
        </div>

        {/* Email & Password Form */}
        <form onSubmit={handleEmailSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#C8BEE3]">Full Name</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white placeholder:text-[#6E6294] focus:outline-none focus:border-[#F5C451]"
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
                    placeholder="angel_star"
                    className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white placeholder:text-[#6E6294] focus:outline-none focus:border-[#F5C451]"
                  />
                </div>
              </div>
            </>
          )}

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#C8BEE3]">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white placeholder:text-[#6E6294] focus:outline-none focus:border-[#F5C451]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#C8BEE3]">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'Create a password (6+ chars)' : 'Enter password'}
                className="w-full min-h-[44px] pl-10 pr-11 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white placeholder:text-[#6E6294] focus:outline-none focus:border-[#F5C451]"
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

          {/* Terms & Conditions Checkbox */}
          {mode === 'signup' && (
            <div className="flex items-start gap-2.5 pt-1">
              <button
                type="button"
                role="checkbox"
                aria-checked={acceptedTerms}
                onClick={() => setAcceptedTerms((v) => !v)}
                className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  acceptedTerms
                    ? 'bg-[#F5C451] border-[#F5C451] text-[#140D04]'
                    : 'bg-[#0D0918] border-white/25 text-transparent'
                }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </button>
              <p className="text-xs text-[#B8AED1] leading-relaxed">
                I agree to the{' '}
                <button
                  type="button"
                  onClick={() => setTermsModalOpen(true)}
                  className="text-[#F5C451] font-semibold hover:underline cursor-pointer"
                >
                  Angel Live Terms &amp; Conditions
                </button>{' '}
                and Community Guidelines.
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm shadow-[0_8px_24px_rgba(245,196,81,0.28)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
          >
            {submitting
              ? 'Please wait...'
              : mode === 'signup'
              ? 'Create Account with Email'
              : 'Sign In with Email'}
          </button>
        </form>
      </motion.div>

      {/* Terms & Conditions Modal */}
      {termsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setTermsModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[80vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 overflow-hidden"
          >
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-white">
                Angel Live Terms &amp; Conditions
              </h2>
              <button
                type="button"
                onClick={() => setTermsModalOpen(false)}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 flex items-center justify-center text-[#B8AED1] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs text-[#C8BEE3] leading-relaxed">
              <p>
                Welcome to Angel Live. By creating an account or entering live rooms, party lounges,
                1v1 PK battles, reels, or real-time chat, you agree to maintain a respectful and
                safe community.
              </p>
              <p>
                1. Account Integrity: You are responsible for keeping your password and account
                credentials secure. Every new Angel Live ID begins at Level 1 with a 0 Coin and 0
                Diamond wallet balance.
              </p>
              <p>
                2. Live &amp; Community Conduct: Harassment, hate speech, impersonation, or
                unauthorized content in Solo Live, 1v1 PK, Party Rooms, Reels, or Chat is strictly
                prohibited.
              </p>
              <p>
                3. Virtual Items &amp; Agencies: VIP frames, tags, custom gifts, and agency
                memberships are tied to your Angel Live account and synced via Firebase.
              </p>
            </div>
            <div className="p-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setAcceptedTerms(true);
                  setTermsModalOpen(false);
                }}
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-xs cursor-pointer"
              >
                Accept Terms &amp; Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
