import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  AudioWaveform,
  Award,
  Ban,
  Building2,
  CheckCircle2,
  Coins,
  Cpu,
  Crown,
  Diamond,
  Eye,
  EyeOff,
  FileBadge,
  Flag,
  Gift,
  KeyRound,
  LayoutDashboard,
  Menu,
  MicOff,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Snowflake,
  Sparkles,
  Trash2,
  Trophy,
  UserCog,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { clampArray, clampString, db, sanitizeId } from '../firebase';
import {
  APP_VERSION,
  APP_VERSION_CODE,
  DEFAULT_PLAY_STORE_URL,
  sanitizePlayStoreUrl,
} from '../config/appVersion';
import { useAngelLive } from '../context/AngelLiveContext';
import { STORE_FRAMES, STORE_GIFTS, STORE_TAGS } from '../data/angelCatalog';
import {
  canAccessAdminSection,
  getAccessibleAdminSections,
  type AdminSectionId,
} from '../data/adminPermissions';
import { AngelAvatar } from './AngelAvatar';
import { LevelBadge } from './LevelBadge';
import { SuperAdminUserEditor } from './SuperAdminUserEditor';
import { SuperAdminEngineSwitcher } from './SuperAdminEngineSwitcher';
import { SuperAdminGiftStudio } from './SuperAdminGiftStudio';
import { SuperAdminStaffManager } from './SuperAdminStaffManager';
import { SuperAdminAgencyCoinPortal } from './SuperAdminAgencyCoinPortal';
import { GiftThumbnail } from './GiftEffects';
import {
  BlueTickBadge,
  KycVerifiedBadge,
  StaffRoleBadges,
  VipRibbonBadge,
} from './VerificationBadges';
import { getLevelFromGiftedCoins, MAX_ANGEL_LEVEL } from '../data/levelSystem';
import {
  getEffectiveSuperVipLevel,
  getEffectiveVipLevel,
  getUnlockedSuperVipFromLevel,
  getUnlockedVipFromLevel,
  hasEffectiveBlueTick,
} from '../data/vipCharmSystem';
import type {
  AdminAuditLog,
  AdminStoreItemOverride,
  Agency,
  AppSettings,
  BannedDevice,
  KycRequest,
  LiveRoom,
  ModerationReport,
  PrivateUser,
  PublicProfile,
  Reel,
  StaffRoleRecord,
  WithdrawalRequest,
} from '../types/angel';

type AdminTab = AdminSectionId;

interface SuperAdminModalProps {
  open: boolean;
  onClose: () => void;
}

const SECTION_ICON_MAP: Record<AdminSectionId, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  users: Users,
  voice_changer: AudioWaveform,
  admin_access: KeyRound,
  officials: Award,
  moderators: ShieldCheck,
  rooms: Radio,
  rtc: Cpu,
  levels: Sparkles,
  store: ShoppingBag,
  agencies: Building2,
  coin_sellers: Coins,
  withdrawals: Wallet,
  kyc: FileBadge,
  moderation: Flag,
  devices: Smartphone,
  settings: Settings,
};

const MENU_GROUPS: { id: 'core' | 'operations' | 'systems' | 'finance' | 'security'; label: string }[] = [
  { id: 'core', label: 'Core & Access' },
  { id: 'operations', label: 'Live & Operations' },
  { id: 'systems', label: 'Engines & Level System' },
  { id: 'finance', label: 'Finance & Verification' },
  { id: 'security', label: 'Moderation & Security' },
];

