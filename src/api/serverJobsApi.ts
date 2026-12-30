import { apiFetch, buildApiHeaders } from '../utils/apiClient';
import type { ServerJobDetailResponse, ServerJobMeta } from '../model/jobs';
import type { DiagramExtractionMode } from '../types';

export async function listServerJobs(): Promise<ServerJobMeta[] | null> {
  const resp = await apiFetch('/api/jobs', { cache: 'no-store' });
  if (!resp.ok) return null;
  const data = await resp.json();
  if (data?.success && Array.isArray(data.jobs)) {
    return data.jobs as ServerJobMeta[];
  }
  return null;
}

export interface SubmitServerJobResult {
  ok: boolean;
  success: boolean;
  status: number;
  blocked?: boolean;
  authRequired?: boolean;
  payloadTooLarge?: boolean;
  networkError?: boolean;
  error?: string;
  job?: ServerJobMeta;
}

export const DIRECT_UPLOAD_THRESHOLD_BYTES = 16 * 1024 * 1024;
export const UPLOAD_CHUNK_BYTES = 10 * 1024 * 1024;

function applyClientAuthHeaders(xhr: XMLHttpRequest): void {
  const hdrs = buildApiHeaders();
  if (hdrs && !(hdrs instanceof Headers) && !Array.isArray(hdrs)) {
    for (const [k, v] of Object.entries(hdrs)) {
      if (k.toLowerCase() !== 'content-type' && typeof v === 'string') {
        try {
          xhr.setRequestHeader(k, v);
        } catch {}
      }
    }
  }
}

async function uploadSingleChunkWithRetry(
  uploadId: string,
  chunkIndex: number,
  offset: number,
  chunkBlob: Blob,
  onChunkProgress: (loadedInChunk: number) => void,
  maxRetries = 3
): Promise<void> {
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await new Promise<void>((resolve, reject) => {
        if (typeof XMLHttpRequest !== 'undefined' && typeof window !== 'undefined') {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', '/api/jobs/upload/chunk', true);
          xhr.withCredentials = true;
          xhr.timeout = 120000;
          applyClientAuthHeaders(xhr);
          xhr.setRequestHeader('Content-Type', 'application/octet-stream');
          xhr.setRequestHeader('X-Upload-Id', uploadId);
          xhr.setRequestHeader('X-Chunk-Index', String(chunkIndex));
          xhr.setRequestHeader('X-Chunk-Offset', String(offset));

          if (xhr.upload) {
            xhr.upload.onprogress = (ev: ProgressEvent) => {
              if (ev.lengthComputable) {
                onChunkProgress(Math.min(chunkBlob.size, ev.loaded));
              }
            };
          }

          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve();
            } else {
              let errJson: any = null;
              try {
                errJson = JSON.parse(xhr.responseText || 'null');
              } catch {}
              const msg = errJson?.error || `HTTP ${xhr.status}`;
              reject(new Error(msg));
            }
          };
          xhr.onerror = () => reject(new Error('انقطع الاتصال أثناء رفع أحد أجزاء الملف.'));
          xhr.ontimeout = () => reject(new Error('انتهت مهلة رفع الجزء.'));
          xhr.send(chunkBlob);
        } else {
          // Non-XHR test environment fallback
          chunkBlob.arrayBuffer().then(async (buf) => {
            const resp = await apiFetch('/api/jobs/upload/chunk', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/octet-stream',
                'X-Upload-Id': uploadId,
                'X-Chunk-Index': String(chunkIndex),
                'X-Chunk-Offset': String(offset),
              },
              body: buf,
            });
            if (!resp.ok) {
              const errJson = await resp.json().catch(() => null);
              throw new Error(errJson?.error || `HTTP ${resp.status}`);
            }
            onChunkProgress(chunkBlob.size);
          }).then(resolve, reject);
        }
      });
      return;
    } catch (err: any) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }
  throw lastError || new Error('فشل رفع الجزء بعد عدة محاولات.');
}

export interface JobPageRangeOption {
  startPage: number;
  endPage: number;
}

