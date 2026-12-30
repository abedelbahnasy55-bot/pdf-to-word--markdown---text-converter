import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  Upload,
  Download,
  FileText,
  Check,
  AlertTriangle,
  RefreshCw,
  X,
  Search,
  CheckSquare,
  Square,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { ConversionResult, SavedConversion } from '../types';
import { generateDocxBlob } from '../utils/docxExporter';
import { safeDownloadBlob } from '../utils/fileDownloader';
import {
  stripDocxNumberingRequest,
  syncDocxNumberingWithPdfRequest,
  restyleDocxNumberingRequest,
  scanDocumentNumberingRequest,
  applyNumberingBlueprintRequest,
  fileToBase64,
  base64ToDocxBlob,
  type DocxNumberingApiResponse,
  type DocumentScanApiResponse,
  type DocxRestyleTarget,
  type CustomNumberingBlueprint,
  type NumberingAnomalyReport,
} from '../api/docxNumberingApi';
import {
  loadSavedNumberingBlueprint,
  saveNumberingBlueprint,
} from '../utils/numberingBlueprintStorage';
import { NumberingRuleBuilder } from './NumberingRuleBuilder';
import { CustomSelect } from './ui';
import {
  SharedStylePresetPicker,
  resolveKitAndOverridesFromSelection,
} from './SharedStylePresetPicker';
import type { ActiveWorkspaceDocument } from './ActiveDocumentHandoffBar';
import type { SavedStylePreset } from '../utils/studioFirestoreStore';
import {
  base64ToIdmlBlob,
  exportInDesignIdmlRequest,
} from '../api/docxStylingApi';

type StudioMode = 'smart_studio' | 'sync_pdf' | 'strip_all' | 'restyle';

interface WordNumberingStudioProps {
  savedItems: SavedConversion[];
  initialConversion?: ConversionResult | null;
  activeWorkspaceDoc?: ActiveWorkspaceDocument | null;
  savedPresets?: SavedStylePreset[];
  onActiveDocChange?: (doc: ActiveWorkspaceDocument | null) => void;
  onNotify?: (msg: string) => void;
}

const RESTYLE_OPTIONS: Array<{ value: DocxRestyleTarget; label: string; description: string }> = [
  {
    value: 'arabic_indic_dash',
    label: 'أرقام عربية بشرطة (١- ، ٢- ، ٣-)',
    description: 'توحيد جميع الترقيمات الرقمية بالنمط العربي التقليدي',
  },
  {
    value: 'western_dash',
    label: 'أرقام إنجليزية بشرطة (1- ، 2- ، 3-)',
    description: 'توحيد الترقيم بالأرقام الغربية المتسلسلة',
  },
  {
    value: 'arabic_paren',
    label: 'أرقام عربية بين قوسين ((١) ، (٢) ، (٣))',
    description: 'مناسب للفقرات والامتحانات الأكاديمية',
  },
  {
    value: 'circled',
    label: 'أرقام دائرية (① ، ② ، ③ ، ④)',
    description: 'مثالي لاختيارات أسئلة الاختيار من متعدد',
  },
  {
    value: 'arabic_letters_paren',
    label: 'أحرف عربية بين قوسين ((أ) ، (ب) ، (ج) ، (د))',
    description: 'توحيد الاختيارات الفرعية بحروف أبجدية متناسقة',
  },
  {
    value: 'flatten_auto_lists',
    label: 'تثبيت الترقيم التلقائي لوورد كنص ثابت',
    description: 'يمنع Word من تغيير الأرقام تلقائياً عند النسخ أو التعديل',
  },
];

function isAnomalyFixEnabled(anomaly: NumberingAnomalyReport, bp: CustomNumberingBlueprint): boolean {
  switch (anomaly.code) {
    case 'floating_orphan_q':
      return bp.hygiene.removeFloatingOrphanQuestions;
    case 'double_prefix':
      return bp.hygiene.fixDoublePrefixes;
    case 'broken_choice_sequence':
      return bp.hygiene.repairBrokenChoiceSequences;
    case 'duplicate_item_number':
      return bp.hygiene.resequenceDuplicateItemNumbers;
    case 'stray_tf_parens':
      return bp.hygiene.stripStrayTrueFalseParens;
    case 'word_auto_lists':
      return bp.hygiene.stripWordAutoLists;
    case 'nested_letter_collision':
      return bp.levels.choices.style === 'circled' || bp.levels.choices.style === 'arabic_dash_num';
    case 'mixed_item_styles':
      return bp.levels.numberedItems.style !== 'keep';
    default:
      return false;
  }
}

function toggleAnomalyFixInBlueprint(
  anomaly: NumberingAnomalyReport,
  bp: CustomNumberingBlueprint,
  enable: boolean
): CustomNumberingBlueprint {
  const next: CustomNumberingBlueprint = {
    ...bp,
    presetId: 'custom',
    levels: {
      ...bp.levels,
      numberedItems: { ...bp.levels.numberedItems },
      choices: { ...bp.levels.choices },
    },
    hygiene: { ...bp.hygiene },
  };
  switch (anomaly.code) {
    case 'floating_orphan_q':
      next.hygiene.removeFloatingOrphanQuestions = enable;
      break;
    case 'double_prefix':
      next.hygiene.fixDoublePrefixes = enable;
      break;
    case 'broken_choice_sequence':
      next.hygiene.repairBrokenChoiceSequences = enable;
      break;
    case 'duplicate_item_number':
      next.hygiene.resequenceDuplicateItemNumbers = enable;
      break;
    case 'stray_tf_parens':
      next.hygiene.stripStrayTrueFalseParens = enable;
      break;
    case 'word_auto_lists':
      next.hygiene.stripWordAutoLists = enable;
      break;
    case 'nested_letter_collision':
      next.levels.choices.style = enable ? 'circled' : 'keep';
      next.levels.choices.resequence = enable;
      break;
    case 'mixed_item_styles':
      next.levels.numberedItems.style = enable ? 'arabic_dash' : 'keep';
      next.levels.numberedItems.resequence = enable;
      break;
  }
  return next;
}

