import React, { useEffect, useState } from 'react';
import { Loader2, RefreshCw, Send, Sparkles } from 'lucide-react';
import { formatMarketPrice } from '../utils/stockAnalytics';

export interface StockAiAnalysisPayload {
  symbol: string;
  range: string;
  priceAtAnalysis: number;
  currency: string;
  generatedAtMs: number;
  analysis: {
    stance: 'Constructive' | 'Neutral / Wait' | 'Cautious';
    confidence: 'High' | 'Moderate' | 'Low';
    headline: string;
    answer: string;
    bullCase: string[];
    bearCase: string[];
    keyLevels: {
      support: string;
      resistance: string;
      invalidation: string;
    };
    actionTips: string[];
    disclaimer: string;
  };
}

interface StockAiAnalystPanelProps {
  symbol: string;
  range: string;
  currency: string;
  position?: {
    shares: number;
    avgCost: number;
    currency: string;
  };
  cachedResult: StockAiAnalysisPayload | null;
  autoRunTick: number;
  onResult: (key: string, payload: StockAiAnalysisPayload) => void;
}

const stanceTextColor = (stance: StockAiAnalysisPayload['analysis']['stance']): string => {
  if (stance === 'Constructive') return 'text-emerald-600 dark:text-emerald-400';
  if (stance === 'Cautious') return 'text-rose-600 dark:text-rose-400';
  return 'text-amber-600 dark:text-amber-400';
};

