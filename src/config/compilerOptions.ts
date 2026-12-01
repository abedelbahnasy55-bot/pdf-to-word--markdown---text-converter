import type { CustomSelectOption } from '../components/ui/CustomSelect';
import type { CompilerPipelineProgress } from '../utils/smartCompilerEngine';
import type { FontProfileId } from '../utils/docxExporter';
import { TYPOGRAPHY_PROFILES } from '../utils/docxExporter';
import type { OrganizationMode, RepetitionPolicy } from '../../shared/smartCompilerCore';
import type { AnswersPlacementOverride, TriStateToggle } from '../model/compiler';

export interface CompilerPreset {
  label: string;
  subtitle: string;
  category: string;
  text: string;
}

export const PROMPT_PRESETS: CompilerPreset[] = [
  {
    label: 'بنك أسئلة بترتيب الفهرس',
    subtitle: 'استخراج الأسئلة والتدريبات فقط بالتسلسل الأصلي للدروس دون الشرح النظري',
    category: 'تجميع منهجي',
    text: 'استخرج كافة الأسئلة والتدريبات من المصادر المحددة فقط دون الشرح النظري، مرتبة على حسب ترتيبها الأصلي في الدروس والفهرس، مع إبقاء الإجابات إن وجدت وتوحيد ترقيم الأسئلة س١، س٢.',
  },
  {
    label: 'امتحانات السنوات + ملحق إجابات',
    subtitle: 'ترتيب زمني من الأحدث للأقدم مع فصل الإجابات النموذجية في ملحق ختامي مستقل',
    category: 'امتحانات سابقة',
    text: 'اجمع جميع الامتحانات المتاحة من أحدث سنة إلى أقدم سنة، واحتفظ بالأسئلة المتكررة بين السنوات داخل كل امتحان، وانقل الإجابات النموذجية إلى ملحق مستقل في نهاية الملف مع توحيد الترقيم س١، س٢.',
  },
  {
    label: 'انتقاء دروس واستبعاد أخرى',
    subtitle: 'استخراج أسئلة وحدات مختارة فقط مع استثناء الأبواب غير المطلوبة بدقة',
    category: 'تصفية انتقائية',
    text: 'هات أسئلة وتدريبات الدرس الأول والدرس الثاني فقط على حسب ترتيب الفهرس، وسيب الدرس الثالث دون استخراجه.',
  },
  {
    label: 'فحص شامل لفهرس المصادر',
    subtitle: 'استعراض تفصيلي للأبواب والدروس وسنوات الامتحانات قبل بدء التجميع',
    category: 'تحليل وفهرسة',
    text: 'ما هي الدروس والأبواب والأقسام الموجودة في المصادر المحددة وما هي السنوات المرصودة؟ اعرض الفهرس الكامل بشكل منظم.',
  },
];

export const QUICK_REFINEMENTS: string[] = [
  'انقل الإجابات في ملحق ختامي',
  'رتب الامتحانات من الأحدث للأقدم',
  'وحّد ترقيم الأسئلة (س١، س٢)',
  'أضف مقدمة موجزة وحسّن العناوين',
];

export const PIPELINE_STEPS_ORDER: Array<{
  id: CompilerPipelineProgress['stage'];
  label: string;
}> = [
  { id: 'converting_sources', label: 'تجهيز المصادر' },
  { id: 'planning', label: 'خطة الهيكلة' },
  { id: 'extracting', label: 'الاستخلاص' },
  { id: 'assembling', label: 'الدمج' },
  { id: 'auditing', label: 'التدقيق والختم' },
];

export const ORGANIZATION_OPTIONS: Array<CustomSelectOption<OrganizationMode | 'auto'>> = [
  {
    value: 'auto',
    label: 'تلقائي حسب صياغة الطلب',
    description: 'يستنتج الترتيب الأنسب من أوامرك',
  },
  {
    value: 'by_book_order',
    label: 'ترتيب الدروس والفهرس الأصلي',
    description: 'يلتزم بتسلسل الكتاب الأصلي',
  },
  {
    value: 'by_exam_year',
    label: 'ترتيب زمني بسنوات الامتحانات',
    description: 'يفصل كل سنة امتحانية على حدة',
  },
  {
    value: 'by_source',
    label: 'مجمّع حسب كل كتاب ومصدر',
    description: 'باب مستقل لكل مصدر مختار',
  },
  {
    value: 'unified_bank',
    label: 'بنك أسئلة موحّد',
    description: 'يدمج البنود المتقاربة موضوعياً',
  },
];

export const ANSWERS_PLACEMENT_OPTIONS: Array<CustomSelectOption<AnswersPlacementOverride>> = [
  {
    value: 'auto',
    label: 'تلقائي حسب الطلب',
    description: 'يتبع صياغة الأمر المكتوب',
  },
  {
    value: 'inline',
    label: 'مضمّنة أسفل كل سؤال',
    description: 'تبقى الإجابات في موضعها الأصلي',
  },
  {
    value: 'appendix',
    label: 'ملحق إجابات ختامي مستقل',
    description: 'ينقل الإجابات إلى نهاية التجميعة',
  },
  {
    value: 'exclude',
    label: 'بدون إجابات (أسئلة فقط)',
    description: 'نسخة اختبارية جاهزة للطباعة',
  },
];

export const REPETITION_POLICY_OPTIONS: Array<CustomSelectOption<RepetitionPolicy>> = [
  {
    value: 'preserve_across_exams',
    label: 'حفظ التكرار بين الامتحانات',
    description: 'يحذف تكرار السطر الواحد ويُبقي تكرار السنوات',
  },
  {
    value: 'preserve_with_frequency_note',
    label: 'حفظ التكرار مع وسم السنوات',
    description: 'يضيف إشارة بسنوات ورود السؤال المكرر',
  },
  {
    value: 'deduplicate_bank',
    label: 'دمج المكرر في بنك موحّد',
    description: 'يحذف التكرار بين الكتب ويحتفظ بنسخة واحدة',
  },
];

export const TRI_STATE_TOGGLE_OPTIONS: Array<CustomSelectOption<TriStateToggle>> = [
  { value: 'auto', label: 'تلقائي' },
  { value: 'on', label: 'مفعّل' },
  { value: 'off', label: 'معطّل' },
];

export const FONT_PROFILE_OPTIONS: Array<CustomSelectOption<FontProfileId>> = Object.values(
  TYPOGRAPHY_PROFILES
).map((p) => ({
  value: p.id,
  label: `${p.labelArabic} (${p.arabicFont} ${p.arabicBodyPt}pt)`,
}));
