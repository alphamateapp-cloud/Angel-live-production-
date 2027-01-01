import React, { useEffect, useRef, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Coins,
  Crown,
  Diamond,
  Loader2,
  Lock,
  Save,
  ShieldAlert,
  Smartphone,
  Snowflake,
  Unlock,
  UserCog,
  X,
} from 'lucide-react';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { clampString, db, sanitizeId, sanitizeUsername } from '../firebase';
import { useAngelLive } from '../context/AngelLiveContext';
import { getLevelEntry, MAX_ANGEL_LEVEL } from '../data/levelSystem';
import { AngelAvatar } from './AngelAvatar';
import { LevelBadge } from './LevelBadge';
import { BlueTickBadge, KycVerifiedBadge } from './VerificationBadges';
import {
  BLUE_TICK_AUTO_LEVEL,
  MAX_SUPER_VIP_LEVEL,
  MAX_VIP_LEVEL,
} from '../data/vipCharmSystem';
import type { Agency, BannedDevice, PrivateUser, PublicProfile } from '../types/angel';

interface SuperAdminUserEditorProps {
  profile: PublicProfile | null;
  privateRecord: PrivateUser | null;
  agencies: Agency[];
  bannedDevices: BannedDevice[];
  onClose: () => void;
}

export const SuperAdminUserEditor: React.FC<SuperAdminUserEditorProps> = ({
  profile,
  privateRecord,
  agencies,
  bannedDevices,
  onClose,
}) => {
  const {
    hasAdminAccess,
    hasAdminPerm,
    firebaseUser,
    showToast,
    logAdminAction,
  } = useAngelLive();
  const canEditProfile = hasAdminPerm('users.edit');
  const canEditWallet = hasAdminPerm('users.wallet');
  const canBanUser = hasAdminPerm('users.ban');
  const canEditLevels = hasAdminPerm('levels.edit');
  const canManageDevices = hasAdminPerm('devices.manage') || canBanUser;

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [angelId, setAngelId] = useState('');
  const [email, setEmail] = useState('');
  const [bio, setBio] = useState('');
  const [country, setCountry] = useState('');

  const [coins, setCoins] = useState(0);
  const [diamonds, setDiamonds] = useState(0);
  const [coinDeltaInput, setCoinDeltaInput] = useState('10000');
  const [diamondDeltaInput, setDiamondDeltaInput] = useState('5000');
  const [walletFrozen, setWalletFrozen] = useState(false);

  const [level, setLevel] = useState(0);
  const [vipLevel, setVipLevel] = useState(0);
  const [superVipLevel, setSuperVipLevel] = useState(0);
  const [blueTickMode, setBlueTickMode] = useState<'auto' | 'granted' | 'revoked'>('auto');
  const [charmPoints, setCharmPoints] = useState(0);
  const [agencyId, setAgencyId] = useState('');
  const [kycStatus, setKycStatus] = useState<'unverified' | 'pending' | 'verified' | 'rejected'>(
    'unverified'
  );

  const [accountStatus, setAccountStatus] = useState<
    'active' | 'suspended' | 'banned' | 'deactivated' | 'deleted'
  >('active');
  const [statusReason, setStatusReason] = useState('');
  const [suspendedUntil, setSuspendedUntil] = useState('');

  const [deviceIdInput, setDeviceIdInput] = useState('');
  const [deviceBanReasonInput, setDeviceBanReasonInput] = useState(
    'Violation of Angel Live community guidelines'
  );
  const [saving, setSaving] = useState(false);
  const [savingWallet, setSavingWallet] = useState(false);
  const [banningDevice, setBanningDevice] = useState(false);
  const [fetchedPrivate, setFetchedPrivate] = useState<PrivateUser | null>(null);
  const [loadingPrivate, setLoadingPrivate] = useState(false);

  const hydratedUidRef = useRef<string | null>(null);
  const walletHydratedUidRef = useRef<string | null>(null);
  const walletDirtyRef = useRef(false);

  const effectivePrivate = privateRecord ?? fetchedPrivate;

  // Directly load /users/{uid} whenever the editor opens for a user whose private doc isn't in privateMap yet
  useEffect(() => {
    if (!profile) {
      hydratedUidRef.current = null;
      walletHydratedUidRef.current = null;
      walletDirtyRef.current = false;
      setFetchedPrivate(null);
      setLoadingPrivate(false);
      return;
    }

    const uid = sanitizeId(profile.uid);
    if (privateRecord && privateRecord.uid === profile.uid) {
      setFetchedPrivate(privateRecord);
      setLoadingPrivate(false);
      return;
    }

    let cancelled = false;
    setLoadingPrivate(true);
    void getDoc(doc(db, 'users', uid))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setFetchedPrivate(snap.data() as PrivateUser);
        } else {
          setFetchedPrivate(null);
        }
      })
      .catch(() => {
        if (!cancelled) setFetchedPrivate(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPrivate(false);
      });

    return () => {
      cancelled = true;
    };
  }, [profile?.uid, privateRecord?.uid]);

  // Hydrate profile form fields ONLY when opening a different user (prevents live snapshot refreshes from wiping unsaved edits!)
  useEffect(() => {
    if (!profile) return;
    if (hydratedUidRef.current === profile.uid) return;
    hydratedUidRef.current = profile.uid;
    walletHydratedUidRef.current = null;
    walletDirtyRef.current = false;

    setDisplayName(profile.displayName || '');
    setUsername(profile.username || '');
    setAngelId(profile.angelId || '');
    setEmail(effectivePrivate?.email || '');
    setBio(profile.bio || '');
    setCountry(profile.country || '');
    setCoins(effectivePrivate?.coins ?? 0);
    setDiamonds(effectivePrivate?.diamonds ?? 0);
    setWalletFrozen(Boolean(profile.walletFrozen || effectivePrivate?.walletFrozen));
    setLevel(Math.max(0, Math.min(MAX_ANGEL_LEVEL, profile.level || 0)));
    setVipLevel(Math.max(0, Math.min(MAX_VIP_LEVEL, profile.vipLevel || 0)));
    setSuperVipLevel(Math.max(0, Math.min(MAX_SUPER_VIP_LEVEL, profile.superVipLevel || 0)));
    setBlueTickMode(
      profile.blueTickRevoked ? 'revoked' : profile.blueTick ? 'granted' : 'auto'
    );
    setCharmPoints(profile.charmPoints || 0);
    setAgencyId(profile.agencyId || '');
    setKycStatus(profile.kycStatus || 'unverified');
    setAccountStatus(profile.accountStatus || 'active');
    setStatusReason(profile.statusReason || '');
    setSuspendedUntil(profile.suspendedUntil || '');
    setDeviceIdInput(profile.deviceId || effectivePrivate?.deviceId || '');
    if (effectivePrivate) {
      walletHydratedUidRef.current = profile.uid;
    }
  }, [profile, effectivePrivate]);

  // Hydrate private wallet fields ONCE when private doc finishes loading for the opened user
  useEffect(() => {
    if (!profile || !effectivePrivate) return;
    if (walletHydratedUidRef.current === profile.uid) return;
    walletHydratedUidRef.current = profile.uid;
    if (!walletDirtyRef.current) {
      setCoins(effectivePrivate.coins ?? 0);
      setDiamonds(effectivePrivate.diamonds ?? 0);
      setEmail((prev) => prev || effectivePrivate.email || '');
      setWalletFrozen((prev) => prev || Boolean(effectivePrivate.walletFrozen));
      setDeviceIdInput((prev) => prev || effectivePrivate.deviceId || '');
    }
  }, [profile?.uid, effectivePrivate]);

  if (!hasAdminAccess || !profile) return null;

  const isCurrentDeviceBanned = Boolean(
    deviceIdInput && bannedDevices.some((b) => b.deviceId === deviceIdInput)
  );

  const adjustCoins = (delta: number) => {
    walletDirtyRef.current = true;
    setCoins((prev) => Math.max(0, Math.min(10000000000, prev + delta)));
  };

  const adjustDiamonds = (delta: number) => {
    walletDirtyRef.current = true;
    setDiamonds((prev) => Math.max(0, Math.min(10000000000, prev + delta)));
  };

  const buildFreshPrivateUserPayload = (
    uid: string,
    nextCoins: number,
    nextDiamonds: number,
    nextEmail: string,
    nextFrozen: boolean,
    nextDeviceId: string
  ) => ({
    uid,
    email: nextEmail,
    coins: nextCoins,
    diamonds: nextDiamonds,
    ownedFrames: [],
    ownedTags: [],
    ownedGifts: [],
    claimedAchievements: [],
    likedReelIds: [],
    savedReelIds: [],
    savedSounds: [],
    walletFrozen: nextFrozen,
    deviceId: nextDeviceId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const handleQuickSaveWallet = async (kind: 'coins' | 'diamonds') => {
    if (!canEditWallet) {
      showToast('You do not have permission to edit user wallets.', 'error');
      return;
    }
    if (savingWallet || saving) return;
    const uid = sanitizeId(profile.uid);
    const cleanCoins = Math.max(0, Math.min(10000000000, Math.floor(Number(coins) || 0)));
    const cleanDiamonds = Math.max(0, Math.min(10000000000, Math.floor(Number(diamonds) || 0)));
    const cleanEmail = clampString(email, 160);
    const cleanDeviceId = clampString(deviceIdInput.replace(/[^a-zA-Z0-9_-]/g, ''), 64);

    setSavingWallet(true);
    try {
      const privRef = doc(db, 'users', uid);
      let docExists = Boolean(effectivePrivate);
      if (!docExists) {
        const snap = await getDoc(privRef);
        docExists = snap.exists();
        if (docExists) {
          setFetchedPrivate(snap.data() as PrivateUser);
        }
      }

      if (docExists) {
        await updateDoc(privRef, {
          ...(kind === 'coins' ? { coins: cleanCoins } : { diamonds: cleanDiamonds }),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(
          privRef,
          buildFreshPrivateUserPayload(
            uid,
            cleanCoins,
            cleanDiamonds,
            cleanEmail,
            walletFrozen,
            cleanDeviceId
          )
        );
      }

      setFetchedPrivate((prev) =>
        prev
          ? { ...prev, coins: kind === 'coins' ? cleanCoins : prev.coins, diamonds: kind === 'diamonds' ? cleanDiamonds : prev.diamonds }
          : ({
              uid,
              email: cleanEmail,
              coins: cleanCoins,
              diamonds: cleanDiamonds,
              ownedFrames: [],
              ownedTags: [],
              ownedGifts: [],
              claimedAchievements: [],
              likedReelIds: [],
              savedReelIds: [],
              savedSounds: [],
              walletFrozen,
              deviceId: cleanDeviceId,
            } as PrivateUser)
      );
      walletDirtyRef.current = false;

      await logAdminAction(
        kind === 'coins' ? 'UPDATE_USER_COINS' : 'UPDATE_USER_DIAMONDS',
        uid,
        `Updated ${profile.displayName} (@${profile.username}) ${kind === 'coins' ? `Coins -> ${cleanCoins.toLocaleString()}` : `Diamonds -> ${cleanDiamonds.toLocaleString()}`}`
      );
      showToast(
        kind === 'coins'
          ? `Coins saved: ${cleanCoins.toLocaleString()} for ${profile.displayName}`
          : `Diamonds saved: ${cleanDiamonds.toLocaleString()} for ${profile.displayName}`,
        'gold'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : `Failed to update user ${kind}.`,
        'error'
      );
    } finally {
      setSavingWallet(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const cleanName = clampString(displayName, 60);
    const cleanUser = sanitizeUsername(username);
    const cleanAngelId = clampString(angelId.replace(/[^a-zA-Z0-9_-]/g, ''), 24);
    const cleanEmail = clampString(email, 160);
    const cleanBio = clampString(bio, 240);
    const cleanCountry = clampString(country, 48);
    const cleanLevel = Math.max(0, Math.min(MAX_ANGEL_LEVEL, Math.floor(Number(level) || 0)));
    const cleanVip = Math.max(0, Math.min(MAX_VIP_LEVEL, Math.floor(Number(vipLevel) || 0)));
    const cleanSvip = Math.max(
      0,
      Math.min(MAX_SUPER_VIP_LEVEL, Math.floor(Number(superVipLevel) || 0))
    );
    const nextBlueTick = blueTickMode === 'granted';
    const nextBlueTickRevoked = blueTickMode === 'revoked';
    const cleanCharm = Math.max(0, Math.floor(Number(charmPoints) || 0));
    const cleanCoins = Math.max(0, Math.min(10000000000, Math.floor(Number(coins) || 0)));
    const cleanDiamonds = Math.max(0, Math.min(10000000000, Math.floor(Number(diamonds) || 0)));
    const cleanReason = clampString(statusReason, 200);
    const cleanSuspendedUntil = clampString(suspendedUntil, 40);
    const cleanDeviceId = clampString(deviceIdInput.replace(/[^a-zA-Z0-9_-]/g, ''), 64);

    const usernameEdited = username.trim() !== (profile.username || '').trim();
    const angelIdEdited = angelId.trim() !== (profile.angelId || '').trim();

    if (cleanName.length < 1) {
      showToast('Display name cannot be empty.', 'error');
      return;
    }
    if (usernameEdited && cleanUser.length < 2) {
      showToast('Username must be at least 2 valid characters.', 'error');
      return;
    }
    if (angelIdEdited && cleanAngelId.length < 3) {
      showToast('Angel ID must be at least 3 characters.', 'error');
      return;
    }

    const selectedAgency = agencies.find((a) => a.id === agencyId);
    const minXpForLevel = getLevelEntry(cleanLevel).requiredCoins;
    const syncedXp =
      cleanLevel !== (profile.level || 0) ? minXpForLevel : Math.max(profile.xp || 0, minXpForLevel);

    setSaving(true);
    try {
      const batch = writeBatch(db);
      const uid = sanitizeId(profile.uid);
      let hasAnyWrite = false;

      const pubPatch: Record<string, unknown> = {};
      if (canEditProfile) {
        if (cleanName !== (profile.displayName || '')) pubPatch.displayName = cleanName;
        if (usernameEdited && cleanUser.length >= 2 && cleanUser !== (profile.username || '')) {
          pubPatch.username = cleanUser;
        }
        if (angelIdEdited && cleanAngelId.length >= 3 && cleanAngelId !== (profile.angelId || '')) {
          pubPatch.angelId = cleanAngelId;
        }
        if (cleanBio !== (profile.bio || '')) pubPatch.bio = cleanBio;
        if (cleanCountry !== (profile.country || '')) pubPatch.country = cleanCountry;

        const prevBlueTickMode = profile.blueTickRevoked
          ? 'revoked'
          : profile.blueTick
          ? 'granted'
          : 'auto';
        if (blueTickMode !== prevBlueTickMode) {
          pubPatch.blueTick = nextBlueTick;
          pubPatch.blueTickRevoked = nextBlueTickRevoked;
        }

        const nextAgencyId = selectedAgency ? selectedAgency.id : '';
        const nextAgencyName = selectedAgency ? selectedAgency.name : '';
        if (nextAgencyId !== (profile.agencyId || '') || nextAgencyName !== (profile.agencyName || '')) {
          pubPatch.agencyId = nextAgencyId;
          pubPatch.agencyName = nextAgencyName;
        }
        if (kycStatus !== (profile.kycStatus || 'unverified')) pubPatch.kycStatus = kycStatus;
        if (cleanDeviceId !== (profile.deviceId || '')) pubPatch.deviceId = cleanDeviceId;
      }
      if (canEditLevels) {
        if (cleanLevel !== (profile.level || 0)) {
          pubPatch.level = cleanLevel;
          pubPatch.xp = syncedXp;
        }
        if (cleanVip !== (profile.vipLevel || 0)) pubPatch.vipLevel = cleanVip;
        if (cleanSvip !== (profile.superVipLevel || 0)) pubPatch.superVipLevel = cleanSvip;
        if (cleanCharm !== (profile.charmPoints || 0)) pubPatch.charmPoints = cleanCharm;
      }
      if (canEditWallet) {
        if (walletFrozen !== Boolean(profile.walletFrozen)) {
          pubPatch.walletFrozen = walletFrozen;
        }
      }
      if (canBanUser) {
        const nextStatusReason = accountStatus === 'active' ? '' : cleanReason;
        const nextSuspendedUntil = accountStatus === 'suspended' ? cleanSuspendedUntil : '';
        if (
          accountStatus !== (profile.accountStatus || 'active') ||
          nextStatusReason !== (profile.statusReason || '') ||
          nextSuspendedUntil !== (profile.suspendedUntil || '')
        ) {
          pubPatch.accountStatus = accountStatus;
          pubPatch.statusReason = nextStatusReason;
          pubPatch.suspendedUntil = nextSuspendedUntil;
        }
      }

      if (Object.keys(pubPatch).length > 0) {
        pubPatch.updatedAt = serverTimestamp();
        batch.update(doc(db, 'public_profiles', uid), pubPatch);
        hasAnyWrite = true;
      }

      if (canEditWallet || canEditProfile) {
        const privRef = doc(db, 'users', uid);
        let livePrivate = effectivePrivate;
        if (!livePrivate) {
          const snap = await getDoc(privRef);
          if (snap.exists()) {
            livePrivate = snap.data() as PrivateUser;
            setFetchedPrivate(livePrivate);
          }
        }

        const privPatch: Record<string, unknown> = {};
        if (canEditProfile) {
          if (cleanEmail !== (livePrivate?.email || '')) privPatch.email = cleanEmail;
          if (cleanDeviceId !== (livePrivate?.deviceId || '')) privPatch.deviceId = cleanDeviceId;
        }
        if (canEditWallet) {
          if (cleanCoins !== (livePrivate?.coins ?? 0) || !livePrivate) privPatch.coins = cleanCoins;
          if (cleanDiamonds !== (livePrivate?.diamonds ?? 0) || !livePrivate) {
            privPatch.diamonds = cleanDiamonds;
          }
          if (walletFrozen !== Boolean(livePrivate?.walletFrozen)) {
            privPatch.walletFrozen = walletFrozen;
          }
        }

        if (Object.keys(privPatch).length > 0) {
          if (livePrivate) {
            privPatch.updatedAt = serverTimestamp();
            batch.update(privRef, privPatch);
          } else {
            batch.set(
              privRef,
              buildFreshPrivateUserPayload(
                uid,
                cleanCoins,
                cleanDiamonds,
                cleanEmail,
                walletFrozen,
                cleanDeviceId
              )
            );
          }
          hasAnyWrite = true;
        }
      }

      if (!hasAnyWrite) {
        showToast('No changes detected to save.', 'info');
        setSaving(false);
        return;
      }

      await batch.commit();
      walletDirtyRef.current = false;
      await logAdminAction(
        'UPDATE_USER',
        uid,
        `Updated ${cleanName} (@${cleanUser}) | Coins: ${cleanCoins.toLocaleString()}, Diamonds: ${cleanDiamonds.toLocaleString()}, Lv.${cleanLevel}, VIP ${cleanVip}, BlueTick: ${blueTickMode}, Status: ${accountStatus}, Frozen: ${walletFrozen}`
      );
      showToast(`Saved all changes for ${cleanName}`, 'gold');
      onClose();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to save user changes.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDeviceBan = async () => {
    if (!canManageDevices) {
      showToast('You do not have permission to ban or unban devices.', 'error');
      return;
    }
    const cleanDev = clampString(deviceIdInput.replace(/[^a-zA-Z0-9_-]/g, ''), 64);
    if (!cleanDev || cleanDev.length < 4) {
      showToast('Valid Device ID is required to ban or unban device.', 'error');
      return;
    }
    setBanningDevice(true);
    try {
      if (isCurrentDeviceBanned) {
        await deleteDoc(doc(db, 'banned_devices', cleanDev));
        await logAdminAction('UNBAN_DEVICE', cleanDev, `Unbanned device of ${profile.displayName}`);
        showToast(`Device ${cleanDev} unbanned`, 'gold');
      } else {
        const cleanReason =
          clampString(deviceBanReasonInput, 200) || 'Device banned by Super Admin';
        await setDoc(doc(db, 'banned_devices', cleanDev), {
          id: cleanDev,
          deviceId: cleanDev,
          targetUid: sanitizeId(profile.uid),
          targetName: clampString(profile.displayName, 60),
          reason: cleanReason,
          bannedBy: clampString(firebaseUser?.email || 'Super Admin', 160),
          createdAt: serverTimestamp(),
        });
        await logAdminAction(
          'BAN_DEVICE',
          cleanDev,
          `Banned device of ${profile.displayName}: ${cleanReason}`
        );
        showToast(`Device ${cleanDev} permanently banned`, 'error');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not update device ban status.',
        'error'
      );
    } finally {
      setBanningDevice(false);
    }
  };

  const parsedCoinStep = Math.max(1, Math.floor(Number(coinDeltaInput) || 0));
  const parsedDiamondStep = Math.max(1, Math.floor(Number(diamondDeltaInput) || 0));

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[94vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#120D22] border border-[#F5C451]/30 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 bg-[#18112E] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AngelAvatar
              src={profile.avatarUrl}
              name={profile.displayName}
              size="sm"
              frameId={profile.activeFrameId}
              showBlueTick={
                blueTickMode === 'granted' ||
                (blueTickMode === 'auto' && level >= BLUE_TICK_AUTO_LEVEL)
              }
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-base font-bold text-white truncate">
                  {profile.displayName}
                </h3>
                {kycStatus === 'verified' && <KycVerifiedBadge compact />}
                <LevelBadge level={level} size="sm" />
              </div>
              <p className="text-[11px] text-[#9B8FC0] truncate font-mono-num">
                @{profile.username} · {profile.angelId} · UID: {profile.uid.slice(0, 10)}…
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close user editor"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#B8AED1] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* 1. Identity & Account Details */}
          <section className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
              <UserCog className="w-4 h-4" />
              Identity &amp; Profile Details
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#C8BEE3]">Display Name</label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white focus:outline-none focus:border-[#F5C451]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#C8BEE3]">Username</label>
                <input
                  type="text"
                  required
                  maxLength={30}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white focus:outline-none focus:border-[#F5C451]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#C8BEE3]">
                  Account Email (Record)
                </label>
                <input
                  type="email"
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@example.com"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white focus:outline-none focus:border-[#F5C451]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#C8BEE3]">Angel ID</label>
                <input
                  type="text"
                  required
                  maxLength={24}
                  value={angelId}
                  onChange={(e) => setAngelId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-[#F5C451] focus:outline-none focus:border-[#F5C451]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#C8BEE3]">Country</label>
                <input
                  type="text"
                  maxLength={48}
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="Pakistan"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white focus:outline-none focus:border-[#F5C451]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#C8BEE3]">Assigned Agency</label>
                <select
                  value={agencyId}
                  onChange={(e) => setAgencyId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white focus:outline-none focus:border-[#F5C451]"
                >
                  <option value="">No Agency</option>
                  {agencies.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#C8BEE3]">Bio</label>
              <input
                type="text"
                maxLength={240}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white focus:outline-none focus:border-[#F5C451]"
              />
            </div>
          </section>

          {/* 2. Wallet: Coins Add/Deduct, Diamonds Add/Deduct, Freeze */}
          <section className="rounded-2xl bg-[#191230] border border-[#F5C451]/25 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
                <Coins className="w-4 h-4" />
                Wallet, Coins &amp; Freeze Controls
              </h4>
              <button
                type="button"
                onClick={() => setWalletFrozen((v) => !v)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
                  walletFrozen
                    ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                    : 'bg-white/5 border-white/12 text-[#B8AED1] hover:text-white'
                }`}
              >
                <Snowflake className="w-3.5 h-3.5" />
                {walletFrozen ? 'Wallet FROZEN (Tap to Unfreeze)' : 'Freeze Wallet'}
              </button>
            </div>

            {loadingPrivate ? (
              <p className="text-[11px] text-[#C8BEE3] bg-white/[0.04] border border-white/10 rounded-xl px-3 py-2 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F5C451]" />
                Loading user&apos;s wallet balance...
              </p>
            ) : !effectivePrivate ? (
              <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
                Private wallet document is not yet initialized — saving coins will automatically initialize it.
              </p>
            ) : null}

            {/* Gold Coins Controls */}
            <div className="rounded-xl bg-[#0E0A1B] border border-white/8 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F5C451] flex items-center gap-1.5">
                  <Coins className="w-4 h-4" />
                  Gold Coins Balance
                </span>
                <input
                  type="number"
                  min={0}
                  max={10000000000}
                  value={coins}
                  onChange={(e) => {
                    walletDirtyRef.current = true;
                    setCoins(Math.max(0, Math.floor(Number(e.target.value) || 0)));
                  }}
                  className="w-40 min-h-[36px] px-2.5 rounded-lg bg-[#16102A] border border-[#F5C451]/40 text-right font-mono-num text-sm font-bold text-[#F5C451]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={coinDeltaInput}
                  onChange={(e) => setCoinDeltaInput(e.target.value)}
                  className="flex-1 min-w-[110px] min-h-[36px] px-2.5 rounded-lg bg-[#16102A] border border-white/10 font-mono-num text-xs text-white"
                  placeholder="Amount"
                />
                <button
                  type="button"
                  onClick={() => adjustCoins(parsedCoinStep)}
                  className="min-h-[36px] px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold cursor-pointer"
                >
                  + Add Coins
                </button>
                <button
                  type="button"
                  onClick={() => adjustCoins(-parsedCoinStep)}
                  className="min-h-[36px] px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-bold cursor-pointer"
                >
                  - Deduct
                </button>
                {canEditWallet && (
                  <button
                    type="button"
                    disabled={savingWallet || saving}
                    onClick={() => void handleQuickSaveWallet('coins')}
                    className="min-h-[36px] px-3 rounded-lg bg-[#F5C451] hover:brightness-110 text-[#140D04] text-xs font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {savingWallet ? 'Saving...' : 'Apply Coins'}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[10000, 50000, 100000, 1000000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => adjustCoins(amt)}
                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-[#F5C451]/15 text-[10px] font-mono-num font-bold text-[#F5C451] cursor-pointer"
                  >
                    +{(amt / 1000).toLocaleString()}K
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    walletDirtyRef.current = true;
                    setCoins(0);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-[10px] font-bold text-rose-300 cursor-pointer ml-auto"
                >
                  Reset 0
                </button>
              </div>
            </div>

            {/* Diamonds Controls */}
            <div className="rounded-xl bg-[#0E0A1B] border border-white/8 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#C084FC] flex items-center gap-1.5">
                  <Diamond className="w-4 h-4" />
                  Earning Diamonds
                </span>
                <input
                  type="number"
                  min={0}
                  max={10000000000}
                  value={diamonds}
                  onChange={(e) => {
                    walletDirtyRef.current = true;
                    setDiamonds(Math.max(0, Math.floor(Number(e.target.value) || 0)));
                  }}
                  className="w-40 min-h-[36px] px-2.5 rounded-lg bg-[#16102A] border border-[#C084FC]/40 text-right font-mono-num text-sm font-bold text-[#E5D4FF]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={diamondDeltaInput}
                  onChange={(e) => setDiamondDeltaInput(e.target.value)}
                  className="flex-1 min-w-[110px] min-h-[36px] px-2.5 rounded-lg bg-[#16102A] border border-white/10 font-mono-num text-xs text-white"
                  placeholder="Amount"
                />
                <button
                  type="button"
                  onClick={() => adjustDiamonds(parsedDiamondStep)}
                  className="min-h-[36px] px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold cursor-pointer"
                >
                  + Add
                </button>
                <button
                  type="button"
                  onClick={() => adjustDiamonds(-parsedDiamondStep)}
                  className="min-h-[36px] px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-bold cursor-pointer"
                >
                  - Deduct
                </button>
                {canEditWallet && (
                  <button
                    type="button"
                    disabled={savingWallet || saving}
                    onClick={() => void handleQuickSaveWallet('diamonds')}
                    className="min-h-[36px] px-3 rounded-lg bg-[#9B5CFF] hover:brightness-110 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {savingWallet ? 'Saving...' : 'Apply'}
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* 3. Level (0-50), VIP (0-12), Super VIP (0-6), Charm, KYC & Blue Tick */}
          <section className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#C084FC] flex items-center gap-1.5">
              <Crown className="w-4 h-4" />
              Level (0–50), VIP (0–12), Super VIP (0–6), Blue Tick &amp; KYC
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#C8BEE3]">Level (0–50)</label>
                <input
                  type="number"
                  min={0}
                  max={MAX_ANGEL_LEVEL}
                  value={level}
                  onChange={(e) =>
                    setLevel(Math.max(0, Math.min(MAX_ANGEL_LEVEL, Number(e.target.value) || 0)))
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num font-bold text-[#F5C451]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#C8BEE3]">VIP (0–12)</label>
                <input
                  type="number"
                  min={0}
                  max={MAX_VIP_LEVEL}
                  value={vipLevel}
                  onChange={(e) =>
                    setVipLevel(Math.max(0, Math.min(MAX_VIP_LEVEL, Number(e.target.value) || 0)))
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num font-bold text-[#C084FC]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#C8BEE3]">Super VIP (0–6)</label>
                <input
                  type="number"
                  min={0}
                  max={MAX_SUPER_VIP_LEVEL}
                  value={superVipLevel}
                  onChange={(e) =>
                    setSuperVipLevel(
                      Math.max(0, Math.min(MAX_SUPER_VIP_LEVEL, Number(e.target.value) || 0))
                    )
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num font-bold text-[#E879F9]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#C8BEE3]">Charm Points</label>
                <input
                  type="number"
                  min={0}
                  value={charmPoints}
                  onChange={(e) => setCharmPoints(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#C8BEE3]">KYC Status</label>
                <select
                  value={kycStatus}
                  onChange={(e) =>
                    setKycStatus(
                      e.target.value as 'unverified' | 'pending' | 'verified' | 'rejected'
                    )
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                >
                  <option value="unverified">Unverified</option>
                  <option value="pending">Pending</option>
                  <option value="verified">Verified</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
            </div>

            {/* Blue Tick Admin Control */}
            <div className="rounded-xl bg-[#0B0814] border border-sky-400/25 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BlueTickBadge size="sm" />
                  <div>
                    <p className="text-xs font-bold text-white">Blue Tick Verification Control</p>
                    <p className="text-[10px] text-[#9B8FC0]">
                      Auto-unlocks at Level {BLUE_TICK_AUTO_LEVEL}+, or Admin can grant/remove anytime
                    </p>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setBlueTickMode('granted')}
                  className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    blueTickMode === 'granted'
                      ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                      : 'bg-white/[0.04] border-white/10 text-[#B8AED1] hover:text-white'
                  }`}
                >
                  Grant Blue Tick
                </button>
                <button
                  type="button"
                  onClick={() => setBlueTickMode('auto')}
                  className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    blueTickMode === 'auto'
                      ? 'bg-[#F5C451]/20 border-[#F5C451] text-[#F5C451]'
                      : 'bg-white/[0.04] border-white/10 text-[#B8AED1] hover:text-white'
                  }`}
                >
                  Auto (Lv.{BLUE_TICK_AUTO_LEVEL}+)
                </button>
                <button
                  type="button"
                  onClick={() => setBlueTickMode('revoked')}
                  className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    blueTickMode === 'revoked'
                      ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                      : 'bg-white/[0.04] border-white/10 text-[#B8AED1] hover:text-white'
                  }`}
                >
                  Remove Tick
                </button>
              </div>
            </div>
          </section>

          {/* 4. Account Enforcement: Active / ID Suspend / ID Ban */}
          <section className="rounded-2xl bg-rose-950/20 border border-rose-500/30 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" />
              ID Enforcement (Active / Suspend / Permanent Ban)
            </h4>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  {
                    id: 'active',
                    label: 'Active ID',
                    icon: CheckCircle2,
                    activeClass: 'bg-emerald-500/20 border-emerald-400 text-emerald-200',
                  },
                  {
                    id: 'suspended',
                    label: 'ID Suspend',
                    icon: Lock,
                    activeClass: 'bg-amber-500/20 border-amber-400 text-amber-200',
                  },
                  {
                    id: 'banned',
                    label: 'ID Ban',
                    icon: Ban,
                    activeClass: 'bg-rose-600/25 border-rose-400 text-rose-200',
                  },
                ] as const
              ).map(({ id, label, icon: Icon, activeClass }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAccountStatus(id)}
                  className={`min-h-[44px] rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    accountStatus === id
                      ? activeClass
                      : 'bg-[#0B0814] border-white/10 text-[#9B8FC0] hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </div>

            {accountStatus !== 'active' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-[11px] font-semibold text-rose-200">
                    Suspension / Ban Reason (Shown to User)
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={statusReason}
                    onChange={(e) => setStatusReason(e.target.value)}
                    placeholder="e.g. Policy violation, spam, or abusive behavior"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-rose-500/35 text-xs text-white"
                  />
                </div>
                {accountStatus === 'suspended' && (
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[11px] font-semibold text-amber-200">
                      Suspended Until (Date / Note)
                    </label>
                    <input
                      type="date"
                      value={suspendedUntil}
                      onChange={(e) => setSuspendedUntil(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-amber-500/35 text-xs text-white"
                    />
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 5. Hardware / Browser Device Ban */}
          <section className="rounded-2xl bg-[#161028] border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#E0D7F7] flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-rose-400" />
                Device Ban Control
              </h4>
              {isCurrentDeviceBanned && (
                <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-200 text-[10px] font-bold">
                  DEVICE BANNED
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#9B8FC0]">User Device ID</label>
                <input
                  type="text"
                  maxLength={64}
                  value={deviceIdInput}
                  onChange={(e) => setDeviceIdInput(e.target.value)}
                  placeholder="No device recorded yet"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/10 text-xs font-mono-num text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#9B8FC0]">Device Ban Reason</label>
                <input
                  type="text"
                  maxLength={200}
                  value={deviceBanReasonInput}
                  onChange={(e) => setDeviceBanReasonInput(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/10 text-xs text-white"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={banningDevice || !deviceIdInput}
              onClick={() => void handleToggleDeviceBan()}
              className={`w-full min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-2 border transition-all cursor-pointer disabled:opacity-50 ${
                isCurrentDeviceBanned
                  ? 'bg-emerald-500/18 hover:bg-emerald-500/28 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-600/25 hover:bg-rose-600/35 border-rose-500/45 text-rose-200'
              }`}
            >
              {isCurrentDeviceBanned ? (
                <>
                  <Unlock className="w-4 h-4" />
                  {banningDevice ? 'Unbanning Device...' : 'Unban This Device'}
                </>
              ) : (
                <>
                  <Ban className="w-4 h-4" />
                  {banningDevice ? 'Banning Device...' : 'Permanently Ban This Device'}
                </>
              )}
            </button>
          </section>

          {/* Footer Save CTA */}
          <div className="pt-2 flex items-center justify-end gap-2.5 sticky bottom-0 bg-[#120D22]/95 py-3 border-t border-white/8">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 rounded-xl bg-white/6 hover:bg-white/12 text-xs font-bold text-[#D7CEF0] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-xs flex items-center gap-2 hover:brightness-110 disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving All Changes...' : 'Save User Controls'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
