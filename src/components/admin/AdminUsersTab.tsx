import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  CheckSquare,
  RotateCcw,
  Save,
  Search,
  Square,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  BulkUserAction,
  FeatureFlagsConfig,
  TrackedUserView,
  UserAccessMode,
  UserRoleTier,
} from '../../model/governance';
import { CustomSelect } from '../ui/CustomSelect';
import {
  formatAdminDateTime,
  formatRelativeTimeAr,
  getAccessModeView,
  getUserRoleView,
} from './adminFormatters';

interface AdminUsersTabProps {
  users: TrackedUserView[];
  selectedClientId: string | null;
  onSelectUser: (clientId: string) => void;
  onUpdateUser: (
    clientId: string,
    patch: {
      displayName?: string;
      adminNote?: string;
      role?: UserRoleTier;
      accessMode?: UserAccessMode;
      customBlockMessage?: string;
      customDailyPageLimit?: number;
      customDailyConversionLimit?: number;
      customMaxPagesPerFile?: number;
      featureOverrides?: Record<keyof FeatureFlagsConfig, boolean | null>;
      blockMatchingIpToo?: boolean;
      resetTodayQuota?: boolean;
    }
  ) => Promise<void>;
  onBulkUpdateUsers: (clientIds: string[], action: BulkUserAction) => Promise<void>;
  onBlockIpGlobally?: (ip: string) => Promise<void>;
  onDeleteUser: (clientId: string, includeLogs: boolean) => Promise<void>;
  onFilterLogsByUser: (clientId: string) => void;
  isBusy: boolean;
}

type TriStateOverride = 'inherit' | 'allow' | 'deny';

const ROLE_OPTIONS = [
  { value: 'standard', label: 'قياسي (خاضع للحصص العامة)' },
  { value: 'vip', label: 'أولوية VIP (معفى من الحصص العامة)' },
  { value: 'restricted', label: 'صلاحيات مقيّدة (حدود مخصصة)' },
];

const FEATURE_OVERRIDE_ITEMS: Array<{
  key: keyof FeatureFlagsConfig;
  label: string;
}> = [
  { key: 'allowSmartCompiler', label: 'استوديو التجميع الذكي' },
  { key: 'allowBackgroundJobs', label: 'المعالجة الخلفية على الخادم' },
  { key: 'allowDocxExport', label: 'تصدير ملفات Word (.docx)' },
  { key: 'allowOcrFallback', label: 'التعرف البصري (OCR)' },
];

function toTriState(val?: boolean): TriStateOverride {
  if (val === true) return 'allow';
  if (val === false) return 'deny';
  return 'inherit';
}

function fromTriState(val: TriStateOverride): boolean | null {
  if (val === 'allow') return true;
  if (val === 'deny') return false;
  return null;
}

