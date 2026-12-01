import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import type { ConversionResult, SavedConversion } from '../types';
import type {
  AnswersPlacementOverride,
  BatchQueueLightItem,
  ChatMessage,
  CompilerOutputTab,
  DraftVersionSnapshot,
  StudioCanvasMode,
  TriStateToggle,
  UnitFilterEntry,
} from '../model/compiler';
import {
  downloadDocx,
  downloadTextFile,
  TYPOGRAPHY_PROFILES,
  type FontProfileId,
} from '../utils/docxExporter';
import {
  type CompilerSourceItem,
  type CompilerPipelineProgress,
  type CompiledAnthologyResult,
  mergeAvailableSources,
  runSmartCompilationPipeline,
  refineCompilationDocument,
  askAssistantAboutSources,
  runSemanticSearchAcrossSources,
  convertSingleStudioSource,
  isAbortError,
} from '../utils/smartCompilerEngine';
import {
  clearStudioSession,
  countDocumentWords,
  extractDocumentHeadings,
  loadStudioSession,
  reassembleDocumentSections,
  removeSectionAt,
  renameSectionAt,
  reorderSections,
  saveStudioSession,
  splitDocumentIntoEditableSections,
} from '../utils/compilerStudioUtils';
import { runMicroscopicFinalizationPipeline } from '../utils/documentConverter';
import {
  isConversationalQuestionIntent,
  type OrganizationMode,
  type RepetitionPolicy,
} from '../../shared/smartCompilerCore';
import type {
  SemanticKindFilter,
  SemanticSearchResponse,
  SemanticSearchResultItem,
} from '../../shared/semanticSearchCore';

interface UseSmartCompilerParams {
  batchQueue: BatchQueueLightItem[] | null;
  savedItems: SavedConversion[];
  onSaveConvertedFile?: (res: ConversionResult, file: File) => Promise<void>;
  onSaveCompiledResult: (res: ConversionResult) => Promise<void>;
}

const INITIAL_WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome-1',
  role: 'assistant',
  timestamp: Date.now(),
  text: 'مرحباً بك في استوديو التحرير والتجميع. حدّد كتاباً أو عدة ملفات من المصادر، ثم اكتب طلب الاستخراج أو الترتيب أو اختر قالباً جاهزاً من لوحة المعاينة.',
};

function createVersionSnapshot(
  versionNumber: number,
  label: string,
  result: ConversionResult
): DraftVersionSnapshot {
  return {
    id: `ver-${Date.now()}-${versionNumber}`,
    versionNumber,
    label,
    timestamp: Date.now(),
    result,
    wordCount: countDocumentWords(result.markdown || result.plainText || ''),
  };
}

