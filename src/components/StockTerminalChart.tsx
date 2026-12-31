import React, { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { GitCompare, Loader2, X } from 'lucide-react';
import {
  formatCompactVolume,
  formatMarketPrice,
  type StockCandle,
  type TechnicalPoint,
} from '../utils/stockAnalytics';

export type ChartMode = 'candles' | 'area' | 'line';
export type OscillatorMode = 'rsi' | 'macd' | 'atr' | 'none';

interface StockTerminalChartProps {
  activeSymbol: string;
  compareSymbol: string;
  watchlist: string[];
  friendlyNames: Record<string, string>;
  currency: string;
  enriched: TechnicalPoint[];
  candles: StockCandle[];
  compareCandles: StockCandle[];
  lastPrice: number;
  isUp: boolean;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onChangeCompare: (symbol: string) => void;
}

interface CandleShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: TechnicalPoint;
}

const CandlestickShape: React.FC<CandleShapeProps> = ({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  payload,
}) => {
  if (!payload || width <= 0 || height < 0) return null;
  const { open, close, high, low } = payload;
  const maxVal = Math.max(high, open, close);
  const minVal = Math.min(low, open, close);
  const span = maxVal - minVal;
  const centerX = x + width / 2;
  const bullish = close >= open;
  const color = bullish ? '#10B981' : '#F43F5E';

  if (span <= 0 || height === 0) {
    return (
      <line
        x1={x + width * 0.15}
        y1={y}
        x2={x + width * 0.85}
        y2={y}
        stroke={color}
        strokeWidth={1.5}
      />
    );
  }

  const ratio = height / span;
  const bodyTopVal = Math.max(open, close);
  const bodyBottomVal = Math.min(open, close);
  const bodyY = y + (maxVal - bodyTopVal) * ratio;
  const bodyBottomY = y + (maxVal - bodyBottomVal) * ratio;
  const bodyHeight = Math.max(1.5, bodyBottomY - bodyY);
  const bodyWidth = Math.max(2, Math.min(width * 0.72, 12));

  return (
    <g>
      <line x1={centerX} y1={y} x2={centerX} y2={y + height} stroke={color} strokeWidth={1.2} />
      <rect
        x={centerX - bodyWidth / 2}
        y={bodyY}
        width={bodyWidth}
        height={bodyHeight}
        fill={bullish ? color : color}
        fillOpacity={bullish ? 0.92 : 0.92}
        rx={0.5}
      />
    </g>
  );
};

interface ComparePoint {
  dateLabel: string;
  primaryPct: number;
  comparePct: number | null;
}

const formatAxisPrice = (val: number): string => {
  if (!Number.isFinite(val)) return '';
  if (Math.abs(val) >= 10000) return `${(val / 1000).toFixed(1)}k`;
  if (Math.abs(val) >= 1000) return val.toFixed(0);
  if (Math.abs(val) >= 10) return val.toFixed(1);
  return val.toFixed(2);
};

