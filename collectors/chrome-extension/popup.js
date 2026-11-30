/**
 * SignalGram Collector — Control Popup Logic
 */
document.addEventListener('DOMContentLoaded', async () => {
  const backendUrlInput = document.getElementById('backendUrl');
  const ingestTokenInput = document.getElementById('ingestToken');
  const scheduledCheckbox = document.getElementById('scheduledEnabled');
  const priorityFriendsInput = document.getElementById('priorityFriends');
  const lastSyncStatusEl = document.getElementById('lastSyncStatus');
  const lastSyncMetaEl = document.getElementById('lastSyncMeta');
  const saveBtn = document.getElementById('saveBtn');
  const runNowBtn = document.getElementById('runNowBtn');

  async function refreshUi() {
    const stored = await chrome.storage.local.get([
      'backendUrl',
      'ingestToken',
      'scheduledEnabled',
      'priorityFriends',
      'lastSyncAt',
      'lastSyncStatus',
      'totalEventsSent',
    ]);

    backendUrlInput.value = stored.backendUrl || 'http://localhost:3000';
    ingestTokenInput.value = stored.ingestToken || '';
    scheduledCheckbox.checked = stored.scheduledEnabled !== false;
    const friendsList = Array.isArray(stored.priorityFriends) ? stored.priorityFriends : [];
    priorityFriendsInput.value = friendsList.join(', ');

    lastSyncStatusEl.textContent = stored.lastSyncStatus || 'Pronto a intercetar em instagram.com';
    const timeLabel = stored.lastSyncAt
      ? new Date(stored.lastSyncAt).toLocaleTimeString('pt-PT')
      : 'Sem envios ainda';
    lastSyncMetaEl.textContent = `Última atividade: ${timeLabel} · Total enviado: ${
      stored.totalEventsSent || 0
    } eventos`;
  }

  saveBtn.addEventListener('click', async () => {
    const friends = priorityFriendsInput.value
      .split(/[\n,]+/)
      .map((s) => s.trim().replace(/^@+/, ''))
      .filter(Boolean);

    await chrome.storage.local.set({
      backendUrl: backendUrlInput.value.trim() || 'http://localhost:3000',
      ingestToken: ingestTokenInput.value.trim(),
      scheduledEnabled: scheduledCheckbox.checked,
      priorityFriends: friends,
      lastSyncStatus: 'Configuração guardada com sucesso',
    });

    chrome.runtime.sendMessage({ type: 'SIGNALGRAM_UPDATE_ALARM' });
    await refreshUi();
  });

  runNowBtn.addEventListener('click', async () => {
    lastSyncStatusEl.textContent = 'A sincronizar alvos e verificar Reposts...';
    chrome.runtime.sendMessage({ type: 'SIGNALGRAM_RUN_SCHEDULED_NOW' }, () => {
      void refreshUi();
    });
  });

  await refreshUi();
});
