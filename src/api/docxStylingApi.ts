import { apiFetch } from '../utils/apiClient';
import type {
  ApplyDesignerStylesOptions,
  CharacterStyleRole,
  DesignerStyleKit,
  DesignerTargetApp,
  DocumentStyleAnalysisReport,
  InDesignMappingManifest,
  PageFormatId,
  ParagraphStyleRole,
  PrePublishAuditReport,
  StyleRoleOverrideInput,
} from '../../shared/docxStylingCore';
import type { IdmlPackageStats } from '../../shared/indesignIdmlCore';
import type {
  AutoFixActionSummary,
  BatchExportChapterReport,
  DocumentBeforeAfterDiff,
  IdmlPackageInspectionReport,
} from '../../shared/docxPublishWorkbenchCore';

export interface TemplateStyleSummary {
  styleId: string;
  name: string;
  type: 'paragraph' | 'character' | 'table' | 'numbering' | 'other';
  basedOn?: string;
  fontAscii?: string;
  fontCs?: string;
  sizePt?: number;
  colorHex?: string;
  bold?: boolean;
  isCustom: boolean;
}

export interface InspectTemplateApiResponse {
  success: boolean;
  fileName: string;
  totalStyles: number;
  paragraphStyles: TemplateStyleSummary[];
  characterStyles: TemplateStyleSummary[];
  suggestedRoleMap: Partial<Record<ParagraphStyleRole, string>>;
  suggestedCharRoleMap: Partial<Record<CharacterStyleRole, string>>;
  error?: string;
}

export interface AnalyzeDocxStylesApiResponse {
  success: boolean;
  fileName: string;
  analysis: DocumentStyleAnalysisReport;
  prePublishAudit: PrePublishAuditReport;
  generatedDocxBase64?: string;
  error?: string;
}

export interface ApplyDocxStylesApiResponse {
  success: boolean;
  fileName: string;
  docxBase64: string;
  deliveryZipBase64?: string;
  deliveryZipFileName?: string;
  idmlFileName?: string;
  idmlStats?: IdmlPackageStats;
  stats: {
    totalParagraphs: number;
    styledParagraphs: number;
    characterRunsTagged: number;
    underlineRunsPreserved: number;
    directOverridesCleaned: number;
    uniqueStylesInjected: number;
    roleCounts: Record<ParagraphStyleRole, number>;
  };
  manifest: InDesignMappingManifest;
  mappingGuideText: string;
  prePublishAudit: PrePublishAuditReport;
  beforeAfterDiff?: DocumentBeforeAfterDiff;
  error?: string;
}

export interface ExportIdmlApiResponse {
  success: boolean;
  fileName: string;
  idmlBase64: string;
  stats: ApplyDocxStylesApiResponse['stats'];
  idmlStats: IdmlPackageStats;
  manifest: InDesignMappingManifest;
  mappingGuideText: string;
  prePublishAudit: PrePublishAuditReport;
  error?: string;
}

export interface InspectIdmlApiResponse {
  success: boolean;
  fileName: string;
  idmlBase64?: string;
  idmlStats?: IdmlPackageStats;
  inspection: IdmlPackageInspectionReport;
  error?: string;
}

export interface BatchExportIdmlApiResponse {
  success: boolean;
  zipFileName: string;
  zipBase64: string;
  fileCount: number;
  totalParagraphs: number;
  avgReadinessPercent: number;
  kitId: string;
  pageFormat: PageFormatId;
  chapters: BatchExportChapterReport[];
  error?: string;
}

export interface PublishAutoFixApiResponse {
  success: boolean;
  fileName: string;
  docxBase64: string;
  beforeAudit: PrePublishAuditReport;
  afterAudit: PrePublishAuditReport;
  afterAnalysis: DocumentStyleAnalysisReport;
  diff: DocumentBeforeAfterDiff;
  actionsTaken: AutoFixActionSummary[];
  readinessDelta: number;
  stats: ApplyDocxStylesApiResponse['stats'];
  error?: string;
}

export interface PublishAuditApiResponse {
  success: boolean;
  fileName: string;
  audit: PrePublishAuditReport;
  analysis: DocumentStyleAnalysisReport;
  error?: string;
}

export interface StudioAnalyticsSummaryResponse {
  success: boolean;
  generatedAt: string;
  totals: {
    totalDocuments: number;
    totalPages: number;
    totalWords: number;
    avgDurationMs: number;
    digitalFirstCount: number;
    ocrCount: number;
    styleRunsCount: number;
  };
  dailySeries: Array<{
    date: string;
    documents: number;
    pages: number;
    digital: number;
    ocr: number;
  }>;
  methodBreakdown: Array<{
    name: string;
    count: number;
  }>;
  recentDocuments: Array<{
    fileName: string;
    pagesCount: number;
    wordsCount: number;
    extractionMethod: string;
    durationMs: number;
    completedAt: number;
  }>;
  platformReadiness: {
    mcpVersion: string;
    stylingEngineReady: boolean;
    idmlExportReady?: boolean;
    numberingEngineReady: boolean;
    prePublishAuditReady: boolean;
    activeModelsCount: number;
  };
}

