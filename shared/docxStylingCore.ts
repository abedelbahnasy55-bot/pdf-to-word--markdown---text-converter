/**
 * Unified Word (.docx) & Adobe InDesign Semantic Styles + Pre-Publish Audit Core.
 *
 * Shared identically across Browser, Express Server, MCP Server, and CLI Batch Runners.
 * Performs surgical OOXML `word/styles.xml` injection, `<w:pStyle>` & `<w:rStyle>` tagging,
 * designer `.docx`/`.dotx` template inspection & mapping, direct-override cleanup for clean
 * InDesign Place/Import workflows, and deterministic Pre-Publish QA verification.
 */

import JSZip from 'jszip';

export type ParagraphStyleRole =
  | 'book_title'
  | 'unit_heading'
  | 'section_heading'
  | 'sub_heading'
  | 'body_text'
  | 'quran_verse'
  | 'arabic_poetry'
  | 'question_stem'
  | 'mcq_option'
  | 'answer_key'
  | 'note_callout'
  | 'numbered_item'
  | 'bullet_item'
  | 'footnote_text'
  | 'table_header'
  | 'table_body';

export type CharacterStyleRole =
  | 'grammar_underline'
  | 'emphasis_bold'
  | 'key_term'
  | 'english_inline'
  | 'math_inline';

export type DesignerTargetApp = 'both' | 'word' | 'indesign';
export type PageFormatId = 'A4' | 'B5';

export interface ParagraphStyleSpec {
  role: ParagraphStyleRole;
  styleId: string;
  styleName: string;
  labelArabic: string;
  shortTag: string;
  accentColor: string;
  fontArabic: string;
  fontLatin: string;
  sizePt: number;
  colorHex: string;
  bold?: boolean;
  italic?: boolean;
  alignment: 'right' | 'center' | 'both' | 'left';
  spaceBeforePt: number;
  spaceAfterPt: number;
  lineSpacingMultiple: number;
  shadingHex?: string;
  borderBottomHex?: string;
  indentRightPt?: number;
  keepNext?: boolean;
  outlineLevel?: number;
}

export interface CharacterStyleSpec {
  role: CharacterStyleRole;
  styleId: string;
  styleName: string;
  labelArabic: string;
  fontArabic: string;
  fontLatin: string;
  colorHex?: string;
  bold?: boolean;
  underline?: boolean;
}

export interface DesignerStyleKit {
  id: string;
  nameArabic: string;
  descriptionArabic: string;
  targetApp: DesignerTargetApp;
  pageFormat: PageFormatId;
  cleanDirectFormatting: boolean;
  paragraphStyles: Record<ParagraphStyleRole, ParagraphStyleSpec>;
  characterStyles: Record<CharacterStyleRole, CharacterStyleSpec>;
}

export interface TemplateStyleEntry {
  styleId: string;
  name: string;
  type: 'paragraph' | 'character' | 'table' | 'numbering' | 'other';
  basedOn?: string;
  fontAscii?: string;
  fontCs?: string;
  sizePt?: number;
  colorHex?: string;
  bold?: boolean;
  isCustom: boolean;
  rawXml: string;
}

export interface TemplateInspectionResult {
  totalStyles: number;
  paragraphStyles: TemplateStyleEntry[];
  characterStyles: TemplateStyleEntry[];
  suggestedRoleMap: Partial<Record<ParagraphStyleRole, string>>;
  suggestedCharRoleMap: Partial<Record<CharacterStyleRole, string>>;
}

export interface StyledParagraphBlock {
  index: number;
  text: string;
  detectedRole: ParagraphStyleRole;
  confidence: number;
  existingStyleId: string | null;
  inTable: boolean;
  isTableHeaderRow: boolean;
  hasUnderline: boolean;
  hasQuran: boolean;
  hasPoetry: boolean;
  hasLatin: boolean;
  hasMath: boolean;
  hasAutoList: boolean;
  wordCount: number;
  isRtl: boolean;
}

export interface DocumentStyleAnalysisReport {
  totalParagraphs: number;
  nonEmptyParagraphs: number;
  totalWords: number;
  existingNamedStyleCount: number;
  existingStyleIds: string[];
  roleCounts: Record<ParagraphStyleRole, number>;
  underlineRunsCount: number;
  quranParagraphsCount: number;
  poetryParagraphsCount: number;
  questionParagraphsCount: number;
  tableParagraphsCount: number;
  bilingualRatioPercent: number;
  headingOutline: Array<{ index: number; role: ParagraphStyleRole; text: string }>;
  blocks: StyledParagraphBlock[];
}

export interface StyleRoleOverrideInput {
  styleId?: string;
  styleName?: string;
  fontArabic?: string;
  fontLatin?: string;
  sizePt?: number;
  colorHex?: string;
  bold?: boolean;
  italic?: boolean;
  alignment?: 'right' | 'center' | 'both' | 'left';
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  lineSpacingMultiple?: number;
  shadingHex?: string;
}

export interface ApplyDesignerStylesOptions {
  kitId?: string;
  customKit?: DesignerStyleKit;
  targetApp?: DesignerTargetApp;
  pageFormat?: PageFormatId;
  cleanDirectFormatting?: boolean;
  roleOverrides?: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
  paragraphRoleOverrides?: Record<number, ParagraphStyleRole>;
  templateBuffer?: Uint8Array;
  templateRoleMap?: Partial<Record<ParagraphStyleRole, string>>;
  templateCharRoleMap?: Partial<Record<CharacterStyleRole, string>>;
}

export interface InDesignMappingEntry {
  role: ParagraphStyleRole | CharacterStyleRole;
  kind: 'paragraph' | 'character';
  labelArabic: string;
  wordStyleId: string;
  wordStyleName: string;
  indesignSuggestedName: string;
  countInDocument: number;
  fontArabic: string;
  sizePt?: number;
  colorHex?: string;
}

export interface InDesignMappingManifest {
  version: string;
  generatedAt: string;
  kitId: string;
  kitNameArabic: string;
  targetApp: DesignerTargetApp;
  pageFormat: PageFormatId;
  usedCustomTemplate: boolean;
  cleanDirectFormatting: boolean;
  totalTaggedParagraphs: number;
  totalTaggedCharacterRuns: number;
  entries: InDesignMappingEntry[];
}

export interface ApplyDesignerStylesResult {
  buffer: Uint8Array;
  stats: {
    totalParagraphs: number;
    styledParagraphs: number;
    characterRunsTagged: number;
    underlineRunsPreserved: number;
    directOverridesCleaned: number;
    uniqueStylesInjected: number;
    roleCounts: Record<ParagraphStyleRole, number>;
  };
  manifest: InDesignMappingManifest;
  mappingGuideText: string;
}

export interface PrePublishCheckItem {
  id: string;
  titleArabic: string;
  status: 'pass' | 'warn' | 'fail';
  detailArabic: string;
  count?: number;
  fixHintArabic?: string;
}

export interface PrePublishAuditReport {
  readinessStatus: 'ready' | 'needs_attention' | 'blocked';
  passedCount: number;
  warningCount: number;
  failedCount: number;
  totalChecks: number;
  readinessPercent: number;
  checks: PrePublishCheckItem[];
  summary: {
    totalParagraphs: number;
    namedStylesRatioPercent: number;
    arabicRtlCoveragePercent: number;
    quranVersesCount: number;
    underlineRunsCount: number;
    doubleNumberingCount: number;
    garbledCharsCount: number;
    tablesCount: number;
  };
}

export const ALL_PARAGRAPH_STYLE_ROLES: readonly ParagraphStyleRole[] = [
  'book_title',
  'unit_heading',
  'section_heading',
  'sub_heading',
  'body_text',
  'quran_verse',
  'arabic_poetry',
  'question_stem',
  'mcq_option',
  'answer_key',
  'note_callout',
  'numbered_item',
  'bullet_item',
  'footnote_text',
  'table_header',
  'table_body',
] as const;

export const ALL_CHARACTER_STYLE_ROLES: readonly CharacterStyleRole[] = [
  'grammar_underline',
  'emphasis_bold',
  'key_term',
  'english_inline',
  'math_inline',
] as const;

function createEmptyRoleCounts(): Record<ParagraphStyleRole, number> {
  return {
    book_title: 0,
    unit_heading: 0,
    section_heading: 0,
    sub_heading: 0,
    body_text: 0,
    quran_verse: 0,
    arabic_poetry: 0,
    question_stem: 0,
    mcq_option: 0,
    answer_key: 0,
    note_callout: 0,
    numbered_item: 0,
    bullet_item: 0,
    footnote_text: 0,
    table_header: 0,
    table_body: 0,
  };
}

function buildDefaultCharacterStyles(
  fontArabic: string,
  fontLatin: string
): Record<CharacterStyleRole, CharacterStyleSpec> {
  return {
    grammar_underline: {
      role: 'grammar_underline',
      styleId: 'CS_GrammarUnderline',
      styleName: 'CS_GrammarUnderline',
      labelArabic: 'كلمة للإعراب (تسطير)',
      fontArabic,
      fontLatin,
      colorHex: '0F172A',
      bold: true,
      underline: true,
    },
    emphasis_bold: {
      role: 'emphasis_bold',
      styleId: 'CS_EmphasisBold',
      styleName: 'CS_EmphasisBold',
      labelArabic: 'توكيد عريض',
      fontArabic,
      fontLatin,
      bold: true,
    },
    key_term: {
      role: 'key_term',
      styleId: 'CS_KeyTerm',
      styleName: 'CS_KeyTerm',
      labelArabic: 'مصطلح بارز',
      fontArabic,
      fontLatin,
      colorHex: '1E3A8A',
      bold: true,
    },
    english_inline: {
      role: 'english_inline',
      styleId: 'CS_EnglishInline',
      styleName: 'CS_EnglishInline',
      labelArabic: 'مصطلح إنجليزي متداخل',
      fontArabic,
      fontLatin,
    },
    math_inline: {
      role: 'math_inline',
      styleId: 'CS_MathInline',
      styleName: 'CS_MathInline',
      labelArabic: 'معادلة ورموز رياضية',
      fontArabic: 'Cambria Math',
      fontLatin: 'Cambria Math',
      colorHex: '1E3A8A',
    },
  };
}

