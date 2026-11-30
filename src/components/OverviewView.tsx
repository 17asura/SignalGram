import React from 'react';
import {
  Activity,
  ArrowUpRight,
  Compass,
  Link2,
  Radar,
  Radio,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  AnalyticsFilter,
  CircleDashboardAnalytics,
  FriendProfile,
  InstagramAccountStatus,
  TimeframeDays,
} from '../types/analytics.ts';
import {
  ALL_CATEGORIES,
  ALL_SIGNAL_TYPES,
  SIGNAL_LABELS_PT,
} from '../utils/analyticsEngine.ts';
import {
  ActivityHeatmap,
  EmergingTrajectoryChart,
  TopicRadarChart,
} from './Charts.tsx';

interface OverviewViewProps {
  analytics: CircleDashboardAnalytics;
  friends: FriendProfile[];
  filter: AnalyticsFilter;
  onFilterChange: (next: AnalyticsFilter) => void;
  onSelectFriendDossier: (friendId: string) => void;
  onOpenConnect: () => void;
  onOpenCollectors?: () => void;
  instagramStatus: InstagramAccountStatus | null;
}

const TIMEFRAMES: Array<{ days: TimeframeDays; label: string }> = [
  { days: 7, label: '7D' },
  { days: 30, label: '30D' },
  { days: 90, label: '90D' },
];

