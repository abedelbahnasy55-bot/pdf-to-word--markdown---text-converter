import React, { useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Upload,
  Trash2,
  Loader2,
  Download,
  Printer,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  FolderPlus,
  BookOpen,
} from 'lucide-react';
import {
  DESIGNER_STYLE_KITS,
  DEFAULT_DESIGNER_KIT_ID,
  type PageFormatId,
} from '../../shared/docxStylingCore';
import {
  base64ToZipBlob,
  runBookFactoryRequest,
  type BookFactoryApiResponse,
} from '../api/docxStylingApi';
import { fileToBase64 } from '../api/docxNumberingApi';
import { generateDocxBlob } from '../utils/docxExporter';
import { safeDownloadBlob } from '../utils/fileDownloader';
import {
  recordCloudAnalyticsEvent,
  saveBookProject,
  type SavedBookProject,
  type SavedStylePreset,
} from '../utils/studioFirestoreStore';
import type { ActiveWorkspaceDocument } from './ActiveDocumentHandoffBar';
import {
  SharedStylePresetPicker,
  resolveKitAndOverridesFromSelection,
} from './SharedStylePresetPicker';
import { PrintProofModal } from './styles/PrintProofModal';
import { BookProjectsPanel } from './styles/BookProjectsPanel';
import { CustomSelect } from './ui';

interface QueuedChapter {
  id: string;
  fileName: string;
  sizeBytes: number;
  docxBase64: string;
}

interface BookFactoryPanelProps {
  cloudUser: User | null;
  savedPresets: SavedStylePreset[];
  activeWorkspaceDoc?: ActiveWorkspaceDocument | null;
  onNotify: (msg: string) => void;
}

