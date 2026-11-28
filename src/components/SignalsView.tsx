import { useState, type FormEvent } from 'react';
import { Download, Plus, Search, Trash2 } from 'lucide-react';
import type {
  FriendProfile,
  InteractionType,
  ReelInteraction,
  TopicCategory,
} from '../types/analytics';
import { ALL_CATEGORIES, ALL_SIGNAL_TYPES, SIGNAL_LABELS_PT } from '../utils/analyticsEngine';
import { inferCategory } from '../utils/instagramParser';

interface SignalsViewProps {
  interactions: ReelInteraction[];
  friends: FriendProfile[];
  onAddInteraction: (interaction: ReelInteraction) => void;
  onDeleteInteraction: (id: string) => void;
  onExportCsv: (items: ReelInteraction[]) => void;
}

export function SignalsView({
  interactions,
  friends,
  onAddInteraction,
  onDeleteInteraction,
  onExportCsv,
}: SignalsViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<TopicCategory | 'all'>('all');
  const [signalFilter, setSignalFilter] = useState<InteractionType | 'all'>('all');
  const [visibleCount, setVisibleCount] = useState(25);

  const [friendId, setFriendId] = useState(friends[0]?.id ?? '');
  const [reelTitle, setReelTitle] = useState('');
  const [category, setCategory] = useState<TopicCategory>('Viagens & Mudança');
  const [categoryManuallySet, setCategoryManuallySet] = useState(false);
  const [interactionType, setInteractionType] = useState<InteractionType>('save');
  const [watchPct, setWatchPct] = useState('95');
  const [commentText, setCommentText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const activeFriendId = friends.some((f) => f.id === friendId)
    ? friendId
    : friends[0]?.id ?? '';

  const handleTitleChange = (val: string) => {
    setReelTitle(val);
    if (!categoryManuallySet && val.trim().length >= 4) {
      setCategory(inferCategory(val));
    }
  };

  const filtered = interactions
    .filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (signalFilter !== 'all' && item.interactionType !== signalFilter) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        item.reelTitle.toLowerCase().includes(q) ||
        item.friendName.toLowerCase().includes(q) ||
        item.friendHandle.toLowerCase().includes(q) ||
        (item.commentText?.toLowerCase().includes(q) ?? false)
      );
    })
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const visibleItems = filtered.slice(0, visibleCount);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const targetFriend = friends.find((f) => f.id === activeFriendId);
    if (!targetFriend) {
      setFormError('Sincronize primeiro os seus amigos ligando a sessão do Instagram no browser.');
      return;
    }
    if (reelTitle.trim().length < 4) {
      setFormError('Indique o tema ou título do Reel (mínimo 4 caracteres).');
      return;
    }
    const parsedWatch = Number(watchPct);
    if (!Number.isFinite(parsedWatch) || parsedWatch < 1 || parsedWatch > 100) {
      setFormError('A percentagem de visualização deve estar entre 1% e 100%.');
      return;
    }

    const newItem: ReelInteraction = {
      id: `manual_${Date.now()}`,
      friendId: targetFriend.id,
      friendHandle: targetFriend.handle,
      friendName: targetFriend.name,
      reelId: `reel_manual_${Date.now()}`,
      reelTitle: reelTitle.trim(),
      creatorHandle: '@instagram.reel',
      category,
      interactionType,
      watchCompletionPct: Math.round(parsedWatch),
      replayCount: interactionType === 'replay' ? 3 : 1,
      commentText: commentText.trim() || undefined,
      timestamp: new Date().toISOString(),
      durationSeconds: 32,
    };

    onAddInteraction(newItem);
    setReelTitle('');
    setCommentText('');
    setCategoryManuallySet(false);
    setFormSuccess(`Interação registada para ${targetFriend.name}. Probabilidades recalculadas.`);
  };

  return (
    <div className="flex flex-col gap-6 animate-view-enter">
      {/* Add New Signal Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Registar Nova Interação de Reel
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            A categoria temática é detetada automaticamente à medida que escreve o título do Reel
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="new-friend" className="text-xs font-medium text-slate-700">
              Amigo
            </label>
            <select
              id="new-friend"
              value={activeFriendId}
              onChange={(e) => setFriendId(e.target.value)}
              className="h-9 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-fast"
            >
              {friends.length === 0 ? (
                <option value="">Sem amigos sincronizados</option>
              ) : (
                friends.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex flex-col gap-1 lg:col-span-2">
            <label htmlFor="new-reel-title" className="text-xs font-medium text-slate-700">
              Tema / Título do Reel
            </label>
            <input
              id="new-reel-title"
              type="text"
              value={reelTitle}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="Ex.: Simulação de empréstimo para casa própria"
              className="h-9 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-fast"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="new-category" className="text-xs font-medium text-slate-700">
              Categoria {reelTitle.length >= 4 && !categoryManuallySet ? '(Auto)' : ''}
            </label>
            <select
              id="new-category"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as TopicCategory);
                setCategoryManuallySet(true);
              }}
              className="h-9 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-fast"
            >
              {ALL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="new-signal" className="text-xs font-medium text-slate-700">
              Tipo de Sinal
            </label>
            <select
              id="new-signal"
              value={interactionType}
              onChange={(e) => setInteractionType(e.target.value as InteractionType)}
              className="h-9 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-fast"
            >
              {ALL_SIGNAL_TYPES.map((s) => (
                <option key={s} value={s}>
                  {SIGNAL_LABELS_PT[s]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
          <div className="flex flex-col gap-1">
            <label htmlFor="new-watch" className="text-xs font-medium text-slate-700">
              Retenção (%)
            </label>
            <input
              id="new-watch"
              type="number"
              min={1}
              max={100}
              value={watchPct}
              onChange={(e) => setWatchPct(e.target.value)}
              className="h-9 px-3 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-fast"
            />
          </div>

          <div className="flex flex-col gap-1 sm:col-span-2">
            <label htmlFor="new-comment" className="text-xs font-medium text-slate-700">
              Comentário opcional
            </label>
            <input
              id="new-comment"
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Ex.: Temos mesmo de experimentar este sítio"
              className="h-9 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-fast"
            />
          </div>

          <button
            type="submit"
            className="h-9 px-4 inline-flex items-center justify-center gap-2 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-fast whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Adicionar Sinal
          </button>
        </div>

        {formError && (
          <p
            role="alert"
            className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
          >
            {formError}
          </p>
        )}
        {formSuccess && (
          <p className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
            {formSuccess}
          </p>
        )}
      </form>

      {/* Signals Log Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Pesquisar registos de Reels"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar título, comentário ou amigo..."
              className="w-full h-9 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-fast"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <label htmlFor="table-sig-filter" className="text-xs text-slate-500">
                Sinal:
              </label>
              <select
                id="table-sig-filter"
                value={signalFilter}
                onChange={(e) => setSignalFilter(e.target.value as InteractionType | 'all')}
                className="h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                <option value="all">Todos</option>
                {ALL_SIGNAL_TYPES.map((s) => (
                  <option key={s} value={s}>
                    {SIGNAL_LABELS_PT[s]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="table-cat-filter" className="text-xs text-slate-500">
                Tema:
              </label>
              <select
                id="table-cat-filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as TopicCategory | 'all')}
                className="h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                <option value="all">Todas as categorias</option>
                {ALL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => onExportCsv(filtered)}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-fast whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              CSV ({filtered.length})
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-medium text-slate-500 bg-slate-50/70">
                <th className="py-3 px-6">Amigo</th>
                <th className="py-3 px-4">Reel Analisado</th>
                <th className="py-3 px-4">Categoria</th>
                <th className="py-3 px-4">Sinal</th>
                <th className="py-3 px-4 text-right">Retenção</th>
                <th className="py-3 px-4 text-right">Data</th>
                <th className="py-3 px-6 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {visibleItems.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70 transition-fast">
                  <td className="py-3 px-6">
                    <p className="font-medium text-slate-900">{item.friendName}</p>
                    <p className="text-xs text-slate-500">{item.friendHandle}</p>
                  </td>
                  <td className="py-3 px-4 max-w-sm">
                    <p className="text-slate-800 truncate">{item.reelTitle}</p>
                    {item.commentText && (
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        "{item.commentText}"
                      </p>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                    {item.category}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-slate-900 whitespace-nowrap">
                    {SIGNAL_LABELS_PT[item.interactionType]}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                    {item.watchCompletionPct}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                    {new Date(item.timestamp).toLocaleDateString('pt-PT', {
                      day: '2-digit',
                      month: 'short',
                    })}
                  </td>
                  <td className="py-3 px-6 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteInteraction(item.id)}
                      aria-label={`Remover interação ${item.reelTitle}`}
                      title="Remover registo"
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 transition-fast"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filtered.length > visibleCount && (
          <div className="p-3 border-t border-slate-100 text-center bg-slate-50/50">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 25)}
              className="px-4 py-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800"
            >
              Mostrar mais ({filtered.length - visibleCount} restantes)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
