/**
 * SignalGram Autonomous Playwright Worker — Configuration & Anti-Ban Safeguards
 * REGRA ESTRITA: Proibição total de Stories (reels_tray, reels_media, /stories/).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const WORKER_CONFIG = {
  /** Endpoint local do SignalGram */
  backendUrl: process.env.SIGNALGRAM_BACKEND_URL || 'http://localhost:3000',

  /** Token local de autenticação (X-Ingest-Token) visível na aba "Fontes de Dados & Recolha" */
  ingestToken: process.env.INGEST_LOCAL_TOKEN || '',

  /** Diretório persistente do perfil Chromium com a sessão autenticada do Instagram */
  userDataDir:
    process.env.SIGNALGRAM_USER_DATA_DIR || path.resolve(__dirname, '.ig-persistent-profile'),

  /** Ficheiro local onde o worker guarda contadores diários para respeitar limites rígidos */
  dailyStateFile: path.resolve(__dirname, '.worker-daily-state.json'),

  /** Modo headed por omissão (recomendado usar headed ou Xvfb em Linux para evitar deteção) */
  headless: process.env.SIGNALGRAM_HEADLESS === 'true',

  /** Janela horária permitida (hora local 0-23) para simular atividade humana diurna */
  activeWindow: {
    startHour: Number(process.env.SIGNALGRAM_START_HOUR ?? 9),
    endHour: Number(process.env.SIGNALGRAM_END_HOUR ?? 23),
  },

  /** Limites diários rígidos anti-bloqueio */
  dailyLimits: {
    maxRepostRunsPerDay: 2,
    maxReelsRunsPerDay: 2,
    maxProfilesPerRepostRun: 20,
    minProfilesPerRepostRun: 10,
  },

  /** Tempos e jitter aleatório do Job 1 (Determinístico: Perfis & Aba Reposts) */
  repostJobTiming: {
    minProfilePauseMs: 9000,
    maxProfilePauseMs: 21000,
    minTabDwellMs: 4500,
    maxTabDwellMs: 9500,
  },

  /** Tempos e jitter aleatório do Job 2 (Oportunista: Sessão curta em /reels/) */
  reelsJobTiming: {
    minSessionDurationMs: 3 * 60 * 1000, // 3 minutos
    maxSessionDurationMs: 5 * 60 * 1000, // 5 minutos
    minVideoWatchPauseMs: 4000, // 4 segundos por vídeo
    maxVideoWatchPauseMs: 15000, // 15 segundos por vídeo
  },

  /** Lista fallback local de amigos prioritários caso o backend não devolva alvos */
  fallbackTargetFriends: (process.env.SIGNALGRAM_TARGETS || '')
    .split(',')
    .map((s) => s.trim().replace(/^@+/, ''))
    .filter(Boolean),

  /** Padrões de URL de rede intercetados em page.on('response') */
  allowedResponseUrlPatterns: [
    /\/graphql\/query/i,
    /\/api\/v1\/clips\//i,
    /\/api\/v1\/feed\/user\//i,
    /\/api\/v1\/feed\/timeline\/?/i,
    /\/api\/v1\/media\/[^/]+\/(comments|likers|info)\/?/i,
    /\/api\/v1\/reposts\//i,
  ],

  /** Padrões de Stories estritamente bloqueados */
  storyBlockedPatterns: [
    /\/api\/v1\/feed\/reels_tray\/?/i,
    /\/api\/v1\/feed\/reels_media\/?/i,
    /\/api\/v1\/stories\/?/i,
    /\/api\/v1\/story_interactions\/?/i,
    /\/stories\//i,
    /PolarisStoriesV3/i,
    /StoriesReelMedia/i,
    /StoriesTrayQuery/i,
  ],

  /** Padrões de URL que indicam perda de sessão ou checkpoint de segurança -> Paragem imediata */
  securityCheckpointUrlPatterns: [
    /\/accounts\/login/i,
    /\/challenge\//i,
    /\/checkpoint\//i,
    /\/accounts\/suspended/i,
  ],
};
