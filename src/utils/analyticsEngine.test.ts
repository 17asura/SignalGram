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
  assert.ok(csv.includes('friend_handle,friend_name,reel_title'));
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


