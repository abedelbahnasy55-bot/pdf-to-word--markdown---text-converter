import React from 'react';
import {
  Sun,
  Moon,
  ArrowRight,
  Home,
  FileText,
  Type,
  ListOrdered,
  BookOpen,
  BarChart3,
  History,
  Menu,
  X,
  Cloud,
  LogOut,
  PackageCheck,
} from 'lucide-react';
import type { ThemeMode } from '../utils/theme';

export type StudioViewId =
  | 'hub'
  | 'convert'
  | 'viewer'
  | 'styles'
  | 'factory'
  | 'numbering'
  | 'compiler'
  | 'analytics';

interface NavbarProps {
  activeView: StudioViewId;
  hasResult: boolean;
  onNavigate: (view: StudioViewId) => void;
  onReset: () => void;
  savedCount?: number;
  onOpenHistory?: () => void;
  batchCount?: number;
  allowSmartCompiler?: boolean;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  activeServerJobsCount?: number;
  isAdminMode?: boolean;
  onExitAdmin?: () => void;
  userEmail?: string | null;
  onSignInGoogle?: () => void;
  onSignOutGoogle?: () => void;
}

const VIEW_LABELS: Record<StudioViewId, string> = {
  hub: 'الرئيسية',
  convert: 'تحويل PDF والصور',
  viewer: 'معاينة المستند',
  styles: 'تجهيز ستايلات Word و InDesign',
  factory: 'مصنع الكتاب بضغطة واحدة',
  numbering: 'ضبط ومطابقة الترقيم',
  compiler: 'تجميع الكتب والامتحانات',
  analytics: 'التحليلات وفحص النشر',
};