export async function submitServerJobFileChunked(
  file: File,
  direction: 'auto' | 'rtl' | 'ltr' = 'auto',
  onUploadProgress?: (percent: number, loadedBytes: number, totalBytes: number, partLabel?: string) => void,
  pageRange?: JobPageRangeOption,
  diagramMode: DiagramExtractionMode = 'auto'
): Promise<SubmitServerJobResult> {
  try {
    const totalBytes = file.size;
    const chunkSize = UPLOAD_CHUNK_BYTES;
    const totalChunks = Math.max(1, Math.ceil(totalBytes / chunkSize));

    const initResp = await apiFetch('/api/jobs/upload/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: file.name,
        fileSize: totalBytes,
        mimeType: file.type || 'application/pdf',
        direction,
        diagramMode,
        ...(pageRange ? { pageRange } : {}),
        totalChunks,
      }),
    });

    const initData = await initResp.json().catch(() => null);
    if (!initResp.ok || !initData?.success || !initData?.uploadId) {
      return {
        ok: false,
        success: false,
        status: initResp.status,
        blocked: Boolean(initData?.blocked || initResp.status === 403),
        authRequired: Boolean(initData?.authRequired || initResp.status === 401),
        error: initData?.error || 'تعذر بدء رفع الملف الكبير إلى الخادم.',
      };
    }

    const uploadId = String(initData.uploadId);
    const serverChunkBytes = Number(initData.chunkSizeBytes) || chunkSize;
    const realTotalChunks = Math.max(1, Math.ceil(totalBytes / serverChunkBytes));

    let completedBytes = 0;
    for (let idx = 0; idx < realTotalChunks; idx++) {
      const start = idx * serverChunkBytes;
      const end = Math.min(totalBytes, start + serverChunkBytes);
      const chunkBlob = file.slice(start, end);
      const partLabel = `جاري رفع الجزء ${idx + 1} من ${realTotalChunks}`;

      await uploadSingleChunkWithRetry(uploadId, idx, start, chunkBlob, (loadedInChunk) => {
        if (onUploadProgress) {
          const aggregateLoaded = Math.min(totalBytes, completedBytes + loadedInChunk);
          const pct = Math.min(98, Math.max(1, Math.round((aggregateLoaded / totalBytes) * 98)));
          onUploadProgress(pct, aggregateLoaded, totalBytes, partLabel);
        }
      });

      completedBytes = end;
      if (onUploadProgress) {
        const pct = Math.min(98, Math.max(1, Math.round((completedBytes / totalBytes) * 98)));
        onUploadProgress(pct, completedBytes, totalBytes, partLabel);
      }
    }

    if (onUploadProgress) {
      onUploadProgress(99, totalBytes, totalBytes, 'جاري تجميع الملف وجدولة المعالجة على الخادم...');
    }

    const completeResp = await apiFetch('/api/jobs/upload/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uploadId }),
    });
    const completeData = await completeResp.json().catch(() => null);
    const ok = completeResp.ok && Boolean(completeData?.success);

    return {
      ok,
      success: ok,
      status: completeResp.status,
      blocked: Boolean(completeData?.blocked || completeResp.status === 403),
      authRequired: Boolean(completeData?.authRequired || completeResp.status === 401),
      error: completeData?.error || (!ok ? 'تعذر إكمال رفع وتجميع الملف.' : undefined),
      job: completeData?.job,
    };
  } catch (err: any) {
    return {
      ok: false,
      success: false,
      status: 0,
      networkError: true,
      error: err?.message || 'انقطع الاتصال أثناء رفع الملف المجزأ إلى الخادم.',
    };
  }
}

export async function submitServerJobFile(
  file: File,
  direction: 'auto' | 'rtl' | 'ltr' = 'auto',
  onUploadProgress?: (percent: number, loadedBytes: number, totalBytes: number, partLabel?: string) => void,
  pageRange?: JobPageRangeOption,
  diagramMode: DiagramExtractionMode = 'auto'
): Promise<SubmitServerJobResult> {
  if (file.size > DIRECT_UPLOAD_THRESHOLD_BYTES) {
    return submitServerJobFileChunked(file, direction, onUploadProgress, pageRange, diagramMode);
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('direction', direction);
  formData.append('diagramMode', diagramMode);
  if (pageRange) {
    formData.append('pageRange', JSON.stringify(pageRange));
  }

  if (typeof XMLHttpRequest !== 'undefined' && typeof window !== 'undefined') {
    return new Promise<SubmitServerJobResult>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/jobs', true);
      xhr.withCredentials = true;
      xhr.timeout = 180000;
      applyClientAuthHeaders(xhr);

      if (onUploadProgress && xhr.upload) {
        xhr.upload.onprogress = (ev: ProgressEvent) => {
          if (ev.lengthComputable && ev.total > 0) {
            const pct = Math.min(99, Math.max(1, Math.round((ev.loaded / ev.total) * 100)));
            onUploadProgress(pct, ev.loaded, ev.total);
          }
        };
      }

      xhr.onload = () => {
        let data: any = null;
        try {
          data = JSON.parse(xhr.responseText || 'null');
        } catch {
          data = null;
        }
        const ok = xhr.status >= 200 && xhr.status < 300;
        resolve({
          ok,
          success: ok && Boolean(data?.success),
          status: xhr.status,
          blocked: Boolean(data?.blocked || xhr.status === 403),
          authRequired: Boolean(data?.authRequired || xhr.status === 401),
          payloadTooLarge: Boolean(data?.isPayloadTooLarge || xhr.status === 413),
          error:
            data?.error ||
            (!ok
              ? xhr.status === 413
                ? 'سيتم إعادة المحاولة عبر الرفع المجزأ عالي السعة.'
                : `تعذر رفع الملف (رمز الحالة ${xhr.status}).`
              : undefined),
          job: data?.job,
        });
      };

      xhr.onerror = () => {
        resolve({
          ok: false,
          success: false,
          status: 0,
          networkError: true,
          error: 'انقطع الاتصال أثناء رفع الملف إلى الخادم.',
        });
      };

      xhr.ontimeout = () => {
        resolve({
          ok: false,
          success: false,
          status: 408,
          networkError: true,
          error: 'انتهت مهلة رفع الملف إلى الخادم.',
        });
      };

      try {
        xhr.send(formData);
      } catch (err: any) {
        resolve({
          ok: false,
          success: false,
          status: 0,
          networkError: true,
          error: err?.message || 'تعذر بدء رفع الملف.',
        });
      }
    });
  }

  const resp = await apiFetch('/api/jobs', {
    method: 'POST',
    body: formData,
  });
  const data = await resp.json().catch(() => null);
  return {
    ok: resp.ok,
    success: Boolean(data?.success),
    status: resp.status,
    blocked: Boolean(data?.blocked || resp.status === 403),
    authRequired: Boolean(data?.authRequired || resp.status === 401),
    payloadTooLarge: Boolean(data?.isPayloadTooLarge || resp.status === 413),
    error: data?.error,
    job: data?.job,
  };
}

