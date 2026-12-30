import React from 'react';
import {
  CheckCircle2,
  Download,
  RefreshCw,
  Eye,
  StopCircle,
  FileText,
  Plus,
  Clock,
  Layers,
  Trash2,
  X,
  UploadCloud,
  ArrowDownToLine,
  Check,
  Search,
  Play,
  FolderDown,
} from 'lucide-react';
import type { ConversionResult } from '../types';
import type { BatchFileItem, BatchFilterTab } from '../model/batch';
import type { BatchEtaInfo } from '../utils/etaCalculator';
import {
  estimateFileConversionProfile,
  formatDurationCompactArabic,
} from '../utils/etaCalculator';
import { formatBytes } from '../utils/historyStorage';
import { formatRelativeTime } from '../utils/timeFormatter';
import { BatchQueueProgressVisual } from './BatchQueueProgressVisual';

interface BatchQueuePanelProps {
  batchQueue: BatchFileItem[];
  isBatchRunning: boolean;
  isBatchFinished: boolean;
  autoRetryBatch: boolean;
  onChangeAutoRetry: (checked: boolean) => void;
  batchEta: BatchEtaInfo | null;
  batchFilterTab: BatchFilterTab;
  onChangeFilterTab: (tab: BatchFilterTab) => void;
  batchSearchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  zipIncludeSources: boolean;
  onChangeZipIncludeSources: (checked: boolean) => void;
  isBatchDragOver: boolean;
  onChangeBatchDragOver: (over: boolean) => void;
  justAddedCount: number | null;
  onDismissJustAdded: () => void;
  nowTimestamp: number;
  addMoreFilesInputRef: React.RefObject<HTMLInputElement | null>;
  onAddFiles: (files: File[]) => void;
  onStopBatch: () => void;
  onResetBatch: () => void;
  onDownloadCompletedSoFar: () => void;
  onDownloadRemainingUnDownloaded: () => void;
  onDownloadFullBatchZip: () => void;
  onExportRemainingManifest: () => void;
  onResumeRemainingBatch: () => void;
  onRetryAllFailed: () => void;
  onRemoveQueueItem: (itemId: string) => void;
  onDownloadSingleDocx: (res: ConversionResult, fileName: string, itemId?: string) => void;
  onViewBatchItemResult: (res: ConversionResult) => void;
  onRetryBatchItem: (itemId: string) => void;
}

