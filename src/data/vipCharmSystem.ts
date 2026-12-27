import type { PublicProfile } from '../types/angel';

export const MAX_VIP_LEVEL = 12;
export const MAX_SUPER_VIP_LEVEL = 6;
export const VIP_UNLOCK_LEVEL_STEP = 4; // 1 VIP every 4 levels (Lv.4 .. Lv.48)
export const SVIP_UNLOCK_LEVEL_STEP = 8; // 1 Super VIP every 8 levels (Lv.8 .. Lv.48)
export const BLUE_TICK_AUTO_LEVEL = 25; // Auto Blue Tick at Level 25+

export interface VipTierConfig {
  level: number;
  kind: 'vip' | 'svip';
  code: string;
  name: string;
  requiredLevel: number;
  frameId: string;
  ribbonGradient: string;
  frameGradient: string;
  borderHex: string;
  accentHex: string;
  glowRgba: string;
  textColor: string;
  entryTagline: string;
}

export const VIP_TIERS: VipTierConfig[] = [
  {
    level: 1,
    kind: 'vip',
    code: 'VIP 1',
    name: 'Amber Spark',
    requiredLevel: 4,
    frameId: 'vip_frame_1',
    ribbonGradient: 'linear-gradient(90deg, #5C3317 0%, #B46929 52%, #F3B36C 100%)',
    frameGradient: 'from-[#8C4A1F] via-[#E89B54] to-[#6B3314]',
    borderHex: '#F3B36C',
    accentHex: '#FCD6A3',
    glowRgba: 'rgba(232, 155, 84, 0.42)',
    textColor: '#FFF4E6',
    entryTagline: 'arrived with Amber Spark VIP aura',
  },
  {
    level: 2,
    kind: 'vip',
    code: 'VIP 2',
    name: 'Bronze Crest',
    requiredLevel: 8,
    frameId: 'vip_frame_2',
    ribbonGradient: 'linear-gradient(90deg, #6E3418 0%, #CD7F32 50%, #F7C784 100%)',
    frameGradient: 'from-[#A8551E] via-[#F5B971] to-[#7C3A16]',
    borderHex: '#F5B971',
    accentHex: '#FFE1B5',
    glowRgba: 'rgba(245, 185, 113, 0.45)',
    textColor: '#FFF7EB',
    entryTagline: 'stepped in with Bronze Crest Prestige',
  },
  {
    level: 3,
    kind: 'vip',
    code: 'VIP 3',
    name: 'Silver Wing',
    requiredLevel: 12,
    frameId: 'vip_frame_3',
    ribbonGradient: 'linear-gradient(90deg, #475569 0%, #94A3B8 52%, #E2E8F0 100%)',
    frameGradient: 'from-[#64748B] via-[#F1F5F9] to-[#475569]',
    borderHex: '#CBD5E1',
    accentHex: '#F8FAFC',
    glowRgba: 'rgba(203, 213, 225, 0.45)',
    textColor: '#0F172A',
    entryTagline: 'glided in with Silver Wing Grace',
  },
  {
    level: 4,
    kind: 'vip',
    code: 'VIP 4',
    name: 'Cobalt Knight',
    requiredLevel: 16,
    frameId: 'vip_frame_4',
    ribbonGradient: 'linear-gradient(90deg, #1E3A8A 0%, #2563EB 52%, #60A5FA 100%)',
    frameGradient: 'from-[#1D4ED8] via-[#60A5FA] to-[#1E3A8A]',
    borderHex: '#60A5FA',
    accentHex: '#BFDBFE',
    glowRgba: 'rgba(96, 165, 250, 0.48)',
    textColor: '#EFF6FF',
    entryTagline: 'entered with Cobalt Knight Honors',
  },
  {
    level: 5,
    kind: 'vip',
    code: 'VIP 5',
    name: 'Emerald Duke',
    requiredLevel: 20,
    frameId: 'vip_frame_5',
    ribbonGradient: 'linear-gradient(90deg, #065F46 0%, #10B981 52%, #6EE7B7 100%)',
    frameGradient: 'from-[#047857] via-[#34D399] to-[#065F46]',
    borderHex: '#34D399',
    accentHex: '#A7F3D0',
    glowRgba: 'rgba(52, 211, 153, 0.48)',
    textColor: '#ECFDF5',
    entryTagline: 'graced the room with Emerald Duke Glow',
  },
  {
    level: 6,
    kind: 'vip',
    code: 'VIP 6',
    name: 'Amethyst Lord',
    requiredLevel: 24,
    frameId: 'vip_frame_6',
    ribbonGradient: 'linear-gradient(90deg, #581C87 0%, #9333EA 52%, #D8B4FE 100%)',
    frameGradient: 'from-[#6B21A8] via-[#C084FC] to-[#581C87]',
    borderHex: '#C084FC',
    accentHex: '#E9D5FF',
    glowRgba: 'rgba(192, 132, 252, 0.5)',
    textColor: '#FAF5FF',
    entryTagline: 'arrived under Amethyst Lord Radiance',
  },
  {
    level: 7,
    kind: 'vip',
    code: 'VIP 7',
    name: 'Crimson Baron',
    requiredLevel: 28,
    frameId: 'vip_frame_7',
    ribbonGradient: 'linear-gradient(90deg, #881337 0%, #E11D48 52%, #FDA4AF 100%)',
    frameGradient: 'from-[#9F1239] via-[#FB7185] to-[#881337]',
    borderHex: '#FB7185',
    accentHex: '#FFE4E6',
    glowRgba: 'rgba(244, 63, 94, 0.5)',
    textColor: '#FFF1F2',
    entryTagline: 'made a Crimson Baron Royal Entrance',
  },
  {
    level: 8,
    kind: 'vip',
    code: 'VIP 8',
    name: 'Golden Noble',
    requiredLevel: 32,
    frameId: 'vip_frame_8',
    ribbonGradient: 'linear-gradient(90deg, #92400E 0%, #D99B26 48%, #FDE047 100%)',
    frameGradient: 'from-[#B45309] via-[#F5C451] to-[#78350F]',
    borderHex: '#F5C451',
    accentHex: '#FEF08A',
    glowRgba: 'rgba(245, 196, 81, 0.55)',
    textColor: '#1C1104',
    entryTagline: 'arrived in Golden Noble Splendor',
  },
  {
    level: 9,
    kind: 'vip',
    code: 'VIP 9',
    name: 'Sapphire Prince',
    requiredLevel: 36,
    frameId: 'vip_frame_9',
    ribbonGradient: 'linear-gradient(90deg, #0E7490 0%, #06B6D4 50%, #67E8F9 100%)',
    frameGradient: 'from-[#155E75] via-[#22D3EE] to-[#1E3A8A]',
    borderHex: '#22D3EE',
    accentHex: '#CFFAFE',
    glowRgba: 'rgba(34, 211, 238, 0.55)',
    textColor: '#082F49',
    entryTagline: 'swept in with Sapphire Prince Brilliance',
  },
  {
    level: 10,
    kind: 'vip',
    code: 'VIP 10',
    name: 'Royal Phoenix',
    requiredLevel: 40,
    frameId: 'vip_frame_10',
    ribbonGradient: 'linear-gradient(90deg, #9A3412 0%, #F97316 50%, #FDE047 100%)',
    frameGradient: 'from-[#C2410C] via-[#FB923C] to-[#F5C451]',
    borderHex: '#FB923C',
    accentHex: '#FEF08A',
    glowRgba: 'rgba(249, 115, 22, 0.58)',
    textColor: '#FFF7ED',
    entryTagline: 'ignited the room with Royal Phoenix Wings',
  },
  {
    level: 11,
    kind: 'vip',
    code: 'VIP 11',
    name: 'Diamond Sovereign',
    requiredLevel: 44,
    frameId: 'vip_frame_11',
    ribbonGradient: 'linear-gradient(90deg, #312E81 0%, #6366F1 48%, #A5F3FC 100%)',
    frameGradient: 'from-[#4338CA] via-[#A5F3FC] to-[#818CF8]',
    borderHex: '#A5F3FC',
    accentHex: '#E0F2FE',
    glowRgba: 'rgba(129, 140, 248, 0.6)',
    textColor: '#FFFFFF',
    entryTagline: 'descended with Diamond Sovereign Majesty',
  },
  {
    level: 12,
    kind: 'vip',
    code: 'VIP 12',
    name: 'Angel Emperor',
    requiredLevel: 48,
    frameId: 'vip_frame_12',
    ribbonGradient: 'linear-gradient(90deg, #7C2D12 0%, #F5C451 45%, #EC4899 78%, #FDE047 100%)',
    frameGradient: 'from-[#F5C451] via-[#EC4899] to-[#FDE047]',
    borderHex: '#FDE047',
    accentHex: '#FEF9C3',
    glowRgba: 'rgba(245, 196, 81, 0.68)',
    textColor: '#1B0D06',
    entryTagline: 'commanded the stage as VIP 12 Angel Emperor',
  },
];

