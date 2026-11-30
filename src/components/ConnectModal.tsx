import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Database,
  ExternalLink,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  CollectorIngestionStatus,
  FriendProfile,
  InstagramAccountStatus,
  ReelInteraction,
  TargetFriendConfig,
} from '../types/analytics.ts';
import {
  getInstagramTargetAccountScraperScript,
  getInstagramWebExtractorScript,
  parseInstagramDataInput,
} from '../utils/instagramParser.ts';

interface ConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  accountStatus: InstagramAccountStatus | null;
  collectorStatus?: CollectorIngestionStatus | null;
  onConnectBrowserSession: (
    sessionCookieInput: string
  ) => Promise<{ ok: boolean; message?: string }>;
  onConnectOAuth: () => Promise<void>;
  onDisconnectAccount: () => Promise<void>;
  onSyncNow?: () => Promise<void>;
  onImportParsedData: (interactions: ReelInteraction[], friends: FriendProfile[]) => void;
  onIngestPayload?: (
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
  onSaveTargets?: (targets: TargetFriendConfig[]) => Promise<void>;
  onClearAllRealData: () => void;
  hasRealData: boolean;
  oauthError: string | null;
  isConnectingOAuth: boolean;
}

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

export function ConnectModal({
  isOpen,
  onClose,
  accountStatus,
  collectorStatus,
  onConnectBrowserSession,
  onConnectOAuth,
  onDisconnectAccount,
  onSyncNow,
  onImportParsedData,
  onIngestPayload,
  onScrapeAccountOnDemand,
  scrapingUsername,
  scraperFeedback,
  onSaveTargets,
  onClearAllRealData,
  hasRealData,
  oauthError,
  isConnectingOAuth,
}: ConnectModalProps) {
  const [sessionCookieInput, setSessionCookieInput] = useState('');
  const [isConnectingBrowser, setIsConnectingBrowser] = useState(false);
  const [browserSessionError, setBrowserSessionError] = useState<string | null>(null);
  const [browserSessionSuccess, setBrowserSessionSuccess] = useState<string | null>(null);

  const [scraperTargetInput, setScraperTargetInput] = useState('');
  const [copiedTargetScript, setCopiedTargetScript] = useState(false);

  const [newTargetUsername, setNewTargetUsername] = useState('');
  const [newTargetName, setNewTargetName] = useState('');
  const [isSavingTarget, setIsSavingTarget] = useState(false);

  const [rawInput, setRawInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [isIngesting, setIsIngesting] = useState(false);

  const [copiedUri, setCopiedUri] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [showMetaApiOption, setShowMetaApiOption] = useState(false);

  if (!isOpen) return null;

  const callbackUri =
    accountStatus?.redirectUri || `${window.location.origin}/auth/callback`;

  const targets = collectorStatus?.targets ?? [];

  const handleCopyUri = async () => {
    try {
      await navigator.clipboard.writeText(callbackUri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyToken = async () => {
    if (!collectorStatus?.localToken) return;
    try {
      await navigator.clipboard.writeText(collectorStatus.localToken);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const consoleScript = getInstagramWebExtractorScript();

  const handleCopyBookmarklet = async () => {
    try {
      await navigator.clipboard.writeText(consoleScript);
      setCopiedBookmarklet(true);
      setTimeout(() => setCopiedBookmarklet(false), 3000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleOpenInstagramTab = () => {
    void handleCopyBookmarklet();
    window.open(
      'https://www.instagram.com/',
      'signalgram_ig_live',
      'width=1180,height=840'
    );
  };

  const processAndSyncInputString = async (inputStr: string) => {
    const trimmed = inputStr.trim();
    if (!trimmed) {
      setImportError(
        'Nenhum dado encontrado. Execute primeiro o Conector Direto na aba do Instagram ou cole um payload JSON/CSV.'
      );
      return;
    }

    const result = parseInstagramDataInput(trimmed);
    if (!result.ok) {
      setRawInput(trimmed);
      setImportError(result.error);
      return;
    }

    let totalFriends = result.friendsDiscovered;
    let totalInteractions = result.interactions;
    let storiesBlocked = 0;

    if (onIngestPayload && (trimmed.startsWith('{') || trimmed.startsWith('['))) {
      setIsIngesting(true);
      try {
        const backendRes = await onIngestPayload(trimmed, 'account_scraper');
        if (backendRes.ok) {
          storiesBlocked = backendRes.storiesDiscardedCount;
          if (backendRes.friendsDiscovered.length > totalFriends.length) {
            totalFriends = backendRes.friendsDiscovered;
          }
          if (backendRes.interactions.length > totalInteractions.length) {
            totalInteractions = backendRes.interactions;
          }
        }
      } catch {
        // Local parse result is already available
      } finally {
        setIsIngesting(false);
      }
    }

    onImportParsedData(result.interactions, result.friendsDiscovered);
    setImportSuccess(
      `Sincronizados ${totalFriends.length} dossiers de conta e ${totalInteractions.length} sinais/Reels reais (Republicações, Comentários, Gostos e DMs)${
        storiesBlocked > 0 ? ` · ${storiesBlocked} Stories filtrados e descartados` : ''
      }.`
    );
  };

  const handlePasteAndSyncClipboard = async () => {
    setImportError(null);
    setImportSuccess(null);
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText || !clipText.trim()) {
        setImportError(
          'A área de transferência está vazia. Execute primeiro o conector na aba do Instagram.'
        );
        return;
      }
      await processAndSyncInputString(clipText);
    } catch {
      setImportError(
        'O navegador pediu permissão para ler a área de transferência. Cole (Ctrl+V) na caixa da secção 3 abaixo e clique em Sincronizar & Ingerir Dossiers Reais.'
      );
    }
  };

  const handleDirectScrapeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = scraperTargetInput.trim();
    if (!raw || !onScrapeAccountOnDemand) return;
    const usernames = raw
      .split(/[\s,;]+/)
      .map((u) => u.trim().replace(/^@+/, ''))
      .filter(Boolean);
    for (const uname of usernames) {
      await onScrapeAccountOnDemand(uname);
    }
  };

  const handleCopyTargetScraperScript = async () => {
    const raw = scraperTargetInput.trim();
    const usernames = raw
      ? raw
          .split(/[\s,;]+/)
          .map((u) => u.trim().replace(/^@+/, ''))
          .filter(Boolean)
      : targets.map((t) => t.username);

    if (usernames.length === 0) {
      setImportError(
        'Introduza pelo menos um @username no campo do Scraper (ex.: @ines.martins.arq) para gerar o script de extração direta.'
      );
      return;
    }

    const script = getInstagramTargetAccountScraperScript(usernames);
    try {
      await navigator.clipboard.writeText(script);
      setCopiedTargetScript(true);
      setTimeout(() => setCopiedTargetScript(false), 3500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleAddTargetFriend = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSaveTargets) return;
    const cleanUsername = newTargetUsername.trim().replace(/^@+/, '').toLowerCase();
    if (!cleanUsername) return;
    if (targets.some((t) => t.username.toLowerCase() === cleanUsername)) {
      setNewTargetUsername('');
      setNewTargetName('');
      return;
    }
    setIsSavingTarget(true);
    try {
      const updated: TargetFriendConfig[] = [
        ...targets,
        {
          username: cleanUsername,
          displayName: newTargetName.trim() || cleanUsername,
          enabled: true,
          priority: 'high',
          addedAt: new Date().toISOString(),
        },
      ];
      await onSaveTargets(updated);
      setNewTargetUsername('');
      setNewTargetName('');
    } finally {
      setIsSavingTarget(false);
    }
  };

  const handleRemoveTargetFriend = async (username: string) => {
    if (!onSaveTargets) return;
    setIsSavingTarget(true);
    try {
      await onSaveTargets(targets.filter((t) => t.username !== username));
    } finally {
      setIsSavingTarget(false);
    }
  };

  const handleBrowserSessionSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBrowserSessionError(null);
    setBrowserSessionSuccess(null);

    if (!sessionCookieInput.trim()) {
      setBrowserSessionError(
        'Cole o cookie "sessionid" da sua sessão ativa do Instagram no browser.'
      );
      return;
    }

    setIsConnectingBrowser(true);
    try {
      const res = await onConnectBrowserSession(sessionCookieInput.trim());
      if (res.ok) {
        setBrowserSessionSuccess(
          res.message || 'Sessão do browser ligada e sincronizada com sucesso.'
        );
        setSessionCookieInput('');
      } else {
        setBrowserSessionError(
          res.message || 'Não foi possível validar a sessão do browser.'
        );
      }
    } finally {
      setIsConnectingBrowser(false);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setImportError(null);
    setImportSuccess(null);

    if (files.length === 1) {
      const text = await files[0].text();
      setRawInput(text);
      await processAndSyncInputString(text);
      return;
    }

    const allInteractions: ReelInteraction[] = [];
    const friendMap = new Map<string, FriendProfile>();

    for (const file of Array.from(files)) {
      try {
        const text = await file.text();
        const res = parseInstagramDataInput(text);
        if (res.ok) {
          allInteractions.push(...res.interactions);
          for (const f of res.friendsDiscovered) {
            if (!friendMap.has(f.id)) friendMap.set(f.id, f);
          }
        }
      } catch {
        // Continue parsing remaining valid files
      }
    }

    if (allInteractions.length === 0 && friendMap.size === 0) {
      setImportError(
        'Nenhum dos ficheiros selecionados continha dossiers ou interações de Reels válidas.'
      );
      return;
    }

    const friendsDiscovered = Array.from(friendMap.values());
    onImportParsedData(allInteractions, friendsDiscovered);
    setImportSuccess(
      `Sincronizados ${files.length} ficheiros reais: ${friendsDiscovered.length} dossiers de conta e ${allInteractions.length} interações.`
    );
  };

  const handleImportSubmit = async () => {
    setImportError(null);
    setImportSuccess(null);
    await processAndSyncInputString(rawInput);
  };

  const handleLoadSampleScraperDataset = async () => {
    setImportError(null);
    setImportSuccess(null);
    setRawInput(ACCOUNT_SCRAPER_SAMPLE_PAYLOAD);
    await processAndSyncInputString(ACCOUNT_SCRAPER_SAMPLE_PAYLOAD);
  };

  const handleManualSync = async () => {
    if (!onSyncNow) return;
    setIsSyncing(true);
    try {
      await onSyncNow();
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#0E121A] border border-white/[0.12] rounded-xl w-full max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 sticky top-0 bg-[#0E121A] z-10">
          <div>
            <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400">
              CENTRAL UNIFICADA DE SESSÃO &amp; ACCOUNT-SCRAPER · ZERO STORIES
            </div>
            <h2
              id="connect-modal-title"
              className="text-lg font-bold text-slate-50"
            >
              Ligar Sessão &amp; Scraper Minucioso do Instagram
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de ligação"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 flex flex-col divide-y divide-white/[0.08] gap-6">
          {accountStatus?.connected && (
            <div className="bg-emerald-950/35 border border-emerald-500/35 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-emerald-300 font-mono-tabular">
                  Sessão Ativa: {accountStatus.user?.username}
                  {accountStatus.user?.name ? ` (${accountStatus.user.name})` : ''}
                </p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Modo:{' '}
                  {accountStatus.connectionMode === 'browser_session'
                    ? 'Sessão Direta do Browser (Sem API Meta)'
                    : 'OAuth Meta Graph API'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {onSyncNow && (
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={handleManualSync}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 rounded-lg hover:bg-emerald-500/30 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Sincronizar Interações
                  </button>
                )}
                <button
                  type="button"
                  onClick={onDisconnectAccount}
                  className="px-3 py-1.5 text-xs font-semibold bg-white/[0.05] border border-white/[0.1] text-slate-300 rounded-lg hover:bg-white/[0.1] cursor-pointer whitespace-nowrap"
                >
                  Terminar Sessão
                </button>
              </div>
            </div>
          )}

          {/* Section 1 (PRIMARY): 1-Click Live Browser Session Connector */}
          <div className="flex flex-col gap-4 pt-2 first:pt-0">
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                1. Conector Direto 1-Clique na Aba do Browser (Sessão Completa + Todos os Dossiers &amp; Reels)
              </h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Lê diretamente todos os perfis que segue (<code className="font-mono-tabular text-amber-300">following_users</code> +{' '}
                <code className="font-mono-tabular text-amber-300">web_profile_info</code>), biografias, seguidores,
                Reels publicados/republicados, gostos, comentários e DMs reais.
              </p>
            </div>

            <div className="bg-[#111622] border border-white/[0.07] rounded-lg p-4 flex flex-col gap-3">
              <p className="text-xs text-slate-300 leading-relaxed">
                <strong>Passo 1:</strong> Clique em{' '}
                <span className="text-amber-300 font-semibold">Abrir Instagram Web (Copia Conector)</span>.{' '}
                <strong>Passo 2:</strong> Na aba do Instagram, prima{' '}
                <kbd className="font-mono-tabular bg-[#090B10] border border-white/[0.15] px-1.5 py-0.5 rounded text-amber-300">
                  F12
                </kbd>{' '}
                &gt; <strong>Console</strong>, cole (<kbd className="font-mono-tabular">Ctrl+V</kbd>) e prima{' '}
                <kbd className="font-mono-tabular">Enter</kbd>.{' '}
                <strong>Passo 3:</strong> Quando surgir o banner verde no Instagram, clique no botão amarelo{' '}
                <span className="text-amber-300 font-semibold">&ldquo;📋 Copiar Dados JSON Extraídos&rdquo;</span> no banner e clique em{' '}
                <span className="text-indigo-300 font-semibold">Importar da Área de Transferência (1-Clique)</span> abaixo.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleOpenInstagramTab}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  1. Abrir Instagram Web (Copia Conector)
                </button>
                <button
                  type="button"
                  onClick={handleCopyBookmarklet}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white/[0.04] border border-white/[0.1] rounded-lg text-slate-200 hover:bg-white/[0.08] cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copiedBookmarklet ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Conector Copiado!
                    </>
                  ) : (
                    <>
                      <Code2 className="w-3.5 h-3.5 text-amber-400" />
                      2. Copiar Conector Direto
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handlePasteAndSyncClipboard}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-500 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  3. Importar da Área de Transferência (1-Clique)
                </button>
              </div>
            </div>
          </div>

          {/* Section 2: Meticulous Account-Scraper by @Username & Monitored Targets */}
          <div className="pt-6 flex flex-col gap-4">
            <div>
              <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400">
                ARQUITETURA DATA-SCRAPE / INSTAGRAM-ACCOUNT-SCRAPER
              </div>
              <h3 className="text-sm font-bold text-slate-100 mt-0.5">
                2. Scraper Minucioso de Conta por @Username &amp; Contas Alvo Monitorizadas
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                Inspecione qualquer <code className="font-mono-tabular text-amber-300">@username</code> (ou vários separados por vírgula)
                para extrair biografia, categoria profissional, rácio seguidores/seguindo, website externo, taxa de engagement,
                geolocalizações, menções e últimos Reels/Posts — sem Stories.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Direct Account Scraper by @Username */}
              <div className="lg:col-span-7 bg-[#111622] border border-white/[0.07] rounded-lg p-4 flex flex-col justify-between gap-3">
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-bold text-slate-100">
                    Inspeção Direta de Perfil (<code className="font-mono-tabular text-amber-300">web_profile_info</code> + Feed de Reels)
                  </p>
                  <form onSubmit={handleDirectScrapeSubmit} className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search
                        className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        aria-label="Username para Scraper de Conta"
                        value={scraperTargetInput}
                        onChange={(e) => setScraperTargetInput(e.target.value)}
                        placeholder="Ex.: @ines.martins.arq, @tiago.ferreira.dev"
                        className="w-full h-9 pl-9 pr-3 text-xs font-mono-tabular bg-[#090B10] border border-white/[0.12] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={Boolean(scrapingUsername) || !scraperTargetInput.trim()}
                      className="h-9 px-3.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${scrapingUsername ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      {scrapingUsername
                        ? `A extrair @${scrapingUsername}...`
                        : 'Extrair Dossier de Conta'}
                    </button>
                  </form>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleCopyTargetScraperScript}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white/[0.04] border border-white/[0.1] rounded-lg text-slate-200 hover:bg-white/[0.08] cursor-pointer whitespace-nowrap"
                    >
                      {copiedTargetScript ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          Script Scraper Copiado! Cole na Console do Instagram
                        </>
                      ) : (
                        <>
                          <Code2 className="w-3.5 h-3.5 text-amber-400" />
                          Copiar Script Scraper para @Username (Executar no Browser)
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {scraperFeedback && (
                  <p className="text-xs text-amber-200 bg-amber-950/40 border border-amber-500/35 rounded-lg px-3 py-2 font-mono-tabular">
                    {scraperFeedback}
                  </p>
                )}
              </div>

              {/* Monitored Target Accounts for Playwright Worker & Chrome Extension */}
              <div className="lg:col-span-5 bg-[#111622] border border-white/[0.07] rounded-lg p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-100">
                    Contas Alvo Monitorizadas ({targets.length})
                  </p>
                  <span className="text-[10px] font-mono-tabular text-slate-400">
                    Worker &amp; Extensão
                  </span>
                </div>

                <form onSubmit={handleAddTargetFriend} className="flex gap-1.5">
                  <input
                    type="text"
                    aria-label="Adicionar @username alvo"
                    value={newTargetUsername}
                    onChange={(e) => setNewTargetUsername(e.target.value)}
                    placeholder="@username"
                    className="flex-1 min-w-0 h-8 px-2.5 text-xs font-mono-tabular bg-[#090B10] border border-white/[0.12] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
                  />
                  <input
                    type="text"
                    aria-label="Nome de exibição do alvo"
                    value={newTargetName}
                    onChange={(e) => setNewTargetName(e.target.value)}
                    placeholder="Nome (opcional)"
                    className="w-28 h-8 px-2.5 text-xs bg-[#090B10] border border-white/[0.12] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
                  />
                  <button
                    type="submit"
                    disabled={isSavingTarget || !newTargetUsername.trim()}
                    className="h-8 px-2.5 inline-flex items-center justify-center gap-1 text-xs font-semibold bg-white/[0.08] border border-white/[0.12] text-slate-100 rounded-lg hover:bg-white/[0.14] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-400" />
                    Alvo
                  </button>
                </form>

                <div className="max-h-32 overflow-y-auto divide-y divide-white/[0.06] pr-1">
                  {targets.length === 0 ? (
                    <p className="text-[11px] text-slate-500 py-2">
                      Nenhuma conta alvo fixa. Adicione @usernames acima ou sincronize a sua sessão para auto-descobrir contas.
                    </p>
                  ) : (
                    targets.map((target) => (
                      <div
                        key={target.username}
                        className="py-1.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-200 truncate block">
                            {target.displayName}
                          </span>
                          <span className="text-[11px] font-mono-tabular text-amber-400">
                            @{target.username}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {onScrapeAccountOnDemand && (
                            <button
                              type="button"
                              disabled={scrapingUsername === target.username}
                              onClick={() => void onScrapeAccountOnDemand(target.username)}
                              className="px-2 py-1 text-[11px] font-semibold bg-amber-500/15 border border-amber-500/35 text-amber-300 rounded hover:bg-amber-500/25 cursor-pointer"
                            >
                              {scrapingUsername === target.username ? '...' : 'Extrair'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleRemoveTargetFriend(target.username)}
                            aria-label={`Remover ${target.username}`}
                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Section 3: Paste Live Payload or Account-Scraper JSON/CSV Datasets */}
          <div className="pt-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-100">
                  3. Consola de Ingestão de Dossiers JSON / CSV (<code className="font-mono-tabular text-amber-300">instagram-account-scraper</code> &amp; Conector)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 max-w-xl">
                  Cole aqui o JSON copiado pelo Conector Direto, datasets de{' '}
                  <code className="font-mono-tabular text-amber-300">instagram-account-scraper</code>, respostas GraphQL{' '}
                  <code className="font-mono-tabular text-amber-300">web_profile_info</code> ou carregue ficheiros JSON/CSV.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleLoadSampleScraperDataset}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-500/15 border border-amber-500/35 rounded-lg text-amber-300 hover:bg-amber-500/25 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  Carregar Dataset Account-Scraper
                </button>

                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white/[0.04] border border-white/[0.1] rounded-lg text-slate-200 hover:bg-white/[0.08] cursor-pointer whitespace-nowrap shrink-0">
                  <Upload className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  Carregar Ficheiro(s) JSON/CSV
                  <input
                    type="file"
                    multiple
                    accept=".json,.csv,.txt"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={5}
              aria-label="Dados reais da sessão do Instagram ou instagram-account-scraper"
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder="Cole aqui (Ctrl+V) o payload JSON extraído pelo Conector Direto no Instagram ou um dataset do instagram-account-scraper..."
              className="w-full p-3 text-xs font-mono-tabular bg-[#090B10] border border-white/[0.12] rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-amber-500/60"
            />

            {importError && (
              <p
                role="alert"
                className="text-xs text-rose-200 bg-rose-950/50 border border-rose-500/40 rounded-lg px-3 py-2 leading-relaxed"
              >
                {importError}
              </p>
            )}
            {importSuccess && (
              <p className="text-xs text-emerald-200 bg-emerald-950/50 border border-emerald-500/40 rounded-lg px-3 py-2 leading-relaxed">
                {importSuccess}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              {hasRealData ? (
                <button
                  type="button"
                  onClick={onClearAllRealData}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-400 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Limpar Dados da Sessão Atual
                </button>
              ) : (
                <span className="text-xs text-slate-500">
                  Exclusão estrita de Stories ativa · Deduplicação automática de eventos
                </span>
              )}

              <button
                type="button"
                disabled={isIngesting}
                onClick={handleImportSubmit}
                className="px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {isIngesting ? 'A ingerir dossiers...' : 'Sincronizar & Ingerir Dossiers Reais'}
              </button>
            </div>
          </div>

          {/* Section 4: Continuous Server Session (`sessionid`) & Collector Token (`X-Ingest-Token`) */}
          <div className="pt-6 flex flex-col gap-4">
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                4. Sessão Contínua para Scraper no Servidor (<code className="font-mono-tabular text-amber-300">sessionid</code>) &amp; Token de Coletores
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Ligue o cookie <code className="font-mono-tabular">sessionid</code> para que o botão{' '}
                <strong>Extrair Dossier de Conta</strong> acima e o Worker Playwright consultem o Instagram diretamente a partir do servidor.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <form
                onSubmit={handleBrowserSessionSubmit}
                className="lg:col-span-7 bg-[#111622] border border-white/[0.07] rounded-lg p-4 flex flex-col gap-3"
              >
                <div className="flex items-center gap-2">
                  <UserCheck className="w-3.5 h-3.5 text-amber-400" />
                  <p className="text-xs font-bold text-slate-100">
                    Cookie <code className="font-mono-tabular text-amber-300">sessionid</code> (F12 &gt; Application &gt; Cookies)
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <KeyRound
                      className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="password"
                      aria-label="Cookie sessionid do browser Instagram"
                      value={sessionCookieInput}
                      onChange={(e) => setSessionCookieInput(e.target.value)}
                      placeholder="Cole aqui o sessionid da sua sessão iniciada no browser..."
                      className="w-full h-9 pl-9 pr-3 text-xs font-mono-tabular bg-[#090B10] border border-white/[0.12] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isConnectingBrowser}
                    className="h-9 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isConnectingBrowser ? 'A validar sessão...' : 'Ligar Sessão do Browser'}
                  </button>
                </div>

                {browserSessionError && (
                  <p
                    role="alert"
                    className="text-xs text-amber-200 bg-amber-950/50 border border-amber-500/40 rounded-lg px-3 py-2"
                  >
                    {browserSessionError}
                  </p>
                )}
                {browserSessionSuccess && (
                  <p className="text-xs text-emerald-200 bg-emerald-950/50 border border-emerald-500/40 rounded-lg px-3 py-2">
                    {browserSessionSuccess}
                  </p>
                )}
              </form>

              <div className="lg:col-span-5 bg-[#111622] border border-white/[0.07] rounded-lg p-4 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-100">
                    <Database className="w-3.5 h-3.5 text-amber-400" />
                    Token Local (<code className="font-mono-tabular text-amber-300">X-Ingest-Token</code>)
                  </span>
                  <span className="text-[10px] font-mono-tabular text-slate-500">
                    POST /api/ingest/instagram
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Usado pela Extensão Chrome MV3 (<code className="font-mono-tabular">/collectors/chrome-extension</code>) e pelo Worker Playwright (<code className="font-mono-tabular">pm2</code>).
                </p>
                <div className="flex items-center justify-between gap-2 bg-[#090B10] border border-white/[0.1] rounded-lg px-3 py-1.5">
                  <code className="text-xs font-mono-tabular text-amber-300 truncate">
                    {collectorStatus?.localToken || 'A carregar token...'}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyToken}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-white/[0.06] border border-white/[0.1] rounded text-slate-200 hover:bg-white/[0.12] cursor-pointer shrink-0"
                  >
                    {copiedToken ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copiar
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Section 5 (OPTIONAL): Meta Official Developer API (OAuth) */}
          <div className="pt-4 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => setShowMetaApiOption((prev) => !prev)}
              aria-expanded={showMetaApiOption}
              className="w-full flex items-center justify-between text-left text-xs font-medium text-slate-400 hover:text-slate-200 py-1 cursor-pointer"
            >
              <span>Opção Alternativa: Ligar via API Oficial da Meta (OAuth Developer)</span>
              {showMetaApiOption ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            {showMetaApiOption && (
              <div className="bg-[#111622] border border-white/[0.07] rounded-lg p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <p className="text-xs text-slate-400 max-w-md">
                    Se preferir usar uma aplicação Meta for Developers com OAuth 2.0 oficial:
                  </p>
                  <button
                    type="button"
                    disabled={isConnectingOAuth}
                    onClick={onConnectOAuth}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-white/[0.12] bg-white/[0.04] text-slate-200 rounded-lg hover:bg-white/[0.08] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    {isConnectingOAuth ? 'A abrir OAuth...' : 'Autorizar via Meta OAuth'}
                  </button>
                </div>

                {oauthError && (
                  <div
                    role="alert"
                    className="p-2.5 rounded-lg bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200"
                  >
                    {oauthError}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <code className="text-[11px] font-mono-tabular text-slate-400 break-all">
                    Callback: {callbackUri}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyUri}
                    aria-label="Copiar URL de callback"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white/[0.04] border border-white/[0.1] rounded text-slate-300 hover:bg-white/[0.08] shrink-0 cursor-pointer"
                  >
                    {copiedUri ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copiar
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
