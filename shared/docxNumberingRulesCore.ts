import JSZip from 'jszip';
import {
  collectNumberedStyleMap,
  encodeXmlEntities,
  extractAllLeadingPrefixes,
  extractLeadingPrefix,
  formatFlattenedAutoListPrefix,
  paragraphHasActiveAutoList,
  parseNumberingDefinitions,
  parseParagraphTextSpans,
  replaceParagraphLeadingText,
  resolveEffectiveNumPr,
  stripEffectiveNumPrFromParagraph,
  toArabicIndicNumber,
  type DocxNumberingChange,
  type NumberingLevelDef,
} from './docxNumberingCore.js';

export type ExamHeaderStyle =
  | 'keep'
  | 'arabic_dash'
  | 'western_dash'
  | 'arabic_paren'
  | 'strip'
  | 'custom';

export type MainQuestionStyle =
  | 'keep'
  | 'arabic_ordinal'
  | 'bracketed_ordinal'
  | 'seen_arabic'
  | 'strip'
  | 'custom';

export type SubSectionStyle =
  | 'keep'
  | 'arabic_paren'
  | 'arabic_close_paren'
  | 'arabic_dash'
  | 'ordinal_word'
  | 'strip'
  | 'custom';

export type ItemNumberStyle =
  | 'keep'
  | 'arabic_dash'
  | 'western_dash'
  | 'arabic_paren'
  | 'arabic_close_paren'
  | 'seen_arabic'
  | 'circled'
  | 'strip'
  | 'custom';

export type ChoiceStyle =
  | 'keep'
  | 'arabic_paren'
  | 'arabic_close_paren'
  | 'arabic_dash'
  | 'circled'
  | 'arabic_dash_num'
  | 'western_paren'
  | 'strip'
  | 'custom';

export type BulletAction = 'keep' | 'strip' | 'normalize_dot';
export type ResetScope = 'document' | 'per_exam' | 'per_main_question' | 'per_subsection';

export interface CustomPrefixOverrideRule {
  id: string;
  enabled: boolean;
  matchPrefix: string;
  replaceWith: string;
}

export interface CustomNumberingBlueprint {
  presetId?: string;
  levels: {
    examHeaders: {
      style: ExamHeaderStyle;
      startFrom?: number;
      resequence?: boolean;
      customTemplate?: string;
    };
    mainQuestions: {
      style: MainQuestionStyle;
      startFrom?: number;
      resetPerExam?: boolean;
      resequence?: boolean;
      customTemplate?: string;
    };
    subSections: {
      style: SubSectionStyle;
      resetScope?: ResetScope;
      resequence?: boolean;
      customTemplate?: string;
    };
    numberedItems: {
      style: ItemNumberStyle;
      startFrom?: number;
      resetScope?: ResetScope;
      resequence?: boolean;
      customTemplate?: string;
    };
    choices: {
      style: ChoiceStyle;
      resequence?: boolean;
      customTemplate?: string;
    };
    bullets: {
      action: BulletAction;
    };
  };
  hygiene: {
    removeFloatingOrphanQuestions: boolean;
    fixDoublePrefixes: boolean;
    repairBrokenChoiceSequences: boolean;
    resequenceDuplicateItemNumbers: boolean;
    stripStrayTrueFalseParens: boolean;
    stripWordAutoLists: boolean;
    preserveQuranVerses: boolean;
    includeTables: boolean;
  };
  customOverrides?: CustomPrefixOverrideRule[];
  excludedParagraphIndices?: number[];
}

export type ParagraphRole =
  | 'exam_header'
  | 'main_question'
  | 'continuation_header'
  | 'subsection'
  | 'numbered_item'
  | 'mcq_choice'
  | 'floating_orphan_q'
  | 'bullet'
  | 'quran'
  | 'body';

export interface ScannedParagraphItem {
  index: number;
  text: string;
  role: ParagraphRole;
  prefix: string;
  detectedStyle: string;
  body: string;
  hasWordAutoList: boolean;
  autoListKey?: string;
  autoListDef?: NumberingLevelDef;
  insideTable: boolean;
  indentTwips: number;
  numericValue?: number;
  hasTrailingEmptyParens: boolean;
}

export type AnomalyCode =
  | 'floating_orphan_q'
  | 'double_prefix'
  | 'broken_choice_sequence'
  | 'duplicate_item_number'
  | 'mixed_item_styles'
  | 'nested_letter_collision'
  | 'stray_tf_parens'
  | 'word_auto_lists';

export interface NumberingAnomalyReport {
  code: AnomalyCode;
  severity: 'high' | 'medium' | 'low';
  titleArabic: string;
  descriptionArabic: string;
  howToFixArabic: string;
  count: number;
  examples: Array<{
    paragraphIndex: number;
    excerpt: string;
    suggestedFix?: string;
  }>;
}

export interface LevelInventoryEntry {
  role: 'exam_header' | 'main_question' | 'subsection' | 'numbered_item' | 'mcq_choice' | 'bullet' | 'word_auto_list';
  labelArabic: string;
  count: number;
  detectedStyles: Array<{ style: string; count: number }>;
  samples: string[];
}

export interface DocumentNumberingScanReport {
  totalParagraphs: number;
  classifiedParagraphs: number;
  levelInventory: LevelInventoryEntry[];
  anomalies: NumberingAnomalyReport[];
  recommendedBlueprint: CustomNumberingBlueprint;
  healthScore: number;
  summaryArabic: string;
}

export interface BlueprintApplyResult {
  buffer: Uint8Array;
  stats: {
    totalParagraphs: number;
    modifiedParagraphs: number;
    autoListsRemoved: number;
    removedOrphans: number;
    repairedSequences: number;
    strippedStrayParens: number;
  };
  changes: DocxNumberingChange[];
  beforeHealthScore: number;
  afterHealthScore: number;
}

const ARABIC_ORDINALS_LIST = [
  'الأول',
  'الثاني',
  'الثالث',
  'الرابع',
  'الخامس',
  'السادس',
  'السابع',
  'الثامن',
  'التاسع',
  'العاشر',
  'الحادي عشر',
  'الثاني عشر',
  'الثالث عشر',
  'الرابع عشر',
  'الخامس عشر',
  'السادس عشر',
  'السابع عشر',
  'الثامن عشر',
  'التاسع عشر',
  'العشرون',
];

const ARABIC_ORDINAL_ADVERBS = [
  'أولاً:',
  'ثانياً:',
  'ثالثاً:',
  'رابعاً:',
  'خامساً:',
  'سادساً:',
  'سابعاً:',
  'ثامناً:',
  'تاسعاً:',
  'عاشراً:',
];

const ARABIC_LETTERS_SEQ = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];
const CIRCLED_NUMS = [
  '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩',
  '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳',
];

const ARABIC_ORDINAL_REGEX_STR =
  '(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الحادي\\s+عشر|الثاني\\s+عشر|الثالث\\s+عشر|الرابع\\s+عشر|الخامس\\s+عشر|السادس\\s+عشر|السابع\\s+عشر|الثامن\\s+عشر|التاسع\\s+عشر|العشرون|العشرين)';

const EXAM_HEADER_BODY_RE =
  /^(?:الامتحان|امتحان|اختبار|الدور\s+(?:الأول|الثاني)|نموذج(?:\s+امتحان|\s+اختبار)?)(?:\s+.*)?$/;

const EXAM_HEADER_RE = new RegExp(
  `^(?:([٠-٩\\d]{1,3}\\s*[-–—.):]|\\([٠-٩\\d]{1,3}\\)|[-–—][٠-٩\\d]{1,3})\\s+)?(?:الامتحان|امتحان|اختبار|الدور\\s+(?:الأول|الثاني)|نموذج(?:\\s+امتحان|\\s+اختبار)?)(?:\\s+.*)?$`
);

const CONTINUATION_HEADER_RE = new RegExp(
  `^\\[?\\s*تابع\\s+السؤال\\s+(?:${ARABIC_ORDINAL_REGEX_STR}|[٠-٩\\d]+)\\s*\\]?\\s*[:.\\-–—]?$`
);

const MAIN_QUESTION_HEADER_RE = new RegExp(
  `^(\\[\\s*السؤال\\s+(?:${ARABIC_ORDINAL_REGEX_STR}|[٠-٩\\d]+)\\s*\\]\\s*[:.\\-–—]?|السؤال\\s+(?:${ARABIC_ORDINAL_REGEX_STR}|[٠-٩\\d]+)(?:\\s*[:.\\-–—]|(?=$|[ \\t\\u00A0]+(?!(?:من|في|عن|على|إلى|الذي|التي|كان|كانت|هو|هي)(?![\\u0621-\\u064A])))))([ \\t\\u00A0]*)(.*)$`,
  's'
);

const FLOATING_ORPHAN_Q_RE = /^(?:س|ج)\s*[:.]?\s*[٠-٩\d]{1,3}\s*[:.\-)–—]?\s*$/;

const DOUBLE_PREFIX_RE =
  /^(?:(س\s*[:.]?\s*[٠-٩\d]{1,3}\s*[:.\-)–—]?)\s+)((?:\(\s*[٠-٩\d]{1,3}\s*\)|[٠-٩\d]{1,3}\s*[.\-)–—]|[-–—][٠-٩\d]{1,3})\s+)(.*)$/s;

const LEADING_BIDI_WS_RE = /^[\s\u00A0\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]*/;
const STRIP_BIDI_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

interface DetectedDoublePrefix {
  keepPrefix: string;
  fullPrefixDisplay: string;
  consumeLen: number;
  body: string;
  isChoiceCluster: boolean;
}

/**
 * Detects ALL forms of stacked double prefixes (`س٢٥: ١-`, `١- ١-`, `(١) ١-`, `(أ) ①`, `① (أ)`,
 * `(أ) أ)`, `• ١-`, `1. ١-`, etc.) while never flagging valid headings like `[السؤال الأول]: أ)`.
 */
function detectDoublePrefix(text: string): DetectedDoublePrefix | null {
  const clean = (text || '').replace(STRIP_BIDI_RE, '').trim();
  if (!clean || /^﴿/.test(clean)) return null;

  const legacyMatch = clean.match(DOUBLE_PREFIX_RE);
  if (legacyMatch) {
    const keepPrefix = legacyMatch[1].trim();
    const fullPrefixDisplay = `${keepPrefix} ${legacyMatch[2].trim()}`.trim();
    return {
      keepPrefix,
      fullPrefixDisplay,
      consumeLen: legacyMatch[0].length - legacyMatch[3].length,
      body: legacyMatch[3].trim(),
      isChoiceCluster: false,
    };
  }

  const chain = extractAllLeadingPrefixes(clean, 4);
  if (chain.prefixes.length < 2 || !chain.body.trim()) return null;

  const p0 = chain.prefixes[0];
  const p1 = chain.prefixes[1];
  // Valid main-question heading followed by sub-section (`[السؤال الأول]: أ) ...` or `السؤال الأول: ...`) is NOT a double-prefix error
  if (
    p0.category === 'bracketed_question' ||
    (p0.category === 'question_label' && /^السؤال/.test(p0.prefix)) ||
    p0.category === 'ordinal'
  ) {
    return null;
  }

  // If a bullet sits before a numbered/lettered/circled prefix (`• ١-`), keep the more informative second prefix;
  // otherwise keep the primary prefix (`س٢٥:`, `①`, `(أ)`, `١-`).
  const keepPrefix =
    p0.category === 'bullet' && p1.category !== 'bullet' ? p1.prefix : p0.prefix;
  const isChoiceCluster =
    p0.category === 'circled' ||
    p1.category === 'circled' ||
    (p0.category === 'letter' && p1.category === 'letter');

  return {
    keepPrefix,
    fullPrefixDisplay: chain.combinedPrefix,
    consumeLen: chain.rawConsumeLength,
    body: chain.body.trim(),
    isChoiceCluster,
  };
}

const SEEN_QUESTION_RE = /^((?:س|ج)\s*[:.]?\s*[٠-٩\d]{1,3}\s*[:.\-)–—])([ \t\u00A0]+)(.*)$/s;
const SEEN_REVERSED_RE = /^((?:س|ج):[٠-٩\d]{1,3})([ \t\u00A0]+)(.*)$/s;
const REVERSED_DASH_NUM_RE = /^([-–—][٠-٩\d]{1,3})([ \t\u00A0]+)(.*)$/s;
const STANDARD_NUM_PREFIX_RE =
  /^(\(\s*[٠-٩\d]{1,3}\s*\)|\[\s*[٠-٩\d]{1,3}\s*\]|[٠-٩\d]{1,3}\s*[.\-)–—:/])([ \t\u00A0]+)(.*)$/s;