export const AdminUsersTab: React.FC<AdminUsersTabProps> = ({
  users,
  selectedClientId,
  onSelectUser,
  onUpdateUser,
  onBulkUpdateUsers,
  onBlockIpGlobally,
  onDeleteUser,
  onFilterLogsByUser,
  isBusy,
}) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<
    'all' | 'online' | 'active' | 'blocked' | 'vip'
  >('all');
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState(false);

  const onlineThreshold = Date.now() - 5 * 60 * 1000;

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (filterMode === 'online' && u.lastSeenAt < onlineThreshold) return false;
      if (filterMode === 'active' && u.accessMode !== 'active') return false;
      if (filterMode === 'blocked' && u.accessMode === 'active') return false;
      if (filterMode === 'vip' && u.role !== 'vip') return false;
      if (!q) return true;
      return (
        u.clientId.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.lastIp.toLowerCase().includes(q) ||
        u.deviceLabel.toLowerCase().includes(q) ||
        u.lastFileName.toLowerCase().includes(q) ||
        u.adminNote.toLowerCase().includes(q)
      );
    });
  }, [users, search, filterMode, onlineThreshold]);

  const activeUser = useMemo(() => {
    if (selectedClientId) {
      const found = users.find((u) => u.clientId === selectedClientId);
      if (found) return found;
    }
    return filteredUsers[0] || users[0] || null;
  }, [users, filteredUsers, selectedClientId]);

  const [displayName, setDisplayName] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [role, setRole] = useState<UserRoleTier>('standard');
  const [accessMode, setAccessMode] = useState<UserAccessMode>('active');
  const [customBlockMessage, setCustomBlockMessage] = useState('');
  const [customDailyPageLimit, setCustomDailyPageLimit] = useState(0);
  const [customDailyConversionLimit, setCustomDailyConversionLimit] = useState(0);
  const [customMaxPagesPerFile, setCustomMaxPagesPerFile] = useState(0);
  const [blockMatchingIpToo, setBlockMatchingIpToo] = useState(false);
  const [featureOverrides, setFeatureOverrides] = useState<
    Record<keyof FeatureFlagsConfig, TriStateOverride>
  >({
    allowSmartCompiler: 'inherit',
    allowBackgroundJobs: 'inherit',
    allowDocxExport: 'inherit',
    allowOcrFallback: 'inherit',
  });

  useEffect(() => {
    setConfirmDeleteUser(false);
    if (!activeUser) return;
    setDisplayName(activeUser.displayName || '');
    setAdminNote(activeUser.adminNote || '');
    setRole(activeUser.role || 'standard');
    setAccessMode(activeUser.accessMode);
    setCustomBlockMessage(activeUser.customBlockMessage || '');
    setCustomDailyPageLimit(activeUser.customDailyPageLimit || 0);
    setCustomDailyConversionLimit(activeUser.customDailyConversionLimit || 0);
    setCustomMaxPagesPerFile(activeUser.customMaxPagesPerFile || 0);
    setBlockMatchingIpToo(Boolean(activeUser.blockMatchingIpToo));
    setFeatureOverrides({
      allowSmartCompiler: toTriState(activeUser.featureOverrides?.allowSmartCompiler),
      allowBackgroundJobs: toTriState(activeUser.featureOverrides?.allowBackgroundJobs),
      allowDocxExport: toTriState(activeUser.featureOverrides?.allowDocxExport),
      allowOcrFallback: toTriState(activeUser.featureOverrides?.allowOcrFallback),
    });
  }, [activeUser?.clientId, activeUser?.accessMode, activeUser?.role, activeUser?.customDailyPageLimit, activeUser?.customDailyConversionLimit, activeUser?.customMaxPagesPerFile, activeUser?.blockMatchingIpToo]);

  const toggleCheck = (clientId: string) => {
    setCheckedIds((prev) =>
      prev.includes(clientId) ? prev.filter((id) => id !== clientId) : [...prev, clientId]
    );
  };

  const toggleCheckAllVisible = () => {
    const visibleIds = filteredUsers.map((u) => u.clientId);
    const allChecked =
      visibleIds.length > 0 && visibleIds.every((id) => checkedIds.includes(id));
    if (allChecked) {
      setCheckedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setCheckedIds(Array.from(new Set([...checkedIds, ...visibleIds])));
    }
  };

  const handleBulkAction = async (action: BulkUserAction) => {
    if (checkedIds.length === 0) return;
    await onBulkUpdateUsers(checkedIds, action);
    setCheckedIds([]);
  };

  const handleSaveUser = async () => {
    if (!activeUser) return;
    await onUpdateUser(activeUser.clientId, {
      displayName,
      adminNote,
      role,
      accessMode,
      customBlockMessage,
      customDailyPageLimit,
      customDailyConversionLimit,
      customMaxPagesPerFile,
      featureOverrides: {
        allowSmartCompiler: fromTriState(featureOverrides.allowSmartCompiler),
        allowBackgroundJobs: fromTriState(featureOverrides.allowBackgroundJobs),
        allowDocxExport: fromTriState(featureOverrides.allowDocxExport),
        allowOcrFallback: fromTriState(featureOverrides.allowOcrFallback),
      },
      blockMatchingIpToo,
    });
  };

  const handleQuickMode = async (mode: UserAccessMode) => {
    if (!activeUser) return;
    setAccessMode(mode);
    await onUpdateUser(activeUser.clientId, {
      accessMode: mode,
      customBlockMessage,
      blockMatchingIpToo,
    });
  };

  return (
    <div className="space-y-4">
      {/* Bulk Action Bar (visible when users are checked) */}
      {checkedIds.length > 0 && (
        <div className="px-4 py-2.5 rounded-xl bg-[#171614] dark:bg-[#1B2130] text-white border border-[#2A2825] dark:border-[#34312C] flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold tabular-nums">
            تم تحديد {checkedIds.length} مستخدم
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleBulkAction('activate')}
              className="px-2.5 py-1 rounded-lg bg-[#1B4D3E] hover:bg-[#1B4D3E] text-white text-[11px] font-semibold cursor-pointer"
            >
              تفعيل الكل
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleBulkAction('block_conversions')}
              className="px-2.5 py-1 rounded-lg bg-[#7A541C] hover:bg-[#7A541C] text-white text-[11px] font-semibold cursor-pointer"
            >
              إيقاف التحويل
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleBulkAction('block_site')}
              className="px-2.5 py-1 rounded-lg bg-[#9F2B1D] hover:bg-[#9F2B1D] text-white text-[11px] font-semibold cursor-pointer"
            >
              حظر الموقع
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleBulkAction('set_vip')}
              className="px-2.5 py-1 rounded-lg bg-[#1B4D3E] hover:bg-[#153D31] text-white text-[11px] font-semibold cursor-pointer"
            >
              ترقية VIP
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleBulkAction('reset_quota')}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold cursor-pointer"
            >
              تصفير الحصة
            </button>
            <button
              type="button"
              onClick={() => setCheckedIds([])}
              className="px-2.5 py-1 rounded-lg text-[#C5BEB3] hover:text-white text-[11px] font-semibold cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Right List: Users Directory */}
        <section className="lg:col-span-5 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl flex flex-col overflow-hidden">
          <div className="p-4 border-b border-[#E5E0D8] dark:border-[#2A2825] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#5E584F] dark:text-[#968F83]" />
                <h2 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums">
                  المستخدمون ({filteredUsers.length} / {users.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={toggleCheckAllVisible}
                className="text-[11px] font-semibold text-[#1B4D3E] dark:text-[#56A88B] hover:underline cursor-pointer"
              >
                {filteredUsers.length > 0 &&
                filteredUsers.every((u) => checkedIds.includes(u.clientId))
                  ? 'إلغاء تحديد الكل'
                  : 'تحديد الظاهرين'}
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#968F83] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالاسم، المعرف، IP، الجهاز، أو آخر ملف..."
                className="w-full pr-9 pl-3 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs text-[#171614] dark:text-[#F2EFE9] focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/30 focus:border-[#1B4D3E]/25"
              />
            </div>

            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'online', label: 'متصل الآن' },
                  { id: 'active', label: 'نشط' },
                  { id: 'vip', label: 'VIP' },
                  { id: 'blocked', label: 'مقيد / محظور' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterMode(f.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    filterMode === f.id
                      ? 'bg-[#171614] dark:bg-[#EFECE5] text-white dark:text-[#171614]'
                      : 'text-[#5E584F] dark:text-[#968F83] hover:bg-[#EFECE5] dark:hover:bg-[#1C1B18]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#EFECE5] dark:divide-[#1F2533] max-h-[680px] overflow-y-auto">
            {filteredUsers.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#7C7569] dark:text-[#968F83]">
                لا يوجد مستخدمون مطابقون لمعايير البحث الحالية.
              </div>
            ) : (
              filteredUsers.map((u) => {
                const isSelected = activeUser?.clientId === u.clientId;
                const isChecked = checkedIds.includes(u.clientId);
                const isOnline = u.lastSeenAt >= onlineThreshold;
                const modeView = getAccessModeView(u.accessMode);
                const roleView = getUserRoleView(u.role);
                return (
                  <div
                    key={u.clientId}
                    className={`flex items-start gap-2.5 px-3.5 py-3 transition-colors ${
                      isSelected
                        ? 'bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10'
                        : 'hover:bg-[#FAF8F4] dark:hover:bg-[#191E2B]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleCheck(u.clientId)}
                      aria-label={`تحديد ${u.displayName || u.clientId}`}
                      className="mt-0.5 text-[#968F83] hover:text-[#1B4D3E] dark:hover:text-[#56A88B] cursor-pointer shrink-0"
                    >
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectUser(u.clientId)}
                      className="flex-1 min-w-0 text-right cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9] truncate">
                              {u.displayName || `زائر ${u.clientId.slice(0, 8)}`}
                            </span>
                            {u.role && u.role !== 'standard' && (
                              <span
                                className={`px-1.5 py-0.5 rounded-sm border text-[10px] font-semibold ${roleView.badgeClass}`}
                              >
                                {roleView.label}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#7C7569] dark:text-[#968F83] truncate mt-0.5">
                            {u.deviceLabel} ·{' '}
                            <span dir="ltr" className="font-mono">
                              {u.lastIp}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 ${modeView.badgeClass}`}
                        >
                          {modeView.label}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-2 text-[11px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
                        <span>
                          {u.totalConversions} تحويل · {u.totalPagesConverted.toLocaleString('en-US')} صفحة
                        </span>
                        <span className={isOnline ? 'text-[#1B4D3E] dark:text-[#56A88B] font-semibold' : ''}>
                          {isOnline ? 'متصل الآن' : formatRelativeTimeAr(u.lastSeenAt)}
                        </span>
                      </div>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Left Panel: Comprehensive Permissions & Quotas Inspector */}
        <section className="lg:col-span-7 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl p-5 space-y-5">
          {!activeUser ? (
            <div className="py-16 text-center text-xs text-[#7C7569] dark:text-[#968F83]">
              اختر مستخدماً من القائمة لإدارة صلاحياته وحدوده التفصيلية.
            </div>
          ) : (
            <>
              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E5E0D8] dark:border-[#2A2825]">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-[#171614] dark:text-[#F2EFE9]">
                      {activeUser.displayName || `زائر ${activeUser.clientId}`}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                        getAccessModeView(activeUser.accessMode).badgeClass
                      }`}
                    >
                      {getAccessModeView(activeUser.accessMode).label}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                        getUserRoleView(activeUser.role).badgeClass
                      }`}
                    >
                      {getUserRoleView(activeUser.role).label}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#7C7569] dark:text-[#968F83]">
                    <span>
                      المعرف: <code dir="ltr" className="font-mono">{activeUser.clientId}</code>
                    </span>
                    <span>
                      IP: <code dir="ltr" className="font-mono">{activeUser.lastIp}</code>
                    </span>
                    <span>الجهاز: {activeUser.deviceLabel}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onFilterLogsByUser(activeUser.clientId)}
                    className="px-3 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] hover:bg-[#EFECE5] dark:hover:bg-[#1C1B18] text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8] cursor-pointer"
                  >
                    سجل تحويلاته
                  </button>
                  {onBlockIpGlobally &&
                    activeUser.lastIp &&
                    activeUser.lastIp !== 'unknown' &&
                    activeUser.lastIp !== 'pre-publish' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onBlockIpGlobally(activeUser.lastIp)}
                        className="px-3 py-1.5 rounded-lg border border-[#E5B8AE] dark:border-[#5C2921] text-xs font-semibold text-[#9F2B1D] dark:text-[#E68A7C] hover:bg-[#FAEEEB] dark:hover:bg-[#3A1F1A] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>حظر IP عالمياً</span>
                      </button>
                    )}
                </div>
              </div>

              {/* Usage Telemetry Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 border border-[#E5E0D8] dark:border-[#2A2825] rounded-lg divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[#E5E0D8] dark:divide-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311]">
                <div className="p-3">
                  <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">إجمالي الملفات</div>
                  <div className="text-base font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums mt-0.5">
                    {activeUser.totalConversions}
                  </div>
                  <div className="text-[10px] text-[#1B4D3E] dark:text-[#56A88B] tabular-nums">
                    مكتمل {activeUser.completedConversions} · فشل {activeUser.failedConversions}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">إجمالي الصفحات</div>
                  <div className="text-base font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums mt-0.5">
                    {activeUser.totalPagesConverted.toLocaleString('en-US')}
                  </div>
                  <div className="text-[10px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
                    اليوم: {activeUser.todayPages} صفحة
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">محاولات مرفوضة</div>
                  <div className="text-base font-bold text-[#7A541C] dark:text-[#E8C98A] tabular-nums mt-0.5">
                    {activeUser.blockedAttempts}
                  </div>
                  <div className="text-[10px] text-[#7C7569] dark:text-[#968F83] tabular-nums">
                    تحويلات اليوم: {activeUser.todayConversions}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-[#7C7569] dark:text-[#968F83]">آخر نشاط</div>
                  <div className="text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8] mt-1">
                    {formatRelativeTimeAr(activeUser.lastSeenAt)}
                  </div>
                  <div className="text-[10px] text-[#7C7569] dark:text-[#968F83] truncate mt-0.5">
                    {formatAdminDateTime(activeUser.firstSeenAt)}
                  </div>
                </div>
              </div>

              {/* 1. Access Mode */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8] block">
                  1. صلاحية الوصول الفورية
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'active', label: 'مسموح بالكامل', activeCls: 'border-[#1B4D3E]/25 bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 text-[#1B4D3E] dark:text-[#56A88B]' },
                      { id: 'block_conversions', label: 'إيقاف التحويل فقط', activeCls: 'border-[#9A6B26] bg-[#F7F1E3] dark:bg-[#2A2315] text-[#7A541C] dark:text-[#E8C98A]' },
                      { id: 'block_site', label: 'حظر من الموقع بالكامل', activeCls: 'border-[#9F2B1D] bg-[#FAEEEB] dark:bg-[#2B1714] text-[#9F2B1D] dark:text-[#E68A7C]' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleQuickMode(opt.id)}
                      className={`px-3 py-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                        accessMode === opt.id
                          ? opt.activeCls
                          : 'border-[#E5E0D8] dark:border-[#2A2825] text-[#5E584F] dark:text-[#C5BEB3] hover:bg-[#FAF8F4] dark:hover:bg-[#191E2B]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Identity & Role Tier */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#4C4740] dark:text-[#C5BEB3] block">
                    الاسم المخصص (للإدارة)
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="مثال: أ. محمد — فرع الأزهر"
                    className="w-full px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs text-[#171614] dark:text-[#F2EFE9] focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/30"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#4C4740] dark:text-[#C5BEB3] block">
                    فئة المستخدم (Role Tier)
                  </label>
                  <CustomSelect
                    value={role}
                    options={ROLE_OPTIONS}
                    onChange={(val) => setRole(val as UserRoleTier)}
                    ariaLabel="فئة المستخدم"
                  />
                </div>
              </div>

              {/* 3. Per-User Feature Permission Overrides */}
              <div className="space-y-2 pt-2 border-t border-[#EFECE5] dark:border-[#1F2533]">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8]">
                    2. استثناءات الميزات المخصصة لهذا المستخدم
                  </label>
                  <span className="text-[11px] text-[#968F83]">تلقائي = يتبع إعداد المنصة العام</span>
                </div>
                <div className="divide-y divide-[#EFECE5] dark:divide-[#1F2533] border border-[#E5E0D8] dark:border-[#2A2825] rounded-lg overflow-hidden">
                  {FEATURE_OVERRIDE_ITEMS.map((item) => {
                    const currentVal = featureOverrides[item.key];
                    return (
                      <div
                        key={item.key}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-[#F6F4EF]/50 dark:bg-[#141311]/50"
                      >
                        <span className="text-xs font-semibold text-[#2E2B27] dark:text-[#E5E0D8]">
                          {item.label}
                        </span>
                        <div className="flex items-center gap-1 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] p-0.5 rounded-md text-[11px] font-semibold">
                          {(
                            [
                              { id: 'inherit', label: 'تلقائي' },
                              { id: 'allow', label: 'مسموح' },
                              { id: 'deny', label: 'ممنوع' },
                            ] as const
                          ).map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() =>
                                setFeatureOverrides((prev) => ({ ...prev, [item.key]: st.id }))
                              }
                              className={`px-2 py-0.5 rounded-sm cursor-pointer transition-colors ${
                                currentVal === st.id
                                  ? st.id === 'allow'
                                    ? 'bg-[#1B4D3E] text-white'
                                    : st.id === 'deny'
                                    ? 'bg-[#9F2B1D] text-white'
                                    : 'bg-[#171614] dark:bg-[#EFECE5] text-white dark:text-[#171614]'
                                  : 'text-[#7C7569] dark:text-[#968F83] hover:text-[#2E2B27] dark:hover:text-[#E5E0D8]'
                              }`}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 4. Per-User Custom Quotas */}
              <div className="space-y-2 pt-2 border-t border-[#EFECE5] dark:border-[#1F2533]">
                <label className="text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8] block">
                  3. حدود مخصصة لهذا المستخدم (0 = الحد العام)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83] block">
                      حد الصفحات اليومي
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={customDailyPageLimit}
                      onChange={(e) => setCustomDailyPageLimit(Math.max(0, Number(e.target.value) || 0))}
                      dir="ltr"
                      className="w-full px-3 py-1.5 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs font-mono tabular-nums text-[#171614] dark:text-[#F2EFE9]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83] block">
                      حد التحويلات اليومي
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={customDailyConversionLimit}
                      onChange={(e) =>
                        setCustomDailyConversionLimit(Math.max(0, Number(e.target.value) || 0))
                      }
                      dir="ltr"
                      className="w-full px-3 py-1.5 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs font-mono tabular-nums text-[#171614] dark:text-[#F2EFE9]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-[#5E584F] dark:text-[#968F83] block">
                      أقصى صفحات لكل ملف
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={customMaxPagesPerFile}
                      onChange={(e) =>
                        setCustomMaxPagesPerFile(Math.max(0, Number(e.target.value) || 0))
                      }
                      dir="ltr"
                      className="w-full px-3 py-1.5 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs font-mono tabular-nums text-[#171614] dark:text-[#F2EFE9]"
                    />
                  </div>
                </div>
              </div>

              {/* 5. Custom Block Message & IP Lock */}
              <div className="space-y-3 pt-2 border-t border-[#EFECE5] dark:border-[#1F2533]">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#4C4740] dark:text-[#C5BEB3] block">
                    رسالة الإيقاف أو الحظر المخصصة
                  </label>
                  <textarea
                    rows={2}
                    value={customBlockMessage}
                    onChange={(e) => setCustomBlockMessage(e.target.value)}
                    placeholder="اتركه فارغاً لاستخدام الرسالة الافتراضية..."
                    className="w-full px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs text-[#171614] dark:text-[#F2EFE9] focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/30"
                  />
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={blockMatchingIpToo}
                    onChange={(e) => setBlockMatchingIpToo(e.target.checked)}
                    className="mt-0.5 rounded border-[#DDD7CD] accent-[#1B4D3E]"
                  />
                  <div className="text-xs">
                    <span className="font-semibold text-[#2E2B27] dark:text-[#E5E0D8] block">
                      تطبيق التقييد على نفس عنوان IP أيضاً
                    </span>
                    <span className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
                      يمنع التحايل بفتح متصفح خفي أو مسح الكوكيز من نفس الشبكة ({activeUser.knownIps.join(' ، ') || activeUser.lastIp})
                    </span>
                  </div>
                </label>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#4C4740] dark:text-[#C5BEB3] block">
                    ملاحظة إدارية داخلية (لا تظهر للمستخدم)
                  </label>
                  <input
                    type="text"
                    value={adminNote}
                    onChange={(e) => setAdminNote(e.target.value)}
                    placeholder="سبب التقييد أو ملاحظات المتابعة..."
                    className="w-full px-3 py-2 rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs text-[#171614] dark:text-[#F2EFE9]"
                  />
                </div>
              </div>

              {/* Action Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E5E0D8] dark:border-[#2A2825]">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSaveUser()}
                    className="px-4 py-2 rounded-lg bg-[#1B4D3E] hover:bg-[#153D31] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>حفظ الصلاحيات والحدود</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      void onUpdateUser(activeUser.clientId, { resetTodayQuota: true })
                    }
                    className="px-3 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] hover:bg-[#EFECE5] dark:hover:bg-[#1C1B18] text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>تصفير حصة اليوم</span>
                  </button>
                </div>

                {!confirmDeleteUser ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setConfirmDeleteUser(true)}
                    className="px-3 py-2 rounded-lg border border-[#E5B8AE] dark:border-[#5C2921] text-xs font-semibold text-[#9F2B1D] dark:text-[#E68A7C] hover:bg-[#FAEEEB] dark:hover:bg-[#3A1F1A] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف المستخدم</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        await onDeleteUser(activeUser.clientId, true);
                        setConfirmDeleteUser(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#9F2B1D] hover:bg-[#9F2B1D] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      <span>تأكيد الحذف</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteUser(false)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] text-[11px] font-semibold text-[#5E584F] dark:text-[#C5BEB3] cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
