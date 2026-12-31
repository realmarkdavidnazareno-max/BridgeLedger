import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownRight,
  ArrowUp,
  ArrowUpRight,
  Download,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  candlesToCsv,
  computeRiskMetrics,
  computeTechnicalMatrix,
  enrichCandles,
  formatCompactVolume,
  formatMarketPrice,
  type SignalBias,
  type StockCandle,
  type StockChartMeta,
  type StockQuoteSummary,
} from '../utils/stockAnalytics';
import { StockTerminalChart } from './StockTerminalChart';
import {
  StockAiAnalystPanel,
  type StockAiAnalysisPayload,
} from './StockAiAnalystPanel';

type RangeKey = '1d' | '5d' | '1mo' | '3mo' | '6mo' | '1y' | '5y';
type MarketRegion = 'all' | 'tw' | 'ph' | 'global';
type InspectorTab = 'watchlist' | 'technicals' | 'stats' | 'ai';
type WorkbenchTab = 'positions' | 'screener' | 'history';
type SortDir = 'asc' | 'desc';
type ScreenerSortKey = 'symbol' | 'price' | 'changePct' | 'volume' | 'weekPos';

interface SearchResult {
  symbol: string;
  shortName: string;
  exchange: string;
  type: string;
}

interface HoldingEntry {
  symbol: string;
  shares: number;
  avgCost: number;
  currency: string;
}

interface StockMarketViewProps {
  ntdToPhpRate: number;
}

const WATCHLIST_KEY = 'bl_stock_watchlist_v1';
const HOLDINGS_KEY = 'bl_stock_holdings_v1';

const DEFAULT_WATCHLIST: string[] = [
  '2330.TW',
  '0050.TW',
  '00878.TW',
  '2317.TW',
  '^TWII',
  'PSEI.PS',
  'EPHE',
  'TSM',
  'AAPL',
  'NVDA',
  'SPY',
  'QQQ',
];

const BENCHMARK_SYMBOLS = ['^TWII', 'PSEI.PS', '2330.TW', 'EPHE', 'SPY', 'QQQ'];

const RANGES: Array<{ key: RangeKey; label: string }> = [
  { key: '1d', label: '1D' },
  { key: '5d', label: '5D' },
  { key: '1mo', label: '1M' },
  { key: '3mo', label: '3M' },
  { key: '6mo', label: '6M' },
  { key: '1y', label: '1Y' },
  { key: '5y', label: '5Y' },
];

const FRIENDLY_NAMES: Record<string, string> = {
  '^TWII': 'TAIEX Index',
  'PSEI.PS': 'PSEi Index',
  '2330.TW': 'TSMC',
  '0050.TW': 'Yuanta TW 50',
  '00878.TW': 'Cathay ESG Div',
  '2317.TW': 'Foxconn',
  EPHE: 'MSCI Philippines',
  TSM: 'TSMC ADR',
  AAPL: 'Apple Inc.',
  NVDA: 'NVIDIA Corp.',
  SPY: 'S&P 500 ETF',
  QQQ: 'Nasdaq 100 ETF',
};

const REGION_LABEL: Record<MarketRegion, string> = {
  all: 'All',
  tw: 'TW',
  ph: 'PH',
  global: 'Global',
};

function classifyRegion(sym: string): Exclude<MarketRegion, 'all'> {
  if (sym.endsWith('.TW') || sym.endsWith('.TWO') || sym === '^TWII') return 'tw';
  if (sym.endsWith('.PS') || sym === 'EPHE') return 'ph';
  return 'global';
}

function loadWatchlist(): string[] {
  try {
    const raw = window.localStorage.getItem(WATCHLIST_KEY);
    if (!raw) return DEFAULT_WATCHLIST;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_WATCHLIST;
    const clean = parsed.filter(
      (x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 20
    );
    return clean.length > 0 ? Array.from(new Set(clean)).slice(0, 20) : DEFAULT_WATCHLIST;
  } catch {
    return DEFAULT_WATCHLIST;
  }
}

function loadHoldings(): HoldingEntry[] {
  try {
    const raw = window.localStorage.getItem(HOLDINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (h): h is HoldingEntry =>
        Boolean(h) &&
        typeof h.symbol === 'string' &&
        typeof h.shares === 'number' &&
        h.shares > 0 &&
        typeof h.avgCost === 'number' &&
        h.avgCost >= 0
    );
  } catch {
    return [];
  }
}

function rangePct(value: number, low?: number, high?: number): number {
  if (!low || !high || high <= low || !Number.isFinite(value)) return 50;
  return Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100));
}

function signalTextClass(bias: SignalBias): string {
  if (bias === 'Bullish') return 'text-emerald-600 dark:text-emerald-400';
  if (bias === 'Bearish') return 'text-rose-600 dark:text-rose-400';
  return 'text-slate-500 dark:text-slate-400';
}

function triggerCsvDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const RangeBar: React.FC<{ value: number; low?: number; high?: number; accent?: 'auto' | 'emerald' }> = ({
  value,
  low,
  high,
  accent = 'auto',
}) => {
  if (!low || !high || high <= low) {
    return <span className="text-[11px] text-slate-400">—</span>;
  }
  const pct = rangePct(value, low, high);
  const dotColor =
    accent === 'emerald'
      ? 'bg-emerald-500'
      : pct >= 60
        ? 'bg-emerald-500'
        : pct <= 35
          ? 'bg-rose-500'
          : 'bg-sky-500';
  return (
    <div className="relative h-1 w-full rounded-full bg-slate-200 dark:bg-slate-800">
      <div
        className={`absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full ring-2 ring-white dark:ring-slate-950 ${dotColor}`}
        style={{ left: `calc(${pct}% - 4px)` }}
      />
    </div>
  );
};

