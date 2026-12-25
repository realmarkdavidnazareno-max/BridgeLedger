import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Copy,
  FileText,
  HelpCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  APP_RELEASES,
  APP_VERSION,
  compareVersions,
  filterHelpTopics,
  loadTermsAcceptedAt,
  saveTermsAcceptedAt,
  TERMS_EFFECTIVE_DATE,
  TERMS_SECTIONS,
  type UpdateSettings,
} from '../utils/appUpdates';

export type SupportInfoTab = 'updates' | 'help' | 'terms';

interface SupportInfoModalProps {
  open: boolean;
  initialTab?: SupportInfoTab;
  onClose: () => void;
  updateSettings: UpdateSettings;
  onChangeUpdateSettings: (patch: Partial<UpdateSettings>) => void;
  onMarkUpdatesRead: () => void;
  onOpenPrivacy?: () => void;
  onCheckForUpdate?: () => Promise<string>;
}

const MODAL_TABS: Array<{
  id: SupportInfoTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'updates', label: "What's New", icon: Sparkles },
  { id: 'help', label: 'Get Help', icon: HelpCircle },
  { id: 'terms', label: 'Terms', icon: FileText },
];

export const SupportInfoModal: React.FC<SupportInfoModalProps> = ({
  open,
  initialTab = 'updates',
  onClose,
  updateSettings,
  onChangeUpdateSettings,
  onMarkUpdatesRead,
  onOpenPrivacy,
  onCheckForUpdate,
}) => {
  const [activeTab, setActiveTab] = useState<SupportInfoTab>(initialTab);
  const [helpQuery, setHelpQuery] = useState('');
  const [expandedTopicId, setExpandedTopicId] = useState<string | null>('swipe-overview');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateCheckMessage, setUpdateCheckMessage] = useState<string | null>(null);
  const [termsAcceptedAt, setTermsAcceptedAt] = useState<string | null>(() => loadTermsAcceptedAt());

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setUpdateCheckMessage(null);
    setCopiedSummary(false);
  }, [open, initialTab]);

  const filteredTopics = useMemo(() => filterHelpTopics(helpQuery), [helpQuery]);

  const hasUnread =
    !updateSettings.lastSeenVersion ||
    compareVersions(APP_VERSION, updateSettings.lastSeenVersion) > 0;

  if (!open) return null;

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    setUpdateCheckMessage(null);
    try {
      if (onCheckForUpdate) {
        const msg = await onCheckForUpdate();
        setUpdateCheckMessage(msg);
      } else {
        setUpdateCheckMessage(`You are on BudgetLedger version ${APP_VERSION} (up to date).`);
      }
    } catch {
      setUpdateCheckMessage('Could not check right now. Check your connection and try again.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleCopyHelpSummary = async () => {
    const summary = [
      'BudgetLedger Support Summary',
      `Version: ${APP_VERSION}`,
      `Date: ${new Date().toISOString().slice(0, 10)}`,
      `Online: ${typeof navigator !== 'undefined' && navigator.onLine ? 'Yes' : 'No'}`,
      'Developer: Nazareno Finance Industry',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2600);
    } catch {
      setCopiedSummary(false);
    }
  };

  const handleAcceptTerms = () => {
    const iso = new Date().toISOString();
    saveTermsAcceptedAt(iso);
    setTermsAcceptedAt(iso);
  };

  const formatAcceptedDate = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="support-info-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bl-popover-enter w-full sm:max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="support-info-modal-title"
              className="text-sm font-bold text-slate-900 dark:text-slate-50 truncate"
            >
              {activeTab === 'updates'
                ? "What's New & Update Settings"
                : activeTab === 'help'
                  ? 'Get Help'
                  : 'Terms & Conditions'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              BudgetLedger · Version {APP_VERSION} · Nazareno Finance Industry
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help, terms and updates dialog"
            className="min-h-[40px] min-w-[40px] -mr-1.5 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div
          role="tablist"
          aria-label="Help, terms, and updates sections"
          className="px-4 pt-3 pb-1 border-b border-slate-200 dark:border-slate-800 shrink-0"
        >
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
            {MODAL_TABS.map(({ id, label, icon: Icon }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(id)}
                  className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    selected
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* WHAT'S NEW & UPDATE SETTINGS TAB */}
          {activeTab === 'updates' && (
            <>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {hasUnread
                        ? `New in Version ${APP_VERSION}`
                        : `You are up to date on Version ${APP_VERSION}`}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      {hasUnread
                        ? 'Review the latest improvements below, then mark them as read.'
                        : 'Check anytime for fresh updates or adjust your update reminders below.'}
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-semibold shrink-0 ${
                      hasUnread
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {hasUnread ? 'New' : 'Current'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCheckUpdates()}
                    disabled={checkingUpdate}
                    className="bl-accent-btn flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-semibold disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                    <span>{checkingUpdate ? 'Checking...' : 'Check for Updates'}</span>
                  </button>
                  {hasUnread && (
                    <button
                      type="button"
                      onClick={onMarkUpdatesRead}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Mark All as Read</span>
                    </button>
                  )}
                </div>

                {updateCheckMessage && (
                  <p
                    role="status"
                    className="text-[11px] font-medium text-sky-700 dark:text-sky-300"
                  >
                    {updateCheckMessage}
                  </p>
                )}
              </div>

              {/* Update Notification Settings */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 px-0.5">
                  Update Notification Settings
                </h3>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={updateSettings.autoNotifyUpdates}
                    onClick={() =>
                      onChangeUpdateSettings({
                        autoNotifyUpdates: !updateSettings.autoNotifyUpdates,
                      })
                    }
                    className="w-full min-h-[56px] flex items-center justify-between gap-3 px-3.5 py-3 text-left bg-white/60 dark:bg-slate-900/40 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Notify me when the app updates
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Pop up a banner showing what is new after each release
                      </p>
                    </div>
                    <span
                      className={`w-10 h-6 rounded-full p-0.5 shrink-0 transition-colors ${
                        updateSettings.autoNotifyUpdates
                          ? 'bg-sky-500'
                          : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          updateSettings.autoNotifyUpdates ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={updateSettings.showUpdateBadge}
                    onClick={() =>
                      onChangeUpdateSettings({
                        showUpdateBadge: !updateSettings.showUpdateBadge,
                      })
                    }
                    className="w-full min-h-[56px] flex items-center justify-between gap-3 px-3.5 py-3 text-left bg-white/60 dark:bg-slate-900/40 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Show unread update marker in menu
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Highlight What&apos;s New until you open the latest notes
                      </p>
                    </div>
                    <span
                      className={`w-10 h-6 rounded-full p-0.5 shrink-0 transition-colors ${
                        updateSettings.showUpdateBadge
                          ? 'bg-sky-500'
                          : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          updateSettings.showUpdateBadge ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>

              {/* Release Notes Timeline */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 px-0.5">
                  Release History
                </h3>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {APP_RELEASES.map((release) => {
                    const isNew =
                      !updateSettings.lastSeenVersion ||
                      compareVersions(release.version, updateSettings.lastSeenVersion) > 0;
                    return (
                      <article
                        key={release.version}
                        className="p-3.5 bg-white/50 dark:bg-slate-900/35 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {release.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              Version {release.version} · {release.date}
                            </p>
                          </div>
                          {isNew && (
                            <span className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 shrink-0">
                              New
                            </span>
                          )}
                        </div>
                        <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-4">
                          {release.highlights.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      </article>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* GET HELP TAB */}
          {activeTab === 'help' && (
            <>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="search"
                  aria-label="Search help topics"
                  placeholder="Search help topics (e.g. swipe, backup, PIN)..."
                  value={helpQuery}
                  onChange={(e) => setHelpQuery(e.target.value)}
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              {filteredTopics.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-5 text-center space-y-1">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    No matching help topics
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Try another word like &quot;backup&quot;, &quot;FX&quot;, &quot;swipe&quot;, or
                    &quot;PIN&quot;.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
                  {filteredTopics.map((topic) => {
                    const expanded = expandedTopicId === topic.id;
                    return (
                      <div key={topic.id} className="bg-white/50 dark:bg-slate-900/35">
                        <button
                          type="button"
                          aria-expanded={expanded}
                          onClick={() =>
                            setExpandedTopicId((prev) => (prev === topic.id ? null : topic.id))
                          }
                          className="w-full min-h-[52px] px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {topic.category}
                            </p>
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5 leading-snug">
                              {topic.question}
                            </p>
                          </div>
                          <ChevronDown
                            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                              expanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {expanded && (
                          <div className="px-3.5 pt-2.5 pb-3.5 border-t border-slate-200/60 dark:border-slate-800/70 text-[12px] text-slate-600 dark:text-slate-300 leading-relaxed">
                            {topic.answer}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Support Quick Actions */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-2.5">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Need more help?
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Copy your basic app info (version and date only — never your balances or personal
                  data) when reaching out to Nazareno Finance Industry for help.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyHelpSummary()}
                    className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    {copiedSummary ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Copied Info</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy App Info</span>
                      </>
                    )}
                  </button>
                  {onOpenPrivacy && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenPrivacy();
                      }}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 cursor-pointer whitespace-nowrap"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Privacy &amp; Encryption</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {/* TERMS & CONDITIONS TAB */}
          {activeTab === 'terms' && (
            <>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Effective {TERMS_EFFECTIVE_DATE} · BudgetLedger · Nazareno Finance Industry
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
                {TERMS_SECTIONS.map((section) => (
                  <section
                    key={section.number}
                    className="p-3.5 bg-white/50 dark:bg-slate-900/35 space-y-1.5"
                  >
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {section.number}. {section.title}
                    </h3>
                    <p className="text-[12px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      {section.body}
                    </p>
                  </section>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  {termsAcceptedAt ? (
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Accepted on {formatAcceptedDate(termsAcceptedAt)}</span>
                    </p>
                  ) : (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Please acknowledge that you have read these terms.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleAcceptTerms}
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    termsAcceptedAt
                      ? 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      : 'bl-accent-btn text-white'
                  }`}
                >
                  {termsAcceptedAt ? 'Re-confirm Terms' : 'I Understand & Agree'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