export const StockAiAnalystPanel: React.FC<StockAiAnalystPanelProps> = ({
  symbol,
  range,
  currency,
  position,
  cachedResult,
  autoRunTick,
  onResult,
}) => {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastPrompt, setLastPrompt] = useState('');

  const cacheKey = `${symbol}:${range}`;

  const runAnalysis = async (promptText?: string) => {
    const cleanQ = (promptText ?? '').trim();
    setLoading(true);
    setError(null);
    setLastPrompt(cleanQ);
    try {
      const res = await fetch('/api/stocks/ai-analyst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          range,
          question: cleanQ,
          position: position
            ? { shares: position.shares, avgCost: position.avgCost, currency: position.currency }
            : undefined,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as StockAiAnalysisPayload & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || 'Unable to run AI analysis right now.');
      }
      if (!payload.analysis) {
        throw new Error('Analysis response was incomplete. Please try again.');
      }
      onResult(cacheKey, payload);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI analyst.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setError(null);
  }, [cacheKey]);

  useEffect(() => {
    if (autoRunTick > 0 && !cachedResult && !loading) {
      void runAnalysis('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRunTick]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runAnalysis(question);
  };

  const quickPrompts = [
    { label: 'Full outlook', prompt: '' },
    {
      label: 'Buy or wait?',
      prompt: `Based on current trend, RSI, moving averages, and volatility on ${range.toUpperCase()}, what are the pros and cons of entering now versus waiting for a pullback or confirmation?`,
    },
    {
      label: 'Risk & levels',
      prompt: `Summarize the main downside risk, max drawdown context, key support/resistance zones, and risk-management rules for ${symbol}.`,
    },
    ...(position
      ? [
          {
            label: 'My position',
            prompt: `I hold ${position.shares} shares of ${symbol} at an average cost of ${position.avgCost} ${position.currency}. What options should I consider (hold, trim, DCA, or tighten risk) based strictly on the current chart?`,
          },
        ]
      : []),
  ];

  const data = cachedResult?.analysis;

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-y-auto max-h-[600px] divide-y divide-slate-200/70 dark:divide-slate-800/70">
      {/* Prompt Composer */}
      <div className="px-3.5 py-3 space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {quickPrompts.map((qp) => (
            <button
              key={qp.label}
              type="button"
              disabled={loading}
              onClick={() => void runAnalysis(qp.prompt)}
              className="px-2.5 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {qp.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <input
            type="text"
            value={question}
            maxLength={400}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={`Ask about ${symbol} entry, DCA, or risk…`}
            aria-label={`Ask AI analyst about ${symbol}`}
            className="flex-1 min-w-0 h-8 px-2.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
          <button
            type="submit"
            disabled={loading}
            aria-label="Run AI stock analysis"
            className="h-8 px-2.5 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white inline-flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer shrink-0"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          </button>
        </form>
      </div>

      {/* Loading State */}
      {loading && (
        <div className="px-4 py-8 flex flex-col items-center justify-center text-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-sky-500" />
          <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
            Analyzing live {symbol} ({range.toUpperCase()}) data…
          </p>
          <p className="text-[11px] text-slate-400">
            Evaluating trend, moving averages, RSI, MACD, drawdown, and key zones.
          </p>
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="px-4 py-5 space-y-2.5">
          <p className="text-xs text-rose-600 dark:text-rose-400 leading-relaxed">{error}</p>
          <button
            type="button"
            onClick={() => void runAnalysis(lastPrompt)}
            className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Try again
          </button>
        </div>
      )}

      {/* Empty Initial State */}
      {!loading && !error && !data && (
        <div className="px-4 py-8 text-center space-y-2.5">
          <Sparkles className="w-5 h-5 text-sky-500 mx-auto" />
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              AI Decision Assistant for {symbol}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-[260px] mx-auto">
              Choose a quick prompt above or ask your own question to get a balanced breakdown grounded in the live {range.toUpperCase()} chart.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runAnalysis('')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
          >
            Analyze {symbol}
          </button>
        </div>
      )}

      {/* Structured Research Readout */}
      {!loading && data && cachedResult && (
        <>
          <div className="px-4 py-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className={`font-bold ${stanceTextColor(data.stance)}`}>
                    {data.stance}
                  </span>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {data.confidence} confidence
                  </span>
                </div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                  {data.headline}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => void runAnalysis(lastPrompt)}
                aria-label="Refresh AI analysis"
                title="Re-run analysis"
                className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {data.answer}
            </p>
          </div>

          {/* Key Price Levels */}
          <div className="grid grid-cols-3 divide-x divide-slate-200/70 dark:divide-slate-800/70 text-center">
            <div className="px-2 py-2.5">
              <p className="text-[10px] text-slate-500 dark:text-slate-400">Support</p>
              <p className="text-[11px] font-mono-num font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {data.keyLevels.support}
              </p>
            </div>
            <div className="px-2 py-2.5">
              <p className="text-[10px] text-slate-500 dark:text-slate-400">Resistance</p>
              <p className="text-[11px] font-mono-num font-semibold text-sky-600 dark:text-sky-400 mt-0.5">
                {data.keyLevels.resistance}
              </p>
            </div>
            <div className="px-2 py-2.5">
              <p className="text-[10px] text-slate-500 dark:text-slate-400">Risk Line</p>
              <p className="text-[11px] font-mono-num font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                {data.keyLevels.invalidation}
              </p>
            </div>
          </div>

          {/* Bull vs Bear Factors */}
          <div className="px-4 py-3 space-y-3 text-xs">
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                Upside factors
              </p>
              <ul className="space-y-1 text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-4">
                {data.bullCase.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                Key risks
              </p>
              <ul className="space-y-1 text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-4">
                {data.bearCase.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Practical Tips */}
          <div className="px-4 py-3 space-y-1.5 text-xs">
            <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
              Practical decision tips
            </p>
            <ul className="space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">
              {data.actionTips.map((tip, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="font-mono-num text-[10px] font-semibold text-sky-600 dark:text-sky-400 mt-0.5 shrink-0">
                    {i + 1}.
                  </span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Meta & Disclaimer */}
          <div className="px-4 py-2.5 text-[10.5px] text-slate-400 leading-relaxed space-y-1">
            <p className="font-mono-num">
              Evaluated at {formatMarketPrice(cachedResult.priceAtAnalysis, cachedResult.currency || currency)}
              {' · '}
              {new Date(cachedResult.generatedAtMs).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
            <p>{data.disclaimer}</p>
          </div>
        </>
      )}
    </div>
  );
};
