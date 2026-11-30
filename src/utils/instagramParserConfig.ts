/**
 * Configuração centralizada de caminhos de extração e filtragem dos payloads JSON do Instagram.
 * Centralizado num único módulo porque a Meta altera periodicamente nomes de campos,
 * estruturas de resposta (/graphql/query e /api/v1/) e doc_id.
 *
 * REGRA ESTRITA DE ÂMBITO:
 * - Recolher apenas: Republicações (Reposts), Gostos em Reels/Posts, Comentários em Reels/Posts,
 *   legendas, áudios, hashtags, criadores e metadados de vídeo/publicação.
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

  /** GraphQL query names / friendly names associados a Reels, Posts, Reposts, Likes e Comentários */
  graphqlOperationHints: {
    repostOperations: string[];
    reelFeedOperations: string[];
    profileFeedOperations: string[];
    commentOperations: string[];
    likerOperations: string[];
    storyBlockedOperations: string[];
  };

  /** Caminhos de acesso (dot-notation) onde listas de publicações/Reels costumam aparecer */
  mediaCollectionPaths: string[];

  /** Caminhos para extrair identificadores, tipo e URL do media */
  mediaFieldPaths: {
    id: string[];
    shortcode: string[];
    mediaType: string[];
    productType: string[];
    captionText: string[];
    takenAt: string[];
    permalink: string[];
    videoDuration: string[];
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

  mediaCollectionPaths: [
    'items',
    'feed_items',
    'clips',
    'medias',
    'reposts',
    'reposted_items',
    'data.xdt_api__v1__clips__home__connection_v2.edges',
    'data.xdt_api__v1__feed__user_timeline_graphql_connection.edges',
    'data.xdt_api__v1__reposts__user_reposts_graphql_connection.edges',
    'data.xdt_api__v1__clips__user__connection_v2.edges',
    'data.user.edge_owner_to_timeline_media.edges',
    'data.user.edge_felix_video_timeline.edges',
    'data.user.reposts.edges',
    'data.medias.edges',
  ],

  mediaFieldPaths: {
    id: ['pk', 'id', 'media_id', 'node.pk', 'node.id'],
    shortcode: ['code', 'shortcode', 'node.code', 'node.shortcode'],
    mediaType: ['media_type', 'node.media_type', '__typename', 'node.__typename'],
    productType: ['product_type', 'media_product_type', 'node.product_type'],
    captionText: [
      'caption.text',
      'caption',
      'edge_media_to_caption.edges.0.node.text',
      'node.caption.text',
      'title',
    ],
    takenAt: [
      'taken_at',
      'taken_at_timestamp',
      'device_timestamp',
      'created_at',
      'node.taken_at',
      'node.taken_at_timestamp',
    ],
    permalink: ['permalink', 'url', 'media_url'],
    videoDuration: ['video_duration', 'clips_metadata.original_sound_info.duration_in_ms'],
  },

  audioFieldPaths: {
    title: [
      'clips_metadata.music_info.music_asset_info.title',
      'clips_metadata.original_sound_info.original_audio_title',
      'music_metadata.music_info.music_asset_info.title',
      'audio.title',
      'music_title',
    ],
    artist: [
      'clips_metadata.music_info.music_asset_info.display_artist',
      'clips_metadata.original_sound_info.ig_artist.username',
      'music_metadata.music_info.music_asset_info.display_artist',
      'audio.artist',
    ],
  },

  creatorFieldPaths: {
    username: ['user.username', 'owner.username', 'node.user.username', 'node.owner.username'],
    fullName: ['user.full_name', 'owner.full_name', 'node.user.full_name'],
    pk: ['user.pk', 'user.id', 'owner.pk', 'owner.id'],
    avatarUrl: ['user.profile_pic_url', 'owner.profile_pic_url'],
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
      'edge_media_to_comment.edges',
      'edge_media_to_parent_comment.edges',
      ' edge_threaded_comments.edges',
    ],
    commentId: ['pk', 'id', 'node.id', 'node.pk'],
    commentText: ['text', 'node.text', 'content'],
    commentCreatedAt: ['created_at', 'created_at_utc', 'node.created_at'],
    commentAuthorUsername: [
      'user.username',
      'owner.username',
      'node.owner.username',
      'node.user.username',
      'username',
    ],
    commentAuthorFullName: [
      'user.full_name',
      'owner.full_name',
      'node.owner.full_name',
      'node.user.full_name',
    ],
    commentAuthorAvatar: [
      'user.profile_pic_url',
      'owner.profile_pic_url',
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