function buildKitParagraphStyles(cfg: {
  arabicFont: string;
  headingFont: string;
  latinFont: string;
  bodyPt: number;
  lineSpacing: number;
  titleColor: string;
  unitColor: string;
  unitBg: string;
  sectionColor: string;
  subColor: string;
  bodyColor: string;
  quranColor: string;
  quranBg: string;
  poetryColor: string;
  questionColor: string;
  optionColor: string;
  answerColor: string;
  noteColor: string;
  noteBg: string;
  tableHeaderBg: string;
}): Record<ParagraphStyleRole, ParagraphStyleSpec> {
  return {
    book_title: {
      role: 'book_title',
      styleId: 'PS_BookTitle',
      styleName: 'PS_BookTitle',
      labelArabic: 'عنوان الكتاب',
      shortTag: 'عنوان كتاب',
      accentColor: '#1E3A8A',
      fontArabic: cfg.headingFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt + 8,
      colorHex: cfg.titleColor,
      bold: true,
      alignment: 'center',
      spaceBeforePt: 14,
      spaceAfterPt: 12,
      lineSpacingMultiple: 1.25,
      keepNext: true,
      outlineLevel: 0,
    },
    unit_heading: {
      role: 'unit_heading',
      styleId: 'PS_UnitHeading',
      styleName: 'PS_UnitHeading',
      labelArabic: 'عنوان الوحدة / الفصل',
      shortTag: 'وحدة / فصل',
      accentColor: '#0B4F2C',
      fontArabic: cfg.headingFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt + 5,
      colorHex: cfg.unitColor,
      bold: true,
      alignment: 'right',
      spaceBeforePt: 14,
      spaceAfterPt: 8,
      lineSpacingMultiple: 1.3,
      shadingHex: cfg.unitBg,
      borderBottomHex: cfg.unitColor,
      keepNext: true,
      outlineLevel: 0,
    },
    section_heading: {
      role: 'section_heading',
      styleId: 'PS_SectionHeading',
      styleName: 'PS_SectionHeading',
      labelArabic: 'عنوان رئيسي',
      shortTag: 'عنوان رئيسي',
      accentColor: '#1D4ED8',
      fontArabic: cfg.headingFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt + 3,
      colorHex: cfg.sectionColor,
      bold: true,
      alignment: 'right',
      spaceBeforePt: 12,
      spaceAfterPt: 6,
      lineSpacingMultiple: 1.3,
      borderBottomHex: cfg.sectionColor,
      keepNext: true,
      outlineLevel: 1,
    },
    sub_heading: {
      role: 'sub_heading',
      styleId: 'PS_SubHeading',
      styleName: 'PS_SubHeading',
      labelArabic: 'عنوان فرعي',
      shortTag: 'عنوان فرعي',
      accentColor: '#9A6B00',
      fontArabic: cfg.headingFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt + 1,
      colorHex: cfg.subColor,
      bold: true,
      alignment: 'right',
      spaceBeforePt: 8,
      spaceAfterPt: 4,
      lineSpacingMultiple: 1.35,
      keepNext: true,
      outlineLevel: 2,
    },
    body_text: {
      role: 'body_text',
      styleId: 'PS_BodyText',
      styleName: 'PS_BodyText',
      labelArabic: 'متن النص',
      shortTag: 'متن',
      accentColor: '#475569',
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt,
      colorHex: cfg.bodyColor,
      bold: false,
      alignment: 'both',
      spaceBeforePt: 0,
      spaceAfterPt: 6,
      lineSpacingMultiple: cfg.lineSpacing,
    },
    quran_verse: {
      role: 'quran_verse',
      styleId: 'PS_QuranVerse',
      styleName: 'PS_QuranVerse',
      labelArabic: 'آية قرآنية',
      shortTag: 'آية قرآنية',
      accentColor: '#065F46',
      fontArabic: 'Amiri',
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt + 1,
      colorHex: cfg.quranColor,
      bold: false,
      alignment: 'center',
      spaceBeforePt: 8,
      spaceAfterPt: 8,
      lineSpacingMultiple: 1.55,
      shadingHex: cfg.quranBg,
    },
    arabic_poetry: {
      role: 'arabic_poetry',
      styleId: 'PS_ArabicPoetry',
      styleName: 'PS_ArabicPoetry',
      labelArabic: 'بيت شعر',
      shortTag: 'بيت شعر',
      accentColor: '#7C2D12',
      fontArabic: 'Amiri',
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt,
      colorHex: cfg.poetryColor,
      bold: false,
      alignment: 'center',
      spaceBeforePt: 4,
      spaceAfterPt: 4,
      lineSpacingMultiple: 1.45,
    },
    question_stem: {
      role: 'question_stem',
      styleId: 'PS_QuestionStem',
      styleName: 'PS_QuestionStem',
      labelArabic: 'رأس سؤال',
      shortTag: 'سؤال',
      accentColor: '#991B1B',
      fontArabic: cfg.headingFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt,
      colorHex: cfg.questionColor,
      bold: true,
      alignment: 'right',
      spaceBeforePt: 8,
      spaceAfterPt: 4,
      lineSpacingMultiple: 1.4,
      keepNext: true,
    },
    mcq_option: {
      role: 'mcq_option',
      styleId: 'PS_McqOption',
      styleName: 'PS_McqOption',
      labelArabic: 'اختيار متعدد',
      shortTag: 'اختيار',
      accentColor: '#0369A1',
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: Math.max(11, cfg.bodyPt - 0.5),
      colorHex: cfg.optionColor,
      bold: false,
      alignment: 'right',
      spaceBeforePt: 2,
      spaceAfterPt: 3,
      lineSpacingMultiple: 1.35,
      indentRightPt: 18,
    },
    answer_key: {
      role: 'answer_key',
      styleId: 'PS_AnswerKey',
      styleName: 'PS_AnswerKey',
      labelArabic: 'إجابة نموذجية',
      shortTag: 'إجابة',
      accentColor: '#15803D',
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt,
      colorHex: cfg.answerColor,
      bold: true,
      alignment: 'right',
      spaceBeforePt: 4,
      spaceAfterPt: 6,
      lineSpacingMultiple: 1.4,
    },
    note_callout: {
      role: 'note_callout',
      styleId: 'PS_NoteCallout',
      styleName: 'PS_NoteCallout',
      labelArabic: 'ملحوظة وتنبيه',
      shortTag: 'ملحوظة',
      accentColor: '#B45309',
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: Math.max(11, cfg.bodyPt - 0.5),
      colorHex: cfg.noteColor,
      bold: false,
      alignment: 'right',
      spaceBeforePt: 6,
      spaceAfterPt: 6,
      lineSpacingMultiple: 1.4,
      shadingHex: cfg.noteBg,
      indentRightPt: 10,
    },
    numbered_item: {
      role: 'numbered_item',
      styleId: 'PS_NumberedItem',
      styleName: 'PS_NumberedItem',
      labelArabic: 'بند مرقم',
      shortTag: 'بند مرقم',
      accentColor: '#334155',
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt,
      colorHex: cfg.bodyColor,
      bold: false,
      alignment: 'right',
      spaceBeforePt: 2,
      spaceAfterPt: 4,
      lineSpacingMultiple: cfg.lineSpacing,
      indentRightPt: 14,
    },
    bullet_item: {
      role: 'bullet_item',
      styleId: 'PS_BulletItem',
      styleName: 'PS_BulletItem',
      labelArabic: 'بند نقطي',
      shortTag: 'بند نقطي',
      accentColor: '#0284C7',
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt,
      colorHex: cfg.bodyColor,
      bold: false,
      alignment: 'right',
      spaceBeforePt: 2,
      spaceAfterPt: 4,
      lineSpacingMultiple: cfg.lineSpacing,
      indentRightPt: 16,
    },
    footnote_text: {
      role: 'footnote_text',
      styleId: 'PS_FootnoteText',
      styleName: 'PS_FootnoteText',
      labelArabic: 'هامش سفلي',
      shortTag: 'هامش',
      accentColor: '#64748B',
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: Math.max(9.5, cfg.bodyPt - 3),
      colorHex: '475569',
      bold: false,
      alignment: 'right',
      spaceBeforePt: 2,
      spaceAfterPt: 2,
      lineSpacingMultiple: 1.25,
    },
    table_header: {
      role: 'table_header',
      styleId: 'PS_TableHeader',
      styleName: 'PS_TableHeader',
      labelArabic: 'رأس جدول',
      shortTag: 'رأس جدول',
      accentColor: '#1E3A8A',
      fontArabic: cfg.headingFont,
      fontLatin: cfg.latinFont,
      sizePt: Math.max(10.5, cfg.bodyPt - 1.5),
      colorHex: cfg.titleColor,
      bold: true,
      alignment: 'center',
      spaceBeforePt: 3,
      spaceAfterPt: 3,
      lineSpacingMultiple: 1.2,
      shadingHex: cfg.tableHeaderBg,
    },
    table_body: {
      role: 'table_body',
      styleId: 'PS_TableBody',
      styleName: 'PS_TableBody',
      labelArabic: 'خلية جدول',
      shortTag: 'خلية جدول',
      accentColor: '#64748B',
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: Math.max(10, cfg.bodyPt - 2),
      colorHex: cfg.bodyColor,
      bold: false,
      alignment: 'right',
      spaceBeforePt: 2,
      spaceAfterPt: 2,
      lineSpacingMultiple: 1.25,
    },
  };
}

export const DESIGNER_STYLE_KITS: Record<string, DesignerStyleKit> = {
  editorial_book: {
    id: 'editorial_book',
    nameArabic: 'كتاب مطبوع ومرجع تعليمي (Word + InDesign)',
    descriptionArabic:
      'ستايلات كاملة متوازنة للكتب والملازم التعليمية بخط Amiri للمتن وCairo للعناوين، جاهزة للطباعة أو الاستيراد المباشر في InDesign.',
    targetApp: 'both',
    pageFormat: 'A4',
    cleanDirectFormatting: true,
    paragraphStyles: buildKitParagraphStyles({
      arabicFont: 'Amiri',
      headingFont: 'Cairo',
      latinFont: 'Plus Jakarta Sans',
      bodyPt: 14,
      lineSpacing: 1.45,
      titleColor: '0F172A',
      unitColor: '0B4F2C',
      unitBg: 'F2F8F5',
      sectionColor: '1E3A8A',
      subColor: '9A6B00',
      bodyColor: '1E293B',
      quranColor: '065F46',
      quranBg: 'F0FDF4',
      poetryColor: '3B1F0E',
      questionColor: '7F1D1D',
      optionColor: '1E293B',
      answerColor: '166534',
      noteColor: '78350F',
      noteBg: 'FFFBEB',
      tableHeaderBg: 'EEF2FF',
    }),
    characterStyles: buildDefaultCharacterStyles('Amiri', 'Plus Jakarta Sans'),
  },
  azhar_exam_booklet: {
    id: 'azhar_exam_booklet',
    nameArabic: 'بوكليت امتحانات ومذكرات دراسية',
    descriptionArabic:
      'فصل واضح بين رؤوس الأسئلة والاختيارات المتعددة والإجابات النموذجية وكلمات الإعراب المسطّرة مع تباين مريح للمراجعة والطباعة.',
    targetApp: 'both',
    pageFormat: 'A4',
    cleanDirectFormatting: true,
    paragraphStyles: buildKitParagraphStyles({
      arabicFont: 'Cairo',
      headingFont: 'Cairo',
      latinFont: 'Plus Jakarta Sans',
      bodyPt: 13,
      lineSpacing: 1.4,
      titleColor: '0F172A',
      unitColor: '1E3A8A',
      unitBg: 'EFF6FF',
      sectionColor: '1E40AF',
      subColor: '0F766E',
      bodyColor: '0F172A',
      quranColor: '065F46',
      quranBg: 'ECFDF5',
      poetryColor: '451A03',
      questionColor: '991B1B',
      optionColor: '1E293B',
      answerColor: '15803D',
      noteColor: '92400E',
      noteBg: 'FEFCE8',
      tableHeaderBg: 'DBEAFE',
    }),
    characterStyles: buildDefaultCharacterStyles('Cairo', 'Plus Jakarta Sans'),
  },
  heritage_manuscript: {
    id: 'heritage_manuscript',
    nameArabic: 'كتاب تراثي وأزهري (Traditional Arabic)',
    descriptionArabic:
      'مصمم للكتب الشرعية والتراثية وكتب النحو والبلاغة مع مسافات رحبة للتشكيل والرسم العثماني وأبيات الشعر.',
    targetApp: 'both',
    pageFormat: 'B5',
    cleanDirectFormatting: true,
    paragraphStyles: buildKitParagraphStyles({
      arabicFont: 'Traditional Arabic',
      headingFont: 'Traditional Arabic',
      latinFont: 'Calibri',
      bodyPt: 15,
      lineSpacing: 1.35,
      titleColor: '1A365D',
      unitColor: '5C1E1E',
      unitBg: 'FDF8F6',
      sectionColor: '1A365D',
      subColor: '7C5300',
      bodyColor: '1A202C',
      quranColor: '065F46',
      quranBg: 'F4FAF7',
      poetryColor: '4A1D1F',
      questionColor: '6B1D1D',
      optionColor: '2D3748',
      answerColor: '166534',
      noteColor: '6B4200',
      noteBg: 'FFFDF5',
      tableHeaderBg: 'F1F5F9',
    }),
    characterStyles: buildDefaultCharacterStyles('Traditional Arabic', 'Calibri'),
  },
  indesign_clean_tagger: {
    id: 'indesign_clean_tagger',
    nameArabic: 'تجهيز InDesign قياسي (تسمية ستايلات بدون زوائد)',
    descriptionArabic:
      'يزيل التنسيقات اليدوية المتعارضة ويربط كل فقرة وكلمة بمعرفات ستايل نظيفة ومتسقة لاستيرادها فوراً عبر Style Mapping في Adobe InDesign.',
    targetApp: 'indesign',
    pageFormat: 'B5',
    cleanDirectFormatting: true,
    paragraphStyles: buildKitParagraphStyles({
      arabicFont: 'Amiri',
      headingFont: 'Cairo',
      latinFont: 'Plus Jakarta Sans',
      bodyPt: 12,
      lineSpacing: 1.35,
      titleColor: '111827',
      unitColor: '111827',
      unitBg: 'F8FAFC',
      sectionColor: '1E3A8A',
      subColor: '334155',
      bodyColor: '111827',
      quranColor: '065F46',
      quranBg: 'F8FAFC',
      poetryColor: '1F2937',
      questionColor: '7F1D1D',
      optionColor: '1F2937',
      answerColor: '166534',
      noteColor: '475569',
      noteBg: 'F8FAFC',
      tableHeaderBg: 'F1F5F9',
    }),
    characterStyles: buildDefaultCharacterStyles('Amiri', 'Plus Jakarta Sans'),
  },
};

