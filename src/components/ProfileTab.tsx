import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  Award,
  Bell,
  Bookmark,
  Building2,
  Camera,
  ChevronRight,
  Coins,
  Crown,
  Diamond,
  Globe,
  Heart,
  Loader2,
  Lock,
  MessageCircle,
  Pencil,
  Play,
  Plus,
  Settings,
  Share2,
  Shield,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { db } from '../firebase';
import { useAngelLive } from '../context/AngelLiveContext';
import { isVideoMediaUrl, resolveServerMediaUrl } from '../config/api';
import { formatCompactNumber, STORE_TAGS } from '../data/angelCatalog';
import { AngelAvatar } from './AngelAvatar';
import { CharmSystemModal } from './CharmSystemModal';
import { CpBondModal } from './CpBondModal';
import { EditProfileModal } from './EditProfileModal';
import { ShareProfileModal } from './ShareProfileModal';
import { KycVerifiedBadge, StaffRoleBadges, VipRibbonBadge } from './VerificationBadges';
import { VipSystemModal } from './VipSystemModal';
import { WalletModal } from './WalletModal';
import { HostAgencyPortalModal } from './HostAgencyPortalModal';
import { CoinSellerPortalModal } from './CoinSellerPortalModal';
import { LevelBadge } from './LevelBadge';
import { LevelDetailsModal } from './LevelDetailsModal';
import { getLevelProgress } from '../data/levelSystem';
import {
  getCharmProgress,
  getEffectiveSuperVipLevel,
  getEffectiveVipLevel,
  hasEffectiveBlueTick,
  isKycVerified,
} from '../data/vipCharmSystem';
import type { PublicProfile, Reel } from '../types/angel';

const MAX_COVER_DATA_URL_CHARS = 54000;

async function compressCoverPhoto(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected cover image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unsupported cover image format.'));
    image.src = dataUrl;
  });

  const targetDims: [number, number][] = [
    [640, 260],
    [520, 210],
    [420, 170],
  ];
  const qualities = [0.8, 0.68, 0.56, 0.45];

  for (const [w, h] of targetDims) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing unavailable.');

    const targetRatio = w / h;
    const srcRatio = img.width / img.height;
    let sx = 0;
    let sy = 0;
    let sw = img.width;
    let sh = img.height;
    if (srcRatio > targetRatio) {
      sw = Math.floor(img.height * targetRatio);
      sx = Math.floor((img.width - sw) / 2);
    } else {
      sh = Math.floor(img.width / targetRatio);
      sy = Math.floor((img.height - sh) / 2);
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);

    for (const q of qualities) {
      const webp = canvas.toDataURL('image/webp', q);
      if (webp.startsWith('data:image/webp') && webp.length <= MAX_COVER_DATA_URL_CHARS) {
        return webp;
      }
      const jpeg = canvas.toDataURL('image/jpeg', q);
      if (jpeg.length <= MAX_COVER_DATA_URL_CHARS) {
        return jpeg;
      }
    }
  }
  throw new Error('Cover photo is too large. Please pick a simpler image.');
}

interface ProfileTabProps {
  viewedProfile?: PublicProfile | null;
  onCloseViewed?: () => void;
  onOpenReel: (reel: Reel) => void;
  onOpenStore: () => void;
  onMessageUser: (profile: PublicProfile) => void;
  onOpenNotifications?: () => void;
  onOpenSettings?: () => void;
  onOpenSuperAdmin?: () => void;
}

/** Custom crisp High-Five emblem for Friends CP Bond */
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

