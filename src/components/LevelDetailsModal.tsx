import React, { useMemo, useState } from 'react';
import { Check, Coins, Crown, Lock, Sparkles, X } from 'lucide-react';
import {
  ANGEL_LEVEL_TABLE,
  LEVEL_TIERS,
  getLevelProgress,
  type LevelTierId,
} from '../data/levelSystem';
import { formatCompactNumber } from '../data/angelCatalog';
import { LevelBadge } from './LevelBadge';

interface LevelDetailsModalProps {
  open: boolean;
  level: number;
  giftedCoins: number;
  displayName: string;
  onClose: () => void;
}

type TierFilter = 'all' | LevelTierId;

export const LevelDetailsModal: React.FC<LevelDetailsModalProps> = ({
  open,
  level,
  giftedCoins,
  displayName,
  onClose,
}) => {
  const progress = useMemo(
    () => getLevelProgress(giftedCoins, level),
    [giftedCoins, level]
  );

  const [tierFilter, setTierFilter] = useState<TierFilter>('all');

  const filteredEntries = useMemo(() => {
    if (tierFilter === 'all') return ANGEL_LEVEL_TABLE;
    return ANGEL_LEVEL_TABLE.filter((entry) => entry.tier.id === tierFilter);
  }, [tierFilter]);

  if (!open) return null;

  const { currentEntry, nextEntry, coinsRemaining, percent } = progress;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#130E22] border border-white/12 shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden"
      >
        {/* Top Modal Header */}
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 bg-gradient-to-r from-[#1D1336] via-[#150F28] to-[#1D1336]">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Crown className="w-4 h-4 text-[#F5C451] shrink-0" />
              <h3 className="font-display text-base font-extrabold text-white truncate">
                Angel Live Profile Level
              </h3>
            </div>
            <p className="text-[11px] text-[#9B8FC0] truncate">
              {displayName} · Lv.0 to Lv.50 Coins Gifting Chart
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close level details"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#C8BEE3] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* Current Level Hero Progress Card */}
          <div
            className="relative rounded-2xl p-4 border border-white/12 overflow-hidden"
            style={{
              background: `linear-gradient(135deg, ${currentEntry.tier.fillFrom}CC 0%, #140E26 55%, #0D0919 100%)`,
            }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-12 -right-12 w-40 h-40 rounded-full blur-3xl opacity-45"
              style={{ background: currentEntry.tier.glowColor }}
            />

            <div className="relative flex items-center gap-4">
              {/* Big Current Level Badge */}
              <div className="shrink-0">
                <LevelBadge level={currentEntry.level} size="xl" />
              </div>

              {/* Current Status & Next Level Breakdown */}
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center flex-wrap gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wider ${currentEntry.tier.badgeBgClass}`}
                  >
                    {currentEntry.tier.name} Tier
                  </span>
                  <span className="text-xs font-mono-num font-bold text-white">
                    Lv.{currentEntry.level} / 50
                  </span>
                </div>

                <div>
                  <p className="text-[11px] text-[#B8AED1]">Total Coins Gifted</p>
                  <p className="font-mono-num text-lg sm:text-xl font-black text-[#F5C451] flex items-center gap-1.5">
                    <Coins className="w-4 h-4 text-[#F5C451] shrink-0" />
                    <span>{progress.giftedCoins.toLocaleString()}</span>
                  </p>
                </div>

                {nextEntry ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#C8BEE3] font-semibold">
                        Next: <strong className="text-white">Lv.{nextEntry.level}</strong>{' '}
                        <span className={nextEntry.tier.textColor}>({nextEntry.tier.name})</span>
                      </span>
                      <span className="font-mono-num font-bold text-[#F5C451]">{percent}%</span>
                    </div>

                    <div className="h-2 rounded-full bg-black/45 border border-white/10 overflow-hidden">
                      <div
                        style={{
                          width: `${Math.max(percent, progress.giftedCoins > 0 ? 4 : 0)}%`,
                          background: `linear-gradient(90deg, ${currentEntry.tier.rimMid}, ${nextEntry.tier.accentHex})`,
                        }}
                        className="h-full rounded-full transition-all duration-300"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F5C451]/18 border border-[#F5C451]/50 text-[#FDE047] text-[11px] font-bold">
                    <Sparkles className="w-3.5 h-3.5" />
                    Supreme Legend Max Level Reached!
                  </div>
                )}
              </div>
            </div>

            {/* Exact Coins Required Strip for Next Level */}
            {nextEntry && (
              <div className="relative mt-3.5 pt-3 border-t border-white/10 grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-black/35 border border-[#F5C451]/25 px-3 py-2">
                  <p className="text-[10px] font-semibold text-[#B8AED1]">
                    Need for Lv.{nextEntry.level}
                  </p>
                  <p className="mt-0.5 font-mono-num text-sm font-black text-[#F5C451]">
                    {coinsRemaining.toLocaleString()}
                  </p>
                  <p className="text-[9px] text-[#9B8FC0]">Coins gifting remaining</p>
                </div>

                <div className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold text-[#B8AED1]">
                      Lv.{nextEntry.level} Target
                    </p>
                    <p className="mt-0.5 font-mono-num text-sm font-black text-white truncate">
                      {nextEntry.requiredCoins.toLocaleString()}
                    </p>
                    <p className="text-[9px] text-[#9B8FC0]">
                      +{nextEntry.stepCoins.toLocaleString()} step
                    </p>
                  </div>
                  <div className="shrink-0">
                    <LevelBadge level={nextEntry.level} size="sm" showTierLabel={false} />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 5 Tier Badges Preview Strip (Changes Every 10 Levels) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#E8E1FA]">
                5 Evolution Tiers (Every 10 Levels)
              </p>
              <span className="text-[10px] text-[#9B8FC0]">Tap tier to filter</span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setTierFilter('all')}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                  tierFilter === 'all'
                    ? 'bg-[#F5C451] text-[#140D04] border-[#F5C451]'
                    : 'bg-white/[0.04] border-white/10 text-[#C8BEE3] hover:text-white'
                }`}
              >
                All (0–50)
              </button>

              {LEVEL_TIERS.map((tier) => {
                const active = tierFilter === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setTierFilter(tier.id)}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-bold whitespace-nowrap border flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                      active
                        ? `${tier.badgeBgClass} shadow-sm`
                        : 'bg-white/[0.04] border-white/10 text-[#C8BEE3] hover:text-white'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: tier.accentHex }}
                    />
                    <span>{tier.name}</span>
                    <span className="text-[10px] opacity-80 font-mono-num">
                      {tier.minLevel}–{tier.maxLevel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Complete Level 0 – 50 Table & Badge Gallery */}
          <div className="rounded-2xl border border-white/10 bg-[#0D0918] overflow-hidden">
            <div className="px-3.5 py-2.5 bg-white/[0.04] border-b border-white/8 flex items-center justify-between text-[11px] font-bold text-[#9B8FC0]">
              <span>Badge &amp; Level</span>
              <span>Coins Gifting Required</span>
            </div>

            <div className="divide-y divide-white/6">
              {filteredEntries.map((entry) => {
                const isCurrent = entry.level === currentEntry.level;
                const isUnlocked = entry.level <= currentEntry.level;
                const isNext = nextEntry?.level === entry.level;
                const leftCoins = Math.max(0, entry.requiredCoins - progress.giftedCoins);
                const isTierChange =
                  entry.level === 0 ||
                  entry.level === 10 ||
                  entry.level === 20 ||
                  entry.level === 30 ||
                  entry.level === 40 ||
                  entry.level === 50;

                return (
                  <div
                    key={entry.level}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                      isCurrent
                        ? 'bg-[#F5C451]/10'
                        : isNext
                        ? 'bg-[#9B5CFF]/10'
                        : 'hover:bg-white/[0.025]'
                    }`}
                  >
                    {/* Left: Evolving Level Badge + Name */}
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="shrink-0">
                        <LevelBadge level={entry.level} size="sm" showTierLabel={false} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="font-mono-num text-sm font-extrabold text-white">
                            Lv.{entry.level}
                          </span>
                          <span
                            className={`text-[10px] font-bold uppercase tracking-wide ${entry.tier.textColor}`}
                          >
                            {entry.tier.name}
                          </span>
                          {isCurrent && (
                            <span className="px-1.5 py-0.5 rounded bg-[#F5C451] text-[#140D04] text-[9px] font-black uppercase">
                              Current
                            </span>
                          )}
                          {isNext && (
                            <span className="px-1.5 py-0.5 rounded bg-[#9B5CFF]/30 border border-[#C084FC]/50 text-[#E9D5FF] text-[9px] font-extrabold uppercase">
                              Next
                            </span>
                          )}
                          {!isCurrent && !isNext && isTierChange && (
                            <span className="px-1.5 py-0.5 rounded bg-white/8 text-[9px] font-semibold text-[#C8BEE3]">
                              {entry.level === 50
                                ? 'Supreme Max'
                                : entry.level === 0
                                ? 'Starter'
                                : 'New Tier'}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-[#9B8FC0] font-mono-num truncate">
                          {entry.level === 0
                            ? 'Starting Profile Level'
                            : `+${formatCompactNumber(entry.stepCoins)} from Lv.${entry.level - 1}`}
                        </p>
                      </div>
                    </div>

                    {/* Right: Exact Coins Gifting Value + Unlock Status */}
                    <div className="text-right shrink-0">
                      <p className="font-mono-num text-xs sm:text-sm font-extrabold text-white flex items-center justify-end gap-1">
                        <Coins className="w-3 h-3 text-[#F5C451] shrink-0" />
                        <span>{entry.requiredCoins.toLocaleString()}</span>
                      </p>
                      <p className="mt-0.5 text-[10px] font-semibold flex items-center justify-end gap-1">
                        {isUnlocked ? (
                          <span className="text-emerald-400 inline-flex items-center gap-0.5">
                            <Check className="w-3 h-3" />
                            {isCurrent ? 'Active' : 'Unlocked'}
                          </span>
                        ) : (
                          <span className="text-[#9B8FC0] inline-flex items-center gap-0.5 font-mono-num">
                            <Lock className="w-2.5 h-2.5" />
                            {formatCompactNumber(leftCoins)} left
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
