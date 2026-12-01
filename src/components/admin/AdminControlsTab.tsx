import React, { useEffect, useState } from 'react';
import {
  Ban,
  History,
  KeyRound,
  Megaphone,
  Plus,
  Power,
  Save,
  ShieldAlert,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdminAuditEntry,
  AnnouncementTone,
  FeatureFlagsConfig,
  SiteControlsConfig,
} from '../../model/governance';
import { changeAdminPassword } from '../../api/adminAuthApi';
import { CustomSelect } from '../ui/CustomSelect';
import { formatAdminDateTime } from './adminFormatters';

interface AdminControlsTabProps {
  siteControls: SiteControlsConfig;
  auditLogs: AdminAuditEntry[];
  onSaveControls: (patch: {
    siteEnabled?: boolean;
    siteDisabledMessage?: string;
    conversionsEnabled?: boolean;
    conversionsPausedMessage?: string;
    announcementBanner?: {
      enabled: boolean;
      text: string;
      tone: AnnouncementTone;
    };
    featureFlags?: Partial<FeatureFlagsConfig>;
    globalLimits?: {
      maxPagesPerConversion: number;
      maxFileSizeMb: number;
      dailyConversionQuotaPerUser: number;
      dailyPageQuotaPerUser: number;
    };
    blockedIps?: string[];
  }) => Promise<void>;
  onClearAuditLogs: () => Promise<void>;
  isSaving: boolean;
}

const QUICK_MESSAGE_PRESETS = [
  {
    label: 'صيانة مجدولة',
    site: 'المنصة في وضع الصيانة المجدولة لتحسين الأداء، ونعود للعمل خلال دقائق.',
    conv: 'تم إيقاف التحويل مؤقتاً لإجراء تحديث سريع للمحرك، يرجى المحاولة بعد قليل.',
  },
  {
    label: 'إغلاق مؤقت من الإدارة',
    site: 'المنصة مغلقة مؤقتاً بقرار من الإدارة. يرجى التواصل مع المشرف لمزيد من التفاصيل.',
    conv: 'تم تعليق صلاحية تحويل الملفات مؤقتاً من قِبل المشرف.',
  },
  {
    label: 'ضغط مرتفع على الحصص',
    site: 'نعتذر، المنصة متوقفة مؤقتاً بسبب الضغط المرتفع، نعود للعمل قريباً.',
    conv: 'تم إيقاف التحويل مؤقتاً بسبب بلوغ الحد الأقصى للحصص اليومية. يُعاد التشغيل قريباً.',
  },
];

const BANNER_TONE_OPTIONS = [
  { value: 'info', label: 'معلوماتي (أزرق)' },
  { value: 'warning', label: 'تنبيهي (كهرماني)' },
  { value: 'danger', label: 'عاجل (أحمر)' },
];

