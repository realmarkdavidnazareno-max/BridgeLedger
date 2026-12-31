export interface StockCandle {
  ts: number; // unix ms
  dateLabel: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface StockQuoteSummary {
  symbol: string;
  shortName: string;
  currency: string;
  exchange: string;
  price: number;
  previousClose: number;
  change: number;
  changePct: number;
  dayHigh: number;
  dayLow: number;
  volume: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  marketTime?: number;
}

export interface StockChartMeta {
  symbol: string;
  shortName: string;
  longName?: string;
  currency: string;
  exchangeName: string;
  instrumentType?: string;
  price: number;
  previousClose: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  regularMarketVolume?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  regularMarketTime?: number;
}

export interface TechnicalPoint {
  ts: number;
  dateLabel: string;
  close: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  ema12: number | null;
  ema26: number | null;
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
  bbRange: [number, number] | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
  atr14: number | null;
  candleRange: [number, number];
}

export interface RiskMetrics {
  periodReturnPct: number;
  volatilityAnnualizedPct: number;
  maxDrawdownPct: number;
  avgVolume: number;
  positiveDaysPct: number;
  periodHigh: number;
  periodLow: number;
  returnToVolRatio: number | null;
  latestAtr14: number | null;
  bestDayPct: number;
  worstDayPct: number;
}

export interface TrendSummary {
  label: 'Bullish' | 'Bearish' | 'Neutral';
  score: number; // -3 to +3
  reasons: string[];
}

export type SignalBias = 'Bullish' | 'Bearish' | 'Neutral';

export interface IndicatorReading {
  name: string;
  group: 'Moving Average' | 'Oscillator';
  value: string;
  signal: SignalBias;
  detail: string;
}

export interface TechnicalMatrixSummary {
  bias: SignalBias;
  bullishCount: number;
  neutralCount: number;
  bearishCount: number;
  readings: IndicatorReading[];
}

export function computeSMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = Number((sum / period).toFixed(4));
  }
  return out;
}

export function computeEMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i += 1) sum += values[i];
  let prev = sum / period;
  out[period - 1] = Number(prev.toFixed(4));
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i += 1) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = Number(prev.toFixed(4));
  }
  return out;
}

export function computeBollingerBands(
  values: number[],
  period = 20,
  multiplier = 2
): {
  upper: Array<number | null>;
  middle: Array<number | null>;
  lower: Array<number | null>;
} {
  const upper: Array<number | null> = new Array(values.length).fill(null);
  const middle: Array<number | null> = new Array(values.length).fill(null);
  const lower: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return { upper, middle, lower };

  for (let i = period - 1; i < values.length; i += 1) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j += 1) sum += values[j];
    const mean = sum / period;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const diff = values[j] - mean;
      sq += diff * diff;
    }
    const std = Math.sqrt(sq / period);
    middle[i] = Number(mean.toFixed(4));
    upper[i] = Number((mean + multiplier * std).toFixed(4));
    lower[i] = Number((mean - multiplier * std).toFixed(4));
  }
  return { upper, middle, lower };
}

export function computeRSI(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= period) return out;

  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gains += diff;
    else losses += -diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  out[period] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));

  for (let i = period + 1; i < values.length; i += 1) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));
  }
  return out;
}

export function computeATR(candles: StockCandle[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length <= period) return out;

  const tr: number[] = new Array(candles.length).fill(0);
  tr[0] = Math.max(0, candles[0].high - candles[0].low);
  for (let i = 1; i < candles.length; i += 1) {
    const prevClose = candles[i - 1].close;
    const hl = candles[i].high - candles[i].low;
    const hpc = Math.abs(candles[i].high - prevClose);
    const lpc = Math.abs(candles[i].low - prevClose);
    tr[i] = Math.max(hl, hpc, lpc);
  }

  let sum = 0;
  for (let i = 1; i <= period; i += 1) sum += tr[i];
  let prevAtr = sum / period;
  out[period] = Number(prevAtr.toFixed(4));

  for (let i = period + 1; i < candles.length; i += 1) {
    prevAtr = (prevAtr * (period - 1) + tr[i]) / period;
    out[i] = Number(prevAtr.toFixed(4));
  }
  return out;
}