export const BookFactoryPanel: React.FC<BookFactoryPanelProps> = ({
  cloudUser,
  savedPresets,
  activeWorkspaceDoc,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [chapters, setChapters] = useState<QueuedChapter[]>([]);
  const [bookTitle, setBookTitle] = useState('');
  const [authorLine, setAuthorLine] = useState('');
  const [selectedPresetKey, setSelectedPresetKey] = useState<string>(`kit:${DEFAULT_DESIGNER_KIT_ID}`);
  const [pageFormat, setPageFormat] = useState<PageFormatId>('B5');

  // Simple Mode by default — advanced pre-press options folded cleanly
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [fixNumbering, setFixNumbering] = useState(true);
  const [includePrintProof, setIncludePrintProof] = useState(true);
  const [showMarginGuides, setShowMarginGuides] = useState(true);
  const [showCropMarks, setShowCropMarks] = useState(true);
  const [cleanDirectFormatting, setCleanDirectFormatting] = useState(true);

  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<BookFactoryApiResponse | null>(null);
  const [showProofModal, setShowProofModal] = useState(false);
  const [activeProject, setActiveProject] = useState<SavedBookProject | null>(null);
  const [projectsRefreshKey, setProjectsRefreshKey] = useState(0);

  const resolvedStyle = useMemo(
    () => resolveKitAndOverridesFromSelection(selectedPresetKey, savedPresets),
    [savedPresets, selectedPresetKey]
  );

  const addFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);
    const added: QueuedChapter[] = [];
    for (const file of Array.from(fileList)) {
      if (!/\.docx$/i.test(file.name)) continue;
      if (chapters.length + added.length >= 20) {
        onNotify('الحد الأقصى لمصنع الكتاب هو 20 فصلاً في الحزمة الواحدة.');
        break;
      }
      const b64 = await fileToBase64(file);
      added.push({
        id: `ch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        fileName: file.name,
        sizeBytes: file.size,
        docxBase64: b64,
      });
    }
    if (added.length === 0) {
      setErrorMsg('يرجى اختيار ملفات Word بصيغة (.docx) صالحة.');
      return;
    }
    setChapters((prev) => [...prev, ...added]);
    if (!bookTitle && added[0]) {
      setBookTitle(added[0].fileName.replace(/\.docx$/i, '').slice(0, 100));
    }
  };

  const handlePullActiveDoc = async () => {
    if (!activeWorkspaceDoc) return;
    setErrorMsg(null);
    try {
      let b64 = activeWorkspaceDoc.docxBase64;
      if (!b64 && activeWorkspaceDoc.markdown) {
        const blob = await generateDocxBlob({
          markdown: activeWorkspaceDoc.markdown,
          title: activeWorkspaceDoc.title,
        });
        b64 = await fileToBase64(new File([blob], activeWorkspaceDoc.fileName, { type: blob.type }));
      }
      if (!b64) {
        setErrorMsg('لا يحتوي الملف النشط على بيانات قابلة للتحويل إلى Word.');
        return;
      }
      setChapters((prev) => [
        ...prev,
        {
          id: `act_${Date.now()}`,
          fileName: activeWorkspaceDoc.fileName.endsWith('.docx')
            ? activeWorkspaceDoc.fileName
            : `${activeWorkspaceDoc.fileName}.docx`,
          sizeBytes: Math.round((b64.length * 3) / 4),
          docxBase64: b64,
        },
      ]);
      if (!bookTitle) {
        setBookTitle(activeWorkspaceDoc.title || activeWorkspaceDoc.fileName.replace(/\.docx$/i, ''));
      }
      onNotify('تمت إضافة الملف النشط إلى قائمة فصول مصنع الكتاب.');
    } catch {
      setErrorMsg('تعذر استيراد الملف النشط إلى قائمة الفصول.');
    }
  };

  const handleRunFactory = async () => {
    if (chapters.length === 0) {
      setErrorMsg('أضف فصلاً واحداً على الأقل لتشغيل مصنع الكتاب.');
      return;
    }
    setIsRunning(true);
    setErrorMsg(null);
    const startMs = Date.now();
    try {
      const response = await runBookFactoryRequest({
        files: chapters.map((c) => ({ fileName: c.fileName, docxBase64: c.docxBase64 })),
        bookTitle: bookTitle.trim() || 'مشروع كتاب',
        authorLine: authorLine.trim() || undefined,
        kitId: resolvedStyle.kitId,
        pageFormat,
        cleanDirectFormatting,
        fixNumbering,
        includePrintProof,
        showMarginGuides,
        showCropMarks,
        roleOverrides: resolvedStyle.roleOverrides,
      });

      setResult(response);
      onNotify(
        `اكتمل مصنع الكتاب: ${response.chaptersCount} فصل بمتوسط جاهزية ${response.avgAfterReadinessPercent}%.`
      );

      // Persist project + version snapshot automatically in Firestore (or local mirror)
      try {
        const nextVer = (activeProject?.latestVersion || 0) + 1;
        const saved = await saveBookProject(cloudUser, {
          id: activeProject?.id,
          title: response.bookTitle,
          authorLine: authorLine.trim() || undefined,
          kitId: response.kitId,
          presetId: selectedPresetKey.startsWith('preset:')
            ? selectedPresetKey.slice(7)
            : undefined,
          pageFormat: response.pageFormat,
          chapters: response.chapters.map((ch) => ({
            fileName: ch.fileName,
            title: ch.title,
            paragraphsCount: ch.paragraphsCount,
            readinessPercent: ch.afterReadinessPercent,
            proofPages: ch.estimatedProofPages,
          })),
          latestVersion: nextVer,
          lastReadinessPercent: response.avgAfterReadinessPercent,
          versionNote: `تشغيل مصنع الكتاب (${response.chaptersCount} فصل) — جاهزية ${response.avgAfterReadinessPercent}%`,
          actionKind: 'book_factory_run',
          existingCreatedAtMs: activeProject?.createdAtMs,
        });
        setActiveProject(saved);
        setProjectsRefreshKey((k) => k + 1);
      } catch {
        // Non-blocking project save
      }

      // Record analytics event
      recordCloudAnalyticsEvent(cloudUser, {
        eventType: 'book_factory_exported',
        kitId: response.kitId,
        paragraphsCount: response.totalParagraphs,
        readinessPercent: response.avgAfterReadinessPercent,
        durationMs: Date.now() - startMs,
      }).catch(() => {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تشغيل مصنع الكتاب.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleSaveProjectOnly = async () => {
    const titleToSave = bookTitle.trim() || 'مشروع كتاب جديد';
    try {
      const nextVer = (activeProject?.latestVersion || 0) + 1;
      const saved = await saveBookProject(cloudUser, {
        id: activeProject?.id,
        title: titleToSave,
        authorLine: authorLine.trim() || undefined,
        kitId: resolvedStyle.kitId,
        presetId: selectedPresetKey.startsWith('preset:') ? selectedPresetKey.slice(7) : undefined,
        pageFormat,
        chapters: chapters.map((ch) => ({
          fileName: ch.fileName,
          title: ch.fileName.replace(/\.docx$/i, ''),
          paragraphsCount: 0,
          readinessPercent: activeProject?.lastReadinessPercent || 0,
        })),
        latestVersion: nextVer,
        lastReadinessPercent: result?.avgAfterReadinessPercent || activeProject?.lastReadinessPercent || 0,
        versionNote: activeProject ? 'تحديث قائمة الفصول والإعدادات' : 'إنشاء مشروع كتاب جديد',
        actionKind: activeProject ? 'chapters_updated' : 'created',
        existingCreatedAtMs: activeProject?.createdAtMs,
      });
      setActiveProject(saved);
      setProjectsRefreshKey((k) => k + 1);
      onNotify(`تم حفظ مشروع «${saved.title}» (الإصدار ${saved.latestVersion}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ المشروع.');
    }
  };

  const handleSelectSavedProject = (project: SavedBookProject) => {
    setActiveProject(project);
    setBookTitle(project.title);
    setAuthorLine(project.authorLine || '');
    setPageFormat(project.pageFormat);
    if (project.presetId) {
      setSelectedPresetKey(`preset:${project.presetId}`);
    } else if (DESIGNER_STYLE_KITS[project.kitId]) {
      setSelectedPresetKey(`kit:${project.kitId}`);
    }
    onNotify(`تم فتح إعدادات مشروع «${project.title}» — أعد إرفاق ملفات الفصول للتصدير.`);
  };

  const handleDownloadZip = () => {
    if (!result) return;
    safeDownloadBlob(base64ToZipBlob(result.zipBase64), result.zipFileName);
  };

  return (
    <div dir="rtl" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E0D8] dark:border-[#2A2825] pb-5">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[#1B4D3E] dark:text-[#56A88B] tracking-wide">
            خط الإنتاج المتكامل
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#171614] dark:text-[#F2EFE9]">
            مصنع الكتاب بضغطة واحدة
          </h1>
          <p className="text-sm text-[#5E584F] dark:text-[#A19A8F] max-w-2xl">
            أضف فصول كتابك مرة واحدة ليُنفذ الموقع تلقائياً: إصلاح الترقيم، تطبيق الستايلات، فحص الجودة، تصدير Word و InDesign IDML، وإثبات الطباعة PDF في حزمة واحدة منظمة.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSaveProjectOnly}
          className="min-h-[40px] px-4 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] text-xs font-semibold text-[#171614] dark:text-[#F2EFE9] inline-flex items-center gap-2 hover:bg-[#EFECE5] dark:hover:bg-[#22201D] cursor-pointer self-start sm:self-auto"
        >
          <FolderPlus className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" strokeWidth={1.5} />
          <span>{activeProject ? 'حفظ إصدار جديد للمشروع' : 'حفظ كمشروع كتاب'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Simple Workflow Column */}
        <div className="lg:col-span-8 space-y-5">
          {/* Step 1: Chapters Upload */}
          <section className="rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-sm bg-[#1B4D3E] dark:bg-[#56A88B] text-[#F6F4EF] dark:text-[#111110] text-xs font-bold flex items-center justify-center">
                  ١
                </span>
                <h2 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
                  ملفات الفصول (Word .docx)
                </h2>
              </div>

              <div className="flex items-center gap-2">
                {activeWorkspaceDoc && (
                  <button
                    type="button"
                    onClick={handlePullActiveDoc}
                    className="min-h-[34px] px-3 rounded-md border border-[#1B4D3E]/35 dark:border-[#56A88B]/35 bg-[#1B4D3E]/10 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] text-xs font-semibold cursor-pointer"
                  >
                    + سحب الملف النشط
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[34px] px-3 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#FAF8F4] dark:bg-[#1F1D1A] text-xs font-semibold text-[#171614] dark:text-[#F2EFE9] inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#EFECE5] dark:hover:bg-[#272420]"
                >
                  <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>إضافة فصول</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".docx"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void addFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            {chapters.length === 0 ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-10 px-4 rounded-md border border-dashed border-[#CBC3B7] dark:border-[#3A3631] bg-[#FAF8F4] dark:bg-[#141311] text-center hover:border-[#1B4D3E] dark:hover:border-[#56A88B] transition-colors cursor-pointer"
              >
                <BookOpen className="w-7 h-7 mx-auto mb-2 text-[#8A8275]" strokeWidth={1.4} />
                <p className="text-sm font-semibold text-[#171614] dark:text-[#F2EFE9]">
                  اضغط لاختيار فصل أو عدة فصول Word (.docx)
                </p>
                <p className="text-xs text-[#7D7568] dark:text-[#968F83] mt-1">
                  يدعم حتى 20 فصلاً في الحزمة الواحدة (الحد الأقصى 80 ميجابايت)
                </p>
              </button>
            ) : (
              <ul className="divide-y divide-[#EFECE5] dark:divide-[#262420] border border-[#EAE5DC] dark:border-[#262420] rounded-md overflow-hidden">
                {chapters.map((ch, idx) => (
                  <li
                    key={ch.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-[#FAF8F4]/70 dark:bg-[#141311]/70"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono-code tabular-nums text-[11px] text-[#7D7568]">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="text-xs font-medium text-[#171614] dark:text-[#F2EFE9] truncate">
                        {ch.fileName}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono-code tabular-nums text-[11px] text-[#8A8275]">
                        {Math.max(1, Math.round(ch.sizeBytes / 1024))} KB
                      </span>
                      <button
                        type="button"
                        onClick={() => setChapters((prev) => prev.filter((item) => item.id !== ch.id))}
                        aria-label={`حذف ${ch.fileName}`}
                        className="text-[#8A8275] hover:text-[#9F2B1D] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Step 2: Essential Settings (Simple Mode) + Collapsible Advanced */}
          <section className="rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-sm bg-[#1B4D3E] dark:bg-[#56A88B] text-[#F6F4EF] dark:text-[#111110] text-xs font-bold flex items-center justify-center">
                ٢
              </span>
              <h2 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
                بيانات الكتاب والستايل الأساسي
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-[#4A453E] dark:text-[#C5BEB2]">
                  عنوان الكتاب
                </span>
                <input
                  type="text"
                  value={bookTitle}
                  onChange={(e) => setBookTitle(e.target.value)}
                  placeholder="مثال: كتاب النحو التطبيقي"
                  className="w-full min-h-[40px] px-3 text-xs rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#FAF8F4] dark:bg-[#141311] text-[#171614] dark:text-[#F2EFE9] focus:outline-none focus:border-[#1B4D3E] dark:focus:border-[#56A88B]"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-medium text-[#4A453E] dark:text-[#C5BEB2]">
                  مقاس الطباعة
                </span>
                <CustomSelect
                  value={pageFormat}
                  onChange={(v) => setPageFormat(v as PageFormatId)}
                  ariaLabel="مقاس الطباعة"
                  options={[
                    { value: 'B5', label: 'B5 — كتاب مطبوع (176 × 250 مم)' },
                    { value: 'A4', label: 'A4 — ملازم وامتحانات (210 × 297 مم)' },
                  ]}
                />
              </label>
            </div>

            <SharedStylePresetPicker
              value={selectedPresetKey}
              onChange={setSelectedPresetKey}
              savedPresets={savedPresets}
              label="طقم الستايلات المعتمد (مشترك مع كل الاستوديوهات)"
            />

            {/* Collapsible Advanced Pre-Press Options */}
            <div className="border-t border-[#EFECE5] dark:border-[#262420] pt-3">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-semibold text-[#5E584F] dark:text-[#A19A8F] hover:text-[#171614] dark:hover:text-[#F2EFE9] cursor-pointer py-1"
              >
                <span>خيارات متقدمة (الترقيم وعلامات المطبعة)</span>
                {showAdvanced ? (
                  <ChevronUp className="w-4 h-4" strokeWidth={1.5} />
                ) : (
                  <ChevronDown className="w-4 h-4" strokeWidth={1.5} />
                )}
              </button>

              {showAdvanced && (
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FAF8F4] dark:bg-[#141311] border border-[#EAE5DC] dark:border-[#262420] rounded-md p-3.5 text-xs">
                  <label className="sm:col-span-2 space-y-1">
                    <span className="font-medium text-[#4A453E] dark:text-[#C5BEB2]">
                      اسم المؤلف / دار النشر (يظهر في ترويسة إثبات الطباعة)
                    </span>
                    <input
                      type="text"
                      value={authorLine}
                      onChange={(e) => setAuthorLine(e.target.value)}
                      placeholder="اختياري"
                      className="w-full min-h-[36px] px-3 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] text-[#171614] dark:text-[#F2EFE9]"
                    />
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fixNumbering}
                      onChange={(e) => setFixNumbering(e.target.checked)}
                      className="accent-[#1B4D3E]"
                    />
                    <span>إصلاح الترقيم المزدوج تلقائياً</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cleanDirectFormatting}
                      onChange={(e) => setCleanDirectFormatting(e.target.checked)}
                      className="accent-[#1B4D3E]"
                    />
                    <span>تنظيف التنسيق المباشر المتعارض</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includePrintProof}
                      onChange={(e) => setIncludePrintProof(e.target.checked)}
                      className="accent-[#1B4D3E]"
                    />
                    <span>تضمين ملفات إثبات الطباعة PDF</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showCropMarks}
                      onChange={(e) => setShowCropMarks(e.target.checked)}
                      className="accent-[#1B4D3E]"
                    />
                    <span>إظهار علامات القطع (Crop Marks)</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showMarginGuides}
                      onChange={(e) => setShowMarginGuides(e.target.checked)}
                      className="accent-[#1B4D3E]"
                    />
                    <span>إظهار خطوط الهوامش الداخلية</span>
                  </label>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-md border border-[#9F2B1D]/30 bg-[#9F2B1D]/10 px-3.5 py-2.5 text-xs text-[#9F2B1D] dark:text-[#E68A7C] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleRunFactory()}
              disabled={isRunning || chapters.length === 0}
              className="w-full min-h-[46px] rounded-md bg-[#1B4D3E] dark:bg-[#56A88B] text-[#F6F4EF] dark:text-[#111110] text-sm font-bold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-45 cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.7} />
                  <span>جارٍ تنفيذ خط الإنتاج بالكامل...</span>
                </>
              ) : (
                <span>تشغيل مصنع الكتاب وتجهيز الحزمة الكاملة</span>
              )}
            </button>
          </section>

          {/* Output Summary */}
          {result && (
            <section className="rounded-lg border border-[#1B4D3E]/35 dark:border-[#56A88B]/35 bg-white dark:bg-[#181715] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-[#1B4D3E] dark:text-[#56A88B]" strokeWidth={1.7} />
                  <div>
                    <h3 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
                      حزمة «{result.bookTitle}» جاهزة للتسليم
                    </h3>
                    <p className="text-xs text-[#5E584F] dark:text-[#A19A8F] tabular-nums">
                      {result.chaptersCount} فصل · {result.totalParagraphs} فقرة · {result.totalProofPages} صفحة إثبات طباعة · جاهزية {result.avgBeforeReadinessPercent}% ← {result.avgAfterReadinessPercent}%
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {result.previewProofHtml && (
                    <button
                      type="button"
                      onClick={() => setShowProofModal(true)}
                      className="min-h-[38px] px-3.5 rounded-md border border-[#1B4D3E]/40 dark:border-[#56A88B]/40 bg-[#1B4D3E]/10 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>معاينة إثبات PDF</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDownloadZip}
                    className="min-h-[38px] px-4 rounded-md bg-[#171614] dark:bg-[#F2EFE9] text-[#F6F4EF] dark:text-[#111110] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>تنزيل حزمة ZIP الكاملة</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border border-[#EAE5DC] dark:border-[#262420] rounded-md">
                <table className="w-full text-xs text-right">
                  <thead className="bg-[#FAF8F4] dark:bg-[#141311] text-[#5E584F] dark:text-[#A19A8F]">
                    <tr>
                      <th className="py-2 px-3 font-semibold">الفصل</th>
                      <th className="py-2 px-3 font-semibold">الجاهزية</th>
                      <th className="py-2 px-3 font-semibold">IDML</th>
                      <th className="py-2 px-3 font-semibold">صفحات الإثبات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE5] dark:divide-[#262420]">
                    {result.chapters.map((ch) => (
                      <tr key={ch.styledDocxPath}>
                        <td className="py-2 px-3 font-medium text-[#171614] dark:text-[#F2EFE9]">
                          {ch.fileName}
                        </td>
                        <td className="py-2 px-3 font-mono-code tabular-nums">
                          {ch.beforeReadinessPercent}% ← {ch.afterReadinessPercent}%
                        </td>
                        <td className="py-2 px-3">
                          {ch.idmlValid
                            ? `سليم (${ch.idmlParagraphStylesCount} ستايل)`
                            : 'يحتاج مراجعة'}
                        </td>
                        <td className="py-2 px-3 font-mono-code tabular-nums">
                          {ch.estimatedProofPages}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        {/* Persistent Book Projects Sidebar */}
        <div className="lg:col-span-4">
          <BookProjectsPanel
            cloudUser={cloudUser}
            activeProjectId={activeProject?.id || null}
            refreshKey={projectsRefreshKey}
            onSelectProject={handleSelectSavedProject}
            onNotify={onNotify}
          />
        </div>
      </div>

      {result?.previewProofHtml && (
        <PrintProofModal
          open={showProofModal}
          title={result.bookTitle}
          fileName={`${result.bookTitle}_proof.html`}
          html={result.previewProofHtml}
          pageCount={result.chapters[0]?.estimatedProofPages || result.totalProofPages}
          spreadCount={Math.ceil((result.chapters[0]?.estimatedProofPages || result.totalProofPages) / 2)}
          pageFormat={result.pageFormat}
          onClose={() => setShowProofModal(false)}
        />
      )}
    </div>
  );
};
