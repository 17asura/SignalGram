import type { FriendProfile, InteractionType, ReelInteraction, TopicCategory } from '../types/analytics';
import { ALL_CATEGORIES, ALL_SIGNAL_TYPES } from './analyticsEngine';

export type ParseResult =
  | {
      ok: true;
      interactions: ReelInteraction[];
      friendsDiscovered: FriendProfile[];
      sourceFormat:
        | 'ig_browser_live'
        | 'custom_json'
        | 'meta_dm_inbox'
        | 'meta_activity_export'
        | 'csv'
        | 'smart_text';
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
  if (
    v.includes('share') ||
    v.includes('partilha') ||
    v.includes('dm') ||
    v.includes('mensagem') ||
    v.includes('enviou') ||
    v.includes('clip')
  ) {
    return 'dm_share';
  }
  if (v.includes('save') || v.includes('guard') || v.includes('coleção') || v.includes('colecao')) {
    return 'save';
  }
  if (v.includes('replay') || v.includes('repeat') || v.includes('repet') || v.includes('loop')) {
    return 'replay';
  }
  if (
    v.includes('comment') ||
    v.includes('coment') ||
    v.includes('reply') ||
    v.includes('resposta')
  ) {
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

/**
 * Parses raw Instagram Web Session API response (`direct_v2/inbox` or `feed/timeline` or `clips`)
 * into structured FriendProfiles and ReelInteractions.
 */
export function parseInstagramWebApiPayload(
  obj: Record<string, unknown>
): { interactions: ReelInteraction[]; friendsDiscovered: FriendProfile[] } {
  const interactions: ReelInteraction[] = [];
  const friendMap = new Map<string, FriendProfile>();

  const registerFriend = (
    handleRaw: string,
    nameRaw?: string,
    avatarUrl?: string,
    relationshipLabel = 'Sessão Instagram Browser'
  ): FriendProfile => {
    const cleanHandle = handleRaw.startsWith('@') ? handleRaw : `@${handleRaw.replace(/^@+/, '')}`;
    const id = makeFriendId(cleanHandle);
    const existing = friendMap.get(id);
    if (existing) {
      if (avatarUrl && existing.avatarUrl.startsWith('data:image/svg')) {
        existing.avatarUrl = avatarUrl;
      }
      return existing;
    }
    const displayName = nameRaw?.trim() || cleanHandle.replace('@', '');
    const created: FriendProfile = {
      id,
      name: displayName,
      handle: cleanHandle,
      avatarUrl:
        avatarUrl && /^https?:\/\//i.test(avatarUrl)
          ? avatarUrl
          : makeAvatarFallbackDataUrl(displayName),
      relationshipLabel,
    };
    friendMap.set(id, created);
    return created;
  };

  // 1. Parse Instagram Web Direct v2 Inbox (`inbox.threads`)
  const inbox =
    obj.inbox && typeof obj.inbox === 'object' ? (obj.inbox as Record<string, unknown>) : obj;
  if (Array.isArray(inbox.threads)) {
    for (const thread of inbox.threads as Array<Record<string, unknown>>) {
      if (!thread || typeof thread !== 'object') continue;
      const users = Array.isArray(thread.users)
        ? (thread.users as Array<Record<string, unknown>>)
        : [];
      const userByPk = new Map<string, FriendProfile>();

      for (const u of users) {
        const pk = String(u.pk ?? u.id ?? u.pk_id ?? '');
        const username = String(u.username ?? '').trim();
        const fullName = String(u.full_name ?? username).trim();
        const pic = typeof u.profile_pic_url === 'string' ? u.profile_pic_url : undefined;
        if (username) {
          const f = registerFriend(username, fullName, pic, 'Amigo em DM Instagram');
          if (pk) userByPk.set(pk, f);
        }
      }

      const defaultFriend =
        Array.from(userByPk.values())[0] ??
        (typeof thread.thread_title === 'string' && thread.thread_title.trim()
          ? registerFriend(
              slugHandleFromName(thread.thread_title),
              thread.thread_title,
              undefined,
              'Amigo em DM Instagram'
            )
          : null);

      if (!defaultFriend) continue;

      const items = Array.isArray(thread.items)
        ? (thread.items as Array<Record<string, unknown>>)
        : [];

      items.forEach((item, idx) => {
        if (!item || typeof item !== 'object') return;
        const senderPk = String(item.user_id ?? '');
        const friend = userByPk.get(senderPk) ?? defaultFriend;

        const itemType = String(item.item_type ?? '');
        const clipObj =
          item.clip && typeof item.clip === 'object'
            ? ((item.clip as Record<string, unknown>).clip as Record<string, unknown>) ??
              (item.clip as Record<string, unknown>)
            : null;
        const mediaShare =
          item.media_share && typeof item.media_share === 'object'
            ? (item.media_share as Record<string, unknown>)
            : null;
        const reelShare =
          item.reel_share && typeof item.reel_share === 'object'
            ? ((item.reel_share as Record<string, unknown>).media as Record<string, unknown>) ??
              (item.reel_share as Record<string, unknown>)
            : null;
        const xmaArr = Array.isArray(item.xma_media_share)
          ? (item.xma_media_share as Array<Record<string, unknown>>)
          : Array.isArray(item.xma_reel_share)
            ? (item.xma_reel_share as Array<Record<string, unknown>>)
            : [];
        const xmaObj =
          xmaArr[0] ??
          (item.xma_media_share && typeof item.xma_media_share === 'object'
            ? (item.xma_media_share as Record<string, unknown>)
            : item.xma_reel_share && typeof item.xma_reel_share === 'object'
              ? (item.xma_reel_share as Record<string, unknown>)
              : null);
        const linkObj =
          item.link && typeof item.link === 'object'
            ? (item.link as Record<string, unknown>)
            : null;

        const mediaNode = clipObj ?? mediaShare ?? reelShare ?? xmaObj;
        const textMsg =
          typeof item.text === 'string'
            ? item.text.trim()
            : typeof linkObj?.text === 'string'
              ? linkObj.text.trim()
              : '';

        const isSharedMedia =
          Boolean(mediaNode) ||
          itemType === 'clip' ||
          itemType === 'media_share' ||
          itemType === 'reel_share' ||
          itemType === 'xma_reel_share' ||
          itemType === 'xma_media_share' ||
          itemType === 'felix_share' ||
          textMsg.includes('/reel/') ||
          textMsg.includes('/p/');

        // Also capture meaningful conversational messages or reactions from friends in DMs
        if (!isSharedMedia && textMsg.length < 3) {
          return;
        }

        const captionObj =
          mediaNode?.caption && typeof mediaNode.caption === 'object'
            ? (mediaNode.caption as Record<string, unknown>)
            : null;
        const captionText =
          typeof captionObj?.text === 'string'
            ? captionObj.text.trim()
            : typeof mediaNode?.title === 'string'
              ? mediaNode.title.trim()
              : typeof mediaNode?.header_title_text === 'string'
                ? mediaNode.header_title_text.trim()
                : typeof mediaNode?.text === 'string'
                  ? mediaNode.text.trim()
                  : textMsg;

        const ownerObj =
          mediaNode?.user && typeof mediaNode.user === 'object'
            ? (mediaNode.user as Record<string, unknown>)
            : null;
        const creatorHandle =
          typeof ownerObj?.username === 'string'
            ? `@${ownerObj.username}`
            : typeof mediaNode?.header_subtitle_text === 'string'
              ? `@${mediaNode.header_subtitle_text.replace(/^@/, '')}`
              : '@instagram.reel';

        const rawTs = Number(item.timestamp);
        const tsMs =
          Number.isFinite(rawTs) && rawTs > 0
            ? rawTs > 1e14
              ? Math.floor(rawTs / 1000) // microseconds
              : rawTs > 1e11
                ? rawTs
                : rawTs * 1000
            : Date.now();

        const reactions =
          item.reactions && typeof item.reactions === 'object'
            ? (item.reactions as Record<string, unknown>)
            : null;
        const likesArr = Array.isArray(reactions?.likes) ? reactions.likes : [];
        const emojisArr = Array.isArray(reactions?.emojis)
          ? (reactions.emojis as Array<Record<string, unknown>>)
          : [];
        const emojiReaction =
          emojisArr.length > 0 ? String(emojisArr[0]?.emoji ?? '❤️') : likesArr.length > 0 ? '❤️' : '';

        const title =
          (captionText || `Reel partilhado por ${friend.name} (${creatorHandle})`)
            .replace(/\s+/g, ' ')
            .slice(0, 140);

        const interactionType: InteractionType = isSharedMedia ? 'dm_share' : 'comment';

        interactions.push({
          id: String(item.item_id ?? `ig_dm_${friend.id}_${idx}_${tsMs}`),
          friendId: friend.id,
          friendHandle: friend.handle,
          friendName: friend.name,
          reelId: String(mediaNode?.code ?? mediaNode?.id ?? `reel_dm_${idx}`),
          reelTitle: title,
          creatorHandle,
          category: inferCategory(`${title} ${textMsg} ${creatorHandle}`),
          interactionType,
          watchCompletionPct: isSharedMedia ? 98 : 92,
          replayCount: emojiReaction ? 3 : 2,
          commentText:
            textMsg && textMsg !== captionText
              ? textMsg
              : emojiReaction
                ? `Reagiu com ${emojiReaction} na DM`
                : undefined,
          timestamp: new Date(tsMs).toISOString(),
          durationSeconds: Number(mediaNode?.video_duration ?? 30) || 30,
        });
      });
    }
  }

  // 2. Parse Feed / Reels items with friend comments & likes (`items` or `media`)
  const feedItems = Array.isArray(obj.items)
    ? (obj.items as Array<Record<string, unknown>>)
    : Array.isArray(obj.feed_items)
      ? (obj.feed_items as Array<Record<string, unknown>>)
      : [];

  feedItems.forEach((rawEntry, fIdx) => {
    const media =
      rawEntry?.media_or_ad && typeof rawEntry.media_or_ad === 'object'
        ? (rawEntry.media_or_ad as Record<string, unknown>)
        : rawEntry?.media && typeof rawEntry.media === 'object'
          ? (rawEntry.media as Record<string, unknown>)
          : rawEntry;
    if (!media || typeof media !== 'object') return;

    const captionObj =
      media.caption && typeof media.caption === 'object'
        ? (media.caption as Record<string, unknown>)
        : null;
    const title = String(
      captionObj?.text ?? media.caption ?? 'Reel no Feed do Instagram'
    )
      .replace(/\s+/g, ' ')
      .slice(0, 140);
    const ownerObj =
      media.user && typeof media.user === 'object'
        ? (media.user as Record<string, unknown>)
        : null;
    const creatorHandle =
      typeof ownerObj?.username === 'string' ? `@${ownerObj.username}` : '@instagram';

    // Friend Likes (`facepile_top_likers` or `likers`)
    const likers = [
      ...(Array.isArray(media.facepile_top_likers)
        ? (media.facepile_top_likers as Array<Record<string, unknown>>)
        : []),
      ...(Array.isArray(media.likers) ? (media.likers as Array<Record<string, unknown>>) : []),
    ];

    likers.forEach((liker, lIdx) => {
      const uname = String(liker?.username ?? '').trim();
      if (!uname) return;
      const fname = String(liker?.full_name ?? uname).trim();
      const pic = typeof liker?.profile_pic_url === 'string' ? liker.profile_pic_url : undefined;
      const friend = registerFriend(uname, fname, pic, 'Gostou de Reel');
      interactions.push({
        id: `ig_like_${media.id ?? fIdx}_${friend.id}_${lIdx}`,
        friendId: friend.id,
        friendHandle: friend.handle,
        friendName: friend.name,
        reelId: String(media.code ?? media.id ?? `reel_feed_${fIdx}`),
        reelTitle: title,
        creatorHandle,
        category: inferCategory(title),
        interactionType: 'like',
        watchCompletionPct: 88,
        replayCount: 1,
        timestamp: new Date().toISOString(),
        durationSeconds: Number(media.video_duration ?? 28) || 28,
      });
    });

    // Friend Comments (`preview_comments` or `comments`)
    const comments = [
      ...(Array.isArray(media.preview_comments)
        ? (media.preview_comments as Array<Record<string, unknown>>)
        : []),
      ...(Array.isArray(media.comments) ? (media.comments as Array<Record<string, unknown>>) : []),
    ];

    comments.forEach((c, cIdx) => {
      const cUser =
        c?.user && typeof c.user === 'object' ? (c.user as Record<string, unknown>) : c;
      const uname = String(cUser?.username ?? '').trim();
      const cText = String(c?.text ?? '').trim();
      if (!uname) return;
      const fname = String(cUser?.full_name ?? uname).trim();
      const pic = typeof cUser?.profile_pic_url === 'string' ? cUser.profile_pic_url : undefined;
      const friend = registerFriend(uname, fname, pic, 'Comentou num Reel');

      interactions.push({
        id: `ig_comment_${c.pk ?? c.id ?? `${fIdx}_${cIdx}`}`,
        friendId: friend.id,
        friendHandle: friend.handle,
        friendName: friend.name,
        reelId: String(media.code ?? media.id ?? `reel_feed_${fIdx}`),
        reelTitle: title,
        creatorHandle,
        category: inferCategory(`${title} ${cText}`),
        interactionType: 'comment',
        watchCompletionPct: 94,
        replayCount: 2,
        commentText: cText || undefined,
        timestamp: new Date().toISOString(),
        durationSeconds: Number(media.video_duration ?? 30) || 30,
      });
    });
  });

  return {
    interactions,
    friendsDiscovered: Array.from(friendMap.values()),
  };
}

export function parseInstagramDataInput(rawInput: string): ParseResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error:
        'Nenhum dado recebido. Inicie a sincronização direta da sua sessão do Instagram no browser ou importe os seus dados reais.',
    };
  }

  const interactions: ReelInteraction[] = [];
  const friendMap = new Map<string, FriendProfile>();

  const registerFriend = (
    handleRaw: string,
    nameRaw?: string,
    relationshipLabel = 'Sessão Instagram'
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
        error: 'JSON inválido. Verifique se o conteúdo copiado da sessão do Instagram está completo.',
      };
    }

    // Format 1: Array of Reel interactions (Live Browser Connector or Custom JSON)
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
        if (typeof r.avatarUrl === 'string' && /^https?:\/\//i.test(r.avatarUrl)) {
          friend.avatarUrl = r.avatarUrl;
        }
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

      // Format 1B: Raw Instagram Web Browser Session API Payload (`inbox.threads` or `items`)
      const webApiParsed = parseInstagramWebApiPayload(obj);
      if (webApiParsed.interactions.length > 0) {
        return {
          ok: true,
          interactions: webApiParsed.interactions,
          friendsDiscovered: webApiParsed.friendsDiscovered,
          sourceFormat: 'ig_browser_live',
        };
      }

      // Format 2A: Official Meta Instagram Direct Message Inbox JSON (messages/inbox/<thread>/message_1.json)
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
            typeof share?.share_text === 'string'
              ? decodeMetaMojibake(share.share_text).trim()
              : '';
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
            'Via DM Instagram'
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

      // Format 2B: Official Meta Instagram Activity Export JSON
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
            'Atividade Instagram'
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
        'Nenhuma interação válida encontrada no JSON. Certifique-se de que a sua sessão do Instagram tem DMs, Reels, gostos ou comentários.',
    };
  }

  // Format 3: CSV or Smart Text Paste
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

    const handleMatch = line.match(/@([a-zA-Z0-9._]{2,30})/);
    const urlMatch = line.match(
      /https?:\/\/(?:www\.)?instagram\.com\/(?:reel|reels|p)\/([A-Za-z0-9_-]+)/i
    );

    if (handleMatch || urlMatch) {
      const extractedHandle = handleMatch ? `@${handleMatch[1]}` : '@amigo.ig';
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
            : 'Reel capturado no Instagram';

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

      const friend = registerFriend(extractedHandle, undefined, 'Sessão Instagram Web');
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
        'Formato não reconhecido. Ligue a sessão do Instagram no browser ou cole dados válidos de interações.',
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
 * Generates the Live Browser Session Bridge script that runs on instagram.com
 * using the user's logged-in browser cookies (`credentials: 'include'`) and `csrftoken`
 * to query Instagram's internal web endpoints (`/api/v1/direct_v2/inbox/` and `/api/v1/feed/reels_tray/`)
 * plus visible DOM interactions, and transmits all real friend Reels, comments, and likes
 * directly back to SignalGram via:
 *  1) Direct cross-origin POST relay to `${appOrigin}/api/instagram/browser-relay`
 *  2) `window.opener.postMessage`
 *  3) Clipboard fallback
 */
