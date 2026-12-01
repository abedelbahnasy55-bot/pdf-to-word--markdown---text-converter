import JSZip from 'jszip';

export type DocxRestyleTarget =
  | 'arabic_indic_dash'
  | 'western_dash'
  | 'arabic_paren'
  | 'circled'
  | 'arabic_letters_paren'
  | 'flatten_auto_lists';

export interface DocxStripOptions {
  stripWordAutoLists?: boolean;
  stripQuestionLabels?: boolean;
  stripNumericLists?: boolean;
  stripLetteredChoices?: boolean;
  stripCircledNumbers?: boolean;
  stripBullets?: boolean;
  removeOrphanPrefixParagraphs?: boolean;
  preserveQuranVerses?: boolean;
  includeTables?: boolean;
}

export interface DocxSyncOptions {
  removeInventedOrphans?: boolean;
  stripConflictingAutoLists?: boolean;
  includeTables?: boolean;
  minMatchScore?: number;
}

export interface DocxRestyleOptions {
  includeTables?: boolean;
  resetCounterOnHeadings?: boolean;
}

export interface DocxNumberingChange {
  paragraphIndex: number;
  kind: 'stripped' | 'synced' | 'removed_orphan' | 'restyled' | 'flattened_list';
  before: string;
  after: string;
  pdfReference?: string;
  autoListRemoved?: boolean;
}

export interface DocxNumberingOperationResult {
  buffer: Uint8Array;
  stats: {
    totalParagraphs: number;
    modifiedParagraphs: number;
    autoListsRemoved: number;
    removedOrphans: number;
    matchedWithPdf?: number;
  };
  changes: DocxNumberingChange[];
}

export type AutoListFormat =
  | 'bullet'
  | 'decimal'
  | 'arabic_letter'
  | 'latin_letter'
  | 'roman'
  | 'other';

export interface NumberingLevelDef {
  numFmt: string;
  format: AutoListFormat;
  start: number;
  lvlText?: string;
}

export interface TextNodeSpan {
  /** Whether this span is a `<w:t>` text node, `<w:tab/>` run separator, or `<w:br/>` soft line break */
  kind: 'text' | 'tab' | 'br';
  /** Full XML token start index inside paragraph XML */
  tagStart: number;
  /** Full XML token end index inside paragraph XML */
  tagEnd: number;
  /** Opening tag `<w:t ...>` (empty string for `<w:tab/>` and `<w:br/>`) */
  openTag: string;
  /** Raw XML inner text (empty string for `<w:tab/>` and `<w:br/>`) */
  rawInner: string;
  /** Decoded plain text (`\t` for `<w:tab/>`, `\n` for `<w:br/>`) */
  decoded: string;
  /** Character offset in concatenated paragraph plain text */
  textStart: number;
  textEnd: number;
}

export interface ParsedPrefixInfo {
  /** Exact leading numbering/marker prefix (without trailing space or invisible BiDi marks) */
  prefix: string;
  /** Length in characters including leading BiDi/whitespace and trailing separator whitespace */
  rawConsumeLength: number;
  /** Category of detected prefix */
  category: 'question_label' | 'ordinal' | 'circled' | 'numeric' | 'letter' | 'bullet' | 'bracketed_question';
  /** Remaining body text after prefix */
  body: string;
  /** Numeric or ordinal value if parseable (1-based) */
  numericValue?: number;
}

export interface ParsedPrefixChain {
  /** Ordered list of all stacked leading prefixes peeled from the paragraph */
  prefixes: ParsedPrefixInfo[];
  /** Combined clean prefix string (joined with single space) */
  combinedPrefix: string;
  /** Total character offset in original string to strip ALL stacked prefixes + trailing separator */
  rawConsumeLength: number;
  /** Remaining body text after all stacked prefixes */
  body: string;
  /** Category of the first (outermost) prefix if any */
  firstCategory: ParsedPrefixInfo['category'] | null;
  /** Numeric value of the outermost (or first numeric) prefix */
  numericValue?: number;
}

interface PdfSourceEntry {
  rawLine: string;
  prefix: string;
  prefixCategory: ParsedPrefixInfo['category'] | null;
  body: string;
  fullText: string;
  bodySkeleton: string;
  fullSkeleton: string;
  isBracketedQuestion: boolean;
  isStandaloneHeader: boolean;
}

// Invisible BiDi / BOM / zero-width / NBSP characters that frequently wrap Arabic prefixes in Word & PDFs
const IGN_WS_CLASS = ' \\t\\u00A0\\u200B-\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF';
const LEADING_IGN_WS_RE = new RegExp(`^[${IGN_WS_CLASS}]*`);
const BIDI_MARKS_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const PAGE_NUMBER_MARKER_RE = /^[-–—]\s*[٠-٩\d]{1,4}\s*[-–—]\s*$/;

const ARABIC_ORDINALS_PATTERN =
  '(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الحادي\\s+عشر|الثاني\\s+عشر|الثالث\\s+عشر|الرابع\\s+عشر|الخامس\\s+عشر|السادس\\s+عشر|السابع\\s+عشر|الثامن\\s+عشر|التاسع\\s+عشر|العشرون|العشرين)';

const ARABIC_ADVERB_ORDINALS_PATTERN =
  '(?:أولاً|أولًا|أولا|ثانياً|ثانيًا|ثانيا|ثالثاً|ثالثًا|ثالثا|رابعاً|رابعًا|رابعا|خامساً|خامسًا|خامسا|سادساً|سادسًا|سادسا|سابعاً|سابعًا|سابعا|ثامناً|ثامنًا|ثامنا|تاسعاً|تاسعًا|تاسعا|عاشراً|عاشرًا|عاشرا)';

const ARABIC_LETTER_ATOM = '(?:هـ|[أابجدهوزحطي])';
const GLUED_BODY_START = '(?=[\\u0621-\\u064Aa-zA-Z﴿(«"\'\\u2460-\\u2473\\u2776-\\u2793])';

const BRACKETED_QUESTION_RE = new RegExp(
  `^(\\[\\s*السؤال\\s+(?:${ARABIC_ORDINALS_PATTERN}|[٠-٩\\d]+)\\s*\\]\\s*[:.\\-–—]?)([${IGN_WS_CLASS}]*)(.*)$`,
  's'
);

const QUESTION_LABEL_RE = new RegExp(
  `^((?:س|ج)\\s*[:./-]?\\s*[٠-٩\\d]{1,3}\\s*[:.\\-)–—/]|(?:س|ج)\\s*[:./]\\s*[٠-٩\\d]{1,3}(?=[${IGN_WS_CLASS}]+|$)|سؤال\\s*[٠-٩\\d]{1,3}\\s*[:.\\-)–—]|السؤال\\s+(?:${ARABIC_ORDINALS_PATTERN}|[٠-٩\\d]+)(?:\\s*[:.\\-–—](?=[${IGN_WS_CLASS}]+|$)|(?=$|[${IGN_WS_CLASS}]+(?!(?:من|في|عن|على|إلى|الذي|التي|كان|كانت|هو|هي)(?![\\u0621-\\u064A])))))([${IGN_WS_CLASS}]*)(.*)$`,
  's'
);

const ORDINAL_LEAD_RE = new RegExp(
  `^(${ARABIC_ADVERB_ORDINALS_PATTERN}\\s*[:.\\-)–—])([${IGN_WS_CLASS}]*)(.*)$`,
  's'
);

const CIRCLED_PREFIX_RE = new RegExp(
  `^([\\u2460-\\u2473\\u2776-\\u2793])([${IGN_WS_CLASS}]*)(.*)$`,
  's'
);

// Supports: (١), [١], )١(, ]١[, ١-, 1., 1.1., ١/, ١], -١ (RTL-reversed), and glued variants like ١-تخير / (١)تخير
// Guards against decimals (1.5), fractions (3/4), times (10:30), and year ranges (2024-2025) by requiring either whitespace OR non-digit body start.
const NUMERIC_PREFIX_RE = new RegExp(
  `^(?:` +
    `(\\(\\s*[٠-٩\\d]{1,3}(?:\\.[٠-٩\\d]{1,2})?\\s*\\)\\s*[:.\\-–—]?|\\)\\s*[٠-٩\\d]{1,3}\\s*\\(|\\[\\s*[٠-٩\\d]{1,3}(?:\\.[٠-٩\\d]{1,2})?\\s*\\]\\s*[:.\\-–—]?|\\]\\s*[٠-٩\\d]{1,3}\\s*\\[)(?:([${IGN_WS_CLASS}]+)|()${GLUED_BODY_START})` +
    `|((?:[٠-٩\\d]{1,3}(?:\\.[٠-٩\\d]{1,2})+|[٠-٩\\d]{1,3})\\s*[)\\-–—:/\\]])(?:([${IGN_WS_CLASS}]+)|()${GLUED_BODY_START})` +
    `|((?:[٠-٩\\d]{1,3}(?:\\.[٠-٩\\d]{1,2})+|[٠-٩\\d]{1,3})\\s*\\.)([${IGN_WS_CLASS}]+)` +
    `|([-–—]\\s*[٠-٩\\d]{1,3})([${IGN_WS_CLASS}]+)` +
  `)(.*)$`,
  's'
);

