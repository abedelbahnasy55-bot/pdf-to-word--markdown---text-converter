import type { Express } from "express";
import JSZip from "jszip";
import * as docx from "docx";
import { PDFDocument } from "pdf-lib";
import {
  stripAllNumberingFromDocx,
  syncDocxNumberingWithPdf,
  restyleDocxNumbering,
  type DocxRestyleTarget,
  type DocxStripOptions,
  type DocxSyncOptions,
  type DocxRestyleOptions,
} from "../../shared/docxNumberingCore.js";
import {
  scanDocxBinary,
  scanMarkdownOrPdfText,
  applyCustomNumberingBlueprintToDocx,
  applyCustomNumberingBlueprintToMarkdown,
  sanitizeCustomNumberingBlueprint,
} from "../../shared/docxNumberingRulesCore.js";
import {
  buildDocxBinary,
  TYPOGRAPHY_PROFILES,
  type FontProfileId,
} from "../../shared/typographyDocxCore.js";
import { polishBilingualBoundariesCore } from "../../shared/arabicPipelineCore.js";
import { extractDirectTextFromPdf } from "../services/directPdfExtractor.js";
import { executeWithModelPool, getGeminiClient } from "../clients/geminiClient.js";
import { buildSafeThinkingConfig } from "../modelPool.js";
import { logServerError, sanitizeMarkdownOutput } from "../utils/errorLogger.js";

const MAX_BINARY_BYTES = 60 * 1024 * 1024;
const MAX_MARKDOWN_CHARS = 12_000_000;
const ALLOWED_RESTYLE_TARGETS = new Set<DocxRestyleTarget>([
  "arabic_indic_dash",
  "western_dash",
  "arabic_paren",
  "circled",
  "arabic_letters_paren",
  "flatten_auto_lists",
]);
const ALLOWED_FONT_PROFILES = new Set<FontProfileId>(
  Object.keys(TYPOGRAPHY_PROFILES) as FontProfileId[]
);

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

function isPdfHeader(buf: Buffer): boolean {
  return buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "%PDF";
}

function isImageHeader(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const isWebp =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP";
  return isPng || isJpeg || isWebp;
}

function detectImageMime(buf: Buffer): string {
  if (buf[0] === 0x89 && buf[1] === 0x50) return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
  return "image/webp";
}

function buildOutputFileName(rawName: unknown, suffix: string): string {
  const base = (typeof rawName === "string" && rawName.trim() ? rawName.trim() : "document")
    .replace(/\.(docx|pdf|png|jpe?g|webp|md|txt)$/i, "")
    .replace(/[^\w\u0600-\u06FF\s.-]/g, "_")
    .slice(0, 110);
  return `${base}_${suffix}.docx`;
}

async function extractTextFromPdfOrImageBuffer(
  buf: Buffer
): Promise<{
  text: string;
  sourceType: "pdf" | "image";
  extractionSource: "digital_pdf" | "hybrid_pdf" | "vision_ocr";
  totalPages: number;
}> {
  if (isPdfHeader(buf)) {
    const direct = await extractDirectTextFromPdf(buf).catch(() => null);
    const totalPages = direct?.totalPages || 1;
    if (direct && direct.hasDigitalText && direct.cleanRatio >= 0.65 && direct.markdown.trim().length > 40) {
      return {
        text: direct.markdown,
        sourceType: "pdf",
        extractionSource: "digital_pdf",
        totalPages,
      };
    }
    const ocrText = await extractScannedPdfLinesWithVision(buf, "application/pdf");
    return {
      text: ocrText,
      sourceType: "pdf",
      extractionSource: direct?.hasDigitalText ? "hybrid_pdf" : "vision_ocr",
      totalPages,
    };
  }

  const imgMime = detectImageMime(buf);
  const ocrText = await extractScannedPdfLinesWithVision(buf, imgMime);
  return {
    text: ocrText,
    sourceType: "image",
    extractionSource: "vision_ocr",
    totalPages: 1,
  };
}