const CIRCLED_PREFIX_RE = /^([\u2460-\u2473\u2776-\u2793])([ \t\u00A0]*)(.*)$/s;
const LETTER_SUB_OR_CHOICE_RE =
  /^(\(\s*(?:أ|ب|ج|د|هـ|ه|و|ز|ح|ط|ي|[a-hA-H])\s*\)|\)\s*(?:أ|ب|ج|د|هـ|ه|و|ز|ح|ط|ي)\s*\(|(?:أ|ب|ج|د|هـ|و|ز|ح|ط|ي)\s*[)\-–—.]|[a-hA-H][)\-–—.])([ \t\u00A0]+)(.*)$/s;
const ORDINAL_SUB_RE =
  /^((?:أولاً|أولًا|أولا|ثانياً|ثانيًا|ثانيا|ثالثاً|ثالثًا|ثالثا|رابعاً|رابعًا|رابعا|خامساً|خامسًا|خامسا|سادساً|سادسًا|سادسا|سابعاً|سابعًا|سابعا|ثامناً|ثامنًا|ثامنا|تاسعاً|تاسعًا|تاسعا|عاشراً|عاشرًا|عاشرا)\s*[:.\-)–—])([ \t\u00A0]*)(.*)$/s;
const BULLET_PREFIX_RE = /^([•▪◦●○\-*+❖◈◆◇■□▸►◄✦➢➤])([ \t\u00A0]+)(.*)$/s;
const TRAILING_EMPTY_PARENS_RE = /[ \t\u00A0]*(?:\(\s*\)|\)\s*\()\s*$/;
const TRUE_FALSE_PROMPT_RE =
  /اكتب\s*[«»"'(]?\s*صح|أمام\s+العبارة\s+الصحيحة|ضع\s+علامة\s*\(?\s*[✓√صح]|أجب\s+بـ?\s*\(?\s*صح|صواب\s+(?:أو|أم)\s+خطأ/;
const MCQ_STEM_TRIGGER_RE =
  /(?:تَ?خَ?يَّ?ر|تخير|اختر)\s+(?:الإجابة|الصواب|العنوان|المعنى)|مما\s+(?:يلي|يأتي|بين\s+القوسين)/;
const NON_TF_STEM_TRIGGER_RE =
  /(?:(?<![\u0621-\u064A])(?:علّ?ل|أكمل|اذكر|اشرح|وضّ?ح|بَيّ?ن|قارن|استخرج|أجب|هات)(?![\u0621-\u064A])|قال\s+(?:الشاعر|كاتب|أديب|العقاد|شوقي|البارودي|الشيخ)|ضع\s+خط|ما\s+المراد|كيف\s+كان|من\s+أقسام)/;

/**
 * Default blueprint: 100% Exact Source Fidelity (does NOT alter numbering unless user opts in).
 */
export function createDefaultExactBlueprint(): CustomNumberingBlueprint {
  return {
    presetId: 'exact_source',
    levels: {
      examHeaders: { style: 'keep', startFrom: 1, resequence: false },
      mainQuestions: { style: 'keep', startFrom: 1, resetPerExam: true, resequence: false },
      subSections: { style: 'keep', resetScope: 'per_main_question', resequence: false },
      numberedItems: { style: 'keep', startFrom: 1, resetScope: 'per_subsection', resequence: false },
      choices: { style: 'keep', resequence: false },
      bullets: { action: 'keep' },
    },
    hygiene: {
      removeFloatingOrphanQuestions: false,
      fixDoublePrefixes: false,
      repairBrokenChoiceSequences: false,
      resequenceDuplicateItemNumbers: false,
      stripStrayTrueFalseParens: false,
      stripWordAutoLists: false,
      preserveQuranVerses: true,
      includeTables: false,
    },
    customOverrides: [],
    excludedParagraphIndices: [],
  };
}

export function createPresetBlueprint(
  presetId:
    | 'exact_source'
    | 'fix_anomalies_only'
    | 'azhar_exam_clean'
    | 'circled_mcq_academic'
    | 'strip_all'
): CustomNumberingBlueprint {
  if (presetId === 'exact_source') {
    return createDefaultExactBlueprint();
  }
  if (presetId === 'fix_anomalies_only') {
    return {
      presetId: 'fix_anomalies_only',
      levels: {
        examHeaders: { style: 'keep', startFrom: 1, resequence: false },
        mainQuestions: { style: 'keep', startFrom: 1, resetPerExam: true, resequence: false },
        subSections: { style: 'keep', resetScope: 'per_main_question', resequence: false },
        numberedItems: { style: 'keep', startFrom: 1, resetScope: 'per_subsection', resequence: false },
        choices: { style: 'keep', resequence: false },
        bullets: { action: 'keep' },
      },
      hygiene: {
        removeFloatingOrphanQuestions: true,
        fixDoublePrefixes: true,
        repairBrokenChoiceSequences: true,
        resequenceDuplicateItemNumbers: true,
        stripStrayTrueFalseParens: true,
        stripWordAutoLists: true,
        preserveQuranVerses: true,
        includeTables: false,
      },
      customOverrides: [],
      excludedParagraphIndices: [],
    };
  }
  if (presetId === 'azhar_exam_clean') {
    return {
      presetId: 'azhar_exam_clean',
      levels: {
        examHeaders: { style: 'arabic_dash', startFrom: 1, resequence: true },
        mainQuestions: { style: 'arabic_ordinal', startFrom: 1, resetPerExam: true, resequence: false },
        subSections: { style: 'arabic_paren', resetScope: 'per_main_question', resequence: false },
        numberedItems: { style: 'arabic_dash', startFrom: 1, resetScope: 'per_subsection', resequence: true },
        choices: { style: 'arabic_paren', resequence: true },
        bullets: { action: 'keep' },
      },
      hygiene: {
        removeFloatingOrphanQuestions: true,
        fixDoublePrefixes: true,
        repairBrokenChoiceSequences: true,
        resequenceDuplicateItemNumbers: true,
        stripStrayTrueFalseParens: true,
        stripWordAutoLists: true,
        preserveQuranVerses: true,
        includeTables: false,
      },
      customOverrides: [],
      excludedParagraphIndices: [],
    };
  }
  if (presetId === 'circled_mcq_academic') {
    return {
      presetId: 'circled_mcq_academic',
      levels: {
        examHeaders: { style: 'arabic_dash', startFrom: 1, resequence: true },
        mainQuestions: { style: 'bracketed_ordinal', startFrom: 1, resetPerExam: true, resequence: false },
        subSections: { style: 'arabic_close_paren', resetScope: 'per_main_question', resequence: false },
        numberedItems: { style: 'arabic_dash', startFrom: 1, resetScope: 'per_subsection', resequence: true },
        choices: { style: 'circled', resequence: true },
        bullets: { action: 'keep' },
      },
      hygiene: {
        removeFloatingOrphanQuestions: true,
        fixDoublePrefixes: true,
        repairBrokenChoiceSequences: true,
        resequenceDuplicateItemNumbers: true,
        stripStrayTrueFalseParens: true,
        stripWordAutoLists: true,
        preserveQuranVerses: true,
        includeTables: false,
      },
      customOverrides: [],
      excludedParagraphIndices: [],
    };
  }
  if (presetId === 'strip_all') {
    return {
      presetId: 'strip_all',
      levels: {
        examHeaders: { style: 'strip' },
        mainQuestions: { style: 'strip' },
        subSections: { style: 'strip' },
        numberedItems: { style: 'strip' },
        choices: { style: 'strip' },
        bullets: { action: 'strip' },
      },
      hygiene: {
        removeFloatingOrphanQuestions: true,
        fixDoublePrefixes: true,
        repairBrokenChoiceSequences: false,
        resequenceDuplicateItemNumbers: false,
        stripStrayTrueFalseParens: false,
        stripWordAutoLists: true,
        preserveQuranVerses: true,
        includeTables: false,
      },
      customOverrides: [],
      excludedParagraphIndices: [],
    };
  }
  // Safe fallback for any unrecognized presetId: never strip numbering silently!
  return createDefaultExactBlueprint();
}

function parseNumericToken(prefix: string): number | undefined {
  const trimmed = prefix.trim();
  const cIdx = CIRCLED_NUMS.indexOf(trimmed);
  if (cIdx >= 0) return cIdx + 1;
  const normalized = trimmed.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const m = normalized.match(/\d+/);
  if (m) return parseInt(m[0], 10);

  for (let i = 0; i < ARABIC_ORDINALS_LIST.length; i++) {
    if (trimmed.includes(ARABIC_ORDINALS_LIST[i])) return i + 1;
  }

  const cleanLetter = trimmed.replace(/[()\s.\-–—:]/g, '');
  if (cleanLetter === 'ه') return 5;
  const lIdx = ARABIC_LETTERS_SEQ.indexOf(cleanLetter);
  if (lIdx >= 0) return lIdx + 1;
  if (/^[a-fA-F]$/.test(cleanLetter)) {
    return cleanLetter.toLowerCase().charCodeAt(0) - 96;
  }
  return undefined;
}

function describePrefixStyle(prefix: string): string {
  const t = prefix.trim();
  if (!t) return 'بدون ترقيم';
  if (/^\[.*السؤال.*\]/.test(t)) return '[السؤال الأول]:';
  if (/^السؤال/.test(t)) return 'السؤال الأول';
  if (/^(?:س|ج)\s*[:./-]?\s*[٠-٩\d]/.test(t)) return 'س١:';
  if (/^[\u2460-\u2473\u2776-\u2793]$/.test(t)) return '① ② ③ ④';
  if (/^\(\s*(?:هـ|[أ-ي])\s*\)$|^\)\s*(?:هـ|[أ-ي])\s*\($/.test(t)) return '(أ) (ب) (ج)';
  if (/^(?:هـ|[أ-ي])\s*\)$/.test(t)) return 'أ) ب) ج)';
  if (/^(?:هـ|[أ-ي])\s*[-–—]$/.test(t)) return 'أ- ب- ج-';
  if (/^\(\s*[٠-٩]+\s*\)$/.test(t)) return '(١) (٢)';
  if (/^[٠-٩]+\s*\)$/.test(t)) return '١) ٢)';
  if (/^[٠-٩]+\s*[-–—]$|^[-–—][٠-٩]+$/.test(t)) return '١- ٢-';
  if (/^\d+\s*[-–—.]$/.test(t)) return '1- / 1.';
  if (/^(?:أولاً|أولًا|أولا|ثانياً|ثانيًا|ثانيا|ثالثاً|ثالثًا|ثالثا)/.test(t)) return 'أولاً: ثانياً:';
  if (/^[•▪◦●○\-*+❖◈◆◇■□▸►◄✦➢➤]$/.test(t)) return 'نقاط (• / -)';
  return t;
}

function detectedStyleToChoiceStyle(detectedStyle: string): ChoiceStyle {
  if (detectedStyle === '① ② ③ ④') return 'circled';
  if (detectedStyle === 'أ) ب) ج)') return 'arabic_close_paren';
  if (detectedStyle === 'أ- ب- ج-') return 'arabic_dash';
  if (detectedStyle === '١- ٢-') return 'arabic_dash_num';
  return 'arabic_paren';
}

function applyCustomTemplate(template: string, n: number, letterSeqIndex?: number): string {
  const safeN = Math.max(1, n);
  const arNum = toArabicIndicNumber(safeN);
  const letter = ARABIC_LETTERS_SEQ[((letterSeqIndex ?? safeN) - 1) % ARABIC_LETTERS_SEQ.length];
  const circled = CIRCLED_NUMS[safeN - 1] || `(${arNum})`;
  const ordinal = ARABIC_ORDINALS_LIST[safeN - 1] || arNum;
  return template
    .replace(/\{n\}/gi, arNum)
    .replace(/\{en\}/gi, String(safeN))
    .replace(/\{a\}/gi, letter)
    .replace(/\{c\}/gi, circled)
    .replace(/\{ord\}/gi, ordinal)
    .trim();
}

function formatExamHeaderPrefix(style: ExamHeaderStyle, n: number, customTemplate?: string): string {
  switch (style) {
    case 'arabic_dash':
      return `${toArabicIndicNumber(n)}-`;
    case 'western_dash':
      return `${n}-`;
    case 'arabic_paren':
      return `(${toArabicIndicNumber(n)})`;
    case 'custom':
      return customTemplate ? applyCustomTemplate(customTemplate, n) : `${toArabicIndicNumber(n)}-`;
    case 'strip':
      return '';
    default:
      return '';
  }
}

function formatMainQuestionPrefix(style: MainQuestionStyle, n: number, customTemplate?: string): string {
  const ord = ARABIC_ORDINALS_LIST[n - 1] || toArabicIndicNumber(n);
  switch (style) {
    case 'arabic_ordinal':
      return `السؤال ${ord}`;
    case 'bracketed_ordinal':
      return `[السؤال ${ord}]:`;
    case 'seen_arabic':
      return `س${toArabicIndicNumber(n)}:`;
    case 'custom':
      return customTemplate ? applyCustomTemplate(customTemplate, n) : `السؤال ${ord}`;
    case 'strip':
      return '';
    default:
      return '';
  }
}