// Supports: (أ), )أ(, [أ], أ), هـ), أ-, أ., أ/, (هـ), (a)-(h), a)-h), a.-h.
// Protects English hyphenated words (e-mail, a-la-carte) by requiring whitespace after Latin dash.
const LETTER_PREFIX_RE = new RegExp(
  `^(?:` +
    `(\\(\\s*(?:${ARABIC_LETTER_ATOM}|[a-hA-H])\\s*\\)\\s*[:.\\-–—]?|\\)\\s*${ARABIC_LETTER_ATOM}\\s*\\(|\\[\\s*(?:${ARABIC_LETTER_ATOM}|[a-hA-H])\\s*\\]\\s*[:.\\-–—]?)(?:([${IGN_WS_CLASS}]+)|()${GLUED_BODY_START})` +
    `|(${ARABIC_LETTER_ATOM}\\s*[)\\]])(?:([${IGN_WS_CLASS}]+)|()${GLUED_BODY_START})` +
    `|(${ARABIC_LETTER_ATOM}\\s*[.\\-–—:/])([${IGN_WS_CLASS}]+)` +
    `|([a-hA-H]\\s*[)\\].:])([${IGN_WS_CLASS}]+)` +
    `|([a-hA-H]\\s*[\\-–—])([${IGN_WS_CLASS}]+)` +
  `)(.*)$`,
  's'
);

const BULLET_PREFIX_RE = new RegExp(
  `^([-*+•▪◦●○–—❖◈◆◇■□▫▸►◄✦➢➤✓✔⁃∙‣★])([${IGN_WS_CLASS}]+)(.*)$`,
  's'
);

const STANDALONE_PREFIX_ONLY_RE = new RegExp(
  `^(?:(?:س|ج)\\s*[:.]?\\s*[٠-٩\\d]{1,3}\\s*[:.\\-)–—]?|سؤال\\s*[٠-٩\\d]{1,3}\\s*[:.\\-–—]?|[٠-٩\\d]{1,3}\\s*[.\\-)–—:/\\]]|[-–—]\\s*[٠-٩\\d]{1,3}|\\(\\s*(?:[٠-٩\\d]{1,3}|${ARABIC_LETTER_ATOM}|[a-hA-H])\\s*\\)|\\)\\s*(?:[٠-٩\\d]{1,3}|${ARABIC_LETTER_ATOM})\\s*\\(|\\[\\s*(?:[٠-٩\\d]{1,3}|${ARABIC_LETTER_ATOM}|[a-hA-H])\\s*\\]|[\\u2460-\\u2473\\u2776-\\u2793]|${ARABIC_LETTER_ATOM}\\s*[)\\-–—.])$`
);

const CIRCLED_NUMS = [
  '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩',
  '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳',
];

const ARABIC_CHOICE_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];

