import type { Express } from "express";
import JSZip from "jszip";
import * as docx from "docx";
import { polishBilingualBoundariesCore } from "../../shared/arabicPipelineCore.js";
import { buildDocxBinary, DOCX_MIME } from "../../shared/typographyDocxCore.js";
import {
  applyCustomNumberingBlueprintToMarkdown,
  isBlueprintDefaultExact,
  sanitizeCustomNumberingBlueprint,
} from "../../shared/docxNumberingRulesCore.js";
import { logServerError, sanitizeMarkdownOutput } from "../utils/errorLogger.js";
import { rasterizeSvgToPngServer } from "../services/diagramService.js";

const MAX_EXPORT_MARKDOWN_CHARS = 12_000_000;

export function registerExportRoutes(app: Express): void {
  // Dedicated binary Word (.docx) export endpoint
  app.post("/api/export-docx", async (req, res) => {
    try {
      const {
        title,
        markdown,
        isRtl,
        author,
        typography,
        fontProfile,
        arabicFont,
        englishFont,
        arabicSizePt,
        englishSizePt,
        numberingMode,
        numberingBlueprint,
      } = req.body || {};

      if (typeof markdown !== "string") {
        return res.status(400).json({ success: false, error: "محتوى المستند مطلوب لتصدير Word." });
      }
      if (markdown.length > MAX_EXPORT_MARKDOWN_CHARS) {
        return res.status(413).json({
          success: false,
          error: "حجم النص يتجاوز الحد الأقصى المسموح به للتصدير في ملف واحد.",
        });
      }

      const safeMarkdown = sanitizeMarkdownOutput(markdown);
      let processedMarkdown = polishBilingualBoundariesCore(safeMarkdown);
      if (numberingMode !== "strip_all" && numberingBlueprint && typeof numberingBlueprint === "object") {
        const safeBlueprint = sanitizeCustomNumberingBlueprint(numberingBlueprint);
        if (!isBlueprintDefaultExact(safeBlueprint)) {
          processedMarkdown = applyCustomNumberingBlueprintToMarkdown(
            processedMarkdown,
            safeBlueprint
          ).markdown;
        }
      }

      const uint8 = await buildDocxBinary(
        {
          title: typeof title === "string" ? title.slice(0, 200) : "مستند محول",
          markdown: processedMarkdown,
          isRtl: typeof isRtl === "boolean" ? isRtl : undefined,
          author: typeof author === "string" ? author.slice(0, 120) : undefined,
          typography,
          fontProfile,
          arabicFont,
          englishFont,
          arabicSizePt,
          englishSizePt,
          numberingMode: numberingMode === "strip_all" ? "strip_all" : "preserve_source",
        },
        { docx, JSZip, svgToPng: rasterizeSvgToPngServer }
      );

      const safeBase = (typeof title === "string" && title.trim() ? title.trim().slice(0, 120) : "document")
        .replace(/\.[^/.]+$/, "")
        .replace(/[^\w\u0600-\u06FF\s.-]/g, "_");
      res.setHeader("Content-Type", DOCX_MIME);
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="document.docx"; filename*=UTF-8''${encodeURIComponent(safeBase + ".docx")}`
      );
      return res.send(Buffer.from(uint8));
    } catch (err: any) {
      const errorId = logServerError("exportDocx.route", err);
      return res.status(500).json({
        success: false,
        error: "تعذر إنشاء ملف Word (.docx). يرجى المحاولة مرة أخرى.",
        requestId: errorId,
      });
    }
  });
}
