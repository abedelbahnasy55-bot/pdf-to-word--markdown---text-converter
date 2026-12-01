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

interface OutputViewerProps {
  result: ConversionResult;
  onUpdateResult: (updatedResult: ConversionResult) => void;
  onDownloadSuccess?: () => void;
  onBackToBatch?: () => void;
  onOpenNumberingStudio?: () => void;
  batchCount?: number;
}

function sanitizeArabicMath(content: string): string {
  if (!content) return '';

  return content.replace(/(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$)/g, (mathBlock) => {
    const isSingleDollar = mathBlock.startsWith('$') && !mathBlock.startsWith('$$');
    if (isSingleDollar) {
      const inner = mathBlock.slice(1, -1).trim();
      const hasMathOperators =
        /[\^_\\]|[\+\*\/\=<>±×÷≤≥≠≈∑∫√]|\\(?:frac|sqrt|times|pm|approx|le|ge|neq|sum|int|sin|cos|tan|pi|alpha|beta|theta|gamma|delta|sigma|infty|parallel)/.test(
          inner
        );
      if (!hasMathOperators) {
        return inner;
      }
    }

    const textPlaceholders: string[] = [];
    let processed = mathBlock.replace(/\\text\{([^\}]+)\}/g, (_, inner) => {
      const idx = textPlaceholders.length;
      textPlaceholders.push(inner);
      return `__TXT_HOLD_${idx}__`;
    });

    processed = processed.replace(/([أ-يآإئؤء،ـة]+(?:\s+[أ-يآإئؤء،ـة]+)*)/g, '\\text{$1}');
    processed = processed.replace(/\/\//g, '\\parallel ');

    processed = processed.replace(/__TXT_HOLD_(\d+)__/g, (_, idx) => {
      return `\\text{${textPlaceholders[Number(idx)]}}`;
    });

    return processed;
  });
}

