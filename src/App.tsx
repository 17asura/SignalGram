import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Database,
  Film,
  Instagram,
  Menu,
  Radio,
  Search,
  Users,
  X,
} from 'lucide-react';
import { CollectorsView } from './components/CollectorsView.tsx';
import { CommandPalette } from './components/CommandPalette.tsx';
import { ConnectModal } from './components/ConnectModal.tsx';
import { FriendsView } from './components/FriendsView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { SignalsView } from './components/SignalsView.tsx';
import type {
  AnalyticsFilter,
  CollectorIngestionStatus,
  FriendComputedAnalysis,
  FriendProfile,
  InstagramAccountStatus,
  ProbabilityHypothesis,
  ReelInteraction,
  TargetFriendConfig,
  TopicCategory,
} from './types/analytics.ts';
import {
  ALL_CATEGORIES,
  computeDashboardAnalytics,
  exportInteractionsToCsv,
  filterInteractions,
} from './utils/analyticsEngine.ts';
import {
  convertNormalizedEventsToInteractions,
  mergeFriendProfiles,
  normalizeInstagramPayload,
} from './utils/instagramNormalizer.ts';
import {
  inferCategory,
  parseInstagramDataInput,
  parseInstagramWebApiPayload,
} from './utils/instagramParser.ts';

type NavTab = 'overview' | 'friends' | 'signals' | 'collectors';

