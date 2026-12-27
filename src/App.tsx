import React, { useEffect, useRef, useState } from 'react';
import { createChart, ColorType, IChartApi, LineStyle } from 'lightweight-charts';
import { Plus, Trash2, RefreshCw, Newspaper, Activity, Award, ExternalLink } from 'lucide-react';
import { analyzeStock, calculateEMA, calculateVWAP, Candle, TradeSignal } from './utils/indicators';
import { AnalystRating, detectNewsSentiment, fetchAnalystRatings, fetchCandles, fetchCompanyNews, NewsItem, searchSymbols, SymbolSearchResult, translateToEstonian } from './services/marketApi';

const DEFAULT_WATCHLIST = ['NVDA', 'AAPL', 'TSLA', 'MSFT', 'AMD', 'SPY'];

export default function App() {
  const [watchlist, setWatchlist] = useState<string[]>(() => {
    const saved = localStorage.getItem('aktsia_watchlist');
    return saved ? JSON.parse(saved) : DEFAULT_WATCHLIST;
  });
  const [selectedSymbol, setSelectedSymbol] = useState<string>('NVDA');
  const [newSymbol, setNewSymbol] = useState<string>('');
  const [suggestions, setSuggestions] = useState<SymbolSearchResult[]>([]);

useEffect(() => {
  const timer = setTimeout(async () => {
    if (newSymbol.trim().length >= 2) {
      setSuggestions(await searchSymbols(newSymbol));
    } else {
      setSuggestions([]);
    }
  }, 300);
  return () => clearTimeout(timer);
}, [newSymbol]);
  const [timeframe, setTimeframe] = useState<string>('5m');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [signal, setSignal] = useState<TradeSignal | null>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [rating, setRating] = useState<AnalystRating | null>(null);
  const [isLive, setIsLive] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);

  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    localStorage.setItem('aktsia_watchlist', JSON.stringify(watchlist));
  }, [watchlist]);

    const [topPicks, setTopPicks] = useState<{ symbol: string; price: number; signal: TradeSignal }[]>([]);

  const loadAllData = async () => {
    setLoading(true);
    const [candleRes, rawNews, ratingRes] = await Promise.all([
      fetchCandles(selectedSymbol, timeframe),
      fetchCompanyNews(selectedSymbol),
      fetchAnalystRatings(selectedSymbol),
    ]);

    const enrichedNews = await Promise.all(
      rawNews.map(async (item) => ({
        ...item,
        sentiment: detectNewsSentiment(item.headline),
        translatedHeadline: await translateToEstonian(item.headline),
      }))
    );

    const posCount = enrichedNews.filter((n) => n.sentiment === 'positive').length;
    const negCount = enrichedNews.filter((n) => n.sentiment === 'negative').length;
    const newsBonus = Math.max(-10, Math.min(10, posCount * 4 - negCount * 5));

    setCandles(candleRes.candles);
    setIsLive(candleRes.isLive);
    setSignal(analyzeStock(candleRes.candles, newsBonus));
    setNews(enrichedNews);
    setRating(ratingRes);
    setLoading(false);

    // Arvutame kõigi jälgimisnimekirja aktsiate tehnilise Top 5 pingerea
    const scanResults = await Promise.all(
      watchlist.map(async (sym) => {
        const res = sym === selectedSymbol ? candleRes : await fetchCandles(sym, timeframe);
        const lastP = res.candles[res.candles.length - 1]?.close || 0;
        const sig = sym === selectedSymbol ? analyzeStock(res.candles, newsBonus) : analyzeStock(res.candles);
        return { symbol: sym, price: lastP, signal: sig };
      })
    );
    setTopPicks(scanResults.sort((a, b) => b.signal.score - a.signal.score).slice(0, 5));
  };

  useEffect(() => { loadAllData(); }, [selectedSymbol, timeframe, watchlist]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => loadAllData(), 15000);
    return () => clearInterval(interval);
  }, [autoRefresh, selectedSymbol, timeframe]);

  useEffect(() => {
    if (!chartContainerRef.current || candles.length === 0) return;
    if (chartRef.current) chartRef.current.remove();

    const chart = createChart(chartContainerRef.current, {
      layout: { background: { type: ColorType.Solid, color: '#0f172a' }, textColor: '#94a3b8' },
      grid: { vertLines: { color: '#1e293b' }, horzLines: { color: '#1e293b' } },
      width: chartContainerRef.current.clientWidth,
      height: 380,
      timeScale: { timeVisible: true, secondsVisible: false },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#10b981', downColor: '#ef4444', borderVisible: false, wickUpColor: '#10b981', wickDownColor: '#ef4444',
    });
    candleSeries.setData(candles.map((c) => ({ time: c.time as any, open: c.open, high: c.high, low: c.low, close: c.close })));

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volumeSeries.setData(candles.map((c) => ({
      time: c.time as any,
      value: c.volume,
      color: c.close >= c.open ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)',
    })));

    const closes = candles.map((c) => c.close);
    const ema9Values = calculateEMA(closes, 9);
    const ema21Values = calculateEMA(closes, 21);
    const ema200Values = calculateEMA(closes, 200);
    const vwapValues = calculateVWAP(candles);

    const ema9Series = chart.addLineSeries({ color: '#a855f7', lineWidth: 2, title: 'EMA 9' });
    const ema21Series = chart.addLineSeries({ color: '#f59e0b', lineWidth: 2, title: 'EMA 21' });
    const ema200Series = chart.addLineSeries({ color: '#e2e8f0', lineWidth: 2, title: 'EMA 200' });
    const vwapSeries = chart.addLineSeries({ color: '#38bdf8', lineWidth: 2, lineStyle: LineStyle.Dashed, title: 'VWAP' });

    ema9Series.setData(candles.map((c, i) => ({ time: c.time as any, value: ema9Values[i] })).filter((d) => d.value !== null) as any);
    ema21Series.setData(candles.map((c, i) => ({ time: c.time as any, value: ema21Values[i] })).filter((d) => d.value !== null) as any);
    ema200Series.setData(candles.map((c, i) => ({ time: c.time as any, value: ema200Values[i] })).filter((d) => d.value !== null) as any);
    vwapSeries.setData(candles.map((c, i) => ({ time: c.time as any, value: vwapValues[i] })) as any);

    chart.timeScale().fitContent();
    chartRef.current = chart;

    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);
    return () => { window.removeEventListener('resize', handleResize); chart.remove(); chartRef.current = null; };
  }, [candles]);

  const handleAddSymbol = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newSymbol.trim().toUpperCase();
    if (clean && !watchlist.includes(clean)) { setWatchlist([...watchlist, clean]); setSelectedSymbol(clean); }
    setNewSymbol('');
  };

  const removeSymbol = (sym: string) => {
    const updated = watchlist.filter((s) => s !== sym);
    setWatchlist(updated);
    if (selectedSymbol === sym && updated.length > 0) setSelectedSymbol(updated[0]);
  };

  const lastCandle = candles[candles.length - 1];
  const prevCandle = candles[candles.length - 2];
  const priceChange = lastCandle && prevCandle ? lastCandle.close - prevCandle.close : 0;
  const priceChangePct = prevCandle ? (priceChange / prevCandle.close) * 100 : 0;
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-4 rounded-xl">
          <div className="flex items-center gap-3">
            <div className="bg-amber-500/20 p-2.5 rounded-lg border border-amber-500/30">
              <Activity className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Aktsia<span className="text-amber-400">Radar</span></h1>
              <p className="text-xs text-slate-400">VWAP, EMA 9/21/200, MACD & Maht</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className={`px-3 py-1 rounded-full text-xs font-medium border ${isLive ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : 'bg-amber-500/10 text-amber-400 border-amber-500/30'}`}>
              {isLive ? '● LIVE API' : '● NÄIDISANDMED'}
            </span>
            <button onClick={() => setAutoRefresh(!autoRefresh)} className="px-3 py-1.5 rounded-lg text-xs font-medium border bg-slate-800 text-slate-200 border-slate-700">
              Auto: {autoRefresh ? '15s' : 'VÄLJAS'}
            </button>
            <button onClick={loadAllData} disabled={loading} className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg border border-slate-700">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <aside className="lg:col-span-3 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
            <h2 className="text-xs font-semibold uppercase text-slate-400">Jälgimisnimekiri</h2>
                      <div className="relative">
            <form onSubmit={handleAddSymbol} className="flex gap-2">
              <input type="text" value={newSymbol} onChange={(e) => setNewSymbol(e.target.value)} placeholder="Nt. META, PLTR..." className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm" />
              <button type="submit" className="bg-amber-500 text-slate-950 font-bold px-3 py-2 rounded-lg"><Plus className="w-4 h-4" /></button>
            </form>
            {suggestions.length > 0 && (
              <div className="absolute z-20 left-0 right-0 mt-1 bg-slate-950 border border-slate-700 rounded-lg shadow-xl overflow-hidden">
                {suggestions.map((item) => (
                  <button
                    key={item.symbol}
                    type="button"
                    onClick={() => {
                      if (!watchlist.includes(item.symbol)) setWatchlist([...watchlist, item.symbol]);
                      setSelectedSymbol(item.symbol);
                      setNewSymbol('');
                      setSuggestions([]);
                    }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-slate-800 flex justify-between items-center border-b border-slate-800/50 last:border-0"
                  >
                    <span className="font-bold text-amber-400">{item.symbol}</span>
                    <span className="text-slate-400 truncate ml-2">{item.description}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
            <div className="space-y-1.5">
              {watchlist.map((sym) => (
                <div key={sym} onClick={() => setSelectedSymbol(sym)} className={`flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer border ${selectedSymbol === sym ? 'bg-amber-500/15 border-amber-500/40 text-white' : 'bg-slate-950/50 border-slate-800 text-slate-300'}`}>
                  <span className="font-bold">{sym}</span>
                  {watchlist.length > 1 && (
                    <button onClick={(e) => { e.stopPropagation(); removeSymbol(sym); }} className="text-slate-500 hover:text-rose-400">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </aside>

          <main className="lg:col-span-6 space-y-6">
                      {!isLive && !loading && (
            <div className="bg-rose-500/15 border border-rose-500/40 text-rose-300 px-4 py-3 rounded-xl text-xs font-medium">
              ⚠️ Sümbolit "{selectedSymbol}" ei leitud või reaalajas andmed puuduvad. Kuvatakse näidisandmed!
            </div>
          )}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-baseline gap-3">
                  <h2 className="text-2xl font-bold text-white">{selectedSymbol}</h2>
                  {lastCandle && <span className="text-xl font-mono font-semibold text-slate-200">${lastCandle.close.toFixed(2)}</span>}
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded ${priceChange >= 0 ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                    {priceChange >= 0 ? '+' : ''}{priceChangePct.toFixed(2)}%
                  </span>
                </div>
                <div className="flex gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                  {['1m', '5m', '15m', '1h'].map((tf) => (
                    <button key={tf} onClick={() => setTimeframe(tf)} className={`px-2.5 py-1 rounded text-xs font-semibold ${timeframe === tf ? 'bg-amber-500 text-slate-950' : 'text-slate-400'}`}>
                      {tf}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-3 text-xs">
                <span className="text-sky-400 font-semibold">-- VWAP: {signal?.vwap.toFixed(2)}</span>
                <span className="text-purple-400 font-medium">● EMA 9: {signal?.ema9.toFixed(2)}</span>
                <span className="text-amber-400 font-medium">● EMA 21: {signal?.ema21.toFixed(2)}</span>
                <span className="text-slate-200 font-medium">● EMA 200: {signal?.ema200.toFixed(2)}</span>
                <span className="text-slate-400">MACD: {signal?.macdHist.toFixed(3)}</span>
                <span className="text-slate-400">RSI: {signal?.rsi.toFixed(1)}</span>
              </div>

              <div ref={chartContainerRef} className="w-full rounded-lg overflow-hidden border border-slate-800" />
            </div>

            {signal && (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
                  <div>
                    <p className="text-xs text-slate-400 uppercase">Tehniline Signaal (VWAP + EMA + MACD)</p>
                    <h3 className="text-lg font-bold text-white mt-0.5">{signal.crossEvent}</h3>
                  </div>
                  <div className="text-right">
                    <span className={`text-sm font-bold px-3 py-1 rounded-lg border ${signal.action === 'TUGEV OST' ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40' : signal.action === 'OSTU SEADISTUS' ? 'bg-sky-500/20 text-sky-300 border-sky-500/40' : signal.action === 'MÜÜGISIGNAAL' ? 'bg-rose-500/20 text-rose-400 border-rose-500/40' : 'bg-amber-500/15 text-amber-300 border-amber-500/30'}`}>
                      {signal.action}
                    </span>
                    <p className="text-xs text-slate-400 mt-1">Skoor: {signal.score} / 100%</p>
                  </div>
                </div>

                               <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="bg-slate-950 p-3 rounded-lg border border-slate-800">
                    <p className="text-xs text-slate-400">Sisenemine</p>
                    <p className="text-base font-mono font-bold text-white mt-1">${signal.entryPrice.toFixed(2)}</p>
                  </div>
                  <div className="bg-slate-950 p-3 rounded-lg border border-rose-900/40">
                    <p className="text-xs text-rose-400">Stop-Loss (-0.25%)</p>
                    <p className="text-base font-mono font-bold text-rose-400 mt-1">${signal.stopLoss.toFixed(2)}</p>
                  </div>
                  <div className="bg-slate-950 p-3 rounded-lg border border-emerald-900/40">
                    <p className="text-xs text-emerald-400">Take-Profit (+0.35%)</p>
                    <p className="text-base font-mono font-bold text-emerald-400 mt-1">${signal.takeProfit.toFixed(2)}</p>
                  </div>
                </div>

                <ul className="space-y-1.5 text-xs">
                  {signal.reasons.map((r, i) => {
                    const isBad = r.includes('HOIATUS') || r.includes('STOPP') || r.includes('allpool') || r.includes('Puudub') || r.includes('LANGUSTREND');
                    return (
                      <li key={i} className={`flex items-center gap-2 font-medium ${isBad ? 'text-rose-400' : 'text-emerald-400'}`}>
                        <span>{isBad ? '✖' : '✔'}</span>
                        <span>{r}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </main>

          <aside className="lg:col-span-3 space-y-6">
                      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-amber-400 font-semibold text-sm">🔥 Päeva Top 5 (Tehniline)</span>
              <span className="text-[10px] text-slate-500">Skoor</span>
            </div>
            <div className="space-y-1.5">
              {topPicks.map((p, idx) => (
                <button key={p.symbol} onClick={() => setSelectedSymbol(p.symbol)} className="w-full flex items-center justify-between bg-slate-950 hover:bg-slate-800 px-3 py-2 rounded-lg border border-slate-800 text-xs transition">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 font-mono">#{idx + 1}</span>
                    <span className="font-bold text-white">{p.symbol}</span>
                    <span className="text-slate-400">${p.price.toFixed(2)}</span>
                  </div>
                  <span className={`font-bold px-2 py-0.5 rounded ${p.signal.score >= 65 ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-300'}`}>
                    {p.signal.score}%
                  </span>
                </button>
              ))}
            </div>
          </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
                <Award className="w-4 h-4" />
                <span>Wall Streeti Hinnang</span>
              </div>
              {rating ? (
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between"><span className="text-emerald-400">Tugev ost:</span><span className="font-bold">{rating.strongBuy}</span></div>
                  <div className="flex justify-between"><span className="text-emerald-300">Osta:</span><span className="font-bold">{rating.buy}</span></div>
                  <div className="flex justify-between"><span className="text-slate-300">Hoia:</span><span className="font-bold">{rating.hold}</span></div>
                  <div className="flex justify-between"><span className="text-rose-400">Müü:</span><span className="font-bold">{rating.sell + rating.strongSell}</span></div>
                </div>
              ) : <p className="text-xs text-slate-500">Andmed puuduvad</p>}
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-sky-400 font-semibold text-sm">
                <Newspaper className="w-4 h-4" />
                <span>Värsked Uudised ({selectedSymbol})</span>
              </div>
              <div className="space-y-2.5">
                             {news.map((item) => {
                const style =
                  item.sentiment === 'positive'
                    ? 'border-emerald-500/40 bg-emerald-950/20'
                    : item.sentiment === 'negative'
                    ? 'border-rose-500/40 bg-rose-950/20'
                    : 'border-amber-500/30 bg-amber-950/10';
                const timeStr = new Date(item.datetime * 1000).toLocaleString('et-EE', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <a key={item.id} href={item.url} target="_blank" rel="noreferrer" className={`block p-3 rounded-lg border transition hover:brightness-110 ${style}`}>
                    <p className="text-xs font-medium text-slate-100 line-clamp-2">{item.translatedHeadline || item.headline}</p>
                    <div className="flex items-center justify-between mt-1.5 text-[11px] text-slate-400">
                      <span>{item.source} • {timeStr}</span>
                      <ExternalLink className="w-3 h-3" />
                    </div>
                  </a>
                );
              })}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