export function decodeXmlEntities(raw: string): string {
  if (!raw || !raw.includes('&')) return raw;
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#([0-9]+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function encodeXmlEntities(plain: string): string {
  return plain
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function toArabicIndicNumber(n: number): string {
  return String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

function cleanBidiMarks(s: string): string {
  return s.replace(BIDI_MARKS_RE, '').trim();
}

function parseLeadingNumberValue(prefix: string): number | undefined {
  const trimmed = cleanBidiMarks(prefix);
  const circledIdx = CIRCLED_NUMS.indexOf(trimmed);
  if (circledIdx >= 0) return circledIdx + 1;
  const dingbatCode = trimmed.codePointAt(0);
  if (dingbatCode && dingbatCode >= 0x2776 && dingbatCode <= 0x277f) {
    return dingbatCode - 0x2776 + 1;
  }
  if (dingbatCode && dingbatCode >= 0x2780 && dingbatCode <= 0x2789) {
    return dingbatCode - 0x2780 + 1;
  }
  if (dingbatCode && dingbatCode >= 0x278a && dingbatCode <= 0x2793) {
    return dingbatCode - 0x278a + 1;
  }
  const asciiDigits = trimmed.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const m = asciiDigits.match(/\d+/);
  if (m) return parseInt(m[0], 10);
  if (/هـ/.test(trimmed)) return 5;
  const letterMatch = trimmed.match(/[أابجدهوزحطي]/);
  if (letterMatch) {
    const ch = letterMatch[0] === 'ا' ? 'أ' : letterMatch[0] === 'ه' ? 'هـ' : letterMatch[0];
    const idx = ARABIC_CHOICE_LETTERS.indexOf(ch);
    if (idx >= 0) return idx + 1;
  }
  const latinMatch = trimmed.match(/[a-hA-H]/);
  if (latinMatch) {
    return latinMatch[0].toLowerCase().charCodeAt(0) - 96;
  }
  return undefined;
}

/**
 * Normalizes Arabic/English text into a diacritic-free, punctuation-free comparison skeleton
 * so Word paragraphs reliably align to their corresponding source PDF lines even across OCR/font variance.
 */
export function normalizeArabicSkeleton(input: string): string {
  if (!input) return '';
  return input
    .replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function extractLeadingPrefix(text: string): ParsedPrefixInfo | null {
  if (!text) return null;
  const leadingWs = text.match(LEADING_IGN_WS_RE)?.[0].length || 0;
  const trimmed = text.slice(leadingWs);
  if (!trimmed) return null;

  // Never strip inside standalone Quranic verses or centered page-number markers (`— 83 —`)
  if (/^﴿/.test(trimmed) || PAGE_NUMBER_MARKER_RE.test(cleanBidiMarks(trimmed))) return null;

  const bracketedQ = trimmed.match(BRACKETED_QUESTION_RE);
  if (bracketedQ) {
    return {
      prefix: cleanBidiMarks(bracketedQ[1]),
      rawConsumeLength: leadingWs + bracketedQ[1].length + bracketedQ[2].length,
      category: 'bracketed_question',
      body: bracketedQ[3],
      numericValue: parseLeadingNumberValue(bracketedQ[1]),
    };
  }

  const qMatch = trimmed.match(QUESTION_LABEL_RE);
  if (qMatch) {
    return {
      prefix: cleanBidiMarks(qMatch[1]),
      rawConsumeLength: leadingWs + qMatch[1].length + qMatch[2].length,
      category: 'question_label',
      body: qMatch[3],
      numericValue: parseLeadingNumberValue(qMatch[1]),
    };
  }

  const ordMatch = trimmed.match(ORDINAL_LEAD_RE);
  if (ordMatch) {
    return {
      prefix: cleanBidiMarks(ordMatch[1]),
      rawConsumeLength: leadingWs + ordMatch[1].length + ordMatch[2].length,
      category: 'ordinal',
      body: ordMatch[3],
    };
  }

  const circledMatch = trimmed.match(CIRCLED_PREFIX_RE);
  if (circledMatch) {
    return {
      prefix: circledMatch[1],
      rawConsumeLength: leadingWs + circledMatch[1].length + circledMatch[2].length,
      category: 'circled',
      body: circledMatch[3],
      numericValue: parseLeadingNumberValue(circledMatch[1]),
    };
  }

  const numMatch = trimmed.match(NUMERIC_PREFIX_RE);
  if (numMatch) {
    const rawPfx = numMatch[1] ?? numMatch[4] ?? numMatch[7] ?? numMatch[9] ?? '';
    const rawWs = numMatch[2] ?? numMatch[3] ?? numMatch[5] ?? numMatch[6] ?? numMatch[8] ?? numMatch[10] ?? '';
    const body = numMatch[11] ?? '';
    // Guard against matching standalone page numbers or year ranges like `1446-1447`
    const cleanPfx = cleanBidiMarks(rawPfx);
    const digitsOnly = cleanPfx.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');
    if (digitsOnly.length >= 4) return null;
    return {
      prefix: cleanPfx,
      rawConsumeLength: leadingWs + rawPfx.length + rawWs.length,
      category: 'numeric',
      body,
      numericValue: parseLeadingNumberValue(cleanPfx),
    };
  }

  const letterMatch = trimmed.match(LETTER_PREFIX_RE);
  if (letterMatch) {
    const rawPfx =
      letterMatch[1] ??
      letterMatch[4] ??
      letterMatch[7] ??
      letterMatch[9] ??
      letterMatch[11] ??
      '';
    const rawWs =
      letterMatch[2] ??
      letterMatch[3] ??
      letterMatch[5] ??
      letterMatch[6] ??
      letterMatch[8] ??
      letterMatch[10] ??
      letterMatch[12] ??
      '';
    const body = letterMatch[13] ?? '';
    const cleanPfx = cleanBidiMarks(rawPfx);
    return {
      prefix: cleanPfx,
      rawConsumeLength: leadingWs + rawPfx.length + rawWs.length,
      category: 'letter',
      body,
      numericValue: parseLeadingNumberValue(cleanPfx),
    };
  }

  const bulletMatch = trimmed.match(BULLET_PREFIX_RE);
  if (bulletMatch) {
    return {
      prefix: bulletMatch[1],
      rawConsumeLength: leadingWs + bulletMatch[1].length + bulletMatch[2].length,
      category: 'bullet',
      body: bulletMatch[3],
    };
  }

  return null;
}

/**
 * Iteratively extracts ALL stacked/nested leading numbering prefixes (e.g. `س١: ١-`, `١- (أ)`,
 * `• ١-`, `(أ) ①`, `\u200F١- ١-`) so replacing/stripping NEVER leaves a leftover second prefix behind.
 */
export function extractAllLeadingPrefixes(text: string, maxPasses = 4): ParsedPrefixChain {
  if (!text) {
    return {
      prefixes: [],
      combinedPrefix: '',
      rawConsumeLength: 0,
      body: '',
      firstCategory: null,
    };
  }

  const prefixes: ParsedPrefixInfo[] = [];
  let totalConsume = 0;

  for (let pass = 0; pass < maxPasses; pass++) {
    const remaining = text.slice(totalConsume);
    const parsed = extractLeadingPrefix(remaining);
    if (!parsed) break;
    // On subsequent passes, avoid consuming a trailing standalone main-question header into empty body
    // if pass 1 was just a bullet/number before `[السؤال الثالث]:` — keep it in `prefixes` only if it's genuinely stacked
    prefixes.push(parsed);
    totalConsume += parsed.rawConsumeLength;
    if (!text.slice(totalConsume).trim()) break;
  }

  const body = text.slice(totalConsume);
  const combinedPrefix = prefixes.map((p) => p.prefix).join(' ').trim();
  const numericValue = prefixes.find((p) => typeof p.numericValue === 'number')?.numericValue;

  return {
    prefixes,
    combinedPrefix,
    rawConsumeLength: totalConsume,
    body,
    firstCategory: prefixes.length > 0 ? prefixes[0].category : null,
    numericValue,
  };
}

function classifyNumFmt(rawFmt: string): AutoListFormat {
  const f = (rawFmt || '').trim().toLowerCase();
  if (f === 'bullet') return 'bullet';
  if (f === 'arabicalpha' || f === 'arabicabjad') return 'arabic_letter';
  if (f === 'lowerletter' || f === 'upperletter') return 'latin_letter';
  if (f === 'lowerroman' || f === 'upperroman') return 'roman';
  if (f === 'none') return 'other';
  return 'decimal';
}

/**
 * Parses `word/numbering.xml` and maps `"${numId}:${ilvl}"` -> `{ numFmt, format, start, lvlText }`,
 * honoring `<w:abstractNum>`, `<w:lvl>`, and `<w:lvlOverride><w:startOverride/>` definitions.
 */
export function parseNumberingDefinitions(
  numberingXml: string | null | undefined
): Map<string, NumberingLevelDef> {
  const result = new Map<string, NumberingLevelDef>();
  if (!numberingXml) return result;

  // 1. Parse all <w:abstractNum> definitions
  const abstractLevels = new Map<string, Map<string, NumberingLevelDef>>();
  const abstractRe = /<w:abstractNum\b[^>]*\bw:abstractNumId="([^"]+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g;
  let absMatch: RegExpExecArray | null;
  while ((absMatch = abstractRe.exec(numberingXml)) !== null) {
    const absId = absMatch[1];
    const absInner = absMatch[2];
    const lvlMap = new Map<string, NumberingLevelDef>();
    const lvlRe = /<w:lvl\b[^>]*\bw:ilvl="([^"]+)"[^>]*>([\s\S]*?)<\/w:lvl>/g;
    let lvlMatch: RegExpExecArray | null;
    while ((lvlMatch = lvlRe.exec(absInner)) !== null) {
      const ilvl = lvlMatch[1];
      const lvlInner = lvlMatch[2];
      const numFmt = lvlInner.match(/<w:numFmt\b[^>]*\bw:val="([^"]+)"/)?.[1] || 'decimal';
      const startStr = lvlInner.match(/<w:start\b[^>]*\bw:val="([^"]+)"/)?.[1];
      const startParsed = startStr ? parseInt(startStr, 10) : 1;
      const start = Number.isFinite(startParsed) && startParsed >= 0 ? startParsed : 1;
      const lvlText = lvlInner.match(/<w:lvlText\b[^>]*\bw:val="([^"]*)"/)?.[1];
      lvlMap.set(ilvl, {
        numFmt,
        format: classifyNumFmt(numFmt),
        start,
        lvlText: lvlText !== undefined ? decodeXmlEntities(lvlText) : undefined,
      });
    }
    abstractLevels.set(absId, lvlMap);
  }

  // 2. Resolve each <w:num> instance (plus any <w:lvlOverride> / <w:startOverride>)
  const numRe = /<w:num\b[^>]*\bw:numId="([^"]+)"[^>]*>([\s\S]*?)<\/w:num>/g;
  let numMatch: RegExpExecArray | null;
  while ((numMatch = numRe.exec(numberingXml)) !== null) {
    const numId = numMatch[1];
    const numInner = numMatch[2];
    const absId = numInner.match(/<w:abstractNumId\b[^>]*\bw:val="([^"]+)"/)?.[1];
    if (!absId) continue;
    const baseLevels = abstractLevels.get(absId);
    if (!baseLevels) continue;

    for (const [ilvl, def] of baseLevels.entries()) {
      result.set(`${numId}:${ilvl}`, { ...def });
    }

    const overrideRe = /<w:lvlOverride\b[^>]*\bw:ilvl="([^"]+)"[^>]*>([\s\S]*?)<\/w:lvlOverride>/g;
    let ovMatch: RegExpExecArray | null;
    while ((ovMatch = overrideRe.exec(numInner)) !== null) {
      const ilvl = ovMatch[1];
      const ovInner = ovMatch[2];
      const existing = result.get(`${numId}:${ilvl}`) || {
        numFmt: 'decimal',
        format: 'decimal' as AutoListFormat,
        start: 1,
      };
      const startOvStr = ovInner.match(/<w:startOverride\b[^>]*\bw:val="([^"]+)"/)?.[1];
      const startOv = startOvStr ? parseInt(startOvStr, 10) : NaN;
      const lvlFmtOv = ovInner.match(/<w:numFmt\b[^>]*\bw:val="([^"]+)"/)?.[1];
      result.set(`${numId}:${ilvl}`, {
        ...existing,
        ...(Number.isFinite(startOv) && startOv >= 0 ? { start: startOv } : {}),
        ...(lvlFmtOv ? { numFmt: lvlFmtOv, format: classifyNumFmt(lvlFmtOv) } : {}),
      });
    }
  }

  return result;
}

/**
 * Formats a flattened static prefix matching the native Word auto-list's `numFmt`
 * (bullets -> `• `, Arabic letters -> `(أ) `, Latin letters -> `a) ` / `A) `, decimal -> `١- `).
 */
export function formatFlattenedAutoListPrefix(
  def: NumberingLevelDef | undefined,
  value: number
): string {
  const safeVal = Math.max(1, value);
  if (def?.format === 'bullet') return '• ';
  if (def?.format === 'arabic_letter') {
    return `(${ARABIC_CHOICE_LETTERS[(safeVal - 1) % ARABIC_CHOICE_LETTERS.length]}) `;
  }
  if (def?.format === 'latin_letter') {
    const base = def.numFmt.toLowerCase() === 'upperletter' ? 65 : 97;
    return `${String.fromCharCode(base + ((safeVal - 1) % 26))}) `;
  }
  return `${toArabicIndicNumber(safeVal)}- `;
}

/**
 * Parses `word/styles.xml` and returns a map of every paragraph `styleId` that inherits an active
 * `<w:numPr>` auto-numbering definition (directly or via `<w:basedOn>` chains) to its `{ numId, ilvl }`.
 */
export function collectNumberedStyleMap(
  stylesXml: string | null | undefined
): Map<string, { numId: string; ilvl: string }> {
  const resolved = new Map<string, { numId: string; ilvl: string }>();
  if (!stylesXml) return resolved;

  const styleMap = new Map<
    string,
    {
      basedOn: string | null;
      directState: 'numbered' | 'disabled' | 'inherit';
      numId?: string;
      ilvl?: string;
    }
  >();

  const styleRe = /<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g;
  let match: RegExpExecArray | null;
  while ((match = styleRe.exec(stylesXml)) !== null) {
    const attrs = match[1];
    const inner = match[2];
    const typeMatch = attrs.match(/\bw:type="([^"]+)"/);
    if (typeMatch && typeMatch[1] !== 'paragraph') continue;

    const idMatch = attrs.match(/\bw:styleId="([^"]+)"/);
    if (!idMatch) continue;
    const styleId = idMatch[1];

    const basedOnMatch = inner.match(/<w:basedOn\b[^>]*\bw:val="([^"]+)"/);
    const basedOn = basedOnMatch ? basedOnMatch[1] : null;

    let directState: 'numbered' | 'disabled' | 'inherit' = 'inherit';
    let numId: string | undefined;
    let ilvl: string | undefined;
    const numPrMatch = inner.match(/<w:numPr\b[^>]*>([\s\S]*?)<\/w:numPr>/);
    if (numPrMatch) {
      const numIdMatch = numPrMatch[1].match(/<w:numId\b[^>]*\bw:val="([^"]+)"/);
      const ilvlMatch = numPrMatch[1].match(/<w:ilvl\b[^>]*\bw:val="([^"]+)"/);
      if (numIdMatch && numIdMatch[1] === '0') {
        directState = 'disabled';
      } else if (numIdMatch || ilvlMatch) {
        directState = 'numbered';
        numId = numIdMatch ? numIdMatch[1] : '0';
        ilvl = ilvlMatch ? ilvlMatch[1] : '0';
      }
    }

    styleMap.set(styleId, { basedOn, directState, numId, ilvl });
  }

  const resolveStyle = (
    id: string,
    visited = new Set<string>()
  ): { numId: string; ilvl: string } | null => {
    if (visited.has(id)) return null;
    visited.add(id);
    const entry = styleMap.get(id);
    if (!entry) return null;
    if (entry.directState === 'numbered') {
      return { numId: entry.numId || '0', ilvl: entry.ilvl || '0' };
    }
    if (entry.directState === 'disabled') return null;
    if (entry.basedOn) return resolveStyle(entry.basedOn, visited);
    return null;
  };

  for (const styleId of styleMap.keys()) {
    const info = resolveStyle(styleId);
    if (info) {
      resolved.set(styleId, info);
    }
  }

  return resolved;
}

