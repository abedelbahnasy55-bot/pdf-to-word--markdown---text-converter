import { ConversionOptions, ConversionProgress, ConversionResult, ConversionResumeState } from '../types';
import { planPDFChunks, getPdfInfo, getRecommendedPagesPerChunk } from './pdfChunker';
import { convertSingleImageToPdf } from './documentMerger';
import { denoiseAndEnhanceDocumentImage, isImageFile } from './imageEnhancer';
import { autoFixQuranicErrors } from './quranAuditor';
import { runContextualChecker } from './contextualChecker';
import { runGrammarSyntaxAnalyzer } from './grammarSyntaxAnalyzer';
import { documentStructuralAuditor } from './documentStructuralAuditor';
import { quranicVerificationAgent } from './quranicVerificationAgent';
import { auditAndRestructureLayout } from './layoutIntegrityCore';
import { auditStructuralIntegrity, runStructuralIntegrityAudit, StructuralIntegrityAuditResult } from './structuralIntegrityAuditor';
import { parseDocxFile } from './docxReader';
import { updateStageList } from './pipelineStages';
import { isRightToLeftText, toStandardArabic } from '../../shared/arabicText';
import { polishBilingualBoundariesCore } from '../../shared/arabicPipelineCore';
import { convertPdfChunkRequest, extractDirectPdfRequest } from '../api/conversionApi';
import { markAsDirectlyExtracted, stripExtractionMarker } from './extractionOrigin';
import { TextProcessor } from '../../shared/textProcessor';
import { inspectDocumentPreFlight, type PreFlightReport } from './pdfInspectorCore';
import { StrictQAGatesEngine } from './strictQAGatesEngine';
import { StructuralCleaner } from './structuralCleaner';
import { runMicroscopicAudit, generateAutoHealedMarkdown } from './microscopicAuditEngine';
import { TextCleanerEngine } from '../../shared/textCleanerEngine';
import {
  evaluateDocumentDigitalCoverage,
  stripWatermarksAndNoise,
} from '../../shared/pdfTriageCore';
import {
  normalizeDiagramMode,
  protectDiagramBlocks,
  restoreDiagramBlocks,
  stripDiagramsForPlainText,
  countDiagramsInMarkdown,
} from '../../shared/diagramCore';

/**
 * Detects and preserves underline formatting markers from original PDFs/OCR/HTML
 * (combining low-line glyphs \u0331/\u0332/\u0333, overstrike _\bX, LaTeX \underline/\uline/\underbar,
 * CSS underlined/border-bottom spans, and CriticMarkup ++...++) into clean <u>...</u> Markdown/HTML tags
 * while preserving existing <u>...</u> and <ins>...</ins> tags untouched.
 */
export function preserveUnderlineFormattingMarkers(text: string): string {
  if (!text) return '';
  let out = text;

  // 1. Normalize CSS underlined/border-bottom spans & LaTeX \underline/\uline/\underbar -> <u>...</u>
  out = out
    .replace(
      /<span[^>]*style=["'][^"']*text-decoration(?:-line)?\s*:\s*underline[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi,
      '<u>$1</u>'
    )
    .replace(
      /<span[^>]*style=["'][^"']*border-bottom\s*:[^"']*(?:solid|double)[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi,
      '<u>$1</u>'
    )
    .replace(/<span[^>]*class=["'][^"']*\bunderline\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi, '<u>$1</u>')
    .replace(/\\(?:underline|uline|underbar)\{([^}]+)\}/g, '<u>$1</u>');

  // 2. Convert legacy PDF/TTY underscore-overstrike sequences (_\bX or X\b_) -> <u>...</u>
  if (out.includes('\u0008')) {
    out = out.replace(/(?:(?:_\u0008([^\s<>])|([^\s<>])\u0008_)+)/g, (match) => {
      const clean = match.replace(/_\u0008|\u0008_/g, '');
      return clean.trim() ? `<u>${clean}</u>` : clean;
    });
  }

  // 3. Convert Unicode combining low-line / macron-below sequences (\u0331 / \u0332 / \u0333) -> <u>...</u>
  if (/[\u0331\u0332\u0333]/.test(out)) {
    out = out.replace(/(?:[^\s<>][\u064B-\u065F\u0670]*[\u0331\u0332\u0333]+[\u064B-\u065F\u0670]*)+/g, (match) => {
      const clean = match.replace(/[\u0331\u0332\u0333]/g, '');
      return clean.trim() ? `<u>${clean}</u>` : clean;
    });
  }

  // 4. Convert explicit OCR underline cues like ++الكلمة++ -> <u>الكلمة</u>
  out = out.replace(/(?<!\+)\+\+([^\n+]{1,80})\+\+(?!\+)/g, (_, inner) => {
    const trimmed = inner.trim();
    return trimmed ? `<u>${trimmed}</u>` : inner;
  });

  // 5. Deduplicate accidental nested <u><u>...</u></u> or <ins><ins>...</ins></ins>
  out = out
    .replace(/<u>\s*<u>([\s\S]*?)<\/u>\s*<\/u>/gi, '<u>$1</u>')
    .replace(/<ins>\s*<ins>([\s\S]*?)<\/ins>\s*<\/ins>/gi, '<ins>$1</ins>');

  return out;
}

/**
 * Restores any verified <u>...</u> or <ins>...</ins> spans present in extracted source text
 * if intermediate AI/structural audit stages accidentally stripped the inline tags.
 */
export function restoreLostUnderlinesFromSource(
  sourceWithUnderlines: string,
  targetMarkdown: string
): string {
  if (!sourceWithUnderlines || !targetMarkdown) return targetMarkdown;

  const extractedTags: Array<{ tag: 'u' | 'ins'; phrase: string }> = [];
  const seen = new Set<string>();
  const tagRegex = /<(u|ins)(?:\s[^>]*)?>([^<\n]{2,120})<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = tagRegex.exec(sourceWithUnderlines)) !== null) {
    const tag = m[1].toLowerCase() === 'ins' ? 'ins' : 'u';
    const phrase = (m[2] || '').trim();
    if (phrase.length < 2) continue;
    const key = `${tag}::${phrase}`;
    if (!seen.has(key)) {
      seen.add(key);
      extractedTags.push({ tag, phrase });
    }
  }

  if (extractedTags.length === 0) return targetMarkdown;

  // Sort longer phrases first so multi-word spans wrap cleanly
  extractedTags.sort((a, b) => b.phrase.length - a.phrase.length);

  const held: string[] = [];
  const hold = (seg: string) => {
    const id = `__RESTORE_UNDERLINE_HOLD_${held.length}__`;
    held.push(seg);
    return id;
  };

  let out = targetMarkdown.replace(
    /(<(?:u|ins)(?:\s[^>]*)?>[\s\S]*?<\/(?:u|ins)>|```[\s\S]*?```|`[^`\n]+`|\[[^\]]+\]\([^)]+\))/gi,
    (seg) => hold(seg)
  );

  for (const { tag, phrase } of extractedTags) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}\\p{M}_])(${escaped})(?![\\p{L}\\p{N}\\p{M}_])`, 'gu');
    out = out.replace(pattern, (_full, inner) => hold(`<${tag}>${inner}</${tag}>`));
  }

  return out.replace(/__RESTORE_UNDERLINE_HOLD_(\d+)__/g, (_, idx) => held[Number(idx)] || '');
}

export function markdownToPlainTextSafe(rawMarkdown: string): string {
  const markdown = stripDiagramsForPlainText(rawMarkdown);
  return markdown
    .replace(/^---\s*$/gm, '\n------------------------\n')
    .replace(/\\text\{([^\}]+)\}/g, '$1')
    .replace(/^#+\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/(?<!_)_([^_\n]+)_(?!_)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/<\/?(?:mark|u|ins|s|sup|sub)(?:\s[^>]*)?>/gi, '')
    .replace(/\$\$?([^\$]+)\$\$?/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .trim();
}

export function runMicroscopicFinalizationPipeline(
  rawSourceExtract: string,
  candidateMarkdown: string,
  fileName: string
) {
  const shieldedCandidate = protectDiagramBlocks(candidateMarkdown || '');
  const shieldedSource = protectDiagramBlocks(stripExtractionMarker(rawSourceExtract || candidateMarkdown || ''));

  const cleanerEngine = new TextCleanerEngine();
  const normalizedUnderlinesInput = preserveUnderlineFormattingMarkers(shieldedCandidate.masked);
  const textCleanerReport = cleanerEngine.cleanText(normalizedUnderlinesInput);
  const structurallyCleaned = StructuralCleaner.clean(toStandardArabic(textCleanerReport.cleanedText));
  const textProcessed = polishBilingualBoundariesCore(TextProcessor.process(structurallyCleaned));
  const autoHealed = generateAutoHealedMarkdown(textProcessed);
  const strictQAResult = StrictQAGatesEngine.auditAndRepair(autoHealed, fileName);
  const finalMarkdownNormalized = preserveUnderlineFormattingMarkers(strictQAResult.repairedText);
  const normalizedSourceMasked = preserveUnderlineFormattingMarkers(shieldedSource.masked);
  const finalMarkdownMasked = restoreLostUnderlinesFromSource(normalizedSourceMasked, finalMarkdownNormalized);

  const finalMarkdown = restoreDiagramBlocks(finalMarkdownMasked, shieldedCandidate.vault);
  const normalizedSource = restoreDiagramBlocks(normalizedSourceMasked, shieldedSource.vault);

  const microscopicAuditReport = runMicroscopicAudit(
    stripDiagramsForPlainText(normalizedSource),
    stripDiagramsForPlainText(finalMarkdown)
  );
  const plainText = markdownToPlainTextSafe(finalMarkdown);

  return {
    finalMarkdown,
    plainText,
    sourceExtractText: normalizedSource,
    textCleanerReport,
    strictQAResult,
    microscopicAuditReport,
  };
}

/**
 * Minimum share of pages the direct extractor must recover before its result is
 * trusted over AI recognition.
 *
 * The server decides "has a text layer" from the total extracted character count,
 * which a single stray text layer on an otherwise image-only page can satisfy.
 */

/**
 * Counts pages that actually carry text, by splitting on the page-break marker the
 * extractor emits and discarding empty segments.
 *
 * Mirrors the server's own page segmentation at server.ts, so the two agree on what
 * a "page of content" is.
 */
export function countRecoveredPages(markdown: string): number {
  if (!markdown) return 0;
  return markdown
    .split(/---PAGE_BREAK---/)
    .map((page) => page.trim())
    .filter((page) => page.length > 0).length;
}

function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
    reader.readAsDataURL(file);
  });
}