export const SUPER_VIP_TIERS: VipTierConfig[] = [
  {
    level: 1,
    kind: 'svip',
    code: 'SVIP 1',
    name: 'Crimson Sovereign',
    requiredLevel: 8,
    frameId: 'svip_frame_1',
    ribbonGradient: 'linear-gradient(90deg, #4C0519 0%, #BE123C 45%, #F5C451 100%)',
    frameGradient: 'from-[#9F1239] via-[#F5C451] to-[#FB7185]',
    borderHex: '#F5C451',
    accentHex: '#FDA4AF',
    glowRgba: 'rgba(225, 29, 72, 0.62)',
    textColor: '#FFF1F2',
    entryTagline: 'Super VIP I · Crimson Sovereign Royal Arrival',
  },
  {
    level: 2,
    kind: 'svip',
    code: 'SVIP 2',
    name: 'Sapphire Monarch',
    requiredLevel: 16,
    frameId: 'svip_frame_2',
    ribbonGradient: 'linear-gradient(90deg, #0C1A4B 0%, #1D4ED8 45%, #38BDF8 78%, #FDE047 100%)',
    frameGradient: 'from-[#1D4ED8] via-[#38BDF8] to-[#F5C451]',
    borderHex: '#38BDF8',
    accentHex: '#BAE6FD',
    glowRgba: 'rgba(56, 189, 248, 0.62)',
    textColor: '#F0F9FF',
    entryTagline: 'Super VIP II · Sapphire Monarch Grand Entry',
  },
  {
    level: 3,
    kind: 'svip',
    code: 'SVIP 3',
    name: 'Emerald Archon',
    requiredLevel: 24,
    frameId: 'svip_frame_3',
    ribbonGradient: 'linear-gradient(90deg, #022C22 0%, #059669 45%, #34D399 78%, #F5C451 100%)',
    frameGradient: 'from-[#047857] via-[#34D399] to-[#FDE047]',
    borderHex: '#34D399',
    accentHex: '#A7F3D0',
    glowRgba: 'rgba(16, 185, 129, 0.62)',
    textColor: '#ECFDF5',
    entryTagline: 'Super VIP III · Emerald Archon Noble Entrance',
  },
  {
    level: 4,
    kind: 'svip',
    code: 'SVIP 4',
    name: 'Amethyst Regent',
    requiredLevel: 32,
    frameId: 'svip_frame_4',
    ribbonGradient: 'linear-gradient(90deg, #2E1065 0%, #7E22CE 45%, #E879F9 78%, #F5C451 100%)',
    frameGradient: 'from-[#6D28D9] via-[#E879F9] to-[#F5C451]',
    borderHex: '#E879F9',
    accentHex: '#F5D0FE',
    glowRgba: 'rgba(192, 132, 252, 0.65)',
    textColor: '#FDF4FF',
    entryTagline: 'Super VIP IV · Amethyst Regent Imperial Entry',
  },
  {
    level: 5,
    kind: 'svip',
    code: 'SVIP 5',
    name: 'Solaris Legend',
    requiredLevel: 40,
    frameId: 'svip_frame_5',
    ribbonGradient: 'linear-gradient(90deg, #451A03 0%, #D97706 42%, #FDE047 75%, #FFFFFF 100%)',
    frameGradient: 'from-[#B45309] via-[#FDE047] to-[#FB923C]',
    borderHex: '#FDE047',
    accentHex: '#FEF9C3',
    glowRgba: 'rgba(250, 204, 21, 0.68)',
    textColor: '#1C1104',
    entryTagline: 'Super VIP V · Solaris Legend Blazing Arrival',
  },
  {
    level: 6,
    kind: 'svip',
    code: 'SVIP 6',
    name: 'Celestial Angel Supreme',
    requiredLevel: 48,
    frameId: 'svip_frame_6',
    ribbonGradient:
      'linear-gradient(90deg, #1E1B4B 0%, #7C3AED 28%, #EC4899 55%, #F5C451 82%, #FEF08A 100%)',
    frameGradient: 'from-[#FDE047] via-[#EC4899] to-[#6366F1]',
    borderHex: '#FEF08A',
    accentHex: '#FFFFFF',
    glowRgba: 'rgba(245, 196, 81, 0.78)',
    textColor: '#FFFFFF',
    entryTagline: 'Super VIP VI · Celestial Angel Supreme Throne Entry',
  },
];

