import React, { useEffect, useRef, useState } from 'react';
import { CloudUpload, Film, Globe, Link2, Lock, Music2, Upload, X } from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { ASSETS } from '../data/angelCatalog';
import { uploadMediaToR2 } from '../services/r2Storage';
import type { Reel } from '../types/angel';

interface UploadReelModalProps {
  open: boolean;
  initialSoundTitle?: string;
  onClose: () => void;
  onPublished: (reel: Reel) => void;
}

export const UploadReelModal: React.FC<UploadReelModalProps> = ({
  open,
  initialSoundTitle = '',
  onClose,
  onPublished,
}) => {
  const { currentUser, firebaseUser, publishReel, showToast } = useAngelLive();

  const [caption, setCaption] = useState('');
  const [tagsText, setTagsText] = useState('AngelLive, Trending');
  const [musicTitle, setMusicTitle] = useState(initialSoundTitle);
  const [directVideoUrl, setDirectVideoUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>(ASSETS.reelDance);
  const [mediaType, setMediaType] = useState<'video' | 'image'>('image');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setMusicTitle(initialSoundTitle || '');
    }
  }, [open, initialSoundTitle]);

  if (!open) return null;

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const url = URL.createObjectURL(file);
    setSelectedFile(file);
    setDirectVideoUrl('');
    setPreviewUrl(url);
    setMediaType(isVideo ? 'video' : 'image');
    setUploadProgress(0);
  };

  const handleApplyDirectUrl = (val: string) => {
    setDirectVideoUrl(val);
    const trimmed = val.trim();
    if (/^https?:\/\/.+/i.test(trimmed)) {
      const looksLikeVideo = /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(trimmed);
      setSelectedFile(null);
      setPreviewUrl(trimmed);
      setMediaType(looksLikeVideo ? 'video' : 'image');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setUploadProgress(0);
    try {
      const tags = tagsText
        .split(/[,\s]+/)
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);

      const isLocalBlob = previewUrl.startsWith('blob:');
      let persistedUrl = previewUrl;
      let persistedType: 'video' | 'image' = mediaType;
      let keepLocalPreview = false;

      if (selectedFile && firebaseUser) {
        const r2Res = await uploadMediaToR2(selectedFile, 'reels', (pct) =>
          setUploadProgress(pct)
        );
        if (r2Res.uploaded && r2Res.publicUrl) {
          persistedUrl = r2Res.publicUrl;
          persistedType = mediaType;
        } else {
          // Graceful fallback if R2 bucket secrets aren't configured yet
          persistedUrl = ASSETS.reelDance;
          persistedType = 'image';
          keepLocalPreview = isLocalBlob;
          if (!r2Res.configured) {
            showToast(
              'R2 bucket keys not configured yet — preview saved for this session',
              'info'
            );
          } else {
            showToast(r2Res.error || 'R2 upload failed — saved session preview', 'error');
          }
        }
      } else if (isLocalBlob && firebaseUser) {
        persistedUrl = ASSETS.reelDance;
        persistedType = 'image';
        keepLocalPreview = true;
      }

      const created = await publishReel({
        caption,
        tags,
        musicTitle: musicTitle.trim() || `${currentUser.displayName} · Original Sound`,
        mediaUrl: persistedUrl,
        mediaType: persistedType,
        visibility,
        localPreviewUrl: keepLocalPreview ? previewUrl : undefined,
        localMediaType: keepLocalPreview ? mediaType : undefined,
      });

      setCaption('');
      setMusicTitle('');
      setDirectVideoUrl('');
      setSelectedFile(null);
      setUploadProgress(0);
      setPreviewUrl(ASSETS.reelDance);
      setMediaType('image');
      setVisibility('public');
      onPublished(created);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/10 p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-bold text-white">Create Short Video</h3>
            <p className="text-xs text-[#9B8FC0]">
              Uploads to Cloudflare R2 &amp; publishes to Angel Live
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload modal"
            className="min-h-[42px] min-w-[42px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#B8AED1] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Preview Stage */}
        <div className="relative h-48 rounded-2xl overflow-hidden bg-[#0B0814] border border-white/10 flex items-center justify-center">
          {mediaType === 'video' ? (
            <video
              key={previewUrl}
              src={previewUrl}
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <img
              src={previewUrl}
              alt="Video preview"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-black/65 backdrop-blur-md text-[11px] font-semibold text-white flex items-center gap-1.5">
            <Film className="w-3.5 h-3.5 text-[#F5C451]" />
            {mediaType === 'video' ? 'Video Ready' : 'Visual Ready'}
          </div>
          {submitting && selectedFile && uploadProgress > 0 && (
            <div className="absolute inset-x-3 bottom-10 rounded-xl bg-[#0D0918]/90 backdrop-blur-md border border-[#F5C451]/40 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-white">
                <span className="flex items-center gap-1.5">
                  <CloudUpload className="w-3.5 h-3.5 text-[#F5C451]" />
                  Uploading to R2...
                </span>
                <span className="font-mono-num text-[#F5C451]">{uploadProgress}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  style={{ width: `${uploadProgress}%` }}
                  className="h-full bg-gradient-to-r from-[#D99B26] to-[#F5C451] transition-all duration-200"
                />
              </div>
            </div>
          )}
        </div>

        {/* File Picker + Direct Video URL */}
        <div className="space-y-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,image/*"
            onChange={handleFilePick}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full min-h-[46px] rounded-xl border border-dashed border-[#F5C451]/45 bg-[#0D0918] hover:bg-[#19122B] text-xs font-semibold text-[#F5C451] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            {selectedFile ? selectedFile.name : 'Choose Video or Photo from Device'}
          </button>

          <div className="relative">
            <Link2 className="w-4 h-4 text-[#7E72A3] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="url"
              maxLength={480}
              value={directVideoUrl}
              onChange={(e) => handleApplyDirectUrl(e.target.value)}
              placeholder="Or paste a direct MP4 / WebM video URL..."
              className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#0D0918] border border-white/10 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Dance Stage', url: ASSETS.reelDance },
              { label: 'City Glow', url: ASSETS.reelCity },
              { label: 'Acoustic', url: ASSETS.soloSinger },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setDirectVideoUrl('');
                  setPreviewUrl(preset.url);
                  setMediaType('image');
                }}
                className={`rounded-xl overflow-hidden border text-[11px] font-medium cursor-pointer ${
                  previewUrl === preset.url
                    ? 'border-[#F5C451] text-[#F5C451]'
                    : 'border-white/10 text-[#9B8FC0]'
                }`}
              >
                <img
                  src={preset.url}
                  alt={preset.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-14 object-cover"
                />
                <span className="block py-1">{preset.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Caption */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[#C8BEE3]">Description</label>
          <textarea
            rows={3}
            required
            maxLength={320}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Write a caption for your video..."
            className="w-full p-3 rounded-xl bg-[#0D0918] border border-white/10 text-sm text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
          />
        </div>

        {/* Hashtags & Sound */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#C8BEE3]">Hashtags</label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="AngelLive, Dance"
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#0D0918] border border-white/10 text-xs text-white focus:outline-none focus:border-[#F5C451]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#C8BEE3] flex items-center gap-1">
              <Music2 className="w-3.5 h-3.5 text-[#C084FC]" />
              Sound / Audio
            </label>
            <input
              type="text"
              maxLength={100}
              value={musicTitle}
              onChange={(e) => setMusicTitle(e.target.value)}
              placeholder="Original Sound"
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#0D0918] border border-white/10 text-xs text-white focus:outline-none focus:border-[#F5C451]"
            />
          </div>
        </div>

        {/* Visibility Selector: Public vs Private */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[#C8BEE3]">Who can watch this video?</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setVisibility('public')}
              className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                visibility === 'public'
                  ? 'bg-[#F5C451]/15 border-[#F5C451] text-[#F5C451]'
                  : 'bg-[#0D0918] border-white/10 text-[#B8AED1] hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              Public
            </button>
            <button
              type="button"
              onClick={() => setVisibility('private')}
              className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                visibility === 'private'
                  ? 'bg-[#9B5CFF]/20 border-[#C084FC] text-[#E9D5FF]'
                  : 'bg-[#0D0918] border-white/10 text-[#B8AED1] hover:text-white'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              Private (Only Me)
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm hover:brightness-110 disabled:opacity-60 transition-all cursor-pointer"
        >
          {submitting
            ? 'Publishing...'
            : visibility === 'private'
            ? 'Save as Private Video'
            : 'Publish Video'}
        </button>
      </form>
    </div>
  );
};