export const DEFAULT_DESIGNER_KIT_ID = 'editorial_book';

export function getDesignerStyleKit(kitId?: string): DesignerStyleKit {
  if (kitId && Object.prototype.hasOwnProperty.call(DESIGNER_STYLE_KITS, kitId)) {
    return DESIGNER_STYLE_KITS[kitId];
  }
  return DESIGNER_STYLE_KITS[DEFAULT_DESIGNER_KIT_ID];
}

// ============================================================================
// XML & Text Utilities (Pure JS, safe across Browser & Node)
// ============================================================================

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&amp;/g, '&');
}

function escapeXmlAttr(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeStyleId(raw: string, fallback: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 64);
  return cleaned || fallback;
}

function sanitizeHexColor(hex: string | undefined, fallback: string): string {
  if (!hex) return fallback;
  const clean = hex.replace(/^#/, '').trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(clean) ? clean : fallback;
}

function extractParagraphPlainText(pXml: string): string {
  let out = '';
  const tokenRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(pXml)) !== null) {
    if (m[0].startsWith('<w:tab')) out += '\t';
    else if (m[0].startsWith('<w:br')) out += '\n';
    else out += decodeXmlEntities(m[1] || '');
  }
  return out;
}

function extractParagraphStyleId(pXml: string): string | null {
  const pPrMatch = pXml.match(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/);
  if (!pPrMatch) return null;
  const styleMatch = pPrMatch[1].match(/<w:pStyle\b[^>]*w:val="([^"]+)"/);
  return styleMatch ? decodeXmlEntities(styleMatch[1]) : null;
}

function extractMaxRunFontSizePt(pXml: string): number | null {
  let maxHalfPt = 0;
  const szRe = /<w:sz(?:Cs)?\b[^>]*w:val="(\d+)"/g;
  let m: RegExpExecArray | null;
  while ((m = szRe.exec(pXml)) !== null) {
    const val = parseInt(m[1], 10);
    if (Number.isFinite(val) && val > maxHalfPt) maxHalfPt = val;
  }
  return maxHalfPt > 0 ? maxHalfPt / 2 : null;
}

function isParagraphMostlyBold(pXml: string): boolean {
  const runs = pXml.match(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g) || [];
  if (runs.length === 0) return false;
  let boldChars = 0;
  let totalChars = 0;
  for (const run of runs) {
    const text = extractParagraphPlainText(run).trim();
    if (!text) continue;
    totalChars += text.length;
    const hasBold =
      /<w:b(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(run) ||
      /<w:bCs(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(run);
    if (hasBold) boldChars += text.length;
  }
  return totalChars > 0 && boldChars / totalChars >= 0.75;
}

function hasParagraphUnderline(pXml: string): boolean {
  const uMatches = pXml.match(/<w:u\b[^>]*>/g) || [];
  return uMatches.some((tag) => !/w:val="none"/i.test(tag));
}

function isParagraphCentered(pXml: string): boolean {
  return /<w:jc\b[^>]*w:val="center"/i.test(pXml);
}

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function hasLatinWords(text: string): boolean {
  return /[A-Za-z]{2,}/.test(text);
}

function hasMathPatterns(text: string): boolean {
  return /\$[^$]+\$|\\(?:frac|sqrt|sum|int)|[=±×÷≤≥≠≈∑∫√]/.test(text);
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

// ============================================================================
// Semantic Role Classifier (Deterministic Arabic & Bilingual Rules)
// ============================================================================

const UNIT_HEADING_RE =
  /^(?:الوحدة|الفصل|الباب|القسم|الدرس|المحور|المبحث|المطلب|الجزء|الامتحان|النموذج|اختبار|تقييم|مراجعة)\s+(?:الأول|الأولى|الثاني|الثانية|الثالث|الثالثة|الرابع|الرابعة|الخامس|الخامسة|السادس|السادسة|السابع|السابعة|الثامن|الثامنة|التاسع|التاسعة|العاشر|العاشرة|[٠-٩0-9]+|[:\-–])|^Chapter\s+\d+|^Unit\s+\d+|^Lesson\s+\d+/i;

const QUESTION_STEM_RE =
  /^(?:\[?\s*(?:السؤال|سؤال|التدريب|تمرين|نشاط|س\s*[٠-٩0-9]+)\s*(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|[٠-٩0-9]+)?\s*\]?\s*[:\-–.]|أجب\s+عمّا|أجب\s+عما|اختر\s+الإجابة|ضع\s+علامة|أكمل\s+ما\s+يأتي|أعرب\s+ما\s+تحته\s+خط|علل\s+لما|بم\s+تفسر|قارن\s+بين|استخرج\s+من\s+الفقرة|ما\s+المقصود|اذكر\s+|بين\s+نوع|صوّب\s+الخطأ|صوب\s+الخطأ|اقرأ\s+الفقرة|قال\s+الشاعر\s*:|Question\s+\d+|Q\d+[\).:])/i;

const MCQ_OPTION_RE =
  /^(?:[\(（\[]?\s*(?:أ|ب|ج|جـ|د|هـ|و|a|b|c|d)\s*[\)）\]\-–.]\s+|[①②③④⑤⑥⑦⑧⑨⑩]\s+)/i;

const ANSWER_KEY_RE =
  /^(?:الإجابة|الجواب|الحل|الإجابة\s+النموذجية|الإجابة\s+الصحيحة|نموذج\s+الإجابة|ج\s*[٠-٩0-9]*\s*[:\-–]|Answer\s*[:\-–]|Solution\s*[:\-–])/i;

const NOTE_CALLOUT_RE =
  /^(?:ملحوظة|ملاحظة|تنبيه|فائدة|تذكر|انتبه|هام|تلميح|قاعدة|القاعدة|إرشاد|Note\s*[:\-–]|Tip\s*[:\-–]|Warning\s*[:\-–]|Important\s*[:\-–])/i;

const BULLET_ITEM_RE = /^(?:[•●○▪▫■□◆◇★☆➤➢➣►▸\-–—*])\s+\S/;

const NUMBERED_ITEM_RE =
  /^(?:[\(（\[]?[٠-٩0-9]{1,3}[\)）\]\-–.]\s+\S|(?:أولاً|أولا|ثانياً|ثانيا|ثالثاً|ثالثا|رابعاً|رابعاً|خامساً|سادساً)\s*[:\-–])/i;

const FOOTNOTE_RE = /^(?:\(\s*[٠-٩0-9]{1,3}\s*\)\s*(?:انظر|راجع|المصدر|المرجع|سورة|رواه|أخرجه|المعجم|ص\s*[٠-٩0-9])|\[\s*[٠-٩0-9]{1,3}\s*\]\s+\S)/;

const POETRY_SEPARATOR_RE = /\*{3}|…{2,}|\.{4,}|\t{1,}|\s{4,}|\/\/|\|\|/;

interface ParagraphContext {
  index: number;
  totalNonEmptySoFar: number;
  text: string;
  existingStyleId: string | null;
  inTable: boolean;
  isTableHeaderRow: boolean;
  fontSizePt: number | null;
  isBold: boolean;
  isCentered: boolean;
  hasAutoList: boolean;
}

export function classifyParagraphSemanticRole(ctx: ParagraphContext): {
  role: ParagraphStyleRole;
  confidence: number;
} {
  const text = ctx.text.trim();
  const existing = (ctx.existingStyleId || '').toLowerCase();

  // 1. Table cells take structural precedence
  if (ctx.inTable) {
    return {
      role: ctx.isTableHeaderRow ? 'table_header' : 'table_body',
      confidence: 0.96,
    };
  }

  // 2. Preserve already-assigned semantic PS_* styles with high confidence
  for (const role of ALL_PARAGRAPH_STYLE_ROLES) {
    const spec = DESIGNER_STYLE_KITS.editorial_book.paragraphStyles[role];
    if (existing === spec.styleId.toLowerCase()) {
      return { role, confidence: 0.99 };
    }
  }

  // 3. Quranic verses (Uthmani brackets or explicit Surah markers)
  if (/﴿[^﴾]{3,}﴾/.test(text) || /^قال\s+تعالى\s*:.*﴿/.test(text)) {
    return { role: 'quran_verse', confidence: 0.98 };
  }

  // 4. Answers, Notes, Questions, MCQ options
  if (ANSWER_KEY_RE.test(text)) {
    return { role: 'answer_key', confidence: 0.95 };
  }
  if (NOTE_CALLOUT_RE.test(text)) {
    return { role: 'note_callout', confidence: 0.94 };
  }
  if (MCQ_OPTION_RE.test(text) && text.length <= 220) {
    return { role: 'mcq_option', confidence: 0.93 };
  }
  if (QUESTION_STEM_RE.test(text)) {
    return { role: 'question_stem', confidence: 0.92 };
  }

  // 5. Footnotes
  if (existing.includes('footnote') || FOOTNOTE_RE.test(text)) {
    return { role: 'footnote_text', confidence: 0.9 };
  }

  // 6. Arabic Poetry (two hemistichs separated by tab / wide gap / *** / ||)
  if (
    hasArabicChars(text) &&
    text.length >= 16 &&
    text.length <= 130 &&
    POETRY_SEPARATOR_RE.test(ctx.text) &&
    !NUMBERED_ITEM_RE.test(text) &&
    !BULLET_ITEM_RE.test(text) &&
    !/[؟?]$/.test(text)
  ) {
    const parts = ctx.text
      .trim()
      .split(POETRY_SEPARATOR_RE)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 2 && parts[0].length >= 6 && parts[1].length >= 6) {
      return { role: 'arabic_poetry', confidence: 0.89 };
    }
  }

  // 7. Existing Word Headings / Title styles
  if (existing === 'title' || existing.includes('booktitle')) {
    return { role: 'book_title', confidence: 0.95 };
  }
  if (existing === 'heading1' || existing === 'heading 1' || existing === '1') {
    return { role: UNIT_HEADING_RE.test(text) ? 'unit_heading' : 'section_heading', confidence: 0.93 };
  }
  if (existing === 'heading2' || existing === 'heading 2' || existing === '2') {
    return { role: UNIT_HEADING_RE.test(text) ? 'unit_heading' : 'section_heading', confidence: 0.92 };
  }
  if (existing === 'heading3' || existing === 'heading 3' || existing === 'heading4' || existing === '3') {
    return { role: 'sub_heading', confidence: 0.9 };
  }

  // 8. Heuristic Book Title (first 2 non-empty paragraphs, short, bold/large/centered)
  if (
    ctx.totalNonEmptySoFar <= 2 &&
    text.length <= 95 &&
    !NUMBERED_ITEM_RE.test(text) &&
    !BULLET_ITEM_RE.test(text) &&
    ((ctx.fontSizePt !== null && ctx.fontSizePt >= 18) || (ctx.isCentered && ctx.isBold))
  ) {
    return { role: 'book_title', confidence: 0.88 };
  }

  // 9. Unit / Chapter / Lesson headings
  if (UNIT_HEADING_RE.test(text) && text.length <= 120) {
    return { role: 'unit_heading', confidence: 0.91 };
  }

  // 10. Visual Headings (larger font or short standalone bold line without terminal sentence punctuation)
  const endsLikeSentence = /[.،؛!]$/.test(text);
  if (
    text.length <= 90 &&
    !NUMBERED_ITEM_RE.test(text) &&
    !BULLET_ITEM_RE.test(text) &&
    !endsLikeSentence
  ) {
    if (ctx.fontSizePt !== null && ctx.fontSizePt >= 17) {
      return { role: 'section_heading', confidence: 0.86 };
    }
    if (ctx.fontSizePt !== null && ctx.fontSizePt >= 15 && ctx.isBold) {
      return { role: 'sub_heading', confidence: 0.84 };
    }
    if (ctx.isBold && countWords(text) <= 10 && /[:؟?]?$/.test(text)) {
      if (text.endsWith('؟') || text.endsWith('?')) {
        return { role: 'question_stem', confidence: 0.83 };
      }
      return { role: 'sub_heading', confidence: 0.8 };
    }
  }

  // 11. Lists (explicit bullet / numbered / Word auto-list)
  if (BULLET_ITEM_RE.test(text)) {
    return { role: 'bullet_item', confidence: 0.9 };
  }
  if (NUMBERED_ITEM_RE.test(text)) {
    return { role: 'numbered_item', confidence: 0.88 };
  }
  if (ctx.hasAutoList) {
    return { role: 'numbered_item', confidence: 0.82 };
  }

  // 12. Question heuristic (ends with Arabic/English question mark and reasonably short)
  if ((text.endsWith('؟') || text.endsWith('?')) && text.length <= 220) {
    return { role: 'question_stem', confidence: 0.8 };
  }

  // Default: Body text
  return { role: 'body_text', confidence: 0.85 };
}

// ============================================================================
// Table-Aware Paragraph Walker
// ============================================================================

interface LocatedParagraph {
  index: number;
  start: number;
  end: number;
  xml: string;
  inTable: boolean;
  isTableHeaderRow: boolean;
}

function locateParagraphsWithTableContext(documentXml: string): LocatedParagraph[] {
  const results: LocatedParagraph[] = [];

  // Map table byte ranges and first-row byte ranges
  const tableRanges: Array<{ start: number; end: number; headerRowEnd: number }> = [];
  const tblRe = /<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/g;
  let tblMatch: RegExpExecArray | null;
  while ((tblMatch = tblRe.exec(documentXml)) !== null) {
    const start = tblMatch.index;
    const end = start + tblMatch[0].length;
    const firstRowMatch = tblMatch[0].match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/);
    const headerRowEnd = firstRowMatch
      ? start + (firstRowMatch.index ?? 0) + firstRowMatch[0].length
      : start;
    tableRanges.push({ start, end, headerRowEnd });
  }

  const pRe = /<w:p\b(?:\s[^>]*)?>[\s\S]*?<\/w:p>|<w:p\b[^>]*\/>/g;
  let pMatch: RegExpExecArray | null;
  let idx = 0;
  while ((pMatch = pRe.exec(documentXml)) !== null) {
    const start = pMatch.index;
    const end = start + pMatch[0].length;
    let inTable = false;
    let isTableHeaderRow = false;
    for (const tr of tableRanges) {
      if (start >= tr.start && end <= tr.end) {
        inTable = true;
        isTableHeaderRow = end <= tr.headerRowEnd;
        break;
      }
    }
    results.push({
      index: idx++,
      start,
      end,
      xml: pMatch[0],
      inTable,
      isTableHeaderRow,
    });
  }
  return results;
}

