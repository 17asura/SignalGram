import type {
  AnalyticsFilter,
  CircleDashboardAnalytics,
  EmergingInterestTrend,
  FriendComputedAnalysis,
  FriendProfile,
  HeatmapCell,
  InteractionType,
  ProbabilityHypothesis,
  ReelInteraction,
  TopicCategory,
} from '../types/analytics.ts';

export const ALL_CATEGORIES: TopicCategory[] = [
  'Viagens & Mudança',
  'Carreira & Empreendedorismo',
  'Fitness & Bem-Estar',
  'Finanças & Imobiliário',
  'Gastronomia & Lifestyle',
  'Tecnologia & IA',
];

export const ALL_SIGNAL_TYPES: InteractionType[] = [
  'repost',
  'dm_share',
  'save',
  'replay',
  'comment',
  'like',
];

export const SIGNAL_LABELS_PT: Record<InteractionType, string> = {
  repost: 'Repost',
  dm_share: 'Partilha DM',
  save: 'Guardado',
  replay: 'Replay',
  comment: 'Comentário',
  like: 'Gosto',
};

// Reposts e Comentários têm peso analítico determinístico substancialmente superior a Gostos isolados
export const SIGNAL_WEIGHTS: Record<InteractionType, number> = {
  repost: 4.2,
  dm_share: 3.8,
  save: 3.2,
  comment: 2.9,
  replay: 2.4,
  like: 1.0,
};

const CATEGORY_THOUGHT_TEMPLATES: Record<TopicCategory, { thought: string; plan: string }> = {
  'Viagens & Mudança': {
    thought: 'Avaliar destino ou mudança temporária de cidade/país',
    plan: 'Reservar voos, alojamento ou roteiro nos próximos 30–60 dias',
  },
  'Carreira & Empreendedorismo': {
    thought: 'Questionar modelo de trabalho atual e explorar autonomia',
    plan: 'Estruturar projeto paralelo, portefólio ou transição profissional',
  },
  'Fitness & Bem-Estar': {
    thought: 'Foco em superação física, resistência e rotina de recuperação',
    plan: 'Inscrever-se numa prova desportiva ou novo plano de treino',
  },
  'Finanças & Imobiliário': {
    thought: 'Reorganizar poupança, crédito habitação ou investimento imobiliário',
    plan: 'Visitar imóveis, pedir simulações bancárias ou diversificar carteira',
  },
  'Gastronomia & Lifestyle': {
    thought: 'Procurar novas experiências sensoriais, rituais diários e estética',
    plan: 'Experimentar novos espaços, equipar cozinha ou organizar encontros',
  },
  'Tecnologia & IA': {
    thought: 'Explorar automações, ferramentas de produtividade e novos fluxos',
    plan: 'Adotar nova stack de ferramentas ou automatizar tarefas recorrentes',
  },
};

const DAY_LABELS_PT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const BUCKET_LABELS = ['00h–04h', '04h–08h', '08h–12h', '12h–16h', '16h–20h', '20h–00h'];

// Fast internal cache for timestamp parsing to avoid repeated Date allocations
const timestampCache = new Map<string, number>();

function getTimestampMs(iso: string): number {
  const cached = timestampCache.get(iso);
  if (cached !== undefined) return cached;
  const parsed = Date.parse(iso);
  if (timestampCache.size > 5000) {
    timestampCache.clear();
  }
  timestampCache.set(iso, parsed);
  return parsed;
}

export function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(99, Math.round(value)));
}

export function computeInteractionWeight(
  interaction: ReelInteraction,
  referenceNowMs: number
): number {
  const baseWeight = SIGNAL_WEIGHTS[interaction.interactionType] ?? 1.0;
  const watchFactor =
    interaction.watchCompletionPct >= 95
      ? 1.32
      : interaction.watchCompletionPct >= 75
        ? 1.15
        : interaction.watchCompletionPct >= 45
          ? 0.95
          : 0.78;
  const replayBonus = 1 + Math.min(3, Math.max(0, interaction.replayCount - 1)) * 0.14;
  const commentBonus =
    interaction.interactionType === 'comment' && interaction.commentText && interaction.commentText.length > 8
      ? 1.18
      : 1.0;

  const ts = getTimestampMs(interaction.timestamp);
  const ageDays = Number.isFinite(ts)
    ? Math.max(0, (referenceNowMs - ts) / (1000 * 60 * 60 * 24))
    : 30;
  const recencyDecay = Math.exp(-ageDays / 35);

  return baseWeight * watchFactor * replayBonus * commentBonus * recencyDecay;
}

