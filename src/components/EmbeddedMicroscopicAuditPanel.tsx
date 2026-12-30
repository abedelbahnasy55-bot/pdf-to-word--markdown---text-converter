import React, { useMemo, useState, useEffect } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  Layers,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { ConversionResult } from '../types';
import {
  runMicroscopicAudit,
  MicroscopicAuditResult,
} from '../utils/microscopicAuditEngine';
import {
  TextCleanerEngine,
  CleanerRuleItem,
  CleanerAuditReport,
} from '../../shared/textCleanerEngine';
import { TextProcessor } from '../../shared/textProcessor';
import { StrictQAGatesEngine } from '../utils/strictQAGatesEngine';
import { toStandardArabic } from '../../shared/arabicText';
import {
  polishBilingualBoundariesCore,
  markdownToPlainTextCore,
} from '../../shared/arabicPipelineCore';
import { CustomSelect } from './ui';

interface EmbeddedMicroscopicAuditPanelProps {
  result: ConversionResult;
  onApplyMarkdownUpdate: (payload: {
    markdown: string;
    plainText: string;
    microscopicAuditReport: MicroscopicAuditResult;
    textCleanerReport?: CleanerAuditReport;
  }) => void;
}

function tokenizeWords(text: string): string[] {
  if (!text) return [];
  return text.split(/\s+/).filter((w) => w.length > 0);
}

function stripMarkdownToPlain(md: string): string {
  return markdownToPlainTextCore(md);
}

type CleanerCategory = 'table_header' | 'margin_noise' | 'fiqh_typo' | 'spelling' | 'custom';

const CATEGORY_OPTIONS: Array<{ value: CleanerCategory; label: string }> = [
  { value: 'fiqh_typo', label: 'مصطلح / خطأ لغوي' },
  { value: 'table_header', label: 'فواصل جداول' },
  { value: 'margin_noise', label: 'شوائب هوامش' },
  { value: 'spelling', label: 'إملاء عام' },
  { value: 'custom', label: 'مخصص' },
];

