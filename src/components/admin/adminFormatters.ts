import type {
  ConversionOrigin,
  ConversionStatus,
  UserAccessMode,
  UserRoleTier,
} from '../../model/governance';

export function formatAdminDateTime(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '—';
  try {
    return new Date(ts).toLocaleString('ar-EG', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ts).toISOString();
  }
}

export function formatRelativeTimeAr(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return 'غير معروف';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'الآن';
  if (diffSec < 3600) return `منذ ${Math.floor(diffSec / 60)} د`;
  if (diffSec < 86400) return `منذ ${Math.floor(diffSec / 3600)} س`;
  return `منذ ${Math.floor(diffSec / 86400)} يوم`;
}

export function formatUptimeAr(seconds?: number): string {
  if (!seconds || seconds <= 0) return 'أقل من دقيقة';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days} يوم و${hours} س`;
  if (hours > 0) return `${hours} س و${mins} د`;
  return `${Math.max(1, mins)} دقيقة`;
}

export function formatDurationMs(ms?: number): string {
  if (!ms || ms <= 0) return '—';
  if (ms < 1000) return `${ms} م.ث`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)} ث`;
  const mins = Math.floor(sec / 60);
  const remSec = Math.round(sec % 60);
  return `${mins} د ${remSec} ث`;
}

export function formatFileSizeCompact(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function getUserRoleView(role?: UserRoleTier): {
  label: string;
  badgeClass: string;
} {
  switch (role) {
    case 'vip':
      return {
        label: 'أولوية VIP',
        badgeClass:
          'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] border-[#1B4D3E]/25 dark:border-[#56A88B]/30',
      };
    case 'restricted':
      return {
        label: 'صلاحيات مقيّدة',
        badgeClass:
          'bg-[#F7F1E3] dark:bg-[#2A2315] text-[#7A541C] dark:text-[#E8C98A] border-[#DFC99B] dark:border-[#5C4A22]',
      };
    case 'standard':
    default:
      return {
        label: 'قياسي',
        badgeClass:
          'bg-[#FAF8F4] dark:bg-[#1C1B18] text-[#5E584F] dark:text-[#C5BEB3] border-[#E5E0D8] dark:border-[#2E2C28]',
      };
  }
}

export function getOriginView(origin?: ConversionOrigin): {
  label: string;
  badgeClass: string;
} {
  if (origin === 'pre_publish') {
    return {
      label: 'أرشيف قبل النشر',
      badgeClass:
        'bg-[#EFECE5] dark:bg-[#2A2825] text-[#4C4740] dark:text-[#E5E0D8] border-[#DDD7CD] dark:border-[#34312C]',
    };
  }
  return {
    label: 'تحويل مباشر',
    badgeClass:
      'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] border-[#1B4D3E]/25 dark:border-[#56A88B]/30',
  };
}

export function getAccessModeView(mode: UserAccessMode): {
  label: string;
  badgeClass: string;
} {
  switch (mode) {
    case 'block_site':
      return {
        label: 'محظور من الموقع',
        badgeClass:
          'bg-[#FAEEEB] dark:bg-[#2B1714] text-[#9F2B1D] dark:text-[#E68A7C] border-[#E5B8AE] dark:border-[#5C2921]',
      };
    case 'block_conversions':
      return {
        label: 'ممنوع من التحويل',
        badgeClass:
          'bg-[#F7F1E3] dark:bg-[#2A2315] text-[#7A541C] dark:text-[#E8C98A] border-[#DFC99B] dark:border-[#5C4A22]',
      };
    case 'active':
    default:
      return {
        label: 'نشط ومسموح',
        badgeClass:
          'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] border-[#1B4D3E]/25 dark:border-[#56A88B]/30',
      };
  }
}

export function getConversionStatusView(status: ConversionStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'completed':
      return {
        label: 'مكتمل',
        badgeClass:
          'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] border-[#1B4D3E]/25 dark:border-[#56A88B]/30',
      };
    case 'started':
    case 'processing':
      return {
        label: 'جاري التنفيذ',
        badgeClass:
          'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] border-[#1B4D3E]/25 dark:border-[#56A88B]/30',
      };
    case 'paused':
      return {
        label: 'متوقف مؤقتاً',
        badgeClass:
          'bg-[#EFECE5] dark:bg-[#7C7569]/15 text-[#4C4740] dark:text-[#C5BEB3] border-[#E5E0D8] dark:border-[#8A8275]/30',
      };
    case 'blocked':
      return {
        label: 'مرفوض (مقيد)',
        badgeClass:
          'bg-[#F7F1E3] dark:bg-[#2A2315] text-[#7A541C] dark:text-[#E8C98A] border-[#DFC99B] dark:border-[#5C4A22]',
      };
    case 'failed':
    default:
      return {
        label: 'فشل',
        badgeClass:
          'bg-[#FAEEEB] dark:bg-[#2B1714] text-[#9F2B1D] dark:text-[#E68A7C] border-[#E5B8AE] dark:border-[#5C2921]',
      };
  }
}

export function getOperationLabelAr(operation: string, method: string): string {
  const op = operation || '';
  const m = method || '';
  if (op === 'historical-batch-import' || m === 'client_batch_session') {
    return 'جلسة تحويل جماعية (أرشيف)';
  }
  if (op === 'historical-browser-import' || m === 'client_historical') {
    return 'أرشيف المتصفح (ما قبل النشر)';
  }
  if (op === 'admin-backup-import') {
    return 'استيراد نسخة احتياطية';
  }
  if (op === 'background-job') {
    if (m === 'direct_digital_extraction') return 'خلفية الخادم (رقمي مباشر)';
    if (m === 'hybrid_digital_ocr') return 'خلفية الخادم (هجين رقمي + OCR)';
    return 'خلفية الخادم (OCR)';
  }
  if (op === 'docx-client-convert' || m === 'docx_reader') return 'تحويل Word (.docx)';
  if (op === 'direct-extract' || m === 'direct_digital_extraction') return 'استخراج رقمي مباشر';
  if (op === 'convert-pdf') return 'تفريغ PDF/صورة API';
  if (op === 'client-pipeline') return 'معالجة المتصفح';
  if (op === 'docx_export') return 'تصدير Word (.docx)';
  if (op === 'smart_compiler') return 'استوديو التجميع';
  if (op === 'client-gate' || op === 'size-limit-check') return 'فحص الصلاحية/الحجم';
  return op || 'تحويل مستند';
}
