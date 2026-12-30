import React, { useEffect, useState } from 'react';
import {
  X,
  Clock,
  Download,
  Trash2,
  FileText,
  CheckCircle2,
  AlertCircle,
  Layers,
} from 'lucide-react';
import { SavedConversion } from '../types';
import { downloadDocx } from '../utils/docxExporter';

interface HistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: SavedConversion[];
  onSelect: (item: SavedConversion) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onMarkDownloaded: (id: string) => void;
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  isOpen,
  onClose,
  items,
  onSelect,
  onDelete,
  onClearAll,
  onMarkDownloaded,
}) => {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const formatDate = (ts: number) => {
    const d = new Date(ts);
    return `${d.toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}`;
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
      console.error('Download failed', err);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="الملفات المحفوظة والسابقة"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-[#171614]/50 backdrop-blur-xs transition-opacity"
      />

      <div className="absolute inset-y-0 left-0 max-w-md w-full bg-white dark:bg-[#141720] border-r border-[#E5E0D8] dark:border-[#2A2825] shadow-2xl flex flex-col z-10">
        <div className="p-4 border-b border-[#EFECE5] dark:border-[#2A2825] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
                الملفات المحفوظة والسابقة
              </h3>
              <p className="text-xs text-[#968F83] dark:text-[#7C7569] tabular-nums">
                {items.length} ملفات جاهزة للتحميل والاستعراض
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق قائمة الملفات المحفوظة"
            className="p-1.5 rounded-lg text-[#968F83] hover:text-[#5E584F] dark:hover:text-[#E5E0D8] hover:bg-[#EFECE5] dark:hover:bg-[#1C1B18] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {items.length === 0 ? (
            <div className="text-center py-16 space-y-3">
              <div className="w-12 h-12 rounded-full bg-[#EFECE5] dark:bg-[#1C1B18] text-[#968F83] mx-auto flex items-center justify-center">
                <FileText className="w-6 h-6" />
              </div>
              <p className="text-sm text-[#7C7569] dark:text-[#968F83] font-medium">
                لا توجد ملفات سابقة محفوظة بعد
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                aria-label={`استعراض ${item.title || item.fileName}`}
                onClick={() => {
                  onSelect(item);
                  onClose();
                }}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelect(item);
                    onClose();
                  }
                }}
                className="group border border-[#E5E0D8] dark:border-[#2A2825] hover:border-[#1B4D3E]/25 dark:hover:border-[#1B4D3E]/60 rounded-xl p-3.5 bg-white dark:bg-[#191E2A] transition-colors cursor-pointer space-y-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4D3E]/35"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-xs sm:text-sm font-bold text-[#2E2B27] dark:text-[#F2EFE9] truncate group-hover:text-[#1B4D3E] dark:group-hover:text-[#56A88B]">
                      {item.title || item.fileName}
                    </h4>
                    <p className="text-[11px] text-[#968F83] dark:text-[#7C7569] truncate">
                      {item.fileName}
                    </p>
                  </div>

                  {item.isDownloaded ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 text-[10px] shrink-0 font-medium">
                      <CheckCircle2 className="w-3 h-3" />
                      تم التنزيل
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F7F1E3] dark:bg-[#2A2315] text-[#7A541C] dark:text-[#E8C98A] border border-[#DFC99B] dark:border-[#5C4A22] text-[10px] shrink-0 font-medium">
                      <AlertCircle className="w-3 h-3" />
                      جاهز
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#968F83] dark:text-[#7C7569] pt-1 border-t border-[#EFECE5] dark:border-[#2A2825] tabular-nums">
                  <div className="flex items-center gap-2">
                    <span>{formatDate(item.timestamp)}</span>
                    {item.totalPages && item.totalPages > 1 && (
                      <span className="flex items-center gap-0.5 text-[#5E584F] dark:text-[#C5BEB3]">
                        · <Layers className="w-3 h-3 text-[#1B4D3E]" /> {item.totalPages} ص
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => handleQuickDocxDownload(e, item)}
                      disabled={downloadingId === item.id}
                      className="px-2.5 py-1 bg-[#1B4D3E] text-white hover:bg-[#153D31] rounded-md text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>تنزيل وورد</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(item.id);
                      }}
                      className="p-1 text-[#C5BEB3] dark:text-[#7C7569] hover:text-[#9F2B1D] rounded-md hover:bg-[#FAEEEB] dark:hover:bg-[#3A1F1A] transition-colors cursor-pointer"
                      title="حذف"
                      aria-label={`حذف ${item.title || item.fileName}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="p-3 border-t border-[#EFECE5] dark:border-[#2A2825] bg-[#FAF8F4] dark:bg-[#11141C] flex items-center justify-between gap-2">
            {confirmingClear ? (
              <div className="flex items-center gap-2.5 text-xs">
                <span className="text-[#5E584F] dark:text-[#C5BEB3]">مسح الكل؟</span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingClear(false);
                    onClearAll();
                  }}
                  className="font-semibold text-[#9F2B1D] dark:text-[#E68A7C] hover:underline cursor-pointer"
                >
                  تأكيد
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
                className="text-xs text-[#9F2B1D] dark:text-[#E68A7C] hover:underline font-medium flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                مسح السجل
              </button>
            )}
            <span className="text-[11px] text-[#968F83] dark:text-[#7C7569]">
              محفوظة محلياً
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
