import React from 'react';
import { Crown, ShieldCheck, Sparkles } from 'lucide-react';
import {
  getSuperVipTierConfig,
  getVipTierConfig,
  type VipTierConfig,
} from '../data/vipCharmSystem';

interface BlueTickBadgeProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  title?: string;
}

const TICK_SIZE_MAP = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6',
};

/**
 * Stylish scalloped sapphire-blue verified Blue Tick with metallic specular sheen.
 * Designed to sit cleanly on the corner of Host/User DPs or inline beside display names.
 */
export const BlueTickBadge: React.FC<BlueTickBadgeProps> = ({
  size = 'sm',
  className = '',
  title = 'Verified Blue Tick',
}) => {
  const uid = React.useId().replace(/:/g, '');
  return (
    <span
      title={title}
      aria-label={title}
      className={`inline-flex items-center justify-center shrink-0 select-none drop-shadow-[0_2px_6px_rgba(37,150,255,0.65)] ${TICK_SIZE_MAP[size]} ${className}`}
    >
      <svg viewBox="0 0 28 28" className="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id={`bt-grad-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#60EFFF" />
            <stop offset="42%" stopColor="#1D9BF0" />
            <stop offset="100%" stopColor="#0A58CA" />
          </linearGradient>
          <linearGradient id={`bt-sheen-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
            <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* 10-point scalloped royal verification starburst */}
        <path
          d="M14 1.3 L17.1 3.7 L21 3.3 L22.1 7.1 L25.6 9 L24.6 12.8 L26.6 16.2 L23.9 19 L23.9 22.9 L20 23.6 L17.7 26.8 L14 25.4 L10.3 26.8 L8 23.6 L4.1 22.9 L4.1 19 L1.4 16.2 L3.4 12.8 L2.4 9 L5.9 7.1 L7 3.3 L10.9 3.7 Z"
          fill={`url(#bt-grad-${uid})`}
          stroke="#E0F4FF"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Inner subtle crystal gloss */}
        <ellipse cx="14" cy="9.2" rx="7.2" ry="4.4" fill={`url(#bt-sheen-${uid})`} />
        {/* Crisp bold checkmark */}
        <path
          d="M9.4 14.3 L12.5 17.5 L18.9 10.7"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
};

interface KycVerifiedBadgeProps {
  compact?: boolean;
  className?: string;
}

/**
 * KYC Approved Verified Shield Badge shown beside the Host's name.
 */
export const KycVerifiedBadge: React.FC<KycVerifiedBadgeProps> = ({
  compact = false,
  className = '',
}) => {
  return (
    <span
      title="KYC Verified Host"
      aria-label="KYC Verified"
      className={`inline-flex items-center gap-1 shrink-0 rounded-md bg-gradient-to-r from-emerald-600/30 via-emerald-500/25 to-[#F5C451]/25 border border-emerald-400/50 text-emerald-200 font-bold tracking-tight whitespace-nowrap ${
        compact ? 'px-1.5 py-[1px] text-[9px]' : 'px-2 py-0.5 text-[10px]'
      } ${className}`}
    >
      <ShieldCheck className={compact ? 'w-2.5 h-2.5 text-emerald-300' : 'w-3 h-3 text-emerald-300'} />
      <span>Verified</span>
    </span>
  );
};

interface VipRibbonBadgeProps {
  vipLevel?: number;
  superVipLevel?: number;
  tierOverride?: VipTierConfig;
  size?: 'xs' | 'sm' | 'md';
  showName?: boolean;
  className?: string;
}

/**
 * Metallic Ribbon / Patti (پٹی) Badge for VIP 1-12 and Super VIP 1-6.
 */
export const VipRibbonBadge: React.FC<VipRibbonBadgeProps> = ({
  vipLevel = 0,
  superVipLevel = 0,
  tierOverride,
  size = 'sm',
  showName = false,
  className = '',
}) => {
  const tier =
    tierOverride ||
    (superVipLevel > 0 ? getSuperVipTierConfig(superVipLevel) : getVipTierConfig(vipLevel));

  if (!tier) return null;

  const isSvip = tier.kind === 'svip';
  const sizeCls =
    size === 'xs'
      ? 'h-[18px] px-1.5 text-[9px] gap-1'
      : size === 'md'
      ? 'h-7 px-3 text-xs gap-1.5'
      : 'h-[22px] px-2 text-[10px] gap-1';

  return (
    <span
      style={{
        background: tier.ribbonGradient,
        borderColor: tier.borderHex,
        boxShadow: `0 2px 10px ${tier.glowRgba}`,
        color: tier.textColor,
      }}
      className={`relative inline-flex items-center shrink-0 rounded-md border font-extrabold tracking-wide whitespace-nowrap select-none overflow-hidden ${sizeCls} ${className}`}
    >
      {/* Subtle metallic highlight stripe */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[45%] bg-white/18"
      />
      {isSvip ? (
        <Sparkles className={size === 'xs' ? 'w-2.5 h-2.5 relative z-10' : 'w-3 h-3 relative z-10'} />
      ) : (
        <Crown className={size === 'xs' ? 'w-2.5 h-2.5 relative z-10' : 'w-3 h-3 relative z-10'} />
      )}
      <span className="relative z-10 font-mono-num">{tier.code}</span>
      {showName && (
        <span className="relative z-10 font-semibold opacity-95 hidden sm:inline">
          · {tier.name}
        </span>
      )}
    </span>
  );
};

interface OfficialModeratorBadgeProps {
  compact?: boolean;
  className?: string;
}

/**
 * Permanent Angel Live Official Moderator badge displayed beside Moderator names everywhere.
 */
export const OfficialModeratorBadge: React.FC<OfficialModeratorBadgeProps> = ({
  compact = false,
  className = '',
}) => {
  return (
    <span
      title="Angel Live Official Moderator"
      aria-label="Official Moderator"
      className={`relative inline-flex items-center shrink-0 rounded-md border border-emerald-400/70 bg-gradient-to-r from-[#064E3B] via-[#047857] to-[#B45309] text-[#ECFDF5] font-extrabold tracking-wide whitespace-nowrap select-none overflow-hidden shadow-[0_2px_10px_rgba(16,185,129,0.45)] ${
        compact ? 'h-[18px] px-1.5 text-[9px] gap-1' : 'h-[22px] px-2 text-[10px] gap-1'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[45%] bg-white/15"
      />
      <ShieldCheck
        className={
          compact
            ? 'w-2.5 h-2.5 text-[#FDE68A] relative z-10 shrink-0'
            : 'w-3 h-3 text-[#FDE68A] relative z-10 shrink-0'
        }
      />
      <span className="relative z-10">
        {compact ? 'Official Mod' : 'Official Moderator'}
      </span>
    </span>
  );
};

interface StaffBadgeProps {
  compact?: boolean;
  className?: string;
}

/**
 * Prestigious permanent Angel Live Official badge displayed beside Official IDs everywhere.
 */
export const AngelOfficialBadge: React.FC<StaffBadgeProps> = ({
  compact = false,
  className = '',
}) => {
  return (
    <span
      title="Angel Live Official"
      aria-label="Angel Live Official"
      className={`relative inline-flex items-center shrink-0 rounded-md border border-sky-300/80 bg-gradient-to-r from-[#082F49] via-[#0284C7] to-[#D97706] text-white font-extrabold tracking-wide whitespace-nowrap select-none overflow-hidden shadow-[0_2px_12px_rgba(56,189,248,0.5)] ${
        compact ? 'h-[18px] px-1.5 text-[9px] gap-1' : 'h-[22px] px-2.5 text-[10px] gap-1'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[48%] bg-gradient-to-b from-white/25 to-transparent"
      />
      <Sparkles
        className={
          compact
            ? 'w-2.5 h-2.5 text-[#FDE68A] relative z-10 shrink-0'
            : 'w-3 h-3 text-[#FDE68A] relative z-10 shrink-0'
        }
      />
      <span className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)]">
        {compact ? 'Official' : 'Angel Live Official'}
      </span>
    </span>
  );
};

/**
 * Luxury royal metallic Angel Live Admin badge with imperial crown emblem & gold trim.
 */
export const AngelAdminBadge: React.FC<StaffBadgeProps> = ({
  compact = false,
  className = '',
}) => {
  return (
    <span
      title="Angel Live Admin"
      aria-label="Angel Live Admin"
      className={`relative inline-flex items-center shrink-0 rounded-md border border-[#F5C451]/90 bg-gradient-to-r from-[#3B0764] via-[#7E22CE] via-55% to-[#D97706] text-[#FFFBEB] font-extrabold tracking-wide whitespace-nowrap select-none overflow-hidden shadow-[0_2px_14px_rgba(245,196,81,0.55)] ${
        compact ? 'h-[18px] px-1.5 text-[9px] gap-1' : 'h-[22px] px-2.5 text-[10px] gap-1'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[48%] bg-gradient-to-b from-[#FEF3C7]/35 to-transparent"
      />
      <Crown
        className={
          compact
            ? 'w-2.5 h-2.5 text-[#FDE047] fill-[#FDE047]/30 relative z-10 shrink-0'
            : 'w-3 h-3 text-[#FDE047] fill-[#FDE047]/30 relative z-10 shrink-0'
        }
      />
      <span className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
        {compact ? 'Admin' : 'Angel Live Admin'}
      </span>
    </span>
  );
};

interface StaffRoleBadgesProps {
  isAngelAdmin?: boolean;
  isAngelOfficial?: boolean;
  isOfficialModerator?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Renders all permanent staff tags (Angel Live Admin, Angel Live Official, Official Moderator)
 * cleanly side-by-side wherever a user's name appears.
 */
export const StaffRoleBadges: React.FC<StaffRoleBadgesProps> = ({
  isAngelAdmin,
  isAngelOfficial,
  isOfficialModerator,
  compact = false,
  className = '',
}) => {
  if (!isAngelAdmin && !isAngelOfficial && !isOfficialModerator) return null;
  return (
    <span className={`inline-flex items-center gap-1 flex-wrap ${className}`}>
      {isAngelAdmin && <AngelAdminBadge compact={compact} />}
      {isAngelOfficial && <AngelOfficialBadge compact={compact} />}
      {isOfficialModerator && <OfficialModeratorBadge compact={compact} />}
    </span>
  );
};

export function isProtectedStaffProfile(profile?: {
  isAngelAdmin?: boolean;
  isAngelOfficial?: boolean;
  isOfficialModerator?: boolean;
} | null): boolean {
  if (!profile) return false;
  return Boolean(profile.isAngelAdmin || profile.isAngelOfficial || profile.isOfficialModerator);
}


