import { useState } from 'react';
import {
  Check,
  Copy,
  GitCompareArrows,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  FriendComputedAnalysis,
  InteractionType,
  ReelInteraction,
  TopicCategory,
} from '../types/analytics';
import {
  ALL_CATEGORIES,
  formatFriendExecutiveBrief,
  SIGNAL_LABELS_PT,
} from '../utils/analyticsEngine';

interface FriendsViewProps {
  friendAnalyses: FriendComputedAnalysis[];
  interactions: ReelInteraction[];
  selectedFriendId: string;
  onSelectFriendId: (id: string) => void;
  onRunAiAnalysis: (friendId: string) => Promise<void>;
  analyzingFriendId: string | null;
  analysisError: string | null;
  personalNotes: Record<string, string>;
  onUpdatePersonalNote: (friendId: string, note: string) => void;
  onQuickAddSignal: (item: ReelInteraction) => void;
  onDeleteInteraction: (interactionId: string) => void;
}

export function FriendsView({
  friendAnalyses,
  interactions,
  selectedFriendId,
  onSelectFriendId,
  onRunAiAnalysis,
  analyzingFriendId,
  analysisError,
  personalNotes,
  onUpdatePersonalNote,
  onQuickAddSignal,
  onDeleteInteraction,
}: FriendsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [compareFriendId, setCompareFriendId] = useState<string>('');
  const [copiedBrief, setCopiedBrief] = useState(false);

  // Quick What-If signal state
  const [simCategory, setSimCategory] = useState<TopicCategory>('Viagens & Mudança');
  const [simSignalType, setSimSignalType] = useState<InteractionType>('dm_share');
  const [simTitle, setSimTitle] = useState('');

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

  const comparedFriend =
    compareFriendId && compareFriendId !== active?.friend.id
      ? friendAnalyses.find((f) => f.friend.id === compareFriendId) ?? null
      : null;

  const friendReels = active
    ? interactions
        .filter((i) => i.friendId === active.friend.id)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    : [];

  const isLoadingAi = active ? analyzingFriendId === active.friend.id : false;

  const handleCopyBrief = async () => {
    if (!active) return;
    try {
      const text = formatFriendExecutiveBrief(
        active,
        personalNotes[active.friend.id]
      );
      await navigator.clipboard.writeText(text);
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleTriggerWhatIf = () => {
    if (!active) return;
    const defaultTitles: Record<TopicCategory, string> = {
      'Viagens & Mudança': 'Roteiro e voos diretos para escapadinha internacional',
      'Carreira & Empreendedorismo': 'Estratégia para lançar produto digital independente',
      'Fitness & Bem-Estar': 'Plano de treino híbrido e recuperação muscular',
      'Finanças & Imobiliário': 'Simulação de compra de imóvel e crédito habitação',
      'Gastronomia & Lifestyle': 'Novo espaço gastronómico de autor para jantar',
      'Tecnologia & IA': 'Automação com agentes de IA no fluxo de trabalho',
    };
    const finalTitle = simTitle.trim() || defaultTitles[simCategory];

    onQuickAddSignal({
      id: `sim_${Date.now()}`,
      friendId: active.friend.id,
      friendHandle: active.friend.handle,
      friendName: active.friend.name,
      reelId: `reel_sim_${Date.now()}`,
      reelTitle: finalTitle,
      creatorHandle: '@simulador.reel',
      category: simCategory,
      interactionType: simSignalType,
      watchCompletionPct: simSignalType === 'dm_share' ? 99 : 96,
      replayCount: simSignalType === 'replay' ? 3 : 2,
      timestamp: new Date().toISOString(),
      durationSeconds: 32,
    });
    setSimTitle('');
  };

  // Compute affinity overlap if a comparison friend is active
  const sharedTopCategories =
    active && comparedFriend
      ? ALL_CATEGORIES.map((cat) => {
          const p1 =
            active.topicProbabilities.find((t) => t.category === cat)?.probabilityPct ?? 0;
          const p2 =
            comparedFriend.topicProbabilities.find((t) => t.category === cat)
              ?.probabilityPct ?? 0;
          return { category: cat, p1, p2, minOverlap: Math.min(p1, p2) };
        }).filter((r) => r.p1 > 0 || r.p2 > 0)
      : [];

  const totalOverlapPct = Math.min(
    99,
    sharedTopCategories.reduce((sum, r) => sum + r.minOverlap, 0)
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-view-enter">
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
              className="w-full h-9 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-fast"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-100 max-h-[700px] overflow-y-auto">
          {friendAnalyses.length === 0 ? (
            <p className="p-6 text-sm text-slate-500 text-center">
              Nenhum amigo sincronizado ainda. Ligue a sua sessão do Instagram no browser.
            </p>
          ) : filteredList.length === 0 ? (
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
                  className={`w-full text-left p-4 flex items-center justify-between gap-3 transition-fast ${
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
            {/* Profile Header & Actions */}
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

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyBrief}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-fast whitespace-nowrap shrink-0"
                  >
                    {copiedBrief ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-teal-600" />
                        Resumo Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar Dossier
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isLoadingAi || active.totalInteractions === 0}
                    onClick={() => onRunAiAnalysis(active.friend.id)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-fast whitespace-nowrap shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isLoadingAi ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    {isLoadingAi ? 'A analisar com IA...' : 'Gerar Análise Profunda (IA)'}
                  </button>
                </div>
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

              {/* QoL: Personal Context Note & Profile Comparison Selector */}
              <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-7 flex flex-col gap-1">
                  <label
                    htmlFor="personal-friend-note"
                    className="text-[11px] font-medium text-slate-500"
                  >
                    Nota pessoal / Contexto sobre {active.friend.name} (guardado automaticamente)
                  </label>
                  <input
                    id="personal-friend-note"
                    type="text"
                    value={personalNotes[active.friend.id] ?? ''}
                    onChange={(e) =>
                      onUpdatePersonalNote(active.friend.id, e.target.value)
                    }
                    placeholder="Ex.: Perguntar pelo plano de viagem ou projeto no próximo café..."
                    className="h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-fast"
                  />
                </div>

                <div className="md:col-span-5 flex flex-col gap-1">
                  <label
                    htmlFor="compare-friend-select"
                    className="text-[11px] font-medium text-slate-500 inline-flex items-center gap-1"
                  >
                    <GitCompareArrows className="w-3 h-3" aria-hidden="true" />
                    Comparar afinidade com outro amigo
                  </label>
                  <select
                    id="compare-friend-select"
                    value={compareFriendId}
                    onChange={(e) => setCompareFriendId(e.target.value)}
                    className="h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-fast"
                  >
                    <option value="">Sem comparação ativa</option>
                    {friendAnalyses
                      .filter((f) => f.friend.id !== active.friend.id)
                      .map((f) => (
                        <option key={f.friend.id} value={f.friend.id}>
                          Comparar com {f.friend.name} ({f.friend.handle})
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Side-by-Side Comparison Panel (when active) */}
            {comparedFriend && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4 animate-view-enter">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      Comparação de Afinidade: {active.friend.name} vs. {comparedFriend.friend.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Sobreposição temática estimada para planos conjuntos (viagens, projetos ou
                      eventos)
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-slate-500">Índice de Sintonia</span>
                    <p className="text-lg font-mono tabular-nums font-semibold text-indigo-600">
                      {totalOverlapPct}%
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  {sharedTopCategories.map((row) => (
                    <div key={row.category} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono tabular-nums text-indigo-600 font-semibold">
                          {active.friend.name.split(' ')[0]}: {row.p1}%
                        </span>
                        <span className="font-medium text-slate-700">{row.category}</span>
                        <span className="font-mono tabular-nums text-teal-700 font-semibold">
                          {comparedFriend.friend.name.split(' ')[0]}: {row.p2}%
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 h-2">
                        <div className="bg-slate-100 rounded-l-full overflow-hidden flex justify-end">
                          <div
                            className="h-full bg-indigo-600 rounded-l-full"
                            style={{ width: `${row.p1}%` }}
                          />
                        </div>
                        <div className="bg-slate-100 rounded-r-full overflow-hidden">
                          <div
                            className="h-full bg-teal-600 rounded-r-full"
                            style={{ width: `${row.p2}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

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
                              className="h-full bg-indigo-600 rounded-full origin-left transition-transform duration-200"
                              style={{ transform: `scaleX(${t.probabilityPct / 100})` }}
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
                              className="h-full bg-teal-600 rounded-full origin-left transition-transform duration-200"
                              style={{ transform: `scaleX(${p.probabilityPct / 100})` }}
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

            {/* Quick What-If Signal Simulator inside Dossier */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Simulador Rápido de Sinal para {active.friend.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Registe uma partilha de Reel por DM ou guardado que acabou de receber deste amigo
                  para ver o impacto imediato nas probabilidades
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                <div className="sm:col-span-4">
                  <label htmlFor="sim-title" className="sr-only">
                    Título do Reel
                  </label>
                  <input
                    id="sim-title"
                    type="text"
                    value={simTitle}
                    onChange={(e) => setSimTitle(e.target.value)}
                    placeholder="Título ou nota do Reel (opcional)..."
                    className="w-full h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label htmlFor="sim-category" className="sr-only">
                    Categoria do sinal
                  </label>
                  <select
                    id="sim-category"
                    value={simCategory}
                    onChange={(e) => setSimCategory(e.target.value as TopicCategory)}
                    className="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    {ALL_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="sim-signal-type" className="sr-only">
                    Tipo de interação
                  </label>
                  <select
                    id="sim-signal-type"
                    value={simSignalType}
                    onChange={(e) => setSimSignalType(e.target.value as InteractionType)}
                    className="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    <option value="repost">Repost</option>
                    <option value="dm_share">Partilha DM</option>
                    <option value="save">Guardado</option>
                    <option value="replay">Replay</option>
                    <option value="comment">Comentário</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={handleTriggerWhatIf}
                    className="w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-fast whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Simular
                  </button>
                </div>
              </div>
            </div>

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
                    ['repost', 'dm_share', 'save', 'replay', 'comment', 'like'] as const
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
                            className="h-full bg-slate-700 rounded-full origin-left transition-transform duration-200"
                            style={{ transform: `scaleX(${pct / 100})` }}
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
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">
                  Reels Recentes que Sustentam a Análise ({friendReels.length})
                </h3>
              </div>
              <div className="divide-y divide-slate-100">
                {friendReels.slice(0, 8).map((r) => (
                  <div
                    key={r.id}
                    className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm hover:bg-slate-50/70 transition-fast"
                  >
                    <div className="min-w-0 flex-1">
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
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right font-mono tabular-nums text-xs text-slate-600">
                        <span className="font-semibold text-slate-900">
                          {SIGNAL_LABELS_PT[r.interactionType]}
                        </span>
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">
                          ·
                        </span>
                        <span>{r.watchCompletionPct}% visto</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteInteraction(r.id)}
                        aria-label={`Remover sinal ${r.reelTitle}`}
                        title="Remover este sinal"
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 transition-fast"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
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
