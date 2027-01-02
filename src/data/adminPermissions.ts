export type AdminSectionId =
  | 'overview'
  | 'users'
  | 'voice_changer'
  | 'admin_access'
  | 'officials'
  | 'moderators'
  | 'rooms'
  | 'rtc'
  | 'levels'
  | 'store'
  | 'agencies'
  | 'coin_sellers'
  | 'withdrawals'
  | 'kyc'
  | 'moderation'
  | 'devices'
  | 'settings';

export type ModPowerKey =
  | 'mod.end_room'
  | 'mod.live_ban'
  | 'mod.suspend_user'
  | 'mod.warn_user'
  | 'mod.clear_chat'
  | 'mod.block_user'
  | 'mod.device_ban';

export interface ModPowerDefinition {
  key: ModPowerKey;
  label: string;
  description: string;
}

export const MOD_POWER_DEFINITIONS: ModPowerDefinition[] = [
  {
    key: 'mod.end_room',
    label: 'Drop / Force End Broadcast',
    description: 'Immediately end any Solo Live, 1v1 PK, or Party room on the spot.',
  },
  {
    key: 'mod.live_ban',
    label: 'Live Ban (Custom Hours)',
    description: 'Ban any user from starting Live or Party broadcasts for chosen hours (6h–168h).',
  },
  {
    key: 'mod.suspend_user',
    label: 'Suspend User ID (Custom Duration)',
    description: 'Temporarily suspend a user account immediately with custom duration.',
  },
  {
    key: 'mod.warn_user',
    label: 'Issue Official Warning',
    description: 'Send an official warning notice in live chat and record it on the user profile.',
  },
  {
    key: 'mod.clear_chat',
    label: 'Clear & Delete Room Comments',
    description: 'Wipe live room comment history or delete individual inappropriate comments.',
  },
  {
    key: 'mod.block_user',
    label: 'Permanently Block / Ban Account',
    description: 'Permanently ban a violating account ID from accessing Angel Live.',
  },
  {
    key: 'mod.device_ban',
    label: 'Hardware Device Ban',
    description: 'Ban the violating user’s device ID so they cannot create new accounts on that phone.',
  },
];

export const ALL_MOD_POWER_KEYS: ModPowerKey[] = MOD_POWER_DEFINITIONS.map((p) => p.key);

export const DEFAULT_MODERATOR_POWERS: ModPowerKey[] = [
  'mod.end_room',
  'mod.live_ban',
  'mod.suspend_user',
  'mod.warn_user',
  'mod.clear_chat',
];

export const DEFAULT_OFFICIAL_POWERS: ModPowerKey[] = [
  'mod.end_room',
  'mod.live_ban',
  'mod.suspend_user',
  'mod.warn_user',
  'mod.clear_chat',
  'mod.block_user',
  'mod.device_ban',
];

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
  | 'agencies.applications'
  | 'coin_sellers.view'
  | 'coin_sellers.manage'
  | 'coin_sellers.allocate'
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
    id: 'voice_changer',
    label: 'Voice Changer Access',
    shortLabel: 'Voice Changer',
    description: 'Super Admin exclusive: grant or revoke Studio Voice Changer access for specific user IDs.',
    group: 'core',
    superAdminOnly: true,
    permissions: [],
  },
  {
    id: 'admin_access',
    label: 'Angel Live Admins',
    shortLabel: 'Angel Admins',
    description: 'Assign Angel Live Admin badge, granular Admin Console sections, and field powers.',
    group: 'core',
    superAdminOnly: true,
    permissions: [],
  },
  {
    id: 'officials',
    label: 'Angel Live Officials',
    shortLabel: 'Angel Officials',
    description: 'Assign Angel Live Official tag and configure exact Live/Party & Admin powers per Official.',
    group: 'core',
    superAdminOnly: true,
    permissions: [],
  },
  {
    id: 'moderators',
    label: 'Official Moderators',
    shortLabel: 'Moderators',
    description: 'Assign Official Moderators with customizable live/party moderation powers and permanent badge.',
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
    label: 'Host Agencies & Applications',
    shortLabel: 'Host Agencies',
    description: 'Manage all Host Agencies, applications, freeze/suspend status, host rosters, and performance reports.',
    group: 'operations',
    permissions: [
      {
        key: 'agencies.view',
        label: 'View Host Agencies & Reports',
        description: 'Browse all registered Host Agencies, host rosters, and performance analytics.',
      },
      {
        key: 'agencies.manage',
        label: 'Create, Edit, Freeze & Suspend Agencies',
        description: 'Create or edit Host Agencies, update WhatsApp, and freeze/suspend/activate them.',
      },
      {
        key: 'agencies.applications',
        label: 'Approve & Reject Agency Applications',
        description: 'Review incoming Host Agency & Coin Seller Agency applications and approve/reject them.',
      },
    ],
  },
  {
    id: 'coin_sellers',
    label: 'Coin Seller Agencies & Allocation',
    shortLabel: 'Coin Sellers',
    description: 'Manage Coin Seller Agencies, 1M Coin Activation, coin stock allocation, freeze/suspend, and audit logs.',
    group: 'finance',
    permissions: [
      {
        key: 'coin_sellers.view',
        label: 'View Coin Seller Agencies & Ledgers',
        description: 'Inspect Coin Seller balances, activation status, transaction history, and reports.',
      },
      {
        key: 'coin_sellers.manage',
        label: 'Create, Freeze, Suspend & Reset PIN',
        description: 'Create Coin Seller accounts, freeze/suspend/activate sellers, and reset seller PINs.',
      },
      {
        key: 'coin_sellers.allocate',
        label: 'Allocate Coins & 1M Activation',
        description: 'Allocate or deduct stock coins for Coin Sellers and trigger 1,000,000 Coin Activation.',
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

export function hasModPowerPermission(
  isSuperAdmin: boolean,
  modPowers: readonly string[] | undefined,
  power: ModPowerKey
): boolean {
  if (isSuperAdmin) return true;
  if (!modPowers || modPowers.length === 0) return false;
  return modPowers.includes(power);
}

