import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDashboardAnalytics,
  computeInteractionWeight,
  exportInteractionsToCsv,
  filterInteractions,
  formatFriendExecutiveBrief,
} from './analyticsEngine';
import {
  decodeMetaMojibake,
  inferCategory,
  parseInstagramDataInput,
} from './instagramParser';
import type { FriendProfile, ReelInteraction } from '../types/analytics';

const NOW = new Date('2026-11-28T12:00:00Z').getTime();

const SAMPLE_FRIENDS: FriendProfile[] = [
  {
    id: 'f1',
    name: 'Inês Martins',
    handle: '@ines.martins',
    avatarUrl: '/avatar1.jpg',
    relationshipLabel: 'Amiga próxima',
  },
  {
    id: 'f2',
    name: 'Tiago Ferreira',
    handle: '@tiago.ferreira',
    avatarUrl: '/avatar2.jpg',
    relationshipLabel: 'Colega',
  },
];

const SAMPLE_INTERACTIONS: ReelInteraction[] = [
  {
    id: 'i1',
    friendId: 'f1',
    friendHandle: '@ines.martins',
    friendName: 'Inês Martins',
    reelId: 'r1',
    reelTitle: 'Simulação Crédito Habitação 2027',
    creatorHandle: '@financas.pt',
    category: 'Finanças & Imobiliário',
    interactionType: 'dm_share',
    watchCompletionPct: 100,
    replayCount: 2,
    timestamp: new Date(NOW - 2 * 24 * 60 * 60 * 1000).toISOString(),
    durationSeconds: 34,
  },
  {
    id: 'i2',
    friendId: 'f1',
    friendHandle: '@ines.martins',
    friendName: 'Inês Martins',
    reelId: 'r2',
    reelTitle: 'Renovação T2 Minimalista em Lisboa',
    creatorHandle: '@arq.pt',
    category: 'Finanças & Imobiliário',
    interactionType: 'save',
    watchCompletionPct: 96,
    replayCount: 3,
    timestamp: new Date(NOW - 3 * 24 * 60 * 60 * 1000).toISOString(),
    durationSeconds: 28,
  },
  {
    id: 'i3',
    friendId: 'f2',
    friendHandle: '@tiago.ferreira',
    friendName: 'Tiago Ferreira',
    reelId: 'r3',
    reelTitle: 'Como lançar um Micro-SaaS em 14 dias',
    creatorHandle: '@indie.pt',
    category: 'Carreira & Empreendedorismo',
    interactionType: 'like',
    watchCompletionPct: 60,
    replayCount: 1,
    timestamp: new Date(NOW - 20 * 24 * 60 * 60 * 1000).toISOString(),
    durationSeconds: 45,
  },
];

test('dm_share and save outweigh passive likes in interaction weighting', () => {
  const dmShareWeight = computeInteractionWeight(SAMPLE_INTERACTIONS[0], NOW);
  const likeWeight = computeInteractionWeight(SAMPLE_INTERACTIONS[2], NOW);
  assert.ok(dmShareWeight > likeWeight * 3);
});

test('timeframe filter isolates 7-day vs 30-day interactions accurately', () => {
  const last7d = filterInteractions(
    SAMPLE_INTERACTIONS,
    { timeframeDays: 7, friendId: 'all', signalType: 'all' },
    NOW
  );
  const last30d = filterInteractions(
    SAMPLE_INTERACTIONS,
    { timeframeDays: 30, friendId: 'all', signalType: 'all' },
    NOW
  );
  assert.equal(last7d.length, 2);
  assert.equal(last30d.length, 3);
});

