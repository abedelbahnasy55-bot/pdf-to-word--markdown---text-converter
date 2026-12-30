import type { ConversionResult } from '../types';
import type { SmartCorrectionMode } from '../api/smartCorrectionApi';
import {
  parseDocumentIntoRegions,
  type DocumentRegionBlock,
} from './smartCorrectionRegions';
import { scanMarkdownOrPdfText } from '../../shared/docxNumberingRulesCore';
import { stripDiagramsForPlainText } from '../../shared/diagramCore';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface ConfidenceHeatmapBlock {
  block: DocumentRegionBlock;
  confidenceScore: number; // 0 to 100
  level: ConfidenceLevel;
  reasons: string[];
  recommendedMode: SmartCorrectionMode;
  suggestedInstruction: string;
}

export interface DocumentConfidenceHeatmap {
  blocks: ConfidenceHeatmapBlock[];
  overallScore: number;
  counts: {
    high: number;
    medium: number;
    low: number;
  };
  attentionBlocks: ConfidenceHeatmapBlock[];
}

const FLOATING_ORPHAN_LINE_RE = /^(?:س|ج)\s*[:.]?\s*[٠-٩\d]{1,3}\s*[:.\-)–—]?\s*$/m;
const DOUBLE_PREFIX_LINE_RE =
  /^(?:س\s*[:.]?\s*[٠-٩\d]{1,3}\s*[:.\-)–—]?)\s+(?:\(\s*[٠-٩\d]{1,3}\s*\)|[٠-٩\d]{1,3}\s*[.\-)–—]|[-–—][٠-٩\d]{1,3})\s+/m;
const INLINE_CRUSHED_CHOICES_RE =
  /(?:\(\s*أ\s*\)|أ\s*\))[^\n]{2,80}(?:\(\s*ب\s*\)|ب\s*\))[^\n]{2,80}(?:\(\s*ج\s*\)|ج\s*\))/;
const DISCONNECTED_ARABIC_LETTERS_RE = /(?:^|\s)[أ-ي](?:\s+[أ-ي]){4,}(?=\s|$)/;
const MOJIBAKE_OR_OCR_GARBLE_RE = /\uFFFD|[ÃÂÐÑØÙ]{2,}|[|\\/]{3,}/;
const STRAY_STRIKETHROUGH_RE = /~[^~\n]{2,60}~/;
const UNBALANCED_U_TAG_RE = /<u>(?![\s\S]*?<\/u>)|(?<!<u>[\s\S]*?)<\/u>/i;

