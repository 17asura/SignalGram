export type InteractionType = 'repost' | 'dm_share' | 'save' | 'replay' | 'comment' | 'like';

export type TopicCategory =
  | 'Viagens & Mudança'
  | 'Carreira & Empreendedorismo'
  | 'Fitness & Bem-Estar'
  | 'Finanças & Imobiliário'
  | 'Gastronomia & Lifestyle'
  | 'Tecnologia & IA';

export type TimeframeDays = 7 | 30 | 90;

/**
 * Dossier minucioso de conta Instagram baseado na arquitetura do data-scrape/instagram-account-scraper.
 * Agrega metadados de perfil, biografia, categoria profissional, métricas de audiência e sinais extraídos.
 */
export interface InstagramAccountDossier {
  pk?: string;
  username?: string;
  fullName?: string;
  biography?: string;
  externalUrl?: string;
  followersCount?: number;
  followingCount?: number;
  postsCount?: number;
  isVerified?: boolean;
  isPrivate?: boolean;
  isBusinessAccount?: boolean;
  businessCategoryName?: string;
  profilePicUrlHd?: string;
  engagementRatePct?: number;
  topMentions?: string[];
  topLocations?: string[];
  topHashtags?: string[];
  bioSignals?: TopicCategory[];
  scrapedAt?: string;
}

export interface ReelInteraction {
  id: string;
  friendId: string;
  friendHandle: string;
  friendName: string;
  reelId: string;
  shortcode?: string;
  reelTitle: string;
  creatorHandle: string;
  category: TopicCategory;
  interactionType: InteractionType;
  watchCompletionPct: number;
  replayCount: number;
  commentText?: string;
  timestamp: string;
  durationSeconds: number;
  mediaType?: 'reel' | 'post' | 'carousel';
  audioTitle?: string;
  audioArtist?: string;
  mediaUrl?: string;
  displayUrl?: string;
  hashtags?: string[];
  mentions?: string[];
  taggedUsers?: string[];
  locationName?: string;
  likesCount?: number;
  commentsCount?: number;
  playCount?: number;
  commentLikesCount?: number;
  isPaidPartnership?: boolean;
  carouselMediaCount?: number;
  collectorSource?: 'extension' | 'playwright' | 'account_scraper' | 'manual';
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
  dossier?: InstagramAccountDossier;
}

export interface FriendAccountTelemetry {
  totalPlaysAnalyzed: number;
  totalLikesAnalyzed: number;
  totalCommentsAnalyzed: number;
  avgEngagementRatePct: number;
  detectedLocations: string[];
  detectedMentions: string[];
  detectedHashtags: string[];
  topCreators: string[];
  topAudioTracks: string[];
  bioCategories: TopicCategory[];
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
  accountTelemetry: FriendAccountTelemetry;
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
  lastSource: 'extension' | 'playwright' | 'account_scraper' | null;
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
