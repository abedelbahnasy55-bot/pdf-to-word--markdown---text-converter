import React, { useState, useMemo, useEffect, useRef } from 'react';
import { EditorialMarkdownRenderer } from './EditorialMarkdownRenderer';
import {
  Download,
  Copy,
  Check,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { ConversionResult } from '../types';
import {
  downloadDocx,
  downloadTextFile,
  TYPOGRAPHY_PROFILES,
  FontProfileId,
  type DocxNumberingMode,
} from '../utils/docxExporter';
import { stripMarkdownNumberingCore } from '../../shared/arabicPipelineCore';
import {
  countDiagramsInMarkdown,
  protectDiagramBlocks,
  restoreDiagramBlocks,
  stripDiagramsForPlainText,
} from '../../shared/diagramCore';
import {
  applyCustomNumberingBlueprintToMarkdown,
  isBlueprintDefaultExact,
  type CustomNumberingBlueprint,
} from '../../shared/docxNumberingRulesCore';
import {
  describeActiveBlueprintArabic,
  loadSavedNumberingBlueprint,
  subscribeToBlueprintChanges,
} from '../utils/numberingBlueprintStorage';
import { LayoutIntegrityEngine } from './LayoutIntegrityEngine';
import { StrictQAGatesCard } from './StrictQAGatesCard';
import { EmbeddedMicroscopicAuditPanel } from './EmbeddedMicroscopicAuditPanel';
import {
  SmartCorrectionPanel,
  type SmartCorrectionInitialSelection,
} from './SmartCorrectionPanel';
import { ConfidenceHeatmapView } from './ConfidenceHeatmapView';
import {
  computeDocumentConfidenceHeatmap,
  type ConfidenceHeatmapBlock,
} from '../utils/confidenceHeatmapEngine';
import { runMicroscopicAudit } from '../utils/microscopicAuditEngine';
import { markdownToPlainTextClean } from '../utils/smartCorrectionRegions';
import { CustomSelect } from './ui';
import { ErrorBoundary } from './ErrorBoundary';
import {
  SharedStylePresetPicker,
  resolveKitAndOverridesFromSelection,
} from './SharedStylePresetPicker';
import {
  base64ToIdmlBlob,
  exportInDesignIdmlRequest,
} from '../api/docxStylingApi';
import { fileToBase64 } from '../api/docxNumberingApi';
import { generateDocxBlob } from '../utils/docxExporter';
import { safeDownloadBlob } from '../utils/fileDownloader';
import type { SavedStylePreset } from '../utils/studioFirestoreStore';

interface OutputViewerProps {
  result: ConversionResult;
  savedPresets?: SavedStylePreset[];
  onUpdateResult: (updatedResult: ConversionResult) => void;
  onDownloadSuccess?: () => void;
  onBackToBatch?: () => void;
  onOpenNumberingStudio?: () => void;
  onOpenStylesStudio?: () => void;
  batchCount?: number;
}

const MATH_UNIT_OR_FUNC_WORDS = new Set([
  'سم',
  'مم',
  'كم',
  'م',
  'جم',
  'كجم',
  'ث',
  'نيوتن',
  'داين',
  'متر',
  'دقيقة',
  'ثانية',
  'درجة',
  'جا',
  'جتا',
  'ظا',
  'قتا',
  'قا',
  'ظتا',
  'لو',
  'نها',
  'ق',
  'ع',
  'س',
  'ص',
  'أ',
  'ب',
  'ج',
  'جـ',
  'د',
  'هـ',
  'و',
  'م',
  'ن',
  'ل',
  'ك',
]);

const HAS_MATH_OPERATORS_RE =
  /[\^_\\]|[\+\*\/\=<>±×÷≤≥≠≈∑∫√]|\\(?:frac|sqrt|times|pm|approx|le|ge|neq|sum|int|sin|cos|tan|pi|alpha|beta|theta|gamma|delta|sigma|infty|parallel|vec|overrightarrow|overline|widehat|angle|perp|triangle|circ)/;

const ARABIC_WORD_TOKEN_RE = /[\u0621-\u064A][\u0621-\u064A\u064B-\u065Fـ]*/g;

function normalizeArabicTokenForUnitCheck(word: string): string {
  return word.replace(/[\u064B-\u065F]/g, '').trim();
}

function isRealArabicProseWord(word: string): boolean {
  const clean = normalizeArabicTokenForUnitCheck(word).replace(/ـ/g, '');
  if (clean.length < 2) return false;
  if (MATH_UNIT_OR_FUNC_WORDS.has(clean)) return false;
  return true;
}

function wrapRemainingArabicInMathFragment(fragment: string): string {
  const trimmed = fragment.trim();
  if (!trimmed) return '';
  if (!HAS_MATH_OPERATORS_RE.test(trimmed)) {
    return trimmed.replace(/\\text\{([^\}]+)\}/g, '$1');
  }

  const textPlaceholders: string[] = [];
  let innerMath = trimmed.replace(/\\text\{([^\}]+)\}/g, (_, inner) => {
    const idx = textPlaceholders.length;
    textPlaceholders.push(inner);
    return `__TXT_HOLD_${idx}__`;
  });

  innerMath = innerMath.replace(
    /([\u0621-\u064A\u064B-\u065F،ـ]+(?:\s+[\u0621-\u064A\u064B-\u065F،ـ]+)*)/g,
    '\\text{$1}'
  );
  innerMath = innerMath.replace(/\/\//g, '\\parallel ');

  innerMath = innerMath.replace(/__TXT_HOLD_(\d+)__/g, (_, idx) => {
    return `\\text{${textPlaceholders[Number(idx)]}}`;
  });

  return `$${innerMath}$`;
}

