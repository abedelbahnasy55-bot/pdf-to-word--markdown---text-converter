import React, { useEffect, useMemo, useRef, useState, DragEvent, ChangeEvent } from 'react';
import {
  X,
  AlertCircle,
  Clock,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { formatBytes } from '../utils/historyStorage';
import {
  estimateFileConversionProfile,
  formatEtaArabic,
  quickEstimatePdfPages,
} from '../utils/etaCalculator';
import {
  NUMBERING_PRESET_META,
  createPresetBlueprint,
  describeActiveBlueprintArabic,
  loadSavedNumberingBlueprint,
  saveNumberingBlueprint,
  subscribeToBlueprintChanges,
  type NumberingPresetId,
} from '../utils/numberingBlueprintStorage';
import type { CustomNumberingBlueprint } from '../../shared/docxNumberingRulesCore';
import { ConversionOptions, type DiagramExtractionMode } from '../types';
import { CustomSelect } from './ui';

interface DropzoneProps {
  onStartConversion: (files: File[], customOptions?: ConversionOptions) => void;
  isProcessing: boolean;
  isUploadingToServer?: boolean;
  conversionsBlockedMessage?: string | null;
  maxFileSizeMb?: number;
  onOpenNumberingStudio?: () => void;
}

function getFileTypeTag(file: File): string {
  const lower = file.name.toLowerCase();
  if (/\.docx?$/.test(lower)) return 'DOCX';
  if (/\.pdf$/.test(lower)) return 'PDF';
  return 'IMG';
}

export const Dropzone: React.FC<DropzoneProps> = ({
  onStartConversion,
  isProcessing,
  isUploadingToServer = false,
  conversionsBlockedMessage,
  maxFileSizeMb = 0,
  onOpenNumberingStudio,
}) => {
  const isBlocked = Boolean(conversionsBlockedMessage);
  const isDisabled = isProcessing || isBlocked;
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [usePageRange, setUsePageRange] = useState(false);
  const [rangeStart, setRangeStart] = useState<number>(1);
  const [rangeEnd, setRangeEnd] = useState<number>(35);
  const [diagramMode, setDiagramMode] = useState<DiagramExtractionMode>('auto');
  const [detectedPagesMap, setDetectedPagesMap] = useState<Record<string, number>>({});
  const [savedBlueprint, setSavedBlueprint] = useState<CustomNumberingBlueprint>(() =>
    loadSavedNumberingBlueprint()
  );
  const [showNumberingRules, setShowNumberingRules] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const diagramModeOptions = useMemo(
    () => [
      {
        value: 'auto' as DiagramExtractionMode,
        label: 'تلقائي (رسم متجهي SVG + اقتطاع ذكي)',
        description: 'يعيد رسم الأشكال الهندسية والفيزيائية بمتجهات حادة ويقتطع الصور المعقدة',
      },
      {
        value: 'svg' as DiagramExtractionMode,
        label: 'إعادة رسم متجهي (SVG) لكل الأشكال',
        description: 'مثالي لمسائل الاستاتيكا والهندسة والدوائر والرسوم التخطيطية',
      },
      {
        value: 'crop' as DiagramExtractionMode,
        label: 'اقتطاع الأشكال مباشرة من الصفحات الأصلية',
        description: 'يقص الرسومات والمخططات كما هي من الملف الأصلي مع تنظيف الخلفية',
      },
      {
        value: 'off' as DiagramExtractionMode,
        label: 'نصوص فقط (بدون رسومات)',
        description: 'للمستندات النصية البحتة التي لا تحتوي على أشكال هندسية أو صور',
      },
    ],
    []
  );

  useEffect(() => {
    return subscribeToBlueprintChanges((next) => setSavedBlueprint(next));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const pdfsToInspect = selectedFiles.filter((f) => {
      const key = `${f.name}_${f.size}`;
      const matchesPdf = f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf';
      return matchesPdf && detectedPagesMap[key] === undefined;
    });
    if (pdfsToInspect.length === 0) return;

    void Promise.all(
      pdfsToInspect.map(async (f) => {
        const key = `${f.name}_${f.size}`;
        const pages = await quickEstimatePdfPages(f);
        return { key, pages };
      })
    ).then((results) => {
      if (cancelled) return;
      const updates: Record<string, number> = {};
      for (const r of results) {
        if (r.pages && r.pages > 0) updates[r.key] = r.pages;
      }
      if (Object.keys(updates).length > 0) {
        setDetectedPagesMap((prev) => ({ ...prev, ...updates }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [selectedFiles, detectedPagesMap]);

  const fileEstimates = useMemo(() => {
    const activeRange = usePageRange
      ? { enabled: true, startPage: Math.max(1, rangeStart || 1), endPage: Math.max(rangeStart || 1, rangeEnd || 35) }
      : undefined;

    return selectedFiles.map((file) => {
      const key = `${file.name}_${file.size}`;
      const exactPages = detectedPagesMap[key] ?? null;
      return {
        key,
        exactPages,
        estimate: estimateFileConversionProfile({
          name: file.name,
          size: file.size,
          type: file.type,
          pageCount: exactPages,
          pageRange: activeRange,
        }),
      };
    });
  }, [selectedFiles, detectedPagesMap, usePageRange, rangeStart, rangeEnd]);

  const totalEstimatedSeconds = useMemo(
    () => fileEstimates.reduce((sum, item) => sum + item.estimate.estimatedSeconds, 0),
    [fileEstimates]
  );

  const getActiveOptions = (): ConversionOptions => {
    const opts: ConversionOptions = {
      quotaOptimization: 'maximum_savings',
      diagramMode,
    };
    if (usePageRange) {
      opts.pageRange = {
        enabled: true,
        startPage: Math.max(1, rangeStart || 1),
        endPage: Math.max(rangeStart || 1, rangeEnd || 35),
      };
    }
    return opts;
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const addValidFiles = (files: File[]) => {
    setErrorMessage(null);
    const valid: File[] = [];
    const oversized: string[] = [];
    const maxBytes = maxFileSizeMb > 0 ? maxFileSizeMb * 1024 * 1024 : 0;

    for (const file of files) {
      const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
      const isImg = file.type.startsWith('image/') || Boolean(file.name.match(/\.(png|jpe?g|bmp|webp|gif|svg)$/i));
      const isWord = file.name.toLowerCase().endsWith('.docx') || file.name.toLowerCase().endsWith('.doc') || file.type.includes('word') || file.type.includes('officedocument');

      if (isPdf || isImg || isWord) {
        if (maxBytes > 0 && file.size > maxBytes) {
          oversized.push(file.name);
        } else {
          valid.push(file);
        }
      }
    }

    if (oversized.length > 0) {
      setErrorMessage(
        `يتجاوز حجم الملف الحد الأقصى المسموح به (${maxFileSizeMb} MB): ${oversized.slice(0, 2).join('، ')}`
      );
      if (valid.length === 0) return;
    }

    if (valid.length === 0) {
      setErrorMessage('يرجى اختيار ملفات PDF أو مستندات Word (.docx) أو صور صالحة.');
      return;
    }

    setSelectedFiles((prev) => {
      const existingNames = new Set(prev.map((f) => `${f.name}_${f.size}`));
      const newUnique = valid.filter((f) => !existingNames.has(`${f.name}_${f.size}`));
      return [...prev, ...newUnique];
    });
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (isDisabled) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addValidFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      addValidFiles(Array.from(e.target.files));
      e.target.value = '';
    }
  };

  const removeFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const clearAllFiles = () => {
    setSelectedFiles([]);
    setErrorMessage(null);
  };

  const handleStart = () => {
    if (selectedFiles.length === 0 || isDisabled) return;
    const filesToConvert = [...selectedFiles];
    setSelectedFiles([]);
    onStartConversion(filesToConvert, getActiveOptions());
  };

  const pageRangeControls = (
    <div className="pt-3.5 border-t border-[#EAE5DC] dark:border-[#262420] text-right space-y-3">
      {/* Diagram & Scientific Illustration Mode */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[#F0ECE4] dark:border-[#23211E]">
        <div className="space-y-0.5">
          <span className="text-xs font-medium text-[#2F2C28] dark:text-[#E5E0D8] block">
            تحويل الرسومات والأشكال الهندسية
          </span>
          <span className="text-[11px] text-[#7C7569] dark:text-[#968F83] block">
            تُدمج تلقائياً داخل المعاينة وملف Word (.docx)
          </span>
        </div>
        <div className="sm:w-72 shrink-0">
          <CustomSelect
            value={diagramMode}
            onChange={(val) => setDiagramMode(val as DiagramExtractionMode)}
            options={diagramModeOptions}
            ariaLabel="وضع استخراج الرسومات والأشكال"
            size="sm"
          />
        </div>
      </div>

      <label className="flex items-center justify-between cursor-pointer text-xs font-medium text-[#2F2C28] dark:text-[#E5E0D8]">
        <span className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={usePageRange}
            onChange={(e) => setUsePageRange(e.target.checked)}
            className="w-3.5 h-3.5 rounded text-[#1B4D3E] focus:ring-[#1B4D3E] border-[#CFC8BC] dark:border-[#3E3B36] accent-[#1B4D3E]"
          />
          <span>تحديد نطاق صفحات (اختياري)</span>
        </span>
        <span className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
          يعمل مع المعالجة الخلفية أيضاً
        </span>
      </label>

      {usePageRange && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-[#5E584F] dark:text-[#A8A196]">
              <span>من</span>
              <input
                type="number"
                min={1}
                aria-label="من صفحة"
                value={rangeStart}
                onChange={(e) => setRangeStart(Math.max(1, parseInt(e.target.value, 10) || 1))}
                onBlur={() => setRangeEnd((prev) => Math.max(rangeStart, prev))}
                className="w-20 px-2.5 py-1 text-xs font-mono-code font-semibold bg-[#F6F4EF] dark:bg-[#111110] border border-[#DDD7CD] dark:border-[#2E2C28] rounded-md text-center text-[#171614] dark:text-[#F2EFE9] tabular-nums"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-[#5E584F] dark:text-[#A8A196]">
              <span>إلى</span>
              <input
                type="number"
                min={1}
                aria-label="إلى صفحة"
                value={rangeEnd}
                onChange={(e) => setRangeEnd(Math.max(1, parseInt(e.target.value, 10) || 1))}
                onBlur={() => setRangeEnd((prev) => Math.max(rangeStart, prev))}
                className="w-20 px-2.5 py-1 text-xs font-mono-code font-semibold bg-[#F6F4EF] dark:bg-[#111110] border border-[#DDD7CD] dark:border-[#2E2C28] rounded-md text-center text-[#171614] dark:text-[#F2EFE9] tabular-nums"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#7C7569] dark:text-[#968F83]">
            <button
              type="button"
              onClick={() => {
                setRangeStart(1);
                setRangeEnd(35);
              }}
              className="hover:text-[#1B4D3E] dark:hover:text-[#56A88B] cursor-pointer tabular-nums"
            >
              1–35
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                setRangeStart(36);
                setRangeEnd(70);
              }}
              className="hover:text-[#1B4D3E] dark:hover:text-[#56A88B] cursor-pointer tabular-nums"
            >
              36–70
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                setRangeStart(1);
                setRangeEnd(50);
              }}
              className="hover:text-[#1B4D3E] dark:hover:text-[#56A88B] cursor-pointer tabular-nums"
            >
              أول 50 صفحة
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Pre-Conversion Numbering Rules Bar */}
      <div className="pt-2.5 border-t border-[#F0ECE4] dark:border-[#23211E]">
        <button
          id="btn-toggle-preconversion-numbering"
          type="button"
          onClick={() => setShowNumberingRules((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 text-xs font-medium text-[#2F2C28] dark:text-[#E5E0D8] hover:text-[#171614] dark:hover:text-white cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <span>قواعد الترقيم المطبّقة عند التصدير إلى Word</span>
            <span className="text-[11px] font-semibold text-[#1B4D3E] dark:text-[#56A88B]">
              ({describeActiveBlueprintArabic(savedBlueprint)})
            </span>
          </span>
          {showNumberingRules ? (
            <ChevronUp className="w-3.5 h-3.5 text-[#7C7569]" strokeWidth={1.5} />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-[#7C7569]" strokeWidth={1.5} />
          )}
        </button>

        {showNumberingRules && (
          <div className="mt-2.5 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {NUMBERING_PRESET_META.map((preset) => {
                const isSelected = savedBlueprint.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      const next = saveNumberingBlueprint(
                        createPresetBlueprint(preset.id as NumberingPresetId)
                      );
                      setSavedBlueprint(next);
                    }}
                    className={`p-2.5 rounded-md border text-right transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#1B4D3E] dark:border-[#56A88B] bg-[#1B4D3E]/6 dark:bg-[#56A88B]/10'
                        : 'border-[#E5E0D8] dark:border-[#2A2825] bg-[#FAF8F4] dark:bg-[#141311] hover:border-[#B5AEA2] dark:hover:border-[#49453E]'
                    }`}
                  >
                    <p
                      className={`text-[11px] font-bold ${
                        isSelected
                          ? 'text-[#1B4D3E] dark:text-[#56A88B]'
                          : 'text-[#171614] dark:text-[#F2EFE9]'
                      }`}
                    >
                      {preset.shortLabel}
                    </p>
                    <p className="text-[10px] text-[#7C7569] dark:text-[#968F83] leading-snug">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
            {onOpenNumberingStudio && (
              <div className="flex items-center justify-between text-[11px] text-[#7C7569] dark:text-[#968F83] pt-0.5">
                <span>تريد قواعد مفصّلة لكل مستوى أو فحص ملف PDF/Word قبل التعديل؟</span>
                <button
                  type="button"
                  onClick={onOpenNumberingStudio}
                  className="font-semibold text-[#1B4D3E] dark:text-[#56A88B] hover:underline cursor-pointer shrink-0"
                >
                  فتح أداة ضبط الترقيم ←
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="w-full max-w-2xl mx-auto space-y-3.5">
      {conversionsBlockedMessage && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-[#F7F1E3] dark:bg-[#2A2315] border border-[#DFC99B] dark:border-[#5C4A22] text-[#7A541C] dark:text-[#E8C98A] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
          <div className="space-y-1 text-right">
            <p className="text-xs font-bold">التحويل متوقف مؤقتاً من قِبل الإدارة</p>
            <p className="text-xs opacity-90 leading-relaxed whitespace-pre-wrap">
              {conversionsBlockedMessage}
            </p>
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="p-3 rounded-lg bg-[#FAEEEB] dark:bg-[#2B1714] border border-[#E5B8AE] dark:border-[#5C2921] text-[#9F2B1D] dark:text-[#E68A7C] text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} />
          <span>{errorMessage}</span>
        </div>
      )}

      {isUploadingToServer && (
        <div
          role="status"
          aria-live="polite"
          className="px-3.5 py-2.5 rounded-lg bg-[#1B4D3E]/8 dark:bg-[#56A88B]/12 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 text-[#1B4D3E] dark:text-[#56A88B] text-xs font-medium"
        >
          جاري رفع الملفات إلى الخادم — يمكنك متابعة التقدم أعلاه وإضافة ملفات أخرى في الوقت ذاته.
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.docx,.doc,image/*,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={handleFileInput}
        className="hidden"
        id="unified-file-input"
      />

      {selectedFiles.length === 0 ? (
        <div className="bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2A2825] rounded-lg p-5 sm:p-7 space-y-5 transition-colors">
          <div
            id="pdf-dropzone-container"
            role="button"
            tabIndex={isDisabled ? -1 : 0}
            aria-disabled={isDisabled}
            aria-label="اسحب ملفات PDF أو Word أو الصور هنا أو اضغط لاختيار ملفات"
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => !isDisabled && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (!isDisabled && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`border border-dashed rounded-lg px-6 py-10 sm:py-12 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4D3E] ${
              isDisabled
                ? 'border-[#E5E0D8] dark:border-[#2A2825] bg-[#FAF8F4] dark:bg-[#141311] opacity-60 cursor-not-allowed'
                : isDragOver
                ? 'border-[#1B4D3E] dark:border-[#56A88B] bg-[#1B4D3E]/5 dark:bg-[#56A88B]/10 cursor-pointer'
                : 'border-[#CFC8BC] dark:border-[#3A3732] hover:border-[#171614] dark:hover:border-[#8E877C] cursor-pointer'
            }`}
          >
            <div className="flex flex-col items-center justify-center space-y-3">
              <h3 className="font-editorial text-lg sm:text-xl font-bold text-[#171614] dark:text-[#F2EFE9] tracking-tight">
                اسحب ملفات PDF أو Word أو الصور هنا
              </h3>
              <p className="text-xs sm:text-sm text-[#5E584F] dark:text-[#A19A8F] max-w-md mx-auto leading-relaxed">
                تفريغ وتنسيق دقيق إلى Word (.docx) مع حفظ الشعر العربي، الآيات بالرسم العثماني، الجداول، والخطوط السفلية
              </p>

              <div className="pt-2">
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!isDisabled) fileInputRef.current?.click();
                  }}
                  className="px-5 py-2.5 bg-[#171614] dark:bg-[#F2EFE9] hover:bg-[#2E2B27] dark:hover:bg-[#DFDBD2] text-[#F6F4EF] dark:text-[#141311] text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  اختيار ملفات من جهازك
                </button>
              </div>

              <p className="pt-1 text-[11px] text-[#8A8275] dark:text-[#7E786E] tabular-nums">
                معالجة خلفية مستمرة على الخادم حتى بعد إغلاق المتصفح
                {maxFileSizeMb > 0 ? ` · الحد الأقصى ${maxFileSizeMb} MB` : ''}
              </p>
            </div>
          </div>

          {pageRangeControls}
        </div>
      ) : (
        <div
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`bg-white dark:bg-[#181715] border rounded-lg p-5 sm:p-6 space-y-4 transition-colors ${
            isDragOver
              ? 'border-[#1B4D3E] dark:border-[#56A88B] bg-[#1B4D3E]/5 dark:bg-[#56A88B]/8'
              : 'border-[#E5E0D8] dark:border-[#2A2825]'
          }`}
        >
          <div className="flex items-center justify-between pb-3 border-b border-[#EAE5DC] dark:border-[#262420]">
            <div>
              <h3 className="font-bold text-sm text-[#171614] dark:text-[#F2EFE9] tabular-nums">
                {selectedFiles.length === 1
                  ? 'الملف المختار للتحويل'
                  : `الملفات المختارة (${selectedFiles.length})`}
              </h3>
              <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] mt-0.5 flex flex-wrap items-center gap-1.5 tabular-nums">
                <span>تحويل متواصل على الخادم مع حفظ تلقائي لكل صفحة</span>
                {totalEstimatedSeconds > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#1B4D3E] dark:text-[#56A88B]">
                      <Clock className="w-3 h-3 shrink-0" strokeWidth={1.5} />
                      <span>الوقت الإجمالي المتوقع: {formatEtaArabic(totalEstimatedSeconds)}</span>
                    </span>
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                disabled={isDisabled}
                onClick={() => !isDisabled && fileInputRef.current?.click()}
                className="font-semibold text-[#1B4D3E] dark:text-[#56A88B] hover:underline cursor-pointer disabled:opacity-50"
              >
                إضافة ملفات
              </button>
              <span className="text-[#CFC8BC] dark:text-[#3E3B36]" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={clearAllFiles}
                className="font-medium text-[#7C7569] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] cursor-pointer"
                aria-label="مسح كافة الملفات المختارة"
              >
                مسح الكل
              </button>
            </div>
          </div>

          <div className="divide-y divide-[#F0ECE4] dark:divide-[#24221F] max-h-64 overflow-y-auto">
            {selectedFiles.map((file, idx) => {
              const metaEst = fileEstimates[idx];
              return (
                <div
                  key={`${file.name}_${file.size}_${idx}`}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-baseline gap-2.5 min-w-0">
                      <span className="text-[10px] font-mono-code font-semibold text-[#8A8275] dark:text-[#7E786E] shrink-0 w-9">
                        {getFileTypeTag(file)}
                      </span>
                      <p
                        className="text-xs sm:text-sm font-medium text-[#171614] dark:text-[#F2EFE9] truncate"
                        title={file.name}
                      >
                        {file.name}
                      </p>
                      <span className="text-[11px] text-[#8A8275] dark:text-[#7E786E] font-mono-code tabular-nums shrink-0">
                        {formatBytes(file.size)}
                      </span>
                    </div>
                    {metaEst && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#7C7569] dark:text-[#968F83] pr-11 tabular-nums">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#1B4D3E] dark:text-[#56A88B]">
                          <Clock className="w-3 h-3 shrink-0" strokeWidth={1.5} />
                          <span>الوقت المتوقع: {metaEst.estimate.formattedEstimate}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {metaEst.exactPages
                            ? `${metaEst.exactPages} صفحة`
                            : `~${metaEst.estimate.estimatedPages} صفحة`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#8A8275] dark:text-[#7E786E]">
                          {metaEst.estimate.modeHintArabic}
                        </span>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => removeFile(idx)}
                    className="p-1 text-[#8A8275] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] transition-colors cursor-pointer shrink-0"
                    title="إزالة الملف"
                    aria-label={`إزالة الملف ${file.name}`}
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              );
            })}
          </div>

          {pageRangeControls}

          {selectedFiles.some(
            (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|tiff?)$/i.test(f.name)
          ) && (
            <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
              تُحسّن الصور الممسوحة ضوئياً وتُزال الظلال غير المتساوية تلقائياً قبل استخراج النص.
            </p>
          )}

          <div className="pt-1">
            <button
              id="btn-start-convert-main"
              type="button"
              onClick={handleStart}
              disabled={isDisabled}
              className="w-full py-2.5 px-5 bg-[#171614] dark:bg-[#F2EFE9] hover:bg-[#2E2B27] dark:hover:bg-[#DFDBD2] text-[#F6F4EF] dark:text-[#141311] text-sm font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-50"
            >
              {selectedFiles.length === 1
                ? 'بدء التحويل إلى وورد (.docx)'
                : `بدء تحويل (${selectedFiles.length}) ملفات إلى وورد (.docx)`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
