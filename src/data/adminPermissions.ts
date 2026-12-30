export type AdminSectionId =
  | 'overview'
  | 'users'
  | 'admin_access'
  | 'moderators'
  | 'rooms'
  | 'rtc'
  | 'levels'
  | 'store'
  | 'agencies'
  | 'withdrawals'
  | 'kyc'
  | 'moderation'
  | 'devices'
  | 'settings';

export type AdminPermissionKey =
  | 'users.view'
  | 'users.edit'
  | 'users.wallet'
  | 'users.ban'
  | 'moderators.view'
  | 'moderators.assign'
  | 'rooms.view'
  | 'rooms.end'
  | 'rtc.live'
  | 'rtc.party'
  | 'levels.edit'
  | 'levels.reset'
  | 'store.view'
  | 'store.manage'
  | 'agencies.view'
  | 'agencies.manage'
  | 'withdrawals.view'
  | 'withdrawals.process'
  | 'kyc.view'
  | 'kyc.review'
  | 'moderation.reports'
  | 'moderation.reels'
  | 'devices.view'
  | 'devices.manage'
  | 'settings.general'
  | 'settings.economy';

export interface AdminPermissionOption {
  key: AdminPermissionKey;
  label: string;
  description: string;
}

export interface AdminSectionDefinition {
  id: AdminSectionId;
  label: string;
  shortLabel: string;
  description: string;
  group: 'core' | 'operations' | 'systems' | 'finance' | 'security';
  superAdminOnly?: boolean;
  alwaysAccessibleForAdmin?: boolean;
  permissions: AdminPermissionOption[];
}