/**
 * Parses `word/styles.xml` and returns the set of all paragraph `styleId`s that inherit
 * an active `<w:numPr>` auto-numbering definition (directly or via `<w:basedOn>` chains).
 */
export function collectNumberedStyleIds(stylesXml: string | null | undefined): Set<string> {
  return new Set(collectNumberedStyleMap(stylesXml).keys());
}

export function extractParagraphStyleId(pXml: string): string | null {
  const m = pXml.match(/<w:pStyle\b[^>]*\bw:val="([^"]+)"/);
  return m ? m[1] : null;
}

/**
 * Resolves the effective active `{ numId, ilvl }` for a paragraph (either direct `<w:numPr>`
 * or inherited via `<w:pStyle>`), returning `null` if auto-numbering is inactive or `numId === "0"`.
 */
export function resolveEffectiveNumPr(
  pXml: string,
  numberedStyleMap?: Map<string, { numId: string; ilvl: string }>
): { numId: string; ilvl: string; key: string } | null {
  const direct = extractNumPrIds(pXml);
  if (direct) {
    if (direct.numId === '0') return null;
    const numId = direct.numId || '0';
    const ilvl = direct.ilvl || '0';
    return { numId, ilvl, key: `${numId}:${ilvl}` };
  }
  if (numberedStyleMap && numberedStyleMap.size > 0) {
    const styleId = extractParagraphStyleId(pXml);
    if (styleId) {
      const inherited = numberedStyleMap.get(styleId);
      if (inherited && inherited.numId !== '0') {
        return {
          numId: inherited.numId,
          ilvl: inherited.ilvl,
          key: `${inherited.numId}:${inherited.ilvl}`,
        };
      }
      if (inherited) {
        return { numId: inherited.numId, ilvl: inherited.ilvl, key: `style:${styleId}` };
      }
    }
  }
  return null;
}

/**
 * Extracts all `<w:t>` text spans, `<w:tab/>` run separators, and `<w:br/>`/`<w:cr/>` soft line breaks
 * from a single `<w:p>...</w:p>` XML string with exact offsets, properly ignoring self-closing
 * `<w:t xml:space="preserve"/>` tags.
 */
export function parseParagraphTextSpans(pXml: string): { spans: TextNodeSpan[]; fullText: string } {
  const spans: TextNodeSpan[] = [];
  // Match `<w:t ...>...</w:t>`, `<w:tab/>` (never `<w:tabs>`), or soft line break `<w:br/>` / `<w:cr/>` (skipping page breaks)
  const regex =
    /(<w:t(?:\s+[^>]*?[^/])?>)([\s\S]*?)<\/w:t>|(<w:tab\b(?:\s+[^>]*)?\/>|<w:tab\b(?:\s+[^>]*)?><\/w:tab>)|(<w:(?:br|cr)\b(?:\s+[^>]*)?\/>|<w:(?:br|cr)\b(?:\s+[^>]*)?><\/w:(?:br|cr)>)/g;
  let match: RegExpExecArray | null;
  let cursor = 0;

  while ((match = regex.exec(pXml)) !== null) {
    if (match[1] !== undefined) {
      const openTag = match[1];
      const rawInner = match[2];
      const decoded = decodeXmlEntities(rawInner);
      const textStart = cursor;
      const textEnd = cursor + decoded.length;
      spans.push({
        kind: 'text',
        tagStart: match.index,
        tagEnd: match.index + match[0].length,
        openTag,
        rawInner,
        decoded,
        textStart,
        textEnd,
      });
      cursor = textEnd;
    } else if (match[3] !== undefined) {
      const textStart = cursor;
      const textEnd = cursor + 1;
      spans.push({
        kind: 'tab',
        tagStart: match.index,
        tagEnd: match.index + match[0].length,
        openTag: '',
        rawInner: '',
        decoded: '\t',
        textStart,
        textEnd,
      });
      cursor = textEnd;
    } else if (match[4] !== undefined) {
      // Ignore hard page/column breaks (`w:type="page"` / `w:type="column"`), only emit newline for soft line breaks
      if (/\bw:type="(?:page|column)"/i.test(match[4])) continue;
      const textStart = cursor;
      const textEnd = cursor + 1;
      spans.push({
        kind: 'br',
        tagStart: match.index,
        tagEnd: match.index + match[0].length,
        openTag: '',
        rawInner: '',
        decoded: '\n',
        textStart,
        textEnd,
      });
      cursor = textEnd;
    }
  }

  const fullText = spans.map((s) => s.decoded).join('');
  return { spans, fullText };
}

function ensureXmlSpacePreserve(openTag: string, newDecodedText: string): string {
  if (!newDecodedText) return openTag;
  const needsPreserve = /^\s|\s$/.test(newDecodedText);
  if (!needsPreserve) return openTag;
  if (/xml:space=/.test(openTag)) return openTag;
  return openTag.replace(/^<w:t/, '<w:t xml:space="preserve"');
}

/**
 * Surgically replaces `[0, replaceLen)` in the concatenated text of a `<w:p>` with `replacement`
 * while keeping every `<w:rPr>` style (font, size, bold, color, underline `<w:u>`) completely intact
 * and cleanly deleting any consumed `<w:tab/>` elements!
 */
export function replaceParagraphLeadingText(
  pXml: string,
  spans: TextNodeSpan[],
  replaceLen: number,
  replacement: string
): string {
  if (spans.length === 0) return pXml;

  const updatedSpans: Array<{ span: TextNodeSpan; nextDecoded: string; deleteTab?: boolean }> = [];
  let insertedReplacement = false;

  for (const span of spans) {
    if (span.kind === 'tab') {
      if (span.textEnd <= replaceLen) {
        updatedSpans.push({ span, nextDecoded: '', deleteTab: true });
      }
      continue;
    }
    if (span.kind === 'br') {
      // Never delete soft line breaks (<w:br/>) during leading-prefix replacement!
      continue;
    }

    if (replaceLen === 0) {
      if (!insertedReplacement && replacement.length > 0) {
        // Prefer first non-empty text span if available; if empty, still works safely
        if (span.decoded.length === 0 && spans.some((s) => s.kind === 'text' && s.decoded.length > 0)) {
          continue;
        }
        updatedSpans.push({ span, nextDecoded: replacement + span.decoded });
        insertedReplacement = true;
        break;
      }
      continue;
    }

    if (span.textEnd <= replaceLen) {
      // Entire span is inside the replaced prefix slice
      if (!insertedReplacement && replacement.length > 0) {
        updatedSpans.push({ span, nextDecoded: replacement });
        insertedReplacement = true;
      } else {
        updatedSpans.push({ span, nextDecoded: '' });
      }
    } else if (span.textStart < replaceLen && span.textEnd > replaceLen) {
      // Prefix cuts partway through this span
      const remainder = span.decoded.slice(replaceLen - span.textStart);
      const nextDecoded = (!insertedReplacement ? replacement : '') + remainder;
      insertedReplacement = true;
      updatedSpans.push({ span, nextDecoded });
    } else if (!insertedReplacement && replacement.length > 0) {
      // Everything before this span was `<w:tab/>` (deleted), so insert replacement into this first surviving `<w:t>`
      updatedSpans.push({ span, nextDecoded: replacement + span.decoded });
      insertedReplacement = true;
      break;
    }
  }

  // Apply replacements from back to front so string indices remain valid
  let out = pXml;
  for (let i = updatedSpans.length - 1; i >= 0; i--) {
    const { span, nextDecoded, deleteTab } = updatedSpans[i];
    if (deleteTab) {
      out = out.slice(0, span.tagStart) + out.slice(span.tagEnd);
    } else {
      const nextOpenTag = ensureXmlSpacePreserve(span.openTag, nextDecoded);
      const nextTagXml = `${nextOpenTag}${encodeXmlEntities(nextDecoded)}</w:t>`;
      out = out.slice(0, span.tagStart) + nextTagXml + out.slice(span.tagEnd);
    }
  }

  return out;
}

