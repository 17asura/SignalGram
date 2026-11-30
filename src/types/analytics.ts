export type InteractionType = 'repost' | 'dm_share' | 'save' | 'replay' | 'comment' | 'like';

export type TopicCategory =
  | 'Viagens & Mudança'
  | 'Carreira & Empreendedorismo'
  | 'Fitness & Bem-Estar'
  | 'Finanças & Imobiliário'
  | 'Gastronomia & Lifestyle'
  | 'Tecnologia & IA';

export type TimeframeDays = 7 | 30 | 90;

export interface ReelInteraction {
  id: string;
  friendId: string;
  friendHandle: string;
  friendName: string;
  reelId: string;
  reelTitle: string;
  creatorHandle: string;
  category: TopicCategory;
  interactionType: InteractionType;
  watchCompletionPct: number;
  replayCount: number;
  commentText?: string;
  timestamp: string;
  durationSeconds: number;
  mediaType?: 'reel' | 'post';
  audioTitle?: string;
  mediaUrl?: string;
  hashtags?: string[];
  collectorSource?: 'extension' | 'playwright' | 'manual';
}

export interface ProbabilityHypothesis {
  id: string;
  label: string;
  probabilityPct: number;
  confidencePct: number;
  category: TopicCategory;
  evidenceCount: number;
  rationale: string;
}

export interface EmergingInterestTrend {
  topic: TopicCategory;
  currentProbabilityPct: number;
  growthDeltaPct: number;
  weeklySeries: number[];
}

export interface FriendProfile {
  id: string;
  name: string;
  handle: string;
  avatarUrl: string;
  relationshipLabel: string;
}

export interface FriendComputedAnalysis {
  friend: FriendProfile;
  totalInteractions: number;
  weightedIntentScore: number;
  avgWatchCompletionPct: number;
  topSignalType: InteractionType;
  engagementVelocityDeltaPct: number;
  signalBreakdown: Record<InteractionType, number>;
  topicProbabilities: Array<{
    category: TopicCategory;
    probabilityPct: number;
    interactionCount: number;
  }>;
  thoughts: ProbabilityHypothesis[];
  plans: ProbabilityHypothesis[];
  emergingInterests: EmergingInterestTrend[];
  executiveSummary?: string;
  lastAnalyzedAt: string;
  analysisSource: 'statistical' | 'gemini_ai';
}

export interface AnalyticsFilter {
  timeframeDays: TimeframeDays;
  friendId: string | 'all';
  signalType: InteractionType | 'all';
}

export interface HeatmapCell {
  dayIndex: number;
  dayLabel: string;
  bucketIndex: number;
  bucketLabel: string;
  count: number;
  intensityPct: number;
}

export interface CircleDashboardAnalytics {
  totalFriendsAnalyzed: number;
  totalInteractions: number;
  avgPlanIntentPct: number;
  topEmergingTopic: {
    topic: TopicCategory;
    growthDeltaPct: number;
    probabilityPct: number;
  };
  circleThoughts: ProbabilityHypothesis[];
  circlePlans: ProbabilityHypothesis[];
  emergingInterests: EmergingInterestTrend[];
  weekLabels: string[];
  signalMatrix: Array<{
    category: TopicCategory;
    repost: number;
    dm_share: number;
    save: number;
    replay: number;
    comment: number;
    like: number;
    totalWeighted: number;
    probabilityPct: number;
  }>;
  hourlyHeatmap: HeatmapCell[];
  friendAnalyses: FriendComputedAnalysis[];
}

export interface InstagramAccountStatus {
  configured: boolean;
  connected: boolean;
  connectionMode?: 'browser_session' | 'oauth' | null;
  redirectUri: string;
  user?: {
    id: string;
    username: string;
    name?: string;
    avatarUrl?: string;
    mediaCount?: number;
    source: 'browser_session' | 'oauth';
  };
}

export interface TargetFriendConfig {
  username: string;
  displayName?: string;
  priority: 'high' | 'normal';
  enabled: boolean;
  addedAt: string;
  lastCheckedAt?: string;
}

export interface CollectorIngestionStatus {
  localToken: string;
  lastSyncAt: string | null;
  lastSource: 'extension' | 'playwright' | null;
  counts: {
    repost: number;
    like: number;
    comment: number;
    total: number;
    storiesDiscarded: number;
    duplicatesSkipped: number;
  };
  targets: TargetFriendConfig[];
}

