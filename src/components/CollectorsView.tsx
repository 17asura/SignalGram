import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Code2,
  Copy,
  Database,
  Heart,
  KeyRound,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  Repeat2,
  ShieldCheck,
  Terminal,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  CollectorIngestionStatus,
  FriendProfile,
  ReelInteraction,
  TargetFriendConfig,
} from '../types/analytics';
import {
  convertNormalizedEventsToInteractions,
  normalizeInstagramPayload,
  type CollectorSource,
  type NormalizedInstagramEvent,
} from '../utils/instagramNormalizer';

interface CollectorsViewProps {
  friends: FriendProfile[];
  interactions: ReelInteraction[];
  onIngestNormalizedData: (
    newInteractions: ReelInteraction[],
    discoveredFriends: FriendProfile[]
  ) => void;
}

const SAMPLE_DEVTOOLS_GRAPHQL_PAYLOAD = {
  url: 'https://www.instagram.com/graphql/query',
  operationName: 'PolarisClipsTabDesktopQuery',
  source: 'extension',
  reels_tray: [
    {
      id: 'story_ignored_991',
      reel_type: 'story_reel',
      product_type: 'story',
      expiring_at: 1899999999,
      user: { username: 'ines.martins' },
    },
  ],
  data: {
    xdt_api__v1__clips__home__connection_v2: {
      edges: [
        {
          node: {
            media: {
              pk: '3510987654321',
              code: 'C_REPOST_IMOBILIARIO_27',
              media_type: 2,
              product_type: 'clips',
              taken_at: Math.floor(Date.now() / 1000) - 1800,
              caption: {
                text: 'Guia definitivo para negociar spread de crédito habitação e comprar T2 em Lisboa em 2027 #imobiliario #creditohabitacao #financas #lisboa',
              },
              user: {
                pk: '44001',
                username: 'financas.portugal',
                full_name: 'Finanças & Imóveis PT',
              },
              clips_metadata: {
                music_info: {
                  music_asset_info: {
                    title: 'Focus Instrumental',
                    display_artist: 'Ambient Lab',
                  },
                },
              },
              repost_context: {
                is_repost: true,
                repost_note: 'Meta para o próximo trimestre!',
                reposted_by: {
                  pk: '101',
                  username: 'ines.martins',
                  full_name: 'Inês Martins',
                },
              },
              facepile_top_likers: [
                {
                  pk: '102',
                  username: 'tiago.ferreira',
                  full_name: 'Tiago Ferreira',
                },
              ],
              preview_comments: [
                {
                  pk: '98001',
                  text: 'Já pedi simulação em dois bancos esta semana, as taxas mistas estão muito competitivas.',
                  created_at: Math.floor(Date.now() / 1000) - 1200,
                  user: {
                    pk: '101',
                    username: 'ines.martins',
                    full_name: 'Inês Martins',
                  },
                },
              ],
            },
          },
        },
        {
          node: {
            media: {
              pk: '3510987654999',
              code: 'C_SAAS_AGENTS_AI',
              media_type: 2,
              product_type: 'clips',
              taken_at: Math.floor(Date.now() / 1000) - 3600,
              caption: {
                text: 'Arquitetura prática para lançar um Micro-SaaS B2B com agentes autónomos e Stripe #saas #empreendedorismo #ia #startup',
              },
              user: {
                pk: '44002',
                username: 'indie.founders.pt',
                full_name: 'Indie Founders Portugal',
              },
              clips_metadata: {
                original_sound_info: {
                  original_audio_title: 'Áudio original — indie.founders.pt',
                },
              },
              repost_context: {
                is_repost: true,
                reposted_by: {
                  pk: '102',
                  username: 'tiago.ferreira',
                  full_name: 'Tiago Ferreira',
                },
              },
              preview_comments: [
                {
                  pk: '98002',
                  text: 'A finalizar o MVP este fim de semana para abrir beta privada.',
                  created_at: Math.floor(Date.now() / 1000) - 2400,
                  user: {
                    pk: '102',
                    username: 'tiago.ferreira',
                    full_name: 'Tiago Ferreira',
                  },
                },
              ],
            },
          },
        },
      ],
    },
  },
};

