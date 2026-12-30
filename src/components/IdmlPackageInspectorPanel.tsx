import React from 'react';
import { CheckCircle2, XCircle, Download, X } from 'lucide-react';
import type { IdmlPackageInspectionReport } from '../../shared/docxPublishWorkbenchCore';

interface IdmlPackageInspectorPanelProps {
  fileName: string;
  report: IdmlPackageInspectionReport;
  onDownloadIdml?: () => void;
  onClose?: () => void;
}

export const IdmlPackageInspectorPanel: React.FC<IdmlPackageInspectorPanelProps> = ({
  fileName,
  report,
  onDownloadIdml,
  onClose,
}) => {
  const sizeKb = Math.max(1, Math.round(report.packageSizeBytes / 1024));

  return (
    <div
      dir="rtl"
      className="rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#EFECE5] dark:border-[#24221F] bg-[#FAF8F4] dark:bg-[#141311] flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            {report.valid ? (
              <CheckCircle2 className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B] shrink-0" strokeWidth={1.5} />
            ) : (
              <XCircle className="w-4 h-4 text-[#9F2B1D] dark:text-[#E68A7C] shrink-0" strokeWidth={1.5} />
            )}
            <h3 className="font-editorial text-base font-bold text-[#171614] dark:text-[#F2EFE9] truncate">
              فاحص حزمة InDesign IDML — {fileName}
            </h3>
          </div>
          <p className="text-xs text-[#5E584F] dark:text-[#A19A8F] tabular-nums">
            مقاس {report.pageFormat.toUpperCase()} ({report.pageWidthMm}×{report.pageHeightMm} مم / {Math.round(report.pageWidthPt)}×{Math.round(report.pageHeightPt)} pt) ·{' '}
            {report.pageBinding === 'RightToLeft' ? 'تجليد عربي RTL' : 'تجليد LTR'} · {report.packageEntriesCount} ملف داخلي ({sizeKb} KB)
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onDownloadIdml && (
            <button
              type="button"
              onClick={onDownloadIdml}
              className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#1B4D3E] dark:bg-[#56A88B] hover:opacity-90 text-white dark:text-[#0F1210] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>تنزيل IDML</span>
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق الفاحص"
              className="min-w-[36px] min-h-[36px] rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] flex items-center justify-center text-[#5E584F] dark:text-[#A19A8F] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          )}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Story Statistics Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'ستايلات الفقرات', value: report.paragraphStyles.length },
            { label: 'ستايلات الحروف', value: report.characterStyles.length },
            { label: 'فقرات القصة', value: report.storyStats.paragraphsCount },
            { label: 'آيات قرآنية', value: report.storyStats.quranParagraphsCount },
            { label: 'سطور الإعراب', value: report.storyStats.underlineRangesCount },
            { label: 'الجداول', value: report.storyStats.tablesCount },
          ].map((item) => (
            <div
              key={item.label}
              className="p-3 rounded-md border border-[#EFECE5] dark:border-[#24221F] bg-[#FAF8F4] dark:bg-[#141311]"
            >
              <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">{item.label}</p>
              <p className="text-lg font-bold font-mono-code tabular-nums text-[#171614] dark:text-[#F2EFE9] mt-0.5">
                {item.value}
              </p>
            </div>
          ))}
        </div>

        {/* XML Integrity Checks */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {report.integrityChecks.map((chk) => (
            <div
              key={chk.id}
              className="p-3 rounded-md border border-[#E5E0D8] dark:border-[#2A2825] flex items-start gap-2.5"
            >
              {chk.passed ? (
                <CheckCircle2 className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B] shrink-0 mt-0.5" strokeWidth={1.5} />
              ) : (
                <XCircle className="w-4 h-4 text-[#9F2B1D] dark:text-[#E68A7C] shrink-0 mt-0.5" strokeWidth={1.5} />
              )}
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">{chk.labelArabic}</p>
                <p className="text-[11px] text-[#5E584F] dark:text-[#A19A8F]">{chk.detailArabic}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Paragraph Styles Table */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
            ستايلات الفقرات المعرّفة في Resources/Styles.xml
          </h4>
          <div className="overflow-x-auto border border-[#E5E0D8] dark:border-[#2A2825] rounded-md">
            <table className="w-full text-xs text-right">
              <thead className="bg-[#FAF8F4] dark:bg-[#141311] text-[#7C7569] dark:text-[#968F83] border-b border-[#E5E0D8] dark:border-[#2A2825]">
                <tr>
                  <th className="px-3 py-2 font-semibold">اسم الستايل</th>
                  <th className="px-3 py-2 font-semibold">الخط</th>
                  <th className="px-3 py-2 font-semibold">الحجم / التباعد</th>
                  <th className="px-3 py-2 font-semibold">اللون</th>
                  <th className="px-3 py-2 font-semibold">الفقرات المرتبطة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] dark:divide-[#24221F]">
                {report.paragraphStyles.map((ps) => (
                  <tr key={ps.self} className="hover:bg-[#FAF8F4]/70 dark:hover:bg-[#1E1D1A]">
                    <td className="px-3 py-2 font-semibold text-[#171614] dark:text-[#F2EFE9] font-mono-code">
                      {ps.name}
                    </td>
                    <td className="px-3 py-2 text-[#5E584F] dark:text-[#A19A8F]">
                      {ps.fontFamily} ({ps.fontStyle})
                    </td>
                    <td className="px-3 py-2 font-mono-code tabular-nums text-[#5E584F] dark:text-[#A19A8F]">
                      {ps.pointSize}pt{ps.leadingPt ? ` / ${ps.leadingPt}pt` : ''}
                    </td>
                    <td className="px-3 py-2 font-mono-code text-[#5E584F] dark:text-[#A19A8F]">
                      {ps.fillColorHex ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-3 h-3 rounded-xs border border-black/15 inline-block"
                            style={{ backgroundColor: ps.fillColorHex }}
                          />
                          <span>{ps.fillColorHex}</span>
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono-code tabular-nums font-semibold text-[#1B4D3E] dark:text-[#56A88B]">
                      {ps.usageCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Character Styles & Swatches */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-2">
            <h4 className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
              ستايلات الحروف (CharacterStyles)
            </h4>
            <div className="overflow-x-auto border border-[#E5E0D8] dark:border-[#2A2825] rounded-md">
              <table className="w-full text-xs text-right">
                <thead className="bg-[#FAF8F4] dark:bg-[#141311] text-[#7C7569] dark:text-[#968F83] border-b border-[#E5E0D8] dark:border-[#2A2825]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">الاسم</th>
                    <th className="px-3 py-2 font-semibold">الخصائص</th>
                    <th className="px-3 py-2 font-semibold">عدد المواضع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5] dark:divide-[#24221F]">
                  {report.characterStyles.map((cs) => (
                    <tr key={cs.self}>
                      <td className="px-3 py-2 font-mono-code font-semibold text-[#171614] dark:text-[#F2EFE9]">
                        {cs.name}
                      </td>
                      <td className="px-3 py-2 text-[#5E584F] dark:text-[#A19A8F]">
                        {cs.fontFamily}
                        {cs.underline ? ' · تسطير' : ''}
                        {cs.bold ? ' · عريض' : ''}
                      </td>
                      <td className="px-3 py-2 font-mono-code tabular-nums text-[#1B4D3E] dark:text-[#56A88B] font-semibold">
                        {cs.usageCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-3">
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
                الخطوط وعينات الألوان
              </h4>
              <p className="text-xs text-[#5E584F] dark:text-[#A19A8F] leading-relaxed">
                {report.fontFamilies.join(' · ') || '—'}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {report.colorSwatches
                  .filter((sw) => sw.hex)
                  .slice(0, 14)
                  .map((sw) => (
                    <div
                      key={sw.name}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-[#E5E0D8] dark:border-[#2A2825] text-[11px] font-mono-code text-[#3C3832] dark:text-[#D9D4CB]"
                    >
                      <span
                        className="w-3 h-3 rounded-xs border border-black/15"
                        style={{ backgroundColor: sw.hex || '#000000' }}
                      />
                      <span>{sw.hex}</span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
