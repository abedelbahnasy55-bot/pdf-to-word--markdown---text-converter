import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, SlidersHorizontal } from 'lucide-react';
import type {
  ConfidenceHeatmapBlock,
  DocumentConfidenceHeatmap,
} from '../utils/confidenceHeatmapEngine';

export interface ConfidenceHeatmapViewProps {
  heatmap: DocumentConfidenceHeatmap;
  isRtl?: boolean;
  onFocusBlockInCorrection: (item: ConfidenceHeatmapBlock) => void;
}

type HeatmapFilter = 'all' | 'attention' | 'low_only';

function getBlockSurfaceClasses(level: ConfidenceHeatmapBlock['level']): string {
  if (level === 'low') {
    return 'border-rose-300/80 dark:border-rose-500/35 bg-rose-50/60 dark:bg-rose-500/10 hover:bg-rose-50 dark:hover:bg-rose-500/15';
  }
  if (level === 'medium') {
    return 'border-amber-300/80 dark:border-amber-500/35 bg-amber-50/55 dark:bg-amber-500/10 hover:bg-amber-50 dark:hover:bg-amber-500/15';
  }
  return 'border-slate-200/80 dark:border-[#1E2433] bg-white dark:bg-[#111520] hover:border-slate-300 dark:hover:border-[#2C354A]';
}

function getScoreTextClasses(level: ConfidenceHeatmapBlock['level']): string {
  if (level === 'low') {
    return 'text-rose-700 dark:text-rose-300';
  }
  if (level === 'medium') {
    return 'text-amber-800 dark:text-amber-300';
  }
  return 'text-emerald-700 dark:text-emerald-400';
}

function getLevelLabelArabic(level: ConfidenceHeatmapBlock['level']): string {
  if (level === 'low') return 'ثقة منخفضة — تحتاج معالجة';
  if (level === 'medium') return 'ثقة متوسطة — يُفضّل المراجعة';
  return 'ثقة عالية';
}