test('dashboard analytics computes bounded probability percentages and updates when interactions are added', () => {
  const before = computeDashboardAnalytics(
    SAMPLE_FRIENDS,
    SAMPLE_INTERACTIONS,
    { timeframeDays: 30, friendId: 'all', signalType: 'all' },
    NOW
  );

  assert.equal(before.totalInteractions, 3);
  assert.ok(before.avgPlanIntentPct > 0 && before.avgPlanIntentPct <= 99);
  assert.equal(before.circleThoughts[0]?.category, 'Finanças & Imobiliário');

  const extra: ReelInteraction = {
    id: 'i4',
    friendId: 'f2',
    friendHandle: '@tiago.ferreira',
    friendName: 'Tiago Ferreira',
    reelId: 'r4',
    reelTitle: 'Automação de agentes IA com Stripe',
    creatorHandle: '@dev.pt',
    category: 'Tecnologia & IA',
    interactionType: 'dm_share',
    watchCompletionPct: 100,
    replayCount: 3,
    timestamp: new Date(NOW - 1 * 24 * 60 * 60 * 1000).toISOString(),
    durationSeconds: 32,
  };

  const after = computeDashboardAnalytics(
    SAMPLE_FRIENDS,
    [...SAMPLE_INTERACTIONS, extra],
    { timeframeDays: 30, friendId: 'all', signalType: 'all' },
    NOW
  );

  assert.equal(after.totalInteractions, 4);
  assert.ok(after.signalMatrix.some((row) => row.category === 'Tecnologia & IA' && row.dm_share === 1));
});

test('instagram parser rejects empty or malformed input and parses valid JSON, CSV, Meta DM Inbox, and Smart Paste', () => {
  const emptyRes = parseInstagramDataInput('   ');
  assert.equal(emptyRes.ok, false);

  const invalidJson = parseInstagramDataInput('{bad json');
  assert.equal(invalidJson.ok, false);

  const validJson = parseInstagramDataInput(
    JSON.stringify([
      {
        friendHandle: '@sofia.almeida',
        friendName: 'Sofia Almeida',
        reelTitle: 'Roteiro de 10 dias no Japão na Primavera',
        interactionType: 'save',
        watchCompletionPct: 98,
      },
    ])
  );
  assert.equal(validJson.ok, true);
  if (validJson.ok) {
    assert.equal(validJson.interactions.length, 1);
    assert.equal(validJson.interactions[0].category, 'Viagens & Mudança');
    assert.equal(validJson.friendsDiscovered[0].handle, '@sofia.almeida');
    assert.equal(validJson.sourceFormat, 'custom_json');
  }

  const validCsv = parseInstagramDataInput(
    'friend_handle,friend_name,reel_title,category,interaction_type,watch_pct\n@diogo,Diogo Costa,Treino Hyrox 45min,Fitness & Bem-Estar,replay,95'
  );
  assert.equal(validCsv.ok, true);
  if (validCsv.ok) {
    assert.equal(validCsv.interactions[0].interactionType, 'replay');
    assert.equal(validCsv.sourceFormat, 'csv');
  }

  // Test Meta DM Inbox JSON format (message_1.json) + Mojibake repair
  const metaDmJson = parseInstagramDataInput(
    JSON.stringify({
      participants: [{ name: 'In\u00c3\u00aas Martins' }, { name: 'Eu' }],
      messages: [
        {
          sender_name: 'In\u00c3\u00aas Martins',
          timestamp_ms: NOW - 3600 * 1000,
          content: 'Olha este apartamento T2 em Lisboa!',
          share: {
            link: 'https://www.instagram.com/reel/C99abc123/',
            share_text: 'Simula\u00c3\u00a7\u00c3\u00a3o de cr\u00c3\u00a9dito habita\u00c3\u00a7\u00c3\u00a3o e Euribor 2027',
            original_content_owner: 'imobiliario.pt',
          },
          reactions: [{ reaction: '❤️', actor: 'In\u00c3\u00aas Martins' }],
        },
      ],
    })
  );
  assert.equal(metaDmJson.ok, true);
  if (metaDmJson.ok) {
    assert.equal(metaDmJson.sourceFormat, 'meta_dm_inbox');
    assert.equal(metaDmJson.friendsDiscovered[0].name, 'Inês Martins');
    assert.equal(metaDmJson.interactions[0].interactionType, 'dm_share');
    assert.equal(metaDmJson.interactions[0].category, 'Finanças & Imobiliário');
    assert.ok(metaDmJson.interactions[0].reelTitle.includes('Simulação de crédito'));
  }

  // Test Smart Web Paste (URL + @handle)
  const smartPaste = parseInstagramDataInput(
    '@tiago.dev https://www.instagram.com/reel/Cx123/ Como criar agentes de IA para SaaS B2B'
  );
  assert.equal(smartPaste.ok, true);
  if (smartPaste.ok) {
    assert.equal(smartPaste.sourceFormat, 'smart_text');
    assert.equal(smartPaste.interactions[0].friendHandle, '@tiago.dev');
    assert.equal(smartPaste.interactions[0].interactionType, 'dm_share');
  }
});

