/**
 * SignalGram — Coletor 2: Worker Autónomo em Background (Playwright)
 *
 * Características:
 * - Usa chromium.launchPersistentContext para reaproveitar a sessão autenticada localmente
 *   (suporta modo headed ou Xvfb em Linux).
 * - Captura dados EXCLUSIVAMENTE via page.on('response') em /graphql/query e /api/v1/
 *   (sem parsing frágil de DOM).
 * - Exclusão total de Stories (nunca abre /stories/ e descarta reels_tray / reels_media).
 * - Dois ritmos:
 *   1. Job de Reposts/Perfis (determinístico): visita 10–20 amigos prioritários 1–2x por dia.
 *   2. Job de Reels (oportunista): sessões curtas de 3–5 min (máx. 2x por dia) em /reels/ com
 *      pausas de 4–15s por vídeo para captar facepile_top_likers e comentários de amigos.
 * - Proteções anti-bloqueio: limites diários rígidos, janela horária, jitter aleatório e
 *   paragem imediata com alerta crítico caso detete login ou checkpoint de segurança.
 */

import fs from 'node:fs';
import { chromium } from 'playwright';
import { WORKER_CONFIG } from './config.js';

function logInfo(msg) {
  console.log(`[SignalGram-Worker ${new Date().toISOString()}] INFO: ${msg}`);
}

function logWarn(msg) {
  console.warn(`[SignalGram-Worker ${new Date().toISOString()}] WARN: ${msg}`);
}

function logCritical(msg) {
  console.error(`\n========================================================================`);
  console.error(`[SignalGram-Worker ${new Date().toISOString()}] ALERTA CRÍTICO DE SEGURANÇA:`);
  console.error(msg);
  console.error(`========================================================================\n`);
}

function randomJitter(minMs, maxMs) {
  return Math.floor(minMs + Math.random() * (maxMs - minMs));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

function loadDailyState() {
  const today = getTodayKey();
  try {
    if (fs.existsSync(WORKER_CONFIG.dailyStateFile)) {
      const parsed = JSON.parse(fs.readFileSync(WORKER_CONFIG.dailyStateFile, 'utf8'));
      if (parsed && parsed.date === today) {
        return parsed;
      }
    }
  } catch {
    // Reiniciar estado diário
  }
  return {
    date: today,
    repostRunsCount: 0,
    reelsRunsCount: 0,
    profilesVisitedToday: 0,
    haltedBySecurityCheckpoint: false,
  };
}

function saveDailyState(state) {
  try {
    fs.writeFileSync(WORKER_CONFIG.dailyStateFile, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    logWarn(`Não foi possível gravar estado diário: ${err.message}`);
  }
}

function isWithinActiveHours() {
  const hour = new Date().getHours();
  const { startHour, endHour } = WORKER_CONFIG.activeWindow;
  if (startHour <= endHour) {
    return hour >= startHour && hour < endHour;
  }
  return hour >= startHour || hour < endHour;
}

function isBlockedStoryUrl(url) {
  if (!url) return true;
  return WORKER_CONFIG.storyBlockedPatterns.some((pat) => pat.test(url));
}

function isAllowedApiUrl(url) {
  if (!url || isBlockedStoryUrl(url)) return false;
  return WORKER_CONFIG.allowedResponseUrlPatterns.some((pat) => pat.test(url));
}

function isSecurityCheckpointUrl(url) {
  if (!url) return false;
  return WORKER_CONFIG.securityCheckpointUrlPatterns.some((pat) => pat.test(url));
}

async function fetchTargetFriendsFromBackend() {
  const baseUrl = WORKER_CONFIG.backendUrl.replace(/\/+$/, '');
  try {
    const headers = { Accept: 'application/json' };
    if (WORKER_CONFIG.ingestToken) {
      headers['X-Ingest-Token'] = WORKER_CONFIG.ingestToken;
    }
    const resp = await fetch(`${baseUrl}/api/config/targets`, { headers });
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data.activeUsernames) && data.activeUsernames.length > 0) {
        return data.activeUsernames.slice(0, WORKER_CONFIG.dailyLimits.maxProfilesPerRepostRun);
      }
    }
  } catch (err) {
    logWarn(`Não foi possível obter lista de amigos de ${baseUrl}/api/config/targets: ${err.message}`);
  }
  return WORKER_CONFIG.fallbackTargetFriends.slice(
    0,
    WORKER_CONFIG.dailyLimits.maxProfilesPerRepostRun
  );
}

