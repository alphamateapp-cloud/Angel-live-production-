import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, updateProfile, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { apiUrl, resolveServerMediaUrl } from '../config/api';
import { APP_VERSION, APP_VERSION_CODE, DEFAULT_PLAY_STORE_URL } from '../config/appVersion';
import {
  clampPitchOffset,
  clampWarmth,
  sanitizeVoicePreset,
  type VoiceChangerPresetId,
} from '../utils/voiceChangerEngine';
import { realtimeSocket } from '../services/realtimeSocket';
import {
  activeSlotIndex,
  auth,
  clampArray,
  clampString,
  db,
  deleteCurrentFirebaseUser,
  formatAuthError,
  handleFirestoreError,
  hashRecoveryCode,
  isOfflineError,
  OperationType,
  reconnectFirestore,
  sanitizeId,
  sanitizeUsername,
  setOrUpdateAccountPassword,
  signInAccountIntoSlot,
  signInWithEmail,
  signInWithGoogle,
  signOutAccountSlot,
  signOutUser,
  signUpWithEmail,
  testConnection,
  toCompactAvatarUrl,
  toDisplayEmail,
} from '../firebase';
import {
  ASSETS,
  COIN_PRICE_PKR_PER_COIN,
  HOST_GIFT_SHARE_RATE,
  MIN_WITHDRAWAL_DIAMONDS,
  STORE_FRAMES,
  STORE_GIFTS,
  STORE_TAGS,
} from '../data/angelCatalog';
import {
  getLevelFromGiftedCoins,
  getTierForLevel,
  MAX_ANGEL_LEVEL,
} from '../data/levelSystem';
import {
  detectGiftAnimationFormat,
  MAX_CLOUD_GIFT_BYTES,
  prefetchGiftMediaUrls,
  readLocalGiftBlob,
  uploadGiftMediaToFirestore,
} from '../utils/giftMedia';
import {
  getEffectiveSuperVipLevel,
  getEffectiveVipLevel,
  getUnlockedSuperVipFromLevel,
  getUnlockedVipFromLevel,
  isVipOrSvipFrameUnlocked,
  MAX_SUPER_VIP_LEVEL,
  MAX_VIP_LEVEL,
} from '../data/vipCharmSystem';
import { getOrCreateDeviceId, isSuperAdminEmail } from '../utils/superAdmin';
import {
  DEFAULT_MODERATOR_POWERS,
  DEFAULT_OFFICIAL_POWERS,
  hasAdminPermission,
  hasModPowerPermission,
  type AdminPermissionKey,
  type ModPowerKey,
} from '../data/adminPermissions';
import { isProtectedStaffProfile } from '../components/VerificationBadges';
import {
  getSystemNotificationPermission,
  playNotificationChime,
  requestSystemNotificationPermission,
  sendOutOfAppNotification,
} from '../utils/deviceNative';
import {
  findNextFreeSlotIndex,
  loadSavedAccountSlots,
  MAX_ACCOUNT_SLOTS,
  removeSavedAccountSlot,
  switchToAccountSlot,
  upsertSavedAccountSlot,
  type SavedAccountSlot,
} from '../utils/multiAccount';
import {
  CP_COST_BESTIE,
  CP_COST_COUPLE,
  VIP_SEAT_INDEX,
  type AdminStoreItemOverride,
  type Agency,
  type AppNotification,
  type AppNotificationType,
  type AppSettings,
  type BannedDevice,
  type ChatThread,
  type CoinSellerAgency,
  type CoinSellerTransaction,
  type CpRequest,
  type GiftEarning,
  KycDocumentType,
  KycRequest,
  LiveRoom,
  PrivateUser,
  PublicProfile,
  Reel,
  type RoomSeatRequest,
  RoomContributor,
  RoomSeat,
  RoomType,
  StaffRoleRecord,
  StoreFrameItem,
  StoreGiftItem,
  StoreTagItem,
  WithdrawalMethod,
  WithdrawalRequest,
} from '../types/angel';

interface ToastMessage {
  id: string;
  text: string;
  tone: 'gold' | 'info' | 'error';
}

interface PendingSignupInfo {
  displayName: string;
  username: string;
}

interface AngelLiveContextValue {
  authReady: boolean;
  profileLoaded: boolean;
  firebaseUser: User | null;
  currentUser: PublicProfile;
  privateUser: PrivateUser;
  allUsers: PublicProfile[];
  agencies: Agency[];
  coinSellers: CoinSellerAgency[];
  myHostAgency: Agency | null;
  myCoinSellerAgency: CoinSellerAgency | null;
  rooms: LiveRoom[];
  reels: Reel[];
  privateReels: Reel[];
  chats: ChatThread[];
  cpRequests: CpRequest[];
  incomingCpRequests: CpRequest[];
  outgoingCpRequests: CpRequest[];
  savedAccounts: SavedAccountSlot[];
  activeAccountSlot: number;
  giftEarnings: GiftEarning[];
  withdrawals: WithdrawalRequest[];
  isSuperAdmin: boolean;
  myStaffRole: StaffRoleRecord | null;
  isDelegatedAdmin: boolean;
  hasAdminAccess: boolean;
  adminPermissions: string[];
  isAngelAdmin: boolean;
  isAngelOfficial: boolean;
  isOfficialModerator: boolean;
  modPowers: string[];
  hasAdminPerm: (perm: AdminPermissionKey) => boolean;
  hasModPower: (power: ModPowerKey) => boolean;
  hasAnyModPower: boolean;
  moderatorIssueWarning: (targetUid: string, reason: string, roomId?: string) => Promise<boolean>;
  moderatorLiveBan24h: (
    targetUid: string,
    reason: string,
    activeRoomId?: string,
    durationHours?: number
  ) => Promise<boolean>;
  moderatorSuspendUser: (targetUid: string, reason: string, durationHours?: number) => Promise<boolean>;
  moderatorBlockAccount: (targetUid: string, reason: string) => Promise<boolean>;
  moderatorBanDevice: (targetUid: string, reason: string) => Promise<boolean>;
  moderatorClearRoomChat: (roomId: string) => Promise<number>;
  moderatorDeleteRoomMessage: (roomId: string, messageId: string) => Promise<boolean>;
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  unreadChatsCount: number;
  activeBannerNotification: AppNotification | null;
  dismissBannerNotification: () => void;
  notifPermission: 'granted' | 'denied' | 'default' | 'unsupported';
  enableSystemNotifications: () => Promise<boolean>;
  createAppNotification: (params: {
    recipientUid: string;
    type: AppNotificationType;
    title: string;
    body: string;
    targetId?: string;
    targetRoute?: AppNotification['targetRoute'];
  }) => Promise<void>;
  markNotificationRead: (notifId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  clearAllNotifications: () => Promise<void>;
  deviceId: string;
  isDeviceBanned: boolean;
  deviceBanReason: string;
  appSettings: AppSettings;
  storeGifts: StoreGiftItem[];
  storeFrames: StoreFrameItem[];
  storeTags: StoreTagItem[];
  myKycRequest: KycRequest | null;
  submitKycRequest: (params: {
    fullName: string;
    documentType: KycDocumentType;
    documentNumber: string;
    country: string;
    idDocNote: string;
  }) => Promise<boolean>;
  logAdminAction: (action: string, targetId: string, details: string) => Promise<void>;
  connectionError: string | null;
  retryConnection: () => Promise<void>;
  refreshAppData: () => Promise<void>;
  toast: ToastMessage | null;
  showToast: (text: string, tone?: 'gold' | 'info' | 'error') => void;
  loginWithGoogle: () => Promise<void>;
  registerWithEmail: (params: {
    displayName: string;
    username: string;
    email: string;
    password: string;
  }) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  completeGoogleOnboarding: (params: {
    displayName: string;
    username: string;
    password?: string;
  }) => Promise<void>;
  updateAccountPassword: (newPassword: string) => Promise<void>;
  saveVoiceChangerSettings: (params: {
    preset: VoiceChangerPresetId;
    pitchOffset: number;
    warmth: number;
  }) => Promise<boolean>;
  logout: () => Promise<void>;
  addAccountSlot: (params: {
    mode: 'google' | 'email_signin' | 'email_signup';
    email?: string;
    password?: string;
    displayName?: string;
  }) => Promise<void>;
  switchAccountSlot: (slotIndex: number) => void;
  removeAccountSlot: (slotIndex: number) => Promise<void>;
  requestAccountDeletion: () => Promise<boolean>;
  sendAccountRecoveryCode: () => Promise<{
    deliveryMode: 'email' | 'preview';
    email: string;
    previewCode?: string;
  }>;
  verifyAndRecoverAccount: (code: string) => Promise<boolean>;
  finalizeExpiredDeletion: () => Promise<void>;
  updateMyProfile: (patch: Partial<PublicProfile>) => Promise<void>;
  updatePrivateContact: (patch: { phoneNumber?: string }) => Promise<void>;
  toggleFollow: (targetUid: string) => Promise<void>;
  toggleBlock: (targetUid: string) => Promise<void>;
  purchaseFrame: (frameId: string, price: number) => Promise<boolean>;
  equipVipOrSvipFrame: (frameId: string) => Promise<void>;
  purchaseTag: (tagId: string, price: number) => Promise<boolean>;
  purchaseGift: (giftId: string, price: number) => Promise<boolean>;
  buyCoinPackage: (
    coins: number,
    pricePkr: number,
    paymentMethod: WithdrawalMethod
  ) => Promise<boolean>;
  exchangeDiamondsToCoins: (diamondsAmount: number) => Promise<boolean>;
  requestDiamondWithdrawal: (params: {
    method: WithdrawalMethod;
    diamonds: number;
    accountTitle: string;
    accountNumber: string;
    bankName?: string;
  }) => Promise<boolean>;
  claimAchievement: (achId: string, rewardCoins: number, badgeLabel: string) => Promise<void>;
  joinAgency: (agency: Agency) => Promise<void>;
  createAgency: (name: string, tagline: string) => Promise<void>;
  setCpPartner: (
    partner: PublicProfile | null,
    bondType?: 'couple' | 'bestie'
  ) => Promise<void>;
  sendCpRequest: (target: PublicProfile, bondType: 'couple' | 'bestie') => Promise<boolean>;
  acceptCpRequest: (request: CpRequest) => Promise<boolean>;
  rejectCpRequest: (request: CpRequest) => Promise<void>;
  cancelCpRequest: (request: CpRequest) => Promise<void>;
  breakCpBond: () => Promise<void>;
  recordCpInboxMessage: (peerUid: string) => Promise<void>;
  createLiveRoom: (params: {
    title: string;
    type: RoomType;
    coverUrl: string;
    challenger?: PublicProfile | null;
    seatCapacity?: 8 | 16;
    localCoverPreviewUrl?: string;
    isPrivate?: boolean;
    pinCode?: string;
  }) => Promise<LiveRoom>;
  updateRoomCover: (roomId: string, coverUrl: string, localPreviewUrl?: string) => Promise<void>;
  endLiveRoom: (roomId: string, silent?: boolean) => Promise<void>;
  scheduleHostRoomAutoClose: (
    roomId: string,
    delayMs?: number,
    options?: { onlyIfEmpty?: boolean }
  ) => void;
  cancelHostRoomAutoClose: (roomId: string) => void;
  setActiveOpenRoomId: (roomId: string | null) => void;
  clearStuckPartyRooms: (forceAll?: boolean) => Promise<number>;
  sendGiftInRoom: (
    room: LiveRoom,
    gift: StoreGiftItem,
    pkTarget?: 'host' | 'challenger',
    partyRecipientUid?: string,
    comboCount?: number
  ) => Promise<boolean>;
  togglePartySeat: (
    room: LiveRoom,
    seatIndex: number,
    options?: { fromInvite?: boolean }
  ) => Promise<void>;
  requestPartySeat: (room: LiveRoom, preferredSeatIndex?: number) => Promise<void>;
  cancelPartySeatRequest: (room: LiveRoom) => Promise<void>;
  toggleMySeatMic: (room: LiveRoom) => Promise<void>;
  toggleMuteAllPartyGuests: (room: LiveRoom) => Promise<void>;
  sessionCoverMap: Record<string, string>;
  publishReel: (params: {
    caption: string;
    tags: string[];
    musicTitle: string;
    mediaUrl: string;
    mediaType: 'video' | 'image';
    visibility?: 'public' | 'private';
    localPreviewUrl?: string;
    localMediaType?: 'video' | 'image';
  }) => Promise<Reel>;
  toggleReelVisibility: (reel: Reel) => Promise<void>;
  sessionMediaMap: Record<string, { url: string; mediaType: 'video' | 'image' }>;
  toggleLikeReel: (reel: Reel) => Promise<void>;
  toggleSaveReel: (reel: Reel) => Promise<void>;
  toggleSaveSound: (soundTitle: string) => Promise<void>;
  reportReel: (reelId: string, reason: string, details?: string) => Promise<void>;
  getFollowStatus: (targetUid: string) => 'none' | 'following' | 'friends';
  sendGiftToReel: (reel: Reel, gift: StoreGiftItem) => Promise<boolean>;
  incrementReelShare: (reel: Reel) => Promise<void>;
  startDirectChat: (target: PublicProfile) => Promise<ChatThread>;
  shareProfileToInbox: (params: {
    sharedProfile: PublicProfile;
    targetChat?: ChatThread;
    targetUser?: PublicProfile;
  }) => Promise<boolean>;
  createGroupChat: (title: string, members: PublicProfile[]) => Promise<ChatThread>;
  kickGroupMember: (chat: ChatThread, targetUid: string) => Promise<void>;
  deleteChatThread: (chat: ChatThread) => Promise<void>;
  clearChatMessages: (chat: ChatThread) => Promise<void>;
}

const EMPTY_PROFILE: PublicProfile = {
  uid: '',
  displayName: '',
  username: '',
  angelId: '',
  avatarUrl: '',
  bio: '',
  country: '',
  visibility: 'public',
  onboardingCompleted: true,
  termsAccepted: false,
  level: 0,
  xp: 0,
  vipLevel: 0,
  activeFrameId: '',
  activeTagId: '',
  badges: [],
  agencyId: '',
  agencyName: '',
  cpPartnerId: '',
  cpPartnerName: '',
  cpPartnerAvatar: '',
  cpLevel: 0,
  cpBondType: '',
  followersCount: 0,
  followingCount: 0,
  charmPoints: 0,
  followingIds: [],
  blockedIds: [],
};

const EMPTY_PRIVATE: PrivateUser = {
  uid: '',
  email: '',
  coins: 0,
  diamonds: 0,
  ownedFrames: [],
  ownedTags: [],
  ownedGifts: [],
  claimedAchievements: [],
  likedReelIds: [],
  savedReelIds: [],
  savedSounds: [],
};

const DEFAULT_APP_SETTINGS: AppSettings = {
  id: 'global',
  maintenanceMode: false,
  maintenanceMessage: 'Angel Live is undergoing scheduled maintenance. Please check back soon.',
  announcementBanner: '',
  coinPricePkrPer100k: 5000,
  hostGiftSharePercent: 60,
  minWithdrawalDiamonds: MIN_WITHDRAWAL_DIAMONDS,
  requireKycForWithdrawal: false,
  allowNewSignups: true,
  allowLiveStreaming: true,
  allowPartyRooms: true,
  allowVideoUploads: true,
  liveStreamEngine: 'webrtc',
  partyStreamEngine: 'webrtc',
  latestWebVersion: APP_VERSION,
  forceWebUpdate: false,
  latestAndroidVersion: APP_VERSION,
  latestAndroidVersionCode: APP_VERSION_CODE,
  forceAndroidUpdate: true,
  playStoreUrl: DEFAULT_PLAY_STORE_URL,
  updateReleaseNotes: '',
  updatedBy: '',
};

const AngelLiveContext = createContext<AngelLiveContextValue | null>(null);

export const AngelLiveProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<PublicProfile>(EMPTY_PROFILE);
  const [privateUser, setPrivateUser] = useState<PrivateUser>(EMPTY_PRIVATE);

  const [dbUsers, setDbUsers] = useState<PublicProfile[]>([]);
  const [dbAgencies, setDbAgencies] = useState<Agency[]>([]);
  const [dbCoinSellers, setDbCoinSellers] = useState<CoinSellerAgency[]>([]);
  const [dbRooms, setDbRooms] = useState<LiveRoom[]>([]);
  const [dbReels, setDbReels] = useState<Reel[]>([]);
  const [dbMyReels, setDbMyReels] = useState<Reel[]>([]);
  const [dbChats, setDbChats] = useState<ChatThread[]>([]);
  const [dbIncomingCp, setDbIncomingCp] = useState<CpRequest[]>([]);
  const [dbOutgoingCp, setDbOutgoingCp] = useState<CpRequest[]>([]);
  const refundingCpIdsRef = useRef<Set<string>>(new Set());
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountSlot[]>(() =>
    loadSavedAccountSlots()
  );
  const [dbGiftEarnings, setDbGiftEarnings] = useState<GiftEarning[]>([]);
  const [dbWithdrawals, setDbWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [storeOverrides, setStoreOverrides] = useState<AdminStoreItemOverride[]>([]);
  const [myKycRequest, setMyKycRequest] = useState<KycRequest | null>(null);
  const [isDeviceBanned, setIsDeviceBanned] = useState(false);
  const [deviceBanReason, setDeviceBanReason] = useState('');
  const [sessionMediaMap, setSessionMediaMap] = useState<
    Record<string, { url: string; mediaType: 'video' | 'image' }>
  >({});
  const [sessionCoverMap, setSessionCoverMap] = useState<Record<string, string>>({});
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const pendingEmailSignupRef = useRef<PendingSignupInfo | null>(null);
  const claimingEarningsRef = useRef(false);
  const claimingCoinTransfersRef = useRef(false);
  const effectiveCoinsRef = useRef<number>(0);
  const inFlightGiftCountRef = useRef<number>(0);
  const latestProfileRef = useRef<PublicProfile>(EMPTY_PROFILE);
  const hostAutoCloseTimersRef = useRef<Map<string, number>>(new Map());
  const autoEndedStuckRoomsRef = useRef<Set<string>>(new Set());
  const adminStuckSweepDoneRef = useRef<boolean>(false);
  const [staleRoomClockMs, setStaleRoomClockMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (inFlightGiftCountRef.current === 0) {
      effectiveCoinsRef.current = privateUser.coins;
    }
  }, [privateUser.coins]);

  useEffect(() => {
    latestProfileRef.current = currentUser;
  }, [currentUser]);

  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const [myStaffRole, setMyStaffRole] = useState<StaffRoleRecord | null>(null);
  const lastSeenWarningAtRef = useRef<string>('');
  const isSuperAdmin = useMemo(
    () => isSuperAdminEmail(firebaseUser?.email),
    [firebaseUser?.email]
  );
  const isDelegatedAdmin = useMemo(
    () =>
      Boolean(
        !isSuperAdmin &&
          myStaffRole &&
          Array.isArray(myStaffRole.permissions) &&
          (myStaffRole.permissions.length > 0 ||
            myStaffRole.isAngelAdmin === true ||
            myStaffRole.role === 'admin' ||
            myStaffRole.role === 'admin_moderator' ||
            myStaffRole.role === 'admin_official')
      ),
    [isSuperAdmin, myStaffRole]
  );
  const hasAdminAccess = isSuperAdmin || isDelegatedAdmin;
  const adminPermissions = useMemo(
    () => (Array.isArray(myStaffRole?.permissions) ? myStaffRole.permissions : []),
    [myStaffRole]
  );
  const isAngelAdmin = useMemo(
    () =>
      Boolean(
        isSuperAdmin ||
          currentUser.isAngelAdmin === true ||
          myStaffRole?.isAngelAdmin === true ||
          myStaffRole?.role === 'admin' ||
          myStaffRole?.role === 'admin_moderator' ||
          myStaffRole?.role === 'admin_official'
      ),
    [isSuperAdmin, currentUser.isAngelAdmin, myStaffRole]
  );
  const isAngelOfficial = useMemo(
    () =>
      Boolean(
        currentUser.isAngelOfficial === true ||
          myStaffRole?.isAngelOfficial === true ||
          myStaffRole?.role === 'official' ||
          myStaffRole?.role === 'admin_official' ||
          myStaffRole?.role === 'official_moderator'
      ),
    [currentUser.isAngelOfficial, myStaffRole]
  );
  const isOfficialModerator = useMemo(
    () =>
      Boolean(
        isSuperAdmin ||
          currentUser.isOfficialModerator === true ||
          myStaffRole?.isOfficialModerator === true ||
          (myStaffRole &&
            (myStaffRole.role === 'moderator' ||
              myStaffRole.role === 'admin_moderator' ||
              myStaffRole.role === 'official_moderator'))
      ),
    [isSuperAdmin, currentUser.isOfficialModerator, myStaffRole]
  );
  const modPowers = useMemo(() => {
    if (isSuperAdmin) return [...DEFAULT_OFFICIAL_POWERS];
    if (Array.isArray(myStaffRole?.modPowers)) {
      return myStaffRole.modPowers;
    }
    if (
      myStaffRole?.isAngelOfficial ||
      myStaffRole?.role === 'official' ||
      myStaffRole?.role === 'admin_official' ||
      myStaffRole?.role === 'official_moderator'
    ) {
      return [...DEFAULT_OFFICIAL_POWERS];
    }
    if (
      currentUser.isOfficialModerator ||
      myStaffRole?.isOfficialModerator ||
      myStaffRole?.role === 'moderator' ||
      myStaffRole?.role === 'admin_moderator'
    ) {
      return [...DEFAULT_MODERATOR_POWERS];
    }
    return [];
  }, [isSuperAdmin, myStaffRole, currentUser.isOfficialModerator]);
  const hasAdminPerm = useCallback(
    (perm: AdminPermissionKey) => hasAdminPermission(isSuperAdmin, adminPermissions, perm),
    [isSuperAdmin, adminPermissions]
  );
  const hasModPower = useCallback(
    (power: ModPowerKey) => hasModPowerPermission(isSuperAdmin, modPowers, power),
    [isSuperAdmin, modPowers]
  );
  const hasAnyModPower = isSuperAdmin || modPowers.length > 0;

  // ==================== FULL IN-APP & OUT-OF-APP NOTIFICATIONS STATE ====================
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [activeBannerNotification, setActiveBannerNotification] = useState<AppNotification | null>(
    null
  );
  const [notifPermission, setNotifPermission] = useState<
    'granted' | 'denied' | 'default' | 'unsupported'
  >('default');
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const notifsInitializedRef = useRef<boolean>(false);
  const bannerTimerRef = useRef<number | null>(null);

  const dismissBannerNotification = useCallback(() => {
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    setActiveBannerNotification(null);
  }, []);

  useEffect(() => {
    void getSystemNotificationPermission().then((p) => setNotifPermission(p));
  }, []);

