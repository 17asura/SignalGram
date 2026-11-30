import type { FriendProfile, InteractionType, ReelInteraction } from '../types/analytics.ts';
import {
  getByPath,
  getFirstByPaths,
  INSTAGRAM_PARSER_CONFIG,
  type InstagramParserConfig,
} from './instagramParserConfig.ts';
import {
  decodeMetaMojibake,
  inferCategory,
  makeAvatarFallbackDataUrl,
  makeFriendId,
} from './instagramParser.ts';

export type CollectorSource = 'extension' | 'playwright';
export type NormalizedInteractionType = 'repost' | 'like' | 'comment';
export type NormalizedMediaType = 'reel' | 'post';

export interface NormalizedInstagramEvent {
  id: string;
  dedupeKey: string;
  friendUsername: string;
  friendFullName?: string;
  friendAvatarUrl?: string;
  interactionType: NormalizedInteractionType;
  commentText?: string;
  mediaId: string;
  mediaType: NormalizedMediaType;
  caption: string;
  audioTitle?: string;
  hashtags: string[];
  creatorUsername: string;
  mediaUrl: string;
  capturedAt: string;
  source: CollectorSource;
}

export interface NormalizationResult {
  events: NormalizedInstagramEvent[];
  friendsDiscovered: FriendProfile[];
  storiesDiscardedCount: number;
  duplicatesSkippedCount: number;
}

export interface NormalizeOptions {
  source?: CollectorSource;
  endpointUrl?: string;
  targetFriendUsername?: string;
  forceInteractionType?: NormalizedInteractionType;
  capturedAt?: string;
  config?: InstagramParserConfig;
  existingDedupeKeys?: Set<string>;
}

/**
 * Extrai hashtags (#exemplo) de uma legenda.
 */