export function filterInteractions(
  interactions: ReelInteraction[],
  filter: AnalyticsFilter,
  referenceNowMs: number = Date.now()
): ReelInteraction[] {
  const cutoffMs = referenceNowMs - filter.timeframeDays * 24 * 60 * 60 * 1000;
  const matchFriend = filter.friendId === 'all';
  const matchSignal = filter.signalType === 'all';

  return interactions.filter((item) => {
    if (!matchFriend && item.friendId !== filter.friendId) {
      return false;
    }
    if (!matchSignal && item.interactionType !== filter.signalType) {
      return false;
    }
    const ts = getTimestampMs(item.timestamp);
    if (Number.isFinite(ts) && ts < cutoffMs) {
      return false;
    }
    return true;
  });
}

function buildHypothesesForBucket(
  interactions: ReelInteraction[],
  referenceNowMs: number,
  mode: 'thought' | 'plan'
): ProbabilityHypothesis[] {
  if (interactions.length === 0) return [];

  const categoryScores = new Map<
    TopicCategory,
    { score: number; count: number; highIntentCount: number; topReels: string[] }
  >();

  for (const item of interactions) {
    let entry = categoryScores.get(item.category);
    if (!entry) {
      entry = { score: 0, count: 0, highIntentCount: 0, topReels: [] };
      categoryScores.set(item.category, entry);
    }
    let w = computeInteractionWeight(item, referenceNowMs);
    const isDeterministicSignal =
      item.interactionType === 'repost' ||
      item.interactionType === 'comment' ||
      item.interactionType === 'dm_share' ||
      item.interactionType === 'save';

    if (mode === 'plan' && isDeterministicSignal) {
      w *= item.interactionType === 'repost' ? 1.45 : 1.35;
    }
    if (
      mode === 'thought' &&
      (item.interactionType === 'repost' ||
        item.interactionType === 'comment' ||
        item.interactionType === 'replay' ||
        item.watchCompletionPct >= 85)
    ) {
      w *= item.interactionType === 'repost' || item.interactionType === 'comment' ? 1.35 : 1.25;
    }

    entry.score += w;
    entry.count += 1;
    if (isDeterministicSignal) {
      entry.highIntentCount += 1;
    }
    if (entry.topReels.length < 2 && !entry.topReels.includes(item.reelTitle)) {
      entry.topReels.push(item.reelTitle);
    }
  }

  let totalScore = 0;
  let maxScore = 0.001;
  for (const v of categoryScores.values()) {
    totalScore += v.score;
    if (v.score > maxScore) maxScore = v.score;
  }
  if (totalScore === 0) totalScore = 1;

  const sorted = Array.from(categoryScores.entries()).sort((a, b) => b[1].score - a[1].score);

  return sorted.slice(0, 4).map(([category, data], idx) => {
    const shareRatio = data.score / totalScore;
    const relativeStrength = data.score / maxScore;
    const highIntentRatio = data.highIntentCount / Math.max(1, data.count);
    const rawProb =
      mode === 'thought'
        ? 38 + shareRatio * 28 + relativeStrength * 18 + Math.min(8, data.count * 1.1)
        : 32 + shareRatio * 24 + highIntentRatio * 22 + relativeStrength * 14;

    const probabilityPct = clampPct(rawProb);
    const confidencePct = clampPct(52 + Math.min(34, data.count * 4.5) + highIntentRatio * 10);
    const template = CATEGORY_THOUGHT_TEMPLATES[category];

    const interactionLabel = data.count === 1 ? '1 interação' : `${data.count} interações`;
    const signalLabel = data.highIntentCount === 1 ? '1 sinal forte' : `${data.highIntentCount} sinais fortes`;
    const rationale =
      mode === 'thought'
        ? `${interactionLabel} em ${category} (ex.: "${data.topReels[0] ?? 'Reel analisado'}").`
        : `${signalLabel} (Repost/Comentário/Guardado/DM) em ${category}.`;

    return {
      id: `${mode}-${category}-${idx}`,
      label: mode === 'thought' ? template.thought : template.plan,
      probabilityPct,
      confidencePct,
      category,
      evidenceCount: data.count,
      rationale,
    };
  });
}

