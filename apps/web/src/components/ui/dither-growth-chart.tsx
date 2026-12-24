import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  motion,
  useSpring,
  useTransform,
  useReducedMotion,
} from 'motion/react';
import { TrendingUp, IndianRupee } from 'lucide-react';
import { useCanvasSetup } from '@/components/ui/dither-growth-chart-utils/use-canvas-setup';

export interface SalesChartPoint {
  day: string;
  label: string;
  revenue: number;
  bills: number;
}

const RANGES = [
  { name: '7D', days: 7 },
  { name: '14D', days: 14 },
  { name: '30D', days: 30 },
  { name: '90D', days: 90 },
];

const smoothstep = (min: number, max: number, value: number) => {
  const x = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return x * x * (3 - 2 * x);
};

const clamp = (val: number, min: number, max: number) =>
  Math.max(min, Math.min(max, val));

function AnimatedCurrency({ value, symbol }: { value: number; symbol: string }) {
  const prefersReducedMotion = useReducedMotion();
  const spring = useSpring(value, { stiffness: 190, damping: 27, mass: 0.7 });
  const display = useTransform(
    spring,
    (current) =>
      `${symbol}${Math.round(current).toLocaleString('en-IN')}`
  );

  useEffect(() => {
    if (prefersReducedMotion) {
      spring.jump(value);
    } else {
      spring.set(value);
    }
  }, [value, spring, prefersReducedMotion]);

  return <motion.span className="tabular-nums">{display}</motion.span>;
}

function formatCompactTick(val: number, symbol: string): string {
  if (val <= 0) return '0';
  if (val >= 100000) return `${symbol}${(val / 100000).toFixed(1)}L`;
  if (val >= 1000) return `${symbol}${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k`;
  return `${symbol}${Math.round(val)}`;
}

interface DitherGrowthChartProps {
  theme?: 'dark' | 'light';
  compact?: boolean;
  points?: SalesChartPoint[];
  currency?: string;
  monthBills?: number;
}

