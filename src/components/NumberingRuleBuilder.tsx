import React, { useState } from 'react';
import { Plus, Trash2, Save, RotateCcw } from 'lucide-react';
import { CustomSelect } from './ui';
import type {
  CustomNumberingBlueprint,
  ExamHeaderStyle,
  MainQuestionStyle,
  SubSectionStyle,
  ItemNumberStyle,
  ChoiceStyle,
  BulletAction,
  ResetScope,
} from '../api/docxNumberingApi';
import {
  NUMBERING_PRESET_META,
  createDefaultExactBlueprint,
  createPresetBlueprint,
  type NumberingPresetId,
} from '../utils/numberingBlueprintStorage';

interface NumberingRuleBuilderProps {
  blueprint: CustomNumberingBlueprint;
  onChange: (next: CustomNumberingBlueprint) => void;
  onSaveAsDefault?: (bp: CustomNumberingBlueprint) => void;
  isDefaultSaved?: boolean;
}

const EXAM_HEADER_OPTIONS: Array<{ value: ExamHeaderStyle; label: string; description?: string }> = [
  { value: 'keep', label: 'الإبقاء كما في الأصل', description: 'لا يغيّر صيغة عناوين الامتحانات' },
  { value: 'arabic_dash', label: 'رقم عربي بشرطة (١- امتحان...)', description: 'ترقيم تسلسلي عربي' },
  { value: 'western_dash', label: 'رقم إنجليزي بشرطة (1- امتحان...)', description: 'ترقيم تسلسلي غربي' },
  { value: 'arabic_paren', label: 'رقم عربي بين قوسين ((١) امتحان...)', description: 'نمط أكاديمي رسمي' },
  { value: 'strip', label: 'إزالة رقم الامتحان فقط', description: 'يبقي عنوان الامتحان دون رقم سابق' },
  { value: 'custom', label: 'قالب مخصص ({n} / {en})', description: 'اكتب صيغتك الخاصة بحرية' },
];

const MAIN_QUESTION_OPTIONS: Array<{ value: MainQuestionStyle; label: string; description?: string }> = [
  { value: 'keep', label: 'الإبقاء كما في الأصل', description: 'يحافظ على [السؤال الأول]: كما طُبع' },
  { value: 'arabic_ordinal', label: 'السؤال الأول: ، السؤال الثاني:', description: 'صيغة تقليدية واضحة' },
  { value: 'bracketed_ordinal', label: '[السؤال الأول]: ، [السؤال الثاني]:', description: 'صيغة بوكليت الأزهر الرسمية' },
  { value: 'seen_arabic', label: 'س١: ، س٢: ، س٣:', description: 'صيغة مختصرة' },
  { value: 'strip', label: 'إزالة عنوان السؤال الرئيسي', description: 'يحذف كلمة السؤال الأول / س١:' },
  { value: 'custom', label: 'قالب مخصص ({ord} / {n})', description: 'مثال: السؤال ({n}):' },
];

const SUBSECTION_OPTIONS: Array<{ value: SubSectionStyle; label: string; description?: string }> = [
  { value: 'keep', label: 'الإبقاء كما في الأصل', description: 'يحافظ على (أ) أو أ) كما طُبع' },
  { value: 'arabic_paren', label: '(أ) ، (ب) ، (ج)', description: 'أحرف بين قوسين' },
  { value: 'arabic_close_paren', label: 'أ) ، ب) ، ج)', description: 'أحرف بقوس إغلاق' },
  { value: 'arabic_dash', label: 'أ- ، ب- ، ج-', description: 'أحرف بشرطة' },
  { value: 'ordinal_word', label: 'أولاً: ، ثانياً: ، ثالثاً:', description: 'ترتيب لفظي عربي' },
  { value: 'strip', label: 'إزالة ترقيم الفروع', description: 'يحذف (أ) و (ب) و أولاً:' },
  { value: 'custom', label: 'قالب مخصص ({a} / {n})', description: 'مثال: [{a}]' },
];

