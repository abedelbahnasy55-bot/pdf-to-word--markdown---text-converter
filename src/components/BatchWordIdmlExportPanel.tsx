import React, { useRef, useState } from 'react';
import { Upload, Download, Trash2, CheckCircle2, Loader2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  base64ToZipBlob,
  batchExportWordAndIdmlRequest,
  type BatchExportIdmlApiResponse,
} from '../api/docxStylingApi';
import { fileToBase64 } from '../api/docxNumberingApi';
import { safeDownloadBlob } from '../utils/fileDownloader';
import { recordCloudAnalyticsEvent } from '../utils/studioFirestoreStore';
import type {
  PageFormatId,
  ParagraphStyleRole,
  StyleRoleOverrideInput,
} from '../../shared/docxStylingCore';

interface BatchWordIdmlExportPanelProps {
  kitId: string;
  kitNameArabic: string;
  pageFormat: PageFormatId;
  cleanDirectFormatting: boolean;
  roleOverrides: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
  templateBase64?: string;
  templateRoleMap?: Partial<Record<ParagraphStyleRole, string>>;
  cloudUser: User | null;
  onNotify: (msg: string) => void;
}

export const BatchWordIdmlExportPanel: React.FC<BatchWordIdmlExportPanelProps> = ({
  kitId,
  kitNameArabic,
  pageFormat,
  cleanDirectFormatting,
  roleOverrides,
  templateBase64,
  templateRoleMap,
  cloudUser,
  onNotify,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BatchExportIdmlApiResponse | null>(null);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const valid = Array.from(list).filter((f) => f.name.toLowerCase().endsWith('.docx'));
    if (valid.length === 0) {
      setError('يرجى اختيار ملفات Word بامتداد .docx فقط.');
      return;
    }
    setError(null);
    setQueuedFiles((prev) => {
      const existingNames = new Set(prev.map((f) => f.name + '_' + f.size));
      const merged = [...prev];
      for (const f of valid) {
        if (merged.length >= 20) break;
        const key = f.name + '_' + f.size;
        if (!existingNames.has(key)) {
          merged.push(f);
          existingNames.add(key);
        }
      }
      return merged;
    });
  }

  async function handleRunBatch() {
    if (queuedFiles.length === 0) return;
    setError(null);
    setIsExporting(true);
    const t0 = Date.now();
    try {
      const encoded = await Promise.all(
        queuedFiles.map(async (f) => ({
          fileName: f.name,
          docxBase64: await fileToBase64(f),
        }))
      );
      const res = await batchExportWordAndIdmlRequest({
        files: encoded,
        packName: `${kitId}_${pageFormat}_pack`,
        kitId,
        targetApp: 'both',
        pageFormat,
        cleanDirectFormatting,
        roleOverrides: Object.keys(roleOverrides).length > 0 ? roleOverrides : undefined,
        templateBase64,
        templateRoleMap,
      });
      setResult(res);
      safeDownloadBlob(base64ToZipBlob(res.zipBase64), res.zipFileName);
      onNotify(
        `تم تصدير ${res.fileCount} ملفات Word و InDesign IDML في حزمة واحدة (متوسط الجاهزية ${res.avgReadinessPercent}%).`
      );
      void recordCloudAnalyticsEvent(cloudUser, {
        eventType: 'batch_idml_exported',
        kitId: res.kitId,
        paragraphsCount: res.totalParagraphs,
        readinessPercent: res.avgReadinessPercent,
        durationMs: Date.now() - t0,
      }).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تنفيذ التصدير المجمّع.');
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div
      dir="rtl"
      className="rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFECE5] dark:border-[#24221F] pb-3.5">
        <div className="space-y-0.5">
          <h3 className="font-editorial text-lg font-bold text-[#171614] dark:text-[#F2EFE9]">
            تصدير مجمّع لعدة فصول (Word + InDesign IDML)
          </h3>
          <p className="text-xs text-[#5E584F] dark:text-[#A19A8F]">
            تطبيق قالب «{kitNameArabic}» بمقاس {pageFormat} على حتى 20 ملف .docx دفعة واحدة وإنتاج أرشيف ZIP منظم للتسليم المباشر.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-[#D8D2C7] dark:border-[#32302B] bg-white dark:bg-[#1C1B18] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] text-xs font-semibold text-[#171614] dark:text-[#F2EFE9] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>إضافة فصول (.docx)</span>
          </button>

          <button
            type="button"
            disabled={isExporting || queuedFiles.length === 0}
            onClick={() => void handleRunBatch()}
            className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#1B4D3E] dark:bg-[#56A88B] disabled:opacity-50 text-white dark:text-[#0F1210] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
            ) : (
              <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
            )}
            <span>تصدير الكل ({queuedFiles.length})</span>
          </button>

          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".docx"
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {error && (
        <p className="text-xs text-[#9F2B1D] dark:text-[#E68A7C] bg-[#FAEEEB] dark:bg-[#2B1714] border border-[#E5B8AE] dark:border-[#5C2921] rounded-md p-3">
          {error}
        </p>
      )}

      {queuedFiles.length > 0 && (
        <div className="divide-y divide-[#EFECE5] dark:divide-[#24221F] border border-[#E5E0D8] dark:border-[#2A2825] rounded-md max-h-52 overflow-y-auto">
          {queuedFiles.map((file, idx) => (
            <div
              key={`${file.name}_${idx}`}
              className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
            >
              <span className="font-medium text-[#171614] dark:text-[#F2EFE9] truncate">
                {file.name}
              </span>
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono-code tabular-nums text-[11px] text-[#7C7569] dark:text-[#968F83]">
                  {Math.max(1, Math.round(file.size / 1024))} KB
                </span>
                <button
                  type="button"
                  aria-label={`إزالة ${file.name}`}
                  onClick={() => setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-[#7C7569] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {result && (
        <div className="space-y-2.5 pt-2 border-t border-[#EFECE5] dark:border-[#24221F]">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1B4D3E] dark:text-[#56A88B]">
              <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} />
              <span>اكتملت الحزمة: {result.zipFileName}</span>
            </span>
            <button
              type="button"
              onClick={() => safeDownloadBlob(base64ToZipBlob(result.zipBase64), result.zipFileName)}
              className="text-[#1B4D3E] dark:text-[#56A88B] font-semibold hover:underline cursor-pointer"
            >
              إعادة التنزيل
            </button>
          </div>
          <div className="overflow-x-auto border border-[#E5E0D8] dark:border-[#2A2825] rounded-md">
            <table className="w-full text-xs text-right">
              <thead className="bg-[#FAF8F4] dark:bg-[#141311] text-[#7C7569] dark:text-[#968F83] border-b border-[#E5E0D8] dark:border-[#2A2825]">
                <tr>
                  <th className="px-3 py-2 font-semibold">الفصل</th>
                  <th className="px-3 py-2 font-semibold">الفقرات</th>
                  <th className="px-3 py-2 font-semibold">تسطير الإعراب</th>
                  <th className="px-3 py-2 font-semibold">الجاهزية</th>
                  <th className="px-3 py-2 font-semibold">حزمة IDML</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] dark:divide-[#24221F]">
                {result.chapters.map((ch) => (
                  <tr key={ch.fileName}>
                    <td className="px-3 py-2 font-medium text-[#171614] dark:text-[#F2EFE9]">{ch.fileName}</td>
                    <td className="px-3 py-2 font-mono-code tabular-nums">{ch.paragraphsCount}</td>
                    <td className="px-3 py-2 font-mono-code tabular-nums">{ch.underlineRunsPreserved}</td>
                    <td className="px-3 py-2 font-mono-code tabular-nums font-semibold text-[#1B4D3E] dark:text-[#56A88B]">
                      {ch.readinessPercent}%
                    </td>
                    <td className="px-3 py-2 text-[#1B4D3E] dark:text-[#56A88B] font-semibold">
                      {ch.idmlValid ? 'سليمة' : 'تحتاج مراجعة'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
