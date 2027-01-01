import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Phone,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { clampString, sanitizeUsername } from '../firebase';
import { AngelAvatar } from './AngelAvatar';

interface EditProfileModalProps {
  open: boolean;
  onClose: () => void;
}

const MAX_AVATAR_DATA_URL_CHARS = 28000;

async function compressProfilePhoto(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unsupported image format. Please choose a JPG, PNG, or WebP photo.'));
    image.src = dataUrl;
  });

  const sizes = [160, 128, 96];
  const qualities = [0.82, 0.7, 0.58, 0.45];

  for (const dim of sizes) {
    const canvas = document.createElement('canvas');
    canvas.width = dim;
    canvas.height = dim;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is unavailable in this browser.');

    const minSide = Math.min(img.width, img.height);
    const sx = Math.max(0, Math.floor((img.width - minSide) / 2));
    const sy = Math.max(0, Math.floor((img.height - minSide) / 2));
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, dim, dim);

    for (const q of qualities) {
      const webp = canvas.toDataURL('image/webp', q);
      if (webp.startsWith('data:image/webp') && webp.length <= MAX_AVATAR_DATA_URL_CHARS) {
        return webp;
      }
      const jpeg = canvas.toDataURL('image/jpeg', q);
      if (jpeg.length <= MAX_AVATAR_DATA_URL_CHARS) {
        return jpeg;
      }
    }
  }

  throw new Error('Selected photo is too complex to compress. Try a smaller or simpler image.');
}

