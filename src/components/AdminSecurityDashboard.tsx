import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { formatRelativeSocialTime } from '../utils/social';
import type {
  SecurityPostureResponse,
  SecurityScoreSummary,
} from '../utils/securityScore';

interface AdminSecurityDashboardProps {
  score: SecurityScoreSummary;
  posture: SecurityPostureResponse | null;
  postureLoading: boolean;
  postureError: string | null;
  onRefreshPosture: () => void;
  onNavigateSection: (target: 'storage' | 'reports') => void;
  onLockConsole: () => void;
  secActiveUser: string;
  secMode: 'checking' | 'setup-required' | 'configured' | 'env';
  secUpdatedAtMs: number | null;
  chgCurrentPass: string;
  chgNewUser: string;
  chgNewPass: string;
  chgBusy: boolean;
  chgMsg: { text: string; tone: 'success' | 'error' } | null;
  onChgCurrentPass: (v: string) => void;
  onChgNewUser: (v: string) => void;
  onChgNewPass: (v: string) => void;
  onUpdateCredentials: (e: React.FormEvent) => void;
}

const TWO_FA_STORAGE_KEY = 'bl_admin_2fa_confirmed_v1';

export const AdminSecurityDashboard: React.FC<AdminSecurityDashboardProps> = ({
  score,
  posture,
  postureLoading,
  postureError,
  onRefreshPosture,
  onNavigateSection,
  onLockConsole,
  secActiveUser,
  secMode,
  secUpdatedAtMs,
  chgCurrentPass,
  chgNewUser,
  chgNewPass,
  chgBusy,
  chgMsg,
  onChgCurrentPass,
  onChgNewUser,
  onChgNewPass,
  onUpdateCredentials,
}) => {
  const [checkFilter, setCheckFilter] = useState<'all' | 'pass' | 'attention'>('all');
  const [twoFaConfirmed, setTwoFaConfirmed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(TWO_FA_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const toggleTwoFa = () => {
    const next = !twoFaConfirmed;
    setTwoFaConfirmed(next);
    try {
      if (next) window.localStorage.setItem(TWO_FA_STORAGE_KEY, '1');
      else window.localStorage.removeItem(TWO_FA_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const filteredChecks = useMemo(() => {
    return score.checks.filter((item) => {
      if (checkFilter === 'pass') return item.status === 'pass';
      if (checkFilter === 'attention') return item.status !== 'pass';
      return true;
    });
  }, [score.checks, checkFilter]);

  // SVG radial ring geometry
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const dashOffset =
    circumference - (Math.max(0, Math.min(100, score.overallPercent)) / 100) * circumference;

  const ringStroke =
    score.tone === 'emerald'
      ? '#10B981'
      : score.tone === 'amber'
        ? '#F59E0B'
        : '#F43F5E';

  const toneText =
    score.tone === 'emerald'
      ? 'text-emerald-400'
      : score.tone === 'amber'
        ? 'text-amber-400'
        : 'text-rose-400';

  const barBg = (pct: number) =>
    pct >= 85 ? 'bg-emerald-500' : pct >= 65 ? 'bg-amber-500' : 'bg-rose-500';

  const handleActionClick = (target?: 'storage' | 'reports' | 'credentials') => {
    if (!target) return;
    if (target === 'credentials') {
      document.getElementById('admin-credential-form')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    onNavigateSection(target);
  };

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-zinc-800/90">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight text-zinc-50">
            Security Posture Dashboard
          </h2>
          <p className="text-xs text-zinc-400">
            Live protection score calculated from real server checks, database rules, and active console safeguards.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {posture && (
            <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap">
              Scanned {formatRelativeSocialTime(posture.checkedAtMs)}
            </span>
          )}
          <button
            type="button"
            disabled={postureLoading}
            onClick={onRefreshPosture}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-900 text-xs font-medium text-zinc-200 cursor-pointer disabled:opacity-50"
          >
            {postureLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Rescan</span>
          </button>
          <button
            type="button"
            onClick={onLockConsole}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock now</span>
          </button>
        </div>
      </div>

      {postureError && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          {postureError}
        </div>
      )}

      {/* Hero Score Gauge + Category Percentages */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Radial Score Card */}
        <div className="lg:col-span-5 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-100">Overall Security Score</h3>
            <span className={`text-xs font-semibold ${toneText}`}>
              {score.gradeLabel}
            </span>
          </div>

          <div className="p-6 flex-1 flex items-center gap-6">
            <div className="relative w-[136px] h-[136px] shrink-0">
              <svg
                viewBox="0 0 136 136"
                className="w-full h-full -rotate-90"
                role="img"
                aria-label={`Security score ${score.overallPercent} percent`}
              >
                <circle
                  cx="68"
                  cy="68"
                  r={radius}
                  fill="none"
                  stroke="#27272A"
                  strokeWidth="10"
                />
                <circle
                  cx="68"
                  cy="68"
                  r={radius}
                  fill="none"
                  stroke={ringStroke}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-3xl font-semibold font-mono tabular-nums text-zinc-50 leading-none">
                  {posture ? `${score.overallPercent}%` : '—'}
                </span>
                <span className="text-[11px] text-zinc-500 mt-1">verified</span>
              </div>
            </div>

            <div className="space-y-3 min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 text-zinc-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  Passed
                </span>
                <span className="font-mono tabular-nums text-zinc-100 font-semibold">
                  {score.passedCount}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 text-zinc-300">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  Partial
                </span>
                <span className="font-mono tabular-nums text-amber-300 font-semibold">
                  {score.partialCount}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 text-zinc-300">
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  Action needed
                </span>
                <span className="font-mono tabular-nums text-rose-300 font-semibold">
                  {score.actionCount}
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 leading-relaxed pt-2 border-t border-zinc-800/80">
                Calculated live from active server and rules checks.
              </p>
            </div>
          </div>
        </div>

        {/* Category Breakdown Bars */}
        <div className="lg:col-span-7 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-100">Coverage by layer</h3>
            <span className="text-[11px] font-mono text-zinc-500">
              {score.earnedWeight.toFixed(1)} / {score.totalWeight} pts
            </span>
          </div>
          <div className="p-5 space-y-4 flex-1 flex flex-col justify-center">
            {score.categories.map((cat) => (
              <div key={cat.id} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-xs font-medium text-zinc-100">{cat.label}</span>
                    <span className="hidden sm:inline text-[11px] text-zinc-500 ml-2">
                      {cat.passed}/{cat.total} passed
                    </span>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-zinc-100 shrink-0">
                    {cat.percent}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-700 ease-out ${barBg(cat.percent)}`}
                    style={{ width: `${cat.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Live Telemetry KPI Strip */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800/90">
        <div className="p-4 space-y-1">
          <p className="text-xs text-zinc-400">Security headers</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-zinc-50">
            {posture ? `${posture.securityHeadersActive}/${posture.securityHeadersTotal}` : '—'}
          </p>
          <p className="text-[11px] text-zinc-500">
            {posture?.hstsActive ? 'HSTS active (prod)' : 'CSP, nosniff, referrer'}
          </p>
        </div>
        <div className="p-4 space-y-1 border-l border-zinc-800/90 lg:border-l-0">
          <p className="text-xs text-zinc-400">Lockout threshold</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-zinc-50">
            {posture ? `${posture.maxFailsPerIp} / ${posture.maxFailsGlobal}` : '—'}
          </p>
          <p className="text-[11px] text-zinc-500">
            Per-IP / global ({posture?.lockoutSeconds ?? 60}s lock)
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs text-zinc-400">Recent failed logins</p>
          <p
            className={`text-xl font-semibold font-mono tabular-nums ${
              (posture?.recentGlobalFailures ?? 0) > 0 ? 'text-amber-400' : 'text-emerald-400'
            }`}
          >
            {posture ? posture.recentGlobalFailures : '—'}
          </p>
          <p className="text-[11px] text-zinc-500">
            {posture?.globalLockedOutSeconds
              ? `Locked ${posture.globalLockedOutSeconds}s`
              : 'No active lockout'}
          </p>
        </div>
        <div className="p-4 space-y-1 border-l border-zinc-800/90 lg:border-l-0">
          <p className="text-xs text-zinc-400">Session lifetime</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-zinc-50">
            {posture ? `${posture.tokenTtlHours}h` : '—'}
          </p>
          <p className="text-[11px] text-zinc-500">In-memory, UID-bound</p>
        </div>
      </div>

      {/* Detailed Controls Audit Table */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">Security controls checklist</h3>
            <p className="text-[11px] text-zinc-500">
              Verified live from server configuration, rules files, and console state.
            </p>
          </div>
          <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-950 self-start sm:self-auto">
            {(
              [
                { id: 'all', label: `All (${score.checks.length})` },
                { id: 'pass', label: `Passed (${score.passedCount})` },
                {
                  id: 'attention',
                  label: `Attention (${score.partialCount + score.actionCount})`,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCheckFilter(opt.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                  checkFilter === opt.id
                    ? 'bg-zinc-800 text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-500">
                <th className="py-2.5 px-5">Control</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Weight</th>
                <th className="py-2.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-xs">
              {filteredChecks.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-zinc-500">
                    All security checks in this view are passing.
                  </td>
                </tr>
              ) : (
                filteredChecks.map((check) => (
                  <tr key={check.id} className="hover:bg-zinc-800/30 transition-colors">
                    <td className="py-3 px-5">
                      <p className="font-medium text-zinc-100">{check.title}</p>
                      <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                        {check.detail}
                      </p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap align-top">
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          check.status === 'pass'
                            ? 'text-emerald-400'
                            : check.status === 'partial'
                              ? 'text-amber-400'
                              : 'text-rose-400'
                        }`}
                      >
                        {check.status === 'pass' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : check.status === 'partial' ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        )}
                        {check.status === 'pass'
                          ? 'Protected'
                          : check.status === 'partial'
                            ? 'Partial'
                            : 'Action needed'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-400 whitespace-nowrap align-top">
                      {check.earned}/{check.weight}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap align-top">
                      {check.actionTarget && check.actionLabel ? (
                        <button
                          type="button"
                          onClick={() => handleActionClick(check.actionTarget)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-zinc-200 hover:text-white cursor-pointer"
                        >
                          <span>{check.actionLabel}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      ) : (
                        <span className="text-zinc-600">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* External Owner Check + Credential Management */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-800/90">
            <h3 className="text-sm font-semibold text-zinc-100">Active access safeguards</h3>
          </div>
          <dl className="divide-y divide-zinc-800/70 text-xs">
            <div className="px-5 py-3.5 flex items-start gap-3">
              <UserCheck className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <dt className="font-medium text-zinc-100">Administrator account lock</dt>
                <dd className="text-zinc-400">
                  Restricted to your claimed Laptop Database administrator account.
                </dd>
              </div>
            </div>
            <div className="px-5 py-3.5 flex items-start gap-3">
              <KeyRound className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <dt className="font-medium text-zinc-100">
                  Console credentials ({secActiveUser || 'configured'})
                </dt>
                <dd className="text-zinc-400">
                  {secMode === 'env'
                    ? 'Managed via server environment secrets.'
                    : `Stored as a salted encrypted hash${secUpdatedAtMs ? ` · Updated ${formatRelativeSocialTime(secUpdatedAtMs)}` : ''}.`}
                </dd>
              </div>
            </div>
            <div className="px-5 py-3.5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <dt className="font-medium text-zinc-100">Backup &amp; strong-password check (self-check)</dt>
                  <dd className="text-zinc-400">
                    Confirm once you have backed up your laptop database directory and set unique admin passwords.
                  </dd>
                </div>
              </div>
              <button
                type="button"
                onClick={toggleTwoFa}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap cursor-pointer shrink-0 transition-colors ${
                  twoFaConfirmed
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                {twoFaConfirmed ? 'Confirmed' : 'Mark done'}
              </button>
            </div>
          </dl>
        </div>

        <form
          id="admin-credential-form"
          onSubmit={onUpdateCredentials}
          className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 p-5 space-y-4"
        >
          <div className="pb-3 border-b border-zinc-800/80">
            <h3 className="text-sm font-semibold text-zinc-100">
              Update username &amp; password
            </h3>
          </div>

          {secMode === 'env' ? (
            <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
              Credentials are controlled by server Secrets (<code>ADMIN_USERNAME</code> and <code>ADMIN_PASSWORD</code>). Update them in Settings → Secrets.
            </p>
          ) : (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Current password</label>
                <input
                  type="password"
                  required
                  value={chgCurrentPass}
                  onChange={(e) => onChgCurrentPass(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  New username (optional)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={chgNewUser}
                  onChange={(e) => onChgNewUser(e.target.value)}
                  placeholder={secActiveUser}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  New password (optional, 8+ characters)
                </label>
                <input
                  type="password"
                  maxLength={128}
                  value={chgNewPass}
                  onChange={(e) => onChgNewPass(e.target.value)}
                  placeholder="Leave blank to keep current password"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
              </div>

              {chgMsg && (
                <p
                  className={`text-xs rounded-lg px-3 py-2 border ${
                    chgMsg.tone === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  }`}
                >
                  {chgMsg.text}
                </p>
              )}

              <button
                type="submit"
                disabled={chgBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {chgBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save credentials</span>
              </button>
            </>
          )}
        </form>
      </div>
    </section>
  );
};
