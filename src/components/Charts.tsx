import { memo, useState } from 'react';
import type {
  EmergingInterestTrend,
  HeatmapCell,
  ProbabilityHypothesis,
  TopicCategory,
} from '../types/analytics';
import { ALL_CATEGORIES } from '../utils/analyticsEngine';

const SHORT_CATEGORY_LABELS: Record<TopicCategory, string> = {
  'Viagens & Mudança': 'Viagens',
  'Carreira & Empreendedorismo': 'Carreira',
  'Fitness & Bem-Estar': 'Fitness',
  'Finanças & Imobiliário': 'Finanças',
  'Gastronomia & Lifestyle': 'Lifestyle',
  'Tecnologia & IA': 'Tech & IA',
};

const TREND_COLORS = ['#4F46E5', '#0D9488', '#D97706', '#E11D48'];

interface RadarProps {
  signalMatrix: Array<{
    category: TopicCategory;
    probabilityPct: number;
    totalWeighted: number;
  }>;
  thoughts: ProbabilityHypothesis[];
  plans: ProbabilityHypothesis[];
}

export const ProbabilityRadarAndHypotheses = memo(function ProbabilityRadarAndHypotheses({
  signalMatrix,
  thoughts,
  plans,
}: RadarProps) {
  const [activeTab, setActiveTab] = useState<'thoughts' | 'plans'>('thoughts');
  const [hoveredAxis, setHoveredAxis] = useState<TopicCategory | null>(null);

  const cx = 148;
  const cy = 142;
  const radius = 92;

  const probByCat = new Map(signalMatrix.map((s) => [s.category, s.probabilityPct]));
  const maxProb = Math.max(35, ...signalMatrix.map((s) => s.probabilityPct));

  const points = ALL_CATEGORIES.map((cat, idx) => {
    const angle = (Math.PI * 2 * idx) / ALL_CATEGORIES.length - Math.PI / 2;
    const rawPct = probByCat.get(cat) ?? 0;
    const scaled = Math.min(1, rawPct / maxProb);
    const r = radius * Math.max(0.08, scaled);
    return {
      category: cat,
      shortLabel: SHORT_CATEGORY_LABELS[cat],
      pct: rawPct,
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      labelX: cx + Math.cos(angle) * (radius + 24),
      labelY: cy + Math.sin(angle) * (radius + 20),
      outerX: cx + Math.cos(angle) * radius,
      outerY: cy + Math.sin(angle) * radius,
    };
  });

  const polygonPath = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const activeItems = activeTab === 'thoughts' ? thoughts : plans;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-6 h-full">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Mapa Probabilístico de Intenções
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Distribuição ponderada de pensamentos ativos e planos estimados
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Tipo de estimativa"
          className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'thoughts'}
            onClick={() => setActiveTab('thoughts')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-fast whitespace-nowrap shrink-0 ${
              activeTab === 'thoughts'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            O que estão a pensar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'plans'}
            onClick={() => setActiveTab('plans')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-fast whitespace-nowrap shrink-0 ${
              activeTab === 'plans'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            O que estão a planear
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-center flex-1">
        <div className="xl:col-span-5 flex flex-col items-center">
          <svg
            viewBox="0 0 296 284"
            className="w-full max-w-[296px] h-auto overflow-visible"
            role="img"
            aria-label="Gráfico radar de probabilidade temática"
          >
            {[0.25, 0.5, 0.75, 1].map((ring) => {
              const r = radius * ring;
              const ringPts = ALL_CATEGORIES.map((_, idx) => {
                const angle = (Math.PI * 2 * idx) / ALL_CATEGORIES.length - Math.PI / 2;
                return `${(cx + Math.cos(angle) * r).toFixed(1)},${(
                  cy +
                  Math.sin(angle) * r
                ).toFixed(1)}`;
              }).join(' ');
              return (
                <polygon
                  key={ring}
                  points={ringPts}
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth={1}
                />
              );
            })}

            {points.map((p) => (
              <line
                key={`axis-${p.category}`}
                x1={cx}
                y1={cy}
                x2={p.outerX}
                y2={p.outerY}
                stroke="#E2E8F0"
                strokeWidth={1}
              />
            ))}

            <polygon
              points={polygonPath}
              fill="rgba(79, 70, 229, 0.14)"
              stroke="#4F46E5"
              strokeWidth={2}
              className="transition-fast"
            />

            {points.map((p) => (
              <g
                key={p.category}
                onMouseEnter={() => setHoveredAxis(p.category)}
                onMouseLeave={() => setHoveredAxis(null)}
                className="cursor-pointer"
              >
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={hoveredAxis === p.category ? 5.5 : 4}
                  fill="#4F46E5"
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
                <text
                  x={p.labelX}
                  y={p.labelY}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="fill-slate-600 text-[11px] font-medium"
                >
                  {p.shortLabel}
                </text>
                <text
                  x={p.labelX}
                  y={p.labelY + 13}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="fill-slate-900 text-[10px] font-mono tabular-nums font-semibold"
                >
                  {p.pct}%
                </text>
              </g>
            ))}
          </svg>
          {hoveredAxis ? (
            <p className="text-xs text-slate-600 font-mono tabular-nums mt-1">
              {hoveredAxis}: {probByCat.get(hoveredAxis) ?? 0}% peso temático
            </p>
          ) : (
            <p className="text-xs text-slate-400 mt-1">Passe o cursor nos vértices para detalhar</p>
          )}
        </div>

        <div className="xl:col-span-7 flex flex-col divide-y divide-slate-100">
          {activeItems.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Sem interações suficientes para calcular estimativas neste filtro.
            </p>
          ) : (
            activeItems.map((item) => (
              <div key={item.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 leading-snug">{item.label}</p>
                    <p className="text-xs text-slate-500 mt-1">
                      {item.category}
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      {item.rationale}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono tabular-nums text-base font-semibold text-indigo-600">
                      {item.probabilityPct}%
                    </span>
                    <p className="font-mono tabular-nums text-[11px] text-slate-400">
                      Conf. {item.confidencePct}%
                    </p>
                  </div>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full origin-left transition-transform duration-200 ${
                      activeTab === 'thoughts' ? 'bg-indigo-600' : 'bg-teal-600'
                    }`}
                    style={{ transform: `scaleX(${item.probabilityPct / 100})` }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
});

interface EmergingTrendsProps {
  trends: EmergingInterestTrend[];
  weekLabels: string[];
}

export const EmergingInterestsLineChart = memo(function EmergingInterestsLineChart({
  trends,
  weekLabels,
}: EmergingTrendsProps) {
  const [hoveredWeekIdx, setHoveredWeekIdx] = useState<number | null>(null);
  const topTrends = trends.slice(0, 4);

  const width = 440;
  const height = 210;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const yMax = 100;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5 h-full">
      <div>
        <h2 className="text-base font-semibold text-slate-900">
          Interesses Emergentes (4 Semanas)
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Aceleração de probabilidade temática face ao período anterior
        </p>
      </div>

      {topTrends.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-500">
          Sem dados suficientes para série temporal.
        </div>
      ) : (
        <>
          <div className="relative">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto"
              role="img"
              aria-label="Evolução semanal de interesses emergentes"
            >
              {[0, 25, 50, 75, 100].map((tick) => {
                const y = padT + innerH - (tick / yMax) * innerH;
                return (
                  <g key={tick}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={width - padR}
                      y2={y}
                      stroke="#F1F5F9"
                      strokeWidth={1}
                    />
                    <text
                      x={padL - 8}
                      y={y}
                      textAnchor="end"
                      dominantBaseline="middle"
                      className="fill-slate-400 text-[10px] font-mono tabular-nums"
                    >
                      {tick}%
                    </text>
                  </g>
                );
              })}

              {weekLabels.map((lbl, idx) => {
                const x = padL + (innerW * idx) / Math.max(1, weekLabels.length - 1);
                return (
                  <g key={lbl}>
                    <line
                      x1={x}
                      y1={padT}
                      x2={x}
                      y2={padT + innerH}
                      stroke={hoveredWeekIdx === idx ? '#CBD5E1' : 'transparent'}
                      strokeDasharray="3 3"
                    />
                    <text
                      x={x}
                      y={height - 10}
                      textAnchor="middle"
                      className="fill-slate-500 text-[11px]"
                    >
                      {lbl}
                    </text>
                  </g>
                );
              })}

              {topTrends.map((trend, tIdx) => {
                const color = TREND_COLORS[tIdx % TREND_COLORS.length];
                const pts = trend.weeklySeries.map((val, wIdx) => {
                  const x = padL + (innerW * wIdx) / Math.max(1, trend.weeklySeries.length - 1);
                  const y = padT + innerH - (Math.min(100, val) / yMax) * innerH;
                  return { x, y, val };
                });
                const d = pts
                  .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                  .join(' ');

                return (
                  <g key={trend.topic}>
                    <path
                      d={d}
                      fill="none"
                      stroke={color}
                      strokeWidth={2.25}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {pts.map((p, wIdx) => (
                      <circle
                        key={`${trend.topic}-${wIdx}`}
                        cx={p.x}
                        cy={p.y}
                        r={hoveredWeekIdx === wIdx ? 4.5 : 3}
                        fill={color}
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                    ))}
                  </g>
                );
              })}

              {weekLabels.map((lbl, idx) => {
                const x = padL + (innerW * idx) / Math.max(1, weekLabels.length - 1);
                return (
                  <rect
                    key={`hit-${lbl}`}
                    x={x - 32}
                    y={padT}
                    width={64}
                    height={innerH}
                    fill="transparent"
                    onMouseEnter={() => setHoveredWeekIdx(idx)}
                    onMouseLeave={() => setHoveredWeekIdx(null)}
                  />
                );
              })}
            </svg>
          </div>

          <div className="flex flex-col divide-y divide-slate-100">
            {topTrends.map((trend, idx) => {
              const color = TREND_COLORS[idx % TREND_COLORS.length];
              const displayedPct =
                hoveredWeekIdx !== null
                  ? trend.weeklySeries[hoveredWeekIdx] ?? trend.currentProbabilityPct
                  : trend.currentProbabilityPct;
              return (
                <div
                  key={trend.topic}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <span className="text-slate-700 font-medium truncate">{trend.topic}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                    <span className="text-slate-900 font-semibold">{displayedPct}%</span>
                    <span
                      className={
                        trend.growthDeltaPct >= 0 ? 'text-teal-700' : 'text-rose-600'
                      }
                    >
                      {trend.growthDeltaPct >= 0
                        ? `+${trend.growthDeltaPct}%`
                        : `${trend.growthDeltaPct}%`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
});

interface SignalMatrixProps {
  signalMatrix: Array<{
    category: TopicCategory;
    repost: number;
    dm_share: number;
    save: number;
    replay: number;
    comment: number;
    like: number;
    totalWeighted: number;
    probabilityPct: number;
  }>;
}

export const SignalBreakdownChart = memo(function SignalBreakdownChart({
  signalMatrix,
}: SignalMatrixProps) {
  const [hoveredCat, setHoveredCat] = useState<TopicCategory | null>(null);

  const legend = [
    { key: 'repost', label: 'Repost', color: '#312E81' },
    { key: 'dm_share', label: 'Partilha DM', color: '#4F46E5' },
    { key: 'save', label: 'Guardado', color: '#0D9488' },
    { key: 'replay', label: 'Replay', color: '#D97706' },
    { key: 'comment', label: 'Comentário', color: '#64748B' },
    { key: 'like', label: 'Gosto', color: '#CBD5E1' },
  ] as const;

  const maxCount = Math.max(
    1,
    ...signalMatrix.map(
      (row) =>
        (row.repost ?? 0) +
        row.dm_share +
        row.save +
        row.replay +
        row.comment +
        row.like
    )
  );

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Profundidade de Sinais por Tema
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Reposts (4.2×), Partilhas DM (3.8×) e Comentários (2.9×) têm maior peso determinístico
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          {legend.map((item) => (
            <span key={item.key} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-xs"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              {item.label}
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-3.5">
        {signalMatrix.map((row) => {
          const total =
            (row.repost ?? 0) +
            row.dm_share +
            row.save +
            row.replay +
            row.comment +
            row.like;
          const isHovered = hoveredCat === row.category;

          return (
            <div
              key={row.category}
              onMouseEnter={() => setHoveredCat(row.category)}
              onMouseLeave={() => setHoveredCat(null)}
              className="flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-800">{row.category}</span>
                <span className="font-mono tabular-nums text-slate-500">
                  {total} sinais
                  <span aria-hidden="true" className="mx-1.5">
                    ·
                  </span>
                  <strong className="text-slate-900">{row.probabilityPct}%</strong>
                </span>
              </div>

              <div className="w-full h-3.5 bg-slate-100 rounded-sm overflow-hidden flex">
                {total > 0 &&
                  legend.map((seg) => {
                    const count = row[seg.key] ?? 0;
                    if (count === 0) return null;
                    const widthPct = (count / maxCount) * 100;
                    return (
                      <div
                        key={seg.key}
                        style={{ width: `${widthPct}%`, backgroundColor: seg.color }}
                        title={`${seg.label}: ${count}`}
                        className="h-full transition-opacity duration-150"
                      />
                    );
                  })}
              </div>

              {isHovered && total > 0 && (
                <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                  Reposts: {row.repost ?? 0} · DM: {row.dm_share} · Guardados: {row.save} · Replays:{' '}
                  {row.replay} · Comentários: {row.comment} · Gostos: {row.like}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});

interface HeatmapProps {
  cells: HeatmapCell[];
}

export const ActivityHeatmapChart = memo(function ActivityHeatmapChart({ cells }: HeatmapProps) {
  const [selectedCell, setSelectedCell] = useState<HeatmapCell | null>(null);

  const days = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const buckets = ['00h', '04h', '08h', '12h', '16h', '20h'];

  function cellBg(intensityPct: number, count: number): string {
    if (count === 0) return 'bg-slate-100 text-slate-400';
    if (intensityPct >= 75) return 'bg-indigo-600 text-white';
    if (intensityPct >= 50) return 'bg-indigo-400 text-white';
    if (intensityPct >= 25) return 'bg-indigo-200 text-indigo-950';
    return 'bg-indigo-100 text-indigo-900';
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Janela Horária de Atividade
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Picos noturnos e de fim de semana indicam pesquisa ativa e planeamento
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-600">
          {selectedCell
            ? `${selectedCell.dayLabel} ${selectedCell.bucketLabel}: ${selectedCell.count} sinais`
            : 'Selecione uma célula'}
        </span>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[360px]">
          <div className="grid grid-cols-7 gap-1.5 mb-2 pl-10">
            {buckets.map((b) => (
              <div
                key={b}
                className="text-[11px] font-mono tabular-nums text-slate-400 text-center"
              >
                {b}
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-1.5">
            {days.map((day, dIdx) => {
              const rowCells = cells.filter((c) => c.dayIndex === dIdx);
              return (
                <div key={day} className="grid grid-cols-7 gap-1.5 items-center">
                  <span className="text-xs font-medium text-slate-600">{day}</span>
                  {rowCells.map((cell) => (
                    <button
                      key={`${cell.dayIndex}-${cell.bucketIndex}`}
                      type="button"
                      onMouseEnter={() => setSelectedCell(cell)}
                      onFocus={() => setSelectedCell(cell)}
                      onClick={() => setSelectedCell(cell)}
                      aria-label={`${cell.dayLabel} ${cell.bucketLabel}: ${cell.count} interações`}
                      className={`h-7 rounded-sm text-[11px] font-mono tabular-nums font-medium transition-fast hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-indigo-600 ${cellBg(
                        cell.intensityPct,
                        cell.count
                      )}`}
                    >
                      {cell.count > 0 ? cell.count : ''}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
        <span>Menor densidade</span>
        <div className="flex items-center gap-1">
          <span className="w-3.5 h-3.5 rounded-xs bg-slate-100 border border-slate-200" />
          <span className="w-3.5 h-3.5 rounded-xs bg-indigo-100" />
          <span className="w-3.5 h-3.5 rounded-xs bg-indigo-200" />
          <span className="w-3.5 h-3.5 rounded-xs bg-indigo-400" />
          <span className="w-3.5 h-3.5 rounded-xs bg-indigo-600" />
        </div>
        <span>Pico de intenção</span>
      </div>
    </div>
  );
});
