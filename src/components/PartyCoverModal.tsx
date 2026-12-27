import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Image as ImageIcon, Link2, Loader2, Upload, X } from 'lucide-react';
import { PARTY_COVER_THEMES } from '../data/angelCatalog';
import { uploadMediaToR2 } from '../services/r2Storage';

interface PartyCoverModalProps {
  open: boolean;
  onClose: () => void;
  currentCoverUrl: string;
  onSelectTheme: (url: string) => void;
  onSelectDevicePhoto: (localObjectUrl: string) => void;
}

export const PartyCoverModal: React.FC<PartyCoverModalProps> = ({
  open,
  onClose,
  currentCoverUrl,
  onSelectTheme,
  onSelectDevicePhoto,
}) => {
  const [customUrl, setCustomUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleApplyUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customUrl.trim();
    if (!/^https?:\/\/.+/i.test(trimmed)) return;
    onSelectTheme(trimmed);
    setCustomUrl('');
    onClose();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploadingPhoto(true);
    try {
      const r2Res = await uploadMediaToR2(file, 'covers');
      if (r2Res.uploaded && r2Res.publicUrl) {
        onSelectTheme(r2Res.publicUrl);
      } else {
        const localUrl = URL.createObjectURL(file);
        onSelectDevicePhoto(localUrl);
      }
      onClose();
    } finally {
      setUploadingPhoto(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 70, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 70, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[86vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#140E24] border border-white/12 p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#D99B26] to-[#F5C451] text-[#140D04] flex items-center justify-center">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base sm:text-lg font-bold text-white">
                Party Cover Themes
              </h3>
              <p className="text-[11px] text-[#C8BEE3]">
                Switch background theme or upload a custom photo live
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close theme picker"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#D7CEF0] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 6 Curated Cover Themes */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {PARTY_COVER_THEMES.map((theme) => {
            const active = currentCoverUrl === theme.url;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => {
                  onSelectTheme(theme.url);
                  onClose();
                }}
                className={`group relative rounded-2xl overflow-hidden border text-left transition-all cursor-pointer ${
                  active
                    ? 'border-[#F5C451] ring-2 ring-[#F5C451]/40'
                    : 'border-white/10 hover:border-white/30'
                }`}
              >
                <div className="relative h-20 w-full overflow-hidden">
                  <img
                    src={theme.url}
                    alt={theme.label}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D0918]/90 via-transparent to-transparent" />
                  {active && (
                    <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#F5C451] text-[#140D04] flex items-center justify-center shadow">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                  <span className="absolute bottom-1.5 left-2 right-2 text-[11px] font-bold text-white truncate">
                    {theme.label}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Custom Cover Photo from Device */}
        <div className="space-y-2 pt-1 border-t border-white/10">
          <p className="text-xs font-semibold text-[#E4DCF7]">Custom Cover Photo</p>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploadingPhoto}
            onClick={() => fileRef.current?.click()}
            className="w-full min-h-[44px] rounded-xl bg-[#9B5CFF]/20 hover:bg-[#9B5CFF]/30 border border-dashed border-[#C084FC]/60 text-xs font-bold text-white flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
          >
            {uploadingPhoto ? (
              <Loader2 className="w-4 h-4 text-[#F5C451] animate-spin" />
            ) : (
              <Upload className="w-4 h-4 text-[#F5C451]" />
            )}
            {uploadingPhoto ? 'Uploading Cover Photo...' : 'Choose Custom Photo from Device'}
          </button>

          <form onSubmit={handleApplyUrl} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Link2 className="w-3.5 h-3.5 text-[#7E72A3] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                maxLength={480}
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="Or paste custom cover URL (https://...)"
                className="w-full min-h-[40px] pl-8 pr-3 rounded-xl bg-[#0C0818] border border-white/10 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
              />
            </div>
            <button
              type="submit"
              className="min-h-[40px] px-3.5 rounded-xl bg-[#F5C451] text-[#140D04] text-xs font-bold cursor-pointer"
            >
              Apply
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
};
