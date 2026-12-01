import { PDFParse } from "pdf-parse";
import { toStandardArabic } from "../../shared/arabicText.js";
import {
  polishBilingualBoundariesCore,
  explodeMultipleChoicesCore,
  normalizeExamPoetryAndAyahFormattingCore,
  normalizeBracketsAndPunctuationCore,
} from "../../shared/arabicPipelineCore.js";
import { evaluateDocumentDigitalCoverage, stripRepeatedBannerLines } from "../../shared/pdfTriageCore.js";
import {
  detectPdfUnderlines,
  applyVerifiedUnderlinesToPageText,
  normalizeCombiningUnderlines,
  type PdfUnderlineDetectionResult,
} from "../pdfUnderlineExtractor.js";
import { extractPdfStructure } from "./pdfStructureExtractor.js";

/**
 * Line-join threshold handed to pdf-parse fallback. Matches `Math.abs(lastY - item.transform[5]) < 4`.
 */
const LINE_JOIN_Y_THRESHOLD = 4;
const PAGE_BREAK_MARKER = "---PAGE_BREAK---";

export interface DirectPdfExtractionResult {
  text: string;
  markdown: string;
  totalPages: number;
  hasDigitalText: boolean;
  isFullyDigital: boolean;
  cleanRatio: number;
  cleanPageNumbers: number[];
  scannedPageNumbers: number[];
  digitalPagesByNumber: Record<number, string>;
}

function normalizeDirectMarkdown(rawMd: string): string {
  return normalizeBracketsAndPunctuationCore(
    normalizeExamPoetryAndAyahFormattingCore(
      explodeMultipleChoicesCore(
        polishBilingualBoundariesCore(
          toStandardArabic(normalizeCombiningUnderlines(rawMd))
        )
      )
    )
  );
}

/**
 * Direct PDF text extraction helper using unified coordinate-aware pdfjs extraction
 * (single PDF load for text geometry, RTL tables, X-gap spacing, and vector underlines).
 * Evaluates per-page cleanliness against watermarks, PUA glyphs, and mojibake so partial
 * or scanned PDFs accurately expose clean vs scanned page numbers for hybrid recovery.
 */
export async function extractDirectTextFromPdf(
  pdfBuffer: Buffer
): Promise<DirectPdfExtractionResult> {
  const structured = await extractPdfStructure(pdfBuffer).catch(() => null);

  if (structured && structured.pages.length > 0 && structured.hasDigitalText) {
    const coverage = evaluateDocumentDigitalCoverage(structured.pages.map((p) => p.rawText));
    const cleanSet = new Set(coverage.cleanPageNumbers);
    const digitalPagesByNumber: Record<number, string> = {};

    const rawText = structured.pages
      .map((p) => p.rawText.replace(/[\u0332\u0333]/g, ""))
      .join(`\n\n${PAGE_BREAK_MARKER}\n\n`);

    const formattedPages: string[] = [];
    for (const p of structured.pages) {
      if (cleanSet.has(p.pageNumber) && p.markdownText.trim().length > 0) {
        const strippedBannerMd = stripRepeatedBannerLines(p.markdownText, coverage.repeatedBanners);
        const normalizedPageMd = normalizeDirectMarkdown(strippedBannerMd);
        digitalPagesByNumber[p.pageNumber] = normalizedPageMd;
        formattedPages.push(normalizedPageMd);
      }
    }

    const fullMarkdown = formattedPages.join(`\n\n${PAGE_BREAK_MARKER}\n\n`);

    return {
      text: rawText,
      markdown: fullMarkdown,
      totalPages: structured.totalPages,
      hasDigitalText: coverage.hasAnyDigitalPage && formattedPages.length > 0,
      isFullyDigital: coverage.isFullyDigital,
      cleanRatio: coverage.cleanRatio,
      cleanPageNumbers: coverage.cleanPageNumbers,
      scannedPageNumbers: coverage.scannedPageNumbers,
      digitalPagesByNumber,
    };
  }

  // Fallback path (when pdfjs structure is empty or non-standard stream)
  const parser = new PDFParse({ data: new Uint8Array(pdfBuffer) });

  try {
    const [parsed, underlineResult] = await Promise.all([
      parser.getText({ lineThreshold: LINE_JOIN_Y_THRESHOLD }),
      detectPdfUnderlines(pdfBuffer).catch(
        () => ({ pages: [], totalUnderlines: 0 } as PdfUnderlineDetectionResult)
      ),
    ]);

    const underlineByPage = new Map<number, string[]>();
    for (const pg of underlineResult.pages) {
      if (pg.underlinedPhrases.length > 0) {
        underlineByPage.set(pg.pageNumber, pg.underlinedPhrases);
      }
    }

    const rawPageTexts =
      parsed.pages.length > 0 ? parsed.pages.map((page) => page.text) : [parsed.text];

    const rawText = rawPageTexts
      .map((pg) => pg.replace(/[\u0332\u0333]/g, ""))
      .join(`\n\n${PAGE_BREAK_MARKER}\n\n`);
    const totalPages = parsed.total || rawPageTexts.length || 1;
    const coverage = evaluateDocumentDigitalCoverage(rawPageTexts);
    const cleanSet = new Set(coverage.cleanPageNumbers);
    const digitalPagesByNumber: Record<number, string> = {};

    const formattedPages: string[] = [];
    rawPageTexts.forEach((rawPage: string, idx: number) => {
      const pageNum = idx + 1;
      if (!cleanSet.has(pageNum)) return;
      const page = rawPage.trim();
      if (!page) return;
      const lines = page.split("\n");
      const mdLines = lines.map((line: string) => {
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
      const mdPage = stripRepeatedBannerLines(mdLines.join("\n"), coverage.repeatedBanners);
      const withUnderlines = applyVerifiedUnderlinesToPageText(
        mdPage,
        underlineByPage.get(pageNum) || [],
        false
      );
      const normalizedPageMd = normalizeDirectMarkdown(withUnderlines);
      if (normalizedPageMd.trim().length > 0) {
        digitalPagesByNumber[pageNum] = normalizedPageMd;
        formattedPages.push(normalizedPageMd);
      }
    });

    const fullMarkdown = formattedPages.join(`\n\n${PAGE_BREAK_MARKER}\n\n`);

    return {
      text: rawText,
      markdown: fullMarkdown,
      totalPages,
      hasDigitalText: coverage.hasAnyDigitalPage && formattedPages.length > 0,
      isFullyDigital: coverage.isFullyDigital,
      cleanRatio: coverage.cleanRatio,
      cleanPageNumbers: coverage.cleanPageNumbers,
      scannedPageNumbers: coverage.scannedPageNumbers,
      digitalPagesByNumber,
    };
  } finally {
    await parser.destroy();
  }
}