export function useSmartCompiler({
  batchQueue,
  savedItems,
  onSaveConvertedFile,
  onSaveCompiledResult,
}: UseSmartCompilerParams) {
  const initialSessionRef = useRef(loadStudioSession());
  const restored = initialSessionRef.current;

  // Direct uploads inside Studio
  const [uploadedSources, setUploadedSources] = useState<CompilerSourceItem[]>([]);
  const availableSources = useMemo(
    () => mergeAvailableSources(batchQueue, savedItems, uploadedSources),
    [batchQueue, savedItems, uploadedSources]
  );

  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>(() =>
    availableSources.map((s) => s.id)
  );
  const [sourceSearch, setSourceSearch] = useState('');
  const [repetitionPolicy, setRepetitionPolicy] = useState<RepetitionPolicy>(
    restored?.repetitionPolicy || 'preserve_across_exams'
  );
  const [organizationModeOverride, setOrganizationModeOverride] = useState<
    OrganizationMode | 'auto'
  >(restored?.organizationModeOverride || 'auto');
  const [answersPlacementOverride, setAnswersPlacementOverride] =
    useState<AnswersPlacementOverride>(restored?.answersPlacementOverride || 'auto');
  const [unifyQuestionNumberingOverride, setUnifyQuestionNumberingOverride] =
    useState<TriStateToggle>(restored?.unifyQuestionNumberingOverride || 'auto');
  const [includeTocOverride, setIncludeTocOverride] = useState<TriStateToggle>(
    restored?.includeTocOverride || 'auto'
  );

  const [expandedSourceOutlineId, setExpandedSourceOutlineId] = useState<string | null>(null);
  const [previewingSourceId, setPreviewingSourceId] = useState<string | null>(null);
  const [convertingSourceIds, setConvertingSourceIds] = useState<string[]>([]);
  const [manualUnitFilters, setManualUnitFilters] = useState<Record<string, UnitFilterEntry>>({});
  const [chatActionMode, setChatActionMode] = useState<'auto' | 'ask'>('auto');
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Layout states
  const [isSourcesDrawerOpen, setIsSourcesDrawerOpen] = useState(true);
  const [canvasMode, setCanvasMode] = useState<StudioCanvasMode>('split');
  const [mobilePane, setMobilePane] = useState<'sources' | 'chat' | 'canvas'>(
    restored?.compiledAnthology ? 'canvas' : 'chat'
  );

  // Sync newly added studio/batch sources cleanly into selection
  const prevSourceIdsRef = useRef<Set<string>>(new Set(selectedSourceIds));
  useEffect(() => {
    const newIds: string[] = [];
    for (const s of availableSources) {
      if (!prevSourceIdsRef.current.has(s.id)) {
        prevSourceIdsRef.current.add(s.id);
        newIds.push(s.id);
      }
    }
    if (newIds.length > 0) {
      setSelectedSourceIds((prev) => Array.from(new Set([...prev, ...newIds])));
    }
  }, [availableSources]);

  // Chat & Pipeline State
  const [messages, setMessages] = useState<ChatMessage[]>(
    restored?.messages && restored.messages.length > 0
      ? restored.messages
      : [INITIAL_WELCOME_MESSAGE]
  );
  const [chatInput, setChatInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [pipelineProgress, setPipelineProgress] = useState<CompilerPipelineProgress | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const showToast = useCallback((msg: string, durationMs = 4000) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  // Compiled Output & Full Version History Stack (Undo + Redo + Diff)
  const [compiledAnthology, setCompiledAnthology] = useState<CompiledAnthologyResult | null>(
    restored?.compiledAnthology || null
  );
  const [versions, setVersions] = useState<DraftVersionSnapshot[]>(() => {
    if (restored?.versions && restored.versions.length > 0) {
      return restored.versions;
    }
    if (restored?.compiledAnthology) {
      return [createVersionSnapshot(1, 'التجميع الأولي', restored.compiledAnthology.result)];
    }
    return [];
  });
  const [activeVersionIndex, setActiveVersionIndex] = useState<number>(() => {
    if (restored?.versions && restored.versions.length > 0) {
      return Math.max(0, Math.min(restored.versions.length - 1, restored.activeVersionIndex ?? 0));
    }
    return 0;
  });

  const [activeOutputTab, setActiveOutputTab] = useState<CompilerOutputTab>('preview');
  const [manualMarkdown, setManualMarkdown] = useState(
    restored?.compiledAnthology?.result.markdown || ''
  );
  const [fontProfile, setFontProfile] = useState<FontProfileId>('bilingual_publication');
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [isSavingToHistory, setIsSavingToHistory] = useState(false);
  const [copiedOutput, setCopiedOutput] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Semantic Search Spotlight State
  const [semanticQuery, setSemanticQuery] = useState('');
  const [semanticKindFilter, setSemanticKindFilter] = useState<SemanticKindFilter>('all');
  const [semanticScope, setSemanticScope] = useState<'all' | 'selected'>('all');
  const [isSearchingSemantic, setIsSearchingSemantic] = useState(false);
  const [semanticStatusText, setSemanticStatusText] = useState<string | null>(null);
  const [semanticError, setSemanticError] = useState<string | null>(null);
  const [semanticResponse, setSemanticResponse] = useState<SemanticSearchResponse | null>(null);
  const [isSearchPanelOpen, setIsSearchPanelOpen] = useState(false);
  const searchAbortRef = useRef<AbortController | null>(null);

  // Cleanup timers and in-flight controllers on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      abortControllerRef.current?.abort();
      searchAbortRef.current?.abort();
    };
  }, []);

  // Global keyboard shortcuts: Cmd/Ctrl+K opens Semantic Search Spotlight, Esc closes overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchPanelOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape') {
        if (previewingSourceId) {
          setPreviewingSourceId(null);
        } else if (isSearchPanelOpen) {
          setIsSearchPanelOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSearchPanelOpen, previewingSourceId]);

  // Persist Studio workspace session cleanly (debounced)
  useEffect(() => {
    const timer = setTimeout(() => {
      saveStudioSession({
        compiledAnthology,
        versions,
        activeVersionIndex,
        messages,
        repetitionPolicy,
        organizationModeOverride,
        answersPlacementOverride,
        unifyQuestionNumberingOverride,
        includeTocOverride,
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [
    compiledAnthology,
    versions,
    activeVersionIndex,
    messages,
    repetitionPolicy,
    organizationModeOverride,
    answersPlacementOverride,
    unifyQuestionNumberingOverride,
    includeTocOverride,
  ]);

  const chatEndRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, pipelineProgress]);

  useEffect(() => {
    if (compiledAnthology?.result.markdown !== undefined) {
      setManualMarkdown(compiledAnthology.result.markdown);
    }
  }, [compiledAnthology?.result.markdown]);

  const filteredSources = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase();
    if (!q) return availableSources;
    return availableSources.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.fileName.toLowerCase().includes(q) ||
        s.detectedYears.some((y) => y.includes(q))
    );
  }, [availableSources, sourceSearch]);

  const selectedSources = useMemo(
    () => availableSources.filter((s) => selectedSourceIds.includes(s.id)),
    [availableSources, selectedSourceIds]
  );

  const previewingSource = useMemo(
    () => availableSources.find((s) => s.id === previewingSourceId) || null,
    [availableSources, previewingSourceId]
  );

  const selectedCorpusStats = useMemo(() => {
    let totalPages = 0;
    let totalLessons = 0;
    const yearSet = new Set<string>();
    let readyCount = 0;
    for (const s of selectedSources) {
      if (s.status === 'ready') readyCount++;
      totalPages += s.totalPages || 0;
      totalLessons += s.outlineCount || 0;
      for (const y of s.detectedYears) yearSet.add(y);
    }
    return {
      sourceCount: selectedSources.length,
      readyCount,
      totalPages,
      totalLessons,
      years: Array.from(yearSet).sort(),
    };
  }, [selectedSources]);

  const pushNewVersion = useCallback(
    (nextResult: ConversionResult, label: string, anthologyBase?: CompiledAnthologyResult) => {
      const truncated = versions.slice(0, activeVersionIndex + 1);
      const nextNum = truncated.length + 1;
      const snap = createVersionSnapshot(nextNum, label, nextResult);
      const nextVersions = [...truncated, snap];
      setVersions(nextVersions);
      setActiveVersionIndex(nextVersions.length - 1);
      if (anthologyBase) {
        setCompiledAnthology({ ...anthologyBase, result: nextResult });
      } else {
        setCompiledAnthology((prev) => (prev ? { ...prev, result: nextResult } : prev));
      }
    },
    [activeVersionIndex, versions]
  );

  const canUndo = activeVersionIndex > 0 && versions.length > 1;
  const canRedo = activeVersionIndex < versions.length - 1;

  const previousVersionForDiff = useMemo<DraftVersionSnapshot | null>(() => {
    if (versions.length < 2) return null;
    if (activeVersionIndex > 0) return versions[activeVersionIndex - 1];
    return versions[0];
  }, [activeVersionIndex, versions]);

  const handleSelectVersion = useCallback(
    (index: number) => {
      if (index < 0 || index >= versions.length || !compiledAnthology) return;
      setActiveVersionIndex(index);
      const target = versions[index];
      setCompiledAnthology({ ...compiledAnthology, result: target.result });
      showToast(`تم الانتقال إلى النسخة ${target.versionNumber}: ${target.label}`, 3000);
    },
    [compiledAnthology, showToast, versions]
  );

  const handleUndoDraft = useCallback(() => {
    if (!canUndo || !compiledAnthology) return;
    const nextIdx = activeVersionIndex - 1;
    const target = versions[nextIdx];
    setActiveVersionIndex(nextIdx);
    setCompiledAnthology({ ...compiledAnthology, result: target.result });
    showToast(`تم التراجع إلى النسخة ${target.versionNumber} (${target.label}).`, 3000);
  }, [activeVersionIndex, canUndo, compiledAnthology, showToast, versions]);

  const handleRedoDraft = useCallback(() => {
    if (!canRedo || !compiledAnthology) return;
    const nextIdx = activeVersionIndex + 1;
    const target = versions[nextIdx];
    setActiveVersionIndex(nextIdx);
    setCompiledAnthology({ ...compiledAnthology, result: target.result });
    showToast(`تمت الإعادة إلى النسخة ${target.versionNumber} (${target.label}).`, 3000);
  }, [activeVersionIndex, canRedo, compiledAnthology, showToast, versions]);

  const handleFilesAdded = useCallback(
    (files: FileList | File[]) => {
      const arr = Array.from(files);
      const valid = arr.filter((f) => {
        const lower = f.name.toLowerCase();
        return (
          lower.endsWith('.pdf') ||
          lower.endsWith('.docx') ||
          lower.endsWith('.doc') ||
          f.type.startsWith('image/') ||
          /\.(png|jpe?g|bmp|webp)$/i.test(lower)
        );
      });
      if (valid.length === 0) {
        setErrorBanner('يرجى رفع ملفات صالحة (PDF أو Word أو صور).');
        return;
      }
      setErrorBanner(null);
      const newItems: CompilerSourceItem[] = valid.map((f, idx) => ({
        id: `upload-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        origin: 'upload',
        title: f.name.replace(/\.[^/.]+$/, ''),
        fileName: f.name,
        fileSize: f.size,
        status: 'pending_conversion',
        file: f,
        totalPages: 0,
        detectedYears: [],
        outlineCount: 0,
        outline: [],
      }));
      setUploadedSources((prev) => [...newItems, ...prev]);
      setSelectedSourceIds((prev) => [...newItems.map((n) => n.id), ...prev]);
      showToast(`تمت إضافة ${valid.length} ملف إلى قائمة المصادر.`);
    },
    [showToast]
  );

  const toggleLessonUnitState = useCallback(
    (sourceId: string, heading: string, mode: 'include' | 'exclude') => {
      setManualUnitFilters((prev) => {
        const current = prev[sourceId] || { includeUnits: [], excludeUnits: [] };
        const inInclude = current.includeUnits.includes(heading);
        const inExclude = current.excludeUnits.includes(heading);
        let nextInclude = [...current.includeUnits];
        let nextExclude = [...current.excludeUnits];

        if (mode === 'include') {
          nextExclude = nextExclude.filter((h) => h !== heading);
          nextInclude = inInclude
            ? nextInclude.filter((h) => h !== heading)
            : [...nextInclude, heading];
        } else {
          nextInclude = nextInclude.filter((h) => h !== heading);
          nextExclude = inExclude
            ? nextExclude.filter((h) => h !== heading)
            : [...nextExclude, heading];
        }

        return {
          ...prev,
          [sourceId]: {
            includeUnits: nextInclude,
            excludeUnits: nextExclude,
          },
        };
      });
    },
    []
  );

  const resetSourceUnitFilter = useCallback((sourceId: string) => {
    setManualUnitFilters((prev) => ({
      ...prev,
      [sourceId]: { includeUnits: [], excludeUnits: [] },
    }));
  }, []);

  const toggleSource = useCallback((id: string) => {
    setSelectedSourceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const removeUploadedSource = useCallback(
    (sourceId: string) => {
      setUploadedSources((prev) => prev.filter((p) => p.id !== sourceId));
      setSelectedSourceIds((prev) => prev.filter((id) => id !== sourceId));
      if (previewingSourceId === sourceId) setPreviewingSourceId(null);
    },
    [previewingSourceId]
  );

  const handleSourceUpdated = useCallback((updated: CompilerSourceItem) => {
    setUploadedSources((prev) => {
      const idx = prev.findIndex((p) => p.id === updated.id);
      if (idx === -1) return prev;
      const copy = [...prev];
      copy[idx] = updated;
      return copy;
    });
  }, []);

  const handleConvertSingleSource = useCallback(
    async (sourceId: string) => {
      const target = availableSources.find((s) => s.id === sourceId);
      if (!target || target.status === 'converting') return;
      setConvertingSourceIds((prev) => (prev.includes(sourceId) ? prev : [...prev, sourceId]));
      try {
        const res = await convertSingleStudioSource({
          source: target,
          onSourceUpdated: handleSourceUpdated,
          onNewlyConvertedSave: onSaveConvertedFile,
        });
        if (res.status === 'ready') {
          showToast(`تم تحويل وفهرسة «${res.title}» (${res.totalPages} صفحة).`);
        } else if (res.error) {
          setErrorBanner(res.error);
        }
      } finally {
        setConvertingSourceIds((prev) => prev.filter((id) => id !== sourceId));
      }
    },
    [availableSources, handleSourceUpdated, onSaveConvertedFile, showToast]
  );

  const appendMessage = useCallback((msg: Omit<ChatMessage, 'id' | 'timestamp'>) => {
    setMessages((prev) => [
      ...prev,
      {
        ...msg,
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
      },
    ]);
  }, []);

  const handleCancelRunning = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsRunning(false);
    setPipelineProgress(null);
    appendMessage({
      role: 'system',
      text: 'تم إيقاف العملية الجارية بناءً على طلبك مع الحفاظ على آخر نسخة مستقرة.',
    });
  }, [appendMessage]);

  const runAskQuery = useCallback(
    async (prompt: string) => {
      if (selectedSources.length === 0) {
        setErrorBanner('يرجى تحديد مصدر واحد على الأقل من قائمة المصادر للإجابة عن سؤالك.');
        return;
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      appendMessage({ role: 'user', text: prompt });
      setIsRunning(true);
      setPipelineProgress({
        stage: 'planning',
        stageLabel: 'فحص فهارس المصادر والإجابة عن السؤال',
        detailMessage: `جاري تحليل ${selectedSources.length} مصادر للإجابة بدقة...`,
        percentage: 45,
        currentStepIndex: 1,
        totalSteps: 1,
      });

      try {
        const res = await askAssistantAboutSources({
          question: prompt,
          sources: selectedSources,
          signal: controller.signal,
          onProgress: setPipelineProgress,
          onSourceUpdated: handleSourceUpdated,
          onNewlyConvertedSave: onSaveConvertedFile,
        });
        appendMessage({
          role: 'assistant',
          text: res.answer,
          metaSummary: `استجابة تحليلية من فهارس ${selectedSources.length} مصادر`,
        });
      } catch (err: any) {
        if (isAbortError(err)) return;
        setErrorBanner(err?.message || 'تعذر الإجابة عن السؤال.');
        appendMessage({
          role: 'assistant',
          text: `تعذر تحليل المصادر للإجابة: ${err?.message || 'خطأ غير متوقع'}.`,
        });
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsRunning(false);
        setPipelineProgress(null);
      }
    },
    [appendMessage, handleSourceUpdated, onSaveConvertedFile, selectedSources]
  );

  const runAnthologyRefinement = useCallback(
    async (prompt: string, anthology: CompiledAnthologyResult) => {
      const controller = new AbortController();
      abortControllerRef.current = controller;
      appendMessage({ role: 'user', text: prompt });
      setIsRunning(true);
      setPipelineProgress({
        stage: 'auditing',
        stageLabel: 'تطبيق التعديل وإعادة التدقيق المجهري',
        detailMessage: `جاري تنفيذ: «${prompt}»...`,
        percentage: 55,
        currentStepIndex: 1,
        totalSteps: 1,
      });

      try {
        const { updatedResult, assistantReply } = await refineCompilationDocument({
          currentResult: anthology.result,
          editRequest: prompt,
          referenceSourceText: anthology.combinedReferenceSourceText,
          signal: controller.signal,
        });

        const shortLabel = prompt.length > 34 ? `${prompt.slice(0, 34)}...` : prompt;
        pushNewVersion(updatedResult, shortLabel, anthology);
        setMobilePane('canvas');
        appendMessage({
          role: 'assistant',
          text: assistantReply,
          metaSummary: `التطابق المجهري: ${
            updatedResult.microscopicAuditReport?.summary.wordFidelityRatio ?? 100
          }% · ${updatedResult.totalPages || 1} صفحة`,
        });
      } catch (err: any) {
        if (isAbortError(err)) return;
        setErrorBanner(err?.message || 'تعذر تنفيذ التعديل التفاعلي.');
        appendMessage({
          role: 'assistant',
          text: `حدث تعذر أثناء التعديل: ${err?.message || 'خطأ غير متوقع'}. لم يتم المساس بالنسخة الحالية.`,
        });
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsRunning(false);
        setPipelineProgress(null);
      }
    },
    [appendMessage, pushNewVersion]
  );

  const runFreshCompilation = useCallback(
    async (prompt: string) => {
      if (selectedSources.length === 0) {
        setErrorBanner('يرجى تحديد مصدر واحد على الأقل من قائمة المصادر أو رفع ملف جديد.');
        return;
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      appendMessage({ role: 'user', text: prompt });
      setIsRunning(true);

      try {
        const output = await runSmartCompilationPipeline({
          instruction: prompt,
          repetitionPolicy,
          sources: selectedSources,
          organizationModeOverride,
          answersPlacementOverride,
          unifyQuestionNumberingOverride,
          includeTableOfContentsOverride: includeTocOverride,
          manualUnitFilters,
          signal: controller.signal,
          onProgress: setPipelineProgress,
          onSourceUpdated: handleSourceUpdated,
          onNewlyConvertedSave: onSaveConvertedFile,
        });

        const initialSnap = createVersionSnapshot(1, 'التجميع الأولي', output.result);
        setCompiledAnthology(output);
        setVersions([initialSnap]);
        setActiveVersionIndex(0);
        setActiveOutputTab('preview');
        setMobilePane('canvas');

        const auditSum = output.result.microscopicAuditReport?.summary;
        const rep = output.repetitionStats;

        appendMessage({
          role: 'assistant',
          text: `${output.plan.assistantSummary}\n\nاكتمل الاستخراج والتجميع من (${output.sourceTitles.length}) مصادر في (${output.sectionCount}) قسماً، وتم تمرير المستند تلقائياً على بوابات التنظيف والتدقيق المجهري والقرآني.`,
          metaSummary: `الأسئلة: ${rep.totalQuestionsDetected} · التكرارات المحفوظة: ${
            rep.preservedCrossExamRepeats
          } · التطابق: ${auditSum?.wordFidelityRatio ?? 100}% · العثماني: ${
            auditSum?.quranicUthmaniCompliance ?? 100
          }%`,
        });
      } catch (err: any) {
        if (isAbortError(err)) return;
        setErrorBanner(err?.message || 'تعذر إتمام عملية التجميع.');
        appendMessage({
          role: 'assistant',
          text: `تعذر إكمال التجميع: ${err?.message || 'خطأ غير متوقع'}. راجع اختيار المصادر وحاول مجدداً.`,
        });
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsRunning(false);
        setPipelineProgress(null);
      }
    },
    [
      answersPlacementOverride,
      appendMessage,
      handleSourceUpdated,
      includeTocOverride,
      manualUnitFilters,
      onSaveConvertedFile,
      organizationModeOverride,
      repetitionPolicy,
      selectedSources,
      unifyQuestionNumberingOverride,
    ]
  );

  const handleSendChat = useCallback(
    async (overrideText?: string) => {
      const prompt = (overrideText ?? chatInput).trim();
      if (!prompt || isRunning) return;

      setErrorBanner(null);
      if (!overrideText) setChatInput('');

      const isAskQuery =
        chatActionMode === 'ask' ||
        (!compiledAnthology && isConversationalQuestionIntent(prompt));

      if (isAskQuery) {
        await runAskQuery(prompt);
        return;
      }

      if (compiledAnthology) {
        await runAnthologyRefinement(prompt, compiledAnthology);
        return;
      }

      await runFreshCompilation(prompt);
    },
    [
      chatActionMode,
      chatInput,
      compiledAnthology,
      isRunning,
      runAnthologyRefinement,
      runAskQuery,
      runFreshCompilation,
    ]
  );

  const handleStartFreshCompilation = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsRunning(false);
    setCompiledAnthology(null);
    setVersions([]);
    setActiveVersionIndex(0);
    setPipelineProgress(null);
    setErrorBanner(null);
    setCanvasMode('split');
    setMobilePane('chat');
    clearStudioSession();
    setMessages([
      INITIAL_WELCOME_MESSAGE,
      {
        id: `sys-${Date.now()}`,
        role: 'system',
        timestamp: Date.now(),
        text: 'تم فتح جلسة تجميع جديدة. حدد المصادر المطلوبة أو اختر قالباً جاهزاً للبدء.',
      },
    ]);
  }, []);

  const commitMarkdownRevision = useCallback(
    (nextRawMarkdown: string, versionLabel: string, switchToPreview = false) => {
      if (!compiledAnthology) return;
      const finalized = runMicroscopicFinalizationPipeline(
        compiledAnthology.combinedReferenceSourceText || nextRawMarkdown,
        nextRawMarkdown,
        compiledAnthology.result.fileName || 'compiled.docx'
      );
      const totalPagesEstimate = Math.max(
        1,
        finalized.finalMarkdown.split(/---PAGE_BREAK---/).filter((p) => p.trim().length > 0).length
      );
      const nextResult: ConversionResult = {
        ...compiledAnthology.result,
        markdown: finalized.finalMarkdown,
        plainText: finalized.plainText,
        sourceExtractText: finalized.sourceExtractText,
        totalPages: totalPagesEstimate,
        pageCountEstimate: totalPagesEstimate,
        textCleanerReport: finalized.textCleanerReport,
        microscopicAuditReport: finalized.microscopicAuditReport,
        strictQAReport: finalized.strictQAResult,
      };
      pushNewVersion(nextResult, versionLabel, compiledAnthology);
      if (switchToPreview) setActiveOutputTab('preview');
    },
    [compiledAnthology, pushNewVersion]
  );

  const handleApplyManualEdit = useCallback(() => {
    if (!compiledAnthology) return;
    commitMarkdownRevision(manualMarkdown, 'تعديل يدوي', true);
    showToast('تم حفظ التعديلات اليدوية وإعادة تشغيل التدقيق المجهري والقرآني.');
  }, [compiledAnthology, commitMarkdownRevision, manualMarkdown, showToast]);

  const handleRenameAnthologyTitle = useCallback(
    (newTitle: string) => {
      const clean = newTitle.trim();
      if (!clean || !compiledAnthology || clean === compiledAnthology.result.title) return;
      const safeFileName = `${clean.replace(/[\\/:*?"<>|]/g, '_').slice(0, 65)}.docx`;
      const updatedResult: ConversionResult = {
        ...compiledAnthology.result,
        title: clean,
        fileName: safeFileName,
      };
      setCompiledAnthology({
        ...compiledAnthology,
        plan: { ...compiledAnthology.plan, compilationTitle: clean },
        result: updatedResult,
      });
      setVersions((prev) =>
        prev.map((v, idx) => (idx === activeVersionIndex ? { ...v, result: updatedResult } : v))
      );
      showToast('تم تحديث عنوان التجميعة.');
    },
    [activeVersionIndex, compiledAnthology, showToast]
  );

  const editableDocument = useMemo(
    () => splitDocumentIntoEditableSections(compiledAnthology?.result.markdown || ''),
    [compiledAnthology?.result.markdown]
  );

  const documentHeadings = useMemo(
    () => extractDocumentHeadings(compiledAnthology?.result.markdown || ''),
    [compiledAnthology?.result.markdown]
  );

  const handleReorderSection = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (!compiledAnthology) return;
      const reordered = reorderSections(editableDocument.sections, fromIndex, toIndex);
      const nextMd = reassembleDocumentSections(editableDocument.preamble, reordered);
      commitMarkdownRevision(nextMd, 'إعادة ترتيب الأقسام');
      showToast('تم تحديث ترتيب الأقسام بنجاح.', 2500);
    },
    [compiledAnthology, commitMarkdownRevision, editableDocument, showToast]
  );

  const handleDeleteSection = useCallback(
    (index: number) => {
      if (!compiledAnthology) return;
      const target = editableDocument.sections[index];
      if (!target) return;
      const remaining = removeSectionAt(editableDocument.sections, index);
      const nextMd = reassembleDocumentSections(editableDocument.preamble, remaining);
      commitMarkdownRevision(nextMd, `حذف قسم: ${target.title.slice(0, 22)}`);
      showToast(`تم حذف القسم «${target.title}» (يمكنك التراجع في أي وقت).`, 3500);
    },
    [compiledAnthology, commitMarkdownRevision, editableDocument, showToast]
  );

  const handleRenameSection = useCallback(
    (index: number, newTitle: string) => {
      if (!compiledAnthology) return;
      const updated = renameSectionAt(editableDocument.sections, index, newTitle);
      const nextMd = reassembleDocumentSections(editableDocument.preamble, updated);
      commitMarkdownRevision(nextMd, 'تعديل عنوان قسم');
      showToast('تم تعديل عنوان القسم.', 2500);
    },
    [compiledAnthology, commitMarkdownRevision, editableDocument, showToast]
  );

  const handleApplyAuditUpdate = useCallback(
    (payload: {
      markdown: string;
      plainText: string;
      microscopicAuditReport: ConversionResult['microscopicAuditReport'];
      textCleanerReport: ConversionResult['textCleanerReport'];
    }) => {
      if (!compiledAnthology) return;
      const updatedResult: ConversionResult = {
        ...compiledAnthology.result,
        markdown: payload.markdown,
        plainText: payload.plainText,
        microscopicAuditReport: payload.microscopicAuditReport,
        textCleanerReport: payload.textCleanerReport,
      };
      pushNewVersion(updatedResult, 'إصلاح تدقيق مجهري', compiledAnthology);
    },
    [compiledAnthology, pushNewVersion]
  );

  const handleExportWord = useCallback(async () => {
    if (!compiledAnthology) return;
    setIsExportingDocx(true);
    try {
      const r = compiledAnthology.result;
      const safeName = (r.title || 'تجميعة_منسقة').replace(/[\\/:*?"<>|]/g, '_').slice(0, 75);
      await downloadDocx(
        {
          title: r.title,
          markdown: r.markdown,
          isRtl: r.textDirection === 'rtl' || Boolean(r.hasArabicText),
          fontProfile,
        },
        `${safeName}.docx`
      );
      showToast(
        `تم تصدير ملف Word "${safeName}.docx" بنجاح بمعايير ${TYPOGRAPHY_PROFILES[fontProfile].labelArabic}.`,
        5000
      );
    } catch (err: any) {
      setErrorBanner(err?.message || 'حدث خطأ أثناء توليد ملف Word.');
    } finally {
      setIsExportingDocx(false);
    }
  }, [compiledAnthology, fontProfile, showToast]);

  const handleExportMarkdown = useCallback(() => {
    if (!compiledAnthology) return;
    const r = compiledAnthology.result;
    const safeName = (r.title || 'تجميعة_منسقة').replace(/[\\/:*?"<>|]/g, '_').slice(0, 75);
    downloadTextFile(r.markdown, `${safeName}.md`, 'text/markdown;charset=utf-8');
    showToast(`تم تنزيل ملف Markdown "${safeName}.md" بنجاح.`);
  }, [compiledAnthology, showToast]);

  const handleExportPlainText = useCallback(() => {
    if (!compiledAnthology) return;
    const r = compiledAnthology.result;
    const safeName = (r.title || 'تجميعة_منسقة').replace(/[\\/:*?"<>|]/g, '_').slice(0, 75);
    downloadTextFile(r.plainText, `${safeName}.txt`, 'text/plain;charset=utf-8');
    showToast(`تم تنزيل الملف النصي "${safeName}.txt" بنجاح.`);
  }, [compiledAnthology, showToast]);

  const handleCopyOutput = useCallback(async () => {
    if (!compiledAnthology) return;
    try {
      await navigator.clipboard.writeText(compiledAnthology.result.markdown);
      setCopiedOutput(true);
      showToast('تم نسخ التجميعة الكاملة بصيغة Markdown إلى الحافظة.', 3000);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedOutput(false);
        copyTimerRef.current = null;
      }, 3000);
    } catch {
      setErrorBanner('تعذر النسخ التلقائي إلى الحافظة.');
    }
  }, [compiledAnthology, showToast]);

  const handleSaveAnthologyToHistory = useCallback(async () => {
    if (!compiledAnthology) return;
    setIsSavingToHistory(true);
    try {
      await onSaveCompiledResult(compiledAnthology.result);
      showToast('تم حفظ التجميعة النهائية في السجل الدائم بنجاح.');
    } finally {
      setIsSavingToHistory(false);
    }
  }, [compiledAnthology, onSaveCompiledResult, showToast]);

  const handleRunSemanticSearch = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const q = semanticQuery.trim();
      if (!q || isSearchingSemantic) return;

      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;

      setSemanticError(null);
      setIsSearchPanelOpen(true);
      setIsSearchingSemantic(true);
      setSemanticStatusText('تجهيز المصادر وفحص المقاطع للبحث الدلالي...');

      try {
        const response = await runSemanticSearchAcrossSources({
          query: q,
          sources: availableSources,
          kindFilter: semanticKindFilter,
          scopeMode: semanticScope,
          selectedSourceIds,
          topK: 12,
          signal: controller.signal,
          onStatusMessage: setSemanticStatusText,
          onSourceUpdated: handleSourceUpdated,
          onNewlyConvertedSave: onSaveConvertedFile,
        });
        setSemanticResponse(response);
      } catch (err: any) {
        if (isAbortError(err)) return;
        setSemanticError(err?.message || 'تعذر إتمام البحث الدلالي عبر الملفات.');
        setSemanticResponse(null);
      } finally {
        if (searchAbortRef.current === controller) {
          searchAbortRef.current = null;
        }
        setIsSearchingSemantic(false);
        setSemanticStatusText(null);
      }
    },
    [
      availableSources,
      handleSourceUpdated,
      isSearchingSemantic,
      onSaveConvertedFile,
      selectedSourceIds,
      semanticKindFilter,
      semanticQuery,
      semanticScope,
    ]
  );

  const handleClearSemanticSearch = useCallback(() => {
    searchAbortRef.current?.abort();
    setSemanticQuery('');
    setSemanticResponse(null);
    setSemanticError(null);
    setSemanticStatusText(null);
    setIsSearchingSemantic(false);
  }, []);

  const handleInsertSearchHitIntoPrompt = useCallback(
    (hit: SemanticSearchResultItem) => {
      setSelectedSourceIds((prev) => (prev.includes(hit.sourceId) ? prev : [hit.sourceId, ...prev]));
      setChatActionMode('auto');
      const cleanExcerpt = hit.snippet
        .replace(/<\/?[^>]+>/g, '')
        .replace(/[*#_`]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 90);
      const suggestedPrompt = compiledAnthology
        ? `تأكد من تضمين وتنسيق القسم الخاص بـ «${hit.heading}» من «${hit.sourceTitle}» (ص ${hit.pageNumber}) حول: «${cleanExcerpt}» مع الحفاظ على التسطير والنصوص.`
        : `استخرج من «${hit.sourceTitle}» قسم «${hit.heading}» (صفحة ${hit.pageNumber}) والأسئلة والمحتوى المرتبط بـ: «${cleanExcerpt}» بالترتيب الأصلي مع الحفاظ على الكلمات المسطّر تحتها والآيات.`;
      setChatInput(suggestedPrompt);
      setIsSearchPanelOpen(false);
      setMobilePane('chat');
      showToast(`تم إدراج توجيه «${hit.heading}» في صندوق الأوامر.`);
    },
    [compiledAnthology, showToast]
  );

  const handleAppendSearchHitToDocument = useCallback(
    (hit: SemanticSearchResultItem) => {
      if (!compiledAnthology) return;
      const baseMd = compiledAnthology.result.markdown || '';
      const appendedBlock = `\n\n---PAGE_BREAK---\n\n## ${hit.heading} — ${hit.sourceTitle} (ص ${hit.pageNumber})\n\n${hit.snippet.trim()}`;
      commitMarkdownRevision(
        `${baseMd.trimEnd()}${appendedBlock}`,
        `إدراج مقطع: ${hit.heading.slice(0, 20)}`,
        true
      );
      setIsSearchPanelOpen(false);
      setMobilePane('canvas');
      showToast(`تم إدراج المقطع من «${hit.sourceTitle}» مباشرة في التجميعة.`);
    },
    [compiledAnthology, commitMarkdownRevision, showToast]
  );

  const handleCopySearchHit = useCallback(
    async (hit: SemanticSearchResultItem) => {
      try {
        await navigator.clipboard.writeText(hit.snippet);
        showToast(`تم نسخ المقطع من «${hit.sourceTitle}».`, 2500);
      } catch {
        setErrorBanner('تعذر نسخ المقطع إلى الحافظة.');
      }
    },
    [showToast]
  );

  const handleInspectSearchHitSource = useCallback(
    (hit: SemanticSearchResultItem) => {
      setSelectedSourceIds((prev) => (prev.includes(hit.sourceId) ? prev : [hit.sourceId, ...prev]));
      setExpandedSourceOutlineId(hit.sourceId);
      setIsSourcesDrawerOpen(true);
      setIsSearchPanelOpen(false);
      setMobilePane('sources');
      showToast(`تم فتح فهرس «${hit.sourceTitle}» في قائمة المصادر.`, 3000);
    },
    [showToast]
  );

  const renderedPages = useMemo(() => {
    const md = compiledAnthology?.result.markdown || '';
    if (!md) return [];
    return md.split(/\n*---PAGE_BREAK---\n*/).filter((p) => p.trim().length > 0);
  }, [compiledAnthology?.result.markdown]);

  return {
    availableSources,
    filteredSources,
    selectedSources,
    selectedSourceIds,
    setSelectedSourceIds,
    selectedCorpusStats,
    sourceSearch,
    setSourceSearch,
    repetitionPolicy,
    setRepetitionPolicy,
    organizationModeOverride,
    setOrganizationModeOverride,
    answersPlacementOverride,
    setAnswersPlacementOverride,
    unifyQuestionNumberingOverride,
    setUnifyQuestionNumberingOverride,
    includeTocOverride,
    setIncludeTocOverride,
    expandedSourceOutlineId,
    setExpandedSourceOutlineId,
    previewingSourceId,
    setPreviewingSourceId,
    previewingSource,
    convertingSourceIds,
    manualUnitFilters,
    chatActionMode,
    setChatActionMode,
    isDragOver,
    setIsDragOver,
    fileInputRef,
    isSourcesDrawerOpen,
    setIsSourcesDrawerOpen,
    canvasMode,
    setCanvasMode,
    mobilePane,
    setMobilePane,
    messages,
    chatInput,
    setChatInput,
    isRunning,
    pipelineProgress,
    errorBanner,
    setErrorBanner,
    toastMessage,
    compiledAnthology,
    versions,
    activeVersionIndex,
    canUndo,
    canRedo,
    previousVersionForDiff,
    editableDocument,
    documentHeadings,
    activeOutputTab,
    setActiveOutputTab,
    manualMarkdown,
    setManualMarkdown,
    fontProfile,
    setFontProfile,
    isExportingDocx,
    isSavingToHistory,
    copiedOutput,
    semanticQuery,
    setSemanticQuery,
    semanticKindFilter,
    setSemanticKindFilter,
    semanticScope,
    setSemanticScope,
    isSearchingSemantic,
    semanticStatusText,
    semanticError,
    semanticResponse,
    isSearchPanelOpen,
    setIsSearchPanelOpen,
    chatEndRef,
    renderedPages,
    handleFilesAdded,
    handleConvertSingleSource,
    toggleLessonUnitState,
    resetSourceUnitFilter,
    toggleSource,
    removeUploadedSource,
    handleSendChat,
    handleCancelRunning,
    handleUndoDraft,
    handleRedoDraft,
    handleSelectVersion,
    handleStartFreshCompilation,
    handleApplyManualEdit,
    handleRenameAnthologyTitle,
    handleReorderSection,
    handleDeleteSection,
    handleRenameSection,
    handleApplyAuditUpdate,
    handleExportWord,
    handleExportMarkdown,
    handleExportPlainText,
    handleCopyOutput,
    handleSaveAnthologyToHistory,
    handleRunSemanticSearch,
    handleClearSemanticSearch,
    handleInsertSearchHitIntoPrompt,
    handleAppendSearchHitToDocument,
    handleCopySearchHit,
    handleInspectSearchHitSource,
  };
}
