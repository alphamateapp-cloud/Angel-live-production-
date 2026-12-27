import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  FileText,
  Mail,
  Scale,
  ShieldAlert,
  ShieldCheck,
  UserX,
  X,
} from 'lucide-react';
import { ANGEL_LOGO_URL } from '../data/angelCatalog';
import {
  LEGAL_POLICIES,
  OFFICIAL_SUPPORT_EMAIL,
  getLegalPolicyById,
  getPublicPolicyUrl,
  type LegalPolicyDocument,
  type LegalPolicyId,
} from '../data/legalPolicies';

const POLICY_ICONS: Record<LegalPolicyId, React.ComponentType<{ className?: string }>> = {
  privacy: ShieldCheck,
  'account-deletion': UserX,
  'child-safety': ShieldAlert,
  terms: Scale,
};

interface PolicyDocumentBodyProps {
  policy: LegalPolicyDocument;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
}

const PolicyDocumentBody: React.FC<PolicyDocumentBodyProps> = ({
  policy,
  copiedKey,
  onCopy,
}) => {
  const externalDeletionUrl = getPublicPolicyUrl('/account-deletion');
  const mailtoDeleteHref = `mailto:${OFFICIAL_SUPPORT_EMAIL}?subject=${encodeURIComponent(
    'Angel Live Account Deletion Request'
  )}&body=${encodeURIComponent(
    'Hello Angel Live Support Team,\n\nI confirm that I want my Angel Live account permanently deleted.\n\n- Angel Live User ID: \n- Registered Email or Phone Number: \n\nThank you.'
  )}`;

  return (
    <div className="space-y-4 text-xs text-[#D5CCE8] leading-relaxed">
      {/* Header Metadata Card */}
      <div className="rounded-2xl bg-[#0D0918] border border-white/10 p-4 space-y-2">
        <h3 className="font-display text-sm sm:text-base font-extrabold text-[#F5C451] tracking-tight">
          {policy.fullTitle}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-[#B8AED1]">
          {policy.effectiveDate && (
            <div>
              <span className="text-[#8C7FB5]">Effective Date:</span>{' '}
              <span className="text-white font-semibold">{policy.effectiveDate}</span>
            </div>
          )}
          <div>
            <span className="text-[#8C7FB5]">Developer:</span>{' '}
            <span className="text-white font-semibold">{policy.developer}</span>
          </div>
          <div>
            <span className="text-[#8C7FB5]">Application:</span>{' '}
            <span className="text-white font-semibold">{policy.application}</span>
          </div>
          <div>
            <span className="text-[#8C7FB5]">Official Support:</span>{' '}
            <a
              href={`mailto:${OFFICIAL_SUPPORT_EMAIL}`}
              className="text-[#F5C451] font-semibold hover:underline break-all"
            >
              {OFFICIAL_SUPPORT_EMAIL}
            </a>
          </div>
        </div>
      </div>

      {/* Sections */}
      <div className="space-y-3.5">
        {policy.sections.map((section) => (
          <section
            key={section.heading}
            className="rounded-2xl bg-white/[0.025] border border-white/8 p-4 space-y-2"
          >
            <h4 className="text-[13px] font-bold text-white">{section.heading}</h4>

            {section.paragraphs?.map((para, idx) => (
              <p key={idx} className="text-xs text-[#CFC6E4] leading-relaxed">
                {para}
              </p>
            ))}

            {section.orderedSteps && (
              <ol className="list-decimal pl-5 space-y-1 text-xs text-[#CFC6E4]">
                {section.orderedSteps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            )}

            {section.bullets && (
              <ul className="list-disc pl-5 space-y-1 text-xs text-[#CFC6E4]">
                {section.bullets.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            )}

            {section.afterBullets?.map((para, idx) => (
              <p key={idx} className="text-xs text-[#CFC6E4] leading-relaxed pt-0.5">
                {para}
              </p>
            ))}

            {section.includeExternalDeletionUrl && (
              <div className="mt-2 rounded-xl bg-[#0D0918] border border-[#F5C451]/25 p-3 space-y-2">
                <p className="text-[11px] font-semibold text-[#F5C451]">
                  External Deletion Webpage:
                </p>
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={externalDeletionUrl}
                    className="text-[11px] text-white/90 hover:text-[#F5C451] underline break-all"
                  >
                    {externalDeletionUrl}
                  </a>
                  <button
                    type="button"
                    onClick={() => onCopy('deletion-url', externalDeletionUrl)}
                    className="min-h-[30px] px-2.5 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] font-bold text-[#F5C451] flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'deletion-url' ? (
                      <>
                        <Check className="w-3 h-3" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy URL
                      </>
                    )}
                  </button>
                </div>
                <div className="pt-1">
                  <a
                    href={mailtoDeleteHref}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-100 text-[11px] font-bold"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Email Account Deletion Request
                  </a>
                </div>
              </div>
            )}
          </section>
        ))}
      </div>

      {/* Closing Note */}
      {policy.closingNote && (
        <div className="rounded-2xl bg-[#F5C451]/10 border border-[#F5C451]/30 px-4 py-3 text-center">
          <p className="text-xs font-bold text-[#F5C451]">{policy.closingNote}</p>
        </div>
      )}

      {/* Official Support Contact Box */}
      <div className="rounded-2xl bg-[#0D0918] border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[#F5C451]/15 border border-[#F5C451]/30 flex items-center justify-center shrink-0">
            <Mail className="w-4 h-4 text-[#F5C451]" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] text-[#9B8FC0]">Official Support &amp; Safety Email</p>
            <a
              href={`mailto:${OFFICIAL_SUPPORT_EMAIL}`}
              className="text-xs font-bold text-white hover:text-[#F5C451] break-all"
            >
              {OFFICIAL_SUPPORT_EMAIL}
            </a>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onCopy('support-email', OFFICIAL_SUPPORT_EMAIL)}
          className="min-h-[34px] px-3 rounded-xl bg-white/8 hover:bg-white/15 text-[11px] font-bold text-[#F5C451] flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          {copiedKey === 'support-email' ? (
            <>
              <Check className="w-3.5 h-3.5" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              Copy Email
            </>
          )}
        </button>
      </div>
    </div>
  );
};