test('decodeMetaMojibake and export formatters work accurately', () => {
  assert.equal(decodeMetaMojibake('In\u00c3\u00aas & Jo\u00c3\u00a3o'), 'Inês & João');
  assert.equal(inferCategory('Treino de corrida e maratona'), 'Fitness & Bem-Estar');

  const csv = exportInteractionsToCsv(SAMPLE_INTERACTIONS);
  assert.ok(csv.includes('friend_handle,friend_name,shortcode,reel_title'));
  assert.ok(csv.includes('@ines.martins'));

  const dashboard = computeDashboardAnalytics(
    SAMPLE_FRIENDS,
    SAMPLE_INTERACTIONS,
    { timeframeDays: 30, friendId: 'all', signalType: 'all' },
    NOW
  );
  assert.ok(dashboard.friendAnalyses[0].executiveSummary?.includes('Inês Martins'));
  const brief = formatFriendExecutiveBrief(dashboard.friendAnalyses[0], 'Falar sobre T2 na sexta');
  assert.ok(brief.includes('Inês Martins'));
  assert.ok(brief.includes('Falar sobre T2 na sexta'));
});

test('parseInstagramWebApiPayload extracts real DM Reels, reactions, and feed likes/comments from logged-in browser session', () => {
  const browserSessionInbox = {
    inbox: {
      threads: [
        {
          thread_title: 'Mariana Silva',
          users: [
            {
              pk: '991122',
              username: 'mariana.silva',
              full_name: 'Mariana Silva',
            },
          ],
          items: [
            {
              item_id: 'msg_reel_1',
              user_id: '991122',
              timestamp: String((NOW - 1800 * 1000) * 1000),
              item_type: 'clip',
              clip: {
                clip: {
                  code: 'C_REEL_TOKYO',
                  caption: {
                    text: 'Roteiro de 12 dias no Japão: Tóquio e Quioto na primavera',
                  },
                  user: { username: 'viagens.japao' },
                },
              },
              reactions: {
                emojis: [{ emoji: '🔥', sender_id: '991122' }],
              },
            },
          ],
        },
      ],
    },
  };

  const parsed = parseInstagramDataInput(JSON.stringify(browserSessionInbox));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.sourceFormat, 'ig_browser_live');
    assert.equal(parsed.friendsDiscovered.length, 1);
    assert.equal(parsed.friendsDiscovered[0].handle, '@mariana.silva');
    assert.ok(parsed.interactions.some((i) => i.interactionType === 'dm_share'));
    assert.ok(parsed.interactions.some((i) => i.category === 'Viagens & Mudança'));

    const dash = computeDashboardAnalytics(
      parsed.friendsDiscovered,
      parsed.interactions,
      { timeframeDays: 30, friendId: 'all', signalType: 'all' },
      NOW
    );
    assert.equal(dash.friendAnalyses.length, 1);
    assert.ok(dash.friendAnalyses[0].executiveSummary?.includes('Mariana Silva'));
    assert.ok((dash.friendAnalyses[0].thoughts[0]?.probabilityPct ?? 0) > 50);
  }
});

