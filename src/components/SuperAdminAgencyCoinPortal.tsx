import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  BarChart3,
  Building2,
  CheckCircle2,
  Coins,
  ExternalLink,
  FileCheck2,
  KeyRound,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { clampString, db, sanitizeId } from '../firebase';
import { useAngelLive } from '../context/AngelLiveContext';
import { ASSETS } from '../data/angelCatalog';
import { AngelAvatar } from './AngelAvatar';
import { buildWhatsAppUrl, formatFirestoreDateTime } from '../utils/pinHash';
import type {
  AdminAuditLog,
  Agency,
  AgencyApplication,
  CoinSellerAgency,
  CoinSellerTransaction,
  HostTarget,
  PortalAccountStatus,
  PublicProfile,
} from '../types/angel';

export type SuperAdminPortalSubTab =
  | 'host_agencies'
  | 'coin_sellers'
  | 'applications'
  | 'allocation'
  | 'reports';

interface SuperAdminAgencyCoinPortalProps {
  initialSubTab?: SuperAdminPortalSubTab;
  profiles: PublicProfile[];
  agencies: Agency[];
  auditLogs: AdminAuditLog[];
}

const ACTIVATION_REQUIRED = 1000000;
const ALLOCATION_PRESETS = [100000, 500000, 1000000, 5000000, 10000000];

