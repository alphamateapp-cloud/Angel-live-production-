import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Ban,
  Bell,
  Home,
  KeyRound,
  Lock,
  LogOut,
  Megaphone,
  MessageCircle,
  Plus,
  Radio,
  Settings,
  ShoppingBag,
  User as UserIcon,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { AngelLiveProvider, useAngelLive } from './context/AngelLiveContext';
import { ANGEL_LOGO_URL } from './data/angelCatalog';
import { AccountSettingsModal } from './components/AccountSettingsModal';
import { AngelAvatar } from './components/AngelAvatar';
import { AppUpdateGate } from './components/AppUpdateGate';
import { AuthScreen } from './components/AuthScreen';
import { ChatTab } from './components/ChatTab';
import { DeactivatedAccountGate } from './components/DeactivatedAccountGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GoogleOnboardingModal } from './components/GoogleOnboardingModal';
import { HomeTab as LiveStreamingTab } from './components/HomeTab';
import { LegalPublicPage } from './components/LegalPolicyModal';
import { LiveRoomOverlay } from './components/LiveRoomOverlay';
import { getLegalPolicyFromPath, type LegalPolicyId } from './data/legalPolicies';
import { NotificationsModal } from './components/NotificationsModal';
import { PartyTab } from './components/PartyTab';
import { ProfileTab } from './components/ProfileTab';
import { PullToRefresh } from './components/PullToRefresh';
import { SplashScreen } from './components/SplashScreen';
import { StoreTab } from './components/StoreTab';
import { SuperAdminModal } from './components/SuperAdminModal';
import { UploadReelModal } from './components/UploadReelModal';
import { UserSearchModal } from './components/UserSearchModal';
import { VideoFeedHome } from './components/VideoFeedHome';
import { syncSystemAutoPip } from './utils/pipManager';
import {
  OfflineIndicator,
  PWAInstallBanner,
  PWAInstallButton,
} from './components/PWAInstallControls';
import { consumeSkipSplashFlag } from './utils/multiAccount';
import { registerNativeBackHandler } from './utils/capacitorNative';
import { getEffectiveSuperVipLevel, getEffectiveVipLevel, hasEffectiveBlueTick } from './data/vipCharmSystem';
import { StaffRoleBadges } from './components/VerificationBadges';
import type { AppNotification, AppTab, LiveRoom, PublicProfile, Reel } from './types/angel';

type BottomNavKey = 'home' | 'party' | 'live' | 'create' | 'store' | 'chat' | 'profile';

const BOTTOM_NAV_ITEMS: {
  id: BottomNavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'party', label: 'Party', icon: Users },
  { id: 'live', label: 'Live', icon: Radio },
  { id: 'create', label: 'Create', icon: Plus },
  { id: 'store', label: 'Store', icon: ShoppingBag },
  { id: 'chat', label: 'Chat', icon: MessageCircle },
  { id: 'profile', label: 'Profile', icon: UserIcon },
];