function formatSubSectionPrefix(style: SubSectionStyle, n: number, customTemplate?: string): string {
  const letter = ARABIC_LETTERS_SEQ[(Math.max(1, n) - 1) % ARABIC_LETTERS_SEQ.length];
  switch (style) {
    case 'arabic_paren':
      return `(${letter})`;
    case 'arabic_close_paren':
      return `${letter} )`;
    case 'arabic_dash':
      return `${letter}-`;
    case 'ordinal_word':
      return ARABIC_ORDINAL_ADVERBS[Math.max(0, n - 1)] || `(${letter})`;
    case 'custom':
      return customTemplate ? applyCustomTemplate(customTemplate, n, n) : `(${letter})`;
    case 'strip':
      return '';
    default:
      return '';
  }
}

function formatItemPrefix(style: ItemNumberStyle, n: number, customTemplate?: string): string {
  const safeN = Math.max(1, n);
  switch (style) {
    case 'arabic_dash':
      return `${toArabicIndicNumber(safeN)}-`;
    case 'western_dash':
      return `${safeN}-`;
    case 'arabic_paren':
      return `(${toArabicIndicNumber(safeN)})`;
    case 'arabic_close_paren':
      return `${toArabicIndicNumber(safeN)})`;
    case 'seen_arabic':
      return `س${toArabicIndicNumber(safeN)}:`;
    case 'circled':
      return CIRCLED_NUMS[safeN - 1] || `(${toArabicIndicNumber(safeN)})`;
    case 'custom':
      return customTemplate ? applyCustomTemplate(customTemplate, safeN) : `${toArabicIndicNumber(safeN)}-`;
    case 'strip':
      return '';
    default:
      return '';
  }
}

function formatChoicePrefix(style: ChoiceStyle, n: number, customTemplate?: string): string {
  const safeN = Math.max(1, n);
  const letter = ARABIC_LETTERS_SEQ[(safeN - 1) % ARABIC_LETTERS_SEQ.length];
  switch (style) {
    case 'arabic_paren':
      return `(${letter})`;
    case 'arabic_close_paren':
      return `${letter})`;
    case 'arabic_dash':
      return `${letter}-`;
    case 'circled':
      return CIRCLED_NUMS[safeN - 1] || `(${toArabicIndicNumber(safeN)})`;
    case 'arabic_dash_num':
      return `${toArabicIndicNumber(safeN)}-`;
    case 'western_paren':
      return `(${safeN})`;
    case 'custom':
      return customTemplate ? applyCustomTemplate(customTemplate, safeN, safeN) : `(${letter})`;
    case 'strip':
      return '';
    default:
      return '';
  }
}

export interface RawParagraphInput {
  index: number;
  text: string;
  hasWordAutoList?: boolean;
  autoListKey?: string;
  autoListDef?: NumberingLevelDef;
  insideTable?: boolean;
  indentTwips?: number;
}

/**
 * Classifies every paragraph into its semantic exam/book numbering level, distinguishing
 * `(أ)` sub-sections from `(أ)(ب)(ج)(د)` multiple-choice options via contextual run analysis.
 */
export function classifyDocumentParagraphs(inputs: RawParagraphInput[]): ScannedParagraphItem[] {
  const prelim: ScannedParagraphItem[] = inputs.map((inp) => {
    const raw = (inp.text || '').replace(STRIP_BIDI_RE, '').trim();
    const hasWordAutoList = Boolean(inp.hasWordAutoList);
    const autoListKey = inp.autoListKey;
    const autoListDef = inp.autoListDef;
    const insideTable = Boolean(inp.insideTable);
    const indentTwips = inp.indentTwips || 0;
    const hasTrailingEmptyParens = TRAILING_EMPTY_PARENS_RE.test(raw);
    const autoListMeta = hasWordAutoList ? { autoListKey, autoListDef } : {};

    if (!raw || /^—\s*\d+\s*—$/.test(raw)) {
      return {
        index: inp.index,
        text: raw,
        role: 'body',
        prefix: '',
        detectedStyle: 'بدون ترقيم',
        body: raw,
        hasWordAutoList,
        insideTable,
        indentTwips,
        hasTrailingEmptyParens,
      };
    }

    if (/^﴿[^﴾]+﴾\s*$/.test(raw)) {
      return {
        index: inp.index,
        text: raw,
        role: 'quran',
        prefix: '',
        detectedStyle: 'آية قرآنية',
        body: raw,
        hasWordAutoList,
        insideTable,
        indentTwips,
        hasTrailingEmptyParens: false,
      };
    }

    if (FLOATING_ORPHAN_Q_RE.test(raw)) {
      return {
        index: inp.index,
        text: raw,
        role: 'floating_orphan_q',
        prefix: raw,
        detectedStyle: 'س١: (منفرد)',
        body: '',
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(raw),
        hasTrailingEmptyParens: false,
      };
    }

    if (CONTINUATION_HEADER_RE.test(raw)) {
      return {
        index: inp.index,
        text: raw,
        role: 'continuation_header',
        prefix: raw,
        detectedStyle: '[تابع السؤال]:',
        body: '',
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(raw),
        hasTrailingEmptyParens: false,
      };
    }

    if (raw.length < 130 && !/[؟]$/.test(raw) && !raw.includes('\n')) {
      const examMatch = raw.match(EXAM_HEADER_RE);
      const examLeadChain = !examMatch ? extractAllLeadingPrefixes(raw) : null;
      const isStackedExamHeader = Boolean(
        examLeadChain &&
          examLeadChain.prefixes.length > 0 &&
          EXAM_HEADER_BODY_RE.test(examLeadChain.body.trim())
      );
      if (examMatch || isStackedExamHeader) {
        const pfx = examMatch
          ? (examMatch[1] || '').trim()
          : examLeadChain!.combinedPrefix;
        const body = examMatch
          ? pfx
            ? raw.slice(examMatch[1].length).trim()
            : raw
          : examLeadChain!.body.trim();
        return {
          index: inp.index,
          text: raw,
          role: 'exam_header',
          prefix: pfx,
          detectedStyle:
            examLeadChain && examLeadChain.prefixes.length >= 2
              ? `ترقيم مزدوج (${pfx})`
              : describePrefixStyle(pfx),
          body,
          hasWordAutoList,
          insideTable,
          indentTwips,
          numericValue:
            examLeadChain?.numericValue ?? (pfx ? parseNumericToken(pfx) : undefined),
          hasTrailingEmptyParens,
        };
      }
    }

    const mainQMatch = raw.match(MAIN_QUESTION_HEADER_RE);
    if (mainQMatch) {
      const pfx = mainQMatch[1].trim();
      return {
        index: inp.index,
        text: raw,
        role: 'main_question',
        prefix: pfx,
        detectedStyle: describePrefixStyle(pfx),
        body: mainQMatch[3].trim(),
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(pfx),
        hasTrailingEmptyParens,
      };
    }

    const dblInfo = detectDoublePrefix(raw);
    if (dblInfo) {
      return {
        index: inp.index,
        text: raw,
        role: dblInfo.isChoiceCluster ? 'mcq_choice' : 'numbered_item',
        prefix: dblInfo.fullPrefixDisplay,
        detectedStyle: `ترقيم مزدوج (${dblInfo.fullPrefixDisplay})`,
        body: dblInfo.body,
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(dblInfo.keepPrefix),
        hasTrailingEmptyParens,
      };
    }

    const seenMatch = raw.match(SEEN_QUESTION_RE) || raw.match(SEEN_REVERSED_RE);
    if (seenMatch) {
      const pfx = seenMatch[1].trim();
      return {
        index: inp.index,
        text: raw,
        role: 'numbered_item',
        prefix: pfx,
        detectedStyle: 'س١:',
        body: seenMatch[3].trim(),
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(pfx),
        hasTrailingEmptyParens,
      };
    }

    const circledMatch = raw.match(CIRCLED_PREFIX_RE);
    if (circledMatch) {
      const pfx = circledMatch[1].trim();
      return {
        index: inp.index,
        text: raw,
        role: 'mcq_choice',
        prefix: pfx,
        detectedStyle: '① ② ③ ④',
        body: circledMatch[3].trim(),
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(pfx),
        hasTrailingEmptyParens,
      };
    }

    const ordMatch = raw.match(ORDINAL_SUB_RE);
    if (ordMatch) {
      const pfx = ordMatch[1].trim();
      return {
        index: inp.index,
        text: raw,
        role: 'subsection',
        prefix: pfx,
        detectedStyle: 'أولاً: ثانياً:',
        body: ordMatch[3].trim(),
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: ARABIC_ORDINAL_ADVERBS.findIndex((w) => pfx.startsWith(w.slice(0, -1))) + 1 || 1,
        hasTrailingEmptyParens,
      };
    }

    const letterMatch = raw.match(LETTER_SUB_OR_CHOICE_RE);
    if (letterMatch) {
      const pfx = letterMatch[1].trim();
      const body = letterMatch[3].trim();
      // Initially tag as subsection; Pass 2 promotes genuine MCQ choice clusters to `mcq_choice`!
      return {
        index: inp.index,
        text: raw,
        role: 'subsection',
        prefix: pfx,
        detectedStyle: describePrefixStyle(pfx),
        body,
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(pfx),
        hasTrailingEmptyParens,
      };
    }

    const numMatch = raw.match(STANDARD_NUM_PREFIX_RE) || raw.match(REVERSED_DASH_NUM_RE);
    if (numMatch) {
      const pfx = numMatch[1].trim();
      return {
        index: inp.index,
        text: raw,
        role: 'numbered_item',
        prefix: pfx,
        detectedStyle: describePrefixStyle(pfx),
        body: numMatch[3].trim(),
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(pfx),
        hasTrailingEmptyParens,
      };
    }

    const bulletMatch = raw.match(BULLET_PREFIX_RE);
    if (bulletMatch) {
      const pfx = bulletMatch[1].trim();
      return {
        index: inp.index,
        text: raw,
        role: 'bullet',
        prefix: pfx,
        detectedStyle: 'نقاط (• / -)',
        body: bulletMatch[3].trim(),
        hasWordAutoList,
        insideTable,
        indentTwips,
        hasTrailingEmptyParens,
      };
    }

    return {
      index: inp.index,
      text: raw,
      role: 'body',
      prefix: '',
      detectedStyle: 'بدون ترقيم',
      body: raw,
      hasWordAutoList,
      ...autoListMeta,
      insideTable,
      indentTwips,
      hasTrailingEmptyParens,
    };
  });

  // Pass 2: Contextual promotion of genuine MCQ choice clusters (e.g. consecutive `(أ) (ب) (ج) (د)`
  // or broken `(أ)(ب)(أ)(ب)` / `(أ)(ب)(ج) ٤)` right under a question stem!)
  const isPromptLikeSubsection = (item: ScannedParagraphItem): boolean => {
    const b = item.body;
    if (!b) return false;
    // Detect trailing colons even when placed inside closing quotes/parens (e.g. `معنى (بطحاء مكة:)`)
    if (/:\s*[)\]}«»"']?\s*$/.test(b) || b.endsWith('؟')) return true;
    if (
      /^(?:قال|يقول|كتب|ورد|اقرأ|أجب|علّ?ل|اذكر|قارن|أكمل|اختر|تَ?خَ?يَّ?ر|تخير|ضع|بَيّ?ن|استخرج|أعرب|إعراب|هات|اشرح|وضّ?ح|معنى|مرادف|مضاد|جمع|مفرد|المراد|المقصود|قائل|في\s+قول|الغرض|علاقة|نوع\s+(?:الأسلوب|الصورة|المحسن|التشبيه|الاستعارة|الخبر|الإنشاء)|البيت\s+التالي|الصورة\s+البيانية|المحسن\s+البديعي|ما\s+|بم\s+|لماذا|متى|أين|كيف|هل\s+|من\s+(?:قصيدة|مقال|خطبة|مسرحية|نص|قائل))/.test(
        b
      )
    ) {
      return true;
    }
    if (b.length > 95) return true;
    return false;
  };

  let i = 0;
  while (i < prelim.length) {
    const item = prelim[i];
    // Handle circled/pre-tagged mcq_choice clusters (`① ② ③`) followed by a broken numeric/letter 4th option (`٤)`, `د)`)
    if (item.role === 'mcq_choice' && item.numericValue === 1) {
      const cluster: number[] = [i];
      let j = i + 1;
      while (j < prelim.length && cluster.length < 5) {
        const next = prelim[j];
        if (!next.text) {
          j++;
          continue;
        }
        if (cluster.length >= 4 && next.numericValue !== 5) break;
        if (next.role === 'mcq_choice') {
          if (cluster.length >= 2 && next.numericValue === 1) break;
          cluster.push(j);
          j++;
          continue;
        }
        const expectedPos = cluster.length + 1;
        const isBrokenTrailingChoice =
          cluster.length >= 2 &&
          (next.role === 'numbered_item' || (next.role === 'subsection' && !ORDINAL_SUB_RE.test(next.text))) &&
          next.numericValue === expectedPos &&
          !isPromptLikeSubsection(next) &&
          next.body.length < 95 &&
          !/:\s*[)\]}«»"']?\s*$/.test(next.body) &&
          !next.body.endsWith('؟');
        if (isBrokenTrailingChoice) {
          next.role = 'mcq_choice';
          cluster.push(j);
          j++;
        } else {
          break;
        }
      }
      i = j;
      continue;
    }

    if (
      item.role === 'subsection' &&
      !isPromptLikeSubsection(item) &&
      item.numericValue === 1 &&
      !ORDINAL_SUB_RE.test(item.text)
    ) {
      // Gather contiguous short choice-like items (up to 5 items; allow broken numeric 4th like `٤)`)
      const cluster: number[] = [i];
      let j = i + 1;
      while (j < prelim.length && cluster.length < 5) {
        const next = prelim[j];
        if (!next.text) {
          j++;
          continue;
        }
        // Once we already have 4 choices ((أ)(ب)(ج)(د)), only allow a genuine 5th choice (هـ = 5),
        // never swallow a new subsection (ب) or a brand-new (أ) choice cluster!
        if (cluster.length >= 4 && next.numericValue !== 5) {
          break;
        }
        const isLetterOption =
          next.role === 'subsection' &&
          !isPromptLikeSubsection(next) &&
          !ORDINAL_SUB_RE.test(next.text) &&
          (next.numericValue || 0) <= 5;
        const isBrokenFourthNumberOption =
          cluster.length === 3 &&
          next.role === 'numbered_item' &&
          next.numericValue === 4 &&
          next.body.length < 95 &&
          !/:\s*[)\]}«»"']?\s*$/.test(next.body) &&
          !next.body.endsWith('؟');

        if (isLetterOption || isBrokenFourthNumberOption) {
          cluster.push(j);
          j++;
        } else {
          break;
        }
      }

      if (cluster.length >= 2 && cluster.length <= 5) {
        // Verify previous non-empty line is a question stem / prompt (not a True/False instruction)
        let prevIdx = i - 1;
        while (prevIdx >= 0 && !prelim[prevIdx].text) prevIdx--;
        const prev = prevIdx >= 0 ? prelim[prevIdx] : null;
        const prevIsTrueFalse = prev ? TRUE_FALSE_PROMPT_RE.test(prev.text) : false;
        const avgBodyLen =
          cluster.reduce((sum, idx) => sum + prelim[idx].body.length, 0) / cluster.length;

        if (!prevIsTrueFalse && avgBodyLen <= 75) {
          for (const idx of cluster) {
            prelim[idx].role = 'mcq_choice';
          }
          i = j;
          continue;
        }
      }
    }
    i++;
  }

  return prelim;
}