// ============================================================================
// 1. Analyze DOCX for Semantic Styling
// ============================================================================

export async function analyzeDocxForStyling(
  docxBuffer: Uint8Array
): Promise<DocumentStyleAnalysisReport> {
  const zip = await JSZip.loadAsync(docxBuffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('ملف Word غير صالح: تعذر العثور على word/document.xml.');
  }
  const documentXml = await docFile.async('string');
  const located = locateParagraphsWithTableContext(documentXml);

  const roleCounts = createEmptyRoleCounts();
  const existingStyleIdSet = new Set<string>();
  const headingOutline: Array<{ index: number; role: ParagraphStyleRole; text: string }> = [];
  const blocks: StyledParagraphBlock[] = [];

  let nonEmptyParagraphs = 0;
  let totalWords = 0;
  let underlineRunsCount = 0;
  let quranParagraphsCount = 0;
  let poetryParagraphsCount = 0;
  let questionParagraphsCount = 0;
  let tableParagraphsCount = 0;
  let arabicBlocks = 0;
  let latinBlocks = 0;

  for (const item of located) {
    const text = extractParagraphPlainText(item.xml);
    const trimmed = text.trim();
    const existingStyleId = extractParagraphStyleId(item.xml);
    if (existingStyleId) existingStyleIdSet.add(existingStyleId);
    if (!trimmed) continue;

    nonEmptyParagraphs++;
    const words = countWords(trimmed);
    totalWords += words;

    const fontSizePt = extractMaxRunFontSizePt(item.xml);
    const isBold = isParagraphMostlyBold(item.xml);
    const isCentered = isParagraphCentered(item.xml);
    const hasAutoList = /<w:numPr\b/.test(item.xml);
    const hasUnderline = hasParagraphUnderline(item.xml);
    const hasQuran = /﴿[^﴾]+﴾/.test(trimmed);
    const hasLatin = hasLatinWords(trimmed);
    const hasMath = hasMathPatterns(trimmed);
    const isRtl = hasArabicChars(trimmed);

    if (isRtl) arabicBlocks++;
    if (hasLatin) latinBlocks++;

    const { role, confidence } = classifyParagraphSemanticRole({
      index: item.index,
      totalNonEmptySoFar: nonEmptyParagraphs,
      text,
      existingStyleId,
      inTable: item.inTable,
      isTableHeaderRow: item.isTableHeaderRow,
      fontSizePt,
      isBold,
      isCentered,
      hasAutoList,
    });

    roleCounts[role]++;
    if (hasUnderline) {
      const uMatches = (item.xml.match(/<w:u\b[^>]*>/g) || []).filter(
        (tag) => !/w:val="none"/i.test(tag)
      );
      underlineRunsCount += uMatches.length;
    }
    if (role === 'quran_verse' || hasQuran) quranParagraphsCount++;
    if (role === 'arabic_poetry') poetryParagraphsCount++;
    if (role === 'question_stem') questionParagraphsCount++;
    if (item.inTable) tableParagraphsCount++;

    if (
      role === 'book_title' ||
      role === 'unit_heading' ||
      role === 'section_heading' ||
      role === 'sub_heading'
    ) {
      headingOutline.push({
        index: item.index,
        role,
        text: trimmed.slice(0, 110),
      });
    }

    blocks.push({
      index: item.index,
      text: trimmed,
      detectedRole: role,
      confidence,
      existingStyleId,
      inTable: item.inTable,
      isTableHeaderRow: item.isTableHeaderRow,
      hasUnderline,
      hasQuran,
      hasPoetry: role === 'arabic_poetry',
      hasLatin,
      hasMath,
      hasAutoList,
      wordCount: words,
      isRtl,
    });
  }

  const bilingualRatioPercent =
    nonEmptyParagraphs > 0
      ? Math.round((Math.min(arabicBlocks, latinBlocks) / nonEmptyParagraphs) * 100)
      : 0;

  return {
    totalParagraphs: located.length,
    nonEmptyParagraphs,
    totalWords,
    existingNamedStyleCount: existingStyleIdSet.size,
    existingStyleIds: Array.from(existingStyleIdSet),
    roleCounts,
    underlineRunsCount,
    quranParagraphsCount,
    poetryParagraphsCount,
    questionParagraphsCount,
    tableParagraphsCount,
    bilingualRatioPercent,
    headingOutline,
    blocks,
  };
}

// ============================================================================
// 2. Inspect Designer Template (.docx / .dotx) Styles
// ============================================================================

const TEMPLATE_NAME_HINTS: Array<{ role: ParagraphStyleRole; patterns: RegExp[] }> = [
  { role: 'book_title', patterns: [/^title$/i, /book.?title/i, /عنوان\s*الكتاب/i, /غلاف/i] },
  { role: 'unit_heading', patterns: [/unit|chapter|part|lesson/i, /وحد|فصل|باب|درس/i, /^heading\s*1$/i] },
  { role: 'section_heading', patterns: [/^heading\s*2$/i, /section|head.?1|main.?head/i, /عنوان\s*رئيسي/i] },
  { role: 'sub_heading', patterns: [/^heading\s*[34]$/i, /sub.?head/i, /عنوان\s*فرعي/i, /جانبي/i] },
  { role: 'body_text', patterns: [/^body/i, /^normal$/i, /متن|نص\s*عادي|فقرة/i] },
  { role: 'quran_verse', patterns: [/quran|ayah|verse/i, /قرآن|آية|ايه|آيات/i] },
  { role: 'arabic_poetry', patterns: [/poetry|poem|bayt/i, /شعر|بيت|أبيات/i] },
  { role: 'question_stem', patterns: [/question|exam|stem/i, /سؤال|أسئلة|تدريب/i] },
  { role: 'mcq_option', patterns: [/mcq|option|choice/i, /اختيار|خيار/i] },
  { role: 'answer_key', patterns: [/answer|solution|key/i, /إجابة|اجابة|حل/i] },
  { role: 'note_callout', patterns: [/note|callout|tip|box/i, /ملحوظ|ملاحظ|تنبيه|فائدة/i] },
  { role: 'numbered_item', patterns: [/list.?number|numbered/i, /مرقم|تعداد\s*رقمي/i] },
  { role: 'bullet_item', patterns: [/list.?bullet|bullet/i, /نقطي|تعداد\s*نقطي/i] },
  { role: 'footnote_text', patterns: [/footnote|endnote/i, /هامش|حاشية/i] },
  { role: 'table_header', patterns: [/table.?head/i, /رأس\s*جدول/i] },
  { role: 'table_body', patterns: [/table.?body|table.?cell/i, /خلية\s*جدول|جدول/i] },
];