function buildEmergingTrends(
  interactions: ReelInteraction[],
  referenceNowMs: number
): EmergingInterestTrend[] {
  const fourWeekMs = 28 * 24 * 60 * 60 * 1000;
  const weekMs = 7 * 24 * 60 * 60 * 1000;

  const byTopic = new Map<
    TopicCategory,
    { count: number; weeklyCounts: [number, number, number, number]; totalTopicWeight: number }
  >();

  for (const topic of ALL_CATEGORIES) {
    byTopic.set(topic, { count: 0, weeklyCounts: [0, 0, 0, 0], totalTopicWeight: 0 });
  }

  for (const item of interactions) {
    const bucket = byTopic.get(item.category);
    if (!bucket) continue;
    const w = computeInteractionWeight(item, referenceNowMs);
    bucket.count += 1;
    bucket.totalTopicWeight += w;

    const ts = getTimestampMs(item.timestamp);
    if (Number.isFinite(ts)) {
      const age = referenceNowMs - ts;
      if (age >= 0 && age <= fourWeekMs) {
        const weekIdxFromNow = Math.min(3, Math.floor(age / weekMs));
        const chronologicalIdx = 3 - weekIdxFromNow;
        bucket.weeklyCounts[chronologicalIdx] += w;
      }
    }
  }

  let maxTopicWeight = 0.5;
  let maxWeeklyCell = 1;
  for (const b of byTopic.values()) {
    if (b.totalTopicWeight > maxTopicWeight) maxTopicWeight = b.totalTopicWeight;
    for (const c of b.weeklyCounts) {
      if (c > maxWeeklyCell) maxWeeklyCell = c;
    }
  }

  const trends: EmergingInterestTrend[] = ALL_CATEGORIES.map((topic) => {
    const { count, weeklyCounts, totalTopicWeight } = byTopic.get(topic)!;
    const recentHalf = weeklyCounts[2] + weeklyCounts[3];
    const earlierHalf = weeklyCounts[0] + weeklyCounts[1];

    const growthDeltaPct =
      earlierHalf > 0.3
        ? Math.round(((recentHalf - earlierHalf) / earlierHalf) * 100)
        : recentHalf > 0
          ? Math.round(18 + Math.min(48, recentHalf * 6))
          : 0;

    const normalizedSeries = weeklyCounts.map((val) =>
      clampPct((val / maxWeeklyCell) * 86)
    );

    const relativeDominance = totalTopicWeight / maxTopicWeight;
    const momentumBoost = Math.max(-10, Math.min(18, growthDeltaPct * 0.22));
    const currentProbabilityPct = clampPct(
      count === 0 ? 0 : 28 + relativeDominance * 46 + momentumBoost
    );

    return {
      topic,
      currentProbabilityPct,
      growthDeltaPct: Math.max(-45, Math.min(120, growthDeltaPct)),
      weeklySeries: normalizedSeries,
    };
  });

  return trends
    .filter((t) => t.currentProbabilityPct > 0)
    .sort((a, b) => b.growthDeltaPct - a.growthDeltaPct || b.currentProbabilityPct - a.currentProbabilityPct);
}