export const ProfileTab: React.FC<ProfileTabProps> = ({
  viewedProfile,
  onCloseViewed,
  onOpenReel,
  onMessageUser,
  onOpenNotifications,
  onOpenSettings,
  onOpenSuperAdmin,
}) => {
  const {
    currentUser,
    privateUser,
    allUsers,
    myHostAgency,
    myCoinSellerAgency,
    coinSellers,
    isSuperAdmin,
    hasAdminAccess,
    isAngelAdmin,
    isAngelOfficial,
    isOfficialModerator,
    reels,
    privateReels,
    incomingCpRequests,
    sessionMediaMap,
    getFollowStatus,
    toggleFollow,
    updateMyProfile,
    equipVipOrSvipFrame,
    toggleReelVisibility,
    showToast,
  } = useAngelLive();

  const isOwnProfile = !viewedProfile || viewedProfile.uid === currentUser.uid;
  const [fetchedViewedProfile, setFetchedViewedProfile] = useState<PublicProfile | null>(null);
  const liveViewedFromUsers = useMemo(
    () =>
      !isOwnProfile && viewedProfile
        ? allUsers.find((u) => u.uid === viewedProfile.uid) || null
        : null,
    [isOwnProfile, viewedProfile, allUsers]
  );

  // Live-fetch visited user's public_profiles doc so Admin / Official / Moderator badges are always fresh
  useEffect(() => {
    const targetUid = !isOwnProfile ? viewedProfile?.uid : undefined;
    if (!targetUid) {
      setFetchedViewedProfile(null);
      return;
    }
    let cancelled = false;
    void getDoc(doc(db, 'public_profiles', targetUid))
      .then((snap) => {
        if (!cancelled && snap.exists()) {
          setFetchedViewedProfile(snap.data() as PublicProfile);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isOwnProfile, viewedProfile?.uid]);

  const profile: PublicProfile = isOwnProfile
    ? currentUser
    : fetchedViewedProfile && fetchedViewedProfile.uid === viewedProfile?.uid
    ? { ...viewedProfile, ...fetchedViewedProfile }
    : liveViewedFromUsers
    ? { ...viewedProfile, ...liveViewedFromUsers }
    : viewedProfile;

  const profileIsAdmin = Boolean(profile.isAngelAdmin || (isOwnProfile && isAngelAdmin));
  const profileIsOfficial = Boolean(profile.isAngelOfficial || (isOwnProfile && isAngelOfficial));
  const profileIsMod = Boolean(
    profile.isOfficialModerator || (isOwnProfile && isOfficialModerator && !isSuperAdmin)
  );

  const coverFileRef = useRef<HTMLInputElement | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);

  const [videoTab, setVideoTab] = useState<'uploaded' | 'saved' | 'liked' | 'private'>('uploaded');
  const [cpModalOpen, setCpModalOpen] = useState(false);
  const [agencyModalOpen, setAgencyModalOpen] = useState(false);
  const [coinSellerModalOpen, setCoinSellerModalOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [walletInitialTab, setWalletInitialTab] = useState<'gifting' | 'earning'>('gifting');
  const [levelModalOpen, setLevelModalOpen] = useState(false);
  const [vipModalOpen, setVipModalOpen] = useState(false);
  const [charmModalOpen, setCharmModalOpen] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [shareProfileOpen, setShareProfileOpen] = useState(false);
  const [previewPrivateReel, setPreviewPrivateReel] = useState<Reel | null>(null);

  const activeTag = STORE_TAGS.find((t) => t.id === profile.activeTagId);
  const isBestieBond = profile.cpBondType === 'bestie';
  const [fetchedCpPartner, setFetchedCpPartner] = useState<PublicProfile | null>(null);
  const cpPartnerFromList = useMemo(
    () => allUsers.find((u) => u.uid === profile.cpPartnerId) || null,
    [allUsers, profile.cpPartnerId]
  );

  // If CP partner isn't in the first loaded users slice, fetch their live profile directly so DP attaches immediately
  useEffect(() => {
    const partnerUid = profile.cpPartnerId;
    if (!partnerUid || cpPartnerFromList) {
      setFetchedCpPartner(null);
      return;
    }
    let cancelled = false;
    void getDoc(doc(db, 'public_profiles', partnerUid))
      .then((snap) => {
        if (!cancelled && snap.exists()) {
          setFetchedCpPartner(snap.data() as PublicProfile);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [profile.cpPartnerId, cpPartnerFromList]);

  const cpPartnerLiveProfile = cpPartnerFromList || fetchedCpPartner;
  const cpPartnerLiveAvatar = cpPartnerLiveProfile?.avatarUrl || profile.cpPartnerAvatar;
  const effectiveVipLevel = getEffectiveVipLevel(profile);
  const effectiveSuperVipLevel = getEffectiveSuperVipLevel(profile);
  const profileHasBlueTick = hasEffectiveBlueTick(profile);
  const profileKycVerified = isKycVerified(profile);
  const charmProgress = useMemo(() => getCharmProgress(profile.charmPoints || 0), [profile.charmPoints]);

  // Mutual Friends count
  const friendsCount = useMemo(() => {
    const myFollowing = new Set(profile.followingIds || []);
    return allUsers.filter(
      (u) =>
        u.uid !== profile.uid &&
        myFollowing.has(u.uid) &&
        (u.followingIds || []).includes(profile.uid)
    ).length;
  }, [allUsers, profile.uid, profile.followingIds]);

  const uploadedVideos = useMemo(
    () => reels.filter((r) => r.authorId === profile.uid && r.visibility !== 'private'),
    [reels, profile.uid]
  );

  const savedVideos = useMemo(
    () => (isOwnProfile ? reels.filter((r) => privateUser.savedReelIds.includes(r.id)) : []),
    [reels, privateUser.savedReelIds, isOwnProfile]
  );

  const likedVideos = useMemo(
    () => (isOwnProfile ? reels.filter((r) => privateUser.likedReelIds.includes(r.id)) : []),
    [reels, privateUser.likedReelIds, isOwnProfile]
  );

  const myPrivateVideos = useMemo(
    () => (isOwnProfile ? privateReels : []),
    [privateReels, isOwnProfile]
  );

  const totalVideoLikes = useMemo(() => {
    const publicLikes = uploadedVideos.reduce((sum, r) => sum + (r.likesCount || 0), 0);
    const privLikes = isOwnProfile
      ? myPrivateVideos.reduce((sum, r) => sum + (r.likesCount || 0), 0)
      : 0;
    return publicLikes + privLikes;
  }, [uploadedVideos, myPrivateVideos, isOwnProfile]);

  const cpMessagesCount = Math.max(0, profile.cpMessagesCount || 0);
  const cpEffectiveLevel = profile.cpPartnerId
    ? Math.max(1, profile.cpLevel || 1, 1 + Math.floor(cpMessagesCount / 100))
    : 0;

  const displayedVideos =
    videoTab === 'uploaded'
      ? uploadedVideos
      : videoTab === 'saved'
      ? savedVideos
      : videoTab === 'liked'
      ? likedVideos
      : myPrivateVideos;

  const targetFollowStatus = !isOwnProfile ? getFollowStatus(profile.uid) : 'none';
  const levelProgress = useMemo(
    () => getLevelProgress(profile.xp, profile.level),
    [profile.xp, profile.level]
  );

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isOwnProfile) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a JPG, PNG, or WebP cover image.', 'error');
      return;
    }
    setUploadingCover(true);
    try {
      const compressed = await compressCoverPhoto(file);
      await updateMyProfile({ coverPhotoUrl: compressed });
      showToast('Profile cover photo updated!', 'gold');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update cover photo.', 'error');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleRemoveCover = async () => {
    if (!isOwnProfile) return;
    await updateMyProfile({ coverPhotoUrl: '' });
    showToast('Cover photo removed', 'info');
  };

  const openWallet = (tab: 'gifting' | 'earning') => {
    setWalletInitialTab(tab);
    setWalletOpen(true);
  };

  const handleVideoClick = (reel: Reel) => {
    if (reel.visibility === 'private') {
      setPreviewPrivateReel(reel);
      return;
    }
    onOpenReel(reel);
  };

  return (
    <div className="relative pb-24 lg:pb-10">
      {/* Subtle seamless ambient top glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 w-[420px] h-56 rounded-full bg-gradient-to-b from-[#9B5CFF]/15 via-[#F5C451]/6 to-transparent blur-3xl"
      />

      <div className="relative max-w-2xl mx-auto space-y-5">
        {/* Top Utility Row (Close button when visiting someone, or desktop Bell/Settings triggers) */}
        {(!isOwnProfile || onOpenNotifications || onOpenSettings) && (
          <div className="flex items-center justify-between gap-3">
            {onCloseViewed ? (
              <button
                type="button"
                onClick={onCloseViewed}
                className="min-h-[40px] px-3.5 rounded-xl bg-white/8 hover:bg-white/14 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <X className="w-4 h-4" />
                Close
              </button>
            ) : (
              <span className="hidden lg:inline-block text-xs font-mono-num font-semibold text-[#F5C451]">
                ID: {profile.angelId}
              </span>
            )}

            <div className="flex items-center gap-2 ml-auto">
              {isOwnProfile ? (
                <div className="hidden lg:flex items-center gap-2">
                  {onOpenNotifications && (
                    <button
                      type="button"
                      onClick={onOpenNotifications}
                      aria-label="Notifications"
                      className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-[#E8E1FA] cursor-pointer"
                    >
                      <Bell className="w-4 h-4" />
                    </button>
                  )}
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      aria-label="Account settings"
                      className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-[#F5C451] cursor-pointer"
                    >
                      <Settings className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void toggleFollow(profile.uid)}
                    className={`min-h-[40px] px-4 rounded-xl text-xs font-bold cursor-pointer ${
                      targetFollowStatus === 'friends'
                        ? 'bg-[#9B5CFF]/25 border border-[#F5C451]/50 text-[#F5C451]'
                        : targetFollowStatus === 'following'
                        ? 'bg-white/10 text-white'
                        : 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                    }`}
                  >
                    {targetFollowStatus === 'friends'
                      ? 'Friends'
                      : targetFollowStatus === 'following'
                      ? 'Following'
                      : 'Follow'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onMessageUser(profile)}
                    className="min-h-[40px] px-4 rounded-xl bg-[#9B5CFF] hover:bg-[#8A44FF] text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareProfileOpen(true)}
                    aria-label="Share profile"
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Profile Cover Photo Hero Banner + Shifted Lower CP DPs & Level Badge */}
        <section className="relative">
          {/* Visible Cover Photo Banner behind & above DPs and Level */}
          <div className="relative h-40 sm:h-48 w-full rounded-3xl overflow-hidden border border-white/10 bg-gradient-to-br from-[#2B1650] via-[#1B1035] to-[#100920]">
            {profile.coverPhotoUrl ? (
              <img
                src={profile.coverPhotoUrl}
                alt={`${profile.displayName} cover`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full relative">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_25%,rgba(192,132,252,0.35),transparent_55%),radial-gradient(circle_at_80%_30%,rgba(245,196,81,0.28),transparent_50%)]" />
                {isOwnProfile && (
                  <div className="absolute inset-0 flex items-center justify-center pb-6">
                    <span className="text-[11px] font-semibold text-[#C8BEE3]/75 tracking-wide">
                      Add a Cover Photo to personalize your profile
                    </span>
                  </div>
                )}
              </div>
            )}
            {/* Smooth dark vignette at bottom so overlapped DPs & Level Badge stay crisp */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#0B0814] via-[#0B0814]/55 to-transparent"
            />

            {/* Cover Photo Upload / Remove Controls (Own Profile Only) */}
            {isOwnProfile && (
              <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
                <input
                  ref={coverFileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleCoverUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => coverFileRef.current?.click()}
                  className="px-3 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/20 text-[11px] font-bold text-white flex items-center gap-1.5 shadow-lg cursor-pointer transition"
                >
                  {uploadingCover ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F5C451]" />
                  ) : (
                    <Camera className="w-3.5 h-3.5 text-[#F5C451]" />
                  )}
                  <span>{profile.coverPhotoUrl ? 'Change Cover' : 'Add Cover'}</span>
                </button>
                {profile.coverPhotoUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveCover}
                    aria-label="Remove cover photo"
                    className="w-8 h-8 rounded-xl bg-black/55 hover:bg-rose-600/80 backdrop-blur-md border border-white/20 text-rose-200 flex items-center justify-center shadow-lg cursor-pointer transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Shifted Down Header Row overlapping bottom edge of Cover Photo */}
          <div className="relative z-10 -mt-10 sm:-mt-12 px-1 flex items-center justify-between gap-2">
            {/* LEFT WALL: Host DP + Close CP Partner DP paired tightly together */}
            <div className="min-w-0 flex flex-col items-start">
              <div className="flex items-start">
                {/* Host Clean Round DP (Hugging Left Edge, No Wings) */}
                <div className="flex flex-col items-center w-[76px] sm:w-[88px] shrink-0">
                  <div className="relative">
                    <AngelAvatar
                      src={profile.avatarUrl}
                      name={profile.displayName || 'Angel'}
                      size="lg"
                      frameId={profile.activeFrameId}
                      showBlueTick={profileHasBlueTick}
                      className="scale-[0.88] sm:scale-100 origin-center"
                    />
                  </div>
                  <p className="mt-1.5 font-display text-xs sm:text-sm font-bold text-white truncate max-w-full text-center">
                    {profile.displayName || 'Angel'}
                  </p>
                </div>

                {/* Clean Center CP Heart Emblem (Well-separated so Blue Tick is NEVER overlapped) */}
                <div className="mx-1 sm:mx-1.5 z-20 mt-6 sm:mt-7 flex items-center justify-center shrink-0">
                  {profile.cpPartnerId ? (
                    <span
                      title={isBestieBond ? 'Friends CP Bond' : 'Couple CP Bond'}
                      className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 border-[#0B0814] flex items-center justify-center text-white ${
                        isBestieBond
                          ? 'bg-gradient-to-tr from-[#7C3AED] to-[#F5C451] shadow-[0_0_14px_rgba(192,132,252,0.55)]'
                          : 'bg-gradient-to-tr from-rose-500 to-[#F5C451] shadow-[0_0_14px_rgba(244,63,94,0.55)]'
                      }`}
                    >
                      <Heart className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-white" />
                    </span>
                  ) : (
                    <span
                      title="CP Bond"
                      className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#1C1333] border border-[#F5C451]/45 flex items-center justify-center text-rose-300 shadow"
                    >
                      <Heart className="w-3 h-3" />
                    </span>
                  )}
                </div>

                {/* Partner CP DP Slot (Tightly Beside Host DP) */}
                <div className="flex flex-col items-center w-[76px] sm:w-[88px] shrink-0">
                  {profile.cpPartnerId ? (
                    <button
                      type="button"
                      onClick={() => setCpModalOpen(true)}
                      aria-label="Open CP Bond & Level details"
                      className="relative cursor-pointer"
                    >
                      <AngelAvatar
                        src={cpPartnerLiveAvatar}
                        name={profile.cpPartnerName || 'CP'}
                        size="lg"
                        frameId={cpPartnerLiveProfile?.activeFrameId}
                        showBlueTick={hasEffectiveBlueTick(cpPartnerLiveProfile)}
                        className="scale-[0.88] sm:scale-100 origin-center"
                      />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setCpModalOpen(true)}
                      aria-label="Request CP Partner"
                      className="relative w-[76px] h-[76px] sm:w-[86px] sm:h-[86px] flex items-center justify-center group cursor-pointer"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-tr from-rose-500/25 via-[#9B5CFF]/30 to-[#F5C451]/25 blur-sm animate-vip-breathe"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-[2px] rounded-full bg-[conic-gradient(from_0deg,rgba(244,63,94,0.85),rgba(155,92,255,0.25),rgba(245,196,81,0.9),rgba(244,63,94,0.85))] animate-vip-ring"
                      />
                      <span className="relative z-10 w-[68px] h-[68px] sm:w-[78px] sm:h-[78px] rounded-full bg-gradient-to-b from-[#1E1436] to-[#110B22] border border-white/10 flex items-center justify-center">
                        <span className="w-8 h-8 rounded-full bg-gradient-to-tr from-rose-500 to-[#F5C451] text-white flex items-center justify-center shadow-[0_0_14px_rgba(245,196,81,0.35)] group-hover:scale-110 transition-transform">
                          <Plus className="w-4 h-4 stroke-[2.8]" />
                        </span>
                      </span>
                      {isOwnProfile && incomingCpRequests.length > 0 && (
                        <span className="absolute -top-0.5 -right-0.5 z-20 min-w-[20px] h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center border-2 border-[#0B0814]">
                          {incomingCpRequests.length}
                        </span>
                      )}
                    </button>
                  )}

                  <p className="mt-1 font-display text-xs sm:text-sm font-bold text-[#E9D5FF] truncate max-w-full text-center">
                    {profile.cpPartnerId ? profile.cpPartnerName : 'Add CP'}
                  </p>
                </div>
              </div>

              {/* Left-aligned Badges (Angel Admin + Angel Official + Official Moderator + KYC + VIP/SVIP Ribbon) */}
              {(profileIsAdmin ||
                profileIsOfficial ||
                profileIsMod ||
                profileKycVerified ||
                effectiveVipLevel > 0 ||
                effectiveSuperVipLevel > 0) && (
                <div className="mt-2 pl-1 flex items-center flex-wrap gap-1.5">
                  <StaffRoleBadges
                    isAngelAdmin={profileIsAdmin}
                    isAngelOfficial={profileIsOfficial}
                    isOfficialModerator={profileIsMod}
                  />
                  {profileKycVerified && <KycVerifiedBadge />}
                  {effectiveSuperVipLevel > 0 && (
                    <button
                      type="button"
                      onClick={() => setVipModalOpen(true)}
                      className="cursor-pointer hover:brightness-110 transition"
                    >
                      <VipRibbonBadge superVipLevel={effectiveSuperVipLevel} size="xs" />
                    </button>
                  )}
                  {effectiveVipLevel > 0 && (
                    <button
                      type="button"
                      onClick={() => setVipModalOpen(true)}
                      className="cursor-pointer hover:brightness-110 transition"
                    >
                      <VipRibbonBadge vipLevel={effectiveVipLevel} size="xs" />
                    </button>
                  )}
                </div>
              )}

              <div className="mt-1.5 pl-1 flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px]">
                {profile.username && (
                  <span className="font-semibold text-[#C084FC]">@{profile.username}</span>
                )}
                <span className="font-mono-num text-[#9B8FC0]">ID: {profile.angelId}</span>
                {typeof profile.age === 'number' && profile.age > 0 && (
                  <span className="text-[#D6CEEA]">· {profile.age} yrs</span>
                )}
                {profile.country && (
                  <span className="text-[#9B8FC0]">· {profile.country}</span>
                )}
                {activeTag && (
                  <span className="font-semibold text-[#FDE047]">· {activeTag.name}</span>
                )}
              </div>
            </div>

            {/* RIGHT SIDE: Clickable Evolving Lv.0–50 Tier Level Badge */}
            <button
              type="button"
              onClick={() => setLevelModalOpen(true)}
              aria-label={`View Level ${levelProgress.currentEntry.level} details and coins chart`}
              className="shrink-0 flex flex-col items-center pr-0.5 group cursor-pointer focus:outline-none"
            >
              <div className="transition-transform duration-200 group-hover:scale-105 group-active:scale-95">
                <LevelBadge level={levelProgress.currentEntry.level} size="lg" />
              </div>

              {/* Live Coins Gifting Progress Bar toward Next Level */}
              <div className="mt-1 w-[82px] sm:w-[94px] space-y-0.5">
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    style={{
                      width: `${
                        levelProgress.isMaxLevel
                          ? 100
                          : Math.max(levelProgress.percent, levelProgress.giftedCoins > 0 ? 6 : 0)
                      }%`,
                      background: `linear-gradient(90deg, ${levelProgress.currentEntry.tier.rimMid}, ${
                        levelProgress.nextEntry?.tier.accentHex || '#F5C451'
                      })`,
                    }}
                    className="h-full rounded-full transition-all duration-300"
                  />
                </div>
                <p className="text-[9px] text-center font-mono-num text-[#B8AED1] group-hover:text-[#F5C451] transition-colors truncate">
                  {levelProgress.isMaxLevel
                    ? 'MAX · Lv.50'
                    : `Lv.${levelProgress.nextEntry?.level}: ${formatCompactNumber(
                        levelProgress.coinsRemaining
                      )}`}
                </p>
              </div>
            </button>
          </div>

          {/* Bio Line (Left-aligned cleanly) */}
          {profile.bio && (
            <p className="mt-3 pl-1 text-xs sm:text-sm text-[#B8AED1] leading-relaxed">
              {profile.bio}
            </p>
          )}

          {/* Profile Primary Actions: Edit Profile & Share Profile */}
          <div className="mt-3.5 flex items-center gap-2.5">
            {isOwnProfile && (
              <button
                type="button"
                onClick={() => setEditProfileOpen(true)}
                className="flex-1 min-h-[42px] px-4 rounded-2xl bg-gradient-to-r from-[#2A1C4D] via-[#342162] to-[#271847] hover:brightness-110 border border-[#C084FC]/35 text-xs sm:text-sm font-bold text-white flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(155,92,255,0.18)] transition cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5 text-[#F5C451]" />
                Edit Profile
              </button>
            )}
            <button
              type="button"
              onClick={() => setShareProfileOpen(true)}
              className={`${
                isOwnProfile ? 'flex-1' : 'w-full'
              } min-h-[42px] px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs sm:text-sm font-bold text-[#F5C451] flex items-center justify-center gap-2 transition cursor-pointer`}
            >
              <Share2 className="w-3.5 h-3.5" />
              Share Profile
            </button>
          </div>

          {/* Incoming CP Requests Alert Banner (Own Profile) */}
          {isOwnProfile && incomingCpRequests.length > 0 && (
            <button
              type="button"
              onClick={() => setCpModalOpen(true)}
              className="mt-3 w-full rounded-2xl bg-gradient-to-r from-rose-500/20 via-[#9B5CFF]/20 to-[#F5C451]/15 border border-rose-400/40 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:brightness-110 transition"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-rose-500/25 border border-rose-400/40 flex items-center justify-center shrink-0">
                  <Heart className="w-4 h-4 text-rose-300 fill-rose-300" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">
                    {incomingCpRequests.length} Pending CP Partner{' '}
                    {incomingCpRequests.length === 1 ? 'Request' : 'Requests'}
                  </p>
                  <p className="text-[11px] text-rose-200 truncate">
                    {incomingCpRequests[0].fromName} wants to form a{' '}
                    {incomingCpRequests[0].bondType === 'bestie' ? 'Friends' : 'Couple'} CP bond
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-[#F5C451] text-[#140B24] text-[11px] font-extrabold shrink-0">
                Review
              </span>
            </button>
          )}

          {/* Clean Followers · Following · Friends · Likes Stats Strip */}
          <div className="mt-4 grid grid-cols-4 divide-x divide-white/10 py-3 border-y border-white/8 text-center">
            <div className="px-1.5">
              <p className="font-mono-num text-base sm:text-lg font-bold text-white">
                {formatCompactNumber(profile.followersCount)}
              </p>
              <p className="text-[10px] sm:text-[11px] text-[#9B8FC0]">Followers</p>
            </div>
            <div className="px-1.5">
              <p className="font-mono-num text-base sm:text-lg font-bold text-white">
                {formatCompactNumber(profile.followingCount)}
              </p>
              <p className="text-[10px] sm:text-[11px] text-[#9B8FC0]">Following</p>
            </div>
            <div className="px-1.5">
              <p className="font-mono-num text-base sm:text-lg font-bold text-[#F5C451]">
                {formatCompactNumber(friendsCount)}
              </p>
              <p className="text-[10px] sm:text-[11px] text-[#9B8FC0]">Friends</p>
            </div>
            <div className="px-1.5">
              <p className="font-mono-num text-base sm:text-lg font-bold text-rose-300">
                {formatCompactNumber(totalVideoLikes)}
              </p>
              <p className="text-[10px] sm:text-[11px] text-[#9B8FC0]">Likes</p>
            </div>
          </div>

          {/* Compact 4 Mini-Boxes: Charm (Clickable) · Level Tier · VIP/SVIP (Clickable) · CP Level */}
          <div className="mt-4 grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => setCharmModalOpen(true)}
              className="rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 hover:border-rose-400/40 px-2 py-2.5 flex flex-col items-center text-center transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-[#B8AED1]">
                <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#F5C451] shrink-0" />
                <span className="truncate">Charm</span>
              </div>
              <p className="mt-1 font-mono-num text-xs sm:text-sm font-bold text-[#F5C451]">
                Lv.{charmProgress.currentEntry.level}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setLevelModalOpen(true)}
              className="rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 hover:border-[#F5C451]/35 px-2 py-2.5 flex flex-col items-center text-center transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-[#B8AED1]">
                <Award className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#C084FC] shrink-0" />
                <span className="truncate">{levelProgress.currentEntry.tier.name}</span>
              </div>
              <p className="mt-1 font-mono-num text-xs sm:text-sm font-bold text-white">
                Lv.{levelProgress.currentEntry.level}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setVipModalOpen(true)}
              className="rounded-2xl bg-gradient-to-b from-[#F5C451]/12 to-white/[0.04] hover:from-[#F5C451]/20 border border-[#F5C451]/30 hover:border-[#F5C451]/60 px-2 py-2.5 flex flex-col items-center text-center transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-[#F7E5B2]">
                <Crown className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#F5C451] shrink-0" />
                <span className="truncate">
                  {effectiveSuperVipLevel > 0 ? 'SVIP' : 'VIP'}
                </span>
              </div>
              <p className="mt-1 font-mono-num text-xs sm:text-sm font-bold text-[#F5C451]">
                {effectiveSuperVipLevel > 0
                  ? `SVIP ${effectiveSuperVipLevel}`
                  : `VIP ${effectiveVipLevel}`}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setCpModalOpen(true)}
              className="relative rounded-2xl bg-gradient-to-b from-rose-500/12 to-white/[0.04] hover:from-rose-500/20 border border-rose-400/30 hover:border-rose-400/55 px-2 py-2.5 flex flex-col items-center text-center transition-colors cursor-pointer"
            >
              {isOwnProfile && incomingCpRequests.length > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-extrabold flex items-center justify-center">
                  {incomingCpRequests.length}
                </span>
              )}
              <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-rose-200">
                {isBestieBond ? (
                  <HighFiveIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#F5C451] shrink-0" />
                ) : (
                  <Heart className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-rose-400 fill-rose-400 shrink-0" />
                )}
                <span className="truncate">CP Lv</span>
              </div>
              <p className="mt-1 font-mono-num text-xs sm:text-sm font-bold text-white">
                {profile.cpPartnerId ? `Lv.${cpEffectiveLevel}` : 'Add CP'}
              </p>
            </button>
          </div>
        </section>

        {/* Dedicated Gifting & Earning Wallet + Agency + CP Rows (Opens Dedicated Wallet, NOT Store!) */}
        <section className="divide-y divide-white/8 border-y border-white/8">
          {/* Dedicated Wallet Section (Own Profile): Gifting Coins & Earning Diamonds */}
          {isOwnProfile && (
            <div className="py-3.5 px-1 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[#C8BEE3]">My Wallets</p>
                <button
                  type="button"
                  onClick={() => openWallet('gifting')}
                  className="text-xs font-semibold text-[#F5C451] flex items-center gap-0.5 cursor-pointer"
                >
                  <span>Open Wallet</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => openWallet('gifting')}
                  className="rounded-2xl bg-white/[0.04] hover:bg-white/[0.07] border border-[#F5C451]/25 p-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#F5C451] flex items-center gap-1">
                      <Coins className="w-3.5 h-3.5" />
                      Gifting Wallet
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#9B8FC0]" />
                  </div>
                  <p className="mt-1 font-mono-num text-sm sm:text-base font-bold text-white">
                    {privateUser.coins.toLocaleString()}
                  </p>
                  <p className="text-[10px] text-[#9B8FC0]">Buy Coins · PKR 5,000 / 1L</p>
                </button>

                <button
                  type="button"
                  onClick={() => openWallet('earning')}
                  className="rounded-2xl bg-white/[0.04] hover:bg-white/[0.07] border border-[#C084FC]/30 p-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#C084FC] flex items-center gap-1">
                      <Diamond className="w-3.5 h-3.5" />
                      Earning Wallet
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#9B8FC0]" />
                  </div>
                  <p className="mt-1 font-mono-num text-sm sm:text-base font-bold text-white">
                    {privateUser.diamonds.toLocaleString()}
                  </p>
                  <p className="text-[10px] text-[#9B8FC0]">60% Share · Exchange / Withdraw</p>
                </button>
              </div>
            </div>
          )}

          {/* Admin / Official / Moderator Console Row (Profile Only) */}
          {isOwnProfile && hasAdminAccess && onOpenSuperAdmin && (
            <div className="py-3.5 px-1 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500/25 via-[#D99B26]/25 to-[#F5C451]/25 border border-[#F5C451]/40 flex items-center justify-center shrink-0">
                  <Shield className="w-4 h-4 text-[#F5C451]" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-bold text-[#F5C451]">
                      {isSuperAdmin
                        ? 'Super Admin Console'
                        : currentUser.isAngelAdmin
                        ? 'Angel Live Admin Console'
                        : currentUser.isAngelOfficial
                        ? 'Angel Live Official Console'
                        : 'Moderator Console'}
                    </p>
                  </div>
                  <p className="text-xs text-[#9B8FC0] truncate">
                    Manage assigned controls, moderation &amp; platform tools
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenSuperAdmin}
                className="min-h-[36px] px-3.5 rounded-xl bg-gradient-to-r from-rose-600/35 via-[#D99B26]/35 to-[#F5C451]/30 hover:brightness-115 border border-[#F5C451]/55 text-xs font-extrabold text-[#F5C451] cursor-pointer whitespace-nowrap shrink-0"
              >
                Open Admin
              </button>
            </div>
          )}

          {/* Host Agency Portal Row */}
          <div className="py-3.5 px-1 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-[#9B5CFF]/15 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4 text-[#C084FC]" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-semibold text-white">Host Agency Portal</p>
                  {isOwnProfile && myHostAgency && (
                    <span className="px-1.5 py-0.5 rounded bg-[#F5C451]/20 text-[#F5C451] text-[9px] font-extrabold uppercase">
                      Owner
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#9B8FC0] truncate">
                  {isOwnProfile && myHostAgency
                    ? `${myHostAgency.name} · Requests, Targets, Hosts & Reports`
                    : profile.agencyName
                    ? `${profile.agencyName} · View Targets & WhatsApp`
                    : 'Join a Host Agency or Apply to Open One'}
                </p>
              </div>
            </div>
            {isOwnProfile && (
              <button
                type="button"
                onClick={() => setAgencyModalOpen(true)}
                className="min-h-[36px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-[#E5D4FF] cursor-pointer whitespace-nowrap shrink-0"
              >
                {myHostAgency ? 'Owner Portal' : profile.agencyName ? 'Open Portal' : 'Explore'}
              </button>
            )}
          </div>

          {/* Coin Seller Portal Row (Own Profile) */}
          {isOwnProfile && (
            <div className="py-3.5 px-1 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#F5C451]/15 flex items-center justify-center shrink-0">
                  <Coins className="w-4 h-4 text-[#F5C451]" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-semibold text-white">Coin Seller Portal</p>
                    {myCoinSellerAgency && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                          myCoinSellerAgency.activated
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {myCoinSellerAgency.activated ? '1M Active' : 'Pending 1M'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#9B8FC0] truncate">
                    {myCoinSellerAgency
                      ? `${myCoinSellerAgency.agencyName} · Stock: ${(myCoinSellerAgency.coinBalance || 0).toLocaleString()} Coins`
                      : `${coinSellers.filter((s) => s.status === 'active' && s.activated).length} Verified Coin Sellers · Buy or Apply`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCoinSellerModalOpen(true)}
                className="min-h-[36px] px-3 rounded-xl bg-[#F5C451]/15 hover:bg-[#F5C451]/25 border border-[#F5C451]/35 text-xs font-semibold text-[#F5C451] cursor-pointer whitespace-nowrap shrink-0"
              >
                {myCoinSellerAgency ? 'Seller Portal' : 'Open Portal'}
              </button>
            </div>
          )}

          {/* CP Partner Bond Row */}
          <div className="py-3.5 px-1 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-rose-500/15 flex items-center justify-center shrink-0">
                {isBestieBond ? (
                  <HighFiveIcon className="w-4 h-4 text-[#C084FC]" />
                ) : (
                  <Heart className="w-4 h-4 text-rose-400" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">CP Partner Bond</p>
                <p className="text-xs text-[#9B8FC0] truncate">
                  {profile.cpPartnerId
                    ? `${profile.cpPartnerName} · ${isBestieBond ? 'Friends' : 'Couple'} CP Lv.${cpEffectiveLevel}`
                    : isOwnProfile && incomingCpRequests.length > 0
                    ? `${incomingCpRequests.length} incoming CP request${
                        incomingCpRequests.length === 1 ? '' : 's'
                      } waiting`
                    : 'Send a Couple or Friends CP request'}
                </p>
              </div>
            </div>
            {isOwnProfile && (
              <button
                type="button"
                onClick={() => setCpModalOpen(true)}
                className="min-h-[36px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-[#F5C451] cursor-pointer whitespace-nowrap shrink-0"
              >
                {profile.cpPartnerId
                  ? 'Manage CP'
                  : incomingCpRequests.length > 0
                  ? 'Requests'
                  : 'Send Request'}
              </button>
            )}
          </div>
        </section>

        {/* Videos Showcase: Uploaded · Saved · Liked · Private */}
        <section className="space-y-4">
          <div className="grid grid-cols-4 border-b border-white/10">
            {(
              [
                { id: 'uploaded', label: 'Uploaded', count: uploadedVideos.length, icon: Video },
                ...(isOwnProfile
                  ? [
                      {
                        id: 'saved' as const,
                        label: 'Saved',
                        count: savedVideos.length,
                        icon: Bookmark,
                      },
                      { id: 'liked' as const, label: 'Liked', count: likedVideos.length, icon: Heart },
                      {
                        id: 'private' as const,
                        label: 'Private',
                        count: myPrivateVideos.length,
                        icon: Lock,
                      },
                    ]
                  : []),
              ] as const
            ).map(({ id, label, count, icon: Icon }) => {
              const active = videoTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setVideoTab(id)}
                  className={`min-h-[46px] pb-2.5 pt-1 flex flex-col items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#F5C451] text-[#F5C451]'
                      : 'border-transparent text-[#9B8FC0] hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-1">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-xs font-bold whitespace-nowrap">{label}</span>
                  </div>
                  <span className="text-[10px] font-mono-num opacity-80">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-3">
            {displayedVideos.map((reel) => {
              const localMedia = sessionMediaMap[reel.id];
              const mediaUrl = resolveServerMediaUrl(localMedia?.url || reel.mediaUrl);
              const mediaType: 'video' | 'image' =
                localMedia?.mediaType || (isVideoMediaUrl(mediaUrl) ? 'video' : reel.mediaType);
              const isPrivate = reel.visibility === 'private';

              return (
                <div
                  key={reel.id}
                  onClick={() => handleVideoClick(reel)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleVideoClick(reel);
                    }
                  }}
                  className="group relative aspect-[9/14] rounded-xl overflow-hidden bg-[#151024] border border-white/8 hover:border-[#F5C451]/50 text-left cursor-pointer"
                >
                  {mediaType === 'video' ? (
                    <video
                      src={mediaUrl}
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={mediaUrl}
                      alt={reel.caption}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/25" />

                  {isOwnProfile && (videoTab === 'uploaded' || videoTab === 'private') && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleReelVisibility(reel);
                      }}
                      title={isPrivate ? 'Make video Public' : 'Move video to Private'}
                      aria-label={isPrivate ? 'Make video Public' : 'Move video to Private'}
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-black/70 hover:bg-black/90 border border-white/15 flex items-center justify-center text-[#F5C451] cursor-pointer"
                    >
                      {isPrivate ? (
                        <Globe className="w-3.5 h-3.5" />
                      ) : (
                        <Lock className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}

                  {isPrivate && (
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-bold text-[#E9D5FF] flex items-center gap-0.5">
                      <Lock className="w-2.5 h-2.5" />
                      Private
                    </span>
                  )}

                  <div className="absolute bottom-2 left-2 right-2 space-y-0.5">
                    <p className="text-[11px] font-semibold text-white line-clamp-1">
                      {reel.caption}
                    </p>
                    <p className="font-mono-num text-[10px] text-[#F5C451] flex items-center gap-1">
                      <Play className="w-2.5 h-2.5 fill-current" />
                      {formatCompactNumber(reel.likesCount)}
                    </p>
                  </div>
                </div>
              );
            })}

            {displayedVideos.length === 0 && (
              <div className="col-span-full py-12 text-center space-y-2">
                {videoTab === 'private' ? (
                  <Lock className="w-8 h-8 text-[#9B8FC0] mx-auto" />
                ) : (
                  <Video className="w-8 h-8 text-[#9B8FC0] mx-auto" />
                )}
                <p className="text-sm font-semibold text-white">
                  {videoTab === 'private' ? 'No private videos yet' : 'No videos in this tab yet'}
                </p>
                <p className="text-xs text-[#9B8FC0] max-w-xs mx-auto">
                  {videoTab === 'uploaded'
                    ? 'Tap the + button to upload your first video.'
                    : videoTab === 'saved'
                    ? 'Bookmark videos to build your Saved collection.'
                    : videoTab === 'liked'
                    ? 'Like videos in the feed to see them here.'
                    : 'Only you can see Private videos. Upload a video as Private or tap the lock icon on any uploaded video.'}
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Dedicated Gifting & Earning Wallet Modal */}
      {isOwnProfile && (
        <WalletModal
          open={walletOpen}
          initialTab={walletInitialTab}
          onClose={() => setWalletOpen(false)}
        />
      )}

      {/* Interactive Lv.0–50 Profile Level Details & Coins Gifting Chart Modal */}
      <LevelDetailsModal
        open={levelModalOpen}
        level={profile.level}
        giftedCoins={profile.xp}
        displayName={profile.displayName || 'Angel'}
        onClose={() => setLevelModalOpen(false)}
      />

      {/* Private Video Player Modal */}
      {previewPrivateReel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => setPreviewPrivateReel(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl overflow-hidden bg-[#151024] border border-white/10"
          >
            <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between">
              <span className="text-xs font-bold text-[#E9D5FF] flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#C084FC]" />
                Private Video (Only You)
              </span>
              <button
                type="button"
                onClick={() => setPreviewPrivateReel(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/5 flex items-center justify-center text-[#B8AED1] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="aspect-[9/14] bg-black flex items-center justify-center">
              {(() => {
                const previewUrlResolved = resolveServerMediaUrl(
                  sessionMediaMap[previewPrivateReel.id]?.url || previewPrivateReel.mediaUrl
                );
                const previewTypeResolved =
                  sessionMediaMap[previewPrivateReel.id]?.mediaType ||
                  (isVideoMediaUrl(previewUrlResolved) ? 'video' : previewPrivateReel.mediaType);
                return previewTypeResolved === 'video' ? (
                  <video
                    src={previewUrlResolved}
                    controls
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <img
                    src={previewUrlResolved}
                    alt={previewPrivateReel.caption}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                );
              })()}
            </div>
            <div className="p-4 flex items-center justify-between gap-3">
              <p className="text-xs text-white line-clamp-2 flex-1">
                {previewPrivateReel.caption}
              </p>
              <button
                type="button"
                onClick={async () => {
                  await toggleReelVisibility(previewPrivateReel);
                  setPreviewPrivateReel(null);
                }}
                className="min-h-[38px] px-3 rounded-xl bg-[#F5C451] text-[#140D04] text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                Make Public
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mutual CP Partner Request & 100-Message Inbox Level Modal */}
      <CpBondModal
        open={cpModalOpen}
        profile={profile}
        isOwnProfile={isOwnProfile}
        onClose={() => setCpModalOpen(false)}
        onMessagePartner={onMessageUser}
      />

      {/* Host Agency Portal Modal (Owner Dashboard + Host Targets & Directory) */}
      {isOwnProfile && (
        <HostAgencyPortalModal
          open={agencyModalOpen}
          onClose={() => setAgencyModalOpen(false)}
          onMessageUser={onMessageUser}
        />
      )}

      {/* Coin Seller Portal Modal (1M Activation, Secure PIN, Send Coins & Verified Sellers) */}
      {isOwnProfile && (
        <CoinSellerPortalModal
          open={coinSellerModalOpen}
          onClose={() => setCoinSellerModalOpen(false)}
          onMessageUser={onMessageUser}
        />
      )}

      {/* Edit Profile Modal (Own Profile) */}
      {isOwnProfile && (
        <EditProfileModal
          open={editProfileOpen}
          onClose={() => setEditProfileOpen(false)}
        />
      )}

      {/* Share Profile Modal (WhatsApp, In-App Inbox & Other Apps) */}
      <ShareProfileModal
        open={shareProfileOpen}
        profile={profile}
        onClose={() => setShareProfileOpen(false)}
      />

      {/* Interactive VIP 1-12 & Super VIP 1-6 System Modal */}
      <VipSystemModal
        open={vipModalOpen}
        onClose={() => setVipModalOpen(false)}
        profile={profile}
        isOwnProfile={isOwnProfile}
        onEquipFrame={isOwnProfile ? equipVipOrSvipFrame : undefined}
      />

      {/* Interactive Charm Level 0-50 System Modal */}
      <CharmSystemModal
        open={charmModalOpen}
        onClose={() => setCharmModalOpen(false)}
        profile={profile}
      />
    </div>
  );
};
