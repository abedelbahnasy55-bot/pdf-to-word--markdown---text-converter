import type { Express, Request, Response } from "express";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

/**
 * Deprecated or non-text / paid-only families that MUST stay excluded
 * from the 100% free-tier high-throughput rotation pool.
 */
const BANNED_DEPRECATED_PATTERNS = [
  /^gemini-1\./i,
  /^gemini-2\.0/i,
  /^gemini-pro$/i,
];

const EXCLUDED_PAID_OR_SPECIALTY_PATTERNS = [
  /carbon/i,
  /argon/i,
  /neon/i,
  /genie/i,
  /image/i,
  /nano-banana/i,
  /omni/i,
  /lyria/i,
  /embedding/i,
  /decision/i,
  /imagen/i,
  /\bveo\b/i,
  /transcribe/i,
  /-live\b/i,
  /-tts\b/i,
  /\baqa\b/i,
  /robotics/i,
  /computer-use/i,
  /deep-research/i,
];

/**
 * Curated priority ordering among candidate free-tier text/multimodal models.
 * Lower index = higher quality tier, while round-robin rotates across all verified healthy entries
 * to multiply daily RPM/RPD capacity without stalling.
 */
const PREFERRED_FREE_RANK: string[] = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3.1-flash",
  "gemini-3-flash",
  "gemini-3-flash-preview",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
];

export type ModelHealthStatus =
  | "verified_free"
  | "candidate"
  | "cooldown"
  | "daily_exhausted"
  | "paid_required"
  | "unavailable";

export type ModelQualityTier = "flagship" | "standard" | "lite";

export interface ManagedModelEntry {
  id: string;
  displayName: string;
  tier: ModelQualityTier;
  status: ModelHealthStatus;
  supportsThinkingLevel: boolean;
  cooldownUntil: number | null;
  lastVerifiedAt: number | null;
  lastError: string | null;
  diagnosticNote: string | null;
  avgLatencyMs: number | null;
  successCount: number;
  errorCount: number;
}

export function normalizeModelId(rawName: string): string {
  return (rawName || "").replace(/^models\//i, "").trim();
}

export function supportsThinkingLevel(modelId: string): boolean {
  const id = normalizeModelId(modelId).toLowerCase();
  return id.startsWith("gemini-3") || id.startsWith("gemini-4");
}

export function classifyModelTier(modelId: string): ModelQualityTier {
  const id = normalizeModelId(modelId).toLowerCase();
  if (id.includes("hydrogen") || id.startsWith("gemini-4")) return "flagship";
  if (id.includes("lite")) return "lite";
  return "standard";
}

const modelsRequiringLowThinking = new Set<string>();
const modelsDisablingThinking = new Set<string>();

export function buildSafeThinkingConfig(modelId: string): Record<string, any> {
  const id = normalizeModelId(modelId).toLowerCase();
  if (!supportsThinkingLevel(id) || modelsDisablingThinking.has(id)) {
    return {};
  }
  if (
    id.includes("hydrogen") ||
    id.startsWith("gemini-4") ||
    id.startsWith("gemini-3.8") ||
    id.startsWith("gemini-3.7") ||
    modelsRequiringLowThinking.has(id)
  ) {
    return { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } };
  }
  return { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } };
}

export function adaptThinkingConfigOnError(modelId: string, error: unknown): boolean {
  const id = normalizeModelId(modelId).toLowerCase();
  const msg = String((error as any)?.message || error || "").toLowerCase();
  if (!msg.includes("thinking")) return false;

  if (
    (msg.includes("minimal") && msg.includes("not supported")) ||
    (msg.includes("thinking_level") && !modelsRequiringLowThinking.has(id))
  ) {
    if (!modelsRequiringLowThinking.has(id)) {
      modelsRequiringLowThinking.add(id);
      return true;
    }
  }

  if (
    msg.includes("thinking config is not supported") ||
    msg.includes("does not support thinking") ||
    msg.includes("thinking is not supported") ||
    (msg.includes("thinking") && msg.includes("not supported") && modelsRequiringLowThinking.has(id))
  ) {
    if (!modelsDisablingThinking.has(id)) {
      modelsDisablingThinking.add(id);
      return true;
    }
  }

  return false;
}