export const Navbar: React.FC<NavbarProps> = ({
  activeView,
  hasResult,
  onNavigate,
  onReset,
  savedCount = 0,
  onOpenHistory,
  batchCount = 0,
  allowSmartCompiler = true,
  theme = 'light',
  onToggleTheme,
  activeServerJobsCount = 0,
  isAdminMode = false,
  onExitAdmin,
  userEmail,
  onSignInGoogle,
  onSignOutGoogle,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  // Exactly 5 core workspace destinations so both Desktop Top Bar and Mobile 5-slot Bottom Bar show 100% of them
  const workspaceNav: Array<{
    id: StudioViewId;
    label: string;
    shortLabel: string;
    icon: React.FC<{ className?: string; strokeWidth?: number }>;
    badge?: number;
    hidden?: boolean;
  }> = [
    {
      id: 'styles',
      label: 'الستايلات',
      shortLabel: 'ستايلات',
      icon: Type,
    },
    {
      id: 'factory',
      label: 'مصنع الكتاب',
      shortLabel: 'المصنع',
      icon: PackageCheck,
    },
    {
      id: 'convert',
      label: 'التحويل',
      shortLabel: 'تحويل',
      icon: FileText,
      badge: batchCount + activeServerJobsCount,
    },
    {
      id: 'numbering',
      label: 'الترقيم',
      shortLabel: 'ترقيم',
      icon: ListOrdered,
    },
    {
      id: 'compiler',
      label: 'التجميع',
      shortLabel: 'تجميع',
      icon: BookOpen,
      hidden: !allowSmartCompiler,
    },
    {
      id: 'analytics',
      label: 'التحليلات',
      shortLabel: 'تحليلات',
      icon: BarChart3,
    },
  ];

  const visibleNav = workspaceNav.filter((item) => !item.hidden);

  const isNavItemActive = (id: StudioViewId) => {
    if (activeView === id) return true;
    if (id === 'convert' && activeView === 'viewer') return true;
    return false;
  };

  return (
    <>
      <header
        dir="rtl"
        className="bg-[#F6F4EF]/95 dark:bg-[#111110]/95 backdrop-blur-sm border-b border-[#E5E0D8] dark:border-[#2A2825] sticky top-0 z-30 transition-colors"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Editorial Brand Wordmark (navigates Home) + Mobile Menu Trigger */}
          <div className="flex items-center gap-3 min-w-0 shrink-0">
            {!isAdminMode && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="فتح القائمة الجانبية"
                className="md:hidden min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-md text-[#5E584F] dark:text-[#A19A8F] hover:bg-[#EAE6DD] dark:hover:bg-[#1F1E1B] cursor-pointer"
              >
                {mobileMenuOpen ? (
                  <X className="w-5 h-5" strokeWidth={1.5} />
                ) : (
                  <Menu className="w-5 h-5" strokeWidth={1.5} />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isAdminMode && onExitAdmin) {
                  onExitAdmin();
                } else {
                  onNavigate('hub');
                }
              }}
              className="font-editorial text-lg sm:text-xl font-bold tracking-tight text-[#171614] dark:text-[#F2EFE9] hover:text-[#1B4D3E] dark:hover:text-[#56A88B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              استوديو النشر
            </button>

            {isAdminMode && (
              <span className="text-xs font-medium text-[#7C7569] dark:text-[#8E877C] whitespace-nowrap shrink-0">
                · لوحة المشرف
              </span>
            )}
          </div>

          {/* Zone 2: Single-Line Editorial Navigation Links (Desktop / Tablet) */}
          {!isAdminMode && (
            <nav
              aria-label="التنقل الرئيسي"
              className="hidden md:flex items-center gap-7 h-full overflow-x-auto no-scrollbar"
            >
              {visibleNav.map((item) => {
                const active = isNavItemActive(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className={`h-full inline-flex items-center gap-1.5 text-sm border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'border-[#1B4D3E] dark:border-[#56A88B] text-[#171614] dark:text-[#F2EFE9] font-semibold'
                        : 'border-transparent text-[#5E584F] dark:text-[#A19A8F] hover:text-[#171614] dark:hover:text-[#F2EFE9] font-medium'
                    }`}
                  >
                    <span>{item.label}</span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="text-[11px] font-mono-code tabular-nums text-[#1B4D3E] dark:text-[#56A88B]">
                        ({item.badge})
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Zone 3: Primary Utility Controls & Theme */}
          <div className="flex items-center gap-2 shrink-0">
            {isAdminMode ? (
              onExitAdmin && (
                <button
                  id="btn-exit-admin-mode"
                  type="button"
                  onClick={onExitAdmin}
                  className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-md border border-[#D8D2C7] dark:border-[#32302B] bg-white dark:bg-[#181715] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] text-[#171614] dark:text-[#F2EFE9] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>العودة للتطبيق</span>
                </button>
              )
            ) : (
              <>
                {hasResult && (
                  <button
                    id="btn-convert-another"
                    type="button"
                    onClick={onReset}
                    className="hidden sm:inline-flex min-h-[38px] items-center px-3 py-1.5 text-xs font-semibold text-[#1B4D3E] dark:text-[#56A88B] hover:bg-[#1B4D3E]/8 dark:hover:bg-[#56A88B]/10 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    ملف جديد
                  </button>
                )}

                {onOpenHistory && savedCount > 0 && (
                  <button
                    id="btn-open-history"
                    type="button"
                    onClick={onOpenHistory}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-[#3C3832] dark:text-[#D9D4CB] border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] rounded-md transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
                    title="السجل المحفوظ"
                  >
                    <History className="w-3.5 h-3.5 text-[#7C7569] dark:text-[#968F83]" strokeWidth={1.5} />
                    <span className="hidden sm:inline">السجل</span>
                    <span>({savedCount})</span>
                  </button>
                )}

                {userEmail ? (
                  onSignOutGoogle && (
                    <button
                      type="button"
                      onClick={onSignOutGoogle}
                      title={`مسجل بحساب ${userEmail} — اضغط لتسجيل الخروج`}
                      className="hidden lg:inline-flex min-h-[38px] items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] text-[#3C3832] dark:text-[#D9D4CB] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Cloud className="w-3.5 h-3.5 text-[#1B4D3E] dark:text-[#56A88B]" strokeWidth={1.5} />
                      <span className="max-w-[110px] truncate">{userEmail.split('@')[0]}</span>
                      <LogOut className="w-3 h-3 text-[#8A8275]" strokeWidth={1.5} />
                    </button>
                  )
                ) : (
                  onSignInGoogle && (
                    <button
                      type="button"
                      onClick={onSignInGoogle}
                      className="hidden lg:inline-flex min-h-[38px] items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[#171614] dark:bg-[#F2EFE9] hover:bg-[#2E2B27] dark:hover:bg-[#DFDBD2] text-[#F6F4EF] dark:text-[#141311] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Cloud className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>مزامنة</span>
                    </button>
                  )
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
                className="min-w-[38px] min-h-[38px] rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] text-[#5E584F] dark:text-[#C5BEB3] flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4" strokeWidth={1.5} />
                ) : (
                  <Moon className="w-4 h-4" strokeWidth={1.5} />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Contextual Breadcrumb Strip inside sub-workspaces */}
        {!isAdminMode && activeView !== 'hub' && (
          <div className="border-t border-[#EAE5DC] dark:border-[#23211E] bg-[#FAF8F4]/90 dark:bg-[#141311]/90">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 h-9 flex items-center justify-between text-xs text-[#7C7569] dark:text-[#968F83]">
              <div className="flex items-center gap-2 truncate">
                <button
                  type="button"
                  onClick={() => onNavigate('hub')}
                  className="hover:text-[#171614] dark:hover:text-[#F2EFE9] transition-colors cursor-pointer whitespace-nowrap"
                >
                  الرئيسية
                </button>
                <span aria-hidden="true">/</span>
                <span className="font-semibold text-[#171614] dark:text-[#F2EFE9] truncate">
                  {VIEW_LABELS[activeView]}
                </span>
              </div>
              {activeServerJobsCount > 0 && activeView !== 'convert' && (
                <button
                  type="button"
                  onClick={() => onNavigate('convert')}
                  className="text-[#1B4D3E] dark:text-[#56A88B] font-medium hover:underline cursor-pointer whitespace-nowrap tabular-nums"
                >
                  مهام الخلفية ({activeServerJobsCount})
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Mobile Drawer Overlay */}
      {!isAdminMode && mobileMenuOpen && (
        <div
          dir="rtl"
          className="md:hidden fixed inset-0 z-40 bg-black/45 backdrop-blur-xs"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] h-full bg-[#F6F4EF] dark:bg-[#141311] border-l border-[#E5E0D8] dark:border-[#2A2825] p-5 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#E5E0D8] dark:border-[#2A2825] pb-3">
                <span className="font-editorial font-bold text-[#171614] dark:text-[#F2EFE9] text-base">
                  استوديو النشر
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="إغلاق القائمة"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-md text-[#5E584F] dark:text-[#A19A8F]"
                >
                  <X className="w-4 h-4" strokeWidth={1.5} />
                </button>
              </div>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('hub');
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full min-h-[44px] px-3.5 rounded-md flex items-center gap-3 text-sm transition-colors cursor-pointer ${
                    activeView === 'hub'
                      ? 'bg-[#1B4D3E]/10 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] font-semibold'
                      : 'text-[#3C3832] dark:text-[#D9D4CB] hover:bg-[#EAE6DD] dark:hover:bg-[#1F1E1B]'
                  }`}
                >
                  <Home className="w-4 h-4" strokeWidth={1.5} />
                  <span>الرئيسية</span>
                </button>
                {visibleNav.map((item) => {
                  const Icon = item.icon;
                  const active = isNavItemActive(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onNavigate(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full min-h-[44px] px-3.5 rounded-md flex items-center justify-between text-sm transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1B4D3E]/10 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] font-semibold'
                          : 'text-[#3C3832] dark:text-[#D9D4CB] hover:bg-[#EAE6DD] dark:hover:bg-[#1F1E1B]'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4" strokeWidth={1.5} />
                        <span>{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="text-xs font-mono-code tabular-nums">{item.badge}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[#E5E0D8] dark:border-[#2A2825] pt-4 space-y-2">
              {userEmail ? (
                <button
                  type="button"
                  onClick={() => {
                    onSignOutGoogle?.();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] text-xs font-semibold text-[#3C3832] dark:text-[#D9D4CB] flex items-center justify-between"
                >
                  <span className="truncate">{userEmail}</span>
                  <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                </button>
              ) : (
                onSignInGoogle && (
                  <button
                    type="button"
                    onClick={() => {
                      onSignInGoogle();
                      setMobileMenuOpen(false);
                    }}
                    className="w-full min-h-[44px] px-4 rounded-md bg-[#171614] dark:bg-[#F2EFE9] text-[#F6F4EF] dark:text-[#141311] text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    <Cloud className="w-4 h-4" strokeWidth={1.5} />
                    <span>مزامنة قوالبك عبر Google</span>
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar — All 5 core workspaces accessible */}
      {!isAdminMode && (
        <nav
          dir="rtl"
          aria-label="تنقل سريع للجوال"
          className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#F6F4EF]/95 dark:bg-[#111110]/95 backdrop-blur-md border-t border-[#E5E0D8] dark:border-[#2A2825]"
        >
          <div
            className="grid h-14 items-center"
            style={{ gridTemplateColumns: `repeat(${visibleNav.length}, minmax(0, 1fr))` }}
          >
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = isNavItemActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                    active
                      ? 'text-[#1B4D3E] dark:text-[#56A88B] font-semibold'
                      : 'text-[#6E675C] dark:text-[#968F83]'
                  }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={1.5} />
                  <span className="text-[10px] leading-none whitespace-nowrap">
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </>
  );
};