export const EmbeddedMicroscopicAuditPanel: React.FC<EmbeddedMicroscopicAuditPanelProps> = ({
  result,
  onApplyMarkdownUpdate,
}) => {
  const [sourceText, setSourceText] = useState(
    result.sourceExtractText || result.plainText || ''
  );
  const [targetMarkdown, setTargetMarkdown] = useState(result.markdown || '');
  const [activeSubTab, setActiveSubTab] = useState<'diff' | 'quran' | 'fiqh' | 'omissions'>('diff');
  const [copiedTarget, setCopiedTarget] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const [cleanerEngine] = useState(() => new TextCleanerEngine());
  const [cleanerRules, setCleanerRules] = useState<CleanerRuleItem[]>(() =>
    cleanerEngine.getRules()
  );
  const [isCleanerModalOpen, setIsCleanerModalOpen] = useState(false);
  const [lastCleanerReport, setLastCleanerReport] = useState<CleanerAuditReport | null>(
    result.textCleanerReport || null
  );
  const [ruleSearchQuery, setRuleSearchQuery] = useState('');

  const [newPattern, setNewPattern] = useState('');
  const [newReplacement, setNewReplacement] = useState('');
  const [newCategory, setNewCategory] = useState<CleanerCategory>('fiqh_typo');
  const [newSubject, setNewSubject] = useState('عام');
  const [newDescription, setNewDescription] = useState('');

  useEffect(() => {
    setSourceText(result.sourceExtractText || result.plainText || '');
    setTargetMarkdown(result.markdown || '');
    setLastCleanerReport(result.textCleanerReport || null);
  }, [result.fileName, result.markdown, result.sourceExtractText]);

  useEffect(() => {
    if (!isCleanerModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCleanerModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCleanerModalOpen]);

  const auditResult: MicroscopicAuditResult = useMemo(() => {
    if (
      result.microscopicAuditReport &&
      targetMarkdown === result.markdown &&
      sourceText === (result.sourceExtractText || result.plainText || '')
    ) {
      return result.microscopicAuditReport;
    }
    return runMicroscopicAudit(sourceText, targetMarkdown);
  }, [
    sourceText,
    targetMarkdown,
    result.markdown,
    result.sourceExtractText,
    result.plainText,
    result.microscopicAuditReport,
  ]);

  const { summary, quranicReport, fiqhTermsReport, missingSegments } = auditResult;

  const commitTextUpdate = (nextMarkdown: string, cleanerReport?: CleanerAuditReport) => {
    const qaResult = StrictQAGatesEngine.auditAndRepair(
      polishBilingualBoundariesCore(TextProcessor.process(toStandardArabic(nextMarkdown))),
      result.fileName || 'document'
    );
    const finalMd = qaResult.repairedText;
    const nextAudit = runMicroscopicAudit(sourceText, finalMd);
    setTargetMarkdown(finalMd);
    onApplyMarkdownUpdate({
      markdown: finalMd,
      plainText: stripMarkdownToPlain(finalMd),
      microscopicAuditReport: nextAudit,
      textCleanerReport: cleanerReport || lastCleanerReport || undefined,
    });
  };

  const handleRunTextCleanerOnDocument = () => {
    const report = cleanerEngine.cleanText(targetMarkdown);
    setLastCleanerReport(report);
    const freshAudit = runMicroscopicAudit(sourceText, report.cleanedText);
    commitTextUpdate(freshAudit.autoHealedMarkdown || report.cleanedText, report);
  };

  const handleApplyManualEdits = () => {
    const freshAudit = runMicroscopicAudit(sourceText, targetMarkdown);
    commitTextUpdate(freshAudit.autoHealedMarkdown || targetMarkdown);
  };

  const handleToggleRule = (id: string) => {
    cleanerEngine.toggleRule(id);
    setCleanerRules(cleanerEngine.getRules());
  };

  const handleRemoveRule = (id: string) => {
    cleanerEngine.removeRule(id);
    setCleanerRules(cleanerEngine.getRules());
  };

  const handleResetRules = () => {
    const reset = cleanerEngine.resetToDefault();
    setCleanerRules(reset);
  };

  const handleAddCustomRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPattern.trim()) return;
    cleanerEngine.addRule({
      patternStr: newPattern.trim(),
      flags: 'g',
      replacement: newReplacement,
      category: newCategory,
      subject: newSubject || 'عام',
      description: newDescription || `تصحيح تلقائي لـ ${newPattern}`,
      enabled: true,
    });
    setCleanerRules(cleanerEngine.getRules());
    setNewPattern('');
    setNewReplacement('');
    setNewDescription('');
  };

  const handleCopyTarget = async () => {
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(targetMarkdown);
      setCopiedTarget(true);
      setTimeout(() => setCopiedTarget(false), 2000);
    } catch {
      setCopyError(true);
    }
  };

  const isHealthyFidelity = summary.wordFidelityRatio >= 93 && summary.missingParagraphsCount === 0;

  return (
    <div className="space-y-5" dir="rtl">
      <div className="border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl bg-[#FAF8F4]/60 dark:bg-[#11141C] p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#7C7569] dark:text-[#968F83]">
              <span>{summary.overallVerdict}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {summary.targetWords} من {summary.sourceWords} كلمة
              </span>
              {lastCleanerReport && lastCleanerReport.totalReplacements > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#1B4D3E] dark:text-[#56A88B] font-semibold tabular-nums">
                    {lastCleanerReport.totalReplacements} إصلاح قاموس تلقائي
                  </span>
                </>
              )}
            </div>
            <h4 className="text-sm sm:text-base font-bold text-[#171614] dark:text-[#F2EFE9] mt-1">
              نتائج التدقيق المجهري التلقائي ومطابقة الأصل
            </h4>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              id="btn-rerun-microscopic-cleaner"
              onClick={handleRunTextCleanerOnDocument}
              className="px-3.5 py-2 text-xs font-bold text-white bg-[#1B4D3E] hover:bg-[#153D31] rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              title="إعادة تشغيل التنظيف الآلي وتوثيق الآيات بالرسم العثماني على المستند"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>إعادة التنظيف والتدقيق</span>
            </button>

            <button
              type="button"
              id="btn-manage-cleaner-dictionary"
              onClick={() => setIsCleanerModalOpen(true)}
              className="px-3.5 py-2 text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8] bg-white dark:bg-[#171B26] hover:bg-[#EFECE5] dark:hover:bg-[#2A2825] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              title="إضافة أو تخصيص قواعد القاموس المرجعي"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#5E584F] dark:text-[#968F83]" />
              <span>قواعد القاموس ({cleanerRules.filter((r) => r.enabled).length})</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[#E5E0D8] dark:divide-[#2A2825] border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#141720] rounded-lg overflow-hidden">
          <div className="p-3">
            <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">نسبة تطابق الكلمات</div>
            <div className="text-lg font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums mt-0.5 flex items-center gap-1.5">
              <span>{summary.wordFidelityRatio}%</span>
              {isHealthyFidelity ? (
                <CheckCircle2 className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B] shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[#7A541C] dark:text-[#E8C98A] shrink-0" />
              )}
            </div>
          </div>

          <div className="p-3">
            <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">الآيات بالرسم العثماني</div>
            <div className="text-lg font-bold text-[#1B4D3E] dark:text-[#56A88B] tabular-nums mt-0.5">
              {summary.quranicUthmaniCompliance}%
              <span className="text-xs font-normal text-[#7C7569] dark:text-[#968F83] mr-1.5">
                ({summary.quranicVersesCount} آية)
              </span>
            </div>
          </div>

          <div className="p-3">
            <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">مصطلحات موثقة</div>
            <div className="text-lg font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums mt-0.5">
              {fiqhTermsReport.length}
            </div>
          </div>

          <div className="p-3">
            <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">الأسئلة المرقمة المحفوظة</div>
            <div className="text-lg font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums mt-0.5">
              {summary.questionsPreservedInTarget} /{' '}
              {summary.questionsDetectedInSource || summary.questionsPreservedInTarget}
            </div>
          </div>

          <div className="p-3">
            <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">السواقط النصية المرصودة</div>
            <div
              className={`text-lg font-bold tabular-nums mt-0.5 ${
                summary.missingParagraphsCount === 0
                  ? 'text-[#1B4D3E] dark:text-[#56A88B]'
                  : 'text-[#7A541C] dark:text-[#E8C98A]'
              }`}
            >
              {summary.missingParagraphsCount}
            </div>
          </div>
        </div>
      </div>

      {/* Sub-Tabs Bar */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#EFECE5] dark:bg-[#1C1B18] rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setActiveSubTab('diff')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
            activeSubTab === 'diff'
              ? 'bg-white dark:bg-[#141720] text-[#171614] dark:text-[#F2EFE9] shadow-2xs'
              : 'text-[#5E584F] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>المقارنة المتزامنة (Diff)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('quran')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
            activeSubTab === 'quran'
              ? 'bg-white dark:bg-[#141720] text-[#171614] dark:text-[#F2EFE9] shadow-2xs'
              : 'text-[#5E584F] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>سجل الآيات العثمانية ({quranicReport.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('fiqh')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
            activeSubTab === 'fiqh'
              ? 'bg-white dark:bg-[#141720] text-[#171614] dark:text-[#F2EFE9] shadow-2xs'
              : 'text-[#5E584F] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>المصطلحات ({fiqhTermsReport.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('omissions')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
            activeSubTab === 'omissions'
              ? 'bg-white dark:bg-[#141720] text-[#171614] dark:text-[#F2EFE9] shadow-2xs'
              : 'text-[#5E584F] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>كاشف السواقط ({missingSegments.length})</span>
        </button>
      </div>

      {activeSubTab === 'diff' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl p-4 bg-white dark:bg-[#141720] flex flex-col h-[460px]">
              <div className="flex items-center justify-between pb-2.5 border-b border-[#EFECE5] dark:border-[#2A2825]">
                <span className="text-xs font-bold text-[#2E2B27] dark:text-[#F2EFE9]">
                  المستخرج الخام من الملف الأصلي
                </span>
                <span className="text-xs text-[#7C7569] dark:text-[#968F83] tabular-nums">
                  {tokenizeWords(sourceText).length} كلمة
                </span>
              </div>
              <textarea
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                dir="rtl"
                className="w-full flex-1 mt-3 p-3 text-xs leading-relaxed text-[#2E2B27] dark:text-[#E5E0D8] bg-[#FAF8F4] dark:bg-[#0F1219] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-lg resize-none font-mono focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20"
              />
            </div>

            <div className="border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl p-4 bg-white dark:bg-[#141720] flex flex-col h-[460px]">
              <div className="flex items-center justify-between pb-2.5 border-b border-[#EFECE5] dark:border-[#2A2825]">
                <span className="text-xs font-bold text-[#2E2B27] dark:text-[#F2EFE9]">
                  النص المدقق الجاهز للتصدير (Word / Markdown)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyTarget}
                    className="px-2.5 py-1 text-xs text-[#5E584F] dark:text-[#C5BEB3] hover:text-[#171614] bg-[#EFECE5] dark:bg-[#1C1B18] hover:bg-[#E5E0D8] dark:hover:bg-[#2A2825] rounded-md transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    {copiedTarget ? (
                      <>
                        <Check className="w-3 h-3 text-[#1B4D3E] dark:text-[#56A88B]" />
                        <span>تم النسخ</span>
                      </>
                    ) : copyError ? (
                      <>
                        <AlertTriangle className="w-3 h-3 text-[#7A541C] dark:text-[#E8C98A]" />
                        <span>تعذر النسخ</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>نسخ</span>
                      </>
                    )}
                  </button>
                  <span className="text-xs text-[#7C7569] dark:text-[#968F83] tabular-nums">
                    {tokenizeWords(targetMarkdown).length} كلمة
                  </span>
                </div>
              </div>
              <textarea
                value={targetMarkdown}
                onChange={(e) => setTargetMarkdown(e.target.value)}
                dir="rtl"
                className="w-full flex-1 mt-3 p-3 text-xs leading-relaxed text-[#2E2B27] dark:text-[#E5E0D8] bg-[#FAF8F4] dark:bg-[#0F1219] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-lg resize-none font-mono focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/20"
              />
            </div>
          </div>

          {targetMarkdown !== result.markdown && (
            <div className="flex items-center justify-between p-3 rounded-xl border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 text-xs">
              <span className="text-[#1B4D3E] dark:text-[#56A88B] font-semibold">
                توجد تعديلات يدوية غير محفوظة في معاينة Word.
              </span>
              <button
                type="button"
                onClick={handleApplyManualEdits}
                className="px-4 py-1.5 bg-[#1B4D3E] hover:bg-[#153D31] text-white font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                اعتماد التعديلات للمستند وتحديث الوورد
              </button>
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'quran' && (
        <div className="border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl p-5 bg-white dark:bg-[#141720] space-y-3">
          {quranicReport.length === 0 ? (
            <div className="text-center py-10 text-xs text-[#7C7569] dark:text-[#968F83]">
              لم تُرصد آيات قرآنية من السور المفهرسة في هذا المستند.
            </div>
          ) : (
            quranicReport.map((item, idx) => (
              <div
                key={idx}
                className="p-4 rounded-lg border border-[#E5E0D8] dark:border-[#252B3B] bg-[#FAF8F4]/50 dark:bg-[#191E2A] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-[#5E584F] dark:text-[#968F83]">
                    <span className="font-bold text-[#171614] dark:text-[#F2EFE9]">
                      سورة {item.surahName} · آية {item.ayahNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#1B4D3E] dark:text-[#56A88B] font-semibold">
                      {item.hasOrnamentalBrackets ? 'موثقة بالأقواس ﴿ ﴾' : 'تحتاج تغليف أقواس'}
                    </span>
                  </div>
                  <div className="text-base font-bold text-[#171614] dark:text-[#F2EFE9] font-arabic leading-relaxed">
                    {item.targetSnippet}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeSubTab === 'fiqh' && (
        <div className="border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl p-5 bg-white dark:bg-[#141720]">
          {fiqhTermsReport.length === 0 ? (
            <div className="text-center py-10 text-xs text-[#7C7569] dark:text-[#968F83]">
              لا توجد مصطلحات فقهية متخصصة مرصودة في هذا المستند.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {fiqhTermsReport.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg border border-[#E5E0D8] dark:border-[#252B3B] bg-[#FAF8F4]/60 dark:bg-[#191E2A] flex items-center justify-between"
                >
                  <div>
                    <div className="font-bold text-[#171614] dark:text-[#F2EFE9] text-sm">
                      {item.term}
                    </div>
                    <div className="text-[11px] text-[#7C7569] dark:text-[#968F83] mt-0.5">
                      {item.category}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#4C4740] dark:text-[#C5BEB3] tabular-nums">
                    {item.status === 'omission_detected' ? 'سقط محتمل' : 'مطابق'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'omissions' && (
        <div className="border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl p-5 bg-white dark:bg-[#141720]">
          {missingSegments.length === 0 ? (
            <div className="p-6 text-center rounded-lg border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 bg-[#1B4D3E]/40 dark:bg-[#56A88B]/10">
              <CheckCircle2 className="w-8 h-8 text-[#1B4D3E] dark:text-[#56A88B] mx-auto mb-2" />
              <div className="font-bold text-[#171614] dark:text-[#F2EFE9] text-sm">
                تم التحقق: لا يوجد أي سقوط للفقرات أو المسائل
              </div>
              <p className="text-xs text-[#5E584F] dark:text-[#968F83] mt-1">
                كافة النصوص المستخرجة محفوظة في ملف Word المجهز للتنزيل.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {missingSegments.map((segment, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-lg border border-[#DFC99B] dark:border-[#5C4A22] bg-[#F7F1E3] dark:bg-[#2A2315] space-y-1"
                >
                  <div className="text-xs font-bold text-[#7A541C] dark:text-[#E8C98A]">
                    فقرة من الأصل تحتاج مراجعة ({idx + 1}):
                  </div>
                  <div className="text-xs text-[#2E2B27] dark:text-[#E5E0D8] font-mono leading-relaxed">
                    {segment}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {isCleanerModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#171614]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white dark:bg-[#141720] rounded-2xl border border-[#E5E0D8] dark:border-[#2A2825] shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-[#E5E0D8] dark:border-[#2A2825] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[#1B4D3E] dark:text-[#56A88B]" />
                <div>
                  <h3 className="font-bold text-base text-[#171614] dark:text-[#F2EFE9]">
                    إدارة قواعد القاموس المرجعي التلقائي
                  </h3>
                  <p className="text-xs text-[#7C7569] dark:text-[#968F83]">
                    تُطبق هذه القواعد تلقائياً داخل مسار التحويل مع كل ملف جديد.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="إغلاق نافذة إدارة قواعد القاموس"
                onClick={() => setIsCleanerModalOpen(false)}
                className="p-1.5 text-[#968F83] hover:text-[#4C4740] dark:hover:text-[#E5E0D8] rounded-lg hover:bg-[#EFECE5] dark:hover:bg-[#1C1B18] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-5">
              <form
                onSubmit={handleAddCustomRule}
                className="p-4 bg-[#FAF8F4] dark:bg-[#191E2A] border border-[#E5E0D8] dark:border-[#252B3B] rounded-xl space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9] flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
                    <span>إضافة قاعدة تصحيح جديدة للمحرك التلقائي</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#4C4740] dark:text-[#C5BEB3] mb-1">
                      النص الخاطئ / النمط
                    </label>
                    <input
                      type="text"
                      value={newPattern}
                      onChange={(e) => setNewPattern(e.target.value)}
                      placeholder="مثال: بأنًّا"
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-lg font-mono text-[#171614] dark:text-[#F2EFE9]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#4C4740] dark:text-[#C5BEB3] mb-1">
                      النص الصحيح البديل
                    </label>
                    <input
                      type="text"
                      value={newReplacement}
                      onChange={(e) => setNewReplacement(e.target.value)}
                      placeholder="مثال: باتًّا"
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-lg font-mono text-[#171614] dark:text-[#F2EFE9]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#4C4740] dark:text-[#C5BEB3] mb-1">
                      التصنيف
                    </label>
                    <CustomSelect
                      value={newCategory}
                      onChange={(val) => setNewCategory(val as CleanerCategory)}
                      options={CATEGORY_OPTIONS}
                      ariaLabel="تصنيف القاعدة"
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#4C4740] dark:text-[#C5BEB3] mb-1">
                      المادة
                    </label>
                    <input
                      type="text"
                      value={newSubject}
                      onChange={(e) => setNewSubject(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-lg text-[#171614] dark:text-[#F2EFE9]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#4C4740] dark:text-[#C5BEB3] mb-1">
                      الوصف
                    </label>
                    <input
                      type="text"
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      placeholder="سبب التصحيح"
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-lg text-[#171614] dark:text-[#F2EFE9]"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-[#1B4D3E] hover:bg-[#153D31] text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>حفظ في القاموس التلقائي</span>
                  </button>
                </div>
              </form>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums">
                    القواعد المفعلة ({cleanerRules.filter((r) => r.enabled).length} من{' '}
                    {cleanerRules.length})
                  </span>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#968F83] absolute right-2.5 top-2" />
                      <input
                        type="text"
                        value={ruleSearchQuery}
                        onChange={(e) => setRuleSearchQuery(e.target.value)}
                        placeholder="بحث في القواعد..."
                        className="pr-8 pl-3 py-1 text-xs bg-[#FAF8F4] dark:bg-[#191E2A] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-lg w-44 text-[#171614] dark:text-[#F2EFE9]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleResetRules}
                      className="px-2.5 py-1 text-xs font-semibold text-[#5E584F] dark:text-[#C5BEB3] hover:text-[#171614] bg-[#EFECE5] dark:bg-[#1C1B18] hover:bg-[#E5E0D8] rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>إعادة ضبط</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {cleanerRules
                    .filter(
                      (r) =>
                        !ruleSearchQuery ||
                        r.description.includes(ruleSearchQuery) ||
                        r.patternStr.includes(ruleSearchQuery) ||
                        r.subject.includes(ruleSearchQuery)
                    )
                    .map((rule) => (
                      <div
                        key={rule.id}
                        className={`p-3 rounded-lg border flex items-center justify-between gap-3 ${
                          rule.enabled
                            ? 'bg-white dark:bg-[#141720] border-[#E5E0D8] dark:border-[#252B3B]'
                            : 'bg-[#FAF8F4] dark:bg-[#11141C] border-[#E5E0D8] dark:border-[#2A2825] opacity-60'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={rule.enabled}
                            onChange={() => handleToggleRule(rule.id)}
                            className="mt-1 w-4 h-4 rounded text-[#1B4D3E] border-[#DDD7CD] cursor-pointer accent-[#1B4D3E]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap text-xs font-mono">
                              <span className="font-bold text-[#171614] dark:text-[#F2EFE9]">
                                {rule.patternStr}
                              </span>
                              <span className="text-[#968F83]" aria-hidden="true">←</span>
                              <span className="font-bold text-[#1B4D3E] dark:text-[#56A88B]">
                                {rule.replacement || '(إزالة)'}
                              </span>
                              <span className="text-[11px] font-sans text-[#7C7569] dark:text-[#968F83]">
                                · {rule.subject}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] mt-1 truncate">
                              {rule.description}
                            </p>
                          </div>
                        </div>

                        {rule.isCustom && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRule(rule.id)}
                            className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer shrink-0"
                            title="حذف القاعدة المخصصة"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-[#E5E0D8] dark:border-[#2A2825] flex items-center justify-end gap-2 bg-[#FAF8F4] dark:bg-[#11141C] rounded-b-2xl">
              <button
                type="button"
                onClick={() => setIsCleanerModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-[#4C4740] dark:text-[#C5BEB3] hover:bg-[#E5E0D8] dark:hover:bg-[#2A2825] bg-[#EFECE5] dark:bg-[#1C1B18] rounded-lg transition-colors cursor-pointer"
              >
                إغلاق
              </button>
              <button
                type="button"
                onClick={() => {
                  handleRunTextCleanerOnDocument();
                  setIsCleanerModalOpen(false);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-[#1B4D3E] hover:bg-[#153D31] rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>تطبيق الآن على المستند</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
