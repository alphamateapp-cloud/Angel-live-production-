import type {
  StoreAchievementItem,
  StoreFrameItem,
  StoreGiftItem,
  StoreTagItem,
} from '../types/angel';

export const ANGEL_LOGO_URL =
  '/assets/aistudio/file_00000000f5dc8211ab534ae75d314edc_1dcc442f.png';

export const ASSETS = {
  soloSinger: '/src/assets/images/live_solo_singer_1797861172350.jpg',
  pkHost: '/src/assets/images/live_pk_host_1797861170232.jpg',
  partyLounge: '/src/assets/images/party_lounge_cover_1797861170036.jpg',
  reelDance: '/src/assets/images/reel_dance_night_1797861172036.jpg',
  reelCity: '/src/assets/images/reel_city_glow_1797861173079.jpg',
  agencyBanner: '/src/assets/images/agency_royal_banner_1797861172990.jpg',
  coverRoyalPalace: '/src/assets/images/cover_royal_palace_1798118789943.jpg',
  coverCelestialGalaxy: '/src/assets/images/cover_celestial_galaxy_1798118789825.jpg',
  coverNeonClub: '/src/assets/images/cover_neon_club_1798118788827.jpg',
  coverGoldenMehfil: '/src/assets/images/cover_golden_mehfil_1798118790082.jpg',
  coverRoseGarden: '/src/assets/images/cover_rose_garden_1798118789287.jpg',
  coverStarlightRooftop: '/src/assets/images/cover_starlight_rooftop_1798118789160.jpg',
};

export const PARTY_COVER_THEMES = [
  { id: 'royal_palace', label: 'Royal Palace', url: ASSETS.coverRoyalPalace },
  { id: 'celestial_galaxy', label: 'Celestial Galaxy', url: ASSETS.coverCelestialGalaxy },
  { id: 'neon_club', label: 'Neon Club', url: ASSETS.coverNeonClub },
  { id: 'golden_mehfil', label: 'Golden Mehfil', url: ASSETS.coverGoldenMehfil },
  { id: 'rose_garden', label: 'Rose Garden', url: ASSETS.coverRoseGarden },
  { id: 'starlight_rooftop', label: 'Starlight Rooftop', url: ASSETS.coverStarlightRooftop },
];

/**
 * Angel Live Economy Constants:
 * - 100,000 Coins = PKR 5,000 (PKR 0.05 per Coin)
 * - 1 Diamond = 1 Coin (1:1 exchange into Gifting Wallet)
 * - Host Earning Share = 60% of Gift Value in Diamonds (App Cut = 40%)
 */
export const COIN_PRICE_PKR_PER_COIN = 5000 / 100000; // 0.05 PKR
export const HOST_GIFT_SHARE_RATE = 0.6;
export const APP_GIFT_CUT_RATE = 0.4;
export const MIN_WITHDRAWAL_DIAMONDS = 10000; // PKR 500 minimum payout

export const WALLET_COIN_PACKAGES = [
  { id: 'pack_10k', coins: 10000, pricePkr: 500 },
  { id: 'pack_20k', coins: 20000, pricePkr: 1000 },
  { id: 'pack_50k', coins: 50000, pricePkr: 2500, badge: 'Popular' },
  { id: 'pack_100k', coins: 100000, pricePkr: 5000, badge: '1 Lakh Pack' },
  { id: 'pack_200k', coins: 200000, pricePkr: 10000 },
  { id: 'pack_500k', coins: 500000, pricePkr: 25000, badge: 'Royal' },
] as const;

export const STORE_FRAMES: StoreFrameItem[] = [
  {
    id: 'frame_angel_wings',
    name: 'Celestial Angel Wings',
    subtitle: 'Radiant violet feathers with liquid gold halo',
    price: 500,
    vipRequired: 1,
    gradient: 'from-[#F5C451] via-[#C084FC] to-[#F5C451]',
    accentColor: '#F5C451',
    featherColor: '#C084FC',
  },
  {
    id: 'frame_royal_crown',
    name: 'Sovereign Crown Aura',
    subtitle: 'Double-ring brushed gold crown crest',
    price: 1200,
    vipRequired: 2,
    gradient: 'from-[#FDE047] via-[#D97706] to-[#FEF08A]',
    accentColor: '#FBBF24',
    featherColor: '#FDE047',
  },
  {
    id: 'frame_amethyst_seraph',
    name: 'Amethyst Seraph Halo',
    subtitle: 'Floating violet plumes with royal pulse',
    price: 2500,
    vipRequired: 3,
    gradient: 'from-[#A855F7] via-[#EC4899] to-[#F5C451]',
    accentColor: '#C084FC',
    featherColor: '#E879F9',
  },
  {
    id: 'frame_imperial_phoenix',
    name: 'Imperial Golden Phoenix',
    subtitle: 'Signature VIP entrance border with ember trail',
    price: 4800,
    vipRequired: 5,
    gradient: 'from-[#F59E0B] via-[#EF4444] to-[#FDE047]',
    accentColor: '#F59E0B',
    featherColor: '#FB923C',
  },
];

