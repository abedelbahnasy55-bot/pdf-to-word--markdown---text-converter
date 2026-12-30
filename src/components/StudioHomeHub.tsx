import React from 'react';
import { Cloud, Upload } from 'lucide-react';
import type { SavedConversion } from '../types';
import type { ServerJobMeta } from '../model/jobs';
import type { SavedStylePreset } from '../utils/studioFirestoreStore';

export type StudioDestination =
  | 'hub'
  | 'convert'
  | 'styles'
  | 'factory'
  | 'numbering'
  | 'compiler'
  | 'analytics';

interface StudioHomeHubProps {
  savedItems: SavedConversion[];
  serverJobs: ServerJobMeta[];
  savedPresets: SavedStylePreset[];
  allowSmartCompiler: boolean;
  isSignedIn: boolean;
  userDisplayName?: string | null;
  onNavigate: (dest: StudioDestination) => void;
  onQuickOpenSavedForViewer: (item: SavedConversion) => void;
  onQuickOpenSavedForStyles: (item: SavedConversion) => void;
  onQuickSelectPreset: (preset: SavedStylePreset) => void;
  onSignInGoogle: () => void;
}

export const StudioHomeHub: React.FC<StudioHomeHubProps> = ({
  savedItems,
  serverJobs,
  savedPresets,
  allowSmartCompiler,
  isSignedIn,
  userDisplayName,
  onNavigate,
  onQuickOpenSavedForViewer,
  onQuickOpenSavedForStyles,
  onQuickSelectPreset,
  onSignInGoogle,
}) => {
  const activeJobs = serverJobs.filter((j) => j.status === 'running');
  const recentSaved = savedItems.slice(0, 5);

  const tasks: Array<{
    id: StudioDestination;
    numeral: string;
    category: string;
    title: string;
    subtitle: string;
    meta: string;
    ctaLabel: string;
    featured?: boolean;
    hidden?: boolean;
  }> = [
    {
      id: 'styles',
      numeral: '٠١',
      category: 'تجهيز التصميم والنشر',
      title: 'تجهيز ستايلات Word و InDesign',
      subtitle:
        'ارفع أي ملف Word خام ليُصنّف تلقائياً إلى ستايلات فقرات وأحرف حقيقية (Paragraph & Character Styles) جاهزة للطباعة أو الاستيراد المباشر في Adobe InDesign مع معاينة حية ورفع قالبك الخاص.',
      meta: 'Word Styles · InDesign Mapping · قوالب .docx و .dotx',
      ctaLabel: 'الدخول إلى استوديو الستايلات',
      featured: true,
    },
    {
      id: 'factory',
      numeral: '٠٢',
      category: 'خط الإنتاج المتكامل',
      title: 'مصنع الكتاب بضغطة واحدة',
      subtitle:
        'أضف فصول كتابك مرة واحدة ليُصلح الترقيم ويطبّق الستايلات ويفحص الجودة ويصدّر حزمة Word و InDesign IDML وإثبات الطباعة PDF مع حفظ مشاريعك وسجل الإصدارات.',
      meta: 'Word + IDML + PDF Proof · مشاريع محفوظة سحابياً',
      ctaLabel: 'فتح مصنع الكتاب',
    },
    {
      id: 'convert',
      numeral: '٠٣',
      category: 'تفريغ وتحويل المستندات',
      title: 'تحويل PDF والصور إلى Word',
      subtitle:
        'تفريغ حرفي كامل لملفات PDF والكتب المصورة إلى مستندات Word منسقة مع حفظ الآيات القرآنية بالرسم العثماني وخطوط الإعراب والمعادلات واستمرار المهام في الخلفية.',
      meta: 'نقل حرفي كامل · مهام خلفية · تصدير ثنائي اللغة',
      ctaLabel: 'البدء بتحويل ملفاتك',
    },
    {
      id: 'numbering',
      numeral: '٠٤',
      category: 'تدقيق ومطابقة البنية',
      title: 'ضبط ومطابقة الترقيم',
      subtitle:
        'إزالة الترقيم المزدوج والتلقائي المتعارض داخل ملفات Word، أو مطابقة الترقيم حرفياً مع ملف PDF الأصلي مع معاينة الفروقات قبل التنزيل.',
      meta: 'إزالة الترقيم المزدوج · مطابقة PDF · قواعد مخصصة',
      ctaLabel: 'فتح أداة ضبط الترقيم',
    },
    {
      id: 'compiler',
      numeral: '٠٥',
      category: 'التحرير والانتقاء',
      title: 'تجميع الكتب والامتحانات',
      subtitle:
        'بحث دلالي دقيق داخل عدة كتب وملازم واستخلاص الدروس أو الأسئلة المختارة في مستند واحد منسق وجاهز للطباعة.',
      meta: 'بحث دلالي · استخلاص انتقائي · تصدير موحد',
      ctaLabel: 'فتح استوديو التجميع',
      hidden: !allowSmartCompiler,
    },
  ];

  const visibleTasks = tasks.filter((t) => !t.hidden);

  return (
    <div dir="rtl" className="w-full space-y-10 pb-10">
      {/* Editorial Masthead */}
      <section className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6 border-b border-[#DED8CE] dark:border-[#2A2825] pb-7">
        <div className="space-y-2.5 max-w-2xl">
          <p className="text-xs font-medium tracking-wide text-[#7C7569] dark:text-[#968F83]">
            دار تجهيز المستندات العربية وثنائية اللغة
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-bold tracking-tight text-[#171614] dark:text-[#F2EFE9] leading-tight">
            اختر المهمة التي تريد إنجازها
          </h1>
          <p className="text-sm sm:text-[15px] text-[#5E584F] dark:text-[#A8A196] leading-relaxed">
            أدوات التحويل، بناء ستايلات Word و Adobe InDesign، ضبط الترقيم، وفحص جاهزية النشر — مرتبة في مساحة عمل هادئة ومباشرة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('analytics')}
            className="min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-md border border-[#D8D2C7] dark:border-[#32302B] bg-white dark:bg-[#181715] hover:border-[#171614] dark:hover:border-[#8E877C] text-[#171614] dark:text-[#F2EFE9] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            التحليلات وفحص النشر
          </button>

          {!isSignedIn ? (
            <button
              type="button"
              onClick={onSignInGoogle}
              className="min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-md bg-[#171614] dark:bg-[#F2EFE9] hover:bg-[#2E2B27] dark:hover:bg-[#DFDBD2] text-[#F6F4EF] dark:text-[#141311] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Cloud className="w-4 h-4" strokeWidth={1.5} />
              <span>مزامنة قوالبك سحابياً</span>
            </button>
          ) : (
            <span className="text-xs font-medium text-[#5E584F] dark:text-[#A19A8F] px-2">
              الحساب المتصل: {userDisplayName || 'حسابك السحابي'}
            </span>
          )}
        </div>
      </section>

      {/* Active Background Jobs Notice (Only when running) */}
      {activeJobs.length > 0 && (
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 rounded-lg border border-[#1B4D3E]/30 dark:border-[#56A88B]/30 bg-[#1B4D3E]/[0.05] dark:bg-[#56A88B]/[0.08]">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums">
              توجد {activeJobs.length} مهام تحويل تعمل حالياً في الخلفية على الخادم
            </p>
            <p className="text-xs text-[#5E584F] dark:text-[#A8A196]">
              يمكنك متابعة التقدم أو تجهيز ستايلات ملف آخر في الوقت نفسه.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('convert')}
            className="min-h-[40px] px-4 py-2 text-xs font-semibold rounded-md bg-[#1B4D3E] dark:bg-[#56A88B] hover:opacity-90 text-white dark:text-[#0F1210] transition-opacity cursor-pointer whitespace-nowrap shrink-0"
          >
            متابعة المهام الجارية
          </button>
        </section>
      )}

      {/* Primary 4 Editorial Task Plates (Zero decorative icon boxes, typographic numerals) */}
      <section aria-label="المهام الرئيسية" className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {visibleTasks.map((task) => (
          <button
            key={task.id}
            type="button"
            onClick={() => onNavigate(task.id)}
            className={`group text-right p-6 sm:p-7 rounded-lg border transition-colors duration-150 cursor-pointer flex flex-col justify-between gap-7 bg-white dark:bg-[#181715] ${
              task.featured
                ? 'border-[#D5CEC2] dark:border-[#34322D] border-t-2 border-t-[#1B4D3E] dark:border-t-[#56A88B] hover:border-[#1B4D3E] dark:hover:border-[#56A88B]'
                : 'border-[#E5E0D8] dark:border-[#2A2825] hover:border-[#9E9689] dark:hover:border-[#4D4942]'
            }`}
          >
            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-4 border-b border-[#F0ECE4] dark:border-[#24221F] pb-3">
                <span className="text-xs font-medium text-[#7C7569] dark:text-[#968F83]">
                  {task.category}
                </span>
                <span
                  className={`font-editorial text-2xl leading-none tabular-nums ${
                    task.featured
                      ? 'text-[#1B4D3E] dark:text-[#56A88B]'
                      : 'text-[#B5AEA2] dark:text-[#4E4A43] group-hover:text-[#171614] dark:group-hover:text-[#D9D4CB]'
                  }`}
                >
                  {task.numeral}
                </span>
              </div>

              <div className="space-y-2">
                <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#171614] dark:text-[#F2EFE9] group-hover:text-[#1B4D3E] dark:group-hover:text-[#56A88B] transition-colors">
                  {task.title}
                </h2>
                <p className="text-sm text-[#5E584F] dark:text-[#A8A196] leading-relaxed">
                  {task.subtitle}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-[#F0ECE4] dark:border-[#24221F] flex items-center justify-between gap-3">
              <span className="text-xs text-[#8A8275] dark:text-[#7E786E] truncate">
                {task.meta}
              </span>
              <span
                className={`text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  task.featured
                    ? 'text-[#1B4D3E] dark:text-[#56A88B]'
                    : 'text-[#171614] dark:text-[#F2EFE9] group-hover:text-[#1B4D3E] dark:group-hover:text-[#56A88B]'
                }`}
              >
                {task.ctaLabel} ←
              </span>
            </div>
          </button>
        ))}
      </section>

      {/* Secondary Row: Recent Documents + Saved Designer Presets */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-1">
        {/* Recent Workspace Documents */}
        <div className="lg:col-span-7 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-3 border-b border-[#EFECE5] dark:border-[#24221F] pb-3">
            <h3 className="font-editorial text-lg font-bold text-[#171614] dark:text-[#F2EFE9]">
              أحدث المستندات المحفوظة
            </h3>
            <span className="text-xs text-[#7C7569] dark:text-[#968F83] tabular-nums">
              {savedItems.length} مستند
            </span>
          </div>

          {recentSaved.length === 0 ? (
            <div className="py-8 text-center space-y-4">
              <p className="text-sm text-[#5E584F] dark:text-[#A19A8F] max-w-md mx-auto leading-relaxed">
                لا توجد مستندات محفوظة بعد. ابدأ برفع ملف Word لتجهيز ستايلاته، أو تحويل ملف PDF جديد.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('styles')}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold rounded-md bg-[#171614] dark:bg-[#F2EFE9] hover:bg-[#2E2B27] dark:hover:bg-[#DFDBD2] text-[#F6F4EF] dark:text-[#141311] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>رفع ملف Word لتجهيز الستايلات</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('convert')}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold rounded-md border border-[#D8D2C7] dark:border-[#32302B] text-[#171614] dark:text-[#F2EFE9] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] transition-colors cursor-pointer"
                >
                  تحويل PDF جديد
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#F0ECE4] dark:divide-[#24221F]">
              {recentSaved.map((item) => (
                <div
                  key={item.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-semibold text-[#171614] dark:text-[#F2EFE9] truncate">
                      {item.fileName || item.result?.title || 'مستند محفوظ'}
                    </p>
                    <p className="text-xs text-[#7C7569] dark:text-[#968F83] tabular-nums">
                      {item.result?.totalPages || 1} صفحة ·{' '}
                      {new Date(item.timestamp).toLocaleDateString('ar-EG', {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onQuickOpenSavedForStyles(item)}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md border border-[#1B4D3E]/35 dark:border-[#56A88B]/40 text-[#1B4D3E] dark:text-[#56A88B] hover:bg-[#1B4D3E]/8 dark:hover:bg-[#56A88B]/20 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      تجهيز ستايلات
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickOpenSavedForViewer(item)}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] text-[#3C3832] dark:text-[#D9D4CB] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      معاينة
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Saved Designer Style Presets */}
        <div className="lg:col-span-5 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-3 border-b border-[#EFECE5] dark:border-[#24221F] pb-3">
            <h3 className="font-editorial text-lg font-bold text-[#171614] dark:text-[#F2EFE9]">
              قوالب الستايلات المحفوظة
            </h3>
            <span className="text-xs text-[#7C7569] dark:text-[#968F83] tabular-nums">
              {savedPresets.length} قالب
            </span>
          </div>

          {savedPresets.length === 0 ? (
            <div className="py-7 space-y-4 text-center">
              <p className="text-xs sm:text-sm text-[#5E584F] dark:text-[#A19A8F] leading-relaxed">
                احفظ إعدادات خطوطك وأسماء ستايلات InDesign المفضلة هنا لتطبيقها بنقرة واحدة على كل الكتب والمذكرات القادمة.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('styles')}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold rounded-md border border-[#D8D2C7] dark:border-[#32302B] text-[#171614] dark:text-[#F2EFE9] hover:bg-[#EFECE5] dark:hover:bg-[#22201D] transition-colors cursor-pointer"
              >
                إنشاء أول قالب ستايلات
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#F0ECE4] dark:divide-[#24221F]">
              {savedPresets.slice(0, 5).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onQuickSelectPreset(preset)}
                  className="w-full py-3 text-right flex items-center justify-between gap-3 hover:bg-[#FAF8F4] dark:hover:bg-[#1E1D1A] px-2 -mx-2 rounded-md transition-colors cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-semibold text-[#171614] dark:text-[#F2EFE9] truncate">
                      {preset.name}
                    </p>
                    <p className="text-xs text-[#7C7569] dark:text-[#968F83]">
                      {preset.targetApp === 'both'
                        ? 'Word + InDesign'
                        : preset.targetApp === 'indesign'
                        ? 'Adobe InDesign'
                        : 'Microsoft Word'}{' '}
                      · {preset.pageFormat} · {preset.source === 'cloud' ? 'محفوظ سحابياً' : 'محلي'}
                    </p>
                  </div>
                  <span className="text-xs text-[#7C7569] dark:text-[#968F83] shrink-0">←</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