function normalizeForSnippetMatch(str: string): string {
  return String(str || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/<\/?u>/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyConfidenceLevel(score: number): ConfidenceLevel {
  if (score >= 85) return 'high';
  if (score >= 60) return 'medium';
  return 'low';
}

function detectMalformedTable(text: string): boolean {
  const tableLines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('|') && l.includes('|'));
  if (tableLines.length < 2) return false;
  const colCounts = tableLines.map((l) => l.replace(/^\||\|$/g, '').split('|').length);
  const firstCount = colCounts[0];
  return colCounts.some((c) => c !== firstCount);
}

function detectUnbalancedDelimiters(text: string): string | null {
  const openQuran = (text.match(/﴿/g) || []).length;
  const closeQuran = (text.match(/﴾/g) || []).length;
  if (openQuran !== closeQuran) {
    return 'أقواس آية قرآنية ﴿...﴾ غير متوازنة';
  }
  const dollarSingles = (text.replace(/\$\$[\s\S]*?\$\$/g, '').match(/\$/g) || []).length;
  if (dollarSingles % 2 !== 0) {
    return 'علامات معادلات رياضية ($) غير مغلقة بشكل سليم';
  }
  const openU = (text.match(/<u>/gi) || []).length;
  const closeU = (text.match(/<\/u>/gi) || []).length;
  if (openU !== closeU || UNBALANCED_U_TAG_RE.test(text)) {
    return 'وسوم التسطير <u>...</u> غير متطابقة';
  }
  return null;
}

/**
 * Computes an evidence-based visual Confidence Heatmap over a converted document's blocks,
 * combining numbering diagnostics, grammar/truncation findings, Quranic/structural audit reports,
 * layout warnings, and local OCR/formatting anomaly detectors.
 */
export function computeDocumentConfidenceHeatmap(
  markdown: string,
  result?: Partial<ConversionResult> | null
): DocumentConfidenceHeatmap {
  const blocks = parseDocumentIntoRegions(markdown || '');
  if (blocks.length === 0) {
    return {
      blocks: [],
      overallScore: 100,
      counts: { high: 0, medium: 0, low: 0 },
      attentionBlocks: [],
    };
  }

  // Pre-collect document-wide audit findings to map cleanly onto matching blocks
  const truncatedSnippets = (result?.grammarSyntaxReport?.truncatedItems || [])
    .map((it) => normalizeForSnippetMatch(it.truncatedText))
    .filter((s) => s.length >= 6);

  const structuralSnippets = (result?.structuralAuditReport?.issues || [])
    .filter((it) => !it.isRepaired && it.foundSnippet)
    .map((it) => ({
      snippet: normalizeForSnippetMatch(it.foundSnippet || ''),
      title: it.title,
      severity: it.severity,
    }))
    .filter((it) => it.snippet.length >= 4);

  const quranDiscrepancySnippets = (result?.quranicVerificationReport?.verifiedVerses || [])
    .filter((v) => v.discrepanciesCount > 0 && !v.isCorrected)
    .map((v) => ({
      snippet: normalizeForSnippetMatch(v.foundSnippet || ''),
      surah: v.surahName,
    }))
    .filter((v) => v.snippet.length >= 6);

  const warningPages = new Set(
    (result?.layoutIntegrityReport?.pageAudits || [])
      .filter((p) => p.status === 'warning' || p.overflowWarning)
      .map((p) => p.pageNumber)
  );

  const missingSegments = (result?.microscopicAuditReport?.missingSegments || [])
    .map((s) => normalizeForSnippetMatch(s))
    .filter((s) => s.length >= 8);

  // Run fast structural numbering scan on diagram-stripped text so megabytes of base64 are never scanned
  const numberingScan = scanMarkdownOrPdfText(stripDiagramsForPlainText(markdown || ''));
  const brokenChoiceExcerpts = numberingScan.anomalies
    .filter((a) => a.code === 'broken_choice_sequence' || a.code === 'duplicate_item_number')
    .flatMap((a) => a.examples.map((ex) => ({ code: a.code, excerpt: normalizeForSnippetMatch(ex.excerpt) })))
    .filter((e) => e.excerpt.length >= 4);

  const isOcrOrHandwritten = Boolean(
    result?.hasHandwriting ||
      (!result?.sourceExtractText &&
        typeof result?.totalChunksProcessed === 'number' &&
        result.totalChunksProcessed > 0)
  );

  const scoredBlocks: ConfidenceHeatmapBlock[] = blocks.map((block) => {
    const rawTrimmed = block.text.trim();
    const isStandaloneDiagram =
      (rawTrimmed.startsWith('![') &&
        rawTrimmed.includes('](data:image/') &&
        !rawTrimmed.includes('\n')) ||
      /^```(?:diagram-svg|svg)\b/i.test(rawTrimmed);

    if (isStandaloneDiagram) {
      return {
        block,
        confidenceScore: 96,
        level: 'high',
        reasons: ['رسم توضيحي مضمن'],
        recommendedMode: 'numbering_and_format',
        suggestedInstruction: '',
      };
    }

    const text =
      block.text.includes('data:image/') || block.text.includes('```diagram-svg')
        ? stripDiagramsForPlainText(block.text)
        : block.text;
    const normalizedText = normalizeForSnippetMatch(text);
    let score = isOcrOrHandwritten ? 94 : 98;
    const reasons: string[] = [];
    let recommendedMode: SmartCorrectionMode = 'numbering_and_format';
    const suggestedNotes: string[] = [];

    // 1. OCR noise / mojibake / broken characters
    if (MOJIBAKE_OR_OCR_GARBLE_RE.test(text)) {
      score -= 38;
      reasons.push('رصد رموز مشوشة أو آثار تعرف بصري غير مكتمل');
      suggestedNotes.push('تنظيف الرموز المشوشة وإعادة بناء الكلمات المتضررة مع الحفاظ على المعنى الأصلي');
    }

    if (DISCONNECTED_ARABIC_LETTERS_RE.test(text)) {
      score -= 32;
      reasons.push('حروف عربية متقطعة ومنفصلة عن بعضها نتيجة ضعف دقة التصوير');
      suggestedNotes.push('إعادة وصل الحروف العربية المتقطعة في كلمات صحيحة دون اختصار');
    }

    // 2. Numbering defects inside the block
    if (FLOATING_ORPHAN_LINE_RE.test(text)) {
      score -= 34;
      reasons.push('سطر ترقيم سؤال منفرد عائم (مثل «س١٤:») دون متن');
      recommendedMode = 'numbering_only';
      suggestedNotes.push('حذف سطر الترقيم العائم الفارغ وضبط التسلسل');
    }

    if (DOUBLE_PREFIX_LINE_RE.test(text)) {
      score -= 28;
      reasons.push('ازدواجية ترقيم متداخلة في بداية نفس السطر (مثل «س٢٥: ١-»)');
      recommendedMode = 'numbering_only';
      suggestedNotes.push('إزالة الازدواجية والإبقاء على ترقيم واحد منضبط');
    }

    if (INLINE_CRUSHED_CHOICES_RE.test(text)) {
      score -= 22;
      reasons.push('اختيارات الاختيار من متعدد مدمجة في سطر واحد وتحتاج فصلاً وترقيماً');
      recommendedMode = 'exam_structure';
      suggestedNotes.push('فصل كل اختيار في سطر مستقل مع توحيد رموز الاختيارات');
    }

    for (const item of brokenChoiceExcerpts) {
      const probe = item.excerpt.slice(0, 28);
      if (probe.length >= 6 && normalizedText.includes(probe)) {
        score -= item.code === 'broken_choice_sequence' ? 26 : 20;
        reasons.push(
          item.code === 'broken_choice_sequence'
            ? 'اختلال في تسلسل اختيارات الاختيار من متعدد'
            : 'تكرار غير متسلسل في أرقام الفقرات'
        );
        recommendedMode = 'numbering_only';
        suggestedNotes.push('تصحيح تسلسل الاختيارات والأرقام تلقائياً');
        break;
      }
    }

    // 3. Underlines / strikethrough corruption
    if (STRAY_STRIKETHROUGH_RE.test(text)) {
      score -= 24;
      reasons.push('احتمال تحوّل تسطير إعرابي إلى علامة شطب (~) بدلاً من <u>');
      recommendedMode = 'grammar_underlines';
      suggestedNotes.push('تحويل علامات الشطب إلى تسطير <u>...</u> إن كانت عبارات إعرابية');
    }

    // 4. Delimiter / math / Quran / tag imbalance
    const delimiterIssue = detectUnbalancedDelimiters(text);
    if (delimiterIssue) {
      score -= 28;
      reasons.push(delimiterIssue);
      if (delimiterIssue.includes('<u>')) {
        recommendedMode = 'grammar_underlines';
      }
      suggestedNotes.push(`إصلاح: ${delimiterIssue}`);
    }

    // 5. Malformed Markdown table columns
    if (detectMalformedTable(text)) {
      score -= 26;
      reasons.push('عدم تطابق عدد الأعمدة في صفوف الجدول أو أبيات الشعر');
      recommendedMode = 'arabic_poetry_tables';
      suggestedNotes.push('موازنة أعمدة الجدول وتنسيق الصفوف بشكل سليم');
    }

    // 6. Cross-reference with Grammar/Truncation report
    if (truncatedSnippets.some((snip) => normalizedText.includes(snip.slice(0, 24)))) {
      score -= 30;
      reasons.push('مؤشر انقطاع نحوي أو جملة غير مكتملة في نهاية الفقرة');
      suggestedNotes.push('مراجعة اكتمال الجملة وضبط علامات الترقيم دون تأليف محتوى غير موجود');
    }

    // 7. Cross-reference with Structural Audit issues
    for (const issue of structuralSnippets) {
      if (normalizedText.includes(issue.snippet.slice(0, 22))) {
        score -= issue.severity === 'critical' ? 28 : 16;
        reasons.push(`ملاحظة بنيوية: ${issue.title}`);
        break;
      }
    }

    // 8. Cross-reference with Quranic Verification discrepancies
    for (const qItem of quranDiscrepancySnippets) {
      if (normalizedText.includes(qItem.snippet.slice(0, 18))) {
        score -= 26;
        reasons.push(`ملاحظة رسم عثماني محتملة (${qItem.surah})`);
        break;
      }
    }

    // 9. Cross-reference with Layout Integrity page warnings & missing segments
    if (warningPages.has(block.pageNumber)) {
      score -= 12;
      reasons.push(`تنبيه تخطيط في الصفحة ${block.pageNumber} (جدول أو قائمة تحتاج مراجعة)`);
      if (block.kind === 'table') {
        recommendedMode = 'arabic_poetry_tables';
      }
    }

    if (
      missingSegments.length > 0 &&
      missingSegments.some((seg) => normalizedText.includes(seg.slice(0, 18)))
    ) {
      score -= 18;
      reasons.push('فارق محتمل في التطابق مع النص الأصلي');
    }

    // 10. Suspiciously short isolated orphan fragment that isn't a valid heading or page item
    if (
      block.kind === 'paragraph' &&
      block.wordCount <= 2 &&
      text.trim().length <= 6 &&
      !/^(?:انتهى|تم|نعم|لا|صح|خطأ)[.!]?$/.test(text.trim()) &&
      reasons.length === 0
    ) {
      score -= 18;
      reasons.push('بقايا نصية قصيرة جداً منفصلة قد تكون تابعة للفقرة المجاورة');
      suggestedNotes.push('التحقق من دمج أو ضبط تنسيق هذه القطعة القصيرة مع سياقها');
    }

    const clampedScore = Math.max(15, Math.min(100, Math.round(score)));
    const level = classifyConfidenceLevel(clampedScore);

    return {
      block,
      confidenceScore: clampedScore,
      level,
      reasons: reasons.length > 0 ? Array.from(new Set(reasons)) : ['معالجة مستقرة وواضحة'],
      recommendedMode,
      suggestedInstruction: suggestedNotes.join('؛ '),
    };
  });

  const counts = { high: 0, medium: 0, low: 0 };
  let sum = 0;
  for (const item of scoredBlocks) {
    counts[item.level]++;
    sum += item.confidenceScore;
  }

  const overallScore = Math.round(sum / scoredBlocks.length);
  const attentionBlocks = scoredBlocks
    .filter((b) => b.level !== 'high')
    .sort((a, b) => a.confidenceScore - b.confidenceScore);

  return {
    blocks: scoredBlocks,
    overallScore,
    counts,
    attentionBlocks,
  };
}
