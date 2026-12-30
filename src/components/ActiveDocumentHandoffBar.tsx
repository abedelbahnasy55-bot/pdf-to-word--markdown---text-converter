import React from 'react';
import {
  FileText,
  Type,
  ListOrdered,
  BookOpen,
  CheckCircle2,
  PackageCheck,
  X,
} from 'lucide-react';
import type { StudioViewId } from './Navbar';

export type ActiveDocSource = 'converter' | 'numbering' | 'compiler' | 'styles' | 'analytics' | 'upload';

export interface ActiveWorkspaceDocument {
  id: string;
  fileName: string;
  title: string;
  source: ActiveDocSource;
  docxBase64?: string;
  markdown?: string;
  wordsCount?: number;
  paragraphsCount?: number;
  readinessPercent?: number;
  kitId?: string;
  updatedAt: number;
}

interface ActiveDocumentHandoffBarProps {
  doc: ActiveWorkspaceDocument;
  activeView: StudioViewId;
  allowSmartCompiler: boolean;
  onHandoff: (target: StudioViewId) => void;
  onClear: () => void;
}

const SOURCE_LABELS: Record<ActiveDocSource, string> = {
  converter: 'المحوّل',
  numbering: 'الترقيم',
  compiler: 'التجميع',
  styles: 'الستايلات',
  analytics: 'الفحص',
  upload: 'ملف مرفوع',
};

export const ActiveDocumentHandoffBar: React.FC<ActiveDocumentHandoffBarProps> = ({
  doc,
  activeView,
  allowSmartCompiler,
  onHandoff,
  onClear,
}) => {
  const destinations: Array<{
    id: StudioViewId;
    label: string;
    icon: React.FC<{ className?: string; strokeWidth?: number }>;
    hidden?: boolean;
  }> = [
    { id: 'viewer', label: 'المعاينة', icon: FileText, hidden: !doc.markdown },
    { id: 'numbering', label: 'الترقيم', icon: ListOrdered },
    { id: 'styles', label: 'الستايلات و IDML', icon: Type },
    { id: 'factory', label: 'مصنع الكتاب', icon: PackageCheck },
    { id: 'compiler', label: 'التجميع', icon: BookOpen, hidden: !allowSmartCompiler || !doc.markdown },
    { id: 'analytics', label: 'الفحص والنشر', icon: CheckCircle2 },
  ];

  const visibleDestinations = destinations.filter((d) => !d.hidden);

  return (
    <div
      dir="rtl"
      className="bg-[#FAF8F4] dark:bg-[#151412] border-b border-[#E5E0D8] dark:border-[#2A2825] transition-colors"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-[11px] font-semibold text-[#1B4D3E] dark:text-[#56A88B] whitespace-nowrap shrink-0">
            الملف النشط
          </span>
          <span className="text-[#C8C1B6] dark:text-[#3A3732]" aria-hidden="true">
            |
          </span>
          <span
            className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9] truncate max-w-[180px] sm:max-w-[260px]"
            title={doc.fileName}
          >
            {doc.fileName}
          </span>
          <span className="hidden md:inline text-[11px] text-[#7C7569] dark:text-[#968F83] whitespace-nowrap tabular-nums">
            من {SOURCE_LABELS[doc.source]}
            {typeof doc.paragraphsCount === 'number' && doc.paragraphsCount > 0
              ? ` · ${doc.paragraphsCount} فقرة`
              : ''}
            {typeof doc.readinessPercent === 'number'
              ? ` · جاهزية ${doc.readinessPercent}%`
              : ''}
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
          <span className="hidden lg:inline text-[11px] text-[#7C7569] dark:text-[#968F83] ml-1 whitespace-nowrap">
            إرسال مباشر إلى:
          </span>
          {visibleDestinations.map((dest) => {
            const Icon = dest.icon;
            const isCurrent = activeView === dest.id;
            return (
              <button
                key={dest.id}
                type="button"
                onClick={() => onHandoff(dest.id)}
                disabled={isCurrent}
                className={`min-h-[32px] px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  isCurrent
                    ? 'bg-[#1B4D3E]/12 dark:bg-[#56A88B]/18 text-[#1B4D3E] dark:text-[#56A88B] border border-[#1B4D3E]/30 dark:border-[#56A88B]/35 cursor-default'
                    : 'bg-white dark:bg-[#1C1B18] border border-[#DDD7CD] dark:border-[#2E2C28] text-[#3C3832] dark:text-[#D9D4CB] hover:border-[#1B4D3E] dark:hover:border-[#56A88B] hover:text-[#1B4D3E] dark:hover:text-[#56A88B] cursor-pointer'
                }`}
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>{dest.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={onClear}
            title="إغلاق شريط الملف النشط"
            aria-label="إغلاق شريط الملف النشط"
            className="min-w-[30px] min-h-[30px] rounded-md text-[#7C7569] hover:text-[#171614] dark:hover:text-[#F2EFE9] hover:bg-[#EAE6DD] dark:hover:bg-[#22201D] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </div>
  );
};
