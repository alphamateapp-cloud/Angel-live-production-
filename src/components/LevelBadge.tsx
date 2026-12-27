import React, { useId } from 'react';
import { Crown, Diamond, Flame, Shield, Sparkles } from 'lucide-react';
import { getLevelEntry } from '../data/levelSystem';

interface LevelBadgeProps {
  level: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showTierLabel?: boolean;
  className?: string;
}

const SIZE_CONFIG = {
  sm: {
    box: 'w-12 h-12',
    num: 'text-[11px]',
    icon: 'w-2.5 h-2.5',
    tierText: 'text-[6px]',
    starSize: 2.2,
  },
  md: {
    box: 'w-16 h-16',
    num: 'text-xs',
    icon: 'w-3 h-3',
    tierText: 'text-[7px]',
    starSize: 2.6,
  },
  lg: {
    box: 'w-[84px] h-[84px] sm:w-[98px] sm:h-[98px]',
    num: 'text-base sm:text-lg',
    icon: 'w-4 h-4',
    tierText: 'text-[8px]',
    starSize: 3,
  },
  xl: {
    box: 'w-24 h-24 sm:w-28 sm:h-28',
    num: 'text-xl sm:text-2xl',
    icon: 'w-4 h-4 sm:w-5 sm:h-5',
    tierText: 'text-[9px]',
    starSize: 3.3,
  },
};

