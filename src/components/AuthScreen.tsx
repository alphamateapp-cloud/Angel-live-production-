import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  AtSign,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { ANGEL_LOGO_URL } from '../data/angelCatalog';
import { type LegalPolicyId } from '../data/legalPolicies';
import { apiUrl, isNativeMissingApiBase, parseJsonApiResponse } from '../config/api';
import {
  completePasswordResetWithCode,
  formatAuthError,
  requestPasswordReset,
  sanitizeUsername,
} from '../firebase';
import { LegalPolicyModal } from './LegalPolicyModal';
import { registerNativeBackHandler } from '../utils/capacitorNative';

type AuthStep =
  | 'choice'
  | 'signup_email'
  | 'signup_otp'
  | 'signup_profile'
  | 'signin'
  | 'forgot_email'
  | 'forgot_otp'
  | 'forgot_sent'
  | 'reset_confirm';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const AuthScreen: React.FC = () => {
  const { loginWithGoogle, loginWithEmail, registerWithEmail, showToast } = useAngelLive();

  const [step, setStep] = useState<AuthStep>('choice');

  // Shared email & OTP verification state
  const [email, setEmail] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpPreviewCode, setOtpPreviewCode] = useState<string | null>(null);
  const [otpDeliveryMode, setOtpDeliveryMode] = useState<'email' | 'preview' | null>(null);
  const [resendSeconds, setResendSeconds] = useState(0);

  // Step 3 (post-OTP verified) signup profile state
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Inline Firebase ?mode=resetPassword&oobCode=... state
  const [oobCode, setOobCode] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');

  // Terms & feedback state
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [legalModalPolicy, setLegalModalPolicy] = useState<LegalPolicyId | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [emailAlreadyExistsHint, setEmailAlreadyExistsHint] = useState(false);
  const [infoMsg, setInfoMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Detect Firebase password reset redirect link (?mode=resetPassword&oobCode=...)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('mode') === 'resetPassword' && params.get('oobCode')) {
        setOobCode(params.get('oobCode') || '');
        setStep('reset_confirm');
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, []);

  // Countdown timer for Resend OTP button
  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setResendSeconds((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendSeconds]);

  // Android back gesture: close legal sheet or return to previous auth step
  useEffect(() => {
    return registerNativeBackHandler(() => {
      if (legalModalPolicy) {
        setLegalModalPolicy(null);
        return true;
      }
      if (step === 'signup_profile') {
        setStep('signup_otp');
        setErrorMsg('');
        return true;
      }
      if (step === 'signup_otp') {
        setStep('signup_email');
        setErrorMsg('');
        return true;
      }
      if (step === 'forgot_otp') {
        setStep('forgot_email');
        setErrorMsg('');
        return true;
      }
      if (step !== 'choice') {
        setStep('choice');
        setErrorMsg('');
        setInfoMsg('');
        return true;
      }
      return false;
    }, 30);
  }, [legalModalPolicy, step]);

  const clearAlerts = () => {
    setErrorMsg('');
    setInfoMsg('');
    setEmailAlreadyExistsHint(false);
  };

  const handleGoogleContinue = async () => {
    clearAlerts();
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const sendOtpToEmail = async (targetEmail: string, purpose: 'signup' | 'reset') => {
    const cleanEmail = targetEmail.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }

    if (isNativeMissingApiBase()) {
      throw new Error(
        'Backend server URL (VITE_API_BASE_URL) is not configured in this Android app build. Add your Railway HTTPS URL to GitHub Secrets (VITE_API_BASE_URL) and rebuild.'
      );
    }

    let res: Response;
    try {
      res = await fetch(apiUrl('/api/auth/send-otp'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, purpose }),
      });
    } catch {
      throw new Error(
        'Unable to connect to Angel Live server. Please check your internet connection and try again.'
      );
    }

    const { data, isHtmlResponse } = await parseJsonApiResponse<{
      sent?: boolean;
      deliveryMode?: 'email' | 'preview';
      previewCode?: string;
      error?: string;
    }>(res);

    if (isHtmlResponse) {
      throw new Error(
        'App could not reach the Railway OTP API (received webpage HTML instead of JSON). Verify VITE_API_BASE_URL in GitHub Secrets matches your live Railway HTTPS domain.'
      );
    }

    if (!res.ok || !data.sent) {
      throw new Error(
        data.error || `Could not send verification OTP (HTTP ${res.status}). Please try again.`
      );
    }

    setEmail(cleanEmail);
    setOtpCode('');
    setResendSeconds(30);
    setOtpDeliveryMode(data.deliveryMode || 'email');
    setOtpPreviewCode(
      data.deliveryMode === 'preview' && data.previewCode ? data.previewCode : null
    );
  };

  const verifyOtpOnServer = async (targetEmail: string, code: string, purpose: 'signup' | 'reset') => {
    const cleanEmail = targetEmail.trim().toLowerCase();
    const cleanCode = code.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      throw new Error('Please enter the 6-digit OTP code.');
    }

    if (isNativeMissingApiBase()) {
      throw new Error(
        'Backend server URL (VITE_API_BASE_URL) is not configured in this Android app build.'
      );
    }

    let res: Response;
    try {
      res = await fetch(apiUrl('/api/auth/verify-otp'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, code: cleanCode, purpose }),
      });
    } catch {
      throw new Error(
        'Unable to reach Angel Live server to verify OTP. Please check your internet connection.'
      );
    }

    const { data, isHtmlResponse } = await parseJsonApiResponse<{
      verified?: boolean;
      email?: string;
      error?: string;
    }>(res);

    if (isHtmlResponse) {
      throw new Error(
        'App could not reach the Railway OTP API (received webpage HTML instead of JSON). Verify VITE_API_BASE_URL in GitHub Secrets.'
      );
    }

    if (!res.ok || !data.verified) {
      throw new Error(data.error || 'OTP verification failed. Please check the code.');
    }
    return data.email || cleanEmail;
  };

  // --- SIGNUP STEP 1: Send OTP to Email ---
  const handleSignupSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    if (!acceptedTerms) {
      setErrorMsg('Please agree to the Angel Live Terms & Conditions to continue.');
      return;
    }
    setSubmitting(true);
    try {
      await sendOtpToEmail(email, 'signup');
      setStep('signup_otp');
      setInfoMsg('6-digit OTP sent! Enter the code below to verify your email.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  // --- SIGNUP STEP 2: Verify OTP -> Unlock Name / Username / Password ---
  const handleSignupVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    setSubmitting(true);
    try {
      const confirmedEmail = await verifyOtpOnServer(email, otpCode, 'signup');
      setVerifiedEmail(confirmedEmail);
      setOtpPreviewCode(null);
      setStep('signup_profile');
      setInfoMsg('Email verified! Now set your Name, Username, and Password to finish.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid OTP code.');
    } finally {
      setSubmitting(false);
    }
  };

  // --- SIGNUP STEP 3: Create Account with Permanently Verified Email ---
  const handleCompleteEmailSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();

    if (!verifiedEmail) {
      setErrorMsg('Please verify your email with OTP first.');
      setStep('signup_email');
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
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please re-enter the same password.');
      return;
    }

    setSubmitting(true);
    try {
      await registerWithEmail({
        displayName: displayName.trim(),
        username: cleanUser,
        email: verifiedEmail,
        password,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create account.';
      setErrorMsg(msg);
      if (msg.toLowerCase().includes('already exists') || msg.toLowerCase().includes('already registered')) {
        setEmailAlreadyExistsHint(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // --- SIGN IN WITH EMAIL & PASSWORD ---
  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      await loginWithEmail(cleanEmail, password);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  };

  // --- FORGOT PASSWORD STEP 1: Send Reset OTP ---
  const handleForgotSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    setSubmitting(true);
    try {
      await sendOtpToEmail(email, 'reset');
      setStep('forgot_otp');
      setInfoMsg('Reset OTP sent! Verify the 6-digit code to reset your password.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send reset OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  // --- FORGOT PASSWORD STEP 2: Verify OTP -> Send Real Firebase Password Reset Link ---
  const handleForgotVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    setSubmitting(true);
    try {
      const confirmedEmail = await verifyOtpOnServer(email, otpCode, 'reset');
      setVerifiedEmail(confirmedEmail);
      await requestPasswordReset(confirmedEmail);
      setOtpPreviewCode(null);
      setStep('forgot_sent');
      showToast('OTP verified! Password reset link sent to your email.', 'gold');
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendFirebaseResetLink = async () => {
    clearAlerts();
    const target = (verifiedEmail || email).trim().toLowerCase();
    if (!target) return;
    setSubmitting(true);
    try {
      await requestPasswordReset(target);
      setInfoMsg(`Password reset email sent again to ${target}. Check Inbox & Spam.`);
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  // --- INLINE CONFIRM RESET PASSWORD (WHEN OPENED WITH ?mode=resetPassword&oobCode=...) ---
  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    if (newResetPassword.length < 6) {
      setErrorMsg('New password must be at least 6 characters long.');
      return;
    }
    if (newResetPassword !== confirmResetPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await completePasswordResetWithCode(oobCode, newResetPassword);
      // Clean URL query params
      window.history.replaceState({}, document.title, window.location.pathname);
      setNewResetPassword('');
      setConfirmResetPassword('');
      setOobCode('');
      setStep('signin');
      setInfoMsg('Password updated successfully! Sign in now with your new password.');
      showToast('Password updated! You can sign in now.', 'gold');
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async (purpose: 'signup' | 'reset') => {
    if (resendSeconds > 0 || submitting) return;
    clearAlerts();
    setSubmitting(true);
    try {
      await sendOtpToEmail(email, purpose);
      setInfoMsg('A fresh 6-digit OTP has been sent.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not resend OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  const headerTitle =
    step === 'signin'
      ? 'Welcome Back'
      : step === 'forgot_email' || step === 'forgot_otp' || step === 'forgot_sent' || step === 'reset_confirm'
      ? 'Reset Password'
      : step === 'signup_otp'
      ? 'Verify Your Email'
      : step === 'signup_profile'
      ? 'Complete Your Account'
      : 'Join Angel Live';

  const headerSubtitle =
    step === 'signin'
      ? 'Sign in with Google or your Email & Password'
      : step === 'signup_email'
      ? 'Step 1 of 3 · Enter your email to receive a 6-digit verification OTP'
      : step === 'signup_otp'
      ? `Step 2 of 3 · Enter the 6-digit OTP sent to ${email}`
      : step === 'signup_profile'
      ? 'Step 3 of 3 · Set your Name, Username & Password'
      : step === 'forgot_email'
      ? 'Enter your email address to receive a password reset OTP'
      : step === 'forgot_otp'
      ? `Enter the 6-digit OTP sent to ${email}`
      : step === 'forgot_sent'
      ? 'OTP verified — open the reset link in your email to choose a new password'
      : step === 'reset_confirm'
      ? 'Choose a strong new password for your Angel Live account'
      : 'Live Streaming, Party Rooms, 1v1 PK Battles & Real-Time Chat';

  return (
    <div className="min-h-screen bg-[#0B0814] text-[#F7F4FF] flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      {/* Subtle royal ambient radial backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_18%,rgba(155,92,255,0.22),rgba(245,196,81,0.06)_38%,transparent_70%)]"
      />

      <motion.div
        key={step}
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md rounded-3xl bg-[#151024] border border-white/10 p-6 sm:p-8 shadow-[0_24px_70px_rgba(0,0,0,0.6)] space-y-5"
      >
        {/* Back button on sub-steps */}
        {step !== 'choice' && step !== 'reset_confirm' && (
          <button
            type="button"
            onClick={() => {
              clearAlerts();
              if (step === 'signup_otp') setStep('signup_email');
              else if (step === 'signup_profile') setStep('signup_email');
              else if (step === 'forgot_otp') setStep('forgot_email');
              else if (step === 'forgot_email' || step === 'forgot_sent') setStep('signin');
              else setStep('choice');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B8AED1] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
        )}

        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <img
            src={ANGEL_LOGO_URL}
            alt="Angel Live"
            referrerPolicy="no-referrer"
            className="w-20 h-20 object-contain drop-shadow-[0_8px_24px_rgba(245,196,81,0.3)]"
          />
          <h1 className="font-display text-2xl font-bold text-white">{headerTitle}</h1>
          <p className="text-xs text-[#B8AED1] max-w-xs leading-relaxed">{headerSubtitle}</p>
        </div>

        {/* Info Banner */}
        {infoMsg && (
          <div className="rounded-2xl bg-emerald-500/12 border border-emerald-400/35 px-3.5 py-3 flex items-start gap-2.5 text-xs text-emerald-200 leading-relaxed">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}

        {/* Error Banner */}
        {errorMsg && (
          <div className="rounded-2xl bg-rose-500/12 border border-rose-500/35 px-3.5 py-3 space-y-2.5 text-xs text-rose-200 leading-relaxed">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            {emailAlreadyExistsHint && (
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    clearAlerts();
                    setEmail(verifiedEmail || email);
                    setPassword('');
                    setStep('signin');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#F5C451] text-[#140D04] font-bold text-[11px] cursor-pointer"
                >
                  Sign In with This Email
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearAlerts();
                    setEmail(verifiedEmail || email);
                    setStep('forgot_email');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-white font-semibold text-[11px] cursor-pointer"
                >
                  Reset Password via OTP
                </button>
              </div>
            )}
          </div>
        )}

        {/* ================= VIEW 1: CLEAN 2-OPTION LANDING ================= */}
        {step === 'choice' && (
          <div className="space-y-3.5 pt-1">
            {/* Direct Google Login */}
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleGoogleContinue()}
              className="w-full min-h-[50px] px-4 rounded-xl bg-white text-[#140D04] hover:bg-neutral-100 active:scale-[0.99] font-semibold text-sm flex items-center justify-center gap-3 transition-all cursor-pointer disabled:opacity-60"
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
              <span>{submitting ? 'Connecting Google...' : 'Continue with Google'}</span>
            </button>

            {/* Continue with Email (OTP First Flow) */}
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                clearAlerts();
                setStep('signup_email');
              }}
              className="w-full min-h-[50px] px-4 rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm shadow-[0_8px_24px_rgba(245,196,81,0.28)] hover:brightness-110 active:scale-[0.99] flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-60"
            >
              <Mail className="w-4 h-4 stroke-[2.4]" />
              <span>Continue with Email</span>
            </button>

            <div className="pt-2 text-center border-t border-white/8">
              <p className="text-xs text-[#B8AED1]">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    clearAlerts();
                    setStep('signin');
                  }}
                  className="text-[#F5C451] font-bold hover:underline cursor-pointer"
                >
                  Sign In
                </button>
              </p>
            </div>
          </div>
        )}

        {/* ================= SIGNUP STEP 1: EMAIL ONLY -> SEND OTP ================= */}
        {step === 'signup_email' && (
          <form onSubmit={handleSignupSendOtp} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#C8BEE3]">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  autoFocus
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[46px] pl-10 pr-3.5 rounded-xl bg-[#0D0918] border border-white/12 text-sm text-white placeholder:text-[#6E6294] focus:outline-none focus:border-[#F5C451]"
                />
              </div>
              <p className="text-[11px] text-[#8E82B5]">
                We will send a 6-digit verification OTP to this email first.
              </p>
            </div>

            {/* Terms & Conditions Checkbox */}
            <div className="flex items-start gap-2.5">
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
                I am 18+ and agree to the{' '}
                <button
                  type="button"
                  onClick={() => setLegalModalPolicy('terms')}
                  className="text-[#F5C451] font-semibold hover:underline cursor-pointer"
                >
                  Terms &amp; Conditions
                </button>
                ,{' '}
                <button
                  type="button"
                  onClick={() => setLegalModalPolicy('privacy')}
                  className="text-[#F5C451] font-semibold hover:underline cursor-pointer"
                >
                  Privacy Policy
                </button>{' '}
                and{' '}
                <button
                  type="button"
                  onClick={() => setLegalModalPolicy('child-safety')}
                  className="text-[#F5C451] font-semibold hover:underline cursor-pointer"
                >
                  Child Safety Standards
                </button>
                .
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm shadow-[0_8px_24px_rgba(245,196,81,0.28)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Sending OTP...' : 'Send Verification OTP'}
            </button>

            <p className="text-center text-xs text-[#B8AED1]">
              Already registered?{' '}
              <button
                type="button"
                onClick={() => {
                  clearAlerts();
                  setStep('signin');
                }}
                className="text-[#F5C451] font-bold hover:underline cursor-pointer"
              >
                Sign In
              </button>
            </p>
          </form>
        )}

        {/* ================= SIGNUP STEP 2: VERIFY 6-DIGIT OTP ================= */}
        {step === 'signup_otp' && (
          <form onSubmit={handleSignupVerifyOtp} className="space-y-4">
            {otpDeliveryMode === 'preview' && otpPreviewCode && (
              <div className="rounded-2xl bg-amber-500/12 border border-amber-400/40 px-3.5 py-3 text-xs text-amber-100 space-y-1">
                <p className="font-bold text-[#F5C451]">
                  OTP Verification Code (Preview Mode):{' '}
                  <span className="font-mono-num text-base tracking-widest text-white">
                    {otpPreviewCode}
                  </span>
                </p>
                <p className="text-[11px] text-amber-200/80">
                  Add <span className="font-mono-num">RESEND_API_KEY</span> &amp;{' '}
                  <span className="font-mono-num">EMAIL_FROM</span> in Railway Variables to deliver
                  OTPs straight to users&apos; email inboxes.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#C8BEE3]">Enter 6-Digit OTP</label>
              <div className="relative">
                <ShieldCheck className="w-4 h-4 text-[#F5C451] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  autoFocus
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#0D0918] border border-[#F5C451]/45 text-center font-mono-num text-xl font-bold tracking-[0.45em] text-white placeholder:text-[#4F456D] focus:outline-none focus:border-[#F5C451]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || otpCode.length !== 6}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm shadow-[0_8px_24px_rgba(245,196,81,0.28)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-55"
            >
              {submitting ? 'Verifying OTP...' : 'Verify OTP'}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                disabled={resendSeconds > 0 || submitting}
                onClick={() => void handleResendOtp('signup')}
                className="text-[#F5C451] font-semibold hover:underline cursor-pointer disabled:opacity-50 disabled:no-underline"
              >
                {resendSeconds > 0 ? `Resend OTP in ${resendSeconds}s` : 'Resend OTP'}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAlerts();
                  setStep('signup_email');
                }}
                className="text-[#B8AED1] hover:text-white cursor-pointer"
              >
                Change Email
              </button>
            </div>
          </form>
        )}

        {/* ================= SIGNUP STEP 3: LOCKED EMAIL + NAME + USERNAME + PASSWORD ================= */}
        {step === 'signup_profile' && (
          <form onSubmit={handleCompleteEmailSignup} className="space-y-3.5">
            {/* Permanently Locked Verified Email */}
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/35 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Mail className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold text-white truncate">{verifiedEmail}</span>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase shrink-0">
                Verified
              </span>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#C8BEE3]">Full Name</label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your full name"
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

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#C8BEE3]">Create Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create password (min 6 chars)"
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

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#C8BEE3]">Confirm Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white placeholder:text-[#6E6294] focus:outline-none focus:border-[#F5C451]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm shadow-[0_8px_24px_rgba(245,196,81,0.28)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Creating Account...' : 'Create Account & Enter Angel Live'}
            </button>
          </form>
        )}

        {/* ================= SIGN IN VIEW ================= */}
        {step === 'signin' && (
          <div className="space-y-4">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleGoogleContinue()}
              className="w-full min-h-[46px] px-4 rounded-xl bg-white text-[#140D04] hover:bg-neutral-100 active:scale-[0.99] font-semibold text-sm flex items-center justify-center gap-3 transition-all cursor-pointer disabled:opacity-60"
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

            <div className="flex items-center gap-3 text-xs text-[#7E72A3]">
              <span className="h-px flex-1 bg-white/10" />
              <span>or sign in with email</span>
              <span className="h-px flex-1 bg-white/10" />
            </div>

            <form onSubmit={handleEmailSignIn} className="space-y-3.5">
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
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#C8BEE3]">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      clearAlerts();
                      setStep('forgot_email');
                    }}
                    className="text-[11px] font-semibold text-[#F5C451] hover:underline cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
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

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm shadow-[0_8px_24px_rgba(245,196,81,0.28)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Signing In...' : 'Sign In with Email'}
              </button>
            </form>

            <p className="text-center text-xs text-[#B8AED1]">
              Don&apos;t have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  clearAlerts();
                  setStep('signup_email');
                }}
                className="text-[#F5C451] font-bold hover:underline cursor-pointer"
              >
                Create Account with Email
              </button>
            </p>
          </div>
        )}

        {/* ================= FORGOT PASSWORD STEP 1: ENTER EMAIL ================= */}
        {step === 'forgot_email' && (
          <form onSubmit={handleForgotSendOtp} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#C8BEE3]">Registered Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  autoFocus
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[46px] pl-10 pr-3.5 rounded-xl bg-[#0D0918] border border-white/12 text-sm text-white placeholder:text-[#6E6294] focus:outline-none focus:border-[#F5C451]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm shadow-[0_8px_24px_rgba(245,196,81,0.28)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Sending Reset OTP...' : 'Send Password Reset OTP'}
            </button>
          </form>
        )}

        {/* ================= FORGOT PASSWORD STEP 2: VERIFY OTP ================= */}
        {step === 'forgot_otp' && (
          <form onSubmit={handleForgotVerifyOtp} className="space-y-4">
            {otpDeliveryMode === 'preview' && otpPreviewCode && (
              <div className="rounded-2xl bg-amber-500/12 border border-amber-400/40 px-3.5 py-3 text-xs text-amber-100 space-y-1">
                <p className="font-bold text-[#F5C451]">
                  Reset OTP Code (Preview Mode):{' '}
                  <span className="font-mono-num text-base tracking-widest text-white">
                    {otpPreviewCode}
                  </span>
                </p>
                <p className="text-[11px] text-amber-200/80">
                  Add <span className="font-mono-num">RESEND_API_KEY</span> in Railway Variables for
                  direct inbox OTP delivery.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#C8BEE3]">Enter 6-Digit Reset OTP</label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#F5C451] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  autoFocus
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#0D0918] border border-[#F5C451]/45 text-center font-mono-num text-xl font-bold tracking-[0.45em] text-white placeholder:text-[#4F456D] focus:outline-none focus:border-[#F5C451]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || otpCode.length !== 6}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm shadow-[0_8px_24px_rgba(245,196,81,0.28)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-55"
            >
              {submitting ? 'Verifying OTP...' : 'Verify OTP & Reset Password'}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                disabled={resendSeconds > 0 || submitting}
                onClick={() => void handleResendOtp('reset')}
                className="text-[#F5C451] font-semibold hover:underline cursor-pointer disabled:opacity-50 disabled:no-underline"
              >
                {resendSeconds > 0 ? `Resend OTP in ${resendSeconds}s` : 'Resend OTP'}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAlerts();
                  setStep('forgot_email');
                }}
                className="text-[#B8AED1] hover:text-white cursor-pointer"
              >
                Change Email
              </button>
            </div>
          </form>
        )}

        {/* ================= FORGOT PASSWORD STEP 3: RESET LINK DISPATCHED ================= */}
        {step === 'forgot_sent' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-emerald-500/12 border border-emerald-400/35 p-4 text-center space-y-2">
              <CheckCircle2 className="w-9 h-9 text-emerald-400 mx-auto" />
              <p className="text-sm font-bold text-white">OTP Verified!</p>
              <p className="text-xs text-[#D7CEF0] leading-relaxed">
                We sent a secure password reset email to{' '}
                <span className="font-semibold text-[#F5C451]">{verifiedEmail || email}</span>.
                Open that link (check Spam/Promotions if needed) to save your new password, then
                sign in below.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                clearAlerts();
                setEmail(verifiedEmail || email);
                setPassword('');
                setStep('signin');
              }}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm cursor-pointer"
            >
              Back to Sign In
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleResendFirebaseResetLink()}
              className="w-full min-h-[42px] rounded-xl bg-white/8 hover:bg-white/14 text-xs font-semibold text-[#D7CEF0] cursor-pointer disabled:opacity-55"
            >
              {submitting ? 'Sending...' : 'Resend Reset Email'}
            </button>
          </div>
        )}

        {/* ================= INLINE RESET PASSWORD CONFIRMATION (?oobCode=...) ================= */}
        {step === 'reset_confirm' && (
          <form onSubmit={handleConfirmResetPassword} className="space-y-3.5">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#C8BEE3]">New Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoFocus
                  value={newResetPassword}
                  onChange={(e) => setNewResetPassword(e.target.value)}
                  placeholder="Enter new password (6+ chars)"
                  className="w-full min-h-[44px] pl-10 pr-11 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white placeholder:text-[#6E6294] focus:outline-none focus:border-[#F5C451]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center text-[#8C7FB5] hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#C8BEE3]">Confirm New Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#8C7FB5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmResetPassword}
                  onChange={(e) => setConfirmResetPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white placeholder:text-[#6E6294] focus:outline-none focus:border-[#F5C451]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Updating Password...' : 'Save New Password'}
            </button>
          </form>
        )}
        {/* Subtle Official Legal Links */}
        <div className="pt-2 border-t border-white/8 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] text-[#9B8FC0]">
          <button
            type="button"
            onClick={() => setLegalModalPolicy('privacy')}
            className="hover:text-[#F5C451] transition cursor-pointer"
          >
            Privacy Policy
          </button>
          <span className="text-white/20">·</span>
          <button
            type="button"
            onClick={() => setLegalModalPolicy('account-deletion')}
            className="hover:text-[#F5C451] transition cursor-pointer"
          >
            Account Deletion
          </button>
          <span className="text-white/20">·</span>
          <button
            type="button"
            onClick={() => setLegalModalPolicy('child-safety')}
            className="hover:text-[#F5C451] transition cursor-pointer"
          >
            Child Safety
          </button>
          <span className="text-white/20">·</span>
          <button
            type="button"
            onClick={() => setLegalModalPolicy('terms')}
            className="hover:text-[#F5C451] transition cursor-pointer"
          >
            Terms
          </button>
        </div>
      </motion.div>

      {/* Official Legal, Safety & Policies Modal */}
      <LegalPolicyModal
        open={legalModalPolicy !== null}
        initialPolicyId={legalModalPolicy ?? 'terms'}
        onClose={() => setLegalModalPolicy(null)}
        onAcceptTerms={() => {
          setAcceptedTerms(true);
          setLegalModalPolicy(null);
        }}
      />
    </div>
  );
};
