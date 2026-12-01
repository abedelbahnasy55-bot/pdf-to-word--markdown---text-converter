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
      return { label: 'مكتمل', className: 'text-emerald-700 dark:text-emerald-400' };
    case 'running':
      return { label: 'قيد المعالجة', className: 'text-blue-700 dark:text-blue-400' };
    case 'queued':
      return { label: 'في الطابور', className: 'text-slate-500 dark:text-slate-400' };
    case 'paused':
      return { label: 'متوقف مؤقتاً', className: 'text-amber-700 dark:text-amber-400' };
    case 'failed':
      return { label: 'تعثر', className: 'text-red-600 dark:text-red-400' };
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
      className="w-full max-w-4xl mx-auto bg-white dark:bg-[#111520] border border-slate-200/90 dark:border-[#1E2433] rounded-xl transition-colors"
    >
      <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-[#1E2433]">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              المهام على الخادم ({totalCount})
            </h3>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              · {isStreamConnected ? 'تحديث لحظي مباشر' : 'تستمر تلقائياً حتى لو أغلقت المتصفح'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            تُعالج ملفاتك هنا على الخادم وتُحفظ تلقائياً؛ عند اكتمال التحويل اضغط «تنزيل وورد».
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {hasCompleted && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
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
            className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          >
            تحديث
          </button>

          {hasFinished && (
            <>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={onClearFinished}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
              >
                تنظيف المكتمل
              </button>
            </>
          )}
        </div>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-[#1E2433] max-h-[420px] overflow-y-auto">
        {uploadingJobs.map((uJob) => (
          <div key={uJob.tempId} aria-live="polite" className="px-5 py-3.5 space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2 min-w-0">
                <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 shrink-0">
                  جاري الرفع
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <p
                  className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[260px] sm:max-w-md"
                  title={uJob.fileName}
                >
                  {uJob.fileName}
                </p>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                  {formatBytes(uJob.fileSize)}
                </span>
              </div>
              <span className="text-xs font-semibold text-blue-700 dark:text-blue-400 tabular-nums shrink-0">
                {uJob.uploadedPercent}%
              </span>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">{uJob.phaseLabel}</p>

            <div dir="rtl" className="w-full max-w-lg bg-slate-100 dark:bg-[#1E2433] rounded-full h-1 overflow-hidden flex">
              <div
                className="bg-blue-600 dark:bg-blue-400 h-full rounded-full transition-all duration-200"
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
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <p
                    className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate"
                    title={job.fileName}
                  >
                    {job.fileName}
                  </p>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                    {formatBytes(job.fileSize)}
                  </span>
                  {job.pageRange && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      · ص {job.pageRange.startPage}–{job.pageRange.endPage}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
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
                      <span className="text-blue-700 dark:text-blue-400 font-semibold">
                        المتبقي: {formatEtaArabic(job.etaSeconds)}
                        {job.etaSeconds > 5 ? ` (ينتهي ~${formatFinishClockArabic(job.etaSeconds)})` : ''}
                      </span>
                    </>
                  )}
                  {job.status === 'completed' && job.startedAt && job.completedAt && job.completedAt > job.startedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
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
                  <p className="text-[11px] text-red-600 dark:text-red-400 font-medium">
                    {job.errorMessage}
                  </p>
                )}

                {isRunningOrQueued && (
                  <div dir="rtl" className="w-full max-w-lg bg-slate-100 dark:bg-[#1E2433] rounded-full h-1 overflow-hidden flex">
                    <div
                      className="bg-blue-600 dark:bg-blue-400 h-full rounded-full transition-all duration-300"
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
                      className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>تنزيل وورد (.docx)</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onOpenResult(job)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer disabled:opacity-50 transition-colors"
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
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    معاينة المنجز
                  </button>
                )}

                {isRunningOrQueued && (
                  <button
                    type="button"
                    onClick={() => onPause(job.id)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-amber-700 dark:text-amber-400 text-xs font-medium cursor-pointer"
                  >
                    إيقاف مؤقت
                  </button>
                )}

                {(job.status === 'paused' || job.status === 'failed') && (
                  <button
                    type="button"
                    onClick={() => onResume(job.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer tabular-nums"
                  >
                    استئناف من ص {job.completedPages + 1}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onDelete(job.id)}
                  className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer transition-colors"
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
