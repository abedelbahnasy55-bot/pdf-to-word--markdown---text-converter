import fs from "fs";
import path from "path";
import type { Express } from "express";
import JSZip from "jszip";
import * as docx from "docx";
import {
  DESIGNER_STYLE_KITS,
  ALL_PARAGRAPH_STYLE_ROLES,
  ALL_CHARACTER_STYLE_ROLES,
  analyzeDocxForStyling,
  inspectTemplateDocxStyles,
  applyDesignerStylesToDocx,
  auditDocxPrePublish,
  type ApplyDesignerStylesOptions,
  type CharacterStyleRole,
  type DesignerTargetApp,
  type PageFormatId,
  type ParagraphStyleRole,
  type StyleRoleOverrideInput,
} from "../../shared/docxStylingCore.js";
import {
  buildIdmlFromStyledDocx,
  exportDocxToInDesignIdml,
  type IdmlPackageStats,
} from "../../shared/indesignIdmlCore.js";
import {
  autoFixDocxPrePublish,
  batchExportStyledWordAndIdml,
  buildAndInspectIdmlFromDocx,
  buildParagraphDiffFromAnalyses,
  inspectIdmlPackage,
  MAX_BATCH_EXPORT_FILES,
  MAX_BATCH_TOTAL_BYTES,
} from "../../shared/docxPublishWorkbenchCore.js";
import { loadSafeZip } from "../../shared/safeZipCore.js";
import { runBookFactoryPipeline } from "../../shared/bookFactoryCore.js";
import { generatePrintProofHtml } from "../../shared/printProofCore.js";
import { buildDocxBinary } from "../../shared/typographyDocxCore.js";
import { PRE_PUBLISH_ARCHIVE_RECORDS } from "../../shared/prePublishArchive.js";
import { sharedModelPool } from "../modelPool.js";
import { logServerError } from "../utils/errorLogger.js";

const MAX_BINARY_BYTES = 50 * 1024 * 1024;
const MAX_MARKDOWN_CHARS = 8_000_000;
const ALLOWED_TARGET_APPS = new Set<DesignerTargetApp>(["both", "word", "indesign"]);
const ALLOWED_PAGE_FORMATS = new Set<PageFormatId>(["A4", "B5"]);
const VALID_PARAGRAPH_ROLES = new Set<string>(ALL_PARAGRAPH_STYLE_ROLES);
const VALID_CHARACTER_ROLES = new Set<string>(ALL_CHARACTER_STYLE_ROLES);

// Lightweight in-memory counter for styling runs in this process (augments persisted telemetry)
let sessionStyleRunsCount = 0;

function decodeCleanBase64(input: unknown): Buffer | null {
  if (typeof input !== "string") return null;
  const cleaned = input.replace(/^data:[^;]+;base64,/, "").trim();
  if (!cleaned) return null;
  try {
    const buf = Buffer.from(cleaned, "base64");
    return buf.length > 0 ? buf : null;
  } catch {
    return null;
  }
}

function isZipHeader(buf: Buffer): boolean {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05);
}

function buildSafeBaseName(rawName: unknown): string {
  return (typeof rawName === "string" && rawName.trim() ? rawName.trim() : "document")
    .replace(/\.(docx|dotx|pdf|md|txt)$/i, "")
    .replace(/[^\w\u0600-\u06FF\s.-]/g, "_")
    .slice(0, 100);
}