async function extractScannedPdfLinesWithVision(
  sourceBuffer: Buffer,
  mimeType: string
): Promise<string> {
  const ai = getGeminiClient();
  const systemInstruction =
    "You are an exact PDF line & numbering extractor. Transcribe EVERY line verbatim with its EXACT printed numbering symbol/prefix (e.g., [السؤال الثالث]:, أ ), ١-, ①, ②, ③, ④, ب), 1., (١)). NEVER invent س١: or س٥:, NEVER replace ①②③④ with (أ)(ب)(ج)(د), and put each multiple-choice option on its own line with its EXACT printed symbol. Output raw text lines only.";

  if (mimeType !== "application/pdf") {
    const outcome = await executeWithModelPool({
      ai,
      maxRounds: 2,
      timeoutMs: 65000,
      respectCooldownGate: true,
      pauseBetweenRounds: true,
      buildTimeoutMessage: (modelName) => `Numbering Vision OCR (${modelName}) timed out after 65s`,
      generateForModel: (modelName, client) =>
        client.models.generateContent({
          model: modelName,
          contents: [
            {
              role: "user",
              parts: [
                { inlineData: { mimeType, data: sourceBuffer.toString("base64") } },
                { text: "Extract every line and exact printed numbering prefix verbatim from this image." },
              ],
            },
          ],
          config: {
            systemInstruction,
            ...buildSafeThinkingConfig(modelName),
            maxOutputTokens: 16384,
          },
        }),
    });
    if (outcome.kind !== "success") {
      throw new Error("تعذر قراءة الصورة المصدرية لمطابقة الترقيم حالياً.");
    }
    return outcome.responseText.trim();
  }

  // Split scanned PDF into 5-page batches so large books stay fast and reliable
  const srcDoc = await PDFDocument.load(sourceBuffer, { ignoreEncryption: true });
  const totalPages = srcDoc.getPageCount();
  const pageBatchSize = 5;
  const maxScanPages = Math.min(totalPages, 60);
  const extractedChunks: string[] = [];

  for (let start = 0; start < maxScanPages; start += pageBatchSize) {
    const end = Math.min(start + pageBatchSize, maxScanPages);
    const chunkDoc = await PDFDocument.create();
    const indices = Array.from({ length: end - start }, (_, i) => start + i);
    const copied = await chunkDoc.copyPages(srcDoc, indices);
    copied.forEach((p) => chunkDoc.addPage(p));
    const chunkBytes = await chunkDoc.save();
    const chunkBase64 = Buffer.from(chunkBytes).toString("base64");

    const outcome = await executeWithModelPool({
      ai,
      maxRounds: 2,
      timeoutMs: 65000,
      respectCooldownGate: true,
      pauseBetweenRounds: true,
      buildTimeoutMessage: (modelName) => `Numbering PDF Vision OCR (${modelName}) timed out after 65s`,
      generateForModel: (modelName, client) =>
        client.models.generateContent({
          model: modelName,
          contents: [
            {
              role: "user",
              parts: [
                { inlineData: { mimeType: "application/pdf", data: chunkBase64 } },
                {
                  text: `Extract every line verbatim with its EXACT printed numbering symbol (pages ${start + 1}-${end}). Preserve ①②③④, ١-, أ ), [السؤال الثالث]: character-for-character.`,
                },
              ],
            },
          ],
          config: {
            systemInstruction,
            ...buildSafeThinkingConfig(modelName),
            maxOutputTokens: 24576,
          },
        }),
    });

    if (outcome.kind === "success" && outcome.responseText.trim()) {
      extractedChunks.push(outcome.responseText.trim());
    }
  }

  return extractedChunks.join("\n\n");
}