function buildHeatmap(interactions: ReelInteraction[]): HeatmapCell[] {
  const counts = new Array<number>(7 * 6).fill(0);

  for (const item of interactions) {
    const ts = getTimestampMs(item.timestamp);
    if (!Number.isFinite(ts)) continue;
    const d = new Date(ts);
    const jsDay = d.getDay(); // 0 Sun..6 Sat -> convert to 0 Mon..6 Sun
    const dayIndex = jsDay === 0 ? 6 : jsDay - 1;
    const hour = d.getHours();
    const bucketIndex = Math.min(5, Math.floor(hour / 4));
    counts[dayIndex * 6 + bucketIndex] += 1;
  }

  const maxCount = Math.max(1, ...counts);
  const cells: HeatmapCell[] = [];

  for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
    for (let bucketIndex = 0; bucketIndex < 6; bucketIndex++) {
      const count = counts[dayIndex * 6 + bucketIndex];
      cells.push({
        dayIndex,
        dayLabel: DAY_LABELS_PT[dayIndex],
        bucketIndex,
        bucketLabel: BUCKET_LABELS[bucketIndex],
        count,
        intensityPct: Math.round((count / maxCount) * 100),
      });
    }
  }

  return cells;
}

export function computeFriendAnalysis(
  friend: FriendProfile,
  friendInteractions: ReelInteraction[],
  referenceNowMs: number = Date.now(),
  aiOverrides?: Partial<
    Pick<
      FriendComputedAnalysis,
      | 'thoughts'
      | 'plans'
      | 'emergingInterests'
      | 'executiveSummary'
      | 'analysisSource'
      | 'lastAnalyzedAt'
    >
  >
): FriendComputedAnalysis {
  const signalBreakdown: Record<InteractionType, number> = {
    repost: 0,
    dm_share: 0,
    save: 0,
    replay: 0,
    comment: 0,
    like: 0,
  };

  let totalWeight = 0;
  let watchSum = 0;
  let recent7dWeight = 0;
  let prior23dWeight = 0;

  const topicWeights = new Map<TopicCategory, { weight: number; count: number }>();

  for (const item of friendInteractions) {
    signalBreakdown[item.interactionType] = (signalBreakdown[item.interactionType] ?? 0) + 1;
    const w = computeInteractionWeight(item, referenceNowMs);
    totalWeight += w;
    watchSum += item.watchCompletionPct;

    const ts = getTimestampMs(item.timestamp);
    const ageDays = Number.isFinite(ts) ? (referenceNowMs - ts) / (1000 * 60 * 60 * 24) : 15;
    if (ageDays <= 7) recent7dWeight += w;
    else if (ageDays <= 30) prior23dWeight += w;

    const prev = topicWeights.get(item.category);
    if (prev) {
      prev.weight += w;
      prev.count += 1;
    } else {
      topicWeights.set(item.category, { weight: w, count: 1 });
    }
  }

  const topSignalType = (Object.entries(signalBreakdown).sort((a, b) => b[1] - a[1])[0]?.[0] ??
    'like') as InteractionType;

  const avgWatchCompletionPct =
    friendInteractions.length > 0 ? Math.round(watchSum / friendInteractions.length) : 0;

  const normalizedPriorWeekly = prior23dWeight / 3.2;
  const engagementVelocityDeltaPct =
    normalizedPriorWeekly > 0.2
      ? Math.round(((recent7dWeight - normalizedPriorWeekly) / normalizedPriorWeekly) * 100)
      : recent7dWeight > 0
        ? 34
        : 0;

  const topicProbabilities = ALL_CATEGORIES.map((category) => {
    const entry = topicWeights.get(category);
    const pct =
      totalWeight > 0 && entry ? Math.round((entry.weight / totalWeight) * 100) : 0;
    return {
      category,
      probabilityPct: pct,
      interactionCount: entry?.count ?? 0,
    };
  })
    .filter((t) => t.interactionCount > 0)
    .sort((a, b) => b.probabilityPct - a.probabilityPct);

  const statisticalThoughts = buildHypothesesForBucket(friendInteractions, referenceNowMs, 'thought');
  const statisticalPlans = buildHypothesesForBucket(friendInteractions, referenceNowMs, 'plan');
  const statisticalTrends = buildEmergingTrends(friendInteractions, referenceNowMs);

  const recentComments = friendInteractions
    .map((i) => i.commentText?.trim())
    .filter((c): c is string => Boolean(c));
  const recentReelSample = friendInteractions[0]?.reelTitle;

  const autoAssumptionSummary =
    friendInteractions.length > 0
      ? `Com base nas ${friendInteractions.length} interações reais de ${friend.name} (predominância de ${SIGNAL_LABELS_PT[topSignalType]} com ${avgWatchCompletionPct}% de retenção média${recentReelSample ? `, incluindo "${recentReelSample.slice(0, 70)}"` : ''}), estima-se ${statisticalThoughts[0]?.probabilityPct ?? 50}% de probabilidade de foco atual em ${statisticalThoughts[0]?.category ?? 'novos interesses'} e ${statisticalPlans[0]?.probabilityPct ?? 45}% de intenção de plano a 30–90 dias (${statisticalPlans[0]?.label.toLowerCase() ?? 'ação prática'})${recentComments[0] ? `. Nota verbal observada: "${recentComments[0].slice(0, 80)}"` : '.'}`
      : undefined;

  return {
    friend,
    totalInteractions: friendInteractions.length,
    weightedIntentScore: Math.round(totalWeight * 10) / 10,
    avgWatchCompletionPct,
    topSignalType,
    engagementVelocityDeltaPct: Math.max(-50, Math.min(180, engagementVelocityDeltaPct)),
    signalBreakdown,
    topicProbabilities,
    thoughts: aiOverrides?.thoughts?.length ? aiOverrides.thoughts : statisticalThoughts,
    plans: aiOverrides?.plans?.length ? aiOverrides.plans : statisticalPlans,
    emergingInterests: aiOverrides?.emergingInterests?.length
      ? aiOverrides.emergingInterests
      : statisticalTrends,
    executiveSummary: aiOverrides?.executiveSummary ?? autoAssumptionSummary,
    lastAnalyzedAt: aiOverrides?.lastAnalyzedAt ?? new Date(referenceNowMs).toISOString(),
    analysisSource: aiOverrides?.analysisSource ?? 'statistical',
  };
}