function sanitizeParagraphOverrides(
  raw: unknown
): Record<number, ParagraphStyleRole> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const result: Record<number, ParagraphStyleRole> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const idx = Number(k);
    if (Number.isInteger(idx) && idx >= 0 && typeof v === "string" && VALID_PARAGRAPH_ROLES.has(v)) {
      result[idx] = v as ParagraphStyleRole;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function sanitizeRoleOverrides(
  raw: unknown
): Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>> = {};
  for (const [role, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_PARAGRAPH_ROLES.has(role) || !val || typeof val !== "object" || Array.isArray(val)) {
      continue;
    }
    const v = val as Record<string, unknown>;
    const entry: StyleRoleOverrideInput = {};
    if (typeof v.styleId === "string" && v.styleId.trim()) entry.styleId = v.styleId.trim().slice(0, 64);
    if (typeof v.styleName === "string" && v.styleName.trim()) entry.styleName = v.styleName.trim().slice(0, 80);
    if (typeof v.fontArabic === "string" && v.fontArabic.trim()) entry.fontArabic = v.fontArabic.trim().slice(0, 64);
    if (typeof v.fontLatin === "string" && v.fontLatin.trim()) entry.fontLatin = v.fontLatin.trim().slice(0, 64);
    if (typeof v.sizePt === "number" && Number.isFinite(v.sizePt)) entry.sizePt = v.sizePt;
    if (typeof v.colorHex === "string" && v.colorHex.trim()) entry.colorHex = v.colorHex.trim().slice(0, 10);
    if (typeof v.bold === "boolean") entry.bold = v.bold;
    if (typeof v.italic === "boolean") entry.italic = v.italic;
    if (
      v.alignment === "right" ||
      v.alignment === "center" ||
      v.alignment === "both" ||
      v.alignment === "left"
    ) {
      entry.alignment = v.alignment;
    }
    if (typeof v.spaceBeforePt === "number" && Number.isFinite(v.spaceBeforePt)) {
      entry.spaceBeforePt = v.spaceBeforePt;
    }
    if (typeof v.spaceAfterPt === "number" && Number.isFinite(v.spaceAfterPt)) {
      entry.spaceAfterPt = v.spaceAfterPt;
    }
    if (typeof v.lineSpacingMultiple === "number" && Number.isFinite(v.lineSpacingMultiple)) {
      entry.lineSpacingMultiple = v.lineSpacingMultiple;
    }
    if (typeof v.shadingHex === "string") {
      entry.shadingHex = v.shadingHex.trim().slice(0, 10);
    }
    out[role as ParagraphStyleRole] = entry;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeTemplateMap<T extends string>(
  raw: unknown,
  validKeys: Set<string>
): Partial<Record<T, string>> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Partial<Record<T, string>> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (validKeys.has(k) && typeof v === "string" && v.trim()) {
      out[k as T] = v.trim().slice(0, 80);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

interface PersistedTelemetryRow {
  fileName?: string;
  pagesCount?: number;
  wordsCount?: number;
  extractionMethod?: string;
  durationMs?: number;
  completedAt?: number;
  startedAt?: number;
  status?: string;
  operation?: string;
}

function readSafeAggregatedAnalytics(projectRoot: string) {
  const seenKeys = new Set<string>();
  const mergedRows: Array<{
    fileName: string;
    pagesCount: number;
    wordsCount: number;
    extractionMethod: string;
    durationMs: number;
    completedAt: number;
    operation: string;
  }> = [];

  // 1. Live telemetry file from .jobs/governance-state.json (non-PII fields only)
  const govPath = path.join(projectRoot, ".jobs", "governance-state.json");
  if (fs.existsSync(govPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(govPath, "utf-8"));
      const events: PersistedTelemetryRow[] = Array.isArray(parsed?.conversions)
        ? parsed.conversions
        : [];
      for (const ev of events) {
        if (ev.status !== "completed") continue;
        const fileName = String(ev.fileName || "document.pdf").slice(0, 140);
        const completedAt = Number(ev.completedAt || ev.startedAt || Date.now());
        const key = `${fileName}_${ev.pagesCount || 0}_${Math.round(completedAt / 60000)}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        mergedRows.push({
          fileName,
          pagesCount: Math.max(0, Number(ev.pagesCount || 0)),
          wordsCount: Math.max(0, Number(ev.wordsCount || 0)),
          extractionMethod: String(ev.extractionMethod || "hybrid"),
          durationMs: Math.max(0, Number(ev.durationMs || 0)),
          completedAt,
          operation: String(ev.operation || "convert"),
        });
      }
    } catch {
      // ignore unreadable local state
    }
  }

  // 2. Deduplicated baseline pre-publish archive records
  for (const rec of PRE_PUBLISH_ARCHIVE_RECORDS) {
    const key = `${rec.fileName}_${rec.pagesCount}_${Math.round(rec.completedAt / 60000)}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    mergedRows.push({
      fileName: rec.fileName,
      pagesCount: rec.pagesCount,
      wordsCount: rec.wordsCount,
      extractionMethod: rec.extractionMethod,
      durationMs: rec.durationMs,
      completedAt: rec.completedAt,
      operation: rec.operation,
    });
  }

  mergedRows.sort((a, b) => b.completedAt - a.completedAt);

  let totalPages = 0;
  let totalWords = 0;
  let totalDurationMs = 0;
  let digitalFirstCount = 0;
  let ocrCount = 0;
  const methodMap = new Map<string, number>();
  const dailyMap = new Map<
    string,
    { date: string; documents: number; pages: number; digital: number; ocr: number }
  >();

  for (const row of mergedRows) {
    totalPages += row.pagesCount;
    totalWords += row.wordsCount;
    totalDurationMs += row.durationMs;

    const methodLower = row.extractionMethod.toLowerCase();
    const isDigital = methodLower.includes("digital") || methodLower.includes("direct");
    if (isDigital) digitalFirstCount++;
    else ocrCount++;

    const label = isDigital
      ? "استخراج رقمي مباشر"
      : methodLower.includes("batch")
      ? "معالجة دفعات"
      : methodLower.includes("ocr") || methodLower.includes("vision")
      ? "تحويل ضوئي OCR"
      : "تحويل موحد";
    methodMap.set(label, (methodMap.get(label) || 0) + 1);

    const dt = new Date(row.completedAt);
    const dateKey = Number.isNaN(dt.getTime())
      ? new Date().toISOString().slice(0, 10)
      : dt.toISOString().slice(0, 10);
    const existingDay = dailyMap.get(dateKey) || {
      date: dateKey,
      documents: 0,
      pages: 0,
      digital: 0,
      ocr: 0,
    };
    existingDay.documents += 1;
    existingDay.pages += row.pagesCount;
    if (isDigital) existingDay.digital += 1;
    else existingDay.ocr += 1;
    dailyMap.set(dateKey, existingDay);
  }

  const dailySeries = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14);

  const methodBreakdown = Array.from(methodMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  return {
    totals: {
      totalDocuments: mergedRows.length,
      totalPages,
      totalWords,
      avgDurationMs:
        mergedRows.length > 0 ? Math.round(totalDurationMs / mergedRows.length) : 0,
      digitalFirstCount,
      ocrCount,
      styleRunsCount: sessionStyleRunsCount,
    },
    dailySeries,
    methodBreakdown,
    recentDocuments: mergedRows.slice(0, 12).map((r) => ({
      fileName: r.fileName,
      pagesCount: r.pagesCount,
      wordsCount: r.wordsCount,
      extractionMethod: r.extractionMethod,
      durationMs: r.durationMs,
      completedAt: r.completedAt,
    })),
  };
}

export function registerDocxStylingRoutes(app: Express, projectRoot: string): void {
  // 1. List built-in Designer Style Kits
  app.get("/api/docx/styles/kits", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      success: true,
      kits: DESIGNER_STYLE_KITS,
      paragraphRoles: ALL_PARAGRAPH_STYLE_ROLES,
      characterRoles: ALL_CHARACTER_STYLE_ROLES,
    });
  });

  // 2. Analyze any .docx (or Markdown converted to .docx) for semantic style tagging
  app.post("/api/docx/styles/analyze", async (req, res) => {
    try {
      const { docxBase64, markdown, title, fileName } = req.body || {};
      const safeName = buildSafeBaseName(fileName || title || "document");
      let workingBuffer: Uint8Array;
      let generatedDocxBase64: string | undefined;

      if (typeof docxBase64 === "string" && docxBase64.trim()) {
        const decoded = decodeCleanBase64(docxBase64);
        if (!decoded || !isZipHeader(decoded)) {
          return res.status(400).json({
            success: false,
            error: "يرجى رفع ملف Word صالح بصيغة .docx.",
          });
        }
        if (decoded.length > MAX_BINARY_BYTES) {
          return res.status(413).json({
            success: false,
            error: "حجم ملف Word يتجاوز الحد المسموح (50 ميجابايت).",
          });
        }
        workingBuffer = new Uint8Array(decoded);
      } else if (typeof markdown === "string" && markdown.trim()) {
        if (markdown.length > MAX_MARKDOWN_CHARS) {
          return res.status(413).json({
            success: false,
            error: "حجم النص كبير جداً للمعالجة في طلب واحد.",
          });
        }
        const built = await buildDocxBinary(
          {
            title: typeof title === "string" && title.trim() ? title.trim() : safeName,
            markdown,
            isRtl: true,
            direction: "auto",
            typography: { fontProfile: "bilingual_publication" },
          },
          { docx, JSZip }
        );
        workingBuffer = built;
        generatedDocxBase64 = Buffer.from(workingBuffer).toString("base64");
      } else {
        return res.status(400).json({
          success: false,
          error: "يرجى تمرير ملف .docx أو نص Markdown لتحليله.",
        });
      }

      await loadSafeZip(workingBuffer);
      const [analysis, prePublishAudit] = await Promise.all([
        analyzeDocxForStyling(workingBuffer),
        auditDocxPrePublish(workingBuffer),
      ]);

      return res.json({
        success: true,
        fileName: `${safeName}.docx`,
        analysis,
        prePublishAudit,
        ...(generatedDocxBase64 ? { generatedDocxBase64 } : {}),
      });
    } catch (error) {
      const requestId = logServerError("docxStyles.analyze", error);
      return res.status(500).json({
        success: false,
        error: "تعذر تحليل ملف Word واستخراج فقراته. تأكد من سلامة الملف وأعد المحاولة.",
        requestId,
      });
    }
  });

  // 3. Inspect a designer-uploaded .docx / .dotx template to read its exact Word/InDesign styles
  app.post("/api/docx/styles/inspect-template", async (req, res) => {
    try {
      const { templateBase64, fileName } = req.body || {};
      const decoded = decodeCleanBase64(templateBase64);
      if (!decoded || !isZipHeader(decoded)) {
        return res.status(400).json({
          success: false,
          error: "يرجى رفع قالب Word صالح بصيغة .docx أو .dotx.",
        });
      }
      if (decoded.length > 30 * 1024 * 1024) {
        return res.status(413).json({
          success: false,
          error: "حجم ملف القالب يتجاوز الحد المسموح (30 ميجابايت).",
        });
      }

      await loadSafeZip(new Uint8Array(decoded));
      const inspected = await inspectTemplateDocxStyles(new Uint8Array(decoded));
      const stripRaw = <T extends { rawXml?: string }>(items: T[]) =>
        items.map(({ rawXml: _omit, ...rest }) => rest);

      return res.json({
        success: true,
        fileName: typeof fileName === "string" && fileName.trim() ? fileName.trim() : "template.docx",
        totalStyles: inspected.totalStyles,
        paragraphStyles: stripRaw(inspected.paragraphStyles),
        characterStyles: stripRaw(inspected.characterStyles),
        suggestedRoleMap: inspected.suggestedRoleMap,
        suggestedCharRoleMap: inspected.suggestedCharRoleMap,
      });
    } catch (error) {
      const requestId = logServerError("docxStyles.inspectTemplate", error);
      return res.status(500).json({
        success: false,
        error: "تعذر قراءة تعريفات الستايلات من القالب المرفوع. تأكد من سلامة ملف القالب.",
        requestId,
      });
    }
  });

  // 4. Apply Word & InDesign Named Styles + Optional Designer Template + Optional Delivery ZIP
  app.post("/api/docx/styles/apply", async (req, res) => {
    try {
      const {
        docxBase64,
        fileName,
        kitId,
        targetApp,
        pageFormat,
        cleanDirectFormatting,
        roleOverrides,
        paragraphRoleOverrides,
        templateBase64,
        templateRoleMap,
        templateCharRoleMap,
        includeDeliveryZip,
      } = req.body || {};

      const decoded = decodeCleanBase64(docxBase64);
      if (!decoded || !isZipHeader(decoded)) {
        return res.status(400).json({
          success: false,
          error: "يرجى تمرير ملف Word (.docx) صالح لتطبيق الستايلات عليه.",
        });
      }
      if (decoded.length > MAX_BINARY_BYTES) {
        return res.status(413).json({
          success: false,
          error: "حجم الملف يتجاوز الحد المسموح (50 ميجابايت).",
        });
      }

      let templateBuffer: Uint8Array | undefined;
      if (typeof templateBase64 === "string" && templateBase64.trim()) {
        const tplDecoded = decodeCleanBase64(templateBase64);
        if (!tplDecoded || !isZipHeader(tplDecoded)) {
          return res.status(400).json({
            success: false,
            error: "ملف القالب المرفق غير صالح.",
          });
        }
        if (tplDecoded.length > 30 * 1024 * 1024) {
          return res.status(413).json({
            success: false,
            error: "حجم ملف القالب يتجاوز الحد المسموح (30 ميجابايت).",
          });
        }
        templateBuffer = new Uint8Array(tplDecoded);
      }

      const opts: ApplyDesignerStylesOptions = {
        kitId: typeof kitId === "string" ? kitId : undefined,
        targetApp: ALLOWED_TARGET_APPS.has(targetApp) ? targetApp : undefined,
        pageFormat: ALLOWED_PAGE_FORMATS.has(pageFormat) ? pageFormat : undefined,
        cleanDirectFormatting:
          typeof cleanDirectFormatting === "boolean" ? cleanDirectFormatting : undefined,
        roleOverrides: sanitizeRoleOverrides(roleOverrides),
        paragraphRoleOverrides: sanitizeParagraphOverrides(paragraphRoleOverrides),
        templateBuffer,
        templateRoleMap: sanitizeTemplateMap<ParagraphStyleRole>(
          templateRoleMap,
          VALID_PARAGRAPH_ROLES
        ),
        templateCharRoleMap: sanitizeTemplateMap<CharacterStyleRole>(
          templateCharRoleMap,
          VALID_CHARACTER_ROLES
        ),
      };

      const sourceBytes = new Uint8Array(decoded);
      await loadSafeZip(sourceBytes);
      if (templateBuffer) await loadSafeZip(templateBuffer);

      const beforeAnalysis = await analyzeDocxForStyling(sourceBytes);
      const applied = await applyDesignerStylesToDocx(sourceBytes, opts);
      const [prePublishAudit, afterAnalysis] = await Promise.all([
        auditDocxPrePublish(applied.buffer),
        analyzeDocxForStyling(applied.buffer),
      ]);
      const beforeAfterDiff = buildParagraphDiffFromAnalyses(beforeAnalysis, afterAnalysis);
      sessionStyleRunsCount++;

      const baseName = buildSafeBaseName(fileName);
      const outDocxName = `${baseName}_styled.docx`;
      const outIdmlName = `${baseName}_InDesign.idml`;
      const docxOutBase64 = Buffer.from(applied.buffer).toString("base64");

      let deliveryZipBase64: string | undefined;
      let deliveryZipFileName: string | undefined;
      let idmlStats: IdmlPackageStats | undefined;

      if (includeDeliveryZip) {
        const builtIdml = await buildIdmlFromStyledDocx(applied.buffer, {
          ...opts,
          documentName: baseName,
        });
        idmlStats = builtIdml.idmlStats;

        const deliveryZip = new JSZip();
        deliveryZip.file(outDocxName, applied.buffer);
        deliveryZip.file(outIdmlName, builtIdml.idmlBuffer);
        deliveryZip.file("InDesign_Style_Map.txt", applied.mappingGuideText);
        deliveryZip.file(
          "style_manifest.json",
          JSON.stringify(applied.manifest, null, 2)
        );
        deliveryZip.file(
          "pre_publish_qa_report.json",
          JSON.stringify(prePublishAudit, null, 2)
        );
        const zipBuf = await deliveryZip.generateAsync({
          type: "nodebuffer",
          compression: "DEFLATE",
        });
        deliveryZipBase64 = zipBuf.toString("base64");
        deliveryZipFileName = `${baseName}_designer_delivery.zip`;
      }

      return res.json({
        success: true,
        fileName: outDocxName,
        docxBase64: docxOutBase64,
        ...(deliveryZipBase64
          ? { deliveryZipBase64, deliveryZipFileName, idmlFileName: outIdmlName, idmlStats }
          : {}),
        stats: applied.stats,
        manifest: applied.manifest,
        mappingGuideText: applied.mappingGuideText,
        prePublishAudit,
        beforeAfterDiff,
      });
    } catch (error) {
      const requestId = logServerError("docxStyles.apply", error);
      return res.status(500).json({
        success: false,
        error: "تعذر تطبيق حزمة الستايلات على الملف. يرجى التحقق من سلامة الملف والمحاولة مجدداً.",
        requestId,
      });
    }
  });

  // 4b. Direct Export to Adobe InDesign IDML (.idml) Matching Configured Paragraph & Character Styles
  app.post("/api/docx/styles/export-idml", async (req, res) => {
    try {
      const {
        docxBase64,
        fileName,
        kitId,
        targetApp,
        pageFormat,
        cleanDirectFormatting,
        roleOverrides,
        paragraphRoleOverrides,
        templateBase64,
        templateRoleMap,
        templateCharRoleMap,
      } = req.body || {};

      const decoded = decodeCleanBase64(docxBase64);
      if (!decoded || !isZipHeader(decoded)) {
        return res.status(400).json({
          success: false,
          error: "يرجى تمرير ملف Word (.docx) صالح لتصديره إلى صيغة InDesign IDML.",
        });
      }
      if (decoded.length > MAX_BINARY_BYTES) {
        return res.status(413).json({
          success: false,
          error: "حجم الملف يتجاوز الحد المسموح (50 ميجابايت).",
        });
      }

      let templateBuffer: Uint8Array | undefined;
      if (typeof templateBase64 === "string" && templateBase64.trim()) {
        const tplDecoded = decodeCleanBase64(templateBase64);
        if (!tplDecoded || !isZipHeader(tplDecoded)) {
          return res.status(400).json({
            success: false,
            error: "ملف القالب المرفق غير صالح.",
          });
        }
        if (tplDecoded.length > 30 * 1024 * 1024) {
          return res.status(413).json({
            success: false,
            error: "حجم ملف القالب يتجاوز الحد المسموح (30 ميجابايت).",
          });
        }
        templateBuffer = new Uint8Array(tplDecoded);
      }

      const baseName = buildSafeBaseName(fileName);
      const opts: ApplyDesignerStylesOptions & { documentName?: string } = {
        kitId: typeof kitId === "string" ? kitId : undefined,
        targetApp: ALLOWED_TARGET_APPS.has(targetApp) ? targetApp : "indesign",
        pageFormat: ALLOWED_PAGE_FORMATS.has(pageFormat) ? pageFormat : undefined,
        cleanDirectFormatting:
          typeof cleanDirectFormatting === "boolean" ? cleanDirectFormatting : true,
        roleOverrides: sanitizeRoleOverrides(roleOverrides),
        paragraphRoleOverrides: sanitizeParagraphOverrides(paragraphRoleOverrides),
        templateBuffer,
        templateRoleMap: sanitizeTemplateMap<ParagraphStyleRole>(
          templateRoleMap,
          VALID_PARAGRAPH_ROLES
        ),
        templateCharRoleMap: sanitizeTemplateMap<CharacterStyleRole>(
          templateCharRoleMap,
          VALID_CHARACTER_ROLES
        ),
        documentName: baseName,
      };

      await loadSafeZip(new Uint8Array(decoded));
      if (templateBuffer) await loadSafeZip(templateBuffer);
      const exported = await exportDocxToInDesignIdml(new Uint8Array(decoded), opts);
      const prePublishAudit = await auditDocxPrePublish(exported.styledDocxBuffer);
      sessionStyleRunsCount++;

      const outIdmlName = `${baseName}_InDesign.idml`;
      const idmlBase64 = Buffer.from(exported.idmlBuffer).toString("base64");

      return res.json({
        success: true,
        fileName: outIdmlName,
        idmlBase64,
        stats: exported.stats,
        idmlStats: exported.idmlStats,
        manifest: exported.manifest,
        mappingGuideText: exported.mappingGuideText,
        prePublishAudit,
      });
    } catch (error) {
      const requestId = logServerError("docxStyles.exportIdml", error);
      return res.status(500).json({
        success: false,
        error: "تعذر تصدير حزمة Adobe InDesign (.idml). يرجى التحقق من سلامة الملف والمحاولة مجدداً.",
        requestId,
      });
    }
  });

  // 4c. Live Adobe InDesign IDML (.idml) Package Inspector (accepts raw .idml OR .docx to build+inspect)
  app.post("/api/docx/styles/inspect-idml", async (req, res) => {
    try {
      const {
        idmlBase64,
        docxBase64,
        fileName,
        kitId,
        targetApp,
        pageFormat,
        cleanDirectFormatting,
        roleOverrides,
        paragraphRoleOverrides,
        templateBase64,
        templateRoleMap,
        templateCharRoleMap,
      } = req.body || {};

      if (typeof idmlBase64 === "string" && idmlBase64.trim()) {
        const decoded = decodeCleanBase64(idmlBase64);
        if (!decoded || !isZipHeader(decoded)) {
          return res.status(400).json({
            success: false,
            error: "ملف InDesign IDML الممرر غير صالح.",
          });
        }
        if (decoded.length > MAX_BINARY_BYTES) {
          return res.status(413).json({
            success: false,
            error: "حجم حزمة IDML يتجاوز الحد المسموح (50 ميجابايت).",
          });
        }
        const inspection = await inspectIdmlPackage(new Uint8Array(decoded));
        return res.json({
          success: true,
          fileName: `${buildSafeBaseName(fileName)}.idml`,
          inspection,
        });
      }

      const decodedDocx = decodeCleanBase64(docxBase64);
      if (!decodedDocx || !isZipHeader(decodedDocx)) {
        return res.status(400).json({
          success: false,
          error: "يرجى تمرير ملف .idml أو ملف Word (.docx) لفحص حزمة IDML الناتجة.",
        });
      }
      if (decodedDocx.length > MAX_BINARY_BYTES) {
        return res.status(413).json({
          success: false,
          error: "حجم الملف يتجاوز الحد المسموح (50 ميجابايت).",
        });
      }

      let templateBuffer: Uint8Array | undefined;
      if (typeof templateBase64 === "string" && templateBase64.trim()) {
        const tplDecoded = decodeCleanBase64(templateBase64);
        if (!tplDecoded || !isZipHeader(tplDecoded)) {
          return res.status(400).json({
            success: false,
            error: "ملف القالب المرفق غير صالح.",
          });
        }
        await loadSafeZip(new Uint8Array(tplDecoded));
        templateBuffer = new Uint8Array(tplDecoded);
      }

      const baseName = buildSafeBaseName(fileName);
      const built = await buildAndInspectIdmlFromDocx(new Uint8Array(decodedDocx), {
        kitId: typeof kitId === "string" ? kitId : undefined,
        targetApp: ALLOWED_TARGET_APPS.has(targetApp) ? targetApp : "indesign",
        pageFormat: ALLOWED_PAGE_FORMATS.has(pageFormat) ? pageFormat : undefined,
        cleanDirectFormatting:
          typeof cleanDirectFormatting === "boolean" ? cleanDirectFormatting : true,
        roleOverrides: sanitizeRoleOverrides(roleOverrides),
        paragraphRoleOverrides: sanitizeParagraphOverrides(paragraphRoleOverrides),
        templateBuffer,
        templateRoleMap: sanitizeTemplateMap<ParagraphStyleRole>(
          templateRoleMap,
          VALID_PARAGRAPH_ROLES
        ),
        templateCharRoleMap: sanitizeTemplateMap<CharacterStyleRole>(
          templateCharRoleMap,
          VALID_CHARACTER_ROLES
        ),
        documentName: baseName,
      });

      return res.json({
        success: true,
        fileName: `${baseName}_InDesign.idml`,
        idmlBase64: Buffer.from(built.idmlBuffer).toString("base64"),
        idmlStats: built.idmlStats,
        inspection: built.inspection,
      });
    } catch (error) {
      const requestId = logServerError("docxStyles.inspectIdml", error);
      return res.status(500).json({
        success: false,
        error: "تعذر فحص تفاصيل حزمة InDesign IDML. يرجى التحقق من سلامة الملف.",
        requestId,
      });
    }
  });

  // 4d. Batch Multi-File Word (.docx) + Adobe InDesign (.idml) Delivery Pack Export
  app.post("/api/docx/styles/batch-export", async (req, res) => {
    try {
      const {
        files,
        packName,
        kitId,
        targetApp,
        pageFormat,
        cleanDirectFormatting,
        roleOverrides,
        templateBase64,
        templateRoleMap,
        templateCharRoleMap,
      } = req.body || {};

      if (!Array.isArray(files) || files.length === 0) {
        return res.status(400).json({
          success: false,
          error: "يرجى إرسال ملف Word واحد على الأقل للتصدير المجمّع.",
        });
      }
      if (files.length > MAX_BATCH_EXPORT_FILES) {
        return res.status(400).json({
          success: false,
          error: `الحد الأقصى للتصدير المجمّع هو ${MAX_BATCH_EXPORT_FILES} ملفاً في الدفعة الواحدة.`,
        });
      }

      const decodedFiles: Array<{ fileName: string; docxBuffer: Uint8Array }> = [];
      let totalBytes = 0;

      for (let i = 0; i < files.length; i++) {
        const entry = files[i] as { fileName?: unknown; docxBase64?: unknown };
        const buf = decodeCleanBase64(entry?.docxBase64);
        if (!buf || !isZipHeader(buf)) {
          return res.status(400).json({
            success: false,
            error: `الملف رقم ${i + 1} ليس ملف Word (.docx) صالحاً.`,
          });
        }
        totalBytes += buf.length;
        if (totalBytes > MAX_BATCH_TOTAL_BYTES) {
          return res.status(413).json({
            success: false,
            error: "إجمالي حجم ملفات الدفعة يتجاوز الحد المسموح (80 ميجابايت).",
          });
        }
        decodedFiles.push({
          fileName:
            typeof entry?.fileName === "string" && entry.fileName.trim()
              ? entry.fileName.trim().slice(0, 140)
              : `chapter_${i + 1}.docx`,
          docxBuffer: new Uint8Array(buf),
        });
      }

      let templateBuffer: Uint8Array | undefined;
      if (typeof templateBase64 === "string" && templateBase64.trim()) {
        const tplDecoded = decodeCleanBase64(templateBase64);
        if (!tplDecoded || !isZipHeader(tplDecoded)) {
          return res.status(400).json({
            success: false,
            error: "ملف القالب المرفق غير صالح.",
          });
        }
        await loadSafeZip(new Uint8Array(tplDecoded));
        templateBuffer = new Uint8Array(tplDecoded);
      }

      const safePackName = buildSafeBaseName(packName || "styled_chapters_pack");
      const batchResult = await batchExportStyledWordAndIdml(decodedFiles, {
        packName: safePackName,
        kitId: typeof kitId === "string" ? kitId : undefined,
        targetApp: ALLOWED_TARGET_APPS.has(targetApp) ? targetApp : "both",
        pageFormat: ALLOWED_PAGE_FORMATS.has(pageFormat) ? pageFormat : undefined,
        cleanDirectFormatting:
          typeof cleanDirectFormatting === "boolean" ? cleanDirectFormatting : true,
        roleOverrides: sanitizeRoleOverrides(roleOverrides),
        templateBuffer,
        templateRoleMap: sanitizeTemplateMap<ParagraphStyleRole>(
          templateRoleMap,
          VALID_PARAGRAPH_ROLES
        ),
        templateCharRoleMap: sanitizeTemplateMap<CharacterStyleRole>(
          templateCharRoleMap,
          VALID_CHARACTER_ROLES
        ),
      });

      sessionStyleRunsCount += batchResult.fileCount;

      return res.json({
        success: true,
        zipFileName: `${safePackName}_word_idml_batch.zip`,
        zipBase64: Buffer.from(batchResult.zipBuffer).toString("base64"),
        fileCount: batchResult.fileCount,
        totalParagraphs: batchResult.totalParagraphs,
        avgReadinessPercent: batchResult.avgReadinessPercent,
        kitId: batchResult.kitId,
        pageFormat: batchResult.pageFormat,
        chapters: batchResult.chapters,
      });
    } catch (error) {
      const requestId = logServerError("docxStyles.batchExport", error);
      return res.status(500).json({
        success: false,
        error: "تعذر تنفيذ التصدير المجمّع لملفات Word و InDesign. يرجى التحقق من سلامة الملفات.",
        requestId,
      });
    }
  });

  // 5. Standalone Deterministic Pre-Publish Verification Audit
  app.post("/api/docx/publish-audit", async (req, res) => {
    try {
      const { docxBase64, fileName } = req.body || {};
      const decoded = decodeCleanBase64(docxBase64);
      if (!decoded || !isZipHeader(decoded)) {
        return res.status(400).json({
          success: false,
          error: "يرجى رفع ملف Word (.docx) صالح لفحص جاهزيته للنشر.",
        });
      }
      if (decoded.length > MAX_BINARY_BYTES) {
        return res.status(413).json({
          success: false,
          error: "حجم الملف يتجاوز الحد المسموح (50 ميجابايت).",
        });
      }

      const bytes = new Uint8Array(decoded);
      await loadSafeZip(bytes);
      const [audit, analysis] = await Promise.all([
        auditDocxPrePublish(bytes),
        analyzeDocxForStyling(bytes),
      ]);

      return res.json({
        success: true,
        fileName: `${buildSafeBaseName(fileName)}.docx`,
        audit,
        analysis,
      });
    } catch (error) {
      const requestId = logServerError("docxStyles.publishAudit", error);
      return res.status(500).json({
        success: false,
        error: "تعذر تنفيذ فحص ما قبل النشر. يرجى التحقق من سلامة ملف Word.",
        requestId,
      });
    }
  });

  // 5b. 1-Click Deterministic Pre-Publish Auto-Fix Pipeline
  app.post("/api/docx/publish-autofix", async (req, res) => {
    try {
      const {
        docxBase64,
        fileName,
        kitId,
        targetApp,
        pageFormat,
        cleanDirectFormatting,
        fixNumbering,
        roleOverrides,
      } = req.body || {};
      const decoded = decodeCleanBase64(docxBase64);
      if (!decoded || !isZipHeader(decoded)) {
        return res.status(400).json({
          success: false,
          error: "يرجى تمرير ملف Word (.docx) صالح لتنفيذ الإصلاح التلقائي.",
        });
      }
      if (decoded.length > MAX_BINARY_BYTES) {
        return res.status(413).json({
          success: false,
          error: "حجم الملف يتجاوز الحد المسموح (50 ميجابايت).",
        });
      }

      const result = await autoFixDocxPrePublish(new Uint8Array(decoded), {
        kitId: typeof kitId === "string" ? kitId : undefined,
        targetApp: ALLOWED_TARGET_APPS.has(targetApp) ? targetApp : "both",
        pageFormat: ALLOWED_PAGE_FORMATS.has(pageFormat) ? pageFormat : undefined,
        cleanDirectFormatting:
          typeof cleanDirectFormatting === "boolean" ? cleanDirectFormatting : true,
        fixNumbering: typeof fixNumbering === "boolean" ? fixNumbering : undefined,
        roleOverrides: sanitizeRoleOverrides(roleOverrides),
      });
      sessionStyleRunsCount++;

      const safeBase = buildSafeBaseName(fileName);
      return res.json({
        success: true,
        fileName: `${safeBase}_autofixed.docx`,
        docxBase64: Buffer.from(result.fixedDocxBuffer).toString("base64"),
        beforeAudit: result.beforeAudit,
        afterAudit: result.afterAudit,
        afterAnalysis: result.afterAnalysis,
        diff: result.diff,
        actionsTaken: result.actionsTaken,
        readinessDelta: result.readinessDelta,
        stats: result.styleResult.stats,
      });
    } catch (error) {
      const requestId = logServerError("docxStyles.publishAutofix", error);
      return res.status(500).json({
        success: false,
        error: "تعذر إتمام الإصلاح التلقائي للملف. يرجى المحاولة مرة أخرى.",
        requestId,
      });
    }
  });

  // 6. Real Aggregated Studio Analytics Summary (Non-PII, Server + Pre-Publish Baseline)
  app.get("/api/analytics/studio-summary", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const summary = readSafeAggregatedAnalytics(projectRoot);
      return res.json({
        success: true,
        generatedAt: new Date().toISOString(),
        ...summary,
        platformReadiness: {
          mcpVersion: "3.7.0",
          stylingEngineReady: true,
          idmlExportReady: true,
          idmlInspectorReady: true,
          batchIdmlExportReady: true,
          bookFactoryReady: true,
          printProofReady: true,
          autoFixReady: true,
          numberingEngineReady: true,
          prePublishAuditReady: true,
          activeModelsCount: sharedModelPool.getCandidateModels().length,
        },
      });
    } catch (error) {
      const requestId = logServerError("analytics.studioSummary", error);
      return res.status(500).json({
        success: false,
        error: "تعذر تجميع بيانات التحليلات حالياً.",
        requestId,
      });
    }
  });

  // 7. One-Click Book Factory Pipeline (Numbering + Styles + Audit + IDML + Print Proof ZIP)
  app.post("/api/book-factory/run", async (req, res) => {
    try {
      const {
        files,
        bookTitle,
        authorLine,
        kitId,
        targetApp,
        pageFormat,
        cleanDirectFormatting,
        fixNumbering,
        includePrintProof,
        showMarginGuides,
        showCropMarks,
        roleOverrides,
        templateBase64,
        templateRoleMap,
        templateCharRoleMap,
      } = req.body || {};

      if (!Array.isArray(files) || files.length === 0) {
        return res.status(400).json({
          success: false,
          error: "يرجى إضافة فصل واحد على الأقل لتشغيل مصنع الكتاب.",
        });
      }
      if (files.length > MAX_BATCH_EXPORT_FILES) {
        return res.status(400).json({
          success: false,
          error: `الحد الأقصى لمصنع الكتاب هو ${MAX_BATCH_EXPORT_FILES} فصلاً في الحزمة الواحدة.`,
        });
      }

      const decodedFiles: Array<{ fileName: string; docxBuffer: Uint8Array }> = [];
      let totalBytes = 0;
      for (let i = 0; i < files.length; i++) {
        const entry = files[i] as { fileName?: unknown; docxBase64?: unknown };
        const buf = decodeCleanBase64(entry?.docxBase64);
        if (!buf || !isZipHeader(buf)) {
          return res.status(400).json({
            success: false,
            error: `الملف رقم ${i + 1} ليس ملف Word (.docx) صالحاً.`,
          });
        }
        totalBytes += buf.length;
        if (totalBytes > MAX_BATCH_TOTAL_BYTES) {
          return res.status(413).json({
            success: false,
            error: "إجمالي حجم ملفات الكتاب يتجاوز الحد المسموح (80 ميجابايت).",
          });
        }
        const safeName = `${buildSafeBaseName(typeof entry?.fileName === "string" ? entry.fileName : `chapter_${i + 1}`)}.docx`;
        decodedFiles.push({ fileName: safeName, docxBuffer: new Uint8Array(buf) });
      }

      let templateDocxBuffer: Uint8Array | undefined;
      if (typeof templateBase64 === "string" && templateBase64.trim()) {
        const decodedTpl = decodeCleanBase64(templateBase64);
        if (!decodedTpl || !isZipHeader(decodedTpl)) {
          return res.status(400).json({
            success: false,
            error: "ملف القالب المرفق غير صالح.",
          });
        }
        templateDocxBuffer = new Uint8Array(decodedTpl);
      }

      const result = await runBookFactoryPipeline(decodedFiles, {
        bookTitle: typeof bookTitle === "string" ? bookTitle.slice(0, 120) : undefined,
        authorLine: typeof authorLine === "string" ? authorLine.slice(0, 120) : undefined,
        kitId: typeof kitId === "string" ? kitId : undefined,
        targetApp: ALLOWED_TARGET_APPS.has(targetApp) ? targetApp : "both",
        pageFormat: ALLOWED_PAGE_FORMATS.has(pageFormat) ? pageFormat : undefined,
        cleanDirectFormatting:
          typeof cleanDirectFormatting === "boolean" ? cleanDirectFormatting : true,
        fixNumbering: typeof fixNumbering === "boolean" ? fixNumbering : undefined,
        includePrintProof: typeof includePrintProof === "boolean" ? includePrintProof : true,
        showMarginGuides: typeof showMarginGuides === "boolean" ? showMarginGuides : true,
        showCropMarks: typeof showCropMarks === "boolean" ? showCropMarks : true,
        roleOverrides: sanitizeRoleOverrides(roleOverrides),
        templateBuffer: templateDocxBuffer,
        templateRoleMap: sanitizeTemplateMap<ParagraphStyleRole>(templateRoleMap, VALID_PARAGRAPH_ROLES),
        templateCharRoleMap: sanitizeTemplateMap<CharacterStyleRole>(templateCharRoleMap, VALID_CHARACTER_ROLES),
      });

      sessionStyleRunsCount += result.chaptersCount;

      return res.json({
        success: true,
        zipFileName: `${buildSafeBaseName(result.bookTitle)}_BookFactory.zip`,
        zipBase64: Buffer.from(result.zipBuffer).toString("base64"),
        bookTitle: result.bookTitle,
        kitId: result.kitId,
        kitNameArabic: result.kitNameArabic,
        pageFormat: result.pageFormat,
        chaptersCount: result.chaptersCount,
        totalParagraphs: result.totalParagraphs,
        totalProofPages: result.totalProofPages,
        avgBeforeReadinessPercent: result.avgBeforeReadinessPercent,
        avgAfterReadinessPercent: result.avgAfterReadinessPercent,
        avgReadinessDelta: result.avgReadinessDelta,
        chapters: result.chapters,
        previewProofHtml: result.combinedProofHtml,
        generatedAt: result.generatedAt,
      });
    } catch (error) {
      const requestId = logServerError("bookFactory.run", error);
      return res.status(500).json({
        success: false,
        error: "تعذر تشغيل مصنع الكتاب حالياً. يرجى التحقق من سلامة الملفات والمحاولة مرة أخرى.",
        requestId,
      });
    }
  });

  // 8. Standalone RTL Print Proof HTML Generator (for browser PDF print preview)
  app.post("/api/docx/styles/print-proof", async (req, res) => {
    try {
      const {
        docxBase64,
        fileName,
        bookTitle,
        authorLine,
        kitId,
        pageFormat,
        showMarginGuides,
        showCropMarks,
        roleOverrides,
        arabicPageNumerals,
      } = req.body || {};

      const decoded = decodeCleanBase64(docxBase64);
      if (!decoded || !isZipHeader(decoded)) {
        return res.status(400).json({
          success: false,
          error: "يرجى تمرير ملف Word (.docx) صالح لتوليد إثبات الطباعة.",
        });
      }
      if (decoded.length > MAX_BINARY_BYTES) {
        return res.status(413).json({
          success: false,
          error: "حجم الملف يتجاوز الحد المسموح (50 ميجابايت).",
        });
      }

      const bytes = new Uint8Array(decoded);
      await loadSafeZip(bytes);
      const analysis = await analyzeDocxForStyling(bytes);
      const safeBase = buildSafeBaseName(fileName);
      const proof = generatePrintProofHtml(analysis, {
        bookTitle: typeof bookTitle === "string" && bookTitle.trim() ? bookTitle.slice(0, 120) : safeBase,
        chapterTitle: safeBase,
        authorLine: typeof authorLine === "string" ? authorLine.slice(0, 120) : undefined,
        kitId: typeof kitId === "string" ? kitId : undefined,
        pageFormat: ALLOWED_PAGE_FORMATS.has(pageFormat) ? pageFormat : "B5",
        showMarginGuides: Boolean(showMarginGuides),
        showCropMarks: Boolean(showCropMarks),
        roleOverrides: sanitizeRoleOverrides(roleOverrides),
        arabicPageNumerals: arabicPageNumerals !== false,
      });

      return res.json({
        success: true,
        fileName: `${safeBase}_proof.html`,
        html: proof.html,
        pageCount: proof.pageCount,
        spreadCount: proof.spreadCount,
        pageFormat: proof.pageFormat,
      });
    } catch (error) {
      const requestId = logServerError("docxStyles.printProof", error);
      return res.status(500).json({
        success: false,
        error: "تعذر توليد إثبات الطباعة للملف حالياً.",
        requestId,
      });
    }
  });
}
