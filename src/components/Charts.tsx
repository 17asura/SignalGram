import React from 'react';
import type {
  EmergingInterestTrend,
  HeatmapCell,
  TopicCategory,
} from '../types/analytics.ts';

const SHORT_TOPIC_LABELS: Record<TopicCategory, string> = {
  'Viagens & Mudança': 'Viagens',
  'Carreira & Empreendedorismo': 'Carreira',
  'Fitness & Bem-Estar': 'Fitness',
  'Finanças & Imobiliário': 'Finanças',
  'Gastronomia & Lifestyle': 'Lifestyle',
  'Tecnologia & IA': 'Tech & IA',
};

const LINE_COLORS = [
  '#F59E0B', // Amber Gold
  '#6366F1', // Indigo
  '#10B981', // Emerald
  '#EC4899', // Rose
  '#38BDF8', // Sky
  '#A855F7', // Purple
];

interface TopicRadarChartProps {
  primaryLabel: string;
  primaryScores: Array<{ category: TopicCategory; probabilityPct: number }>;
  comparisonLabel?: string;
  comparisonScores?: Array<{ category: TopicCategory; probabilityPct: number }>;
  allCategories: TopicCategory[];
}

export const TopicRadarChart: React.FC<TopicRadarChartProps> = React.memo(
  ({
    primaryLabel,
    primaryScores,
    comparisonLabel,
    comparisonScores,
    allCategories,
  }) => {
    const size = 300;
    const cx = size / 2;
    const cy = size / 2;
    const maxR = 96;
    const rings = [25, 50, 75, 100];

    const getScore = (
      list: Array<{ category: TopicCategory; probabilityPct: number }> | undefined,
      cat: TopicCategory
    ) => {
      if (!list) return 0;
      return list.find((s) => s.category === cat)?.probabilityPct ?? 0;
    };

    const pointFor = (idx: number, pct: number) => {
      const angle = (Math.PI * 2 * idx) / allCategories.length - Math.PI / 2;
      const r = (Math.max(6, Math.min(100, pct)) / 100) * maxR;
      return {
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle),
      };
    };

    const primaryPoints = allCategories
      .map((cat, idx) => {
        const pt = pointFor(idx, getScore(primaryScores, cat));
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(' ');

    const comparisonPoints =
      comparisonScores && comparisonScores.length > 0
        ? allCategories
            .map((cat, idx) => {
              const pt = pointFor(idx, getScore(comparisonScores, cat));
              return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
            })
            .join(' ')
        : null;

    return (
      <div className="flex flex-col items-center">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="w-full max-w-[295px] overflow-visible select-none"
          role="img"
          aria-label="Radar vetorial de probabilidades por domínio"
        >
          <defs>
            <radialGradient id="radarAmberGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.06" />
            </radialGradient>
            <radialGradient id="radarIndigoGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#6366F1" stopOpacity="0.30" />
              <stop offset="100%" stopColor="#6366F1" stopOpacity="0.05" />
            </radialGradient>
          </defs>

          {/* Concentric percentage rings */}
          {rings.map((ringPct) => {
            const r = (ringPct / 100) * maxR;
            return (
              <g key={ringPct}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeDasharray={ringPct === 100 ? undefined : '2 3'}
                  strokeWidth="1"
                />
                {ringPct < 100 && (
                  <text
                    x={cx + 4}
                    y={cy - r + 10}
                    className="fill-slate-500 text-[8px] font-mono-tabular"
                  >
                    {ringPct}%
                  </text>
                )}
              </g>
            );
          })}

          {/* Axis spokes and labels */}
          {allCategories.map((cat, idx) => {
            const angle = (Math.PI * 2 * idx) / allCategories.length - Math.PI / 2;
            const x2 = cx + maxR * Math.cos(angle);
            const y2 = cy + maxR * Math.sin(angle);
            const labelR = maxR + 24;
            const lx = cx + labelR * Math.cos(angle);
            const ly = cy + labelR * Math.sin(angle);
            const score = getScore(primaryScores, cat);

            return (
              <g key={cat}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={x2}
                  y2={y2}
                  stroke="rgba(255,255,255,0.09)"
                  strokeWidth="1"
                />
                <text
                  x={lx}
                  y={ly}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="fill-slate-300 text-[10px] font-semibold tracking-tight"
                >
                  {SHORT_TOPIC_LABELS[cat]}
                </text>
                <text
                  x={lx}
                  y={ly + 11}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="fill-amber-400/90 text-[9px] font-mono-tabular font-semibold"
                >
                  {score}%
                </text>
              </g>
            );
          })}

          {/* Comparison Polygon (Indigo) */}
          {comparisonPoints && (
            <polygon
              points={comparisonPoints}
              fill="url(#radarIndigoGlow)"
              stroke="#6366F1"
              strokeWidth="1.75"
              strokeDasharray="3 2"
            />
          )}

          {/* Primary Polygon (Amber Gold) */}
          <polygon
            points={primaryPoints}
            fill="url(#radarAmberGlow)"
            stroke="#F59E0B"
            strokeWidth="2"
          />

          {/* Primary vertices */}
          {allCategories.map((cat, idx) => {
            const pt = pointFor(idx, getScore(primaryScores, cat));
            return (
              <circle
                key={cat}
                cx={pt.x}
                cy={pt.y}
                r="3.2"
                fill="#090B10"
                stroke="#F59E0B"
                strokeWidth="2"
              />
            );
          })}
        </svg>

        <div className="mt-2 flex items-center gap-5 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-amber-400" />
            <span className="font-medium text-slate-200">{primaryLabel}</span>
          </div>
          {comparisonLabel && comparisonPoints && (
            <div className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 rounded-full bg-indigo-400" />
              <span className="font-medium text-slate-300">{comparisonLabel}</span>
            </div>
          )}
        </div>
      </div>
    );
  }
);

interface EmergingTrajectoryChartProps {
  trends: EmergingInterestTrend[];
  weekLabels: string[];
}

export const EmergingTrajectoryChart: React.FC<EmergingTrajectoryChartProps> = React.memo(
  ({ trends, weekLabels }) => {
    const topTrends = trends.slice(0, 4);
    const width = 520;
    const height = 205;
    const padLeft = 36;
    const padRight = 20;
    const padTop = 16;
    const padBottom = 28;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const xForIndex = (i: number) =>
      padLeft + (i / Math.max(1, weekLabels.length - 1)) * plotW;
    const yForPct = (pct: number) =>
      padTop + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;

    return (
      <div className="w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible select-none"
          role="img"
          aria-label="Trajetória de interesses emergentes em 4 semanas"
        >
          {[0, 25, 50, 75, 100].map((gridPct) => {
            const y = yForPct(gridPct);
            return (
              <g key={gridPct}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="rgba(255,255,255,0.06)"
                  strokeDasharray={gridPct === 0 ? undefined : '3 3'}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-500 text-[9px] font-mono-tabular"
                >
                  {gridPct}%
                </text>
              </g>
            );
          })}

          {weekLabels.map((lbl, idx) => {
            const x = xForIndex(idx);
            return (
              <text
                key={lbl}
                x={x}
                y={height - 6}
                textAnchor="middle"
                className="fill-slate-400 text-[10px] font-mono-tabular"
              >
                {lbl}
              </text>
            );
          })}

          {topTrends.map((trend, tIdx) => {
            const color = LINE_COLORS[tIdx % LINE_COLORS.length];
            const series =
              trend.weeklySeries.length === weekLabels.length
                ? trend.weeklySeries
                : [20, 35, 50, trend.currentProbabilityPct];

            const pathD = series
              .map((val, idx) => {
                const x = xForIndex(idx).toFixed(1);
                const y = yForPct(val).toFixed(1);
                return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
              })
              .join(' ');

            return (
              <g key={trend.topic}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={color}
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {series.map((val, idx) => (
                  <circle
                    key={idx}
                    cx={xForIndex(idx)}
                    cy={yForPct(val)}
                    r="3.2"
                    fill="#090B10"
                    stroke={color}
                    strokeWidth="2"
                  />
                ))}
              </g>
            );
          })}
        </svg>

        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-white/[0.06]">
          {topTrends.map((trend, tIdx) => {
            const color = LINE_COLORS[tIdx % LINE_COLORS.length];
            const isPositive = trend.growthDeltaPct >= 0;
            return (
              <div
                key={trend.topic}
                className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded bg-white/[0.02]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: color }}
                  />
                  <span className="text-slate-200 font-medium truncate">
                    {trend.topic}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0 font-mono-tabular">
                  <span className="text-slate-100 font-semibold">
                    {trend.currentProbabilityPct}%
                  </span>
                  <span
                    className={`text-[11px] font-medium ${
                      isPositive ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {isPositive ? '+' : ''}
                    {trend.growthDeltaPct}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
);

interface ActivityHeatmapProps {
  cells: HeatmapCell[];
}

export const ActivityHeatmap: React.FC<ActivityHeatmapProps> = React.memo(({ cells }) => {
  const days = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const buckets = ['00h–04h', '04h–08h', '08h–12h', '12h–16h', '16h–20h', '20h–00h'];

  const getCell = (dIdx: number, bIdx: number) =>
    cells.find((c) => c.dayIndex === dIdx && c.bucketIndex === bIdx);

  const colorForIntensity = (pct: number) => {
    if (pct === 0) return 'bg-white/[0.03] text-slate-600 border-white/[0.04]';
    if (pct < 30) return 'bg-amber-500/15 text-amber-300 border-amber-500/20';
    if (pct < 60) return 'bg-amber-500/30 text-amber-200 border-amber-500/35';
    if (pct < 85) return 'bg-amber-500/55 text-slate-950 font-semibold border-amber-400/60';
    return 'bg-amber-400 text-slate-950 font-bold border-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.35)]';
  };

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[440px]">
        <div className="grid grid-cols-7 gap-1.5 mb-1.5">
          <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-500">
            Dia / Hora
          </div>
          {buckets.map((b) => (
            <div
              key={b}
              className="text-[10px] font-mono-tabular text-center text-slate-400"
            >
              {b}
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          {days.map((day, dIdx) => (
            <div key={day} className="grid grid-cols-7 gap-1.5 items-center">
              <div className="text-xs font-medium text-slate-400">{day}</div>
              {buckets.map((b, bIdx) => {
                const cell = getCell(dIdx, bIdx);
                const count = cell?.count ?? 0;
                const intensity = cell?.intensityPct ?? 0;
                return (
                  <div
                    key={`${day}-${b}`}
                    title={`${day} ${b}: ${count} sinais capturados`}
                    className={`h-7 rounded border flex items-center justify-center text-[11px] font-mono-tabular transition-colors ${colorForIntensity(
                      intensity
                    )}`}
                  >
                    {count > 0 ? count : '·'}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});
