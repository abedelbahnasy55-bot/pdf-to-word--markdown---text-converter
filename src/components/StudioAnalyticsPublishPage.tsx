import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
  CartesianGrid,
} from 'recharts';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Upload,
  RefreshCw,
  Loader2,
  Cloud,
  Wrench,
  Download,
} from 'lucide-react';
import {
  fetchStudioAnalyticsSummary,
  runPrePublishAuditRequest,
  runPrePublishAutoFixRequest,
  type PublishAuditApiResponse,
  type PublishAutoFixApiResponse,
  type StudioAnalyticsSummaryResponse,
} from '../api/docxStylingApi';
import { base64ToDocxBlob, fileToBase64 } from '../api/docxNumberingApi';
import { generateDocxBlob } from '../utils/docxExporter';
import { safeDownloadBlob } from '../utils/fileDownloader';
import {
  listCloudAnalyticsEvents,
  listCloudWorkspaceRecords,
  recordCloudAnalyticsEvent,
  type CloudUsageAnalyticsEvent,
  type CloudWorkspaceRecord,
} from '../utils/studioFirestoreStore';
import { BeforeAfterDiffPanel } from './BeforeAfterDiffPanel';
import type { ActiveWorkspaceDocument } from './ActiveDocumentHandoffBar';

interface StudioAnalyticsPublishPageProps {
  cloudUser: User | null;
  activeWorkspaceDoc?: ActiveWorkspaceDocument | null;
  onActiveDocChange?: (doc: ActiveWorkspaceDocument | null) => void;
  onSignInGoogle: () => void;
  onOpenStylesStudio: () => void;
  onNotify: (msg: string) => void;
}

function formatDurationArabic(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 ث';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) {
    return `${(ms / 1000).toFixed(1)} ث`;
  }
  const mins = Math.floor(totalSec / 60);
  const remSec = totalSec % 60;
  return remSec > 0 ? `${mins} د ${remSec} ث` : `${mins} د`;
}

