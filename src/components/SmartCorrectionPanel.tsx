import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
  X,
} from 'lucide-react';
import { CustomSelect } from './ui';
import {
  requestSmartCorrection,
  type SmartCorrectionMode,
  type SmartCorrectionResponse,
} from '../api/smartCorrectionApi';
import {
  buildRegionFromRange,
  buildRegionFromSelectedBlocks,
  markdownToPlainTextClean,
  parseDocumentIntoRegions,
  spliceCorrectedRegion,
  type DocumentRegionBlock,
  type SelectedTextRegion,
} from '../utils/smartCorrectionRegions';
import { stripDiagramsForPlainText } from '../../shared/diagramCore';

export interface SmartCorrectionInitialSelection {
  blockRange: [number, number];
  mode?: SmartCorrectionMode;
  instruction?: string;
  nonce: number;
}

export interface SmartCorrectionPanelProps {
  markdown: string;
  isRtl?: boolean;
  initialSelection?: SmartCorrectionInitialSelection | null;
  onApplyMarkdown: (nextMarkdown: string, nextPlainText: string) => void;
}

const CORRECTION_MODE_OPTIONS: Array<{
  value: SmartCorrectionMode;
  label: string;
  description: string;
}> = [
  {
    value: 'numbering_and_format',
    label: 'ضبط الترقيم والتنسيق الشامل',
    description: 'يصلح تسلسل الأسئلة والاختيارات ويهذب الفقرات والجداول مع الحفاظ الحرفي على النص',
  },
  {
    value: 'numbering_only',
    label: 'إصلاح الترقيم والتسلسل فقط',
    description: 'يحذف العناوين العائمة (س١٤:) ويصحح التكرار والاختيارات دون المساس بمتن الجمل',
  },
  {
    value: 'exam_structure',
    label: 'هيكلة أسئلة الامتحانات والفروع',
    description: 'يفصل [السؤال الأول] والفروع (أ)(ب) والفقرات ١- ٢- والاختيارات في أسطر واضحة',
  },
  {
    value: 'arabic_poetry_tables',
    label: 'تنسيق أبيات الشعر العربي والجداول',
    description: 'يضبط توازن شطري البيت الشعري ويصلح أعمدة الجداول مع حفظ التشكيل حرفياً',
  },
  {
    value: 'grammar_underlines',
    label: 'ضبط التسطير <u> وعبارات الإعراب',
    description: 'يحفظ وسوم <u>...</u> للعبارات التي تحتها خط ويمنع تحولها إلى شطب',
  },
  {
    value: 'custom_instruction',
    label: 'تعليمات تحريرية مخصصة بالكامل',
    description: 'ينفذ تعليماتك المحددة بدقة حرفية على المنطقة المختارة فقط',
  },
];

const QUICK_INSTRUCTION_PRESETS: Array<{ label: string; text: string }> = [
  {
    label: 'تحويل الاختيارات إلى ① ② ③ ④',
    text: 'حوّل اختيارات أسئلة الاختيار من متعدد في هذه المنطقة إلى الأرقام الدائرية ① ② ③ ④ كل اختيار في سطر مستقل، مع بقاء بقية النص حرفياً.',
  },
  {
    label: 'توحيد الترقيم (١- ، ٢- ، (أ) ، (ب))',
    text: 'وحّد ترقيم الفقرات إلى (١- ، ٢- ، ٣-) والفروع إلى ((أ) ، (ب) ، (ج)) واحذف أي سطر ترقيم فارغ عائم مثل س١٤:.',
  },
  {
    label: 'إزالة الترقيم من المنطقة المحددة فقط',
    text: 'أزل بادئات الترقيم من هذه المنطقة المحددة فقط مع الحفاظ على كل كلمات النص وعلامات الترقيم والآيات القرآنية.',
  },
  {
    label: 'موازنة الأبيات الشعرية في جدول شطرين',
    text: 'نسّق الأبيات الشعرية في هذه المنطقة داخل جدول من عمودين (الصدر | العجز) مع الحفاظ الحرفي على كل كلمة وحركة تشكيل.',
  },
];