const ITEM_NUMBER_OPTIONS: Array<{ value: ItemNumberStyle; label: string; description?: string }> = [
  { value: 'keep', label: 'الإبقاء كما في الأصل', description: 'يحافظ على ١- أو ١) كما طُبع' },
  { value: 'arabic_dash', label: '١- ، ٢- ، ٣-', description: 'أرقام عربية بشرطة' },
  { value: 'western_dash', label: '1- ، 2- ، 3-', description: 'أرقام إنجليزية بشرطة' },
  { value: 'arabic_paren', label: '(١) ، (٢) ، (٣)', description: 'أرقام عربية بين قوسين' },
  { value: 'arabic_close_paren', label: '١) ، ٢) ، ٣)', description: 'أرقام عربية بقوس واحد' },
  { value: 'seen_arabic', label: 'س١: ، س٢: ، س٣:', description: 'صيغة سؤال مرقّم' },
  { value: 'circled', label: '① ، ② ، ③ ، ④', description: 'أرقام دائرية' },
  { value: 'strip', label: 'إزالة ترقيم الفقرات', description: 'يحذف جميع الأرقام البادئة للفقرات' },
  { value: 'custom', label: 'قالب مخصص ({n} / {en} / {c})', description: 'مثال: [{n}]' },
];

const CHOICE_OPTIONS: Array<{ value: ChoiceStyle; label: string; description?: string }> = [
  { value: 'keep', label: 'الإبقاء كما في الأصل', description: 'لا يغيّر شكل الاختيارات إلا عند الإصلاح' },
  { value: 'arabic_paren', label: '(أ) ، (ب) ، (ج) ، (د)', description: 'أحرف عربية بين قوسين' },
  { value: 'arabic_close_paren', label: 'أ) ، ب) ، ج) ، د)', description: 'أحرف عربية بقوس إغلاق' },
  { value: 'arabic_dash', label: 'أ- ، ب- ، ج- ، د-', description: 'أحرف عربية بشرطة' },
  { value: 'circled', label: '① ، ② ، ③ ، ④', description: 'أرقام دائرية تمنع التضارب مع (أ) الفرعية' },
  { value: 'arabic_dash_num', label: '١- ، ٢- ، ٣- ، ٤-', description: 'أرقام عربية متسلسلة' },
  { value: 'western_paren', label: '(1) ، (2) ، (3) ، (4)', description: 'أرقام إنجليزية بين قوسين' },
  { value: 'strip', label: 'إزالة رموز الاختيارات', description: 'يحذف رموز (أ)/(ب) أو ①②③④' },
  { value: 'custom', label: 'قالب مخصص ({a} / {c} / {n})', description: 'مثال: [{a}]' },
];

const BULLET_OPTIONS: Array<{ value: BulletAction; label: string }> = [
  { value: 'keep', label: 'الإبقاء كما هي' },
  { value: 'normalize_dot', label: 'توحيدها إلى نقطة (•)' },
  { value: 'strip', label: 'إزالة النقاط والشرطات' },
];

const RESET_SCOPE_OPTIONS: Array<{ value: ResetScope; label: string }> = [
  { value: 'per_subsection', label: 'إعادة العدّ مع كل فرع (أ / ب)' },
  { value: 'per_main_question', label: 'إعادة العدّ مع كل سؤال رئيسي' },
  { value: 'per_exam', label: 'إعادة العدّ مع كل امتحان جديد' },
  { value: 'document', label: 'ترقيم متواصل طوال الملف' },
];

