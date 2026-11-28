import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Film, Instagram, Menu, Users, X } from 'lucide-react';
import { ConnectModal } from './components/ConnectModal';
import { FriendsView } from './components/FriendsView';
import { OverviewView } from './components/OverviewView';
import { SignalsView } from './components/SignalsView';
import { createSeedInteractions, SEED_FRIENDS } from './data/seedData';
import type {
  AnalyticsFilter,
  FriendComputedAnalysis,
  FriendProfile,
  InstagramAccountStatus,
  ProbabilityHypothesis,
  ReelInteraction,
  TopicCategory,
} from './types/analytics';
import { ALL_CATEGORIES, computeDashboardAnalytics } from './utils/analyticsEngine';

type NavTab = 'overview' | 'friends' | 'signals';

const TAB_LABELS: Record<NavTab, string> = {
  overview: 'Visão Geral',
  friends: 'Amigos e Perfis',
  signals: 'Sinais de Reels',
};

type AiOverrideMap = Record<
  string,
  Partial<
    Pick<
      FriendComputedAnalysis,
      | 'thoughts'
      | 'plans'
      | 'emergingInterests'
      | 'executiveSummary'
      | 'analysisSource'
      | 'lastAnalyzedAt'
    >
  >
>;

function sanitizeCategory(raw: string): TopicCategory {
  if (ALL_CATEGORIES.includes(raw as TopicCategory)) {
    return raw as TopicCategory;
  }
  return 'Gastronomia & Lifestyle';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [friends, setFriends] = useState<FriendProfile[]>(SEED_FRIENDS);
  const [interactions, setInteractions] = useState<ReelInteraction[]>(() =>
    createSeedInteractions()
  );
  const [filter, setFilter] = useState<AnalyticsFilter>({
    timeframeDays: 30,
    friendId: 'all',
    signalType: 'all',
  });

  const [selectedFriendId, setSelectedFriendId] = useState<string>(SEED_FRIENDS[0].id);
  const [aiOverrides, setAiOverrides] = useState<AiOverrideMap>({});
  const [analyzingFriendId, setAnalyzingFriendId] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [accountStatus, setAccountStatus] = useState<InstagramAccountStatus | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [isConnectingOAuth, setIsConnectingOAuth] = useState(false);

  const fetchAccountStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/auth/instagram/status');
      if (!resp.ok) return;
      const data = (await resp.json()) as InstagramAccountStatus;
      setAccountStatus(data);

      if (data.connected) {
        const reelsResp = await fetch('/api/instagram/reels');
        if (reelsResp.ok) {
          const reelsJson = (await reelsResp.json()) as {
            rawMedia?: Array<{
              id: string;
              caption?: string;
              timestamp?: string;
              comments?: {
                data?: Array<{
                  id: string;
                  text?: string;
                  username?: string;
                  timestamp?: string;
                }>;
              };
            }>;
          };

          const discoveredFriends: FriendProfile[] = [];
          const discoveredInteractions: ReelInteraction[] = [];

          for (const media of reelsJson.rawMedia ?? []) {
            for (const c of media.comments?.data ?? []) {
              const handle = c.username ? `@${c.username}` : '@amigo_ig';
              const fid = `ig_${handle.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase()}`;
              if (!discoveredFriends.some((f) => f.id === fid)) {
                discoveredFriends.push({
                  id: fid,
                  name: c.username || 'Amigo Instagram',
                  handle,
                  avatarUrl: `data:image/svg+xml;utf8,${encodeURIComponent(
                    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#E0E7FF"/><text x="48" y="56" text-anchor="middle" font-family="sans-serif" font-size="32" fill="#3730A3">${(
                      c.username?.[0] ?? 'I'
                    ).toUpperCase()}</text></svg>`
                  )}`,
                  relationshipLabel: 'Via Instagram OAuth',
                });
              }

              discoveredInteractions.push({
                id: `ig_c_${c.id}`,
                friendId: fid,
                friendHandle: handle,
                friendName: c.username || handle,
                reelId: media.id,
                reelTitle: media.caption?.slice(0, 90) || 'Reel da conta ligada',
                creatorHandle: data.user?.username ?? '@eu',
                category: 'Gastronomia & Lifestyle',
                interactionType: 'comment',
                watchCompletionPct: 92,
                replayCount: 1,
                commentText: c.text,
                timestamp: c.timestamp || media.timestamp || new Date().toISOString(),
                durationSeconds: 30,
              });
            }
          }

          if (discoveredInteractions.length > 0) {
            setFriends((prev) => {
              const existingIds = new Set(prev.map((p) => p.id));
              return [...prev, ...discoveredFriends.filter((f) => !existingIds.has(f.id))];
            });
            setInteractions((prev) => {
              const existingIds = new Set(prev.map((p) => p.id));
              return [
                ...discoveredInteractions.filter((i) => !existingIds.has(i.id)),
                ...prev,
              ];
            });
          }
        }
      }
    } catch {
      // Non-blocking status fetch
    }
  }, []);

  useEffect(() => {
    void fetchAccountStatus();
  }, [fetchAccountStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) {
        return;
      }
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        setOauthError(null);
        setIsConnectingOAuth(false);
        void fetchAccountStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        setIsConnectingOAuth(false);
        setOauthError(String(event.data?.error || 'Autorização cancelada.'));
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [fetchAccountStatus]);

  const analytics = useMemo(
    () =>
      computeDashboardAnalytics(friends, interactions, filter, Date.now(), aiOverrides),
    [friends, interactions, filter, aiOverrides]
  );

  const handleConnectOAuth = async () => {
    setOauthError(null);
    setIsConnectingOAuth(true);
    try {
      const resp = await fetch('/api/auth/instagram/url');
      const data = (await resp.json()) as { url?: string; message?: string; error?: string };
      if (!resp.ok || !data.url) {
        setOauthError(
          data.message ||
            'Não foi possível iniciar o OAuth do Instagram. Verifique as credenciais no servidor.'
        );
        setIsConnectingOAuth(false);
        return;
      }

      const authWindow = window.open(data.url, 'oauth_popup', 'width=600,height=700');
      if (!authWindow) {
        setOauthError('O navegador bloqueou a janela de autorização. Permita pop-ups para este site.');
        setIsConnectingOAuth(false);
      }
    } catch {
      setOauthError('Erro de rede ao contactar o servidor OAuth.');
      setIsConnectingOAuth(false);
    }
  };

  const handleDisconnectOAuth = async () => {
    try {
      await fetch('/api/auth/instagram/logout', {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      await fetchAccountStatus();
    } catch {
      // Ignore logout failure
    }
  };

  const handleImportParsedData = (
    newInteractions: ReelInteraction[],
    discoveredFriends: FriendProfile[]
  ) => {
    setFriends((prev) => {
      const existingIds = new Set(prev.map((f) => f.id));
      return [...prev, ...discoveredFriends.filter((f) => !existingIds.has(f.id))];
    });
    setInteractions((prev) => [...newInteractions, ...prev]);
    if (discoveredFriends[0]) {
      setSelectedFriendId(discoveredFriends[0].id);
    }
  };

  const handleResetDemoData = () => {
    setFriends(SEED_FRIENDS);
    setInteractions(createSeedInteractions());
    setAiOverrides({});
    setSelectedFriendId(SEED_FRIENDS[0].id);
    setFilter({ timeframeDays: 30, friendId: 'all', signalType: 'all' });
    setConnectModalOpen(false);
  };

  const handleAddInteraction = (item: ReelInteraction) => {
    setInteractions((prev) => [item, ...prev]);
  };

  const handleRunAiAnalysis = async (friendId: string) => {
    const targetFriend = friends.find((f) => f.id === friendId);
    if (!targetFriend) return;
    const friendInteractions = interactions.filter((i) => i.friendId === friendId);
    if (friendInteractions.length === 0) return;

    setAnalyzingFriendId(friendId);
    setAnalysisError(null);

    try {
      const resp = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetName: targetFriend.name,
          targetHandle: targetFriend.handle,
          interactions: friendInteractions,
        }),
      });

      const data = (await resp.json()) as {
        message?: string;
        generatedAt?: string;
        analysis?: {
          executiveSummary?: string;
          thoughts?: Array<{
            label: string;
            probabilityPct: number;
            confidencePct: number;
            category: string;
            evidenceCount: number;
            rationale: string;
          }>;
          plans?: Array<{
            label: string;
            probabilityPct: number;
            confidencePct: number;
            category: string;
            evidenceCount: number;
            rationale: string;
          }>;
          emergingInterests?: Array<{
            topic: string;
            currentProbabilityPct: number;
            growthDeltaPct: number;
          }>;
        };
      };

      if (!resp.ok || !data.analysis) {
        throw new Error(data.message || 'Falha ao executar análise profunda com IA.');
      }

      const mapHypothesis = (
        arr: NonNullable<typeof data.analysis>['thoughts'],
        prefix: string
      ): ProbabilityHypothesis[] =>
        (arr ?? []).map((h, i) => ({
          id: `ai-${prefix}-${i}-${Date.now()}`,
          label: h.label,
          probabilityPct: Math.max(1, Math.min(99, Math.round(h.probabilityPct))),
          confidencePct: Math.max(1, Math.min(99, Math.round(h.confidencePct))),
          category: sanitizeCategory(h.category),
          evidenceCount: h.evidenceCount || friendInteractions.length,
          rationale: h.rationale,
        }));

      setAiOverrides((prev) => ({
        ...prev,
        [friendId]: {
          executiveSummary: data.analysis?.executiveSummary,
          thoughts: mapHypothesis(data.analysis?.thoughts, 'thought'),
          plans: mapHypothesis(data.analysis?.plans, 'plan'),
          emergingInterests: (data.analysis?.emergingInterests ?? []).map((e) => ({
            topic: sanitizeCategory(e.topic),
            currentProbabilityPct: Math.max(1, Math.min(99, Math.round(e.currentProbabilityPct))),
            growthDeltaPct: Math.round(e.growthDeltaPct),
            weeklySeries: [40, 55, 70, Math.max(10, Math.min(99, Math.round(e.currentProbabilityPct)))],
          })),
          analysisSource: 'gemini_ai',
          lastAnalyzedAt: data.generatedAt ?? new Date().toISOString(),
        },
      }));
    } catch (err) {
      setAnalysisError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a análise de IA neste momento.'
      );
    } finally {
      setAnalyzingFriendId(null);
    }
  };

  const navItems: Array<{ id: NavTab; label: string; icon: typeof BarChart3 }> = [
    { id: 'overview', label: 'Visão Geral', icon: BarChart3 },
    { id: 'friends', label: 'Amigos e Perfis', icon: Users },
    { id: 'signals', label: 'Sinais de Reels', icon: Film },
  ];

  const activeFriendName =
    activeTab === 'friends'
      ? friends.find((f) => f.id === selectedFriendId)?.name
      : undefined;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Workspace Sidebar (256px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 shrink-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col">
          <div className="h-16 px-6 flex items-center justify-between border-b border-slate-100">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab('overview');
              }}
              className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            >
              SinalReel
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fechar menu"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav aria-label="Navegação principal" className="p-4 flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-100 flex flex-col gap-3">
          <div className="text-xs">
            <p className="font-medium text-slate-900">
              {accountStatus?.connected
                ? `Ligado: ${accountStatus.user?.username}`
                : 'Conjunto de Amostra Ativo'}
            </p>
            <p className="text-slate-500 mt-0.5">
              {accountStatus?.connected
                ? 'Sincronizado via Instagram API'
                : `${friends.length} amigos · ${interactions.length} interações`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setConnectModalOpen(true);
              setMobileMenuOpen(false);
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Instagram className="w-3.5 h-3.5" aria-hidden="true" />
            Gerir Conta e Dados
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action button on right */}
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-4 sm:gap-8 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu lateral"
              className="p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 whitespace-nowrap hidden sm:inline">Painel</span>
              <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">
                {TAB_LABELS[activeTab]}
              </h1>
              {activeFriendName && (
                <>
                  <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
                    /
                  </span>
                  <span className="text-slate-600 truncate hidden sm:inline">
                    {activeFriendName}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setConnectModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Instagram className="w-3.5 h-3.5" aria-hidden="true" />
              {accountStatus?.connected ? accountStatus.user?.username : 'Ligar Instagram'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1360px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              analytics={analytics}
              friends={friends}
              filter={filter}
              onFilterChange={setFilter}
              onSelectFriend={(fid) => {
                setSelectedFriendId(fid);
                setActiveTab('friends');
              }}
              onOpenConnect={() => setConnectModalOpen(true)}
            />
          )}

          {activeTab === 'friends' && (
            <FriendsView
              friendAnalyses={analytics.friendAnalyses}
              interactions={interactions}
              selectedFriendId={selectedFriendId}
              onSelectFriendId={setSelectedFriendId}
              onRunAiAnalysis={handleRunAiAnalysis}
              analyzingFriendId={analyzingFriendId}
              analysisError={analysisError}
            />
          )}

          {activeTab === 'signals' && (
            <SignalsView
              interactions={interactions}
              friends={friends}
              onAddInteraction={handleAddInteraction}
            />
          )}
        </main>
      </div>

      <ConnectModal
        isOpen={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
        accountStatus={accountStatus}
        onConnectOAuth={handleConnectOAuth}
        onDisconnectOAuth={handleDisconnectOAuth}
        onImportParsedData={handleImportParsedData}
        onResetDemoData={handleResetDemoData}
        oauthError={oauthError}
        isConnectingOAuth={isConnectingOAuth}
      />
    </div>
  );
}
