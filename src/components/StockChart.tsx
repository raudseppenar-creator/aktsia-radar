
import React, { useEffect, useRef, useState } from 'react';
import { createChart, ColorType, IChartApi, ISeriesApi, LineStyle, IPriceLine } from 'lightweight-charts';
import { Maximize2, Minimize2 } from 'lucide-react';
import { calculateEMA, calculateVWAP, Candle, TradeSignal } from '../utils/indicators';

interface StockChartProps {
  candles: Candle[];
  signal: TradeSignal | null;
  symbol: string;
}

export function StockChart({ candles, signal, symbol }: StockChartProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const ema9Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const ema21Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const ema200Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const vwapRef = useRef<ISeriesApi<'Line'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const lastSymbolRef = useRef<string>('');

  // Esc klahv sulgeb suure vaate
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Loome graafiku ühe korra (või kui vaate suurus muutub)
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: { background: { type: ColorType.Solid, color: '#0f172a' }, textColor: '#94a3b8' },
      grid: { vertLines: { color: '#1e293b' }, horzLines: { color: '#1e293b' } },
      width: containerRef.current.clientWidth,
      height: isExpanded ? window.innerHeight - 130 : 380,
      timeScale: { timeVisible: true, secondsVisible: false },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#10b981', downColor: '#ef4444', borderVisible: false, wickUpColor: '#10b981', wickDownColor: '#ef4444',
    });

    const volumeSeries = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: '' });
    volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });

    const ema9Series = chart.addLineSeries({ color: '#a855f7', lineWidth: 2, title: 'EMA 9' });
    const ema21Series = chart.addLineSeries({ color: '#f59e0b', lineWidth: 2, title: 'EMA 21' });
    const ema200Series = chart.addLineSeries({ color: '#e2e8f0', lineWidth: 2, title: 'EMA 200' });
    const vwapSeries = chart.addLineSeries({ color: '#38bdf8', lineWidth: 2, lineStyle: LineStyle.Dashed, title: 'VWAP' });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    ema9Ref.current = ema9Series;
    ema21Ref.current = ema21Series;
    ema200Ref.current = ema200Series;
    vwapRef.current = vwapSeries;
    lastSymbolRef.current = '';

    const handleResize = () => {
      if (!containerRef.current || !chartRef.current) return;
      chartRef.current.applyOptions({
        width: containerRef.current.clientWidth,
        height: isExpanded ? window.innerHeight - 130 : 380,
      });
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
      chartRef.current = null;
      priceLinesRef.current = [];
    };
  }, [isExpanded]);

  // Uuendame andmeid ilma suumi nullimata
  useEffect(() => {
    if (!candleSeriesRef.current || candles.length === 0) return;

    candleSeriesRef.current.setData(
      candles.map((c) => ({ time: c.time as any, open: c.open, high: c.high, low: c.low, close: c.close }))
    );

    volumeSeriesRef.current?.setData(
      candles.map((c) => ({
        time: c.time as any,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)',
      }))
    );

    const closes = candles.map((c) => c.close);
    const ema9Values = calculateEMA(closes, 9);
    const ema21Values = calculateEMA(closes, 21);
    const ema200Values = calculateEMA(closes, 200);
    const vwapValues = calculateVWAP(candles);

    ema9Ref.current?.setData(candles.map((c, i) => ({ time: c.time as any, value: ema9Values[i] })).filter((d) => d.value !== null) as any);
    ema21Ref.current?.setData(candles.map((c, i) => ({ time: c.time as any, value: ema21Values[i] })).filter((d) => d.value !== null) as any);
    ema200Ref.current?.setData(candles.map((c, i) => ({ time: c.time as any, value: ema200Values[i] })).filter((d) => d.value !== null) as any);
    vwapRef.current?.setData(candles.map((c, i) => ({ time: c.time as any, value: vwapValues[i] })) as any);

    // Sobitame vaate ainult siis, kui aktsia sümbol muutus (mitte 15s uuendusel!)
    if (lastSymbolRef.current !== symbol) {
      chartRef.current?.timeScale().fitContent();
      lastSymbolRef.current = symbol;
    }
  }, [candles, symbol]);

  // Joonistame Sisenemise, Stop-Loss ja Take-Profit jooned graafikule
  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;

    priceLinesRef.current.forEach((line) => series.removePriceLine(line));
    priceLinesRef.current = [];

    if (!signal) return;

    priceLinesRef.current.push(
      series.createPriceLine({
        price: signal.takeProfit,
        color: '#10b981',
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'TP (+0.35%)',
      }),
      series.createPriceLine({
        price: signal.entryPrice,
        color: '#f8fafc',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: 'SISENEMINE',
      }),
      series.createPriceLine({
        price: signal.stopLoss,
        color: '#ef4444',
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'SL (-0.25%)',
      })
    );
  }, [signal, isExpanded]);

  const wrapperClass = isExpanded
    ? 'fixed inset-0 z-50 bg-slate-950/95 p-4 md:p-6 flex flex-col justify-between'
    : 'relative w-full';

  return (
    <div className={wrapperClass}>
      {isExpanded && (
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-4">
            <h2 className="text-2xl font-bold text-white">{symbol} — Suur vaade</h2>
            {signal && (
              <div className="flex flex-wrap gap-3 text-xs font-mono">
                <span className="text-slate-200 bg-slate-900 px-2.5 py-1 rounded border border-slate-700">Sisenemine: ${signal.entryPrice.toFixed(2)}</span>
                <span className="text-emerald-400 bg-emerald-950/50 px-2.5 py-1 rounded border border-emerald-800">TP: ${signal.takeProfit.toFixed(2)}</span>
                <span className="text-rose-400 bg-rose-950/50 px-2.5 py-1 rounded border border-rose-800">SL: ${signal.stopLoss.toFixed(2)}</span>
              </div>
            )}
          </div>
          <button
            onClick={() => setIsExpanded(false)}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold px-3 py-2 rounded-lg border border-slate-700"
          >
            <Minimize2 className="w-4 h-4" /> Sulge (Esc)
          </button>
        </div>
      )}

      <div className="relative w-full rounded-lg overflow-hidden border border-slate-800">
        {!isExpanded && (
          <button
            onClick={() => setIsExpanded(true)}
            title="Ava suurel ekraanil"
            className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5 bg-slate-900/90 hover:bg-slate-800 text-slate-200 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-700 shadow"
          >
            <Maximize2 className="w-3.5 h-3.5 text-amber-400" /> Suur aken
          </button>
        )}
        <div ref={containerRef} className="w-full" />
      </div>
    </div>
  );
}
