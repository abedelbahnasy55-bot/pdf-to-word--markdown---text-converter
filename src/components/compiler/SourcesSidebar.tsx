import React, { useState } from 'react';
import {
  CheckSquare,
  Square,
  Search,
  Upload,
  Eye,
  ListTree,
  Trash2,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Loader2,
  Play,
  RefreshCw,
} from 'lucide-react';
import type { OrganizationMode, RepetitionPolicy } from '../../../shared/smartCompilerCore';
import type { CompilerSourceItem } from '../../utils/smartCompilerEngine';
import type {
  AnswersPlacementOverride,
  TriStateToggle,
  UnitFilterEntry,
} from '../../model/compiler';
import {
  ANSWERS_PLACEMENT_OPTIONS,
  ORGANIZATION_OPTIONS,
  REPETITION_POLICY_OPTIONS,
  TRI_STATE_TOGGLE_OPTIONS,
} from '../../config/compilerOptions';
import { CustomSelect } from '../ui/CustomSelect';

interface SourcesSidebarProps {
  mobilePane: 'sources' | 'chat' | 'canvas';
  isSourcesDrawerOpen: boolean;
  availableSources: CompilerSourceItem[];
  filteredSources: CompilerSourceItem[];
  selectedSourceIds: string[];
  onSelectAll: () => void;
  onClearSelection: () => void;
  isDragOver: boolean;
  onChangeDragOver: (over: boolean) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onFilesAdded: (files: FileList | File[]) => void;
  sourceSearch: string;
  onChangeSourceSearch: (val: string) => void;
  expandedSourceOutlineId: string | null;
  onToggleExpandOutline: (id: string) => void;
  convertingSourceIds: string[];
  onConvertSingleSource: (sourceId: string) => void;
  onPreviewSource: (sourceId: string) => void;
  manualUnitFilters: Record<string, UnitFilterEntry>;
  onToggleSource: (id: string) => void;
  onRemoveUploadedSource: (id: string) => void;
  onToggleLessonUnitState: (sourceId: string, heading: string, mode: 'include' | 'exclude') => void;
  onResetSourceUnitFilter: (sourceId: string) => void;
  organizationModeOverride: OrganizationMode | 'auto';
  onChangeOrganizationMode: (val: OrganizationMode | 'auto') => void;
  answersPlacementOverride: AnswersPlacementOverride;
  onChangeAnswersPlacement: (val: AnswersPlacementOverride) => void;
  repetitionPolicy: RepetitionPolicy;
  onChangeRepetitionPolicy: (val: RepetitionPolicy) => void;
  unifyQuestionNumberingOverride: TriStateToggle;
  onChangeUnifyNumbering: (val: TriStateToggle) => void;
  includeTocOverride: TriStateToggle;
  onChangeIncludeToc: (val: TriStateToggle) => void;
}

