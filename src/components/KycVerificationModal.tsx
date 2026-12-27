import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileBadge,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAngelLive } from '../context/AngelLiveContext';
import type { KycDocumentType } from '../types/angel';

interface KycVerificationModalProps {
  open: boolean;
  onClose: () => void;
}

const DOC_TYPES: { id: KycDocumentType; label: string; placeholder: string }[] = [
  { id: 'cnic', label: 'CNIC / National ID', placeholder: 'e.g. 35202-1234567-1' },
  { id: 'passport', label: 'Passport', placeholder: 'e.g. AB1234567' },
  { id: 'driving_license', label: 'Driving License', placeholder: 'e.g. DL-90871234' },
];

export const KycVerificationModal: React.FC<KycVerificationModalProps> = ({ open, onClose }) => {
  const { currentUser, myKycRequest, submitKycRequest } = useAngelLive();

  const [fullName, setFullName] = useState(currentUser.displayName || '');
  const [documentType, setDocumentType] = useState<KycDocumentType>('cnic');
  const [documentNumber, setDocumentNumber] = useState('');
  const [country, setCountry] = useState(currentUser.country || 'Pakistan');
  const [idDocNote, setIdDocNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const status = currentUser.kycStatus || myKycRequest?.status || 'unverified';
  const selectedDocMeta = DOC_TYPES.find((d) => d.id === documentType) || DOC_TYPES[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const ok = await submitKycRequest({
        fullName,
        documentType,
        documentNumber,
        country,
        idDocNote,
      });
      if (ok) {
        setDocumentNumber('');
        setIdDocNote('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#140E24] border border-white/10 p-6 space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center">
              <FileBadge className="w-5 h-5 text-emerald-300" />
            </span>
            <div>
              <h3 className="font-display text-base font-bold text-white">KYC Identity Verification</h3>
              <p className="text-[11px] text-[#9B8FC0]">Verify your ID for secure withdrawals</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close KYC verification"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#B8AED1] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status Card */}
        {status === 'verified' && (
          <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/35 p-4 space-y-2">
            <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>KYC Verified</span>
            </div>
            <p className="text-xs text-emerald-100/85 leading-relaxed">
              Your identity has been verified by Angel Live administration. You have full access to
              host withdrawals and verified badge status.
            </p>
            {myKycRequest && (
              <div className="pt-2 border-t border-emerald-500/20 text-[11px] text-emerald-200/80 space-y-0.5">
                <p>Full Name: {myKycRequest.fullName}</p>
                <p>
                  Document: {myKycRequest.documentType.toUpperCase()} · {myKycRequest.documentNumber}
                </p>
              </div>
            )}
          </div>
        )}

        {status === 'pending' && (
          <div className="rounded-2xl bg-amber-500/12 border border-amber-500/35 p-4 space-y-2">
            <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
              <Clock className="w-5 h-5 shrink-0" />
              <span>Verification Under Review</span>
            </div>
            <p className="text-xs text-amber-100/85 leading-relaxed">
              Your KYC documents have been submitted and are currently pending Super Admin review.
            </p>
            {myKycRequest && (
              <div className="pt-2 border-t border-amber-500/20 text-[11px] text-amber-200/80 space-y-0.5">
                <p>Full Name: {myKycRequest.fullName}</p>
                <p>
                  Document: {myKycRequest.documentType.toUpperCase()} · {myKycRequest.documentNumber}
                </p>
                <p>Country: {myKycRequest.country}</p>
              </div>
            )}
          </div>
        )}

        {status === 'rejected' && (
          <div className="rounded-2xl bg-rose-500/12 border border-rose-500/35 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-rose-300 font-bold text-sm">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>Previous KYC Rejected</span>
            </div>
            <p className="text-xs text-rose-100/90 leading-relaxed">
              {myKycRequest?.rejectionReason ||
                'Your previous submission could not be verified. Please re-submit with accurate details.'}
            </p>
          </div>
        )}

        {/* Submission Form (shown if unverified or rejected) */}
        {(status === 'unverified' || status === 'rejected') && (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#C8BEE3]">Legal Full Name</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Name exactly as shown on your ID"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#C8BEE3]">Document Type</label>
              <div className="grid grid-cols-3 gap-2">
                {DOC_TYPES.map((dt) => (
                  <button
                    key={dt.id}
                    type="button"
                    onClick={() => setDocumentType(dt.id)}
                    className={`min-h-[42px] px-2 rounded-xl border text-[11px] font-bold transition-all cursor-pointer ${
                      documentType === dt.id
                        ? 'bg-[#F5C451]/18 border-[#F5C451] text-[#F5C451]'
                        : 'bg-[#0B0814] border-white/10 text-[#B8AED1] hover:border-white/25'
                    }`}
                  >
                    {dt.id === 'cnic' ? 'CNIC' : dt.id === 'passport' ? 'Passport' : 'License'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#C8BEE3]">
                  {selectedDocMeta.label} No.
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={40}
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  placeholder={selectedDocMeta.placeholder}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs font-mono-num text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#C8BEE3]">Country</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={48}
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="Pakistan"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#C8BEE3]">
                Verification Note / Contact (Optional)
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={idDocNote}
                onChange={(e) => setIdDocNote(e.target.value)}
                placeholder="Optional EasyPaisa/JazzCash registered mobile or note for verification..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0814] border border-white/12 text-xs text-white placeholder:text-[#7E72A3] focus:outline-none focus:border-[#F5C451] resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-bold text-sm flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-60 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              {submitting ? 'Submitting KYC...' : 'Submit KYC for Verification'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
