import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import { Clock, BarChart3, PieChart as PieChartIcon } from 'lucide-react';
import type { BatchFileItem, BatchFilterTab } from '../model/batch';
import type { BatchEtaInfo } from '../utils/etaCalculator';
import { formatBytes } from '../utils/historyStorage';
import {
  buildBatchProgressMetrics,
  type BatchBarDatum,
  type BatchRingSegment,
} from '../utils/batchProgressMetrics';

interface BatchQueueProgressVisualProps {
  batchQueue: BatchFileItem[];
  batchEta: BatchEtaInfo | null;
  isBatchRunning: boolean;
  isBatchFinished: boolean;
  batchFilterTab: BatchFilterTab;
  onChangeFilterTab: (tab: BatchFilterTab) => void;
}

type BarViewMode = 'comparison' | 'breakdown';

function useDocumentDarkMode(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

interface CustomChartTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: BatchRingSegment | BatchBarDatum }>;
}

const ChartTooltip: React.FC<CustomChartTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;

  return (
    <div
      dir="rtl"
      className="rounded-lg border border-slate-200 dark:border-[#2A3142] bg-white/95 dark:bg-[#141720]/95 px-3 py-2 shadow-md text-right text-xs"
    >
      <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
        <span
          className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
          style={{ backgroundColor: datum.color }}
        />
        <span>{datum.label}</span>
      </div>
      <div className="mt-1 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
        <div>
          العدد: <strong className="text-slate-900 dark:text-slate-100">{datum.count}</strong> ملف ({datum.percentage}%)
        </div>
        <div>
          الحجم: <strong className="text-slate-900 dark:text-slate-100">{formatBytes(datum.bytes)}</strong>
        </div>
      </div>
    </div>
  );
};