export const ConfidenceHeatmapView: React.FC<ConfidenceHeatmapViewProps> = ({
  heatmap,
  isRtl = true,
  onFocusBlockInCorrection,
}) => {
  const [filter, setFilter] = useState<HeatmapFilter>('all');

  const totalBlocks = heatmap.blocks.length;
  const attentionCount = heatmap.counts.low + heatmap.counts.medium;

  const visibleBlocks = useMemo(() => {
    if (filter === 'low_only') {
      return heatmap.blocks.filter((item) => item.level === 'low');
    }
    if (filter === 'attention') {
      return heatmap.blocks.filter((item) => item.level !== 'high');
    }
    return heatmap.blocks;
  }, [heatmap.blocks, filter]);

  const highPct = totalBlocks > 0 ? Math.round((heatmap.counts.high / totalBlocks) * 100) : 100;
  const medPct = totalBlocks > 0 ? Math.round((heatmap.counts.medium / totalBlocks) * 100) : 0;
  const lowPct = totalBlocks > 0 ? Math.max(0, 100 - highPct - medPct) : 0;

  return (
    <div dir="rtl" className="space-y-5">
      {/* Top Heatmap Summary & Priority Strip */}
      <div className="p-4 rounded-xl border border-slate-200/90 dark:border-[#1E2433] bg-[#FBFBF9] dark:bg-[#0D111A] space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                خريطة الثقة البصرية للمستند
              </h3>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              <span
                className={`text-xs font-bold tabular-nums ${
                  heatmap.overallScore >= 85
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : heatmap.overallScore >= 65
                    ? 'text-amber-800 dark:text-amber-300'
                    : 'text-rose-700 dark:text-rose-300'
                }`}
              >
                متوسط الثقة: {heatmap.overallScore}%
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              تُبرز الخريطة المناطق التي رُصدت فيها مؤشرات انخفاض يقين (ترقيم، تسطير، جداول، أو آثار تصوير) لتوجيه المعالجة الموضعية إليها مباشرةً بضغطة واحدة.
            </p>
          </div>

          {heatmap.attentionBlocks.length > 0 && (
            <button
              id="btn-heatmap-focus-lowest"
              type="button"
              onClick={() => onFocusBlockInCorrection(heatmap.attentionBlocks[0])}
              className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                معالجة أقل منطقة ثقة ({heatmap.attentionBlocks[0].confidenceScore}%)
              </span>
            </button>
          )}
        </div>

        {/* Proportional Confidence Distribution Bar */}
        {totalBlocks > 0 && (
          <div className="space-y-2">
            <div
              className="w-full h-2 rounded-full overflow-hidden flex bg-slate-200 dark:bg-[#1E2433]"
              role="img"
              aria-label={`توزيع الثقة: ${highPct}% عالية، ${medPct}% متوسطة، ${lowPct}% منخفضة`}
            >
              {heatmap.counts.high > 0 && (
                <div
                  className="bg-emerald-500 h-full transition-all"
                  style={{ width: `${(heatmap.counts.high / totalBlocks) * 100}%` }}
                />
              )}
              {heatmap.counts.medium > 0 && (
                <div
                  className="bg-amber-500 h-full transition-all"
                  style={{ width: `${(heatmap.counts.medium / totalBlocks) * 100}%` }}
                />
              )}
              {heatmap.counts.low > 0 && (
                <div
                  className="bg-rose-500 h-full transition-all"
                  style={{ width: `${(heatmap.counts.low / totalBlocks) * 100}%` }}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                  <span>ثقة عالية (≥ 85%): {heatmap.counts.high}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
                  <span>ثقة متوسطة (60–84%): {heatmap.counts.medium}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
                  <span>ثقة منخفضة (&lt; 60%): {heatmap.counts.low}</span>
                </span>
              </div>

              {/* Filter Bar */}
              <div className="flex items-center gap-1.5">
                <button
                  id="btn-heatmap-filter-all"
                  type="button"
                  onClick={() => setFilter('all')}
                  className={`px-2.5 py-1 rounded-md border text-[11px] cursor-pointer transition-colors ${
                    filter === 'all'
                      ? 'border-slate-900 dark:border-slate-200 bg-slate-900 dark:bg-slate-200 text-white dark:text-slate-900 font-semibold'
                      : 'border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] text-slate-600 dark:text-slate-300 hover:border-slate-400'
                  }`}
                >
                  الكل ({totalBlocks})
                </button>
                <button
                  id="btn-heatmap-filter-attention"
                  type="button"
                  onClick={() => setFilter('attention')}
                  className={`px-2.5 py-1 rounded-md border text-[11px] cursor-pointer transition-colors ${
                    filter === 'attention'
                      ? 'border-amber-600 dark:border-amber-400 bg-amber-600 dark:bg-amber-400 text-white dark:text-slate-900 font-semibold'
                      : 'border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] text-slate-600 dark:text-slate-300 hover:border-amber-400'
                  }`}
                >
                  تحتاج مراجعة ({attentionCount})
                </button>
                {heatmap.counts.low > 0 && (
                  <button
                    id="btn-heatmap-filter-low"
                    type="button"
                    onClick={() => setFilter('low_only')}
                    className={`px-2.5 py-1 rounded-md border text-[11px] cursor-pointer transition-colors ${
                      filter === 'low_only'
                        ? 'border-rose-600 dark:border-rose-400 bg-rose-600 dark:bg-rose-400 text-white dark:text-slate-900 font-semibold'
                        : 'border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] text-slate-600 dark:text-slate-300 hover:border-rose-400'
                    }`}
                  >
                    منخفضة فقط ({heatmap.counts.low})
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Heatmap Blocks Stream */}
      {visibleBlocks.length === 0 ? (
        <div className="p-8 rounded-xl border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-500/5 text-center space-y-2">
          <Check className="w-6 h-6 mx-auto text-emerald-600 dark:text-emerald-400" />
          <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
            جميع مناطق هذا العرض بدرجة ثقة عالية
          </p>
          <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80">
            لم تُرصد أي مؤشرات انخفاض يقين في الفلتر المحدد. يمكنك عرض كل الفقرات أو تعديل أي منطقة يدوياً في «المعالجة الموضعية».
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleBlocks.map((item, idx) => {
            const prevPage = idx > 0 ? visibleBlocks[idx - 1].block.pageNumber : null;
            const showPageDivider = prevPage === null || prevPage !== item.block.pageNumber;
            const needsFocus = item.level !== 'high';

            return (
              <React.Fragment key={item.block.id}>
                {showPageDivider && (
                  <div className="flex items-center gap-3 pt-2 first:pt-0 text-[11px] text-slate-400 dark:text-slate-500 tabular-nums select-none">
                    <span className="font-semibold">الصفحة {item.block.pageNumber}</span>
                    <div className="flex-1 border-b border-dashed border-slate-200 dark:border-[#1E2433]" />
                  </div>
                )}

                <div
                  data-confidence-level={item.level}
                  className={`group rounded-lg border p-3.5 sm:p-4 transition-colors space-y-2.5 ${getBlockSurfaceClasses(
                    item.level
                  )}`}
                >
                  {/* Block Metadata & Action Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                      <span className="font-mono font-semibold text-slate-500 dark:text-slate-400">
                        فقرة #{item.block.index + 1}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                      <span className={`font-semibold ${getScoreTextClasses(item.level)}`}>
                        {item.confidenceScore}% · {getLevelLabelArabic(item.level)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onFocusBlockInCorrection(item)}
                      className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        needsFocus
                          ? 'bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white'
                          : 'border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#161B29] text-slate-600 dark:text-slate-300 opacity-75 group-hover:opacity-100 hover:border-slate-400'
                      }`}
                    >
                      معالجة هذه المنطقة ←
                    </button>
                  </div>

                  {/* Block Content */}
                  <div
                    dir={isRtl ? 'rtl' : 'ltr'}
                    className={`text-sm leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words ${
                      isRtl ? 'font-arabic text-right' : 'text-left'
                    }`}
                  >
                    {item.block.text}
                  </div>

                  {/* Diagnostic Reasons for Lower-Certainty Blocks */}
                  {needsFocus && (
                    <div className="pt-2 border-t border-black/5 dark:border-white/10 flex flex-wrap items-start gap-2 text-[11px]">
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                          item.level === 'low'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      />
                      <div className="space-y-0.5 text-slate-700 dark:text-slate-300">
                        {item.reasons.map((reason, rIdx) => (
                          <p key={rIdx}>{reason}</p>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
};