export function computeMACD(
  values: number[],
  fast = 12,
  slow = 26,
  signalPeriod = 9
): {
  macd: Array<number | null>;
  signal: Array<number | null>;
  hist: Array<number | null>;
} {
  const emaFast = computeEMA(values, fast);
  const emaSlow = computeEMA(values, slow);
  const macd: Array<number | null> = new Array(values.length).fill(null);
  const macdDense: number[] = [];
  const macdIndices: number[] = [];

  for (let i = 0; i < values.length; i += 1) {
    const f = emaFast[i];
    const s = emaSlow[i];
    if (f !== null && s !== null) {
      const m = Number((f - s).toFixed(4));
      macd[i] = m;
      macdDense.push(m);
      macdIndices.push(i);
    }
  }

  const signalDense = computeEMA(macdDense, signalPeriod);
  const signal: Array<number | null> = new Array(values.length).fill(null);
  const hist: Array<number | null> = new Array(values.length).fill(null);

  for (let j = 0; j < macdIndices.length; j += 1) {
    const idx = macdIndices[j];
    const sig = signalDense[j];
    const m = macd[idx];
    if (sig !== null && m !== null) {
      signal[idx] = sig;
      hist[idx] = Number((m - sig).toFixed(4));
    }
  }
  return { macd, signal, hist };
}

export function enrichCandles(candles: StockCandle[]): TechnicalPoint[] {
  const closes = candles.map((c) => c.close);
  const sma20 = computeSMA(closes, 20);
  const sma50 = computeSMA(closes, 50);
  const sma200 = computeSMA(closes, 200);
  const ema12 = computeEMA(closes, 12);
  const ema26 = computeEMA(closes, 26);
  const bb = computeBollingerBands(closes, 20, 2);
  const rsi14 = computeRSI(closes, 14);
  const macd = computeMACD(closes, 12, 26, 9);
  const atr14 = computeATR(candles, 14);

  return candles.map((c, i) => {
    const upper = bb.upper[i];
    const lower = bb.lower[i];
    return {
      ...c,
      sma20: sma20[i],
      sma50: sma50[i],
      sma200: sma200[i],
      ema12: ema12[i],
      ema26: ema26[i],
      bbUpper: upper,
      bbMiddle: bb.middle[i],
      bbLower: lower,
      bbRange: upper !== null && lower !== null ? [lower, upper] : null,
      rsi14: rsi14[i],
      macd: macd.macd[i],
      macdSignal: macd.signal[i],
      macdHist: macd.hist[i],
      atr14: atr14[i],
      candleRange: [Math.min(c.low, c.open, c.close), Math.max(c.high, c.open, c.close)],
    };
  });
}

