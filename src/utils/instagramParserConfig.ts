/**
 * Configuração centralizada de caminhos de extração e filtragem dos payloads JSON do Instagram
 * e datasets no formato data-scrape/instagram-account-scraper.
 * Centralizado num único módulo porque a Meta altera periodicamente nomes de campos,
 * estruturas de resposta (/graphql/query, /api/v1/users/web_profile_info e /api/v1/) e doc_id.
 *
 * REGRA ESTRITA DE ÂMBITO:
 * - Recolher apenas: Perfis/Dossiers de Conta, Republicações (Reposts), Gostos em Reels/Posts,
 *   Comentários em Reels/Posts, legendas, áudios, hashtags, menções, geolocalizações, criadores
 *   e telemetria de vídeo/publicação.
 * - IGNORAR COMPLETAMENTE: Stories do Instagram (reels_tray, reels_media, story, stories, etc.).
 */

export interface InstagramParserConfig {
  /** Padrões de URL/endpoint que identificam tráfego de Stories e devem ser descartados imediatamente */
  storyBlockedUrlPatterns: RegExp[];

  /** Chaves de topo em payloads JSON que pertencem exclusivamente a Stories e devem ser ignoradas */
  storyBlockedRootKeys: string[];

  /** Valores de product_type / media_type / reel_type que indicam um Story (descartar) */
  storyBlockedTypeValues: string[];

  /** Padrões de URL válidos de onde o coletor aceita interações (/graphql/query e /api/v1/) */
  allowedEndpointPatterns: RegExp[];

  /** GraphQL query names / friendly names associados a Reels, Posts, Reposts, Likes, Comentários e Perfis */
  graphqlOperationHints: {
    repostOperations: string[];
    reelFeedOperations: string[];
    profileFeedOperations: string[];
    commentOperations: string[];
    likerOperations: string[];
    storyBlockedOperations: string[];
  };

  /** Caminhos onde objetos de perfil completo (web_profile_info / data-scrape/instagram-account-scraper) residem */
  profileObjectPaths: string[];

  /** Caminhos para extrair metadados minuciosos do perfil/conta (estilo instagram-account-scraper) */
  profileFieldPaths: {
    pk: string[];
    username: string[];
    fullName: string[];
    biography: string[];
    externalUrl: string[];
    followersCount: string[];
    followingCount: string[];
    postsCount: string[];
    isVerified: string[];
    isPrivate: string[];
    isBusinessAccount: string[];
    businessCategoryName: string[];
    profilePicUrlHd: string[];
  };

  /** Caminhos de acesso (dot-notation) onde listas de publicações/Reels costumam aparecer */
  mediaCollectionPaths: string[];

  /** Caminhos para extrair identificadores, tipo, métricas e metadados granulares do media */
  mediaFieldPaths: {
    id: string[];
    shortcode: string[];
    mediaType: string[];
    productType: string[];
    captionText: string[];
    takenAt: string[];
    permalink: string[];
    displayUrl: string[];
    videoDuration: string[];
    likesCount: string[];
    commentsCount: string[];
    playCount: string[];
    locationName: string[];
    isPaidPartnership: string[];
    carouselMedia: string[];
    taggedUsers: string[];
  };

  /** Caminhos para extrair metadados de áudio de Reels/Posts */
  audioFieldPaths: {
    title: string[];
    artist: string[];
  };

  /** Caminhos para extrair o criador original do Reel/Post */
  creatorFieldPaths: {
    username: string[];
    fullName: string[];
    pk: string[];
    avatarUrl: string[];
  };

  /** Caminhos onde aparecem sinais de Republicação (Repost) de amigos */
  repostFieldPaths: {
    repostedByUser: string[];
    repostContext: string[];
    repostNoteText: string[];
    isRepostFlag: string[];
  };

  /** Caminhos onde aparecem Gostos (Likes) de amigos no contexto social */
  likeFieldPaths: {
    likerLists: string[];
    socialContextLists: string[];
    singleLikerUser: string[];
  };

  /** Caminhos onde aparecem Comentários de amigos em Reels e Posts */
  commentFieldPaths: {
    commentLists: string[];
    commentId: string[];
    commentText: string[];
    commentCreatedAt: string[];
    commentLikesCount: string[];
    commentAuthorUsername: string[];
    commentAuthorFullName: string[];
    commentAuthorAvatar: string[];
  };
}

