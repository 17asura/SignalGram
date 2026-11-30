import React, { useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Database,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
  UserSearch,
} from 'lucide-react';
import type {
  CollectorIngestionStatus,
  FriendProfile,
  ReelInteraction,
  TargetFriendConfig,
} from '../types/analytics.ts';

interface CollectorsViewProps {
  status: CollectorIngestionStatus | null;
  onRefreshStatus: () => Promise<void>;
  onSaveTargets: (targets: TargetFriendConfig[]) => Promise<void>;
  onIngestPayload: (
    rawJson: string,
    source: 'extension' | 'playwright' | 'account_scraper'
  ) => Promise<{
    ok: boolean;
    extractedCount: number;
    storiesDiscardedCount: number;
    duplicatesSkippedCount: number;
    interactions: ReelInteraction[];
    friendsDiscovered: FriendProfile[];
    error?: string;
  }>;
  onScrapeAccountOnDemand?: (username: string) => Promise<void>;
  scrapingUsername?: string | null;
  scraperFeedback?: string | null;
}

/**
 * Payload minucioso no formato exato do `data-scrape/instagram-account-scraper` + `/api/v1/users/web_profile_info/`,
 * contendo Dossier de Perfil Completo (biografia, seguidores, categoria profissional, links),
 * Reels/Posts com playCount, likesCount, commentsCount, geolocalização, menções, hashtags,
 * além de um objeto `reels_tray` para comprovar a filtragem e exclusão estrita de Stories.
 */
const ACCOUNT_SCRAPER_SAMPLE_PAYLOAD = JSON.stringify(
  [
    {
      id: '482910384',
      username: 'ines.martins.arq',
      fullName: 'Inês Martins · Arquitetura & Design',
      biography:
        'Arquitetura sustentável, reabilitação urbana & viagens de estudo ✈️ Lisboa ↔ Quioto · Founder @atelier.inesmartins #arquitetura #japao',
      externalUrl: 'https://atelier-inesmartins.pt',
      followersCount: 14820,
      followsCount: 642,
      postsCount: 184,
      isVerified: true,
      isPrivate: false,
      isBusinessAccount: true,
      businessCategoryName: 'Architectural Designer',
      reels_tray: [
        {
          id: 'story_blocked_991',
          product_type: 'story',
          expiring_at: 1796000000,
        },
      ],
      latestPosts: [
        {
          id: '351928374610',
          shortCode: 'DC9xKyotoArq',
          type: 'Video',
          productType: 'clips',
          caption:
            'A preparar a mudança temporária para Quioto no próximo trimestre para estudar carpintaria tradicional japonesa e arquitetura minimalista em madeira com @kenengo_studio #japao #quioto #arquitetura #mudanca',
          timestamp: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
          likesCount: 1840,
          commentsCount: 94,
          videoPlayCount: 28450,
          videoDuration: 42,
          locationName: 'Kyoto, Japan',
          audioTitle: 'Ryuichi Sakamoto — Merry Christmas Mr. Lawrence',
          ownerUsername: 'ines.martins.arq',
          mentions: ['@kenengo_studio', '@tiago.ferreira.dev'],
          hashtags: ['#japao', '#quioto', '#arquitetura', '#mudanca'],
          isRepost: true,
          latestComments: [
            {
              id: 'c_901',
              text: 'Vou reservar o voo para irmos ver os ateliers em outubro! @ines.martins.arq',
              timestamp: new Date(Date.now() - 90 * 60 * 1000).toISOString(),
              ownerUsername: 'tiago.ferreira.dev',
              ownerFullName: 'Tiago Ferreira',
              likesCount: 19,
            },
          ],
        },
        {
          id: '351928374999',
          shortCode: 'DC8xLisboaLoft',
          type: 'Sidecar',
          productType: 'carousel_container',
          caption:
            'Simulação de crédito habitação e remodelação integral de loft T2 em Alcântara. A avaliar propostas de empreiteiros para fechar obra em 60 dias. #imobiliario #remodelacao #lisboa #investimento',
          timestamp: new Date(Date.now() - 18 * 3600 * 1000).toISOString(),
          likesCount: 920,
          commentsCount: 41,
          locationName: 'Alcântara, Lisboa',
          ownerUsername: 'ines.martins.arq',
          childPosts: [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }],
          latestLikers: [
            {
              username: 'diogo.costa.fin',
              full_name: 'Diogo Costa · Wealth & Real Estate',
            },
          ],
        },
      ],
    },
    {
      id: '591029381',
      username: 'tiago.ferreira.dev',
      fullName: 'Tiago Ferreira · AI & Systems',
      biography:
        'Staff AI Engineer · A construir agentes autónomos B2B & infraestrutura distribuída ⚡ Maratonista sub-3h 🏃‍♂️ #ai #saas #hyrox',
      externalUrl: 'https://github.com/tiagoferreira',
      followersCount: 9340,
      followsCount: 410,
      postsCount: 96,
      isVerified: false,
      isBusinessAccount: true,
      businessCategoryName: 'Science, Technology & Engineering',
      latestPosts: [
        {
          id: '351999111222',
          shortCode: 'DC9xAgentStack',
          type: 'Video',
          productType: 'clips',
          caption:
            'A testar a nova arquitetura do nosso micro-SaaS de automação com agentes LLM em produção. Lançamento da beta fechada para primeiros clientes B2B no próximo mês! @diogo.costa.fin #ai #saas #startup #founder',
          timestamp: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
          likesCount: 1120,
          commentsCount: 68,
          videoPlayCount: 19300,
          videoDuration: 55,
          locationName: 'Hub Criativo do Beato, Lisboa',
          audioTitle: 'Original Audio — tiago.ferreira.dev',
          ownerUsername: 'tiago.ferreira.dev',
          isRepost: true,
          latestComments: [
            {
              id: 'c_905',
              text: 'Conta comigo para estruturar a ronda pre-seed e o modelo financeiro!',
              timestamp: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
              ownerUsername: 'diogo.costa.fin',
              ownerFullName: 'Diogo Costa · Wealth & Real Estate',
              likesCount: 14,
            },
          ],
        },
      ],
    },
  ],
  null,
  2
);

