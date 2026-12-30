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
      <section className="p-5 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#9F2B1D] dark:text-[#E68A7C]" />
            <h2 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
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
                className="px-2.5 py-1 rounded-md border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] hover:bg-[#EFECE5] dark:hover:bg-[#1C1B18] text-[11px] font-semibold text-[#5E584F] dark:text-[#C5BEB3] cursor-pointer"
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
                ? 'border-[#E5E0D8] dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311]'
                : 'border-[#E5B8AE] dark:border-[#5C2921] bg-[#FAEEEB] dark:bg-[#2B1714]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
                  حالة الموقع بالكامل
                </div>
                <div className="text-[11px] text-[#7C7569] dark:text-[#968F83] mt-0.5">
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
                    ? 'bg-[#9F2B1D] hover:bg-[#9F2B1D] text-white'
                    : 'bg-[#1B4D3E] hover:bg-[#1B4D3E] text-white'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{siteEnabled ? 'إغلاق الموقع الآن' : 'إعادة فتح الموقع'}</span>
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83] block">
                رسالة إغلاق الموقع التي ستظهر للزوار:
              </label>
              <textarea
                rows={2}
                value={siteDisabledMessage}
                onChange={(e) => setSiteDisabledMessage(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#141720] text-xs text-[#171614] dark:text-[#F2EFE9]"
              />
            </div>
          </div>

          {/* Conversions Global Pause */}
          <div
            className={`p-4 rounded-lg border space-y-3 ${
              conversionsEnabled
                ? 'border-[#E5E0D8] dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311]'
                : 'border-[#DFC99B] dark:border-[#5C4A22] bg-[#F7F1E3] dark:bg-[#2A2315]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
                  حالة عمليات التحويل
                </div>
                <div className="text-[11px] text-[#7C7569] dark:text-[#968F83] mt-0.5">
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
                    ? 'bg-[#7A541C] hover:bg-[#7A541C] text-white'
                    : 'bg-[#1B4D3E] hover:bg-[#1B4D3E] text-white'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{conversionsEnabled ? 'إيقاف التحويل الآن' : 'استئناف التحويل'}</span>
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83] block">
                رسالة إيقاف التحويل التي ستظهر للمستخدمين:
              </label>
              <textarea
                rows={2}
                value={conversionsPausedMessage}
                onChange={(e) => setConversionsPausedMessage(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#141720] text-xs text-[#171614] dark:text-[#F2EFE9]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Global Announcement Banner */}
      <section className="p-5 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
            <h2 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
              2. شريط الإعلان والتنبيهات العامة أعلى الموقع
            </h2>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8] cursor-pointer">
            <input
              type="checkbox"
              checked={bannerEnabled}
              onChange={(e) => setBannerEnabled(e.target.checked)}
              className="rounded accent-[#1B4D3E]"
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
              className="w-full px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs text-[#171614] dark:text-[#F2EFE9]"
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
      <section className="p-5 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl space-y-4">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#5E584F] dark:text-[#968F83]" />
          <h2 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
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
              className="flex items-start gap-2.5 p-3 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] cursor-pointer"
            >
              <input
                type="checkbox"
                checked={featureFlags[item.key]}
                onChange={(e) =>
                  setFeatureFlags((prev) => ({ ...prev, [item.key]: e.target.checked }))
                }
                className="mt-0.5 rounded accent-[#1B4D3E]"
              />
              <div>
                <div className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
                  {item.title}
                </div>
                <div className="text-[11px] text-[#7C7569] dark:text-[#968F83] mt-0.5">
                  {item.desc}
                </div>
              </div>
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#EFECE5] dark:border-[#1F2533]">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83] block">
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
              className="w-full px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs font-mono tabular-nums text-[#171614] dark:text-[#F2EFE9]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83] block">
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
              className="w-full px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs font-mono tabular-nums text-[#171614] dark:text-[#F2EFE9]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83] block">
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
              className="w-full px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs font-mono tabular-nums text-[#171614] dark:text-[#F2EFE9]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83] block">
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
              className="w-full px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs font-mono tabular-nums text-[#171614] dark:text-[#F2EFE9]"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSaveAll()}
            className="px-4 py-2 rounded-lg bg-[#1B4D3E] hover:bg-[#153D31] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ جميع إعدادات التحكم</span>
          </button>
        </div>
      </section>

      {/* 4. Global IP Blocklist & Admin Password Rotation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Global IP Blocklist */}
        <section className="p-5 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Ban className="w-4 h-4 text-[#9F2B1D] dark:text-[#E68A7C]" />
              <h2 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums">
                4. قائمة حظر عناوين IP العامة ({blockedIps.length})
              </h2>
            </div>
          </div>
          <p className="text-xs text-[#7C7569] dark:text-[#968F83]">
            يُمنع أي عنوان IP مُدرج هنا من الوصول للمنصة بالكامل حتى من المتصفح الخفي.
          </p>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newIpInput}
              onChange={(e) => setNewIpInput(e.target.value)}
              placeholder="مثال: 198.51.100.42"
              dir="ltr"
              className="flex-1 px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs font-mono text-[#171614] dark:text-[#F2EFE9]"
            />
            <button
              type="button"
              disabled={isSaving || !newIpInput.trim()}
              onClick={() => void handleAddBlockedIp()}
              className="px-3 py-2 rounded-lg bg-[#9F2B1D] hover:bg-[#9F2B1D] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>حظر IP</span>
            </button>
          </div>

          {ipError && (
            <div className="text-xs text-[#9F2B1D] dark:text-[#E68A7C] font-semibold">{ipError}</div>
          )}

          {blockedIps.length === 0 ? (
            <div className="p-4 rounded-lg border border-dashed border-[#E5E0D8] dark:border-[#2A2825] text-center text-xs text-[#7C7569] dark:text-[#968F83]">
              لا توجد عناوين IP محظورة عالمياً حالياً.
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE5] dark:divide-[#1F2533] border border-[#E5E0D8] dark:border-[#2A2825] rounded-lg max-h-[180px] overflow-y-auto">
              {blockedIps.map((ip) => (
                <div
                  key={ip}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <code dir="ltr" className="font-mono text-[#2E2B27] dark:text-[#E5E0D8]">
                    {ip}
                  </code>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleRemoveBlockedIp(ip)}
                    className="text-[#968F83] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] p-1 cursor-pointer"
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
        <section className="p-5 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#5E584F] dark:text-[#968F83]" />
            <h2 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
              5. أمان لوحة الإدارة وتغيير كلمة المرور
            </h2>
          </div>
          <p className="text-xs text-[#7C7569] dark:text-[#968F83]">
            يؤدي تغيير كلمة المرور إلى تجديد جلسة الأدمن فوراً وإبطال جميع الجلسات الإدارية القديمة.
          </p>

          <form onSubmit={(e) => void handleRotatePassword(e)} className="space-y-2.5">
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="كلمة المرور الحالية"
              autoComplete="current-password"
              className="w-full px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs text-[#171614] dark:text-[#F2EFE9]"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="كلمة المرور الجديدة (6+ أحرف)"
                autoComplete="new-password"
                className="w-full px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs text-[#171614] dark:text-[#F2EFE9]"
              />
              <input
                type="password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="تأكيد كلمة المرور الجديدة"
                autoComplete="new-password"
                className="w-full px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs text-[#171614] dark:text-[#F2EFE9]"
              />
            </div>

            {passwordFeedback && (
              <div
                className={`p-2.5 rounded-lg text-xs font-semibold border ${
                  passwordFeedback.type === 'ok'
                    ? 'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 border-[#1B4D3E]/25 dark:border-[#56A88B]/30 text-[#1B4D3E] dark:text-[#56A88B]'
                    : 'bg-[#FAEEEB] dark:bg-[#2B1714] border-[#E5B8AE] dark:border-[#5C2921] text-[#9F2B1D] dark:text-[#E68A7C]'
                }`}
              >
                {passwordFeedback.text}
              </div>
            )}

            <button
              type="submit"
              disabled={isChangingPassword || !currentPassword || !newPassword}
              className="px-4 py-2 rounded-lg bg-[#171614] dark:bg-[#EFECE5] hover:bg-[#2E2B27] dark:hover:bg-white text-white dark:text-[#171614] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isChangingPassword ? 'جاري التحديث...' : 'تحديث كلمة مرور الإدارة'}
            </button>
          </form>
        </section>
      </div>

      {/* 6. Admin Activity Audit Trail */}
      <section className="bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E5E0D8] dark:border-[#2A2825] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#5E584F] dark:text-[#968F83]" />
            <h2 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums">
              6. سجل تدقيق إجراءات المشرف ({auditLogs.length})
            </h2>
          </div>
          {auditLogs.length > 0 && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void onClearAuditLogs()}
              className="px-2.5 py-1 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] text-[11px] font-semibold text-[#5E584F] dark:text-[#C5BEB3] hover:bg-[#FAF8F4] dark:hover:bg-[#1C1B18] inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>مسح سجل التدقيق</span>
            </button>
          )}
        </div>

        {auditLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#7C7569] dark:text-[#968F83]">
            لم تُسجّل إجراءات إدارية بعد. سيتم توثيق كل تعديل في الصلاحيات أو الحظر هنا تلقائياً.
          </div>
        ) : (
          <div className="divide-y divide-[#EFECE5] dark:divide-[#1F2533] max-h-[260px] overflow-y-auto">
            {auditLogs.map((entry) => (
              <div
                key={entry.id}
                className="px-5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-[#2E2B27] dark:text-[#E5E0D8]">
                    {entry.summary}
                  </span>
                  <span className="text-[11px] text-[#968F83] mr-2 font-mono" dir="ltr">
                    [{entry.action}]
                  </span>
                </div>
                <div className="text-[11px] text-[#7C7569] dark:text-[#968F83] shrink-0 tabular-nums flex items-center gap-2">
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