export function computeDashboardAnalytics(
  friends: FriendProfile[],
  allInteractions: ReelInteraction[],
  filter: AnalyticsFilter,
  referenceNowMs: number = Date.now(),
  aiOverridesByFriendId: Record<
    string,
    Partial<
      Pick<
        FriendComputedAnalysis,
        | 'thoughts'
        | 'plans'
        | 'emergingInterests'
        | 'executiveSummary'
        | 'analysisSource'
        | 'lastAnalyzedAt'
      >
    >
  > = {}
): CircleDashboardAnalytics {
  const filtered = filterInteractions(allInteractions, filter, referenceNowMs);

  const activeFriends =
    filter.friendId === 'all'
      ? friends
      : friends.filter((f) => f.id === filter.friendId);

  // Group filtered interactions by friendId in a single pass O(N) instead of O(F * N)
  const interactionsByFriend = new Map<string, ReelInteraction[]>();
  for (const item of filtered) {
    const list = interactionsByFriend.get(item.friendId);
    if (list) list.push(item);
    else interactionsByFriend.set(item.friendId, [item]);
  }

  const friendAnalyses = activeFriends
    .map((friend) => {
      const items = interactionsByFriend.get(friend.id) ?? [];
      return computeFriendAnalysis(friend, items, referenceNowMs, aiOverridesByFriendId[friend.id]);
    })
    .sort((a, b) => b.weightedIntentScore - a.weightedIntentScore);

  const circleThoughts = buildHypothesesForBucket(filtered, referenceNowMs, 'thought');
  const circlePlans = buildHypothesesForBucket(filtered, referenceNowMs, 'plan');
  const emergingInterests = buildEmergingTrends(filtered, referenceNowMs);

  let totalWeightedAll = 0;
  const catAgg = new Map<
    TopicCategory,
    {
      repost: number;
      dm_share: number;
      save: number;
      replay: number;
      comment: number;
      like: number;
      weighted: number;
      count: number;
    }
  >();

  for (const cat of ALL_CATEGORIES) {
    catAgg.set(cat, {
      repost: 0,
      dm_share: 0,
      save: 0,
      replay: 0,
      comment: 0,
      like: 0,
      weighted: 0,
      count: 0,
    });
  }

  for (const item of filtered) {
    const w = computeInteractionWeight(item, referenceNowMs);
    totalWeightedAll += w;
    const row = catAgg.get(item.category);
    if (row) {
      row[item.interactionType] = (row[item.interactionType] ?? 0) + 1;
      row.weighted += w;
      row.count += 1;
    }
  }
  if (totalWeightedAll === 0) totalWeightedAll = 1;

  const signalMatrix = ALL_CATEGORIES.map((category) => {
    const row = catAgg.get(category)!;
    return {
      category,
      repost: row.repost,
      dm_share: row.dm_share,
      save: row.save,
      replay: row.replay,
      comment: row.comment,
      like: row.like,
      totalWeighted: Math.round(row.weighted * 10) / 10,
      probabilityPct: row.count > 0 ? clampPct((row.weighted / totalWeightedAll) * 100) : 0,
    };
  }).sort((a, b) => b.totalWeighted - a.totalWeighted);

  const avgPlanIntentPct =
    circlePlans.length > 0
      ? Math.round(
          circlePlans.reduce((sum, p) => sum + p.probabilityPct, 0) / circlePlans.length
        )
      : 0;

  const topTrend = emergingInterests[0] ?? {
    topic: 'Viagens & Mudança' as TopicCategory,
    growthDeltaPct: 0,
    currentProbabilityPct: 0,
  };

  const friendsWithActivity = friendAnalyses.filter((f) => f.totalInteractions > 0).length;

  return {
    totalFriendsAnalyzed: friendsWithActivity,
    totalInteractions: filtered.length,
    avgPlanIntentPct,
    topEmergingTopic: {
      topic: topTrend.topic,
      growthDeltaPct: topTrend.growthDeltaPct,
      probabilityPct: topTrend.currentProbabilityPct,
    },
    circleThoughts,
    circlePlans,
    emergingInterests,
    weekLabels: ['Sem -3', 'Sem -2', 'Sem -1', 'Atual'],
    signalMatrix,
    hourlyHeatmap: buildHeatmap(filtered),
    friendAnalyses,
  };
}

