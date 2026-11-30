import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Database,
  Download,
  Film,
  Instagram,
  RotateCcw,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { FriendComputedAnalysis, TimeframeDays } from '../types/analytics.ts';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  friendAnalyses: FriendComputedAnalysis[];
  onNavigateTab: (tab: 'overview' | 'friends' | 'signals' | 'collectors') => void;
  onSelectFriend: (friendId: string) => void;
  onRunAiForFriend: (friendId: string) => void;
  onSetTimeframe: (days: TimeframeDays) => void;
  onOpenConnect: () => void;
  onExportCsv: () => void;
  onClearData: () => void;
}

export function CommandPalette({
  isOpen,
  onClose,
  friendAnalyses,
  onNavigateTab,
  onSelectFriend,
  onRunAiForFriend,
  onSetTimeframe,
  onOpenConnect,
  onExportCsv,
  onClearData,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const q = query.trim().toLowerCase();

  const matchingFriends = friendAnalyses.filter(
    (f) =>
      !q ||
      f.friend.name.toLowerCase().includes(q) ||
      f.friend.handle.toLowerCase().includes(q) ||
      f.thoughts[0]?.label.toLowerCase().includes(q) ||
      f.plans[0]?.label.toLowerCase().includes(q)
  );

  const actions = [
    {
      id: 'nav-overview',
      label: 'Ir para Visão Geral (Atalho: Alt+1)',
      keywords: 'visão geral dashboard radar resumo',
      icon: BarChart3,
      run: () => {
        onNavigateTab('overview');
        onClose();
      },
    },
    {
      id: 'nav-friends',
      label: 'Ir para Dossiers de Contas & Amigos (Atalho: Alt+2)',
      keywords: 'amigos perfis comparar dossier notas scraper',
      icon: Users,
      run: () => {
        onNavigateTab('friends');
        onClose();
      },
    },
    {
      id: 'nav-signals',
      label: 'Registar ou Pesquisar Sinais de Reels (Atalho: Alt+3)',
      keywords: 'sinais reels adicionar novo registo tabela',
      icon: Film,
      run: () => {
        onNavigateTab('signals');
        onClose();
      },
    },
    {
      id: 'nav-collectors',
      label: 'Scraper Minucioso de Conta & Coletores (Atalho: Alt+4)',
      keywords: 'fontes dados recolha coletores extensao chrome playwright json account scraper reposts',
      icon: Database,
      run: () => {
        onNavigateTab('collectors');
        onClose();
      },
    },
    {
      id: 'open-connect',
      label: 'Ligar Sessão do Instagram no Browser (Sem API da Meta)',
      keywords: 'instagram sessao browser sincronizar dms reels gostos comentarios',
      icon: Instagram,
      run: () => {
        onClose();
        onOpenConnect();
      },
    },
    {
      id: 'export-csv',
      label: 'Exportar Telemetria Analisada em CSV',
      keywords: 'exportar csv download excel dados',
      icon: Download,
      run: () => {
        onExportCsv();
        onClose();
      },
    },
    {
      id: 'filter-7d',
      label: 'Filtrar Janela Temporal: Últimos 7 dias',
      keywords: 'filtro 7 dias semana',
      icon: BarChart3,
      run: () => {
        onSetTimeframe(7);
        onNavigateTab('overview');
        onClose();
      },
    },
    {
      id: 'filter-30d',
      label: 'Filtrar Janela Temporal: Últimos 30 dias',
      keywords: 'filtro 30 dias mes',
      icon: BarChart3,
      run: () => {
        onSetTimeframe(30);
        onNavigateTab('overview');
        onClose();
      },
    },
    {
      id: 'filter-90d',
      label: 'Filtrar Janela Temporal: Últimos 90 dias',
      keywords: 'filtro 90 dias trimestre',
      icon: BarChart3,
      run: () => {
        onSetTimeframe(90);
        onNavigateTab('overview');
        onClose();
      },
    },
    {
      id: 'clear-session-data',
      label: 'Limpar Todos os Dados Sincronizados desta Sessão',
      keywords: 'limpar apagar sessao dados',
      icon: RotateCcw,
      run: () => {
        onClearData();
        onClose();
      },
    },
  ].filter((a) => !q || a.label.toLowerCase().includes(q) || a.keywords.includes(q));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 backdrop-blur-sm pt-16 px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pesquisa e Comandos Rápidos"
      onClick={onClose}
    >
      <div
        className="bg-[#0E121A] border border-white/[0.12] rounded-xl w-full max-w-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center gap-3 bg-[#111622]">
          <Search className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pesquisar conta, @handle, plano ou comando..."
            className="w-full text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none bg-transparent"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar comandos rápidos"
            className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-3 flex flex-col gap-4 divide-y divide-white/[0.06]">
          {matchingFriends.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="px-2 py-1 text-[10px] font-mono-tabular uppercase tracking-wider text-amber-400">
                Dossiers de Conta ({matchingFriends.length})
              </p>
              {matchingFriends.map((entry) => {
                const topThought = entry.thoughts[0];
                return (
                  <div
                    key={entry.friend.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.04]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectFriend(entry.friend.id);
                        onClose();
                      }}
                      className="flex-1 flex items-center gap-3 text-left min-w-0 cursor-pointer"
                    >
                      <img
                        src={entry.friend.avatarUrl}
                        alt={entry.friend.name}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-full object-cover border border-white/[0.12] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-100 truncate">
                          {entry.friend.name}{' '}
                          <span className="text-xs font-mono-tabular text-amber-400 font-normal">
                            {entry.friend.handle}
                          </span>
                        </p>
                        <p className="text-xs text-slate-400 truncate">
                          {topThought
                            ? `${topThought.probabilityPct}% prob.: ${topThought.label}`
                            : 'Sem sinais no período'}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectFriend(entry.friend.id);
                        onRunAiForFriend(entry.friend.id);
                        onClose();
                      }}
                      title="Abrir dossier e executar análise profunda por IA"
                      className="px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/15 rounded-md inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" aria-hidden="true" />
                      Analisar IA
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {actions.length > 0 && (
            <div className="pt-3 first:pt-0 flex flex-col gap-1">
              <p className="px-2 py-1 text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400">
                Comandos e Ações Rápidas
              </p>
              {actions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.id}
                    type="button"
                    onClick={act.run}
                    className="w-full flex items-center gap-3 px-2.5 py-2 text-left text-sm text-slate-300 hover:text-slate-50 hover:bg-white/[0.04] rounded-lg cursor-pointer"
                  >
                    <Icon className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">{act.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {matchingFriends.length === 0 && actions.length === 0 && (
            <p className="py-8 text-center text-sm text-slate-500">
              Nenhum resultado para "{query}".
            </p>
          )}
        </div>

        <div className="px-4 py-2.5 bg-[#111622] border-t border-white/[0.08] flex items-center justify-between text-[11px] text-slate-400 font-mono-tabular">
          <span>ESC para fechar</span>
          <span>Ctrl+K · Alt+1..4</span>
        </div>
      </div>
    </div>
  );
}