async function forwardResponseToBackend(envelope) {
  const baseUrl = WORKER_CONFIG.backendUrl.replace(/\/+$/, '');
  try {
    const headers = {
      'Content-Type': 'application/json',
    };
    if (WORKER_CONFIG.ingestToken) {
      headers['X-Ingest-Token'] = WORKER_CONFIG.ingestToken;
    }

    const resp = await fetch(`${baseUrl}/api/ingest/instagram`, {
      method: 'POST',
      headers,
      body: JSON.stringify(envelope),
    });

    if (resp.ok) {
      const data = await resp.json();
      if (data.extractedCount > 0) {
        logInfo(
          `Ingeridos +${data.extractedCount} eventos reais (Reposts: ${data.counts?.repost ?? 0}, Comentários: ${data.counts?.comment ?? 0}, Gostos: ${data.counts?.like ?? 0})`
        );
      }
    } else {
      logWarn(`Backend respondeu HTTP ${resp.status} ao ingerir payload.`);
    }
  } catch (err) {
    logWarn(`Erro ao comunicar com backend SignalGram: ${err.message}`);
  }
}

/**
 * Verifica se a página atual redirecionou para login ou checkpoint de segurança.
 * Se sim, interrompe imediatamente toda a recolha e regista alerta nos logs.
 */
function assertNoSecurityCheckpoint(page, dailyState) {
  const currentUrl = page.url();
  if (isSecurityCheckpointUrl(currentUrl)) {
    dailyState.haltedBySecurityCheckpoint = true;
    saveDailyState(dailyState);
    logCritical(
      `Redirecionamento para Login ou Checkpoint detetado (${currentUrl}). ` +
        `O worker parou imediatamente todas as tarefas para proteger a conta. ` +
        `Execute 'npm run login' manualmente para validar a sessão antes de retomar.`
    );
    throw new Error('SECURITY_CHECKPOINT_ABORT');
  }
}

/**
 * Anexa o intercetor passivo page.on('response') que captura exclusivamente JSON
 * de /graphql/query e /api/v1/ (ignorando Stories).
 */
function attachPassiveResponseListener(page, getContextFriend) {
  page.on('response', async (response) => {
    try {
      const url = response.url();
      if (!isAllowedApiUrl(url)) return;

      const status = response.status();
      if (status < 200 || status >= 300) return;

      const contentType = (response.headers()['content-type'] || '').toLowerCase();
      if (!contentType.includes('json') && !contentType.includes('javascript')) return;

      const rawText = await response.text();
      if (!rawText) return;
      const cleaned = rawText.replace(/^for\s*\(\s*;\s*;\s*\)\s*;\s*/, '').trim();
      if (!cleaned.startsWith('{') && !cleaned.startsWith('[')) return;

      // Descartar respostas de Stories caso venham num doc_id de GraphQL
      if (/PolarisStoriesV3|reels_tray|reels_media/i.test(cleaned.slice(0, 400))) {
        return;
      }

      const jsonPayload = JSON.parse(cleaned);
      const reqHeaders = response.request().headers();
      const operationName =
        reqHeaders['x-fb-friendly-name'] || reqHeaders['X-FB-Friendly-Name'] || undefined;

      if (operationName && /story|stories|reels_tray|reels_media/i.test(operationName)) {
        return;
      }

      await forwardResponseToBackend({
        source: 'playwright',
        url,
        operationName,
        targetFriendUsername: getContextFriend(),
        capturedAt: new Date().toISOString(),
        payload: jsonPayload,
      });
    } catch {
      // Ignorar respostas parciais ou canceladas pela navegação
    }
  });
}