export const SourcesSidebar: React.FC<SourcesSidebarProps> = ({
  mobilePane,
  isSourcesDrawerOpen,
  availableSources,
  filteredSources,
  selectedSourceIds,
  onSelectAll,
  onClearSelection,
  isDragOver,
  onChangeDragOver,
  fileInputRef,
  onFilesAdded,
  sourceSearch,
  onChangeSourceSearch,
  expandedSourceOutlineId,
  onToggleExpandOutline,
  convertingSourceIds,
  onConvertSingleSource,
  onPreviewSource,
  manualUnitFilters,
  onToggleSource,
  onRemoveUploadedSource,
  onToggleLessonUnitState,
  onResetSourceUnitFilter,
  organizationModeOverride,
  onChangeOrganizationMode,
  answersPlacementOverride,
  onChangeAnswersPlacement,
  repetitionPolicy,
  onChangeRepetitionPolicy,
  unifyQuestionNumberingOverride,
  onChangeUnifyNumbering,
  includeTocOverride,
  onChangeIncludeToc,
}) => {
  const [settingsExpanded, setSettingsExpanded] = useState(false);

  const activeOverridesCount =
    (organizationModeOverride !== 'auto' ? 1 : 0) +
    (answersPlacementOverride !== 'auto' ? 1 : 0) +
    (repetitionPolicy !== 'preserve_across_exams' ? 1 : 0) +
    (unifyQuestionNumberingOverride !== 'auto' ? 1 : 0) +
    (includeTocOverride !== 'auto' ? 1 : 0);

  return (
    <aside
      aria-label="قائمة المصادر وإعدادات الهيكلة"
      className={`${mobilePane === 'sources' ? 'flex' : 'hidden'} ${
        isSourcesDrawerOpen ? 'lg:flex' : 'lg:hidden'
      } w-full lg:w-[292px] xl:w-[310px] shrink-0 flex-col bg-[#F6F4EF] dark:bg-[#141311] lg:border-l border-[#E5E0D8]/90 dark:border-[#2A2825] overflow-hidden`}
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-[#E5E0D8]/80 dark:border-[#2A2825] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
            المصادر والكتب
          </h2>
          <span className="text-[11px] font-mono tabular-nums text-[#7C7569] dark:text-[#968F83]">
            {selectedSourceIds.length}/{availableSources.length}
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          <button
            type="button"
            onClick={onSelectAll}
            className="text-[#1B4D3E] dark:text-[#56A88B] hover:underline font-medium cursor-pointer"
          >
            الكل
          </button>
          <span className="text-[#C5BEB3] dark:text-[#5E584F]">·</span>
          <button
            type="button"
            onClick={onClearSelection}
            className="text-[#7C7569] dark:text-[#968F83] hover:text-[#2E2B27] dark:hover:text-[#E5E0D8] cursor-pointer"
          >
            إلغاء
          </button>
        </div>
      </div>

      {/* Upload Drop Strip + Inline Filter */}
      <div className="p-3 space-y-2 border-b border-[#E5E0D8]/80 dark:border-[#2A2825]">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            onChangeDragOver(true);
          }}
          onDragLeave={() => onChangeDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            onChangeDragOver(false);
            if (e.dataTransfer.files?.length) onFilesAdded(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`px-3 py-2.5 rounded-lg border border-dashed text-center cursor-pointer transition-colors flex items-center justify-center gap-2 ${
            isDragOver
              ? 'border-[#1B4D3E]/25 bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 text-[#1B4D3E] dark:text-[#56A88B]'
              : 'border-[#DDD7CD] dark:border-[#2E2C28] hover:border-[#C8C1B6] dark:hover:border-[#8A8275] text-[#5E584F] dark:text-[#C5BEB3] bg-white dark:bg-[#181715]'
          }`}
        >
          <Upload className="w-3.5 h-3.5 shrink-0" />
          <span className="text-xs font-medium">إضافة كتب أو امتحانات (PDF / Word / صور)</span>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,image/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                onFilesAdded(e.target.files);
                e.target.value = '';
              }
            }}
          />
        </div>

        {availableSources.length > 3 && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#968F83] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={sourceSearch}
              onChange={(e) => onChangeSourceSearch(e.target.value)}
              placeholder="تصفية المصادر بالاسم أو السنة..."
              className="w-full pr-8 pl-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] text-xs text-[#171614] dark:text-[#F2EFE9] placeholder:text-[#968F83] focus:outline-none focus:border-[#1B4D3E]/25"
            />
          </div>
        )}
      </div>

      {/* Sources List */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#E5E0D8]/70 dark:divide-[#2A2825]">
        {filteredSources.length === 0 ? (
          <div className="px-4 py-10 text-center space-y-1.5">
            <p className="text-xs font-semibold text-[#4C4740] dark:text-[#C5BEB3]">
              {availableSources.length === 0
                ? 'لا توجد مصادر بعد'
                : 'لا توجد مصادر مطابقة للتصفية'}
            </p>
            <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] leading-relaxed">
              {availableSources.length === 0
                ? 'ارفع ملفات PDF أو Word هنا مباشرة، أو ستظهر ملفاتك المحولة من السجل تلقائياً.'
                : 'امسح نص التصفية لعرض كافة الكتب المتاحة.'}
            </p>
          </div>
        ) : (
          filteredSources.map((src) => {
            const isSelected = selectedSourceIds.includes(src.id);
            const isExpanded = expandedSourceOutlineId === src.id;
            const isConverting =
              src.status === 'converting' || convertingSourceIds.includes(src.id);
            const unitFilter = manualUnitFilters[src.id] || {
              includeUnits: [],
              excludeUnits: [],
            };
            const filterCount =
              unitFilter.includeUnits.length + unitFilter.excludeUnits.length;

            return (
              <div
                key={src.id}
                className={`px-3 py-2.5 transition-colors ${
                  isSelected
                    ? 'bg-white dark:bg-[#121722]'
                    : 'opacity-75 hover:opacity-100 hover:bg-white/60 dark:hover:bg-[#181715]/60'
                }`}
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleSource(src.id)}
                    aria-label={isSelected ? `إلغاء تحديد ${src.title}` : `تحديد ${src.title}`}
                    className="mt-0.5 shrink-0 text-[#7C7569] dark:text-[#968F83] hover:text-[#1B4D3E] dark:hover:text-[#56A88B] cursor-pointer"
                  >
                    {isSelected ? (
                      <CheckSquare className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => onToggleSource(src.id)}
                        className="text-right text-xs font-semibold text-[#171614] dark:text-[#F2EFE9] leading-snug line-clamp-2 hover:text-[#1B4D3E] dark:hover:text-[#56A88B] cursor-pointer"
                        title={src.fileName}
                      >
                        {src.title}
                      </button>

                      {src.origin === 'upload' && (
                        <button
                          type="button"
                          onClick={() => onRemoveUploadedSource(src.id)}
                          aria-label={`حذف ${src.title}`}
                          className="text-[#968F83] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] shrink-0 cursor-pointer p-0.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Metadata Line */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
                      {isConverting ? (
                        <span className="inline-flex items-center gap-1 text-[#1B4D3E] dark:text-[#56A88B] font-medium">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>جاري التحويل...</span>
                        </span>
                      ) : src.status === 'ready' ? (
                        <>
                          <span>{src.totalPages} ص</span>
                          {src.outlineCount > 0 && (
                            <>
                              <span>·</span>
                              <span>{src.outlineCount} قسم</span>
                            </>
                          )}
                          {src.detectedYears.length > 0 && (
                            <>
                              <span>·</span>
                              <span className="font-mono text-[#5E584F] dark:text-[#C5BEB3]">
                                {src.detectedYears.slice(0, 3).join('، ')}
                                {src.detectedYears.length > 3 ? '…' : ''}
                              </span>
                            </>
                          )}
                        </>
                      ) : src.status === 'pending_conversion' ? (
                        <span className="text-[#7A541C] dark:text-[#E8C98A] font-medium">
                          بانتظار التحويل
                        </span>
                      ) : (
                        <span className="text-[#9F2B1D] dark:text-[#E68A7C] font-medium truncate">
                          {src.error || 'تعذر التحويل'}
                        </span>
                      )}
                    </div>

                    {/* Action Row */}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {src.status === 'ready' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onPreviewSource(src.id)}
                            className="text-[11px] font-medium text-[#5E584F] dark:text-[#C5BEB3] hover:text-[#1B4D3E] dark:hover:text-[#56A88B] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>معاينة</span>
                          </button>

                          {src.outline.length > 0 && (
                            <button
                              type="button"
                              onClick={() => onToggleExpandOutline(src.id)}
                              className={`text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                                isExpanded || filterCount > 0
                                  ? 'text-[#1B4D3E] dark:text-[#56A88B] font-semibold'
                                  : 'text-[#5E584F] dark:text-[#C5BEB3] hover:text-[#1B4D3E] dark:hover:text-[#56A88B]'
                              }`}
                            >
                              <ListTree className="w-3 h-3" />
                              <span>
                                الفهرس
                                {filterCount > 0 ? ` (${filterCount})` : ''}
                              </span>
                            </button>
                          )}
                        </>
                      )}

                      {(src.status === 'pending_conversion' || src.status === 'error') &&
                        !isConverting &&
                        src.file && (
                          <button
                            type="button"
                            onClick={() => onConvertSingleSource(src.id)}
                            className="text-[11px] font-semibold text-[#1B4D3E] dark:text-[#56A88B] hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            {src.status === 'error' ? (
                              <>
                                <RefreshCw className="w-3 h-3" />
                                <span>إعادة المحاولة</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3" />
                                <span>تحويل وفهرسة الآن</span>
                              </>
                            )}
                          </button>
                        )}
                    </div>
                  </div>
                </div>

                {/* Expandable Lesson / Outline Filter Tree */}
                {isExpanded && src.outline.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-[#E5E0D8]/70 dark:border-[#2A2825] space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[#7C7569] dark:text-[#968F83]">
                      <span>انتقاء أو استبعاد دروس محددة</span>
                      {filterCount > 0 && (
                        <button
                          type="button"
                          onClick={() => onResetSourceUnitFilter(src.id)}
                          className="text-[#1B4D3E] dark:text-[#56A88B] hover:underline cursor-pointer"
                        >
                          إعادة ضبط
                        </button>
                      )}
                    </div>
                    <div className="max-h-48 overflow-y-auto space-y-1 pl-0.5">
                      {src.outline.slice(0, 40).map((entry, idx) => {
                        const isIncluded = unitFilter.includeUnits.includes(entry.heading);
                        const isExcluded = unitFilter.excludeUnits.includes(entry.heading);
                        return (
                          <div
                            key={`${src.id}-u-${idx}`}
                            className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded text-[11px] ${
                              isIncluded
                                ? 'bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 text-[#1B4D3E] dark:text-[#56A88B]'
                                : isExcluded
                                ? 'bg-[#FAEEEB] dark:bg-[#2B1714] text-[#9F2B1D] dark:text-[#E68A7C] line-through'
                                : 'text-[#4C4740] dark:text-[#C5BEB3] hover:bg-[#EFECE5]/70 dark:hover:bg-[#22201D]'
                            }`}
                          >
                            <span className="truncate flex-1" title={entry.heading}>
                              {entry.heading}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleLessonUnitState(src.id, entry.heading, 'include')
                                }
                                title="تضمين هذا القسم"
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                                  isIncluded
                                    ? 'bg-[#1B4D3E] text-white'
                                    : 'border border-[#E5E0D8] dark:border-[#2E2C28] text-[#5E584F] dark:text-[#C5BEB3] hover:border-[#1B4D3E]/25'
                                }`}
                              >
                                تضمين
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleLessonUnitState(src.id, entry.heading, 'exclude')
                                }
                                title="استبعاد هذا القسم"
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                                  isExcluded
                                    ? 'bg-[#9F2B1D] text-white'
                                    : 'border border-[#E5E0D8] dark:border-[#2E2C28] text-[#5E584F] dark:text-[#C5BEB3] hover:border-[#9F2B1D]'
                                }`}
                              >
                                استبعاد
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Collapsible Compilation Rules Drawer */}
      <div className="border-t border-[#E5E0D8]/90 dark:border-[#2A2825] bg-white dark:bg-[#181715] shrink-0">
        <button
          type="button"
          onClick={() => setSettingsExpanded((v) => !v)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[#2E2B27] dark:text-[#E5E0D8] hover:bg-[#FAF8F4] dark:hover:bg-[#171C2B] cursor-pointer transition-colors"
        >
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#7C7569] dark:text-[#968F83]" />
            <span>إعدادات الهيكلة والترتيب</span>
            {activeOverridesCount > 0 && (
              <span className="text-[10px] font-mono text-[#1B4D3E] dark:text-[#56A88B]">
                ({activeOverridesCount} مخصص)
              </span>
            )}
          </span>
          {settingsExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#968F83]" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 text-[#968F83]" />
          )}
        </button>

        {settingsExpanded && (
          <div className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-[#EFECE5] dark:border-[#2A2825]">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83]">
                نمط الترتيب
              </label>
              <CustomSelect<OrganizationMode | 'auto'>
                ariaLabel="نمط ترتيب التجميعة"
                value={organizationModeOverride}
                onChange={onChangeOrganizationMode}
                size="sm"
                options={ORGANIZATION_OPTIONS}
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83]">
                موضع الإجابات
              </label>
              <CustomSelect<AnswersPlacementOverride>
                ariaLabel="موضع الإجابات النموذجية"
                value={answersPlacementOverride}
                onChange={onChangeAnswersPlacement}
                size="sm"
                options={ANSWERS_PLACEMENT_OPTIONS}
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83]">
                سياسة الأسئلة المكررة
              </label>
              <CustomSelect<RepetitionPolicy>
                ariaLabel="سياسة معالجة التكرار"
                value={repetitionPolicy}
                onChange={onChangeRepetitionPolicy}
                size="sm"
                options={REPETITION_POLICY_OPTIONS}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83]">
                  توحيد الترقيم
                </label>
                <CustomSelect<TriStateToggle>
                  ariaLabel="توحيد ترقيم الأسئلة"
                  value={unifyQuestionNumberingOverride}
                  onChange={onChangeUnifyNumbering}
                  size="sm"
                  options={TRI_STATE_TOGGLE_OPTIONS}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83]">
                  فهرس تلقائي
                </label>
                <CustomSelect<TriStateToggle>
                  ariaLabel="إدراج فهرس تلقائي"
                  value={includeTocOverride}
                  onChange={onChangeIncludeToc}
                  size="sm"
                  options={TRI_STATE_TOGGLE_OPTIONS}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