export const LevelBadge: React.FC<LevelBadgeProps> = ({
  level,
  size = 'lg',
  showTierLabel = true,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const entry = getLevelEntry(level);
  const { tier, evolutionStage } = entry;
  const dims = SIZE_CONFIG[size];

  const isMax50 = entry.level === 50;
  const fillId = `lvlFill_${uid}`;
  const rimId = `lvlRim_${uid}`;
  const wingId = `lvlWing_${uid}`;

  // Number of rank dots/stars along bottom arc inside each tier (evolves with level 0..9 within tier)
  const rankDigit = entry.level === 0 ? 0 : entry.level === 50 ? 5 : ((entry.level % 10) % 3) + 1;
  const starCount = isMax50 ? 5 : entry.level === 0 ? 0 : Math.min(3, evolutionStage);

  const renderTierShape = () => {
    switch (tier.id) {
      case 'bronze':
        // Classic Royal Bronze Shield (Lv.0–9) — evolves with chevrons & side notches
        return (
          <>
            {evolutionStage >= 2 && (
              <path
                d="M9 30 L3 42 L10 52 M91 30 L97 42 L90 52"
                fill="none"
                stroke={`url(#${rimId})`}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {evolutionStage >= 3 && (
              <path
                d="M12 22 L4 14 L18 17 M88 22 L96 14 L82 17"
                fill={`url(#${rimId})`}
                opacity="0.85"
              />
            )}
            <path
              d="M50 6 L88 21 V53 C88 77 70 94 50 102 C30 94 12 77 12 53 V21 Z"
              fill={`url(#${fillId})`}
              stroke={`url(#${rimId})`}
              strokeWidth="3.2"
              strokeLinejoin="round"
            />
            {evolutionStage >= 1 && (
              <path
                d="M50 14 L80 26 V52 C80 71 66 85 50 92 C34 85 20 71 20 52 V26 Z"
                fill="none"
                stroke={tier.accentHex}
                strokeOpacity="0.35"
                strokeWidth="1.2"
              />
            )}
            {evolutionStage >= 2 && (
              <path
                d="M28 77 L50 88 L72 77"
                fill="none"
                stroke={`url(#${rimId})`}
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            )}
          </>
        );

      case 'silver':
        // Faceted Silver Diamond-Blade Shield (Lv.10–19)
        return (
          <>
            {/* Silver side spears that grow across Lv.10–19 */}
            <path
              d={
                evolutionStage >= 3
                  ? 'M12 36 L2 24 L8 50 L2 64 L16 68 M88 36 L98 24 L92 50 L98 64 L84 68'
                  : 'M12 40 L4 50 L14 64 M88 40 L96 50 L86 64'
              }
              fill="none"
              stroke={`url(#${rimId})`}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polygon
              points="50,4 89,24 85,68 50,104 15,68 11,24"
              fill={`url(#${fillId})`}
              stroke={`url(#${rimId})`}
              strokeWidth="3.2"
              strokeLinejoin="round"
            />
            <polygon
              points="50,13 80,29 77,64 50,93 23,64 20,29"
              fill="none"
              stroke={tier.accentHex}
              strokeOpacity="0.35"
              strokeWidth="1.3"
            />
            {evolutionStage >= 2 && (
              <path
                d="M25 28 L50 18 L75 28"
                fill="none"
                stroke={`url(#${rimId})`}
                strokeWidth="1.6"
              />
            )}
          </>
        );

      case 'gold':
        // Imperial Crowned Octagonal Gold Crest (Lv.20–29)
        return (
          <>
            {/* Golden Laurel Wing Flanks */}
            <path
              d={
                evolutionStage >= 3
                  ? 'M14 34 C2 24 2 44 10 56 C4 62 8 74 20 78 M86 34 C98 24 98 44 90 56 C96 62 92 74 80 78'
                  : 'M14 40 C5 36 5 54 14 66 M86 40 C95 36 95 54 86 66'
              }
              fill="none"
              stroke={`url(#${rimId})`}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M50 4 L72 12 L90 26 L88 62 L70 88 L50 104 L30 88 L12 62 L10 26 L28 12 Z"
              fill={`url(#${fillId})`}
              stroke={`url(#${rimId})`}
              strokeWidth="3.3"
              strokeLinejoin="round"
            />
            <path
              d="M50 13 L68 20 L81 31 L79 59 L64 81 L50 93 L36 81 L21 59 L19 31 L32 20 Z"
              fill="none"
              stroke="#FDE047"
              strokeOpacity="0.38"
              strokeWidth="1.3"
            />
            {evolutionStage >= 2 && (
              <>
                <circle cx="17" cy="46" r="2.6" fill="#FDE047" />
                <circle cx="83" cy="46" r="2.6" fill="#FDE047" />
              </>
            )}
          </>
        );

      case 'diamond':
        // Celestial Crystalline Winged Diamond Crest (Lv.30–39)
        return (
          <>
            {/* Twin Crystal Wings */}
            <path
              d={
                evolutionStage >= 3
                  ? 'M14 32 L1 16 L8 42 L1 56 L16 68 L10 78 L26 84 M86 32 L99 16 L92 42 L99 56 L84 68 L90 78 L74 84'
                  : 'M14 36 L3 24 L10 48 L4 62 L20 74 M86 36 L97 24 L90 48 L96 62 L80 74'
              }
              fill={`url(#${wingId})`}
              fillOpacity="0.24"
              stroke={`url(#${rimId})`}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <polygon
              points="50,3 86,20 92,52 72,86 50,105 28,86 8,52 14,20"
              fill={`url(#${fillId})`}
              stroke={`url(#${rimId})`}
              strokeWidth="3.3"
              strokeLinejoin="round"
            />
            {/* Inner Crystal Facets */}
            <polygon
              points="50,12 78,26 82,52 66,79 50,94 34,79 18,52 22,26"
              fill="none"
              stroke="#7DD3FC"
              strokeOpacity="0.45"
              strokeWidth="1.3"
            />
            <path
              d="M50 3 L50 12 M86 20 L78 26 M14 20 L22 26 M50 94 L50 105"
              stroke="#BAE6FD"
              strokeWidth="1.4"
              strokeOpacity="0.65"
            />
          </>
        );

      case 'legend':
      default:
        // Crimson-Gold Sovereign Phoenix Legend Crest (Lv.40–49) & Supreme Pinnacle (Lv.50)
        return (
          <>
            {/* Radiant Sovereign Wings */}
            <path
              d={
                isMax50
                  ? 'M14 28 L0 8 L9 36 L0 52 L12 64 L4 78 L24 88 M86 28 L100 8 L91 36 L100 52 L88 64 L96 78 L76 88'
                  : evolutionStage >= 2
                  ? 'M14 30 L2 14 L10 40 L2 58 L18 74 M86 30 L98 14 L90 40 L98 58 L82 74'
                  : 'M14 34 L4 22 L12 46 L6 62 L20 74 M86 34 L96 22 L88 46 L94 62 L80 74'
              }
              fill={`url(#${wingId})`}
              fillOpacity={isMax50 ? '0.45' : '0.28'}
              stroke={`url(#${rimId})`}
              strokeWidth={isMax50 ? '2.8' : '2.4'}
              strokeLinejoin="round"
            />
            {isMax50 && (
              <circle
                cx="50"
                cy="54"
                r="46"
                fill="none"
                stroke="#FDE047"
                strokeOpacity="0.45"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
            )}
            <path
              d="M50 2 L76 14 L92 32 L86 68 L68 90 L50 106 L32 90 L14 68 L8 32 L24 14 Z"
              fill={`url(#${fillId})`}
              stroke={`url(#${rimId})`}
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
            <path
              d="M50 11 L70 21 L83 35 L78 64 L63 82 L50 95 L37 82 L22 64 L17 35 L30 21 Z"
              fill="none"
              stroke="#FDE047"
              strokeOpacity="0.5"
              strokeWidth="1.4"
            />
            {/* Top Sovereign Gem Crest */}
            <polygon points="50,1 55,9 50,14 45,9" fill="#FDE047" />
          </>
        );
    }
  };

  const renderTopIcon = () => {
    if (isMax50) return <Crown className={`${dims.icon} text-[#FDE047] fill-[#FDE047]/60`} />;
    switch (tier.id) {
      case 'bronze':
        return entry.level >= 7 ? (
          <Crown className={`${dims.icon} text-[#F5B97F] fill-[#CD7F32]/40`} />
        ) : (
          <Shield className={`${dims.icon} text-[#F5B97F] fill-[#CD7F32]/25`} />
        );
      case 'silver':
        return <Sparkles className={`${dims.icon} text-slate-100`} />;
      case 'gold':
        return <Crown className={`${dims.icon} text-[#FDE047] fill-[#F5C451]/40`} />;
      case 'diamond':
        return <Diamond className={`${dims.icon} text-sky-300 fill-sky-400/35`} />;
      case 'legend':
        return <Flame className={`${dims.icon} text-[#FDE047] fill-rose-500/60`} />;
    }
  };

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${dims.box} ${className}`}
    >
      {/* Subtle Ambient Tier Glow */}
      <span
        aria-hidden="true"
        style={{ background: tier.glowColor }}
        className="pointer-events-none absolute inset-1.5 rounded-full blur-md opacity-70"
      />

      <svg
        viewBox="0 0 100 108"
        className="relative z-10 w-full h-full drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={fillId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={tier.fillFrom} />
            <stop offset="55%" stopColor={tier.fillMid} />
            <stop offset="100%" stopColor={tier.fillTo} />
          </linearGradient>
          <linearGradient id={rimId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={isMax50 ? '#FEF08A' : tier.rimFrom} />
            <stop offset="50%" stopColor={isMax50 ? '#F43F5E' : tier.rimMid} />
            <stop offset="100%" stopColor={isMax50 ? '#38BDF8' : tier.rimTo} />
          </linearGradient>
          <linearGradient id={wingId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={tier.rimFrom} />
            <stop offset="100%" stopColor={tier.rimTo} />
          </linearGradient>
        </defs>

        {renderTierShape()}

        {/* Bottom Sub-Rank Evolution Stars */}
        {starCount > 0 && (
          <g>
            {Array.from({ length: starCount }).map((_, idx) => {
              const spacing = starCount === 5 ? 7 : 9;
              const startX = 50 - ((starCount - 1) * spacing) / 2;
              const cx = startX + idx * spacing;
              const cy = idx === Math.floor(starCount / 2) ? 85 : 83;
              return (
                <circle
                  key={`${entry.level}_star_${idx}`}
                  cx={cx}
                  cy={cy}
                  r={idx < rankDigit ? dims.starSize : dims.starSize * 0.72}
                  fill={isMax50 ? '#FEF08A' : tier.rimFrom}
                  opacity={idx < rankDigit ? 0.95 : 0.45}
                />
              );
            })}
          </g>
        )}
      </svg>

      {/* Crisp Centered Level Label Overlay */}
      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center pb-1.5">
        {renderTopIcon()}
        <span
          className={`font-display font-black text-white leading-none tracking-tight font-mono-num mt-0.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] ${dims.num}`}
        >
          Lv.{entry.level}
        </span>
        {showTierLabel && (
          <span
            className={`mt-0.5 font-extrabold uppercase tracking-wider leading-none ${dims.tierText} ${tier.textColor}`}
          >
            {isMax50 ? 'MAX' : tier.name}
          </span>
        )}
      </div>
    </div>
  );
};
