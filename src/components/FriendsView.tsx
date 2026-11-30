import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Layers,
  Loader2,
  MapPin,
  Music,
  Play,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  FriendComputedAnalysis,
  ReelInteraction,
} from '../types/analytics.ts';
import {
  ALL_CATEGORIES,
  formatFriendExecutiveBrief,
  SIGNAL_LABELS_PT,
} from '../utils/analyticsEngine.ts';
import { TopicRadarChart } from './Charts.tsx';

interface FriendsViewProps {
  friendAnalyses: FriendComputedAnalysis[];
  selectedFriendId: string;
  onSelectFriend: (friendId: string) => void;
  allInteractions: ReelInteraction[];
  onRunGeminiAnalysis: (friendId: string, personalNote?: string) => Promise<void>;
  analyzingFriendId: string | null;
  aiError: string | null;
  personalNotesByFriendId: Record<string, string>;
  onUpdatePersonalNote: (friendId: string, note: string) => void;
  onScrapeAccountOnDemand?: (username: string) => Promise<void>;
  scrapingUsername?: string | null;
}

export const FriendsView: React.FC<FriendsViewProps> = ({
  friendAnalyses,
  selectedFriendId,
  onSelectFriend,
  allInteractions,
  onRunGeminiAnalysis,
  analyzingFriendId,
  aiError,
  personalNotesByFriendId,
  onUpdatePersonalNote,
  onScrapeAccountOnDemand,
  scrapingUsername,
}) => {
  const [comparisonFriendId, setComparisonFriendId] = useState<string>('none');
  const [copiedBrief, setCopiedBrief] = useState(false);

  if (friendAnalyses.length === 0) {
    return (
      <div className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-10 text-center space-y-3">
        <Users className="w-8 h-8 text-amber-400 mx-auto" />
        <h2 className="text-lg font-bold text-slate-100">
          Nenhum Dossier de Conta Disponível
        </h2>
        <p className="text-sm text-slate-400 max-w-lg mx-auto">
          Ligue a sua sessão do Instagram ou utilize o Scraper Minucioso de Conta na aba
          "Fontes de Dados &amp; Recolha" para inspecionar perfis, biografias, Reels,
          republicações e comentários.
        </p>
      </div>
    );
  }

  const currentAnalysis =
    friendAnalyses.find((f) => f.friend.id === selectedFriendId) ??
    friendAnalyses[0];

  const comparisonAnalysis =
    comparisonFriendId !== 'none'
      ? friendAnalyses.find((f) => f.friend.id === comparisonFriendId)
      : undefined;

  const friendInteractions = allInteractions
    .filter((i) => i.friendId === currentAnalysis.friend.id)
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

  const personalNote = personalNotesByFriendId[currentAnalysis.friend.id] ?? '';
  const isAnalyzing = analyzingFriendId === currentAnalysis.friend.id;
  const dossier = currentAnalysis.friend.dossier;
  const telemetry = currentAnalysis.accountTelemetry;

  // Compute shared affinity score if comparing with another friend
  let sharedAffinityPct: number | null = null;
  if (comparisonAnalysis) {
    let overlapSum = 0;
    for (const cat of ALL_CATEGORIES) {
      const p1 =
        currentAnalysis.topicProbabilities.find((t) => t.category === cat)
          ?.probabilityPct ?? 0;
      const p2 =
        comparisonAnalysis.topicProbabilities.find((t) => t.category === cat)
          ?.probabilityPct ?? 0;
      overlapSum += Math.min(p1, p2);
    }
    sharedAffinityPct = Math.min(99, Math.round(overlapSum));
  }

  const handleCopyBrief = async () => {
    const text = formatFriendExecutiveBrief(currentAnalysis, personalNote);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const cleanUsername = currentAnalysis.friend.handle.replace(/^@+/, '');
  const isScrapingThis = scrapingUsername === cleanUsername;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Account Selector Roster */}
      <aside className="lg:col-span-3 space-y-3">
        <div className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-3.5">
          <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400 mb-2">
            CONTAS MONITORIZADAS ({friendAnalyses.length})
          </div>
          <div className="space-y-1.5 max-h-[640px] overflow-y-auto pr-1">
            {friendAnalyses.map((item) => {
              const active = item.friend.id === currentAnalysis.friend.id;
              const d = item.friend.dossier;
              return (
                <button
                  key={item.friend.id}
                  type="button"
                  onClick={() => onSelectFriend(item.friend.id)}
                  className={`w-full text-left p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                    active
                      ? 'bg-[#161D2E] border-amber-500/50 text-slate-50'
                      : 'bg-[#111622]/70 border-white/[0.05] text-slate-300 hover:bg-[#131926]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={item.friend.avatarUrl}
                      alt={item.friend.name}
                      className="w-9 h-9 rounded-full object-cover border border-white/[0.12] shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-bold truncate">
                          {item.friend.name}
                        </span>
                        {d?.isVerified && (
                          <span className="text-[10px] text-amber-400">✓</span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-slate-400 truncate">
                        {item.friend.handle}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono-tabular">
                    <div className="text-xs font-bold text-amber-400">
                      {item.thoughts[0]?.probabilityPct ?? 0}%
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {item.totalInteractions} sin.
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Right Column: Meticulous Account Intelligence Dossier */}
      <div className="lg:col-span-9 space-y-6">
        {/* Account Scraper Header Card */}
        <section className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-6 space-y-5">
          <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4">
            <div className="flex items-start gap-4">
              <img
                src={currentAnalysis.friend.avatarUrl}
                alt={currentAnalysis.friend.name}
                className="w-16 h-16 rounded-full object-cover border-2 border-amber-500/50 shrink-0"
              />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-slate-50 tracking-tight">
                    {currentAnalysis.friend.name}
                  </h2>
                  <span className="text-sm font-mono-tabular text-amber-400">
                    {currentAnalysis.friend.handle}
                  </span>
                  {dossier?.isVerified && (
                    <span className="text-xs font-mono-tabular text-amber-300">
                      · Verificado ✓
                    </span>
                  )}
                  {dossier?.isBusinessAccount && (
                    <span className="text-xs font-mono-tabular text-indigo-300">
                      · Conta Profissional
                    </span>
                  )}
                </div>

                <div className="text-xs font-mono-tabular text-slate-400">
                  {currentAnalysis.friend.relationshipLabel}
                  {dossier?.pk ? ` · ID: ${dossier.pk}` : ''}
                  {currentAnalysis.analysisSource === 'gemini_ai'
                    ? ' · Motor: Gemini 2.5 Pro + Estatístico'
                    : ' · Motor: Bayesiano & Account-Scraper'}
                </div>

                {dossier?.biography && (
                  <p className="text-sm text-slate-200 pt-1 max-w-2xl leading-relaxed">
                    {dossier.biography}
                  </p>
                )}

                {dossier?.externalUrl && (
                  <div className="pt-1 flex items-center gap-1.5 text-xs text-amber-400 font-mono-tabular">
                    <Globe className="w-3.5 h-3.5" />
                    <a
                      href={dossier.externalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:underline truncate max-w-md"
                    >
                      {dossier.externalUrl}
                    </a>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {onScrapeAccountOnDemand && (
                <button
                  type="button"
                  disabled={Boolean(isScrapingThis)}
                  onClick={() => onScrapeAccountOnDemand(cleanUsername)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 border border-white/[0.1] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {isScrapingThis ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                  ) : (
                    <UserCheck className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  Extrair Dossier Live
                </button>
              )}

              <button
                type="button"
                onClick={handleCopyBrief}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 border border-white/[0.1] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedBrief ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                )}
                {copiedBrief ? 'Dossier Copiado' : 'Copiar Dossier'}
              </button>

              <button
                type="button"
                disabled={isAnalyzing || friendInteractions.length === 0}
                onClick={() =>
                  onRunGeminiAnalysis(currentAnalysis.friend.id, personalNote)
                }
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {isAnalyzing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {isAnalyzing ? 'A Processar IA...' : 'Análise Profunda IA'}
              </button>
            </div>
          </div>

          {/* Account-Scraper Granular Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 pt-4 border-t border-white/[0.07]">
            <div className="bg-[#111622] border border-white/[0.05] rounded-lg p-3">
              <div className="text-[10px] font-mono-tabular uppercase text-slate-400">
                Seguidores
              </div>
              <div className="text-base font-bold font-mono-tabular text-slate-100 mt-0.5">
                {dossier?.followersCount !== undefined
                  ? dossier.followersCount.toLocaleString('pt-PT')
                  : '—'}
              </div>
              <div className="text-[10px] font-mono-tabular text-slate-500">
                A seguir:{' '}
                {dossier?.followingCount !== undefined
                  ? dossier.followingCount.toLocaleString('pt-PT')
                  : '—'}
              </div>
            </div>

            <div className="bg-[#111622] border border-white/[0.05] rounded-lg p-3">
              <div className="text-[10px] font-mono-tabular uppercase text-slate-400">
                Publicações / Tx. Eng.
              </div>
              <div className="text-base font-bold font-mono-tabular text-amber-400 mt-0.5">
                {telemetry.avgEngagementRatePct > 0
                  ? `${telemetry.avgEngagementRatePct}%`
                  : dossier?.postsCount !== undefined
                    ? `${dossier.postsCount} posts`
                    : `${currentAnalysis.totalInteractions} sinais`}
              </div>
              <div className="text-[10px] font-mono-tabular text-slate-500">
                Total posts: {dossier?.postsCount ?? currentAnalysis.totalInteractions}
              </div>
            </div>

            <div className="bg-[#111622] border border-white/[0.05] rounded-lg p-3">
              <div className="text-[10px] font-mono-tabular uppercase text-slate-400">
                Plays / Views Reels
              </div>
              <div className="text-base font-bold font-mono-tabular text-slate-100 mt-0.5">
                {telemetry.totalPlaysAnalyzed > 0
                  ? telemetry.totalPlaysAnalyzed.toLocaleString('pt-PT')
                  : `${currentAnalysis.avgWatchCompletionPct}% ret.`}
              </div>
              <div className="text-[10px] font-mono-tabular text-slate-500">
                Retenção média: {currentAnalysis.avgWatchCompletionPct}%
              </div>
            </div>

            <div className="bg-[#111622] border border-white/[0.05] rounded-lg p-3">
              <div className="text-[10px] font-mono-tabular uppercase text-slate-400">
                Likes / Coment. Media
              </div>
              <div className="text-base font-bold font-mono-tabular text-indigo-300 mt-0.5">
                {telemetry.totalLikesAnalyzed > 0 || telemetry.totalCommentsAnalyzed > 0
                  ? `${telemetry.totalLikesAnalyzed.toLocaleString('pt-PT')} / ${telemetry.totalCommentsAnalyzed.toLocaleString('pt-PT')}`
                  : `${currentAnalysis.signalBreakdown.repost}R · ${currentAnalysis.signalBreakdown.comment}C · ${currentAnalysis.signalBreakdown.like}L`}
              </div>
              <div className="text-[10px] font-mono-tabular text-slate-500">
                Volume nos Reels/Posts
              </div>
            </div>

            <div className="bg-[#111622] border border-white/[0.05] rounded-lg p-3">
              <div className="text-[10px] font-mono-tabular uppercase text-slate-400">
                Sinal Dominante
              </div>
              <div className="text-base font-bold text-emerald-400 mt-0.5">
                {SIGNAL_LABELS_PT[currentAnalysis.topSignalType]}
              </div>
              <div className="text-[10px] font-mono-tabular text-slate-500">
                Score: {currentAnalysis.weightedIntentScore} pts
              </div>
            </div>

            <div className="bg-[#111622] border border-white/[0.05] rounded-lg p-3">
              <div className="text-[10px] font-mono-tabular uppercase text-slate-400">
                Velocidade (7d vs 30d)
              </div>
              <div
                className={`text-base font-bold font-mono-tabular mt-0.5 ${
                  currentAnalysis.engagementVelocityDeltaPct >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {currentAnalysis.engagementVelocityDeltaPct >= 0 ? '+' : ''}
                {currentAnalysis.engagementVelocityDeltaPct}%
              </div>
              <div className="text-[10px] font-mono-tabular text-slate-500">
                Ritmo de atividade
              </div>
            </div>
          </div>

          {/* Extracted Telemetry Metadata Strip (Geolocations, Mentions, Audio Tracks, Hashtags — Zero Static Pills) */}
          {(telemetry.detectedLocations.length > 0 ||
            telemetry.detectedMentions.length > 0 ||
            telemetry.topAudioTracks.length > 0 ||
            telemetry.detectedHashtags.length > 0) && (
            <div className="pt-3 border-t border-white/[0.07] grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {telemetry.detectedLocations.length > 0 && (
                <div className="flex items-start gap-2 text-slate-300">
                  <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-slate-500 font-mono-tabular uppercase text-[10px]">
                      Geolocalizações:{' '}
                    </span>
                    <span className="font-medium text-slate-200">
                      {telemetry.detectedLocations.join(' · ')}
                    </span>
                  </div>
                </div>
              )}

              {telemetry.detectedMentions.length > 0 && (
                <div className="flex items-start gap-2 text-slate-300">
                  <Users className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-slate-500 font-mono-tabular uppercase text-[10px]">
                      Rede de Menções / Tags:{' '}
                    </span>
                    <span className="font-mono-tabular text-indigo-300">
                      {telemetry.detectedMentions.join(' · ')}
                    </span>
                  </div>
                </div>
              )}

              {telemetry.topAudioTracks.length > 0 && (
                <div className="flex items-start gap-2 text-slate-300">
                  <Music className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-slate-500 font-mono-tabular uppercase text-[10px]">
                      Áudios Recorrentes:{' '}
                    </span>
                    <span className="text-slate-200">
                      {telemetry.topAudioTracks.join(' · ')}
                    </span>
                  </div>
                </div>
              )}

              {telemetry.detectedHashtags.length > 0 && (
                <div className="flex items-start gap-2 text-slate-300">
                  <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-slate-500 font-mono-tabular uppercase text-[10px]">
                      Hashtags Extraídas:{' '}
                    </span>
                    <span className="font-mono-tabular text-slate-300">
                      {telemetry.detectedHashtags.slice(0, 8).join(' · ')}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Executive Summary & Personal Context Note */}
          {currentAnalysis.executiveSummary && (
            <div className="p-4 rounded-lg bg-[#111622] border border-amber-500/25 space-y-1.5">
              <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400">
                SÍNTESE EXECUTIVA &amp; DEDUÇÃO COMPORTAMENTAL
              </div>
              <p className="text-sm text-slate-200 leading-relaxed">
                {currentAnalysis.executiveSummary}
              </p>
            </div>
          )}

          {aiError && (
            <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
              {aiError}
            </div>
          )}

          <div className="pt-2">
            <label className="block text-[11px] font-mono-tabular uppercase tracking-wider text-slate-400 mb-1.5">
              Contexto Conhecido sobre {currentAnalysis.friend.name} (Alimenta o Motor de Suposições IA)
            </label>
            <input
              type="text"
              value={personalNote}
              onChange={(e) =>
                onUpdatePersonalNote(currentAnalysis.friend.id, e.target.value)
              }
              placeholder="Ex.: Comentou recentemente que quer mudar de apartamento ou viajar no outono..."
              className="w-full bg-[#090B10] border border-white/[0.1] rounded-lg px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-amber-500/60"
            />
          </div>
        </section>

        {/* Thoughts, Plans & Radar Comparison */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-7 space-y-6">
            {/* Thoughts */}
            <section className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-5 space-y-3.5">
              <div className="border-b border-white/[0.07] pb-2.5">
                <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400">
                  HIPÓTESES COGNITIVAS
                </div>
                <h3 className="text-sm font-bold text-slate-100">
                  Pensamentos Mais Prováveis de {currentAnalysis.friend.name}
                </h3>
              </div>

              {currentAnalysis.thoughts.map((t) => (
                <div
                  key={t.id}
                  className="p-3 rounded-lg bg-[#111622] border border-white/[0.06] space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-mono-tabular text-amber-400">
                        {t.category} · Confiança {t.confidencePct}%
                      </div>
                      <div className="text-xs font-semibold text-slate-100">
                        {t.label}
                      </div>
                    </div>
                    <span className="text-base font-bold font-mono-tabular text-amber-400">
                      {t.probabilityPct}%
                    </span>
                  </div>
                  <div className="w-full h-1 bg-white/[0.06] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400"
                      style={{ width: `${t.probabilityPct}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-400">{t.rationale}</p>
                </div>
              ))}
            </section>

            {/* Plans */}
            <section className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-5 space-y-3.5">
              <div className="border-b border-white/[0.07] pb-2.5">
                <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-indigo-400">
                  INTENÇÃO DE AÇÃO (30–90 DIAS)
                </div>
                <h3 className="text-sm font-bold text-slate-100">
                  Planos &amp; Próximos Passos Prováveis
                </h3>
              </div>

              {currentAnalysis.plans.map((p) => (
                <div
                  key={p.id}
                  className="p-3 rounded-lg bg-[#111622] border border-white/[0.06] space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-mono-tabular text-indigo-300">
                        {p.category} · Confiança {p.confidencePct}%
                      </div>
                      <div className="text-xs font-semibold text-slate-100">
                        {p.label}
                      </div>
                    </div>
                    <span className="text-base font-bold font-mono-tabular text-indigo-400">
                      {p.probabilityPct}%
                    </span>
                  </div>
                  <div className="w-full h-1 bg-white/[0.06] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-400"
                      style={{ width: `${p.probabilityPct}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-400">{p.rationale}</p>
                </div>
              ))}
            </section>
          </div>

          {/* Radar & Side-by-Side Affinity Comparator */}
          <div className="xl:col-span-5 space-y-6">
            <section className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-white/[0.07] pb-2.5">
                <div>
                  <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-slate-400">
                    COMPARADOR DE AFINIDADE
                  </div>
                  <h3 className="text-sm font-bold text-slate-100">
                    Sobreposição Vetorial
                  </h3>
                </div>

                {sharedAffinityPct !== null && (
                  <span className="text-xs font-mono-tabular font-bold text-amber-400">
                    {sharedAffinityPct}% afinidade
                  </span>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-mono-tabular uppercase text-slate-400 mb-1">
                  Comparar perfil com:
                </label>
                <select
                  value={comparisonFriendId}
                  onChange={(e) => setComparisonFriendId(e.target.value)}
                  className="w-full bg-[#090B10] border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs text-slate-200"
                >
                  <option value="none">Sem comparação (Apenas {currentAnalysis.friend.name})</option>
                  {friendAnalyses
                    .filter((f) => f.friend.id !== currentAnalysis.friend.id)
                    .map((f) => (
                      <option key={f.friend.id} value={f.friend.id}>
                        {f.friend.name} ({f.friend.handle})
                      </option>
                    ))}
                </select>
              </div>

              <TopicRadarChart
                primaryLabel={currentAnalysis.friend.name}
                primaryScores={currentAnalysis.topicProbabilities}
                comparisonLabel={comparisonAnalysis?.friend.name}
                comparisonScores={comparisonAnalysis?.topicProbabilities}
                allCategories={ALL_CATEGORIES}
              />
            </section>
          </div>
        </div>

        {/* Granular Scraped Posts, Reels & Interactions Table */}
        <section className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
            <div>
              <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400">
                EVIDÊNCIAS GRANULARES (REELS, POSTS, REPUBLICAÇÕES, COMENTÁRIOS E GOSTOS)
              </div>
              <h3 className="text-sm font-bold text-slate-100">
                Registo Minucioso de Conteúdos de {currentAnalysis.friend.name} (
                {friendInteractions.length})
              </h3>
            </div>
          </div>

          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
            {friendInteractions.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-lg bg-[#111622] border border-white/[0.06] hover:border-white/[0.14] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  {/* Inline Unboxed Metadata Line (Zero-Pill Discipline) */}
                  <div className="text-[11px] font-mono-tabular text-slate-400 flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-amber-400 uppercase">
                      {SIGNAL_LABELS_PT[item.interactionType]}
                    </span>
                    <span>·</span>
                    <span className="text-slate-300">{item.category}</span>
                    <span>·</span>
                    <span>
                      {item.mediaType === 'carousel'
                        ? `Carrossel (${item.carouselMediaCount ?? 2} itens)`
                        : item.mediaType === 'post'
                          ? 'Post'
                          : 'Reel'}
                    </span>
                    {item.shortcode && (
                      <>
                        <span>·</span>
                        <span className="text-slate-500">#{item.shortcode}</span>
                      </>
                    )}
                    <span>·</span>
                    <span>Criador: {item.creatorHandle}</span>
                    {item.locationName && (
                      <>
                        <span>·</span>
                        <span className="text-amber-300">Geo: {item.locationName}</span>
                      </>
                    )}
                  </div>

                  <div className="text-xs font-medium text-slate-100 leading-relaxed">
                    {item.reelTitle}
                  </div>

                  {item.commentText && (
                    <div className="text-xs text-indigo-300 italic">
                      Nota / Comentário: "{item.commentText}"
                    </div>
                  )}

                  {/* Metrics sub-line */}
                  <div className="text-[11px] font-mono-tabular text-slate-500 flex flex-wrap items-center gap-3 pt-0.5">
                    {item.playCount !== undefined && (
                      <span className="inline-flex items-center gap-1 text-slate-300">
                        <Play className="w-3 h-3 text-amber-400" />
                        {item.playCount.toLocaleString('pt-PT')} plays
                      </span>
                    )}
                    {item.likesCount !== undefined && (
                      <span>{item.likesCount.toLocaleString('pt-PT')} gostos no post</span>
                    )}
                    {item.commentsCount !== undefined && (
                      <span>{item.commentsCount.toLocaleString('pt-PT')} coment.</span>
                    )}
                    {item.audioTitle && <span>Áudio: {item.audioTitle}</span>}
                    {item.mentions && item.mentions.length > 0 && (
                      <span className="text-indigo-400">
                        Menções: {item.mentions.slice(0, 4).join(', ')}
                      </span>
                    )}
                    <span>
                      Retenção est.: {item.watchCompletionPct}% ({item.durationSeconds}s)
                    </span>
                  </div>
                </div>

                {item.mediaUrl && (
                  <a
                    href={item.mediaUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono-tabular text-slate-300 hover:text-amber-300 bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.08] shrink-0 self-start sm:self-center"
                  >
                    Abrir
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
