import React, { useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  FriendProfile,
  InteractionType,
  ReelInteraction,
  TopicCategory,
} from '../types/analytics.ts';
import {
  ALL_CATEGORIES,
  ALL_SIGNAL_TYPES,
  exportInteractionsToCsv,
  SIGNAL_LABELS_PT,
  SIGNAL_WEIGHTS,
} from '../utils/analyticsEngine.ts';

interface SignalsViewProps {
  interactions: ReelInteraction[];
  friends: FriendProfile[];
  onAddInteraction: (item: Omit<ReelInteraction, 'id'>) => void;
  onDeleteInteraction?: (id: string) => void;
}

export const SignalsView: React.FC<SignalsViewProps> = ({
  interactions,
  friends,
  onAddInteraction,
  onDeleteInteraction,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<TopicCategory | 'all'>('all');
  const [signalFilter, setSignalFilter] = useState<InteractionType | 'all'>('all');
  const [friendFilter, setFriendFilter] = useState<string>('all');
  const [showManualForm, setShowManualForm] = useState(false);

  // Manual signal registration state
  const [newFriendHandle, setNewFriendHandle] = useState(
    friends[0]?.handle ?? '@conta.instagram'
  );
  const [newFriendName, setNewFriendName] = useState(friends[0]?.name ?? '');
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<TopicCategory>('Viagens & Mudança');
  const [newSignalType, setNewSignalType] = useState<InteractionType>('repost');
  const [newComment, setNewComment] = useState('');
  const [newLocation, setNewLocation] = useState('');

  const filteredInteractions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return interactions
      .filter((item) => {
        if (categoryFilter !== 'all' && item.category !== categoryFilter) {
          return false;
        }
        if (signalFilter !== 'all' && item.interactionType !== signalFilter) {
          return false;
        }
        if (friendFilter !== 'all' && item.friendId !== friendFilter) {
          return false;
        }
        if (q) {
          const hay = `${item.friendName} ${item.friendHandle} ${item.reelTitle} ${
            item.commentText ?? ''
          } ${item.creatorHandle} ${item.locationName ?? ''} ${(
            item.hashtags ?? []
          ).join(' ')} ${(item.mentions ?? []).join(' ')}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  }, [interactions, searchQuery, categoryFilter, signalFilter, friendFilter]);

  const handleExportCsv = () => {
    const csv = exportInteractionsToCsv(filteredInteractions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `signalgram-telemetria-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newFriendHandle.trim()) return;
    const cleanHandle = newFriendHandle.trim().startsWith('@')
      ? newFriendHandle.trim()
      : `@${newFriendHandle.trim()}`;
    const matchedFriend = friends.find(
      (f) => f.handle.toLowerCase() === cleanHandle.toLowerCase()
    );
    const friendId =
      matchedFriend?.id ??
      `friend_${cleanHandle.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase()}`;

    onAddInteraction({
      friendId,
      friendHandle: cleanHandle,
      friendName:
        newFriendName.trim() ||
        matchedFriend?.name ||
        cleanHandle.replace(/^@/, ''),
      reelId: `manual_${Date.now()}`,
      reelTitle: newTitle.trim(),
      creatorHandle: '@instagram',
      category: newCategory,
      interactionType: newSignalType,
      watchCompletionPct: newSignalType === 'repost' ? 99 : 92,
      replayCount: newSignalType === 'repost' ? 3 : 2,
      commentText: newComment.trim() || undefined,
      locationName: newLocation.trim() || undefined,
      timestamp: new Date().toISOString(),
      durationSeconds: 30,
      collectorSource: 'manual',
    });

    setNewTitle('');
    setNewComment('');
    setNewLocation('');
    setShowManualForm(false);
  };

  return (
    <div className="space-y-6">
      {/* Top Action & Filter Bar */}
      <div className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400">
              LIVRO-RAZÃO DE SINAIS &amp; METADADOS EXTRAÍDOS
            </div>
            <h2 className="text-lg font-bold text-slate-100">
              Registo Completo de Reels, Publicações, Republicações, Comentários e Gostos (
              {filteredInteractions.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowManualForm((v) => !v)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 border border-white/[0.1] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              {showManualForm ? 'Fechar Registo Manual' : 'Registar Sinal Observado'}
            </button>

            <button
              type="button"
              disabled={filteredInteractions.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar Telemetria CSV
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-white/[0.07]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pesquisar legenda, @menção, #hashtag, local..."
              className="w-full bg-[#090B10] border border-white/[0.1] rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
            />
          </div>

          <select
            value={friendFilter}
            onChange={(e) => setFriendFilter(e.target.value)}
            className="bg-[#090B10] border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="all">Todas as Contas ({friends.length})</option>
            {friends.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} ({f.handle})
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as TopicCategory | 'all')
            }
            className="bg-[#090B10] border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="all">Todos os Domínios Temáticos</option>
            {ALL_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={signalFilter}
            onChange={(e) =>
              setSignalFilter(e.target.value as InteractionType | 'all')
            }
            className="bg-[#090B10] border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="all">Todos os Tipos de Sinal</option>
            {ALL_SIGNAL_TYPES.map((s) => (
              <option key={s} value={s}>
                {SIGNAL_LABELS_PT[s]} (Peso {SIGNAL_WEIGHTS[s]}x)
              </option>
            ))}
          </select>
        </div>

        {/* Manual Observation Entry Drawer */}
        {showManualForm && (
          <form
            onSubmit={handleManualSubmit}
            className="pt-4 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-[#111622] p-4 rounded-lg"
          >
            <div>
              <label className="block text-[10px] font-mono-tabular uppercase text-slate-400 mb-1">
                @Username da Conta
              </label>
              <input
                type="text"
                required
                value={newFriendHandle}
                onChange={(e) => setNewFriendHandle(e.target.value)}
                placeholder="@ines.martins"
                className="w-full bg-[#090B10] border border-white/[0.1] rounded px-3 py-1.5 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono-tabular uppercase text-slate-400 mb-1">
                Nome da Pessoa
              </label>
              <input
                type="text"
                value={newFriendName}
                onChange={(e) => setNewFriendName(e.target.value)}
                placeholder="Inês Martins"
                className="w-full bg-[#090B10] border border-white/[0.1] rounded px-3 py-1.5 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono-tabular uppercase text-slate-400 mb-1">
                Tipo de Interação
              </label>
              <select
                value={newSignalType}
                onChange={(e) => setNewSignalType(e.target.value as InteractionType)}
                className="w-full bg-[#090B10] border border-white/[0.1] rounded px-3 py-1.5 text-xs text-slate-100"
              >
                {ALL_SIGNAL_TYPES.map((s) => (
                  <option key={s} value={s}>
                    {SIGNAL_LABELS_PT[s]} ({SIGNAL_WEIGHTS[s]}x)
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-mono-tabular uppercase text-slate-400 mb-1">
                Legenda / Descrição do Reel ou Publicação
              </label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ex.: Roteiro de 14 dias em Quioto e Tóquio com orçamento detalhado #japao"
                className="w-full bg-[#090B10] border border-white/[0.1] rounded px-3 py-1.5 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono-tabular uppercase text-slate-400 mb-1">
                Domínio Temático
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as TopicCategory)}
                className="w-full bg-[#090B10] border border-white/[0.1] rounded px-3 py-1.5 text-xs text-slate-100"
              >
                {ALL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-mono-tabular uppercase text-slate-400 mb-1">
                Comentário / Nota Verbal (Opcional)
              </label>
              <input
                type="text"
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Ex.: Temos mesmo de marcar isto para outubro!"
                className="w-full bg-[#090B10] border border-white/[0.1] rounded px-3 py-1.5 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono-tabular uppercase text-slate-400 mb-1">
                Geolocalização (Opcional)
              </label>
              <input
                type="text"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                placeholder="Ex.: Kyoto, Japan"
                className="w-full bg-[#090B10] border border-white/[0.1] rounded px-3 py-1.5 text-xs text-slate-100"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                className="w-full py-2 px-4 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer whitespace-nowrap"
              >
                Adicionar ao Motor Probabilístico
              </button>
            </div>
          </form>
        )}
      </div>

      {/* High-Density Tabular Signal Ledger (Zero Static Pills) */}
      <div className="bg-[#0E121A] border border-white/[0.08] rounded-xl overflow-hidden">
        {filteredInteractions.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            Nenhum sinal corresponde aos critérios de filtragem atuais.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[880px]">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#111622] text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">Conta</th>
                  <th className="py-3 px-3">Sinal &amp; Peso</th>
                  <th className="py-3 px-3">Reel / Publicação &amp; Metadados</th>
                  <th className="py-3 px-3">Domínio</th>
                  <th className="py-3 px-3 text-right">Telemetria Media</th>
                  <th className="py-3 px-4 text-right">Data / Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-xs">
                {filteredInteractions.map((item) => {
                  const weight = SIGNAL_WEIGHTS[item.interactionType] ?? 1.0;
                  const dateFormatted = new Date(item.timestamp).toLocaleDateString(
                    'pt-PT',
                    {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    }
                  );

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-white/[0.025] transition-colors"
                    >
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div className="font-semibold text-slate-100">
                          {item.friendName}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-amber-400/90">
                          {item.friendHandle}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top whitespace-nowrap font-mono-tabular">
                        <div className="font-bold text-slate-200">
                          {SIGNAL_LABELS_PT[item.interactionType]}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Peso {weight.toFixed(1)}x ·{' '}
                          {item.mediaType === 'carousel'
                            ? 'Carrossel'
                            : item.mediaType === 'post'
                              ? 'Post'
                              : 'Reel'}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top max-w-md">
                        <div className="text-slate-100 font-medium leading-snug">
                          {item.reelTitle}
                        </div>
                        {item.commentText && (
                          <div className="text-indigo-300 text-[11px] italic mt-1">
                            "{item.commentText}"
                          </div>
                        )}
                        <div className="text-[11px] font-mono-tabular text-slate-500 mt-1 flex flex-wrap items-center gap-1.5">
                          <span>Criador: {item.creatorHandle}</span>
                          {item.shortcode && (
                            <>
                              <span>·</span>
                              <span>#{item.shortcode}</span>
                            </>
                          )}
                          {item.locationName && (
                            <>
                              <span>·</span>
                              <span className="text-amber-300">
                                Local: {item.locationName}
                              </span>
                            </>
                          )}
                          {item.audioTitle && (
                            <>
                              <span>·</span>
                              <span>Áudio: {item.audioTitle}</span>
                            </>
                          )}
                          {item.mentions && item.mentions.length > 0 && (
                            <>
                              <span>·</span>
                              <span className="text-indigo-400">
                                {item.mentions.slice(0, 3).join(' ')}
                              </span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top whitespace-nowrap text-slate-300">
                        {item.category}
                      </td>

                      <td className="py-3 px-3 align-top text-right whitespace-nowrap font-mono-tabular">
                        <div className="text-slate-200">
                          {item.playCount !== undefined
                            ? `${item.playCount.toLocaleString('pt-PT')} plays`
                            : `${item.watchCompletionPct}% retenção`}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.likesCount !== undefined
                            ? `${item.likesCount.toLocaleString('pt-PT')} likes`
                            : `${item.durationSeconds}s`}{' '}
                          {item.commentsCount !== undefined
                            ? `· ${item.commentsCount} com.`
                            : ''}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top text-right whitespace-nowrap font-mono-tabular">
                        <div className="text-slate-400 text-[11px]">
                          {dateFormatted}
                        </div>
                        <div className="mt-1 flex items-center justify-end gap-2">
                          {item.mediaUrl && (
                            <a
                              href={item.mediaUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="Abrir no Instagram"
                              className="text-slate-400 hover:text-amber-400 transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {onDeleteInteraction && (
                            <button
                              type="button"
                              onClick={() => onDeleteInteraction(item.id)}
                              title="Remover sinal"
                              className="text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
