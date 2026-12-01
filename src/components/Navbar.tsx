import React from 'react';
import { Sun, Moon, ArrowRight } from 'lucide-react';
import type { ThemeMode } from '../utils/theme';

interface NavbarProps {
  hasResult: boolean;
  onReset: () => void;
  savedCount?: number;
  onOpenHistory?: () => void;
  batchCount?: number;
  onOpenBatch?: () => void;
  isShowingBatch?: boolean;
  onRestorePreviousBatch?: () => void;
  onOpenSmartCompiler?: () => void;
  isShowingSmartCompiler?: boolean;
  onOpenNumberingStudio?: () => void;
  isShowingNumberingStudio?: boolean;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  activeServerJobsCount?: number;
  isAdminMode?: boolean;
  onExitAdmin?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  hasResult,
  onReset,
  savedCount = 0,
  onOpenHistory,
  batchCount = 0,
  onOpenBatch,
  isShowingBatch = false,
  onRestorePreviousBatch,
  onOpenSmartCompiler,
  isShowingSmartCompiler = false,
  onOpenNumberingStudio,
  isShowingNumberingStudio = false,
  theme = 'light',
  onToggleTheme,
  activeServerJobsCount = 0,
  isAdminMode = false,
  onExitAdmin,
}) => {
  const isConverterActive =
    !isAdminMode && !isShowingSmartCompiler && !isShowingNumberingStudio && !isShowingBatch;

  return (
    <header className="bg-[#FBFBF9]/95 dark:bg-[#0B0D12]/95 backdrop-blur-sm border-b border-slate-200/80 dark:border-[#1E2433] sticky top-0 z-30 transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        {/* Zone 1: Editorial Wordmark */}
        <button
          type="button"
          onClick={() => {
            if (isAdminMode && onExitAdmin) {
              onExitAdmin();
            } else {
              onReset();
            }
          }}
          className="flex items-baseline gap-2 cursor-pointer select-none shrink-0 text-right group"
        >
          <span className="font-bold text-slate-900 dark:text-slate-100 text-sm tracking-tight group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
            PDF Converter
          </span>
          {isAdminMode && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              · لوحة المشرف
            </span>
          )}
        </button>

        {/* Zone 2: Minimal Text Navigation */}
        {!isAdminMode && (
          <nav
            aria-label="التنقل الرئيسي"
            className="flex items-center gap-5 overflow-x-auto no-scrollbar h-full"
          >
            <button
              type="button"
              onClick={onReset}
              className={`h-full inline-flex items-center text-xs sm:text-sm font-medium border-b-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                isConverterActive
                  ? 'border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100 font-semibold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              التحويل
            </button>

            {batchCount > 0 && onOpenBatch && (
              <button
                id="btn-nav-batch-queue"
                type="button"
                onClick={onOpenBatch}
                className={`h-full inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium border-b-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap tabular-nums ${
                  isShowingBatch
                    ? 'border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100 font-semibold'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
                title="قائمة الدفعة النشطة"
              >
                <span>القائمة</span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">({batchCount})</span>
              </button>
            )}

            {onOpenNumberingStudio && (
              <button
                id="btn-nav-numbering-studio"
                type="button"
                onClick={onOpenNumberingStudio}
                className={`h-full inline-flex items-center text-xs sm:text-sm font-medium border-b-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                  isShowingNumberingStudio
                    ? 'border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100 font-semibold'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
                title="إزالة أو مطابقة ترقيم أي ملف Word مع PDF الأصلي"
              >
                ضبط الترقيم
              </button>
            )}

            {onOpenSmartCompiler && (
              <button
                id="btn-nav-smart-compiler"
                type="button"
                onClick={onOpenSmartCompiler}
                className={`h-full inline-flex items-center text-xs sm:text-sm font-medium border-b-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                  isShowingSmartCompiler
                    ? 'border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100 font-semibold'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
                title="استوديو التحرير وتجميع الكتب والامتحانات"
              >
                استوديو التجميع
              </button>
            )}

            {activeServerJobsCount > 0 && onOpenBatch && !isShowingBatch && (
              <button
                type="button"
                onClick={onOpenBatch}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer shrink-0 whitespace-nowrap tabular-nums"
                title="توجد مهام جارية في الخلفية على الخادم"
              >
                قيد المعالجة ({activeServerJobsCount})
              </button>
            )}
          </nav>
        )}

        {/* Zone 3: Contextual Actions & Theme */}
        <div className="flex items-center gap-2 shrink-0">
          {isAdminMode ? (
            onExitAdmin && (
              <button
                id="btn-exit-admin-mode"
                type="button"
                onClick={onExitAdmin}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-800 dark:text-slate-200 transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>العودة للتطبيق</span>
              </button>
            )
          ) : (
            <>
              {(!batchCount || batchCount === 0) && savedCount > 0 && onRestorePreviousBatch && (
                <button
                  id="btn-nav-fast-restore"
                  type="button"
                  onClick={onRestorePreviousBatch}
                  className="hidden md:inline-flex px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer shrink-0 tabular-nums"
                  title="استرجاع الملفات السابقة إلى الدفعة"
                >
                  استرجاع ({savedCount})
                </button>
              )}

              {hasResult && (
                <button
                  id="btn-convert-another"
                  type="button"
                  onClick={onReset}
                  className="px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-500/10 rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  ملف جديد
                </button>
              )}

              {savedCount > 0 && onOpenHistory && (
                <button
                  id="btn-open-history"
                  type="button"
                  onClick={onOpenHistory}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] hover:bg-slate-50 dark:hover:bg-[#191F2E] rounded-lg transition-colors cursor-pointer shrink-0 tabular-nums"
                  title="السجل المحفوظ"
                >
                  السجل ({savedCount})
                </button>
              )}
            </>
          )}

          {onToggleTheme && (
            <button
              id="btn-theme-toggle"
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
              title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
