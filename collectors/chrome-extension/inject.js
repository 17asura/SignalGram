/**
 * SignalGram Collector — Passive Interceptor (world: "MAIN")
 * Envolve window.fetch e XMLHttpRequest no contexto principal de instagram.com
 * para clonar respostas JSON de /graphql/query e /api/v1/ (Reposts, Reels, Posts,
 * Gostos e Comentários), ignorando qualquer tráfego relacionado com Stories.
 */
(function () {
  'use strict';

  if (window.__SIGNALGRAM_MAIN_INTERCEPTOR_INSTALLED__) {
    return;
  }
  window.__SIGNALGRAM_MAIN_INTERCEPTOR_INSTALLED__ = true;

  // Padrões que NUNCA devem ser recolhidos (proibição total de Stories)
  const STORY_BLOCKED_PATTERNS = [
    /\/api\/v1\/feed\/reels_tray\/?/i,
    /\/api\/v1\/feed\/reels_media\/?/i,
    /\/api\/v1\/stories\/?/i,
    /\/api\/v1\/story_interactions\/?/i,
    /\/api\/v1\/media\/[^/]+\/list_reel_media_viewer\/?/i,
    /PolarisStoriesV3/i,
    /StoriesReelMedia/i,
    /StoriesTrayQuery/i,
  ];

  // Padrões relevantes (/graphql/query e /api/v1/) para Reels, Posts, Reposts, Likes e Comentários
  const ALLOWED_ENDPOINT_PATTERNS = [
    /\/graphql\/query/i,
    /\/api\/v1\/clips\//i,
    /\/api\/v1\/feed\/user\//i,
    /\/api\/v1\/feed\/timeline\/?/i,
    /\/api\/v1\/media\/[^/]+\/(comments|likers|info)\/?/i,
    /\/api\/v1\/reposts\//i,
    /\/api\/v1\/friendships\//i,
  ];

  function isBlockedStoryRequest(url, opName, rawBodyPreview) {
    if (!url) return true;
    for (const pat of STORY_BLOCKED_PATTERNS) {
      if (pat.test(url)) return true;
    }
    if (opName && /story|stories|reels_tray|reels_media/i.test(opName)) {
      return true;
    }
    if (
      typeof rawBodyPreview === 'string' &&
      /PolarisStoriesV3|reels_tray|reels_media/i.test(rawBodyPreview)
    ) {
      return true;
    }
    return false;
  }

  function isRelevantInstagramEndpoint(url) {
    if (!url) return false;
    return ALLOWED_ENDPOINT_PATTERNS.some((pat) => pat.test(url));
  }

  function detectCurrentProfileFromUrl() {
    try {
      const pathParts = window.location.pathname.split('/').filter(Boolean);
      const reserved = new Set([
        'reels',
        'reel',
        'p',
        'explore',
        'direct',
        'accounts',
        'stories',
        'challenge',
        'graphql',
        'api',
      ]);
      if (pathParts.length >= 1 && !reserved.has(pathParts[0].toLowerCase())) {
        return pathParts[0];
      }
    } catch {
      // Ignore
    }
    return undefined;
  }

  function sanitizeStoryKeysInPlace(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    const blockedKeys = [
      'reels_tray',
      'reels_media',
      'story_tray',
      'stories',
      'story',
      'story_ranking_token',
    ];
    for (const key of blockedKeys) {
      if (key in obj) {
        delete obj[key];
      }
    }
    return obj;
  }

  function emitInterceptedPayload(url, operationName, jsonPayload) {
    if (!jsonPayload || typeof jsonPayload !== 'object') return;
    sanitizeStoryKeysInPlace(jsonPayload);

    window.postMessage(
      {
        source: 'SIGNALGRAM_MAIN_INTERCEPTOR',
        type: 'IG_RAW_API_RESPONSE',
        envelope: {
          source: 'extension',
          url: String(url || ''),
          operationName: operationName || undefined,
          targetFriendUsername: detectCurrentProfileFromUrl(),
          capturedAt: new Date().toISOString(),
          payload: jsonPayload,
        },
      },
      window.location.origin
    );
  }

  // 1. Intercetar window.fetch
  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    try {
      const reqInfo = args[0];
      const reqInit = args[1] || {};
      const url =
        typeof reqInfo === 'string'
          ? reqInfo
          : reqInfo && typeof reqInfo.url === 'string'
            ? reqInfo.url
            : response.url || '';

      if (!isRelevantInstagramEndpoint(url)) {
        return response;
      }

      let opName = '';
      if (reqInit && reqInit.headers) {
        if (typeof reqInit.headers.get === 'function') {
          opName = reqInit.headers.get('X-FB-Friendly-Name') || '';
        } else if (typeof reqInit.headers === 'object') {
          opName =
            reqInit.headers['X-FB-Friendly-Name'] ||
            reqInit.headers['x-fb-friendly-name'] ||
            '';
        }
      }
      const bodyStr = typeof reqInit.body === 'string' ? reqInit.body : '';
      if (!opName && bodyStr.includes('fb_api_req_friendly_name=')) {
        const match = bodyStr.match(/fb_api_req_friendly_name=([^&]+)/);
        if (match) opName = decodeURIComponent(match[1]);
      }

      if (isBlockedStoryRequest(url, opName, bodyStr)) {
        return response;
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (response.ok && (contentType.includes('json') || contentType.includes('javascript'))) {
        const cloned = response.clone();
        cloned
          .text()
          .then((rawText) => {
            if (!rawText) return;
            const cleanedText = rawText.replace(/^for\s*\(\s*;\s*;\s*\)\s*;\s*/, '').trim();
            if (!cleanedText.startsWith('{') && !cleanedText.startsWith('[')) return;
            const json = JSON.parse(cleanedText);
            emitInterceptedPayload(url, opName, json);
          })
          .catch(() => {
            // Ignorar erros de parse silenciosamente sem afetar o Instagram
          });
      }
    } catch {
      // Nunca interferir com a execução normal da página
    }
    return response;
  };

  // 2. Intercetar XMLHttpRequest
  const OrigXHR = window.XMLHttpRequest;
  const origOpen = OrigXHR.prototype.open;
  const origSend = OrigXHR.prototype.send;
  const origSetHeader = OrigXHR.prototype.setRequestHeader;

  OrigXHR.prototype.open = function (method, url, ...rest) {
    this.__sg_url = typeof url === 'string' ? url : String(url || '');
    this.__sg_method = method;
    this.__sg_opName = '';
    return origOpen.call(this, method, url, ...rest);
  };

  OrigXHR.prototype.setRequestHeader = function (header, value) {
    if (typeof header === 'string' && header.toLowerCase() === 'x-fb-friendly-name') {
      this.__sg_opName = String(value || '');
    }
    return origSetHeader.call(this, header, value);
  };

  OrigXHR.prototype.send = function (body) {
    try {
      const url = this.__sg_url || '';
      const bodyStr = typeof body === 'string' ? body : '';
      if (!this.__sg_opName && bodyStr.includes('fb_api_req_friendly_name=')) {
        const match = bodyStr.match(/fb_api_req_friendly_name=([^&]+)/);
        if (match) this.__sg_opName = decodeURIComponent(match[1]);
      }

      if (
        isRelevantInstagramEndpoint(url) &&
        !isBlockedStoryRequest(url, this.__sg_opName, bodyStr)
      ) {
        this.addEventListener('load', function () {
          try {
            if (this.status >= 200 && this.status < 300 && this.responseText) {
              const cleaned = this.responseText
                .replace(/^for\s*\(\s*;\s*;\s*\)\s*;\s*/, '')
                .trim();
              if (!cleaned.startsWith('{') && !cleaned.startsWith('[')) return;
              const json = JSON.parse(cleaned);
              emitInterceptedPayload(url, this.__sg_opName, json);
            }
          } catch {
            // Silencioso
          }
        });
      }
    } catch {
      // Silencioso
    }
    return origSend.call(this, body);
  };
})();
