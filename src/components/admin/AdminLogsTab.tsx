import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  Check,
  Download,
  FileJson,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ConversionLogView,
  ConversionOrigin,
  ConversionStatus,
  TrackedUserView,
} from '../../model/governance';
import { CustomSelect } from '../ui/CustomSelect';
import {
  formatAdminDateTime,
  formatDurationMs,
  formatFileSizeCompact,
  getConversionStatusView,
  getOperationLabelAr,
  getOriginView,
} from './adminFormatters';

interface AdminLogsTabProps {
  logs: ConversionLogView[];
  users: TrackedUserView[];
  initialUserFilter?: string;
  initialOriginFilter?: 'all' | ConversionOrigin;
  onClearLogs: (clientId?: string) => Promise<void>;
  onImportLogs: (items: Array<Record<string, unknown>>) => Promise<void>;
  onSyncPrePublish: () => Promise<void>;
  onSelectUser: (clientId: string) => void;
  isBusy: boolean;
}

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'كل الحالات' },
  { value: 'completed', label: 'مكتمل' },
  { value: 'failed', label: 'فشل' },
  { value: 'blocked', label: 'مرفوض (مقيد)' },
  { value: 'processing', label: 'جاري التنفيذ' },
  { value: 'paused', label: 'متوقف مؤقتاً' },
];

