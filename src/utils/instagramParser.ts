import type { FriendProfile, InteractionType, ReelInteraction, TopicCategory } from '../types/analytics';
import { ALL_CATEGORIES, ALL_SIGNAL_TYPES } from './analyticsEngine';

export type ParseResult =
  | {
      ok: true;
      interactions: ReelInteraction[];
      friendsDiscovered: FriendProfile[];
      sourceFormat: 'custom_json' | 'meta_dm_inbox' | 'meta_activity_export' | 'csv' | 'smart_text';
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Meta's official JSON data export encodes UTF-8 bytes as Latin-1 code points
 * (e.g. "In\u00c3\u00aas" instead of "Inês"). This function repairs mojibake safely.
 */
export function decodeMetaMojibake(input: string): string {
  if (!input || !/[\u00c2-\u00f4][\u0080-\u00bf]/.test(input)) {
    return input;
  }
  try {
    const bytes = new Uint8Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const code = input.charCodeAt(i);
      if (code > 255) return input;
      bytes[i] = code;
    }
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return decoded;
  } catch {
    return input;
  }
}

export function inferCategory(text: string): TopicCategory {
  const lower = decodeMetaMojibake(text).toLowerCase();
  if (
    /(casa|imóvel|imovel|crédito|credito|invest|finanç|financ|arquitetura|decor|apartamento|euribor|imt|arrendar|remodela|t2|t1|etf|poupança|poupanca|banco|imobili)/.test(
      lower
    )
  ) {
    return 'Finanças & Imobiliário';
  }
  if (
    /(viag|jap|tóquio|toquio|quioto|voo|hotel|roteiro|mala|praia|alentejo|vanlife|nomad|nómada|ferias|férias|passaporte|airbnb|espanha|barcelona|italia|itália)/.test(
      lower
    )
  ) {
    return 'Viagens & Mudança';
  }
  if (
    /(saas|startup|carreira|freelance|negócio|negocio|empreend|cv|entrevista|produtiv|b2b|clientes|fatura|remoto|trabalho|founder|marketing|vendas)/.test(
      lower
    )
  ) {
    return 'Carreira & Empreendedorismo';
  }
  if (
    /(maratona|hyrox|treino|corrida|ginásio|ginasio|proteína|proteina|fitness|corr|yoga|sauna|banho frio|atleta|recupera|muscula|mobilidade|sono|hrv)/.test(
      lower
    )
  ) {
    return 'Fitness & Bem-Estar';
  }
  if (
    /(ai|ia|automação|automacao|código|codigo|tech|app|software|modelo|gadget|agente|llm|api|program|dev|dashboard|dados)/.test(
      lower
    )
  ) {
    return 'Tecnologia & IA';
  }
  if (
    /(café|cafe|receita|cerâmica|ceramica|restaurante|cozinha|estilo|atelier|vinho|jantar|brunch|espresso|v60|fotografia|arte|decoração)/.test(
      lower
    )
  ) {
    return 'Gastronomia & Lifestyle';
  }
  return 'Gastronomia & Lifestyle';
}

export function normalizeInteractionType(raw: unknown): InteractionType {
  if (typeof raw !== 'string') return 'like';
  const v = raw.trim().toLowerCase();
  if (ALL_SIGNAL_TYPES.includes(v as InteractionType)) return v as InteractionType;
  if (v.includes('share') || v.includes('partilha') || v.includes('dm') || v.includes('mensagem') || v.includes('enviou')) {
    return 'dm_share';
  }
  if (v.includes('save') || v.includes('guard') || v.includes('coleção') || v.includes('colecao')) {
    return 'save';
  }
  if (v.includes('replay') || v.includes('repeat') || v.includes('repet') || v.includes('loop')) {
    return 'replay';
  }
  if (v.includes('comment') || v.includes('coment') || v.includes('reply') || v.includes('resposta')) {
    return 'comment';
  }
  return 'like';
}

export function normalizeCategory(raw: unknown, titleFallback: string): TopicCategory {
  if (typeof raw === 'string') {
    const clean = decodeMetaMojibake(raw).trim();
    if (ALL_CATEGORIES.includes(clean as TopicCategory)) {
      return clean as TopicCategory;
    }
  }
  return inferCategory(`${String(raw ?? '')} ${titleFallback}`);
}

export function makeFriendId(handle: string): string {
  return `friend_${handle.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase() || 'unknown'}`;
}

