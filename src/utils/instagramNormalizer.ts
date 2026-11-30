import type {
  FriendProfile,
  InstagramAccountDossier,
  InteractionType,
  ReelInteraction,
  TopicCategory,
} from '../types/analytics.ts';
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

export type CollectorSource = 'extension' | 'playwright' | 'account_scraper';
export type NormalizedInteractionType = 'repost' | 'like' | 'comment';
export type NormalizedMediaType = 'reel' | 'post' | 'carousel';

export interface NormalizedInstagramEvent {
  id: string;
  dedupeKey: string;
  friendUsername: string;
  friendFullName?: string;
  friendAvatarUrl?: string;
  interactionType: NormalizedInteractionType;
  commentText?: string;
  mediaId: string;
  shortcode?: string;
  mediaType: NormalizedMediaType;
  caption: string;
  audioTitle?: string;
  audioArtist?: string;
  hashtags: string[];
  mentions: string[];
  taggedUsers?: string[];
  locationName?: string;
  likesCount?: number;
  commentsCount?: number;
  playCount?: number;
  videoDuration?: number;
  commentLikesCount?: number;
  isPaidPartnership?: boolean;
  carouselMediaCount?: number;
  displayUrl?: string;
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
 * Extrai menções (@utilizador) de uma legenda ou biografia.
 */
export function extractMentions(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/@[a-zA-Z0-9._]{2,30}/g);
  if (!matches) return [];
  return Array.from(
    new Set(
      matches
        .map((m) => m.toLowerCase().replace(/\.+$/, ''))
        .filter((m) => m.length >= 3)
    )
  );
}

/**
 * Extrai sinais temáticos a partir da biografia e categoria profissional de um perfil.
 */