/**
 * Splits multi-word Arabic prose accidentally trapped inside single-dollar `$...$` math delimiters
 * (e.g. `$\vec{ق}_1 = ... تكافئ ازدواج فإن ب = 9$`) back into natural RTL prose between clean math formulas.
 */
function splitLeakedArabicProseInInlineMath(inner: string): string {
  // Unwrap multi-word prose inside \text{...} if it contains >= 2 real Arabic prose words
  const unboxed = inner.replace(/\\text\{([^\}]+)\}/g, (full, txt) => {
    const words = String(txt).match(ARABIC_WORD_TOKEN_RE) || [];
    const proseWordCount = words.filter(isRealArabicProseWord).length;
    return proseWordCount >= 2 ? ` ${txt.trim()} ` : full;
  });

  // Match contiguous Arabic multi-word sequences outside LaTeX commands
  const proseRunRe =
    /(?<![\\{])([\u0621-\u064A][\u0621-\u064A\u064B-\u065Fـ]+(?:\s+[\u0621-\u064A][\u0621-\u064A\u064B-\u065Fـ]+)+)(?![}])/g;

  const segments: Array<{ kind: 'math' | 'prose'; text: string }> = [];
  let cursor = 0;
  let foundProse = false;
  let match: RegExpExecArray | null;

  while ((match = proseRunRe.exec(unboxed)) !== null) {
    const candidate = match[1];
    const words = candidate.match(ARABIC_WORD_TOKEN_RE) || [];
    const proseWords = words.filter(isRealArabicProseWord);
    if (proseWords.length < 2) continue;

    // If the candidate ends with a single-letter math variable (or 1 letter + tatweel) followed by an operator,
    // leave that trailing variable inside the next math segment.
    let endIdx = match.index + candidate.length;
    let proseText = candidate;
    const afterChar = unboxed.slice(endIdx).trimStart()[0] || '';
    const lastWord = words[words.length - 1] || '';
    if (
      lastWord &&
      normalizeArabicTokenForUnitCheck(lastWord).replace(/ـ/g, '').length === 1 &&
      /[=<>+\-^_\\(،]/.test(afterChar)
    ) {
      const cutPos = candidate.lastIndexOf(lastWord);
      if (cutPos > 0) {
        proseText = candidate.slice(0, cutPos).trimEnd();
        endIdx = match.index + proseText.length;
      }
    }

    if ((proseText.match(ARABIC_WORD_TOKEN_RE) || []).filter(isRealArabicProseWord).length < 2) {
      continue;
    }

    foundProse = true;
    const before = unboxed.slice(cursor, match.index);
    if (before.trim()) {
      segments.push({ kind: 'math', text: before });
    }
    segments.push({ kind: 'prose', text: proseText.trim() });
    cursor = endIdx;
  }

  if (!foundProse) {
    return wrapRemainingArabicInMathFragment(inner);
  }

  const tail = unboxed.slice(cursor);
  if (tail.trim()) {
    segments.push({ kind: 'math', text: tail });
  }

  return segments
    .map((seg) =>
      seg.kind === 'prose' ? seg.text : wrapRemainingArabicInMathFragment(seg.text)
    )
    .filter(Boolean)
    .join(' ');
}