interface LegalPolicyModalProps {
  open: boolean;
  initialPolicyId?: LegalPolicyId;
  onClose: () => void;
  onAcceptTerms?: () => void;
}

export const LegalPolicyModal: React.FC<LegalPolicyModalProps> = ({
  open,
  initialPolicyId = 'privacy',
  onClose,
  onAcceptTerms,
}) => {
  const [activeId, setActiveId] = useState<LegalPolicyId>(initialPolicyId);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActiveId(initialPolicyId);
    }
  }, [open, initialPolicyId]);

  if (!open) return null;

  const activePolicy = getLegalPolicyById(activeId);
  const ActiveIcon = POLICY_ICONS[activeId];

  const handleCopy = (key: string, value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#151024] border border-white/12 shadow-2xl overflow-hidden"
      >
        {/* Top Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#F5C451]/15 border border-[#F5C451]/35 flex items-center justify-center shrink-0">
              <ActiveIcon className="w-4 h-4 text-[#F5C451]" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                {activePolicy.shortTitle}
              </h2>
              <p className="text-[11px] text-[#9B8FC0] truncate">{activePolicy.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal policy viewer"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 hover:bg-white/12 flex items-center justify-center text-[#B8AED1] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Policy Tabs */}
        <div className="px-4 py-2.5 bg-[#0D0918] border-b border-white/8 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {LEGAL_POLICIES.map((doc) => {
            const Icon = POLICY_ICONS[doc.id];
            const isActive = doc.id === activeId;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => setActiveId(doc.id)}
                className={`min-h-[34px] px-3 rounded-xl text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-[#F5C451] text-[#140D04]'
                    : 'bg-white/5 text-[#C8BEE3] hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {doc.shortTitle}
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <PolicyDocumentBody
            policy={activePolicy}
            copiedKey={copiedKey}
            onCopy={handleCopy}
          />
        </div>

        {/* Bottom Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-[#120D20] flex items-center justify-end gap-2 shrink-0">
          {onAcceptTerms ? (
            <button
              type="button"
              onClick={onAcceptTerms}
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-extrabold text-xs cursor-pointer"
            >
              Accept Terms &amp; Policies
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto min-h-[40px] px-6 rounded-xl bg-white/10 hover:bg-white/16 text-xs font-bold text-white cursor-pointer"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface LegalPublicPageProps {
  initialPolicyId: LegalPolicyId;
  onExitPublicPage: () => void;
}

export const LegalPublicPage: React.FC<LegalPublicPageProps> = ({
  initialPolicyId,
  onExitPublicPage,
}) => {
  const [activeId, setActiveId] = useState<LegalPolicyId>(initialPolicyId);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activePolicy = getLegalPolicyById(activeId);

  const handleSwitchPolicy = (id: LegalPolicyId) => {
    setActiveId(id);
    const nextDoc = getLegalPolicyById(id);
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', nextDoc.routePath);
    }
  };

  const handleCopy = (key: string, value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0814] text-white">
      <header className="sticky top-0 z-30 bg-[#110C20]/95 backdrop-blur-md border-b border-white/10">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={ANGEL_LOGO_URL}
              alt="Angel Live"
              referrerPolicy="no-referrer"
              className="w-8 h-8 object-contain shrink-0"
            />
            <div className="min-w-0">
              <p className="font-display text-sm font-extrabold text-[#F5C451] truncate">
                Angel Live Legal &amp; Safety
              </p>
              <p className="text-[11px] text-[#9B8FC0] truncate">
                Official Policies &amp; Standards
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onExitPublicPage}
            className="min-h-[36px] px-3 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Open App
          </button>
        </div>
        <div className="max-w-3xl mx-auto px-4 pb-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {LEGAL_POLICIES.map((doc) => {
            const Icon = POLICY_ICONS[doc.id];
            const isActive = doc.id === activeId;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => handleSwitchPolicy(doc.id)}
                className={`min-h-[34px] px-3 rounded-xl text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-[#F5C451] text-[#140D04]'
                    : 'bg-white/5 text-[#C8BEE3] hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {doc.shortTitle}
              </button>
            );
          })}
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 pb-14">
        <div className="rounded-3xl bg-[#151024] border border-white/10 p-4 sm:p-6">
          <div className="flex items-center gap-2 text-[#F5C451] mb-4">
            <FileText className="w-4 h-4" />
            <span className="text-xs font-bold uppercase tracking-wider">
              {activePolicy.shortTitle}
            </span>
          </div>
          <PolicyDocumentBody
            policy={activePolicy}
            copiedKey={copiedKey}
            onCopy={handleCopy}
          />
        </div>
      </main>
    </div>
  );
};
