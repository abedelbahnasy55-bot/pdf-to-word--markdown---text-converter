import React, { useMemo, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import type { ServerJobMeta } from '../model/jobs';
import type { UploadingServerJob } from '../hooks/useServerJobs';
import { formatBytes } from '../utils/historyStorage';
import {
  formatDurationCompactArabic,
  formatEtaArabic,
  formatFinishClockArabic,
} from '../utils/etaCalculator';
import { TYPOGRAPHY_PROFILES, type FontProfileId } from '../utils/docxExporter';
import { CustomSelect } from './ui';

interface ServerJobsPanelProps {
  serverJobs: ServerJobMeta[];
  uploadingJobs?: UploadingServerJob[];
  hasActiveServerJobs: boolean;
  isStreamConnected?: boolean;
  loadingServerJobId: string | null;
  onRefresh: () => void;
  onClearFinished: () => void;
  onDownloadDocx: (job: ServerJobMeta, fontProfile: FontProfileId) => void;
  onOpenResult: (job: ServerJobMeta) => void;
  onPause: (jobId: string) => void;
  onResume: (jobId: string) => void;
  onDelete: (jobId: string) => void;
}

function getStatusText(status: ServerJobMeta['status']): { label: string; className: string } {
  switch (status) {
    case 'completed':
      return { label: 'مكتمل', className: 'text-[#1B4D3E] dark:text-[#56A88B]' };
    case 'running':
      return { label: 'قيد المعالجة', className: 'text-[#1B4D3E] dark:text-[#56A88B]' };
    case 'queued':
      return { label: 'في الطابور', className: 'text-[#7C7569] dark:text-[#968F83]' };
    case 'paused':
      return { label: 'متوقف مؤقتاً', className: 'text-[#7A541C] dark:text-[#E8C98A]' };
    case 'failed':
      return { label: 'تعثر', className: 'text-[#9F2B1D] dark:text-[#E68A7C]' };
  }
}

export const ServerJobsPanel: React.FC<ServerJobsPanelProps> = ({
  serverJobs,
  uploadingJobs = [],
  isStreamConnected = false,
  loadingServerJobId,
  onRefresh,
  onClearFinished,
  onDownloadDocx,
  onOpenResult,
  onPause,
  onResume,
  onDelete,
}) => {
  const [fontProfile, setFontProfile] = useState<FontProfileId>('bilingual_publication');

  const fontProfileOptions = useMemo(
    () =>
      Object.values(TYPOGRAPHY_PROFILES).map((prof) => ({
        value: prof.id as FontProfileId,
        label: prof.labelArabic,
        description: `${prof.arabicFont} ${prof.arabicBodyPt}pt / ${prof.englishFont} ${prof.englishBodyPt}pt`,
      })),
    []
  );

  if (serverJobs.length === 0 && uploadingJobs.length === 0) return null;

  const totalCount = uploadingJobs.length + serverJobs.length;
  const hasCompleted = serverJobs.some((j) => j.status === 'completed');
  const hasFinished = serverJobs.some((j) => j.status === 'completed' || j.status === 'failed');

  return (
    <section
      aria-label="المهام الخلفية المستمرة على الخادم"
      className="w-full max-w-4xl mx-auto bg-white dark:bg-[#181715] border border-[#E5E0D8]/90 dark:border-[#2A2825] rounded-xl transition-colors"
    >
      <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E0D8]/80 dark:border-[#2A2825]">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums">
              المهام على الخادم ({totalCount})
            </h3>
            <span className="text-[11px] text-[#968F83] dark:text-[#7C7569]">
              · {isStreamConnected ? 'تحديث لحظي مباشر' : 'تستمر تلقائياً حتى لو أغلقت المتصفح'}
            </span>
          </div>
          <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
            تُعالج ملفاتك هنا على الخادم وتُحفظ تلقائياً؛ عند اكتمال التحويل اضغط «تنزيل وورد».
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {hasCompleted && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-[#7C7569] dark:text-[#968F83] whitespace-nowrap">
                خط الوورد:
              </span>
              <CustomSelect
                value={fontProfile}
                onChange={(val) => setFontProfile(val as FontProfileId)}
                options={fontProfileOptions}
                ariaLabel="اختيار خط ملف الوورد للتنزيل"
                className="w-56"
              />
            </div>
          )}

          <button
            type="button"
            onClick={onRefresh}
            className="text-xs font-medium text-[#5E584F] dark:text-[#C5BEB3] hover:text-[#171614] dark:hover:text-[#F2EFE9] cursor-pointer"
          >
            تحديث
          </button>

          {hasFinished && (
            <>
              <span className="text-[#C5BEB3] dark:text-[#4C4740]" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={onClearFinished}
                className="text-xs font-medium text-[#7C7569] dark:text-[#968F83] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] cursor-pointer"
              >
                تنظيف المكتمل
              </button>
            </>
          )}
        </div>
      </div>

      <div className="divide-y divide-[#EFECE5] dark:divide-[#2A2825] max-h-[420px] overflow-y-auto">
        {uploadingJobs.map((uJob) => (
          <div key={uJob.tempId} aria-live="polite" className="px-5 py-3.5 space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2 min-w-0">
                <span className="text-[11px] font-semibold text-[#1B4D3E] dark:text-[#56A88B] shrink-0">
                  جاري الرفع
                </span>
                <span aria-hidden="true" className="text-[#C5BEB3] dark:text-[#4C4740]">
                  ·
                </span>
                <p
                  className="text-xs sm:text-sm font-semibold text-[#171614] dark:text-[#F2EFE9] truncate max-w-[260px] sm:max-w-md"
                  title={uJob.fileName}
                >
                  {uJob.fileName}
                </p>
                <span className="text-[11px] text-[#968F83] dark:text-[#7C7569] tabular-nums">
                  {formatBytes(uJob.fileSize)}
                </span>
              </div>
              <span className="text-xs font-semibold text-[#1B4D3E] dark:text-[#56A88B] tabular-nums shrink-0">
                {uJob.uploadedPercent}%
              </span>
            </div>

            <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">{uJob.phaseLabel}</p>

            <div dir="rtl" className="w-full max-w-lg bg-[#EFECE5] dark:bg-[#2A2825] rounded-full h-1 overflow-hidden flex">
              <div
                className="bg-[#1B4D3E] dark:bg-[#56A88B] h-full rounded-full transition-all duration-200"
                style={{ width: `${Math.max(4, uJob.uploadedPercent)}%` }}
              />
            </div>
          </div>
        ))}

        {serverJobs.map((job) => {
          const isRunningOrQueued = job.status === 'running' || job.status === 'queued';
          const isBusy = loadingServerJobId === job.id;
          const statusMeta = getStatusText(job.status);

          return (
            <div
              key={job.id}
              className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className={`text-[11px] font-semibold shrink-0 ${statusMeta.className}`}>
                    {statusMeta.label}
                  </span>
                  <span aria-hidden="true" className="text-[#C5BEB3] dark:text-[#4C4740]">
                    ·
                  </span>
                  <p
                    className="text-xs sm:text-sm font-semibold text-[#171614] dark:text-[#F2EFE9] truncate"
                    title={job.fileName}
                  >
                    {job.fileName}
                  </p>
                  <span className="text-[11px] text-[#968F83] dark:text-[#7C7569] tabular-nums">
                    {formatBytes(job.fileSize)}
                  </span>
                  {job.pageRange && (
                    <span className="text-[11px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
                      · ص {job.pageRange.startPage}–{job.pageRange.endPage}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
                  <span className="font-medium text-[#4C4740] dark:text-[#C5BEB3]">
                    {job.completedPages} / {job.totalPages || '؟'} صفحة ({job.percentage}%)
                  </span>
                  {(job.digitalPages > 0 || job.ocrPages > 0) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {job.digitalPages} رقمية · {job.ocrPages} ضوئية
                      </span>
                    </>
                  )}
                  {job.etaSeconds !== null && isRunningOrQueued && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#1B4D3E] dark:text-[#56A88B] font-semibold">
                        المتبقي: {formatEtaArabic(job.etaSeconds)}
                        {job.etaSeconds > 5 ? ` (ينتهي ~${formatFinishClockArabic(job.etaSeconds)})` : ''}
                      </span>
                    </>
                  )}
                  {job.status === 'completed' && job.startedAt && job.completedAt && job.completedAt > job.startedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#1B4D3E] dark:text-[#56A88B] font-medium">
                        أُنجز في {formatDurationCompactArabic((job.completedAt - job.startedAt) / 1000)}
                      </span>
                    </>
                  )}
                  {job.currentPhaseLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[280px]">{job.currentPhaseLabel}</span>
                    </>
                  )}
                </div>

                {job.errorMessage && (
                  <p className="text-[11px] text-[#9F2B1D] dark:text-[#E68A7C] font-medium">
                    {job.errorMessage}
                  </p>
                )}

                {isRunningOrQueued && (
                  <div dir="rtl" className="w-full max-w-lg bg-[#EFECE5] dark:bg-[#2A2825] rounded-full h-1 overflow-hidden flex">
                    <div
                      className="bg-[#1B4D3E] dark:bg-[#56A88B] h-full rounded-full transition-all duration-300"
                      style={{ width: `${Math.max(4, job.percentage)}%` }}
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {job.status === 'completed' && (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onDownloadDocx(job, fontProfile)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>تنزيل وورد (.docx)</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onOpenResult(job)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#4C4740] dark:text-[#E5E0D8] text-xs font-medium cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      معاينة
                    </button>
                  </>
                )}

                {(job.status === 'running' || job.status === 'paused') && job.completedPages > 0 && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onOpenResult(job)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#4C4740] dark:text-[#E5E0D8] text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    معاينة المنجز
                  </button>
                )}

                {isRunningOrQueued && (
                  <button
                    type="button"
                    onClick={() => onPause(job.id)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#7A541C] dark:text-[#E8C98A] text-xs font-medium cursor-pointer"
                  >
                    إيقاف مؤقت
                  </button>
                )}

                {(job.status === 'paused' || job.status === 'failed') && (
                  <button
                    type="button"
                    onClick={() => onResume(job.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#1B4D3E] hover:bg-[#153D31] text-white text-xs font-semibold cursor-pointer tabular-nums"
                  >
                    استئناف من ص {job.completedPages + 1}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onDelete(job.id)}
                  className="p-1.5 text-[#968F83] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] cursor-pointer transition-colors"
                  title="حذف هذه المهمة"
                  aria-label={`حذف المهمة ${job.fileName}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