export function isEligibleFreeCandidate(modelId: string, supportedActions?: string[]): boolean {
  const id = normalizeModelId(modelId);
  if (!id) return false;
  if (Array.isArray(supportedActions) && supportedActions.length > 0) {
    const canGenerate = supportedActions.some(
      (a) => a === "generateContent" || a === "streamGenerateContent"
    );
    if (!canGenerate) return false;
  }
  if (BANNED_DEPRECATED_PATTERNS.some((re) => re.test(id))) return false;
  if (EXCLUDED_PAID_OR_SPECIALTY_PATTERNS.some((re) => re.test(id))) return false;

  // Exclude standalone Pro tiers unless explicitly requested; keep Flash / Hydrogen / Flash-Lite workhorses
  if (/\bpro\b/i.test(id) && !/flash/i.test(id)) return false;

  return /(hydrogen|flash|lite)/i.test(id);
}

function rankModelId(id: string): number {
  const idx = PREFERRED_FREE_RANK.indexOf(id);
  if (idx !== -1) return idx;
  if (id.startsWith("gemini-4")) return 50;
  if (id.startsWith("gemini-3") && id.includes("flash") && !id.includes("lite")) return 60;
  if (id.startsWith("gemini-3") && id.includes("lite")) return 70;
  if (id.startsWith("gemini-2.5") && id.includes("flash")) return 80;
  return 100;
}

export class ModelPoolManager {
  private readonly entries = new Map<string, ManagedModelEntry>();
  private rrCursor = 0;
  private lastRefreshedAt: number | null = null;
  private isRefreshing = false;
  private refreshPromise: Promise<ManagedModelEntry[]> | null = null;

  constructor() {
    // Seed immediately with guaranteed SDK baseline free-tier pair
    for (const baseId of ["gemini-4-hydrogen", "gemini-3.1-flash-lite"]) {
      this.entries.set(baseId, {
        id: baseId,
        displayName: baseId,
        tier: classifyModelTier(baseId),
        status: "candidate",
        supportsThinkingLevel: supportsThinkingLevel(baseId),
        cooldownUntil: null,
        lastVerifiedAt: null,
        lastError: null,
        diagnosticNote: "بانتظار الفحص الحي",
        avgLatencyMs: null,
        successCount: 0,
        errorCount: 0,
      });
    }
  }

  private ensureEntry(modelId: string, displayName?: string): ManagedModelEntry {
    const id = normalizeModelId(modelId);
    const existing = this.entries.get(id);
    if (existing) {
      if (displayName && (!existing.displayName || existing.displayName === existing.id)) {
        existing.displayName = displayName;
      }
      return existing;
    }
    const created: ManagedModelEntry = {
      id,
      displayName: displayName || id,
      tier: classifyModelTier(id),
      status: "candidate",
      supportsThinkingLevel: supportsThinkingLevel(id),
      cooldownUntil: null,
      lastVerifiedAt: null,
      lastError: null,
      diagnosticNote: "بانتظار الفحص الحي",
      avgLatencyMs: null,
      successCount: 0,
      errorCount: 0,
    };
    this.entries.set(id, created);
    return created;
  }

