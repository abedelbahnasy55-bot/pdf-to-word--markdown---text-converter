import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  Archive,
  ArrowUpLeft,
  RefreshCw,
} from 'lucide-react';
import type {
  AdminOverviewSummary,
  ConversionLogView,
  SystemHealthSnapshot,
  TrackedUserView,
} from '../../model/governance';
import {
  buildDashboardMetrics,
  type DailyMetricMode,
  type DashboardWindowDays,
  type TopUsersSortMode,
} from './dashboardMetrics';
import {
  formatDurationMs,
  formatFileSizeCompact,
  formatUptimeAr,
  getOperationLabelAr,
} from './adminFormatters';

interface AdminDashboardTabProps {
  summary: AdminOverviewSummary;
  users: TrackedUserView[];
  logs: ConversionLogView[];
  systemHealth?: SystemHealthSnapshot;
  isDark: boolean;
  onSelectUser: (clientId: string) => void;
  onOpenPrePublishArchive: () => void;
  onSyncPrePublish: () => Promise<void>;
  isSyncingPrePublish?: boolean;
}

export const AdminDashboardTab: React.FC<AdminDashboardTabProps> = ({
  summary,
  users,
  logs,
  systemHealth,
  isDark,
  onSelectUser,
  onOpenPrePublishArchive,
  onSyncPrePublish,
  isSyncingPrePublish = false,
}) => {
  const [windowDays, setWindowDays] = useState<DashboardWindowDays>(14);
  const [dailyMode, setDailyMode] = useState<DailyMetricMode>('conversions');
  const [topUsersSort, setTopUsersSort] = useState<TopUsersSortMode>('pages');

  const metrics = useMemo(
    () =>
      buildDashboardMetrics({
        summary,
        users,
        logs,
        windowDays,
        topUsersSort,
        isDark,
      }),
    [summary, users, logs, windowDays, topUsersSort, isDark]
  );

  const gridStroke = isDark ? '#232938' : '#E2E8F0';
  const axisTickColor = isDark ? '#94A3B8' : '#64748B';
  const tooltipBg = isDark ? '#0F131C' : '#FFFFFF';
  const tooltipBorder = isDark ? '#2A3142' : '#CBD5E1';
  const tooltipText = isDark ? '#F1F5F9' : '#0F172A';

  const prePublishPages = summary.prePublishPages ?? metrics.prePublishTotalPages;
  const prePublishCount = summary.prePublishConversions ?? metrics.prePublishLogs.length;
  const prePublishWords = summary.prePublishWords ?? metrics.prePublishTotalWords;
  const livePages = summary.livePages ?? Math.max(0, summary.totalPagesConverted - prePublishPages);
  const liveCount = summary.liveConversions ?? Math.max(0, summary.completedConversions - prePublishCount);
  const totalWords = summary.totalWordsConverted ?? 0;
  const totalBytes = summary.totalBytesProcessed ?? 0;
  const avgDurationMs = summary.avgDurationMs ?? 0;

  return (
    <div className="space-y-5">
      {/* Row 1: Executive KPI Hairline Strip (Single Elevation) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 border border-slate-200 dark:border-[#232938] rounded-xl bg-white dark:bg-[#141720] divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-slate-200 dark:divide-[#232938] overflow-hidden">
        <div className="p-4">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            إجمالي الصفحات المنشأة
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {summary.totalPagesConverted.toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-1.5 flex items-center gap-2 flex-wrap">
            <span>قبل النشر: {prePublishPages.toLocaleString('en-US')}</span>
            <span>·</span>
            <span>مباشر: {livePages.toLocaleString('en-US')}</span>
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            إجمالي الملفات المحولة
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {summary.totalConversions.toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-1.5 flex items-center gap-2 flex-wrap">
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
              {metrics.overallSuccessRate !== null ? `${metrics.overallSuccessRate}% نجاح` : '—'}
            </span>
            <span>·</span>
            <span>مكتمل {summary.completedConversions}</span>
            {summary.failedConversions > 0 && (
              <>
                <span>·</span>
                <span className="text-red-600 dark:text-red-400">فشل {summary.failedConversions}</span>
              </>
            )}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            إجمالي الكلمات وحجم الملفات
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {totalWords.toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-1.5 flex items-center gap-2 flex-wrap">
            <span>{formatFileSizeCompact(totalBytes)}</span>
            <span>·</span>
            <span>متوسط الزمن: {formatDurationMs(avgDurationMs)}</span>
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            المستخدمون والأمان
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {summary.totalUsers.toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-1.5 flex items-center gap-2 flex-wrap">
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
              نشط الآن: {summary.onlineRecentlyCount}
            </span>
            <span>·</span>
            <span>مقيد: {summary.blockedUsersCount}</span>
            {(summary.blockedIpsCount || 0) > 0 && (
              <>
                <span>·</span>
                <span className="text-red-600 dark:text-red-400">
                  IP محظور: {summary.blockedIpsCount}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            صحة الخادم والتخزين
          </div>
          <div className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1.5">
            {systemHealth ? formatUptimeAr(systemHealth.uptimeSeconds) : 'مستقر'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-1.5 flex items-center gap-2 flex-wrap" dir="ltr">
            {systemHealth ? (
              <>
                <span>RSS {systemHealth.memoryRssMb} MB</span>
                <span>·</span>
                <span>{systemHealth.nodeVersion}</span>
              </>
            ) : (
              <span>جاهز للعمل</span>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Pre-Publish Converted Documents Archive Summary */}
      <section className="bg-white dark:bg-[#141720] border border-slate-200 dark:border-[#232938] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232938] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Archive className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                سجل مستندات ما قبل النشر (الأرشيف المدمج)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {prePublishCount} مستند مُحوّل قبل النشر بإجمالي{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {prePublishPages.toLocaleString('en-US')} صفحة
              </strong>{' '}
              و{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {prePublishWords.toLocaleString('en-US')} كلمة
              </strong>{' '}
              ({formatFileSizeCompact(metrics.prePublishTotalBytes)}) — متاح دائماً بعد النشر السحابي دون فقدان.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => void onSyncPrePublish()}
              disabled={isSyncingPrePublish}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#2A3142] bg-[#FBFBF9] dark:bg-[#0E1118] hover:bg-slate-100 dark:hover:bg-[#1B202C] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingPrePublish ? 'animate-spin' : ''}`} />
              <span>التحقق والمزامنة</span>
            </button>
            <button
              type="button"
              onClick={onOpenPrePublishArchive}
              className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>عرض الأرشيف الكامل</span>
              <ArrowUpLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {metrics.prePublishLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            لا توجد سجلات قبل النشر محمّلة حالياً. اضغط «التحقق والمزامنة» لاستعادة أرشيف ما قبل النشر فوراً.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#FBFBF9] dark:bg-[#0E1118] border-b border-slate-200 dark:border-[#232938] text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">#</th>
                  <th className="py-2.5 px-4 font-semibold">اسم المستند</th>
                  <th className="py-2.5 px-4 font-semibold">الصفحات</th>
                  <th className="py-2.5 px-4 font-semibold">الكلمات</th>
                  <th className="py-2.5 px-4 font-semibold">الحجم</th>
                  <th className="py-2.5 px-4 font-semibold">الزمن</th>
                  <th className="py-2.5 px-4 font-semibold">المسار</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1F2533]">
                {metrics.prePublishLogs.slice(0, 8).map((doc, idx) => (
                  <tr
                    key={doc.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-[#191E2B] transition-colors"
                  >
                    <td className="py-2.5 px-4 text-slate-400 tabular-nums">{idx + 1}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-800 dark:text-slate-200 max-w-[300px] truncate" title={doc.fileName}>
                      {doc.fileName}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {doc.pagesCount.toLocaleString('en-US')}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 tabular-nums">
                      {doc.wordsCount.toLocaleString('en-US')}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 tabular-nums" dir="ltr">
                      {formatFileSizeCompact(doc.fileSize)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 tabular-nums">
                      {formatDurationMs(doc.durationMs)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400">
                      {getOperationLabelAr(doc.operation, doc.extractionMethod)}
                    </td>
                  </tr>
                ))}
              </tbody>
              {metrics.prePublishLogs.length > 8 && (
                <tfoot>
                  <tr className="bg-[#FBFBF9] dark:bg-[#0E1118] border-t border-slate-200 dark:border-[#232938]">
                    <td colSpan={7} className="py-2 px-4 text-center">
                      <button
                        type="button"
                        onClick={onOpenPrePublishArchive}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        عرض جميع مستندات ما قبل النشر ({metrics.prePublishLogs.length} ملف — {prePublishPages.toLocaleString('en-US')} صفحة)
                      </button>
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </section>

      {/* Row 3: Daily Activity Chart */}
      <section className="p-5 bg-white dark:bg-[#141720] border border-slate-200 dark:border-[#232938] rounded-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              النشاط اليومي خلال آخر {windowDays} يوماً
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {metrics.windowTotalConversions.toLocaleString('en-US')} عملية ·{' '}
              {metrics.windowTotalPages.toLocaleString('en-US')} صفحة مكتملة · اليوم:{' '}
              {summary.todayConversions} تحويل ({summary.todayPages} صفحة) · إجمالي مباشر:{' '}
              {liveCount} ملف
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center border border-slate-200 dark:border-[#232938] bg-[#FBFBF9] dark:bg-[#0E1118] p-0.5 rounded-lg text-[11px] font-semibold">
              {(
                [
                  { id: 'conversions', label: 'التحويلات' },
                  { id: 'pages', label: 'الصفحات' },
                  { id: 'breakdown', label: 'التصنيف' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDailyMode(m.id)}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    dailyMode === m.id
                      ? 'bg-white dark:bg-[#1E2433] text-slate-900 dark:text-slate-100'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex items-center border border-slate-200 dark:border-[#232938] bg-[#FBFBF9] dark:bg-[#0E1118] p-0.5 rounded-lg text-[11px] font-semibold">
              {([7, 14, 30] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setWindowDays(days)}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors tabular-nums ${
                    windowDays === days
                      ? 'bg-white dark:bg-[#1E2433] text-slate-900 dark:text-slate-100'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {days} يوم
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="h-[260px] w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            {dailyMode === 'breakdown' ? (
              <BarChart data={metrics.dailySeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    borderColor: tooltipBorder,
                    borderRadius: 10,
                    fontSize: 12,
                    color: tooltipText,
                    direction: 'rtl',
                  }}
                />
                <Bar dataKey="completed" name="مكتمل" stackId="a" fill={isDark ? '#22c55e' : '#16a34a'} radius={[0, 0, 0, 0]} />
                <Bar dataKey="failed" name="فشل" stackId="a" fill={isDark ? '#ef4444' : '#dc2626'} radius={[0, 0, 0, 0]} />
                <Bar dataKey="blocked" name="مرفوض / مقيد" stackId="a" fill={isDark ? '#f59e0b' : '#d97706'} radius={[4, 4, 0, 0]} />
              </BarChart>
            ) : (
              <AreaChart data={metrics.dailySeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="adminAreaBlue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="adminAreaEmerald" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    borderColor: tooltipBorder,
                    borderRadius: 10,
                    fontSize: 12,
                    color: tooltipText,
                    direction: 'rtl',
                  }}
                />
                {dailyMode === 'pages' ? (
                  <Area
                    type="monotone"
                    dataKey="pages"
                    name="الصفحات المحولة"
                    stroke="#059669"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#adminAreaEmerald)"
                    activeDot={{ r: 4 }}
                  />
                ) : (
                  <Area
                    type="monotone"
                    dataKey="total"
                    name="إجمالي العمليات"
                    stroke="#2563eb"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#adminAreaBlue)"
                    activeDot={{ r: 4 }}
                  />
                )}
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      </section>

      {/* Row 4: Top Users + Outcome Donut & Extraction Methods */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 p-5 bg-white dark:bg-[#141720] border border-slate-200 dark:border-[#232938] rounded-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                الأكثر نشاطاً وإنتاجية
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                اضغط على أي مستخدم لفتح ملف صلاحياته وحدوده مباشرة
              </p>
            </div>

            <div className="flex items-center border border-slate-200 dark:border-[#232938] bg-[#FBFBF9] dark:bg-[#0E1118] p-0.5 rounded-lg text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setTopUsersSort('pages')}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  topUsersSort === 'pages'
                    ? 'bg-white dark:bg-[#1E2433] text-slate-900 dark:text-slate-100'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                حسب الصفحات
              </button>
              <button
                type="button"
                onClick={() => setTopUsersSort('conversions')}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  topUsersSort === 'conversions'
                    ? 'bg-white dark:bg-[#1E2433] text-slate-900 dark:text-slate-100'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                حسب الملفات
              </button>
            </div>
          </div>

          {metrics.topUsers.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-[#232938] rounded-lg">
              لا توجد عمليات مسجلة بعد لعرض ترتيب المستخدمين.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="h-[220px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={metrics.topUsers}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: axisTickColor }}
                      tickLine={false}
                      axisLine={{ stroke: gridStroke }}
                    />
                    <YAxis
                      type="category"
                      dataKey="shortName"
                      width={116}
                      tick={{ fontSize: 11, fill: axisTickColor }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        borderColor: tooltipBorder,
                        borderRadius: 10,
                        fontSize: 12,
                        color: tooltipText,
                        direction: 'rtl',
                      }}
                    />
                    <Bar
                      dataKey={topUsersSort === 'pages' ? 'pages' : 'total'}
                      name={topUsersSort === 'pages' ? 'الصفحات' : 'التحويلات'}
                      fill={topUsersSort === 'pages' ? '#059669' : '#2563eb'}
                      radius={[0, 4, 4, 0]}
                      barSize={18}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-[#1F2533] border-t border-slate-100 dark:border-[#1F2533] pt-2">
                {metrics.topUsers.slice(0, 5).map((u, idx) => (
                  <button
                    key={u.clientId}
                    type="button"
                    onClick={() => onSelectUser(u.clientId)}
                    className="w-full py-2 px-1 flex items-center justify-between gap-2 text-right hover:bg-slate-50 dark:hover:bg-[#191E2B] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-[11px] font-bold text-slate-400 tabular-nums w-4">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {u.fullName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {u.deviceLabel}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] font-semibold tabular-nums shrink-0">
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {u.pages.toLocaleString('en-US')} صفحة
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">
                        {u.total} تحويل
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 p-5 bg-white dark:bg-[#141720] border border-slate-200 dark:border-[#232938] rounded-xl space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                جودة التنفيذ ومسارات الاستخراج
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                متوسط {metrics.avgPagesPerCompleted} صفحة لكل مستند مكتمل
              </p>
            </div>
            {metrics.overallSuccessRate !== null && (
              <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {metrics.overallSuccessRate}%
              </span>
            )}
          </div>

          {metrics.outcomeSlices.length === 0 ? (
            <div className="h-[180px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-[#232938] rounded-lg">
              لا توجد عمليات مسجلة بعد.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div className="h-[170px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={metrics.outcomeSlices}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={70}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {metrics.outcomeSlices.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        borderColor: tooltipBorder,
                        borderRadius: 10,
                        fontSize: 12,
                        color: tooltipText,
                        direction: 'rtl',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2">
                {metrics.outcomeSlices.map((slice) => (
                  <div
                    key={slice.key}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: slice.color }}
                      />
                      <span className="text-slate-700 dark:text-slate-300 truncate">
                        {slice.name}
                      </span>
                    </div>
                    <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                      {slice.value} ({slice.percentage}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {metrics.extractionMethods.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-[#232938] space-y-2.5">
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                توزيع محركات الاستخراج
              </div>
              {metrics.extractionMethods.map((m) => (
                <div key={m.key} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {m.label}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {m.count} ملف · {m.pages.toLocaleString('en-US')} صفحة ({m.percentage}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-[#0E1118] overflow-hidden">
                    <div
                      className="h-full bg-blue-600 dark:bg-blue-500 rounded-full"
                      style={{ width: `${Math.max(4, m.percentage)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
