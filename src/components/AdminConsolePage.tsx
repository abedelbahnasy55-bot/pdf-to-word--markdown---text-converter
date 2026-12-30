import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Cloud,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  History,
  Lock,
  LogOut,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Server,
  Sliders,
  Terminal,
  Unlock,
  Users,
} from 'lucide-react';
import {
  ADMIN_AUTH_REQUIRED_EVENT,
  setStoredTeamToken,
} from '../utils/apiClient';
import { auth } from '../lib/firebase';
import {
  isVerifiedOwnerUser,
  readAdminVaultFromFirestore,
  saveAdminGovernanceBackup,
  saveAdminVaultToFirestore,
  signInAdminWithGoogle,
  signOutFirebaseAdmin,
} from '../utils/adminVaultStore';
import {
  fetchAdminAuthStatus,
  fetchAdminVaultRecord,
  loginAdmin,
  loginAdminWithFirebase,
  logoutAdmin,
  restoreAdminVaultOnServer,
  setupAdminPassword,
  type AdminAuthStatus,
} from '../api/adminAuthApi';
import {
  downloadLinksGuideBlob,
  revokeAllTeamSessions,
  saveTeamAuthConfig,
} from '../api/teamAuthApi';
import {
  bulkUpdateAdminUsers,
  clearAdminAuditLogs,
  clearAdminLogs,
  deleteAdminUser,
  fetchAdminOverview,
  importAdminHistoricalLogs,
  saveAdminControls,
  triggerAdminHistorySync,
  triggerPrePublishArchiveSync,
  updateAdminUserControls,
} from '../api/governanceApi';
import { syncBrowserHistoryNow } from '../utils/historySyncHelper';
import { fetchModelPoolStatus } from '../api/modelsApi';
import { ADMIN_CONSOLE_LINKS } from '../config/adminDeployment';
import type { TeamAuthStatusState } from '../model/auth';
import type {
  AdminOverviewResponse,
  BulkUserAction,
  ConversionOrigin,
} from '../model/governance';
import type { ManagedModelView } from '../model/models';
import { AgentCliHubPage } from './AgentCliHubPage';
import { AdminDashboardTab } from './admin/AdminDashboardTab';
import { AdminUsersTab } from './admin/AdminUsersTab';
import { AdminLogsTab } from './admin/AdminLogsTab';
import { AdminControlsTab } from './admin/AdminControlsTab';
import {
  PROJECT_CUSTOM_INSTRUCTIONS_EN,
  PROJECT_CUSTOM_INSTRUCTIONS_AR,
} from '../data/projectCustomInstructions';

export type { TeamAuthStatusState };
type AdminTabId =
  | 'dashboard'
  | 'users'
  | 'logs'
  | 'controls'
  | 'overview'
  | 'instructions'
  | 'cli';

interface AdminConsolePageProps {
  authStatus: TeamAuthStatusState | null;
  onAuthStatusUpdated: () => Promise<void> | void;
  onExitAdmin: () => void;
}

function generateSuggestedTeamCode(): string {
  const digits = String(Math.floor(100000 + Math.random() * 900000));
  return `TEAM-${digits}`;
}

function getModelTierLabel(tier?: ManagedModelView['tier']): {
  label: string;
  toneClass: string;
} {
  switch (tier) {
    case 'flagship':
      return {
        label: 'دقة فائقة',
        toneClass: 'text-[#1B4D3E] dark:text-[#56A88B]',
      };
    case 'lite':
      return {
        label: 'سرعة وحصة عالية',
        toneClass: 'text-[#1B4D3E] dark:text-[#56A88B]',
      };
    default:
      return {
        label: 'متوازن',
        toneClass: 'text-[#5E584F] dark:text-[#968F83]',
      };
  }
}

function getModelStatusLabel(
  status: ManagedModelView['status'],
  cooldownSec: number
): { label: string; toneClass: string } {
  switch (status) {
    case 'verified_free':
      return {
        label: 'نشط ومجاني',
        toneClass: 'text-[#1B4D3E] dark:text-[#56A88B]',
      };
    case 'candidate':
      return {
        label: 'جاهز في القائمة',
        toneClass: 'text-[#1B4D3E] dark:text-[#56A88B]',
      };
    case 'cooldown':
      return {
        label: `تهدئة مؤقتة (${cooldownSec}ث)`,
        toneClass: 'text-[#7A541C] dark:text-[#E8C98A]',
      };
    case 'daily_exhausted':
      return {
        label: 'استهلك الحد اليومي',
        toneClass: 'text-[#7A541C] dark:text-[#E8C98A]',
      };
    case 'paid_required':
      return {
        label: 'مدفوع مستبعد',
        toneClass: 'text-[#7C7569] dark:text-[#968F83]',
      };
    case 'unavailable':
      return {
        label: 'غير متاح بهذا المفتاح',
        toneClass: 'text-[#9F2B1D] dark:text-[#E68A7C]',
      };
  }
}