export const ALL_VIP_AND_SVIP_TIERS: VipTierConfig[] = [...VIP_TIERS, ...SUPER_VIP_TIERS];

export function getUnlockedVipFromLevel(userLevel: number): number {
  const safe = Math.max(0, Math.floor(userLevel || 0));
  return Math.min(MAX_VIP_LEVEL, Math.floor(safe / VIP_UNLOCK_LEVEL_STEP));
}

export function getUnlockedSuperVipFromLevel(userLevel: number): number {
  const safe = Math.max(0, Math.floor(userLevel || 0));
  return Math.min(MAX_SUPER_VIP_LEVEL, Math.floor(safe / SVIP_UNLOCK_LEVEL_STEP));
}

export function getEffectiveVipLevel(
  profile?: Pick<PublicProfile, 'level' | 'vipLevel'> | null
): number {
  if (!profile) return 0;
  const fromLevel = getUnlockedVipFromLevel(profile.level || 0);
  const stored = Math.max(0, Math.min(MAX_VIP_LEVEL, Math.floor(profile.vipLevel || 0)));
  return Math.max(fromLevel, stored);
}

export function getEffectiveSuperVipLevel(
  profile?: Pick<PublicProfile, 'level' | 'superVipLevel'> | null
): number {
  if (!profile) return 0;
  const fromLevel = getUnlockedSuperVipFromLevel(profile.level || 0);
  const stored = Math.max(0, Math.min(MAX_SUPER_VIP_LEVEL, Math.floor(profile.superVipLevel || 0)));
  return Math.max(fromLevel, stored);
}

