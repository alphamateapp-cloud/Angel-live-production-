import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Coins,
  Copy,
  ExternalLink,
  History,
  KeyRound,
  Lock,
  MessageCircle,
  Phone,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { clampString, db, sanitizeId } from '../firebase';
import { useAngelLive } from '../context/AngelLiveContext';
import { AngelAvatar } from './AngelAvatar';
import {
  buildWhatsAppUrl,
  formatFirestoreDateTime,
  hashSellerPin,
  isValidSellerPinFormat,
  sanitizeWhatsAppDigits,
} from '../utils/pinHash';
import type {
  AgencyApplication,
  CoinSellerTransaction,
  PublicProfile,
} from '../types/angel';

interface CoinSellerPortalModalProps {
  open: boolean;
  onClose: () => void;
  onMessageUser?: (profile: PublicProfile) => void;
}

const ACTIVATION_COINS_REQUIRED = 1000000;
const QUICK_SEND_AMOUNTS = [10000, 50000, 100000, 500000, 1000000];

type SellerTab = 'wallet' | 'send' | 'pin' | 'history';
type BuyerTab = 'directory' | 'apply';

export const CoinSellerPortalModal: React.FC<CoinSellerPortalModalProps> = ({
  open,
  onClose,
  onMessageUser,
}) => {
  const {
    currentUser,
    allUsers,
    coinSellers,
    myCoinSellerAgency,
    createAppNotification,
    showToast,
  } = useAngelLive();

  const [sellerTab, setSellerTab] = useState<SellerTab>('wallet');
  const [buyerTab, setBuyerTab] = useState<BuyerTab>('directory');

  // Seller live transactions & user applications
  const [transactions, setTransactions] = useState<CoinSellerTransaction[]>([]);
  const [myApplications, setMyApplications] = useState<AgencyApplication[]>([]);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'transfer' | 'allocation' | 'deduction'>('all');

  // Send Coins state
  const [recipientSearch, setRecipientSearch] = useState('');
  const [selectedRecipient, setSelectedRecipient] = useState<PublicProfile | null>(null);
  const [sendAmount, setSendAmount] = useState<number>(100000);
  const [sendNote, setSendNote] = useState('');
  const [sendPinInput, setSendPinInput] = useState('');
  const [sendingCoins, setSendingCoins] = useState(false);

  // Secure PIN state
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  // Seller WhatsApp settings
  const [waDraft, setWaDraft] = useState('');
  const [savingWa, setSavingWa] = useState(false);
  const [activatingNow, setActivatingNow] = useState(false);

  // Apply as Coin Seller form
  const [appAgencyName, setAppAgencyName] = useState('');
  const [appWhatsApp, setAppWhatsApp] = useState('');
  const [appExperience, setAppExperience] = useState('');
  const [submittingApp, setSubmittingApp] = useState(false);

  useEffect(() => {
    if (myCoinSellerAgency) {
      setWaDraft(myCoinSellerAgency.whatsappNumber || '');
    }
  }, [myCoinSellerAgency?.id, myCoinSellerAgency?.whatsappNumber]);

  useEffect(() => {
    if (!open || !currentUser.uid) return;
    const unsubs: Array<() => void> = [];

    if (myCoinSellerAgency) {
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'coin_transactions'),
            where('sellerOwnerUid', '==', currentUser.uid),
            limit(100)
          ),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as CoinSellerTransaction);
            list.sort((a, b) => b.id.localeCompare(a.id));
            setTransactions(list);
          },
          () => {}
        )
      );
    } else {
      setTransactions([]);
    }

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'agency_applications'),
          where('applicantUid', '==', currentUser.uid),
          limit(20)
        ),
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as AgencyApplication)
            .filter((a) => a.type === 'coin_seller');
          list.sort((a, b) => b.id.localeCompare(a.id));
          setMyApplications(list);
        },
        () => {}
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [open, currentUser.uid, myCoinSellerAgency?.id]);

  const matchingRecipients = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return allUsers.filter((u) => u.uid !== currentUser.uid).slice(0, 8);
    return allUsers
      .filter(
        (u) =>
          u.uid !== currentUser.uid &&
          (u.angelId.toLowerCase().includes(q) ||
            u.username.toLowerCase().includes(q) ||
            u.displayName.toLowerCase().includes(q))
      )
      .slice(0, 12);
  }, [allUsers, recipientSearch, currentUser.uid]);

  const filteredTransactions = useMemo(() => {
    if (historyFilter === 'all') return transactions;
    return transactions.filter((t) => t.type === historyFilter);
  }, [transactions, historyFilter]);

  const verifiedPublicSellers = useMemo(
    () => coinSellers.filter((s) => s.status === 'active' && s.activated),
    [coinSellers]
  );

  if (!open) return null;

  const sellerStatus = myCoinSellerAgency?.status || 'active';
  const isSellerLocked = Boolean(myCoinSellerAgency && sellerStatus !== 'active');
  const activationTarget =
    myCoinSellerAgency?.activationRequiredCoins || ACTIVATION_COINS_REQUIRED;
  const activationProgressPct = myCoinSellerAgency
    ? myCoinSellerAgency.activated
      ? 100
      : Math.min(
          100,
          Math.round(
            (Math.max(myCoinSellerAgency.totalAllocated || 0, myCoinSellerAgency.coinBalance || 0) /
              activationTarget) *
              100
          )
        )
    : 0;
  const canSelfCompleteActivation = Boolean(
    myCoinSellerAgency &&
      !myCoinSellerAgency.activated &&
      sellerStatus === 'active' &&
      Math.max(myCoinSellerAgency.totalAllocated || 0, myCoinSellerAgency.coinBalance || 0) >=
        activationTarget
  );

  // ================= SELLER ACTIONS =================
  const handleComplete1MActivation = async () => {
    if (!myCoinSellerAgency || !canSelfCompleteActivation) return;
    setActivatingNow(true);
    try {
      await updateDoc(doc(db, 'coin_sellers', myCoinSellerAgency.id), {
        activated: true,
        activatedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
      showToast('1,000,000 Coin Seller Activation Complete! Send Coins is now unlocked.', 'gold');
    } catch {
      showToast('Could not complete activation. Please try again.', 'error');
    } finally {
      setActivatingNow(false);
    }
  };

  const handleSaveSellerWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myCoinSellerAgency || isSellerLocked) return;
    setSavingWa(true);
    try {
      await updateDoc(doc(db, 'coin_sellers', myCoinSellerAgency.id), {
        whatsappNumber: clampString(waDraft.trim(), 24),
        updatedAt: serverTimestamp(),
      });
      showToast('Coin Seller WhatsApp contact updated', 'gold');
    } catch {
      showToast('Failed to update WhatsApp contact.', 'error');
    } finally {
      setSavingWa(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myCoinSellerAgency || isSellerLocked) return;
    if (!isValidSellerPinFormat(newPinInput)) {
      showToast('Secure PIN must be 4 to 6 numeric digits.', 'error');
      return;
    }
    if (newPinInput !== confirmPinInput) {
      showToast('New PIN and Confirm PIN do not match.', 'error');
      return;
    }

    setSavingPin(true);
    try {
      if (myCoinSellerAgency.pinSet && myCoinSellerAgency.pinHash) {
        const currentHashed = await hashSellerPin(myCoinSellerAgency.id, currentPinInput);
        if (currentHashed !== myCoinSellerAgency.pinHash) {
          showToast('Current Secure PIN is incorrect.', 'error');
          setSavingPin(false);
          return;
        }
      }
      const nextHash = await hashSellerPin(myCoinSellerAgency.id, newPinInput);
      await updateDoc(doc(db, 'coin_sellers', myCoinSellerAgency.id), {
        pinHash: nextHash,
        pinSet: true,
        updatedAt: serverTimestamp(),
      });
      setCurrentPinInput('');
      setNewPinInput('');
      setConfirmPinInput('');
      showToast(
        myCoinSellerAgency.pinSet ? 'Secure PIN updated successfully' : 'Secure PIN created!',
        'gold'
      );
    } catch {
      showToast('Could not save Secure PIN.', 'error');
    } finally {
      setSavingPin(false);
    }
  };

  const handleSendCoins = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myCoinSellerAgency) return;

    if (isSellerLocked) {
      showToast(`Coin Seller account is ${sellerStatus}. Transfers are disabled.`, 'error');
      return;
    }
    if (!myCoinSellerAgency.activated) {
      showToast(
        `1,000,000 Coin Activation required before sending coins. Ask Super Admin to allocate 1M coins.`,
        'error'
      );
      return;
    }
    if (!myCoinSellerAgency.pinSet || !myCoinSellerAgency.pinHash) {
      showToast('Set up your 4–6 digit Secure PIN first before sending coins.', 'error');
      setSellerTab('pin');
      return;
    }
    if (!selectedRecipient) {
      showToast('Select a recipient Angel Live user first.', 'error');
      return;
    }
    const cleanAmount = Math.floor(sendAmount);
    if (!Number.isFinite(cleanAmount) || cleanAmount < 100) {
      showToast('Minimum coin transfer is 100 Coins.', 'error');
      return;
    }
    if (cleanAmount > myCoinSellerAgency.coinBalance) {
      showToast('Insufficient Coin Seller stock balance.', 'error');
      return;
    }
    if (!isValidSellerPinFormat(sendPinInput)) {
      showToast('Enter your 4–6 digit Secure PIN to authorize this transfer.', 'error');
      return;
    }

    setSendingCoins(true);
    try {
      const enteredHash = await hashSellerPin(myCoinSellerAgency.id, sendPinInput);
      if (enteredHash !== myCoinSellerAgency.pinHash) {
        showToast('Invalid Secure PIN. Transfer blocked.', 'error');
        setSendingCoins(false);
        return;
      }

      const nextBalance = myCoinSellerAgency.coinBalance - cleanAmount;
      const nextDistributed = (myCoinSellerAgency.totalDistributed || 0) + cleanAmount;
      const txId = sanitizeId(`ctx_${Date.now()}_${selectedRecipient.uid.slice(0, 8)}`);

      const txRecord: CoinSellerTransaction = {
        id: txId,
        type: 'transfer',
        sellerId: myCoinSellerAgency.id,
        sellerOwnerUid: currentUser.uid,
        sellerName: clampString(myCoinSellerAgency.agencyName, 80),
        recipientUid: selectedRecipient.uid,
        recipientName: clampString(selectedRecipient.displayName, 60),
        recipientAngelId: clampString(selectedRecipient.angelId, 24),
        amount: cleanAmount,
        balanceAfter: nextBalance,
        note: clampString(sendNote.trim() || 'Official Coin Seller Top-Up', 180),
        claimed: false,
        performedBy: clampString(currentUser.displayName, 80),
      };

      const batch = writeBatch(db);
      batch.update(doc(db, 'coin_sellers', myCoinSellerAgency.id), {
        coinBalance: nextBalance,
        totalDistributed: nextDistributed,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'coin_transactions', txId), {
        ...txRecord,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      void createAppNotification({
        recipientUid: selectedRecipient.uid,
        type: 'gift',
        title: `+${cleanAmount.toLocaleString()} Coins Received!`,
        body: `${myCoinSellerAgency.agencyName} transferred ${cleanAmount.toLocaleString()} Gold Coins to your wallet.`,
        targetId: txId,
        targetRoute: 'profile',
      });

      setSendPinInput('');
      setSendNote('');
      setSelectedRecipient(null);
      setRecipientSearch('');
      showToast(
        `Sent ${cleanAmount.toLocaleString()} Coins to ${selectedRecipient.displayName}!`,
        'gold'
      );
    } catch {
      showToast('Transfer failed. Verify activation & permissions and try again.', 'error');
    } finally {
      setSendingCoins(false);
    }
  };

  // ================= APPLICANT ACTIONS =================
  const handleSubmitCoinSellerApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = clampString(appAgencyName.trim(), 80);
    const cleanWa = clampString(appWhatsApp.trim(), 24);
    if (cleanName.length < 2) {
      showToast('Coin Seller Agency Name must be at least 2 characters.', 'error');
      return;
    }
    if (sanitizeWhatsAppDigits(cleanWa).length < 7) {
      showToast('Please enter a valid WhatsApp number with country code.', 'error');
      return;
    }
    if (myApplications.some((a) => a.status === 'pending')) {
      showToast('You already have a pending Coin Seller application under review.', 'info');
      return;
    }
    setSubmittingApp(true);
    try {
      const id = sanitizeId(`app_coin_${Date.now()}_${currentUser.uid.slice(0, 8)}`);
      const payload: AgencyApplication = {
        id,
        type: 'coin_seller',
        applicantUid: currentUser.uid,
        applicantName: clampString(currentUser.displayName, 60),
        applicantAngelId: clampString(currentUser.angelId, 24),
        applicantAvatar: clampString(currentUser.avatarUrl, 500),
        agencyName: cleanName,
        tagline: 'Authorized Angel Live Coin Reseller',
        whatsappNumber: cleanWa,
        experienceNote: clampString(appExperience.trim(), 300),
        status: 'pending',
        adminNote: '',
        reviewedBy: '',
      };
      await setDoc(doc(db, 'agency_applications', id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAppAgencyName('');
      setAppWhatsApp('');
      setAppExperience('');
      showToast('Coin Seller Agency application submitted to Super Admin!', 'gold');
    } catch {
      showToast('Could not submit application. Please try again.', 'error');
    } finally {
      setSubmittingApp(false);
    }
  };

  const copyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      showToast('WhatsApp number copied', 'gold');
    } catch {
      showToast(phone, 'info');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-3xl h-[92vh] sm:h-[86vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#110C1E] border border-[#F5C451]/35 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <header className="shrink-0 px-4 sm:px-6 py-4 bg-gradient-to-r from-[#2A1B0E] via-[#1B1228] to-[#231438] border-b border-[#F5C451]/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#D99B26] to-[#F5C451] text-[#140D04] flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(245,196,81,0.3)]">
              <Coins className="w-5 h-5 stroke-[2.4]" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
                  {myCoinSellerAgency ? myCoinSellerAgency.agencyName : 'Coin Seller Portal'}
                </h2>
                {myCoinSellerAgency && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                      sellerStatus !== 'active'
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                        : myCoinSellerAgency.activated
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                    }`}
                  >
                    {sellerStatus !== 'active'
                      ? sellerStatus
                      : myCoinSellerAgency.activated
                      ? '1M Activated'
                      : 'Pending 1M Activation'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#D8CFF0] truncate">
                {myCoinSellerAgency
                  ? 'Verified Reseller Wallet · Secure PIN · Instant User Coin Transfers'
                  : 'Verified Coin Sellers · 1,000,000 Coin Activation · Apply for Reseller License'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Coin Seller Portal"
            className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/15 text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </header>

        {/* ================= AUTHORIZED COIN SELLER VIEW ================= */}
        {myCoinSellerAgency ? (
          <>
            {isSellerLocked && (
              <div className="shrink-0 px-4 py-2.5 bg-rose-500/15 border-b border-rose-500/35 flex items-center gap-2 text-xs text-rose-200">
                <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" />
                <span>
                  Coin Seller Account is <strong className="uppercase">{sellerStatus}</strong>.{' '}
                  {myCoinSellerAgency.statusReason ||
                    'Sending coins is locked until reactivated by Super Admin.'}
                </span>
              </div>
            )}

            {/* Seller 4-Tab Bar */}
            <nav className="shrink-0 px-3 sm:px-5 py-2.5 bg-[#0C0817] border-b border-white/8 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'wallet', label: 'Wallet & 1M Activation', icon: Wallet },
                  { id: 'send', label: 'Send Coins', icon: Send },
                  { id: 'pin', label: 'Secure PIN', icon: KeyRound },
                  { id: 'history', label: 'Transaction History', icon: History },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = sellerTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSellerTab(id)}
                    className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition ${
                      active
                        ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                        : 'bg-white/[0.04] text-[#C8BEE3] hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                    {id === 'pin' && !myCoinSellerAgency.pinSet && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[9px] font-extrabold">
                        Set
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              {/* TAB 1: WALLET BALANCE & 1 MILLION COIN ACTIVATION */}
              {sellerTab === 'wallet' && (
                <div className="space-y-4">
                  <div className="rounded-3xl bg-gradient-to-br from-[#2B1C0E] via-[#1A1128] to-[#160F24] border border-[#F5C451]/40 p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5C451]">
                          Coin Seller Stock Balance
                        </p>
                        <p className="font-mono-num text-3xl sm:text-4xl font-extrabold text-white mt-1 flex items-center gap-2">
                          <Coins className="w-7 h-7 text-[#F5C451]" />
                          {(myCoinSellerAgency.coinBalance || 0).toLocaleString()}
                        </p>
                        <p className="text-xs text-[#C8BEE3] mt-1">
                          Available Gold Coins ready for instant user top-ups
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSellerTab('send')}
                        className="min-h-[44px] px-5 rounded-2xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shrink-0 shadow-lg"
                      >
                        <Send className="w-4 h-4" />
                        Send Coins to User
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-3 border-t border-white/10">
                      <div className="rounded-2xl bg-black/30 border border-white/8 p-3">
                        <p className="text-[10px] text-[#9B8FC0]">Total Allocated</p>
                        <p className="font-mono-num text-sm font-bold text-emerald-300 mt-0.5">
                          {(myCoinSellerAgency.totalAllocated || 0).toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-black/30 border border-white/8 p-3">
                        <p className="text-[10px] text-[#9B8FC0]">Total Sold / Sent</p>
                        <p className="font-mono-num text-sm font-bold text-[#F5C451] mt-0.5">
                          {(myCoinSellerAgency.totalDistributed || 0).toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-black/30 border border-white/8 p-3 col-span-2 sm:col-span-1">
                        <p className="text-[10px] text-[#9B8FC0]">Secure PIN</p>
                        <p
                          className={`text-xs font-bold mt-1 flex items-center gap-1 ${
                            myCoinSellerAgency.pinSet ? 'text-emerald-300' : 'text-amber-300'
                          }`}
                        >
                          <Lock className="w-3.5 h-3.5" />
                          {myCoinSellerAgency.pinSet ? 'Active (Protected)' : 'Not Set Yet'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 1 Million Coin Activation Status Card */}
                  <div
                    className={`rounded-2xl border p-4 space-y-3 ${
                      myCoinSellerAgency.activated
                        ? 'bg-emerald-500/10 border-emerald-500/35'
                        : 'bg-amber-500/10 border-amber-500/35'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        {myCoinSellerAgency.activated ? (
                          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <Sparkles className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <h3 className="text-sm font-bold text-white">
                            1,000,000 Coin Activation Gate
                          </h3>
                          <p className="text-xs text-[#D8CFF0] mt-0.5">
                            {myCoinSellerAgency.activated
                              ? `Your Coin Seller portal is verified and activated (${
                                  myCoinSellerAgency.activatedAt
                                    ? new Date(myCoinSellerAgency.activatedAt).toLocaleDateString()
                                    : 'Active'
                                }). You are listed in the Verified Coin Sellers directory.`
                              : `Coin Seller portals require an initial 1,000,000 Coin stock allocation from Super Admin to unlock public listing and Send Coins transfers.`}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono-num text-xs font-extrabold text-[#F5C451] shrink-0">
                        {activationProgressPct}%
                      </span>
                    </div>

                    <div className="h-2.5 rounded-full bg-black/40 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          myCoinSellerAgency.activated
                            ? 'bg-gradient-to-r from-emerald-500 to-teal-300'
                            : 'bg-gradient-to-r from-[#D99B26] to-[#F5C451]'
                        }`}
                        style={{ width: `${activationProgressPct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono-num text-[#C8BEE3]">
                      <span>
                        Allocated:{' '}
                        {Math.max(
                          myCoinSellerAgency.totalAllocated || 0,
                          myCoinSellerAgency.coinBalance || 0
                        ).toLocaleString()}{' '}
                        / {activationTarget.toLocaleString()} Coins
                      </span>
                      {canSelfCompleteActivation && (
                        <button
                          type="button"
                          disabled={activatingNow}
                          onClick={() => void handleComplete1MActivation()}
                          className="min-h-[34px] px-3.5 rounded-xl bg-emerald-500 text-[#07140D] font-bold text-xs cursor-pointer"
                        >
                          {activatingNow ? 'Activating...' : 'Activate 1M Account Now'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Seller Buyer-Facing WhatsApp Contact */}
                  <form
                    onSubmit={handleSaveSellerWhatsApp}
                    className="rounded-2xl bg-[#161028] border border-white/10 p-4 space-y-3"
                  >
                    <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                      <Phone className="w-4 h-4" /> Official Coin Buyer WhatsApp
                    </h4>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        maxLength={24}
                        value={waDraft}
                        onChange={(e) => setWaDraft(e.target.value)}
                        placeholder="+92 300 1234567"
                        className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                      />
                      <button
                        type="submit"
                        disabled={savingWa || isSellerLocked}
                        className="min-h-[42px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#07140D] font-bold text-xs cursor-pointer disabled:opacity-50"
                      >
                        {savingWa ? 'Saving...' : 'Update WhatsApp'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* TAB 2: SEND COINS (WITH SECURE PIN) */}
              {sellerTab === 'send' && (
                <form onSubmit={handleSendCoins} className="space-y-4">
                  {(!myCoinSellerAgency.activated || !myCoinSellerAgency.pinSet) && (
                    <div className="rounded-2xl bg-amber-500/12 border border-amber-500/35 p-3.5 flex items-start gap-2.5 text-xs text-amber-200">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                      <div className="space-y-1">
                        {!myCoinSellerAgency.activated && (
                          <p>
                            <strong>1,000,000 Coin Activation required</strong> before sending coins
                            to users. Contact Super Admin for your 1M activation stock.
                          </p>
                        )}
                        {!myCoinSellerAgency.pinSet && (
                          <p>
                            <strong>Secure PIN required:</strong>{' '}
                            <button
                              type="button"
                              onClick={() => setSellerTab('pin')}
                              className="underline font-bold text-[#F5C451] cursor-pointer"
                            >
                              Create your 4–6 digit Secure PIN now
                            </button>
                            .
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Step 1: Select Recipient */}
                  <div className="rounded-2xl bg-[#161028] border border-white/10 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#F5C451]">
                        1. Select Recipient Angel ID
                      </h3>
                      <span className="text-[11px] font-mono-num text-[#B8AED1]">
                        Stock: {(myCoinSellerAgency.coinBalance || 0).toLocaleString()} Coins
                      </span>
                    </div>

                    {selectedRecipient ? (
                      <div className="rounded-xl bg-[#0C0818] border border-[#F5C451]/45 p-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <AngelAvatar
                            src={selectedRecipient.avatarUrl}
                            name={selectedRecipient.displayName}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">
                              {selectedRecipient.displayName}
                            </p>
                            <p className="text-[11px] font-mono-num text-[#F5C451]">
                              ID: {selectedRecipient.angelId} · @{selectedRecipient.username}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedRecipient(null)}
                          className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer"
                        >
                          Change
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="relative">
                          <Search className="w-4 h-4 text-[#9B8FC0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={recipientSearch}
                            onChange={(e) => setRecipientSearch(e.target.value)}
                            placeholder="Search by Angel ID, @username, or Display Name..."
                            className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                          {matchingRecipients.map((u) => (
                            <button
                              key={u.uid}
                              type="button"
                              onClick={() => setSelectedRecipient(u)}
                              className="p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/8 flex items-center gap-2.5 text-left cursor-pointer"
                            >
                              <AngelAvatar src={u.avatarUrl} name={u.displayName} size="xs" />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-white truncate">
                                  {u.displayName}
                                </p>
                                <p className="text-[10px] font-mono-num text-[#9B8FC0] truncate">
                                  ID: {u.angelId} · Lv.{u.level}
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Step 2: Coin Amount & Reference Note */}
                  <div className="rounded-2xl bg-[#161028] border border-white/10 p-4 space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#F5C451]">
                      2. Coin Amount &amp; Reference
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {QUICK_SEND_AMOUNTS.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setSendAmount(amt)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-mono-num font-bold cursor-pointer ${
                            sendAmount === amt
                              ? 'bg-[#F5C451] text-[#140D04]'
                              : 'bg-white/6 hover:bg-white/12 text-[#E5D4FF]'
                          }`}
                        >
                          {amt >= 1000000 ? `${amt / 1000000}M` : `${amt / 1000}K`}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-semibold text-[#B8AED1] block mb-1">
                          Coins to Send
                        </label>
                        <input
                          type="number"
                          required
                          min={100}
                          max={myCoinSellerAgency.coinBalance || 1000000000}
                          value={sendAmount}
                          onChange={(e) => setSendAmount(Number(e.target.value) || 0)}
                          className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-sm font-mono-num font-bold text-[#F5C451]"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-[#B8AED1] block mb-1">
                          Reference / Payment Note (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={180}
                          value={sendNote}
                          onChange={(e) => setSendNote(e.target.value)}
                          placeholder="e.g. EasyPaisa Ref #94812"
                          className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Step 3: Authorize with Secure PIN */}
                  <div className="rounded-2xl bg-[#161028] border border-[#F5C451]/35 p-4 space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
                      <Lock className="w-4 h-4" /> 3. Enter Secure PIN to Confirm Transfer
                    </h3>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        autoComplete="off"
                        value={sendPinInput}
                        onChange={(e) =>
                          setSendPinInput(e.target.value.replace(/[^\d]/g, '').slice(0, 6))
                        }
                        placeholder="Enter 4–6 digit PIN"
                        className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#0B0814] border border-[#F5C451]/40 text-sm font-mono-num tracking-[0.35em] text-white"
                      />
                      <button
                        type="submit"
                        disabled={
                          sendingCoins ||
                          isSellerLocked ||
                          !myCoinSellerAgency.activated ||
                          !myCoinSellerAgency.pinSet ||
                          !selectedRecipient
                        }
                        className="min-h-[44px] px-6 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
                      >
                        <Send className="w-4 h-4" />
                        {sendingCoins
                          ? 'Sending Coins...'
                          : `Send ${(sendAmount || 0).toLocaleString()} Coins`}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* TAB 3: SECURE PIN MANAGEMENT */}
              {sellerTab === 'pin' && (
                <form
                  onSubmit={handleSavePin}
                  className="rounded-2xl bg-[#161028] border border-[#F5C451]/30 p-5 space-y-4 max-w-lg mx-auto"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-[#F5C451]/15 border border-[#F5C451]/35 flex items-center justify-center text-[#F5C451]">
                      <KeyRound className="w-5 h-5" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-white">
                        {myCoinSellerAgency.pinSet
                          ? 'Change Coin Seller Secure PIN'
                          : 'Set Up Your Secure Transfer PIN'}
                      </h3>
                      <p className="text-xs text-[#9B8FC0]">
                        Your 4–6 digit PIN is SHA-256 hashed and required for every coin transfer.
                      </p>
                    </div>
                  </div>

                  {myCoinSellerAgency.pinSet && (
                    <div>
                      <label className="text-[11px] font-semibold text-[#B8AED1] block mb-1">
                        Current PIN
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        required
                        maxLength={6}
                        value={currentPinInput}
                        onChange={(e) =>
                          setCurrentPinInput(e.target.value.replace(/[^\d]/g, '').slice(0, 6))
                        }
                        placeholder="••••"
                        className="w-full min-h-[44px] px-4 rounded-xl bg-[#0B0814] border border-white/15 text-sm font-mono-num tracking-[0.35em] text-white"
                      />
                    </div>
                  )}

                  <div>
                    <label className="text-[11px] font-semibold text-[#B8AED1] block mb-1">
                      New 4–6 Digit PIN
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      minLength={4}
                      maxLength={6}
                      value={newPinInput}
                      onChange={(e) =>
                        setNewPinInput(e.target.value.replace(/[^\d]/g, '').slice(0, 6))
                      }
                      placeholder="••••••"
                      className="w-full min-h-[44px] px-4 rounded-xl bg-[#0B0814] border border-white/15 text-sm font-mono-num tracking-[0.35em] text-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-[#B8AED1] block mb-1">
                      Confirm New PIN
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      minLength={4}
                      maxLength={6}
                      value={confirmPinInput}
                      onChange={(e) =>
                        setConfirmPinInput(e.target.value.replace(/[^\d]/g, '').slice(0, 6))
                      }
                      placeholder="••••••"
                      className="w-full min-h-[44px] px-4 rounded-xl bg-[#0B0814] border border-white/15 text-sm font-mono-num tracking-[0.35em] text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingPin || isSellerLocked}
                    className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-extrabold text-xs cursor-pointer disabled:opacity-50"
                  >
                    {savingPin
                      ? 'Saving PIN...'
                      : myCoinSellerAgency.pinSet
                      ? 'Update Secure PIN'
                      : 'Activate Secure PIN'}
                  </button>

                  <p className="text-[11px] text-[#9B8FC0] text-center">
                    Forgot your PIN? Contact Super Admin to reset your Coin Seller PIN safely.
                  </p>
                </form>
              )}

              {/* TAB 4: TRANSACTION HISTORY */}
              {sellerTab === 'history' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-white">
                      Coin Seller Ledger ({filteredTransactions.length})
                    </h3>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'transfer', label: 'Sent Coins' },
                          { id: 'allocation', label: 'Admin Allocations' },
                          { id: 'deduction', label: 'Deductions' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setHistoryFilter(f.id)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
                            historyFilter === f.id
                              ? 'bg-[#F5C451] text-[#140D04]'
                              : 'bg-white/6 text-[#C8BEE3]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {filteredTransactions.map((tx) => {
                      const isCredit = tx.type === 'allocation';
                      return (
                        <div
                          key={tx.id}
                          className="rounded-2xl bg-[#161028] border border-white/10 p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                isCredit
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-[#F5C451]/15 text-[#F5C451]'
                              }`}
                            >
                              {isCredit ? (
                                <ArrowDownLeft className="w-4 h-4" />
                              ) : (
                                <ArrowUpRight className="w-4 h-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">
                                {tx.type === 'transfer'
                                  ? `Sent to ${tx.recipientName} (${tx.recipientAngelId})`
                                  : tx.type === 'allocation'
                                  ? `Super Admin Stock Allocation`
                                  : `Admin Stock Deduction`}
                              </p>
                              <p className="text-[11px] text-[#9B8FC0] truncate">
                                {tx.note || 'Coin transaction'} · {formatFirestoreDateTime(tx.createdAt)}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <p
                              className={`font-mono-num text-sm font-extrabold ${
                                isCredit ? 'text-emerald-300' : 'text-[#F5C451]'
                              }`}
                            >
                              {isCredit ? '+' : '-'}
                              {tx.amount.toLocaleString()}
                            </p>
                            <p className="text-[10px] font-mono-num text-[#9B8FC0]">
                              Bal: {tx.balanceAfter.toLocaleString()}
                              {tx.type === 'transfer' && (
                                <span
                                  className={`ml-1.5 ${
                                    tx.claimed ? 'text-emerald-400' : 'text-amber-300'
                                  }`}
                                >
                                  · {tx.claimed ? 'Credited' : 'Pending'}
                                </span>
                              )}
                            </p>
                          </div>
                        </div>
                      );
                    })}

                    {filteredTransactions.length === 0 && (
                      <div className="rounded-2xl bg-[#161028] border border-white/8 p-8 text-center text-xs text-[#9B8FC0]">
                        No coin transactions recorded yet.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          /* ================= BUYER & APPLICANT VIEW ================= */
          <>
            <nav className="shrink-0 px-4 py-2.5 bg-[#0C0817] border-b border-white/8 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBuyerTab('directory')}
                className={`min-h-[38px] px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  buyerTab === 'directory'
                    ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                    : 'bg-white/[0.04] text-[#C8BEE3]'
                }`}
              >
                <Coins className="w-3.5 h-3.5" />
                Verified Coin Sellers ({verifiedPublicSellers.length})
              </button>
              <button
                type="button"
                onClick={() => setBuyerTab('apply')}
                className={`min-h-[38px] px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  buyerTab === 'apply'
                    ? 'bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04]'
                    : 'bg-white/[0.04] text-[#C8BEE3]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Apply as Coin Seller
              </button>
            </nav>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {buyerTab === 'directory' && (
                <div className="space-y-3">
                  <div className="rounded-2xl bg-gradient-to-r from-[#2A1B0E] to-[#1A1128] border border-[#F5C451]/30 p-4">
                    <p className="text-xs font-bold text-[#F5C451]">
                      Official Angel Live Verified Coin Sellers
                    </p>
                    <p className="text-xs text-[#D8CFF0] mt-1">
                      Buy Gold Coins safely from Super Admin verified resellers (1,000,000+ Coin
                      Activated). Share your Angel ID (<strong className="font-mono-num text-[#F5C451]">{currentUser.angelId}</strong>) for instant wallet delivery.
                    </p>
                  </div>

                  {verifiedPublicSellers.map((seller) => {
                    const waUrl = seller.whatsappNumber
                      ? buildWhatsAppUrl(
                          seller.whatsappNumber,
                          `Assalam-o-Alaikum ${seller.agencyName}, I want to buy Angel Live Coins. My Angel ID is ${currentUser.angelId} (${currentUser.displayName}).`
                        )
                      : '';
                    const ownerProfile = allUsers.find((u) => u.uid === seller.ownerUid) || null;
                    return (
                      <div
                        key={seller.id}
                        className="rounded-2xl bg-[#161028] border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <AngelAvatar
                            src={seller.ownerAvatar}
                            name={seller.agencyName}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-sm font-bold text-white truncate">
                                {seller.agencyName}
                              </p>
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-extrabold uppercase flex items-center gap-0.5">
                                <CheckCircle2 className="w-2.5 h-2.5" /> Verified
                              </span>
                            </div>
                            <p className="text-[11px] font-mono-num text-[#9B8FC0]">
                              Owner: {seller.ownerName} (ID: {seller.ownerAngelId}) ·{' '}
                              {(seller.totalDistributed || 0).toLocaleString()} Coins Delivered
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          {ownerProfile && onMessageUser && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onMessageUser(ownerProfile);
                              }}
                              className="min-h-[36px] px-3 rounded-xl bg-white/8 hover:bg-white/14 text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              Chat
                            </button>
                          )}
                          {waUrl && (
                            <>
                              <button
                                type="button"
                                onClick={() => void copyPhone(seller.whatsappNumber)}
                                className="min-h-[36px] px-2.5 rounded-xl bg-white/8 text-xs text-[#C8BEE3] cursor-pointer"
                                title="Copy WhatsApp Number"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[36px] px-3.5 rounded-xl bg-emerald-500 text-[#07140D] text-xs font-bold inline-flex items-center gap-1.5"
                              >
                                <Phone className="w-3.5 h-3.5" /> Buy via WhatsApp
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {verifiedPublicSellers.length === 0 && (
                    <div className="rounded-2xl bg-[#161028] border border-white/8 p-8 text-center space-y-2">
                      <Coins className="w-8 h-8 text-[#F5C451] mx-auto" />
                      <p className="text-sm font-bold text-white">No Activated Coin Sellers Yet</p>
                      <p className="text-xs text-[#9B8FC0]">
                        Apply below to become an official 1,000,000 Coin Activated Angel Live Coin
                        Seller!
                      </p>
                    </div>
                  )}
                </div>
              )}

              {buyerTab === 'apply' && (
                <div className="space-y-4">
                  <form
                    onSubmit={handleSubmitCoinSellerApplication}
                    className="rounded-2xl bg-[#161028] border border-[#F5C451]/30 p-4 space-y-3"
                  >
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
                      <Coins className="w-4 h-4" /> Apply for Official Coin Seller Agency
                    </h3>
                    <p className="text-xs text-[#9B8FC0]">
                      Approved Coin Sellers unlock the dedicated Coin Seller Portal with{' '}
                      <strong className="text-[#F5C451]">1,000,000 Coin Activation</strong>, Secure
                      PIN protection, direct user coin sending, and full transaction history.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        value={appAgencyName}
                        onChange={(e) => setAppAgencyName(e.target.value)}
                        placeholder="Coin Seller Agency Name"
                        className="min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
                      />
                      <input
                        type="text"
                        required
                        maxLength={24}
                        value={appWhatsApp}
                        onChange={(e) => setAppWhatsApp(e.target.value)}
                        placeholder="Official WhatsApp (+92 300 ...)"
                        className="min-h-[42px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
                      />
                    </div>
                    <textarea
                      rows={3}
                      maxLength={300}
                      value={appExperience}
                      onChange={(e) => setAppExperience(e.target.value)}
                      placeholder="Describe your coin reselling experience, payment methods (EasyPaisa/JazzCash/Bank), and 1M coin activation readiness..."
                      className="w-full p-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white resize-none"
                    />
                    <button
                      type="submit"
                      disabled={submittingApp}
                      className="min-h-[42px] px-5 rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-bold text-xs cursor-pointer disabled:opacity-50"
                    >
                      {submittingApp
                        ? 'Submitting Application...'
                        : 'Submit Coin Seller Application'}
                    </button>
                  </form>

                  {myApplications.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[#B8AED1]">
                        My Coin Seller Applications
                      </h4>
                      {myApplications.map((app) => (
                        <div
                          key={app.id}
                          className="rounded-2xl bg-[#161028] border border-white/10 p-3.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-bold text-white">{app.agencyName}</p>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                                app.status === 'approved'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : app.status === 'rejected'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {app.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#9B8FC0]">
                            WhatsApp: {app.whatsappNumber} · {formatFirestoreDateTime(app.createdAt)}
                          </p>
                          {app.adminNote && (
                            <p className="text-xs text-amber-200 flex items-center gap-1.5 pt-1">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              Admin Note: {app.adminNote}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