export function registerDocxNumberingRoutes(app: Express): void {
  // 1. Strip all numbering (native Word <w:numPr> + text prefixes) from ANY .docx file
  app.post("/api/docx/numbering/strip", async (req, res) => {
    try {
      const { docxBase64, fileName, options } = req.body || {};
      const docxBuf = decodeCleanBase64(docxBase64);
      if (!docxBuf || !isZipHeader(docxBuf)) {
        return res.status(400).json({
          success: false,
          error: "يرجى إرفاق ملف Word صالح بصيغة (.docx).",
        });
      }
      if (docxBuf.length > MAX_BINARY_BYTES) {
        return res.status(413).json({
          success: false,
          error: "حجم ملف Word يتجاوز الحد المسموح به (60 ميجابايت).",
        });
      }

      const safeOptions: DocxStripOptions = {
        stripWordAutoLists: options?.stripWordAutoLists !== false,
        stripQuestionLabels: options?.stripQuestionLabels !== false,
        stripNumericLists: options?.stripNumericLists !== false,
        stripLetteredChoices: options?.stripLetteredChoices !== false,
        stripCircledNumbers: options?.stripCircledNumbers !== false,
        stripBullets: options?.stripBullets !== false,
        removeOrphanPrefixParagraphs: options?.removeOrphanPrefixParagraphs !== false,
        preserveQuranVerses: options?.preserveQuranVerses !== false,
        includeTables: Boolean(options?.includeTables),
      };

      const result = await stripAllNumberingFromDocx(docxBuf, safeOptions);

      return res.json({
        success: true,
        fileName: buildOutputFileName(fileName, "بدون_ترقيم"),
        docxBase64: Buffer.from(result.buffer).toString("base64"),
        stats: result.stats,
        changes: result.changes.slice(0, 500),
      });
    } catch (err: any) {
      const requestId = logServerError("docxNumbering.strip", err);
      return res.status(500).json({
        success: false,
        error: "تعذر إزالة الترقيم من ملف Word. تأكد أن الملف بصيغة .docx غير محمي بكلمة مرور.",
        requestId,
      });
    }
  });

  // 2. Sync ANY .docx file's numbering 100% verbatim against its original source PDF (or image / text)
  app.post("/api/docx/numbering/sync-with-pdf", async (req, res) => {
    try {
      const { docxBase64, fileName, pdfBase64, pdfText, options } = req.body || {};
      const docxBuf = decodeCleanBase64(docxBase64);
      if (!docxBuf || !isZipHeader(docxBuf)) {
        return res.status(400).json({
          success: false,
          error: "يرجى إرفاق ملف Word صالح بصيغة (.docx).",
        });
      }
      if (docxBuf.length > MAX_BINARY_BYTES) {
        return res.status(413).json({
          success: false,
          error: "حجم ملف Word يتجاوز الحد المسموح به (60 ميجابايت).",
        });
      }

      let sourcePdfText = typeof pdfText === "string" ? pdfText.trim() : "";
      let extractionSource: "provided_text" | "digital_pdf" | "vision_ocr" | "hybrid_pdf" = "provided_text";
      let totalPdfPages = 1;

      if (!sourcePdfText) {
        const pdfBuf = decodeCleanBase64(pdfBase64);
        if (!pdfBuf || (!isPdfHeader(pdfBuf) && !isImageHeader(pdfBuf))) {
          return res.status(400).json({
            success: false,
            error: "يرجى إرفاق ملف PDF الأصلي (أو صورة الصفحة الأصلية) لمطابقة الترقيم.",
          });
        }
        if (pdfBuf.length > MAX_BINARY_BYTES) {
          return res.status(413).json({
            success: false,
            error: "حجم ملف PDF الأصلي يتجاوز الحد المسموح به (60 ميجابايت).",
          });
        }

        if (isPdfHeader(pdfBuf)) {
          const direct = await extractDirectTextFromPdf(pdfBuf).catch(() => null);
          totalPdfPages = direct?.totalPages || 1;
          if (direct && direct.hasDigitalText && direct.cleanRatio >= 0.65 && direct.markdown.trim().length > 40) {
            sourcePdfText = direct.markdown;
            extractionSource = "digital_pdf";
          } else {
            sourcePdfText = await extractScannedPdfLinesWithVision(pdfBuf, "application/pdf");
            extractionSource = direct?.hasDigitalText ? "hybrid_pdf" : "vision_ocr";
          }
        } else {
          const imgMime = detectImageMime(pdfBuf);
          sourcePdfText = await extractScannedPdfLinesWithVision(pdfBuf, imgMime);
          extractionSource = "vision_ocr";
        }
      }

      if (!sourcePdfText.trim()) {
        return res.status(422).json({
          success: false,
          error: "تعذر استخراج نص مقروء من الملف الأصلي للمقارنة. يرجى التأكد من وضوح الـ PDF.",
        });
      }

      const safeOptions: DocxSyncOptions = {
        removeInventedOrphans: options?.removeInventedOrphans !== false,
        stripConflictingAutoLists: options?.stripConflictingAutoLists !== false,
        includeTables: Boolean(options?.includeTables),
        minMatchScore:
          typeof options?.minMatchScore === "number" &&
          options.minMatchScore >= 0.5 &&
          options.minMatchScore <= 0.95
            ? options.minMatchScore
            : 0.72,
      };

      const result = await syncDocxNumberingWithPdf(docxBuf, sourcePdfText, safeOptions);

      return res.json({
        success: true,
        fileName: buildOutputFileName(fileName, "ترقيم_مطابق_للأصل"),
        docxBase64: Buffer.from(result.buffer).toString("base64"),
        stats: result.stats,
        changes: result.changes.slice(0, 500),
        extractionSource,
        totalPdfPages,
      });
    } catch (err: any) {
      const requestId = logServerError("docxNumbering.syncWithPdf", err);
      return res.status(500).json({
        success: false,
        error: "تعذر مطابقة ترقيم ملف Word مع ملف PDF الأصلي. يرجى المحاولة مرة أخرى.",
        requestId,
      });
    }
  });

  // 3. Restyle / unify or flatten auto-numbering across ANY .docx file
  app.post("/api/docx/numbering/restyle", async (req, res) => {
    try {
      const { docxBase64, fileName, targetStyle, options } = req.body || {};
      const docxBuf = decodeCleanBase64(docxBase64);
      if (!docxBuf || !isZipHeader(docxBuf)) {
        return res.status(400).json({
          success: false,
          error: "يرجى إرفاق ملف Word صالح بصيغة (.docx).",
        });
      }
      if (docxBuf.length > MAX_BINARY_BYTES) {
        return res.status(413).json({
          success: false,
          error: "حجم ملف Word يتجاوز الحد المسموح به (60 ميجابايت).",
        });
      }
      if (!ALLOWED_RESTYLE_TARGETS.has(targetStyle)) {
        return res.status(400).json({
          success: false,
          error: "نمط الترقيم المطلوب غير صالح.",
        });
      }

      const safeOptions: DocxRestyleOptions = {
        includeTables: Boolean(options?.includeTables),
        resetCounterOnHeadings: options?.resetCounterOnHeadings !== false,
      };

      const result = await restyleDocxNumbering(docxBuf, targetStyle as DocxRestyleTarget, safeOptions);

      return res.json({
        success: true,
        fileName: buildOutputFileName(fileName, "ترقيم_موحد"),
        docxBase64: Buffer.from(result.buffer).toString("base64"),
        stats: result.stats,
        changes: result.changes.slice(0, 500),
      });
    } catch (err: any) {
      const requestId = logServerError("docxNumbering.restyle", err);
      return res.status(500).json({
        success: false,
        error: "تعذر توحيد نمط الترقيم في ملف Word. يرجى المحاولة مرة أخرى.",
        requestId,
      });
    }
  });

  // 4. Deep Smart Document Numbering Scanner (works on .docx, .pdf exported from Word, images, or Markdown)
  app.post("/api/docx/numbering/scan", async (req, res) => {
    try {
      const { fileBase64, fileName, markdownText } = req.body || {};
      const safeName =
        typeof fileName === "string" && fileName.trim() ? fileName.trim().slice(0, 140) : "document";

      if (typeof markdownText === "string" && markdownText.trim()) {
        if (markdownText.length > MAX_MARKDOWN_CHARS) {
          return res.status(413).json({
            success: false,
            error: "حجم النص يتجاوز الحد الأقصى المسموح به للفحص.",
          });
        }
        const safeText = sanitizeMarkdownOutput(markdownText);
        const report = scanMarkdownOrPdfText(safeText);
        return res.json({
          success: true,
          sourceType: "markdown",
          fileName: safeName,
          totalPages: Math.max(1, (safeText.match(/---PAGE_BREAK---/g) || []).length + 1),
          extractionSource: "provided_text",
          report,
          extractedMarkdown: safeText,
        });
      }

      const buf = decodeCleanBase64(fileBase64);
      if (!buf) {
        return res.status(400).json({
          success: false,
          error: "يرجى إرفاق ملف Word (.docx) أو ملف PDF (أو صورة) للفحص.",
        });
      }
      if (buf.length > MAX_BINARY_BYTES) {
        return res.status(413).json({
          success: false,
          error: "حجم الملف يتجاوز الحد المسموح به (60 ميجابايت).",
        });
      }

      if (isZipHeader(buf)) {
        const report = await scanDocxBinary(buf);
        return res.json({
          success: true,
          sourceType: "docx",
          fileName: safeName,
          totalPages: Math.max(1, Math.round(report.totalParagraphs / 28)),
          extractionSource: "docx_xml",
          report,
        });
      }

      if (isPdfHeader(buf) || isImageHeader(buf)) {
        const extracted = await extractTextFromPdfOrImageBuffer(buf);
        if (!extracted.text.trim()) {
          return res.status(422).json({
            success: false,
            error: "تعذر استخراج نص مقروء من الملف لفحص الترقيم.",
          });
        }
        const report = scanMarkdownOrPdfText(extracted.text);
        return res.json({
          success: true,
          sourceType: extracted.sourceType,
          fileName: safeName,
          totalPages: extracted.totalPages,
          extractionSource: extracted.extractionSource,
          report,
          extractedMarkdown: extracted.text,
        });
      }

      return res.status(400).json({
        success: false,
        error: "صيغة الملف غير مدعومة. يرجى رفع ملف Word (.docx) أو PDF أو صورة.",
      });
    } catch (err: any) {
      const requestId = logServerError("docxNumbering.scan", err);
      return res.status(500).json({
        success: false,
        error: "تعذر إتمام الفحص الذكي لترقيم الملف. يرجى التحقق من سلامة الملف والمحاولة مرة أخرى.",
        requestId,
      });
    }
  });

  // 5. Apply User's Custom Per-Level Numbering Blueprint (works on .docx surgically OR .pdf/markdown -> clean .docx)
  app.post("/api/docx/numbering/apply-rules", async (req, res) => {
    try {
      const { fileBase64, fileName, markdownText, blueprint, fontProfile } = req.body || {};
      const safeBlueprint = sanitizeCustomNumberingBlueprint(blueprint);
      const safeFontProfile: FontProfileId = ALLOWED_FONT_PROFILES.has(fontProfile)
        ? fontProfile
        : "bilingual_publication";

      const buf = decodeCleanBase64(fileBase64);
      if (buf && buf.length > MAX_BINARY_BYTES) {
        return res.status(413).json({
          success: false,
          error: "حجم الملف يتجاوز الحد المسموح به (60 ميجابايت).",
        });
      }

      // Case A: Direct surgical OOXML edit on a .docx file (preserves 100% of original Word styling)
      if (buf && isZipHeader(buf)) {
        const result = await applyCustomNumberingBlueprintToDocx(buf, safeBlueprint);
        return res.json({
          success: true,
          fileName: buildOutputFileName(fileName, "ترقيم_مخصص"),
          docxBase64: Buffer.from(result.buffer).toString("base64"),
          stats: result.stats,
          changes: result.changes.slice(0, 600),
          extractionSource: "docx_xml",
          beforeHealthScore: result.beforeHealthScore,
          afterHealthScore: result.afterHealthScore,
        });
      }

      // Case B: Markdown text OR PDF/image -> apply blueprint & export clean publication-grade .docx
      let sourceText = typeof markdownText === "string" ? markdownText : "";
      let extractionSource: "provided_text" | "digital_pdf" | "hybrid_pdf" | "vision_ocr" = "provided_text";
      let totalPdfPages = 1;

      if (!sourceText.trim()) {
        if (!buf || (!isPdfHeader(buf) && !isImageHeader(buf))) {
          return res.status(400).json({
            success: false,
            error: "يرجى إرفاق ملف Word (.docx) أو ملف PDF أو نص صالح لتطبيق قواعد الترقيم.",
          });
        }
        const extracted = await extractTextFromPdfOrImageBuffer(buf);
        sourceText = extracted.text;
        extractionSource = extracted.extractionSource;
        totalPdfPages = extracted.totalPages;
      } else if (sourceText.length > MAX_MARKDOWN_CHARS) {
        return res.status(413).json({
          success: false,
          error: "حجم النص يتجاوز الحد الأقصى المسموح به.",
        });
      }

      const safeText = sanitizeMarkdownOutput(sourceText);
      const beforeReport = scanMarkdownOrPdfText(safeText);
      const applied = applyCustomNumberingBlueprintToMarkdown(safeText, safeBlueprint);
      const afterReport = scanMarkdownOrPdfText(applied.markdown);

      const polishedMarkdown = polishBilingualBoundariesCore(applied.markdown);
      const docTitle = (typeof fileName === "string" && fileName.trim() ? fileName.trim() : "مستند منسق")
        .replace(/\.(docx|pdf|png|jpe?g|webp|md|txt)$/i, "")
        .slice(0, 180);

      const uint8 = await buildDocxBinary(
        {
          title: docTitle,
          markdown: polishedMarkdown,
          fontProfile: safeFontProfile,
          numberingMode: "preserve_source",
        },
        { docx, JSZip }
      );

      return res.json({
        success: true,
        fileName: buildOutputFileName(fileName, "ترقيم_مخصص"),
        docxBase64: Buffer.from(uint8).toString("base64"),
        stats: applied.stats,
        changes: applied.changes.slice(0, 600),
        extractionSource,
        totalPdfPages,
        beforeHealthScore: beforeReport.healthScore,
        afterHealthScore: afterReport.healthScore,
      });
    } catch (err: any) {
      const requestId = logServerError("docxNumbering.applyRules", err);
      return res.status(500).json({
        success: false,
        error: "تعذر تطبيق قواعد الترقيم المخصصة على الملف. يرجى المحاولة مرة أخرى.",
        requestId,
      });
    }
  });
}
