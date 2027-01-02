import React, { useMemo, useRef, useState } from 'react';
import {
  Crown,
  Film,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Mic,
  Play,
  Radio,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { clampString, db, sanitizeId } from '../firebase';
import { useAngelLive } from '../context/AngelLiveContext';
import { ASSETS } from '../data/angelCatalog';
import { uploadMediaToR2 } from '../services/r2Storage';
import {
  compressPngThumbnail,
  detectGiftAnimationFormat,
  fileToDataUrl,
  MAX_CLOUD_GIFT_BYTES,
  MAX_GIFT_ANIMATION_SECONDS,
  readVideoDurationSec,
  saveLocalGiftBlob,
  uploadGiftMediaToFirestore,
  uploadGiftMediaToServer,
} from '../utils/giftMedia';
import { GiftStageAnimationPlayer, GiftThumbnail } from './GiftEffects';
import type {
  AdminStoreItemOverride,
  GiftAnimationFormat,
  GiftBlendMode,
  GiftDisplayMode,
  GiftEffectMode,
  GiftLayerMode,
  GiftSection,
  StoreGiftItem,
} from '../types/angel';

interface SuperAdminGiftStudioProps {
  initialItem: AdminStoreItemOverride | null;
  onClose: () => void;
  onSaved: () => void;
  onDelete?: () => Promise<void>;
}

const ACCEPTED_ANIMATION_TYPES =
  '.webm,.mp4,.mov,.webp,.svga,.gif,.png,video/webm,video/mp4,video/quicktime,image/webp,image/gif,image/png';

export const SuperAdminGiftStudio: React.FC<SuperAdminGiftStudioProps> = ({
  initialItem,
  onClose,
  onSaved,
  onDelete,
}) => {
  const { showToast, logAdminAction } = useAngelLive();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [name, setName] = useState(initialItem?.name || '');
  const [subtitle, setSubtitle] = useState(initialItem?.subtitle || '');
  const [price, setPrice] = useState<number>(initialItem?.price ?? 500);
  const [charmValue, setCharmValue] = useState<number>(initialItem?.charmValue ?? 500);
  const [category, setCategory] = useState<'romantic' | 'royal' | 'pk' | 'celestial'>(
    initialItem?.category || 'royal'
  );
  const [symbol, setSymbol] = useState<
    'feather' | 'crown' | 'rose' | 'castle' | 'wings' | 'diamond'
  >(initialItem?.symbol || 'crown');
  const [gradient, setGradient] = useState(
    initialItem?.gradient || 'from-[#F5C451] to-[#A855F7]'
  );
  const [enabled, setEnabled] = useState<boolean>(initialItem?.enabled ?? true);

  // Gift Media & Stage Visual Controls
  const [thumbnailUrl, setThumbnailUrl] = useState(initialItem?.thumbnailUrl || '');
  const [animationUrl, setAnimationUrl] = useState(initialItem?.animationUrl || '');
  const [animationFormat, setAnimationFormat] = useState<GiftAnimationFormat>(
    initialItem?.animationFormat ||
      detectGiftAnimationFormat(initialItem?.animationUrl || '') ||
      'none'
  );
  const [animationDurationSec, setAnimationDurationSec] = useState<number>(
    Math.max(1, Math.min(MAX_GIFT_ANIMATION_SECONDS, initialItem?.animationDurationSec ?? 5))
  );
  const [opacity, setOpacity] = useState<number>(initialItem?.opacity ?? 0.88);
  const [edgeBlurPx, setEdgeBlurPx] = useState<number>(initialItem?.edgeBlurPx ?? 36);
  const [displayMode, setDisplayMode] = useState<GiftDisplayMode>(
    initialItem?.displayMode || 'half_screen'
  );
  const [layerMode, setLayerMode] = useState<GiftLayerMode>(
    initialItem?.layerMode || 'above_seats'
  );
  const [blendMode, setBlendMode] = useState<GiftBlendMode>(
    initialItem?.blendMode || 'normal'
  );
  const [partyHeightPercent, setPartyHeightPercent] = useState<number>(
    initialItem?.partyHeightPercent ?? 60
  );
  const [liveHeightPercent, setLiveHeightPercent] = useState<number>(
    initialItem?.liveHeightPercent ?? 50
  );
  const [giftSection, setGiftSection] = useState<GiftSection>(
    initialItem?.giftSection || 'custom'
  );
  const [giftEffectMode, setGiftEffectMode] = useState<GiftEffectMode>(
    initialItem?.giftEffectMode || 'stage'
  );

  // Upload & Preview Simulator State
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [uploadingAnim, setUploadingAnim] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [saving, setSaving] = useState(false);
  const [previewRoom, setPreviewRoom] = useState<'party' | 'live'>('party');
  const [replayCount, setReplayCount] = useState(1);
  const [showZoneGuide, setShowZoneGuide] = useState(true);

  const pngInputRef = useRef<HTMLInputElement | null>(null);
  const animInputRef = useRef<HTMLInputElement | null>(null);

  const previewGift = useMemo<StoreGiftItem>(
    () => ({
      id: initialItem?.id || 'preview_gift',
      name: name.trim() || 'Royal Custom Gift',
      subtitle: subtitle.trim() || 'Custom stage animation gift',
      price: Math.max(0, Number(price) || 0),
      charmValue: Math.max(0, Number(charmValue) || 0),
      category,
      accentGradient: gradient,
      symbol,
      thumbnailUrl,
      animationUrl,
      animationFormat,
      animationDurationSec,
      opacity,
      edgeBlurPx,
      displayMode,
      layerMode,
      blendMode,
      partyHeightPercent,
      liveHeightPercent,
      giftSection,
      giftEffectMode,
    }),
    [
      initialItem?.id,
      name,
      subtitle,
      price,
      charmValue,
      category,
      gradient,
      symbol,
      thumbnailUrl,
      animationUrl,
      animationFormat,
      animationDurationSec,
      opacity,
      edgeBlurPx,
      displayMode,
      layerMode,
      blendMode,
      partyHeightPercent,
      liveHeightPercent,
      giftSection,
      giftEffectMode,
    ]
  );

  const handleUploadPngThumb = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lower = file.name.toLowerCase();
    const isSvg = file.type === 'image/svg+xml' || lower.endsWith('.svg');
    const isPng =
      file.type === 'image/png' ||
      file.type === 'image/webp' ||
      lower.endsWith('.png') ||
      lower.endsWith('.webp') ||
      isSvg;
    if (!isPng) {
      showToast('Please upload a PNG, WebP, or SVG gift sticker', 'error');
      return;
    }

    setUploadingThumb(true);
    try {
      const r2 = await uploadMediaToR2(file, 'gifts');
      if (r2.uploaded && r2.publicUrl) {
        setThumbnailUrl(r2.publicUrl);
        showToast('Gift sticker thumbnail uploaded to cloud!', 'gold');
        return;
      }
      if (isSvg) {
        const svgUrl = await fileToDataUrl(file);
        if (svgUrl.length > 250000) {
          showToast('SVG file is too large — please use a smaller SVG or PNG.', 'error');
          return;
        }
        setThumbnailUrl(svgUrl);
        showToast('SVG sticker thumbnail ready!', 'gold');
        return;
      }
      // Graceful alpha-preserving PNG fallback when R2 is not configured yet
      const compactPng = await compressPngThumbnail(file, 240);
      if (compactPng.length > 250000) {
        const smallerPng = await compressPngThumbnail(file, 160);
        setThumbnailUrl(smallerPng);
      } else {
        setThumbnailUrl(compactPng);
      }
      showToast('PNG thumbnail ready & attached!', 'gold');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to load PNG thumbnail',
        'error'
      );
    } finally {
      setUploadingThumb(false);
    }
  };

  const handleUploadAnimation = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const format = detectGiftAnimationFormat(file);
    if (format === 'none') {
      showToast(
        'Supported formats: WebM, MP4, MOV, WebP, SVGA, GIF, or PNG',
        'error'
      );
      return;
    }

    setUploadingAnim(true);
    setUploadPct(5);
    try {
      // Check video duration & strictly enforce 10-second maximum
      const measuredDuration = await readVideoDurationSec(file);
      if (measuredDuration !== null) {
        if (measuredDuration > MAX_GIFT_ANIMATION_SECONDS + 0.4) {
          showToast(
            `Animation is ${measuredDuration.toFixed(1)}s — maximum allowed is ${MAX_GIFT_ANIMATION_SECONDS} seconds.`,
            'error'
          );
          setUploadingAnim(false);
          setUploadPct(0);
          return;
        }
        setAnimationDurationSec(
          Math.max(1, Math.min(MAX_GIFT_ANIMATION_SECONDS, Math.ceil(measuredDuration)))
        );
      }

      const r2 = await uploadMediaToR2(file, 'gifts', (pct) => setUploadPct(pct));
      if (r2.uploaded && r2.publicUrl) {
        setAnimationUrl(r2.publicUrl);
        setAnimationFormat(format);
        setReplayCount((c) => c + 1);
        showToast(`${format.toUpperCase()} animation uploaded & previewing live!`, 'gold');
        return;
      }

      // Primary built-in permanent cloud storage: Firebase Firestore chunked media
      // Plays across EVERY device, new/old account, preview, and survives restarts/updates!
      if (file.size <= MAX_CLOUD_GIFT_BYTES) {
        const cloudUpload = await uploadGiftMediaToFirestore(
          file,
          format,
          file.name,
          (pct) => setUploadPct(pct)
        );
        if (cloudUpload.uploaded && cloudUpload.publicUrl) {
          setAnimationUrl(cloudUpload.publicUrl);
          setAnimationFormat(format);
          setReplayCount((c) => c + 1);
          showToast(
            `${format.toUpperCase()} animation saved to cloud — plays on all devices!`,
            'gold'
          );
          return;
        }
      } else {
        showToast(
          `File is ${(file.size / (1024 * 1024)).toFixed(1)} MB — max 14 MB for built-in cloud sync (compress video or paste CDN URL).`,
          'error'
        );
        return;
      }

      // Secondary fallback: inline data URL for small files (<= 300KB)
      if (file.size <= 300 * 1024) {
        const dataUrl = await fileToDataUrl(file);
        if (dataUrl.length <= 440000) {
          setAnimationUrl(dataUrl);
          setAnimationFormat(format);
          setReplayCount((c) => c + 1);
          showToast(`${format.toUpperCase()} animation attached & synced to all users!`, 'gold');
          return;
        }
      }

      // Tertiary fallback: Express server or local preview
      const serverUpload = await uploadGiftMediaToServer(file, (pct) => setUploadPct(pct));
      if (serverUpload.uploaded && serverUpload.publicUrl) {
        setAnimationUrl(serverUpload.publicUrl);
        setAnimationFormat(format);
        setReplayCount((c) => c + 1);
        showToast(`${format.toUpperCase()} uploaded to server!`, 'gold');
        return;
      }

      const localKey = `gift_${Date.now()}_${file.name}`;
      const idbUrl = await saveLocalGiftBlob(localKey, file);
      setAnimationUrl(idbUrl);
      setAnimationFormat(format);
      setReplayCount((c) => c + 1);
      showToast(
        `${format.toUpperCase()} loaded locally only — please check connection and re-upload to sync across devices.`,
        'error'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to process animation file',
        'error'
      );
    } finally {
      setUploadingAnim(false);
      setUploadPct(0);
    }
  };

  const handleSaveGift = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = clampString(name, 60);
    if (!cleanName) {
      showToast('Please enter a gift name.', 'error');
      return;
    }
    if (thumbnailUrl.length > 260000) {
      showToast('PNG thumbnail is too large — please upload a smaller PNG.', 'error');
      return;
    }
    if (animationUrl.length > 450000) {
      showToast(
        'Animation URL exceeds database limit — please upload via Cloudflare R2 or paste a CDN URL.',
        'error'
      );
      return;
    }

    setSaving(true);
    const id = initialItem?.id || sanitizeId(`gift_custom_${Date.now()}`);
    const safeDuration = Math.max(
      1,
      Math.min(MAX_GIFT_ANIMATION_SECONDS, Math.round(Number(animationDurationSec) || 5))
    );
    const safeOpacity = Math.max(0.15, Math.min(1, Number(opacity) || 0.88));
    const safeBlur = Math.max(0, Math.min(80, Math.round(Number(edgeBlurPx) || 0)));
    const safePartyPct = Math.max(25, Math.min(100, Math.round(Number(partyHeightPercent) || 60)));
    const safeLivePct = Math.max(25, Math.min(100, Math.round(Number(liveHeightPercent) || 50)));
    const resolvedFormat: GiftAnimationFormat = animationUrl
      ? animationFormat !== 'none'
        ? animationFormat
        : detectGiftAnimationFormat(animationUrl)
      : 'none';

    try {
      await setDoc(doc(db, 'admin_store_items', id), {
        id,
        itemType: 'gift',
        name: cleanName,
        subtitle: clampString(subtitle, 140),
        price: Math.max(0, Math.min(100000000, Math.floor(Number(price) || 0))),
        charmValue: Math.max(0, Math.min(100000000, Math.floor(Number(charmValue) || 0))),
        vipRequired: 0,
        category,
        symbol,
        gradient: clampString(gradient, 120) || 'from-[#F5C451] to-[#A855F7]',
        enabled,
        deleted: false,
        thumbnailUrl,
        animationUrl,
        animationFormat: resolvedFormat,
        animationDurationSec: safeDuration,
        opacity: Number(safeOpacity.toFixed(2)),
        edgeBlurPx: safeBlur,
        displayMode,
        layerMode,
        blendMode,
        partyHeightPercent: safePartyPct,
        liveHeightPercent: safeLivePct,
        giftSection,
        giftEffectMode,
        updatedAt: serverTimestamp(),
      });

      await logAdminAction(
        'SAVE_GIFT_STUDIO',
        id,
        `Saved gift "${cleanName}" (${price} Coins · ${giftSection.toUpperCase()} · ${giftEffectMode} · ${resolvedFormat.toUpperCase()} · ${safeDuration}s)`
      );
      showToast(`Gift "${cleanName}" saved & live in all rooms!`, 'gold');
      onSaved();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save gift', 'error');
    } finally {
      setSaving(false);
    }
  };

  const previewHeightPct =
    displayMode === 'full_screen'
      ? 100
      : previewRoom === 'party'
      ? partyHeightPercent
      : liveHeightPercent;

  return (
    <form
      onSubmit={handleSaveGift}
      className="rounded-3xl bg-[#161029] border border-[#F5C451]/45 p-4 sm:p-5 space-y-4"
    >
      {/* Studio Header */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#D99B26] to-[#F5C451] text-[#140D04] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-extrabold text-white">
              {initialItem ? `Gift Animation Studio — ${initialItem.name}` : 'Create Custom Animated Gift'}
            </h4>
            <p className="text-[11px] text-[#B8AED1]">
              Upload PNG thumbnail + WebM / MP4 / MOV / WebP / SVGA animation (max 10s), fine-tune
              feathered edges &amp; layering, and test live in Party (60%) &amp; Live (50%) stage
              preview.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[36px] min-w-[36px] rounded-xl bg-white/6 hover:bg-white/12 text-[#C8BEE3] flex items-center justify-center cursor-pointer"
          aria-label="Close Gift Studio"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main 2-Column Studio Grid: Controls Left, Live Room Preview Right */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* LEFT COLUMN: Metadata, Uploads & Visual Controls */}
        <div className="xl:col-span-7 space-y-4">
          {/* Core Identity & Coin Price */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#C8BEE3]">
                Gift Name
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Golden Sports Car / Angel Dragon"
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#C8BEE3]">
                Subtitle
              </label>
              <input
                type="text"
                maxLength={140}
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Short description in store"
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#F5C451]">
                Price (Coins)
              </label>
              <input
                type="number"
                min={0}
                max={100000000}
                required
                value={price}
                onChange={(e) => setPrice(Number(e.target.value) || 0)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-[#F5C451]/35 text-xs font-mono-num font-bold text-[#F5C451]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#C8BEE3]">
                Charm Value
              </label>
              <input
                type="number"
                min={0}
                max={100000000}
                value={charmValue}
                onChange={(e) => setCharmValue(Number(e.target.value) || 0)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#C8BEE3]">
                Category
              </label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as 'romantic' | 'royal' | 'pk' | 'celestial')
                }
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
              >
                <option value="royal">Royal</option>
                <option value="pk">PK</option>
                <option value="romantic">Romantic</option>
                <option value="celestial">Celestial</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#C8BEE3]">
                Fallback Icon (If no PNG)
              </label>
              <select
                value={symbol}
                onChange={(e) =>
                  setSymbol(
                    e.target.value as
                      | 'feather'
                      | 'crown'
                      | 'rose'
                      | 'castle'
                      | 'wings'
                      | 'diamond'
                  )
                }
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white"
              >
                <option value="crown">Crown</option>
                <option value="rose">Rose</option>
                <option value="feather">Feather</option>
                <option value="wings">Wings</option>
                <option value="diamond">Diamond</option>
                <option value="castle">Castle</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#F5C451]">
                Gift Drawer Section
              </label>
              <select
                value={giftSection}
                onChange={(e) => setGiftSection(e.target.value as GiftSection)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-[#F5C451]/35 text-xs font-semibold text-white"
              >
                <option value="custom">Custom</option>
                <option value="events">Events</option>
                <option value="special">Special</option>
                <option value="cp">CP</option>
                <option value="lucky">Lucky</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#C084FC]">
                Gift Effect Mode
              </label>
              <select
                value={giftEffectMode}
                onChange={(e) => setGiftEffectMode(e.target.value as GiftEffectMode)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0814] border border-[#9B5CFF]/40 text-xs font-semibold text-white"
              >
                <option value="stage">Stage Animation (Video / Banner)</option>
                <option value="flying_sticker">Flying Sticker (Sender DP → Recipient DP)</option>
              </select>
            </div>
          </div>

          {/* PNG Thumbnail & Animation File Uploads */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* PNG / SVG Sticker Thumbnail Box */}
            <div className="rounded-2xl bg-[#0D0919] border border-white/10 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-white flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#F5C451]" />
                  Gift Picture / Sticker (PNG / SVG)
                </span>
                {thumbnailUrl && (
                  <button
                    type="button"
                    onClick={() => setThumbnailUrl('')}
                    className="text-[10px] text-rose-300 hover:text-rose-200 flex items-center gap-0.5 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> Clear
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <GiftThumbnail gift={previewGift} sizeClass="w-14 h-14" iconClass="w-7 h-7" />
                <div className="flex-1 space-y-1.5">
                  <input
                    ref={pngInputRef}
                    type="file"
                    accept="image/png,.png,image/webp,.webp,image/svg+xml,.svg"
                    onChange={(e) => void handleUploadPngThumb(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingThumb}
                    onClick={() => pngInputRef.current?.click()}
                    className="w-full min-h-[36px] px-3 rounded-xl bg-[#F5C451]/18 hover:bg-[#F5C451]/28 border border-[#F5C451]/45 text-[#F5C451] text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingThumb ? 'Uploading Sticker...' : 'Upload PNG / SVG Sticker'}
                  </button>
                  <input
                    type="url"
                    value={thumbnailUrl.startsWith('data:') ? '' : thumbnailUrl}
                    onChange={(e) => setThumbnailUrl(e.target.value.trim())}
                    placeholder="Or paste PNG image URL..."
                    className="w-full min-h-[32px] px-2.5 rounded-lg bg-[#161029] border border-white/10 text-[10px] text-white placeholder:text-[#7E72A3]"
                  />
                </div>
              </div>
            </div>

            {/* Gift Animation Upload Box (Up to 10s, WebM/MP4/MOV/WebP/SVGA/GIF) */}
            <div className="rounded-2xl bg-[#0D0919] border border-[#9B5CFF]/30 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-white flex items-center gap-1.5">
                  <Film className="w-3.5 h-3.5 text-[#C084FC]" />
                  Gift Animation (Max 10s)
                </span>
                {animationUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setAnimationUrl('');
                      setAnimationFormat('none');
                    }}
                    className="text-[10px] text-rose-300 hover:text-rose-200 flex items-center gap-0.5 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> Clear
                  </button>
                )}
              </div>

              <input
                ref={animInputRef}
                type="file"
                accept={ACCEPTED_ANIMATION_TYPES}
                onChange={(e) => void handleUploadAnimation(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingAnim}
                onClick={() => animInputRef.current?.click()}
                className="w-full min-h-[38px] px-3 rounded-xl bg-gradient-to-r from-[#7C3AED]/30 to-[#C084FC]/30 hover:from-[#7C3AED]/45 hover:to-[#C084FC]/45 border border-[#C084FC]/50 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5 text-[#F5C451]" />
                {uploadingAnim
                  ? `Uploading ${uploadPct}%...`
                  : 'Upload WebM / SVGA / MP4 / MOV / WebP'}
              </button>

              <div className="flex items-center gap-1.5">
                <input
                  type="url"
                  value={
                    animationUrl.startsWith('data:') || animationUrl.startsWith('idb://')
                      ? ''
                      : animationUrl
                  }
                  onChange={(e) => {
                    const nextUrl = e.target.value.trim();
                    setAnimationUrl(nextUrl);
                    const detected = detectGiftAnimationFormat(nextUrl);
                    if (detected !== 'none') setAnimationFormat(detected);
                    setReplayCount((c) => c + 1);
                  }}
                  placeholder="Or paste WebM / SVGA / MP4 / WebP URL..."
                  className="flex-1 min-h-[32px] px-2.5 rounded-lg bg-[#161029] border border-white/10 text-[10px] text-white placeholder:text-[#7E72A3]"
                />
                {animationFormat !== 'none' && (
                  <span className="px-2 py-1 rounded-lg bg-[#9B5CFF]/25 border border-[#C084FC]/45 text-[10px] font-extrabold uppercase text-[#E9D5FF]">
                    {animationFormat}
                  </span>
                )}
              </div>
              {animationUrl && (
                <p
                  className={`text-[10px] font-semibold ${
                    animationUrl.startsWith('idb://') || animationUrl.startsWith('/api/gifts/media/')
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {animationUrl.startsWith('idb://') || animationUrl.startsWith('/api/gifts/media/')
                    ? 'Local/temporary file detected — re-upload once to sync permanently across all devices & users.'
                    : 'Cloud synced — plays automatically on every device, account & preview.'}
                </p>
              )}
            </div>
          </div>

          {/* Visual Blending, Edge Blur, Layering & Screen Size Controls */}
          <div className="rounded-2xl bg-[#0D0919] border border-white/10 p-3.5 space-y-3.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#F5C451] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              Stage Appearance, Transparency, Edge Blur &amp; Layering
            </p>

            {/* Sliders Row: Duration (1-10s), Opacity (20-100%), Feathered Edge Blur (0-48px) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#C8BEE3] font-semibold">Duration</span>
                  <span className="font-mono-num font-bold text-[#F5C451]">
                    {animationDurationSec}s / 10s
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={MAX_GIFT_ANIMATION_SECONDS}
                  step={1}
                  value={animationDurationSec}
                  onChange={(e) => setAnimationDurationSec(Number(e.target.value))}
                  className="w-full accent-[#F5C451]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#C8BEE3] font-semibold">Transparency</span>
                  <span className="font-mono-num font-bold text-sky-300">
                    {Math.round(opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.02}
                  value={opacity}
                  onChange={(e) => setOpacity(Number(e.target.value))}
                  className="w-full accent-sky-400"
                />
                <div className="flex items-center gap-1 pt-0.5">
                  {[
                    { label: '45%', val: 0.45 },
                    { label: '75%', val: 0.75 },
                    { label: '88%', val: 0.88 },
                    { label: '100%', val: 1 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setOpacity(p.val)}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold cursor-pointer ${
                        Math.abs(opacity - p.val) < 0.03
                          ? 'bg-sky-500/30 text-sky-200 border border-sky-400/50'
                          : 'bg-white/6 text-[#9B8FC0]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#C8BEE3] font-semibold">4-Side Edge Blur</span>
                  <span className="font-mono-num font-bold text-[#C084FC]">{edgeBlurPx}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={80}
                  step={2}
                  value={edgeBlurPx}
                  onChange={(e) => setEdgeBlurPx(Number(e.target.value))}
                  className="w-full accent-[#C084FC]"
                />
                <p className="text-[9px] text-[#9B8FC0]">
                  Blurs top, bottom, left &amp; right edges so full-width animation merges into the room
                </p>
              </div>
            </div>

            {/* Layering (Behind vs Above Seats) + Screen Coverage (Half vs Full) + Blend */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-[#9B8FC0]">
                  Party Seat Layer
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#161029] border border-white/10">
                  <button
                    type="button"
                    onClick={() => setLayerMode('behind_seats')}
                    className={`min-h-[34px] rounded-lg text-[10px] font-bold cursor-pointer ${
                      layerMode === 'behind_seats'
                        ? 'bg-[#9B5CFF] text-white'
                        : 'text-[#B8AED1] hover:text-white'
                    }`}
                  >
                    Behind Seats
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayerMode('above_seats')}
                    className={`min-h-[34px] rounded-lg text-[10px] font-bold cursor-pointer ${
                      layerMode === 'above_seats'
                        ? 'bg-[#F5C451] text-[#140D04]'
                        : 'text-[#B8AED1] hover:text-white'
                    }`}
                  >
                    Above Seats
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-[#9B8FC0]">
                  Screen Size Mode
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#161029] border border-white/10">
                  <button
                    type="button"
                    onClick={() => setDisplayMode('half_screen')}
                    className={`min-h-[34px] rounded-lg text-[10px] font-bold cursor-pointer ${
                      displayMode === 'half_screen'
                        ? 'bg-[#F5C451] text-[#140D04]'
                        : 'text-[#B8AED1] hover:text-white'
                    }`}
                  >
                    Lower Zone
                  </button>
                  <button
                    type="button"
                    onClick={() => setDisplayMode('full_screen')}
                    className={`min-h-[34px] rounded-lg text-[10px] font-bold cursor-pointer flex items-center justify-center gap-1 ${
                      displayMode === 'full_screen'
                        ? 'bg-[#9B5CFF] text-white'
                        : 'text-[#B8AED1] hover:text-white'
                    }`}
                  >
                    <Maximize2 className="w-3 h-3" /> Full
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-[#9B8FC0]">
                  Black BG Removal
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#161029] border border-white/10">
                  <button
                    type="button"
                    onClick={() => setBlendMode('normal')}
                    className={`min-h-[34px] rounded-lg text-[10px] font-bold cursor-pointer ${
                      blendMode === 'normal'
                        ? 'bg-white/18 text-white'
                        : 'text-[#B8AED1] hover:text-white'
                    }`}
                  >
                    Normal
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlendMode('screen')}
                    className={`min-h-[34px] rounded-lg text-[10px] font-bold cursor-pointer ${
                      blendMode === 'screen'
                        ? 'bg-emerald-500 text-[#071A12]'
                        : 'text-[#B8AED1] hover:text-white'
                    }`}
                  >
                    Screen Glow
                  </button>
                </div>
              </div>
            </div>

            {/* Party 60% & Live 50% Lower Zone Height Fine-Tuning (only in Lower Zone mode) */}
            {displayMode === 'half_screen' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-white/8">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#C8BEE3] font-semibold">
                      Party Stage Height (Default 60%)
                    </span>
                    <span className="font-mono-num font-bold text-[#F5C451]">
                      Lower {partyHeightPercent}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={100}
                    step={5}
                    value={partyHeightPercent}
                    onChange={(e) => setPartyHeightPercent(Number(e.target.value))}
                    className="w-full accent-[#F5C451]"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#C8BEE3] font-semibold">
                      Live Stage Height (Default 50%)
                    </span>
                    <span className="font-mono-num font-bold text-[#C084FC]">
                      Lower {liveHeightPercent}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={100}
                    step={5}
                    value={liveHeightPercent}
                    onChange={(e) => setLiveHeightPercent(Number(e.target.value))}
                    className="w-full accent-[#C084FC]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Save & Permanent Delete Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs text-white cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#F5C451]"
              />
              Visible in Store &amp; Live Gift Tray
            </label>

            <div className="flex items-center gap-2 flex-wrap">
              {initialItem && onDelete && (
                confirmDeleteOpen ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={async () => {
                        setDeleting(true);
                        try {
                          await onDelete();
                        } finally {
                          setDeleting(false);
                          setConfirmDeleteOpen(false);
                        }
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {deleting ? 'Deleting...' : 'Confirm Permanent Delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen(false)}
                      className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="min-h-[42px] px-4 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/45 text-rose-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete Gift
                  </button>
                )
              )}

              <button
                type="submit"
                disabled={saving || uploadingAnim || uploadingThumb || deleting}
                className="min-h-[42px] px-6 rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:brightness-110 disabled:opacity-60 shadow-lg"
              >
                {saving ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                {saving ? 'Saving Gift...' : 'Save Gift Permanently'}
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Real-Time Room Stage Preview Simulator */}
        <div className="xl:col-span-5 flex flex-col items-center gap-2.5">
          <div className="w-full flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#0D0919] border border-white/10">
              <button
                type="button"
                onClick={() => setPreviewRoom('party')}
                className={`min-h-[32px] px-3 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                  previewRoom === 'party'
                    ? 'bg-[#9B5CFF] text-white'
                    : 'text-[#B8AED1] hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" /> Party ({partyHeightPercent}%)
              </button>
              <button
                type="button"
                onClick={() => setPreviewRoom('live')}
                className={`min-h-[32px] px-3 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                  previewRoom === 'live'
                    ? 'bg-[#F5C451] text-[#140D04]'
                    : 'text-[#B8AED1] hover:text-white'
                }`}
              >
                <Radio className="w-3.5 h-3.5" /> Live ({liveHeightPercent}%)
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowZoneGuide((g) => !g)}
                className={`min-h-[32px] px-2.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                  showZoneGuide
                    ? 'bg-[#F5C451]/15 border-[#F5C451]/45 text-[#F5C451]'
                    : 'bg-[#0D0919] border-white/10 text-[#9B8FC0]'
                }`}
              >
                Zone Guide
              </button>
              <button
                type="button"
                onClick={() => setReplayCount((c) => c + 1)}
                className="min-h-[32px] px-3 rounded-lg bg-[#0D0919] hover:bg-white/10 border border-white/15 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
              >
                <Play className="w-3 h-3 text-[#F5C451]" /> Replay
              </button>
            </div>
          </div>

          {/* Simulated Phone Room Stage */}
          <div className="relative w-full max-w-[300px] aspect-[9/16] rounded-[28px] overflow-hidden bg-[#0E091A] border-2 border-white/15 shadow-[0_18px_48px_rgba(0,0,0,0.6)] flex flex-col">
            {/* Background Stage */}
            <img
              src={previewRoom === 'party' ? ASSETS.coverRoyalPalace : ASSETS.soloSinger}
              alt="Room preview background"
              className="absolute inset-0 w-full h-full object-cover opacity-55"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090612] via-[#090612]/40 to-[#090612]/75" />

            {/* Top Mock Room Header */}
            <div className="relative z-10 px-3 pt-3 flex items-center justify-between">
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-black/55 border border-white/10">
                <span className="w-5 h-5 rounded-full bg-gradient-to-tr from-[#F5C451] to-[#9B5CFF] flex items-center justify-center text-[9px] font-bold text-[#140D04]">
                  H
                </span>
                <div>
                  <p className="text-[9px] font-bold text-white leading-tight">
                    {previewRoom === 'party' ? 'Royal Party Stage' : 'Solo Live Host'}
                  </p>
                  <p className="text-[8px] text-[#F5C451] font-mono-num">
                    {previewRoom === 'party' ? 'Party Preview' : 'Live Preview'}
                  </p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-lg bg-black/60 border border-white/10 text-[9px] font-mono-num text-[#E0D7F7]">
                {previewHeightPct}% · {layerMode === 'behind_seats' ? 'Behind' : 'Above'}
              </span>
            </div>

            {/* Active Gift Stage Animation Layer (EXACT component used in Live/Party Rooms!) */}
            <GiftStageAnimationPlayer
              gift={previewGift}
              senderName="Super Admin"
              roomContext={previewRoom}
              contained
              bottomOffsetPx={44}
              replayKey={replayCount}
              compactBanner
            />

            {/* Dashed Height Zone Guide (60% Party / 50% Live / 100% Full) */}
            {showZoneGuide && (
              <div
                style={
                  displayMode === 'full_screen'
                    ? { inset: 0 }
                    : {
                        left: 0,
                        right: 0,
                        bottom: '44px',
                        height: `${previewHeightPct}%`,
                      }
                }
                className="pointer-events-none absolute z-40 border-t-2 border-dashed border-[#F5C451]/70"
              >
                <span className="absolute right-2 -top-4 px-1.5 py-[1px] rounded bg-[#140D04]/90 border border-[#F5C451]/60 text-[8px] font-mono-num font-bold text-[#F5C451]">
                  {displayMode === 'full_screen'
                    ? 'FULL SCREEN (100% W × 100% H)'
                    : `FULL WIDTH · ${previewRoom === 'party' ? 'PARTY' : 'LIVE'} LOWER ${previewHeightPct}%`}
                </span>
              </div>
            )}

            {/* Simulated Party Seats (Upper 55%, top-aligned right below header, z-10) */}
            {previewRoom === 'party' ? (
              <div className="relative z-10 flex-1 px-3 pt-2 pb-2 flex flex-col justify-start gap-2 pointer-events-none">
                <div className="flex justify-center">
                  <div className="flex flex-col items-center">
                    <div className="w-10 h-10 rounded-full p-[1.5px] bg-gradient-to-tr from-[#F5C451] to-[#9B5CFF] flex items-center justify-center">
                      <div className="w-full h-full rounded-full bg-[#1C1433] flex items-center justify-center text-[#F5C451]">
                        <Crown className="w-4 h-4" />
                      </div>
                    </div>
                    <span className="text-[8px] font-bold text-white mt-0.5">Host</span>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((seatNum) => (
                    <div key={seatNum} className="flex flex-col items-center">
                      <div className="w-8 h-8 rounded-full bg-black/45 border border-white/25 flex items-center justify-center text-[#C8BEE3]">
                        <Mic className="w-3 h-3" />
                      </div>
                      <span className="text-[7px] text-[#D7CEF0] mt-0.5">
                        {seatNum === 1 ? 'VIP' : `Seat ${seatNum}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="relative z-10 flex-1 flex items-center justify-center pointer-events-none">
                <span className="px-3 py-1 rounded-full bg-black/40 border border-white/10 text-[10px] font-semibold text-white/80">
                  Live Video Stage
                </span>
              </div>
            )}

            {/* Simulated Transparent Single-Row Bottom Bar (44px tall) */}
            <div className="relative z-20 h-[44px] px-2.5 bg-gradient-to-t from-black/55 to-transparent flex items-center justify-between">
              <div className="flex items-center gap-1">
                <span className="w-6 h-6 rounded-lg bg-black/45 border border-white/15 flex items-center justify-center text-white text-[8px]">
                  Mic
                </span>
                <span className="w-6 h-6 rounded-lg bg-black/45 border border-white/15 flex items-center justify-center text-white text-[8px]">
                  Spk
                </span>
                <span className="w-6 h-6 rounded-lg bg-[#F5C451]/25 border border-[#F5C451]/50 flex items-center justify-center text-[#F5C451] text-[8px]">
                  Ctrl
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] text-[9px] font-extrabold">
                Gift
              </span>
            </div>
          </div>

          <p className="text-[10px] text-[#9B8FC0] text-center max-w-[300px]">
            Full Width · Opacity <span className="text-white font-mono-num">{Math.round(opacity * 100)}%</span> ·
            4-Side Blur <span className="text-white font-mono-num">{edgeBlurPx}px</span> ·{' '}
            {layerMode === 'behind_seats' ? 'Behind Seats' : 'Above Seats'} · Max{' '}
            <span className="text-[#F5C451] font-mono-num">{animationDurationSec}s</span>
          </p>
        </div>
      </div>
    </form>
  );
};