export function extractNumPrIds(pXml: string): { numId?: string; ilvl?: string } | null {
  const m = pXml.match(/<w:numPr\b[^>]*>([\s\S]*?)<\/w:numPr>/);
  if (!m) return null;
  const inner = m[1];
  const ilvlMatch = inner.match(/<w:ilvl\b[^>]*w:val="([^"]+)"/);
  const numIdMatch = inner.match(/<w:numId\b[^>]*w:val="([^"]+)"/);
  return {
    ilvl: ilvlMatch ? ilvlMatch[1] : '0',
    numId: numIdMatch ? numIdMatch[1] : undefined,
  };
}

/**
 * Returns true if the paragraph has an ACTIVE Word auto-list, either directly via `<w:numPr>`
 * (with `numId !== "0"`) or inherited via `<w:pStyle>` defined in `word/styles.xml`.
 */
export function paragraphHasActiveAutoList(
  pXml: string,
  numberedStyleIds?: Set<string>
): boolean {
  const direct = extractNumPrIds(pXml);
  if (direct) {
    return direct.numId !== '0';
  }
  if (numberedStyleIds && numberedStyleIds.size > 0) {
    const styleId = extractParagraphStyleId(pXml);
    if (styleId && numberedStyleIds.has(styleId)) {
      return true;
    }
  }
  return false;
}

/**
 * Disables any active Word auto-numbering on a paragraph — stripping direct `<w:numPr>` OR,
 * if the paragraph's `<w:pStyle>` inherits numbering from `word/styles.xml`, explicitly
 * overriding it with `<w:numPr><w:numId w:val="0"/></w:numPr>` so Word cannot render an auto-number!
 */
export function stripEffectiveNumPrFromParagraph(
  pXml: string,
  numberedStyleIds?: Set<string>
): { xml: string; removed: boolean } {
  const direct = extractNumPrIds(pXml);
  const styleId = extractParagraphStyleId(pXml);
  const inheritsNumbering = Boolean(styleId && numberedStyleIds && numberedStyleIds.has(styleId));

  if (direct) {
    if (direct.numId === '0') {
      // Already suppressed (idempotent!)
      return { xml: pXml, removed: false };
    }
    if (inheritsNumbering) {
      const overridden = pXml.replace(
        /<w:numPr\b[^>]*>[\s\S]*?<\/w:numPr>/g,
        '<w:numPr><w:numId w:val="0"/></w:numPr>'
      );
      return { xml: overridden, removed: true };
    }
    const cleaned = pXml.replace(/<w:numPr\b[^>]*>[\s\S]*?<\/w:numPr>/g, '');
    return { xml: cleaned, removed: true };
  }

  if (inheritsNumbering) {
    // Paragraph has no direct <w:numPr>, so its style in styles.xml renders an automatic number.
    // Inject <w:numPr><w:numId w:val="0"/></w:numPr> inside <w:pPr> in strict ECMA-376 schema order
    // (immediately after pStyle/keepNext/keepLines/pageBreakBefore/framePr/widowControl) so Word
    // cleanly disables inherited numbering while keeping all other style formatting!
    const pPrMatch = pXml.match(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/);
    if (pPrMatch && pPrMatch.index !== undefined) {
      const pPrFull = pPrMatch[0];
      const pPrInner = pPrMatch[1];
      const preNumPrRe =
        /^(?:\s*<(?:w:pStyle|w:keepNext|w:keepLines|w:pageBreakBefore|w:framePr|w:widowControl)\b(?:\s+[^>]*)?(?:\/>|>[\s\S]*?<\/(?:w:pStyle|w:keepNext|w:keepLines|w:pageBreakBefore|w:framePr|w:widowControl)>))*/;
      const preMatch = pPrInner.match(preNumPrRe);
      const insertAt = preMatch ? preMatch[0].length : 0;
      const openEndIdx = pPrFull.indexOf('>') + 1;
      const nextPPr =
        pPrFull.slice(0, openEndIdx + insertAt) +
        '<w:numPr><w:numId w:val="0"/></w:numPr>' +
        pPrFull.slice(openEndIdx + insertAt);
      const overridden =
        pXml.slice(0, pPrMatch.index) + nextPPr + pXml.slice(pPrMatch.index + pPrFull.length);
      return { xml: overridden, removed: true };
    }
    if (/<w:pPr\s*\/>/.test(pXml)) {
      const overridden = pXml.replace(
        /<w:pPr\s*\/>/,
        '<w:pPr><w:numPr><w:numId w:val="0"/></w:numPr></w:pPr>'
      );
      return { xml: overridden, removed: true };
    }
    const overridden = pXml.replace(
      /(<w:p(?:\s[^>]*)?>)/,
      '$1<w:pPr><w:numPr><w:numId w:val="0"/></w:numPr></w:pPr>'
    );
    return { xml: overridden, removed: true };
  }

  return { xml: pXml, removed: false };
}

/**
 * Finds all top-level or nested `<w:p ...>...</w:p>` elements inside `word/document.xml`,
 * noting whether each paragraph sits inside a table (`<w:tc>`).
 */
function iterateDocumentParagraphs(
  docXml: string,
  callback: (pXml: string, index: number, insideTable: boolean) => string | null
): string {
  // Track table cell depth via a linear scanner so we never match `<w:pPr>` as `<w:p>`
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

function isHeadingStyleParagraph(pXml: string): boolean {
  return /<w:pStyle\b[^>]*w:val="(?:Heading|Title|Subtitle)[^"]*"/i.test(pXml);
}

/**
 * MODE A: Strips numbering prefixes and Word `<w:numPr>` (both direct and style-inherited)
 * directly from ANY `.docx` binary while preserving 100% of original fonts, colors,
 * underlines `<w:u>`, Quranic verses, tables, and RTL layout.
 */
export async function stripAllNumberingFromDocx(
  docxBytes: Uint8Array | ArrayBuffer,
  options: DocxStripOptions = {}
): Promise<DocxNumberingOperationResult> {
  const {
    stripWordAutoLists = true,
    stripQuestionLabels = true,
    stripNumericLists = true,
    stripLetteredChoices = true,
    stripCircledNumbers = true,
    stripBullets = true,
    removeOrphanPrefixParagraphs = true,
    preserveQuranVerses = true,
    includeTables = false,
  } = options;

  const zip = await JSZip.loadAsync(docxBytes);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('ملف Word غير صالح: لا يحتوي على word/document.xml.');
  }

  const originalXml = await docXmlFile.async('text');
  const stylesXml = (await zip.file('word/styles.xml')?.async('text')) || null;
  const numberedStyleIds = collectNumberedStyleIds(stylesXml);

  const changes: DocxNumberingChange[] = [];
  let totalParagraphs = 0;
  let modifiedParagraphs = 0;
  let autoListsRemoved = 0;
  let removedOrphans = 0;

  const updatedXml = iterateDocumentParagraphs(originalXml, (pXml, pIdx, insideTable) => {
    totalParagraphs++;
    if (insideTable && !includeTables) return pXml;

    let currentXml = pXml;
    let autoListWasRemoved = false;

    if (stripWordAutoLists) {
      const strippedList = stripEffectiveNumPrFromParagraph(currentXml, numberedStyleIds);
      if (strippedList.removed) {
        currentXml = strippedList.xml;
        autoListWasRemoved = true;
        autoListsRemoved++;
      }
    }

    const { spans, fullText } = parseParagraphTextSpans(currentXml);
    const trimmed = cleanBidiMarks(fullText);

    if (!trimmed) {
      if (autoListWasRemoved) {
        modifiedParagraphs++;
      }
      return currentXml;
    }

    if (preserveQuranVerses && /^﴿[^﴾]+﴾\s*$/.test(trimmed)) {
      if (autoListWasRemoved) modifiedParagraphs++;
      return currentXml;
    }

    // Check if paragraph is ONLY an orphan prefix (e.g. standalone `س٥:`)
    if (removeOrphanPrefixParagraphs && STANDALONE_PREFIX_ONLY_RE.test(trimmed)) {
      removedOrphans++;
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: 'removed_orphan',
        before: trimmed,
        after: '',
        autoListRemoved: autoListWasRemoved || undefined,
      });
      return null;
    }

    // Strip up to 4 nested/stacked prefixes (e.g. `س١: ١- أ) ...`)
    let totalConsume = 0;
    let remaining = fullText;
    for (let pass = 0; pass < 4; pass++) {
      const parsed = extractLeadingPrefix(remaining);
      if (!parsed) break;
      const shouldStrip =
        ((parsed.category === 'question_label' || parsed.category === 'bracketed_question' || parsed.category === 'ordinal') &&
          stripQuestionLabels) ||
        (parsed.category === 'numeric' && stripNumericLists) ||
        (parsed.category === 'letter' && stripLetteredChoices) ||
        (parsed.category === 'circled' && stripCircledNumbers) ||
        (parsed.category === 'bullet' && stripBullets);

      if (!shouldStrip) break;
      totalConsume += parsed.rawConsumeLength;
      remaining = fullText.slice(totalConsume);
    }

    if (totalConsume > 0) {
      const afterText = cleanBidiMarks(fullText.slice(totalConsume));
      if (!afterText && removeOrphanPrefixParagraphs && !insideTable) {
        removedOrphans++;
        modifiedParagraphs++;
        changes.push({
          paragraphIndex: pIdx,
          kind: 'removed_orphan',
          before: trimmed,
          after: '',
          autoListRemoved: autoListWasRemoved || undefined,
        });
        return null;
      }

      currentXml = replaceParagraphLeadingText(currentXml, spans, totalConsume, '');
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: 'stripped',
        before: trimmed,
        after: afterText,
        autoListRemoved: autoListWasRemoved || undefined,
      });
      return currentXml;
    }

    if (autoListWasRemoved) {
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: 'stripped',
        before: `[ترقيم تلقائي] ${trimmed}`,
        after: trimmed,
        autoListRemoved: true,
      });
    }

    return currentXml;
  });

  zip.file('word/document.xml', updatedXml);
  const outBuf = await zip.generateAsync({ type: 'uint8array' });

  return {
    buffer: outBuf,
    stats: {
      totalParagraphs,
      modifiedParagraphs,
      autoListsRemoved,
      removedOrphans,
    },
    changes,
  };
}

