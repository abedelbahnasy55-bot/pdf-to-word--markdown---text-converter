import {
  createDefaultExactBlueprint,
  createPresetBlueprint,
  isBlueprintDefaultExact,
  sanitizeCustomNumberingBlueprint,
  type CustomNumberingBlueprint,
} from '../../shared/docxNumberingRulesCore';

const STORAGE_KEY = 'arabic_doc_studio_custom_numbering_blueprint_v1';
const CHANGE_EVENT = 'numbering-blueprint-changed';

export type NumberingPresetId =
  | 'exact_source'
  | 'fix_anomalies_only'
  | 'azhar_exam_clean'
  | 'circled_mcq_academic'
  | 'strip_all';

export const NUMBERING_PRESET_META: Array<{
  id: NumberingPresetId;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'exact_source',
    label: 'مطابق للأصل 100% (الافتراضي)',
    shortLabel: 'مطابق للأصل 100%',
    description: 'يحافظ حرفياً على كل ترقيم ورمز كما طُبع في المصدر دون أي تغيير',
  },
  {
    id: 'fix_anomalies_only',
    label: 'إصلاح أخطاء الترقيم فقط مع بقاء النمط الأصلي',
    shortLabel: 'إصلاح الأخطاء فقط',
    description: 'يحذف «س١٤:» العائمة، يصلح التكرار والاختيارات المختلطة، ويحافظ على نمطك الأصلي',
  },
  {
    id: 'azhar_exam_clean',
    label: 'امتحانات وبوكليت منسّقة (١- ، (أ) ، (ب))',
    shortLabel: 'امتحانات منسّقة',
    description: 'يوحد رؤوس الامتحانات، الأسئلة، الفقرات (١- ٢- ٣-) والاختيارات ((أ) (ب) (ج) (د))',
  },
  {
    id: 'circled_mcq_academic',
    label: 'اختيارات دائرية أكاديمية (① ② ③ ④)',
    shortLabel: 'اختيارات دائرية ①②③④',
    description: 'يحوّل اختيارات الاختيار من متعدد إلى ① ② ③ ④ لمنع تضاربها مع (أ) الفرعية',
  },
  {
    id: 'strip_all',
    label: 'إزالة جميع الترقيمات بالكامل',
    shortLabel: 'بدون ترقيم نهائياً',
    description: 'يزيل كل أرقام الأسئلة، القوائم التلقائية، والاختيارات مع حماية الآيات القرآنية',
  },
];

export function loadSavedNumberingBlueprint(): CustomNumberingBlueprint {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultExactBlueprint();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultExactBlueprint();
    const parsed = JSON.parse(raw);
    return sanitizeCustomNumberingBlueprint(parsed);
  } catch {
    return createDefaultExactBlueprint();
  }
}

export function saveNumberingBlueprint(blueprint: CustomNumberingBlueprint): CustomNumberingBlueprint {
  const sanitized = sanitizeCustomNumberingBlueprint(blueprint);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: sanitized }));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
  return sanitized;
}

export function clearSavedNumberingBlueprint(): CustomNumberingBlueprint {
  const exact = createDefaultExactBlueprint();
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: exact }));
    } catch {
      // Ignore
    }
  }
  return exact;
}

export function describeActiveBlueprintArabic(bp: CustomNumberingBlueprint): string {
  if (isBlueprintDefaultExact(bp)) {
    return 'مطابق للأصل 100%';
  }
  const preset = NUMBERING_PRESET_META.find((p) => p.id === bp.presetId);
  if (preset) {
    return preset.shortLabel;
  }
  const activeOverrides = (bp.customOverrides || []).filter((r) => r.enabled).length;
  if (activeOverrides > 0) {
    return `قواعد مخصصة (+${activeOverrides} استبدال)`;
  }
  return 'قواعد ترقيم مخصصة';
}

export function subscribeToBlueprintChanges(
  callback: (blueprint: CustomNumberingBlueprint) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<CustomNumberingBlueprint>).detail;
    callback(detail ? sanitizeCustomNumberingBlueprint(detail) : loadSavedNumberingBlueprint());
  };
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      callback(loadSavedNumberingBlueprint());
    }
  };
  window.addEventListener(CHANGE_EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(CHANGE_EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}

export { createDefaultExactBlueprint, createPresetBlueprint, isBlueprintDefaultExact };
