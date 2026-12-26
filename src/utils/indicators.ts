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
    if (i < period - 1) {
      emaArray.push(null);
    } else if (i === period - 1) {
      const sum = data.slice(0, period).reduce((a, b) => a + b, 0);
      ema = sum / period;
      emaArray.push(ema);
    } else {
      ema = data[i] * k + (ema as number) * (1 - k);
      emaArray.push(ema);
    }
  }
  return emaArray;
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
  const rs = gains / losses;
  return 100 - 100 / (1 + rs);
}

export interface TradeSignal {
  score: number;
  action: 'TUGEV OST' | 'OSTU SEADISTUS' | 'OOTA / NEUTRAALNE' | 'MÜÜGISIGNAAL';
  crossEvent: 'BULLISH CROSS (EMA 9 > 21)' | 'BEARISH CROSS (EMA 9 < 21)' | 'Puudub värske ristumine';
  ema9: number;
  ema21: number;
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

  const lastIdx = closes.length - 1;
  const prevIdx = lastIdx - 1;

  const currentClose = closes[lastIdx];
  const ema9 = ema9Arr[lastIdx] || currentClose;
  const ema21 = ema21Arr[lastIdx] || currentClose;
  const prevEma9 = ema9Arr[prevIdx] || currentClose;
  const prevEma21 = ema21Arr[prevIdx] || currentClose;
  const ema200 = ema200Arr[lastIdx] || currentClose;
  const rsi = calculateRSI(closes, 14);

  const avgVol =
    volumes.slice(-21, -1).reduce((a, b) => a + b, 0) / Math.max(1, volumes.slice(-21, -1).length);
  const highVolume = volumes[lastIdx] > avgVol;

  let score = 0;
  const reasons: string[] = [];

  // 1. EMA 9 vs EMA 21
  if (ema9 > ema21) {
    score += 35;
    reasons.push('EMA 9 on ülevalpool EMA 21 (tõusutrend)');
  } else {
    reasons.push('EMA 9 on allpool EMA 21 (langustrend)');
  }

  // 2. Ristumise tuvastamine
  let crossEvent: TradeSignal['crossEvent'] = 'Puudub värske ristumine';
  if (prevEma9 <= prevEma21 && ema9 > ema21) {
    crossEvent = 'BULLISH CROSS (EMA 9 > 21)';
    score += 15;
    reasons.push('VÄRSKE KULDRISTUMINE: EMA 9 ületas just EMA 21!');
  } else if (prevEma9 >= prevEma21 && ema9 < ema21) {
    crossEvent = 'BEARISH CROSS (EMA 9 < 21)';
    reasons.push('VÄRSKE LANGUSRISTUMINE: EMA 9 kukkus alla EMA 21!');
  }

  // 3. Pikaajaline trend (EMA 200)
  if (currentClose > ema200) {
    score += 15;
    reasons.push('Hind on üle EMA 200 (tugev põhitrend)');
  }

  // 4. RSI tsoon
  if (rsi >= 40 && rsi <= 68) {
    score += 20;
    reasons.push(`RSI on tervislikus tsoonis (${rsi.toFixed(1)})`);
  } else if (rsi > 68) {
    reasons.push(`Hoiatus: RSI on üle ostetud (${rsi.toFixed(1)})`);
  }

  // 5. Kauplemismaht
  if (highVolume) {
    score += 15;
    reasons.push('Kauplemismaht ületab 20 küünla keskmist');
  }

  score = Math.min(100, score);

  let action: TradeSignal['action'] = 'OOTA / NEUTRAALNE';
  if (ema9 < ema21 && (crossEvent === 'BEARISH CROSS (EMA 9 < 21)' || rsi < 40)) {
    action = 'MÜÜGISIGNAAL';
  } else if (score >= 80) {
    action = 'TUGEV OST';
  } else if (score >= 60 && ema9 > ema21) {
    action = 'OSTU SEADISTUS';
  }

  const stopLoss = Number((currentClose * 0.985).toFixed(2));
  const takeProfit = Number((currentClose * 1.03).toFixed(2));

  return {
    score,
    action,
    crossEvent,
    ema9,
    ema21,
    rsi,
    entryPrice: currentClose,
    stopLoss,
    takeProfit,
    reasons,
  };
}
