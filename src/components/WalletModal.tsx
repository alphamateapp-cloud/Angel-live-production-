import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  CheckCircle2,
  Clock,
  Coins,
  Diamond,
  FileBadge,
  Smartphone,
  Snowflake,
  Wallet,
  X,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import {
  COIN_PRICE_PKR_PER_COIN,
  MIN_WITHDRAWAL_DIAMONDS,
  WALLET_COIN_PACKAGES,
} from '../data/angelCatalog';
import { KycVerificationModal } from './KycVerificationModal';
import type { WithdrawalMethod } from '../types/angel';

interface WalletModalProps {
  open: boolean;
  initialTab?: 'gifting' | 'earning';
  onClose: () => void;
}

const PAYMENT_METHODS: {
  id: WithdrawalMethod;
  label: string;
  sub: string;
  accent: string;
}[] = [
  {
    id: 'easypaisa',
    label: 'EasyPaisa',
    sub: 'Instant Mobile Wallet',
    accent: 'border-emerald-500/50 bg-emerald-500/12 text-emerald-300',
  },
  {
    id: 'jazzcash',
    label: 'JazzCash',
    sub: 'Mobile Account',
    accent: 'border-rose-500/50 bg-rose-500/12 text-rose-300',
  },
  {
    id: 'bank',
    label: 'Bank',
    sub: 'IBAN / Bank Account',
    accent: 'border-sky-500/50 bg-sky-500/12 text-sky-300',
  },
];

