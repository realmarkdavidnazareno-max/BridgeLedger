import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';

export interface HumanVerificationResult {
  kind: 'code' | 'math';
  humanToken: string;
  humanTokenHash: string;
  verifiedAtMs: number;
  expiresAtMs: number;
}

interface ChallengePayload {
  challengeId: string;
  kind: 'code' | 'math';
  prompt: string;
  imageDataUrl: string;
  issuedAtMs: number;
  expiresAtMs: number;
  minDelayMs: number;
  challengeSig: string;
}

interface HumanVerificationWidgetProps {
  verified: HumanVerificationResult | null;
  onVerified: (result: HumanVerificationResult) => void;
  onClear?: () => void;
}

export const HumanVerificationWidget: React.FC<HumanVerificationWidgetProps> = ({
  verified,
  onVerified,
  onClear,
}) => {
  const [robotChecked, setRobotChecked] = useState(Boolean(verified));
  const [kind, setKind] = useState<'code' | 'math'>('code');
  const [challenge, setChallenge] = useState<ChallengePayload | null>(null);
  const [answer, setAnswer] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [loadingChallenge, setLoadingChallenge] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchChallenge = useCallback(async (requestedKind: 'code' | 'math') => {
    setLoadingChallenge(true);
    setError(null);
    setAnswer('');
    try {
      const res = await fetch(
        `/api/security/human-challenge?kind=${encodeURIComponent(requestedKind)}&t=${Date.now()}`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        }
      );
      const data = (await res.json()) as Partial<ChallengePayload> & { error?: string };
      if (!res.ok || !data.challengeId || !data.imageDataUrl || !data.challengeSig) {
        setChallenge(null);
        setError(data.error || 'Could not load verification challenge. Please retry.');
        return;
      }
      setChallenge({
        challengeId: data.challengeId,
        kind: data.kind === 'math' ? 'math' : 'code',
        prompt: data.prompt || 'Enter the answer shown in the image.',
        imageDataUrl: data.imageDataUrl,
        issuedAtMs: data.issuedAtMs || Date.now(),
        expiresAtMs: data.expiresAtMs || Date.now() + 300_000,
        minDelayMs: data.minDelayMs || 1200,
        challengeSig: data.challengeSig,
      });
    } catch {
      setChallenge(null);
      setError('Network error loading verification challenge. Check your connection and retry.');
    } finally {
      setLoadingChallenge(false);
    }
  }, []);

  useEffect(() => {
    if (robotChecked && !verified && !challenge && !loadingChallenge) {
      void fetchChallenge(kind);
    }
  }, [robotChecked, verified, challenge, loadingChallenge, fetchChallenge, kind]);

  const handleToggleRobotCheckbox = (checked: boolean) => {
    setRobotChecked(checked);
    setError(null);
    if (!checked && verified && onClear) {
      onClear();
    }
    if (checked && !verified) {
      void fetchChallenge(kind);
    }
  };

  const handleSwitchKind = (nextKind: 'code' | 'math') => {
    if (nextKind === kind && challenge) return;
    setKind(nextKind);
    void fetchChallenge(nextKind);
  };

  const handleSubmitVerification = async () => {
    if (!challenge || verifying) return;
    const trimmed = answer.trim();
    if (!trimmed) {
      setError('Please enter the verification characters or number shown in the image.');
      return;
    }

    setVerifying(true);
    setError(null);
    try {
      const res = await fetch('/api/security/human-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: challenge.challengeId,
          challengeSig: challenge.challengeSig,
          answer: trimmed,
          honeypot,
        }),
      });
      const data = (await res.json()) as {
        verified?: boolean;
        kind?: 'code' | 'math';
        humanToken?: string;
        humanTokenHash?: string;
        verifiedAtMs?: number;
        expiresAtMs?: number;
        error?: string;
        refreshRequired?: boolean;
      };
      if (!res.ok || !data.verified || !data.humanToken || !data.humanTokenHash) {
        setError(data.error || 'Verification failed. Please try again.');
        if (data.refreshRequired) {
          void fetchChallenge(kind);
        }
        return;
      }
      onVerified({
        kind: data.kind === 'math' ? 'math' : 'code',
        humanToken: data.humanToken,
        humanTokenHash: data.humanTokenHash,
        verifiedAtMs: data.verifiedAtMs || Date.now(),
        expiresAtMs: data.expiresAtMs || Date.now() + 900_000,
      });
    } catch {
      setError('Could not reach verification server. Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  if (verified) {
    return (
      <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-500/35 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-500" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              Human Verification Passed
            </p>
            <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 truncate">
              Verified via server-signed {verified.kind === 'math' ? 'math' : 'security code'} check
            </p>
          </div>
        </div>
        <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500/15 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="w-3.5 h-3.5" />
          Verified
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <label className="flex items-center gap-3 cursor-pointer select-none min-w-0">
          <input
            type="checkbox"
            checked={robotChecked}
            onChange={(e) => handleToggleRobotCheckbox(e.target.checked)}
            className="w-5 h-5 rounded border-slate-400 text-sky-600 focus:ring-sky-500 cursor-pointer shrink-0"
          />
          <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
            I am not a robot
          </span>
        </label>
        <div className="flex items-center gap-1.5 shrink-0 text-[10px] text-slate-500 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-sky-500" />
          <span className="hidden sm:inline font-medium">Human Gate</span>
        </div>
      </div>

      {/* Off-screen honeypot input to catch automated form-filling bots */}
      <div
        aria-hidden="true"
        className="absolute left-[-9999px] top-auto w-px h-px overflow-hidden opacity-0 pointer-events-none"
      >
        <label htmlFor="bl-security-website-field">Leave this field empty</label>
        <input
          id="bl-security-website-field"
          type="text"
          name="company_website"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
        />
      </div>

      {robotChecked && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-0.5">
              <button
                type="button"
                onClick={() => handleSwitchKind('code')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                  kind === 'code'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Image Code
              </button>
              <button
                type="button"
                onClick={() => handleSwitchKind('math')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                  kind === 'math'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Math Check
              </button>
            </div>
            <button
              type="button"
              onClick={() => void fetchChallenge(kind)}
              disabled={loadingChallenge}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingChallenge ? 'animate-spin' : ''}`} />
              <span>New image</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="w-full sm:w-[260px] h-[76px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
              {loadingChallenge ? (
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating challenge...</span>
                </div>
              ) : challenge?.imageDataUrl ? (
                <img
                  src={challenge.imageDataUrl}
                  alt="Security verification challenge"
                  className="w-full h-full object-contain select-none pointer-events-none"
                  draggable={false}
                />
              ) : (
                <span className="text-[11px] text-slate-400 px-3 text-center">
                  Press &ldquo;New image&rdquo; to load challenge
                </span>
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                {challenge?.prompt || 'Complete the visual challenge to confirm you are a real person.'}
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={answer}
                  onChange={(e) => {
                    setAnswer(e.target.value);
                    if (error) setError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSubmitVerification();
                    }
                  }}
                  placeholder={kind === 'math' ? 'Enter number' : 'Type 6 characters'}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={12}
                  disabled={!challenge || verifying}
                  className="flex-1 min-w-0 min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tracking-wider text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="button"
                  onClick={() => void handleSubmitVerification()}
                  disabled={!challenge || verifying || !answer.trim()}
                  className="min-h-[40px] px-3.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                >
                  {verifying ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Checking</span>
                    </>
                  ) : (
                    <span>Verify</span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-300">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
            This server-signed challenge helps block automated bots, scripts, and unauthorized AI
            submissions before accepting these Terms.
          </p>
        </div>
      )}
    </div>
  );
};
