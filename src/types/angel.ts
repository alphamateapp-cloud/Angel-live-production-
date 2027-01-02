export type AppTab = 'home' | 'party' | 'live' | 'store' | 'chat' | 'profile';

export type RoomType = 'solo' | 'pk' | 'party';

export interface PublicProfile {
  uid: string;
  displayName: string;
  username: string;
  angelId: string;
  avatarUrl: string;
  coverPhotoUrl?: string;
  bio: string;
  age?: number;
  country: string;
  visibility: 'public';
  onboardingCompleted: boolean;
  termsAccepted: boolean;
  level: number;
  xp: number;
  vipLevel: number;
  superVipLevel?: number;
  blueTick?: boolean;
  blueTickRevoked?: boolean;
  activeFrameId: string;
  activeTagId: string;
  badges: string[];
  agencyId: string;
  agencyName: string;
  cpPartnerId: string;
  cpPartnerName: string;
  cpPartnerAvatar: string;
  cpLevel: number;
  cpBondType?: 'couple' | 'bestie' | '';
  cpBondId?: string;
  cpMessagesCount?: number;
  followersCount: number;
  followingCount: number;
  charmPoints: number;
  followingIds: string[];
  blockedIds: string[];
  accountStatus?: 'active' | 'suspended' | 'banned' | 'deactivated' | 'deleted';
  statusReason?: string;
  suspendedUntil?: string;
  deletionScheduledFor?: string;
  walletFrozen?: boolean;
  kycStatus?: 'unverified' | 'pending' | 'verified' | 'rejected';
  deviceId?: string;
  isOfficialModerator?: boolean;
  isAngelOfficial?: boolean;
  isAngelAdmin?: boolean;
  liveBanUntil?: string;
  liveBanReason?: string;
  warningsCount?: number;
  lastWarningReason?: string;
  lastWarningAt?: string;
  voiceChangerEnabled?: boolean;
  voiceChangerPreset?: 'off' | 'sweet_girl' | 'honey_soft' | 'radio_rj' | 'deep_velvet' | 'natural_persona';
  voiceChangerPitchOffset?: number;
  voiceChangerWarmth?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type StaffRoleType =
  | 'admin'
  | 'official'
  | 'moderator'
  | 'admin_moderator'
  | 'official_moderator'
  | 'admin_official';

export interface StaffRoleRecord {
  uid: string;
  displayName: string;
  angelId: string;
  email: string;
  avatarUrl?: string;
  role: StaffRoleType;
  permissions: string[];
  modPowers?: string[];
  isAngelAdmin?: boolean;
  isAngelOfficial?: boolean;
  isOfficialModerator?: boolean;
  assignedBy: string;
  assignedByEmail: string;
  note?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PrivateUser {
  uid: string;
  email: string;
  phoneNumber?: string;
  coins: number;
  diamonds: number;
  ownedFrames: string[];
  ownedTags: string[];
  ownedGifts: string[];
  claimedAchievements: string[];
  likedReelIds: string[];
  savedReelIds: string[];
  savedSounds: string[];
  walletFrozen?: boolean;
  deviceId?: string;
  deletionStatus?: 'none' | 'pending_deletion' | 'permanently_deleted';
  deletionRequestedAt?: string;
  deletionScheduledFor?: string;
  recoveryCodeHash?: string;
  recoveryCodeExpiresAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const CP_COST_BESTIE = 50_000;
export const CP_COST_COUPLE = 100_000;

export interface CpRequest {
  id: string;
  fromUid: string;
  fromName: string;
  fromAvatar: string;
  toUid: string;
  toName: string;
  toAvatar: string;
  bondType: 'couple' | 'bestie';
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'broken';
  messagesCount: number;
  cpLevel: number;
  costCoins?: number;
  refunded?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PortalAccountStatus = 'active' | 'frozen' | 'suspended';

export interface Agency {
  id: string;
  name: string;
  tagline: string;
  ownerId: string;
  ownerName: string;
  bannerUrl: string;
  visibility: 'public';
  membersCount: number;
  monthlyCharm: number;
  status?: PortalAccountStatus;
  statusReason?: string;
  whatsappNumber?: string;
  agencyCode?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgencyApplication {
  id: string;
  type: 'host_agency' | 'coin_seller';
  applicantUid: string;
  applicantName: string;
  applicantAngelId: string;
  applicantAvatar: string;
  agencyName: string;
  tagline: string;
  whatsappNumber: string;
  experienceNote: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  reviewedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HostJoinRequest {
  id: string;
  agencyId: string;
  agencyName: string;
  agencyOwnerId: string;
  hostUid: string;
  hostName: string;
  hostAngelId: string;
  hostAvatar: string;
  hostLevel: number;
  whatsappNumber: string;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HostTarget {
  id: string;
  agencyId: string;
  agencyName: string;
  agencyOwnerId: string;
  hostUid: string;
  hostName: string;
  hostAngelId: string;
  periodLabel: string;
  targetDiamonds: number;
  targetLiveHours: number;
  achievedDiamonds: number;
  achievedLiveHours: number;
  baselineCharm: number;
  note: string;
  status: 'active' | 'completed' | 'missed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CoinSellerAgency {
  id: string;
  ownerUid: string;
  ownerName: string;
  ownerAngelId: string;
  ownerAvatar: string;
  agencyName: string;
  whatsappNumber: string;
  status: PortalAccountStatus;
  statusReason: string;
  coinBalance: number;
  totalAllocated: number;
  totalDistributed: number;
  activationRequiredCoins: number;
  activated: boolean;
  activatedAt?: string;
  pinHash: string;
  pinSet: boolean;
  visibility: 'public';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CoinSellerTransaction {
  id: string;
  type: 'allocation' | 'deduction' | 'transfer';
  sellerId: string;
  sellerOwnerUid: string;
  sellerName: string;
  recipientUid: string;
  recipientName: string;
  recipientAngelId: string;
  amount: number;
  balanceAfter: number;
  note: string;
  claimed: boolean;
  performedBy: string;
  createdAt?: unknown;
}

export interface RoomSeat {
  seatIndex: number;
  uid: string;
  displayName: string;
  avatarUrl: string;
  vipLevel: number;
  isMuted: boolean;
  giftsReceived?: number;
}

export interface RoomContributor {
  uid: string;
  displayName: string;
  avatarUrl: string;
  totalCoins: number;
}

export const VIP_SEAT_INDEX = 17;

export interface RoomSeatInvite {
  uid: string;
  displayName: string;
  avatarUrl?: string;
  seatIndex: number; // 0 = next open guest seat, 1..16 = specific guest seat, 17 = Top VIP seat
  invitedAt: string;
}

export interface RoomSeatRequest {
  uid: string;
  displayName: string;
  avatarUrl?: string;
  preferredSeatIndex?: number; // 1..16 or 0 (any open seat)
  requestedAt: string;
}

export interface LiveRoom {
  id: string;
  title: string;
  type: RoomType;
  hostId: string;
  hostName: string;
  hostAvatar: string;
  hostLevel: number;
  coverUrl: string;
  agencyName: string;
  status: 'live' | 'ended';
  viewerCount: number;
  pkChallengerId: string;
  pkChallengerName: string;
  pkChallengerAvatar: string;
  pkHostScore: number;
  pkChallengerScore: number;
  seats: RoomSeat[];
  seatCapacity?: 8 | 16;
  contributors?: RoomContributor[];
  vipSeatAssigneeUid?: string;
  vipSeatAssigneeName?: string;
  seatInvites?: RoomSeatInvite[];
  seatRequests?: RoomSeatRequest[];
  lockedSeatIndices?: number[];
  isPrivate?: boolean;
  pinCode?: string;
  kickedUids?: string[];
  blockedUids?: string[];
  seatsLocked?: boolean;
  chatLocked?: boolean;
  roomNotice?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoomMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderVip: number;
  senderSuperVip?: number;
  senderLevel?: number;
  senderAvatar?: string;
  senderBlueTick?: boolean;
  senderIsModerator?: boolean;
  senderIsOfficial?: boolean;
  senderIsAdmin?: boolean;
  entryType?: '' | 'normal' | 'vip' | 'svip' | 'left';
  edited?: boolean;
  text: string;
  giftId: string;
  giftName: string;
  createdAt?: unknown;
}

export interface RoomSfuTrack {
  id: string;
  roomId: string;
  uid: string;
  displayName: string;
  sfuSessionId: string;
  audioTrackName: string;
  videoTrackName: string;
  isMuted: boolean;
  updatedAt?: unknown;
}

export interface RoomViewer {
  id: string;
  roomId: string;
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  level: number;
  vipLevel: number;
  superVipLevel: number;
  blueTick: boolean;
  isOfficialModerator?: boolean;
  updatedAt?: unknown;
}

export interface Reel {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorVip: number;
  visibility: 'public' | 'private';
  caption: string;
  tags: string[];
  musicTitle: string;
  mediaUrl: string;
  mediaType: 'video' | 'image';
  likesCount: number;
  commentsCount: number;
  savesCount: number;
  sharesCount: number;
  giftsValue: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReelComment {
  id: string;
  reelId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt?: unknown;
}

export interface ReelReport {
  id: string;
  reelId: string;
  reporterId: string;
  reason: string;
  details: string;
  createdAt?: unknown;
}

export interface ChatThread {
  id: string;
  type: 'direct' | 'group';
  title: string;
  avatarUrl: string;
  creatorId: string;
  participantIds: string[];
  participantNames: string[];
  adminIds: string[];
  kickedIds: string[];
  lastMessageText: string;
  lastSenderId?: string;
  seenBy?: string[];
  lastMessageAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  type: 'text' | 'voice' | 'photo' | 'link' | 'system';
  text: string;
  mediaUrl: string;
  voiceDuration: number;
  linkUrl: string;
  replyToId: string;
  replyToSender: string;
  replyToText: string;
  mentions: string[];
  seenBy?: string[];
  edited: boolean;
  deleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AppNotificationType =
  | 'chat'
  | 'follow'
  | 'like'
  | 'reel_like'
  | 'comment'
  | 'reel_comment'
  | 'gift'
  | 'live'
  | 'live_start'
  | 'seat_invite'
  | 'cp'
  | 'cp_request'
  | 'moderation'
  | 'warning'
  | 'system';

export interface AppNotification {
  id: string;
  recipientUid: string;
  senderUid: string;
  senderName: string;
  senderAvatar: string;
  type: AppNotificationType;
  title: string;
  body: string;
  targetId: string;
  targetRoute: 'chat' | 'room' | 'reel' | 'profile' | 'home' | 'system';
  read: boolean;
  createdAt?: unknown;
}

export interface StoreFrameItem {
  id: string;
  name: string;
  subtitle: string;
  price: number;
  vipRequired: number;
  gradient: string;
  accentColor: string;
  featherColor: string;
}

export type StreamEngineType = 'webrtc' | 'cloudflare_sfu';

export type GiftAnimationFormat =
  | 'none'
  | 'webm'
  | 'mp4'
  | 'mov'
  | 'webp'
  | 'svga'
  | 'gif'
  | 'png';

export type GiftDisplayMode = 'half_screen' | 'full_screen';
export type GiftLayerMode = 'above_seats' | 'behind_seats';
export type GiftBlendMode = 'normal' | 'screen';
export type GiftSection = 'custom' | 'events' | 'special' | 'cp' | 'lucky';
export type GiftDrawerTab = 'all' | GiftSection;
export type GiftEffectMode = 'stage' | 'flying_sticker';

export interface StoreGiftItem {
  id: string;
  name: string;
  subtitle: string;
  price: number;
  charmValue: number;
  category: 'romantic' | 'royal' | 'pk' | 'celestial';
  accentGradient: string;
  symbol: 'feather' | 'crown' | 'rose' | 'castle' | 'wings' | 'diamond';
  thumbnailUrl?: string;
  animationUrl?: string;
  animationFormat?: GiftAnimationFormat;
  animationDurationSec?: number;
  opacity?: number;
  edgeBlurPx?: number;
  displayMode?: GiftDisplayMode;
  layerMode?: GiftLayerMode;
  blendMode?: GiftBlendMode;
  partyHeightPercent?: number;
  liveHeightPercent?: number;
  giftSection?: GiftSection;
  giftEffectMode?: GiftEffectMode;
}

export interface StoreTagItem {
  id: string;
  name: string;
  subtitle: string;
  price: number;
  gradient: string;
  textColor: string;
}

export interface StoreAchievementItem {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
  badgeLabel: string;
  targetCount: number;
  metricKey: 'level' | 'following' | 'reels' | 'gifts' | 'cp' | 'agency';
}

export interface WalletCoinPackage {
  id: string;
  coins: number;
  pricePkr: number;
  badge?: string;
}

export interface GiftEarning {
  id: string;
  senderId: string;
  recipientId: string;
  giftId: string;
  giftName: string;
  grossCoins: number;
  hostShareDiamonds: number;
  appCutCoins: number;
  sourceType: 'room' | 'reel';
  sourceId: string;
  claimed: boolean;
  createdAt?: unknown;
}

export type WithdrawalMethod = 'easypaisa' | 'jazzcash' | 'bank';

export interface WithdrawalRequest {
  id: string;
  uid: string;
  displayName?: string;
  angelId?: string;
  method: WithdrawalMethod;
  diamonds: number;
  amountPkr: number;
  accountTitle: string;
  accountNumber: string;
  bankName: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type KycDocumentType = 'cnic' | 'passport' | 'driving_license';

export interface KycRequest {
  id: string;
  uid: string;
  displayName: string;
  angelId: string;
  email: string;
  fullName: string;
  documentType: KycDocumentType;
  documentNumber: string;
  country: string;
  idDocNote: string;
  status: 'pending' | 'verified' | 'rejected';
  rejectionReason: string;
  reviewedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BannedDevice {
  id: string;
  deviceId: string;
  targetUid: string;
  targetName: string;
  reason: string;
  bannedBy: string;
  createdAt?: unknown;
}

export interface AdminStoreItemOverride {
  id: string;
  itemType: 'gift' | 'frame' | 'tag';
  name: string;
  subtitle: string;
  price: number;
  charmValue: number;
  vipRequired: number;
  category: 'romantic' | 'royal' | 'pk' | 'celestial';
  symbol: 'feather' | 'crown' | 'rose' | 'castle' | 'wings' | 'diamond';
  gradient: string;
  enabled: boolean;
  deleted?: boolean;
  thumbnailUrl?: string;
  animationUrl?: string;
  animationFormat?: GiftAnimationFormat;
  animationDurationSec?: number;
  opacity?: number;
  edgeBlurPx?: number;
  displayMode?: GiftDisplayMode;
  layerMode?: GiftLayerMode;
  blendMode?: GiftBlendMode;
  partyHeightPercent?: number;
  liveHeightPercent?: number;
  giftSection?: GiftSection;
  giftEffectMode?: GiftEffectMode;
  updatedAt?: unknown;
}

export interface ModerationReport {
  id: string;
  reelId: string;
  reelCaption: string;
  authorId: string;
  authorName: string;
  reporterId: string;
  reporterName: string;
  reason: string;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt?: unknown;
}

export interface AppSettings {
  id: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  announcementBanner: string;
  coinPricePkrPer100k: number;
  hostGiftSharePercent: number;
  minWithdrawalDiamonds: number;
  requireKycForWithdrawal: boolean;
  allowNewSignups: boolean;
  allowLiveStreaming: boolean;
  allowPartyRooms: boolean;
  allowVideoUploads: boolean;
  liveStreamEngine?: StreamEngineType;
  partyStreamEngine?: StreamEngineType;
  latestWebVersion?: string;
  forceWebUpdate?: boolean;
  latestAndroidVersion?: string;
  latestAndroidVersionCode?: number;
  forceAndroidUpdate?: boolean;
  playStoreUrl?: string;
  updateReleaseNotes?: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface AdminAuditLog {
  id: string;
  adminEmail: string;
  action: string;
  targetId: string;
  details: string;
  createdAt?: unknown;
}
