import React, { useState } from 'react';
import { Lock, Eye, EyeOff, ArrowLeft, Sun, Moon } from 'lucide-react';
import { setStoredTeamToken } from '../utils/apiClient';
import { verifyTeamPasscode } from '../api/teamAuthApi';
import type { ThemeMode } from '../utils/theme';

interface TeamAccessGateProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onAuthenticated: () => void;
}

export const TeamAccessGate: React.FC<TeamAccessGateProps> = ({
  theme,
  onToggleTheme,
  onAuthenticated,
}) => {
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setErrorMsg('يرجى إدخال رمز دخول الفريق للمتابعة.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const { ok, data } = await verifyTeamPasscode(trimmed, rememberDevice);
      if (!ok || !data?.success) {
        setErrorMsg(data?.error || 'رمز الدخول غير صحيح.');
        return;
      }
      if (data.sessionToken) {
        setStoredTeamToken(data.sessionToken);
      }
      onAuthenticated();
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم للتحقق من الرمز. حاول مرة أخرى.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#F6F4EF] dark:bg-[#111110] text-[#171614] dark:text-[#F2EFE9] flex flex-col justify-between px-4 py-6 transition-colors"
    >
      <div className="max-w-md w-full mx-auto flex items-center justify-between">
        <span className="text-sm font-bold tracking-tight text-[#171614] dark:text-[#F2EFE9]">
          PDF Converter
        </span>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
          className="w-9 h-9 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#141720] hover:bg-[#EFECE5] dark:hover:bg-[#1C2130] text-[#4C4740] dark:text-[#E8C98A] flex items-center justify-center transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      <div className="max-w-md w-full mx-auto bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="w-11 h-11 rounded-xl bg-[#EFECE5] dark:bg-[#1C1B18] border border-[#E5E0D8] dark:border-[#2E2C28] flex items-center justify-center text-[#2E2B27] dark:text-[#E5E0D8] mb-5">
          <Lock className="w-5 h-5" />
        </div>

        <h1 className="text-xl font-bold text-[#171614] dark:text-[#F2EFE9] mb-2">
          بوابة دخول الفريق
        </h1>
        <p className="text-sm text-[#5E584F] dark:text-[#968F83] leading-relaxed mb-6">
          أدخل رمز الوصول الخاص بالفريق لفتح منصة تحويل المستندات وتجميع الملفات دون الحاجة لتسجيل دخول بحساب شخصي.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="team-access-code-input"
              className="block text-xs font-bold text-[#4C4740] dark:text-[#C5BEB3] mb-1.5"
            >
              رمز دخول الفريق
            </label>
            <div className="relative">
              <input
                id="team-access-code-input"
                type={showCode ? 'text' : 'password'}
                autoComplete="current-password"
                autoFocus
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="أدخل رمز الفريق"
                dir="ltr"
                className="w-full px-3.5 py-2.5 pl-10 rounded-xl border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-[#171614] dark:text-[#F2EFE9] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/30 focus:border-[#1B4D3E]/25 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowCode((v) => !v)}
                aria-label={showCode ? 'إخفاء الرمز' : 'إظهار الرمز'}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#968F83] hover:text-[#4C4740] dark:hover:text-[#E5E0D8] p-1 cursor-pointer"
              >
                {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-[#5E584F] dark:text-[#968F83] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberDevice}
              onChange={(e) => setRememberDevice(e.target.checked)}
              className="w-4 h-4 rounded border-[#DDD7CD] dark:border-[#2E2C28] text-[#1B4D3E] focus:ring-[#1B4D3E]/35"
            />
            <span>تذكر هذا الجهاز لمدة 30 يوماً</span>
          </label>

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#FAEEEB] dark:bg-[#2B1714] border border-[#E5B8AE] dark:border-[#5C2921] text-xs font-semibold text-[#9F2B1D] dark:text-[#E68A7C]"
            >
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2.5 px-4 rounded-xl bg-[#1B4D3E] hover:bg-[#153D31] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
          >
            <span>{isSubmitting ? 'جاري التحقق...' : 'دخول إلى المنصة'}</span>
            {!isSubmitting && <ArrowLeft className="w-4 h-4" />}
          </button>
        </form>
      </div>

      <div className="max-w-md w-full mx-auto text-center text-xs text-[#968F83] dark:text-[#7C7569]">
        وصول محمي برمز الفريق · يعمل على جميع الأجهزة
      </div>
    </div>
  );
};
