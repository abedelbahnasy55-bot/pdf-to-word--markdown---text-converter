import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Upload,
  Download,
  FileArchive,
  FileCode2,
  Save,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RotateCcw,
  X,
  Eye,
  Layers,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  ALL_PARAGRAPH_STYLE_ROLES,
  DEFAULT_DESIGNER_KIT_ID,
  DESIGNER_STYLE_KITS,
  getDesignerStyleKit,
  type DesignerTargetApp,
  type DocumentStyleAnalysisReport,
  type PageFormatId,
  type ParagraphStyleRole,
  type PrePublishAuditReport,
  type StyleRoleOverrideInput,
} from '../../shared/docxStylingCore';
import {
  analyzeDocxStylesRequest,
  applyDesignerStylesRequest,
  base64ToIdmlBlob,
  base64ToZipBlob,
  exportInDesignIdmlRequest,
  inspectDesignerTemplateRequest,
  inspectIdmlPackageRequest,
  type ApplyDocxStylesApiResponse,
  type ExportIdmlApiResponse,
  type IdmlPackageInspectionReport,
  type InspectTemplateApiResponse,
} from '../api/docxStylingApi';
import { base64ToDocxBlob, fileToBase64 } from '../api/docxNumberingApi';
import type { ConversionResult, SavedConversion } from '../types';
import {
  deleteStylePreset,
  recordCloudAnalyticsEvent,
  recordCloudWorkspaceActivity,
  saveStylePreset,
  type SavedStylePreset,
} from '../utils/studioFirestoreStore';
import { LiveStyledDocPreview } from './LiveStyledDocPreview';
import { BeforeAfterDiffPanel } from './BeforeAfterDiffPanel';
import { IdmlPackageInspectorPanel } from './IdmlPackageInspectorPanel';
import { BatchWordIdmlExportPanel } from './BatchWordIdmlExportPanel';
import { StyleRoleEditorPanel } from './styles/StyleRoleEditorPanel';
import type { ActiveWorkspaceDocument } from './ActiveDocumentHandoffBar';
import { CustomSelect } from './ui';

interface WordStylesStudioProps {
  savedItems: SavedConversion[];
  initialConversion?: ConversionResult | null;
  initialPreset?: SavedStylePreset | null;
  savedPresets: SavedStylePreset[];
  cloudUser: User | null;
  activeWorkspaceDoc?: ActiveWorkspaceDocument | null;
  onActiveDocChange?: (doc: ActiveWorkspaceDocument | null) => void;
  onPresetsChanged: () => Promise<void> | void;
  onClearInitialConversion?: () => void;
  onNotify: (msg: string) => void;
}


const SAMPLE_ARABIC_BOOK_MARKDOWN = `# كتاب النحو التطبيقي للثانوية الأزهرية

## الوحدة الأولى: المنادى وأحكامه

### أولاً: تعريف المنادى وأدوات النداء

المنادى هو الاسم المطلوب إقباله بحرف من أحرف النداء مثل: يا، أيا، هيا، أي، والهمزة. وتُستخدم هذه الأدوات في السياقات الفصيحة والأدبية والقرآنية.

قال تعالى: ﴿يَا أَيُّهَا الَّذِينَ آمَنُوا اتَّقُوا اللَّهَ وَقُولُوا قَوْلًا سَدِيدًا﴾

ألا أيها الليل الطويل ألا انجلي *** بصبح وما الإصباح منك بأمثل

ملحوظة: يُبنى المنادى المفرد العلم والنكرة المقصودة على ما يُرفع به في محل نصب على النداء.

### ثانياً: تدريبات وأسئلة نموذجية

السؤال الأول: أعرب ما تحته خط في قوله: يا <u>خالدُ</u> أقبلْ إلى الدرس، ثم اختر الإجابة الصحيحة:

(أ) منادى مبني على الضم في محل نصب.
(ب) منادى منصوب وعلامة نصبه الفتحة الظاهرة.
(ج) مفعول به منصوب لفعل محذوف وجوباً.
(د) مبتدأ مرفوع وعلامة رفعه الألف لأنه مثنى.

الإجابة النموذجية: الاختيار (أ) هو الصحيح لأن المنادى علم مفرد.

1- راجع أحكام المنادى المضاف والشبيه بالمضاف.
2- قارن بين النكرة المقصودة والنكرة غير المقصودة في جدول منظم.
`;

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}