test('parseInstagramWebApiPayload extracts friend Reels, reposts, likes, and comments even when DM inbox is empty', () => {
  const zeroDmBrowserBundle = {
    following_users: [
      {
        pk: '101',
        username: 'pedro.invest',
        full_name: 'Pedro Gonçalves',
      },
      {
        pk: '102',
        username: 'carla.run',
        full_name: 'Carla Mendes',
      },
    ],
    friend_feeds: [
      {
        friend: {
          pk: '101',
          username: 'pedro.invest',
          full_name: 'Pedro Gonçalves',
        },
        items: [
          {
            id: 'reel_pedro_1',
            code: 'C_PEDRO_ETF',
            taken_at: Math.floor((NOW - 3600 * 1000) / 1000),
            caption: {
              text: 'Estratégia de investimento em ETFs S&P500 e crédito habitação 2027',
            },
            user: {
              pk: '101',
              username: 'pedro.invest',
              full_name: 'Pedro Gonçalves',
            },
            facepile_top_likers: [
              {
                pk: '102',
                username: 'carla.run',
                full_name: 'Carla Mendes',
              },
            ],
            preview_comments: [
              {
                pk: 'c_1',
                text: 'Excelente análise! Também estou a simular comprar casa este ano.',
                created_at: Math.floor((NOW - 1800 * 1000) / 1000),
                user: {
                  pk: '102',
                  username: 'carla.run',
                  full_name: 'Carla Mendes',
                },
              },
            ],
          },
        ],
      },
    ],
  };

  const parsed = parseInstagramDataInput(JSON.stringify(zeroDmBrowserBundle));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.sourceFormat, 'ig_browser_live');
    assert.equal(parsed.friendsDiscovered.length, 2);
    assert.ok(parsed.interactions.some((i) => i.friendHandle === '@pedro.invest' && i.interactionType === 'dm_share'));
    assert.ok(parsed.interactions.some((i) => i.friendHandle === '@carla.run' && i.interactionType === 'like'));
    assert.ok(parsed.interactions.some((i) => i.friendHandle === '@carla.run' && i.interactionType === 'comment'));
    assert.ok(parsed.interactions.every((i) => i.category === 'Finanças & Imobiliário'));
  }
});