export const INSTAGRAM_PARSER_CONFIG: InstagramParserConfig = {
  storyBlockedUrlPatterns: [
    /\/api\/v1\/feed\/reels_tray\/?/i,
    /\/api\/v1\/feed\/reels_media\/?/i,
    /\/api\/v1\/stories\/?/i,
    /\/api\/v1\/story_interactions\/?/i,
    /\/api\/v1\/media\/[^/]+\/list_reel_media_viewer\/?/i,
    /[?&]query_hash=[^&]*story/i,
    /PolarisStoriesV3/i,
    /StoriesReelMedia/i,
    /ReelMediaQuery/i,
  ],

  storyBlockedRootKeys: [
    'reels_tray',
    'reels_media',
    'story_tray',
    'stories',
    'story',
    'story_ranking_token',
    'broadcasts',
    'post_live',
  ],

  storyBlockedTypeValues: [
    'story',
    'stories',
    'story_reel',
    'highlight_reel',
    'archive_story',
    'live_replay',
  ],

  allowedEndpointPatterns: [
    /\/graphql\/query/i,
    /\/api\/v1\/users\/web_profile_info/i,
    /\/api\/v1\/users\/[^/]+\/info/i,
    /\/api\/v1\/clips\//i,
    /\/api\/v1\/feed\/user\//i,
    /\/api\/v1\/feed\/timeline\/?/i,
    /\/api\/v1\/media\/[^/]+\/(comments|likers|info)\/?/i,
    /\/api\/v1\/reposts\//i,
    /\/api\/v1\/friendships\//i,
  ],

  graphqlOperationHints: {
    repostOperations: [
      'PolarisProfileRepostsTabContentQuery',
      'XDTRepostedMediaDict',
      'ProfileRepostsGridQuery',
      'UserRepostsQuery',
      'ClipsRepostsQuery',
    ],
    reelFeedOperations: [
      'PolarisClipsTabDesktopQuery',
      'PolarisClipsHomeQuery',
      'ClipsViewerQuery',
      'PolarisFeedTimelineRootV2Query',
    ],
    profileFeedOperations: [
      'PolarisProfilePageContentQuery',
      'PolarisProfilePostsTabContentQuery_connection',
      'PolarisProfileReelsTabContentQuery',
      'UserMediaQuery',
    ],
    commentOperations: [
      'PolarisPostCommentsContainerQuery',
      'CommentsListQuery',
      'MediaCommentsQuery',
    ],
    likerOperations: [
      'PolarisLikersListQuery',
      'MediaLikersQuery',
    ],
    storyBlockedOperations: [
      'PolarisStoriesV3ReelPageGalleryQuery',
      'PolarisStoriesV3TrayQuery',
      'StoriesTrayQuery',
      'ReelMediaSubQuery',
    ],
  },

  profileObjectPaths: [
    'data.user',
    'graphql.user',
    'user',
    'profile',
    'account',
    'owner',
  ],

  profileFieldPaths: {
    pk: ['id', 'pk', 'pk_id', 'user_id', 'ownerId'],
    username: ['username', 'handle', 'ownerUsername'],
    fullName: ['full_name', 'fullName', 'name'],
    biography: ['biography', 'bio', 'biography_with_entities.raw_text'],
    externalUrl: ['external_url', 'externalUrl', 'website', 'bio_links.0.url'],
    followersCount: [
      'edge_followed_by.count',
      'follower_count',
      'followersCount',
      'followers_count',
      'followers',
    ],
    followingCount: [
      'edge_follow.count',
      'following_count',
      'followsCount',
      'followingCount',
      'follows_count',
      'following',
    ],
    postsCount: [
      'edge_owner_to_timeline_media.count',
      'media_count',
      'postsCount',
      'posts_count',
    ],
    isVerified: ['is_verified', 'isVerified', 'verified'],
    isPrivate: ['is_private', 'isPrivate', 'private'],
    isBusinessAccount: [
      'is_business_account',
      'is_professional_account',
      'isBusinessAccount',
      'is_business',
    ],
    businessCategoryName: [
      'category_name',
      'business_category_name',
      'businessCategoryName',
      'overall_category_name',
      'category',
    ],
    profilePicUrlHd: [
      'profile_pic_url_hd',
      'profilePicUrlHD',
      'profilePicUrlHd',
      'hd_profile_pic_url_info.url',
      'profile_pic_url',
      'profilePicUrl',
    ],
  },

  mediaCollectionPaths: [
    'items',
    'feed_items',
    'clips',
    'medias',
    'posts',
    'reels',
    'latestPosts',
    'latestIgtvVideos',
    'latestReels',
    'reposts',
    'reposted_items',
    'data.user.edge_owner_to_timeline_media.edges',
    'data.user.edge_felix_video_timeline.edges',
    'data.user.edge_saved_media.edges',
    'data.user.reposts.edges',
    'graphql.user.edge_owner_to_timeline_media.edges',
    'graphql.user.edge_felix_video_timeline.edges',
    'user.edge_owner_to_timeline_media.edges',
    'user.edge_felix_video_timeline.edges',
    'data.xdt_api__v1__clips__home__connection_v2.edges',
    'data.xdt_api__v1__feed__user_timeline_graphql_connection.edges',
    'data.xdt_api__v1__reposts__user_reposts_graphql_connection.edges',
    'data.xdt_api__v1__clips__user__connection_v2.edges',
    'data.medias.edges',
  ],

  mediaFieldPaths: {
    id: ['pk', 'id', 'media_id', 'node.pk', 'node.id'],
    shortcode: ['code', 'shortcode', 'shortCode', 'node.code', 'node.shortcode'],
    mediaType: ['media_type', 'type', 'node.media_type', '__typename', 'node.__typename'],
    productType: ['product_type', 'media_product_type', 'productType', 'node.product_type'],
    captionText: [
      'caption.text',
      'caption',
      'edge_media_to_caption.edges.0.node.text',
      'node.edge_media_to_caption.edges.0.node.text',
      'node.caption.text',
      'node.caption',
      'title',
    ],
    takenAt: [
      'taken_at',
      'taken_at_timestamp',
      'timestamp',
      'device_timestamp',
      'created_at',
      'node.taken_at',
      'node.taken_at_timestamp',
    ],
    permalink: ['permalink', 'url', 'media_url', 'inputUrl'],
    displayUrl: [
      'display_url',
      'displayUrl',
      'image_versions2.candidates.0.url',
      'thumbnail_src',
      'node.display_url',
    ],
    videoDuration: [
      'video_duration',
      'videoDuration',
      'clips_metadata.original_sound_info.duration_in_ms',
      'node.video_duration',
    ],
    likesCount: [
      'like_count',
      'likesCount',
      'likes_count',
      'edge_liked_by.count',
      'edge_media_preview_like.count',
      'node.edge_liked_by.count',
      'node.edge_media_preview_like.count',
      'node.like_count',
    ],
    commentsCount: [
      'comment_count',
      'commentsCount',
      'comments_count',
      'edge_media_to_comment.count',
      'edge_media_to_parent_comment.count',
      'node.edge_media_to_comment.count',
      'node.comment_count',
    ],
    playCount: [
      'play_count',
      'view_count',
      'ig_play_count',
      'video_play_count',
      'video_view_count',
      'videoPlayCount',
      'videoViewCount',
      'playCount',
      'viewCount',
      'node.video_view_count',
      'node.play_count',
    ],
    locationName: [
      'location.name',
      'locationName',
      'location_name',
      'node.location.name',
    ],
    isPaidPartnership: [
      'is_paid_partnership',
      'isPaidPartnership',
      'is_Sponsored',
      'isSponsored',
      'node.is_paid_partnership',
    ],
    carouselMedia: [
      'carousel_media',
      'childPosts',
      'sidecar_children',
      'edge_sidecar_to_children.edges',
      'node.edge_sidecar_to_children.edges',
    ],
    taggedUsers: [
      'usertags.in',
      'taggedUsers',
      'tagged_users',
      'edge_media_to_tagged_user.edges',
      'node.edge_media_to_tagged_user.edges',
      'coauthor_producers',
    ],
  },

  audioFieldPaths: {
    title: [
      'clips_metadata.music_info.music_asset_info.title',
      'clips_metadata.original_sound_info.original_audio_title',
      'music_metadata.music_info.music_asset_info.title',
      'musicInfo.music_asset_info.title',
      'audio.title',
      'music_title',
      'audioTitle',
    ],
    artist: [
      'clips_metadata.music_info.music_asset_info.display_artist',
      'clips_metadata.original_sound_info.ig_artist.username',
      'music_metadata.music_info.music_asset_info.display_artist',
      'musicInfo.music_asset_info.display_artist',
      'audio.artist',
      'audioArtist',
    ],
  },

  creatorFieldPaths: {
    username: [
      'user.username',
      'owner.username',
      'ownerUsername',
      'node.user.username',
      'node.owner.username',
    ],
    fullName: [
      'user.full_name',
      'owner.full_name',
      'ownerFullName',
      'node.user.full_name',
      'node.owner.full_name',
    ],
    pk: ['user.pk', 'user.id', 'owner.pk', 'owner.id', 'ownerId'],
    avatarUrl: [
      'user.profile_pic_url',
      'owner.profile_pic_url',
      'ownerProfilePicUrl',
    ],
  },

  repostFieldPaths: {
    repostedByUser: [
      'repost_context.reposted_by',
      'reposted_by',
      'repost_user',
      'repost_info.reposted_by',
      'clips_metadata.repost_info.reposted_by',
      'social_context_reposter',
    ],
    repostContext: [
      'repost_context',
      'repost_info',
      'clips_metadata.repost_info',
    ],
    repostNoteText: [
      'repost_context.repost_note',
      'repost_context.text',
      'repost_info.repost_note',
      'repost_note',
    ],
    isRepostFlag: [
      'is_repost',
      'repost_context.is_repost',
      'repost_info.is_repost',
    ],
  },

  likeFieldPaths: {
    likerLists: [
      'facepile_top_likers',
      'likers',
      'top_likers',
      'latestLikers',
      'edge_liked_by.edges',
      'edge_media_preview_like.edges',
    ],
    socialContextLists: [
      'social_context',
      'social_context_users',
    ],
    singleLikerUser: [
      'user',
      'node',
    ],
  },

  commentFieldPaths: {
    commentLists: [
      'preview_comments',
      'comments',
      'latestComments',
      'child_comments',
      'childComments',
      'edge_media_to_comment.edges',
      'edge_media_to_parent_comment.edges',
      'edge_threaded_comments.edges',
    ],
    commentId: ['pk', 'id', 'node.id', 'node.pk'],
    commentText: ['text', 'node.text', 'content'],
    commentCreatedAt: ['created_at', 'created_at_utc', 'timestamp', 'node.created_at'],
    commentLikesCount: [
      'comment_like_count',
      'likesCount',
      'like_count',
      'edge_liked_by.count',
      'node.edge_liked_by.count',
    ],
    commentAuthorUsername: [
      'user.username',
      'owner.username',
      'ownerUsername',
      'node.owner.username',
      'node.user.username',
      'username',
    ],
    commentAuthorFullName: [
      'user.full_name',
      'owner.full_name',
      'ownerFullName',
      'node.owner.full_name',
      'node.user.full_name',
    ],
    commentAuthorAvatar: [
      'user.profile_pic_url',
      'owner.profile_pic_url',
      'ownerProfilePicUrl',
      'node.owner.profile_pic_url',
    ],
  },
};

/**
 * Utilitário seguro para ler valores aninhados em objetos JSON usando dot-notation.
 */
export function getByPath(obj: unknown, dotPath: string): unknown {
  if (!obj || typeof obj !== 'object') return undefined;
  const parts = dotPath.trim().split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }
    if (Array.isArray(current)) {
      const idx = Number(part);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) return undefined;
      current = current[idx];
    } else {
      current = (current as Record<string, unknown>)[part];
    }
  }
  return current;
}

/**
 * Devolve o primeiro valor definido e não vazio de uma lista de caminhos dot-notation.
 */
export function getFirstByPaths(obj: unknown, paths: string[]): unknown {
  for (const p of paths) {
    const val = getByPath(obj, p);
    if (val !== undefined && val !== null && val !== '') {
      return val;
    }
  }
  return undefined;
}