export function makeAvatarFallbackDataUrl(name: string): string {
  const cleanName = decodeMetaMojibake(name);
  const initials =
    cleanName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'IG';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" fill="#E0E7FF"/><text x="64" y="72" text-anchor="middle" font-family="sans-serif" font-size="44" font-weight="600" fill="#3730A3">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function slugHandleFromName(name: string): string {
  const normalized = decodeMetaMojibake(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  return normalized ? `@${normalized}` : '@amigo.instagram';
}

export function parseInstagramDataInput(rawInput: string): ParseResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error:
        'O campo de importação está vazio. Cole um ficheiro JSON de exportação do Instagram (DMs, Likes, Guardados), linhas CSV ou texto de Reels.',
    };
  }

  const interactions: ReelInteraction[] = [];
  const friendMap = new Map<string, FriendProfile>();

  const registerFriend = (
    handleRaw: string,
    nameRaw?: string,
    relationshipLabel = 'Importado do Instagram'
  ): FriendProfile => {
    const cleanName = nameRaw ? decodeMetaMojibake(nameRaw).trim() : '';
    const cleanHandleInput = decodeMetaMojibake(handleRaw).trim();
    const cleanHandle = cleanHandleInput.startsWith('@')
      ? cleanHandleInput
      : cleanHandleInput.includes(' ') && !cleanHandleInput.startsWith('@')
        ? slugHandleFromName(cleanHandleInput)
        : `@${cleanHandleInput.replace(/^@+/, '')}`;
    const id = makeFriendId(cleanHandle);
    const existing = friendMap.get(id);
    if (existing) return existing;
    const displayName = cleanName || cleanHandle.replace('@', '');
    const created: FriendProfile = {
      id,
      name: displayName,
      handle: cleanHandle,
      avatarUrl: makeAvatarFallbackDataUrl(displayName),
      relationshipLabel,
    };
    friendMap.set(id, created);
    return created;
  };

  // Try JSON first
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return {
        ok: false,
        error: 'JSON inválido. Verifique se o ficheiro JSON está completo e bem formatado.',
      };
    }

    // Format 1: Array of Reel interactions (Custom JSON or Bookmarklet export)
    if (Array.isArray(parsed)) {
      parsed.forEach((row, index) => {
        if (!row || typeof row !== 'object') return;
        const r = row as Record<string, unknown>;
        const handle = decodeMetaMojibake(
          String(r.friendHandle ?? r.handle ?? r.username ?? r.author ?? r.sender ?? '').trim()
        );
        const title = decodeMetaMojibake(
          String(r.reelTitle ?? r.title ?? r.caption ?? r.share_text ?? r.text ?? '').trim()
        );
        if (!handle || !title) return;

        const friend = registerFriend(
          handle,
          typeof r.friendName === 'string' ? r.friendName : undefined
        );
        const sigType = normalizeInteractionType(r.interactionType ?? r.type ?? r.signal);
        const defaultWatch = sigType === 'dm_share' ? 98 : sigType === 'save' ? 96 : 85;
        const watchPct = Number(r.watchCompletionPct ?? r.watch_pct ?? defaultWatch);
        const replayCount = Number(r.replayCount ?? (sigType === 'replay' ? 3 : 1));
        const tsRaw = r.timestamp ? new Date(String(r.timestamp)) : new Date();

        interactions.push({
          id: String(r.id ?? `imp_${Date.now()}_${index}`),
          friendId: friend.id,
          friendHandle: friend.handle,
          friendName: friend.name,
          reelId: String(r.reelId ?? r.shortcode ?? `reel_${index + 1}`),
          reelTitle: title,
          creatorHandle: decodeMetaMojibake(String(r.creatorHandle ?? r.owner ?? '@creator')),
          category: normalizeCategory(r.category, title),
          interactionType: sigType,
          watchCompletionPct: Number.isFinite(watchPct)
            ? Math.max(10, Math.min(100, Math.round(watchPct)))
            : defaultWatch,
          replayCount: Number.isFinite(replayCount) ? Math.max(1, Math.round(replayCount)) : 1,
          commentText:
            typeof r.commentText === 'string' ? decodeMetaMojibake(r.commentText) : undefined,
          timestamp: Number.isNaN(tsRaw.getTime()) ? new Date().toISOString() : tsRaw.toISOString(),
          durationSeconds: Number(r.durationSeconds ?? 28) || 28,
        });
      });

      if (interactions.length > 0) {
        return {
          ok: true,
          interactions,
          friendsDiscovered: Array.from(friendMap.values()),
          sourceFormat: 'custom_json',
        };
      }
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;

      // Format 2A: Official Meta Instagram Direct Message Inbox JSON (messages/inbox/<thread>/message_1.json)
      // This is the single richest source of friend Reel interactions on the web.
      if (Array.isArray(obj.messages)) {
        const participants = Array.isArray(obj.participants)
          ? (obj.participants as Array<Record<string, unknown>>)
              .map((p) => decodeMetaMojibake(String(p?.name ?? '').trim()))
              .filter(Boolean)
          : [];
        const defaultParticipant = participants[0] || 'Amigo Instagram';

        (obj.messages as Array<Record<string, unknown>>).forEach((msg, idx) => {
          if (!msg || typeof msg !== 'object') return;
          const share =
            msg.share && typeof msg.share === 'object'
              ? (msg.share as Record<string, unknown>)
              : null;
          const contentText =
            typeof msg.content === 'string' ? decodeMetaMojibake(msg.content).trim() : '';
          const shareLink = typeof share?.link === 'string' ? share.link : '';
          const shareText =
            typeof share?.share_text === 'string' ? decodeMetaMojibake(share.share_text).trim() : '';
          const owner =
            typeof share?.original_content_owner === 'string'
              ? `@${decodeMetaMojibake(share.original_content_owner).replace(/^@/, '')}`
              : '@instagram.creator';

          const isReelOrMediaShare =
            Boolean(share) ||
            shareLink.includes('/reel/') ||
            shareLink.includes('/p/') ||
            contentText.includes('instagram.com/reel/');

          if (!isReelOrMediaShare) return;

          const senderName = decodeMetaMojibake(
            String(msg.sender_name ?? defaultParticipant).trim()
          );
          const friend = registerFriend(
            slugHandleFromName(senderName),
            senderName,
            'Via DM Instagram (Meta Export)'
          );

          const title =
            shareText ||
            (contentText && !contentText.startsWith('http') ? contentText : '') ||
            (shareLink ? `Reel partilhado por DM (${owner})` : 'Reel partilhado em conversa DM');

          const tsMs = Number(msg.timestamp_ms);
          const timestamp =
            Number.isFinite(tsMs) && tsMs > 0
              ? new Date(tsMs).toISOString()
              : typeof msg.timestamp === 'string'
                ? new Date(msg.timestamp).toISOString()
                : new Date().toISOString();

          const reactions = Array.isArray(msg.reactions)
            ? (msg.reactions as Array<Record<string, unknown>>)
            : [];
          const reactionNote =
            reactions.length > 0
              ? decodeMetaMojibake(String(reactions[0]?.reaction ?? ''))
              : undefined;

          const commentNote =
            contentText && contentText !== title && !contentText.startsWith('http')
              ? contentText
              : reactionNote
                ? `Reação na DM: ${reactionNote}`
                : undefined;

          interactions.push({
            id: `meta_dm_${idx}_${tsMs || Date.now()}`,
            friendId: friend.id,
            friendHandle: friend.handle,
            friendName: friend.name,
            reelId: shareLink || `reel_dm_${idx}`,
            reelTitle: title.slice(0, 140),
            creatorHandle: owner,
            category: inferCategory(`${title} ${contentText} ${owner}`),
            interactionType: 'dm_share',
            watchCompletionPct: 98,
            replayCount: reactions.length > 0 ? 3 : 2,
            commentText: commentNote,
            timestamp,
            durationSeconds: 32,
          });
        });

        if (interactions.length > 0) {
          return {
            ok: true,
            interactions,
            friendsDiscovered: Array.from(friendMap.values()),
            sourceFormat: 'meta_dm_inbox',
          };
        }
      }

      // Format 2B: Official Meta Instagram Activity Export JSON (likes_media_likes / saved_saved_media / comments_reels_comments)
      const collections: Array<{ key: string; type: InteractionType }> = [
        { key: 'likes_media_likes', type: 'like' },
        { key: 'saved_saved_media', type: 'save' },
        { key: 'comments_reels_comments', type: 'comment' },
        { key: 'impressions_history_videos_watched', type: 'replay' },
        { key: 'interactions', type: 'dm_share' },
      ];

      for (const col of collections) {
        const arr = obj[col.key];
        if (!Array.isArray(arr)) continue;

        arr.forEach((entry, idx) => {
          if (!entry || typeof entry !== 'object') return;
          const e = entry as Record<string, unknown>;
          const stringList = Array.isArray(e.string_list_data)
            ? (e.string_list_data as Array<Record<string, unknown>>)
            : [];
          const firstItem = stringList[0] ?? {};
          const stringMap =
            e.string_map_data && typeof e.string_map_data === 'object'
              ? (e.string_map_data as Record<string, Record<string, unknown>>)
              : {};

          const rawHandle = String(
            e.friendHandle ??
              e.username ??
              stringMap['Media Owner']?.value ??
              e.title ??
              firstItem.value ??
              '@amigo_instagram'
          ).trim();
          const rawTitle = String(
            e.reelTitle ??
              e.caption ??
              stringMap.Comment?.value ??
              firstItem.value ??
              e.title ??
              'Reel do Instagram'
          ).trim();

          const handle = decodeMetaMojibake(rawHandle);
          const title = decodeMetaMojibake(rawTitle);

          const tsSeconds = Number(
            firstItem.timestamp ?? stringMap.Time?.timestamp ?? e.timestamp_ms
          );
          const timestamp =
            Number.isFinite(tsSeconds) && tsSeconds > 0
              ? new Date(tsSeconds > 1e11 ? tsSeconds : tsSeconds * 1000).toISOString()
              : typeof e.timestamp === 'string'
                ? e.timestamp
                : new Date().toISOString();

          const friend = registerFriend(
            handle,
            typeof e.friendName === 'string' ? e.friendName : undefined,
            'Exportação Oficial Meta'
          );
          interactions.push({
            id: `meta_${col.key}_${idx}_${Date.now()}`,
            friendId: friend.id,
            friendHandle: friend.handle,
            friendName: friend.name,
            reelId: `reel_meta_${idx}`,
            reelTitle: title,
            creatorHandle: decodeMetaMojibake(String(e.title ?? '@creator')),
            category: normalizeCategory(e.category, title),
            interactionType: e.interactionType
              ? normalizeInteractionType(e.interactionType)
              : col.type,
            watchCompletionPct: col.type === 'save' ? 96 : col.type === 'replay' ? 98 : 84,
            replayCount: col.type === 'save' || col.type === 'replay' ? 2 : 1,
            commentText:
              col.type === 'comment' && typeof stringMap.Comment?.value === 'string'
                ? decodeMetaMojibake(String(stringMap.Comment.value))
                : undefined,
            timestamp,
            durationSeconds: 30,
          });
        });
      }

      if (interactions.length > 0) {
        return {
          ok: true,
          interactions,
          friendsDiscovered: Array.from(friendMap.values()),
          sourceFormat: 'meta_activity_export',
        };
      }
    }

    return {
      ok: false,
      error:
        'Nenhuma interação válida encontrada no JSON. Suporta ficheiros Meta DM (message_1.json), liked_posts.json, saved_posts.json, reels_comments.json ou array JSON.',
    };
  }

  // Format 3: CSV or Smart Text Paste (e.g. lines copied from Instagram Web / DMs / URLs)
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { ok: false, error: 'Nenhuma linha encontrada para importar.' };
  }

  let isCsvCount = 0;

  lines.forEach((line, idx) => {
    if (idx === 0 && line.toLowerCase().includes('friend_handle')) return;

    // Check if standard comma-separated CSV with >= 3 columns
    const parts = line.split(',').map((p) => p.trim());
    if (parts.length >= 3 && parts[0] && parts[2] && !line.startsWith('http')) {
      isCsvCount += 1;
      const handleRaw = parts[0];
      const friendName = parts[1] || handleRaw.replace('@', '');
      const friend = registerFriend(handleRaw, friendName, 'Importado via CSV');

      const title = parts[2];
      const category = normalizeCategory(parts[3], title);
      const interactionType = normalizeInteractionType(parts[4] ?? 'like');
      const watchPct = Number(parts[5] ?? 85);
      const tsDate = parts[6] ? new Date(parts[6]) : new Date();

      interactions.push({
        id: `csv_${Date.now()}_${idx}`,
        friendId: friend.id,
        friendHandle: friend.handle,
        friendName: friend.name,
        reelId: `reel_csv_${idx}`,
        reelTitle: title,
        creatorHandle: '@creator',
        category,
        interactionType,
        watchCompletionPct: Number.isFinite(watchPct) ? Math.max(10, Math.min(100, watchPct)) : 85,
        replayCount: interactionType === 'replay' ? 3 : 1,
        timestamp: Number.isNaN(tsDate.getTime()) ? new Date().toISOString() : tsDate.toISOString(),
        durationSeconds: 30,
      });
      return;
    }

    // Format 4: Smart Web Paste (e.g. "@sofia.almeida https://www.instagram.com/reel/C9xyz/ Roteiro Japão 14 dias" or "@tiago - Como lançar Micro-SaaS [dm]")
    const handleMatch = line.match(/@([a-zA-Z0-9._]{2,30})/);
    const urlMatch = line.match(/https?:\/\/(?:www\.)?instagram\.com\/(?:reel|reels|p)\/([A-Za-z0-9_-]+)/i);

    if (handleMatch || urlMatch) {
      const extractedHandle = handleMatch ? `@${handleMatch[1]}` : '@amigo.web';
      const cleanedDesc = line
        .replace(httpsRegex, '')
        .replace(/@([a-zA-Z0-9._]{2,30})/, '')
        .replace(/^[\s\-:|•]+|[\s\-:|•]+$/g, '')
        .trim();

      const title =
        cleanedDesc.length >= 3
          ? cleanedDesc
          : urlMatch
            ? `Reel do Instagram (${urlMatch[1]})`
            : 'Reel capturado via Web';

      const lowerLine = line.toLowerCase();
      const detectedType: InteractionType =
        lowerLine.includes('dm') || lowerLine.includes('partilh') || Boolean(urlMatch)
          ? 'dm_share'
          : lowerLine.includes('guard') || lowerLine.includes('save')
            ? 'save'
            : lowerLine.includes('replay')
              ? 'replay'
              : lowerLine.includes('coment')
                ? 'comment'
                : 'like';

      const friend = registerFriend(extractedHandle, undefined, 'Captura Rápida Web');
      interactions.push({
        id: `smart_${Date.now()}_${idx}`,
        friendId: friend.id,
        friendHandle: friend.handle,
        friendName: friend.name,
        reelId: urlMatch ? urlMatch[1] : `reel_smart_${idx}`,
        reelTitle: title,
        creatorHandle: '@instagram.reel',
        category: inferCategory(title),
        interactionType: detectedType,
        watchCompletionPct: detectedType === 'dm_share' ? 98 : 90,
        replayCount: detectedType === 'dm_share' ? 2 : 1,
        timestamp: new Date().toISOString(),
        durationSeconds: 30,
      });
    }
  });

  if (interactions.length === 0) {
    return {
      ok: false,
      error:
        'Formato não reconhecido. Use JSON (Meta DM message_1.json, liked_posts.json), CSV (friend_handle,friend_name,reel_title,...) ou linhas com @handle e título/link do Reel.',
    };
  }

  return {
    ok: true,
    interactions,
    friendsDiscovered: Array.from(friendMap.values()),
    sourceFormat: isCsvCount > 0 ? 'csv' : 'smart_text',
  };
}