export function computeRiskMetrics(candles: StockCandle[], range: string): RiskMetrics | null {
  if (candles.length < 2) return null;
  const firstClose = candles[0].close;
  const lastClose = candles[candles.length - 1].close;
  const periodReturnPct = firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0;

  let peak = candles[0].close;
  let maxDrawdownPct = 0;
  let periodHigh = candles[0].high || candles[0].close;
  let periodLow = candles[0].low || candles[0].close;
  let totalVol = 0;
  let positiveCount = 0;
  let bestDayPct = -Infinity;
  let worstDayPct = Infinity;
  const returns: number[] = [];

  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    if (c.high > periodHigh) periodHigh = c.high;
    if (c.low > 0 && c.low < periodLow) periodLow = c.low;
    totalVol += Math.max(0, c.volume || 0);
    if (c.close > peak) peak = c.close;
    if (peak > 0) {
      const dd = ((c.close - peak) / peak) * 100;
      if (dd < maxDrawdownPct) maxDrawdownPct = dd;
    }
    if (i > 0 && candles[i - 1].close > 0) {
      const r = (c.close - candles[i - 1].close) / candles[i - 1].close;
      returns.push(r);
      const rPct = r * 100;
      if (r > 0) positiveCount += 1;
      if (rPct > bestDayPct) bestDayPct = rPct;
      if (rPct < worstDayPct) worstDayPct = rPct;
    }
  }

  let volAnn = 0;
  if (returns.length >= 2) {
    const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
    const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / (returns.length - 1);
    const std = Math.sqrt(variance);
    const factor =
      range === '5y'
        ? Math.sqrt(52)
        : range === '1d'
          ? Math.sqrt(78 * 252)
          : range === '5d'
            ? Math.sqrt(26 * 252)
            : Math.sqrt(252);
    volAnn = std * factor * 100;
  }

  const atrArr = computeATR(candles, 14);
  let latestAtr14: number | null = null;
  for (let i = atrArr.length - 1; i >= 0; i -= 1) {
    if (atrArr[i] !== null) {
      latestAtr14 = atrArr[i];
      break;
    }
  }

  const returnToVolRatio = volAnn > 0 ? Number((periodReturnPct / volAnn).toFixed(2)) : null;

  return {
    periodReturnPct: Number(periodReturnPct.toFixed(2)),
    volatilityAnnualizedPct: Number(volAnn.toFixed(2)),
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    avgVolume: Math.round(totalVol / candles.length),
    positiveDaysPct: returns.length > 0 ? Math.round((positiveCount / returns.length) * 100) : 0,
    periodHigh,
    periodLow,
    returnToVolRatio,
    latestAtr14,
    bestDayPct: Number.isFinite(bestDayPct) ? Number(bestDayPct.toFixed(2)) : 0,
    worstDayPct: Number.isFinite(worstDayPct) ? Number(worstDayPct.toFixed(2)) : 0,
  };
}

export function computeTrendSummary(points: TechnicalPoint[]): TrendSummary {
  if (points.length === 0) {
    return { label: 'Neutral', score: 0, reasons: ['Not enough historical bars yet.'] };
  }
  const latest = points[points.length - 1];
  let score = 0;
  const reasons: string[] = [];

  if (latest.sma20 !== null) {
    if (latest.close >= latest.sma20) {
      score += 1;
      reasons.push(`Price is above SMA 20 (${latest.sma20.toFixed(2)})`);
    } else {
      score -= 1;
      reasons.push(`Price is below SMA 20 (${latest.sma20.toFixed(2)})`);
    }
  }

  if (latest.sma20 !== null && latest.sma50 !== null) {
    if (latest.sma20 >= latest.sma50) {
      score += 1;
      reasons.push('SMA 20 is above SMA 50 (uptrend alignment)');
    } else {
      score -= 1;
      reasons.push('SMA 20 is below SMA 50 (downtrend alignment)');
    }
  }

  if (latest.macdHist !== null) {
    if (latest.macdHist > 0) {
      score += 1;
      reasons.push('MACD histogram is positive (bullish momentum)');
    } else if (latest.macdHist < 0) {
      score -= 1;
      reasons.push('MACD histogram is negative (soft momentum)');
    }
  }

  if (latest.rsi14 !== null) {
    if (latest.rsi14 >= 70) {
      reasons.push(`RSI (14) is ${latest.rsi14.toFixed(1)} (overbought zone)`);
    } else if (latest.rsi14 <= 30) {
      reasons.push(`RSI (14) is ${latest.rsi14.toFixed(1)} (oversold zone)`);
    } else {
      reasons.push(`RSI (14) is ${latest.rsi14.toFixed(1)} (neutral zone)`);
    }
  }

  const label: TrendSummary['label'] =
    score >= 1 ? 'Bullish' : score <= -1 ? 'Bearish' : 'Neutral';

  return {
    label,
    score,
    reasons: reasons.length > 0 ? reasons : ['Select 3M or longer range for full moving averages.'],
  };
}