const BLOCK_KIND_LABELS: Record<DocumentRegionBlock['kind'], string> = {
  heading: 'عنوان',
  table: 'جدول',
  list: 'مرقّم',
  quran: 'آية',
  paragraph: 'فقرة',
};

export const SmartCorrectionPanel: React.FC<SmartCorrectionPanelProps> = ({
  markdown,
  isRtl = true,
  initialSelection = null,
  onApplyMarkdown,
}) => {
  const [selectionMethod, setSelectionMethod] = useState<'blocks' | 'range'>('blocks');
  const [selectedBlockRange, setSelectedBlockRange] = useState<[number, number] | null>(null);
  const [pageFilter, setPageFilter] = useState<string>('all');
  const [blockSearch, setBlockSearch] = useState('');

  // Free text selection range state
  const freeTextRef = useRef<HTMLTextAreaElement | null>(null);
  const [pendingRange, setPendingRange] = useState<{ start: number; end: number } | null>(null);
  const [lockedFreeRegion, setLockedFreeRegion] = useState<SelectedTextRegion | null>(null);

  // Correction settings
  const [mode, setMode] = useState<SmartCorrectionMode>('numbering_and_format');
  const [customInstruction, setCustomInstruction] = useState('');
  const [preserveQuranVerses, setPreserveQuranVerses] = useState(true);
  const [preserveUnderlines, setPreserveUnderlines] = useState(true);

  useEffect(() => {
    if (!initialSelection) return;
    setSelectionMethod('blocks');
    setPageFilter('all');
    setBlockSearch('');
    setSelectedBlockRange(initialSelection.blockRange);
    if (initialSelection.mode) {
      setMode(initialSelection.mode);
    }
    if (typeof initialSelection.instruction === 'string') {
      setCustomInstruction(initialSelection.instruction);
    }
    setProposal(null);
    setErrorMessage(null);
    setAppliedNotice(null);
  }, [initialSelection]);

  // Processing & result state
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [proposal, setProposal] = useState<{
    region: SelectedTextRegion;
    response: SmartCorrectionResponse;
    editedText: string;
  } | null>(null);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);

  const blocks = useMemo(() => parseDocumentIntoRegions(markdown), [markdown]);

  const pageOptions = useMemo(() => {
    const pages = Array.from(new Set(blocks.map((b) => b.pageNumber))).sort((a, b) => a - b);
    return [
      { value: 'all', label: `كل الصفحات (${blocks.length} كتلة)` },
      ...pages.map((p) => {
        const count = blocks.filter((b) => b.pageNumber === p).length;
        return { value: String(p), label: `صفحة ${p} (${count} كتلة)` };
      }),
    ];
  }, [blocks]);

  const visibleBlocks = useMemo(() => {
    const q = blockSearch.trim().toLowerCase();
    return blocks.filter((b) => {
      if (pageFilter !== 'all' && String(b.pageNumber) !== pageFilter) return false;
      if (q) {
        const searchable =
          b.text.includes('data:image/') || b.text.includes('```diagram-svg')
            ? stripDiagramsForPlainText(b.text)
            : b.text;
        if (!searchable.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [blocks, pageFilter, blockSearch]);

  const activeRegion: SelectedTextRegion | null = useMemo(() => {
    if (selectionMethod === 'range') {
      return lockedFreeRegion;
    }
    if (!selectedBlockRange) return null;
    const [startIdx, endIdx] = selectedBlockRange;
    const indices: number[] = [];
    for (let i = Math.min(startIdx, endIdx); i <= Math.max(startIdx, endIdx); i++) {
      indices.push(i);
    }
    return buildRegionFromSelectedBlocks(markdown, blocks, indices);
  }, [selectionMethod, lockedFreeRegion, selectedBlockRange, markdown, blocks]);

  const handleToggleBlock = (blockIndex: number) => {
    setProposal(null);
    setErrorMessage(null);
    setAppliedNotice(null);

    setSelectedBlockRange((prev) => {
      if (!prev) return [blockIndex, blockIndex];
      const [start, end] = prev;
      if (start === blockIndex && end === blockIndex) {
        return null;
      }
      if (blockIndex < start) {
        return [blockIndex, end];
      }
      if (blockIndex > end) {
        return [start, blockIndex];
      }
      // Clicking inside an existing multi-block range shrinks to that single block
      return [blockIndex, blockIndex];
    });
  };

  const handleSelectVisiblePageBlocks = () => {
    if (visibleBlocks.length === 0) return;
    setProposal(null);
    setErrorMessage(null);
    setAppliedNotice(null);
    const firstIdx = visibleBlocks[0].index;
    const lastIdx = visibleBlocks[visibleBlocks.length - 1].index;
    setSelectedBlockRange([firstIdx, lastIdx]);
  };

  const handleClearSelection = () => {
    setSelectedBlockRange(null);
    setLockedFreeRegion(null);
    setPendingRange(null);
    setProposal(null);
    setErrorMessage(null);
  };

  const handleCaptureFreeSelection = () => {
    const el = freeTextRef.current;
    const start = el ? el.selectionStart : pendingRange?.start ?? 0;
    const end = el ? el.selectionEnd : pendingRange?.end ?? 0;
    const region = buildRegionFromRange(markdown, start, end);
    if (!region) {
      setErrorMessage('يرجى تظليل جزء من النص داخل مربع العرض أولاً ثم الضغط على «اعتماد التحديد».');
      return;
    }
    setErrorMessage(null);
    setProposal(null);
    setAppliedNotice(null);
    setLockedFreeRegion(region);
  };

  const handleRunSmartCorrection = async () => {
    if (!activeRegion) {
      setErrorMessage('يرجى تحديد منطقة من النص أولاً قبل بدء إعادة المعالجة.');
      return;
    }
    if (mode === 'custom_instruction' && !customInstruction.trim()) {
      setErrorMessage('يرجى كتابة التعليمات التحريرية المطلوبة عند اختيار وضع «تعليمات مخصصة».');
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    setAppliedNotice(null);
    setProposal(null);

    try {
      const response = await requestSmartCorrection({
        selectedText: activeRegion.text,
        contextBefore: activeRegion.contextBefore,
        contextAfter: activeRegion.contextAfter,
        mode,
        customInstruction: customInstruction.trim() || undefined,
        preserveQuranVerses,
        preserveUnderlines,
      });

      setProposal({
        region: activeRegion,
        response,
        editedText: response.correctedText,
      });
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'تعذر إتمام إعادة معالجة المنطقة المحددة حالياً. يرجى المحاولة مرة أخرى.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApplyProposal = () => {
    if (!proposal) return;
    const { region, editedText } = proposal;
    const nextMarkdown = spliceCorrectedRegion(
      markdown,
      region.startOffset,
      region.endOffset,
      editedText
    );
    const nextPlainText = markdownToPlainTextClean(nextMarkdown);

    setUndoStack((prev) => [markdown, ...prev].slice(0, 10));
    onApplyMarkdown(nextMarkdown, nextPlainText);
    setProposal(null);
    setSelectedBlockRange(null);
    setLockedFreeRegion(null);
    setAppliedNotice('تم تطبيق التعديل الموضعي على المستند بنجاح — يمكنك معاينته أو تنزيله كملف Word فوراً.');
  };

  const handleUndoLastApply = () => {
    if (undoStack.length === 0) return;
    const [previousMarkdown, ...rest] = undoStack;
    setUndoStack(rest);
    onApplyMarkdown(previousMarkdown, markdownToPlainTextClean(previousMarkdown));
    setProposal(null);
    setSelectedBlockRange(null);
    setLockedFreeRegion(null);
    setAppliedNotice('تم التراجع عن آخر تعديل موضعي واستعادة النص السابق.');
  };

  return (
    <div dir="rtl" className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-[#EFECE5] dark:border-[#2A2825]">
        <div className="space-y-1">
          <h3 className="text-sm sm:text-base font-bold text-[#171614] dark:text-[#F2EFE9] tracking-tight">
            لوحة المعالجة الموضعية وضبط التنسيق والترقيم
          </h3>
          <p className="text-xs text-[#7C7569] dark:text-[#968F83] leading-relaxed">
            حدد أي فقرات أو منطقة بعينها من المستند المحوّل لإعادة ضبط تنسيقها وترقيمها بدقة عبر النماذج اللغوية مع الحفاظ التام على بقية المستند.
          </p>
        </div>

        {undoStack.length > 0 && (
          <button
            id="btn-smart-correction-undo"
            type="button"
            onClick={handleUndoLastApply}
            className="px-3 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#1C1B18] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#4C4740] dark:text-[#E5E0D8] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>تراجع عن آخر تعديل ({undoStack.length})</span>
          </button>
        )}
      </div>

      {appliedNotice && (
        <div className="p-3 rounded-lg bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 text-[#1B4D3E] dark:text-[#56A88B] text-xs font-medium flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{appliedNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setAppliedNotice(null)}
            className="text-[#1B4D3E]/70 hover:text-[#1B4D3E] dark:text-[#56A88B] cursor-pointer"
            aria-label="إغلاق الإشعار"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-[#FAEEEB] dark:bg-[#2B1714] border border-[#E5B8AE] dark:border-[#5C2921] text-[#9F2B1D] dark:text-[#E68A7C] text-xs font-medium flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Step 1: Region Selection Workspace */}
      <div className="p-4 rounded-xl border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
            1. حدد المنطقة المراد إعادة معالجتها
          </span>

          <div className="inline-flex rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] p-0.5 text-[11px]">
            <button
              id="btn-select-method-blocks"
              type="button"
              onClick={() => {
                setSelectionMethod('blocks');
                setProposal(null);
              }}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                selectionMethod === 'blocks'
                  ? 'bg-[#171614] dark:bg-[#2E6F5A] text-white'
                  : 'text-[#5E584F] dark:text-[#C5BEB3] hover:text-[#171614] dark:hover:text-white'
              }`}
            >
              تحديد بالفقرات والكتل
            </button>
            <button
              id="btn-select-method-range"
              type="button"
              onClick={() => {
                setSelectionMethod('range');
                setProposal(null);
              }}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                selectionMethod === 'range'
                  ? 'bg-[#171614] dark:bg-[#2E6F5A] text-white'
                  : 'text-[#5E584F] dark:text-[#C5BEB3] hover:text-[#171614] dark:hover:text-white'
              }`}
            >
              تحديد حر بالسحب على النص
            </button>
          </div>
        </div>

        {selectionMethod === 'blocks' ? (
          <div className="space-y-3">
            {/* Filters & Quick Select Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-[#968F83] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={blockSearch}
                  onChange={(e) => setBlockSearch(e.target.value)}
                  placeholder="ابحث داخل فقرات المستند..."
                  className="w-full pr-8 pl-3 py-1.5 text-xs bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-lg text-[#2E2B27] dark:text-[#E5E0D8] focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/40"
                />
              </div>

              {pageOptions.length > 2 && (
                <CustomSelect
                  value={pageFilter}
                  onChange={setPageFilter}
                  options={pageOptions}
                  ariaLabel="تصفية الكتل حسب الصفحة"
                  className="w-44"
                />
              )}

              <button
                type="button"
                onClick={handleSelectVisiblePageBlocks}
                disabled={visibleBlocks.length === 0}
                className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#4C4740] dark:text-[#E5E0D8] cursor-pointer disabled:opacity-45"
              >
                تحديد المعروض ({visibleBlocks.length})
              </button>

              {activeRegion && (
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-[#7C7569] hover:text-[#9F2B1D] dark:text-[#968F83] dark:hover:text-[#E68A7C] cursor-pointer"
                >
                  إلغاء التحديد
                </button>
              )}
            </div>

            <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
              اضغط على فقرة للبدء ثم اضغط على فقرة أخرى لتحديد النطاق المتصل بينهما بالكامل.
            </p>

            {/* Selectable Document Blocks List */}
            <div className="max-h-72 overflow-y-auto border border-[#E5E0D8]/80 dark:border-[#2A2825] rounded-lg divide-y divide-[#EFECE5] dark:divide-[#2A2825] bg-white dark:bg-[#181715]">
              {visibleBlocks.length > 0 ? (
                visibleBlocks.map((block) => {
                  const isSelected = Boolean(
                    selectedBlockRange &&
                      block.index >= Math.min(selectedBlockRange[0], selectedBlockRange[1]) &&
                      block.index <= Math.max(selectedBlockRange[0], selectedBlockRange[1])
                  );
                  return (
                    <button
                      key={block.id}
                      type="button"
                      onClick={() => handleToggleBlock(block.index)}
                      className={`w-full text-right px-3.5 py-2.5 flex items-start gap-2.5 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#1B4D3E]/10 dark:bg-[#56A88B]/15'
                          : 'hover:bg-[#FAF8F4] dark:hover:bg-[#1C1B18]'
                      }`}
                    >
                      <span className="mt-0.5 shrink-0">
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
                        ) : (
                          <Square className="w-4 h-4 text-[#C5BEB3] dark:text-[#5E584F]" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#968F83] dark:text-[#7C7569] tabular-nums">
                          <span className="font-mono font-semibold text-[#5E584F] dark:text-[#C5BEB3]">
                            #{block.index + 1}
                          </span>
                          <span>صفحة {block.pageNumber}</span>
                          <span>·</span>
                          <span className="px-1.5 py-0.5 rounded bg-[#EFECE5] dark:bg-[#22201D] text-[#5E584F] dark:text-[#C5BEB3] font-medium">
                            {BLOCK_KIND_LABELS[block.kind]}
                          </span>
                          <span>·</span>
                          <span>{block.wordCount} كلمة</span>
                        </div>
                        <p
                          dir={isRtl ? 'rtl' : 'ltr'}
                          className={`text-xs leading-relaxed text-[#2E2B27] dark:text-[#E5E0D8] line-clamp-2 whitespace-pre-wrap ${
                            isRtl ? 'text-right' : 'text-left'
                          }`}
                        >
                          {block.text.includes('data:image/') || block.text.includes('```diagram-svg')
                            ? stripDiagramsForPlainText(block.text).trim()
                            : block.text}
                        </p>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="p-6 text-center text-xs text-[#968F83]">
                  لا توجد فقرات مطابقة للبحث الحالي.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
              ظلّل بالماوس أو لوحة المفاتيح أي سطور أو عبارات داخل النص أدناه ثم اضغط «اعتماد التحديد الحالي».
            </p>
            <textarea
              ref={freeTextRef}
              readOnly
              dir={isRtl ? 'rtl' : 'ltr'}
              value={markdown}
              onSelect={(e) => {
                const target = e.currentTarget;
                if (target.selectionEnd > target.selectionStart) {
                  setPendingRange({
                    start: target.selectionStart,
                    end: target.selectionEnd,
                  });
                }
              }}
              className="w-full h-60 p-3.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] text-xs leading-relaxed text-[#2E2B27] dark:text-[#E5E0D8] font-mono-code focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/40 resize-y"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
                {pendingRange && pendingRange.end > pendingRange.start
                  ? `نطاق مظلّل جاهز للاعتماد: ${pendingRange.end - pendingRange.start} حرف`
                  : 'لم يتم تظليل نص بعد'}
              </span>
              <div className="flex items-center gap-2">
                {lockedFreeRegion && (
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="px-2.5 py-1.5 text-[11px] font-medium text-[#7C7569] hover:text-[#9F2B1D] cursor-pointer"
                  >
                    مسح التحديد
                  </button>
                )}
                <button
                  id="btn-lock-free-selection"
                  type="button"
                  onClick={handleCaptureFreeSelection}
                  className="px-3.5 py-1.5 rounded-lg bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] text-white text-xs font-semibold cursor-pointer"
                >
                  اعتماد التحديد الحالي
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active Region Summary Banner */}
        {activeRegion && (
          <div className="p-3 rounded-lg bg-white dark:bg-[#181715] border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-[#1B4D3E] dark:text-[#56A88B]">
                المنطقة المحددة جاهزة للمعالجة
              </span>
              <span className="text-[#7C7569] dark:text-[#968F83] tabular-nums">
                {activeRegion.blockCount} كتلة · {activeRegion.wordCount} كلمة · {activeRegion.text.length} حرف
              </span>
            </div>
            <p
              dir={isRtl ? 'rtl' : 'ltr'}
              className="text-xs text-[#4C4740] dark:text-[#C5BEB3] leading-relaxed line-clamp-3 whitespace-pre-wrap bg-[#FAF8F4] dark:bg-[#111110] p-2 rounded"
            >
              {activeRegion.text.includes('data:image/') || activeRegion.text.includes('```diagram-svg')
                ? stripDiagramsForPlainText(activeRegion.text).trim()
                : activeRegion.text}
            </p>
          </div>
        )}
      </div>

      {/* Step 2: Refinement Goal & Instructions */}
      <div className="p-4 rounded-xl border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] space-y-4">
        <span className="block text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
          2. إعدادات إعادة المعالجة وضبط التنسيق والترقيم
        </span>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold text-[#5E584F] dark:text-[#C5BEB3]">
              مسار المعالجة:
            </label>
            <CustomSelect
              value={mode}
              onChange={(val) => setMode(val as SmartCorrectionMode)}
              options={CORRECTION_MODE_OPTIONS}
              ariaLabel="اختيار مسار المعالجة الموضعية"
            />
          </div>

          <div className="space-y-2 pt-1 md:pt-5 text-xs text-[#4C4740] dark:text-[#C5BEB3]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={preserveQuranVerses}
                onChange={(e) => setPreserveQuranVerses(e.target.checked)}
                className="rounded border-[#DDD7CD]"
              />
              <span>حماية الآيات القرآنية ﴿...﴾ بالرسم العثماني حرفياً</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={preserveUnderlines}
                onChange={(e) => setPreserveUnderlines(e.target.checked)}
                className="rounded border-[#DDD7CD]"
              />
              <span>الحفاظ التام على التسطير &lt;u&gt; والمعادلات الرياضية</span>
            </label>
          </div>
        </div>

        {/* Quick Instruction Presets + Custom Instruction Input */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#7C7569] dark:text-[#968F83] ml-1">
              قوالب سريعة:
            </span>
            {QUICK_INSTRUCTION_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setCustomInstruction(preset.text)}
                className="px-2.5 py-1 rounded-md border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:border-[#C8C1B6] dark:hover:border-[#1B4D3E]/25 text-[11px] text-[#4C4740] dark:text-[#C5BEB3] transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <textarea
            id="input-smart-correction-instruction"
            rows={2}
            value={customInstruction}
            onChange={(e) => setCustomInstruction(e.target.value)}
            placeholder="تعليمات إضافية اختيارية (مثال: اجعل اختيارات المتعدد بالأرقام الدائرية ①②③④ وأعد ترقيم الأسئلة من ١-)..."
            className="w-full p-2.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] text-xs text-[#2E2B27] dark:text-[#E5E0D8] focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/40 resize-y"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E5E0D8]/70 dark:border-[#2A2825]">
          <span className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
            تتم المراجعة والمعاينة (قبل / بعد) بالكامل قبل تعديل أي حرف في المستند الأصلي.
          </span>

          <button
            id="btn-run-smart-correction"
            type="button"
            disabled={isProcessing || !activeRegion}
            onClick={() => void handleRunSmartCorrection()}
            className="px-5 py-2.5 rounded-lg bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-45 cursor-pointer transition-colors"
          >
            {isProcessing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>جاري إعادة معالجة المنطقة...</span>
              </>
            ) : (
              <span>إعادة معالجة المنطقة المحددة</span>
            )}
          </button>
        </div>
      </div>

      {/* Step 3: Side-by-Side Before/After Proposal & Apply */}
      {proposal && (
        <div className="p-4 sm:p-5 rounded-xl border border-[#E5E0D8]/90 dark:border-[#2A2825] bg-white dark:bg-[#181715] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#EFECE5] dark:border-[#2A2825]">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs sm:text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
                  نتيجة إعادة المعالجة المقترحة
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold tabular-nums border ${
                    proposal.response.metrics.possibleTruncationWarning
                      ? 'bg-[#F7F1E3] dark:bg-[#2A2315] text-[#7A541C] dark:text-[#E8C98A] border-[#DFC99B] dark:border-[#5C4A22]'
                      : 'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 text-[#1B4D3E] dark:text-[#56A88B] border-[#1B4D3E]/25 dark:border-[#56A88B]/30'
                  }`}
                >
                  حفظ الكلمات: {proposal.response.metrics.wordRetentionRatio}% (
                  {proposal.response.metrics.originalWords} ← {proposal.response.metrics.correctedWords})
                </span>
              </div>
              <p className="text-xs text-[#5E584F] dark:text-[#C5BEB3]">
                {proposal.response.summaryArabic}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setProposal(null)}
                className="px-3 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] text-[#5E584F] dark:text-[#C5BEB3] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-xs font-medium cursor-pointer"
              >
                تجاهل
              </button>
              <button
                id="btn-apply-smart-correction"
                type="button"
                onClick={handleApplyProposal}
                className="px-4 py-2 rounded-lg bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>اعتماد التعديل في المستند</span>
              </button>
            </div>
          </div>

          {proposal.response.metrics.possibleTruncationWarning && (
            <div className="p-3 rounded-lg bg-[#F7F1E3] dark:bg-[#2A2315] border border-[#DFC99B] dark:border-[#5C4A22] text-[#7A541C] dark:text-[#E8C98A] text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                تنبيه مراجعة: عدد الكلمات بعد المعالجة أقل من 85% من النص الأصلي — يرجى مراجعة النص المقترح أدناه قبل اعتماده لضمان عدم فقدان أي عبارة.
              </span>
            </div>
          )}

          {proposal.response.changesList.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-[#5E584F] dark:text-[#C5BEB3]">
                التعديلات المنفّذة:
              </p>
              <ul className="list-disc list-inside space-y-1 text-xs text-[#5E584F] dark:text-[#C5BEB3]">
                {proposal.response.changesList.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Side-by-Side Before & Editable After */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <span className="block text-[11px] font-semibold text-[#7C7569] dark:text-[#968F83]">
                النص الأصلي قبل المعالجة
              </span>
              <div
                dir={isRtl ? 'rtl' : 'ltr'}
                className="h-64 overflow-y-auto p-3 rounded-lg border border-[#E5B8AE] dark:border-[#5C2921] bg-[#FAEEEB] dark:bg-[#2B1714] text-xs leading-relaxed text-[#2E2B27] dark:text-[#E5E0D8] whitespace-pre-wrap"
              >
                {proposal.region.text}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] font-semibold text-[#7C7569] dark:text-[#968F83]">
                النص المُنقّح (يمكنك التعديل عليه يدوياً قبل الاعتماد)
              </span>
              <textarea
                dir={isRtl ? 'rtl' : 'ltr'}
                value={proposal.editedText}
                onChange={(e) =>
                  setProposal((prev) => (prev ? { ...prev, editedText: e.target.value } : null))
                }
                className="w-full h-64 p-3 rounded-lg border border-[#1B4D3E]/90 dark:border-[#56A88B]/30 bg-[#1B4D3E]/35 dark:bg-[#56A88B]/5 text-xs leading-relaxed text-[#171614] dark:text-[#F2EFE9] focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/40 resize-y"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
