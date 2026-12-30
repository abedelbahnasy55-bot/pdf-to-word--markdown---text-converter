import React, { useRef, useState, DragEvent, ChangeEvent } from 'react';
import {
  Loader2,
  Layers,
  FileText,
  Clock,
  XCircle,
  CheckCircle2,
  FileCheck,
  BookOpen,
  Check,
  ShieldCheck,
  AlertTriangle,
  Play,
  Eye,
  BookCheck,
  LayoutGrid,
  FileImage,
  Plus,
  UploadCloud,
} from 'lucide-react';
import { ConversionProgress, StageStatus, ProcessingStageId } from '../types';
import { createInitialStages } from '../utils/pipelineStages';
import {
  calculatePrecisionFileEta,
  createInitialPrecisionFileEtaState,
  type PrecisionFileEtaState,
} from '../utils/etaCalculator';

export interface QueuedFileSummary {
  id: string;
  name: string;
  size: number;
  status: 'pending' | 'processing' | 'done' | 'error';
  progress?: number;
}

interface ProcessingOverlayProps {
  fileName: string;
  progress?: ConversionProgress | null;
  onCancel?: () => void;
  isPausedError?: boolean;
  pausedErrorMessage?: string;
  onRetryResume?: () => void;
  onViewPartialResult?: () => void;
  onAddFiles?: (files: File[]) => void;
  queueItems?: QueuedFileSummary[];
}