test('instagramNormalizer strictly discards Stories and extracts repost, comment, and like events with deduplication and weighting', async () => {
  const { normalizeInstagramPayload, convertNormalizedEventsToInteractions } = await import(
    './instagramNormalizer'
  );

  // 1. Story endpoint URL is completely discarded
  const storyEndpointRes = normalizeInstagramPayload(
    { tray: [{ id: 'story_123', user: { username: 'ines.martins' } }] },
    {
      endpointUrl: 'https://www.instagram.com/api/v1/feed/reels_tray/',
      source: 'extension',
    }
  );
  assert.equal(storyEndpointRes.events.length, 0);
  assert.ok(storyEndpointRes.storiesDiscardedCount > 0);

  // 2. GraphQL payload containing a repost Reel (with social context like + comment) and a Story node
  const mixedGraphqlPayload = {
    data: {
      xdt_api__v1__clips__home__connection_v2: {
        edges: [
          {
            node: {
              media: {
                pk: '3510992817261',
                code: 'C_TOKYO_REPOST_2027',
                media_type: 2,
                product_type: 'clips',
                taken_at: Math.floor((NOW - 1200 * 1000) / 1000),
                user: { username: 'japao.explorer', full_name: 'Japão Explorer' },
                caption: {
                  text: 'Roteiro de 14 dias no Japão: Tóquio e Quioto #japao #viagem2027',
                },
                clips_metadata: {
                  music_info: {
                    music_asset_info: {
                      title: 'Tokyo Drift Lo-Fi',
                      display_artist: 'Kitsune Beats',
                    },
                  },
                },
                reposted_by: {
                  pk: '99101',
                  username: 'mariana.silva',
                  full_name: 'Mariana Silva',
                },
                social_context: [
                  {
                    context_type: 'liked_by',
                    social_context_users: [
                      {
                        pk: '99102',
                        username: 'tiago.ferreira',
                        full_name: 'Tiago Ferreira',
                      },
                    ],
                  },
                ],
                preview_comments: [
                  {
                    pk: 'c_99812',
                    text: 'Temos mesmo de marcar os voos para abril!',
                    created_at: Math.floor((NOW - 600 * 1000) / 1000),
                    user: {
                      pk: '99101',
                      username: 'mariana.silva',
                      full_name: 'Mariana Silva',
                    },
                  },
                ],
              },
            },
          },
          {
            node: {
              media: {
                pk: '999999999',
                code: 'STORY_IGNORED_01',
                product_type: 'story',
                reel_type: 'story_reel',
                expiring_at: 1899999999,
                user: { username: 'mariana.silva' },
                caption: { text: 'Story temporário que deve ser ignorado' },
              },
            },
          },
        ],
      },
    },
  };

  const dedupeSet = new Set<string>();
  const normRes = normalizeInstagramPayload(mixedGraphqlPayload, {
    endpointUrl: 'https://www.instagram.com/graphql/query',
    source: 'extension',
    existingDedupeKeys: dedupeSet,
  });

  // Story node must be discarded; repost, like, and comment must be extracted
  assert.equal(normRes.storiesDiscardedCount, 1);
  assert.equal(normRes.events.length, 3);
  assert.equal(normRes.events.filter((e) => e.interactionType === 'repost').length, 1);
  assert.equal(normRes.events.filter((e) => e.interactionType === 'comment').length, 1);
  assert.equal(normRes.events.filter((e) => e.interactionType === 'like').length, 1);

  const repostEv = normRes.events.find((e) => e.interactionType === 'repost');
  assert.ok(repostEv);
  assert.equal(repostEv.friendUsername, 'mariana.silva');
  assert.equal(repostEv.mediaType, 'reel');
  assert.ok(repostEv.audioTitle?.includes('Tokyo Drift Lo-Fi'));
  assert.ok(repostEv.hashtags.includes('#japao'));

  // Re-running with the same dedupeSet must skip all 3 duplicate events
  const dupRes = normalizeInstagramPayload(mixedGraphqlPayload, {
    endpointUrl: 'https://www.instagram.com/graphql/query',
    source: 'extension',
    existingDedupeKeys: dedupeSet,
  });
  assert.equal(dupRes.events.length, 0);
  assert.equal(dupRes.duplicatesSkippedCount, 3);

  // Convert to interactions and verify analytical weight: repost > comment > like
  const converted = convertNormalizedEventsToInteractions(normRes.events);
  const repostInteraction = converted.find((i) => i.interactionType === 'repost')!;
  const commentInteraction = converted.find((i) => i.interactionType === 'comment')!;
  const likeInteraction = converted.find((i) => i.interactionType === 'like')!;

  const wRepost = computeInteractionWeight(repostInteraction, NOW);
  const wComment = computeInteractionWeight(commentInteraction, NOW);
  const wLike = computeInteractionWeight(likeInteraction, NOW);

  assert.ok(wRepost > wComment, 'Repost weight must exceed comment weight');
  assert.ok(wComment > wLike * 2, 'Comment weight must significantly exceed isolated like weight');
});