export const StockMarketView: React.FC<StockMarketViewProps> = ({ ntdToPhpRate }) => {
  const [watchlist, setWatchlist] = useState<string[]>(() => loadWatchlist());
  const [holdings, setHoldings] = useState<HoldingEntry[]>(() => loadHoldings());
  const [regionFilter, setRegionFilter] = useState<MarketRegion>('all');
  const [activeSymbol, setActiveSymbol] = useState<string>('2330.TW');
  const [compareSymbol, setCompareSymbol] = useState<string>('');
  const [range, setRange] = useState<RangeKey>('6mo');

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('watchlist');
  const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>('positions');
  const [watchSort, setWatchSort] = useState<{ key: 'symbol' | 'price' | 'changePct'; dir: SortDir }>({
    key: 'changePct',
    dir: 'desc',
  });
  const [screenerSort, setScreenerSort] = useState<{ key: ScreenerSortKey; dir: SortDir }>({
    key: 'changePct',
    dir: 'desc',
  });

  const [quotes, setQuotes] = useState<Record<string, StockQuoteSummary>>({});
  const [quotesLoading, setQuotesLoading] = useState(true);
  const [chartMeta, setChartMeta] = useState<StockChartMeta | null>(null);
  const [candles, setCandles] = useState<StockCandle[]>([]);
  const [compareCandles, setCompareCandles] = useState<StockCandle[]>([]);
  const [chartLoading, setChartLoading] = useState(true);
  const [chartError, setChartError] = useState<string | null>(null);
  const [lastUpdatedMs, setLastUpdatedMs] = useState<number | null>(null);
  const [aiCache, setAiCache] = useState<Record<string, StockAiAnalysisPayload>>({});
  const [aiAutoRunTick, setAiAutoRunTick] = useState(0);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchTimerRef = useRef<number | null>(null);

  // Holding form state
  const [showHoldingForm, setShowHoldingForm] = useState(false);
  const [editingSymbol, setEditingSymbol] = useState<string | null>(null);
  const [holdingShares, setHoldingShares] = useState('');
  const [holdingAvgCost, setHoldingAvgCost] = useState('');

  useEffect(() => {
    try {
      window.localStorage.setItem(WATCHLIST_KEY, JSON.stringify(watchlist));
    } catch {
      // ignore storage quota failures
    }
  }, [watchlist]);

  useEffect(() => {
    try {
      window.localStorage.setItem(HOLDINGS_KEY, JSON.stringify(holdings));
    } catch {
      // ignore storage quota failures
    }
  }, [holdings]);

  const allQuoteSymbols = useMemo(
    () =>
      Array.from(
        new Set([...BENCHMARK_SYMBOLS, activeSymbol, ...watchlist, ...holdings.map((h) => h.symbol)])
      ).slice(0, 20),
    [activeSymbol, watchlist, holdings]
  );

  const fetchQuotes = useCallback(
    async (silent = false) => {
      if (allQuoteSymbols.length === 0) return;
      if (!silent) setQuotesLoading(true);
      try {
        const res = await fetch(
          `/api/stocks/quote?symbols=${encodeURIComponent(allQuoteSymbols.join(','))}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const payload = (await res.json()) as {
          quotes?: StockQuoteSummary[];
          updatedAtMs?: number;
        };
        const map: Record<string, StockQuoteSummary> = {};
        for (const q of payload.quotes || []) map[q.symbol] = q;
        setQuotes((prev) => ({ ...prev, ...map }));
        if (payload.updatedAtMs) setLastUpdatedMs(payload.updatedAtMs);
      } finally {
        setQuotesLoading(false);
      }
    },
    [allQuoteSymbols]
  );

  const fetchPrimaryChart = useCallback(async () => {
    setChartLoading(true);
    setChartError(null);
    try {
      const res = await fetch(
        `/api/stocks/chart?symbol=${encodeURIComponent(activeSymbol)}&range=${range}`,
        { cache: 'no-store' }
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `Unable to load ${activeSymbol}.`);
      }
      const payload = (await res.json()) as {
        meta: StockChartMeta;
        candles: StockCandle[];
        updatedAtMs?: number;
      };
      setChartMeta(payload.meta);
      setCandles(payload.candles || []);
      if (payload.updatedAtMs) setLastUpdatedMs(payload.updatedAtMs);
    } catch (err) {
      setChartError(err instanceof Error ? err.message : 'Unable to load chart.');
      setCandles([]);
    } finally {
      setChartLoading(false);
    }
  }, [activeSymbol, range]);

  const fetchCompareChart = useCallback(async () => {
    if (!compareSymbol || compareSymbol === activeSymbol) {
      setCompareCandles([]);
      return;
    }
    try {
      const res = await fetch(
        `/api/stocks/chart?symbol=${encodeURIComponent(compareSymbol)}&range=${range}`,
        { cache: 'no-store' }
      );
      if (!res.ok) {
        setCompareCandles([]);
        return;
      }
      const payload = (await res.json()) as { candles?: StockCandle[] };
      setCompareCandles(payload.candles || []);
    } catch {
      setCompareCandles([]);
    }
  }, [compareSymbol, activeSymbol, range]);

  useEffect(() => {
    void fetchQuotes();
  }, [fetchQuotes]);

  useEffect(() => {
    void fetchPrimaryChart();
  }, [fetchPrimaryChart]);

  useEffect(() => {
    void fetchCompareChart();
  }, [fetchCompareChart]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchQuotes(true);
      }
    }, 60_000);
    return () => window.clearInterval(id);
  }, [fetchQuotes]);

  useEffect(() => {
    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearchBusy(false);
      return;
    }
    setSearchBusy(true);
    searchTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/stocks/search?q=${encodeURIComponent(trimmed)}`);
        if (!res.ok) {
          setSearchResults([]);
          return;
        }
        const payload = (await res.json()) as { results?: SearchResult[] };
        setSearchResults(payload.results || []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearchBusy(false);
      }
    }, 260);
    return () => {
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    };
  }, [searchQuery]);

  const enriched = useMemo(() => enrichCandles(candles), [candles]);
  const riskMetrics = useMemo(() => computeRiskMetrics(candles, range), [candles, range]);
  const technicalMatrix = useMemo(() => computeTechnicalMatrix(enriched), [enriched]);

  const activeQuote = quotes[activeSymbol];
  const displayPrice = chartMeta?.price ?? activeQuote?.price ?? 0;
  const displayCurrency = chartMeta?.currency ?? activeQuote?.currency ?? 'USD';
  const prevClose = activeQuote?.previousClose ?? chartMeta?.previousClose ?? displayPrice;
  const dayChange = activeQuote ? activeQuote.change : displayPrice - prevClose;
  const dayChangePct = activeQuote
    ? activeQuote.changePct
    : prevClose > 0
      ? ((displayPrice - prevClose) / prevClose) * 100
      : 0;
  const isUp = dayChange >= 0;

  const dayHigh = activeQuote?.dayHigh ?? chartMeta?.regularMarketDayHigh ?? candles.at(-1)?.high ?? 0;
  const dayLow = activeQuote?.dayLow ?? chartMeta?.regularMarketDayLow ?? candles.at(-1)?.low ?? 0;
  const dayOpen = candles.at(-1)?.open ?? 0;
  const dayVolume = activeQuote?.volume ?? chartMeta?.regularMarketVolume ?? candles.at(-1)?.volume ?? 0;
  const weekLow = chartMeta?.fiftyTwoWeekLow ?? activeQuote?.fiftyTwoWeekLow ?? 0;
  const weekHigh = chartMeta?.fiftyTwoWeekHigh ?? activeQuote?.fiftyTwoWeekHigh ?? 0;
  const distFrom52wHigh = weekHigh > 0 && displayPrice > 0 ? ((displayPrice - weekHigh) / weekHigh) * 100 : null;

  const isPinned = watchlist.includes(activeSymbol);

  const toggleWatchlist = (sym: string) => {
    setWatchlist((prev) =>
      prev.includes(sym) ? prev.filter((s) => s !== sym) : [sym, ...prev].slice(0, 20)
    );
  };

  const handleSortWatch = (key: 'symbol' | 'price' | 'changePct') => {
    setWatchSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'symbol' ? 'asc' : 'desc' }
    );
  };

  const handleSortScreener = (key: ScreenerSortKey) => {
    setScreenerSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'symbol' ? 'asc' : 'desc' }
    );
  };

  const sortedWatchlist = useMemo(() => {
    const base =
      regionFilter === 'all' ? watchlist : watchlist.filter((s) => classifyRegion(s) === regionFilter);
    return [...base].sort((a, b) => {
      const qa = quotes[a];
      const qb = quotes[b];
      const mult = watchSort.dir === 'asc' ? 1 : -1;
      if (watchSort.key === 'symbol') return a.localeCompare(b) * mult;
      if (watchSort.key === 'price') return ((qa?.price ?? -Infinity) - (qb?.price ?? -Infinity)) * mult;
      return ((qa?.changePct ?? -Infinity) - (qb?.changePct ?? -Infinity)) * mult;
    });
  }, [watchlist, regionFilter, quotes, watchSort]);

  const screenerRows = useMemo(() => {
    const rows = watchlist.map((sym) => {
      const q = quotes[sym];
      const wkPos = q ? rangePct(q.price, q.fiftyTwoWeekLow, q.fiftyTwoWeekHigh) : 0;
      return {
        symbol: sym,
        name: FRIENDLY_NAMES[sym] || q?.shortName || sym,
        region: classifyRegion(sym),
        quote: q,
        price: q?.price ?? -Infinity,
        changePct: q?.changePct ?? -Infinity,
        volume: q?.volume ?? -1,
        weekPos: wkPos,
      };
    });
    return rows.sort((a, b) => {
      const mult = screenerSort.dir === 'asc' ? 1 : -1;
      if (screenerSort.key === 'symbol') return a.symbol.localeCompare(b.symbol) * mult;
      return (a[screenerSort.key] - b[screenerSort.key]) * mult;
    });
  }, [watchlist, quotes, screenerSort]);

  const reverseHistory = useMemo(() => {
    return candles
      .map((c, idx) => {
        const prev = idx > 0 ? candles[idx - 1].close : c.open;
        const chgPct = prev > 0 ? ((c.close - prev) / prev) * 100 : 0;
        return { ...c, chgPct };
      })
      .reverse();
  }, [candles]);

  const positionSummary = useMemo(() => {
    const byCurrency = new Map<string, { value: number; cost: number; count: number }>();
    for (const h of holdings) {
      const q = quotes[h.symbol];
      const cur = q?.currency || h.currency || 'USD';
      const price = q?.price ?? h.avgCost;
      const entry = byCurrency.get(cur) || { value: 0, cost: 0, count: 0 };
      entry.value += h.shares * price;
      entry.cost += h.shares * h.avgCost;
      entry.count += 1;
      byCurrency.set(cur, entry);
    }
    return Array.from(byCurrency.entries()).map(([currency, agg]) => ({
      currency,
      ...agg,
      pnl: agg.value - agg.cost,
      pnlPct: agg.cost > 0 ? ((agg.value - agg.cost) / agg.cost) * 100 : 0,
    }));
  }, [holdings, quotes]);

  const openNewHolding = () => {
    setEditingSymbol(activeSymbol);
    const existing = holdings.find((h) => h.symbol === activeSymbol);
    setHoldingShares(existing ? String(existing.shares) : '');
    setHoldingAvgCost(existing ? String(existing.avgCost) : displayPrice > 0 ? String(Number(displayPrice.toFixed(2))) : '');
    setShowHoldingForm(true);
    setWorkbenchTab('positions');
  };

  const openEditHolding = (h: HoldingEntry) => {
    setEditingSymbol(h.symbol);
    setHoldingShares(String(h.shares));
    setHoldingAvgCost(String(h.avgCost));
    setShowHoldingForm(true);
  };

  const handleSaveHolding = (e: React.FormEvent) => {
    e.preventDefault();
    const targetSym = editingSymbol || activeSymbol;
    const shares = Number(holdingShares);
    const avgCost = Number(holdingAvgCost);
    if (!Number.isFinite(shares) || shares <= 0 || !Number.isFinite(avgCost) || avgCost < 0) return;
    const cur =
      quotes[targetSym]?.currency ||
      (targetSym === activeSymbol ? chartMeta?.currency : undefined) ||
      holdings.find((h) => h.symbol === targetSym)?.currency ||
      'USD';
    setHoldings((prev) => {
      const others = prev.filter((h) => h.symbol !== targetSym);
      return [{ symbol: targetSym, shares, avgCost, currency: cur }, ...others];
    });
    setHoldingShares('');
    setHoldingAvgCost('');
    setEditingSymbol(null);
    setShowHoldingForm(false);
  };

  const handleExportHistory = () => {
    if (candles.length === 0) return;
    triggerCsvDownload(`${activeSymbol}_${range}_ohlcv.csv`, candlesToCsv(activeSymbol, candles));
  };

  const handleExportPositions = () => {
    if (holdings.length === 0) return;
    const header = ['Symbol', 'Currency', 'Shares', 'AvgCost', 'MarketPrice', 'CostBasis', 'MarketValue', 'UnrealizedPnL', 'UnrealizedPnLPct'].join(',');
    const rows = holdings.map((h) => {
      const q = quotes[h.symbol];
      const cur = q?.currency || h.currency;
      const price = q?.price ?? h.avgCost;
      const cost = h.shares * h.avgCost;
      const val = h.shares * price;
      const pnl = val - cost;
      const pct = cost > 0 ? (pnl / cost) * 100 : 0;
      return [h.symbol, cur, h.shares, h.avgCost, price, cost.toFixed(2), val.toFixed(2), pnl.toFixed(2), pct.toFixed(2)].join(',');
    });
    triggerCsvDownload('watch_positions.csv', [header, ...rows].join('\n'));
  };

  const totalSignals =
    technicalMatrix.bullishCount + technicalMatrix.neutralCount + technicalMatrix.bearishCount;

  const sortIcon = (active: boolean, dir: SortDir) =>
    active ? (
      dir === 'asc' ? (
        <ArrowUp className="w-3 h-3 inline ml-0.5" />
      ) : (
        <ArrowDown className="w-3 h-3 inline ml-0.5" />
      )
    ) : null;

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* 1. Unified Live Benchmark Ribbon */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-800 overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-px">
          {BENCHMARK_SYMBOLS.map((sym) => {
            const q = quotes[sym];
            const up = (q?.change ?? 0) >= 0;
            const active = activeSymbol === sym;
            return (
              <button
                key={sym}
                type="button"
                onClick={() => setActiveSymbol(sym)}
                className={`relative px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-50 dark:bg-slate-900'
                    : 'bg-white dark:bg-slate-950/95 hover:bg-slate-50/90 dark:hover:bg-slate-900/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {FRIENDLY_NAMES[sym] || sym}
                  </span>
                  <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                    {sym.replace('.TW', '').replace('.PS', '').replace('^', '')}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <span className="text-[13px] font-bold font-mono-num text-slate-900 dark:text-slate-50 truncate">
                    {q ? formatMarketPrice(q.price, q.currency) : '—'}
                  </span>
                  <span
                    className={`text-[11px] font-mono-num font-semibold shrink-0 ${
                      q
                        ? up
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {q ? `${up ? '+' : ''}${q.changePct.toFixed(2)}%` : '…'}
                  </span>
                </div>
                <div className="mt-2">
                  <RangeBar value={q?.price ?? 0} low={q?.dayLow} high={q?.dayHigh} />
                </div>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-sky-500"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Unified Main Market Terminal */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/70 overflow-hidden">
        {/* Asset Header & Global Command Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          {/* Active Ticker Identity & Quote */}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50 font-mono-num">
                {activeSymbol}
              </h2>
              <span className="text-sm font-medium text-slate-600 dark:text-slate-300 truncate max-w-[240px] sm:max-w-xs">
                {FRIENDLY_NAMES[activeSymbol] ||
                  chartMeta?.longName ||
                  chartMeta?.shortName ||
                  activeQuote?.shortName ||
                  ''}
              </span>
              <span className="hidden sm:inline text-xs text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {chartMeta?.exchangeName || activeQuote?.exchange || classifyRegion(activeSymbol).toUpperCase()}
                {' · '}
                {displayCurrency}
                {lastUpdatedMs
                  ? ` · ${new Date(lastUpdatedMs).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : ''}
              </span>
              <button
                type="button"
                onClick={() => toggleWatchlist(activeSymbol)}
                aria-label={isPinned ? 'Remove from watchlist' : 'Add to watchlist'}
                title={isPinned ? 'Remove from watchlist' : 'Pin to watchlist'}
                className={`p-1 rounded transition-colors cursor-pointer ${
                  isPinned
                    ? 'text-amber-500 hover:text-amber-600'
                    : 'text-slate-400 hover:text-amber-500'
                }`}
              >
                <Star className={`w-4 h-4 ${isPinned ? 'fill-current' : ''}`} />
              </button>
            </div>

            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-2xl sm:text-[28px] leading-none font-bold font-mono-num text-slate-900 dark:text-slate-50">
                {displayPrice > 0 ? formatMarketPrice(displayPrice, displayCurrency) : '—'}
              </span>
              <span
                className={`inline-flex items-center gap-0.5 text-sm font-semibold font-mono-num ${
                  isUp ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {isUp ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
                {isUp ? '+' : ''}
                {dayChange.toFixed(2)} ({isUp ? '+' : ''}
                {dayChangePct.toFixed(2)}%)
              </span>
              {riskMetrics && (
                <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                  {range.toUpperCase()}{' '}
                  <strong
                    className={
                      riskMetrics.periodReturnPct >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }
                  >
                    {riskMetrics.periodReturnPct >= 0 ? '+' : ''}
                    {riskMetrics.periodReturnPct}%
                  </strong>
                </span>
              )}
            </div>
          </div>

          {/* Right Controls: Search + Refresh + Timeframe */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full lg:w-auto lg:shrink-0">
            <div className="relative w-full sm:w-60">
              <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-slate-400 absolute left-3 sm:left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => window.setTimeout(() => setSearchOpen(false), 180)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search stock symbol or company…"
                aria-label="Search stock ticker"
                className="w-full h-10 sm:h-8 pl-9 sm:pl-8 pr-8 sm:pr-3 text-sm sm:text-xs rounded-lg sm:rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 sm:focus:ring-1 focus:ring-sky-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setSearchQuery('');
                    setSearchOpen(false);
                  }}
                  aria-label="Clear stock search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              {searchOpen && (searchBusy || searchResults.length > 0) && (
                <div className="absolute z-40 left-0 right-0 mt-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-xl overflow-hidden max-h-72 overflow-y-auto">
                  {searchBusy ? (
                    <div className="px-3 py-2.5 text-xs text-slate-500 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Searching…</span>
                    </div>
                  ) : (
                    searchResults.map((item) => (
                      <button
                        key={item.symbol}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setActiveSymbol(item.symbol);
                          setSearchQuery('');
                          setSearchOpen(false);
                        }}
                        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-100 dark:hover:bg-slate-900 border-b last:border-b-0 border-slate-100 dark:border-slate-800/80 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold font-mono-num text-slate-900 dark:text-slate-100 truncate">
                            {item.symbol}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {item.shortName}
                          </p>
                        </div>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {item.exchange || item.type}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div
                data-swipe-ignore="true"
                className="flex-1 sm:flex-none inline-flex items-center justify-between sm:justify-start p-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto no-scrollbar"
              >
                {RANGES.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => setRange(r.key)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      range === r.key
                        ? 'bg-white dark:bg-slate-800 text-sky-600 dark:text-sky-400 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  void fetchQuotes();
                  void fetchPrimaryChart();
                }}
                aria-label="Refresh market data"
                title="Refresh quotes and chart"
                className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${quotesLoading || chartLoading ? 'animate-spin' : ''}`}
                />
              </button>

              <button
                type="button"
                data-tour="markets-ai-btn"
                onClick={() => {
                  setInspectorTab('ai');
                  if (!aiCache[`${activeSymbol}:${range}`]) {
                    setAiAutoRunTick((t) => t + 1);
                  }
                }}
                className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Ask AI
              </button>
            </div>
          </div>
        </div>

        {/* Main Terminal Body: Chart Workspace + Right Inspector Rail */}
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_350px]">
          {/* Left Chart Panel */}
          <StockTerminalChart
            activeSymbol={activeSymbol}
            compareSymbol={compareSymbol}
            watchlist={watchlist}
            friendlyNames={FRIENDLY_NAMES}
            currency={displayCurrency}
            enriched={enriched}
            candles={candles}
            compareCandles={compareCandles}
            lastPrice={displayPrice}
            isUp={isUp}
            loading={chartLoading}
            error={chartError}
            onRetry={() => void fetchPrimaryChart()}
            onChangeCompare={setCompareSymbol}
          />

          {/* Right Inspector Rail (Hairline separated, single surface) */}
          <aside className="border-t xl:border-t-0 xl:border-l border-slate-200 dark:border-slate-800 flex flex-col min-w-0">
            {/* Inspector Tabs */}
            <div className="grid grid-cols-4 border-b border-slate-200 dark:border-slate-800">
              {(
                [
                  { id: 'watchlist', label: 'Watchlist' },
                  { id: 'ai', label: 'AI Tips' },
                  { id: 'technicals', label: 'Technicals' },
                  { id: 'stats', label: 'Stats' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`relative py-2.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    inspectorTab === tab.id
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                  {inspectorTab === tab.id && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 h-0.5 bg-sky-500"
                    />
                  )}
                </button>
              ))}
            </div>

            {/* Tab 1: High-Density Watchlist */}
            {inspectorTab === 'watchlist' && (
              <div className="flex flex-col flex-1 min-h-0">
                <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200/70 dark:border-slate-800/70">
                  <div className="inline-flex items-center gap-0.5 p-0.5 rounded bg-slate-100 dark:bg-slate-900">
                    {(['all', 'tw', 'ph', 'global'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRegionFilter(r)}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer transition-colors ${
                          regionFilter === r
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {REGION_LABEL[r]}
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] font-mono-num text-slate-400">
                    {sortedWatchlist.length} tracked
                  </span>
                </div>

                {/* Sortable Column Headers */}
                <div className="grid grid-cols-[minmax(0,1fr)_88px_72px] gap-2 px-3 py-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200/70 dark:border-slate-800/70">
                  <button
                    type="button"
                    onClick={() => handleSortWatch('symbol')}
                    className="text-left hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Symbol{sortIcon(watchSort.key === 'symbol', watchSort.dir)}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSortWatch('price')}
                    className="text-right hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Last{sortIcon(watchSort.key === 'price', watchSort.dir)}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSortWatch('changePct')}
                    className="text-right hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Chg %{sortIcon(watchSort.key === 'changePct', watchSort.dir)}
                  </button>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800/60 overflow-y-auto max-h-[520px]">
                  {sortedWatchlist.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-slate-500">
                      No symbols pinned in this region. Search above to add one.
                    </div>
                  ) : (
                    sortedWatchlist.map((sym) => {
                      const q = quotes[sym];
                      const up = (q?.change ?? 0) >= 0;
                      const selected = sym === activeSymbol;
                      return (
                        <div
                          key={sym}
                          onClick={() => setActiveSymbol(sym)}
                          className={`group grid grid-cols-[minmax(0,1fr)_88px_72px] gap-2 items-center px-3 py-2.5 cursor-pointer transition-colors ${
                            selected
                              ? 'bg-sky-50/90 dark:bg-sky-500/10'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold font-mono-num text-slate-900 dark:text-slate-100 truncate">
                                {sym}
                              </span>
                              <button
                                type="button"
                                aria-label={`Unpin ${sym}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleWatchlist(sym);
                                }}
                                className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-400 hover:text-rose-500 transition-opacity cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {FRIENDLY_NAMES[sym] || q?.shortName || REGION_LABEL[classifyRegion(sym)]}
                            </p>
                          </div>

                          <div className="text-right space-y-1">
                            <p className="text-xs font-semibold font-mono-num text-slate-900 dark:text-slate-100">
                              {q ? formatMarketPrice(q.price, q.currency) : '—'}
                            </p>
                            <RangeBar value={q?.price ?? 0} low={q?.dayLow} high={q?.dayHigh} />
                          </div>

                          <div
                            className={`text-right text-xs font-semibold font-mono-num ${
                              q
                                ? up
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {q ? `${up ? '+' : ''}${q.changePct.toFixed(2)}%` : '…'}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* Tab 2: Technical Signal Matrix */}
            {inspectorTab === 'technicals' && (
              <div className="flex flex-col flex-1 divide-y divide-slate-200/70 dark:divide-slate-800/70 overflow-y-auto max-h-[600px]">
                {/* Mathematical Bias Summary */}
                <div className="px-4 py-3.5 space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Signal Summary ({range.toUpperCase()})
                    </span>
                    <span className={`text-sm font-bold ${signalTextClass(technicalMatrix.bias)}`}>
                      {technicalMatrix.bias}
                    </span>
                  </div>

                  {totalSignals > 0 && (
                    <>
                      <div className="flex h-2 w-full rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                        <div
                          className="bg-emerald-500 transition-all"
                          style={{ width: `${(technicalMatrix.bullishCount / totalSignals) * 100}%` }}
                        />
                        <div
                          className="bg-slate-400 dark:bg-slate-600 transition-all"
                          style={{ width: `${(technicalMatrix.neutralCount / totalSignals) * 100}%` }}
                        />
                        <div
                          className="bg-rose-500 transition-all"
                          style={{ width: `${(technicalMatrix.bearishCount / totalSignals) * 100}%` }}
                        />
                      </div>
                      <div className="grid grid-cols-3 text-center text-[11px] font-mono-num">
                        <div>
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                            {technicalMatrix.bullishCount}
                          </span>{' '}
                          <span className="text-slate-500">Bullish</span>
                        </div>
                        <div>
                          <span className="text-slate-600 dark:text-slate-300 font-bold">
                            {technicalMatrix.neutralCount}
                          </span>{' '}
                          <span className="text-slate-500">Neutral</span>
                        </div>
                        <div>
                          <span className="text-rose-600 dark:text-rose-400 font-bold">
                            {technicalMatrix.bearishCount}
                          </span>{' '}
                          <span className="text-slate-500">Bearish</span>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Readings Table */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {technicalMatrix.readings.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-slate-500">
                      Select a 3M or longer range for moving average and oscillator signals.
                    </div>
                  ) : (
                    technicalMatrix.readings.map((row) => (
                      <div
                        key={row.name}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{row.name}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {row.detail}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                            {row.value}
                          </p>
                          <p className={`text-[11px] font-semibold ${signalTextClass(row.signal)}`}>
                            {row.signal}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <p className="px-4 py-3 text-[11px] leading-relaxed text-slate-400">
                  Indicators are calculated mathematically from historical OHLCV bars for informational analysis only and are not financial advice.
                </p>
              </div>
            )}

            {/* Tab 3: Key Stats & Risk Profile */}
            {inspectorTab === 'stats' && (
              <div className="flex flex-col flex-1 divide-y divide-slate-200/70 dark:divide-slate-800/70 overflow-y-auto max-h-[600px]">
                {/* Range Bars */}
                <div className="px-4 py-3.5 space-y-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                      <span>Day Low {dayLow > 0 ? formatMarketPrice(dayLow, displayCurrency) : '—'}</span>
                      <span>High {dayHigh > 0 ? formatMarketPrice(dayHigh, displayCurrency) : '—'}</span>
                    </div>
                    <RangeBar value={displayPrice} low={dayLow} high={dayHigh} />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                      <span>52W Low {weekLow > 0 ? formatMarketPrice(weekLow, displayCurrency) : '—'}</span>
                      <span>High {weekHigh > 0 ? formatMarketPrice(weekHigh, displayCurrency) : '—'}</span>
                    </div>
                    <RangeBar value={displayPrice} low={weekLow} high={weekHigh} />
                  </div>
                </div>

                {/* Quote Snapshot */}
                <div className="px-4 py-2 divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                  {[
                    { label: 'Previous Close', value: prevClose > 0 ? formatMarketPrice(prevClose, displayCurrency) : '—' },
                    { label: 'Latest Open', value: dayOpen > 0 ? formatMarketPrice(dayOpen, displayCurrency) : '—' },
                    { label: 'Volume', value: formatCompactVolume(dayVolume) },
                    { label: 'Avg Volume', value: riskMetrics ? formatCompactVolume(riskMetrics.avgVolume) : '—' },
                    {
                      label: 'Dist. from 52W High',
                      value: distFrom52wHigh !== null ? `${distFrom52wHigh >= 0 ? '+' : ''}${distFrom52wHigh.toFixed(2)}%` : '—',
                      tone: distFrom52wHigh !== null && distFrom52wHigh < -15 ? 'text-rose-600 dark:text-rose-400' : undefined,
                    },
                  ].map((item) => (
                    <div key={item.label} className="py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">{item.label}</span>
                      <span className={`font-mono-num font-semibold ${item.tone || 'text-slate-900 dark:text-slate-100'}`}>
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Risk & Return Profile */}
                <div className="px-4 py-2 divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                  <p className="py-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Risk Metrics ({range.toUpperCase()})
                  </p>
                  {[
                    {
                      label: 'Period Return',
                      value: riskMetrics ? `${riskMetrics.periodReturnPct >= 0 ? '+' : ''}${riskMetrics.periodReturnPct}%` : '—',
                      tone: (riskMetrics?.periodReturnPct ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
                    },
                    {
                      label: 'Annualized Volatility',
                      value: riskMetrics ? `${riskMetrics.volatilityAnnualizedPct}%` : '—',
                    },
                    {
                      label: 'Max Drawdown',
                      value: riskMetrics ? `${riskMetrics.maxDrawdownPct}%` : '—',
                      tone: 'text-rose-600 dark:text-rose-400',
                    },
                    {
                      label: 'Return / Volatility',
                      value: riskMetrics?.returnToVolRatio !== null && riskMetrics?.returnToVolRatio !== undefined ? String(riskMetrics.returnToVolRatio) : '—',
                    },
                    {
                      label: 'Positive Bars',
                      value: riskMetrics ? `${riskMetrics.positiveDaysPct}%` : '—',
                    },
                    {
                      label: 'Best / Worst Bar',
                      value: riskMetrics ? `+${riskMetrics.bestDayPct}% / ${riskMetrics.worstDayPct}%` : '—',
                    },
                    {
                      label: 'ATR (14)',
                      value: riskMetrics?.latestAtr14 !== null && riskMetrics?.latestAtr14 !== undefined ? formatMarketPrice(riskMetrics.latestAtr14, displayCurrency) : '—',
                    },
                  ].map((item) => (
                    <div key={item.label} className="py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">{item.label}</span>
                      <span className={`font-mono-num font-semibold ${item.tone || 'text-slate-900 dark:text-slate-100'}`}>
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tab 4: AI Analyst */}
            {inspectorTab === 'ai' && (
              <StockAiAnalystPanel
                symbol={activeSymbol}
                range={range}
                currency={displayCurrency}
                position={holdings.find((h) => h.symbol === activeSymbol)}
                cachedResult={aiCache[`${activeSymbol}:${range}`] ?? null}
                autoRunTick={aiAutoRunTick}
                onResult={(key, payload) =>
                  setAiCache((prev) => ({ ...prev, [key]: payload }))
                }
              />
            )}
          </aside>
        </div>
      </section>

      {/* 3. Unified Bottom Workbench: Positions / Screener / Price History */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/70 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-5 overflow-x-auto bl-no-scrollbar">
            {(
              [
                { id: 'positions', label: `Watch Positions (${holdings.length})` },
                { id: 'screener', label: `Market Screener (${watchlist.length})` },
                { id: 'history', label: `Price History (${candles.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setWorkbenchTab(tab.id)}
                className={`relative py-3 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  workbenchTab === tab.id
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
                {workbenchTab === tab.id && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-sky-500"
                  />
                )}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 py-2 shrink-0">
            {workbenchTab === 'positions' && (
              <>
                <button
                  type="button"
                  onClick={handleExportPositions}
                  disabled={holdings.length === 0}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export
                </button>
                <button
                  type="button"
                  onClick={openNewHolding}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Log {activeSymbol}
                </button>
              </>
            )}
            {workbenchTab === 'history' && (
              <button
                type="button"
                onClick={handleExportHistory}
                disabled={candles.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download CSV
              </button>
            )}
          </div>
        </div>

        {/* Workbench Tab: Watch Positions */}
        {workbenchTab === 'positions' && (
          <div>
            {showHoldingForm && (
              <form
                onSubmit={handleSaveHolding}
                className="px-4 py-3 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-end gap-3"
              >
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Symbol</label>
                  <input
                    type="text"
                    readOnly
                    value={editingSymbol || activeSymbol}
                    className="h-8 w-28 px-2.5 text-xs font-mono-num font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Shares</label>
                  <input
                    type="number"
                    step="any"
                    min="0.0001"
                    required
                    value={holdingShares}
                    onChange={(e) => setHoldingShares(e.target.value)}
                    placeholder="e.g. 100"
                    className="h-8 w-32 px-2.5 text-xs font-mono-num rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Avg Cost ({quotes[editingSymbol || activeSymbol]?.currency || displayCurrency})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={holdingAvgCost}
                    onChange={(e) => setHoldingAvgCost(e.target.value)}
                    placeholder="0.00"
                    className="h-8 w-36 px-2.5 text-xs font-mono-num rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-sky-500"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="h-8 px-3.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Save position
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowHoldingForm(false);
                      setEditingSymbol(null);
                    }}
                    className="h-8 px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {positionSummary.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 border-b border-slate-200/70 dark:border-slate-800/70 text-xs bg-slate-50/50 dark:bg-slate-950/30">
                {positionSummary.map((agg) => (
                  <div key={agg.currency} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono-num">
                    <span className="font-sans text-slate-500 dark:text-slate-400">
                      {agg.currency} ({agg.count})
                    </span>
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {formatMarketPrice(agg.value, agg.currency)}
                    </span>
                    <span
                      className={`font-semibold ${
                        agg.pnl >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {agg.pnl >= 0 ? '+' : ''}
                      {formatMarketPrice(agg.pnl, agg.currency)} ({agg.pnlPct >= 0 ? '+' : ''}
                      {agg.pnlPct.toFixed(2)}%)
                    </span>
                    {agg.currency === 'TWD' && ntdToPhpRate > 0 && (
                      <span className="text-[11px] text-slate-400">
                        ≈ ₱{Math.round(agg.value * ntdToPhpRate).toLocaleString()}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {holdings.length === 0 ? (
              <div className="px-4 py-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No watch positions recorded yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Log shares and average buy price for any Taiwan, Philippines, or global symbol to track live unrealized profit and loss on this device.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pl-4 pr-3">Symbol</th>
                      <th className="py-2.5 px-3 text-right">Shares</th>
                      <th className="py-2.5 px-3 text-right">Avg Cost</th>
                      <th className="py-2.5 px-3 text-right">Last Price</th>
                      <th className="py-2.5 px-3 text-right">Market Value</th>
                      <th className="py-2.5 px-3 text-right">Unrealized P/L</th>
                      <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {holdings.map((h) => {
                      const q = quotes[h.symbol];
                      const cur = q?.currency || h.currency;
                      const mktPrice = q?.price ?? h.avgCost;
                      const costBasis = h.shares * h.avgCost;
                      const mktValue = h.shares * mktPrice;
                      const pnl = mktValue - costBasis;
                      const pnlPct = costBasis > 0 ? (pnl / costBasis) * 100 : 0;
                      return (
                        <tr
                          key={h.symbol}
                          className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors"
                        >
                          <td className="py-2.5 pl-4 pr-3">
                            <button
                              type="button"
                              onClick={() => setActiveSymbol(h.symbol)}
                              className="font-mono-num font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              {h.symbol}
                            </button>
                            <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400">
                              {FRIENDLY_NAMES[h.symbol] || q?.shortName || ''}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-slate-900 dark:text-slate-100">
                            {h.shares}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                            {formatMarketPrice(h.avgCost, cur)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-slate-900 dark:text-slate-100">
                            {formatMarketPrice(mktPrice, cur)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                            {formatMarketPrice(mktValue, cur)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono-num font-semibold ${
                              pnl >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {pnl >= 0 ? '+' : ''}
                            {formatMarketPrice(pnl, cur)} ({pnlPct >= 0 ? '+' : ''}
                            {pnlPct.toFixed(2)}%)
                          </td>
                          <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              aria-label={`Edit ${h.symbol}`}
                              onClick={() => openEditHolding(h)}
                              className="p-1 text-slate-400 hover:text-sky-500 cursor-pointer mr-1"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${h.symbol}`}
                              onClick={() =>
                                setHoldings((prev) => prev.filter((item) => item.symbol !== h.symbol))
                              }
                              className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Workbench Tab: Live Cross-Market Screener */}
        {workbenchTab === 'screener' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-4 pr-3">
                    <button
                      type="button"
                      onClick={() => handleSortScreener('symbol')}
                      className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      Symbol{sortIcon(screenerSort.key === 'symbol', screenerSort.dir)}
                    </button>
                  </th>
                  <th className="py-2.5 px-3">Market</th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSortScreener('price')}
                      className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      Last Price{sortIcon(screenerSort.key === 'price', screenerSort.dir)}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSortScreener('changePct')}
                      className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      Daily Chg{sortIcon(screenerSort.key === 'changePct', screenerSort.dir)}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[120px]">Day Range</th>
                  <th className="py-2.5 px-3 min-w-[120px]">
                    <button
                      type="button"
                      onClick={() => handleSortScreener('weekPos')}
                      className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      52W Position{sortIcon(screenerSort.key === 'weekPos', screenerSort.dir)}
                    </button>
                  </th>
                  <th className="py-2.5 pl-3 pr-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleSortScreener('volume')}
                      className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      Volume{sortIcon(screenerSort.key === 'volume', screenerSort.dir)}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {screenerRows.map((row) => {
                  const q = row.quote;
                  const up = (q?.change ?? 0) >= 0;
                  const selected = row.symbol === activeSymbol;
                  return (
                    <tr
                      key={row.symbol}
                      onClick={() => setActiveSymbol(row.symbol)}
                      className={`cursor-pointer transition-colors ${
                        selected
                          ? 'bg-sky-50/80 dark:bg-sky-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-3">
                        <span className="font-mono-num font-bold text-slate-900 dark:text-slate-100">
                          {row.symbol}
                        </span>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                          {row.name}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                        {REGION_LABEL[row.region]}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                        {q ? formatMarketPrice(q.price, q.currency) : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-num font-semibold ${
                          q
                            ? up
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {q
                          ? `${up ? '+' : ''}${q.change.toFixed(2)} (${up ? '+' : ''}${q.changePct.toFixed(2)}%)`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <RangeBar value={q?.price ?? 0} low={q?.dayLow} high={q?.dayHigh} />
                      </td>
                      <td className="py-2.5 px-3">
                        <RangeBar value={q?.price ?? 0} low={q?.fiftyTwoWeekLow} high={q?.fiftyTwoWeekHigh} />
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right font-mono-num text-slate-700 dark:text-slate-300">
                        {q ? formatCompactVolume(q.volume) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Workbench Tab: Price History (OHLCV) */}
        {workbenchTab === 'history' && (
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            {reverseHistory.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-500">
                No historical bars loaded yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                  <tr className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pl-4 pr-3">Date / Time</th>
                    <th className="py-2.5 px-3 text-right">Open</th>
                    <th className="py-2.5 px-3 text-right">High</th>
                    <th className="py-2.5 px-3 text-right">Low</th>
                    <th className="py-2.5 px-3 text-right">Close</th>
                    <th className="py-2.5 px-3 text-right">Change %</th>
                    <th className="py-2.5 pl-3 pr-4 text-right">Volume</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono-num">
                  {reverseHistory.slice(0, 120).map((bar) => (
                    <tr key={bar.ts} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                      <td className="py-2 pl-4 pr-3 font-sans text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {bar.dateLabel}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400">
                        {formatMarketPrice(bar.open, displayCurrency)}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400">
                        {formatMarketPrice(bar.high, displayCurrency)}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400">
                        {formatMarketPrice(bar.low, displayCurrency)}
                      </td>
                      <td className="py-2 px-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                        {formatMarketPrice(bar.close, displayCurrency)}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-semibold ${
                          bar.chgPct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {bar.chgPct >= 0 ? '+' : ''}
                        {bar.chgPct.toFixed(2)}%
                      </td>
                      <td className="py-2 pl-3 pr-4 text-right text-slate-600 dark:text-slate-400">
                        {formatCompactVolume(bar.volume)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