function stripInlineMarkdownForMatching(rawLine: string): string {
  return String(rawLine || '')
    .replace(BIDI_MARKS_RE, '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/^>\s+/, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/<\/?(?:u|b|i|strong|em|mark)\b[^>]*>/gi, '')
    .replace(/^\*\*|\*\*$/g, '')
    .trim();
}

/**
 * Splits raw PDF text into normalized source entries, unwrapping Markdown emphasis cleanly
 * and automatically exploding glued multi-choice lines (`① أحمد شوقي   ② أحمد محرم.`).
 */
export function buildPdfSourceEntries(pdfTextOrLines: string | string[]): PdfSourceEntry[] {
  const rawLines = Array.isArray(pdfTextOrLines)
    ? pdfTextOrLines
    : String(pdfTextOrLines || '').split(/\r?\n/);

  const multiChoiceSplitRe =
    /(?:^|(?<=[\s.،؟:()]))(?:[\u2460-\u2473\u2776-\u2793]\s*|\(\s*(?:هـ|[أابجدهوزحطي]|[٠-٩\d]{1,2}|[a-hA-H])\s*\)\s*|(?:هـ|[أابجدهوزحطي])\s*[)\-–—]\s+|[٠-٩\d]{1,2}[)\-–—]\s+)/g;

  const exploded: string[] = [];
  for (const rLine of rawLines) {
    const trimmed = stripInlineMarkdownForMatching(rLine);
    if (!trimmed || trimmed === '---PAGE_BREAK---') continue;

    const matches = [...trimmed.matchAll(multiChoiceSplitRe)];
    if (matches.length >= 2 && !/﴿/.test(trimmed)) {
      let rem = trimmed;
      const pieces: string[] = [];
      for (let i = matches.length - 1; i >= 0; i--) {
        const idx = matches[i].index || 0;
        const piece = rem.slice(idx).trim();
        rem = rem.slice(0, idx).trim();
        if (piece) pieces.unshift(piece);
      }
      if (rem) exploded.push(rem);
      exploded.push(...pieces);
    } else {
      exploded.push(trimmed);
    }
  }

  const entries: PdfSourceEntry[] = [];
  for (const line of exploded) {
    const parsedChain = extractAllLeadingPrefixes(line);
    const first = parsedChain.prefixes[0] || null;
    const isBracketedQuestion = Boolean(
      parsedChain.prefixes.some((p) => p.category === 'bracketed_question')
    );
    const prefix = parsedChain.combinedPrefix;
    const body = parsedChain.body.trim();
    const isStandaloneHeader = Boolean(
      prefix &&
        !body &&
        (isBracketedQuestion ||
          first?.category === 'question_label' ||
          first?.category === 'ordinal')
    );
    const bodySkeleton = normalizeArabicSkeleton(body);
    const fullSkeleton = normalizeArabicSkeleton(line);
    if (!fullSkeleton) continue;

    entries.push({
      rawLine: line,
      prefix,
      prefixCategory: first ? first.category : null,
      body,
      fullText: line,
      bodySkeleton,
      fullSkeleton,
      isBracketedQuestion,
      isStandaloneHeader,
    });
  }

  return entries;
}

function bigramDiceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) {
    return a === b ? 1 : 0;
  }
  const bigramsA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) || 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const count = bigramsA.get(bg) || 0;
    if (count > 0) {
      intersection++;
      bigramsA.set(bg, count - 1);
    }
  }
  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

function tokenOverlapSimilarity(a: string, b: string): number {
  const tokA = a.split(' ').filter(Boolean);
  const tokB = b.split(' ').filter(Boolean);
  if (tokA.length === 0 || tokB.length === 0) return 0;
  const setB = new Set(tokB);
  let hits = 0;
  for (const t of tokA) {
    if (setB.has(t)) hits++;
  }
  return (2 * hits) / (tokA.length + tokB.length);
}

function computeSkeletonSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const dice = bigramDiceSimilarity(a, b);
  const tok = tokenOverlapSimilarity(a, b);
  return dice * 0.6 + tok * 0.4;
}

const EXOTIC_HEAD_WORD_RE =
  /^(?:س|ج|سؤال|مسألة|مساله|رقم|بند|فقرة|فقره|تدريب|مثال|تمرين|نشاط|نقطة|نقطه|فرع|عنصر|قضية|قضيه|مطلب|اول|ثاني|ثالث|رابع|خامس|q|no|num|item|ex|part|sec)$/i;

