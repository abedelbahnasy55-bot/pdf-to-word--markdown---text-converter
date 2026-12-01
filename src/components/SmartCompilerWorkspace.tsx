import React from 'react';
import {
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  PanelRightClose,
  PanelRightOpen,
  Search,
  Maximize2,
  Columns3,
  X,
} from 'lucide-react';
import type { ConversionResult, SavedConversion } from '../types';
import type { BatchQueueLightItem } from '../model/compiler';
import { useSmartCompiler } from '../hooks/useSmartCompiler';
import { SemanticSearchBar } from './compiler/SemanticSearchBar';
import { SourcesSidebar } from './compiler/SourcesSidebar';
import { CompilerChatPane } from './compiler/CompilerChatPane';
import { CompilerArtifactCanvas } from './compiler/CompilerArtifactCanvas';
import { EditorialMarkdownRenderer } from './EditorialMarkdownRenderer';

interface SmartCompilerWorkspaceProps {
  batchQueue: BatchQueueLightItem[] | null;
  savedItems: SavedConversion[];
  onSaveConvertedFile?: (res: ConversionResult, file: File) => Promise<void>;
  onSaveCompiledResult: (res: ConversionResult) => Promise<void>;
  onOpenInFullViewer: (res: ConversionResult) => void;
}

export const SmartCompilerWorkspace: React.FC<SmartCompilerWorkspaceProps> = ({
  batchQueue,
  savedItems,
  onSaveConvertedFile,
  onSaveCompiledResult,
  onOpenInFullViewer,
}) => {
  const compiler = useSmartCompiler({
    batchQueue,
    savedItems,
    onSaveConvertedFile,
    onSaveCompiledResult,
  });

  const activeVersion = compiler.versions[compiler.activeVersionIndex];

  return (
    <div
      dir="rtl"
      className="max-w-[1720px] mx-auto px-3 sm:px-5 py-3 flex flex-col gap-2.5 lg:h-[calc(100dvh-3.75rem)]"
    >
      {/* Unified Razor-Clean Studio Command Bar */}
      <header className="bg-white dark:bg-[#111520] border border-slate-200 dark:border-[#1E2433] rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => compiler.setIsSourcesDrawerOpen((prev) => !prev)}
            className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-600 dark:text-slate-300 cursor-pointer transition-colors shrink-0"
            title={compiler.isSourcesDrawerOpen ? 'طي قائمة المصادر' : 'إظهار قائمة المصادر'}
            aria-label={compiler.isSourcesDrawerOpen ? 'طي قائمة المصادر' : 'إظهار قائمة المصادر'}
          >
            {compiler.isSourcesDrawerOpen ? (
              <PanelRightClose className="w-4 h-4" />
            ) : (
              <PanelRightOpen className="w-4 h-4" />
            )}
          </button>

          <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
            استوديو التجميع والتحرير
          </h1>

          <span className="hidden sm:inline text-slate-300 dark:text-slate-600">|</span>

          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>
              المصادر{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {compiler.selectedSources.length}/{compiler.availableSources.length}
              </strong>
            </span>
            {compiler.selectedCorpusStats.totalPages > 0 && (
              <>
                <span>·</span>
                <span>{compiler.selectedCorpusStats.totalPages.toLocaleString('en-US')} صفحة</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Cmd+K Semantic Search Trigger */}
          <button
            type="button"
            onClick={() => compiler.setIsSearchPanelOpen((v) => !v)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
              compiler.isSearchPanelOpen
                ? 'border-blue-500/70 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-[#262E40] bg-[#FBFBF9] dark:bg-[#0B0D12] hover:bg-slate-100/70 dark:hover:bg-[#191F2E] text-slate-600 dark:text-slate-300'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>بحث دلالي</span>
            <kbd
              dir="ltr"
              className="hidden md:inline-block px-1.5 py-0.5 text-[10px] font-mono rounded bg-white dark:bg-[#151B28] border border-slate-200 dark:border-[#2A3142] text-slate-500 dark:text-slate-400"
            >
              Ctrl+K
            </kbd>
          </button>

          {compiler.compiledAnthology && (
            <>
              <button
                type="button"
                onClick={() =>
                  compiler.setCanvasMode((m) => (m === 'split' ? 'focus' : 'split'))
                }
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer transition-colors whitespace-nowrap"
              >
                {compiler.canvasMode === 'focus' ? (
                  <>
                    <Columns3 className="w-3.5 h-3.5" />
                    <span>عرض مقسّم</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>وضع التركيز</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={compiler.handleStartFreshCompilation}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>تجميعة جديدة</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Collapsible Semantic Search Spotlight */}
      <SemanticSearchBar
        semanticQuery={compiler.semanticQuery}
        onChangeQuery={compiler.setSemanticQuery}
        semanticKindFilter={compiler.semanticKindFilter}
        onChangeKindFilter={compiler.setSemanticKindFilter}
        semanticScope={compiler.semanticScope}
        onChangeScope={compiler.setSemanticScope}
        totalAvailableCount={compiler.availableSources.length}
        selectedCount={compiler.selectedSources.length}
        hasCompiledAnthology={Boolean(compiler.compiledAnthology)}
        isSearching={compiler.isSearchingSemantic}
        semanticStatusText={compiler.semanticStatusText}
        semanticError={compiler.semanticError}
        semanticResponse={compiler.semanticResponse}
        isSearchPanelOpen={compiler.isSearchPanelOpen}
        onCloseSearchPanel={() => compiler.setIsSearchPanelOpen(false)}
        onSubmitSearch={(e) => void compiler.handleRunSemanticSearch(e)}
        onClearSearch={compiler.handleClearSemanticSearch}
        onInsertHitIntoPrompt={compiler.handleInsertSearchHitIntoPrompt}
        onAppendHitToDocument={compiler.handleAppendSearchHitToDocument}
        onCopyHit={(hit) => void compiler.handleCopySearchHit(hit)}
        onInspectHitSource={compiler.handleInspectSearchHitSource}
      />

      {/* Feedback Banners */}
      {compiler.errorBanner && (
        <div
          role="alert"
          className="bg-red-50/90 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl px-4 py-2 flex items-center justify-between gap-3 text-xs text-red-800 dark:text-red-300 shrink-0"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{compiler.errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => compiler.setErrorBanner(null)}
            className="font-semibold hover:underline cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      )}

      {compiler.toastMessage && (
        <div className="bg-emerald-50/90 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl px-4 py-2 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300 font-medium shrink-0">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{compiler.toastMessage}</span>
        </div>
      )}

      {/* Mobile Pane Switcher (< lg) */}
      <div className="lg:hidden grid grid-cols-3 gap-1 bg-slate-200/70 dark:bg-[#151A26] p-1 rounded-xl shrink-0 text-xs">
        <button
          type="button"
          onClick={() => compiler.setMobilePane('sources')}
          className={`py-2 px-2 rounded-lg font-semibold transition-colors cursor-pointer tabular-nums ${
            compiler.mobilePane === 'sources'
              ? 'bg-white dark:bg-[#111520] text-slate-900 dark:text-slate-100 shadow-2xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          المصادر ({compiler.selectedSources.length})
        </button>
        <button
          type="button"
          onClick={() => compiler.setMobilePane('chat')}
          className={`py-2 px-2 rounded-lg font-semibold transition-colors cursor-pointer ${
            compiler.mobilePane === 'chat'
              ? 'bg-white dark:bg-[#111520] text-slate-900 dark:text-slate-100 shadow-2xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          الأوامر والمحادثة
        </button>
        <button
          type="button"
          onClick={() => compiler.setMobilePane('canvas')}
          className={`py-2 px-2 rounded-lg font-semibold transition-colors cursor-pointer ${
            compiler.mobilePane === 'canvas'
              ? 'bg-white dark:bg-[#111520] text-slate-900 dark:text-slate-100 shadow-2xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          المستند المجمّع
        </button>
      </div>

      {/* Unified Single-Elevation Hairline Studio Shell */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-[540px] rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#111520] overflow-hidden">
        <SourcesSidebar
          mobilePane={compiler.mobilePane}
          isSourcesDrawerOpen={compiler.isSourcesDrawerOpen}
          availableSources={compiler.availableSources}
          filteredSources={compiler.filteredSources}
          selectedSourceIds={compiler.selectedSourceIds}
          onSelectAll={() =>
            compiler.setSelectedSourceIds(compiler.availableSources.map((s) => s.id))
          }
          onClearSelection={() => compiler.setSelectedSourceIds([])}
          isDragOver={compiler.isDragOver}
          onChangeDragOver={compiler.setIsDragOver}
          fileInputRef={compiler.fileInputRef}
          onFilesAdded={compiler.handleFilesAdded}
          sourceSearch={compiler.sourceSearch}
          onChangeSourceSearch={compiler.setSourceSearch}
          expandedSourceOutlineId={compiler.expandedSourceOutlineId}
          onToggleExpandOutline={(id) =>
            compiler.setExpandedSourceOutlineId((prev) => (prev === id ? null : id))
          }
          convertingSourceIds={compiler.convertingSourceIds}
          onConvertSingleSource={(id) => void compiler.handleConvertSingleSource(id)}
          onPreviewSource={(id) => compiler.setPreviewingSourceId(id)}
          manualUnitFilters={compiler.manualUnitFilters}
          onToggleSource={compiler.toggleSource}
          onRemoveUploadedSource={compiler.removeUploadedSource}
          onToggleLessonUnitState={compiler.toggleLessonUnitState}
          onResetSourceUnitFilter={compiler.resetSourceUnitFilter}
          organizationModeOverride={compiler.organizationModeOverride}
          onChangeOrganizationMode={compiler.setOrganizationModeOverride}
          answersPlacementOverride={compiler.answersPlacementOverride}
          onChangeAnswersPlacement={compiler.setAnswersPlacementOverride}
          repetitionPolicy={compiler.repetitionPolicy}
          onChangeRepetitionPolicy={compiler.setRepetitionPolicy}
          unifyQuestionNumberingOverride={compiler.unifyQuestionNumberingOverride}
          onChangeUnifyNumbering={compiler.setUnifyQuestionNumberingOverride}
          includeTocOverride={compiler.includeTocOverride}
          onChangeIncludeToc={compiler.setIncludeTocOverride}
        />

        <CompilerChatPane
          mobilePane={compiler.mobilePane}
          isHiddenInFocus={compiler.canvasMode === 'focus' && Boolean(compiler.compiledAnthology)}
          hasCompiledAnthology={Boolean(compiler.compiledAnthology)}
          canUndo={compiler.canUndo}
          canRedo={compiler.canRedo}
          activeVersionLabel={
            activeVersion ? `نسخة ${activeVersion.versionNumber}` : undefined
          }
          isRunning={compiler.isRunning}
          messages={compiler.messages}
          pipelineProgress={compiler.pipelineProgress}
          chatEndRef={compiler.chatEndRef}
          chatActionMode={compiler.chatActionMode}
          onChangeChatActionMode={compiler.setChatActionMode}
          chatInput={compiler.chatInput}
          onChangeChatInput={compiler.setChatInput}
          onSendChat={(text) => void compiler.handleSendChat(text)}
          onCancelRunning={compiler.handleCancelRunning}
          onUndoDraft={compiler.handleUndoDraft}
          onRedoDraft={compiler.handleRedoDraft}
        />

        <CompilerArtifactCanvas
          mobilePane={compiler.mobilePane}
          canvasMode={compiler.canvasMode}
          onToggleCanvasMode={() =>
            compiler.setCanvasMode((m) => (m === 'split' ? 'focus' : 'split'))
          }
          selectedCorpusStats={compiler.selectedCorpusStats}
          onRunPresetPrompt={(prompt) => void compiler.handleSendChat(prompt)}
          onTriggerUpload={() => compiler.fileInputRef.current?.click()}
          compiledAnthology={compiler.compiledAnthology}
          versions={compiler.versions}
          activeVersionIndex={compiler.activeVersionIndex}
          previousVersionForDiff={compiler.previousVersionForDiff}
          onSelectVersion={compiler.handleSelectVersion}
          renderedPages={compiler.renderedPages}
          documentHeadings={compiler.documentHeadings}
          editableSections={compiler.editableDocument.sections}
          activeOutputTab={compiler.activeOutputTab}
          onChangeOutputTab={compiler.setActiveOutputTab}
          manualMarkdown={compiler.manualMarkdown}
          onChangeManualMarkdown={compiler.setManualMarkdown}
          fontProfile={compiler.fontProfile}
          onChangeFontProfile={compiler.setFontProfile}
          isExportingDocx={compiler.isExportingDocx}
          isSavingToHistory={compiler.isSavingToHistory}
          copiedOutput={compiler.copiedOutput}
          onRenameAnthologyTitle={compiler.handleRenameAnthologyTitle}
          onReorderSection={compiler.handleReorderSection}
          onDeleteSection={compiler.handleDeleteSection}
          onRenameSection={compiler.handleRenameSection}
          onApplyManualEdit={compiler.handleApplyManualEdit}
          onApplyAuditUpdate={compiler.handleApplyAuditUpdate}
          onSaveToHistory={() => void compiler.handleSaveAnthologyToHistory()}
          onOpenInFullViewer={onOpenInFullViewer}
          onCopyOutput={() => void compiler.handleCopyOutput()}
          onExportPlainText={compiler.handleExportPlainText}
          onExportMarkdown={compiler.handleExportMarkdown}
          onExportWord={() => void compiler.handleExportWord()}
        />
      </div>

      {/* Quick Source Document Preview Modal */}
      {compiler.previewingSource && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`معاينة المصدر: ${compiler.previewingSource.title}`}
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => compiler.setPreviewingSourceId(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[84dvh] bg-white dark:bg-[#111520] border border-slate-200 dark:border-[#232938] rounded-xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E2433] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {compiler.previewingSource.title}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {compiler.previewingSource.totalPages} صفحة · {compiler.previewingSource.outlineCount} قسم
                  {compiler.previewingSource.detectedYears.length > 0
                    ? ` · سنوات: ${compiler.previewingSource.detectedYears.join('، ')}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => compiler.setPreviewingSourceId(null)}
                aria-label="إغلاق المعاينة"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              dir={compiler.previewingSource.result?.textDirection === 'ltr' ? 'ltr' : 'rtl'}
              className="flex-1 overflow-y-auto p-5 sm:p-6 prose prose-sm dark:prose-invert max-w-none font-editorial leading-loose"
            >
              <EditorialMarkdownRenderer
                markdown={(
                  compiler.previewingSource.result?.markdown ||
                  compiler.previewingSource.result?.plainText ||
                  'لا يتوفر نص للمعاينة.'
                )
                  .replace(/---PAGE_BREAK---/g, '\n\n---\n\n')
                  .slice(0, 60000)}
                isRtl={compiler.previewingSource.result?.textDirection !== 'ltr'}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