async function postJson<T>(
  endpoint: string,
  body: Record<string, unknown>,
  fallbackError: string
): Promise<T> {
  const res = await apiFetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || fallbackError);
  }
  return json as T;
}

export async function fetchDesignerStyleKits(): Promise<Record<string, DesignerStyleKit>> {
  const res = await apiFetch('/api/docx/styles/kits', { method: 'GET' });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.kits) {
    throw new Error(json?.error || 'تعذر تحميل حزم الستايلات الجاهزة.');
  }
  return json.kits as Record<string, DesignerStyleKit>;
}

export async function analyzeDocxStylesRequest(params: {
  docxBase64?: string;
  markdown?: string;
  title?: string;
  fileName: string;
}): Promise<AnalyzeDocxStylesApiResponse> {
  return postJson<AnalyzeDocxStylesApiResponse>(
    '/api/docx/styles/analyze',
    params,
    'تعذر تحليل فقرات وستايلات ملف Word.'
  );
}

export async function inspectDesignerTemplateRequest(params: {
  templateBase64: string;
  fileName: string;
}): Promise<InspectTemplateApiResponse> {
  return postJson<InspectTemplateApiResponse>(
    '/api/docx/styles/inspect-template',
    params,
    'تعذر فحص الستايلات الموجودة في القالب المرفوع.'
  );
}

export async function applyDesignerStylesRequest(params: {
  docxBase64: string;
  fileName: string;
  kitId?: string;
  targetApp?: DesignerTargetApp;
  pageFormat?: PageFormatId;
  cleanDirectFormatting?: boolean;
  roleOverrides?: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
  paragraphRoleOverrides?: Record<number, ParagraphStyleRole>;
  templateBase64?: string;
  templateRoleMap?: Partial<Record<ParagraphStyleRole, string>>;
  templateCharRoleMap?: Partial<Record<CharacterStyleRole, string>>;
  includeDeliveryZip?: boolean;
}): Promise<ApplyDocxStylesApiResponse> {
  return postJson<ApplyDocxStylesApiResponse>(
    '/api/docx/styles/apply',
    params,
    'تعذر تطبيق الستايلات على ملف Word.'
  );
}

export async function exportInDesignIdmlRequest(params: {
  docxBase64: string;
  fileName: string;
  kitId?: string;
  targetApp?: DesignerTargetApp;
  pageFormat?: PageFormatId;
  cleanDirectFormatting?: boolean;
  roleOverrides?: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
  paragraphRoleOverrides?: Record<number, ParagraphStyleRole>;
  templateBase64?: string;
  templateRoleMap?: Partial<Record<ParagraphStyleRole, string>>;
  templateCharRoleMap?: Partial<Record<CharacterStyleRole, string>>;
}): Promise<ExportIdmlApiResponse> {
  return postJson<ExportIdmlApiResponse>(
    '/api/docx/styles/export-idml',
    params,
    'تعذر تصدير حزمة Adobe InDesign (.idml).'
  );
}

export async function inspectIdmlPackageRequest(params: {
  idmlBase64?: string;
  docxBase64?: string;
  fileName: string;
  kitId?: string;
  targetApp?: DesignerTargetApp;
  pageFormat?: PageFormatId;
  cleanDirectFormatting?: boolean;
  roleOverrides?: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
  paragraphRoleOverrides?: Record<number, ParagraphStyleRole>;
  templateBase64?: string;
  templateRoleMap?: Partial<Record<ParagraphStyleRole, string>>;
  templateCharRoleMap?: Partial<Record<CharacterStyleRole, string>>;
}): Promise<InspectIdmlApiResponse> {
  return postJson<InspectIdmlApiResponse>(
    '/api/docx/styles/inspect-idml',
    params,
    'تعذر فحص تفاصيل حزمة InDesign IDML.'
  );
}

export async function batchExportWordAndIdmlRequest(params: {
  files: Array<{ fileName: string; docxBase64: string }>;
  packName?: string;
  kitId?: string;
  targetApp?: DesignerTargetApp;
  pageFormat?: PageFormatId;
  cleanDirectFormatting?: boolean;
  roleOverrides?: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
  templateBase64?: string;
  templateRoleMap?: Partial<Record<ParagraphStyleRole, string>>;
  templateCharRoleMap?: Partial<Record<CharacterStyleRole, string>>;
}): Promise<BatchExportIdmlApiResponse> {
  return postJson<BatchExportIdmlApiResponse>(
    '/api/docx/styles/batch-export',
    params,
    'تعذر تنفيذ التصدير المجمّع لملفات Word و InDesign.'
  );
}