  public classifyAndRecordError(modelId: string, error: unknown): {
    kind: "not_found" | "paid_required" | "quota_daily" | "quota_minute" | "busy" | "transient";
    retryAfterSeconds: number;
  } {
    const id = normalizeModelId(modelId);
    const entry = this.ensureEntry(id);
    const msg = String((error as any)?.message || error || "");
    const lower = msg.toLowerCase();
    const now = Date.now();

    let retryAfterSeconds = 12;
    const match = msg.match(/retry in ([0-9.]+)s/i) || msg.match(/retryDelay"?:\s*"(\d+)s"/i);
    if (match) {
      retryAfterSeconds = Math.max(5, Math.ceil(parseFloat(match[1])));
    }

    entry.errorCount += 1;
    entry.lastError = msg.slice(0, 220);

    if (
      msg.includes("404") ||
      lower.includes("not found") ||
      lower.includes("is not supported") ||
      lower.includes("no longer available")
    ) {
      entry.status = "unavailable";
      entry.cooldownUntil = now + 30 * 60 * 1000;
      entry.diagnosticNote = "غير متاح على هذا المفتاح (404)";
      return { kind: "not_found", retryAfterSeconds: 1800 };
    }

    const isExplicitPaidOnly =
      lower.includes("limit: 0") ||
      lower.includes("billing must be enabled") ||
      lower.includes("enable billing") ||
      lower.includes("paid tier") ||
      lower.includes("requires a paid") ||
      lower.includes("not available on the free") ||
      (msg.includes("403") && (lower.includes("permission") || lower.includes("billing")));

    if (isExplicitPaidOnly) {
      entry.status = "paid_required";
      entry.cooldownUntil = now + 60 * 60 * 1000;
      entry.diagnosticNote = "الحصة المجانية 0 — يتطلب مفتاحاً مدفوعاً";
      return { kind: "paid_required", retryAfterSeconds: 3600 };
    }

    if (lower.includes("perday") || lower.includes("requests_per_day") || lower.includes("daily")) {
      const waitSec = Math.max(retryAfterSeconds, 3600);
      entry.status = "daily_exhausted";
      entry.cooldownUntil = now + waitSec * 1000;
      entry.diagnosticNote = "استهلك الحصة اليومية — يتجدد تلقائياً";
      return { kind: "quota_daily", retryAfterSeconds: waitSec };
    }

    if (msg.includes("429") || lower.includes("resource_exhausted") || lower.includes("quota") || lower.includes("rate limit")) {
      const waitSec = Math.min(65, Math.max(8, retryAfterSeconds + 2));
      entry.status = "cooldown";
      entry.cooldownUntil = now + waitSec * 1000;
      entry.diagnosticNote = `تهدئة حد الدقيقة (${waitSec}ث)`;
      return { kind: "quota_minute", retryAfterSeconds: waitSec };
    }

    if (
      msg.includes("503") ||
      lower.includes("unavailable") ||
      lower.includes("high demand") ||
      lower.includes("overloaded") ||
      lower.includes("timeout") ||
      lower.includes("timed out")
    ) {
      const waitSec = lower.includes("timeout") || lower.includes("timed out") ? 18 : 45;
      entry.status = "cooldown";
      entry.cooldownUntil = now + waitSec * 1000;
      entry.diagnosticNote =
        lower.includes("timeout") || lower.includes("timed out")
          ? "بطء استجابة مؤقت — يعود للتدوير تلقائياً"
          : "ضغط مؤقت على الخادم (503)";
      return { kind: "busy", retryAfterSeconds: waitSec };
    }

    entry.status = "cooldown";
    entry.cooldownUntil = now + 10 * 1000;
    entry.diagnosticNote = "تعذر مؤقت عابر — سيعاد المحاولة";
    return { kind: "transient", retryAfterSeconds: 10 };
  }

  public recordSuccess(modelId: string, latencyMs?: number): void {
    const id = normalizeModelId(modelId);
    const entry = this.ensureEntry(id);
    entry.status = "verified_free";
    entry.cooldownUntil = null;
    entry.lastVerifiedAt = Date.now();
    entry.lastError = null;
    entry.successCount += 1;
    if (typeof latencyMs === "number" && Number.isFinite(latencyMs) && latencyMs > 0) {
      entry.avgLatencyMs =
        entry.avgLatencyMs === null
          ? Math.round(latencyMs)
          : Math.round(entry.avgLatencyMs * 0.7 + latencyMs * 0.3);
    }
    entry.diagnosticNote =
      entry.avgLatencyMs !== null
        ? `مُتحقق ويعمل مجاناً (${entry.avgLatencyMs}ms)`
        : "مُتحقق ويعمل مجاناً";
  }

  public adaptThinkingConfigOnError(modelId: string, error: unknown): boolean {
    return adaptThinkingConfigOnError(modelId, error);
  }

  /**
   * Returns ordered candidate models for the next request:
   * 1. Verified working free-tier models rotated via true round-robin (maximizes combined RPM + RPD).
   * 2. Unprobed candidate models (only as fallback behind verified models).
   * 3. Soonest-recovering cooldown models so conversions never stall unnecessarily.
   */
  public getCandidateModels(): string[] {
    const now = Date.now();
    const verified: ManagedModelEntry[] = [];
    const candidates: ManagedModelEntry[] = [];
    const cooling: ManagedModelEntry[] = [];

    for (const entry of this.entries.values()) {
      if (entry.status === "paid_required" || entry.status === "unavailable") {
        // Re-check unavailable/paid models only after their long cooldown expires
        if (entry.cooldownUntil && entry.cooldownUntil <= now) {
          entry.status = "candidate";
          entry.cooldownUntil = null;
        } else {
          continue;
        }
      }

      if (entry.cooldownUntil && entry.cooldownUntil > now) {
        cooling.push(entry);
        continue;
      }

      if (entry.status === "cooldown" || entry.status === "daily_exhausted") {
        entry.status = entry.lastVerifiedAt ? "verified_free" : "candidate";
        entry.cooldownUntil = null;
      }

      if (entry.status === "verified_free") {
        verified.push(entry);
      } else {
        candidates.push(entry);
      }
    }

    verified.sort((a, b) => rankModelId(a.id) - rankModelId(b.id));
    candidates.sort((a, b) => rankModelId(a.id) - rankModelId(b.id));
    cooling.sort((a, b) => (a.cooldownUntil || 0) - (b.cooldownUntil || 0));

    const result: string[] = [];

    if (verified.length > 0) {
      const rotatedVerified = verified.map(
        (_, i) => verified[(this.rrCursor + i) % verified.length].id
      );
      this.rrCursor = (this.rrCursor + 1) % verified.length;
      result.push(...rotatedVerified);
    }

    if (candidates.length > 0) {
      if (verified.length === 0) {
        const rotatedCandidates = candidates.map(
          (_, i) => candidates[(this.rrCursor + i) % candidates.length].id
        );
        this.rrCursor = (this.rrCursor + 1) % candidates.length;
        result.push(...rotatedCandidates);
      } else {
        result.push(...candidates.map((c) => c.id));
      }
    }

    if (cooling.length > 0) {
      result.push(...cooling.map((c) => c.id));
    }

    return result.length > 0 ? result : ["gemini-4-hydrogen", "gemini-3.1-flash-lite"];
  }

  public getEarliestReadyWaitMs(): number {
    const now = Date.now();
    const waitTimes: number[] = [];
    for (const entry of this.entries.values()) {
      if (entry.status === "paid_required" || entry.status === "unavailable") continue;
      if (!entry.cooldownUntil || entry.cooldownUntil <= now) return 0;
      waitTimes.push(entry.cooldownUntil - now);
    }
    return waitTimes.length > 0 ? Math.min(...waitTimes) : 0;
  }

  private async probeSingleModel(ai: GoogleGenAI, id: string): Promise<void> {
    const entry = this.ensureEntry(id);
    const runProbeAttempt = async (thinkingOverride?: Record<string, any>) => {
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(() => reject(new Error(`Probe timeout for ${id}`)), 25000);
        });
        // Omit maxOutputTokens during probes because thinking tokens share maxOutputTokens
        // and tiny caps (e.g. 4) starve Gemini 3/4 output text into undefined.
        const callPromise = ai.models.generateContent({
          model: id,
          contents: "Reply with the single digit 1.",
          config: {
            ...(thinkingOverride ?? buildSafeThinkingConfig(id)),
          },
        });
        return await Promise.race([callPromise, timeoutPromise]);
      } finally {
        if (timeoutHandle) clearTimeout(timeoutHandle);
      }
    };

    const startedAt = Date.now();
    try {
      const res = await runProbeAttempt().catch(async (err) => {
        if (adaptThinkingConfigOnError(id, err)) {
          return await runProbeAttempt(buildSafeThinkingConfig(id));
        }
        const msg = String((err as any)?.message || err || "").toLowerCase();
        if (msg.includes("503") || msg.includes("high demand") || msg.includes("overloaded")) {
          await new Promise((r) => setTimeout(r, 2500));
          return await runProbeAttempt(buildSafeThinkingConfig(id));
        }
        throw err;
      });
      const text = typeof res?.text === "string" ? res.text.trim() : "";
      const hasCandidates = Array.isArray((res as any)?.candidates) && (res as any).candidates.length > 0;
      if (text.length > 0 || hasCandidates) {
        const latencyMs = Math.max(1, Date.now() - startedAt);
        entry.status = "verified_free";
        entry.cooldownUntil = null;
        entry.lastVerifiedAt = Date.now();
        entry.lastError = null;
        entry.avgLatencyMs = latencyMs;
        entry.diagnosticNote = `مُتحقق ويعمل مجاناً (${latencyMs}ms)`;
      } else {
        this.classifyAndRecordError(id, new Error(`Empty probe response for ${id}`));
      }
    } catch (err) {
      this.classifyAndRecordError(id, err);
    }
  }

  /**
   * Queries live Gemini catalog via ai.models.list(), discovers eligible Flash/Hydrogen/Lite models,
   * and probes a bounded batch to promote verified free-tier models into rotation.
   */
  public async discoverAndVerify(
    ai: GoogleGenAI,
    opts: { probeActive?: boolean; forceReprobe?: boolean } = {}
  ): Promise<ManagedModelEntry[]> {
    if (this.refreshPromise) return this.refreshPromise;

    this.isRefreshing = true;
    this.refreshPromise = (async () => {
      try {
        const discoveredIds: string[] = [];
        try {
          const pager = await ai.models.list({ config: { pageSize: 100 } });
          for await (const m of pager) {
            const rawName = m?.name || "";
            const normalized = normalizeModelId(rawName);
            const actions = Array.isArray((m as any)?.supportedActions)
              ? ((m as any).supportedActions as string[])
              : Array.isArray((m as any)?.supportedGenerationMethods)
              ? ((m as any).supportedGenerationMethods as string[])
              : undefined;
            if (isEligibleFreeCandidate(normalized, actions)) {
              discoveredIds.push(normalized);
              this.ensureEntry(normalized, (m as any)?.displayName || normalized);
            }
          }
        } catch (listErr: any) {
          console.warn("[ModelPool] models.list catalog check skipped:", listErr?.message || listErr);
        }

        if (opts.probeActive !== false && process.env.GEMINI_API_KEY) {
          const allIds = Array.from(
            new Set([
              ...discoveredIds,
              ...Array.from(this.entries.keys()),
            ])
          ).filter((id) => isEligibleFreeCandidate(id));

          if (opts.forceReprobe) {
            for (const id of allIds) {
              const e = this.entries.get(id);
              if (e) {
                e.cooldownUntil = null;
                e.lastError = null;
                if (e.status !== "verified_free") {
                  e.status = "candidate";
                  e.errorCount = 0;
                }
              }
            }
          }

          const toProbe = allIds
            .filter((id) => {
              const e = this.entries.get(id);
              if (opts.forceReprobe) return true;
              return !e || e.status === "candidate" || !e.lastVerifiedAt;
            })
            .sort((a, b) => rankModelId(a) - rankModelId(b))
            .slice(0, 16);

          for (let i = 0; i < toProbe.length; i += 2) {
            const slice = toProbe.slice(i, i + 2);
            await Promise.all(slice.map((id) => this.probeSingleModel(ai, id)));
            if (i + 2 < toProbe.length) {
              await new Promise((r) => setTimeout(r, 250));
            }
          }

          const verifiedList = Array.from(this.entries.values())
            .filter((e) => e.status === "verified_free")
            .map((e) => `${e.id}(${e.avgLatencyMs ?? "?"}ms)`);
          console.log(
            `[ModelPool] Live probe complete: ${verifiedList.length}/${allIds.length} verified free models -> ${verifiedList.join(", ") || "none"}`
          );
        }

        this.lastRefreshedAt = Date.now();
        return this.getSnapshot().models;
      } finally {
        this.isRefreshing = false;
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  public getSnapshot() {
    const now = Date.now();
    const list = Array.from(this.entries.values())
      .map((e) => ({
        ...e,
        cooldownRemainingSec:
          e.cooldownUntil && e.cooldownUntil > now
            ? Math.ceil((e.cooldownUntil - now) / 1000)
            : 0,
      }))
      .sort((a, b) => {
        const groupA =
          a.status === "verified_free"
            ? 0
            : a.status === "candidate" || a.status === "cooldown"
            ? 1
            : 2;
        const groupB =
          b.status === "verified_free"
            ? 0
            : b.status === "candidate" || b.status === "cooldown"
            ? 1
            : 2;
        if (groupA !== groupB) return groupA - groupB;
        return rankModelId(a.id) - rankModelId(b.id);
      });

    const verifiedCount = list.filter((m) => m.status === "verified_free").length;
    const activeCount = list.filter(
      (m) => m.status === "verified_free" || (m.status === "candidate" && m.errorCount === 0)
    ).length;

    return {
      lastRefreshedAt: this.lastRefreshedAt,
      isRefreshing: this.isRefreshing,
      verifiedCount,
      activeCount,
      models: list,
    };
  }
}

export const sharedModelPool = new ModelPoolManager();

export function registerModelPoolRoutes(
  app: Express,
  getGeminiClient: () => GoogleGenAI,
  adminAuth?: { requireAdminMiddleware: () => (req: Request, res: Response, next: (err?: any) => void) => void }
): void {
  const requireAdmin = adminAuth
    ? adminAuth.requireAdminMiddleware()
    : (_req: Request, _res: Response, next: (err?: any) => void) => next();

  const sanitizeSnapshot = () => {
    const snap = sharedModelPool.getSnapshot();
    return {
      ...snap,
      models: snap.models.map((m) => ({
        ...m,
        lastError: m.lastError ? (m.diagnosticNote || "تعذر مؤقت") : null,
      })),
    };
  };

  app.get("/api/models/status", (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      success: true,
      ...sanitizeSnapshot(),
    });
  });

  app.post("/api/models/refresh", requireAdmin, async (_req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      await sharedModelPool.discoverAndVerify(ai, { probeActive: true, forceReprobe: true });
      res.setHeader("Cache-Control", "no-store");
      res.json({
        success: true,
        ...sanitizeSnapshot(),
      });
    } catch (err: any) {
      console.error("[ModelPool] Refresh error:", err);
      res.status(500).json({
        success: false,
        error: "تعذر فحص النماذج الحية حالياً.",
      });
    }
  });
}