export function CollectorsView({
  friends,
  interactions,
  onIngestNormalizedData,
}: CollectorsViewProps) {
  const [status, setStatus] = useState<CollectorIngestionStatus | null>(null);
  const [targets, setTargets] = useState<TargetFriendConfig[]>([]);
  const [isLoadingStatus, setIsLoadingStatus] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  // New Target Friend form state
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPriority, setNewPriority] = useState<'high' | 'normal'>('high');
  const [targetError, setTargetError] = useState<string | null>(null);
  const [targetSuccess, setTargetSuccess] = useState<string | null>(null);

  // DevTools JSON Parser Debug Sandbox state
  const [debugJsonInput, setDebugJsonInput] = useState('');
  const [debugSource, setDebugSource] = useState<CollectorSource>('extension');
  const [debugEvents, setDebugEvents] = useState<NormalizedInstagramEvent[]>([]);
  const [debugStoriesDiscarded, setDebugStoriesDiscarded] = useState(0);
  const [debugDuplicatesSkipped, setDebugDuplicatesSkipped] = useState(0);
  const [debugError, setDebugError] = useState<string | null>(null);
  const [debugSuccess, setDebugSuccess] = useState<string | null>(null);
  const [isTestingIngest, setIsTestingIngest] = useState(false);

  const fetchCollectorStatus = useCallback(async () => {
    setIsLoadingStatus(true);
    try {
      const resp = await fetch('/api/ingest/status');
      if (!resp.ok) return;
      const data = (await resp.json()) as CollectorIngestionStatus & {
        recentEvents?: NormalizedInstagramEvent[];
        interactions?: ReelInteraction[];
        friendsDiscovered?: FriendProfile[];
      };
      setStatus({
        localToken: data.localToken,
        lastSyncAt: data.lastSyncAt,
        lastSource: data.lastSource,
        counts: data.counts,
        targets: data.targets ?? [],
      });
      setTargets(data.targets ?? []);
      if (Array.isArray(data.recentEvents) && data.recentEvents.length > 0 && debugEvents.length === 0) {
        setDebugEvents(data.recentEvents.slice(0, 15));
      }
      if (
        (Array.isArray(data.interactions) && data.interactions.length > 0) ||
        (Array.isArray(data.friendsDiscovered) && data.friendsDiscovered.length > 0)
      ) {
        onIngestNormalizedData(data.interactions ?? [], data.friendsDiscovered ?? []);
      }
    } catch {
      // Ignore network errors
    } finally {
      setIsLoadingStatus(false);
    }
  }, [debugEvents.length, onIngestNormalizedData]);

  useEffect(() => {
    void fetchCollectorStatus();
  }, [fetchCollectorStatus]);

  // Compute combined counters from both backend collector store and active frontend interactions
  const repostCount = Math.max(
    status?.counts.repost ?? 0,
    interactions.filter((i) => i.interactionType === 'repost').length
  );
  const commentCount = Math.max(
    status?.counts.comment ?? 0,
    interactions.filter((i) => i.interactionType === 'comment').length
  );
  const likeCount = Math.max(
    status?.counts.like ?? 0,
    interactions.filter((i) => i.interactionType === 'like').length
  );
  const storiesDiscardedCount =
    (status?.counts.storiesDiscarded ?? 0) + debugStoriesDiscarded;

  const handleCopyToken = async () => {
    if (!status?.localToken) return;
    try {
      await navigator.clipboard.writeText(status.localToken);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const saveTargetsList = async (nextTargets: TargetFriendConfig[]) => {
    setTargets(nextTargets);
    try {
      const resp = await fetch('/api/config/targets', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ targets: nextTargets }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { targets?: TargetFriendConfig[] };
        if (Array.isArray(data.targets)) {
          setTargets(data.targets);
        }
      }
    } catch {
      // Keep optimistic update
    }
  };

  const handleAddTargetFriend = async (e: FormEvent) => {
    e.preventDefault();
    setTargetError(null);
    setTargetSuccess(null);

    const cleanedUsername = newUsername.trim().replace(/^@+/, '').toLowerCase();
    if (!cleanedUsername || !/^[a-z0-9._]{2,30}$/i.test(cleanedUsername)) {
      setTargetError('Indique um @username válido do Instagram (apenas letras, números, "." ou "_").');
      return;
    }
    if (targets.some((t) => t.username.toLowerCase() === cleanedUsername)) {
      setTargetError(`O perfil @${cleanedUsername} já está na lista de monitorização.`);
      return;
    }

    const added: TargetFriendConfig = {
      username: cleanedUsername,
      displayName: newDisplayName.trim() || cleanedUsername,
      priority: newPriority,
      enabled: true,
      addedAt: new Date().toISOString(),
    };

    const next = [...targets, added];
    await saveTargetsList(next);
    setNewUsername('');
    setNewDisplayName('');
    setTargetSuccess(
      `@${cleanedUsername} adicionado aos alvos sincronizados em GET /api/config/targets.`
    );
  };

  const handleToggleTarget = async (username: string) => {
    const next = targets.map((t) =>
      t.username === username ? { ...t, enabled: !t.enabled } : t
    );
    await saveTargetsList(next);
  };

  const handleDeleteTarget = async (username: string) => {
    const next = targets.filter((t) => t.username !== username);
    await saveTargetsList(next);
  };

  const handleSyncExistingFriendsToTargets = async () => {
    const existingSet = new Set(targets.map((t) => t.username.toLowerCase()));
    const merged = [...targets];
    for (const f of friends) {
      const uname = f.handle.replace(/^@+/, '').toLowerCase();
      if (uname && !existingSet.has(uname)) {
        existingSet.add(uname);
        merged.push({
          username: uname,
          displayName: f.name,
          priority: 'high',
          enabled: true,
          addedAt: new Date().toISOString(),
        });
      }
    }
    await saveTargetsList(merged);
    setTargetSuccess(`${merged.length} amigos sincronizados com GET /api/config/targets.`);
  };

  const handleLoadSamplePayload = () => {
    setDebugError(null);
    setDebugSuccess(null);
    setDebugJsonInput(JSON.stringify(SAMPLE_DEVTOOLS_GRAPHQL_PAYLOAD, null, 2));
  };

  const handleTestAndIngestJson = async () => {
    setDebugError(null);
    setDebugSuccess(null);

    const trimmed = debugJsonInput.trim();
    if (!trimmed) {
      setDebugError(
        'Cole um payload JSON capturado no DevTools (/graphql/query ou /api/v1/) ou carregue o exemplo realista.'
      );
      return;
    }

    let parsedObj: unknown;
    try {
      parsedObj = JSON.parse(trimmed);
    } catch {
      setDebugError('JSON mal formatado. Verifique se copiou a resposta completa do DevTools.');
      return;
    }

    setIsTestingIngest(true);
    try {
      // 1. Testar localmente com instagramNormalizer para feedback imediato
      const localNorm = normalizeInstagramPayload(parsedObj, { source: debugSource });
      setDebugStoriesDiscarded(localNorm.storiesDiscardedCount);
      setDebugDuplicatesSkipped(localNorm.duplicatesSkippedCount);

      // 2. Enviar também para POST /api/ingest/instagram com o token local
      const resp = await fetch('/api/ingest/instagram', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(status?.localToken ? { 'X-Ingest-Token': status.localToken } : {}),
        },
        body: JSON.stringify({
          source: debugSource,
          payload: parsedObj,
        }),
      });

      if (resp.ok) {
        const serverData = (await resp.json()) as {
          extractedCount: number;
          storiesDiscardedCount: number;
          duplicatesSkippedCount: number;
          events: NormalizedInstagramEvent[];
          interactions: ReelInteraction[];
          friendsDiscovered: FriendProfile[];
          counts: CollectorIngestionStatus['counts'];
          lastSyncAt: string;
          lastSource: CollectorSource;
        };

        const displayEvents =
          serverData.events.length > 0 ? serverData.events : localNorm.events;
        const displayInteractions =
          serverData.interactions.length > 0
            ? serverData.interactions
            : convertNormalizedEventsToInteractions(localNorm.events);
        const displayFriends =
          serverData.friendsDiscovered.length > 0
            ? serverData.friendsDiscovered
            : localNorm.friendsDiscovered;

        setDebugEvents(displayEvents);
        onIngestNormalizedData(displayInteractions, displayFriends);
        await fetchCollectorStatus();

        if (displayEvents.length === 0 && localNorm.storiesDiscardedCount > 0) {
          setDebugSuccess(
            `Filtro estrito validado: ${localNorm.storiesDiscardedCount} objeto(s) de Stories foram descartados e 0 Stories foram armazenados.`
          );
        } else if (displayEvents.length === 0) {
          setDebugError(
            'Nenhum evento de Repost, Comentário ou Gosto encontrado neste JSON.'
          );
        } else {
          setDebugSuccess(
            `Extraídos ${displayEvents.length} eventos estruturados (${
              displayEvents.filter((e) => e.interactionType === 'repost').length
            } Reposts, ${
              displayEvents.filter((e) => e.interactionType === 'comment').length
            } Comentários, ${
              displayEvents.filter((e) => e.interactionType === 'like').length
            } Gostos)${
              localNorm.storiesDiscardedCount > 0
                ? ` · ${localNorm.storiesDiscardedCount} Story(ies) descartado(s)`
                : ''
            }. Motor probabilístico atualizado!`
          );
        }
      } else {
        // Fallback local se o servidor devolver erro
        const localInteractions = convertNormalizedEventsToInteractions(localNorm.events);
        setDebugEvents(localNorm.events);
        if (localInteractions.length > 0) {
          onIngestNormalizedData(localInteractions, localNorm.friendsDiscovered);
          setDebugSuccess(
            `Normalizados ${localNorm.events.length} eventos localmente e enviados para o motor de previsão.`
          );
        } else {
          setDebugError('Não foi possível extrair eventos válidos do JSON fornecido.');
        }
      }
    } catch {
      const localNorm = normalizeInstagramPayload(parsedObj, { source: debugSource });
      const localInteractions = convertNormalizedEventsToInteractions(localNorm.events);
      setDebugEvents(localNorm.events);
      if (localInteractions.length > 0) {
        onIngestNormalizedData(localInteractions, localNorm.friendsDiscovered);
        setDebugSuccess(`Normalizados ${localNorm.events.length} eventos localmente.`);
      }
    } finally {
      setIsTestingIngest(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 animate-view-enter">
      {/* Top Status & Counters Strip (Reposts, Comentários, Gostos — ZERO Stories) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Republicações (Reposts)</p>
            <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
              <Repeat2 className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p
            data-testid="counter-reposts"
            className="text-2xl font-semibold text-indigo-600 font-mono tabular-nums mt-2"
          >
            {repostCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Sinal determinístico forte (peso 4.2×)
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Comentários em Reels/Posts</p>
            <span className="p-1.5 rounded-lg bg-teal-50 text-teal-700">
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p
            data-testid="counter-comments"
            className="text-2xl font-semibold text-teal-700 font-mono tabular-nums mt-2"
          >
            {commentCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Sinal verbal determinístico (peso 2.9×)
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Gostos em Reels/Posts</p>
            <span className="p-1.5 rounded-lg bg-amber-50 text-amber-700">
              <Heart className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p
            data-testid="counter-likes"
            className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-2"
          >
            {likeCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Sinal complementar social (peso 1.0×)
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Estado da Última Recolha</p>
            <span className="p-1.5 rounded-lg bg-slate-100 text-slate-700">
              <ShieldCheck className="w-4 h-4 text-teal-600" aria-hidden="true" />
            </span>
          </div>
          <p className="text-sm font-semibold text-slate-900 mt-2 truncate">
            {status?.lastSyncAt
              ? `Sincronizado às ${new Date(status.lastSyncAt).toLocaleTimeString('pt-PT')}`
              : 'Pronto para receber eventos'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Fonte:{' '}
            <span className="font-mono font-medium text-slate-700">
              {status?.lastSource === 'playwright'
                ? 'Playwright Worker'
                : status?.lastSource === 'extension'
                  ? 'Chrome Extension MV3'
                  : 'Local / Aguardando'}
            </span>
            {storiesDiscardedCount > 0 ? ` · ${storiesDiscardedCount} filtrados` : ''}
          </p>
        </div>
      </div>

      {/* Token Authentication & Endpoint Configuration Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-indigo-600" aria-hidden="true" />
              Endpoint Local de Ingestão & Token de Autenticação dos Coletores
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Configure este URL e token na Extensão Chrome (
              <code className="font-mono">/collectors/chrome-extension/</code>) e no Worker
              Autónomo Playwright (<code className="font-mono">/collectors/playwright-worker/</code>
              ).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchCollectorStatus()}
            disabled={isLoadingStatus}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-fast"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoadingStatus ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Atualizar Estado
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col gap-1">
            <span className="text-[11px] font-medium text-slate-500">
              Endpoint de Ingestão (POST)
            </span>
            <code className="text-xs font-mono font-semibold text-slate-900 select-all">
              POST /api/ingest/instagram
            </code>
            <span className="text-[11px] text-slate-500 mt-0.5">
              Aceita payloads brutos de <code className="font-mono">/graphql/query</code> e{' '}
              <code className="font-mono">/api/v1/</code>
            </span>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col gap-1">
            <span className="text-[11px] font-medium text-slate-500">
              Endpoint de Alvos Monitorizados (GET)
            </span>
            <code className="text-xs font-mono font-semibold text-slate-900 select-all">
              GET /api/config/targets
            </code>
            <span className="text-[11px] text-slate-500 mt-0.5">
              Sincroniza a lista de amigos prioritários com os coletores
            </span>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500">
                Token Local (<code className="font-mono">X-Ingest-Token</code>)
              </span>
              <button
                type="button"
                onClick={handleCopyToken}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
              >
                {copiedToken ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-teal-600" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar Token
                  </>
                )}
              </button>
            </div>
            <code
              data-testid="local-ingest-token"
              className="text-xs font-mono font-semibold text-indigo-950 bg-indigo-50/80 border border-indigo-200 px-2.5 py-1.5 rounded select-all truncate"
            >
              {status?.localToken ?? 'A carregar token...'}
            </code>
          </div>
        </div>
      </div>

      {/* Two-Column Grid: Priority Monitored Friends (Left) & Collector Architecture Summary (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Monitored Friends Target List */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-600" aria-hidden="true" />
                Amigos Prioritários Monitorizados ({targets.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Lista sincronizada via <code className="font-mono">GET /api/config/targets</code>{' '}
                para recolha agendada da aba de Reposts e interações
              </p>
            </div>
            {friends.length > 0 && (
              <button
                type="button"
                onClick={() => void handleSyncExistingFriendsToTargets()}
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-fast"
              >
                Importar Amigos Atuais ({friends.length})
              </button>
            )}
          </div>

          <form
            onSubmit={handleAddTargetFriend}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pt-1"
          >
            <div className="sm:col-span-4 flex flex-col gap-1">
              <label htmlFor="target-username" className="text-xs font-medium text-slate-700">
                Username do Amigo
              </label>
              <input
                id="target-username"
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="ex.: mariana.silva"
                className="h-9 px-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div className="sm:col-span-4 flex flex-col gap-1">
              <label htmlFor="target-display-name" className="text-xs font-medium text-slate-700">
                Nome (opcional)
              </label>
              <input
                id="target-display-name"
                type="text"
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder="ex.: Mariana Silva"
                className="h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div className="sm:col-span-2 flex flex-col gap-1">
              <label htmlFor="target-priority" className="text-xs font-medium text-slate-700">
                Prioridade
              </label>
              <select
                id="target-priority"
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as 'high' | 'normal')}
                className="h-9 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                <option value="high">Alta</option>
                <option value="normal">Normal</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-fast whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Adicionar
              </button>
            </div>
          </form>

          {targetError && (
            <p
              role="alert"
              className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
            >
              {targetError}
            </p>
          )}
          {targetSuccess && (
            <p className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
              {targetSuccess}
            </p>
          )}

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden max-h-72 overflow-y-auto">
            {targets.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">
                Nenhum amigo prioritário configurado ainda. Adicione acima os @usernames que a
                Extensão Chrome e o Worker Playwright devem monitorizar (10–20 perfis recomendados).
              </p>
            ) : (
              targets.map((target) => (
                <div
                  key={target.username}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={target.enabled}
                      onChange={() => void handleToggleTarget(target.username)}
                      aria-label={`Ativar monitorização de @${target.username}`}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {target.displayName || target.username}{' '}
                        <span className="font-mono font-normal text-slate-500">
                          @{target.username}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Prioridade: {target.priority === 'high' ? 'Alta (1–2x/dia)' : 'Normal'}
                        {target.lastCheckedAt
                          ? ` · Última verificação: ${new Date(
                              target.lastCheckedAt
                            ).toLocaleTimeString('pt-PT')}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteTarget(target.username)}
                    aria-label={`Remover alvo @${target.username}`}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 transition-fast"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Collectors Quick Guide Card */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-indigo-600" aria-hidden="true" />
              Coletores Automatizados Incluídos
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Documentação completa em <code className="font-mono">/README_COLLECTORS.md</code>
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col gap-1.5">
            <p className="text-xs font-semibold text-slate-900">
              1. Extensão Chrome MV3 (<code className="font-mono">/collectors/chrome-extension/</code>)
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Interceção passiva em <code className="font-mono">world: "MAIN"</code> de{' '}
              <code className="font-mono">/graphql/query</code> e{' '}
              <code className="font-mono">/api/v1/</code> + recolha agendada via{' '}
              <code className="font-mono">chrome.alarms</code> na aba de <strong>Reposts</strong>{' '}
              dos amigos prioritários.
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col gap-1.5">
            <p className="text-xs font-semibold text-slate-900">
              2. Worker Playwright (<code className="font-mono">/collectors/playwright-worker/</code>)
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Sessão persistente (<code className="font-mono">launchPersistentContext</code>) com
              captura passiva via <code className="font-mono">page.on('response')</code>: Job
              determinístico de Reposts/Perfis (1–2x/dia) + Job oportunista em{' '}
              <code className="font-mono">/reels/</code> (3–5 min, pausas de 4–15s) e paragem
              imediata em checkpoints.
            </p>
          </div>

          <div className="p-3 rounded-lg bg-teal-50/70 border border-teal-200 text-xs text-teal-900 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong>Ponderação Analítica:</strong> Republicações (Reposts) e Comentários recebem
              peso determinístico superior (2.9× a 4.2×) face a Gostos isolados (1.0×) no cálculo
              de pensamentos e planos a 30–90 dias.
            </span>
          </div>
        </div>
      </div>

      {/* DevTools Raw JSON Test & Debug Area */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Code2 className="w-4 h-4 text-indigo-600" aria-hidden="true" />
              Consola de Teste & Debug do Normalizador (DevTools JSON)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Cole aqui qualquer resposta JSON bruta capturada na aba Network do DevTools (
              <code className="font-mono">/graphql/query</code> ou{' '}
              <code className="font-mono">/api/v1/</code>) para testar o{' '}
              <code className="font-mono">instagramNormalizer</code> e{' '}
              <code className="font-mono">instagramParserConfig</code> e ingerir os eventos
              extraídos imediatamente.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Fonte simulada do coletor"
              value={debugSource}
              onChange={(e) => setDebugSource(e.target.value as CollectorSource)}
              className="h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
            >
              <option value="extension">Fonte: Chrome Extension</option>
              <option value="playwright">Fonte: Playwright Worker</option>
            </select>

            <button
              type="button"
              onClick={handleLoadSamplePayload}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-fast"
            >
              <Database className="w-3.5 h-3.5" aria-hidden="true" />
              Carregar JSON GraphQL de Exemplo
            </button>

            <button
              type="button"
              disabled={isTestingIngest}
              onClick={() => void handleTestAndIngestJson()}
              className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-fast"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              {isTestingIngest ? 'A processar JSON...' : 'Testar Parser & Ingerir Eventos'}
            </button>
          </div>
        </div>

        <textarea
          aria-label="JSON capturado no DevTools para teste do parser"
          rows={7}
          value={debugJsonInput}
          onChange={(e) => setDebugJsonInput(e.target.value)}
          placeholder='Cole aqui o JSON bruto de /graphql/query ou /api/v1/clips/ (ex.: {"data": {"xdt_api__v1__clips__home__connection_v2": ...}})...'
          className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
        />

        {debugError && (
          <p
            role="alert"
            className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5"
          >
            {debugError}
          </p>
        )}

        {debugSuccess && (
          <p
            data-testid="debug-parser-success"
            className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3.5 py-2.5"
          >
            {debugSuccess}
          </p>
        )}

        {/* Extracted Structured Events Table */}
        {debugEvents.length > 0 && (
          <div className="border border-slate-200 rounded-lg overflow-hidden mt-1">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900">
                Eventos Estruturados Extraídos ({debugEvents.length})
              </span>
              <span className="font-mono text-slate-500">
                Duplicados ignorados: {debugDuplicatesSkipped} · Filtrados por regra de âmbito:{' '}
                {debugStoriesDiscarded}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/60 text-[11px] text-slate-500">
                    <th className="py-2.5 px-3">Amigo</th>
                    <th className="py-2.5 px-3">Tipo</th>
                    <th className="py-2.5 px-3">Media</th>
                    <th className="py-2.5 px-3">Legenda / Comentário / Áudio</th>
                    <th className="py-2.5 px-3">Criador</th>
                    <th className="py-2.5 px-3">Fonte</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {debugEvents.map((evt) => (
                    <tr key={evt.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        @{evt.friendUsername}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                            evt.interactionType === 'repost'
                              ? 'bg-indigo-50 text-indigo-700'
                              : evt.interactionType === 'comment'
                                ? 'bg-teal-50 text-teal-800'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {evt.interactionType.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {evt.mediaType.toUpperCase()} · {evt.mediaId}
                      </td>
                      <td className="py-2.5 px-3 max-w-md">
                        <p className="text-slate-900 truncate">{evt.caption}</p>
                        {evt.commentText && (
                          <p className="text-teal-700 font-medium truncate mt-0.5">
                            Comentário/Nota: "{evt.commentText}"
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                          {evt.audioTitle && <span>Áudio: {evt.audioTitle}</span>}
                          {evt.hashtags.length > 0 && <span>{evt.hashtags.join(' ')}</span>}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                        @{evt.creatorUsername}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                        {evt.source}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
