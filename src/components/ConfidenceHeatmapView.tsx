import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, SlidersHorizontal } from 'lucide-react';
import type {
  ConfidenceHeatmapBlock,
  DocumentConfidenceHeatmap,
} from '../utils/confidenceHeatmapEngine';
import { stripDiagramsForPlainText } from '../../shared/diagramCore';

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
    return 'border-[#DFC99B] dark:border-[#5C4A22] bg-[#F7F1E3] dark:bg-[#2A2315] hover:bg-[#F7F1E3] dark:hover:bg-[#3A311D]';
  }
  return 'border-[#E5E0D8]/80 dark:border-[#2A2825] bg-white dark:bg-[#181715] hover:border-[#DDD7CD] dark:hover:border-[#34312C]';
}

function getScoreTextClasses(level: ConfidenceHeatmapBlock['level']): string {
  if (level === 'low') {
    return 'text-rose-700 dark:text-rose-300';
  }
  if (level === 'medium') {
    return 'text-[#7A541C] dark:text-[#E8C98A]';
  }
  return 'text-[#1B4D3E] dark:text-[#56A88B]';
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
      <div className="p-4 rounded-xl border border-[#E5E0D8]/90 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
                خريطة الثقة البصرية للمستند
              </h3>
              <span className="text-[#C5BEB3] dark:text-[#4C4740]" aria-hidden="true">·</span>
              <span
                className={`text-xs font-bold tabular-nums ${
                  heatmap.overallScore >= 85
                    ? 'text-[#1B4D3E] dark:text-[#56A88B]'
                    : heatmap.overallScore >= 65
                    ? 'text-[#7A541C] dark:text-[#E8C98A]'
                    : 'text-rose-700 dark:text-rose-300'
                }`}
              >
                متوسط الثقة: {heatmap.overallScore}%
              </span>
            </div>
            <p className="text-xs text-[#7C7569] dark:text-[#968F83] leading-relaxed">
              تُبرز الخريطة المناطق التي رُصدت فيها مؤشرات انخفاض يقين (ترقيم، تسطير، جداول، أو آثار تصوير) لتوجيه المعالجة الموضعية إليها مباشرةً بضغطة واحدة.
            </p>
          </div>

          {heatmap.attentionBlocks.length > 0 && (
            <button
              id="btn-heatmap-focus-lowest"
              type="button"
              onClick={() => onFocusBlockInCorrection(heatmap.attentionBlocks[0])}
              className="px-3.5 py-2 rounded-lg bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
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
              className="w-full h-2 rounded-full overflow-hidden flex bg-[#E5E0D8] dark:bg-[#2A2825]"
              role="img"
              aria-label={`توزيع الثقة: ${highPct}% عالية، ${medPct}% متوسطة، ${lowPct}% منخفضة`}
            >
              {heatmap.counts.high > 0 && (
                <div
                  className="bg-[#1B4D3E] h-full transition-all"
                  style={{ width: `${(heatmap.counts.high / totalBlocks) * 100}%` }}
                />
              )}
              {heatmap.counts.medium > 0 && (
                <div
                  className="bg-[#9A6B26] h-full transition-all"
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

            <div className="flex flex-wrap items-center justify-between gap-2.5 text-[11px] text-[#5E584F] dark:text-[#C5BEB3] tabular-nums">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#1B4D3E] inline-block" />
                  <span>ثقة عالية (≥ 85%): {heatmap.counts.high}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#9A6B26] inline-block" />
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
                      ? 'border-[#171614] dark:border-[#E5E0D8] bg-[#171614] dark:bg-[#E5E0D8] text-white dark:text-[#171614] font-semibold'
                      : 'border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] text-[#5E584F] dark:text-[#C5BEB3] hover:border-[#C8C1B6]'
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
                      ? 'border-amber-600 dark:border-[#DFC99B] bg-[#7A541C] dark:bg-amber-400 text-white dark:text-[#171614] font-semibold'
                      : 'border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] text-[#5E584F] dark:text-[#C5BEB3] hover:border-[#DFC99B]'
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
                        ? 'border-rose-600 dark:border-rose-400 bg-rose-600 dark:bg-rose-400 text-white dark:text-[#171614] font-semibold'
                        : 'border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] text-[#5E584F] dark:text-[#C5BEB3] hover:border-rose-400'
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
        <div className="p-8 rounded-xl border border-[#1B4D3E]/80 dark:border-[#56A88B]/30 bg-[#1B4D3E]/40 dark:bg-[#56A88B]/5 text-center space-y-2">
          <Check className="w-6 h-6 mx-auto text-[#1B4D3E] dark:text-[#56A88B]" />
          <p className="text-sm font-bold text-[#1B4D3E] dark:text-[#56A88B]">
            جميع مناطق هذا العرض بدرجة ثقة عالية
          </p>
          <p className="text-xs text-[#1B4D3E]/80 dark:text-[#56A88B]/80">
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
                  <div className="flex items-center gap-3 pt-2 first:pt-0 text-[11px] text-[#968F83] dark:text-[#7C7569] tabular-nums select-none">
                    <span className="font-semibold">الصفحة {item.block.pageNumber}</span>
                    <div className="flex-1 border-b border-dashed border-[#E5E0D8] dark:border-[#2A2825]" />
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
                      <span className="font-mono font-semibold text-[#7C7569] dark:text-[#968F83]">
                        فقرة #{item.block.index + 1}
                      </span>
                      <span className="text-[#C5BEB3] dark:text-[#4C4740]" aria-hidden="true">·</span>
                      <span className={`font-semibold ${getScoreTextClasses(item.level)}`}>
                        {item.confidenceScore}% · {getLevelLabelArabic(item.level)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onFocusBlockInCorrection(item)}
                      className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        needsFocus
                          ? 'bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] text-white'
                          : 'border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#1C1B18] text-[#5E584F] dark:text-[#C5BEB3] opacity-75 group-hover:opacity-100 hover:border-[#C8C1B6]'
                      }`}
                    >
                      معالجة هذه المنطقة ←
                    </button>
                  </div>

                  {/* Block Content */}
                  <div
                    dir={isRtl ? 'rtl' : 'ltr'}
                    className={`text-sm leading-relaxed text-[#171614] dark:text-[#F2EFE9] whitespace-pre-wrap break-words ${
                      isRtl ? 'font-arabic text-right' : 'text-left'
                    }`}
                  >
                    {item.block.text.includes('data:image/') || item.block.text.includes('```diagram-svg')
                      ? stripDiagramsForPlainText(item.block.text).trim()
                      : item.block.text}
                  </div>

                  {/* Diagnostic Reasons for Lower-Certainty Blocks */}
                  {needsFocus && (
                    <div className="pt-2 border-t border-black/5 dark:border-white/10 flex flex-wrap items-start gap-2 text-[11px]">
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                          item.level === 'low'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-[#7A541C] dark:text-[#E8C98A]'
                        }`}
                      />
                      <div className="space-y-0.5 text-[#4C4740] dark:text-[#C5BEB3]">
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
