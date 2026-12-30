import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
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
  ASSIGNABLE_ADMIN_SECTIONS,
  type AdminPermissionKey,
} from '../data/adminPermissions';
import { isSuperAdminEmail } from '../utils/superAdmin';
import { AngelAvatar } from './AngelAvatar';
import { LevelBadge } from './LevelBadge';
import { OfficialModeratorBadge } from './VerificationBadges';
import { hasEffectiveBlueTick } from '../data/vipCharmSystem';
import type { PrivateUser, PublicProfile, StaffRoleRecord, StaffRoleType } from '../types/angel';

interface SuperAdminStaffManagerProps {
  mode: 'admin_access' | 'moderators';
  profiles: PublicProfile[];
  privateMap: Map<string, PrivateUser>;
  staffRoles: StaffRoleRecord[];
  canAssignModerators: boolean;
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
  const [alsoOfficialMod, setAlsoOfficialMod] = useState(false);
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
        (r) => r.role === 'admin' || r.role === 'admin_moderator'
      ),
    [staffRoles]
  );

  const activeModerators = useMemo(() => {
    const uidSet = new Set<string>();
    const list: PublicProfile[] = [];
    profiles.forEach((p) => {
      const staff = staffByUid.get(p.uid);
      if (
        p.isOfficialModerator === true ||
        staff?.role === 'moderator' ||
        staff?.role === 'admin_moderator'
      ) {
        uidSet.add(p.uid);
        list.push(p);
      }
    });
    staffRoles.forEach((s) => {
      if (
        (s.role === 'moderator' || s.role === 'admin_moderator') &&
        !uidSet.has(s.uid)
      ) {
        list.push({
          uid: s.uid,
          displayName: s.displayName || 'Moderator',
          username: s.angelId || 'mod',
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
          isOfficialModerator: true,
        });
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

  const openAdminEditorForUser = (user: PublicProfile) => {
    const existing = staffByUid.get(user.uid);
    const existingPerms = Array.isArray(existing?.permissions) ? existing.permissions : [];
    setSelectedUser(user);
    setSelectedPermissions(new Set(existingPerms));
    setAlsoOfficialMod(
      Boolean(
        user.isOfficialModerator ||
          existing?.role === 'moderator' ||
          existing?.role === 'admin_moderator'
      )
    );
    setStaffNote(existing?.note || '');
    // Expand all sections so Super Admin can immediately see every option and sub-option
    const expanded: Record<string, boolean> = {};
    ASSIGNABLE_ADMIN_SECTIONS.forEach((sec) => {
      expanded[sec.id] = true;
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

  const handleSaveAdminAccess = async () => {
    if (!isSuperAdmin || !selectedUser) return;
    const targetEmail = privateMap.get(selectedUser.uid)?.email || '';
    if (isSuperAdminEmail(targetEmail)) {
      showToast('This account is already a Main Super Admin with full access.', 'info');
      return;
    }

    const permsArray = clampArray(
      Array.from(selectedPermissions).filter((k) =>
        (ALL_ADMIN_PERMISSION_KEYS as readonly string[]).includes(k)
      ),
      40
    );

    if (permsArray.length === 0 && !alsoOfficialMod) {
      showToast('Select at least one Admin permission or Official Moderator role.', 'error');
      return;
    }

    setSaving(true);
    const cleanUid = sanitizeId(selectedUser.uid);
    const nextRole: StaffRoleType =
      permsArray.length > 0 && alsoOfficialMod
        ? 'admin_moderator'
        : permsArray.length > 0
        ? 'admin'
        : 'moderator';

    try {
      const existingRec = staffByUid.get(cleanUid);
      const staffPayload: Record<string, unknown> = {
        uid: cleanUid,
        displayName: clampString(selectedUser.displayName || 'Angel Admin', 60),
        angelId: clampString(selectedUser.angelId || '', 40),
        email: clampString(targetEmail, 160),
        avatarUrl: clampString(selectedUser.avatarUrl || '', 500),
        role: nextRole,
        permissions: permsArray,
        assignedBy: clampString(firebaseUser?.uid || 'super_admin', 128),
        assignedByEmail: clampString(firebaseUser?.email || 'Super Admin', 160),
        note: clampString(staffNote, 160),
        updatedAt: serverTimestamp(),
      };
      if (!existingRec) {
        staffPayload.createdAt = serverTimestamp();
      }
      await setDoc(doc(db, 'staff_roles', cleanUid), staffPayload, { merge: true });

      // Sync permanent public Official Moderator badge flag
      await updateDoc(doc(db, 'public_profiles', cleanUid), {
        isOfficialModerator: alsoOfficialMod,
        updatedAt: serverTimestamp(),
      });

      await logAdminAction(
        'GRANT_ADMIN_ACCESS',
        cleanUid,
        `Assigned ${nextRole} to ${selectedUser.displayName} (${selectedUser.angelId}) with ${permsArray.length} permissions`
      );
      showToast(
        `${selectedUser.displayName} updated (${permsArray.length} permissions${
          alsoOfficialMod ? ' + Official Moderator' : ''
        }).`,
        'gold'
      );
      setSelectedUser(null);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not save Admin permissions.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeAdminAccess = async (record: StaffRoleRecord) => {
    if (!isSuperAdmin) return;
    setSaving(true);
    const cleanUid = sanitizeId(record.uid);
    try {
      if (record.role === 'admin_moderator') {
        // Keep Official Moderator status if they also hold moderator role, or remove admin perms
        await updateDoc(doc(db, 'staff_roles', cleanUid), {
          role: 'moderator',
          permissions: [],
          updatedAt: serverTimestamp(),
        });
      } else {
        await deleteDoc(doc(db, 'staff_roles', cleanUid));
      }
      await logAdminAction(
        'REVOKE_ADMIN_ACCESS',
        cleanUid,
        `Revoked Admin Console access from ${record.displayName} (${record.angelId})`
      );
      showToast(`Admin access revoked for ${record.displayName}.`, 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to revoke Admin access.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleGrantModerator = async (user: PublicProfile) => {
    if (!canAssignModerators) {
      showToast('You do not have permission to assign Official Moderators.', 'error');
      return;
    }
    setSaving(true);
    const cleanUid = sanitizeId(user.uid);
    const existing = staffByUid.get(cleanUid);
    const targetEmail = privateMap.get(cleanUid)?.email || existing?.email || '';
    const existingPerms = Array.isArray(existing?.permissions) ? existing.permissions : [];
    const nextRole: StaffRoleType =
      existing?.role === 'admin' || existing?.role === 'admin_moderator'
        ? 'admin_moderator'
        : 'moderator';

    try {
      const modPayload: Record<string, unknown> = {
        uid: cleanUid,
        displayName: clampString(user.displayName || 'Moderator', 60),
        angelId: clampString(user.angelId || '', 40),
        email: clampString(targetEmail, 160),
        avatarUrl: clampString(user.avatarUrl || '', 500),
        role: nextRole,
        permissions: existingPerms,
        assignedBy: clampString(firebaseUser?.uid || 'admin', 128),
        assignedByEmail: clampString(firebaseUser?.email || 'Admin', 160),
        note: clampString(existing?.note || 'Official Moderator', 160),
        updatedAt: serverTimestamp(),
      };
      if (!existing) {
        modPayload.createdAt = serverTimestamp();
      }
      await setDoc(doc(db, 'staff_roles', cleanUid), modPayload, { merge: true });
      await updateDoc(doc(db, 'public_profiles', cleanUid), {
        isOfficialModerator: true,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(
        'ASSIGN_OFFICIAL_MODERATOR',
        cleanUid,
        `Assigned Official Moderator badge & powers to ${user.displayName} (${user.angelId})`
      );
      showToast(`${user.displayName} is now an Official Moderator!`, 'gold');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not assign Official Moderator.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeModerator = async (user: PublicProfile) => {
    if (!canAssignModerators) {
      showToast('You do not have permission to revoke Official Moderators.', 'error');
      return;
    }
    setSaving(true);
    const cleanUid = sanitizeId(user.uid);
    const existing = staffByUid.get(cleanUid);
    try {
      await updateDoc(doc(db, 'public_profiles', cleanUid), {
        isOfficialModerator: false,
        updatedAt: serverTimestamp(),
      });
      if (existing?.role === 'admin_moderator' && isSuperAdmin) {
        await updateDoc(doc(db, 'staff_roles', cleanUid), {
          role: 'admin',
          updatedAt: serverTimestamp(),
        });
      } else if (!existing || existing.role === 'moderator') {
        await deleteDoc(doc(db, 'staff_roles', cleanUid)).catch(() => {});
      }
      await logAdminAction(
        'REVOKE_OFFICIAL_MODERATOR',
        cleanUid,
        `Removed Official Moderator role from ${user.displayName} (${user.angelId})`
      );
      showToast(`Official Moderator removed from ${user.displayName}.`, 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not revoke Official Moderator.',
        'error'
      );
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
        `Lifted 24h Live Ban for ${user.displayName} (${user.angelId})`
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

  // ==================== MODE 1: ADMIN ACCESS CONTROL (SUPER ADMIN ONLY) ====================
  if (mode === 'admin_access') {
    if (!isSuperAdmin) {
      return (
        <div className="rounded-2xl bg-[#151026] border border-rose-500/35 p-6 text-center space-y-2">
          <ShieldOff className="w-8 h-8 text-rose-400 mx-auto" />
          <p className="text-sm font-bold text-white">Main Super Admin Only</p>
          <p className="text-xs text-[#9B8FC0]">
            Only the primary Angel Live Super Admin can assign or edit Sub-Admin permissions.
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        {/* Intro Banner */}
        <div className="rounded-2xl bg-gradient-to-r from-[#24133D] via-[#1B102E] to-[#26170E] border border-[#F5C451]/40 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-extrabold text-[#F5C451] flex items-center gap-2">
              <KeyRound className="w-4 h-4" />
              Delegated Sub-Admin Access Control
            </h3>
            <p className="text-xs text-[#D7CEF0] leading-relaxed">
              Search any Angel Live ID below to grant Admin Console access and tick the exact
              sections and sub-options they are allowed to control. Unticked features stay strictly
              locked to the Main Super Admin.
            </p>
          </div>
          <div className="px-3 py-2 rounded-xl bg-[#0D0919] border border-white/10 text-center shrink-0">
            <p className="text-[10px] uppercase tracking-wider text-[#9B8FC0]">Active Admins</p>
            <p className="font-mono-num text-xl font-extrabold text-[#F5C451]">
              {delegatedAdmins.length}
            </p>
          </div>
        </div>

        {/* Search User ID to Assign Admin Access */}
        <section className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
            <UserPlus className="w-4 h-4" />
            Grant Admin Access to Any User ID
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
                          {u.isOfficialModerator && <OfficialModeratorBadge compact />}
                          {existing && (existing.role === 'admin' || existing.role === 'admin_moderator') && (
                            <span className="px-1.5 py-0.5 rounded bg-[#F5C451]/20 border border-[#F5C451]/45 text-[#F5C451] text-[9px] font-bold">
                              ADMIN ({existing.permissions.length} perms)
                            </span>
                          )}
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
                        onClick={() => openAdminEditorForUser(u)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-xs shrink-0 cursor-pointer hover:brightness-110"
                      >
                        {existing?.role === 'admin' || existing?.role === 'admin_moderator'
                          ? 'Edit Permissions'
                          : 'Make Admin'}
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

        {/* Active Sub-Admins Roster */}
        <section className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-[#F5C451]" />
            Assigned Sub-Admins ({delegatedAdmins.length})
          </h4>

          {delegatedAdmins.length === 0 ? (
            <p className="text-xs text-[#9B8FC0] py-6 text-center">
              No Sub-Admins assigned yet. Search any user ID above to delegate specific permissions.
            </p>
          ) : (
            <div className="space-y-2.5">
              {delegatedAdmins.map((rec) => {
                const profile = profiles.find((p) => p.uid === rec.uid);
                return (
                  <div
                    key={rec.uid}
                    className="rounded-xl bg-[#0D0919] border border-[#F5C451]/25 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <AngelAvatar
                        src={profile?.avatarUrl || rec.avatarUrl || ''}
                        name={profile?.displayName || rec.displayName}
                        size="sm"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-white">
                            {profile?.displayName || rec.displayName}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[#F5C451]/20 border border-[#F5C451]/40 text-[#F5C451] text-[10px] font-bold">
                            Sub-Admin · {rec.permissions.length} Options
                          </span>
                          {rec.role === 'admin_moderator' && <OfficialModeratorBadge compact />}
                        </div>
                        <p className="text-[11px] font-mono-num text-[#9B8FC0] truncate">
                          {rec.angelId} · {rec.email || 'No email'}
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
                        onClick={() => {
                          if (profile) {
                            openAdminEditorForUser(profile);
                          } else {
                            openAdminEditorForUser({
                              uid: rec.uid,
                              displayName: rec.displayName,
                              username: rec.angelId || 'admin',
                              angelId: rec.angelId,
                              avatarUrl: rec.avatarUrl || '',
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
                              isOfficialModerator: rec.role === 'admin_moderator',
                            });
                          }
                        }}
                        className="min-h-[36px] px-3 rounded-lg bg-[#F5C451]/18 hover:bg-[#F5C451]/30 border border-[#F5C451]/45 text-[#F5C451] text-xs font-bold cursor-pointer"
                      >
                        Edit Access
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleRevokeAdminAccess(rec)}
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

        {/* Granular Permission Matrix Modal */}
        {selectedUser && (
          <div className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
            <div className="w-full max-w-3xl max-h-[90vh] rounded-3xl bg-[#130D22] border border-[#F5C451]/45 shadow-2xl flex flex-col overflow-hidden">
              {/* Modal Header */}
              <div className="shrink-0 px-5 py-4 bg-gradient-to-r from-[#22123A] to-[#1A102B] border-b border-white/10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <AngelAvatar
                    src={selectedUser.avatarUrl}
                    name={selectedUser.displayName}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <h4 className="text-sm font-extrabold text-white truncate">
                      Configure Admin Access: {selectedUser.displayName}
                    </h4>
                    <p className="text-[11px] font-mono-num text-[#F5C451] truncate">
                      {selectedUser.angelId} · {selectedPermissions.size} /{' '}
                      {ALL_ADMIN_PERMISSION_KEYS.length} options ticked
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

              {/* Controls Bar */}
              <div className="shrink-0 px-5 py-3 bg-[#0E0A1A] border-b border-white/8 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setSelectedPermissions(new Set(ALL_ADMIN_PERMISSION_KEYS))}
                    className="min-h-[34px] px-3 rounded-lg bg-[#F5C451]/20 hover:bg-[#F5C451]/30 border border-[#F5C451]/45 text-[#F5C451] text-[11px] font-bold cursor-pointer"
                  >
                    Select All Options
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPermissions(new Set())}
                    className="min-h-[34px] px-3 rounded-lg bg-white/8 hover:bg-white/15 text-[#D7CEF0] text-[11px] font-bold cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>

                <label className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-400/40 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alsoOfficialMod}
                    onChange={(e) => setAlsoOfficialMod(e.target.checked)}
                    className="w-4 h-4 accent-emerald-400"
                  />
                  <span className="text-[11px] font-bold text-emerald-200">
                    Also Grant Official Moderator Tag &amp; Live Powers
                  </span>
                </label>
              </div>

              {/* Scrollable Section + Sub-Option Checkboxes */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[#C8BEE3]">
                    Admin Role Label / Note (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={staffNote}
                    onChange={(e) => setStaffNote(e.target.value)}
                    placeholder="e.g. Operations Manager, Payout Admin, Night Shift Mod..."
                    className="w-full min-h-[40px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                  />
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
                      <div className="px-4 py-3 flex items-center justify-between gap-2">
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
                          className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer border ${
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
                        <div className="px-4 pb-3.5 pt-1 border-t border-white/6 grid grid-cols-1 sm:grid-cols-2 gap-2">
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

              {/* Footer Save Bar */}
              <div className="shrink-0 px-5 py-3.5 bg-[#0E0A1A] border-t border-white/10 flex items-center justify-between gap-3">
                <p className="text-[11px] text-[#9B8FC0]">
                  Only ticked sections &amp; options will be visible to this Admin.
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
                    onClick={() => void handleSaveAdminAccess()}
                    className="min-h-[40px] px-5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-extrabold text-xs flex items-center gap-1.5 cursor-pointer hover:brightness-110 disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    {saving ? 'Saving...' : 'Save Admin Permissions'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== MODE 2: OFFICIAL MODERATOR MANAGEMENT ====================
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
            Assigned Official Moderators carry a permanent badge beside their name everywhere,
            cannot be kicked or blocked by anyone (even room hosts), and can end any Live/Party
            room, issue 24-hour live bans, send warnings, suspend users on the spot, and clear
            room comments.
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
            <p className="text-[10px] uppercase text-rose-300">24h Live Bans</p>
            <p className="font-mono-num text-lg font-extrabold text-rose-200">
              {activeLiveBans.length}
            </p>
          </div>
        </div>
      </div>

      {/* Assign Official Moderator Search */}
      {canAssignModerators && (
        <section className="rounded-2xl bg-[#151026] border border-white/10 p-4 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
            <UserPlus className="w-4 h-4" />
            Assign Official Moderator by User ID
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
                const isMod = Boolean(u.isOfficialModerator);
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
                          {isMod && <OfficialModeratorBadge compact />}
                        </div>
                        <p className="text-[11px] font-mono-num text-[#9B8FC0] truncate">
                          {u.angelId} · @{u.username}
                        </p>
                      </div>
                    </div>

                    {isMod ? (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleRevokeModerator(u)}
                        className="min-h-[36px] px-3 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-200 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        Remove Mod
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleGrantModerator(u)}
                        className="min-h-[36px] px-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold text-xs shrink-0 cursor-pointer hover:brightness-110 disabled:opacity-50"
                      >
                        Make Official Mod
                      </button>
                    )}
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {activeModerators.map((mod) => (
              <div
                key={mod.uid}
                className="rounded-xl bg-[#0D0919] border border-emerald-400/30 p-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AngelAvatar
                    src={mod.avatarUrl}
                    name={mod.displayName}
                    size="sm"
                    showBlueTick={hasEffectiveBlueTick(mod)}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-white truncate">
                        {mod.displayName}
                      </span>
                      <OfficialModeratorBadge compact />
                    </div>
                    <p className="text-[11px] font-mono-num text-[#9B8FC0] truncate">
                      {mod.angelId} · @{mod.username}
                    </p>
                  </div>
                </div>
                {canAssignModerators && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleRevokeModerator(mod)}
                    className="min-h-[34px] px-3 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-200 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Active 24-Hour Live Bans */}
      <section className="rounded-2xl bg-[#151026] border border-rose-500/25 p-4 space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
          <VideoOff className="w-4 h-4" />
          Active 24-Hour Live / Party Bans ({activeLiveBans.length})
        </h4>
        {activeLiveBans.length === 0 ? (
          <p className="text-xs text-[#9B8FC0]">No users are currently under a 24h Live Ban.</p>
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
    </div>
  );
};
