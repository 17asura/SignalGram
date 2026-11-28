import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDashboardAnalytics,
  computeInteractionWeight,
  filterInteractions,
} from './analyticsEngine';
import { parseInstagramDataInput } from './instagramParser';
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

test('instagram parser rejects empty or malformed input and parses valid JSON and CSV', () => {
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
  }

  const validCsv = parseInstagramDataInput(
    'friend_handle,friend_name,reel_title,category,interaction_type,watch_pct\n@diogo,Diogo Costa,Treino Hyrox 45min,Fitness & Bem-Estar,replay,95'
  );
  assert.equal(validCsv.ok, true);
  if (validCsv.ok) {
    assert.equal(validCsv.interactions[0].interactionType, 'replay');
  }
});