export function getVipTierConfig(vipLevel: number): VipTierConfig | null {
  const safe = Math.floor(vipLevel || 0);
  if (safe <= 0) return null;
  return VIP_TIERS.find((t) => t.level === Math.min(MAX_VIP_LEVEL, safe)) || null;
}

export function getSuperVipTierConfig(svipLevel: number): VipTierConfig | null {
  const safe = Math.floor(svipLevel || 0);
  if (safe <= 0) return null;
  return SUPER_VIP_TIERS.find((t) => t.level === Math.min(MAX_SUPER_VIP_LEVEL, safe)) || null;
}

export function getVipFrameById(frameId?: string): VipTierConfig | null {
  if (!frameId) return null;
  return ALL_VIP_AND_SVIP_TIERS.find((t) => t.frameId === frameId) || null;
}

export function isVipOrSvipFrameUnlocked(
  frameId: string,
  effectiveVip: number,
  effectiveSuperVip: number
): boolean {
  const tier = getVipFrameById(frameId);
  if (!tier) return false;
  if (tier.kind === 'vip') return effectiveVip >= tier.level;
  return effectiveSuperVip >= tier.level;
}

export function hasEffectiveBlueTick(
  profile?: Pick<PublicProfile, 'level' | 'blueTick' | 'blueTickRevoked'> | null
): boolean {
  if (!profile) return false;
  if (profile.blueTickRevoked) return false;
  if (profile.blueTick) return true;
  return (profile.level || 0) >= BLUE_TICK_AUTO_LEVEL;
}

export function isKycVerified(profile?: Pick<PublicProfile, 'kycStatus'> | null): boolean {
  return profile?.kycStatus === 'verified';
}

// =========================================================================
// CHARM LEVEL SYSTEM (Charm Lv.0 -> Lv.50 across 5 Prestige Tiers)
// =========================================================================
export interface CharmTierInfo {
  name: string;
  minLevel: number;
  maxLevel: number;
  gradient: string;
  accentHex: string;
  borderHex: string;
}

