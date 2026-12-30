import fs from "fs";
import path from "path";
import crypto from "crypto";
import express, { type Express, type Request, type Response } from "express";
import multer from "multer";
import { GoogleGenAI } from "@google/genai";
import { PDFDocument } from "pdf-lib";
import { PDFParse } from "pdf-parse";
import JSZip from "jszip";
import * as docx from "docx";
import {
  detectPdfUnderlines,
  applyVerifiedUnderlinesToPageText,
  normalizeCombiningUnderlines,
  type PageDetectedUnderlines,
} from "./pdfUnderlineExtractor.js";
import { extractPdfStructure } from "./services/pdfStructureExtractor.js";
import {
  runFullRefinementPipeline,
  polishBilingualBoundariesCore,
  toStandardArabicCore,
  isRightToLeftTextCore,
  markdownToPlainTextCore,
} from "../shared/arabicPipelineCore.js";
import { buildDocxBinary, DOCX_MIME, type FontProfileId } from "../shared/typographyDocxCore.js";
import { buildUnifiedTranscriptionSystemPrompt, buildUnifiedTranscriptionUserPrompt } from "../shared/transcriptionPrompt.js";
import {
  normalizeDiagramMode,
  protectDiagramBlocks,
  restoreDiagramBlocks,
  countDiagramsInMarkdown,
  type DiagramExtractionMode,
} from "../shared/diagramCore.js";
import {
  rasterizeSvgToPngServer,
  resolveDiagramCropDirectivesInMarkdown,
  extractHighResSinglePageImageForVision,
} from "./services/diagramService.js";
import { sharedModelPool, buildSafeThinkingConfig } from "./modelPool.js";
import { executeWithModelPool } from "./clients/geminiClient.js";
import type { GovernanceManager } from "./governanceManager.js";
import {
  detectRepeatedPageBanners,
  isPageDigitalCleanCore,
  stripRepeatedBannerLines,
} from "../shared/pdfTriageCore.js";
import {
  logServerError,
  sanitizeMarkdownOutput,
  toSafeClientError,
  validateUploadedFileSignature,
} from "./utils/errorLogger.js";

export const MAX_SERVER_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB max via resumable chunked upload
export const CHUNK_UPLOAD_PART_BYTES = 10 * 1024 * 1024; // 10 MB per HTTP chunk (well under 32MB Cloud Run HTTP cap)

/**
 * 100% Free-tier Active Gemini OCR Model Pool.
 * Zero paid models, zero deprecated aliases.
 */
export const FREE_OCR_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;
const PAGE_BREAK_MARKER = "---PAGE_BREAK---";

export type BackgroundJobStatus = "queued" | "running" | "completed" | "paused" | "failed";

export interface JobPageRange {
  startPage: number;
  endPage: number;
}

export interface BackgroundJobMeta {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  status: BackgroundJobStatus;
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  completedAt?: number;
  totalPages: number;
  completedPages: number;
  digitalPages: number;
  ocrPages: number;
  currentPageRange?: string;
  pageRange?: JobPageRange;
  completedBatches: number;
  totalBatches: number;
  currentPhaseLabel: string;
  percentage: number;
  etaSeconds: number | null;
  errorMessage?: string;
  direction: "auto" | "rtl" | "ltr";
  diagramMode?: DiagramExtractionMode;
  title: string;
  clientId?: string;
  clientIp?: string;
  clientDevice?: string;
}

export function parseJobPageRange(raw: unknown): JobPageRange | undefined {
  if (!raw) return undefined;
  let obj: any = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return undefined;
    }
  }
  if (!obj || typeof obj !== "object") return undefined;
  if (obj.enabled === false) return undefined;
  const start = Math.floor(Number(obj.startPage));
  const end = Math.floor(Number(obj.endPage));
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 1 || end < start || end > 10000) {
    return undefined;
  }
  return { startPage: start, endPage: end };
}

export interface BackgroundJobResult {
  title: string;
  detectedLanguage: string;
  textDirection: "rtl" | "ltr";
  totalPages: number;
  pageCountEstimate: number;
  totalChunksProcessed: number;
  hasArabicText: boolean;
  hasTables: boolean;
  hasMathOrScience: boolean;
  hasHandwriting: boolean;
  hasDiagrams?: boolean;
  diagramsCount?: number;
  markdown: string;
  plainText: string;
  sourceExtractText: string;
  fileName: string;
  fileSize: number;
  conversionDurationMs: number;
  isAutoAudited: boolean;
  autoFixedCount: number;
  fixedItemsSummary: string[];
  digitalPagesCount: number;
  ocrPagesCount: number;
}

export interface PageTriageInfo {
  pageNumber: number;
  isDigitalClean: boolean;
  digitalMarkdown: string;
  underlinedPhrases: string[];
}

export function buildThinkingConfigForModel(modelName: string) {
  return buildSafeThinkingConfig(modelName);
}

/**
 * Determines whether an extracted PDF page has clean readable digital text
 * or is a scan / watermark-only / mojibake-corrupted page requiring vision OCR.
 */
export function isPageDigitalClean(
  rawPageText: string,
  repeatedBanners?: Set<string>
): boolean {
  return isPageDigitalCleanCore(rawPageText, repeatedBanners);
}

function formatDigitalPageToMarkdown(rawText: string, underlinedPhrases: string[]): string {
  const cleanText = (rawText || "").replace(/[\u0332\u0333]/g, "").trim();
  if (!cleanText) return "";

  const lines = cleanText.split("\n");
  const mdLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return "";
    if (
      /^(?:(?:الوحدة|الدرس|الباب|الفصل|المبحث|المطلب|المقدمة|سلسلة|كتاب|المذكرة)(?=\s|$|:|—|-)|(?:Unit|Chapter|Lesson|PART|MODULE)\b)/i.test(
        trimmed
      )
    ) {
      return `## ${trimmed}`;
    }
    if (
      /^(?:س\s*[٠-٩\d]+[:.\-)]?|السؤال\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|[٠-٩\d]+))\s*/i.test(
        trimmed
      )
    ) {
      return `\n${trimmed}`;
    }
    return trimmed;
  });

  const mdPage = mdLines.join("\n");
  return applyVerifiedUnderlinesToPageText(mdPage, underlinedPhrases, false);
}

/**
 * Groups scanned page numbers into adaptive 3-4 page contiguous or compact batches.
 */
export function batchScannedPageNumbers(pageNumbers: number[], batchSize: number = 3): number[][] {
  const safeSize = Math.max(1, Math.min(5, batchSize));
  const batches: number[][] = [];
  for (let i = 0; i < pageNumbers.length; i += safeSize) {
    batches.push(pageNumbers.slice(i, i + safeSize));
  }
  return batches;
}

interface SseSubscriber {
  res: Response;
  clientId?: string;
  isAdmin: boolean;
  heartbeatTimer: ReturnType<typeof setInterval>;
}

const MAX_CONCURRENT_JOBS = Math.min(
  8,
  Math.max(1, Number(process.env.MAX_CONCURRENT_JOBS) || 4)
);

export class BackgroundJobManager {
  private jobsRootDir: string;
  private resolvedJobsRoot: string;
  private uploadsTempDir: string;
  private getGeminiClient: () => GoogleGenAI;
  private governance: GovernanceManager | null = null;
  private stopped = false;
  private workerScheduled = false;
  private activeJobIds = new Set<string>();
  private pausedJobIds = new Set<string>();
  private sseSubscribers = new Set<SseSubscriber>();
  private lastServedClientId: string | null = null;

  constructor(projectRoot: string, getGeminiClient: () => GoogleGenAI) {
    this.jobsRootDir = path.join(projectRoot, ".jobs");
    this.resolvedJobsRoot = path.resolve(this.jobsRootDir);
    this.uploadsTempDir = path.join(this.jobsRootDir, "_uploads");
    this.getGeminiClient = getGeminiClient;
    if (!fs.existsSync(this.jobsRootDir)) {
      fs.mkdirSync(this.jobsRootDir, { recursive: true });
    }
    if (!fs.existsSync(this.uploadsTempDir)) {
      fs.mkdirSync(this.uploadsTempDir, { recursive: true });
    }
  }

  public getUploadsTempDir(): string {
    if (!fs.existsSync(this.uploadsTempDir)) {
      fs.mkdirSync(this.uploadsTempDir, { recursive: true });
    }
    return this.uploadsTempDir;
  }

  public setGovernanceManager(manager: GovernanceManager): void {
    this.governance = manager;
  }

  public getGovernanceManager(): GovernanceManager | null {
    return this.governance;
  }

  public shutdown(): void {
    this.stopped = true;
    for (const sub of this.sseSubscribers) {
      clearInterval(sub.heartbeatTimer);
      try {
        sub.res.end();
      } catch {}
    }
    this.sseSubscribers.clear();
  }

  public subscribeSse(res: Response, clientId: string | undefined, isAdmin: boolean): () => void {
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    if (typeof (res as any).flushHeaders === "function") {
      (res as any).flushHeaders();
    }

    const writeEvent = (event: string, payload: unknown) => {
      try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
      } catch {
        cleanup();
      }
    };

    const heartbeatTimer = setInterval(() => {
      try {
        res.write(`: ping ${Date.now()}\n\n`);
      } catch {
        cleanup();
      }
    }, 20_000);
    if (typeof heartbeatTimer.unref === "function") {
      heartbeatTimer.unref();
    }

