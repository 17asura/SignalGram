/**
 * SignalGram Collector — Isolated World Content Script
 * Recebe os payloads clonados de inject.js via window.postMessage e encaminha-os
 * para o background service worker. Também executa a ativação suave da aba de
 * Republicações (Reposts) quando solicitado pela recolha agendada (sem nunca tocar em Stories).
 */
(function () {
  'use strict';

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (
      !event.data ||
      event.data.source !== 'SIGNALGRAM_MAIN_INTERCEPTOR' ||
      event.data.type !== 'IG_RAW_API_RESPONSE'
    ) {
      return;
    }

    try {
      chrome.runtime.sendMessage({
        type: 'SIGNALGRAM_FORWARD_INGEST',
        envelope: event.data.envelope,
      });
    } catch {
      // O service worker pode estar a reiniciar
    }
  });

  // Quando o background.js abre um perfil agendado para verificar a aba de Reposts:
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'SIGNALGRAM_CLICK_REPOSTS_TAB') {
      try {
        // Nunca clicar em elementos de Stories (canvas/rings de avatar)
        const tabLinks = Array.from(
          document.querySelectorAll('a[role="tab"], div[role="tablist"] a, a[href*="/reposts"]')
        );
        const repostTab = tabLinks.find((el) => {
          const href = (el.getAttribute('href') || '').toLowerCase();
          const text = (el.textContent || '').toLowerCase();
          const aria = (el.getAttribute('aria-label') || '').toLowerCase();
          if (href.includes('stories') || aria.includes('story')) return false;
          return (
            href.includes('repost') ||
            text.includes('repost') ||
            text.includes('republica') ||
            aria.includes('repost') ||
            aria.includes('republica')
          );
        });

        if (repostTab && typeof repostTab.click === 'function') {
          repostTab.click();
          sendResponse({ ok: true, clickedRepostTab: true });
          return true;
        }
        sendResponse({ ok: true, clickedRepostTab: false });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
      return true;
    }
    return false;
  });
})();