export const EditProfileModal: React.FC<EditProfileModalProps> = ({ open, onClose }) => {
  const {
    currentUser,
    privateUser,
    updateMyProfile,
    updatePrivateContact,
    updateAccountPassword,
    showToast,
  } = useAngelLive();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [ageInput, setAgeInput] = useState('');
  const [country, setCountry] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [avatarUrlDraft, setAvatarUrlDraft] = useState('');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setDisplayName(currentUser.displayName || '');
    setUsername(currentUser.username || '');
    setBio(currentUser.bio || '');
    setAgeInput(currentUser.age && currentUser.age > 0 ? String(currentUser.age) : '');
    setCountry(currentUser.country || '');
    setPhoneNumber(privateUser.phoneNumber || '');
    setAvatarUrl(currentUser.avatarUrl || '');
    setAvatarUrlDraft(
      currentUser.avatarUrl && !currentUser.avatarUrl.startsWith('data:')
        ? currentUser.avatarUrl
        : ''
    );
    setShowUrlInput(false);
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setError(null);
  }, [open, currentUser, privateUser.phoneNumber]);

  if (!open) return null;

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please pick a valid image file (JPG, PNG, or WebP).');
      return;
    }
    setError(null);
    setUploadingPhoto(true);
    try {
      const compressed = await compressProfilePhoto(file);
      setAvatarUrl(compressed);
      setShowUrlInput(false);
      showToast('Photo ready — tap Save Changes to apply', 'info');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process selected photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleApplyUrl = () => {
    const trimmed = avatarUrlDraft.trim();
    if (!trimmed) {
      setAvatarUrl('');
      setShowUrlInput(false);
      return;
    }
    if (!/^https?:\/\//i.test(trimmed)) {
      setError('Image URL must start with http:// or https://');
      return;
    }
    setError(null);
    setAvatarUrl(clampString(trimmed, 500));
    setShowUrlInput(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = clampString(displayName, 60);
    if (cleanName.length < 1) {
      setError('Please enter your display name.');
      return;
    }

    const usernameEdited = username.trim() !== (currentUser.username || '').trim();
    const cleanUsername = sanitizeUsername(username);
    if (usernameEdited && cleanUsername.length < 2) {
      setError('Username must be at least 2 characters (letters, numbers, _ or .).');
      return;
    }

    let parsedAge = 0;
    if (ageInput.trim() !== '') {
      const num = Number(ageInput.trim());
      if (!Number.isInteger(num) || num < 13 || num > 120) {
        setError('Age must be between 13 and 120 (or leave blank).');
        return;
      }
      parsedAge = num;
    }

    const cleanPhone = phoneNumber.trim();
    if (cleanPhone && cleanPhone.replace(/[^0-9]/g, '').length < 7) {
      setError('Please enter a valid phone number (at least 7 digits) or leave it blank.');
      return;
    }

    const wantsPasswordUpdate = newPassword.trim().length > 0 || confirmPassword.trim().length > 0;
    if (wantsPasswordUpdate) {
      if (newPassword.length < 6) {
        setError('New password must be at least 6 characters long.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setError('New password and confirmation do not match.');
        return;
      }
    }

    setSaving(true);
    try {
      const patch: Record<string, unknown> = {};
      if (cleanName !== (currentUser.displayName || '')) {
        patch.displayName = cleanName;
      }
      if (cleanUsername.length >= 2 && cleanUsername !== (currentUser.username || '')) {
        patch.username = cleanUsername;
      }
      const cleanBio = clampString(bio, 240);
      if (cleanBio !== (currentUser.bio || '')) {
        patch.bio = cleanBio;
      }
      if (parsedAge !== (currentUser.age || 0)) {
        patch.age = parsedAge;
      }
      const cleanCountry = clampString(country, 48);
      if (cleanCountry !== (currentUser.country || '')) {
        patch.country = cleanCountry;
      }
      if (avatarUrl !== (currentUser.avatarUrl || '')) {
        patch.avatarUrl = avatarUrl;
      }

      if (Object.keys(patch).length > 0) {
        await updateMyProfile(patch);
      }

      if (cleanPhone !== (privateUser.phoneNumber || '')) {
        await updatePrivateContact({ phoneNumber: cleanPhone });
      }

      if (wantsPasswordUpdate) {
        await updateAccountPassword(newPassword);
      }

      showToast('Profile updated successfully', 'gold');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] bg-[#130D24] border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.75)] flex flex-col">
        {/* Sticky Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-[#130D24]/95 backdrop-blur-md border-b border-white/10">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Edit Profile</h2>
            <p className="text-[11px] text-[#A89EC2]">
              Update photo, name, bio, age, phone & password
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit profile"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          {error && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed">
              {error}
            </div>
          )}

          {/* Profile Picture Picker */}
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex flex-col items-center">
            <div className="relative">
              <AngelAvatar
                src={avatarUrl}
                name={displayName || currentUser.displayName || 'Angel'}
                size="lg"
                frameId={currentUser.activeFrameId}
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => fileInputRef.current?.click()}
                aria-label="Upload profile photo"
                className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-gradient-to-br from-[#F5C451] to-[#EAB308] text-[#140B24] shadow-lg flex items-center justify-center border-2 border-[#130D24] hover:brightness-110 transition"
              >
                {uploadingPhoto ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoSelect}
                className="hidden"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-[#9B5CFF]/25 border border-[#C084FC]/40 text-xs font-semibold text-white hover:bg-[#9B5CFF]/35 transition inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5 text-[#E9D5FF]" />
                {uploadingPhoto ? 'Processing...' : 'Upload Photo'}
              </button>
              <button
                type="button"
                onClick={() => setShowUrlInput((v) => !v)}
                className="px-3 py-1.5 rounded-xl bg-white/8 border border-white/15 text-xs font-semibold text-[#D6CEEA] hover:bg-white/15 transition inline-flex items-center gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5" />
                Image URL
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarUrl('');
                    setAvatarUrlDraft('');
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-rose-500/15 border border-rose-400/25 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 transition inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              )}
            </div>

            {showUrlInput && (
              <div className="mt-3 w-full flex gap-2">
                <input
                  type="url"
                  value={avatarUrlDraft}
                  onChange={(e) => setAvatarUrlDraft(e.target.value)}
                  placeholder="https://example.com/photo.jpg"
                  className="flex-1 rounded-xl bg-[#0D081B] border border-white/15 px-3 py-2 text-xs text-white placeholder:text-[#7E739C] focus:outline-none focus:border-[#C084FC]"
                />
                <button
                  type="button"
                  onClick={handleApplyUrl}
                  className="px-3 py-2 rounded-xl bg-[#F5C451] text-[#140B24] text-xs font-bold hover:brightness-110 transition"
                >
                  Apply
                </button>
              </div>
            )}
          </div>

          {/* Display Name */}
          <div>
            <label className="block text-xs font-semibold text-[#D6CEEA] mb-1.5">
              Name
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#8E82AD] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                maxLength={60}
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your display name"
                className="w-full rounded-xl bg-white/[0.06] border border-white/15 pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-[#7E739C] focus:outline-none focus:border-[#F5C451]"
              />
            </div>
          </div>

          {/* Username */}
          <div>
            <label className="block text-xs font-semibold text-[#D6CEEA] mb-1.5">
              Username
            </label>
            <div className="relative">
              <span className="text-sm font-bold text-[#C084FC] absolute left-3.5 top-1/2 -translate-y-1/2">
                @
              </span>
              <input
                type="text"
                maxLength={30}
                required
                value={username}
                onChange={(e) => setUsername(sanitizeUsername(e.target.value))}
                placeholder="angel_star"
                className="w-full rounded-xl bg-white/[0.06] border border-white/15 pl-9 pr-3.5 py-2.5 text-sm text-white placeholder:text-[#7E739C] focus:outline-none focus:border-[#C084FC]"
              />
            </div>
            <p className="text-[10px] text-[#8E82AD] mt-1">
              Letters, numbers, underscores (_) and dots (.) only.
            </p>
          </div>

          {/* Description / Bio */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-[#D6CEEA]">
                Description / Bio
              </label>
              <span className="text-[10px] text-[#8E82AD]">{bio.length}/240</span>
            </div>
            <textarea
              rows={3}
              maxLength={240}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Write something about yourself..."
              className="w-full rounded-xl bg-white/[0.06] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-[#7E739C] focus:outline-none focus:border-[#C084FC] resize-none"
            />
          </div>

          {/* Age & Country */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#D6CEEA] mb-1.5">
                Age
              </label>
              <input
                type="number"
                min={13}
                max={120}
                value={ageInput}
                onChange={(e) => setAgeInput(e.target.value)}
                placeholder="e.g. 22"
                className="w-full rounded-xl bg-white/[0.06] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-[#7E739C] focus:outline-none focus:border-[#F5C451]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D6CEEA] mb-1.5">
                Country
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-[#8E82AD] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  maxLength={48}
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="Pakistan"
                  className="w-full rounded-xl bg-white/[0.06] border border-white/15 pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-[#7E739C] focus:outline-none focus:border-[#C084FC]"
                />
              </div>
            </div>
          </div>

          {/* Private Phone Number */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-[#D6CEEA]">
                Phone Number
              </label>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-400/25 px-2 py-0.5 rounded-full">
                <Lock className="w-2.5 h-2.5" />
                Private
              </span>
            </div>
            <div className="relative">
              <Phone className="w-4 h-4 text-[#8E82AD] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                maxLength={24}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+92 300 1234567"
                className="w-full rounded-xl bg-white/[0.06] border border-white/15 pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-[#7E739C] focus:outline-none focus:border-emerald-400/70"
              />
            </div>
            <p className="text-[10px] text-[#8E82AD] mt-1">
              Stored privately on your account — never shown on your public profile.
            </p>
          </div>

          {/* Optional Password Change */}
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#F5C451]" />
                <span className="text-xs font-bold text-white">Change Password</span>
              </div>
              <span className="text-[10px] text-[#8E82AD]">Optional</span>
            </div>

            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 6 characters)"
                autoComplete="new-password"
                className="w-full rounded-xl bg-[#0D081B] border border-white/15 pl-3.5 pr-10 py-2.5 text-sm text-white placeholder:text-[#7E739C] focus:outline-none focus:border-[#F5C451]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A89EC2] hover:text-white"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {newPassword.length > 0 && (
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                autoComplete="new-password"
                className="w-full rounded-xl bg-[#0D081B] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-[#7E739C] focus:outline-none focus:border-[#F5C451]"
              />
            )}
          </div>

          {/* Footer CTA */}
          <div className="pt-1 flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 rounded-2xl bg-white/8 hover:bg-white/15 text-sm font-semibold text-[#D6CEEA] transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingPhoto}
              className="flex-[1.5] py-3 rounded-2xl bg-gradient-to-r from-[#F5C451] via-[#FDE68A] to-[#EAB308] text-[#140B24] text-sm font-extrabold shadow-[0_10px_28px_rgba(245,196,81,0.35)] hover:brightness-105 disabled:opacity-60 transition inline-flex items-center justify-center gap-2"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  Save Changes
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