export async function inspectTemplateDocxStyles(
  templateBuffer: Uint8Array
): Promise<TemplateInspectionResult> {
  const zip = await JSZip.loadAsync(templateBuffer);
  const stylesFile = zip.file('word/styles.xml');
  if (!stylesFile) {
    throw new Error('القالب المرفوع لا يحتوي على ملف تعريف الستايلات word/styles.xml.');
  }
  const stylesXml = await stylesFile.async('string');

  const paragraphStyles: TemplateStyleEntry[] = [];
  const characterStyles: TemplateStyleEntry[] = [];

  const styleRe = /<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g;
  let m: RegExpExecArray | null;
  while ((m = styleRe.exec(stylesXml)) !== null) {
    const attrs = m[1] || '';
    const inner = m[2] || '';
    const typeMatch = attrs.match(/w:type="([^"]+)"/);
    const idMatch = attrs.match(/w:styleId="([^"]+)"/);
    if (!idMatch) continue;

    const rawType = (typeMatch?.[1] || 'other').toLowerCase();
    const type: TemplateStyleEntry['type'] =
      rawType === 'paragraph' || rawType === 'character' || rawType === 'table' || rawType === 'numbering'
        ? rawType
        : 'other';

    const nameMatch = inner.match(/<w:name\b[^>]*w:val="([^"]+)"/);
    const basedOnMatch = inner.match(/<w:basedOn\b[^>]*w:val="([^"]+)"/);
    const fontAsciiMatch = inner.match(/<w:rFonts\b[^>]*w:ascii="([^"]+)"/);
    const fontCsMatch = inner.match(/<w:rFonts\b[^>]*w:cs="([^"]+)"/);
    const szMatch = inner.match(/<w:szCs\b[^>]*w:val="(\d+)"/) || inner.match(/<w:sz\b[^>]*w:val="(\d+)"/);
    const colorMatch = inner.match(/<w:color\b[^>]*w:val="([0-9a-fA-F]{6})"/);
    const bold = /<w:b(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(inner);
    const isCustom = /w:customStyle="1"/i.test(attrs);

    const entry: TemplateStyleEntry = {
      styleId: decodeXmlEntities(idMatch[1]),
      name: decodeXmlEntities(nameMatch?.[1] || idMatch[1]),
      type,
      basedOn: basedOnMatch ? decodeXmlEntities(basedOnMatch[1]) : undefined,
      fontAscii: fontAsciiMatch ? decodeXmlEntities(fontAsciiMatch[1]) : undefined,
      fontCs: fontCsMatch ? decodeXmlEntities(fontCsMatch[1]) : undefined,
      sizePt: szMatch ? parseInt(szMatch[1], 10) / 2 : undefined,
      colorHex: colorMatch ? colorMatch[1].toUpperCase() : undefined,
      bold,
      isCustom,
      rawXml: m[0],
    };

    if (type === 'paragraph') paragraphStyles.push(entry);
    else if (type === 'character') characterStyles.push(entry);
  }

  // Suggest automatic mappings based on Arabic/English names
  const suggestedRoleMap: Partial<Record<ParagraphStyleRole, string>> = {};
  for (const hint of TEMPLATE_NAME_HINTS) {
    const match = paragraphStyles.find(
      (st) =>
        hint.patterns.some((p) => p.test(st.name) || p.test(st.styleId))
    );
    if (match) {
      suggestedRoleMap[hint.role] = match.styleId;
    }
  }

  const suggestedCharRoleMap: Partial<Record<CharacterStyleRole, string>> = {};
  for (const st of characterStyles) {
    const combined = `${st.styleId} ${st.name}`;
    if (!suggestedCharRoleMap.grammar_underline && /underline|grammar|إعراب|تسطير/i.test(combined)) {
      suggestedCharRoleMap.grammar_underline = st.styleId;
    } else if (!suggestedCharRoleMap.emphasis_bold && /strong|bold|emphasis|عريض/i.test(combined)) {
      suggestedCharRoleMap.emphasis_bold = st.styleId;
    } else if (!suggestedCharRoleMap.english_inline && /latin|english|إنجليزي/i.test(combined)) {
      suggestedCharRoleMap.english_inline = st.styleId;
    } else if (!suggestedCharRoleMap.key_term && /term|keyword|مصطلح/i.test(combined)) {
      suggestedCharRoleMap.key_term = st.styleId;
    }
  }

  return {
    totalStyles: paragraphStyles.length + characterStyles.length,
    paragraphStyles,
    characterStyles,
    suggestedRoleMap,
    suggestedCharRoleMap,
  };
}

// ============================================================================
// 3. Build OOXML `<w:style>` XML Definitions & Apply to DOCX
// ============================================================================

function ptToTwips(pt: number): number {
  return Math.max(0, Math.round(pt * 20));
}

function ptToHalfPt(pt: number): number {
  return Math.max(12, Math.round(pt * 2));
}

function buildParagraphStyleXml(spec: ParagraphStyleSpec): string {
  const styleId = escapeXmlAttr(sanitizeStyleId(spec.styleId, `PS_${spec.role}`));
  const styleName = escapeXmlAttr(spec.styleName || spec.styleId);
  const color = sanitizeHexColor(spec.colorHex, '1E293B');
  const lineTwips = Math.round(Math.max(1, Math.min(3, spec.lineSpacingMultiple || 1.4)) * 240);
  const beforeTwips = ptToTwips(spec.spaceBeforePt || 0);
  const afterTwips = ptToTwips(spec.spaceAfterPt || 0);
  const halfPt = ptToHalfPt(spec.sizePt || 14);
  const latinHalfPt = Math.max(16, Math.round(halfPt * 0.92));
  const fontAr = escapeXmlAttr(spec.fontArabic || 'Amiri');
  const fontEn = escapeXmlAttr(spec.fontLatin || 'Plus Jakarta Sans');

  const pPrParts: string[] = [
    '<w:bidi/>',
    `<w:jc w:val="${spec.alignment || 'right'}"/>`,
    `<w:spacing w:before="${beforeTwips}" w:after="${afterTwips}" w:line="${lineTwips}" w:lineRule="auto"/>`,
  ];
  if (spec.keepNext) {
    pPrParts.push('<w:keepNext/>');
  }
  if (typeof spec.outlineLevel === 'number' && spec.outlineLevel >= 0 && spec.outlineLevel <= 8) {
    pPrParts.push(`<w:outlineLvl w:val="${spec.outlineLevel}"/>`);
  }
  if (spec.indentRightPt && spec.indentRightPt > 0) {
    pPrParts.push(`<w:ind w:start="${ptToTwips(spec.indentRightPt)}"/>`);
  }
  if (spec.shadingHex) {
    pPrParts.push(
      `<w:shd w:val="clear" w:color="auto" w:fill="${sanitizeHexColor(spec.shadingHex, 'F8FAFC')}"/>`
    );
  }
  if (spec.borderBottomHex) {
    pPrParts.push(
      `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="${sanitizeHexColor(
        spec.borderBottomHex,
        '1E3A8A'
      )}"/></w:pBdr>`
    );
  }

  const rPrParts: string[] = [
    `<w:rFonts w:ascii="${fontEn}" w:hAnsi="${fontEn}" w:cs="${fontAr}"/>`,
    `<w:color w:val="${color}"/>`,
    `<w:sz w:val="${latinHalfPt}"/>`,
    `<w:szCs w:val="${halfPt}"/>`,
    '<w:rtl/>',
  ];
  if (spec.bold) {
    rPrParts.push('<w:b/>', '<w:bCs/>');
  }
  if (spec.italic) {
    rPrParts.push('<w:i/>', '<w:iCs/>');
  }

  return [
    `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${styleId}">`,
    `<w:name w:val="${styleName}"/>`,
    '<w:basedOn w:val="Normal"/>',
    '<w:qFormat/>',
    `<w:pPr>${pPrParts.join('')}</w:pPr>`,
    `<w:rPr>${rPrParts.join('')}</w:rPr>`,
    '</w:style>',
  ].join('');
}

function buildCharacterStyleXml(spec: CharacterStyleSpec): string {
  const styleId = escapeXmlAttr(sanitizeStyleId(spec.styleId, `CS_${spec.role}`));
  const styleName = escapeXmlAttr(spec.styleName || spec.styleId);
  const fontAr = escapeXmlAttr(spec.fontArabic || 'Amiri');
  const fontEn = escapeXmlAttr(spec.fontLatin || 'Plus Jakarta Sans');

  const rPrParts: string[] = [
    `<w:rFonts w:ascii="${fontEn}" w:hAnsi="${fontEn}" w:cs="${fontAr}"/>`,
  ];
  if (spec.colorHex) {
    rPrParts.push(`<w:color w:val="${sanitizeHexColor(spec.colorHex, '0F172A')}"/>`);
  }
  if (spec.bold) {
    rPrParts.push('<w:b/>', '<w:bCs/>');
  }
  if (spec.underline) {
    rPrParts.push('<w:u w:val="single"/>');
  }

  return [
    `<w:style w:type="character" w:customStyle="1" w:styleId="${styleId}">`,
    `<w:name w:val="${styleName}"/>`,
    '<w:basedOn w:val="DefaultParagraphFont"/>',
    '<w:qFormat/>',
    `<w:rPr>${rPrParts.join('')}</w:rPr>`,
    '</w:style>',
  ].join('');
}

