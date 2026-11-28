import { useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type { FriendComputedAnalysis, ReelInteraction } from '../types/analytics';
import { SIGNAL_LABELS_PT } from '../utils/analyticsEngine';

interface FriendsViewProps {
  friendAnalyses: FriendComputedAnalysis[];
  interactions: ReelInteraction[];
  selectedFriendId: string;
  onSelectFriendId: (id: string) => void;
  onRunAiAnalysis: (friendId: string) => Promise<void>;
  analyzingFriendId: string | null;
  analysisError: string | null;
}

export function FriendsView({
  friendAnalyses,
  interactions,
  selectedFriendId,
  onSelectFriendId,
  onRunAiAnalysis,
  analyzingFriendId,
  analysisError,
}: FriendsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredList = friendAnalyses.filter((f) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      f.friend.name.toLowerCase().includes(q) ||
      f.friend.handle.toLowerCase().includes(q) ||
      f.thoughts[0]?.label.toLowerCase().includes(q)
    );
  });

  const active =
    friendAnalyses.find((f) => f.friend.id === selectedFriendId) ??
    filteredList[0] ??
    friendAnalyses[0];

  const friendReels = active
    ? interactions
        .filter((i) => i.friendId === active.friend.id)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    : [];

  const isLoadingAi = active ? analyzingFriendId === active.friend.id : false;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Searchable Roster */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <label htmlFor="friend-search" className="sr-only">
            Pesquisar amigo
          </label>
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="friend-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pesquisar amigo ou @handle..."
              className="w-full h-9 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
          {filteredList.length === 0 ? (
            <p className="p-6 text-sm text-slate-500 text-center">
              Nenhum perfil encontrado para "{searchQuery}".
            </p>
          ) : (
            filteredList.map((entry) => {
              const isSelected = active?.friend.id === entry.friend.id;
              const topThought = entry.thoughts[0];
              return (
                <button
                  key={entry.friend.id}
                  type="button"
                  onClick={() => onSelectFriendId(entry.friend.id)}
                  className={`w-full text-left p-4 flex items-center justify-between gap-3 transition-colors ${
                    isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={entry.friend.avatarUrl}
                      alt={entry.friend.name}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover bg-slate-100 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {entry.friend.name}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {entry.friend.handle}
                        <span aria-hidden="true" className="mx-1">
                          ·
                        </span>
                        {entry.totalInteractions} sinais
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono tabular-nums text-sm font-semibold text-indigo-600">
                      {topThought ? `${topThought.probabilityPct}%` : '—'}
                    </span>
                    <p className="text-[11px] text-slate-400">
                      {entry.analysisSource === 'gemini_ai' ? 'IA profunda' : 'Estatístico'}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Column: Detailed Dossier */}
      <div className="lg:col-span-8 flex flex-col gap-6">
        {!active ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Selecione um amigo para visualizar a análise comportamental.
          </div>
        ) : (
          <>
            {/* Profile Header & AI Action */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <img
                    src={active.friend.avatarUrl}
                    alt={active.friend.name}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-full object-cover bg-slate-100 shrink-0"
                  />
                  <div>
                    <h2 className="text-xl font-semibold text-slate-900">
                      {active.friend.name}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {active.friend.handle}
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      {active.friend.relationshipLabel}
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      {active.analysisSource === 'gemini_ai'
                        ? 'Análise aprofundada por IA'
                        : 'Modelo probabilístico estatístico'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isLoadingAi || active.totalInteractions === 0}
                  onClick={() => onRunAiAnalysis(active.friend.id)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoadingAi ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {isLoadingAi ? 'A analisar com IA...' : 'Gerar Análise Profunda (IA)'}
                </button>
              </div>

              {analysisError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
                >
                  {analysisError}
                </div>
              )}

              {active.executiveSummary && (
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-700 leading-relaxed">
                  {active.executiveSummary}
                </div>
              )}

              {/* Compact Metric Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100">
                <div>
                  <p className="text-[11px] text-slate-500">Interações analisadas</p>
                  <p className="text-lg font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                    {active.totalInteractions}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Retenção média em Reels</p>
                  <p className="text-lg font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                    {active.avgWatchCompletionPct}%
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Sinal dominante</p>
                  <p className="text-sm font-semibold text-slate-900 mt-1">
                    {SIGNAL_LABELS_PT[active.topSignalType]}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Ritmo semanal</p>
                  <p
                    className={`text-lg font-mono tabular-nums font-semibold mt-0.5 ${
                      active.engagementVelocityDeltaPct >= 0 ? 'text-teal-700' : 'text-rose-600'
                    }`}
                  >
                    {active.engagementVelocityDeltaPct >= 0
                      ? `+${active.engagementVelocityDeltaPct}%`
                      : `${active.engagementVelocityDeltaPct}%`}
                  </p>
                </div>
              </div>
            </div>

            {/* Loading Skeleton or Probabilistic Hypotheses */}
            {isLoadingAi ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
                <div className="h-5 w-48 bg-slate-100 rounded animate-pulse" />
                <div className="h-14 w-full bg-slate-100 rounded animate-pulse" />
                <div className="h-14 w-full bg-slate-100 rounded animate-pulse" />
                <div className="h-14 w-full bg-slate-100 rounded animate-pulse" />
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Thoughts */}
                <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      O que provavelmente está a pensar
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Estimativa cognitiva atual em percentagem
                    </p>
                  </div>
                  <div className="flex flex-col divide-y divide-slate-100">
                    {active.thoughts.length === 0 ? (
                      <p className="text-sm text-slate-500 py-4">Sem dados no período.</p>
                    ) : (
                      active.thoughts.map((t) => (
                        <div key={t.id} className="py-3 first:pt-0 last:pb-0 flex flex-col gap-1.5">
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-sm font-medium text-slate-900">{t.label}</p>
                            <span className="font-mono tabular-nums text-sm font-semibold text-indigo-600 shrink-0">
                              {t.probabilityPct}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-indigo-600 rounded-full"
                              style={{ width: `${t.probabilityPct}%` }}
                            />
                          </div>
                          <p className="text-xs text-slate-500">{t.rationale}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Plans */}
                <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      Planos prováveis (30–90 dias)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Ponderado por partilhas DM e Reels guardados
                    </p>
                  </div>
                  <div className="flex flex-col divide-y divide-slate-100">
                    {active.plans.length === 0 ? (
                      <p className="text-sm text-slate-500 py-4">Sem dados no período.</p>
                    ) : (
                      active.plans.map((p) => (
                        <div key={p.id} className="py-3 first:pt-0 last:pb-0 flex flex-col gap-1.5">
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-sm font-medium text-slate-900">{p.label}</p>
                            <span className="font-mono tabular-nums text-sm font-semibold text-teal-700 shrink-0">
                              {p.probabilityPct}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-teal-600 rounded-full"
                              style={{ width: `${p.probabilityPct}%` }}
                            />
                          </div>
                          <p className="text-xs text-slate-500">{p.rationale}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Emerging Interests + Signal Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
                <h3 className="text-base font-semibold text-slate-900">
                  Interesses Emergentes
                </h3>
                <div className="flex flex-col divide-y divide-slate-100">
                  {active.emergingInterests.slice(0, 4).map((item) => (
                    <div
                      key={item.topic}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-sm"
                    >
                      <span className="text-slate-700 font-medium">{item.topic}</span>
                      <div className="flex items-center gap-3 font-mono tabular-nums">
                        <span className="font-semibold text-slate-900">
                          {item.currentProbabilityPct}%
                        </span>
                        <span
                          className={`text-xs ${
                            item.growthDeltaPct >= 0 ? 'text-teal-700' : 'text-rose-600'
                          }`}
                        >
                          {item.growthDeltaPct >= 0
                            ? `+${item.growthDeltaPct}%`
                            : `${item.growthDeltaPct}%`}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
                <h3 className="text-base font-semibold text-slate-900">
                  Distribuição de Interações
                </h3>
                <div className="flex flex-col gap-2.5">
                  {(
                    ['dm_share', 'save', 'replay', 'comment', 'like'] as const
                  ).map((sig) => {
                    const count = active.signalBreakdown[sig] ?? 0;
                    const pct =
                      active.totalInteractions > 0
                        ? Math.round((count / active.totalInteractions) * 100)
                        : 0;
                    return (
                      <div key={sig} className="flex items-center gap-3 text-xs">
                        <span className="w-24 text-slate-600 shrink-0">
                          {SIGNAL_LABELS_PT[sig]}
                        </span>
                        <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-slate-700 rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="w-16 text-right font-mono tabular-nums text-slate-700">
                          {count} ({pct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Supporting Reels Log */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100">
                <h3 className="text-base font-semibold text-slate-900">
                  Reels Recentes que Sustentam a Análise
                </h3>
              </div>
              <div className="divide-y divide-slate-100">
                {friendReels.slice(0, 6).map((r) => (
                  <div
                    key={r.id}
                    className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900">{r.reelTitle}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {r.creatorHandle}
                        <span aria-hidden="true" className="mx-1.5">
                          ·
                        </span>
                        {r.category}
                        {r.commentText ? (
                          <>
                            <span aria-hidden="true" className="mx-1.5">
                              ·
                            </span>
                            Comentário: "{r.commentText}"
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="text-right font-mono tabular-nums text-xs text-slate-600 shrink-0">
                      <span className="font-semibold text-slate-900">
                        {SIGNAL_LABELS_PT[r.interactionType]}
                      </span>
                      <span aria-hidden="true" className="mx-1.5 text-slate-300">
                        ·
                      </span>
                      <span>{r.watchCompletionPct}% visto</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
