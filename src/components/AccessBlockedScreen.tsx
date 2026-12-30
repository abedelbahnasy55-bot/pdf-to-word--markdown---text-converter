import React from 'react';
import { RefreshCw, ShieldAlert, Sun, Moon } from 'lucide-react';
import type { ThemeMode } from '../utils/theme';

interface AccessBlockedScreenProps {
  message: string;
  clientId?: string;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onRetryCheck: () => void;
  isChecking?: boolean;
}

export const AccessBlockedScreen: React.FC<AccessBlockedScreenProps> = ({
  message,
  clientId,
  theme,
  onToggleTheme,
  onRetryCheck,
  isChecking = false,
}) => {
  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#F6F4EF] dark:bg-[#111110] text-[#171614] dark:text-[#F2EFE9] flex flex-col items-center justify-center p-4 sm:p-6 transition-colors"
    >
      <div className="fixed top-4 left-4">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
          className="w-9 h-9 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#171B26] hover:bg-[#EFECE5] dark:hover:bg-[#2A2825] text-[#4C4740] dark:text-[#E8C98A] flex items-center justify-center transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      <div className="max-w-lg w-full p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#141720] border border-[#E5B8AE] dark:border-[#5C2921] shadow-sm space-y-5 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FAEEEB] dark:bg-[#2B1714] border border-[#E5B8AE] dark:border-[#5C2921] text-[#9F2B1D] dark:text-[#E68A7C] flex items-center justify-center">
          <ShieldAlert className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#171614] dark:text-[#F2EFE9] tracking-tight">
            الوصول إلى المنصة غير متاح حالياً
          </h1>
          <p className="text-sm text-[#5E584F] dark:text-[#C5BEB3] leading-relaxed whitespace-pre-wrap">
            {message ||
              'المنصة مقيدة أو متوقفة مؤقتاً من قِبل الإدارة. يرجى المحاولة لاحقاً أو مراجعة المشرف.'}
          </p>
        </div>

        {clientId && (
          <div className="p-3 rounded-xl bg-[#FAF8F4] dark:bg-[#141311] border border-[#E5E0D8] dark:border-[#2A2825] text-xs text-[#7C7569] dark:text-[#968F83] flex items-center justify-between gap-2">
            <span>معرّف الجلسة للمراجعة:</span>
            <code dir="ltr" className="font-mono font-bold text-[#4C4740] dark:text-[#E5E0D8]">
              {clientId}
            </code>
          </div>
        )}

        <button
          type="button"
          disabled={isChecking}
          onClick={onRetryCheck}
          className="w-full py-2.5 px-4 rounded-xl bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
          <span>{isChecking ? 'جاري التحقق...' : 'إعادة التحقق من حالة الوصول'}</span>
        </button>
      </div>
    </div>
  );
};