function looksLikeExoticPrefixHead(headSkeleton: string, rawHeadSlice: string): boolean {
  if (!headSkeleton || headSkeleton.length > 22) return false;
  if (/\d/.test(headSkeleton)) return true;
  if (/[:.\-)(\[\]\/•❖◈◆◇■□—–=>#]/.test(rawHeadSlice)) return true;
  const tokens = headSkeleton.split(' ').filter(Boolean);
  if (tokens.length === 1 && (tokens[0].length <= 2 || EXOTIC_HEAD_WORD_RE.test(tokens[0]))) {
    return true;
  }
  if (tokens.length === 2 && EXOTIC_HEAD_WORD_RE.test(tokens[0])) {
    return true;
  }
  return false;
}

/**
 * Fallback body-anchor detector: if a Word paragraph still begins with an exotic/unrecognized
 * old numbering prefix (e.g. `Q1 =>`, `رقم ١ :`, `مسألة (٢) -`, `Item #3:`) right before the
 * matched PDF body text, returns the exact character offset in `fullText` where the body starts
 * so the old prefix is 100% erased instead of stacked under the PDF prefix.
 */
function findExoticLeadingPrefixBoundary(
  fullText: string,
  startOffset: number,
  targetBody: string
): number | null {
  const remaining = fullText.slice(startOffset);
  const targetBodySkeleton = normalizeArabicSkeleton(targetBody);
  const remSkeleton = normalizeArabicSkeleton(remaining);
  if (!targetBodySkeleton || targetBodySkeleton.length < 4 || !remSkeleton) return null;
  if (remSkeleton === targetBodySkeleton) return null;

  const remTokens = remSkeleton.split(' ').filter(Boolean);
  const targetTokens = targetBodySkeleton.split(' ').filter(Boolean);
  if (remTokens.length <= targetTokens.length || targetTokens.length === 0) return null;

  const baseSim = computeSkeletonSimilarity(remSkeleton, targetBodySkeleton);
  const maxHeadTokens = Math.min(3, remTokens.length - targetTokens.length);
  const firstTargetToken = targetTokens[0];

  // Collect word token start positions in `remaining`
  const wordMatches = [...remaining.matchAll(/[\p{L}\p{N}]+/gu)];
  if (wordMatches.length <= 1) return null;

  for (let k = 1; k <= maxHeadTokens; k++) {
    const tailSkeleton = remTokens.slice(k).join(' ');
    const tailSim = computeSkeletonSimilarity(tailSkeleton, targetBodySkeleton);
    if (tailSim < 0.88) continue;
    if (tailSim <= baseSim + 0.04 && tailSkeleton !== targetBodySkeleton) continue;

    // Locate the raw character offset corresponding to the k-th normalized token
    let normTokenIdx = 0;
    let boundaryCharIdx = -1;
    for (const wm of wordMatches) {
      const tokNorm = normalizeArabicSkeleton(wm[0]);
      if (!tokNorm) continue;
      const parts = tokNorm.split(' ').filter(Boolean);
      if (normTokenIdx === k && parts[0] === firstTargetToken) {
        boundaryCharIdx = wm.index ?? -1;
        break;
      }
      normTokenIdx += parts.length;
    }

    if (boundaryCharIdx <= 0 || boundaryCharIdx > 28) continue;
    const rawHead = remaining.slice(0, boundaryCharIdx);
    const headSkeleton = remTokens.slice(0, k).join(' ');
    if (looksLikeExoticPrefixHead(headSkeleton, rawHead)) {
      return startOffset + boundaryCharIdx;
    }
  }

  return null;
}

/**
 * MODE B: Synchronizes ANY `.docx` file's numbering to match the original source PDF 100% verbatim!
 * - Erases ALL old Word prefixes (including stacked/double prefixes, `<w:tab/>` separators,
 *   BiDi/NBSP marks, RTL-reversed prefixes, and exotic custom prefixes) BEFORE applying the PDF prefix
 * - Disables both direct `<w:numPr>` and `word/styles.xml` style-inherited auto-numbering
 * - Removes invented orphan labels (like standalone `س٥:` that does not exist in the PDF)
 * - Preserves 100% of original Word formatting, fonts, tables, underlines `<w:u>`, and RTL direction
 */
export async function syncDocxNumberingWithPdf(
  docxBytes: Uint8Array | ArrayBuffer,
  pdfTextOrLines: string | string[],
  options: DocxSyncOptions = {}
): Promise<DocxNumberingOperationResult> {
  const {
    removeInventedOrphans = true,
    stripConflictingAutoLists = true,
    includeTables = false,
    minMatchScore = 0.72,
  } = options;

  const pdfEntries = buildPdfSourceEntries(pdfTextOrLines);
  const zip = await JSZip.loadAsync(docxBytes);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('ملف Word غير صالح: لا يحتوي على word/document.xml.');
  }

  const originalXml = await docXmlFile.async('text');
  const stylesXml = (await zip.file('word/styles.xml')?.async('text')) || null;
  const numberedStyleIds = collectNumberedStyleIds(stylesXml);

  const changes: DocxNumberingChange[] = [];
  let totalParagraphs = 0;
  let modifiedParagraphs = 0;
  let autoListsRemoved = 0;
  let removedOrphans = 0;
  let matchedWithPdf = 0;

  const usedPdfIndices = new Set<number>();
  let pdfCursor = 0;

  // Build quick lookup set of standalone prefixes actually present in the PDF
  const pdfExactStandalonePrefixes = new Set(
    pdfEntries
      .filter((e) => !e.bodySkeleton && e.prefix)
      .map((e) => normalizeArabicSkeleton(e.prefix))
  );

  const findBestPdfMatch = (
    docBodyRaw: string,
    docBodySkeleton: string,
    docFullSkeleton: string
  ): { entry: PdfSourceEntry; idx: number; score: number } | null => {
    if (!docBodySkeleton && !docFullSkeleton) return null;

    let bestIdx = -1;
    let bestScore = 0;

    // Monotone window preference: check forward window first, then fallback scan
    const windowStart = Math.max(0, pdfCursor - 3);
    const windowEnd = Math.min(pdfEntries.length, pdfCursor + 25);

    const evaluateRange = (start: number, end: number) => {
      for (let idx = start; idx < end; idx++) {
        if (usedPdfIndices.has(idx)) continue;
        const entry = pdfEntries[idx];

        let score = 0;
        if (entry.isBracketedQuestion || entry.isStandaloneHeader) {
          // e.g. PDF has `[السؤال الثالث]:` or `السؤال الثالث:`, Word has `السؤال الثالث` or `١- السؤال الثالث`
          score = Math.max(
            computeSkeletonSimilarity(docFullSkeleton, entry.fullSkeleton),
            docBodySkeleton ? computeSkeletonSimilarity(docBodySkeleton, entry.fullSkeleton) : 0
          );
        } else if (entry.bodySkeleton && docBodySkeleton) {
          score = computeSkeletonSimilarity(docBodySkeleton, entry.bodySkeleton);
          // Exotic-prefix tail check: if an unrecognized old prefix precedes the exact PDF body
          if (score < minMatchScore && entry.bodySkeleton.length >= 4) {
            const exoticBoundary = findExoticLeadingPrefixBoundary(docBodyRaw, 0, entry.body);
            if (exoticBoundary !== null) {
              const strippedTailSkel = normalizeArabicSkeleton(docBodyRaw.slice(exoticBoundary));
              const tailScore = computeSkeletonSimilarity(strippedTailSkel, entry.bodySkeleton);
              if (tailScore >= Math.max(minMatchScore, 0.86)) {
                score = Math.max(score, tailScore - 0.01);
              }
            }
          }
        } else {
          score = computeSkeletonSimilarity(docFullSkeleton, entry.fullSkeleton);
        }

        // Small monotone proximity bonus so repeated options align in order
        if (idx >= pdfCursor && idx <= pdfCursor + 6 && score >= minMatchScore) {
          score = Math.min(1.02, score + 0.02);
        }

        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
    };

    evaluateRange(windowStart, windowEnd);
    if (bestScore < minMatchScore) {
      evaluateRange(0, pdfEntries.length);
    }

    if (bestIdx >= 0 && bestScore >= minMatchScore) {
      return { entry: pdfEntries[bestIdx], idx: bestIdx, score: bestScore };
    }
    return null;
  };

  const updatedXml = iterateDocumentParagraphs(originalXml, (pXml, pIdx, insideTable) => {
    totalParagraphs++;
    if (insideTable && !includeTables) return pXml;

    const { spans, fullText } = parseParagraphTextSpans(pXml);
    const trimmed = cleanBidiMarks(fullText);
    if (!trimmed) return pXml;

    // Detect invented standalone prefix-only paragraphs (e.g. orphan `س٥:`) not present in the PDF
    if (
      removeInventedOrphans &&
      STANDALONE_PREFIX_ONLY_RE.test(trimmed) &&
      !pdfExactStandalonePrefixes.has(normalizeArabicSkeleton(trimmed))
    ) {
      removedOrphans++;
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: 'removed_orphan',
        before: trimmed,
        after: '',
      });
      return null;
    }

    // Peel ALL stacked leading prefixes from the Word paragraph so old numbering is never left behind
    const docChain = extractAllLeadingPrefixes(fullText);
    const docBody = docChain.prefixes.length > 0 ? docChain.body.trim() : trimmed;
    const docBodySkeleton = normalizeArabicSkeleton(docBody);
    const docFullSkeleton = normalizeArabicSkeleton(trimmed);

    const best = findBestPdfMatch(
      docChain.prefixes.length > 0 ? docChain.body : fullText,
      docBodySkeleton,
      docFullSkeleton
    );

    if (!best) {
      // Even if unmatched with PDF, prevent double-numbering on paragraphs that have BOTH
      // an active Word auto-list (<w:numPr> or numbered style) AND an explicit literal text prefix!
      if (
        stripConflictingAutoLists &&
        docChain.prefixes.length > 0 &&
        paragraphHasActiveAutoList(pXml, numberedStyleIds)
      ) {
        const strippedList = stripEffectiveNumPrFromParagraph(pXml, numberedStyleIds);
        if (strippedList.removed) {
          autoListsRemoved++;
          modifiedParagraphs++;
          changes.push({
            paragraphIndex: pIdx,
            kind: 'synced',
            before: `[ترقيم تلقائي مزدوج] ${trimmed}`,
            after: trimmed,
            autoListRemoved: true,
          });
          return strippedList.xml;
        }
      }
      return pXml;
    }

    matchedWithPdf++;
    usedPdfIndices.add(best.idx);
    if (best.idx >= pdfCursor) {
      pdfCursor = best.idx + 1;
    }

    const { entry } = best;
    let currentXml = pXml;
    let autoListWasRemoved = false;

    if (stripConflictingAutoLists) {
      const strippedList = stripEffectiveNumPrFromParagraph(currentXml, numberedStyleIds);
      if (strippedList.removed) {
        currentXml = strippedList.xml;
        autoListWasRemoved = true;
        autoListsRemoved++;
      }
    }

    // Re-parse spans if `<w:numPr>` was removed/injected (XML indices shift!)
    const activeSpans = autoListWasRemoved ? parseParagraphTextSpans(currentXml).spans : spans;

    // Case 1: Standalone question header (`السؤال الثالث` / `١- السؤال الثالث` -> `[السؤال الثالث]:`)
    if (entry.isStandaloneHeader && !entry.body) {
      if (trimmed !== entry.prefix) {
        currentXml = replaceParagraphLeadingText(currentXml, activeSpans, fullText.length, entry.prefix);
        modifiedParagraphs++;
        changes.push({
          paragraphIndex: pIdx,
          kind: 'synced',
          before: trimmed,
          after: entry.prefix,
          pdfReference: entry.rawLine,
          autoListRemoved: autoListWasRemoved || undefined,
        });
        return currentXml;
      }
      if (autoListWasRemoved) {
        modifiedParagraphs++;
        changes.push({
          paragraphIndex: pIdx,
          kind: 'synced',
          before: `[ترقيم تلقائي] ${trimmed}`,
          after: trimmed,
          pdfReference: entry.rawLine,
          autoListRemoved: true,
        });
      }
      return currentXml;
    }

    // Case 2: Standard prefixed or unprefixed line — completely erase old prefix chain + any exotic prefix, then apply PDF prefix
    const leadingWs = fullText.match(LEADING_IGN_WS_RE)?.[0].length || 0;
    let replaceLen = docChain.prefixes.length > 0 ? docChain.rawConsumeLength : leadingWs;

    // Exotic-prefix alignment: if an unrecognized old prefix precedes the matched PDF body, absorb it into replaceLen!
    if (entry.body) {
      const exoticBoundary = findExoticLeadingPrefixBoundary(fullText, replaceLen, entry.body);
      if (exoticBoundary !== null && exoticBoundary > replaceLen) {
        replaceLen = exoticBoundary;
      }
    }

    // Final anti-double-prefix safety guard: ensure remaining body never starts with another hidden prefix
    if (entry.prefix) {
      const leftover = extractAllLeadingPrefixes(fullText.slice(replaceLen));
      if (leftover.prefixes.length > 0 && leftover.body.trim().length > 0) {
        replaceLen += leftover.rawConsumeLength;
      }
    }

    const hadConsumedTab = activeSpans.some((s) => s.kind === 'tab' && s.textEnd <= replaceLen);
    const currentPrefix = cleanBidiMarks(fullText.slice(0, replaceLen));
    const targetPrefix = entry.prefix;

    // Rewrite if prefix differs OR if exotic prefix was absorbed OR if a leading <w:tab/> needs cleanup
    if (currentPrefix !== targetPrefix || hadConsumedTab) {
      const remainingBody = fullText.slice(replaceLen);
      const nextPrefixInsert = targetPrefix
        ? remainingBody.trim().length > 0
          ? `${targetPrefix} `
          : targetPrefix
        : '';
      currentXml = replaceParagraphLeadingText(currentXml, activeSpans, replaceLen, nextPrefixInsert);
      const afterText = cleanBidiMarks(`${nextPrefixInsert}${remainingBody}`);
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: 'synced',
        before: trimmed,
        after: afterText,
        pdfReference: entry.rawLine,
        autoListRemoved: autoListWasRemoved || undefined,
      });
      return currentXml;
    }

    if (autoListWasRemoved) {
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: 'synced',
        before: `[ترقيم تلقائي] ${trimmed}`,
        after: trimmed,
        pdfReference: entry.rawLine,
        autoListRemoved: true,
      });
    }

    return currentXml;
  });

  zip.file('word/document.xml', updatedXml);
  const outBuf = await zip.generateAsync({ type: 'uint8array' });

  return {
    buffer: outBuf,
    stats: {
      totalParagraphs,
      modifiedParagraphs,
      autoListsRemoved,
      removedOrphans,
      matchedWithPdf,
    },
    changes,
  };
}