export function exportInteractionsToCsv(interactions: ReelInteraction[]): string {
  const header =
    'friend_handle,friend_name,reel_title,category,interaction_type,watch_pct,replay_count,timestamp,comment_text';
  const rows = interactions.map((item) => {
    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
    return [
      escapeCsv(item.friendHandle),
      escapeCsv(item.friendName),
      escapeCsv(item.reelTitle),
      escapeCsv(item.category),
      item.interactionType,
      String(item.watchCompletionPct),
      String(item.replayCount),
      item.timestamp,
      escapeCsv(item.commentText ?? ''),
    ].join(',');
  });
  return [header, ...rows].join('\n');
}

export function formatFriendExecutiveBrief(
  analysis: FriendComputedAnalysis,
  personalNote?: string
): string {
  const topThought = analysis.thoughts[0];
  const topPlan = analysis.plans[0];
  const topEmerging = analysis.emergingInterests[0];

  const lines = [
    `SignalGram — Dossier Probabilístico: ${analysis.friend.name} (${analysis.friend.handle})`,
    `Sinais analisados: ${analysis.totalInteractions} · Retenção média: ${analysis.avgWatchCompletionPct}% · Sinal dominante: ${SIGNAL_LABELS_PT[analysis.topSignalType]}`,
    '',
    topThought
      ? `Pensamento Mais Provável (${topThought.probabilityPct}% prob. | Conf. ${topThought.confidencePct}%): ${topThought.label}`
      : 'Pensamento Mais Provável: Sem sinais suficientes',
    topPlan
      ? `Plano Estimado 30-90d (${topPlan.probabilityPct}% prob.): ${topPlan.label}`
      : 'Plano Estimado: Sem sinais suficientes',
    topEmerging
      ? `Interesse Emergente: ${topEmerging.topic} (${topEmerging.currentProbabilityPct}% prob., ${topEmerging.growthDeltaPct >= 0 ? '+' : ''}${topEmerging.growthDeltaPct}% crescimento)`
      : '',
  ].filter(Boolean);

  if (analysis.executiveSummary) {
    lines.push('', `Síntese IA: ${analysis.executiveSummary}`);
  }
  if (personalNote?.trim()) {
    lines.push('', `Nota Pessoal: ${personalNote.trim()}`);
  }
  return lines.join('\n');
}
