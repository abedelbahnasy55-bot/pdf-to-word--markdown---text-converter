/**
 * One-Click Book Factory Core (Cross-Runtime: Browser, Server, MCP)
 *
 * Deterministic production pipeline that takes 1..20 Word (.docx) chapters and
 * executes the full publishing chain in one call:
 *   1. Numbering Hygiene & Auto-Fix (strips double numbering / conflicts)
 *   2. Semantic Style Kit Application (Word Paragraph + Character Styles)
 *   3. Pre-Publish Quality Audit (Before -> After readiness score)
 *   4. InDesign IDML Package Generation & XML Integrity Inspection
 *   5. Standalone Print Proof HTML (RTL paginated spreads for PDF review)
 *   6. Packaged Delivery ZIP (Word + IDML + Proof HTML + Mapping Guide + QA Report)
 */

import JSZip from 'jszip';
import {
  analyzeDocxForStyling,
  getDesignerStyleKit,
  type ApplyDesignerStylesOptions,
  type PageFormatId,
  type PrePublishAuditReport,
} from './docxStylingCore';
import {
  autoFixDocxPrePublish,
  inspectIdmlPackage,
  MAX_BATCH_EXPORT_FILES,
  MAX_BATCH_TOTAL_BYTES,
  type BatchExportInputFile,
} from './docxPublishWorkbenchCore';
import { buildIdmlFromStyledDocx } from './indesignIdmlCore';
import { generatePrintProofHtml } from './printProofCore';
import { loadSafeZip } from './safeZipCore';

export interface BookFactoryChapterReport {
  fileName: string;
  title: string;
  styledDocxPath: string;
  idmlPath: string;
  proofHtmlPath: string;
  paragraphsCount: number;
  styledParagraphs: number;
  underlineRunsPreserved: number;
  quranParagraphsCount: number;
  beforeReadinessPercent: number;
  afterReadinessPercent: number;
  readinessDelta: number;
  readinessStatus: PrePublishAuditReport['readinessStatus'];
  actionsTakenCount: number;
  idmlValid: boolean;
  idmlParagraphStylesCount: number;
  idmlCharacterStylesCount: number;
  estimatedProofPages: number;
}

export interface BookFactoryOptions extends ApplyDesignerStylesOptions {
  bookTitle?: string;
  authorLine?: string;
  fixNumbering?: boolean;
  includePrintProof?: boolean;
  showMarginGuides?: boolean;
  showCropMarks?: boolean;
}

export interface BookFactoryResult {
  zipBuffer: Uint8Array;
  bookTitle: string;
  kitId: string;
  kitNameArabic: string;
  pageFormat: PageFormatId;
  chaptersCount: number;
  totalParagraphs: number;
  totalProofPages: number;
  avgBeforeReadinessPercent: number;
  avgAfterReadinessPercent: number;
  avgReadinessDelta: number;
  chapters: BookFactoryChapterReport[];
  combinedProofHtml?: string;
  generatedAt: string;
}

function sanitizeSafeSegment(raw: string, fallback: string): string {
  const cleaned = String(raw || '')
    .replace(/\.(docx|dotx|pdf|md|txt|idml|zip)$/i, '')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\.{2,}/g, '_')
    .trim()
    .slice(0, 72);
  return cleaned || fallback;
}

