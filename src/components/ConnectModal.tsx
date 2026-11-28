import { useState, type ChangeEvent } from 'react';
import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  FileJson,
  RefreshCw,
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
  onConnectOAuth: () => Promise<void>;
  onDisconnectOAuth: () => Promise<void>;
  onSyncOAuthNow?: () => Promise<void>;
  onImportParsedData: (interactions: ReelInteraction[], friends: FriendProfile[]) => void;
  onResetDemoData: () => void;
  oauthError: string | null;
  isConnectingOAuth: boolean;
}

const SAMPLE_META_DM_SNIPPET = JSON.stringify(
  {
    participants: [{ name: 'Carolina Mendes' }, { name: 'Utilizador' }],
    messages: [
      {
        sender_name: 'Carolina Mendes',
        timestamp_ms: Date.now() - 1000 * 60 * 60 * 6,
        content: 'Temos mesmo de ver este visto nómada digital para Barcelona!',
        share: {
          link: 'https://www.instagram.com/reel/C9barcelona27/',
          share_text: 'Guia de visto nómada digital e arrendamento em Espanha 2027',
          original_content_owner: 'nomada.europa',
        },
        reactions: [{ reaction: '🔥', actor: 'Carolina Mendes' }],
      },
      {
        sender_name: 'Carolina Mendes',
        timestamp_ms: Date.now() - 1000 * 60 * 60 * 18,
        content: 'Olha o preço destes apartamentos renovados em Gràcia',
        share: {
          link: 'https://www.instagram.com/reel/C9graciaT2/',
          share_text: 'Apartamentos T2 para arrendar em Barcelona: zonas, custos e contratos',
          original_content_owner: 'imobiliario.bcn',
        },
      },
    ],
  },
  null,
  2
);

const SAMPLE_SMART_PASTE_SNIPPET = [
  '@carolina.mendes https://www.instagram.com/reel/C9visto/ Guia visto nómada digital em Espanha 2027 [dm]',
  '@diogo.costa.fit https://www.instagram.com/reel/C9hyrox/ Treino específico de Sled Push para Hyrox [replay]',
].join('\n');

