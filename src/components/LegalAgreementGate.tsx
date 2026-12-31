import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  CheckCircle2,
  FileText,
  Lock,
  LogOut,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  computeAgreementHash,
  formatLegalTimestamp,
  getClientLocale,
  getUserAgentSummary,
  LEGAL_AGREEMENT_VERSION,
  LEGAL_APP_NAME,
  LEGAL_ARTICLES,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_JURISDICTION,
  LEGAL_LAWYER_REVIEW_NOTE,
  LEGAL_PROVIDER_NAME,
  PHILIPPINE_LAWS_APPLIED,
  type LegalAcceptanceRecord,
  type LegalCategory,
} from '../utils/legalAgreement';
import { BrandLogo } from './Logos';
import {
  HumanVerificationWidget,
  type HumanVerificationResult,
} from './HumanVerificationWidget';

type CategoryFilter = 'all' | LegalCategory;

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'All Articles' },
  { id: 'terms', label: 'Terms' },
  { id: 'privacy', label: 'Data Privacy' },
  { id: 'laws', label: 'PH Laws' },
  { id: 'security', label: 'Anti-Bot & Security' },
];

interface LegalAgreementGateProps {
  uid: string;
  accountLabel?: string;
  onAcceptAndLock: (record: LegalAcceptanceRecord) => Promise<void>;
  onSignOut: () => void;
}

