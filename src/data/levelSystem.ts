export type LevelTierId = 'bronze' | 'silver' | 'gold' | 'diamond' | 'legend';

export interface LevelTierMeta {
  id: LevelTierId;
  name: string;
  rangeLabel: string;
  minLevel: number;
  maxLevel: number;
  rimFrom: string;
  rimMid: string;
  rimTo: string;
  fillFrom: string;
  fillMid: string;
  fillTo: string;
  glowColor: string;
  textColor: string;
  badgeBgClass: string;
  accentHex: string;
}

export interface AngelLevelEntry {
  level: number;
  requiredCoins: number;
  stepCoins: number;
  tier: LevelTierMeta;
  /** 0 = starter, 1 = early (1-3), 2 = mid (4-6), 3 = peak (7-9), 4 = supreme (50) */
  evolutionStage: 0 | 1 | 2 | 3 | 4;
}

export const LEVEL_TIERS: LevelTierMeta[] = [
  {
    id: 'bronze',
    name: 'Bronze',
    rangeLabel: 'Lv.0 – 9',
    minLevel: 0,
    maxLevel: 9,
    rimFrom: '#F5CBA7',
    rimMid: '#CD7F32',
    rimTo: '#8B4513',
    fillFrom: '#4A2312',
    fillMid: '#24120B',
    fillTo: '#160B07',
    glowColor: 'rgba(205, 127, 50, 0.42)',
    textColor: 'text-[#F5B97F]',
    badgeBgClass: 'bg-[#CD7F32]/18 border-[#CD7F32]/50 text-[#F5B97F]',
    accentHex: '#E59A54',
  },
  {
    id: 'silver',
    name: 'Silver',
    rangeLabel: 'Lv.10 – 19',
    minLevel: 10,
    maxLevel: 19,
    rimFrom: '#FFFFFF',
    rimMid: '#CBD5E1',
    rimTo: '#64748B',
    fillFrom: '#1E294B',
    fillMid: '#121A33',
    fillTo: '#0B1020',
    glowColor: 'rgba(203, 213, 225, 0.4)',
    textColor: 'text-slate-200',
    badgeBgClass: 'bg-slate-400/18 border-slate-300/50 text-slate-100',
    accentHex: '#E2E8F0',
  },
  {
    id: 'gold',
    name: 'Gold',
    rangeLabel: 'Lv.20 – 29',
    minLevel: 20,
    maxLevel: 29,
    rimFrom: '#FEF08A',
    rimMid: '#F5C451',
    rimTo: '#B45309',
    fillFrom: '#3B1D6E',
    fillMid: '#22103D',
    fillTo: '#2B1B0A',
    glowColor: 'rgba(245, 196, 81, 0.48)',
    textColor: 'text-[#F5C451]',
    badgeBgClass: 'bg-[#F5C451]/18 border-[#F5C451]/55 text-[#FDE047]',
    accentHex: '#F5C451',
  },
  {
    id: 'diamond',
    name: 'Diamond',
    rangeLabel: 'Lv.30 – 39',
    minLevel: 30,
    maxLevel: 39,
    rimFrom: '#BAE6FD',
    rimMid: '#38BDF8',
    rimTo: '#A855F7',
    fillFrom: '#0C2B4D',
    fillMid: '#131942',
    fillTo: '#241046',
    glowColor: 'rgba(56, 189, 248, 0.5)',
    textColor: 'text-sky-300',
    badgeBgClass: 'bg-sky-400/18 border-sky-400/55 text-sky-200',
    accentHex: '#38BDF8',
  },
  {
    id: 'legend',
    name: 'Legend',
    rangeLabel: 'Lv.40 – 50',
    minLevel: 40,
    maxLevel: 50,
    rimFrom: '#FDE047',
    rimMid: '#F43F5E',
    rimTo: '#9333EA',
    fillFrom: '#4A0E23',
    fillMid: '#280A26',
    fillTo: '#160718',
    glowColor: 'rgba(244, 63, 94, 0.55)',
    textColor: 'text-rose-300',
    badgeBgClass: 'bg-rose-500/20 border-rose-400/60 text-rose-200',
    accentHex: '#FB7185',
  },
];

/**
 * Exact Angel Live Profile ID Level Chart (Lv.0 to Lv.50)
 * Cumulative Coins Gifting required to unlock each level.
 */
const RAW_LEVEL_COINS: readonly number[] = [
  0, // Lv.0
  100, // Lv.1
  1_000, // Lv.2
  3_000, // Lv.3
  8_000, // Lv.4
  10_000, // Lv.5
  13_000, // Lv.6
  23_000, // Lv.7
  35_000, // Lv.8
  45_000, // Lv.9
  50_000, // Lv.10
  75_000, // Lv.11
  115_000, // Lv.12
  185_000, // Lv.13
  275_000, // Lv.14
  375_000, // Lv.15
  570_000, // Lv.16
  870_000, // Lv.17
  1_250_000, // Lv.18
  1_800_000, // Lv.19
  2_600_000, // Lv.20
  3_850_000, // Lv.21
  5_350_000, // Lv.22
  7_400_000, // Lv.23
  10_000_000, // Lv.24
  14_000_000, // Lv.25
  19_500_000, // Lv.26
  26_000_000, // Lv.27
  35_600_000, // Lv.28
  47_700_000, // Lv.29
  63_500_000, // Lv.30
  84_400_000, // Lv.31
  111_800_000, // Lv.32
  146_800_000, // Lv.33
  191_900_000, // Lv.34
  240_000_000, // Lv.35
  322_900_000, // Lv.36
  417_000_000, // Lv.37
  542_800_000, // Lv.38
  688_800_000, // Lv.39
  875_000_000, // Lv.40
  1_125_000_000, // Lv.41
  1_400_000_000, // Lv.42
  1_750_000_000, // Lv.43
  2_220_000_000, // Lv.44
  2_990_000_000, // Lv.45
  3_700_000_000, // Lv.46
  4_700_000_000, // Lv.47
  6_700_000_000, // Lv.48
  9_700_000_000, // Lv.49
  9_990_000_000, // Lv.50
];