export function inferBioCategories(
  biography?: string,
  businessCategoryName?: string
): TopicCategory[] {
  const combined = `${biography ?? ''} ${businessCategoryName ?? ''}`.trim();
  if (!combined) return [];
  const lower = decodeMetaMojibake(combined).toLowerCase();
  const categories = new Set<TopicCategory>();

  if (
    /(casa|imóvel|imovel|crédito|credito|invest|finanç|financ|arquitetura|real estate|imobili|wealth|trading|crypto|etf)/.test(
      lower
    )
  ) {
    categories.add('Finanças & Imobiliário');
  }
  if (
    /(viag|travel|wanderlust|nomad|nómada|Lisboa|Porto|Tokyo|Japão|voo|mundo|explorar|expat|digital nomad)/i.test(
      lower
    )
  ) {
    categories.add('Viagens & Mudança');
  }
  if (
    /(founder|ceo|saas|startup|carreira|freelance|negócio|negocio|empreend|b2b|agency|agência|consultor|marketing|creator|criador)/.test(
      lower
    )
  ) {
    categories.add('Carreira & Empreendedorismo');
  }
  if (
    /(maratona|hyrox|treino|corrida|ginásio|ginasio|fitness|yoga|atleta|runner|run|crossfit|wellness|coach|saúde|saude)/.test(
      lower
    )
  ) {
    categories.add('Fitness & Bem-Estar');
  }
  if (
    /(ai|ia|automação|automacao|código|codigo|tech|app|software|engineer|dev|developer|data|dados|product)/.test(
      lower
    )
  ) {
    categories.add('Tecnologia & IA');
  }
  if (
    /(café|cafe|receita|cerâmica|ceramica|restaurante|cozinha|estilo|atelier|vinho|foodie|chef|arte|fotografia|design|lifestyle)/.test(
      lower
    )
  ) {
    categories.add('Gastronomia & Lifestyle');
  }

  if (categories.size === 0 && combined.length > 3) {
    categories.add(inferCategory(combined));
  }
  return Array.from(categories);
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
      config.graphqlOperationHints.storyBlockedOperations.some((blocked) =>
        cleanOp.toLowerCase().includes(blocked.toLowerCase())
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

function toSafeNumber(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
}

function toSafeBoolean(val: unknown): boolean | undefined {
  if (typeof val === 'boolean') return val;
  if (val === 'true' || val === 1) return true;
  if (val === 'false' || val === 0) return false;
  return undefined;
}

function resolveMediaType(
  media: Record<string, unknown>,
  config: InstagramParserConfig
): NormalizedMediaType {
  const productType = String(
    getFirstByPaths(media, config.mediaFieldPaths.productType) ?? ''
  ).toLowerCase();
  const mediaTypeVal = getFirstByPaths(media, config.mediaFieldPaths.mediaType);
  const typeStr = String(mediaTypeVal ?? '').toLowerCase();

  const carouselArr = getFirstByPaths(media, config.mediaFieldPaths.carouselMedia);
  if (
    productType === 'carousel_container' ||
    mediaTypeVal === 8 ||
    typeStr.includes('sidecar') ||
    typeStr.includes('carousel') ||
    (Array.isArray(carouselArr) && carouselArr.length > 1)
  ) {
    return 'carousel';
  }

  if (
    productType === 'clips' ||
    productType === 'reels' ||
    productType === 'igtv' ||
    mediaTypeVal === 2 ||
    typeStr.includes('video') ||
    typeStr.includes('clip') ||
    typeStr.includes('reel') ||
    Boolean(media.clips_metadata) ||
    Boolean(media.video_versions) ||
    Boolean(media.is_video)
  ) {
    return 'reel';
  }
  return 'post';
}

function resolveAudioMetadata(
  media: Record<string, unknown>,
  config: InstagramParserConfig
): { audioTitle?: string; audioArtist?: string } {
  const title = getFirstByPaths(media, config.audioFieldPaths.title);
  const artist = getFirstByPaths(media, config.audioFieldPaths.artist);
  const titleStr = typeof title === 'string' ? decodeMetaMojibake(title).trim() : '';
  const artistStr = typeof artist === 'string' ? decodeMetaMojibake(artist).trim() : '';

  let combinedTitle: string | undefined;
  if (titleStr && artistStr && !titleStr.toLowerCase().includes(artistStr.toLowerCase())) {
    combinedTitle = `${titleStr} — ${artistStr}`;
  } else {
    combinedTitle = titleStr || artistStr || undefined;
  }

  return {
    audioTitle: combinedTitle,
    audioArtist: artistStr || undefined,
  };
}

function resolveTaggedUsers(
  media: Record<string, unknown>,
  config: InstagramParserConfig
): string[] {
  const tagged = new Set<string>();
  for (const path of config.mediaFieldPaths.taggedUsers) {
    const val = getByPath(media, path);
    if (!Array.isArray(val)) continue;
    for (const item of val) {
      if (typeof item === 'string' && item.trim()) {
        tagged.add(`@${normalizeHandle(item)}`);
      } else if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const uNode =
          rec.user && typeof rec.user === 'object'
            ? (rec.user as Record<string, unknown>)
            : rec.node && typeof rec.node === 'object'
              ? ((rec.node as Record<string, unknown>).user as Record<string, unknown>) ??
                (rec.node as Record<string, unknown>)
              : rec;
        const uname =
          typeof uNode?.username === 'string'
            ? uNode.username
            : typeof rec.username === 'string'
              ? rec.username
              : '';
        if (uname.trim()) {
          tagged.add(`@${normalizeHandle(uname)}`);
        }
      }
    }
  }
  return Array.from(tagged);
}

function resolveMediaUrl(
  media: Record<string, unknown>,
  mediaId: string,
  shortcode: string | undefined,
  mediaType: NormalizedMediaType,
  config: InstagramParserConfig
): string {
  const explicit = getFirstByPaths(media, config.mediaFieldPaths.permalink);
  if (typeof explicit === 'string' && /^https?:\/\//i.test(explicit)) {
    return explicit;
  }
  if (shortcode && shortcode.trim()) {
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
 * Extrai um objeto `InstagramAccountDossier` a partir de um nó de utilizador/perfil
 * (compatível com `/api/v1/users/web_profile_info/`, GraphQL `user` e `data-scrape/instagram-account-scraper`).
 */
export function extractAccountDossierFromObject(
  rawUser: Record<string, unknown>,
  config: InstagramParserConfig = INSTAGRAM_PARSER_CONFIG
): InstagramAccountDossier | undefined {
  const usernameRaw = getFirstByPaths(rawUser, config.profileFieldPaths.username);
  if (typeof usernameRaw !== 'string' || !usernameRaw.trim()) return undefined;

  const biographyRaw = getFirstByPaths(rawUser, config.profileFieldPaths.biography);
  const biography =
    typeof biographyRaw === 'string' && biographyRaw.trim()
      ? decodeMetaMojibake(biographyRaw).trim()
      : undefined;

  const followersCount = toSafeNumber(
    getFirstByPaths(rawUser, config.profileFieldPaths.followersCount)
  );
  const followingCount = toSafeNumber(
    getFirstByPaths(rawUser, config.profileFieldPaths.followingCount)
  );
  const postsCount = toSafeNumber(
    getFirstByPaths(rawUser, config.profileFieldPaths.postsCount)
  );
  const externalUrlRaw = getFirstByPaths(rawUser, config.profileFieldPaths.externalUrl);
  const externalUrl =
    typeof externalUrlRaw === 'string' && externalUrlRaw.trim()
      ? externalUrlRaw.trim()
      : undefined;

  const isVerified = toSafeBoolean(
    getFirstByPaths(rawUser, config.profileFieldPaths.isVerified)
  );
  const isPrivate = toSafeBoolean(
    getFirstByPaths(rawUser, config.profileFieldPaths.isPrivate)
  );
  const isBusinessAccount = toSafeBoolean(
    getFirstByPaths(rawUser, config.profileFieldPaths.isBusinessAccount)
  );
  const businessCategoryRaw = getFirstByPaths(
    rawUser,
    config.profileFieldPaths.businessCategoryName
  );
  const businessCategoryName =
    typeof businessCategoryRaw === 'string' && businessCategoryRaw.trim()
      ? decodeMetaMojibake(businessCategoryRaw).trim()
      : undefined;

  const profilePicRaw = getFirstByPaths(rawUser, config.profileFieldPaths.profilePicUrlHd);
  const profilePicUrlHd =
    typeof profilePicRaw === 'string' && /^https?:\/\//i.test(profilePicRaw)
      ? profilePicRaw
      : undefined;

  const pkRaw = getFirstByPaths(rawUser, config.profileFieldPaths.pk);
  const fullNameRaw = getFirstByPaths(rawUser, config.profileFieldPaths.fullName);

  // Só criar dossier se houver pelo menos 1 campo rico de perfil (bio, seguidores, categoria, etc.)
  const hasRichProfileFields =
    biography !== undefined ||
    followersCount !== undefined ||
    followingCount !== undefined ||
    postsCount !== undefined ||
    businessCategoryName !== undefined ||
    externalUrl !== undefined ||
    isVerified !== undefined;

  if (!hasRichProfileFields) return undefined;

  const bioMentions = biography ? extractMentions(biography) : [];
  const bioHashtags = biography ? extractHashtags(biography) : [];
  const bioSignals = inferBioCategories(biography, businessCategoryName);

  return {
    pk: pkRaw ? String(pkRaw) : undefined,
    username: normalizeHandle(usernameRaw),
    fullName:
      typeof fullNameRaw === 'string' && fullNameRaw.trim()
        ? decodeMetaMojibake(fullNameRaw).trim()
        : undefined,
    biography,
    externalUrl,
    followersCount,
    followingCount,
    postsCount,
    isVerified,
    isPrivate,
    isBusinessAccount,
    businessCategoryName,
    profilePicUrlHd,
    topMentions: bioMentions.length > 0 ? bioMentions : undefined,
    topHashtags: bioHashtags.length > 0 ? bioHashtags : undefined,
    bioSignals: bioSignals.length > 0 ? bioSignals : undefined,
    scrapedAt: new Date().toISOString(),
  };
}

/**
 * Normalizador principal: recebe payloads JSON brutos de `/graphql/query`, `/api/v1/users/web_profile_info/`,
 * `/api/v1/` ou datasets do `data-scrape/instagram-account-scraper`, descarta explicitamente
 * qualquer objeto relacionado com Stories, e extrai dossiers de perfil + eventos estruturados com deduplicação.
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

  // Se o input for um array de perfis/posts/envelopes (ex.: exportação JSON do instagram-account-scraper), processa cada item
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
        const prev = friendMap.get(f.id);
        if (prev) {
          friendMap.set(f.id, mergeFriendProfiles(prev, f));
        } else {
          friendMap.set(f.id, f);
        }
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
    rootObj.source === 'playwright' ||
    rootObj.source === 'extension' ||
    rootObj.source === 'account_scraper'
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

  // Se o envelope tiver uma lista `batch`, `payloads` ou `payload`/`responseBody` como array, processa recursivamente
  if (
    Array.isArray(rootObj.batch) ||
    Array.isArray(rootObj.payloads) ||
    Array.isArray(rootObj.payload) ||
    Array.isArray(rootObj.responseBody)
  ) {
    const list = (rootObj.batch ??
      rootObj.payloads ??
      rootObj.payload ??
      rootObj.responseBody) as unknown[];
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
    if (
      blockedKey in payloadObj &&
      payloadObj[blockedKey] !== undefined &&
      payloadObj[blockedKey] !== null
    ) {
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
    !('posts' in payloadObj) &&
    !('latestPosts' in payloadObj) &&
    !('reposts' in payloadObj) &&
    !('friend_feeds' in payloadObj) &&
    !('data' in payloadObj) &&
    !('user' in payloadObj);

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
    label = 'Monitorizado no Instagram',
    dossier?: InstagramAccountDossier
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
      if (dossier) {
        existing.dossier = mergeDossiers(existing.dossier, dossier);
        if (dossier.profilePicUrlHd && existing.avatarUrl.startsWith('data:image/svg')) {
          existing.avatarUrl = dossier.profilePicUrlHd;
        }
        if (dossier.businessCategoryName) {
          existing.relationshipLabel = dossier.businessCategoryName;
        }
      }
      return existing;
    }
    const displayName =
      fullNameRaw && decodeMetaMojibake(fullNameRaw).trim()
        ? decodeMetaMojibake(fullNameRaw).trim()
        : dossier?.fullName || cleanUsername;
    const resolvedAvatar =
      avatarUrlRaw && /^https?:\/\//i.test(avatarUrlRaw)
        ? avatarUrlRaw
        : dossier?.profilePicUrlHd && /^https?:\/\//i.test(dossier.profilePicUrlHd)
          ? dossier.profilePicUrlHd
          : makeAvatarFallbackDataUrl(displayName);
    const profile: FriendProfile = {
      id,
      name: displayName,
      handle: handleWithAt,
      avatarUrl: resolvedAvatar,
      relationshipLabel: dossier?.businessCategoryName || label,
      dossier,
    };
    friendMap.set(id, profile);
    return profile;
  };

  // 2.B Extrair Dossier de Perfil se o payload contiver um nó de perfil (`data.user`, `graphql.user`, `user`, ou root do instagram-account-scraper)
  let rootProfileFriend: { username: string; fullName?: string; avatarUrl?: string } | undefined;
  const candidateProfileNodes: Array<Record<string, unknown>> = [payloadObj];
  for (const pPath of config.profileObjectPaths) {
    const pNode = getByPath(payloadObj, pPath);
    if (pNode && typeof pNode === 'object' && !Array.isArray(pNode)) {
      candidateProfileNodes.unshift(pNode as Record<string, unknown>);
    }
  }

  for (const pNode of candidateProfileNodes) {
    const dossier = extractAccountDossierFromObject(pNode, config);
    if (dossier && dossier.username) {
      const profile = registerFriendProfile(
        dossier.username,
        dossier.fullName,
        dossier.profilePicUrlHd,
        dossier.businessCategoryName || 'Dossier de Conta Instagram',
        dossier
      );
      if (!rootProfileFriend) {
        rootProfileFriend = {
          username: dossier.username,
          fullName: profile.name,
          avatarUrl: profile.avatarUrl,
        };
      }
    }
  }

  const pushNormalizedEvent = (params: {
    friendUsername: string;
    friendFullName?: string;
    friendAvatarUrl?: string;
    interactionType: NormalizedInteractionType;
    commentText?: string;
    mediaId: string;
    shortcode?: string;
    mediaType: NormalizedMediaType;
    caption: string;
    audioTitle?: string;
    audioArtist?: string;
    hashtags?: string[];
    mentions?: string[];
    taggedUsers?: string[];
    locationName?: string;
    likesCount?: number;
    commentsCount?: number;
    playCount?: number;
    videoDuration?: number;
    commentLikesCount?: number;
    isPaidPartnership?: boolean;
    carouselMediaCount?: number;
    displayUrl?: string;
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

    const friendProfile = registerFriendProfile(
      cleanFriendUsername,
      params.friendFullName,
      params.friendAvatarUrl,
      labelByType[params.interactionType]
    );

    const cleanCaption = decodeMetaMojibake(params.caption || '')
      .replace(/\s+/g, ' ')
      .trim();

    const extractedHashtags = Array.from(
      new Set([
        ...extractHashtags(cleanCaption),
        ...(params.hashtags ?? []).map((h) => (h.startsWith('#') ? h.toLowerCase() : `#${h.toLowerCase()}`)),
      ])
    );

    const extractedMentions = Array.from(
      new Set([
        ...extractMentions(cleanCaption),
        ...(cleanComment ? extractMentions(cleanComment) : []),
        ...(params.mentions ?? []).map((m) => (m.startsWith('@') ? m.toLowerCase() : `@${m.toLowerCase()}`)),
        ...(params.taggedUsers ?? []).map((t) => (t.startsWith('@') ? t.toLowerCase() : `@${t.toLowerCase()}`)),
      ])
    );

    // Enriquecer o dossier do amigo com menções, localizações e hashtags observadas
    if (friendProfile.dossier || params.locationName || extractedMentions.length > 0 || extractedHashtags.length > 0) {
      const currentDossier: InstagramAccountDossier = friendProfile.dossier ?? {
        username: cleanFriendUsername,
        fullName: friendProfile.name,
        scrapedAt: new Date().toISOString(),
      };
      if (params.locationName) {
        const locs = new Set(currentDossier.topLocations ?? []);
        locs.add(params.locationName);
        currentDossier.topLocations = Array.from(locs).slice(0, 12);
      }
      if (extractedMentions.length > 0) {
        const ments = new Set(currentDossier.topMentions ?? []);
        extractedMentions.forEach((m) => ments.add(m));
        currentDossier.topMentions = Array.from(ments).slice(0, 15);
      }
      if (extractedHashtags.length > 0) {
        const tags = new Set(currentDossier.topHashtags ?? []);
        extractedHashtags.forEach((t) => tags.add(t));
        currentDossier.topHashtags = Array.from(tags).slice(0, 18);
      }
      friendProfile.dossier = currentDossier;
    }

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
      shortcode: params.shortcode,
      mediaType: params.mediaType,
      caption:
        cleanCaption ||
        `Publicação de @${normalizeHandle(params.creatorUsername || 'instagram')}`,
      audioTitle: params.audioTitle,
      audioArtist: params.audioArtist,
      hashtags: extractedHashtags,
      mentions: extractedMentions,
      taggedUsers: params.taggedUsers,
      locationName: params.locationName,
      likesCount: params.likesCount,
      commentsCount: params.commentsCount,
      playCount: params.playCount,
      videoDuration: params.videoDuration,
      commentLikesCount: params.commentLikesCount,
      isPaidPartnership: params.isPaidPartnership,
      carouselMediaCount: params.carouselMediaCount,
      displayUrl: params.displayUrl,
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
    const mId = String(payloadObj.mediaId ?? payloadObj.shortcode ?? 'media_direct_1');
    const mType: NormalizedMediaType =
      payloadObj.mediaType === 'post'
        ? 'post'
        : payloadObj.mediaType === 'carousel'
          ? 'carousel'
          : 'reel';
    pushNormalizedEvent({
      friendUsername: String(payloadObj.friendUsername),
      friendFullName:
        typeof payloadObj.friendFullName === 'string' ? payloadObj.friendFullName : undefined,
      interactionType: payloadObj.interactionType,
      commentText:
        typeof payloadObj.commentText === 'string' ? payloadObj.commentText : undefined,
      mediaId: mId,
      shortcode: typeof payloadObj.shortcode === 'string' ? payloadObj.shortcode : undefined,
      mediaType: mType,
      caption: String(payloadObj.caption ?? ''),
      audioTitle: typeof payloadObj.audioTitle === 'string' ? payloadObj.audioTitle : undefined,
      audioArtist:
        typeof payloadObj.audioArtist === 'string' ? payloadObj.audioArtist : undefined,
      locationName:
        typeof payloadObj.locationName === 'string' ? payloadObj.locationName : undefined,
      likesCount: toSafeNumber(payloadObj.likesCount),
      commentsCount: toSafeNumber(payloadObj.commentsCount),
      playCount: toSafeNumber(payloadObj.playCount),
      videoDuration: toSafeNumber(payloadObj.videoDuration),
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

  // Helper para processar um nó de media (Reel, Post ou Carousel) de `/graphql/query`, `/api/v1/` ou `instagram-account-scraper`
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

    const rawShortcode = getFirstByPaths(media, config.mediaFieldPaths.shortcode);
    const shortcode =
      typeof rawShortcode === 'string' && rawShortcode.trim()
        ? rawShortcode.trim()
        : undefined;

    const rawId =
      shortcode ??
      getFirstByPaths(media, config.mediaFieldPaths.id) ??
      getFirstByPaths(container, config.mediaFieldPaths.id);
    const mediaId = rawId ? String(rawId).trim() : '';

    const rawCaption = getFirstByPaths(media, config.mediaFieldPaths.captionText);
    const caption =
      typeof rawCaption === 'string' ? decodeMetaMojibake(rawCaption).trim() : '';

    if (!mediaId && !caption) return;
    const resolvedId = mediaId || `ig_${Math.abs(hashCode(caption))}`;

    const mediaType = resolveMediaType(media, config);
    const { audioTitle, audioArtist } = resolveAudioMetadata(media, config);

    // Extrair telemetria granular estilo instagram-account-scraper
    const likesCount = toSafeNumber(getFirstByPaths(media, config.mediaFieldPaths.likesCount));
    const commentsCount = toSafeNumber(
      getFirstByPaths(media, config.mediaFieldPaths.commentsCount)
    );
    const playCount = toSafeNumber(getFirstByPaths(media, config.mediaFieldPaths.playCount));
    const rawDuration = toSafeNumber(
      getFirstByPaths(media, config.mediaFieldPaths.videoDuration)
    );
    const videoDuration =
      rawDuration !== undefined
        ? rawDuration > 600
          ? Math.round(rawDuration / 1000)
          : rawDuration
        : undefined;
    const locationRaw = getFirstByPaths(media, config.mediaFieldPaths.locationName);
    const locationName =
      typeof locationRaw === 'string' && locationRaw.trim()
        ? decodeMetaMojibake(locationRaw).trim()
        : undefined;
    const isPaidPartnership = toSafeBoolean(
      getFirstByPaths(media, config.mediaFieldPaths.isPaidPartnership)
    );
    const carouselArr = getFirstByPaths(media, config.mediaFieldPaths.carouselMedia);
    const carouselMediaCount = Array.isArray(carouselArr) ? carouselArr.length : undefined;
    const displayUrlRaw = getFirstByPaths(media, config.mediaFieldPaths.displayUrl);
    const displayUrl =
      typeof displayUrlRaw === 'string' && /^https?:\/\//i.test(displayUrlRaw)
        ? displayUrlRaw
        : undefined;
    const taggedUsers = resolveTaggedUsers(media, config);

    const explicitHashtags = Array.isArray(media.hashtags)
      ? (media.hashtags as unknown[])
          .filter((h): h is string => typeof h === 'string')
          .map((h) => h.trim())
      : undefined;
    const explicitMentions = Array.isArray(media.mentions)
      ? (media.mentions as unknown[])
          .filter((m): m is string => typeof m === 'string')
          .map((m) => m.trim())
      : undefined;

    const creatorUsername = String(
      getFirstByPaths(media, config.creatorFieldPaths.username) ??
        contextFriend?.username ??
        rootProfileFriend?.username ??
        'instagram'
    );
    const creatorFullName = getFirstByPaths(media, config.creatorFieldPaths.fullName);
    const creatorAvatar = getFirstByPaths(media, config.creatorFieldPaths.avatarUrl);
    const mediaUrl = resolveMediaUrl(media, resolvedId, shortcode, mediaType, config);
    const takenAtRaw = getFirstByPaths(media, config.mediaFieldPaths.takenAt);
    const capturedAt = resolveIsoTimestamp(takenAtRaw, defaultCapturedAt);

    // Se o próprio objeto de media contiver um sub-objeto `owner` ou `user` com dados de perfil, extrair dossier
    const ownerObj = (media.owner ?? media.user) as Record<string, unknown> | undefined;
    if (ownerObj && typeof ownerObj === 'object') {
      const ownerDossier = extractAccountDossierFromObject(ownerObj, config);
      if (ownerDossier && ownerDossier.username) {
        registerFriendProfile(
          ownerDossier.username,
          ownerDossier.fullName,
          ownerDossier.profilePicUrlHd,
          ownerDossier.businessCategoryName || 'Conta Analisada',
          ownerDossier
        );
      }
    }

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

    const activeContextFriend = contextFriend ?? rootProfileFriend;

    if (isRepostOperation) {
      const reposterUsername =
        (typeof repostUserObj?.username === 'string' && repostUserObj.username) ||
        activeContextFriend?.username ||
        envelopeTargetFriend ||
        creatorUsername;

      if (reposterUsername) {
        pushNormalizedEvent({
          friendUsername: reposterUsername,
          friendFullName:
            (typeof repostUserObj?.full_name === 'string' ? repostUserObj.full_name : undefined) ??
            activeContextFriend?.fullName,
          friendAvatarUrl:
            (typeof repostUserObj?.profile_pic_url === 'string'
              ? repostUserObj.profile_pic_url
              : undefined) ?? activeContextFriend?.avatarUrl,
          interactionType: 'repost',
          commentText: repostNote,
          mediaId: resolvedId,
          shortcode,
          mediaType,
          caption,
          audioTitle,
          audioArtist,
          hashtags: explicitHashtags,
          mentions: explicitMentions,
          taggedUsers,
          locationName,
          likesCount,
          commentsCount,
          playCount,
          videoDuration,
          isPaidPartnership,
          carouselMediaCount,
          displayUrl,
          creatorUsername,
          mediaUrl,
          capturedAt,
        });
      }
    } else if (
      activeContextFriend?.username ||
      (creatorUsername && creatorUsername !== 'instagram')
    ) {
      // Se veio do feed/perfil de uma conta monitorizada (web_profile_info, latestPosts, latestReels, friend_feeds), registar publicação/repost
      const effectiveUsername = activeContextFriend?.username || creatorUsername;
      pushNormalizedEvent({
        friendUsername: effectiveUsername,
        friendFullName:
          activeContextFriend?.fullName ??
          (typeof creatorFullName === 'string' ? creatorFullName : undefined),
        friendAvatarUrl:
          activeContextFriend?.avatarUrl ??
          (typeof creatorAvatar === 'string' ? creatorAvatar : undefined),
        interactionType: 'repost',
        mediaId: resolvedId,
        shortcode,
        mediaType,
        caption,
        audioTitle,
        audioArtist,
        hashtags: explicitHashtags,
        mentions: explicitMentions,
        taggedUsers,
        locationName,
        likesCount,
        commentsCount,
        playCount,
        videoDuration,
        isPaidPartnership,
        carouselMediaCount,
        displayUrl,
        creatorUsername,
        mediaUrl,
        capturedAt,
      });
    }

    // B. Extrair GOSTOS (Likes de amigos em `facepile_top_likers`, `likers`, `top_likers`, `latestLikers`, `social_context`)
    for (const likerPath of config.likeFieldPaths.likerLists) {
      const list = getByPath(media, likerPath) ?? getByPath(container, likerPath);
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (typeof item === 'string' && item.trim()) {
          pushNormalizedEvent({
            friendUsername: item.trim(),
            interactionType: 'like',
            mediaId: resolvedId,
            shortcode,
            mediaType,
            caption,
            audioTitle,
            audioArtist,
            hashtags: explicitHashtags,
            mentions: explicitMentions,
            taggedUsers,
            locationName,
            likesCount,
            commentsCount,
            playCount,
            videoDuration,
            isPaidPartnership,
            carouselMediaCount,
            displayUrl,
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
          shortcode,
          mediaType,
          caption,
          audioTitle,
          audioArtist,
          hashtags: explicitHashtags,
          mentions: explicitMentions,
          taggedUsers,
          locationName,
          likesCount,
          commentsCount,
          playCount,
          videoDuration,
          isPaidPartnership,
          carouselMediaCount,
          displayUrl,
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
            shortcode,
            mediaType,
            caption,
            audioTitle,
            audioArtist,
            hashtags: explicitHashtags,
            mentions: explicitMentions,
            taggedUsers,
            locationName,
            likesCount,
            commentsCount,
            playCount,
            videoDuration,
            isPaidPartnership,
            carouselMediaCount,
            displayUrl,
            creatorUsername,
            mediaUrl,
            capturedAt,
          });
        }
      }
    }

    // C. Extrair COMENTÁRIOS de amigos (`preview_comments`, `comments`, `latestComments`, GraphQL edges)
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
        const cLikesCount = toSafeNumber(
          getFirstByPaths(cObj, config.commentFieldPaths.commentLikesCount)
        );
        const commentCapturedAt = resolveIsoTimestamp(cCreatedRaw, capturedAt);

        pushNormalizedEvent({
          friendUsername: cUsername,
          friendFullName: typeof cFullName === 'string' ? cFullName : undefined,
          friendAvatarUrl: typeof cAvatar === 'string' ? cAvatar : undefined,
          interactionType: 'comment',
          commentText: cText || undefined,
          mediaId: resolvedId,
          shortcode,
          mediaType,
          caption,
          audioTitle,
          audioArtist,
          hashtags: explicitHashtags,
          mentions: explicitMentions,
          taggedUsers,
          locationName,
          likesCount,
          commentsCount,
          playCount,
          videoDuration,
          commentLikesCount: cLikesCount,
          isPaidPartnership,
          carouselMediaCount,
          displayUrl,
          creatorUsername,
          mediaUrl,
          capturedAt: commentCapturedAt,
        });
      }
    }
  };

  // 3.A Processar `following_users` (lista de amigos seguidos extraída pelo Conector Direto)
  if (Array.isArray(payloadObj.following_users)) {
    for (const u of payloadObj.following_users as Array<Record<string, unknown>>) {
      if (!u || typeof u !== 'object') continue;
      const uname = typeof u.username === 'string' ? u.username.trim() : '';
      if (!uname) continue;
      const dossier = extractAccountDossierFromObject(u, config);
      registerFriendProfile(
        uname,
        typeof u.full_name === 'string' ? u.full_name : undefined,
        typeof u.profile_pic_url === 'string' ? u.profile_pic_url : undefined,
        dossier?.businessCategoryName || 'Amigo Seguido no Instagram',
        dossier
      );
    }
  }

  // 3.B Processar `friend_feeds` (array de `{ friend, items, clips, reposts, profile }`)
  if (Array.isArray(payloadObj.friend_feeds)) {
    for (const bundle of payloadObj.friend_feeds as Array<Record<string, unknown>>) {
      if (!bundle || typeof bundle !== 'object') continue;
      const fr = (bundle.friend ?? bundle.profile ?? bundle.user) as
        | Record<string, unknown>
        | undefined;
      let contextFriend:
        | { username: string; fullName?: string; avatarUrl?: string }
        | undefined;
      if (fr && typeof fr.username === 'string') {
        const dossier = extractAccountDossierFromObject(fr, config);
        const prof = registerFriendProfile(
          fr.username,
          typeof fr.full_name === 'string' ? fr.full_name : undefined,
          typeof fr.profile_pic_url === 'string' ? fr.profile_pic_url : undefined,
          dossier?.businessCategoryName || 'Monitorizado no Instagram',
          dossier
        );
        contextFriend = {
          username: fr.username,
          fullName: prof.name,
          avatarUrl: prof.avatarUrl,
        };

        // Processar também edges GraphQL caso venham dentro de `fr` (`web_profile_info`)
        const timelineEdges = getByPath(fr, 'edge_owner_to_timeline_media.edges');
        if (Array.isArray(timelineEdges)) {
          for (const edge of timelineEdges) {
            processMediaNode(edge, contextFriend, false);
          }
        }
        const felixEdges = getByPath(fr, 'edge_felix_video_timeline.edges');
        if (Array.isArray(felixEdges)) {
          for (const edge of felixEdges) {
            processMediaNode(edge, contextFriend, false);
          }
        }
      }
      const items = Array.isArray(bundle.items) ? bundle.items : [];
      for (const item of items) {
        processMediaNode(item, contextFriend, Boolean(bundle.is_repost_feed));
      }
      const clips = Array.isArray(bundle.clips) ? bundle.clips : [];
      for (const clip of clips) {
        processMediaNode(clip, contextFriend, false);
      }
      const reposts = Array.isArray(bundle.reposts) ? bundle.reposts : [];
      for (const rep of reposts) {
        processMediaNode(rep, contextFriend, true);
      }
    }
  }

  const targetContext = envelopeTargetFriend
    ? { username: envelopeTargetFriend }
    : rootProfileFriend;

  // 3.C Processar `liked_items` e `saved_items` da sessão autenticada
  if (Array.isArray(payloadObj.liked_items)) {
    for (const item of payloadObj.liked_items) {
      processMediaNode(item, targetContext, false);
    }
  }
  if (Array.isArray(payloadObj.saved_items)) {
    for (const item of payloadObj.saved_items) {
      processMediaNode(item, targetContext, true);
    }
  }

  // 3.D Processar `inbox` (`direct_v2/inbox` — Reels e publicações partilhadas em DMs)
  const inboxObj =
    payloadObj.inbox && typeof payloadObj.inbox === 'object'
      ? (payloadObj.inbox as Record<string, unknown>)
      : Array.isArray(payloadObj.threads)
        ? payloadObj
        : null;
  if (inboxObj && Array.isArray(inboxObj.threads)) {
    for (const thread of inboxObj.threads as Array<Record<string, unknown>>) {
      if (!thread || typeof thread !== 'object') continue;
      const users = Array.isArray(thread.users)
        ? (thread.users as Array<Record<string, unknown>>)
        : [];
      const userByPk = new Map<
        string,
        { username: string; fullName?: string; avatarUrl?: string }
      >();
      for (const u of users) {
        if (!u || typeof u !== 'object') continue;
        const pk = String(u.pk ?? u.id ?? u.pk_id ?? '');
        const uname = typeof u.username === 'string' ? u.username.trim() : '';
        if (!uname) continue;
        const fname = typeof u.full_name === 'string' ? u.full_name.trim() : uname;
        const pic = typeof u.profile_pic_url === 'string' ? u.profile_pic_url : undefined;
        const dossier = extractAccountDossierFromObject(u, config);
        registerFriendProfile(uname, fname, pic, 'Amigo em DM Instagram', dossier);
        if (pk) {
          userByPk.set(pk, { username: uname, fullName: fname, avatarUrl: pic });
        }
      }
      const defaultThreadFriend = Array.from(userByPk.values())[0];
      if (!defaultThreadFriend) continue;

      const tItems = Array.isArray(thread.items)
        ? (thread.items as Array<Record<string, unknown>>)
        : [];
      tItems.forEach((item, idx) => {
        if (!item || typeof item !== 'object') return;
        const senderPk = String(item.user_id ?? '');
        const friend = userByPk.get(senderPk) ?? defaultThreadFriend;
        const clipNode =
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
        const xmaNode =
          xmaArr[0] ??
          (item.xma_media_share && typeof item.xma_media_share === 'object'
            ? (item.xma_media_share as Record<string, unknown>)
            : null);

        const sharedMedia = clipNode ?? mediaShare ?? reelShare ?? xmaNode;
        const textMsg = typeof item.text === 'string' ? item.text.trim() : '';

        if (sharedMedia) {
          processMediaNode(sharedMedia, friend, true);
        } else if (textMsg.length >= 4) {
          const itemId = String(item.item_id ?? `dm_msg_${friend.username}_${idx}`);
          pushNormalizedEvent({
            friendUsername: friend.username,
            friendFullName: friend.fullName,
            friendAvatarUrl: friend.avatarUrl,
            interactionType:
              textMsg.includes('/reel/') || textMsg.includes('/p/') ? 'repost' : 'comment',
            commentText: textMsg,
            mediaId: itemId,
            mediaType: 'reel',
            caption: textMsg,
            creatorUsername: friend.username,
            mediaUrl: `https://www.instagram.com/${friend.username}/`,
            capturedAt: resolveIsoTimestamp(item.timestamp, defaultCapturedAt),
          });
        }
      });
    }
  }

  // 3.E Processar `dom_items` (sinais extraídos diretamente do DOM visível na aba do Instagram)
  if (Array.isArray(payloadObj.dom_items)) {
    (payloadObj.dom_items as Array<Record<string, unknown>>).forEach((domRow, dIdx) => {
      if (!domRow || typeof domRow !== 'object') return;
      const rawHandle = String(
        domRow.friendHandle ?? domRow.username ?? '@amigo.instagram'
      ).trim();
      const title = String(domRow.reelTitle ?? domRow.caption ?? '').trim();
      if (!title || title.length < 4) return;
      const rawMediaId = String(domRow.reelId ?? domRow.shortcode ?? `dom_${dIdx}_${Math.abs(hashCode(title))}`);
      const shortcodeMatch = rawMediaId.match(/\/(?:reel|reels|p)\/([A-Za-z0-9_-]+)/i);
      const shortcode = shortcodeMatch ? shortcodeMatch[1] : undefined;
      const resolvedDomId = shortcode ?? `${rawMediaId}_${dIdx}`;
      const rawType = String(domRow.interactionType ?? 'like').toLowerCase();
      const interactionType: NormalizedInteractionType =
        rawType === 'repost' || rawType === 'dm_share'
          ? 'repost'
          : rawType === 'comment'
            ? 'comment'
            : 'like';

      pushNormalizedEvent({
        friendUsername: rawHandle,
        friendFullName:
          typeof domRow.friendName === 'string' ? domRow.friendName : undefined,
        friendAvatarUrl:
          typeof domRow.avatarUrl === 'string' ? domRow.avatarUrl : undefined,
        interactionType,
        commentText:
          typeof domRow.commentText === 'string' ? domRow.commentText : undefined,
        mediaId: resolvedDomId,
        shortcode,
        mediaType: rawMediaId.includes('/p/') ? 'post' : 'reel',
        caption: title,
        creatorUsername:
          typeof domRow.creatorHandle === 'string' ? domRow.creatorHandle : rawHandle,
        mediaUrl:
          shortcode
            ? `https://www.instagram.com/reel/${shortcode}/`
            : rawMediaId.startsWith('http')
              ? rawMediaId
              : `https://www.instagram.com/`,
        capturedAt: resolveIsoTimestamp(domRow.timestamp, defaultCapturedAt),
      });
    });
  }

  // 4. Processar se o próprio payloadObj for um único Post/Reel direto do `instagram-account-scraper`
  const looksLikeDirectScraperPost =
    (typeof payloadObj.shortCode === 'string' ||
      typeof payloadObj.shortcode === 'string' ||
      typeof payloadObj.code === 'string') &&
    (payloadObj.caption !== undefined ||
      payloadObj.likesCount !== undefined ||
      payloadObj.like_count !== undefined ||
      payloadObj.commentsCount !== undefined ||
      payloadObj.videoPlayCount !== undefined ||
      payloadObj.ownerUsername !== undefined);

  if (looksLikeDirectScraperPost) {
    processMediaNode(
      payloadObj,
      envelopeTargetFriend ? { username: envelopeTargetFriend } : rootProfileFriend
    );
  }

  // 5. Processar coleções de media nos caminhos configurados (`items`, `feed_items`, `clips`, `latestPosts`, `latestReels`, `reposts`, GraphQL edges)

  for (const collectionPath of config.mediaCollectionPaths) {
    const col = getByPath(payloadObj, collectionPath);
    if (!Array.isArray(col)) continue;
    const isRepostPath = /repost/i.test(collectionPath);
    for (const entry of col) {
      processMediaNode(entry, targetContext, isRepostPath);
    }
  }

  // 6. Processar endpoints dedicados de comentários (`/api/v1/media/{id}/comments/`) ou likers (`/api/v1/media/{id}/likers/`)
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

  // 7. Varredura profunda de GraphQL arbitrário (`data.xdt_*` ou `data.*`) para resiliência a novos `doc_id` da Meta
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
      if (isStoryMediaObject(rec, config)) {
        storiesDiscardedCount += 1;
        return;
      }

      const looksLikeMedia =
        (typeof rec.code === 'string' ||
          typeof rec.shortcode === 'string' ||
          rec.media_type !== undefined) &&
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
        if (
          config.storyBlockedRootKeys.includes(k) ||
          /story|stories|reels_tray|reels_media/i.test(k)
        ) {
          storiesDiscardedCount += 1;
          continue;
        }
        walkGraphqlTree(v, depth + 1);
      }
    };

    walkGraphqlTree(payloadObj.data, 0);
  }

  // Calcular taxa de engagement média no dossier dos amigos descobertos quando têm seguidores e métricas
  for (const friend of friendMap.values()) {
    if (friend.dossier && friend.dossier.followersCount && friend.dossier.followersCount > 0) {
      const friendEvents = events.filter(
        (e) => `@${e.friendUsername.toLowerCase()}` === friend.handle.toLowerCase()
      );
      let engagementSum = 0;
      let postWithMetricsCount = 0;
      for (const ev of friendEvents) {
        const likes = ev.likesCount ?? 0;
        const comments = ev.commentsCount ?? 0;
        if (likes > 0 || comments > 0) {
          engagementSum += likes + comments;
          postWithMetricsCount += 1;
        }
      }
      if (postWithMetricsCount > 0) {
        const avgInteractionsPerPost = engagementSum / postWithMetricsCount;
        friend.dossier.engagementRatePct =
          Math.round((avgInteractionsPerPost / friend.dossier.followersCount) * 10000) / 100;
      }
    }
  }

  return {
    events,
    friendsDiscovered: Array.from(friendMap.values()),
    storiesDiscardedCount,
    duplicatesSkippedCount,
  };
}

export function mergeDossiers(
  existing?: InstagramAccountDossier,
  incoming?: InstagramAccountDossier
): InstagramAccountDossier | undefined {
  if (!existing) return incoming;
  if (!incoming) return existing;
  return {
    pk: incoming.pk ?? existing.pk,
    username: incoming.username ?? existing.username,
    fullName: incoming.fullName ?? existing.fullName,
    biography: incoming.biography ?? existing.biography,
    externalUrl: incoming.externalUrl ?? existing.externalUrl,
    followersCount: incoming.followersCount ?? existing.followersCount,
    followingCount: incoming.followingCount ?? existing.followingCount,
    postsCount: incoming.postsCount ?? existing.postsCount,
    isVerified: incoming.isVerified ?? existing.isVerified,
    isPrivate: incoming.isPrivate ?? existing.isPrivate,
    isBusinessAccount: incoming.isBusinessAccount ?? existing.isBusinessAccount,
    businessCategoryName: incoming.businessCategoryName ?? existing.businessCategoryName,
    profilePicUrlHd: incoming.profilePicUrlHd ?? existing.profilePicUrlHd,
    engagementRatePct: incoming.engagementRatePct ?? existing.engagementRatePct,
    topMentions: Array.from(
      new Set([...(existing.topMentions ?? []), ...(incoming.topMentions ?? [])])
    ).slice(0, 15),
    topLocations: Array.from(
      new Set([...(existing.topLocations ?? []), ...(incoming.topLocations ?? [])])
    ).slice(0, 12),
    topHashtags: Array.from(
      new Set([...(existing.topHashtags ?? []), ...(incoming.topHashtags ?? [])])
    ).slice(0, 18),
    bioSignals: Array.from(
      new Set([...(existing.bioSignals ?? []), ...(incoming.bioSignals ?? [])])
    ),
    scrapedAt: incoming.scrapedAt ?? existing.scrapedAt,
  };
}

export function mergeFriendProfiles(
  existing: FriendProfile,
  incoming: FriendProfile
): FriendProfile {
  const mergedDossier = mergeDossiers(existing.dossier, incoming.dossier);
  const resolvedAvatar =
    !existing.avatarUrl.startsWith('data:image/svg')
      ? existing.avatarUrl
      : !incoming.avatarUrl.startsWith('data:image/svg')
        ? incoming.avatarUrl
        : mergedDossier?.profilePicUrlHd || existing.avatarUrl;
  return {
    ...existing,
    name:
      existing.name !== existing.handle.replace(/^@/, '')
        ? existing.name
        : incoming.name || existing.name,
    avatarUrl: resolvedAvatar,
    relationshipLabel:
      mergedDossier?.businessCategoryName ||
      (incoming.relationshipLabel !== 'Monitorizado no Instagram'
        ? incoming.relationshipLabel
        : existing.relationshipLabel),
    dossier: mergedDossier,
  };
}

/**
 * Converte eventos normalizados (`NormalizedInstagramEvent`) para `ReelInteraction[]`
 * que alimentam diretamente o motor probabilístico e de IA da webapp.
 * Dá maior peso e retenção analítica a Reposts e Comentários (sinal forte/determinístico)
 * do que a Gostos isolados (sinal complementar), preservando toda a telemetria do scraper.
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
    const locSuffix = evt.locationName ? ` [Local: ${evt.locationName}]` : '';
    const displayTitle = `${evt.caption}${audioSuffix}${locSuffix}`.slice(0, 180);
    const categoryText = `${evt.caption} ${evt.commentText ?? ''} ${evt.hashtags.join(' ')} ${evt.mentions.join(' ')} ${evt.locationName ?? ''} ${evt.audioTitle ?? ''} ${evt.creatorUsername}`;

    return {
      id: evt.id,
      friendId,
      friendHandle: cleanHandle,
      friendName,
      reelId: evt.mediaId,
      shortcode: evt.shortcode,
      reelTitle: displayTitle,
      creatorHandle: `@${normalizeHandle(evt.creatorUsername)}`,
      category: inferCategory(categoryText),
      interactionType,
      watchCompletionPct,
      replayCount,
      commentText: evt.commentText,
      timestamp: evt.capturedAt,
      durationSeconds:
        evt.videoDuration ?? (evt.mediaType === 'reel' ? 32 : 20),
      mediaType: evt.mediaType,
      audioTitle: evt.audioTitle,
      audioArtist: evt.audioArtist,
      mediaUrl: evt.mediaUrl,
      displayUrl: evt.displayUrl,
      hashtags: evt.hashtags,
      mentions: evt.mentions,
      taggedUsers: evt.taggedUsers,
      locationName: evt.locationName,
      likesCount: evt.likesCount,
      commentsCount: evt.commentsCount,
      playCount: evt.playCount,
      commentLikesCount: evt.commentLikesCount,
      isPaidPartnership: evt.isPaidPartnership,
      carouselMediaCount: evt.carouselMediaCount,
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