const AngelLiveShell: React.FC = () => {
  const {
    authReady,
    profileLoaded,
    firebaseUser,
    currentUser,
    privateUser,
    allUsers,
    rooms,
    isSuperAdmin,
    hasAdminAccess,
    isDeviceBanned,
    deviceBanReason,
    appSettings,
    logout,
    connectionError,
    retryConnection,
    refreshAppData,
    toast,
    showToast,
    startDirectChat,
    unreadNotificationsCount,
    unreadChatsCount,
    activeBannerNotification,
    dismissBannerNotification,
    markNotificationRead,
  } = useAngelLive();

  const [publicPolicyId, setPublicPolicyId] = useState<LegalPolicyId | null>(() => {
    if (typeof window === 'undefined') return null;
    return getLegalPolicyFromPath(window.location.pathname);
  });
  const [showSplash, setShowSplash] = useState(() => !consumeSkipSplashFlag());
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [activeRoom, setActiveRoom] = useState<LiveRoom | null>(null);
  const [isRoomMinimized, setIsRoomMinimized] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [superAdminOpen, setSuperAdminOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadInitialSound, setUploadInitialSound] = useState('');
  const [viewedProfile, setViewedProfile] = useState<PublicProfile | null>(null);
  const [targetReelId, setTargetReelId] = useState<string | null>(null);
  const [targetChatId, setTargetChatId] = useState<string | null>(null);
  const [pinPromptRoom, setPinPromptRoom] = useState<LiveRoom | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const unlockedPrivateRoomIdsRef = useRef<Set<string>>(new Set());
  const handledProfileLinkRef = useRef(false);
  const lastBackExitPromptRef = useRef<number>(0);
  const handleOpenRoom = useCallback(
    (room: LiveRoom) => {
      const latestRoom = rooms.find((r) => r.id === room.id) || room;
      const requiresPin =
        latestRoom.type === 'party' &&
        Boolean(latestRoom.isPrivate) &&
        Boolean(latestRoom.pinCode) &&
        latestRoom.hostId !== currentUser.uid &&
        !unlockedPrivateRoomIdsRef.current.has(latestRoom.id);

      if (requiresPin) {
        setPinPromptRoom(latestRoom);
        setPinInput('');
        setPinError('');
        return;
      }

      setActiveRoom(latestRoom);
      setIsRoomMinimized(false);
    },
    [rooms, currentUser.uid]
  );
  const handleSubmitPrivatePin = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!pinPromptRoom) return;
      const latestRoom = rooms.find((r) => r.id === pinPromptRoom.id) || pinPromptRoom;
      const expectedPin = (latestRoom.pinCode || '').trim();
      const enteredPin = pinInput.replace(/\D/g, '').trim();
      if (!expectedPin || enteredPin === expectedPin) {
        unlockedPrivateRoomIdsRef.current.add(latestRoom.id);
        setPinPromptRoom(null);
        setPinInput('');
        setPinError('');
        setActiveRoom(latestRoom);
        setIsRoomMinimized(false);
        return;
      }
      setPinError('Incorrect PIN code. Please enter the valid Party PIN.');
    },
    [pinPromptRoom, pinInput, rooms]
  );
  const handleCloseRoom = useCallback(() => {
    setIsRoomMinimized(false);
    setActiveRoom(null);
  }, []);
  const handleMinimizeRoom = useCallback(() => setIsRoomMinimized(true), []);
  const handleExpandRoom = useCallback(() => setIsRoomMinimized(false), []);
  const handleClearInitialReel = useCallback(() => setTargetReelId(null), []);

  // Enable native Android auto-PiP whenever a Live or Party room is open so switching apps/notifications keeps it running in a floating PiP window
  useEffect(() => {
    void syncSystemAutoPip(Boolean(activeRoom));
    return () => {
      if (!activeRoom) {
        void syncSystemAutoPip(false);
      }
    };
  }, [activeRoom]);

  // Device-friendly Android swipe-back gesture & hardware back button navigation
  useEffect(() => {
    const unsubOverlays = registerNativeBackHandler(() => {
      if (pinPromptRoom) {
        setPinPromptRoom(null);
        setPinInput('');
        setPinError('');
        return true;
      }
      if (publicPolicyId) {
        if (typeof window !== 'undefined') {
          window.history.replaceState({}, '', '/');
        }
        setPublicPolicyId(null);
        return true;
      }
      if (viewedProfile) {
        setViewedProfile(null);
        return true;
      }
      if (activeRoom && !isRoomMinimized) {
        setIsRoomMinimized(true);
        return true;
      }
      if (superAdminOpen) {
        setSuperAdminOpen(false);
        return true;
      }
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (notificationsOpen) {
        setNotificationsOpen(false);
        return true;
      }
      if (uploadOpen) {
        setUploadOpen(false);
        return true;
      }
      if (searchOpen) {
        setSearchOpen(false);
        return true;
      }
      return false;
    }, 20);

    const unsubRoot = registerNativeBackHandler(() => {
      if (firebaseUser && activeTab !== 'home') {
        setActiveTab('home');
        return true;
      }
      const now = Date.now();
      if (now - lastBackExitPromptRef.current > 2000) {
        lastBackExitPromptRef.current = now;
        showToast('Press back again to exit Angel Live', 'info');
        return true;
      }
      return false;
    }, 10);

    return () => {
      unsubOverlays();
      unsubRoot();
    };
  }, [
    publicPolicyId,
    pinPromptRoom,
    viewedProfile,
    activeRoom,
    isRoomMinimized,
    superAdminOpen,
    settingsOpen,
    notificationsOpen,
    uploadOpen,
    searchOpen,
    firebaseUser,
    activeTab,
    showToast,
  ]);

  useEffect(() => {
    if (handledProfileLinkRef.current || !profileLoaded || allUsers.length === 0) return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sharedProfileUid = params.get('profile');
    if (!sharedProfileUid) return;

    const matched = allUsers.find((u) => u.uid === sharedProfileUid);
    if (!matched) return;

    handledProfileLinkRef.current = true;
    if (matched.uid === currentUser.uid) {
      setViewedProfile(null);
      setActiveTab('profile');
    } else {
      setViewedProfile(matched);
    }
    params.delete('profile');
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
  }, [profileLoaded, allUsers, currentUser.uid]);

  const handledLiveLinkRef = useRef(false);

  useEffect(() => {
    if (handledLiveLinkRef.current || !profileLoaded || rooms.length === 0) return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sharedLiveId = params.get('live');
    if (!sharedLiveId) return;

    const matchedRoom = rooms.find((r) => r.id === sharedLiveId && r.status === 'live');
    if (!matchedRoom) return;

    handledLiveLinkRef.current = true;
    handleOpenRoom(matchedRoom);
    params.delete('live');
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
  }, [profileLoaded, rooms, handleOpenRoom]);

  const handleVisitProfile = (profile: PublicProfile) => {
    if (profile.uid === currentUser.uid) {
      setViewedProfile(null);
      setActiveTab('profile');
      return;
    }
    setViewedProfile(profile);
  };

  const handleOpenReel = (reel: Reel) => {
    setViewedProfile(null);
    if (reel.visibility === 'private') {
      return;
    }
    setTargetReelId(reel.id);
    setActiveTab('home');
  };

  const handleOpenUpload = (prefillSound = '') => {
    setUploadInitialSound(prefillSound);
    setUploadOpen(true);
  };

  const handleMessageUser = async (profile: PublicProfile) => {
    const thread = await startDirectChat(profile);
    setViewedProfile(null);
    setTargetChatId(thread.id);
    setActiveTab('chat');
  };

  const handleOpenChatById = (chatId: string) => {
    setViewedProfile(null);
    if (activeRoom) setIsRoomMinimized(true);
    if (chatId) {
      setTargetChatId(chatId);
    }
    setActiveTab('chat');
  };

  const handleOpenReelById = (reelId: string) => {
    setViewedProfile(null);
    if (activeRoom) setIsRoomMinimized(true);
    if (reelId) {
      setTargetReelId(reelId);
    }
    setActiveTab('home');
  };

  const handleOpenBannerNotification = (notif: AppNotification) => {
    void markNotificationRead(notif.id);
    dismissBannerNotification();

    if (notif.targetRoute === 'chat') {
      handleOpenChatById(notif.targetId);
      return;
    }
    if (notif.targetRoute === 'room') {
      const targetRoom = rooms.find((r) => r.id === notif.targetId && r.status === 'live');
      if (targetRoom) {
        handleOpenRoom(targetRoom);
      } else {
        showToast('This live room has already ended', 'info');
      }
      return;
    }
    if (notif.targetRoute === 'reel' && notif.targetId) {
      handleOpenReelById(notif.targetId);
      return;
    }
    if (notif.targetRoute === 'profile') {
      const profile = allUsers.find((u) => u.uid === (notif.targetId || notif.senderUid));
      if (profile) {
        handleVisitProfile(profile);
        return;
      }
    }
    setNotificationsOpen(true);
  };

  const handleNavClick = (id: BottomNavKey) => {
    if (id === 'create') {
      handleOpenUpload();
      return;
    }
    setActiveTab(id);
  };

  // Public standalone legal & safety pages (/privacy-policy, /account-deletion, /child-safety, /terms)
  if (publicPolicyId) {
    return (
      <LegalPublicPage
        initialPolicyId={publicPolicyId}
        onExitPublicPage={() => {
          if (typeof window !== 'undefined') {
            window.history.replaceState({}, '', '/');
          }
          setPublicPolicyId(null);
        }}
      />
    );
  }

  // Show 3D Sideways-Spin Splash Screen first
  if (showSplash) {
    return (
      <AnimatePresence>
        <SplashScreen onComplete={() => setShowSplash(false)} />
      </AnimatePresence>
    );
  }

  // Wait for Firebase Auth readiness
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0B0814] flex flex-col items-center justify-center gap-4 p-6">
        <img
          src={ANGEL_LOGO_URL}
          alt="Angel Live"
          referrerPolicy="no-referrer"
          className="w-20 h-20 object-contain animate-pulse"
        />
        <p className="text-xs text-[#B8AED1]">Connecting to Angel Live...</p>
      </div>
    );
  }

  // Mandatory Sign Up / Sign In screen for unauthenticated visitors
  if (!firebaseUser) {
    return (
      <>
        <OfflineIndicator />
        <AuthScreen />
        <PWAInstallBanner />
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              className={`fixed top-6 left-1/2 -translate-x-1/2 z-[120] px-4 py-2.5 rounded-2xl text-xs font-semibold shadow-2xl border backdrop-blur-md max-w-[90vw] text-center ${
                toast.tone === 'error'
                  ? 'bg-rose-950/90 border-rose-500/40 text-rose-100'
                  : toast.tone === 'gold'
                  ? 'bg-[#1D1433]/95 border-[#F5C451]/45 text-[#F5C451]'
                  : 'bg-[#17112B]/95 border-white/15 text-white'
              }`}
            >
              {toast.text}
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }

  const isImmersiveHome = activeTab === 'home';

  // Enforce Device Ban, ID Ban, or ID Suspension for non-Super-Admin users
  if (
    profileLoaded &&
    !isSuperAdmin &&
    (isDeviceBanned ||
      currentUser.accountStatus === 'banned' ||
      currentUser.accountStatus === 'suspended')
  ) {
    const title = isDeviceBanned
      ? 'Device Permanently Restricted'
      : currentUser.accountStatus === 'banned'
      ? 'Account Permanently Banned'
      : 'Account Temporarily Suspended';
    const reason = isDeviceBanned
      ? deviceBanReason
      : currentUser.statusReason ||
        'Your account has been restricted for violating Angel Live guidelines.';

    return (
      <div className="min-h-screen bg-[#0B0814] text-white flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-3xl bg-[#151024] border border-rose-500/40 p-6 text-center space-y-4 shadow-2xl">
          <span className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-300">
            <Ban className="w-7 h-7" />
          </span>
          <h1 className="font-display text-xl font-bold text-white">{title}</h1>
          <p className="text-xs text-[#C8BEE3] leading-relaxed">{reason}</p>
          {currentUser.accountStatus === 'suspended' && currentUser.suspendedUntil && (
            <p className="text-xs font-mono-num font-bold text-amber-300">
              Suspended Until: {currentUser.suspendedUntil}
            </p>
          )}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full min-h-[46px] rounded-xl bg-rose-600/25 hover:bg-rose-600/35 border border-rose-500/45 text-rose-100 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Log Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Enforce 15-Day Deactivation / Account Deletion Recovery Gate
  if (
    profileLoaded &&
    (currentUser.accountStatus === 'deactivated' ||
      privateUser.deletionStatus === 'pending_deletion' ||
      currentUser.accountStatus === 'deleted')
  ) {
    return (
      <>
        <DeactivatedAccountGate />
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              className={`fixed top-6 left-1/2 -translate-x-1/2 z-[120] px-4 py-2.5 rounded-2xl text-xs font-semibold shadow-2xl border backdrop-blur-md max-w-[90vw] text-center ${
                toast.tone === 'error'
                  ? 'bg-rose-950/90 border-rose-500/40 text-rose-100'
                  : toast.tone === 'gold'
                  ? 'bg-[#1D1433]/95 border-[#F5C451]/45 text-[#F5C451]'
                  : 'bg-[#17112B]/95 border-white/15 text-white'
              }`}
            >
              {toast.text}
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }

  // Enforce Global Maintenance Mode for non-Super-Admin users
  if (profileLoaded && !isSuperAdmin && appSettings.maintenanceMode) {
    return (
      <div className="min-h-screen bg-[#0B0814] text-white flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-3xl bg-[#151024] border border-[#F5C451]/35 p-6 text-center space-y-4 shadow-2xl">
          <span className="w-14 h-14 mx-auto rounded-2xl bg-[#F5C451]/15 border border-[#F5C451]/40 flex items-center justify-center text-[#F5C451]">
            <Wrench className="w-7 h-7" />
          </span>
          <h1 className="font-display text-xl font-bold text-white">Scheduled Maintenance</h1>
          <p className="text-xs text-[#C8BEE3] leading-relaxed">
            {appSettings.maintenanceMessage ||
              'Angel Live is being upgraded right now. Please check back shortly.'}
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full min-h-[44px] rounded-xl bg-white/8 hover:bg-white/15 text-xs font-bold text-white flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Switch Account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0814] text-[#F7F4FF] flex flex-col lg:flex-row">
      {/* One-time post-Google Sign-In onboarding modal */}
      {profileLoaded && !currentUser.onboardingCompleted && <GoogleOnboardingModal />}

      {/* Desktop Left Royal Navigation Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 xl:w-72 shrink-0 bg-[#100B1E] border-r border-white/8 sticky top-0 h-screen p-5 justify-between">
        <div className="space-y-6">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <img
              src={ANGEL_LOGO_URL}
              alt="Angel Live"
              referrerPolicy="no-referrer"
              className="w-12 h-12 object-contain drop-shadow-[0_4px_14px_rgba(245,196,81,0.3)] group-hover:scale-105 transition-transform"
            />
            <div>
              <span className="font-display text-lg font-bold text-white block leading-none">
                Angel Live
              </span>
              <span className="text-[11px] text-[#F5C451] font-medium">Videos · Live · Party</span>
            </div>
          </button>

          {/* Primary Destinations */}
          <nav className="space-y-1.5" aria-label="Primary navigation">
            {BOTTOM_NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const isCreate = id === 'create';
              const active = !isCreate && activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleNavClick(id)}
                  className={`w-full min-h-[46px] px-4 rounded-xl flex items-center gap-3 text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    isCreate
                      ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] shadow-[0_6px_20px_rgba(245,196,81,0.28)] hover:brightness-110'
                      : active
                      ? 'bg-gradient-to-r from-[#F5C451]/18 to-[#9B5CFF]/15 text-[#F5C451] border border-[#F5C451]/35'
                      : 'text-[#B8AED1] hover:text-white hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="flex-1 text-left">{isCreate ? 'Create Video (+)' : label}</span>
                  {id === 'chat' && unreadChatsCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-sky-500 text-white text-[10px] font-extrabold font-mono-num">
                      {unreadChatsCount > 99 ? '99+' : unreadChatsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Quick Actions (Install App, Bell & Settings) */}
        <div className="pt-4 border-t border-white/8 space-y-2.5">
          <PWAInstallButton variant="sidebar" />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              className="relative min-h-[40px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-[#D7CEF0] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Bell className="w-4 h-4 text-[#F5C451]" />
              Alerts
              {unreadNotificationsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-rose-500 text-white text-[10px] font-extrabold font-mono-num leading-none">
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="min-h-[40px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-[#D7CEF0] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-4 h-4 text-[#F5C451]" />
              Settings
            </button>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`w-full p-2.5 rounded-2xl border flex items-center gap-3 text-left transition-colors cursor-pointer ${
              activeTab === 'profile'
                ? 'bg-[#22183E] border-[#F5C451]/45'
                : 'bg-[#17112B] hover:bg-[#1E1638] border-white/8'
            }`}
          >
            <AngelAvatar
              src={currentUser.avatarUrl}
              name={currentUser.displayName || 'Angel'}
              size="sm"
              frameId={currentUser.activeFrameId}
              showBlueTick={hasEffectiveBlueTick(currentUser)}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {currentUser.displayName || 'Angel User'}
                </p>
                <StaffRoleBadges
                  isAngelAdmin={currentUser.isAngelAdmin}
                  isAngelOfficial={currentUser.isAngelOfficial}
                  isOfficialModerator={currentUser.isOfficialModerator}
                  compact
                />
              </div>
              <p className="text-[11px] font-mono-num text-[#F5C451] truncate">
                {privateUser.coins.toLocaleString()} Coins ·{' '}
                {getEffectiveSuperVipLevel(currentUser) > 0
                  ? `SVIP ${getEffectiveSuperVipLevel(currentUser)}`
                  : `VIP ${getEffectiveVipLevel(currentUser)}`}
              </p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Responsive Content Area with Global Pull-to-Refresh */}
      <PullToRefresh
        onRefresh={refreshAppData}
        disabled={Boolean(
          activeRoom ||
            viewedProfile ||
            uploadOpen ||
            settingsOpen ||
            superAdminOpen ||
            notificationsOpen ||
            searchOpen
        )}
        className="flex-1 flex flex-col min-w-0"
      >
        {/* Clean Mobile Sticky Top Bar: Brand (Left) | Notifications Bell & Settings Gear (Right) */}
        {!isImmersiveHome && (
          <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-[#0B0814]/90 backdrop-blur-md border-b border-white/8 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <img
                src={ANGEL_LOGO_URL}
                alt="Angel Live"
                referrerPolicy="no-referrer"
                className="w-9 h-9 object-contain"
              />
              <span className="font-display text-base font-bold text-white whitespace-nowrap">
                Angel Live
              </span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                aria-label="Notifications"
                className="relative min-h-[42px] min-w-[42px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-[#E8E1FA] transition-colors cursor-pointer"
              >
                <Bell className="w-5 h-5" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold font-mono-num flex items-center justify-center shadow-lg">
                    {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Account settings"
                className="min-h-[42px] min-w-[42px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-[#F5C451] transition-colors cursor-pointer"
              >
                <Settings className="w-5 h-5" />
              </button>
            </div>
          </header>
        )}

        {/* Global Announcement Banner (when configured by Super Admin) */}
        {appSettings.announcementBanner && (
          <div className="bg-gradient-to-r from-[#261442] via-[#2D1A10] to-[#261442] border-b border-[#F5C451]/30 px-4 py-2 flex items-center justify-center gap-2 text-xs text-[#F7E5B2] z-20">
            <Megaphone className="w-3.5 h-3.5 text-[#F5C451] shrink-0" />
            <p className="truncate font-semibold">{appSettings.announcementBanner}</p>
          </div>
        )}

        {/* Active Tab Viewport */}
        {isImmersiveHome ? (
          <main className="flex-1 w-full relative">
            {connectionError && (
              <div className="fixed top-16 left-4 right-4 lg:left-72 z-40 rounded-2xl bg-amber-950/90 border border-[#F5C451]/45 px-4 py-2.5 flex items-center justify-between gap-3 backdrop-blur-md">
                <p className="text-xs text-[#F7E5B2] leading-relaxed">{connectionError}</p>
                <button
                  type="button"
                  onClick={() => void retryConnection()}
                  className="min-h-[36px] px-3.5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-bold shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}
            <VideoFeedHome
              onVisitProfile={handleVisitProfile}
              onOpenMyProfile={() => setActiveTab('profile')}
              onOpenUpload={handleOpenUpload}
              initialReelId={targetReelId}
              onClearInitialReel={handleClearInitialReel}
            />
          </main>
        ) : (
          <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
            {connectionError && (
              <div className="mb-4 rounded-2xl bg-amber-950/60 border border-[#F5C451]/40 px-4 py-3 flex items-center justify-between gap-3">
                <p className="text-xs text-[#F7E5B2] leading-relaxed">{connectionError}</p>
                <button
                  type="button"
                  onClick={() => void retryConnection()}
                  className="min-h-[36px] px-3.5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-bold shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {activeTab === 'party' && <PartyTab onOpenRoom={handleOpenRoom} />}

            {activeTab === 'live' && (
              <LiveStreamingTab
                onOpenRoom={handleOpenRoom}
                onOpenSearch={() => setSearchOpen(true)}
              />
            )}

            {activeTab === 'store' && <StoreTab />}

            {activeTab === 'chat' && (
              <ChatTab onVisitProfile={handleVisitProfile} initialChatId={targetChatId} />
            )}

            {activeTab === 'profile' && (
              <ProfileTab
                onOpenReel={handleOpenReel}
                onOpenStore={() => setActiveTab('store')}
                onMessageUser={(p) => void handleMessageUser(p)}
                onOpenNotifications={() => setNotificationsOpen(true)}
                onOpenSettings={() => setSettingsOpen(true)}
                onOpenSuperAdmin={hasAdminAccess ? () => setSuperAdminOpen(true) : undefined}
              />
            )}
          </main>
        )}
      </PullToRefresh>

      {/* Fixed Mobile Bottom Navigation Bar: 3 Left (Home, Party, Live) | Center (+) | 3 Right (Store, Chat, Profile) */}
      <nav
        aria-label="Bottom navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[4rem] pb-[env(safe-area-inset-bottom)] pt-0.5 bg-[#0E091A]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-7 items-center px-0.5 max-w-[100vw] overflow-hidden"
      >
        {BOTTOM_NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isCreate = id === 'create';
          const active = !isCreate && activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNavClick(id)}
              aria-label={isCreate ? 'Create video' : label}
              className="min-w-0 min-h-[48px] px-0.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
            >
              {isCreate ? (
                <span className="w-9 h-8 min-[380px]:w-10 rounded-xl bg-gradient-to-r from-[#9B5CFF] via-[#D99B26] to-[#F5C451] text-[#140D04] flex items-center justify-center shadow-[0_0_18px_rgba(245,196,81,0.45)] active:scale-95 transition-transform">
                  <Plus className="w-5 h-5 stroke-[2.7]" />
                </span>
              ) : (
                <span className="relative flex items-center justify-center">
                  <Icon
                    className={`w-5 h-5 transition-colors ${
                      active ? 'text-[#F5C451]' : 'text-[#9B8FC0]'
                    }`}
                  />
                  {id === 'chat' && unreadChatsCount > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-sky-500 text-white text-[9px] font-extrabold font-mono-num flex items-center justify-center shadow">
                      {unreadChatsCount > 9 ? '9+' : unreadChatsCount}
                    </span>
                  )}
                </span>
              )}
              {!isCreate && (
                <span
                  className={`text-[9.5px] min-[380px]:text-[10px] font-semibold tracking-tight leading-none whitespace-nowrap truncate max-w-full ${
                    active ? 'text-[#F5C451]' : 'text-[#9B8FC0]'
                  }`}
                >
                  {label}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Create / Upload Short Video Modal (Triggered by Central + Button or Use Sound) */}
      <UploadReelModal
        open={uploadOpen}
        initialSoundTitle={uploadInitialSound}
        onClose={() => setUploadOpen(false)}
        onPublished={(reel) => {
          if (reel.visibility === 'private') {
            setActiveTab('profile');
            return;
          }
          setTargetReelId(reel.id);
          setActiveTab('home');
        }}
      />

      {/* Global Notifications Sheet (Top Bar Bell Icon) */}
      <NotificationsModal
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        onOpenRoom={handleOpenRoom}
        onVisitProfile={handleVisitProfile}
        onOpenChat={handleOpenChatById}
        onOpenReel={handleOpenReelById}
      />

      {/* Global Account Settings Modal (Top Bar Settings Gear Icon) */}
      <AccountSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenSuperAdmin={
          hasAdminAccess
            ? () => {
                setSettingsOpen(false);
                setSuperAdminOpen(true);
              }
            : undefined
        }
      />

      {/* Admin Control Center (Super Admins & Assigned Sub-Admins) */}
      {hasAdminAccess && (
        <SuperAdminModal open={superAdminOpen} onClose={() => setSuperAdminOpen(false)} />
      )}

      {/* Global Live / 1v1 PK / Party Room Full-Screen Overlay (stays mounted when minimized into floating mini-player!) */}
      {activeRoom && (
        <LiveRoomOverlay
          room={activeRoom}
          minimized={isRoomMinimized}
          onMinimize={handleMinimizeRoom}
          onExpand={handleExpandRoom}
          onClose={handleCloseRoom}
          onVisitProfile={(p) => {
            setIsRoomMinimized(true);
            handleVisitProfile(p);
          }}
          onMessageUser={(p) => {
            setIsRoomMinimized(true);
            void handleMessageUser(p);
          }}
        />
      )}

      {/* Global User Discovery Search Modal */}
      <UserSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectUser={handleVisitProfile}
      />

      {/* Visiting Another User's Profile Modal */}
      {viewedProfile && (
        <div
          className="fixed inset-0 z-50 bg-[#0B0814]/95 backdrop-blur-md overflow-y-auto p-4 sm:p-6"
          onClick={() => setViewedProfile(null)}
        >
          <div className="max-w-4xl mx-auto" onClick={(e) => e.stopPropagation()}>
            <ProfileTab
              viewedProfile={viewedProfile}
              onCloseViewed={() => setViewedProfile(null)}
              onOpenReel={handleOpenReel}
              onOpenStore={() => {
                setViewedProfile(null);
                setActiveTab('store');
              }}
              onMessageUser={(p) => void handleMessageUser(p)}
            />
          </div>
        </div>
      )}

      {/* Private Party PIN Entry Modal */}
      {pinPromptRoom && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => {
            setPinPromptRoom(null);
            setPinInput('');
            setPinError('');
          }}
        >
          <form
            onSubmit={handleSubmitPrivatePin}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#151024] border border-[#F5C451]/40 p-6 space-y-4 shadow-[0_24px_64px_rgba(0,0,0,0.8)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-[#F5C451]/15 border border-[#F5C451]/45 flex items-center justify-center text-[#F5C451] shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-base font-bold text-white truncate">
                    Private Party Room
                  </h3>
                  <p className="text-[11px] text-[#9B8FC0] truncate">
                    {pinPromptRoom.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPinPromptRoom(null);
                  setPinInput('');
                  setPinError('');
                }}
                aria-label="Close PIN modal"
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#B8AED1] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#C8BEE3] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#F5C451]" />
                Enter Room PIN Code
              </label>
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                maxLength={6}
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (pinError) setPinError('');
                }}
                placeholder="4–6 digit PIN"
                className="w-full min-h-[46px] px-4 rounded-xl bg-[#0D0918] border border-white/15 text-center text-lg font-mono-num tracking-[0.35em] text-white placeholder:tracking-normal placeholder:text-sm placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
              />
              {pinError && (
                <p className="text-xs font-semibold text-rose-400 text-center pt-0.5">
                  {pinError}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setPinPromptRoom(null);
                  setPinInput('');
                  setPinError('');
                }}
                className="min-h-[44px] rounded-xl bg-white/8 hover:bg-white/12 text-xs font-bold text-[#C8BEE3] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={pinInput.length < 4}
                className="min-h-[44px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-extrabold disabled:opacity-45 cursor-pointer"
              >
                Unlock &amp; Enter
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Offline Connectivity Indicator & In-App Install Banner */}
      <OfflineIndicator />
      {!activeRoom && <PWAInstallBanner />}

      {/* Floating Interactive In-App Notification Banner (Chats, Gifts, Likes, Follows, Live, Moderation) */}
      <AnimatePresence>
        {activeBannerNotification && (
          <motion.div
            key={activeBannerNotification.id}
            initial={{ opacity: 0, y: -24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.96 }}
            className="fixed top-3 left-3 right-3 sm:left-auto sm:right-5 sm:w-[380px] z-[110] rounded-2xl bg-[#19112E]/96 border border-[#F5C451]/45 shadow-[0_14px_40px_rgba(0,0,0,0.75)] backdrop-blur-xl p-3 flex items-center gap-3"
          >
            <button
              type="button"
              onClick={() => handleOpenBannerNotification(activeBannerNotification)}
              className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
            >
              <AngelAvatar
                src={activeBannerNotification.senderAvatar}
                name={activeBannerNotification.senderName || 'Angel Live'}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold text-[#F5C451] truncate">
                  {activeBannerNotification.title}
                </p>
                <p className="text-[11px] text-white/95 line-clamp-2 leading-snug">
                  {activeBannerNotification.body}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={dismissBannerNotification}
              aria-label="Dismiss notification"
              className="min-h-[32px] min-w-[32px] rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#C8BEE3] shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className={`fixed top-16 lg:top-6 left-1/2 -translate-x-1/2 z-[120] px-4 py-2.5 rounded-2xl text-xs font-semibold shadow-2xl border backdrop-blur-md max-w-[90vw] text-center ${
              toast.tone === 'error'
                ? 'bg-rose-950/90 border-rose-500/40 text-rose-100'
                : toast.tone === 'gold'
                ? 'bg-[#1D1433]/95 border-[#F5C451]/45 text-[#F5C451]'
                : 'bg-[#17112B]/95 border-white/15 text-white'
            }`}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AngelLiveProvider>
        <AngelLiveShell />
        <AppUpdateGate />
      </AngelLiveProvider>
    </ErrorBoundary>
  );
}