/**
 * Runs a deep diagnostic scan across all classified paragraphs, building:
 * 1) Level-by-level inventory with counts & detected styles
 * 2) Complete anomaly list with real live excerpts & clear Arabic fix recommendations
 * 3) Auto-tailored recommended CustomNumberingBlueprint
 */
export function scanDocumentNumbering(inputs: RawParagraphInput[]): DocumentNumberingScanReport {
  const items = classifyDocumentParagraphs(inputs);

  // 1. Build Level Inventory
  const roleGroups: Record<
    LevelInventoryEntry['role'],
    { labelArabic: string; styleCounts: Map<string, number>; samples: string[]; count: number }
  > = {
    exam_header: { labelArabic: 'عناوين الامتحانات والنماذج', styleCounts: new Map(), samples: [], count: 0 },
    main_question: { labelArabic: 'الأسئلة الرئيسية', styleCounts: new Map(), samples: [], count: 0 },
    subsection: { labelArabic: 'الفروع الفرعية (أ، ب، ج...)', styleCounts: new Map(), samples: [], count: 0 },
    numbered_item: { labelArabic: 'الأسئلة والبنود الرقمية', styleCounts: new Map(), samples: [], count: 0 },
    mcq_choice: { labelArabic: 'اختيارات الاختيار من متعدد', styleCounts: new Map(), samples: [], count: 0 },
    bullet: { labelArabic: 'القوائم النقطية', styleCounts: new Map(), samples: [], count: 0 },
    word_auto_list: { labelArabic: 'قوائم الترقيم التلقائي في Word', styleCounts: new Map(), samples: [], count: 0 },
  };

  for (const item of items) {
    if (item.hasWordAutoList) {
      roleGroups.word_auto_list.count++;
      roleGroups.word_auto_list.styleCounts.set(
        'ترقيم Word التلقائي',
        (roleGroups.word_auto_list.styleCounts.get('ترقيم Word التلقائي') || 0) + 1
      );
      if (roleGroups.word_auto_list.samples.length < 3 && item.text) {
        roleGroups.word_auto_list.samples.push(item.text.slice(0, 80));
      }
    }
    if (
      item.role === 'exam_header' ||
      item.role === 'main_question' ||
      item.role === 'subsection' ||
      item.role === 'numbered_item' ||
      item.role === 'mcq_choice' ||
      item.role === 'bullet'
    ) {
      const grp = roleGroups[item.role];
      grp.count++;
      grp.styleCounts.set(item.detectedStyle, (grp.styleCounts.get(item.detectedStyle) || 0) + 1);
      if (grp.samples.length < 3 && item.text) {
        grp.samples.push(item.text.slice(0, 85));
      }
    }
  }

  const levelInventory: LevelInventoryEntry[] = (
    Object.keys(roleGroups) as Array<LevelInventoryEntry['role']>
  )
    .filter((k) => roleGroups[k].count > 0)
    .map((role) => ({
      role,
      labelArabic: roleGroups[role].labelArabic,
      count: roleGroups[role].count,
      detectedStyles: Array.from(roleGroups[role].styleCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([style, count]) => ({ style, count })),
      samples: roleGroups[role].samples,
    }));

  // 2. Detect All 8 Real-World Numbering Anomalies
  const anomalies: NumberingAnomalyReport[] = [];

  // A. Floating orphan `س١٤:` lines
  const orphanItems = items.filter((it) => it.role === 'floating_orphan_q');
  if (orphanItems.length > 0) {
    anomalies.push({
      code: 'floating_orphan_q',
      severity: 'high',
      titleArabic: 'عناوين أسئلة منفردة فارغة بدون نص (مثل «س١٤:»)',
      descriptionArabic:
        'توجد أسطر تحتوي فقط على رقم سؤال عائم فوق عبارة «تخيّر الإجابة الصحيحة» دون متن، مما يشوه التسلسل الطباعي.',
      howToFixArabic: 'حذف هذه الأسطر العائمة تلقائياً مع الحفاظ الكامل على الأسئلة الفعلية تحتها.',
      count: orphanItems.length,
      examples: orphanItems.slice(0, 10).map((it) => ({
        paragraphIndex: it.index,
        excerpt: it.text,
        suggestedFix: 'حذف السطر العائم',
      })),
    });
  }

  // B. Double prefixes (`س٢٥: ١-`, `١- ١-`, `(أ) ①`, `• ١-`, etc.)
  const doublePrefixItems = items
    .map((it) => ({ it, dbl: detectDoublePrefix(it.text) }))
    .filter((entry): entry is { it: ScannedParagraphItem; dbl: DetectedDoublePrefix } => entry.dbl !== null);
  if (doublePrefixItems.length > 0) {
    anomalies.push({
      code: 'double_prefix',
      severity: 'high',
      titleArabic: 'ترقيم مزدوج متداخل في بداية السطر (مثل «س٢٥: ١-» أو «١- ١-» أو «(أ) ①»)',
      descriptionArabic:
        'ظهور ترقيمين متتاليين في بداية نفس السطر نتيجة دمج ترقيم قديم مع ترقيم جديد.',
      howToFixArabic: 'الاحتفاظ بترقيم واحد منضبط وإزالة الترقيم الثانوي المكرر مع بقاء النص سليماً.',
      count: doublePrefixItems.length,
      examples: doublePrefixItems.slice(0, 10).map(({ it, dbl }) => ({
        paragraphIndex: it.index,
        excerpt: it.text.slice(0, 90),
        suggestedFix: `${dbl.keepPrefix} ${dbl.body}`.slice(0, 90),
      })),
    });
  }

  // C. Broken MCQ choice sequences (`(أ)(ب)(أ)(ب)` or `(أ)(ب)(ج) ٤)`)
  const brokenChoiceExamples: NumberingAnomalyReport['examples'] = [];
  let brokenChoiceClusterCount = 0;
  let nestedLetterCollisionCount = 0;
  const nestedCollisionExamples: NumberingAnomalyReport['examples'] = [];

  let activeSubSectionIsArabicLetter = false;
  let idx = 0;
  while (idx < items.length) {
    const it = items[idx];
    if (it.role === 'exam_header' || it.role === 'main_question') {
      activeSubSectionIsArabicLetter = false;
    } else if (it.role === 'subsection') {
      activeSubSectionIsArabicLetter = /[أبجدهوزحط]/.test(it.prefix);
    }

    if (it.role === 'mcq_choice') {
      const cluster: ScannedParagraphItem[] = [];
      while (idx < items.length && items[idx].role === 'mcq_choice') {
        if (cluster.length >= 4 && items[idx].numericValue === 1) break;
        cluster.push(items[idx]);
        idx++;
      }

      // Check nested `(أ)` choice right under `(أ)` sub-section
      if (
        activeSubSectionIsArabicLetter &&
        cluster.some((c) => /[أبجد]/.test(c.prefix))
      ) {
        nestedLetterCollisionCount++;
        if (nestedCollisionExamples.length < 8) {
          nestedCollisionExamples.push({
            paragraphIndex: cluster[0].index,
            excerpt: cluster.map((c) => c.prefix).join(' ، ') + ` — ${cluster[0].body.slice(0, 45)}`,
            suggestedFix: 'تحويل الاختيارات إلى أرقام دائرية ① ② ③ ④ لمنع تكرار (أ) داخل (أ)',
          });
        }
      }

      // Check sequence integrity (expected 1, 2, 3, 4 with consistent style)
      let isBroken = false;
      const styleCounts = new Map<string, number>();
      for (const c of cluster) {
        styleCounts.set(c.detectedStyle, (styleCounts.get(c.detectedStyle) || 0) + 1);
      }
      if (styleCounts.size > 1) isBroken = true;
      for (let k = 0; k < cluster.length; k++) {
        if (cluster[k].numericValue !== k + 1) {
          isBroken = true;
          break;
        }
      }
      if (isBroken) {
        brokenChoiceClusterCount++;
        if (brokenChoiceExamples.length < 10) {
          const dominantDetected =
            Array.from(styleCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '(أ) (ب) (ج)';
          const dominantChoiceStyle = detectedStyleToChoiceStyle(dominantDetected);
          brokenChoiceExamples.push({
            paragraphIndex: cluster[0].index,
            excerpt: cluster.map((c) => `${c.prefix} ${c.body.slice(0, 18)}`).join(' | '),
            suggestedFix: cluster
              .map((c, k) => `${formatChoicePrefix(dominantChoiceStyle, k + 1)} ${c.body.slice(0, 18)}`)
              .join(' | '),
          });
        }
      }
      continue;
    }
    idx++;
  }

  if (brokenChoiceClusterCount > 0) {
    anomalies.push({
      code: 'broken_choice_sequence',
      severity: 'high',
      titleArabic: 'اختيارات مكسورة التسلسل (مثل «(أ)(ب)(أ)(ب)» أو «٤)» بدل «(د)»)',
      descriptionArabic:
        'توجد مجموعات اختيار من متعدد اختلّ تسلسل أحرفها أو انقلب أحد اختياراتها إلى رقم.',
      howToFixArabic: 'إعادة تسلسل كل مجموعة اختيارات تلقائياً بالترتيب الصحيح (أ، ب، ج، د) أو (①، ②، ③، ④).',
      count: brokenChoiceClusterCount,
      examples: brokenChoiceExamples,
    });
  }

  // D. Duplicate or regressing consecutive item numbers (`٤-` then `٤-`, `٢-` then `٢-` then `٢-`, `١)` then `١)`)
  const duplicateNumberExamples: NumberingAnomalyReport['examples'] = [];
  let dupNumCount = 0;
  let prevNumValueScan: number | null = null;
  let prevNumStyleScan: string | null = null;
  for (const it of items) {
    if (
      it.role === 'exam_header' ||
      it.role === 'main_question' ||
      it.role === 'subsection' ||
      TRUE_FALSE_PROMPT_RE.test(it.text) ||
      MCQ_STEM_TRIGGER_RE.test(it.text)
    ) {
      prevNumValueScan = null;
      prevNumStyleScan = null;
      continue;
    }
    if (it.role === 'numbered_item' && typeof it.numericValue === 'number') {
      // `1` after `2+` is a legitimate new list starting from 1; `1` after `1` or `2` after `3` is a duplicate/regression
      const isDuplicateOrRegression =
        prevNumValueScan !== null &&
        prevNumStyleScan === it.detectedStyle &&
        (it.numericValue === prevNumValueScan ||
          (it.numericValue > 1 && it.numericValue < prevNumValueScan));
      if (isDuplicateOrRegression) {
        const expectedNext = prevNumValueScan! + 1;
        dupNumCount++;
        if (duplicateNumberExamples.length < 10) {
          duplicateNumberExamples.push({
            paragraphIndex: it.index,
            excerpt: it.text.slice(0, 90),
            suggestedFix: `تصحيح الرقم المتكرر إلى ${toArabicIndicNumber(expectedNext)}`,
          });
        }
        prevNumValueScan = expectedNext;
      } else {
        prevNumValueScan = it.numericValue;
        prevNumStyleScan = it.detectedStyle;
      }
    }
  }

  if (dupNumCount > 0) {
    anomalies.push({
      code: 'duplicate_item_number',
      severity: 'medium',
      titleArabic: 'تكرار نفس رقم البند في فقرتين متتاليتين (مثل «٤-» ثم «٤-»)',
      descriptionArabic:
        'رُصدت بنود متتالية تحمل نفس الرقم دون تصاعد متسلسل داخل نفس السؤال.',
      howToFixArabic: 'إعادة تسلسل البنود الرقمية تلقائياً داخل كل فرع أو سؤال رئيسي.',
      count: dupNumCount,
      examples: duplicateNumberExamples,
    });
  }

  // E. Mixed numbered item styles (`س١:` + `١-` + `١)` in the same file)
  const itemStyles =
    levelInventory.find((entry) => entry.role === 'numbered_item')?.detectedStyles || [];
  if (itemStyles.length >= 2) {
    anomalies.push({
      code: 'mixed_item_styles',
      severity: 'medium',
      titleArabic: `اختلاط ${itemStyles.length} أنماط مختلفة لترقيم الأسئلة والبنود`,
      descriptionArabic: `يجمع الملف بين أنماط متعددة (${itemStyles.map((s) => `${s.style} (${s.count})`).join(' ، ')}).`,
      howToFixArabic: 'يمكنك من قسم «قواعد الترقيم المخصصة» توحيد جميع البنود على نمط واحد تختاره بحرية.',
      count: itemStyles.length,
      examples: itemStyles.slice(0, 4).map((s, i) => ({
        paragraphIndex: i,
        excerpt: `النمط «${s.style}» تكرر ${s.count} مرة`,
      })),
    });
  }

  // F. Nested letter collision (`(أ)` choice directly under `(أ)` sub-section)
  if (nestedLetterCollisionCount > 0) {
    anomalies.push({
      code: 'nested_letter_collision',
      severity: 'low',
      titleArabic: 'تداخل حروف الاختيارات مع حروف الفروع («(أ)» داخل «(أ)»)',
      descriptionArabic:
        'تُستخدم الحروف (أ، ب، ج، د) لكلٍّ من رؤوس الفروع واختيارات الأسئلة داخلها، مما يربك القارئ.',
      howToFixArabic: 'يُوصى بتخصيص مستوى الاختيارات إلى أرقام دائرية ① ② ③ ④ أو إبقاء الفروع بأحرف والاختيارات بأرقام.',
      count: nestedLetterCollisionCount,
      examples: nestedCollisionExamples,
    });
  }

  // G. Stray True/False `( )` leaking onto MCQ choices or non-T/F headers
  const strayParenExamples: NumberingAnomalyReport['examples'] = [];
  let strayParenCount = 0;
  let inTrueFalseSection = false;
  for (const it of items) {
    if (TRUE_FALSE_PROMPT_RE.test(it.text)) {
      inTrueFalseSection = true;
      continue;
    }
    if (
      it.role === 'exam_header' ||
      it.role === 'main_question' ||
      MCQ_STEM_TRIGGER_RE.test(it.text) ||
      NON_TF_STEM_TRIGGER_RE.test(it.text)
    ) {
      inTrueFalseSection = false;
    }

    if (
      it.hasTrailingEmptyParens &&
      (it.role === 'mcq_choice' ||
        MCQ_STEM_TRIGGER_RE.test(it.text) ||
        NON_TF_STEM_TRIGGER_RE.test(it.text) ||
        !inTrueFalseSection)
    ) {
      strayParenCount++;
      if (strayParenExamples.length < 10) {
        strayParenExamples.push({
          paragraphIndex: it.index,
          excerpt: it.text.slice(0, 90),
          suggestedFix: it.text.replace(TRAILING_EMPTY_PARENS_RE, '').trim().slice(0, 90),
        });
      }
    }
  }

  if (strayParenCount > 0) {
    anomalies.push({
      code: 'stray_tf_parens',
      severity: 'medium',
      titleArabic: 'أقواس صح وخطأ فارغة «( )» متسربة لفقرات غير صح وخطأ',
      descriptionArabic:
        'ظهرت أقواس ( ) في نهاية اختيارات أو أسئلة مقالية/علل خارج فقرة الصح والخطأ.',
      howToFixArabic: 'حذف الأقواس الفارغة الزائدة مع الإبقاء التام على أقواس أسئلة «صح وخطأ» الفعلية.',
      count: strayParenCount,
      examples: strayParenExamples,
    });
  }

  // H. Native Word `<w:numPr>` auto-numbering lists
  if (roleGroups.word_auto_list.count > 0) {
    anomalies.push({
      code: 'word_auto_lists',
      severity: 'low',
      titleArabic: 'قوائم ترقيم تلقائي ديناميكية داخل ملف Word',
      descriptionArabic:
        'تحتوي بعض الفقرات على ترقيم Word التلقائي (<w:numPr>) الذي قد يعيد الترقيم عشوائياً عند النسخ واللصق.',
      howToFixArabic: 'تثبيت الترقيم كنص ثابت صريح وإزالة ارتباط القوائم التلقائية لمنع تغيره مستقبلاً.',
      count: roleGroups.word_auto_list.count,
      examples: items
        .filter((it) => it.hasWordAutoList)
        .slice(0, 6)
        .map((it) => ({
          paragraphIndex: it.index,
          excerpt: it.text.slice(0, 85),
          suggestedFix: 'تحرير من الترقيم التلقائي وتثبيته نصياً',
        })),
    });
  }

  // Compute health score (100 = pristine)
  let penalty = 0;
  for (const a of anomalies) {
    if (a.severity === 'high') penalty += Math.min(25, 8 + a.count * 2);
    else if (a.severity === 'medium') penalty += Math.min(18, 5 + a.count);
    else penalty += Math.min(8, 2 + Math.ceil(a.count / 3));
  }
  const healthScore = Math.max(15, Math.min(100, 100 - penalty));

  // Build smart recommended blueprint tailored to this specific file
  const recommendedBlueprint = createPresetBlueprint('fix_anomalies_only');
  recommendedBlueprint.presetId = 'smart_recommended';
  recommendedBlueprint.hygiene.removeFloatingOrphanQuestions = orphanItems.length > 0;
  recommendedBlueprint.hygiene.fixDoublePrefixes = doublePrefixItems.length > 0;
  recommendedBlueprint.hygiene.repairBrokenChoiceSequences = brokenChoiceClusterCount > 0;
  recommendedBlueprint.hygiene.resequenceDuplicateItemNumbers = dupNumCount > 0;
  recommendedBlueprint.hygiene.stripStrayTrueFalseParens = strayParenCount > 0;
  recommendedBlueprint.hygiene.stripWordAutoLists = roleGroups.word_auto_list.count > 0;
  if (nestedLetterCollisionCount >= 3) {
    recommendedBlueprint.levels.choices = { style: 'circled', resequence: true };
  }

  const summaryArabic =
    anomalies.length === 0
      ? 'بنية الترقيم في هذا المستند منضبطة وسليمة تماماً؛ يمكنك تخصيص أي مستوى بحرية أو تنزيله مباشرة.'
      : `تم فحص ${items.length} فقرة ورصد ${anomalies.length} ملاحظات ترقيم وتنسيق قابلة للإصلاح الفوري بضغطة زر أو بالتخصيص الدقيق لكل مستوى.`;

  return {
    totalParagraphs: items.length,
    classifiedParagraphs: items.filter((it) => it.role !== 'body').length,
    levelInventory,
    anomalies,
    recommendedBlueprint,
    healthScore,
    summaryArabic,
  };
}

interface ComputedParagraphPlan {
  paragraphIndex: number;
  action: 'keep' | 'remove' | 'rewrite';
  beforeText: string;
  afterText: string;
  replacePrefixLen: number;
  newPrefixInsert: string;
  stripTrailingParens: boolean;
  stripAutoList: boolean;
  changeKind: DocxNumberingChange['kind'];
}

function computeBlueprintPlans(
  items: ScannedParagraphItem[],
  blueprint: CustomNumberingBlueprint
): ComputedParagraphPlan[] {
  const excludedSet = new Set(blueprint.excludedParagraphIndices || []);
  const overrides = (blueprint.customOverrides || []).filter(
    (r) => r.enabled && r.matchPrefix.trim().length > 0
  );

  // Pre-compute each contiguous `mcq_choice` cluster's dominant style & 1-based position
  // so repairing broken choices (`① ② ③ ٤)`) uses the cluster's dominant style (`④`), not `(د)`!
  const choiceClusterMeta = new Map<
    number,
    { pos: number; dominantStyle: ChoiceStyle; clusterIsBroken: boolean }
  >();
  {
    let ci = 0;
    while (ci < items.length) {
      if (items[ci].role !== 'mcq_choice') {
        ci++;
        continue;
      }
      const cluster: ScannedParagraphItem[] = [];
      while (ci < items.length && items[ci].role === 'mcq_choice') {
        if (cluster.length >= 4 && items[ci].numericValue === 1) break;
        cluster.push(items[ci]);
        ci++;
      }
      const styleCounts = new Map<string, number>();
      let broken = false;
      for (let k = 0; k < cluster.length; k++) {
        const c = cluster[k];
        styleCounts.set(c.detectedStyle, (styleCounts.get(c.detectedStyle) || 0) + 1);
        if (c.numericValue !== k + 1) broken = true;
      }
      if (styleCounts.size > 1) broken = true;
      const dominantDetected =
        Array.from(styleCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '(أ) (ب) (ج)';
      const dominantStyle = detectedStyleToChoiceStyle(dominantDetected);
      for (let k = 0; k < cluster.length; k++) {
        choiceClusterMeta.set(cluster[k].index, {
          pos: k + 1,
          dominantStyle,
          clusterIsBroken: broken,
        });
      }
    }
  }

  let examCounter = Math.max(1, blueprint.levels.examHeaders.startFrom || 1) - 1;
  let mainQCounter = Math.max(1, blueprint.levels.mainQuestions.startFrom || 1) - 1;
  let subCounter = 0;
  let itemCounter = Math.max(1, blueprint.levels.numberedItems.startFrom || 1) - 1;
  let inTrueFalseSection = false;
  let prevNumValue: number | null = null;
  let prevNumStyle: string | null = null;
  const autoListCounters = new Map<string, number>();

  const plans: ComputedParagraphPlan[] = [];

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (excludedSet.has(it.index)) continue;
    if (it.insideTable && !blueprint.hygiene.includeTables) continue;
    if (it.role === 'quran' && blueprint.hygiene.preserveQuranVerses) continue;
    if (!it.text) continue;

    // Track True/False section boundaries accurately (and reset numbered-item duplicate tracking on new prompt headers)
    if (TRUE_FALSE_PROMPT_RE.test(it.text)) {
      inTrueFalseSection = true;
      prevNumValue = null;
      prevNumStyle = null;
    } else if (
      it.role === 'exam_header' ||
      it.role === 'main_question' ||
      MCQ_STEM_TRIGGER_RE.test(it.text) ||
      NON_TF_STEM_TRIGGER_RE.test(it.text)
    ) {
      inTrueFalseSection = false;
      if (MCQ_STEM_TRIGGER_RE.test(it.text)) {
        prevNumValue = null;
        prevNumStyle = null;
      }
    }

    // 1. Floating orphan question labels (`س١٤:`)
    if (it.role === 'floating_orphan_q' && blueprint.hygiene.removeFloatingOrphanQuestions) {
      plans.push({
        paragraphIndex: it.index,
        action: 'remove',
        beforeText: it.text,
        afterText: '',
        replacePrefixLen: it.text.length,
        newPrefixInsert: '',
        stripTrailingParens: false,
        stripAutoList: it.hasWordAutoList && blueprint.hygiene.stripWordAutoLists,
        changeKind: 'removed_orphan',
      });
      continue;
    }

    // 2. Check user Custom Literal Prefix Overrides FIRST (gives user absolute manual priority!)
    let customOverrideApplied = false;
    for (const rule of overrides) {
      const mPfx = rule.matchPrefix.trim();
      if (it.text.startsWith(mPfx)) {
        const afterMatch = it.text.slice(mPfx.length);
        const wsLen = afterMatch.match(/^[ \t\u00A0]*/)?.[0].length || 0;
        const consumeLen = mPfx.length + wsLen;
        const rep = rule.replaceWith.trim();
        const insertStr = rep ? `${rep} ` : '';
        const afterText = `${insertStr}${it.text.slice(consumeLen)}`.trim();
        if (afterText !== it.text) {
          plans.push({
            paragraphIndex: it.index,
            action: afterText ? 'rewrite' : 'remove',
            beforeText: it.text,
            afterText,
            replacePrefixLen: consumeLen,
            newPrefixInsert: insertStr,
            stripTrailingParens: false,
            stripAutoList: it.hasWordAutoList && blueprint.hygiene.stripWordAutoLists,
            changeKind: 'restyled',
          });
          customOverrideApplied = true;
          break;
        }
      }
    }
    if (customOverrideApplied) continue;

    // 3. Stray True/False trailing `( )` detection
    const shouldStripStrayParens =
      blueprint.hygiene.stripStrayTrueFalseParens &&
      it.hasTrailingEmptyParens &&
      (it.role === 'mcq_choice' ||
        MCQ_STEM_TRIGGER_RE.test(it.text) ||
        NON_TF_STEM_TRIGGER_RE.test(it.text) ||
        !inTrueFalseSection);

    const stripAutoList = it.hasWordAutoList && blueprint.hygiene.stripWordAutoLists;

    // 4. Role-specific counter management & prefix transformation
    const parsedLead = extractLeadingPrefix(it.text);
    let replacePrefixLen = 0;
    let targetPrefix: string | null = null; // null = keep existing prefix

    if (it.role === 'exam_header') {
      examCounter++;
      autoListCounters.clear();
      if (blueprint.levels.mainQuestions.resetPerExam !== false) {
        mainQCounter = Math.max(1, blueprint.levels.mainQuestions.startFrom || 1) - 1;
      }
      if (blueprint.levels.subSections.resetScope !== 'document') subCounter = 0;
      if (blueprint.levels.numberedItems.resetScope !== 'document') {
        itemCounter = Math.max(1, blueprint.levels.numberedItems.startFrom || 1) - 1;
      }
      prevNumValue = null;
      prevNumStyle = null;

      const cfg = blueprint.levels.examHeaders;
      const dblExamInfo = detectDoublePrefix(it.text);
      if (cfg.style !== 'keep') {
        const leadChain = extractAllLeadingPrefixes(it.text);
        if (leadChain.prefixes.length > 0 && leadChain.body.trim().length > 0) {
          replacePrefixLen = leadChain.rawConsumeLength;
        } else {
          const m = it.text.match(/^([٠-٩\d]{1,3}\s*[-–—.):\/]|\([٠-٩\d]{1,3}\)|[-–—][٠-٩\d]{1,3})([ \t\u00A0]+)/);
          replacePrefixLen = m ? m[0].length : 0;
        }
        const val = cfg.resequence ? examCounter : it.numericValue || examCounter;
        targetPrefix = formatExamHeaderPrefix(cfg.style, val, cfg.customTemplate);
      } else if (dblExamInfo && blueprint.hygiene.fixDoublePrefixes) {
        replacePrefixLen = dblExamInfo.consumeLen;
        targetPrefix = dblExamInfo.keepPrefix;
      }
    } else if (it.role === 'main_question') {
      mainQCounter++;
      autoListCounters.clear();
      if (
        blueprint.levels.subSections.resetScope === 'per_main_question' ||
        !blueprint.levels.subSections.resetScope
      ) {
        subCounter = 0;
      }
      if (
        blueprint.levels.numberedItems.resetScope === 'per_main_question' ||
        blueprint.levels.numberedItems.resetScope === 'per_subsection'
      ) {
        itemCounter = Math.max(1, blueprint.levels.numberedItems.startFrom || 1) - 1;
      }
      prevNumValue = null;
      prevNumStyle = null;

      const cfg = blueprint.levels.mainQuestions;
      if (cfg.style !== 'keep') {
        const m = it.text.match(MAIN_QUESTION_HEADER_RE);
        if (m) {
          replacePrefixLen = m[1].length + m[2].length;
          const val = cfg.resequence ? mainQCounter : it.numericValue || mainQCounter;
          targetPrefix = formatMainQuestionPrefix(cfg.style, val, cfg.customTemplate);
        }
      }
    } else if (it.role === 'subsection') {
      subCounter++;
      if (blueprint.levels.numberedItems.resetScope === 'per_subsection') {
        itemCounter = Math.max(1, blueprint.levels.numberedItems.startFrom || 1) - 1;
      }
      prevNumValue = null;
      prevNumStyle = null;

      const cfg = blueprint.levels.subSections;
      if (cfg.style !== 'keep') {
        const m = it.text.match(LETTER_SUB_OR_CHOICE_RE) || it.text.match(ORDINAL_SUB_RE);
        if (m) {
          replacePrefixLen = m[1].length + m[2].length;
          const val = cfg.resequence ? subCounter : it.numericValue || subCounter;
          targetPrefix = formatSubSectionPrefix(cfg.style, val, cfg.customTemplate);
        }
      }
    } else if (it.role === 'mcq_choice') {
      const meta = choiceClusterMeta.get(it.index);
      const choicePos = meta?.pos || 1;
      const cfg = blueprint.levels.choices;
      const dblInfo = detectDoublePrefix(it.text);
      const m =
        !dblInfo &&
        (it.text.match(CIRCLED_PREFIX_RE) ||
          it.text.match(LETTER_SUB_OR_CHOICE_RE) ||
          it.text.match(STANDARD_NUM_PREFIX_RE) ||
          it.text.match(REVERSED_DASH_NUM_RE));

      if (dblInfo || m) {
        replacePrefixLen = dblInfo ? dblInfo.consumeLen : m![1].length + m![2].length;
        if (cfg.style !== 'keep') {
          const val = cfg.resequence !== false ? choicePos : it.numericValue || choicePos;
          targetPrefix = formatChoicePrefix(cfg.style, val, cfg.customTemplate);
        } else if (dblInfo && blueprint.hygiene.fixDoublePrefixes) {
          targetPrefix = dblInfo.keepPrefix;
        } else if (blueprint.hygiene.repairBrokenChoiceSequences && meta?.clusterIsBroken) {
          // Repair mismatched numbering inside the choice cluster using the cluster's DOMINANT style
          const expectedPrefix = formatChoicePrefix(meta.dominantStyle, choicePos);
          if (it.prefix !== expectedPrefix) {
            targetPrefix = expectedPrefix;
          }
        }
      }
    } else if (it.role === 'numbered_item') {
      itemCounter++;
      const cfg = blueprint.levels.numberedItems;
      const dblInfo = detectDoublePrefix(it.text);
      const stdMatch =
        !dblInfo &&
        (it.text.match(SEEN_QUESTION_RE) ||
          it.text.match(SEEN_REVERSED_RE) ||
          it.text.match(STANDARD_NUM_PREFIX_RE) ||
          it.text.match(REVERSED_DASH_NUM_RE));

      if (dblInfo || stdMatch) {
        replacePrefixLen = dblInfo
          ? dblInfo.consumeLen
          : stdMatch![1].length + stdMatch![2].length;

        if (cfg.style !== 'keep') {
          const val = cfg.resequence ? itemCounter : it.numericValue || itemCounter;
          targetPrefix = formatItemPrefix(cfg.style, val, cfg.customTemplate);
        } else if (dblInfo && blueprint.hygiene.fixDoublePrefixes) {
          // Strip secondary duplicate prefix (keep single primary prefix)
          targetPrefix = dblInfo.keepPrefix;
        } else if (
          blueprint.hygiene.resequenceDuplicateItemNumbers &&
          prevNumValue !== null &&
          typeof it.numericValue === 'number' &&
          it.detectedStyle === prevNumStyle &&
          (it.numericValue === prevNumValue ||
            (it.numericValue > 1 && it.numericValue < prevNumValue))
        ) {
          const nextVal = prevNumValue + 1;
          const inferredStyle: ItemNumberStyle =
            it.detectedStyle === 'س١:'
              ? 'seen_arabic'
              : it.detectedStyle === '(١) (٢)'
              ? 'arabic_paren'
              : it.detectedStyle === '١) ٢)'
              ? 'arabic_close_paren'
              : it.detectedStyle === '1- / 1.'
              ? 'western_dash'
              : 'arabic_dash';
          targetPrefix = formatItemPrefix(inferredStyle, nextVal);
          prevNumValue = nextVal;
        }
      }

      if (targetPrefix === null && typeof it.numericValue === 'number') {
        prevNumValue = it.numericValue;
        prevNumStyle = it.detectedStyle;
      }
    } else if (it.role === 'bullet') {
      const m = it.text.match(BULLET_PREFIX_RE);
      if (m && blueprint.levels.bullets.action !== 'keep') {
        replacePrefixLen = m[1].length + m[2].length;
        targetPrefix = blueprint.levels.bullets.action === 'strip' ? '' : '•';
      }
    } else if (
      stripAutoList &&
      !it.prefix &&
      extractAllLeadingPrefixes(it.text).prefixes.length === 0
    ) {
      // Pure native Word auto-list (<w:numPr> or numbered style) with NO literal text prefix:
      // materialize its static prefix (respecting word/numbering.xml format & blueprint rules)
      // instead of silently erasing the list numbering!
      const listKey = it.autoListKey || 'default:0';
      const numDef = it.autoListDef;
      const baseStart = numDef ? Math.max(1, numDef.start) : 1;
      const nextAutoVal = autoListCounters.has(listKey)
        ? autoListCounters.get(listKey)! + 1
        : baseStart;
      autoListCounters.set(listKey, nextAutoVal);

      if (numDef?.format === 'bullet') {
        if (
          blueprint.levels.bullets.action !== 'strip' &&
          blueprint.levels.numberedItems.style !== 'strip'
        ) {
          targetPrefix = '•';
        }
      } else if (blueprint.levels.numberedItems.style === 'strip') {
        // Explicit strip_all mode: remove auto-list without inserting a literal prefix
        targetPrefix = null;
      } else if (blueprint.levels.numberedItems.style !== 'keep') {
        itemCounter++;
        const val = blueprint.levels.numberedItems.resequence ? itemCounter : nextAutoVal;
        targetPrefix = formatItemPrefix(
          blueprint.levels.numberedItems.style,
          val,
          blueprint.levels.numberedItems.customTemplate
        );
      } else {
        targetPrefix = formatFlattenedAutoListPrefix(numDef, nextAutoVal).trim();
      }
    } else if (parsedLead && blueprint.levels.numberedItems.style === 'strip') {
      const fullChain = extractAllLeadingPrefixes(it.text);
      replacePrefixLen = fullChain.rawConsumeLength || parsedLead.rawConsumeLength;
      targetPrefix = '';
    }

    // Final anti-double-prefix safety guard: if we are writing a new prefix, ensure ALL stacked old prefixes are consumed
    if (targetPrefix !== null && replacePrefixLen > 0) {
      const leftover = extractAllLeadingPrefixes(it.text.slice(replacePrefixLen));
      if (leftover.prefixes.length > 0 && leftover.body.trim().length > 0) {
        const firstLeft = leftover.prefixes[0];
        if (firstLeft.category !== 'bracketed_question' && firstLeft.category !== 'question_label') {
          replacePrefixLen += leftover.rawConsumeLength;
        }
      }
    }

    const prefixChanged = targetPrefix !== null && targetPrefix !== it.prefix;
    if (!prefixChanged && !shouldStripStrayParens && !stripAutoList) {
      continue;
    }

    let nextText = it.text;
    const newPrefixInsert = prefixChanged ? (targetPrefix ? `${targetPrefix} ` : '') : '';
    if (prefixChanged) {
      nextText = `${newPrefixInsert}${nextText.slice(replacePrefixLen)}`.trim();
    }
    if (shouldStripStrayParens) {
      nextText = nextText.replace(TRAILING_EMPTY_PARENS_RE, '').trim();
    }

    if (!nextText) {
      plans.push({
        paragraphIndex: it.index,
        action: 'remove',
        beforeText: it.text,
        afterText: '',
        replacePrefixLen: it.text.length,
        newPrefixInsert: '',
        stripTrailingParens: shouldStripStrayParens,
        stripAutoList,
        changeKind: 'removed_orphan',
      });
      continue;
    }

    plans.push({
      paragraphIndex: it.index,
      action: 'rewrite',
      beforeText: it.text,
      afterText: nextText,
      replacePrefixLen: prefixChanged ? replacePrefixLen : 0,
      newPrefixInsert: prefixChanged ? newPrefixInsert : '',
      stripTrailingParens: shouldStripStrayParens,
      stripAutoList,
      changeKind:
        targetPrefix === ''
          ? 'stripped'
          : stripAutoList && !it.prefix && prefixChanged
          ? 'flattened_list'
          : 'restyled',
    });
  }

  return plans;
}