export const LegalAgreementGate: React.FC<LegalAgreementGateProps> = ({
  uid,
  accountLabel,
  onAcceptAndLock,
  onSignOut,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const consentSectionRef = useRef<HTMLDivElement | null>(null);

  const [category, setCategory] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [agreementHash, setAgreementHash] = useState<string>('');
  const [reachedBottom, setReachedBottom] = useState(false);

  const [termsChecked, setTermsChecked] = useState(false);
  const [privacyChecked, setPrivacyChecked] = useState(false);
  const [antiBotChecked, setAntiBotChecked] = useState(false);
  const [humanResult, setHumanResult] = useState<HumanVerificationResult | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void computeAgreementHash().then((hash) => {
      if (active) setAgreementHash(hash);
    });
    return () => {
      active = false;
    };
  }, []);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return LEGAL_ARTICLES.filter((article) => {
      const catOk = category === 'all' || article.category === category;
      if (!catOk) return false;
      if (!q) return true;
      return (
        article.articleNumber.toLowerCase().includes(q) ||
        article.title.toLowerCase().includes(q) ||
        article.summary.toLowerCase().includes(q) ||
        article.lawsReferenced.some((law) => law.toLowerCase().includes(q)) ||
        article.paragraphs.some((p) => p.toLowerCase().includes(q)) ||
        (article.bullets?.some((b) => b.toLowerCase().includes(q)) ?? false)
      );
    });
  }, [category, searchQuery]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) {
      setReachedBottom(true);
    }
  };

  const scrollToConsent = () => {
    consentSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setReachedBottom(true);
  };

  const canSubmit =
    termsChecked &&
    privacyChecked &&
    antiBotChecked &&
    Boolean(humanResult?.humanToken) &&
    Boolean(agreementHash) &&
    !submitting;

  const handleAccept = async () => {
    if (!canSubmit || !humanResult) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      // Double-check the server-signed human verification receipt before locking
      const verifyRes = await fetch('/api/security/verify-human-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ humanToken: humanResult.humanToken }),
      });
      const verifyData = (await verifyRes.json()) as {
        valid?: boolean;
        humanTokenHash?: string;
        error?: string;
      };
      if (!verifyRes.ok || !verifyData.valid) {
        setHumanResult(null);
        setSubmitError(
          verifyData.error || 'Your human verification expired. Please complete it again.'
        );
        return;
      }

      const finalHash = agreementHash || (await computeAgreementHash());
      const record: LegalAcceptanceRecord = {
        ownerId: uid,
        version: LEGAL_AGREEMENT_VERSION,
        agreementHash: finalHash,
        termsAccepted: true,
        privacyAccepted: true,
        financialAndAntiBotAccepted: true,
        humanVerified: true,
        humanVerificationHash: (verifyData.humanTokenHash || humanResult.humanTokenHash).slice(
          0,
          128
        ),
        humanChallengeKind: humanResult.kind,
        userAgentSummary: getUserAgentSummary(),
        locale: getClientLocale(),
        locked: true,
        acceptedAtIso: new Date().toISOString(),
        source: 'local',
      };

      await onAcceptAndLock(record);
    } catch {
      setSubmitError('Could not record your agreement right now. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-100 dark:bg-[#070C17] text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden">
      {/* Top sticky header */}
      <header className="shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B1220]/95 backdrop-blur-sm px-4 sm:px-6 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo className="w-9 h-9 shrink-0 shadow-sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">
                  Terms, Data Privacy &amp; Governing Laws
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-sky-500/35 bg-sky-500/10 text-[10px] font-semibold text-sky-700 dark:text-sky-300 whitespace-nowrap">
                  <Scale className="w-3 h-3" />
                  Philippines
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Version {LEGAL_AGREEMENT_VERSION} · Effective {LEGAL_EFFECTIVE_DATE} · Required
                before accessing {LEGAL_APP_NAME}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={scrollToConsent}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <ArrowDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Jump to Agreement</span>
              <span className="sm:hidden">Agree</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main scrollable body */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 pb-[calc(2rem+env(safe-area-inset-bottom))]"
      >
        <div className="max-w-5xl mx-auto space-y-5">
          {/* Lock banner */}
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-200">
                  Agreement Lock Notice — Read Carefully Before Accepting
                </p>
                <p className="text-[11px] sm:text-xs text-amber-800/90 dark:text-amber-200/80 leading-relaxed">
                  Once you accept these Articles and pass the human check, your consent record is
                  permanently locked with a timestamp and document fingerprint and cannot be edited
                  or deleted{accountLabel ? ` for ${accountLabel}` : ''}.
                </p>
              </div>
            </div>
            {agreementHash && (
              <div className="shrink-0 rounded-lg border border-amber-500/30 bg-white/60 dark:bg-slate-950/60 px-2.5 py-1.5 text-[10px] font-mono text-slate-700 dark:text-slate-300">
                SHA-256: {agreementHash.slice(0, 12)}…{agreementHash.slice(-6)}
              </div>
            )}
          </div>

          {/* Applicable Philippine Laws grid */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <Scale className="w-4 h-4 text-sky-500" />
              <h2 className="text-xs sm:text-sm font-semibold">
                Philippine Laws &amp; Statutes Applied ({LEGAL_JURISDICTION})
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800">
              {PHILIPPINE_LAWS_APPLIED.map((law) => (
                <div key={law.citation} className="bg-white dark:bg-[#0F172A] p-3 space-y-1">
                  <p className="text-[11px] font-bold text-sky-600 dark:text-sky-400">
                    {law.citation}
                  </p>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                    {law.title}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {law.relevance}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Filter & Search bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors border ${
                    category === tab.id
                      ? 'bg-sky-600 border-sky-600 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search articles or RA laws..."
                className="w-full min-h-[36px] pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          {/* 14 Articles */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {filteredArticles.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No articles match &ldquo;{searchQuery}&rdquo;. Try searching &ldquo;RA 10173&rdquo;
                or &ldquo;privacy&rdquo;.
              </div>
            ) : (
              filteredArticles.map((article) => (
                <article key={article.id} className="p-4 sm:p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                      <span className="text-sky-600 dark:text-sky-400 mr-1.5">
                        {article.articleNumber}.
                      </span>
                      {article.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {article.lawsReferenced.map((law) => (
                        <span
                          key={law}
                          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                        >
                          {law}
                        </span>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {article.summary}
                  </p>
                  <div className="space-y-2">
                    {article.paragraphs.map((p, idx) => (
                      <p
                        key={idx}
                        className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                      >
                        {p}
                      </p>
                    ))}
                  </div>
                  {article.bullets && article.bullets.length > 0 && (
                    <ul className="space-y-1.5 pl-4 list-disc text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {article.bullets.map((b, idx) => (
                        <li key={idx}>{b}</li>
                      ))}
                    </ul>
                  )}
                </article>
              ))
            )}
          </div>

          {/* Attorney review notice */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3.5 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
            {LEGAL_LAWYER_REVIEW_NOTE}
          </div>

          {/* Confirmation & Human Verification Panel */}
          <section
            ref={consentSectionRef}
            className="rounded-2xl border-2 border-sky-500/40 bg-white dark:bg-[#0F172A] p-4 sm:p-6 space-y-4 shadow-lg"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-sky-500" />
                <h2 className="text-sm sm:text-base font-bold">
                  Required Consent &amp; Human Verification
                </h2>
              </div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {reachedBottom ? 'All sections reviewed' : 'Scroll to review all 14 Articles'}
              </span>
            </div>

            <div className="space-y-2.5">
              <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-900/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={termsChecked}
                  onChange={(e) => setTermsChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-400 text-sky-600 focus:ring-sky-500 cursor-pointer shrink-0"
                />
                <span className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  <strong>Terms &amp; Articles Agreement:</strong> I have read and agree to Articles
                  I–XIV of the {LEGAL_APP_NAME} Terms &amp; Conditions ({LEGAL_PROVIDER_NAME}),
                  governed by the laws of the {LEGAL_JURISDICTION}, and I understand my acceptance
                  record will be <strong>permanently locked and cannot be edited or deleted</strong>.
                </span>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-900/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={privacyChecked}
                  onChange={(e) => setPrivacyChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-400 text-sky-600 focus:ring-sky-500 cursor-pointer shrink-0"
                />
                <span className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  <strong>Data Privacy Consent (RA 10173):</strong> I consent to the collection,
                  encrypted storage, and cross-border processing of my account data as described in
                  Articles III–VI, and I acknowledge my Data Subject rights before the National
                  Privacy Commission (NPC).
                </span>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-900/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={antiBotChecked}
                  onChange={(e) => setAntiBotChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-400 text-sky-600 focus:ring-sky-500 cursor-pointer shrink-0"
                />
                <span className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  <strong>Financial Disclaimer &amp; Anti-Bot Declaration (RA 10175 / RA 11765):</strong>{' '}
                  I acknowledge that {LEGAL_APP_NAME} (including AI stock tips and FX quotes) does
                  not provide licensed financial advice, and I confirm I am a human user who will
                  not use bots, scrapers, or unauthorized automated AI agents.
                </span>
              </label>
            </div>

            <HumanVerificationWidget
              verified={humanResult}
              onVerified={setHumanResult}
              onClear={() => setHumanResult(null)}
            />

            {submitError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Complete all 3 checkboxes and human verification to unlock {LEGAL_APP_NAME}.
              </p>
              <button
                type="button"
                onClick={() => void handleAccept()}
                disabled={!canSubmit}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-400 dark:disabled:bg-slate-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shadow-sm"
              >
                <Lock className="w-4 h-4" />
                <span>{submitting ? 'Locking Agreement...' : 'Accept & Permanently Lock'}</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

interface LegalAgreementReadOnlyViewProps {
  acceptedRecord: LegalAcceptanceRecord | null;
}

export const LegalAgreementReadOnlyView: React.FC<LegalAgreementReadOnlyViewProps> = ({
  acceptedRecord,
}) => {
  const [category, setCategory] = useState<CategoryFilter>('all');

  const visibleArticles = useMemo(
    () =>
      LEGAL_ARTICLES.filter((a) => category === 'all' || a.category === category),
    [category]
  );

  return (
    <div className="space-y-3.5">
      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>Version {LEGAL_AGREEMENT_VERSION}</span>
        <span>·</span>
        <span>Effective {LEGAL_EFFECTIVE_DATE}</span>
        <span>·</span>
        <span>{LEGAL_PROVIDER_NAME}</span>
        <span>·</span>
        <span>{LEGAL_JURISDICTION}</span>
      </div>

      {/* Immutable Locked Acceptance Receipt */}
      {acceptedRecord ? (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Accepted &amp; Permanently Locked (Read-Only)</span>
            </p>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-3 h-3" />
              Human Verified
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-emerald-900/90 dark:text-emerald-100/85">
            <div>
              <span className="opacity-70">Date: </span>
              <span className="font-medium">{formatLegalTimestamp(acceptedRecord.acceptedAtIso)}</span>
            </div>
            <div>
              <span className="opacity-70">Storage: </span>
              <span className="font-medium">
                {acceptedRecord.source === 'laptop-server' || acceptedRecord.source === 'firestore'
                  ? 'Saved on Laptop Database Server'
                  : 'Locked Local Record'}
              </span>
            </div>
            <div className="sm:col-span-2 font-mono text-[10px] break-all opacity-90">
              Document SHA-256: {acceptedRecord.agreementHash}
            </div>
          </div>
          <p className="text-[10px] text-emerald-800/80 dark:text-emerald-200/75 leading-relaxed">
            This accepted agreement cannot be edited, unchecked, or deleted. Any future updates will
            be issued under a new agreement version.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
          <FileText className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Preview mode. After signing in, you will be asked to check your agreement and pass the
            human verification before accessing {LEGAL_APP_NAME}.
          </span>
        </div>
      )}

      {/* Category filters */}
      <div className="flex flex-wrap gap-1.5">
        {CATEGORY_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setCategory(tab.id)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer border transition-colors ${
              category === tab.id
                ? 'bg-sky-600 border-sky-600 text-white'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Articles list */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
        {visibleArticles.map((article) => (
          <section key={article.id} className="p-3.5 bg-white/60 dark:bg-slate-900/40 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {article.articleNumber}. {article.title}
              </h3>
              <div className="flex flex-wrap gap-1">
                {article.lawsReferenced.map((law) => (
                  <span
                    key={law}
                    className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[9px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {law}
                  </span>
                ))}
              </div>
            </div>
            {article.paragraphs.map((p, idx) => (
              <p key={idx} className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {p}
              </p>
            ))}
            {article.bullets && (
              <ul className="pl-4 list-disc space-y-1 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {article.bullets.map((b, idx) => (
                  <li key={idx}>{b}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      {/* Philippine Laws Summary */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 space-y-2">
        <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
          <Scale className="w-3.5 h-3.5 text-sky-500" />
          Philippine Statutes Referenced
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {PHILIPPINE_LAWS_APPLIED.map((law) => (
            <div key={law.citation} className="text-[10px] text-slate-600 dark:text-slate-400">
              <strong className="text-slate-800 dark:text-slate-200">{law.citation}:</strong>{' '}
              {law.title}
            </div>
          ))}
        </div>
      </div>

      <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
        {LEGAL_LAWYER_REVIEW_NOTE}
      </p>
    </div>
  );
};
