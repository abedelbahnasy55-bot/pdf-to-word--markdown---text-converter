import { useState, useEffect, useRef, useCallback } from 'react';
import type { ConversionOptions } from '../types';
import type { ServerJobMeta } from '../model/jobs';
import {
  deleteServerJob,
  fetchServerJobDetail,
  listServerJobs,
  pauseServerJob,
  resumeServerJob,
  submitServerJobFile,
  subscribeToServerJobsStream,
} from '../api/serverJobsApi';
import { saveToHistory } from '../utils/historyStorage';

interface UseServerJobsParams {
  isTeamAccessAllowed: boolean;
  refreshHistoryList: () => Promise<void>;
  notify: (msg: string, durationMs?: number) => void;
  onError: (msg: string) => void;
  onPolicySync?: () => void;
}

export interface UploadingServerJob {
  tempId: string;
  fileName: string;
  fileSize: number;
  uploadedPercent: number;
  phaseLabel: string;
}

const MAX_SERVER_BACKGROUND_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB max via chunked server upload

export function useServerJobs({
  isTeamAccessAllowed,
  refreshHistoryList,
  notify,
  onError,
  onPolicySync,
}: UseServerJobsParams) {
  const [serverJobs, setServerJobs] = useState<ServerJobMeta[]>([]);
  const [uploadingJobs, setUploadingJobs] = useState<UploadingServerJob[]>([]);
  const [loadingServerJobId, setLoadingServerJobId] = useState<string | null>(null);
  const [isStreamConnected, setIsStreamConnected] = useState<boolean>(false);
  const syncedServerJobIdsRef = useRef<Set<string>>(
    (() => {
      try {
        const raw = localStorage.getItem('synced_server_job_ids');
        return new Set<string>(raw ? JSON.parse(raw) : []);
      } catch {
        return new Set<string>();
      }
    })()
  );

  const syncCompletedServerJobToHistory = useCallback(
    async (jobMeta: ServerJobMeta) => {
      if (syncedServerJobIdsRef.current.has(jobMeta.id)) return;
      try {
        const { ok, data } = await fetchServerJobDetail(jobMeta.id);
        if (!ok) return;
        if (data?.success && data?.result) {
          syncedServerJobIdsRef.current.add(jobMeta.id);
          try {
            localStorage.setItem(
              'synced_server_job_ids',
              JSON.stringify(Array.from(syncedServerJobIdsRef.current))
            );
          } catch {}
          await saveToHistory(
            data.result,
            jobMeta.fileName,
            jobMeta.fileSize,
            data.result.totalPages || jobMeta.totalPages || 1
          );
          await refreshHistoryList();
          onPolicySync?.();
        }
      } catch {}
    },
    [onPolicySync, refreshHistoryList]
  );

  const fetchServerJobs = useCallback(async () => {
    if (!isTeamAccessAllowed) return;
    try {
      const jobs = await listServerJobs();
      if (jobs) {
        setServerJobs(jobs);
        for (const job of jobs) {
          if (job.status === 'completed' && !syncedServerJobIdsRef.current.has(job.id)) {
            void syncCompletedServerJobToHistory(job);
          }
        }
      }
    } catch {}
  }, [isTeamAccessAllowed, syncCompletedServerJobToHistory]);

  // Real-time SSE Direct Listening (/api/jobs/stream) with automatic fallback sync
  useEffect(() => {
    if (!isTeamAccessAllowed) return;

    const unsubscribe = subscribeToServerJobsStream({
      onConnectionChange: (connected) => {
        setIsStreamConnected(connected);
      },
      onSnapshot: (jobs) => {
        setServerJobs(jobs);
        for (const job of jobs) {
          if (job.status === 'completed' && !syncedServerJobIdsRef.current.has(job.id)) {
            void syncCompletedServerJobToHistory(job);
          }
        }
      },
      onJobUpdate: (updated) => {
        setServerJobs((prev) => {
          const exists = prev.some((j) => j.id === updated.id);
          const next = exists
            ? prev.map((j) => (j.id === updated.id ? updated : j))
            : [updated, ...prev];
          return next.sort((a, b) => b.createdAt - a.createdAt);
        });
        if (updated.status === 'completed' && !syncedServerJobIdsRef.current.has(updated.id)) {
          void syncCompletedServerJobToHistory(updated);
        }
      },
      onJobDeleted: (deletedId) => {
        setServerJobs((prev) => prev.filter((j) => j.id !== deletedId));
      },
    });

    // Wake-sync when returning to tab without page reload
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchServerJobs();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      unsubscribe();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, [isTeamAccessAllowed, fetchServerJobs, syncCompletedServerJobToHistory]);

  const hasActiveServerJobs = serverJobs.some(
    (j) => j.status === 'queued' || j.status === 'running'
  );

  // Low-frequency fallback sync ONLY if SSE stream is disconnected while jobs are running
  useEffect(() => {
    if (!hasActiveServerJobs || !isTeamAccessAllowed || isStreamConnected) return;
    const timer = setInterval(() => {
      void fetchServerJobs();
    }, 6000);
    return () => clearInterval(timer);
  }, [hasActiveServerJobs, isTeamAccessAllowed, isStreamConnected, fetchServerJobs]);

  const activeServerJobsCount =
    uploadingJobs.length +
    serverJobs.filter((j) => j.status === 'queued' || j.status === 'running').length;

  const submitFilesToServerBackgroundJobs = useCallback(
    async (files: File[], customOptions?: ConversionOptions): Promise<File[]> => {
      let submitted = 0;
      const failedFiles: string[] = [];
      const fallbackFiles: File[] = [];

      const direction: 'auto' | 'rtl' | 'ltr' =
        (customOptions as (ConversionOptions & { direction?: 'auto' | 'rtl' | 'ltr' }) | undefined)
          ?.direction || 'auto';
      const diagramMode = customOptions?.diagramMode || 'auto';
      const pageRange =
        customOptions?.pageRange?.enabled &&
        customOptions.pageRange.startPage >= 1 &&
        customOptions.pageRange.endPage >= customOptions.pageRange.startPage
          ? {
              startPage: customOptions.pageRange.startPage,
              endPage: customOptions.pageRange.endPage,
            }
          : undefined;

      // Register optimistic uploading placeholders SYNCHRONOUSLY before awaiting network
      const queuedEntries = files.map((file, idx) => ({
        file,
        tempId: `uploading-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        exceedsAbsoluteServerMax: file.size > MAX_SERVER_BACKGROUND_UPLOAD_BYTES,
      }));

      const uploadEntries = queuedEntries.filter((e) => !e.exceedsAbsoluteServerMax);
      for (const e of queuedEntries) {
        if (e.exceedsAbsoluteServerMax) {
          fallbackFiles.push(e.file);
        }
      }

      if (uploadEntries.length > 0) {
        setUploadingJobs((prev) => [
          ...uploadEntries.map((e) => ({
            tempId: e.tempId,
            fileName: e.file.name,
            fileSize: e.file.size,
            uploadedPercent: 2,
            phaseLabel:
              e.file.size > 16 * 1024 * 1024
                ? 'جاري تجهيز الرفع المجزأ عالي السعة للملف...'
                : 'جاري تجهيز ورفع الملف إلى الخادم...',
          })),
          ...prev,
        ]);
      }

      for (const entry of uploadEntries) {
        try {
          const updateProgress = (pct: number, _loaded?: number, _total?: number, partLabel?: string) => {
            setUploadingJobs((prev) =>
              prev.map((u) =>
                u.tempId === entry.tempId
                  ? {
                      ...u,
                      uploadedPercent: pct,
                      phaseLabel:
                        pct >= 98
                          ? 'تم استلام الملف، جاري جدولة المعالجة على الخادم...'
                          : partLabel
                          ? `${partLabel} (${pct}%)...`
                          : `جاري رفع الملف إلى الخادم (${pct}%)...`,
                    }
                  : u
              )
            );
          };

          let res = await submitServerJobFile(entry.file, direction, updateProgress, pageRange, diagramMode);

          // If single-POST unexpectedly returned 413 from an external proxy, retry transparently via chunked upload
          if (res.payloadTooLarge) {
            const { submitServerJobFileChunked } = await import('../api/serverJobsApi');
            res = await submitServerJobFileChunked(entry.file, direction, updateProgress, pageRange, diagramMode);
          }

          if (res.ok && res.success) {
            submitted++;
            if (res.job) {
              setServerJobs((prev) => {
                if (prev.some((j) => j.id === res.job!.id)) return prev;
                return [res.job!, ...prev];
              });
            }
          } else if (res.blocked || res.authRequired) {
            failedFiles.push(`${entry.file.name}: ${res.error || 'ممنوع من قِبل الإدارة'}`);
          } else if (res.networkError || res.status >= 500) {
            fallbackFiles.push(entry.file);
          } else {
            failedFiles.push(`${entry.file.name}: ${res.error || 'خطأ في الرفع'}`);
          }
        } catch (err: any) {
          fallbackFiles.push(entry.file);
          void err;
        } finally {
          setUploadingJobs((prev) => prev.filter((u) => u.tempId !== entry.tempId));
        }
      }

      if (submitted > 0) {
        if (!isStreamConnected) {
          await fetchServerJobs();
        }
        notify(
          submitted === 1
            ? 'تم رفع الملف وبدأت المعالجة المستمرة على الخادم — يتابع العمل حتى عند إغلاق المتصفح.'
            : `تم رفع ${submitted} ملفات وبدأت المعالجة المستمرة على الخادم دون انقطاع.`,
          6500
        );
      }

      if (failedFiles.length > 0) {
        onError(failedFiles.join(' · '));
      }
      onPolicySync?.();
      return fallbackFiles;
    },
    [fetchServerJobs, isStreamConnected, notify, onError, onPolicySync]
  );

  const handlePauseServerJob = useCallback(
    async (jobId: string) => {
      try {
        await pauseServerJob(jobId);
        if (!isStreamConnected) await fetchServerJobs();
      } catch {}
    },
    [fetchServerJobs, isStreamConnected]
  );

  const handleResumeServerJob = useCallback(
    async (jobId: string) => {
      try {
        await resumeServerJob(jobId);
        if (!isStreamConnected) await fetchServerJobs();
      } catch {}
    },
    [fetchServerJobs, isStreamConnected]
  );

  const handleDeleteServerJob = useCallback(
    async (jobId: string) => {
      try {
        await deleteServerJob(jobId);
        if (!isStreamConnected) await fetchServerJobs();
      } catch {}
    },
    [fetchServerJobs, isStreamConnected]
  );

  const handleClearFinishedServerJobs = useCallback(async () => {
    const finished = serverJobs.filter((j) => j.status === 'completed' || j.status === 'failed');
    for (const j of finished) {
      await deleteServerJob(j.id).catch(() => {});
    }
    if (!isStreamConnected) await fetchServerJobs();
  }, [serverJobs, fetchServerJobs, isStreamConnected]);

  return {
    serverJobs,
    uploadingJobs,
    isUploadingToServer: uploadingJobs.length > 0,
    isStreamConnected,
    hasActiveServerJobs,
    activeServerJobsCount,
    loadingServerJobId,
    setLoadingServerJobId,
    fetchServerJobs,
    submitFilesToServerBackgroundJobs,
    handlePauseServerJob,
    handleResumeServerJob,
    handleDeleteServerJob,
    handleClearFinishedServerJobs,
  };
}