function escapeCsvCell(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export const AdminLogsTab: React.FC<AdminLogsTabProps> = ({
  logs,
  users,
  initialUserFilter = 'all',
  initialOriginFilter = 'all',
  onClearLogs,
  onImportLogs,
  onSyncPrePublish,
  onSelectUser,
  isBusy,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ConversionStatus>('all');
  const [userFilter, setUserFilter] = useState<string>(initialUserFilter);
  const [originFilter, setOriginFilter] = useState<'all' | ConversionOrigin>(initialOriginFilter);
  const [confirmClear, setConfirmClear] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    setUserFilter(initialUserFilter || 'all');
  }, [initialUserFilter]);

  React.useEffect(() => {
    setOriginFilter(initialOriginFilter || 'all');
  }, [initialOriginFilter]);

  const userNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of users) {
      map.set(u.clientId, u.displayName || `زائر ${u.clientId.slice(0, 8)}`);
    }
    return map;
  }, [users]);

  const userSelectOptions = useMemo(
    () => [
      { value: 'all', label: 'كل المستخدمين' },
      ...users.map((u) => ({
        value: u.clientId,
        label: u.displayName || `زائر ${u.clientId.slice(0, 8)} (${u.lastIp})`,
      })),
    ],
    [users]
  );

  const originCounts = useMemo(() => {
    let pre = 0;
    let live = 0;
    for (const l of logs) {
      if (l.origin === 'pre_publish') pre += 1;
      else live += 1;
    }
    return { all: logs.length, pre_publish: pre, live };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (originFilter === 'pre_publish' && l.origin !== 'pre_publish') return false;
      if (originFilter === 'live' && l.origin === 'pre_publish') return false;
      if (statusFilter !== 'all' && l.status !== statusFilter) return false;
      if (userFilter !== 'all' && l.clientId !== userFilter) return false;
      if (!q) return true;
      const uName = (userNameMap.get(l.clientId) || '').toLowerCase();
      return (
        l.fileName.toLowerCase().includes(q) ||
        l.clientId.toLowerCase().includes(q) ||
        l.ip.toLowerCase().includes(q) ||
        l.deviceLabel.toLowerCase().includes(q) ||
        l.operation.toLowerCase().includes(q) ||
        uName.includes(q) ||
        (l.errorMessage || '').toLowerCase().includes(q) ||
        (l.blockReason || '').toLowerCase().includes(q)
      );
    });
  }, [logs, originFilter, statusFilter, userFilter, search, userNameMap]);

  const filteredTotals = useMemo(() => {
    let pages = 0;
    let words = 0;
    let bytes = 0;
    let durationSum = 0;
    let durationCount = 0;

    for (const l of filteredLogs) {
      if (l.status === 'completed') {
        pages += Math.max(0, l.pagesCount || 0);
        words += Math.max(0, l.wordsCount || 0);
        if ((l.durationMs || 0) > 0) {
          durationSum += l.durationMs;
          durationCount += 1;
        }
      }
      if (l.status !== 'blocked') {
        bytes += Math.max(0, l.fileSize || 0);
      }
    }

    return {
      files: filteredLogs.length,
      pages,
      words,
      bytes,
      avgDurationMs: durationCount > 0 ? Math.round(durationSum / durationCount) : 0,
    };
  }, [filteredLogs]);

  const handleExportCsv = () => {
    const headers = [
      'التاريخ',
      'المصدر',
      'المستخدم',
      'معرف المستخدم',
      'IP',
      'الجهاز',
      'اسم الملف',
      'الحجم',
      'العملية',
      'الحالة',
      'الصفحات',
      'الكلمات',
      'المدة',
      'ملاحظات / سبب الرفض',
    ];
    const rows = filteredLogs.map((l) => [
      formatAdminDateTime(l.startedAt),
      getOriginView(l.origin).label,
      userNameMap.get(l.clientId) || l.clientId,
      l.clientId,
      l.ip,
      l.deviceLabel,
      l.fileName,
      formatFileSizeCompact(l.fileSize),
      getOperationLabelAr(l.operation, l.extractionMethod),
      getConversionStatusView(l.status).label,
      String(l.pagesCount || 0),
      String(l.wordsCount || 0),
      formatDurationMs(l.durationMs),
      l.blockReason || l.errorMessage || '',
    ]);

    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `conversion-archive-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      totals: filteredTotals,
      items: filteredLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `conversion-archive-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const items = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.items)
        ? parsed.items
        : Array.isArray(parsed?.conversionLogs)
        ? parsed.conversionLogs
        : null;
      if (!items || items.length === 0) {
        setImportError('الملف لا يحتوي على مصفوفة سجلات صالحة للاستيراد.');
        return;
      }
      await onImportLogs(items);
    } catch {
      setImportError('تعذر قراءة ملف JSON. يرجى التحقق من سلامة الصيغة.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Live Filtered Totals Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl bg-white dark:bg-[#141720] divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[#E5E0D8] dark:divide-[#2A2825] overflow-hidden">
        <div className="p-3.5">
          <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">السجلات في العرض</div>
          <div className="text-lg font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums mt-0.5">
            {filteredTotals.files.toLocaleString('en-US')}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">مجموع الصفحات</div>
          <div className="text-lg font-bold text-[#1B4D3E] dark:text-[#56A88B] tabular-nums mt-0.5">
            {filteredTotals.pages.toLocaleString('en-US')}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">مجموع الكلمات</div>
          <div className="text-lg font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums mt-0.5">
            {filteredTotals.words.toLocaleString('en-US')}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">حجم الملفات</div>
          <div className="text-lg font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums mt-0.5" dir="ltr">
            {formatFileSizeCompact(filteredTotals.bytes)}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">متوسط مدة التحويل</div>
          <div className="text-lg font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums mt-0.5">
            {formatDurationMs(filteredTotals.avgDurationMs)}
          </div>
        </div>
      </div>

      {/* Main Archive & Logs Table Card */}
      <section className="bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#E5E0D8] dark:border-[#2A2825] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Origin Segmented Filter */}
            <div className="flex items-center border border-[#E5E0D8] dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] p-0.5 rounded-lg text-xs font-semibold">
              {(
                [
                  { id: 'all', label: `الكل (${originCounts.all})` },
                  { id: 'pre_publish', label: `أرشيف ما قبل النشر (${originCounts.pre_publish})` },
                  { id: 'live', label: `التحويلات المباشرة (${originCounts.live})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOriginFilter(tab.id)}
                  className={`px-3 py-1 rounded-md cursor-pointer transition-colors tabular-nums ${
                    originFilter === tab.id
                      ? 'bg-white dark:bg-[#2A2825] text-[#171614] dark:text-[#F2EFE9]'
                      : 'text-[#7C7569] dark:text-[#968F83] hover:text-[#2E2B27] dark:hover:text-[#E5E0D8]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void onSyncPrePublish()}
                className="px-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] hover:bg-[#EFECE5] dark:hover:bg-[#1C1B18] text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>استعادة أرشيف ما قبل النشر</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleImportJsonFile(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] hover:bg-[#EFECE5] dark:hover:bg-[#1C1B18] text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>استيراد JSON</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredLogs.length === 0}
                className="px-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] hover:bg-[#EFECE5] dark:hover:bg-[#1C1B18] text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>

              <button
                type="button"
                onClick={handleExportJson}
                disabled={filteredLogs.length === 0}
                className="px-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] hover:bg-[#EFECE5] dark:hover:bg-[#1C1B18] text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <FileJson className="w-3.5 h-3.5" />
                <span>JSON</span>
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  disabled={isBusy || logs.length === 0}
                  onClick={() => setConfirmClear(true)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#E5B8AE] dark:border-[#5C2921] text-xs font-semibold text-[#9F2B1D] dark:text-[#E68A7C] hover:bg-[#FAEEEB] dark:hover:bg-[#3A1F1A] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>مسح</span>
                </button>
              ) : (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      await onClearLogs(userFilter === 'all' ? undefined : userFilter);
                      setConfirmClear(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#9F2B1D] hover:bg-[#9F2B1D] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>تأكيد</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] text-[11px] font-semibold text-[#5E584F] dark:text-[#C5BEB3] cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              )}
            </div>
          </div>

          {importError && (
            <div className="p-2.5 rounded-lg bg-[#FAEEEB] dark:bg-[#2B1714] border border-[#E5B8AE] dark:border-[#5C2921] text-xs text-[#9F2B1D] dark:text-[#E68A7C] font-semibold">
              {importError}
            </div>
          )}

          {/* Filter Row */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            <div className="md:col-span-6 relative">
              <Search className="w-3.5 h-3.5 text-[#968F83] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث باسم المستند، المستخدم، IP، المحرك، أو رسالة الخطأ..."
                className="w-full pr-9 pl-3 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs text-[#171614] dark:text-[#F2EFE9] focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/30"
              />
            </div>

            <div className="md:col-span-3">
              <CustomSelect
                value={statusFilter}
                options={STATUS_FILTER_OPTIONS}
                onChange={(v) => setStatusFilter(v as 'all' | ConversionStatus)}
                ariaLabel="تصفية حسب الحالة"
              />
            </div>

            <div className="md:col-span-3">
              <CustomSelect
                value={userFilter}
                options={userSelectOptions}
                onChange={setUserFilter}
                ariaLabel="تصفية حسب المستخدم"
              />
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#F6F4EF] dark:bg-[#141311] border-b border-[#E5E0D8] dark:border-[#2A2825] text-[#7C7569] dark:text-[#968F83]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">التاريخ</th>
                <th className="py-2.5 px-3 font-semibold">المستند</th>
                <th className="py-2.5 px-3 font-semibold">المصدر</th>
                <th className="py-2.5 px-3 font-semibold">المستخدم</th>
                <th className="py-2.5 px-3 font-semibold">الصفحات</th>
                <th className="py-2.5 px-3 font-semibold">الكلمات</th>
                <th className="py-2.5 px-3 font-semibold">الزمن</th>
                <th className="py-2.5 px-3 font-semibold">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5] dark:divide-[#1F2533]">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-[#7C7569] dark:text-[#968F83]">
                    لا توجد سجلات مطابقة لمعايير التصفية الحالية.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((l) => {
                  const statusView = getConversionStatusView(l.status);
                  const originView = getOriginView(l.origin);
                  return (
                    <tr
                      key={l.id}
                      className="hover:bg-[#FAF8F4]/70 dark:hover:bg-[#191E2B] transition-colors align-top"
                    >
                      <td className="py-2.5 px-3 text-[11px] text-[#7C7569] dark:text-[#968F83] whitespace-nowrap tabular-nums">
                        {formatAdminDateTime(l.startedAt)}
                      </td>
                      <td className="py-2.5 px-3 max-w-[260px]">
                        <div className="font-semibold text-[#171614] dark:text-[#F2EFE9] truncate" title={l.fileName}>
                          {l.fileName}
                        </div>
                        <div className="text-[10px] text-[#7C7569] dark:text-[#968F83] flex items-center gap-1.5 mt-0.5">
                          <span dir="ltr" className="tabular-nums">{formatFileSizeCompact(l.fileSize)}</span>
                          <span>·</span>
                          <span className="truncate">{getOperationLabelAr(l.operation, l.extractionMethod)}</span>
                        </div>
                        {(l.blockReason || l.errorMessage) && (
                          <div className="text-[10px] text-[#9F2B1D] dark:text-[#E68A7C] mt-1 line-clamp-2">
                            {l.blockReason || l.errorMessage}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${originView.badgeClass}`}
                        >
                          {originView.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectUser(l.clientId)}
                          className="font-semibold text-[#1B4D3E] dark:text-[#56A88B] hover:underline cursor-pointer text-right block"
                        >
                          {userNameMap.get(l.clientId) || l.clientId}
                        </button>
                        <div className="text-[10px] text-[#7C7569] dark:text-[#968F83] font-mono" dir="ltr">
                          {l.ip}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-bold text-[#171614] dark:text-[#F2EFE9] whitespace-nowrap tabular-nums">
                        {l.pagesCount > 0 ? l.pagesCount.toLocaleString('en-US') : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-[#4C4740] dark:text-[#C5BEB3] whitespace-nowrap tabular-nums">
                        {l.wordsCount > 0 ? l.wordsCount.toLocaleString('en-US') : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-[#5E584F] dark:text-[#968F83] whitespace-nowrap tabular-nums">
                        {formatDurationMs(l.durationMs)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${statusView.badgeClass}`}
                        >
                          {statusView.label}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
