import React, { useEffect, useState } from 'react';
import { Crown, Sparkles } from 'lucide-react';
import { STORE_FRAMES } from '../data/angelCatalog';
import { getVipFrameById } from '../data/vipCharmSystem';
import { BlueTickBadge } from './VerificationBadges';

interface AngelAvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  frameId?: string;
  showFeathers?: boolean;
  showCrown?: boolean;
  showBlueTick?: boolean;
  className?: string;
  onClick?: () => void;
}

const SIZE_MAP = {
  xs: { box: 'w-8 h-8', text: 'text-xs', pad: 'p-[1.5px]', tickSize: 'xs' as const },
  sm: { box: 'w-10 h-10', text: 'text-sm', pad: 'p-[2px]', tickSize: 'xs' as const },
  md: { box: 'w-12 h-12', text: 'text-base', pad: 'p-[2.5px]', tickSize: 'sm' as const },
  lg: { box: 'w-20 h-20', text: 'text-2xl', pad: 'p-[3px]', tickSize: 'md' as const },
  xl: { box: 'w-28 h-28', text: 'text-3xl', pad: 'p-[3.5px]', tickSize: 'lg' as const },
};

export const AngelAvatar: React.FC<AngelAvatarProps> = ({
  src,
  name,
  size = 'md',
  frameId,
  showFeathers = false,
  showCrown = false,
  showBlueTick = false,
  className = '',
  onClick,
}) => {
  const [imgError, setImgError] = useState(false);
  useEffect(() => {
    setImgError(false);
  }, [src]);

  const storeFrame = STORE_FRAMES.find((f) => f.id === frameId);
  const vipFrame = getVipFrameById(frameId);
  const isSvipFrame = vipFrame?.kind === 'svip';
  const isLargeEnoughForCrest = size === 'md' || size === 'lg' || size === 'xl';

  const dims = SIZE_MAP[size];
  const initials = (name || 'A')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      onClick={onClick}
      className={`relative inline-flex items-center justify-center shrink-0 ${
        onClick ? 'cursor-pointer' : ''
      } ${className}`}
    >
      {/* Animated Angel Wing Feathers flanking the centered avatar */}
      {showFeathers && (
        <>
          <svg
            aria-hidden="true"
            viewBox="0 0 110 120"
            className="pointer-events-none absolute -left-14 top-1/2 -translate-y-1/2 w-16 h-24 animate-feather-left drop-shadow-[0_0_12px_rgba(155,92,255,0.55)]"
          >
            <defs>
              <linearGradient id="wingLeftGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="48%" stopColor={storeFrame?.featherColor || vipFrame?.accentHex || '#C084FC'} />
                <stop offset="100%" stopColor="#6D28D9" />
              </linearGradient>
            </defs>
            <path
              d="M102,70 C74,62 42,40 16,12 C18,34 34,54 58,64 C38,60 22,50 10,36 C16,58 34,74 62,78 C44,78 28,74 16,66 C26,86 48,96 76,94 C60,100 44,100 32,96 C46,110 72,112 98,100 Z"
              fill="url(#wingLeftGrad)"
              stroke="#F5C451"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
          <svg
            aria-hidden="true"
            viewBox="0 0 110 120"
            className="pointer-events-none absolute -right-14 top-1/2 -translate-y-1/2 w-16 h-24 animate-feather-right drop-shadow-[0_0_12px_rgba(155,92,255,0.55)]"
          >
            <defs>
              <linearGradient id="wingRightGrad" x1="100%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="48%" stopColor={storeFrame?.featherColor || vipFrame?.accentHex || '#C084FC'} />
                <stop offset="100%" stopColor="#6D28D9" />
              </linearGradient>
            </defs>
            <path
              d="M8,70 C36,62 68,40 94,12 C92,34 76,54 52,64 C72,60 88,50 100,36 C94,58 76,74 48,78 C66,78 82,74 94,66 C84,86 62,96 34,94 C50,100 66,100 78,96 C64,110 38,112 12,100 Z"
              fill="url(#wingRightGrad)"
              stroke="#F5C451"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 -left-4 w-3 h-6 rounded-full bg-gradient-to-b from-white via-[#C084FC] to-transparent opacity-80 animate-feather-drift"
          />
          <span
            aria-hidden="true"
            style={{ animationDelay: '1.6s' }}
            className="pointer-events-none absolute -bottom-1 -right-4 w-2.5 h-5 rounded-full bg-gradient-to-b from-[#F5C451] via-[#C084FC] to-transparent opacity-75 animate-feather-drift"
          />
        </>
      )}

      {/* Super VIP Aura Outer Halo */}
      {isSvipFrame && vipFrame && (
        <span
          aria-hidden="true"
          style={{
            boxShadow: `0 0 22px ${vipFrame.glowRgba}, inset 0 0 10px ${vipFrame.glowRgba}`,
            borderColor: vipFrame.borderHex,
          }}
          className="pointer-events-none absolute -inset-[4px] rounded-full border border-dashed opacity-85 animate-vip-ring"
        />
      )}

      {/* Top Royal Crown (Explicit showCrown or Super VIP Frame on md/lg/xl) */}
      {(showCrown || (isSvipFrame && isLargeEnoughForCrest)) && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 z-20 drop-shadow-[0_2px_8px_rgba(245,196,81,0.8)] ${
            size === 'md' ? '-top-3' : '-top-4'
          }`}
        >
          <Crown
            className={`${
              size === 'md' ? 'w-4 h-4' : 'w-6 h-6'
            } text-[#F5C451] fill-[#F5C451]/45`}
          />
        </div>
      )}

      {/* Frame Ring (Super VIP 1-6 / VIP 1-12 / Store Frame / Default Royal Trim) */}
      <div
        style={
          vipFrame
            ? {
                boxShadow: `0 0 ${isSvipFrame ? '24px' : '16px'} ${vipFrame.glowRgba}`,
              }
            : undefined
        }
        className={`relative rounded-full ${dims.pad} ${
          vipFrame
            ? `bg-gradient-to-tr ${vipFrame.frameGradient}`
            : storeFrame
            ? `bg-gradient-to-tr ${storeFrame.gradient} shadow-[0_0_24px_rgba(192,132,252,0.35)]`
            : 'bg-gradient-to-tr from-[#F5C451]/60 via-[#9B5CFF]/60 to-[#F5C451]/60'
        }`}
      >
        {/* Inner metallic bevel ring for VIP & SVIP frames */}
        <div
          style={vipFrame ? { borderColor: vipFrame.accentHex } : undefined}
          className={`${dims.box} rounded-full overflow-hidden bg-[#1D1633] flex items-center justify-center relative ${
            vipFrame ? 'border-[1.5px]' : ''
          }`}
        >
          {src && !imgError ? (
            <img
              src={src}
              alt={name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#34225E] to-[#1A1230] flex items-center justify-center font-display font-bold text-[#F5C451]">
              <span className={dims.text}>{initials}</span>
            </div>
          )}
        </div>

        {/* Bottom-Center Metallic VIP / SVIP Frame Crest (on lg/xl avatars) */}
        {vipFrame && (size === 'lg' || size === 'xl') && (
          <span
            style={{
              background: vipFrame.ribbonGradient,
              borderColor: vipFrame.borderHex,
              color: vipFrame.textColor,
            }}
            className="pointer-events-none absolute -bottom-1.5 left-1/2 -translate-x-1/2 z-20 px-1.5 py-[1px] rounded-md border text-[8px] font-mono-num font-extrabold tracking-wider shadow-md flex items-center gap-0.5 whitespace-nowrap"
          >
            {isSvipFrame ? (
              <Sparkles className="w-2.5 h-2.5" />
            ) : (
              <Crown className="w-2.5 h-2.5" />
            )}
            {vipFrame.code}
          </span>
        )}
      </div>

      {/* Stylish Sapphire Blue Tick anchored on bottom-right of DP */}
      {showBlueTick && (
        <span
          className={`absolute z-30 rounded-full bg-[#0B0814] p-[1.5px] shadow-md ${
            size === 'xs'
              ? '-bottom-0.5 -right-0.5'
              : size === 'sm'
              ? '-bottom-0.5 -right-0.5'
              : size === 'md'
              ? '-bottom-0.5 -right-0.5'
              : 'bottom-0.5 right-0'
          }`}
        >
          <BlueTickBadge size={dims.tickSize} />
        </span>
      )}
    </div>
  );
};
