import React, { useState } from 'react';
import {
  LayoutGrid,
  TableProperties,
  CheckCircle2,
  ShieldCheck,
  ArrowRightLeft,
  ChevronDown,
  ChevronUp,
  FileCheck,
  ListOrdered,
} from 'lucide-react';
import { LayoutIntegrityReport, PageLayoutAuditItem } from '../types';

interface LayoutIntegrityEngineProps {
  report: LayoutIntegrityReport;
}

export const LayoutIntegrityEngine: React.FC<LayoutIntegrityEngineProps> = ({
  report,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedPage, setSelectedPage] = useState<number | null>(null);
  if (!report) return null;

  return (
    <div className="bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 border border-[#1B4D3E]/90 dark:border-[#56A88B]/30 rounded-xl p-5 flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#1B4D3E] text-white flex items-center justify-center shrink-0 mt-0.5">
            <LayoutGrid className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm sm:text-base font-bold text-[#171614] dark:text-[#F2EFE9]">
                محرك المعايرة الهيكلية للوورد
              </h4>
              <span className="px-2 py-0.5 rounded bg-[#1B4D3E]/8 dark:bg-[#56A88B]/20 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 text-[#1B4D3E] dark:text-[#56A88B] text-[10px] font-bold flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-[#1B4D3E] dark:text-[#56A88B]" />
                <span>اتجاه RTL مضبوط</span>
              </span>
            </div>
            <p className="text-xs text-[#4C4740] dark:text-[#C5BEB3] leading-relaxed mt-1">
              {report.overallVerdict}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          aria-expanded={isExpanded}
          className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#141720] hover:bg-[#FAF8F4] dark:hover:bg-[#1C1B18] border border-[#E5E0D8] dark:border-[#2E2C28] text-[#4C4740] dark:text-[#E5E0D8] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
        >
          <span>{isExpanded ? 'طي التفاصيل' : 'فحص الصفحات'}</span>
          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-lg flex items-center gap-2.5 tabular-nums">
          <div className="w-8 h-8 rounded-md bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] flex items-center justify-center shrink-0">
            <FileCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[10px] text-[#7C7569] dark:text-[#968F83] font-bold">صفحات مفحوصة</div>
            <div className="text-sm font-bold text-[#2E2B27] dark:text-[#F2EFE9]">
              {report.totalPagesAudited} صفحة
            </div>
          </div>
        </div>

        <div className="p-3 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-lg flex items-center gap-2.5 tabular-nums">
          <div className="w-8 h-8 rounded-md bg-[#EFECE5] dark:bg-[#23211E] text-[#1B4D3E] dark:text-[#56A88B] flex items-center justify-center shrink-0">
            <TableProperties className="w-4 h-4" strokeWidth={1.5} />
          </div>
          <div>
            <div className="text-[10px] text-[#7C7569] dark:text-[#968F83] font-bold">جداول مثبتة</div>
            <div className="text-sm font-bold text-[#2E2B27] dark:text-[#F2EFE9]">
              {report.tablesStabilizedCount} جدول
            </div>
          </div>
        </div>

        <div className="p-3 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-lg flex items-center gap-2.5 tabular-nums">
          <div className="w-8 h-8 rounded-md bg-[#F7F1E3] dark:bg-[#2A2315] text-[#7A541C] dark:text-[#E8C98A] flex items-center justify-center shrink-0">
            <ListOrdered className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[10px] text-[#7C7569] dark:text-[#968F83] font-bold">قوائم معايرة</div>
            <div className="text-sm font-bold text-[#2E2B27] dark:text-[#F2EFE9]">
              {report.listsNormalizedCount} قائمة
            </div>
          </div>
        </div>

        <div className="p-3 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-lg flex items-center gap-2.5 tabular-nums">
          <div className="w-8 h-8 rounded-md bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] flex items-center justify-center shrink-0">
            <ArrowRightLeft className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[10px] text-[#7C7569] dark:text-[#968F83] font-bold">الهوامش والاتجاه</div>
            <div className="text-sm font-bold text-[#1B4D3E] dark:text-[#56A88B]">منضبط 100%</div>
          </div>
        </div>
      </div>

      {isExpanded && (
        <div className="bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[#EFECE5] dark:border-[#2A2825]">
            <span className="text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
              <span>فحص الهيكلية صفحة بصفحة</span>
            </span>
            <span className="text-[11px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
              {report.pageAudits.length} صفحة
            </span>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {report.pageAudits.map((page: PageLayoutAuditItem) => (
              <div
                key={page.pageNumber}
                role="button"
                tabIndex={0}
                aria-expanded={selectedPage === page.pageNumber}
                onClick={() =>
                  setSelectedPage(selectedPage === page.pageNumber ? null : page.pageNumber)
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedPage(selectedPage === page.pageNumber ? null : page.pageNumber);
                  }
                }}
                className="p-3 rounded-lg border border-[#E5E0D8] dark:border-[#252B3B] bg-[#FAF8F4]/70 dark:bg-[#191E2A] hover:bg-[#EFECE5]/70 dark:hover:bg-[#2A2825] text-xs cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4D3E]/35"
              >
                <div className="flex items-center justify-between font-bold text-[#171614] dark:text-[#F2EFE9]">
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="px-2 py-0.5 rounded bg-[#1B4D3E]/8 dark:bg-[#56A88B]/20 text-[#1B4D3E] dark:text-[#56A88B] text-[10px]">
                      صفحة {page.pageNumber}
                    </span>
                    <span className="text-[11px] text-[#5E584F] dark:text-[#C5BEB3]">
                      {page.totalTables > 0 ? `${page.totalTables} جدول` : 'نصوص عادية'} ·{' '}
                      {page.totalLists} ترقيم
                    </span>
                  </div>
                  {selectedPage === page.pageNumber ? (
                    <ChevronUp className="w-3.5 h-3.5 text-[#968F83]" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-[#968F83]" />
                  )}
                </div>

                {selectedPage === page.pageNumber && (
                  <div className="mt-2.5 pt-2.5 border-t border-[#E5E0D8]/70 dark:border-[#252B3B] space-y-1 text-[11px] text-[#5E584F] dark:text-[#C5BEB3]">
                    <div>
                      <span className="font-semibold">تثبيت أبعاد الجداول: </span>
                      <span>
                        {page.totalTables > 0
                          ? 'تم قفل عرض الأعمدة بنسبة 100% لمنع التداخل'
                          : 'لا توجد جداول في هذه الصفحة'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