const TAB_LABELS: Record<NavTab, string> = {
  overview: 'Visão Geral',
  friends: 'Dossiers de Contas',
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
  const [collectorStatus, setCollectorStatus] =
    useState<CollectorIngestionStatus | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [isConnectingOAuth, setIsConnectingOAuth] = useState(false);

  const [scrapingUsername, setScrapingUsername] = useState<string | null>(null);
  const [scraperFeedback, setScraperFeedback] = useState<string | null>(null);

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
      if (discoveredFriends.length > 0) {
        setFriends((prev) => {
          const map = new Map<string, FriendProfile>(prev.map((f) => [f.id, f]));
          for (const incoming of discoveredFriends) {
            const existing = map.get(incoming.id);
            map.set(
              incoming.id,
              existing ? mergeFriendProfiles(existing, incoming) : incoming
            );
          }
          return Array.from(map.values());
        });
      }
      if (newInteractions.length > 0) {
        setInteractions((prev) => {
          const existingIds = new Set(prev.map((i) => i.id));
          return [...newInteractions.filter((i) => !existingIds.has(i.id)), ...prev];
        });
      }
      if (discoveredFriends[0]) {
        setSelectedFriendId((prev) => prev || discoveredFriends[0].id);
      }
    },
    []
  );

  const fetchCollectorStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/ingest/status');
      if (!resp.ok) return;
      const data = (await resp.json()) as CollectorIngestionStatus & {
        interactions?: ReelInteraction[];
        friendsDiscovered?: FriendProfile[];
        friends?: FriendProfile[];
      };
      setCollectorStatus({
        localToken: data.localToken,
        lastSyncAt: data.lastSyncAt,
        lastSource: data.lastSource,
        counts: data.counts,
        targets: data.targets ?? [],
      });
      const remoteFriends = data.friendsDiscovered ?? data.friends ?? [];
      if (
        (data.interactions && data.interactions.length > 0) ||
        remoteFriends.length > 0
      ) {
        handleImportParsedData(data.interactions ?? [], remoteFriends);
      }
    } catch {
      // Non-blocking poll
    }
  }, [handleImportParsedData]);

  // Poll /api/ingest/status so events pushed by Chrome Extension, Playwright Worker or Account Scraper hydrate the app
  useEffect(() => {
    void fetchCollectorStatus();
    const interval = window.setInterval(() => {
      void fetchCollectorStatus();
    }, 3500);
    return () => window.clearInterval(interval);
  }, [fetchCollectorStatus]);

  const handleSaveTargets = async (targets: TargetFriendConfig[]) => {
    try {
      const resp = await fetch('/api/config/targets', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ targets }),
      });
      if (resp.ok) {
        await fetchCollectorStatus();
      }
    } catch {
      // Ignore network error
    }
  };

  const handleIngestCollectorPayload = async (
    rawJson: string,
    source: 'extension' | 'playwright' | 'account_scraper'
  ) => {
    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawJson);
    } catch {
      return {
        ok: false,
        extractedCount: 0,
        storiesDiscardedCount: 0,
        duplicatesSkippedCount: 0,
        interactions: [],
        friendsDiscovered: [],
        error: 'JSON malformado. Verifique a sintaxe do payload.',
      };
    }

    try {
      const resp = await fetch('/api/ingest/instagram', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(collectorStatus?.localToken
            ? { 'X-Ingest-Token': collectorStatus.localToken }
            : {}),
        },
        body: JSON.stringify({
          source,
          payload: parsedBody,
        }),
      });

      if (resp.ok) {
        const data = (await resp.json()) as {
          ok: boolean;
          extractedCount: number;
          storiesDiscardedCount: number;
          duplicatesSkippedCount: number;
          interactions: ReelInteraction[];
          friendsDiscovered: FriendProfile[];
        };
        handleImportParsedData(
          data.interactions ?? [],
          data.friendsDiscovered ?? []
        );
        await fetchCollectorStatus();
        return data;
      }
    } catch {
      // Fallback to local normalization if backend is unreachable
    }

    const localNorm = normalizeInstagramPayload(parsedBody, { source });
    const localInteractions = convertNormalizedEventsToInteractions(localNorm.events);
    handleImportParsedData(localInteractions, localNorm.friendsDiscovered);
    return {
      ok: true,
      extractedCount: localNorm.events.length,
      storiesDiscardedCount: localNorm.storiesDiscardedCount,
      duplicatesSkippedCount: localNorm.duplicatesSkippedCount,
      interactions: localInteractions,
      friendsDiscovered: localNorm.friendsDiscovered,
    };
  };

  const handleScrapeAccountOnDemand = async (usernameRaw: string) => {
    const clean = usernameRaw.trim().replace(/^@+/, '').toLowerCase();
    if (!clean) return;
    setScrapingUsername(clean);
    setScraperFeedback(null);
    try {
      const resp = await fetch('/api/scraper/account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(collectorStatus?.localToken
            ? { 'X-Ingest-Token': collectorStatus.localToken }
            : {}),
        },
        body: JSON.stringify({ username: clean }),
      });

      const data = (await resp.json()) as {
        ok?: boolean;
        message?: string;
        extractedCount?: number;
        storiesDiscardedCount?: number;
        interactions?: ReelInteraction[];
        friendsDiscovered?: FriendProfile[];
      };

      if (resp.ok && data.ok) {
        handleImportParsedData(
          data.interactions ?? [],
          data.friendsDiscovered ?? []
        );
        await fetchCollectorStatus();
        setScraperFeedback(
          `Dossier de @${clean} extraído com sucesso: ${data.extractedCount ?? 0} sinais de Reels/Posts e ${data.storiesDiscardedCount ?? 0} Stories descartados.`
        );
      } else {
        setScraperFeedback(
          data.message ||
            `Não foi possível extrair @${clean} diretamente a partir do servidor sem sessão ligada.`
        );
      }
    } catch {
      setScraperFeedback(
        `Erro de rede ao tentar extrair dossier de @${clean}.`
      );
    } finally {
      setScrapingUsername(null);
    }
  };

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
            const norm = normalizeInstagramPayload(syncJson.inboxPayload, {
              source: 'account_scraper',
            });
            const normInteractions = convertNormalizedEventsToInteractions(norm.events);
            const parsedInbox = parseInstagramWebApiPayload(syncJson.inboxPayload);
            handleImportParsedData(
              [...normInteractions, ...parsedInbox.interactions],
              [...norm.friendsDiscovered, ...parsedInbox.friendsDiscovered]
            );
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
      }
    } catch {
      // Non-blocking status fetch
    }
  }, [handleImportParsedData]);

  useEffect(() => {
    void fetchAccountStatus();
  }, [fetchAccountStatus]);

  // Poll /api/instagram/browser-relay/poll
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
          const norm = normalizeInstagramPayload(data.payload, {
            source: 'account_scraper',
          });
          const normInteractions = convertNormalizedEventsToInteractions(norm.events);
          const parsed = parseInstagramDataInput(
            typeof data.payload === 'string'
              ? data.payload
              : JSON.stringify(data.payload)
          );
          if (parsed.ok || norm.events.length > 0) {
            handleImportParsedData(
              [...normInteractions, ...(parsed.ok ? parsed.interactions : [])],
              [...norm.friendsDiscovered, ...(parsed.ok ? parsed.friendsDiscovered : [])]
            );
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
      if (
        (event.data?.type === 'SIGNALGRAM_BROWSER_RAW_SYNC' ||
          event.data?.type === 'SINALREEL_BROWSER_RAW_SYNC') &&
        event.data?.payload
      ) {
        const norm = normalizeInstagramPayload(event.data.payload, {
          source: 'account_scraper',
        });
        const normInteractions = convertNormalizedEventsToInteractions(norm.events);
        const parsed = parseInstagramDataInput(
          typeof event.data.payload === 'string'
            ? event.data.payload
            : JSON.stringify(event.data.payload)
        );
        if (parsed.ok || norm.events.length > 0) {
          handleImportParsedData(
            [...normInteractions, ...(parsed.ok ? parsed.interactions : [])],
            [...norm.friendsDiscovered, ...(parsed.ok ? parsed.friendsDiscovered : [])]
          );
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
      computeDashboardAnalytics(
        friends,
        interactions,
        filter,
        Date.now(),
        aiOverrides
      ),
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
        const norm = normalizeInstagramPayload(data.rawInboxPayload, {
          source: 'account_scraper',
        });
        const normInteractions = convertNormalizedEventsToInteractions(norm.events);
        const parsed = parseInstagramWebApiPayload(data.rawInboxPayload);
        const combinedInteractions = [...normInteractions, ...parsed.interactions];
        const combinedFriends = [
          ...norm.friendsDiscovered,
          ...parsed.friendsDiscovered,
        ];
        if (combinedInteractions.length > 0 || combinedFriends.length > 0) {
          handleImportParsedData(combinedInteractions, combinedFriends);
          importedCount = combinedInteractions.length;
          friendsCount = combinedFriends.length;
        }
      }

      await fetchAccountStatus();
      return {
        ok: true,
        message:
          importedCount > 0 || friendsCount > 0
            ? `Sessão do Instagram ligada (${data.user?.username ?? '@instagram'}). ${friendsCount} dossiers e ${importedCount} interações reais sincronizados.`
            : `Sessão do Instagram ligada (${data.user?.username ?? '@instagram'}).`,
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
      const data = (await resp.json()) as {
        url?: string;
        message?: string;
        error?: string;
      };
      if (!resp.ok || !data.url) {
        setOauthError(
          data.message ||
            'Não foi possível iniciar o OAuth do Instagram. Utilize a ligação direta de sessão do browser acima.'
        );
        setIsConnectingOAuth(false);
        return;
      }

      const authWindow = window.open(
        data.url,
        'oauth_popup',
        'width=600,height=700'
      );
      if (!authWindow) {
        setOauthError(
          'O navegador bloqueou a janela de autorização. Permita pop-ups para este site.'
        );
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

  const handleAddInteraction = (item: Omit<ReelInteraction, 'id'>) => {
    const created: ReelInteraction = {
      ...item,
      id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    };
    setInteractions((prev) => [created, ...prev]);
    if (!friends.some((f) => f.id === created.friendId)) {
      setFriends((prev) => [
        ...prev,
        {
          id: created.friendId,
          name: created.friendName,
          handle: created.friendHandle,
          avatarUrl: `data:image/svg+xml;utf8,${encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#131824"/><text x="48" y="56" text-anchor="middle" font-family="sans-serif" font-size="32" fill="#F8FAFC">${(
              created.friendName[0] ?? 'I'
            ).toUpperCase()}</text></svg>`
          )}`,
          relationshipLabel: 'Registo Manual',
        },
      ]);
    }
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
    link.download = `signalgram-telemetria-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleRunAiAnalysis = async (
    friendId: string,
    overridePersonalNote?: string
  ) => {
    const targetFriend = friends.find((f) => f.id === friendId);
    if (!targetFriend) return;
    const friendInteractions = interactions.filter(
      (i) => i.friendId === friendId
    );
    if (friendInteractions.length === 0) return;

    setAnalyzingFriendId(friendId);
    setAnalysisError(null);

    const bioContext = targetFriend.dossier?.biography
      ? ` Biografia do perfil: "${targetFriend.dossier.biography}".`
      : '';
    const noteToUse =
      (overridePersonalNote ?? personalNotes[friendId] ?? '') + bioContext;

    try {
      const resp = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetName: targetFriend.name,
          targetHandle: targetFriend.handle,
          personalNote: noteToUse.trim(),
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
        throw new Error(
          data.message || 'Falha ao executar análise profunda com IA.'
        );
      }

      const mapHypothesis = (
        arr: NonNullable<typeof data.analysis>['thoughts'],
        prefix: string
      ): ProbabilityHypothesis[] =>
        (arr ?? []).map((h, i) => ({
          id: `ai-${prefix}-${i}-${Date.now()}`,
          label: h.label,
          probabilityPct: Math.max(
            1,
            Math.min(99, Math.round(h.probabilityPct))
          ),
          confidencePct: Math.max(
            1,
            Math.min(99, Math.round(h.confidencePct))
          ),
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
          emergingInterests: (data.analysis?.emergingInterests ?? []).map(
            (e) => ({
              topic: sanitizeCategory(e.topic),
              currentProbabilityPct: Math.max(
                1,
                Math.min(99, Math.round(e.currentProbabilityPct))
              ),
              growthDeltaPct: Math.round(e.growthDeltaPct),
              weeklySeries: [
                40,
                55,
                70,
                Math.max(
                  10,
                  Math.min(99, Math.round(e.currentProbabilityPct))
                ),
              ],
            })
          ),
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

  const navItems: Array<{
    id: NavTab;
    label: string;
    shortcut: string;
    icon: typeof BarChart3;
  }> = [
    { id: 'overview', label: 'Visão Geral', shortcut: 'Alt+1', icon: BarChart3 },
    { id: 'friends', label: 'Dossiers de Contas', shortcut: 'Alt+2', icon: Users },
    { id: 'signals', label: 'Sinais de Reels', shortcut: 'Alt+3', icon: Film },
    {
      id: 'collectors',
      label: 'Fontes de Dados & Recolha',
      shortcut: 'Alt+4',
      icon: Database,
    },
  ];

  const activeFriendName =
    activeTab === 'friends'
      ? friends.find((f) => f.id === selectedFriendId)?.name
      : undefined;

  return (
    <div className="min-h-screen bg-[#090B10] text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/70 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Cinematic Workspace Sidebar (260px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0D1017] border-r border-white/[0.08] flex flex-col justify-between transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 shrink-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col">
          <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.08]">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab('overview');
              }}
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
            >
              <div className="w-7 h-7 rounded-lg bg-amber-500 flex items-center justify-center text-slate-950 font-bold text-xs font-mono-tabular shadow-[0_0_16px_rgba(245,158,11,0.35)]">
                SG
              </div>
              <div>
                <span className="text-base font-bold tracking-tight text-slate-50 block leading-none">
                  SignalGram
                </span>
                <span className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400/90">
                  Behavioral Suite
                </span>
              </div>
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fechar menu"
              className="p-1.5 rounded-lg text-slate-400 hover:bg-white/[0.06] lg:hidden cursor-pointer"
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
              className="w-full h-9 px-3 flex items-center justify-between text-xs text-slate-400 bg-[#111622] border border-white/[0.08] rounded-lg hover:border-amber-500/40 hover:text-slate-100 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search
                  className="w-3.5 h-3.5 text-amber-400 shrink-0"
                  aria-hidden="true"
                />
                Comandos &amp; Contas...
              </span>
              <kbd className="font-mono-tabular text-[10px] text-slate-500">
                Ctrl+K
              </kbd>
            </button>
          </div>

          <nav
            aria-label="Navegação principal"
            className="p-4 flex flex-col gap-1.5"
          >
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
                  className={`w-full flex items-center justify-between px-3 py-2.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100 border border-transparent'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 truncate">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-amber-400' : 'text-slate-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="text-[10px] font-mono-tabular text-slate-600">
                    {item.shortcut}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/[0.08] bg-[#0B0E15] flex flex-col gap-3">
          <div className="text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-500">
                Estado da Telemetria
              </span>
              <Radio className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <p className="font-semibold text-slate-200 truncate">
              {accountStatus?.connected
                ? `Sessão: ${accountStatus.user?.username}`
                : friends.length > 0
                  ? 'Dossiers Reais Ativos'
                  : 'Aguardando Ingestão'}
            </p>
            <p className="text-[11px] font-mono-tabular text-slate-400">
              {friends.length} contas · {interactions.length} sinais · 0 stories
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setConnectModalOpen(true);
              setMobileMenuOpen(false);
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold bg-white/[0.04] border border-white/[0.1] rounded-lg text-slate-200 hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Instagram className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            Gerir Sessão Instagram
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action button on right */}
        <header className="h-16 bg-[#090B10]/90 backdrop-blur-md border-b border-white/[0.08] px-6 flex items-center justify-between gap-4 sm:gap-8 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu lateral"
              className="p-2 -ml-2 rounded-lg text-slate-400 hover:bg-white/[0.06] lg:hidden cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 font-mono-tabular text-xs uppercase tracking-wider whitespace-nowrap hidden sm:inline">
                SignalGram
              </span>
              <span
                aria-hidden="true"
                className="text-slate-700 hidden sm:inline"
              >
                /
              </span>
              <h1 className="font-bold text-slate-100 truncate">
                {TAB_LABELS[activeTab]}
              </h1>
              {activeFriendName && (
                <>
                  <span
                    aria-hidden="true"
                    className="text-slate-700 hidden sm:inline"
                  >
                    /
                  </span>
                  <span className="text-amber-400 font-medium truncate hidden sm:inline">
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
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Instagram className="w-3.5 h-3.5" aria-hidden="true" />
              {accountStatus?.connected
                ? accountStatus.user?.username
                : 'Ligar Sessão Instagram'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1400px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              analytics={analytics}
              friends={friends}
              filter={filter}
              onFilterChange={setFilter}
              onSelectFriendDossier={(fid) => {
                setSelectedFriendId(fid);
                setActiveTab('friends');
              }}
              onOpenConnect={() => setConnectModalOpen(true)}
              onOpenCollectors={() => setActiveTab('collectors')}
              instagramStatus={accountStatus}
            />
          )}

          {activeTab === 'friends' && (
            <FriendsView
              friendAnalyses={analytics.friendAnalyses}
              selectedFriendId={selectedFriendId}
              onSelectFriend={setSelectedFriendId}
              allInteractions={interactions}
              onRunGeminiAnalysis={handleRunAiAnalysis}
              analyzingFriendId={analyzingFriendId}
              aiError={analysisError}
              personalNotesByFriendId={personalNotes}
              onUpdatePersonalNote={handleUpdatePersonalNote}
              onScrapeAccountOnDemand={handleScrapeAccountOnDemand}
              scrapingUsername={scrapingUsername}
            />
          )}

          {activeTab === 'signals' && (
            <SignalsView
              interactions={interactions}
              friends={friends}
              onAddInteraction={handleAddInteraction}
              onDeleteInteraction={handleDeleteInteraction}
            />
          )}

          {activeTab === 'collectors' && (
            <CollectorsView
              status={collectorStatus}
              onRefreshStatus={fetchCollectorStatus}
              onSaveTargets={handleSaveTargets}
              onIngestPayload={handleIngestCollectorPayload}
              onScrapeAccountOnDemand={handleScrapeAccountOnDemand}
              scrapingUsername={scrapingUsername}
              scraperFeedback={scraperFeedback}
            />
          )}
        </main>
      </div>

      <ConnectModal
        isOpen={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
        accountStatus={accountStatus}
        collectorStatus={collectorStatus}
        onConnectBrowserSession={handleConnectBrowserSession}
        onConnectOAuth={handleConnectOAuth}
        onDisconnectAccount={handleDisconnectAccount}
        onSyncNow={fetchAccountStatus}
        onImportParsedData={handleImportParsedData}
        onIngestPayload={handleIngestCollectorPayload}
        onScrapeAccountOnDemand={handleScrapeAccountOnDemand}
        scrapingUsername={scrapingUsername}
        scraperFeedback={scraperFeedback}
        onSaveTargets={handleSaveTargets}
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
        onSetTimeframe={(days) =>
          setFilter((prev) => ({ ...prev, timeframeDays: days }))
        }
        onOpenConnect={() => setConnectModalOpen(true)}
        onExportCsv={() => handleExportCsv()}
        onClearData={handleClearAllRealData}
      />
    </div>
  );
}
