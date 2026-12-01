import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpLeft,
  Check,
  Columns2,
  Copy,
  Download,
  FileCode2,
  FileText,
  GitCompareArrows,
  List,
  Maximize2,
  Minimize2,
  Pencil,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ConversionResult } from '../../types';
import type { CompiledAnthologyResult } from '../../utils/smartCompilerEngine';
import type { FontProfileId } from '../../utils/docxExporter';
import type {
  CompilerOutputTab,
  DraftVersionSnapshot,
  StudioCanvasMode,
} from '../../model/compiler';
import {
  buildCompactDiffEntries,
  computeMarkdownLineDiff,
  countDocumentWords,
  type DocumentHeadingEntry,
  type EditableDocumentSection,
} from '../../utils/compilerStudioUtils';
import { FONT_PROFILE_OPTIONS, PROMPT_PRESETS } from '../../config/compilerOptions';
import { CustomSelect } from '../ui/CustomSelect';
import { EditorialMarkdownRenderer } from '../EditorialMarkdownRenderer';
import { EmbeddedMicroscopicAuditPanel } from '../EmbeddedMicroscopicAuditPanel';

interface CompilerArtifactCanvasProps {
  mobilePane: 'sources' | 'chat' | 'canvas';
  canvasMode: StudioCanvasMode;
  onToggleCanvasMode: () => void;
  selectedCorpusStats: {
    sourceCount: number;
    readyCount: number;
    totalPages: number;
    totalLessons: number;
    years: string[];
  };
  onRunPresetPrompt: (prompt: string) => void;
  onTriggerUpload: () => void;
  compiledAnthology: CompiledAnthologyResult | null;
  versions: DraftVersionSnapshot[];
  activeVersionIndex: number;
  previousVersionForDiff: DraftVersionSnapshot | null;
  onSelectVersion: (index: number) => void;
  renderedPages: string[];
  documentHeadings: DocumentHeadingEntry[];
  editableSections: EditableDocumentSection[];
  activeOutputTab: CompilerOutputTab;
  onChangeOutputTab: (tab: CompilerOutputTab) => void;
  manualMarkdown: string;
  onChangeManualMarkdown: (val: string) => void;
  fontProfile: FontProfileId;
  onChangeFontProfile: (val: FontProfileId) => void;
  isExportingDocx: boolean;
  isSavingToHistory: boolean;
  copiedOutput: boolean;
  onRenameAnthologyTitle: (newTitle: string) => void;
  onReorderSection: (fromIndex: number, toIndex: number) => void;
  onDeleteSection: (index: number) => void;
  onRenameSection: (index: number, newTitle: string) => void;
  onApplyManualEdit: () => void;
  onApplyAuditUpdate: (payload: {
    markdown: string;
    plainText: string;
    microscopicAuditReport: ConversionResult['microscopicAuditReport'];
    textCleanerReport: ConversionResult['textCleanerReport'];
  }) => void;
  onSaveToHistory: () => void;
  onOpenInFullViewer: (res: ConversionResult) => void;
  onCopyOutput: () => void;
  onExportPlainText: () => void;
  onExportMarkdown: () => void;
  onExportWord: () => void;
}