// --- OOXML Paragraph Scanner & Surgical Editor Helpers ---

function ensureSpacePreserve(openTag: string, txt: string): string {
  if (!txt || !/^\s|\s$/.test(txt) || /xml:space=/.test(openTag)) return openTag;
  return openTag.replace(/^<w:t/, '<w:t xml:space="preserve"');
}

/**
 * Maps a character offset in BiDi-stripped trimmed text back to the exact character offset
 * inside the raw `<w:p>` concatenated text (which may contain leading BiDi marks, NBSP, or `<w:tab/>`).
 */
function mapCleanOffsetToRawOffset(rawFullText: string, cleanLen: number): number {
  const leadingMatch = rawFullText.match(LEADING_BIDI_WS_RE);
  const start = leadingMatch ? leadingMatch[0].length : 0;
  if (cleanLen <= 0) return start;

  let seenClean = 0;
  let pos = start;
  while (pos < rawFullText.length && seenClean < cleanLen) {
    const ch = rawFullText[pos];
    if (!STRIP_BIDI_RE.test(ch)) {
      seenClean++;
    }
    STRIP_BIDI_RE.lastIndex = 0;
    pos++;
  }
  // Absorb any immediately trailing BiDi marks or tab separator right after the consumed prefix
  while (pos < rawFullText.length && (STRIP_BIDI_RE.test(rawFullText[pos]) || rawFullText[pos] === '\t')) {
    STRIP_BIDI_RE.lastIndex = 0;
    pos++;
  }
  STRIP_BIDI_RE.lastIndex = 0;
  return pos;
}

