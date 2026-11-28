import { useState, type ChangeEvent } from 'react';
import { Check, Copy, ExternalLink, Upload, X } from 'lucide-react';
import type {
  FriendProfile,
  InstagramAccountStatus,
  ReelInteraction,
} from '../types/analytics';
import { parseInstagramDataInput } from '../utils/instagramParser';

interface ConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  accountStatus: InstagramAccountStatus | null;
  onConnectOAuth: () => Promise<void>;
  onDisconnectOAuth: () => Promise<void>;
  onImportParsedData: (interactions: ReelInteraction[], friends: FriendProfile[]) => void;
  onResetDemoData: () => void;
  oauthError: string | null;
  isConnectingOAuth: boolean;
}

const SAMPLE_EXPORT_SNIPPET = JSON.stringify(
  [
    {
      friendHandle: '@carolina.mendes',
      friendName: 'Carolina Mendes',
      reelTitle: 'Guia de visto nómada digital em Espanha 2027',
      category: 'Viagens & Mudança',
      interactionType: 'dm_share',
      watchCompletionPct: 99,
    },
    {
      friendHandle: '@carolina.mendes',
      friendName: 'Carolina Mendes',
      reelTitle: 'Apartamentos para arrendar em Barcelona: zonas e preços',
      category: 'Finanças & Imobiliário',
      interactionType: 'save',
      watchCompletionPct: 96,
    },
  ],
  null,
  2
);

export function ConnectModal({
  isOpen,
  onClose,
  accountStatus,
  onConnectOAuth,
  onDisconnectOAuth,
  onImportParsedData,
  onResetDemoData,
  oauthError,
  isConnectingOAuth,
}: ConnectModalProps) {
  const [rawInput, setRawInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);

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

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setRawInput(content);
      setImportError(null);
      setImportSuccess(null);
    };
    reader.readAsText(file);
  };

  const handleImportSubmit = () => {
    setImportError(null);
    setImportSuccess(null);
    const result = parseInstagramDataInput(rawInput);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    onImportParsedData(result.interactions, result.friendsDiscovered);
    setImportSuccess(
      `Importadas ${result.interactions.length} interações de ${result.friendsDiscovered.length} perfis.`
    );
    setRawInput('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4 sticky top-0 bg-white z-10">
          <div>
            <h2 id="connect-modal-title" className="text-lg font-semibold text-slate-900">
              Ligar Conta Instagram e Fontes de Dados
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Autentique via OAuth do Instagram ou importe ficheiros JSON/CSV de interações
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de ligação"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 flex flex-col divide-y divide-slate-200 gap-6">
          {/* Section 1: Real Instagram OAuth */}
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  1. Ligação Direta Instagram (OAuth)
                </h3>
                <p className="text-xs text-slate-500 mt-1 max-w-md">
                  Liga a sua conta para sincronizar Reels e comentários de amigos diretamente pela
                  Instagram Graph API.
                </p>
              </div>

              {accountStatus?.connected ? (
                <button
                  type="button"
                  onClick={onDisconnectOAuth}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Desligar {accountStatus.user?.username}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isConnectingOAuth}
                  onClick={onConnectOAuth}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  {isConnectingOAuth ? 'A abrir Instagram...' : 'Autorizar Instagram'}
                </button>
              )}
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
                URL de Callback OAuth (para configurar no Meta for Developers):
              </span>
              <div className="flex items-center justify-between gap-2">
                <code className="text-xs font-mono text-slate-800 break-all">{callbackUri}</code>
                <button
                  type="button"
                  onClick={handleCopyUri}
                  aria-label="Copiar URL de callback"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 shrink-0"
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

          {/* Section 2: Import Instagram JSON / CSV */}
          <div className="pt-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  2. Importar Exportação JSON ou CSV do Instagram
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Compatível com ficheiros Meta (<code className="font-mono">liked_posts.json</code>,{' '}
                  <code className="font-mono">saved_posts.json</code>) ou registos JSON/CSV.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRawInput(SAMPLE_EXPORT_SNIPPET);
                    setImportError(null);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  Carregar exemplo JSON
                </button>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Abrir ficheiro
                  <input
                    type="file"
                    accept=".json,.csv,.txt"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={5}
              aria-label="Conteúdo JSON ou CSV para importar"
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder='Cole aqui o conteúdo JSON ou CSV (ex.: [{"friendHandle":"@amigo","reelTitle":"Roteiro Japão","interactionType":"save"}])'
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
                className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Processar e Analisar Dados
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