  const showToast = useCallback((text: string, tone: 'gold' | 'info' | 'error' = 'gold') => {
    const id = `${Date.now()}_${Math.random()}`;
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3200);
  }, []);

  const enableSystemNotifications = useCallback(async (): Promise<boolean> => {
    const perm = await requestSystemNotificationPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      showToast('Device notifications enabled for Angel Live!', 'gold');
      return true;
    }
    if (perm === 'denied') {
      showToast('Notifications blocked in device settings. Enable them to receive alerts.', 'info');
    }
    return false;
  }, [showToast]);

  // Subscribe to real-time personal notifications from Firestore
  useEffect(() => {
    if (!firebaseUser?.uid) {
      setNotifications([]);
      seenNotifIdsRef.current.clear();
      notifsInitializedRef.current = false;
      return;
    }
    const cleanUid = sanitizeId(firebaseUser.uid);
    const notifQ = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', cleanUid),
      limit(60)
    );
    const unsub = onSnapshot(
      notifQ,
      (snap) => {
        const list: AppNotification[] = snap.docs.map((d) => {
          const data = d.data() as AppNotification;
          return { ...data, id: data.id || d.id };
        });
        list.sort((a, b) => {
          const ta =
            a.createdAt && typeof (a.createdAt as { toMillis?: () => number }).toMillis === 'function'
              ? (a.createdAt as { toMillis: () => number }).toMillis()
              : Number(a.id.split('_')[1]) || 0;
          const tb =
            b.createdAt && typeof (b.createdAt as { toMillis?: () => number }).toMillis === 'function'
              ? (b.createdAt as { toMillis: () => number }).toMillis()
              : Number(b.id.split('_')[1]) || 0;
          return tb - ta;
        });

        if (!notifsInitializedRef.current) {
          list.forEach((n) => seenNotifIdsRef.current.add(n.id));
          notifsInitializedRef.current = true;
        } else {
          const brandNew = list.filter((n) => !seenNotifIdsRef.current.has(n.id));
          brandNew.forEach((n) => seenNotifIdsRef.current.add(n.id));
          const latestUnread = brandNew.find((n) => !n.read);
          if (latestUnread) {
            setActiveBannerNotification(latestUnread);
            playNotificationChime();
            if (bannerTimerRef.current !== null) {
              window.clearTimeout(bannerTimerRef.current);
            }
            bannerTimerRef.current = window.setTimeout(() => {
              setActiveBannerNotification((prev) =>
                prev?.id === latestUnread.id ? null : prev
              );
            }, 6000);
            void sendOutOfAppNotification({
              title: latestUnread.title,
              body: latestUnread.body,
              channel: latestUnread.type === 'chat' ? 'chat' : 'default',
              tag: latestUnread.id,
            });
          }
        }
        setNotifications(list);
      },
      () => {
        // Non-blocking fallback if rules are still propagating
      }
    );
    return () => unsub();
  }, [firebaseUser?.uid]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const unreadChatsCount = useMemo(() => {
    if (!currentUser.uid) return 0;
    return dbChats.filter(
      (c) =>
        Boolean(c.lastSenderId) &&
        c.lastSenderId !== currentUser.uid &&
        !(Array.isArray(c.seenBy) && c.seenBy.includes(currentUser.uid))
    ).length;
  }, [dbChats, currentUser.uid]);

  const createAppNotification = useCallback(
    async (params: {
      recipientUid: string;
      type: AppNotificationType;
      title: string;
      body: string;
      targetId?: string;
      targetRoute?: AppNotification['targetRoute'];
    }) => {
      if (!firebaseUser?.uid) return;
      const recipientUid = sanitizeId(params.recipientUid);
      if (!recipientUid || recipientUid === currentUser.uid) return;
      const notifId = sanitizeId(
        `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
      );
      try {
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientUid,
          senderUid: currentUser.uid,
          senderName: clampString(currentUser.displayName || 'Angel Live', 60),
          senderAvatar: toCompactAvatarUrl(currentUser.avatarUrl),
          type: params.type,
          title: clampString(params.title, 100),
          body: clampString(params.body, 220),
          targetId: clampString(params.targetId || '', 128),
          targetRoute: params.targetRoute || 'home',
          read: false,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking notification write
      }
    },
    [firebaseUser?.uid, currentUser.uid, currentUser.displayName, currentUser.avatarUrl]
  );

  const markNotificationRead = useCallback(async (notifId: string) => {
    const cleanId = sanitizeId(notifId);
    if (!cleanId) return;
    setNotifications((prev) =>
      prev.map((n) => (n.id === cleanId ? { ...n, read: true } : n))
    );
    try {
      await updateDoc(doc(db, 'notifications', cleanId), { read: true });
    } catch {
      // ignore
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      const batch = writeBatch(db);
      unread.slice(0, 100).forEach((n) => {
        batch.update(doc(db, 'notifications', n.id), { read: true });
      });
      await batch.commit();
    } catch {
      // ignore
    }
  }, [notifications]);

  const clearAllNotifications = useCallback(async () => {
    if (notifications.length === 0) return;
    const toDelete = [...notifications];
    setNotifications([]);
    try {
      const batch = writeBatch(db);
      toDelete.slice(0, 100).forEach((n) => {
        batch.delete(doc(db, 'notifications', n.id));
      });
      await batch.commit();
      showToast('All notifications cleared', 'info');
    } catch {
      // ignore
    }
  }, [notifications, showToast]);

  // Subscribe to staff_roles/{uid} for delegated Admin & Official Moderator powers
  useEffect(() => {
    if (!firebaseUser?.uid) {
      setMyStaffRole(null);
      return;
    }
    const staffRef = doc(db, 'staff_roles', sanitizeId(firebaseUser.uid));
    const unsub = onSnapshot(
      staffRef,
      (snap) => {
        if (snap.exists()) {
          setMyStaffRole(snap.data() as StaffRoleRecord);
        } else {
          setMyStaffRole(null);
        }
      },
      () => {
        setMyStaffRole(null);
      }
    );
    return () => unsub();
  }, [firebaseUser?.uid]);

  // Ensure Super Admin's own public_profiles document always carries isAngelAdmin: true
  // so other users see the Angel Live Admin tag on profile visit, broadcast entry, and comments.
  useEffect(() => {
    if (!isSuperAdmin || !firebaseUser?.uid) return;
    if (currentUser.uid !== firebaseUser.uid || currentUser.isAngelAdmin === true) return;
    void updateDoc(doc(db, 'public_profiles', sanitizeId(firebaseUser.uid)), {
      isAngelAdmin: true,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }, [isSuperAdmin, firebaseUser?.uid, currentUser.uid, currentUser.isAngelAdmin]);

  // Alert user immediately if an Official Moderator or Admin issues a new warning
  useEffect(() => {
    const warningTs = currentUser.lastWarningAt || '';
    if (!warningTs) return;
    if (!lastSeenWarningAtRef.current) {
      lastSeenWarningAtRef.current = warningTs;
      return;
    }
    if (warningTs !== lastSeenWarningAtRef.current) {
      lastSeenWarningAtRef.current = warningTs;
      showToast(
        `Official Warning: ${currentUser.lastWarningReason || 'Please follow Angel Live community guidelines.'}`,
        'error'
      );
    }
  }, [currentUser.lastWarningAt, currentUser.lastWarningReason, showToast]);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        setProfileLoaded(false);
        setConnectionError(null);
        try {
          await ensureUserDocuments(user);
        } catch {
          // Handled inside ensureUserDocuments
        }
      } else {
        setCurrentUser(EMPTY_PROFILE);
        setPrivateUser(EMPTY_PRIVATE);
        setDbUsers([]);
        setDbAgencies([]);
        setDbRooms([]);
        setDbReels([]);
        setDbMyReels([]);
        setDbChats([]);
        setDbIncomingCp([]);
        setDbOutgoingCp([]);
        setDbGiftEarnings([]);
        setDbWithdrawals([]);
        setMyKycRequest(null);
        setIsDeviceBanned(false);
        setDeviceBanReason('');
        setConnectionError(null);
        setProfileLoaded(false);
      }
    });
    return () => unsub();
  }, []);

  async function ensureUserDocuments(user: User, attempt = 0): Promise<void> {
    const uid = sanitizeId(user.uid);
    const pubRef = doc(db, 'public_profiles', uid);
    const privRef = doc(db, 'users', uid);

    try {
      const [pubSnap, privSnap] = await Promise.all([getDoc(pubRef), getDoc(privRef)]);
      setConnectionError(null);
      const pending = pendingEmailSignupRef.current;
      pendingEmailSignupRef.current = null;

      if (!pubSnap.exists()) {
        const numericCode = String(Math.floor(100000 + Math.random() * 900000));
        const baseName = pending?.displayName || user.displayName || 'Angel User';
        const cleanEmail = toDisplayEmail(user.email);
        const rawUsername = sanitizeUsername(
          pending?.username || cleanEmail.split('@')[0] || baseName
        );
        const fallbackUsername =
          rawUsername.length >= 2 ? rawUsername : `angel_${numericCode.slice(0, 4)}`;
        const isEmailSignup = Boolean(pending);

        const newPub: PublicProfile = {
          uid,
          displayName: clampString(baseName, 60),
          username: clampString(fallbackUsername, 30),
          angelId: `ANGEL-${numericCode}`,
          avatarUrl: clampString(user.photoURL || '', 500),
          bio: '',
          country: '',
          visibility: 'public',
          onboardingCompleted: isEmailSignup,
          termsAccepted: true,
          level: 0,
          xp: 0,
          vipLevel: 0,
          activeFrameId: '',
          activeTagId: '',
          badges: [],
          agencyId: '',
          agencyName: '',
          cpPartnerId: '',
          cpPartnerName: '',
          cpPartnerAvatar: '',
          cpLevel: 0,
          followersCount: 0,
          followingCount: 0,
          charmPoints: 0,
          followingIds: [],
          blockedIds: [],
          accountStatus: 'active',
          statusReason: '',
          suspendedUntil: '',
          walletFrozen: false,
          kycStatus: 'unverified',
          deviceId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(pubRef, newPub);
        setCurrentUser(newPub);
      } else {
        const data = pubSnap.data() as PublicProfile;
        const needsBackfill =
          !data.username ||
          data.onboardingCompleted === undefined ||
          data.termsAccepted === undefined ||
          data.deviceId !== deviceId;
        const rawBackfillUsername = sanitizeUsername(
          data.username || data.displayName || toDisplayEmail(user.email).split('@')[0] || 'angel'
        );
        const normalizedUsername =
          rawBackfillUsername.length >= 2
            ? clampString(rawBackfillUsername, 30)
            : `angel_${uid.slice(0, 4)}`;
        const normalizedProfile: PublicProfile = {
          ...EMPTY_PROFILE,
          ...data,
          username: normalizedUsername,
          onboardingCompleted: data.onboardingCompleted ?? true,
          termsAccepted: data.termsAccepted ?? true,
          deviceId,
        };
        if (needsBackfill) {
          await updateDoc(pubRef, {
            username: normalizedUsername,
            onboardingCompleted: normalizedProfile.onboardingCompleted,
            termsAccepted: normalizedProfile.termsAccepted,
            deviceId,
            updatedAt: serverTimestamp(),
          });
        }
        setCurrentUser(normalizedProfile);
      }

      if (!privSnap.exists()) {
        const newPriv: PrivateUser = {
          uid,
          email: clampString(toDisplayEmail(user.email), 160),
          coins: 0,
          diamonds: 0,
          ownedFrames: [],
          ownedTags: [],
          ownedGifts: [],
          claimedAchievements: [],
          likedReelIds: [],
          savedReelIds: [],
          savedSounds: [],
          walletFrozen: false,
          deviceId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(privRef, newPriv);
        setPrivateUser(newPriv);
      } else {
        const privData = privSnap.data() as PrivateUser;
        const normalizedPriv: PrivateUser = {
          ...EMPTY_PRIVATE,
          ...privData,
          savedSounds: Array.isArray(privData.savedSounds) ? privData.savedSounds : [],
          deviceId,
        };
        if (!Array.isArray(privData.savedSounds) || privData.deviceId !== deviceId) {
          await updateDoc(privRef, {
            savedSounds: normalizedPriv.savedSounds,
            deviceId,
            updatedAt: serverTimestamp(),
          });
        }
        setPrivateUser(normalizedPriv);
      }
      setProfileLoaded(true);
    } catch (error) {
      if (isOfflineError(error)) {
        if (attempt < 2) {
          await reconnectFirestore();
          await new Promise((resolve) => window.setTimeout(resolve, 1200 * (attempt + 1)));
          return ensureUserDocuments(user, attempt + 1);
        }
        setConnectionError(
          'Unable to reach Angel Live servers right now. Check your internet connection and tap Retry.'
        );
        const fallbackName = user.displayName || 'Angel User';
        const cleanFallbackEmail = toDisplayEmail(user.email);
        const fallbackUser = sanitizeUsername(cleanFallbackEmail.split('@')[0] || fallbackName) || 'angel';
        setCurrentUser((prev) =>
          prev.uid === uid
            ? prev
            : {
                ...EMPTY_PROFILE,
                uid,
                displayName: clampString(fallbackName, 60),
                username: clampString(fallbackUser.length >= 2 ? fallbackUser : 'angel_user', 30),
                avatarUrl: clampString(user.photoURL || '', 500),
                onboardingCompleted: true,
                termsAccepted: true,
              }
        );
        setPrivateUser((prev) =>
          prev.uid === uid
            ? prev
            : {
                ...EMPTY_PRIVATE,
                uid,
                email: clampString(cleanFallbackEmail, 160),
              }
        );
        return;
      }
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }

  const retryConnection = async () => {
    setConnectionError(null);
    await reconnectFirestore();
    const user = auth.currentUser;
    if (user) {
      setProfileLoaded(false);
      try {
        await ensureUserDocuments(user);
        void realtimeSocket.ensureConnected();
        showToast('Reconnected to Angel Live', 'gold');
      } catch {
        // Error surfaced via connectionError or ErrorBoundary
      }
    }
  };

  const refreshingAppRef = useRef(false);
  const refreshAppData = useCallback(async () => {
    if (refreshingAppRef.current) return;
    refreshingAppRef.current = true;
    try {
      setConnectionError(null);
      await reconnectFirestore().catch(() => undefined);
      if (auth.currentUser) {
        void realtimeSocket.ensureConnected();
      }
      const uid = auth.currentUser?.uid ? sanitizeId(auth.currentUser.uid) : null;
      if (!uid) {
        showToast('Refreshed', 'gold');
        return;
      }

      const [
        roomsRes,
        reelsRes,
        myReelsRes,
        usersRes,
        agenciesRes,
        chatsRes,
        pubRes,
        privRes,
      ] = await Promise.allSettled([
        getDocs(query(collection(db, 'rooms'), where('status', '==', 'live'), limit(30))),
        getDocs(query(collection(db, 'reels'), where('visibility', '==', 'public'), limit(40))),
        getDocs(query(collection(db, 'reels'), where('authorId', '==', uid), limit(40))),
        getDocs(
          query(collection(db, 'public_profiles'), where('visibility', '==', 'public'), limit(50))
        ),
        getDocs(query(collection(db, 'agencies'), where('visibility', '==', 'public'), limit(30))),
        getDocs(
          query(collection(db, 'chats'), where('participantIds', 'array-contains', uid), limit(40))
        ),
        getDoc(doc(db, 'public_profiles', uid)),
        getDoc(doc(db, 'users', uid)),
      ]);

      if (roomsRes.status === 'fulfilled') {
        setDbRooms(roomsRes.value.docs.map((d) => d.data() as LiveRoom));
      }
      if (reelsRes.status === 'fulfilled') {
        setDbReels(reelsRes.value.docs.map((d) => d.data() as Reel));
      }
      if (myReelsRes.status === 'fulfilled') {
        setDbMyReels(myReelsRes.value.docs.map((d) => d.data() as Reel));
      }
      if (usersRes.status === 'fulfilled') {
        setDbUsers(
          usersRes.value.docs.map((d) => ({ ...EMPTY_PROFILE, ...(d.data() as PublicProfile) }))
        );
      }
      if (agenciesRes.status === 'fulfilled') {
        setDbAgencies(agenciesRes.value.docs.map((d) => d.data() as Agency));
      }
      if (chatsRes.status === 'fulfilled') {
        setDbChats(chatsRes.value.docs.map((d) => d.data() as ChatThread));
      }
      if (pubRes.status === 'fulfilled' && pubRes.value.exists()) {
        const data = pubRes.value.data() as PublicProfile;
        setCurrentUser({
          ...EMPTY_PROFILE,
          ...data,
          username: data.username || sanitizeUsername(data.displayName || 'angel'),
          onboardingCompleted: data.onboardingCompleted ?? true,
          termsAccepted: data.termsAccepted ?? true,
        });
      }
      if (privRes.status === 'fulfilled' && privRes.value.exists()) {
        const data = privRes.value.data() as PrivateUser;
        setPrivateUser({
          ...EMPTY_PRIVATE,
          ...data,
          savedSounds: Array.isArray(data.savedSounds) ? data.savedSounds : [],
        });
      }

      showToast('Refreshed', 'gold');
    } finally {
      refreshingAppRef.current = false;
    }
  }, [showToast]);

  // Keep real-time WebSocket warm globally while signed in (instant Live/Party/1v1/PK updates)
  useEffect(() => {
    if (authReady && firebaseUser && profileLoaded) {
      void realtimeSocket.ensureConnected();
    } else if (authReady && !firebaseUser) {
      realtimeSocket.disconnect();
    }
  }, [authReady, firebaseUser, profileLoaded]);

  useEffect(() => {
    const handleOnline = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      void reconnectFirestore(true).then(() => {
        if (connectionError && auth.currentUser) {
          setConnectionError(null);
          void ensureUserDocuments(auth.currentUser).catch(() => undefined);
        }
      });
    };
    const handleVisibility = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        connectionError &&
        navigator.onLine !== false
      ) {
        handleOnline();
      }
    };
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [connectionError]);

  // Subscribe strictly to real Firestore collections once authenticated
  useEffect(() => {
    const uid = firebaseUser?.uid ? sanitizeId(firebaseUser.uid) : null;
    if (!authReady || !uid || !profileLoaded) return;

    const handleSnapshotError = (err: unknown, op: OperationType, path: string) => {
      if (isOfflineError(err)) {
        setConnectionError(
          'Unable to reach Angel Live servers right now. Check your internet connection and tap Retry.'
        );
        return;
      }
      handleFirestoreError(err, op, path);
    };

    const unsubPub = onSnapshot(
      doc(db, 'public_profiles', uid),
      (snap) => {
        setConnectionError(null);
        if (snap.exists()) {
          const data = snap.data() as PublicProfile;
          setCurrentUser({
            ...EMPTY_PROFILE,
            ...data,
            username: data.username || sanitizeUsername(data.displayName || 'angel'),
            onboardingCompleted: data.onboardingCompleted ?? true,
            termsAccepted: data.termsAccepted ?? true,
          });
        }
      },
      (err) => handleSnapshotError(err, OperationType.GET, `public_profiles/${uid}`)
    );

    const unsubPriv = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PrivateUser;
          setPrivateUser({
            ...EMPTY_PRIVATE,
            ...data,
            savedSounds: Array.isArray(data.savedSounds) ? data.savedSounds : [],
          });
        }
      },
      (err) => handleSnapshotError(err, OperationType.GET, `users/${uid}`)
    );

    const unsubUsers = onSnapshot(
      query(collection(db, 'public_profiles'), where('visibility', '==', 'public'), limit(50)),
      (snap) => {
        setDbUsers(snap.docs.map((d) => ({ ...EMPTY_PROFILE, ...(d.data() as PublicProfile) })));
      },
      (err) => handleSnapshotError(err, OperationType.LIST, 'public_profiles')
    );

    const unsubAgencies = onSnapshot(
      query(collection(db, 'agencies'), where('visibility', '==', 'public'), limit(30)),
      (snap) => {
        setDbAgencies(snap.docs.map((d) => d.data() as Agency));
      },
      (err) => handleSnapshotError(err, OperationType.LIST, 'agencies')
    );

    const unsubRooms = onSnapshot(
      query(collection(db, 'rooms'), where('status', '==', 'live'), limit(30)),
      (snap) => {
        setDbRooms(snap.docs.map((d) => d.data() as LiveRoom));
      },
      (err) => handleSnapshotError(err, OperationType.LIST, 'rooms')
    );

    const unsubReels = onSnapshot(
      query(collection(db, 'reels'), where('visibility', '==', 'public'), limit(40)),
      (snap) => {
        setDbReels(snap.docs.map((d) => d.data() as Reel));
      },
      (err) => handleSnapshotError(err, OperationType.LIST, 'reels')
    );

    const unsubMyReels = onSnapshot(
      query(collection(db, 'reels'), where('authorId', '==', uid), limit(40)),
      (snap) => {
        setDbMyReels(snap.docs.map((d) => d.data() as Reel));
      },
      (err) => handleSnapshotError(err, OperationType.LIST, 'reels')
    );

    const unsubChats = onSnapshot(
      query(collection(db, 'chats'), where('participantIds', 'array-contains', uid), limit(40)),
      (snap) => {
        setDbChats(snap.docs.map((d) => d.data() as ChatThread));
      },
      (err) => handleSnapshotError(err, OperationType.LIST, 'chats')
    );

    const unsubEarnings = onSnapshot(
      query(collection(db, 'gift_earnings'), where('recipientId', '==', uid), limit(50)),
      (snap) => {
        const items = snap.docs.map((d) => d.data() as GiftEarning);
        setDbGiftEarnings(items);

        // Automatically settle unclaimed 60% host diamond earnings into the owner's wallet
        const unclaimed = items.filter((e) => !e.claimed && e.hostShareDiamonds > 0);
        if (unclaimed.length > 0 && !claimingEarningsRef.current) {
          claimingEarningsRef.current = true;
          const totalDiamonds = unclaimed.reduce((sum, e) => sum + e.hostShareDiamonds, 0);
          const batch = writeBatch(db);
          unclaimed.forEach((e) => {
            batch.update(doc(db, 'gift_earnings', e.id), { claimed: true });
          });
          batch.update(doc(db, 'users', uid), {
            diamonds: increment(totalDiamonds),
            updatedAt: serverTimestamp(),
          });
          batch
            .commit()
            .then(() => {
              showToast(
                `+${totalDiamonds.toLocaleString()} Diamonds earned (60% Host Share)`,
                'gold'
              );
            })
            .catch(() => {
              // Retry naturally on next snapshot if offline
            })
            .finally(() => {
              claimingEarningsRef.current = false;
            });
        }
      },
      (err) => handleSnapshotError(err, OperationType.LIST, 'gift_earnings')
    );

    const unsubWithdrawals = onSnapshot(
      query(collection(db, 'users', uid, 'withdrawals'), limit(30)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as WithdrawalRequest);
        list.sort((a, b) => b.id.localeCompare(a.id));
        setDbWithdrawals(list);
      },
      (err) => handleSnapshotError(err, OperationType.LIST, `users/${uid}/withdrawals`)
    );

    const unsubStoreOverrides = onSnapshot(
      query(collection(db, 'admin_store_items'), limit(200)),
      (snap) => {
        setStoreOverrides(snap.docs.map((d) => d.data() as AdminStoreItemOverride));
      },
      () => {
        // Default static catalog remains active
      }
    );

    const unsubDeviceBan = onSnapshot(
      doc(db, 'banned_devices', deviceId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as BannedDevice;
          setIsDeviceBanned(true);
          setDeviceBanReason(data.reason || 'This device has been restricted by Super Admin.');
        } else {
          setIsDeviceBanned(false);
          setDeviceBanReason('');
        }
      },
      () => {
        setIsDeviceBanned(false);
      }
    );

    const unsubMyKyc = onSnapshot(
      query(collection(db, 'kyc_requests'), where('uid', '==', uid), limit(10)),
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as KycRequest);
        docs.sort((a, b) => b.id.localeCompare(a.id));
        setMyKycRequest(docs[0] || null);
      },
      () => {
        // Ignore if none exist
      }
    );

    const unsubIncomingCp = onSnapshot(
      query(collection(db, 'cp_requests'), where('toUid', '==', uid), limit(30)),
      (snap) => {
        setDbIncomingCp(snap.docs.map((d) => d.data() as CpRequest));
      },
      () => {
        // Ignore if none exist
      }
    );

    const unsubOutgoingCp = onSnapshot(
      query(collection(db, 'cp_requests'), where('fromUid', '==', uid), limit(30)),
      (snap) => {
        setDbOutgoingCp(snap.docs.map((d) => d.data() as CpRequest));
      },
      () => {
        // Ignore if none exist
      }
    );

    const unsubCoinSellers = onSnapshot(
      query(collection(db, 'coin_sellers'), where('visibility', '==', 'public'), limit(80)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as CoinSellerAgency);
        list.sort((a, b) => (b.totalDistributed || 0) - (a.totalDistributed || 0));
        setDbCoinSellers(list);
      },
      () => {
        // Ignore if collection is not yet populated
      }
    );

    // Auto-settle unclaimed incoming Coin Seller transfers directly into recipient's private wallet
    const unsubIncomingCoinTx = onSnapshot(
      query(collection(db, 'coin_transactions'), where('recipientUid', '==', uid), limit(50)),
      (snap) => {
        const txs = snap.docs.map((d) => d.data() as CoinSellerTransaction);
        const unclaimed = txs.filter(
          (tx) => tx.type === 'transfer' && !tx.claimed && tx.amount > 0
        );
        if (unclaimed.length > 0 && !claimingCoinTransfersRef.current) {
          claimingCoinTransfersRef.current = true;
          const totalCoins = unclaimed.reduce((sum, tx) => sum + tx.amount, 0);
          const batch = writeBatch(db);
          unclaimed.forEach((tx) => {
            batch.update(doc(db, 'coin_transactions', tx.id), { claimed: true });
          });
          batch.update(doc(db, 'users', uid), {
            coins: increment(totalCoins),
            updatedAt: serverTimestamp(),
          });
          batch
            .commit()
            .then(() => {
              showToast(
                `+${totalCoins.toLocaleString()} Coins received from Verified Coin Seller!`,
                'gold'
              );
            })
            .catch(() => {
              // Retry naturally on next snapshot if offline
            })
            .finally(() => {
              claimingCoinTransfersRef.current = false;
            });
        }
      },
      () => {
        // Ignore if none exist
      }
    );

    return () => {
      unsubPub();
      unsubPriv();
      unsubUsers();
      unsubAgencies();
      unsubRooms();
      unsubReels();
      unsubMyReels();
      unsubChats();
      unsubEarnings();
      unsubWithdrawals();
      unsubStoreOverrides();
      unsubDeviceBan();
      unsubMyKyc();
      unsubIncomingCp();
      unsubOutgoingCp();
      unsubCoinSellers();
      unsubIncomingCoinTx();
    };
  }, [authReady, firebaseUser?.uid, profileLoaded, deviceId]);

  // Always-on public listener for /app_settings/global so Web & Play Store update gates
  // activate immediately upon opening the app (even before sign-in).
  useEffect(() => {
    const unsubGlobalSettings = onSnapshot(
      doc(db, 'app_settings', 'global'),
      (snap) => {
        if (snap.exists()) {
          setAppSettings({
            ...DEFAULT_APP_SETTINGS,
            ...(snap.data() as AppSettings),
          });
        } else {
          setAppSettings(DEFAULT_APP_SETTINGS);
        }
      },
      () => {
        // Keep defaults if offline or not yet initialized
      }
    );
    return () => {
      unsubGlobalSettings();
    };
  }, []);

  // Keep currently signed-in account synced in its Multi-Account slot (up to 5 slots, zero passwords stored)
  useEffect(() => {
    if (!profileLoaded || !firebaseUser?.uid || !currentUser.uid) return;
    if (currentUser.accountStatus === 'deleted') return;
    const updated = upsertSavedAccountSlot({
      slotIndex: activeSlotIndex,
      uid: currentUser.uid,
      email: toDisplayEmail(privateUser.email || firebaseUser.email),
      displayName: currentUser.displayName || firebaseUser.displayName || 'Angel User',
      username: currentUser.username || '',
      angelId: currentUser.angelId || '',
      avatarUrl: toCompactAvatarUrl(currentUser.avatarUrl),
      lastUsedAt: Date.now(),
    });
    setSavedAccounts(updated);
  }, [
    profileLoaded,
    firebaseUser?.uid,
    firebaseUser?.email,
    firebaseUser?.displayName,
    currentUser.uid,
    currentUser.displayName,
    currentUser.username,
    currentUser.angelId,
    currentUser.avatarUrl,
    currentUser.accountStatus,
    privateUser.email,
  ]);

  const storeGifts = useMemo<StoreGiftItem[]>(() => {
    const giftOverrides = new Map(
      storeOverrides.filter((o) => o.itemType === 'gift').map((o) => [o.id, o])
    );
    const merged: StoreGiftItem[] = [];
    STORE_GIFTS.forEach((base) => {
      const ov = giftOverrides.get(base.id);
      if (ov) {
        giftOverrides.delete(base.id);
        if (ov.deleted || !ov.enabled) return;
        merged.push({
          ...base,
          name: ov.name || base.name,
          subtitle: ov.subtitle || base.subtitle,
          price: ov.price,
          charmValue: ov.charmValue,
          category: ov.category || base.category,
          symbol: ov.symbol || base.symbol,
          accentGradient: ov.gradient || base.accentGradient,
          thumbnailUrl: ov.thumbnailUrl || '',
          animationUrl: ov.animationUrl || '',
          animationFormat: ov.animationFormat || 'none',
          animationDurationSec: ov.animationDurationSec ?? 5,
          opacity: ov.opacity ?? 0.88,
          edgeBlurPx: ov.edgeBlurPx ?? 36,
          displayMode: ov.displayMode || 'half_screen',
          layerMode: ov.layerMode || 'above_seats',
          blendMode: ov.blendMode || 'normal',
          partyHeightPercent: ov.partyHeightPercent ?? 60,
          liveHeightPercent: ov.liveHeightPercent ?? 50,
          giftSection: ov.giftSection,
          giftEffectMode: ov.giftEffectMode,
        });
      } else {
        merged.push(base);
      }
    });
    giftOverrides.forEach((ov) => {
      if (ov.deleted || !ov.enabled) return;
      merged.push({
        id: ov.id,
        name: ov.name,
        subtitle: ov.subtitle,
        price: ov.price,
        charmValue: ov.charmValue,
        category: ov.category || 'royal',
        symbol: ov.symbol || 'crown',
        accentGradient: ov.gradient || 'from-[#F5C451] to-[#A855F7]',
        thumbnailUrl: ov.thumbnailUrl || '',
        animationUrl: ov.animationUrl || '',
        animationFormat: ov.animationFormat || 'none',
        animationDurationSec: ov.animationDurationSec ?? 5,
        opacity: ov.opacity ?? 0.88,
        edgeBlurPx: ov.edgeBlurPx ?? 36,
        displayMode: ov.displayMode || 'half_screen',
        layerMode: ov.layerMode || 'above_seats',
        blendMode: ov.blendMode || 'normal',
        partyHeightPercent: ov.partyHeightPercent ?? 60,
        liveHeightPercent: ov.liveHeightPercent ?? 50,
        giftSection: ov.giftSection || 'custom',
        giftEffectMode: ov.giftEffectMode,
      });
    });
    return merged;
  }, [storeOverrides]);

  const migratedLegacyGiftIdsRef = useRef<Set<string>>(new Set());

  // Background-prefetch all cloud gift animations so playback starts in 0ms on EVERY device & account
  useEffect(() => {
    if (!firebaseUser || storeGifts.length === 0) return;
    prefetchGiftMediaUrls(storeGifts.map((g) => g.animationUrl));
  }, [firebaseUser, storeGifts]);

  // Auto-migrate any legacy local-only (idb://) or ephemeral (/api/gifts/media/) gifts to Firestore cloud
  // whenever Super Admin opens the app on the device that originally uploaded them
  useEffect(() => {
    if (!firebaseUser || !isSuperAdmin || storeOverrides.length === 0) return;
    const candidates = storeOverrides.filter(
      (ov) =>
        ov.itemType === 'gift' &&
        !ov.deleted &&
        Boolean(ov.animationUrl) &&
        (ov.animationUrl!.startsWith('idb://') || ov.animationUrl!.startsWith('/api/gifts/media/')) &&
        !migratedLegacyGiftIdsRef.current.has(ov.id)
    );
    if (candidates.length === 0) return;

    let cancelled = false;
    const migrateAll = async () => {
      for (const ov of candidates) {
        if (cancelled) return;
        migratedLegacyGiftIdsRef.current.add(ov.id);
        try {
          const url = ov.animationUrl || '';
          let blob: Blob | null = null;
          if (url.startsWith('idb://')) {
            blob = await readLocalGiftBlob(url);
          } else if (url.startsWith('/api/gifts/media/')) {
            const res = await fetch(resolveServerMediaUrl(url));
            if (res.ok) {
              const fetched = await res.blob();
              if (fetched.size > 0) blob = fetched;
            }
          }
          if (!blob || blob.size === 0 || blob.size > MAX_CLOUD_GIFT_BYTES) continue;
          const format =
            ov.animationFormat && ov.animationFormat !== 'none'
              ? ov.animationFormat
              : detectGiftAnimationFormat(blob.type || url);
          if (format === 'none') continue;
          const uploaded = await uploadGiftMediaToFirestore(blob, format, ov.name || ov.id);
          if (cancelled || !uploaded.uploaded || !uploaded.publicUrl) continue;
          await updateDoc(doc(db, 'admin_store_items', ov.id), {
            animationUrl: uploaded.publicUrl,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal: Super Admin can still re-upload manually in Gift Studio
        }
      }
    };
    void migrateAll();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, isSuperAdmin, storeOverrides]);

  const storeFrames = useMemo<StoreFrameItem[]>(() => {
    const frameOverrides = new Map(
      storeOverrides.filter((o) => o.itemType === 'frame').map((o) => [o.id, o])
    );
    const merged: StoreFrameItem[] = [];
    STORE_FRAMES.forEach((base) => {
      const ov = frameOverrides.get(base.id);
      if (ov) {
        frameOverrides.delete(base.id);
        if (ov.deleted || !ov.enabled) return;
        merged.push({
          ...base,
          name: ov.name || base.name,
          subtitle: ov.subtitle || base.subtitle,
          price: ov.price,
          vipRequired: ov.vipRequired,
          gradient: ov.gradient || base.gradient,
        });
      } else {
        merged.push(base);
      }
    });
    frameOverrides.forEach((ov) => {
      if (ov.deleted || !ov.enabled) return;
      merged.push({
        id: ov.id,
        name: ov.name,
        subtitle: ov.subtitle,
        price: ov.price,
        vipRequired: ov.vipRequired,
        gradient: ov.gradient || 'from-[#F5C451] via-[#C084FC] to-[#F5C451]',
        accentColor: '#F5C451',
        featherColor: '#C084FC',
      });
    });
    return merged;
  }, [storeOverrides]);

  const storeTags = useMemo<StoreTagItem[]>(() => {
    const tagOverrides = new Map(
      storeOverrides.filter((o) => o.itemType === 'tag').map((o) => [o.id, o])
    );
    const merged: StoreTagItem[] = [];
    STORE_TAGS.forEach((base) => {
      const ov = tagOverrides.get(base.id);
      if (ov) {
        tagOverrides.delete(base.id);
        if (ov.deleted || !ov.enabled) return;
        merged.push({
          ...base,
          name: ov.name || base.name,
          subtitle: ov.subtitle || base.subtitle,
          price: ov.price,
          gradient: ov.gradient || base.gradient,
        });
      } else {
        merged.push(base);
      }
    });
    tagOverrides.forEach((ov) => {
      if (ov.deleted || !ov.enabled) return;
      merged.push({
        id: ov.id,
        name: ov.name,
        subtitle: ov.subtitle,
        price: ov.price,
        gradient: ov.gradient || 'from-[#7C3AED] to-[#C084FC]',
        textColor: '#FAF5FF',
      });
    });
    return merged;
  }, [storeOverrides]);

  const privateReels = useMemo(
    () => dbMyReels.filter((r) => r.visibility === 'private'),
    [dbMyReels]
  );

  const allUsers = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    dbUsers.forEach((p) => {
      if (
        !isSuperAdmin &&
        p.uid !== currentUser.uid &&
        (p.accountStatus === 'deactivated' || p.accountStatus === 'deleted')
      ) {
        return;
      }
      map.set(p.uid, p);
    });
    if (currentUser.uid) {
      map.set(currentUser.uid, currentUser);
    }
    return Array.from(map.values());
  }, [dbUsers, currentUser, isSuperAdmin]);

  // One-time Super Admin rollout: grant Blue Tick to existing IDs that have not been explicitly set/revoked yet
  const blueTickSeededRef = useRef(false);
  useEffect(() => {
    if (!isSuperAdmin || !firebaseUser?.uid || dbUsers.length === 0) return;
    if (blueTickSeededRef.current) return;
    const STORAGE_KEY = 'angel_bluetick_existing_rollout_v1';
    try {
      if (localStorage.getItem(STORAGE_KEY) === '1') {
        blueTickSeededRef.current = true;
        return;
      }
    } catch {
      // Ignore storage restrictions
    }
    const candidates = dbUsers.filter(
      (u) => u.blueTick === undefined && u.blueTickRevoked !== true
    );
    blueTickSeededRef.current = true;
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }
    if (candidates.length === 0) return;
    void (async () => {
      try {
        const batch = writeBatch(db);
        candidates.slice(0, 400).forEach((u) => {
          batch.set(
            doc(db, 'public_profiles', u.uid),
            {
              blueTick: true,
              blueTickRevoked: false,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        });
        await batch.commit();
      } catch (err) {
        console.warn('Initial Blue Tick rollout skipped:', err);
      }
    })();
  }, [isSuperAdmin, firebaseUser?.uid, dbUsers]);

  // Automatic retroactive Level/XP/VIP sync from user's complete coin gifting history (Live, Solo, PK, Party & Videos)
  const syncedSpendingLevelUidRef = useRef<string | null>(null);
  useEffect(() => {
    if (!profileLoaded || !firebaseUser?.uid || !currentUser.uid) return;
    const uid = sanitizeId(firebaseUser.uid);
    if (currentUser.uid !== uid) return;
    if (syncedSpendingLevelUidRef.current === uid) return;
    syncedSpendingLevelUidRef.current = uid;

    let cancelled = false;
    void (async () => {
      try {
        let totalHistoryCoins = 0;
        let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
        const pageSize = 500;
        const maxPages = 10;

        for (let page = 0; page < maxPages; page++) {
          if (cancelled) return;
          const q: Query<DocumentData> = lastDoc
            ? query(
                collection(db, 'gift_earnings'),
                where('senderId', '==', uid),
                startAfter(lastDoc),
                limit(pageSize)
              )
            : query(
                collection(db, 'gift_earnings'),
                where('senderId', '==', uid),
                limit(pageSize)
              );
          const snap: QuerySnapshot<DocumentData> = await getDocs(q);
          if (snap.empty) break;
          snap.docs.forEach((d) => {
            const gross = Math.max(0, Math.round(Number(d.data().grossCoins || 0)));
            totalHistoryCoins += gross;
          });
          if (snap.docs.length < pageSize) break;
          lastDoc = snap.docs[snap.docs.length - 1];
        }

        if (cancelled) return;
        const snapshotNow = latestProfileRef.current;
        const currentXp = Math.max(0, Number(snapshotNow.xp || 0));
        const currentLevel = Math.max(0, Number(snapshotNow.level || 0));
        const currentVip = Math.max(0, Number(snapshotNow.vipLevel || 0));
        const currentSvip = Math.max(0, Number(snapshotNow.superVipLevel || 0));

        const targetXp = Math.max(currentXp, totalHistoryCoins);
        const computedLevel = getLevelFromGiftedCoins(targetXp);
        const targetLevel = Math.min(MAX_ANGEL_LEVEL, Math.max(currentLevel, computedLevel));
        const targetVip = Math.max(currentVip, getUnlockedVipFromLevel(targetLevel));
        const targetSvip = Math.max(currentSvip, getUnlockedSuperVipFromLevel(targetLevel));

        if (
          targetXp <= currentXp &&
          targetLevel <= currentLevel &&
          targetVip <= currentVip &&
          targetSvip <= currentSvip
        ) {
          return;
        }

        const pubRef = doc(db, 'public_profiles', uid);
        const synced = await runTransaction(db, async (tx) => {
          const snap = await tx.get(pubRef);
          if (!snap.exists()) return null;
          const serverData = snap.data() as PublicProfile;
          const sXp = Math.max(0, Number(serverData.xp || 0));
          const sLevel = Math.max(0, Number(serverData.level || 0));
          const sVip = Math.max(0, Number(serverData.vipLevel || 0));
          const sSvip = Math.max(0, Number(serverData.superVipLevel || 0));

          const finalXp = Math.max(sXp, totalHistoryCoins);
          const finalLevel = Math.min(
            MAX_ANGEL_LEVEL,
            Math.max(sLevel, getLevelFromGiftedCoins(finalXp))
          );
          const finalVip = Math.max(sVip, getUnlockedVipFromLevel(finalLevel));
          const finalSvip = Math.max(sSvip, getUnlockedSuperVipFromLevel(finalLevel));

          if (
            finalXp <= sXp &&
            finalLevel <= sLevel &&
            finalVip <= sVip &&
            finalSvip <= sSvip
          ) {
            return null;
          }

          tx.update(pubRef, {
            xp: finalXp,
            level: finalLevel,
            vipLevel: finalVip,
            superVipLevel: finalSvip,
            updatedAt: serverTimestamp(),
          });
          return {
            prevLevel: sLevel,
            xp: finalXp,
            level: finalLevel,
            vipLevel: finalVip,
            superVipLevel: finalSvip,
          };
        });

        if (synced && !cancelled) {
          latestProfileRef.current = {
            ...latestProfileRef.current,
            xp: synced.xp,
            level: synced.level,
            vipLevel: synced.vipLevel,
            superVipLevel: synced.superVipLevel,
          };
          setCurrentUser((prev) => ({
            ...prev,
            xp: synced.xp,
            level: synced.level,
            vipLevel: synced.vipLevel,
            superVipLevel: synced.superVipLevel,
          }));
          if (synced.level > synced.prevLevel) {
            const tier = getTierForLevel(synced.level);
            showToast(
              `Level synced to Lv.${synced.level} (${tier.name}) from your coin gifting history!`,
              'gold'
            );
          }
        }
      } catch (err) {
        console.warn('Retroactive gifting level sync skipped:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [profileLoaded, firebaseUser?.uid, currentUser.uid, showToast]);

  const cpRequests = useMemo(() => {
    const map = new Map<string, CpRequest>();
    [...dbIncomingCp, ...dbOutgoingCp].forEach((req) => map.set(req.id, req));
    return Array.from(map.values()).sort((a, b) => b.id.localeCompare(a.id));
  }, [dbIncomingCp, dbOutgoingCp]);

  const incomingCpRequests = useMemo(
    () =>
      cpRequests.filter((r) => r.status === 'pending' && r.toUid === currentUser.uid),
    [cpRequests, currentUser.uid]
  );

  const outgoingCpRequests = useMemo(
    () =>
      cpRequests.filter((r) => r.status === 'pending' && r.fromUid === currentUser.uid),
    [cpRequests, currentUser.uid]
  );

  const loginWithGoogle = async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in with Google', 'gold');
    } catch (error) {
      throw new Error(formatAuthError(error));
    }
  };

  const registerWithEmail = async (params: {
    displayName: string;
    username: string;
    email: string;
    password: string;
  }) => {
    pendingEmailSignupRef.current = {
      displayName: params.displayName,
      username: params.username,
    };
    try {
      await signUpWithEmail({
        email: params.email,
        password: params.password,
        displayName: params.displayName,
      });
      showToast('Welcome to Angel Live! Account created.', 'gold');
    } catch (error) {
      pendingEmailSignupRef.current = null;
      throw new Error(formatAuthError(error));
    }
  };

  const loginWithEmail = async (email: string, password: string) => {
    try {
      await signInWithEmail(email, password);
      showToast('Signed in to Angel Live', 'gold');
    } catch (error) {
      throw new Error(formatAuthError(error));
    }
  };

  const completeGoogleOnboarding = async (params: {
    displayName: string;
    username: string;
    password?: string;
  }) => {
    if (!firebaseUser) return;
    try {
      if (params.password && params.password.length >= 6) {
        try {
          await setOrUpdateAccountPassword(params.password);
        } catch (err) {
          const formatted = formatAuthError(err);
          // Inform user clearly if Email/Password provider isn't enabled yet, but still allow saving name/username
          if ((err as { code?: string })?.code === 'auth/operation-not-allowed') {
            showToast(
              'Profile saved! Enable Email/Password in Firebase Console to activate password login.',
              'info'
            );
          } else {
            throw new Error(formatted);
          }
        }
      }
      if (params.displayName.trim()) {
        await updateProfile(firebaseUser, { displayName: params.displayName.trim() });
      }
      await updateMyProfile({
        displayName: params.displayName.trim(),
        username: sanitizeUsername(params.username),
        onboardingCompleted: true,
        termsAccepted: true,
      });
      showToast('Profile setup complete!', 'gold');
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : formatAuthError(err));
    }
  };

  const updateAccountPassword = async (newPassword: string) => {
    try {
      await setOrUpdateAccountPassword(newPassword);
      showToast('Account password saved successfully', 'gold');
    } catch (error) {
      throw new Error(formatAuthError(error));
    }
  };

  const saveVoiceChangerSettings = async (params: {
    preset: VoiceChangerPresetId;
    pitchOffset: number;
    warmth: number;
  }): Promise<boolean> => {
    if (!firebaseUser) return false;
    if (!currentUser.voiceChangerEnabled && params.preset !== 'off') {
      showToast('Voice Changer access has not been enabled for your ID by Super Admin.', 'error');
      return false;
    }
    const cleanPreset = sanitizeVoicePreset(params.preset);
    const cleanPitch = clampPitchOffset(params.pitchOffset);
    const cleanWarmth = clampWarmth(params.warmth);
    try {
      await updateDoc(doc(db, 'public_profiles', firebaseUser.uid), {
        voiceChangerPreset: cleanPreset,
        voiceChangerPitchOffset: cleanPitch,
        voiceChangerWarmth: cleanWarmth,
        updatedAt: serverTimestamp(),
      });
      setCurrentUser((prev) => ({
        ...prev,
        voiceChangerPreset: cleanPreset,
        voiceChangerPitchOffset: cleanPitch,
        voiceChangerWarmth: cleanWarmth,
      }));
      showToast(
        cleanPreset === 'off'
          ? 'Voice Changer turned off (Original Voice active)'
          : 'Voice Changer saved & ready for Party & Live rooms!',
        'gold'
      );
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to save voice changer settings.',
        'error'
      );
      return false;
    }
  };

  const logout = async () => {
    await signOutUser();
    setSavedAccounts(removeSavedAccountSlot(activeSlotIndex));
    showToast('Logged out successfully', 'info');
  };

  const addAccountSlot = async (params: {
    mode: 'google' | 'email_signin' | 'email_signup';
    email?: string;
    password?: string;
    displayName?: string;
  }) => {
    const currentSlots = loadSavedAccountSlots();
    if (currentSlots.length >= MAX_ACCOUNT_SLOTS) {
      throw new Error(`Maximum ${MAX_ACCOUNT_SLOTS} accounts can be added at once.`);
    }
    const nextSlot = findNextFreeSlotIndex(currentSlots);
    if (nextSlot === null) {
      throw new Error(`All ${MAX_ACCOUNT_SLOTS} account slots are full.`);
    }
    try {
      const user = await signInAccountIntoSlot({
        slotIndex: nextSlot,
        mode: params.mode,
        email: params.email,
        password: params.password,
        displayName: params.displayName,
      });
      // If this user is already saved in another slot, switch straight to that existing slot
      const existingSameUid = currentSlots.find((s) => s.uid === user.uid);
      if (existingSameUid) {
        if (existingSameUid.slotIndex !== nextSlot) {
          await signOutAccountSlot(nextSlot);
        }
        switchToAccountSlot(existingSameUid.slotIndex);
        return;
      }
      const nextList = upsertSavedAccountSlot({
        slotIndex: nextSlot,
        uid: sanitizeId(user.uid),
        email: toDisplayEmail(user.email || params.email),
        displayName: user.displayName || params.displayName || 'Angel User',
        username: '',
        angelId: '',
        avatarUrl: toCompactAvatarUrl(user.photoURL || ''),
        lastUsedAt: Date.now(),
      });
      setSavedAccounts(nextList);
      switchToAccountSlot(nextSlot);
    } catch (error) {
      throw new Error(formatAuthError(error));
    }
  };

  const switchAccountSlot = (slotIndex: number) => {
    if (slotIndex === activeSlotIndex) return;
    switchToAccountSlot(slotIndex);
  };

  const removeAccountSlot = async (slotIndex: number) => {
    if (slotIndex === activeSlotIndex) {
      await logout();
      return;
    }
    try {
      await signOutAccountSlot(slotIndex);
    } catch {
      // Ignore if slot already signed out
    }
    setSavedAccounts(removeSavedAccountSlot(slotIndex));
    showToast('Account removed from quick switcher', 'info');
  };

  const requestAccountDeletion = async (): Promise<boolean> => {
    if (!firebaseUser) return false;
    const uid = sanitizeId(firebaseUser.uid);
    const nowIso = new Date().toISOString();
    const scheduledIso = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'public_profiles', uid), {
        accountStatus: 'deactivated',
        deletionScheduledFor: scheduledIso,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', uid), {
        deletionStatus: 'pending_deletion',
        deletionRequestedAt: nowIso,
        deletionScheduledFor: scheduledIso,
        recoveryCodeHash: '',
        recoveryCodeExpiresAt: '',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      showToast(
        'Account deactivated. You have 15 days to recover it via email verification code.',
        'info'
      );
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      return false;
    }
  };

  const sendAccountRecoveryCode = async (): Promise<{
    deliveryMode: 'email' | 'preview';
    email: string;
    previewCode?: string;
  }> => {
    if (!firebaseUser) {
      throw new Error('Please sign in first to send a recovery verification code.');
    }
    const idToken = await firebaseUser.getIdToken();
    const resp = await fetch(apiUrl('/api/account/send-recovery-code'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
    });
    const data = (await resp.json()) as {
      sent?: boolean;
      error?: string;
      deliveryMode?: 'email' | 'preview';
      email?: string;
      codeHash?: string;
      expiresAt?: string;
      previewCode?: string;
    };
    if (!resp.ok || !data.sent || !data.codeHash || !data.expiresAt) {
      throw new Error(data.error || 'Could not generate recovery verification code.');
    }
    await updatePrivateData({
      recoveryCodeHash: clampString(data.codeHash, 128),
      recoveryCodeExpiresAt: clampString(data.expiresAt, 40),
    });
    return {
      deliveryMode: data.deliveryMode || 'preview',
      email: toDisplayEmail(data.email || privateUser.email || firebaseUser.email),
      previewCode: data.previewCode,
    };
  };

  const verifyAndRecoverAccount = async (code: string): Promise<boolean> => {
    if (!firebaseUser) return false;
    const cleanCode = code.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      throw new Error('Please enter the 6-digit verification code.');
    }
    const scheduledMs = privateUser.deletionScheduledFor
      ? Date.parse(privateUser.deletionScheduledFor)
      : 0;
    if (scheduledMs > 0 && Date.now() >= scheduledMs) {
      throw new Error('The 15-day recovery period has expired. This account can no longer be recovered.');
    }
    const expiresMs = privateUser.recoveryCodeExpiresAt
      ? Date.parse(privateUser.recoveryCodeExpiresAt)
      : 0;
    if (!privateUser.recoveryCodeHash || !expiresMs || Date.now() > expiresMs) {
      throw new Error('Verification code expired. Please request a new code.');
    }
    const enteredHash = await hashRecoveryCode(cleanCode);
    if (enteredHash !== privateUser.recoveryCodeHash) {
      throw new Error('Invalid verification code. Please check the 6-digit code and try again.');
    }
    const uid = sanitizeId(firebaseUser.uid);
    const batch = writeBatch(db);
    batch.update(doc(db, 'public_profiles', uid), {
      accountStatus: 'active',
      deletionScheduledFor: '',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', uid), {
      deletionStatus: 'none',
      deletionRequestedAt: '',
      deletionScheduledFor: '',
      recoveryCodeHash: '',
      recoveryCodeExpiresAt: '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    showToast('Account recovered successfully! Welcome back to Angel Live.', 'gold');
    return true;
  };

  const finalizeExpiredDeletion = async () => {
    if (!firebaseUser) return;
    const uid = sanitizeId(firebaseUser.uid);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'public_profiles', uid), {
        accountStatus: 'deleted',
        bio: '',
        avatarUrl: '',
        coverPhotoUrl: '',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', uid), {
        deletionStatus: 'permanently_deleted',
        recoveryCodeHash: '',
        recoveryCodeExpiresAt: '',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch {
      // Ignore if already finalized
    }
    setSavedAccounts(removeSavedAccountSlot(activeSlotIndex));
    try {
      await deleteCurrentFirebaseUser();
    } catch {
      await signOutUser();
    }
    showToast('15-day grace period ended. Account has been permanently deleted.', 'info');
  };

  const updateMyProfile = async (patch: Partial<PublicProfile>) => {
    if (!firebaseUser) return;
    const sanitized: Record<string, unknown> = {};
    if (patch.displayName !== undefined) sanitized.displayName = clampString(patch.displayName, 60) || 'Angel User';
    if (patch.username !== undefined) {
      const clean = sanitizeUsername(patch.username);
      if (clean.length >= 2) sanitized.username = clean;
    }
    if (patch.bio !== undefined) sanitized.bio = clampString(patch.bio, 240);
    if (patch.age !== undefined) {
      const parsedAge = Number.isFinite(patch.age) ? Math.floor(patch.age) : 0;
      sanitized.age = Math.max(0, Math.min(120, parsedAge));
    }
    if (patch.country !== undefined) sanitized.country = clampString(patch.country, 48);
    if (patch.avatarUrl !== undefined) {
      sanitized.avatarUrl = clampString(patch.avatarUrl, 32000);
    }
    if (patch.coverPhotoUrl !== undefined) {
      sanitized.coverPhotoUrl = clampString(patch.coverPhotoUrl, 60000);
    }
    if (patch.onboardingCompleted !== undefined) sanitized.onboardingCompleted = Boolean(patch.onboardingCompleted);
    if (patch.termsAccepted !== undefined) sanitized.termsAccepted = Boolean(patch.termsAccepted);
    if (patch.activeFrameId !== undefined) sanitized.activeFrameId = clampString(patch.activeFrameId, 64);
    if (patch.activeTagId !== undefined) sanitized.activeTagId = clampString(patch.activeTagId, 64);
    if (patch.badges !== undefined) sanitized.badges = clampArray(patch.badges, 10);
    if (patch.agencyId !== undefined) sanitized.agencyId = clampString(patch.agencyId, 128);
    if (patch.agencyName !== undefined) sanitized.agencyName = clampString(patch.agencyName, 80);
    if (patch.cpPartnerId !== undefined) sanitized.cpPartnerId = clampString(patch.cpPartnerId, 128);
    if (patch.cpPartnerName !== undefined) sanitized.cpPartnerName = clampString(patch.cpPartnerName, 60);
    if (patch.cpPartnerAvatar !== undefined) {
      sanitized.cpPartnerAvatar = toCompactAvatarUrl(patch.cpPartnerAvatar);
    }
    if (patch.cpLevel !== undefined) sanitized.cpLevel = Math.max(0, Math.min(99, patch.cpLevel));
    if (patch.level !== undefined) sanitized.level = Math.max(0, Math.min(MAX_ANGEL_LEVEL, patch.level));
    if (patch.xp !== undefined) sanitized.xp = Math.max(0, patch.xp);
    if (patch.vipLevel !== undefined) sanitized.vipLevel = Math.max(0, Math.min(MAX_VIP_LEVEL, patch.vipLevel));
    if (patch.superVipLevel !== undefined) {
      sanitized.superVipLevel = Math.max(0, Math.min(MAX_SUPER_VIP_LEVEL, patch.superVipLevel));
    }
    if (patch.charmPoints !== undefined) sanitized.charmPoints = Math.max(0, patch.charmPoints);
    if (patch.followingIds !== undefined) {
      sanitized.followingIds = clampArray(patch.followingIds, 100);
      sanitized.followingCount = (sanitized.followingIds as string[]).length;
    }
    if (patch.blockedIds !== undefined) {
      sanitized.blockedIds = clampArray(patch.blockedIds, 100);
    }

    if (Object.keys(sanitized).length === 0) return;

    if (typeof sanitized.displayName === 'string' && sanitized.displayName !== firebaseUser.displayName) {
      try {
        await updateProfile(firebaseUser, { displayName: sanitized.displayName });
      } catch {
        // Non-blocking Auth displayName sync
      }
    }

    const prevSnapshot = latestProfileRef.current;
    latestProfileRef.current = { ...prevSnapshot, ...sanitized } as PublicProfile;
    setCurrentUser((prev) => ({ ...prev, ...sanitized } as PublicProfile));

    const uid = sanitizeId(firebaseUser.uid);
    try {
      await updateDoc(doc(db, 'public_profiles', uid), {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      latestProfileRef.current = prevSnapshot;
      setCurrentUser(prevSnapshot);
      console.error('Failed to update public_profiles:', error);
      const rawMsg = error instanceof Error ? error.message : 'Could not save profile changes.';
      if (/permission|insufficient/i.test(rawMsg)) {
        throw new Error('Could not save profile changes right now. Please sign out and back in or try again.');
      }
      throw new Error(rawMsg);
    }
  };

  const updatePrivateData = async (patch: Partial<PrivateUser>) => {
    if (!firebaseUser) return;
    setPrivateUser((prev) => ({ ...prev, ...patch }));
    const uid = sanitizeId(firebaseUser.uid);
    try {
      await updateDoc(doc(db, 'users', uid), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const updatePrivateContact = async (patch: { phoneNumber?: string }) => {
    if (!firebaseUser) return;
    const sanitized: Partial<PrivateUser> = {};
    if (patch.phoneNumber !== undefined) {
      sanitized.phoneNumber = clampString(patch.phoneNumber.replace(/[^0-9+\-\s()]/g, ''), 24);
    }
    await updatePrivateData(sanitized);
  };

  const getFollowStatus = (targetUid: string): 'none' | 'following' | 'friends' => {
    if (!targetUid || targetUid === currentUser.uid) return 'none';
    const iFollowThem = currentUser.followingIds.includes(targetUid);
    if (!iFollowThem) return 'none';
    const targetUser = allUsers.find((u) => u.uid === targetUid);
    const theyFollowMe = Boolean(targetUser?.followingIds?.includes(currentUser.uid));
    return theyFollowMe ? 'friends' : 'following';
  };

  const toggleFollow = async (targetUid: string) => {
    if (targetUid === currentUser.uid) return;
    const isFollowing = currentUser.followingIds.includes(targetUid);
    const nextIds = isFollowing
      ? currentUser.followingIds.filter((id) => id !== targetUid)
      : clampArray([...currentUser.followingIds, targetUid], 100);
    await updateMyProfile({ followingIds: nextIds });
    if (isFollowing) {
      showToast('Unfollowed user', 'info');
    } else {
      const targetUser = allUsers.find((u) => u.uid === targetUid);
      const isMutual = Boolean(targetUser?.followingIds?.includes(currentUser.uid));
      showToast(isMutual ? 'You are now Friends!' : 'Following user', isMutual ? 'gold' : 'info');
      void createAppNotification({
        recipientUid: targetUid,
        type: 'follow',
        title: isMutual ? 'New Friend Connection' : 'New Follower',
        body: isMutual
          ? `${currentUser.displayName} followed you back — you are now Friends!`
          : `${currentUser.displayName} started following you on Angel Live.`,
        targetId: currentUser.uid,
        targetRoute: 'profile',
      });
    }
  };

  const toggleBlock = async (targetUid: string) => {
    if (targetUid === currentUser.uid) return;
    const isBlocked = currentUser.blockedIds.includes(targetUid);
    if (!isBlocked) {
      const targetUser = allUsers.find((u) => u.uid === targetUid);
      if (isProtectedStaffProfile(targetUser)) {
        showToast('Angel Live Admins, Officials, and Moderators cannot be blocked.', 'error');
        return;
      }
    }
    const nextBlocked = isBlocked
      ? currentUser.blockedIds.filter((id) => id !== targetUid)
      : clampArray([...currentUser.blockedIds, targetUid], 100);
    await updateMyProfile({ blockedIds: nextBlocked });
    showToast(isBlocked ? 'User unblocked' : 'User blocked', 'info');
  };

  const isMyWalletFrozen = Boolean(currentUser.walletFrozen || privateUser.walletFrozen);

  const purchaseFrame = async (frameId: string, price: number): Promise<boolean> => {
    if (privateUser.ownedFrames.includes(frameId)) {
      await updateMyProfile({ activeFrameId: frameId });
      showToast('VIP Frame equipped on your Profile', 'gold');
      return true;
    }
    if (isMyWalletFrozen && !isSuperAdmin) {
      showToast('Your wallet is currently frozen by Administration.', 'error');
      return false;
    }
    if (privateUser.coins < price) {
      showToast('Insufficient Gold Coins in your Wallet (0 balance)', 'error');
      return false;
    }
    const ownedFrames = clampArray([...privateUser.ownedFrames, frameId], 50);
    await updatePrivateData({ coins: privateUser.coins - price, ownedFrames });
    await updateMyProfile({ activeFrameId: frameId });
    showToast('VIP Frame unlocked and equipped', 'gold');
    return true;
  };

  const equipVipOrSvipFrame = async (frameId: string): Promise<void> => {
    if (!frameId) {
      await updateMyProfile({ activeFrameId: '' });
      showToast('Avatar frame removed', 'info');
      return;
    }
    const effVip = getEffectiveVipLevel(currentUser);
    const effSvip = getEffectiveSuperVipLevel(currentUser);
    if (!isVipOrSvipFrameUnlocked(frameId, effVip, effSvip)) {
      showToast('Reach the required level to unlock this VIP frame', 'error');
      return;
    }
    await updateMyProfile({ activeFrameId: frameId });
    showToast('Royal VIP Frame equipped on your DP!', 'gold');
  };

  const purchaseTag = async (tagId: string, price: number): Promise<boolean> => {
    if (privateUser.ownedTags.includes(tagId)) {
      await updateMyProfile({ activeTagId: tagId });
      showToast('Tag equipped on your Profile', 'gold');
      return true;
    }
    if (isMyWalletFrozen && !isSuperAdmin) {
      showToast('Your wallet is currently frozen by Administration.', 'error');
      return false;
    }
    if (privateUser.coins < price) {
      showToast('Insufficient Gold Coins in your Wallet', 'error');
      return false;
    }
    const ownedTags = clampArray([...privateUser.ownedTags, tagId], 50);
    await updatePrivateData({ coins: privateUser.coins - price, ownedTags });
    await updateMyProfile({ activeTagId: tagId });
    showToast('VIP Tag unlocked and equipped', 'gold');
    return true;
  };

  const purchaseGift = async (giftId: string, price: number): Promise<boolean> => {
    if (isMyWalletFrozen && !isSuperAdmin) {
      showToast('Your wallet is currently frozen by Administration.', 'error');
      return false;
    }
    if (privateUser.coins < price) {
      showToast('Insufficient Gold Coins in your Wallet', 'error');
      return false;
    }
    const ownedGifts = privateUser.ownedGifts.includes(giftId)
      ? privateUser.ownedGifts
      : clampArray([...privateUser.ownedGifts, giftId], 50);
    await updatePrivateData({
      coins: privateUser.coins - price,
      ownedGifts,
    });
    showToast('Custom Gift added to your Stage Bag', 'gold');
    return true;
  };

  const claimAchievement = async (achId: string, rewardCoins: number, badgeLabel: string) => {
    if (privateUser.claimedAchievements.includes(achId)) return;
    const claimedAchievements = clampArray([...privateUser.claimedAchievements, achId], 50);
    const nextBadges = currentUser.badges.includes(badgeLabel)
      ? currentUser.badges
      : clampArray([...currentUser.badges, badgeLabel], 10);
    await updatePrivateData({
      coins: privateUser.coins + rewardCoins,
      claimedAchievements,
    });
    await updateMyProfile({
      badges: nextBadges,
    });
    showToast(`Achievement badge "${badgeLabel}" unlocked`, 'gold');
  };

  const joinAgency = async (agency: Agency) => {
    await updateMyProfile({ agencyId: agency.id, agencyName: agency.name });
    showToast(`Joined ${agency.name}`, 'gold');
  };

  const createAgency = async (name: string, tagline: string) => {
    if (!firebaseUser) return;
    const cleanName = clampString(name, 80);
    const cleanTagline = clampString(tagline, 160);
    if (cleanName.length < 2) return;
    const id = sanitizeId(`agency_${Date.now()}`);
    const newAgency: Agency = {
      id,
      name: cleanName,
      tagline: cleanTagline || 'Official Angel Live talent house.',
      ownerId: currentUser.uid,
      ownerName: currentUser.displayName,
      bannerUrl: ASSETS.agencyBanner,
      visibility: 'public',
      membersCount: 1,
      monthlyCharm: 0,
      status: 'active',
      statusReason: '',
      whatsappNumber: '',
    };

    try {
      await setDoc(doc(db, 'agencies', id), {
        ...newAgency,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `agencies/${id}`);
    }
    await updateMyProfile({ agencyId: id, agencyName: cleanName });
    showToast(`Agency "${cleanName}" created`, 'gold');
  };

  const buyCoinPackage = async (
    _coins: number,
    _pricePkr: number,
    _paymentMethod: WithdrawalMethod
  ): Promise<boolean> => {
    showToast(
      'In-App Coin Purchase is Coming Soon! Coins are credited directly by Admin.',
      'info'
    );
    return false;
  };

  const exchangeDiamondsToCoins = async (diamondsAmount: number): Promise<boolean> => {
    if (!firebaseUser) return false;
    if (isMyWalletFrozen && !isSuperAdmin) {
      showToast('Your wallet is currently frozen by Administration.', 'error');
      return false;
    }
    const amount = Math.floor(diamondsAmount);
    if (amount <= 0) {
      showToast('Enter a valid diamond amount to exchange', 'error');
      return false;
    }
    if (amount > privateUser.diamonds) {
      showToast('Insufficient Diamonds in your Earning Wallet', 'error');
      return false;
    }
    await updatePrivateData({
      diamonds: privateUser.diamonds - amount,
      coins: Math.min(10000000000, privateUser.coins + amount),
    });
    showToast(
      `Exchanged ${amount.toLocaleString()} Diamonds → ${amount.toLocaleString()} Coins (1:1)`,
      'gold'
    );
    return true;
  };

  const requestDiamondWithdrawal = async (params: {
    method: WithdrawalMethod;
    diamonds: number;
    accountTitle: string;
    accountNumber: string;
    bankName?: string;
  }): Promise<boolean> => {
    if (!firebaseUser) return false;
    if (isMyWalletFrozen && !isSuperAdmin) {
      showToast('Your wallet is currently frozen by Administration.', 'error');
      return false;
    }
    if (
      appSettings.requireKycForWithdrawal &&
      currentUser.kycStatus !== 'verified' &&
      !isSuperAdmin
    ) {
      showToast('KYC identity verification is required before withdrawing cash.', 'error');
      return false;
    }
    const minDiamonds = Math.max(100, appSettings.minWithdrawalDiamonds || MIN_WITHDRAWAL_DIAMONDS);
    const pkrPerCoin =
      appSettings.coinPricePkrPer100k > 0
        ? appSettings.coinPricePkrPer100k / 100000
        : COIN_PRICE_PKR_PER_COIN;

    const diamonds = Math.floor(params.diamonds);
    if (diamonds < minDiamonds) {
      showToast(
        `Minimum withdrawal is ${minDiamonds.toLocaleString()} Diamonds (PKR ${Math.round(
          minDiamonds * pkrPerCoin
        ).toLocaleString()})`,
        'error'
      );
      return false;
    }
    if (diamonds > privateUser.diamonds) {
      showToast('Insufficient Diamonds in your Earning Wallet', 'error');
      return false;
    }
    const cleanTitle = clampString(params.accountTitle, 80);
    const cleanNumber = clampString(params.accountNumber, 40);
    const cleanBank = clampString(params.bankName || '', 80);
    if (cleanTitle.length < 2 || cleanNumber.length < 6) {
      showToast('Please enter valid account title and account number', 'error');
      return false;
    }

    const amountPkr = Math.max(5, Math.round(diamonds * pkrPerCoin));
    const withdrawalId = sanitizeId(`wd_${Date.now()}`);
    const uid = sanitizeId(firebaseUser.uid);

    const payload = {
      id: withdrawalId,
      uid,
      displayName: clampString(currentUser.displayName || 'Angel User', 60),
      angelId: clampString(currentUser.angelId || '', 24),
      method: params.method,
      diamonds,
      amountPkr,
      accountTitle: cleanTitle,
      accountNumber: cleanNumber,
      bankName: params.method === 'bank' ? cleanBank || 'Bank Account' : '',
      status: 'pending' as const,
      adminNote: '',
      createdAt: serverTimestamp(),
    };

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid), {
        diamonds: privateUser.diamonds - diamonds,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', uid, 'withdrawals', withdrawalId), payload);
      batch.set(doc(db, 'withdrawal_requests', withdrawalId), payload);
      await batch.commit();
      showToast(
        `Withdrawal request submitted: PKR ${amountPkr.toLocaleString()} (${diamonds.toLocaleString()} Diamonds)`,
        'gold'
      );
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/withdrawals/${withdrawalId}`);
      return false;
    }
  };

  const submitKycRequest = async (params: {
    fullName: string;
    documentType: KycDocumentType;
    documentNumber: string;
    country: string;
    idDocNote: string;
  }): Promise<boolean> => {
    if (!firebaseUser) return false;
    const cleanFullName = clampString(params.fullName, 80);
    const cleanDocNumber = clampString(params.documentNumber, 40);
    const cleanCountry = clampString(params.country, 48);
    const cleanNote = clampString(params.idDocNote, 300);
    if (cleanFullName.length < 2 || cleanDocNumber.length < 4 || cleanCountry.length < 2) {
      showToast('Please fill in your full name, ID document number, and country.', 'error');
      return false;
    }
    const uid = sanitizeId(firebaseUser.uid);
    const kycId = sanitizeId(`kyc_${Date.now()}`);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'kyc_requests', kycId), {
        id: kycId,
        uid,
        displayName: clampString(currentUser.displayName || 'Angel User', 60),
        angelId: clampString(currentUser.angelId || '', 24),
        email: clampString(toDisplayEmail(privateUser.email || firebaseUser.email), 160),
        fullName: cleanFullName,
        documentType: params.documentType,
        documentNumber: cleanDocNumber,
        country: cleanCountry,
        idDocNote: cleanNote,
        status: 'pending',
        rejectionReason: '',
        reviewedBy: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'public_profiles', uid), {
        kycStatus: 'pending',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      showToast('KYC verification submitted! Super Admin will review it shortly.', 'gold');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `kyc_requests/${kycId}`);
      return false;
    }
  };

  const logAdminAction = async (action: string, targetId: string, details: string) => {
    if ((!hasAdminAccess && !hasAnyModPower) || !firebaseUser?.email) return;
    const logId = sanitizeId(`log_${Date.now()}_${Math.floor(Math.random() * 999)}`);
    try {
      await setDoc(doc(db, 'admin_audit_logs', logId), {
        id: logId,
        adminEmail: clampString(firebaseUser.email, 160),
        action: clampString(action, 80),
        targetId: clampString(targetId, 128),
        details: clampString(details, 300),
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking audit write
    }
  };

  const moderatorIssueWarning = async (
    targetUid: string,
    reason: string,
    roomId?: string
  ): Promise<boolean> => {
    if (!hasModPower('mod.warn_user') && !hasAdminPerm('users.ban')) {
      showToast('You do not have permission to issue official warnings.', 'error');
      return false;
    }
    const cleanUid = sanitizeId(targetUid);
    if (!cleanUid || cleanUid === currentUser.uid) {
      showToast('Cannot warn your own account.', 'error');
      return false;
    }
    const target = allUsers.find((u) => u.uid === cleanUid);
    if (isProtectedStaffProfile(target) && !isSuperAdmin) {
      showToast('Angel Live Admins, Officials, and Moderators are protected.', 'error');
      return false;
    }
    const cleanReason =
      clampString(reason, 220) || 'Violating Angel Live community guidelines.';
    const nowIso = new Date().toISOString();
    try {
      const nextCount = Math.min(999, Math.max(0, Number(target?.warningsCount || 0)) + 1);
      await updateDoc(doc(db, 'public_profiles', cleanUid), {
        warningsCount: nextCount,
        lastWarningReason: cleanReason,
        lastWarningAt: nowIso,
        updatedAt: serverTimestamp(),
      });
      if (roomId) {
        const cleanRoomId = sanitizeId(roomId);
        const msgId = sanitizeId(`modwarn_${Date.now()}_${Math.floor(Math.random() * 999)}`);
        await setDoc(doc(db, 'rooms', cleanRoomId, 'messages', msgId), {
          id: msgId,
          roomId: cleanRoomId,
          senderId: currentUser.uid,
          senderName: clampString(currentUser.displayName || 'Angel Live Staff', 60),
          senderVip: 0,
          senderIsModerator: Boolean(isOfficialModerator),
          senderIsOfficial: Boolean(isAngelOfficial),
          senderIsAdmin: Boolean(isAngelAdmin),
          text: clampString(
            `[OFFICIAL WARNING] @${target?.displayName || 'User'}: ${cleanReason}`,
            240
          ),
          giftId: '',
          giftName: '',
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
      void createAppNotification({
        recipientUid: cleanUid,
        type: 'warning',
        title: `Official Warning (#${nextCount})`,
        body: cleanReason,
        targetId: roomId || '',
        targetRoute: 'profile',
      });
      await logAdminAction(
        'mod_warning',
        cleanUid,
        `Warning #${nextCount} to ${target?.displayName || cleanUid}: ${cleanReason}`
      );
      showToast(`Official warning sent to ${target?.displayName || 'user'}.`, 'gold');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `public_profiles/${cleanUid}`);
      return false;
    }
  };

  const moderatorLiveBan24h = async (
    targetUid: string,
    reason: string,
    activeRoomId?: string,
    durationHours = 24
  ): Promise<boolean> => {
    if (!hasModPower('mod.live_ban') && !hasAdminPerm('users.ban')) {
      showToast('You do not have permission to issue Live Bans.', 'error');
      return false;
    }
    const cleanUid = sanitizeId(targetUid);
    if (!cleanUid || cleanUid === currentUser.uid) {
      showToast('Cannot live-ban your own account.', 'error');
      return false;
    }
    const target = allUsers.find((u) => u.uid === cleanUid);
    if (isProtectedStaffProfile(target) && !isSuperAdmin) {
      showToast('Angel Live Admins, Officials, and Moderators are protected.', 'error');
      return false;
    }
    const hours = Math.max(1, Math.min(24 * 30, Math.floor(Number(durationHours) || 24)));
    const cleanReason =
      clampString(reason, 220) || `${hours}-hour Live/Party streaming ban issued by Angel Live Staff.`;
    const banUntilIso = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
    try {
      await updateDoc(doc(db, 'public_profiles', cleanUid), {
        liveBanUntil: banUntilIso,
        liveBanReason: cleanReason,
        updatedAt: serverTimestamp(),
      });
      const targetRooms = dbRooms.filter(
        (r) =>
          r.status === 'live' &&
          (r.hostId === cleanUid || (activeRoomId && r.id === activeRoomId && r.hostId === cleanUid))
      );
      for (const r of targetRooms) {
        realtimeSocket.sendPartyForceClose(r.id);
        await updateDoc(doc(db, 'rooms', sanitizeId(r.id)), {
          status: 'ended',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      void createAppNotification({
        recipientUid: cleanUid,
        type: 'warning',
        title: `${hours}h Live / Party Ban`,
        body: cleanReason,
        targetRoute: 'profile',
      });
      await logAdminAction(
        'mod_live_ban',
        cleanUid,
        `${hours}h Live Ban on ${target?.displayName || cleanUid}: ${cleanReason}`
      );
      showToast(
        `${target?.displayName || 'User'} banned from Live & Party for ${hours} hours.`,
        'gold'
      );
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `public_profiles/${cleanUid}`);
      return false;
    }
  };

  const moderatorSuspendUser = async (
    targetUid: string,
    reason: string,
    durationHours = 72
  ): Promise<boolean> => {
    if (!hasModPower('mod.suspend_user') && !hasAdminPerm('users.ban')) {
      showToast('You do not have permission to suspend accounts.', 'error');
      return false;
    }
    const cleanUid = sanitizeId(targetUid);
    if (!cleanUid || cleanUid === currentUser.uid) {
      showToast('Cannot suspend your own account.', 'error');
      return false;
    }
    const target = allUsers.find((u) => u.uid === cleanUid);
    if (isProtectedStaffProfile(target) && !isSuperAdmin) {
      showToast('Angel Live Admins, Officials, and Moderators are protected.', 'error');
      return false;
    }
    const cleanReason =
      clampString(reason, 220) || 'Account suspended by Angel Live Staff for policy violation.';
    const hours = Math.max(1, Math.min(24 * 365, Math.floor(durationHours || 72)));
    const untilIso = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
    try {
      await updateDoc(doc(db, 'public_profiles', cleanUid), {
        accountStatus: 'suspended',
        statusReason: cleanReason,
        suspendedUntil: untilIso.slice(0, 16).replace('T', ' ') + ' UTC',
        updatedAt: serverTimestamp(),
      });
      const hostedRooms = dbRooms.filter((r) => r.status === 'live' && r.hostId === cleanUid);
      for (const r of hostedRooms) {
        realtimeSocket.sendPartyForceClose(r.id);
        await updateDoc(doc(db, 'rooms', sanitizeId(r.id)), {
          status: 'ended',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      void createAppNotification({
        recipientUid: cleanUid,
        type: 'warning',
        title: `Account Suspended (${hours}h)`,
        body: cleanReason,
        targetRoute: 'profile',
      });
      await logAdminAction(
        'mod_suspend_user',
        cleanUid,
        `Suspended ${target?.displayName || cleanUid} for ${hours}h: ${cleanReason}`
      );
      showToast(`${target?.displayName || 'User'} suspended for ${hours} hours.`, 'gold');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `public_profiles/${cleanUid}`);
      return false;
    }
  };

  const moderatorBlockAccount = async (targetUid: string, reason: string): Promise<boolean> => {
    if (!hasModPower('mod.block_user') && !hasAdminPerm('users.ban')) {
      showToast('You do not have permission to permanently block accounts.', 'error');
      return false;
    }
    const cleanUid = sanitizeId(targetUid);
    if (!cleanUid || cleanUid === currentUser.uid) {
      showToast('Cannot permanently ban your own account.', 'error');
      return false;
    }
    const target = allUsers.find((u) => u.uid === cleanUid);
    if (isProtectedStaffProfile(target) && !isSuperAdmin) {
      showToast('Angel Live Admins, Officials, and Moderators are protected.', 'error');
      return false;
    }
    const cleanReason =
      clampString(reason, 220) || 'Account permanently banned by Angel Live Staff.';
    try {
      await updateDoc(doc(db, 'public_profiles', cleanUid), {
        accountStatus: 'banned',
        statusReason: cleanReason,
        updatedAt: serverTimestamp(),
      });
      const hostedRooms = dbRooms.filter((r) => r.status === 'live' && r.hostId === cleanUid);
      for (const r of hostedRooms) {
        realtimeSocket.sendPartyForceClose(r.id);
        await updateDoc(doc(db, 'rooms', sanitizeId(r.id)), {
          status: 'ended',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      void createAppNotification({
        recipientUid: cleanUid,
        type: 'warning',
        title: 'Account Permanently Banned',
        body: cleanReason,
        targetRoute: 'profile',
      });
      await logAdminAction(
        'mod_block_account',
        cleanUid,
        `Permanently banned ${target?.displayName || cleanUid}: ${cleanReason}`
      );
      showToast(`${target?.displayName || 'User'} permanently blocked.`, 'gold');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `public_profiles/${cleanUid}`);
      return false;
    }
  };

  const moderatorBanDevice = async (targetUid: string, reason: string): Promise<boolean> => {
    if (!hasModPower('mod.device_ban') && !hasAdminPerm('devices.manage')) {
      showToast('You do not have permission to issue Hardware Device Bans.', 'error');
      return false;
    }
    const cleanUid = sanitizeId(targetUid);
    if (!cleanUid || cleanUid === currentUser.uid) {
      showToast('Cannot ban your own device.', 'error');
      return false;
    }
    const target = allUsers.find((u) => u.uid === cleanUid);
    if (isProtectedStaffProfile(target) && !isSuperAdmin) {
      showToast('Angel Live Admins, Officials, and Moderators are protected.', 'error');
      return false;
    }
    const targetDevId = clampString((target?.deviceId || '').replace(/[^a-zA-Z0-9_-]/g, ''), 64);
    if (targetDevId.length < 4) {
      showToast('This user has no recorded Device ID yet. Use Permanent Account Ban instead.', 'error');
      return false;
    }
    const cleanReason =
      clampString(reason, 200) || 'Hardware Device Banned by Angel Live Staff.';
    try {
      await setDoc(doc(db, 'banned_devices', targetDevId), {
        id: targetDevId,
        deviceId: targetDevId,
        targetUid: cleanUid,
        targetName: clampString(target?.displayName || 'Angel User', 60),
        reason: cleanReason,
        bannedBy: clampString(firebaseUser?.email || currentUser.displayName || 'Staff', 160),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'public_profiles', cleanUid), {
        accountStatus: 'banned',
        statusReason: cleanReason,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      const hostedRooms = dbRooms.filter((r) => r.status === 'live' && r.hostId === cleanUid);
      for (const r of hostedRooms) {
        realtimeSocket.sendPartyForceClose(r.id);
        await updateDoc(doc(db, 'rooms', sanitizeId(r.id)), {
          status: 'ended',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      await logAdminAction(
        'mod_device_ban',
        targetDevId,
        `Device banned ${target?.displayName || cleanUid} (${targetDevId}): ${cleanReason}`
      );
      showToast(`Device & account banned for ${target?.displayName || 'user'}.`, 'gold');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `banned_devices/${targetDevId}`);
      return false;
    }
  };

  const moderatorClearRoomChat = async (roomId: string): Promise<number> => {
    if (!hasModPower('mod.clear_chat') && !hasAdminPerm('rooms.end')) {
      showToast('You do not have permission to clear room comments.', 'error');
      return 0;
    }
    const cleanRoomId = sanitizeId(roomId);
    try {
      const snap = await getDocs(
        query(collection(db, 'rooms', cleanRoomId, 'messages'), limit(200))
      );
      if (snap.empty) {
        showToast('Room comment history is already clear.', 'info');
        return 0;
      }
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      await logAdminAction(
        'mod_clear_room_chat',
        cleanRoomId,
        `Cleared ${snap.docs.length} room comments`
      );
      showToast(`Cleared ${snap.docs.length} comments from room.`, 'gold');
      return snap.docs.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `rooms/${cleanRoomId}/messages`);
      return 0;
    }
  };

  const moderatorDeleteRoomMessage = async (
    roomId: string,
    messageId: string
  ): Promise<boolean> => {
    if (!hasModPower('mod.clear_chat') && !hasAdminPerm('rooms.end')) {
      showToast('You do not have permission to delete room comments.', 'error');
      return false;
    }
    const cleanRoomId = sanitizeId(roomId);
    const cleanMsgId = sanitizeId(messageId);
    try {
      await deleteDoc(doc(db, 'rooms', cleanRoomId, 'messages', cleanMsgId));
      showToast('Comment removed.', 'info');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `rooms/${cleanRoomId}/messages/${cleanMsgId}`);
      return false;
    }
  };

  // Automatic refund when a recipient declines an outgoing CP request with escrowed coins
  useEffect(() => {
    if (!firebaseUser || !currentUser.uid) return;
    const myUid = sanitizeId(currentUser.uid);
    const pendingRefunds = dbOutgoingCp.filter(
      (req) =>
        req.fromUid === myUid &&
        req.status === 'rejected' &&
        typeof req.costCoins === 'number' &&
        req.costCoins > 0 &&
        req.refunded !== true &&
        !refundingCpIdsRef.current.has(req.id)
    );
    if (pendingRefunds.length === 0) return;

    pendingRefunds.forEach((req) => {
      refundingCpIdsRef.current.add(req.id);
      void (async () => {
        try {
          const refundedAmount = await runTransaction(db, async (tx) => {
            const reqRef = doc(db, 'cp_requests', sanitizeId(req.id));
            const userRef = doc(db, 'users', myUid);
            const [reqSnap, userSnap] = await Promise.all([tx.get(reqRef), tx.get(userRef)]);
            if (!reqSnap.exists() || !userSnap.exists()) return 0;
            const reqData = reqSnap.data() as CpRequest;
            if (
              reqData.fromUid !== myUid ||
              reqData.status !== 'rejected' ||
              reqData.refunded === true ||
              !reqData.costCoins ||
              reqData.costCoins <= 0
            ) {
              return 0;
            }
            const currentCoins = Number((userSnap.data() as { coins?: number }).coins || 0);
            tx.update(reqRef, {
              refunded: true,
              updatedAt: serverTimestamp(),
            });
            tx.update(userRef, {
              coins: currentCoins + reqData.costCoins,
              updatedAt: serverTimestamp(),
            });
            return reqData.costCoins;
          });
          if (refundedAmount > 0) {
            showToast(
              `${req.toName} declined your CP request — ${refundedAmount.toLocaleString()} Coins refunded to your wallet.`,
              'gold'
            );
          }
        } catch {
          refundingCpIdsRef.current.delete(req.id);
        }
      })();
    });
  }, [firebaseUser, currentUser.uid, dbOutgoingCp, showToast]);

  const sendCpRequest = async (
    target: PublicProfile,
    bondType: 'couple' | 'bestie' = 'couple'
  ): Promise<boolean> => {
    if (!firebaseUser || !target.uid || target.uid === currentUser.uid) return false;
    const myUid = sanitizeId(currentUser.uid);
    const targetUid = sanitizeId(target.uid);
    const costCoins = bondType === 'bestie' ? CP_COST_BESTIE : CP_COST_COUPLE;

    if (currentUser.cpPartnerId) {
      showToast('Break your current CP bond first before requesting a new partner.', 'error');
      return false;
    }
    if (target.cpPartnerId) {
      showToast(`${target.displayName} is already in an active CP bond (Unavailable).`, 'error');
      return false;
    }
    const duplicate = cpRequests.find(
      (r) =>
        r.status === 'pending' &&
        ((r.fromUid === myUid && r.toUid === targetUid) ||
          (r.fromUid === targetUid && r.toUid === myUid))
    );
    if (duplicate) {
      showToast('A CP request between you two is already pending.', 'info');
      return false;
    }
    if (privateUser.coins < costCoins) {
      showToast(
        `${bondType === 'bestie' ? 'Friends' : 'Couple'} CP requires ${costCoins.toLocaleString()} Coins. Please top up your wallet first.`,
        'error'
      );
      return false;
    }

    const reqId = sanitizeId(`cpr_${Date.now()}_${Math.floor(Math.random() * 999)}`);
    try {
      // Fresh server availability check so neither user can double-bond
      const [myFreshSnap, targetFreshSnap] = await Promise.all([
        getDoc(doc(db, 'public_profiles', myUid)),
        getDoc(doc(db, 'public_profiles', targetUid)),
      ]);
      const myFresh = myFreshSnap.exists() ? (myFreshSnap.data() as PublicProfile) : currentUser;
      const targetFresh = targetFreshSnap.exists()
        ? (targetFreshSnap.data() as PublicProfile)
        : target;

      if (myFresh.cpPartnerId) {
        showToast('You already have an active CP partner.', 'error');
        return false;
      }
      if (targetFresh.cpPartnerId) {
        showToast(`${targetFresh.displayName || target.displayName} is already in a CP bond (Unavailable).`, 'error');
        return false;
      }

      const myFullAvatar = clampString(myFresh.avatarUrl || currentUser.avatarUrl || '', 32000);
      const targetFullAvatar = clampString(targetFresh.avatarUrl || target.avatarUrl || '', 32000);

      // Atomically reserve coins from sender (paid to Angel Live app account on accept; refunded if declined/cancelled)
      await runTransaction(db, async (tx) => {
        const userRef = doc(db, 'users', myUid);
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists()) {
          throw new Error('WALLET_MISSING');
        }
        const serverCoins = Number((userSnap.data() as { coins?: number }).coins || 0);
        if (serverCoins < costCoins) {
          throw new Error('INSUFFICIENT_COINS');
        }
        tx.update(userRef, {
          coins: serverCoins - costCoins,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'cp_requests', reqId), {
          id: reqId,
          fromUid: myUid,
          fromName: clampString(myFresh.displayName || currentUser.displayName, 60) || 'Angel User',
          fromAvatar: myFullAvatar,
          toUid: targetUid,
          toName: clampString(targetFresh.displayName || target.displayName, 60) || 'Angel User',
          toAvatar: targetFullAvatar,
          bondType,
          status: 'pending',
          messagesCount: 0,
          cpLevel: 1,
          costCoins,
          refunded: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      showToast(
        `${bondType === 'bestie' ? 'Friends' : 'Couple'} CP request sent to ${targetFresh.displayName || target.displayName}! (${costCoins.toLocaleString()} Coins reserved — auto-refunded if declined)`,
        'gold'
      );
      void createAppNotification({
        recipientUid: targetUid,
        type: 'cp',
        title: bondType === 'bestie' ? 'Friends CP Request' : 'Couple CP Request',
        body: `${currentUser.displayName} sent you a ${
          bondType === 'bestie' ? 'Friends' : 'Couple'
        } CP Partner request (${costCoins.toLocaleString()} Coins)!`,
        targetId: myUid,
        targetRoute: 'profile',
      });
      return true;
    } catch (error) {
      if (error instanceof Error && error.message === 'INSUFFICIENT_COINS') {
        showToast(
          `Insufficient Coins! You need ${costCoins.toLocaleString()} Coins for a ${
            bondType === 'bestie' ? 'Friends' : 'Couple'
          } CP request.`,
          'error'
        );
        return false;
      }
      handleFirestoreError(error, OperationType.CREATE, `cp_requests/${reqId}`);
      return false;
    }
  };

  const acceptCpRequest = async (request: CpRequest): Promise<boolean> => {
    if (!firebaseUser || request.toUid !== currentUser.uid || request.status !== 'pending') {
      return false;
    }
    if (currentUser.cpPartnerId) {
      showToast('Break your existing CP bond before accepting a new request.', 'error');
      return false;
    }
    const myUid = sanitizeId(currentUser.uid);
    const partnerUid = sanitizeId(request.fromUid);

    try {
      // Fetch both profiles fresh from Firestore so full uploaded DPs attach immediately on BOTH sides
      const [myFreshSnap, partnerFreshSnap] = await Promise.all([
        getDoc(doc(db, 'public_profiles', myUid)),
        getDoc(doc(db, 'public_profiles', partnerUid)),
      ]);
      const myFresh = myFreshSnap.exists() ? (myFreshSnap.data() as PublicProfile) : currentUser;
      const partnerFresh = partnerFreshSnap.exists()
        ? (partnerFreshSnap.data() as PublicProfile)
        : allUsers.find((u) => u.uid === partnerUid);

      if (myFresh.cpPartnerId) {
        showToast('You already have an active CP partner.', 'error');
        return false;
      }
      if (partnerFresh?.cpPartnerId) {
        await updateDoc(doc(db, 'cp_requests', sanitizeId(request.id)), {
          status: 'rejected',
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
        showToast(`${request.fromName} is already in an active CP bond with someone else.`, 'error');
        return false;
      }

      const partnerName =
        clampString(partnerFresh?.displayName || request.fromName, 60) || 'Angel User';
      const partnerAvatar = clampString(
        partnerFresh?.avatarUrl || request.fromAvatar || '',
        32000
      );
      const myName = clampString(myFresh.displayName || currentUser.displayName, 60) || 'Angel User';
      const myAvatar = clampString(myFresh.avatarUrl || currentUser.avatarUrl || '', 32000);

      const batch = writeBatch(db);
      batch.update(doc(db, 'cp_requests', sanitizeId(request.id)), {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'public_profiles', myUid), {
        cpPartnerId: partnerUid,
        cpPartnerName: partnerName,
        cpPartnerAvatar: partnerAvatar,
        cpBondType: request.bondType,
        cpBondId: request.id,
        cpLevel: 1,
        cpMessagesCount: 0,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'public_profiles', partnerUid), {
        cpPartnerId: myUid,
        cpPartnerName: myName,
        cpPartnerAvatar: myAvatar,
        cpBondType: request.bondType,
        cpBondId: request.id,
        cpLevel: 1,
        cpMessagesCount: 0,
        updatedAt: serverTimestamp(),
      });

      // Auto-decline any other pending incoming CP requests so acceptor becomes cleanly unavailable
      dbIncomingCp
        .filter((r) => r.status === 'pending' && r.id !== request.id)
        .forEach((other) => {
          batch.update(doc(db, 'cp_requests', sanitizeId(other.id)), {
            status: 'rejected',
            updatedAt: serverTimestamp(),
          });
        });

      await batch.commit();

      // Auto-cancel & refund any pending outgoing CP requests the acceptor had previously sent to others
      const myPendingOutgoing = dbOutgoingCp.filter(
        (r) => r.status === 'pending' && r.id !== request.id
      );
      for (const outReq of myPendingOutgoing) {
        void cancelCpRequest(outReq);
      }

      showToast(
        request.bondType === 'bestie'
          ? `Friends CP Bond formed with ${partnerName}! Both DPs are now linked.`
          : `Couple CP Bond formed with ${partnerName}! Both DPs are now linked.`,
        'gold'
      );
      void createAppNotification({
        recipientUid: partnerUid,
        type: 'cp',
        title: 'CP Bond Accepted!',
        body: `${myName} accepted your ${
          request.bondType === 'bestie' ? 'Friends' : 'Couple'
        } CP Bond! Both profiles are now linked.`,
        targetId: myUid,
        targetRoute: 'profile',
      });
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `cp_requests/${request.id}`);
      return false;
    }
  };

  const rejectCpRequest = async (request: CpRequest) => {
    if (!firebaseUser || request.toUid !== currentUser.uid) return;
    try {
      await updateDoc(doc(db, 'cp_requests', sanitizeId(request.id)), {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
      showToast(`Declined CP request from ${request.fromName}`, 'info');
      void createAppNotification({
        recipientUid: request.fromUid,
        type: 'cp',
        title: 'CP Request Declined',
        body: `${currentUser.displayName} declined your CP request.${
          request.costCoins && request.costCoins > 0
            ? ` Your ${request.costCoins.toLocaleString()} Coins will be refunded automatically.`
            : ''
        }`,
        targetId: currentUser.uid,
        targetRoute: 'profile',
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `cp_requests/${request.id}`);
    }
  };

  const cancelCpRequest = async (request: CpRequest) => {
    if (!firebaseUser || request.fromUid !== currentUser.uid) return;
    const myUid = sanitizeId(currentUser.uid);
    const cleanReqId = sanitizeId(request.id);
    try {
      const refundedAmount = await runTransaction(db, async (tx) => {
        const reqRef = doc(db, 'cp_requests', cleanReqId);
        const userRef = doc(db, 'users', myUid);
        const [reqSnap, userSnap] = await Promise.all([tx.get(reqRef), tx.get(userRef)]);
        if (!reqSnap.exists()) return 0;
        const reqData = reqSnap.data() as CpRequest;
        if (reqData.status !== 'pending') return 0;

        const refund =
          typeof reqData.costCoins === 'number' && reqData.costCoins > 0 && reqData.refunded !== true
            ? reqData.costCoins
            : 0;

        tx.update(reqRef, {
          status: 'cancelled',
          refunded: true,
          updatedAt: serverTimestamp(),
        });

        if (refund > 0 && userSnap.exists()) {
          const currentCoins = Number((userSnap.data() as { coins?: number }).coins || 0);
          tx.update(userRef, {
            coins: currentCoins + refund,
            updatedAt: serverTimestamp(),
          });
        }
        return refund;
      });
      showToast(
        refundedAmount > 0
          ? `CP request cancelled — ${refundedAmount.toLocaleString()} Coins refunded.`
          : 'CP request cancelled',
        refundedAmount > 0 ? 'gold' : 'info'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `cp_requests/${cleanReqId}`);
    }
  };

  const breakCpBond = async () => {
    if (!firebaseUser || !currentUser.cpPartnerId) return;
    const myUid = sanitizeId(currentUser.uid);
    const partnerUid = sanitizeId(currentUser.cpPartnerId);
    const activeBondId = currentUser.cpBondId || '';
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'public_profiles', myUid), {
        cpPartnerId: '',
        cpPartnerName: '',
        cpPartnerAvatar: '',
        cpBondType: '',
        cpBondId: '',
        cpLevel: 0,
        cpMessagesCount: 0,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'public_profiles', partnerUid), {
        cpPartnerId: '',
        cpPartnerName: '',
        cpPartnerAvatar: '',
        cpBondType: '',
        cpBondId: '',
        cpLevel: 0,
        cpMessagesCount: 0,
        updatedAt: serverTimestamp(),
      });
      if (activeBondId) {
        batch.update(doc(db, 'cp_requests', activeBondId), {
          status: 'broken',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      showToast('CP Bond ended', 'info');
    } catch (error) {
      // Fallback: clear own profile if partner doc was deleted
      await updateMyProfile({
        cpPartnerId: '',
        cpPartnerName: '',
        cpPartnerAvatar: '',
        cpBondType: '',
        cpBondId: '',
        cpLevel: 0,
        cpMessagesCount: 0,
      });
      showToast('CP Bond ended', 'info');
    }
  };

  const recordCpInboxMessage = async (peerUid: string) => {
    if (!firebaseUser || !peerUid || currentUser.cpPartnerId !== peerUid) return;
    const myUid = sanitizeId(currentUser.uid);
    const partnerUid = sanitizeId(peerUid);
    const activeBond = cpRequests.find(
      (r) =>
        r.status === 'accepted' &&
        ((r.fromUid === myUid && r.toUid === partnerUid) ||
          (r.fromUid === partnerUid && r.toUid === myUid))
    );
    const currentMsgs = Math.max(
      currentUser.cpMessagesCount || 0,
      activeBond?.messagesCount || 0
    );
    const nextMessages = currentMsgs + 1;
    const prevLevel = Math.max(1, currentUser.cpLevel || 1);
    const nextCpLevel = Math.min(99, 1 + Math.floor(nextMessages / 100));
    const bondId = currentUser.cpBondId || activeBond?.id || '';

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'public_profiles', myUid), {
        cpMessagesCount: nextMessages,
        cpLevel: nextCpLevel,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'public_profiles', partnerUid), {
        cpMessagesCount: nextMessages,
        cpLevel: nextCpLevel,
        updatedAt: serverTimestamp(),
      });
      if (bondId) {
        batch.update(doc(db, 'cp_requests', bondId), {
          messagesCount: nextMessages,
          cpLevel: nextCpLevel,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      if (nextCpLevel > prevLevel) {
        showToast(
          `CP Level Up! You & ${currentUser.cpPartnerName} reached CP Lv.${nextCpLevel}!`,
          'gold'
        );
      }
    } catch {
      // Non-blocking CP chat XP sync
    }
  };

  const setCpPartner = async (
    partner: PublicProfile | null,
    bondType: 'couple' | 'bestie' = 'couple'
  ) => {
    if (!partner) {
      await breakCpBond();
      return;
    }
    await sendCpRequest(partner, bondType);
  };

  const cancelHostRoomAutoClose = useCallback((roomId: string) => {
    const existingTimer = hostAutoCloseTimersRef.current.get(roomId);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      hostAutoCloseTimersRef.current.delete(roomId);
    }
  }, []);

  const endLiveRoom = useCallback(
    async (roomId: string, silent = false) => {
      cancelHostRoomAutoClose(roomId);
      try {
        await updateDoc(doc(db, 'rooms', roomId), {
          status: 'ended',
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        if (!silent) {
          handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}`);
        }
      }
      if (!silent) {
        showToast('Live session ended', 'info');
      }
    },
    [cancelHostRoomAutoClose, showToast]
  );

  const activeOpenRoomIdRef = useRef<string | null>(null);
  const [activeOpenRoomId, setActiveOpenRoomIdState] = useState<string | null>(null);
  const [wsClosedPartyIds, setWsClosedPartyIds] = useState<Set<string>>(() => new Set());

  const setActiveOpenRoomId = useCallback((roomId: string | null) => {
    activeOpenRoomIdRef.current = roomId;
    setActiveOpenRoomIdState(roomId);
    if (roomId) {
      realtimeSocket.clearClosedPartyRoomId(roomId);
    }
  }, []);

  // Listen for server-confirmed 5-second empty Party room closures
  useEffect(() => {
    return realtimeSocket.subscribeClosedPartyRooms((closedIds) => {
      setWsClosedPartyIds(closedIds);
    });
  }, []);

  const scheduleHostRoomAutoClose = useCallback(
    (roomId: string, delayMs = 5000, options?: { onlyIfEmpty?: boolean }) => {
      cancelHostRoomAutoClose(roomId);
      const timer = window.setTimeout(() => {
        hostAutoCloseTimersRef.current.delete(roomId);
        void (async () => {
          // Never close while the current user re-entered this room
          if (activeOpenRoomIdRef.current === roomId) return;
          if (options?.onlyIfEmpty) {
            try {
              const viewersSnap = await getDocs(
                query(collection(db, 'rooms', roomId, 'viewers'), limit(2))
              );
              if (!viewersSnap.empty) {
                return; // Other occupants are still inside — keep Party room alive!
              }
            } catch {
              // On transient network error, avoid falsely closing an active Party room
              return;
            }
          }
          await endLiveRoom(roomId, true);
        })();
      }, Math.max(500, Math.min(6000, delayMs)));
      hostAutoCloseTimersRef.current.set(roomId, timer);
    },
    [cancelHostRoomAutoClose, endLiveRoom]
  );

  const getRoomLastActivityMs = (room: LiveRoom): number => {
    const parseTs = (val: unknown): number => {
      if (!val) return 0;
      if (typeof val === 'number' && Number.isFinite(val)) return val;
      if (typeof val === 'string') {
        const parsed = Date.parse(val);
        return Number.isNaN(parsed) ? 0 : parsed;
      }
      if (typeof val === 'object') {
        const obj = val as { toMillis?: () => number; seconds?: number };
        if (typeof obj.toMillis === 'function') {
          try {
            return obj.toMillis();
          } catch {
            return 0;
          }
        }
        if (typeof obj.seconds === 'number') {
          return obj.seconds * 1000;
        }
      }
      return 0;
    };
    return parseTs(room.updatedAt) || parseTs(room.createdAt) || 0;
  };

  // Fallback zombie threshold:
  // - Party rooms: 10 minutes with zero heartbeat from ANY occupant (keeps multi-user parties alive)
  // - Solo / PK Live broadcasts: 75 seconds without Host heartbeat (Host pings every 15s while live!)
  const STUCK_PARTY_THRESHOLD_MS = 10 * 60 * 1000;
  const STUCK_LIVE_THRESHOLD_MS = 75 * 1000;
  const STUCK_LIVE_CLEANUP_MS = 95 * 1000;

  const isPartyRoomStuck = useCallback((room: LiveRoom, nowMs: number): boolean => {
    if (room.type !== 'party' || room.status !== 'live') return false;
    if (activeOpenRoomIdRef.current === room.id) return false;
    if (wsClosedPartyIds.has(room.id)) return true;
    const lastMs = getRoomLastActivityMs(room);
    if (lastMs <= 0) return false; // Pending optimistic serverTimestamp write
    return nowMs - lastMs > STUCK_PARTY_THRESHOLD_MS;
  }, [wsClosedPartyIds]);

  const isLiveBroadcastStuck = useCallback((room: LiveRoom, nowMs: number): boolean => {
    if (room.type === 'party' || room.status !== 'live') return false;
    if (activeOpenRoomIdRef.current === room.id) return false;
    if (wsClosedPartyIds.has(room.id)) return true;
    const lastMs = getRoomLastActivityMs(room);
    if (lastMs <= 0) return false; // Pending optimistic serverTimestamp write
    return nowMs - lastMs > STUCK_LIVE_THRESHOLD_MS;
  }, [wsClosedPartyIds]);

  const hasAnyLiveRooms = useMemo(
    () => dbRooms.some((r) => r.status === 'live'),
    [dbRooms]
  );

  // Periodically advance local clock (zero DB reads) for live & party zombie safety sweep
  useEffect(() => {
    if (!hasAnyLiveRooms) return;
    const interval = window.setInterval(() => {
      setStaleRoomClockMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [hasAnyLiveRooms]);

  // Filter out server-confirmed empty closed Party rooms, 10m+ zombie Party cards, and 75s+ dead Solo/PK Live cards
  const activeLiveRooms = useMemo(
    () =>
      dbRooms.filter((r) => {
        if (activeOpenRoomId && r.id === activeOpenRoomId) return true;
        return !isPartyRoomStuck(r, staleRoomClockMs) && !isLiveBroadcastStuck(r, staleRoomClockMs);
      }),
    [dbRooms, staleRoomClockMs, activeOpenRoomId, isPartyRoomStuck, isLiveBroadcastStuck]
  );

  // Persist status='ended' in Firestore when dead/abandoned Party or Solo/PK Live cards are detected
  useEffect(() => {
    if (!firebaseUser || !currentUser.uid) return;
    const nowMs = Date.now();

    // 1) Stuck Party rooms (Host or Super Admin)
    const stuckPartyRooms = dbRooms.filter(
      (r) =>
        isPartyRoomStuck(r, nowMs) &&
        activeOpenRoomIdRef.current !== r.id &&
        (isSuperAdmin || r.hostId === currentUser.uid) &&
        !autoEndedStuckRoomsRef.current.has(r.id)
    );

    stuckPartyRooms.forEach((r) => {
      autoEndedStuckRoomsRef.current.add(r.id);
      void (async () => {
        if (!wsClosedPartyIds.has(r.id)) {
          try {
            const vSnap = await getDocs(
              query(collection(db, 'rooms', r.id, 'viewers'), limit(2))
            );
            if (!vSnap.empty) {
              autoEndedStuckRoomsRef.current.delete(r.id);
              return;
            }
          } catch {
            autoEndedStuckRoomsRef.current.delete(r.id);
            return;
          }
        }
        await endLiveRoom(r.id, true);
      })();
    });

    // 2) Stuck Solo/PK Live rooms (>95s since last host heartbeat; server rule verifies >90s staleness!)
    const stuckLiveBroadcasts = dbRooms.filter((r) => {
      if (r.type === 'party' || r.status !== 'live') return false;
      if (activeOpenRoomIdRef.current === r.id) return false;
      if (autoEndedStuckRoomsRef.current.has(r.id)) return false;
      const lastMs = getRoomLastActivityMs(r);
      if (lastMs <= 0) return false;
      const ageMs = nowMs - lastMs;
      if (r.hostId === currentUser.uid || isSuperAdmin) {
        return ageMs > STUCK_LIVE_THRESHOLD_MS;
      }
      return ageMs > STUCK_LIVE_CLEANUP_MS;
    });

    stuckLiveBroadcasts.forEach((r) => {
      autoEndedStuckRoomsRef.current.add(r.id);
      void endLiveRoom(r.id, true);
    });
  }, [firebaseUser, currentUser.uid, isSuperAdmin, dbRooms, staleRoomClockMs, wsClosedPartyIds, isPartyRoomStuck, endLiveRoom]);

  // One-time full sweep when Super Admin opens the app to clear any genuinely abandoned Party/Live cards
  useEffect(() => {
    if (!firebaseUser || !isSuperAdmin || adminStuckSweepDoneRef.current) return;
    adminStuckSweepDoneRef.current = true;
    void (async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'rooms'), where('status', '==', 'live'), limit(100))
        );
        const nowMs = Date.now();
        const stuck = snap.docs
          .map((d) => d.data() as LiveRoom)
          .filter((r) => isPartyRoomStuck(r, nowMs) || isLiveBroadcastStuck(r, nowMs));
        if (stuck.length === 0) return;
        const batch = writeBatch(db);
        stuck.forEach((r) => {
          autoEndedStuckRoomsRef.current.add(r.id);
          batch.update(doc(db, 'rooms', r.id), {
            status: 'ended',
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      } catch {
        // Non-fatal
      }
    })();
  }, [firebaseUser, isSuperAdmin, isPartyRoomStuck, isLiveBroadcastStuck]);

  const clearStuckPartyRooms = async (forceAll = false): Promise<number> => {
    if (!firebaseUser || !currentUser.uid) return 0;
    try {
      const snap = await getDocs(
        query(collection(db, 'rooms'), where('status', '==', 'live'), limit(100))
      );
      const nowMs = Date.now();
      const targets = snap.docs
        .map((d) => d.data() as LiveRoom)
        .filter((r) => {
          if (r.status !== 'live') return false;
          if (!isSuperAdmin && r.hostId !== currentUser.uid) return false;
          if (forceAll && isSuperAdmin) return true;
          return isPartyRoomStuck(r, nowMs) || isLiveBroadcastStuck(r, nowMs);
        });

      if (targets.length === 0) {
        showToast('No stuck Live or Party room cards found', 'info');
        return 0;
      }

      const batch = writeBatch(db);
      targets.forEach((r) => {
        autoEndedStuckRoomsRef.current.add(r.id);
        cancelHostRoomAutoClose(r.id);
        batch.update(doc(db, 'rooms', r.id), {
          status: 'ended',
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      showToast(
        `Cleared ${targets.length} stuck room ${targets.length === 1 ? 'card' : 'cards'}`,
        'gold'
      );
      return targets.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'rooms');
      return 0;
    }
  };

  const createLiveRoom = async (params: {
    title: string;
    type: RoomType;
    coverUrl: string;
    challenger?: PublicProfile | null;
    seatCapacity?: 8 | 16;
    localCoverPreviewUrl?: string;
    isPrivate?: boolean;
    pinCode?: string;
  }): Promise<LiveRoom> => {
    if (!isSuperAdmin) {
      // Enforce 24-hour Live / Party Ban
      if (currentUser.liveBanUntil) {
        const banEndsMs = Date.parse(currentUser.liveBanUntil);
        if (!Number.isNaN(banEndsMs) && banEndsMs > Date.now()) {
          const remainingMs = banEndsMs - Date.now();
          const hrs = Math.floor(remainingMs / (60 * 60 * 1000));
          const mins = Math.max(1, Math.ceil((remainingMs % (60 * 60 * 1000)) / (60 * 1000)));
          const timeStr = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
          showToast(
            `Live banned for ${timeStr}. Reason: ${currentUser.liveBanReason || 'Policy violation'}`,
            'error'
          );
          throw new Error('Live streaming temporarily banned');
        }
      }
      if (params.type === 'party' && !appSettings.allowPartyRooms) {
        showToast('Party rooms are temporarily paused by Administration.', 'error');
        throw new Error('Party rooms paused');
      }
      if (params.type !== 'party' && !appSettings.allowLiveStreaming) {
        showToast('Live streaming is temporarily paused by Administration.', 'error');
        throw new Error('Live streaming paused');
      }
    }

    const requestedCapacity: 8 | 16 = params.seatCapacity === 16 ? 16 : 8;
    const resolvedCapacity: 8 | 16 =
      requestedCapacity === 16 && currentUser.level >= 15 ? 16 : 8;
    const cleanPin =
      params.type === 'party' && params.isPrivate
        ? clampString((params.pinCode || '').replace(/\D/g, ''), 6)
        : '';
    const resolvedPrivate = Boolean(params.type === 'party' && params.isPrivate && cleanPin.length >= 4);

    const safeHostName = clampString(currentUser.displayName, 60) || 'Angel Host';
    const compactMyAvatar = toCompactAvatarUrl(currentUser.avatarUrl);
    const hostSeat: RoomSeat = {
      seatIndex: 0,
      uid: currentUser.uid,
      displayName: safeHostName,
      avatarUrl: compactMyAvatar,
      vipLevel: Math.max(0, Math.min(12, Math.floor(currentUser.vipLevel || 0))),
      isMuted: false,
      giftsReceived: 0,
    };

    const rawTitle = clampString(params.title, 100);
    const nextTitle =
      rawTitle.length >= 2 ? rawTitle : clampString(`${safeHostName}'s Stage`, 100) || 'Angel Stage';
    const nextCover = clampString(
      toCompactAvatarUrl(params.coverUrl) || compactMyAvatar || ASSETS.coverRoyalPalace,
      500
    );

    // Strictly enforce ONE active card per Host for Party rooms using live in-memory snapshot
    // (avoids blocking server getDocs roundtrip that stalls room entry on slow mobile networks).
    const existingMyRooms: LiveRoom[] = dbRooms
      .filter((r) => r.hostId === currentUser.uid && r.status === 'live' && r.type === params.type)
      .sort((a, b) => b.id.localeCompare(a.id));

    // Background duplicate sweep so leftover stale rooms from crashed tabs are cleaned up without blocking entry
    const cleanupExtraServerDuplicates = (keepRoomId: string) => {
      void getDocs(
        query(
          collection(db, 'rooms'),
          where('hostId', '==', currentUser.uid),
          where('status', '==', 'live'),
          limit(20)
        )
      )
        .then((snap) => {
          snap.docs.forEach((d) => {
            const data = d.data() as LiveRoom;
            if (data.type === params.type && data.status === 'live' && data.id !== keepRoomId) {
              void endLiveRoom(data.id, true);
            }
          });
        })
        .catch(() => {
          // Ignore background cleanup errors
        });
    };

    if (existingMyRooms.length > 0) {
      const [primaryRoom, ...duplicates] = existingMyRooms;
      cancelHostRoomAutoClose(primaryRoom.id);
      autoEndedStuckRoomsRef.current.delete(primaryRoom.id);
      realtimeSocket.clearClosedPartyRoomId(primaryRoom.id);

      // Immediately close any duplicate leftover rooms from earlier sessions in background
      duplicates.forEach((dup) => {
        void endLiveRoom(dup.id, true);
      });

      if (params.type === 'party') {
        const existingHostSeat = primaryRoom.seats.find(
          (s) => s.seatIndex === 0 || s.uid === currentUser.uid
        );
        const guestSeats = primaryRoom.seats.filter(
          (s) =>
            s.uid !== currentUser.uid &&
            ((s.seatIndex >= 1 && s.seatIndex <= resolvedCapacity) ||
              s.seatIndex === VIP_SEAT_INDEX)
        );
        const refreshedSeats: RoomSeat[] = [
          {
            ...hostSeat,
            giftsReceived: existingHostSeat?.giftsReceived || 0,
            isMuted: false,
          },
          ...guestSeats,
        ];

        if (params.localCoverPreviewUrl) {
          setSessionCoverMap((prev) => ({
            ...prev,
            [primaryRoom.id]: params.localCoverPreviewUrl!,
          }));
        }

        const refreshedRoom: LiveRoom = {
          ...primaryRoom,
          title: nextTitle,
          coverUrl: nextCover,
          seatCapacity: resolvedCapacity,
          seats: refreshedSeats,
          isPrivate: resolvedPrivate,
          pinCode: cleanPin,
        };

        // Optimistically update local rooms list so UI reflects changes immediately
        setDbRooms((prev) => prev.map((r) => (r.id === primaryRoom.id ? refreshedRoom : r)));

        // Persist refresh in background (fast cap so UI never hangs on slow mobile connections)
        const refreshPromise = updateDoc(doc(db, 'rooms', primaryRoom.id), {
          title: nextTitle,
          coverUrl: nextCover,
          seatCapacity: resolvedCapacity,
          seats: refreshedSeats,
          isPrivate: resolvedPrivate,
          pinCode: cleanPin,
          updatedAt: serverTimestamp(),
        }).catch(() => {
          // If room ended in the exact same millisecond, silently ignore; LiveRoomOverlay handles ended rooms
        });

        await Promise.race([
          refreshPromise,
          new Promise<void>((resolve) => window.setTimeout(resolve, 300)),
        ]);

        cleanupExtraServerDuplicates(primaryRoom.id);
        showToast(
          resolvedPrivate ? 'Entered your Private Party Room' : 'Entered your Party Room',
          'gold'
        );
        return refreshedRoom;
      }

      // For Solo / PK: close previous live room in background so new broadcast starts immediately
      void endLiveRoom(primaryRoom.id, true);
    }

    async function createFreshRoom(): Promise<LiveRoom> {
      const id = sanitizeId(`room_${Date.now()}`);
      const newRoom: LiveRoom = {
        id,
        title: nextTitle,
        type: params.type,
        hostId: currentUser.uid,
        hostName: safeHostName,
        hostAvatar: compactMyAvatar,
        hostLevel: Math.max(0, Math.min(MAX_ANGEL_LEVEL, Math.floor(currentUser.level || 0))),
        coverUrl: nextCover,
        agencyName: clampString(currentUser.agencyName || '', 80),
        status: 'live',
        viewerCount: 1,
        pkChallengerId: params.type === 'pk' ? clampString(params.challenger?.uid || '', 128) : '',
        pkChallengerName:
          params.type === 'pk'
            ? clampString(params.challenger?.displayName || 'Open Challenger', 60)
            : '',
        pkChallengerAvatar:
          params.type === 'pk' ? toCompactAvatarUrl(params.challenger?.avatarUrl) : '',
        pkHostScore: 0,
        pkChallengerScore: 0,
        seats: params.type === 'party' ? [hostSeat] : [],
        seatCapacity: resolvedCapacity,
        contributors: [],
        ...(params.type === 'party'
          ? {
              isPrivate: resolvedPrivate,
              pinCode: cleanPin,
              lockedSeatIndices: [],
              seatRequests: [],
            }
          : {}),
      };

      if (params.localCoverPreviewUrl) {
        setSessionCoverMap((prev) => ({
          ...prev,
          [id]: params.localCoverPreviewUrl!,
        }));
      }

      // Optimistically insert into local rooms immediately so user enters the room right away
      setDbRooms((prev) => [newRoom, ...prev.filter((r) => r.id !== id)]);

      const persistPromise = setDoc(doc(db, 'rooms', id), {
        ...newRoom,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((error) => {
        handleFirestoreError(error, OperationType.CREATE, `rooms/${id}`);
      });

      // Wait up to 1500ms so the parent rooms/{id} doc commits on Firestore before subcollection listeners attach,
      // while still never hanging on slow mobile networks (subcollection listeners also retry cleanly).
      await Promise.race([
        persistPromise,
        new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
      ]);

      cleanupExtraServerDuplicates(id);

      // Notify followers that this host went Live / opened a Party Room
      const myFollowers = allUsers
        .filter((u) => u.uid !== currentUser.uid && (u.followingIds || []).includes(currentUser.uid))
        .slice(0, 25);
      myFollowers.forEach((f) => {
        void createAppNotification({
          recipientUid: f.uid,
          type: 'live',
          title:
            params.type === 'party'
              ? `${safeHostName} opened a Party Room!`
              : params.type === 'pk'
              ? `${safeHostName} started a 1v1 PK Battle!`
              : `${safeHostName} is LIVE now!`,
          body: nextTitle,
          targetId: id,
          targetRoute: 'room',
        });
      });

      showToast(
        params.type === 'pk'
          ? '1v1 PK Battle Arena is LIVE'
          : params.type === 'party'
          ? `Party Room opened (1 Host + ${resolvedCapacity} Seats)`
          : 'Solo Live Broadcast started',
        'gold'
      );
      return newRoom;
    }

    return createFreshRoom();
  };

  const updateRoomCover = async (roomId: string, coverUrl: string, localPreviewUrl?: string) => {
    if (localPreviewUrl) {
      setSessionCoverMap((prev) => ({
        ...prev,
        [roomId]: localPreviewUrl,
      }));
      showToast('Custom cover photo applied to your Party Room', 'gold');
      return;
    }

    const cleanUrl = clampString(coverUrl, 500);
    if (!cleanUrl) return;
    setSessionCoverMap((prev) => {
      if (!(roomId in prev)) return prev;
      const next = { ...prev };
      delete next[roomId];
      return next;
    });
    try {
      await updateDoc(doc(db, 'rooms', roomId), {
        coverUrl: cleanUrl,
        updatedAt: serverTimestamp(),
      });
      showToast('Party Room cover theme updated', 'gold');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}`);
    }
  };

  const sendGiftInRoom = async (
    room: LiveRoom,
    gift: StoreGiftItem,
    pkTarget: 'host' | 'challenger' = 'host',
    partyRecipientUid?: string,
    comboCount = 1
  ): Promise<boolean> => {
    if (!currentUser.uid) {
      showToast('Please sign in to send gifts', 'error');
      return false;
    }
    if (isMyWalletFrozen && !isSuperAdmin) {
      showToast('Your wallet is currently frozen by Administration.', 'error');
      return false;
    }

    const price = Math.max(0, Math.round(Number(gift.price || 0)));
    const safeCombo = Math.max(1, Math.min(1000, Math.floor(Number(comboCount || 1))));
    const availableNow =
      inFlightGiftCountRef.current > 0 ? effectiveCoinsRef.current : privateUser.coins;

    if (availableNow < price) {
      showToast('Insufficient Gold Coins in your Wallet', 'error');
      return false;
    }

    // Synchronously reserve coins before awaiting Firestore to prevent rapid-tap overspending
    if (inFlightGiftCountRef.current === 0) {
      effectiveCoinsRef.current = privateUser.coins;
    }
    inFlightGiftCountRef.current += 1;
    effectiveCoinsRef.current = Math.max(0, effectiveCoinsRef.current - price);
    const optimisticCoins = effectiveCoinsRef.current;
    setPrivateUser((prev) => ({
      ...prev,
      coins: optimisticCoins,
    }));

    // Atomic server-side coin deduction so wallet balance can never go negative or be faked
    let serverCoinsAfter = optimisticCoins;
    try {
      serverCoinsAfter = await runTransaction(db, async (tx) => {
        const userRef = doc(db, 'users', currentUser.uid);
        const snap = await tx.get(userRef);
        if (!snap.exists()) {
          throw new Error('WALLET_NOT_FOUND');
        }
        const serverCoins = Math.max(0, Number(snap.data().coins ?? 0));
        if (serverCoins < price) {
          throw new Error('INSUFFICIENT_COINS');
        }
        const nextCoins = serverCoins - price;
        tx.update(userRef, {
          coins: nextCoins,
          updatedAt: serverTimestamp(),
        });
        return nextCoins;
      });
    } catch (txErr) {
      inFlightGiftCountRef.current = Math.max(0, inFlightGiftCountRef.current - 1);
      if (txErr instanceof Error && txErr.message === 'INSUFFICIENT_COINS') {
        try {
          const freshSnap = await getDoc(doc(db, 'users', currentUser.uid));
          const realCoins = freshSnap.exists()
            ? Math.max(0, Number(freshSnap.data().coins ?? 0))
            : 0;
          effectiveCoinsRef.current = realCoins;
          setPrivateUser((prev) => ({ ...prev, coins: realCoins }));
        } catch {
          effectiveCoinsRef.current += price;
          setPrivateUser((prev) => ({ ...prev, coins: effectiveCoinsRef.current }));
        }
        showToast('Insufficient Gold Coins in your Wallet', 'error');
        return false;
      }
      effectiveCoinsRef.current += price;
      setPrivateUser((prev) => ({ ...prev, coins: effectiveCoinsRef.current }));
      handleFirestoreError(txErr, OperationType.UPDATE, `users/${currentUser.uid}`);
      return false;
    }

    inFlightGiftCountRef.current = Math.max(0, inFlightGiftCountRef.current - 1);
    if (inFlightGiftCountRef.current === 0) {
      effectiveCoinsRef.current = serverCoinsAfter;
      setPrivateUser((prev) => ({ ...prev, coins: serverCoinsAfter }));
    }

    // Atomic server-side XP, Level, VIP, Super VIP & Charm progression across Live, Solo, PK, Party & Videos
    const applyGiftSpendProgress = async (
      coinsSpent: number,
      charmEarned: number
    ): Promise<{
      xp: number;
      level: number;
      vipLevel: number;
      superVipLevel: number;
      charmPoints: number;
      didLevelUp: boolean;
      didVipUp: boolean;
      didSvipUp: boolean;
    }> => {
      const uid = sanitizeId(currentUser.uid);
      const pubRef = doc(db, 'public_profiles', uid);
      const localPrev = latestProfileRef.current;

      const optimisticXp = Math.max(0, Number(localPrev.xp || 0)) + coinsSpent;
      const optimisticCharm = Math.max(0, Number(localPrev.charmPoints || 0)) + charmEarned;
      const optimisticLevel = Math.min(
        MAX_ANGEL_LEVEL,
        Math.max(Number(localPrev.level || 0), getLevelFromGiftedCoins(optimisticXp))
      );
      const optimisticVip = Math.max(
        Number(localPrev.vipLevel || 0),
        getUnlockedVipFromLevel(optimisticLevel)
      );
      const optimisticSvip = Math.max(
        Number(localPrev.superVipLevel || 0),
        getUnlockedSuperVipFromLevel(optimisticLevel)
      );

      let result = {
        xp: optimisticXp,
        level: optimisticLevel,
        vipLevel: optimisticVip,
        superVipLevel: optimisticSvip,
        charmPoints: optimisticCharm,
        didLevelUp: optimisticLevel > (localPrev.level || 0),
        didVipUp: optimisticVip > (localPrev.vipLevel || 0),
        didSvipUp: optimisticSvip > (localPrev.superVipLevel || 0),
      };

      try {
        result = await runTransaction(db, async (tx) => {
          const snap = await tx.get(pubRef);
          const data = (snap.exists() ? snap.data() : localPrev) as PublicProfile;
          const serverXp = Math.max(0, Number(data.xp || 0));
          const serverLevel = Math.max(0, Number(data.level || 0));
          const serverVip = Math.max(0, Number(data.vipLevel || 0));
          const serverSvip = Math.max(0, Number(data.superVipLevel || 0));
          const serverCharm = Math.max(0, Number(data.charmPoints || 0));

          const nextXp = serverXp + coinsSpent;
          const nextCharm = serverCharm + charmEarned;
          const computedLvl = getLevelFromGiftedCoins(nextXp);
          const nextLvl = Math.min(MAX_ANGEL_LEVEL, Math.max(serverLevel, computedLvl));
          const nextV = Math.max(serverVip, getUnlockedVipFromLevel(nextLvl));
          const nextSv = Math.max(serverSvip, getUnlockedSuperVipFromLevel(nextLvl));

          tx.update(pubRef, {
            xp: nextXp,
            charmPoints: nextCharm,
            level: nextLvl,
            vipLevel: nextV,
            superVipLevel: nextSv,
            updatedAt: serverTimestamp(),
          });

          return {
            xp: nextXp,
            level: nextLvl,
            vipLevel: nextV,
            superVipLevel: nextSv,
            charmPoints: nextCharm,
            didLevelUp: nextLvl > serverLevel,
            didVipUp: nextV > serverVip,
            didSvipUp: nextSv > serverSvip,
          };
        });
      } catch (txErr) {
        console.warn('Gift level transaction retry via updateDoc:', txErr);
        try {
          await updateDoc(pubRef, {
            xp: increment(coinsSpent),
            charmPoints: increment(charmEarned),
            level: optimisticLevel,
            vipLevel: optimisticVip,
            superVipLevel: optimisticSvip,
            updatedAt: serverTimestamp(),
          });
        } catch (fallbackErr) {
          console.error('Failed to persist gifting level progress:', fallbackErr);
        }
      }

      latestProfileRef.current = {
        ...latestProfileRef.current,
        charmPoints: result.charmPoints,
        xp: result.xp,
        level: result.level,
        vipLevel: result.vipLevel,
        superVipLevel: result.superVipLevel,
      };
      setCurrentUser((prev) => ({
        ...prev,
        charmPoints: result.charmPoints,
        xp: result.xp,
        level: result.level,
        vipLevel: result.vipLevel,
        superVipLevel: result.superVipLevel,
      }));

      return result;
    };

    const progress = await applyGiftSpendProgress(price, gift.charmValue);
    const nextLevel = progress.level;
    const nextVip = progress.vipLevel;
    const nextSvip = progress.superVipLevel;

    if (progress.didSvipUp) {
      showToast(`Super VIP ${nextSvip} Unlocked! Exclusive SVIP Frame & Entry Ribbon ready!`, 'gold');
    } else if (progress.didVipUp) {
      showToast(`VIP ${nextVip} Unlocked! New VIP Frame & Special Room Entry ready!`, 'gold');
    } else if (progress.didLevelUp) {
      const nextTier = getTierForLevel(nextLevel);
      showToast(`Level Up! You reached Lv.${nextLevel} (${nextTier.name} Tier)`, 'gold');
    }

    try {
      const roomRef = doc(db, 'rooms', room.id);
      let partyRecipientName = room.hostName;

      if (room.type === 'pk') {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) return;
          const data = snap.data() as LiveRoom;
          tx.update(roomRef, {
            pkHostScore:
              pkTarget === 'host'
                ? Number(data.pkHostScore || 0) + gift.charmValue
                : Number(data.pkHostScore || 0),
            pkChallengerScore:
              pkTarget === 'challenger'
                ? Number(data.pkChallengerScore || 0) + gift.charmValue
                : Number(data.pkChallengerScore || 0),
            updatedAt: serverTimestamp(),
          });
        });
      } else if (room.type === 'party') {
        const targetUid = partyRecipientUid || room.hostId;
        const compactSenderAvatar = toCompactAvatarUrl(currentUser.avatarUrl);

        partyRecipientName = await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) return room.hostName;
          const liveData = snap.data() as LiveRoom;
          const currentSeats: RoomSeat[] = Array.isArray(liveData.seats) ? liveData.seats : [];
          const targetSeat =
            currentSeats.find((s) => s.uid === targetUid) ||
            currentSeats.find((s) => s.seatIndex === 0);

          let resolvedRecipientName = liveData.hostName || room.hostName;
          let updatedSeats: RoomSeat[];
          if (targetSeat) {
            resolvedRecipientName = targetSeat.displayName;
            updatedSeats = currentSeats.map((s) =>
              s.uid === targetSeat.uid
                ? { ...s, giftsReceived: (s.giftsReceived || 0) + price }
                : s
            );
          } else {
            updatedSeats = clampArray(
              [
                {
                  seatIndex: 0,
                  uid: liveData.hostId || room.hostId,
                  displayName: liveData.hostName || room.hostName,
                  avatarUrl: liveData.hostAvatar || room.hostAvatar,
                  vipLevel: 0,
                  isMuted: false,
                  giftsReceived: price,
                },
                ...currentSeats,
              ],
              17
            );
          }

          const prevContributors: RoomContributor[] = Array.isArray(liveData.contributors)
            ? liveData.contributors
            : [];
          const existingContributor = prevContributors.find((c) => c.uid === currentUser.uid);
          const mergedContributors: RoomContributor[] = existingContributor
            ? prevContributors.map((c) =>
                c.uid === currentUser.uid
                  ? {
                      ...c,
                      displayName: currentUser.displayName,
                      avatarUrl: compactSenderAvatar,
                      totalCoins: Number(c.totalCoins || 0) + price,
                    }
                  : c
              )
            : [
                ...prevContributors,
                {
                  uid: currentUser.uid,
                  displayName: currentUser.displayName,
                  avatarUrl: compactSenderAvatar,
                  totalCoins: price,
                },
              ];
          const sortedContributors = clampArray(
            [...mergedContributors].sort((a, b) => b.totalCoins - a.totalCoins),
            20
          );

          tx.update(roomRef, {
            seats: updatedSeats,
            contributors: sortedContributors,
            updatedAt: serverTimestamp(),
          });
          return resolvedRecipientName;
        });
      }

      // Collision-proof message ID so rapid Combo hits broadcast individually to EVERY participant
      const msgId = sanitizeId(`gift_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
      const comboSuffix = safeCombo > 1 ? ` ×${safeCombo}` : '';
      await setDoc(doc(db, 'rooms', room.id, 'messages', msgId), {
        id: msgId,
        roomId: room.id,
        senderId: currentUser.uid,
        senderName: currentUser.displayName,
        senderVip: nextVip,
        senderSuperVip: nextSvip,
        senderLevel: nextLevel || 1,
        senderAvatar: toCompactAvatarUrl(currentUser.avatarUrl),
        senderBlueTick: Boolean(currentUser.blueTick),
        text:
          room.type === 'pk'
            ? `sent ${gift.name}${comboSuffix} (+${gift.charmValue} PK pts to ${
                pkTarget === 'host' ? room.hostName : room.pkChallengerName
              })`
            : room.type === 'party'
            ? `sent ${gift.name}${comboSuffix} (${price.toLocaleString()} Coins) to ${partyRecipientName}`
            : `sent ${gift.name}${comboSuffix} (+${gift.charmValue} Charm)`,
        giftId: gift.id,
        giftName: gift.name,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `rooms/${room.id}`);
    }

    // Record Host Diamond Earning & Sender Coin Spending Ledger independently so it is never dropped
    try {
      const comboSuffix = safeCombo > 1 ? ` ×${safeCombo}` : '';
      const earningRecipientUid =
        room.type === 'party'
          ? partyRecipientUid || room.hostId
          : room.type === 'pk' && pkTarget === 'challenger' && room.pkChallengerId
          ? room.pkChallengerId
          : room.hostId;
      if (earningRecipientUid) {
        const shareRate =
          appSettings.hostGiftSharePercent >= 10 && appSettings.hostGiftSharePercent <= 95
            ? appSettings.hostGiftSharePercent / 100
            : HOST_GIFT_SHARE_RATE;
        const hostShareDiamonds = Math.floor(price * shareRate);
        const appCutCoins = Math.max(0, price - hostShareDiamonds);
        const earningId = sanitizeId(
          `earn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
        );
        await setDoc(doc(db, 'gift_earnings', earningId), {
          id: earningId,
          senderId: currentUser.uid,
          recipientId: sanitizeId(earningRecipientUid),
          giftId: gift.id,
          giftName: gift.name,
          grossCoins: price,
          hostShareDiamonds,
          appCutCoins,
          sourceType: 'room',
          sourceId: room.id,
          claimed: false,
          createdAt: serverTimestamp(),
        });
        void createAppNotification({
          recipientUid: earningRecipientUid,
          type: 'gift',
          title: `Received ${gift.name}${comboSuffix}!`,
          body: `${currentUser.displayName} sent you ${gift.name}${comboSuffix} (+${hostShareDiamonds.toLocaleString()} Diamonds) in ${room.title}.`,
          targetId: room.id,
          targetRoute: 'room',
        });
      }
    } catch (earningErr) {
      console.error('Failed to record room gift earning ledger:', earningErr);
    }
    return true;
  };

  const requestPartySeat = async (room: LiveRoom, preferredSeatIndex = 0) => {
    if (room.type !== 'party') return;
    if (room.hostId === currentUser.uid) {
      showToast('As Room Host, your seat is at the top', 'info');
      return;
    }
    if (preferredSeatIndex === VIP_SEAT_INDEX) {
      showToast('VIP Seat is Host-assigned only', 'info');
      return;
    }

    const capacity = room.seatCapacity === 16 ? 16 : 8;
    const validPreferred =
      preferredSeatIndex >= 1 && preferredSeatIndex <= capacity ? preferredSeatIndex : 0;

    const lockedSeats = Array.isArray(room.lockedSeatIndices) ? room.lockedSeatIndices : [];
    if (room.seatsLocked) {
      showToast('All seats are locked by Host — wait for an invite', 'info');
      return;
    }
    if (validPreferred > 0 && lockedSeats.includes(validPreferred)) {
      showToast(`Seat ${validPreferred} is locked by Host`, 'info');
      return;
    }

    const alreadySeated = room.seats.find((s) => s.uid === currentUser.uid);
    if (alreadySeated) {
      showToast('You are already seated on stage', 'info');
      return;
    }

    const existingRequests = Array.isArray(room.seatRequests) ? room.seatRequests : [];
    const nextRequest: RoomSeatRequest = {
      uid: currentUser.uid,
      displayName: clampString(currentUser.displayName, 60) || 'Guest',
      avatarUrl: toCompactAvatarUrl(currentUser.avatarUrl),
      preferredSeatIndex: validPreferred,
      requestedAt: new Date().toISOString(),
    };
    const nextRequests = clampArray(
      [...existingRequests.filter((r) => r.uid !== currentUser.uid), nextRequest],
      30
    );

    try {
      await updateDoc(doc(db, 'rooms', room.id), {
        seatRequests: nextRequests,
        updatedAt: serverTimestamp(),
      });
      showToast(
        validPreferred > 0
          ? `Seat #${validPreferred} request sent to Host`
          : 'Seat request sent to Host',
        'gold'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    }
  };

  const cancelPartySeatRequest = async (room: LiveRoom) => {
    if (room.type !== 'party') return;
    const existingRequests = Array.isArray(room.seatRequests) ? room.seatRequests : [];
    if (!existingRequests.some((r) => r.uid === currentUser.uid)) return;
    try {
      await updateDoc(doc(db, 'rooms', room.id), {
        seatRequests: existingRequests.filter((r) => r.uid !== currentUser.uid),
        updatedAt: serverTimestamp(),
      });
      showToast('Seat request cancelled', 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    }
  };

  const togglePartySeat = async (
    room: LiveRoom,
    seatIndex: number,
    options?: { fromInvite?: boolean }
  ) => {
    const capacity = room.seatCapacity === 16 ? 16 : 8;
    const isVipSeat = seatIndex === VIP_SEAT_INDEX;
    if (!isVipSeat && (seatIndex < 0 || seatIndex > capacity)) return;

    // Seat 0 is exclusively reserved for the room Host
    if (seatIndex === 0) {
      if (room.hostId !== currentUser.uid) {
        showToast('Top Host seat is reserved for the Room Host', 'info');
        return;
      }
      const hostOnSeat = room.seats.find((s) => s.seatIndex === 0);
      if (hostOnSeat) {
        const nextSeats = room.seats.map((s) =>
          s.seatIndex === 0 ? { ...s, isMuted: !s.isMuted } : s
        );
        try {
          await updateDoc(doc(db, 'rooms', room.id), {
            seats: nextSeats,
            updatedAt: serverTimestamp(),
          });
          showToast(hostOnSeat.isMuted ? 'Host mic unmuted' : 'Host mic muted', 'info');
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
        }
        return;
      }
    }

    // Prevent the Host from abandoning Seat 0 for a guest/VIP seat
    if (room.hostId === currentUser.uid && seatIndex > 0) {
      showToast('As Room Host, your seat is at the top', 'info');
      return;
    }

    const existingSeat = room.seats.find((s) => s.seatIndex === seatIndex);
    const myPreviousSeat = room.seats.find((s) => s.uid === currentUser.uid);
    const activeInvites = Array.isArray(room.seatInvites) ? room.seatInvites : [];
    const activeRequests = Array.isArray(room.seatRequests) ? room.seatRequests : [];
    const lockedSeats = Array.isArray(room.lockedSeatIndices) ? room.lockedSeatIndices : [];
    const myInvite = activeInvites.find((inv) => inv.uid === currentUser.uid);
    const isInvitedHere =
      Boolean(options?.fromInvite) ||
      Boolean(myInvite && (myInvite.seatIndex === 0 || myInvite.seatIndex === seatIndex));

    let nextSeats: RoomSeat[];

    if (existingSeat && existingSeat.uid === currentUser.uid) {
      // Stepping off own seat is always allowed
      nextSeats = room.seats.filter((s) => s.seatIndex !== seatIndex);
    } else if (existingSeat) {
      const seatLabel = isVipSeat ? 'VIP Seat' : `Seat ${seatIndex}`;
      showToast(`${seatLabel} is occupied by ${existingSeat.displayName}`, 'info');
      return;
    } else {
      // Dedicated Top VIP Seat (#17) can ONLY be assigned by the Host — no self-sit or self-request
      if (isVipSeat) {
        const isAssignedVip = room.vipSeatAssigneeUid === currentUser.uid;
        const isInvitedVip = Boolean(
          options?.fromInvite || (myInvite && myInvite.seatIndex === VIP_SEAT_INDEX)
        );
        if (!isAssignedVip && !isInvitedVip) {
          showToast(
            room.vipSeatAssigneeName
              ? `VIP Seat is reserved for ${room.vipSeatAssigneeName}`
              : 'VIP Seat is Host-assigned only',
            'info'
          );
          return;
        }
      } else {
        // Check lock on all seats or this specific seat
        const isSeatLocked = Boolean(room.seatsLocked || lockedSeats.includes(seatIndex));
        if (isSeatLocked && !isInvitedHere) {
          showToast(
            room.seatsLocked
              ? 'All seats are locked by Host — wait for an invite'
              : `Seat ${seatIndex} is locked by Host`,
            'info'
          );
          return;
        }

        // Direct self-joining is disabled: viewers must request seat approval from Host (or accept an invite)
        if (!isInvitedHere) {
          await requestPartySeat(room, seatIndex);
          return;
        }
      }

      const withoutMe = room.seats.filter((s) => s.uid !== currentUser.uid);
      nextSeats = clampArray(
        [
          ...withoutMe,
          {
            seatIndex,
            uid: currentUser.uid,
            displayName: currentUser.displayName,
            avatarUrl: toCompactAvatarUrl(currentUser.avatarUrl),
            vipLevel: currentUser.vipLevel,
            isMuted: myPreviousSeat ? myPreviousSeat.isMuted : false,
            giftsReceived: myPreviousSeat?.giftsReceived || 0,
          },
        ],
        18
      );
    }

    try {
      const payload: Record<string, unknown> = {
        seats: nextSeats,
        updatedAt: serverTimestamp(),
      };
      if (myInvite) {
        payload.seatInvites = activeInvites.filter((inv) => inv.uid !== currentUser.uid);
      }
      if (activeRequests.some((r) => r.uid === currentUser.uid)) {
        payload.seatRequests = activeRequests.filter((r) => r.uid !== currentUser.uid);
      }
      await updateDoc(doc(db, 'rooms', room.id), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    }
  };

  const toggleMySeatMic = async (room: LiveRoom) => {
    const mySeat = room.seats.find((s) => s.uid === currentUser.uid);
    if (!mySeat) return;
    const nextSeats = room.seats.map((s) =>
      s.uid === currentUser.uid ? { ...s, isMuted: !s.isMuted } : s
    );
    try {
      await updateDoc(doc(db, 'rooms', room.id), {
        seats: nextSeats,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    }
  };

  const toggleMuteAllPartyGuests = async (room: LiveRoom) => {
    if (room.hostId !== currentUser.uid) return;
    const guestSeats = room.seats.filter((s) => s.seatIndex >= 1);
    if (guestSeats.length === 0) {
      showToast('No guests are currently seated', 'info');
      return;
    }
    const allGuestsMuted = guestSeats.every((s) => s.isMuted);
    const nextMuted = !allGuestsMuted;
    const nextSeats = room.seats.map((s) =>
      s.seatIndex >= 1 ? { ...s, isMuted: nextMuted } : s
    );
    try {
      await updateDoc(doc(db, 'rooms', room.id), {
        seats: nextSeats,
        updatedAt: serverTimestamp(),
      });
      showToast(nextMuted ? 'All guest seats muted' : 'All guest seats unmuted', 'gold');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    }
  };

  const publishReel = async (params: {
    caption: string;
    tags: string[];
    musicTitle: string;
    mediaUrl: string;
    mediaType: 'video' | 'image';
    visibility?: 'public' | 'private';
    localPreviewUrl?: string;
    localMediaType?: 'video' | 'image';
  }): Promise<Reel> => {
    if (!isSuperAdmin && !appSettings.allowVideoUploads) {
      showToast('Video uploads are temporarily paused by Administration.', 'error');
      throw new Error('Video uploads paused');
    }
    const id = sanitizeId(`reel_${Date.now()}`);
    const visibility: 'public' | 'private' =
      params.visibility === 'private' ? 'private' : 'public';
    const newReel: Reel = {
      id,
      authorId: currentUser.uid,
      authorName: currentUser.displayName,
      authorAvatar: toCompactAvatarUrl(currentUser.avatarUrl),
      authorVip: currentUser.vipLevel,
      visibility,
      caption: clampString(params.caption, 320) || 'New video on Angel Live',
      tags: clampArray(
        params.tags.map((t) => clampString(t.replace(/^#/, ''), 30)).filter(Boolean),
        10
      ),
      musicTitle: clampString(params.musicTitle, 100) || `${currentUser.displayName} · Original Sound`,
      mediaUrl: clampString(params.mediaUrl, 500) || ASSETS.reelDance,
      mediaType: params.mediaType,
      likesCount: 0,
      commentsCount: 0,
      savesCount: 0,
      sharesCount: 0,
      giftsValue: 0,
    };

    if (params.localPreviewUrl) {
      setSessionMediaMap((prev) => ({
        ...prev,
        [id]: {
          url: params.localPreviewUrl!,
          mediaType: params.localMediaType || params.mediaType,
        },
      }));
    }

    try {
      await setDoc(doc(db, 'reels', id), {
        ...newReel,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `reels/${id}`);
    }
    showToast(
      visibility === 'private' ? 'Saved to Private Videos' : 'Video published to Angel Live',
      'gold'
    );
    return newReel;
  };

  const toggleReelVisibility = async (reel: Reel) => {
    if (reel.authorId !== currentUser.uid) return;
    const nextVisibility: 'public' | 'private' =
      reel.visibility === 'private' ? 'public' : 'private';
    try {
      await updateDoc(doc(db, 'reels', reel.id), {
        visibility: nextVisibility,
        updatedAt: serverTimestamp(),
      });
      showToast(
        nextVisibility === 'private' ? 'Moved to Private Videos' : 'Published to Public Videos',
        'gold'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reels/${reel.id}`);
    }
  };

  const toggleLikeReel = async (reel: Reel) => {
    const already = privateUser.likedReelIds.includes(reel.id);
    const nextLiked = already
      ? privateUser.likedReelIds.filter((id) => id !== reel.id)
      : clampArray([...privateUser.likedReelIds, reel.id], 100);
    await updatePrivateData({ likedReelIds: nextLiked });

    const delta = already ? -1 : 1;
    try {
      await updateDoc(doc(db, 'reels', reel.id), {
        likesCount: Math.max(0, reel.likesCount + delta),
        updatedAt: serverTimestamp(),
      });
      if (!already && reel.authorId && reel.authorId !== currentUser.uid) {
        void createAppNotification({
          recipientUid: reel.authorId,
          type: 'reel_like',
          title: 'New Like on Your Video',
          body: `${currentUser.displayName} liked your reel${
            reel.caption ? `: "${clampString(reel.caption, 60)}"` : '.'
          }`,
          targetId: reel.id,
          targetRoute: 'reel',
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reels/${reel.id}`);
    }
  };

  const toggleSaveReel = async (reel: Reel) => {
    const already = privateUser.savedReelIds.includes(reel.id);
    const nextSaved = already
      ? privateUser.savedReelIds.filter((id) => id !== reel.id)
      : clampArray([...privateUser.savedReelIds, reel.id], 100);
    await updatePrivateData({ savedReelIds: nextSaved });

    const delta = already ? -1 : 1;
    try {
      await updateDoc(doc(db, 'reels', reel.id), {
        savesCount: Math.max(0, reel.savesCount + delta),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reels/${reel.id}`);
    }
    showToast(already ? 'Removed from Saved Videos' : 'Saved to your Profile', 'info');
  };

  const toggleSaveSound = async (soundTitle: string) => {
    const cleanTitle = clampString(soundTitle, 100);
    if (!cleanTitle) return;
    const currentSounds = privateUser.savedSounds || [];
    const already = currentSounds.includes(cleanTitle);
    const nextSounds = already
      ? currentSounds.filter((s) => s !== cleanTitle)
      : clampArray([...currentSounds, cleanTitle], 100);
    await updatePrivateData({ savedSounds: nextSounds });
    showToast(already ? 'Removed from Saved Sounds' : 'Sound saved to your collection', 'gold');
  };

  const reportReel = async (reelId: string, reason: string, details = '') => {
    if (!firebaseUser) return;
    const reportId = sanitizeId(`rep_${Date.now()}`);
    const cleanReason = clampString(reason, 80) || 'Inappropriate content';
    const cleanDetails = clampString(details, 300);
    const targetReel = dbReels.find((r) => r.id === reelId);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'reels', reelId, 'reports', reportId), {
        id: reportId,
        reelId,
        reporterId: currentUser.uid,
        reason: cleanReason,
        details: cleanDetails,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'moderation_reports', reportId), {
        id: reportId,
        reelId,
        reelCaption: clampString(targetReel?.caption || 'Reported Video', 200),
        authorId: clampString(targetReel?.authorId || '', 128),
        authorName: clampString(targetReel?.authorName || 'Creator', 60),
        reporterId: currentUser.uid,
        reporterName: clampString(currentUser.displayName || 'User', 60),
        reason: cleanReason,
        details: cleanDetails,
        status: 'open',
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      showToast('Report submitted. Thank you for keeping Angel Live safe.', 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `reels/${reelId}/reports/${reportId}`);
    }
  };

  const sendGiftToReel = async (reel: Reel, gift: StoreGiftItem): Promise<boolean> => {
    if (!currentUser.uid) {
      showToast('Please sign in to send gifts', 'error');
      return false;
    }
    if (isMyWalletFrozen && !isSuperAdmin) {
      showToast('Your wallet is currently frozen by Administration.', 'error');
      return false;
    }
    const price = Math.max(0, Math.round(Number(gift.price || 0)));
    const availableNow =
      inFlightGiftCountRef.current > 0 ? effectiveCoinsRef.current : privateUser.coins;
    if (availableNow < price) {
      showToast('Insufficient Gold Coins in your Wallet', 'error');
      return false;
    }

    if (inFlightGiftCountRef.current === 0) {
      effectiveCoinsRef.current = privateUser.coins;
    }
    inFlightGiftCountRef.current += 1;
    effectiveCoinsRef.current = Math.max(0, effectiveCoinsRef.current - price);
    const optimisticCoins = effectiveCoinsRef.current;
    setPrivateUser((prev) => ({ ...prev, coins: optimisticCoins }));

    let serverCoinsAfter = optimisticCoins;
    try {
      serverCoinsAfter = await runTransaction(db, async (tx) => {
        const userRef = doc(db, 'users', currentUser.uid);
        const snap = await tx.get(userRef);
        if (!snap.exists()) throw new Error('WALLET_NOT_FOUND');
        const serverCoins = Math.max(0, Number(snap.data().coins ?? 0));
        if (serverCoins < price) throw new Error('INSUFFICIENT_COINS');
        const nextCoins = serverCoins - price;
        tx.update(userRef, {
          coins: nextCoins,
          updatedAt: serverTimestamp(),
        });
        return nextCoins;
      });
    } catch (txErr) {
      inFlightGiftCountRef.current = Math.max(0, inFlightGiftCountRef.current - 1);
      effectiveCoinsRef.current += price;
      setPrivateUser((prev) => ({ ...prev, coins: effectiveCoinsRef.current }));
      if (txErr instanceof Error && txErr.message === 'INSUFFICIENT_COINS') {
        showToast('Insufficient Gold Coins in your Wallet', 'error');
        return false;
      }
      handleFirestoreError(txErr, OperationType.UPDATE, `users/${currentUser.uid}`);
      return false;
    }

    inFlightGiftCountRef.current = Math.max(0, inFlightGiftCountRef.current - 1);
    if (inFlightGiftCountRef.current === 0) {
      effectiveCoinsRef.current = serverCoinsAfter;
      setPrivateUser((prev) => ({ ...prev, coins: serverCoinsAfter }));
    }

    // Atomic server-side XP, Level, VIP & SVIP update for Reel / Video gifts
    const uid = sanitizeId(currentUser.uid);
    const pubRef = doc(db, 'public_profiles', uid);
    const localPrev = latestProfileRef.current;
    const optimisticXp = Math.max(0, Number(localPrev.xp || 0)) + price;
    const optimisticCharm = Math.max(0, Number(localPrev.charmPoints || 0)) + gift.charmValue;
    const optimisticLevel = Math.min(
      MAX_ANGEL_LEVEL,
      Math.max(Number(localPrev.level || 0), getLevelFromGiftedCoins(optimisticXp))
    );
    const optimisticVip = Math.max(
      Number(localPrev.vipLevel || 0),
      getUnlockedVipFromLevel(optimisticLevel)
    );
    const optimisticSvip = Math.max(
      Number(localPrev.superVipLevel || 0),
      getUnlockedSuperVipFromLevel(optimisticLevel)
    );

    let nextLevel = optimisticLevel;
    let nextVip = optimisticVip;
    let nextSvip = optimisticSvip;
    let nextGiftedCoins = optimisticXp;
    let nextCharmPoints = optimisticCharm;
    let didLevelUp = optimisticLevel > (localPrev.level || 0);
    let didVipUp = optimisticVip > (localPrev.vipLevel || 0);
    let didSvipUp = optimisticSvip > (localPrev.superVipLevel || 0);

    try {
      const txRes = await runTransaction(db, async (tx) => {
        const snap = await tx.get(pubRef);
        const data = (snap.exists() ? snap.data() : localPrev) as PublicProfile;
        const sXp = Math.max(0, Number(data.xp || 0));
        const sLvl = Math.max(0, Number(data.level || 0));
        const sVip = Math.max(0, Number(data.vipLevel || 0));
        const sSvip = Math.max(0, Number(data.superVipLevel || 0));
        const sCharm = Math.max(0, Number(data.charmPoints || 0));

        const nXp = sXp + price;
        const nCharm = sCharm + gift.charmValue;
        const nLvl = Math.min(MAX_ANGEL_LEVEL, Math.max(sLvl, getLevelFromGiftedCoins(nXp)));
        const nVip = Math.max(sVip, getUnlockedVipFromLevel(nLvl));
        const nSvip = Math.max(sSvip, getUnlockedSuperVipFromLevel(nLvl));

        tx.update(pubRef, {
          xp: nXp,
          charmPoints: nCharm,
          level: nLvl,
          vipLevel: nVip,
          superVipLevel: nSvip,
          updatedAt: serverTimestamp(),
        });

        return {
          xp: nXp,
          charmPoints: nCharm,
          level: nLvl,
          vipLevel: nVip,
          superVipLevel: nSvip,
          didLevelUp: nLvl > sLvl,
          didVipUp: nVip > sVip,
          didSvipUp: nSvip > sSvip,
        };
      });
      nextGiftedCoins = txRes.xp;
      nextCharmPoints = txRes.charmPoints;
      nextLevel = txRes.level;
      nextVip = txRes.vipLevel;
      nextSvip = txRes.superVipLevel;
      didLevelUp = txRes.didLevelUp;
      didVipUp = txRes.didVipUp;
      didSvipUp = txRes.didSvipUp;
    } catch (txErr) {
      console.warn('Reel gift level transaction retry via updateDoc:', txErr);
      try {
        await updateDoc(pubRef, {
          xp: increment(price),
          charmPoints: increment(gift.charmValue),
          level: optimisticLevel,
          vipLevel: optimisticVip,
          superVipLevel: optimisticSvip,
          updatedAt: serverTimestamp(),
        });
      } catch (fallbackErr) {
        console.error('Failed to persist reel gift level progress:', fallbackErr);
      }
    }

    latestProfileRef.current = {
      ...latestProfileRef.current,
      charmPoints: nextCharmPoints,
      xp: nextGiftedCoins,
      level: nextLevel,
      vipLevel: nextVip,
      superVipLevel: nextSvip,
    };
    setCurrentUser((prev) => ({
      ...prev,
      charmPoints: nextCharmPoints,
      xp: nextGiftedCoins,
      level: nextLevel,
      vipLevel: nextVip,
      superVipLevel: nextSvip,
    }));

    try {
      await updateDoc(doc(db, 'reels', reel.id), {
        giftsValue: increment(gift.charmValue),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reels/${reel.id}`);
    }

    // Record Reel Gift Earning & Spending Ledger independently
    try {
      if (reel.authorId) {
        const shareRate =
          appSettings.hostGiftSharePercent >= 10 && appSettings.hostGiftSharePercent <= 95
            ? appSettings.hostGiftSharePercent / 100
            : HOST_GIFT_SHARE_RATE;
        const hostShareDiamonds = Math.floor(price * shareRate);
        const appCutCoins = Math.max(0, price - hostShareDiamonds);
        const earningId = sanitizeId(
          `earn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
        );
        await setDoc(doc(db, 'gift_earnings', earningId), {
          id: earningId,
          senderId: currentUser.uid,
          recipientId: sanitizeId(reel.authorId),
          giftId: gift.id,
          giftName: gift.name,
          grossCoins: price,
          hostShareDiamonds,
          appCutCoins,
          sourceType: 'reel',
          sourceId: reel.id,
          claimed: false,
          createdAt: serverTimestamp(),
        });
        void createAppNotification({
          recipientUid: reel.authorId,
          type: 'gift',
          title: `Reel Gift: ${gift.name}!`,
          body: `${currentUser.displayName} sent ${gift.name} (+${hostShareDiamonds.toLocaleString()} Diamonds) on your video!`,
          targetId: reel.id,
          targetRoute: 'reel',
        });
      }
    } catch (earningErr) {
      console.error('Failed to record reel gift earning ledger:', earningErr);
    }

    if (didSvipUp) {
      showToast(`Super VIP ${nextSvip} Unlocked! Exclusive SVIP Frame & Entry Ribbon ready!`, 'gold');
    } else if (didVipUp) {
      showToast(`VIP ${nextVip} Unlocked! New VIP Frame & Special Room Entry ready!`, 'gold');
    } else if (didLevelUp) {
      const nextTier = getTierForLevel(nextLevel);
      showToast(
        `Sent ${gift.name} · Level Up to Lv.${nextLevel} (${nextTier.name} Tier)!`,
        'gold'
      );
    } else {
      showToast(`Sent ${gift.name} to ${reel.authorName}`, 'gold');
    }
    return true;
  };

  const incrementReelShare = async (reel: Reel) => {
    try {
      await updateDoc(doc(db, 'reels', reel.id), {
        sharesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reels/${reel.id}`);
    }
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/?reel=${reel.id}`);
    } catch {
      // Clipboard may be unavailable in sandboxed iframe
    }
    showToast('Reel link copied to share', 'info');
  };

  const startDirectChat = async (target: PublicProfile): Promise<ChatThread> => {
    const existing = dbChats.find(
      (c) =>
        c.type === 'direct' &&
        c.participantIds.includes(target.uid) &&
        c.participantIds.includes(currentUser.uid)
    );
    if (existing) return existing;

    const sorted = [currentUser.uid, target.uid].sort();
    const id = sanitizeId(`dm_${sorted[0].slice(0, 16)}_${sorted[1].slice(0, 16)}`);

    // Check if the direct chat thread already exists on Firestore before attempting create
    try {
      const existingSnap = await getDoc(doc(db, 'chats', id));
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as ChatThread;
        if (
          Array.isArray(existingData.participantIds) &&
          existingData.participantIds.includes(currentUser.uid)
        ) {
          return { ...existingData, id: existingData.id || id };
        }
      }
    } catch {
      // Proceed to create if existence check was unavailable
    }

    const newChat: ChatThread = {
      id,
      type: 'direct',
      title: clampString(target.displayName, 80),
      avatarUrl: toCompactAvatarUrl(target.avatarUrl),
      creatorId: currentUser.uid,
      participantIds: [currentUser.uid, target.uid],
      participantNames: [currentUser.displayName, target.displayName],
      adminIds: [currentUser.uid],
      kickedIds: [],
      lastMessageText: 'Started a direct conversation',
      lastSenderId: currentUser.uid,
      seenBy: [currentUser.uid],
    };

    try {
      await setDoc(doc(db, 'chats', id), {
        ...newChat,
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `chats/${id}`);
    }
    return newChat;
  };

  const shareProfileToInbox = async (params: {
    sharedProfile: PublicProfile;
    targetChat?: ChatThread;
    targetUser?: PublicProfile;
  }): Promise<boolean> => {
    if (!firebaseUser) return false;
    let chat = params.targetChat;
    if (!chat && params.targetUser) {
      chat = await startDirectChat(params.targetUser);
    }
    if (!chat) return false;

    const { sharedProfile } = params;
    const shareUrl = `${window.location.origin}/?profile=${encodeURIComponent(sharedProfile.uid)}`;
    const msgId = sanitizeId(`pmsg_${Date.now()}_${Math.floor(Math.random() * 999)}`);
    const bioPreview = sharedProfile.bio ? ` — ${clampString(sharedProfile.bio, 80)}` : '';
    const text = clampString(
      `Profile: ${sharedProfile.displayName} (@${sharedProfile.username || 'angel'} · ID ${sharedProfile.angelId})${bioPreview}`,
      1000
    );

    try {
      await setDoc(doc(db, 'chats', chat.id, 'messages', msgId), {
        id: msgId,
        chatId: chat.id,
        senderId: currentUser.uid,
        senderName: clampString(currentUser.displayName, 60) || 'Angel User',
        senderAvatar: toCompactAvatarUrl(currentUser.avatarUrl),
        type: 'link',
        text,
        mediaUrl: '',
        voiceDuration: 0,
        linkUrl: clampString(shareUrl, 500),
        replyToId: '',
        replyToSender: '',
        replyToText: '',
        mentions: [],
        edited: false,
        deleted: false,
        seenBy: [currentUser.uid],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'chats', chat.id), {
        lastMessageText: clampString(`Shared profile: ${sharedProfile.displayName}`, 200),
        lastSenderId: currentUser.uid,
        seenBy: [currentUser.uid],
        lastMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(`Profile shared to ${chat.title}`, 'gold');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `chats/${chat.id}/messages/${msgId}`);
      return false;
    }
  };

  const createGroupChat = async (title: string, members: PublicProfile[]): Promise<ChatThread> => {
    const id = sanitizeId(`grp_${Date.now()}`);
    const uniqueIds = Array.from(new Set([currentUser.uid, ...members.map((m) => m.uid)])).slice(
      0,
      25
    );
    const uniqueNames = uniqueIds.map(
      (uid) =>
        allUsers.find((u) => u.uid === uid)?.displayName ||
        (uid === currentUser.uid ? currentUser.displayName : 'Member')
    );

    const newGroup: ChatThread = {
      id,
      type: 'group',
      title: clampString(title, 80) || 'Angel VIP Group',
      avatarUrl: ASSETS.partyLounge,
      creatorId: currentUser.uid,
      participantIds: uniqueIds,
      participantNames: uniqueNames,
      adminIds: [currentUser.uid],
      kickedIds: [],
      lastMessageText: `${currentUser.displayName} created group "${clampString(title, 40)}"`,
    };

    try {
      await setDoc(doc(db, 'chats', id), {
        ...newGroup,
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `chats/${id}`);
    }
    showToast(`Group "${newGroup.title}" created`, 'gold');
    return newGroup;
  };

  const kickGroupMember = async (chat: ChatThread, targetUid: string) => {
    if (chat.type !== 'group') return;
    const nextParticipants = chat.participantIds.filter((id) => id !== targetUid);
    const targetIdx = chat.participantIds.indexOf(targetUid);
    const targetName = chat.participantNames[targetIdx] || 'Member';
    const nextNames = chat.participantNames.filter((_, i) => i !== targetIdx);
    const nextKicked = clampArray(Array.from(new Set([...chat.kickedIds, targetUid])), 50);

    try {
      await updateDoc(doc(db, 'chats', chat.id), {
        participantIds: nextParticipants,
        participantNames: nextNames,
        kickedIds: nextKicked,
        lastMessageText: `${targetName} was removed from the group`,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `chats/${chat.id}`);
    }
    showToast(`${targetName} kicked from ${chat.title}`, 'info');
  };

  const deleteChatThread = async (chat: ChatThread) => {
    try {
      const msgsSnap = await getDocs(
        query(collection(db, 'chats', chat.id, 'messages'), limit(100))
      );
      const batch = writeBatch(db);
      msgsSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      await deleteDoc(doc(db, 'chats', chat.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `chats/${chat.id}`);
    }
    showToast('Chat deleted', 'info');
  };

  const clearChatMessages = async (chat: ChatThread) => {
    try {
      const msgsSnap = await getDocs(
        query(collection(db, 'chats', chat.id, 'messages'), limit(100))
      );
      const batch = writeBatch(db);
      msgsSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      await updateDoc(doc(db, 'chats', chat.id), {
        lastMessageText: 'Chat history cleared',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `chats/${chat.id}/messages`);
    }
    showToast('Chat history cleared', 'info');
  };

  const myHostAgency = useMemo(
    () => dbAgencies.find((a) => a.ownerId === currentUser.uid) || null,
    [dbAgencies, currentUser.uid]
  );

  const myCoinSellerAgency = useMemo(
    () => dbCoinSellers.find((s) => s.ownerUid === currentUser.uid) || null,
    [dbCoinSellers, currentUser.uid]
  );

  return (
    <AngelLiveContext.Provider
      value={{
        authReady,
        profileLoaded,
        firebaseUser,
        currentUser,
        privateUser,
        allUsers,
        agencies: dbAgencies,
        coinSellers: dbCoinSellers,
        myHostAgency,
        myCoinSellerAgency,
        rooms: activeLiveRooms,
        reels: dbReels,
        privateReels,
        chats: dbChats,
        cpRequests,
        incomingCpRequests,
        outgoingCpRequests,
        savedAccounts,
        activeAccountSlot: activeSlotIndex,
        giftEarnings: dbGiftEarnings,
        withdrawals: dbWithdrawals,
        isSuperAdmin,
        myStaffRole,
        isDelegatedAdmin,
        hasAdminAccess,
        adminPermissions,
        isAngelAdmin,
        isAngelOfficial,
        isOfficialModerator,
        modPowers,
        hasAdminPerm,
        hasModPower,
        hasAnyModPower,
        moderatorIssueWarning,
        moderatorLiveBan24h,
        moderatorSuspendUser,
        moderatorBlockAccount,
        moderatorBanDevice,
        moderatorClearRoomChat,
        moderatorDeleteRoomMessage,
        notifications,
        unreadNotificationsCount,
        unreadChatsCount,
        activeBannerNotification,
        dismissBannerNotification,
        notifPermission,
        enableSystemNotifications,
        createAppNotification,
        markNotificationRead,
        markAllNotificationsRead,
        clearAllNotifications,
        deviceId,
        isDeviceBanned,
        deviceBanReason,
        appSettings,
        storeGifts,
        storeFrames,
        storeTags,
        myKycRequest,
        submitKycRequest,
        logAdminAction,
        connectionError,
        retryConnection,
        refreshAppData,
        toast,
        showToast,
        loginWithGoogle,
        registerWithEmail,
        loginWithEmail,
        completeGoogleOnboarding,
        updateAccountPassword,
        saveVoiceChangerSettings,
        logout,
        addAccountSlot,
        switchAccountSlot,
        removeAccountSlot,
        requestAccountDeletion,
        sendAccountRecoveryCode,
        verifyAndRecoverAccount,
        finalizeExpiredDeletion,
        updateMyProfile,
        updatePrivateContact,
        toggleFollow,
        toggleBlock,
        purchaseFrame,
        equipVipOrSvipFrame,
        purchaseTag,
        purchaseGift,
        buyCoinPackage,
        exchangeDiamondsToCoins,
        requestDiamondWithdrawal,
        claimAchievement,
        joinAgency,
        createAgency,
        setCpPartner,
        sendCpRequest,
        acceptCpRequest,
        rejectCpRequest,
        cancelCpRequest,
        breakCpBond,
        recordCpInboxMessage,
        createLiveRoom,
        updateRoomCover,
        endLiveRoom,
        scheduleHostRoomAutoClose,
        cancelHostRoomAutoClose,
        setActiveOpenRoomId,
        clearStuckPartyRooms,
        sendGiftInRoom,
        togglePartySeat,
        requestPartySeat,
        cancelPartySeatRequest,
        toggleMySeatMic,
        toggleMuteAllPartyGuests,
        sessionCoverMap,
        publishReel,
        toggleReelVisibility,
        sessionMediaMap,
        toggleLikeReel,
        toggleSaveReel,
        toggleSaveSound,
        reportReel,
        getFollowStatus,
        sendGiftToReel,
        incrementReelShare,
        startDirectChat,
        shareProfileToInbox,
        createGroupChat,
        kickGroupMember,
        deleteChatThread,
        clearChatMessages,
      }}
    >
      {children}
    </AngelLiveContext.Provider>
  );
};

export function useAngelLive(): AngelLiveContextValue {
  const ctx = useContext(AngelLiveContext);
  if (!ctx) throw new Error('useAngelLive must be used inside AngelLiveProvider');
  return ctx;
}
