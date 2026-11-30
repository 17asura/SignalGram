import type { FriendProfile, InteractionType, ReelInteraction, TopicCategory } from '../types/analytics.ts';
import { ALL_CATEGORIES, ALL_SIGNAL_TYPES } from './analyticsEngine.ts';
import {
  convertNormalizedEventsToInteractions,
  extractAccountDossierFromObject,
  mergeFriendProfiles,
  normalizeInstagramPayload,
} from './instagramNormalizer.ts';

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

  const rules: Array<{ category: TopicCategory; patterns: RegExp[] }> = [
    {
      category: 'Viagens & Mudança',
      patterns: [
        /\b(viag\w*|jap[aã]o|kyoto|quioto|t[oó]quio|tokyo|voo\w*|hotel|roteiro|nomad\w*|n[oó]mada|mudan[cç]a|passaporte|airbnb|f[eé]rias|vanlife|alentejo|barcelona|it[aá]lia)\b/g,
      ],
    },
    {
      category: 'Tecnologia & IA',
      patterns: [
        /\b(ai|ia|automa[cç][aã]o|c[oó]digo|tech|software|agente\w*|llm\w*|api|program\w*|dev|dashboard|dados|infraestrutura|cloud|github|open[- ]source)\b/g,
      ],
    },
    {
      category: 'Carreira & Empreendedorismo',
      patterns: [
        /\b(saas|startup\w*|carreira|freelance\w*|neg[oó]cio\w*|empreend\w*|entrevista|produtiv\w*|b2b|cliente\w*|fatura\w*|founder|pre-seed|seed|marketing|vendas)\b/g,
      ],
    },
    {
      category: 'Finanças & Imobiliário',
      patterns: [
        /\b(casa|im[oó]ve\w*|cr[eé]dito|invest\w*|finan[cç]\w*|apartamento|loft|euribor|imt|arrendar|remodela\w*|t1|t2|t3|etf\w*|poupan[cç]a|banco\w*|imobili\w*|empreiteiro\w*|liquidez)\b/g,
      ],
    },
    {
      category: 'Fitness & Bem-Estar',
      patterns: [
        /\b(maratona\w*|hyrox|treino\w*|corrida|gin[aá]sio|prote[ií]na|fitness|yoga|sauna|banho frio|atleta|recupera\w*|muscula\w*|mobilidade|sono|hrv)\b/g,
      ],
    },
    {
      category: 'Gastronomia & Lifestyle',
      patterns: [
        /\b(caf[eé]|receita\w*|cer[aâ]mica|restaurante\w*|cozinha|estilo|atelier\w*|vinho\w*|jantar|brunch|espresso|v60|fotografia|arte|decora[cç][aã]o|arquitetura)\b/g,
      ],
    },
  ];

  let bestCategory: TopicCategory = 'Gastronomia & Lifestyle';
  let bestScore = 0;

  for (const rule of rules) {
    let score = 0;
    for (const pattern of rule.patterns) {
      const matches = lower.match(pattern);
      if (matches) {
        score += matches.length;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = rule.category;
    }
  }

  return bestCategory;
}