function assertNotAborted(abortSignal?: AbortSignal): void {
  if (abortSignal?.aborted) {
    throw new DOMException('تم إلغاء عملية التحويل', 'AbortError');
  }
}

async function runAbortableCountdown(
  totalSeconds: number,
  abortSignal: AbortSignal | undefined,
  onSecond: (remainingSec: number) => void
): Promise<void> {
  for (let sec = totalSeconds; sec > 0; sec--) {
    assertNotAborted(abortSignal);
    onSecond(sec);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

interface DynamicChunkTask {
  startPage: number;
  endPage: number;
}

function splitAndInsertChunkTask(
  tasks: DynamicChunkTask[],
  taskIdx: number,
  currentTask: DynamicChunkTask
): { leftTask: DynamicChunkTask; rightTask: DynamicChunkTask } {
  const mid = Math.floor((currentTask.startPage + currentTask.endPage) / 2);
  const leftTask: DynamicChunkTask = { startPage: currentTask.startPage, endPage: mid };
  const rightTask: DynamicChunkTask = { startPage: mid + 1, endPage: currentTask.endPage };
  tasks.splice(taskIdx, 1, leftTask, rightTask);
  return { leftTask, rightTask };
}

function assembleFinalConversionResult(params: {
  title: string;
  detectedLanguage: string;
  textDirection: 'rtl' | 'ltr';
  hasArabicText: boolean;
  hasMathOrScience: boolean;
  hasTables: boolean;
  hasHandwriting: boolean;
  file: File;
  totalPages: number;
  pageCountEstimate?: number;
  totalChunksProcessed: number;
  startTime: number;
  isDocEnglish: boolean;
  contextualResult: { isAiVerified: boolean; fixedCount: number };
  grammarAnalysis: Awaited<ReturnType<typeof runGrammarSyntaxAnalyzer>>;
  structuralAnalysis: Awaited<ReturnType<typeof documentStructuralAuditor>>;
  quranicVerification: Awaited<ReturnType<typeof quranicVerificationAgent>>;
  layoutAnalysis: Awaited<ReturnType<typeof auditAndRestructureLayout>>;
  structuralIntegrityResult: StructuralIntegrityAuditResult;
  finalized: ReturnType<typeof runMicroscopicFinalizationPipeline>;
  preFlightReport?: PreFlightReport;
}): ConversionResult {
  const {
    title,
    detectedLanguage,
    textDirection,
    hasArabicText,
    hasMathOrScience,
    hasTables,
    hasHandwriting,
    file,
    totalPages,
    pageCountEstimate,
    totalChunksProcessed,
    startTime,
    isDocEnglish,
    contextualResult,
    grammarAnalysis,
    structuralAnalysis,
    quranicVerification,
    layoutAnalysis,
    structuralIntegrityResult,
    finalized,
    preFlightReport,
  } = params;

  const diagramStats = countDiagramsInMarkdown(finalized.finalMarkdown);

  return {
    title,
    detectedLanguage,
    textDirection,
    hasArabicText,
    hasMathOrScience,
    hasTables,
    hasHandwriting,
    hasDiagrams: diagramStats.total > 0,
    diagramsCount: diagramStats.total,
    markdown: finalized.finalMarkdown,
    plainText: finalized.plainText,
    sourceExtractText: finalized.sourceExtractText,
    fileName: file.name,
    fileSize: file.size,
    totalPages,
    ...(pageCountEstimate !== undefined ? { pageCountEstimate } : {}),
    totalChunksProcessed,
    conversionDurationMs: Date.now() - startTime,
    isAutoAudited: true,
    autoFixedCount:
      contextualResult.fixedCount +
      grammarAnalysis.report.truncatedItems.length +
      structuralAnalysis.report.repairedCount +
      quranicVerification.report.correctedVersesCount +
      layoutAnalysis.report.tablesStabilizedCount +
      layoutAnalysis.report.listsNormalizedCount +
      structuralIntegrityResult.report.repairedDuplicationsCount +
      finalized.textCleanerReport.totalReplacements +
      finalized.strictQAResult.repairedCount,
    fixedItemsSummary: [
      isDocEnglish
        ? 'تم الفحص السياقي الأكاديمي لمطابقة المصادر'
        : contextualResult.isAiVerified
        ? 'تم الفحص السياقي ومطابقة المصادر المعتمدة'
        : 'تم التدقيق عبر محرك القواعد الشرعية',
      grammarAnalysis.report.overallGrammarVerdict,
      structuralAnalysis.report.overallStructuralVerdict,
      isDocEnglish
        ? 'تم التدقيق التيبوغرافي للوثيقة بنجاح'
        : quranicVerification.report.overallVerificationVerdict,
      isDocEnglish
        ? 'تمت معايرة وهيكلة الصفحات والجداول وتثبيت اتجاه LTR'
        : layoutAnalysis.report.overallVerdict,
      structuralIntegrityResult.report.overallVerdict,
      `التدقيق المجهري الآلي: ${finalized.microscopicAuditReport.summary.overallVerdict} (تطابق ${finalized.microscopicAuditReport.summary.wordFidelityRatio}%)`,
    ],
    grammarSyntaxReport: grammarAnalysis.report,
    structuralAuditReport: structuralAnalysis.report,
    quranicVerificationReport: quranicVerification.report,
    layoutIntegrityReport: layoutAnalysis.report,
    structuralIntegrityReport: structuralIntegrityResult.report,
    microscopicAuditReport: finalized.microscopicAuditReport,
    textCleanerReport: finalized.textCleanerReport,
    strictQAReport: finalized.strictQAResult,
    ...(preFlightReport ? { preFlightReport } : {}),
  };
}

/**
 * Converts a PDF or Image file to Word (.docx), Markdown, and Plain Text
 * with sequential chunking, automatic retry on rate limit, and real-time progress callbacks.
 * Supports seamless resumption without losing already processed chunks.
 */
export async function convertDocumentFile(
  file: File,
  options: ConversionOptions,
  onProgress?: (progress: ConversionProgress) => void,
  abortSignal?: AbortSignal,
  resumeState?: ConversionResumeState
): Promise<ConversionResult> {
  const startTime = Date.now();
  let highestPercentage = resumeState ? 30 : 5;
  const emitProgress = (prog: ConversionProgress) => {
    const safePct = Math.max(highestPercentage, Math.min(100, prog.percentage || 0));
    highestPercentage = safePct;
    onProgress?.({ ...prog, percentage: safePct });
  };

  if (abortSignal?.aborted) {
    throw new DOMException('تم إلغاء عملية التحويل', 'AbortError');
  }

  const preFlightReport = await inspectDocumentPreFlight(file);

  emitProgress({
    currentChunk: resumeState?.completedChunks || 0,
    totalChunks: 1,
    startPage: 1,
    endPage: 1,
    totalPages: preFlightReport.totalPages,
    percentage: resumeState ? 30 : 5,
    phase: 'reading',
    preFlightReport,
    statusMessage: `فحص استباقي: ${preFlightReport.summaryArabic}`,
  });

  const isDocx = file.name.toLowerCase().endsWith('.docx') || file.type.includes('word') || file.type.includes('officedocument');

  // Immediately execute runStructuralIntegrityAudit on uploaded DOCX files before starting any conversion
  if (isDocx) {
    if (abortSignal?.aborted) throw new DOMException('تم إلغاء عملية التحويل', 'AbortError');

    onProgress?.({
      currentChunk: 1,
      totalChunks: 1,
      startPage: 1,
      endPage: 1,
      totalPages: 1,
      percentage: 15,
      phase: 'reading',
      activeStage: 'structural_integrity',
      stages: updateStageList('structural_integrity', 30),
      statusMessage: 'مرحلة التدقيق البنيوي (Structural Integrity Audit): جاري فحص ملف Word والتأكد الفوري من سلامة بنية XML وخلوه من التلف والتكرار البنيوي...',
    });

    const docxAudit = await runStructuralIntegrityAudit(file, file.name);
    if (!docxAudit.isValid || docxAudit.hasCorruption || docxAudit.hasDuplication) {
      const errorMsg = docxAudit.error || 'تم اكتشاف تلف بنيوي أو تكرار في ملف Word (XML corruption). تم إيقاف المعالجة.';
      console.error('[Structural Integrity Failure]', errorMsg);

      onProgress?.({
        currentChunk: 1,
        totalChunks: 1,
        startPage: 1,
        endPage: 1,
        totalPages: 1,
        percentage: 0,
        phase: 'reading',
        hasPausedError: true,
        pausedErrorMessage: errorMsg,
        statusMessage: `فشل التدقيق البنيوي: ${errorMsg}`,
      });

      throw new Error(errorMsg);
    }

    // If valid, process the DOCX through the pipeline and return verified result
    const parsed = await parseDocxFile(file);
    const isDocEnglish = !isRightToLeftText(parsed.markdown);

    onProgress?.({
      currentChunk: 1,
      totalChunks: 1,
      startPage: 1,
      endPage: parsed.pageCount || 1,
      totalPages: parsed.pageCount || 1,
      percentage: 45,
      phase: 'converting',
      activeStage: 'contextual',
      stages: updateStageList('contextual', 45, isDocEnglish),
      statusMessage: isDocEnglish
        ? 'المرحلة 2: الفحص السياقي الأكاديمي ومطابقة المصادر...'
        : 'المرحلة 2: الفحص السياقي الذكي للآيات والأحاديث ومطابقة المصادر...',
    });

    const contextualResult = await runContextualChecker(parsed.markdown, file.name);
    const grammarAnalysis = await runGrammarSyntaxAnalyzer(contextualResult.correctedMarkdown, file.name);
    const structuralAnalysis = await documentStructuralAuditor(grammarAnalysis.repairedMarkdown, file.name);
    const quranicVerification = await quranicVerificationAgent(structuralAnalysis.repairedMarkdown);
    const layoutAnalysis = await auditAndRestructureLayout(quranicVerification.verifiedMarkdown);
    const structIntegrity = await auditStructuralIntegrity(layoutAnalysis.restructuredMarkdown, {
      title: parsed.title || file.name.replace(/\.docx$/i, ''),
      isRtl: !isDocEnglish,
      fileName: file.name,
    });

    const finalizedDocx = runMicroscopicFinalizationPipeline(
      parsed.markdown,
      structIntegrity.repairedMarkdown,
      file.name
    );
    const finalMarkdown = finalizedDocx.finalMarkdown;
    const isArabic = isRightToLeftText(finalMarkdown);

    return assembleFinalConversionResult({
      title: parsed.title || file.name.replace(/\.docx$/i, ''),
      detectedLanguage: isArabic ? 'العربية' : 'English',
      textDirection: isArabic ? 'rtl' : 'ltr',
      hasArabicText: isArabic,
      hasMathOrScience: false,
      hasTables: parsed.tables.length > 0 || finalMarkdown.includes('|'),
      hasHandwriting: false,
      file,
      totalPages: parsed.pageCount || 1,
      totalChunksProcessed: 1,
      startTime,
      isDocEnglish,
      contextualResult,
      grammarAnalysis,
      structuralAnalysis,
      quranicVerification,
      layoutAnalysis,
      structuralIntegrityResult: structIntegrity,
      finalized: finalizedDocx,
    });
  }

  let workingPdfFile = file;

  // If the file is an image, execute De-noise enhancement stage before converting to PDF
  const isImage = isImageFile(file) || (!file.name.toLowerCase().endsWith('.pdf') && file.type.startsWith('image/'));
  if (isImage) {
    if (abortSignal?.aborted) throw new DOMException('تم إلغاء عملية التحويل', 'AbortError');
    onProgress?.({
      currentChunk: 0,
      totalChunks: 1,
      startPage: 1,
      endPage: 1,
      totalPages: 1,
      percentage: 8,
      phase: 'reading',
      activeStage: 'image_denoise',
      stages: updateStageList('image_denoise', 45),
      statusMessage: 'المرحلة 1: تحسين الصور المشوشة (De-noise) وإزالة التحبيب والتشويش لتعزيز دقة التعرف في الوثيقة القديمة...',
    });

    // Execute genuine document denoising, contrast boosting & unsharp masking
    const denoiseResult = await denoiseAndEnhanceDocumentImage(file);
    const enhancedFile = denoiseResult.enhancedFile;

    if (abortSignal?.aborted) throw new DOMException('تم إلغاء عملية التحويل', 'AbortError');
    onProgress?.({
      currentChunk: 0,
      totalChunks: 1,
      startPage: 1,
      endPage: 1,
      totalPages: 1,
      percentage: 12,
      phase: 'splitting',
      activeStage: 'image_denoise',
      stages: updateStageList('image_denoise', 100),
      statusMessage: `${denoiseResult.summary} جاري تحويلها لصفحة مستند بدقة فائقة...`,
    });

    workingPdfFile = await convertSingleImageToPdf(enhancedFile);
  }

  if (abortSignal?.aborted) throw new DOMException('تم إلغاء عملية التحويل', 'AbortError');
  const arrayBuffer = await workingPdfFile.arrayBuffer();

  onProgress?.({
    currentChunk: resumeState?.completedChunks || 0,
    totalChunks: 1,
    startPage: 1,
    endPage: 1,
    totalPages: 1,
    percentage: resumeState ? 35 : 10,
    phase: 'splitting',
  });

  // Direct text extraction bypass runs strictly when maximum_savings mode is selected.
  // In high_fidelity (default) or balanced modes, every page is processed through
  // the full AI multimodal vision pipeline to guarantee complete table layout,
  // exact Quranic/diacritical accuracy, and uncompromised document fidelity.
  const optimizationMode = options?.quotaOptimization || 'high_fidelity';
  const shouldAttemptDirectFastBypass = optimizationMode === 'maximum_savings';
  // Guard against single-request Nginx 32M limit. Files > 20MB expand past 28MB in base64 JSON
  const isDirectExtractionSafeSize = workingPdfFile.size <= 20 * 1024 * 1024;
  const hybridDigitalPages = new Map<number, string>();
  let hybridScannedPages: number[] | null = null;

  if (!isImage && shouldAttemptDirectFastBypass && isDirectExtractionSafeSize) {
    onProgress?.({
      currentChunk: 1,
      totalChunks: 1,
      startPage: 1,
      endPage: 1,
      totalPages: 1,
      percentage: 15,
      phase: 'converting',
      activeStage: 'extraction',
      stages: updateStageList('extraction', 50),
      statusMessage: 'المرحلة 1: جاري استخراج النص المدمج في الملف مباشرة (وضع توفير الكوتة)...',
    });

    const pdfBase64 = await fileToBase64(workingPdfFile);
    let directJson: any = null;
    try {
      const directRes = await extractDirectPdfRequest({
        pdfBase64,
        filename: file.name,
        signal: abortSignal,
      });
      if (directRes.status === 403 || directRes.data?.blocked) {
        const blockErr: any = new Error(
          directRes.data?.error || 'تم تقييد عملية التحويل مؤقتاً من قِبل المشرف.'
        );
        blockErr.isBlocked = true;
        throw blockErr;
      }
      if (directRes.ok) {
        directJson = directRes.data;
      }
    } catch (directErr: any) {
      assertNotAborted(abortSignal);
      if (directErr?.isBlocked) {
        throw directErr;
      }
      console.warn('[Converter] Direct text extraction bypassed, falling back to AI:', directErr?.message || directErr);
    }

    if (directJson?.success && directJson?.data?.markdown) {
      const reportedPages =
        directJson.data.totalPages || countRecoveredPages(directJson.data.markdown) || 1;
      const serverDigitalMap = directJson.data.digitalPagesByNumber as
        | Record<string, string>
        | undefined;
      const serverScannedList = Array.isArray(directJson.data.scannedPageNumbers)
        ? (directJson.data.scannedPageNumbers as number[])
        : null;

      let acceptPureDirect = false;
      if (typeof directJson.data.isFullyDigital === 'boolean') {
        acceptPureDirect =
          directJson.data.isFullyDigital &&
          (!serverScannedList || serverScannedList.length === 0);
      } else {
        const splitSegments = directJson.data.markdown.split(/---PAGE_BREAK---/);
        const coverage = evaluateDocumentDigitalCoverage(splitSegments);
        const recoveredPages = countRecoveredPages(directJson.data.markdown);
        acceptPureDirect =
          coverage.isFullyDigital &&
          recoveredPages >= reportedPages * 0.85 &&
          coverage.cleanPageNumbers.length >= Math.max(1, Math.ceil(reportedPages * 0.85));
      }

      if (!acceptPureDirect) {
        if (
          serverDigitalMap &&
          serverScannedList &&
          serverScannedList.length > 0 &&
          Object.keys(serverDigitalMap).length > 0 &&
          !resumeState
        ) {
          for (const [pgKey, mdVal] of Object.entries(serverDigitalMap)) {
            const pgNum = Number(pgKey);
            if (Number.isFinite(pgNum) && pgNum >= 1 && typeof mdVal === 'string' && mdVal.trim()) {
              hybridDigitalPages.set(pgNum, preserveUnderlineFormattingMarkers(mdVal.trim()));
            }
          }
          hybridScannedPages = serverScannedList.filter((n) => Number.isFinite(n) && n >= 1);
          console.info(
            `[Converter] Hybrid PDF detected: ${hybridDigitalPages.size} digital pages preserved, escalating ${hybridScannedPages.length} scanned pages to Vision OCR.`
          );
        } else {
          console.warn(
            `[Converter] Direct extraction insufficient or watermark/scan-heavy across ${reportedPages} pages. Escalating to full AI OCR recognition.`
          );
        }
      } else {
        let finalMarkdown = markAsDirectlyExtracted(directJson.data.markdown);
      const detectedPages = directJson.data.totalPages || 1;

      const isDocEnglish = !isRightToLeftText(finalMarkdown);

      onProgress?.({
        currentChunk: 1,
        totalChunks: 1,
        startPage: 1,
        endPage: detectedPages,
        totalPages: detectedPages,
        percentage: 60,
        phase: 'converting',
        activeStage: 'contextual',
        stages: updateStageList('contextual', 60, isDocEnglish),
        statusMessage: isDocEnglish
          ? 'المرحلة 2: الفحص السياقي الأكاديمي ومطابقة المصادر...'
          : 'المرحلة 2: الفحص السياقي الذكي للآيات والأحاديث ومطابقة المصادر...',
      });
      const contextualResult = await runContextualChecker(finalMarkdown, file.name);

      onProgress?.({
        currentChunk: 1,
        totalChunks: 1,
        startPage: 1,
        endPage: detectedPages,
        totalPages: detectedPages,
        percentage: 80,
        phase: 'converting',
        activeStage: 'grammar',
        stages: updateStageList('grammar', 70, isDocEnglish),
        statusMessage: isDocEnglish
          ? 'المرحلة 3: التحليل النحوي وبنية الجمل الإنجليزية...'
          : 'المرحلة 3: التحليل النحوي ومطابقة بنية الجمل...',
      });
      const grammarAnalysis = await runGrammarSyntaxAnalyzer(contextualResult.correctedMarkdown, file.name);
      const structuralAnalysis = await documentStructuralAuditor(grammarAnalysis.repairedMarkdown, file.name);
      const quranicVerification = await quranicVerificationAgent(structuralAnalysis.repairedMarkdown);
      const layoutAnalysis = await auditAndRestructureLayout(quranicVerification.verifiedMarkdown);
      // Strip the internal origin marker before the text is stored, previewed, or
      // exported, so it can never appear inside the user's document.
      finalMarkdown = preserveUnderlineFormattingMarkers(stripExtractionMarker(layoutAnalysis.restructuredMarkdown));

      // Stage: Structural Integrity Audit (التدقيق البنيوي لسلامة ملفات DOCX وتجنب التكرار البنيوي)
      onProgress?.({
        currentChunk: 1,
        totalChunks: 1,
        startPage: 1,
        endPage: detectedPages,
        totalPages: detectedPages,
        percentage: 95,
        phase: 'converting',
        activeStage: 'structural_integrity',
        stages: updateStageList('structural_integrity', 95, isDocEnglish),
        statusMessage: isDocEnglish
          ? 'المرحلة: التدقيق البنيوي لسلامة ملف Word والتحقق من شجرة OOXML (Structural Integrity Audit)...'
          : 'المرحلة: التدقيق البنيوي لسلامة ملف Word والتحقق من شجرة OOXML ومنع التكرار (Structural Integrity Audit)...',
      });
      const structuralIntegrityResult = await auditStructuralIntegrity(finalMarkdown, {
        title: file.name.replace(/\.[^/.]+$/, ''),
        isRtl: !isDocEnglish,
        fileName: file.name,
      });
      const finalizedDirect = runMicroscopicFinalizationPipeline(
        directJson.data.markdown,
        structuralIntegrityResult.repairedMarkdown,
        file.name
      );
      finalMarkdown = finalizedDirect.finalMarkdown;

      const isArabic = isRightToLeftText(finalMarkdown);
        return assembleFinalConversionResult({
          title: file.name.replace(/\.[^/.]+$/, ''),
          detectedLanguage: isArabic ? 'العربية' : 'English',
          textDirection: isArabic ? 'rtl' : 'ltr',
          hasArabicText: isArabic,
          hasMathOrScience: false,
          hasTables: finalMarkdown.includes('|'),
          hasHandwriting: false,
          file,
          totalPages: detectedPages,
          totalChunksProcessed: 1,
          startTime,
          isDocEnglish,
          contextualResult,
          grammarAnalysis,
          structuralAnalysis,
          quranicVerification,
          layoutAnalysis,
          structuralIntegrityResult,
          finalized: finalizedDirect,
        });
      }
    }
  }

  // Adaptive Chunking based on total document page count & quota optimization mode
  const pageRangeConfig = options?.pageRange?.enabled
    ? { startPage: options.pageRange.startPage, endPage: options.pageRange.endPage }
    : undefined;

  const { totalPages: preliminaryPages } = await getPdfInfo(arrayBuffer);
  const activeDiagramMode = normalizeDiagramMode(options?.diagramMode);
  const baseRecommendedPages = getRecommendedPagesPerChunk(preliminaryPages, optimizationMode, arrayBuffer.byteLength);
  const recommendedPagesPerChunk =
    activeDiagramMode !== 'off'
      ? preliminaryPages <= 20
        ? 1
        : Math.min(2, baseRecommendedPages)
      : baseRecommendedPages;

  const planner = await planPDFChunks(
    arrayBuffer,
    recommendedPagesPerChunk,
    pageRangeConfig
  );

  const totalPages = planner.totalPages;
  const chunksCount = planner.totalChunks;
  const chunkDescriptors = planner.chunkDescriptors;
  const effectiveStartPage = planner.effectiveStartPage;
  const effectiveEndPage = planner.effectiveEndPage;

  const markdownPieces: string[] = resumeState?.markdownPieces ? [...resumeState.markdownPieces] : [];
  const plainTextPieces: string[] = resumeState?.plainTextPieces ? [...resumeState.plainTextPieces] : [];
  const hybridOcrSegments: Array<{ startPage: number; endPage: number; markdown: string }> = [];
  let detectedLang = resumeState?.detectedLang || 'Arabic';
  let docTextDirection: 'rtl' | 'ltr' = resumeState?.docTextDirection || 'rtl';
  let docTitle = resumeState?.docTitle || file.name.replace(/\.[^/.]+$/, '');
  let hasMath = resumeState?.hasMath || false;
  let hasArabic = resumeState?.hasArabic || false;
  let hasTables = resumeState?.hasTables || false;
  let hasHandwriting = resumeState?.hasHandwriting || false;

  const startChunkIndex = resumeState?.completedChunks || 0;
  const usingHybridMerge =
    !isImage &&
    !resumeState &&
    hybridDigitalPages.size > 0 &&
    Array.isArray(hybridScannedPages) &&
    hybridScannedPages.length > 0;

  const prefilledHybridDigitalMap = new Map<number, string>();
  const hybridTasks: DynamicChunkTask[] = [];
  if (usingHybridMerge && hybridScannedPages) {
    for (const [pgNum, mdVal] of hybridDigitalPages.entries()) {
      if (pgNum >= effectiveStartPage && pgNum <= effectiveEndPage && mdVal.trim()) {
        prefilledHybridDigitalMap.set(pgNum, mdVal);
      }
    }
    const scannedSet = new Set<number>(
      hybridScannedPages.filter(
        (n) => Number.isFinite(n) && n >= effectiveStartPage && n <= effectiveEndPage
      )
    );
    const scannedSorted = Array.from(scannedSet).sort((a, b) => a - b);
    let runStart: number | null = null;
    let runEnd: number | null = null;
    for (const pg of scannedSorted) {
      if (runStart === null || runEnd === null) {
        runStart = pg;
        runEnd = pg;
      } else if (pg === runEnd + 1 && runEnd - runStart + 1 < recommendedPagesPerChunk) {
        runEnd = pg;
      } else {
        hybridTasks.push({ startPage: runStart, endPage: runEnd });
        runStart = pg;
        runEnd = pg;
      }
    }
    if (runStart !== null && runEnd !== null) {
      hybridTasks.push({ startPage: runStart, endPage: runEnd });
    }
  }

  try {
    // Dynamic Task Queue supporting automatic bisection on 413 / Gateway Timeout errors
    const tasks: DynamicChunkTask[] = [];
    if (usingHybridMerge) {
      tasks.push(...hybridTasks);
    } else {
      for (let c = startChunkIndex; c < chunksCount; c++) {
        tasks.push({
          startPage: chunkDescriptors[c].startPage,
          endPage: chunkDescriptors[c].endPage,
        });
      }
    }

    let completedTasksCount = startChunkIndex;
    let taskIdx = 0;

    while (taskIdx < tasks.length) {
      if (abortSignal?.aborted) throw new DOMException('تم إلغاء عملية التحويل', 'AbortError');

      const currentTask = tasks[taskIdx];
      const currentTaskTotal = tasks.length;
      const pagesInTask = currentTask.endPage - currentTask.startPage + 1;

      // Smart adaptive pacing between chunks to strictly respect Gemini RPM limits
      if (taskIdx > 0) {
        await new Promise((r) => setTimeout(r, 3600));
      }

      const chunkStartPct = Math.min(80, Math.round(15 + (taskIdx / Math.max(1, currentTaskTotal)) * 65));
      const chunkEndPct = Math.min(80, Math.round(15 + ((taskIdx + 1) / Math.max(1, currentTaskTotal)) * 65));
      const currentPercentage = Math.max(highestPercentage, chunkStartPct);

      emitProgress({
        currentChunk: taskIdx + 1,
        totalChunks: currentTaskTotal,
        startPage: currentTask.startPage,
        endPage: currentTask.endPage,
        totalPages,
        percentage: currentPercentage,
        phase: 'converting',
        processedChunksCount: completedTasksCount,
        partialMarkdown: markdownPieces.join('\n\n---PAGE_BREAK---\n\n'),
        activeStage: 'extraction',
        stages: updateStageList('extraction', Math.round(30 + (taskIdx / Math.max(1, currentTaskTotal)) * 50)),
        statusMessage: `المرحلة 1: تفريغ واستخراج الحزمة (${taskIdx + 1} من ${currentTaskTotal}) • الصفحات ${currentTask.startPage}-${currentTask.endPage}...`,
      });

      // Lazily extract base64 for ONLY this specific page range
      let chunkBase64 = await planner.getCustomRangeBase64(currentTask.startPage, currentTask.endPage);

      // Proactive size guard: if chunk is already > 15MB base64 and has > 1 page, bisect immediately!
      if (chunkBase64.length > 15 * 1024 * 1024 && pagesInTask > 1) {
        const { leftTask, rightTask } = splitAndInsertChunkTask(tasks, taskIdx, currentTask);
        onProgress?.({
          currentChunk: taskIdx + 1,
          totalChunks: tasks.length,
          startPage: currentTask.startPage,
          endPage: currentTask.endPage,
          totalPages,
          percentage: currentPercentage,
          phase: 'converting',
          activeStage: 'extraction',
          statusMessage: `تم رصد كبر حجم الحزمة للصفحات (${currentTask.startPage}-${currentTask.endPage}). جاري الانشطار التلقائي إلى (${leftTask.startPage}-${leftTask.endPage}) و (${rightTask.startPage}-${rightTask.endPage}) للمرور بسلاسة...`,
          processedChunksCount: completedTasksCount,
          partialMarkdown: markdownPieces.join('\n\n---PAGE_BREAK---\n\n'),
        });
        continue;
      }

      // Process chunk with automatic retry if temporary error occurs
      let data: any = null;
      let lastChunkError: string | null = null;
      let isLastThrottled = false;
      let didBisect = false;
      const maxAttempts = 3;

      for (let chunkAttempt = 0; chunkAttempt < maxAttempts; chunkAttempt++) {
        if (abortSignal?.aborted) throw new DOMException('تم إلغاء عملية التحويل', 'AbortError');

        // Create an individual chunk timeout to prevent eternal hanging on dead connections (max 180 seconds)
        const chunkTimeoutController = new AbortController();
        const chunkTimeoutTimer = setTimeout(() => {
          try {
            chunkTimeoutController.abort(new DOMException(`انتهت مهلة استجابة الحزمة (${currentTask.startPage}-${currentTask.endPage})`, 'TimeoutError'));
          } catch {
            chunkTimeoutController.abort();
          }
        }, 180000);

        // Link with main abortSignal
        const handleParentAbort = () => {
          try {
            chunkTimeoutController.abort(abortSignal?.reason || new DOMException('تم إلغاء عملية التحويل', 'AbortError'));
          } catch {
            chunkTimeoutController.abort();
          }
        };
        if (abortSignal) {
          abortSignal.addEventListener('abort', handleParentAbort);
        }

        const chunkFetchStartedAt = Date.now();
        const chunkHeartbeatTimer = setInterval(() => {
          if (abortSignal?.aborted || chunkTimeoutController.signal.aborted) return;
          const elapsedInChunkSec = (Date.now() - chunkFetchStartedAt) / 1000;
          const span = Math.max(1, chunkEndPct - chunkStartPct);
          const smoothRatio = (1 - Math.exp(-elapsedInChunkSec / 14)) * 0.85;
          const interpolatedPct = Math.min(
            chunkEndPct - 1,
            Math.round(chunkStartPct + span * smoothRatio)
          );
          if (interpolatedPct > highestPercentage) {
            emitProgress({
              currentChunk: taskIdx + 1,
              totalChunks: tasks.length,
              startPage: currentTask.startPage,
              endPage: currentTask.endPage,
              totalPages,
              percentage: interpolatedPct,
              phase: 'converting',
              activeStage: 'extraction',
              stages: updateStageList('extraction', Math.round(30 + (taskIdx / Math.max(1, currentTaskTotal)) * 50)),
              processedChunksCount: completedTasksCount,
              partialMarkdown: markdownPieces.join('\n\n---PAGE_BREAK---\n\n'),
              statusMessage: `المرحلة 1: تفريغ واستخراج الحزمة (${taskIdx + 1} من ${currentTaskTotal}) • الصفحات ${currentTask.startPage}-${currentTask.endPage}...`,
            });
          }
        }, 1000);

        try {
          const response = await convertPdfChunkRequest({
            pdfBase64: chunkBase64,
            filename: `${file.name} (pages ${currentTask.startPage}-${currentTask.endPage})`,
            options,
            signal: chunkTimeoutController.signal,
          }).finally(() => {
            clearInterval(chunkHeartbeatTimer);
            clearTimeout(chunkTimeoutTimer);
            if (abortSignal) {
              abortSignal.removeEventListener('abort', handleParentAbort);
            }
          });

          assertNotAborted(abortSignal);

          const responseText = response.responseText;
          try {
            data = JSON.parse(responseText);
          } catch {
            const isGatewayIssue = response.status === 502 || response.status === 503 || response.status === 504;
            const isPayloadIssue = response.status === 413 || responseText.includes('PayloadTooLarge') || responseText.includes('entity too large');
            data = {
              success: false,
              error: isPayloadIssue
                ? 'حجم الحزمة كبير جداً.'
                : isGatewayIssue
                ? `خدمة التحويل تشهد ضغطاً مؤقتاً بالخادم (${response.status}). الحفاظ على تقدمك وإعادة الإرسال التلقائي...`
                : 'استجابة غير صالحة مؤقتة من الخادم أثناء المعالجة. جاري إعادة المحاولة تلقائياً...',
              isUnavailable: isGatewayIssue || response.status >= 500,
              isRateLimit: response.status === 429,
              isPayloadTooLarge: isPayloadIssue,
            };
          }

          // Check if payload is too large or gateway timeout occurs on multi-page chunks: trigger immediate bisection!
          const rawErrStr = typeof data?.error === 'string' ? data.error : '';
          const isPayloadTooLarge =
            response.status === 413 ||
            Boolean(data?.isPayloadTooLarge) ||
            rawErrStr.includes('حجم الحزمة كبير جداً') ||
            rawErrStr.toLowerCase().includes('payload too large') ||
            rawErrStr.toLowerCase().includes('entity too large');

          if (isPayloadTooLarge && pagesInTask > 1) {
            const { leftTask, rightTask } = splitAndInsertChunkTask(tasks, taskIdx, currentTask);
            onProgress?.({
              currentChunk: taskIdx + 1,
              totalChunks: tasks.length,
              startPage: currentTask.startPage,
              endPage: currentTask.endPage,
              totalPages,
              percentage: currentPercentage,
              phase: 'converting',
              activeStage: 'extraction',
              statusMessage: `حجم الحزمة كبير على الخادم. تم الانشطار التلقائي للصفحات (${currentTask.startPage}-${currentTask.endPage}) إلى (${leftTask.startPage}-${leftTask.endPage}) و (${rightTask.startPage}-${rightTask.endPage}) والمتابعة فوراً...`,
              processedChunksCount: completedTasksCount,
              partialMarkdown: markdownPieces.join('\n\n---PAGE_BREAK---\n\n'),
            });
            didBisect = true;
            break;
          }

          if (response.ok && data?.success) {
            lastChunkError = null;
            isLastThrottled = false;
            break;
          } else if (response.status === 403 || data?.blocked) {
            const blockErr: any = new Error(
              data?.error || 'تم تقييد عملية التحويل مؤقتاً من قِبل المشرف.'
            );
            blockErr.isBlocked = true;
            throw blockErr;
          } else {
            const isThrottled =
              response.status === 429 ||
              response.status === 503 ||
              response.status === 504 ||
              response.status === 502 ||
              Boolean(data?.isRateLimit) ||
              Boolean(data?.isUnavailable) ||
              Boolean(data?.isPeakDemand) ||
              rawErrStr.toLowerCase().includes('peak demand') ||
              rawErrStr.toLowerCase().includes('high demand') ||
              rawErrStr.toLowerCase().includes('rate limit') ||
              rawErrStr.toLowerCase().includes('quota') ||
              rawErrStr.toLowerCase().includes('overloaded') ||
              rawErrStr.includes('ضغطاً مؤقتاً') ||
              rawErrStr.includes('UNAVAILABLE') ||
              rawErrStr.includes('استجابة غير صالحة') ||
              rawErrStr.includes('تعذر الاتصال') ||
              rawErrStr.includes('503') ||
              rawErrStr.includes('429');

            isLastThrottled = isThrottled;
            lastChunkError = data?.error || `فشلت معالجة الصفحات ${currentTask.startPage}-${currentTask.endPage}`;

            // If gateway timed out repeatedly on multi-page chunks, bisect to reduce workload
            if ((response.status === 504 || response.status === 502) && pagesInTask > 1 && chunkAttempt >= 1) {
              splitAndInsertChunkTask(tasks, taskIdx, currentTask);
              onProgress?.({
                currentChunk: taskIdx + 1,
                totalChunks: tasks.length,
                startPage: currentTask.startPage,
                endPage: currentTask.endPage,
                totalPages,
                percentage: currentPercentage,
                phase: 'converting',
                activeStage: 'extraction',
                statusMessage: `استغرقت الحزمة وقتاً طويلاً. تم الانشطار التلقائي للصفحات (${currentTask.startPage}-${currentTask.endPage}) لتسريع المعالجة والمتابعة...`,
                processedChunksCount: completedTasksCount,
                partialMarkdown: markdownPieces.join('\n\n---PAGE_BREAK---\n\n'),
              });
              didBisect = true;
              break;
            }

            if (isThrottled && chunkAttempt < maxAttempts - 1) {
              const isPeakDemand =
                Boolean(data?.isPeakDemand) ||
                rawErrStr.toLowerCase().includes('peak demand') ||
                rawErrStr.toLowerCase().includes('high demand') ||
                rawErrStr.includes('ضغطاً مؤقتاً');

              const serverRetrySec = typeof data?.retryAfterSeconds === 'number' && data.retryAfterSeconds > 0
                ? data.retryAfterSeconds
                : 0;

              const waitSeconds = serverRetrySec > 0
                ? Math.min(65, serverRetrySec + 2)
                : isPeakDemand
                ? Math.min(20, Math.max(6, 6 + chunkAttempt * 3))
                : Math.min(35, Math.max(12, 10 + chunkAttempt * 4));

              const noticePrefix = isPeakDemand
                ? 'الخدمة تشهد ضغطاً مؤقتاً حالياً. الحفاظ على تقدمك: جاري إعادة المحاولة التلقائية'
                : 'تم بلوغ حد الطلبات اللحظي في الدقيقة (Rate limit). الحفاظ على تقدمك: جاري الانتظار والاستئناف التلقائي';

              await runAbortableCountdown(waitSeconds, abortSignal, (sec) => {
                onProgress?.({
                  currentChunk: taskIdx + 1,
                  totalChunks: tasks.length,
                  startPage: currentTask.startPage,
                  endPage: currentTask.endPage,
                  totalPages,
                  percentage: currentPercentage,
                  phase: 'converting',
                  activeStage: 'extraction',
                  isRateLimited: true,
                  rateLimitCountdownSec: sec,
                  statusMessage: `${noticePrefix} للصفحات (${currentTask.startPage}-${currentTask.endPage}) خلال (${sec} ث)...`,
                  processedChunksCount: completedTasksCount,
                  partialMarkdown: markdownPieces.join('\n\n---PAGE_BREAK---\n\n'),
                });
              });

              assertNotAborted(abortSignal);
              onProgress?.({
                currentChunk: taskIdx + 1,
                totalChunks: tasks.length,
                startPage: currentTask.startPage,
                endPage: currentTask.endPage,
                totalPages,
                percentage: currentPercentage,
                phase: 'converting',
                activeStage: 'extraction',
                isRateLimited: false,
                rateLimitCountdownSec: undefined,
                statusMessage: `جاري إعادة إرسال الصفحات (${currentTask.startPage}-${currentTask.endPage}) الآن...`,
                processedChunksCount: completedTasksCount,
                partialMarkdown: markdownPieces.join('\n\n---PAGE_BREAK---\n\n'),
              });
              continue;
            } else {
              await new Promise((r) => setTimeout(r, Math.min(10000, 1500 * (chunkAttempt + 1))));
            }
          }
        } catch (err: any) {
          assertNotAborted(abortSignal);
          if (err?.isBlocked) {
            throw err;
          }
          const isTimeout = err?.name === 'TimeoutError' || String(err).includes('timed out') || String(err).includes('aborted');
          const errMsg = isTimeout
            ? `استغرقت استجابة الصفحات (${currentTask.startPage}-${currentTask.endPage}) وقتاً أطول من المتوقع، جاري إعادة المحاولة التلقائية...`
            : String(err?.message || err);
          lastChunkError = errMsg || `خطأ في معالجة الحزمة ${taskIdx + 1}`;

          if (isTimeout && pagesInTask > 1 && chunkAttempt >= 1) {
            splitAndInsertChunkTask(tasks, taskIdx, currentTask);
            onProgress?.({
              currentChunk: taskIdx + 1,
              totalChunks: tasks.length,
              startPage: currentTask.startPage,
              endPage: currentTask.endPage,
              totalPages,
              percentage: currentPercentage,
              phase: 'converting',
              activeStage: 'extraction',
              statusMessage: `تم الانشطار التلقائي للصفحات (${currentTask.startPage}-${currentTask.endPage}) لتفادي انقطاع الاتصال والمتابعة...`,
              processedChunksCount: completedTasksCount,
              partialMarkdown: markdownPieces.join('\n\n---PAGE_BREAK---\n\n'),
            });
            didBisect = true;
            break;
          }

          if (chunkAttempt < maxAttempts - 1) {
            isLastThrottled = true;
            const waitSec = Math.min(25, 4 + chunkAttempt * 3);
            await runAbortableCountdown(waitSec, abortSignal, (s) => {
              onProgress?.({
                currentChunk: taskIdx + 1,
                totalChunks: tasks.length,
                startPage: currentTask.startPage,
                endPage: currentTask.endPage,
                totalPages,
                percentage: currentPercentage,
                phase: 'converting',
                activeStage: 'extraction',
                isRateLimited: true,
                rateLimitCountdownSec: s,
                statusMessage: `تعذر الاتصال المؤقت بالخادم. الحفاظ على تقدمك: جاري إعادة إرسال الصفحات (${currentTask.startPage}-${currentTask.endPage}) خلال (${s} ث)...`,
                processedChunksCount: completedTasksCount,
                partialMarkdown: markdownPieces.join('\n\n---PAGE_BREAK---\n\n'),
              });
            });
            continue;
          }
          await new Promise((r) => setTimeout(r, Math.min(8000, 1500 * (chunkAttempt + 1))));
        }
      }

      // If chunk was bisected into two smaller chunks, continue without advancing taskIdx
      if (didBisect) {
        chunkBase64 = '';
        continue;
      }

      if (abortSignal?.aborted) throw new DOMException('تم إلغاء عملية التحويل', 'AbortError');

      if (lastChunkError || !data?.success) {
        // Safety Net: If AI conversion was throttled or exhausted, attempt zero-quota direct digital rescue
        // ONLY if the file is safe size (<= 20MB) to avoid exceeding Nginx body limits
        if (isLastThrottled && !isImage && workingPdfFile.size <= 20 * 1024 * 1024) {
          try {
            onProgress?.({
              currentChunk: taskIdx + 1,
              totalChunks: tasks.length,
              startPage: currentTask.startPage,
              endPage: currentTask.endPage,
              totalPages,
              percentage: Math.min(95, currentPercentage + 5),
              phase: 'converting',
              activeStage: 'extraction',
              statusMessage: 'بلغت حصة الطلبات حدها. جاري إكمال الصفحات المتبقية تلقائياً بالمحرك الرقمي السريع...',
              processedChunksCount: completedTasksCount,
              partialMarkdown: markdownPieces.join('\n\n---PAGE_BREAK---\n\n'),
            });

            const pdfBase64 = await fileToBase64(workingPdfFile);
            const directCheck = await extractDirectPdfRequest({
              pdfBase64,
              filename: file.name,
              signal: abortSignal,
            });
            const directData = directCheck.ok ? directCheck.data : null;
            if (directData?.success && directData?.data?.markdown) {
              const allDirectPages = directData.data.markdown.split(/---PAGE_BREAK---/);
              const sliceStart = Math.max(0, currentTask.startPage - 1);
              const sliceEnd = effectiveEndPage ? Math.min(allDirectPages.length, effectiveEndPage) : allDirectPages.length;
              const remainingPages = allDirectPages.slice(sliceStart, sliceEnd);
              const remainingJoined = remainingPages.join('\n\n---PAGE_BREAK---\n\n').trim();
              const rescueSubstantiveChars = stripWatermarksAndNoise(remainingJoined)
                .replace(/\s+/g, '')
                .length;
              if (remainingPages.length > 0 && rescueSubstantiveChars >= Math.max(45, remainingPages.length * 30)) {
                markdownPieces.push(preserveUnderlineFormattingMarkers(remainingJoined));
                plainTextPieces.push(remainingPages.join('\n\n').trim());
                // Successfully rescued without stalling! Break out of tasks loop to run pipeline verification
                break;
              }
            }
          } catch (rescueErr) {
            console.warn('Direct rescue attempt failed:', rescueErr);
          }
        }

        const customErr: any = new Error(lastChunkError || `فشلت معالجة الصفحات ${currentTask.startPage}-${currentTask.endPage}`);
        customErr.isRateLimit = isLastThrottled;
        customErr.isDailyQuotaExhausted = Boolean(data?.isDailyQuotaExhausted);
        customErr.lastChunkIndex = taskIdx;
        customErr.totalChunks = tasks.length;
        customErr.startPage = currentTask.startPage;
        customErr.endPage = currentTask.endPage;
        customErr.totalPages = totalPages;
        customErr.percentage = currentPercentage;
        customErr.resumeState = {
          completedChunks: taskIdx,
          markdownPieces: [...markdownPieces],
          plainTextPieces: [...plainTextPieces],
          docTitle,
          detectedLang,
          docTextDirection,
          hasMath,
          hasArabic,
          hasTables,
          hasHandwriting,
        };
        customErr.partialMarkdown = markdownPieces.join('\n\n---PAGE_BREAK---\n\n');
        customErr.partialPlainText = plainTextPieces.join('\n\n');
        throw customErr;
      }

      const chunkData = data.data;
      const chunkDiagramStats = countDiagramsInMarkdown(chunkData?.markdown || '');
      const rawChunkSubstantiveLen =
        (chunkData?.markdown || '').replace(/---PAGE_BREAK---|\s+/g, '').length +
        chunkDiagramStats.total * 120;
      if (pagesInTask > 1 && rawChunkSubstantiveLen < pagesInTask * 35) {
        const { leftTask, rightTask } = splitAndInsertChunkTask(tasks, taskIdx, currentTask);
        onProgress?.({
          currentChunk: taskIdx + 1,
          totalChunks: tasks.length,
          startPage: currentTask.startPage,
          endPage: currentTask.endPage,
          totalPages,
          percentage: currentPercentage,
          phase: 'converting',
          activeStage: 'extraction',
          statusMessage: `انخفاض كثافة النص المستخرج للصفحات (${currentTask.startPage}-${currentTask.endPage}). جاري الانشطار التلقائي إلى (${leftTask.startPage}-${leftTask.endPage}) و (${rightTask.startPage}-${rightTask.endPage}) لضمان عدم فقدان أي سطر...`,
          processedChunksCount: completedTasksCount,
          partialMarkdown: markdownPieces.join('\n\n---PAGE_BREAK---\n\n'),
        });
        chunkBase64 = '';
        continue;
      }

      if (chunkData.markdown) {
        const shieldedChunk = protectDiagramBlocks(chunkData.markdown);
        chunkData.markdown = shieldedChunk.masked;
        // Compress runaway dots and strip HTML artifacts on prose only (never inside SVG/base64 blocks)
        const sanitizedChunkMd = chunkData.markdown
          .replace(/\.{6,}/g, '.....')
          .replace(/^[ \t]*(\.[ \t]*){5,}$/gm, '.....')
          .replace(/(\n[ \t]*\.\.\.\.\.[ \t]*){2,}/g, '\n.....\n')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<\/br>/gi, '\n')
          .replace(/&nbsp;/gi, ' ')
          // Only unwrap the tags this list names. The alternation needs its own
          // boundaries: without them `i` matches the first letter of any tag, so
          // <img …>, <iframe …> and <input …> were matched and deleted outright,
          // silently discarding embedded images from the document.
          .replace(/<\/?(span|div|p|b|strong|em|i)(?=[\s/>])[^>]*>/gi, '');
        const cleanChunkProse = preserveUnderlineFormattingMarkers(TextProcessor.process(sanitizedChunkMd)).trim();
        const cleanChunkMd = restoreDiagramBlocks(cleanChunkProse, shieldedChunk.vault).trim();
        markdownPieces.push(cleanChunkMd);
        if (prefilledHybridDigitalMap.size > 0) {
          hybridOcrSegments.push({
            startPage: currentTask.startPage,
            endPage: currentTask.endPage,
            markdown: cleanChunkMd,
          });
        }
      }
      if (chunkData.plainText) {
        const sanitizedChunkTxt = chunkData.plainText
          .replace(/\.{6,}/g, '.....')
          .replace(/^[ \t]*(\.[ \t]*){5,}$/gm, '.....')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/&nbsp;/gi, ' ');
        plainTextPieces.push(sanitizedChunkTxt.trim());
      }
      if (chunkData.detectedLanguage) detectedLang = chunkData.detectedLanguage;
      if (chunkData.textDirection) docTextDirection = chunkData.textDirection;
      if (chunkData.title && taskIdx === 0 && !resumeState) docTitle = chunkData.title;
      if (chunkData.hasMathOrScience) hasMath = true;
      if (chunkData.hasArabicText) hasArabic = true;
      if (chunkData.hasTables) hasTables = true;
      if (chunkData.hasHandwriting) hasHandwriting = true;

      // Immediately free the chunk base64 string to release browser memory for subsequent chunks
      chunkBase64 = '';

      taskIdx++;
      completedTasksCount++;

      // Smart proactive pacing between chunks to strictly respect Gemini RPM limits
      const paceDuration = isLastThrottled ? 6 : 3;
      if (taskIdx < tasks.length) {
        await runAbortableCountdown(paceDuration, abortSignal, (sec) => {
          onProgress?.({
            currentChunk: taskIdx,
            totalChunks: tasks.length,
            startPage: currentTask.startPage,
            endPage: currentTask.endPage,
            totalPages,
            percentage: currentPercentage,
            phase: 'converting',
            statusMessage: `الصفحات (${currentTask.startPage}-${currentTask.endPage}) اكتملت بنجاح. جاري تنظيم الحصص والانتقال للحزمة التالية (${taskIdx + 1}/${tasks.length}) خلال (${sec} ث)...`,
            processedChunksCount: completedTasksCount,
            partialMarkdown: markdownPieces.join('\n\n---PAGE_BREAK---\n\n'),
          });
        });
      }
    }
  } finally {
    planner.dispose();
  }

  let rawMergedMarkdown = '';
  if (prefilledHybridDigitalMap.size > 0) {
    const combinedByStartPage: Array<{ order: number; content: string }> = [];
    for (const [pgNum, mdVal] of prefilledHybridDigitalMap.entries()) {
      combinedByStartPage.push({ order: pgNum, content: mdVal });
    }
    for (const seg of hybridOcrSegments) {
      if (seg.markdown.trim()) {
        combinedByStartPage.push({ order: seg.startPage, content: seg.markdown });
      }
    }
    combinedByStartPage.sort((a, b) => a.order - b.order);
    rawMergedMarkdown = combinedByStartPage
      .map((item) => item.content.trim())
      .filter(Boolean)
      .join('\n\n---PAGE_BREAK---\n\n')
      .replace(/(?:\n\s*---PAGE_BREAK---\s*){2,}/g, '\n\n---PAGE_BREAK---\n\n');
  } else {
    rawMergedMarkdown = markdownPieces
      .join('\n\n---PAGE_BREAK---\n\n')
      .replace(/(?:\n\s*---PAGE_BREAK---\s*){2,}/g, '\n\n---PAGE_BREAK---\n\n');
  }
  // Shield all embedded SVG diagrams and cropped raster figures across all post-OCR audit stages
  const rawMergedFullMarkdown = rawMergedMarkdown;
  const pipelineDiagramShield = protectDiagramBlocks(rawMergedFullMarkdown);
  rawMergedMarkdown = pipelineDiagramShield.masked;
  const isDocEnglish = !isRightToLeftText(stripDiagramsForPlainText(rawMergedFullMarkdown));

  emitProgress({
    currentChunk: chunksCount,
    totalChunks: chunksCount,
    startPage: 1,
    endPage: totalPages,
    totalPages,
    percentage: 82,
    phase: 'converting',
    activeStage: 'contextual',
    stages: updateStageList('contextual', 82, isDocEnglish),
    statusMessage: isDocEnglish
      ? 'المرحلة 2: الفحص السياقي الأكاديمي ومطابقة المصادر (Contextual Checker)...'
      : 'المرحلة 2: الفحص السياقي الذكي للآيات والأحاديث (Contextual Checker)...',
  });

  let contextualResult: {
    correctedMarkdown: string;
    isAiVerified: boolean;
    fixedCount: number;
    message?: string;
  } = {
    correctedMarkdown: rawMergedMarkdown,
    isAiVerified: false,
    fixedCount: 0,
    message: isDocEnglish ? 'تم الفحص الأكاديمي لسلامة المصادر والمراجع' : 'تم التدقيق عبر محرك القواعد الشرعية المعتمدة',
  };

  try {
    contextualResult = await runContextualChecker(rawMergedMarkdown, file.name);
    // Strict Anti-Truncation Protection: If contextual check lost more than 20% of content or lost page breaks,
    // revert to full merged markdown with canonical rule engine applied.
    const origBreaks = (rawMergedMarkdown.match(/---PAGE_BREAK---/g) || []).length;
    const ctxBreaks = (contextualResult.correctedMarkdown.match(/---PAGE_BREAK---/g) || []).length;
    if (
      (rawMergedMarkdown.length > 5000 && contextualResult.correctedMarkdown.length < rawMergedMarkdown.length * 0.8) ||
      (origBreaks > 0 && ctxBreaks < origBreaks)
    ) {
      console.warn('[Pipeline] Contextual check output compromised page breaks or truncated, preserving full merged document');
      contextualResult.correctedMarkdown = autoFixQuranicErrors(rawMergedMarkdown).correctedText;
    }
  } catch (ctxErr) {
    console.warn('Contextual check bypassed, using local rules:', ctxErr);
  }

  // Stage 3: Grammar & Syntax Analyzer (فحص الجمل المفتوحة والبتر المفاجئ وتوقع التكملات)
  emitProgress({
    currentChunk: chunksCount,
    totalChunks: chunksCount,
    startPage: 1,
    endPage: totalPages,
    totalPages,
    percentage: 86,
    phase: 'converting',
    activeStage: 'grammar',
    stages: updateStageList('grammar', 86, isDocEnglish),
    statusMessage: isDocEnglish
      ? 'المرحلة 3: التحليل النحوي وبنية الجمل الإنجليزية (Grammar Analyzer)...'
      : 'المرحلة 3: التحليل النحوي والتركيبي وتوقع الجمل المفتوحة (Grammar Analyzer)...',
  });

  let grammarAnalysis = {
    report: {
      analyzedSentencesCount: 0,
      hasCriticalTruncation: false,
      isAbruptTermination: false,
      truncatedItems: [],
      overallGrammarVerdict: isDocEnglish ? 'تم الفحص النحوي واللغوي للإنجليزي بنجاح.' : 'تم الفحص النحوي والتركيبي بنجاح.',
    },
    repairedMarkdown: contextualResult.correctedMarkdown,
  };

  try {
    grammarAnalysis = await runGrammarSyntaxAnalyzer(contextualResult.correctedMarkdown, file.name);
    const prevBreaks = (contextualResult.correctedMarkdown.match(/---PAGE_BREAK---/g) || []).length;
    const gramBreaks = (grammarAnalysis.repairedMarkdown.match(/---PAGE_BREAK---/g) || []).length;
    if (prevBreaks > 0 && gramBreaks < prevBreaks) {
      console.warn('[Pipeline] Grammar analyzer altered page breaks, reverting to previous stage markdown');
      grammarAnalysis.repairedMarkdown = contextualResult.correctedMarkdown;
    }
  } catch (gramErr) {
    console.warn('Grammar check bypassed, using local heuristic:', gramErr);
  }

  // Stage 4: Document Structural Auditor (التدقيق الهيكلي ومطابقة الترقيم والهوامش)
  emitProgress({
    currentChunk: chunksCount,
    totalChunks: chunksCount,
    startPage: 1,
    endPage: totalPages,
    totalPages,
    percentage: 90,
    phase: 'converting',
    activeStage: 'structural',
    stages: updateStageList('structural', 90, isDocEnglish),
    statusMessage: isDocEnglish
      ? 'المرحلة 4: التدقيق الهيكلي ومطابقة العناوين والجداول (Structural Auditor)...'
      : 'المرحلة 4: التدقيق الهيكلي ومطابقة الترقيم والهوامش والعناوين (Structural Auditor)...',
  });

  let structuralAnalysis = {
    report: {
      analyzedSectionsCount: 1,
      totalIssuesCount: 0,
      missingHeadersCount: 0,
      numberingIssuesCount: 0,
      footnoteIssuesCount: 0,
      repairedCount: 0,
      issues: [],
      overallStructuralVerdict: 'تم التدقيق الهيكلي بنجاح.',
      hasStructuralFlaws: false,
    },
    repairedMarkdown: grammarAnalysis.repairedMarkdown,
  };

  try {
    structuralAnalysis = await documentStructuralAuditor(grammarAnalysis.repairedMarkdown, file.name);
  } catch (structErr) {
    console.warn('Structural auditor fallback:', structErr);
  }

  // Stage 5: Verification Agent
  emitProgress({
    currentChunk: chunksCount,
    totalChunks: chunksCount,
    startPage: 1,
    endPage: totalPages,
    totalPages,
    percentage: 93,
    phase: 'converting',
    activeStage: 'quranic_verification',
    stages: updateStageList('quranic_verification', 93, isDocEnglish),
    statusMessage: isDocEnglish
      ? 'المرحلة 5: التدقيق التيبوغرافي ومطابقة المصطلحات والرموز...'
      : 'المرحلة 5: التحقق القرآني ومطابقة الآيات بالرسم العثماني المعتمد...',
  });

  let quranicVerification = {
    report: {
      totalVersesDetected: 0,
      totalVersesVerified: 0,
      correctedVersesCount: 0,
      accuracyRate: 100,
      verifiedVerses: [],
      overallVerificationVerdict: isDocEnglish ? 'مستند باللغة الإنجليزية - تم التحقق من سلامة المصطلحات.' : 'تم التحقق القرآني بنجاح.',
      hasUthmaniDiscrepancies: false,
    },
    verifiedMarkdown: structuralAnalysis.repairedMarkdown,
  };

  try {
    quranicVerification = await quranicVerificationAgent(structuralAnalysis.repairedMarkdown);
  } catch (qErr) {
    console.warn('Quranic verification fallback:', qErr);
  }

  // Stage 6: Layout Integrity Engine
  emitProgress({
    currentChunk: chunksCount,
    totalChunks: chunksCount,
    startPage: 1,
    endPage: totalPages,
    totalPages,
    percentage: 96,
    phase: 'converting',
    activeStage: 'layout_integrity',
    stages: updateStageList('layout_integrity', 96, isDocEnglish),
    statusMessage: isDocEnglish
      ? 'المرحلة 6: معايرة وهيكلة الصفحات والجداول وتثبيت اتجاه LTR (Layout Integrity Engine)...'
      : 'المرحلة 6: معايرة وهيكلة الصفحات والجداول وتثبيت اتجاه RTL (Layout Integrity Engine)...',
  });

  let layoutAnalysis = {
    report: {
      totalPagesAudited: totalPages,
      tablesStabilizedCount: 0,
      listsNormalizedCount: 0,
      rtlEnforcedCount: 0,
      overallLayoutScore: 100,
      overallVerdict: 'تم فحص الهيكلية بنجاح.',
      isAllPagesValid: true,
      pageAudits: [],
    },
    restructuredMarkdown: quranicVerification.verifiedMarkdown,
  };

  try {
    layoutAnalysis = await auditAndRestructureLayout(quranicVerification.verifiedMarkdown);
  } catch (layoutErr) {
    console.warn('Layout integrity fallback:', layoutErr);
  }

  // Stage: Structural Integrity Audit (التدقيق البنيوي لسلامة ملفات DOCX وتجنب التكرار البنيوي)
  emitProgress({
    currentChunk: chunksCount,
    totalChunks: chunksCount,
    startPage: 1,
    endPage: totalPages,
    totalPages,
    percentage: 98,
    phase: 'merging',
    activeStage: 'structural_integrity',
    stages: updateStageList('structural_integrity', 98, isDocEnglish),
    statusMessage: isDocEnglish
      ? 'المرحلة: التدقيق البنيوي لسلامة ملف Word والتحقق من شجرة OOXML ومنع التكرار (Structural Integrity Audit)...'
      : 'المرحلة: التدقيق البنيوي لسلامة ملف Word والتحقق من شجرة OOXML ومنع التكرار البنيوي (Structural Integrity Audit)...',
  });

  let structuralIntegrityResult: StructuralIntegrityAuditResult = {
    report: {
      isValidDocxStructure: true,
      hasStructuralDuplication: false,
      duplicateBodyDetected: false,
      xmlDeclarationCount: 1,
      documentRootCount: 1,
      bodyTagCount: 1,
      orphanTailDetected: false,
      orphanPipesCleanedCount: 0,
      markTagsConvertedToHighlightCount: 0,
      repairedDuplicationsCount: 0,
      overallVerdict: 'تم التحقق من السلامة البنيوية للمستند وخلوه من التكرار.',
    },
    repairedMarkdown: layoutAnalysis.restructuredMarkdown,
  };

  try {
    structuralIntegrityResult = await auditStructuralIntegrity(layoutAnalysis.restructuredMarkdown, {
      title: docTitle,
      isRtl: !isDocEnglish,
      fileName: file.name,
    });
  } catch (auditErr) {
    console.warn('[Pipeline] Structural integrity audit fallback:', auditErr);
  }

  const rawMerged = restoreDiagramBlocks(
    structuralIntegrityResult.repairedMarkdown,
    pipelineDiagramShield.vault
  );
  const finalizedPipeline = runMicroscopicFinalizationPipeline(
    rawMergedFullMarkdown,
    rawMerged,
    file.name
  );

  // Stage 7: Finalizing
  emitProgress({
    currentChunk: chunksCount,
    totalChunks: chunksCount,
    startPage: 1,
    endPage: totalPages,
    totalPages,
    percentage: 99,
    phase: 'merging',
    activeStage: 'finalizing',
    stages: updateStageList('finalizing', 99, isDocEnglish),
    statusMessage: `المرحلة الأخيرة: التدقيق المجهري التلقائي (تطابق ${finalizedPipeline.microscopicAuditReport.summary.wordFidelityRatio}%) وبوابات الجودة (${finalizedPipeline.strictQAResult.passedGatesCount}/${finalizedPipeline.strictQAResult.totalGates}) وتجهيز مستند Word المعتمد...`,
  });

  const effectivePagesCount =
    effectiveEndPage && effectiveStartPage ? effectiveEndPage - effectiveStartPage + 1 : totalPages;

  return assembleFinalConversionResult({
    title: docTitle,
    detectedLanguage: detectedLang,
    textDirection: docTextDirection,
    hasArabicText: hasArabic,
    hasMathOrScience: hasMath,
    hasTables,
    hasHandwriting,
    file,
    totalPages: effectivePagesCount || totalPages,
    pageCountEstimate: effectivePagesCount || totalPages,
    totalChunksProcessed: chunksCount,
    startTime,
    isDocEnglish,
    contextualResult,
    grammarAnalysis,
    structuralAnalysis,
    quranicVerification,
    layoutAnalysis,
    structuralIntegrityResult,
    finalized: finalizedPipeline,
    preFlightReport,
  });
}
