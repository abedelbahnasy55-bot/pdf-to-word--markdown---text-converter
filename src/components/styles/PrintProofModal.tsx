import React, { useRef } from 'react';
import { Printer, Download, X } from 'lucide-react';
import { safeDownloadBlob } from '../../utils/fileDownloader';

interface PrintProofModalProps {
  open: boolean;
  title: string;
  fileName: string;
  html: string;
  pageCount: number;
  spreadCount: number;
  pageFormat: string;
  onClose: () => void;
}

export const PrintProofModal: React.FC<PrintProofModalProps> = ({
  open,
  title,
  fileName,
  html,
  pageCount,
  spreadCount,
  pageFormat,
  onClose,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  if (!open) return null;

  const handlePrintPdf = () => {
    try {
      const win = iframeRef.current?.contentWindow;
      if (win) {
        win.focus();
        win.print();
      }
    } catch {
      // Fallback: download HTML proof if browser blocks frame printing
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      safeDownloadBlob(blob, fileName || 'print_proof.html');
    }
  };

  const handleDownloadHtml = () => {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    safeDownloadBlob(blob, fileName || 'print_proof.html');
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-[#111110]/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="معاينة إثبات الطباعة PDF"
    >
      <div className="w-full max-w-6xl h-[90vh] rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9] truncate">
              إثبات الطباعة — {title}
            </h3>
            <p className="text-[11px] text-[#6E675C] dark:text-[#968F83] tabular-nums">
              {pageCount} صفحة · {spreadCount} مواجهة متقابلة · مقاس {pageFormat}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="min-h-[36px] px-3.5 rounded-md bg-[#1B4D3E] dark:bg-[#56A88B] text-[#F6F4EF] dark:text-[#111110] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-95"
            >
              <Printer className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>طباعة / حفظ كـ PDF</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="min-h-[36px] px-3 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#1F1D1A] text-xs font-medium text-[#171614] dark:text-[#F2EFE9] inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#EFECE5] dark:hover:bg-[#272420]"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>تنزيل HTML</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق معاينة الطباعة"
              className="w-9 h-9 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#1F1D1A] text-[#5E584F] dark:text-[#A19A8F] flex items-center justify-center cursor-pointer hover:text-[#171614] dark:hover:text-[#F2EFE9]"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <iframe
          ref={iframeRef}
          title={`Print Proof - ${title}`}
          srcDoc={html}
          sandbox="allow-modals allow-same-origin"
          className="flex-1 w-full bg-[#E8E3D9] border-0"
        />
      </div>
    </div>
  );
};