function surgicalReplacePrefixInXml(
  pXml: string,
  replaceLen: number,
  replacement: string
): string {
  const { spans, fullText } = parseParagraphTextSpans(pXml);
  if (spans.length === 0) return pXml;

  const effectiveEnd = mapCleanOffsetToRawOffset(fullText, replaceLen);
  return replaceParagraphLeadingText(pXml, spans, effectiveEnd, replacement);
}

function surgicalStripTrailingParensInXml(pXml: string): string {
  const { spans, fullText } = parseParagraphTextSpans(pXml);
  if (spans.length === 0) return pXml;
  const match = fullText.match(TRAILING_EMPTY_PARENS_RE);
  if (!match || match.index === undefined) return pXml;

  const cutStart = match.index;
  const edits: Array<{ span: (typeof spans)[number]; nextDecoded: string }> = [];
  for (const span of spans) {
    if (span.kind !== 'text') continue;
    if (span.textEnd <= cutStart) continue;
    if (span.textStart >= cutStart) {
      edits.push({ span, nextDecoded: '' });
    } else {
      edits.push({ span, nextDecoded: span.decoded.slice(0, cutStart - span.textStart) });
    }
  }

  let out = pXml;
  for (let i = edits.length - 1; i >= 0; i--) {
    const { span, nextDecoded } = edits[i];
    const openTag = ensureSpacePreserve(span.openTag, nextDecoded);
    out = out.slice(0, span.tagStart) + `${openTag}${encodeXmlEntities(nextDecoded)}</w:t>` + out.slice(span.tagEnd);
  }
  return out;
}

