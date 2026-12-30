import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2 } from 'lucide-react';
import type { DocumentBeforeAfterDiff } from '../../shared/docxPublishWorkbenchCore';

interface BeforeAfterDiffPanelProps {
  diff: DocumentBeforeAfterDiff;
  title?: string;
  beforeLabel?: string;
  afterLabel?: string;
}

export const BeforeAfterDiffPanel: React.FC<BeforeAfterDiffPanelProps> = ({
  diff,
  title = 'المقارنة المرئية قبل وبعد التعديل',
  beforeLabel = 'قبل التعديل',
  afterLabel = 'بعد التعديل',
}) => {
  const [onlyChanged, setOnlyChanged] = useState(true);
  const [mobileSide, setMobileSide] = useState<'after' | 'before'>('after');

  const visibleEntries = useMemo(() => {
    if (!onlyChanged) return diff.entries;
    return diff.entries.filter((e) => e.kind !== 'unchanged');
  }, [diff.entries, onlyChanged]);

  return (
    <div
      dir="rtl"
      className="rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[#EFECE5] dark:border-[#24221F] flex flex-wrap items-center justify-between gap-3 bg-[#FAF8F4] dark:bg-[#141311]">
        <div className="flex items-center gap-2 min-w-0">
          <ArrowLeftRight className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B] shrink-0" strokeWidth={1.5} />
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9] truncate">
              {title}
            </h3>
            <p className="text-[11px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
              مقارنة {diff.totalCompared} فقرة · {diff.changedCount} تغيّرت ({diff.styleChangedCount} ستايل · {diff.textChangedCount} نص)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="sm:hidden inline-flex rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] overflow-hidden text-[11px]">
            <button
              type="button"
              onClick={() => setMobileSide('before')}
              className={`px-2.5 py-1 font-semibold cursor-pointer ${
                mobileSide === 'before'
                  ? 'bg-[#171614] dark:bg-[#F2EFE9] text-[#F6F4EF] dark:text-[#141311]'
                  : 'text-[#5E584F] dark:text-[#A19A8F]'
              }`}
            >
              {beforeLabel}
            </button>
            <button
              type="button"
              onClick={() => setMobileSide('after')}
              className={`px-2.5 py-1 font-semibold cursor-pointer ${
                mobileSide === 'after'
                  ? 'bg-[#1B4D3E] dark:bg-[#56A88B] text-white dark:text-[#0F1210]'
                  : 'text-[#5E584F] dark:text-[#A19A8F]'
              }`}
            >
              {afterLabel}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setOnlyChanged((v) => !v)}
            className={`min-h-[32px] px-3 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              onlyChanged
                ? 'border-[#1B4D3E] dark:border-[#56A88B] bg-[#1B4D3E]/10 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B]'
                : 'border-[#DDD7CD] dark:border-[#2E2C28] text-[#5E584F] dark:text-[#A19A8F] hover:bg-[#EFECE5] dark:hover:bg-[#22201D]'
            }`}
          >
            {onlyChanged ? 'التغييرات فقط' : 'عرض الكل'}
          </button>
        </div>
      </div>

      {visibleEntries.length === 0 ? (
        <div className="p-6 text-center text-xs text-[#5E584F] dark:text-[#A19A8F] flex items-center justify-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" strokeWidth={1.5} />
          <span>لم تُرصد اختلافات في الفئة المحددة؛ جميع الفقرات مطابقة بالفعل.</span>
        </div>
      ) : (
        <div className="max-h-[420px] overflow-y-auto divide-y divide-[#EFECE5] dark:divide-[#24221F]">
          <div className="hidden sm:grid grid-cols-2 text-[11px] font-semibold text-[#7C7569] dark:text-[#968F83] bg-[#F6F4EF] dark:bg-[#141311] border-b border-[#E5E0D8] dark:border-[#2A2825] sticky top-0 z-10">
            <div className="px-4 py-2 border-l border-[#E5E0D8] dark:border-[#2A2825]">{beforeLabel}</div>
            <div className="px-4 py-2">{afterLabel}</div>
          </div>

          {visibleEntries.map((row) => (
            <div key={row.index} className="grid grid-cols-1 sm:grid-cols-2 text-xs">
              <div
                className={`p-3.5 sm:border-l border-[#EFECE5] dark:border-[#24221F] space-y-1.5 ${
                  mobileSide === 'after' ? 'hidden sm:block' : 'block'
                } ${
                  row.kind === 'text_changed' || row.kind === 'both_changed'
                    ? 'bg-[#FAEEEB]/65 dark:bg-[#2B1714]/45'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono-code text-[#7C7569] dark:text-[#968F83]">
                  <span className="tabular-nums">#{row.index + 1}</span>
                  <span>{row.beforeStyleId || 'Normal'}</span>
                </div>
                <p className="text-[#4C4740] dark:text-[#C5BEB3] leading-relaxed whitespace-pre-wrap break-words">
                  {row.beforeText || '—'}
                </p>
              </div>

              <div
                className={`p-3.5 space-y-1.5 ${
                  mobileSide === 'before' ? 'hidden sm:block' : 'block'
                } ${
                  row.kind !== 'unchanged'
                    ? 'bg-[#1B4D3E]/[0.05] dark:bg-[#56A88B]/[0.08]'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono-code">
                  <span className="text-[#7C7569] dark:text-[#968F83] tabular-nums">#{row.index + 1}</span>
                  <span
                    className={
                      row.kind !== 'unchanged'
                        ? 'font-bold text-[#1B4D3E] dark:text-[#56A88B]'
                        : 'text-[#7C7569] dark:text-[#968F83]'
                    }
                  >
                    {row.afterStyleId || 'Normal'}
                    {row.hasQuran ? ' · آية' : ''}
                    {row.hasUnderline ? ' · تسطير' : ''}
                  </span>
                </div>
                <p className="text-[#171614] dark:text-[#F2EFE9] leading-relaxed whitespace-pre-wrap break-words">
                  {row.afterText || '—'}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {diff.truncated && (
        <div className="px-4 py-2 text-[11px] text-[#7C7569] dark:text-[#968F83] bg-[#FAF8F4] dark:bg-[#141311] border-t border-[#EFECE5] dark:border-[#24221F]">
          يتم عرض أول 120 فقرة متغيرة حفاظاً على سرعة الاستعراض.
        </div>
      )}
    </div>
  );
};
