import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Database, Film, Instagram, Menu, Search, Users, X } from 'lucide-react';
import { CollectorsView } from './components/CollectorsView';
import { CommandPalette } from './components/CommandPalette';
import { ConnectModal } from './components/ConnectModal';
import { FriendsView } from './components/FriendsView';
import { OverviewView } from './components/OverviewView';
import { SignalsView } from './components/SignalsView';
import type {
  AnalyticsFilter,
  CollectorIngestionStatus,
  FriendComputedAnalysis,
  FriendProfile,
  InstagramAccountStatus,
  ProbabilityHypothesis,
  ReelInteraction,
  TopicCategory,
} from './types/analytics';
import {
  ALL_CATEGORIES,
  computeDashboardAnalytics,
  exportInteractionsToCsv,
  filterInteractions,
} from './utils/analyticsEngine';
import {
  inferCategory,
  parseInstagramDataInput,
  parseInstagramWebApiPayload,
} from './utils/instagramParser';

type NavTab = 'overview' | 'friends' | 'signals' | 'collectors';

const TAB_LABELS: Record<NavTab, string> = {
  overview: 'Visão Geral',
  friends: 'Amigos e Perfis',
  signals: 'Sinais de Reels',
  collectors: 'Fontes de Dados & Recolha',
};

const LEGACY_DEMO_KEYS = [
  'sinalreel_friends_v1',
  'sinalreel_interactions_v1',
  'sinalreel_notes_v1',
  'sinalreel_ai_overrides_v1',
];

const STORAGE_KEYS = {
  friends: 'sinalreel_real_friends_v2',
  interactions: 'sinalreel_real_interactions_v2',
  notes: 'sinalreel_real_notes_v2',
  aiOverrides: 'sinalreel_real_ai_overrides_v2',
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
  return inferCategory(raw);
}

function purgeLegacyDemoStorage(): void {
  try {
    for (const k of LEGACY_DEMO_KEYS) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors
  }
}

function loadFromStorage<T>(key: string, fallback: () => T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback();
    return JSON.parse(raw) as T;
  } catch {
    return fallback();
  }
}

