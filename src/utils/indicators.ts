export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export function calculateEMA(data: number[], period: number): (number | null)[] {
  const k = 2 / (period + 1);
  const emaArray: (number | null)[] = [];
  let ema: number | null = null;
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) emaArray.push(null);
    else if (i === period - 1) {
      ema = data.slice(0, period).reduce((a, b) => a + b, 0) / period;
      emaArray.push(ema);
    } else {
      ema = data[i] * k + (ema as number) * (1 - k);
      emaArray.push(ema);
    }
  }
  return emaArray;
}

export function calculateVWAP(candles: Candle[]): number[] {
  let cumPV = 0;
  let cumVol = 0;
  let currentDay = '';
  return candles.map((c) => {
    const day = new Date(c.time * 1000).toISOString().split('T')[0];
    if (day !== currentDay) {
      cumPV = 0;
      cumVol = 0;
      currentDay = day;
    }
    const typicalPrice = (c.high + c.low + c.close) / 3;
    cumPV += typicalPrice * c.volume;
    cumVol += c.volume;
    return cumVol > 0 ? cumPV / cumVol : c.close;
  });
}

export function calculateMACD(closes: number[]) {
  const ema12 = calculateEMA(closes, 12);
  const ema26 = calculateEMA(closes, 26);
  const macdLine = closes.map((_, i) =>
    ema12[i] !== null && ema26[i] !== null ? (ema12[i] as number) - (ema26[i] as number) : 0
  );
  const signalLine = calculateEMA(macdLine, 9);
  const last = closes.length - 1;
  const macd = macdLine[last] || 0;
  const signal = (signalLine[last] as number) || 0;
  return { macd, signal, histogram: macd - signal };
}

export function calculateRSI(closes: number[], period = 14): number {
  if (closes.length <= period) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  if (losses === 0) return 100;
  return 100 - 100 / (1 + gains / losses);
}

export interface TradeSignal {
  score: number;
  action: 'TUGEV OST' | 'OSTU SEADISTUS' | 'OOTA (ALLA VWAP)' | 'OOTA / NEUTRAALNE' | 'MÜÜGISIGNAAL';
  crossEvent: string;
  ema9: number;
  ema21: number;
  ema200: number;
  vwap: number;
  macdHist: number;
  rsi: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  reasons: string[];
}

export function analyzeStock(candles: Candle[]): TradeSignal {
  const closes = candles.map((c) => c.close);
  const volumes = candles.map((c) => c.volume);
  const ema9Arr = calculateEMA(closes, 9);
  const ema21Arr = calculateEMA(closes, 21);
  const ema200Arr = calculateEMA(closes, 200);
  const vwapArr = calculateVWAP(candles);
  const { histogram: macdHist } = calculateMACD(closes);

  const last = closes.length - 1;
  const prev = Math.max(0, last - 1);
  const price = closes[last];
  const ema9 = ema9Arr[last] || price;
  const ema21 = ema21Arr[last] || price;
  const ema200 = ema200Arr[last] || price;
  const vwap = vwapArr[last] || price;
  const rsi = calculateRSI(closes, 14);

  const avgVol = volumes.slice(-21, -1).reduce((a, b) => a + b, 0) / Math.max(1, volumes.slice(-21, -1).length);
  const highVol = volumes[last] > avgVol;
  const aboveVwap = price >= vwap;

  let score = 0;
  const reasons: string[] = [];

  if (aboveVwap) {
    score += 30;
    reasons.push(`Hind ($${price.toFixed(2)}) on ÜLE VWAP-i ($${vwap.toFixed(2)}) — ostjate kontroll`);
  } else {
    reasons.push(`HOIATUS: Hind on ALLA VWAP-i ($${vwap.toFixed(2)}) — väldi pikka tehingut`);
  }

  let crossEvent = 'Puudub värske ristumine';
  if ((ema9Arr[prev] || price) <= (ema21Arr[prev] || price) && ema9 > ema21) {
    crossEvent = 'BULLISH CROSS (EMA 9 > 21)';
    score += 35;
    reasons.push('VÄRSKE KULDRISTUMINE: EMA 9 ületas just EMA 21!');
  } else if ((ema9Arr[prev] || price) >= (ema21Arr[prev] || price) && ema9 < ema21) {
    crossEvent = 'BEARISH CROSS (EMA 9 < 21)';
    reasons.push('LANGUSRISTUMINE: EMA 9 kukkus alla EMA 21');
  } else if (ema9 > ema21) {
    score += 25;
    reasons.push('EMA 9 on ülevalpool EMA 21 (tõusutrend)');
  }

  if (macdHist > 0) {
    score += 15;
    reasons.push(`MACD histogramm on positiivne (+${macdHist.toFixed(3)})`);
  }

  if (price > ema200) {
    score += 10;
    reasons.push(`Hind on üle EMA 200 ($${ema200.toFixed(2)})`);
  }

   if (rsi >= 40 && rsi <= 68) {
    score += 10;
    reasons.push(`RSI on heas tsoonis (${rsi.toFixed(1)}) — ruumi tõusuks jagub`);
  } else if (rsi > 68) {
    reasons.push(`HOIATUS: RSI on üle ostetud (${rsi.toFixed(1)}) — ära osta tipust, oota tagasitõmmet!`);
  }

  if (highVol) {
    score += 10;
    reasons.push('Kauplemismaht ületab 20 küünla keskmist');
  }

  score = Math.min(100, score);

  let action: TradeSignal['action'] = 'OOTA / NEUTRAALNE';
  if (!aboveVwap && ema9 < ema21) action = 'MÜÜGISIGNAAL';
  else if (!aboveVwap) action = 'OOTA (ALLA VWAP)';
  else if (rsi > 70) action = 'OOTA / NEUTRAALNE';
  else if (score >= 80) action = 'TUGEV OST';
  else if (score >= 60 && ema9 > ema21) action = 'OSTU SEADISTUS';

  const idealEntry = rsi > 70 ? Number(ema9.toFixed(2)) : price;

  return {
    score,
    action,
    crossEvent,
    ema9,
    ema21,
    ema200,
    vwap,
    macdHist,
    rsi,
    entryPrice: idealEntry,
    stopLoss: Number((Math.min(vwap, idealEntry * 0.985)).toFixed(2)),
    takeProfit: Number((idealEntry * 1.03).toFixed(2)),
    reasons,
  };
}
