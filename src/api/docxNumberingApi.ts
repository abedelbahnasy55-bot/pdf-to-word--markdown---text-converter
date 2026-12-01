import { apiFetch } from '../utils/apiClient';
import type {
  DocxNumberingChange,
  DocxRestyleTarget,
  DocxStripOptions,
  DocxSyncOptions,
  DocxRestyleOptions,
} from '../../shared/docxNumberingCore';
import type {
  CustomNumberingBlueprint,
  DocumentNumberingScanReport,
  NumberingAnomalyReport,
  LevelInventoryEntry,
  CustomPrefixOverrideRule,
  ExamHeaderStyle,
  MainQuestionStyle,
  SubSectionStyle,
  ItemNumberStyle,
  ChoiceStyle,
  BulletAction,
  ResetScope,
} from '../../shared/docxNumberingRulesCore';
import type { FontProfileId } from '../../shared/typographyDocxCore';

export type {
  DocxNumberingChange,
  DocxRestyleTarget,
  DocxStripOptions,
  DocxSyncOptions,
  DocxRestyleOptions,
  CustomNumberingBlueprint,
  DocumentNumberingScanReport,
  NumberingAnomalyReport,
  LevelInventoryEntry,
  CustomPrefixOverrideRule,
  ExamHeaderStyle,
  MainQuestionStyle,
  SubSectionStyle,
  ItemNumberStyle,
  ChoiceStyle,
  BulletAction,
  ResetScope,
};

export interface DocxNumberingApiResponse {
  success: boolean;
  fileName: string;
  docxBase64: string;
  stats: {
    totalParagraphs: number;
    modifiedParagraphs: number;
    autoListsRemoved: number;
    removedOrphans: number;
    matchedWithPdf?: number;
    repairedSequences?: number;
    strippedStrayParens?: number;
  };
  changes: DocxNumberingChange[];
  extractionSource?: 'provided_text' | 'digital_pdf' | 'vision_ocr' | 'hybrid_pdf' | 'docx_xml';
  totalPdfPages?: number;
  beforeHealthScore?: number;
  afterHealthScore?: number;
  error?: string;
}

export interface DocumentScanApiResponse {
  success: boolean;
  sourceType: 'docx' | 'pdf' | 'image' | 'markdown';
  fileName: string;
  totalPages: number;
  extractionSource: 'docx_xml' | 'digital_pdf' | 'hybrid_pdf' | 'vision_ocr' | 'provided_text';
  report: DocumentNumberingScanReport;
  extractedMarkdown?: string;
  error?: string;
}

export function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف المختار.'));
    reader.readAsDataURL(file);
  });
}

export function base64ToDocxBlob(base64: string): Blob {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

async function postJson<T>(endpoint: string, body: Record<string, unknown>, fallbackErr: string): Promise<T> {
  const res = await apiFetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || fallbackErr);
  }
  return json as T;
}

export async function stripDocxNumberingRequest(params: {
  docxBase64: string;
  fileName: string;
  options?: DocxStripOptions;
}): Promise<DocxNumberingApiResponse> {
  return postJson<DocxNumberingApiResponse>(
    '/api/docx/numbering/strip',
    params,
    'تعذر تنفيذ إزالة الترقيم من ملف Word.'
  );
}

export async function syncDocxNumberingWithPdfRequest(params: {
  docxBase64: string;
  fileName: string;
  pdfBase64?: string;
  pdfText?: string;
  options?: DocxSyncOptions;
}): Promise<DocxNumberingApiResponse> {
  return postJson<DocxNumberingApiResponse>(
    '/api/docx/numbering/sync-with-pdf',
    params,
    'تعذر مطابقة ترقيم ملف Word مع PDF الأصلي.'
  );
}

export async function restyleDocxNumberingRequest(params: {
  docxBase64: string;
  fileName: string;
  targetStyle: DocxRestyleTarget;
  options?: DocxRestyleOptions;
}): Promise<DocxNumberingApiResponse> {
  return postJson<DocxNumberingApiResponse>(
    '/api/docx/numbering/restyle',
    params,
    'تعذر توحيد نمط الترقيم في ملف Word.'
  );
}

export async function scanDocumentNumberingRequest(params: {
  fileBase64?: string;
  fileName?: string;
  markdownText?: string;
}): Promise<DocumentScanApiResponse> {
  return postJson<DocumentScanApiResponse>(
    '/api/docx/numbering/scan',
    params,
    'تعذر فحص بنية الترقيم في المستند.'
  );
}

export async function applyNumberingBlueprintRequest(params: {
  fileBase64?: string;
  fileName?: string;
  markdownText?: string;
  blueprint: CustomNumberingBlueprint;
  fontProfile?: FontProfileId;
}): Promise<DocxNumberingApiResponse> {
  return postJson<DocxNumberingApiResponse>(
    '/api/docx/numbering/apply-rules',
    params,
    'تعذر تطبيق قواعد الترقيم المخصصة على المستند.'
  );
}
