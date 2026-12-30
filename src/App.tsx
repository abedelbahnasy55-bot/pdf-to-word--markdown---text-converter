import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Navbar, type StudioViewId } from './components/Navbar';
import { StudioHomeHub } from './components/StudioHomeHub';
import {
  ActiveDocumentHandoffBar,
  type ActiveWorkspaceDocument,
} from './components/ActiveDocumentHandoffBar';
import { Dropzone } from './components/Dropzone';
import { ProcessingOverlay } from './components/ProcessingOverlay';
import { HistoryList } from './components/HistoryList';
import { HistoryDrawer } from './components/HistoryDrawer';
import { TeamAccessGate } from './components/TeamAccessGate';
import { ServerJobsPanel } from './components/ServerJobsPanel';
import { BatchQueuePanel } from './components/BatchQueuePanel';
import { auth } from './lib/firebase';

const WordStylesStudio = lazy(() =>
  import('./components/WordStylesStudio').then((m) => ({ default: m.WordStylesStudio }))
);
const BookFactoryPanel = lazy(() =>
  import('./components/BookFactoryPanel').then((m) => ({ default: m.BookFactoryPanel }))
);
const StudioAnalyticsPublishPage = lazy(() =>
  import('./components/StudioAnalyticsPublishPage').then((m) => ({
    default: m.StudioAnalyticsPublishPage,
  }))
);
const OutputViewer = lazy(() =>
  import('./components/OutputViewer').then((m) => ({ default: m.OutputViewer }))
);
const SmartCompilerWorkspace = lazy(() =>
  import('./components/SmartCompilerWorkspace').then((m) => ({
    default: m.SmartCompilerWorkspace,
  }))
);
const WordNumberingStudio = lazy(() =>
  import('./components/WordNumberingStudio').then((m) => ({ default: m.WordNumberingStudio }))
);
const AdminConsolePage = lazy(() =>
  import('./components/AdminConsolePage').then((m) => ({ default: m.AdminConsolePage }))
);
import {
  listStylePresets,
  signInStudioWithGoogle,
  signOutStudioUser,
  type SavedStylePreset,
} from './utils/studioFirestoreStore';
import {
  CONVERSION_DEFAULTS,
  ConversionOptions,
  ConversionProgress,
  ConversionResult,
  ConversionResumeState,
  SavedConversion,
} from './types';
import type { ServerJobMeta } from './model/jobs';
import { fetchServerJobDetail, fetchServerJobDocxBlob } from './api/serverJobsApi';
import { convertDocumentFile } from './utils/documentConverter';
import {
  saveToHistory,
  updateHistoryItem,
  getHistory,
  deleteFromHistory,
  clearHistory,
  markHistoryDownloaded,
  setLastActiveId,
  getBatchSession,
  markBatchItemDownloadedInSession,
} from './utils/historyStorage';
import { downloadDocx, type FontProfileId } from './utils/docxExporter';
import {
  isBlueprintDefaultExact,
  loadSavedNumberingBlueprint,
} from './utils/numberingBlueprintStorage';
import {
  applyNumberingBlueprintRequest,
  base64ToDocxBlob,
  fileToBase64,
} from './api/docxNumberingApi';
import { useTheme } from './utils/theme';
import { useConnectionKeepAlive } from './utils/connectionKeepAlive';
import { useTeamAuth } from './hooks/useTeamAuth';
import { useServerJobs } from './hooks/useServerJobs';
import { useBatchQueue } from './hooks/useBatchQueue';
import { useClientGovernance } from './hooks/useClientGovernance';
import { AccessBlockedScreen } from './components/AccessBlockedScreen';
import { syncBrowserHistoryNow } from './utils/historySyncHelper';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [activeView, setActiveView] = useState<StudioViewId>('hub');
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [savedPresets, setSavedPresets] = useState<SavedStylePreset[]>([]);
  const [selectedPresetForStudio, setSelectedPresetForStudio] = useState<SavedStylePreset | null>(null);
  const [stylesInitialConversion, setStylesInitialConversion] = useState<ConversionResult | null>(null);
  const [activeWorkspaceDoc, setActiveWorkspaceDoc] = useState<ActiveWorkspaceDocument | null>(null);

  const publishActiveDoc = useCallback((doc: ActiveWorkspaceDocument | null) => {
    setActiveWorkspaceDoc(doc);
  }, []);

  const publishFromConversionResult = useCallback(
    (res: ConversionResult, source: ActiveWorkspaceDocument['source']) => {
      const name = res.fileName || `${res.title || 'document'}.docx`;
      const words = (res.markdown || res.plainText || '').trim().split(/\s+/).filter(Boolean).length;
      setActiveWorkspaceDoc({
        id: `${source}_${Date.now()}`,
        fileName: name.endsWith('.docx') ? name : name.replace(/\.[^/.]+$/, '.docx'),
        title: res.title || name,
        source,
        markdown: res.markdown || res.plainText || '',
        wordsCount: words,
        updatedAt: Date.now(),
      });
    },
    []
  );

  const {
    isAdminMode,
    authStatus,
    isCheckingAuth,
    isTeamAccessAllowed,
    refreshAuthStatus,
    handleExitAdminMode,
  } = useTeamAuth(useCallback(() => setActiveView('hub'), []));

  const { clientPolicy, isLoadingPolicy, refreshClientPolicy } = useClientGovernance({
    enabled: isTeamAccessAllowed,
  });

  const [isProcessing, setIsProcessing] = useState(false);
  const [processingFileName, setProcessingFileName] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [conversionResult, setConversionResult] = useState<ConversionResult | null>(null);
  const [progress, setProgress] = useState<ConversionProgress | null>(null);
  const [savedItems, setSavedItems] = useState<SavedConversion[]>([]);
  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState(false);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [notificationMessage, setNotificationMessage] = useState<string | null>(null);
  const notificationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [pausedConversion, setPausedConversion] = useState<{
    file: File;
    error: string;
    isRateLimit: boolean;
    resumeState?: ConversionResumeState;
    partialResult?: ConversionResult;
    options?: ConversionOptions;
  } | null>(null);

  const singleFileAbortControllerRef = useRef<AbortController | null>(null);
  const options: ConversionOptions = CONVERSION_DEFAULTS;

  useEffect(() => {
    return () => {
      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
      }
    };
  }, []);

  const notify = useCallback((msg: string, durationMs = 5000) => {
    setNotificationMessage(msg);
    if (notificationTimerRef.current) {
      clearTimeout(notificationTimerRef.current);
    }
    notificationTimerRef.current = setTimeout(() => {
      setNotificationMessage(null);
      notificationTimerRef.current = null;
    }, durationMs);
  }, []);

  const refreshHistoryList = useCallback(async () => {
    try {
      const items = await getHistory();
      setSavedItems(items);
    } catch (err) {
      console.error('Failed to refresh history', err);
    }
  }, []);

  const refreshStylePresets = useCallback(async (targetUser: User | null) => {
    try {
      const presets = await listStylePresets(targetUser);
      setSavedPresets(presets);
    } catch (err) {
      console.error('Failed to load style presets', err);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setCloudUser(u);
      void refreshStylePresets(u);
    });
    return () => unsub();
  }, [refreshStylePresets]);

  const handleStudioSignIn = useCallback(async () => {
    try {
      const user = await signInStudioWithGoogle();
      setCloudUser(user);
      await refreshStylePresets(user);
      notify(`تم تسجيل الدخول ومزامنة قوالبك سحابياً (${user.email || 'Google'}).`);
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setErrorMessage(err?.message || 'تعذر تسجيل الدخول عبر Google.');
      }
    }
  }, [notify, refreshStylePresets]);

  const handleStudioSignOut = useCallback(async () => {
    try {
      await signOutStudioUser();
      setCloudUser(null);
      await refreshStylePresets(null);
      notify('تم تسجيل الخروج من المزامنة السحابية.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'تعذر تسجيل الخروج.');
    }
  }, [notify, refreshStylePresets]);

  const handleServerJobError = useCallback((msg: string) => {
    setErrorMessage(msg);
  }, []);

  const {
    serverJobs,
    uploadingJobs,
    isUploadingToServer,
    isStreamConnected,
    hasActiveServerJobs,
    activeServerJobsCount,
    loadingServerJobId,
    setLoadingServerJobId,
    fetchServerJobs,
    submitFilesToServerBackgroundJobs,
    handlePauseServerJob,
    handleResumeServerJob,
    handleDeleteServerJob,
    handleClearFinishedServerJobs,
  } = useServerJobs({
    isTeamAccessAllowed,
    refreshHistoryList,
    notify,
    onError: handleServerJobError,
    onPolicySync: refreshClientPolicy,
  });

  const {
    batchQueue,
    setBatchQueue,
    isBatchRunning,
    isBatchFinished,
    autoRetryBatch,
    setAutoRetryBatch,
    batchEta,
    batchFilterTab,
    setBatchFilterTab,
    batchSearchQuery,
    setBatchSearchQuery,
    zipIncludeSources,
    setZipIncludeSources,
    isBatchDragOver,
    setIsBatchDragOver,
    justAddedCount,
    setJustAddedCount,
    nowTimestamp,
    addMoreFilesInputRef,
    retryFileInputRef,
    hydrateFromPersistence,
    handleAddFilesToQueue,
    handleRemoveQueueItem,
    handleStopBatch,
    handleResetBatch,
    handleDownloadCompletedSoFar,
    handleDownloadRemainingUnDownloaded,
    handleDownloadFullBatchZip,
    handleExportRemainingQueueManifest,
    handleResumeRemainingBatch,
    handleRetryBatchItem,
    handleRetryFileSelected,
    handleRetryAllFailed,
  } = useBatchQueue({
    refreshHistoryList,
    onProgressUpdate: setProgress,
    onProcessingFileName: setProcessingFileName,
    submitFilesToServerBackgroundJobs,
    notify,
    onError: setErrorMessage,
    clientPolicy,
    onConversionTelemetryUpdated: refreshClientPolicy,
  });

  // Load conversion history on initial mount & restore any active/previous session
  useEffect(() => {
    async function initStorageAndSession() {
      try {
        const items = await getHistory();
        setSavedItems(items);
        const persistedBatch = await getBatchSession();
        hydrateFromPersistence(items, persistedBatch);
      } catch (err) {
        console.error('Failed to load history or restore session', err);
      }
    }
    void initStorageAndSession();
  }, [hydrateFromPersistence]);

  // Backfill historical browser conversions (IndexedDB + batch_sessions) once per record
  useEffect(() => {
    if (!isTeamAccessAllowed) return;
    void syncBrowserHistoryNow(false);
  }, [isTeamAccessAllowed, savedItems.length]);

  // Prevent accidental page refresh when there are ongoing processes or uploaded files in queue
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isProcessing || isBatchRunning) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isProcessing, isBatchRunning]);

  useConnectionKeepAlive({
    enabled: isTeamAccessAllowed,
    onWakeSync: async () => {
      await refreshAuthStatus();
      await refreshClientPolicy();
      await fetchServerJobs();
    },
    onAuthRequired: () => {
      void refreshAuthStatus();
    },
  });

  const handleCancelSingleProcessing = () => {
    if (singleFileAbortControllerRef.current) {
      singleFileAbortControllerRef.current.abort();
      singleFileAbortControllerRef.current = null;
    }
    setPausedConversion(null);
    setIsProcessing(false);
    setProgress(null);
    setErrorMessage(null);
    setActiveView('convert');
  };

  const handleResumePausedConversion = () => {
    if (!pausedConversion) return;
    const file = pausedConversion.file;
    const isDocx =
      file.name.toLowerCase().endsWith('.docx') ||
      file.type.includes('word') ||
      file.type.includes('officedocument');
    if (isDocx) {
      void handleDocxSelect(file);
    } else {
      void handleFileSelect(file, pausedConversion.resumeState, pausedConversion.options);
    }
  };

  const handleViewPartialResult = () => {
    if (!pausedConversion?.partialResult) return;
    setConversionResult(pausedConversion.partialResult);
    setIsProcessing(false);
    setProgress(null);
    setPausedConversion(null);
    setActiveView('viewer');
  };

  const handleFileSelect = async (
    file: File,
    resumeState?: ConversionResumeState,
    customOptions?: ConversionOptions
  ) => {
    setErrorMessage(null);
    setPausedConversion(null);
    setIsProcessing(true);
    setProcessingFileName(file.name);
    const activeOpts = customOptions || options;

    singleFileAbortControllerRef.current = new AbortController();

    try {
      const result = await convertDocumentFile(
        file,
        activeOpts,
        (prog) => {
          setProgress(prog);
        },
        singleFileAbortControllerRef.current.signal,
        resumeState
      );

      setConversionResult(result);
      publishFromConversionResult(result, 'converter');
      setActiveView('viewer');
      setIsProcessing(false);
      setProgress(null);
      setPausedConversion(null);

      const saved = await saveToHistory(
        result,
        file.name,
        file.size,
        result.totalPages || 1
      );
      setActiveSavedId(saved.id);
      await refreshHistoryList();
    } catch (err: any) {
      if (err?.name === 'AbortError' || singleFileAbortControllerRef.current?.signal.aborted) {
        console.log('Single file conversion was cancelled by user');
        setIsProcessing(false);
        setProgress(null);
        setPausedConversion(null);
      } else {
        console.error('Conversion paused or failed:', err);
        const isRateLimit = Boolean(
          err?.isRateLimit ||
          err?.message?.includes('Rate limit') ||
          err?.message?.includes('الحد المؤقت')
        );

        let partialRes: ConversionResult | undefined = undefined;
        if (err?.partialMarkdown && err.partialMarkdown.trim()) {
          const isAr = (err.partialMarkdown.match(/[\u0600-\u06FF]/g) || []).length > 20;
          partialRes = {
            title: err.resumeState?.docTitle || file.name.replace(/\.[^/.]+$/, ''),
            detectedLanguage: isAr ? 'العربية' : 'English',
            textDirection: isAr ? 'rtl' : 'ltr',
            hasArabicText: isAr,
            hasMathOrScience: false,
            hasTables: true,
            hasHandwriting: false,
            markdown: err.partialMarkdown,
            plainText: err.partialPlainText || err.partialMarkdown,
            fileName: file.name,
            fileSize: file.size,
            totalPages: err.totalPages || 1,
            totalChunksProcessed: err.lastChunkIndex || 1,
            conversionDurationMs: 0,
            isAutoAudited: false,
          };
        }

        const pausedInfo = {
          file,
          error:
            err.message ||
            (isRateLimit
              ? 'تم الوصول إلى الحد المؤقت للطلبات (Rate limit). يرجى الانتظار ثوانٍ قليلة...'
              : 'حدث توقف مؤقت أثناء المعالجة.'),
          isRateLimit,
          resumeState: err.resumeState,
          partialResult: partialRes,
          options: activeOpts,
        };

        setPausedConversion(pausedInfo);
        if (!isRateLimit) {
          setErrorMessage(err.message || 'حدث خطأ أثناء فحص ومعالجة المستند');
        }
        setProgress((prev) => ({
          currentChunk: err.lastChunkIndex !== undefined ? err.lastChunkIndex + 1 : prev?.currentChunk || 1,
          totalChunks: err.totalChunks || prev?.totalChunks || 1,
          startPage: err.startPage || prev?.startPage || 1,
          endPage: err.endPage || prev?.endPage || 1,
          totalPages: err.totalPages || prev?.totalPages || 1,
          percentage: err.percentage !== undefined ? err.percentage : prev?.percentage || 50,
          phase: 'converting',
          hasPausedError: true,
          pausedErrorMessage: pausedInfo.error,
          processedChunksCount: err.lastChunkIndex !== undefined ? err.lastChunkIndex : prev?.processedChunksCount || 0,
          partialMarkdown: err.partialMarkdown || prev?.partialMarkdown,
        }));
      }
    }
  };

  const handleStartConversion = (files: File[], customOptions?: ConversionOptions) => {
    setErrorMessage(null);
    if (!files || files.length === 0) return;
    handleAddFilesToQueue(files, customOptions);
  };

  const handleOpenServerJobResult = async (job: ServerJobMeta) => {
    setLoadingServerJobId(job.id);
    setErrorMessage(null);
    try {
      const { ok, data } = await fetchServerJobDetail(job.id);
      if (!ok || !data?.success) {
        throw new Error(data?.error || 'تعذر تحميل نتيجة المهمة من الخادم.');
      }

      if (data.result) {
        setConversionResult(data.result);
        publishFromConversionResult(data.result, 'converter');
        const matchingSaved = savedItems.find((s) => s.fileName === job.fileName);
        setActiveSavedId(matchingSaved?.id || null);
        setActiveView('viewer');
      } else if (data.partialMarkdown && String(data.partialMarkdown).trim()) {
        const isAr = (String(data.partialMarkdown).match(/[\u0600-\u06FF]/g) || []).length > 20;
        const partialRes: ConversionResult = {
          title: job.title || job.fileName.replace(/\.[^/.]+$/, ''),
          detectedLanguage: isAr ? 'العربية' : 'English',
          textDirection: isAr ? 'rtl' : 'ltr',
          hasArabicText: isAr,
          hasTables: true,
          hasMathOrScience: false,
          hasHandwriting: false,
          markdown: data.partialMarkdown,
          plainText: String(data.partialMarkdown).replace(/---PAGE_BREAK---/g, '\n'),
          fileName: job.fileName,
          fileSize: job.fileSize,
          totalPages: job.totalPages || 1,
          totalChunksProcessed: job.completedPages || 1,
          conversionDurationMs: 0,
          isAutoAudited: false,
        };
        setConversionResult(partialRes);
        setActiveSavedId(null);
        setActiveView('viewer');
      } else {
        setErrorMessage('لا تتوفر صفحات منجزة للمعاينة في هذه المهمة بعد.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'تعذر فتح نتيجة المهمة.');
    } finally {
      setLoadingServerJobId(null);
    }
  };

  const handleDownloadServerJobDocx = async (
    job: ServerJobMeta,
    fontProfile: FontProfileId = 'bilingual_publication'
  ) => {
    setLoadingServerJobId(job.id);
    setErrorMessage(null);
    try {
      let blob = await fetchServerJobDocxBlob(job.id, fontProfile);
      const baseName = (job.title || job.fileName).replace(/\.[^/.]+$/, '').replace(/[\\/:*?"<>|]/g, '_');
      const finalFileName = `${baseName}.docx`;

      // Honor user's saved pre-conversion numbering rules automatically if configured
      const savedBp = loadSavedNumberingBlueprint();
      if (!isBlueprintDefaultExact(savedBp)) {
        const docxBase64 = await fileToBase64(blob);
        const applied = await applyNumberingBlueprintRequest({
          fileBase64: docxBase64,
          fileName: finalFileName,
          blueprint: savedBp,
          fontProfile,
        });
        blob = base64ToDocxBlob(applied.docxBase64);
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = finalFileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      notify(`تم تنزيل مستند Word "${finalFileName}" بنجاح.`, 4000);
    } catch (err: any) {
      setErrorMessage(err?.message || 'تعذر تنزيل ملف Word من الخادم.');
    } finally {
      setLoadingServerJobId(null);
    }
  };

  const handleDownloadSingleDocx = async (res: ConversionResult, fileName: string, itemId?: string) => {
    if (clientPolicy?.featureFlags?.allowDocxExport === false) {
      setErrorMessage('تم تعطيل ميزة تصدير ملفات Word (.docx) مؤقتاً من قِبل المشرف.');
      return;
    }
    try {
      const isRtl = res.textDirection === 'rtl' || Boolean(res.hasArabicText);
      const baseName = fileName.replace(/\.[^/.]+$/, '');
      const savedBp = loadSavedNumberingBlueprint();
      await downloadDocx(
        {
          title: res.title || baseName,
          markdown: res.markdown || res.plainText || '',
          isRtl,
          numberingMode: savedBp.presetId === 'strip_all' ? 'strip_all' : 'preserve_source',
          numberingBlueprint: !isBlueprintDefaultExact(savedBp) ? savedBp : undefined,
        },
        `${baseName}.docx`
      );

      if (itemId) {
        setBatchQueue((prev) =>
          prev ? prev.map((it) => (it.id === itemId ? { ...it, isDownloaded: true } : it)) : null
        );
        void markBatchItemDownloadedInSession(itemId);
        void markHistoryDownloaded(itemId);
      }
      notify(`تم تنزيل مستند "${baseName}.docx" بنجاح!`, 4000);
    } catch (err: any) {
      console.error('Download single docx error:', err);
      setErrorMessage(`تعذر إنشاء ملف Word (.docx): ${err?.message || 'خطأ أثناء تجهيز الملف'}`);
    }
  };

  const handleViewBatchItemResult = (res: ConversionResult) => {
    setConversionResult(res);
    publishFromConversionResult(res, 'converter');
    setActiveView('viewer');
  };

  const handleDocxSelect = async (file: File) => {
    return handleFileSelect(file);
  };

  const handleSelectSavedItem = (item: SavedConversion) => {
    setErrorMessage(null);
    setProcessingFileName(item.fileName);
    setConversionResult(item.result);
    publishFromConversionResult(item.result, 'converter');
    setActiveSavedId(item.id);
    setLastActiveId(item.id);
    setActiveView('viewer');
  };

  const handleDeleteSavedItem = async (id: string) => {
    await deleteFromHistory(id);
    if (activeSavedId === id) {
      setActiveSavedId(null);
    }
    await refreshHistoryList();
  };

  const handleClearAllHistory = async () => {
    await clearHistory();
    setActiveSavedId(null);
    await refreshHistoryList();
  };

  const handleMarkDownloaded = async (id: string) => {
    await markHistoryDownloaded(id);
    await refreshHistoryList();
  };

  const handleDownloadSuccess = async () => {
    if (activeSavedId) {
      await markHistoryDownloaded(activeSavedId);
      await refreshHistoryList();
    }
  };

  const handleResetToNew = () => {
    setConversionResult(null);
    setErrorMessage(null);
    setProcessingFileName('');
    setProgress(null);
    setActiveSavedId(null);
    setLastActiveId(null);
    setActiveView('convert');
  };

  if (isCheckingAuth) {
    return (
      <div
        dir="rtl"
        className="min-h-screen bg-[#F6F4EF] dark:bg-[#111110] text-[#5E584F] dark:text-[#A19A8F] flex items-center justify-center text-sm font-medium"
      >
        جاري تهيئة مساحة العمل...
      </div>
    );
  }

  if (authStatus?.lockEnabled && !authStatus.authenticated) {
    return (
      <TeamAccessGate
        theme={theme}
        onToggleTheme={toggleTheme}
        onAuthenticated={async () => {
          await refreshAuthStatus();
          await refreshClientPolicy();
          await fetchServerJobs();
        }}
      />
    );
  }

  if (!isAdminMode && clientPolicy && !clientPolicy.siteEnabled) {
    return (
      <AccessBlockedScreen
        message={clientPolicy.siteBlockMessage || clientPolicy.blockMessage}
        clientId={clientPolicy.clientId}
        theme={theme}
        onToggleTheme={toggleTheme}
        isChecking={isLoadingPolicy}
        onRetryCheck={() => void refreshClientPolicy()}
      />
    );
  }

  const allowSmartCompiler = clientPolicy?.featureFlags?.allowSmartCompiler !== false;
  const conversionsBlockedMessage =
    clientPolicy && !clientPolicy.conversionsEnabled
      ? clientPolicy.conversionBlockMessage ||
        clientPolicy.blockMessage ||
        'تم إيقاف عمليات التحويل مؤقتاً من قِبل المشرف.'
      : null;

  return (
    <div className="min-h-screen bg-[#F6F4EF] dark:bg-[#111110] text-[#171614] dark:text-[#F2EFE9] flex flex-col font-sans transition-colors">
      <Navbar
        activeView={activeView}
        hasResult={activeView === 'viewer'}
        onNavigate={(view) => {
          setErrorMessage(null);
          if (view === 'styles') {
            setStylesInitialConversion(null);
          }
          setActiveView(view);
        }}
        onReset={handleResetToNew}
        savedCount={savedItems.length}
        onOpenHistory={() => setIsHistoryDrawerOpen(true)}
        batchCount={batchQueue?.length || 0}
        allowSmartCompiler={allowSmartCompiler}
        theme={theme}
        onToggleTheme={toggleTheme}
        activeServerJobsCount={activeServerJobsCount}
        isAdminMode={isAdminMode}
        onExitAdmin={handleExitAdminMode}
        userEmail={cloudUser?.email || null}
        onSignInGoogle={() => void handleStudioSignIn()}
        onSignOutGoogle={() => void handleStudioSignOut()}
      />

      {!isAdminMode && !isProcessing && activeWorkspaceDoc && activeView !== 'hub' && (
        <ActiveDocumentHandoffBar
          doc={activeWorkspaceDoc}
          activeView={activeView}
          allowSmartCompiler={allowSmartCompiler}
          onHandoff={(target) => {
            setErrorMessage(null);
            if (target === 'viewer' && activeWorkspaceDoc.markdown && !conversionResult) {
              setConversionResult({
                title: activeWorkspaceDoc.title,
                detectedLanguage: 'العربية',
                textDirection: 'rtl',
                hasArabicText: true,
                hasMathOrScience: false,
                hasTables: true,
                hasHandwriting: false,
                markdown: activeWorkspaceDoc.markdown,
                plainText: activeWorkspaceDoc.markdown,
                fileName: activeWorkspaceDoc.fileName,
                totalPages: 1,
                totalChunksProcessed: 1,
                conversionDurationMs: 0,
                isAutoAudited: false,
              });
            }
            setActiveView(target);
          }}
          onClear={() => setActiveWorkspaceDoc(null)}
        />
      )}

      <main
        className={
          !isAdminMode && activeView === 'compiler'
            ? 'flex-1 w-full pb-20 md:pb-8'
            : !isAdminMode && (activeView === 'styles' || activeView === 'factory' || activeView === 'analytics' || activeView === 'hub')
            ? 'flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 md:pb-10'
            : 'flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 md:pb-10 flex flex-col justify-center'
        }
      >
        {/* Global Admin Announcement Banner */}
        {!isAdminMode &&
          clientPolicy?.announcementBanner?.enabled &&
          clientPolicy.announcementBanner.text.trim() && (
            <div
              dir="rtl"
              className={`max-w-3xl mx-auto w-full mb-5 p-3.5 rounded-lg border flex items-start gap-2.5 ${
                clientPolicy.announcementBanner.tone === 'danger'
                  ? 'bg-[#FAEEEB] dark:bg-[#2B1714] border-[#E5B8AE] dark:border-[#5C2921] text-[#9F2B1D] dark:text-[#E68A7C]'
                  : clientPolicy.announcementBanner.tone === 'warning'
                  ? 'bg-[#F7F1E3] dark:bg-[#2A2315] border-[#DFC99B] dark:border-[#5C4A22] text-[#7A541C] dark:text-[#E8C98A]'
                  : 'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/12 border-[#1B4D3E]/25 dark:border-[#56A88B]/30 text-[#1B4D3E] dark:text-[#56A88B]'
              }`}
            >
              {clientPolicy.announcementBanner.tone === 'danger' ? (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
              ) : clientPolicy.announcementBanner.tone === 'warning' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
              ) : (
                <Info className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
              )}
              <p className="text-xs sm:text-sm font-semibold leading-relaxed whitespace-pre-wrap">
                {clientPolicy.announcementBanner.text}
              </p>
            </div>
          )}

        {/* Notification message */}
        {notificationMessage && (
          <div className="max-w-2xl mx-auto w-full mb-6 p-3.5 rounded-lg bg-[#1B4D3E]/10 dark:bg-[#56A88B]/12 border border-[#1B4D3E]/30 dark:border-[#56A88B]/35 text-[#171614] dark:text-[#F2EFE9] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1B4D3E] dark:text-[#56A88B]" strokeWidth={1.5} />
              <p className="font-semibold text-xs sm:text-sm">{notificationMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => setNotificationMessage(null)}
              className="text-[#5E584F] dark:text-[#A19A8F] hover:text-[#171614] dark:hover:text-[#F2EFE9] p-1 cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        )}

        {/* Error message */}
        {errorMessage && (
          <div className="max-w-2xl mx-auto w-full mb-6 p-4 rounded-lg bg-[#FAEEEB] dark:bg-[#2B1714] border border-[#E5B8AE] dark:border-[#5C2921] text-[#9F2B1D] dark:text-[#E68A7C] flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" strokeWidth={1.5} />
              <div className="space-y-1">
                <p className="font-bold text-sm">تعذر إتمام العملية</p>
                <p className="text-xs opacity-90 leading-relaxed">{errorMessage}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="hover:underline text-xs font-bold cursor-pointer shrink-0"
            >
              إغلاق
            </button>
          </div>
        )}

        <Suspense
          fallback={
            <div
              dir="rtl"
              className="py-16 text-center text-xs sm:text-sm font-medium text-[#5E584F] dark:text-[#A19A8F]"
            >
              جاري تحميل الاستوديو...
            </div>
          }
        >
        {/* Dedicated Supervisor / Admin Link View (?admin=1 or #admin) */}
        {isAdminMode && (
          <AdminConsolePage
            authStatus={authStatus}
            onAuthStatusUpdated={refreshAuthStatus}
            onExitAdmin={handleExitAdminMode}
          />
        )}

        {/* State 1: Single file Processing Loader */}
        {!isAdminMode && isProcessing && (
          <ProcessingOverlay
            fileName={processingFileName}
            progress={progress}
            onCancel={handleCancelSingleProcessing}
            isPausedError={Boolean(pausedConversion)}
            pausedErrorMessage={pausedConversion?.error}
            onRetryResume={pausedConversion ? handleResumePausedConversion : undefined}
            onViewPartialResult={pausedConversion?.partialResult ? handleViewPartialResult : undefined}
            onAddFiles={handleAddFilesToQueue}
            queueItems={
              batchQueue?.map((item) => ({
                id: item.id,
                name: item.name,
                size: item.size,
                status: item.status,
                progress: item.progress,
              })) || undefined
            }
          />
        )}

        {/* State 0: Task-First Studio Home Hub */}
        {!isAdminMode && !isProcessing && activeView === 'hub' && (
          <StudioHomeHub
            savedItems={savedItems}
            serverJobs={serverJobs}
            savedPresets={savedPresets}
            allowSmartCompiler={allowSmartCompiler}
            isSignedIn={Boolean(cloudUser)}
            userDisplayName={cloudUser?.displayName || cloudUser?.email}
            onNavigate={(dest) => {
              if (dest === 'styles') {
                setStylesInitialConversion(null);
              }
              setActiveView(dest);
            }}
            onQuickOpenSavedForViewer={handleSelectSavedItem}
            onQuickOpenSavedForStyles={(item) => {
              setConversionResult(item.result);
              setStylesInitialConversion(item.result);
              publishFromConversionResult(item.result, 'converter');
              setActiveSavedId(item.id);
              setActiveView('styles');
            }}
            onQuickSelectPreset={(preset) => {
              setSelectedPresetForStudio(preset);
              setStylesInitialConversion(null);
              setActiveView('styles');
            }}
            onSignInGoogle={() => void handleStudioSignIn()}
          />
        )}

        {/* State 1.5: Word & InDesign Designer Styles Studio */}
        {!isAdminMode && !isProcessing && activeView === 'styles' && (
          <WordStylesStudio
            savedItems={savedItems}
            initialConversion={stylesInitialConversion}
            initialPreset={selectedPresetForStudio}
            savedPresets={savedPresets}
            cloudUser={cloudUser}
            activeWorkspaceDoc={activeWorkspaceDoc}
            onActiveDocChange={publishActiveDoc}
            onPresetsChanged={() => refreshStylePresets(cloudUser)}
            onClearInitialConversion={() => setStylesInitialConversion(null)}
            onNotify={notify}
          />
        )}

        {/* State 1.55: One-Click Book Factory & Persistent Book Projects */}
        {!isAdminMode && !isProcessing && activeView === 'factory' && (
          <BookFactoryPanel
            cloudUser={cloudUser}
            savedPresets={savedPresets}
            activeWorkspaceDoc={activeWorkspaceDoc}
            onNotify={notify}
          />
        )}

        {/* State 1.6: Real Studio Analytics & Pre-Publish QA Center */}
        {!isAdminMode && !isProcessing && activeView === 'analytics' && (
          <StudioAnalyticsPublishPage
            cloudUser={cloudUser}
            activeWorkspaceDoc={activeWorkspaceDoc}
            onActiveDocChange={publishActiveDoc}
            onSignInGoogle={() => void handleStudioSignIn()}
            onOpenStylesStudio={() => setActiveView('styles')}
            onNotify={notify}
          />
        )}

        {/* State 1.75: Editorial Compilation Studio & Semantic Search */}
        {!isAdminMode && !isProcessing && activeView === 'compiler' && allowSmartCompiler && (
          <SmartCompilerWorkspace
            batchQueue={batchQueue}
            savedItems={savedItems}
            savedPresets={savedPresets}
            onActiveDocChange={publishActiveDoc}
            onNotify={notify}
            onSaveConvertedFile={async (res, file) => {
              await saveToHistory(res, file.name, file.size, res.totalPages || 1);
              await refreshHistoryList();
            }}
            onSaveCompiledResult={async (res) => {
              const saved = await saveToHistory(
                res,
                res.fileName || `${res.title}.docx`,
                res.fileSize || 2048,
                res.totalPages || 1
              );
              setActiveSavedId(saved.id);
              publishFromConversionResult(res, 'compiler');
              await refreshHistoryList();
            }}
            onOpenInFullViewer={(res) => {
              setConversionResult(res);
              publishFromConversionResult(res, 'compiler');
              setActiveView('viewer');
            }}
          />
        )}

        {/* State 1.8: Word (.docx) Numbering Stripper & PDF Exact Synchronizer Studio */}
        {!isAdminMode && !isProcessing && activeView === 'numbering' && (
          <WordNumberingStudio
            savedItems={savedItems}
            initialConversion={conversionResult}
            activeWorkspaceDoc={activeWorkspaceDoc}
            savedPresets={savedPresets}
            onActiveDocChange={publishActiveDoc}
            onNotify={notify}
          />
        )}

        {/* State 2: Conversion Results */}
        {!isAdminMode && !isProcessing && activeView === 'viewer' && conversionResult && (
          <OutputViewer
            result={conversionResult}
            savedPresets={savedPresets}
            onUpdateResult={(updated) => {
              setConversionResult(updated);
              publishFromConversionResult(updated, 'converter');
              void (async () => {
                if (activeSavedId) {
                  await updateHistoryItem(activeSavedId, updated);
                  await refreshHistoryList();
                } else {
                  const saved = await saveToHistory(
                    updated,
                    updated.fileName || `${updated.title || 'document'}.pdf`,
                    updated.fileSize,
                    updated.totalPages || 1
                  );
                  setActiveSavedId(saved.id);
                  await refreshHistoryList();
                }
              })();
            }}
            onDownloadSuccess={handleDownloadSuccess}
            onBackToBatch={() => setActiveView('convert')}
            onOpenNumberingStudio={() => setActiveView('numbering')}
            onOpenStylesStudio={() => {
              setStylesInitialConversion(conversionResult);
              publishFromConversionResult(conversionResult, 'converter');
              setActiveView('styles');
            }}
            batchCount={
              (batchQueue?.filter((b) => b.status === 'done').length || 0) +
              serverJobs.filter((j) => j.status === 'completed').length
            }
          />
        )}
        </Suspense>

        {/* State 3: PDF & Image Conversion Workspace */}
        {!isAdminMode && !isProcessing && activeView === 'convert' && (
          <div className="space-y-6">
            <div className="text-center space-y-2 max-w-xl mx-auto">
              <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#171614] dark:text-[#F2EFE9] tracking-tight">
                تحويل وتفريغ المستندات إلى Word
              </h1>
              <p className="text-xs sm:text-sm text-[#5E584F] dark:text-[#A19A8F] leading-relaxed">
                استخراج عالي الدقة لملفات PDF والصور إلى مستندات Word منسقة — يستمر في الخلفية على الخادم دون انقطاع
              </p>
            </div>

            <ServerJobsPanel
              serverJobs={serverJobs}
              uploadingJobs={uploadingJobs}
              hasActiveServerJobs={hasActiveServerJobs}
              isStreamConnected={isStreamConnected}
              loadingServerJobId={loadingServerJobId}
              onRefresh={() => void fetchServerJobs()}
              onClearFinished={() => void handleClearFinishedServerJobs()}
              onDownloadDocx={(job, fontProfile) => void handleDownloadServerJobDocx(job, fontProfile)}
              onOpenResult={(job) => void handleOpenServerJobResult(job)}
              onPause={(jobId) => void handlePauseServerJob(jobId)}
              onResume={(jobId) => void handleResumeServerJob(jobId)}
              onDelete={(jobId) => void handleDeleteServerJob(jobId)}
            />

            {batchQueue && batchQueue.length > 0 ? (
              <BatchQueuePanel
                batchQueue={batchQueue}
                isBatchRunning={isBatchRunning}
                isBatchFinished={isBatchFinished}
                autoRetryBatch={autoRetryBatch}
                onChangeAutoRetry={setAutoRetryBatch}
                batchEta={batchEta}
                batchFilterTab={batchFilterTab}
                onChangeFilterTab={setBatchFilterTab}
                batchSearchQuery={batchSearchQuery}
                onChangeSearchQuery={setBatchSearchQuery}
                zipIncludeSources={zipIncludeSources}
                onChangeZipIncludeSources={setZipIncludeSources}
                isBatchDragOver={isBatchDragOver}
                onChangeBatchDragOver={setIsBatchDragOver}
                justAddedCount={justAddedCount}
                onDismissJustAdded={() => setJustAddedCount(null)}
                nowTimestamp={nowTimestamp}
                addMoreFilesInputRef={addMoreFilesInputRef}
                onAddFiles={(files) => handleAddFilesToQueue(files)}
                onStopBatch={handleStopBatch}
                onResetBatch={handleResetBatch}
                onDownloadCompletedSoFar={() => void handleDownloadCompletedSoFar()}
                onDownloadRemainingUnDownloaded={() => void handleDownloadRemainingUnDownloaded()}
                onDownloadFullBatchZip={() => void handleDownloadFullBatchZip()}
                onExportRemainingManifest={handleExportRemainingQueueManifest}
                onResumeRemainingBatch={handleResumeRemainingBatch}
                onRetryAllFailed={() => void handleRetryAllFailed()}
                onRemoveQueueItem={handleRemoveQueueItem}
                onDownloadSingleDocx={(res, name, id) => void handleDownloadSingleDocx(res, name, id)}
                onViewBatchItemResult={handleViewBatchItemResult}
                onRetryBatchItem={(itemId) => void handleRetryBatchItem(itemId)}
              />
            ) : (
              <Dropzone
                onStartConversion={handleStartConversion}
                isProcessing={isProcessing}
                isUploadingToServer={isUploadingToServer}
                conversionsBlockedMessage={conversionsBlockedMessage}
                maxFileSizeMb={clientPolicy?.globalLimits?.maxFileSizeMb}
                onOpenNumberingStudio={() => setActiveView('numbering')}
              />
            )}

            <HistoryList
              items={savedItems}
              onSelect={handleSelectSavedItem}
              onDelete={handleDeleteSavedItem}
              onClearAll={handleClearAllHistory}
              onMarkDownloaded={handleMarkDownloaded}
            />
          </div>
        )}
      </main>

      <HistoryDrawer
        isOpen={isHistoryDrawerOpen}
        onClose={() => setIsHistoryDrawerOpen(false)}
        items={savedItems}
        onSelect={handleSelectSavedItem}
        onDelete={handleDeleteSavedItem}
        onClearAll={handleClearAllHistory}
        onMarkDownloaded={handleMarkDownloaded}
      />

      <input
        type="file"
        ref={retryFileInputRef}
        onChange={handleRetryFileSelected}
        accept=".pdf,.docx,.doc,image/*"
        className="hidden"
      />
    </div>
  );
}