const httpsRegex = /https?:\/\/\S+/gi;

/**
 * Generates a browser bookmarklet script that extracts visible Reel links, captions,
 * and participant names from Instagram Web (Direct Inbox or Reels page) as JSON.
 */
export function getInstagramWebExtractorScript(): string {
  return `javascript:(()=>{try{const items=[];const headerEl=document.querySelector('header h1, header h2, [role="main"] h2, a[href^="/"]');const defaultHandle=headerEl?headerEl.textContent.trim():'@amigo.ig';document.querySelectorAll('a[href*="/reel/"],a[href*="/p/"]').forEach((a,i)=>{const text=(a.innerText||a.getAttribute('aria-label')||document.title||'Reel partilhado no Instagram').trim();items.push({friendHandle:defaultHandle,reelTitle:text.slice(0,120)||'Reel capturado no Instagram Web (# '+(i+1)+')',reelId:a.href,interactionType:location.pathname.includes('/direct')?'dm_share':'like',watchCompletionPct:96,timestamp:new Date().toISOString()});});const payload=JSON.stringify(items.length?items:[{friendHandle:defaultHandle,reelTitle:document.title||'Reel Instagram Web',interactionType:'dm_share',watchCompletionPct:95,timestamp:new Date().toISOString()}],null,2);navigator.clipboard.writeText(payload).then(()=>alert('SinalReel: '+Math.max(1,items.length)+' sinais copiados! Cole no SinalReel.'));}catch(e){alert('Erro ao extrair: '+e.message);}})();`;
}