export const ADMIN_SECTION_DEFINITIONS: AdminSectionDefinition[] = [
  {
    id: 'overview',
    label: 'Dashboard',
    shortLabel: 'Dashboard',
    description: 'Platform overview, live metrics, and quick status summary.',
    group: 'core',
    alwaysAccessibleForAdmin: true,
    permissions: [],
  },
  {
    id: 'users',
    label: 'User Management',
    shortLabel: 'Users',
    description: 'Search users, inspect profiles, edit wallets, badges, and account status.',
    group: 'core',
    permissions: [
      {
        key: 'users.view',
        label: 'View Users & Profiles',
        description: 'Search and inspect all registered user accounts and stats.',
      },
      {
        key: 'users.edit',
        label: 'Edit Profile, Blue Tick & Badges',
        description: 'Edit display names, agency tags, blue tick, and profile metadata.',
      },
      {
        key: 'users.wallet',
        label: 'Adjust Coins, Diamonds & Freeze Wallet',
        description: 'Add/deduct user coins or diamonds and toggle wallet freeze.',
      },
      {
        key: 'users.ban',
        label: 'Suspend, Ban, 24h Live Ban & Warn',
        description: 'Suspend or permanently ban IDs, issue 24h live bans, and send warnings.',
      },
    ],
  },
  {
    id: 'admin_access',
    label: 'Admin Access Control',
    shortLabel: 'Admin Access',
    description: 'Assign Sub-Admins by ID and configure exact section & sub-option permissions.',
    group: 'core',
    superAdminOnly: true,
    permissions: [],
  },
  {
    id: 'moderators',
    label: 'Official Moderators',
    shortLabel: 'Moderators',
    description: 'Assign Official Moderators with live/party moderation powers and permanent badge.',
    group: 'security',
    permissions: [
      {
        key: 'moderators.view',
        label: 'View Moderators, Live Bans & Warnings',
        description: 'Inspect active Official Moderators, 24h live bans, and user warnings.',
      },
      {
        key: 'moderators.assign',
        label: 'Assign & Revoke Official Moderators',
        description: 'Grant or remove Official Moderator role and permanent badge on any user ID.',
      },
    ],
  },
  {
    id: 'rooms',
    label: 'Party & Live Rooms',
    shortLabel: 'Party & Live',
    description: 'Monitor active Solo Live, 1v1 PK, and Party rooms and clear stuck streams.',
    group: 'operations',
    permissions: [
      {
        key: 'rooms.view',
        label: 'View Active Live & Party Rooms',
        description: 'Monitor live broadcasts, PK matches, and active party rooms.',
      },
      {
        key: 'rooms.end',
        label: 'Force End Rooms & Clear Cards',
        description: 'Force close live/party broadcasts and clean up stuck room cards.',
      },
    ],
  },
  {
    id: 'rtc',
    label: 'RTC & Streaming System',
    shortLabel: 'RTC System',
    description: 'Switch real-time media engines between WebRTC Mesh and Cloudflare Realtime SFU.',
    group: 'systems',
    permissions: [
      {
        key: 'rtc.live',
        label: 'Switch Live Broadcast Engine',
        description: 'Change streaming backend (WebRTC / Cloudflare SFU) for Solo & PK Live.',
      },
      {
        key: 'rtc.party',
        label: 'Switch Party Room Engine',
        description: 'Change audio/seat backend (WebRTC / Cloudflare SFU) for Party Rooms.',
      },
    ],
  },
  {
    id: 'levels',
    label: 'Level & Reset System',
    shortLabel: 'Level System',
    description: 'Manage Level, XP, VIP/SVIP tiers, and platform-wide set-to-zero resets.',
    group: 'systems',
    permissions: [
      {
        key: 'levels.edit',
        label: 'Edit User Levels, XP, VIP & Super VIP',
        description: 'Upgrade or adjust user level, XP, charm points, VIP, and Super VIP.',
      },
      {
        key: 'levels.reset',
        label: 'Global Set-to-Zero Resets',
        description: 'Reset coins, diamonds, levels, VIP/SVIP, or rankings across all users.',
      },
    ],
  },
  {
    id: 'store',
    label: 'Store & Gifts Studio',
    shortLabel: 'Store & Gifts',
    description: 'Manage gift animations, frames, tags, pricing, and store visibility.',
    group: 'operations',
    permissions: [
      {
        key: 'store.view',
        label: 'View Store Items & Gift Studio',
        description: 'Inspect catalog prices, frames, tags, and gift media configurations.',
      },
      {
        key: 'store.manage',
        label: 'Create, Edit & Upload Gifts/Items',
        description: 'Modify item prices, upload gift animations, and enable/disable catalog items.',
      },
    ],
  },
  {
    id: 'agencies',
    label: 'Agencies Management',
    shortLabel: 'Agencies',
    description: 'Create and oversee host agencies, owners, and monthly charm standings.',
    group: 'operations',
    permissions: [
      {
        key: 'agencies.view',
        label: 'View Agencies',
        description: 'Browse all registered Angel Live agencies and host rosters.',
      },
      {
        key: 'agencies.manage',
        label: 'Create, Edit & Delete Agencies',
        description: 'Create new agencies, update taglines, or remove inactive agencies.',
      },
    ],
  },
  {
    id: 'withdrawals',
    label: 'Withdrawals Queue',
    shortLabel: 'Withdrawals',
    description: 'Review creator diamond payout requests via EasyPaisa, JazzCash, and Bank.',
    group: 'finance',
    permissions: [
      {
        key: 'withdrawals.view',
        label: 'View Withdrawal Requests',
        description: 'See pending, approved, and rejected creator payout requests.',
      },
      {
        key: 'withdrawals.process',
        label: 'Approve & Reject Withdrawals',
        description: 'Approve payouts or reject and refund diamonds back to creator wallets.',
      },
    ],
  },
  {
    id: 'kyc',
    label: 'KYC Verification',
    shortLabel: 'KYC',
    description: 'Verify creator identity submissions (CNIC, Passport, License).',
    group: 'finance',
    permissions: [
      {
        key: 'kyc.view',
        label: 'View KYC Submissions',
        description: 'Inspect submitted identity details and verification status.',
      },
      {
        key: 'kyc.review',
        label: 'Approve & Reject KYC',
        description: 'Mark accounts as KYC Verified or reject with reason.',
      },
    ],
  },
  {
    id: 'moderation',
    label: 'Reports & Reels Moderation',
    shortLabel: 'Reports & Reels',
    description: 'Review user reports and remove violating short videos/reels.',
    group: 'security',
    permissions: [
      {
        key: 'moderation.reports',
        label: 'Resolve & Dismiss Reports',
        description: 'Review community moderation reports and mark them resolved/dismissed.',
      },
      {
        key: 'moderation.reels',
        label: 'Delete Violating Reels',
        description: 'Permanently remove reported or guideline-violating short videos.',
      },
    ],
  },
  {
    id: 'devices',
    label: 'Device Bans & Security',
    shortLabel: 'Device Bans',
    description: 'Inspect hardware device bans and block/unblock abusive devices.',
    group: 'security',
    permissions: [
      {
        key: 'devices.view',
        label: 'View Banned Devices',
        description: 'See list of device IDs currently restricted from accessing the app.',
      },
      {
        key: 'devices.manage',
        label: 'Ban & Unban Devices',
        description: 'Add hardware device bans or lift existing device restrictions.',
      },
    ],
  },
  {
    id: 'settings',
    label: 'App Settings & Announcements',
    shortLabel: 'Settings',
    description: 'Control maintenance mode, global banners, feature switches, and economy rules.',
    group: 'systems',
    permissions: [
      {
        key: 'settings.general',
        label: 'Maintenance, Announcements & Toggles',
        description: 'Toggle maintenance mode, global banner, signups, live, party, and uploads.',
      },
      {
        key: 'settings.economy',
        label: 'Economy, Share & Withdrawal Rules',
        description: 'Edit coin price per 100K, host gift share %, minimum withdrawal, and KYC rule.',
      },
    ],
  },
];

export const ALL_ADMIN_PERMISSION_KEYS: AdminPermissionKey[] = ADMIN_SECTION_DEFINITIONS.flatMap(
  (section) => section.permissions.map((p) => p.key)
);

export const ASSIGNABLE_ADMIN_SECTIONS = ADMIN_SECTION_DEFINITIONS.filter(
  (section) => !section.superAdminOnly && section.permissions.length > 0
);

export function hasAdminPermission(
  isSuperAdmin: boolean,
  permissions: readonly string[] | undefined,
  permission: AdminPermissionKey
): boolean {
  if (isSuperAdmin) return true;
  if (!permissions || permissions.length === 0) return false;
  return permissions.includes(permission);
}

export function canAccessAdminSection(
  isSuperAdmin: boolean,
  permissions: readonly string[] | undefined,
  sectionId: AdminSectionId
): boolean {
  if (isSuperAdmin) return true;
  const def = ADMIN_SECTION_DEFINITIONS.find((s) => s.id === sectionId);
  if (!def) return false;
  if (def.superAdminOnly) return false;
  if (def.alwaysAccessibleForAdmin) return true;
  if (!permissions || permissions.length === 0) return false;
  return def.permissions.some((p) => permissions.includes(p.key));
}

export function getAccessibleAdminSections(
  isSuperAdmin: boolean,
  permissions: readonly string[] | undefined
): AdminSectionDefinition[] {
  return ADMIN_SECTION_DEFINITIONS.filter((s) =>
    canAccessAdminSection(isSuperAdmin, permissions, s.id)
  );
}