test('instagramNormalizer extracts full data-scrape/instagram-account-scraper account dossiers, bio signals, geolocations, mentions, and play/like/comment telemetry', async () => {
  const { normalizeInstagramPayload, convertNormalizedEventsToInteractions } = await import(
    './instagramNormalizer.ts'
  );

  const accountScraperDataset = [
    {
      id: '482910384',
      username: 'ines.martins.arq',
      fullName: 'Inês Martins · Arquitetura',
      biography: 'Arquitetura sustentável & viagens de estudo Lisboa ↔ Quioto · Founder @atelier.inesmartins #arquitetura #japao',
      externalUrl: 'https://atelier-inesmartins.pt',
      followersCount: 15000,
      followsCount: 600,
      postsCount: 120,
      isVerified: true,
      isBusinessAccount: true,
      businessCategoryName: 'Architectural Designer',
      reels_tray: [{ id: 'story_blocked', product_type: 'story', expiring_at: 1999999999 }],
      latestPosts: [
        {
          id: '351928374610',
          shortCode: 'DC9xKyotoArq',
          type: 'Video',
          productType: 'clips',
          caption: 'Mudança temporária para Quioto para estudar arquitetura minimalista com @kenengo_studio #japao #quioto',
          timestamp: new Date(NOW - 3600 * 1000).toISOString(),
          likesCount: 1500,
          commentsCount: 75,
          videoPlayCount: 25000,
          videoDuration: 42,
          locationName: 'Kyoto, Japan',
          audioTitle: 'Ryuichi Sakamoto — Merry Christmas Mr. Lawrence',
          ownerUsername: 'ines.martins.arq',
          isRepost: true,
          latestComments: [
            {
              id: 'c_901',
              text: 'Vou reservar o voo para outubro! @ines.martins.arq',
              timestamp: new Date(NOW - 1800 * 1000).toISOString(),
              ownerUsername: 'tiago.ferreira.dev',
              ownerFullName: 'Tiago Ferreira',
              likesCount: 12,
            },
          ],
        },
      ],
    },
  ];

  const norm = normalizeInstagramPayload(accountScraperDataset, {
    source: 'account_scraper',
  });

  // Stories in reels_tray must be discarded
  assert.ok(norm.storiesDiscardedCount >= 1);
  // Both Inês (profile + repost) and Tiago (commenter) must be discovered
  const inesProfile = norm.friendsDiscovered.find((f) => f.handle === '@ines.martins.arq');
  assert.ok(inesProfile);
  assert.ok(inesProfile.dossier);
  assert.equal(inesProfile.dossier.followersCount, 15000);
  assert.equal(inesProfile.dossier.isVerified, true);
  assert.equal(inesProfile.dossier.businessCategoryName, 'Architectural Designer');
  assert.ok(inesProfile.dossier.topLocations?.includes('Kyoto, Japan'));
  assert.ok(inesProfile.dossier.topMentions?.includes('@kenengo_studio'));

  const interactions = convertNormalizedEventsToInteractions(norm.events);
  const dash = computeDashboardAnalytics(
    norm.friendsDiscovered,
    interactions,
    { timeframeDays: 30, friendId: 'all', signalType: 'all' },
    NOW
  );

  const inesAnalysis = dash.friendAnalyses.find((a) => a.friend.handle === '@ines.martins.arq');
  assert.ok(inesAnalysis);
  assert.equal(inesAnalysis.accountTelemetry.totalPlaysAnalyzed, 25000);
  assert.equal(inesAnalysis.accountTelemetry.totalLikesAnalyzed, 1500);
  assert.ok(inesAnalysis.accountTelemetry.detectedLocations.includes('Kyoto, Japan'));
  assert.ok(inesAnalysis.executiveSummary?.includes('Kyoto, Japan'));
});