export const BatchQueuePanel: React.FC<BatchQueuePanelProps> = ({
  batchQueue,
  isBatchRunning,
  isBatchFinished,
  autoRetryBatch,
  onChangeAutoRetry,
  batchEta,
  batchFilterTab,
  onChangeFilterTab,
  batchSearchQuery,
  onChangeSearchQuery,
  zipIncludeSources,
  onChangeZipIncludeSources,
  isBatchDragOver,
  onChangeBatchDragOver,
  justAddedCount,
  onDismissJustAdded,
  nowTimestamp,
  addMoreFilesInputRef,
  onAddFiles,
  onStopBatch,
  onResetBatch,
  onDownloadCompletedSoFar,
  onDownloadRemainingUnDownloaded,
  onDownloadFullBatchZip,
  onExportRemainingManifest,
  onResumeRemainingBatch,
  onRetryAllFailed,
  onRemoveQueueItem,
  onDownloadSingleDocx,
  onViewBatchItemResult,
  onRetryBatchItem,
}) => {
  const batchTotalCount = batchQueue.length;
  const batchDoneCount = batchQueue.filter((b) => b.status === 'done').length;
  const batchUndownloadedCount = batchQueue.filter((b) => b.status === 'done' && !b.isDownloaded).length;
  const batchPendingCount = batchQueue.filter((b) => b.status === 'pending').length;
  const batchProcessingCount = batchQueue.filter((b) => b.status === 'processing').length;
  const batchErrorCount = batchQueue.filter((b) => b.status === 'error').length;
  const batchRemainingCount = batchPendingCount + batchProcessingCount + batchErrorCount;

  const filteredBatchQueue = batchQueue.filter((item) => {
    if (batchSearchQuery.trim() && !item.name.toLowerCase().includes(batchSearchQuery.trim().toLowerCase())) {
      return false;
    }
    if (batchFilterTab === 'done') return item.status === 'done';
    if (batchFilterTab === 'undownloaded') return item.status === 'done' && !item.isDownloaded;
    if (batchFilterTab === 'pending') return item.status === 'pending' || item.status === 'processing';
    if (batchFilterTab === 'error') return item.status === 'error';
    return true;
  });

  return (
    <div
      onDragEnter={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onChangeBatchDragOver(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onChangeBatchDragOver(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onChangeBatchDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onChangeBatchDragOver(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          onAddFiles(Array.from(e.dataTransfer.files));
        }
      }}
      className={`relative bg-white dark:bg-[#141720] border rounded-2xl p-5 sm:p-6 shadow-sm space-y-5 animate-fadeIn transition-colors ${
        isBatchDragOver
          ? 'border-[#1B4D3E]/25 ring-4 ring-[#1B4D3E]/20 bg-[#1B4D3E]/20 dark:bg-[#56A88B]/10'
          : 'border-[#E5E0D8] dark:border-[#2A2825]'
      }`}
    >
      {/* Drag over overlay */}
      {isBatchDragOver && (
        <div className="absolute inset-0 bg-[#1B4D3E]/95 text-[#F6F4EF] rounded-2xl z-30 flex flex-col items-center justify-center gap-2 backdrop-blur-2xs animate-fadeIn pointer-events-none">
          <UploadCloud className="w-12 h-12 text-[#F6F4EF]" strokeWidth={1.5} />
          <h4 className="text-base sm:text-lg font-bold">أفلت الملفات هنا لإضافتها للمعالجة</h4>
          <p className="text-xs text-[#E7F0EC] font-medium">سيتم إدراجها فوراً وتحويلها بالتتابع</p>
        </div>
      )}

      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#EFECE5] dark:border-[#2A2825]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {isBatchRunning ? (
              <span className="px-2.5 py-1 rounded-lg bg-[#1B4D3E]/8 dark:bg-[#56A88B]/20 text-[#1B4D3E] dark:text-[#56A88B] text-xs font-bold flex items-center gap-1.5 tabular-nums">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>
                  جاري التحويل (
                  {batchQueue.findIndex((b) => b.status === 'processing') !== -1
                    ? batchQueue.findIndex((b) => b.status === 'processing') + 1
                    : batchDoneCount + 1}{' '}
                  من {batchTotalCount})
                </span>
              </span>
            ) : (isBatchFinished || (batchDoneCount === batchTotalCount && batchTotalCount > 0)) ? (
              <span className="px-2.5 py-1 rounded-lg bg-[#1B4D3E]/8 dark:bg-[#56A88B]/20 text-[#1B4D3E] dark:text-[#56A88B] text-xs font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#1B4D3E] dark:text-[#56A88B]" />
                <span>اكتملت معالجة كافة الكتب بنجاح</span>
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-lg bg-[#EFECE5] dark:bg-[#1C1B18] text-[#4C4740] dark:text-[#C5BEB3] text-xs font-bold flex items-center gap-1.5 tabular-nums">
                <Layers className="w-3.5 h-3.5 text-[#1B4D3E] dark:text-[#56A88B]" />
                <span>دفعة الكتب المحفوظة ({batchTotalCount})</span>
              </span>
            )}
            <span className="text-xs text-[#7C7569] dark:text-[#968F83] font-semibold tabular-nums">
              {batchDoneCount} من {batchTotalCount} مكتمل • {batchUndownloadedCount} لم يُحمَّل بعد
            </span>
          </div>
          <h3 className="text-base sm:text-lg font-extrabold text-[#171614] dark:text-[#F2EFE9] mt-1">
            {isBatchRunning ? 'المعالجة جارية بالتتابع...' : 'ملفات وكتب Word الجاهزة للتحميل والتفريغ'}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label
            htmlFor="batch-auto-retry"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#4C4740] dark:text-[#C5BEB3] bg-[#FAF8F4] dark:bg-[#1C1B18] hover:bg-[#EFECE5] dark:hover:bg-[#2A2825] px-3 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] cursor-pointer select-none transition-colors"
            title="إعادة إدراج الملفات المتعثرة تلقائياً"
          >
            <input
              type="checkbox"
              id="batch-auto-retry"
              checked={autoRetryBatch}
              onChange={(e) => onChangeAutoRetry(e.target.checked)}
              className="w-4 h-4 rounded text-[#1B4D3E] focus:ring-[#1B4D3E]/35 border-[#DDD7CD] accent-[#1B4D3E] cursor-pointer"
            />
            <span>إعادة المحاولة التلقائية</span>
          </label>

          {isBatchRunning ? (
            <button
              type="button"
              onClick={onStopBatch}
              className="px-4 py-2 bg-[#FAEEEB] dark:bg-[#2B1714] hover:bg-[#FAEEEB] dark:hover:bg-[#3A1F1A] text-[#9F2B1D] dark:text-[#E68A7C] text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 border border-[#E5B8AE] dark:border-[#5C2921] cursor-pointer"
            >
              <StopCircle className="w-4 h-4" />
              <span>إلغاء المعالجة</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onResetBatch}
              className="px-4 py-2 bg-[#EFECE5] dark:bg-[#1C1B18] hover:bg-[#E5E0D8] dark:hover:bg-[#2A2825] text-[#4C4740] dark:text-[#E5E0D8] text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
              title="بدء دفعة جديدة وتفريغ الطابور الحالي"
            >
              <Plus className="w-4 h-4" />
              <span>دفعة جديدة</span>
            </button>
          )}
        </div>
      </div>

      {/* Newly Added Files Toast Banner */}
      {justAddedCount && (
        <div className="p-3 bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 text-[#1B4D3E] dark:text-[#56A88B] text-xs font-bold rounded-xl flex items-center justify-between gap-2 animate-fadeIn">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B] shrink-0" />
            <span>
              تمت إضافة {justAddedCount} {justAddedCount === 1 ? 'ملف جديد' : justAddedCount === 2 ? 'ملفان جديدان' : 'ملفات جديدة'} إلى طابور التحويل بنجاح!
            </span>
          </div>
          <button
            type="button"
            onClick={onDismissJustAdded}
            aria-label="إغلاق التنبيه"
            className="text-[#1B4D3E] dark:text-[#56A88B] hover:text-[#1B4D3E] p-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Recharts Visual Progress Ring, Converted vs. Remaining Bar Chart & Completion Time Estimate */}
      {batchTotalCount > 0 && (
        <BatchQueueProgressVisual
          batchQueue={batchQueue}
          batchEta={batchEta}
          isBatchRunning={isBatchRunning}
          isBatchFinished={isBatchFinished}
          batchFilterTab={batchFilterTab}
          onChangeFilterTab={onChangeFilterTab}
        />
      )}

      {/* Scenario 1: Download Completed So Far */}
      {isBatchRunning && batchDoneCount > 0 && (
        <div className="bg-[#EFECE5] dark:bg-[#171B26] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl p-4 sm:p-5 flex flex-col md:flex-row items-center justify-between gap-4 animate-fadeIn">
          <div className="space-y-1 text-center md:text-right">
            <span className="font-bold text-sm sm:text-base text-[#171614] dark:text-[#F2EFE9] tabular-nums">
              أُنجز {batchDoneCount} من أصل {batchTotalCount} ملف
            </span>
            <p className="text-xs text-[#7C7569] dark:text-[#968F83]">
              يمكنك تحميل الجزء المُنجز الآن كملف ZIP دون إيقاف المعالجة.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto justify-center md:justify-end">
            <button
              type="button"
              id="btn-download-completed-so-far"
              onClick={onDownloadCompletedSoFar}
              className="px-4 py-2 bg-[#1B4D3E] hover:bg-[#153D31] text-white font-bold text-xs sm:text-sm rounded-lg shadow-xs transition-all flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4 text-white" />
              <span>تحميل المنجز حتى الآن ({batchDoneCount}) (.ZIP)</span>
            </button>

            <button
              type="button"
              onClick={onExportRemainingManifest}
              className="px-3.5 py-2 bg-white dark:bg-[#1C1B18] hover:bg-[#FAF8F4] dark:hover:bg-[#2A2825] text-[#4C4740] dark:text-[#E5E0D8] font-semibold text-xs rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#7C7569] dark:text-[#968F83]" />
              <span>كشف المتبقي ({batchRemainingCount})</span>
            </button>
          </div>
        </div>
      )}

      {/* Scenario 2: Download Station */}
      {!isBatchRunning && batchDoneCount > 0 && (
        <div className="bg-[#FAF8F4] dark:bg-[#171B26] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl p-4 sm:p-5 space-y-4 animate-fadeIn">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E0D8] dark:border-[#2A2825]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-sm sm:text-base text-[#171614] dark:text-[#F2EFE9]">
                  تحميل الملفات المكتملة
                </h4>
                <span className="px-2 py-0.5 rounded bg-[#E5E0D8] dark:bg-[#2A2825] text-[#4C4740] dark:text-[#C5BEB3] text-xs font-semibold tabular-nums">
                  {batchDoneCount} مكتمل
                </span>
              </div>
              <p className="text-xs text-[#7C7569] dark:text-[#968F83]">
                اختر تحميل ما لم يتم تحميله بعد، أو تحميل المجلد كاملاً.
              </p>
            </div>

            <div className="flex items-center gap-2 bg-white dark:bg-[#141720] p-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] text-xs self-start sm:self-auto">
              <label className="flex items-center gap-2 cursor-pointer select-none px-2 py-1 rounded">
                <input
                  type="checkbox"
                  checked={zipIncludeSources}
                  onChange={(e) => onChangeZipIncludeSources(e.target.checked)}
                  className="w-3.5 h-3.5 rounded text-[#1B4D3E] accent-[#1B4D3E] cursor-pointer"
                />
                <span className="text-[#4C4740] dark:text-[#C5BEB3] font-medium">
                  تضمين Markdown ونصوص Text في الـ ZIP
                </span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              id="btn-download-undownloaded-zip"
              onClick={onDownloadRemainingUnDownloaded}
              disabled={batchUndownloadedCount === 0}
              className={`p-3.5 rounded-xl font-bold text-xs sm:text-sm flex flex-col justify-between gap-2 transition-all text-right border ${
                batchUndownloadedCount > 0
                  ? 'bg-[#1B4D3E] hover:bg-[#153D31] text-white border-[#1B4D3E]/25 cursor-pointer shadow-xs'
                  : 'bg-[#EFECE5] dark:bg-[#141720] text-[#968F83] dark:text-[#5E584F] border-[#E5E0D8] dark:border-[#2A2825] cursor-not-allowed'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-2">
                  <ArrowDownToLine className={`w-4 h-4 ${batchUndownloadedCount > 0 ? 'text-white' : 'text-[#968F83] dark:text-[#5E584F]'}`} />
                  <span className="font-bold text-sm">
                    تحميل الجزء الباقي (الذي لم يُحمَّل بعد)
                  </span>
                </div>
                <span className={`px-2 py-0.5 rounded text-xs font-mono font-bold tabular-nums ${
                  batchUndownloadedCount > 0 ? 'bg-white text-[#1B4D3E]' : 'bg-[#E5E0D8] dark:bg-[#2A2825] text-[#7C7569]'
                }`}>
                  {batchUndownloadedCount} ملف
                </span>
              </div>
              <p className="text-[11px] leading-relaxed opacity-90">
                {batchUndownloadedCount > 0
                  ? `يحمّل فقط الملفات (${batchUndownloadedCount}) التي لم تسبق تنزيلها.`
                  : 'تم تحميل كافة الملفات المكتملة مسبقاً.'}
              </p>
            </button>

            <button
              type="button"
              id="btn-download-master-archive-zip"
              onClick={onDownloadFullBatchZip}
              disabled={batchDoneCount === 0}
              className="p-3.5 rounded-xl bg-[#2E2B27] dark:bg-[#2A2825] hover:bg-[#171614] dark:hover:bg-[#262E42] text-white font-bold text-xs sm:text-sm flex flex-col justify-between gap-2 transition-all text-right border border-[#2A2825] dark:border-[#2E364D] cursor-pointer shadow-xs"
            >
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-2">
                  <FolderDown className="w-4 h-4 text-[#C5BEB3]" />
                  <span className="font-bold text-sm">
                    تحميل الكل ZIP (كافة الملفات)
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-[#4C4740] text-white tabular-nums">
                  {batchDoneCount} ملف
                </span>
              </div>
              <p className="text-[11px] leading-relaxed opacity-80">
                تنزيل أرشيف شامل لكافة الملفات المنجزة.
              </p>
            </button>
          </div>

          {(batchPendingCount > 0 || batchErrorCount > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#E5E0D8] dark:border-[#2A2825] text-xs">
              <div className="text-[#5E584F] dark:text-[#968F83] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#7A541C] dark:text-[#E8C98A] shrink-0" />
                <span>
                  يوجد {batchPendingCount > 0 ? `${batchPendingCount} في قائمة الانتظار` : ''}
                  {batchPendingCount > 0 && batchErrorCount > 0 ? ' و ' : ''}
                  {batchErrorCount > 0 ? `${batchErrorCount} تعثر تحويلها` : ''}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {batchPendingCount > 0 && (
                  <button
                    type="button"
                    onClick={onResumeRemainingBatch}
                    className="px-3.5 py-1.5 bg-[#1B4D3E] hover:bg-[#153D31] text-white font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>استئناف تحويل الملفات المتبقية ({batchPendingCount})</span>
                  </button>
                )}
                {batchErrorCount > 0 && (
                  <button
                    type="button"
                    onClick={onRetryAllFailed}
                    className="px-3.5 py-1.5 bg-[#7A541C] hover:bg-[#7A541C] text-white font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>إعادة محاولة المتعثرة ({batchErrorCount})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onExportRemainingManifest}
                  className="px-3 py-1.5 bg-white dark:bg-[#1C1B18] hover:bg-[#EFECE5] dark:hover:bg-[#2A2825] text-[#4C4740] dark:text-[#E5E0D8] font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#7C7569] dark:text-[#968F83]" />
                  <span>كشف الملفات المتبقية</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add More Files Area */}
      <div
        role="button"
        tabIndex={0}
        aria-label="إضافة ملفات أخرى للتحويل المستمر في الخلفية"
        onClick={() => addMoreFilesInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            addMoreFilesInputRef.current?.click();
          }
        }}
        className="p-4 rounded-xl border-2 border-dashed border-[#1B4D3E]/25 dark:border-[#56A88B]/30 hover:border-[#1B4D3E]/25 bg-[#1B4D3E]/40 dark:bg-[#56A88B]/5 hover:bg-[#1B4D3E]/10 dark:hover:bg-[#1B4D3E]/10 transition-all flex flex-col sm:flex-row items-center justify-between gap-3 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4D3E]/35"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#1B4D3E] group-hover:bg-[#153D31] text-white flex items-center justify-center shrink-0 transition-colors">
            <Plus className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs sm:text-sm font-extrabold text-[#171614] dark:text-[#F2EFE9]">
              + إضافة ملفات أخرى للتحويل المستمر في الخلفية
            </h4>
            <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
              اسحب وأفلت ملفات PDF أو Word أو صوراً — تُرفع وتُعالج تلقائياً مع متابعة التقدم حتى إذا أغلقت المتصفح
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          <span className="px-3.5 py-2 bg-white dark:bg-[#1C1B18] group-hover:bg-[#1B4D3E] text-[#1B4D3E] dark:text-[#56A88B] group-hover:text-white border border-[#1B4D3E]/25 dark:border-[#2E2C28] group-hover:border-[#1B4D3E]/25 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5">
            <UploadCloud className="w-3.5 h-3.5" />
            <span>اختيار ملفات إضافية</span>
          </span>
          <input
            ref={addMoreFilesInputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.doc,image/*,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onAddFiles(Array.from(e.target.files));
                e.target.value = '';
              }
            }}
            className="hidden"
          />
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
          <button
            type="button"
            onClick={() => onChangeFilterTab('all')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
              batchFilterTab === 'all'
                ? 'bg-[#1B4D3E] text-white'
                : 'bg-[#EFECE5] dark:bg-[#1C1B18] hover:bg-[#E5E0D8] dark:hover:bg-[#2A2825] text-[#4C4740] dark:text-[#C5BEB3]'
            }`}
          >
            الكل ({batchTotalCount})
          </button>
          <button
            type="button"
            onClick={() => onChangeFilterTab('done')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
              batchFilterTab === 'done'
                ? 'bg-[#1B4D3E] text-white'
                : 'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 hover:bg-[#1B4D3E]/8 text-[#1B4D3E] dark:text-[#56A88B]'
            }`}
          >
            المكتملة ({batchDoneCount})
          </button>
          <button
            type="button"
            onClick={() => onChangeFilterTab('undownloaded')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
              batchFilterTab === 'undownloaded'
                ? 'bg-[#1B4D3E] dark:bg-[#56A88B] text-white dark:text-[#111110]'
                : 'bg-[#1B4D3E]/10 dark:bg-[#56A88B]/15 hover:bg-[#1B4D3E]/15 text-[#1B4D3E] dark:text-[#56A88B]'
            }`}
          >
            لم تُحمَّل بعد ({batchUndownloadedCount})
          </button>
          {batchPendingCount > 0 && (
            <button
              type="button"
              onClick={() => onChangeFilterTab('pending')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                batchFilterTab === 'pending'
                  ? 'bg-[#7A541C] text-white'
                  : 'bg-[#F7F1E3] dark:bg-[#2A2315] hover:bg-[#F7F1E3] text-[#7A541C] dark:text-[#E8C98A]'
              }`}
            >
              في الانتظار ({batchPendingCount})
            </button>
          )}
          {batchErrorCount > 0 && (
            <button
              type="button"
              onClick={() => onChangeFilterTab('error')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                batchFilterTab === 'error'
                  ? 'bg-[#9F2B1D] text-white'
                  : 'bg-[#FAEEEB] dark:bg-[#2B1714] hover:bg-[#FAEEEB] text-[#9F2B1D] dark:text-[#E68A7C]'
              }`}
            >
              تعثرت ({batchErrorCount})
            </button>
          )}
        </div>

        {batchTotalCount > 4 && (
          <div className="relative min-w-[200px]">
            <input
              type="text"
              value={batchSearchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="بحث باسم الكتاب..."
              className="w-full text-xs px-3 py-1.5 pr-8 pl-8 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#10131C] text-[#171614] dark:text-[#F2EFE9] focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/35"
            />
            <Search className="w-3.5 h-3.5 text-[#968F83] absolute right-2.5 top-2.5" />
            {batchSearchQuery && (
              <button
                type="button"
                onClick={() => onChangeSearchQuery('')}
                aria-label="مسح البحث"
                className="absolute left-2.5 top-2 text-[#968F83] hover:text-[#5E584F] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Files List */}
      <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
        {filteredBatchQueue.length === 0 ? (
          <div className="text-center py-8 text-[#968F83] dark:text-[#7C7569] text-xs">
            لا توجد ملفات مطابقة للفلتر المحدد
          </div>
        ) : (
          filteredBatchQueue.map((item, idx) => (
            <div
              key={item.id}
              className={`p-3.5 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                item.status === 'processing'
                  ? 'bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 border-[#1B4D3E]/25 dark:border-[#56A88B]/30'
                  : item.status === 'done'
                  ? 'bg-[#1B4D3E]/40 dark:bg-[#56A88B]/5 border-[#1B4D3E]/25 dark:border-[#56A88B]/20'
                  : item.status === 'error'
                  ? 'bg-[#FAEEEB] dark:bg-[#2B1714] border-[#E5B8AE] dark:border-[#5C2921]'
                  : 'bg-[#FAF8F4] dark:bg-[#171B26] border-[#E5E0D8] dark:border-[#2A2825]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    item.status === 'done'
                      ? 'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/20 text-[#1B4D3E] dark:text-[#56A88B]'
                      : item.status === 'processing'
                      ? 'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/20 text-[#1B4D3E] dark:text-[#56A88B]'
                      : item.status === 'error'
                      ? 'bg-[#FAEEEB] dark:bg-[#2B1714] text-[#9F2B1D] dark:text-[#E68A7C]'
                      : 'bg-white dark:bg-[#1C1B18] text-[#5E584F] dark:text-[#C5BEB3] border border-[#E5E0D8] dark:border-[#2E2C28]'
                  }`}
                >
                  {item.status === 'done' ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : item.status === 'processing' ? (
                    <RefreshCw className="w-5 h-5 animate-spin" />
                  ) : (
                    <FileText className="w-5 h-5" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold text-[#968F83] dark:text-[#7C7569] bg-[#EFECE5] dark:bg-[#1C1B18] px-1.5 py-0.5 rounded tabular-nums">
                      #{idx + 1}
                    </span>
                    <p className="text-xs sm:text-sm font-bold text-[#171614] dark:text-[#F2EFE9] truncate" title={item.name}>
                      {item.name}
                    </p>
                    {item.status === 'done' && (
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 ${
                        item.isDownloaded
                          ? 'bg-[#EFECE5] dark:bg-[#1C1B18] text-[#5E584F] dark:text-[#968F83] border border-[#E5E0D8] dark:border-[#2E2C28]'
                          : 'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/20 text-[#1B4D3E] dark:text-[#56A88B] border border-[#1B4D3E]/25 dark:border-[#56A88B]/30'
                      }`}>
                        {item.isDownloaded ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>تم التحميل</span>
                          </>
                        ) : (
                          <>
                            <Download className="w-3 h-3" />
                            <span>جاهز للتحميل</span>
                          </>
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#7C7569] dark:text-[#968F83] mt-0.5 tabular-nums">
                    <span>{formatBytes(item.size)}</span>
                    <span>•</span>
                    {item.status === 'done' && (
                      <span className="text-[#1B4D3E] dark:text-[#56A88B] font-bold">
                        اكتمل ({item.result?.totalPages || 1} صفحة
                        {item.result?.conversionDurationMs && item.result.conversionDurationMs > 0
                          ? ` · ${formatDurationCompactArabic(item.result.conversionDurationMs / 1000)}`
                          : ''}
                        )
                      </span>
                    )}
                    {item.status === 'processing' && (
                      <span className="text-[#1B4D3E] dark:text-[#56A88B] font-bold">
                        جاري التحويل... {item.progress ? `(${item.progress}%)` : ''}
                        {' · '}
                        المتوقع:{' '}
                        {estimateFileConversionProfile({
                          name: item.name,
                          size: item.size,
                          type: item.file?.type,
                          pageRange: item.options?.pageRange,
                        }).formattedEstimate}
                      </span>
                    )}
                    {item.status === 'pending' && (
                      <span className="text-[#7C7569] dark:text-[#968F83]">
                        في الانتظار · المتوقع:{' '}
                        <strong className="text-[#4C4740] dark:text-[#C5BEB3]">
                          {estimateFileConversionProfile({
                            name: item.name,
                            size: item.size,
                            type: item.file?.type,
                            pageRange: item.options?.pageRange,
                          }).formattedEstimate}
                        </strong>
                      </span>
                    )}
                    {item.status === 'error' && (
                      <span className="text-[#9F2B1D] dark:text-[#E68A7C] font-semibold">{item.error || 'تعذر التحويل'}</span>
                    )}
                    <span>•</span>
                    <span
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7C7569] dark:text-[#968F83] bg-[#EFECE5] dark:bg-[#1C1B18] px-2 py-0.5 rounded"
                      title={item.lastUpdatedAt ? new Date(item.lastUpdatedAt).toLocaleTimeString('ar-EG') : undefined}
                    >
                      <Clock className="w-3 h-3 text-[#968F83] shrink-0" />
                      <span>آخر تحديث: {formatRelativeTime(item.lastUpdatedAt, nowTimestamp)}</span>
                    </span>
                  </div>

                  {item.status === 'processing' && (
                    <div className="space-y-1 mt-1.5 max-w-md">
                      {item.statusMessage && (
                        <p className="text-[10px] text-[#1B4D3E] dark:text-[#56A88B] font-medium truncate">
                          {item.statusMessage}
                        </p>
                      )}
                      <div dir="rtl" className="w-full bg-[#1B4D3E]/8 dark:bg-[#2A2825] rounded-full h-1.5 overflow-hidden flex">
                        <div
                          className="bg-[#1B4D3E] dark:bg-[#56A88B] h-full rounded-full transition-all duration-300"
                          style={{ width: `${Math.max(6, item.progress || 10)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Action buttons per file */}
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                {item.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => onRemoveQueueItem(item.id)}
                    className="p-1.5 hover:bg-[#FAEEEB] dark:hover:bg-[#3A1F1A] text-[#968F83] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] rounded-lg transition-colors cursor-pointer"
                    title="إزالة هذا الملف من قائمة الانتظار"
                    aria-label={`إزالة ${item.name} من قائمة الانتظار`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                {item.status === 'done' && item.result && (
                  <>
                    <button
                      type="button"
                      onClick={() => onDownloadSingleDocx(item.result!, item.name, item.id)}
                      className="px-3 py-1.5 bg-[#1B4D3E] hover:bg-[#1B4D3E] text-white text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer"
                      title="تنزيل ملف وورد منفصل"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>تنزيل وورد</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onViewBatchItemResult(item.result!)}
                      className="px-2.5 py-1.5 bg-white dark:bg-[#1C1B18] hover:bg-[#EFECE5] dark:hover:bg-[#2A2825] text-[#4C4740] dark:text-[#E5E0D8] text-xs font-semibold rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] transition-colors flex items-center gap-1 cursor-pointer"
                      title="معاينة محتوى المستند"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>معاينة</span>
                    </button>
                  </>
                )}

                {item.status === 'error' && (
                  <button
                    type="button"
                    onClick={() => onRetryBatchItem(item.id)}
                    className="px-2.5 py-1.5 bg-[#F7F1E3] dark:bg-[#2A2315] hover:bg-[#F7F1E3] dark:hover:bg-[#3A311D] text-[#7A541C] dark:text-[#E8C98A] text-xs font-bold rounded-lg border border-[#DFC99B] dark:border-[#5C4A22] transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    {(!item.file || item.file.size === 0) ? (
                      <>
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>إعادة رفع الملف</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>إعادة محاولة</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