export async function runBookFactoryPipeline(
  files: BatchExportInputFile[],
  options: BookFactoryOptions = {}
): Promise<BookFactoryResult> {
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error('يرجى إضافة فصل واحد على الأقل لتشغيل مصنع الكتاب.');
  }
  if (files.length > MAX_BATCH_EXPORT_FILES) {
    throw new Error(`الحد الأقصى لمصنع الكتاب هو ${MAX_BATCH_EXPORT_FILES} فصلاً في الحزمة الواحدة.`);
  }

  let totalBytes = 0;
  for (const file of files) {
    if (!file?.docxBuffer || file.docxBuffer.byteLength === 0) {
      throw new Error(`ملف فارغ أو غير صالح: ${file?.fileName || 'بدون اسم'}`);
    }
    totalBytes += file.docxBuffer.byteLength;
    if (totalBytes > MAX_BATCH_TOTAL_BYTES) {
      throw new Error('إجمالي حجم ملفات الكتاب يتجاوز الحد المسموح (80 ميجابايت).');
    }
  }

  const kit = getDesignerStyleKit(options.kitId);
  const pageFormat: PageFormatId = options.pageFormat || kit.pageFormat;
  const bookTitle = (options.bookTitle || kit.nameArabic || 'مشروع كتاب').trim().slice(0, 120);
  const includePrintProof = options.includePrintProof !== false;
  const archive = new JSZip();

  const chapters: BookFactoryChapterReport[] = [];
  const usedNames = new Set<string>();
  let totalParagraphs = 0;
  let totalProofPages = 0;
  let sumBefore = 0;
  let sumAfter = 0;
  let runningPageCursor = 1;
  let firstProofHtml: string | undefined;

  for (let i = 0; i < files.length; i++) {
    const entry = files[i];
    await loadSafeZip(entry.docxBuffer);

    let base = sanitizeSafeSegment(entry.fileName, `chapter_${i + 1}`);
    if (usedNames.has(base)) {
      base = `${base}_${i + 1}`;
    }
    usedNames.add(base);

    const chapterPrefix = String(i + 1).padStart(2, '0');
    const styledDocxPath = `word/${chapterPrefix}_${base}_styled.docx`;
    const idmlPath = `indesign/${chapterPrefix}_${base}.idml`;
    const proofHtmlPath = `proof/${chapterPrefix}_${base}_proof.html`;

    // Stage 1-3: Numbering Hygiene + Style Kit Application + Before/After Audit
    const autoFixed = await autoFixDocxPrePublish(entry.docxBuffer, {
      kitId: kit.id,
      targetApp: options.targetApp || 'both',
      pageFormat,
      cleanDirectFormatting: options.cleanDirectFormatting ?? true,
      fixNumbering: options.fixNumbering,
      roleOverrides: options.roleOverrides,
      paragraphRoleOverrides: options.paragraphRoleOverrides,
      templateBuffer: options.templateBuffer,
      templateRoleMap: options.templateRoleMap,
    });

    archive.file(styledDocxPath, autoFixed.fixedDocxBuffer);

    // Stage 4: InDesign IDML Export + XML Integrity Verification
    const idmlOut = await buildIdmlFromStyledDocx(
      autoFixed.fixedDocxBuffer,
      {
        documentName: `${base}.docx`,
        pageFormat,
        kitId: kit.id,
        roleOverrides: options.roleOverrides,
        templateBuffer: options.templateBuffer,
        templateRoleMap: options.templateRoleMap,
        templateCharRoleMap: options.templateCharRoleMap,
      }
    );
    archive.file(idmlPath, idmlOut.idmlBuffer);

    const idmlInspection = await inspectIdmlPackage(idmlOut.idmlBuffer);

    // Stage 5: Print Proof HTML Generation (paginated RTL with running headers & page numbers)
    const afterAnalysis = await analyzeDocxForStyling(autoFixed.fixedDocxBuffer);
    let chapterProofPages = 0;
    if (includePrintProof) {
      const proof = generatePrintProofHtml(afterAnalysis, {
        bookTitle,
        chapterTitle: entry.fileName.replace(/\.(docx|dotx|pdf|md)$/i, ''),
        authorLine: options.authorLine,
        pageFormat,
        kitId: kit.id,
        showMarginGuides: options.showMarginGuides ?? true,
        showCropMarks: options.showCropMarks ?? true,
        startPageNumber: runningPageCursor,
        roleOverrides: options.roleOverrides,
      });
      archive.file(proofHtmlPath, proof.html);
      chapterProofPages = proof.pageCount;
      runningPageCursor += proof.pageCount;
      if (!firstProofHtml) firstProofHtml = proof.html;
    }

    const chapterReport: BookFactoryChapterReport = {
      fileName: entry.fileName,
      title: entry.fileName.replace(/\.(docx|dotx|pdf|md)$/i, ''),
      styledDocxPath,
      idmlPath,
      proofHtmlPath: includePrintProof ? proofHtmlPath : '',
      paragraphsCount: autoFixed.afterAnalysis.nonEmptyParagraphs,
      styledParagraphs: autoFixed.styleResult.stats.styledParagraphs,
      underlineRunsPreserved: autoFixed.afterAnalysis.underlineRunsCount,
      quranParagraphsCount: autoFixed.afterAnalysis.quranParagraphsCount,
      beforeReadinessPercent: autoFixed.beforeAudit.readinessPercent,
      afterReadinessPercent: autoFixed.afterAudit.readinessPercent,
      readinessDelta: autoFixed.readinessDelta,
      readinessStatus: autoFixed.afterAudit.readinessStatus,
      actionsTakenCount: autoFixed.actionsTaken.length,
      idmlValid: idmlInspection.integrityChecks.every((c) => c.passed),
      idmlParagraphStylesCount: idmlInspection.paragraphStyles.length,
      idmlCharacterStylesCount: idmlInspection.characterStyles.length,
      estimatedProofPages: chapterProofPages,
    };

    chapters.push(chapterReport);
    totalParagraphs += chapterReport.paragraphsCount;
    totalProofPages += chapterProofPages;
    sumBefore += chapterReport.beforeReadinessPercent;
    sumAfter += chapterReport.afterReadinessPercent;
  }

  const avgBefore = Math.round(sumBefore / chapters.length);
  const avgAfter = Math.round(sumAfter / chapters.length);
  const generatedAt = new Date().toISOString();

  // Stage 6: Add QA Report JSON + Readable Arabic Manifest README
  const qaManifest = {
    bookTitle,
    authorLine: options.authorLine || null,
    kitId: kit.id,
    kitNameArabic: kit.nameArabic,
    pageFormat,
    chaptersCount: chapters.length,
    totalParagraphs,
    totalProofPages,
    avgBeforeReadinessPercent: avgBefore,
    avgAfterReadinessPercent: avgAfter,
    avgReadinessDelta: avgAfter - avgBefore,
    generatedAt,
    chapters,
  };
  archive.file('BOOK_FACTORY_REPORT.json', JSON.stringify(qaManifest, null, 2));

  const readmeLines = [
    `حزمة مصنع الكتاب — ${bookTitle}`,
    `القالب المطبق: ${kit.nameArabic} (${kit.id})`,
    `مقاس الصفحة: ${pageFormat}`,
    `عدد الفصول: ${chapters.length}`,
    `إجمالي الفقرات: ${totalParagraphs}`,
    `متوسط الجاهزية قبل ← بعد: ${avgBefore}% ← ${avgAfter}% (${avgAfter - avgBefore >= 0 ? '+' : ''}${avgAfter - avgBefore}%)`,
    `إجمالي صفحات إثبات الطباعة: ${totalProofPages}`,
    '',
    'محتويات الحزمة:',
    '- word/      ملفات Word (.docx) منسقة بستايلات فقرات وحروف حقيقية بعد إصلاح الترقيم',
    '- indesign/  حزم Adobe InDesign (.idml) مطابقة لنفس الستايلات والهوامش',
    '- proof/     ملفات إثبات طباعة HTML قابلة للحفظ مباشرة كـ PDF للمراجعة قبل المطبعة',
    '- BOOK_FACTORY_REPORT.json  تقرير الجودة والتدقيق الكامل لكل فصل',
  ];
  archive.file('README_AR.txt', readmeLines.join('\n'));

  const zipBuffer = await archive.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    zipBuffer,
    bookTitle,
    kitId: kit.id,
    kitNameArabic: kit.nameArabic,
    pageFormat,
    chaptersCount: chapters.length,
    totalParagraphs,
    totalProofPages,
    avgBeforeReadinessPercent: avgBefore,
    avgAfterReadinessPercent: avgAfter,
    avgReadinessDelta: avgAfter - avgBefore,
    chapters,
    combinedProofHtml: firstProofHtml,
    generatedAt,
  };
}