export const AdminControlsTab: React.FC<AdminControlsTabProps> = ({
  siteControls,
  auditLogs,
  onSaveControls,
  onClearAuditLogs,
  isSaving,
}) => {
  const [siteEnabled, setSiteEnabled] = useState(siteControls.siteEnabled);
  const [siteDisabledMessage, setSiteDisabledMessage] = useState(siteControls.siteDisabledMessage);
  const [conversionsEnabled, setConversionsEnabled] = useState(siteControls.conversionsEnabled);
  const [conversionsPausedMessage, setConversionsPausedMessage] = useState(
    siteControls.conversionsPausedMessage
  );
  const [bannerEnabled, setBannerEnabled] = useState(siteControls.announcementBanner.enabled);
  const [bannerText, setBannerText] = useState(siteControls.announcementBanner.text);
  const [bannerTone, setBannerTone] = useState<AnnouncementTone>(
    siteControls.announcementBanner.tone
  );
  const [featureFlags, setFeatureFlags] = useState<FeatureFlagsConfig>(siteControls.featureFlags);
  const [limits, setLimits] = useState(siteControls.globalLimits);
  const [blockedIps, setBlockedIps] = useState<string[]>(siteControls.blockedIps || []);
  const [newIpInput, setNewIpInput] = useState('');
  const [ipError, setIpError] = useState<string | null>(null);

  // Admin Password Rotation State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    setSiteEnabled(siteControls.siteEnabled);
    setSiteDisabledMessage(siteControls.siteDisabledMessage);
    setConversionsEnabled(siteControls.conversionsEnabled);
    setConversionsPausedMessage(siteControls.conversionsPausedMessage);
    setBannerEnabled(siteControls.announcementBanner.enabled);
    setBannerText(siteControls.announcementBanner.text);
    setBannerTone(siteControls.announcementBanner.tone);
    setFeatureFlags(siteControls.featureFlags);
    setLimits(siteControls.globalLimits);
    setBlockedIps(siteControls.blockedIps || []);
  }, [siteControls]);

  const handleSaveAll = async () => {
    await onSaveControls({
      siteEnabled,
      siteDisabledMessage,
      conversionsEnabled,
      conversionsPausedMessage,
      announcementBanner: {
        enabled: bannerEnabled,
        text: bannerText,
        tone: bannerTone,
      },
      featureFlags,
      globalLimits: limits,
      blockedIps,
    });
  };

  const handleAddBlockedIp = async () => {
    setIpError(null);
    const cleaned = newIpInput.trim();
    if (!/^[0-9a-fA-F:./-]{3,64}$/.test(cleaned)) {
      setIpError('صيغة عنوان IP غير صالحة (مثال: 198.51.100.14).');
      return;
    }
    if (blockedIps.includes(cleaned)) {
      setIpError('عنوان IP موجود بالفعل في قائمة الحظر.');
      return;
    }
    const next = [cleaned, ...blockedIps];
    setBlockedIps(next);
    setNewIpInput('');
    await onSaveControls({ blockedIps: next });
  };

  const handleRemoveBlockedIp = async (ip: string) => {
    const next = blockedIps.filter((item) => item !== ip);
    setBlockedIps(next);
    await onSaveControls({ blockedIps: next });
  };

  const handleRotatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);
    if (newPassword.trim().length < 8) {
      setPasswordFeedback({
        type: 'err',
        text: 'كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف.',
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordFeedback({
        type: 'err',
        text: 'كلمتا المرور الجديدتان غير متطابقتين.',
      });
      return;
    }
    setIsChangingPassword(true);
    try {
      const res = await changeAdminPassword(currentPassword, newPassword);
      if (res.ok) {
        let syncedToCloud = false;
        if (res.vaultRecord) {
          try {
            const { auth } = await import('../../lib/firebase');
            const { isVerifiedOwnerUser, saveAdminVaultToFirestore } = await import(
              '../../utils/adminVaultStore'
            );
            if (isVerifiedOwnerUser(auth.currentUser)) {
              syncedToCloud = await saveAdminVaultToFirestore(res.vaultRecord);
            }
          } catch {
            // non-fatal if Firebase not signed in
          }
        }
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setPasswordFeedback({
          type: 'ok',
          text: syncedToCloud
            ? 'تم تحديث كلمة مرور الإدارة وحفظها سحابياً بشكل دائم وتجديد الجلسة الأمنية.'
            : 'تم تحديث كلمة مرور الإدارة بنجاح وتجديد الجلسة الأمنية.',
        });
      } else {
        setPasswordFeedback({
          type: 'err',
          text: res.error || 'تعذر تغيير كلمة المرور. تحقق من كلمة المرور الحالية.',
        });
      }
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. Emergency Kill Switches */}
      <section className="p-5 bg-white dark:bg-[#141720] border border-slate-200 dark:border-[#232938] rounded-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              1. مفاتيح الإيقاف الفوري (الطوارئ والصيانة)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_MESSAGE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setSiteDisabledMessage(preset.site);
                  setConversionsPausedMessage(preset.conv);
                }}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#2A3142] bg-[#FBFBF9] dark:bg-[#0E1118] hover:bg-slate-100 dark:hover:bg-[#1B202C] text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                قالب: {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Site Global Lock */}
          <div
            className={`p-4 rounded-lg border space-y-3 ${
              siteEnabled
                ? 'border-slate-200 dark:border-[#232938] bg-[#FBFBF9] dark:bg-[#0E1118]'
                : 'border-red-300 dark:border-red-500/40 bg-red-50/40 dark:bg-red-500/10'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  حالة الموقع بالكامل
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {siteEnabled
                    ? 'المنصة مفتوحة ومتاحة لجميع المستخدمين'
                    : 'المنصة مغلقة — تظهر شاشة الإغلاق لكل الزوار (مع بقاء لوحة الأدمن مفتوحة)'}
                </div>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={async () => {
                  const next = !siteEnabled;
                  setSiteEnabled(next);
                  await onSaveControls({ siteEnabled: next, siteDisabledMessage });
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  siteEnabled
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{siteEnabled ? 'إغلاق الموقع الآن' : 'إعادة فتح الموقع'}</span>
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
                رسالة إغلاق الموقع التي ستظهر للزوار:
              </label>
              <textarea
                rows={2}
                value={siteDisabledMessage}
                onChange={(e) => setSiteDisabledMessage(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#2A3142] bg-white dark:bg-[#141720] text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Conversions Global Pause */}
          <div
            className={`p-4 rounded-lg border space-y-3 ${
              conversionsEnabled
                ? 'border-slate-200 dark:border-[#232938] bg-[#FBFBF9] dark:bg-[#0E1118]'
                : 'border-amber-300 dark:border-amber-500/40 bg-amber-50/40 dark:bg-amber-500/10'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  حالة عمليات التحويل
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {conversionsEnabled
                    ? 'التحويل يعمل بشكل طبيعي للجميع'
                    : 'الموقع مفتوح للتصفح، لكن رفع وتحويل الملفات موقوف للجميع'}
                </div>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={async () => {
                  const next = !conversionsEnabled;
                  setConversionsEnabled(next);
                  await onSaveControls({ conversionsEnabled: next, conversionsPausedMessage });
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  conversionsEnabled
                    ? 'bg-amber-600 hover:bg-amber-700 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{conversionsEnabled ? 'إيقاف التحويل الآن' : 'استئناف التحويل'}</span>
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
                رسالة إيقاف التحويل التي ستظهر للمستخدمين:
              </label>
              <textarea
                rows={2}
                value={conversionsPausedMessage}
                onChange={(e) => setConversionsPausedMessage(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#2A3142] bg-white dark:bg-[#141720] text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Global Announcement Banner */}
      <section className="p-5 bg-white dark:bg-[#141720] border border-slate-200 dark:border-[#232938] rounded-xl space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              2. شريط الإعلان والتنبيهات العامة أعلى الموقع
            </h2>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={bannerEnabled}
              onChange={(e) => setBannerEnabled(e.target.checked)}
              className="rounded accent-blue-600"
            />
            <span>إظهار الشريط للزوار</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-9">
            <input
              type="text"
              value={bannerText}
              onChange={(e) => setBannerText(e.target.value)}
              placeholder="مثال: تم تحديث محرك التدقيق القرآني وتصدير Word بنسخة أسرع..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#2A3142] bg-[#FBFBF9] dark:bg-[#0E1118] text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="md:col-span-3">
            <CustomSelect
              value={bannerTone}
              options={BANNER_TONE_OPTIONS}
              onChange={(val) => setBannerTone(val as AnnouncementTone)}
              ariaLabel="لون شريط الإعلان"
            />
          </div>
        </div>
      </section>

      {/* 3. Feature Flags & Global Quotas */}
      <section className="p-5 bg-white dark:bg-[#141720] border border-slate-200 dark:border-[#232938] rounded-xl space-y-4">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-slate-600 dark:text-slate-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            3. تفعيل/تعطيل الميزات والحدود العامة للجميع
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(
            [
              {
                key: 'allowSmartCompiler',
                title: 'استوديو التجميع الذكي',
                desc: 'السماح باستخدام التجميع الذكي والفهرسة الدلالية',
              },
              {
                key: 'allowBackgroundJobs',
                title: 'المعالجة الخلفية على الخادم',
                desc: 'السماح بإرسال ملفات PDF كبيرة للمعالجة الخلفية',
              },
              {
                key: 'allowDocxExport',
                title: 'تصدير ملفات Word (.docx)',
                desc: 'السماح بتحميل ملفات Word المنسّقة والمطبعية',
              },
              {
                key: 'allowOcrFallback',
                title: 'التعرف البصري (OCR)',
                desc: 'عند التعطيل، يُسمح بالاستخراج الرقمي المباشر فقط دون استهلاك حصص OCR',
              },
            ] as const
          ).map((item) => (
            <label
              key={item.key}
              className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-[#232938] bg-[#FBFBF9] dark:bg-[#0E1118] cursor-pointer"
            >
              <input
                type="checkbox"
                checked={featureFlags[item.key]}
                onChange={(e) =>
                  setFeatureFlags((prev) => ({ ...prev, [item.key]: e.target.checked }))
                }
                className="mt-0.5 rounded accent-blue-600"
              />
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {item.title}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {item.desc}
                </div>
              </div>
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-[#1F2533]">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
              أقصى صفحات للملف الواحد (0 = مفتوح)
            </label>
            <input
              type="number"
              min={0}
              value={limits.maxPagesPerConversion}
              onChange={(e) =>
                setLimits((prev) => ({
                  ...prev,
                  maxPagesPerConversion: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              dir="ltr"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#2A3142] bg-[#FBFBF9] dark:bg-[#0E1118] text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
              أقصى حجم ملف بالميجابايت (0 = مفتوح)
            </label>
            <input
              type="number"
              min={0}
              value={limits.maxFileSizeMb}
              onChange={(e) =>
                setLimits((prev) => ({
                  ...prev,
                  maxFileSizeMb: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              dir="ltr"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#2A3142] bg-[#FBFBF9] dark:bg-[#0E1118] text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
              حد التحويلات اليومي لكل مستخدم
            </label>
            <input
              type="number"
              min={0}
              value={limits.dailyConversionQuotaPerUser}
              onChange={(e) =>
                setLimits((prev) => ({
                  ...prev,
                  dailyConversionQuotaPerUser: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              dir="ltr"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#2A3142] bg-[#FBFBF9] dark:bg-[#0E1118] text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
              حد الصفحات اليومي لكل مستخدم
            </label>
            <input
              type="number"
              min={0}
              value={limits.dailyPageQuotaPerUser}
              onChange={(e) =>
                setLimits((prev) => ({
                  ...prev,
                  dailyPageQuotaPerUser: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              dir="ltr"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#2A3142] bg-[#FBFBF9] dark:bg-[#0E1118] text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSaveAll()}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ جميع إعدادات التحكم</span>
          </button>
        </div>
      </section>

      {/* 4. Global IP Blocklist & Admin Password Rotation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Global IP Blocklist */}
        <section className="p-5 bg-white dark:bg-[#141720] border border-slate-200 dark:border-[#232938] rounded-xl space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Ban className="w-4 h-4 text-red-600 dark:text-red-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                4. قائمة حظر عناوين IP العامة ({blockedIps.length})
              </h2>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            يُمنع أي عنوان IP مُدرج هنا من الوصول للمنصة بالكامل حتى من المتصفح الخفي.
          </p>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newIpInput}
              onChange={(e) => setNewIpInput(e.target.value)}
              placeholder="مثال: 198.51.100.42"
              dir="ltr"
              className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-[#2A3142] bg-[#FBFBF9] dark:bg-[#0E1118] text-xs font-mono text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={isSaving || !newIpInput.trim()}
              onClick={() => void handleAddBlockedIp()}
              className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>حظر IP</span>
            </button>
          </div>

          {ipError && (
            <div className="text-xs text-red-600 dark:text-red-400 font-semibold">{ipError}</div>
          )}

          {blockedIps.length === 0 ? (
            <div className="p-4 rounded-lg border border-dashed border-slate-200 dark:border-[#232938] text-center text-xs text-slate-500 dark:text-slate-400">
              لا توجد عناوين IP محظورة عالمياً حالياً.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1F2533] border border-slate-200 dark:border-[#232938] rounded-lg max-h-[180px] overflow-y-auto">
              {blockedIps.map((ip) => (
                <div
                  key={ip}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <code dir="ltr" className="font-mono text-slate-800 dark:text-slate-200">
                    {ip}
                  </code>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleRemoveBlockedIp(ip)}
                    className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 p-1 cursor-pointer"
                    title="رفع الحظر"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Admin Password Rotation */}
        <section className="p-5 bg-white dark:bg-[#141720] border border-slate-200 dark:border-[#232938] rounded-xl space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-slate-600 dark:text-slate-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              5. أمان لوحة الإدارة وتغيير كلمة المرور
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            يؤدي تغيير كلمة المرور إلى تجديد جلسة الأدمن فوراً وإبطال جميع الجلسات الإدارية القديمة.
          </p>

          <form onSubmit={(e) => void handleRotatePassword(e)} className="space-y-2.5">
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="كلمة المرور الحالية"
              autoComplete="current-password"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#2A3142] bg-[#FBFBF9] dark:bg-[#0E1118] text-xs text-slate-900 dark:text-slate-100"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="كلمة المرور الجديدة (6+ أحرف)"
                autoComplete="new-password"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#2A3142] bg-[#FBFBF9] dark:bg-[#0E1118] text-xs text-slate-900 dark:text-slate-100"
              />
              <input
                type="password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="تأكيد كلمة المرور الجديدة"
                autoComplete="new-password"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#2A3142] bg-[#FBFBF9] dark:bg-[#0E1118] text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            {passwordFeedback && (
              <div
                className={`p-2.5 rounded-lg text-xs font-semibold border ${
                  passwordFeedback.type === 'ok'
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                    : 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300'
                }`}
              >
                {passwordFeedback.text}
              </div>
            )}

            <button
              type="submit"
              disabled={isChangingPassword || !currentPassword || !newPassword}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isChangingPassword ? 'جاري التحديث...' : 'تحديث كلمة مرور الإدارة'}
            </button>
          </form>
        </section>
      </div>

      {/* 6. Admin Activity Audit Trail */}
      <section className="bg-white dark:bg-[#141720] border border-slate-200 dark:border-[#232938] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#232938] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-600 dark:text-slate-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              6. سجل تدقيق إجراءات المشرف ({auditLogs.length})
            </h2>
          </div>
          {auditLogs.length > 0 && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void onClearAuditLogs()}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#2A3142] text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1B202C] inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>مسح سجل التدقيق</span>
            </button>
          )}
        </div>

        {auditLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            لم تُسجّل إجراءات إدارية بعد. سيتم توثيق كل تعديل في الصلاحيات أو الحظر هنا تلقائياً.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#1F2533] max-h-[260px] overflow-y-auto">
            {auditLogs.map((entry) => (
              <div
                key={entry.id}
                className="px-5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {entry.summary}
                  </span>
                  <span className="text-[11px] text-slate-400 mr-2 font-mono" dir="ltr">
                    [{entry.action}]
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums flex items-center gap-2">
                  <span dir="ltr" className="font-mono">{entry.actorIp}</span>
                  <span>·</span>
                  <span>{formatAdminDateTime(entry.timestamp)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
