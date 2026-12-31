import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Crown,
  KeyRound,
  Search,
  Shield,
  ShieldCheck,
  ShieldOff,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  UserPlus,
  VideoOff,
  X,
} from 'lucide-react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { clampArray, clampString, db, sanitizeId } from '../firebase';
import { useAngelLive } from '../context/AngelLiveContext';
import {
  ALL_ADMIN_PERMISSION_KEYS,
  ALL_MOD_POWER_KEYS,
  ASSIGNABLE_ADMIN_SECTIONS,
  DEFAULT_MODERATOR_POWERS,
  DEFAULT_OFFICIAL_POWERS,
  MOD_POWER_DEFINITIONS,
  type AdminPermissionKey,
  type ModPowerKey,
} from '../data/adminPermissions';
import { isSuperAdminEmail } from '../utils/superAdmin';
import { AngelAvatar } from './AngelAvatar';
import { LevelBadge } from './LevelBadge';
import {
  AngelAdminBadge,
  AngelOfficialBadge,
  OfficialModeratorBadge,
  StaffRoleBadges,
} from './VerificationBadges';
import { hasEffectiveBlueTick } from '../data/vipCharmSystem';
import type { PrivateUser, PublicProfile, StaffRoleRecord, StaffRoleType } from '../types/angel';

interface SuperAdminStaffManagerProps {
  mode: 'admin_access' | 'officials' | 'moderators';
  profiles: PublicProfile[];
  privateMap: Map<string, PrivateUser>;
  staffRoles: StaffRoleRecord[];
  canAssignModerators: boolean;
}

function computeCombinedStaffRole(
  hasAdmin: boolean,
  hasOfficial: boolean,
  hasModerator: boolean
): StaffRoleType | null {
  if (hasAdmin && hasOfficial) return 'admin_official';
  if (hasAdmin && hasModerator) return 'admin_moderator';
  if (hasAdmin) return 'admin';
  if (hasOfficial && hasModerator) return 'official_moderator';
  if (hasOfficial) return 'official';
  if (hasModerator) return 'moderator';
  return null;
}

function deriveFlagsFromRecord(
  profile?: PublicProfile | null,
  record?: StaffRoleRecord | null
): { isAdmin: boolean; isOfficial: boolean; isMod: boolean } {
  const role = record?.role;
  const isAdmin = Boolean(
    profile?.isAngelAdmin ||
      record?.isAngelAdmin ||
      role === 'admin' ||
      role === 'admin_moderator' ||
      role === 'admin_official'
  );
  const isOfficial = Boolean(
    profile?.isAngelOfficial ||
      record?.isAngelOfficial ||
      role === 'official' ||
      role === 'admin_official' ||
      role === 'official_moderator'
  );
  const isMod = Boolean(
    profile?.isOfficialModerator ||
      record?.isOfficialModerator ||
      role === 'moderator' ||
      role === 'admin_moderator' ||
      role === 'official_moderator'
  );
  return { isAdmin, isOfficial, isMod };
}

function buildFallbackProfileFromStaff(s: StaffRoleRecord): PublicProfile {
  return {
    uid: s.uid,
    displayName: s.displayName || 'Staff Member',
    username: s.angelId || 'staff',
    angelId: s.angelId || '',
    avatarUrl: s.avatarUrl || '',
    bio: '',
    country: '',
    visibility: 'public',
    onboardingCompleted: true,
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
    isAngelAdmin: Boolean(
      s.isAngelAdmin || s.role === 'admin' || s.role === 'admin_moderator' || s.role === 'admin_official'
    ),
    isAngelOfficial: Boolean(
      s.isAngelOfficial || s.role === 'official' || s.role === 'admin_official' || s.role === 'official_moderator'
    ),
    isOfficialModerator: Boolean(
      s.isOfficialModerator ||
        s.role === 'moderator' ||
        s.role === 'admin_moderator' ||
        s.role === 'official_moderator'
    ),
  };
}