function formatNumberForStyle(style: DocxRestyleTarget, num: number): string {
  const safeNum = Math.max(1, num);
  switch (style) {
    case 'arabic_indic_dash':
      return `${toArabicIndicNumber(safeNum)}-`;
    case 'western_dash':
      return `${safeNum}-`;
    case 'arabic_paren':
      return `(${toArabicIndicNumber(safeNum)})`;
    case 'circled':
      return CIRCLED_NUMS[safeNum - 1] || `(${toArabicIndicNumber(safeNum)})`;
    case 'arabic_letters_paren':
      return `(${ARABIC_CHOICE_LETTERS[(safeNum - 1) % ARABIC_CHOICE_LETTERS.length]})`;
    case 'flatten_auto_lists':
    default:
      return `${toArabicIndicNumber(safeNum)}-`;
  }
}

/**
 * MODE C: Restyles or flattens numbering across ANY `.docx` binary.
 * - `flatten_auto_lists`: materializes Word `<w:numPr>` (and style-inherited auto-lists) into static
 *   visible text so Word never auto-renumbers when copying or editing!
 * - Other styles: strips ALL stacked old prefixes and unifies detected numeric/circled/lettered list
 *   prefixes cleanly into the target format without ever stacking double prefixes.
 */
export async function restyleDocxNumbering(
  docxBytes: Uint8Array | ArrayBuffer,
  targetStyle: DocxRestyleTarget,
  options: DocxRestyleOptions = {}
): Promise<DocxNumberingOperationResult> {
  const { includeTables = false, resetCounterOnHeadings = true } = options;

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

  const changes: DocxNumberingChange[] = [];
  let totalParagraphs = 0;
  let modifiedParagraphs = 0;
  let autoListsRemoved = 0;

  const autoListCounters = new Map<string, number>();
  let sequentialCounter = 0;

  const updatedXml = iterateDocumentParagraphs(originalXml, (pXml, pIdx, insideTable) => {
    totalParagraphs++;
    if (insideTable && !includeTables) return pXml;

    const { spans, fullText } = parseParagraphTextSpans(pXml);
    const trimmed = cleanBidiMarks(fullText);
    if (!trimmed) return pXml;

    if (resetCounterOnHeadings && isHeadingStyleParagraph(pXml)) {
      sequentialCounter = 0;
      autoListCounters.clear();
      return pXml;
    }

    const hasActiveAutoList = paragraphHasActiveAutoList(pXml, numberedStyleIds);
    const effectiveNum = resolveEffectiveNumPr(pXml, numberedStyleMap);

    if (targetStyle === 'flatten_auto_lists') {
      if (!hasActiveAutoList) return pXml;
      const key = effectiveNum?.key || '0:0';
      const numDef = effectiveNum ? numberingDefs.get(`${effectiveNum.numId}:${effectiveNum.ilvl}`) : undefined;
      const baseStart = numDef ? Math.max(1, numDef.start) : 1;
      const nextNum = autoListCounters.has(key) ? autoListCounters.get(key)! + 1 : baseStart;
      autoListCounters.set(key, nextNum);

      const stripped = stripEffectiveNumPrFromParagraph(pXml, numberedStyleIds);
      if (!stripped.removed) return pXml;
      autoListsRemoved++;

      const activeSpans = parseParagraphTextSpans(stripped.xml).spans;
      const existingChain = extractAllLeadingPrefixes(fullText);
      if (existingChain.prefixes.length > 0) {
        modifiedParagraphs++;
        changes.push({
          paragraphIndex: pIdx,
          kind: 'flattened_list',
          before: `[قائمة تلقائية] ${trimmed}`,
          after: trimmed,
          autoListRemoved: true,
        });
        return stripped.xml;
      }

      const staticPrefix = formatFlattenedAutoListPrefix(numDef, nextNum);
      const leadingWs = fullText.match(LEADING_IGN_WS_RE)?.[0].length || 0;
      const nextXml = replaceParagraphLeadingText(stripped.xml, activeSpans, leadingWs, staticPrefix);
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: 'flattened_list',
        before: `[قائمة تلقائية] ${trimmed}`,
        after: `${staticPrefix}${trimmed}`,
        autoListRemoved: true,
      });
      return nextXml;
    }

    // Restyle mode: handle both Word auto-lists (direct or style-inherited) and explicit prefixes
    const chain = extractAllLeadingPrefixes(fullText);

    if (hasActiveAutoList) {
      const stripped = stripEffectiveNumPrFromParagraph(pXml, numberedStyleIds);
      if (stripped.removed) autoListsRemoved++;
      sequentialCounter++;
      const newPrefix = formatNumberForStyle(targetStyle, sequentialCounter);
      const activeSpans = parseParagraphTextSpans(stripped.xml).spans;
      const replaceLen =
        chain.prefixes.length > 0
          ? chain.rawConsumeLength
          : fullText.match(LEADING_IGN_WS_RE)?.[0].length || 0;
      const nextXml = replaceParagraphLeadingText(stripped.xml, activeSpans, replaceLen, `${newPrefix} `);
      const afterText = cleanBidiMarks(`${newPrefix} ${fullText.slice(replaceLen)}`);
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: 'restyled',
        before: `[قائمة تلقائية] ${trimmed}`,
        after: afterText,
        autoListRemoved: true,
      });
      return nextXml;
    }

    if (chain.prefixes.length === 0) {
      return pXml;
    }

    // Keep major headings (`[السؤال الثالث]:`, `السؤال الأول:`) intact during choice/list restyling
    // (unless it's a double-prefixed item like `س١: ١- النص`!)
    if (
      chain.prefixes.length === 1 &&
      (chain.firstCategory === 'question_label' ||
        chain.firstCategory === 'bracketed_question' ||
        chain.firstCategory === 'ordinal')
    ) {
      sequentialCounter = 0;
      return pXml;
    }

    const valueToUse = chain.numericValue || ++sequentialCounter;
    const newPrefix = formatNumberForStyle(targetStyle, valueToUse);
    if (chain.prefixes.length === 1 && newPrefix === chain.combinedPrefix) return pXml;

    const nextXml = replaceParagraphLeadingText(pXml, spans, chain.rawConsumeLength, `${newPrefix} `);
    const afterText = cleanBidiMarks(`${newPrefix} ${fullText.slice(chain.rawConsumeLength)}`);
    modifiedParagraphs++;
    changes.push({
      paragraphIndex: pIdx,
      kind: 'restyled',
      before: trimmed,
      after: afterText,
    });
    return nextXml;
  });

  zip.file('word/document.xml', updatedXml);
  const outBuf = await zip.generateAsync({ type: 'uint8array' });

  return {
    buffer: outBuf,
    stats: {
      totalParagraphs,
      modifiedParagraphs,
      autoListsRemoved,
      removedOrphans: 0,
    },
    changes,
  };
}