export const OutputViewer: React.FC<OutputViewerProps> = ({
  result,
  onUpdateResult,
  onDownloadSuccess,
  onBackToBatch,
  onOpenNumberingStudio,
  batchCount = 0,
}) => {
  const [activeTab, setActiveTab] = useState<'preview' | 'text' | 'audit' | 'smart_correction'>('preview');
  const [isCopied, setIsCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editedMarkdown, setEditedMarkdown] = useState(result.markdown);
  const [isGeneratingDocx, setIsGeneratingDocx] = useState(false);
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

  useEffect(() => {
    setEditedMarkdown(result.markdown);
  }, [result.markdown]);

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

  const effectiveMicroscopicAudit = useMemo(() => {
    return (
      result.microscopicAuditReport ||
      runMicroscopicAudit(result.sourceExtractText || result.plainText || '', result.markdown || '')
    );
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
        <div className="flex items-center justify-between gap-3 px-1 text-xs text-slate-500 dark:text-slate-400">
          <p className="truncate tabular-nums">
            <span className="font-mono text-slate-700 dark:text-slate-300">{result.fileName}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>قائمة المعالجة تحتوي على {batchCount} ملفات</span>
          </p>
          <button
            id="btn-return-to-batch"
            type="button"
            onClick={onBackToBatch}
            className="font-semibold text-blue-700 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
          >
            العودة للقائمة
          </button>
        </div>
      )}

      {downloadError && (
        <div className="p-3 rounded-xl bg-red-50/80 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-xs font-medium flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{downloadError}</span>
        </div>
      )}

      {/* Calm Editorial Toolbar */}
      <div className="bg-white dark:bg-[#111520] border border-slate-200/90 dark:border-[#1E2433] rounded-xl p-5 space-y-4 transition-colors">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-3.5 border-b border-slate-100 dark:border-[#1E2433]">
          <div className="min-w-0 flex-1 space-y-1">
            <h2
              className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate tracking-tight"
              title={result.title || result.fileName}
            >
              {result.title || result.fileName}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="font-medium text-emerald-700 dark:text-emerald-400">جاهز ومُدقق</span>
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
                    : 'text-amber-700 dark:text-amber-400 font-semibold'
                }
              >
                السواقط {effectiveMicroscopicAudit.summary.missingParagraphsCount}
              </span>
            </div>
          </div>

          {hasEditorialReports && (
            <button
              type="button"
              onClick={() => setShowEditorialDrawer((prev) => !prev)}
              className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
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
              className="w-full sm:w-auto px-4 py-2 bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isGeneratingDocx ? 'جاري تجهيز وورد...' : 'تنزيل وورد (.docx)'}</span>
            </button>

            <button
              id="btn-download-md-hero"
              type="button"
              onClick={handleDownloadMarkdown}
              className="px-3 py-2 border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors cursor-pointer"
            >
              Markdown
            </button>

            <button
              id="btn-download-txt-hero"
              type="button"
              onClick={handleDownloadText}
              className="px-3 py-2 border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors cursor-pointer"
            >
              نص (.txt)
            </button>

            <button
              id="btn-copy-clipboard-hero"
              type="button"
              onClick={handleCopy}
              className="px-3 py-2 border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-700 dark:text-emerald-300 font-semibold">تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  <span>نسخ</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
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

            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
              خط الوورد:
            </span>
            <CustomSelect
              value={fontProfile}
              onChange={(val) => setFontProfile(val as FontProfileId)}
              options={fontProfileOptions}
              ariaLabel="اختيار خط ملف الوورد"
              className="w-52"
            />

            {onOpenNumberingStudio && (
              <button
                type="button"
                onClick={onOpenNumberingStudio}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                title="مطابقة أو إزالة أو توحيد الترقيم في أداة ضبط الترقيم"
              >
                ضبط الترقيم
              </button>
            )}

            <button
              type="button"
              onClick={() => setCustomDirection(isRtl ? 'ltr' : 'rtl')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-700 dark:text-slate-200 cursor-pointer"
              title="تبديل اتجاه العرض"
            >
              {isRtl ? 'RTL' : 'LTR'}
            </button>
          </div>
        </div>

        {/* Single Consolidated Collapsible Editorial Quality Drawer */}
        {showEditorialDrawer && hasEditorialReports && (
          <div className="pt-4 border-t border-slate-100 dark:border-[#1E2433] space-y-4">
            {result.grammarSyntaxReport?.hasCriticalTruncation && (
              <div className="p-3.5 rounded-lg bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-1">
                <p className="text-xs font-bold text-amber-950 dark:text-amber-200">
                  تنبيه التحليل النحوي: رصد انقطاع تركيبي محتمل
                </p>
                <p className="text-xs text-amber-900 dark:text-amber-200/90 leading-relaxed">
                  {result.grammarSyntaxReport.criticalTruncationAlert ||
                    'تم رصد جمل عربية مفتوحة البتر لم تكتمل نحوياً وسياقياً.'}
                </p>
              </div>
            )}

            {result.quranicVerificationReport && (
              <div className="p-3.5 rounded-lg bg-slate-50/80 dark:bg-[#0E121B] border border-slate-200/80 dark:border-[#1E2433] flex items-baseline justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {result.detectedLanguage === 'English' || !result.hasArabicText
                      ? 'التدقيق اللغوي والتيبوغرافي'
                      : 'التحقق القرآني بالرسم العثماني'}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {result.quranicVerificationReport.overallVerificationVerdict}
                  </p>
                </div>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0 tabular-nums">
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
      <div className="bg-white dark:bg-[#111520] border border-slate-200/90 dark:border-[#1E2433] rounded-xl transition-colors">
        <div className="px-5 sm:px-8 border-b border-slate-100 dark:border-[#1E2433] flex items-center justify-between gap-4">
          <div className="flex items-center gap-5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className={`py-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'preview'
                  ? 'border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100 font-semibold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              منسق
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('text')}
              className={`py-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'text'
                  ? 'border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100 font-semibold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
                  ? 'border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100 font-semibold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
                  ? 'border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100 font-semibold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
                    ? 'border-slate-900 dark:border-blue-500 bg-slate-900 dark:bg-blue-600 text-white'
                    : 'border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-blue-400'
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
                  setIsConfidenceHeatmapMode(false);
                  setIsEditing(!isEditing);
                }}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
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
                  value={editedMarkdown}
                  onChange={(e) => setEditedMarkdown(e.target.value)}
                  className="w-full h-96 p-4 rounded-lg border border-slate-200 dark:border-[#262E40] bg-[#FBFBF9] dark:bg-[#0B0D12] font-mono-code text-xs text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 outline-none resize-y"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#191F2E] rounded-lg cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 rounded-lg cursor-pointer"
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
                className={`prose-custom max-w-none text-slate-800 dark:text-slate-200 text-sm sm:text-base leading-relaxed space-y-4 ${
                  isRtl ? 'font-arabic text-right' : 'text-left'
                }`}
              >
                {renderedMarkdown
                  .split(/(?:\r?\n)*\s*---PAGE_BREAK---\s*(?:\r?\n)*/)
                  .map((pageMarkdown, index, arr) => (
                    <ErrorBoundary key={index} variant="inline">
                      <div
                        className={
                          index < arr.length - 1
                            ? 'mb-8 pb-7 border-b border-dashed border-slate-200 dark:border-[#262E40] relative'
                            : 'relative'
                        }
                      >
                        {arr.length > 1 && (
                          <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 font-medium mb-4 select-none pb-2 border-b border-slate-100 dark:border-[#1E2433] tabular-nums">
                            <span>الصفحة {index + 1}</span>
                            <span>
                              {index + 1} / {arr.length}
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
              className={`w-full h-96 p-4 rounded-lg border border-slate-200 dark:border-[#262E40] bg-[#FBFBF9] dark:bg-[#0B0D12] text-slate-800 dark:text-slate-200 text-xs sm:text-sm leading-relaxed outline-none resize-y ${
                isRtl ? 'font-arabic text-right' : 'text-left'
              }`}
            />
          )}
        </div>
      </div>
    </div>
  );
};