export const NumberingRuleBuilder: React.FC<NumberingRuleBuilderProps> = ({
  blueprint,
  onChange,
  onSaveAsDefault,
  isDefaultSaved = false,
}) => {
  const [newMatchPrefix, setNewMatchPrefix] = useState('');
  const [newReplaceWith, setNewReplaceWith] = useState('');

  const updateLevel = <K extends keyof CustomNumberingBlueprint['levels']>(
    key: K,
    patch: Partial<CustomNumberingBlueprint['levels'][K]>
  ) => {
    onChange({
      ...blueprint,
      presetId: 'custom',
      levels: {
        ...blueprint.levels,
        [key]: {
          ...blueprint.levels[key],
          ...patch,
        },
      },
    });
  };

  const updateHygiene = <K extends keyof CustomNumberingBlueprint['hygiene']>(
    key: K,
    value: CustomNumberingBlueprint['hygiene'][K]
  ) => {
    onChange({
      ...blueprint,
      presetId: 'custom',
      hygiene: {
        ...blueprint.hygiene,
        [key]: value,
      },
    });
  };

  const handleApplyPreset = (presetId: NumberingPresetId) => {
    const next = createPresetBlueprint(presetId);
    onChange({
      ...next,
      excludedParagraphIndices: blueprint.excludedParagraphIndices || [],
    });
  };

  const handleAddOverride = () => {
    const match = newMatchPrefix.trim();
    if (!match) return;
    const nextList = [
      ...(blueprint.customOverrides || []),
      {
        id: `ov_${Date.now()}`,
        enabled: true,
        matchPrefix: match,
        replaceWith: newReplaceWith,
      },
    ];
    onChange({
      ...blueprint,
      presetId: 'custom',
      customOverrides: nextList,
    });
    setNewMatchPrefix('');
    setNewReplaceWith('');
  };

  const handleToggleOverride = (id: string) => {
    onChange({
      ...blueprint,
      presetId: 'custom',
      customOverrides: (blueprint.customOverrides || []).map((r) =>
        r.id === id ? { ...r, enabled: !r.enabled } : r
      ),
    });
  };

  const handleRemoveOverride = (id: string) => {
    onChange({
      ...blueprint,
      presetId: 'custom',
      customOverrides: (blueprint.customOverrides || []).filter((r) => r.id !== id),
    });
  };

  return (
    <div className="space-y-5">
      {/* Quick Presets Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
              قوالب الترقيم الجاهزة والتخصيص حسب المستوى
            </h3>
            <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
              اختر قالباً جاهزاً أو عدّل كل مستوى بحرية كاملة — يمكنك حفظ إعداداتك لتُطبّق تلقائياً قبل أي تحويل
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onSaveAsDefault && (
              <button
                id="btn-save-default-numbering-rules"
                type="button"
                onClick={() => onSaveAsDefault(blueprint)}
                className="px-3 py-1.5 rounded-lg border border-[#DDD7CD] dark:border-[#34312C] bg-white dark:bg-[#1C1B18] hover:bg-[#FAF8F4] dark:hover:bg-[#22201D] text-[#2E2B27] dark:text-[#F2EFE9] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isDefaultSaved ? 'تم الحفظ كقواعد افتراضية' : 'حفظ كقواعدي قبل التحويل'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onChange(createDefaultExactBlueprint())}
              className="px-2.5 py-1.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2C28] text-[#5E584F] dark:text-[#968F83] hover:text-[#171614] dark:hover:text-[#F2EFE9] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              title="إعادة ضبط القواعد إلى مطابق للأصل 100%"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إعادة ضبط</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {NUMBERING_PRESET_META.map((preset) => {
            const active = blueprint.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset.id)}
                className={`p-2.5 rounded-lg border text-right transition-colors cursor-pointer space-y-0.5 ${
                  active
                    ? 'border-[#171614] dark:border-[#56A88B]/35 bg-[#171614]/5 dark:bg-[#56A88B]/10'
                    : 'border-[#E5E0D8] dark:border-[#22293A] bg-white dark:bg-[#181715] hover:border-[#C8C1B6] dark:hover:border-[#36415B]'
                }`}
              >
                <p
                  className={`text-xs font-bold ${
                    active ? 'text-[#171614] dark:text-[#56A88B]' : 'text-[#2E2B27] dark:text-[#E5E0D8]'
                  }`}
                >
                  {preset.shortLabel}
                </p>
                <p className="text-[10px] text-[#7C7569] dark:text-[#968F83] leading-snug line-clamp-2">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 6 Independent Structural Level Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* Level 1: Exam Headers */}
        <div className="p-3.5 rounded-xl border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
              1. عناوين الامتحانات والنماذج
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5E584F] dark:text-[#968F83] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(blueprint.levels.examHeaders.resequence)}
                onChange={(e) => updateLevel('examHeaders', { resequence: e.target.checked })}
                className="rounded border-[#DDD7CD]"
              />
              <span>إعادة التسلسل</span>
            </label>
          </div>
          <CustomSelect
            value={blueprint.levels.examHeaders.style}
            onChange={(val) => updateLevel('examHeaders', { style: val as ExamHeaderStyle })}
            options={EXAM_HEADER_OPTIONS}
            ariaLabel="نمط عناوين الامتحانات"
          />
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5E584F] dark:text-[#968F83]">
              <span>يبدأ من:</span>
              <input
                type="number"
                min={1}
                max={999}
                value={blueprint.levels.examHeaders.startFrom ?? 1}
                onChange={(e) =>
                  updateLevel('examHeaders', { startFrom: Math.max(1, parseInt(e.target.value, 10) || 1) })
                }
                className="w-16 px-2 py-1 text-xs font-mono text-center bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-md"
              />
            </label>
            {blueprint.levels.examHeaders.style === 'custom' && (
              <input
                type="text"
                value={blueprint.levels.examHeaders.customTemplate || ''}
                onChange={(e) => updateLevel('examHeaders', { customTemplate: e.target.value })}
                placeholder="مثال: نموذج ({n}) -"
                className="flex-1 min-w-[140px] px-2.5 py-1 text-xs bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-md"
              />
            )}
          </div>
        </div>

        {/* Level 2: Main Questions */}
        <div className="p-3.5 rounded-xl border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
              2. الأسئلة الرئيسية ([السؤال الأول]: ...)
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5E584F] dark:text-[#968F83] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(blueprint.levels.mainQuestions.resequence)}
                onChange={(e) => updateLevel('mainQuestions', { resequence: e.target.checked })}
                className="rounded border-[#DDD7CD]"
              />
              <span>إعادة التسلسل</span>
            </label>
          </div>
          <CustomSelect
            value={blueprint.levels.mainQuestions.style}
            onChange={(val) => updateLevel('mainQuestions', { style: val as MainQuestionStyle })}
            options={MAIN_QUESTION_OPTIONS}
            ariaLabel="نمط الأسئلة الرئيسية"
          />
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5E584F] dark:text-[#968F83] cursor-pointer">
              <input
                type="checkbox"
                checked={blueprint.levels.mainQuestions.resetPerExam !== false}
                onChange={(e) => updateLevel('mainQuestions', { resetPerExam: e.target.checked })}
                className="rounded border-[#DDD7CD]"
              />
              <span>إعادة العدّ مع كل امتحان</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5E584F] dark:text-[#968F83]">
              <span>من:</span>
              <input
                type="number"
                min={1}
                max={999}
                value={blueprint.levels.mainQuestions.startFrom ?? 1}
                onChange={(e) =>
                  updateLevel('mainQuestions', {
                    startFrom: Math.max(1, parseInt(e.target.value, 10) || 1),
                  })
                }
                className="w-16 px-2 py-1 text-xs font-mono text-center bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-md"
              />
            </label>
            {blueprint.levels.mainQuestions.style === 'custom' && (
              <input
                type="text"
                value={blueprint.levels.mainQuestions.customTemplate || ''}
                onChange={(e) => updateLevel('mainQuestions', { customTemplate: e.target.value })}
                placeholder="مثال: [السؤال {ord}]:"
                className="flex-1 min-w-[140px] px-2.5 py-1 text-xs bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-md"
              />
            )}
          </div>
        </div>

        {/* Level 3: Sub-sections */}
        <div className="p-3.5 rounded-xl border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
              3. الفروع الفرعية ((أ) ، (ب) ، أولاً:)
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5E584F] dark:text-[#968F83] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(blueprint.levels.subSections.resequence)}
                onChange={(e) => updateLevel('subSections', { resequence: e.target.checked })}
                className="rounded border-[#DDD7CD]"
              />
              <span>إعادة التسلسل</span>
            </label>
          </div>
          <CustomSelect
            value={blueprint.levels.subSections.style}
            onChange={(val) => updateLevel('subSections', { style: val as SubSectionStyle })}
            options={SUBSECTION_OPTIONS}
            ariaLabel="نمط الفروع الفرعية"
          />
          <div className="flex flex-wrap items-center gap-2">
            <CustomSelect
              value={blueprint.levels.subSections.resetScope || 'per_main_question'}
              onChange={(val) => updateLevel('subSections', { resetScope: val as ResetScope })}
              options={RESET_SCOPE_OPTIONS}
              ariaLabel="نطاق إعادة عد الفروع"
              className="flex-1 min-w-[180px]"
            />
            {blueprint.levels.subSections.style === 'custom' && (
              <input
                type="text"
                value={blueprint.levels.subSections.customTemplate || ''}
                onChange={(e) => updateLevel('subSections', { customTemplate: e.target.value })}
                placeholder="مثال: [{a}]"
                className="w-36 px-2.5 py-1.5 text-xs bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-md"
              />
            )}
          </div>
        </div>

        {/* Level 4: Numbered Items */}
        <div className="p-3.5 rounded-xl border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
              4. الفقرات والأسئلة الفرعية (١- ، ٢- ، س١:)
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5E584F] dark:text-[#968F83] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(blueprint.levels.numberedItems.resequence)}
                onChange={(e) => updateLevel('numberedItems', { resequence: e.target.checked })}
                className="rounded border-[#DDD7CD]"
              />
              <span>إعادة التسلسل</span>
            </label>
          </div>
          <CustomSelect
            value={blueprint.levels.numberedItems.style}
            onChange={(val) => updateLevel('numberedItems', { style: val as ItemNumberStyle })}
            options={ITEM_NUMBER_OPTIONS}
            ariaLabel="نمط الفقرات المرقمة"
          />
          <div className="flex flex-wrap items-center gap-2">
            <CustomSelect
              value={blueprint.levels.numberedItems.resetScope || 'per_subsection'}
              onChange={(val) => updateLevel('numberedItems', { resetScope: val as ResetScope })}
              options={RESET_SCOPE_OPTIONS}
              ariaLabel="نطاق إعادة عد الفقرات"
              className="flex-1 min-w-[165px]"
            />
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5E584F] dark:text-[#968F83]">
              <span>من:</span>
              <input
                type="number"
                min={1}
                max={999}
                value={blueprint.levels.numberedItems.startFrom ?? 1}
                onChange={(e) =>
                  updateLevel('numberedItems', {
                    startFrom: Math.max(1, parseInt(e.target.value, 10) || 1),
                  })
                }
                className="w-16 px-2 py-1 text-xs font-mono text-center bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-md"
              />
            </label>
            {blueprint.levels.numberedItems.style === 'custom' && (
              <input
                type="text"
                value={blueprint.levels.numberedItems.customTemplate || ''}
                onChange={(e) => updateLevel('numberedItems', { customTemplate: e.target.value })}
                placeholder="مثال: ({n})-"
                className="w-full px-2.5 py-1 text-xs bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-md"
              />
            )}
          </div>
        </div>

        {/* Level 5: MCQ Choices */}
        <div className="p-3.5 rounded-xl border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
              5. اختيارات الاختيار من متعدد ((أ)(ب)(ج)(د) / ①②③④)
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5E584F] dark:text-[#968F83] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(blueprint.levels.choices.resequence)}
                onChange={(e) => updateLevel('choices', { resequence: e.target.checked })}
                className="rounded border-[#DDD7CD]"
              />
              <span>إعادة التسلسل</span>
            </label>
          </div>
          <CustomSelect
            value={blueprint.levels.choices.style}
            onChange={(val) => updateLevel('choices', { style: val as ChoiceStyle })}
            options={CHOICE_OPTIONS}
            ariaLabel="نمط اختيارات المتعدد"
          />
          {blueprint.levels.choices.style === 'custom' && (
            <input
              type="text"
              value={blueprint.levels.choices.customTemplate || ''}
              onChange={(e) => updateLevel('choices', { customTemplate: e.target.value })}
              placeholder="مثال: [{a}] أو {c} -"
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-md"
            />
          )}
        </div>

        {/* Level 6: Bullets */}
        <div className="p-3.5 rounded-xl border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] space-y-2.5">
          <span className="block text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
            6. النقاط والشرطات (• / - / ▪)
          </span>
          <CustomSelect
            value={blueprint.levels.bullets.action}
            onChange={(val) => updateLevel('bullets', { action: val as BulletAction })}
            options={BULLET_OPTIONS}
            ariaLabel="إجراء النقاط والشرطات"
          />
          <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
            الرموز المتاحة للقوالب المخصصة: <code className="font-mono">{'{n}'}</code> عربي ·{' '}
            <code className="font-mono">{'{en}'}</code> إنجليزي ·{' '}
            <code className="font-mono">{'{a}'}</code> حرف ·{' '}
            <code className="font-mono">{'{c}'}</code> دائري ·{' '}
            <code className="font-mono">{'{ord}'}</code> ترتيبي
          </p>
        </div>
      </div>

      {/* Hygiene & Anomaly Repair Switches */}
      <div className="p-4 rounded-xl border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] space-y-3">
        <h4 className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
          قواعد الإصلاح التلقائي لعيوب الترقيم وحماية المحتوى
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#4C4740] dark:text-[#C5BEB3]">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={blueprint.hygiene.removeFloatingOrphanQuestions}
              onChange={(e) => updateHygiene('removeFloatingOrphanQuestions', e.target.checked)}
              className="rounded border-[#DDD7CD]"
            />
            <span>حذف أسطر «س١٤:» / «س٥:» الفارغة العائمة فوق الأسئلة</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={blueprint.hygiene.fixDoublePrefixes}
              onChange={(e) => updateHygiene('fixDoublePrefixes', e.target.checked)}
              className="rounded border-[#DDD7CD]"
            />
            <span>إزالة الازدواجية في نفس السطر (مثل «س٢٥: ١-» ← «١-»)</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={blueprint.hygiene.repairBrokenChoiceSequences}
              onChange={(e) => updateHygiene('repairBrokenChoiceSequences', e.target.checked)}
              className="rounded border-[#DDD7CD]"
            />
            <span>إصلاح تسلسل الاختيارات المكسور ((أ)(ب)(أ)(ب) أو ٤))</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={blueprint.hygiene.resequenceDuplicateItemNumbers}
              onChange={(e) => updateHygiene('resequenceDuplicateItemNumbers', e.target.checked)}
              className="rounded border-[#DDD7CD]"
            />
            <span>تصحيح الأرقام المتكررة المتتالية (٤- ثم ٤- ← ٤- ثم ٥-)</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={blueprint.hygiene.stripStrayTrueFalseParens}
              onChange={(e) => updateHygiene('stripStrayTrueFalseParens', e.target.checked)}
              className="rounded border-[#DDD7CD]"
            />
            <span>حذف أقواس صح/خطأ الفارغة ( ) المتسربة للأسئلة غير صح/خطأ</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={blueprint.hygiene.stripWordAutoLists}
              onChange={(e) => updateHygiene('stripWordAutoLists', e.target.checked)}
              className="rounded border-[#DDD7CD]"
            />
            <span>تحرير قوائم الترقيم التلقائي لوورد لمنع تغيّرها عند النسخ</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={blueprint.hygiene.preserveQuranVerses}
              onChange={(e) => updateHygiene('preserveQuranVerses', e.target.checked)}
              className="rounded border-[#DDD7CD]"
            />
            <span>حماية الآيات القرآنية ﴿...﴾ وأرقامها من أي تعديل</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={blueprint.hygiene.includeTables}
              onChange={(e) => updateHygiene('includeTables', e.target.checked)}
              className="rounded border-[#DDD7CD]"
            />
            <span>تطبيق القواعد داخل خلايا الجداول أيضاً</span>
          </label>
        </div>
      </div>

      {/* Custom Literal Prefix Override Rules */}
      <div className="p-4 rounded-xl border border-[#E5E0D8]/80 dark:border-[#2A2825] bg-[#F6F4EF] dark:bg-[#141311] space-y-3">
        <div className="space-y-0.5">
          <h4 className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
            قواعد استبدال بادئات مخصصة يدوياً (اختياري)
          </h4>
          <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
            حدد أي بادئة نصية بعينها لاستبدالها بما تريد (أو اترك الاستبدال فارغاً لحذفها) — مثال: استبدال «س١:» بـ «السؤال الأول:»
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newMatchPrefix}
            onChange={(e) => setNewMatchPrefix(e.target.value)}
            placeholder="البادئة الأصلية (مثال: س١:)"
            className="flex-1 min-w-[160px] px-3 py-1.5 text-xs bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-lg"
          />
          <input
            type="text"
            value={newReplaceWith}
            onChange={(e) => setNewReplaceWith(e.target.value)}
            placeholder="البديل (اتركه فارغاً للحذف)"
            className="flex-1 min-w-[160px] px-3 py-1.5 text-xs bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-lg"
          />
          <button
            type="button"
            disabled={!newMatchPrefix.trim()}
            onClick={handleAddOverride}
            className="px-3.5 py-1.5 rounded-lg bg-[#171614] dark:bg-[#2E6F5A] hover:bg-[#2E2B27] dark:hover:bg-[#255A49] text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-45 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة قاعدة</span>
          </button>
        </div>

        {(blueprint.customOverrides || []).length > 0 && (
          <div className="divide-y divide-[#E5E0D8]/70 dark:divide-[#2A2825] border border-[#E5E0D8]/80 dark:border-[#2A2825] rounded-lg bg-white dark:bg-[#181715]">
            {(blueprint.customOverrides || []).map((rule) => (
              <div key={rule.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer min-w-0">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={() => handleToggleOverride(rule.id)}
                    className="rounded border-[#DDD7CD]"
                  />
                  <span className="font-mono text-[#9F2B1D] dark:text-[#E68A7C] bg-[#FAEEEB] dark:bg-[#2B1714] px-1.5 py-0.5 rounded">
                    {rule.matchPrefix}
                  </span>
                  <span className="text-[#968F83]">←</span>
                  <span className="font-mono text-[#1B4D3E] dark:text-[#56A88B] bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 px-1.5 py-0.5 rounded">
                    {rule.replaceWith || 'حذف البادئة'}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => handleRemoveOverride(rule.id)}
                  className="p-1 text-[#968F83] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] cursor-pointer"
                  aria-label="حذف القاعدة"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