export function sanitizeArabicMath(content: string): string {
  if (!content) return '';

  const shielded = protectDiagramBlocks(content);
  const processed = shielded.masked.replace(/(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$)/g, (mathBlock) => {
    const isSingleDollar = mathBlock.startsWith('$') && !mathBlock.startsWith('$$');
    if (isSingleDollar) {
      const inner = mathBlock.slice(1, -1).trim();
      if (!HAS_MATH_OPERATORS_RE.test(inner)) {
        return inner;
      }
      return splitLeakedArabicProseInInlineMath(inner);
    }

    const textPlaceholders: string[] = [];
    let innerMath = mathBlock.replace(/\\text\{([^\}]+)\}/g, (_, inner) => {
      const idx = textPlaceholders.length;
      textPlaceholders.push(inner);
      return `__TXT_HOLD_${idx}__`;
    });

    innerMath = innerMath.replace(
      /([\u0621-\u064A\u064B-\u065F،ـ]+(?:\s+[\u0621-\u064A\u064B-\u065F،ـ]+)*)/g,
      '\\text{$1}'
    );
    innerMath = innerMath.replace(/\/\//g, '\\parallel ');

    innerMath = innerMath.replace(/__TXT_HOLD_(\d+)__/g, (_, idx) => {
      return `\\text{${textPlaceholders[Number(idx)]}}`;
    });

    return innerMath;
  });

  return restoreDiagramBlocks(processed, shielded.vault);
}