export const SuperAdminAgencyCoinPortal: React.FC<SuperAdminAgencyCoinPortalProps> = ({
  initialSubTab = 'host_agencies',
  profiles,
  agencies,
  auditLogs,
}) => {
  const {
    firebaseUser,
    isSuperAdmin,
    hasAdminPerm,
    createAppNotification,
    logAdminAction,
    showToast,
  } = useAngelLive();

  const [subTab, setSubTab] = useState<SuperAdminPortalSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  // Live datasets
  const [coinSellers, setCoinSellers] = useState<CoinSellerAgency[]>([]);
  const [applications, setApplications] = useState<AgencyApplication[]>([]);
  const [coinTransactions, setCoinTransactions] = useState<CoinSellerTransaction[]>([]);
  const [hostTargets, setHostTargets] = useState<HostTarget[]>([]);

  // Search & filters
  const [hostSearch, setHostSearch] = useState('');
  const [sellerSearch, setSellerSearch] = useState('');
  const [appStatusFilter, setAppStatusFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [appTypeFilter, setAppTypeFilter] = useState<'all' | 'host_agency' | 'coin_seller'>('all');
  const [txFilter, setTxFilter] = useState<'all' | 'allocation' | 'transfer' | 'deduction'>('all');

  // Status reason & inline confirmations
  const [statusReasonInput, setStatusReasonInput] = useState<Record<string, string>>({});
  const [appReviewNotes, setAppReviewNotes] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create / Edit Host Agency state
  const [newHostAgencyName, setNewHostAgencyName] = useState('');
  const [newHostAgencyTagline, setNewHostAgencyTagline] = useState('');
  const [newHostAgencyWa, setNewHostAgencyWa] = useState('');
  const [newHostAgencyOwnerUid, setNewHostAgencyOwnerUid] = useState('');
  const [editingAgency, setEditingAgency] = useState<Agency | null>(null);
  const [editAgencyName, setEditAgencyName] = useState('');
  const [editAgencyTagline, setEditAgencyTagline] = useState('');
  const [editAgencyWa, setEditAgencyWa] = useState('');
  const [editAgencyMembers, setEditAgencyMembers] = useState(1);
  const [editAgencyCharm, setEditAgencyCharm] = useState(0);

  // Create Coin Seller Agency state
  const [newSellerOwnerUid, setNewSellerOwnerUid] = useState('');
  const [newSellerName, setNewSellerName] = useState('');
  const [newSellerWa, setNewSellerWa] = useState('');
  const [newSellerActivate1M, setNewSellerActivate1M] = useState(true);

  // Coin Allocation state
  const [allocSellerId, setAllocSellerId] = useState('');
  const [allocMode, setAllocMode] = useState<'allocation' | 'deduction'>('allocation');
  const [allocAmount, setAllocAmount] = useState<number>(1000000);
  const [allocNote, setAllocNote] = useState('');
  const [allocRunning, setAllocRunning] = useState(false);

  const canManageHostAgencies = isSuperAdmin || hasAdminPerm('agencies.manage');
  const canReviewApplications =
    isSuperAdmin || hasAdminPerm('agencies.applications') || hasAdminPerm('agencies.manage');
  const canManageCoinSellers = isSuperAdmin || hasAdminPerm('coin_sellers.manage');
  const canAllocateCoins = isSuperAdmin || hasAdminPerm('coin_sellers.allocate');

  useEffect(() => {
    const ignoreErr = () => {};
    const unsubs: Array<() => void> = [
      onSnapshot(
        query(collection(db, 'coin_sellers'), limit(120)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as CoinSellerAgency);
          list.sort((a, b) => (b.coinBalance || 0) - (a.coinBalance || 0));
          setCoinSellers(list);
        },
        ignoreErr
      ),
      onSnapshot(
        query(collection(db, 'agency_applications'), limit(120)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as AgencyApplication);
          list.sort((a, b) => b.id.localeCompare(a.id));
          setApplications(list);
        },
        ignoreErr
      ),
      onSnapshot(
        query(collection(db, 'coin_transactions'), limit(150)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as CoinSellerTransaction);
          list.sort((a, b) => b.id.localeCompare(a.id));
          setCoinTransactions(list);
        },
        ignoreErr
      ),
      onSnapshot(
        query(collection(db, 'host_targets'), limit(150)),
        (snap) => {
          setHostTargets(snap.docs.map((d) => d.data() as HostTarget));
        },
        ignoreErr
      ),
    ];
    return () => {
      unsubs.forEach((u) => u());
    };
  }, []);

  const pendingAppsCount = useMemo(
    () => applications.filter((a) => a.status === 'pending').length,
    [applications]
  );

  const filteredHostAgencies = useMemo(() => {
    const q = hostSearch.trim().toLowerCase();
    if (!q) return agencies;
    return agencies.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.ownerName.toLowerCase().includes(q) ||
        (a.whatsappNumber || '').toLowerCase().includes(q)
    );
  }, [agencies, hostSearch]);

  const filteredCoinSellers = useMemo(() => {
    const q = sellerSearch.trim().toLowerCase();
    if (!q) return coinSellers;
    return coinSellers.filter(
      (s) =>
        s.agencyName.toLowerCase().includes(q) ||
        s.ownerName.toLowerCase().includes(q) ||
        s.ownerAngelId.toLowerCase().includes(q) ||
        (s.whatsappNumber || '').toLowerCase().includes(q)
    );
  }, [coinSellers, sellerSearch]);

  const filteredApplications = useMemo(() => {
    return applications.filter((a) => {
      if (appStatusFilter !== 'all' && a.status !== appStatusFilter) return false;
      if (appTypeFilter !== 'all' && a.type !== appTypeFilter) return false;
      return true;
    });
  }, [applications, appStatusFilter, appTypeFilter]);

  const filteredTransactions = useMemo(() => {
    if (txFilter === 'all') return coinTransactions;
    return coinTransactions.filter((t) => t.type === txFilter);
  }, [coinTransactions, txFilter]);

  const selectedAllocSeller = useMemo(
    () => coinSellers.find((s) => s.id === allocSellerId) || null,
    [coinSellers, allocSellerId]
  );

  const analytics = useMemo(() => {
    const activeHostAgencies = agencies.filter((a) => (a.status || 'active') === 'active').length;
    const lockedHostAgencies = agencies.length - activeHostAgencies;
    const totalHostRoster = agencies.reduce((s, a) => s + (a.membersCount || 0), 0);
    const totalAgencyCharm = agencies.reduce((s, a) => s + (a.monthlyCharm || 0), 0);

    const activeSellers = coinSellers.filter((s) => s.status === 'active').length;
    const activated1MSellers = coinSellers.filter((s) => s.activated).length;
    const totalAllocatedCoins = coinSellers.reduce((s, c) => s + (c.totalAllocated || 0), 0);
    const totalDistributedCoins = coinSellers.reduce((s, c) => s + (c.totalDistributed || 0), 0);
    const totalRemainingStock = coinSellers.reduce((s, c) => s + (c.coinBalance || 0), 0);

    const completedTargets = hostTargets.filter((t) => t.status === 'completed').length;
    const activeTargets = hostTargets.filter((t) => t.status === 'active').length;

    return {
      activeHostAgencies,
      lockedHostAgencies,
      totalHostRoster,
      totalAgencyCharm,
      activeSellers,
      activated1MSellers,
      totalAllocatedCoins,
      totalDistributedCoins,
      totalRemainingStock,
      completedTargets,
      activeTargets,
    };
  }, [agencies, coinSellers, hostTargets]);

  const agencyAuditLogs = useMemo(() => {
    return auditLogs.filter(
      (l) =>
        l.action.includes('agency') ||
        l.action.includes('coin_seller') ||
        l.action.includes('coin_') ||
        l.action.includes('application')
    );
  }, [auditLogs]);

  // ================= HOST AGENCY HANDLERS =================
  const handleCreateHostAgency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageHostAgencies) return;
    const cleanName = clampString(newHostAgencyName.trim(), 80);
    if (cleanName.length < 2) {
      showToast('Agency Name must be at least 2 characters.', 'error');
      return;
    }
    const ownerProfile = profiles.find((p) => p.uid === newHostAgencyOwnerUid);
    const ownerId = ownerProfile?.uid || firebaseUser?.uid || '';
    const ownerName = ownerProfile?.displayName || 'Angel Live Admin';
    if (!ownerId) return;

    const id = sanitizeId(`agency_${Date.now()}`);
    const payload: Agency = {
      id,
      name: cleanName,
      tagline: clampString(newHostAgencyTagline.trim() || 'Official Angel Live Host Agency', 160),
      ownerId,
      ownerName: clampString(ownerName, 60),
      bannerUrl: ASSETS.agencyBanner,
      visibility: 'public',
      membersCount: 1,
      monthlyCharm: 0,
      status: 'active',
      statusReason: '',
      whatsappNumber: clampString(newHostAgencyWa.trim(), 24),
    };

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'agencies', id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (ownerProfile) {
        batch.update(doc(db, 'public_profiles', ownerProfile.uid), {
          agencyId: id,
          agencyName: cleanName,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await logAdminAction('create_host_agency', id, `Created Host Agency "${cleanName}" for ${ownerName}`);
      if (ownerProfile && ownerProfile.uid !== firebaseUser?.uid) {
        void createAppNotification({
          recipientUid: ownerProfile.uid,
          type: 'system',
          title: 'Host Agency Portal Activated!',
          body: `Super Admin created "${cleanName}" with you as Agency Owner.`,
          targetId: id,
          targetRoute: 'profile',
        });
      }
      setNewHostAgencyName('');
      setNewHostAgencyTagline('');
      setNewHostAgencyWa('');
      setNewHostAgencyOwnerUid('');
      showToast(`Host Agency "${cleanName}" created`, 'gold');
    } catch {
      showToast('Failed to create Host Agency.', 'error');
    }
  };

  const handleSaveHostAgencyEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAgency || !canManageHostAgencies) return;
    try {
      await updateDoc(doc(db, 'agencies', editingAgency.id), {
        name: clampString(editAgencyName.trim(), 80),
        tagline: clampString(editAgencyTagline.trim(), 160),
        whatsappNumber: clampString(editAgencyWa.trim(), 24),
        membersCount: Math.max(1, Math.floor(editAgencyMembers)),
        monthlyCharm: Math.max(0, Math.floor(editAgencyCharm)),
        updatedAt: serverTimestamp(),
      });
      await logAdminAction('edit_host_agency', editingAgency.id, `Updated Host Agency "${editAgencyName}"`);
      setEditingAgency(null);
      showToast('Host Agency updated', 'gold');
    } catch {
      showToast('Failed to update Host Agency.', 'error');
    }
  };

  const handleSetHostAgencyStatus = async (ag: Agency, nextStatus: PortalAccountStatus) => {
    if (!canManageHostAgencies) return;
    setBusyId(ag.id);
    const reason = clampString(
      (statusReasonInput[ag.id] || '').trim() ||
        (nextStatus === 'active'
          ? ''
          : nextStatus === 'frozen'
          ? 'Temporarily frozen by Super Admin'
          : 'Suspended by Super Admin'),
      200
    );
    try {
      await updateDoc(doc(db, 'agencies', ag.id), {
        status: nextStatus,
        statusReason: nextStatus === 'active' ? '' : reason,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(
        `host_agency_${nextStatus}`,
        ag.id,
        `Set Host Agency "${ag.name}" status to ${nextStatus.toUpperCase()}${reason ? ` (${reason})` : ''}`
      );
      if (ag.ownerId && ag.ownerId !== firebaseUser?.uid) {
        void createAppNotification({
          recipientUid: ag.ownerId,
          type: 'moderation',
          title: `Host Agency ${nextStatus.toUpperCase()}`,
          body:
            nextStatus === 'active'
              ? `${ag.name} has been activated by Super Admin.`
              : `${ag.name} was marked ${nextStatus.toUpperCase()}. ${reason}`,
          targetId: ag.id,
          targetRoute: 'profile',
        });
      }
      showToast(`${ag.name} is now ${nextStatus.toUpperCase()}`, nextStatus === 'active' ? 'gold' : 'info');
    } catch {
      showToast('Failed to update Host Agency status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteHostAgency = async (ag: Agency) => {
    if (!canManageHostAgencies) return;
    setBusyId(ag.id);
    try {
      await deleteDoc(doc(db, 'agencies', ag.id));
      await logAdminAction('delete_host_agency', ag.id, `Deleted Host Agency "${ag.name}"`);
      setConfirmDeleteId(null);
      showToast(`Deleted "${ag.name}"`, 'info');
    } catch {
      showToast('Failed to delete agency.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  // ================= COIN SELLER AGENCY HANDLERS =================
  const handleCreateCoinSeller = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageCoinSellers) return;
    const ownerProfile = profiles.find((p) => p.uid === newSellerOwnerUid);
    if (!ownerProfile) {
      showToast('Select a user account to assign as Coin Seller owner.', 'error');
      return;
    }
    const existing = coinSellers.find((s) => s.ownerUid === ownerProfile.uid);
    if (existing) {
      showToast(`${ownerProfile.displayName} already owns Coin Seller "${existing.agencyName}".`, 'error');
      return;
    }
    const cleanName = clampString(newSellerName.trim() || `${ownerProfile.displayName} Coins`, 80);
    const id = sanitizeId(`cseller_${Date.now()}_${ownerProfile.uid.slice(0, 6)}`);
    const initialCoins = newSellerActivate1M && canAllocateCoins ? ACTIVATION_REQUIRED : 0;

    const sellerDoc: CoinSellerAgency = {
      id,
      ownerUid: ownerProfile.uid,
      ownerName: clampString(ownerProfile.displayName, 60),
      ownerAngelId: clampString(ownerProfile.angelId, 24),
      ownerAvatar: clampString(ownerProfile.avatarUrl, 500),
      agencyName: cleanName,
      whatsappNumber: clampString(newSellerWa.trim(), 24),
      status: 'active',
      statusReason: '',
      coinBalance: initialCoins,
      totalAllocated: initialCoins,
      totalDistributed: 0,
      activationRequiredCoins: ACTIVATION_REQUIRED,
      activated: initialCoins >= ACTIVATION_REQUIRED,
      activatedAt: initialCoins >= ACTIVATION_REQUIRED ? new Date().toISOString() : '',
      pinHash: '',
      pinSet: false,
      visibility: 'public',
    };

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'coin_sellers', id), {
        ...sellerDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (initialCoins > 0) {
        const txId = sanitizeId(`ctx_alloc_${Date.now()}_${ownerProfile.uid.slice(0, 6)}`);
        const txRecord: CoinSellerTransaction = {
          id: txId,
          type: 'allocation',
          sellerId: id,
          sellerOwnerUid: ownerProfile.uid,
          sellerName: cleanName,
          recipientUid: ownerProfile.uid,
          recipientName: clampString(ownerProfile.displayName, 60),
          recipientAngelId: clampString(ownerProfile.angelId, 24),
          amount: initialCoins,
          balanceAfter: initialCoins,
          note: 'Initial 1,000,000 Coin Activation Stock',
          claimed: true,
          performedBy: clampString(firebaseUser?.email || 'Super Admin', 80),
        };
        batch.set(doc(db, 'coin_transactions', txId), {
          ...txRecord,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await logAdminAction(
        'create_coin_seller',
        id,
        `Created Coin Seller "${cleanName}" for ${ownerProfile.displayName} (Initial: ${initialCoins.toLocaleString()} coins)`
      );
      if (ownerProfile.uid !== firebaseUser?.uid) {
        void createAppNotification({
          recipientUid: ownerProfile.uid,
          type: 'system',
          title: 'Coin Seller Portal Unlocked!',
          body:
            initialCoins >= ACTIVATION_REQUIRED
              ? `${cleanName} is ACTIVE with 1,000,000 Coins! Set your Secure PIN to start sending coins.`
              : `${cleanName} created! Awaiting 1,000,000 Coin Activation stock.`,
          targetId: id,
          targetRoute: 'profile',
        });
      }
      setNewSellerOwnerUid('');
      setNewSellerName('');
      setNewSellerWa('');
      showToast(`Coin Seller "${cleanName}" created`, 'gold');
    } catch {
      showToast('Failed to create Coin Seller Agency.', 'error');
    }
  };

  const handleSetCoinSellerStatus = async (
    seller: CoinSellerAgency,
    nextStatus: PortalAccountStatus
  ) => {
    if (!canManageCoinSellers) return;
    setBusyId(seller.id);
    const reason = clampString(
      (statusReasonInput[seller.id] || '').trim() ||
        (nextStatus === 'active'
          ? ''
          : nextStatus === 'frozen'
          ? 'Stock frozen by Super Admin'
          : 'Suspended by Super Admin'),
      200
    );
    try {
      await updateDoc(doc(db, 'coin_sellers', seller.id), {
        status: nextStatus,
        statusReason: nextStatus === 'active' ? '' : reason,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(
        `coin_seller_${nextStatus}`,
        seller.id,
        `Set Coin Seller "${seller.agencyName}" to ${nextStatus.toUpperCase()}${reason ? ` (${reason})` : ''}`
      );
      if (seller.ownerUid !== firebaseUser?.uid) {
        void createAppNotification({
          recipientUid: seller.ownerUid,
          type: 'moderation',
          title: `Coin Seller Account ${nextStatus.toUpperCase()}`,
          body:
            nextStatus === 'active'
              ? `${seller.agencyName} has been reactivated by Super Admin.`
              : `${seller.agencyName} is now ${nextStatus.toUpperCase()}. ${reason}`,
          targetId: seller.id,
          targetRoute: 'profile',
        });
      }
      showToast(
        `${seller.agencyName} → ${nextStatus.toUpperCase()}`,
        nextStatus === 'active' ? 'gold' : 'info'
      );
    } catch {
      showToast('Could not update Coin Seller status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleResetSellerPin = async (seller: CoinSellerAgency) => {
    if (!canManageCoinSellers) return;
    setBusyId(`pin_${seller.id}`);
    try {
      await updateDoc(doc(db, 'coin_sellers', seller.id), {
        pinHash: '',
        pinSet: false,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(
        'coin_seller_pin_reset',
        seller.id,
        `Reset Secure PIN for Coin Seller "${seller.agencyName}"`
      );
      if (seller.ownerUid !== firebaseUser?.uid) {
        void createAppNotification({
          recipientUid: seller.ownerUid,
          type: 'system',
          title: 'Coin Seller PIN Reset',
          body: 'Super Admin reset your Secure PIN. Open Coin Seller Portal → Secure PIN to set a new PIN.',
          targetId: seller.id,
          targetRoute: 'profile',
        });
      }
      showToast(`Secure PIN reset for ${seller.agencyName}`, 'gold');
    } catch {
      showToast('Failed to reset PIN.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteCoinSeller = async (seller: CoinSellerAgency) => {
    if (!canManageCoinSellers) return;
    setBusyId(seller.id);
    try {
      await deleteDoc(doc(db, 'coin_sellers', seller.id));
      await logAdminAction(
        'delete_coin_seller',
        seller.id,
        `Deleted Coin Seller "${seller.agencyName}"`
      );
      setConfirmDeleteId(null);
      showToast(`Deleted "${seller.agencyName}"`, 'info');
    } catch {
      showToast('Failed to delete Coin Seller.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  // ================= APPLICATION APPROVALS HANDLERS =================
  const handleApproveApplication = async (
    app: AgencyApplication,
    activateWith1M = false
  ) => {
    if (!canReviewApplications) return;
    setBusyId(app.id);
    const adminNote = clampString((appReviewNotes[app.id] || '').trim(), 200);
    const reviewer = clampString(firebaseUser?.email || 'Super Admin', 160);

    try {
      const batch = writeBatch(db);

      if (app.type === 'host_agency') {
        const agencyId = sanitizeId(`agency_${Date.now()}_${app.applicantUid.slice(0, 6)}`);
        const newAg: Agency = {
          id: agencyId,
          name: clampString(app.agencyName, 80),
          tagline: clampString(app.tagline || 'Official Angel Live Host Agency', 160),
          ownerId: app.applicantUid,
          ownerName: clampString(app.applicantName, 60),
          bannerUrl: ASSETS.agencyBanner,
          visibility: 'public',
          membersCount: 1,
          monthlyCharm: 0,
          status: 'active',
          statusReason: '',
          whatsappNumber: clampString(app.whatsappNumber, 24),
        };
        batch.set(doc(db, 'agencies', agencyId), {
          ...newAg,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'public_profiles', app.applicantUid), {
          agencyId,
          agencyName: newAg.name,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'agency_applications', app.id), {
          status: 'approved',
          adminNote: adminNote || 'Approved by Super Admin',
          reviewedBy: reviewer,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        await logAdminAction(
          'approve_host_agency_application',
          app.id,
          `Approved Host Agency "${app.agencyName}" for ${app.applicantName}`
        );
      } else {
        const sellerId = sanitizeId(`cseller_${Date.now()}_${app.applicantUid.slice(0, 6)}`);
        const initialCoins = activateWith1M && canAllocateCoins ? ACTIVATION_REQUIRED : 0;
        const newSeller: CoinSellerAgency = {
          id: sellerId,
          ownerUid: app.applicantUid,
          ownerName: clampString(app.applicantName, 60),
          ownerAngelId: clampString(app.applicantAngelId, 24),
          ownerAvatar: clampString(app.applicantAvatar, 500),
          agencyName: clampString(app.agencyName, 80),
          whatsappNumber: clampString(app.whatsappNumber, 24),
          status: 'active',
          statusReason: '',
          coinBalance: initialCoins,
          totalAllocated: initialCoins,
          totalDistributed: 0,
          activationRequiredCoins: ACTIVATION_REQUIRED,
          activated: initialCoins >= ACTIVATION_REQUIRED,
          activatedAt: initialCoins >= ACTIVATION_REQUIRED ? new Date().toISOString() : '',
          pinHash: '',
          pinSet: false,
          visibility: 'public',
        };
        batch.set(doc(db, 'coin_sellers', sellerId), {
          ...newSeller,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (initialCoins > 0) {
          const txId = sanitizeId(`ctx_alloc_${Date.now()}_${app.applicantUid.slice(0, 6)}`);
          const txRecord: CoinSellerTransaction = {
            id: txId,
            type: 'allocation',
            sellerId,
            sellerOwnerUid: app.applicantUid,
            sellerName: newSeller.agencyName,
            recipientUid: app.applicantUid,
            recipientName: newSeller.ownerName,
            recipientAngelId: newSeller.ownerAngelId,
            amount: initialCoins,
            balanceAfter: initialCoins,
            note: 'Approved + 1,000,000 Coin Activation Stock',
            claimed: true,
            performedBy: reviewer,
          };
          batch.set(doc(db, 'coin_transactions', txId), {
            ...txRecord,
            createdAt: serverTimestamp(),
          });
        }
        batch.update(doc(db, 'agency_applications', app.id), {
          status: 'approved',
          adminNote:
            adminNote ||
            (initialCoins >= ACTIVATION_REQUIRED
              ? 'Approved & 1,000,000 Coins Activated'
              : 'Approved — awaiting 1,000,000 Coin Activation'),
          reviewedBy: reviewer,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        await logAdminAction(
          'approve_coin_seller_application',
          app.id,
          `Approved Coin Seller "${app.agencyName}" for ${app.applicantName} (1M Active: ${initialCoins >= ACTIVATION_REQUIRED})`
        );
      }

      if (app.applicantUid !== firebaseUser?.uid) {
        void createAppNotification({
          recipientUid: app.applicantUid,
          type: 'system',
          title:
            app.type === 'host_agency'
              ? 'Host Agency Application Approved!'
              : 'Coin Seller Application Approved!',
          body:
            app.type === 'host_agency'
              ? `Congratulations! Your Host Agency "${app.agencyName}" is live. Open Host Agency Portal from Profile.`
              : activateWith1M
              ? `Your Coin Seller "${app.agencyName}" is approved & activated with 1,000,000 Coins! Set your Secure PIN now.`
              : `Your Coin Seller "${app.agencyName}" is approved! Open Coin Seller Portal to check your 1M activation status.`,
          targetId: app.id,
          targetRoute: 'profile',
        });
      }

      showToast(`Approved "${app.agencyName}"`, 'gold');
    } catch {
      showToast('Could not approve application. Please try again.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectApplication = async (app: AgencyApplication) => {
    if (!canReviewApplications) return;
    setBusyId(app.id);
    const reason = clampString(
      (appReviewNotes[app.id] || '').trim() || 'Application did not meet requirements at this time.',
      200
    );
    try {
      await updateDoc(doc(db, 'agency_applications', app.id), {
        status: 'rejected',
        adminNote: reason,
        reviewedBy: clampString(firebaseUser?.email || 'Super Admin', 160),
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(
        'reject_agency_application',
        app.id,
        `Rejected ${app.type} application "${app.agencyName}" (${reason})`
      );
      if (app.applicantUid !== firebaseUser?.uid) {
        void createAppNotification({
          recipientUid: app.applicantUid,
          type: 'system',
          title: 'Agency Application Update',
          body: `Your application for "${app.agencyName}" was declined: ${reason}`,
          targetId: app.id,
          targetRoute: 'profile',
        });
      }
      showToast(`Rejected "${app.agencyName}"`, 'info');
    } catch {
      showToast('Failed to reject application.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  // ================= COIN ALLOCATION HANDLER =================
  const handleRunCoinAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAllocateCoins || !selectedAllocSeller) return;
    const cleanAmt = Math.floor(allocAmount);
    if (!Number.isFinite(cleanAmt) || cleanAmt <= 0) {
      showToast('Enter a valid positive coin amount.', 'error');
      return;
    }
    if (allocMode === 'deduction' && cleanAmt > selectedAllocSeller.coinBalance) {
      showToast('Cannot deduct more coins than the seller’s current balance.', 'error');
      return;
    }

    setAllocRunning(true);
    try {
      const nextBalance =
        allocMode === 'allocation'
          ? selectedAllocSeller.coinBalance + cleanAmt
          : Math.max(0, selectedAllocSeller.coinBalance - cleanAmt);
      const nextTotalAllocated =
        allocMode === 'allocation'
          ? (selectedAllocSeller.totalAllocated || 0) + cleanAmt
          : selectedAllocSeller.totalAllocated || 0;
      const shouldActivate =
        selectedAllocSeller.activated ||
        (allocMode === 'allocation' && nextTotalAllocated >= ACTIVATION_REQUIRED);

      const txId = sanitizeId(
        `ctx_${allocMode === 'allocation' ? 'alloc' : 'deduct'}_${Date.now()}_${selectedAllocSeller.id.slice(0, 6)}`
      );
      const txRecord: CoinSellerTransaction = {
        id: txId,
        type: allocMode,
        sellerId: selectedAllocSeller.id,
        sellerOwnerUid: selectedAllocSeller.ownerUid,
        sellerName: clampString(selectedAllocSeller.agencyName, 80),
        recipientUid: selectedAllocSeller.ownerUid,
        recipientName: clampString(selectedAllocSeller.ownerName, 60),
        recipientAngelId: clampString(selectedAllocSeller.ownerAngelId, 24),
        amount: cleanAmt,
        balanceAfter: nextBalance,
        note: clampString(
          allocNote.trim() ||
            (allocMode === 'allocation'
              ? shouldActivate && !selectedAllocSeller.activated
                ? '1,000,000 Coin Activation Allocation'
                : 'Super Admin Stock Allocation'
              : 'Super Admin Stock Deduction'),
          180
        ),
        claimed: true,
        performedBy: clampString(firebaseUser?.email || 'Super Admin', 80),
      };

      const batch = writeBatch(db);
      batch.update(doc(db, 'coin_sellers', selectedAllocSeller.id), {
        coinBalance: nextBalance,
        totalAllocated: nextTotalAllocated,
        activated: shouldActivate,
        activatedAt:
          shouldActivate && !selectedAllocSeller.activated
            ? new Date().toISOString()
            : selectedAllocSeller.activatedAt || '',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'coin_transactions', txId), {
        ...txRecord,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      await logAdminAction(
        allocMode === 'allocation' ? 'coin_seller_allocate' : 'coin_seller_deduct',
        selectedAllocSeller.id,
        `${allocMode === 'allocation' ? '+' : '-'}${cleanAmt.toLocaleString()} Coins for "${selectedAllocSeller.agencyName}" (New Bal: ${nextBalance.toLocaleString()})`
      );

      if (selectedAllocSeller.ownerUid !== firebaseUser?.uid) {
        void createAppNotification({
          recipientUid: selectedAllocSeller.ownerUid,
          type: 'gift',
          title:
            allocMode === 'allocation'
              ? `+${cleanAmt.toLocaleString()} Stock Coins Allocated`
              : `-${cleanAmt.toLocaleString()} Stock Coins Adjusted`,
          body:
            shouldActivate && !selectedAllocSeller.activated
              ? `1,000,000 Coin Activation complete! Your new Coin Seller stock is ${nextBalance.toLocaleString()} Coins.`
              : `Your Coin Seller stock balance is now ${nextBalance.toLocaleString()} Coins.`,
          targetId: txId,
          targetRoute: 'profile',
        });
      }

      setAllocNote('');
      showToast(
        `${allocMode === 'allocation' ? 'Allocated' : 'Deducted'} ${cleanAmt.toLocaleString()} Coins for ${selectedAllocSeller.agencyName}`,
        'gold'
      );
    } catch {
      showToast('Coin allocation failed. Check permissions and retry.', 'error');
    } finally {
      setAllocRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-Navigation Pills for Complete Super Admin Portal */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {(
          [
            { id: 'host_agencies', label: 'All Host Agencies', icon: Building2, count: agencies.length },
            { id: 'coin_sellers', label: 'All Coin Seller Agencies', icon: Coins, count: coinSellers.length },
            { id: 'applications', label: 'Applications & Approvals', icon: FileCheck2, count: pendingAppsCount },
            { id: 'allocation', label: 'Coin Allocation', icon: Sparkles, count: 0 },
            { id: 'reports', label: 'Reports & Audit Logs', icon: BarChart3, count: 0 },
          ] as const
        ).map(({ id, label, icon: Icon, count }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition ${
                active
                  ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] shadow-md'
                  : 'bg-[#151026] border border-white/10 text-[#C8BEE3] hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
              {count > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-extrabold ${
                    active
                      ? 'bg-black/20 text-[#140D04]'
                      : id === 'applications'
                      ? 'bg-rose-500 text-white'
                      : 'bg-white/10 text-[#F5C451]'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ================= 1. ALL HOST AGENCIES ================= */}
      {subTab === 'host_agencies' && (
        <div className="space-y-4">
          {canManageHostAgencies && (
            <form
              onSubmit={handleCreateHostAgency}
              className="rounded-2xl bg-[#151026] border border-[#F5C451]/25 p-4 space-y-3"
            >
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
                <Plus className="w-4 h-4" /> Create Official Host Agency
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={newHostAgencyName}
                  onChange={(e) => setNewHostAgencyName(e.target.value)}
                  placeholder="Host Agency Name"
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                />
                <select
                  value={newHostAgencyOwnerUid}
                  onChange={(e) => setNewHostAgencyOwnerUid(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                >
                  <option value="">Owner: Current Admin (or select user)</option>
                  {profiles.map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.displayName} (ID: {p.angelId})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  maxLength={24}
                  value={newHostAgencyWa}
                  onChange={(e) => setNewHostAgencyWa(e.target.value)}
                  placeholder="WhatsApp (+92 300 ...)"
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                />
                <input
                  type="text"
                  maxLength={160}
                  value={newHostAgencyTagline}
                  onChange={(e) => setNewHostAgencyTagline(e.target.value)}
                  placeholder="Tagline / Description"
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                className="min-h-[40px] px-5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-xs cursor-pointer"
              >
                Create Host Agency
              </button>
            </form>
          )}

          {editingAgency && (
            <form
              onSubmit={handleSaveHostAgencyEdit}
              className="rounded-2xl bg-[#1C1436] border border-[#C084FC]/45 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#E5D4FF]">
                  Editing Host Agency: {editingAgency.name}
                </h4>
                <button
                  type="button"
                  onClick={() => setEditingAgency(null)}
                  className="text-xs text-[#9B8FC0] hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <input
                  type="text"
                  required
                  value={editAgencyName}
                  onChange={(e) => setEditAgencyName(e.target.value)}
                  placeholder="Agency Name"
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                />
                <input
                  type="text"
                  value={editAgencyTagline}
                  onChange={(e) => setEditAgencyTagline(e.target.value)}
                  placeholder="Tagline"
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                />
                <input
                  type="text"
                  value={editAgencyWa}
                  onChange={(e) => setEditAgencyWa(e.target.value)}
                  placeholder="WhatsApp"
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                />
                <input
                  type="number"
                  min={1}
                  value={editAgencyMembers}
                  onChange={(e) => setEditAgencyMembers(Number(e.target.value) || 1)}
                  placeholder="Members"
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                />
                <input
                  type="number"
                  min={0}
                  value={editAgencyCharm}
                  onChange={(e) => setEditAgencyCharm(Number(e.target.value) || 0)}
                  placeholder="Monthly Charm"
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                />
              </div>
              <button
                type="submit"
                className="min-h-[38px] px-5 rounded-xl bg-[#C084FC] text-[#140D04] font-bold text-xs cursor-pointer"
              >
                Save Changes
              </button>
            </form>
          )}

          <div className="relative">
            <Search className="w-4 h-4 text-[#9B8FC0] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={hostSearch}
              onChange={(e) => setHostSearch(e.target.value)}
              placeholder="Search Host Agencies by name, owner, or WhatsApp..."
              className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-[#151026] border border-white/12 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {filteredHostAgencies.map((ag) => {
              const st: PortalAccountStatus = ag.status || 'active';
              const waUrl = ag.whatsappNumber ? buildWhatsAppUrl(ag.whatsappNumber) : '';
              return (
                <div
                  key={ag.id}
                  className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-bold text-white truncate">{ag.name}</h4>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                            st === 'active'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : st === 'frozen'
                              ? 'bg-sky-500/20 text-sky-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {st}
                        </span>
                      </div>
                      <p className="text-xs text-[#9B8FC0] truncate">{ag.tagline}</p>
                      <p className="text-[11px] font-mono-num text-[#F5C451] mt-1">
                        Owner: {ag.ownerName} · {ag.membersCount} Hosts ·{' '}
                        {(ag.monthlyCharm || 0).toLocaleString()} Charm
                      </p>
                      {ag.statusReason && st !== 'active' && (
                        <p className="text-[11px] text-rose-300 mt-0.5">Reason: {ag.statusReason}</p>
                      )}
                    </div>

                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        <Phone className="w-3 h-3" /> WA
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>

                  {canManageHostAgencies && (
                    <div className="space-y-2 pt-2 border-t border-white/8">
                      <input
                        type="text"
                        maxLength={180}
                        value={statusReasonInput[ag.id] || ''}
                        onChange={(e) =>
                          setStatusReasonInput((prev) => ({ ...prev, [ag.id]: e.target.value }))
                        }
                        placeholder="Optional reason for freeze / suspend..."
                        className="w-full min-h-[34px] px-3 rounded-xl bg-[#0B0814] border border-white/10 text-[11px] text-white"
                      />
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {st !== 'active' && (
                            <button
                              type="button"
                              disabled={busyId === ag.id}
                              onClick={() => void handleSetHostAgencyStatus(ag, 'active')}
                              className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Activate
                            </button>
                          )}
                          {st !== 'frozen' && (
                            <button
                              type="button"
                              disabled={busyId === ag.id}
                              onClick={() => void handleSetHostAgencyStatus(ag, 'frozen')}
                              className="min-h-[32px] px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Snowflake className="w-3 h-3" /> Freeze
                            </button>
                          )}
                          {st !== 'suspended' && (
                            <button
                              type="button"
                              disabled={busyId === ag.id}
                              onClick={() => void handleSetHostAgencyStatus(ag, 'suspended')}
                              className="min-h-[32px] px-2.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Ban className="w-3 h-3" /> Suspend
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAgency(ag);
                              setEditAgencyName(ag.name);
                              setEditAgencyTagline(ag.tagline);
                              setEditAgencyWa(ag.whatsappNumber || '');
                              setEditAgencyMembers(ag.membersCount);
                              setEditAgencyCharm(ag.monthlyCharm);
                            }}
                            className="min-h-[32px] px-2.5 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] font-bold text-white cursor-pointer"
                          >
                            Edit
                          </button>
                          {confirmDeleteId === ag.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDeleteHostAgency(ag)}
                                className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[32px] px-2 rounded-lg bg-white/10 text-white text-[11px] cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(ag.id)}
                              className="min-h-[32px] min-w-[32px] rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center cursor-pointer"
                              title="Delete Agency"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {filteredHostAgencies.length === 0 && (
              <p className="text-xs text-[#9B8FC0] col-span-full text-center py-8">
                No Host Agencies found.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ================= 2. ALL COIN SELLER AGENCIES ================= */}
      {subTab === 'coin_sellers' && (
        <div className="space-y-4">
          {canManageCoinSellers && (
            <form
              onSubmit={handleCreateCoinSeller}
              className="rounded-2xl bg-[#151026] border border-[#F5C451]/30 p-4 space-y-3"
            >
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
                <Plus className="w-4 h-4" /> Create Verified Coin Seller Agency
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  required
                  value={newSellerOwnerUid}
                  onChange={(e) => setNewSellerOwnerUid(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                >
                  <option value="">Select Coin Seller User Account...</option>
                  {profiles.map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.displayName} (ID: {p.angelId})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={newSellerName}
                  onChange={(e) => setNewSellerName(e.target.value)}
                  placeholder="Coin Seller Agency Name"
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                />
                <input
                  type="text"
                  maxLength={24}
                  value={newSellerWa}
                  onChange={(e) => setNewSellerWa(e.target.value)}
                  placeholder="WhatsApp (+92 300 ...)"
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                />
              </div>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                {canAllocateCoins && (
                  <label className="flex items-center gap-2 text-xs text-[#E5D4FF] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newSellerActivate1M}
                      onChange={(e) => setNewSellerActivate1M(e.target.checked)}
                      className="accent-[#F5C451] w-4 h-4"
                    />
                    <span>Include initial <strong>1,000,000 Coin Activation</strong> stock immediately</span>
                  </label>
                )}
                <button
                  type="submit"
                  className="min-h-[40px] px-5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-xs cursor-pointer"
                >
                  Create Coin Seller
                </button>
              </div>
            </form>
          )}

          <div className="relative">
            <Search className="w-4 h-4 text-[#9B8FC0] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={sellerSearch}
              onChange={(e) => setSellerSearch(e.target.value)}
              placeholder="Search Coin Seller Agencies by name, owner, or Angel ID..."
              className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-[#151026] border border-white/12 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {filteredCoinSellers.map((seller) => {
              const waUrl = seller.whatsappNumber ? buildWhatsAppUrl(seller.whatsappNumber) : '';
              return (
                <div
                  key={seller.id}
                  className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <AngelAvatar src={seller.ownerAvatar} name={seller.agencyName} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="text-sm font-bold text-white truncate">
                            {seller.agencyName}
                          </h4>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[9px] font-extrabold uppercase ${
                              seller.status === 'active'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : seller.status === 'frozen'
                                ? 'bg-sky-500/20 text-sky-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {seller.status}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[9px] font-extrabold uppercase ${
                              seller.activated
                                ? 'bg-[#F5C451]/20 text-[#F5C451]'
                                : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {seller.activated ? '1M Activated' : 'Needs 1M'}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono-num text-[#9B8FC0]">
                          Owner: {seller.ownerName} (ID: {seller.ownerAngelId}) · PIN:{' '}
                          {seller.pinSet ? 'Set' : 'Not Set'}
                        </p>
                      </div>
                    </div>

                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        <Phone className="w-3 h-3" /> WA
                      </a>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-[#0B0814] border border-[#F5C451]/25 p-2">
                      <p className="text-[10px] text-[#9B8FC0]">Stock Balance</p>
                      <p className="font-mono-num text-xs font-extrabold text-[#F5C451]">
                        {(seller.coinBalance || 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#0B0814] border border-white/8 p-2">
                      <p className="text-[10px] text-[#9B8FC0]">Allocated</p>
                      <p className="font-mono-num text-xs font-bold text-emerald-300">
                        {(seller.totalAllocated || 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#0B0814] border border-white/8 p-2">
                      <p className="text-[10px] text-[#9B8FC0]">Sold / Sent</p>
                      <p className="font-mono-num text-xs font-bold text-white">
                        {(seller.totalDistributed || 0).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {seller.statusReason && seller.status !== 'active' && (
                    <p className="text-[11px] text-rose-300">Reason: {seller.statusReason}</p>
                  )}

                  {canManageCoinSellers && (
                    <div className="space-y-2 pt-2 border-t border-white/8">
                      <input
                        type="text"
                        maxLength={180}
                        value={statusReasonInput[seller.id] || ''}
                        onChange={(e) =>
                          setStatusReasonInput((prev) => ({ ...prev, [seller.id]: e.target.value }))
                        }
                        placeholder="Optional reason for freeze / suspend..."
                        className="w-full min-h-[34px] px-3 rounded-xl bg-[#0B0814] border border-white/10 text-[11px] text-white"
                      />
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {canAllocateCoins && (
                            <button
                              type="button"
                              onClick={() => {
                                setAllocSellerId(seller.id);
                                setAllocMode('allocation');
                                setAllocAmount(ACTIVATION_REQUIRED);
                                setSubTab('allocation');
                              }}
                              className="min-h-[32px] px-2.5 rounded-lg bg-[#F5C451] text-[#140D04] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Coins className="w-3 h-3" /> Allocate
                            </button>
                          )}
                          {seller.status !== 'active' && (
                            <button
                              type="button"
                              disabled={busyId === seller.id}
                              onClick={() => void handleSetCoinSellerStatus(seller, 'active')}
                              className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-[11px] font-bold cursor-pointer"
                            >
                              Activate
                            </button>
                          )}
                          {seller.status !== 'frozen' && (
                            <button
                              type="button"
                              disabled={busyId === seller.id}
                              onClick={() => void handleSetCoinSellerStatus(seller, 'frozen')}
                              className="min-h-[32px] px-2.5 rounded-lg bg-sky-500/20 text-sky-300 text-[11px] font-bold cursor-pointer"
                            >
                              Freeze
                            </button>
                          )}
                          {seller.status !== 'suspended' && (
                            <button
                              type="button"
                              disabled={busyId === seller.id}
                              onClick={() => void handleSetCoinSellerStatus(seller, 'suspended')}
                              className="min-h-[32px] px-2.5 rounded-lg bg-rose-500/20 text-rose-300 text-[11px] font-bold cursor-pointer"
                            >
                              Suspend
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === `pin_${seller.id}`}
                            onClick={() => void handleResetSellerPin(seller)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] font-bold text-[#E5D4FF] flex items-center gap-1 cursor-pointer"
                            title="Reset Coin Seller Secure PIN"
                          >
                            <KeyRound className="w-3 h-3" /> Reset PIN
                          </button>
                          {confirmDeleteId === seller.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDeleteCoinSeller(seller)}
                                className="min-h-[32px] px-2 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[32px] px-2 rounded-lg bg-white/10 text-white text-[11px] cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(seller.id)}
                              className="min-h-[32px] min-w-[32px] rounded-lg bg-rose-500/15 text-rose-300 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {filteredCoinSellers.length === 0 && (
              <p className="text-xs text-[#9B8FC0] col-span-full text-center py-8">
                No Coin Seller Agencies created yet.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ================= 3. APPLICATIONS & APPROVALS ================= */}
      {subTab === 'applications' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setAppStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize cursor-pointer ${
                    appStatusFilter === st
                      ? 'bg-[#F5C451] text-[#140D04]'
                      : 'bg-[#151026] text-[#C8BEE3]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Types' },
                  { id: 'host_agency', label: 'Host Agencies' },
                  { id: 'coin_seller', label: 'Coin Sellers' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAppTypeFilter(t.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    appTypeFilter === t.id
                      ? 'bg-[#C084FC]/25 border border-[#C084FC]/50 text-[#E5D4FF]'
                      : 'bg-[#151026] text-[#9B8FC0]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {filteredApplications.map((app) => {
              const waUrl = app.whatsappNumber ? buildWhatsAppUrl(app.whatsappNumber) : '';
              return (
                <div
                  key={app.id}
                  className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <AngelAvatar
                        src={app.applicantAvatar}
                        name={app.applicantName}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-bold text-white truncate">
                            {app.agencyName}
                          </h4>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                              app.type === 'coin_seller'
                                ? 'bg-[#F5C451]/20 text-[#F5C451]'
                                : 'bg-[#9B5CFF]/25 text-[#E5D4FF]'
                            }`}
                          >
                            {app.type === 'coin_seller' ? 'Coin Seller' : 'Host Agency'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                              app.status === 'pending'
                                ? 'bg-amber-500/20 text-amber-300'
                                : app.status === 'approved'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {app.status}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono-num text-[#9B8FC0]">
                          Applicant: {app.applicantName} (ID: {app.applicantAngelId}) ·{' '}
                          {formatFirestoreDateTime(app.createdAt)}
                        </p>
                      </div>
                    </div>

                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        <Phone className="w-3.5 h-3.5" /> {app.whatsappNumber}
                      </a>
                    )}
                  </div>

                  {app.tagline && (
                    <p className="text-xs text-[#C8BEE3]">Tagline: {app.tagline}</p>
                  )}
                  {app.experienceNote && (
                    <p className="text-xs text-[#D8CFF0] bg-white/[0.03] border border-white/8 rounded-xl p-3">
                      {app.experienceNote}
                    </p>
                  )}

                  {app.status === 'pending' && canReviewApplications ? (
                    <div className="space-y-2.5 pt-2 border-t border-white/8">
                      <input
                        type="text"
                        maxLength={200}
                        value={appReviewNotes[app.id] || ''}
                        onChange={(e) =>
                          setAppReviewNotes((prev) => ({ ...prev, [app.id]: e.target.value }))
                        }
                        placeholder="Optional approval note or rejection reason..."
                        className="w-full min-h-[38px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                      />
                      <div className="flex items-center gap-2 flex-wrap">
                        {app.type === 'host_agency' ? (
                          <button
                            type="button"
                            disabled={busyId === app.id}
                            onClick={() => void handleApproveApplication(app, false)}
                            className="min-h-[38px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#07140D] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            Approve &amp; Create Host Agency
                          </button>
                        ) : (
                          <>
                            {canAllocateCoins && (
                              <button
                                type="button"
                                disabled={busyId === app.id}
                                onClick={() => void handleApproveApplication(app, true)}
                                className="min-h-[38px] px-4 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                              >
                                <ShieldCheck className="w-4 h-4" />
                                Approve + Activate 1,000,000 Coins
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyId === app.id}
                              onClick={() => void handleApproveApplication(app, false)}
                              className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500/20 border border-emerald-500/35 text-emerald-300 text-xs font-bold cursor-pointer"
                            >
                              Approve (Pending 1M)
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={busyId === app.id}
                          onClick={() => void handleRejectApplication(app)}
                          className="min-h-[38px] px-3.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-4 h-4" /> Reject
                        </button>
                      </div>
                    </div>
                  ) : (
                    app.adminNote && (
                      <p className="text-[11px] text-[#9B8FC0]">
                        Reviewed by {app.reviewedBy || 'Admin'}: {app.adminNote}
                      </p>
                    )
                  )}
                </div>
              );
            })}

            {filteredApplications.length === 0 && (
              <div className="rounded-2xl bg-[#151026] border border-white/8 p-8 text-center text-xs text-[#9B8FC0]">
                No applications matching this filter.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= 4. COIN ALLOCATION CENTER ================= */}
      {subTab === 'allocation' && (
        <div className="space-y-4">
          {!canAllocateCoins ? (
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-5 text-xs text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              You do not have `coin_sellers.allocate` permission.
            </div>
          ) : (
            <form
              onSubmit={handleRunCoinAllocation}
              className="rounded-2xl bg-[#151026] border border-[#F5C451]/35 p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-sm font-bold text-[#F5C451] flex items-center gap-1.5">
                    <Coins className="w-4 h-4" /> Super Admin Coin Allocation &amp; 1M Activation
                  </h3>
                  <p className="text-xs text-[#9B8FC0] mt-0.5">
                    Allocate stock coins to verified Coin Seller Agencies. Reaching 1,000,000 total
                    allocated coins automatically activates the seller portal.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAllocMode('allocation')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      allocMode === 'allocation'
                        ? 'bg-emerald-500 text-[#07140D]'
                        : 'bg-white/8 text-[#C8BEE3]'
                    }`}
                  >
                    + Allocate Stock
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllocMode('deduction')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      allocMode === 'deduction'
                        ? 'bg-rose-500 text-white'
                        : 'bg-white/8 text-[#C8BEE3]'
                    }`}
                  >
                    - Deduct Stock
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-[#B8AED1]">
                  Select Coin Seller Agency
                </label>
                <select
                  required
                  value={allocSellerId}
                  onChange={(e) => setAllocSellerId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0814] border border-white/15 text-xs text-white"
                >
                  <option value="">Choose Coin Seller Agency...</option>
                  {coinSellers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.agencyName} ({s.ownerName} · ID: {s.ownerAngelId}) — Bal:{' '}
                      {s.coinBalance.toLocaleString()} {s.activated ? '[1M Active]' : '[Pending 1M]'}
                    </option>
                  ))}
                </select>
              </div>

              {selectedAllocSeller && (
                <div className="grid grid-cols-3 gap-2.5 rounded-2xl bg-[#0B0814] border border-white/10 p-3">
                  <div>
                    <p className="text-[10px] text-[#9B8FC0]">Current Stock</p>
                    <p className="font-mono-num text-sm font-bold text-[#F5C451]">
                      {selectedAllocSeller.coinBalance.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#9B8FC0]">Total Allocated</p>
                    <p className="font-mono-num text-sm font-bold text-emerald-300">
                      {(selectedAllocSeller.totalAllocated || 0).toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#9B8FC0]">Activation</p>
                    <p
                      className={`text-xs font-bold mt-0.5 ${
                        selectedAllocSeller.activated ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {selectedAllocSeller.activated ? '1M Activated' : 'Pending 1M'}
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label className="text-[11px] font-semibold text-[#B8AED1]">Quick Packs</label>
                <div className="flex flex-wrap gap-2">
                  {ALLOCATION_PRESETS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAllocAmount(amt)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono-num font-bold cursor-pointer ${
                        allocAmount === amt
                          ? 'bg-[#F5C451] text-[#140D04]'
                          : 'bg-white/8 hover:bg-white/14 text-[#E5D4FF]'
                      }`}
                    >
                      {amt === 1000000
                        ? '1M Activation Pack'
                        : amt >= 1000000
                        ? `${amt / 1000000}M`
                        : `${amt / 1000}K`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-[#B8AED1] block mb-1">
                    Coin Amount
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={1000000000}
                    value={allocAmount}
                    onChange={(e) => setAllocAmount(Number(e.target.value) || 0)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-sm font-mono-num font-bold text-[#F5C451]"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-[#B8AED1] block mb-1">
                    Reference / Audit Note
                  </label>
                  <input
                    type="text"
                    maxLength={180}
                    value={allocNote}
                    onChange={(e) => setAllocNote(e.target.value)}
                    placeholder="e.g. Bank Transfer Confirmed · 1M Activation"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={allocRunning || !selectedAllocSeller}
                className={`min-h-[44px] px-6 rounded-xl font-extrabold text-xs cursor-pointer disabled:opacity-45 ${
                  allocMode === 'allocation'
                    ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                    : 'bg-rose-600 text-white'
                }`}
              >
                {allocRunning
                  ? 'Processing...'
                  : allocMode === 'allocation'
                  ? `Allocate +${(allocAmount || 0).toLocaleString()} Coins`
                  : `Deduct -${(allocAmount || 0).toLocaleString()} Coins`}
              </button>
            </form>
          )}
        </div>
      )}

      {/* ================= 5. COMPLETE REPORTS & AUDIT LOGS ================= */}
      {subTab === 'reports' && (
        <div className="space-y-5">
          {/* Platform-Wide KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-[#151026] border border-white/10 p-4">
              <p className="text-[11px] text-[#9B8FC0]">Host Agencies</p>
              <p className="font-mono-num text-xl font-bold text-white mt-1">{agencies.length}</p>
              <p className="text-[10px] text-emerald-300 mt-0.5">
                {analytics.activeHostAgencies} Active · {analytics.lockedHostAgencies} Locked ·{' '}
                {analytics.totalHostRoster} Hosts
              </p>
            </div>
            <div className="rounded-2xl bg-[#151026] border border-[#F5C451]/30 p-4">
              <p className="text-[11px] text-[#F5C451]">Coin Seller Agencies</p>
              <p className="font-mono-num text-xl font-bold text-[#F5C451] mt-1">
                {coinSellers.length}
              </p>
              <p className="text-[10px] text-[#C8BEE3] mt-0.5">
                {analytics.activated1MSellers} 1M Activated · {analytics.activeSellers} Active
              </p>
            </div>
            <div className="rounded-2xl bg-[#151026] border border-emerald-500/25 p-4">
              <p className="text-[11px] text-emerald-300">Total Allocated Coins</p>
              <p className="font-mono-num text-lg font-bold text-emerald-300 mt-1">
                {analytics.totalAllocatedCoins.toLocaleString()}
              </p>
              <p className="text-[10px] text-[#9B8FC0] mt-0.5">
                Remaining Stock: {analytics.totalRemainingStock.toLocaleString()}
              </p>
            </div>
            <div className="rounded-2xl bg-[#151026] border border-[#C084FC]/30 p-4">
              <p className="text-[11px] text-[#C084FC]">Total Coins Sold &amp; Targets</p>
              <p className="font-mono-num text-lg font-bold text-white mt-1">
                {analytics.totalDistributedCoins.toLocaleString()}
              </p>
              <p className="text-[10px] text-[#9B8FC0] mt-0.5">
                Targets: {analytics.completedTargets} Done / {analytics.activeTargets} Live
              </p>
            </div>
          </div>

          {/* Complete Coin Transactions Ledger */}
          <div className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#F5C451]">
                Global Coin Seller Transaction Ledger ({filteredTransactions.length})
              </h4>
              <div className="flex items-center gap-1.5">
                {(['all', 'allocation', 'transfer', 'deduction'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setTxFilter(f)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize cursor-pointer ${
                      txFilter === f ? 'bg-[#F5C451] text-[#140D04]' : 'bg-white/6 text-[#C8BEE3]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {filteredTransactions.map((tx) => (
                <div
                  key={tx.id}
                  className="rounded-xl bg-[#0B0814] border border-white/8 px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {tx.type === 'allocation' ? (
                      <ArrowDownLeft className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <ArrowUpRight className="w-4 h-4 text-[#F5C451] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {tx.sellerName} → {tx.recipientName} ({tx.recipientAngelId})
                      </p>
                      <p className="text-[10px] text-[#9B8FC0] truncate">
                        [{tx.type.toUpperCase()}] {tx.note} · By {tx.performedBy} ·{' '}
                        {formatFirestoreDateTime(tx.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`font-mono-num text-xs font-extrabold ${
                        tx.type === 'allocation'
                          ? 'text-emerald-300'
                          : tx.type === 'deduction'
                          ? 'text-rose-300'
                          : 'text-[#F5C451]'
                      }`}
                    >
                      {tx.type === 'allocation' ? '+' : '-'}
                      {tx.amount.toLocaleString()}
                    </p>
                    <p className="text-[10px] font-mono-num text-[#9B8FC0]">
                      Bal: {tx.balanceAfter.toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
              {filteredTransactions.length === 0 && (
                <p className="text-xs text-[#9B8FC0] text-center py-6">
                  No coin seller transactions recorded yet.
                </p>
              )}
            </div>
          </div>

          {/* Admin Audit Logs */}
          <div className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#C084FC] flex items-center gap-1.5">
              <Activity className="w-4 h-4" /> Agency &amp; Coin Seller Audit Logs (
              {agencyAuditLogs.length > 0 ? agencyAuditLogs.length : auditLogs.length})
            </h4>
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {(agencyAuditLogs.length > 0 ? agencyAuditLogs : auditLogs).map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl bg-[#0B0814] border border-white/8 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">
                      <span className="text-[#F5C451] font-mono-num">{log.action}</span> ·{' '}
                      {log.details}
                    </p>
                    <p className="text-[10px] font-mono-num text-[#9B8FC0]">
                      Admin: {log.adminEmail} · Target: {log.targetId}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono-num text-[#9B8FC0] shrink-0">
                    {formatFirestoreDateTime(log.createdAt)}
                  </span>
                </div>
              ))}
              {auditLogs.length === 0 && (
                <p className="text-xs text-[#9B8FC0] text-center py-6">No audit logs recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
