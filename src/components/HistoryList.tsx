import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { SavedConversion } from '../types';
import { downloadDocx } from '../utils/docxExporter';
import { formatBytes } from '../utils/historyStorage';

interface HistoryListProps {
  items: SavedConversion[];
  onSelect: (item: SavedConversion) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onMarkDownloaded: (id: string) => void;
}

export const HistoryList: React.FC<HistoryListProps> = ({
  items,
  onSelect,
  onDelete,
  onClearAll,
  onMarkDownloaded,
}) => {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);

  if (items.length === 0) {
    return null;
  }

  const formatDate = (ts: number) => {
    const d = new Date(ts);
    const now = new Date();
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();

    const timeStr = d.toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
    });

    if (isToday) {
      return `اليوم، ${timeStr}`;
    }
    return `${d.toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' })}، ${timeStr}`;
  };

  const handleQuickDocxDownload = async (e: React.MouseEvent, item: SavedConversion) => {
    e.stopPropagation();
    setDownloadingId(item.id);
    try {
      const isRtl = item.result.textDirection === 'rtl';
      const baseName = (item.fileName || item.result.title || 'document').replace(/\.[^/.]+$/, '');
      await downloadDocx(
        {
          title: item.result.title,
          markdown: item.result.markdown,
          isRtl,
        },
        `${baseName}.docx`
      );
      onMarkDownloaded(item.id);
    } catch (err) {
      console.error('Quick download failed', err);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <section className="w-full max-w-4xl mx-auto mt-8 bg-white dark:bg-[#111520] border border-slate-200/90 dark:border-[#1E2433] rounded-xl transition-colors">
      <div className="px-5 py-3.5 flex items-center justify-between border-b border-slate-200/80 dark:border-[#1E2433]">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
          السجل المحفوظ ({items.length})
        </h3>

        {items.length > 1 && (
          confirmingClear ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">تأكيد مسح كافة السجل؟</span>
              <button
                type="button"
                onClick={() => {
                  setConfirmingClear(false);
                  onClearAll();
                }}
                className="font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
              >
                نعم، مسح
              </button>
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                className="text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingClear(true)}
              className="text-xs font-medium text-slate-500 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
            >
              مسح السجل
            </button>
          )
        )}
      </div>

      <div className="divide-y divide-slate-100 dark:divide-[#1E2433]">
        {items.map((item) => {
          const isDownloading = downloadingId === item.id;

          return (
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              aria-label={`معاينة ${item.title || item.fileName}`}
              onClick={() => onSelect(item)}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onSelect(item);
                }
              }}
              className="group px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-[#151A27] transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-baseline gap-2">
                  <h4 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors">
                    {item.title || item.fileName}
                  </h4>
                  <span
                    className={`text-[11px] font-medium shrink-0 ${
                      item.isDownloaded
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    · {item.isDownloaded ? 'تم التنزيل' : 'جاهز'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span className="truncate max-w-[220px]">{item.fileName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDate(item.timestamp)}</span>
                  {item.totalPages && item.totalPages > 1 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{item.totalPages} صفحة</span>
                    </>
                  )}
                  {item.fileSize && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(item.fileSize)}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={(e) => handleQuickDocxDownload(e, item)}
                  disabled={isDownloading}
                  className="px-3 py-1.5 border border-slate-200 dark:border-[#262E40] hover:bg-slate-900 hover:text-white dark:hover:bg-blue-600 dark:hover:border-blue-600 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isDownloading ? 'جاري التجهيز...' : 'تنزيل وورد'}
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(item);
                  }}
                  className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 text-xs font-medium cursor-pointer"
                >
                  معاينة
                </button>

                <button
                  type="button"
                  title="حذف من السجل"
                  aria-label={`حذف ${item.title || item.fileName} من السجل`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(item.id);
                  }}
                  className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