export const StudioAnalyticsPublishPage: React.FC<StudioAnalyticsPublishPageProps> = ({
  cloudUser,
  activeWorkspaceDoc,
  onActiveDocChange,
  onSignInGoogle,
  onOpenStylesStudio,
  onNotify,
}) => {
  const auditFileRef = useRef<HTMLInputElement | null>(null);

  const [serverSummary, setServerSummary] = useState<StudioAnalyticsSummaryResponse | null>(null);
  const [cloudRecords, setCloudRecords] = useState<CloudWorkspaceRecord[]>([]);
  const [cloudEvents, setCloudEvents] = useState<CloudUsageAnalyticsEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isAuditingFile, setIsAuditingFile] = useState(false);
  const [isAutoFixing, setIsAutoFixing] = useState(false);
  const [isDragOverAudit, setIsDragOverAudit] = useState(false);
  const [auditDocxBase64, setAuditDocxBase64] = useState<string>('');
  const [auditResult, setAuditResult] = useState<PublishAuditApiResponse | null>(null);
  const [autoFixResult, setAutoFixResult] = useState<PublishAutoFixApiResponse | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  async function refreshAllAnalytics() {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [srv, recs, evts] = await Promise.all([
        fetchStudioAnalyticsSummary(),
        listCloudWorkspaceRecords(cloudUser).catch(() => [] as CloudWorkspaceRecord[]),
        listCloudAnalyticsEvents(cloudUser).catch(() => [] as CloudUsageAnalyticsEvent[]),
      ]);
      setServerSummary(srv);
      setCloudRecords(recs);
      setCloudEvents(evts);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'تعذر تحميل بيانات التحليلات.');
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void refreshAllAnalytics();
  }, [cloudUser?.uid]);

  async function runAuditFromBase64(b64: string, fileName: string) {
    setAuditError(null);
    setAutoFixResult(null);
    setIsAuditingFile(true);
    const t0 = Date.now();
    try {
      const res = await runPrePublishAuditRequest({
        docxBase64: b64,
        fileName,
      });
      setAuditDocxBase64(b64);
      setAuditResult(res);
      onActiveDocChange?.({
        id: `analytics_${Date.now()}`,
        fileName: res.fileName,
        title: res.fileName.replace(/\.docx$/i, ''),
        source: 'analytics',
        docxBase64: b64,
        paragraphsCount: res.analysis.nonEmptyParagraphs,
        readinessPercent: res.audit.readinessPercent,
        updatedAt: Date.now(),
      });
      onNotify(
        `اكتمل فحص ما قبل النشر لملف ${res.fileName}: الجاهزية ${res.audit.readinessPercent}%.`
      );
      void recordCloudAnalyticsEvent(cloudUser, {
        eventType: 'publish_audit',
        paragraphsCount: res.analysis.nonEmptyParagraphs,
        readinessPercent: res.audit.readinessPercent,
        durationMs: Date.now() - t0,
      }).catch(() => {});
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'تعذر فحص ملف Word.');
    } finally {
      setIsAuditingFile(false);
    }
  }

  async function handleAuditDocxUpload(file: File) {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.docx') && !lower.endsWith('.dotx')) {
      setAuditError('يرجى رفع ملف Word صالح بامتداد .docx لإجراء فحص ما قبل النشر.');
      return;
    }
    try {
      const b64 = await fileToBase64(file);
      await runAuditFromBase64(b64, file.name);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'تعذر قراءة ملف Word.');
    }
  }

  async function handleAuditActiveWorkspaceDoc() {
    if (!activeWorkspaceDoc) return;
    setAuditError(null);
    try {
      let b64 = activeWorkspaceDoc.docxBase64;
      if (!b64 && activeWorkspaceDoc.markdown) {
        const blob = await generateDocxBlob({
          title: activeWorkspaceDoc.title || activeWorkspaceDoc.fileName,
          markdown: activeWorkspaceDoc.markdown,
          isRtl: true,
        });
        b64 = await fileToBase64(blob);
      }
      if (!b64) {
        setAuditError('لا تتوفر بيانات قابلة للفحص في الملف النشط حالياً.');
        return;
      }
      await runAuditFromBase64(b64, activeWorkspaceDoc.fileName);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'تعذر تجهيز الملف النشط للفحص.');
    }
  }

  async function handleRunAutoFix() {
    if (!auditResult || !auditDocxBase64) return;
    setAuditError(null);
    setIsAutoFixing(true);
    const t0 = Date.now();
    try {
      const fixed = await runPrePublishAutoFixRequest({
        docxBase64: auditDocxBase64,
        fileName: auditResult.fileName,
        cleanDirectFormatting: true,
        fixNumbering: true,
      });
      setAutoFixResult(fixed);
      setAuditDocxBase64(fixed.docxBase64);
      setAuditResult({
        success: true,
        fileName: fixed.fileName,
        audit: fixed.afterAudit,
        analysis: fixed.afterAnalysis,
      });
      onActiveDocChange?.({
        id: `autofix_${Date.now()}`,
        fileName: fixed.fileName,
        title: fixed.fileName.replace(/\.docx$/i, ''),
        source: 'analytics',
        docxBase64: fixed.docxBase64,
        paragraphsCount: fixed.afterAnalysis.nonEmptyParagraphs,
        readinessPercent: fixed.afterAudit.readinessPercent,
        updatedAt: Date.now(),
      });
      onNotify(
        `تم الإصلاح التلقائي لملف ${fixed.fileName}: الجاهزية ${fixed.beforeAudit.readinessPercent}% ← ${fixed.afterAudit.readinessPercent}%.`
      );
      void recordCloudAnalyticsEvent(cloudUser, {
        eventType: 'pre_publish_autofix',
        paragraphsCount: fixed.afterAnalysis.nonEmptyParagraphs,
        readinessPercent: fixed.afterAudit.readinessPercent,
        durationMs: Date.now() - t0,
      }).catch(() => {});
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'تعذر تنفيذ الإصلاح التلقائي.');
    } finally {
      setIsAutoFixing(false);
    }
  }

  const deviceBreakdown = useMemo(() => {
    const counts = { desktop: 0, tablet: 0, mobile: 0 };
    for (const ev of cloudEvents) {
      if (ev.deviceClass in counts) {
        counts[ev.deviceClass]++;
      }
    }
    return [
      { name: 'كمبيوتر', count: counts.desktop },
      { name: 'تابلت', count: counts.tablet },
      { name: 'موبايل', count: counts.mobile },
    ];
  }, [cloudEvents]);

  const avgCloudReadiness = useMemo(() => {
    if (cloudRecords.length === 0) return null;
    const sum = cloudRecords.reduce((acc, r) => acc + r.readinessPercent, 0);
    return Math.round(sum / cloudRecords.length);
  }, [cloudRecords]);

  return (
    <div dir="rtl" className="w-full space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#DED8CE] dark:border-[#2A2825] pb-5">
        <div className="space-y-1">
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#171614] dark:text-[#F2EFE9] tracking-tight">
            التحليلات وفحص ما قبل النشر
          </h1>
          <p className="text-xs sm:text-sm text-[#5E584F] dark:text-[#A19A8F]">
            إحصائيات حقيقية لأداء التحويل، جودة الملفات، وفحص فوري لأي ملف Word قبل التسليم للطباعة أو InDesign.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!cloudUser && (
            <button
              type="button"
              onClick={onSignInGoogle}
              className="min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-md border border-[#D8D2C7] dark:border-[#32302B] bg-white dark:bg-[#181715] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] text-[#171614] dark:text-[#F2EFE9] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Cloud className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>مزامنة سجلك في Firestore</span>
            </button>
          )}
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void refreshAllAnalytics()}
            className="min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-md border border-[#D8D2C7] dark:border-[#32302B] bg-white dark:bg-[#181715] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] text-[#171614] dark:text-[#F2EFE9] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} strokeWidth={1.5} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {/* Section 1: Standalone Pre-Publish Verification Gate (Drag-and-Drop enabled) */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragOverAudit(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragOverAudit(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragOverAudit(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void handleAuditDocxUpload(f);
        }}
        className={`rounded-lg border bg-white dark:bg-[#181715] p-5 sm:p-6 space-y-4 transition-colors ${
          isDragOverAudit
            ? 'border-[#1B4D3E] dark:border-[#56A88B] bg-[#1B4D3E]/[0.04] dark:bg-[#56A88B]/[0.08]'
            : 'border-[#E5E0D8] dark:border-[#2A2825]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFECE5] dark:border-[#24221F] pb-4">
          <div className="space-y-1">
            <h2 className="font-editorial text-lg font-bold text-[#171614] dark:text-[#F2EFE9]">
              بوابة فحص ما قبل النشر (Pre-Publish QA Gate)
            </h2>
            <p className="text-xs text-[#5E584F] dark:text-[#A19A8F]">
              اسحب أو ارفع أي ملف Word (.docx) للتأكد من سلامة styles.xml، اتجاه BiDi، عدم وجود ترقيم مزدوج، سلامة الآيات ﴿...﴾، وحفظ خطوط الإعراب قبل الطباعة.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeWorkspaceDoc && (
              <button
                type="button"
                disabled={isAuditingFile || isAutoFixing}
                onClick={() => void handleAuditActiveWorkspaceDoc()}
                className="min-h-[42px] px-3.5 py-2 text-xs font-semibold rounded-md border border-[#1B4D3E]/35 dark:border-[#56A88B]/40 bg-[#1B4D3E]/8 dark:bg-[#56A88B]/12 hover:bg-[#1B4D3E]/15 dark:hover:bg-[#56A88B]/20 text-[#1B4D3E] dark:text-[#56A88B] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>فحص الملف النشط</span>
              </button>
            )}
            <button
              type="button"
              disabled={isAuditingFile || isAutoFixing}
              onClick={() => auditFileRef.current?.click()}
              className="min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-md bg-[#171614] dark:bg-[#F2EFE9] hover:bg-[#2E2B27] dark:hover:bg-[#DFDBD2] text-[#F6F4EF] dark:text-[#141311] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isAuditingFile ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
              ) : (
                <Upload className="w-4 h-4" strokeWidth={1.5} />
              )}
              <span>فحص ملف Word (.docx)</span>
            </button>
          </div>

          <input
            ref={auditFileRef}
            type="file"
            accept=".docx,.dotx"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleAuditDocxUpload(f);
              e.target.value = '';
            }}
          />
        </div>

        {auditError && (
          <p className="text-xs text-[#9F2B1D] dark:text-[#E68A7C] bg-[#FAEEEB] dark:bg-[#2B1714] border border-[#E5B8AE] dark:border-[#5C2921] rounded-md p-3">
            {auditError}
          </p>
        )}

        {auditResult ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-md bg-[#FAF8F4] dark:bg-[#141311] border border-[#E5E0D8] dark:border-[#2A2825]">
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
                  {auditResult.fileName}
                </p>
                <p className="text-xs text-[#5E584F] dark:text-[#A19A8F] tabular-nums">
                  {auditResult.audit.summary.totalParagraphs} فقرة · تغطية الستايلات{' '}
                  {auditResult.audit.summary.namedStylesRatioPercent}% · تغطية RTL{' '}
                  {auditResult.audit.summary.arabicRtlCoveragePercent}% ·{' '}
                  {auditResult.audit.summary.quranVersesCount} آية ·{' '}
                  {auditResult.audit.summary.underlineRunsCount} تسطير
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`text-2xl font-bold font-mono-code tabular-nums ${
                    auditResult.audit.readinessStatus === 'ready'
                      ? 'text-[#1B4D3E] dark:text-[#56A88B]'
                      : auditResult.audit.readinessStatus === 'needs_attention'
                      ? 'text-[#9A6B26] dark:text-[#DFB76A]'
                      : 'text-[#9F2B1D] dark:text-[#E68A7C]'
                  }`}
                >
                  {auditResult.audit.readinessPercent}%
                </span>
                {auditDocxBase64 && (
                  <button
                    type="button"
                    disabled={isAutoFixing}
                    onClick={() => void handleRunAutoFix()}
                    className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[#1B4D3E] dark:bg-[#56A88B] hover:opacity-90 text-white dark:text-[#0F1210] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    {isAutoFixing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
                    ) : (
                      <Wrench className="w-3.5 h-3.5" strokeWidth={1.5} />
                    )}
                    <span>إصلاح تلقائي فوري</span>
                  </button>
                )}
                {auditResult.audit.readinessStatus !== 'ready' && (
                  <button
                    type="button"
                    onClick={onOpenStylesStudio}
                    className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] text-[#171614] dark:text-[#F2EFE9] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] cursor-pointer whitespace-nowrap"
                  >
                    فتح في استوديو الستايلات
                  </button>
                )}
              </div>
            </div>

            {autoFixResult && (
              <div className="space-y-4">
                <div className="p-4 rounded-md border border-[#1B4D3E]/30 dark:border-[#56A88B]/35 bg-[#1B4D3E]/[0.06] dark:bg-[#56A88B]/[0.10] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs sm:text-sm font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums">
                      نتيجة الإصلاح التلقائي: {autoFixResult.beforeAudit.readinessPercent}% ←{' '}
                      <span className="text-[#1B4D3E] dark:text-[#56A88B]">
                        {autoFixResult.afterAudit.readinessPercent}%
                      </span>
                      {autoFixResult.readinessDelta > 0 ? ` (+${autoFixResult.readinessDelta}%)` : ''}
                    </p>
                    <ul className="text-xs text-[#4C4740] dark:text-[#C5BEB3] space-y-0.5 list-disc list-inside">
                      {autoFixResult.actionsTaken.map((act, idx) => (
                        <li key={idx}>
                          {act.labelArabic}
                          {typeof act.count === 'number' && act.count > 0
                            ? ` (${act.count})`
                            : ''}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      safeDownloadBlob(
                        base64ToDocxBlob(autoFixResult.docxBase64),
                        autoFixResult.fileName
                      )
                    }
                    className="min-h-[38px] px-4 py-1.5 text-xs font-semibold rounded-md bg-[#171614] dark:bg-[#F2EFE9] text-[#F6F4EF] dark:text-[#141311] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>تنزيل الملف المُصلَح</span>
                  </button>
                </div>

                {autoFixResult.diff && (
                  <BeforeAfterDiffPanel
                    diff={autoFixResult.diff}
                    title="مقارنة التغييرات بعد الإصلاح التلقائي"
                    beforeLabel="قبل الإصلاح"
                    afterLabel="بعد الإصلاح"
                  />
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {auditResult.audit.checks.map((chk) => (
                <div
                  key={chk.id}
                  className="p-3.5 rounded-md border border-[#E5E0D8] dark:border-[#2A2825] flex items-start gap-2.5"
                >
                  {chk.status === 'pass' ? (
                    <CheckCircle2
                      strokeWidth={1.5}
                      className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B] shrink-0 mt-0.5"
                    />
                  ) : chk.status === 'warn' ? (
                    <AlertTriangle
                      strokeWidth={1.5}
                      className="w-4 h-4 text-[#9A6B26] dark:text-[#DFB76A] shrink-0 mt-0.5"
                    />
                  ) : (
                    <XCircle
                      strokeWidth={1.5}
                      className="w-4 h-4 text-[#9F2B1D] dark:text-[#E68A7C] shrink-0 mt-0.5"
                    />
                  )}
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
                      {chk.titleArabic}
                    </p>
                    <p className="text-xs text-[#5E584F] dark:text-[#A19A8F] leading-relaxed">
                      {chk.detailArabic}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="py-2 text-xs text-[#6E675C] dark:text-[#968F83]">
            اسحب ملف Word وأفلته هنا أو اضغط على الزر أعلاه لتشغيل 8 فحوصات حتمية دقيقة قبل إرساله للمطبعة أو Adobe InDesign.
          </p>
        )}
      </section>

      {/* Loading / Error for Analytics */}
      {loadError && (
        <div className="p-4 rounded-lg border border-[#E5B8AE] dark:border-[#5C2921] bg-[#FAEEEB] dark:bg-[#2B1714] text-xs text-[#9F2B1D] dark:text-[#E68A7C]">
          {loadError}
        </div>
      )}

      {isLoading && !serverSummary ? (
        <div className="p-8 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] text-center text-xs text-[#6E675C] dark:text-[#968F83]">
          جاري تحميل بيانات التحليلات...
        </div>
      ) : (
        serverSummary && (
          <>
            {/* KPI Row */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715]">
                <p className="text-xs text-[#7C7569] dark:text-[#968F83]">المستندات المحوّلة</p>
                <p className="text-2xl sm:text-3xl font-bold font-mono-code tabular-nums text-[#171614] dark:text-[#F2EFE9] mt-1.5">
                  {serverSummary.totals.totalDocuments.toLocaleString('en-US')}
                </p>
                <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] mt-1 tabular-nums">
                  {serverSummary.totals.totalPages.toLocaleString('en-US')} صفحة موثقة
                  {cloudRecords.length > 0 ? ` · ${cloudRecords.length} سجل ستايلات` : ''}
                </p>
              </div>

              <div className="p-5 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715]">
                <p className="text-xs text-[#7C7569] dark:text-[#968F83]">إجمالي الكلمات المستخرجة</p>
                <p className="text-2xl sm:text-3xl font-bold font-mono-code tabular-nums text-[#171614] dark:text-[#F2EFE9] mt-1.5">
                  {serverSummary.totals.totalWords.toLocaleString('en-US')}
                </p>
                <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] mt-1">
                  نقل حرفي 100% بدون اختصار
                </p>
              </div>

              <div className="p-5 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715]">
                <p className="text-xs text-[#7C7569] dark:text-[#968F83]">متوسط زمن المعالجة</p>
                <p className="text-2xl sm:text-3xl font-bold font-mono-code tabular-nums text-[#171614] dark:text-[#F2EFE9] mt-1.5">
                  {formatDurationArabic(serverSummary.totals.avgDurationMs)}
                </p>
                <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] mt-1 tabular-nums">
                  رقمي مباشر: {serverSummary.totals.digitalFirstCount} · OCR:{' '}
                  {serverSummary.totals.ocrCount}
                </p>
              </div>

              <div className="p-5 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715]">
                <p className="text-xs text-[#7C7569] dark:text-[#968F83]">متوسط جاهزية النشر (Firestore)</p>
                <p className="text-2xl sm:text-3xl font-bold font-mono-code tabular-nums text-[#1B4D3E] dark:text-[#56A88B] mt-1.5">
                  {avgCloudReadiness !== null ? `${avgCloudReadiness}%` : '—'}
                </p>
                <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] mt-1 tabular-nums">
                  {cloudUser
                    ? `${cloudRecords.length} سجل سحابي متزامن`
                    : 'سجّل الدخول لمزامنة سجلك'}
                </p>
              </div>
            </section>

            {/* Charts Grid */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Pages Over Time */}
              <div className="lg:col-span-7 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-editorial text-base font-bold text-[#171614] dark:text-[#F2EFE9]">
                    حجم الصفحات المعالجة عبر الزمن
                  </h3>
                  <span className="text-xs text-[#7C7569] dark:text-[#968F83]">بيانات فعلية</span>
                </div>
                <div className="h-64 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={serverSummary.dailySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#8a827529" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#8a8275' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#8a8275' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#181715',
                          border: '1px solid #2e2c28',
                          borderRadius: '6px',
                          color: '#f2efe9',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="pages"
                        name="الصفحات"
                        stroke="#1B4D3E"
                        fill="#56A88B33"
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Extraction Methods (Theme-visible Pine Fill) */}
              <div className="lg:col-span-5 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-editorial text-base font-bold text-[#171614] dark:text-[#F2EFE9]">
                    توزيع طرق الاستخراج
                  </h3>
                  <span className="text-xs text-[#7C7569] dark:text-[#968F83] tabular-nums">
                    {serverSummary.totals.totalDocuments} ملف
                  </span>
                </div>
                <div className="h-64 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={serverSummary.methodBreakdown}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#8a827529" />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#8a8275' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#8a8275' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#181715',
                          border: '1px solid #2e2c28',
                          borderRadius: '6px',
                          color: '#f2efe9',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="count" name="عدد الملفات" fill="#2E6F5A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            {/* Cloud Synced Records & Device Distribution */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] p-5 space-y-3">
                <div className="flex items-center justify-between border-b border-[#EFECE5] dark:border-[#24221F] pb-3">
                  <h3 className="font-editorial text-base font-bold text-[#171614] dark:text-[#F2EFE9]">
                    أحدث السجلات الموثقة في المنصة
                  </h3>
                  <span className="text-xs text-[#7C7569] dark:text-[#968F83] tabular-nums">
                    آخر {serverSummary.recentDocuments.length} ملفات
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-right">
                    <thead>
                      <tr className="border-b border-[#EFECE5] dark:border-[#24221F] text-[#7C7569] dark:text-[#968F83]">
                        <th className="py-2.5 font-semibold">اسم المستند</th>
                        <th className="py-2.5 font-semibold">الصفحات</th>
                        <th className="py-2.5 font-semibold">الكلمات</th>
                        <th className="py-2.5 font-semibold">الزمن</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0ECE4] dark:divide-[#24221F]">
                      {serverSummary.recentDocuments.map((docRow, idx) => (
                        <tr
                          key={`${docRow.fileName}_${idx}`}
                          className="hover:bg-[#FAF8F4] dark:hover:bg-[#1E1D1A]"
                        >
                          <td className="py-2.5 font-medium text-[#171614] dark:text-[#F2EFE9] max-w-[260px] truncate">
                            {docRow.fileName}
                          </td>
                          <td className="py-2.5 font-mono-code tabular-nums text-[#5E584F] dark:text-[#A8A196]">
                            {docRow.pagesCount}
                          </td>
                          <td className="py-2.5 font-mono-code tabular-nums text-[#5E584F] dark:text-[#A8A196]">
                            {docRow.wordsCount.toLocaleString('en-US')}
                          </td>
                          <td className="py-2.5 font-mono-code tabular-nums text-[#7C7569] dark:text-[#968F83]">
                            {formatDurationArabic(docRow.durationMs)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="lg:col-span-4 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] p-5 space-y-4">
                <h3 className="font-editorial text-base font-bold text-[#171614] dark:text-[#F2EFE9] border-b border-[#EFECE5] dark:border-[#24221F] pb-3">
                  الاستخدام حسب نوع الجهاز (Firestore)
                </h3>
                {cloudEvents.length === 0 ? (
                  <p className="text-xs text-[#6E675C] dark:text-[#968F83] py-6 text-center leading-relaxed">
                    {cloudUser
                      ? 'سيظهر توزيع استخدامك بين الكمبيوتر والتابلت والموبايل فور تنفيذ أول عملية تجهيز ستايلات أو فحص.'
                      : 'سجّل الدخول بحساب Google لتتبع إحصائيات أجهزتك وقوالبك سحابياً.'}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {deviceBreakdown.map((row) => {
                      const pct =
                        cloudEvents.length > 0
                          ? Math.round((row.count / cloudEvents.length) * 100)
                          : 0;
                      return (
                        <div key={row.name} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#171614] dark:text-[#F2EFE9]">
                              {row.name}
                            </span>
                            <span className="font-mono-code tabular-nums text-[#7C7569] dark:text-[#968F83]">
                              {row.count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 rounded-xs bg-[#EFECE5] dark:bg-[#262420] overflow-hidden">
                            <div
                              className="h-full bg-[#1B4D3E] dark:bg-[#56A88B]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </>
        )
      )}
    </div>
  );
};