export const OverviewView: React.FC<OverviewViewProps> = ({
  analytics,
  friends,
  filter,
  onFilterChange,
  onSelectFriendDossier,
  onOpenConnect,
  onOpenCollectors,
  instagramStatus,
}) => {
  const radarScores = ALL_CATEGORIES.map((category) => {
    const row = analytics.signalMatrix.find((r) => r.category === category);
    return {
      category,
      probabilityPct: row?.probabilityPct ?? 0,
    };
  });

  if (analytics.totalInteractions === 0 && friends.length === 0) {
    return (
      <div className="space-y-6">
        <div className="relative overflow-hidden bg-[#0E121A] border border-white/[0.08] rounded-xl p-7 sm:p-10 shadow-2xl">
          <div className="max-w-3xl space-y-5">
            <div className="text-[11px] font-mono-tabular uppercase tracking-[0.18em] text-amber-400">
              MOTOR DE INTELIGÊNCIA COMPORTAMENTAL · ARQUITETURA ACCOUNT-SCRAPER
            </div>

            <h2 className="text-2xl sm:text-3xl font-bold text-slate-50 tracking-tight leading-tight">
              Inspecione Dossiers de Conta, Republicações, Comentários e Gostos Reais
            </h2>

            <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
              O SignalGram opera exclusivamente com telemetria real da sua sessão do Instagram.
              Recolhe metadados completos de perfil (biografia, categoria profissional, rácio de
              seguidores, geolocalizações e rede de menções) e analisa Republicações (Reposts),
              Comentários e Gostos em Reels e Publicações — com exclusão integral de Stories.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenConnect}
                className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-lg text-sm font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Link2 className="w-4 h-4" />
                {instagramStatus?.connected
                  ? 'Sincronizar Sessão do Browser'
                  : 'Ligar Sessão Instagram'}
              </button>

              {onOpenCollectors && (
                <button
                  type="button"
                  onClick={onOpenCollectors}
                  className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-lg text-sm font-semibold bg-white/[0.04] text-slate-100 border border-white/[0.1] hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Radio className="w-4 h-4 text-amber-400" />
                  Abrir Scraper Minucioso de Conta &amp; Coletores
                </button>
              )}
            </div>

            <div className="pt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-white/[0.08]">
              <div className="bg-[#111622] border border-white/[0.06] rounded-lg p-4">
                <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-amber-400 mb-1">
                  01 · Dossier de Conta
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Extração minuciosa ao estilo <span className="text-slate-200 font-mono-tabular">instagram-account-scraper</span>: biografia, seguidores, categoria, website, verificados e taxa de engagement.
                </p>
              </div>
              <div className="bg-[#111622] border border-white/[0.06] rounded-lg p-4">
                <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-indigo-400 mb-1">
                  02 · Telemetria de Reels &amp; Posts
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Shortcodes, playCount, likesCount, commentsCount, duração de vídeo, faixas de áudio, geolocalizações e utilizadores identificados.
                </p>
              </div>
              <div className="bg-[#111622] border border-white/[0.06] rounded-lg p-4">
                <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-emerald-400 mb-1">
                  03 · Previsão Probabilística
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Ponderação determinística de Republicações (4.2x) e Comentários (2.9x) face a Gostos (1.0x) para prever pensamentos e planos a 30–90 dias.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Control & Filter Bar */}
      <div className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="text-[10px] font-mono-tabular uppercase tracking-[0.16em] text-amber-400">
            TELEMETRIA AGREGADA DO CÍRCULO
          </div>
          <h2 className="text-lg font-bold text-slate-100 tracking-tight">
            Matriz Probabilística de Pensamentos, Planos e Vetores Emergentes
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Timeframe Selector */}
          <div
            className="inline-flex rounded-lg bg-[#090B10] p-1 border border-white/[0.08]"
            role="group"
            aria-label="Janela temporal"
          >
            {TIMEFRAMES.map((tf) => {
              const active = filter.timeframeDays === tf.days;
              return (
                <button
                  key={tf.days}
                  type="button"
                  onClick={() =>
                    onFilterChange({ ...filter, timeframeDays: tf.days })
                  }
                  className={`px-3 py-1 text-xs font-mono-tabular font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tf.label}
                </button>
              );
            })}
          </div>

          {/* Friend Filter */}
          <select
            aria-label="Filtrar por conta"
            value={filter.friendId}
            onChange={(e) =>
              onFilterChange({ ...filter, friendId: e.target.value })
            }
            className="bg-[#090B10] border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs font-medium text-slate-200 focus:outline-none focus:border-amber-500/60"
          >
            <option value="all">Todas as contas ({friends.length})</option>
            {friends.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} ({f.handle})
              </option>
            ))}
          </select>

          {/* Signal Filter */}
          <select
            aria-label="Filtrar por tipo de sinal"
            value={filter.signalType}
            onChange={(e) =>
              onFilterChange({
                ...filter,
                signalType: e.target.value as AnalyticsFilter['signalType'],
              })
            }
            className="bg-[#090B10] border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs font-medium text-slate-200 focus:outline-none focus:border-amber-500/60"
          >
            <option value="all">Todos os sinais (Repost, Comentário, Gosto...)</option>
            {ALL_SIGNAL_TYPES.map((sig) => (
              <option key={sig} value={sig}>
                Apenas {SIGNAL_LABELS_PT[sig]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Telemetry Strip (4 cards, max 3 data points per card) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span className=" uppercase tracking-wider font-mono-tabular text-[11px]">
              Dossiers Ativos
            </span>
            <Users className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-slate-50 font-mono-tabular">
            {analytics.totalFriendsAnalyzed}
            <span className="text-sm font-normal text-slate-500">
              {' '}
              / {friends.length}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Contas com telemetria na janela {filter.timeframeDays}D
          </div>
        </div>

        <div className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span className="uppercase tracking-wider font-mono-tabular text-[11px]">
              Sinais Ingeridos
            </span>
            <Activity className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-2xl font-bold text-slate-50 font-mono-tabular">
            {analytics.totalInteractions}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Reels, publicações, reposts e comentários
          </div>
        </div>

        <div className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span className="uppercase tracking-wider font-mono-tabular text-[11px]">
              Prob. Média de Plano
            </span>
            <Compass className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-amber-400 font-mono-tabular">
            {analytics.avgPlanIntentPct}%
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Intenção prática estimada a 30–90 dias
          </div>
        </div>

        <div className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span className="uppercase tracking-wider font-mono-tabular text-[11px]">
              Vetor em Aceleração
            </span>
            <TrendingUp className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-base font-bold text-slate-100 truncate">
            {analytics.topEmergingTopic.topic}
          </div>
          <div className="mt-1 text-xs font-mono-tabular text-emerald-400">
            {analytics.topEmergingTopic.probabilityPct}% prob. ·{' '}
            {analytics.topEmergingTopic.growthDeltaPct >= 0 ? '+' : ''}
            {analytics.topEmergingTopic.growthDeltaPct}% (4 sem.)
          </div>
        </div>
      </div>

      {/* Main Split: Thoughts (Left) & Plans 30-90d (Right) — Zero Static Pills */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Probable Current Thoughts */}
        <section className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/[0.07]">
              <div>
                <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400">
                  VETOR COGNITIVO ATUAL
                </div>
                <h3 className="text-base font-bold text-slate-100">
                  Pensamentos Mais Prováveis (%)
                </h3>
              </div>
              <Sparkles className="w-4 h-4 text-amber-400" />
            </div>

            {analytics.circleThoughts.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                Sem sinais suficientes para o filtro selecionado.
              </p>
            ) : (
              <div className="space-y-4">
                {analytics.circleThoughts.map((h) => (
                  <div
                    key={h.id}
                    className="p-3.5 rounded-lg bg-[#111622] border border-white/[0.06] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-[11px] font-mono-tabular text-amber-400/90">
                          {h.category} · {h.evidenceCount}{' '}
                          {h.evidenceCount === 1 ? 'evidência' : 'evidências'} · Conf.{' '}
                          {h.confidencePct}%
                        </div>
                        <div className="text-sm font-semibold text-slate-100">
                          {h.label}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-lg font-bold font-mono-tabular text-amber-400">
                          {h.probabilityPct}%
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-amber-500 to-amber-300 rounded-full"
                        style={{ width: `${h.probabilityPct}%` }}
                      />
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed">
                      {h.rationale}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Estimated Plans 30-90 Days */}
        <section className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/[0.07]">
              <div>
                <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-indigo-400">
                  PROJEÇÃO DE AÇÃO PRÁTICA (30–90 DIAS)
                </div>
                <h3 className="text-base font-bold text-slate-100">
                  Planos &amp; Decisões Estimadas (%)
                </h3>
              </div>
              <Compass className="w-4 h-4 text-indigo-400" />
            </div>

            {analytics.circlePlans.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                Sem sinais determinísticos suficientes neste período.
              </p>
            ) : (
              <div className="space-y-4">
                {analytics.circlePlans.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-lg bg-[#111622] border border-white/[0.06] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-[11px] font-mono-tabular text-indigo-300">
                          {p.category} · {p.evidenceCount}{' '}
                          {p.evidenceCount === 1 ? 'sinal' : 'sinais'} · Conf.{' '}
                          {p.confidencePct}%
                        </div>
                        <div className="text-sm font-semibold text-slate-100">
                          {p.label}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-lg font-bold font-mono-tabular text-indigo-400">
                          {p.probabilityPct}%
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-indigo-500 to-amber-400 rounded-full"
                        style={{ width: `${p.probabilityPct}%` }}
                      />
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed">
                      {p.rationale}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Vector Radar + 4-Week Emerging Trajectory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-[#0E121A] border border-white/[0.08] rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/[0.07]">
            <div>
              <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-slate-400">
                DISTRIBUIÇÃO MULTIDOMÍNIO
              </div>
              <h3 className="text-base font-bold text-slate-100">
                Radar de Dominância Temática
              </h3>
            </div>
            <Radar className="w-4 h-4 text-amber-400" />
          </div>

          <TopicRadarChart
            primaryLabel="Probabilidade do Círculo"
            primaryScores={radarScores}
            allCategories={ALL_CATEGORIES}
          />
        </section>

        <section className="lg:col-span-7 bg-[#0E121A] border border-white/[0.08] rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/[0.07]">
            <div>
              <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-slate-400">
                ACELERAÇÃO TEMPORAL (4 SEMANAS)
              </div>
              <h3 className="text-base font-bold text-slate-100">
                Trajetória de Interesses Emergentes
              </h3>
            </div>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>

          <EmergingTrajectoryChart
            trends={analytics.emergingInterests}
            weekLabels={analytics.weekLabels}
          />
        </section>
      </div>

      {/* Friend Account Dossiers Summary Strip */}
      <section className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-5">
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/[0.07]">
          <div>
            <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400">
              DOSSIERS INDIVIDUAIS ORDENADOS POR SCORE DE INTENÇÃO
            </div>
            <h3 className="text-base font-bold text-slate-100">
              Perfis Monitorizados &amp; Previsão Principal
            </h3>
          </div>
          <span className="text-xs font-mono-tabular text-slate-400">
            Clique num perfil para abrir o Dossier Minucioso
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {analytics.friendAnalyses.map((fa) => {
            const topThought = fa.thoughts[0];
            const topPlan = fa.plans[0];
            const d = fa.friend.dossier;
            return (
              <div
                key={fa.friend.id}
                onClick={() => onSelectFriendDossier(fa.friend.id)}
                className="group bg-[#111622] hover:bg-[#151C2C] border border-white/[0.07] hover:border-amber-500/40 rounded-xl p-4 transition-all cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={fa.friend.avatarUrl}
                        alt={fa.friend.name}
                        className="w-10 h-10 rounded-full object-cover border border-white/[0.15] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-sm font-bold text-slate-100 truncate group-hover:text-amber-300 transition-colors">
                            {fa.friend.name}
                          </h4>
                          {d?.isVerified && (
                            <span
                              title="Conta Verificada"
                              className="text-[10px] font-mono-tabular text-amber-400"
                            >
                              ✓
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono-tabular text-slate-400 truncate">
                          {fa.friend.handle} · {fa.totalInteractions} sinais
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono-tabular font-bold text-amber-400">
                        {fa.weightedIntentScore} pts
                      </div>
                      <div className="text-[10px] font-mono-tabular text-slate-500">
                        {fa.engagementVelocityDeltaPct >= 0 ? '+' : ''}
                        {fa.engagementVelocityDeltaPct}% vel.
                      </div>
                    </div>
                  </div>

                  {/* Account Scraper Profile Metrics Line (Zero Pills) */}
                  {d && (d.followersCount !== undefined || d.biography) && (
                    <div className="pt-2 border-t border-white/[0.05] text-[11px] text-slate-400 space-y-1">
                      {d.followersCount !== undefined && (
                        <div className="font-mono-tabular text-slate-300">
                          {d.followersCount.toLocaleString('pt-PT')} seguidores ·{' '}
                          {(d.followingCount ?? 0).toLocaleString('pt-PT')} a seguir ·{' '}
                          {d.postsCount ?? 0} posts
                        </div>
                      )}
                      {d.biography && (
                        <p className="text-slate-400 line-clamp-1 italic">
                          "{d.biography}"
                        </p>
                      )}
                    </div>
                  )}

                  {topThought && (
                    <div className="pt-2 border-t border-white/[0.05] space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">Pensamento:</span>
                        <span className="font-mono-tabular font-bold text-amber-400">
                          {topThought.probabilityPct}%
                        </span>
                      </div>
                      <p className="text-xs text-slate-200 font-medium line-clamp-1">
                        {topThought.label}
                      </p>
                    </div>
                  )}

                  {topPlan && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">Plano 30–90d:</span>
                        <span className="font-mono-tabular font-bold text-indigo-400">
                          {topPlan.probabilityPct}%
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 line-clamp-1">
                        {topPlan.label}
                      </p>
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-white/[0.05] flex items-center justify-between text-[11px] font-mono-tabular text-slate-400 group-hover:text-amber-300">
                  <span>
                    Dominante: {SIGNAL_LABELS_PT[fa.topSignalType]} · Retenção{' '}
                    {fa.avgWatchCompletionPct}%
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Weighted Signal Matrix + Hourly Activity Heatmap */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 bg-[#0E121A] border border-white/[0.08] rounded-xl p-5 overflow-x-auto">
          <div className="pb-3 mb-3 border-b border-white/[0.07]">
            <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-slate-400">
              PONDERAÇÃO DETERMINÍSTICA DE SINAIS
            </div>
            <h3 className="text-base font-bold text-slate-100">
              Matriz de Pesos Comportamentais por Categoria
            </h3>
          </div>

          <table className="w-full text-left border-collapse min-w-[540px]">
            <thead>
              <tr className="border-b border-white/[0.08] text-[11px] font-mono-tabular uppercase text-slate-400">
                <th className="py-2.5 pr-3">Domínio</th>
                <th className="py-2.5 px-2 text-right text-amber-400">Repost (4.2x)</th>
                <th className="py-2.5 px-2 text-right">DM (3.8x)</th>
                <th className="py-2.5 px-2 text-right text-indigo-300">Coment. (2.9x)</th>
                <th className="py-2.5 px-2 text-right">Gosto (1.0x)</th>
                <th className="py-2.5 pl-3 text-right">Prob.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-xs">
              {analytics.signalMatrix.map((row) => (
                <tr key={row.category} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 pr-3 font-medium text-slate-200">
                    {row.category}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-tabular text-amber-300 font-semibold">
                    {row.repost}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-tabular text-slate-300">
                    {row.dm_share}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-tabular text-indigo-300 font-semibold">
                    {row.comment}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-tabular text-slate-400">
                    {row.like}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-mono-tabular font-bold text-slate-100">
                    {row.probabilityPct}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="xl:col-span-5 bg-[#0E121A] border border-white/[0.08] rounded-xl p-5">
          <div className="pb-3 mb-3 border-b border-white/[0.07]">
            <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-slate-400">
              RITMO CIRCADIANO DE INTERAÇÃO
            </div>
            <h3 className="text-base font-bold text-slate-100">
              Mapa de Calor Horário (Reels &amp; Posts)
            </h3>
          </div>

          <ActivityHeatmap cells={analytics.hourlyHeatmap} />
        </section>
      </div>
    </div>
  );
};