export const WalletModal: React.FC<WalletModalProps> = ({
  open,
  initialTab = 'gifting',
  onClose,
}) => {
  const {
    currentUser,
    privateUser,
    isSuperAdmin,
    appSettings,
    giftEarnings,
    withdrawals,
    buyCoinPackage,
    exchangeDiamondsToCoins,
    requestDiamondWithdrawal,
  } = useAngelLive();

  const [activeTab, setActiveTab] = useState<'gifting' | 'earning'>(initialTab);
  const [kycOpen, setKycOpen] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setComingSoonNotice(false);
    }
  }, [open, initialTab]);

  // Coin Purchase Display State (In-App Purchase is Coming Soon; coins are credited by Admin)
  const [selectedPackId, setSelectedPackId] = useState<string>(WALLET_COIN_PACKAGES[3].id); // Default 100k = PKR 5,000
  const [comingSoonNotice, setComingSoonNotice] = useState(false);

  // Earning Wallet Sub-mode: Exchange (1:1) vs Withdraw (EasyPaisa / JazzCash / Bank)
  const [earningAction, setEarningAction] = useState<'exchange' | 'withdraw'>('exchange');
  const [exchangeInput, setExchangeInput] = useState('');
  const [exchanging, setExchanging] = useState(false);

  // Withdrawal Form State
  const [withdrawMethod, setWithdrawMethod] = useState<WithdrawalMethod>('easypaisa');
  const [withdrawDiamondsInput, setWithdrawDiamondsInput] = useState('');
  const [accountTitle, setAccountTitle] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [bankName, setBankName] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  if (!open) return null;

  const isWalletFrozen = Boolean((currentUser.walletFrozen || privateUser.walletFrozen) && !isSuperAdmin);
  const pkrPer100k = appSettings.coinPricePkrPer100k || 5000;
  const pkrPerCoin = pkrPer100k > 0 ? pkrPer100k / 100000 : COIN_PRICE_PKR_PER_COIN;
  const hostSharePct = appSettings.hostGiftSharePercent || 60;
  const appFeePct = Math.max(0, 100 - hostSharePct);
  const minWithdrawalDiamonds = appSettings.minWithdrawalDiamonds || MIN_WITHDRAWAL_DIAMONDS;
  const needsKycForWithdraw = Boolean(
    appSettings.requireKycForWithdrawal && currentUser.kycStatus !== 'verified' && !isSuperAdmin
  );

  const selectedPack =
    WALLET_COIN_PACKAGES.find((p) => p.id === selectedPackId) || WALLET_COIN_PACKAGES[3];
  const selectedPackDynamicPkr = Math.round(selectedPack.coins * pkrPerCoin);

  const diamondsPkrValue = Math.round(privateUser.diamonds * pkrPerCoin);
  const parsedExchange = Math.max(0, Math.floor(Number(exchangeInput) || 0));
  const parsedWithdrawDiamonds = Math.max(0, Math.floor(Number(withdrawDiamondsInput) || 0));
  const withdrawPkrPreview = Math.round(parsedWithdrawDiamonds * pkrPerCoin);

  const handleConfirmBuyCoins = async () => {
    if (isWalletFrozen) return;
    setComingSoonNotice(true);
    await buyCoinPackage(selectedPack.coins, selectedPackDynamicPkr, 'easypaisa');
  };

  const handleExchangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (exchanging) return;
    setExchanging(true);
    try {
      const ok = await exchangeDiamondsToCoins(parsedExchange);
      if (ok) setExchangeInput('');
    } finally {
      setExchanging(false);
    }
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (withdrawing) return;
    setWithdrawing(true);
    try {
      const ok = await requestDiamondWithdrawal({
        method: withdrawMethod,
        diamonds: parsedWithdrawDiamonds,
        accountTitle,
        accountNumber,
        bankName,
      });
      if (ok) {
        setWithdrawDiamondsInput('');
        setAccountTitle('');
        setAccountNumber('');
        setBankName('');
      }
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#110C1F] border border-white/10 overflow-hidden"
      >
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#F5C451]/15 flex items-center justify-center">
              <Wallet className="w-5 h-5 text-[#F5C451]" />
            </span>
            <div>
              <h3 className="font-display text-base font-bold text-white">Angel Wallet</h3>
              <p className="text-[11px] text-[#9B8FC0]">
                Gifting Wallet (Coins) &amp; Earning Wallet (Diamonds)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallet"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#B8AED1] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Dual Balance Overview + Tab Switcher */}
        <div className="px-5 pt-4 pb-3 border-b border-white/8 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('gifting')}
              className={`rounded-2xl p-3.5 text-left border transition-all cursor-pointer ${
                activeTab === 'gifting'
                  ? 'bg-gradient-to-br from-[#2B1D0A] via-[#1B132C] to-[#140E24] border-[#F5C451]/70'
                  : 'bg-[#17112B] border-white/8 hover:border-white/20'
              }`}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#F5C451]">
                <Coins className="w-3.5 h-3.5" />
                <span>Gifting Wallet</span>
              </div>
              <p className="mt-1.5 font-mono-num text-lg font-bold text-white">
                {privateUser.coins.toLocaleString()}
              </p>
              <p className="text-[10px] text-[#9B8FC0] mt-0.5">Coins · Admin Top-Up</p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('earning')}
              className={`rounded-2xl p-3.5 text-left border transition-all cursor-pointer ${
                activeTab === 'earning'
                  ? 'bg-gradient-to-br from-[#261445] via-[#1B132C] to-[#140E24] border-[#C084FC]/75'
                  : 'bg-[#17112B] border-white/8 hover:border-white/20'
              }`}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#C084FC]">
                <Diamond className="w-3.5 h-3.5" />
                <span>Earning Wallet</span>
              </div>
              <p className="mt-1.5 font-mono-num text-lg font-bold text-white">
                {privateUser.diamonds.toLocaleString()}
              </p>
              <p className="text-[10px] text-[#9B8FC0] mt-0.5 font-mono-num">
                ≈ PKR {diamondsPkrValue.toLocaleString()} · {hostSharePct}% Share
              </p>
            </button>
          </div>

          {isWalletFrozen && (
            <div className="rounded-xl bg-sky-500/12 border border-sky-400/40 px-3.5 py-2.5 flex items-center gap-2 text-xs text-sky-200">
              <Snowflake className="w-4 h-4 shrink-0 text-sky-300" />
              <span>Your wallet is currently frozen by Administration. Transactions are disabled.</span>
            </div>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'gifting' ? (
            <>
              {/* PKR Rate Banner */}
              <div className="rounded-2xl bg-[#18112B] border border-[#F5C451]/25 px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-[#F5C451]">Official PKR Coin Rate</p>
                  <p className="text-[11px] text-[#C8BEE3] mt-0.5">
                    100,000 Coins = PKR {pkrPer100k.toLocaleString()} · Use Coins for Live, PK &amp; Party Gifts
                  </p>
                </div>
                <Coins className="w-5 h-5 text-[#F5C451] shrink-0" />
              </div>

              {/* Coin Recharge Cards Grid */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#C8BEE3]">Select Coin Package</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {WALLET_COIN_PACKAGES.map((pack) => {
                    const selected = selectedPack.id === pack.id;
                    return (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() => setSelectedPackId(pack.id)}
                        className={`relative rounded-2xl p-3.5 text-left border transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#F5C451]/14 border-[#F5C451] shadow-[0_0_20px_rgba(245,196,81,0.16)]'
                            : 'bg-[#161028] border-white/8 hover:border-white/25'
                        }`}
                      >
                        {'badge' in pack && pack.badge && (
                          <span className="absolute -top-2 right-2.5 px-2 py-0.5 rounded-md bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[9px] font-extrabold">
                            {pack.badge}
                          </span>
                        )}
                        <div className="flex items-center gap-1.5">
                          <Coins className="w-4 h-4 text-[#F5C451] shrink-0" />
                          <span className="font-mono-num text-sm sm:text-base font-bold text-white">
                            {pack.coins.toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-2 font-mono-num text-xs font-bold text-[#F5C451]">
                          PKR {Math.round(pack.coins * pkrPerCoin).toLocaleString()}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Coming Soon Notice Banner */}
              {comingSoonNotice && (
                <div className="rounded-2xl bg-amber-500/12 border border-[#F5C451]/45 px-4 py-3 flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-[#F5C451] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold text-[#F5C451]">Coming Soon</p>
                    <p className="text-[11px] text-[#E5DDF7] mt-0.5 leading-relaxed">
                      In-app coin recharge is coming soon. Coins are currently credited directly by
                      Angel Live Administration.
                    </p>
                  </div>
                </div>
              )}

              {/* Buy Coins CTA (Coming Soon — No Free Coin Addition) */}
              <button
                type="button"
                disabled={isWalletFrozen}
                onClick={() => void handleConfirmBuyCoins()}
                className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm hover:brightness-110 disabled:opacity-60 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <span>
                  Buy Now · {selectedPack.coins.toLocaleString()} Coins (PKR{' '}
                  {selectedPackDynamicPkr.toLocaleString()})
                </span>
              </button>
            </>
          ) : (
            <>
              {/* Host Share / App Split Transparent Summary */}
              <div className="rounded-2xl bg-[#18112B] border border-[#C084FC]/30 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[#E9D5FF]">Agency &amp; Host Diamond Split</p>
                  <span className="font-mono-num text-[11px] font-bold text-[#F5C451]">
                    1 Diamond = 1 Coin
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="rounded-xl bg-[#0D0918] border border-emerald-500/25 px-3 py-2">
                    <p className="text-[10px] text-[#9B8FC0]">Your Host Share</p>
                    <p className="font-mono-num text-sm font-bold text-emerald-300">
                      {hostSharePct}% Diamonds
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0D0918] border border-white/8 px-3 py-2">
                    <p className="text-[10px] text-[#9B8FC0]">App Platform Fee</p>
                    <p className="font-mono-num text-sm font-bold text-[#B8AED1]">
                      {appFeePct}% Commission
                    </p>
                  </div>
                </div>
              </div>

              {/* Earning Wallet Action Switch: Exchange 1:1 vs Withdraw PKR */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#161028] border border-white/8">
                <button
                  type="button"
                  onClick={() => setEarningAction('exchange')}
                  className={`min-h-[40px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    earningAction === 'exchange'
                      ? 'bg-[#C084FC] text-[#140D04]'
                      : 'text-[#B8AED1] hover:text-white'
                  }`}
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  Exchange to Coins
                </button>
                <button
                  type="button"
                  onClick={() => setEarningAction('withdraw')}
                  className={`min-h-[40px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    earningAction === 'withdraw'
                      ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                      : 'text-[#B8AED1] hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  Withdraw Cash
                </button>
              </div>

              {earningAction === 'exchange' ? (
                <form onSubmit={handleExchangeSubmit} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-medium text-[#C8BEE3]">Diamonds to Exchange</label>
                      <span className="font-mono-num text-[#9B8FC0]">
                        Available: {privateUser.diamonds.toLocaleString()}
                      </span>
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, privateUser.diamonds)}
                      value={exchangeInput}
                      onChange={(e) => setExchangeInput(e.target.value)}
                      placeholder="Enter diamonds (1 Diamond = 1 Coin)"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-sm font-mono-num text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#C084FC]"
                    />
                  </div>

                  {/* Quick Percentage Chips */}
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { label: '25%', pct: 0.25 },
                      { label: '50%', pct: 0.5 },
                      { label: '75%', pct: 0.75 },
                      { label: 'Max', pct: 1 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setExchangeInput(
                            String(Math.floor(privateUser.diamonds * preset.pct))
                          )
                        }
                        className="min-h-[34px] rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-mono-num font-semibold text-[#E5D4FF] cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="rounded-xl bg-[#0D0918] border border-white/8 px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <span className="text-[#9B8FC0]">You Receive in Gifting Wallet</span>
                    <span className="font-mono-num font-bold text-[#F5C451]">
                      {parsedExchange.toLocaleString()} Coins
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={
                      exchanging ||
                      isWalletFrozen ||
                      parsedExchange <= 0 ||
                      parsedExchange > privateUser.diamonds
                    }
                    className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#C084FC] text-white font-bold text-sm hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer"
                  >
                    {exchanging
                      ? 'Exchanging...'
                      : `Exchange ${parsedExchange.toLocaleString()} Diamonds → Coins`}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleWithdrawSubmit} className="space-y-3.5">
                  {needsKycForWithdraw && (
                    <div className="rounded-2xl bg-amber-500/12 border border-amber-500/35 p-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs text-amber-200">
                        <FileBadge className="w-4 h-4 shrink-0 text-amber-300" />
                        <span>KYC verification is required before cash withdrawal.</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setKycOpen(true)}
                        className="min-h-[34px] px-3 rounded-lg bg-[#F5C451] text-[#140D04] text-[11px] font-bold shrink-0 cursor-pointer"
                      >
                        Verify KYC
                      </button>
                    </div>
                  )}

                  {/* Withdrawal Channel: EasyPaisa | JazzCash | Bank */}
                  <div className="grid grid-cols-3 gap-2">
                    {PAYMENT_METHODS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setWithdrawMethod(m.id)}
                        className={`min-h-[50px] rounded-xl p-2 border text-center transition-all cursor-pointer ${
                          withdrawMethod === m.id
                            ? m.accent
                            : 'bg-[#161028] border-white/8 text-[#B8AED1] hover:border-white/20'
                        }`}
                      >
                        <p className="text-xs font-bold">{m.label}</p>
                        <p className="text-[9px] opacity-80 truncate">{m.sub}</p>
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-medium text-[#C8BEE3]">Diamonds to Withdraw</label>
                      <span className="font-mono-num text-[#9B8FC0]">
                        Min: {minWithdrawalDiamonds.toLocaleString()}
                      </span>
                    </div>
                    <input
                      type="number"
                      required
                      min={minWithdrawalDiamonds}
                      max={Math.max(minWithdrawalDiamonds, privateUser.diamonds)}
                      value={withdrawDiamondsInput}
                      onChange={(e) => setWithdrawDiamondsInput(e.target.value)}
                      placeholder={`Min ${minWithdrawalDiamonds.toLocaleString()} Diamonds (PKR ${Math.round(
                        minWithdrawalDiamonds * pkrPerCoin
                      ).toLocaleString()})`}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-sm font-mono-num text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
                    />
                  </div>

                  {withdrawMethod === 'bank' && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#C8BEE3] flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-sky-400" />
                        Bank Name
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="e.g. Meezan Bank, HBL, UBL, Alfalah"
                        className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#C8BEE3]">Account Title</label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={accountTitle}
                        onChange={(e) => setAccountTitle(e.target.value)}
                        placeholder="Full Name on Account"
                        className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#C8BEE3]">
                        {withdrawMethod === 'bank' ? 'Account / IBAN Number' : 'Mobile Number'}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={40}
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        placeholder={withdrawMethod === 'bank' ? 'PK00XXXX...' : '03XX-XXXXXXX'}
                        className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0D0918] border border-white/8 px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <span className="text-[#9B8FC0]">Estimated Cash Payout</span>
                    <span className="font-mono-num font-bold text-emerald-300">
                      PKR {withdrawPkrPreview.toLocaleString()}
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={
                      withdrawing ||
                      isWalletFrozen ||
                      needsKycForWithdraw ||
                      parsedWithdrawDiamonds < minWithdrawalDiamonds ||
                      parsedWithdrawDiamonds > privateUser.diamonds
                    }
                    className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer"
                  >
                    {withdrawing
                      ? 'Submitting Request...'
                      : `Withdraw PKR ${withdrawPkrPreview.toLocaleString()}`}
                  </button>
                </form>
              )}

              {/* Recent Withdrawals & Gift Earnings Activity */}
              {(withdrawals.length > 0 || giftEarnings.length > 0) && (
                <div className="pt-3 border-t border-white/8 space-y-2.5">
                  <p className="text-xs font-semibold text-[#C8BEE3]">Recent Earning Activity</p>
                  <div className="space-y-1.5">
                    {withdrawals.slice(0, 4).map((w) => (
                      <div
                        key={w.id}
                        className="rounded-xl bg-[#161028] border border-white/6 px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-white truncate">
                            Withdraw · {w.method.toUpperCase()} ({w.accountNumber})
                          </p>
                          <p className="text-[10px] text-[#9B8FC0] font-mono-num">
                            -{w.diamonds.toLocaleString()} Diamonds · PKR{' '}
                            {w.amountPkr.toLocaleString()}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 text-[10px] font-bold flex items-center gap-1 shrink-0 capitalize">
                          {w.status === 'approved' ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          {w.status}
                        </span>
                      </div>
                    ))}

                    {giftEarnings.slice(0, 4).map((e) => (
                      <div
                        key={e.id}
                        className="rounded-xl bg-[#161028] border border-white/6 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-white truncate">
                            Gift: {e.giftName} (60% Host Share)
                          </p>
                          <p className="text-[10px] text-[#9B8FC0] font-mono-num">
                            Gross {e.grossCoins.toLocaleString()} Coins
                          </p>
                        </div>
                        <span className="font-mono-num font-bold text-[#C084FC] shrink-0">
                          +{e.hostShareDiamonds.toLocaleString()} 💎
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <KycVerificationModal open={kycOpen} onClose={() => setKycOpen(false)} />
    </div>
  );
};