export const OutputViewer: React.FC<OutputViewerProps> = ({
  result,
  savedPresets = [],
  onUpdateResult,
  onDownloadSuccess,
  onBackToBatch,
  onOpenNumberingStudio,
  onOpenStylesStudio,
  batchCount = 0,
}) => {
  const [activeTab, setActiveTab] = useState<'preview' | 'text' | 'audit' | 'smart_correction'>('preview');
  const [isCopied, setIsCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editedDraft, setEditedDraft] = useState('');
  const editDiagramVaultRef = useRef<{ entries: string[] }>({ entries: [] });
  const [isGeneratingDocx, setIsGeneratingDocx] = useState(false);
  const [isExportingIdml, setIsExportingIdml] = useState(false);
  const [selectedStylePreset, setSelectedStylePreset] = useState<string>('editorial_book');
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [customDirection, setCustomDirection] = useState<'rtl' | 'ltr'>(result.textDirection);
  const [fontProfile, setFontProfile] = useState<FontProfileId>('bilingual_publication');
  const [savedBlueprint, setSavedBlueprint] = useState<CustomNumberingBlueprint>(() =>
    loadSavedNumberingBlueprint()
  );
  const [numberingChoice, setNumberingChoice] = useState<'preserve_source' | 'custom_blueprint' | 'strip_all'>(() => {
    const bp = loadSavedNumberingBlueprint();
    if (bp.presetId === 'strip_all') return 'strip_all';
    if (!isBlueprintDefaultExact(bp)) return 'custom_blueprint';
    return 'preserve_source';
  });
  const [showEditorialDrawer, setShowEditorialDrawer] = useState(false);
  const [isConfidenceHeatmapMode, setIsConfidenceHeatmapMode] = useState(false);
  const [correctionHandoff, setCorrectionHandoff] =
    useState<SmartCorrectionInitialSelection | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isRtl = customDirection === 'rtl';

  useEffect(() => {
    return subscribeToBlueprintChanges((next) => {
      setSavedBlueprint(next);
    });
  }, []);

  const enterEditMode = () => {
    const shielded = protectDiagramBlocks(result.markdown || '');
    editDiagramVaultRef.current = shielded.vault;
    setEditedDraft(shielded.masked);
    setIsConfidenceHeatmapMode(false);
    setIsEditing(true);
  };

  useEffect(() => {
    setCustomDirection(result.textDirection);
    setIsEditing(false);
    setDownloadError(null);
    setCorrectionHandoff(null);
  }, [result.fileName, result.title, result.textDirection]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const hasSavedCustomBlueprint = useMemo(
    () => !isBlueprintDefaultExact(savedBlueprint) && savedBlueprint.presetId !== 'strip_all',
    [savedBlueprint]
  );

  const effectiveMarkdown = useMemo(() => {
    if (numberingChoice === 'strip_all') {
      return stripMarkdownNumberingCore(result.markdown);
    }
    if (numberingChoice === 'custom_blueprint' && hasSavedCustomBlueprint) {
      return applyCustomNumberingBlueprintToMarkdown(result.markdown, savedBlueprint).markdown;
    }
    return result.markdown;
  }, [result.markdown, numberingChoice, hasSavedCustomBlueprint, savedBlueprint]);

  const effectivePlainText = useMemo(() => {
    if (numberingChoice === 'strip_all') {
      return stripMarkdownNumberingCore(result.plainText);
    }
    if (numberingChoice === 'custom_blueprint' && hasSavedCustomBlueprint) {
      return applyCustomNumberingBlueprintToMarkdown(result.plainText, savedBlueprint).markdown;
    }
    return result.plainText;
  }, [result.plainText, numberingChoice, hasSavedCustomBlueprint, savedBlueprint]);

  const numberingFilenameSuffix =
    numberingChoice === 'strip_all'
      ? '_بدون_ترقيم'
      : numberingChoice === 'custom_blueprint' && hasSavedCustomBlueprint
      ? '_ترقيم_مخصص'
      : '';

  const renderedMarkdown = useMemo(() => sanitizeArabicMath(effectiveMarkdown), [effectiveMarkdown]);
  const renderedPages = useMemo(
    () => renderedMarkdown.split(/(?:\r?\n)*\s*---PAGE_BREAK---\s*(?:\r?\n)*/),
    [renderedMarkdown]
  );
  const detectedDiagramsCount = useMemo(
    () => countDiagramsInMarkdown(effectiveMarkdown).total,
    [effectiveMarkdown]
  );

  const effectiveMicroscopicAudit = useMemo(() => {
    if (result.microscopicAuditReport) {
      return result.microscopicAuditReport;
    }
    const cleanTarget = stripDiagramsForPlainText(result.markdown || '');
    return runMicroscopicAudit(result.sourceExtractText || result.plainText || '', cleanTarget);
  }, [
    result.microscopicAuditReport,
    result.sourceExtractText,
    result.plainText,
    result.markdown,
  ]);

  const confidenceHeatmap = useMemo(
    () => computeDocumentConfidenceHeatmap(result.markdown || '', result),
    [result]
  );

  const handleFocusHeatmapBlockInCorrection = (item: ConfidenceHeatmapBlock) => {
    setCorrectionHandoff({
      blockRange: [item.block.index, item.block.index],
      mode: item.recommendedMode,
      instruction: item.suggestedInstruction,
      nonce: Date.now(),
    });
    setActiveTab('smart_correction');
  };

  const hasEditorialReports = Boolean(
    result.strictQAReport ||
      result.grammarSyntaxReport?.hasCriticalTruncation ||
      result.quranicVerificationReport ||
      result.layoutIntegrityReport
  );

  const fontProfileOptions = useMemo(
    () =>
      Object.values(TYPOGRAPHY_PROFILES).map((prof) => ({
        value: prof.id as FontProfileId,
        label: prof.labelArabic,
        description: `${prof.arabicFont} ${prof.arabicBodyPt}pt / ${prof.englishFont} ${prof.englishBodyPt}pt`,
      })),
    []
  );

  const numberingModeOptions = useMemo(() => {
    const opts: Array<{
      value: 'preserve_source' | 'custom_blueprint' | 'strip_all';
      label: string;
      description: string;
    }> = [
      {
        value: 'preserve_source',
        label: 'ترقيم مطابق للأصل',
        description: 'يحافظ حرفياً على ترقيم الـ PDF',
      },
    ];
    if (hasSavedCustomBlueprint) {
      opts.push({
        value: 'custom_blueprint',
        label: describeActiveBlueprintArabic(savedBlueprint),
        description: 'تطبيق قواعد الترقيم المخصصة المحفوظة',
      });
    }
    opts.push({
      value: 'strip_all',
      label: 'بدون ترقيم نهائياً',
      description: 'يزيل جميع أرقام الأسئلة والاختيارات',
    });
    return opts;
  }, [hasSavedCustomBlueprint, savedBlueprint]);

  const handleCopy = async () => {
    const textToCopy = activeTab === 'text' ? effectivePlainText : effectiveMarkdown;
    setDownloadError(null);
    try {
      await navigator.clipboard.writeText(textToCopy);
      setIsCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setIsCopied(false);
        copyTimerRef.current = null;
      }, 2000);
      onDownloadSuccess?.();
    } catch (err) {
      console.error('Failed to copy', err);
      setDownloadError('تعذر النسخ التلقائي إلى الحافظة. يرجى تحديد النص ونسخه يدوياً.');
    }
  };

  const handleDownloadDocx = async () => {
    setIsGeneratingDocx(true);
    setDownloadError(null);
    try {
      const baseName = (result.fileName || result.title || 'document').replace(/\.[^/.]+$/, '');
      const modeForDocx: DocxNumberingMode =
        numberingChoice === 'strip_all' ? 'strip_all' : 'preserve_source';
      await downloadDocx(
        {
          title: result.title,
          markdown: result.markdown,
          isRtl,
          fontProfile,
          numberingMode: modeForDocx,
          numberingBlueprint:
            numberingChoice === 'custom_blueprint' && hasSavedCustomBlueprint
              ? savedBlueprint
              : undefined,
        },
        `${baseName}${numberingFilenameSuffix}.docx`
      );
      onDownloadSuccess?.();
    } catch (error: any) {
      console.error('Error generating docx', error);
      setDownloadError(error?.message || 'تعذر تجهيز ملف Word (.docx).');
    } finally {
      setIsGeneratingDocx(false);
    }
  };

  const handleExportIdml = async () => {
    setIsExportingIdml(true);
    setDownloadError(null);
    try {
      const baseName = (result.fileName || result.title || 'document').replace(/\.[^/.]+$/, '');
      const blob = await generateDocxBlob({
        title: result.title,
        markdown: effectiveMarkdown,
        isRtl,
        fontProfile,
      });
      const docxBase64 = await fileToBase64(blob);
      const resolved = resolveKitAndOverridesFromSelection(selectedStylePreset, savedPresets);
      const res = await exportInDesignIdmlRequest({
        docxBase64,
        fileName: `${baseName}.docx`,
        kitId: resolved.kitId,
        targetApp: 'indesign',
        pageFormat: resolved.pageFormat,
        cleanDirectFormatting: resolved.cleanDirectFormatting,
        roleOverrides: resolved.roleOverrides,
      });
      safeDownloadBlob(base64ToIdmlBlob(res.idmlBase64), res.fileName);
      onDownloadSuccess?.();
    } catch (error: any) {
      setDownloadError(error?.message || 'تعذر تصدير حزمة Adobe InDesign (.idml).');
    } finally {
      setIsExportingIdml(false);
    }
  };

  const handleDownloadMarkdown = () => {
    const baseName = (result.fileName || result.title || 'document').replace(/\.[^/.]+$/, '');
    downloadTextFile(
      effectiveMarkdown,
      `${baseName}${numberingFilenameSuffix}.md`,
      'text/markdown;charset=utf-8'
    );
    onDownloadSuccess?.();
  };

  const handleDownloadText = () => {
    const baseName = (result.fileName || result.title || 'document').replace(/\.[^/.]+$/, '');
    downloadTextFile(
      effectivePlainText,
      `${baseName}${numberingFilenameSuffix}.txt`,
      'text/plain;charset=utf-8'
    );
    onDownloadSuccess?.();
  };

  const handleSaveEdit = () => {
    const editedMarkdown = restoreDiagramBlocks(editedDraft, editDiagramVaultRef.current);
    onUpdateResult({
      ...result,
      markdown: editedMarkdown,
      plainText: markdownToPlainTextClean(editedMarkdown),
    });
    setIsEditing(false);
  };

  return (
    <div className="w-full max-w-5xl mx-auto space-y-4">
      {onBackToBatch && batchCount > 0 && (
        <div className="flex items-center justify-between gap-3 px-1 text-xs text-[#7C7569] dark:text-[#968F83]">
          <p className="truncate tabular-nums">
            <span className="font-mono text-[#4C4740] dark:text-[#C5BEB3]">{result.fileName}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>قائمة المعالجة تحتوي على {batchCount} ملفات</span>
          </p>
          <button
            id="btn-return-to-batch"
            type="button"
            onClick={onBackToBatch}
            className="font-semibold text-[#1B4D3E] dark:text-[#56A88B] hover:underline shrink-0 cursor-pointer"
          >
            العودة للقائمة
          </button>
        </div>
      )}

      {downloadError && (
        <div className="p-3 rounded-xl bg-[#FAEEEB] dark:bg-[#2B1714] border border-[#E5B8AE] dark:border-[#5C2921] text-[#9F2B1D] dark:text-[#E68A7C] text-xs font-medium flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{downloadError}</span>
        </div>
      )}

      {/* Calm Editorial Toolbar */}
      <div className="bg-white dark:bg-[#181715] border border-[#E5E0D8]/90 dark:border-[#2A2825] rounded-xl p-5 space-y-4 transition-colors">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-3.5 border-b border-[#EFECE5] dark:border-[#2A2825]">
          <div className="min-w-0 flex-1 space-y-1">
            <h2
              className="text-base sm:text-lg font-bold text-[#171614] dark:text-[#F2EFE9] truncate tracking-tight"
              title={result.title || result.fileName}
            >
              {result.title || result.fileName}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#7C7569] dark:text-[#968F83] tabular-nums">
              <span className="font-medium text-[#1B4D3E] dark:text-[#56A88B]">جاهز ومُدقق</span>
              <span aria-hidden="true">·</span>
              <span>{result.totalPages || 1} صفحة</span>
              <span aria-hidden="true">·</span>
              <span>تطابق الكلمات {effectiveMicroscopicAudit.summary.wordFidelityRatio}%</span>
              <span aria-hidden="true">·</span>
              <span>الرسم العثماني {effectiveMicroscopicAudit.summary.quranicUthmaniCompliance}%</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  effectiveMicroscopicAudit.summary.missingParagraphsCount === 0
                    ? ''
                    : 'text-[#7A541C] dark:text-[#E8C98A] font-semibold'
                }
              >
                السواقط {effectiveMicroscopicAudit.summary.missingParagraphsCount}
              </span>
              {detectedDiagramsCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{detectedDiagramsCount} رسماً توضيحياً</span>
                </>
              )}
            </div>
          </div>

          {hasEditorialReports && (
            <button
              type="button"
              onClick={() => setShowEditorialDrawer((prev) => !prev)}
              className="text-xs font-medium text-[#5E584F] dark:text-[#C5BEB3] hover:text-[#171614] dark:hover:text-[#F2EFE9] inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <span>التدقيق التحريري</span>
              {showEditorialDrawer ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>

        {/* Export Controls & View Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              id="btn-download-docx-hero"
              type="button"
              onClick={handleDownloadDocx}
              disabled={isGeneratingDocx}
              className="w-full sm:w-auto px-4 py-2 bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isGeneratingDocx ? 'جاري تجهيز وورد...' : 'تنزيل وورد (.docx)'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExportIdml()}
              disabled={isExportingIdml || isGeneratingDocx}
              className="w-full sm:w-auto px-3.5 py-2 border border-[#1B4D3E]/35 dark:border-[#56A88B]/40 bg-[#1B4D3E]/8 dark:bg-[#56A88B]/12 hover:bg-[#1B4D3E]/15 dark:hover:bg-[#56A88B]/20 text-[#1B4D3E] dark:text-[#56A88B] text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {isExportingIdml ? 'جاري التصدير...' : 'تصدير IDML'}
            </button>

            {onOpenStylesStudio && (
              <button
                id="btn-open-styles-studio-hero"
                type="button"
                onClick={onOpenStylesStudio}
                className="w-full sm:w-auto px-3.5 py-2 border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] text-[#171614] dark:text-[#F2EFE9] text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                تجهيز ستايلات Word / InDesign
              </button>
            )}

            <button
              id="btn-download-md-hero"
              type="button"
              onClick={handleDownloadMarkdown}
              className="px-3 py-2 border border-[#E5E0D8] dark:border-[#2E2C28] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#4C4740] dark:text-[#E5E0D8] text-xs font-medium rounded-lg transition-colors cursor-pointer"
            >
              Markdown
            </button>

            <button
              id="btn-download-txt-hero"
              type="button"
              onClick={handleDownloadText}
              className="px-3 py-2 border border-[#E5E0D8] dark:border-[#2E2C28] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#4C4740] dark:text-[#E5E0D8] text-xs font-medium rounded-lg transition-colors cursor-pointer"
            >
              نص (.txt)
            </button>

            <button
              id="btn-copy-clipboard-hero"
              type="button"
              onClick={handleCopy}
              className="px-3 py-2 border border-[#E5E0D8] dark:border-[#2E2C28] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#4C4740] dark:text-[#E5E0D8] text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#1B4D3E] dark:text-[#56A88B]" />
                  <span className="text-[#1B4D3E] dark:text-[#56A88B] font-semibold">تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#968F83]" />
                  <span>نسخ</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-semibold text-[#7C7569] dark:text-[#968F83] whitespace-nowrap">
              الترقيم:
            </span>
            <CustomSelect
              value={numberingChoice}
              onChange={(val) =>
                setNumberingChoice(val as 'preserve_source' | 'custom_blueprint' | 'strip_all')
              }
              options={numberingModeOptions}
              ariaLabel="وضع الترقيم عند التصدير"
              className="w-48"
            />

            <span className="text-[11px] font-semibold text-[#7C7569] dark:text-[#968F83] whitespace-nowrap">
              خط الوورد:
            </span>
            <CustomSelect
              value={fontProfile}
              onChange={(val) => setFontProfile(val as FontProfileId)}
              options={fontProfileOptions}
              ariaLabel="اختيار خط ملف الوورد"
              className="w-52"
            />

            <SharedStylePresetPicker
              savedPresets={savedPresets}
              value={selectedStylePreset}
              onChange={setSelectedStylePreset}
              label="قالب IDML"
            />

            {onOpenNumberingStudio && (
              <button
                type="button"
                onClick={onOpenNumberingStudio}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#4C4740] dark:text-[#E5E0D8] cursor-pointer whitespace-nowrap"
                title="مطابقة أو إزالة أو توحيد الترقيم في أداة ضبط الترقيم"
              >
                ضبط الترقيم
              </button>
            )}

            <button
              type="button"
              onClick={() => setCustomDirection(isRtl ? 'ltr' : 'rtl')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#4C4740] dark:text-[#E5E0D8] cursor-pointer"
              title="تبديل اتجاه العرض"
            >
              {isRtl ? 'RTL' : 'LTR'}
            </button>
          </div>
        </div>

        {/* Single Consolidated Collapsible Editorial Quality Drawer */}
        {showEditorialDrawer && hasEditorialReports && (
          <div className="pt-4 border-t border-[#EFECE5] dark:border-[#2A2825] space-y-4">
            {result.grammarSyntaxReport?.hasCriticalTruncation && (
              <div className="p-3.5 rounded-lg bg-[#F7F1E3] dark:bg-[#2A2315] border border-[#DFC99B] dark:border-[#5C4A22] space-y-1">
                <p className="text-xs font-bold text-[#4D340F] dark:text-[#E8C98A]">
                  تنبيه التحليل النحوي: رصد انقطاع تركيبي محتمل
                </p>
                <p className="text-xs text-[#7A541C] dark:text-[#E8C98A]/90 leading-relaxed">
                  {result.grammarSyntaxReport.criticalTruncationAlert ||
                    'تم رصد جمل عربية مفتوحة البتر لم تكتمل نحوياً وسياقياً.'}
                </p>
              </div>
            )}

            {result.quranicVerificationReport && (
              <div className="p-3.5 rounded-lg bg-[#FAF8F4]/80 dark:bg-[#0E121B] border border-[#E5E0D8]/80 dark:border-[#2A2825] flex items-baseline justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
                    {result.detectedLanguage === 'English' || !result.hasArabicText
                      ? 'التدقيق اللغوي والتيبوغرافي'
                      : 'التحقق القرآني بالرسم العثماني'}
                  </p>
                  <p className="text-xs text-[#5E584F] dark:text-[#968F83] leading-relaxed">
                    {result.quranicVerificationReport.overallVerificationVerdict}
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#1B4D3E] dark:text-[#56A88B] shrink-0 tabular-nums">
                  دقة {result.quranicVerificationReport.accuracyRate}%
                </span>
              </div>
            )}

            {result.strictQAReport && <StrictQAGatesCard report={result.strictQAReport} />}

            {result.layoutIntegrityReport && (
              <LayoutIntegrityEngine report={result.layoutIntegrityReport} />
            )}
          </div>
        )}
      </div>

      {/* Main Document Reading Surface */}
      <div className="bg-white dark:bg-[#181715] border border-[#E5E0D8]/90 dark:border-[#2A2825] rounded-xl transition-colors">
        <div className="px-5 sm:px-8 border-b border-[#EFECE5] dark:border-[#2A2825] flex items-center justify-between gap-4">
          <div className="flex items-center gap-5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className={`py-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'preview'
                  ? 'border-[#171614] dark:border-[#EFECE5] text-[#171614] dark:text-[#F2EFE9] font-semibold'
                  : 'border-transparent text-[#7C7569] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
              }`}
            >
              منسق
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('text')}
              className={`py-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'text'
                  ? 'border-[#171614] dark:border-[#EFECE5] text-[#171614] dark:text-[#F2EFE9] font-semibold'
                  : 'border-transparent text-[#7C7569] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
              }`}
            >
              نص خام
            </button>
            <button
              type="button"
              id="btn-tab-microscopic-audit"
              onClick={() => setActiveTab('audit')}
              className={`py-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'audit'
                  ? 'border-[#171614] dark:border-[#EFECE5] text-[#171614] dark:text-[#F2EFE9] font-semibold'
                  : 'border-transparent text-[#7C7569] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
              }`}
            >
              التدقيق المجهري
            </button>
            <button
              type="button"
              id="btn-tab-smart-correction"
              onClick={() => setActiveTab('smart_correction')}
              className={`py-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'smart_correction'
                  ? 'border-[#171614] dark:border-[#EFECE5] text-[#171614] dark:text-[#F2EFE9] font-semibold'
                  : 'border-transparent text-[#7C7569] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
              }`}
            >
              المعالجة الموضعية
            </button>
          </div>

          {activeTab === 'preview' && (
            <div className="flex items-center gap-3">
              <button
                id="btn-toggle-confidence-heatmap"
                type="button"
                aria-pressed={isConfidenceHeatmapMode}
                onClick={() => {
                  setIsEditing(false);
                  setIsConfidenceHeatmapMode((prev) => !prev);
                }}
                className={`px-2.5 py-1 rounded-md border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  isConfidenceHeatmapMode
                    ? 'border-[#171614] dark:border-[#56A88B]/35 bg-[#171614] dark:bg-[#2E6F5A] text-white'
                    : 'border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] text-[#4C4740] dark:text-[#E5E0D8] hover:border-[#C8C1B6] dark:hover:border-[#1B4D3E]/25'
                }`}
              >
                خريطة الثقة
                {confidenceHeatmap.attentionBlocks.length > 0
                  ? ` (${confidenceHeatmap.attentionBlocks.length})`
                  : ''}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isEditing) {
                    setIsEditing(false);
                  } else {
                    enterEditMode();
                  }
                }}
                className="text-xs font-medium text-[#1B4D3E] dark:text-[#56A88B] hover:underline cursor-pointer whitespace-nowrap"
              >
                {isEditing ? 'إلغاء التعديل' : 'تعديل النص'}
              </button>
            </div>
          )}
        </div>

        <div className="p-5 sm:p-8 min-h-[500px]">
          {activeTab === 'smart_correction' ? (
            <SmartCorrectionPanel
              markdown={result.markdown}
              isRtl={isRtl}
              initialSelection={correctionHandoff}
              onApplyMarkdown={(nextMarkdown, nextPlainText) => {
                onUpdateResult({
                  ...result,
                  markdown: nextMarkdown,
                  plainText: nextPlainText,
                });
              }}
            />
          ) : activeTab === 'audit' ? (
            <EmbeddedMicroscopicAuditPanel
              result={result}
              onApplyMarkdownUpdate={({
                markdown,
                plainText,
                microscopicAuditReport,
                textCleanerReport,
              }) => {
                onUpdateResult({
                  ...result,
                  markdown,
                  plainText,
                  microscopicAuditReport,
                  textCleanerReport: textCleanerReport || result.textCleanerReport,
                });
              }}
            />
          ) : activeTab === 'preview' ? (
            isEditing ? (
              <div className="flex flex-col space-y-3">
                <textarea
                  value={editedDraft}
                  onChange={(e) => setEditedDraft(e.target.value)}
                  className="w-full h-96 p-4 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#111110] font-mono-code text-xs text-[#2E2B27] dark:text-[#E5E0D8] focus:ring-2 focus:ring-[#1B4D3E]/35 outline-none resize-y"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="px-3 py-1.5 text-xs text-[#5E584F] dark:text-[#C5BEB3] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] rounded-lg cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="px-4 py-1.5 text-xs font-semibold text-white bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] rounded-lg cursor-pointer"
                  >
                    حفظ التعديلات
                  </button>
                </div>
              </div>
            ) : isConfidenceHeatmapMode ? (
              <ConfidenceHeatmapView
                heatmap={confidenceHeatmap}
                isRtl={isRtl}
                onFocusBlockInCorrection={handleFocusHeatmapBlockInCorrection}
              />
            ) : (
              <div
                dir={isRtl ? 'rtl' : 'ltr'}
                className={`prose-custom max-w-none text-[#2E2B27] dark:text-[#E5E0D8] text-sm sm:text-base leading-relaxed space-y-4 ${
                  isRtl ? 'font-arabic text-right' : 'text-left'
                }`}
              >
                {renderedPages.map((pageMarkdown, index) => (
                  <ErrorBoundary key={index} variant="inline">
                    <div
                      className={
                        index < renderedPages.length - 1
                          ? 'mb-8 pb-7 border-b border-dashed border-[#E5E0D8] dark:border-[#2E2C28] relative'
                          : 'relative'
                      }
                    >
                      {renderedPages.length > 1 && (
                        <div className="flex items-center justify-between text-[11px] text-[#968F83] dark:text-[#7C7569] font-medium mb-4 select-none pb-2 border-b border-[#EFECE5] dark:border-[#2A2825] tabular-nums">
                          <span>الصفحة {index + 1}</span>
                          <span>
                            {index + 1} / {renderedPages.length}
                          </span>
                        </div>
                      )}
                      <EditorialMarkdownRenderer markdown={pageMarkdown} isRtl={isRtl} />
                    </div>
                  </ErrorBoundary>
                ))}
              </div>
            )
          ) : (
            <textarea
              readOnly
              dir={isRtl ? 'rtl' : 'ltr'}
              value={effectivePlainText}
              className={`w-full h-96 p-4 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#111110] text-[#2E2B27] dark:text-[#E5E0D8] text-xs sm:text-sm leading-relaxed outline-none resize-y ${
                isRtl ? 'font-arabic text-right' : 'text-left'
              }`}
            />
          )}
        </div>
      </div>
    </div>
  );
};