export const SuperAdminStaffManager: React.FC<SuperAdminStaffManagerProps> = ({
  mode,
  profiles,
  privateMap,
  staffRoles,
  canAssignModerators,
}) => {
  const { isSuperAdmin, firebaseUser, showToast, logAdminAction } = useAngelLive();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<PublicProfile | null>(null);
  const [selectedPermissions, setSelectedPermissions] = useState<Set<string>>(() => new Set());
  const [selectedModPowers, setSelectedModPowers] = useState<Set<string>>(() => new Set());
  const [grantAdminBadge, setGrantAdminBadge] = useState(false);
  const [grantOfficialBadge, setGrantOfficialBadge] = useState(false);
  const [grantModeratorBadge, setGrantModeratorBadge] = useState(false);
  const [staffNote, setStaffNote] = useState('');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  const staffByUid = useMemo(() => {
    const map = new Map<string, StaffRoleRecord>();
    staffRoles.forEach((r) => map.set(r.uid, r));
    return map;
  }, [staffRoles]);

  const delegatedAdmins = useMemo(
    () =>
      staffRoles.filter(
        (r) =>
          r.isAngelAdmin ||
          r.role === 'admin' ||
          r.role === 'admin_moderator' ||
          r.role === 'admin_official'
      ),
    [staffRoles]
  );

  const activeOfficials = useMemo(() => {
    const uidSet = new Set<string>();
    const list: PublicProfile[] = [];
    profiles.forEach((p) => {
      const staff = staffByUid.get(p.uid);
      const flags = deriveFlagsFromRecord(p, staff);
      if (flags.isOfficial) {
        uidSet.add(p.uid);
        list.push(p);
      }
    });
    staffRoles.forEach((s) => {
      const flags = deriveFlagsFromRecord(null, s);
      if (flags.isOfficial && !uidSet.has(s.uid)) {
        uidSet.add(s.uid);
        list.push(buildFallbackProfileFromStaff(s));
      }
    });
    return list;
  }, [profiles, staffRoles, staffByUid]);

  const activeModerators = useMemo(() => {
    const uidSet = new Set<string>();
    const list: PublicProfile[] = [];
    profiles.forEach((p) => {
      const staff = staffByUid.get(p.uid);
      const flags = deriveFlagsFromRecord(p, staff);
      if (flags.isMod) {
        uidSet.add(p.uid);
        list.push(p);
      }
    });
    staffRoles.forEach((s) => {
      const flags = deriveFlagsFromRecord(null, s);
      if (flags.isMod && !uidSet.has(s.uid)) {
        uidSet.add(s.uid);
        list.push(buildFallbackProfileFromStaff(s));
      }
    });
    return list;
  }, [profiles, staffRoles, staffByUid]);

  const activeLiveBans = useMemo(() => {
    const now = Date.now();
    return profiles.filter((p) => {
      if (!p.liveBanUntil) return false;
      const ends = Date.parse(p.liveBanUntil);
      return !Number.isNaN(ends) && ends > now;
    });
  }, [profiles]);

  const warnedUsers = useMemo(
    () =>
      profiles
        .filter((p) => (p.warningsCount || 0) > 0)
        .sort((a, b) => (b.warningsCount || 0) - (a.warningsCount || 0)),
    [profiles]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return profiles
      .filter((u) => {
        const priv = privateMap.get(u.uid);
        return (
          u.displayName.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.angelId.toLowerCase().includes(q) ||
          u.uid.toLowerCase().includes(q) ||
          (priv?.email || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [profiles, privateMap, searchQuery]);

  const openEditorForUser = (user: PublicProfile) => {
    const existing = staffByUid.get(user.uid);
    const flags = deriveFlagsFromRecord(user, existing);
    const existingPerms = Array.isArray(existing?.permissions) ? existing.permissions : [];
    const hasExistingModPowers = Array.isArray(existing?.modPowers);
    let initialModPowers: string[] = hasExistingModPowers
      ? existing!.modPowers!
      : flags.isOfficial
      ? DEFAULT_OFFICIAL_POWERS
      : flags.isMod
      ? DEFAULT_MODERATOR_POWERS
      : [];

    if (!hasExistingModPowers && initialModPowers.length === 0) {
      if (mode === 'officials') initialModPowers = [...DEFAULT_OFFICIAL_POWERS];
      else if (mode === 'moderators') initialModPowers = [...DEFAULT_MODERATOR_POWERS];
      else if (mode === 'admin_access') initialModPowers = [...DEFAULT_OFFICIAL_POWERS];
    }

    setSelectedUser(user);
    setSelectedPermissions(new Set(existingPerms));
    setSelectedModPowers(new Set(initialModPowers));
    setGrantAdminBadge(mode === 'admin_access' ? true : flags.isAdmin);
    setGrantOfficialBadge(mode === 'officials' ? true : flags.isOfficial);
    setGrantModeratorBadge(mode === 'moderators' ? true : flags.isMod);
    setStaffNote(existing?.note || '');

    const expanded: Record<string, boolean> = {};
    ASSIGNABLE_ADMIN_SECTIONS.forEach((sec) => {
      expanded[sec.id] = mode === 'admin_access' || existingPerms.length > 0;
    });
    setExpandedSections(expanded);
  };

  const togglePermission = (key: AdminPermissionKey) => {
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSectionAll = (sectionKeys: AdminPermissionKey[]) => {
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      const allChecked = sectionKeys.every((k) => next.has(k));
      if (allChecked) {
        sectionKeys.forEach((k) => next.delete(k));
      } else {
        sectionKeys.forEach((k) => next.add(k));
      }
      return next;
    });
  };

  const toggleModPower = (key: ModPowerKey) => {
    setSelectedModPowers((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSaveStaffConfig = async () => {
    if (!selectedUser) return;
    if (mode !== 'moderators' && !isSuperAdmin) {
      showToast('Only the Main Super Admin can configure Admins and Officials.', 'error');
      return;
    }
    if (mode === 'moderators' && !canAssignModerators && !isSuperAdmin) {
      showToast('You do not have permission to configure Official Moderators.', 'error');
      return;
    }

    const targetEmail =
      privateMap.get(selectedUser.uid)?.email || staffByUid.get(selectedUser.uid)?.email || '';
    if (isSuperAdminEmail(targetEmail)) {
      showToast('This account is already a Main Super Admin with full access.', 'info');
      return;
    }

    const existingRec = staffByUid.get(selectedUser.uid);
    const existingFlags = deriveFlagsFromRecord(selectedUser, existingRec);

    const finalAdmin = isSuperAdmin ? grantAdminBadge : existingFlags.isAdmin;
    const finalOfficial = isSuperAdmin ? grantOfficialBadge : existingFlags.isOfficial;
    const finalMod = grantModeratorBadge;

    const permsArray = isSuperAdmin
      ? clampArray(
          Array.from(selectedPermissions).filter((k) =>
            (ALL_ADMIN_PERMISSION_KEYS as readonly string[]).includes(k)
          ),
          40
        )
      : clampArray(existingRec?.permissions || [], 40);

    const modPowersArray = clampArray(
      Array.from(selectedModPowers).filter((k) =>
        (ALL_MOD_POWER_KEYS as readonly string[]).includes(k)
      ),
      20
    );

    const combinedRole = computeCombinedStaffRole(
      finalAdmin || permsArray.length > 0 && !finalOfficial && !finalMod,
      finalOfficial,
      finalMod
    );

    if (!combinedRole) {
      showToast('Enable at least one Staff Role badge before saving.', 'error');
      return;
    }

    setSaving(true);
    const cleanUid = sanitizeId(selectedUser.uid);

    try {
      const staffPayload: Record<string, unknown> = {
        uid: cleanUid,
        displayName: clampString(selectedUser.displayName || 'Angel Staff', 60),
        angelId: clampString(selectedUser.angelId || '', 40),
        email: clampString(targetEmail, 160),
        avatarUrl: clampString(selectedUser.avatarUrl || '', 500),
        role: combinedRole,
        permissions: permsArray,
        modPowers: modPowersArray,
        isAngelAdmin: finalAdmin,
        isAngelOfficial: finalOfficial,
        isOfficialModerator: finalMod,
        assignedBy: clampString(firebaseUser?.uid || 'super_admin', 128),
        assignedByEmail: clampString(firebaseUser?.email || 'Super Admin', 160),
        note: clampString(staffNote, 160),
        updatedAt: serverTimestamp(),
      };
      if (!existingRec) {
        staffPayload.createdAt = serverTimestamp();
      }
      await setDoc(doc(db, 'staff_roles', cleanUid), staffPayload, { merge: true });

      const profilePatch: Record<string, unknown> = {
        isOfficialModerator: finalMod,
        updatedAt: serverTimestamp(),
      };
      if (isSuperAdmin) {
        profilePatch.isAngelAdmin = finalAdmin;
        profilePatch.isAngelOfficial = finalOfficial;
      }
      await updateDoc(doc(db, 'public_profiles', cleanUid), profilePatch);

      const roleTags = [
        finalAdmin ? 'Angel Live Admin' : '',
        finalOfficial ? 'Angel Live Official' : '',
        finalMod ? 'Official Moderator' : '',
      ]
        .filter(Boolean)
        .join(' + ');

      await logAdminAction(
        mode === 'officials'
          ? 'CONFIGURE_ANGEL_OFFICIAL'
          : mode === 'moderators'
          ? 'CONFIGURE_OFFICIAL_MODERATOR'
          : 'CONFIGURE_ANGEL_ADMIN',
        cleanUid,
        `Updated ${selectedUser.displayName} (${selectedUser.angelId}): [${roleTags}] · ${permsArray.length} Admin opts · ${modPowersArray.length} Live powers`
      );

      showToast(
        `${selectedUser.displayName} updated (${roleTags} · ${modPowersArray.length} live powers${
          permsArray.length > 0 ? ` · ${permsArray.length} admin opts` : ''
        }).`,
        'gold'
      );
      setSelectedUser(null);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not save staff role configuration.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeTier = async (
    uid: string,
    displayName: string,
    angelId: string,
    tier: 'admin' | 'official' | 'moderator'
  ) => {
    if (tier !== 'moderator' && !isSuperAdmin) return;
    if (tier === 'moderator' && !canAssignModerators && !isSuperAdmin) return;

    setSaving(true);
    const cleanUid = sanitizeId(uid);
    const existing = staffByUid.get(cleanUid);
    const profile = profiles.find((p) => p.uid === cleanUid);
    const flags = deriveFlagsFromRecord(profile, existing);

    const nextAdmin = tier === 'admin' ? false : flags.isAdmin;
    const nextOfficial = tier === 'official' ? false : flags.isOfficial;
    const nextMod = tier === 'moderator' ? false : flags.isMod;
    const nextRole = computeCombinedStaffRole(nextAdmin, nextOfficial, nextMod);

    try {
      const profilePatch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (tier === 'admin') profilePatch.isAngelAdmin = false;
      if (tier === 'official') profilePatch.isAngelOfficial = false;
      if (tier === 'moderator') profilePatch.isOfficialModerator = false;
      await updateDoc(doc(db, 'public_profiles', cleanUid), profilePatch);

      if (!nextRole) {
        await deleteDoc(doc(db, 'staff_roles', cleanUid)).catch(() => {});
      } else {
        await updateDoc(doc(db, 'staff_roles', cleanUid), {
          role: nextRole,
          isAngelAdmin: nextAdmin,
          isAngelOfficial: nextOfficial,
          isOfficialModerator: nextMod,
          permissions: nextAdmin || nextOfficial ? existing?.permissions || [] : [],
          updatedAt: serverTimestamp(),
        });
      }

      await logAdminAction(
        `REVOKE_${tier.toUpperCase()}`,
        cleanUid,
        `Revoked ${tier} role from ${displayName} (${angelId})`
      );
      showToast(
        `Removed ${
          tier === 'admin'
            ? 'Angel Live Admin'
            : tier === 'official'
            ? 'Angel Live Official'
            : 'Official Moderator'
        } from ${displayName}.`,
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to revoke role.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLiftLiveBan = async (user: PublicProfile) => {
    setSaving(true);
    const cleanUid = sanitizeId(user.uid);
    try {
      await updateDoc(doc(db, 'public_profiles', cleanUid), {
        liveBanUntil: '',
        liveBanReason: '',
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(
        'LIFT_LIVE_BAN',
        cleanUid,
        `Lifted Live Ban for ${user.displayName} (${user.angelId})`
      );
      showToast(`Live Ban lifted for ${user.displayName}.`, 'gold');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to lift live ban.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleClearWarnings = async (user: PublicProfile) => {
    setSaving(true);
    const cleanUid = sanitizeId(user.uid);
    try {
      await updateDoc(doc(db, 'public_profiles', cleanUid), {
        warningsCount: 0,
        lastWarningReason: '',
        lastWarningAt: '',
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(
        'CLEAR_WARNINGS',
        cleanUid,
        `Cleared warning record for ${user.displayName} (${user.angelId})`
      );
      showToast(`Warnings cleared for ${user.displayName}.`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to clear warnings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const formatRemainingTime = (iso?: string) => {
    if (!iso) return '';
    const diff = Date.parse(iso) - Date.now();
    if (Number.isNaN(diff) || diff <= 0) return 'Expired';
    const hrs = Math.floor(diff / (60 * 60 * 1000));
    const mins = Math.max(1, Math.ceil((diff % (60 * 60 * 1000)) / (60 * 1000)));
    return hrs > 0 ? `${hrs}h ${mins}m left` : `${mins}m left`;
  };

  const renderPermissionModal = () => {
    if (!selectedUser) return null;
    const showAdminMatrix = isSuperAdmin && (mode === 'admin_access' || mode === 'officials' || grantAdminBadge || grantOfficialBadge);
    const allModChecked = ALL_MOD_POWER_KEYS.every((k) => selectedModPowers.has(k));

    return (
      <div className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
        <div className="w-full max-w-3xl max-h-[92vh] rounded-3xl bg-[#130D22] border border-[#F5C451]/45 shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="shrink-0 px-5 py-4 bg-gradient-to-r from-[#22123A] to-[#1A102B] border-b border-white/10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <AngelAvatar
                src={selectedUser.avatarUrl}
                name={selectedUser.displayName}
                size="sm"
                showBlueTick={hasEffectiveBlueTick(selectedUser)}
              />
              <div className="min-w-0">
                <h4 className="text-sm font-extrabold text-white truncate">
                  Configure Staff Access: {selectedUser.displayName}
                </h4>
                <p className="text-[11px] font-mono-num text-[#F5C451] truncate">
                  {selectedUser.angelId} · {selectedModPowers.size}/{ALL_MOD_POWER_KEYS.length} Live
                  Powers
                  {showAdminMatrix
                    ? ` · ${selectedPermissions.size}/${ALL_ADMIN_PERMISSION_KEYS.length} Admin Options`
                    : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedUser(null)}
              className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {/* Permanent Role Badges Row */}
            <div className="rounded-2xl bg-[#0D0919] border border-white/10 p-3.5 space-y-2.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#F5C451]">
                Permanent Profile &amp; Chat Badges
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {isSuperAdmin && (
                  <label
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                      grantAdminBadge
                        ? 'bg-[#2A1546] border-[#F5C451]/70'
                        : 'bg-[#120D22] border-white/10'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={grantAdminBadge}
                      onChange={(e) => setGrantAdminBadge(e.target.checked)}
                      className="w-4 h-4 accent-[#F5C451] shrink-0"
                    />
                    <div className="min-w-0 space-y-1">
                      <AngelAdminBadge compact />
                      <p className="text-[10px] text-[#B8AED1]">Royal Admin Tag</p>
                    </div>
                  </label>
                )}

                {isSuperAdmin && (
                  <label
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                      grantOfficialBadge
                        ? 'bg-[#0C263B] border-sky-400/70'
                        : 'bg-[#120D22] border-white/10'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={grantOfficialBadge}
                      onChange={(e) => setGrantOfficialBadge(e.target.checked)}
                      className="w-4 h-4 accent-sky-400 shrink-0"
                    />
                    <div className="min-w-0 space-y-1">
                      <AngelOfficialBadge compact />
                      <p className="text-[10px] text-[#B8AED1]">Official Staff Tag</p>
                    </div>
                  </label>
                )}

                <label
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                    grantModeratorBadge
                      ? 'bg-[#0B2B23] border-emerald-400/70'
                      : 'bg-[#120D22] border-white/10'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={grantModeratorBadge}
                    onChange={(e) => setGrantModeratorBadge(e.target.checked)}
                    className="w-4 h-4 accent-emerald-400 shrink-0"
                  />
                  <div className="min-w-0 space-y-1">
                    <OfficialModeratorBadge compact />
                    <p className="text-[10px] text-[#B8AED1]">Moderator Shield Tag</p>
                  </div>
                </label>
              </div>
            </div>

            {/* Staff Note */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#C8BEE3]">
                Role Title / Internal Note (Optional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={staffNote}
                onChange={(e) => setStaffNote(e.target.value)}
                placeholder="e.g. Head Official, Night Live Patrol, Payout Admin..."
                className="w-full min-h-[40px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
              />
            </div>

            {/* Granular Field / Live & Party Moderation Powers */}
            <div className="rounded-2xl bg-[#11152A] border border-sky-400/35 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h5 className="text-xs font-extrabold text-sky-200 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-sky-400" />
                    Live &amp; Party Field Powers ({selectedModPowers.size}/{ALL_MOD_POWER_KEYS.length})
                  </h5>
                  <p className="text-[10px] text-[#A8B4D4] mt-0.5">
                    Tick the exact enforcement actions this user can perform inside Live &amp; Party
                    rooms. Unticked powers are completely disabled for them.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedModPowers(
                        allModChecked ? new Set() : new Set(ALL_MOD_POWER_KEYS)
                      )
                    }
                    className="min-h-[30px] px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-sky-200 text-[10px] font-bold cursor-pointer"
                  >
                    {allModChecked ? 'Clear Powers' : 'Select All Powers'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {MOD_POWER_DEFINITIONS.map((power) => {
                  const checked = selectedModPowers.has(power.key);
                  return (
                    <label
                      key={power.key}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                        checked
                          ? 'bg-sky-500/16 border-sky-400/55'
                          : 'bg-[#0B0814] border-white/8 hover:border-white/20'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleModPower(power.key)}
                        className="w-4 h-4 mt-0.5 accent-sky-400 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-white leading-tight">
                          {power.label}
                        </p>
                        <p className="text-[10px] text-[#9B8FC0] mt-0.5 leading-snug">
                          {power.description}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Admin Console Sections Matrix (Super Admin Only — for Admins & Officials) */}
            {showAdminMatrix && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div>
                    <h5 className="text-xs font-extrabold text-[#F5C451] flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4" />
                      Admin Console Panel Sections ({selectedPermissions.size}/
                      {ALL_ADMIN_PERMISSION_KEYS.length})
                    </h5>
                    <p className="text-[10px] text-[#9B8FC0]">
                      Optional for Officials, core for Admins. Only ticked sections appear in their
                      Admin Panel.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedPermissions(new Set(ALL_ADMIN_PERMISSION_KEYS))}
                      className="min-h-[30px] px-2.5 rounded-lg bg-[#F5C451]/20 hover:bg-[#F5C451]/30 border border-[#F5C451]/45 text-[#F5C451] text-[10px] font-bold cursor-pointer"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPermissions(new Set())}
                      className="min-h-[30px] px-2.5 rounded-lg bg-white/8 hover:bg-white/15 text-[#D7CEF0] text-[10px] font-bold cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                {ASSIGNABLE_ADMIN_SECTIONS.map((sec) => {
                  const secKeys = sec.permissions.map((p) => p.key);
                  const checkedCount = secKeys.filter((k) => selectedPermissions.has(k)).length;
                  const allChecked = checkedCount === secKeys.length && secKeys.length > 0;
                  const isExpanded = expandedSections[sec.id] !== false;

                  return (
                    <div
                      key={sec.id}
                      className={`rounded-2xl border transition-colors ${
                        checkedCount > 0
                          ? 'bg-[#17112B] border-[#F5C451]/40'
                          : 'bg-[#0E0A1A] border-white/10'
                      }`}
                    >
                      <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSections((prev) => ({
                              ...prev,
                              [sec.id]: !isExpanded,
                            }))
                          }
                          className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-[#F5C451] shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-[#9B8FC0] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-white truncate">
                              {sec.label}
                            </p>
                            <p className="text-[10px] text-[#9B8FC0] truncate">
                              {sec.description}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleSectionAll(secKeys)}
                          className={`min-h-[30px] px-2.5 rounded-lg text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer border ${
                            allChecked
                              ? 'bg-[#F5C451] text-[#140D04] border-[#F5C451]'
                              : checkedCount > 0
                              ? 'bg-[#F5C451]/20 text-[#F5C451] border-[#F5C451]/50'
                              : 'bg-white/6 text-[#C8BEE3] border-white/12'
                          }`}
                        >
                          {allChecked ? (
                            <CheckSquare className="w-3.5 h-3.5" />
                          ) : (
                            <Square className="w-3.5 h-3.5" />
                          )}
                          {checkedCount}/{secKeys.length}
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="px-4 pb-3 pt-1 border-t border-white/6 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {sec.permissions.map((opt) => {
                            const checked = selectedPermissions.has(opt.key);
                            return (
                              <label
                                key={opt.key}
                                className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                                  checked
                                    ? 'bg-[#221740] border-[#F5C451]/55'
                                    : 'bg-[#0B0814] border-white/8 hover:border-white/20'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePermission(opt.key)}
                                  className="w-4 h-4 mt-0.5 accent-[#F5C451] shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="text-[11px] font-bold text-white leading-tight">
                                    {opt.label}
                                  </p>
                                  <p className="text-[10px] text-[#9B8FC0] mt-0.5 leading-snug">
                                    {opt.description}
                                  </p>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer Save Bar */}
          <div className="shrink-0 px-5 py-3.5 bg-[#0E0A1A] border-t border-white/10 flex items-center justify-between gap-3">
            <p className="text-[11px] text-[#9B8FC0]">
              Protected Staff Immunity: Hosts &amp; users cannot kick or block assigned staff.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="min-h-[40px] px-4 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-bold text-[#D7CEF0] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveStaffConfig()}
                className="min-h-[40px] px-5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-extrabold text-xs flex items-center gap-1.5 cursor-pointer hover:brightness-110 disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Access & Powers'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ==================== MODE 1: ANGEL LIVE ADMINS ====================
  if (mode === 'admin_access') {
    if (!isSuperAdmin) {
      return (
        <div className="rounded-2xl bg-[#151026] border border-rose-500/35 p-6 text-center space-y-2">
          <ShieldOff className="w-8 h-8 text-rose-400 mx-auto" />
          <p className="text-sm font-bold text-white">Main Super Admin Only</p>
          <p className="text-xs text-[#9B8FC0]">
            Only the primary Angel Live Super Admin can assign or edit Angel Live Admin access.
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        {/* Intro Banner */}
        <div className="rounded-2xl bg-gradient-to-r from-[#2D1154] via-[#1B102E] to-[#2B180A] border border-[#F5C451]/45 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-extrabold text-[#F5C451] flex items-center gap-2">
                <Crown className="w-4 h-4" />
                Angel Live Admin Control
              </h3>
              <AngelAdminBadge />
            </div>
            <p className="text-xs text-[#D7CEF0] leading-relaxed">
              Assign the luxury <strong className="text-[#FDE68A]">Angel Live Admin</strong> badge to
              any user ID and pick their exact Admin Console sections and Live/Party field powers.
            </p>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-[#0D0919] border border-[#F5C451]/30 text-center shrink-0">
            <p className="text-[10px] uppercase tracking-wider text-[#F5C451]">Angel Admins</p>
            <p className="font-mono-num text-xl font-extrabold text-white">
              {delegatedAdmins.length}
            </p>
          </div>
        </div>

        {/* Search User ID */}
        <section className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
            <UserPlus className="w-4 h-4" />
            Grant Angel Live Admin to Any User ID
          </h4>
          <div className="relative">
            <Search className="w-4 h-4 text-[#9B8FC0] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Angel ID (ANGEL-...), Name, @username, or Email..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
            />
          </div>

          {searchQuery.trim() && (
            <div className="space-y-2 max-h-72 overflow-y-auto pt-1">
              {searchResults.map((u) => {
                const priv = privateMap.get(u.uid);
                const existing = staffByUid.get(u.uid);
                const flags = deriveFlagsFromRecord(u, existing);
                const isMainOwner = isSuperAdminEmail(priv?.email);
                return (
                  <div
                    key={u.uid}
                    className="rounded-xl bg-[#0D0919] border border-white/8 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AngelAvatar
                        src={u.avatarUrl}
                        name={u.displayName}
                        size="sm"
                        frameId={u.activeFrameId}
                        showBlueTick={hasEffectiveBlueTick(u)}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-white truncate">
                            {u.displayName}
                          </span>
                          <LevelBadge level={u.level || 0} size="sm" />
                          <StaffRoleBadges
                            isAngelAdmin={flags.isAdmin}
                            isAngelOfficial={flags.isOfficial}
                            isOfficialModerator={flags.isMod}
                            compact
                          />
                        </div>
                        <p className="text-[11px] font-mono-num text-[#9B8FC0] truncate">
                          {u.angelId} · @{u.username} · {priv?.email || 'No email'}
                        </p>
                      </div>
                    </div>

                    {isMainOwner ? (
                      <span className="px-2.5 py-1.5 rounded-lg bg-[#F5C451]/20 text-[#F5C451] text-[10px] font-extrabold shrink-0 flex items-center gap-1">
                        <Crown className="w-3 h-3" /> Super Admin
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openEditorForUser(u)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-xs shrink-0 cursor-pointer hover:brightness-110"
                      >
                        {flags.isAdmin ? 'Edit Powers' : 'Make Admin'}
                      </button>
                    )}
                  </div>
                );
              })}
              {searchResults.length === 0 && (
                <p className="text-xs text-[#9B8FC0] text-center py-4">
                  No matching user found for &ldquo;{searchQuery}&rdquo;.
                </p>
              )}
            </div>
          )}
        </section>

        {/* Assigned Angel Live Admins Roster */}
        <section className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-[#F5C451]" />
            Active Angel Live Admins ({delegatedAdmins.length})
          </h4>

          {delegatedAdmins.length === 0 ? (
            <p className="text-xs text-[#9B8FC0] py-6 text-center">
              No Angel Live Admins assigned yet. Search any user ID above to grant Admin access.
            </p>
          ) : (
            <div className="space-y-2.5">
              {delegatedAdmins.map((rec) => {
                const profile = profiles.find((p) => p.uid === rec.uid);
                const flags = deriveFlagsFromRecord(profile, rec);
                const modCount = Array.isArray(rec.modPowers) ? rec.modPowers.length : 0;
                return (
                  <div
                    key={rec.uid}
                    className="rounded-xl bg-[#0D0919] border border-[#F5C451]/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <AngelAvatar
                        src={profile?.avatarUrl || rec.avatarUrl || ''}
                        name={profile?.displayName || rec.displayName}
                        size="sm"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-white">
                            {profile?.displayName || rec.displayName}
                          </span>
                          <StaffRoleBadges
                            isAngelAdmin={flags.isAdmin}
                            isAngelOfficial={flags.isOfficial}
                            isOfficialModerator={flags.isMod}
                            compact
                          />
                        </div>
                        <p className="text-[11px] font-mono-num text-[#9B8FC0] truncate">
                          {rec.angelId} · {rec.permissions.length} Admin opts · {modCount} Live
                          powers
                          {rec.note ? ` · ${rec.note}` : ''}
                        </p>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {ASSIGNABLE_ADMIN_SECTIONS.filter((sec) =>
                            sec.permissions.some((p) => rec.permissions.includes(p.key))
                          ).map((sec) => (
                            <span
                              key={sec.id}
                              className="px-1.5 py-0.5 rounded bg-white/8 text-[10px] text-[#D7CEF0]"
                            >
                              {sec.shortLabel}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          openEditorForUser(profile || buildFallbackProfileFromStaff(rec))
                        }
                        className="min-h-[36px] px-3 rounded-lg bg-[#F5C451]/18 hover:bg-[#F5C451]/30 border border-[#F5C451]/45 text-[#F5C451] text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        Configure
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void handleRevokeTier(
                            rec.uid,
                            profile?.displayName || rec.displayName,
                            rec.angelId,
                            'admin'
                          )
                        }
                        className="min-h-[36px] px-3 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Revoke
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {renderPermissionModal()}
      </div>
    );
  }

  // ==================== MODE 2: ANGEL LIVE OFFICIALS ====================
  if (mode === 'officials') {
    if (!isSuperAdmin) {
      return (
        <div className="rounded-2xl bg-[#151026] border border-rose-500/35 p-6 text-center space-y-2">
          <ShieldOff className="w-8 h-8 text-rose-400 mx-auto" />
          <p className="text-sm font-bold text-white">Main Super Admin Only</p>
          <p className="text-xs text-[#9B8FC0]">
            Only the primary Angel Live Super Admin can appoint Angel Live Officials and configure
            their powers.
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        {/* Banner */}
        <div className="rounded-2xl bg-gradient-to-r from-[#072B45] via-[#10203A] to-[#24160A] border border-sky-400/45 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-extrabold text-sky-200 flex items-center gap-2">
                <Award className="w-4 h-4 text-sky-400" />
                Angel Live Official System
              </h3>
              <AngelOfficialBadge />
            </div>
            <p className="text-xs text-[#D7CEF0] leading-relaxed">
              Appointed Officials display the permanent{' '}
              <strong className="text-sky-200">Angel Live Official</strong> badge everywhere, have
              full kick/block immunity, and wield the exact Live/Party powers you tick (Drop
              Broadcast, Live Ban custom hours, Suspend ID, Warn, Block Account, Hardware Device
              Ban, and optional Admin Console sections).
            </p>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-[#0D0919] border border-sky-400/35 text-center shrink-0">
            <p className="text-[10px] uppercase tracking-wider text-sky-300">Officials</p>
            <p className="font-mono-num text-xl font-extrabold text-white">
              {activeOfficials.length}
            </p>
          </div>
        </div>

        {/* Search & Assign Angel Live Official */}
        <section className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4" />
            Appoint Angel Live Official by User ID
          </h4>
          <div className="relative">
            <Search className="w-4 h-4 text-[#9B8FC0] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search user by Angel ID, Name, @username, or Email..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-sky-400"
            />
          </div>

          {searchQuery.trim() && (
            <div className="space-y-2 max-h-64 overflow-y-auto pt-1">
              {searchResults.map((u) => {
                const existing = staffByUid.get(u.uid);
                const flags = deriveFlagsFromRecord(u, existing);
                return (
                  <div
                    key={u.uid}
                    className="rounded-xl bg-[#0D0919] border border-white/8 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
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
                            isAngelAdmin={flags.isAdmin}
                            isAngelOfficial={flags.isOfficial}
                            isOfficialModerator={flags.isMod}
                            compact
                          />
                        </div>
                        <p className="text-[11px] font-mono-num text-[#9B8FC0] truncate">
                          {u.angelId} · @{u.username}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openEditorForUser(u)}
                      className="min-h-[36px] px-3.5 rounded-xl bg-gradient-to-r from-sky-600 to-sky-500 text-white font-bold text-xs shrink-0 cursor-pointer hover:brightness-110"
                    >
                      {flags.isOfficial ? 'Edit Powers' : 'Make Official'}
                    </button>
                  </div>
                );
              })}
              {searchResults.length === 0 && (
                <p className="text-xs text-[#9B8FC0] text-center py-4">
                  No users found for &ldquo;{searchQuery}&rdquo;.
                </p>
              )}
            </div>
          )}
        </section>

        {/* Active Officials Roster */}
        <section className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
            <Award className="w-4 h-4 text-sky-400" />
            Active Angel Live Officials ({activeOfficials.length})
          </h4>

          {activeOfficials.length === 0 ? (
            <p className="text-xs text-[#9B8FC0] py-6 text-center">
              No Angel Live Officials appointed yet. Search any user ID above to grant Official
              status and select their powers.
            </p>
          ) : (
            <div className="space-y-2.5">
              {activeOfficials.map((off) => {
                const rec = staffByUid.get(off.uid);
                const flags = deriveFlagsFromRecord(off, rec);
                const modPowers = Array.isArray(rec?.modPowers)
                  ? rec!.modPowers!
                  : DEFAULT_OFFICIAL_POWERS;
                const adminOpts = Array.isArray(rec?.permissions) ? rec!.permissions.length : 0;

                return (
                  <div
                    key={off.uid}
                    className="rounded-xl bg-[#0D0919] border border-sky-400/35 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AngelAvatar
                        src={off.avatarUrl}
                        name={off.displayName}
                        size="sm"
                        showBlueTick={hasEffectiveBlueTick(off)}
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-white truncate">
                            {off.displayName}
                          </span>
                          <StaffRoleBadges
                            isAngelAdmin={flags.isAdmin}
                            isAngelOfficial={flags.isOfficial}
                            isOfficialModerator={flags.isMod}
                            compact
                          />
                        </div>
                        <p className="text-[11px] font-mono-num text-[#9B8FC0] truncate">
                          {off.angelId} · {modPowers.length} Live Powers
                          {adminOpts > 0 ? ` · ${adminOpts} Admin Options` : ''}
                          {rec?.note ? ` · ${rec.note}` : ''}
                        </p>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {MOD_POWER_DEFINITIONS.filter((p) => modPowers.includes(p.key)).map(
                            (p) => (
                              <span
                                key={p.key}
                                className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/30 text-[9px] font-semibold text-sky-200"
                              >
                                {p.label}
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditorForUser(off)}
                        className="min-h-[34px] px-3 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-sky-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        Powers
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void handleRevokeTier(off.uid, off.displayName, off.angelId, 'official')
                        }
                        className="min-h-[34px] px-3 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        Revoke
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {renderPermissionModal()}
      </div>
    );
  }

  // ==================== MODE 3: OFFICIAL MODERATOR MANAGEMENT ====================
  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#082F25] via-[#10202C] to-[#1A102B] border border-emerald-400/40 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-extrabold text-emerald-200 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Official Moderator System
            </h3>
            <OfficialModeratorBadge compact />
          </div>
          <p className="text-xs text-[#D7CEF0] leading-relaxed">
            Assigned Official Moderators carry a permanent badge everywhere, cannot be kicked or
            blocked by anyone, and only wield the exact Live/Party moderation powers ticked by the
            Super Admin.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 shrink-0">
          <div className="px-3 py-2 rounded-xl bg-[#0D0919] border border-emerald-400/30 text-center">
            <p className="text-[10px] uppercase text-emerald-300">Moderators</p>
            <p className="font-mono-num text-lg font-extrabold text-white">
              {activeModerators.length}
            </p>
          </div>
          <div className="px-3 py-2 rounded-xl bg-[#0D0919] border border-rose-400/30 text-center">
            <p className="text-[10px] uppercase text-rose-300">Live Bans</p>
            <p className="font-mono-num text-lg font-extrabold text-rose-200">
              {activeLiveBans.length}
            </p>
          </div>
        </div>
      </div>

      {/* Assign Official Moderator Search */}
      {(canAssignModerators || isSuperAdmin) && (
        <section className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
            <UserPlus className="w-4 h-4" />
            Assign Official Moderator &amp; Configure Powers
          </h4>
          <div className="relative">
            <Search className="w-4 h-4 text-[#9B8FC0] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search user by Angel ID, Name, @username, or Email..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-emerald-400"
            />
          </div>

          {searchQuery.trim() && (
            <div className="space-y-2 max-h-64 overflow-y-auto pt-1">
              {searchResults.map((u) => {
                const existing = staffByUid.get(u.uid);
                const flags = deriveFlagsFromRecord(u, existing);
                return (
                  <div
                    key={u.uid}
                    className="rounded-xl bg-[#0D0919] border border-white/8 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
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
                            isAngelAdmin={flags.isAdmin}
                            isAngelOfficial={flags.isOfficial}
                            isOfficialModerator={flags.isMod}
                            compact
                          />
                        </div>
                        <p className="text-[11px] font-mono-num text-[#9B8FC0] truncate">
                          {u.angelId} · @{u.username}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openEditorForUser(u)}
                      className="min-h-[36px] px-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold text-xs shrink-0 cursor-pointer hover:brightness-110"
                    >
                      {flags.isMod ? 'Edit Powers' : 'Configure Mod'}
                    </button>
                  </div>
                );
              })}
              {searchResults.length === 0 && (
                <p className="text-xs text-[#9B8FC0] text-center py-4">
                  No users found for &ldquo;{searchQuery}&rdquo;.
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Active Official Moderators List */}
      <section className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          Active Official Moderators ({activeModerators.length})
        </h4>
        {activeModerators.length === 0 ? (
          <p className="text-xs text-[#9B8FC0] py-6 text-center">
            No Official Moderators assigned yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {activeModerators.map((mod) => {
              const rec = staffByUid.get(mod.uid);
              const flags = deriveFlagsFromRecord(mod, rec);
              const modPowers = Array.isArray(rec?.modPowers)
                ? rec!.modPowers!
                : DEFAULT_MODERATOR_POWERS;
              return (
                <div
                  key={mod.uid}
                  className="rounded-xl bg-[#0D0919] border border-emerald-400/30 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AngelAvatar
                      src={mod.avatarUrl}
                      name={mod.displayName}
                      size="sm"
                      showBlueTick={hasEffectiveBlueTick(mod)}
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-white truncate">
                          {mod.displayName}
                        </span>
                        <StaffRoleBadges
                          isAngelAdmin={flags.isAdmin}
                          isAngelOfficial={flags.isOfficial}
                          isOfficialModerator={flags.isMod}
                          compact
                        />
                      </div>
                      <p className="text-[11px] font-mono-num text-[#9B8FC0] truncate">
                        {mod.angelId} · @{mod.username} · {modPowers.length} Live Powers
                      </p>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {MOD_POWER_DEFINITIONS.filter((p) => modPowers.includes(p.key)).map((p) => (
                          <span
                            key={p.key}
                            className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-[9px] font-semibold text-emerald-200"
                          >
                            {p.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  {(canAssignModerators || isSuperAdmin) && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditorForUser(mod)}
                        className="min-h-[34px] px-3 rounded-lg bg-emerald-500/18 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        Powers
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void handleRevokeTier(mod.uid, mod.displayName, mod.angelId, 'moderator')
                        }
                        className="min-h-[34px] px-3 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-200 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        Revoke
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Active Live Bans */}
      <section className="rounded-2xl bg-[#151026] border border-rose-500/25 p-4 space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
          <VideoOff className="w-4 h-4" />
          Active Live / Party Bans ({activeLiveBans.length})
        </h4>
        {activeLiveBans.length === 0 ? (
          <p className="text-xs text-[#9B8FC0]">No users are currently under a Live Ban.</p>
        ) : (
          <div className="space-y-2">
            {activeLiveBans.map((u) => (
              <div
                key={u.uid}
                className="rounded-xl bg-[#0D0919] border border-rose-500/25 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-white flex items-center gap-2 flex-wrap">
                    <span>{u.displayName}</span>
                    <span className="text-[10px] font-mono-num text-[#9B8FC0]">{u.angelId}</span>
                    <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 text-[10px] font-mono-num flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatRemainingTime(u.liveBanUntil)}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#C8BEE3] truncate mt-0.5">
                    Reason: {u.liveBanReason || 'Policy violation'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleLiftLiveBan(u)}
                  className="min-h-[34px] px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 text-xs font-bold shrink-0 cursor-pointer"
                >
                  Lift Ban
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Official Warnings Log */}
      <section className="rounded-2xl bg-[#151026] border border-amber-500/25 p-4 space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4" />
          Warned Accounts ({warnedUsers.length})
        </h4>
        {warnedUsers.length === 0 ? (
          <p className="text-xs text-[#9B8FC0]">No official warnings issued yet.</p>
        ) : (
          <div className="space-y-2">
            {warnedUsers.slice(0, 20).map((u) => (
              <div
                key={u.uid}
                className="rounded-xl bg-[#0D0919] border border-amber-500/20 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-white flex items-center gap-2 flex-wrap">
                    <span>{u.displayName}</span>
                    <span className="text-[10px] font-mono-num text-[#9B8FC0]">{u.angelId}</span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 text-[10px] font-mono-num font-bold">
                      {u.warningsCount} Warning{(u.warningsCount || 0) > 1 ? 's' : ''}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#C8BEE3] truncate mt-0.5">
                    Last: {u.lastWarningReason || 'Community guideline warning'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleClearWarnings(u)}
                  className="min-h-[34px] px-3 rounded-lg bg-white/8 hover:bg-white/15 text-[#D7CEF0] text-xs font-bold shrink-0 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {renderPermissionModal()}
    </div>
  );
};
