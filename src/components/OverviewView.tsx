import { useState } from 'react';
import { ArrowUpDown, Download } from 'lucide-react';
import type {
  AnalyticsFilter,
  CircleDashboardAnalytics,
  FriendProfile,
  InteractionType,
  TimeframeDays,
} from '../types/analytics';
import { ALL_SIGNAL_TYPES, SIGNAL_LABELS_PT } from '../utils/analyticsEngine';
import {
  ActivityHeatmapChart,
  EmergingInterestsLineChart,
  ProbabilityRadarAndHypotheses,
  SignalBreakdownChart,
} from './Charts';

interface OverviewViewProps {
  analytics: CircleDashboardAnalytics;
  friends: FriendProfile[];
  filter: AnalyticsFilter;
  onFilterChange: (next: AnalyticsFilter) => void;
  onSelectFriend: (friendId: string) => void;
  onOpenConnect: () => void;
  onExportCsv: () => void;
}

type SortField = 'intent' | 'thoughtProb' | 'planProb' | 'retention';

export function OverviewView({
  analytics,
  friends,
  filter,
  onFilterChange,
  onSelectFriend,
  onOpenConnect,
  onExportCsv,
}: OverviewViewProps) {
  const timeframes: TimeframeDays[] = [7, 30, 90];
  const [sortField, setSortField] = useState<SortField>('intent');
  const [sortDesc, setSortDesc] = useState(true);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDesc((prev) => !prev);
    } else {
      setSortField(field);
      setSortDesc(true);
    }
  };

  const sortedFriends = [...analytics.friendAnalyses].sort((a, b) => {
    const mult = sortDesc ? 1 : -1;
    if (sortField === 'thoughtProb') {
      return ((b.thoughts[0]?.probabilityPct ?? 0) - (a.thoughts[0]?.probabilityPct ?? 0)) * mult;
    }
    if (sortField === 'planProb') {
      return ((b.plans[0]?.probabilityPct ?? 0) - (a.plans[0]?.probabilityPct ?? 0)) * mult;
    }
    if (sortField === 'retention') {
      return (b.avgWatchCompletionPct - a.avgWatchCompletionPct) * mult;
    }
    return (b.weightedIntentScore - a.weightedIntentScore) * mult;
  });

  return (
    <div className="flex flex-col gap-6 animate-view-enter">
      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="filter-friend" className="text-[11px] font-medium text-slate-500">
              Amigo monitorizado
            </label>
            <select
              id="filter-friend"
              value={filter.friendId}
              onChange={(e) => onFilterChange({ ...filter, friendId: e.target.value })}
              className="h-9 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-fast"
            >
              <option value="all">Todos os amigos ({friends.length})</option>
              {friends.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.handle})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="filter-signal" className="text-[11px] font-medium text-slate-500">
              Tipo de interação
            </label>
            <select
              id="filter-signal"
              value={filter.signalType}
              onChange={(e) =>
                onFilterChange({
                  ...filter,
                  signalType: e.target.value as InteractionType | 'all',
                })
              }
              className="h-9 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-fast"
            >
              <option value="all">Todos os sinais</option>
              {ALL_SIGNAL_TYPES.map((sig) => (
                <option key={sig} value={sig}>
                  {SIGNAL_LABELS_PT[sig]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-slate-500">Janela temporal</span>
            <div
              role="group"
              aria-label="Selecionar janela temporal"
              className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
            >
              {timeframes.map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => onFilterChange({ ...filter, timeframeDays: days })}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-fast whitespace-nowrap shrink-0 ${
                    filter.timeframeDays === days
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {days} dias
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onExportCsv}
            title="Exportar interações filtradas em formato CSV"
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-fast whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Exportar CSV
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Amigos com Sinais Ativos</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-2">
            {analytics.totalFriendsAnalyzed}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            De {friends.length} perfis no círculo
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Interações em Reels</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-2">
            {analytics.totalInteractions}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Últimos {filter.timeframeDays} dias analisados
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Probabilidade Média de Plano</p>
          <p className="text-2xl font-semibold text-indigo-600 font-mono tabular-nums mt-2">
            {analytics.avgPlanIntentPct}%
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Baseada em partilhas DM e guardados
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Interesse Emergente Líder</p>
          {analytics.totalInteractions === 0 ? (
            <>
              <p className="text-sm font-semibold text-slate-400 mt-2 leading-snug">
                Aguardando sessão
              </p>
              <p className="text-xs font-mono tabular-nums text-slate-400 mt-1.5">
                0% prob. · 0% crescimento
              </p>
            </>
          ) : (
            <>
              <p
                className="text-sm font-semibold text-slate-900 mt-2 leading-snug"
                title={analytics.topEmergingTopic.topic}
              >
                {analytics.topEmergingTopic.topic}
              </p>
              <p className="text-xs font-mono tabular-nums text-teal-700 mt-1.5">
                {analytics.topEmergingTopic.probabilityPct}% prob.
                <span aria-hidden="true" className="mx-1.5 text-slate-300">
                  ·
                </span>
                {analytics.topEmergingTopic.growthDeltaPct >= 0
                  ? `+${analytics.topEmergingTopic.growthDeltaPct}%`
                  : `${analytics.topEmergingTopic.growthDeltaPct}%`}{' '}
                crescimento
              </p>
            </>
          )}
        </div>
      </div>

      {/* Empty state: either no Instagram session connected yet, or active filters match 0 items */}
      {friends.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center flex flex-col items-center gap-4">
          <div className="max-w-lg flex flex-col gap-2">
            <h2 className="text-lg font-semibold text-slate-900">
              Ligue a sua sessão do Instagram no browser para iniciar a análise real
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Esta aplicação não apresenta dados de teste nem perfis fictícios. Conecte a sessão do
              Instagram onde já iniciou sessão no seu navegador para ler automaticamente os Reels,
              comentários, gostos e partilhas por DM dos seus amigos e calcular suposições
              probabilísticas baseadas no que sabe sobre cada pessoa.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-1">
            <button
              type="button"
              onClick={onOpenConnect}
              className="px-5 py-2.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-fast"
            >
              Ligar Sessão do Instagram no Browser
            </button>
          </div>
        </div>
      ) : analytics.totalInteractions === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center flex flex-col items-center gap-3">
          <p className="text-base font-semibold text-slate-900">
            Nenhuma interação encontrada para os filtros selecionados
          </p>
          <p className="text-sm text-slate-500 max-w-md">
            Alargue a janela temporal para 30 ou 90 dias, limpe o filtro de sinal ou sincronize
            novos registos da sua sessão do Instagram.
          </p>
          <div className="flex items-center gap-3 mt-2">
            <button
              type="button"
              onClick={() =>
                onFilterChange({ timeframeDays: 90, friendId: 'all', signalType: 'all' })
              }
              className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-fast"
            >
              Repor filtros
            </button>
            <button
              type="button"
              onClick={onOpenConnect}
              className="px-4 py-2 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-fast"
            >
              Sincronizar Sessão Instagram
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Focal Visual Anchor: Radar + Hypotheses (7 cols) & Emerging Trends (5 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 flex flex-col">
              <ProbabilityRadarAndHypotheses
                signalMatrix={analytics.signalMatrix}
                thoughts={analytics.circleThoughts}
                plans={analytics.circlePlans}
              />
            </div>
            <div className="lg:col-span-5 flex flex-col">
              <EmergingInterestsLineChart
                trends={analytics.emergingInterests}
                weekLabels={analytics.weekLabels}
              />
            </div>
          </div>

          {/* Secondary Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            <SignalBreakdownChart signalMatrix={analytics.signalMatrix} />
            <ActivityHeatmapChart cells={analytics.hourlyHeatmap} />
          </div>

          {/* Friend Quick Probability Ranking Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Resumo Probabilístico por Amigo
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Clique nos cabeçalhos numéricos para ordenar ou selecione um perfil para análise
                  detalhada
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-3 px-6">
                      <button
                        type="button"
                        onClick={() => handleSort('intent')}
                        className="inline-flex items-center gap-1 hover:text-slate-900"
                      >
                        Amigo
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3 px-4">Pensamento Mais Provável</th>
                    <th className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('thoughtProb')}
                        className="inline-flex items-center justify-end gap-1 hover:text-slate-900 ml-auto"
                      >
                        Prob. Pensamento
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('planProb')}
                        className="inline-flex items-center justify-end gap-1 hover:text-slate-900 ml-auto"
                      >
                        Prob. Plano
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('retention')}
                        className="inline-flex items-center justify-end gap-1 hover:text-slate-900 ml-auto"
                      >
                        Retenção Média
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3 px-6 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {sortedFriends.map((item) => {
                    const topThought = item.thoughts[0];
                    const topPlan = item.plans[0];
                    return (
                      <tr
                        key={item.friend.id}
                        className="hover:bg-slate-50/80 transition-fast"
                      >
                        <td className="py-3 px-6">
                          <div className="flex items-center gap-3">
                            <img
                              src={item.friend.avatarUrl}
                              alt={item.friend.name}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover bg-slate-100 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate">
                                {item.friend.name}
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                {item.friend.handle}
                                <span aria-hidden="true" className="mx-1.5">
                                  ·
                                </span>
                                {item.totalInteractions} sinais
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <p className="text-slate-700 truncate">
                            {topThought?.label ?? 'Sem sinais neste período'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-indigo-600">
                          {topThought ? `${topThought.probabilityPct}%` : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-teal-700">
                          {topPlan ? `${topPlan.probabilityPct}%` : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {item.totalInteractions > 0 ? `${item.avgWatchCompletionPct}%` : '—'}
                        </td>
                        <td className="py-3 px-6 text-right">
                          <button
                            type="button"
                            onClick={() => onSelectFriend(item.friend.id)}
                            className="text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
                          >
                            Ver perfil
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
