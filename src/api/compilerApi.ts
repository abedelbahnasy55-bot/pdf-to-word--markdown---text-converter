import { apiFetch } from '../utils/apiClient';

function createCombinedAbortSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException('انتهت مهلة الاتصال بالخادم.', 'TimeoutError'));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason ?? new DOMException('تم إيقاف العملية.', 'AbortError'));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

async function postCompilerJsonWithTimeout<T>(
  url: string,
  body: unknown,
  timeoutMs = 45000,
  externalSignal?: AbortSignal
): Promise<T> {
  if (externalSignal?.aborted) {
    throw new DOMException('تم إيقاف العملية بواسطة المستخدم.', 'AbortError');
  }
  const { signal, cleanup } = createCombinedAbortSignal(timeoutMs, externalSignal);
  try {
    const response = await apiFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    const json = await response.json();
    if (!response.ok || !json?.success) {
      throw new Error(json?.error || `HTTP ${response.status}`);
    }
    return json.data as T;
  } finally {
    cleanup();
  }
}

export async function postCompilerPlanRequest<T>(
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  return await postCompilerJsonWithTimeout<T>('/api/compiler/plan', body, 30000, signal);
}

export async function postCompilerExtractRequest<T>(
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  return await postCompilerJsonWithTimeout<T>('/api/compiler/extract', body, 40000, signal);
}

export async function postCompilerRefineRequest<T>(
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  return await postCompilerJsonWithTimeout<T>('/api/compiler/refine', body, 60000, signal);
}

export async function postCompilerAskRequest<T>(
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  return await postCompilerJsonWithTimeout<T>('/api/compiler/ask', body, 30000, signal);
}

export async function postCompilerSemanticSearchRequest<T>(
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  return await postCompilerJsonWithTimeout<T>('/api/compiler/semantic-search', body, 35000, signal);
}