/**
 * JOB 1 (Determinístico): Visita a lista de amigos prioritários (10–20 perfis) 1–2x por dia
 * para captar novas republicações (Reposts) e interações visíveis via page.on('response'),
 * com pausas aleatórias realistas entre perfis. NUNCA toca em Stories.
 */
async function runRepostsProfileJob(page, dailyState, setContextFriend) {
  if (dailyState.repostRunsCount >= WORKER_CONFIG.dailyLimits.maxRepostRunsPerDay) {
    logInfo(
      `Limite diário do Job de Reposts atingido (${dailyState.repostRunsCount}/${WORKER_CONFIG.dailyLimits.maxRepostRunsPerDay}). A aguardar próximo dia.`
    );
    return;
  }

  const targets = await fetchTargetFriendsFromBackend();
  if (targets.length === 0) {
    logWarn(
      'Nenhum amigo prioritário configurado em GET /api/config/targets. Adicione amigos na aba "Fontes de Dados & Recolha" da webapp.'
    );
    return;
  }

  logInfo(`A iniciar Job Determinístico de Reposts/Perfis para ${targets.length} amigos...`);

  for (let i = 0; i < targets.length; i++) {
    const username = targets[i].replace(/^@+/, '').trim();
    if (!username) continue;

    setContextFriend(username);
    const profileUrl = `https://www.instagram.com/${encodeURIComponent(username)}/`;
    logInfo(`[${i + 1}/${targets.length}] A visitar perfil @${username}...`);

    await page.goto(profileUrl, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await sleep(
      randomJitter(
        WORKER_CONFIG.repostJobTiming.minTabDwellMs,
        WORKER_CONFIG.repostJobTiming.maxTabDwellMs
      )
    );
    assertNoSecurityCheckpoint(page, dailyState);

    // Ativar a aba de Reposts do perfil (sem usar parsing de DOM para extrair dados —
    // os dados reais vêm exclusivamente do tráfego GraphQL intercetado em page.on('response'))
    const repostTabLocator = page
      .locator('a[href*="/reposts"], a[role="tab"]:has-text("Repost")')
      .first();
    const hasRepostTab = await repostTabLocator.count().catch(() => 0);
    if (hasRepostTab > 0) {
      await repostTabLocator.click({ timeout: 5000 }).catch(() => {});
      await sleep(
        randomJitter(
          WORKER_CONFIG.repostJobTiming.minTabDwellMs,
          WORKER_CONFIG.repostJobTiming.maxTabDwellMs
        )
      );
      assertNoSecurityCheckpoint(page, dailyState);
    }

    dailyState.profilesVisitedToday += 1;
    saveDailyState(dailyState);

    if (i < targets.length - 1) {
      const pauseMs = randomJitter(
        WORKER_CONFIG.repostJobTiming.minProfilePauseMs,
        WORKER_CONFIG.repostJobTiming.maxProfilePauseMs
      );
      logInfo(`Pausa anti-bloqueio com jitter: ${(pauseMs / 1000).toFixed(1)}s antes do próximo perfil...`);
      await sleep(pauseMs);
    }
  }

  setContextFriend(undefined);
  dailyState.repostRunsCount += 1;
  saveDailyState(dailyState);
  logInfo(
    `Job de Reposts/Perfis concluído (${dailyState.repostRunsCount}/${WORKER_CONFIG.dailyLimits.maxRepostRunsPerDay} execuções hoje).`
  );
}

/**
 * JOB 2 (Oportunista): Sessões curtas (3 a 5 minutos, máximo 2x por dia) em /reels/
 * com pausas aleatórias de 4 a 15 segundos por vídeo para captar gostos e comentários
 * de amigos no contexto social (facepile_top_likers, comentários prioritários) via page.on('response').
 */
async function runOpportunisticReelsJob(page, dailyState, setContextFriend) {
  if (dailyState.reelsRunsCount >= WORKER_CONFIG.dailyLimits.maxReelsRunsPerDay) {
    logInfo(
      `Limite diário do Job de Reels atingido (${dailyState.reelsRunsCount}/${WORKER_CONFIG.dailyLimits.maxReelsRunsPerDay}).`
    );
    return;
  }

  setContextFriend(undefined);
  const sessionDurationMs = randomJitter(
    WORKER_CONFIG.reelsJobTiming.minSessionDurationMs,
    WORKER_CONFIG.reelsJobTiming.maxSessionDurationMs
  );
  logInfo(
    `A iniciar Job Oportunista em /reels/ por ${(sessionDurationMs / 60000).toFixed(1)} minutos...`
  );

  await page.goto('https://www.instagram.com/reels/', {
    waitUntil: 'domcontentloaded',
    timeout: 35000,
  });
  await sleep(randomJitter(4000, 7000));
  assertNoSecurityCheckpoint(page, dailyState);

  const endTime = Date.now() + sessionDurationMs;
  let videosWatched = 0;

  while (Date.now() < endTime) {
    assertNoSecurityCheckpoint(page, dailyState);
    videosWatched += 1;
    const watchPause = randomJitter(
      WORKER_CONFIG.reelsJobTiming.minVideoWatchPauseMs,
      WORKER_CONFIG.reelsJobTiming.maxVideoWatchPauseMs
    );
    logInfo(`Reel #${videosWatched}: a aguardar ${(watchPause / 1000).toFixed(1)}s (captura passiva de rede)...`);
    await sleep(watchPause);

    // Avançar para o próximo Reel no player nativo com tecla ArrowDown
    await page.keyboard.press('ArrowDown');
  }

  dailyState.reelsRunsCount += 1;
  saveDailyState(dailyState);
  logInfo(
    `Job Oportunista de Reels concluído (${videosWatched} vídeos percorridos; ${dailyState.reelsRunsCount}/${WORKER_CONFIG.dailyLimits.maxReelsRunsPerDay} sessões hoje).`
  );
}

let isShuttingDown = false;
let activeBrowserContext = null;

async function handleSignal(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logInfo(`Recebido ${signal} (PM2/Linux). A fechar contexto Chromium de forma limpa...`);
  if (activeBrowserContext) {
    await activeBrowserContext.close().catch(() => {});
  }
  process.exit(0);
}

process.on('SIGINT', () => void handleSignal('SIGINT'));
process.on('SIGTERM', () => void handleSignal('SIGTERM'));

async function runSingleCollectionCycle({ isLoginMode, jobArg }) {
  const dailyState = loadDailyState();
  if (dailyState.haltedBySecurityCheckpoint && !isLoginMode) {
    logCritical(
      'O worker encontra-se suspenso devido a um checkpoint de segurança anterior hoje. ' +
        'Execute `npm run login` para validar a sessão manualmente.'
    );
    return { status: 'halted_checkpoint' };
  }

  if (!isLoginMode && !isWithinActiveHours()) {
    logInfo(
      `Fora da janela horária configurada (${WORKER_CONFIG.activeWindow.startHour}h–${WORKER_CONFIG.activeWindow.endHour}h). A aguardar horário diurno.`
    );
    return { status: 'outside_hours' };
  }

  const repostQuotaReached =
    dailyState.repostRunsCount >= WORKER_CONFIG.dailyLimits.maxRepostRunsPerDay;
  const reelsQuotaReached =
    dailyState.reelsRunsCount >= WORKER_CONFIG.dailyLimits.maxReelsRunsPerDay;

  if (!isLoginMode && !jobArg && repostQuotaReached && reelsQuotaReached) {
    logInfo(
      `Limites diários já atingidos hoje (Reposts: ${dailyState.repostRunsCount}/${WORKER_CONFIG.dailyLimits.maxRepostRunsPerDay}, Reels: ${dailyState.reelsRunsCount}/${WORKER_CONFIG.dailyLimits.maxReelsRunsPerDay}).`
    );
    return { status: 'daily_quota_complete' };
  }

  logInfo(
    `A abrir contexto persistente Chromium (headless=${isLoginMode ? false : WORKER_CONFIG.headless}) em: ${WORKER_CONFIG.userDataDir}`
  );
  const context = await chromium.launchPersistentContext(WORKER_CONFIG.userDataDir, {
    headless: isLoginMode ? false : WORKER_CONFIG.headless,
    viewport: { width: 1366, height: 840 },
    locale: 'pt-PT',
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox'],
  });
  activeBrowserContext = context;

  let currentContextFriend;
  const page = context.pages()[0] || (await context.newPage());
  attachPassiveResponseListener(page, () => currentContextFriend);

  try {
    if (isLoginMode) {
      logInfo(
        'Modo de Login inicial: inicie sessão na sua conta do Instagram na janela aberta. Feche o browser quando terminar.'
      );
      await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded' });
      await page.waitForEvent('close', { timeout: 0 }).catch(() => {});
      dailyState.haltedBySecurityCheckpoint = false;
      saveDailyState(dailyState);
      return { status: 'login_complete' };
    }

    // Verificar sessão inicial em instagram.com (sem abrir Stories)
    await page.goto('https://www.instagram.com/', {
      waitUntil: 'domcontentloaded',
      timeout: 35000,
    });
    await sleep(randomJitter(3500, 6000));
    assertNoSecurityCheckpoint(page, dailyState);

    if (jobArg === 'reposts') {
      await runRepostsProfileJob(page, dailyState, (u) => {
        currentContextFriend = u;
      });
    } else if (jobArg === 'reels') {
      await runOpportunisticReelsJob(page, dailyState, (u) => {
        currentContextFriend = u;
      });
    } else {
      // Executa o ciclo completo respeitando os limites diários (1. Reposts -> pausa -> 2. Reels)
      await runRepostsProfileJob(page, dailyState, (u) => {
        currentContextFriend = u;
      });
      await sleep(randomJitter(8000, 15000));
      await runOpportunisticReelsJob(page, dailyState, (u) => {
        currentContextFriend = u;
      });
    }
    return { status: 'cycle_complete' };
  } catch (err) {
    if (err.message === 'SECURITY_CHECKPOINT_ABORT') {
      return { status: 'halted_checkpoint' };
    }
    logWarn(`Execução interrompida: ${err.message}`);
    return { status: 'error' };
  } finally {
    activeBrowserContext = null;
    await context.close().catch(() => {});
  }
}

async function main() {
  const args = process.argv.slice(2);
  const isLoginMode = args.includes('--login');
  const isDaemonMode =
    !isLoginMode &&
    (args.includes('--daemon') || process.env.SIGNALGRAM_DAEMON === 'true');
  const jobArg = args.find((a) => a.startsWith('--job='))?.split('=')[1];

  if (!isDaemonMode) {
    const res = await runSingleCollectionCycle({ isLoginMode, jobArg });
    if (res.status === 'halted_checkpoint') {
      process.exit(1);
    }
    return;
  }

  logInfo(
    'Modo Daemon PM2 ativo (--daemon). O worker irá gerir automaticamente os ciclos diários com jitter aleatório.'
  );

  while (!isShuttingDown) {
    const res = await runSingleCollectionCycle({ isLoginMode: false, jobArg });
    if (isShuttingDown) break;

    // Pausa entre verificações no modo daemon PM2:
    // - Se completou um ciclo ou quota diária: aguarda entre 3h30 e 5h30 com jitter
    // - Se fora de horas ou suspenso por checkpoint: aguarda entre 45 e 75 minutos
    const waitMs =
      res.status === 'cycle_complete' || res.status === 'daily_quota_complete'
        ? randomJitter(210 * 60 * 1000, 330 * 60 * 1000)
        : randomJitter(45 * 60 * 1000, 75 * 60 * 1000);

    logInfo(
      `[Daemon PM2] Próxima verificação agendada em ${Math.round(waitMs / 60000)} minutos (estado atual: ${res.status}).`
    );
    await sleep(waitMs);
  }
}

main().catch((err) => {
  console.error('Erro fatal no worker:', err);
  process.exit(1);
});

