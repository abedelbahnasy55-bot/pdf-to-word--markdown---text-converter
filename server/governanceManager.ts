import fs from "fs";
import path from "path";
import crypto from "crypto";
import type { Express, NextFunction, Request, Response } from "express";

import {
  PRE_PUBLISH_ANONYMIZED_IP,
  PRE_PUBLISH_ARCHIVE_RECORDS,
  PRE_PUBLISH_CLIENT_ID,
  PRE_PUBLISH_DEVICE_LABEL,
  PRE_PUBLISH_DISPLAY_NAME,
  getPrePublishArchiveSummary,
  isMatchingPrePublishRecord,
} from "../shared/prePublishArchive.js";

export type UserAccessMode = "active" | "block_conversions" | "block_site";
export type UserRoleTier = "standard" | "vip" | "restricted";
export type ConversionOrigin = "pre_publish" | "live";
export type BulkUserAction =
  | "activate"
  | "block_conversions"
  | "block_site"
  | "reset_quota"
  | "set_vip"
  | "set_standard";
export type ConversionStatus =
  | "started"
  | "processing"
  | "completed"
  | "paused"
  | "failed"
  | "blocked";
export type AnnouncementTone = "info" | "warning" | "danger";
export type GovernanceAction =
  | "convert"
  | "ocr"
  | "background_job"
  | "smart_compiler"
  | "docx_export";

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
  blockedIps: string[];
  updatedAt: number;
}

export interface DailyUsageCounter {
  date: string;
  conversions: number;
  pages: number;
}

export interface TrackedUserProfile {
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
  dailyUsage: Record<string, DailyUsageCounter>;
}

