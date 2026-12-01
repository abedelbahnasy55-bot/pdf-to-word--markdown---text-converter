import { apiFetch } from '../utils/apiClient';
import type { SmartCorrectionMode } from '../../server/controllers/smartCorrectionRoutes';

export type { SmartCorrectionMode };

export interface SmartCorrectionRequest {
  selectedText: string;
  contextBefore?: string;
  contextAfter?: string;
  mode: SmartCorrectionMode;
  customInstruction?: string;
  preserveQuranVerses?: boolean;
  preserveUnderlines?: boolean;
}

export interface SmartCorrectionResponse {
  success: boolean;
  correctedText: string;
  summaryArabic: string;
  changesList: string[];
  modelUsed?: string;
  metrics: {
    originalWords: number;
    correctedWords: number;
    wordRetentionRatio: number;
    possibleTruncationWarning: boolean;
  };
  error?: string;
}

export async function requestSmartCorrection(
  payload: SmartCorrectionRequest,
  signal?: AbortSignal
): Promise<SmartCorrectionResponse> {
  const res = await apiFetch('/api/smart-correct', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(
      json?.error || 'تعذر إعادة معالجة المنطقة المحددة حالياً. يرجى المحاولة مرة أخرى.'
    );
  }

  return json as SmartCorrectionResponse;
}
