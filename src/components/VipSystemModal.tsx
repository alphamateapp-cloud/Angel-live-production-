import React, { useState } from 'react';
import {
  Check,
  Crown,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getEffectiveSuperVipLevel,
  getEffectiveVipLevel,
  MAX_SUPER_VIP_LEVEL,
  MAX_VIP_LEVEL,
  SUPER_VIP_TIERS,
  SVIP_UNLOCK_LEVEL_STEP,
  VIP_TIERS,
  VIP_UNLOCK_LEVEL_STEP,
  hasEffectiveBlueTick,
  type VipTierConfig,
} from '../data/vipCharmSystem';
import { AngelAvatar } from './AngelAvatar';
import { VipRibbonBadge } from './VerificationBadges';
import type { PublicProfile } from '../types/angel';

interface VipSystemModalProps {
  open: boolean;
  onClose: () => void;
  profile: PublicProfile;
  isOwnProfile: boolean;
  onEquipFrame?: (frameId: string) => Promise<void>;
}

export const VipSystemModal: React.FC<VipSystemModalProps> = ({
  open,
  onClose,
  profile,
  isOwnProfile,
  onEquipFrame,
}) => {
  const [tab, setTab] = useState<'vip' | 'svip'>('vip');
  const [previewEntryTier, setPreviewEntryTier] = useState<VipTierConfig | null>(null);
  const [equippingId, setEquippingId] = useState<string | null>(null);

  if (!open) return null;

  const userLevel = Math.max(0, Math.floor(profile.level || 0));
  const effectiveVip = getEffectiveVipLevel(profile);
  const effectiveSvip = getEffectiveSuperVipLevel(profile);
  const showBlueTick = hasEffectiveBlueTick(profile);

  const nextVipTier =
    effectiveVip < MAX_VIP_LEVEL ? VIP_TIERS.find((t) => t.level === effectiveVip + 1) : null;
  const nextSvipTier =
    effectiveSvip < MAX_SUPER_VIP_LEVEL
      ? SUPER_VIP_TIERS.find((t) => t.level === effectiveSvip + 1)
      : null;

  const activeList = tab === 'vip' ? VIP_TIERS : SUPER_VIP_TIERS;

  const handleEquip = async (frameId: string) => {
    if (!isOwnProfile || !onEquipFrame) return;
    const nextId = profile.activeFrameId === frameId ? '' : frameId;
    setEquippingId(frameId);
    try {
      await onEquipFrame(nextId);
    } finally {
      setEquippingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#120C22] border border-[#F5C451]/35 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 bg-gradient-to-r from-[#1D1236] via-[#241645] to-[#1D1236] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#D99B26] to-[#F5C451] text-[#140D04] flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(245,196,81,0.35)]">
              <Crown className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-base sm:text-lg font-bold text-white truncate">
                VIP (1–12) &amp; Super VIP (1–6)
              </h3>
              <p className="text-[11px] text-[#C8BEE3] truncate">
                1 VIP unlocks every {VIP_UNLOCK_LEVEL_STEP} levels · 1 Super VIP every{' '}
                {SVIP_UNLOCK_LEVEL_STEP} levels
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close VIP modal"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#D7CEF0] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Current Status Summary */}
          <div className="rounded-2xl bg-[#0C0817] border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <AngelAvatar
                src={profile.avatarUrl}
                name={profile.displayName || 'Angel'}
                size="md"
                frameId={profile.activeFrameId}
                showBlueTick={showBlueTick}
              />
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-bold text-white truncate">
                  {profile.displayName} · <span className="text-[#F5C451] font-mono-num">Lv.{userLevel}</span>
                </p>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {effectiveVip > 0 ? (
                    <VipRibbonBadge vipLevel={effectiveVip} size="sm" />
                  ) : (
                    <span className="text-[11px] text-[#9B8FC0]">VIP 0 (Reach Lv.4 for VIP 1)</span>
                  )}
                  {effectiveSvip > 0 && (
                    <VipRibbonBadge superVipLevel={effectiveSvip} size="sm" />
                  )}
                </div>
              </div>
            </div>

            <div className="text-left sm:text-right text-[11px] text-[#B8AED1] space-y-0.5 shrink-0 font-mono-num">
              <p>
                Next VIP:{' '}
                <span className="text-[#F5C451] font-bold">
                  {nextVipTier ? `${nextVipTier.code} at Lv.${nextVipTier.requiredLevel}` : 'MAX VIP 12'}
                </span>
              </p>
              <p>
                Next Super VIP:{' '}
                <span className="text-[#E879F9] font-bold">
                  {nextSvipTier
                    ? `${nextSvipTier.code} at Lv.${nextSvipTier.requiredLevel}`
                    : 'MAX SVIP 6'}
                </span>
              </p>
            </div>
          </div>

          {/* Interactive Entry Ribbon Preview */}
          {previewEntryTier && (
            <div
              style={{
                background: previewEntryTier.ribbonGradient,
                borderColor: previewEntryTier.borderHex,
                boxShadow: `0 8px 28px ${previewEntryTier.glowRgba}`,
              }}
              className="rounded-2xl border p-3 flex items-center justify-between gap-3 relative overflow-hidden"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent"
              />
              <div className="flex items-center gap-2.5 min-w-0 relative z-10">
                <AngelAvatar
                  src={profile.avatarUrl}
                  name={profile.displayName || 'Angel'}
                  size="sm"
                  frameId={previewEntryTier.frameId}
                  showBlueTick={showBlueTick}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      style={{ color: previewEntryTier.textColor }}
                      className="text-xs font-extrabold truncate"
                    >
                      {profile.displayName}
                    </span>
                    <VipRibbonBadge tierOverride={previewEntryTier} size="xs" />
                  </div>
                  <p
                    style={{ color: previewEntryTier.textColor }}
                    className="text-[11px] opacity-90 truncate"
                  >
                    {previewEntryTier.entryTagline}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewEntryTier(null)}
                className="relative z-10 px-2 py-1 rounded-lg bg-black/35 text-white text-[10px] font-bold cursor-pointer shrink-0"
              >
                Hide
              </button>
            </div>
          )}

          {/* Segmented Tabs: VIP 1-12 vs Super VIP 1-6 */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#0C0817] border border-white/10">
            <button
              type="button"
              onClick={() => setTab('vip')}
              className={`min-h-[42px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                tab === 'vip'
                  ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                  : 'text-[#B8AED1] hover:text-white'
              }`}
            >
              <Crown className="w-4 h-4" />
              VIP 1–12 ({effectiveVip}/12)
            </button>
            <button
              type="button"
              onClick={() => setTab('svip')}
              className={`min-h-[42px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                tab === 'svip'
                  ? 'bg-gradient-to-r from-[#9333EA] via-[#EC4899] to-[#F5C451] text-white'
                  : 'text-[#B8AED1] hover:text-white'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              Super VIP 1–6 ({effectiveSvip}/6)
            </button>
          </div>

          {/* Grid of VIP 1-12 or Super VIP 1-6 Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {activeList.map((tier) => {
              const unlocked =
                tier.kind === 'vip'
                  ? effectiveVip >= tier.level
                  : effectiveSvip >= tier.level;
              const isEquipped = profile.activeFrameId === tier.frameId;

              return (
                <div
                  key={tier.frameId}
                  style={{
                    borderColor: isEquipped
                      ? tier.borderHex
                      : unlocked
                      ? 'rgba(255,255,255,0.14)'
                      : 'rgba(255,255,255,0.07)',
                  }}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-3.5 transition ${
                    unlocked ? 'bg-[#17102B]' : 'bg-[#0E0A1B]/85 opacity-80'
                  }`}
                >
                  {/* Top Row: DP in VIP/SVIP Frame + Ribbon Badge */}
                  <div className="flex items-center gap-3.5">
                    <AngelAvatar
                      src={profile.avatarUrl}
                      name={profile.displayName || 'Angel'}
                      size="md"
                      frameId={tier.frameId}
                      showBlueTick={showBlueTick}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <VipRibbonBadge tierOverride={tier} size="sm" />
                        <span className="text-[10px] font-mono-num text-[#9B8FC0] shrink-0">
                          Lv.{tier.requiredLevel}+
                        </span>
                      </div>
                      <p className="text-xs font-bold text-white truncate">{tier.name}</p>
                      <p className="text-[10px] text-[#B8AED1] line-clamp-1">
                        Frame + Special Entry Ribbon
                      </p>
                    </div>
                  </div>

                  {/* Action Row */}
                  <div className="flex items-center gap-2 pt-1 border-t border-white/8">
                    <button
                      type="button"
                      onClick={() => setPreviewEntryTier(tier)}
                      className="min-h-[36px] px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-[#E5DDF7] cursor-pointer whitespace-nowrap"
                    >
                      Entry Preview
                    </button>

                    {isOwnProfile && onEquipFrame ? (
                      unlocked ? (
                        <button
                          type="button"
                          disabled={equippingId === tier.frameId}
                          onClick={() => void handleEquip(tier.frameId)}
                          className={`flex-1 min-h-[36px] px-3 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-60 ${
                            isEquipped
                              ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                              : 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] hover:brightness-110'
                          }`}
                        >
                          {isEquipped ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              Equipped (Tap to Remove)
                            </>
                          ) : equippingId === tier.frameId ? (
                            'Applying...'
                          ) : (
                            'Wear Frame on DP'
                          )}
                        </button>
                      ) : (
                        <div className="flex-1 min-h-[36px] px-3 rounded-xl bg-white/[0.04] border border-white/8 text-[11px] font-semibold text-[#8C7FB5] flex items-center justify-center gap-1">
                          <Lock className="w-3 h-3" />
                          Unlock at Lv.{tier.requiredLevel}
                        </div>
                      )
                    ) : (
                      <div className="flex-1 min-h-[36px] px-3 rounded-xl bg-white/[0.04] text-[11px] font-semibold text-[#B8AED1] flex items-center justify-center">
                        {unlocked ? 'Unlocked' : `Lv.${tier.requiredLevel} Required`}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