export function ConnectModal({
  isOpen,
  onClose,
  accountStatus,
  onConnectOAuth,
  onDisconnectOAuth,
  onSyncOAuthNow,
  onImportParsedData,
  onResetDemoData,
  oauthError,
  isConnectingOAuth,
}: ConnectModalProps) {
  const [rawInput, setRawInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);
  const [isSyncingOAuth, setIsSyncingOAuth] = useState(false);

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

  const handleCopyBookmarklet = async () => {
    try {
      await navigator.clipboard.writeText(getInstagramWebExtractorScript());
      setCopiedBookmarklet(true);
      setTimeout(() => setCopiedBookmarklet(false), 2500);
    } catch {
      // Ignore clipboard failure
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

    // Multiple files uploaded (e.g. multiple message_1.json DM threads from Meta Export)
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
      `Importados ${files.length} ficheiros: ${allInteractions.length} interações de ${friendsDiscovered.length} perfis.`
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
      meta_dm_inbox: 'DMs Oficiais Meta (message_1.json)',
      meta_activity_export: 'Arquivo de Atividade Meta',
      custom_json: 'JSON Estruturado',
      csv: 'Tabela CSV',
      smart_text: 'Captura Rápida Web',
    };
    onImportParsedData(result.interactions, result.friendsDiscovered);
    setImportSuccess(
      `Importadas ${result.interactions.length} interações de ${result.friendsDiscovered.length} perfis via ${formatNames[result.sourceFormat]}.`
    );
    setRawInput('');
  };

  const handleManualSync = async () => {
    if (!onSyncOAuthNow) return;
    setIsSyncingOAuth(true);
    try {
      await onSyncOAuthNow();
    } finally {
      setIsSyncingOAuth(false);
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
              Hub de Ligação Instagram e Ingestão Multi-Canal
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Combine os 3 métodos mais completos da web para captar 100% das interações dos seus
              amigos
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
          {/* Architecture Explanation Banner */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs text-slate-600 leading-relaxed">
            <p className="font-semibold text-slate-900 mb-1">
              Como captar todas as interações de amigos na Web (Limitações da API vs. Métodos Mais
              Favoráveis)
            </p>
            <p>
              Por políticas de privacidade da Meta, nenhuma API pública permite listar gostos
              privados de terceiros em Reels alheios. O <strong>SinalReel</strong> resolve isto
              combinando os <strong>3 canais oficiais e web mais ricos</strong>: (1){' '}
              <strong>Instagram Graph API OAuth</strong> para comentários, respostas e menções nos
              seus Reels; (2) <strong>Exportação Oficial de DMs Meta</strong> (
              <code className="font-mono">messages/inbox/*/message_1.json</code>), onde ocorrem 90%
              das partilhas e reações de alta intenção entre amigos; e (3){' '}
              <strong>Captura Rápida Web & Bookmarklet</strong> para extrair links de Reels
              diretamente do navegador.
            </p>
          </div>

          {/* Section 1: Real Instagram OAuth */}
          <div className="pt-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  1. Ligação Direta Instagram (OAuth 2.0 Graph API)
                </h3>
                <p className="text-xs text-slate-500 mt-1 max-w-lg">
                  Sincroniza automaticamente os seus Reels publicados, comentários de amigos,
                  respostas em threads e classificação temática em tempo real.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {accountStatus?.connected ? (
                  <>
                    {onSyncOAuthNow && (
                      <button
                        type="button"
                        disabled={isSyncingOAuth}
                        onClick={handleManualSync}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-indigo-50 text-indigo-700 rounded-lg hover:bg-indigo-100 transition-fast whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${isSyncingOAuth ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        Sincronizar Agora
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onDisconnectOAuth}
                      className="px-4 py-2 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-fast whitespace-nowrap"
                    >
                      Desligar {accountStatus.user?.username}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={isConnectingOAuth}
                    onClick={onConnectOAuth}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-fast whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    {isConnectingOAuth ? 'A abrir Instagram...' : 'Autorizar Instagram'}
                  </button>
                )}
              </div>
            </div>

            {oauthError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900"
              >
                {oauthError}
              </div>
            )}

            <div className="bg-slate-50 rounded-lg p-3 flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-slate-600">
                URL de Callback OAuth (configurar em Meta for Developers &gt; Instagram API):
              </span>
              <div className="flex items-center justify-between gap-2">
                <code className="text-xs font-mono text-slate-800 break-all">{callbackUri}</code>
                <button
                  type="button"
                  onClick={handleCopyUri}
                  aria-label="Copiar URL de callback"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 shrink-0 transition-fast"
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
          </div>

          {/* Section 2: Import Meta Official DM Inbox / Activity JSON / CSV / Smart Paste */}
          <div className="pt-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  2. Importar DMs do Instagram (<code className="font-mono">message_1.json</code>),
                  Exportações Meta, CSV ou Smart Paste
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 max-w-lg">
                  Suporta múltiplos ficheiros em simultâneo (ex.: várias conversas de{' '}
                  <code className="font-mono">messages/inbox/*/message_1.json</code> com descodificação
                  UTF-8 automática, <code className="font-mono">liked_posts.json</code>,{' '}
                  <code className="font-mono">saved_posts.json</code> ou colagem direta de{' '}
                  <code className="font-mono">@amigo + link Reel</code>).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRawInput(SAMPLE_META_DM_SNIPPET);
                    setImportError(null);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 rounded-lg transition-fast whitespace-nowrap"
                >
                  <FileJson className="w-3.5 h-3.5" aria-hidden="true" />
                  Exemplo DM Meta
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRawInput(SAMPLE_SMART_PASTE_SNIPPET);
                    setImportError(null);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-fast whitespace-nowrap"
                >
                  Exemplo Links Rápidos
                </button>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap transition-fast">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Selecionar Ficheiro(s)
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
              rows={6}
              aria-label="Conteúdo JSON, CSV ou Links de Reels para importar"
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder='Cole aqui o JSON de DMs da Meta (message_1.json), CSV ou linhas rápidas como: @sofia.almeida https://www.instagram.com/reel/C9xyz/ Roteiro de viagem ao Japão [dm]'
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
              <button
                type="button"
                onClick={onResetDemoData}
                className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 underline-offset-4 hover:underline"
              >
                Repor conjunto de dados de amostra
              </button>

              <button
                type="button"
                onClick={handleImportSubmit}
                className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-fast whitespace-nowrap"
              >
                Processar e Analisar Dados
              </button>
            </div>
          </div>

          {/* Section 3: Web Bookmarklet Extractor */}
          <div className="pt-6 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  3. Extrator Rápido para Instagram Web (Bookmarklet)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 max-w-lg">
                  Execute este snippet na página de Mensagens Diretas (
                  <code className="font-mono">instagram.com/direct/</code>) ou num Reel no computador
                  para copiar automaticamente os Reels visíveis para a área de transferência.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyBookmarklet}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-fast whitespace-nowrap shrink-0"
              >
                {copiedBookmarklet ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-teal-600" />
                    Script Copiado
                  </>
                ) : (
                  <>
                    <Code2 className="w-3.5 h-3.5" />
                    Copiar Bookmarklet Web
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