export const StockTerminalChart: React.FC<StockTerminalChartProps> = ({
  activeSymbol,
  compareSymbol,
  watchlist,
  friendlyNames,
  currency,
  enriched,
  candles,
  compareCandles,
  lastPrice,
  isUp,
  loading,
  error,
  onRetry,
  onChangeCompare,
}) => {
  const [chartMode, setChartMode] = useState<ChartMode>('candles');
  const [oscillator, setOscillator] = useState<OscillatorMode>('rsi');
  const [showSma20, setShowSma20] = useState(true);
  const [showSma50, setShowSma50] = useState(true);
  const [showSma200, setShowSma200] = useState(false);
  const [showEma12, setShowEma12] = useState(false);
  const [showBollinger, setShowBollinger] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const isComparing = Boolean(
    compareSymbol && compareSymbol !== activeSymbol && compareCandles.length > 1 && candles.length > 1
  );

  const compareSeries = useMemo<ComparePoint[]>(() => {
    if (!isComparing) return [];
    const baseA = candles[0].close || 1;
    const baseB = compareCandles[0].close || 1;
    const byDateB = new Map<string, number>();
    for (const c of compareCandles) {
      byDateB.set(c.dateLabel, ((c.close - baseB) / baseB) * 100);
    }
    return candles.map((c) => ({
      dateLabel: c.dateLabel,
      primaryPct: Number((((c.close - baseA) / baseA) * 100).toFixed(2)),
      comparePct: byDateB.has(c.dateLabel)
        ? Number((byDateB.get(c.dateLabel) as number).toFixed(2))
        : null,
    }));
  }, [isComparing, candles, compareCandles]);

  const compareSpread = useMemo(() => {
    if (!isComparing || compareSeries.length === 0) return null;
    const last = compareSeries[compareSeries.length - 1];
    const lastB = [...compareSeries].reverse().find((pt) => pt.comparePct !== null);
    if (!lastB || lastB.comparePct === null) return null;
    return {
      primaryPct: last.primaryPct,
      comparePct: lastB.comparePct,
      spread: Number((last.primaryPct - lastB.comparePct).toFixed(2)),
    };
  }, [isComparing, compareSeries]);

  const priceDomain = useMemo<[number, number] | ['auto', 'auto']>(() => {
    if (enriched.length === 0) return ['auto', 'auto'];
    let lo = Infinity;
    let hi = -Infinity;
    for (const pt of enriched) {
      const candidateLo =
        showBollinger && pt.bbLower !== null
          ? Math.min(pt.low, pt.bbLower)
          : chartMode === 'candles'
            ? pt.low
            : pt.close;
      const candidateHi =
        showBollinger && pt.bbUpper !== null
          ? Math.max(pt.high, pt.bbUpper)
          : chartMode === 'candles'
            ? pt.high
            : pt.close;
      if (candidateLo > 0 && candidateLo < lo) lo = candidateLo;
      if (candidateHi > hi) hi = candidateHi;
      if (showSma20 && pt.sma20 !== null) {
        if (pt.sma20 < lo) lo = pt.sma20;
        if (pt.sma20 > hi) hi = pt.sma20;
      }
      if (showSma50 && pt.sma50 !== null) {
        if (pt.sma50 < lo) lo = pt.sma50;
        if (pt.sma50 > hi) hi = pt.sma50;
      }
      if (showSma200 && pt.sma200 !== null) {
        if (pt.sma200 < lo) lo = pt.sma200;
        if (pt.sma200 > hi) hi = pt.sma200;
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return ['auto', 'auto'];
    const pad = (hi - lo) * 0.06;
    return [Number(Math.max(0, lo - pad).toFixed(4)), Number((hi + pad).toFixed(4))];
  }, [enriched, chartMode, showBollinger, showSma20, showSma50, showSma200]);

  const activePoint =
    hoveredIdx !== null && enriched[hoveredIdx]
      ? enriched[hoveredIdx]
      : enriched.length > 0
        ? enriched[enriched.length - 1]
        : null;

  const activeBarChangePct = useMemo(() => {
    if (!activePoint) return 0;
    const idx = hoveredIdx !== null ? hoveredIdx : enriched.length - 1;
    const prev = idx > 0 ? enriched[idx - 1]?.close : activePoint.open;
    if (!prev || prev <= 0) return 0;
    return ((activePoint.close - prev) / prev) * 100;
  }, [activePoint, hoveredIdx, enriched]);

  const strokeAccent = isUp ? '#10B981' : '#F43F5E';

  const latestRsi = useMemo(() => {
    for (let i = enriched.length - 1; i >= 0; i -= 1) {
      if (enriched[i].rsi14 !== null) return enriched[i].rsi14;
    }
    return null;
  }, [enriched]);

  const latestMacd = useMemo(() => {
    for (let i = enriched.length - 1; i >= 0; i -= 1) {
      if (enriched[i].macd !== null) return enriched[i];
    }
    return null;
  }, [enriched]);

  const latestAtr = useMemo(() => {
    for (let i = enriched.length - 1; i >= 0; i -= 1) {
      if (enriched[i].atr14 !== null) return enriched[i].atr14;
    }
    return null;
  }, [enriched]);

  const tooltipClass =
    'rounded-md border border-slate-300 dark:border-slate-700 bg-white/95 dark:bg-slate-950/95 px-2.5 py-2 text-[11px] shadow-md backdrop-blur-sm';

  return (
    <div className="flex flex-col min-w-0">
      {/* Toolbar: Chart Type + Overlays + Compare */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {/* Chart Style Segmented Switch */}
          <div className="inline-flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
            {(
              [
                { id: 'candles', label: 'Candles' },
                { id: 'area', label: 'Area' },
                { id: 'line', label: 'Line' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={isComparing}
                onClick={() => setChartMode(m.id)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                  chartMode === m.id && !isComparing
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Overlay toggles */}
          <div className="flex flex-wrap items-center gap-1">
            {[
              { label: 'SMA 20', active: showSma20, color: '#F59E0B', toggle: () => setShowSma20((v) => !v) },
              { label: 'SMA 50', active: showSma50, color: '#0EA5E9', toggle: () => setShowSma50((v) => !v) },
              { label: 'SMA 200', active: showSma200, color: '#EC4899', toggle: () => setShowSma200((v) => !v) },
              { label: 'EMA 12', active: showEma12, color: '#8B5CF6', toggle: () => setShowEma12((v) => !v) },
              { label: 'BB', active: showBollinger, color: '#64748B', toggle: () => setShowBollinger((v) => !v) },
              { label: 'Vol', active: showVolume, color: '#10B981', toggle: () => setShowVolume((v) => !v) },
            ].map((ind) => (
              <button
                key={ind.label}
                type="button"
                disabled={isComparing}
                onClick={ind.toggle}
                className={`inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                  ind.active && !isComparing
                    ? 'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-0.5 rounded-full"
                  style={{ backgroundColor: ind.active && !isComparing ? ind.color : '#94A3B8' }}
                />
                {ind.label}
              </button>
            ))}
          </div>
        </div>

        {/* Compare selector */}
        <div className="inline-flex items-center gap-1.5 shrink-0">
          <GitCompare className="w-3.5 h-3.5 text-slate-400" />
          <select
            aria-label="Compare with another stock"
            value={compareSymbol}
            onChange={(e) => onChangeCompare(e.target.value)}
            className="h-7 px-2 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
          >
            <option value="">Compare %</option>
            {watchlist
              .filter((s) => s !== activeSymbol)
              .map((s) => (
                <option key={s} value={s}>
                  {s} {friendlyNames[s] ? `· ${friendlyNames[s]}` : ''}
                </option>
              ))}
          </select>
          {compareSymbol && (
            <button
              type="button"
              onClick={() => onChangeCompare('')}
              aria-label="Clear comparison"
              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Live OHLCV Crosshair Readout Line */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 text-[11px] font-mono-num border-b border-slate-200/70 dark:border-slate-800/60 bg-slate-50/70 dark:bg-slate-950/35">
        {isComparing && compareSpread ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-slate-500 dark:text-slate-400 font-sans">Normalized Return</span>
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              {activeSymbol} {compareSpread.primaryPct >= 0 ? '+' : ''}
              {compareSpread.primaryPct.toFixed(2)}%
            </span>
            <span className="font-semibold text-sky-600 dark:text-sky-400">
              {compareSymbol} {compareSpread.comparePct >= 0 ? '+' : ''}
              {compareSpread.comparePct.toFixed(2)}%
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              Spread{' '}
              <strong
                className={
                  compareSpread.spread >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }
              >
                {compareSpread.spread >= 0 ? '+' : ''}
                {compareSpread.spread.toFixed(2)} pts
              </strong>
            </span>
          </div>
        ) : activePoint ? (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-slate-600 dark:text-slate-300">
              <span className="font-sans font-semibold text-slate-900 dark:text-slate-100">
                {activePoint.dateLabel}
              </span>
              <span>
                O <strong className="text-slate-900 dark:text-slate-100">{formatAxisPrice(activePoint.open)}</strong>
              </span>
              <span>
                H <strong className="text-slate-900 dark:text-slate-100">{formatAxisPrice(activePoint.high)}</strong>
              </span>
              <span>
                L <strong className="text-slate-900 dark:text-slate-100">{formatAxisPrice(activePoint.low)}</strong>
              </span>
              <span>
                C{' '}
                <strong
                  className={
                    activePoint.close >= activePoint.open
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }
                >
                  {formatAxisPrice(activePoint.close)}
                </strong>
              </span>
              <span
                className={`font-semibold ${
                  activeBarChangePct >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {activeBarChangePct >= 0 ? '+' : ''}
                {activeBarChangePct.toFixed(2)}%
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                Vol {formatCompactVolume(activePoint.volume)}
              </span>
            </div>

            <div className="hidden md:flex items-center gap-3 text-[11px]">
              {showSma20 && activePoint.sma20 !== null && (
                <span className="text-amber-600 dark:text-amber-400">
                  SMA20 {formatAxisPrice(activePoint.sma20)}
                </span>
              )}
              {showSma50 && activePoint.sma50 !== null && (
                <span className="text-sky-600 dark:text-sky-400">
                  SMA50 {formatAxisPrice(activePoint.sma50)}
                </span>
              )}
              {showSma200 && activePoint.sma200 !== null && (
                <span className="text-pink-600 dark:text-pink-400">
                  SMA200 {formatAxisPrice(activePoint.sma200)}
                </span>
              )}
              {showEma12 && activePoint.ema12 !== null && (
                <span className="text-violet-600 dark:text-violet-400">
                  EMA12 {formatAxisPrice(activePoint.ema12)}
                </span>
              )}
            </div>
          </>
        ) : (
          <span className="text-slate-400 font-sans">Select a symbol to inspect OHLCV bars</span>
        )}
      </div>

      {/* Main Price Chart Canvas */}
      <div className="h-[340px] sm:h-[380px] w-full px-2 pt-2">
        {loading ? (
          <div className="h-full flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-sky-500" />
            <span>Loading {activeSymbol} market series…</span>
          </div>
        ) : error ? (
          <div className="h-full flex flex-col items-center justify-center text-center gap-3 px-4">
            <p className="text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="px-3.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Retry request
            </button>
          </div>
        ) : isComparing ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={compareSeries} margin={{ top: 10, right: 8, left: 6, bottom: 2 }}>
              <CartesianGrid strokeDasharray="2 4" stroke="rgba(148,163,184,0.18)" />
              <XAxis
                dataKey="dateLabel"
                tick={{ fontSize: 10, fill: '#94A3B8' }}
                minTickGap={42}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                orientation="right"
                tick={{ fontSize: 10, fill: '#94A3B8' }}
                tickFormatter={(v) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(1)}%`}
                axisLine={false}
                tickLine={false}
                width={58}
              />
              <ReferenceLine y={0} stroke="#64748B" strokeDasharray="3 3" />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  return (
                    <div className={tooltipClass}>
                      <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">{label}</p>
                      {payload.map((entry) => (
                        <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4 font-mono-num">
                          <span style={{ color: entry.color }}>{entry.name}</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {Number(entry.value) >= 0 ? '+' : ''}
                            {Number(entry.value).toFixed(2)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                }}
              />
              <Line
                type="monotone"
                dataKey="primaryPct"
                name={activeSymbol}
                stroke="#10B981"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="comparePct"
                name={compareSymbol}
                stroke="#38BDF8"
                strokeWidth={2}
                dot={false}
                connectNulls
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={enriched}
              margin={{ top: 10, right: 8, left: 6, bottom: 0 }}
              onMouseMove={(state) => {
                if (typeof state?.activeTooltipIndex === 'number') {
                  setHoveredIdx(state.activeTooltipIndex);
                }
              }}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <defs>
                <linearGradient id="blProStockArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeAccent} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={strokeAccent} stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="2 4" stroke="rgba(148,163,184,0.16)" />
              <XAxis
                dataKey="dateLabel"
                tick={{ fontSize: 10, fill: '#94A3B8' }}
                minTickGap={44}
                axisLine={false}
                tickLine={false}
                hide={showVolume}
              />
              <YAxis
                orientation="right"
                domain={priceDomain}
                tick={{ fontSize: 10, fill: '#94A3B8' }}
                tickFormatter={formatAxisPrice}
                axisLine={false}
                tickLine={false}
                width={60}
              />
              {lastPrice > 0 && (
                <ReferenceLine
                  y={lastPrice}
                  stroke={strokeAccent}
                  strokeDasharray="3 3"
                  strokeOpacity={0.65}
                  label={{
                    value: formatAxisPrice(lastPrice),
                    position: 'insideTopRight',
                    fill: strokeAccent,
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                />
              )}
              <Tooltip
                cursor={{ stroke: '#64748B', strokeDasharray: '3 3', strokeWidth: 1 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const pt = payload[0].payload as TechnicalPoint;
                  const bull = pt.close >= pt.open;
                  return (
                    <div className={tooltipClass}>
                      <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5 border-b border-slate-200 dark:border-slate-800 pb-1">
                        {pt.dateLabel}
                      </p>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 font-mono-num">
                        <span className="text-slate-500">Open</span>
                        <span className="text-right text-slate-900 dark:text-slate-100">
                          {formatMarketPrice(pt.open, currency)}
                        </span>
                        <span className="text-slate-500">High</span>
                        <span className="text-right text-slate-900 dark:text-slate-100">
                          {formatMarketPrice(pt.high, currency)}
                        </span>
                        <span className="text-slate-500">Low</span>
                        <span className="text-right text-slate-900 dark:text-slate-100">
                          {formatMarketPrice(pt.low, currency)}
                        </span>
                        <span className="text-slate-500">Close</span>
                        <span
                          className={`text-right font-semibold ${
                            bull ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatMarketPrice(pt.close, currency)}
                        </span>
                        <span className="text-slate-500">Volume</span>
                        <span className="text-right text-slate-700 dark:text-slate-300">
                          {formatCompactVolume(pt.volume)}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />

              {showBollinger && (
                <>
                  <Area
                    type="monotone"
                    dataKey="bbRange"
                    name="Bollinger Band"
                    fill="#94A3B8"
                    fillOpacity={0.09}
                    stroke="none"
                    isAnimationActive={false}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="bbUpper"
                    stroke="#94A3B8"
                    strokeWidth={1}
                    strokeDasharray="2 3"
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="bbLower"
                    stroke="#94A3B8"
                    strokeWidth={1}
                    strokeDasharray="2 3"
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                </>
              )}

              {chartMode === 'candles' ? (
                <Bar
                  dataKey="candleRange"
                  name="OHLC"
                  shape={<CandlestickShape />}
                  isAnimationActive={false}
                />
              ) : chartMode === 'area' ? (
                <Area
                  type="monotone"
                  dataKey="close"
                  name="Price"
                  stroke={strokeAccent}
                  strokeWidth={2}
                  fill="url(#blProStockArea)"
                  isAnimationActive={false}
                />
              ) : (
                <Line
                  type="monotone"
                  dataKey="close"
                  name="Price"
                  stroke={strokeAccent}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              )}

              {showSma20 && (
                <Line
                  type="monotone"
                  dataKey="sma20"
                  name="SMA 20"
                  stroke="#F59E0B"
                  strokeWidth={1.35}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              )}
              {showSma50 && (
                <Line
                  type="monotone"
                  dataKey="sma50"
                  name="SMA 50"
                  stroke="#0EA5E9"
                  strokeWidth={1.35}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              )}
              {showSma200 && (
                <Line
                  type="monotone"
                  dataKey="sma200"
                  name="SMA 200"
                  stroke="#EC4899"
                  strokeWidth={1.35}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              )}
              {showEma12 && (
                <Line
                  type="monotone"
                  dataKey="ema12"
                  name="EMA 12"
                  stroke="#8B5CF6"
                  strokeWidth={1.25}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Docked Volume Sub-Strip */}
      {!isComparing && showVolume && !loading && !error && enriched.length > 0 && (
        <div className="h-[82px] w-full px-2 border-t border-slate-200/70 dark:border-slate-800/60">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={enriched} margin={{ top: 6, right: 8, left: 6, bottom: 2 }}>
              <XAxis
                dataKey="dateLabel"
                tick={{ fontSize: 10, fill: '#94A3B8' }}
                minTickGap={44}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                orientation="right"
                tick={{ fontSize: 10, fill: '#94A3B8' }}
                tickFormatter={(v) => formatCompactVolume(Number(v))}
                axisLine={false}
                tickLine={false}
                width={60}
                tickCount={2}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  return (
                    <div className={tooltipClass}>
                      <span className="text-slate-500 mr-2">{label}</span>
                      <strong className="font-mono-num text-slate-900 dark:text-slate-100">
                        Vol {formatCompactVolume(Number(payload[0].value))}
                      </strong>
                    </div>
                  );
                }}
              />
              <Bar dataKey="volume" name="Volume" isAnimationActive={false}>
                {enriched.map((pt) => (
                  <Cell
                    key={pt.ts}
                    fill={pt.close >= pt.open ? '#10B981' : '#F43F5E'}
                    fillOpacity={0.55}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Docked Technical Oscillator Pane */}
      <div className="border-t border-slate-200 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200/60 dark:border-slate-800/50">
          <div className="flex items-center gap-3 text-xs font-mono-num">
            {oscillator === 'rsi' && (
              <>
                <span className="font-sans font-semibold text-slate-700 dark:text-slate-200">
                  RSI (14)
                </span>
                <span
                  className={
                    latestRsi === null
                      ? 'text-slate-400'
                      : latestRsi >= 70
                        ? 'text-rose-600 dark:text-rose-400 font-semibold'
                        : latestRsi <= 30
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : 'text-sky-600 dark:text-sky-400 font-semibold'
                  }
                >
                  {latestRsi !== null ? latestRsi.toFixed(1) : '—'}
                </span>
                <span className="text-slate-400 hidden sm:inline">70 Overbought · 30 Oversold</span>
              </>
            )}
            {oscillator === 'macd' && (
              <>
                <span className="font-sans font-semibold text-slate-700 dark:text-slate-200">
                  MACD (12, 26, 9)
                </span>
                {latestMacd?.macd !== null && latestMacd?.macd !== undefined && (
                  <>
                    <span className="text-sky-600 dark:text-sky-400">
                      M {latestMacd.macd.toFixed(2)}
                    </span>
                    <span className="text-amber-600 dark:text-amber-400">
                      S {latestMacd.macdSignal?.toFixed(2) ?? '—'}
                    </span>
                    <span
                      className={
                        (latestMacd.macdHist ?? 0) >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }
                    >
                      H {latestMacd.macdHist?.toFixed(2) ?? '—'}
                    </span>
                  </>
                )}
              </>
            )}
            {oscillator === 'atr' && (
              <>
                <span className="font-sans font-semibold text-slate-700 dark:text-slate-200">
                  ATR (14)
                </span>
                <span className="text-amber-600 dark:text-amber-400 font-semibold">
                  {latestAtr !== null ? formatMarketPrice(latestAtr, currency) : '—'}
                </span>
                <span className="text-slate-400 hidden sm:inline">Average True Range volatility</span>
              </>
            )}
            {oscillator === 'none' && (
              <span className="font-sans text-slate-500 dark:text-slate-400">
                Oscillator panel hidden
              </span>
            )}
          </div>

          <div className="inline-flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
            {(
              [
                { id: 'rsi', label: 'RSI' },
                { id: 'macd', label: 'MACD' },
                { id: 'atr', label: 'ATR' },
                { id: 'none', label: 'Hide' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setOscillator(t.id)}
                className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer transition-colors ${
                  oscillator === t.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {oscillator !== 'none' && !loading && !error && enriched.length > 0 && (
          <div className="h-[140px] w-full px-2 py-1.5">
            {oscillator === 'rsi' ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={enriched} margin={{ top: 4, right: 8, left: 6, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 4" stroke="rgba(148,163,184,0.16)" vertical={false} />
                  <XAxis dataKey="dateLabel" tick={{ fontSize: 10, fill: '#94A3B8' }} minTickGap={48} axisLine={false} tickLine={false} />
                  <YAxis orientation="right" domain={[0, 100]} ticks={[30, 50, 70]} tick={{ fontSize: 10, fill: '#94A3B8' }} axisLine={false} tickLine={false} width={60} />
                  <ReferenceLine y={70} stroke="#F43F5E" strokeDasharray="3 3" strokeOpacity={0.7} />
                  <ReferenceLine y={30} stroke="#10B981" strokeDasharray="3 3" strokeOpacity={0.7} />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length || payload[0].value == null) return null;
                      return (
                        <div className={tooltipClass}>
                          <span className="text-slate-500 mr-2">{label}</span>
                          <strong className="font-mono-num text-sky-600 dark:text-sky-400">
                            RSI {Number(payload[0].value).toFixed(1)}
                          </strong>
                        </div>
                      );
                    }}
                  />
                  <Line type="monotone" dataKey="rsi14" name="RSI (14)" stroke="#38BDF8" strokeWidth={1.75} dot={false} connectNulls isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : oscillator === 'macd' ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={enriched} margin={{ top: 4, right: 8, left: 6, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 4" stroke="rgba(148,163,184,0.16)" vertical={false} />
                  <XAxis dataKey="dateLabel" tick={{ fontSize: 10, fill: '#94A3B8' }} minTickGap={48} axisLine={false} tickLine={false} />
                  <YAxis orientation="right" tick={{ fontSize: 10, fill: '#94A3B8' }} axisLine={false} tickLine={false} width={60} />
                  <ReferenceLine y={0} stroke="#64748B" strokeDasharray="3 3" />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as TechnicalPoint;
                      return (
                        <div className={tooltipClass}>
                          <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">{label}</p>
                          <div className="space-y-0.5 font-mono-num">
                            <div className="text-sky-600 dark:text-sky-400">MACD {pt.macd?.toFixed(2) ?? '—'}</div>
                            <div className="text-amber-600 dark:text-amber-400">Signal {pt.macdSignal?.toFixed(2) ?? '—'}</div>
                            <div className={(pt.macdHist ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                              Hist {pt.macdHist?.toFixed(2) ?? '—'}
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="macdHist" name="Histogram" isAnimationActive={false}>
                    {enriched.map((pt) => (
                      <Cell key={pt.ts} fill={(pt.macdHist ?? 0) >= 0 ? '#10B981' : '#F43F5E'} fillOpacity={0.75} />
                    ))}
                  </Bar>
                  <Line type="monotone" dataKey="macd" stroke="#38BDF8" strokeWidth={1.5} dot={false} connectNulls isAnimationActive={false} />
                  <Line type="monotone" dataKey="macdSignal" stroke="#F59E0B" strokeWidth={1.5} dot={false} connectNulls isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <AtrSeriesChart data={enriched} currency={currency} tooltipClass={tooltipClass} />
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const AtrSeriesChart: React.FC<{
  data: TechnicalPoint[];
  currency: string;
  tooltipClass: string;
}> = ({ data, currency, tooltipClass }) => (
  <ResponsiveContainer width="100%" height="100%">
    <LineChart data={data} margin={{ top: 4, right: 8, left: 6, bottom: 0 }}>
      <CartesianGrid strokeDasharray="2 4" stroke="rgba(148,163,184,0.16)" vertical={false} />
      <XAxis dataKey="dateLabel" tick={{ fontSize: 10, fill: '#94A3B8' }} minTickGap={48} axisLine={false} tickLine={false} />
      <YAxis orientation="right" tick={{ fontSize: 10, fill: '#94A3B8' }} tickFormatter={formatAxisPrice} axisLine={false} tickLine={false} width={60} />
      <Tooltip
        content={({ active, payload, label }) => {
          if (!active || !payload?.length || payload[0].value == null) return null;
          return (
            <div className={tooltipClass}>
              <span className="text-slate-500 mr-2">{label}</span>
              <strong className="font-mono-num text-amber-600 dark:text-amber-400">
                ATR {formatMarketPrice(Number(payload[0].value), currency)}
              </strong>
            </div>
          );
        }}
      />
      <Line type="monotone" dataKey="atr14" stroke="#F59E0B" strokeWidth={1.75} dot={false} connectNulls isAnimationActive={false} />
    </LineChart>
  </ResponsiveContainer>
);