export function DitherGrowthChart({
  theme = 'light',
  compact = false,
  points,
  currency = '₹',
  monthBills,
}: DitherGrowthChartProps) {
  const [rangeIndex, setRangeIndex] = useState(0); // 7D default for crisp shop daily view
  const { canvasRef, rect, isVisible, reducedMotion } = useCanvasSetup();
  const wrapperRef = useRef<HTMLDivElement>(null);

  const range = RANGES[rangeIndex];

  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const targetX = useSpring(0, { stiffness: 650, damping: 42, mass: 0.5 });
  const targetY = useSpring(0, { stiffness: 650, damping: 42, mass: 0.5 });

  const { data, dates, bills, total, totalBills, maxVal, growthPct } = useMemo(() => {
    const days = range.days;
    const sliced =
      Array.isArray(points) && points.length > 0 ? points.slice(-days) : [];

    // Fallback when rendered standalone without live points
    if (sliced.length === 0) {
      const demoData: number[] = [];
      const demoDates: string[] = [];
      const demoBills: number[] = [];
      let tot = 0;
      let mv = 1000;
      for (let i = 0; i < days; i++) {
        const val = 0;
        demoData.push(val);
        demoBills.push(0);
        const d = new Date();
        d.setDate(d.getDate() - (days - 1 - i));
        demoDates.push(d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }));
        tot += val;
        if (val > mv) mv = val;
      }
      return {
        data: demoData,
        dates: demoDates,
        bills: demoBills,
        total: tot,
        totalBills: 0,
        maxVal: mv,
        growthPct: 0,
      };
    }

    const newData = sliced.map((p) => Number(p.revenue || 0));
    const newBills = sliced.map((p) => Number(p.bills || 0));
    const newDates = sliced.map((p) => {
      const d = new Date(`${p.day}T00:00:00`);
      return Number.isNaN(d.getTime())
        ? p.label
        : d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
    });

    const tot = newData.reduce((acc, v) => acc + v, 0);
    const totBills = newBills.reduce((acc, v) => acc + v, 0);
    const mv = Math.max(100, ...newData);

    // Compare second half vs first half for growth %
    const half = Math.max(1, Math.floor(newData.length / 2));
    const prevSum = newData.slice(0, half).reduce((a, b) => a + b, 0);
    const currSum = newData.slice(half).reduce((a, b) => a + b, 0);
    const pct =
      prevSum > 0
        ? Math.round(((currSum - prevSum) / prevSum) * 100)
        : currSum > 0
          ? 100
          : 0;

    return {
      data: newData,
      dates: newDates,
      bills: newBills,
      total: tot,
      totalBills: totBills,
      maxVal: mv,
      growthPct: pct,
    };
  }, [points, range.days]);

  const timeRef = useRef(0);
  const requestRef = useRef<number | undefined>(undefined);
  const pointerPosRef = useRef({ x: -100, y: -100 });
  const pointerActiveRef = useRef(false);

  const fromDataRef = useRef([...data]);
  const fromMaxRef = useRef(maxVal);
  const targetDataRef = useRef([...data]);
  const targetMaxRef = useRef(maxVal);
  const morphStartTimeRef = useRef(0);

  useEffect(() => {
    fromDataRef.current = [...targetDataRef.current];
    fromMaxRef.current = targetMaxRef.current;

    targetDataRef.current = [...data];
    targetMaxRef.current = maxVal;

    if (fromDataRef.current.length !== targetDataRef.current.length) {
      const len = targetDataRef.current.length;
      const old = fromDataRef.current;
      fromDataRef.current = Array.from({ length: len }, (_, i) => {
        if (old.length === 0) return 0;
        const t = len > 1 ? i / (len - 1) : 0;
        const oldIdx = Math.round(t * (old.length - 1));
        return old[oldIdx] ?? 0;
      });
    }

    morphStartTimeRef.current = performance.now();
  }, [data, maxVal]);

  useEffect(() => {
    const draw = () => {
      if (!isVisible.current) {
        requestRef.current = requestAnimationFrame(draw);
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { width: w, height: h } = rect.current;
      if (w === 0 || h === 0) {
        requestRef.current = requestAnimationFrame(draw);
        return;
      }

      timeRef.current += reducedMotion ? 0 : 0.03;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cell = Math.max(4, Math.round(w / 115));

      ctx.save();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(dpr, dpr);

      let prog = 1;
      if (!reducedMotion && morphStartTimeRef.current > 0) {
        prog = (performance.now() - morphStartTimeRef.current) / 460;
        if (prog > 1) prog = 1;
      }

      const curMax = Math.max(
        1,
        fromMaxRef.current + (targetMaxRef.current - fromMaxRef.current) * prog
      );
      const curData = targetDataRef.current.map(
        (v, i) => (fromDataRef.current[i] ?? 0) + (v - (fromDataRef.current[i] ?? 0)) * prog
      );

      const px = pointerPosRef.current.x;
      const py = pointerPosRef.current.y;
      const isActive = pointerActiveRef.current;
      const t2 = timeRef.current;

      const bgCell =
        theme === 'dark' ? 'rgba(255, 255, 255, 0.045)' : 'rgba(26, 93, 69, 0.06)';
      const activeFill = theme === 'dark' ? '#f5c96a' : '#1a5d45';
      const tipFill = theme === 'dark' ? '#45b687' : '#c47919';

      for (let x = 0; x < w; x += cell) {
        const t = w > 0 ? x / w : 0;
        const exactIdx = t * Math.max(0, curData.length - 1);
        const i0 = Math.floor(exactIdx);
        const i1 = Math.min(i0 + 1, curData.length - 1);
        const frac = exactIdx - i0;
        const val =
          (curData[i0] ?? 0) + ((curData[i1] ?? 0) - (curData[i0] ?? 0)) * frac;

        const headroom = 0.16 * h;
        const plotH = h - headroom;
        // Show crisp baseline row even on zero-revenue days
        const curveY = val > 0 ? h - plotH * (val / curMax) : h - cell * 1.1;

        for (let y = h; y >= 0; y -= cell) {
          ctx.fillStyle = bgCell;
          ctx.fillRect(x + 1, y + 1, cell - 1.4, cell - 1.4);

          if (y < curveY) continue;

          const dx = x - px;
          const dy = y - py;
          const dist = Math.sqrt(dx * dx + dy * dy);

          let glow = 0;
          if (isActive && !reducedMotion) {
            const rad = h * 0.35;
            glow = 1 - smoothstep(0, rad, dist);
          }

          const nearTip = y - curveY < cell * 2.2 && val > 0;
          const shimmer = reducedMotion ? 0 : Math.sin(y * 0.1 - t2 * 2) * 0.06;

          ctx.fillStyle = nearTip && glow > 0.15 ? tipFill : activeFill;
          const sz = Math.max(1.5, cell * (0.68 + shimmer + glow * 0.28));
          const alpha = val > 0 ? 0.55 + (y - curveY) / Math.max(1, h) * 0.3 + glow * 0.35 : 0.22;
          ctx.globalAlpha = Math.min(1, alpha);

          const offset = (cell - sz) / 2;
          ctx.fillRect(x + offset, y + offset, sz, sz);
          ctx.globalAlpha = 1;
        }
      }

      ctx.restore();
      requestRef.current = requestAnimationFrame(draw);
    };

    requestRef.current = requestAnimationFrame(draw);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [theme, reducedMotion, canvasRef, rect, isVisible]);

  const handlePointer = (e: React.MouseEvent | React.PointerEvent) => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const r = wrapper.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;

    pointerPosRef.current = { x, y };
    pointerActiveRef.current = true;

    const { width: w, height: h } = rect.current;
    if (w <= 0 || data.length === 0) return;

    const t = clamp(x / w, 0, 1);
    const idx = Math.round(t * (data.length - 1));
    setScrubIndex(idx);

    const actualT = data.length > 1 ? idx / (data.length - 1) : 0.5;
    targetX.set(actualT * w);

    const val = data[idx] ?? 0;
    const headroom = 0.16 * h;
    const plotH = h - headroom;
    const curveY = val > 0 ? h - plotH * (val / maxVal) : h - 8;
    targetY.set(curveY);
  };

  const handlePointerLeave = () => {
    pointerActiveRef.current = false;
    setScrubIndex(null);
  };

  const xPos = useTransform(targetX, (x) => `${x}px`);
  const yPos = useTransform(targetY, (y) => `${y}px`);

  if (compact) {
    return (
      <div className="relative flex h-full w-full items-center justify-center p-2">
        <div className="relative h-[120px] w-full">
          <canvas ref={canvasRef} className="block h-full w-full" />
        </div>
      </div>
    );
  }

  const ticks = [
    maxVal,
    Math.round(maxVal * 0.66),
    Math.round(maxVal * 0.33),
    0,
  ];
  const dateLabels = [
    dates[0],
    dates[Math.floor((dates.length - 1) * 0.25)],
    dates[Math.floor((dates.length - 1) * 0.5)],
    dates[Math.floor((dates.length - 1) * 0.75)],
    dates[dates.length - 1],
  ];

  return (
    <div
      className={`relative w-full rounded-2xl border p-4 sm:p-5 shadow-xs transition-colors ${
        theme === 'dark'
          ? 'border-white/10 bg-[#141916] text-white'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      {/* Header */}
      <div className="mb-4 sm:mb-5 flex flex-col items-start justify-between gap-3 sm:gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 items-center justify-center rounded-xl ring-1 ${
              theme === 'dark'
                ? 'bg-emerald-500/15 text-emerald-400 ring-emerald-500/30'
                : 'bg-indigo-50 text-indigo-600 ring-indigo-100'
            }`}
          >
            <IndianRupee className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-2xl font-bold tracking-tight">
                <AnimatedCurrency value={total} symbol={currency} />
              </span>
              {growthPct !== 0 && (
                <span
                  className={`inline-flex items-center gap-0.5 text-xs font-bold ${
                    growthPct >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  <TrendingUp className={`h-3.5 w-3.5 ${growthPct < 0 ? 'rotate-180' : ''}`} />
                  {growthPct > 0 ? `+${growthPct}%` : `${growthPct}%`}
                </span>
              )}
            </div>
            <p className={`text-xs ${theme === 'dark' ? 'text-slate-400' : 'text-slate-500'}`}>
              {totalBills} bill(s) in last {range.days} days
              {monthBills !== undefined ? ` · ${monthBills} this month` : ''}
            </p>
          </div>
        </div>

        {/* Range Filters */}
        <div
          className={`flex items-center rounded-full border p-1 text-xs font-semibold ${
            theme === 'dark'
              ? 'border-white/10 bg-[#0d120f]'
              : 'border-slate-200 bg-slate-50'
          }`}
        >
          {RANGES.map((r, idx) => (
            <button
              key={r.name}
              type="button"
              onClick={() => setRangeIndex(idx)}
              className={`rounded-full px-3 py-1 transition-all ${
                rangeIndex === idx
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : theme === 'dark'
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {r.name}
            </button>
          ))}
        </div>
      </div>

      {/* Main Canvas Chart Stage */}
      <div className="flex items-start gap-1.5 sm:gap-2.5">
        {/* Y Axis Ticks */}
        <div className="relative h-[160px] sm:h-[190px] w-9 sm:w-11 shrink-0">
          {ticks.map((t, i) => (
            <span
              key={i}
              className={`absolute right-0 font-mono text-[10px] ${
                theme === 'dark' ? 'text-slate-500' : 'text-slate-400'
              }`}
              style={{
                top: `${(i / 3) * 82 + 8}%`,
                transform: 'translateY(-50%)',
              }}
            >
              {formatCompactTick(t, currency)}
            </span>
          ))}
        </div>

        {/* Chart Canvas Container */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div
            ref={wrapperRef}
            className="relative h-[160px] sm:h-[190px] cursor-crosshair touch-none overflow-hidden rounded-xl"
            onPointerMove={handlePointer}
            onPointerLeave={handlePointerLeave}
          >
            <div
              className={`pointer-events-none absolute inset-0 border-y border-dashed ${
                theme === 'dark' ? 'border-white/10' : 'border-slate-200'
              }`}
            />
            <canvas ref={canvasRef} className="block h-full w-full" />

            {/* Interactive Scrubber Line & Tooltip */}
            {scrubIndex !== null && (
              <>
                <motion.div
                  className="pointer-events-none absolute bottom-0 top-0 z-10 w-px bg-amber-600/80"
                  style={{ left: xPos }}
                />
                <motion.div
                  className="pointer-events-none absolute z-20 -ml-[6px] -mt-[6px] h-3 w-3 rounded-full border-2 border-white bg-amber-600 shadow-lg"
                  style={{ left: xPos, top: yPos }}
                />
                <motion.div
                  className={`pointer-events-none absolute z-30 mb-3 -translate-x-1/2 -translate-y-full rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-xl whitespace-nowrap ${
                    theme === 'dark'
                      ? 'border-white/20 bg-slate-950 text-white'
                      : 'border-slate-800 bg-slate-900 text-white'
                  }`}
                  style={{ left: xPos, top: yPos }}
                >
                  <div className="text-[10px] font-medium uppercase tracking-wide text-amber-300">
                    {dates[scrubIndex]}
                  </div>
                  <div className="font-bold">
                    {currency}
                    {Math.round(data[scrubIndex] ?? 0).toLocaleString('en-IN')}
                  </div>
                  <div className="text-[10px] text-slate-300">
                    {bills[scrubIndex] ?? 0} bill(s)
                  </div>
                </motion.div>
              </>
            )}
          </div>

          {/* X Axis Dates */}
          <div className="mt-2 flex items-center justify-between px-0.5 sm:px-1 font-mono text-[10px] text-slate-500">
            {dateLabels.map((lbl, idx) => (
              <span key={idx} className={idx === 1 || idx === 3 ? 'hidden sm:inline' : ''}>
                {lbl}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default DitherGrowthChart;