export const STORE_GIFTS: StoreGiftItem[] = [
  {
    id: 'gift_angel_feather',
    name: 'Angel Feather',
    subtitle: 'Soft glowing violet plume shower',
    price: 50,
    charmValue: 50,
    category: 'celestial',
    accentGradient: 'from-[#A855F7] to-[#F5C451]',
    symbol: 'feather',
  },
  {
    id: 'gift_velvet_rose',
    name: 'Golden Rose',
    subtitle: 'Classic stage tribute bouquet',
    price: 120,
    charmValue: 120,
    category: 'romantic',
    accentGradient: 'from-[#EC4899] to-[#F59E0B]',
    symbol: 'rose',
  },
  {
    id: 'gift_royal_crown',
    name: 'Angel Crown',
    subtitle: 'Full-screen crown drop + PK boost',
    price: 500,
    charmValue: 550,
    category: 'pk',
    accentGradient: 'from-[#F5C451] to-[#D97706]',
    symbol: 'crown',
  },
  {
    id: 'gift_seraph_wings',
    name: 'Seraphim Wings',
    subtitle: 'Majestic dual-wing light wave',
    price: 1500,
    charmValue: 1700,
    category: 'celestial',
    accentGradient: 'from-[#9333EA] via-[#C084FC] to-[#F5C451]',
    symbol: 'wings',
  },
  {
    id: 'gift_diamond_heart',
    name: 'Imperial Diamond',
    subtitle: 'High-impact PK victory booster',
    price: 2800,
    charmValue: 3200,
    category: 'pk',
    accentGradient: 'from-[#38BDF8] to-[#818CF8]',
    symbol: 'diamond',
  },
  {
    id: 'gift_sky_castle',
    name: 'Celestial Castle',
    subtitle: 'Grand entrance palace animation across room',
    price: 5000,
    charmValue: 6000,
    category: 'royal',
    accentGradient: 'from-[#F5C451] via-[#A855F7] to-[#F43F5E]',
    symbol: 'castle',
  },
];

export const STORE_TAGS: StoreTagItem[] = [
  {
    id: 'tag_angel_star',
    name: 'Angel Star',
    subtitle: 'Luminous celestial crest',
    price: 300,
    gradient: 'from-[#7C3AED] to-[#C084FC]',
    textColor: '#FAF5FF',
  },
  {
    id: 'tag_pk_champion',
    name: 'PK Sovereign',
    subtitle: 'Awarded to 1v1 arena conquerors',
    price: 800,
    gradient: 'from-[#D97706] to-[#F5C451]',
    textColor: '#1C1004',
  },
  {
    id: 'tag_party_royalty',
    name: 'Party Royalty',
    subtitle: 'VIP spotlight inside voice lounges',
    price: 1500,
    gradient: 'from-[#9333EA] to-[#EC4899]',
    textColor: '#FFF1F2',
  },
  {
    id: 'tag_golden_patron',
    name: 'Golden Patron',
    subtitle: 'Top gift sender insignia',
    price: 3000,
    gradient: 'from-[#F59E0B] via-[#FDE047] to-[#D97706]',
    textColor: '#1E1102',
  },
];

export const STORE_ACHIEVEMENTS: StoreAchievementItem[] = [
  {
    id: 'ach_welcome_angel',
    title: 'Wings Unfurled',
    description: 'Reach Level 2 on Angel Live by hosting or engaging.',
    rewardCoins: 0,
    badgeLabel: 'Founding Angel',
    targetCount: 2,
    metricKey: 'level',
  },
  {
    id: 'ach_social_spark',
    title: 'Circle of Stars',
    description: 'Follow at least 2 creators across Angel Live.',
    rewardCoins: 0,
    badgeLabel: 'Star Connector',
    targetCount: 2,
    metricKey: 'following',
  },
  {
    id: 'ach_agency_member',
    title: 'House Allegiance',
    description: 'Join or establish a Talent Agency on Angel Live.',
    rewardCoins: 0,
    badgeLabel: 'Agency Talent',
    targetCount: 1,
    metricKey: 'agency',
  },
  {
    id: 'ach_cp_bond',
    title: 'Golden CP Bond',
    description: 'Form an official Couple / Partner bond on your profile.',
    rewardCoins: 0,
    badgeLabel: 'Eternal CP',
    targetCount: 1,
    metricKey: 'cp',
  },
  {
    id: 'ach_reel_creator',
    title: 'Spotlight Director',
    description: 'Publish your first video reel to the Angel Live feed.',
    rewardCoins: 0,
    badgeLabel: 'Reel Maker',
    targetCount: 1,
    metricKey: 'reels',
  },
];

export function formatCompactNumber(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}