test('Live Browser Connector script is rejected if accidentally pasted, while 24-dossier / 20-signal bundle loads all 24 dossiers and all 20 signals', async () => {
  const { getInstagramWebExtractorScript } = await import('./instagramParser');

  // 1. Pasting the JS connector script itself must NOT be parsed as a 1-row CSV
  const accidentalScriptPaste = parseInstagramDataInput(getInstagramWebExtractorScript());
  assert.equal(accidentalScriptPaste.ok, false);

  // 2. A Live Browser Connector bundle with 24 following_users, GraphQL edge_owner_to_timeline_media nodes, and DOM items loads all 24 dossiers and 20 signals
  const followingUsers = Array.from({ length: 24 }, (_, idx) => ({
    pk: String(1000 + idx),
    username: `friend.account.${idx + 1}`,
    full_name: `Amigo Conta ${idx + 1}`,
    is_verified: idx % 4 === 0,
  }));

  const friendFeeds = Array.from({ length: 10 }, (_, idx) => ({
    friend: {
      id: String(1000 + idx),
      username: `friend.account.${idx + 1}`,
      full_name: `Amigo Conta ${idx + 1}`,
      biography: 'Viagens, tecnologia IA e investimentos imobiliários #japao #ai',
      edge_followed_by: { count: 4200 + idx * 100 },
      edge_follow: { count: 310 },
      edge_owner_to_timeline_media: {
        count: 45,
        edges: [
          {
            node: {
              id: `graphql_edge_post_${idx}_a`,
              shortcode: `SC_${idx}_A`,
              is_video: true,
              video_view_count: 12000 + idx * 500,
              edge_liked_by: { count: 420 + idx * 10 },
              edge_media_to_comment: { count: 18 + idx },
              edge_media_to_caption: {
                edges: [
                  {
                    node: {
                      text: `Roteiro de viagem para Quioto e arquitetura japonesa #japao #quioto (${idx + 1}A)`,
                    },
                  },
                ],
              },
            },
          },
          {
            node: {
              id: `graphql_edge_post_${idx}_b`,
              shortcode: `SC_${idx}_B`,
              is_video: true,
              video_view_count: 8500 + idx * 300,
              edge_liked_by: { count: 290 + idx * 5 },
              edge_media_to_comment: { count: 11 + idx },
              edge_media_to_caption: {
                edges: [
                  {
                    node: {
                      text: `Lançamento do novo agente SaaS com LLM e automação B2B #ai #saas (${idx + 1}B)`,
                    },
                  },
                ],
              },
            },
          },
        ],
      },
    },
    items: [
      {
        node: {
          id: `graphql_edge_post_${idx}_a`,
          shortcode: `SC_${idx}_A`,
          is_video: true,
          video_view_count: 12000 + idx * 500,
          edge_liked_by: { count: 420 + idx * 10 },
          edge_media_to_comment: { count: 18 + idx },
          edge_media_to_caption: {
            edges: [
              {
                node: {
                  text: `Roteiro de viagem para Quioto e arquitetura japonesa #japao #quioto (${idx + 1}A)`,
                },
              },
            ],
          },
        },
      },
      {
        node: {
          id: `graphql_edge_post_${idx}_b`,
          shortcode: `SC_${idx}_B`,
          is_video: true,
          video_view_count: 8500 + idx * 300,
          edge_liked_by: { count: 290 + idx * 5 },
          edge_media_to_comment: { count: 11 + idx },
          edge_media_to_caption: {
            edges: [
              {
                node: {
                  text: `Lançamento do novo agente SaaS com LLM e automação B2B #ai #saas (${idx + 1}B)`,
                },
              },
            ],
          },
        },
      },
    ],
  }));

  const multiBundle = {
    following_users: followingUsers,
    friend_feeds: friendFeeds,
    feed_items: [],
    items: [],
    inbox: null,
    dom_items: [],
  };

  const parsedMulti = parseInstagramDataInput(JSON.stringify(multiBundle));
  assert.equal(parsedMulti.ok, true);
  if (parsedMulti.ok) {
    assert.equal(parsedMulti.friendsDiscovered.length, 24);
    assert.equal(parsedMulti.interactions.length, 20);
    assert.ok(parsedMulti.friendsDiscovered[0].dossier?.followersCount);
  }
});