export interface ConversionTelemetryEvent {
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

export interface HistoricalClientItemInput {
  id: string;
  fileName: string;
  fileSize?: number;
  totalPages?: number;
  wordsCount?: number;
  charsCount?: number;
  durationMs?: number;
  extractionMethod?: string;
  operation?: string;
  status?: "completed" | "failed";
  errorMessage?: string;
  timestamp?: number;
}

export interface ClientIdentity {
  clientId: string;
  ip: string;
  userAgent: string;
  deviceLabel: string;
  fromExplicitHeader: boolean;
}

export interface EvaluatedClientPolicy {
  clientId: string;
  ip: string;
  deviceLabel: string;
  siteEnabled: boolean;
  conversionsEnabled: boolean;
  accessMode: UserAccessMode;
  role: UserRoleTier;
  blockMessage: string;
  siteBlockMessage: string;
  conversionBlockMessage: string;
  announcementBanner: AnnouncementBannerConfig;
  featureFlags: FeatureFlagsConfig;
  globalLimits: GlobalLimitsConfig;
  effectiveDailyPageLimit: number;
  effectiveDailyConversionLimit: number;
  effectiveMaxPagesPerFile: number;
  todayUsage: DailyUsageCounter;
  remainingDailyConversions: number | null;
  remainingDailyPages: number | null;
  matchedByIp: boolean;
}

export interface ActionAuthorizationResult {
  allowed: boolean;
  status: number;
  blockScope?: "site" | "conversions" | "feature" | "quota" | "limit";
  error?: string;
  policy: EvaluatedClientPolicy;
}

interface PersistedGovernanceState {
  version: 1;
  siteControls: SiteControlsConfig;
  users: Record<string, TrackedUserProfile>;
  conversionLogs: ConversionTelemetryEvent[];
  adminAuditLogs?: AdminAuditEntry[];
}

export const CLIENT_ID_COOKIE_NAME = "studio_client_id";
export const CLIENT_ID_HEADER_NAME = "x-client-id";
export const CLIENT_DEVICE_HEADER_NAME = "x-client-device";
const MAX_LOGS_COUNT = 1000;
const MAX_USERS_COUNT = 2000;
const MAX_AUDIT_LOGS_COUNT = 150;
const MAX_BLOCKED_IPS_COUNT = 200;

function sanitizeBlockedIpEntry(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const cleaned = normalizeIp(raw);
  if (cleaned === "unknown") return "";
  if (/^[0-9a-fA-F:./-]{3,64}$/.test(cleaned)) {
    return cleaned;
  }
  return "";
}

function getTodayDateKey(now: number = Date.now()): string {
  const d = new Date(now);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeIp(raw: string | undefined): string {
  if (!raw) return "unknown";
  let cleaned = raw.split(",")[0].trim();
  if (cleaned.startsWith("::ffff:")) {
    cleaned = cleaned.slice(7);
  }
  if (cleaned === "::1") return "127.0.0.1";
  return cleaned.slice(0, 64) || "unknown";
}

function deriveDeviceLabel(ua: string, headerDevice?: string): string {
  if (headerDevice && typeof headerDevice === "string") {
    try {
      const decoded = decodeURIComponent(headerDevice).trim();
      if (decoded.length >= 2) return decoded.slice(0, 80);
    } catch {
      const trimmed = headerDevice.trim();
      if (trimmed.length >= 2) return trimmed.slice(0, 80);
    }
  }

  const s = ua || "";
  if (!s) return "جهاز غير محدد";
  if (/curl|wget|node-fetch|undici|axios|python-requests|PostmanRuntime/i.test(s)) {
    return "أداة CLI / API";
  }

  let browser = "متصفح";
  if (/Edg\//i.test(s)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(s)) browser = "Opera";
  else if (/Chrome\//i.test(s) && !/Edg\//i.test(s)) browser = "Chrome";
  else if (/Firefox\//i.test(s)) browser = "Firefox";
  else if (/Safari\//i.test(s) && !/Chrome\//i.test(s)) browser = "Safari";

  let os = "";
  if (/iPhone|iPad|iPod/i.test(s)) os = "iOS";
  else if (/Android/i.test(s)) os = "Android";
  else if (/Windows/i.test(s)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(s)) os = "macOS";
  else if (/Linux/i.test(s)) os = "Linux";

  return os ? `${browser} · ${os}` : browser;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function sanitizeClientId(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim();
  if (/^[a-zA-Z0-9_-]{3,64}$/.test(cleaned)) {
    return cleaned;
  }
  return "";
}

function defaultSiteControls(): SiteControlsConfig {
  return {
    siteEnabled: true,
    siteDisabledMessage:
      "المنصة متوقفة مؤقتاً من قِبل الإدارة للصيانة والتحديث، يرجى المحاولة لاحقاً.",
    conversionsEnabled: true,
    conversionsPausedMessage:
      "تم إيقاف عمليات التحويل مؤقتاً من قِبل المشرف. يرجى المحاولة بعد قليل أو مراجعة الإدارة.",
    announcementBanner: {
      enabled: false,
      text: "",
      tone: "info",
    },
    featureFlags: {
      allowSmartCompiler: true,
      allowBackgroundJobs: true,
      allowDocxExport: true,
      allowOcrFallback: true,
    },
      globalLimits: {
        maxPagesPerConversion: 0,
        maxFileSizeMb: 0,
        dailyConversionQuotaPerUser: 0,
        dailyPageQuotaPerUser: 0,
      },
      blockedIps: [],
      updatedAt: Date.now(),
    };
  }

export interface GovernanceManagerOptions {
  seedPrePublishArchive?: boolean;
}

export class GovernanceManager {
  private readonly storageDir: string;
  private readonly filePath: string;
  private readonly enablePrePublishArchive: boolean;
  private state: PersistedGovernanceState;

  constructor(projectRoot: string, options?: GovernanceManagerOptions) {
    this.storageDir = path.join(projectRoot, ".jobs");
    fs.mkdirSync(this.storageDir, { recursive: true });
    this.filePath = path.join(this.storageDir, "governance.json");
    this.enablePrePublishArchive =
      typeof options?.seedPrePublishArchive === "boolean"
        ? options.seedPrePublishArchive
        : !process.env.VITEST;
    this.state = this.loadState();
    this.syncHistoricalJobsFromDisk(false);
    if (this.enablePrePublishArchive) {
      this.syncPrePublishArchive(false);
    }
  }

  private loadState(): PersistedGovernanceState {
    const fallback: PersistedGovernanceState = {
      version: 1,
      siteControls: defaultSiteControls(),
      users: {},
      conversionLogs: [],
      adminAuditLogs: [],
    };
    try {
      if (!fs.existsSync(this.filePath)) return fallback;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf-8"));
      const sc = parsed?.siteControls || {};
      const defaults = defaultSiteControls();
      const rawBlockedIps: unknown[] = Array.isArray(sc.blockedIps) ? sc.blockedIps : [];
      const blockedIps: string[] = Array.from(
        new Set(rawBlockedIps.map(sanitizeBlockedIpEntry).filter(Boolean))
      ).slice(0, MAX_BLOCKED_IPS_COUNT);

      return {
        version: 1,
        siteControls: {
          siteEnabled: sc.siteEnabled !== false,
          siteDisabledMessage:
            typeof sc.siteDisabledMessage === "string" && sc.siteDisabledMessage.trim()
              ? sc.siteDisabledMessage
              : defaults.siteDisabledMessage,
          conversionsEnabled: sc.conversionsEnabled !== false,
          conversionsPausedMessage:
            typeof sc.conversionsPausedMessage === "string" && sc.conversionsPausedMessage.trim()
              ? sc.conversionsPausedMessage
              : defaults.conversionsPausedMessage,
          announcementBanner: {
            enabled: Boolean(sc.announcementBanner?.enabled),
            text:
              typeof sc.announcementBanner?.text === "string"
                ? sc.announcementBanner.text
                : "",
            tone:
              sc.announcementBanner?.tone === "warning" ||
              sc.announcementBanner?.tone === "danger"
                ? sc.announcementBanner.tone
                : "info",
          },
          featureFlags: {
            allowSmartCompiler: sc.featureFlags?.allowSmartCompiler !== false,
            allowBackgroundJobs: sc.featureFlags?.allowBackgroundJobs !== false,
            allowDocxExport: sc.featureFlags?.allowDocxExport !== false,
            allowOcrFallback: sc.featureFlags?.allowOcrFallback !== false,
          },
          globalLimits: {
            maxPagesPerConversion: Math.max(
              0,
              Number(sc.globalLimits?.maxPagesPerConversion) || 0
            ),
            maxFileSizeMb: Math.max(0, Number(sc.globalLimits?.maxFileSizeMb) || 0),
            dailyConversionQuotaPerUser: Math.max(
              0,
              Number(sc.globalLimits?.dailyConversionQuotaPerUser) || 0
            ),
            dailyPageQuotaPerUser: Math.max(
              0,
              Number(sc.globalLimits?.dailyPageQuotaPerUser) || 0
            ),
          },
          blockedIps,
          updatedAt: Number(sc.updatedAt) || Date.now(),
        },
        users:
          parsed?.users && typeof parsed.users === "object"
            ? (parsed.users as Record<string, TrackedUserProfile>)
            : {},
        conversionLogs: Array.isArray(parsed?.conversionLogs)
          ? (parsed.conversionLogs as ConversionTelemetryEvent[]).slice(0, MAX_LOGS_COUNT)
          : [],
        adminAuditLogs: Array.isArray(parsed?.adminAuditLogs)
          ? (parsed.adminAuditLogs as AdminAuditEntry[]).slice(0, MAX_AUDIT_LOGS_COUNT)
          : [],
      };
    } catch {
      return fallback;
    }
  }

  private saveState(): void {
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), "utf-8");
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      try {
        fs.rmSync(tmpPath, { force: true });
      } catch {}
      throw err;
    }
  }

  public extractClientIdentity(req: Request): ClientIdentity {
    const forwarded =
      typeof req.headers["x-forwarded-for"] === "string"
        ? req.headers["x-forwarded-for"]
        : undefined;
    const ip = normalizeIp(forwarded || req.ip || req.socket?.remoteAddress);
    const ua = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : "";
    const cookies = parseCookies(req.headers.cookie);

    const headerId = sanitizeClientId(req.headers[CLIENT_ID_HEADER_NAME]);
    const cookieId = sanitizeClientId(cookies[CLIENT_ID_COOKIE_NAME]);
    const explicitId = headerId || cookieId;

    const clientId =
      explicitId ||
      `anon_${crypto
        .createHash("sha256")
        .update(`${ip}|${ua.slice(0, 120)}`)
        .digest("hex")
        .slice(0, 10)}`;

    const rawDeviceHeader =
      typeof req.headers[CLIENT_DEVICE_HEADER_NAME] === "string"
        ? req.headers[CLIENT_DEVICE_HEADER_NAME]
        : undefined;

    return {
      clientId,
      ip,
      userAgent: ua.slice(0, 240),
      deviceLabel: deriveDeviceLabel(ua, rawDeviceHeader),
      fromExplicitHeader: Boolean(headerId),
    };
  }

  private pruneOldDailyBuckets(user: TrackedUserProfile, now: number): void {
    const keys = Object.keys(user.dailyUsage || {}).sort();
    if (keys.length <= 36) return;
    const cutoff = getTodayDateKey(now - 35 * 24 * 60 * 60 * 1000);
    for (const k of keys) {
      if (k < cutoff) {
        delete user.dailyUsage[k];
      }
    }
  }

  public touchUser(identity: ClientIdentity, persist = true): TrackedUserProfile {
    const now = Date.now();
    let user = this.state.users[identity.clientId];
    let dirty = false;

    if (!user) {
      // Evict oldest inactive non-blocked user if capacity reached
      const userIds = Object.keys(this.state.users);
      if (userIds.length >= MAX_USERS_COUNT) {
        const candidates = userIds
          .map((id) => this.state.users[id])
          .filter((u) => u.accessMode === "active")
          .sort((a, b) => a.lastSeenAt - b.lastSeenAt);
        if (candidates[0]) {
          delete this.state.users[candidates[0].clientId];
        }
      }

      user = {
        clientId: identity.clientId,
        displayName: "",
        adminNote: "",
        firstSeenAt: now,
        lastSeenAt: now,
        lastIp: identity.ip,
        knownIps: identity.ip !== "unknown" ? [identity.ip] : [],
        userAgent: identity.userAgent,
        deviceLabel: identity.deviceLabel,
        accessMode: "active",
        customBlockMessage: "",
        customDailyPageLimit: 0,
        blockMatchingIpToo: false,
        totalConversions: 0,
        completedConversions: 0,
        failedConversions: 0,
        blockedAttempts: 0,
        totalPagesConverted: 0,
        lastFileName: "",
        lastActivityAt: now,
        dailyUsage: {},
      };
      this.state.users[identity.clientId] = user;
      dirty = true;
    } else {
      const seenGapMs = now - user.lastSeenAt;
      if (seenGapMs > 15_000) {
        user.lastSeenAt = now;
        dirty = true;
      }
      if (identity.ip !== "unknown" && identity.ip !== user.lastIp) {
        user.lastIp = identity.ip;
        if (!user.knownIps.includes(identity.ip)) {
          user.knownIps = [identity.ip, ...user.knownIps].slice(0, 10);
        }
        dirty = true;
      }
      if (identity.deviceLabel && identity.deviceLabel !== "جهاز غير محدد" && identity.deviceLabel !== user.deviceLabel) {
        user.deviceLabel = identity.deviceLabel;
        dirty = true;
      }
      if (identity.userAgent && identity.userAgent !== user.userAgent) {
        user.userAgent = identity.userAgent;
        dirty = true;
      }
    }

    if (dirty && persist) {
      this.saveState();
    }
    return user;
  }

  public evaluatePolicy(identity: ClientIdentity): EvaluatedClientPolicy {
    const user = this.state.users[identity.clientId];
    const sc = this.state.siteControls;
    const today = getTodayDateKey();
    const todayUsage: DailyUsageCounter = user?.dailyUsage?.[today] || {
      date: today,
      conversions: 0,
      pages: 0,
    };

    // Determine effective per-user rule (either direct clientId match or IP match if enabled)
    let effectiveRuleUser: TrackedUserProfile | undefined = user;
    let matchedByIp = false;

    if ((!effectiveRuleUser || effectiveRuleUser.accessMode === "active") && identity.ip !== "unknown") {
      for (const candidate of Object.values(this.state.users)) {
        if (candidate.clientId === identity.clientId) continue;
        if (candidate.accessMode === "active" || !candidate.blockMatchingIpToo) continue;
        const matchesIp =
          candidate.lastIp === identity.ip || candidate.knownIps.includes(identity.ip);
        if (matchesIp) {
          if (
            !effectiveRuleUser ||
            effectiveRuleUser.accessMode === "active" ||
            (candidate.accessMode === "block_site" &&
              effectiveRuleUser.accessMode !== "block_site")
          ) {
            effectiveRuleUser = candidate;
            matchedByIp = true;
          }
        }
      }
    }

    const userAccessMode: UserAccessMode = effectiveRuleUser?.accessMode || "active";
    const userRole: UserRoleTier = user?.role || "standard";
    const userCustomMsg = (effectiveRuleUser?.customBlockMessage || "").trim();

    const isIpBlockedGlobally =
      identity.ip !== "unknown" &&
      Array.isArray(sc.blockedIps) &&
      sc.blockedIps.includes(identity.ip);
    if (isIpBlockedGlobally) {
      matchedByIp = true;
    }

    const overrides = user?.featureOverrides || effectiveRuleUser?.featureOverrides || {};
    const effectiveFeatureFlags: FeatureFlagsConfig = {
      allowSmartCompiler:
        typeof overrides.allowSmartCompiler === "boolean"
          ? overrides.allowSmartCompiler
          : sc.featureFlags.allowSmartCompiler,
      allowBackgroundJobs:
        typeof overrides.allowBackgroundJobs === "boolean"
          ? overrides.allowBackgroundJobs
          : sc.featureFlags.allowBackgroundJobs,
      allowDocxExport:
        typeof overrides.allowDocxExport === "boolean"
          ? overrides.allowDocxExport
          : sc.featureFlags.allowDocxExport,
      allowOcrFallback:
        typeof overrides.allowOcrFallback === "boolean"
          ? overrides.allowOcrFallback
          : sc.featureFlags.allowOcrFallback,
    };

    const isVip = userRole === "vip";
    const customConvLimit = user?.customDailyConversionLimit || 0;
    const effectiveDailyConversionLimit =
      customConvLimit > 0
        ? customConvLimit
        : isVip
        ? 0
        : sc.globalLimits.dailyConversionQuotaPerUser || 0;

    const customPageLimit = user?.customDailyPageLimit || 0;
    const effectiveDailyPageLimit =
      customPageLimit > 0
        ? customPageLimit
        : isVip
        ? 0
        : sc.globalLimits.dailyPageQuotaPerUser || 0;

    const customMaxPages = user?.customMaxPagesPerFile || 0;
    const effectiveMaxPagesPerFile =
      customMaxPages > 0 ? customMaxPages : sc.globalLimits.maxPagesPerConversion || 0;

    const remainingDailyConversions =
      effectiveDailyConversionLimit > 0
        ? Math.max(0, effectiveDailyConversionLimit - todayUsage.conversions)
        : null;
    const remainingDailyPages =
      effectiveDailyPageLimit > 0
        ? Math.max(0, effectiveDailyPageLimit - todayUsage.pages)
        : null;

    const convQuotaExceeded =
      remainingDailyConversions !== null && remainingDailyConversions <= 0;
    const pageQuotaExceeded = remainingDailyPages !== null && remainingDailyPages <= 0;

    const isSiteDisabledGlobally = !sc.siteEnabled;
    const isUserSiteBlocked = userAccessMode === "block_site";
    const siteEnabled = !isSiteDisabledGlobally && !isUserSiteBlocked && !isIpBlockedGlobally;

    const isUserConversionBlocked = userAccessMode === "block_conversions";
    const conversionsPausedGlobally = !sc.conversionsEnabled;

    const conversionsEnabled =
      siteEnabled &&
      !isUserConversionBlocked &&
      !conversionsPausedGlobally &&
      !convQuotaExceeded &&
      !pageQuotaExceeded;

    let accessMode: UserAccessMode = "active";
    if (!siteEnabled) {
      accessMode = "block_site";
    } else if (!conversionsEnabled) {
      accessMode = "block_conversions";
    }

    let siteBlockMessage = "";
    if (isIpBlockedGlobally) {
      siteBlockMessage =
        "تم حظر عنوان الشبكة الخاص بك من الوصول إلى المنصة من قِبل الإدارة. يرجى التواصل مع المشرف.";
    } else if (isUserSiteBlocked) {
      siteBlockMessage =
        userCustomMsg || "تم تقييد وصولك إلى المنصة من قِبل المشرف. يرجى مراجعة الإدارة.";
    } else if (isSiteDisabledGlobally) {
      siteBlockMessage = sc.siteDisabledMessage;
    }

    let conversionBlockMessage = "";
    if (!siteEnabled) {
      conversionBlockMessage = siteBlockMessage;
    } else if (isUserConversionBlocked) {
      conversionBlockMessage =
        userCustomMsg || "تم إيقاف صلاحية التحويل لحسابك مؤقتاً من قِبل المشرف.";
    } else if (conversionsPausedGlobally) {
      conversionBlockMessage = sc.conversionsPausedMessage;
    } else if (convQuotaExceeded) {
      conversionBlockMessage = `لقد وصلت إلى الحد الأقصى المسموح به يومياً للتحويل (${effectiveDailyConversionLimit} عمليات تحويل في اليوم). يرجى المحاولة غداً أو التواصل مع المشرف.`;
    } else if (pageQuotaExceeded) {
      conversionBlockMessage = `لقد استنفدت الحد الأقصى المسموح به يومياً للصفحات (${effectiveDailyPageLimit} صفحة في اليوم). يرجى المحاولة غداً أو التواصل مع المشرف.`;
    }

    return {
      clientId: identity.clientId,
      ip: identity.ip,
      deviceLabel: identity.deviceLabel,
      siteEnabled,
      conversionsEnabled,
      accessMode,
      role: userRole,
      blockMessage: !siteEnabled ? siteBlockMessage : conversionBlockMessage,
      siteBlockMessage,
      conversionBlockMessage,
      announcementBanner: sc.announcementBanner,
      featureFlags: effectiveFeatureFlags,
      globalLimits: sc.globalLimits,
      effectiveDailyPageLimit,
      effectiveDailyConversionLimit,
      effectiveMaxPagesPerFile,
      todayUsage,
      remainingDailyConversions,
      remainingDailyPages,
      matchedByIp,
    };
  }

  public checkActionAllowed(
    identity: ClientIdentity,
    action: GovernanceAction,
    meta?: {
      fileSizeBytes?: number;
      pagesCount?: number;
      fileName?: string;
      operation?: string;
    }
  ): ActionAuthorizationResult {
    this.touchUser(identity, false);
    const policy = this.evaluatePolicy(identity);
    const sc = this.state.siteControls;

    const reject = (
      blockScope: NonNullable<ActionAuthorizationResult["blockScope"]>,
      error: string
    ): ActionAuthorizationResult => {
      this.recordConversionEvent({
        clientId: identity.clientId,
        ip: identity.ip,
        deviceLabel: identity.deviceLabel,
        fileName: meta?.fileName || "طلب مقيّد",
        fileSize: meta?.fileSizeBytes || 0,
        mimeType: "",
        operation: meta?.operation || action,
        status: "blocked",
        pagesCount: meta?.pagesCount || 0,
        wordsCount: 0,
        charsCount: 0,
        extractionMethod: "blocked_by_governance",
        durationMs: 0,
        blockReason: error,
        startedAt: Date.now(),
        completedAt: Date.now(),
      });
      return {
        allowed: false,
        status: 403,
        blockScope,
        error,
        policy,
      };
    };

    if (!policy.siteEnabled) {
      return reject("site", policy.siteBlockMessage);
    }

    if (action === "docx_export") {
      if (!policy.featureFlags.allowDocxExport) {
        return reject("feature", "تم تعطيل ميزة تصدير ملفات Word (.docx) مؤقتاً من قِبل المشرف.");
      }
      return { allowed: true, status: 200, policy };
    }

    if (action === "smart_compiler") {
      if (!policy.featureFlags.allowSmartCompiler) {
        return reject("feature", "تم تعطيل استوديو التجميع الذكي مؤقتاً من قِبل المشرف.");
      }
      if (!policy.conversionsEnabled && policy.accessMode === "block_conversions" && !sc.conversionsEnabled) {
        return reject("conversions", policy.conversionBlockMessage);
      }
      const user = this.state.users[identity.clientId];
      if (user?.accessMode === "block_conversions") {
        return reject("conversions", policy.conversionBlockMessage);
      }
      return { allowed: true, status: 200, policy };
    }

    // Conversion actions: "convert" | "ocr" | "background_job"
    if (!policy.conversionsEnabled) {
      const isQuota =
        (policy.remainingDailyConversions !== null && policy.remainingDailyConversions <= 0) ||
        (policy.remainingDailyPages !== null && policy.remainingDailyPages <= 0);
      return reject(isQuota ? "quota" : "conversions", policy.conversionBlockMessage);
    }

    if (action === "background_job" && !policy.featureFlags.allowBackgroundJobs) {
      return reject(
        "feature",
        "تم تعطيل المعالجة الخلفية على الخادم مؤقتاً من قِبل المشرف."
      );
    }

    if (action === "ocr" && !policy.featureFlags.allowOcrFallback) {
      return reject(
        "feature",
        "تم تعطيل التعرف البصري بالذكاء الاصطناعي (OCR) من قِبل المشرف؛ يُسمح حالياً بالملفات الرقمية المباشرة فقط."
      );
    }

    if (
      sc.globalLimits.maxFileSizeMb > 0 &&
      meta?.fileSizeBytes &&
      meta.fileSizeBytes > sc.globalLimits.maxFileSizeMb * 1024 * 1024
    ) {
      return reject(
        "limit",
        `يتجاوز حجم الملف الحد الأقصى المسموح به من الإدارة (${sc.globalLimits.maxFileSizeMb} ميجابايت).`
      );
    }

    if (
      policy.effectiveMaxPagesPerFile > 0 &&
      meta?.pagesCount &&
      meta.pagesCount > policy.effectiveMaxPagesPerFile
    ) {
      return reject(
        "limit",
        `يتجاوز عدد صفحات الملف الحد الأقصى المسموح به في المرة الواحدة (${policy.effectiveMaxPagesPerFile} صفحة).`
      );
    }

    return { allowed: true, status: 200, policy };
  }

  public recordConversionEvent(
    input: {
      id?: string;
      jobId?: string;
      historicalKey?: string;
      clientId: string;
      ip: string;
      deviceLabel: string;
      fileName: string;
      fileSize?: number;
      mimeType?: string;
      operation: string;
      status: ConversionStatus;
      pagesCount?: number;
      wordsCount?: number;
      charsCount?: number;
      extractionMethod?: string;
      durationMs?: number;
      errorMessage?: string;
      blockReason?: string;
      origin?: ConversionOrigin;
      startedAt?: number;
      completedAt?: number;
    },
    options?: { skipSave?: boolean; preserveTimestamps?: boolean }
  ): ConversionTelemetryEvent {
    const now = Date.now();
    const user = this.touchUser(
      {
        clientId: input.clientId,
        ip: normalizeIp(input.ip),
        userAgent: "",
        deviceLabel: input.deviceLabel || "جهاز غير محدد",
        fromExplicitHeader: true,
      },
      false
    );

    const safePages = Math.max(0, Math.round(Number(input.pagesCount) || 0));
    const safeWords = Math.max(0, Math.round(Number(input.wordsCount) || 0));
    const safeChars = Math.max(0, Math.round(Number(input.charsCount) || 0));
    const safeSize = Math.max(0, Math.round(Number(input.fileSize) || 0));
    const safeDuration = Math.max(0, Math.round(Number(input.durationMs) || 0));

    // Match existing log entry by id, jobId, or historicalKey to avoid duplication
    const existingIndex = this.state.conversionLogs.findIndex(
      (ev) =>
        (input.id && ev.id === input.id) ||
        (input.jobId && ev.jobId === input.jobId) ||
        (input.historicalKey && ev.historicalKey === input.historicalKey)
    );

    let event: ConversionTelemetryEvent;
    const previousStatus = existingIndex >= 0 ? this.state.conversionLogs[existingIndex].status : null;
    const previousPages = existingIndex >= 0 ? this.state.conversionLogs[existingIndex].pagesCount : 0;

    if (existingIndex >= 0) {
      const existing = this.state.conversionLogs[existingIndex];
      event = {
        ...existing,
        fileName: input.fileName || existing.fileName,
        fileSize: safeSize || existing.fileSize,
        mimeType: input.mimeType || existing.mimeType,
        operation: input.operation || existing.operation,
        status: input.status,
        pagesCount: safePages || existing.pagesCount,
        wordsCount: safeWords || existing.wordsCount,
        charsCount: safeChars || existing.charsCount,
        extractionMethod: input.extractionMethod || existing.extractionMethod,
        durationMs: safeDuration || existing.durationMs,
        errorMessage: input.errorMessage ?? existing.errorMessage,
        blockReason: input.blockReason ?? existing.blockReason,
        ...(input.historicalKey ? { historicalKey: input.historicalKey } : {}),
        ...(input.origin ? { origin: input.origin } : {}),
        completedAt:
          input.status === "completed" ||
          input.status === "failed" ||
          input.status === "paused" ||
          input.status === "blocked"
            ? input.completedAt || existing.completedAt || now
            : existing.completedAt,
      };
      this.state.conversionLogs[existingIndex] = event;
      this.state.conversionLogs.sort((a, b) => b.startedAt - a.startedAt);
    } else {
      const startedAt = input.startedAt && Number.isFinite(input.startedAt) ? input.startedAt : now;
      event = {
        id: input.id || `log_${startedAt}_${crypto.randomBytes(3).toString("hex")}`,
        ...(input.jobId ? { jobId: input.jobId } : {}),
        ...(input.historicalKey ? { historicalKey: input.historicalKey } : {}),
        origin: input.origin || "live",
        clientId: user.clientId,
        ip: normalizeIp(input.ip),
        deviceLabel: input.deviceLabel || user.deviceLabel,
        fileName: (input.fileName || "document").slice(0, 220),
        fileSize: safeSize,
        mimeType: (input.mimeType || "").slice(0, 100),
        operation: input.operation || "conversion",
        status: input.status,
        pagesCount: safePages,
        wordsCount: safeWords,
        charsCount: safeChars,
        extractionMethod: input.extractionMethod || "standard",
        durationMs: safeDuration,
        ...(input.errorMessage ? { errorMessage: input.errorMessage.slice(0, 500) } : {}),
        ...(input.blockReason ? { blockReason: input.blockReason.slice(0, 500) } : {}),
        startedAt,
        ...(input.completedAt ||
        input.status === "completed" ||
        input.status === "failed" ||
        input.status === "blocked"
          ? { completedAt: input.completedAt || startedAt }
          : {}),
      };

      this.state.conversionLogs.unshift(event);
      this.state.conversionLogs.sort((a, b) => b.startedAt - a.startedAt);
      if (this.state.conversionLogs.length > MAX_LOGS_COUNT) {
        this.state.conversionLogs.length = MAX_LOGS_COUNT;
      }
    }

    // Update user timestamps accurately (historical items don't falsely mark old devices as "online now")
    if (options?.preserveTimestamps) {
      user.firstSeenAt = Math.min(user.firstSeenAt, event.startedAt);
      user.lastSeenAt = Math.max(user.lastSeenAt, event.completedAt || event.startedAt);
      user.lastActivityAt = Math.max(user.lastActivityAt, event.completedAt || event.startedAt);
    } else {
      user.lastSeenAt = now;
      user.lastActivityAt = now;
    }

    if (event.fileName && event.status !== "blocked") {
      if (!options?.preserveTimestamps || !user.lastFileName) {
        user.lastFileName = event.fileName;
      }
    }

    const eventDateKey = getTodayDateKey(event.startedAt || now);
    if (!user.dailyUsage[eventDateKey]) {
      user.dailyUsage[eventDateKey] = { date: eventDateKey, conversions: 0, pages: 0 };
    }

    const isTerminalNewStart = !previousStatus;
    if (isTerminalNewStart && input.status !== "blocked") {
      user.totalConversions += 1;
      user.dailyUsage[eventDateKey].conversions += 1;
    } else if (!previousStatus && input.status === "blocked") {
      user.blockedAttempts += 1;
    }

    if (input.status === "completed" && previousStatus !== "completed") {
      user.completedConversions += 1;
      const pagesDelta = Math.max(0, event.pagesCount - previousPages);
      user.totalPagesConverted += pagesDelta || event.pagesCount;
      user.dailyUsage[eventDateKey].pages += pagesDelta || event.pagesCount;
    } else if (input.status === "failed" && previousStatus !== "failed") {
      user.failedConversions += 1;
    }

    this.pruneOldDailyBuckets(user, now);
    if (!options?.skipSave) {
      this.saveState();
    }
    return event;
  }

  public syncHistoricalJobsFromDisk(forceSave = true): {
    scannedJobs: number;
    importedJobs: number;
    updatedJobs: number;
  } {
    let scannedJobs = 0;
    let importedJobs = 0;
    let updatedJobs = 0;

    if (!fs.existsSync(this.storageDir)) {
      return { scannedJobs, importedJobs, updatedJobs };
    }

    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(this.storageDir, { withFileTypes: true });
    } catch {
      return { scannedJobs, importedJobs, updatedJobs };
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.startsWith("job_")) continue;
      scannedJobs += 1;
      const jobDir = path.join(this.storageDir, entry.name);
      const metaPath = path.join(jobDir, "meta.json");
      if (!fs.existsSync(metaPath)) continue;

      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as {
          id?: string;
          fileName?: string;
          fileSize?: number;
          mimeType?: string;
          status?: string;
          totalPages?: number;
          completedPages?: number;
          digitalPages?: number;
          ocrPages?: number;
          createdAt?: number;
          updatedAt?: number;
          errorMessage?: string;
          clientId?: string;
          clientIp?: string;
          clientDevice?: string;
        };

        const jobId = meta.id || entry.name;
        const resultPath = path.join(jobDir, "result.json");
        let wordsCount = 0;
        let charsCount = 0;
        let durationMs = 0;
        let resultTotalPages = 0;

        if (fs.existsSync(resultPath)) {
          try {
            const resObj = JSON.parse(fs.readFileSync(resultPath, "utf-8")) as {
              plainText?: string;
              markdown?: string;
              totalPages?: number;
              conversionDurationMs?: number;
            };
            const textForWords = (resObj.plainText || resObj.markdown || "").trim();
            wordsCount = textForWords ? textForWords.split(/\s+/).length : 0;
            charsCount = (resObj.markdown || resObj.plainText || "").length;
            durationMs = Number(resObj.conversionDurationMs) || 0;
            resultTotalPages = Number(resObj.totalPages) || 0;
          } catch {}
        }

        const rawStatus = meta.status || "queued";
        const status: ConversionStatus =
          rawStatus === "completed"
            ? "completed"
            : rawStatus === "failed"
            ? "failed"
            : rawStatus === "paused"
            ? "paused"
            : "processing";

        const extractionMethod =
          (meta.ocrPages || 0) === 0 && (meta.digitalPages || 0) > 0
            ? "direct_digital_extraction"
            : (meta.digitalPages || 0) > 0 && (meta.ocrPages || 0) > 0
            ? "hybrid_digital_ocr"
            : "ocr_batches";

        const startedAt = Number(meta.createdAt) || fs.statSync(metaPath).birthtimeMs || Date.now();
        const completedAt = Number(meta.updatedAt) || startedAt;
        if (!durationMs && completedAt > startedAt) {
          durationMs = completedAt - startedAt;
        }

        const targetClientId =
          sanitizeClientId(meta.clientId) || "legacy_server_jobs";

        if (!this.state.users[targetClientId]) {
          this.touchUser(
            {
              clientId: targetClientId,
              ip: meta.clientIp || "unknown",
              userAgent: "",
              deviceLabel:
                meta.clientDevice ||
                (targetClientId === "legacy_server_jobs" ? "مهام الخادم السابقة" : "جهاز سابق"),
              fromExplicitHeader: true,
            },
            false
          );
          if (targetClientId === "legacy_server_jobs" && this.state.users[targetClientId]) {
            this.state.users[targetClientId].displayName = "مهام الخادم السابقة";
          }
        }

        const existing = this.state.conversionLogs.find((ev) => ev.jobId === jobId);
        const pagesCount =
          resultTotalPages || Number(meta.totalPages) || Number(meta.completedPages) || 0;

        if (!existing) {
          this.recordConversionEvent(
            {
              jobId,
              clientId: targetClientId,
              ip: meta.clientIp || "unknown",
              deviceLabel: meta.clientDevice || "مهام الخادم",
              fileName: meta.fileName || jobId,
              fileSize: Number(meta.fileSize) || 0,
              mimeType: meta.mimeType || "application/pdf",
              operation: "background-job",
              status,
              pagesCount,
              wordsCount,
              charsCount,
              extractionMethod,
              durationMs,
              errorMessage: meta.errorMessage,
              startedAt,
              completedAt:
                status === "completed" || status === "failed" || status === "paused"
                  ? completedAt
                  : undefined,
            },
            { skipSave: true, preserveTimestamps: true }
          );
          importedJobs += 1;
        } else if (
          existing.status !== status ||
          (pagesCount > 0 && existing.pagesCount !== pagesCount) ||
          (wordsCount > 0 && existing.wordsCount === 0)
        ) {
          this.recordConversionEvent(
            {
              id: existing.id,
              jobId,
              clientId: existing.clientId,
              ip: existing.ip,
              deviceLabel: existing.deviceLabel,
              fileName: meta.fileName || existing.fileName,
              fileSize: Number(meta.fileSize) || existing.fileSize,
              mimeType: meta.mimeType || existing.mimeType,
              operation: "background-job",
              status,
              pagesCount: pagesCount || existing.pagesCount,
              wordsCount: wordsCount || existing.wordsCount,
              charsCount: charsCount || existing.charsCount,
              extractionMethod,
              durationMs: durationMs || existing.durationMs,
              errorMessage: meta.errorMessage,
              startedAt: existing.startedAt,
              completedAt,
            },
            { skipSave: true, preserveTimestamps: true }
          );
          updatedJobs += 1;
        }
      } catch {
        // Ignore single malformed legacy directory
      }
    }

    if (importedJobs > 0 || updatedJobs > 0) {
      this.reconcileAllUserCounters();
      if (forceSave) {
        this.saveState();
      } else {
        this.saveState();
      }
    } else if (forceSave) {
      this.reconcileAllUserCounters();
      this.saveState();
    }

    return { scannedJobs, importedJobs, updatedJobs };
  }

  public importHistoricalClientItems(
    identity: ClientIdentity,
    items: HistoricalClientItemInput[]
  ): { importedCount: number; skippedCount: number } {
    if (!Array.isArray(items) || items.length === 0) {
      return { importedCount: 0, skippedCount: 0 };
    }

    this.touchUser(identity, false);
    let importedCount = 0;
    let skippedCount = 0;

    for (const raw of items.slice(0, 300)) {
      if (!raw || typeof raw.fileName !== "string" || !raw.fileName.trim()) {
        skippedCount += 1;
        continue;
      }

      const cleanHistId = String(raw.id || `${raw.fileName}_${raw.timestamp || 0}`)
        .replace(/[^a-zA-Z0-9_-]/g, "_")
        .slice(0, 90);
      const historicalKey = `hist_${identity.clientId}_${cleanHistId}`;
      const ts =
        typeof raw.timestamp === "number" && Number.isFinite(raw.timestamp) && raw.timestamp > 0
          ? raw.timestamp
          : Date.now();
      const fileName = raw.fileName.trim().slice(0, 220);

      // Deduplicate against already imported historicalKey OR matching recent real-time log
      const alreadyExists = this.state.conversionLogs.some(
        (ev) =>
          ev.historicalKey === historicalKey ||
          (ev.clientId === identity.clientId &&
            ev.fileName === fileName &&
            ev.status !== "blocked" &&
            Math.abs(ev.startedAt - ts) < 120_000)
      );

      if (alreadyExists) {
        skippedCount += 1;
        continue;
      }

      this.recordConversionEvent(
        {
          historicalKey,
          clientId: identity.clientId,
          ip: identity.ip,
          deviceLabel: identity.deviceLabel,
          fileName,
          fileSize: Math.max(0, Number(raw.fileSize) || 0),
          mimeType: fileName.toLowerCase().endsWith(".docx")
            ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            : "application/pdf",
          operation: raw.operation || "historical-browser-import",
          status: raw.status === "failed" ? "failed" : "completed",
          pagesCount: Math.max(1, Math.round(Number(raw.totalPages) || 1)),
          wordsCount: Math.max(0, Math.round(Number(raw.wordsCount) || 0)),
          charsCount: Math.max(0, Math.round(Number(raw.charsCount) || 0)),
          extractionMethod: raw.extractionMethod || "client_historical",
          durationMs: Math.max(0, Math.round(Number(raw.durationMs) || 0)),
          errorMessage: raw.errorMessage,
          startedAt: ts,
          completedAt: ts + Math.max(0, Number(raw.durationMs) || 0),
        },
        { skipSave: true, preserveTimestamps: true }
      );
      importedCount += 1;
    }

    if (importedCount > 0) {
      this.reconcileAllUserCounters();
      this.saveState();
    }

    return { importedCount, skippedCount };
  }

  public reconcileAllUserCounters(): void {
    for (const user of Object.values(this.state.users)) {
      user.totalConversions = 0;
      user.completedConversions = 0;
      user.failedConversions = 0;
      user.blockedAttempts = 0;
      user.totalPagesConverted = 0;
      user.dailyUsage = {};
    }

    const sortedAsc = [...this.state.conversionLogs].sort(
      (a, b) => a.startedAt - b.startedAt
    );

    for (const ev of sortedAsc) {
      const user = this.state.users[ev.clientId];
      if (!user) continue;

      const dateKey = getTodayDateKey(ev.startedAt || Date.now());
      if (!user.dailyUsage[dateKey]) {
        user.dailyUsage[dateKey] = { date: dateKey, conversions: 0, pages: 0 };
      }

      if (ev.status === "blocked") {
        user.blockedAttempts += 1;
      } else {
        user.totalConversions += 1;
        user.dailyUsage[dateKey].conversions += 1;
      }

      if (ev.status === "completed") {
        user.completedConversions += 1;
        const pages = Math.max(0, ev.pagesCount || 0);
        user.totalPagesConverted += pages;
        user.dailyUsage[dateKey].pages += pages;
      } else if (ev.status === "failed") {
        user.failedConversions += 1;
      }

      if (ev.fileName && ev.status !== "blocked") {
        user.lastFileName = ev.fileName;
      }
      user.firstSeenAt = Math.min(user.firstSeenAt, ev.startedAt);
      user.lastActivityAt = Math.max(user.lastActivityAt, ev.completedAt || ev.startedAt);
    }

    const now = Date.now();
    for (const user of Object.values(this.state.users)) {
      this.pruneOldDailyBuckets(user, now);
    }
  }

  public syncPrePublishArchive(forceSave = true): {
    importedCount: number;
    taggedCount: number;
    totalBaselineCount: number;
  } {
    let importedCount = 0;
    let taggedCount = 0;

    // 1. Tag any existing local logs that match pre-publish baseline records without duplicating
    for (const ev of this.state.conversionLogs) {
      if (ev.origin === "pre_publish") continue;
      const matchesBaseline = PRE_PUBLISH_ARCHIVE_RECORDS.some((rec) =>
        isMatchingPrePublishRecord(ev, rec)
      );
      if (matchesBaseline) {
        ev.origin = "pre_publish";
        taggedCount += 1;
      }
    }

    // 2. Import any missing pre-publish baseline records cleanly under the archive profile
    for (const rec of PRE_PUBLISH_ARCHIVE_RECORDS) {
      const alreadyPresent = this.state.conversionLogs.some((ev) =>
        isMatchingPrePublishRecord(ev, rec)
      );
      if (alreadyPresent) continue;

      if (!this.state.users[PRE_PUBLISH_CLIENT_ID]) {
        this.touchUser(
          {
            clientId: PRE_PUBLISH_CLIENT_ID,
            ip: PRE_PUBLISH_ANONYMIZED_IP,
            userAgent: "",
            deviceLabel: PRE_PUBLISH_DEVICE_LABEL,
            fromExplicitHeader: true,
          },
          false
        );
        if (this.state.users[PRE_PUBLISH_CLIENT_ID]) {
          this.state.users[PRE_PUBLISH_CLIENT_ID].displayName = PRE_PUBLISH_DISPLAY_NAME;
          this.state.users[PRE_PUBLISH_CLIENT_ID].adminNote =
            "مستندات محولة على المنصة قبل النشر السحابي (مُدمجة تلقائياً للإحصائيات الدقيقة).";
        }
      }

      this.recordConversionEvent(
        {
          historicalKey: rec.historicalKey,
          origin: "pre_publish",
          clientId: PRE_PUBLISH_CLIENT_ID,
          ip: PRE_PUBLISH_ANONYMIZED_IP,
          deviceLabel: PRE_PUBLISH_DEVICE_LABEL,
          fileName: rec.fileName,
          fileSize: rec.fileSize,
          mimeType: rec.mimeType,
          operation: rec.operation,
          status: rec.status,
          pagesCount: rec.pagesCount,
          wordsCount: rec.wordsCount,
          charsCount: rec.charsCount,
          extractionMethod: rec.extractionMethod,
          durationMs: rec.durationMs,
          startedAt: rec.startedAt,
          completedAt: rec.completedAt,
        },
        { skipSave: true, preserveTimestamps: true }
      );
      importedCount += 1;
    }

    if (importedCount > 0 || taggedCount > 0) {
      this.reconcileAllUserCounters();
      this.saveState();
    } else if (forceSave) {
      this.reconcileAllUserCounters();
      this.saveState();
    }

    return {
      importedCount,
      taggedCount,
      totalBaselineCount: PRE_PUBLISH_ARCHIVE_RECORDS.length,
    };
  }

  public recordAdminAudit(
    action: string,
    target: string,
    summary: string,
    actorIp = "admin"
  ): AdminAuditEntry {
    const entry: AdminAuditEntry = {
      id: `aud_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      timestamp: Date.now(),
      action: String(action || "admin_action").slice(0, 64),
      target: String(target || "system").slice(0, 120),
      summary: String(summary || "").slice(0, 320),
      actorIp: normalizeIp(actorIp),
    };
    if (!Array.isArray(this.state.adminAuditLogs)) {
      this.state.adminAuditLogs = [];
    }
    this.state.adminAuditLogs.unshift(entry);
    if (this.state.adminAuditLogs.length > MAX_AUDIT_LOGS_COUNT) {
      this.state.adminAuditLogs.length = MAX_AUDIT_LOGS_COUNT;
    }
    this.saveState();
    return entry;
  }

  public clearAdminAuditLogs(): number {
    const count = Array.isArray(this.state.adminAuditLogs)
      ? this.state.adminAuditLogs.length
      : 0;
    this.state.adminAuditLogs = [];
    this.saveState();
    return count;
  }

  public getSiteControls(): SiteControlsConfig {
    return this.state.siteControls;
  }

  public updateSiteControls(partial: {
    siteEnabled?: boolean;
    siteDisabledMessage?: string;
    conversionsEnabled?: boolean;
    conversionsPausedMessage?: string;
    announcementBanner?: Partial<AnnouncementBannerConfig>;
    featureFlags?: Partial<FeatureFlagsConfig>;
    globalLimits?: Partial<GlobalLimitsConfig>;
    blockedIps?: string[];
  }): SiteControlsConfig {
    const cur = this.state.siteControls;
    const nextBlockedIps = Array.isArray(partial.blockedIps)
      ? Array.from(
          new Set(partial.blockedIps.map(sanitizeBlockedIpEntry).filter(Boolean))
        ).slice(0, MAX_BLOCKED_IPS_COUNT)
      : cur.blockedIps || [];

    const next: SiteControlsConfig = {
      siteEnabled:
        typeof partial.siteEnabled === "boolean" ? partial.siteEnabled : cur.siteEnabled,
      siteDisabledMessage:
        typeof partial.siteDisabledMessage === "string"
          ? partial.siteDisabledMessage.trim() || defaultSiteControls().siteDisabledMessage
          : cur.siteDisabledMessage,
      conversionsEnabled:
        typeof partial.conversionsEnabled === "boolean"
          ? partial.conversionsEnabled
          : cur.conversionsEnabled,
      conversionsPausedMessage:
        typeof partial.conversionsPausedMessage === "string"
          ? partial.conversionsPausedMessage.trim() ||
            defaultSiteControls().conversionsPausedMessage
          : cur.conversionsPausedMessage,
      announcementBanner: {
        enabled:
          typeof partial.announcementBanner?.enabled === "boolean"
            ? partial.announcementBanner.enabled
            : cur.announcementBanner.enabled,
        text:
          typeof partial.announcementBanner?.text === "string"
            ? partial.announcementBanner.text.trim()
            : cur.announcementBanner.text,
        tone:
          partial.announcementBanner?.tone === "warning" ||
          partial.announcementBanner?.tone === "danger" ||
          partial.announcementBanner?.tone === "info"
            ? partial.announcementBanner.tone
            : cur.announcementBanner.tone,
      },
      featureFlags: {
        allowSmartCompiler:
          typeof partial.featureFlags?.allowSmartCompiler === "boolean"
            ? partial.featureFlags.allowSmartCompiler
            : cur.featureFlags.allowSmartCompiler,
        allowBackgroundJobs:
          typeof partial.featureFlags?.allowBackgroundJobs === "boolean"
            ? partial.featureFlags.allowBackgroundJobs
            : cur.featureFlags.allowBackgroundJobs,
        allowDocxExport:
          typeof partial.featureFlags?.allowDocxExport === "boolean"
            ? partial.featureFlags.allowDocxExport
            : cur.featureFlags.allowDocxExport,
        allowOcrFallback:
          typeof partial.featureFlags?.allowOcrFallback === "boolean"
            ? partial.featureFlags.allowOcrFallback
            : cur.featureFlags.allowOcrFallback,
      },
      globalLimits: {
        maxPagesPerConversion:
          partial.globalLimits?.maxPagesPerConversion !== undefined
            ? Math.max(0, Math.round(Number(partial.globalLimits.maxPagesPerConversion) || 0))
            : cur.globalLimits.maxPagesPerConversion,
        maxFileSizeMb:
          partial.globalLimits?.maxFileSizeMb !== undefined
            ? Math.max(0, Math.round(Number(partial.globalLimits.maxFileSizeMb) || 0))
            : cur.globalLimits.maxFileSizeMb,
        dailyConversionQuotaPerUser:
          partial.globalLimits?.dailyConversionQuotaPerUser !== undefined
            ? Math.max(
                0,
                Math.round(Number(partial.globalLimits.dailyConversionQuotaPerUser) || 0)
              )
            : cur.globalLimits.dailyConversionQuotaPerUser,
        dailyPageQuotaPerUser:
          partial.globalLimits?.dailyPageQuotaPerUser !== undefined
            ? Math.max(0, Math.round(Number(partial.globalLimits.dailyPageQuotaPerUser) || 0))
            : cur.globalLimits.dailyPageQuotaPerUser,
      },
      blockedIps: nextBlockedIps,
      updatedAt: Date.now(),
    };

    this.state.siteControls = next;
    this.saveState();
    return next;
  }

  public updateUserControls(
    clientId: string,
    patch: {
      displayName?: string;
      adminNote?: string;
      role?: UserRoleTier;
      accessMode?: UserAccessMode;
      customBlockMessage?: string;
      customDailyPageLimit?: number;
      customDailyConversionLimit?: number;
      customMaxPagesPerFile?: number;
      featureOverrides?: Record<string, boolean | null | undefined>;
      blockMatchingIpToo?: boolean;
      resetTodayQuota?: boolean;
    }
  ): TrackedUserProfile | null {
    const cleanId = sanitizeClientId(clientId);
    if (!cleanId || !this.state.users[cleanId]) return null;
    const user = this.state.users[cleanId];

    if (typeof patch.displayName === "string") {
      user.displayName = patch.displayName.trim().slice(0, 80);
    }
    if (typeof patch.adminNote === "string") {
      user.adminNote = patch.adminNote.trim().slice(0, 300);
    }
    if (
      patch.role === "standard" ||
      patch.role === "vip" ||
      patch.role === "restricted"
    ) {
      user.role = patch.role;
    }
    if (
      patch.accessMode === "active" ||
      patch.accessMode === "block_conversions" ||
      patch.accessMode === "block_site"
    ) {
      user.accessMode = patch.accessMode;
    }
    if (typeof patch.customBlockMessage === "string") {
      user.customBlockMessage = patch.customBlockMessage.trim().slice(0, 400);
    }
    if (patch.customDailyPageLimit !== undefined) {
      user.customDailyPageLimit = Math.max(
        0,
        Math.round(Number(patch.customDailyPageLimit) || 0)
      );
    }
    if (patch.customDailyConversionLimit !== undefined) {
      user.customDailyConversionLimit = Math.max(
        0,
        Math.round(Number(patch.customDailyConversionLimit) || 0)
      );
    }
    if (patch.customMaxPagesPerFile !== undefined) {
      user.customMaxPagesPerFile = Math.max(
        0,
        Math.round(Number(patch.customMaxPagesPerFile) || 0)
      );
    }
    if (patch.featureOverrides && typeof patch.featureOverrides === "object") {
      const nextOverrides: UserFeatureOverrides = { ...(user.featureOverrides || {}) };
      const allowedKeys: Array<keyof FeatureFlagsConfig> = [
        "allowSmartCompiler",
        "allowBackgroundJobs",
        "allowDocxExport",
        "allowOcrFallback",
      ];
      for (const k of allowedKeys) {
        if (!(k in patch.featureOverrides)) continue;
        const val = patch.featureOverrides[k];
        if (typeof val === "boolean") {
          nextOverrides[k] = val;
        } else if (val === null) {
          delete nextOverrides[k];
        }
      }
      user.featureOverrides =
        Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined;
    }
    if (typeof patch.blockMatchingIpToo === "boolean") {
      user.blockMatchingIpToo = patch.blockMatchingIpToo;
    }
    if (patch.resetTodayQuota) {
      const today = getTodayDateKey();
      user.dailyUsage[today] = { date: today, conversions: 0, pages: 0 };
    }

    this.saveState();
    return user;
  }

  public bulkUpdateUsers(
    clientIds: string[],
    action: BulkUserAction
  ): { updatedCount: number; updatedIds: string[] } {
    if (!Array.isArray(clientIds) || clientIds.length === 0) {
      return { updatedCount: 0, updatedIds: [] };
    }
    const today = getTodayDateKey();
    const updatedIds: string[] = [];

    for (const rawId of clientIds.slice(0, 200)) {
      const cleanId = sanitizeClientId(rawId);
      if (!cleanId || !this.state.users[cleanId]) continue;
      const user = this.state.users[cleanId];

      switch (action) {
        case "activate":
          user.accessMode = "active";
          break;
        case "block_conversions":
          user.accessMode = "block_conversions";
          break;
        case "block_site":
          user.accessMode = "block_site";
          break;
        case "reset_quota":
          user.dailyUsage[today] = { date: today, conversions: 0, pages: 0 };
          break;
        case "set_vip":
          user.role = "vip";
          break;
        case "set_standard":
          user.role = "standard";
          break;
        default:
          continue;
      }
      updatedIds.push(cleanId);
    }

    if (updatedIds.length > 0) {
      this.saveState();
    }
    return { updatedCount: updatedIds.length, updatedIds };
  }

  public importAdminBackupLogs(
    items: Array<Record<string, unknown>>
  ): { importedCount: number; skippedCount: number } {
    if (!Array.isArray(items) || items.length === 0) {
      return { importedCount: 0, skippedCount: 0 };
    }

    let importedCount = 0;
    let skippedCount = 0;

    for (const raw of items.slice(0, 500)) {
      if (!raw || typeof raw !== "object") {
        skippedCount += 1;
        continue;
      }
      const fileName =
        typeof raw.fileName === "string" ? raw.fileName.trim().slice(0, 220) : "";
      if (!fileName) {
        skippedCount += 1;
        continue;
      }

      const startedAt =
        typeof raw.startedAt === "number" && Number.isFinite(raw.startedAt) && raw.startedAt > 0
          ? raw.startedAt
          : typeof raw.timestamp === "number" && Number.isFinite(raw.timestamp) && raw.timestamp > 0
          ? raw.timestamp
          : Date.now();
      const pagesCount = Math.max(
        0,
        Math.round(Number(raw.pagesCount ?? raw.totalPages) || 0)
      );
      const historicalKeyRaw =
        typeof raw.historicalKey === "string" && raw.historicalKey.trim()
          ? raw.historicalKey.trim().slice(0, 120)
          : `admin_imp_${crypto
              .createHash("sha256")
              .update(`${fileName}|${pagesCount}|${startedAt}`)
              .digest("hex")
              .slice(0, 16)}`;

      const duplicate = this.state.conversionLogs.some(
        (ev) =>
          ev.historicalKey === historicalKeyRaw ||
          (ev.fileName === fileName &&
            ev.pagesCount === pagesCount &&
            Math.abs(ev.startedAt - startedAt) < 120_000)
      );
      if (duplicate) {
        skippedCount += 1;
        continue;
      }

      const rawClientId = sanitizeClientId(raw.clientId) || PRE_PUBLISH_CLIENT_ID;
      if (!this.state.users[rawClientId]) {
        this.touchUser(
          {
            clientId: rawClientId,
            ip: PRE_PUBLISH_ANONYMIZED_IP,
            userAgent: "",
            deviceLabel:
              typeof raw.deviceLabel === "string" && raw.deviceLabel.trim()
                ? raw.deviceLabel.trim().slice(0, 80)
                : PRE_PUBLISH_DEVICE_LABEL,
            fromExplicitHeader: true,
          },
          false
        );
        if (rawClientId === PRE_PUBLISH_CLIENT_ID && this.state.users[rawClientId]) {
          this.state.users[rawClientId].displayName = PRE_PUBLISH_DISPLAY_NAME;
        }
      }

      const origin: ConversionOrigin =
        raw.origin === "live" ? "live" : "pre_publish";
      const statusRaw = String(raw.status || "completed");
      const status: ConversionStatus =
        statusRaw === "failed"
          ? "failed"
          : statusRaw === "blocked"
          ? "blocked"
          : statusRaw === "paused"
          ? "paused"
          : "completed";
      const durationMs = Math.max(0, Math.round(Number(raw.durationMs) || 0));

      this.recordConversionEvent(
        {
          historicalKey: historicalKeyRaw,
          origin,
          clientId: rawClientId,
          ip:
            typeof raw.ip === "string" && raw.ip.trim()
              ? normalizeIp(raw.ip)
              : PRE_PUBLISH_ANONYMIZED_IP,
          deviceLabel:
            typeof raw.deviceLabel === "string" && raw.deviceLabel.trim()
              ? raw.deviceLabel.trim().slice(0, 80)
              : PRE_PUBLISH_DEVICE_LABEL,
          fileName,
          fileSize: Math.max(0, Math.round(Number(raw.fileSize) || 0)),
          mimeType:
            typeof raw.mimeType === "string" && raw.mimeType.trim()
              ? raw.mimeType.trim().slice(0, 100)
              : "application/pdf",
          operation:
            typeof raw.operation === "string" && raw.operation.trim()
              ? raw.operation.trim().slice(0, 80)
              : "admin-backup-import",
          status,
          pagesCount,
          wordsCount: Math.max(0, Math.round(Number(raw.wordsCount) || 0)),
          charsCount: Math.max(0, Math.round(Number(raw.charsCount) || 0)),
          extractionMethod:
            typeof raw.extractionMethod === "string" && raw.extractionMethod.trim()
              ? raw.extractionMethod.trim().slice(0, 80)
              : "client_historical",
          durationMs,
          errorMessage:
            typeof raw.errorMessage === "string" ? raw.errorMessage.slice(0, 400) : undefined,
          startedAt,
          completedAt:
            typeof raw.completedAt === "number" && Number.isFinite(raw.completedAt)
              ? raw.completedAt
              : startedAt + durationMs,
        },
        { skipSave: true, preserveTimestamps: true }
      );
      importedCount += 1;
    }

    if (importedCount > 0) {
      this.reconcileAllUserCounters();
      this.saveState();
    }

    return { importedCount, skippedCount };
  }

  public deleteUser(clientId: string, includeLogs = false): boolean {
    const cleanId = sanitizeClientId(clientId);
    if (!cleanId || !this.state.users[cleanId]) return false;
    delete this.state.users[cleanId];
    if (includeLogs) {
      this.state.conversionLogs = this.state.conversionLogs.filter(
        (ev) => ev.clientId !== cleanId
      );
    }
    this.saveState();
    return true;
  }

  public clearLogs(clientId?: string): number {
    const before = this.state.conversionLogs.length;
    if (clientId) {
      const cleanId = sanitizeClientId(clientId);
      this.state.conversionLogs = this.state.conversionLogs.filter(
        (ev) => ev.clientId !== cleanId
      );
    } else {
      this.state.conversionLogs = [];
    }
    this.saveState();
    return Math.max(0, before - this.state.conversionLogs.length);
  }

  public getSystemHealth(): SystemHealthSnapshot {
    const mem = process.memoryUsage();
    let storageBytes = 0;
    let jobsFolderCount = 0;

    try {
      if (fs.existsSync(this.filePath)) {
        storageBytes += fs.statSync(this.filePath).size;
      }
      if (fs.existsSync(this.storageDir)) {
        const entries = fs.readdirSync(this.storageDir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory() && entry.name.startsWith("job_")) {
            jobsFolderCount += 1;
          }
        }
      }
    } catch {
      // Non-fatal telemetry read
    }

    const baseline = getPrePublishArchiveSummary();
    return {
      uptimeSeconds: Math.floor(process.uptime()),
      memoryRssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      memoryHeapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
      nodeVersion: process.version,
      storageBytes,
      jobsFolderCount,
      serverTimestamp: Date.now(),
      prePublishBaselineCount: baseline.totalFiles,
      prePublishBaselinePages: baseline.totalPages,
    };
  }

  public getAdminOverview() {
    const today = getTodayDateKey();
    const users = Object.values(this.state.users).sort(
      (a, b) => b.lastSeenAt - a.lastSeenAt
    );
    const logs = this.state.conversionLogs;
    const activeThreshold = Date.now() - 5 * 60 * 1000;

    let totalPagesToday = 0;
    let totalConversionsToday = 0;
    for (const u of users) {
      const bucket = u.dailyUsage?.[today];
      if (bucket) {
        totalPagesToday += bucket.pages || 0;
        totalConversionsToday += bucket.conversions || 0;
      }
    }

    const completedLogs = logs.filter((l) => l.status === "completed");
    const prePublishCompleted = completedLogs.filter((l) => l.origin === "pre_publish");
    const liveCompleted = completedLogs.filter((l) => l.origin !== "pre_publish");

    const totalPagesConverted = completedLogs.reduce((sum, l) => sum + (l.pagesCount || 0), 0);
    const totalWordsConverted = completedLogs.reduce((sum, l) => sum + (l.wordsCount || 0), 0);
    const totalCharsConverted = completedLogs.reduce((sum, l) => sum + (l.charsCount || 0), 0);
    const totalBytesProcessed = logs
      .filter((l) => l.status !== "blocked")
      .reduce((sum, l) => sum + (l.fileSize || 0), 0);
    const durationLogs = completedLogs.filter((l) => (l.durationMs || 0) > 0);
    const totalDurationMs = durationLogs.reduce((sum, l) => sum + (l.durationMs || 0), 0);
    const avgDurationMs =
      durationLogs.length > 0 ? Math.round(totalDurationMs / durationLogs.length) : 0;

    return {
      siteControls: this.state.siteControls,
      summary: {
        totalUsers: users.length,
        onlineRecentlyCount: users.filter((u) => u.lastSeenAt >= activeThreshold).length,
        blockedUsersCount: users.filter((u) => u.accessMode !== "active").length,
        totalConversions: logs.filter((l) => l.status !== "blocked").length,
        completedConversions: completedLogs.length,
        failedConversions: logs.filter((l) => l.status === "failed").length,
        blockedAttempts: logs.filter((l) => l.status === "blocked").length,
        totalPagesConverted,
        todayConversions: totalConversionsToday,
        todayPages: totalPagesToday,
        prePublishConversions: prePublishCompleted.length,
        prePublishPages: prePublishCompleted.reduce((sum, l) => sum + (l.pagesCount || 0), 0),
        prePublishWords: prePublishCompleted.reduce((sum, l) => sum + (l.wordsCount || 0), 0),
        liveConversions: liveCompleted.length,
        livePages: liveCompleted.reduce((sum, l) => sum + (l.pagesCount || 0), 0),
        totalWordsConverted,
        totalCharsConverted,
        totalBytesProcessed,
        totalDurationMs,
        avgDurationMs,
        blockedIpsCount: (this.state.siteControls.blockedIps || []).length,
      },
      users: users.map((u) => ({
        ...u,
        role: u.role || "standard",
        todayConversions: u.dailyUsage?.[today]?.conversions || 0,
        todayPages: u.dailyUsage?.[today]?.pages || 0,
      })),
      logs,
      adminAuditLogs: this.state.adminAuditLogs || [],
      systemHealth: this.getSystemHealth(),
    };
  }
}

function setClientIdCookie(res: Response, req: Request, clientId: string): void {
  const protoHeader = req.headers["x-forwarded-proto"];
  const isHttps =
    req.secure ||
    (typeof protoHeader === "string" && protoHeader.toLowerCase().includes("https"));
  const maxAge = 365 * 24 * 60 * 60;
  const parts = [
    `${CLIENT_ID_COOKIE_NAME}=${encodeURIComponent(clientId)}`,
    "Path=/",
    `Max-Age=${maxAge}`,
    "HttpOnly",
    isHttps ? "SameSite=None" : "SameSite=Lax",
  ];
  if (isHttps) parts.push("Secure", "Partitioned");
  res.setHeader("Set-Cookie", parts.join("; "));
}

function resolveActionForApiRequest(
  req: Request
): { action: GovernanceAction; isFileUploadCheck?: boolean } | null {
  const fullPath = req.originalUrl.split("?")[0];
  const method = req.method.toUpperCase();

  if (fullPath === "/api/extract-direct-pdf" && method === "POST") {
    return { action: "convert" };
  }
  if (fullPath === "/api/convert-pdf" && method === "POST") {
    return { action: "ocr" };
  }
  if (
    (fullPath === "/api/jobs" ||
      fullPath === "/api/jobs/upload/init" ||
      fullPath === "/api/jobs/upload/chunk" ||
      fullPath === "/api/jobs/upload/complete") &&
    method === "POST"
  ) {
    return {
      action: "background_job",
      isFileUploadCheck: fullPath === "/api/jobs" || fullPath === "/api/jobs/upload/init",
    };
  }
  if (/^\/api\/jobs\/[^/]+\/resume$/.test(fullPath) && method === "POST") {
    return { action: "background_job" };
  }
  if (
    fullPath === "/api/export-docx" ||
    /^\/api\/jobs\/[^/]+\/download-docx$/.test(fullPath)
  ) {
    return { action: "docx_export" };
  }
  if (fullPath.startsWith("/api/compiler/")) {
    return { action: "smart_compiler" };
  }
  if (
    fullPath === "/api/contextual-check" ||
    fullPath === "/api/grammar-syntax-check"
  ) {
    return { action: "convert" };
  }
  return null;
}

export function registerGovernanceRoutes(
  app: Express,
  projectRoot: string,
  adminAuth?: { requireAdminMiddleware: () => (req: Request, res: Response, next: NextFunction) => void },
  options?: GovernanceManagerOptions
): GovernanceManager {
  const manager = new GovernanceManager(projectRoot, options);
  const requireAdmin: (req: Request, res: Response, next: NextFunction) => void = adminAuth
    ? adminAuth.requireAdminMiddleware()
    : (_req, _res, next) => next();

  const resolveActorIp = (req: Request): string =>
    normalizeIp(
      (typeof req.headers["x-forwarded-for"] === "string"
        ? req.headers["x-forwarded-for"]
        : undefined) ||
        req.ip ||
        req.socket?.remoteAddress
    );

  // Public Client Policy & Identity Handshake
  app.get("/api/client/policy", (req: Request, res: Response) => {
    const identity = manager.extractClientIdentity(req);
    manager.touchUser(identity, true);
    const cookies = parseCookies(req.headers.cookie);
    if (!cookies[CLIENT_ID_COOKIE_NAME] || cookies[CLIENT_ID_COOKIE_NAME] !== identity.clientId) {
      setClientIdCookie(res, req, identity.clientId);
    }
    const policy = manager.evaluatePolicy(identity);
    return res.json({
      success: true,
      policy,
    });
  });

  // Client Telemetry Reporting (called by browser conversion pipeline)
  app.post("/api/client/telemetry", (req: Request, res: Response) => {
    const identity = manager.extractClientIdentity(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const allowedStatuses = new Set<ConversionStatus>([
      "started",
      "processing",
      "completed",
      "paused",
      "failed",
      "blocked",
    ]);
    const statusRaw = String(body.status || "started") as ConversionStatus;
    const status: ConversionStatus = allowedStatuses.has(statusRaw)
      ? statusRaw
      : "started";

    const event = manager.recordConversionEvent({
      id: typeof body.eventId === "string" ? body.eventId.slice(0, 80) : undefined,
      jobId: typeof body.jobId === "string" ? body.jobId.slice(0, 80) : undefined,
      clientId: identity.clientId,
      ip: identity.ip,
      deviceLabel: identity.deviceLabel,
      fileName: typeof body.fileName === "string" ? body.fileName : "document",
      fileSize: Number(body.fileSize) || 0,
      mimeType: typeof body.mimeType === "string" ? body.mimeType : "",
      operation: typeof body.operation === "string" ? body.operation : "client-pipeline",
      status,
      pagesCount: Number(body.pagesCount) || 0,
      wordsCount: Number(body.wordsCount) || 0,
      charsCount: Number(body.charsCount) || 0,
      extractionMethod:
        typeof body.extractionMethod === "string" ? body.extractionMethod : "client",
      durationMs: Number(body.durationMs) || 0,
      errorMessage:
        typeof body.errorMessage === "string" ? body.errorMessage : undefined,
      blockReason:
        typeof body.blockReason === "string" ? body.blockReason : undefined,
      startedAt: Number(body.startedAt) || undefined,
      completedAt: Number(body.completedAt) || undefined,
    });

    return res.json({
      success: true,
      eventId: event.id,
      policy: manager.evaluatePolicy(identity),
    });
  });

  // Browser Historical Conversions Sync (IndexedDB / localStorage backfill)
  app.post("/api/client/sync-history", (req: Request, res: Response) => {
    const identity = manager.extractClientIdentity(req);
    const items = Array.isArray(req.body?.items)
      ? (req.body.items as HistoricalClientItemInput[])
      : [];
    const summary = manager.importHistoricalClientItems(identity, items);
    return res.json({
      success: true,
      ...summary,
    });
  });

  // Enforcement Middleware across API routes (Admin / Auth / Health / Policy exempt)
  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    if (req.method === "OPTIONS") return next();
    const resolved = resolveActionForApiRequest(req);
    if (!resolved) return next();

    const identity = manager.extractClientIdentity(req);
    const fullPath = req.originalUrl.split("?")[0];
    const contentLength = Number(req.headers["content-length"] || 0);
    const bodyFileSize =
      fullPath === "/api/jobs/upload/chunk"
        ? undefined
        : fullPath === "/api/jobs/upload/init"
        ? Number(req.body?.fileSize) > 0
          ? Number(req.body.fileSize)
          : undefined
        : typeof req.body?.pdfBase64 === "string"
        ? Math.round((req.body.pdfBase64.length * 3) / 4)
        : contentLength > 0
        ? contentLength
        : undefined;

    const authz = manager.checkActionAllowed(identity, resolved.action, {
      fileSizeBytes: bodyFileSize,
      fileName:
        typeof req.body?.filename === "string"
          ? req.body.filename
          : typeof req.body?.fileName === "string"
          ? req.body.fileName
          : undefined,
      operation: resolved.action,
    });

    if (!authz.allowed) {
      return res.status(authz.status).json({
        success: false,
        blocked: true,
        blockScope: authz.blockScope,
        error: authz.error,
      });
    }

    next();
  });

  // Admin Overview, Controls, Users & Logs APIs (/api/admin/*) — protected by AdminAuthManager
  app.get("/api/admin/overview", requireAdmin, (_req: Request, res: Response) => {
    const overview = manager.getAdminOverview();
    return res.json({
      success: true,
      ...overview,
    });
  });

  app.post("/api/admin/sync-history", requireAdmin, (req: Request, res: Response) => {
    const diskStats = manager.syncHistoricalJobsFromDisk(true);
    let prePublishImported = 0;
    let prePublishTagged = 0;
    if (
      typeof options?.seedPrePublishArchive === "boolean"
        ? options.seedPrePublishArchive
        : !process.env.VITEST
    ) {
      const preStats = manager.syncPrePublishArchive(false);
      prePublishImported = preStats.importedCount;
      prePublishTagged = preStats.taggedCount;
    }
    manager.recordAdminAudit(
      "sync_history",
      "archive",
      `مزامنة السجلات: فحص ${diskStats.scannedJobs} مهمة، استيراد ${diskStats.importedJobs + prePublishImported} سجل.`,
      resolveActorIp(req)
    );
    const overview = manager.getAdminOverview();
    return res.json({
      success: true,
      ...diskStats,
      prePublishImported,
      prePublishTagged,
      ...overview,
    });
  });

  app.post("/api/admin/sync-prepublish", requireAdmin, (req: Request, res: Response) => {
    const stats = manager.syncPrePublishArchive(true);
    manager.recordAdminAudit(
      "sync_prepublish",
      "pre_publish_archive",
      `مزامنة أرشيف ما قبل النشر: استيراد ${stats.importedCount} ملف جديد ووسم ${stats.taggedCount} سجل.`,
      resolveActorIp(req)
    );
    const overview = manager.getAdminOverview();
    return res.json({
      success: true,
      ...stats,
      ...overview,
    });
  });

  app.post("/api/admin/controls", requireAdmin, (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const updated = manager.updateSiteControls(body);
      const changedKeys = Object.keys(body).filter((k) => body[k] !== undefined);
      manager.recordAdminAudit(
        "update_controls",
        "site_controls",
        `تحديث إعدادات المنصة (${changedKeys.join(", ") || "تعديل عام"}) — الموقع: ${
          updated.siteEnabled ? "مفتوح" : "مغلق"
        }، التحويل: ${updated.conversionsEnabled ? "مفعل" : "موقوف"}.`,
        resolveActorIp(req)
      );
      return res.json({
        success: true,
        siteControls: updated,
      });
    } catch {
      return res.status(400).json({
        success: false,
        error: "تعذر حفظ إعدادات التحكم.",
      });
    }
  });

  app.patch("/api/admin/users/:clientId", requireAdmin, (req: Request, res: Response) => {
    const updated = manager.updateUserControls(req.params.clientId, req.body || {});
    if (!updated) {
      return res.status(404).json({
        success: false,
        error: "المستخدم غير موجود في السجل.",
      });
    }
    manager.recordAdminAudit(
      "update_user",
      updated.clientId,
      `تحديث صلاحيات ${updated.displayName || updated.clientId} (الحالة: ${updated.accessMode}، الفئة: ${
        updated.role || "standard"
      }).`,
      resolveActorIp(req)
    );
    return res.json({
      success: true,
      user: updated,
    });
  });

  app.post("/api/admin/users/bulk", requireAdmin, (req: Request, res: Response) => {
    const clientIds = Array.isArray(req.body?.clientIds) ? req.body.clientIds : [];
    const action = String(req.body?.action || "") as BulkUserAction;
    const validActions = new Set<BulkUserAction>([
      "activate",
      "block_conversions",
      "block_site",
      "reset_quota",
      "set_vip",
      "set_standard",
    ]);
    if (!validActions.has(action)) {
      return res.status(400).json({
        success: false,
        error: "إجراء جماعي غير مدعوم.",
      });
    }
    if (clientIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: "يرجى تحديد مستخدم واحد على الأقل.",
      });
    }

    const result = manager.bulkUpdateUsers(clientIds, action);
    manager.recordAdminAudit(
      "bulk_update_users",
      `${result.updatedCount} users`,
      `تنفيذ إجراء جماعي (${action}) على ${result.updatedCount} مستخدم.`,
      resolveActorIp(req)
    );
    return res.json({
      success: true,
      ...result,
    });
  });

  app.post("/api/admin/import-logs", requireAdmin, (req: Request, res: Response) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : null;
    if (!items) {
      return res.status(400).json({
        success: false,
        error: "يرجى إرسال مصفوفة سجلات صالحة بصيغة JSON.",
      });
    }
    const result = manager.importAdminBackupLogs(items);
    manager.recordAdminAudit(
      "import_logs",
      "conversion_logs",
      `استيراد سجل احتياطي: تمت إضافة ${result.importedCount} سجل وتجاهل ${result.skippedCount} مكرر.`,
      resolveActorIp(req)
    );
    return res.json({
      success: true,
      ...result,
    });
  });

  app.delete("/api/admin/users/:clientId", requireAdmin, (req: Request, res: Response) => {
    const includeLogs = req.query.includeLogs === "1" || req.query.includeLogs === "true";
    const deleted = manager.deleteUser(req.params.clientId, includeLogs);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: "المستخدم غير موجود.",
      });
    }
    manager.recordAdminAudit(
      "delete_user",
      req.params.clientId,
      `حذف سجل المستخدم ${req.params.clientId}${includeLogs ? " مع جميع تحويلاته" : ""}.`,
      resolveActorIp(req)
    );
    return res.json({ success: true });
  });

  app.delete("/api/admin/logs", requireAdmin, (req: Request, res: Response) => {
    const clientId =
      typeof req.query.clientId === "string" ? req.query.clientId : undefined;
    const removedCount = manager.clearLogs(clientId);
    manager.recordAdminAudit(
      "clear_logs",
      clientId || "all_logs",
      `مسح ${removedCount} سجل تحويل${clientId ? ` للمستخدم ${clientId}` : ""}.`,
      resolveActorIp(req)
    );
    return res.json({
      success: true,
      removedCount,
    });
  });

  app.delete("/api/admin/audit-logs", requireAdmin, (_req: Request, res: Response) => {
    const removedCount = manager.clearAdminAuditLogs();
    return res.json({
      success: true,
      removedCount,
    });
  });

  return manager;
}