function iterateDocxParagraphs(
  docXml: string,
  callback: (pXml: string, index: number, insideTable: boolean) => string | null
): string {
  const tokenRe = /<w:tc\b[^>]*>|<\/w:tc>|<w:p(?:\s[^>]*)?>|<\/w:p>|<w:p\s*\/>/g;
  let tcDepth = 0;
  let pStart = -1;
  let pInsideTable = false;
  let pIndex = 0;
  let lastEmit = 0;
  const parts: string[] = [];

  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(docXml)) !== null) {
    const tok = match[0];
    if (tok.startsWith('<w:tc')) {
      tcDepth++;
    } else if (tok === '</w:tc>') {
      tcDepth = Math.max(0, tcDepth - 1);
    } else if (/^<w:p(?:\s[^>]*)?>$/.test(tok)) {
      if (pStart === -1) {
        pStart = match.index;
        pInsideTable = tcDepth > 0;
      }
    } else if (tok === '</w:p>') {
      if (pStart !== -1) {
        const pEnd = match.index + tok.length;
        const pXml = docXml.slice(pStart, pEnd);
        const replacement = callback(pXml, pIndex, pInsideTable);
        pIndex++;
        if (replacement !== pXml) {
          parts.push(docXml.slice(lastEmit, pStart));
          if (replacement !== null) {
            parts.push(replacement);
          }
          lastEmit = pEnd;
        }
        pStart = -1;
      }
    }
  }

  parts.push(docXml.slice(lastEmit));
  return parts.join('');
}

function extractParagraphInputsFromDocXml(
  docXml: string,
  numberedStyleMap?: Map<string, { numId: string; ilvl: string }>,
  numberingDefs?: Map<string, NumberingLevelDef>
): RawParagraphInput[] {
  const numberedStyleIds = numberedStyleMap ? new Set(numberedStyleMap.keys()) : undefined;
  const inputs: RawParagraphInput[] = [];
  iterateDocxParagraphs(docXml, (pXml, index, insideTable) => {
    const { fullText } = parseParagraphTextSpans(pXml);
    const hasWordAutoList = paragraphHasActiveAutoList(pXml, numberedStyleIds);
    const effectiveNum = hasWordAutoList ? resolveEffectiveNumPr(pXml, numberedStyleMap) : null;
    const autoListDef =
      effectiveNum && numberingDefs
        ? numberingDefs.get(`${effectiveNum.numId}:${effectiveNum.ilvl}`)
        : undefined;
    const indMatch = pXml.match(/<w:ind\b[^>]*(?:w:right|w:left|w:start)="(\d+)"/);
    inputs.push({
      index,
      text: fullText,
      hasWordAutoList,
      autoListKey: effectiveNum?.key,
      autoListDef,
      insideTable,
      indentTwips: indMatch ? parseInt(indMatch[1], 10) : 0,
    });
    return pXml;
  });
  return inputs;
}

/**
 * Deeply scans ANY `.docx` binary and returns its full structural inventory, detected numbering
 * anomalies (including style-inherited `<w:numPr>` and all stacked double prefixes), and a tailored fix blueprint.
 */
export async function scanDocxBinary(
  docxBytes: Uint8Array | ArrayBuffer
): Promise<DocumentNumberingScanReport> {
  const zip = await JSZip.loadAsync(docxBytes);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('ملف Word غير صالح: لا يحتوي على word/document.xml.');
  }
  const docXml = await docXmlFile.async('text');
  const stylesXml = (await zip.file('word/styles.xml')?.async('text')) || null;
  const numberingXml = (await zip.file('word/numbering.xml')?.async('text')) || null;
  const numberedStyleMap = collectNumberedStyleMap(stylesXml);
  const numberingDefs = parseNumberingDefinitions(numberingXml);
  const inputs = extractParagraphInputsFromDocXml(docXml, numberedStyleMap, numberingDefs);
  return scanDocumentNumbering(inputs);
}

/**
 * Deeply scans extracted PDF or Markdown text (including Word files exported as PDF!)
 * and returns the exact same rich Diagnostic Scan Report.
 */
