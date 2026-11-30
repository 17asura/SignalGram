import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  FriendProfile,
  InstagramAccountStatus,
  ReelInteraction,
} from '../types/analytics.ts';
import {
  getInstagramWebExtractorScript,
  parseInstagramDataInput,
} from '../utils/instagramParser.ts';

interface ConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  accountStatus: InstagramAccountStatus | null;
  onConnectBrowserSession: (
    sessionCookieInput: string
  ) => Promise<{ ok: boolean; message?: string }>;
  onConnectOAuth: () => Promise<void>;
  onDisconnectAccount: () => Promise<void>;
  onSyncNow?: () => Promise<void>;
  onImportParsedData: (interactions: ReelInteraction[], friends: FriendProfile[]) => void;
  onClearAllRealData: () => void;
  hasRealData: boolean;
  oauthError: string | null;
  isConnectingOAuth: boolean;
}

export function ConnectModal({
  isOpen,
  onClose,
  accountStatus,
  onConnectBrowserSession,
  onConnectOAuth,
  onDisconnectAccount,
  onSyncNow,
  onImportParsedData,
  onClearAllRealData,
  hasRealData,
  oauthError,
  isConnectingOAuth,
}: ConnectModalProps) {
  const [sessionCookieInput, setSessionCookieInput] = useState('');
  const [isConnectingBrowser, setIsConnectingBrowser] = useState(false);
  const [browserSessionError, setBrowserSessionError] = useState<string | null>(null);
  const [browserSessionSuccess, setBrowserSessionSuccess] = useState<string | null>(null);

  const [rawInput, setRawInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  const [copiedUri, setCopiedUri] = useState(false);
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [showMetaApiOption, setShowMetaApiOption] = useState(false);

  if (!isOpen) return null;

  const callbackUri =
    accountStatus?.redirectUri || `${window.location.origin}/auth/callback`;

  const handleCopyUri = async () => {
    try {
      await navigator.clipboard.writeText(callbackUri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 2000);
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
      'width=1150,height=820'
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
      const result = parseInstagramDataInput(clipText);
      if (!result.ok) {
        setRawInput(clipText);
        setImportError(result.error);
        return;
      }
      onImportParsedData(result.interactions, result.friendsDiscovered);
      setImportSuccess(
        `Sincronizados ${result.friendsDiscovered.length} dossiers e ${result.interactions.length} interações reais (Reels, republicações, gostos, comentários e DMs).`
      );
    } catch {
      setImportError(
        'O navegador pediu permissão para ler a área de transferência. Cole (Ctrl+V) na caixa da secção 2 abaixo e clique em Sincronizar Dados Reais.'
      );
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

    if (allInteractions.length === 0) {
      setImportError(
        'Nenhum dos ficheiros selecionados continha interações de Reels válidas.'
      );
      return;
    }

    const friendsDiscovered = Array.from(friendMap.values());
    onImportParsedData(allInteractions, friendsDiscovered);
    setImportSuccess(
      `Sincronizados ${files.length} ficheiros reais: ${allInteractions.length} interações de ${friendsDiscovered.length} contas.`
    );
  };

  const handleImportSubmit = () => {
    setImportError(null);
    setImportSuccess(null);
    const result = parseInstagramDataInput(rawInput);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    const formatNames: Record<typeof result.sourceFormat, string> = {
      ig_browser_live: 'Sessão Direta do Browser Instagram',
      meta_dm_inbox: 'Conversas DM do Instagram',
      meta_activity_export: 'Histórico da Conta Instagram',
      custom_json: 'Payload JSON da Sessão',
      csv: 'Registo CSV',
      smart_text: 'Captura Direta de Reels',
    };
    onImportParsedData(result.interactions, result.friendsDiscovered);
    setImportSuccess(
      `Sincronizadas ${result.interactions.length} interações reais de ${result.friendsDiscovered.length} contas (${formatNames[result.sourceFormat]}).`
    );
    setRawInput('');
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#0E121A] border border-white/[0.12] rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 sticky top-0 bg-[#0E121A] z-10">
          <div>
            <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400">
              PONTE DE SESSÃO AUTENTICADA · ZERO STORIES
            </div>
            <h2
              id="connect-modal-title"
              className="text-lg font-bold text-slate-50"
            >
              Ligar Sessão do Instagram no Browser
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

          {/* Section 1 (PRIMARY): Direct Browser Session Connection */}
          <div className="flex flex-col gap-4 pt-2 first:pt-0">
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                1. Sincronização Direta da Sessão do Browser (Recomendado — Sem API da Meta)
              </h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Extrai diretamente dossiers de perfil (<code className="font-mono-tabular text-amber-300">web_profile_info</code>),
                Reels publicados/republicados, gostos, comentários e DMs reais dos amigos que segue.
              </p>
            </div>

            {/* Method 1A: 1-Click Live Browser Bridge */}
            <div className="bg-[#111622] border border-white/[0.07] rounded-lg p-4 flex flex-col gap-3">
              <div className="flex flex-col gap-2">
                <p className="text-xs font-bold text-amber-400">
                  Opção A — Conector Direto na Aba do Browser (Dossiers de Conta + Reels + Republicações + Gostos + Comentários)
                </p>
                <p className="text-xs text-slate-300 leading-relaxed">
                  1. Clique em <strong>Abrir Instagram Web (Copia Conector)</strong>. 2. Na janela
                  do Instagram, prima{' '}
                  <kbd className="font-mono-tabular bg-[#090B10] border border-white/[0.15] px-1.5 py-0.5 rounded text-amber-300">
                    F12
                  </kbd>{' '}
                  &gt; <strong>Console</strong>, cole (<kbd className="font-mono-tabular">Ctrl+V</kbd>) e
                  prima <kbd className="font-mono-tabular">Enter</kbd>.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleOpenInstagramTab}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    Abrir Instagram Web (Copia Conector)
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
                        Copiar Conector Direto
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handlePasteAndSyncClipboard}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-500 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Importar da Área de Transferência (1-Clique)
                  </button>
                </div>
              </div>
            </div>

            {/* Method 1B: Direct Session Cookie (`sessionid`) Bridge */}
            <form
              onSubmit={handleBrowserSessionSubmit}
              className="bg-[#111622] border border-white/[0.07] rounded-lg p-4 flex flex-col gap-3"
            >
              <div>
                <p className="text-xs font-bold text-slate-100">
                  Opção B — Ligar Sessão Contínua para o Scraper de Conta via Cookie{' '}
                  <code className="font-mono-tabular text-amber-300">sessionid</code>
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Em <code className="font-mono-tabular">instagram.com</code> (F12 &gt; Application &gt;
                  Cookies), copie o valor de <code className="font-mono-tabular">sessionid</code> para
                  permitir que o Scraper Minucioso de Conta inspecione qualquer @username em direto.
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
          </div>

          {/* Section 2: Paste Live Payload or Real Instagram Session Files */}
          <div className="pt-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-100">
                  2. Importar Payload do Browser ou Ficheiros JSON/CSV do Scraper
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 max-w-lg">
                  Cole dados copiados pelo Conector Direto, datasets de{' '}
                  <code className="font-mono-tabular text-amber-300">instagram-account-scraper</code> ou
                  ficheiros da sua conta.
                </p>
              </div>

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

            <textarea
              rows={4}
              aria-label="Dados reais da sessão do Instagram"
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder="Cole aqui o payload JSON real copiado da sua sessão do Instagram no browser..."
              className="w-full p-3 text-xs font-mono-tabular bg-[#090B10] border border-white/[0.12] rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-amber-500/60"
            />

            {importError && (
              <p
                role="alert"
                className="text-xs text-rose-200 bg-rose-950/50 border border-rose-500/40 rounded-lg px-3 py-2"
              >
                {importError}
              </p>
            )}
            {importSuccess && (
              <p className="text-xs text-emerald-200 bg-emerald-950/50 border border-emerald-500/40 rounded-lg px-3 py-2">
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
                  Zero dados fictícios · Apenas telemetria real
                </span>
              )}

              <button
                type="button"
                onClick={handleImportSubmit}
                className="px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 cursor-pointer whitespace-nowrap shrink-0"
              >
                Sincronizar Dados Reais
              </button>
            </div>
          </div>

          {/* Section 3 (OPTIONAL): Meta Official Developer API (OAuth) */}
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