export const WordStylesStudio: React.FC<WordStylesStudioProps> = ({
  savedItems,
  initialConversion,
  initialPreset,
  savedPresets,
  cloudUser,
  activeWorkspaceDoc,
  onActiveDocChange,
  onPresetsChanged,
  onClearInitialConversion,
  onNotify,
}) => {
  const docxInputRef = useRef<HTMLInputElement | null>(null);
  const templateInputRef = useRef<HTMLInputElement | null>(null);

  const [studioMode, setStudioMode] = useState<'single' | 'batch'>('single');

  // Active Document State
  const [sourceFileName, setSourceFileName] = useState<string>('');
  const [sourceDocxBase64, setSourceDocxBase64] = useState<string>('');
  const [analysis, setAnalysis] = useState<DocumentStyleAnalysisReport | null>(null);
  const [prePublishAudit, setPrePublishAudit] = useState<PrePublishAuditReport | null>(null);
  const [isDragOverDocx, setIsDragOverDocx] = useState(false);

  // Designer Style Configuration
  const [kitId, setKitId] = useState<string>(initialPreset?.baseKitId || DEFAULT_DESIGNER_KIT_ID);
  const [targetApp, setTargetApp] = useState<DesignerTargetApp>(initialPreset?.targetApp || 'both');
  const [pageFormat, setPageFormat] = useState<PageFormatId>(initialPreset?.pageFormat || 'A4');
  const [cleanDirectFormatting, setCleanDirectFormatting] = useState<boolean>(
    initialPreset ? initialPreset.cleanDirectFormatting : true
  );
  const [selectedRole, setSelectedRole] = useState<ParagraphStyleRole>('section_heading');
  const [roleOverrides, setRoleOverrides] = useState<
    Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>
  >(initialPreset?.roleOverrides || {});
  const [paragraphRoleOverrides, setParagraphRoleOverrides] = useState<
    Record<number, ParagraphStyleRole>
  >({});

  // Custom Uploaded Designer Template (.docx / .dotx)
  const [templateBase64, setTemplateBase64] = useState<string>('');
  const [templateInfo, setTemplateInfo] = useState<InspectTemplateApiResponse | null>(null);
  const [templateRoleMap, setTemplateRoleMap] = useState<
    Partial<Record<ParagraphStyleRole, string>>
  >(initialPreset?.templateRoleMap || {});

  // Preset Save Form
  const [presetName, setPresetName] = useState('');
  const [presetDescription, setPresetDescription] = useState('');
  const [isSavingPreset, setIsSavingPreset] = useState(false);

  // Operation States
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isInspectingTemplate, setIsInspectingTemplate] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [isExportingIdml, setIsExportingIdml] = useState(false);
  const [isInspectingIdml, setIsInspectingIdml] = useState(false);
  const [idmlInspection, setIdmlInspection] = useState<{
    fileName: string;
    idmlBase64?: string;
    report: IdmlPackageInspectionReport;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastExportResult, setLastExportResult] = useState<
    (Omit<ApplyDocxStylesApiResponse, 'docxBase64'> & { idmlOnly?: boolean }) | null
  >(null);
  const [activeInspectorTab, setActiveInspectorTab] = useState<'kit' | 'edit' | 'template' | 'presets'>('kit');
  const [showAdvancedInspector, setShowAdvancedInspector] = useState(false);

  const activeKit = useMemo(() => getDesignerStyleKit(kitId), [kitId]);
  const initializedFromConversionRef = useRef<string | null>(null);
  const initializedFromActiveDocRef = useRef<string | null>(null);
  const manualOverridesCount = Object.keys(paragraphRoleOverrides).length;

  useEffect(() => {
    if (!initialPreset) return;
    setKitId(initialPreset.baseKitId);
    setTargetApp(initialPreset.targetApp);
    setPageFormat(initialPreset.pageFormat);
    setCleanDirectFormatting(initialPreset.cleanDirectFormatting);
    setRoleOverrides(initialPreset.roleOverrides || {});
    setTemplateRoleMap(initialPreset.templateRoleMap || {});
  }, [initialPreset]);

  useEffect(() => {
    if (!initialConversion?.markdown) return;
    const key = `${initialConversion.fileName || initialConversion.title}_${initialConversion.markdown.length}`;
    if (initializedFromConversionRef.current === key) return;
    initializedFromConversionRef.current = key;
    void loadFromMarkdownSource(
      initialConversion.markdown,
      initialConversion.fileName || `${initialConversion.title || 'document'}.docx`
    );
  }, [initialConversion]);

  useEffect(() => {
    if (initialConversion?.markdown || !activeWorkspaceDoc || analysis) return;
    if (activeWorkspaceDoc.source === 'styles') return;
    const key = `${activeWorkspaceDoc.id}_${activeWorkspaceDoc.updatedAt}`;
    if (initializedFromActiveDocRef.current === key) return;
    initializedFromActiveDocRef.current = key;
    if (activeWorkspaceDoc.docxBase64) {
      setErrorMsg(null);
      setIsAnalyzing(true);
      void analyzeDocxStylesRequest({
        docxBase64: activeWorkspaceDoc.docxBase64,
        fileName: activeWorkspaceDoc.fileName,
      })
        .then((res) => {
          setSourceFileName(res.fileName);
          setSourceDocxBase64(activeWorkspaceDoc.docxBase64 || '');
          setAnalysis(res.analysis);
          setPrePublishAudit(res.prePublishAudit);
          setParagraphRoleOverrides({});
        })
        .catch((err) => {
          setErrorMsg(err instanceof Error ? err.message : 'تعذر تحليل الملف النشط.');
        })
        .finally(() => setIsAnalyzing(false));
    } else if (activeWorkspaceDoc.markdown) {
      void loadFromMarkdownSource(activeWorkspaceDoc.markdown, activeWorkspaceDoc.fileName);
    }
  }, [activeWorkspaceDoc, initialConversion, analysis]);

  function handleCloseDocument() {
    setSourceFileName('');
    setSourceDocxBase64('');
    setAnalysis(null);
    setPrePublishAudit(null);
    setParagraphRoleOverrides({});
    setLastExportResult(null);
    setIdmlInspection(null);
    setErrorMsg(null);
    initializedFromConversionRef.current = null;
    initializedFromActiveDocRef.current = null;
    onClearInitialConversion?.();
  }

  async function loadFromDocxFile(file: File) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.pdf')) {
      setErrorMsg(
        'هذا الاستوديو مخصص لملفات Word (.docx). لتحويل ملف PDF إلى Word أولاً، استخدم تبويب «التحويل» ثم افتح النتيجة هنا.'
      );
      return;
    }
    if (lower.endsWith('.doc') && !lower.endsWith('.docx')) {
      setErrorMsg(
        'صيغة .doc القديمة غير مدعومة مباشرة. احفظ الملف بصيغة .docx من Word ثم أعد رفعه هنا.'
      );
      return;
    }
    if (!lower.endsWith('.docx') && !lower.endsWith('.dotx')) {
      setErrorMsg('يرجى اختيار ملف Word صالح بامتداد .docx أو .dotx.');
      return;
    }

    setErrorMsg(null);
    setIsAnalyzing(true);
    setLastExportResult(null);
    setIdmlInspection(null);
    try {
      const b64 = await fileToBase64(file);
      const res = await analyzeDocxStylesRequest({
        docxBase64: b64,
        fileName: file.name,
      });
      setSourceFileName(res.fileName);
      setSourceDocxBase64(b64);
      setAnalysis(res.analysis);
      setPrePublishAudit(res.prePublishAudit);
      setParagraphRoleOverrides({});
      onActiveDocChange?.({
        id: `styles_${Date.now()}`,
        fileName: res.fileName,
        title: res.fileName.replace(/\.docx$/i, ''),
        source: 'styles',
        docxBase64: b64,
        paragraphsCount: res.analysis.nonEmptyParagraphs,
        wordsCount: res.analysis.totalWords,
        readinessPercent: res.prePublishAudit.readinessPercent,
        kitId,
        updatedAt: Date.now(),
      });
      onNotify(`تم تحليل ${res.analysis.nonEmptyParagraphs} فقرة من ${res.fileName} بنجاح.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحليل ملف Word.');
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function loadFromMarkdownSource(markdown: string, fileName: string) {
    setErrorMsg(null);
    setIsAnalyzing(true);
    setLastExportResult(null);
    setIdmlInspection(null);
    try {
      const res = await analyzeDocxStylesRequest({
        markdown,
        title: fileName.replace(/\.(pdf|docx|md)$/i, ''),
        fileName,
      });
      setSourceFileName(res.fileName);
      setSourceDocxBase64(res.generatedDocxBase64 || '');
      setAnalysis(res.analysis);
      setPrePublishAudit(res.prePublishAudit);
      setParagraphRoleOverrides({});
      onActiveDocChange?.({
        id: `styles_${Date.now()}`,
        fileName: res.fileName,
        title: res.fileName.replace(/\.docx$/i, ''),
        source: 'styles',
        docxBase64: res.generatedDocxBase64,
        markdown,
        paragraphsCount: res.analysis.nonEmptyParagraphs,
        wordsCount: res.analysis.totalWords,
        readinessPercent: res.prePublishAudit.readinessPercent,
        kitId,
        updatedAt: Date.now(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تجهيز المستند للستايلات.');
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleTemplateUpload(file: File) {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.docx') && !lower.endsWith('.dotx')) {
      setErrorMsg('يرجى رفع قالب Word صالح بامتداد .docx أو .dotx.');
      return;
    }
    setErrorMsg(null);
    setIsInspectingTemplate(true);
    const t0 = Date.now();
    try {
      const b64 = await fileToBase64(file);
      const inspected = await inspectDesignerTemplateRequest({
        templateBase64: b64,
        fileName: file.name,
      });
      setTemplateBase64(b64);
      setTemplateInfo(inspected);
      setTemplateRoleMap(inspected.suggestedRoleMap || {});
      onNotify(
        `تم قراءة ${inspected.paragraphStyles.length} ستايل فقرات و ${inspected.characterStyles.length} ستايل أحرف من قالب ${inspected.fileName}.`
      );
      void recordCloudAnalyticsEvent(cloudUser, {
        eventType: 'template_inspected',
        kitId,
        paragraphsCount: inspected.paragraphStyles.length,
        readinessPercent: 100,
        durationMs: Date.now() - t0,
      }).catch(() => {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر قراءة قالب Word المرفوع.');
    } finally {
      setIsInspectingTemplate(false);
    }
  }

  async function handleApplyAndDownload(mode: 'docx' | 'zip') {
    if (!sourceDocxBase64 || !analysis) return;
    setErrorMsg(null);
    setIsApplying(true);
    const t0 = Date.now();
    try {
      const res = await applyDesignerStylesRequest({
        docxBase64: sourceDocxBase64,
        fileName: sourceFileName || 'document.docx',
        kitId,
        targetApp,
        pageFormat,
        cleanDirectFormatting,
        roleOverrides,
        paragraphRoleOverrides,
        templateBase64: templateBase64 || undefined,
        templateRoleMap: Object.keys(templateRoleMap).length > 0 ? templateRoleMap : undefined,
        includeDeliveryZip: mode === 'zip',
      });

      setLastExportResult(res);
      setPrePublishAudit(res.prePublishAudit);
      onActiveDocChange?.({
        id: `styles_applied_${Date.now()}`,
        fileName: res.fileName,
        title: res.fileName.replace(/\.docx$/i, ''),
        source: 'styles',
        docxBase64: res.docxBase64,
        paragraphsCount: res.stats.styledParagraphs,
        wordsCount: analysis.totalWords,
        readinessPercent: res.prePublishAudit.readinessPercent,
        kitId,
        updatedAt: Date.now(),
      });

      if (mode === 'zip' && res.deliveryZipBase64) {
        const zipBlob = base64ToZipBlob(res.deliveryZipBase64);
        triggerBlobDownload(
          zipBlob,
          res.deliveryZipFileName || `${sourceFileName.replace(/\.docx$/i, '')}_delivery.zip`
        );
        onNotify(
          'تم تنزيل حزمة التسليم الكاملة (Word + حزمة InDesign IDML + خريطة الستايلات + تقرير الجودة).'
        );
      } else {
        const docxBlob = base64ToDocxBlob(res.docxBase64);
        triggerBlobDownload(docxBlob, res.fileName);
        onNotify(
          `تم تجهيز وتنزيل ${res.fileName} (${res.stats.styledParagraphs} فقرة موسومة بستايلات جاهزة).`
        );
      }

      const elapsed = Date.now() - t0;
      void recordCloudWorkspaceActivity(cloudUser, {
        fileName: res.fileName,
        operation: 'style',
        kitId,
        pagesCount: Math.max(1, Math.ceil(res.stats.styledParagraphs / 24)),
        paragraphsCount: res.stats.styledParagraphs,
        wordsCount: analysis.totalWords,
        readinessPercent: res.prePublishAudit.readinessPercent,
        readinessStatus: res.prePublishAudit.readinessStatus,
      }).catch(() => {});

      void recordCloudAnalyticsEvent(cloudUser, {
        eventType: mode === 'zip' ? 'delivery_zip_exported' : 'style_applied',
        kitId,
        paragraphsCount: res.stats.styledParagraphs,
        readinessPercent: res.prePublishAudit.readinessPercent,
        durationMs: elapsed,
      }).catch(() => {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تطبيق الستايلات وتصدير الملف.');
    } finally {
      setIsApplying(false);
    }
  }

  async function handleExportInDesignIdml() {
    if (!sourceDocxBase64 || !analysis) return;
    setErrorMsg(null);
    setIsExportingIdml(true);
    const t0 = Date.now();
    try {
      const res: ExportIdmlApiResponse = await exportInDesignIdmlRequest({
        docxBase64: sourceDocxBase64,
        fileName: sourceFileName || 'document.docx',
        kitId,
        targetApp: 'indesign',
        pageFormat,
        cleanDirectFormatting,
        roleOverrides,
        paragraphRoleOverrides,
        templateBase64: templateBase64 || undefined,
        templateRoleMap: Object.keys(templateRoleMap).length > 0 ? templateRoleMap : undefined,
      });

      const idmlBlob = base64ToIdmlBlob(res.idmlBase64);
      triggerBlobDownload(idmlBlob, res.fileName);

      setLastExportResult({
        success: res.success,
        fileName: res.fileName,
        idmlFileName: res.fileName,
        idmlStats: res.idmlStats,
        stats: res.stats,
        manifest: res.manifest,
        mappingGuideText: res.mappingGuideText,
        prePublishAudit: res.prePublishAudit,
        idmlOnly: true,
      });
      setPrePublishAudit(res.prePublishAudit);
      onNotify(
        `تم تصدير ${res.fileName} مباشرة بصيغة Adobe InDesign IDML (${res.idmlStats.paragraphStylesDefined} ستايل فقرات · ${res.idmlStats.characterStylesDefined} ستايل أحرف).`
      );

      const elapsed = Date.now() - t0;
      void recordCloudWorkspaceActivity(cloudUser, {
        fileName: res.fileName,
        operation: 'style',
        kitId,
        pagesCount: Math.max(1, Math.ceil(res.stats.styledParagraphs / 24)),
        paragraphsCount: res.stats.styledParagraphs,
        wordsCount: analysis.totalWords,
        readinessPercent: res.prePublishAudit.readinessPercent,
        readinessStatus: res.prePublishAudit.readinessStatus,
      }).catch(() => {});

      void recordCloudAnalyticsEvent(cloudUser, {
        eventType: 'idml_exported',
        kitId,
        paragraphsCount: res.stats.styledParagraphs,
        readinessPercent: res.prePublishAudit.readinessPercent,
        durationMs: elapsed,
      }).catch(() => {});
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر تصدير حزمة Adobe InDesign (.idml).'
      );
    } finally {
      setIsExportingIdml(false);
    }
  }

  async function handleInspectInDesignIdml() {
    if (!sourceDocxBase64 || !analysis) return;
    setErrorMsg(null);
    setIsInspectingIdml(true);
    try {
      const res = await inspectIdmlPackageRequest({
        docxBase64: sourceDocxBase64,
        fileName: sourceFileName || 'document.docx',
        kitId,
        targetApp: 'indesign',
        pageFormat,
        cleanDirectFormatting,
        roleOverrides,
        paragraphRoleOverrides,
        templateBase64: templateBase64 || undefined,
        templateRoleMap: Object.keys(templateRoleMap).length > 0 ? templateRoleMap : undefined,
      });
      setIdmlInspection({
        fileName: res.fileName,
        idmlBase64: res.idmlBase64,
        report: res.inspection,
      });
      onNotify(`اكتمل فحص حزمة ${res.fileName}: ${res.inspection.paragraphStyles.length} ستايل فقرات جاهز.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر فحص تفاصيل حزمة Adobe InDesign IDML.'
      );
    } finally {
      setIsInspectingIdml(false);
    }
  }

  async function handleSaveCurrentPreset() {
    if (!presetName.trim()) {
      setErrorMsg('اكتب اسماً للقالب قبل الحفظ.');
      return;
    }
    setErrorMsg(null);
    setIsSavingPreset(true);
    try {
      const saved = await saveStylePreset(cloudUser, {
        name: presetName.trim(),
        description: presetDescription.trim() || undefined,
        baseKitId: kitId,
        targetApp,
        pageFormat,
        cleanDirectFormatting,
        roleOverrides,
        templateRoleMap: Object.keys(templateRoleMap).length > 0 ? templateRoleMap : undefined,
      });
      setPresetName('');
      setPresetDescription('');
      await onPresetsChanged();
      onNotify(
        saved.source === 'cloud'
          ? `تم حفظ القالب "${saved.name}" سحابياً في حسابك.`
          : `تم حفظ القالب "${saved.name}" محلياً على هذا الجهاز.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ القالب.');
    } finally {
      setIsSavingPreset(false);
    }
  }

  function updateSelectedRoleOverride(patch: Partial<StyleRoleOverrideInput>) {
    setRoleOverrides((prev) => ({
      ...prev,
      [selectedRole]: {
        ...(prev[selectedRole] || {}),
        ...patch,
      },
    }));
  }

  const activeRoleSpec = useMemo(() => {
    const base = activeKit.paragraphStyles[selectedRole];
    const ov = roleOverrides[selectedRole];
    return ov ? { ...base, ...ov } : base;
  }, [activeKit, selectedRole, roleOverrides]);

  const kitOptions = Object.values(DESIGNER_STYLE_KITS).map((k) => ({
    value: k.id,
    label: k.nameArabic,
  }));

  const roleEditorOptions = ALL_PARAGRAPH_STYLE_ROLES.map((r) => ({
    value: r,
    label: `${activeKit.paragraphStyles[r].labelArabic} (${roleOverrides[r]?.styleName || activeKit.paragraphStyles[r].styleName})`,
  }));

  const templateStyleOptions = useMemo(() => {
    if (!templateInfo) return [];
    return [
      { value: '', label: 'استخدم الستايل الافتراضي من الحزمة' },
      ...templateInfo.paragraphStyles.map((st) => ({
        value: st.styleId,
        label: `${st.name} (${st.styleId})${st.sizePt ? ` · ${st.sizePt}pt` : ''}`,
      })),
    ];
  }, [templateInfo]);

  return (
    <div dir="rtl" className="w-full space-y-6 pb-10">
      {/* Studio Title & Primary Export Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#DED8CE] dark:border-[#2A2825] pb-5">
        <div className="space-y-1">
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#171614] dark:text-[#F2EFE9] tracking-tight">
            استوديو تجهيز ستايلات Word و InDesign
          </h1>
          <p className="text-xs sm:text-sm text-[#5E584F] dark:text-[#A19A8F]">
            تصنيف تلقائي للفقرات وحقن Paragraph &amp; Character Styles حقيقية داخل Word وتصدير مباشر إلى Adobe InDesign (.idml) مع معاينة طباعة حية ورفع قالبك الخاص.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#FAF8F4] dark:bg-[#141311] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setStudioMode('single')}
              className={`min-h-[34px] px-3 rounded-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                studioMode === 'single'
                  ? 'bg-white dark:bg-[#2A2825] text-[#171614] dark:text-[#F2EFE9]'
                  : 'text-[#5E584F] dark:text-[#A19A8F]'
              }`}
            >
              ملف واحد
            </button>
            <button
              type="button"
              onClick={() => setStudioMode('batch')}
              className={`min-h-[34px] px-3 rounded-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                studioMode === 'batch'
                  ? 'bg-white dark:bg-[#2A2825] text-[#171614] dark:text-[#F2EFE9]'
                  : 'text-[#5E584F] dark:text-[#A19A8F]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>تصدير مجمّع</span>
            </button>
          </div>

          {studioMode === 'single' && analysis && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {manualOverridesCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setParagraphRoleOverrides({});
                  onNotify('تمت إعادة تعيين جميع تعديلات الفقرات اليدوية.');
                }}
                className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] text-[#5E584F] dark:text-[#A8A196] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap tabular-nums"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>إلغاء التعديلات ({manualOverridesCount})</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCloseDocument}
              className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] text-[#5E584F] dark:text-[#A8A196] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>إغلاق الملف</span>
            </button>

            <button
              type="button"
              onClick={() => docxInputRef.current?.click()}
              className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-md border border-[#D8D2C7] dark:border-[#32302B] bg-white dark:bg-[#181715] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] text-[#171614] dark:text-[#F2EFE9] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>ملف آخر</span>
            </button>

            <button
              type="button"
              disabled={isApplying || isExportingIdml || isInspectingIdml}
              onClick={() => void handleInspectInDesignIdml()}
              className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-md border border-[#D8D2C7] dark:border-[#32302B] bg-white dark:bg-[#181715] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] text-[#171614] dark:text-[#F2EFE9] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {isInspectingIdml ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
              ) : (
                <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
              <span>فحص IDML</span>
            </button>

            <button
              type="button"
              disabled={isApplying || isExportingIdml}
              onClick={() => void handleExportInDesignIdml()}
              className="min-h-[40px] px-4 py-1.5 text-xs font-semibold rounded-md border border-[#1B4D3E]/40 dark:border-[#56A88B]/45 bg-[#1B4D3E] dark:bg-[#56A88B] hover:bg-[#153D31] dark:hover:bg-[#49957A] text-[#F6F4EF] dark:text-[#111110] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {isExportingIdml ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
              ) : (
                <FileCode2 className="w-4 h-4" strokeWidth={1.5} />
              )}
              <span>تصدير InDesign (.idml)</span>
            </button>

            <button
              type="button"
              disabled={isApplying || isExportingIdml}
              onClick={() => void handleApplyAndDownload('zip')}
              className="min-h-[40px] px-4 py-1.5 text-xs font-semibold rounded-md border border-[#1B4D3E]/35 dark:border-[#56A88B]/40 bg-[#1B4D3E]/8 dark:bg-[#56A88B]/12 hover:bg-[#1B4D3E]/15 dark:hover:bg-[#56A88B]/20 text-[#1B4D3E] dark:text-[#56A88B] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <FileArchive className="w-4 h-4" strokeWidth={1.5} />
              <span>حزمة التسليم (ZIP)</span>
            </button>

            <button
              type="button"
              disabled={isApplying || isExportingIdml}
              onClick={() => void handleApplyAndDownload('docx')}
              className="min-h-[40px] px-5 py-1.5 text-xs sm:text-sm font-semibold rounded-md bg-[#171614] dark:bg-[#F2EFE9] hover:bg-[#2E2B27] dark:hover:bg-[#DFDBD2] text-[#F6F4EF] dark:text-[#141311] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {isApplying ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
              ) : (
                <Download className="w-4 h-4" strokeWidth={1.5} />
              )}
              <span>تنزيل Word بالستايلات</span>
            </button>
          </div>
          )}
        </div>
      </div>

      {/* Error Alert */}
      {errorMsg && (
        <div className="p-4 rounded-lg border border-[#E5B8AE] dark:border-[#5C2921] bg-[#FAEEEB] dark:bg-[#2B1714] text-[#9F2B1D] dark:text-[#E68A7C] flex items-center justify-between gap-3 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="font-semibold hover:underline cursor-pointer shrink-0"
          >
            إغلاق
          </button>
        </div>
      )}

      {/* Post-Export Quick Artifacts Banner */}
      {lastExportResult && (
        <div className="p-4 rounded-lg border border-[#1B4D3E]/30 dark:border-[#56A88B]/35 bg-[#1B4D3E]/[0.06] dark:bg-[#56A88B]/[0.10] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              strokeWidth={1.5}
              className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B] shrink-0 mt-0.5"
            />
            <div className="space-y-0.5 text-xs sm:text-sm text-[#171614] dark:text-[#F2EFE9]">
              <p className="font-bold">
                تم تجهيز {lastExportResult.fileName} — جاهزية النشر{' '}
                <span className="font-mono-code tabular-nums text-[#1B4D3E] dark:text-[#56A88B]">
                  {lastExportResult.prePublishAudit.readinessPercent}%
                </span>
              </p>
              <p className="text-xs text-[#5E584F] dark:text-[#A8A196] tabular-nums">
                {lastExportResult.idmlStats ? (
                  <>
                    حزمة InDesign IDML ({lastExportResult.idmlStats.pageFormat}) ·{' '}
                    {lastExportResult.idmlStats.paragraphStylesDefined} ستايل فقرات ·{' '}
                    {lastExportResult.idmlStats.characterStylesDefined} ستايل أحرف ·{' '}
                    {lastExportResult.idmlStats.paragraphsExported} فقرة ·{' '}
                    {lastExportResult.idmlStats.underlineRunsExported} تسطير إعراب
                    {lastExportResult.idmlStats.tablesExported > 0
                      ? ` · ${lastExportResult.idmlStats.tablesExported} جدول`
                      : ''}
                  </>
                ) : (
                  <>
                    {lastExportResult.stats.styledParagraphs} فقرة موسومة ·{' '}
                    {lastExportResult.stats.uniqueStylesInjected} ستايل مسجل في styles.xml ·{' '}
                    {lastExportResult.stats.underlineRunsPreserved} تسطير إعراب محفوظ ·{' '}
                    {lastExportResult.stats.directOverridesCleaned} تنسيق يدوي متعارض تمت إزالته
                  </>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              triggerBlobDownload(
                new Blob([lastExportResult.mappingGuideText], {
                  type: 'text/plain;charset=utf-8',
                }),
                'InDesign_Style_Map.txt'
              )
            }
            className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-md border border-[#1B4D3E]/35 dark:border-[#56A88B]/40 bg-white dark:bg-[#181715] text-[#1B4D3E] dark:text-[#56A88B] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileCode2 className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>تنزيل دليل استيراد InDesign</span>
          </button>
        </div>
      )}

      {/* Hidden File Inputs */}
      <input
        ref={docxInputRef}
        type="file"
        accept=".docx,.dotx"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void loadFromDocxFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={templateInputRef}
        type="file"
        accept=".docx,.dotx"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleTemplateUpload(f);
          e.target.value = '';
        }}
      />

      {/* Batch Multi-File Word + IDML Export Panel */}
      {studioMode === 'batch' && (
        <BatchWordIdmlExportPanel
          kitId={kitId}
          kitNameArabic={activeKit.nameArabic}
          pageFormat={pageFormat}
          cleanDirectFormatting={cleanDirectFormatting}
          roleOverrides={roleOverrides}
          templateBase64={templateBase64 || undefined}
          templateRoleMap={Object.keys(templateRoleMap).length > 0 ? templateRoleMap : undefined}
          cloudUser={cloudUser}
          onNotify={onNotify}
        />
      )}

      {/* Live IDML Package & Style Inspector */}
      {studioMode === 'single' && idmlInspection && (
        <IdmlPackageInspectorPanel
          fileName={idmlInspection.fileName}
          report={idmlInspection.report}
          onDownloadIdml={
            idmlInspection.idmlBase64
              ? () => {
                  triggerBlobDownload(
                    base64ToIdmlBlob(idmlInspection.idmlBase64!),
                    idmlInspection.fileName
                  );
                }
              : () => void handleExportInDesignIdml()
          }
          onClose={() => setIdmlInspection(null)}
        />
      )}

      {/* Before / After Diff for Applied Styling */}
      {studioMode === 'single' && lastExportResult?.beforeAfterDiff && (
        <BeforeAfterDiffPanel
          diff={lastExportResult.beforeAfterDiff}
          title="مقارنة الستايلات قبل وبعد التطبيق"
          beforeLabel="قبل الستايلات"
          afterLabel="بعد الستايلات"
        />
      )}

      {/* Empty State: Drag-and-Drop .docx OR Pick From History OR Try Sample Book */}
      {studioMode === 'single' && !analysis && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragOverDocx(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragOverDocx(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragOverDocx(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void loadFromDocxFile(f);
            }}
            className={`lg:col-span-7 rounded-lg border border-dashed bg-white dark:bg-[#181715] p-8 sm:p-11 text-center space-y-5 transition-colors ${
              isDragOverDocx
                ? 'border-[#1B4D3E] dark:border-[#56A88B] bg-[#1B4D3E]/[0.04] dark:bg-[#56A88B]/[0.08]'
                : 'border-[#CFC8BC] dark:border-[#3A3732]'
            }`}
          >
            {isAnalyzing ? (
              <div className="py-10 space-y-3 flex flex-col items-center">
                <Loader2 className="w-7 h-7 text-[#1B4D3E] dark:text-[#56A88B] animate-spin" strokeWidth={1.5} />
                <p className="text-sm font-semibold text-[#171614] dark:text-[#F2EFE9]">
                  جاري تحليل فقرات الملف واكتشاف العناوين والأسئلة والآيات والستايلات...
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-2.5 max-w-md mx-auto">
                  <p className="text-xs font-mono-code tracking-wider uppercase text-[#7C7569] dark:text-[#968F83]">
                    DOCX · DOTX · INDESIGN STYLES
                  </p>
                  <h2 className="font-editorial text-2xl font-bold text-[#171614] dark:text-[#F2EFE9]">
                    اسحب أو ارفع ملف Word (.docx)
                  </h2>
                  <p className="text-xs sm:text-sm text-[#5E584F] dark:text-[#A19A8F] leading-relaxed">
                    سيتعرف المحرك تلقائياً على عناوين الوحدات والفقرات والأسئلة والاختيارات والآيات القرآنية وأبيات الشعر وكلمات الإعراب، ويربطها بستايلات Word و InDesign حقيقية.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => docxInputRef.current?.click()}
                    className="min-h-[44px] px-6 py-2.5 text-sm font-semibold rounded-md bg-[#171614] dark:bg-[#F2EFE9] hover:bg-[#2E2B27] dark:hover:bg-[#DFDBD2] text-[#F6F4EF] dark:text-[#141311] inline-flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <Upload className="w-4 h-4" strokeWidth={1.5} />
                    <span>اختيار ملف Word (.docx)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void loadFromMarkdownSource(
                        SAMPLE_ARABIC_BOOK_MARKDOWN,
                        'نموذج_كتاب_النحو_التطبيقي.docx'
                      )
                    }
                    className="min-h-[44px] px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-md border border-[#D8D2C7] dark:border-[#32302B] bg-white dark:bg-[#181715] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] text-[#171614] dark:text-[#F2EFE9] transition-colors cursor-pointer"
                  >
                    تجربة نموذج كتاب عربي جاهز
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="lg:col-span-5 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] p-6 space-y-4">
            <div className="flex items-baseline justify-between border-b border-[#EFECE5] dark:border-[#24221F] pb-3">
              <h3 className="font-editorial text-lg font-bold text-[#171614] dark:text-[#F2EFE9]">
                أو اختر مستنداً من سجلك المحفوظ
              </h3>
              <span className="text-xs text-[#7C7569] dark:text-[#968F83] tabular-nums">
                {savedItems.length}
              </span>
            </div>

            {savedItems.length === 0 ? (
              <p className="text-xs sm:text-sm text-[#5E584F] dark:text-[#A19A8F] py-6 text-center leading-relaxed">
                أي ملف تحوله من PDF إلى Word سيظهر هنا لتجهيز ستايلاته بنقرة واحدة.
              </p>
            ) : (
              <div className="divide-y divide-[#F0ECE4] dark:divide-[#24221F] max-h-72 overflow-y-auto">
                {savedItems.slice(0, 8).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() =>
                      void loadFromMarkdownSource(
                        item.result.markdown,
                        item.fileName || `${item.result.title || 'document'}.docx`
                      )
                    }
                    className="w-full py-3 text-right flex items-center justify-between gap-3 hover:bg-[#FAF8F4] dark:hover:bg-[#1F1E1B] px-2 -mx-2 rounded-md transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#171614] dark:text-[#F2EFE9] truncate">
                        {item.fileName || item.result.title}
                      </p>
                      <p className="text-xs text-[#7C7569] dark:text-[#968F83] tabular-nums">
                        {item.result.totalPages || 1} صفحة
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-[#1B4D3E] dark:text-[#56A88B] shrink-0">
                      فتح ←
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Active Split Studio Workspace */}
      {studioMode === 'single' && analysis && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Primary Preview Column (8 cols on XL) */}
          <div className="xl:col-span-8">
            <LiveStyledDocPreview
              fileName={sourceFileName}
              analysis={analysis}
              prePublishAudit={prePublishAudit}
              activeKit={activeKit}
              pageFormat={pageFormat}
              roleOverrides={roleOverrides}
              paragraphRoleOverrides={paragraphRoleOverrides}
              templateRoleMap={templateRoleMap}
              selectedRole={selectedRole}
              onSelectRole={(role) => setSelectedRole(role)}
              onEditRole={(role) => {
                setSelectedRole(role);
                setActiveInspectorTab('edit');
              }}
              onOverrideParagraphRole={(idx, role) =>
                setParagraphRoleOverrides((prev) => ({ ...prev, [idx]: role }))
              }
              onBatchReassignRole={(fromRole, toRole) => {
                setParagraphRoleOverrides((prev) => {
                  const next = { ...prev };
                  for (const b of analysis.blocks) {
                    const curr = prev[b.index] || b.detectedRole;
                    if (curr === fromRole) {
                      next[b.index] = toRole;
                    }
                  }
                  return next;
                });
                onNotify('تم تعميم تغيير الستايل على جميع الفقرات المطابقة.');
              }}
            />
          </div>

          {/* Side Inspector Column (4 cols on XL) */}
          <aside className="xl:col-span-4 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] overflow-hidden">
            {/* Mode Switch: Simple by default, Advanced tabs collapsible */}
            <div className="px-4 py-2.5 border-b border-[#EAE5DC] dark:border-[#262420] bg-[#FAF8F4] dark:bg-[#141311] flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
                {showAdvancedInspector ? 'الإعدادات المتقدمة' : 'الإعداد السريع'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowAdvancedInspector((prev) => {
                    const next = !prev;
                    if (!next) setActiveInspectorTab('kit');
                    return next;
                  });
                }}
                className="min-h-[30px] px-2.5 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#1F1D1A] text-[11px] font-semibold text-[#1B4D3E] dark:text-[#56A88B] inline-flex items-center gap-1 cursor-pointer hover:bg-[#EFECE5] dark:hover:bg-[#272420]"
              >
                <span>{showAdvancedInspector ? 'وضع بسيط' : 'خيارات متقدمة'}</span>
                {showAdvancedInspector ? (
                  <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.5} />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} />
                )}
              </button>
            </div>

            {showAdvancedInspector && (
              <div className="grid grid-cols-4 border-b border-[#EAE5DC] dark:border-[#262420] bg-[#FAF8F4] dark:bg-[#141311]">
                {(
                  [
                    { id: 'kit', label: 'الحزمة' },
                    { id: 'edit', label: 'تعديل ستايل' },
                    { id: 'template', label: 'قالبك' },
                    { id: 'presets', label: 'المحفوظ' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveInspectorTab(tab.id)}
                    className={`min-h-[42px] text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                      activeInspectorTab === tab.id
                        ? 'border-[#1B4D3E] dark:border-[#56A88B] text-[#171614] dark:text-[#F2EFE9] bg-white dark:bg-[#181715]'
                        : 'border-transparent text-[#6E675C] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#F2EFE9]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            <div className="p-5 space-y-5">
              {/* TAB 1: Kit & Target App Settings */}
              {(!showAdvancedInspector || activeInspectorTab === 'kit') && (
                <>
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#3C3832] dark:text-[#D9D4CB]">
                      حزمة الستايلات الجاهزة
                    </label>
                    <CustomSelect
                      value={kitId}
                      onChange={(val) => {
                        setKitId(val);
                        const k = getDesignerStyleKit(val);
                        setPageFormat(k.pageFormat);
                        setTargetApp(k.targetApp);
                      }}
                      options={kitOptions}
                    />
                    <p className="text-xs text-[#6E675C] dark:text-[#968F83] leading-relaxed">
                      {activeKit.descriptionArabic}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#3C3832] dark:text-[#D9D4CB]">
                      بيئة عمل المصمم المستهدفة
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-[#EFECE5] dark:bg-[#201E1B]">
                      {(
                        [
                          { id: 'both', label: 'Word + InDesign' },
                          { id: 'indesign', label: 'InDesign' },
                          { id: 'word', label: 'Word' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTargetApp(opt.id)}
                          className={`min-h-[34px] text-[11px] font-semibold rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                            targetApp === opt.id
                              ? 'bg-white dark:bg-[#2D2A26] text-[#171614] dark:text-[#F2EFE9] shadow-2xs'
                              : 'text-[#5E584F] dark:text-[#A19A8F]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#3C3832] dark:text-[#D9D4CB]">
                      مقاس الصفحة للطباعة والمعاينة
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-md bg-[#EFECE5] dark:bg-[#201E1B]">
                      {(
                        [
                          { id: 'A4', label: 'A4 (210×297mm)' },
                          { id: 'B5', label: 'B5 (كتاب 176×250mm)' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPageFormat(opt.id)}
                          className={`min-h-[34px] text-[11px] font-semibold rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                            pageFormat === opt.id
                              ? 'bg-white dark:bg-[#2D2A26] text-[#171614] dark:text-[#F2EFE9] shadow-2xs'
                              : 'text-[#5E584F] dark:text-[#A19A8F]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-start gap-3 p-3.5 rounded-md border border-[#E5E0D8] dark:border-[#2A2825] bg-[#FAF8F4] dark:bg-[#141311] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cleanDirectFormatting}
                      onChange={(e) => setCleanDirectFormatting(e.target.checked)}
                      className="mt-1 accent-[#1B4D3E]"
                    />
                    <div className="space-y-0.5">
                      <span className="block text-xs font-semibold text-[#171614] dark:text-[#F2EFE9]">
                        تنظيف التنسيقات اليدوية المتعارضة (مهم لـ InDesign)
                      </span>
                      <span className="block text-[11px] text-[#6E675C] dark:text-[#968F83] leading-relaxed">
                        يزيل الخطوط والأحجام اليدوية فوق الفقرة حتى يتحكم ستايل InDesign بالكامل دون علامة (+ Override)، مع حفظ خطوط الإعراب والتأكيد العريض.
                      </span>
                    </div>
                  </label>
                </>
              )}

              {/* TAB 2: Live Role Style Editor (Extracted Modular Panel) */}
              {showAdvancedInspector && activeInspectorTab === 'edit' && (
                <StyleRoleEditorPanel
                  activeKit={activeKit}
                  selectedRole={selectedRole}
                  activeRoleSpec={activeRoleSpec}
                  hasOverride={Boolean(roleOverrides[selectedRole])}
                  roleEditorOptions={roleEditorOptions}
                  onSelectRole={setSelectedRole}
                  onResetOverride={() =>
                    setRoleOverrides((prev) => {
                      const next = { ...prev };
                      delete next[selectedRole];
                      return next;
                    })
                  }
                  onUpdateOverride={updateSelectedRoleOverride}
                />
              )}

              {/* TAB 3: Custom Designer Template (.docx / .dotx) Mapper */}
              {showAdvancedInspector && activeInspectorTab === 'template' && (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[#171614] dark:text-[#F2EFE9]">
                      استيراد قالب المصمم الخاص (.docx أو .dotx)
                    </p>
                    <p className="text-xs text-[#6E675C] dark:text-[#968F83] leading-relaxed">
                      ارفع ملف Word يحتوي على ستايلات كتابك المعتمدة في InDesign، وسيقوم النظام بقراءتها وربط فقرات المستند بأسماء ستايلاتك الحقيقية مباشرة.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isInspectingTemplate}
                    onClick={() => templateInputRef.current?.click()}
                    className="w-full min-h-[42px] px-4 py-2 text-xs font-semibold rounded-md border border-dashed border-[#1B4D3E]/50 dark:border-[#56A88B]/50 bg-[#1B4D3E]/[0.05] dark:bg-[#56A88B]/[0.08] hover:bg-[#1B4D3E]/10 dark:hover:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isInspectingTemplate ? (
                      <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                    ) : (
                      <Upload className="w-4 h-4" strokeWidth={1.5} />
                    )}
                    <span>
                      {templateInfo ? `تغيير القالب (${templateInfo.fileName})` : 'رفع قالب Word / DOTX'}
                    </span>
                  </button>

                  {templateInfo && (
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between text-xs text-[#5E584F] dark:text-[#A19A8F]">
                        <span className="tabular-nums">
                          {templateInfo.paragraphStyles.length} ستايل فقرات متاح
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setTemplateBase64('');
                            setTemplateInfo(null);
                            setTemplateRoleMap({});
                          }}
                          className="text-[#9F2B1D] dark:text-[#E68A7C] hover:underline cursor-pointer"
                        >
                          إلغاء القالب
                        </button>
                      </div>

                      <div className="space-y-2.5 max-h-80 overflow-y-auto pl-1">
                        {ALL_PARAGRAPH_STYLE_ROLES.filter(
                          (role) => (analysis.roleCounts[role] || 0) > 0
                        ).map((role) => (
                          <div key={role} className="space-y-1">
                            <label className="block text-[11px] font-semibold text-[#3C3832] dark:text-[#D9D4CB]">
                              {activeKit.paragraphStyles[role].labelArabic} ({analysis.roleCounts[role]})
                            </label>
                            <CustomSelect
                              value={templateRoleMap[role] || ''}
                              onChange={(val) =>
                                setTemplateRoleMap((prev) => {
                                  const next = { ...prev };
                                  if (val) next[role] = val;
                                  else delete next[role];
                                  return next;
                                })
                              }
                              options={templateStyleOptions}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: Saved Cloud & Local Designer Presets */}
              {showAdvancedInspector && activeInspectorTab === 'presets' && (
                <div className="space-y-4">
                  <div className="space-y-2.5 p-3.5 rounded-md border border-[#E5E0D8] dark:border-[#2A2825] bg-[#FAF8F4] dark:bg-[#141311]">
                    <p className="text-xs font-semibold text-[#171614] dark:text-[#F2EFE9]">
                      حفظ الإعدادات الحالية كقالب جديد
                    </p>
                    <input
                      type="text"
                      value={presetName}
                      onChange={(e) => setPresetName(e.target.value)}
                      placeholder="مثال: قالب سلسلة النحو — InDesign B5"
                      className="w-full min-h-[38px] px-3 py-1.5 text-xs rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] text-[#171614] dark:text-[#F2EFE9]"
                    />
                    <input
                      type="text"
                      value={presetDescription}
                      onChange={(e) => setPresetDescription(e.target.value)}
                      placeholder="ملاحظة مختصرة (اختياري)"
                      className="w-full min-h-[38px] px-3 py-1.5 text-xs rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] text-[#171614] dark:text-[#F2EFE9]"
                    />
                    <button
                      type="button"
                      disabled={isSavingPreset}
                      onClick={() => void handleSaveCurrentPreset()}
                      className="w-full min-h-[40px] px-4 py-2 text-xs font-semibold rounded-md bg-[#171614] dark:bg-[#F2EFE9] hover:bg-[#2E2B27] dark:hover:bg-[#DFDBD2] text-[#F6F4EF] dark:text-[#141311] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {isSavingPreset ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
                      ) : (
                        <Save className="w-3.5 h-3.5" strokeWidth={1.5} />
                      )}
                      <span>
                        {cloudUser ? 'حفظ القالب في Firestore سحابياً' : 'حفظ القالب محلياً'}
                      </span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#3C3832] dark:text-[#D9D4CB]">
                      القوالب المحفوظة ({savedPresets.length})
                    </p>
                    {savedPresets.length === 0 ? (
                      <p className="text-xs text-[#6E675C] dark:text-[#968F83] py-4 text-center">
                        لا توجد قوالب محفوظة بعد.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#F0ECE4] dark:divide-[#24221F] max-h-64 overflow-y-auto">
                        {savedPresets.map((preset) => (
                          <div
                            key={preset.id}
                            className="py-2.5 flex items-center justify-between gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setKitId(preset.baseKitId);
                                setTargetApp(preset.targetApp);
                                setPageFormat(preset.pageFormat);
                                setCleanDirectFormatting(preset.cleanDirectFormatting);
                                setRoleOverrides(preset.roleOverrides || {});
                                setTemplateRoleMap(preset.templateRoleMap || {});
                                onNotify(`تم تحميل قالب "${preset.name}".`);
                              }}
                              className="text-right min-w-0 flex-1 cursor-pointer"
                            >
                              <p className="text-xs font-semibold text-[#171614] dark:text-[#F2EFE9] truncate hover:text-[#1B4D3E] dark:hover:text-[#56A88B]">
                                {preset.name}
                              </p>
                              <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
                                {preset.pageFormat} ·{' '}
                                {preset.source === 'cloud' ? 'Firestore' : 'محلي'}
                              </p>
                            </button>
                            <button
                              type="button"
                              aria-label="حذف القالب"
                              onClick={() => {
                                void deleteStylePreset(cloudUser, preset).then(() => {
                                  void onPresetsChanged();
                                  onNotify(`تم حذف قالب "${preset.name}".`);
                                });
                              }}
                              className="p-2 text-[#8A8275] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