export const ProcessingOverlay: React.FC<ProcessingOverlayProps> = ({
  fileName,
  progress,
  onCancel,
  isPausedError = false,
  pausedErrorMessage,
  onRetryResume,
  onViewPartialResult,
  onAddFiles,
  queueItems,
}) => {
  const isChunked = Boolean(progress && progress.totalChunks > 1);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles?.(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onAddFiles?.(Array.from(e.target.files));
      e.target.value = '';
    }
  };

  const startTimeRef = React.useRef<number>(Date.now());
  const lastStatusUpdateTimeRef = React.useRef<number>(Date.now());
  const [elapsedSec, setElapsedSec] = React.useState(0);
  const [secondsSinceLastUpdate, setSecondsSinceLastUpdate] = React.useState(0);
  const etaStateRef = React.useRef<PrecisionFileEtaState>(createInitialPrecisionFileEtaState());

  React.useEffect(() => {
    lastStatusUpdateTimeRef.current = Date.now();
    setSecondsSinceLastUpdate(0);
  }, [progress?.percentage, progress?.currentChunk, progress?.phase, progress?.statusMessage]);

  React.useEffect(() => {
    startTimeRef.current = Date.now();
    lastStatusUpdateTimeRef.current = Date.now();
    etaStateRef.current = createInitialPrecisionFileEtaState();
    setElapsedSec(0);
    setSecondsSinceLastUpdate(0);
    const interval = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startTimeRef.current) / 1000));
      setSecondsSinceLastUpdate(Math.floor((Date.now() - lastStatusUpdateTimeRef.current) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [fileName]);

  const activeFileSize = React.useMemo(() => {
    const match = queueItems?.find((q) => q.status === 'processing' || q.name === fileName);
    return match?.size;
  }, [queueItems, fileName]);

  const etaInfo = React.useMemo(() => {
    const { eta, nextState } = calculatePrecisionFileEta(
      {
        percentage: progress?.percentage ?? 5,
        elapsedSeconds: elapsedSec,
        totalPages: progress?.totalPages || progress?.preFlightReport?.totalPages,
        currentChunk: progress?.currentChunk,
        totalChunks: progress?.totalChunks,
        hasTextLayer:
          typeof progress?.preFlightReport?.hasTextLayer === 'boolean'
            ? progress.preFlightReport.hasTextLayer
            : progress?.canDirectExtract,
        fileSize: activeFileSize,
        fileName,
        isRateLimited: progress?.isRateLimited,
        rateLimitCountdownSec: progress?.rateLimitCountdownSec,
      },
      etaStateRef.current
    );
    etaStateRef.current = nextState;
    return eta;
  }, [
    progress?.percentage,
    progress?.totalPages,
    progress?.preFlightReport?.totalPages,
    progress?.preFlightReport?.hasTextLayer,
    progress?.canDirectExtract,
    progress?.currentChunk,
    progress?.totalChunks,
    progress?.isRateLimited,
    progress?.rateLimitCountdownSec,
    activeFileSize,
    fileName,
    elapsedSec,
  ]);

  const isLikelyEnglish = React.useMemo(() => {
    if (fileName && /[a-zA-Z]{3,}/.test(fileName) && !/[\u0600-\u06FF]/.test(fileName)) {
      return true;
    }
    return false;
  }, [fileName]);

  const stages: StageStatus[] = React.useMemo(() => {
    if (progress?.stages && progress.stages.length > 0) {
      return progress.stages;
    }
    const active =
      progress?.activeStage ||
      (progress?.phase === 'reading' || progress?.phase === 'splitting'
        ? 'extraction'
        : progress?.percentage && progress.percentage > 85
        ? 'finalizing'
        : progress?.percentage && progress.percentage > 60
        ? 'grammar'
        : progress?.percentage && progress.percentage > 35
        ? 'contextual'
        : 'extraction');
    return createInitialStages(active, isLikelyEnglish);
  }, [
    progress?.stages,
    progress?.activeStage,
    progress?.phase,
    progress?.percentage,
    isLikelyEnglish,
  ]);

  const getStageIcon = (id: ProcessingStageId, status: string) => {
    if (status === 'completed') {
      return <Check className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />;
    }
    if (status === 'in_progress') {
      return <Loader2 className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B] animate-spin" />;
    }
    switch (id) {
      case 'image_denoise':
        return <FileImage className="w-4 h-4 text-[#7C7569] dark:text-[#968F83]" />;
      case 'extraction':
        return <FileText className="w-4 h-4 text-[#968F83]" />;
      case 'contextual':
        return <BookOpen className="w-4 h-4 text-[#968F83]" />;
      case 'grammar':
        return <FileCheck className="w-4 h-4 text-[#968F83]" />;
      case 'structural':
        return <ShieldCheck className="w-4 h-4 text-[#968F83]" />;
      case 'quranic_verification':
        return <BookCheck className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />;
      case 'layout_integrity':
        return <LayoutGrid className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" strokeWidth={1.5} />;
      case 'finalizing':
      default:
        return <Layers className="w-4 h-4 text-[#968F83]" />;
    }
  };

  const getStageBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1B4D3E] dark:text-[#56A88B] bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 px-2 py-0.5 rounded-md">
            <Check className="w-3 h-3" />
            <span>مكتمل</span>
          </span>
        );
      case 'in_progress':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1B4D3E] dark:text-[#56A88B] bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 px-2.5 py-0.5 rounded-md">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>قيد التنفيذ</span>
          </span>
        );
      case 'pending':
      default:
        return (
          <span className="text-[11px] font-medium text-[#968F83] dark:text-[#7C7569] bg-[#EFECE5] dark:bg-[#1C1B18] px-2 py-0.5 rounded-md">
            في الانتظار
          </span>
        );
    }
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative w-full max-w-xl mx-auto p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] shadow-lg text-center space-y-5 transition-colors ${
        isDragOver ? 'ring-4 ring-[#1B4D3E]/40 border-[#1B4D3E]/25' : ''
      }`}
    >
      {isDragOver && (
        <div className="absolute inset-0 bg-[#1B4D3E]/95 text-white rounded-2xl z-40 flex flex-col items-center justify-center gap-3 backdrop-blur-xs p-6">
          <UploadCloud className="w-12 h-12 text-white" />
          <h4 className="text-base sm:text-lg font-bold">
            أفلت الملفات هنا لإضافتها مباشرة إلى طابور التحويل
          </h4>
          <p className="text-xs text-[#E7F0EC] font-medium">
            سيتم إدراجها فوراً وتحويلها بالتتابع بعد الملف الحالي دون انقطاع
          </p>
        </div>
      )}

      <div className="flex flex-col items-center gap-3">
        <div
          className={`relative w-12 h-12 rounded-xl flex items-center justify-center transition-colors ${
            isPausedError
              ? 'bg-[#9A6B26] text-white'
              : progress?.isRateLimited
              ? 'bg-[#4C4740] text-white'
              : 'bg-[#1B4D3E] text-white'
          }`}
        >
          {isPausedError ? (
            <AlertTriangle className="w-6 h-6" />
          ) : progress?.isRateLimited ? (
            <Clock className="w-6 h-6 animate-spin" />
          ) : (
            <Loader2 className="w-6 h-6 animate-spin" />
          )}

          {isChunked && progress && (
            <span className="absolute -bottom-1 -start-1 bg-[#171614] text-white text-[10px] font-bold px-1.5 py-0.2 rounded border border-white dark:border-[#141720] tabular-nums">
              {progress.currentChunk}/{progress.totalChunks}
            </span>
          )}
        </div>

        <div className="space-y-1">
          <h3 className="text-base sm:text-lg font-bold text-[#171614] dark:text-[#F2EFE9]">
            {isPausedError
              ? 'توقف مؤقت أثناء التحويل'
              : progress?.isRateLimited
              ? 'تنظيم تلقائي لتوقيت الطلبات'
              : 'جاري تحويل وتنسيق الملف...'}
          </h3>
          <p className="text-xs text-[#5E584F] dark:text-[#C5BEB3] truncate max-w-sm mx-auto font-mono bg-[#FAF8F4] dark:bg-[#191E2A] py-1 px-3 rounded-lg border border-[#E5E0D8] dark:border-[#252B3B]">
            {fileName}
          </p>
        </div>
      </div>

      {progress?.preFlightReport && (
        <div className="p-3.5 rounded-xl bg-[#FAF8F4] dark:bg-[#191E2A] border border-[#E5E0D8] dark:border-[#252B3B] text-right space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
              <span>الفحص الاستباقي للوثيقة</span>
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B]">
              {progress.preFlightReport.hasTextLayer ? 'طبقة نصية سليمة' : 'مسح ضوئي'}
            </span>
          </div>
          <p className="text-[11px] text-[#4C4740] dark:text-[#C5BEB3] leading-relaxed">
            {progress.preFlightReport.summaryArabic}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1 text-[10px] text-[#7C7569] dark:text-[#968F83] font-mono tabular-nums">
            <span>الصفحات: {progress.preFlightReport.totalPages}</span>
            <span>·</span>
            <span>كثافة الحروف: ~{progress.preFlightReport.avgCharsPerPage}/صفحة</span>
          </div>
        </div>
      )}

      {onAddFiles && (
        <div className="space-y-3 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-2.5 px-4 bg-[#FAF8F4] dark:bg-[#191E2A] hover:bg-[#EFECE5] dark:hover:bg-[#2A2825] border border-[#E5E0D8] dark:border-[#2E2C28] text-[#2E2B27] dark:text-[#E5E0D8] text-xs sm:text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
              <span>إضافة ملفات أخرى للتحويل بالتتابع</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.doc,image/*,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFileInput}
              className="hidden"
            />
          </div>

          {queueItems && queueItems.length > 1 && (
            <div className="p-3.5 bg-[#FAF8F4] dark:bg-[#191E2A] border border-[#E5E0D8] dark:border-[#252B3B] rounded-xl text-right space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-[#2E2B27] dark:text-[#F2EFE9] border-b border-[#E5E0D8]/80 dark:border-[#252B3B] pb-2">
                <span className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#1B4D3E] dark:text-[#56A88B]" />
                  <span>طابور التحويل الجاري ({queueItems.length} ملفات)</span>
                </span>
                <span className="text-[11px] text-[#1B4D3E] dark:text-[#56A88B] font-bold tabular-nums">
                  {queueItems.filter((q) => q.status === 'done').length} من {queueItems.length} مكتمل
                </span>
              </div>

              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {queueItems.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className={`p-2 rounded-lg text-xs flex items-center justify-between gap-2 border transition-colors ${
                      item.status === 'processing'
                        ? 'bg-[#1B4D3E]/10 dark:bg-[#56A88B]/15 border-[#1B4D3E]/25 dark:border-[#56A88B]/30 font-bold text-[#171614] dark:text-[#56A88B]'
                        : item.status === 'done'
                        ? 'bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 border-[#1B4D3E]/25 dark:border-[#56A88B]/25 text-[#171614] dark:text-[#56A88B]'
                        : 'bg-white dark:bg-[#141720] border-[#E5E0D8] dark:border-[#252B3B] text-[#5E584F] dark:text-[#C5BEB3]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded bg-[#EFECE5] dark:bg-[#1C1B18] text-[#4C4740] dark:text-[#E5E0D8] flex items-center justify-center text-[10px] font-bold shrink-0 tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="truncate max-w-[200px] sm:max-w-[280px]" title={item.name}>
                        {item.name}
                      </span>
                    </div>

                    <div className="shrink-0 tabular-nums">
                      {item.status === 'processing' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#1B4D3E] dark:text-[#56A88B]">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>{item.progress || progress?.percentage || 0}%</span>
                        </span>
                      ) : item.status === 'done' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#1B4D3E] dark:text-[#56A88B]">
                          <Check className="w-3 h-3" />
                          <span>مكتمل</span>
                        </span>
                      ) : (
                        <span className="text-[10px] text-[#7C7569] dark:text-[#968F83]">في الانتظار</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {progress?.isRateLimited && (
        <div className="p-4 rounded-xl bg-[#F7F1E3] dark:bg-[#2A2315] border border-[#DFC99B] dark:border-[#5C4A22] text-right space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#7A541C] dark:text-[#E8C98A] font-bold text-xs sm:text-sm">
              <Clock className="w-4 h-4 text-[#7A541C] dark:text-[#E8C98A] animate-spin" />
              <span>استئناف مجدول للحفاظ على ثبات الخدمة</span>
            </div>
            <span className="px-2 py-0.5 rounded bg-[#EED9AE] dark:bg-[#2A2315] text-[#4D340F] dark:text-[#E8C98A] text-xs font-mono font-bold tabular-nums">
              خلال {progress.rateLimitCountdownSec || 15} ث
            </span>
          </div>
          <p className="text-xs text-[#7A541C] dark:text-[#E8C98A]/90 leading-relaxed">
            كافة الصفحات المنجزة محفوظة بالكامل، وتُستكمل بقية الصفحات تلقائياً من آخر نقطة.
          </p>
        </div>
      )}

      {isPausedError && (
        <div className="p-4 rounded-xl bg-[#F7F1E3] dark:bg-[#2A2315] border border-[#DFC99B] dark:border-[#5C4A22] text-right space-y-3">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-[#4D340F] dark:text-[#E8C98A] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-[#7A541C] dark:text-[#E8C98A]" />
              <span>سبب التوقف المؤقت</span>
            </h4>
            <p className="text-xs text-[#7A541C] dark:text-[#E8C98A]/90 leading-relaxed bg-white/80 dark:bg-[#141720] p-2.5 rounded-lg border border-[#DFC99B] dark:border-[#2E2C28]">
              {pausedErrorMessage ||
                progress?.pausedErrorMessage ||
                'حدث توقف مؤقت. تم حفظ كل الصفحات المنجزة بنجاح.'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            {onRetryResume && (
              <button
                id="btn-resume-conversion"
                type="button"
                onClick={onRetryResume}
                className="flex-1 py-2.5 px-4 bg-[#1B4D3E] hover:bg-[#153D31] text-white text-xs sm:text-sm font-bold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>استئناف المعالجة</span>
              </button>
            )}

            {onViewPartialResult && (
              <button
                id="btn-view-partial-result"
                type="button"
                onClick={onViewPartialResult}
                className="py-2.5 px-4 bg-white dark:bg-[#171B26] hover:bg-[#FAF8F4] dark:hover:bg-[#2A2825] text-[#1B4D3E] dark:text-[#56A88B] text-xs sm:text-sm font-bold rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                <span>عرض المنجز</span>
              </button>
            )}

            {onCancel && (
              <button
                id="btn-cancel-paused"
                type="button"
                onClick={onCancel}
                className="py-2.5 px-3 bg-[#EFECE5] dark:bg-[#1C1B18] hover:bg-[#E5E0D8] dark:hover:bg-[#2A2825] text-[#4C4740] dark:text-[#C5BEB3] text-xs font-semibold rounded-lg cursor-pointer"
              >
                إلغاء والعودة
              </button>
            )}
          </div>
        </div>
      )}

      {progress && (
        <div className="space-y-3 bg-[#FAF8F4] dark:bg-[#191E2A] p-4 rounded-xl border border-[#E5E0D8] dark:border-[#252B3B]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-bold text-[#4C4740] dark:text-[#E5E0D8]">
            <div className="flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B] shrink-0" />
              <span>التقدم الإجمالي:</span>
              <span className="text-[#1B4D3E] dark:text-[#56A88B] text-sm font-extrabold ms-1 tabular-nums">
                {progress.percentage}%
              </span>
              {progress.totalPages > 0 && (
                <span className="text-[11px] font-medium text-[#7C7569] dark:text-[#968F83] tabular-nums">
                  ({progress.startPage && progress.endPage ? `ص ${progress.startPage}–${progress.endPage} من ` : ''}{progress.totalPages} صفحة)
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 self-start sm:self-auto bg-white dark:bg-[#141720] py-1 px-2.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] text-[11px]">
              <Clock className="w-3.5 h-3.5 text-[#1B4D3E] dark:text-[#56A88B] shrink-0" />
              <span className="text-[#7C7569] dark:text-[#968F83] font-semibold">المتبقي:</span>
              <span className="font-bold text-[#171614] dark:text-[#F2EFE9] font-mono tabular-nums">
                {etaInfo.formattedEta}
              </span>
              {etaInfo.estimatedFinishClock !== 'الآن' && (
                <span className="text-[10px] text-[#968F83] dark:text-[#7C7569] tabular-nums">
                  (ينتهي ~{etaInfo.estimatedFinishClock})
                </span>
              )}
            </div>
          </div>

          <div
            dir="rtl"
            className="w-full bg-[#E5E0D8] dark:bg-[#2A2825] rounded-full h-2.5 overflow-hidden flex"
          >
            <div
              className="bg-[#1B4D3E] h-full rounded-full transition-all duration-300"
              style={{ width: `${Math.max(5, progress.percentage)}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7C7569] dark:text-[#968F83] pt-1.5 border-t border-[#E5E0D8]/60 dark:border-[#252B3B] tabular-nums">
            <span>
              المعدل: <strong className="text-[#2E2B27] dark:text-[#E5E0D8]">{etaInfo.paceLabel}</strong>
            </span>
            <span>
              المنقضي:{' '}
              <strong className="text-[#2E2B27] dark:text-[#E5E0D8] font-mono">
                {Math.floor(elapsedSec / 60)}:{(elapsedSec % 60).toString().padStart(2, '0')}
              </strong>
              {' · '}
              آخر تحديث:{' '}
              <strong className="text-[#2E2B27] dark:text-[#E5E0D8]">
                {secondsSinceLastUpdate < 5
                  ? 'منذ لحظات'
                  : secondsSinceLastUpdate < 60
                  ? `منذ ${secondsSinceLastUpdate} ث`
                  : `منذ ${Math.floor(secondsSinceLastUpdate / 60)} د`}
              </strong>
            </span>
          </div>

          <p className="text-[10px] text-[#968F83] dark:text-[#7C7569] text-right">
            {etaInfo.confidenceLabel}
          </p>
        </div>
      )}

      <div className="space-y-2.5 text-right">
        <div className="flex items-center justify-between text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8] border-b border-[#EFECE5] dark:border-[#2A2825] pb-2">
          <span>مراحل المعالجة والتحقق</span>
          <span className="text-[#968F83] dark:text-[#7C7569] font-normal text-[11px]">
            متابعة مباشرة
          </span>
        </div>

        <div className="space-y-2">
          {stages.map((stage) => {
            const isCurrent = stage.status === 'in_progress';
            const isDone = stage.status === 'completed';

            return (
              <div
                key={stage.id}
                className={`p-3 rounded-xl border transition-colors ${
                  isCurrent
                    ? 'bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 border-[#1B4D3E]/25 dark:border-[#56A88B]/40'
                    : isDone
                    ? 'bg-[#1B4D3E]/40 dark:bg-[#56A88B]/10 border-[#1B4D3E]/25 dark:border-[#56A88B]/25'
                    : 'bg-white dark:bg-[#141720] border-[#EFECE5] dark:border-[#2A2825] opacity-65'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        isDone
                          ? 'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/20'
                          : isCurrent
                          ? 'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/20'
                          : 'bg-[#EFECE5] dark:bg-[#1C1B18]'
                      }`}
                    >
                      {getStageIcon(stage.id, stage.status)}
                    </div>
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-bold truncate ${
                          isCurrent
                            ? 'text-[#171614] dark:text-[#56A88B]'
                            : isDone
                            ? 'text-[#171614] dark:text-[#56A88B]'
                            : 'text-[#5E584F] dark:text-[#C5BEB3]'
                        }`}
                      >
                        {stage.title}
                      </p>
                      <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] leading-tight">
                        {stage.subtitle}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0">{getStageBadge(stage.status)}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {onCancel && (
        <button
          id="btn-cancel-processing"
          type="button"
          onClick={onCancel}
          className="w-full py-2.5 px-4 bg-[#EFECE5] dark:bg-[#1C1B18] hover:bg-[#FAEEEB] dark:hover:bg-[#3A1F1A] text-[#4C4740] dark:text-[#C5BEB3] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] text-xs font-bold rounded-xl transition-colors border border-[#E5E0D8] dark:border-[#2E2C28] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <XCircle className="w-4 h-4" />
          <span>إلغاء العملية والعودة</span>
        </button>
      )}

      <div className="pt-1 border-t border-[#EFECE5] dark:border-[#2A2825] flex items-center justify-center gap-2 text-[11px] text-[#968F83] dark:text-[#7C7569]">
        <CheckCircle2 className="w-3.5 h-3.5 text-[#1B4D3E]" />
        <span>تطابق معياري للنصوص والجداول والرسم العثماني</span>
      </div>
    </div>
  );
};