export function extractHashtags(caption: string): string[] {
  if (!caption) return [];
  const matches = caption.match(/#[\p{L}\p{N}_]+/gu);
  if (!matches) return [];
  return Array.from(new Set(matches.map((tag) => tag.toLowerCase())));
}

/**
 * Verifica se um URL de endpoint ou nome de query GraphQL pertence a Stories.
 */
export function isStoryEndpointOrQuery(
  url?: string,
  graphqlOperationName?: string,
  config: InstagramParserConfig = INSTAGRAM_PARSER_CONFIG
): boolean {
  if (url) {
    for (const pattern of config.storyBlockedUrlPatterns) {
      if (pattern.test(url)) return true;
    }
  }
  if (graphqlOperationName) {
    const cleanOp = graphqlOperationName.trim();
    if (
      config.graphqlOperationHints.storyBlockedOperations.some(
        (blocked) => cleanOp.toLowerCase().includes(blocked.toLowerCase())
      ) ||
      /story|stories|reels_tray|reels_media/i.test(cleanOp)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Verifica se um objeto JSON individual representa um Story do Instagram.
 */
export function isStoryMediaObject(
  node: Record<string, unknown>,
  config: InstagramParserConfig = INSTAGRAM_PARSER_CONFIG
): boolean {
  const productType = String(
    getFirstByPaths(node, config.mediaFieldPaths.productType) ?? ''
  )
    .trim()
    .toLowerCase();
  const reelType = String(node.reel_type ?? node.story_type ?? '')
    .trim()
    .toLowerCase();
  const typename = String(node.__typename ?? '')
    .trim()
    .toLowerCase();

  if (
    config.storyBlockedTypeValues.includes(productType) ||
    config.storyBlockedTypeValues.includes(reelType) ||
    typename.includes('story') ||
    typename === 'xdtreelmedia'
  ) {
    return true;
  }

  // Objetos com `expiring_at` ou `story_cta` ou `story_bloks_stickers` são Stories
  if (
    node.expiring_at !== undefined ||
    node.story_cta !== undefined ||
    node.story_bloks_stickers !== undefined ||
    node.story_feed_media !== undefined ||
    node.is_reel_media === true
  ) {
    return true;
  }

  return false;
}

function normalizeHandle(raw: string): string {
  const cleaned = decodeMetaMojibake(raw).trim().replace(/^@+/, '');
  return cleaned;
}

function resolveMediaType(
  media: Record<string, unknown>,
  config: InstagramParserConfig
): NormalizedMediaType {
  const productType = String(
    getFirstByPaths(media, config.mediaFieldPaths.productType) ?? ''
  ).toLowerCase();
  const mediaTypeVal = getFirstByPaths(media, config.mediaFieldPaths.mediaType);

  if (
    productType === 'clips' ||
    productType === 'reels' ||
    productType === 'igtv' ||
    mediaTypeVal === 2 ||
    String(mediaTypeVal).toLowerCase().includes('video') ||
    String(mediaTypeVal).toLowerCase().includes('clip') ||
    Boolean(media.clips_metadata) ||
    Boolean(media.video_versions)
  ) {
    return 'reel';
  }
  return 'post';
}

function resolveAudioTitle(
  media: Record<string, unknown>,
  config: InstagramParserConfig
): string | undefined {
  const title = getFirstByPaths(media, config.audioFieldPaths.title);
  const artist = getFirstByPaths(media, config.audioFieldPaths.artist);
  const titleStr = typeof title === 'string' ? decodeMetaMojibake(title).trim() : '';
  const artistStr = typeof artist === 'string' ? decodeMetaMojibake(artist).trim() : '';

  if (titleStr && artistStr && !titleStr.toLowerCase().includes(artistStr.toLowerCase())) {
    return `${titleStr} — ${artistStr}`;
  }
  return titleStr || artistStr || undefined;
}

function resolveMediaUrl(
  media: Record<string, unknown>,
  mediaId: string,
  mediaType: NormalizedMediaType,
  config: InstagramParserConfig
): string {
  const explicit = getFirstByPaths(media, config.mediaFieldPaths.permalink);
  if (typeof explicit === 'string' && /^https?:\/\//i.test(explicit)) {
    return explicit;
  }
  const shortcode = getFirstByPaths(media, config.mediaFieldPaths.shortcode);
  if (typeof shortcode === 'string' && shortcode.trim()) {
    const pathSegment = mediaType === 'reel' ? 'reel' : 'p';
    return `https://www.instagram.com/${pathSegment}/${shortcode.trim()}/`;
  }
  return `https://www.instagram.com/reel/${mediaId}/`;
}

function resolveIsoTimestamp(rawVal: unknown, fallbackIso: string): string {
  const num = Number(rawVal);
  if (Number.isFinite(num) && num > 0) {
    const ms = num > 1e14 ? Math.floor(num / 1000) : num > 1e11 ? num : num * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (typeof rawVal === 'string' && rawVal.trim()) {
    const d = new Date(rawVal);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return fallbackIso;
}

/**
 * Normalizador principal: recebe payloads JSON brutos de `/graphql/query` e `/api/v1/`
 * (ou envelopes de captura da extensão Chrome / worker Playwright), descarta explicitamente
 * qualquer objeto relacionado com Stories, e extrai eventos estruturados com deduplicação.
 */
export function normalizeInstagramPayload(
  rawInput: unknown,
  options: NormalizeOptions = {}
): NormalizationResult {
  const config = options.config ?? INSTAGRAM_PARSER_CONFIG;
  const source: CollectorSource = options.source ?? 'extension';
  const defaultCapturedAt = options.capturedAt ?? new Date().toISOString();
  const seenKeys = options.existingDedupeKeys ?? new Set<string>();

  const events: NormalizedInstagramEvent[] = [];
  const friendMap = new Map<string, FriendProfile>();
  let storiesDiscardedCount = 0;
  let duplicatesSkippedCount = 0;

  let parsedPayload: unknown = rawInput;
  if (typeof rawInput === 'string') {
    try {
      parsedPayload = JSON.parse(rawInput);
    } catch {
      return {
        events: [],
        friendsDiscovered: [],
        storiesDiscardedCount: 0,
        duplicatesSkippedCount: 0,
      };
    }
  }

  if (!parsedPayload || typeof parsedPayload !== 'object') {
    return {
      events: [],
      friendsDiscovered: [],
      storiesDiscardedCount: 0,
      duplicatesSkippedCount: 0,
    };
  }

  // Se o input for um array de envelopes ou eventos já capturados, processa cada item
  if (Array.isArray(parsedPayload)) {
    for (const item of parsedPayload) {
      const subResult = normalizeInstagramPayload(item, {
        ...options,
        existingDedupeKeys: seenKeys,
      });
      events.push(...subResult.events);
      storiesDiscardedCount += subResult.storiesDiscardedCount;
      duplicatesSkippedCount += subResult.duplicatesSkippedCount;
      for (const f of subResult.friendsDiscovered) {
        friendMap.set(f.id, f);
      }
    }
    return {
      events,
      friendsDiscovered: Array.from(friendMap.values()),
      storiesDiscardedCount,
      duplicatesSkippedCount,
    };
  }

  const rootObj = parsedPayload as Record<string, unknown>;

  // Suporte a envelope de coletor: `{ url, source, operationName, targetFriend, payload / body / data }`
  const envelopeUrl =
    typeof rootObj.url === 'string'
      ? rootObj.url
      : typeof rootObj.endpointUrl === 'string'
        ? rootObj.endpointUrl
        : options.endpointUrl;
  const envelopeOpName =
    typeof rootObj.operationName === 'string'
      ? rootObj.operationName
      : typeof rootObj.fb_api_req_friendly_name === 'string'
        ? rootObj.fb_api_req_friendly_name
        : undefined;
  const envelopeSource: CollectorSource =
    rootObj.source === 'playwright' || rootObj.source === 'extension'
      ? rootObj.source
      : source;
  const envelopeTargetFriend =
    typeof rootObj.targetFriendUsername === 'string'
      ? rootObj.targetFriendUsername
      : typeof rootObj.targetFriend === 'string'
        ? rootObj.targetFriend
        : options.targetFriendUsername;
  const envelopeForceType =
    rootObj.interactionType === 'repost' ||
    rootObj.interactionType === 'like' ||
    rootObj.interactionType === 'comment'
      ? rootObj.interactionType
      : options.forceInteractionType;

  // 1. Verificar se o URL ou operação GraphQL é de Stories -> Descartar imediatamente
  if (isStoryEndpointOrQuery(envelopeUrl, envelopeOpName, config)) {
    return {
      events: [],
      friendsDiscovered: [],
      storiesDiscardedCount: 1,
      duplicatesSkippedCount: 0,
    };
  }

  // Se o envelope tiver uma lista `batch` ou `payloads`, processa recursivamente
  if (Array.isArray(rootObj.batch) || Array.isArray(rootObj.payloads)) {
    const list = (rootObj.batch ?? rootObj.payloads) as unknown[];
    return normalizeInstagramPayload(list, {
      ...options,
      source: envelopeSource,
      endpointUrl: envelopeUrl,
      targetFriendUsername: envelopeTargetFriend,
      existingDedupeKeys: seenKeys,
    });
  }

  // Desempacotar `payload` ou `responseBody` se vier num envelope do coletor
  const payloadObj: Record<string, unknown> =
    rootObj.payload && typeof rootObj.payload === 'object' && !Array.isArray(rootObj.payload)
      ? (rootObj.payload as Record<string, unknown>)
      : rootObj.responseBody &&
          typeof rootObj.responseBody === 'object' &&
          !Array.isArray(rootObj.responseBody)
        ? (rootObj.responseBody as Record<string, unknown>)
        : rootObj;

  // 2. Descartar e contar quaisquer chaves de topo de Stories presentes no payload
  for (const blockedKey of config.storyBlockedRootKeys) {
    if (blockedKey in payloadObj && payloadObj[blockedKey] !== undefined && payloadObj[blockedKey] !== null) {
      const val = payloadObj[blockedKey];
      storiesDiscardedCount += Array.isArray(val) ? Math.max(1, val.length) : 1;
    }
  }

  // Se o payload contiver APENAS dados de Stories (ex.: `{ tray: [...], story_ranking_token: "..." }`), sair já
  const hasOnlyStoryRootKeys =
    ('tray' in payloadObj || 'reels_tray' in payloadObj || 'reels_media' in payloadObj) &&
    !('items' in payloadObj) &&
    !('feed_items' in payloadObj) &&
    !('clips' in payloadObj) &&
    !('reposts' in payloadObj) &&
    !('friend_feeds' in payloadObj) &&
    !('data' in payloadObj);

  if (hasOnlyStoryRootKeys) {
    const trayArr = Array.isArray(payloadObj.tray) ? payloadObj.tray : [];
    return {
      events: [],
      friendsDiscovered: [],
      storiesDiscardedCount: Math.max(1, storiesDiscardedCount + trayArr.length),
      duplicatesSkippedCount: 0,
    };
  }

  const registerFriendProfile = (
    usernameRaw: string,
    fullNameRaw?: string,
    avatarUrlRaw?: string,
    label = 'Monitorizado no Instagram'
  ): FriendProfile => {
    const cleanUsername = normalizeHandle(usernameRaw);
    const handleWithAt = `@${cleanUsername}`;
    const id = makeFriendId(handleWithAt);
    const existing = friendMap.get(id);
    if (existing) {
      if (
        avatarUrlRaw &&
        /^https?:\/\//i.test(avatarUrlRaw) &&
        existing.avatarUrl.startsWith('data:image/svg')
      ) {
        existing.avatarUrl = avatarUrlRaw;
      }
      return existing;
    }
    const displayName =
      fullNameRaw && decodeMetaMojibake(fullNameRaw).trim()
        ? decodeMetaMojibake(fullNameRaw).trim()
        : cleanUsername;
    const profile: FriendProfile = {
      id,
      name: displayName,
      handle: handleWithAt,
      avatarUrl:
        avatarUrlRaw && /^https?:\/\//i.test(avatarUrlRaw)
          ? avatarUrlRaw
          : makeAvatarFallbackDataUrl(displayName),
      relationshipLabel: label,
    };
    friendMap.set(id, profile);
    return profile;
  };

  const pushNormalizedEvent = (params: {
    friendUsername: string;
    friendFullName?: string;
    friendAvatarUrl?: string;
    interactionType: NormalizedInteractionType;
    commentText?: string;
    mediaId: string;
    mediaType: NormalizedMediaType;
    caption: string;
    audioTitle?: string;
    creatorUsername: string;
    mediaUrl: string;
    capturedAt: string;
  }) => {
    const cleanFriendUsername = normalizeHandle(params.friendUsername);
    if (!cleanFriendUsername) return;

    const cleanMediaId = String(params.mediaId || '').trim() || 'ig_media';
    const cleanComment = params.commentText
      ? decodeMetaMojibake(params.commentText).trim()
      : undefined;
    const dedupeKey = `${cleanFriendUsername.toLowerCase()}:${params.interactionType}:${cleanMediaId}:${(
      cleanComment ?? ''
    )
      .toLowerCase()
      .slice(0, 64)}`;

    if (seenKeys.has(dedupeKey)) {
      duplicatesSkippedCount += 1;
      return;
    }
    seenKeys.add(dedupeKey);

    const labelByType: Record<NormalizedInteractionType, string> = {
      repost: 'Republicou Reel/Post',
      comment: 'Comentou em Reel/Post',
      like: 'Gostou de Reel/Post',
    };

    registerFriendProfile(
      cleanFriendUsername,
      params.friendFullName,
      params.friendAvatarUrl,
      labelByType[params.interactionType]
    );

    const cleanCaption = decodeMetaMojibake(params.caption || '')
      .replace(/\s+/g, ' ')
      .trim();

    events.push({
      id: `evt_${params.interactionType}_${cleanMediaId}_${cleanFriendUsername}_${events.length + 1}`,
      dedupeKey,
      friendUsername: cleanFriendUsername,
      friendFullName: params.friendFullName
        ? decodeMetaMojibake(params.friendFullName).trim()
        : undefined,
      friendAvatarUrl: params.friendAvatarUrl,
      interactionType: params.interactionType,
      commentText: cleanComment,
      mediaId: cleanMediaId,
      mediaType: params.mediaType,
      caption: cleanCaption || `Publicação de @${normalizeHandle(params.creatorUsername || 'instagram')}`,
      audioTitle: params.audioTitle,
      hashtags: extractHashtags(cleanCaption),
      creatorUsername: normalizeHandle(params.creatorUsername || 'instagram') || 'instagram',
      mediaUrl: params.mediaUrl,
      capturedAt: params.capturedAt,
      source: envelopeSource,
    });
  };

  // Se o próprio objeto já for um evento normalizado direto (ex.: colado no debugger)
  if (
    typeof payloadObj.friendUsername === 'string' &&
    (payloadObj.interactionType === 'repost' ||
      payloadObj.interactionType === 'like' ||
      payloadObj.interactionType === 'comment') &&
    (typeof payloadObj.mediaId === 'string' || typeof payloadObj.caption === 'string')
  ) {
    if (isStoryMediaObject(payloadObj, config)) {
      return {
        events: [],
        friendsDiscovered: [],
        storiesDiscardedCount: 1,
        duplicatesSkippedCount: 0,
      };
    }
    const mId = String(payloadObj.mediaId ?? 'media_direct_1');
    const mType: NormalizedMediaType = payloadObj.mediaType === 'post' ? 'post' : 'reel';
    pushNormalizedEvent({
      friendUsername: String(payloadObj.friendUsername),
      friendFullName:
        typeof payloadObj.friendFullName === 'string' ? payloadObj.friendFullName : undefined,
      interactionType: payloadObj.interactionType,
      commentText:
        typeof payloadObj.commentText === 'string' ? payloadObj.commentText : undefined,
      mediaId: mId,
      mediaType: mType,
      caption: String(payloadObj.caption ?? ''),
      audioTitle: typeof payloadObj.audioTitle === 'string' ? payloadObj.audioTitle : undefined,
      creatorUsername: String(payloadObj.creatorUsername ?? payloadObj.friendUsername),
      mediaUrl:
        typeof payloadObj.mediaUrl === 'string'
          ? payloadObj.mediaUrl
          : `https://www.instagram.com/reel/${mId}/`,
      capturedAt: resolveIsoTimestamp(payloadObj.capturedAt, defaultCapturedAt),
    });
    return {
      events,
      friendsDiscovered: Array.from(friendMap.values()),
      storiesDiscardedCount,
      duplicatesSkippedCount,
    };
  }

  // Helper para processar um nó de media (Reel ou Post) de `/graphql/query` ou `/api/v1/`
  const processMediaNode = (
    rawNode: unknown,
    contextFriend?: { username: string; fullName?: string; avatarUrl?: string },
    isRepostEndpoint = false
  ) => {
    if (!rawNode || typeof rawNode !== 'object') return;
    const container = rawNode as Record<string, unknown>;
    const unwrapped =
      container.media_or_ad && typeof container.media_or_ad === 'object'
        ? (container.media_or_ad as Record<string, unknown>)
        : container.media && typeof container.media === 'object'
          ? (container.media as Record<string, unknown>)
          : container.clip && typeof container.clip === 'object'
            ? (container.clip as Record<string, unknown>)
            : container.node && typeof container.node === 'object'
              ? (container.node as Record<string, unknown>)
              : container;

    const media =
      unwrapped.media && typeof unwrapped.media === 'object'
        ? (unwrapped.media as Record<string, unknown>)
        : unwrapped;

    // 1. Verificar exclusão estrita de Stories
    if (isStoryMediaObject(container, config) || isStoryMediaObject(media, config)) {
      storiesDiscardedCount += 1;
      return;
    }

    const rawId =
      getFirstByPaths(media, config.mediaFieldPaths.shortcode) ??
      getFirstByPaths(media, config.mediaFieldPaths.id) ??
      getFirstByPaths(container, config.mediaFieldPaths.id);
    const mediaId = rawId ? String(rawId).trim() : '';

    const rawCaption = getFirstByPaths(media, config.mediaFieldPaths.captionText);
    const caption =
      typeof rawCaption === 'string'
        ? decodeMetaMojibake(rawCaption).trim()
        : '';

    if (!mediaId && !caption) return;
    const resolvedId = mediaId || `ig_${ Math.abs(hashCode(caption)) }`;

    const mediaType = resolveMediaType(media, config);
    const audioTitle = resolveAudioTitle(media, config);
    const creatorUsername = String(
      getFirstByPaths(media, config.creatorFieldPaths.username) ??
        contextFriend?.username ??
        'instagram'
    );
    const creatorFullName = getFirstByPaths(media, config.creatorFieldPaths.fullName);
    const creatorAvatar = getFirstByPaths(media, config.creatorFieldPaths.avatarUrl);
    const mediaUrl = resolveMediaUrl(media, resolvedId, mediaType, config);
    const takenAtRaw = getFirstByPaths(media, config.mediaFieldPaths.takenAt);
    const capturedAt = resolveIsoTimestamp(takenAtRaw, defaultCapturedAt);

    // A. Detetar REPOST (Republicação)
    const repostUserObj =
      (getFirstByPaths(media, config.repostFieldPaths.repostedByUser) as
        | Record<string, unknown>
        | undefined) ??
      (getFirstByPaths(container, config.repostFieldPaths.repostedByUser) as
        | Record<string, unknown>
        | undefined);
    const repostContextObj =
      getFirstByPaths(media, config.repostFieldPaths.repostContext) ??
      getFirstByPaths(container, config.repostFieldPaths.repostContext);
    const isRepostFlag = Boolean(
      getFirstByPaths(media, config.repostFieldPaths.isRepostFlag) ??
        getFirstByPaths(container, config.repostFieldPaths.isRepostFlag)
    );
    const repostNoteRaw =
      getFirstByPaths(media, config.repostFieldPaths.repostNoteText) ??
      getFirstByPaths(container, config.repostFieldPaths.repostNoteText);
    const repostNote =
      typeof repostNoteRaw === 'string' ? decodeMetaMojibake(repostNoteRaw).trim() : undefined;

    const isRepostOperation =
      isRepostEndpoint ||
      envelopeForceType === 'repost' ||
      Boolean(repostUserObj) ||
      Boolean(repostContextObj) ||
      isRepostFlag ||
      (envelopeUrl ? /repost/i.test(envelopeUrl) : false) ||
      (envelopeOpName
        ? config.graphqlOperationHints.repostOperations.some((op) =>
            envelopeOpName.toLowerCase().includes(op.toLowerCase())
          )
        : false);

    if (isRepostOperation) {
      const reposterUsername =
        (typeof repostUserObj?.username === 'string' && repostUserObj.username) ||
        contextFriend?.username ||
        envelopeTargetFriend ||
        creatorUsername;

      if (reposterUsername) {
        pushNormalizedEvent({
          friendUsername: reposterUsername,
          friendFullName:
            (typeof repostUserObj?.full_name === 'string' ? repostUserObj.full_name : undefined) ??
            contextFriend?.fullName,
          friendAvatarUrl:
            (typeof repostUserObj?.profile_pic_url === 'string'
              ? repostUserObj.profile_pic_url
              : undefined) ?? contextFriend?.avatarUrl,
          interactionType: 'repost',
          commentText: repostNote,
          mediaId: resolvedId,
          mediaType,
          caption,
          audioTitle,
          creatorUsername,
          mediaUrl,
          capturedAt,
        });
      }
    } else if (contextFriend?.username) {
      // Se veio do feed de um amigo monitorizado (friend_feeds / feed/user), registar como repost/publicação do amigo
      pushNormalizedEvent({
        friendUsername: contextFriend.username,
        friendFullName:
          contextFriend.fullName ??
          (typeof creatorFullName === 'string' ? creatorFullName : undefined),
        friendAvatarUrl:
          contextFriend.avatarUrl ??
          (typeof creatorAvatar === 'string' ? creatorAvatar : undefined),
        interactionType: 'repost',
        mediaId: resolvedId,
        mediaType,
        caption,
        audioTitle,
        creatorUsername,
        mediaUrl,
        capturedAt,
      });
    }

    // B. Extrair GOSTOS (Likes de amigos em `facepile_top_likers`, `likers`, `top_likers`, `social_context`)
    for (const likerPath of config.likeFieldPaths.likerLists) {
      const list = getByPath(media, likerPath) ?? getByPath(container, likerPath);
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (typeof item === 'string' && item.trim()) {
          pushNormalizedEvent({
            friendUsername: item.trim(),
            interactionType: 'like',
            mediaId: resolvedId,
            mediaType,
            caption,
            audioTitle,
            creatorUsername,
            mediaUrl,
            capturedAt,
          });
          continue;
        }
        if (!item || typeof item !== 'object') continue;
        const likerObj = item as Record<string, unknown>;
        const userNode =
          likerObj.node && typeof likerObj.node === 'object'
            ? (likerObj.node as Record<string, unknown>)
            : likerObj.user && typeof likerObj.user === 'object'
              ? (likerObj.user as Record<string, unknown>)
              : likerObj;
        const uname = typeof userNode.username === 'string' ? userNode.username.trim() : '';
        if (!uname) continue;
        pushNormalizedEvent({
          friendUsername: uname,
          friendFullName:
            typeof userNode.full_name === 'string' ? userNode.full_name : undefined,
          friendAvatarUrl:
            typeof userNode.profile_pic_url === 'string' ? userNode.profile_pic_url : undefined,
          interactionType: 'like',
          mediaId: resolvedId,
          mediaType,
          caption,
          audioTitle,
          creatorUsername,
          mediaUrl,
          capturedAt,
        });
      }
    }

    // Contexto social de gostos/reposts (ex.: `social_context` em `/reels/`)
    for (const scPath of config.likeFieldPaths.socialContextLists) {
      const scList = getByPath(media, scPath) ?? getByPath(container, scPath);
      if (!Array.isArray(scList)) continue;
      for (const scItem of scList) {
        if (!scItem || typeof scItem !== 'object') continue;
        const scObj = scItem as Record<string, unknown>;
        const scType = String(scObj.social_context_type ?? '').toLowerCase();
        if (scType.includes('story')) {
          storiesDiscardedCount += 1;
          continue;
        }
        const scUsers = Array.isArray(scObj.social_context_users)
          ? (scObj.social_context_users as Array<Record<string, unknown>>)
          : [];
        const resolvedScInteraction: NormalizedInteractionType = scType.includes('repost')
          ? 'repost'
          : scType.includes('comment')
            ? 'comment'
            : 'like';
        for (const u of scUsers) {
          const uname = typeof u?.username === 'string' ? u.username.trim() : '';
          if (!uname) continue;
          pushNormalizedEvent({
            friendUsername: uname,
            friendFullName: typeof u.full_name === 'string' ? u.full_name : undefined,
            friendAvatarUrl:
              typeof u.profile_pic_url === 'string' ? u.profile_pic_url : undefined,
            interactionType: resolvedScInteraction,
            mediaId: resolvedId,
            mediaType,
            caption,
            audioTitle,
            creatorUsername,
            mediaUrl,
            capturedAt,
          });
        }
      }
    }

    // C. Extrair COMENTÁRIOS de amigos (`preview_comments`, `comments`, GraphQL edges)
    for (const commentListPath of config.commentFieldPaths.commentLists) {
      const cList = getByPath(media, commentListPath) ?? getByPath(container, commentListPath);
      if (!Array.isArray(cList)) continue;
      for (const cEntry of cList) {
        if (!cEntry || typeof cEntry !== 'object') continue;
        const cObj = cEntry as Record<string, unknown>;
        const cUsername = String(
          getFirstByPaths(cObj, config.commentFieldPaths.commentAuthorUsername) ?? ''
        ).trim();
        const cText = String(
          getFirstByPaths(cObj, config.commentFieldPaths.commentText) ?? ''
        ).trim();
        if (!cUsername) continue;
        const cFullName = getFirstByPaths(cObj, config.commentFieldPaths.commentAuthorFullName);
        const cAvatar = getFirstByPaths(cObj, config.commentFieldPaths.commentAuthorAvatar);
        const cCreatedRaw = getFirstByPaths(cObj, config.commentFieldPaths.commentCreatedAt);
        const commentCapturedAt = resolveIsoTimestamp(cCreatedRaw, capturedAt);

        pushNormalizedEvent({
          friendUsername: cUsername,
          friendFullName: typeof cFullName === 'string' ? cFullName : undefined,
          friendAvatarUrl: typeof cAvatar === 'string' ? cAvatar : undefined,
          interactionType: 'comment',
          commentText: cText || undefined,
          mediaId: resolvedId,
          mediaType,
          caption,
          audioTitle,
          creatorUsername,
          mediaUrl,
          capturedAt: commentCapturedAt,
        });
      }
    }
  };

  // 3. Processar `friend_feeds` (array de `{ friend, items, reposts }`)
  if (Array.isArray(payloadObj.friend_feeds)) {
    for (const bundle of payloadObj.friend_feeds as Array<Record<string, unknown>>) {
      if (!bundle || typeof bundle !== 'object') continue;
      const fr = bundle.friend as Record<string, unknown> | undefined;
      const contextFriend =
        fr && typeof fr.username === 'string'
          ? {
              username: fr.username,
              fullName: typeof fr.full_name === 'string' ? fr.full_name : undefined,
              avatarUrl:
                typeof fr.profile_pic_url === 'string' ? fr.profile_pic_url : undefined,
            }
          : undefined;
      if (contextFriend) {
        registerFriendProfile(
          contextFriend.username,
          contextFriend.fullName,
          contextFriend.avatarUrl
        );
      }
      const items = Array.isArray(bundle.items) ? bundle.items : [];
      for (const item of items) {
        processMediaNode(item, contextFriend, Boolean(bundle.is_repost_feed));
      }
      const reposts = Array.isArray(bundle.reposts) ? bundle.reposts : [];
      for (const rep of reposts) {
        processMediaNode(rep, contextFriend, true);
      }
    }
  }

  // 4. Processar coleções de media nos caminhos configurados (`items`, `feed_items`, `clips`, `reposts`, GraphQL edges)
  const targetContext = envelopeTargetFriend
    ? { username: envelopeTargetFriend }
    : undefined;

  for (const collectionPath of config.mediaCollectionPaths) {
    const col = getByPath(payloadObj, collectionPath);
    if (!Array.isArray(col)) continue;
    const isRepostPath = /repost/i.test(collectionPath);
    for (const entry of col) {
      processMediaNode(entry, targetContext, isRepostPath);
    }
  }

  // 5. Processar endpoints dedicados de comentários (`/api/v1/media/{id}/comments/`) ou likers (`/api/v1/media/{id}/likers/`)
  if (
    events.length === 0 &&
    (Array.isArray(payloadObj.comments) || Array.isArray(payloadObj.users))
  ) {
    const standaloneMediaId = String(
      payloadObj.media_id ?? payloadObj.pk ?? payloadObj.id ?? 'ig_standalone_media'
    );
    const standaloneCaption =
      typeof payloadObj.caption === 'object' && payloadObj.caption !== null
        ? String((payloadObj.caption as Record<string, unknown>).text ?? '')
        : typeof payloadObj.caption === 'string'
          ? payloadObj.caption
          : '';

    if (Array.isArray(payloadObj.comments)) {
      for (const c of payloadObj.comments as Array<Record<string, unknown>>) {
        const uname = String(
          getFirstByPaths(c, config.commentFieldPaths.commentAuthorUsername) ?? ''
        ).trim();
        const text = String(getFirstByPaths(c, config.commentFieldPaths.commentText) ?? '').trim();
        if (!uname) continue;
        pushNormalizedEvent({
          friendUsername: uname,
          friendFullName:
            typeof getFirstByPaths(c, config.commentFieldPaths.commentAuthorFullName) === 'string'
              ? String(getFirstByPaths(c, config.commentFieldPaths.commentAuthorFullName))
              : undefined,
          interactionType: 'comment',
          commentText: text || undefined,
          mediaId: standaloneMediaId,
          mediaType: 'reel',
          caption: standaloneCaption,
          creatorUsername: 'instagram',
          mediaUrl: `https://www.instagram.com/reel/${standaloneMediaId}/`,
          capturedAt: resolveIsoTimestamp(
            getFirstByPaths(c, config.commentFieldPaths.commentCreatedAt),
            defaultCapturedAt
          ),
        });
      }
    }

    if (
      Array.isArray(payloadObj.users) &&
      envelopeUrl &&
      /likers/i.test(envelopeUrl)
    ) {
      for (const u of payloadObj.users as Array<Record<string, unknown>>) {
        const uname = typeof u?.username === 'string' ? u.username.trim() : '';
        if (!uname) continue;
        pushNormalizedEvent({
          friendUsername: uname,
          friendFullName: typeof u.full_name === 'string' ? u.full_name : undefined,
          friendAvatarUrl:
            typeof u.profile_pic_url === 'string' ? u.profile_pic_url : undefined,
          interactionType: 'like',
          mediaId: standaloneMediaId,
          mediaType: 'reel',
          caption: standaloneCaption,
          creatorUsername: 'instagram',
          mediaUrl: `https://www.instagram.com/reel/${standaloneMediaId}/`,
          capturedAt: defaultCapturedAt,
        });
      }
    }
  }

  // 6. Varredura profunda de GraphQL arbitrário (`data.xdt_*` ou `data.*`) para resiliência a novos `doc_id` da Meta
  if (
    events.length === 0 &&
    duplicatesSkippedCount === 0 &&
    payloadObj.data &&
    typeof payloadObj.data === 'object'
  ) {
    const visited = new Set<unknown>();
    const walkGraphqlTree = (node: unknown, depth: number) => {
      if (depth > 8 || !node || typeof node !== 'object' || visited.has(node)) return;
      visited.add(node);

      if (Array.isArray(node)) {
        for (const child of node) walkGraphqlTree(child, depth + 1);
        return;
      }

      const rec = node as Record<string, unknown>;
      // Ignorar sub-árvores de Stories
      if (isStoryMediaObject(rec, config)) {
        storiesDiscardedCount += 1;
        return;
      }

      const looksLikeMedia =
        (typeof rec.code === 'string' || typeof rec.shortcode === 'string' || rec.media_type !== undefined) &&
        (rec.caption !== undefined ||
          rec.edge_media_to_caption !== undefined ||
          rec.clips_metadata !== undefined ||
          rec.facepile_top_likers !== undefined ||
          rec.preview_comments !== undefined ||
          rec.repost_context !== undefined);

      if (looksLikeMedia) {
        processMediaNode(rec, targetContext);
        return;
      }

      for (const [k, v] of Object.entries(rec)) {
        if (config.storyBlockedRootKeys.includes(k) || /story|stories|reels_tray|reels_media/i.test(k)) {
          storiesDiscardedCount += 1;
          continue;
        }
        walkGraphqlTree(v, depth + 1);
      }
    };

    walkGraphqlTree(payloadObj.data, 0);
  }

  return {
    events,
    friendsDiscovered: Array.from(friendMap.values()),
    storiesDiscardedCount,
    duplicatesSkippedCount,
  };
}

/**
 * Converte eventos normalizados (`NormalizedInstagramEvent`) para `ReelInteraction[]`
 * que alimentam diretamente o motor probabilístico e de IA da webapp.
 * Dá maior peso e retenção analítica a Reposts e Comentários (sinal forte/determinístico)
 * do que a Gostos isolados (sinal complementar).
 */
export function convertNormalizedEventsToInteractions(
  events: NormalizedInstagramEvent[]
): ReelInteraction[] {
  return events.map((evt) => {
    const cleanHandle = `@${normalizeHandle(evt.friendUsername)}`;
    const friendId = makeFriendId(cleanHandle);
    const friendName = evt.friendFullName || normalizeHandle(evt.friendUsername);

    const interactionType: InteractionType = evt.interactionType;
    const watchCompletionPct =
      evt.interactionType === 'repost'
        ? 99
        : evt.interactionType === 'comment'
          ? 95
          : 82;
    const replayCount =
      evt.interactionType === 'repost'
        ? 3
        : evt.interactionType === 'comment'
          ? 2
          : 1;

    const audioSuffix = evt.audioTitle ? ` [Áudio: ${evt.audioTitle}]` : '';
    const displayTitle = `${evt.caption}${audioSuffix}`.slice(0, 160);
    const categoryText = `${evt.caption} ${evt.commentText ?? ''} ${evt.hashtags.join(' ')} ${evt.audioTitle ?? ''} ${evt.creatorUsername}`;

    return {
      id: evt.id,
      friendId,
      friendHandle: cleanHandle,
      friendName,
      reelId: evt.mediaId,
      reelTitle: displayTitle,
      creatorHandle: `@${normalizeHandle(evt.creatorUsername)}`,
      category: inferCategory(categoryText),
      interactionType,
      watchCompletionPct,
      replayCount,
      commentText: evt.commentText,
      timestamp: evt.capturedAt,
      durationSeconds: evt.mediaType === 'reel' ? 32 : 20,
      mediaType: evt.mediaType,
      audioTitle: evt.audioTitle,
      mediaUrl: evt.mediaUrl,
      hashtags: evt.hashtags,
      collectorSource: evt.source,
    };
  });
}

function hashCode(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return h;
}