export const CHARM_TIERS: CharmTierInfo[] = [
  {
    name: 'Rose Spark',
    minLevel: 0,
    maxLevel: 9,
    gradient: 'linear-gradient(135deg, #9F1239 0%, #FB7185 100%)',
    accentHex: '#FDA4AF',
    borderHex: '#FB7185',
  },
  {
    name: 'Velvet Star',
    minLevel: 10,
    maxLevel: 19,
    gradient: 'linear-gradient(135deg, #7E22CE 0%, #E879F9 100%)',
    accentHex: '#F0ABFC',
    borderHex: '#D946EF',
  },
  {
    name: 'Crystal Idol',
    minLevel: 20,
    maxLevel: 29,
    gradient: 'linear-gradient(135deg, #0369A1 0%, #38BDF8 100%)',
    accentHex: '#7DD3FC',
    borderHex: '#38BDF8',
  },
  {
    name: 'Royal Muse',
    minLevel: 30,
    maxLevel: 39,
    gradient: 'linear-gradient(135deg, #B45309 0%, #F5C451 100%)',
    accentHex: '#FDE047',
    borderHex: '#F5C451',
  },
  {
    name: 'Celestial Icon',
    minLevel: 40,
    maxLevel: 50,
    gradient: 'linear-gradient(135deg, #7C3AED 0%, #EC4899 50%, #FDE047 100%)',
    accentHex: '#FEF08A',
    borderHex: '#FDE047',
  },
];

export interface CharmLevelEntry {
  level: number;
  requiredCharm: number;
  tier: CharmTierInfo;
}

export function getCharmTierForLevel(level: number): CharmTierInfo {
  const safe = Math.max(0, Math.min(50, Math.floor(level || 0)));
  return CHARM_TIERS.find((t) => safe >= t.minLevel && safe <= t.maxLevel) || CHARM_TIERS[0];
}

// Smooth progression from 0 to 1,000,000+ Charm Points across 50 levels
const CHARM_THRESHOLDS: number[] = [
  0, // 0
  100, // 1
  300, // 2
  600, // 3
  1000, // 4
  1500, // 5
  2200, // 6
  3000, // 7
  4000, // 8
  5200, // 9
  6800, // 10
  8800, // 11
  11200, // 12
  14000, // 13
  17500, // 14
  21500, // 15
  26000, // 16
  31500, // 17
  38000, // 18
  45000, // 19
  54000, // 20
  65000, // 21
  78000, // 22
  93000, // 23
  110000, // 24
  130000, // 25
  155000, // 26
  185000, // 27
  220000, // 28
  260000, // 29
  305000, // 30
  355000, // 31
  415000, // 32
  480000, // 33
  555000, // 34
  640000, // 35
  735000, // 36
  840000, // 37
  960000, // 38
  1100000, // 39
  1250000, // 40
  1420000, // 41
  1620000, // 42
  1850000, // 43
  2100000, // 44
  2400000, // 45
  2750000, // 46
  3150000, // 47
  3600000, // 48
  4200000, // 49
  5000000, // 50
];

export const CHARM_LEVEL_CHART: CharmLevelEntry[] = CHARM_THRESHOLDS.map((requiredCharm, level) => ({
  level,
  requiredCharm,
  tier: getCharmTierForLevel(level),
}));

export function getCharmProgress(charmPoints: number) {
  const safePoints = Math.max(0, Math.floor(charmPoints || 0));
  let currentLevel = 0;
  for (let i = CHARM_LEVEL_CHART.length - 1; i >= 0; i--) {
    if (safePoints >= CHARM_LEVEL_CHART[i].requiredCharm) {
      currentLevel = i;
      break;
    }
  }
  const currentEntry = CHARM_LEVEL_CHART[currentLevel];
  const nextEntry = currentLevel < 50 ? CHARM_LEVEL_CHART[currentLevel + 1] : null;
  const isMax = nextEntry === null;
  const bandTotal = nextEntry ? Math.max(1, nextEntry.requiredCharm - currentEntry.requiredCharm) : 1;
  const bandEarned = nextEntry ? Math.max(0, safePoints - currentEntry.requiredCharm) : bandTotal;
  const percent = isMax ? 100 : Math.min(100, Math.round((bandEarned / bandTotal) * 100));
  const charmRemaining = nextEntry ? Math.max(0, nextEntry.requiredCharm - safePoints) : 0;

  return {
    charmPoints: safePoints,
    currentEntry,
    nextEntry,
    isMax,
    percent,
    charmRemaining,
  };
}