export const CompilerArtifactCanvas: React.FC<CompilerArtifactCanvasProps> = ({
  mobilePane,
  canvasMode,
  onToggleCanvasMode,
  selectedCorpusStats,
  onRunPresetPrompt,
  onTriggerUpload,
  compiledAnthology,
  versions,
  activeVersionIndex,
  previousVersionForDiff,
  onSelectVersion,
  renderedPages,
  documentHeadings,
  editableSections,
  activeOutputTab,
  onChangeOutputTab,
  manualMarkdown,
  onChangeManualMarkdown,
  fontProfile,
  onChangeFontProfile,
  isExportingDocx,
  isSavingToHistory,
  copiedOutput,
  onRenameAnthologyTitle,
  onReorderSection,
  onDeleteSection,
  onRenameSection,
  onApplyManualEdit,
  onApplyAuditUpdate,
  onSaveToHistory,
  onOpenInFullViewer,
  onCopyOutput,
  onExportPlainText,
  onExportMarkdown,
  onExportWord,
}) => {
  const [showOutlineRail, setShowOutlineRail] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [editingSectionIdx, setEditingSectionIdx] = useState<number | null>(null);
  const [sectionTitleDraft, setSectionTitleDraft] = useState('');

  // Split Markdown Editor helpers
  const [splitEditorPreview, setSplitEditorPreview] = useState(true);
  const [findTerm, setFindTerm] = useState('');
  const [replaceTerm, setReplaceTerm] = useState('');
  const [showFindReplace, setShowFindReplace] = useState(false);
  const editorTextareaRef = useRef<HTMLTextAreaElement>(null);

  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const wordCount = useMemo(
    () => countDocumentWords(compiledAnthology?.result.markdown || ''),
    [compiledAnthology?.result.markdown]
  );

  const diffSummary = useMemo(() => {
    if (!compiledAnthology || !previousVersionForDiff || versions.length < 2) return null;
    return computeMarkdownLineDiff(
      previousVersionForDiff.result.markdown || '',
      compiledAnthology.result.markdown || ''
    );
  }, [compiledAnthology, previousVersionForDiff, versions.length]);

  const compactDiffEntries = useMemo(
    () => (diffSummary ? buildCompactDiffEntries(diffSummary.lines, 2) : []),
    [diffSummary]
  );

  const hasUnsavedManualChanges = Boolean(
    compiledAnthology && manualMarkdown !== compiledAnthology.result.markdown
  );

  const jumpToPage = (pageIndex: number) => {
    onChangeOutputTab('preview');
    requestAnimationFrame(() => {
      pageRefs.current[pageIndex]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const insertFormatting = (before: string, after = '') => {
    const el = editorTextareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = manualMarkdown.slice(start, end);
    const updated =
      manualMarkdown.slice(0, start) + before + selected + after + manualMarkdown.slice(end);
    onChangeManualMarkdown(updated);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const handleReplaceAllInEditor = () => {
    if (!findTerm) return;
    const updated = manualMarkdown.split(findTerm).join(replaceTerm);
    onChangeManualMarkdown(updated);
  };

  const versionSelectOptions = useMemo(
    () =>
      versions.map((v, idx) => ({
        value: String(idx),
        label: `نسخة ${v.versionNumber} · ${v.label}`,
        description: `${v.wordCount.toLocaleString('en-US')} كلمة`,
      })),
    [versions]
  );

  // Interactive Editorial Blueprint Empty State
  if (!compiledAnthology) {
    return (
      <section
        aria-label="لوحة بدء التجميع والمعاينة"
        className={`${mobilePane === 'canvas' ? 'flex' : 'hidden'} lg:flex flex-1 lg:flex-[1.35] min-w-0 flex-col bg-[#FBFBF9] dark:bg-[#0B0D12] overflow-y-auto`}
      >
        <div className="max-w-3xl w-full mx-auto px-5 sm:px-8 py-8 sm:py-10 space-y-7 my-auto">
          {selectedCorpusStats.sourceCount === 0 ? (
            <div className="text-center space-y-4 py-8">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                منصة التحرير والتجميع الأكاديمي
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                أضف كتاباً أو مجموعة امتحانات (PDF أو Word أو صور) لبناء ملزمة أو بنك أسئلة منقّح، مع حفظ التكرارات المفيدة والتدقيق المجهري والقرآني.
              </p>
              <button
                type="button"
                onClick={onTriggerUpload}
                className="px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Upload className="w-4 h-4" />
                <span>رفع الكتب والمصادر الآن</span>
              </button>
            </div>
          ) : (
            <>
              {/* Selected Corpus Summary Strip */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                    جاهز لبناء التجميعة
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    اختر قالباً جاهزاً أو اكتب تعليماتك في المحادثة
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 dark:border-[#1E2433] rounded-xl bg-white dark:bg-[#111520] divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-slate-200 dark:divide-[#1E2433]">
                  <div className="p-3.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">المصادر المحددة</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                      {selectedCorpusStats.sourceCount}
                    </div>
                  </div>
                  <div className="p-3.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">إجمالي الصفحات</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                      {selectedCorpusStats.totalPages.toLocaleString('en-US')}
                    </div>
                  </div>
                  <div className="p-3.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">الأقسام المفهرسة</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                      {selectedCorpusStats.totalLessons.toLocaleString('en-US')}
                    </div>
                  </div>
                  <div className="p-3.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">السنوات المرصودة</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5 truncate">
                      {selectedCorpusStats.years.length > 0
                        ? selectedCorpusStats.years.length <= 3
                          ? selectedCorpusStats.years.join(' · ')
                          : `${selectedCorpusStats.years[0]} – ${selectedCorpusStats.years[selectedCorpusStats.years.length - 1]}`
                        : '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Interactive Blueprint Recipes */}
              <div className="space-y-2.5">
                <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                  قوالب تجميع فورية
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {PROMPT_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onRunPresetPrompt(preset.text)}
                      className="group text-right p-4 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#111520] hover:border-blue-500 dark:hover:border-blue-500/60 transition-colors cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                          {preset.category}
                        </span>
                        <ArrowUpLeft className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors" />
                      </div>
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                        {preset.label}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        {preset.subtitle}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    );
  }

  const auditSummary = compiledAnthology.result.microscopicAuditReport?.summary;
  const isRtl =
    compiledAnthology.result.textDirection === 'rtl' ||
    Boolean(compiledAnthology.result.hasArabicText);

  return (
    <section
      aria-label="منصة معاينة وتحرير المستند المجمّع"
      className={`${mobilePane === 'canvas' ? 'flex' : 'hidden'} lg:flex flex-1 ${
        canvasMode === 'focus' ? 'lg:flex-1' : 'lg:flex-[1.35]'
      } min-w-0 flex-col bg-white dark:bg-[#111520] overflow-hidden`}
    >
      {/* Document Header: Inline Editable Title + Version Switcher + Focus Toggle */}
      <div className="px-4 py-2.5 border-b border-slate-200/80 dark:border-[#1E2433] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="min-w-0 flex-1 space-y-0.5">
          {isEditingTitle ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onRenameAnthologyTitle(titleDraft);
                setIsEditingTitle(false);
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={() => {
                  onRenameAnthologyTitle(titleDraft);
                  setIsEditingTitle(false);
                }}
                className="flex-1 px-2.5 py-1 rounded-md border border-blue-500 bg-[#FBFBF9] dark:bg-[#0B0D12] text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none"
              />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(compiledAnthology.result.title);
                setIsEditingTitle(true);
              }}
              title="انقر لتعديل عنوان المستند"
              className="group inline-flex items-center gap-1.5 max-w-full text-right cursor-pointer"
            >
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {compiledAnthology.result.title}
              </h2>
              <Pencil className="w-3 h-3 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
            </button>
          )}

          {/* Unboxed Hairline Metrics */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{editableSections.length || compiledAnthology.sectionCount} قسم</span>
            <span>·</span>
            <span>{renderedPages.length} صفحة</span>
            <span>·</span>
            <span>{wordCount.toLocaleString('en-US')} كلمة</span>
            {auditSummary && (
              <>
                <span>·</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                  تطابق {auditSummary.wordFidelityRatio}%
                </span>
                <span>·</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                  عثماني {auditSummary.quranicUthmaniCompliance}%
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {versions.length > 1 && (
            <CustomSelect<string>
              ariaLabel="التبديل بين نسخ المسودة"
              value={String(activeVersionIndex)}
              onChange={(val) => onSelectVersion(Number(val))}
              size="sm"
              className="w-44"
              options={versionSelectOptions}
            />
          )}

          <button
            type="button"
            onClick={() => setShowOutlineRail((v) => !v)}
            title="إظهار أو إخفاء فهرس الأقسام السريع"
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              showOutlineRail
                ? 'border-blue-500/60 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-600 dark:text-slate-300'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">الفهرس</span>
          </button>

          <button
            type="button"
            onClick={onToggleCanvasMode}
            title={canvasMode === 'focus' ? 'العودة للعرض المقسّم' : 'توسيع منصة المستند'}
            aria-label={canvasMode === 'focus' ? 'العودة للعرض المقسّم' : 'توسيع منصة المستند'}
            className="hidden lg:inline-flex items-center justify-center p-1.5 rounded-lg border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-600 dark:text-slate-300 cursor-pointer transition-colors"
          >
            {canvasMode === 'focus' ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Clean Underline Tabs */}
      <div
        role="tablist"
        aria-label="أوضاع معاينة المستند المجمّع"
        className="px-4 border-b border-slate-200/80 dark:border-[#1E2433] flex items-center gap-1 overflow-x-auto shrink-0"
      >
        {(
          [
            { id: 'preview', label: 'المعاينة' },
            { id: 'organize', label: `تنظيم الأقسام (${editableSections.length})` },
            {
              id: 'diff',
              label:
                versions.length > 1 && diffSummary
                  ? `المقارنة (${diffSummary.addedCount}+ / ${diffSummary.removedCount}-)`
                  : 'المقارنة',
            },
            {
              id: 'edit',
              label: hasUnsavedManualChanges ? 'تحرير المصدر •' : 'تحرير المصدر',
            },
            { id: 'audit', label: 'التدقيق المجهري' },
          ] as Array<{ id: CompilerOutputTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeOutputTab === tab.id}
            onClick={() => onChangeOutputTab(tab.id)}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
              activeOutputTab === tab.id
                ? 'border-slate-900 dark:border-blue-500 text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Content Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Collapsible Document Outline Rail */}
        {showOutlineRail && activeOutputTab === 'preview' && (
          <aside
            aria-label="فهرس المستند السريع"
            className="w-56 shrink-0 border-l border-slate-200/80 dark:border-[#1E2433] bg-[#FBFBF9] dark:bg-[#0E1118] overflow-y-auto p-3 space-y-1"
          >
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 pb-1.5 border-b border-slate-200/70 dark:border-[#1E2433]">
              عناوين المستند ({documentHeadings.length})
            </div>
            {documentHeadings.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-3">لا توجد عناوين مرصودة.</p>
            ) : (
              documentHeadings.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => jumpToPage(h.pageIndex)}
                  className={`w-full text-right py-1.5 px-2 rounded-md text-[11px] hover:bg-slate-200/60 dark:hover:bg-[#1A2030] transition-colors cursor-pointer flex items-baseline justify-between gap-2 ${
                    h.level === 1
                      ? 'font-bold text-slate-900 dark:text-slate-100'
                      : h.level === 2
                      ? 'font-semibold text-slate-700 dark:text-slate-200 pr-3'
                      : 'text-slate-500 dark:text-slate-400 pr-5'
                  }`}
                >
                  <span className="truncate">{h.text}</span>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
                    {h.pageIndex + 1}
                  </span>
                </button>
              ))
            )}
          </aside>
        )}

        {/* Tab 1: Editorial Preview */}
        {activeOutputTab === 'preview' && (
          <div className="flex-1 overflow-y-auto bg-[#F7F6F2] dark:bg-[#0B0D12] p-4 sm:p-6 space-y-5">
            {renderedPages.map((pageMd, pageIdx) => (
              <div
                key={pageIdx}
                ref={(el) => {
                  pageRefs.current[pageIdx] = el;
                }}
                dir={isRtl ? 'rtl' : 'ltr'}
                className="max-w-3xl mx-auto bg-white dark:bg-[#111520] border border-slate-200/90 dark:border-[#1E2433] rounded-xl px-5 sm:px-8 py-6 sm:py-8 space-y-3"
              >
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 dark:text-slate-500 pb-2 border-b border-slate-100 dark:border-[#1B2130] tabular-nums">
                  <span>{compiledAnthology.result.title}</span>
                  <span>
                    صفحة {pageIdx + 1} / {renderedPages.length}
                  </span>
                </div>
                <div className="prose prose-sm sm:prose-base dark:prose-invert max-w-none font-editorial leading-loose">
                  <EditorialMarkdownRenderer markdown={pageMd} isRtl={isRtl} />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tab 2: Interactive Section Organizer */}
        {activeOutputTab === 'organize' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 bg-[#FBFBF9] dark:bg-[#0B0D12]">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-[#1E2433]">
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                  تنظيم وترتيب أقسام التجميعة
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  أعد ترتيب الأقسام أو عدّل عناوينها أو احذف أي قسم غير مطلوب مع حفظ النص والآيات والتسطير كما هي.
                </p>
              </div>
            </div>

            {editableSections.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                لم يتم رصد أقسام فرعية قابلة لإعادة الترتيب في هذا المستند. يمكنك التحرير المباشر من تبويب «تحرير المصدر».
              </div>
            ) : (
              <div className="space-y-2 max-w-3xl mx-auto">
                {editableSections.map((sec, idx) => (
                  <div
                    key={sec.id}
                    className="p-3.5 rounded-xl bg-white dark:bg-[#111520] border border-slate-200 dark:border-[#1E2433] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      {editingSectionIdx === idx ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            onRenameSection(idx, sectionTitleDraft);
                            setEditingSectionIdx(null);
                          }}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={sectionTitleDraft}
                            onChange={(e) => setSectionTitleDraft(e.target.value)}
                            onBlur={() => {
                              onRenameSection(idx, sectionTitleDraft);
                              setEditingSectionIdx(null);
                            }}
                            className="flex-1 px-2.5 py-1 rounded-md border border-blue-500 bg-[#FBFBF9] dark:bg-[#0B0D12] text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none"
                          />
                        </form>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                            {idx + 1}.
                          </span>
                          <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {sec.title}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{sec.wordCount.toLocaleString('en-US')} كلمة</span>
                        {sec.questionCount > 0 && <span>· {sec.questionCount} سؤال</span>}
                        {sec.hasPageBreakBefore && <span>· يبدأ بصفحة مستقلة</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onReorderSection(idx, idx - 1)}
                        title="تحريك للأعلى"
                        aria-label="تحريك القسم للأعلى"
                        className="p-1.5 rounded-md border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-600 dark:text-slate-300 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === editableSections.length - 1}
                        onClick={() => onReorderSection(idx, idx + 1)}
                        title="تحريك للأسفل"
                        aria-label="تحريك القسم للأسفل"
                        className="p-1.5 rounded-md border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-600 dark:text-slate-300 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSectionIdx(idx);
                          setSectionTitleDraft(sec.title);
                        }}
                        title="تعديل العنوان"
                        aria-label="تعديل عنوان القسم"
                        className="p-1.5 rounded-md border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={editableSections.length <= 1}
                        onClick={() => onDeleteSection(idx)}
                        title="حذف هذا القسم"
                        aria-label="حذف هذا القسم"
                        className="p-1.5 rounded-md border border-red-200 dark:border-red-500/30 hover:bg-red-50 dark:hover:bg-red-500/10 text-red-600 dark:text-red-400 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Live Draft Diff Viewer */}
        {activeOutputTab === 'diff' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-[#FBFBF9] dark:bg-[#0B0D12]">
            {!diffSummary || versions.length < 2 ? (
              <div className="py-16 text-center space-y-2 max-w-md mx-auto">
                <GitCompareArrows className="w-6 h-6 text-slate-400 mx-auto" />
                <p className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200">
                  لا توجد نسخة سابقة للمقارنة بعد
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  عند إجراء أي تعديل عبر المحادثة أو المحرر اليدوي أو تنظيم الأقسام، سيعرض هذا التبويب الفروقات الدقيقة سطراً بسطر مع إحصاء الكلمات.
                </p>
              </div>
            ) : (
              <div className="max-w-4xl mx-auto space-y-3">
                <div className="p-3.5 rounded-xl bg-white dark:bg-[#111520] border border-slate-200 dark:border-[#1E2433] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <div className="text-slate-700 dark:text-slate-200 font-semibold">
                    مقارنة النسخة {previousVersionForDiff?.versionNumber} ({previousVersionForDiff?.label}) ← النسخة {versions[activeVersionIndex]?.versionNumber} ({versions[activeVersionIndex]?.label})
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[11px]">
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                      +{diffSummary.addedCount} سطر
                    </span>
                    <span className="text-red-600 dark:text-red-400 font-bold">
                      -{diffSummary.removedCount} سطر
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      فارق الكلمات: {diffSummary.wordDelta >= 0 ? `+${diffSummary.wordDelta}` : diffSummary.wordDelta}
                    </span>
                  </div>
                </div>

                {diffSummary.isIdentical ? (
                  <div className="p-6 rounded-xl bg-white dark:bg-[#111520] border border-slate-200 dark:border-[#1E2433] text-center text-xs text-slate-500">
                    النسختان متطابقتان تماماً دون أي فروق نصية.
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#111520] overflow-hidden font-mono text-xs divide-y divide-slate-100 dark:divide-[#1A2030]">
                    {compactDiffEntries.map((entry, idx) => {
                      if (entry.type === 'separator') {
                        return (
                          <div
                            key={`sep-${idx}`}
                            className="px-4 py-1.5 bg-slate-50 dark:bg-[#0E1118] text-[11px] text-slate-400 text-center"
                          >
                            ··· {entry.skippedCount} سطر متطابق مخفي ···
                          </div>
                        );
                      }
                      return (
                        <div
                          key={`line-${idx}`}
                          dir={isRtl ? 'rtl' : 'ltr'}
                          className={`px-3.5 py-1.5 flex items-baseline gap-3 whitespace-pre-wrap break-words ${
                            entry.type === 'added'
                              ? 'bg-emerald-50/80 dark:bg-emerald-500/10 text-emerald-950 dark:text-emerald-200'
                              : entry.type === 'removed'
                              ? 'bg-red-50/80 dark:bg-red-500/10 text-red-900 dark:text-red-200 line-through'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <span className="w-4 shrink-0 text-center font-bold select-none">
                            {entry.type === 'added' ? '+' : entry.type === 'removed' ? '−' : ' '}
                          </span>
                          <span className="flex-1 leading-relaxed">{entry.text || ' '}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Pro Split Markdown Editor */}
        {activeOutputTab === 'edit' && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Editorial Formatting Toolbar */}
            <div className="px-3.5 py-2 border-b border-slate-200/80 dark:border-[#1E2433] bg-[#FBFBF9] dark:bg-[#0E1118] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => insertFormatting('## ')}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  عنوان ##
                </button>
                <button
                  type="button"
                  onClick={() => insertFormatting('**', '**')}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  عريض
                </button>
                <button
                  type="button"
                  onClick={() => insertFormatting('<u>', '</u>')}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] text-[11px] underline text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  تسطير &lt;u&gt;
                </button>
                <button
                  type="button"
                  onClick={() => insertFormatting('\n---PAGE_BREAK---\n')}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  فاصل صفحة
                </button>
                <button
                  type="button"
                  onClick={() => insertFormatting(' *** ')}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  شطر شعر ***
                </button>
                <button
                  type="button"
                  onClick={() => setShowFindReplace((v) => !v)}
                  className={`px-2 py-1 rounded border text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                    showFindReplace
                      ? 'border-blue-500 text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-500/10'
                      : 'border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Search className="w-3 h-3" />
                  <span>بحث واستبدال</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSplitEditorPreview((v) => !v)}
                  className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <Columns2 className="w-3 h-3" />
                  <span>{splitEditorPreview ? 'إخفاء المعاينة الحية' : 'معاينة حية'}</span>
                </button>
                <button
                  type="button"
                  disabled={!hasUnsavedManualChanges}
                  onClick={onApplyManualEdit}
                  className="px-3 py-1 rounded-md bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-40 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Save className="w-3 h-3" />
                  <span>حفظ وتدقيق</span>
                </button>
              </div>
            </div>

            {showFindReplace && (
              <div className="px-3.5 py-2 border-b border-slate-200/80 dark:border-[#1E2433] bg-white dark:bg-[#111520] flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="text"
                  value={findTerm}
                  onChange={(e) => setFindTerm(e.target.value)}
                  placeholder="ابحث عن..."
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#262E40] bg-[#FBFBF9] dark:bg-[#0B0D12] text-xs w-44"
                />
                <input
                  type="text"
                  value={replaceTerm}
                  onChange={(e) => setReplaceTerm(e.target.value)}
                  placeholder="استبدال بـ..."
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#262E40] bg-[#FBFBF9] dark:bg-[#0B0D12] text-xs w-44"
                />
                <button
                  type="button"
                  disabled={!findTerm}
                  onClick={handleReplaceAllInEditor}
                  className="px-2.5 py-1 rounded-md bg-slate-900 dark:bg-blue-600 text-white text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  استبدال الكل
                </button>
              </div>
            )}

            <div className="flex-1 flex min-h-0 overflow-hidden divide-x divide-x-reverse divide-slate-200 dark:divide-[#1E2433]">
              <textarea
                ref={editorTextareaRef}
                dir={isRtl ? 'rtl' : 'ltr'}
                value={manualMarkdown}
                onChange={(e) => onChangeManualMarkdown(e.target.value)}
                className="flex-1 p-4 bg-white dark:bg-[#0E1118] text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100 leading-relaxed resize-none focus:outline-none overflow-y-auto"
              />
              {splitEditorPreview && (
                <div
                  dir={isRtl ? 'rtl' : 'ltr'}
                  className="hidden xl:block flex-1 p-5 bg-[#FBFBF9] dark:bg-[#111520] overflow-y-auto prose prose-sm dark:prose-invert max-w-none font-editorial"
                >
                  <EditorialMarkdownRenderer
                    markdown={manualMarkdown.replace(/---PAGE_BREAK---/g, '\n\n---\n\n')}
                    isRtl={isRtl}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 5: Microscopic & Quranic Audit */}
        {activeOutputTab === 'audit' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[#FBFBF9] dark:bg-[#0B0D12]">
            <EmbeddedMicroscopicAuditPanel
              result={compiledAnthology.result}
              onApplyMarkdownUpdate={onApplyAuditUpdate}
            />
          </div>
        )}
      </div>

      {/* Publication Export Footer */}
      <footer className="px-4 py-2.5 border-t border-slate-200/80 dark:border-[#1E2433] bg-[#FBFBF9] dark:bg-[#0E1118] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <CustomSelect<FontProfileId>
            ariaLabel="قالب الخطوط للتصدير إلى Word"
            value={fontProfile}
            onChange={onChangeFontProfile}
            size="sm"
            className="w-56"
            options={FONT_PROFILE_OPTIONS}
          />

          <button
            type="button"
            onClick={onCopyOutput}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
          >
            {copiedOutput ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedOutput ? 'نُسخ' : 'نسخ'}</span>
          </button>

          <button
            type="button"
            onClick={onExportMarkdown}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>MD</span>
          </button>

          <button
            type="button"
            onClick={onExportPlainText}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>TXT</span>
          </button>

          <button
            type="button"
            disabled={isSavingToHistory}
            onClick={onSaveToHistory}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenInFullViewer(compiledAnthology.result)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>عارض كامل</span>
          </button>
        </div>

        <button
          type="button"
          disabled={isExportingDocx}
          onClick={onExportWord}
          className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isExportingDocx ? 'جاري التجهيز...' : 'تنزيل وورد (.docx)'}</span>
        </button>
      </footer>
    </section>
  );
};
