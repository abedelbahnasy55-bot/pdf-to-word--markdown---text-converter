export type UserAccessMode = 'active' | 'block_conversions' | 'block_site';
export type UserRoleTier = 'standard' | 'vip' | 'restricted';
export type ConversionOrigin = 'pre_publish' | 'live';
export type ConversionStatus =
  | 'started'
  | 'processing'
  | 'completed'
  | 'paused'
  | 'failed'
  | 'blocked';
export type AnnouncementTone = 'info' | 'warning' | 'danger';
export type BulkUserAction =
  | 'activate'
  | 'block_conversions'
  | 'block_site'
  | 'reset_quota'
  | 'set_vip'
  | 'set_standard';

export interface AnnouncementBannerConfig {
  enabled: boolean;
  text: string;
  tone: AnnouncementTone;
}

export interface FeatureFlagsConfig {
  allowSmartCompiler: boolean;
  allowBackgroundJobs: boolean;
  allowDocxExport: boolean;
  allowOcrFallback: boolean;
}

export type UserFeatureOverrides = Partial<FeatureFlagsConfig>;

export interface GlobalLimitsConfig {
  maxPagesPerConversion: number;
  maxFileSizeMb: number;
  dailyConversionQuotaPerUser: number;
  dailyPageQuotaPerUser: number;
}

export interface SiteControlsConfig {
  siteEnabled: boolean;
  siteDisabledMessage: string;
  conversionsEnabled: boolean;
  conversionsPausedMessage: string;
  announcementBanner: AnnouncementBannerConfig;
  featureFlags: FeatureFlagsConfig;
  globalLimits: GlobalLimitsConfig;
  blockedIps?: string[];
  updatedAt: number;
}

export interface ClientPolicyState {
  clientId: string;
  ip: string;
  deviceLabel: string;
  siteEnabled: boolean;
  conversionsEnabled: boolean;
  accessMode: UserAccessMode;
  role?: UserRoleTier;
  blockMessage: string;
  siteBlockMessage: string;
  conversionBlockMessage: string;
  announcementBanner: AnnouncementBannerConfig;
  featureFlags: FeatureFlagsConfig;
  globalLimits: GlobalLimitsConfig;
  effectiveDailyPageLimit: number;
  effectiveDailyConversionLimit?: number;
  effectiveMaxPagesPerFile?: number;
  todayUsage: {
    date: string;
    conversions: number;
    pages: number;
  };
  remainingDailyConversions: number | null;
  remainingDailyPages: number | null;
  matchedByIp: boolean;
}

export interface TrackedUserView {
  clientId: string;
  displayName: string;
  adminNote: string;
  role?: UserRoleTier;
  firstSeenAt: number;
  lastSeenAt: number;
  lastIp: string;
  knownIps: string[];
  userAgent: string;
  deviceLabel: string;
  accessMode: UserAccessMode;
  customBlockMessage: string;
  customDailyPageLimit: number;
  customDailyConversionLimit?: number;
  customMaxPagesPerFile?: number;
  featureOverrides?: UserFeatureOverrides;
  blockMatchingIpToo: boolean;
  totalConversions: number;
  completedConversions: number;
  failedConversions: number;
  blockedAttempts: number;
  totalPagesConverted: number;
  lastFileName: string;
  lastActivityAt: number;
  todayConversions: number;
  todayPages: number;
}

export interface ConversionLogView {
  id: string;
  clientId: string;
  ip: string;
  deviceLabel: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  operation: string;
  status: ConversionStatus;
  pagesCount: number;
  wordsCount: number;
  charsCount: number;
  extractionMethod: string;
  durationMs: number;
  errorMessage?: string;
  blockReason?: string;
  jobId?: string;
  historicalKey?: string;
  origin?: ConversionOrigin;
  startedAt: number;
  completedAt?: number;
}

export interface AdminAuditEntry {
  id: string;
  timestamp: number;
  action: string;
  target: string;
  summary: string;
  actorIp: string;
}

export interface SystemHealthSnapshot {
  uptimeSeconds: number;
  memoryRssMb: number;
  memoryHeapUsedMb: number;
  nodeVersion: string;
  storageBytes: number;
  jobsFolderCount: number;
  serverTimestamp: number;
  prePublishBaselineCount: number;
  prePublishBaselinePages: number;
}

export interface AdminOverviewSummary {
  totalUsers: number;
  onlineRecentlyCount: number;
  blockedUsersCount: number;
  totalConversions: number;
  completedConversions: number;
  failedConversions: number;
  blockedAttempts: number;
  totalPagesConverted: number;
  todayConversions: number;
  todayPages: number;
  prePublishConversions?: number;
  prePublishPages?: number;
  prePublishWords?: number;
  liveConversions?: number;
  livePages?: number;
  totalWordsConverted?: number;
  totalCharsConverted?: number;
  totalBytesProcessed?: number;
  totalDurationMs?: number;
  avgDurationMs?: number;
  blockedIpsCount?: number;
}

export interface AdminOverviewResponse {
  success: boolean;
  siteControls: SiteControlsConfig;
  summary: AdminOverviewSummary;
  users: TrackedUserView[];
  logs: ConversionLogView[];
  adminAuditLogs?: AdminAuditEntry[];
  systemHealth?: SystemHealthSnapshot;
}
