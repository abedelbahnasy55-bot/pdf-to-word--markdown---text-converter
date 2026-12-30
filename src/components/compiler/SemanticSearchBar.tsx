import React, { useEffect, useRef } from 'react';
import {
  Search,
  X,
  Copy,
  FilePlus2,
  CornerDownLeft,
  FolderOpen,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import type {
  SemanticKindFilter,
  SemanticSearchResponse,
  SemanticSearchResultItem,
} from '../../../shared/semanticSearchCore';
import { CustomSelect } from '../ui/CustomSelect';
import { EditorialMarkdownRenderer } from '../EditorialMarkdownRenderer';

interface SemanticSearchBarProps {
  semanticQuery: string;
  onChangeQuery: (value: string) => void;
  semanticKindFilter: SemanticKindFilter;
  onChangeKindFilter: (value: SemanticKindFilter) => void;
  semanticScope: 'all' | 'selected';
  onChangeScope: (value: 'all' | 'selected') => void;
  totalAvailableCount: number;
  selectedCount: number;
  hasCompiledAnthology: boolean;
  isSearching: boolean;
  semanticStatusText: string | null;
  semanticError: string | null;
  semanticResponse: SemanticSearchResponse | null;
  isSearchPanelOpen: boolean;
  onCloseSearchPanel: () => void;
  onSubmitSearch: (e?: React.FormEvent) => void;
  onClearSearch: () => void;
  onInsertHitIntoPrompt: (hit: SemanticSearchResultItem) => void;
  onAppendHitToDocument: (hit: SemanticSearchResultItem) => void;
  onCopyHit: (hit: SemanticSearchResultItem) => void;
  onInspectHitSource: (hit: SemanticSearchResultItem) => void;
}

const KIND_LABELS: Record<SemanticSearchResultItem['kind'], string> = {
  question: 'سؤال',
  topic: 'موضوع',
  lesson: 'درس',
};

export const SemanticSearchBar: React.FC<SemanticSearchBarProps> = ({
  semanticQuery,
  onChangeQuery,
  semanticKindFilter,
  onChangeKindFilter,
  semanticScope,
  onChangeScope,
  totalAvailableCount,
  selectedCount,
  hasCompiledAnthology,
  isSearching,
  semanticStatusText,
  semanticError,
  semanticResponse,
  isSearchPanelOpen,
  onCloseSearchPanel,
  onSubmitSearch,
  onClearSearch,
  onInsertHitIntoPrompt,
  onAppendHitToDocument,
  onCopyHit,
  onInspectHitSource,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isSearchPanelOpen) {
      const id = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(id);
    }
  }, [isSearchPanelOpen]);

  if (!isSearchPanelOpen) return null;

  return (
    <section
      aria-label="البحث الدلالي عبر المصادر"
      className="bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl overflow-hidden shrink-0"
    >
      {/* Search Bar Form */}
      <form
        onSubmit={onSubmitSearch}
        className="px-3.5 py-2.5 flex flex-wrap items-center gap-2 border-b border-[#E5E0D8]/80 dark:border-[#2A2825]"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#968F83] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={semanticQuery}
            onChange={(e) => onChangeQuery(e.target.value)}
            placeholder="ابحث بالمعنى أو السؤال أو القاعدة النحوية عبر المصادر..."
            className="w-full pr-9 pl-8 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#111110] text-xs sm:text-sm text-[#171614] dark:text-[#F2EFE9] placeholder:text-[#968F83] focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/25 focus:border-[#1B4D3E]/25"
          />
          {semanticQuery && (
            <button
              type="button"
              onClick={onClearSearch}
              aria-label="مسح البحث"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#968F83] hover:text-[#4C4740] dark:hover:text-[#E5E0D8] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <CustomSelect<SemanticKindFilter>
          ariaLabel="تصفية نوع المقطع"
          value={semanticKindFilter}
          onChange={onChangeKindFilter}
          size="sm"
          className="w-36"
          options={[
            { value: 'all', label: 'جميع المقاطع' },
            { value: 'question', label: 'الأسئلة فقط' },
            { value: 'topic_lesson', label: 'الدروس والمواضيع' },
          ]}
        />

        <CustomSelect<'all' | 'selected'>
          ariaLabel="نطاق البحث"
          value={semanticScope}
          onChange={onChangeScope}
          size="sm"
          className="w-40"
          options={[
            { value: 'all', label: `كل المصادر (${totalAvailableCount})` },
            { value: 'selected', label: `المحدد فقط (${selectedCount})` },
          ]}
        />

        <button
          type="submit"
          disabled={isSearching || !semanticQuery.trim()}
          className="px-3.5 py-2 rounded-lg bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          {isSearching ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Search className="w-3.5 h-3.5" />
          )}
          <span>بحث دلالي</span>
        </button>

        <button
          type="button"
          onClick={onCloseSearchPanel}
          aria-label="إغلاق لوحة البحث الدلالي"
          className="p-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#7C7569] dark:text-[#968F83] cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </form>

      {/* Status / Error / Results */}
      {(isSearching || semanticStatusText || semanticError || semanticResponse) && (
        <div className="max-h-[340px] overflow-y-auto divide-y divide-[#EFECE5] dark:divide-[#2A2825]">
          {semanticStatusText && (
            <div className="px-4 py-2.5 flex items-center gap-2 text-xs text-[#5E584F] dark:text-[#C5BEB3] bg-[#F6F4EF] dark:bg-[#141311]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1B4D3E] dark:text-[#56A88B] shrink-0" />
              <span>{semanticStatusText}</span>
            </div>
          )}

          {semanticError && (
            <div className="px-4 py-3 flex items-center gap-2 text-xs text-[#9F2B1D] dark:text-[#E68A7C] bg-[#FAEEEB] dark:bg-[#2B1714]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{semanticError}</span>
            </div>
          )}

          {semanticResponse && !isSearching && (
            <>
              <div className="px-4 py-2 bg-[#F6F4EF] dark:bg-[#141311] flex items-center justify-between gap-2 text-[11px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
                <span>
                  النتائج المطابقة:{' '}
                  <strong className="text-[#171614] dark:text-[#F2EFE9]">
                    {semanticResponse.results.length}
                  </strong>{' '}
                  من أصل {semanticResponse.totalSearched} مقطعاً مفحوصاً
                </span>
                <span className="font-mono">Esc للإغلاق</span>
              </div>

              {semanticResponse.results.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-[#7C7569] dark:text-[#968F83]">
                  لم يُعثر على مقاطع مطابقة لهذا الاستعلام. جرّب صياغة أوسع أو تغيير نوع المقطع إلى «جميع المقاطع».
                </div>
              ) : (
                semanticResponse.results.map((hit, idx) => {
                  const scorePct = Math.min(100, Math.max(1, Math.round(hit.score * 100)));
                  return (
                    <article
                      key={`${hit.sourceId}-${hit.pageNumber}-${idx}`}
                      className="px-4 py-3 hover:bg-[#F6F4EF] dark:hover:bg-[#1C1B18] transition-colors space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs">
                          <span className="font-bold text-[#171614] dark:text-[#F2EFE9] truncate max-w-[260px]">
                            {hit.sourceTitle}
                          </span>
                          <span className="text-[#C5BEB3] dark:text-[#5E584F]">/</span>
                          <span className="text-[#5E584F] dark:text-[#C5BEB3] truncate max-w-[280px]">
                            {hit.heading}
                          </span>
                          <span className="text-[11px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
                            ص {hit.pageNumber} · {KIND_LABELS[hit.kind] || hit.kind}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono font-semibold text-[#1B4D3E] dark:text-[#56A88B] tabular-nums shrink-0">
                          تطابق {scorePct}%
                        </span>
                      </div>

                      <div className="text-xs text-[#4C4740] dark:text-[#E5E0D8] leading-relaxed prose prose-sm dark:prose-invert max-w-none line-clamp-4">
                        <EditorialMarkdownRenderer markdown={hit.snippet} isRtl={true} />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {hasCompiledAnthology && (
                          <button
                            type="button"
                            onClick={() => onAppendHitToDocument(hit)}
                            className="px-2.5 py-1 rounded-md bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <FilePlus2 className="w-3 h-3" />
                            <span>إدراج في المستند</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onInsertHitIntoPrompt(hit)}
                          className="px-2.5 py-1 rounded-md border border-[#E5E0D8] dark:border-[#2E2C28] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#4C4740] dark:text-[#E5E0D8] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <CornerDownLeft className="w-3 h-3" />
                          <span>إدراج كأمر للمحادثة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onCopyHit(hit)}
                          className="px-2 py-1 rounded-md border border-[#E5E0D8] dark:border-[#2E2C28] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#5E584F] dark:text-[#C5BEB3] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Copy className="w-3 h-3" />
                          <span>نسخ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspectHitSource(hit)}
                          className="px-2 py-1 rounded-md border border-[#E5E0D8] dark:border-[#2E2C28] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#5E584F] dark:text-[#C5BEB3] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <FolderOpen className="w-3 h-3" />
                          <span>فهرس المصدر</span>
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};