export const BatchQueueProgressVisual: React.FC<BatchQueueProgressVisualProps> = ({
  batchQueue,
  batchEta,
  isBatchRunning,
  isBatchFinished,
  batchFilterTab,
  onChangeFilterTab,
}) => {
  const isDark = useDocumentDarkMode();
  const [barViewMode, setBarViewMode] = useState<BarViewMode>('comparison');

  const metrics = useMemo(
    () => buildBatchProgressMetrics(batchQueue, batchEta, isBatchRunning, isDark),
    [batchQueue, batchEta, isBatchRunning, isDark]
  );

  if (metrics.totalFiles === 0) {
    return null;
  }

  const activeBarData =
    barViewMode === 'comparison' ? metrics.comparisonBars : metrics.breakdownBars;

  const axisTickColor = isDark ? '#94a3b8' : '#475569';
  const ringTrackColor = isDark ? '#1e2433' : '#e2e8f0';

  const statusTone =
    metrics.remainingFiles === 0 || isBatchFinished
      ? 'text-emerald-700 dark:text-emerald-400'
      : isBatchRunning
        ? 'text-blue-700 dark:text-blue-400'
        : 'text-slate-800 dark:text-slate-200';

  return (
    <section
      aria-label="التقدم البصري لطابور التحويل وتقدير وقت الانتهاء"
      className="rounded-xl bg-[#FBFBF9] dark:bg-[#0E1118] border border-slate-200 dark:border-[#232938] p-4 sm:p-5 space-y-4 animate-fadeIn"
    >
      {/* Header row with compact mode toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-200/80 dark:border-[#232938]">
        <div className="flex items-center gap-2">
          <PieChartIcon className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />
          <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100">
            مؤشر التقدم البصري وتقدير وقت الانتهاء
          </h4>
        </div>

        <div
          role="group"
          aria-label="عرض الرسم البياني الشريطي"
          className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#2A3142] bg-white dark:bg-[#141720] p-0.5 self-start sm:self-auto"
        >
          <button
            type="button"
            onClick={() => setBarViewMode('comparison')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              barViewMode === 'comparison'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <BarChart3 className="w-3 h-3" />
            <span>المحوّلة مقابل المتبقية</span>
          </button>
          <button
            type="button"
            onClick={() => setBarViewMode('breakdown')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
              barViewMode === 'breakdown'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <span>تفصيل الحالات</span>
          </button>
        </div>
      </div>

      {/* Main 12-col editorial visualization grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        {/* Column 1: Recharts Progress Ring */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center">
          <div className="relative w-full max-w-[200px] h-[176px]" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={[{ value: 1 }]}
                  dataKey="value"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={74}
                  startAngle={90}
                  endAngle={-270}
                  stroke="none"
                  isAnimationActive={false}
                  tooltipType="none"
                >
                  <Cell fill={ringTrackColor} />
                </Pie>
                <Pie
                  data={metrics.ringSegments}
                  dataKey="count"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={74}
                  startAngle={90}
                  endAngle={-270}
                  paddingAngle={metrics.ringSegments.length > 1 ? 2 : 0}
                  cornerRadius={4}
                  stroke="none"
                  isAnimationActive={false}
                  onClick={(_, idx) => {
                    const seg = metrics.ringSegments[idx];
                    if (seg) onChangeFilterTab(seg.filterTab);
                  }}
                >
                  {metrics.ringSegments.map((seg) => (
                    <Cell
                      key={seg.key}
                      fill={seg.color}
                      className="cursor-pointer outline-none"
                    />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip />} />
              </PieChart>
            </ResponsiveContainer>

            {/* Center KPI Overlay */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className={`text-2xl font-black tracking-tight tabular-nums leading-none ${statusTone}`}>
                {metrics.completionPercent}%
              </span>
              <span className="mt-1 text-[11px] font-bold text-slate-600 dark:text-slate-400 tabular-nums">
                {metrics.doneFiles} / {metrics.totalFiles} ملف
              </span>
            </div>
          </div>
        </div>

        {/* Column 2: Recharts Converted vs Remaining Bar Chart */}
        <div className="lg:col-span-4 flex flex-col justify-center">
          <div className="flex items-center justify-between mb-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <span>
              {barViewMode === 'comparison'
                ? 'مقارنة الملفات المحوّلة مقابل المتبقية'
                : 'توزيع الطابور حسب الحالة'}
            </span>
            <span className="tabular-nums">الإجمالي: {metrics.totalFiles}</span>
          </div>

          <div className="w-full h-[156px]" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={activeBarData}
                layout="vertical"
                margin={{ top: 6, right: 16, left: 4, bottom: 4 }}
                barCategoryGap={barViewMode === 'comparison' ? '28%' : '20%'}
              >
                <XAxis
                  type="number"
                  allowDecimals={false}
                  domain={[0, Math.max(1, metrics.totalFiles)]}
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  axisLine={{ stroke: isDark ? '#232938' : '#e2e8f0' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={76}
                  tick={{ fill: axisTickColor, fontSize: 11, fontWeight: 700 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                  content={<ChartTooltip />}
                />
                <Bar
                  dataKey="count"
                  radius={[0, 6, 6, 0]}
                  maxBarSize={barViewMode === 'comparison' ? 28 : 18}
                  isAnimationActive={false}
                  onClick={(entry) => {
                    const tab = (entry as unknown as BatchBarDatum)?.filterTab;
                    if (tab) onChangeFilterTab(tab);
                  }}
                >
                  {activeBarData.map((entry) => (
                    <Cell
                      key={entry.key}
                      fill={entry.color}
                      className="cursor-pointer"
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Column 3: Estimated Completion Time & Queue Telemetry */}
        <div className="lg:col-span-4 lg:border-r lg:border-slate-200/80 lg:dark:border-[#232938] lg:pr-5 space-y-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>الوقت المتوقع للانتهاء</span>
            </div>
            <div className={`text-base sm:text-lg font-black tabular-nums ${statusTone}`}>
              {metrics.etaSummary.label}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium tabular-nums">
              {metrics.etaSummary.caption}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 pt-2.5 border-t border-slate-200/80 dark:border-[#232938] text-[11px]">
            <div>
              <span className="block text-slate-500 dark:text-slate-400">الملفات المتبقية</span>
              <strong className="text-slate-900 dark:text-slate-100 font-extrabold tabular-nums">
                {metrics.remainingFiles} من {metrics.totalFiles}
              </strong>
            </div>

            <div>
              <span className="block text-slate-500 dark:text-slate-400">سرعة المعالجة</span>
              <strong className="text-slate-900 dark:text-slate-100 font-extrabold tabular-nums">
                {metrics.etaSummary.speedLabel}
              </strong>
            </div>

            <div>
              <span className="block text-slate-500 dark:text-slate-400">الحجم المُنجز / المتبقي</span>
              <strong className="text-slate-900 dark:text-slate-100 font-extrabold tabular-nums">
                {formatBytes(metrics.processedBytes)} / {formatBytes(metrics.remainingBytes)}
              </strong>
            </div>

            <div>
              <span className="block text-slate-500 dark:text-slate-400">الصفحات المحوّلة</span>
              <strong className="text-slate-900 dark:text-slate-100 font-extrabold tabular-nums">
                {metrics.totalConvertedPages > 0
                  ? `${metrics.totalConvertedPages.toLocaleString('ar-EG')} صفحة`
                  : '—'}
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Legend / Quick Status Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/80 dark:border-[#232938] text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          {metrics.breakdownBars.map((item) => {
            const isSelected = batchFilterTab === item.filterTab && item.count > 0;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onChangeFilterTab(isSelected ? 'all' : item.filterTab)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-colors cursor-pointer tabular-nums ${
                  isSelected
                    ? 'border-slate-900 dark:border-slate-200 bg-slate-900/5 dark:bg-slate-100/10 text-slate-900 dark:text-slate-100 font-bold'
                    : 'border-slate-200 dark:border-[#232938] bg-white dark:bg-[#141720] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 font-semibold'
                }`}
              >
                <span
                  className="inline-block w-2 h-2 rounded-xs shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span>{item.label}</span>
                <span className="text-slate-900 dark:text-slate-100 font-extrabold">
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>

        <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
          انقر على أي شريحة أو عمود لتصفية قائمة الملفات
        </span>
      </div>
    </section>
  );
};
