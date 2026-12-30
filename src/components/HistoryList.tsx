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
    <section className="w-full max-w-4xl mx-auto mt-8 bg-white dark:bg-[#181715] border border-[#E5E0D8]/90 dark:border-[#2A2825] rounded-xl transition-colors">
      <div className="px-5 py-3.5 flex items-center justify-between border-b border-[#E5E0D8]/80 dark:border-[#2A2825]">
        <h3 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums">
          السجل المحفوظ ({items.length})
        </h3>

        {items.length > 1 && (
          confirmingClear ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#7C7569] dark:text-[#968F83]">تأكيد مسح كافة السجل؟</span>
              <button
                type="button"
                onClick={() => {
                  setConfirmingClear(false);
                  onClearAll();
                }}
                className="font-semibold text-[#9F2B1D] dark:text-[#E68A7C] hover:underline cursor-pointer"
              >
                نعم، مسح
              </button>
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                className="text-[#7C7569] hover:text-[#4C4740] dark:hover:text-[#C5BEB3] cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingClear(true)}
              className="text-xs font-medium text-[#7C7569] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] transition-colors cursor-pointer"
            >
              مسح السجل
            </button>
          )
        )}
      </div>

      <div className="divide-y divide-[#EFECE5] dark:divide-[#2A2825]">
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
              className="group px-5 py-3.5 hover:bg-[#FAF8F4]/70 dark:hover:bg-[#151A27] transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1B4D3E]/35"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-baseline gap-2">
                  <h4 className="text-xs sm:text-sm font-semibold text-[#171614] dark:text-[#F2EFE9] truncate group-hover:text-[#1B4D3E] dark:group-hover:text-[#56A88B] transition-colors">
                    {item.title || item.fileName}
                  </h4>
                  <span
                    className={`text-[11px] font-medium shrink-0 ${
                      item.isDownloaded
                        ? 'text-[#1B4D3E] dark:text-[#56A88B]'
                        : 'text-[#968F83] dark:text-[#7C7569]'
                    }`}
                  >
                    · {item.isDownloaded ? 'تم التنزيل' : 'جاهز'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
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
                  className="px-3 py-1.5 border border-[#E5E0D8] dark:border-[#2E2C28] hover:bg-[#171614] hover:text-white dark:hover:bg-[#1B4D3E] dark:hover:border-[#1B4D3E]/25 text-[#4C4740] dark:text-[#E5E0D8] rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isDownloading ? 'جاري التجهيز...' : 'تنزيل وورد'}
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(item);
                  }}
                  className="px-2.5 py-1.5 text-[#5E584F] dark:text-[#C5BEB3] hover:text-[#171614] dark:hover:text-[#F2EFE9] text-xs font-medium cursor-pointer"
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
                  className="p-1.5 text-[#968F83] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] transition-colors cursor-pointer"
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