export function getInstagramWebExtractorScript(
  appOrigin = typeof window !== 'undefined' ? window.location.origin : '',
  asBookmarklet = false
): string {
  const safeOrigin = appOrigin.replace(/['"\\]/g, '');
  const coreBody = `(async()=>{try{console.clear();console.log('%c[SignalGram] A sincronizar a sua sessão real do Instagram...','color:#4f46e5;font-weight:bold;font-size:14px');const b=document.createElement('div');b.style.cssText='position:fixed;top:16px;right:16px;z-index:2147483647;background:#1e1b4b;color:#fff;padding:14px 20px;border-radius:12px;font-family:system-ui,sans-serif;font-size:13px;font-weight:600;box-shadow:0 10px 25px rgba(0,0,0,0.35);border:1px solid #4f46e5;max-width:420px;line-height:1.4';b.textContent='SignalGram: A ler Reels, DMs, comentários e gostos dos seus amigos...';document.body.appendChild(b);const csrf=(document.cookie.match(/csrftoken=([^;]+)/)||[])[1]||'';const H={'X-IG-App-ID':'936619743392459','X-Requested-With':'XMLHttpRequest','Accept':'application/json'};if(csrf)H['X-CSRFToken']=csrf;let payload=null;try{const r=await fetch('https://www.instagram.com/api/v1/direct_v2/inbox/?persistentBadging=true&folder=&limit=20&thread_message_limit=25',{headers:H,credentials:'include'});if(r.ok)payload=await r.json();}catch(e){}try{const rf=await fetch('https://www.instagram.com/api/v1/feed/reels_tray/',{headers:H,credentials:'include'});if(rf.ok){const fd=await rf.json();if(payload&&fd){payload.feed_items=fd.items||fd.tray||[];}else if(fd){payload=fd;}}}catch(e){}const domItems=[];document.querySelectorAll('a[href*="/reel/"],a[href*="/p/"],div[role="listitem"],div[role="row"],article').forEach((el,i)=>{const a=el.tagName==='A'?el:el.querySelector('a[href*="/reel/"],a[href*="/p/"]');const userEl=el.querySelector('a[href^="/"]:not([href*="/reel/"]):not([href*="/p/"]):not([href*="/direct/"])')||el.querySelector('span[dir="auto"]');const rawName=userEl&&userEl.textContent?userEl.textContent.trim():'';const txt=(el.innerText||'').replace(/\\s+/g,' ').trim();if((a||location.pathname.includes('/direct'))&&(rawName||txt.length>8)){const h=rawName?rawName.replace(/[^a-zA-Z0-9._\\u00C0-\\u017F ]/g,'').trim():'@amigo.ig';if(h.length>=2){domItems.push({friendHandle:h.startsWith('@')?h:'@'+h.toLowerCase().replace(/\\s+/g,'.'),friendName:rawName||h,reelTitle:txt.slice(0,130)||'Reel #'+(i+1),reelId:a?a.href:'dm_msg_'+i,interactionType:location.pathname.includes('/direct')?'dm_share':'like',watchCompletionPct:96,timestamp:new Date().toISOString()});}}});if(!payload||(!payload.inbox&&!payload.items&&!payload.feed_items)){payload=domItems;}let relayed=false;if('${safeOrigin}'){try{const pr=await fetch('${safeOrigin}/api/instagram/browser-relay',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({payload})});relayed=pr.ok;}catch(e){}}if(window.opener){try{window.opener.postMessage({type:'SIGNALGRAM_BROWSER_RAW_SYNC',payload},'*');relayed=true;}catch(e){}}try{await navigator.clipboard.writeText(JSON.stringify(payload));}catch(e){}const count=payload&&payload.inbox&&Array.isArray(payload.inbox.threads)?payload.inbox.threads.length:(Array.isArray(payload)?payload.length:1);b.style.background='#065f46';b.style.borderColor='#10b981';b.textContent='SignalGram: Sincronização concluída ('+count+' conversas/sinais lidos)! '+(relayed?'Já enviado automaticamente para o SignalGram — pode voltar à aba da app.':'Copiado! Cole na aba do SignalGram.');console.log('%c[SignalGram] Sincronização concluída com sucesso! Volte à aba do SignalGram.','color:#10b981;font-weight:bold;font-size:14px');setTimeout(()=>b.remove(),8000);}catch(e){console.error('[SignalGram Erro]',e);alert('SignalGram Erro: '+e.message);}})();`;

  return asBookmarklet ? `javascript:${coreBody}` : coreBody;
}