    const subscriber: SseSubscriber = {
      res,
      clientId,
      isAdmin,
      heartbeatTimer,
    };

    const cleanup = () => {
      clearInterval(heartbeatTimer);
      this.sseSubscribers.delete(subscriber);
    };

    this.sseSubscribers.add(subscriber);
    const snapshot = isAdmin ? this.listJobs() : this.listJobs(clientId);
    writeEvent("jobs_snapshot", { jobs: snapshot });

    return cleanup;
  }

  private broadcastJobUpdate(meta: BackgroundJobMeta): void {
    if (this.sseSubscribers.size === 0) return;
    const payload = `event: job_update\ndata: ${JSON.stringify({ job: meta })}\n\n`;
    for (const sub of this.sseSubscribers) {
      if (sub.isAdmin || !meta.clientId || (sub.clientId && sub.clientId === meta.clientId)) {
        try {
          sub.res.write(payload);
        } catch {
          clearInterval(sub.heartbeatTimer);
          this.sseSubscribers.delete(sub);
        }
      }
    }
  }

  private broadcastJobDeleted(id: string, ownerClientId?: string): void {
    if (this.sseSubscribers.size === 0) return;
    const payload = `event: job_deleted\ndata: ${JSON.stringify({ id })}\n\n`;
    for (const sub of this.sseSubscribers) {
      if (sub.isAdmin || !ownerClientId || (sub.clientId && sub.clientId === ownerClientId)) {
        try {
          sub.res.write(payload);
        } catch {
          clearInterval(sub.heartbeatTimer);
          this.sseSubscribers.delete(sub);
        }
      }
    }
  }

  private resolveSafeJobDir(id: string): string | null {
    if (typeof id !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,119}$/.test(id)) {
      return null;
    }
    const resolved = path.resolve(this.resolvedJobsRoot, id);
    if (!resolved.startsWith(this.resolvedJobsRoot + path.sep)) {
      return null;
    }
    return resolved;
  }

  private resolveSafeUploadSessionDir(uploadId: string): string | null {
    if (typeof uploadId !== "string" || !/^up_[a-zA-Z0-9_-]{6,80}$/.test(uploadId)) {
      return null;
    }
    const resolvedUploads = path.resolve(this.uploadsTempDir);
    const resolved = path.resolve(resolvedUploads, uploadId);
    if (!resolved.startsWith(resolvedUploads + path.sep)) {
      return null;
    }
    return resolved;
  }

  private jobDir(id: string): string {
    const safeDir = this.resolveSafeJobDir(id);
    if (!safeDir) {
      throw new Error("معرّف المهمة غير صالح.");
    }
    return safeDir;
  }

  private atomicWriteJson(filePath: string, data: unknown) {
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf-8");
      fs.renameSync(tmpPath, filePath);
    } catch (err) {
      try {
        fs.rmSync(tmpPath, { force: true });
      } catch {}
      throw err;
    }
  }

  private readMeta(id: string): BackgroundJobMeta | null {
    const dir = this.resolveSafeJobDir(id);
    if (!dir) return null;
    const metaPath = path.join(dir, "meta.json");
    if (!fs.existsSync(metaPath)) return null;
    try {
      return JSON.parse(fs.readFileSync(metaPath, "utf-8")) as BackgroundJobMeta;
    } catch {
      return null;
    }
  }

  private writeMeta(meta: BackgroundJobMeta) {
    meta.updatedAt = Date.now();
    this.atomicWriteJson(path.join(this.jobDir(meta.id), "meta.json"), meta);
    this.broadcastJobUpdate(meta);
  }

  private readSavedPages(id: string): Record<string, string> {
    const p = path.join(this.jobDir(id), "pages.json");
    if (!fs.existsSync(p)) return {};
    try {
      return JSON.parse(fs.readFileSync(p, "utf-8")) as Record<string, string>;
    } catch {
      return {};
    }
  }

  private writeSavedPages(id: string, pages: Record<string, string>) {
    this.atomicWriteJson(path.join(this.jobDir(id), "pages.json"), pages);
  }

  public getJobResult(id: string): BackgroundJobResult | null {
    const dir = this.resolveSafeJobDir(id);
    if (!dir) return null;
    const p = path.join(dir, "result.json");
    if (!fs.existsSync(p)) return null;
    try {
      return JSON.parse(fs.readFileSync(p, "utf-8")) as BackgroundJobResult;
    } catch {
      return null;
    }
  }

  private writeJobResult(id: string, result: BackgroundJobResult) {
    this.atomicWriteJson(path.join(this.jobDir(id), "result.json"), result);
  }

  public initAndRecover(): void {
    // Clean stale temporary chunk upload sessions older than 6 hours
    try {
      if (fs.existsSync(this.uploadsTempDir)) {
        const cutoff = Date.now() - 6 * 60 * 60 * 1000;
        for (const entry of fs.readdirSync(this.uploadsTempDir, { withFileTypes: true })) {
          const full = path.join(this.uploadsTempDir, entry.name);
          try {
            const st = fs.statSync(full);
            if (st.mtimeMs < cutoff) {
              fs.rmSync(full, { recursive: true, force: true });
            }
          } catch {}
        }
      }
    } catch {}

    const all = this.listJobs();
    let recoveredCount = 0;
    for (const job of all) {
      if (job.status === "running") {
        job.status = "queued";
        job.currentPhaseLabel = "استئناف تلقائي بعد إعادة تشغيل الخادم من آخر صفحة محفوظة...";
        this.writeMeta(job);
        recoveredCount++;
      } else if (job.status === "queued") {
        recoveredCount++;
      }
    }
    if (recoveredCount > 0) {
      console.log(`[BackgroundJobs] Recovering ${recoveredCount} queued/interrupted conversion job(s) from disk.`);
      this.scheduleWorker();
    }
  }

  public initUploadSession(params: {
    fileName: string;
    fileSize: number;
    mimeType: string;
    direction?: "auto" | "rtl" | "ltr";
    diagramMode?: DiagramExtractionMode;
    pageRange?: JobPageRange;
    totalChunks: number;
    clientId?: string;
    clientIp?: string;
    clientDevice?: string;
  }): { uploadId: string; chunkSizeBytes: number } {
    if (!Number.isFinite(params.fileSize) || params.fileSize < 8) {
      throw new Error("حجم الملف غير صالح.");
    }
    if (params.fileSize > MAX_SERVER_UPLOAD_BYTES) {
      throw new Error("يتجاوز حجم الملف الحد الأقصى المدعوم للخادم (1 جيجابايت).");
    }
    const uploadId = `up_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const sessionDir = this.resolveSafeUploadSessionDir(uploadId);
    if (!sessionDir) throw new Error("تعذر تهيئة جلسة الرفع.");
    fs.mkdirSync(sessionDir, { recursive: true });
    fs.writeFileSync(path.join(sessionDir, "source.bin"), Buffer.alloc(0));
    this.atomicWriteJson(path.join(sessionDir, "session.json"), {
      uploadId,
      fileName: params.fileName || "document.pdf",
      mimeType: params.mimeType || "application/pdf",
      fileSize: params.fileSize,
      direction: params.direction === "rtl" || params.direction === "ltr" ? params.direction : "auto",
      diagramMode: normalizeDiagramMode(params.diagramMode),
      ...(params.pageRange ? { pageRange: params.pageRange } : {}),
      totalChunks: Math.max(1, Math.round(params.totalChunks || 1)),
      receivedChunks: [],
      receivedBytes: 0,
      createdAt: Date.now(),
      clientId: params.clientId,
      clientIp: params.clientIp,
      clientDevice: params.clientDevice,
    });
    return { uploadId, chunkSizeBytes: CHUNK_UPLOAD_PART_BYTES };
  }

  public appendUploadChunk(
    uploadId: string,
    chunkIndex: number,
    chunkData: Buffer,
    offset?: number
  ): { chunkIndex: number; receivedBytes: number } {
    const sessionDir = this.resolveSafeUploadSessionDir(uploadId);
    if (!sessionDir || !fs.existsSync(sessionDir)) {
      throw new Error("جلسة الرفع غير موجودة أو انتهت صلاحيتها.");
    }
    const metaPath = path.join(sessionDir, "session.json");
    const binPath = path.join(sessionDir, "source.bin");
    if (!fs.existsSync(metaPath) || !fs.existsSync(binPath)) {
      throw new Error("بيانات جلسة الرفع غير مكتملة.");
    }
    const session = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
      throw new Error("رقم الجزء المرفوع غير صالح.");
    }
    const writeOffset =
      typeof offset === "number" ? offset : chunkIndex * CHUNK_UPLOAD_PART_BYTES;
    if (!Number.isFinite(writeOffset) || writeOffset < 0) {
      throw new Error("موضع كتابة الجزء المرفوع غير صالح.");
    }
    const maxExpectedSessionBytes = Math.max(
      Number(session.fileSize || 0) + 1024 * 1024,
      CHUNK_UPLOAD_PART_BYTES
    );
    if (
      writeOffset + chunkData.byteLength > MAX_SERVER_UPLOAD_BYTES ||
      writeOffset + chunkData.byteLength > maxExpectedSessionBytes
    ) {
      throw new Error("يتجاوز موضع الجزء المرفوع الحجم المتوقع للملف أو الحد الأقصى المسموح به.");
    }

    const fd = fs.openSync(binPath, "r+");
    try {
      fs.writeSync(fd, chunkData, 0, chunkData.byteLength, writeOffset);
    } finally {
      fs.closeSync(fd);
    }

    const st = fs.statSync(binPath);
    if (!Array.isArray(session.receivedChunks)) session.receivedChunks = [];
    if (!session.receivedChunks.includes(chunkIndex)) {
      session.receivedChunks.push(chunkIndex);
    }
    session.receivedBytes = st.size;
    this.atomicWriteJson(metaPath, session);
    return { chunkIndex, receivedBytes: st.size };
  }

  public getUploadSessionInfo(
    uploadId: string
  ): { fileName: string; fileSize: number; receivedBytes: number; clientId?: string } | null {
    const sessionDir = this.resolveSafeUploadSessionDir(uploadId);
    if (!sessionDir || !fs.existsSync(sessionDir)) return null;
    const metaPath = path.join(sessionDir, "session.json");
    const binPath = path.join(sessionDir, "source.bin");
    if (!fs.existsSync(metaPath) || !fs.existsSync(binPath)) return null;
    const session = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
    const st = fs.statSync(binPath);
    return {
      fileName: String(session.fileName || "document.pdf"),
      fileSize: Number(session.fileSize || 0),
      receivedBytes: st.size,
      clientId: typeof session.clientId === "string" ? session.clientId : undefined,
    };
  }

  public completeUploadSession(uploadId: string): BackgroundJobMeta {
    const sessionDir = this.resolveSafeUploadSessionDir(uploadId);
    if (!sessionDir || !fs.existsSync(sessionDir)) {
      throw new Error("جلسة الرفع غير موجودة.");
    }
    const metaPath = path.join(sessionDir, "session.json");
    const binPath = path.join(sessionDir, "source.bin");
    if (!fs.existsSync(metaPath) || !fs.existsSync(binPath)) {
      throw new Error("تعذر العثور على ملف الرفع المكتمل.");
    }
    const session = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
    const st = fs.statSync(binPath);
    if (st.size < 8) {
      fs.rmSync(sessionDir, { recursive: true, force: true });
      throw new Error("الملف المرفوع فارغ أو تالف.");
    }

    // Validate file magic bytes before queueing
    const headerBuf = Buffer.alloc(Math.min(1024, st.size));
    const fd = fs.openSync(binPath, "r");
    try {
      fs.readSync(fd, headerBuf, 0, headerBuf.length, 0);
    } finally {
      fs.closeSync(fd);
    }
    const sigCheck = validateUploadedFileSignature(headerBuf, session.fileName, session.mimeType);
    if (!sigCheck.valid) {
      fs.rmSync(sessionDir, { recursive: true, force: true });
      throw new Error(sigCheck.error || "صيغة الملف غير صالحة أو تالفة.");
    }

    const job = this.createJobFromFilePath({
      sourceFilePath: binPath,
      fileSize: st.size,
      fileName: session.fileName,
      mimeType: sigCheck.detectedMime || session.mimeType,
      direction: session.direction,
      diagramMode: normalizeDiagramMode(session.diagramMode),
      pageRange: parseJobPageRange(session.pageRange),
      clientId: session.clientId,
      clientIp: session.clientIp,
      clientDevice: session.clientDevice,
    });

    try {
      fs.rmSync(sessionDir, { recursive: true, force: true });
    } catch {}

    return job;
  }

  public createJobFromFilePath(params: {
    sourceFilePath: string;
    fileSize: number;
    fileName: string;
    mimeType: string;
    direction?: "auto" | "rtl" | "ltr";
    diagramMode?: DiagramExtractionMode;
    pageRange?: JobPageRange;
    clientId?: string;
    clientIp?: string;
    clientDevice?: string;
  }): BackgroundJobMeta {
    const id = `job_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const dir = this.jobDir(id);
    fs.mkdirSync(dir, { recursive: true });
    fs.renameSync(params.sourceFilePath, path.join(dir, "source.bin"));

    const baseTitle = (params.fileName || "document").replace(/\.[^/.]+$/, "");
    const now = Date.now();
    const meta: BackgroundJobMeta = {
      id,
      fileName: params.fileName || "document.pdf",
      mimeType: params.mimeType || "application/pdf",
      fileSize: params.fileSize,
      status: "queued",
      createdAt: now,
      updatedAt: now,
      totalPages: 0,
      completedPages: 0,
      digitalPages: 0,
      ocrPages: 0,
      ...(params.pageRange ? { pageRange: params.pageRange } : {}),
      completedBatches: 0,
      totalBatches: 0,
      currentPhaseLabel: "في قائمة الانتظار — جاري فحص الصفحات وتحديد الأجزاء الرقمية...",
      percentage: 3,
      etaSeconds: null,
      direction: params.direction || "auto",
      diagramMode: normalizeDiagramMode(params.diagramMode),
      title: baseTitle,
      ...(params.clientId ? { clientId: params.clientId } : {}),
      ...(params.clientIp ? { clientIp: params.clientIp } : {}),
      ...(params.clientDevice ? { clientDevice: params.clientDevice } : {}),
    };

    this.writeMeta(meta);
    this.writeSavedPages(id, {});
    this.governance?.recordConversionEvent({
      jobId: meta.id,
      clientId: meta.clientId || "server_anon",
      ip: meta.clientIp || "unknown",
      deviceLabel: meta.clientDevice || "خادم الخلفية",
      fileName: meta.fileName,
      fileSize: meta.fileSize,
      mimeType: meta.mimeType,
      operation: "background-job",
      status: "started",
      pagesCount: 0,
      extractionMethod: "hybrid_background",
      startedAt: now,
    });
    this.scheduleWorker();
    return meta;
  }

  public createJobFromBuffer(params: {
    fileBuffer: Buffer;
    fileName: string;
    mimeType: string;
    direction?: "auto" | "rtl" | "ltr";
    diagramMode?: DiagramExtractionMode;
    pageRange?: JobPageRange;
    clientId?: string;
    clientIp?: string;
    clientDevice?: string;
  }): BackgroundJobMeta {
    const id = `job_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const dir = this.jobDir(id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "source.bin"), params.fileBuffer);

    const baseTitle = (params.fileName || "document").replace(/\.[^/.]+$/, "");
    const now = Date.now();
    const meta: BackgroundJobMeta = {
      id,
      fileName: params.fileName || "document.pdf",
      mimeType: params.mimeType || "application/pdf",
      fileSize: params.fileBuffer.byteLength,
      status: "queued",
      createdAt: now,
      updatedAt: now,
      totalPages: 0,
      completedPages: 0,
      digitalPages: 0,
      ocrPages: 0,
      ...(params.pageRange ? { pageRange: params.pageRange } : {}),
      completedBatches: 0,
      totalBatches: 0,
      currentPhaseLabel: "في قائمة الانتظار — جاري فحص الصفحات وتحديد الأجزاء الرقمية...",
      percentage: 3,
      etaSeconds: null,
      direction: params.direction || "auto",
      diagramMode: normalizeDiagramMode(params.diagramMode),
      title: baseTitle,
      ...(params.clientId ? { clientId: params.clientId } : {}),
      ...(params.clientIp ? { clientIp: params.clientIp } : {}),
      ...(params.clientDevice ? { clientDevice: params.clientDevice } : {}),
    };

    this.writeMeta(meta);
    this.writeSavedPages(id, {});
    this.governance?.recordConversionEvent({
      jobId: meta.id,
      clientId: meta.clientId || "server_anon",
      ip: meta.clientIp || "unknown",
      deviceLabel: meta.clientDevice || "خادم الخلفية",
      fileName: meta.fileName,
      fileSize: meta.fileSize,
      mimeType: meta.mimeType,
      operation: "background-job",
      status: "started",
      pagesCount: 0,
      extractionMethod: "hybrid_background",
      startedAt: now,
    });
    this.scheduleWorker();
    return meta;
  }

  public listJobs(filterClientId?: string): BackgroundJobMeta[] {
    if (!fs.existsSync(this.jobsRootDir)) return [];
    const entries = fs.readdirSync(this.jobsRootDir, { withFileTypes: true });
    const list: BackgroundJobMeta[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
      const meta = this.readMeta(entry.name);
      if (!meta) continue;
      if (filterClientId && meta.clientId && meta.clientId !== filterClientId) {
        continue;
      }
      if (filterClientId && !meta.clientId) {
        continue;
      }
      list.push(meta);
    }
    return list.sort((a, b) => b.createdAt - a.createdAt);
  }

  public getJobDetail(id: string): {
    meta: BackgroundJobMeta | null;
    result: BackgroundJobResult | null;
    partialMarkdown: string;
  } {
    const meta = this.readMeta(id);
    if (!meta) return { meta: null, result: null, partialMarkdown: "" };
    const result = this.getJobResult(id);
    let partialMarkdown = "";
    if (!result) {
      const saved = this.readSavedPages(id);
      const sortedNums = Object.keys(saved)
        .map(Number)
        .filter((n) => Number.isFinite(n))
        .sort((a, b) => a - b);
      partialMarkdown = sortedNums.map((n) => saved[String(n)]).filter(Boolean).join(`\n\n${PAGE_BREAK_MARKER}\n\n`);
    }
    return { meta, result, partialMarkdown };
  }

  public pauseOrCancelJob(id: string): BackgroundJobMeta | null {
    const meta = this.readMeta(id);
    if (!meta) return null;
    this.pausedJobIds.add(id);
    if (meta.status === "queued" || meta.status === "running") {
      meta.status = "paused";
      meta.currentPhaseLabel = `تم الإيقاف المؤقت — التقدم محفوظ (${meta.completedPages} من ${meta.totalPages || "?"} صفحة)`;
      meta.etaSeconds = null;
      this.writeMeta(meta);
      this.governance?.recordConversionEvent({
        jobId: meta.id,
        clientId: meta.clientId || "server_anon",
        ip: meta.clientIp || "unknown",
        deviceLabel: meta.clientDevice || "خادم الخلفية",
        fileName: meta.fileName,
        fileSize: meta.fileSize,
        mimeType: meta.mimeType,
        operation: "background-job",
        status: "paused",
        pagesCount: meta.completedPages || meta.totalPages || 0,
        extractionMethod: "hybrid_background",
        durationMs: meta.startedAt ? Date.now() - meta.startedAt : 0,
        startedAt: meta.createdAt,
      });
    }
    return meta;
  }

  public resumeJob(id: string): BackgroundJobMeta | null {
    const meta = this.readMeta(id);
    if (!meta) return null;
    this.pausedJobIds.delete(id);
    if (meta.status === "paused" || meta.status === "failed") {
      meta.status = "queued";
      meta.errorMessage = undefined;
      meta.currentPhaseLabel = `جاري الاستئناف من الصفحة ${meta.completedPages + 1}...`;
      this.writeMeta(meta);
      this.scheduleWorker();
    }
    return meta;
  }

  public deleteJob(id: string): boolean {
    const dir = this.resolveSafeJobDir(id);
    if (!dir) return false;
    const existing = this.readMeta(id);
    this.pausedJobIds.add(id);
    if (!fs.existsSync(dir)) return false;
    fs.rmSync(dir, { recursive: true, force: true });
    this.broadcastJobDeleted(id, existing?.clientId);
    return true;
  }

  private scheduleWorker() {
    if (this.stopped || this.workerScheduled || this.activeJobIds.size >= MAX_CONCURRENT_JOBS) return;
    this.workerScheduled = true;
    setImmediate(() => {
      this.workerScheduled = false;
      if (!this.stopped) {
        this.launchAvailableWorkers();
      }
    });
  }

  private pickNextFairJob(): BackgroundJobMeta | null {
    const queued = this.listJobs()
      .filter(
        (j) =>
          j.status === "queued" &&
          !this.pausedJobIds.has(j.id) &&
          !this.activeJobIds.has(j.id)
      )
      .sort((a, b) => a.createdAt - b.createdAt);

    if (queued.length === 0) return null;

    // Fair multi-user scheduling: prioritize a user who does not already have a running job
    const runningClientIds = new Set<string>();
    for (const activeId of this.activeJobIds) {
      const m = this.readMeta(activeId);
      if (m?.clientId) runningClientIds.add(m.clientId);
    }

    const otherUserJob = queued.find(
      (j) => j.clientId && !runningClientIds.has(j.clientId) && j.clientId !== this.lastServedClientId
    );
    if (otherUserJob) return otherUserJob;

    const nonRunningUserJob = queued.find(
      (j) => j.clientId && !runningClientIds.has(j.clientId)
    );
    return nonRunningUserJob || queued[0];
  }

  private launchAvailableWorkers() {
    while (!this.stopped && this.activeJobIds.size < MAX_CONCURRENT_JOBS) {
      const nextJob = this.pickNextFairJob();
      if (!nextJob) break;
      this.activeJobIds.add(nextJob.id);
      if (nextJob.clientId) {
        this.lastServedClientId = nextJob.clientId;
      }
      void this.runSingleJob(nextJob.id);
    }
  }

  private async runSingleJob(jobId: string) {
    try {
      await this.executeJob(jobId);
    } catch (err: any) {
      logServerError("backgroundJob.execute", err, { jobId });
      const current = this.readMeta(jobId);
      if (current && current.status !== "paused" && current.status !== "completed") {
        const safeErr = toSafeClientError(err, "حدث خطأ غير متوقع أثناء المعالجة. يمكنك استئناف المهمة من آخر صفحة محفوظة.");
        current.status = "failed";
        current.errorMessage = safeErr;
        current.currentPhaseLabel = `توقف عند الصفحة ${current.completedPages}: ${safeErr}`;
        current.etaSeconds = null;
        this.writeMeta(current);
        this.governance?.recordConversionEvent({
          jobId: current.id,
          clientId: current.clientId || "server_anon",
          ip: current.clientIp || "unknown",
          deviceLabel: current.clientDevice || "خادم الخلفية",
          fileName: current.fileName,
          fileSize: current.fileSize,
          mimeType: current.mimeType,
          operation: "background-job",
          status: "failed",
          pagesCount: current.completedPages || current.totalPages || 0,
          extractionMethod: "hybrid_background",
          durationMs: current.startedAt ? Date.now() - current.startedAt : 0,
          errorMessage: safeErr,
          startedAt: current.createdAt,
        });
      }
    } finally {
      this.activeJobIds.delete(jobId);
      if (!this.stopped) {
        this.scheduleWorker();
      }
    }
  }

  private isPaused(id: string): boolean {
    if (this.pausedJobIds.has(id)) return true;
    const meta = this.readMeta(id);
    return !meta || meta.status === "paused";
  }

  private async callFreeVisionModel(
    inlineBase64: string,
    mimeType: string,
    fileName: string,
    pageNumbers: number[],
    underlineHints: PageDetectedUnderlines[],
    diagramMode: DiagramExtractionMode = "auto"
  ): Promise<string> {
    const ai = this.getGeminiClient();
    const pageRangeLabel =
      pageNumbers.length === 1
        ? `Page ${pageNumbers[0]}`
        : `Pages ${pageNumbers[0]}-${pageNumbers[pageNumbers.length - 1]}`;

    const safeDiagramMode = normalizeDiagramMode(diagramMode);
    const systemInstruction = buildUnifiedTranscriptionSystemPrompt({ diagramMode: safeDiagramMode });
    const userPrompt = buildUnifiedTranscriptionUserPrompt({
      fileName,
      pageRangeLabel,
      underlineHints,
      diagramMode: safeDiagramMode,
    });

    const waitMs = sharedModelPool.getEarliestReadyWaitMs();
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, Math.min(65000, waitMs + 1000)));
    }

    const timeoutMs = safeDiagramMode === "off" ? 75000 : 120000;

    let visionMimeType = mimeType;
    let visionDataBase64 = inlineBase64;
    if (mimeType === "application/pdf" && pageNumbers.length === 1) {
      const highResScan = await extractHighResSinglePageImageForVision(Buffer.from(inlineBase64, "base64"));
      if (highResScan) {
        visionMimeType = highResScan.mimeType;
        visionDataBase64 = highResScan.buffer.toString("base64");
      }
    }

    const outcome = await executeWithModelPool({
      ai,
      maxRounds: 4,
      timeoutMs,
      respectCooldownGate: false,
      pauseBetweenRounds: true,
      pauseBetweenModelsMs: 0,
      buildTimeoutMessage: (modelName) => `Timeout after ${Math.round(timeoutMs / 1000)}s on ${modelName}`,
      generateForModel: async (modelName, client) => {
        const response = await client.models.generateContent({
          model: modelName,
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType: visionMimeType,
                    data: visionDataBase64,
                  },
                },
                { text: userPrompt },
              ],
            },
          ],
          config: {
            systemInstruction,
            ...buildSafeThinkingConfig(modelName),
            maxOutputTokens: 65536,
          },
        });
        if (!(response?.text || "").trim()) {
          throw new Error(`Empty response from ${modelName}`);
        }
        return response;
      },
    });

    if (outcome.kind === "success") {
      const trimmed = outcome.responseText.trim();
      if (/^```markdown\b/i.test(trimmed)) {
        return trimmed.replace(/^```markdown\s*/i, "").replace(/```\s*$/i, "").trim();
      }
      if (trimmed.startsWith("```") && !/^```(?:diagram-svg|svg)\b/i.test(trimmed) && trimmed.endsWith("```")) {
        return trimmed.replace(/^```[a-z]*\s*/i, "").replace(/```\s*$/i, "").trim();
      }
      return trimmed;
    }

    const lastError = outcome.kind === "failed" ? outcome.lastError : null;
    throw lastError instanceof Error
      ? lastError
      : new Error("تعذر تفريغ الدفعة مؤقتاً بسبب ضغط الخدمة.");
  }

  private async executeJob(id: string): Promise<void> {
    const meta = this.readMeta(id);
    if (!meta) return;

    const sourcePath = path.join(this.jobDir(id), "source.bin");
    if (!fs.existsSync(sourcePath)) {
      throw new Error("ملف المصدر غير موجود على القرص.");
    }

    let fileBuffer: Buffer | null = fs.readFileSync(sourcePath);
    const startedAt = meta.startedAt || Date.now();
    meta.status = "running";
    meta.startedAt = startedAt;
    meta.errorMessage = undefined;
    meta.currentPhaseLabel = "جاري فحص الصفحات وفرز النصوص الرقمية عن الصفحات المصوّرة...";
    this.writeMeta(meta);

    const savedPages = this.readSavedPages(id);
    const isPdf =
      meta.mimeType === "application/pdf" ||
      fileBuffer.subarray(0, 4).toString("ascii").startsWith("%PDF");
    const isImage =
      meta.mimeType.startsWith("image/") ||
      /\.(png|jpg|jpeg|webp|bmp)$/i.test(meta.fileName);

    let totalPages = 1;
    let digitalCount = 0;
    let ocrCount = 0;
    let detectedUnderlines: PageDetectedUnderlines[] = [];

    const diagramMode = normalizeDiagramMode(meta.diagramMode);

    if (isImage) {
      totalPages = 1;
      meta.totalPages = 1;
      meta.ocrPages = 1;
      meta.digitalPages = 0;
      meta.totalBatches = 1;
      meta.etaSeconds = 9;
      meta.currentPhaseLabel = "تحويل الصورة ضوئياً بدقة فائقة...";
      this.writeMeta(meta);

      if (!savedPages["1"]) {
        if (this.isPaused(id)) return;
        if (this.governance && !this.governance.getSiteControls().featureFlags.allowOcrFallback) {
          throw new Error("تم تعطيل معالجة الصور و OCR بالذكاء الاصطناعي مؤقتاً من قِبل المشرف.");
        }
        const mime = meta.mimeType.startsWith("image/") ? meta.mimeType : "image/png";
        let md = await this.callFreeVisionModel(
          fileBuffer.toString("base64"),
          mime,
          meta.fileName,
          [1],
          [],
          diagramMode
        );
        if (diagramMode !== "off" && md.includes("DIAGRAM_CROP")) {
          const cropped = await resolveDiagramCropDirectivesInMarkdown(md, fileBuffer, mime).catch(() => null);
          if (cropped) md = cropped.markdown;
        }
        savedPages["1"] = md;
        this.writeSavedPages(id, savedPages);
      }
      fileBuffer = null;
      digitalCount = 0;
      ocrCount = 1;
      meta.completedPages = 1;
      meta.completedBatches = 1;
      meta.percentage = 90;
      this.writeMeta(meta);
    } else if (isPdf) {
      // Phase 1: Unified Single-Pass Coordinate-Aware Triage (Text + RTL Tables + Gap Spaces + Vector Underlines)
      let rawPageTexts: string[] = [];
      let structuredPageMarkdowns: Array<string | null> = [];

      const structured = await extractPdfStructure(fileBuffer).catch(() => null);
      if (structured && structured.pages.length > 0) {
        totalPages = structured.totalPages;
        detectedUnderlines = structured.underlinePages;
        rawPageTexts = structured.pages.map((p) => p.rawText);
        structuredPageMarkdowns = structured.pages.map((p) => p.markdownText);
      } else {
        // Fallback if pdfjs coordinate structure was empty
        const parser = new PDFParse({ data: new Uint8Array(fileBuffer) });
        try {
          let underlineTimer: ReturnType<typeof setTimeout> | undefined;
          const [parsed, underlineRes] = await Promise.all([
            parser.getText({ lineThreshold: 4 }),
            Promise.race([
              detectPdfUnderlines(fileBuffer).catch(() => ({ pages: [], totalUnderlines: 0 })),
              new Promise<{ pages: PageDetectedUnderlines[]; totalUnderlines: number }>((resolve) => {
                underlineTimer = setTimeout(() => resolve({ pages: [], totalUnderlines: 0 }), 6000);
              }),
            ]).finally(() => {
              if (underlineTimer) clearTimeout(underlineTimer);
            }),
          ]);
          detectedUnderlines = underlineRes.pages || [];
          rawPageTexts =
            parsed.pages && parsed.pages.length > 0
              ? parsed.pages.map((p) => p.text)
              : [parsed.text || ""];
          totalPages = Math.max(rawPageTexts.length, parsed.total || 1);
          structuredPageMarkdowns = rawPageTexts.map(() => null);
        } finally {
          await parser.destroy();
        }
      }

      const underlineMap = new Map<number, string[]>();
      for (const u of detectedUnderlines) {
        if (u.underlinedPhrases.length > 0) underlineMap.set(u.pageNumber, u.underlinedPhrases);
      }

      const repeatedBanners = detectRepeatedPageBanners(rawPageTexts);
      const rangeStart = meta.pageRange
        ? Math.max(1, Math.min(totalPages, meta.pageRange.startPage))
        : 1;
      const rangeEnd = meta.pageRange
        ? Math.max(rangeStart, Math.min(totalPages, meta.pageRange.endPage))
        : totalPages;
      const targetPageCount = rangeEnd - rangeStart + 1;

      const ocrPageNumbers: number[] = [];
      for (let p = rangeStart; p <= rangeEnd; p++) {
        const rawText = rawPageTexts[p - 1] || "";
        const prebuiltMd = structuredPageMarkdowns[p - 1];
        if (isPageDigitalClean(rawText, repeatedBanners)) {
          digitalCount++;
          if (!savedPages[String(p)]) {
            const rawMd =
              prebuiltMd && prebuiltMd.trim().length > 0
                ? prebuiltMd
                : formatDigitalPageToMarkdown(rawText, underlineMap.get(p) || []);
            savedPages[String(p)] = stripRepeatedBannerLines(rawMd, repeatedBanners);
          }
        } else {
          ocrCount++;
          if (!savedPages[String(p)]) {
            ocrPageNumbers.push(p);
          }
        }
      }

      // Persist all instantaneously extracted digital pages immediately
      this.writeSavedPages(id, savedPages);

      const maxPagesLimit = this.governance?.getSiteControls().globalLimits.maxPagesPerConversion || 0;
      if (maxPagesLimit > 0 && targetPageCount > maxPagesLimit) {
        throw new Error(
          `يتجاوز عدد الصفحات المطلوبة (${targetPageCount} صفحة) الحد الأقصى المسموح به من الإدارة (${maxPagesLimit} صفحة).`
        );
      }

      const adaptiveBatchSize =
        diagramMode !== "off"
          ? ocrPageNumbers.length <= 20
            ? 1
            : 2
          : ocrPageNumbers.length > 40
          ? 5
          : ocrPageNumbers.length > 16
          ? 4
          : 3;
      const batches = batchScannedPageNumbers(ocrPageNumbers, adaptiveBatchSize);
      meta.totalPages = targetPageCount;
      meta.digitalPages = digitalCount;
      meta.ocrPages = ocrCount;
      meta.completedPages = Object.keys(savedPages).filter((k) => {
        const n = Number(k);
        return savedPages[k] !== undefined && n >= rangeStart && n <= rangeEnd;
      }).length;
      meta.totalBatches = batches.length;
      meta.completedBatches = 0;
      meta.percentage =
        targetPageCount > 0
          ? Math.max(12, Math.round((meta.completedPages / targetPageCount) * 85))
          : 50;
      // Set an immediate, calibrated ETA right after Phase 1 triage before batch 1 even finishes
      meta.etaSeconds =
        batches.length === 0
          ? 2
          : Math.max(
              6,
              Math.round(
                batches.length * (adaptiveBatchSize === 5 ? 9.5 : adaptiveBatchSize === 4 ? 8.5 : 7.5) + 2
              )
            );
      meta.currentPhaseLabel =
        ocrPageNumbers.length === 0
          ? `تم استخراج جميع الصفحات الرقمية (${digitalCount}/${totalPages}) مباشرةً بأقصى سرعة`
          : `فرز الصفحات: ${digitalCount} رقمية فورية · ${ocrPageNumbers.length} مصوّرة عبر ${batches.length} دفعات`;
      this.writeMeta(meta);

      if (
        ocrPageNumbers.length > 0 &&
        this.governance &&
        !this.governance.getSiteControls().featureFlags.allowOcrFallback
      ) {
        throw new Error(
          "تم تعطيل التعرف البصري بالذكاء الاصطناعي (OCR) من قِبل المشرف؛ الملف يحتوي على صفحات مصوّرة غير رقمية."
        );
      }

      // Phase 2: Only load pdf-lib PDFDocument when scanned pages actually require splitting for Vision OCR!
      if (batches.length > 0) {
        let srcPdf: PDFDocument | null = await PDFDocument.load(fileBuffer, { ignoreEncryption: true });
        totalPages = Math.max(totalPages, srcPdf.getPageCount());
        fileBuffer = null; // Free raw Buffer immediately once PDFDocument holds parsed pages

        const batchDurations: number[] = [];
        for (let bIdx = 0; bIdx < batches.length; bIdx++) {
          if (this.isPaused(id)) return;

          const batchPages = batches[bIdx];
          const rangeLabel =
            batchPages.length === 1
              ? `${batchPages[0]}`
              : `${batchPages[0]}-${batchPages[batchPages.length - 1]}`;

          meta.currentPageRange = rangeLabel;
          meta.currentPhaseLabel = `تفريغ الصفحات المصوّرة (${rangeLabel}) من إجمالي ${totalPages} صفحة (الدفعة ${bIdx + 1}/${batches.length})...`;
          this.writeMeta(meta);

          const batchStart = Date.now();
          await this.processPdfPageBatchWithBisection(
            srcPdf,
            batchPages,
            savedPages,
            underlineMap,
            meta.fileName,
            diagramMode
          );
          batchDurations.push(Date.now() - batchStart);

          // Save after every batch so tab/browser shutdown never loses progress
          this.writeSavedPages(id, savedPages);

          const doneCount = Object.keys(savedPages).filter((k) => savedPages[k] !== undefined).length;
          const avgBatchMs =
            batchDurations.reduce((a, b) => a + b, 0) / Math.max(1, batchDurations.length);
          const remainingBatches = batches.length - (bIdx + 1);
          const etaSec = remainingBatches > 0 ? Math.ceil((remainingBatches * (avgBatchMs + 500)) / 1000) : 2;

          meta.completedBatches = bIdx + 1;
          meta.completedPages = doneCount;
          meta.percentage = Math.min(92, Math.max(15, Math.round((doneCount / Math.max(1, totalPages)) * 90)));
          meta.etaSeconds = etaSec;
          this.writeMeta(meta);

          // Adaptive pacing: zero artificial 2s stall when multiple free models are ready
          if (bIdx < batches.length - 1) {
            const readyWait = sharedModelPool.getEarliestReadyWaitMs();
            const delayMs = readyWait > 0 ? Math.min(2000, readyWait + 150) : 250;
            await new Promise((r) => setTimeout(r, delayMs));
          }
        }
        srcPdf = null;
      } else {
        fileBuffer = null;
      }
    } else {
      throw new Error("نوع الملف غير مدعوم للمعالجة الخلفية على الخادم. يرجى رفع ملف PDF أو صورة.");
    }

    if (this.isPaused(id)) return;

    // Phase 3: Merge, Normalize Arabic, Apply Underlines, Run Strict QA & Persist Result
    meta.currentPhaseLabel = "التدقيق اللغوي والقرآني النهائي وبناء بنية Word المحسّنة...";
    meta.percentage = 96;
    meta.etaSeconds = 1;
    this.writeMeta(meta);

    const underlineByPage = new Map<number, string[]>();
    for (const u of detectedUnderlines) {
      if (u.underlinedPhrases.length > 0) {
        underlineByPage.set(u.pageNumber, u.underlinedPhrases);
      }
    }

    const finalRangeStart = meta.pageRange
      ? Math.max(1, Math.min(totalPages, meta.pageRange.startPage))
      : 1;
    const finalRangeEnd = meta.pageRange
      ? Math.max(finalRangeStart, Math.min(totalPages, meta.pageRange.endPage))
      : totalPages;
    const effectiveTotalPages = isPdf ? finalRangeEnd - finalRangeStart + 1 : totalPages;

    const orderedPages: string[] = [];
    for (let p = finalRangeStart; p <= finalRangeEnd; p++) {
      let pageMd = (savedPages[String(p)] || "").trim();
      if (!pageMd) continue;
      const shieldedPage = protectDiagramBlocks(pageMd);
      let prosePage = shieldedPage.masked;
      prosePage = normalizeCombiningUnderlines(prosePage);
      prosePage = toStandardArabicCore(prosePage);
      prosePage = polishBilingualBoundariesCore(prosePage);
      const pageUnderlines =
        underlineByPage.get(p) ||
        (effectiveTotalPages === 1 && detectedUnderlines.length > 0
          ? detectedUnderlines.flatMap((u) => u.underlinedPhrases)
          : []);
      if (pageUnderlines.length > 0) {
        prosePage = applyVerifiedUnderlinesToPageText(prosePage, pageUnderlines, false);
      }
      pageMd = restoreDiagramBlocks(prosePage, shieldedPage.vault);
      orderedPages.push(pageMd);
    }

    const merged = orderedPages.join(`\n\n${PAGE_BREAK_MARKER}\n\n`);

    const qaRefined = runFullRefinementPipeline(merged);
    const finalMarkdown = sanitizeMarkdownOutput(qaRefined.markdown || merged);
    const plainText = markdownToPlainTextCore(finalMarkdown);
    const diagramStats = countDiagramsInMarkdown(finalMarkdown);
    totalPages = effectiveTotalPages;
    const isRtl =
      meta.direction === "rtl"
        ? true
        : meta.direction === "ltr"
        ? false
        : isRightToLeftTextCore(plainText || finalMarkdown);

    let docTitle = meta.title || meta.fileName.replace(/\.[^/.]+$/, "");
    const hMatch = finalMarkdown.match(/^#+\s+(.+)$/m);
    if (hMatch && hMatch[1]) {
      const candidate = hMatch[1]
        .replace(/<\/?(?:u|ins|mark|sup|sub|s)(?:\s[^>]*)?>/gi, "")
        .replace(/[*_#`]/g, "")
        .trim();
      if (candidate.length > 2 && candidate.length < 90) {
        docTitle = candidate;
      }
    }

    const result: BackgroundJobResult = {
      title: docTitle,
      detectedLanguage: qaRefined.detectedLanguage,
      textDirection: isRtl ? "rtl" : "ltr",
      totalPages,
      pageCountEstimate: totalPages,
      totalChunksProcessed: Math.max(1, meta.totalBatches),
      hasArabicText: /[\u0600-\u06FF]/.test(plainText || finalMarkdown),
      hasTables: finalMarkdown.includes("|"),
      hasMathOrScience: /\$|\\frac|\\sqrt|\\vec/.test(finalMarkdown),
      hasHandwriting: ocrCount > 0,
      hasDiagrams: diagramStats.total > 0,
      diagramsCount: diagramStats.total,
      markdown: finalMarkdown,
      plainText,
      sourceExtractText: finalMarkdown,
      fileName: meta.fileName,
      fileSize: meta.fileSize,
      conversionDurationMs: Date.now() - startedAt,
      isAutoAudited: true,
      autoFixedCount: qaRefined.autoFixedCount,
      fixedItemsSummary: [
        digitalCount > 0
          ? `استخراج رقمي فوري مباشر لـ ${digitalCount} صفحة (صفر استهلاك للحصة)`
          : `تفريغ بصري فائق الدقة لـ ${ocrCount} صفحة`,
        ...(diagramStats.total > 0
          ? [`استخراج وإعادة رسم ${diagramStats.total} شكلاً ورسماً توضيحياً بدقة عالية`]
          : []),
        `الاستخراج البنيوي وتوحيد الجداول والفقرات (تطابق ${qaRefined.fidelitySummary.wordFidelityRatio}%)`,
        qaRefined.qaReport.verdictArabic,
      ],
      digitalPagesCount: digitalCount,
      ocrPagesCount: ocrCount,
    };

    this.writeJobResult(id, result);

    meta.status = "completed";
    meta.completedAt = Date.now();
    meta.completedPages = totalPages;
    meta.percentage = 100;
    meta.etaSeconds = 0;
    meta.title = docTitle;
    meta.currentPhaseLabel = `اكتمل التحويل بنجاح (${totalPages} صفحة)`;
    this.writeMeta(meta);

    const wordsCount = plainText.trim() ? plainText.trim().split(/\s+/).length : 0;
    const extractionMethod =
      digitalCount > 0 && ocrCount === 0
        ? "direct_digital_extraction"
        : digitalCount > 0 && ocrCount > 0
        ? "hybrid_digital_ocr"
        : "vision_ocr";

    this.governance?.recordConversionEvent({
      jobId: meta.id,
      clientId: meta.clientId || "server_anon",
      ip: meta.clientIp || "unknown",
      deviceLabel: meta.clientDevice || "خادم الخلفية",
      fileName: meta.fileName,
      fileSize: meta.fileSize,
      mimeType: meta.mimeType,
      operation: "background-job",
      status: "completed",
      pagesCount: totalPages,
      wordsCount,
      charsCount: finalMarkdown.length,
      extractionMethod,
      durationMs: Date.now() - startedAt,
      startedAt: meta.createdAt,
      completedAt: meta.completedAt,
    });
  }

  private async processPdfPageBatchWithBisection(
    srcPdf: PDFDocument,
    pageNumbers: number[],
    savedPages: Record<string, string>,
    underlineMap: Map<number, string[]>,
    fileName: string,
    diagramMode: DiagramExtractionMode = "auto"
  ): Promise<void> {
    const subDoc = await PDFDocument.create();
    const zeroBased = pageNumbers.map((p) => p - 1);
    const copied = await subDoc.copyPages(srcPdf, zeroBased);
    for (const page of copied) subDoc.addPage(page);

    const bytes = await subDoc.save();
    const subBuffer = Buffer.from(bytes);
    const base64 = subBuffer.toString("base64");

    // Auto-bisect oversized chunks before hitting payload limits
    if (base64.length > 14 * 1024 * 1024 && pageNumbers.length > 1) {
      const mid = Math.ceil(pageNumbers.length / 2);
      await this.processPdfPageBatchWithBisection(
        srcPdf,
        pageNumbers.slice(0, mid),
        savedPages,
        underlineMap,
        fileName,
        diagramMode
      );
      await this.processPdfPageBatchWithBisection(
        srcPdf,
        pageNumbers.slice(mid),
        savedPages,
        underlineMap,
        fileName,
        diagramMode
      );
      return;
    }

    const hints = pageNumbers.map((p) => ({
      pageNumber: p,
      underlinedPhrases: underlineMap.get(p) || [],
    }));

    let batchMarkdown = await this.callFreeVisionModel(
      base64,
      "application/pdf",
      fileName,
      pageNumbers,
      hints,
      diagramMode
    );

    if (diagramMode !== "off" && batchMarkdown.includes("DIAGRAM_CROP")) {
      const cropped = await resolveDiagramCropDirectivesInMarkdown(
        batchMarkdown,
        subBuffer,
        "application/pdf"
      ).catch(() => null);
      if (cropped) {
        batchMarkdown = cropped.markdown;
      }
    }

    const rawSplits = batchMarkdown
      .split(/\n*---PAGE_BREAK---\n*/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const substantiveChars = (batchMarkdown || "")
      .replace(/---PAGE_BREAK---|\s+/g, "")
      .length;
    const isMissingPageBreaksAndThin =
      pageNumbers.length > 1 &&
      rawSplits.length === 1 &&
      substantiveChars < pageNumbers.length * 100;

    if (
      pageNumbers.length > 1 &&
      (substantiveChars < pageNumbers.length * 45 || isMissingPageBreaksAndThin)
    ) {
      console.warn(
        `[BackgroundJob] Sparse/incomplete multi-page OCR output (${substantiveChars} chars, ${rawSplits.length}/${pageNumbers.length} splits). Bisecting batch for full fidelity.`
      );
      const mid = Math.ceil(pageNumbers.length / 2);
      await this.processPdfPageBatchWithBisection(
        srcPdf,
        pageNumbers.slice(0, mid),
        savedPages,
        underlineMap,
        fileName,
        diagramMode
      );
      await this.processPdfPageBatchWithBisection(
        srcPdf,
        pageNumbers.slice(mid),
        savedPages,
        underlineMap,
        fileName,
        diagramMode
      );
      return;
    }

    if (pageNumbers.length === 1) {
      savedPages[String(pageNumbers[0])] = batchMarkdown;
    } else if (rawSplits.length >= pageNumbers.length) {
      for (let i = 0; i < pageNumbers.length - 1; i++) {
        savedPages[String(pageNumbers[i])] = rawSplits[i] || "";
      }
      // Never discard trailing sections if an extra PAGE_BREAK (e.g. mid-page exam break) was emitted
      savedPages[String(pageNumbers[pageNumbers.length - 1])] = rawSplits
        .slice(pageNumbers.length - 1)
        .join(`\n\n${PAGE_BREAK_MARKER}\n\n`);
    } else {
      // Preserve complete batch content inside first slot if model omitted inner PAGE_BREAK tags
      savedPages[String(pageNumbers[0])] = batchMarkdown;
      for (let i = 1; i < pageNumbers.length; i++) {
        savedPages[String(pageNumbers[i])] = "";
      }
    }
  }
}

export function registerBackgroundJobRoutes(
  app: Express,
  projectRoot: string,
  getGeminiClient: () => GoogleGenAI,
  adminAuth?: { isAuthenticated: (req: Request) => boolean }
): BackgroundJobManager {
  const manager = new BackgroundJobManager(projectRoot, getGeminiClient);
  manager.initAndRecover();

  const resolveCaller = (req: Request): { clientId?: string; isAdmin: boolean } => {
    const isAdmin = Boolean(adminAuth?.isAuthenticated(req));
    const governance = manager.getGovernanceManager();
    if (governance) {
      const identity = governance.extractClientIdentity(req);
      return { clientId: identity.clientId, isAdmin };
    }
    const headerClient = typeof req.headers["x-client-id"] === "string"
      ? req.headers["x-client-id"].trim().slice(0, 80)
      : undefined;
    return { clientId: headerClient || undefined, isAdmin };
  };

  const canAccessJob = (
    meta: BackgroundJobMeta | null,
    caller: { clientId?: string; isAdmin: boolean }
  ): boolean => {
    if (!meta) return false;
    if (caller.isAdmin) return true;
    if (!meta.clientId) return !caller.clientId;
    return Boolean(caller.clientId && meta.clientId === caller.clientId);
  };

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, manager.getUploadsTempDir()),
      filename: (_req, _file, cb) =>
        cb(null, `direct_${Date.now()}_${crypto.randomBytes(4).toString("hex")}.bin`),
    }),
    limits: { fileSize: MAX_SERVER_UPLOAD_BYTES },
  });

  // Resumable Multi-Chunk Upload API (bypasses Cloud Run/proxy ~32MB HTTP request cap for multi-volume/merged PDFs up to 1GB)
  app.post("/api/jobs/upload/init", (req: Request, res: Response) => {
    try {
      const fileName = String(req.body?.fileName || "document.pdf");
      const fileSize = Number(req.body?.fileSize || 0);
      const mimeType = String(req.body?.mimeType || "application/pdf");
      const directionRaw = String(req.body?.direction || "auto");
      const direction =
        directionRaw === "rtl" || directionRaw === "ltr" ? directionRaw : "auto";
      const diagramMode = normalizeDiagramMode(req.body?.diagramMode);
      const pageRange = parseJobPageRange(req.body?.pageRange);
      const totalChunks = Math.max(1, Number(req.body?.totalChunks || 1));

      if (!Number.isFinite(fileSize) || fileSize < 8) {
        return res.status(400).json({ success: false, error: "يرجى إرفاق ملف PDF أو صورة صالحة." });
      }

      const governance = manager.getGovernanceManager();
      const identity = governance?.extractClientIdentity(req);
      const caller = resolveCaller(req);
      if (governance && identity) {
        const authz = governance.checkActionAllowed(identity, "background_job", {
          fileSizeBytes: fileSize,
          fileName,
          operation: "background-job",
        });
        if (!authz.allowed) {
          return res.status(authz.status).json({
            success: false,
            blocked: true,
            blockScope: authz.blockScope,
            error: authz.error,
          });
        }
      }

      const session = manager.initUploadSession({
        fileName,
        fileSize,
        mimeType,
        direction,
        diagramMode,
        pageRange,
        totalChunks,
        clientId: identity?.clientId || caller.clientId,
        ...(identity
          ? {
              clientIp: identity.ip,
              clientDevice: identity.deviceLabel,
            }
          : {}),
      });

      return res.json({ success: true, ...session });
    } catch (err: any) {
      logServerError("jobs.upload.init", err);
      return res.status(400).json({
        success: false,
        error: toSafeClientError(err, "تعذر تهيئة رفع الملف الكبير."),
      });
    }
  });

  app.post(
    "/api/jobs/upload/chunk",
    express.raw({ type: "*/*", limit: "24mb" }),
    (req: Request, res: Response) => {
      try {
        const uploadId = String(req.headers["x-upload-id"] || req.query.uploadId || "");
        const chunkIndex = Number(req.headers["x-chunk-index"] ?? req.query.chunkIndex ?? 0);
        const offsetHeader = req.headers["x-chunk-offset"] ?? req.query.offset;
        const offset =
          offsetHeader !== undefined && offsetHeader !== ""
            ? Number(offsetHeader)
            : undefined;
        const chunkBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || "");

        if (!uploadId || !Number.isFinite(chunkIndex) || chunkIndex < 0) {
          return res.status(400).json({ success: false, error: "معرف جلسة الرفع أو الجزء غير صالح." });
        }
        if (chunkBuf.byteLength === 0) {
          return res.status(400).json({ success: false, error: "محتوى الجزء المرفوع فارغ." });
        }

        const caller = resolveCaller(req);
        const sessionInfo = manager.getUploadSessionInfo(uploadId);
        if (sessionInfo?.clientId && !caller.isAdmin && sessionInfo.clientId !== caller.clientId) {
          return res.status(403).json({ success: false, error: "غير مصرح لك بالوصول إلى جلسة الرفع هذه." });
        }

        const progress = manager.appendUploadChunk(uploadId, chunkIndex, chunkBuf, offset);
        return res.json({ success: true, ...progress });
      } catch (err: any) {
        logServerError("jobs.upload.chunk", err);
        return res.status(400).json({
          success: false,
          error: toSafeClientError(err, "فشل حفظ جزء الملف."),
        });
      }
    }
  );

  app.post("/api/jobs/upload/complete", (req: Request, res: Response) => {
    try {
      const uploadId = String(req.body?.uploadId || "");
      if (!uploadId) {
        return res.status(400).json({ success: false, error: "معرف جلسة الرفع مطلوب." });
      }
      const info = manager.getUploadSessionInfo(uploadId);
      const caller = resolveCaller(req);
      if (info?.clientId && !caller.isAdmin && info.clientId !== caller.clientId) {
        return res.status(403).json({ success: false, error: "غير مصرح لك بإكمال جلسة الرفع هذه." });
      }
      const governance = manager.getGovernanceManager();
      const identity = governance?.extractClientIdentity(req);
      if (info && governance && identity) {
        const authz = governance.checkActionAllowed(identity, "background_job", {
          fileSizeBytes: Math.max(info.fileSize, info.receivedBytes),
          fileName: info.fileName,
          operation: "background-job",
        });
        if (!authz.allowed) {
          return res.status(authz.status).json({
            success: false,
            blocked: true,
            blockScope: authz.blockScope,
            error: authz.error,
          });
        }
      }
      const job = manager.completeUploadSession(uploadId);
      return res.status(201).json({ success: true, job });
    } catch (err: any) {
      logServerError("jobs.upload.complete", err);
      return res.status(400).json({
        success: false,
        error: toSafeClientError(err, "تعذر إكمال تجميع الملف."),
      });
    }
  });

  app.post("/api/jobs", upload.single("file"), async (req: Request, res: Response) => {
    let tempUploadedPath: string | undefined;
    try {
      let fileBuffer: Buffer | null = null;
      let fileName = "document.pdf";
      let mimeType = "application/pdf";
      let fileSize = 0;
      const directionRaw = String(req.body?.direction || "auto");
      const direction =
        directionRaw === "rtl" || directionRaw === "ltr" ? directionRaw : "auto";
      const diagramMode = normalizeDiagramMode(req.body?.diagramMode);
      const pageRange = parseJobPageRange(req.body?.pageRange);

      if (req.file && req.file.path) {
        tempUploadedPath = req.file.path;
        fileSize = req.file.size;
        const rawName = req.file.originalname || "document.pdf";
        if (!/[^\u0000-\u00FF]/.test(rawName)) {
          const utf8Candidate = Buffer.from(rawName, "latin1").toString("utf8");
          if (
            utf8Candidate &&
            !utf8Candidate.includes("\uFFFD") &&
            Buffer.from(utf8Candidate, "utf8").toString("latin1") === rawName
          ) {
            fileName = utf8Candidate;
          } else {
            fileName = rawName;
          }
        } else {
          fileName = rawName;
        }
        mimeType = req.file.mimetype || "application/pdf";
      } else if (req.file && req.file.buffer) {
        fileBuffer = req.file.buffer;
        fileSize = fileBuffer.byteLength;
        fileName = req.file.originalname || "document.pdf";
        mimeType = req.file.mimetype || "application/pdf";
      } else if (typeof req.body?.fileBase64 === "string" && req.body.fileBase64.length > 0) {
        const clean = req.body.fileBase64.replace(/^data:[^;]+;base64,/, "");
        fileBuffer = Buffer.from(clean, "base64");
        fileSize = fileBuffer.byteLength;
        fileName = String(req.body.fileName || "document.pdf");
        mimeType = String(req.body.mimeType || "application/pdf");
      }

      if (fileSize < 8) {
        if (tempUploadedPath) {
          try { fs.rmSync(tempUploadedPath, { force: true }); } catch {}
        }
        return res.status(400).json({
          success: false,
          error: "يرجى إرفاق ملف PDF أو صورة صالحة.",
        });
      }

      // Validate file magic bytes before queueing
      let headerBuf: Buffer;
      if (tempUploadedPath) {
        headerBuf = Buffer.alloc(Math.min(1024, fileSize));
        const fd = fs.openSync(tempUploadedPath, "r");
        try {
          fs.readSync(fd, headerBuf, 0, headerBuf.length, 0);
        } finally {
          fs.closeSync(fd);
        }
      } else {
        headerBuf = fileBuffer!.subarray(0, Math.min(1024, fileBuffer!.length));
      }
      const sigCheck = validateUploadedFileSignature(headerBuf, fileName, mimeType);
      if (!sigCheck.valid) {
        if (tempUploadedPath) {
          try { fs.rmSync(tempUploadedPath, { force: true }); } catch {}
        }
        return res.status(400).json({
          success: false,
          error: sigCheck.error || "صيغة الملف غير مدعومة أو تالفة.",
        });
      }
      mimeType = sigCheck.detectedMime || mimeType;

      const governance = manager.getGovernanceManager();
      const identity = governance?.extractClientIdentity(req);
      const caller = resolveCaller(req);
      if (governance && identity) {
        const authz = governance.checkActionAllowed(identity, "background_job", {
          fileSizeBytes: fileSize,
          fileName,
          operation: "background-job",
        });
        if (!authz.allowed) {
          if (tempUploadedPath) {
            try { fs.rmSync(tempUploadedPath, { force: true }); } catch {}
          }
          return res.status(authz.status).json({
            success: false,
            blocked: true,
            blockScope: authz.blockScope,
            error: authz.error,
          });
        }
      }

      const ownerClientId = identity?.clientId || caller.clientId;
      const job = tempUploadedPath
        ? manager.createJobFromFilePath({
            sourceFilePath: tempUploadedPath,
            fileSize,
            fileName,
            mimeType,
            direction,
            diagramMode,
            pageRange,
            ...(ownerClientId ? { clientId: ownerClientId } : {}),
            ...(identity
              ? {
                  clientIp: identity.ip,
                  clientDevice: identity.deviceLabel,
                }
              : {}),
          })
        : manager.createJobFromBuffer({
            fileBuffer: fileBuffer!,
            fileName,
            mimeType,
            direction,
            diagramMode,
            pageRange,
            ...(ownerClientId ? { clientId: ownerClientId } : {}),
            ...(identity
              ? {
                  clientIp: identity.ip,
                  clientDevice: identity.deviceLabel,
                }
              : {}),
          });

      tempUploadedPath = undefined;
      return res.status(201).json({ success: true, job });
    } catch (err: any) {
      if (tempUploadedPath) {
        try { fs.rmSync(tempUploadedPath, { force: true }); } catch {}
      }
      const errorId = logServerError("jobs.create", err);
      return res.status(500).json({
        success: false,
        error: "تعذر إنشاء مهمة المعالجة الخلفية. يرجى المحاولة مرة أخرى.",
        requestId: errorId,
      });
    }
  });

  // Real-time Server-Sent Events (SSE) Direct Listening stream for caller's background jobs
  app.get("/api/jobs/stream", (req: Request, res: Response) => {
    const caller = resolveCaller(req);
    const unsubscribe = manager.subscribeSse(res, caller.clientId, caller.isAdmin);
    req.on("close", () => {
      unsubscribe();
    });
  });

  app.get("/api/jobs", (req: Request, res: Response) => {
    try {
      const caller = resolveCaller(req);
      const jobs = caller.isAdmin
        ? manager.listJobs()
        : caller.clientId
          ? manager.listJobs(caller.clientId)
          : manager.listJobs();
      return res.json({ success: true, jobs });
    } catch (err: any) {
      const errorId = logServerError("jobs.list", err);
      return res.status(500).json({
        success: false,
        error: "تعذر جلب قائمة المهام حالياً.",
        requestId: errorId,
      });
    }
  });

  app.get("/api/jobs/:id", (req: Request, res: Response) => {
    try {
      const caller = resolveCaller(req);
      const detail = manager.getJobDetail(req.params.id);
      if (!detail.meta || !canAccessJob(detail.meta, caller)) {
        return res.status(404).json({ success: false, error: "المهمة غير موجودة." });
      }
      return res.json({
        success: true,
        job: detail.meta,
        result: detail.result,
        partialMarkdown: detail.partialMarkdown,
      });
    } catch (err: any) {
      const errorId = logServerError("jobs.detail", err);
      return res.status(500).json({
        success: false,
        error: "تعذر تحميل تفاصيل المهمة.",
        requestId: errorId,
      });
    }
  });

  app.get("/api/jobs/:id/download-docx", async (req: Request, res: Response) => {
    try {
      const caller = resolveCaller(req);
      const detail = manager.getJobDetail(req.params.id);
      if (!detail.meta || !canAccessJob(detail.meta, caller) || !detail.result) {
        return res.status(404).json({ success: false, error: "النتيجة غير جاهزة بعد." });
      }
      const uint8 = await buildDocxBinary(
        {
          title: detail.result.title,
          markdown: polishBilingualBoundariesCore(sanitizeMarkdownOutput(detail.result.markdown)),
          isRtl: detail.result.textDirection === "rtl",
          fontProfile:
            typeof req.query.fontProfile === "string"
              ? (req.query.fontProfile as FontProfileId)
              : undefined,
        },
        { docx, JSZip, svgToPng: rasterizeSvgToPngServer }
      );
      const base = (detail.result.fileName || detail.result.title || "document")
        .replace(/\.[^/.]+$/, "")
        .replace(/[^\w\u0600-\u06FF\s.-]/g, "_");
      res.setHeader("Content-Type", DOCX_MIME);
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="document.docx"; filename*=UTF-8''${encodeURIComponent(base + ".docx")}`
      );
      return res.send(Buffer.from(uint8));
    } catch (err: any) {
      const errorId = logServerError("jobs.downloadDocx", err);
      return res.status(500).json({
        success: false,
        error: "تعذر تصدير ملف Word. يرجى المحاولة مرة أخرى.",
        requestId: errorId,
      });
    }
  });

  app.post("/api/jobs/:id/cancel", (req: Request, res: Response) => {
    const caller = resolveCaller(req);
    const detail = manager.getJobDetail(req.params.id);
    if (!detail.meta || !canAccessJob(detail.meta, caller)) {
      return res.status(404).json({ success: false, error: "المهمة غير موجودة." });
    }
    const job = manager.pauseOrCancelJob(req.params.id);
    if (!job) {
      return res.status(404).json({ success: false, error: "المهمة غير موجودة." });
    }
    return res.json({ success: true, job });
  });

  app.post("/api/jobs/:id/resume", (req: Request, res: Response) => {
    const caller = resolveCaller(req);
    const detail = manager.getJobDetail(req.params.id);
    if (!detail.meta || !canAccessJob(detail.meta, caller)) {
      return res.status(404).json({ success: false, error: "المهمة غير موجودة." });
    }
    const job = manager.resumeJob(req.params.id);
    if (!job) {
      return res.status(404).json({ success: false, error: "المهمة غير موجودة." });
    }
    return res.json({ success: true, job });
  });

  app.delete("/api/jobs/:id", (req: Request, res: Response) => {
    const caller = resolveCaller(req);
    const detail = manager.getJobDetail(req.params.id);
    if (!detail.meta || !canAccessJob(detail.meta, caller)) {
      return res.status(404).json({ success: false, error: "المهمة غير موجودة." });
    }
    const deleted = manager.deleteJob(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: "المهمة غير موجودة." });
    }
    return res.json({ success: true });
  });

  return manager;
}
