/**
 * SignalGram Collector — Background Service Worker (Manifest V3)
 * - Recebe payloads intercetados passivamente em instagram.com e envia para POST /api/ingest/instagram.
 * - Gere recolha agendada via chrome.alarms (1–2x por dia) para verificar a aba de Reposts
 *   dos amigos prioritários sincronizados a partir de GET /api/config/targets, com pausas
 *   aleatórias realistas entre perfis. NUNCA abre nem interage com Stories.
 */

const DEFAULT_SETTINGS = {
  backendUrl: 'http://localhost:3000',
  ingestToken: '',
  scheduledEnabled: true,
  intervalMinutes: 720, // 12 horas (2x por dia)
  priorityFriends: [],
  lastSyncAt: null,
  lastSyncStatus: 'Aguardando primeira recolha',
  totalEventsSent: 0,
};

const ALARM_NAME = 'signalgram_scheduled_reposts_check';

async function getSettings() {
  const stored = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  return { ...DEFAULT_SETTINGS, ...stored };
}

async function saveSettings(patch) {
  await chrome.storage.local.set(patch);
}

function randomJitterMs(minMs, maxMs) {
  return Math.floor(minMs + Math.random() * (maxMs - minMs));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function syncTargetsFromBackend() {
  const settings = await getSettings();
  const baseUrl = (settings.backendUrl || 'http://localhost:3000').replace(/\/+$/, '');
  try {
    const headers = { Accept: 'application/json' };
    if (settings.ingestToken) {
      headers['X-Ingest-Token'] = settings.ingestToken;
    }
    const resp = await fetch(`${baseUrl}/api/config/targets`, { headers });
    if (!resp.ok) return settings.priorityFriends;
    const data = await resp.json();
    if (Array.isArray(data.activeUsernames) && data.activeUsernames.length > 0) {
      await saveSettings({ priorityFriends: data.activeUsernames });
      return data.activeUsernames;
    }
  } catch {
    // Fallback para lista local
  }
  return settings.priorityFriends || [];
}

async function sendEnvelopeToBackend(envelope) {
  const settings = await getSettings();
  const baseUrl = (settings.backendUrl || 'http://localhost:3000').replace(/\/+$/, '');

  // Segurança extra: bloquear qualquer URL de Stories antes de enviar
  if (
    envelope?.url &&
    /reels_tray|reels_media|\/stories\/|PolarisStoriesV3/i.test(String(envelope.url))
  ) {
    return { ok: false, skippedStory: true };
  }

  try {
    const headers = {
      'Content-Type': 'application/json',
    };
    if (settings.ingestToken) {
      headers['X-Ingest-Token'] = settings.ingestToken;
    }

    const resp = await fetch(`${baseUrl}/api/ingest/instagram`, {
      method: 'POST',
      headers,
      body: JSON.stringify(envelope),
    });

    if (!resp.ok) {
      const errJson = await resp.json().catch(() => ({}));
      const msg = errJson.message || `Erro HTTP ${resp.status}`;
      await saveSettings({
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: `Falha no envio: ${msg}`,
      });
      return { ok: false, error: msg };
    }

    const result = await resp.json();
    const extracted = Number(result.extractedCount || 0);
    const nextTotal = Number(settings.totalEventsSent || 0) + extracted;

    await saveSettings({
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: `Sincronizado (${extracted} novos sinais extraídos)`,
      totalEventsSent: nextTotal,
    });

    return { ok: true, extractedCount: extracted };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Servidor local inacessível';
    await saveSettings({
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: `Erro de ligação: ${msg}`,
    });
    return { ok: false, error: msg };
  }
}

/**
 * Recolha agendada: percorre os amigos prioritários com atrasos aleatórios realistas (12–28s),
 * abre o perfil em segundo plano e ativa a aba de Reposts (sem nunca abrir Stories).
 */
async function runScheduledRepostsCollection() {
  const settings = await getSettings();
  if (!settings.scheduledEnabled) return;

  const friends = await syncTargetsFromBackend();
  const cleanFriends = (Array.isArray(friends) ? friends : [])
    .map((u) => String(u || '').trim().replace(/^@+/, ''))
    .filter(Boolean)
    .slice(0, 15);

  if (cleanFriends.length === 0) {
    await saveSettings({
      lastSyncStatus: 'Agendamento ativo (adicione amigos prioritários na webapp)',
    });
    return;
  }

  await saveSettings({
    lastSyncStatus: `A verificar Reposts de ${cleanFriends.length} amigos em background...`,
  });

  for (let i = 0; i < cleanFriends.length; i++) {
    const username = cleanFriends[i];
    // URL direto do perfil (nunca /stories/)
    const profileUrl = `https://www.instagram.com/${encodeURIComponent(username)}/`;

    let tab = null;
    try {
      tab = await chrome.tabs.create({ url: profileUrl, active: false });
      // Aguardar carregamento inicial do perfil e interceção passiva de GraphQL
      await sleep(randomJitterMs(5500, 9000));

      if (tab?.id) {
        // Pedir ao content.js para clicar na aba de Reposts do perfil
        await chrome.tabs
          .sendMessage(tab.id, { type: 'SIGNALGRAM_CLICK_REPOSTS_TAB' })
          .catch(() => {});
        await sleep(randomJitterMs(4500, 7500));
        await chrome.tabs.remove(tab.id).catch(() => {});
      }
    } catch {
      if (tab?.id) {
        await chrome.tabs.remove(tab.id).catch(() => {});
      }
    }

    // Pausa aleatória realista entre perfis (12 a 25 segundos)
    if (i < cleanFriends.length - 1) {
      await sleep(randomJitterMs(12000, 25000));
    }
  }

  await saveSettings({
    lastSyncAt: new Date().toISOString(),
    lastSyncStatus: `Verificação agendada concluída (${cleanFriends.length} perfis verificados)`,
  });
}

async function configureAlarm() {
  const settings = await getSettings();
  await chrome.alarms.clear(ALARM_NAME);
  if (settings.scheduledEnabled) {
    const periodInMinutes = Math.max(60, Number(settings.intervalMinutes) || 720);
    chrome.alarms.create(ALARM_NAME, {
      delayInMinutes: 5,
      periodInMinutes,
    });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void configureAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    void runScheduledRepostsCollection();
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'SIGNALGRAM_FORWARD_INGEST' && message.envelope) {
    sendEnvelopeToBackend(message.envelope).then(sendResponse);
    return true;
  }

  if (message?.type === 'SIGNALGRAM_UPDATE_ALARM') {
    configureAlarm().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message?.type === 'SIGNALGRAM_RUN_SCHEDULED_NOW') {
    runScheduledRepostsCollection().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message?.type === 'SIGNALGRAM_SYNC_TARGETS') {
    syncTargetsFromBackend().then((targets) => sendResponse({ ok: true, targets }));
    return true;
  }

  return false;
});