export function normalizeInteractionType(raw: unknown): InteractionType {
  if (typeof raw !== 'string') return 'like';
  const v = raw.trim().toLowerCase();
  if (ALL_SIGNAL_TYPES.includes(v as InteractionType)) return v as InteractionType;
  if (v.includes('repost') || v.includes('republica')) {
    return 'repost';
  }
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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" fill="#131824"/><rect x="2" y="2" width="124" height="124" fill="none" stroke="#F59E0B" stroke-opacity="0.35" stroke-width="2"/><text x="64" y="74" text-anchor="middle" font-family="sans-serif" font-size="42" font-weight="700" fill="#F8FAFC">${initials}</text></svg>`;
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

  // 2. Parse Following Users (`following_users` or `users`)
  const followingUsers = Array.isArray(obj.following_users)
    ? (obj.following_users as Array<Record<string, unknown>>)
    : Array.isArray(obj.users)
      ? (obj.users as Array<Record<string, unknown>>)
      : [];

  for (const u of followingUsers) {
    if (!u || typeof u !== 'object') continue;
    const uname = String(u.username ?? '').trim();
    if (!uname) continue;
    const fname = String(u.full_name ?? uname).trim();
    const pic = typeof u.profile_pic_url === 'string' ? u.profile_pic_url : undefined;
    const f = registerFriend(uname, fname, pic, 'Amigo no Instagram');
    const dossier = extractAccountDossierFromObject(u);
    if (dossier) {
      f.dossier = dossier;
    }
  }

  // Helper to ingest a single media/Reel object (from feed, web_profile_info or friend_feeds — strictly excluding Stories)
  const ingestMediaNode = (
    rawEntry: Record<string, unknown>,
    fIdx: number,
    explicitFriend?: FriendProfile
  ) => {
    const unwrapped =
      rawEntry?.media_or_ad && typeof rawEntry.media_or_ad === 'object'
        ? (rawEntry.media_or_ad as Record<string, unknown>)
        : rawEntry?.media && typeof rawEntry.media === 'object'
          ? (rawEntry.media as Record<string, unknown>)
          : rawEntry?.clip && typeof rawEntry.clip === 'object'
            ? (rawEntry.clip as Record<string, unknown>)
            : rawEntry?.node && typeof rawEntry.node === 'object'
              ? (rawEntry.node as Record<string, unknown>)
              : rawEntry;
    const media =
      unwrapped?.media && typeof unwrapped.media === 'object'
        ? (unwrapped.media as Record<string, unknown>)
        : unwrapped;
    if (!media || typeof media !== 'object') return;

    // Exclusão estrita de objetos de Stories
    const productType = String(media.product_type ?? media.media_product_type ?? '').toLowerCase();
    const reelType = String(media.reel_type ?? media.story_type ?? '').toLowerCase();
    if (
      productType === 'story' ||
      productType === 'stories' ||
      reelType.includes('story') ||
      media.expiring_at !== undefined ||
      media.story_cta !== undefined ||
      media.is_reel_media === true
    ) {
      return;
    }

    const captionObj =
      media.caption && typeof media.caption === 'object'
        ? (media.caption as Record<string, unknown>)
        : null;
    const edgeCaptionEdges =
      media.edge_media_to_caption &&
      typeof media.edge_media_to_caption === 'object' &&
      Array.isArray((media.edge_media_to_caption as Record<string, unknown>).edges)
        ? ((media.edge_media_to_caption as Record<string, unknown>).edges as Array<
            Record<string, unknown>
          >)
        : [];
    const edgeCaptionNode =
      edgeCaptionEdges[0]?.node && typeof edgeCaptionEdges[0].node === 'object'
        ? (edgeCaptionEdges[0].node as Record<string, unknown>)
        : null;

    const title = String(
      captionObj?.text ??
        edgeCaptionNode?.text ??
        (typeof media.caption === 'string' ? media.caption : undefined) ??
        media.title ??
        'Reel no Feed do Instagram'
    )
      .replace(/\s+/g, ' ')
      .slice(0, 140);
    const ownerObj =
      media.user && typeof media.user === 'object'
        ? (media.user as Record<string, unknown>)
        : media.owner && typeof media.owner === 'object'
          ? (media.owner as Record<string, unknown>)
          : null;
    const ownerUsername = typeof ownerObj?.username === 'string' ? ownerObj.username.trim() : '';
    const creatorHandle = ownerUsername
      ? `@${ownerUsername}`
      : explicitFriend?.handle ?? '@instagram';

    const rawTakenAt = Number(
      media.taken_at ?? media.taken_at_timestamp ?? media.device_timestamp ?? 0
    );
    const mediaTimestamp =
      Number.isFinite(rawTakenAt) && rawTakenAt > 0
        ? new Date(rawTakenAt > 1e11 ? rawTakenAt : rawTakenAt * 1000).toISOString()
        : new Date().toISOString();

    const isExplicitRepost = Boolean(
      media.repost_context || media.reposted_by || media.repost_info || media.is_repost
    );

    const authorFriend =
      explicitFriend ??
      (ownerUsername
        ? registerFriend(
            ownerUsername,
            typeof ownerObj?.full_name === 'string' ? ownerObj.full_name : ownerUsername,
            typeof ownerObj?.profile_pic_url === 'string' ? ownerObj.profile_pic_url : undefined,
            isExplicitRepost ? 'Republicou Reel/Post' : 'Publicou / Republicou Reel'
          )
        : null);

    const mediaCode = media.code ?? media.shortcode ?? media.shortCode;
    const mediaIdentifier = mediaCode ?? media.id ?? media.pk;

    if (authorFriend && (captionObj?.text || edgeCaptionNode?.text || mediaIdentifier)) {
      interactions.push({
        id: `ig_post_${mediaIdentifier ?? fIdx}_${authorFriend.id}`,
        friendId: authorFriend.id,
        friendHandle: authorFriend.handle,
        friendName: authorFriend.name,
        reelId: String(mediaIdentifier ?? `reel_friend_${fIdx}`),
        shortcode: typeof mediaCode === 'string' ? mediaCode : undefined,
        reelTitle: title,
        creatorHandle,
        category: inferCategory(title),
        interactionType: isExplicitRepost ? 'repost' : 'dm_share',
        watchCompletionPct: 98,
        replayCount: isExplicitRepost ? 3 : 2,
        commentText: isExplicitRepost
          ? 'Republicação (Repost) de Reel/Post'
          : 'Publicação / Republicação de Reel do amigo',
        timestamp: mediaTimestamp,
        durationSeconds: Number(media.video_duration ?? 30) || 30,
      });
    }

    // Friend Likes (`facepile_top_likers`, `likers`, or `social_context`)
    const likers = [
      ...(Array.isArray(media.facepile_top_likers)
        ? (media.facepile_top_likers as Array<Record<string, unknown>>)
        : []),
      ...(Array.isArray(media.likers) ? (media.likers as Array<Record<string, unknown>>) : []),
      ...(Array.isArray(media.top_likers)
        ? (media.top_likers as Array<unknown>).map((u) =>
            typeof u === 'string' ? { username: u } : (u as Record<string, unknown>)
          )
        : []),
    ];

    likers.forEach((liker, lIdx) => {
      if (!liker || typeof liker !== 'object') return;
      const uname = String(liker.username ?? '').trim();
      if (!uname) return;
      const fname = String(liker.full_name ?? uname).trim();
      const pic = typeof liker.profile_pic_url === 'string' ? liker.profile_pic_url : undefined;
      const friend = registerFriend(uname, fname, pic, 'Gostou de Reel');
      interactions.push({
        id: `ig_like_${mediaIdentifier ?? fIdx}_${friend.id}_${lIdx}`,
        friendId: friend.id,
        friendHandle: friend.handle,
        friendName: friend.name,
        reelId: String(mediaIdentifier ?? `reel_feed_${fIdx}`),
        shortcode: typeof mediaCode === 'string' ? mediaCode : undefined,
        reelTitle: title,
        creatorHandle,
        category: inferCategory(title),
        interactionType: 'like',
        watchCompletionPct: 90,
        replayCount: 1,
        timestamp: mediaTimestamp,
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
      if (!c || typeof c !== 'object') return;
      const cUser =
        c.user && typeof c.user === 'object' ? (c.user as Record<string, unknown>) : c;
      const uname = String(cUser?.username ?? '').trim();
      const cText = String(c.text ?? '').trim();
      if (!uname) return;
      const fname = String(cUser?.full_name ?? uname).trim();
      const pic = typeof cUser?.profile_pic_url === 'string' ? cUser.profile_pic_url : undefined;
      const friend = registerFriend(uname, fname, pic, 'Comentou num Reel');

      interactions.push({
        id: `ig_comment_${c.pk ?? c.id ?? `${fIdx}_${cIdx}`}`,
        friendId: friend.id,
        friendHandle: friend.handle,
        friendName: friend.name,
        reelId: String(mediaIdentifier ?? `reel_feed_${fIdx}`),
        shortcode: typeof mediaCode === 'string' ? mediaCode : undefined,
        reelTitle: title,
        creatorHandle,
        category: inferCategory(`${title} ${cText}`),
        interactionType: 'comment',
        watchCompletionPct: 95,
        replayCount: 2,
        commentText: cText || undefined,
        timestamp: mediaTimestamp,
        durationSeconds: Number(media.video_duration ?? 30) || 30,
      });
    });
  };

  // 3. Parse Friend Feeds (`friend_feeds`: array of `{ friend, items }`)
  if (Array.isArray(obj.friend_feeds)) {
    (obj.friend_feeds as Array<Record<string, unknown>>).forEach((bundle, bIdx) => {
      if (!bundle || typeof bundle !== 'object') return;
      const fr = bundle.friend as Record<string, unknown> | undefined;
      let explicitFriend: FriendProfile | undefined;
      if (fr && typeof fr.username === 'string') {
        explicitFriend = registerFriend(
          fr.username,
          typeof fr.full_name === 'string' ? fr.full_name : fr.username,
          typeof fr.profile_pic_url === 'string' ? fr.profile_pic_url : undefined,
          'Amigo Seguido no Instagram'
        );
        const dossier = extractAccountDossierFromObject(fr);
        if (dossier) {
          explicitFriend.dossier = dossier;
        }
      }
      const items = Array.isArray(bundle.items)
        ? (bundle.items as Array<Record<string, unknown>>)
        : [];
      items.forEach((it, idx) => ingestMediaNode(it, bIdx * 100 + idx, explicitFriend));
    });
  }

  // 4. Parse Feed / Timeline / Reposts items (`items`, `feed_items`, `clips`, `reposts`) — NEVER Stories/tray
  const feedItems = [
    ...(Array.isArray(obj.items) ? (obj.items as Array<Record<string, unknown>>) : []),
    ...(Array.isArray(obj.feed_items) ? (obj.feed_items as Array<Record<string, unknown>>) : []),
    ...(Array.isArray(obj.clips) ? (obj.clips as Array<Record<string, unknown>>) : []),
    ...(Array.isArray(obj.reposts) ? (obj.reposts as Array<Record<string, unknown>>) : []),
    ...(Array.isArray(obj.liked_items) ? (obj.liked_items as Array<Record<string, unknown>>) : []),
    ...(Array.isArray(obj.saved_items) ? (obj.saved_items as Array<Record<string, unknown>>) : []),
  ];

  feedItems.forEach((rawEntry, fIdx) => ingestMediaNode(rawEntry, fIdx));

  // 5. Parse DOM items extracted from visible Instagram page (`dom_items`)
  if (Array.isArray(obj.dom_items)) {
    (obj.dom_items as Array<Record<string, unknown>>).forEach((domRow, dIdx) => {
      if (!domRow || typeof domRow !== 'object') return;
      const handle = String(domRow.friendHandle ?? '@amigo.instagram').trim();
      const title = String(domRow.reelTitle ?? '').trim();
      if (!title || title.length < 4) return;
      const friend = registerFriend(
        handle,
        typeof domRow.friendName === 'string' ? domRow.friendName : handle,
        undefined,
        'Página Instagram Ativa'
      );
      const sigType = normalizeInteractionType(domRow.interactionType);
      interactions.push({
        id: `ig_dom_${dIdx}_${Math.abs(title.length * 31 + dIdx)}`,
        friendId: friend.id,
        friendHandle: friend.handle,
        friendName: friend.name,
        reelId: String(domRow.reelId ?? `dom_${dIdx}`),
        reelTitle: title.slice(0, 140),
        creatorHandle: friend.handle,
        category: inferCategory(title),
        interactionType: sigType,
        watchCompletionPct: Number(domRow.watchCompletionPct ?? 95) || 95,
        replayCount: 2,
        timestamp:
          typeof domRow.timestamp === 'string' ? domRow.timestamp : new Date().toISOString(),
        durationSeconds: 30,
      });
    });
  }

  // Merge with normalizeInstagramPayload so all rich dossiers (biography, followersCount, engagementRatePct, shortcodes, playCount, locations, mentions) are preserved
  const normalized = normalizeInstagramPayload(obj, { source: 'account_scraper' });
  const normalizedInteractions = convertNormalizedEventsToInteractions(normalized.events);

  for (const nf of normalized.friendsDiscovered) {
    const existing = friendMap.get(nf.id);
    if (existing) {
      friendMap.set(nf.id, mergeFriendProfiles(existing, nf));
    } else {
      friendMap.set(nf.id, nf);
    }
  }

  const seenInteractionByKey = new Map<string, number>();
  const mergedInteractions: ReelInteraction[] = [];

  for (const item of [...interactions, ...normalizedInteractions]) {
    const typeGroup =
      item.interactionType === 'repost' || item.interactionType === 'dm_share'
        ? 'post_or_repost'
        : item.interactionType;
    const commentDiscriminator =
      item.interactionType === 'comment' ? (item.commentText ?? '').slice(0, 24) : '';
    const key = `${item.friendId}:${typeGroup}:${item.shortcode ?? item.reelId}:${commentDiscriminator}`;
    const existingIdx = seenInteractionByKey.get(key);
    if (existingIdx === undefined) {
      seenInteractionByKey.set(key, mergedInteractions.length);
      mergedInteractions.push(item);
    } else {
      const prev = mergedInteractions[existingIdx];
      mergedInteractions[existingIdx] = {
        ...prev,
        shortcode: prev.shortcode ?? item.shortcode,
        likesCount: prev.likesCount ?? item.likesCount,
        commentsCount: prev.commentsCount ?? item.commentsCount,
        playCount: prev.playCount ?? item.playCount,
        locationName: prev.locationName ?? item.locationName,
        mentions: prev.mentions?.length ? prev.mentions : item.mentions,
        hashtags: prev.hashtags?.length ? prev.hashtags : item.hashtags,
        audioTitle: prev.audioTitle ?? item.audioTitle,
        audioArtist: prev.audioArtist ?? item.audioArtist,
        mediaUrl: prev.mediaUrl ?? item.mediaUrl,
      };
    }
  }

  return {
    interactions: mergedInteractions,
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

  // Prevent accidentally parsing the JavaScript connector script itself if the user's clipboard still holds the script
  if (
    trimmed.includes('[SignalGram]') ||
    trimmed.startsWith('(async()=>') ||
    trimmed.startsWith('javascript:') ||
    (trimmed.includes('document.createElement') && trimmed.includes('X-IG-App-ID'))
  ) {
    return {
      ok: false,
      error:
        'A área de transferência ainda contém o código do Conector (e não os dados extraídos). Na aba do Instagram, após executar o comando na Console, clique no botão "📋 Copiar Dados JSON Extraídos" que aparece no banner do SignalGram no canto superior direito e volte a clicar em Importar.',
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

    // First run the meticulous instagram-account-scraper normalizer on any JSON array or object
    const normalizedResult = normalizeInstagramPayload(parsed, { source: 'account_scraper' });
    const normalizedInteractions = convertNormalizedEventsToInteractions(normalizedResult.events);
    for (const nf of normalizedResult.friendsDiscovered) {
      friendMap.set(nf.id, nf);
    }

    // Format 1: Array of Reel interactions or Account-Scraper Profiles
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
          typeof r.friendName === 'string'
            ? r.friendName
            : typeof r.fullName === 'string'
              ? r.fullName
              : undefined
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

      const combinedArrayInteractions = [
        ...normalizedInteractions,
        ...interactions.filter(
          (i) => !normalizedInteractions.some((ni) => ni.reelId === i.reelId && ni.friendId === i.friendId)
        ),
      ];

      if (combinedArrayInteractions.length > 0 || friendMap.size > 0) {
        return {
          ok: true,
          interactions: combinedArrayInteractions,
          friendsDiscovered: Array.from(friendMap.values()),
          sourceFormat: 'custom_json',
        };
      }
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;

      // Format 1B: Raw Instagram Web Browser Session API Payload (`inbox.threads`, `friend_feeds`, `following_users`, `items`, `dom_items`, `web_profile_info`)
      const webApiParsed = parseInstagramWebApiPayload(obj);
      if (
        webApiParsed.interactions.length > 0 ||
        webApiParsed.friendsDiscovered.length > 0
      ) {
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
    // Never treat JavaScript or code lines as CSV
    if (/[{};]|=>|function\s*\(|document\.|window\./.test(line)) return;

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
 * using the user's logged-in browser cookies (`credentials: 'include'`, `csrftoken`, `ds_user_id`)
 * to query Instagram's same-origin endpoints allowed by Instagram's Content-Security-Policy:
 *  - `/api/v1/friendships/{ds_user_id}/following/` (friends followed by the user)
 *  - `/api/v1/users/web_profile_info/?username={friend}` (full account dossier + timeline/video edges)
 *  - `/api/v1/feed/user/{friend_pk}/` (friends' published/reposted Reels, likes, and comments)
 *  - `/api/v1/feed/timeline/`, `/api/v1/feed/liked/`, `/api/v1/feed/saved/posts/`
 *  - `https://i.instagram.com/api/v1/direct_v2/inbox/` (shared Reels in DMs)
 *  - Visible DOM elements on the current Instagram page
 * NOTE: Strictly excludes any Stories endpoints (`reels_tray`, `reels_media`, `stories`).
 * Captures Chrome DevTools `copy` synchronously before the first `await` AND renders an interactive
 * 1-click "📋 Copiar Dados JSON Extraídos" button in the floating banner so clipboard copy never fails
 * even when DevTools Console holds focus.
 */
export function getInstagramWebExtractorScript(): string {
  return `(()=>{const devCopy=typeof copy==='function'?copy:null;(async()=>{try{console.clear();console.log('%c[SignalGram] A extrair Dossiers de Conta, Reels, republicações, gostos e comentários da sua sessão do Instagram...','color:#f59e0b;font-weight:bold;font-size:14px');const old=document.getElementById('sg-live-banner');if(old)old.remove();const b=document.createElement('div');b.id='sg-live-banner';b.style.cssText='position:fixed;top:16px;right:16px;z-index:2147483647;background:#090b10;color:#f8fafc;padding:16px 20px;border-radius:12px;font-family:system-ui,sans-serif;font-size:13px;font-weight:600;box-shadow:0 20px 44px rgba(0,0,0,0.8);border:1px solid rgba(245,158,11,0.55);max-width:460px;line-height:1.45';const msg=document.createElement('div');msg.textContent='SignalGram: A extrair dossiers de perfil, Reels, republicações, gostos e comentários...';b.appendChild(msg);document.body.appendChild(b);const csrf=(document.cookie.match(/csrftoken=([^;]+)/)||[])[1]||'';const uid=(document.cookie.match(/ds_user_id=([^;]+)/)||[])[1]||'';const H={'X-IG-App-ID':'936619743392459','X-ASBD-ID':'129477','X-IG-WWW-Claim':'0','X-Requested-With':'XMLHttpRequest','Accept':'*/*'};if(csrf)H['X-CSRFToken']=csrf;const bundle={following_users:[],friend_feeds:[],feed_items:[],items:[],liked_items:[],saved_items:[],inbox:null,dom_items:[]};const safeGet=async(u)=>{try{const r=await fetch(u,{headers:H,credentials:'include'});if(r.ok&&(r.headers.get('content-type')||'').includes('json'))return await r.json();}catch(e){}return null;};const [tlRes,flwRes,ibxRes,likRes,savRes]=await Promise.all([safeGet('https://www.instagram.com/api/v1/feed/timeline/'),uid?safeGet('https://www.instagram.com/api/v1/friendships/'+uid+'/following/?count=30'):Promise.resolve(null),safeGet('https://i.instagram.com/api/v1/direct_v2/inbox/?persistentBadging=true&folder=&limit=20&thread_message_limit=20'),safeGet('https://www.instagram.com/api/v1/feed/liked/?count=15'),safeGet('https://www.instagram.com/api/v1/feed/saved/posts/?count=15')]);if(tlRes){if(Array.isArray(tlRes.feed_items))bundle.feed_items.push(...tlRes.feed_items);if(Array.isArray(tlRes.items))bundle.items.push(...tlRes.items);}if(flwRes&&Array.isArray(flwRes.users)){bundle.following_users.push(...flwRes.users);}if(ibxRes&&ibxRes.inbox){bundle.inbox=ibxRes.inbox;}if(likRes&&Array.isArray(likRes.items)){bundle.liked_items.push(...likRes.items);}if(savRes&&Array.isArray(savRes.items)){bundle.saved_items.push(...savRes.items.map(s=>s.media||s));}const uniqFriends=[];const seenPk=new Set();bundle.following_users.forEach(u=>{const pk=String(u.pk||u.id||u.username||'');if(pk&&!seenPk.has(pk)){seenPk.add(pk);uniqFriends.push(u);}});bundle.following_users=uniqFriends;const inspectTargetCount=Math.min(12,uniqFriends.length);if(inspectTargetCount>0){msg.textContent='SignalGram: A inspecionar dossiers completos (web_profile_info + Reels) de '+inspectTargetCount+' contas...';const fFeeds=await Promise.all(uniqFriends.slice(0,inspectTargetCount).map(async(fr)=>{const [fd,wp]=await Promise.all([fr.pk?safeGet('https://www.instagram.com/api/v1/feed/user/'+fr.pk+'/?count=12'):Promise.resolve(null),fr.username?safeGet('https://www.instagram.com/api/v1/users/web_profile_info/?username='+encodeURIComponent(fr.username)):Promise.resolve(null)]);const profUser=wp&&wp.data&&wp.data.user?{...fr,...wp.data.user}:fr;const edgeMedia=profUser&&profUser.edge_owner_to_timeline_media&&Array.isArray(profUser.edge_owner_to_timeline_media.edges)?profUser.edge_owner_to_timeline_media.edges:[];const felixMedia=profUser&&profUser.edge_felix_video_timeline&&Array.isArray(profUser.edge_felix_video_timeline.edges)?profUser.edge_felix_video_timeline.edges:[];const items=[...(fd&&Array.isArray(fd.items)?fd.items:[]),...edgeMedia,...felixMedia];return{friend:profUser,items};}));fFeeds.forEach(f=>{if(f)bundle.friend_feeds.push(f);});}const seenDom=new Set();const reservedPaths=new Set(['reel','reels','p','direct','explore','stories','accounts','Início','Pesquisa','Explorar','Reels','Mensagens','Notificações','Criar','Perfil']);document.querySelectorAll('article,a[href*="/reel/"],a[href*="/p/"],div[role="listitem"],div[role="row"]').forEach((el,i)=>{const a=el.tagName==='A'?el:el.querySelector('a[href*="/reel/"],a[href*="/p/"]');const href=a?a.getAttribute('href')||'':'';let handle='';el.querySelectorAll('a[href^="/"]').forEach(link=>{if(handle)return;const lh=(link.getAttribute('href')||'').split('?')[0].replace(/^\\/+|\\/+$/g,'');if(lh&&!lh.includes('/')&&!reservedPaths.has(lh)&&/^[a-zA-Z0-9._]{2,30}$/.test(lh)){handle='@'+lh;}});if(!handle&&uniqFriends[i%Math.max(1,uniqFriends.length)]){handle='@'+uniqFriends[i%uniqFriends.length].username;}if(!handle)handle='@amigo.instagram';const txt=((el.innerText||a?.getAttribute('aria-label')||'').replace(/\\s+/g,' ').trim());const label=txt.length>=5?txt.slice(0,150):(href?'Reel/Post capturado ('+href+')':'');const key=handle+':'+(href||label.slice(0,50));if(label.length>=5&&!seenDom.has(key)){seenDom.add(key);bundle.dom_items.push({friendHandle:handle,friendName:handle.replace(/^@/,''),reelTitle:label,reelId:href||'ig_dom_'+i,interactionType:location.pathname.includes('/direct')?'dm_share':'repost',watchCompletionPct:96,timestamp:new Date().toISOString()});}});const totalSignals=bundle.friend_feeds.reduce((acc,f)=>acc+(f.items?f.items.length:0),0)+bundle.feed_items.length+bundle.items.length+bundle.liked_items.length+bundle.saved_items.length+(bundle.inbox&&Array.isArray(bundle.inbox.threads)?bundle.inbox.threads.length:0)+bundle.dom_items.length;const totalAccounts=Math.max(uniqFriends.length,bundle.friend_feeds.length,1);const jsonStr=JSON.stringify(bundle);window.__SIGNALGRAM_LAST_DUMP__=jsonStr;let sentToOpener=false;if(window.opener){try{window.opener.postMessage({type:'SIGNALGRAM_BROWSER_RAW_SYNC',payload:bundle},'*');sentToOpener=true;}catch(e){}}const doCopy=(str)=>{let ok=false;try{if(devCopy){devCopy(str);ok=true;}}catch(e){}if(!ok){try{const ta=document.createElement('textarea');ta.value=str;ta.style.cssText='position:fixed;top:-9999px;left:-9999px';document.body.appendChild(ta);ta.focus();ta.select();ok=document.execCommand('copy');ta.remove();}catch(e){}}return ok;};let copied=doCopy(jsonStr);if(!copied){try{await navigator.clipboard.writeText(jsonStr);copied=true;}catch(e){}}b.style.background='#064e3b';b.style.borderColor='#10b981';msg.textContent='SignalGram: '+totalAccounts+' dossiers e '+totalSignals+' sinais/Reels extraídos! '+(sentToOpener?'Transmitido automaticamente para o SignalGram!':copied?'Copiado! Volte ao SignalGram e clique em Importar.':'Clique no botão abaixo para copiar os dados:');const act=document.createElement('div');act.style.cssText='margin-top:10px;display:flex;flex-direction:column;gap:8px';const btn=document.createElement('button');btn.type='button';btn.textContent=copied?'✓ Dados JSON Copiados ('+totalAccounts+' Contas / '+totalSignals+' Sinais) — Recopiar':'📋 Copiar Dados JSON Extraídos ('+totalAccounts+' Contas / '+totalSignals+' Sinais)';btn.style.cssText='background:#f59e0b;color:#090b10;border:none;border-radius:8px;padding:9px 14px;font-size:12px;font-weight:700;cursor:pointer;text-align:center';const inp=document.createElement('input');inp.type='text';inp.readOnly=true;inp.value=jsonStr;inp.style.cssText='background:#090b10;color:#fde68a;border:1px solid rgba(255,255,255,0.2);border-radius:6px;padding:6px 8px;font-family:monospace;font-size:11px;width:100%;box-sizing:border-box';inp.onclick=()=>{inp.select();document.execCommand('copy');};btn.onclick=async()=>{inp.select();let ok=document.execCommand('copy');try{await navigator.clipboard.writeText(jsonStr);ok=true;}catch(e){}if(ok){btn.style.background='#10b981';btn.style.color='#022c22';btn.textContent='✓ Copiado! Volte ao SignalGram e clique em Importar (ou Ctrl+V)';}};const closeBtn=document.createElement('button');closeBtn.type='button';closeBtn.textContent='Fechar';closeBtn.style.cssText='background:transparent;color:#a7f3d0;border:1px solid rgba(167,243,208,0.3);border-radius:6px;padding:4px 10px;font-size:11px;cursor:pointer;align-self:flex-end';closeBtn.onclick=()=>b.remove();act.appendChild(btn);act.appendChild(inp);act.appendChild(closeBtn);b.appendChild(act);console.log('%c[SignalGram] Concluído! Dossiers: '+totalAccounts+' | Sinais/Reels: '+totalSignals,'color:#10b981;font-weight:bold;font-size:14px');}catch(e){console.error('[SignalGram Erro]',e);}})();})();`;
}

/**
 * Generates a targeted Account-Scraper script for specific @username accounts
 * that executes directly inside the user's logged-in Instagram browser tab.
 */
export function getInstagramTargetAccountScraperScript(usernames: string[]): string {
  const cleanList = usernames
    .map((u) => u.trim().replace(/^@+/, '').toLowerCase())
    .filter(Boolean);
  const targetsJson = JSON.stringify(cleanList);
  return `(()=>{const devCopy=typeof copy==='function'?copy:null;const targets=${targetsJson};(async()=>{try{console.clear();const old=document.getElementById('sg-scraper-banner');if(old)old.remove();const b=document.createElement('div');b.id='sg-scraper-banner';b.style.cssText='position:fixed;top:16px;right:16px;z-index:2147483647;background:#090b10;color:#f8fafc;padding:16px 20px;border-radius:12px;font-family:system-ui,sans-serif;font-size:13px;font-weight:600;box-shadow:0 20px 44px rgba(0,0,0,0.8);border:1px solid rgba(245,158,11,0.55);max-width:460px;line-height:1.45';const msg=document.createElement('div');msg.textContent='SignalGram Account-Scraper: A extrair dossiers minuciosos de '+targets.join(', ')+'...';b.appendChild(msg);document.body.appendChild(b);const csrf=(document.cookie.match(/csrftoken=([^;]+)/)||[])[1]||'';const H={'X-IG-App-ID':'936619743392459','X-ASBD-ID':'129477','X-IG-WWW-Claim':'0','X-Requested-With':'XMLHttpRequest','Accept':'*/*'};if(csrf)H['X-CSRFToken']=csrf;const safeGet=async(u)=>{try{const r=await fetch(u,{headers:H,credentials:'include'});if(r.ok&&(r.headers.get('content-type')||'').includes('json'))return await r.json();}catch(e){}return null;};const bundle={following_users:[],friend_feeds:[],items:[]};for(const uname of targets){const wp=await safeGet('https://www.instagram.com/api/v1/users/web_profile_info/?username='+encodeURIComponent(uname));const user=wp&&wp.data&&wp.data.user?wp.data.user:{username:uname};bundle.following_users.push(user);const pk=user.id||user.pk;const fd=pk?await safeGet('https://www.instagram.com/api/v1/feed/user/'+pk+'/?count=15'):null;const edgeMedia=user.edge_owner_to_timeline_media&&Array.isArray(user.edge_owner_to_timeline_media.edges)?user.edge_owner_to_timeline_media.edges:[];const felixMedia=user.edge_felix_video_timeline&&Array.isArray(user.edge_felix_video_timeline.edges)?user.edge_felix_video_timeline.edges:[];const items=[...(fd&&Array.isArray(fd.items)?fd.items:[]),...edgeMedia,...felixMedia];bundle.friend_feeds.push({friend:user,items});}const totalSignals=bundle.friend_feeds.reduce((acc,f)=>acc+(f.items?f.items.length:0),0);const jsonStr=JSON.stringify(bundle);if(window.opener){try{window.opener.postMessage({type:'SIGNALGRAM_BROWSER_RAW_SYNC',payload:bundle},'*');}catch(e){}}let copied=false;try{if(devCopy){devCopy(jsonStr);copied=true;}}catch(e){}if(!copied){try{await navigator.clipboard.writeText(jsonStr);copied=true;}catch(e){}}b.style.background='#064e3b';b.style.borderColor='#10b981';msg.textContent='SignalGram Scraper: '+targets.length+' dossiers e '+totalSignals+' posts/Reels extraídos!';const btn=document.createElement('button');btn.type='button';btn.textContent='📋 Copiar Dossiers JSON ('+targets.length+' Contas / '+totalSignals+' Sinais)';btn.style.cssText='margin-top:10px;width:100%;background:#f59e0b;color:#090b10;border:none;border-radius:8px;padding:9px 14px;font-size:12px;font-weight:700;cursor:pointer';btn.onclick=async()=>{try{await navigator.clipboard.writeText(jsonStr);}catch(e){}btn.style.background='#10b981';btn.textContent='✓ Copiado! Volte ao SignalGram e clique em Importar';};b.appendChild(btn);}catch(e){console.error(e);}})();})();`;
}




