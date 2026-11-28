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
} from '../types/analytics';
import {
  getInstagramWebExtractorScript,
  parseInstagramDataInput,
} from '../utils/instagramParser';

interface ConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  accountStatus: InstagramAccountStatus | null;
  onConnectBrowserSession: (sessionCookieInput: string) => Promise<{ ok: boolean; message?: string }>;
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
    window.open('https://www.instagram.com/', 'signalgram_ig_live', 'width=1150,height=820');
  };

  const handlePasteAndSyncClipboard = async () => {
    setImportError(null);
    setImportSuccess(null);
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText || !clipText.trim()) {
        setImportError('A área de transferência está vazia. Execute primeiro o conector na aba do Instagram.');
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
        `Sincronizados ${result.friendsDiscovered.length} amigos e ${result.interactions.length} interações reais (Reels, gostos, comentários e DMs).`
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
        setBrowserSessionSuccess(res.message || 'Sessão do browser ligada e sincronizada com sucesso.');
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
      `Sincronizados ${files.length} ficheiros reais: ${allInteractions.length} interações de ${friendsDiscovered.length} amigos.`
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
      `Sincronizadas ${result.interactions.length} interações reais de ${result.friendsDiscovered.length} amigos (${formatNames[result.sourceFormat]}).`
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-xl animate-modal-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4 sticky top-0 bg-white z-10">
          <div>
            <h2 id="connect-modal-title" className="text-lg font-semibold text-slate-900">
              Ligar Sessão do Instagram no Browser
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ligue diretamente à sua sessão ativa no browser para ler Reels, comentários, gostos e
              partilhas reais dos seus amigos sem depender da API da Meta
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de ligação"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-fast"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 flex flex-col divide-y divide-slate-200 gap-6">
          {/* Active Connection Status Bar if Connected */}
          {accountStatus?.connected && (
            <div className="bg-teal-50/70 border border-teal-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-teal-900">
                  Sessão Ativa: {accountStatus.user?.username}
                  {accountStatus.user?.name ? ` (${accountStatus.user.name})` : ''}
                </p>
                <p className="text-xs text-teal-700 mt-0.5">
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-teal-200 text-teal-800 rounded-lg hover:bg-teal-100 transition-fast"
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
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-fast"
                >
                  Terminar Sessão
                </button>
              </div>
            </div>
          )}

          {/* Section 1 (PRIMARY): Direct Browser Session Connection */}
          <div className="flex flex-col gap-4 pt-2 first:pt-0">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                1. Sincronização Direta da Sessão do Browser (Recomendado — Sem API da Meta)
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Quando tem sessão iniciada em <code className="font-mono">instagram.com</code> no seu
                browser, a app extrai diretamente as interações reais dos seus amigos (Reels
                partilhados em DMs, reações, gostos e comentários) e gera suposições baseadas no
                histórico real de cada pessoa.
              </p>
            </div>

            {/* Method 1A: 1-Click Live Browser Bridge */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-lg flex flex-col gap-1.5">
                  <p className="text-xs font-semibold text-slate-900">
                    Opção A — Ponte Direta na Aba do Browser (Reels, Republicações, Gostos, Comentários e DMs)
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    1. Clique em <strong>Abrir Instagram Web (Copia Conector)</strong>. 2. Na janela
                    do Instagram, prima{' '}
                    <kbd className="font-mono bg-white border border-slate-200 px-1 rounded">F12</kbd>{' '}
                    &gt; <strong>Console</strong>, clique junto ao cursor{' '}
                    <code className="font-mono">&gt;</code>, cole (<kbd className="font-mono">Ctrl+V</kbd>) e
                    carregue em <kbd className="font-mono">Enter</kbd>.
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    O conector lê os <strong>amigos que segue</strong>, os{' '}
                    <strong>Reels publicados/republicados</strong> por eles, os{' '}
                    <strong>gostos</strong>, <strong>comentários</strong> e <strong>partilhas</strong>{' '}
                    (respeitando a política CSP do Instagram), envia-os diretamente para esta aba ou
                    copia-os automaticamente para clicar em{' '}
                    <strong>Importar da Área de Transferência (1-Clique)</strong>.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1 w-full">
                  <button
                    type="button"
                    onClick={handleOpenInstagramTab}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-fast whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    Abrir Instagram Web (Copia Conector)
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyBookmarklet}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-100 transition-fast whitespace-nowrap"
                  >
                    {copiedBookmarklet ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-teal-600" />
                        Conector Copiado!
                      </>
                    ) : (
                      <>
                        <Code2 className="w-3.5 h-3.5" />
                        Copiar Conector Direto
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handlePasteAndSyncClipboard}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 transition-fast whitespace-nowrap"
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
              className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col gap-3"
            >
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Opção B — Ligar Sessão Contínua do Browser via Cookie <code className="font-mono">sessionid</code>
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Em <code className="font-mono">instagram.com</code> (F12 &gt; Application &gt;
                  Cookies), copie o valor de <code className="font-mono">sessionid</code> para que a
                  app consulte diretamente os Reels, comentários e gostos dos seus amigos sempre que
                  abrir o painel.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <KeyRound
                    className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="password"
                    aria-label="Cookie sessionid do browser Instagram"
                    value={sessionCookieInput}
                    onChange={(e) => setSessionCookieInput(e.target.value)}
                    placeholder="Cole aqui o sessionid da sua sessão iniciada no browser..."
                    className="w-full h-9 pl-9 pr-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isConnectingBrowser}
                  className="h-9 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-fast whitespace-nowrap shrink-0"
                >
                  {isConnectingBrowser ? 'A validar sessão...' : 'Ligar Sessão do Browser'}
                </button>
              </div>

              {browserSessionError && (
                <p
                  role="alert"
                  className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"
                >
                  {browserSessionError}
                </p>
              )}
              {browserSessionSuccess && (
                <p className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
                  {browserSessionSuccess}
                </p>
              )}
            </form>
          </div>

          {/* Section 2: Paste Live Payload or Real Instagram Session Files */}
          <div className="pt-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  2. Receber Dados da Sessão do Browser ou Ficheiros Reais da Conta
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 max-w-lg">
                  Cole aqui os dados reais copiados pelo Conector Direto na sua aba do Instagram ou
                  selecione os ficheiros JSON reais da sua conta (<code className="font-mono">message_1.json</code>,{' '}
                  <code className="font-mono">liked_posts.json</code>,{' '}
                  <code className="font-mono">reels_comments.json</code>).
                </p>
              </div>

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap transition-fast">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Carregar Ficheiro(s) da Conta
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
              rows={5}
              aria-label="Dados reais da sessão do Instagram"
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder="Cole aqui o payload real copiado da sua sessão do Instagram no browser ou links reais de Reels partilhados pelos seus amigos..."
              className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />

            {importError && (
              <p
                role="alert"
                className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                {importError}
              </p>
            )}
            {importSuccess && (
              <p className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
                {importSuccess}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              {hasRealData ? (
                <button
                  type="button"
                  onClick={onClearAllRealData}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-lg transition-fast"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Limpar Dados da Sessão Atual
                </button>
              ) : (
                <span className="text-xs text-slate-400">
                  Apenas dados reais da sua conta serão apresentados
                </span>
              )}

              <button
                type="button"
                onClick={handleImportSubmit}
                className="px-4 py-2 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-fast whitespace-nowrap"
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
              className="w-full flex items-center justify-between text-left text-xs font-medium text-slate-500 hover:text-slate-900 py-1"
            >
              <span>Opção Alternativa: Ligar via API Oficial da Meta (OAuth Developer)</span>
              {showMetaApiOption ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            {showMetaApiOption && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <p className="text-xs text-slate-500 max-w-md">
                    Se preferir usar uma aplicação Meta for Developers com OAuth 2.0 oficial para
                    ler comentários nos seus próprios Reels publicados:
                  </p>
                  <button
                    type="button"
                    disabled={isConnectingOAuth}
                    onClick={onConnectOAuth}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-fast whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    {isConnectingOAuth ? 'A abrir OAuth...' : 'Autorizar via Meta OAuth'}
                  </button>
                </div>

                {oauthError && (
                  <div
                    role="alert"
                    className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900"
                  >
                    {oauthError}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <code className="text-[11px] font-mono text-slate-600 break-all">
                    Callback: {callbackUri}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyUri}
                    aria-label="Copiar URL de callback"
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white border border-slate-200 rounded text-slate-700 hover:bg-slate-100 shrink-0"
                  >
                    {copiedUri ? (
                      <>
                        <Check className="w-3 h-3 text-teal-600" />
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