export function scanMarkdownOrPdfText(rawText: string): DocumentNumberingScanReport {
  const lines = String(rawText || '').split(/\r?\n/);
  const inputs: RawParagraphInput[] = lines.map((line, index) => ({
    index,
    text: line
      .replace(/^#{1,6}\s+/, '')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/^\*\*|\*\*$/g, ''),
    hasWordAutoList: false,
    insideTable: line.trim().startsWith('|'),
    indentTwips: (line.match(/^ */)?.[0].length || 0) * 120,
  }));
  return scanDocumentNumbering(inputs);
}

interface MarkdownLineWrapMeta {
  headingPrefix: string;
  boldMode: 'none' | 'full' | 'prefix';
  cleanText: string;
}

function unwrapMarkdownLineDecoration(rawLine: string): MarkdownLineWrapMeta {
  const trimmed = rawLine.trim();
  const headingMatch = trimmed.match(/^(#{1,6}\s+)/);
  const headingPrefix = headingMatch ? headingMatch[1] : '';
  const withoutHeading = headingPrefix ? trimmed.slice(headingPrefix.length) : trimmed;

  // Case 1: Entire line wrapped in `**...**` (no internal `**` break)
  if (
    withoutHeading.startsWith('**') &&
    withoutHeading.endsWith('**') &&
    withoutHeading.length > 4 &&
    !withoutHeading.slice(2, -2).includes('**')
  ) {
    return {
      headingPrefix,
      boldMode: 'full',
      cleanText: withoutHeading.slice(2, -2).trim(),
    };
  }

  // Case 2: Only the leading prefix is bolded (`**١-** النص` or `**س٢٥: ١-** النص`)
  const boldPrefixMatch = withoutHeading.match(/^\*\*([^*]+?)\*\*([ \t\u00A0]+.*)$/);
  if (boldPrefixMatch) {
    const candidateClean = `${boldPrefixMatch[1]}${boldPrefixMatch[2]}`.trim();
    return {
      headingPrefix,
      boldMode: 'prefix',
      cleanText: candidateClean,
    };
  }

  return {
    headingPrefix,
    boldMode: 'none',
    cleanText: withoutHeading,
  };
}

/**
 * Applies a user's `CustomNumberingBlueprint` directly to Markdown text (for pre-conversion rules,
 * OutputViewer live preview, or exporting scanned PDFs into repaired `.docx` files).
 * Properly handles bold-wrapped lines (`**١- النص**`, `**س٢٥: ١-** النص`) while preserving bold styling!
 */
export function applyCustomNumberingBlueprintToMarkdown(
  markdown: string,
  blueprint: CustomNumberingBlueprint
): {
  markdown: string;
  changes: DocxNumberingChange[];
  stats: BlueprintApplyResult['stats'];
} {
  const lines = String(markdown || '').split(/\r?\n/);
  let inCodeFence = false;
  const wrapMetaByIdx: MarkdownLineWrapMeta[] = [];

  const inputs: RawParagraphInput[] = lines.map((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inCodeFence = !inCodeFence;
    }
    const skip =
      inCodeFence ||
      trimmed === '---PAGE_BREAK---' ||
      trimmed.startsWith('|') ||
      /^(\*{3,}|-{3,}|_{3,})$/.test(trimmed);
    const meta = skip
      ? { headingPrefix: '', boldMode: 'none' as const, cleanText: '' }
      : unwrapMarkdownLineDecoration(line);
    wrapMetaByIdx[index] = meta;
    return {
      index,
      text: meta.cleanText,
      insideTable: trimmed.startsWith('|'),
    };
  });

  const classified = classifyDocumentParagraphs(inputs);
  const plans = computeBlueprintPlans(classified, blueprint);
  const planByIdx = new Map(plans.map((p) => [p.paragraphIndex, p]));

  const outLines: string[] = [];
  const changes: DocxNumberingChange[] = [];
  let removedOrphans = 0;
  let repairedSequences = 0;
  let strippedStrayParens = 0;

  for (let i = 0; i < lines.length; i++) {
    const plan = planByIdx.get(i);
    if (!plan) {
      outLines.push(lines[i]);
      continue;
    }
    if (plan.action === 'remove') {
      removedOrphans++;
      changes.push({
        paragraphIndex: i,
        kind: plan.changeKind,
        before: plan.beforeText,
        after: '',
      });
      continue;
    }

    const meta = wrapMetaByIdx[i];
    if (plan.stripTrailingParens) strippedStrayParens++;
    if (plan.changeKind === 'restyled') repairedSequences++;

    let formattedBody = plan.afterText;
    if (meta.boldMode === 'full') {
      formattedBody = `**${plan.afterText}**`;
    } else if (meta.boldMode === 'prefix') {
      const pfx = plan.newPrefixInsert.trim();
      if (pfx && plan.afterText.startsWith(pfx)) {
        const rest = plan.afterText.slice(pfx.length).trimStart();
        formattedBody = rest ? `**${pfx}** ${rest}` : `**${pfx}**`;
      }
    }

    outLines.push(`${meta.headingPrefix}${formattedBody}`);
    changes.push({
      paragraphIndex: i,
      kind: plan.changeKind,
      before: plan.beforeText,
      after: plan.afterText,
    });
  }

  return {
    markdown: outLines.join('\n').replace(/\n{3,}/g, '\n\n'),
    changes,
    stats: {
      totalParagraphs: lines.length,
      modifiedParagraphs: changes.length,
      autoListsRemoved: 0,
      removedOrphans,
      repairedSequences,
      strippedStrayParens,
    },
  };
}

/**
 * Surgically applies a user's `CustomNumberingBlueprint` directly inside ANY `.docx` binary
 * (`word/document.xml`), preserving 100% of original fonts, colors, sizes, underlines `<w:u>`,
 * poetry tables, images, and RTL `<w:bidi/>` layout — while cleanly suppressing both direct
 * `<w:numPr>` and `word/styles.xml` style-inherited auto-lists and materializing static numbering!
 */
export async function applyCustomNumberingBlueprintToDocx(
  docxBytes: Uint8Array | ArrayBuffer,
  blueprint: CustomNumberingBlueprint
): Promise<BlueprintApplyResult> {
  const zip = await JSZip.loadAsync(docxBytes);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('ملف Word غير صالح: لا يحتوي على word/document.xml.');
  }

  const originalXml = await docXmlFile.async('text');
  const stylesXml = (await zip.file('word/styles.xml')?.async('text')) || null;
  const numberingXml = (await zip.file('word/numbering.xml')?.async('text')) || null;
  const numberedStyleMap = collectNumberedStyleMap(stylesXml);
  const numberedStyleIds = new Set(numberedStyleMap.keys());
  const numberingDefs = parseNumberingDefinitions(numberingXml);

  const inputs = extractParagraphInputsFromDocXml(originalXml, numberedStyleMap, numberingDefs);
  const beforeScan = scanDocumentNumbering(inputs);
  const classified = classifyDocumentParagraphs(inputs);
  const plans = computeBlueprintPlans(classified, blueprint);
  const planByIdx = new Map(plans.map((p) => [p.paragraphIndex, p]));

  const changes: DocxNumberingChange[] = [];
  let autoListsRemoved = 0;
  let removedOrphans = 0;
  let repairedSequences = 0;
  let strippedStrayParens = 0;

  const updatedXml = iterateDocxParagraphs(originalXml, (pXml, pIdx) => {
    const plan = planByIdx.get(pIdx);
    if (!plan) return pXml;

    if (plan.action === 'remove') {
      removedOrphans++;
      if (plan.stripAutoList) autoListsRemoved++;
      changes.push({
        paragraphIndex: pIdx,
        kind: plan.changeKind,
        before: plan.beforeText,
        after: '',
        autoListRemoved: plan.stripAutoList || undefined,
      });
      return null;
    }

    let nextXml = pXml;
    if (plan.stripAutoList) {
      const stripped = stripEffectiveNumPrFromParagraph(nextXml, numberedStyleIds);
      if (stripped.removed) {
        nextXml = stripped.xml;
        autoListsRemoved++;
      }
    }
    if (plan.replacePrefixLen > 0 || plan.newPrefixInsert.length > 0) {
      nextXml = surgicalReplacePrefixInXml(nextXml, plan.replacePrefixLen, plan.newPrefixInsert);
      repairedSequences++;
    }
    if (plan.stripTrailingParens) {
      nextXml = surgicalStripTrailingParensInXml(nextXml);
      strippedStrayParens++;
    }

    changes.push({
      paragraphIndex: pIdx,
      kind: plan.changeKind,
      before: plan.beforeText,
      after: plan.afterText,
      autoListRemoved: plan.stripAutoList || undefined,
    });
    return nextXml;
  });

  const afterInputs = extractParagraphInputsFromDocXml(updatedXml, numberedStyleMap, numberingDefs);
  const afterScan = scanDocumentNumbering(afterInputs);

  zip.file('word/document.xml', updatedXml);
  const outBuf = await zip.generateAsync({ type: 'uint8array' });

  return {
    buffer: outBuf,
    stats: {
      totalParagraphs: inputs.length,
      modifiedParagraphs: changes.length,
      autoListsRemoved,
      removedOrphans,
      repairedSequences,
      strippedStrayParens,
    },
    changes,
    beforeHealthScore: beforeScan.healthScore,
    afterHealthScore: afterScan.healthScore,
  };
}

const VALID_EXAM_STYLES = new Set<ExamHeaderStyle>([
  'keep',
  'arabic_dash',
  'western_dash',
  'arabic_paren',
  'strip',
  'custom',
]);
const VALID_MAIN_Q_STYLES = new Set<MainQuestionStyle>([
  'keep',
  'arabic_ordinal',
  'bracketed_ordinal',
  'seen_arabic',
  'strip',
  'custom',
]);
const VALID_SUB_STYLES = new Set<SubSectionStyle>([
  'keep',
  'arabic_paren',
  'arabic_close_paren',
  'arabic_dash',
  'ordinal_word',
  'strip',
  'custom',
]);
const VALID_ITEM_STYLES = new Set<ItemNumberStyle>([
  'keep',
  'arabic_dash',
  'western_dash',
  'arabic_paren',
  'arabic_close_paren',
  'seen_arabic',
  'circled',
  'strip',
  'custom',
]);
const VALID_CHOICE_STYLES = new Set<ChoiceStyle>([
  'keep',
  'arabic_paren',
  'arabic_close_paren',
  'arabic_dash',
  'circled',
  'arabic_dash_num',
  'western_paren',
  'strip',
  'custom',
]);
const VALID_BULLET_ACTIONS = new Set<BulletAction>(['keep', 'strip', 'normalize_dot']);
const VALID_RESET_SCOPES = new Set<ResetScope>([
  'document',
  'per_exam',
  'per_main_question',
  'per_subsection',
]);

function clampStartNumber(val: unknown, fallback = 1): number {
  const n = typeof val === 'number' ? Math.floor(val) : Number.parseInt(String(val ?? ''), 10);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(9999, n);
}

function clampShortString(val: unknown, maxLen = 40): string | undefined {
  if (typeof val !== 'string') return undefined;
  const cleaned = val.replace(/[\r\n\u0000-\u001F]/g, '').slice(0, maxLen);
  return cleaned;
}

/**
 * Strictly validates and normalizes an untrusted CustomNumberingBlueprint object
 * (from client requests or localStorage) against explicit allowlists and length bounds.
 */
export function sanitizeCustomNumberingBlueprint(raw: unknown): CustomNumberingBlueprint {
  const base = createDefaultExactBlueprint();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, any>;
  const rawLevels = obj.levels && typeof obj.levels === 'object' ? obj.levels : {};
  const rawHygiene = obj.hygiene && typeof obj.hygiene === 'object' ? obj.hygiene : {};

  const safeOverrides: CustomPrefixOverrideRule[] = [];
  if (Array.isArray(obj.customOverrides)) {
    for (const item of obj.customOverrides.slice(0, 50)) {
      if (!item || typeof item !== 'object') continue;
      const matchPrefix = clampShortString(item.matchPrefix, 40)?.trim() || '';
      const replaceWith = clampShortString(item.replaceWith, 40) ?? '';
      if (!matchPrefix) continue;
      safeOverrides.push({
        id: clampShortString(item.id, 32) || `rule_${safeOverrides.length + 1}`,
        enabled: item.enabled !== false,
        matchPrefix,
        replaceWith,
      });
    }
  }

  const safeExcluded: number[] = [];
  if (Array.isArray(obj.excludedParagraphIndices)) {
    const seen = new Set<number>();
    for (const idx of obj.excludedParagraphIndices.slice(0, 5000)) {
      const n = typeof idx === 'number' ? Math.floor(idx) : Number.parseInt(String(idx), 10);
      if (Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000 && !seen.has(n)) {
        seen.add(n);
        safeExcluded.push(n);
      }
    }
  }

  return {
    presetId: clampShortString(obj.presetId, 40) || 'custom',
    levels: {
      examHeaders: {
        style: VALID_EXAM_STYLES.has(rawLevels.examHeaders?.style)
          ? rawLevels.examHeaders.style
          : base.levels.examHeaders.style,
        startFrom: clampStartNumber(rawLevels.examHeaders?.startFrom, 1),
        resequence: Boolean(rawLevels.examHeaders?.resequence),
        customTemplate: clampShortString(rawLevels.examHeaders?.customTemplate, 40),
      },
      mainQuestions: {
        style: VALID_MAIN_Q_STYLES.has(rawLevels.mainQuestions?.style)
          ? rawLevels.mainQuestions.style
          : base.levels.mainQuestions.style,
        startFrom: clampStartNumber(rawLevels.mainQuestions?.startFrom, 1),
        resetPerExam: rawLevels.mainQuestions?.resetPerExam !== false,
        resequence: Boolean(rawLevels.mainQuestions?.resequence),
        customTemplate: clampShortString(rawLevels.mainQuestions?.customTemplate, 40),
      },
      subSections: {
        style: VALID_SUB_STYLES.has(rawLevels.subSections?.style)
          ? rawLevels.subSections.style
          : base.levels.subSections.style,
        resetScope: VALID_RESET_SCOPES.has(rawLevels.subSections?.resetScope)
          ? rawLevels.subSections.resetScope
          : 'per_main_question',
        resequence: Boolean(rawLevels.subSections?.resequence),
        customTemplate: clampShortString(rawLevels.subSections?.customTemplate, 40),
      },
      numberedItems: {
        style: VALID_ITEM_STYLES.has(rawLevels.numberedItems?.style)
          ? rawLevels.numberedItems.style
          : base.levels.numberedItems.style,
        startFrom: clampStartNumber(rawLevels.numberedItems?.startFrom, 1),
        resetScope: VALID_RESET_SCOPES.has(rawLevels.numberedItems?.resetScope)
          ? rawLevels.numberedItems.resetScope
          : 'per_subsection',
        resequence: Boolean(rawLevels.numberedItems?.resequence),
        customTemplate: clampShortString(rawLevels.numberedItems?.customTemplate, 40),
      },
      choices: {
        style: VALID_CHOICE_STYLES.has(rawLevels.choices?.style)
          ? rawLevels.choices.style
          : base.levels.choices.style,
        resequence: Boolean(rawLevels.choices?.resequence),
        customTemplate: clampShortString(rawLevels.choices?.customTemplate, 40),
      },
      bullets: {
        action: VALID_BULLET_ACTIONS.has(rawLevels.bullets?.action)
          ? rawLevels.bullets.action
          : 'keep',
      },
    },
    hygiene: {
      removeFloatingOrphanQuestions: Boolean(rawHygiene.removeFloatingOrphanQuestions),
      fixDoublePrefixes: Boolean(rawHygiene.fixDoublePrefixes),
      repairBrokenChoiceSequences: Boolean(rawHygiene.repairBrokenChoiceSequences),
      resequenceDuplicateItemNumbers: Boolean(rawHygiene.resequenceDuplicateItemNumbers),
      stripStrayTrueFalseParens: Boolean(rawHygiene.stripStrayTrueFalseParens),
      stripWordAutoLists: Boolean(rawHygiene.stripWordAutoLists),
      preserveQuranVerses: rawHygiene.preserveQuranVerses !== false,
      includeTables: Boolean(rawHygiene.includeTables),
    },
    customOverrides: safeOverrides,
    excludedParagraphIndices: safeExcluded,
  };
}

/**
 * Returns true if the blueprint makes zero modifications (100% exact source preservation).
 */
export function isBlueprintDefaultExact(bp: CustomNumberingBlueprint | null | undefined): boolean {
  if (!bp) return true;
  const levelsKeep =
    bp.levels.examHeaders.style === 'keep' &&
    !bp.levels.examHeaders.resequence &&
    bp.levels.mainQuestions.style === 'keep' &&
    !bp.levels.mainQuestions.resequence &&
    bp.levels.subSections.style === 'keep' &&
    !bp.levels.subSections.resequence &&
    bp.levels.numberedItems.style === 'keep' &&
    !bp.levels.numberedItems.resequence &&
    bp.levels.choices.style === 'keep' &&
    !bp.levels.choices.resequence &&
    bp.levels.bullets.action === 'keep';

  const hygieneOff =
    !bp.hygiene.removeFloatingOrphanQuestions &&
    !bp.hygiene.fixDoublePrefixes &&
    !bp.hygiene.repairBrokenChoiceSequences &&
    !bp.hygiene.resequenceDuplicateItemNumbers &&
    !bp.hygiene.stripStrayTrueFalseParens &&
    !bp.hygiene.stripWordAutoLists;

  const noOverrides = !(bp.customOverrides || []).some((r) => r.enabled && r.matchPrefix.trim());

  return levelsKeep && hygieneOff && noOverrides;
}