export default function App() {
  useState(() => {
    purgeLegacyDemoStorage();
    return true;
  });

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  const [friends, setFriends] = useState<FriendProfile[]>(() =>
    loadFromStorage(STORAGE_KEYS.friends, () => [])
  );
  const [interactions, setInteractions] = useState<ReelInteraction[]>(() =>
    loadFromStorage(STORAGE_KEYS.interactions, () => [])
  );
  const [personalNotes, setPersonalNotes] = useState<Record<string, string>>(() =>
    loadFromStorage(STORAGE_KEYS.notes, () => ({}))
  );
  const [aiOverrides, setAiOverrides] = useState<AiOverrideMap>(() =>
    loadFromStorage(STORAGE_KEYS.aiOverrides, () => ({}))
  );

  const [filter, setFilter] = useState<AnalyticsFilter>({
    timeframeDays: 30,
    friendId: 'all',
    signalType: 'all',
  });

  const [selectedFriendId, setSelectedFriendId] = useState<string>(
    () => friends[0]?.id ?? ''
  );
  const [analyzingFriendId, setAnalyzingFriendId] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [accountStatus, setAccountStatus] = useState<InstagramAccountStatus | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [isConnectingOAuth, setIsConnectingOAuth] = useState(false);

  // Persist real user data changes to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.friends, JSON.stringify(friends));
    } catch {
      // Ignore storage quota errors
    }
  }, [friends]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.interactions, JSON.stringify(interactions));
    } catch {
      // Ignore storage quota errors
    }
  }, [interactions]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(personalNotes));
    } catch {
      // Ignore storage quota errors
    }
  }, [personalNotes]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.aiOverrides, JSON.stringify(aiOverrides));
    } catch {
      // Ignore storage quota errors
    }
  }, [aiOverrides]);

  // Global keyboard shortcuts (Ctrl+K / Cmd+K, Alt+1..4, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }
      if (e.altKey && e.key === '1') {
        e.preventDefault();
        setActiveTab('overview');
        return;
      }
      if (e.altKey && e.key === '2') {
        e.preventDefault();
        setActiveTab('friends');
        return;
      }
      if (e.altKey && e.key === '3') {
        e.preventDefault();
        setActiveTab('signals');
        return;
      }
      if (e.altKey && e.key === '4') {
        e.preventDefault();
        setActiveTab('collectors');
        return;
      }
      if (e.key === 'Escape') {
        setCommandPaletteOpen(false);
        setConnectModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleImportParsedData = useCallback(
    (newInteractions: ReelInteraction[], discoveredFriends: FriendProfile[]) => {
      setFriends((prev) => {
        const existingIds = new Set(prev.map((f) => f.id));
        return [...prev, ...discoveredFriends.filter((f) => !existingIds.has(f.id))];
      });
      setInteractions((prev) => {
        const existingIds = new Set(prev.map((i) => i.id));
        return [...newInteractions.filter((i) => !existingIds.has(i.id)), ...prev];
      });
      if (discoveredFriends[0]) {
        setSelectedFriendId((prev) => prev || discoveredFriends[0].id);
      }
    },
    []
  );

  // Poll /api/ingest/status so events pushed by Chrome Extension or Playwright Worker automatically hydrate the app
  useEffect(() => {
    const syncCollectorEvents = async () => {
      try {
        const resp = await fetch('/api/ingest/status');
        if (!resp.ok) return;
        const data = (await resp.json()) as CollectorIngestionStatus & {
          interactions?: ReelInteraction[];
          friends?: FriendProfile[];
        };
        if (
          (data.interactions && data.interactions.length > 0) ||
          (data.friends && data.friends.length > 0)
        ) {
          handleImportParsedData(data.interactions ?? [], data.friends ?? []);
        }
      } catch {
        // Non-blocking poll
      }
    };

    void syncCollectorEvents();
    const interval = window.setInterval(() => {
      void syncCollectorEvents();
    }, 3500);
    return () => window.clearInterval(interval);
  }, [handleImportParsedData]);

  const fetchAccountStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/auth/instagram/status');
      if (!resp.ok) return;
      const data = (await resp.json()) as InstagramAccountStatus;
      setAccountStatus(data);

      if (data.connected && data.connectionMode === 'browser_session') {
        const syncResp = await fetch('/api/instagram/web-session/sync');
        if (syncResp.ok) {
          const syncJson = (await syncResp.json()) as {
            inboxPayload?: Record<string, unknown>;
            feedPayload?: Record<string, unknown>;
          };
          if (syncJson.inboxPayload && typeof syncJson.inboxPayload === 'object') {
            const parsedInbox = parseInstagramWebApiPayload(syncJson.inboxPayload);
            if (parsedInbox && parsedInbox.interactions.length > 0) {
              handleImportParsedData(
                parsedInbox.interactions,
                parsedInbox.friendsDiscovered
              );
            }
          }
          if (syncJson.feedPayload && typeof syncJson.feedPayload === 'object') {
            const parsedFeed = parseInstagramWebApiPayload(syncJson.feedPayload);
            if (parsedFeed && parsedFeed.interactions.length > 0) {
              handleImportParsedData(
                parsedFeed.interactions,
                parsedFeed.friendsDiscovered
              );
            }
          }
        }
      } else if (data.connected && data.connectionMode === 'oauth') {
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
                  replies?: {
                    data?: Array<{
                      id: string;
                      text?: string;
                      username?: string;
                      timestamp?: string;
                    }>;
                  };
                }>;
              };
            }>;
          };

          const discoveredFriends: FriendProfile[] = [];
          const discoveredInteractions: ReelInteraction[] = [];

          const recordCommentSignal = (
            commentObj: { id: string; text?: string; username?: string; timestamp?: string },
            media: { id: string; caption?: string; timestamp?: string }
          ) => {
            const handle = commentObj.username ? `@${commentObj.username}` : '@amigo_ig';
            const fid = `ig_${handle.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase()}`;
            if (!discoveredFriends.some((f) => f.id === fid)) {
              discoveredFriends.push({
                id: fid,
                name: commentObj.username || 'Amigo Instagram',
                handle,
                avatarUrl: `data:image/svg+xml;utf8,${encodeURIComponent(
                  `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#E0E7FF"/><text x="48" y="56" text-anchor="middle" font-family="sans-serif" font-size="32" fill="#3730A3">${(
                    commentObj.username?.[0] ?? 'I'
                  ).toUpperCase()}</text></svg>`
                )}`,
                relationshipLabel: 'Via Instagram',
              });
            }

            const title = media.caption?.slice(0, 110) || 'Reel da conta ligada';
            const inferredCat = inferCategory(`${title} ${commentObj.text ?? ''}`);

            discoveredInteractions.push({
              id: `ig_c_${commentObj.id}`,
              friendId: fid,
              friendHandle: handle,
              friendName: commentObj.username || handle,
              reelId: media.id,
              reelTitle: title,
              creatorHandle: data.user?.username ?? '@eu',
              category: inferredCat,
              interactionType: 'comment',
              watchCompletionPct: 94,
              replayCount: 1,
              commentText: commentObj.text,
              timestamp:
                commentObj.timestamp || media.timestamp || new Date().toISOString(),
              durationSeconds: 30,
            });
          };

          for (const media of reelsJson.rawMedia ?? []) {
            for (const c of media.comments?.data ?? []) {
              recordCommentSignal(c, media);
              for (const rep of c.replies?.data ?? []) {
                recordCommentSignal(rep, media);
              }
            }
          }

          if (discoveredInteractions.length > 0) {
            handleImportParsedData(discoveredInteractions, discoveredFriends);
          }
        }
      }
    } catch {
      // Non-blocking status fetch
    }
  }, [handleImportParsedData]);

  useEffect(() => {
    void fetchAccountStatus();
  }, [fetchAccountStatus]);

  // Poll /api/instagram/browser-relay/poll so any script executed in instagram.com tab (even without window.opener) syncs automatically
  useEffect(() => {
    const checkRelay = async () => {
      try {
        const resp = await fetch('/api/instagram/browser-relay/poll');
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          hasPayload?: boolean;
          payload?: unknown;
        };
        if (data.hasPayload && data.payload) {
          const parsed = parseInstagramDataInput(
            typeof data.payload === 'string'
              ? data.payload
              : JSON.stringify(data.payload)
          );
          if (parsed.ok) {
            handleImportParsedData(parsed.interactions, parsed.friendsDiscovered);
            setAccountStatus((prev) => ({
              connected: true,
              configured: prev?.configured ?? false,
              redirectUri:
                prev?.redirectUri ?? `${window.location.origin}/auth/callback`,
              connectionMode: 'browser_session',
              user: prev?.user ?? {
                id: 'browser_live',
                username: '@sessao_browser_ativa',
                source: 'browser_session',
              },
            }));
          }
        }
      } catch {
        // Non-blocking poll
      }
    };

    const interval = window.setInterval(() => {
      void checkRelay();
    }, 2500);
    return () => window.clearInterval(interval);
  }, [handleImportParsedData]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      // Support cross-tab Live Browser Bridge from instagram.com popup or current origin
      if (
        (event.data?.type === 'SIGNALGRAM_BROWSER_RAW_SYNC' ||
          event.data?.type === 'SINALREEL_BROWSER_RAW_SYNC') &&
        event.data?.payload
      ) {
        const parsed = parseInstagramDataInput(
          typeof event.data.payload === 'string'
            ? event.data.payload
            : JSON.stringify(event.data.payload)
        );
        if (parsed.ok) {
          handleImportParsedData(parsed.interactions, parsed.friendsDiscovered);
          setAccountStatus((prev) => ({
            connected: true,
            configured: prev?.configured ?? false,
            redirectUri:
              prev?.redirectUri ?? `${window.location.origin}/auth/callback`,
            connectionMode: 'browser_session',
            user: prev?.user ?? {
              id: 'browser_live',
              username: '@sessao_browser_ativa',
              source: 'browser_session',
            },
          }));
        }
        return;
      }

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
  }, [fetchAccountStatus, handleImportParsedData]);

  const analytics = useMemo(
    () =>
      computeDashboardAnalytics(friends, interactions, filter, Date.now(), aiOverrides),
    [friends, interactions, filter, aiOverrides]
  );

  const handleConnectBrowserSession = async (
    sessionCookieInput: string
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      const resp = await fetch('/api/instagram/web-session/connect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ sessionCookie: sessionCookieInput }),
      });
      const data = (await resp.json()) as {
        connected?: boolean;
        message?: string;
        user?: InstagramAccountStatus['user'];
        rawInboxPayload?: Record<string, unknown>;
      };
      if (!resp.ok || !data.connected) {
        return {
          ok: false,
          message:
            data.message ||
            'Não foi possível autenticar a sessão do Instagram. Verifique se a sessão no browser está ativa.',
        };
      }

      let importedCount = 0;
      let friendsCount = 0;
      if (data.rawInboxPayload && typeof data.rawInboxPayload === 'object') {
        const parsed = parseInstagramWebApiPayload(data.rawInboxPayload);
        if (
          parsed &&
          (parsed.interactions.length > 0 || parsed.friendsDiscovered.length > 0)
        ) {
          handleImportParsedData(parsed.interactions, parsed.friendsDiscovered);
          importedCount = parsed.interactions.length;
          friendsCount = parsed.friendsDiscovered.length;
        }
      }

      await fetchAccountStatus();
      return {
        ok: true,
        message:
          importedCount > 0 || friendsCount > 0
            ? `Sessão do Instagram ligada (${data.user?.username ?? '@instagram'}). ${friendsCount} amigos e ${importedCount} interações reais (Reels, gostos, comentários e DMs) sincronizados.`
            : `Sessão do Instagram ligada (${data.user?.username ?? '@instagram'}). Para extrair ainda mais Reels e gostos diretamente da sua página ativa, use também o Conector Direto acima.`,
      };
    } catch {
      return {
        ok: false,
        message: 'Erro ao comunicar com o servidor para ligar a sessão do browser.',
      };
    }
  };

  const handleConnectOAuth = async () => {
    setOauthError(null);
    setIsConnectingOAuth(true);
    try {
      const resp = await fetch('/api/auth/instagram/url');
      const data = (await resp.json()) as { url?: string; message?: string; error?: string };
      if (!resp.ok || !data.url) {
        setOauthError(
          data.message ||
            'Não foi possível iniciar o OAuth do Instagram. Utilize a ligação direta de sessão do browser acima.'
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

  const handleDisconnectAccount = async () => {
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

  const handleClearAllRealData = () => {
    setFriends([]);
    setInteractions([]);
    setPersonalNotes({});
    setAiOverrides({});
    setSelectedFriendId('');
    setFilter({ timeframeDays: 30, friendId: 'all', signalType: 'all' });
    setConnectModalOpen(false);
  };

  const handleAddInteraction = (item: ReelInteraction) => {
    setInteractions((prev) => [item, ...prev]);
  };

  const handleDeleteInteraction = (interactionId: string) => {
    setInteractions((prev) => prev.filter((item) => item.id !== interactionId));
  };

  const handleUpdatePersonalNote = (friendId: string, note: string) => {
    setPersonalNotes((prev) => ({
      ...prev,
      [friendId]: note,
    }));
  };

  const handleExportCsv = (customItems?: ReelInteraction[]) => {
    const targetItems =
      customItems ?? filterInteractions(interactions, filter, Date.now());
    const csvContent = exportInteractionsToCsv(targetItems);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `signalgram-interacoes-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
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
          personalNote: personalNotes[friendId] ?? '',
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
            weeklySeries: [
              40,
              55,
              70,
              Math.max(10, Math.min(99, Math.round(e.currentProbabilityPct))),
            ],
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
    { id: 'collectors', label: 'Fontes de Dados & Recolha', icon: Database },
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
              SignalGram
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

          <div className="px-4 pt-4">
            <button
              type="button"
              onClick={() => {
                setCommandPaletteOpen(true);
                setMobileMenuOpen(false);
              }}
              className="w-full h-9 px-3 flex items-center justify-between text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-slate-900 transition-fast"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                Pesquisa Rápida...
              </span>
              <kbd className="font-mono text-[10px] text-slate-400">Ctrl+K</kbd>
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
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-fast whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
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
                : friends.length > 0
                ? 'Sessão Real Sincronizada'
                : 'Aguardando Sessão Instagram'}
            </p>
            <p className="text-slate-500 mt-0.5">
              {accountStatus?.connected
                ? accountStatus.connectionMode === 'browser_session'
                  ? 'Sessão Direta do Browser'
                  : 'Via OAuth Instagram'
                : `${friends.length} amigos · ${interactions.length} interações`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setConnectModalOpen(true);
              setMobileMenuOpen(false);
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-fast whitespace-nowrap"
          >
            <Instagram className="w-3.5 h-3.5" aria-hidden="true" />
            Gerir Sessão Instagram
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
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-fast whitespace-nowrap shrink-0"
            >
              <Instagram className="w-3.5 h-3.5" aria-hidden="true" />
              {accountStatus?.connected
                ? accountStatus.user?.username
                : 'Ligar Sessão Instagram'}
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
              onExportCsv={() => handleExportCsv()}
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
              personalNotes={personalNotes}
              onUpdatePersonalNote={handleUpdatePersonalNote}
              onQuickAddSignal={handleAddInteraction}
              onDeleteInteraction={handleDeleteInteraction}
            />
          )}

          {activeTab === 'signals' && (
            <SignalsView
              interactions={interactions}
              friends={friends}
              onAddInteraction={handleAddInteraction}
              onDeleteInteraction={handleDeleteInteraction}
              onExportCsv={(items) => handleExportCsv(items)}
            />
          )}

          {activeTab === 'collectors' && (
            <CollectorsView
              friends={friends}
              interactions={interactions}
              onIngestNormalizedData={handleImportParsedData}
            />
          )}
        </main>
      </div>

      <ConnectModal
        isOpen={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
        accountStatus={accountStatus}
        onConnectBrowserSession={handleConnectBrowserSession}
        onConnectOAuth={handleConnectOAuth}
        onDisconnectAccount={handleDisconnectAccount}
        onSyncNow={fetchAccountStatus}
        onImportParsedData={handleImportParsedData}
        onClearAllRealData={handleClearAllRealData}
        hasRealData={friends.length > 0 || interactions.length > 0}
        oauthError={oauthError}
        isConnectingOAuth={isConnectingOAuth}
      />

      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        friendAnalyses={analytics.friendAnalyses}
        onNavigateTab={setActiveTab}
        onSelectFriend={(fid) => {
          setSelectedFriendId(fid);
          setActiveTab('friends');
        }}
        onRunAiForFriend={(fid) => {
          void handleRunAiAnalysis(fid);
        }}
        onSetTimeframe={(days) => setFilter((prev) => ({ ...prev, timeframeDays: days }))}
        onOpenConnect={() => setConnectModalOpen(true)}
        onExportCsv={() => handleExportCsv()}
        onClearData={handleClearAllRealData}
      />
    </div>
  );
}