export function computeTechnicalMatrix(points: TechnicalPoint[]): TechnicalMatrixSummary {
  const latest = points.at(-1);
  if (!latest) {
    return { bias: 'Neutral', bullishCount: 0, neutralCount: 0, bearishCount: 0, readings: [] };
  }

  const readings: IndicatorReading[] = [];
  const price = latest.close;

  const pushMa = (name: string, val: number | null) => {
    if (val === null) return;
    const diffPct = val > 0 ? ((price - val) / val) * 100 : 0;
    const signal: SignalBias = price >= val ? 'Bullish' : 'Bearish';
    readings.push({
      name,
      group: 'Moving Average',
      value: val.toFixed(2),
      signal,
      detail: `${diffPct >= 0 ? '+' : ''}${diffPct.toFixed(2)}% vs price`,
    });
  };

  pushMa('EMA (12)', latest.ema12);
  pushMa('EMA (26)', latest.ema26);
  pushMa('SMA (20)', latest.sma20);
  pushMa('SMA (50)', latest.sma50);
  pushMa('SMA (200)', latest.sma200);

  if (latest.rsi14 !== null) {
    const r = latest.rsi14;
    const signal: SignalBias = r <= 30 ? 'Bullish' : r >= 70 ? 'Bearish' : 'Neutral';
    const detail = r <= 30 ? 'Oversold zone' : r >= 70 ? 'Overbought zone' : 'Neutral band';
    readings.push({
      name: 'RSI (14)',
      group: 'Oscillator',
      value: r.toFixed(1),
      signal,
      detail,
    });
  }

  if (latest.macd !== null && latest.macdSignal !== null) {
    const hist = latest.macdHist ?? latest.macd - latest.macdSignal;
    const signal: SignalBias = hist > 0 ? 'Bullish' : hist < 0 ? 'Bearish' : 'Neutral';
    readings.push({
      name: 'MACD (12,26,9)',
      group: 'Oscillator',
      value: latest.macd.toFixed(2),
      signal,
      detail: `Signal ${latest.macdSignal.toFixed(2)}`,
    });
  }

  if (latest.bbUpper !== null && latest.bbLower !== null && latest.bbUpper > latest.bbLower) {
    const pctB = ((price - latest.bbLower) / (latest.bbUpper - latest.bbLower)) * 100;
    const signal: SignalBias = pctB <= 20 ? 'Bullish' : pctB >= 80 ? 'Bearish' : 'Neutral';
    const detail = pctB <= 20 ? 'Near lower band' : pctB >= 80 ? 'Near upper band' : 'Inside channel';
    readings.push({
      name: 'Bollinger %B',
      group: 'Oscillator',
      value: `${pctB.toFixed(0)}%`,
      signal,
      detail,
    });
  }

  if (latest.atr14 !== null && price > 0) {
    const atrPct = (latest.atr14 / price) * 100;
    readings.push({
      name: 'ATR (14)',
      group: 'Oscillator',
      value: latest.atr14.toFixed(2),
      signal: 'Neutral',
      detail: `${atrPct.toFixed(2)}% avg swing`,
    });
  }

  let bullishCount = 0;
  let neutralCount = 0;
  let bearishCount = 0;
  for (const r of readings) {
    if (r.signal === 'Bullish') bullishCount += 1;
    else if (r.signal === 'Bearish') bearishCount += 1;
    else neutralCount += 1;
  }

  const bias: SignalBias =
    bullishCount > bearishCount ? 'Bullish' : bearishCount > bullishCount ? 'Bearish' : 'Neutral';

  return { bias, bullishCount, neutralCount, bearishCount, readings };
}

export function formatMarketPrice(value: number, currency: string): string {
  if (!Number.isFinite(value)) return '—';
  const symbol =
    currency === 'TWD'
      ? 'NT$'
      : currency === 'PHP'
        ? '₱'
        : currency === 'USD'
          ? '$'
          : `${currency} `;
  const decimals = Math.abs(value) >= 1000 ? 2 : Math.abs(value) >= 1 ? 2 : 4;
  return `${symbol}${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)}`;
}

export function formatCompactVolume(vol: number): string {
  if (!Number.isFinite(vol) || vol <= 0) return '—';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
  return String(Math.round(vol));
}

export function candlesToCsv(symbol: string, candles: StockCandle[]): string {
  const header = ['Symbol', 'Date', 'Timestamp', 'Open', 'High', 'Low', 'Close', 'Volume'].join(',');
  const rows = candles.map((c) => {
    const iso = new Date(c.ts).toISOString();
    return [symbol, `"${c.dateLabel}"`, iso, c.open, c.high, c.low, c.close, c.volume].join(',');
  });
  return [header, ...rows].join('\n');
}