export const MAX_ANGEL_LEVEL = 50;

export function getTierForLevel(level: number): LevelTierMeta {
  const clamped = Math.max(0, Math.min(MAX_ANGEL_LEVEL, Math.floor(level || 0)));
  if (clamped <= 9) return LEVEL_TIERS[0];
  if (clamped <= 19) return LEVEL_TIERS[1];
  if (clamped <= 29) return LEVEL_TIERS[2];
  if (clamped <= 39) return LEVEL_TIERS[3];
  return LEVEL_TIERS[4];
}

function getEvolutionStage(level: number): 0 | 1 | 2 | 3 | 4 {
  if (level <= 0) return 0;
  if (level >= 50) return 4;
  const digit = level % 10;
  if (digit <= 2) return 1;
  if (digit <= 6) return 2;
  return 3;
}

export const ANGEL_LEVEL_TABLE: AngelLevelEntry[] = RAW_LEVEL_COINS.map((requiredCoins, level) => ({
  level,
  requiredCoins,
  stepCoins: level === 0 ? 0 : requiredCoins - RAW_LEVEL_COINS[level - 1],
  tier: getTierForLevel(level),
  evolutionStage: getEvolutionStage(level),
}));

export function getLevelEntry(level: number): AngelLevelEntry {
  const clamped = Math.max(0, Math.min(MAX_ANGEL_LEVEL, Math.floor(level || 0)));
  return ANGEL_LEVEL_TABLE[clamped];
}

export function getLevelFromGiftedCoins(giftedCoins: number): number {
  const coins = Math.max(0, Math.floor(giftedCoins || 0));
  let matched = 0;
  for (let i = 1; i < RAW_LEVEL_COINS.length; i++) {
    if (coins >= RAW_LEVEL_COINS[i]) {
      matched = i;
    } else {
      break;
    }
  }
  return matched;
}

export interface LevelProgressSummary {
  currentEntry: AngelLevelEntry;
  nextEntry: AngelLevelEntry | null;
  giftedCoins: number;
  coinsRemaining: number;
  coinsIntoStep: number;
  stepTotal: number;
  percent: number;
  isMaxLevel: boolean;
}

/**
 * Computes live progress toward the next level based on gifted coins (xp)
 * and the user's current level.
 */
export function getLevelProgress(giftedCoinsInput: number, storedLevelInput = 0): LevelProgressSummary {
  const giftedCoins = Math.max(0, Math.floor(giftedCoinsInput || 0));
  const computedLevel = getLevelFromGiftedCoins(giftedCoins);
  // Respect computed level from actual gifted coins; also never exceed 50
  const effectiveLevel = Math.min(
    MAX_ANGEL_LEVEL,
    Math.max(computedLevel, Math.min(MAX_ANGEL_LEVEL, Math.floor(storedLevelInput || 0)))
  );
  // If an existing user has storedLevel=1 with 0 gifted coins (pre-Lv.0 migration), show accurate coins needed for next level
  const currentEntry = getLevelEntry(effectiveLevel);
  const nextEntry = effectiveLevel < MAX_ANGEL_LEVEL ? getLevelEntry(effectiveLevel + 1) : null;

  if (!nextEntry) {
    return {
      currentEntry,
      nextEntry: null,
      giftedCoins,
      coinsRemaining: 0,
      coinsIntoStep: currentEntry.stepCoins,
      stepTotal: currentEntry.stepCoins,
      percent: 100,
      isMaxLevel: true,
    };
  }

  const baseCoins = Math.min(giftedCoins, currentEntry.requiredCoins);
  const stepTotal = Math.max(1, nextEntry.requiredCoins - baseCoins);
  const coinsRemaining = Math.max(0, nextEntry.requiredCoins - giftedCoins);
  const coinsIntoStep = Math.max(0, giftedCoins - currentEntry.requiredCoins);
  const rawSpan = Math.max(1, nextEntry.requiredCoins - currentEntry.requiredCoins);
  const percent =
    giftedCoins < currentEntry.requiredCoins
      ? Math.min(100, Math.round((giftedCoins / nextEntry.requiredCoins) * 100))
      : Math.min(100, Math.max(0, Math.round((coinsIntoStep / rawSpan) * 100)));

  return {
    currentEntry,
    nextEntry,
    giftedCoins,
    coinsRemaining,
    coinsIntoStep,
    stepTotal,
    percent,
    isMaxLevel: false,
  };
}
