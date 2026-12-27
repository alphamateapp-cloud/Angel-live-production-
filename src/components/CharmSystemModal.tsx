import React from 'react';
import {
  Gift,
  Heart,
  Radio,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { formatCompactNumber } from '../data/angelCatalog';
import {
  CHARM_LEVEL_CHART,
  CHARM_TIERS,
  getCharmProgress,
} from '../data/vipCharmSystem';
import type { PublicProfile } from '../types/angel';

interface CharmSystemModalProps {
  open: boolean;
  onClose: () => void;
  profile: PublicProfile;
}

const CHARM_SOURCES = [
  {
    icon: Gift,
    title: 'Receive Gifts in Live, Party & Videos',
    detail: 'Every gift sent to you adds its full Charm Value directly to your Charm Level.',
    accent: 'text-[#F5C451]',
  },
  {
    icon: UserPlus,
    title: 'Gain New Followers',
    detail: 'Growing your fanbase boosts your creator Charm & popularity across Angel Live.',
    accent: 'text-[#C084FC]',
  },
  {
    icon: Heart,
    title: 'Video Likes & Engagement',
    detail: 'Likes on your short videos steadily raise your Charm rank and star presence.',
    accent: 'text-rose-300',
  },
  {
    icon: Radio,
    title: 'Active Live & Party Hosting',
    detail: 'Hosting Solo Live, 1v1 PK Battles, and Party Stages attracts royal gifts & charm.',
    accent: 'text-emerald-300',
  },
];

export const CharmSystemModal: React.FC<CharmSystemModalProps> = ({
  open,
  onClose,
  profile,
}) => {
  if (!open) return null;

  const progress = getCharmProgress(profile.charmPoints || 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#120C22] border border-rose-400/35 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 bg-gradient-to-r from-[#28102A] via-[#1E1033] to-[#28102A] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              style={{ background: progress.currentEntry.tier.gradient }}
              className="w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 shadow-[0_0_18px_rgba(244,63,94,0.4)]"
            >
              <Sparkles className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-base sm:text-lg font-bold text-white truncate">
                Charm Level System (Lv.0–50)
              </h3>
              <p className="text-[11px] text-[#D7CEF0] truncate">
                Host Star Popularity &amp; Creator Appeal Rank
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Charm modal"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#D7CEF0] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Current Charm Summary */}
          <div className="rounded-2xl bg-[#0C0817] border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] text-[#9B8FC0]">Current Charm Rank</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="font-display text-xl font-extrabold text-white font-mono-num">
                    Charm Lv.{progress.currentEntry.level}
                  </span>
                  <span
                    style={{
                      background: progress.currentEntry.tier.gradient,
                    }}
                    className="px-2 py-0.5 rounded-md text-[10px] font-extrabold text-white"
                  >
                    {progress.currentEntry.tier.name}
                  </span>
                </div>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-[#9B8FC0]">Total Charm</p>
                <p className="font-mono-num text-lg font-extrabold text-[#F5C451]">
                  {formatCompactNumber(progress.charmPoints)}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  style={{
                    width: `${progress.isMax ? 100 : Math.max(progress.percent, progress.charmPoints > 0 ? 5 : 0)}%`,
                    background: progress.currentEntry.tier.gradient,
                  }}
                  className="h-full rounded-full transition-all duration-300"
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#B8AED1] font-mono-num">
                <span>{progress.percent}%</span>
                <span>
                  {progress.isMax
                    ? 'MAX CHARM LV.50 REACHED'
                    : `${progress.charmRemaining.toLocaleString()} Charm to Lv.${progress.nextEntry?.level}`}
                </span>
              </div>
            </div>
          </div>

          {/* How Charm Increases */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold text-[#F5C451]">
              How Charm Increases (Charm Kaise Badhta Hai)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CHARM_SOURCES.map(({ icon: Icon, title, detail, accent }) => (
                <div
                  key={title}
                  className="rounded-xl bg-white/[0.04] border border-white/8 p-3 space-y-1"
                >
                  <div className={`flex items-center gap-1.5 text-xs font-bold ${accent}`}>
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{title}</span>
                  </div>
                  <p className="text-[11px] text-[#B8AED1] leading-relaxed">{detail}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 5 Charm Tiers Overview */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-white">5 Charm Prestige Tiers</h4>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {CHARM_TIERS.map((tier) => (
                <div
                  key={tier.name}
                  style={{ borderColor: `${tier.borderHex}55` }}
                  className="rounded-xl bg-[#0C0817] border p-2.5 text-center space-y-1"
                >
                  <span
                    style={{ background: tier.gradient }}
                    className="inline-block w-full h-1.5 rounded-full"
                  />
                  <p className="text-[11px] font-bold text-white truncate">{tier.name}</p>
                  <p className="text-[10px] font-mono-num text-[#9B8FC0]">
                    Lv.{tier.minLevel}–{tier.maxLevel}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Charm Level Chart */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-white">Charm Level Milestones (Lv.1–50)</h4>
            <div className="max-h-64 overflow-y-auto rounded-2xl bg-[#0C0817] border border-white/10 divide-y divide-white/6">
              {CHARM_LEVEL_CHART.slice(1).map((entry) => {
                const reached = progress.currentEntry.level >= entry.level;
                const isNext = progress.nextEntry?.level === entry.level;
                return (
                  <div
                    key={entry.level}
                    className={`px-3.5 py-2 flex items-center justify-between text-xs ${
                      isNext
                        ? 'bg-[#F5C451]/10'
                        : reached
                        ? 'bg-emerald-500/[0.06]'
                        : ''
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        style={{ background: entry.tier.gradient }}
                        className="px-2 py-0.5 rounded-md text-[10px] font-mono-num font-extrabold text-white"
                      >
                        Lv.{entry.level}
                      </span>
                      <span className="text-[#D7CEF0] font-medium">{entry.tier.name}</span>
                    </div>
                    <span
                      className={`font-mono-num font-bold ${
                        reached ? 'text-emerald-300' : 'text-[#F5C451]'
                      }`}
                    >
                      {entry.requiredCharm.toLocaleString()} Charm
                    </span>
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
