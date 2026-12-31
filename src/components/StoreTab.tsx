import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  Check,
  Coins,
  Crown,
  Diamond,
  Gift,
  Sparkles,
  Tag,
  Trophy,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { STORE_ACHIEVEMENTS } from '../data/angelCatalog';
import { AngelAvatar } from './AngelAvatar';
import { GiftBurstOverlay, GiftThumbnail } from './GiftEffects';
import { CoinSellerPortalModal } from './CoinSellerPortalModal';
import type { StoreGiftItem } from '../types/angel';

type StoreSection = 'frames' | 'gifts' | 'tags' | 'achievements';

export const StoreTab: React.FC = () => {
  const {
    currentUser,
    privateUser,
    myCoinSellerAgency,
    reels,
    storeFrames,
    storeGifts,
    storeTags,
    purchaseFrame,
    purchaseTag,
    purchaseGift,
    claimAchievement,
  } = useAngelLive();

  const [section, setSection] = useState<StoreSection>('frames');
  const [coinSellerOpen, setCoinSellerOpen] = useState(false);
  const [previewGift, setPreviewGift] = useState<{
    gift: StoreGiftItem;
    senderName: string;
    replayKey: string;
  } | null>(null);
  const previewTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) {
        window.clearTimeout(previewTimerRef.current);
      }
    };
  }, []);

  const myReelsCount = reels.filter((r) => r.authorId === currentUser.uid).length;

  const getAchievementProgress = (
    metric: (typeof STORE_ACHIEVEMENTS)[number]['metricKey']
  ): number => {
    switch (metric) {
      case 'level':
        return currentUser.level;
      case 'following':
        return currentUser.followingIds.length;
      case 'agency':
        return currentUser.agencyId ? 1 : 0;
      case 'cp':
        return currentUser.cpPartnerId ? 1 : 0;
      case 'reels':
        return myReelsCount;
      case 'gifts':
        return privateUser.ownedGifts.length;
      default:
        return 0;
    }
  };

  const triggerPreview = (gift: StoreGiftItem) => {
    if (previewTimerRef.current) {
      window.clearTimeout(previewTimerRef.current);
    }
    setPreviewGift({
      gift,
      senderName: currentUser.displayName,
      replayKey: `store_${gift.id}_${Date.now()}`,
    });
    const durSec = gift.animationUrl
      ? Math.max(1, Math.min(10, Number(gift.animationDurationSec ?? 5)))
      : 3;
    previewTimerRef.current = window.setTimeout(() => {
      setPreviewGift(null);
      previewTimerRef.current = null;
    }, durSec * 1000);
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-10">
      <GiftBurstOverlay activeGift={previewGift} />

      {/* Royal Store Header & Wallet Strip */}
      <section className="rounded-3xl bg-gradient-to-br from-[#231542] via-[#161028] to-[#1D1230] border border-[#F5C451]/25 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#F5C451]">
              Angel Live Boutique · VIP Tier {currentUser.vipLevel}
            </p>
            <h1 className="font-display text-2xl font-bold text-white mt-0.5">
              VIP Frames, Custom Gifts, Tags &amp; Achievements
            </h1>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="px-4 py-2.5 rounded-2xl bg-[#0D0918]/90 border border-[#F5C451]/30 flex items-center gap-2.5">
              <Coins className="w-5 h-5 text-[#F5C451]" />
              <div>
                <p className="text-[10px] text-[#9B8FC0]">Gold Coins</p>
                <p className="font-mono-num text-sm font-bold text-[#F5C451]">
                  {privateUser.coins.toLocaleString()}
                </p>
              </div>
            </div>
            <div className="px-4 py-2.5 rounded-2xl bg-[#0D0918]/90 border border-[#9B5CFF]/35 flex items-center gap-2.5">
              <Diamond className="w-5 h-5 text-[#C084FC]" />
              <div>
                <p className="text-[10px] text-[#9B8FC0]">Diamonds</p>
                <p className="font-mono-num text-sm font-bold text-[#E5D4FF]">
                  {privateUser.diamonds.toLocaleString()}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/8">
          <p className="text-xs text-[#9B8FC0]">
            All balances are synced directly to your Firebase Wallet. Top up safely through
            Verified Coin Sellers or unlock VIP frames, gifts, and tags.
          </p>
          <button
            type="button"
            onClick={() => setCoinSellerOpen(true)}
            className="min-h-[38px] px-4 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Coins className="w-3.5 h-3.5" />
            {myCoinSellerAgency ? 'Open Coin Seller Portal' : 'Buy Coins / Coin Sellers'}
          </button>
        </div>
      </section>

      {/* Store Section Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1.5 rounded-2xl bg-[#151024] border border-white/10">
        {(
          [
            { id: 'frames', label: 'VIP Frames', icon: Crown },
            { id: 'gifts', label: 'Custom Gifts', icon: Gift },
            { id: 'tags', label: 'VIP Tags', icon: Tag },
            { id: 'achievements', label: 'Achievements', icon: Trophy },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              section === id
                ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] shadow-md'
                : 'text-[#B8AED1] hover:text-white hover:bg-white/5'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* SECTION 1: VIP FRAMES */}
      {section === 'frames' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {storeFrames.map((frame, i) => {
            const owned = privateUser.ownedFrames.includes(frame.id);
            const equipped = currentUser.activeFrameId === frame.id;
            return (
              <motion.div
                key={frame.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                whileHover={{ y: -4 }}
                className="rounded-3xl bg-[#151024] border border-white/10 hover:border-[#F5C451]/45 p-5 flex flex-col items-center text-center justify-between gap-4"
              >
                <div className="pt-4 pb-2">
                  <AngelAvatar
                    src={currentUser.avatarUrl}
                    name={currentUser.displayName}
                    size="lg"
                    frameId={frame.id}
                    showFeathers
                    showCrown={frame.vipRequired >= 3}
                  />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-base font-bold text-white">{frame.name}</h3>
                  <p className="text-xs text-[#9B8FC0] leading-relaxed">{frame.subtitle}</p>
                  <p className="text-xs font-mono-num text-[#F5C451] pt-1">
                    {frame.price === 0 ? 'Starter Included' : `${frame.price.toLocaleString()} Coins`} · VIP {frame.vipRequired}+
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void purchaseFrame(frame.id, frame.price)}
                  className={`w-full min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    equipped
                      ? 'bg-[#9B5CFF]/25 border border-[#9B5CFF]/50 text-[#E5D4FF]'
                      : owned
                      ? 'bg-white/10 hover:bg-white/15 text-white'
                      : 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] hover:brightness-110'
                  }`}
                >
                  {equipped ? (
                    <>
                      <Check className="w-4 h-4" />
                      Equipped
                    </>
                  ) : owned ? (
                    'Equip Frame'
                  ) : (
                    `Unlock · ${frame.price.toLocaleString()}`
                  )}
                </button>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* SECTION 2: CUSTOM GIFTS */}
      {section === 'gifts' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {storeGifts.map((gift, i) => {
            const owned = privateUser.ownedGifts.includes(gift.id);
            return (
              <motion.div
                key={gift.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                whileHover={{ y: -4 }}
                className="rounded-3xl bg-[#151024] border border-white/10 hover:border-[#F5C451]/45 p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  <motion.div
                    animate={{ scale: [1, 1.06, 1] }}
                    transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
                    className="shrink-0"
                  >
                    <GiftThumbnail gift={gift} sizeClass="w-16 h-16" iconClass="w-8 h-8" />
                  </motion.div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-white">{gift.name}</h3>
                    <p className="text-xs text-[#9B8FC0] mt-0.5 leading-relaxed">{gift.subtitle}</p>
                    <p className="font-mono-num text-xs text-[#F5C451] mt-2">
                      {gift.price.toLocaleString()} Coins · +{gift.charmValue.toLocaleString()} Charm
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => triggerPreview(gift)}
                    className="min-h-[42px] rounded-xl bg-white/6 hover:bg-white/12 text-xs font-semibold text-[#E0D7F7] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#C084FC]" />
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => void purchaseGift(gift.id, gift.price)}
                    className="min-h-[42px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-xs font-bold hover:brightness-110 cursor-pointer"
                  >
                    {owned ? 'Buy Another' : 'Add to Bag'}
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* SECTION 3: VIP TAGS */}
      {section === 'tags' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {storeTags.map((tag, i) => {
            const owned = privateUser.ownedTags.includes(tag.id);
            const equipped = currentUser.activeTagId === tag.id;
            return (
              <motion.div
                key={tag.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                whileHover={{ y: -4 }}
                className="rounded-3xl bg-[#151024] border border-white/10 hover:border-[#F5C451]/45 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3 text-center">
                  <div className="py-5 px-3 rounded-2xl bg-[#0D0918] border border-white/6 flex items-center justify-center">
                    <span
                      style={{ color: tag.textColor }}
                      className={`px-4 py-1.5 rounded-xl bg-gradient-to-r ${tag.gradient} animate-gold-shimmer font-display text-xs font-bold tracking-wide shadow-md`}
                    >
                      {tag.name}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-display text-base font-bold text-white">{tag.name}</h3>
                    <p className="text-xs text-[#9B8FC0] mt-0.5">{tag.subtitle}</p>
                    <p className="font-mono-num text-xs text-[#F5C451] mt-1.5">
                      {tag.price === 0 ? 'Starter Tag' : `${tag.price.toLocaleString()} Coins`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void purchaseTag(tag.id, tag.price)}
                  className={`w-full min-h-[42px] rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    equipped
                      ? 'bg-[#9B5CFF]/25 border border-[#9B5CFF]/50 text-[#E5D4FF]'
                      : owned
                      ? 'bg-white/10 hover:bg-white/15 text-white'
                      : 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                  }`}
                >
                  {equipped ? 'Active on Profile' : owned ? 'Equip Tag' : `Buy · ${tag.price.toLocaleString()}`}
                </button>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* SECTION 4: ACHIEVEMENTS */}
      {section === 'achievements' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {STORE_ACHIEVEMENTS.map((ach, i) => {
            const currentVal = getAchievementProgress(ach.metricKey);
            const pct = Math.min(100, Math.round((currentVal / ach.targetCount) * 100));
            const unlocked = currentVal >= ach.targetCount;
            const claimed = privateUser.claimedAchievements.includes(ach.id);

            return (
              <motion.div
                key={ach.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className="rounded-3xl bg-[#151024] border border-white/10 p-5 flex items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                      claimed
                        ? 'bg-[#9B5CFF]/20 text-[#C084FC] border border-[#9B5CFF]/40'
                        : unlocked
                        ? 'bg-[#F5C451]/20 text-[#F5C451] border border-[#F5C451]/45'
                        : 'bg-white/5 text-[#7E72A3] border border-white/10'
                    }`}
                  >
                    <Award className="w-6 h-6" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <h3 className="text-sm font-bold text-white">{ach.title}</h3>
                    <p className="text-xs text-[#9B8FC0]">{ach.description}</p>
                    <div className="flex items-center gap-2 text-[11px] font-mono-num text-[#F5C451]">
                      <span>Reward: +{ach.rewardCoins} Coins</span>
                      <span>·</span>
                      <span>Badge: {ach.badgeLabel}</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/8 overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className="h-full bg-gradient-to-r from-[#9B5CFF] to-[#F5C451] transition-all"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!unlocked || claimed}
                  onClick={() => void claimAchievement(ach.id, ach.rewardCoins, ach.badgeLabel)}
                  className={`min-h-[42px] px-4 rounded-xl text-xs font-bold shrink-0 transition-all ${
                    claimed
                      ? 'bg-white/6 text-[#9B8FC0] cursor-default'
                      : unlocked
                      ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] hover:brightness-110 cursor-pointer'
                      : 'bg-white/5 text-[#6F6394] cursor-not-allowed'
                  }`}
                >
                  {claimed ? 'Claimed' : unlocked ? 'Claim' : `${currentVal}/${ach.targetCount}`}
                </button>
              </motion.div>
            );
          })}
        </div>
      )}

      <CoinSellerPortalModal
        open={coinSellerOpen}
        onClose={() => setCoinSellerOpen(false)}
      />
    </div>
  );
};