export const SuperAdminModal: React.FC<SuperAdminModalProps> = ({ open, onClose }) => {
  const {
    isSuperAdmin,
    hasAdminAccess,
    adminPermissions,
    hasAdminPerm,
    firebaseUser,
    appSettings,
    showToast,
    logAdminAction,
  } = useAngelLive();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [menuDrawerOpen, setMenuDrawerOpen] = useState(false);

  // Live Admin Firestore Datasets (subscribed conditionally based on permissions)
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [privateUsers, setPrivateUsers] = useState<PrivateUser[]>([]);
  const [staffRoles, setStaffRoles] = useState<StaffRoleRecord[]>([]);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [reels, setReels] = useState<Reel[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [kycRequests, setKycRequests] = useState<KycRequest[]>([]);
  const [storeOverrides, setStoreOverrides] = useState<AdminStoreItemOverride[]>([]);
  const [bannedDevices, setBannedDevices] = useState<BannedDevice[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);

  // Users tab state
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<
    'all' | 'active' | 'suspended' | 'banned' | 'frozen' | 'kyc'
  >('all');
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [busyTickUid, setBusyTickUid] = useState<string | null>(null);
  const [busyVoiceUid, setBusyVoiceUid] = useState<string | null>(null);
  const [syncingLevels, setSyncingLevels] = useState(false);

  // Moderation tab state
  const [modSubTab, setModSubTab] = useState<'reports' | 'reels'>('reports');

  // Voice Changer Access tab state (Super Admin exclusive)
  const [voiceSearch, setVoiceSearch] = useState('');
  const [voiceFilter, setVoiceFilter] = useState<'all' | 'enabled'>('all');

  // Store & Gifts tab state
  const [storeSubTab, setStoreSubTab] = useState<'gift' | 'frame' | 'tag'>('gift');
  const [itemFormOpen, setItemFormOpen] = useState(false);
  const [editingGiftItem, setEditingGiftItem] = useState<AdminStoreItemOverride | null>(null);
  const [editItemId, setEditItemId] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemSubtitle, setItemSubtitle] = useState('');
  const [itemPrice, setItemPrice] = useState(500);
  const [itemCharm, setItemCharm] = useState(500);
  const [itemVip, setItemVip] = useState(0);
  const [itemCategory, setItemCategory] = useState<'romantic' | 'royal' | 'pk' | 'celestial'>(
    'royal'
  );
  const [itemSymbol, setItemSymbol] = useState<
    'feather' | 'crown' | 'rose' | 'castle' | 'wings' | 'diamond'
  >('crown');
  const [itemGradient, setItemGradient] = useState('from-[#F5C451] to-[#A855F7]');
  const [itemEnabled, setItemEnabled] = useState(true);
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(null);

  // Withdrawals & KYC filter state
  const [wdFilter, setWdFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [kycFilter, setKycFilter] = useState<'pending' | 'verified' | 'rejected' | 'all'>(
    'pending'
  );
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});

  // App Settings form state
  const [settingsDraft, setSettingsDraft] = useState<AppSettings>(appSettings);
  const [savingSettings, setSavingSettings] = useState(false);

  // Global "Set to Zero" reset center state
  const [zeroLevels, setZeroLevels] = useState(true);
  const [zeroVip, setZeroVip] = useState(true);
  const [zeroCoins, setZeroCoins] = useState(true);
  const [zeroEarnings, setZeroEarnings] = useState(true);
  const [zeroRankings, setZeroRankings] = useState(true);
  const [zeroConfirmOpen, setZeroConfirmOpen] = useState(false);
  const [zeroConfirmInput, setZeroConfirmInput] = useState('');
  const [zeroRunning, setZeroRunning] = useState(false);
  const [zeroStatusText, setZeroStatusText] = useState('');

  // Manual Device Ban form state
  const [manualDeviceId, setManualDeviceId] = useState('');
  const [manualDeviceReason, setManualDeviceReason] = useState('');

  useEffect(() => {
    setSettingsDraft(appSettings);
  }, [appSettings]);

  const accessibleSections = useMemo(
    () => getAccessibleAdminSections(isSuperAdmin, adminPermissions),
    [isSuperAdmin, adminPermissions]
  );

  // Reset active section to Dashboard if a Sub-Admin's permissions change while open
  useEffect(() => {
    if (!canAccessAdminSection(isSuperAdmin, adminPermissions, tab)) {
      setTab('overview');
    }
  }, [isSuperAdmin, adminPermissions, tab]);

  const adminPermKey = useMemo(
    () => (isSuperAdmin ? '__super__' : [...adminPermissions].sort().join(',')),
    [isSuperAdmin, adminPermissions]
  );

  // Attach live listeners ONLY when open && hasAdminAccess (and strictly scoped to permitted collections)
  useEffect(() => {
    if (!open || !hasAdminAccess) return;
    const permSet = new Set(adminPermKey === '__super__' ? [] : adminPermKey.split(',').filter(Boolean));
    const canPerm = (perm: string) => isSuperAdmin || permSet.has(perm);

    const ignoreErr = () => {};
    const unsubs: Array<() => void> = [
      onSnapshot(
        query(collection(db, 'public_profiles'), limit(200)),
        (snap) => setProfiles(snap.docs.map((d) => d.data() as PublicProfile)),
        ignoreErr
      ),
      onSnapshot(
        query(collection(db, 'staff_roles'), limit(100)),
        (snap) => setStaffRoles(snap.docs.map((d) => d.data() as StaffRoleRecord)),
        ignoreErr
      ),
      onSnapshot(
        query(collection(db, 'agencies'), limit(100)),
        (snap) => setAgencies(snap.docs.map((d) => d.data() as Agency)),
        ignoreErr
      ),
      onSnapshot(
        query(collection(db, 'rooms'), limit(100)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as LiveRoom);
          list.sort((a, b) => (a.status === 'live' ? -1 : 1) - (b.status === 'live' ? -1 : 1));
          setRooms(list);
        },
        ignoreErr
      ),
      onSnapshot(
        query(collection(db, 'reels'), limit(120)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as Reel);
          list.sort((a, b) => b.id.localeCompare(a.id));
          setReels(list);
        },
        ignoreErr
      ),
      onSnapshot(
        query(collection(db, 'admin_store_items'), limit(200)),
        (snap) => setStoreOverrides(snap.docs.map((d) => d.data() as AdminStoreItemOverride)),
        ignoreErr
      ),
      onSnapshot(
        query(collection(db, 'admin_audit_logs'), limit(40)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as AdminAuditLog);
          list.sort((a, b) => b.id.localeCompare(a.id));
          setAuditLogs(list);
        },
        ignoreErr
      ),
    ];

    if (
      canPerm('users.view') ||
      canPerm('users.wallet') ||
      canPerm('users.edit') ||
      canPerm('users.ban') ||
      canPerm('levels.reset') ||
      canPerm('withdrawals.process') ||
      canPerm('moderators.view') ||
      canPerm('moderators.assign')
    ) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(200)),
          (snap) => setPrivateUsers(snap.docs.map((d) => d.data() as PrivateUser)),
          ignoreErr
        )
      );
    }

    if (canPerm('moderation.reports')) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'moderation_reports'), limit(100)),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as ModerationReport);
            list.sort((a, b) => b.id.localeCompare(a.id));
            setReports(list);
          },
          ignoreErr
        )
      );
    }

    if (canPerm('withdrawals.view') || canPerm('withdrawals.process')) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'withdrawal_requests'), limit(150)),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as WithdrawalRequest);
            list.sort((a, b) => b.id.localeCompare(a.id));
            setWithdrawals(list);
          },
          ignoreErr
        )
      );
    }

    if (canPerm('kyc.view') || canPerm('kyc.review')) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'kyc_requests'), limit(150)),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as KycRequest);
            list.sort((a, b) => b.id.localeCompare(a.id));
            setKycRequests(list);
          },
          ignoreErr
        )
      );
    }

    if (canPerm('devices.view') || canPerm('devices.manage')) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'banned_devices'), limit(100)),
          (snap) => setBannedDevices(snap.docs.map((d) => d.data() as BannedDevice)),
          ignoreErr
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [open, hasAdminAccess, isSuperAdmin, adminPermKey]);

  const privateMap = useMemo(() => {
    const map = new Map<string, PrivateUser>();
    privateUsers.forEach((p) => map.set(p.uid, p));
    return map;
  }, [privateUsers]);

  const bannedDeviceIds = useMemo(
    () => new Set(bannedDevices.map((d) => d.deviceId)),
    [bannedDevices]
  );

  const filteredProfiles = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return profiles.filter((u) => {
      const priv = privateMap.get(u.uid);
      if (userFilter === 'active' && (u.accountStatus || 'active') !== 'active') return false;
      if (userFilter === 'suspended' && u.accountStatus !== 'suspended') return false;
      if (userFilter === 'banned' && u.accountStatus !== 'banned') return false;
      if (userFilter === 'frozen' && !u.walletFrozen && !priv?.walletFrozen) return false;
      if (userFilter === 'kyc' && u.kycStatus !== 'verified') return false;

      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.angelId.toLowerCase().includes(q) ||
        (priv?.email || '').toLowerCase().includes(q) ||
        (u.deviceId || '').toLowerCase().includes(q)
      );
    });
  }, [profiles, privateMap, userSearch, userFilter]);

  const catalogItemsForAdmin = useMemo(() => {
    const ovMap = new Map(storeOverrides.map((o) => [o.id, o]));
    const items: (AdminStoreItemOverride & { isBuiltIn: boolean; hasOverride: boolean })[] = [];

    if (storeSubTab === 'gift') {
      STORE_GIFTS.forEach((g) => {
        const ov = ovMap.get(g.id);
        ovMap.delete(g.id);
        if (ov?.deleted) return;
        items.push({
          id: g.id,
          itemType: 'gift',
          name: ov?.name ?? g.name,
          subtitle: ov?.subtitle ?? g.subtitle,
          price: ov?.price ?? g.price,
          charmValue: ov?.charmValue ?? g.charmValue,
          vipRequired: ov?.vipRequired ?? 0,
          category: ov?.category ?? g.category,
          symbol: ov?.symbol ?? g.symbol,
          gradient: ov?.gradient ?? g.accentGradient,
          enabled: ov ? ov.enabled : true,
          thumbnailUrl: ov?.thumbnailUrl ?? '',
          animationUrl: ov?.animationUrl ?? '',
          animationFormat: ov?.animationFormat ?? 'none',
          animationDurationSec: ov?.animationDurationSec ?? 5,
          opacity: ov?.opacity ?? 0.88,
          edgeBlurPx: ov?.edgeBlurPx ?? 36,
          displayMode: ov?.displayMode ?? 'half_screen',
          layerMode: ov?.layerMode ?? 'above_seats',
          blendMode: ov?.blendMode ?? 'normal',
          partyHeightPercent: ov?.partyHeightPercent ?? 60,
          liveHeightPercent: ov?.liveHeightPercent ?? 50,
          isBuiltIn: true,
          hasOverride: Boolean(ov),
        });
      });
    } else if (storeSubTab === 'frame') {
      STORE_FRAMES.forEach((f) => {
        const ov = ovMap.get(f.id);
        ovMap.delete(f.id);
        if (ov?.deleted) return;
        items.push({
          id: f.id,
          itemType: 'frame',
          name: ov?.name ?? f.name,
          subtitle: ov?.subtitle ?? f.subtitle,
          price: ov?.price ?? f.price,
          charmValue: ov?.charmValue ?? 0,
          vipRequired: ov?.vipRequired ?? f.vipRequired,
          category: 'royal',
          symbol: 'crown',
          gradient: ov?.gradient ?? f.gradient,
          enabled: ov ? ov.enabled : true,
          isBuiltIn: true,
          hasOverride: Boolean(ov),
        });
      });
    } else {
      STORE_TAGS.forEach((t) => {
        const ov = ovMap.get(t.id);
        ovMap.delete(t.id);
        if (ov?.deleted) return;
        items.push({
          id: t.id,
          itemType: 'tag',
          name: ov?.name ?? t.name,
          subtitle: ov?.subtitle ?? t.subtitle,
          price: ov?.price ?? t.price,
          charmValue: 0,
          vipRequired: 0,
          category: 'royal',
          symbol: 'crown',
          gradient: ov?.gradient ?? t.gradient,
          enabled: ov ? ov.enabled : true,
          isBuiltIn: true,
          hasOverride: Boolean(ov),
        });
      });
    }

    ovMap.forEach((ov) => {
      if (ov.itemType === storeSubTab && !ov.deleted) {
        items.push({ ...ov, isBuiltIn: false, hasOverride: true });
      }
    });

    return items;
  }, [storeOverrides, storeSubTab]);

  if (!open || !hasAdminAccess) return null;

  const liveRoomsCount = rooms.filter((r) => r.status === 'live').length;
  const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending');
  const pendingWithdrawalsPkr = pendingWithdrawals.reduce((sum, w) => sum + (w.amountPkr || 0), 0);
  const pendingKycCount = kycRequests.filter((k) => k.status === 'pending').length;
  const openReportsCount = reports.filter((r) => r.status === 'open').length;
  const totalCoinsSupply = privateUsers.reduce((sum, u) => sum + (u.coins || 0), 0);
  const totalDiamondsSupply = privateUsers.reduce((sum, u) => sum + (u.diamonds || 0), 0);

  const editingProfile = editingUid ? profiles.find((p) => p.uid === editingUid) || null : null;
  const editingPrivate = editingUid ? privateMap.get(editingUid) || null : null;

  // --- Room Handlers ---
  const handleForceEndRoom = async (room: LiveRoom) => {
    try {
      await updateDoc(doc(db, 'rooms', room.id), {
        status: 'ended',
        updatedAt: serverTimestamp(),
      });
      await logAdminAction('END_ROOM', room.id, `Force-ended ${room.type} room "${room.title}"`);
      showToast(`Room "${room.title}" force-ended`, 'gold');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not end room', 'error');
    }
  };

  const handleDeleteRoom = async (room: LiveRoom) => {
    try {
      await deleteDoc(doc(db, 'rooms', room.id));
      await logAdminAction('DELETE_ROOM', room.id, `Deleted room "${room.title}"`);
      showToast(`Room "${room.title}" deleted`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete room', 'error');
    }
  };

  const handleMuteAllRoomGuests = async (room: LiveRoom) => {
    if (room.type !== 'party' || room.status !== 'live') return;
    const nextSeats = room.seats.map((s) => (s.seatIndex >= 1 ? { ...s, isMuted: true } : s));
    try {
      await updateDoc(doc(db, 'rooms', room.id), {
        seats: nextSeats,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction('MUTE_PARTY_GUESTS', room.id, `Muted all guests in "${room.title}"`);
      showToast('All guest mics muted', 'gold');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to mute guests', 'error');
    }
  };

  const handleClearPartyGuests = async (room: LiveRoom) => {
    if (room.type !== 'party' || room.status !== 'live') return;
    const hostOnly = room.seats.filter((s) => s.seatIndex === 0);
    try {
      await updateDoc(doc(db, 'rooms', room.id), {
        seats: hostOnly,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction('CLEAR_PARTY_SEATS', room.id, `Cleared guest seats in "${room.title}"`);
      showToast('Guest seats cleared', 'gold');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to clear seats', 'error');
    }
  };

  // --- Moderation Handlers ---
  const handleUpdateReportStatus = async (
    report: ModerationReport,
    status: 'resolved' | 'dismissed'
  ) => {
    try {
      await updateDoc(doc(db, 'moderation_reports', report.id), { status });
      await logAdminAction('MODERATION_REPORT', report.id, `Marked report ${status}`);
      showToast(`Report marked ${status}`, 'gold');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update report', 'error');
    }
  };

  const handleDeleteReelAdmin = async (reelId: string, caption: string) => {
    try {
      await deleteDoc(doc(db, 'reels', reelId));
      await logAdminAction('DELETE_REEL', reelId, `Deleted video: "${clampString(caption, 60)}"`);
      showToast('Video deleted permanently', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete video', 'error');
    }
  };

  const handleToggleReelVisAdmin = async (reel: Reel) => {
    const nextVis = reel.visibility === 'public' ? 'private' : 'public';
    try {
      await updateDoc(doc(db, 'reels', reel.id), {
        visibility: nextVis,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction('TOGGLE_REEL_VISIBILITY', reel.id, `Set video visibility to ${nextVis}`);
      showToast(`Video set to ${nextVis}`, 'gold');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update video', 'error');
    }
  };

  // --- Store & Gifts Handlers ---
  const openCreateItemForm = () => {
    if (storeSubTab === 'gift') {
      setEditingGiftItem(null);
      setItemFormOpen(true);
      return;
    }
    setEditItemId('');
    setItemName('');
    setItemSubtitle('');
    setItemPrice(1000);
    setItemCharm(0);
    setItemVip(storeSubTab === 'frame' ? 1 : 0);
    setItemCategory('royal');
    setItemSymbol('crown');
    setItemGradient('from-[#F5C451] to-[#A855F7]');
    setItemEnabled(true);
    setItemFormOpen(true);
  };

  const openEditItemForm = (item: AdminStoreItemOverride) => {
    if (item.itemType === 'gift') {
      setEditingGiftItem(item);
      setItemFormOpen(true);
      return;
    }
    setEditItemId(item.id);
    setItemName(item.name);
    setItemSubtitle(item.subtitle);
    setItemPrice(item.price);
    setItemCharm(item.charmValue);
    setItemVip(item.vipRequired);
    setItemCategory(item.category);
    setItemSymbol(item.symbol);
    setItemGradient(item.gradient);
    setItemEnabled(item.enabled);
    setItemFormOpen(true);
  };

  const handleSaveStoreItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = clampString(itemName, 60);
    if (!cleanName) return;
    const id = editItemId || sanitizeId(`${storeSubTab}_custom_${Date.now()}`);
    try {
      await setDoc(doc(db, 'admin_store_items', id), {
        id,
        itemType: storeSubTab,
        name: cleanName,
        subtitle: clampString(itemSubtitle, 140),
        price: Math.max(0, Math.min(100000000, Math.floor(Number(itemPrice) || 0))),
        charmValue: Math.max(0, Math.min(100000000, Math.floor(Number(itemCharm) || 0))),
        vipRequired: Math.max(0, Math.min(12, Math.floor(Number(itemVip) || 0))),
        category: itemCategory,
        symbol: itemSymbol,
        gradient: clampString(itemGradient, 120) || 'from-[#F5C451] to-[#A855F7]',
        enabled: itemEnabled,
        deleted: false,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(
        'SAVE_STORE_ITEM',
        id,
        `Saved ${storeSubTab} "${cleanName}" (${itemPrice} Coins, enabled: ${itemEnabled})`
      );
      setItemFormOpen(false);
      showToast(`Saved ${storeSubTab} "${cleanName}"`, 'gold');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save store item', 'error');
    }
  };

  const handleToggleStoreItemEnabled = async (item: AdminStoreItemOverride) => {
    try {
      const payload: Record<string, unknown> = {
        id: item.id,
        itemType: item.itemType,
        name: item.name,
        subtitle: item.subtitle,
        price: item.price,
        charmValue: item.charmValue,
        vipRequired: item.vipRequired,
        category: item.category,
        symbol: item.symbol,
        gradient: item.gradient,
        enabled: !item.enabled,
        deleted: false,
        updatedAt: serverTimestamp(),
      };
      if (item.itemType === 'gift') {
        if (item.thumbnailUrl) payload.thumbnailUrl = item.thumbnailUrl;
        if (item.animationUrl) payload.animationUrl = item.animationUrl;
        if (item.animationFormat) payload.animationFormat = item.animationFormat;
        if (item.animationDurationSec) payload.animationDurationSec = item.animationDurationSec;
        if (typeof item.opacity === 'number') payload.opacity = item.opacity;
        if (typeof item.edgeBlurPx === 'number') payload.edgeBlurPx = item.edgeBlurPx;
        if (item.displayMode) payload.displayMode = item.displayMode;
        if (item.layerMode) payload.layerMode = item.layerMode;
        if (item.blendMode) payload.blendMode = item.blendMode;
        if (typeof item.partyHeightPercent === 'number') {
          payload.partyHeightPercent = item.partyHeightPercent;
        }
        if (typeof item.liveHeightPercent === 'number') {
          payload.liveHeightPercent = item.liveHeightPercent;
        }
        if (item.giftSection) payload.giftSection = item.giftSection;
        if (item.giftEffectMode) payload.giftEffectMode = item.giftEffectMode;
      }
      await setDoc(doc(db, 'admin_store_items', item.id), payload);
      await logAdminAction(
        'TOGGLE_STORE_ITEM',
        item.id,
        `${!item.enabled ? 'Enabled' : 'Disabled'} ${item.name}`
      );
      showToast(`${item.name} ${!item.enabled ? 'enabled' : 'hidden'}`, 'gold');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update item', 'error');
    }
  };

  const handlePermanentDeleteStoreItem = async (
    item: AdminStoreItemOverride & { isBuiltIn?: boolean }
  ) => {
    const isBuiltInItem =
      Boolean(item.isBuiltIn) ||
      STORE_GIFTS.some((g) => g.id === item.id) ||
      STORE_FRAMES.some((f) => f.id === item.id) ||
      STORE_TAGS.some((t) => t.id === item.id);
    try {
      if (isBuiltInItem) {
        // Persist a permanent Firestore tombstone so this built-in item NEVER reappears after reloads or app updates
        await setDoc(doc(db, 'admin_store_items', item.id), {
          id: item.id,
          itemType: item.itemType,
          name: clampString(item.name || item.id, 60) || 'Deleted Item',
          subtitle: clampString(item.subtitle || '', 140),
          price: Math.max(0, Math.min(100000000, Math.floor(Number(item.price) || 0))),
          charmValue: Math.max(0, Math.min(100000000, Math.floor(Number(item.charmValue) || 0))),
          vipRequired: Math.max(0, Math.min(12, Math.floor(Number(item.vipRequired) || 0))),
          category: item.category || 'royal',
          symbol: item.symbol || 'crown',
          gradient: clampString(item.gradient || 'from-[#F5C451] to-[#A855F7]', 120),
          enabled: false,
          deleted: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        // Permanently delete custom admin-added item from Firestore
        await deleteDoc(doc(db, 'admin_store_items', item.id));
      }
      await logAdminAction(
        'DELETE_STORE_ITEM_PERMANENT',
        item.id,
        `Permanently deleted ${item.itemType} "${item.name}"`
      );
      setConfirmDeleteItemId(null);
      if (editingGiftItem?.id === item.id) {
        setItemFormOpen(false);
        setEditingGiftItem(null);
      }
      showToast(`"${item.name}" permanently deleted!`, 'gold');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete item', 'error');
    }
  };

  // --- Withdrawals Handlers ---
  const handleProcessWithdrawal = async (
    wd: WithdrawalRequest,
    decision: 'approved' | 'rejected'
  ) => {
    const note = clampString(
      rejectReasons[wd.id] ||
        (decision === 'approved' ? 'Paid by Super Admin' : 'Rejected & Diamonds refunded'),
      200
    );
    try {
      const batch = writeBatch(db);
      const uid = sanitizeId(wd.uid);
      batch.update(doc(db, 'withdrawal_requests', wd.id), {
        status: decision,
        adminNote: note,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', uid, 'withdrawals', wd.id), {
        status: decision,
        adminNote: note,
        updatedAt: serverTimestamp(),
      });
      if (decision === 'rejected') {
        batch.update(doc(db, 'users', uid), {
          diamonds: increment(wd.diamonds),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await logAdminAction(
        decision === 'approved' ? 'APPROVE_WITHDRAWAL' : 'REJECT_WITHDRAWAL',
        wd.id,
        `${decision.toUpperCase()} PKR ${wd.amountPkr.toLocaleString()} (${wd.diamonds.toLocaleString()} Diamonds) for ${wd.accountTitle}`
      );
      showToast(
        decision === 'approved'
          ? `Approved PKR ${wd.amountPkr.toLocaleString()} payout`
          : `Rejected & refunded ${wd.diamonds.toLocaleString()} Diamonds`,
        'gold'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to process withdrawal', 'error');
    }
  };

  // --- KYC Handlers ---
  const handleProcessKyc = async (kyc: KycRequest, decision: 'verified' | 'rejected') => {
    const reason =
      decision === 'rejected'
        ? clampString(
            rejectReasons[kyc.id] || 'Document details could not be verified. Please resubmit.',
            200
          )
        : '';
    const uid = sanitizeId(kyc.uid);
    const targetProf = profiles.find((p) => p.uid === uid);
    const nextBadges =
      decision === 'verified'
        ? clampArray(
            Array.from(new Set([...(targetProf?.badges || []), 'KYC Verified'])),
            10
          )
        : targetProf?.badges || [];

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'kyc_requests', kyc.id), {
        status: decision,
        rejectionReason: reason,
        reviewedBy: clampString(firebaseUser?.email || 'Super Admin', 160),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'public_profiles', uid), {
        kycStatus: decision,
        badges: nextBadges,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await logAdminAction(
        decision === 'verified' ? 'APPROVE_KYC' : 'REJECT_KYC',
        kyc.id,
        `${decision.toUpperCase()} KYC for ${kyc.fullName} (${kyc.documentType.toUpperCase()} ${kyc.documentNumber})`
      );
      showToast(
        decision === 'verified'
          ? `KYC Verified for ${kyc.fullName}`
          : `KYC Rejected for ${kyc.fullName}`,
        'gold'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to process KYC', 'error');
    }
  };

  // --- Global App Settings & Device Bans ---
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSettings) return;
    setSavingSettings(true);
    try {
      await setDoc(doc(db, 'app_settings', 'global'), {
        id: 'global',
        maintenanceMode: Boolean(settingsDraft.maintenanceMode),
        maintenanceMessage: clampString(settingsDraft.maintenanceMessage, 240),
        announcementBanner: clampString(settingsDraft.announcementBanner, 200),
        coinPricePkrPer100k: Math.max(
          100,
          Math.min(1000000, Math.floor(Number(settingsDraft.coinPricePkrPer100k) || 5000))
        ),
        hostGiftSharePercent: Math.max(
          10,
          Math.min(95, Math.floor(Number(settingsDraft.hostGiftSharePercent) || 60))
        ),
        minWithdrawalDiamonds: Math.max(
          100,
          Math.min(10000000, Math.floor(Number(settingsDraft.minWithdrawalDiamonds) || 10000))
        ),
        requireKycForWithdrawal: Boolean(settingsDraft.requireKycForWithdrawal),
        allowNewSignups: Boolean(settingsDraft.allowNewSignups),
        allowLiveStreaming: Boolean(settingsDraft.allowLiveStreaming),
        allowPartyRooms: Boolean(settingsDraft.allowPartyRooms),
        allowVideoUploads: Boolean(settingsDraft.allowVideoUploads),
        liveStreamEngine: settingsDraft.liveStreamEngine || 'webrtc',
        partyStreamEngine: settingsDraft.partyStreamEngine || 'webrtc',
        latestWebVersion: clampString(settingsDraft.latestWebVersion || APP_VERSION, 24),
        forceWebUpdate: Boolean(settingsDraft.forceWebUpdate),
        latestAndroidVersion: clampString(settingsDraft.latestAndroidVersion || APP_VERSION, 24),
        latestAndroidVersionCode: Math.max(
          1,
          Math.min(
            100000,
            Math.floor(Number(settingsDraft.latestAndroidVersionCode) || APP_VERSION_CODE)
          )
        ),
        forceAndroidUpdate: settingsDraft.forceAndroidUpdate !== false,
        playStoreUrl: clampString(
          sanitizePlayStoreUrl(settingsDraft.playStoreUrl || DEFAULT_PLAY_STORE_URL),
          300
        ),
        updateReleaseNotes: clampString(settingsDraft.updateReleaseNotes || '', 400),
        updatedBy: clampString(firebaseUser?.email || 'Super Admin', 160),
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(
        'UPDATE_APP_SETTINGS',
        'global',
        `Maintenance: ${settingsDraft.maintenanceMode}, Web v${settingsDraft.latestWebVersion || APP_VERSION}, Play v${settingsDraft.latestAndroidVersion || APP_VERSION} (#${Math.floor(Number(settingsDraft.latestAndroidVersionCode) || APP_VERSION_CODE)}), Engines: Party=${settingsDraft.partyStreamEngine || 'webrtc'}/Live=${settingsDraft.liveStreamEngine || 'webrtc'}`
      );
      showToast('Global App Settings saved & live!', 'gold');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save app settings', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleManualBanDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = clampString(manualDeviceId.replace(/[^a-zA-Z0-9_-]/g, ''), 64);
    if (cleanId.length < 4) {
      showToast('Enter a valid Device ID (min 4 characters).', 'error');
      return;
    }
    const cleanReason = clampString(manualDeviceReason, 200) || 'Banned by Super Admin';
    try {
      await setDoc(doc(db, 'banned_devices', cleanId), {
        id: cleanId,
        deviceId: cleanId,
        targetUid: '',
        targetName: 'Manual Entry',
        reason: cleanReason,
        bannedBy: clampString(firebaseUser?.email || 'Super Admin', 160),
        createdAt: serverTimestamp(),
      });
      await logAdminAction('BAN_DEVICE_MANUAL', cleanId, cleanReason);
      setManualDeviceId('');
      setManualDeviceReason('');
      showToast(`Device ${cleanId} banned`, 'error');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to ban device', 'error');
    }
  };

  const handleUnbanDevice = async (dev: BannedDevice) => {
    try {
      await deleteDoc(doc(db, 'banned_devices', dev.deviceId));
      await logAdminAction('UNBAN_DEVICE', dev.deviceId, `Unbanned device (${dev.targetName})`);
      showToast(`Unbanned device ${dev.deviceId}`, 'gold');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to unban device', 'error');
    }
  };

  const handleToggleUserBlueTick = async (u: PublicProfile) => {
    if (!isSuperAdmin && !hasAdminPerm('users.edit')) {
      showToast('You do not have permission to update Blue Tick status.', 'error');
      return;
    }
    const uid = sanitizeId(u.uid);
    if (busyTickUid === uid) return;
    const currentlyHas = hasEffectiveBlueTick(u);
    setBusyTickUid(uid);
    try {
      await updateDoc(doc(db, 'public_profiles', uid), {
        blueTick: !currentlyHas,
        blueTickRevoked: currentlyHas,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(
        currentlyHas ? 'REMOVE_BLUE_TICK' : 'GRANT_BLUE_TICK',
        uid,
        `${currentlyHas ? 'Removed' : 'Granted'} Blue Tick for ${u.displayName} (@${u.username})`
      ).catch(() => undefined);
      showToast(
        currentlyHas
          ? `Blue Tick removed from ${u.displayName}`
          : `Blue Tick granted to ${u.displayName}`,
        'gold'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update Blue Tick', 'error');
    } finally {
      setBusyTickUid(null);
    }
  };

  const handleToggleUserVoiceChanger = async (u: PublicProfile) => {
    if (!isSuperAdmin) {
      showToast('Only Super Admin can grant or revoke Voice Changer access.', 'error');
      return;
    }
    const uid = sanitizeId(u.uid);
    if (busyVoiceUid === uid) return;
    const currentlyEnabled = Boolean(u.voiceChangerEnabled);
    setBusyVoiceUid(uid);
    try {
      await updateDoc(doc(db, 'public_profiles', uid), {
        voiceChangerEnabled: !currentlyEnabled,
        ...(currentlyEnabled ? { voiceChangerPreset: 'off' } : {}),
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(
        currentlyEnabled ? 'REVOKE_VOICE_CHANGER' : 'GRANT_VOICE_CHANGER',
        uid,
        `${currentlyEnabled ? 'Revoked' : 'Granted'} Voice Changer Studio access for ${u.displayName} (@${u.username})`
      ).catch(() => undefined);
      showToast(
        currentlyEnabled
          ? `Voice Changer access removed from ${u.displayName}`
          : `Voice Changer access enabled for ${u.displayName}! They can now select & test voices in Settings.`,
        'gold'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to update Voice Changer access',
        'error'
      );
    } finally {
      setBusyVoiceUid(null);
    }
  };

  const handleGrantBlueTickToAllExisting = async () => {
    if (!isSuperAdmin && !hasAdminPerm('users.edit')) {
      showToast('You do not have permission to grant Blue Tick.', 'error');
      return;
    }
    const targets = profiles.filter((u) => !hasEffectiveBlueTick(u));
    if (targets.length === 0) {
      showToast('All current IDs already have the Blue Tick!', 'info');
      return;
    }
    let succeeded = 0;
    let failed = 0;
    try {
      const slice = targets.slice(0, 450);
      const results = await Promise.allSettled(
        slice.map((u) =>
          updateDoc(doc(db, 'public_profiles', sanitizeId(u.uid)), {
            blueTick: true,
            blueTickRevoked: false,
            updatedAt: serverTimestamp(),
          })
        )
      );
      results.forEach((r) => {
        if (r.status === 'fulfilled') succeeded += 1;
        else failed += 1;
      });
      if (succeeded > 0) {
        await logAdminAction(
          'BULK_GRANT_BLUE_TICK',
          'all_users',
          `Granted Blue Tick to ${succeeded} user IDs${failed > 0 ? ` (${failed} skipped)` : ''}`
        ).catch(() => undefined);
        showToast(
          `Blue Tick applied permanently to ${succeeded} IDs${failed > 0 ? ` (${failed} skipped)` : ''}!`,
          'gold'
        );
      } else {
        showToast('Could not apply Blue Tick to any IDs. Please check admin permissions.', 'error');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to apply Blue Tick to IDs', 'error');
    }
  };

  const handleSyncAllLevelsFromHistory = async () => {
    if (!isSuperAdmin && !hasAdminPerm('levels.edit') && !hasAdminPerm('levels.reset')) {
      showToast('You do not have permission to sync user levels.', 'error');
      return;
    }
    if (syncingLevels) return;
    setSyncingLevels(true);
    try {
      const [earningDocs, profileDocs] = await Promise.all([
        fetchAllDocsPaginated('gift_earnings'),
        fetchAllDocsPaginated('public_profiles'),
      ]);

      const spentByUid = new Map<string, number>();
      earningDocs.forEach((d) => {
        const data = d.data();
        const senderId = sanitizeId(String(data.senderId || ''));
        const gross = Math.max(0, Math.round(Number(data.grossCoins || 0)));
        if (senderId && gross > 0) {
          spentByUid.set(senderId, (spentByUid.get(senderId) || 0) + gross);
        }
      });

      const ops: Array<{ kind: 'update'; ref: DocumentReference; data: Record<string, unknown> }> = [];
      profileDocs.forEach((d) => {
        const p = d.data() as PublicProfile;
        const uid = sanitizeId(p.uid || d.id);
        const historySpent = spentByUid.get(uid) || 0;
        const currentXp = Math.max(0, Number(p.xp || 0));
        const currentLevel = Math.max(0, Number(p.level || 0));
        const currentVip = Math.max(0, Number(p.vipLevel || 0));
        const currentSvip = Math.max(0, Number(p.superVipLevel || 0));

        const nextXp = Math.max(currentXp, historySpent);
        const nextLevel = Math.min(
          MAX_ANGEL_LEVEL,
          Math.max(currentLevel, getLevelFromGiftedCoins(nextXp))
        );
        const nextVip = Math.max(currentVip, getUnlockedVipFromLevel(nextLevel));
        const nextSvip = Math.max(currentSvip, getUnlockedSuperVipFromLevel(nextLevel));

        if (
          nextXp > currentXp ||
          nextLevel > currentLevel ||
          nextVip > currentVip ||
          nextSvip > currentSvip
        ) {
          ops.push({
            kind: 'update',
            ref: d.ref,
            data: {
              xp: nextXp,
              level: nextLevel,
              vipLevel: nextVip,
              superVipLevel: nextSvip,
              updatedAt: serverTimestamp(),
            },
          });
        }
      });

      if (ops.length === 0) {
        showToast('All users are already synced with their coin gifting history.', 'info');
        return;
      }

      const { succeeded, failed } = await commitBatchOperations(ops);
      await logAdminAction(
        'SYNC_LEVELS_FROM_HISTORY',
        'all_users',
        `Synced Levels & XP from ${earningDocs.length} gift records for ${succeeded} users${failed > 0 ? ` (${failed} failed)` : ''}`
      ).catch(() => undefined);
      showToast(
        `Updated Levels & XP for ${succeeded} user${succeeded === 1 ? '' : 's'} from coin history!`,
        'gold'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to sync levels from history', 'error');
    } finally {
      setSyncingLevels(false);
    }
  };

  const hasAnyZeroTargetSelected =
    zeroLevels || zeroVip || zeroCoins || zeroEarnings || zeroRankings;

  const fetchAllDocsPaginated = async (
    collectionName: string
  ): Promise<QueryDocumentSnapshot<DocumentData>[]> => {
    const allDocs: QueryDocumentSnapshot<DocumentData>[] = [];
    let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
    const pageSize = 400;
    const maxPages = 50; // Safe upper guard (up to 20,000 docs)

    for (let page = 0; page < maxPages; page++) {
      const q: Query<DocumentData> = lastDoc
        ? query(
            collection(db, collectionName),
            orderBy(documentId()),
            startAfter(lastDoc),
            limit(pageSize)
          )
        : query(collection(db, collectionName), orderBy(documentId()), limit(pageSize));

      const snap: QuerySnapshot<DocumentData> = await getDocs(q);
      if (snap.empty) break;
      allDocs.push(...snap.docs);
      if (snap.docs.length < pageSize) break;
      lastDoc = snap.docs[snap.docs.length - 1];
    }
    return allDocs;
  };

  const commitBatchOperations = async (
    operations: Array<
      | { kind: 'update'; ref: DocumentReference; data: Record<string, unknown> }
      | { kind: 'delete'; ref: DocumentReference }
    >
  ): Promise<{ succeeded: number; failed: number }> => {
    let succeeded = 0;
    let failed = 0;
    const chunkSize = 350;

    for (let i = 0; i < operations.length; i += chunkSize) {
      const chunk = operations.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const op of chunk) {
        if (op.kind === 'update') {
          batch.update(op.ref, op.data);
        } else {
          batch.delete(op.ref);
        }
      }
      try {
        await batch.commit();
        succeeded += chunk.length;
      } catch {
        // Fallback per-doc commit so a single malformed legacy doc never blocks the full reset
        const results = await Promise.allSettled(
          chunk.map((op) =>
            op.kind === 'update' ? updateDoc(op.ref, op.data) : deleteDoc(op.ref)
          )
        );
        for (const r of results) {
          if (r.status === 'fulfilled') succeeded += 1;
          else failed += 1;
        }
      }
    }
    return { succeeded, failed };
  };

  const handleGlobalSetToZero = async () => {
    if (!hasAnyZeroTargetSelected || zeroRunning) return;
    if (zeroConfirmInput.trim().toUpperCase() !== 'ZERO') {
      showToast('Please type ZERO to confirm the global reset.', 'error');
      return;
    }

    setZeroRunning(true);
    let profilesReset = 0;
    let walletsReset = 0;
    let earningsCleared = 0;
    let agenciesReset = 0;
    let roomsReset = 0;
    let totalFailed = 0;

    try {
      // 1. Reset Public Profiles: Levels, XP, VIP, SVIP, Charm Ranking
      if (zeroLevels || zeroVip || zeroRankings) {
        setZeroStatusText('Scanning all user profiles (Levels, VIP, Charm Rankings)...');
        const profileDocs = await fetchAllDocsPaginated('public_profiles');
        const profileOps: Array<{
          kind: 'update';
          ref: DocumentReference;
          data: Record<string, unknown>;
        }> = [];

        for (const d of profileDocs) {
          const data = d.data();
          const patch: Record<string, unknown> = {};
          let needsUpdate = false;

          if (zeroLevels) {
            if ((Number(data.level) || 0) !== 0 || (Number(data.xp) || 0) !== 0) {
              needsUpdate = true;
            }
            patch.level = 0;
            patch.xp = 0;
          }
          if (zeroVip) {
            if ((Number(data.vipLevel) || 0) !== 0 || (Number(data.superVipLevel) || 0) !== 0) {
              needsUpdate = true;
            }
            patch.vipLevel = 0;
            patch.superVipLevel = 0;
          }
          if (zeroRankings) {
            if ((Number(data.charmPoints) || 0) !== 0) {
              needsUpdate = true;
            }
            patch.charmPoints = 0;
          }

          if (needsUpdate) {
            patch.updatedAt = serverTimestamp();
            profileOps.push({ kind: 'update', ref: d.ref, data: patch });
          }
        }

        if (profileOps.length > 0) {
          setZeroStatusText(`Resetting ${profileOps.length} user profiles to 0...`);
          const res = await commitBatchOperations(profileOps);
          profilesReset = res.succeeded;
          totalFailed += res.failed;
        }
      }

      // 2. Reset Private Wallets: Coins & Earnings (Diamonds)
      if (zeroCoins || zeroEarnings) {
        setZeroStatusText('Scanning all user wallets (Coins & Earnings)...');
        const userDocs = await fetchAllDocsPaginated('users');
        const walletOps: Array<{
          kind: 'update';
          ref: DocumentReference;
          data: Record<string, unknown>;
        }> = [];

        for (const d of userDocs) {
          const data = d.data();
          const patch: Record<string, unknown> = {};
          let needsUpdate = false;

          if (zeroCoins) {
            if ((Number(data.coins) || 0) !== 0) needsUpdate = true;
            patch.coins = 0;
          }
          if (zeroEarnings) {
            if ((Number(data.diamonds) || 0) !== 0) needsUpdate = true;
            patch.diamonds = 0;
          }

          if (needsUpdate) {
            patch.updatedAt = serverTimestamp();
            walletOps.push({ kind: 'update', ref: d.ref, data: patch });
          }
        }

        if (walletOps.length > 0) {
          setZeroStatusText(`Resetting ${walletOps.length} user wallets to 0...`);
          const res = await commitBatchOperations(walletOps);
          walletsReset = res.succeeded;
          totalFailed += res.failed;
        }
      }

      // 3. Clear Gift Earnings Ledger (prevents unclaimed earnings from re-crediting diamonds)
      if (zeroEarnings) {
        setZeroStatusText('Clearing gift earnings ledger & unclaimed balances...');
        const earningDocs = await fetchAllDocsPaginated('gift_earnings');
        if (earningDocs.length > 0) {
          const deleteOps = earningDocs.map((d) => ({
            kind: 'delete' as const,
            ref: d.ref,
          }));
          const res = await commitBatchOperations(deleteOps);
          earningsCleared = res.succeeded;
          totalFailed += res.failed;
        }
      }

      // 4. Reset Agency & Live Room Rankings (Agency Monthly Charm, Room Contributors & PK Scores)
      if (zeroRankings) {
        setZeroStatusText('Resetting agency & live room rankings to 0...');
        const agencyDocs = await fetchAllDocsPaginated('agencies');
        const agencyOps = agencyDocs
          .filter((d) => (Number(d.data().monthlyCharm) || 0) !== 0)
          .map((d) => ({
            kind: 'update' as const,
            ref: d.ref,
            data: {
              monthlyCharm: 0,
              updatedAt: serverTimestamp(),
            },
          }));

        if (agencyOps.length > 0) {
          const res = await commitBatchOperations(agencyOps);
          agenciesReset = res.succeeded;
          totalFailed += res.failed;
        }

        const liveRoomsSnap = await getDocs(
          query(collection(db, 'rooms'), where('status', '==', 'live'), limit(500))
        );
        const roomOps: Array<{
          kind: 'update';
          ref: DocumentReference;
          data: Record<string, unknown>;
        }> = [];

        for (const d of liveRoomsSnap.docs) {
          const data = d.data();
          if (data.type === 'party' && Array.isArray(data.contributors) && data.contributors.length > 0) {
            roomOps.push({
              kind: 'update',
              ref: d.ref,
              data: {
                contributors: [],
                updatedAt: serverTimestamp(),
              },
            });
          } else if (
            data.type === 'pk' &&
            ((Number(data.pkHostScore) || 0) !== 0 || (Number(data.pkChallengerScore) || 0) !== 0)
          ) {
            roomOps.push({
              kind: 'update',
              ref: d.ref,
              data: {
                pkHostScore: 0,
                pkChallengerScore: 0,
                updatedAt: serverTimestamp(),
              },
            });
          }
        }

        if (roomOps.length > 0) {
          const res = await commitBatchOperations(roomOps);
          roomsReset = res.succeeded;
          totalFailed += res.failed;
        }
      }

      const selectedLabels = [
        zeroLevels ? 'Levels & XP' : null,
        zeroVip ? 'VIP & SVIP' : null,
        zeroCoins ? 'Coins' : null,
        zeroEarnings ? 'Earnings & Diamonds' : null,
        zeroRankings ? 'Rankings' : null,
      ]
        .filter(Boolean)
        .join(', ');

      const summary = `Set to Zero [${selectedLabels}] · Profiles: ${profilesReset}, Wallets: ${walletsReset}, Earnings Cleared: ${earningsCleared}, Agencies: ${agenciesReset}, Live Rooms: ${roomsReset}`;
      await logAdminAction('GLOBAL_SET_TO_ZERO', 'all_users', summary);

      setZeroConfirmOpen(false);
      setZeroConfirmInput('');
      showToast(
        totalFailed > 0
          ? `Set to Zero completed (${profilesReset} profiles, ${walletsReset} wallets reset; ${totalFailed} skipped).`
          : `Set to Zero complete! ${profilesReset} profiles, ${walletsReset} wallets, ${agenciesReset} agencies reset to 0.`,
        'gold'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Global Set to Zero failed', 'error');
    } finally {
      setZeroRunning(false);
      setZeroStatusText('');
    }
  };

  const activeSectionMeta =
    accessibleSections.find((s) => s.id === tab) || accessibleSections[0];
  const moderatorsCount = profiles.filter((p) => p.isOfficialModerator).length;
  const officialsCount = profiles.filter((p) => p.isAngelOfficial).length;
  const voiceChangerUsersCount = profiles.filter((p) => Boolean(p.voiceChangerEnabled)).length;
  const subAdminsCount = staffRoles.filter(
    (s) =>
      s.isAngelAdmin ||
      s.role === 'admin' ||
      s.role === 'admin_moderator' ||
      s.role === 'admin_official'
  ).length;
  const topLevelUsers = [...profiles]
    .sort((a, b) => (b.level || 0) - (a.level || 0) || (b.xp || 0) - (a.xp || 0))
    .slice(0, 20);

  const filteredVoiceProfiles = useMemo(() => {
    const q = voiceSearch.trim().toLowerCase();
    return profiles
      .filter((u) => {
        if (voiceFilter === 'enabled' && !u.voiceChangerEnabled) return false;
        if (!q) return true;
        const priv = privateMap.get(u.uid);
        return (
          (u.displayName || '').toLowerCase().includes(q) ||
          (u.username || '').toLowerCase().includes(q) ||
          (u.angelId || '').toLowerCase().includes(q) ||
          (priv?.email || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(Boolean(b.voiceChangerEnabled)) - Number(Boolean(a.voiceChangerEnabled)));
  }, [profiles, privateMap, voiceSearch, voiceFilter]);

  const getSectionBadgeCount = (id: AdminSectionId): number => {
    if (id === 'voice_changer') return voiceChangerUsersCount;
    if (id === 'withdrawals') return pendingWithdrawals.length;
    if (id === 'kyc') return pendingKycCount;
    if (id === 'moderation') return openReportsCount;
    if (id === 'rooms') return liveRoomsCount;
    if (id === 'officials') return officialsCount;
    if (id === 'moderators') return moderatorsCount;
    if (id === 'admin_access') return subAdminsCount;
    if (id === 'devices') return bannedDevices.length;
    return 0;
  };

  const handleSelectSection = (nextSection: AdminSectionId) => {
    if (!canAccessAdminSection(isSuperAdmin, adminPermissions, nextSection)) {
      showToast('This section is restricted by Super Admin.', 'error');
      return;
    }
    setTab(nextSection);
    setMenuDrawerOpen(false);
  };

  const renderMenuList = () => (
    <div className="space-y-4">
      {MENU_GROUPS.map((group) => {
        const items = accessibleSections.filter((s) => s.group === group.id);
        if (items.length === 0) return null;
        return (
          <div key={group.id} className="space-y-1">
            <p className="px-3 text-[10px] font-extrabold uppercase tracking-wider text-[#8C7FB5]">
              {group.label}
            </p>
            {items.map((sec) => {
              const Icon = SECTION_ICON_MAP[sec.id];
              const active = tab === sec.id;
              const badgeCount = getSectionBadgeCount(sec.id);
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => handleSelectSection(sec.id)}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition-all cursor-pointer text-left ${
                    active
                      ? 'bg-gradient-to-r from-[#D99B26]/28 to-[#F5C451]/14 border border-[#F5C451]/55 text-[#F5C451] shadow-[0_0_16px_rgba(245,196,81,0.12)]'
                      : 'text-[#C8BEE3] hover:text-white hover:bg-white/[0.05] border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{sec.label}</span>
                  </span>
                  {badgeCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-extrabold shrink-0 ${
                        sec.id === 'withdrawals' || sec.id === 'kyc' || sec.id === 'moderation'
                          ? 'bg-rose-500 text-white'
                          : 'bg-white/12 text-[#F5C451]'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[70] bg-[#090612] text-[#F7F4FF] flex flex-col overflow-hidden">
      {/* Top Admin Header with Prominent 3-Bar Menu (☰) Button */}
      <header className="shrink-0 h-16 px-3.5 sm:px-6 bg-gradient-to-r from-[#1A0D2E] via-[#150C25] to-[#26111F] border-b border-[#F5C451]/30 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {/* 3-Bar Hamburger Menu Trigger */}
          <button
            type="button"
            onClick={() => setMenuDrawerOpen((v) => !v)}
            aria-label="Open Admin Menu"
            className="w-10 h-10 rounded-xl bg-[#F5C451]/15 hover:bg-[#F5C451]/25 border border-[#F5C451]/50 text-[#F5C451] flex items-center justify-center shrink-0 cursor-pointer transition"
          >
            <Menu className="w-5 h-5" />
          </button>

          <span className="hidden sm:flex w-9 h-9 rounded-xl bg-gradient-to-br from-[#D99B26] via-[#F5C451] to-rose-500 text-[#140D04] items-center justify-center shadow-[0_0_20px_rgba(245,196,81,0.3)] shrink-0">
            <Shield className="w-4.5 h-4.5 stroke-[2.4]" />
          </span>

          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-display text-sm sm:text-lg font-bold text-white truncate">
                {activeSectionMeta?.label || 'Dashboard'}
              </h2>
              <span className="hidden md:inline-flex px-2 py-0.5 rounded-md bg-[#F5C451]/15 border border-[#F5C451]/40 text-[#F5C451] text-[10px] font-extrabold uppercase shrink-0">
                {isSuperAdmin ? 'Super Admin' : 'Sub-Admin'}
              </span>
            </div>
            <p className="text-[11px] text-[#B8AED1] truncate font-mono-num">
              {firebaseUser?.email}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {tab !== 'overview' && (
            <button
              type="button"
              onClick={() => setTab('overview')}
              className="hidden sm:flex min-h-[38px] px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-bold text-[#F5C451] items-center gap-1.5 cursor-pointer"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              Dashboard
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-3 sm:px-3.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Exit Console</span>
          </button>
        </div>
      </header>

      {/* Slide-Over 3-Bar Navigation Drawer (Mobile & On-Demand Full Menu) */}
      {menuDrawerOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex"
          onClick={() => setMenuDrawerOpen(false)}
        >
          <aside
            aria-label="Admin navigation menu"
            className="w-72 max-w-[85vw] h-full bg-[#100B1F] border-r border-[#F5C451]/30 flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 h-16 px-4 border-b border-white/10 flex items-center justify-between gap-2 bg-gradient-to-r from-[#1D1034] to-[#130C24]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#D99B26] to-[#F5C451] text-[#140D04] flex items-center justify-center shrink-0">
                  <Shield className="w-4.5 h-4.5 stroke-[2.4]" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-white truncate">
                    {isSuperAdmin ? 'Angel Super Admin' : 'Angel Admin Panel'}
                  </p>
                  <p className="text-[10px] text-[#F5C451] font-mono-num truncate">
                    {accessibleSections.length} Modules Enabled
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMenuDrawerOpen(false)}
                aria-label="Close Menu"
                className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5">{renderMenuList()}</div>
          </aside>
        </div>
      )}

      {/* Main Split Layout (Clean Desktop Left Sidebar + Content Area; Mobile uses 3-Bar Drawer with ZERO top tab clutter!) */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <aside
          aria-label="Admin sections sidebar"
          className="hidden lg:flex lg:flex-col shrink-0 w-64 bg-[#100B1F] border-r border-white/8 p-3.5 overflow-y-auto"
        >
          {renderMenuList()}
        </aside>

        {/* Active Panel Content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* ================= DASHBOARD (OVERVIEW) ================= */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                <button
                  type="button"
                  onClick={() => setTab('users')}
                  className="rounded-2xl bg-[#151026] border border-white/10 hover:border-[#F5C451]/45 p-4 text-left cursor-pointer"
                >
                  <p className="text-[11px] text-[#9B8FC0] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#F5C451]" /> Total Users
                  </p>
                  <p className="mt-2 font-mono-num text-2xl font-bold text-white">
                    {profiles.length}
                  </p>
                  <p className="text-[10px] text-[#9B8FC0] mt-1">
                    {profiles.filter((u) => u.accountStatus === 'banned').length} Banned ·{' '}
                    {profiles.filter((u) => u.accountStatus === 'suspended').length} Suspended
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setTab('rooms')}
                  className="rounded-2xl bg-[#151026] border border-white/10 hover:border-[#F5C451]/45 p-4 text-left cursor-pointer"
                >
                  <p className="text-[11px] text-[#9B8FC0] flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 text-emerald-400" /> Live &amp; Party Rooms
                  </p>
                  <p className="mt-2 font-mono-num text-2xl font-bold text-emerald-300">
                    {liveRoomsCount}
                  </p>
                  <p className="text-[10px] text-[#9B8FC0] mt-1">
                    {rooms.length} Total Recorded Rooms
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setTab('withdrawals')}
                  className="rounded-2xl bg-[#151026] border border-white/10 hover:border-[#F5C451]/45 p-4 text-left cursor-pointer"
                >
                  <p className="text-[11px] text-[#9B8FC0] flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-amber-400" /> Pending Payouts
                  </p>
                  <p className="mt-2 font-mono-num text-2xl font-bold text-[#F5C451]">
                    {pendingWithdrawals.length}
                  </p>
                  <p className="text-[10px] text-amber-200 font-mono-num mt-1">
                    PKR {pendingWithdrawalsPkr.toLocaleString()}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setTab('kyc')}
                  className="rounded-2xl bg-[#151026] border border-white/10 hover:border-[#F5C451]/45 p-4 text-left cursor-pointer"
                >
                  <p className="text-[11px] text-[#9B8FC0] flex items-center gap-1.5">
                    <FileBadge className="w-3.5 h-3.5 text-sky-400" /> Pending KYC
                  </p>
                  <p className="mt-2 font-mono-num text-2xl font-bold text-sky-300">
                    {pendingKycCount}
                  </p>
                  <p className="text-[10px] text-[#9B8FC0] mt-1">
                    {openReportsCount} Open Reports · {bannedDevices.length} Device Bans
                  </p>
                </button>
              </div>

              {/* Economy Summary */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div className="rounded-2xl bg-[#161028] border border-[#F5C451]/25 p-4">
                  <p className="text-xs text-[#F5C451] font-bold flex items-center gap-1.5">
                    <Coins className="w-4 h-4" /> Total Coins in Circulation
                  </p>
                  <p className="mt-1.5 font-mono-num text-xl font-bold text-white">
                    {totalCoinsSupply.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#161028] border border-[#C084FC]/25 p-4">
                  <p className="text-xs text-[#C084FC] font-bold flex items-center gap-1.5">
                    <Diamond className="w-4 h-4" /> Total Host Diamonds
                  </p>
                  <p className="mt-1.5 font-mono-num text-xl font-bold text-white">
                    {totalDiamondsSupply.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#161028] border border-white/10 p-4">
                  <p className="text-xs text-[#D7CEF0] font-bold flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-[#F5C451]" /> Agencies &amp; Videos
                  </p>
                  <p className="mt-1.5 font-mono-num text-xl font-bold text-white">
                    {agencies.length} Agencies · {reels.length} Videos
                  </p>
                </div>
              </div>

              {/* All Enabled Modules Quick Launcher Grid */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#F5C451]">
                    App Management Modules ({accessibleSections.length - 1})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setMenuDrawerOpen(true)}
                    className="text-[11px] font-bold text-[#C8BEE3] hover:text-[#F5C451] flex items-center gap-1 cursor-pointer"
                  >
                    <Menu className="w-3.5 h-3.5" /> Open 3-Bar Menu
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {accessibleSections
                    .filter((s) => s.id !== 'overview')
                    .map((sec) => {
                      const Icon = SECTION_ICON_MAP[sec.id];
                      const count = getSectionBadgeCount(sec.id);
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => handleSelectSection(sec.id)}
                          className="rounded-2xl bg-[#151026] hover:bg-[#1B1432] border border-white/10 hover:border-[#F5C451]/45 p-4 text-left transition-all cursor-pointer flex items-start justify-between gap-3"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="w-9 h-9 rounded-xl bg-[#F5C451]/14 border border-[#F5C451]/35 text-[#F5C451] flex items-center justify-center shrink-0">
                              <Icon className="w-4.5 h-4.5" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold text-white truncate">
                                {sec.label}
                              </p>
                              <p className="text-[11px] text-[#9B8FC0] line-clamp-2 mt-0.5 leading-snug">
                                {sec.description}
                              </p>
                            </div>
                          </div>
                          {count > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-200 text-[10px] font-mono-num font-extrabold shrink-0">
                              {count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>
              </section>

              {/* Quick Jump: Global Set to Zero (Only if permitted) */}
              {hasAdminPerm('levels.reset') && (
                <div className="rounded-2xl bg-gradient-to-r from-rose-950/60 via-[#1A0E24] to-[#161028] border border-rose-500/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                      <RotateCcw className="w-4 h-4" /> Global Set to Zero (Full App Reset)
                    </p>
                    <p className="text-xs text-[#D7CEF0]">
                      Reset all users&apos; Levels, VIP/SVIP, Coins, Earnings Wallet, and App
                      Rankings to <span className="font-mono-num font-bold text-rose-200">0</span>{' '}
                      anytime.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setZeroLevels(true);
                      setZeroVip(true);
                      setZeroCoins(true);
                      setZeroEarnings(true);
                      setZeroRankings(true);
                      setTab('levels');
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/50 text-rose-100 font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Open Level &amp; Reset System
                  </button>
                </div>
              )}

              {/* Recent Audit Logs */}
              <section className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
                  <Activity className="w-4 h-4" />
                  Recent Admin &amp; Moderator Activity
                </h3>
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-[#9B8FC0]">No admin actions recorded yet.</p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {auditLogs.slice(0, 15).map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl bg-[#0D0919] border border-white/6 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono-num font-bold text-[#F5C451] mr-2">
                            [{log.action}]
                          </span>
                          <span className="text-[#E5DDF7]">{log.details}</span>
                        </div>
                        <span className="text-[10px] text-[#8C7FB5] font-mono-num shrink-0">
                          {log.adminEmail}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ================= USERS MANAGEMENT TAB ================= */}
          {tab === 'users' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#9B8FC0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search by Name, @username, Angel ID, Email, or Device ID..."
                    className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#151026] border border-white/12 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleGrantBlueTickToAllExisting()}
                  className="min-h-[44px] px-3.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-sky-200 text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition"
                >
                  <BlueTickBadge size="xs" />
                  Apply Blue Tick to All Current IDs
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'active', label: 'Active' },
                    { id: 'suspended', label: 'Suspended' },
                    { id: 'banned', label: 'Banned' },
                    { id: 'frozen', label: 'Frozen' },
                    { id: 'kyc', label: 'KYC Verified' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setUserFilter(f.id)}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                      userFilter === f.id
                        ? 'bg-[#F5C451] text-[#140D04]'
                        : 'bg-[#151026] border border-white/10 text-[#B8AED1]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5">
                {filteredProfiles.map((u) => {
                  const priv = privateMap.get(u.uid);
                  const isDevBanned = Boolean(u.deviceId && bannedDeviceIds.has(u.deviceId));
                  const isFrozen = Boolean(u.walletFrozen || priv?.walletFrozen);
                  const hasTick = hasEffectiveBlueTick(u);
                  const effVip = getEffectiveVipLevel(u);
                  const effSvip = getEffectiveSuperVipLevel(u);
                  return (
                    <div
                      key={u.uid}
                      className="rounded-2xl bg-[#151026] border border-white/10 hover:border-[#F5C451]/35 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <AngelAvatar
                          src={u.avatarUrl}
                          name={u.displayName}
                          size="sm"
                          frameId={u.activeFrameId}
                          showBlueTick={hasTick}
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-white truncate">
                              {u.displayName}
                            </span>
                            <StaffRoleBadges
                              isAngelAdmin={u.isAngelAdmin}
                              isAngelOfficial={u.isAngelOfficial}
                              isOfficialModerator={u.isOfficialModerator}
                              compact
                            />
                            {u.kycStatus === 'verified' && <KycVerifiedBadge compact />}
                            <LevelBadge level={u.level || 0} size="sm" />
                            {effSvip > 0 && <VipRibbonBadge superVipLevel={effSvip} size="xs" />}
                            {effVip > 0 && <VipRibbonBadge vipLevel={effVip} size="xs" />}
                            {isFrozen && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-bold flex items-center gap-0.5">
                                <Snowflake className="w-3 h-3" /> Frozen
                              </span>
                            )}
                            {u.accountStatus === 'suspended' && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-200 text-[10px] font-bold">
                                SUSPENDED
                              </span>
                            )}
                            {u.accountStatus === 'banned' && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-600/30 text-rose-200 text-[10px] font-bold">
                                ID BANNED
                              </span>
                            )}
                            {isDevBanned && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                                DEVICE BANNED
                              </span>
                            )}
                            {u.voiceChangerEnabled && (
                              <span className="px-1.5 py-0.5 rounded bg-fuchsia-500/20 border border-fuchsia-400/35 text-fuchsia-200 text-[10px] font-bold flex items-center gap-0.5">
                                <AudioWaveform className="w-3 h-3" /> Voice Changer
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#9B8FC0] font-mono-num truncate">
                            @{u.username} · {u.angelId} · {priv?.email || 'No email'}
                          </p>
                          <div className="flex items-center gap-3 text-[11px] font-mono-num flex-wrap">
                            <span className="text-[#F5C451]">
                              Coins: {(priv?.coins ?? 0).toLocaleString()}
                            </span>
                            <span className="text-[#C084FC]">
                              Diamonds: {(priv?.diamonds ?? 0).toLocaleString()}
                            </span>
                            {u.agencyName && (
                              <span className="text-emerald-300">Agency: {u.agencyName}</span>
                            )}
                            {u.deviceId && (
                              <span className="text-[#8C7FB5]">Dev: {u.deviceId.slice(0, 14)}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <button
                          type="button"
                          disabled={busyTickUid === sanitizeId(u.uid)}
                          onClick={() => void handleToggleUserBlueTick(u)}
                          className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-50 ${
                            hasTick
                              ? 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/35 text-rose-200'
                              : 'bg-sky-500/18 hover:bg-sky-500/28 border-sky-400/45 text-sky-200'
                          }`}
                        >
                          <BlueTickBadge size="xs" />
                          {busyTickUid === sanitizeId(u.uid)
                            ? 'Saving...'
                            : hasTick
                            ? 'Remove Tick'
                            : 'Add Blue Tick'}
                        </button>
                        {isSuperAdmin && (
                          <button
                            type="button"
                            disabled={busyVoiceUid === sanitizeId(u.uid)}
                            onClick={() => void handleToggleUserVoiceChanger(u)}
                            className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-50 ${
                              u.voiceChangerEnabled
                                ? 'bg-fuchsia-500/22 hover:bg-fuchsia-500/32 border-fuchsia-400/50 text-fuchsia-100'
                                : 'bg-white/6 hover:bg-fuchsia-500/15 border-white/15 text-[#DDD6F3]'
                            }`}
                          >
                            <AudioWaveform className="w-3.5 h-3.5 text-fuchsia-300" />
                            {busyVoiceUid === sanitizeId(u.uid)
                              ? 'Saving...'
                              : u.voiceChangerEnabled
                              ? 'Voice Changer: ON'
                              : 'Voice Changer'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingUid(u.uid)}
                          className="min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-110"
                        >
                          <UserCog className="w-4 h-4" />
                          Edit / Control
                        </button>
                      </div>
                    </div>
                  );
                })}
                {filteredProfiles.length === 0 && (
                  <p className="text-center text-xs text-[#9B8FC0] py-10">
                    No matching users found.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ================= VOICE CHANGER ACCESS TAB (SUPER ADMIN ONLY) ================= */}
          {tab === 'voice_changer' && isSuperAdmin && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-gradient-to-r from-[#21113D] via-[#2A154C] to-[#1D1030] border border-fuchsia-400/35 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-fuchsia-500 to-[#F5C451] text-[#140D04] flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(217,70,239,0.35)]">
                    <AudioWaveform className="w-5 h-5" />
                  </span>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-display text-base font-bold text-white">
                        Studio Voice Changer Access
                      </h3>
                      <span className="px-2 py-0.5 rounded-md bg-fuchsia-500/20 border border-fuchsia-400/40 text-[10px] font-extrabold text-fuchsia-200 uppercase">
                        Super Admin Exclusive
                      </span>
                    </div>
                    <p className="text-xs text-[#D5CBEF] leading-relaxed">
                      Grant or revoke live Voice Changer Studio access per user ID. Once enabled on
                      an ID, that user gets the <strong className="text-[#F5C451]">Voice Changer Studio</strong>{' '}
                      option inside their Account Settings (Sweet Girl, Honey Soft, Radio RJ, Deep
                      Velvet, Natural Persona + live voice test).
                    </p>
                  </div>
                </div>
                <div className="px-3.5 py-2 rounded-xl bg-black/35 border border-white/10 text-center shrink-0">
                  <p className="text-[10px] uppercase tracking-wider text-[#B8AED1]">Active IDs</p>
                  <p className="font-mono-num text-xl font-extrabold text-fuchsia-300">
                    {voiceChangerUsersCount}
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#9B8FC0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={voiceSearch}
                    onChange={(e) => setVoiceSearch(e.target.value)}
                    placeholder="Search user by Angel ID, @username, name, or email..."
                    className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-[#151026] border border-white/12 text-xs text-white placeholder:text-[#8E83AC] focus:outline-none focus:border-fuchsia-400/70"
                  />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setVoiceFilter('all')}
                    className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      voiceFilter === 'all'
                        ? 'bg-[#F5C451] border-[#F5C451] text-[#140D04]'
                        : 'bg-[#151026] border-white/12 text-[#C8BEE3] hover:text-white'
                    }`}
                  >
                    All Users ({profiles.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoiceFilter('enabled')}
                    className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      voiceFilter === 'enabled'
                        ? 'bg-fuchsia-500 border-fuchsia-400 text-white'
                        : 'bg-[#151026] border-white/12 text-[#C8BEE3] hover:text-white'
                    }`}
                  >
                    Enabled ({voiceChangerUsersCount})
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {filteredVoiceProfiles.slice(0, 100).map((u) => {
                  const priv = privateMap.get(u.uid);
                  const enabled = Boolean(u.voiceChangerEnabled);
                  const isBusy = busyVoiceUid === sanitizeId(u.uid);
                  return (
                    <div
                      key={u.uid}
                      className={`rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                        enabled
                          ? 'bg-[#1D1234] border-fuchsia-400/40'
                          : 'bg-[#151026] border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <AngelAvatar
                          src={u.avatarUrl}
                          name={u.displayName}
                          size="sm"
                          frameId={u.activeFrameId}
                          showBlueTick={hasEffectiveBlueTick(u)}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-xs font-bold text-white truncate">{u.displayName}</p>
                            <LevelBadge level={u.level || 0} size="sm" />
                            {enabled && (
                              <span className="px-1.5 py-0.5 rounded bg-fuchsia-500/25 border border-fuchsia-400/45 text-fuchsia-200 text-[10px] font-bold flex items-center gap-1">
                                <AudioWaveform className="w-3 h-3" />
                                Active
                                {u.voiceChangerPreset && u.voiceChangerPreset !== 'off'
                                  ? ` · ${u.voiceChangerPreset.replace(/_/g, ' ')}`
                                  : ''}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#9B8FC0] font-mono-num truncate mt-0.5">
                            @{u.username} · {u.angelId}
                            {priv?.email ? ` · ${priv.email}` : ''}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleUserVoiceChanger(u)}
                        className={`min-h-[42px] px-4 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition disabled:opacity-50 ${
                          enabled
                            ? 'bg-rose-500/18 hover:bg-rose-500/28 border-rose-400/45 text-rose-200'
                            : 'bg-gradient-to-r from-fuchsia-500 to-[#F5C451] border-fuchsia-300/40 text-[#140D04] hover:brightness-110'
                        }`}
                      >
                        <AudioWaveform className="w-4 h-4" />
                        {isBusy
                          ? 'Saving...'
                          : enabled
                          ? 'Disable Voice Changer'
                          : 'Enable Voice Changer'}
                      </button>
                    </div>
                  );
                })}
                {filteredVoiceProfiles.length === 0 && (
                  <p className="text-center text-xs text-[#9B8FC0] py-10">
                    No matching users found.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ================= ANGEL LIVE ADMINS TAB (SUPER ADMIN ONLY) ================= */}
          {tab === 'admin_access' && (
            <SuperAdminStaffManager
              mode="admin_access"
              profiles={profiles}
              privateMap={privateMap}
              staffRoles={staffRoles}
              canAssignModerators={hasAdminPerm('moderators.assign')}
            />
          )}

          {/* ================= ANGEL LIVE OFFICIALS TAB (SUPER ADMIN ONLY) ================= */}
          {tab === 'officials' && (
            <SuperAdminStaffManager
              mode="officials"
              profiles={profiles}
              privateMap={privateMap}
              staffRoles={staffRoles}
              canAssignModerators={hasAdminPerm('moderators.assign')}
            />
          )}

          {/* ================= OFFICIAL MODERATORS TAB ================= */}
          {tab === 'moderators' && (
            <SuperAdminStaffManager
              mode="moderators"
              profiles={profiles}
              privateMap={privateMap}
              staffRoles={staffRoles}
              canAssignModerators={hasAdminPerm('moderators.assign')}
            />
          )}

          {/* ================= RTC & STREAMING SYSTEM TAB ================= */}
          {tab === 'rtc' && (
            <div className="space-y-5">
              <SuperAdminEngineSwitcher
                settings={settingsDraft}
                rooms={rooms}
                onSyncedDraft={(patch) => setSettingsDraft((s) => ({ ...s, ...patch }))}
              />
            </div>
          )}

          {/* ================= LEVEL & RESET SYSTEM TAB ================= */}
          {tab === 'levels' && (
            <div className="space-y-6">
              <section className="rounded-2xl bg-[#151026] border border-[#F5C451]/25 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" /> Top Level &amp; VIP Accounts
                    </h3>
                    <p className="text-xs text-[#9B8FC0] mt-0.5">
                      Click any account to adjust Level (0–50), XP, VIP (0–12), Super VIP (0–6),
                      or sync all users from coin gifting history.
                    </p>
                  </div>
                  {(isSuperAdmin || hasAdminPerm('levels.edit') || hasAdminPerm('levels.reset')) && (
                    <button
                      type="button"
                      disabled={syncingLevels}
                      onClick={() => void handleSyncAllLevelsFromHistory()}
                      className="min-h-[38px] px-3.5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer hover:brightness-110 disabled:opacity-55 self-start sm:self-center"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncingLevels ? 'animate-spin' : ''}`} />
                      {syncingLevels ? 'Syncing History...' : 'Sync Levels from Coin History'}
                    </button>
                  )}
                </div>

                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {topLevelUsers.map((u, idx) => (
                    <div
                      key={u.uid}
                      className="rounded-xl bg-[#0D0919] border border-white/8 px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 text-center font-mono-num text-xs font-extrabold text-[#F5C451] shrink-0">
                          #{idx + 1}
                        </span>
                        <AngelAvatar
                          src={u.avatarUrl}
                          name={u.displayName}
                          size="sm"
                          showBlueTick={hasEffectiveBlueTick(u)}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-white truncate">
                              {u.displayName}
                            </span>
                            <StaffRoleBadges
                              isAngelAdmin={u.isAngelAdmin}
                              isAngelOfficial={u.isAngelOfficial}
                              isOfficialModerator={u.isOfficialModerator}
                              compact
                            />
                            <LevelBadge level={u.level || 0} size="sm" />
                            {getEffectiveSuperVipLevel(u) > 0 && (
                              <VipRibbonBadge
                                superVipLevel={getEffectiveSuperVipLevel(u)}
                                size="xs"
                              />
                            )}
                            {getEffectiveVipLevel(u) > 0 && (
                              <VipRibbonBadge vipLevel={getEffectiveVipLevel(u)} size="xs" />
                            )}
                          </div>
                          <p className="text-[11px] font-mono-num text-[#9B8FC0] truncate">
                            {u.angelId} · XP: {(u.xp || 0).toLocaleString()} · Charm:{' '}
                            {(u.charmPoints || 0).toLocaleString()}
                          </p>
                        </div>
                      </div>
                      {hasAdminPerm('levels.edit') && (
                        <button
                          type="button"
                          onClick={() => setEditingUid(u.uid)}
                          className="min-h-[34px] px-3 rounded-lg bg-[#F5C451]/18 hover:bg-[#F5C451]/30 border border-[#F5C451]/40 text-[#F5C451] text-xs font-bold shrink-0 cursor-pointer"
                        >
                          Edit Level
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              {/* Global Set to Zero — App Reset Center (in Level & Reset System) */}
              {hasAdminPerm('levels.reset') && (
                <section className="rounded-2xl bg-gradient-to-br from-[#230C18] via-[#170E24] to-[#130D20] border border-rose-500/40 p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                        <RotateCcw className="w-4 h-4" /> Global Set to Zero — Full App Reset
                      </h3>
                      <p className="text-xs text-[#D2C7EA] mt-1">
                        Instantly reset all users&apos; Levels, VIP/SVIP, Coins Wallet, Earnings /
                        Diamonds Wallet, and Rankings to{' '}
                        <span className="font-mono-num font-bold text-rose-200">0</span> across the
                        entire app.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setZeroLevels(true);
                        setZeroVip(true);
                        setZeroCoins(true);
                        setZeroEarnings(true);
                        setZeroRankings(true);
                      }}
                      className="min-h-[34px] px-3 rounded-lg bg-white/8 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-white shrink-0 cursor-pointer self-start sm:self-center"
                    >
                      Select All
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[#0D0919] border border-white/10 cursor-pointer hover:border-rose-400/40">
                      <div>
                        <p className="text-xs font-bold text-white">All Users&apos; Levels &amp; XP</p>
                        <p className="text-[11px] text-[#9B8FC0]">
                          Sets level = 0 and xp = 0 on every profile.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={zeroLevels}
                        onChange={(e) => setZeroLevels(e.target.checked)}
                        className="w-4 h-4 mt-0.5 accent-rose-500 shrink-0"
                      />
                    </label>
                    <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[#0D0919] border border-white/10 cursor-pointer hover:border-rose-400/40">
                      <div>
                        <p className="text-xs font-bold text-white">All Users&apos; VIP &amp; Super VIP</p>
                        <p className="text-[11px] text-[#9B8FC0]">
                          Sets vipLevel = 0 &amp; superVipLevel = 0.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={zeroVip}
                        onChange={(e) => setZeroVip(e.target.checked)}
                        className="w-4 h-4 mt-0.5 accent-rose-500 shrink-0"
                      />
                    </label>
                    <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[#0D0919] border border-white/10 cursor-pointer hover:border-rose-400/40">
                      <div>
                        <p className="text-xs font-bold text-white">All Users&apos; Coins Wallet</p>
                        <p className="text-[11px] text-[#9B8FC0]">
                          Sets coins = 0 for all user accounts.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={zeroCoins}
                        onChange={(e) => setZeroCoins(e.target.checked)}
                        className="w-4 h-4 mt-0.5 accent-rose-500 shrink-0"
                      />
                    </label>
                    <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[#0D0919] border border-white/10 cursor-pointer hover:border-rose-400/40">
                      <div>
                        <p className="text-xs font-bold text-white">
                          All Users&apos; Earnings &amp; Diamonds
                        </p>
                        <p className="text-[11px] text-[#9B8FC0]">
                          Sets diamonds = 0 and clears earnings ledger.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={zeroEarnings}
                        onChange={(e) => setZeroEarnings(e.target.checked)}
                        className="w-4 h-4 mt-0.5 accent-rose-500 shrink-0"
                      />
                    </label>
                    <label className="sm:col-span-2 flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[#0D0919] border border-white/10 cursor-pointer hover:border-rose-400/40">
                      <div>
                        <p className="text-xs font-bold text-white flex items-center gap-1.5">
                          <Trophy className="w-3.5 h-3.5 text-[#F5C451]" />
                          All App Rankings &amp; Leaderboards
                        </p>
                        <p className="text-[11px] text-[#9B8FC0]">
                          Resets Charm Rankings, Agency Monthly Charm &amp; Room Leaderboards to 0.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={zeroRankings}
                        onChange={(e) => setZeroRankings(e.target.checked)}
                        className="w-4 h-4 mt-0.5 accent-rose-500 shrink-0"
                      />
                    </label>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={!hasAnyZeroTargetSelected || zeroRunning}
                      onClick={() => {
                        setZeroConfirmInput('');
                        setZeroConfirmOpen(true);
                      }}
                      className="min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-white font-extrabold text-xs flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Set All Selected to Zero
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}

          {/* ================= DEVICE BANS & SECURITY TAB ================= */}
          {tab === 'devices' && (
            <section className="rounded-2xl bg-[#151026] border border-rose-500/25 p-5 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4" /> Banned Devices Registry ({bannedDevices.length})
              </h3>

              {hasAdminPerm('devices.manage') && (
                <form
                  onSubmit={handleManualBanDevice}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                >
                  <input
                    type="text"
                    required
                    value={manualDeviceId}
                    onChange={(e) => setManualDeviceId(e.target.value)}
                    placeholder="Device ID (e.g. dev_...)"
                    className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                  />
                  <input
                    type="text"
                    value={manualDeviceReason}
                    onChange={(e) => setManualDeviceReason(e.target.value)}
                    placeholder="Ban Reason"
                    className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/45 text-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Ban className="w-4 h-4" /> Ban Device ID
                  </button>
                </form>
              )}

              <div className="space-y-2">
                {bannedDevices.map((dev) => (
                  <div
                    key={dev.deviceId}
                    className="rounded-xl bg-[#0D0919] border border-white/8 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono-num font-bold text-rose-200 truncate">
                        {dev.deviceId}
                      </p>
                      <p className="text-[11px] text-[#9B8FC0] truncate">
                        User: {dev.targetName || 'Unknown'} · {dev.reason}
                      </p>
                    </div>
                    {hasAdminPerm('devices.manage') && (
                      <button
                        type="button"
                        onClick={() => void handleUnbanDevice(dev)}
                        className="min-h-[34px] px-3 rounded-lg bg-emerald-500/18 hover:bg-emerald-500/30 text-emerald-200 text-xs font-bold shrink-0 cursor-pointer"
                      >
                        Unban
                      </button>
                    )}
                  </div>
                ))}
                {bannedDevices.length === 0 && (
                  <p className="text-xs text-[#9B8FC0]">No banned devices.</p>
                )}
              </div>
            </section>
          )}

          {/* ================= HOST AGENCIES & COIN SELLER SUPER ADMIN PORTAL ================= */}
          {(tab === 'agencies' || tab === 'coin_sellers') && (
            <SuperAdminAgencyCoinPortal
              initialSubTab={tab === 'coin_sellers' ? 'coin_sellers' : 'host_agencies'}
              profiles={profiles}
              agencies={agencies}
              auditLogs={auditLogs}
            />
          )}

          {/* ================= PARTY & LIVE CONTROL TAB ================= */}
          {tab === 'rooms' && (
            <div className="space-y-4">
              <SuperAdminEngineSwitcher
                settings={settingsDraft}
                rooms={rooms}
                onSyncedDraft={(patch) => setSettingsDraft((s) => ({ ...s, ...patch }))}
                compact
              />
              {rooms.map((room) => (
                <div
                  key={room.id}
                  className="rounded-2xl bg-[#151026] border border-white/10 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AngelAvatar src={room.hostAvatar} name={room.hostName} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                            room.status === 'live'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-white/10 text-[#9B8FC0]'
                          }`}
                        >
                          {room.status}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[#9B5CFF]/20 text-[#D8B4FE] text-[10px] font-bold uppercase">
                          {room.type === 'pk' ? '1v1 PK' : room.type}
                        </span>
                        <h4 className="text-sm font-bold text-white truncate">{room.title}</h4>
                      </div>
                      <p className="text-xs text-[#9B8FC0] mt-0.5 font-mono-num">
                        Host: {room.hostName} · Viewers: {room.viewerCount}
                        {room.type === 'party' &&
                          ` · Seated: ${room.seats.length}/${(room.seatCapacity || 8) + 1}`}
                        {room.type === 'pk' &&
                          ` · PK: ${room.pkHostScore} vs ${room.pkChallengerScore}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    {room.status === 'live' && room.type === 'party' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleMuteAllRoomGuests(room)}
                          className="min-h-[36px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <MicOff className="w-3.5 h-3.5" /> Mute Guests
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleClearPartyGuests(room)}
                          className="min-h-[36px] px-3 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
                        >
                          Clear Seats
                        </button>
                      </>
                    )}
                    {room.status === 'live' && (
                      <button
                        type="button"
                        onClick={() => void handleForceEndRoom(room)}
                        className="min-h-[36px] px-3 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/45 text-rose-200 text-xs font-bold cursor-pointer"
                      >
                        Force End
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteRoom(room)}
                      aria-label="Delete room"
                      className="min-h-[36px] min-w-[36px] rounded-xl bg-white/6 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
              {rooms.length === 0 && (
                <p className="text-center text-xs text-[#9B8FC0] py-10">
                  No Live or Party rooms found.
                </p>
              )}
            </div>
          )}

          {/* ================= MODERATION TAB ================= */}
          {tab === 'moderation' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModSubTab('reports')}
                  className={`min-h-[40px] px-4 rounded-xl text-xs font-bold cursor-pointer ${
                    modSubTab === 'reports'
                      ? 'bg-[#F5C451] text-[#140D04]'
                      : 'bg-[#151026] text-[#B8AED1]'
                  }`}
                >
                  Reports Queue ({reports.length})
                </button>
                <button
                  type="button"
                  onClick={() => setModSubTab('reels')}
                  className={`min-h-[40px] px-4 rounded-xl text-xs font-bold cursor-pointer ${
                    modSubTab === 'reels'
                      ? 'bg-[#F5C451] text-[#140D04]'
                      : 'bg-[#151026] text-[#B8AED1]'
                  }`}
                >
                  All Videos ({reels.length})
                </button>
              </div>

              {modSubTab === 'reports' ? (
                <div className="space-y-3">
                  {reports.map((rep) => (
                    <div
                      key={rep.id}
                      className="rounded-2xl bg-[#151026] border border-white/10 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                              rep.status === 'open'
                                ? 'bg-rose-500/25 text-rose-200'
                                : rep.status === 'resolved'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-white/10 text-[#9B8FC0]'
                            }`}
                          >
                            {rep.status}
                          </span>
                          <span className="text-xs font-bold text-white">{rep.reason}</span>
                        </div>
                        <p className="text-xs text-[#C8BEE3]">
                          Video: &ldquo;{rep.reelCaption}&rdquo; by{' '}
                          <span className="text-[#F5C451]">{rep.authorName}</span>
                        </p>
                        <p className="text-[11px] text-[#9B8FC0]">
                          Reported by {rep.reporterName} {rep.details ? `· ${rep.details}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        {rep.authorId && (
                          <button
                            type="button"
                            onClick={() => {
                              setTab('users');
                              setEditingUid(rep.authorId);
                            }}
                            className="min-h-[36px] px-3 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
                          >
                            Manage Author
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteReelAdmin(rep.reelId, rep.reelCaption)}
                          className="min-h-[36px] px-3 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 text-rose-200 text-xs font-bold cursor-pointer"
                        >
                          Delete Video
                        </button>
                        {rep.status === 'open' && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleUpdateReportStatus(rep, 'resolved')}
                              className="min-h-[36px] px-3 rounded-xl bg-emerald-500/20 text-emerald-200 text-xs font-bold cursor-pointer"
                            >
                              Resolve
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleUpdateReportStatus(rep, 'dismissed')}
                              className="min-h-[36px] px-3 rounded-xl bg-white/8 text-[#9B8FC0] text-xs font-bold cursor-pointer"
                            >
                              Dismiss
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                  {reports.length === 0 && (
                    <p className="text-center text-xs text-[#9B8FC0] py-10">
                      No user reports in queue.
                    </p>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {reels.map((reel) => (
                    <div
                      key={reel.id}
                      className="rounded-2xl bg-[#151026] border border-white/10 p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              reel.visibility === 'public'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-amber-500/20 text-amber-200'
                            }`}
                          >
                            {reel.visibility}
                          </span>
                          <span className="text-xs font-bold text-white truncate">
                            {reel.authorName}
                          </span>
                        </div>
                        <p className="text-xs text-[#C8BEE3] truncate">{reel.caption}</p>
                        <p className="text-[10px] font-mono-num text-[#9B8FC0]">
                          ♥ {reel.likesCount} · Gifts {reel.giftsValue.toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleReelVisAdmin(reel)}
                          title="Toggle Public/Private"
                          className="min-h-[36px] min-w-[36px] rounded-xl bg-white/8 hover:bg-white/15 text-[#E0D7F7] flex items-center justify-center cursor-pointer"
                        >
                          {reel.visibility === 'public' ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteReelAdmin(reel.id, reel.caption)}
                          title="Delete Video"
                          className="min-h-[36px] min-w-[36px] rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= STORE & GIFTS MANAGEMENT TAB ================= */}
          {tab === 'store' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {(
                    [
                      { id: 'gift', label: 'Gifts', icon: Gift },
                      { id: 'frame', label: 'VIP Frames', icon: Crown },
                      { id: 'tag', label: 'VIP Tags', icon: ShoppingBag },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setStoreSubTab(id);
                        setItemFormOpen(false);
                      }}
                      className={`min-h-[40px] px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                        storeSubTab === id
                          ? 'bg-[#F5C451] text-[#140D04]'
                          : 'bg-[#151026] text-[#B8AED1]'
                      }`}
                    >
                      <Icon className="w-4 h-4" /> {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={openCreateItemForm}
                  className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Add Custom {storeSubTab.toUpperCase()}
                </button>
              </div>

              {itemFormOpen && storeSubTab === 'gift' && (
                <SuperAdminGiftStudio
                  initialItem={editingGiftItem}
                  onClose={() => {
                    setItemFormOpen(false);
                    setEditingGiftItem(null);
                  }}
                  onSaved={() => {
                    setItemFormOpen(false);
                    setEditingGiftItem(null);
                  }}
                  onDelete={
                    editingGiftItem
                      ? () => handlePermanentDeleteStoreItem(editingGiftItem)
                      : undefined
                  }
                />
              )}

              {itemFormOpen && storeSubTab !== 'gift' && (
                <form
                  onSubmit={handleSaveStoreItem}
                  className="rounded-2xl bg-[#1A1332] border border-[#F5C451]/40 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[#F5C451]">
                      {editItemId ? `Edit ${storeSubTab}` : `Create New ${storeSubTab}`}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setItemFormOpen(false)}
                      className="text-xs text-[#9B8FC0] hover:text-white cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={itemName}
                      onChange={(e) => setItemName(e.target.value)}
                      placeholder="Item Name"
                      className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                    />
                    <input
                      type="text"
                      maxLength={140}
                      value={itemSubtitle}
                      onChange={(e) => setItemSubtitle(e.target.value)}
                      placeholder="Subtitle / Description"
                      className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                    />
                    <input
                      type="number"
                      min={0}
                      required
                      value={itemPrice}
                      onChange={(e) => setItemPrice(Number(e.target.value) || 0)}
                      placeholder="Price (Coins)"
                      className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-[#F5C451]"
                    />
                    {storeSubTab === 'frame' && (
                      <input
                        type="number"
                        min={0}
                        max={12}
                        value={itemVip}
                        onChange={(e) => setItemVip(Number(e.target.value) || 0)}
                        placeholder="VIP Required (0-12)"
                        className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center gap-2 text-xs text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={itemEnabled}
                        onChange={(e) => setItemEnabled(e.target.checked)}
                        className="accent-[#F5C451]"
                      />
                      Visible in Store &amp; Gift Tray
                    </label>
                    <button
                      type="submit"
                      className="min-h-[40px] px-5 rounded-xl bg-[#F5C451] text-[#140D04] font-bold text-xs cursor-pointer"
                    >
                      Save Item Live
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {catalogItemsForAdmin.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-2xl bg-[#151026] border p-4 flex flex-col justify-between gap-3 ${
                      item.enabled ? 'border-white/10' : 'border-rose-500/35 opacity-65'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {item.itemType === 'gift' && (
                        <GiftThumbnail
                          gift={{
                            name: item.name,
                            symbol: item.symbol,
                            accentGradient: item.gradient,
                            thumbnailUrl: item.thumbnailUrl,
                          }}
                          sizeClass="w-12 h-12 shrink-0"
                          iconClass="w-6 h-6"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-white truncate">{item.name}</h4>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                              item.enabled
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {item.enabled ? 'Active' : 'Hidden'}
                          </span>
                        </div>
                        <p className="text-xs text-[#9B8FC0] mt-0.5 line-clamp-2">
                          {item.subtitle}
                        </p>
                        <p className="font-mono-num text-xs text-[#F5C451] mt-1.5">
                          {item.price.toLocaleString()} Coins
                          {item.itemType === 'gift' && ` · +${item.charmValue.toLocaleString()} Charm`}
                          {item.itemType === 'frame' && ` · VIP ${item.vipRequired}+`}
                        </p>
                        {item.itemType === 'gift' && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1">
                            {item.animationUrl ? (
                              <span className="px-1.5 py-0.5 rounded bg-[#9B5CFF]/20 border border-[#C084FC]/35 text-[9px] font-bold uppercase text-[#E9D5FF]">
                                {(item.animationFormat || 'FX').toUpperCase()} ·{' '}
                                {item.animationDurationSec || 5}s
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-white/6 text-[9px] font-semibold text-[#9B8FC0]">
                                Default FX
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded bg-white/6 text-[9px] font-semibold text-[#C8BEE3]">
                              {item.displayMode === 'full_screen'
                                ? 'Full Screen'
                                : `Party ${item.partyHeightPercent ?? 60}% / Live ${
                                    item.liveHeightPercent ?? 50
                                  }%`}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white/6 text-[9px] font-semibold text-[#C8BEE3]">
                              {item.layerMode === 'behind_seats' ? 'Behind Seats' : 'Above Seats'}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {confirmDeleteItemId === item.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handlePermanentDeleteStoreItem(item)}
                            className="flex-1 min-h-[36px] rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
                          >
                            Confirm Permanent Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteItemId(null)}
                            className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditItemForm(item)}
                            className="flex-1 min-h-[36px] rounded-xl bg-white/8 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
                          >
                            {item.itemType === 'gift' ? 'Open Gift Studio' : 'Edit'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleStoreItemEnabled(item)}
                            className="min-h-[36px] px-3 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-bold text-[#F5C451] cursor-pointer"
                          >
                            {item.enabled ? 'Hide' : 'Show'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteItemId(item.id)}
                            title="Delete permanently"
                            aria-label={`Delete ${item.name} permanently`}
                            className="min-h-[36px] min-w-[36px] rounded-xl bg-rose-500/18 hover:bg-rose-500/30 border border-rose-400/35 text-rose-300 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ================= WITHDRAWALS MANAGEMENT TAB ================= */}
          {tab === 'withdrawals' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 overflow-x-auto">
                {(['pending', 'approved', 'rejected', 'all'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setWdFilter(f)}
                    className={`min-h-[40px] px-4 rounded-xl text-xs font-bold capitalize cursor-pointer ${
                      wdFilter === f
                        ? 'bg-[#F5C451] text-[#140D04]'
                        : 'bg-[#151026] text-[#B8AED1]'
                    }`}
                  >
                    {f} ({f === 'all' ? withdrawals.length : withdrawals.filter((w) => w.status === f).length})
                  </button>
                ))}
              </div>

              <div className="space-y-3">
                {withdrawals
                  .filter((w) => wdFilter === 'all' || w.status === wdFilter)
                  .map((wd) => (
                    <div
                      key={wd.id}
                      className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-white">
                              {wd.displayName || wd.accountTitle}
                            </span>
                            {wd.angelId && (
                              <span className="text-[11px] font-mono-num text-[#F5C451]">
                                {wd.angelId}
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                wd.status === 'approved'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : wd.status === 'rejected'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {wd.status}
                            </span>
                          </div>
                          <p className="text-xs text-[#C8BEE3] mt-1 font-mono-num">
                            {wd.method.toUpperCase()}
                            {wd.bankName ? ` (${wd.bankName})` : ''} · {wd.accountTitle} ·{' '}
                            {wd.accountNumber}
                          </p>
                        </div>
                        <div className="text-left sm:text-right">
                          <p className="font-mono-num text-lg font-bold text-emerald-300">
                            PKR {wd.amountPkr.toLocaleString()}
                          </p>
                          <p className="text-[11px] font-mono-num text-[#C084FC]">
                            {wd.diamonds.toLocaleString()} Diamonds
                          </p>
                        </div>
                      </div>

                      {wd.status === 'pending' ? (
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-white/8">
                          <input
                            type="text"
                            maxLength={200}
                            value={rejectReasons[wd.id] || ''}
                            onChange={(e) =>
                              setRejectReasons((prev) => ({ ...prev, [wd.id]: e.target.value }))
                            }
                            placeholder="Optional admin note / transaction ref / rejection reason"
                            className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#0B0814] border border-white/10 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => void handleProcessWithdrawal(wd, 'approved')}
                            className="min-h-[38px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#071910] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" /> Approve &amp; Mark Paid
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleProcessWithdrawal(wd, 'rejected')}
                            className="min-h-[38px] px-4 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/45 text-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" /> Reject &amp; Refund
                          </button>
                        </div>
                      ) : (
                        wd.adminNote && (
                          <p className="text-[11px] text-[#9B8FC0] pt-1 border-t border-white/6">
                            Admin Note: {wd.adminNote}
                          </p>
                        )
                      )}
                    </div>
                  ))}
                {withdrawals.filter((w) => wdFilter === 'all' || w.status === wdFilter).length ===
                  0 && (
                  <p className="text-center text-xs text-[#9B8FC0] py-10">
                    No withdrawal requests in this view.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ================= KYC VERIFICATION TAB ================= */}
          {tab === 'kyc' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 overflow-x-auto">
                {(['pending', 'verified', 'rejected', 'all'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setKycFilter(f)}
                    className={`min-h-[40px] px-4 rounded-xl text-xs font-bold capitalize cursor-pointer ${
                      kycFilter === f
                        ? 'bg-[#F5C451] text-[#140D04]'
                        : 'bg-[#151026] text-[#B8AED1]'
                    }`}
                  >
                    {f} ({f === 'all' ? kycRequests.length : kycRequests.filter((k) => k.status === f).length})
                  </button>
                ))}
              </div>

              <div className="space-y-3">
                {kycRequests
                  .filter((k) => kycFilter === 'all' || k.status === kycFilter)
                  .map((kyc) => (
                    <div
                      key={kyc.id}
                      className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-white">{kyc.fullName}</span>
                            <span className="text-xs font-mono-num text-[#F5C451]">
                              {kyc.angelId}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                kyc.status === 'verified'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : kyc.status === 'rejected'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {kyc.status}
                            </span>
                          </div>
                          <p className="text-xs text-[#C8BEE3] font-mono-num">
                            {kyc.documentType.toUpperCase()}: {kyc.documentNumber} · {kyc.country}
                          </p>
                          <p className="text-[11px] text-[#9B8FC0]">
                            Account: {kyc.displayName} ({kyc.email})
                            {kyc.idDocNote ? ` · Note: ${kyc.idDocNote}` : ''}
                          </p>
                        </div>
                      </div>

                      {kyc.status === 'pending' ? (
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-white/8">
                          <input
                            type="text"
                            maxLength={200}
                            value={rejectReasons[kyc.id] || ''}
                            onChange={(e) =>
                              setRejectReasons((prev) => ({ ...prev, [kyc.id]: e.target.value }))
                            }
                            placeholder="Rejection reason (if rejecting)"
                            className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#0B0814] border border-white/10 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => void handleProcessKyc(kyc, 'verified')}
                            className="min-h-[38px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#071910] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" /> Approve KYC
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleProcessKyc(kyc, 'rejected')}
                            className="min-h-[38px] px-4 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/45 text-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" /> Reject KYC
                          </button>
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#9B8FC0] pt-1 border-t border-white/6">
                          Reviewed by: {kyc.reviewedBy || 'Super Admin'}
                          {kyc.rejectionReason ? ` · Reason: ${kyc.rejectionReason}` : ''}
                        </p>
                      )}
                    </div>
                  ))}
                {kycRequests.filter((k) => kycFilter === 'all' || k.status === kycFilter).length ===
                  0 && (
                  <p className="text-center text-xs text-[#9B8FC0] py-10">
                    No KYC requests in this category.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ================= APP SETTINGS & DEVICE BANS TAB ================= */}
          {tab === 'settings' && (
            <div className="space-y-6">
              <SuperAdminEngineSwitcher
                settings={settingsDraft}
                rooms={rooms}
                onSyncedDraft={(patch) => setSettingsDraft((s) => ({ ...s, ...patch }))}
              />

              <form
                onSubmit={handleSaveSettings}
                className="rounded-2xl bg-[#151026] border border-[#F5C451]/25 p-5 space-y-5"
              >
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
                  <Settings className="w-4 h-4" /> Global Angel Live Settings
                </h3>

                {/* Maintenance & Global Banner */}
                <div className="space-y-3">
                  <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0D0919] border border-white/8 cursor-pointer">
                    <div>
                      <p className="text-xs font-bold text-white">Maintenance Mode</p>
                      <p className="text-[11px] text-[#9B8FC0]">
                        Lock app for regular users with maintenance notice (Super Admins bypass).
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={settingsDraft.maintenanceMode}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, maintenanceMode: e.target.checked }))
                      }
                      className="w-5 h-5 accent-rose-500"
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-[#C8BEE3]">
                        Maintenance Message
                      </label>
                      <input
                        type="text"
                        maxLength={240}
                        value={settingsDraft.maintenanceMessage}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, maintenanceMessage: e.target.value }))
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-[#C8BEE3]">
                        Live Announcement Banner (Leave blank to hide)
                      </label>
                      <input
                        type="text"
                        maxLength={200}
                        value={settingsDraft.announcementBanner}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, announcementBanner: e.target.value }))
                        }
                        placeholder="e.g. Weekend PK Championship Live Tonight!"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Economy Settings */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-[#C8BEE3]">
                      PKR per 100,000 Coins
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={1000000}
                      value={settingsDraft.coinPricePkrPer100k}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({
                          ...s,
                          coinPricePkrPer100k: Number(e.target.value) || 5000,
                        }))
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-[#F5C451]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-[#C8BEE3]">
                      Host Gift Share (%)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={95}
                      value={settingsDraft.hostGiftSharePercent}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({
                          ...s,
                          hostGiftSharePercent: Number(e.target.value) || 60,
                        }))
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-emerald-300"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-[#C8BEE3]">
                      Min Withdrawal Diamonds
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={10000000}
                      value={settingsDraft.minWithdrawalDiamonds}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({
                          ...s,
                          minWithdrawalDiamonds: Number(e.target.value) || 10000,
                        }))
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-[#C084FC]"
                    />
                  </div>
                </div>

                {/* Feature Switches */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      { key: 'requireKycForWithdrawal', label: 'Require KYC for Withdrawals' },
                      { key: 'allowLiveStreaming', label: 'Allow Solo Live & 1v1 PK' },
                      { key: 'allowPartyRooms', label: 'Allow Party Voice Rooms' },
                      { key: 'allowVideoUploads', label: 'Allow Short Video Uploads' },
                      { key: 'allowNewSignups', label: 'Allow New Signups' },
                    ] as const
                  ).map(({ key, label }) => (
                    <label
                      key={key}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#0D0919] border border-white/8 text-xs text-white cursor-pointer"
                    >
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(settingsDraft[key])}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, [key]: e.target.checked }))
                        }
                        className="w-4 h-4 accent-[#F5C451]"
                      />
                    </label>
                  ))}
                </div>

                {/* App Updates & Play Store Force-Update Control */}
                <div className="rounded-2xl bg-[#0D0919] border border-[#F5C451]/30 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
                        <RefreshCw className="w-3.5 h-3.5" /> App Updates &amp; Play Store Version Gate
                      </h4>
                      <p className="text-[11px] text-[#9B8FC0] mt-0.5">
                        Current running build: <span className="font-mono-num font-bold text-white">v{APP_VERSION}</span> (Android Build <span className="font-mono-num font-bold text-emerald-300">#{APP_VERSION_CODE}</span>)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsDraft((s) => ({
                          ...s,
                          latestWebVersion: APP_VERSION,
                          latestAndroidVersion: APP_VERSION,
                          latestAndroidVersionCode: APP_VERSION_CODE,
                          playStoreUrl: s.playStoreUrl || DEFAULT_PLAY_STORE_URL,
                        }))
                      }
                      className="min-h-[34px] px-3 rounded-xl bg-[#F5C451]/15 hover:bg-[#F5C451]/25 border border-[#F5C451]/35 text-[11px] font-bold text-[#F5C451] cursor-pointer"
                    >
                      Sync to v{APP_VERSION} (#{APP_VERSION_CODE})
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-[#C8BEE3]">
                        Latest Web Version
                      </label>
                      <input
                        type="text"
                        maxLength={24}
                        value={settingsDraft.latestWebVersion ?? APP_VERSION}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, latestWebVersion: e.target.value }))
                        }
                        placeholder={APP_VERSION}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-[#F5C451]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-[#C8BEE3]">
                        Play Store Live Version
                      </label>
                      <input
                        type="text"
                        maxLength={24}
                        value={settingsDraft.latestAndroidVersion ?? APP_VERSION}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, latestAndroidVersion: e.target.value }))
                        }
                        placeholder={APP_VERSION}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-emerald-300"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-[#C8BEE3]">
                        Play Store Version Code
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100000}
                        value={settingsDraft.latestAndroidVersionCode ?? APP_VERSION_CODE}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({
                            ...s,
                            latestAndroidVersionCode: Number(e.target.value) || APP_VERSION_CODE,
                          }))
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-emerald-300"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#0B0814] border border-white/10 text-xs text-white cursor-pointer">
                      <div>
                        <span className="font-semibold block">Block Older Play Store Builds</span>
                        <span className="text-[10px] text-[#9B8FC0]">
                          Forces Android users to update on Play Store first
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={settingsDraft.forceAndroidUpdate !== false}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, forceAndroidUpdate: e.target.checked }))
                        }
                        className="w-4 h-4 accent-[#F5C451] shrink-0"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#0B0814] border border-white/10 text-xs text-white cursor-pointer">
                      <div>
                        <span className="font-semibold block">Force Web Refresh Window</span>
                        <span className="text-[10px] text-[#9B8FC0]">
                          Hides &quot;Later&quot; button on Web update popup
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(settingsDraft.forceWebUpdate)}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, forceWebUpdate: e.target.checked }))
                        }
                        className="w-4 h-4 accent-[#F5C451] shrink-0"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-[#C8BEE3]">
                        Google Play Store App URL
                      </label>
                      <input
                        type="url"
                        maxLength={300}
                        value={settingsDraft.playStoreUrl ?? DEFAULT_PLAY_STORE_URL}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, playStoreUrl: e.target.value }))
                        }
                        placeholder={DEFAULT_PLAY_STORE_URL}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-[#C8BEE3]">
                        What&apos;s New / Release Notes (Shown in Update Window)
                      </label>
                      <input
                        type="text"
                        maxLength={400}
                        value={settingsDraft.updateReleaseNotes ?? ''}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, updateReleaseNotes: e.target.value }))
                        }
                        placeholder="e.g. New Party VIP Seat, Private PIN Rooms & performance upgrades"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                      />
                    </div>
                  </div>

                  <p className="text-[10px] text-[#9B8FC0] leading-relaxed">
                    Raise <strong className="text-emerald-300">Play Store Live Version / Code</strong> after Google Play approves &amp; publishes your new release so older Play Store apps immediately prompt users to update first.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={savingSettings}
                  className="min-h-[44px] px-6 rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-xs cursor-pointer hover:brightness-110 disabled:opacity-60"
                >
                  {savingSettings ? 'Saving Settings...' : 'Save Global App Settings'}
                </button>
              </form>

              {/* Device Bans Manager */}
              <section className="rounded-2xl bg-[#151026] border border-rose-500/25 p-5 space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4" /> Banned Devices Registry ({bannedDevices.length})
                </h3>

                <form
                  onSubmit={handleManualBanDevice}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                >
                  <input
                    type="text"
                    required
                    value={manualDeviceId}
                    onChange={(e) => setManualDeviceId(e.target.value)}
                    placeholder="Device ID (e.g. dev_...)"
                    className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                  />
                  <input
                    type="text"
                    value={manualDeviceReason}
                    onChange={(e) => setManualDeviceReason(e.target.value)}
                    placeholder="Ban Reason"
                    className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/45 text-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Ban className="w-4 h-4" /> Ban Device ID
                  </button>
                </form>

                <div className="space-y-2">
                  {bannedDevices.map((dev) => (
                    <div
                      key={dev.deviceId}
                      className="rounded-xl bg-[#0D0919] border border-white/8 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono-num font-bold text-rose-200 truncate">
                          {dev.deviceId}
                        </p>
                        <p className="text-[11px] text-[#9B8FC0] truncate">
                          User: {dev.targetName || 'Unknown'} · {dev.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleUnbanDevice(dev)}
                        className="min-h-[34px] px-3 rounded-lg bg-emerald-500/18 hover:bg-emerald-500/30 text-emerald-200 text-xs font-bold shrink-0 cursor-pointer"
                      >
                        Unban
                      </button>
                    </div>
                  ))}
                  {bannedDevices.length === 0 && (
                    <p className="text-xs text-[#9B8FC0]">No banned devices.</p>
                  )}
                </div>
              </section>

              {/* Global Set to Zero — App Reset Center */}
              <section className="rounded-2xl bg-gradient-to-br from-[#230C18] via-[#170E24] to-[#130D20] border border-rose-500/40 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                      <RotateCcw className="w-4 h-4" /> Global Set to Zero — Full App Reset
                    </h3>
                    <p className="text-xs text-[#D2C7EA] mt-1">
                      Instantly reset all users&apos; Levels, VIP/SVIP, Coins Wallet, Earnings /
                      Diamonds Wallet, and Rankings to <span className="font-mono-num font-bold text-rose-200">0</span> across the entire app.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setZeroLevels(true);
                      setZeroVip(true);
                      setZeroCoins(true);
                      setZeroEarnings(true);
                      setZeroRankings(true);
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-white/8 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-white shrink-0 cursor-pointer self-start sm:self-center"
                  >
                    Select All
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[#0D0919] border border-white/10 cursor-pointer hover:border-rose-400/40">
                    <div>
                      <p className="text-xs font-bold text-white">All Users&apos; Levels &amp; XP</p>
                      <p className="text-[11px] text-[#9B8FC0]">
                        Sets <span className="font-mono-num text-rose-200">level = 0</span> and{' '}
                        <span className="font-mono-num text-rose-200">xp = 0</span> on every profile.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={zeroLevels}
                      onChange={(e) => setZeroLevels(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-rose-500 shrink-0"
                    />
                  </label>

                  <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[#0D0919] border border-white/10 cursor-pointer hover:border-rose-400/40">
                    <div>
                      <p className="text-xs font-bold text-white">All Users&apos; VIP &amp; Super VIP</p>
                      <p className="text-[11px] text-[#9B8FC0]">
                        Sets <span className="font-mono-num text-rose-200">vipLevel = 0</span> &amp;{' '}
                        <span className="font-mono-num text-rose-200">superVipLevel = 0</span> (keep
                        Levels checked for full VIP 0).
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={zeroVip}
                      onChange={(e) => setZeroVip(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-rose-500 shrink-0"
                    />
                  </label>

                  <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[#0D0919] border border-white/10 cursor-pointer hover:border-rose-400/40">
                    <div>
                      <p className="text-xs font-bold text-white">All Users&apos; Coins Wallet</p>
                      <p className="text-[11px] text-[#9B8FC0]">
                        Sets <span className="font-mono-num text-[#F5C451]">coins = 0</span> for all
                        user accounts.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={zeroCoins}
                      onChange={(e) => setZeroCoins(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-rose-500 shrink-0"
                    />
                  </label>

                  <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[#0D0919] border border-white/10 cursor-pointer hover:border-rose-400/40">
                    <div>
                      <p className="text-xs font-bold text-white">
                        All Users&apos; Earnings &amp; Diamonds Wallet
                      </p>
                      <p className="text-[11px] text-[#9B8FC0]">
                        Sets <span className="font-mono-num text-[#C084FC]">diamonds = 0</span> and
                        clears the gift earnings ledger.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={zeroEarnings}
                      onChange={(e) => setZeroEarnings(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-rose-500 shrink-0"
                    />
                  </label>

                  <label className="sm:col-span-2 flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[#0D0919] border border-white/10 cursor-pointer hover:border-rose-400/40">
                    <div>
                      <p className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Trophy className="w-3.5 h-3.5 text-[#F5C451]" />
                        All App Rankings &amp; Leaderboards
                      </p>
                      <p className="text-[11px] text-[#9B8FC0]">
                        Resets every user&apos;s Charm Ranking (<span className="font-mono-num">charmPoints = 0</span>),
                        all Agency Monthly Charm (<span className="font-mono-num">0</span>), and live
                        room Top Contributors / PK scores.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={zeroRankings}
                      onChange={(e) => setZeroRankings(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-rose-500 shrink-0"
                    />
                  </label>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <p className="text-[11px] text-rose-200/85 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    Accounts, login credentials, rooms, and videos stay intact — only selected balances
                    &amp; rankings reset to 0.
                  </p>
                  <button
                    type="button"
                    disabled={!hasAnyZeroTargetSelected || zeroRunning}
                    onClick={() => {
                      setZeroConfirmInput('');
                      setZeroConfirmOpen(true);
                    }}
                    className="min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-white font-extrabold text-xs flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Set All Selected to Zero
                  </button>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Global Set to Zero Confirmation Modal */}
      {zeroConfirmOpen && (
        <div className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#150E24] border border-rose-500/50 shadow-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/45 text-rose-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </span>
                <div>
                  <h4 className="text-sm font-extrabold text-white">Confirm Global Set to Zero</h4>
                  <p className="text-[11px] text-rose-300">
                    This will immediately affect ALL users across the app.
                  </p>
                </div>
              </div>
              {!zeroRunning && (
                <button
                  type="button"
                  onClick={() => setZeroConfirmOpen(false)}
                  className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="rounded-xl bg-[#0C0817] border border-white/10 p-3 space-y-1.5 text-xs text-[#DFD6F5]">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5C451]">
                Will be reset to 0 for ALL users ({profiles.length}+ accounts):
              </p>
              <ul className="space-y-1 text-[11px] text-[#C8BEE3]">
                {zeroLevels && <li>• User Levels &amp; XP → 0</li>}
                {zeroVip && <li>• VIP &amp; Super VIP Tiers → 0</li>}
                {zeroCoins && <li>• Coins Wallet Balance → 0</li>}
                {zeroEarnings && <li>• Earnings / Diamonds Wallet &amp; Ledger → 0</li>}
                {zeroRankings && (
                  <li>• Charm Rankings, Agency Monthly Charm &amp; Room Leaderboards → 0</li>
                )}
              </ul>
            </div>

            {zeroRunning ? (
              <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-3.5 py-3 text-xs text-rose-100 font-semibold flex items-center gap-2.5">
                <RotateCcw className="w-4 h-4 animate-spin shrink-0 text-rose-300" />
                <span>{zeroStatusText || 'Resetting app data to zero...'}</span>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-[11px] font-semibold text-[#D7CEF0] block">
                  Type <span className="font-mono-num font-extrabold text-rose-300">ZERO</span> below
                  to confirm:
                </label>
                <input
                  type="text"
                  autoFocus
                  value={zeroConfirmInput}
                  onChange={(e) => setZeroConfirmInput(e.target.value)}
                  placeholder="Type ZERO"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0814] border border-rose-500/40 text-sm font-mono-num font-bold tracking-widest text-white uppercase focus:outline-none focus:border-rose-400"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={zeroRunning}
                onClick={() => setZeroConfirmOpen(false)}
                className="min-h-[40px] px-4 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-bold text-[#D7CEF0] cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={zeroRunning || zeroConfirmInput.trim().toUpperCase() !== 'ZERO'}
                onClick={() => void handleGlobalSetToZero()}
                className="min-h-[40px] px-5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-xs font-extrabold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {zeroRunning ? 'Resetting...' : 'Confirm Set to Zero'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* User Editor Modal */}
      <SuperAdminUserEditor
        profile={editingProfile}
        privateRecord={editingPrivate}
        agencies={agencies}
        bannedDevices={bannedDevices}
        onClose={() => setEditingUid(null)}
      />
    </div>
  );
};