export async function runPrePublishAuditRequest(params: {
  docxBase64: string;
  fileName: string;
}): Promise<PublishAuditApiResponse> {
  return postJson<PublishAuditApiResponse>(
    '/api/docx/publish-audit',
    params,
    'تعذر إجراء فحص ما قبل النشر على الملف.'
  );
}

export async function runPrePublishAutoFixRequest(params: {
  docxBase64: string;
  fileName: string;
  kitId?: string;
  targetApp?: DesignerTargetApp;
  pageFormat?: PageFormatId;
  cleanDirectFormatting?: boolean;
  fixNumbering?: boolean;
  roleOverrides?: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
}): Promise<PublishAutoFixApiResponse> {
  return postJson<PublishAutoFixApiResponse>(
    '/api/docx/publish-autofix',
    params,
    'تعذر تنفيذ الإصلاح التلقائي لملف Word.'
  );
}

export async function fetchStudioAnalyticsSummary(): Promise<StudioAnalyticsSummaryResponse> {
  const res = await apiFetch('/api/analytics/studio-summary', { method: 'GET' });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || 'تعذر تحميل ملخص التحليلات.');
  }
  return json as StudioAnalyticsSummaryResponse;
}

export function base64ToZipBlob(base64: string): Blob {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'application/zip' });
}

export function base64ToIdmlBlob(base64: string): Blob {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'application/vnd.adobe.indesign-idml-package' });
}

export interface BookFactoryChapterReport {
  fileName: string;
  title: string;
  styledDocxPath: string;
  idmlPath: string;
  proofHtmlPath: string;
  paragraphsCount: number;
  styledParagraphs: number;
  underlineRunsPreserved: number;
  quranParagraphsCount: number;
  beforeReadinessPercent: number;
  afterReadinessPercent: number;
  readinessDelta: number;
  readinessStatus: 'ready' | 'needs_attention' | 'blocked';
  actionsTakenCount: number;
  idmlValid: boolean;
  idmlParagraphStylesCount: number;
  idmlCharacterStylesCount: number;
  estimatedProofPages: number;
}

export interface BookFactoryApiResponse {
  success: boolean;
  zipFileName: string;
  zipBase64: string;
  bookTitle: string;
  kitId: string;
  kitNameArabic: string;
  pageFormat: PageFormatId;
  chaptersCount: number;
  totalParagraphs: number;
  totalProofPages: number;
  avgBeforeReadinessPercent: number;
  avgAfterReadinessPercent: number;
  avgReadinessDelta: number;
  chapters: BookFactoryChapterReport[];
  previewProofHtml?: string;
  generatedAt: string;
}

export interface PrintProofApiResponse {
  success: boolean;
  fileName: string;
  html: string;
  pageCount: number;
  spreadCount: number;
  pageFormat: PageFormatId;
}

export async function runBookFactoryRequest(params: {
  files: Array<{ fileName: string; docxBase64: string }>;
  bookTitle?: string;
  authorLine?: string;
  kitId?: string;
  targetApp?: DesignerTargetApp;
  pageFormat?: PageFormatId;
  cleanDirectFormatting?: boolean;
  fixNumbering?: boolean;
  includePrintProof?: boolean;
  showMarginGuides?: boolean;
  showCropMarks?: boolean;
  roleOverrides?: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
  templateBase64?: string;
  templateRoleMap?: Partial<Record<ParagraphStyleRole, string>>;
  templateCharRoleMap?: Partial<Record<CharacterStyleRole, string>>;
}): Promise<BookFactoryApiResponse> {
  return postJson<BookFactoryApiResponse>(
    '/api/book-factory/run',
    params,
    'تعذر تشغيل مصنع الكتاب على الملفات المحددة.'
  );
}

export async function generatePrintProofRequest(params: {
  docxBase64: string;
  fileName: string;
  bookTitle?: string;
  authorLine?: string;
  kitId?: string;
  pageFormat?: PageFormatId;
  showMarginGuides?: boolean;
  showCropMarks?: boolean;
  roleOverrides?: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
  arabicPageNumerals?: boolean;
}): Promise<PrintProofApiResponse> {
  return postJson<PrintProofApiResponse>(
    '/api/docx/styles/print-proof',
    params,
    'تعذر توليد إثبات الطباعة PDF لهذا الملف.'
  );
}

export type {
  ApplyDesignerStylesOptions,
  IdmlPackageStats,
  IdmlPackageInspectionReport,
  DocumentBeforeAfterDiff,
  BatchExportChapterReport,
  AutoFixActionSummary,
};
