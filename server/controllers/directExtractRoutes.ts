import type { Express } from "express";
import { extractDirectTextFromPdf } from "../services/directPdfExtractor.js";
import type { GovernanceManager } from "../governanceManager.js";
import {
  logServerError,
  sanitizeMarkdownOutput,
  validateUploadedFileSignature,
} from "../utils/errorLogger.js";

export function registerDirectExtractRoutes(
  app: Express,
  governance?: GovernanceManager
): void {
  app.post("/api/extract-direct-pdf", async (req, res) => {
    const startedAt = Date.now();
    const isManagedClient = req.headers["x-telemetry-managed"] === "1";
    try {
      const { pdfBase64, filename } = req.body;
      if (!pdfBase64 || typeof pdfBase64 !== "string") {
        return res.status(400).json({ success: false, error: "لم يتم إرفاق بيانات الملف." });
      }
      const cleanBase64 = pdfBase64.replace(/^data:[^;]+;base64,/, "").trim();
      const pdfBuffer = Buffer.from(cleanBase64, "base64");

      const sigCheck = validateUploadedFileSignature(
        pdfBuffer,
        typeof filename === "string" ? filename : "document.pdf",
        "application/pdf"
      );
      if (!sigCheck.valid || sigCheck.detectedMime !== "application/pdf") {
        return res.status(400).json({
          success: false,
          error: sigCheck.error || "الملف المرفوع ليس ملف PDF صالحاً.",
        });
      }

      const result = await extractDirectTextFromPdf(pdfBuffer);

      if (!result.hasDigitalText) {
        return res.json({
          success: false,
          hasDigitalText: false,
          error:
            "لم يتم العثور على طبقة نصوص رقمية نظيفة في الملف (الملف عبارة عن صور ممسوحة ضوئياً أو علامات مائية ويحتاج إلى التعرف البصري OCR).",
        });
      }

      const safeMarkdown = sanitizeMarkdownOutput(result.markdown);
      const safeDigitalPages: Record<number, string> = {};
      if (result.digitalPagesByNumber) {
        for (const [pageKey, pageMd] of Object.entries(result.digitalPagesByNumber)) {
          safeDigitalPages[Number(pageKey)] = sanitizeMarkdownOutput(pageMd);
        }
      }

      const isArabic = (safeMarkdown.match(/[\u0600-\u06FF]/g) || []).length > 20;

      if (governance && !isManagedClient && result.isFullyDigital) {
        const identity = governance.extractClientIdentity(req);
        const wordsCount = result.text.trim() ? result.text.trim().split(/\s+/).length : 0;
        governance.recordConversionEvent({
          clientId: identity.clientId,
          ip: identity.ip,
          deviceLabel: identity.deviceLabel,
          fileName: filename || "document.pdf",
          fileSize: pdfBuffer.byteLength,
          mimeType: "application/pdf",
          operation: "direct-extract",
          status: "completed",
          pagesCount: result.totalPages || 1,
          wordsCount,
          charsCount: safeMarkdown.length,
          extractionMethod: "direct_digital_extraction",
          durationMs: Date.now() - startedAt,
          startedAt,
          completedAt: Date.now(),
        });
      }

      return res.json({
        success: true,
        hasDigitalText: true,
        data: {
          title: (typeof filename === "string" ? filename : "document").replace(/\.[^/.]+$/, ""),
          detectedLanguage: isArabic ? "العربية" : "English",
          textDirection: isArabic ? "rtl" : "ltr",
          hasArabicText: isArabic,
          hasMathOrScience: /\$[^$\n]+?\$|\\frac|\\sqrt|\\vec/.test(safeMarkdown),
          hasTables: safeMarkdown.includes("|"),
          hasHandwriting: false,
          markdown: safeMarkdown,
          plainText: result.text,
          totalPages: result.totalPages,
          isFullyDigital: result.isFullyDigital,
          cleanRatio: result.cleanRatio,
          cleanPageNumbers: result.cleanPageNumbers,
          scannedPageNumbers: result.scannedPageNumbers,
          digitalPagesByNumber: safeDigitalPages,
          method: result.isFullyDigital ? "direct_digital_extraction" : "hybrid_partial_digital",
        },
      });
    } catch (err: any) {
      const errorId = logServerError("directExtract.route", err);
      return res.status(500).json({
        success: false,
        error: "تعذر الاستخراج الرقمي المباشر لهذا الملف. يرجى المحاولة مرة أخرى.",
        requestId: errorId,
      });
    }
  });
}