function mergeStylesIntoStylesXml(
  existingStylesXml: string | null,
  styleXmlEntries: Array<{ styleId: string; xml: string }>
): string {
  let baseXml =
    existingStylesXml && existingStylesXml.includes('</w:styles>')
      ? existingStylesXml
      : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
  <w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/></w:style>
</w:styles>`;

  for (const entry of styleXmlEntries) {
    const escapedId = entry.styleId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const existingRe = new RegExp(
      `<w:style\\b[^>]*w:styleId="${escapedId}"[^>]*>[\\s\\S]*?<\\/w:style>`,
      'g'
    );
    if (existingRe.test(baseXml)) {
      baseXml = baseXml.replace(existingRe, entry.xml);
    } else {
      baseXml = baseXml.replace('</w:styles>', `${entry.xml}\n</w:styles>`);
    }
  }

  return baseXml;
}

function applyParagraphStyleToXml(
  pXml: string,
  styleId: string,
  options: {
    ensureRtl: boolean;
    cleanDirectFormatting: boolean;
    charStyleMap: Record<CharacterStyleRole, string>;
  }
): {
  xml: string;
  charRunsTagged: number;
  underlineRunsPreserved: number;
  directOverridesCleaned: number;
} {
  let updated = pXml;
  let charRunsTagged = 0;
  let underlineRunsPreserved = 0;
  let directOverridesCleaned = 0;

  const escapedStyleId = escapeXmlAttr(styleId);
  const pStyleTag = `<w:pStyle w:val="${escapedStyleId}"/>`;

  // Empty self-closing paragraph: leave untouched
  if (/^<w:p\b[^>]*\/>$/.test(updated.trim())) {
    return { xml: updated, charRunsTagged: 0, underlineRunsPreserved: 0, directOverridesCleaned: 0 };
  }

  // Match only the paragraph's own immediate <w:pPr> (self-closing OR open/close)
  const selfClosingPPrRe = /^(<w:p\b[^>]*>)(\s*)<w:pPr\b([^>]*?)\s*\/>/;
  const openClosePPrRe = /^(<w:p\b[^>]*>)(\s*)<w:pPr\b([^>]*?)>([\s\S]*?)<\/w:pPr>/;

  if (selfClosingPPrRe.test(updated)) {
    const bidiTag = options.ensureRtl ? '<w:bidi/>' : '';
    updated = updated.replace(
      selfClosingPPrRe,
      (_m, pOpen, ws, attrs) => `${pOpen}${ws}<w:pPr${attrs}>${pStyleTag}${bidiTag}</w:pPr>`
    );
  } else if (openClosePPrRe.test(updated)) {
    updated = updated.replace(openClosePPrRe, (_m, pOpen, ws, attrs, inner) => {
      // Strip ALL existing <w:pStyle> (both self-closing and open/close) so double pStyle is impossible
      let nextInner = inner.replace(/<w:pStyle\b[^>]*\/>|<w:pStyle\b[^>]*>[\s\S]*?<\/w:pStyle>/g, '');
      nextInner = pStyleTag + nextInner;

      if (options.ensureRtl && !/<w:bidi\b/.test(nextInner)) {
        nextInner += '<w:bidi/>';
      }

      if (options.cleanDirectFormatting) {
        const beforeClean = nextInner;
        nextInner = nextInner
          .replace(/<w:spacing\b[^>]*\/>|<w:spacing\b[^>]*>[\s\S]*?<\/w:spacing>/g, '')
          .replace(/<w:jc\b[^>]*\/>|<w:jc\b[^>]*>[\s\S]*?<\/w:jc>/g, '')
          .replace(/<w:shd\b[^>]*\/>|<w:shd\b[^>]*>[\s\S]*?<\/w:shd>/g, '');
        if (nextInner !== beforeClean) directOverridesCleaned++;
      }

      return `${pOpen}${ws}<w:pPr${attrs}>${nextInner}</w:pPr>`;
    });
  } else {
    const bidiTag = options.ensureRtl ? '<w:bidi/>' : '';
    updated = updated.replace(/^(<w:p\b[^>]*>)/, `$1<w:pPr>${pStyleTag}${bidiTag}</w:pPr>`);
  }

  // Tag inline character runs (preserving <w:u> grammar underlines verbatim!)
  updated = updated.replace(/<w:r\b([^>]*)>([\s\S]*?)<\/w:r>/g, (fullRun, rAttrs, rInner) => {
    const runText = extractParagraphPlainText(fullRun);
    if (!runText.trim()) return fullRun;

    const hasUnderline =
      /<w:u\b[^>]*>/.test(rInner) && !/<w:u\b[^>]*w:val="none"/i.test(rInner);
    const hasBold =
      /<w:b(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(rInner) ||
      /<w:bCs(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(rInner);
    const isPureLatin = !hasArabicChars(runText) && hasLatinWords(runText);
    const isMathRun = hasMathPatterns(runText);

    let chosenCharStyleId: string | null = null;
    if (hasUnderline) {
      underlineRunsPreserved++;
      chosenCharStyleId = options.charStyleMap.grammar_underline;
    } else if (isMathRun) {
      chosenCharStyleId = options.charStyleMap.math_inline;
    } else if (isPureLatin && runText.trim().length >= 2) {
      chosenCharStyleId = options.charStyleMap.english_inline;
    } else if (hasBold && !options.cleanDirectFormatting) {
      chosenCharStyleId = options.charStyleMap.emphasis_bold;
    }

    let nextRInner = rInner;

    // Normalize self-closing <w:rPr/> before mutating run properties
    if (/^\s*<w:rPr\b[^>]*\/>/.test(nextRInner)) {
      nextRInner = nextRInner.replace(/^(\s*)<w:rPr\b([^>]*?)\s*\/>/, '$1<w:rPr$2></w:rPr>');
    }

    if (options.cleanDirectFormatting && /<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/.test(nextRInner)) {
      const beforeRun = nextRInner;
      // Clean direct font/size/color overrides so InDesign/Word Paragraph Style controls typography,
      // while NEVER touching <w:u>, <w:b>, <w:i>, <w:rtl>, or <w:rStyle>!
      nextRInner = nextRInner.replace(/<w:rPr\b([^>]*)>([\s\S]*?)<\/w:rPr>/, (_rm, ra, rPrBody) => {
        const cleaned = rPrBody
          .replace(/<w:rFonts\b[^>]*\/>|<w:rFonts\b[^>]*>[\s\S]*?<\/w:rFonts>/g, '')
          .replace(/<w:sz\b[^>]*\/>|<w:sz\b[^>]*>[\s\S]*?<\/w:sz>/g, '')
          .replace(/<w:szCs\b[^>]*\/>|<w:szCs\b[^>]*>[\s\S]*?<\/w:szCs>/g, '')
          .replace(/<w:color\b[^>]*\/>|<w:color\b[^>]*>[\s\S]*?<\/w:color>/g, '');
        return cleaned.trim() ? `<w:rPr${ra}>${cleaned}</w:rPr>` : '';
      });
      if (nextRInner !== beforeRun) directOverridesCleaned++;
    }

    if (chosenCharStyleId) {
      const rStyleTag = `<w:rStyle w:val="${escapeXmlAttr(chosenCharStyleId)}"/>`;
      charRunsTagged++;
      if (/<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/.test(nextRInner)) {
        nextRInner = nextRInner.replace(/<w:rPr\b([^>]*)>([\s\S]*?)<\/w:rPr>/, (_rm, ra, rPrBody) => {
          const withoutOld = rPrBody.replace(
            /<w:rStyle\b[^>]*\/>|<w:rStyle\b[^>]*>[\s\S]*?<\/w:rStyle>/g,
            ''
          );
          return `<w:rPr${ra}>${rStyleTag}${withoutOld}</w:rPr>`;
        });
      } else {
        nextRInner = `<w:rPr>${rStyleTag}</w:rPr>${nextRInner}`;
      }
    } else {
      // Remove empty <w:rPr></w:rPr> left over from self-closing <w:rPr/>
      nextRInner = nextRInner.replace(/<w:rPr\b[^>]*>\s*<\/w:rPr>/g, '');
    }

    return `<w:r${rAttrs}>${nextRInner}</w:r>`;
  });

  return { xml: updated, charRunsTagged, underlineRunsPreserved, directOverridesCleaned };
}

function applyPageFormatToSectPr(documentXml: string, pageFormat: PageFormatId): string {
  // A4: 210mm x 297mm = 11906 x 16838 twips | B5 (JIS/ISO book): 176mm x 250mm = 9979 x 14175 twips
  const dims =
    pageFormat === 'B5'
      ? { w: 9979, h: 14175, margin: 1134 }
      : { w: 11906, h: 16838, margin: 1440 };

  const pgSzTag = `<w:pgSz w:w="${dims.w}" w:h="${dims.h}"/>`;
  const pgMarTag = `<w:pgMar w:top="${dims.margin}" w:right="${dims.margin}" w:bottom="${dims.margin}" w:left="${dims.margin}" w:header="708" w:footer="708" w:gutter="0"/>`;

  if (/<w:pgSz\b[^>]*\/>|<w:pgSz\b[^>]*>[\s\S]*?<\/w:pgSz>/.test(documentXml)) {
    return documentXml.replace(
      /<w:pgSz\b[^>]*\/>|<w:pgSz\b[^>]*>[\s\S]*?<\/w:pgSz>/,
      pgSzTag
    );
  }
  // Self-closing <w:sectPr/> must be expanded so pgSz/pgMar sit INSIDE <w:sectPr>
  if (/<w:sectPr\b[^>]*\/>/.test(documentXml)) {
    return documentXml.replace(
      /<w:sectPr\b([^>]*?)\s*\/>/,
      `<w:sectPr$1>${pgSzTag}${pgMarTag}</w:sectPr>`
    );
  }
  if (/<w:sectPr\b[^>]*>/.test(documentXml)) {
    return documentXml.replace(
      /<w:sectPr\b([^>]*)>/,
      `<w:sectPr$1>${pgSzTag}${pgMarTag}`
    );
  }
  return documentXml;
}

export function generateInDesignMappingGuideText(manifest: InDesignMappingManifest): string {
  const lines: string[] = [
    '====================================================================',
    'دليل استيراد الستايلات لـ Adobe InDesign و Microsoft Word',
    'Adobe InDesign & Microsoft Word Semantic Style Mapping Guide',
    '====================================================================',
    `القالب المطبق: ${manifest.kitNameArabic} (${manifest.kitId})`,
    `البيئة المستهدفة: ${manifest.targetApp === 'both' ? 'Word + Adobe InDesign' : manifest.targetApp}`,
    `مقاس الصفحة: ${manifest.pageFormat}`,
    `تنظيف التنسيق اليدوي المتعارض: ${manifest.cleanDirectFormatting ? 'مفعل (جاهز لـ InDesign)' : 'معطل'}`,
    `إجمالي الفقرات الموسومة: ${manifest.totalTaggedParagraphs}`,
    `إجمالي الكلمات الموسومة (Character Styles): ${manifest.totalTaggedCharacterRuns}`,
    '',
    'خطوات الاستيراد في Adobe InDesign:',
    '1. افتح مستند التصميم في InDesign واختر File -> Place (Ctrl+D / Cmd+D).',
    '2. فعّل خيار "Show Import Options" قبل الضغط على Open.',
    '3. اختر "Preserve Styles and Formatting from Text and Tables".',
    '4. فعّل "Customize Style Import" -> ثم اضغط "Style Mapping".',
    '5. اربط كل اسم ستايل من القائمة التالية بستايل القالب المقابل لديك في InDesign:',
    '',
    '--- Paragraph Styles (ستايلات الفقرات) ---',
  ];

  const pEntries = manifest.entries.filter((e) => e.kind === 'paragraph');
  for (const e of pEntries) {
    lines.push(
      `• ${e.wordStyleName.padEnd(22, ' ')} | ${e.labelArabic} | العدد: ${e.countInDocument} | الخط: ${e.fontArabic} (${e.sizePt || 14}pt)`
    );
  }

  lines.push('', '--- Character Styles (ستايلات الأحرف داخل السطر) ---');
  const cEntries = manifest.entries.filter((e) => e.kind === 'character');
  for (const e of cEntries) {
    lines.push(
      `• ${e.wordStyleName.padEnd(22, ' ')} | ${e.labelArabic} | الخط: ${e.fontArabic}`
    );
  }

  lines.push(
    '',
    'ملاحظة مهمة للمصممين:',
    '- كلمات الإعراب المسطّرة مربوطة بستايل الأحرف CS_GrammarUnderline مع الحفاظ على التسطير الأصلي.',
    '- الآيات القرآنية محفوظة بالرسم العثماني داخل ﴿...﴾ تحت ستايل PS_QuranVerse.',
    '===================================================================='
  );

  return lines.join('\n');
}

export async function applyDesignerStylesToDocx(
  docxBuffer: Uint8Array,
  options: ApplyDesignerStylesOptions = {}
): Promise<ApplyDesignerStylesResult> {
  const baseKit = options.customKit || getDesignerStyleKit(options.kitId);
  const targetApp = options.targetApp || baseKit.targetApp;
  const pageFormat = options.pageFormat || baseKit.pageFormat;
  const cleanDirectFormatting =
    typeof options.cleanDirectFormatting === 'boolean'
      ? options.cleanDirectFormatting
      : baseKit.cleanDirectFormatting;

  // Build resolved specs with any user overrides
  const resolvedParagraphStyles: Record<ParagraphStyleRole, ParagraphStyleSpec> = {
    ...baseKit.paragraphStyles,
  };
  for (const role of ALL_PARAGRAPH_STYLE_ROLES) {
    const ov = options.roleOverrides?.[role];
    const base = baseKit.paragraphStyles[role];
    resolvedParagraphStyles[role] = ov
      ? {
          ...base,
          styleId: ov.styleId ? sanitizeStyleId(ov.styleId, base.styleId) : base.styleId,
          styleName: ov.styleName?.trim() || base.styleName,
          fontArabic: ov.fontArabic?.trim() || base.fontArabic,
          fontLatin: ov.fontLatin?.trim() || base.fontLatin,
          sizePt: typeof ov.sizePt === 'number' && ov.sizePt >= 8 && ov.sizePt <= 48 ? ov.sizePt : base.sizePt,
          colorHex: ov.colorHex ? sanitizeHexColor(ov.colorHex, base.colorHex) : base.colorHex,
          bold: typeof ov.bold === 'boolean' ? ov.bold : base.bold,
          italic: typeof ov.italic === 'boolean' ? ov.italic : base.italic,
          alignment: ov.alignment || base.alignment,
          spaceBeforePt:
            typeof ov.spaceBeforePt === 'number' ? Math.max(0, Math.min(72, ov.spaceBeforePt)) : base.spaceBeforePt,
          spaceAfterPt:
            typeof ov.spaceAfterPt === 'number' ? Math.max(0, Math.min(72, ov.spaceAfterPt)) : base.spaceAfterPt,
          lineSpacingMultiple:
            typeof ov.lineSpacingMultiple === 'number'
              ? Math.max(1, Math.min(3, ov.lineSpacingMultiple))
              : base.lineSpacingMultiple,
          shadingHex: ov.shadingHex !== undefined ? ov.shadingHex : base.shadingHex,
        }
      : { ...base };
  }

  // Optional custom template style inspection & merge
  let templateInspection: TemplateInspectionResult | null = null;
  const templateStyleById = new Map<string, TemplateStyleEntry>();
  if (options.templateBuffer && options.templateBuffer.length > 0) {
    templateInspection = await inspectTemplateDocxStyles(options.templateBuffer);
    for (const s of [...templateInspection.paragraphStyles, ...templateInspection.characterStyles]) {
      templateStyleById.set(s.styleId, s);
    }
  }

  // Determine final styleId & XML for each paragraph role
  const roleToTargetStyleId: Record<ParagraphStyleRole, string> = {} as Record<
    ParagraphStyleRole,
    string
  >;
  const roleToTargetStyleName: Record<ParagraphStyleRole, string> = {} as Record<
    ParagraphStyleRole,
    string
  >;
  const styleXmlToInject: Array<{ styleId: string; xml: string }> = [];
  const injectedIdSet = new Set<string>();

  for (const role of ALL_PARAGRAPH_STYLE_ROLES) {
    const mappedTemplateId = options.templateRoleMap?.[role];
    const templateEntry = mappedTemplateId ? templateStyleById.get(mappedTemplateId) : undefined;
    if (templateEntry) {
      roleToTargetStyleId[role] = templateEntry.styleId;
      roleToTargetStyleName[role] = templateEntry.name;
      if (!injectedIdSet.has(templateEntry.styleId)) {
        styleXmlToInject.push({ styleId: templateEntry.styleId, xml: templateEntry.rawXml });
        injectedIdSet.add(templateEntry.styleId);
      }
    } else {
      const spec = resolvedParagraphStyles[role];
      roleToTargetStyleId[role] = spec.styleId;
      roleToTargetStyleName[role] = spec.styleName;
      if (!injectedIdSet.has(spec.styleId)) {
        styleXmlToInject.push({ styleId: spec.styleId, xml: buildParagraphStyleXml(spec) });
        injectedIdSet.add(spec.styleId);
      }
    }
  }

  // Determine final styleId & XML for each character role
  const charRoleToTargetStyleId: Record<CharacterStyleRole, string> = {} as Record<
    CharacterStyleRole,
    string
  >;
  const charRoleToTargetStyleName: Record<CharacterStyleRole, string> = {} as Record<
    CharacterStyleRole,
    string
  >;

  for (const role of ALL_CHARACTER_STYLE_ROLES) {
    const mappedTemplateId = options.templateCharRoleMap?.[role];
    const templateEntry = mappedTemplateId ? templateStyleById.get(mappedTemplateId) : undefined;
    const spec = baseKit.characterStyles[role];
    if (templateEntry) {
      charRoleToTargetStyleId[role] = templateEntry.styleId;
      charRoleToTargetStyleName[role] = templateEntry.name;
      if (!injectedIdSet.has(templateEntry.styleId)) {
        styleXmlToInject.push({ styleId: templateEntry.styleId, xml: templateEntry.rawXml });
        injectedIdSet.add(templateEntry.styleId);
      }
    } else {
      charRoleToTargetStyleId[role] = spec.styleId;
      charRoleToTargetStyleName[role] = spec.styleName;
      if (!injectedIdSet.has(spec.styleId)) {
        styleXmlToInject.push({ styleId: spec.styleId, xml: buildCharacterStyleXml(spec) });
        injectedIdSet.add(spec.styleId);
      }
    }
  }

  // Load target DOCX
  const zip = await JSZip.loadAsync(docxBuffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('ملف Word غير صالح: تعذر العثور على word/document.xml.');
  }
  const documentXml = await docFile.async('string');
  const located = locateParagraphsWithTableContext(documentXml);

  const roleCounts = createEmptyRoleCounts();
  let styledParagraphs = 0;
  let totalCharRunsTagged = 0;
  let totalUnderlinePreserved = 0;
  let totalDirectCleaned = 0;
  let nonEmptyCounter = 0;

  let rebuiltXml = '';
  let cursor = 0;

  for (const item of located) {
    rebuiltXml += documentXml.slice(cursor, item.start);
    cursor = item.end;

    const text = extractParagraphPlainText(item.xml);
    const trimmed = text.trim();
    if (!trimmed) {
      rebuiltXml += item.xml;
      continue;
    }

    nonEmptyCounter++;
    const manualRole = options.paragraphRoleOverrides?.[item.index];
    const role: ParagraphStyleRole =
      manualRole && ALL_PARAGRAPH_STYLE_ROLES.includes(manualRole)
        ? manualRole
        : classifyParagraphSemanticRole({
            index: item.index,
            totalNonEmptySoFar: nonEmptyCounter,
            text,
            existingStyleId: extractParagraphStyleId(item.xml),
            inTable: item.inTable,
            isTableHeaderRow: item.isTableHeaderRow,
            fontSizePt: extractMaxRunFontSizePt(item.xml),
            isBold: isParagraphMostlyBold(item.xml),
            isCentered: isParagraphCentered(item.xml),
            hasAutoList: /<w:numPr\b/.test(item.xml),
          }).role;

    roleCounts[role]++;
    styledParagraphs++;

    const targetStyleId = roleToTargetStyleId[role];
    const applied = applyParagraphStyleToXml(item.xml, targetStyleId, {
      ensureRtl: hasArabicChars(trimmed),
      cleanDirectFormatting,
      charStyleMap: charRoleToTargetStyleId,
    });

    totalCharRunsTagged += applied.charRunsTagged;
    totalUnderlinePreserved += applied.underlineRunsPreserved;
    totalDirectCleaned += applied.directOverridesCleaned;
    rebuiltXml += applied.xml;
  }

  rebuiltXml += documentXml.slice(cursor);
  rebuiltXml = applyPageFormatToSectPr(rebuiltXml, pageFormat);

  // Update word/styles.xml
  const existingStylesFile = zip.file('word/styles.xml');
  const existingStylesXml = existingStylesFile ? await existingStylesFile.async('string') : null;
  const mergedStylesXml = mergeStylesIntoStylesXml(existingStylesXml, styleXmlToInject);

  zip.file('word/document.xml', rebuiltXml);
  zip.file('word/styles.xml', mergedStylesXml);

  // Ensure word/_rels/document.xml.rels references styles.xml if absent
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    const relsXml = await relsFile.async('string');
    if (!relsXml.includes('styles.xml')) {
      const nextRels = relsXml.replace(
        '</Relationships>',
        `<Relationship Id="rIdStylesInjected" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`
      );
      zip.file('word/_rels/document.xml.rels', nextRels);
    }
  }

  // Ensure [Content_Types].xml declares styles.xml
  const ctFile = zip.file('[Content_Types].xml');
  if (ctFile) {
    const ctXml = await ctFile.async('string');
    if (!ctXml.includes('/word/styles.xml')) {
      const nextCt = ctXml.replace(
        '</Types>',
        `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`
      );
      zip.file('[Content_Types].xml', nextCt);
    }
  }

  const outBuffer = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const manifestEntries: InDesignMappingEntry[] = [];
  for (const role of ALL_PARAGRAPH_STYLE_ROLES) {
    if (roleCounts[role] === 0) continue;
    const spec = resolvedParagraphStyles[role];
    manifestEntries.push({
      role,
      kind: 'paragraph',
      labelArabic: spec.labelArabic,
      wordStyleId: roleToTargetStyleId[role],
      wordStyleName: roleToTargetStyleName[role],
      indesignSuggestedName: roleToTargetStyleName[role],
      countInDocument: roleCounts[role],
      fontArabic: spec.fontArabic,
      sizePt: spec.sizePt,
      colorHex: spec.colorHex,
    });
  }
  for (const role of ALL_CHARACTER_STYLE_ROLES) {
    const spec = baseKit.characterStyles[role];
    manifestEntries.push({
      role,
      kind: 'character',
      labelArabic: spec.labelArabic,
      wordStyleId: charRoleToTargetStyleId[role],
      wordStyleName: charRoleToTargetStyleName[role],
      indesignSuggestedName: charRoleToTargetStyleName[role],
      countInDocument: role === 'grammar_underline' ? totalUnderlinePreserved : 0,
      fontArabic: spec.fontArabic,
      colorHex: spec.colorHex,
    });
  }

  const manifest: InDesignMappingManifest = {
    version: '1.0.0',
    generatedAt: new Date().toISOString(),
    kitId: baseKit.id,
    kitNameArabic: baseKit.nameArabic,
    targetApp,
    pageFormat,
    usedCustomTemplate: Boolean(templateInspection),
    cleanDirectFormatting,
    totalTaggedParagraphs: styledParagraphs,
    totalTaggedCharacterRuns: totalCharRunsTagged,
    entries: manifestEntries,
  };

  return {
    buffer: outBuffer,
    stats: {
      totalParagraphs: located.length,
      styledParagraphs,
      characterRunsTagged: totalCharRunsTagged,
      underlineRunsPreserved: totalUnderlinePreserved,
      directOverridesCleaned: totalDirectCleaned,
      uniqueStylesInjected: styleXmlToInject.length,
      roleCounts,
    },
    manifest,
    mappingGuideText: generateInDesignMappingGuideText(manifest),
  };
}

// ============================================================================
// 4. Deterministic Pre-Publish Verification Audit (بوابة فحص ما قبل النشر)
// ============================================================================

const DOUBLE_NUMBERING_RE =
  /^(?:[\(（\[]?[٠-٩0-9]{1,3}[\)）\]\-–.]\s+[\(（\[]?[٠-٩0-9]{1,3}[\)）\]\-–.]|[-–—•]\s+[\(（\[]?[٠-٩0-9]{1,3}[\)）\]\-–.])/;

const GARBLED_PUA_RE = /[\uE000-\uF8FF\uFFFD]/g;

export async function auditDocxPrePublish(
  docxBuffer: Uint8Array
): Promise<PrePublishAuditReport> {
  const checks: PrePublishCheckItem[] = [];
  let zip: JSZip;

  try {
    zip = await JSZip.loadAsync(docxBuffer);
  } catch {
    return {
      readinessStatus: 'blocked',
      passedCount: 0,
      warningCount: 0,
      failedCount: 1,
      totalChecks: 1,
      readinessPercent: 0,
      checks: [
        {
          id: 'ooxml_package',
          titleArabic: 'سلامة حزمة ملف Word (.docx)',
          status: 'fail',
          detailArabic: 'الملف غير صالح أو تالف ولا يمكن فك ضغطه كحزمة OOXML.',
          fixHintArabic: 'أعد تصدير الملف من محرك Word الموحد.',
        },
      ],
      summary: {
        totalParagraphs: 0,
        namedStylesRatioPercent: 0,
        arabicRtlCoveragePercent: 0,
        quranVersesCount: 0,
        underlineRunsCount: 0,
        doubleNumberingCount: 0,
        garbledCharsCount: 0,
        tablesCount: 0,
      },
    };
  }

  const docFile = zip.file('word/document.xml');
  const stylesFile = zip.file('word/styles.xml');
  const documentXml = docFile ? await docFile.async('string') : '';
  const stylesXml = stylesFile ? await stylesFile.async('string') : '';

  // Check 1: OOXML Structure & Styles XML
  const hasDocAndStyles = Boolean(docFile && stylesFile && documentXml.includes('<w:body'));
  checks.push({
    id: 'ooxml_structure',
    titleArabic: 'سلامة بنية Word وملف تعريف الستايلات',
    status: hasDocAndStyles ? 'pass' : 'fail',
    detailArabic: hasDocAndStyles
      ? 'ملف word/document.xml و word/styles.xml مكتملان وصالحان لـ Word و InDesign.'
      : 'ينقص الملف تعريفات styles.xml أو بنية جسم المستند.',
    fixHintArabic: hasDocAndStyles ? undefined : 'طبّق إحدى حزم الستايلات من استوديو الستايلات.',
  });

  const located = locateParagraphsWithTableContext(documentXml);
  let nonEmpty = 0;
  let namedNonNormal = 0;
  let arabicCount = 0;
  let arabicWithBidi = 0;
  let doubleNumberingCount = 0;
  let unbalancedQuranCount = 0;
  let quranVersesCount = 0;
  let underlineRunsCount = 0;
  let garbledCharsCount = 0;

  for (const p of located) {
    const text = extractParagraphPlainText(p.xml).trim();
    if (!text) continue;
    nonEmpty++;

    const stId = extractParagraphStyleId(p.xml);
    if (stId && stId.toLowerCase() !== 'normal') {
      namedNonNormal++;
    }

    if (hasArabicChars(text)) {
      arabicCount++;
      if (/<w:bidi\b/.test(p.xml) || /<w:rtl\b/.test(p.xml)) {
        arabicWithBidi++;
      }
    }

    if (DOUBLE_NUMBERING_RE.test(text)) {
      doubleNumberingCount++;
    }

    const openQuran = (text.match(/﴿/g) || []).length;
    const closeQuran = (text.match(/﴾/g) || []).length;
    if (openQuran !== closeQuran) {
      unbalancedQuranCount++;
    } else if (openQuran > 0) {
      quranVersesCount += openQuran;
    }

    const uMatches = (p.xml.match(/<w:u\b[^>]*>/g) || []).filter(
      (tag) => !/w:val="none"/i.test(tag)
    );
    underlineRunsCount += uMatches.length;

    const garbledMatches = text.match(GARBLED_PUA_RE);
    if (garbledMatches) garbledCharsCount += garbledMatches.length;
  }

  const tablesCount = (documentXml.match(/<w:tbl\b/g) || []).length;
  const namedStylesRatioPercent = nonEmpty > 0 ? Math.round((namedNonNormal / nonEmpty) * 100) : 0;
  const arabicRtlCoveragePercent =
    arabicCount > 0 ? Math.round((arabicWithBidi / arabicCount) * 100) : 100;

  // Check 2: Named Styles Coverage for InDesign/Word
  checks.push({
    id: 'named_styles_coverage',
    titleArabic: 'تغطية الستايلات المسماة (Paragraph Styles)',
    status: namedStylesRatioPercent >= 85 ? 'pass' : namedStylesRatioPercent >= 35 ? 'warn' : 'fail',
    count: namedNonNormal,
    detailArabic:
      namedStylesRatioPercent >= 85
        ? `ممتاز: ${namedStylesRatioPercent}% من الفقرات (${namedNonNormal}/${nonEmpty}) مربوطة بستايلات مسماة جاهزة لـ InDesign.`
        : `نسبة الستايلات المسماة ${namedStylesRatioPercent}% فقط (${namedNonNormal}/${nonEmpty})؛ البقية ما زالت على Normal.`,
    fixHintArabic:
      namedStylesRatioPercent >= 85
        ? undefined
        : 'شغّل تطبيق الستايلات من استوديو الستايلات لربط كل الفقرات بستايلات واضحة.',
  });

  // Check 3: RTL BiDi Coverage
  checks.push({
    id: 'rtl_bidi_flags',
    titleArabic: 'اتجاه الفقرات العربية (RTL / BiDi)',
    status: arabicRtlCoveragePercent >= 95 ? 'pass' : arabicRtlCoveragePercent >= 70 ? 'warn' : 'fail',
    count: arabicWithBidi,
    detailArabic:
      arabicCount === 0
        ? 'المستند لا يحتوي على فقرات عربية (اتجاه LTR).'
        : `${arabicRtlCoveragePercent}% من الفقرات العربية تحمل وسم الاتجاه من اليمين لليسار (<w:bidi/>).`,
    fixHintArabic:
      arabicRtlCoveragePercent >= 95
        ? undefined
        : 'أعد التصدير عبر استوديو الستايلات لضبط اتجاه BiDi تلقائياً على كل الفقرات العربية.',
  });

  // Check 4: Zero Double-Numbering
  checks.push({
    id: 'double_numbering',
    titleArabic: 'خلو المستند من الترقيم المزدوج',
    status: doubleNumberingCount === 0 ? 'pass' : 'warn',
    count: doubleNumberingCount,
    detailArabic:
      doubleNumberingCount === 0
        ? 'لم يتم رصد أي ترقيم مزدوج أو بادئات متكررة (مثل 1- 1-).'
        : `تم رصد ${doubleNumberingCount} فقرة قد تحتوي على ترقيم مزدوج.`,
    fixHintArabic:
      doubleNumberingCount === 0 ? undefined : 'افتح "ضبط الترقيم" لإزالة الترقيم المتعارض تلقائياً.',
  });

  // Check 5: Quranic Brackets Integrity
  checks.push({
    id: 'quran_brackets',
    titleArabic: 'سلامة أقواس الرسم العثماني للآيات ﴿...﴾',
    status: unbalancedQuranCount === 0 ? 'pass' : 'fail',
    count: quranVersesCount,
    detailArabic:
      unbalancedQuranCount === 0
        ? quranVersesCount > 0
          ? `تم التحقق من ${quranVersesCount} آية قرآنية بأقواس عثمانية متزنة ﴿...﴾.`
          : 'لا توجد أقواس قرآنية ناقصة أو غير متزنة.'
        : `يوجد ${unbalancedQuranCount} فقرة بها قوس ﴿ أو ﴾ غير مغلق.`,
    fixHintArabic:
      unbalancedQuranCount === 0 ? undefined : 'راجع الفقرات القرآنية للتأكد من إغلاق أقواس ﴿...﴾.',
  });

  // Check 6: Grammar Underlines Preserved
  checks.push({
    id: 'grammar_underlines',
    titleArabic: 'حفظ خطوط الإعراب والتسطير (<w:u>)',
    status: 'pass',
    count: underlineRunsCount,
    detailArabic:
      underlineRunsCount > 0
        ? `تم رصد ${underlineRunsCount} عبارة مسطّرة محفوظة بشكل أصلي داخل OOXML.`
        : 'لا توجد عبارات مسطّرة في هذا المستند (أو لم يتطلب النص تسطير إعراب).',
  });

  // Check 7: Zero Garbled/PUA Characters
  checks.push({
    id: 'garbled_chars',
    titleArabic: 'خلو النص من الرموز المشوهة (PUA / Broken Glyphs)',
    status: garbledCharsCount === 0 ? 'pass' : 'fail',
    count: garbledCharsCount,
    detailArabic:
      garbledCharsCount === 0
        ? 'النص نظيف 100% وخالٍ من رموز الخطوط التالفة أو المحارف الخاصة.'
        : `تم العثور على ${garbledCharsCount} رمز مشوه يحتاج تنظيفاً قبل الطباعة.`,
    fixHintArabic:
      garbledCharsCount === 0 ? undefined : 'أعد المعالجة بمحرك التنظيف لإزالة المحارف التالفة.',
  });

  // Check 8: Custom Styles Registry in styles.xml
  const customStyleDefs = (stylesXml.match(/<w:style\b[^>]*w:customStyle="1"/g) || []).length;
  checks.push({
    id: 'styles_registry',
    titleArabic: 'تسجيل حزمة الستايلات داخل styles.xml',
    status: customStyleDefs >= 4 ? 'pass' : customStyleDefs > 0 ? 'warn' : 'warn',
    count: customStyleDefs,
    detailArabic:
      customStyleDefs >= 4
        ? `يحتوي الملف على ${customStyleDefs} ستايل مخصص مسجل رسمياً لظهورها في Word و InDesign.`
        : `يحتوي الملف على ${customStyleDefs} ستايل مخصص فقط.`,
    fixHintArabic:
      customStyleDefs >= 4 ? undefined : 'طبّق قالب ستايلات من استوديو الستايلات لتوليد حزمة كاملة.',
  });

  if (nonEmpty === 0) {
    checks.push({
      id: 'document_has_content',
      titleArabic: 'وجود محتوى نصي صالح للنشر',
      status: 'fail',
      count: 0,
      detailArabic: 'المستند فارغ تماماً ولا يحتوي على أي فقرات نصية.',
      fixHintArabic: 'ارفع ملف Word يحتوي على نص فعلي قبل التجهيز أو النشر.',
    });
  }

  const passedCount = checks.filter((c) => c.status === 'pass').length;
  const warningCount = checks.filter((c) => c.status === 'warn').length;
  const failedCount = checks.filter((c) => c.status === 'fail').length;
  const totalChecks = checks.length;
  const readinessPercent =
    nonEmpty === 0
      ? 0
      : Math.round(((passedCount + warningCount * 0.5) / totalChecks) * 100);

  const readinessStatus: PrePublishAuditReport['readinessStatus'] =
    nonEmpty === 0 || failedCount > 0
      ? 'blocked'
      : warningCount > 0
        ? 'needs_attention'
        : 'ready';

  return {
    readinessStatus,
    passedCount,
    warningCount,
    failedCount,
    totalChecks,
    readinessPercent,
    checks,
    summary: {
      totalParagraphs: nonEmpty,
      namedStylesRatioPercent,
      arabicRtlCoveragePercent,
      quranVersesCount,
      underlineRunsCount,
      doubleNumberingCount,
      garbledCharsCount,
      tablesCount,
    },
  };
}