export async function fetchServerJobDetail(jobId: string): Promise<{
  ok: boolean;
  data: ServerJobDetailResponse;
}> {
  const resp = await apiFetch(`/api/jobs/${encodeURIComponent(jobId)}`);
  const data = (await resp.json()) as ServerJobDetailResponse;
  return { ok: resp.ok, data };
}

export async function pauseServerJob(jobId: string): Promise<void> {
  await apiFetch(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' });
}

export async function resumeServerJob(jobId: string): Promise<void> {
  await apiFetch(`/api/jobs/${encodeURIComponent(jobId)}/resume`, { method: 'POST' });
}

export async function deleteServerJob(jobId: string): Promise<void> {
  await apiFetch(`/api/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' });
}

export async function fetchServerJobDocxBlob(
  jobId: string,
  fontProfile?: string
): Promise<Blob> {
  const qs = fontProfile ? `?fontProfile=${encodeURIComponent(fontProfile)}` : '';
  const resp = await apiFetch(`/api/jobs/${encodeURIComponent(jobId)}/download-docx${qs}`);
  if (!resp.ok) {
    const errJson = await resp.json().catch(() => null);
    throw new Error(errJson?.error || 'تعذر إنشاء ملف Word لهذه المهمة.');
  }
  return await resp.blob();
}

export interface ServerJobsStreamHandlers {
  onSnapshot: (jobs: ServerJobMeta[]) => void;
  onJobUpdate: (job: ServerJobMeta) => void;
  onJobDeleted: (id: string) => void;
  onConnectionChange?: (connected: boolean) => void;
}

/**
 * Opens an authenticated Server-Sent Events (SSE) direct-listening stream to /api/jobs/stream
 * using apiFetch + ReadableStream so custom session headers (X-Team-Session, X-Client-Id, X-Admin-Session)
 * work seamlessly even inside cross-origin iframes where cookies may be restricted.
 */
export function subscribeToServerJobsStream(handlers: ServerJobsStreamHandlers): () => void {
  let closed = false;
  let controller: AbortController | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let retryAttempt = 0;

  const scheduleReconnect = () => {
    if (closed) return;
    handlers.onConnectionChange?.(false);
    const delayMs = Math.min(15000, 1200 * Math.pow(1.6, Math.min(retryAttempt, 6)));
    retryAttempt += 1;
    reconnectTimer = setTimeout(() => {
      void connect();
    }, delayMs);
  };

  const connect = async () => {
    if (closed) return;
    controller = new AbortController();
    try {
      const resp = await apiFetch('/api/jobs/stream', {
        method: 'GET',
        headers: { Accept: 'text/event-stream' },
        cache: 'no-store',
        signal: controller.signal,
      });

      if (!resp.ok || !resp.body) {
        scheduleReconnect();
        return;
      }

      retryAttempt = 0;
      handlers.onConnectionChange?.(true);

      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (!closed) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const rawBlock = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);

          let eventType = 'message';
          const dataLines: string[] = [];
          for (const line of rawBlock.split(/\r?\n/)) {
            if (!line || line.startsWith(':')) continue;
            if (line.startsWith('event:')) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }

          if (dataLines.length > 0) {
            try {
              const payload = JSON.parse(dataLines.join('\n'));
              if (eventType === 'jobs_snapshot' && Array.isArray(payload?.jobs)) {
                handlers.onSnapshot(payload.jobs as ServerJobMeta[]);
              } else if (eventType === 'job_update' && payload?.job) {
                handlers.onJobUpdate(payload.job as ServerJobMeta);
              } else if (eventType === 'job_deleted' && typeof payload?.id === 'string') {
                handlers.onJobDeleted(payload.id);
              }
            } catch {
              // Ignore malformed frames
            }
          }

          boundary = buffer.indexOf('\n\n');
        }
      }

      if (!closed) {
        scheduleReconnect();
      }
    } catch {
      if (!closed) {
        scheduleReconnect();
      }
    }
  };

  void connect();

  return () => {
    closed = true;
    handlers.onConnectionChange?.(false);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (controller) {
      try {
        controller.abort();
      } catch {}
    }
  };
}