export const AdminConsolePage: React.FC<AdminConsolePageProps> = ({
  authStatus,
  onAuthStatusUpdated,
  onExitAdmin,
}) => {
  // Dedicated Admin Authentication Gate state
  const [adminAuth, setAdminAuth] = useState<AdminAuthStatus | null>(null);
  const [isCheckingAdminAuth, setIsCheckingAdminAuth] = useState(true);
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [adminConfirmPasswordInput, setAdminConfirmPasswordInput] = useState('');
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);
  const [isSubmittingAdminAuth, setIsSubmittingAdminAuth] = useState(false);
  const [cloudOwnerEmail, setCloudOwnerEmail] = useState<string | null>(null);
  const [isLinkingGoogle, setIsLinkingGoogle] = useState(false);
  const [cloudSyncNotice, setCloudSyncNotice] = useState<string | null>(null);
  const explicitlyLoggedOutRef = useRef(false);

  const [activeTab, setActiveTab] = useState<AdminTabId>('dashboard');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Governance Overview (Users, Logs, Site Controls)
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [isLoadingOverview, setIsLoadingOverview] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [livePolling, setLivePolling] = useState(true);
  const [inspectClientId, setInspectClientId] = useState<string | null>(null);
  const [logsFilterClientId, setLogsFilterClientId] = useState<string>('all');
  const [logsOriginFilter, setLogsOriginFilter] = useState<'all' | ConversionOrigin>('all');
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const syncTheme = () => setIsDark(document.documentElement.classList.contains('dark'));
    syncTheme();
    const obs = new MutationObserver(syncTheme);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  // Team Passcode state
  const [newCode, setNewCode] = useState('');
  const [isSavingAuth, setIsSavingAuth] = useState(false);
  const [authFeedback, setAuthFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Live Gemini Model Pool state
  const [models, setModels] = useState<ManagedModelView[]>([]);
  const [activeModelsCount, setActiveModelsCount] = useState<number>(0);
  const [isLoadingModels, setIsLoadingModels] = useState(false);

  // Custom Instructions state
  const [instructionLang, setInstructionLang] = useState<'en' | 'ar'>('en');

  // Links Guide & Historical Sync state
  const [isDownloadingGuide, setIsDownloadingGuide] = useState(false);
  const [guideDownloadNotice, setGuideDownloadNotice] = useState<string | null>(null);
  const [isSyncingHistory, setIsSyncingHistory] = useState(false);
  const [isSyncingPrePublish, setIsSyncingPrePublish] = useState(false);
  const [historySyncNotice, setHistorySyncNotice] = useState<string | null>(null);

  const refreshAdminAuthStatus = async () => {
    setIsCheckingAdminAuth(true);
    try {
      const status = await fetchAdminAuthStatus();
      setAdminAuth(status || { configured: true, authenticated: false });
    } finally {
      setIsCheckingAdminAuth(false);
    }
  };

  useEffect(() => {
    let active = true;
    void refreshAdminAuthStatus();

    const unsubscribeFirebase = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      if (!isVerifiedOwnerUser(user)) {
        setCloudOwnerEmail(null);
        return;
      }

      setCloudOwnerEmail(user.email || null);
      try {
        const [status, vault, idToken] = await Promise.all([
          fetchAdminAuthStatus(),
          readAdminVaultFromFirestore().catch(() => null),
          user.getIdToken(),
        ]);
        if (!active) return;

        if (explicitlyLoggedOutRef.current) {
          if (status && !status.configured && vault) {
            const restored = await restoreAdminVaultOnServer(idToken, vault);
            if (active && restored.ok) {
              setAdminAuth({ configured: Boolean(restored.configured), authenticated: false });
            }
          }
          return;
        }

        if (!status?.authenticated) {
          setIsCheckingAdminAuth(true);
          try {
            const res = await loginAdminWithFirebase(idToken, vault);
            if (!active) return;
            if (res.ok && res.authenticated) {
              setAdminAuth({ configured: Boolean(res.configured), authenticated: true });
              if (res.vaultRecord && (!vault || res.vaultRecord.updatedAt > vault.updatedAt)) {
                void saveAdminVaultToFirestore(res.vaultRecord).catch(() => false);
              }
            }
          } finally {
            if (active) setIsCheckingAdminAuth(false);
          }
        } else if (!vault) {
          const serverVault = await fetchAdminVaultRecord();
          if (serverVault) {
            void saveAdminVaultToFirestore(serverVault).catch(() => false);
          }
        }
      } catch {
        // non-fatal cloud sync error; password auth still works
      }
    });

    const handleAdminAuthExpired = () => {
      setOverview(null);
      setAdminAuth((prev) => ({
        configured: prev?.configured ?? true,
        authenticated: false,
      }));
    };
    window.addEventListener(ADMIN_AUTH_REQUIRED_EVENT, handleAdminAuthExpired);
    return () => {
      active = false;
      unsubscribeFirebase();
      window.removeEventListener(ADMIN_AUTH_REQUIRED_EVENT, handleAdminAuthExpired);
    };
  }, []);

  const handleGoogleOwnerLogin = async () => {
    setAdminAuthError(null);
    explicitlyLoggedOutRef.current = false;
    setIsLinkingGoogle(true);
    try {
      const { user, idToken } = await signInAdminWithGoogle();
      if (!isVerifiedOwnerUser(user)) {
        await signOutFirebaseAdmin();
        setAdminAuthError(
          `الحساب (${user.email || 'غير معروف'}) غير مخوّل للوصول إلى لوحة المشرف. يرجى استخدام حساب المالك المعتمد.`
        );
        return;
      }

      const vault = await readAdminVaultFromFirestore().catch(() => null);
      const res = await loginAdminWithFirebase(idToken, vault);
      if (res.ok && res.authenticated) {
        setCloudOwnerEmail(user.email || null);
        setAdminPasswordInput('');
        setAdminConfirmPasswordInput('');
        setAdminAuth({ configured: Boolean(res.configured), authenticated: true });
        if (res.vaultRecord && (!vault || res.vaultRecord.updatedAt > vault.updatedAt)) {
          void saveAdminVaultToFirestore(res.vaultRecord).catch(() => false);
        }
        setCloudSyncNotice(
          'تم الدخول بحساب المالك وربط كلمة المرور بالتخزين السحابي الدائم.'
        );
        scheduleTransientTimer(cloudNoticeTimerRef, () => setCloudSyncNotice(null), 6000);
      } else {
        setAdminAuthError(res.error || 'تعذر التحقق من حساب المالك عبر Google.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setAdminAuthError('تعذر إكمال تسجيل الدخول عبر Google. تأكد من السماح بالنوافذ المنبثقة.');
      }
    } finally {
      setIsLinkingGoogle(false);
    }
  };

  const handleLinkCloudBackup = async () => {
    setIsLinkingGoogle(true);
    setCloudSyncNotice(null);
    try {
      const { user } = await signInAdminWithGoogle();
      if (!isVerifiedOwnerUser(user)) {
        await signOutFirebaseAdmin();
        setCloudSyncNotice('الحساب المختار غير مخوّل؛ يرجى اختيار حساب المالك المعتمد لحفظ النسخة السحابية.');
        return;
      }
      const serverVault = await fetchAdminVaultRecord();
      if (serverVault) {
        await saveAdminVaultToFirestore(serverVault);
      }
      if (overview?.siteControls) {
        await saveAdminGovernanceBackup(
          overview.siteControls as unknown as Record<string, unknown>
        ).catch(() => false);
      }
      setCloudOwnerEmail(user.email || null);
      setCloudSyncNotice(
        'تم حفظ كلمة مرور المشرف وإعدادات المنصة في السحابة بشكل دائم — لن يُطلب منك إعادة الإعداد بعد إعادة تشغيل الخادم.'
      );
      scheduleTransientTimer(cloudNoticeTimerRef, () => setCloudSyncNotice(null), 8000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setCloudSyncNotice('تعذر الربط السحابي حالياً. حاول مرة أخرى مع السماح بالنافذة المنبثقة.');
      }
    } finally {
      setIsLinkingGoogle(false);
    }
  };

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminAuthError(null);
    explicitlyLoggedOutRef.current = false;
    const trimmed = adminPasswordInput.trim();
    if (!adminAuth?.configured) {
      if (trimmed.length < 8) {
        setAdminAuthError('يجب أن تتكون كلمة مرور المشرف من 8 أحرف على الأقل.');
        return;
      }
      if (trimmed !== adminConfirmPasswordInput.trim()) {
        setAdminAuthError('كلمتا المرور غير متطابقتين.');
        return;
      }
      setIsSubmittingAdminAuth(true);
      try {
        const res = await setupAdminPassword(trimmed);
        if (res.ok && res.authenticated) {
          if (res.vaultRecord && isVerifiedOwnerUser(auth.currentUser)) {
            void saveAdminVaultToFirestore(res.vaultRecord).catch(() => false);
          }
          setAdminPasswordInput('');
          setAdminConfirmPasswordInput('');
          setAdminAuth({ configured: true, authenticated: true });
        } else {
          setAdminAuthError(res.error || 'تعذر حفظ كلمة مرور المشرف.');
          if (res.configured) {
            setAdminAuth({ configured: true, authenticated: false });
          }
        }
      } finally {
        setIsSubmittingAdminAuth(false);
      }
      return;
    }

    if (!trimmed) {
      setAdminAuthError('يرجى إدخال كلمة مرور المشرف.');
      return;
    }
    setIsSubmittingAdminAuth(true);
    try {
      const res = await loginAdmin(trimmed);
      if (res.ok && res.authenticated) {
        if (res.vaultRecord && isVerifiedOwnerUser(auth.currentUser)) {
          void saveAdminVaultToFirestore(res.vaultRecord).catch(() => false);
        }
        setAdminPasswordInput('');
        setAdminAuth({ configured: true, authenticated: true });
      } else {
        setAdminAuthError(res.error || 'كلمة مرور المشرف غير صحيحة.');
      }
    } finally {
      setIsSubmittingAdminAuth(false);
    }
  };

  const handleAdminLogout = async () => {
    explicitlyLoggedOutRef.current = true;
    await logoutAdmin();
    setOverview(null);
    setAdminAuth((prev) => ({ configured: prev?.configured ?? true, authenticated: false }));
  };

  const loadGovernanceOverview = async (silent = false) => {
    if (!silent) {
      setIsLoadingOverview(true);
      setOverviewError(null);
    }
    try {
      const data = await fetchAdminOverview();
      if (data) {
        setOverview(data);
        setOverviewError(null);
      } else if (!silent) {
        setOverviewError('تعذر جلب بيانات المشرف من الخادم. تأكد من الاتصال أو صلاحية الجلسة.');
      }
    } catch {
      if (!silent) {
        setOverviewError('حدث خطأ أثناء الاتصال بالخادم لجلب بيانات المستخدمين والسجلات.');
      }
    } finally {
      if (!silent) setIsLoadingOverview(false);
    }
  };

  const loadModelsStatus = async (forceRefresh = false) => {
    setIsLoadingModels(true);
    try {
      const data = await fetchModelPoolStatus(forceRefresh);
      if (data) {
        setModels(data.models);
        setActiveModelsCount(data.verifiedCount ?? data.activeCount ?? 0);
      }
    } catch {
      // ignore transient
    } finally {
      setIsLoadingModels(false);
    }
  };

  useEffect(() => {
    if (!adminAuth?.authenticated) return;
    void loadGovernanceOverview(false);
    void loadModelsStatus(false);
  }, [adminAuth?.authenticated]);

  useEffect(() => {
    if (!livePolling || !adminAuth?.authenticated) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void loadGovernanceOverview(true);
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [livePolling, adminAuth?.authenticated]);

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cloudNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const guideNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const historyNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleTransientTimer = (
    ref: React.MutableRefObject<ReturnType<typeof setTimeout> | null>,
    callback: () => void,
    delayMs: number
  ) => {
    if (ref.current) clearTimeout(ref.current);
    ref.current = setTimeout(() => {
      ref.current = null;
      callback();
    }, delayMs);
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (cloudNoticeTimerRef.current) clearTimeout(cloudNoticeTimerRef.current);
      if (guideNoticeTimerRef.current) clearTimeout(guideNoticeTimerRef.current);
      if (historyNoticeTimerRef.current) clearTimeout(historyNoticeTimerRef.current);
    };
  }, []);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      scheduleTransientTimer(copyTimerRef, () => setCopiedKey(null), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadLinksGuide = async () => {
    setIsDownloadingGuide(true);
    setGuideDownloadNotice(null);
    try {
      const blob = await downloadLinksGuideBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'LINKS_GUIDE.md';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setGuideDownloadNotice('تم تنزيل ملف دليل الروابط (LINKS_GUIDE.md) بنجاح.');
      scheduleTransientTimer(guideNoticeTimerRef, () => setGuideDownloadNotice(null), 4000);
    } catch {
      setGuideDownloadNotice('تعذر تنزيل ملف دليل الروابط. تحقق من الاتصال بالخادم.');
    } finally {
      setIsDownloadingGuide(false);
    }
  };

  const handleSyncHistoricalData = async () => {
    setIsSyncingHistory(true);
    setHistorySyncNotice(null);
    try {
      const browserRes = await syncBrowserHistoryNow(true);
      const serverRes = await triggerAdminHistorySync();
      if (serverRes) {
        setOverview(serverRes);
        const importedDisk = Number(serverRes.importedJobs) || 0;
        const updatedDisk = Number(serverRes.updatedJobs) || 0;
        const scannedDisk = Number(serverRes.scannedJobs) || 0;
        const importedBrowser = browserRes.importedCount || 0;
        setHistorySyncNotice(
          `تمت المزامنة: فحص ${scannedDisk} مهمة على الخادم (استيراد ${importedDisk} جديدة، تحديث ${updatedDisk}) واستيراد ${importedBrowser} سجل من المتصفح المحلي.`
        );
      } else {
        await loadGovernanceOverview(false);
        setHistorySyncNotice(
          browserRes.importedCount > 0
            ? `تم استيراد ${browserRes.importedCount} سجل تحويل من المتصفح المحلي.`
            : 'اكتمل فحص السجلات المحلية وتحديث لوحة المشرف.'
        );
      }
      scheduleTransientTimer(historyNoticeTimerRef, () => setHistorySyncNotice(null), 7000);
    } catch {
      setHistorySyncNotice('تعذر إتمام مزامنة السجلات السابقة.');
    } finally {
      setIsSyncingHistory(false);
    }
  };

  const handleSyncPrePublishArchive = async () => {
    setIsSyncingPrePublish(true);
    setHistorySyncNotice(null);
    try {
      const res = await triggerPrePublishArchiveSync();
      if (res) {
        setOverview(res);
        setHistorySyncNotice(
          `تمت مزامنة أرشيف ما قبل النشر: استيراد ${res.importedCount || 0} ملف جديد ووسم ${res.taggedCount || 0} سجل (${res.summary.prePublishPages ?? 0} صفحة قبل النشر).`
        );
      } else {
        setHistorySyncNotice('تعذر مزامنة أرشيف ما قبل النشر حالياً.');
      }
      scheduleTransientTimer(historyNoticeTimerRef, () => setHistorySyncNotice(null), 7000);
    } finally {
      setIsSyncingPrePublish(false);
    }
  };

  const handleBulkUpdateUsers = async (clientIds: string[], action: BulkUserAction) => {
    setIsMutating(true);
    try {
      const res = await bulkUpdateAdminUsers(clientIds, action);
      if (res.ok) {
        await loadGovernanceOverview(true);
        setHistorySyncNotice(`تم تنفيذ الإجراء الجماعي على ${res.updatedCount || 0} مستخدم بنجاح.`);
        scheduleTransientTimer(historyNoticeTimerRef, () => setHistorySyncNotice(null), 5000);
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleImportLogs = async (items: Array<Record<string, unknown>>) => {
    setIsMutating(true);
    try {
      const res = await importAdminHistoricalLogs(items);
      if (res.ok) {
        await loadGovernanceOverview(true);
        setHistorySyncNotice(
          `تم استيراد ${res.importedCount || 0} سجل بنجاح (تجاهل ${res.skippedCount || 0} مكرر).`
        );
        scheduleTransientTimer(historyNoticeTimerRef, () => setHistorySyncNotice(null), 6000);
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleBlockIpGlobally = async (ip: string) => {
    if (!overview) return;
    const current = overview.siteControls.blockedIps || [];
    if (current.includes(ip)) return;
    setIsMutating(true);
    try {
      const res = await saveAdminControls({ blockedIps: [ip, ...current] });
      if (res.ok) {
        await loadGovernanceOverview(true);
        setHistorySyncNotice(`تمت إضافة عنوان IP (${ip}) إلى قائمة الحظر العامة.`);
        scheduleTransientTimer(historyNoticeTimerRef, () => setHistorySyncNotice(null), 5000);
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleSavePasscode = async (enableLock: boolean) => {
    setIsSavingAuth(true);
    setAuthFeedback(null);
    try {
      const { ok, data } = await saveTeamAuthConfig(enableLock, newCode);
      if (!ok || !data?.success) {
        setAuthFeedback({
          type: 'err',
          text: data?.error || 'تعذر حفظ إعدادات رمز الدخول.',
        });
        return;
      }
      if (data.sessionToken) {
        setStoredTeamToken(data.sessionToken);
      } else if (!data.lockEnabled) {
        setStoredTeamToken(null);
      }
      setNewCode('');
      setAuthFeedback({
        type: 'ok',
        text: data.lockEnabled
          ? 'تم تفعيل رمز دخول الفريق وحفظ الجلسة بنجاح.'
          : 'تم إلغاء قفل رمز الدخول؛ المنصة مفتوحة مباشرة.',
      });
      await onAuthStatusUpdated();
    } catch {
      setAuthFeedback({ type: 'err', text: 'فشل الاتصال بالخادم أثناء الحفظ.' });
    } finally {
      setIsSavingAuth(false);
    }
  };

  const handleRevokeAll = async () => {
    setIsSavingAuth(true);
    setAuthFeedback(null);
    try {
      const { ok, data } = await revokeAllTeamSessions();
      if (ok && data?.success) {
        if (data.sessionToken) setStoredTeamToken(data.sessionToken);
        setAuthFeedback({
          type: 'ok',
          text: 'تم إنهاء جلسات جميع الأجهزة الأخرى؛ سيُطلب من الفريق إعادة إدخال الرمز.',
        });
        await onAuthStatusUpdated();
      }
    } finally {
      setIsSavingAuth(false);
    }
  };

  const { publishedUrl, adminUrl, fallbackPreUrl, devUrl, studioEditorUrl, deployCommand } =
    ADMIN_CONSOLE_LINKS;
  const sharedPreUrl =
    authStatus?.sharedPublicOrigin && !authStatus.sharedPublicOrigin.includes('127.0.0.1')
      ? authStatus.sharedPublicOrigin
      : fallbackPreUrl;

  const instructionsText =
    instructionLang === 'en'
      ? PROJECT_CUSTOM_INSTRUCTIONS_EN
      : PROJECT_CUSTOM_INSTRUCTIONS_AR;

  if (isCheckingAdminAuth) {
    return (
      <div
        dir="rtl"
        className="max-w-md mx-auto w-full px-4 py-16 text-center text-sm text-[#7C7569] dark:text-[#968F83]"
      >
        جاري التحقق من جلسة المشرف...
      </div>
    );
  }

  if (!adminAuth?.authenticated) {
    const isFirstRunSetup = adminAuth?.configured === false;
    return (
      <div dir="rtl" className="max-w-md mx-auto w-full px-4 py-10 sm:py-16">
        <div className="bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl p-6 sm:p-8 space-y-5">
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-[#171614] dark:text-[#F2EFE9] tracking-tight">
              {isFirstRunSetup ? 'إعداد كلمة مرور المشرف لأول مرة' : 'تسجيل دخول المشرف'}
            </h1>
            <p className="text-xs text-[#7C7569] dark:text-[#968F83] leading-relaxed">
              {isFirstRunSetup
                ? 'سجّل الدخول بحساب المالك (Google) لاستعادة كلمة المرور المحفوظة سحابياً تلقائياً، أو أنشئ كلمة مرور جديدة.'
                : 'سجّل الدخول بحساب المالك (Google) أو أدخل كلمة مرور المشرف للوصول إلى لوحة الإدارة.'}
            </p>
          </div>

          <button
            type="button"
            disabled={isLinkingGoogle || isSubmittingAdminAuth}
            onClick={() => void handleGoogleOwnerLogin()}
            className="w-full py-2.5 px-4 rounded-lg bg-[#1B4D3E] hover:bg-[#153D31] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Cloud className="w-4 h-4" />
            <span>
              {isLinkingGoogle
                ? 'جاري التحقق من حساب المالك...'
                : 'الدخول الدائم بحساب المالك (Google)'}
            </span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#E5E0D8] dark:border-[#2A2825]" />
            <span className="shrink mx-3 text-[11px] font-medium text-[#968F83] dark:text-[#7C7569]">
              أو باستخدام كلمة المرور
            </span>
            <div className="flex-grow border-t border-[#E5E0D8] dark:border-[#2A2825]" />
          </div>

          <form onSubmit={(e) => void handleAdminAuthSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="admin-password-input"
                className="block text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8]"
              >
                كلمة مرور المشرف
              </label>
              <input
                id="admin-password-input"
                type="password"
                autoComplete={isFirstRunSetup ? 'new-password' : 'current-password'}
                dir="ltr"
                required
                minLength={isFirstRunSetup ? 8 : 1}
                value={adminPasswordInput}
                onChange={(e) => setAdminPasswordInput(e.target.value)}
                placeholder={isFirstRunSetup ? '8 أحرف على الأقل' : 'أدخل كلمة المرور'}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#111110] text-sm font-mono text-[#171614] dark:text-[#F2EFE9] focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/30 focus:border-[#1B4D3E]/25"
              />
            </div>

            {isFirstRunSetup && (
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-password-confirm"
                  className="block text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8]"
                >
                  تأكيد كلمة المرور
                </label>
                <input
                  id="admin-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  dir="ltr"
                  required
                  minLength={8}
                  value={adminConfirmPasswordInput}
                  onChange={(e) => setAdminConfirmPasswordInput(e.target.value)}
                  placeholder="أعد كتابة كلمة المرور"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#111110] text-sm font-mono text-[#171614] dark:text-[#F2EFE9] focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/30 focus:border-[#1B4D3E]/25"
                />
              </div>
            )}

            {adminAuthError && (
              <p
                role="alert"
                className="p-3 rounded-lg bg-[#FAEEEB] dark:bg-[#2B1714] border border-[#E5B8AE] dark:border-[#5C2921] text-xs font-medium text-[#9F2B1D] dark:text-[#E68A7C]"
              >
                {adminAuthError}
              </p>
            )}

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="submit"
                disabled={isSubmittingAdminAuth}
                className="w-full py-2.5 px-4 rounded-lg bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] text-white text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSubmittingAdminAuth
                  ? 'جاري التحقق...'
                  : isFirstRunSetup
                  ? 'حفظ كلمة المرور والدخول'
                  : 'دخول لوحة المشرف'}
              </button>

              <button
                type="button"
                onClick={onExitAdmin}
                className="w-full py-2 px-4 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#5E584F] dark:text-[#C5BEB3] text-xs font-medium transition-colors cursor-pointer"
              >
                العودة لواجهة المستخدم
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div dir="rtl" className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Supervisor Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#E5E0D8] dark:border-[#2A2825]">
        <div>
          <h1 className="text-lg sm:text-2xl font-bold text-[#171614] dark:text-[#F2EFE9] tracking-tight">
            لوحة المشرف وإدارة المنصة
          </h1>
          <p className="text-xs sm:text-sm text-[#7C7569] dark:text-[#968F83] mt-0.5">
            إدارة المستخدمين، الروابط، رمز الفريق، النماذج المجانية الحية، وأدوات CLI/MCP
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {overview?.siteControls && (
            <button
              type="button"
              disabled={isMutating}
              onClick={async () => {
                if (isMutating) return;
                setIsMutating(true);
                try {
                  const nextEnabled = !overview.siteControls.conversionsEnabled;
                  const res = await saveAdminControls({ conversionsEnabled: nextEnabled });
                  if (res.ok) await loadGovernanceOverview(true);
                } finally {
                  setIsMutating(false);
                }
              }}
              className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors ${
                overview.siteControls.conversionsEnabled
                  ? 'border border-[#DFC99B] dark:border-[#5C4A22] bg-[#F7F1E3] dark:bg-[#2A2315] text-[#7A541C] dark:text-[#E8C98A] hover:bg-[#F7F1E3] dark:hover:bg-[#3A311D]'
                  : 'bg-[#1B4D3E] hover:bg-[#1B4D3E] text-white'
              }`}
            >
              {overview.siteControls.conversionsEnabled ? (
                <>
                  <PauseCircle className="w-3.5 h-3.5" />
                  <span>إيقاف التحويلات</span>
                </>
              ) : (
                <>
                  <PlayCircle className="w-3.5 h-3.5" />
                  <span>استئناف التحويلات</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setLivePolling((v) => !v)}
            className={`px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
              livePolling
                ? 'border-[#1B4D3E]/25 dark:border-[#56A88B]/30 bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 text-[#1B4D3E] dark:text-[#56A88B]'
                : 'border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] text-[#5E584F] dark:text-[#C5BEB3]'
            }`}
            title="التحديث التلقائي المباشر كل 8 ثوانٍ"
          >
            {livePolling ? 'تحديث تلقائي' : 'تحديث يدوي'}
          </button>

          <button
            type="button"
            disabled={isSyncingHistory}
            onClick={() => void handleSyncHistoricalData()}
            className="px-3 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] disabled:opacity-50 text-[#4C4740] dark:text-[#E5E0D8] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            title="استرجاع التحويلات السابقة من مجلد الخادم وذاكرة المتصفح"
          >
            <History className={`w-3.5 h-3.5 ${isSyncingHistory ? 'animate-spin text-[#1B4D3E]' : ''}`} />
            <span>{isSyncingHistory ? 'جاري المزامنة...' : 'مزامنة السجلات'}</span>
          </button>

          <button
            type="button"
            disabled={isLoadingOverview}
            onClick={() => void loadGovernanceOverview(false)}
            className="px-3 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#4C4740] dark:text-[#E5E0D8] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOverview ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>

          <button
            type="button"
            disabled={isDownloadingGuide}
            onClick={handleDownloadLinksGuide}
            className="px-3 py-2 rounded-lg bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isDownloadingGuide ? 'جاري التنزيل...' : 'ملف الروابط (.md)'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleAdminLogout()}
            className="px-3 py-2 rounded-lg border border-[#E5B8AE] dark:border-[#5C2921] bg-white dark:bg-[#181715] hover:bg-[#FAEEEB] dark:hover:bg-[#3A1F1A] text-[#9F2B1D] dark:text-[#E68A7C] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            title="تسجيل الخروج من جلسة المشرف"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>خروج المشرف</span>
          </button>

          <button
            type="button"
            onClick={onExitAdmin}
            className="px-3 py-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#2E2B27] dark:text-[#E5E0D8] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>التطبيق</span>
          </button>
        </div>
      </div>

      {!cloudOwnerEmail && (
        <div className="p-3.5 rounded-xl border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#1B4D3E] dark:text-[#56A88B] leading-relaxed">
            <Cloud className="w-4 h-4 shrink-0 mt-0.5 text-[#1B4D3E] dark:text-[#56A88B]" />
            <span>
              اربط حساب المالك (Google) بضغطة واحدة لحفظ كلمة مرور المشرف في السحابة بشكل دائم بحيث لا يُطلب منك إعادة إنشائها بعد إعادة تشغيل الخادم.
            </span>
          </div>
          <button
            type="button"
            disabled={isLinkingGoogle}
            onClick={() => void handleLinkCloudBackup()}
            className="shrink-0 px-3.5 py-2 rounded-lg bg-[#1B4D3E] hover:bg-[#153D31] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {isLinkingGoogle ? 'جاري الحفظ السحابي...' : 'حفظ كلمة المرور سحابياً (Google)'}
          </button>
        </div>
      )}

      {cloudSyncNotice && (
        <div className="p-3 rounded-xl border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 text-[#1B4D3E] dark:text-[#56A88B] text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{cloudSyncNotice}</span>
        </div>
      )}

      {historySyncNotice && (
        <div className="p-3 rounded-xl border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 text-[#1B4D3E] dark:text-[#56A88B] text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{historySyncNotice}</span>
        </div>
      )}

      {guideDownloadNotice && (
        <div className="p-3 rounded-xl border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 text-[#1B4D3E] dark:text-[#56A88B] text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{guideDownloadNotice}</span>
        </div>
      )}

      {/* Supervisor Sub-Navigation Tabs (Clean Hairline Underline) */}
      <nav
        aria-label="أقسام لوحة المشرف"
        role="tablist"
        className="flex flex-wrap items-center gap-1 border-b border-[#E5E0D8] dark:border-[#2A2825]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'dashboard'}
          onClick={() => setActiveTab('dashboard')}
          className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'dashboard'
              ? 'border-[#1B4D3E]/25 text-[#1B4D3E] dark:text-[#56A88B]'
              : 'border-transparent text-[#5E584F] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>لوحة المعلومات</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'users'}
          onClick={() => setActiveTab('users')}
          className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${
            activeTab === 'users'
              ? 'border-[#1B4D3E]/25 text-[#1B4D3E] dark:text-[#56A88B]'
              : 'border-transparent text-[#5E584F] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>المستخدمون والصلاحيات ({overview?.summary.totalUsers ?? 0})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'logs'}
          onClick={() => setActiveTab('logs')}
          className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${
            activeTab === 'logs'
              ? 'border-[#1B4D3E]/25 text-[#1B4D3E] dark:text-[#56A88B]'
              : 'border-transparent text-[#5E584F] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
          }`}
        >
          <History className="w-4 h-4" />
          <span>الأرشيف والسجلات ({overview?.logs.length ?? 0})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'controls'}
          onClick={() => setActiveTab('controls')}
          className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'controls'
              ? 'border-[#1B4D3E]/25 text-[#1B4D3E] dark:text-[#56A88B]'
              : 'border-transparent text-[#5E584F] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
          }`}
        >
          <Sliders className="w-4 h-4" />
          <span>التحكم والأمان</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          onClick={() => setActiveTab('overview')}
          className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'overview'
              ? 'border-[#1B4D3E]/25 text-[#1B4D3E] dark:text-[#56A88B]'
              : 'border-transparent text-[#5E584F] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
          }`}
        >
          <Globe className="w-4 h-4" />
          <span>الروابط والفريق والنماذج</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'instructions'}
          onClick={() => setActiveTab('instructions')}
          className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'instructions'
              ? 'border-[#1B4D3E]/25 text-[#1B4D3E] dark:text-[#56A88B]'
              : 'border-transparent text-[#5E584F] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
          }`}
        >
          <Code2 className="w-4 h-4" />
          <span>التعليمات الهندسية</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'cli'}
          onClick={() => setActiveTab('cli')}
          className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'cli'
              ? 'border-[#1B4D3E]/25 text-[#1B4D3E] dark:text-[#56A88B]'
              : 'border-transparent text-[#5E584F] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#E5E0D8]'
          }`}
        >
          <Terminal className="w-4 h-4" />
          <span>CLI / MCP</span>
        </button>
      </nav>

      {(activeTab === 'dashboard' ||
        activeTab === 'users' ||
        activeTab === 'logs' ||
        activeTab === 'controls') &&
        !overview && (
          <section className="p-8 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl text-center space-y-3">
            {overviewError ? (
              <>
                <p className="text-sm font-bold text-[#9F2B1D] dark:text-[#E68A7C]">{overviewError}</p>
                <button
                  type="button"
                  onClick={() => void loadGovernanceOverview(false)}
                  className="px-4 py-2 rounded-lg bg-[#1B4D3E] hover:bg-[#153D31] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>إعادة المحاولة</span>
                </button>
              </>
            ) : (
              <p className="text-sm font-semibold text-[#7C7569] dark:text-[#968F83]">
                جاري تحميل بيانات لوحة المعلومات والمستخدمين وسجل التحويلات...
              </p>
            )}
          </section>
        )}

      {/* Tab: Analytics Dashboard (Recharts + Pre-Publish Archive) */}
      {activeTab === 'dashboard' && overview && (
        <AdminDashboardTab
          summary={overview.summary}
          users={overview.users}
          logs={overview.logs}
          systemHealth={overview.systemHealth}
          isDark={isDark}
          onSelectUser={(clientId) => {
            setInspectClientId(clientId);
            setActiveTab('users');
          }}
          onOpenPrePublishArchive={() => {
            setLogsFilterClientId('all');
            setLogsOriginFilter('pre_publish');
            setActiveTab('logs');
          }}
          onSyncPrePublish={handleSyncPrePublishArchive}
          isSyncingPrePublish={isSyncingPrePublish}
        />
      )}

      {/* Tab: Users Monitoring & Full Per-User Permissions */}
      {activeTab === 'users' && overview && (
        <AdminUsersTab
          users={overview.users}
          selectedClientId={inspectClientId}
          onSelectUser={(clientId) => setInspectClientId(clientId)}
          onUpdateUser={async (clientId, patch) => {
            setIsMutating(true);
            try {
              const res = await updateAdminUserControls(clientId, patch);
              if (res.ok) await loadGovernanceOverview(true);
            } finally {
              setIsMutating(false);
            }
          }}
          onBulkUpdateUsers={handleBulkUpdateUsers}
          onBlockIpGlobally={handleBlockIpGlobally}
          onDeleteUser={async (clientId, includeLogs) => {
            setIsMutating(true);
            try {
              const ok = await deleteAdminUser(clientId, includeLogs);
              if (ok) await loadGovernanceOverview(true);
            } finally {
              setIsMutating(false);
            }
          }}
          onFilterLogsByUser={(clientId) => {
            setLogsFilterClientId(clientId);
            setLogsOriginFilter('all');
            setActiveTab('logs');
          }}
          isBusy={isMutating}
        />
      )}

      {/* Tab: Global Conversion Archive & Logs */}
      {activeTab === 'logs' && overview && (
        <AdminLogsTab
          logs={overview.logs}
          users={overview.users}
          initialUserFilter={logsFilterClientId}
          initialOriginFilter={logsOriginFilter}
          onSelectUser={(clientId) => {
            setInspectClientId(clientId);
            setActiveTab('users');
          }}
          onClearLogs={async (clientId) => {
            setIsMutating(true);
            try {
              const ok = await clearAdminLogs(clientId);
              if (ok) await loadGovernanceOverview(true);
            } finally {
              setIsMutating(false);
            }
          }}
          onImportLogs={handleImportLogs}
          onSyncPrePublish={handleSyncPrePublishArchive}
          isBusy={isMutating || isSyncingPrePublish}
        />
      )}

      {/* Tab: Global Platform Controls, Security & Audit Trail */}
      {activeTab === 'controls' && overview && (
        <AdminControlsTab
          siteControls={overview.siteControls}
          auditLogs={overview.adminAuditLogs || []}
          onSaveControls={async (patch) => {
            setIsMutating(true);
            try {
              const res = await saveAdminControls(patch);
              if (res.ok) await loadGovernanceOverview(true);
            } finally {
              setIsMutating(false);
            }
          }}
          onClearAuditLogs={async () => {
            setIsMutating(true);
            try {
              const ok = await clearAdminAuditLogs();
              if (ok) await loadGovernanceOverview(true);
            } finally {
              setIsMutating(false);
            }
          }}
          isSaving={isMutating}
        />
      )}

      {/* Tab 1: Links, Team Lock & Live Model Pool */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Card 1: Categorized Links */}
          <section className="p-5 sm:p-6 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-2xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#171614] dark:text-[#F2EFE9]">
                  1. خريطة الروابط المعتمدة وتوزيعها
                </h2>
                <p className="text-xs text-[#7C7569] dark:text-[#968F83] mt-0.5">
                  الرابط العام للمستخدمين بدون أدوات إدارة، ورابط المشرف لإدارة القفل والنماذج والروابط.
                </p>
              </div>
              <button
                type="button"
                disabled={isDownloadingGuide}
                onClick={handleDownloadLinksGuide}
                className="px-3 py-1.5 rounded-lg border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 hover:bg-[#1B4D3E]/8 dark:hover:bg-[#1B4D3E]/20 text-[#1B4D3E] dark:text-[#56A88B] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تنزيل LINKS_GUIDE.md</span>
              </button>
            </div>

            {/* Public User Link */}
            <div className="p-3.5 rounded-xl border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1B4D3E] dark:text-[#56A88B]">
                  أ) الرابط العام للفريق والمستخدمين (يُرسل للجميع)
                </span>
                <span className="text-[11px] font-bold text-[#1B4D3E] dark:text-[#56A88B]">
                  واجهة نظيفة بدون أدوات المشرف
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  dir="ltr"
                  value={publishedUrl}
                  className="flex-1 px-3 py-1.5 rounded-lg border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 bg-white dark:bg-[#141311] text-xs font-mono text-[#171614] dark:text-[#F2EFE9] select-all"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy('pub', publishedUrl)}
                  className="px-3 py-1.5 rounded-lg bg-[#1B4D3E] hover:bg-[#1B4D3E] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedKey === 'pub' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'pub' ? 'نُسخ' : 'نسخ'}</span>
                </button>
                <a
                  href={publishedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-lg border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 bg-white dark:bg-[#141311] text-[#1B4D3E] dark:text-[#56A88B]"
                  title="فتح الرابط العام"
                  aria-label="فتح الرابط العام في نافذة جديدة"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Admin Link */}
            <div className="p-3.5 rounded-xl border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1B4D3E] dark:text-[#56A88B]">
                  ب) رابط المشرف والإدارة (لك وللمشرفين فقط)
                </span>
                <span className="text-[11px] font-bold text-[#1B4D3E] dark:text-[#56A88B]">
                  يفتح هذه اللوحة الإدارية مباشرة
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  dir="ltr"
                  value={adminUrl}
                  className="flex-1 px-3 py-1.5 rounded-lg border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 bg-white dark:bg-[#141311] text-xs font-mono text-[#171614] dark:text-[#F2EFE9] select-all"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy('admin', adminUrl)}
                  className="px-3 py-1.5 rounded-lg bg-[#1B4D3E] hover:bg-[#153D31] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedKey === 'admin' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'admin' ? 'نُسخ' : 'نسخ'}</span>
                </button>
              </div>
            </div>

            {/* Fallback Pre-Release Link */}
            <div className="p-3.5 rounded-xl border border-[#E5E0D8] dark:border-[#2A2825] bg-[#FAF8F4]/70 dark:bg-[#141311] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8]">
                  ج) رابط المعاينة المشترك البديل (ais-pre)
                </span>
                <span className="text-[11px] font-semibold text-[#7C7569] dark:text-[#968F83]">
                  احتياطي للرابط الرسمي
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  dir="ltr"
                  value={sharedPreUrl}
                  className="flex-1 px-3 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#141720] text-xs font-mono text-[#4C4740] dark:text-[#C5BEB3] select-all"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy('pre', sharedPreUrl)}
                  className="px-3 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#1C1B18] text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8] cursor-pointer shrink-0"
                >
                  {copiedKey === 'pre' ? 'نُسخ' : 'نسخ'}
                </button>
              </div>
            </div>

            {/* Owner-Only Links */}
            <div className="p-3.5 rounded-xl border border-[#DFC99B] dark:border-[#5C4A22] bg-[#F7F1E3] dark:bg-[#2A2315] space-y-2">
              <span className="block text-xs font-bold text-[#7A541C] dark:text-[#E8C98A]">
                د) روابط خاصة بك كمطوّر فقط (ممنوع مشاركتها مع الفريق):
              </span>
              <ul className="text-xs text-[#7A541C]/90 dark:text-[#E8C98A]/90 space-y-1 leading-relaxed list-disc pr-4">
                <li>
                  <span dir="ltr" className="font-mono font-semibold">{devUrl}</span> — بيئة المعاينة التطويرية المقيدة بحسابك فقط.
                </li>
                <li>
                  <span dir="ltr" className="font-mono font-semibold">{studioEditorUrl}</span> — لوحة المحرر والمساعد البرمجي لإدارة الشيفرة ومزامنة GitHub والنشر.
                </li>
              </ul>
            </div>

            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF8F4] dark:bg-[#141311] border border-[#E5E0D8] dark:border-[#2A2825]">
              <code dir="ltr" className="text-[11px] font-mono text-[#4C4740] dark:text-[#C5BEB3] truncate">
                {deployCommand}
              </code>
              <button
                type="button"
                onClick={() => void handleCopy('deploy', deployCommand)}
                className="text-xs font-semibold text-[#1B4D3E] dark:text-[#56A88B] hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedKey === 'deploy' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'deploy' ? 'نُسخ' : 'نسخ أمر Cloud Run'}</span>
              </button>
            </div>
          </section>

          {/* Card 2: Team Passcode & Sessions */}
          <section className="p-5 sm:p-6 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {authStatus?.lockEnabled ? (
                  <Lock className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
                ) : (
                  <Unlock className="w-4 h-4 text-[#968F83]" />
                )}
                <h2 className="text-base font-bold text-[#171614] dark:text-[#F2EFE9]">
                  2. رمز دخول الفريق وإدارة الجلسات
                </h2>
              </div>
              <span
                className={`text-xs font-bold ${
                  authStatus?.lockEnabled
                    ? 'text-[#1B4D3E] dark:text-[#56A88B]'
                    : 'text-[#7C7569] dark:text-[#968F83]'
                }`}
              >
                {authStatus?.lockEnabled ? 'القفل مُفعّل (محمي برمز)' : 'مفتوح بدون رمز حالياً'}
              </span>
            </div>

            {authStatus?.envManaged ? (
              <div className="p-3 rounded-xl bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 text-xs text-[#1B4D3E] dark:text-[#56A88B]">
                رمز الفريق مُدار حالياً عبر متغير البيئة{' '}
                <span dir="ltr" className="font-mono font-bold">TEAM_ACCESS_CODE</span> في إعدادات الخادم.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder={
                      authStatus?.hasPasscodeConfigured
                        ? 'أدخل رمزاً جديداً (اتركه فارغاً للإبقاء على الرمز الحالي)'
                        : 'اكتب رمز دخول الفريق (4 أحرف فأكثر، مثل TEAM-4821)'
                    }
                    dir="ltr"
                    className="flex-1 px-3 py-2 rounded-xl border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#F6F4EF] dark:bg-[#141311] text-xs font-mono text-[#171614] dark:text-[#F2EFE9] focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/30 focus:border-[#1B4D3E]/25"
                  />
                  <button
                    type="button"
                    onClick={() => setNewCode(generateSuggestedTeamCode())}
                    className="px-3 py-2 rounded-xl border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#FAF8F4] dark:bg-[#1C1B18] hover:bg-[#EFECE5] dark:hover:bg-[#2A2825] text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8] cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    توليد رمز عشوائي
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isSavingAuth}
                    onClick={() => handleSavePasscode(true)}
                    className="px-4 py-2 rounded-xl bg-[#1B4D3E] hover:bg-[#153D31] text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    حفظ الرمز وتفعيل القفل
                  </button>

                  {authStatus?.lockEnabled && (
                    <>
                      <button
                        type="button"
                        disabled={isSavingAuth}
                        onClick={() => handleSavePasscode(false)}
                        className="px-3.5 py-2 rounded-xl border border-[#E5E0D8] dark:border-[#2E2C28] bg-white dark:bg-[#1C1B18] hover:bg-[#FAF8F4] dark:hover:bg-[#2A2825] text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8] cursor-pointer whitespace-nowrap"
                      >
                        تعطيل القفل
                      </button>

                      <button
                        type="button"
                        disabled={isSavingAuth}
                        onClick={handleRevokeAll}
                        className="px-3.5 py-2 rounded-xl border border-[#E5B8AE] dark:border-[#5C2921] bg-[#FAEEEB] dark:bg-[#2B1714] hover:bg-[#FAEEEB] dark:hover:bg-[#3A1F1A] text-xs font-semibold text-[#9F2B1D] dark:text-[#E68A7C] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>إنهاء جلسات الأجهزة</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {authFeedback && (
              <div
                className={`p-2.5 rounded-xl text-xs font-semibold border ${
                  authFeedback.type === 'ok'
                    ? 'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 border-[#1B4D3E]/25 dark:border-[#56A88B]/30 text-[#1B4D3E] dark:text-[#56A88B]'
                    : 'bg-[#FAEEEB] dark:bg-[#2B1714] border-[#E5B8AE] dark:border-[#5C2921] text-[#9F2B1D] dark:text-[#E68A7C]'
                }`}
              >
                {authFeedback.text}
              </div>
            )}
          </section>

          {/* Card 3: Live Free-Tier Model Pool */}
          <section className="p-5 sm:p-6 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-2xl space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Server className="w-4 h-4 text-[#5E584F] dark:text-[#968F83]" />
                  <h2 className="text-base font-bold text-[#171614] dark:text-[#F2EFE9] tabular-nums">
                    3. تجمع النماذج المجانية الحية ({activeModelsCount} نشط ومُتحقق)
                  </h2>
                </div>
                <p className="text-xs text-[#7C7569] dark:text-[#968F83]">
                  يُدوّر الخادم الطلبات تلقائياً بين جميع النماذج المُتحققة لضمان أعلى دقة لغوية ومضاعفة الحصة اليومية دون توقف، مع استبعاد النماذج المدفوعة وغير المتاحة.
                </p>
              </div>
              <button
                type="button"
                disabled={isLoadingModels}
                onClick={() => void loadModelsStatus(true)}
                className="px-3 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] bg-[#FAF8F4] dark:bg-[#1C1B18] hover:bg-[#EFECE5] dark:hover:bg-[#2A2825] text-xs font-semibold text-[#4C4740] dark:text-[#E5E0D8] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingModels ? 'animate-spin' : ''}`} />
                <span>فحص النماذج الحية الآن</span>
              </button>
            </div>

            <div className="border border-[#E5E0D8] dark:border-[#2A2825] rounded-xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#FAF8F4] dark:bg-[#141311] border-b border-[#E5E0D8] dark:border-[#2A2825] text-[#5E584F] dark:text-[#968F83]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">النموذج</th>
                    <th className="py-2.5 px-3 font-semibold">الفئة</th>
                    <th className="py-2.5 px-3 font-semibold">الحالة الفعلية</th>
                    <th className="py-2.5 px-3 font-semibold">زمن الاستجابة / التشخيص</th>
                    <th className="py-2.5 px-3 font-semibold text-left">النجاح / الأخطاء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5] dark:divide-[#1F2533]">
                  {models.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-4 px-3 text-center text-[#7C7569] dark:text-[#968F83]"
                      >
                        {isLoadingModels ? 'جاري فحص النماذج المتاحة...' : 'لا توجد بيانات فحص بعد.'}
                      </td>
                    </tr>
                  ) : (
                    models.map((m) => {
                      const view = getModelStatusLabel(m.status, m.cooldownRemainingSec);
                      const tier = getModelTierLabel(m.tier);
                      return (
                        <tr key={m.id} className="hover:bg-[#FAF8F4]/70 dark:hover:bg-[#191E2B]">
                          <td
                            className="py-2.5 px-3 font-mono text-[#2E2B27] dark:text-[#E5E0D8] whitespace-nowrap"
                            dir="ltr"
                          >
                            {m.id}
                          </td>
                          <td className={`py-2.5 px-3 font-medium whitespace-nowrap ${tier.toneClass}`}>
                            {tier.label}
                          </td>
                          <td className={`py-2.5 px-3 font-semibold tabular-nums whitespace-nowrap ${view.toneClass}`}>
                            {view.label}
                          </td>
                          <td className="py-2.5 px-3 text-[#7C7569] dark:text-[#968F83] tabular-nums">
                            {m.diagnosticNote
                              ? m.diagnosticNote
                              : m.avgLatencyMs
                              ? `${m.avgLatencyMs}ms`
                              : '—'}
                          </td>
                          <td
                            className="py-2.5 px-3 font-mono tabular-nums text-left text-[#7C7569] dark:text-[#968F83] whitespace-nowrap"
                            dir="ltr"
                          >
                            {m.successCount} / {m.errorCount}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Tab 2: Project Custom Instructions */}
      {activeTab === 'instructions' && (
        <section className="p-5 sm:p-6 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-2xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#171614] dark:text-[#F2EFE9]">
                تعليمات هندسية مخصصة مستخرجة من معمارية وأكواد هذا المشروع
              </h2>
              <p className="text-xs text-[#7C7569] dark:text-[#968F83] mt-0.5">
                انسخ هذا النص وضعه في خانة Custom Instructions لأي وكيل برمجي سيعمل على صيانة أو تطوير المشروع.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center bg-[#EFECE5] dark:bg-[#141311] p-0.5 rounded-lg text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setInstructionLang('en')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    instructionLang === 'en'
                      ? 'bg-white dark:bg-[#2A2825] text-[#171614] dark:text-[#F2EFE9] shadow-2xs'
                      : 'text-[#5E584F] dark:text-[#968F83]'
                  }`}
                >
                  English (موصى به)
                </button>
                <button
                  type="button"
                  onClick={() => setInstructionLang('ar')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    instructionLang === 'ar'
                      ? 'bg-white dark:bg-[#2A2825] text-[#171614] dark:text-[#F2EFE9] shadow-2xs'
                      : 'text-[#5E584F] dark:text-[#968F83]'
                  }`}
                >
                  العربية
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleCopy('instructions', instructionsText)}
                className="px-3.5 py-1.5 rounded-xl bg-[#1B4D3E] hover:bg-[#153D31] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {copiedKey === 'instructions' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ التعليمات</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <pre
            dir={instructionLang === 'en' ? 'ltr' : 'rtl'}
            className="p-4 rounded-xl border border-[#E5E0D8] dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] text-[11px] sm:text-xs font-mono text-[#2E2B27] dark:text-[#E5E0D8] whitespace-pre-wrap leading-relaxed max-h-[540px] overflow-y-auto select-all"
          >
            {instructionsText}
          </pre>
        </section>
      )}

      {/* Tab 3: Automation CLI & MCP Hub */}
      {activeTab === 'cli' && (
        <AgentCliHubPage embedded onBack={() => setActiveTab('overview')} />
      )}
    </div>
  );
};
