import { Candle } from '../utils/indicators';

const ALPACA_KEY = import.meta.env.VITE_ALPACA_API_KEY || '';
const ALPACA_SECRET = import.meta.env.VITE_ALPACA_SECRET_KEY || '';
const FINNHUB_KEY = import.meta.env.VITE_FINNHUB_API_KEY || '';

export interface NewsItem {
    translatedHeadline?: string;
  sentiment?: 'positive' | 'negative' | 'neutral';
  id: number;
  headline: string;
  source: string;
  url: string;
  datetime: number;
}

export interface AnalystRating {
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
  period: string;
}

function generateMockCandles(symbol: string): Candle[] {
  const basePrices: Record<string, number> = {
    NVDA: 138.5,
    AAPL: 228.0,
    TSLA: 345.0,
    MSFT: 425.0,
    AMD: 142.0,
    SPY: 595.0,
    META: 585.0,
    AMZN: 205.0,
  };
  let price = basePrices[symbol] || 150.0;
  const candles: Candle[] = [];
  const now = Math.floor(Date.now() / 1000);

  for (let i = 220; i >= 0; i--) {
    const time = now - i * 300;
    const trend = i < 15 ? 0.0018 : (Math.random() - 0.495) * 0.006;
    const open = price;
    const close = Number((open * (1 + trend)).toFixed(2));
    const high = Number((Math.max(open, close) * (1 + Math.random() * 0.003)).toFixed(2));
    const low = Number((Math.min(open, close) * (1 - Math.random() * 0.003)).toFixed(2));
    const volume = Math.floor(150000 + Math.random() * 450000 * (i < 5 ? 1.6 : 1));
    candles.push({ time, open, high, low, close, volume });
    price = close;
  }
  return candles;
}

export async function fetchCandles(symbol: string, timeframe: string): Promise<{ candles: Candle[]; isLive: boolean }> {
  if (!ALPACA_KEY || !ALPACA_SECRET) {
    return { candles: generateMockCandles(symbol), isLive: false };
  }

  try {
    const tfMap: Record<string, string> = {
      '1m': '1Min',
      '5m': '5Min',
      '15m': '15Min',
      '1h': '1Hour',
    };
    const alpacaTf = tfMap[timeframe] || '5Min';
    const start = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const url = `${['https:/', 'data.alpaca.markets/v2/stocks'].join('/')}/${symbol}/bars?timeframe=${alpacaTf}&start=${start}&limit=250&feed=iex`;

    const res = await fetch(url, {
      headers: {
        'APCA-API-KEY-ID': ALPACA_KEY,
        'APCA-API-SECRET-KEY': ALPACA_SECRET,
      },
    });

    if (!res.ok) throw new Error('Alpaca API viga');
    const data = await res.json();

    if (!data.bars || data.bars.length === 0) {
      return { candles: generateMockCandles(symbol), isLive: false };
    }

    const candles: Candle[] = data.bars.map((b: any) => ({
      time: Math.floor(new Date(b.t).getTime() / 1000),
      open: b.o,
      high: b.h,
      low: b.l,
      close: b.c,
      volume: b.v,
    }));

    return { candles, isLive: true };
  } catch {
    return { candles: generateMockCandles(symbol), isLive: false };
  }
}

export async function fetchCompanyNews(symbol: string): Promise<NewsItem[]> {
  if (!FINNHUB_KEY) {
    return [
      {
        id: 1,
        headline: `${symbol}: Analüütikud tõstsid hinnasihti seoses tugeva kvartalinõudlusega`,
        source: 'MarketWatch (Näidis)',
        url: `https://yahoo.com{symbol}`,
        datetime: Math.floor(Date.now() / 1000) - 1800,
      },
      {
        id: 2,
        headline: `Institutsionaalsed investorid suurendasid positsioone ${symbol} aktsias`,
        source: 'Reuters (Näidis)',
        url: `https://yahoo.com{symbol}`,
        datetime: Math.floor(Date.now() / 1000) - 7200,
      },
      {
        id: 3,
        headline: `Turuülevaade: Tehnoloogiasektor juhib USA börside päevasisest tõusu`,
        source: 'Bloomberg (Näidis)',
        url: `https://yahoo.com{symbol}`,
        datetime: Math.floor(Date.now() / 1000) - 14400,
      },
    ];
  }

  try {
    const to = new Date().toISOString().split('T')[0];
    const from = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const res = await fetch(
     `${['https:/', 'finnhub.io/api/v1/company-news'].join('/')}?symbol=${symbol}&from=${from}&to=${to}&token=${FINNHUB_KEY}`
    );
    const data = await res.json();
    return Array.isArray(data) ? data.slice(0, 6) : [];
  } catch {
    return [];
  }
}

export async function fetchAnalystRatings(symbol: string): Promise<AnalystRating | null> {
  if (!FINNHUB_KEY) {
    return {
      strongBuy: 24,
      buy: 15,
      hold: 5,
      sell: 1,
      strongSell: 0,
      period: 'Näidisandmed',
    };
  }

  try {
    const res = await fetch(
      `${['https:/', 'finnhub.io/api/v1/stock/recommendation'].join('/')}?symbol=${symbol}&token=${FINNHUB_KEY}`
    );
    const data = await res.json();
    return Array.isArray(data) && data.length > 0 ? data[0] : null;
  } catch {
    return null;
  }
}
export interface SymbolSearchResult {
  symbol: string;
  description: string;
  type: string;
}

export async function searchSymbols(query: string): Promise<SymbolSearchResult[]> {
  if (!FINNHUB_KEY || query.trim().length < 1) return [];
  try {
    const res = await fetch(
           `${['https:/', 'finnhub.io', 'api', 'v1', 'search'].join('/')}?q=${encodeURIComponent(query.trim())}&token=${FINNHUB_KEY}`
    );
    const data = await res.json();
    if (!Array.isArray(data.result)) return [];
    return data.result
      .filter((item: any) => !item.symbol.includes('.'))
      .slice(0, 6)
      .map((item: any) => ({
        symbol: item.symbol,
        description: item.description,
        type: item.type,
      }));
  } catch {
    return [];
  }
}
export function detectNewsSentiment(text: string): 'positive' | 'negative' | 'neutral' {
  const t = text.toLowerCase();
  if (/(surge|soar|jump|beat|growth|upgrade|buy|record|profit|rally|gain|bull|outperform|double)/.test(t)) {
    return 'positive';
  }
  if (/(drop|fall|crash|struggle|loss|miss|downgrade|sell|recession|warn|risk|lawsuit|cut|plunge)/.test(t)) {
    return 'negative';
  }
  return 'neutral';
}

export async function translateToEstonian(text: string): Promise<string> {
  try {
    const res = await fetch(
      `https://translated.net{encodeURIComponent(text)}&langpair=en|et`
    );
    const data = await res.json();
    return data?.responseData?.translatedText || text;
  } catch {
    return text;
  }
}