export const WordNumberingStudio: React.FC<WordNumberingStudioProps> = ({
  savedItems,
  initialConversion,
  activeWorkspaceDoc,
  savedPresets = [],
  onActiveDocChange,
  onNotify,
}) => {
  const [mode, setMode] = useState<StudioMode>('smart_studio');
  const [selectedStylePreset, setSelectedStylePreset] = useState<string>('editorial_book');
  const [isExportingIdml, setIsExportingIdml] = useState(false);

  // Primary file input: in smart_studio accepts .docx, .pdf (including Word exported as PDF!), or image
  const [primaryFile, setPrimaryFile] = useState<File | null>(null);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string>(
    initialConversion ? '__active_conversion__' : ''
  );

  // Reference PDF / image (for Mode 2: Sync with PDF)
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  // Smart Studio Blueprint & Scan Report State
  const [blueprint, setBlueprint] = useState<CustomNumberingBlueprint>(() =>
    loadSavedNumberingBlueprint()
  );
  const [isDefaultSaved, setIsDefaultSaved] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<DocumentScanApiResponse | null>(null);
  const [showAdvancedRules, setShowAdvancedRules] = useState(false);
  const defaultSavedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (defaultSavedTimerRef.current) {
        clearTimeout(defaultSavedTimerRef.current);
      }
    };
  }, []);

  // Granular Strip options (Mode 3)
  const [stripWordAutoLists, setStripWordAutoLists] = useState(true);
  const [stripQuestionLabels, setStripQuestionLabels] = useState(true);
  const [stripNumericLists, setStripNumericLists] = useState(true);
  const [stripLetteredChoices, setStripLetteredChoices] = useState(true);
  const [stripCircledNumbers, setStripCircledNumbers] = useState(true);
  const [stripBullets, setStripBullets] = useState(true);
  const [preserveQuranVerses, setPreserveQuranVerses] = useState(true);
  const [includeTables, setIncludeTables] = useState(false);

  // Sync options (Mode 2)
  const [removeInventedOrphans, setRemoveInventedOrphans] = useState(true);
  const [stripConflictingAutoLists, setStripConflictingAutoLists] = useState(true);

  // Restyle options (Mode 4)
  const [restyleTarget, setRestyleTarget] = useState<DocxRestyleTarget>('arabic_indic_dash');
  const [resetCounterOnHeadings, setResetCounterOnHeadings] = useState(true);

  // Processing & Output state
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<DocxNumberingApiResponse | null>(null);
  const [diffFilter, setDiffFilter] = useState<'all' | 'changed'>('all');

  const primaryInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  const historyOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string; description?: string }> = [
      { value: '', label: '— اختر مستنداً محوّلاً من الموقع أو ارفع ملف Word / PDF —' },
    ];
    if (initialConversion) {
      opts.push({
        value: '__active_conversion__',
        label: `المستند المفتوح حالياً: ${initialConversion.title || initialConversion.fileName}`,
        description: `${initialConversion.totalPages || 1} صفحة`,
      });
    }
    for (const item of savedItems.slice(0, 40)) {
      opts.push({
        value: item.id,
        label: item.result?.title || item.fileName,
        description: `${item.totalPages || 1} صفحة`,
      });
    }
    return opts;
  }, [savedItems, initialConversion]);

  const activeSourceLabel = useMemo(() => {
    if (primaryFile) return primaryFile.name;
    if (selectedHistoryId === '__active_conversion__' && initialConversion) {
      return initialConversion.fileName || initialConversion.title || 'document.docx';
    }
    const found = savedItems.find((s) => s.id === selectedHistoryId);
    if (found) {
      return found.fileName || found.result?.title || 'document.docx';
    }
    return null;
  }, [primaryFile, selectedHistoryId, initialConversion, savedItems]);

  const getSelectedHistoryConversion = (): ConversionResult | null => {
    if (selectedHistoryId === '__active_conversion__' && initialConversion) {
      return initialConversion;
    }
    if (selectedHistoryId) {
      return savedItems.find((s) => s.id === selectedHistoryId)?.result || null;
    }
    return null;
  };

  const resolveInputDocxBase64 = async (): Promise<{ base64: string; fileName: string }> => {
    if (primaryFile) {
      if (!primaryFile.name.toLowerCase().endsWith('.docx')) {
        throw new Error('هذا الوضع يتطلب ملف Word بصيغة (.docx). يمكنك استخدام تبويب «الفحص الذكي» لملفات PDF.');
      }
      const base64 = await fileToBase64(primaryFile);
      return { base64, fileName: primaryFile.name };
    }

    const targetResult = getSelectedHistoryConversion();
    if (!targetResult) {
      throw new Error('يرجى رفع ملف Word (.docx) أو اختيار مستند محوّل من القائمة أولاً.');
    }

    const blob = await generateDocxBlob({
      title: targetResult.title || targetResult.fileName || 'document',
      markdown: targetResult.markdown || '',
      isRtl: targetResult.textDirection !== 'ltr',
    });
    const base64 = await fileToBase64(blob);
    const cleanName = `${(targetResult.fileName || targetResult.title || 'document').replace(/\.[^/.]+$/, '')}.docx`;
    return { base64, fileName: cleanName };
  };

  const handleScanDocument = async () => {
    setErrorMessage(null);
    setResult(null);
    setIsScanning(true);

    try {
      let response: DocumentScanApiResponse;
      if (primaryFile) {
        const fileBase64 = await fileToBase64(primaryFile);
        response = await scanDocumentNumberingRequest({
          fileBase64,
          fileName: primaryFile.name,
        });
      } else {
        const historyConv = getSelectedHistoryConversion();
        if (!historyConv) {
          throw new Error('يرجى رفع ملف Word (.docx) أو PDF (أو اختيار مستند من السجل) لبدء الفحص الذكي.');
        }
        response = await scanDocumentNumberingRequest({
          markdownText: historyConv.markdown || historyConv.plainText || '',
          fileName: historyConv.fileName || historyConv.title || 'document',
        });
      }

      setScanResult(response);
      onNotify?.(
        `اكتمل الفحص الذكي (${response.report.totalParagraphs} فقرة) — درجة سلامة الترقيم: ${response.report.healthScore}/100.`
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'تعذر إتمام الفحص الذكي للملف.');
    } finally {
      setIsScanning(false);
    }
  };

  const handleApplyBlueprint = async (overrideBlueprint?: CustomNumberingBlueprint) => {
    const activeBp = overrideBlueprint || blueprint;
    setErrorMessage(null);
    setIsProcessing(true);

    try {
      let response: DocxNumberingApiResponse;
      if (primaryFile) {
        const isDocx = primaryFile.name.toLowerCase().endsWith('.docx');
        if (isDocx) {
          const fileBase64 = await fileToBase64(primaryFile);
          response = await applyNumberingBlueprintRequest({
            fileBase64,
            fileName: primaryFile.name,
            blueprint: activeBp,
          });
        } else if (scanResult?.extractedMarkdown && scanResult.fileName === primaryFile.name) {
          // Reuse already extracted PDF text for instant re-application!
          response = await applyNumberingBlueprintRequest({
            markdownText: scanResult.extractedMarkdown,
            fileName: primaryFile.name,
            blueprint: activeBp,
          });
        } else {
          const fileBase64 = await fileToBase64(primaryFile);
          response = await applyNumberingBlueprintRequest({
            fileBase64,
            fileName: primaryFile.name,
            blueprint: activeBp,
          });
        }
      } else {
        const historyConv = getSelectedHistoryConversion();
        if (!historyConv) {
          throw new Error('يرجى رفع ملف Word (.docx) أو PDF (أو اختيار مستند من السجل) لتطبيق القواعد.');
        }
        response = await applyNumberingBlueprintRequest({
          markdownText: historyConv.markdown || historyConv.plainText || '',
          fileName: historyConv.fileName || historyConv.title || 'document',
          blueprint: activeBp,
        });
      }

      setResult(response);
      onActiveDocChange?.({
        id: `numbering_${Date.now()}`,
        fileName: response.fileName,
        title: response.fileName.replace(/\.docx$/i, ''),
        source: 'numbering',
        docxBase64: response.docxBase64,
        paragraphsCount: response.stats.totalParagraphs,
        updatedAt: Date.now(),
      });
      onNotify?.(
        `تم تطبيق قواعد الترقيم بنجاح — تم تعديل ${response.stats.modifiedParagraphs} فقرة.`
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'تعذر تطبيق قواعد الترقيم على الملف.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRunLegacyOperation = async () => {
    setErrorMessage(null);
    setResult(null);
    setIsProcessing(true);

    try {
      const { base64: docxBase64, fileName } = await resolveInputDocxBase64();

      let response: DocxNumberingApiResponse;
      if (mode === 'strip_all') {
        response = await stripDocxNumberingRequest({
          docxBase64,
          fileName,
          options: {
            stripWordAutoLists,
            stripQuestionLabels,
            stripNumericLists,
            stripLetteredChoices,
            stripCircledNumbers,
            stripBullets,
            removeOrphanPrefixParagraphs: true,
            preserveQuranVerses,
            includeTables,
          },
        });
      } else if (mode === 'sync_pdf') {
        if (!pdfFile) {
          throw new Error('يرجى إرفاق ملف PDF الأصلي (أو صورة الصفحة الأصلية) لمطابقة الترقيم.');
        }
        const pdfBase64 = await fileToBase64(pdfFile);
        response = await syncDocxNumberingWithPdfRequest({
          docxBase64,
          fileName,
          pdfBase64,
          options: {
            removeInventedOrphans,
            stripConflictingAutoLists,
            includeTables,
          },
        });
      } else {
        response = await restyleDocxNumberingRequest({
          docxBase64,
          fileName,
          targetStyle: restyleTarget,
          options: {
            includeTables,
            resetCounterOnHeadings,
          },
        });
      }

      setResult(response);
      onActiveDocChange?.({
        id: `numbering_${Date.now()}`,
        fileName: response.fileName,
        title: response.fileName.replace(/\.docx$/i, ''),
        source: 'numbering',
        docxBase64: response.docxBase64,
        paragraphsCount: response.stats.totalParagraphs,
        updatedAt: Date.now(),
      });
      onNotify?.(
        `اكتملت معالجة الترقيم بنجاح — تم تعديل ${response.stats.modifiedParagraphs} فقرة مع الحفاظ الكامل على التنسيق الأصلي.`
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'تعذر معالجة ملف Word. يرجى التأكد من صحة الملفات والمحاولة مرة أخرى.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePrimaryFileChosen = (file: File | null) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isDocx = lower.endsWith('.docx');
    const isPdfOrImg =
      lower.endsWith('.pdf') ||
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.webp');

    if (mode === 'smart_studio') {
      if (!isDocx && !isPdfOrImg) {
        setErrorMessage('يرجى اختيار ملف Word (.docx) أو PDF أو صورة صالحة.');
        return;
      }
    } else if (!isDocx) {
      setErrorMessage('يرجى اختيار ملف Word بصيغة (.docx) لهذا الوضع، أو انتقل إلى تبويب «الفحص الذكي» لملفات PDF.');
      return;
    }

    setErrorMessage(null);
    setPrimaryFile(file);
    setSelectedHistoryId('');
    setScanResult(null);
    setResult(null);
    setBlueprint((prev) => ({ ...prev, excludedParagraphIndices: [] }));
  };

  const handlePdfFileChosen = (file: File | null) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isAllowed =
      lower.endsWith('.pdf') ||
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.webp');
    if (!isAllowed) {
      setErrorMessage('يرجى اختيار ملف PDF أصلي أو صورة (PNG / JPG / WEBP).');
      return;
    }
    setErrorMessage(null);
    setPdfFile(file);
    setResult(null);
  };

  const handleSaveDefaultBlueprint = (bp: CustomNumberingBlueprint) => {
    saveNumberingBlueprint({ ...bp, excludedParagraphIndices: [] });
    setIsDefaultSaved(true);
    onNotify?.('تم حفظ قواعد الترقيم المخصصة لتُطبّق تلقائياً قبل التحويل والتصدير إلى Word.');
    if (defaultSavedTimerRef.current) {
      clearTimeout(defaultSavedTimerRef.current);
    }
    defaultSavedTimerRef.current = setTimeout(() => {
      setIsDefaultSaved(false);
      defaultSavedTimerRef.current = null;
    }, 3000);
  };

  const handleSwitchMode = (nextMode: StudioMode) => {
    setMode(nextMode);
    setErrorMessage(null);
    setResult(null);

    if (nextMode !== 'smart_studio' && primaryFile) {
      const lower = primaryFile.name.toLowerCase();
      const isDocx = lower.endsWith('.docx');
      if (!isDocx) {
        if (nextMode === 'sync_pdf') {
          if (!pdfFile) {
            setPdfFile(primaryFile);
            onNotify?.('تم نقل ملف الـ PDF/الصورة تلقائياً إلى خانة المرجع الأصلي — ارفع الآن ملف Word (.docx) المراد مطابقته.');
          }
          setPrimaryFile(null);
          setScanResult(null);
        } else {
          setPrimaryFile(null);
          setScanResult(null);
          onNotify?.('يتطلب هذا الوضع ملف Word (.docx) — اختر ملف وورد أو مستنداً من السجل.');
        }
      }
    }
  };

  const toggleParagraphExclusion = (paragraphIndex: number) => {
    setBlueprint((prev) => {
      const existing = new Set(prev.excludedParagraphIndices || []);
      if (existing.has(paragraphIndex)) {
        existing.delete(paragraphIndex);
      } else {
        existing.add(paragraphIndex);
      }
      return {
        ...prev,
        excludedParagraphIndices: Array.from(existing),
      };
    });
  };

  const excludedSet = useMemo(
    () => new Set(blueprint.excludedParagraphIndices || []),
    [blueprint.excludedParagraphIndices]
  );

  const handleDownloadRepairedDocx = () => {
    if (!result) return;
    const blob = base64ToDocxBlob(result.docxBase64);
    safeDownloadBlob(blob, result.fileName);
  };

  const handleExportStyledIdmlFromNumbering = async () => {
    if (!result) return;
    setErrorMessage(null);
    setIsExportingIdml(true);
    try {
      const resolved = resolveKitAndOverridesFromSelection(selectedStylePreset, savedPresets);
      const idmlRes = await exportInDesignIdmlRequest({
        docxBase64: result.docxBase64,
        fileName: result.fileName,
        kitId: resolved.kitId,
        targetApp: 'indesign',
        pageFormat: resolved.pageFormat,
        cleanDirectFormatting: resolved.cleanDirectFormatting,
        roleOverrides: resolved.roleOverrides,
      });
      safeDownloadBlob(base64ToIdmlBlob(idmlRes.idmlBase64), idmlRes.fileName);
      onNotify?.(`تم تصدير الملف المرقّم إلى InDesign بنجاح: ${idmlRes.fileName}`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'تعذر تصدير حزمة Adobe InDesign (.idml).');
    } finally {
      setIsExportingIdml(false);
    }
  };

  const activeDocHint = activeWorkspaceDoc && !primaryFile && !selectedHistoryId
    ? activeWorkspaceDoc
    : null;

  const visibleChanges = useMemo(() => {
    if (!result) return [];
    return diffFilter === 'changed'
      ? result.changes.filter((c) => c.before !== c.after)
      : result.changes;
  }, [result, diffFilter]);

  const extractionSourceLabel = useMemo(() => {
    const src = result?.extractionSource || scanResult?.extractionSource;
    if (!src) return null;
    if (src === 'docx_xml') return 'تحليل وتعديل مباشر لبنية Word (OOXML)';
    if (src === 'digital_pdf') return 'استخراج رقمي مباشر من PDF';
    if (src === 'hybrid_pdf') return 'قراءة هجينة (رقمي + بصري)';
    if (src === 'vision_ocr') return 'قراءة بصرية دقيقة للمستند المصوّر';
    return 'نص مستند مباشر';
  }, [result?.extractionSource, scanResult?.extractionSource]);

  return (
    <div dir="rtl" className="w-full max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="space-y-1.5">
        <h1 className="text-xl sm:text-2xl font-bold text-[#171614] dark:text-[#F2EFE9] tracking-tight">
          استوديو الفحص الذكي وضبط ترقيم المستندات
        </h1>
        <p className="text-xs sm:text-sm text-[#7C7569] dark:text-[#968F83] leading-relaxed max-w-3xl">
          افحص أي ملف Word (.docx) أو PDF مُصدّر من Word لاكتشاف بنية الترقيم وأعطالها تلقائياً، وضَع قواعدك المخصصة لكل مستوى بدقة — مع إمكانية حفظ القواعد لتُطبّق من البداية قبل التحويل.
        </p>
      </div>

      {/* 4-Mode Selector Bar */}
      <div className="bg-white dark:bg-[#181715] border border-[#E5E0D8]/90 dark:border-[#2A2825] rounded-xl p-1.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
        <button
          id="tab-numbering-smart-studio"
          type="button"
          onClick={() => handleSwitchMode('smart_studio')}
          className={`px-3.5 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer text-right sm:text-center ${
            mode === 'smart_studio'
              ? 'bg-[#171614] dark:bg-[#2E6F5A] text-white'
              : 'text-[#5E584F] dark:text-[#C5BEB3] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D]'
          }`}
        >
          الفحص الذكي وقواعد الترقيم
        </button>

        <button
          id="tab-numbering-sync-pdf"
          type="button"
          onClick={() => handleSwitchMode('sync_pdf')}
          className={`px-3.5 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer text-right sm:text-center ${
            mode === 'sync_pdf'
              ? 'bg-[#171614] dark:bg-[#2E6F5A] text-white'
              : 'text-[#5E584F] dark:text-[#C5BEB3] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D]'
          }`}
        >
          مطابقة مع PDF الأصلي
        </button>

        <button
          id="tab-numbering-strip-all"
          type="button"
          onClick={() => handleSwitchMode('strip_all')}
          className={`px-3.5 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer text-right sm:text-center ${
            mode === 'strip_all'
              ? 'bg-[#171614] dark:bg-[#2E6F5A] text-white'
              : 'text-[#5E584F] dark:text-[#C5BEB3] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D]'
          }`}
        >
          إزالة الترقيم بالكامل
        </button>

        <button
          id="tab-numbering-restyle"
          type="button"
          onClick={() => handleSwitchMode('restyle')}
          className={`px-3.5 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer text-right sm:text-center ${
            mode === 'restyle'
              ? 'bg-[#171614] dark:bg-[#2E6F5A] text-white'
              : 'text-[#5E584F] dark:text-[#C5BEB3] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D]'
          }`}
        >
          توحيد أو تثبيت سريع
        </button>
      </div>

      {/* Main Workspace Card */}
      <div className="bg-white dark:bg-[#181715] border border-[#E5E0D8]/90 dark:border-[#2A2825] rounded-xl p-5 sm:p-6 space-y-6">
        {/* Step 1: Document Source Picker */}
        <div className={`grid grid-cols-1 ${mode === 'sync_pdf' ? 'md:grid-cols-2' : ''} gap-4`}>
          <div className="space-y-3 p-4 rounded-xl border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
                {mode === 'smart_studio'
                  ? '1. ارفع ملف Word (.docx) أو ملف PDF (حتى لو كان وورد محفوظاً كـ PDF)'
                  : '1. ملف الوورد المراد تعديله (.docx)'}
              </span>
              {activeDocHint && (
                <button
                  type="button"
                  onClick={() => {
                    if (activeDocHint.docxBase64) {
                      const blob = base64ToDocxBlob(activeDocHint.docxBase64);
                      const file = new File([blob], activeDocHint.fileName, {
                        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                      });
                      handlePrimaryFileChosen(file);
                      onNotify?.(`تم تحميل الملف النشط "${activeDocHint.fileName}" في استوديو الترقيم.`);
                    } else if (initialConversion) {
                      setPrimaryFile(null);
                      setSelectedHistoryId('__active_conversion__');
                      setScanResult(null);
                      setResult(null);
                    }
                  }}
                  className="text-[11px] font-semibold text-[#1B4D3E] dark:text-[#56A88B] hover:underline cursor-pointer"
                >
                  استخدام الملف النشط: {activeDocHint.fileName}
                </button>
              )}
              {activeSourceLabel && (
                <button
                  type="button"
                  onClick={() => {
                    setPrimaryFile(null);
                    setSelectedHistoryId('');
                    setScanResult(null);
                    setResult(null);
                  }}
                  className="text-[11px] font-medium text-[#7C7569] hover:text-[#9F2B1D] dark:text-[#968F83] dark:hover:text-[#E68A7C] inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  <span>مسح</span>
                </button>
              )}
            </div>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) handlePrimaryFileChosen(dropped);
              }}
              onClick={() => primaryInputRef.current?.click()}
              className="border border-dashed border-[#DDD7CD] dark:border-[#34312C] rounded-lg p-5 text-center hover:border-[#8A8275] dark:hover:border-[#1B4D3E]/25 transition-colors cursor-pointer bg-white dark:bg-[#181715]"
            >
              <Upload className="w-5 h-5 mx-auto text-[#968F83] mb-2" />
              {primaryFile ? (
                <div className="space-y-1">
                  <p className="text-xs font-bold text-[#1B4D3E] dark:text-[#56A88B] truncate">
                    {primaryFile.name}
                  </p>
                  <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
                    {(primaryFile.size / 1024).toFixed(1)} KB · جاهز للفحص وتطبيق القواعد
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8]">
                    {mode === 'smart_studio'
                      ? 'اسحب ملف Word (.docx) أو ملف PDF هنا أو اضغط للاختيار'
                      : 'اسحب أي ملف Word (.docx) هنا أو اضغط للاختيار'}
                  </p>
                  <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
                    {mode === 'smart_studio'
                      ? 'يدعم بوكليت الامتحانات الكبيرة (100+ صفحة) ويُخرج ملف Word منسّقاً ومضبوطاً بالكامل'
                      : 'يعمل مع ملفات الموقع أو أي ملف وورد من جهازك'}
                  </p>
                </div>
              )}
              <input
                ref={primaryInputRef}
                type="file"
                accept={
                  mode === 'smart_studio'
                    ? '.docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/png,image/jpeg,image/webp'
                    : '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                }
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  if (file) handlePrimaryFileChosen(file);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>

            {historyOptions.length > 1 && (
              <div className="space-y-1.5 pt-1">
                <label className="block text-[11px] font-semibold text-[#7C7569] dark:text-[#968F83]">
                  أو اختر مستنداً محوّلاً سابقاً من الموقع:
                </label>
                <CustomSelect
                  value={selectedHistoryId}
                  onChange={(val) => {
                    setSelectedHistoryId(val);
                    if (val) setPrimaryFile(null);
                    setScanResult(null);
                    setResult(null);
                  }}
                  options={historyOptions}
                  ariaLabel="اختيار مستند من سجل التحويلات"
                />
              </div>
            )}

            {mode === 'smart_studio' && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E0D8]/70 dark:border-[#2A2825]">
                <span className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
                  افحص الملف أولاً لرؤية خريطة مستويات الترقيم والأعطال وكيفية إصلاح كل منها بدقة
                </span>
                <button
                  id="btn-scan-document-numbering"
                  type="button"
                  disabled={isScanning || !activeSourceLabel}
                  onClick={() => void handleScanDocument()}
                  className="px-4 py-2 rounded-lg bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer transition-colors"
                >
                  {isScanning ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>جاري الفحص الذكي...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-3.5 h-3.5" />
                      <span>فحص الملف الآن</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Reference PDF Input Panel (Mode 2: sync_pdf only) */}
          {mode === 'sync_pdf' && (
            <div className="space-y-3 p-4 rounded-xl border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
                  2. ملف الـ PDF الأصلي المرجعي (أو صورة الصفحة)
                </span>
                {pdfFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setPdfFile(null);
                      setResult(null);
                    }}
                    className="text-[11px] font-medium text-[#7C7569] hover:text-[#9F2B1D] dark:text-[#968F83] dark:hover:text-[#E68A7C] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>مسح</span>
                  </button>
                )}
              </div>

              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) handlePdfFileChosen(dropped);
                }}
                onClick={() => pdfInputRef.current?.click()}
                className="border border-dashed border-[#DDD7CD] dark:border-[#34312C] rounded-lg p-5 text-center hover:border-[#8A8275] dark:hover:border-[#1B4D3E]/25 transition-colors cursor-pointer bg-white dark:bg-[#181715]"
              >
                <FileText className="w-5 h-5 mx-auto text-[#968F83] mb-2" />
                {pdfFile ? (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-[#1B4D3E] dark:text-[#56A88B] truncate">
                      {pdfFile.name}
                    </p>
                    <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
                      {(pdfFile.size / 1024).toFixed(1)} KB · مرجع الترقيم الأصلي
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8]">
                      اسحب ملف PDF الأصلي هنا أو اضغط للاختيار
                    </p>
                    <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
                      يطابق ①②③④ و ١- و أ ) و [السؤال الثالث]: حرفياً مع الأصل
                    </p>
                  </div>
                )}
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    if (file) handlePdfFileChosen(file);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </div>

              <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] leading-relaxed">
                يُستخرج الترقيم من النص الرقمي للـ PDF فوراً، وفي حال كان الـ PDF مصوّراً يتم قراءة ترقيمه بدقة بصرية تلقائياً دون تعديل متن أو تنسيق ملف الوورد.
              </p>
            </div>
          )}
        </div>

        {/* SMART STUDIO DIAGNOSTIC SCAN REPORT */}
        {mode === 'smart_studio' && scanResult && (
          <div className="space-y-5 pt-4 border-t border-[#E5E0D8]/80 dark:border-[#2A2825]">
            {/* Health Score & Summary Header */}
            <div className="p-4 rounded-xl border border-[#E5E0D8]/90 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
                    نتيجة الفحص التشخيصي للملف
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-xs font-bold tabular-nums ${
                      scanResult.report.healthScore >= 85
                        ? 'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 text-[#1B4D3E] dark:text-[#56A88B] border border-[#1B4D3E]/25 dark:border-[#56A88B]/30'
                        : scanResult.report.healthScore >= 60
                        ? 'bg-[#F7F1E3] dark:bg-[#2A2315] text-[#7A541C] dark:text-[#E8C98A] border border-[#DFC99B] dark:border-[#5C4A22]'
                        : 'bg-[#FAEEEB] dark:bg-[#2B1714] text-[#9F2B1D] dark:text-[#E68A7C] border border-[#E5B8AE] dark:border-[#5C2921]'
                    }`}
                  >
                    درجة سلامة الترقيم: {scanResult.report.healthScore}/100
                  </span>
                </div>
                <p className="text-xs text-[#5E584F] dark:text-[#C5BEB3] leading-relaxed">
                  {scanResult.report.summaryArabic}
                </p>
                <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
                  {scanResult.totalPages} صفحة · {scanResult.report.totalParagraphs} فقرة ·{' '}
                  {scanResult.report.classifiedParagraphs} سطر ترقيم مُصنّف
                  {extractionSourceLabel ? ` · ${extractionSourceLabel}` : ''}
                </p>
              </div>

              {scanResult.report.anomalies.length > 0 && (
                <button
                  id="btn-load-recommended-blueprint"
                  type="button"
                  onClick={() => {
                    setBlueprint({
                      ...scanResult.report.recommendedBlueprint,
                      excludedParagraphIndices: [],
                    });
                    onNotify?.('تم تحميل خطة الإصلاح المقترحة تلقائياً في محرر القواعد أدناه.');
                  }}
                  className="px-4 py-2 rounded-lg bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] text-white text-xs font-semibold shrink-0 cursor-pointer transition-colors"
                >
                  تعبئة الخطة المقترحة تلقائياً
                </button>
              )}
            </div>

            {/* Detected Structural Levels Inventory */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8]">
                خريطة مستويات الترقيم المكتشفة في الملف
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {scanResult.report.levelInventory.map((lvl) => (
                  <div
                    key={lvl.role}
                    className="p-3 rounded-lg border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-white dark:bg-[#181715] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
                        {lvl.labelArabic}
                      </span>
                      <span className="text-xs font-mono font-bold text-[#1B4D3E] dark:text-[#56A88B] tabular-nums">
                        {lvl.count}
                      </span>
                    </div>
                    {lvl.detectedStyles.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {lvl.detectedStyles.slice(0, 4).map((st) => (
                          <span
                            key={st.style}
                            className="text-[10px] px-1.5 py-0.5 rounded bg-[#EFECE5] dark:bg-[#22201D] text-[#4C4740] dark:text-[#C5BEB3] tabular-nums"
                          >
                            {st.style} ({st.count})
                          </span>
                        ))}
                      </div>
                    )}
                    {lvl.samples[0] && (
                      <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] truncate">
                        مثال: {lvl.samples[0]}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Detected Anomalies & How Each One Will Be Fixed */}
            {scanResult.report.anomalies.length > 0 ? (
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8]">
                  الملاحظات والأعطال المكتشفة وكيفية معالجتها ({scanResult.report.anomalies.length})
                </h3>
                <div className="space-y-2.5">
                  {scanResult.report.anomalies.map((anomaly) => {
                    const enabled = isAnomalyFixEnabled(anomaly, blueprint);
                    const sevStyle =
                      anomaly.severity === 'high'
                        ? 'text-[#9F2B1D] dark:text-[#E68A7C] bg-[#FAEEEB] dark:bg-[#2B1714] border-[#E5B8AE] dark:border-[#5C2921]'
                        : anomaly.severity === 'medium'
                        ? 'text-[#7A541C] dark:text-[#E8C98A] bg-[#F7F1E3] dark:bg-[#2A2315] border-[#DFC99B] dark:border-[#5C4A22]'
                        : 'text-[#4C4740] dark:text-[#C5BEB3] bg-[#EFECE5] dark:bg-[#22201D] border-[#E5E0D8] dark:border-[#34312C]';
                    const sevLabel =
                      anomaly.severity === 'high'
                        ? 'أولوية مرتفعة'
                        : anomaly.severity === 'medium'
                        ? 'أولوية متوسطة'
                        : 'تحسين تنظيمي';

                    return (
                      <div
                        key={anomaly.code}
                        className="p-3.5 rounded-xl border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-white dark:bg-[#181715] space-y-2"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1 flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${sevStyle}`}>
                                {sevLabel}
                              </span>
                              <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
                                {anomaly.titleArabic}
                              </span>
                              <span className="text-[11px] font-mono text-[#7C7569] dark:text-[#968F83] tabular-nums">
                                ({anomaly.count} موضع)
                              </span>
                            </div>
                            <p className="text-xs text-[#5E584F] dark:text-[#C5BEB3] leading-relaxed">
                              {anomaly.descriptionArabic}
                            </p>
                            <p className="text-[11px] text-[#1B4D3E] dark:text-[#56A88B] leading-relaxed">
                              <strong>كيف سيتم إصلاحها:</strong> {anomaly.howToFixArabic}
                            </p>
                          </div>

                          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2E2B27] dark:text-[#E5E0D8] cursor-pointer shrink-0 pt-0.5">
                            <input
                              type="checkbox"
                              checked={enabled}
                              onChange={(e) =>
                                setBlueprint((prev) =>
                                  toggleAnomalyFixInBlueprint(anomaly, prev, e.target.checked)
                                )
                              }
                              className="rounded border-[#DDD7CD]"
                            />
                            <span>تفعيل الإصلاح</span>
                          </label>
                        </div>

                        {anomaly.examples.length > 0 && (
                          <div className="space-y-1 pt-1.5 border-t border-[#EFECE5] dark:border-[#2A2825]">
                            {anomaly.examples.slice(0, 3).map((ex, i) => (
                              <div
                                key={`${anomaly.code}-${ex.paragraphIndex}-${i}`}
                                className="text-[11px] flex flex-wrap items-baseline gap-2 bg-[#FAF8F4] dark:bg-[#141311] px-2.5 py-1.5 rounded"
                              >
                                <span className="font-mono text-[#968F83] shrink-0">
                                  فقرة #{ex.paragraphIndex + 1}
                                </span>
                                <span className="text-[#4C4740] dark:text-[#C5BEB3] break-words">
                                  {ex.excerpt}
                                </span>
                                {ex.suggestedFix && (
                                  <span className="text-[#1B4D3E] dark:text-[#56A88B] font-medium">
                                    ← {ex.suggestedFix}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-lg bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 text-[#1B4D3E] dark:text-[#56A88B] text-xs font-medium flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>لم تُرصد أي أخطاء ترقيم بنيوية في الملف — يمكنك مع ذلك تخصيص أي مستوى أدناه بحرية تامة.</span>
              </div>
            )}
          </div>
        )}

        {/* SMART STUDIO RULE BUILDER (Folded by default in Simple Mode) */}
        {mode === 'smart_studio' && (
          <div className="pt-4 border-t border-[#E5E0D8]/80 dark:border-[#2A2825] space-y-3">
            <button
              type="button"
              onClick={() => setShowAdvancedRules((v) => !v)}
              className="w-full min-h-[42px] px-4 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#FAF8F4] dark:bg-[#141311] text-xs font-semibold text-[#171614] dark:text-[#F2EFE9] flex items-center justify-between gap-2 cursor-pointer hover:bg-[#EFECE5] dark:hover:bg-[#1F1D1A] transition-colors"
            >
              <span>
                {showAdvancedRules
                  ? 'إخفاء محرر قواعد الترقيم المتقدمة (الوضع البسيط)'
                  : 'خيارات متقدمة: تخصيص قواعد كل مستوى ترقيم'}
              </span>
              {showAdvancedRules ? (
                <ChevronUp className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" strokeWidth={1.5} />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" strokeWidth={1.5} />
              )}
            </button>

            {showAdvancedRules && (
              <NumberingRuleBuilder
                blueprint={blueprint}
                onChange={(next) => setBlueprint(next)}
                onSaveAsDefault={handleSaveDefaultBlueprint}
                isDefaultSaved={isDefaultSaved}
              />
            )}
          </div>
        )}

        {/* Legacy Mode 2 Controls: Sync with PDF */}
        {mode === 'sync_pdf' && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 pt-2 border-t border-[#EFECE5] dark:border-[#2A2825] text-xs text-[#4C4740] dark:text-[#C5BEB3]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={removeInventedOrphans}
                onChange={(e) => setRemoveInventedOrphans(e.target.checked)}
                className="rounded border-[#DDD7CD] text-[#171614] focus:ring-[#8A8275]"
              />
              <span>حذف الترقيمات المخترعة المنفردة غير الموجودة بالـ PDF (مثل «س٥:» العائمة)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={stripConflictingAutoLists}
                onChange={(e) => setStripConflictingAutoLists(e.target.checked)}
                className="rounded border-[#DDD7CD] text-[#171614] focus:ring-[#8A8275]"
              />
              <span>إلغاء الترقيم التلقائي المتعارض في Word لمنع التكرار</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeTables}
                onChange={(e) => setIncludeTables(e.target.checked)}
                className="rounded border-[#DDD7CD] text-[#171614] focus:ring-[#8A8275]"
              />
              <span>تطبيق المطابقة داخل خلايا الجداول أيضاً</span>
            </label>
          </div>
        )}

        {/* Legacy Mode 3 Controls: Strip All */}
        {mode === 'strip_all' && (
          <div className="space-y-3 pt-2 border-t border-[#EFECE5] dark:border-[#2A2825]">
            <p className="text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8]">
              خيارات الإزالة الدقيقة:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs text-[#4C4740] dark:text-[#C5BEB3]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stripWordAutoLists}
                  onChange={(e) => setStripWordAutoLists(e.target.checked)}
                  className="rounded border-[#DDD7CD]"
                />
                <span>إزالة قوائم الترقيم التلقائي لوورد</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stripQuestionLabels}
                  onChange={(e) => setStripQuestionLabels(e.target.checked)}
                  className="rounded border-[#DDD7CD]"
                />
                <span>إزالة عناوين الأسئلة (س١: / [السؤال الثالث]:)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stripNumericLists}
                  onChange={(e) => setStripNumericLists(e.target.checked)}
                  className="rounded border-[#DDD7CD]"
                />
                <span>إزالة الترقيم الرقمي (١- / 1. / (١))</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stripLetteredChoices}
                  onChange={(e) => setStripLetteredChoices(e.target.checked)}
                  className="rounded border-[#DDD7CD]"
                />
                <span>إزالة ترقيم الأحرف ((أ) / أ) / ب-)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stripCircledNumbers}
                  onChange={(e) => setStripCircledNumbers(e.target.checked)}
                  className="rounded border-[#DDD7CD]"
                />
                <span>إزالة الأرقام الدائرية (① ② ③ ④)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stripBullets}
                  onChange={(e) => setStripBullets(e.target.checked)}
                  className="rounded border-[#DDD7CD]"
                />
                <span>إزالة النقاط والشرطات (• / -)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preserveQuranVerses}
                  onChange={(e) => setPreserveQuranVerses(e.target.checked)}
                  className="rounded border-[#DDD7CD]"
                />
                <span>حماية الآيات القرآنية ﴿...﴾ وأرقامها</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeTables}
                  onChange={(e) => setIncludeTables(e.target.checked)}
                  className="rounded border-[#DDD7CD]"
                />
                <span>إزالة الترقيم داخل الجداول أيضاً</span>
              </label>
            </div>
          </div>
        )}

        {/* Legacy Mode 4 Controls: Restyle */}
        {mode === 'restyle' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#EFECE5] dark:border-[#2A2825] items-end">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8]">
                النمط المستهدف للترقيم:
              </label>
              <CustomSelect
                value={restyleTarget}
                onChange={(val) => setRestyleTarget(val as DocxRestyleTarget)}
                options={RESTYLE_OPTIONS}
                ariaLabel="اختيار نمط الترقيم الموحد"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-[#4C4740] dark:text-[#C5BEB3] pb-2">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resetCounterOnHeadings}
                  onChange={(e) => setResetCounterOnHeadings(e.target.checked)}
                  className="rounded border-[#DDD7CD]"
                />
                <span>إعادة العدّ مع كل عنوان رئيسي جديد</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeTables}
                  onChange={(e) => setIncludeTables(e.target.checked)}
                  className="rounded border-[#DDD7CD]"
                />
                <span>شمل الجداول</span>
              </label>
            </div>
          </div>
        )}

        {/* Error Box */}
        {errorMessage && (
          <div className="p-3.5 rounded-lg bg-[#FAEEEB] dark:bg-[#2B1714] border border-[#E5B8AE] dark:border-[#5C2921] text-[#9F2B1D] dark:text-[#E68A7C] text-xs font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Execute Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFECE5] dark:border-[#2A2825]">
          <div className="text-xs text-[#7C7569] dark:text-[#968F83]">
            {activeSourceLabel ? (
              <span>
                الملف المحدد:{' '}
                <strong className="text-[#2E2B27] dark:text-[#E5E0D8] font-semibold">
                  {activeSourceLabel}
                </strong>
              </span>
            ) : (
              <span>ارفع ملف Word (.docx) أو PDF للبدء — أو احفظ قواعدك أعلاه لتُطبّق تلقائياً قبل التحويل</span>
            )}
          </div>

          <button
            id="btn-execute-docx-numbering"
            type="button"
            disabled={
              isProcessing ||
              !activeSourceLabel ||
              (mode === 'sync_pdf' && !pdfFile)
            }
            onClick={() =>
              void (mode === 'smart_studio' ? handleApplyBlueprint() : handleRunLegacyOperation())
            }
            className="px-5 py-2.5 bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 disabled:opacity-45 cursor-pointer"
          >
            {isProcessing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>جاري تطبيق القواعد وبناء الوورد...</span>
              </>
            ) : mode === 'smart_studio' ? (
              <span>تطبيق قواعد الترقيم ومعاينة التعديلات</span>
            ) : mode === 'sync_pdf' ? (
              <span>مطابقة الترقيم مع الـ PDF الآن</span>
            ) : mode === 'strip_all' ? (
              <span>إزالة جميع الترقيمات الآن</span>
            ) : (
              <span>تطبيق الترقيم الموحد الآن</span>
            )}
          </button>
        </div>
      </div>

      {/* Results & Interactive Selective Before/After Diff Inspector */}
      {result && (
        <div className="bg-white dark:bg-[#181715] border border-[#E5E0D8]/90 dark:border-[#2A2825] rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EFECE5] dark:border-[#2A2825]">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[#1B4D3E] dark:text-[#56A88B] text-sm font-bold">
                <Check className="w-4 h-4" />
                <span>الملف جاهز للتنزيل بعد ضبط الترقيم</span>
                {typeof result.beforeHealthScore === 'number' &&
                  typeof result.afterHealthScore === 'number' && (
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 tabular-nums">
                      سلامة الترقيم: {result.beforeHealthScore} ← {result.afterHealthScore}/100
                    </span>
                  )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#7C7569] dark:text-[#968F83] tabular-nums">
                <span>إجمالي الفقرات: {result.stats.totalParagraphs}</span>
                <span>·</span>
                <span className="font-semibold text-[#2E2B27] dark:text-[#E5E0D8]">
                  فقرات معدّلة: {result.stats.modifiedParagraphs}
                </span>
                {typeof result.stats.matchedWithPdf === 'number' && (
                  <>
                    <span>·</span>
                    <span>مطابقة مع الـ PDF: {result.stats.matchedWithPdf}</span>
                  </>
                )}
                {result.stats.autoListsRemoved > 0 && (
                  <>
                    <span>·</span>
                    <span>قوائم تلقائية محررة: {result.stats.autoListsRemoved}</span>
                  </>
                )}
                {result.stats.removedOrphans > 0 && (
                  <>
                    <span>·</span>
                    <span>ترقيمات عائمة محذوفة: {result.stats.removedOrphans}</span>
                  </>
                )}
                {typeof result.stats.strippedStrayParens === 'number' &&
                  result.stats.strippedStrayParens > 0 && (
                    <>
                      <span>·</span>
                      <span>أقواس ( ) متسربة محذوفة: {result.stats.strippedStrayParens}</span>
                    </>
                  )}
                {extractionSourceLabel && (
                  <>
                    <span>·</span>
                    <span>{extractionSourceLabel}</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {mode === 'smart_studio' && excludedSet.size > 0 && (
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void handleApplyBlueprint()}
                  className="px-3.5 py-2.5 border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] text-[#171614] dark:text-[#F2EFE9] text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  إعادة التطبيق بعد الاستثناء ({excludedSet.size})
                </button>
              )}
              <SharedStylePresetPicker
                savedPresets={savedPresets}
                value={selectedStylePreset}
                onChange={setSelectedStylePreset}
                label="قالب IDML"
              />
              <button
                type="button"
                disabled={isExportingIdml}
                onClick={() => void handleExportStyledIdmlFromNumbering()}
                className="px-3.5 py-2.5 border border-[#1B4D3E]/35 dark:border-[#56A88B]/40 bg-[#1B4D3E]/8 dark:bg-[#56A88B]/12 hover:bg-[#1B4D3E]/15 dark:hover:bg-[#56A88B]/20 text-[#1B4D3E] dark:text-[#56A88B] text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {isExportingIdml ? 'جاري التصدير...' : 'تصدير IDML'}
              </button>
              <button
                id="btn-download-repaired-docx"
                type="button"
                onClick={handleDownloadRepairedDocx}
                className="px-4 py-2.5 bg-[#171614] dark:bg-[#F2EFE9] hover:bg-[#2E2B27] dark:hover:bg-[#DFDBD2] text-[#F6F4EF] dark:text-[#141311] text-xs sm:text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>تنزيل وورد</span>
              </button>
            </div>
          </div>

          {/* Live Interactive Before/After Diff Table */}
          {result.changes.length > 0 ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h2 className="text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8]">
                    معاينة التعديلات المنفّذة ({visibleChanges.length} فقرة)
                  </h2>
                  {mode === 'smart_studio' && (
                    <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
                      يمكنك إلغاء تحديد أي فقرة بعينها لاستثنائها من التعديل ثم الضغط على «إعادة التطبيق بعد الاستثناء»
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDiffFilter('all')}
                    className={`px-2.5 py-1 rounded-md border cursor-pointer ${
                      diffFilter === 'all'
                        ? 'border-[#171614] dark:border-[#E5E0D8] text-[#171614] dark:text-[#F2EFE9] font-semibold'
                        : 'border-[#E5E0D8] dark:border-[#2E2C28] text-[#7C7569]'
                    }`}
                  >
                    الكل ({result.changes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiffFilter('changed')}
                    className={`px-2.5 py-1 rounded-md border cursor-pointer ${
                      diffFilter === 'changed'
                        ? 'border-[#171614] dark:border-[#E5E0D8] text-[#171614] dark:text-[#F2EFE9] font-semibold'
                        : 'border-[#E5E0D8] dark:border-[#2E2C28] text-[#7C7569]'
                    }`}
                  >
                    تغييرات النص فقط
                  </button>
                </div>
              </div>

              <div className="max-h-96 overflow-y-auto border border-[#E5E0D8]/80 dark:border-[#2A2825] rounded-lg divide-y divide-[#EFECE5] dark:divide-[#2A2825]">
                {visibleChanges.slice(0, 180).map((change, idx) => {
                  const isExcluded = excludedSet.has(change.paragraphIndex);
                  return (
                    <div
                      key={`${change.paragraphIndex}-${idx}`}
                      className={`p-3 text-xs bg-white dark:bg-[#181715] space-y-2 ${
                        isExcluded ? 'opacity-55' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold text-[#968F83] tabular-nums">
                          فقرة #{change.paragraphIndex + 1}
                          {change.kind === 'removed_orphan' ? ' · حذف سطر ترقيم عائم' : ''}
                        </span>
                        {mode === 'smart_studio' && (
                          <button
                            type="button"
                            onClick={() => toggleParagraphExclusion(change.paragraphIndex)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5E584F] dark:text-[#C5BEB3] hover:text-[#171614] dark:hover:text-white cursor-pointer"
                          >
                            {isExcluded ? (
                              <>
                                <Square className="w-3.5 h-3.5 text-[#968F83]" />
                                <span>مستثناة من التعديل</span>
                              </>
                            ) : (
                              <>
                                <CheckSquare className="w-3.5 h-3.5 text-[#1B4D3E] dark:text-[#56A88B]" />
                                <span>تطبيق التعديل</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <span className="text-[10px] font-semibold text-[#968F83]">قبل التعديل</span>
                          <p className="text-[#9F2B1D]/90 dark:text-[#E68A7C]/90 break-words leading-relaxed bg-[#FAEEEB] dark:bg-[#2B1714] px-2.5 py-1.5 rounded">
                            {change.before}
                          </p>
                        </div>
                        <div className="space-y-0.5 min-w-0">
                          <span className="text-[10px] font-semibold text-[#968F83]">بعد التعديل</span>
                          <p className="text-[#1B4D3E] dark:text-[#56A88B] break-words leading-relaxed bg-[#1B4D3E]/10 dark:bg-[#56A88B]/5 px-2.5 py-1.5 rounded">
                            {change.after || '— تم حذف السطر العائم بالكامل —'}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#5E584F] dark:text-[#968F83]">
              لم يتم العثور على أي فروقات ترقيم تحتاج تعديلاً وفق القواعد المختارة.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
