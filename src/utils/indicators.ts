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

// 5 tugevaimat ostuküünla mustrit
function detectBullishPattern(candles: Candle[]): { name: string; strength: number } | null {
  if (candles.length < 3) return null;
  const c0 = candles[candles.length - 1]; // viimane küünal
  const c1 = candles[candles.length - 2]; // eelmine küünal
  const c2 = candles[candles.length - 3]; // üle-eelmine küünal

  const body0 = Math.abs(c0.close - c0.open);
  const range0 = c0.high - c0.low;
  const lowerWick0 = Math.min(c0.open, c0.close) - c0.low;
  const upperWick0 = c0.high - Math.max(c0.open, c0.close);
  const isGreen0 = c0.close > c0.open;
  const isRed1 = c1.close < c1.open;

  // 1. Bullish Engulfing (Neelav roheline küünal)
  if (isGreen0 && isRed1 && c0.open <= c1.close && c0.close >= c1.open && body0 > Math.abs(c1.close - c1.open)) {
    return { name: 'BULLISH ENGULFING (Neelav roheline küünal)', strength: 25 };
  }

  // 2. Hammer / Pin Bar (Pika alumise sabaga põrkeküünal)
  if (range0 > 0 && lowerWick0 >= body0 * 2 && upperWick0 <= body0 * 0.4 && c0.close > (c0.low + range0 * 0.65)) {
    return { name: 'HAMMER / PIN BAR (Pikk alumine saba — ostjad lõid üles)', strength: 25 };
  }

  // 3. Morning Star (3 küünla põhjapööre)
  const isRed2 = c2.close < c2.open;
  const body1 = Math.abs(c1.close - c1.open);
  const mid2 = (c2.open + c2.close) / 2;
  if (isRed2 && body1 < Math.abs(c2.close - c2.open) * 0.4 && isGreen0 && c0.close > mid2) {
    return { name: 'MORNING STAR (3 küünla tõusupööre)', strength: 25 };
  }

  // 4. Bullish Marubozu (Tugev jõuküünal ilma sabadeta)
  if (isGreen0 && range0 > 0 && body0 / range0 >= 0.85) {
    return { name: 'BULLISH MARUBOZU (Tugev ostjate jõuküünal)', strength: 20 };
  }

  // 5. Three White Soldiers (3 järjestikust tõusvat rohelist küünalt)
  if (
    c2.close > c2.open &&
    c1.close > c1.open &&
    isGreen0 &&
    c1.close > c2.close &&
    c0.close > c1.close
  ) {
    return { name: 'THREE WHITE SOLDIERS (3 järjestikust tõusuküünalt)', strength: 20 };
  }

  return null;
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

export function analyzeStock(candles: Candle[], newsBonus = 0): TradeSignal {
  const closes = candles.map((c) => c.close);
  const volumes = candles.map((c) => c.volume);
  const ema9Arr = calculateEMA(closes, 9);
  const ema21Arr = calculateEMA(closes, 21);
  const ema200Arr = calculateEMA(closes, 200);
  const vwapArr = calculateVWAP(candles);
  const { histogram: macdHist } = calculateMACD(closes);

  const last = candles.length - 1;
  const prev = Math.max(0, last - 1);
  const currCandle = candles[last];
  const prevCandle = candles[prev];

  const price = currCandle.close;
  const ema9 = ema9Arr[last] || price;
  const ema21 = ema21Arr[last] || price;
  const ema200 = ema200Arr[last] || price;
  const vwap = vwapArr[last] || price;
  const rsi = calculateRSI(closes, 14);

  const avgVol = volumes.slice(-21, -1).reduce((a, b) => a + b, 0) / Math.max(1, volumes.slice(-21, -1).length);
  const highVol = currCandle.volume > avgVol;
  const aboveVwap = price >= vwap;

  const greenCandle = currCandle.close > currCandle.open && currCandle.close > prevCandle.close;
  const pattern = detectBullishPattern(candles);
  const pullbackTouch = currCandle.low <= ema9 * 1.0015 && currCandle.close > ema9;

  let score = 0;
  const reasons: string[] = [];

  if (aboveVwap) {
    score += 25;
    reasons.push(`Hind ($${price.toFixed(2)}) on ÜLE VWAP-i ($${vwap.toFixed(2)})`);
  } else {
    reasons.push(`STOPP: Hind on ALLA VWAP-i ($${vwap.toFixed(2)}) — ei osta`);
  }

  let crossEvent = pattern ? pattern.name : 'Ootan ostuküünla mustrit';

  if ((ema9Arr[prev] || price) <= (ema21Arr[prev] || price) && ema9 > ema21) {
    crossEvent = pattern ? `KULDRISTUMINE + ${pattern.name}` : 'KULDRISTUMINE (EMA 9 > 21)';
    score += 25;
    reasons.push('VÄRSKE RISTUMINE: EMA 9 ületas EMA 21');
  } else if (pullbackTouch && ema9 > ema21 && (greenCandle || pattern)) {
    crossEvent = pattern ? `EMA 9 PÕRGE: ${pattern.name}` : 'TAGASITÕMBE PÕRGE (EMA 9)';
    score += 25;
    reasons.push('IDEAALNE KOHT: Hind põrkas EMA 9 pealt üles');
  } else if (ema9 > ema21) {
    score += 15;
    reasons.push('EMA 9 on ülevalpool EMA 21');
  } else {
    crossEvent = 'LANGUSTREND (EMA 9 < 21)';
    reasons.push('EMA 9 on allpool EMA 21');
  }

  if (pattern) {
    score += pattern.strength;
    reasons.push(`KÜÜNLAMUSTER: ${pattern.name}`);
  } else if (greenCandle) {
    score += 15;
    reasons.push('Roheline tõusev küünal sulgus üle eelmise');
  } else {
    reasons.push('Puudub tugev roheline kinnitusküünal');
  }

    const prevRsi = calculateRSI(closes.slice(0, -1), 14);
  const rsiRising = rsi > prevRsi;

  if (rsi >= 45 && rsi <= 65 && rsiRising) {
    score += 15;
    reasons.push(`HOOG: RSI (${rsi.toFixed(1)}) on heas tsoonis (45–65) ja tõuseb`);
  } else if (rsi > 70) {
    score -= 15;
    reasons.push(`HOIATUS: RSI (${rsi.toFixed(1)}) on üle ostetud — oota tagasitõmmet!`);
  } else if (!rsiRising && rsi < 50) {
    score -= 10;
    reasons.push(`HOIATUS: RSI (${rsi.toFixed(1)}) langeb — hoog on alla`);
  }

  const volRatio = avgVol > 0 ? currCandle.volume / avgVol : 1;

  if (price >= ema200) {
    score += 10;
    reasons.push(`TREND: Hind on ÜLE EMA 200 ($${ema200.toFixed(2)})`);
  } else {
    score -= 10;
    reasons.push(`HOIATUS: Hind on ALLPOOL EMA 200 ($${ema200.toFixed(2)}) — langustrend`);
  }

  if (volRatio >= 1.2) {
    score += 15;
    reasons.push(`MAHT: Tugev kauplemismaht (${volRatio.toFixed(1)}x üle keskmise)`);
  } else if (volRatio < 0.8) {
    score -= rsi > 70 ? 30 : 15;
    reasons.push(`HOIATUS: Nõrk kauplemismaht (${volRatio.toFixed(1)}x keskmisest) — võltsliikumise oht`);
  }

  if (macdHist > 0) score += 5;
  if (newsBonus !== 0) {
    score += newsBonus;
    reasons.push(newsBonus > 0 ? `UUDISED: Positiivne uudisvoog (+${newsBonus} p)` : `HOIATUS: Negatiivsed uudised (${newsBonus} p)`);
  }

  score = Math.max(0, Math.min(100, score));

   let action: TradeSignal['action'] = 'OOTA / NEUTRAALNE';
  if (!aboveVwap && ema9 < ema21) action = 'MÜÜGISIGNAAL';
  else if (!aboveVwap || price < ema200) action = 'OOTA (ALLA VWAP)';
  else if (rsi > 68 || !rsiRising || volRatio < 1.0 || (!greenCandle && !pattern)) action = 'OOTA / NEUTRAALNE';
  else if (score >= 80 && volRatio >= 1.2) action = 'TUGEV OST';
  else if (score >= 65 && ema9 > ema21) action = 'OSTU SEADISTUS';
  const idealEntry = rsi > 65 ? Number(ema9.toFixed(2)) : price;
  const stopLoss = Number((idealEntry * 0.9975).toFixed(2));
  const takeProfit = Number((idealEntry * 1.0035).toFixed(2));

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
    stopLoss,
    takeProfit,
    reasons,
  };
}
