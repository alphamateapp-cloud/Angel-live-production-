import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CloudUpload, Film, Globe, Link2, Lock, Music2, Upload, X } from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import { ASSETS } from '../data/angelCatalog';
import { uploadMediaToR2 } from '../services/r2Storage';
import type { Reel } from '../types/angel';

const MAX_VIDEO_UPLOAD_BYTES = 150 * 1024 * 1024; // 150 MB
const MAX_IMAGE_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const VIDEO_EXT_REGEX = /\.(mp4|mov|webm|m4v|3gp|3g2|mkv|avi|mpeg|mpg|ogv|ts)$/i;
const IMAGE_EXT_REGEX = /\.(jpg|jpeg|png|webp|gif|heic|heif)$/i;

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
  const [uploadError, setUploadError] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeBlobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (open) {
      setMusicTitle(initialSoundTitle || '');
      setUploadError('');
    }
  }, [open, initialSoundTitle]);

  useEffect(() => {
    return () => {
      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
        activeBlobUrlRef.current = null;
      }
    };
  }, []);

  if (!open) return null;

  const detectPickedMediaType = (file: File): 'video' | 'image' => {
    const mime = (file.type || '').toLowerCase();
    if (mime.startsWith('video/')) return 'video';
    if (mime.startsWith('image/')) return 'image';
    const name = file.name || '';
    if (VIDEO_EXT_REGEX.test(name)) return 'video';
    if (IMAGE_EXT_REGEX.test(name)) return 'image';
    // Default unknown gallery picks larger than 3MB to video
    return file.size > 3 * 1024 * 1024 ? 'video' : 'image';
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input so re-selecting the same file works after an error
    e.target.value = '';
    if (!file) return;

    setUploadError('');
    const detectedType = detectPickedMediaType(file);
    const maxBytes = detectedType === 'video' ? MAX_VIDEO_UPLOAD_BYTES : MAX_IMAGE_UPLOAD_BYTES;
    if (file.size <= 0) {
      setUploadError('Could not read the selected file. Please try picking it again.');
      return;
    }
    if (file.size > maxBytes) {
      const limitMb = Math.round(maxBytes / (1024 * 1024));
      setUploadError(
        `This ${detectedType} is ${(file.size / (1024 * 1024)).toFixed(1)}MB. Maximum allowed size is ${limitMb}MB.`
      );
      return;
    }

    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    activeBlobUrlRef.current = url;
    setSelectedFile(file);
    setDirectVideoUrl('');
    setPreviewUrl(url);
    setMediaType(detectedType);
    setUploadProgress(0);
  };

  const handleApplyDirectUrl = (val: string) => {
    setUploadError('');
    setDirectVideoUrl(val);
    const trimmed = val.trim();
    if (/^https?:\/\/.+/i.test(trimmed)) {
      const looksLikeVideo = /\.(mp4|webm|ogg|mov|m4v|3gp|mkv)(\?.*)?$/i.test(trimmed);
      setSelectedFile(null);
      setPreviewUrl(trimmed);
      setMediaType(looksLikeVideo ? 'video' : 'image');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setUploadError('');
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
        const r2Res = await uploadMediaToR2(
          selectedFile,
          'reels',
          (pct) => setUploadProgress(pct),
          mediaType
        );
        if (r2Res.uploaded && r2Res.publicUrl) {
          persistedUrl = r2Res.publicUrl;
          persistedType = mediaType;
        } else if (!r2Res.configured) {
          // Graceful fallback ONLY if R2 bucket secrets aren't configured yet
          persistedUrl = ASSETS.reelDance;
          persistedType = 'image';
          keepLocalPreview = isLocalBlob;
          showToast(
            'Cloud storage is not configured yet — preview saved for this session',
            'info'
          );
        } else {
          // Real upload failure: abort cleanly and let user retry instead of publishing stock image
          const errMsg =
            r2Res.error || 'Video upload failed. Please check your internet connection and try again.';
          setUploadError(errMsg);
          showToast(errMsg, 'error');
          setUploadProgress(0);
          return;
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

      if (!keepLocalPreview && activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
        activeBlobUrlRef.current = null;
      }
      setCaption('');
      setMusicTitle('');
      setDirectVideoUrl('');
      setSelectedFile(null);
      setUploadProgress(0);
      setUploadError('');
      setPreviewUrl(ASSETS.reelDance);
      setMediaType('image');
      setVisibility('public');
      onPublished(created);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not publish video. Please try again.';
      setUploadError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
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
            disabled={submitting}
            onClick={onClose}
            aria-label="Close upload modal"
            className="min-h-[42px] min-w-[42px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#B8AED1] disabled:opacity-40 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {uploadError && (
          <div className="rounded-xl bg-rose-950/70 border border-rose-500/45 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-100">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{uploadError}</p>
          </div>
        )}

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
