import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  Diamond,
  ExternalLink,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
  UserCheck,
  UserMinus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { clampString, db, sanitizeId } from '../firebase';
import { useAngelLive } from '../context/AngelLiveContext';
import { AngelAvatar } from './AngelAvatar';
import { LevelBadge } from './LevelBadge';
import {
  buildWhatsAppUrl,
  formatFirestoreDateTime,
  sanitizeWhatsAppDigits,
} from '../utils/pinHash';
import type {
  Agency,
  AgencyApplication,
  HostJoinRequest,
  HostTarget,
  PublicProfile,
} from '../types/angel';

interface HostAgencyPortalModalProps {
  open: boolean;
  onClose: () => void;
  onMessageUser?: (profile: PublicProfile) => void;
}

type OwnerTab = 'requests' | 'targets' | 'hosts' | 'reports' | 'whatsapp';
type UserTab = 'my_agency' | 'directory' | 'apply_owner';

export const HostAgencyPortalModal: React.FC<HostAgencyPortalModalProps> = ({
  open,
  onClose,
  onMessageUser,
}) => {
  const {
    currentUser,
    allUsers,
    agencies,
    myHostAgency,
    updateMyProfile,
    createAppNotification,
    showToast,
  } = useAngelLive();

  const [ownerTab, setOwnerTab] = useState<OwnerTab>('requests');
  const [userTab, setUserTab] = useState<UserTab>(currentUser.agencyId ? 'my_agency' : 'directory');

  // Owner datasets
  const [joinRequests, setJoinRequests] = useState<HostJoinRequest[]>([]);
  const [agencyTargets, setAgencyTargets] = useState<HostTarget[]>([]);

  // Host / Regular user datasets
  const [myTargets, setMyTargets] = useState<HostTarget[]>([]);
  const [myJoinRequests, setMyJoinRequests] = useState<HostJoinRequest[]>([]);
  const [myApplications, setMyApplications] = useState<AgencyApplication[]>([]);

  // Owner UI state
  const [requestFilter, setRequestFilter] = useState<'pending' | 'all'>('pending');
  const [hostSearch, setHostSearch] = useState('');
  const [confirmRemoveHostUid, setConfirmRemoveHostUid] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Target Assignment form
  const [targetHostUid, setTargetHostUid] = useState('');
  const [targetPeriod, setTargetPeriod] = useState(() => {
    const now = new Date();
    return `${now.toLocaleString('en-US', { month: 'short' })} ${now.getFullYear()} Target`;
  });
  const [targetDiamonds, setTargetDiamonds] = useState(100000);
  const [targetLiveHours, setTargetLiveHours] = useState(40);
  const [targetNote, setTargetNote] = useState('');
  const [creatingTarget, setCreatingTarget] = useState(false);

  // Target progress quick editor
  const [editingTargetId, setEditingTargetId] = useState<string | null>(null);
  const [editAchievedDiamonds, setEditAchievedDiamonds] = useState(0);
  const [editAchievedHours, setEditAchievedHours] = useState(0);

  // Agency WhatsApp & Profile settings
  const [waDraft, setWaDraft] = useState('');
  const [taglineDraft, setTaglineDraft] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // User Join Request form
  const [directorySearch, setDirectorySearch] = useState('');
  const [requestingAgency, setRequestingAgency] = useState<Agency | null>(null);
  const [hostReqWhatsApp, setHostReqWhatsApp] = useState('');
  const [hostReqNote, setHostReqNote] = useState('');
  const [submittingHostReq, setSubmittingHostReq] = useState(false);
  const [confirmLeaveAgency, setConfirmLeaveAgency] = useState(false);

  // Apply to Open a Host Agency form
  const [appAgencyName, setAppAgencyName] = useState('');
  const [appTagline, setAppTagline] = useState('');
  const [appWhatsApp, setAppWhatsApp] = useState('');
  const [appExperience, setAppExperience] = useState('');
  const [submittingApp, setSubmittingApp] = useState(false);

  useEffect(() => {
    if (myHostAgency) {
      setWaDraft(myHostAgency.whatsappNumber || '');
      setTaglineDraft(myHostAgency.tagline || '');
    }
  }, [myHostAgency?.id, myHostAgency?.whatsappNumber, myHostAgency?.tagline]);

  // Real-time Firestore listeners (only active while modal is open)
  useEffect(() => {
    if (!open || !currentUser.uid) return;
    const unsubs: Array<() => void> = [];

    if (myHostAgency) {
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'host_join_requests'),
            where('agencyOwnerId', '==', currentUser.uid),
            limit(80)
          ),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as HostJoinRequest);
            list.sort((a, b) => b.id.localeCompare(a.id));
            setJoinRequests(list);
          },
          () => {}
        )
      );

      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'host_targets'),
            where('agencyOwnerId', '==', currentUser.uid),
            limit(100)
          ),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as HostTarget);
            list.sort((a, b) => b.id.localeCompare(a.id));
            setAgencyTargets(list);
          },
          () => {}
        )
      );
    } else {
      setJoinRequests([]);
      setAgencyTargets([]);
    }

    // Host's own targets & requests & applications
    unsubs.push(
      onSnapshot(
        query(collection(db, 'host_targets'), where('hostUid', '==', currentUser.uid), limit(40)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as HostTarget);
          list.sort((a, b) => b.id.localeCompare(a.id));
          setMyTargets(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'host_join_requests'),
          where('hostUid', '==', currentUser.uid),
          limit(40)
        ),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as HostJoinRequest);
          list.sort((a, b) => b.id.localeCompare(a.id));
          setMyJoinRequests(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'agency_applications'),
          where('applicantUid', '==', currentUser.uid),
          limit(20)
        ),
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as AgencyApplication)
            .filter((a) => a.type === 'host_agency');
          list.sort((a, b) => b.id.localeCompare(a.id));
          setMyApplications(list);
        },
        () => {}
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [open, currentUser.uid, myHostAgency?.id]);

  // Derived data for Owner Portal
  const agencyHosts = useMemo(() => {
    if (!myHostAgency) return [];
    return allUsers
      .filter((u) => u.agencyId === myHostAgency.id)
      .sort((a, b) => (b.charmPoints || 0) - (a.charmPoints || 0));
  }, [allUsers, myHostAgency?.id]);

  const filteredHosts = useMemo(() => {
    const q = hostSearch.trim().toLowerCase();
    if (!q) return agencyHosts;
    return agencyHosts.filter(
      (h) =>
        h.displayName.toLowerCase().includes(q) ||
        h.angelId.toLowerCase().includes(q) ||
        h.username.toLowerCase().includes(q)
    );
  }, [agencyHosts, hostSearch]);

  const pendingRequestsCount = useMemo(
    () => joinRequests.filter((r) => r.status === 'pending').length,
    [joinRequests]
  );

  const visibleRequests = useMemo(() => {
    if (requestFilter === 'pending') return joinRequests.filter((r) => r.status === 'pending');
    return joinRequests;
  }, [joinRequests, requestFilter]);

  const userProfileMap = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    allUsers.forEach((u) => map.set(u.uid, u));
    return map;
  }, [allUsers]);

  const getEffectiveTargetDiamonds = (t: HostTarget): number => {
    const host = userProfileMap.get(t.hostUid);
    const liveDelta = host ? Math.max(0, (host.charmPoints || 0) - (t.baselineCharm || 0)) : 0;
    return Math.max(t.achievedDiamonds || 0, liveDelta);
  };

  const reportMetrics = useMemo(() => {
    const totalCharm = agencyHosts.reduce((sum, h) => sum + (h.charmPoints || 0), 0);
    const activeTargets = agencyTargets.filter((t) => t.status === 'active').length;
    const completedTargets = agencyTargets.filter((t) => t.status === 'completed').length;
    const missedTargets = agencyTargets.filter((t) => t.status === 'missed').length;
    const avgPct =
      agencyTargets.length > 0
        ? Math.round(
            agencyTargets.reduce((sum, t) => {
              const eff = getEffectiveTargetDiamonds(t);
              const pct =
                t.targetDiamonds > 0 ? Math.min(100, (eff / t.targetDiamonds) * 100) : 100;
              return sum + pct;
            }, 0) / agencyTargets.length
          )
        : 0;
    return {
      totalHosts: agencyHosts.length,
      totalCharm,
      activeTargets,
      completedTargets,
      missedTargets,
      avgPct,
    };
  }, [agencyHosts, agencyTargets, userProfileMap]);

  // Derived data for Host / Regular User view
  const currentJoinedAgency = useMemo(
    () => agencies.find((a) => a.id === currentUser.agencyId) || null,
    [agencies, currentUser.agencyId]
  );

  const filteredDirectoryAgencies = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    return agencies.filter((ag) => {
      if (!q) return true;
      return (
        ag.name.toLowerCase().includes(q) ||
        ag.ownerName.toLowerCase().includes(q) ||
        ag.tagline.toLowerCase().includes(q)
      );
    });
  }, [agencies, directorySearch]);

  if (!open) return null;

  const agencyStatus = myHostAgency?.status || 'active';
  const isOwnerLocked = Boolean(myHostAgency && agencyStatus !== 'active');

  // ================= OWNER HANDLERS =================
  const handleProcessHostRequest = async (req: HostJoinRequest, approve: boolean) => {
    if (!myHostAgency) return;
    if (isOwnerLocked) {
      showToast(`Agency is ${agencyStatus}. Contact Super Admin to reactivate.`, 'error');
      return;
    }
    setBusyActionId(req.id);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'host_join_requests', req.id), {
        status: approve ? 'approved' : 'rejected',
        updatedAt: serverTimestamp(),
      });
      if (approve) {
        batch.update(doc(db, 'public_profiles', req.hostUid), {
          agencyId: myHostAgency.id,
          agencyName: clampString(myHostAgency.name, 80),
          updatedAt: serverTimestamp(),
        });
        const nextCount = Math.max(agencyHosts.length + 1, (myHostAgency.membersCount || 1) + 1);
        batch.update(doc(db, 'agencies', myHostAgency.id), {
          membersCount: nextCount,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();

      void createAppNotification({
        recipientUid: req.hostUid,
        type: 'system',
        title: approve ? 'Host Agency Request Approved!' : 'Host Agency Request Declined',
        body: approve
          ? `Welcome to ${myHostAgency.name}! Open your Agency Portal to view assigned targets and WhatsApp contact.`
          : `${myHostAgency.name} declined your host join request.`,
        targetId: myHostAgency.id,
        targetRoute: 'profile',
      });

      showToast(
        approve
          ? `${req.hostName} approved and added to ${myHostAgency.name}`
          : `Request from ${req.hostName} rejected`,
        approve ? 'gold' : 'info'
      );
    } catch {
      showToast('Could not update host request. Please try again.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleAssignTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myHostAgency) return;
    if (isOwnerLocked) {
      showToast(`Agency is ${agencyStatus}. Cannot assign targets while locked.`, 'error');
      return;
    }
    const host = agencyHosts.find((h) => h.uid === targetHostUid);
    if (!host) {
      showToast('Select a host from your roster first', 'error');
      return;
    }
    if (targetDiamonds <= 0 && targetLiveHours <= 0) {
      showToast('Enter a valid Diamonds or Live Hours target', 'error');
      return;
    }

    setCreatingTarget(true);
    try {
      const id = sanitizeId(`htgt_${Date.now()}_${host.uid.slice(0, 8)}`);
      const payload: HostTarget = {
        id,
        agencyId: myHostAgency.id,
        agencyName: clampString(myHostAgency.name, 80),
        agencyOwnerId: currentUser.uid,
        hostUid: host.uid,
        hostName: clampString(host.displayName, 60),
        hostAngelId: clampString(host.angelId, 24),
        periodLabel: clampString(targetPeriod.trim() || 'Monthly Target', 60),
        targetDiamonds: Math.max(0, Math.min(1000000000, Math.floor(targetDiamonds))),
        targetLiveHours: Math.max(0, Math.min(1000, Math.floor(targetLiveHours))),
        achievedDiamonds: 0,
        achievedLiveHours: 0,
        baselineCharm: Math.max(0, Math.floor(host.charmPoints || 0)),
        note: clampString(targetNote.trim(), 200),
        status: 'active',
      };
      await setDoc(doc(db, 'host_targets', id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      void createAppNotification({
        recipientUid: host.uid,
        type: 'system',
        title: `New Target Assigned · ${myHostAgency.name}`,
        body: `${payload.periodLabel}: ${payload.targetDiamonds.toLocaleString()} Diamonds & ${payload.targetLiveHours}h Live.`,
        targetId: id,
        targetRoute: 'profile',
      });

      setTargetNote('');
      showToast(`Target assigned to ${host.displayName}`, 'gold');
    } catch {
      showToast('Failed to assign target. Please try again.', 'error');
    } finally {
      setCreatingTarget(false);
    }
  };

  const handleUpdateTargetProgress = async (
    target: HostTarget,
    nextStatus?: 'active' | 'completed' | 'missed'
  ) => {
    if (!myHostAgency || isOwnerLocked) return;
    setBusyActionId(target.id);
    try {
      const achievedD =
        editingTargetId === target.id
          ? Math.max(0, Math.min(1000000000, Math.floor(editAchievedDiamonds)))
          : target.achievedDiamonds;
      const achievedH =
        editingTargetId === target.id
          ? Math.max(0, Math.min(1000, Math.floor(editAchievedHours)))
          : target.achievedLiveHours;
      await updateDoc(doc(db, 'host_targets', target.id), {
        achievedDiamonds: achievedD,
        achievedLiveHours: achievedH,
        status: nextStatus || target.status,
        updatedAt: serverTimestamp(),
      });
      setEditingTargetId(null);
      showToast(
        nextStatus ? `Target marked ${nextStatus}` : `Progress updated for ${target.hostName}`,
        'gold'
      );
    } catch {
      showToast('Failed to update target progress.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRemoveHost = async (host: PublicProfile) => {
    if (!myHostAgency || isOwnerLocked) return;
    if (host.uid === currentUser.uid) {
      showToast('Agency owner cannot remove themselves from their own agency.', 'error');
      return;
    }
    setBusyActionId(host.uid);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'public_profiles', host.uid), {
        agencyId: '',
        agencyName: '',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'agencies', myHostAgency.id), {
        membersCount: Math.max(1, (myHostAgency.membersCount || 1) - 1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      void createAppNotification({
        recipientUid: host.uid,
        type: 'system',
        title: `Removed from ${myHostAgency.name}`,
        body: 'Your host membership has ended. You can request to join another Host Agency anytime.',
        targetId: myHostAgency.id,
        targetRoute: 'profile',
      });

      setConfirmRemoveHostUid(null);
      showToast(`${host.displayName} removed from ${myHostAgency.name}`, 'info');
    } catch {
      showToast('Could not remove host from agency.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSaveWhatsAppSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myHostAgency || isOwnerLocked) return;
    setSavingSettings(true);
    try {
      const cleanWa = clampString(waDraft.trim(), 24);
      const cleanTagline = clampString(taglineDraft.trim(), 160);
      await updateDoc(doc(db, 'agencies', myHostAgency.id), {
        whatsappNumber: cleanWa,
        tagline: cleanTagline,
        updatedAt: serverTimestamp(),
      });
      showToast('Agency WhatsApp & details saved', 'gold');
    } catch {
      showToast('Failed to save agency WhatsApp settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  // ================= HOST / REGULAR USER HANDLERS =================
  const handleSendHostJoinRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestingAgency) return;
    if ((requestingAgency.status || 'active') !== 'active') {
      showToast('This agency is currently not accepting new hosts.', 'error');
      return;
    }
    const existingPending = myJoinRequests.find(
      (r) => r.agencyId === requestingAgency.id && r.status === 'pending'
    );
    if (existingPending) {
      showToast('You already have a pending request with this agency.', 'info');
      return;
    }
    setSubmittingHostReq(true);
    try {
      const id = sanitizeId(`hreq_${Date.now()}_${currentUser.uid.slice(0, 8)}`);
      const payload: HostJoinRequest = {
        id,
        agencyId: requestingAgency.id,
        agencyName: clampString(requestingAgency.name, 80),
        agencyOwnerId: requestingAgency.ownerId,
        hostUid: currentUser.uid,
        hostName: clampString(currentUser.displayName, 60),
        hostAngelId: clampString(currentUser.angelId, 24),
        hostAvatar: clampString(currentUser.avatarUrl, 500),
        hostLevel: currentUser.level || 0,
        whatsappNumber: clampString(hostReqWhatsApp.trim(), 24),
        note: clampString(hostReqNote.trim(), 220),
        status: 'pending',
      };
      await setDoc(doc(db, 'host_join_requests', id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (requestingAgency.ownerId && requestingAgency.ownerId !== currentUser.uid) {
        void createAppNotification({
          recipientUid: requestingAgency.ownerId,
          type: 'system',
          title: 'New Host Join Request',
          body: `${currentUser.displayName} (ID: ${currentUser.angelId}) requested to join ${requestingAgency.name}.`,
          targetId: id,
          targetRoute: 'profile',
        });
      }

      setRequestingAgency(null);
      setHostReqNote('');
      showToast(`Join request sent to ${requestingAgency.name}`, 'gold');
    } catch {
      showToast('Failed to send join request.', 'error');
    } finally {
      setSubmittingHostReq(false);
    }
  };

  const handleSubmitHostAgencyApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = clampString(appAgencyName.trim(), 80);
    const cleanWa = clampString(appWhatsApp.trim(), 24);
    if (cleanName.length < 2) {
      showToast('Agency Name must be at least 2 characters.', 'error');
      return;
    }
    if (sanitizeWhatsAppDigits(cleanWa).length < 7) {
      showToast('Please enter a valid WhatsApp number with country code.', 'error');
      return;
    }
    if (myApplications.some((a) => a.status === 'pending')) {
      showToast('You already have a pending Host Agency application under review.', 'info');
      return;
    }
    setSubmittingApp(true);
    try {
      const id = sanitizeId(`app_host_${Date.now()}_${currentUser.uid.slice(0, 8)}`);
      const payload: AgencyApplication = {
        id,
        type: 'host_agency',
        applicantUid: currentUser.uid,
        applicantName: clampString(currentUser.displayName, 60),
        applicantAngelId: clampString(currentUser.angelId, 24),
        applicantAvatar: clampString(currentUser.avatarUrl, 500),
        agencyName: cleanName,
        tagline: clampString(appTagline.trim() || 'Official Angel Live Host Agency', 160),
        whatsappNumber: cleanWa,
        experienceNote: clampString(appExperience.trim(), 300),
        status: 'pending',
        adminNote: '',
        reviewedBy: '',
      };
      await setDoc(doc(db, 'agency_applications', id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAppAgencyName('');
      setAppTagline('');
      setAppWhatsApp('');
      setAppExperience('');
      showToast('Host Agency application submitted to Super Admin!', 'gold');
    } catch {
      showToast('Failed to submit Host Agency application.', 'error');
    } finally {
      setSubmittingApp(false);
    }
  };

  const handleLeaveCurrentAgency = async () => {
    try {
      await updateMyProfile({ agencyId: '', agencyName: '' });
      setConfirmLeaveAgency(false);
      showToast('You are now an Independent Host', 'info');
    } catch {
      showToast('Could not leave agency.', 'error');
    }
  };

  const copyWhatsApp = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      showToast('WhatsApp number copied', 'gold');
    } catch {
      showToast(phone, 'info');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-3xl h-[92vh] sm:h-[86vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#110C1E] border border-[#C084FC]/30 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <header className="shrink-0 px-4 sm:px-6 py-4 bg-gradient-to-r from-[#231242] via-[#170F2B] to-[#1D1234] border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#9B5CFF] to-[#F5C451] text-[#140D04] flex items-center justify-center shrink-0 shadow-lg">
              <Building2 className="w-5 h-5 stroke-[2.3]" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
                  {myHostAgency ? myHostAgency.name : 'Host Agency Portal'}
                </h2>
                {myHostAgency && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                      agencyStatus === 'active'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                        : agencyStatus === 'frozen'
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-500/35'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                    }`}
                  >
                    {agencyStatus}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#B8AED1] truncate">
                {myHostAgency
                  ? `Agency Owner Dashboard · ${agencyHosts.length} Active Hosts`
                  : 'Host Requests · Target Progress · Agency Directory · WhatsApp Contact'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Host Agency Portal"
            className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/15 text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </header>

        {/* ================= OWNER PORTAL VIEW ================= */}
        {myHostAgency ? (
          <>
            {isOwnerLocked && (
              <div className="shrink-0 px-4 py-2.5 bg-rose-500/15 border-b border-rose-500/30 flex items-center gap-2 text-xs text-rose-200">
                <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" />
                <span>
                  Your Host Agency is currently <strong className="uppercase">{agencyStatus}</strong>.{' '}
                  {myHostAgency.statusReason || 'Write operations are locked by Super Admin.'}
                </span>
              </div>
            )}

            {/* Owner 5-Tab Bar */}
            <nav className="shrink-0 px-3 sm:px-5 py-2.5 bg-[#0C0817] border-b border-white/8 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'requests', label: 'Host Requests', icon: UserCheck, badge: pendingRequestsCount },
                  { id: 'targets', label: 'Target Assignment', icon: Target, badge: 0 },
                  { id: 'hosts', label: 'Host Management', icon: Users, badge: agencyHosts.length },
                  { id: 'reports', label: 'Performance Reports', icon: BarChart3, badge: 0 },
                  { id: 'whatsapp', label: 'WhatsApp Contact', icon: Phone, badge: 0 },
                ] as const
              ).map(({ id, label, icon: Icon, badge }) => {
                const active = ownerTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setOwnerTab(id)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition ${
                      active
                        ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                        : 'bg-white/[0.04] text-[#C8BEE3] hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                    {badge > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-extrabold ${
                          active
                            ? 'bg-black/20 text-[#140D04]'
                            : id === 'requests'
                            ? 'bg-rose-500 text-white'
                            : 'bg-white/10 text-[#F5C451]'
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* TAB 1: HOST REQUESTS */}
              {ownerTab === 'requests' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h3 className="text-sm font-bold text-white">Incoming Host Join Requests</h3>
                      <p className="text-xs text-[#9B8FC0]">
                        Approve hosts to add them directly to your agency roster and assign targets.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(['pending', 'all'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setRequestFilter(f)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize cursor-pointer ${
                            requestFilter === f
                              ? 'bg-[#C084FC]/25 border border-[#C084FC]/50 text-[#E5D4FF]'
                              : 'bg-white/5 text-[#9B8FC0]'
                          }`}
                        >
                          {f} {f === 'pending' ? `(${pendingRequestsCount})` : `(${joinRequests.length})`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    {visibleRequests.map((req) => {
                      const waUrl = buildWhatsAppUrl(
                        req.whatsappNumber,
                        `Assalam-o-Alaikum ${req.hostName}, regarding your Host Request for ${myHostAgency.name} on Angel Live.`
                      );
                      return (
                        <div
                          key={req.id}
                          className="rounded-2xl bg-[#161028] border border-white/10 p-4 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <AngelAvatar src={req.hostAvatar} name={req.hostName} size="sm" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className="text-sm font-bold text-white truncate">
                                    {req.hostName}
                                  </p>
                                  <LevelBadge level={req.hostLevel || 0} size="sm" />
                                </div>
                                <p className="text-[11px] font-mono-num text-[#9B8FC0]">
                                  ID: {req.hostAngelId} · {formatFirestoreDateTime(req.createdAt)}
                                </p>
                              </div>
                            </div>

                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase shrink-0 ${
                                req.status === 'pending'
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                                  : req.status === 'approved'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                              }`}
                            >
                              {req.status}
                            </span>
                          </div>

                          {req.note && (
                            <p className="text-xs text-[#D8CFF0] bg-white/[0.03] border border-white/8 rounded-xl px-3 py-2">
                              “{req.note}”
                            </p>
                          )}

                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            {waUrl ? (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[36px] px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5"
                              >
                                <Phone className="w-3.5 h-3.5" />
                                WhatsApp: {req.whatsappNumber}
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="text-[11px] text-[#9B8FC0]">No WhatsApp provided</span>
                            )}

                            {req.status === 'pending' && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={busyActionId === req.id || isOwnerLocked}
                                  onClick={() => void handleProcessHostRequest(req, false)}
                                  className="min-h-[36px] px-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Reject
                                </button>
                                <button
                                  type="button"
                                  disabled={busyActionId === req.id || isOwnerLocked}
                                  onClick={() => void handleProcessHostRequest(req, true)}
                                  className="min-h-[36px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#09140E] text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Approve Host
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {visibleRequests.length === 0 && (
                      <div className="rounded-2xl bg-[#161028] border border-white/8 p-8 text-center space-y-2">
                        <UserCheck className="w-8 h-8 text-[#9B8FC0] mx-auto" />
                        <p className="text-sm font-bold text-white">No host requests here</p>
                        <p className="text-xs text-[#9B8FC0]">
                          Share your agency name and WhatsApp contact so creators can apply to join.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: TARGET ASSIGNMENT */}
              {ownerTab === 'targets' && (
                <div className="space-y-5">
                  <form
                    onSubmit={handleAssignTarget}
                    className="rounded-2xl bg-[#161028] border border-[#F5C451]/25 p-4 space-y-3"
                  >
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
                      <Target className="w-4 h-4" /> Assign New Host Target
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-[#B8AED1]">Select Host</label>
                        <select
                          value={targetHostUid}
                          onChange={(e) => setTargetHostUid(e.target.value)}
                          required
                          className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                        >
                          <option value="">Choose a host in {myHostAgency.name}...</option>
                          {agencyHosts.map((h) => (
                            <option key={h.uid} value={h.uid}>
                              {h.displayName} (ID: {h.angelId}) · Lv.{h.level}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-[#B8AED1]">
                          Target Period Label
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={60}
                          value={targetPeriod}
                          onChange={(e) => setTargetPeriod(e.target.value)}
                          placeholder="e.g. Monthly · Jan 2027"
                          className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-[#B8AED1]">
                          Target Diamonds / Charm
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={1000000000}
                          value={targetDiamonds}
                          onChange={(e) => setTargetDiamonds(Number(e.target.value) || 0)}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-[#B8AED1]">
                          Target Live Hours
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          value={targetLiveHours}
                          onChange={(e) => setTargetLiveHours(Number(e.target.value) || 0)}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                        />
                      </div>
                    </div>
                    <input
                      type="text"
                      maxLength={200}
                      value={targetNote}
                      onChange={(e) => setTargetNote(e.target.value)}
                      placeholder="Optional note or bonus incentive (e.g. 10% extra bonus upon 100% completion)"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={creatingTarget || isOwnerLocked || agencyHosts.length === 0}
                      className="min-h-[42px] px-5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-4 h-4" />
                      {creatingTarget ? 'Assigning Target...' : 'Assign Target to Host'}
                    </button>
                  </form>

                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#B8AED1]">
                      Assigned Targets ({agencyTargets.length})
                    </h4>
                    {agencyTargets.map((t) => {
                      const effDiamonds = getEffectiveTargetDiamonds(t);
                      const dPct =
                        t.targetDiamonds > 0
                          ? Math.min(100, Math.round((effDiamonds / t.targetDiamonds) * 100))
                          : 100;
                      const hPct =
                        t.targetLiveHours > 0
                          ? Math.min(
                              100,
                              Math.round(((t.achievedLiveHours || 0) / t.targetLiveHours) * 100)
                            )
                          : 100;
                      const isEditing = editingTargetId === t.id;

                      return (
                        <div
                          key={t.id}
                          className="rounded-2xl bg-[#161028] border border-white/10 p-4 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-bold text-white">
                                {t.hostName}{' '}
                                <span className="text-[11px] font-mono-num text-[#9B8FC0]">
                                  ({t.hostAngelId})
                                </span>
                              </p>
                              <p className="text-xs text-[#F5C451] font-semibold">{t.periodLabel}</p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                                t.status === 'completed'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                                  : t.status === 'missed'
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                                  : 'bg-[#9B5CFF]/20 text-[#E5D4FF] border border-[#9B5CFF]/40'
                              }`}
                            >
                              {t.status}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-[#B8AED1] flex items-center gap-1">
                                  <Diamond className="w-3 h-3 text-[#C084FC]" /> Diamonds
                                </span>
                                <span className="font-mono-num font-bold text-white">
                                  {effDiamonds.toLocaleString()} / {t.targetDiamonds.toLocaleString()} ({dPct}%)
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                                <div
                                  className="h-full bg-gradient-to-r from-[#9B5CFF] to-[#F5C451]"
                                  style={{ width: `${dPct}%` }}
                                />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-[#B8AED1] flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-[#F5C451]" /> Live Hours
                                </span>
                                <span className="font-mono-num font-bold text-white">
                                  {t.achievedLiveHours || 0}h / {t.targetLiveHours}h ({hPct}%)
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                                <div
                                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-300"
                                  style={{ width: `${hPct}%` }}
                                />
                              </div>
                            </div>
                          </div>

                          {t.note && <p className="text-xs text-[#9B8FC0]">{t.note}</p>}

                          {isEditing ? (
                            <div className="pt-2 border-t border-white/8 flex flex-wrap items-end gap-2">
                              <div>
                                <label className="text-[10px] text-[#9B8FC0] block">
                                  Achieved Diamonds
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={editAchievedDiamonds}
                                  onChange={(e) =>
                                    setEditAchievedDiamonds(Number(e.target.value) || 0)
                                  }
                                  className="w-32 min-h-[36px] px-2.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] text-[#9B8FC0] block">
                                  Achieved Hours
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={editAchievedHours}
                                  onChange={(e) =>
                                    setEditAchievedHours(Number(e.target.value) || 0)
                                  }
                                  className="w-24 min-h-[36px] px-2.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                                />
                              </div>
                              <button
                                type="button"
                                disabled={busyActionId === t.id}
                                onClick={() => void handleUpdateTargetProgress(t)}
                                className="min-h-[36px] px-3.5 rounded-xl bg-[#F5C451] text-[#140D04] text-xs font-bold cursor-pointer"
                              >
                                Save Progress
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingTargetId(null)}
                                className="min-h-[36px] px-3 rounded-xl bg-white/8 text-xs text-[#C8BEE3] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 flex-wrap pt-1">
                              <button
                                type="button"
                                disabled={isOwnerLocked}
                                onClick={() => {
                                  setEditingTargetId(t.id);
                                  setEditAchievedDiamonds(effDiamonds);
                                  setEditAchievedHours(t.achievedLiveHours || 0);
                                }}
                                className="min-h-[34px] px-3 rounded-xl bg-white/8 hover:bg-white/14 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                              >
                                Log Progress
                              </button>
                              {t.status !== 'completed' && (
                                <button
                                  type="button"
                                  disabled={busyActionId === t.id || isOwnerLocked}
                                  onClick={() => void handleUpdateTargetProgress(t, 'completed')}
                                  className="min-h-[34px] px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold cursor-pointer disabled:opacity-50"
                                >
                                  Mark Completed
                                </button>
                              )}
                              {t.status === 'active' && (
                                <button
                                  type="button"
                                  disabled={busyActionId === t.id || isOwnerLocked}
                                  onClick={() => void handleUpdateTargetProgress(t, 'missed')}
                                  className="min-h-[34px] px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-xs font-bold cursor-pointer disabled:opacity-50"
                                >
                                  Mark Missed
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {agencyTargets.length === 0 && (
                      <div className="rounded-2xl bg-[#161028] border border-white/8 p-8 text-center text-xs text-[#9B8FC0]">
                        No targets assigned yet. Use the form above to assign monthly or weekly
                        targets to your hosts.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: HOST MANAGEMENT */}
              {ownerTab === 'hosts' && (
                <div className="space-y-4">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#9B8FC0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={hostSearch}
                      onChange={(e) => setHostSearch(e.target.value)}
                      placeholder="Search agency hosts by name, @username, or Angel ID..."
                      className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-[#161028] border border-white/12 text-xs text-white"
                    />
                  </div>

                  <div className="space-y-2.5">
                    {filteredHosts.map((host) => {
                      const activeTarget = agencyTargets.find(
                        (t) => t.hostUid === host.uid && t.status === 'active'
                      );
                      const targetPct = activeTarget
                        ? activeTarget.targetDiamonds > 0
                          ? Math.min(
                              100,
                              Math.round(
                                (getEffectiveTargetDiamonds(activeTarget) /
                                  activeTarget.targetDiamonds) *
                                  100
                              )
                            )
                          : 100
                        : null;
                      const isOwnerRow = host.uid === myHostAgency.ownerId;

                      return (
                        <div
                          key={host.uid}
                          className="rounded-2xl bg-[#161028] border border-white/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <AngelAvatar src={host.avatarUrl} name={host.displayName} size="sm" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="text-sm font-bold text-white truncate">
                                  {host.displayName}
                                </p>
                                <LevelBadge level={host.level || 0} size="sm" />
                                {isOwnerRow && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#F5C451]/20 text-[#F5C451] text-[9px] font-extrabold uppercase">
                                    Owner
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] font-mono-num text-[#9B8FC0]">
                                ID: {host.angelId} · Charm: {(host.charmPoints || 0).toLocaleString()}
                                {targetPct !== null ? ` · Target: ${targetPct}%` : ' · No active target'}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 flex-wrap">
                            {onMessageUser && !isOwnerRow && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onMessageUser(host);
                                }}
                                className="min-h-[34px] px-3 rounded-xl bg-[#9B5CFF]/20 hover:bg-[#9B5CFF]/30 border border-[#9B5CFF]/40 text-[#E5D4FF] text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                Chat
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setTargetHostUid(host.uid);
                                setOwnerTab('targets');
                              }}
                              className="min-h-[34px] px-3 rounded-xl bg-white/8 hover:bg-white/14 text-xs font-bold text-[#F5C451] cursor-pointer"
                            >
                              Set Target
                            </button>
                            {!isOwnerRow &&
                              (confirmRemoveHostUid === host.uid ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busyActionId === host.uid || isOwnerLocked}
                                    onClick={() => void handleRemoveHost(host)}
                                    className="min-h-[34px] px-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRemoveHostUid(null)}
                                    className="min-h-[34px] px-2.5 rounded-xl bg-white/10 text-xs text-white cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isOwnerLocked}
                                  onClick={() => setConfirmRemoveHostUid(host.uid)}
                                  className="min-h-[34px] px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <UserMinus className="w-3.5 h-3.5" />
                                  Remove
                                </button>
                              ))}
                          </div>
                        </div>
                      );
                    })}

                    {filteredHosts.length === 0 && (
                      <div className="rounded-2xl bg-[#161028] border border-white/8 p-8 text-center text-xs text-[#9B8FC0]">
                        No hosts match your search.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 4: PERFORMANCE REPORTS */}
              {ownerTab === 'reports' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-2xl bg-[#161028] border border-white/10 p-3.5">
                      <p className="text-[11px] text-[#9B8FC0]">Active Hosts</p>
                      <p className="font-mono-num text-xl font-bold text-white mt-1">
                        {reportMetrics.totalHosts}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#161028] border border-[#F5C451]/25 p-3.5">
                      <p className="text-[11px] text-[#F5C451]">Total Roster Charm</p>
                      <p className="font-mono-num text-xl font-bold text-[#F5C451] mt-1">
                        {reportMetrics.totalCharm.toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#161028] border border-emerald-500/25 p-3.5">
                      <p className="text-[11px] text-emerald-300">Avg Target Completion</p>
                      <p className="font-mono-num text-xl font-bold text-emerald-300 mt-1">
                        {reportMetrics.avgPct}%
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#161028] border border-[#C084FC]/25 p-3.5">
                      <p className="text-[11px] text-[#C084FC]">Targets Summary</p>
                      <p className="font-mono-num text-sm font-bold text-white mt-1.5">
                        {reportMetrics.completedTargets} Done · {reportMetrics.activeTargets} Live
                      </p>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#161028] border border-white/10 p-4 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
                      <TrendingUp className="w-4 h-4" /> Top Performing Hosts Leaderboard
                    </h4>
                    <div className="space-y-2.5">
                      {agencyHosts.slice(0, 10).map((host, idx) => {
                        const maxCharm = Math.max(1, agencyHosts[0]?.charmPoints || 1);
                        const barWidth = Math.max(
                          6,
                          Math.round(((host.charmPoints || 0) / maxCharm) * 100)
                        );
                        return (
                          <div key={host.uid} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-5 text-[11px] font-mono-num font-bold text-[#F5C451]">
                                  #{idx + 1}
                                </span>
                                <span className="font-semibold text-white truncate">
                                  {host.displayName}
                                </span>
                                <span className="text-[10px] font-mono-num text-[#9B8FC0]">
                                  Lv.{host.level}
                                </span>
                              </div>
                              <span className="font-mono-num text-xs font-bold text-[#F5C451] shrink-0">
                                {(host.charmPoints || 0).toLocaleString()} Charm
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-white/8 overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-[#9B5CFF] to-[#F5C451]"
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                      {agencyHosts.length === 0 && (
                        <p className="text-xs text-[#9B8FC0] text-center py-4">
                          Approve hosts to generate live performance reports.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: WHATSAPP CONTACT */}
              {ownerTab === 'whatsapp' && (
                <div className="space-y-4">
                  <form
                    onSubmit={handleSaveWhatsAppSettings}
                    className="rounded-2xl bg-[#161028] border border-emerald-500/25 p-4 space-y-3"
                  >
                    <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                      <Phone className="w-4 h-4" /> Official Agency WhatsApp Contact
                    </h3>
                    <p className="text-xs text-[#9B8FC0]">
                      Your WhatsApp contact is shown to your agency hosts and prospective creators
                      in the Agency Directory for instant support and onboarding.
                    </p>
                    <div className="space-y-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-[#B8AED1] block mb-1">
                          WhatsApp Number (include country code, e.g. +92 300 1234567)
                        </label>
                        <input
                          type="text"
                          maxLength={24}
                          value={waDraft}
                          onChange={(e) => setWaDraft(e.target.value)}
                          placeholder="+92 300 1234567"
                          className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-[#B8AED1] block mb-1">
                          Agency Tagline / Recruitment Bio
                        </label>
                        <input
                          type="text"
                          maxLength={160}
                          value={taglineDraft}
                          onChange={(e) => setTaglineDraft(e.target.value)}
                          placeholder="Daily PK battles, weekly salary bonuses, 24/7 WhatsApp support."
                          className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={savingSettings || isOwnerLocked}
                      className="min-h-[42px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#07140D] font-bold text-xs cursor-pointer disabled:opacity-50"
                    >
                      {savingSettings ? 'Saving...' : 'Save WhatsApp Contact'}
                    </button>
                  </form>

                  {buildWhatsAppUrl(waDraft) && (
                    <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-emerald-300">Live WhatsApp Preview</p>
                        <p className="text-xs text-white font-mono-num mt-0.5">{waDraft}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void copyWhatsApp(waDraft)}
                          className="min-h-[38px] px-3 rounded-xl bg-white/10 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" /> Copy
                        </button>
                        <a
                          href={buildWhatsAppUrl(
                            waDraft,
                            `Hello ${myHostAgency.name}! I want to connect via Angel Live Host Agency Portal.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[38px] px-4 rounded-xl bg-emerald-500 text-[#07140D] text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Phone className="w-3.5 h-3.5" /> Open WhatsApp
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        ) : (
          /* ================= REGULAR HOST / APPLICANT VIEW ================= */
          <>
            <nav className="shrink-0 px-3 sm:px-5 py-2.5 bg-[#0C0817] border-b border-white/8 flex items-center gap-2 overflow-x-auto">
              {(
                [
                  { id: 'my_agency', label: 'My Agency & Targets', icon: Target },
                  { id: 'directory', label: 'Join a Host Agency', icon: Building2 },
                  { id: 'apply_owner', label: 'Apply for Own Agency', icon: Award },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = userTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setUserTab(id)}
                    className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                      active
                        ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                        : 'bg-white/[0.04] text-[#C8BEE3] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* USER TAB 1: MY AGENCY & ASSIGNED TARGETS */}
              {userTab === 'my_agency' && (
                <div className="space-y-4">
                  {currentJoinedAgency ? (
                    <div className="rounded-2xl bg-gradient-to-br from-[#231345] to-[#161028] border border-[#C084FC]/35 p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-[11px] font-bold uppercase text-[#F5C451]">
                            Active Host Membership
                          </p>
                          <h3 className="font-display text-lg font-bold text-white mt-0.5">
                            {currentJoinedAgency.name}
                          </h3>
                          <p className="text-xs text-[#C8BEE3] mt-0.5">
                            {currentJoinedAgency.tagline}
                          </p>
                          <p className="text-[11px] text-[#9B8FC0] mt-1">
                            Leader: {currentJoinedAgency.ownerName} ·{' '}
                            {currentJoinedAgency.membersCount} Hosts
                          </p>
                        </div>
                        {confirmLeaveAgency ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleLeaveCurrentAgency()}
                              className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                            >
                              Leave
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmLeaveAgency(false)}
                              className="px-3 py-1.5 rounded-xl bg-white/10 text-white text-xs cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmLeaveAgency(true)}
                            className="px-3 py-1.5 rounded-xl bg-white/8 hover:bg-rose-500/20 text-xs font-bold text-rose-300 cursor-pointer shrink-0"
                          >
                            Leave Agency
                          </button>
                        )}
                      </div>

                      {currentJoinedAgency.whatsappNumber &&
                        buildWhatsAppUrl(currentJoinedAgency.whatsappNumber) && (
                          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs text-emerald-300 font-semibold flex items-center gap-1.5">
                              <Phone className="w-3.5 h-3.5" />
                              Manager WhatsApp: {currentJoinedAgency.whatsappNumber}
                            </span>
                            <a
                              href={buildWhatsAppUrl(
                                currentJoinedAgency.whatsappNumber,
                                `Hello ${currentJoinedAgency.ownerName}, I am ${currentUser.displayName} (ID: ${currentUser.angelId}) from ${currentJoinedAgency.name}.`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[36px] px-3.5 rounded-xl bg-emerald-500 text-[#07140D] text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              Chat on WhatsApp <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        )}
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-[#161028] border border-white/10 p-6 text-center space-y-2.5">
                      <Building2 className="w-8 h-8 text-[#C084FC] mx-auto" />
                      <p className="text-sm font-bold text-white">Independent Host</p>
                      <p className="text-xs text-[#9B8FC0] max-w-sm mx-auto">
                        Join an Official Host Agency to receive monthly targets, agency support, and
                        WhatsApp manager assistance.
                      </p>
                      <button
                        type="button"
                        onClick={() => setUserTab('directory')}
                        className="min-h-[38px] px-4 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-bold cursor-pointer"
                      >
                        Browse Host Agencies
                      </button>
                    </div>
                  )}

                  {/* My Assigned Targets */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
                      <Target className="w-4 h-4" /> My Assigned Targets ({myTargets.length})
                    </h4>
                    {myTargets.map((t) => {
                      const effD = getEffectiveTargetDiamonds(t);
                      const dPct =
                        t.targetDiamonds > 0
                          ? Math.min(100, Math.round((effD / t.targetDiamonds) * 100))
                          : 100;
                      const hPct =
                        t.targetLiveHours > 0
                          ? Math.min(
                              100,
                              Math.round(((t.achievedLiveHours || 0) / t.targetLiveHours) * 100)
                            )
                          : 100;
                      return (
                        <div
                          key={t.id}
                          className="rounded-2xl bg-[#161028] border border-white/10 p-4 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-sm font-bold text-white">{t.periodLabel}</p>
                              <p className="text-[11px] text-[#9B8FC0]">{t.agencyName}</p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                                t.status === 'completed'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : t.status === 'missed'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-[#9B5CFF]/20 text-[#E5D4FF]'
                              }`}
                            >
                              {t.status}
                            </span>
                          </div>
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-[#B8AED1]">Diamonds Progress</span>
                              <span className="font-mono-num text-white font-bold">
                                {effD.toLocaleString()} / {t.targetDiamonds.toLocaleString()} ({dPct}%)
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-[#9B5CFF] to-[#F5C451]"
                                style={{ width: `${dPct}%` }}
                              />
                            </div>
                          </div>
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-[#B8AED1]">Live Hours</span>
                              <span className="font-mono-num text-white font-bold">
                                {t.achievedLiveHours || 0}h / {t.targetLiveHours}h ({hPct}%)
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-emerald-500 to-teal-300"
                                style={{ width: `${hPct}%` }}
                              />
                            </div>
                          </div>
                          {t.note && <p className="text-xs text-[#9B8FC0]">{t.note}</p>}
                        </div>
                      );
                    })}
                    {myTargets.length === 0 && (
                      <p className="text-xs text-[#9B8FC0] rounded-2xl bg-[#161028] border border-white/8 p-5 text-center">
                        No targets assigned to your account yet.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* USER TAB 2: HOST AGENCY DIRECTORY & JOIN REQUEST */}
              {userTab === 'directory' && (
                <div className="space-y-4">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#9B8FC0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={directorySearch}
                      onChange={(e) => setDirectorySearch(e.target.value)}
                      placeholder="Search official Host Agencies..."
                      className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-[#161028] border border-white/12 text-xs text-white"
                    />
                  </div>

                  {requestingAgency && (
                    <form
                      onSubmit={handleSendHostJoinRequest}
                      className="rounded-2xl bg-[#1C1436] border border-[#F5C451]/45 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-[#F5C451]">
                          Request to Join: {requestingAgency.name}
                        </p>
                        <button
                          type="button"
                          onClick={() => setRequestingAgency(null)}
                          className="text-xs text-[#9B8FC0] hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                      <input
                        type="text"
                        maxLength={24}
                        value={hostReqWhatsApp}
                        onChange={(e) => setHostReqWhatsApp(e.target.value)}
                        placeholder="Your WhatsApp Number (optional, e.g. +92 300 ...)"
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                      />
                      <textarea
                        rows={2}
                        maxLength={220}
                        value={hostReqNote}
                        onChange={(e) => setHostReqNote(e.target.value)}
                        placeholder="Short note about your streaming schedule or experience..."
                        className="w-full p-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white resize-none"
                      />
                      <button
                        type="submit"
                        disabled={submittingHostReq}
                        className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {submittingHostReq ? 'Sending Request...' : 'Submit Host Request'}
                      </button>
                    </form>
                  )}

                  <div className="space-y-3">
                    {filteredDirectoryAgencies.map((ag) => {
                      const st = ag.status || 'active';
                      const isJoined = currentUser.agencyId === ag.id;
                      const pendingReq = myJoinRequests.find(
                        (r) => r.agencyId === ag.id && r.status === 'pending'
                      );
                      const waUrl = ag.whatsappNumber
                        ? buildWhatsAppUrl(
                            ag.whatsappNumber,
                            `Hello ${ag.name}, I am ${currentUser.displayName} (ID: ${currentUser.angelId}) interested in joining as a Host on Angel Live.`
                          )
                        : '';

                      return (
                        <div
                          key={ag.id}
                          className="rounded-2xl bg-[#161028] border border-white/10 p-4 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="text-sm font-bold text-white truncate">{ag.name}</h4>
                                {st !== 'active' && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-rose-500/20 text-rose-300">
                                    {st}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#9B8FC0] mt-0.5">{ag.tagline}</p>
                              <p className="text-[11px] font-mono-num text-[#F5C451] mt-1">
                                Leader: {ag.ownerName} · {ag.membersCount} Hosts ·{' '}
                                {(ag.monthlyCharm || 0).toLocaleString()} Charm
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                            {waUrl ? (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[34px] px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5"
                              >
                                <Phone className="w-3.5 h-3.5" /> WhatsApp Contact
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="text-[11px] text-[#9B8FC0]">
                                In-App Request Only
                              </span>
                            )}

                            {isJoined ? (
                              <span className="px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                                Current Agency
                              </span>
                            ) : pendingReq ? (
                              <span className="px-3 py-1.5 rounded-xl bg-amber-500/20 text-amber-300 text-xs font-bold">
                                Request Pending
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={st !== 'active'}
                                onClick={() => setRequestingAgency(ag)}
                                className="min-h-[34px] px-3.5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-bold cursor-pointer disabled:opacity-40"
                              >
                                Request to Join
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {filteredDirectoryAgencies.length === 0 && (
                      <p className="text-xs text-[#9B8FC0] text-center py-8">
                        No Host Agencies found yet.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* USER TAB 3: APPLY TO OPEN OWN HOST AGENCY */}
              {userTab === 'apply_owner' && (
                <div className="space-y-4">
                  <form
                    onSubmit={handleSubmitHostAgencyApplication}
                    className="rounded-2xl bg-[#161028] border border-[#F5C451]/25 p-4 space-y-3"
                  >
                    <div className="flex items-center gap-2 text-[#F5C451]">
                      <Sparkles className="w-4 h-4" />
                      <h3 className="text-xs font-bold uppercase tracking-wider">
                        Apply for Official Host Agency License
                      </h3>
                    </div>
                    <p className="text-xs text-[#9B8FC0]">
                      Once approved by Super Admin, your full Host Agency Owner Portal unlocks
                      (Host Requests, Target Assignment, Host Management, Performance Reports &amp;
                      WhatsApp Contact).
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        value={appAgencyName}
                        onChange={(e) => setAppAgencyName(e.target.value)}
                        placeholder="Proposed Agency Name"
                        className="min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                      />
                      <input
                        type="text"
                        required
                        maxLength={24}
                        value={appWhatsApp}
                        onChange={(e) => setAppWhatsApp(e.target.value)}
                        placeholder="Official WhatsApp (+92 300 ...)"
                        className="min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                      />
                    </div>
                    <input
                      type="text"
                      maxLength={160}
                      value={appTagline}
                      onChange={(e) => setAppTagline(e.target.value)}
                      placeholder="Agency Tagline / Recruitment Message"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                    />
                    <textarea
                      rows={3}
                      maxLength={300}
                      value={appExperience}
                      onChange={(e) => setAppExperience(e.target.value)}
                      placeholder="Tell Super Admin how many hosts you plan to recruit and your agency management experience..."
                      className="w-full p-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white resize-none"
                    />
                    <button
                      type="submit"
                      disabled={submittingApp}
                      className="min-h-[42px] px-5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-xs cursor-pointer disabled:opacity-50"
                    >
                      {submittingApp ? 'Submitting Application...' : 'Submit Host Agency Application'}
                    </button>
                  </form>

                  {myApplications.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[#B8AED1]">
                        My Host Agency Applications
                      </h4>
                      {myApplications.map((app) => (
                        <div
                          key={app.id}
                          className="rounded-2xl bg-[#161028] border border-white/10 p-3.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-bold text-white">{app.agencyName}</p>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                                app.status === 'approved'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : app.status === 'rejected'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {app.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#9B8FC0]">
                            WhatsApp: {app.whatsappNumber} · {formatFirestoreDateTime(app.createdAt)}
                          </p>
                          {app.adminNote && (
                            <p className="text-xs text-amber-200 flex items-center gap-1.5 pt-1">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              Admin Note: {app.adminNote}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