export const CollectorsView: React.FC<CollectorsViewProps> = ({
  status,
  onRefreshStatus,
  onSaveTargets,
  onIngestPayload,
  onScrapeAccountOnDemand,
  scrapingUsername,
  scraperFeedback,
}) => {
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [scrapeHandleInput, setScrapeHandleInput] = useState('');
  const [rawJsonInput, setRawJsonInput] = useState(ACCOUNT_SCRAPER_SAMPLE_PAYLOAD);
  const [selectedSource, setSelectedSource] = useState<
    'account_scraper' | 'extension' | 'playwright'
  >('account_scraper');
  const [isIngesting, setIsIngesting] = useState(false);
  const [ingestFeedback, setIngestFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const targets = status?.targets ?? [];

  const handleCopyToken = async () => {
    if (!status?.localToken) return;
    try {
      await navigator.clipboard.writeText(status.localToken);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleAddTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newUsername.trim().replace(/^@+/, '').toLowerCase();
    if (!clean) return;
    if (targets.some((t) => t.username === clean)) return;

    const updated: TargetFriendConfig[] = [
      ...targets,
      {
        username: clean,
        displayName: newDisplayName.trim() || clean,
        priority: 'high',
        enabled: true,
        addedAt: new Date().toISOString(),
      },
    ];
    await onSaveTargets(updated);
    setNewUsername('');
    setNewDisplayName('');
  };

  const handleRemoveTarget = async (username: string) => {
    const updated = targets.filter((t) => t.username !== username);
    await onSaveTargets(updated);
  };

  const handleRunNormalizer = async () => {
    if (!rawJsonInput.trim()) return;
    setIsIngesting(true);
    setIngestFeedback(null);
    try {
      const res = await onIngestPayload(rawJsonInput, selectedSource);
      if (res.ok) {
        setIngestFeedback({
          type: 'success',
          text: `Extração minuciosa concluída: ${res.friendsDiscovered.length} dossiers de conta atualizados · ${res.extractedCount} novos eventos (Reposts/Comentários/Gostos) · ${res.storiesDiscardedCount} Stories bloqueados e descartados.`,
        });
      } else {
        setIngestFeedback({
          type: 'error',
          text: res.error || 'Falha ao normalizar payload JSON.',
        });
      }
    } finally {
      setIsIngesting(false);
    }
  };

  const handleLiveAccountScrape = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = scrapeHandleInput.trim().replace(/^@+/, '');
    if (!clean || !onScrapeAccountOnDemand) return;
    await onScrapeAccountOnDemand(clean);
  };

  return (
    <div className="space-y-6">
      {/* Architecture Header & Telemetry Status */}
      <section className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="text-[10px] font-mono-tabular uppercase tracking-[0.18em] text-amber-400">
               ARQUITETURA DE RECOLHA HÍBRIDA · DATA-SCRAPE / INSTAGRAM-ACCOUNT-SCRAPER
            </div>
            <h2 className="text-xl font-bold text-slate-50 tracking-tight">
              Scraper Minucioso de Contas, Extensão Passiva MV3 &amp; Worker Playwright
            </h2>
            <p className="text-xs text-slate-400 mt-1 max-w-3xl">
              Extração estruturada em 4 camadas (Dossier de Perfil, Publicações/Carrosséis,
              Reels/Áudio/Plays e Árvores de Comentários/Likers) com bloqueio determinístico
              de Stories (<span className="font-mono-tabular text-slate-300">reels_tray</span>,{' '}
              <span className="font-mono-tabular text-slate-300">reels_media</span>,{' '}
              <span className="font-mono-tabular text-slate-300">story</span>).
            </p>
          </div>

          <button
            type="button"
            onClick={onRefreshStatus}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 border border-white/[0.1] transition-colors cursor-pointer self-start lg:self-center whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
            Atualizar Telemetria
          </button>
        </div>

        {/* Telemetry Counters Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-3 border-t border-white/[0.07]">
          <div className="bg-[#111622] border border-white/[0.06] rounded-lg p-3">
            <div className="text-[10px] font-mono-tabular uppercase text-slate-400">
              Total Eventos
            </div>
            <div className="text-lg font-bold font-mono-tabular text-slate-100 mt-0.5">
              {status?.counts.total ?? 0}
            </div>
          </div>

          <div className="bg-[#111622] border border-white/[0.06] rounded-lg p-3">
            <div className="text-[10px] font-mono-tabular uppercase text-amber-400">
              Reposts (4.2x)
            </div>
            <div className="text-lg font-bold font-mono-tabular text-amber-400 mt-0.5">
              {status?.counts.repost ?? 0}
            </div>
          </div>

          <div className="bg-[#111622] border border-white/[0.06] rounded-lg p-3">
            <div className="text-[10px] font-mono-tabular uppercase text-indigo-300">
              Comentários (2.9x)
            </div>
            <div className="text-lg font-bold font-mono-tabular text-indigo-400 mt-0.5">
              {status?.counts.comment ?? 0}
            </div>
          </div>

          <div className="bg-[#111622] border border-white/[0.06] rounded-lg p-3">
            <div className="text-[10px] font-mono-tabular uppercase text-slate-400">
              Gostos (1.0x)
            </div>
            <div className="text-lg font-bold font-mono-tabular text-slate-200 mt-0.5">
              {status?.counts.like ?? 0}
            </div>
          </div>

          <div className="bg-[#111622] border border-emerald-500/20 rounded-lg p-3">
            <div className="text-[10px] font-mono-tabular uppercase text-emerald-400">
              Stories Descartados
            </div>
            <div className="text-lg font-bold font-mono-tabular text-emerald-400 mt-0.5">
              {status?.counts.storiesDiscarded ?? 0}
            </div>
          </div>

          <div className="bg-[#111622] border border-white/[0.06] rounded-lg p-3">
            <div className="text-[10px] font-mono-tabular uppercase text-slate-400">
              Deduplicados
            </div>
            <div className="text-lg font-bold font-mono-tabular text-slate-400 mt-0.5">
              {status?.counts.duplicatesSkipped ?? 0}
            </div>
          </div>
        </div>
      </section>

      {/* Live On-Demand Account Scraper Panel + Target Roster */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* On-Demand Account Scraper (`POST /api/scraper/account`) */}
        <section className="lg:col-span-6 bg-[#0E121A] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="border-b border-white/[0.07] pb-3">
            <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400">
              INSPEÇÃO DIRETA DE PERFIL (WEB_PROFILE_INFO + USER FEED)
            </div>
            <h3 className="text-base font-bold text-slate-100">
              Scraper Minucioso de Conta por @Username
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Extrai biografia, seguidores, categoria profissional, links externos, últimos
              Reels, contagens de plays/likes/comentários, geolocalizações e menções.
            </p>
          </div>

          <form onSubmit={handleLiveAccountScrape} className="flex items-center gap-2.5">
            <div className="relative flex-1">
              <UserSearch className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={scrapeHandleInput}
                onChange={(e) => setScrapeHandleInput(e.target.value)}
                placeholder="Ex.: @ines.martins.arq ou tiago.ferreira.dev"
                className="w-full bg-[#090B10] border border-white/[0.12] rounded-lg pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
              />
            </div>
            <button
              type="submit"
              disabled={Boolean(scrapingUsername) || !scrapeHandleInput.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {scrapingUsername ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Database className="w-3.5 h-3.5" />
              )}
              {scrapingUsername ? 'A Extrair Conta...' : 'Extrair Dossier de Conta'}
            </button>
          </form>

          {scraperFeedback && (
            <div className="p-3 rounded-lg bg-[#111622] border border-amber-500/30 text-xs text-slate-200 leading-relaxed">
              {scraperFeedback}
            </div>
          )}

          {/* Local Ingest Token */}
          <div className="pt-3 border-t border-white/[0.07] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 font-mono-tabular uppercase text-[10px]">
                Token Local de Ingestão (X-Ingest-Token)
              </span>
              <span className="text-[11px] font-mono-tabular text-slate-500">
                POST /api/ingest/instagram
              </span>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 bg-[#090B10] border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono-tabular text-amber-300 truncate">
                {status?.localToken ?? 'A carregar token...'}
              </code>
              <button
                type="button"
                onClick={handleCopyToken}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 border border-white/[0.1] cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedToken ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedToken ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          </div>
        </section>

        {/* Target Friends Watchlist (`GET/PUT /api/config/targets`) */}
        <section className="lg:col-span-6 bg-[#0E121A] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="border-b border-white/[0.07] pb-3">
            <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-indigo-400">
              ALVOS DO WORKER AUTÓNOMO PLAYWRIGHT &amp; EXTENSÃO
            </div>
            <h3 className="text-base font-bold text-slate-100">
              Contas Monitorizadas ({targets.length})
            </h3>
          </div>

          <form onSubmit={handleAddTarget} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="@username (ex.: ines.martins.arq)"
              className="sm:col-span-5 bg-[#090B10] border border-white/[0.12] rounded-lg px-3 py-2 text-xs text-slate-100"
            />
            <input
              type="text"
              value={newDisplayName}
              onChange={(e) => setNewDisplayName(e.target.value)}
              placeholder="Nome (ex.: Inês Martins)"
              className="sm:col-span-4 bg-[#090B10] border border-white/[0.12] rounded-lg px-3 py-2 text-xs text-slate-100"
            />
            <button
              type="submit"
              className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Adicionar Alvo
            </button>
          </form>

          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {targets.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Nenhuma conta alvo configurada. Adicione @usernames acima ou execute o
                normalizador abaixo para auto-descobrir perfis.
              </p>
            ) : (
              targets.map((t) => (
                <div
                  key={t.username}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#111622] border border-white/[0.05] text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-200">
                      {t.displayName || t.username}
                    </span>{' '}
                    <span className="font-mono-tabular text-amber-400">
                      @{t.username}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {onScrapeAccountOnDemand && (
                      <button
                        type="button"
                        onClick={() => onScrapeAccountOnDemand(t.username)}
                        className="text-[11px] font-mono-tabular text-slate-400 hover:text-amber-300 cursor-pointer"
                      >
                        Extrair
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveTarget(t.username)}
                      className="text-slate-500 hover:text-rose-400 cursor-pointer"
                      title="Remover alvo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Interactive Account-Scraper & GraphQL Payload Normalizer Console */}
      <section className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-white/[0.07] pb-3">
          <div>
            <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400">
              CONSOLA DE INGESTÃO MINUCIOSA · INSTAGRAM-ACCOUNT-SCRAPER &amp; GRAPHQL
            </div>
            <h3 className="text-base font-bold text-slate-100">
              Motor de Parsing &amp; Teste de Dossiers JSON (Perfis + Reels + Comentários + Filtro Anti-Stories)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Origem do payload"
              value={selectedSource}
              onChange={(e) =>
                setSelectedSource(
                  e.target.value as 'account_scraper' | 'extension' | 'playwright'
                )
              }
              className="bg-[#090B10] border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs text-slate-200 font-mono-tabular"
            >
              <option value="account_scraper">Fonte: instagram-account-scraper</option>
              <option value="extension">Fonte: Extensão Chrome MV3</option>
              <option value="playwright">Fonte: Worker Playwright</option>
            </select>

            <button
              type="button"
              onClick={() => setRawJsonInput(ACCOUNT_SCRAPER_SAMPLE_PAYLOAD)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 border border-white/[0.1] cursor-pointer whitespace-nowrap shrink-0"
            >
              Carregar Dataset Account-Scraper
            </button>

            <button
              type="button"
              disabled={isIngesting}
              onClick={handleRunNormalizer}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {isIngesting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              {isIngesting
                ? 'A Processar Dossiers...'
                : 'Ingerir Dossiers & Sinais no Motor'}
            </button>
          </div>
        </div>

        <textarea
          rows={11}
          value={rawJsonInput}
          onChange={(e) => setRawJsonInput(e.target.value)}
          spellCheck={false}
          aria-label="Payload JSON do Instagram ou instagram-account-scraper"
          className="w-full bg-[#090B10] border border-white/[0.1] rounded-lg p-3.5 text-xs font-mono-tabular text-slate-200 focus:outline-none focus:border-amber-500/60 leading-relaxed"
        />

        {ingestFeedback && (
          <div
            className={`p-3.5 rounded-lg border text-xs font-medium ${
              ingestFeedback.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
            }`}
          >
            {ingestFeedback.text}
          </div>
        )}
      </section>

      {/* Collector Deployment & PM2 Linux Reference */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
            <Code2 className="w-4 h-4" />
            1. Extensão Chrome MV3 Passiva
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Localizada em{' '}
            <code className="text-slate-200 font-mono-tabular">
              /collectors/chrome-extension/
            </code>
            . Interceta no Main World respostas JSON de{' '}
            <code className="text-slate-200 font-mono-tabular">/graphql/query</code>,{' '}
            <code className="text-slate-200 font-mono-tabular">web_profile_info</code> e{' '}
            <code className="text-slate-200 font-mono-tabular">/api/v1/</code> enquanto
            navega em instagram.com.
          </p>
        </div>

        <div className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-400">
            <Terminal className="w-4 h-4" />
            2. Worker Playwright &amp; PM2 Linux
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Localizado em{' '}
            <code className="text-slate-200 font-mono-tabular">
              /collectors/playwright-worker/
            </code>{' '}
            e gerido por{' '}
            <code className="text-slate-200 font-mono-tabular">
              ecosystem.config.cjs
            </code>
            . Visita os perfis alvo, recolhe o separador de Reels e Republicações com
            jitter humano.
          </p>
        </div>

        <div className="bg-[#0E121A] border border-white/[0.08] rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
            <ShieldAlert className="w-4 h-4" />
            3. Exclusão Estrita de Stories
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Configurada centralmente em{' '}
            <code className="text-slate-200 font-mono-tabular">
              instagramParserConfig.ts
            </code>
            . Qualquer payload ou nó de{' '}
            <code className="text-slate-200 font-mono-tabular">reels_tray</code>,{' '}
            <code className="text-slate-200 font-mono-tabular">reels_media</code> ou{' '}
            <code className="text-slate-200 font-mono-tabular">story</code> é descartado à
            entrada.
          </p>
        </div>
      </div>
    </div>
  );
};
