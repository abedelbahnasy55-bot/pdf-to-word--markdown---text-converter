/**
 * Unified Framework-Free Arabic & Bilingual Text Refinement + Strict QA Pipeline.
 * Consumed identically by the Browser Web App, Backend Server, MCP Server, and CLI Batch Runner
 * so offline conversions achieve 100% parity with the main web pipeline.
 */

import {
  protectDiagramBlocks,
  restoreDiagramBlocks,
  stripDiagramsForPlainText,
} from './diagramCore.js';

const ARABIC_PRESENTATION_FORMS = /[\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const ARABIC_LETTER = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const ARABIC_LETTER_GLOBAL = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g;

const DAMAGED_OCR_REPLACEMENTS = [
  // Microsoft proprietary font PUA honorifics -> standard Arabic prose
  [/\uF074/g, ' (رضي الله عنه) '],
  [/\uF072/g, ' (صلى الله عليه وسلم) '],
  [/\uF073/g, ' (عليه السلام) '],
  [/\uF075/g, ' (رحمه الله) '],
  [/\uF076/g, ' (عز وجل) '],
  [/\uFDFA/g, ' صلى الله عليه وسلم '],
  [/\uFDFB/g, ' جل جلاله '],
  [/\uFDF0/g, ' صلعم '],
  [/\uFDF1/g, ' عليه السلام '],
  [/\uFDFD/g, ' بسم الله الرحمن الرحيم '],

  // Specific OCR artifacts and corrupted Latin/Arabic transitions
  [/يفid/g, 'يفيد'],
  [/الحكم\);/g, 'الحكم)؛'],
  [/([\u0621-\u064A])؛([a-zA-Z])/g, '$1؛ $2'],

  // Mojibake and encoding corruption (windows-1256 / UTF-8 misinterpretation)
  [/Ø§Ù„/g, 'ال'],
  [/Ø£Ù/g, 'أ'],
  [/Ø¥Ù/g, 'إ'],
  [/Ù ÙŠ/g, 'في'],
  [/Ù…Ù†/g, 'من'],
  [/Ø¹Ù„Ù‰/g, 'على'],
  [/Ù‡Ø°Ø§/g, 'هذا'],
  [/Ø§Ù„Ù„Ù‡/g, 'الله'],
  [/Ø±Ø¶ÙŠ/g, 'رضي'],
  [/Ø¹Ù†Ù‡/g, 'عنه'],
  [/ØµÙ„Ù‰/g, 'صلى'],
  [/Ø¹Ù„ÙŠÙ‡/g, 'عليه'],
  [/ÙˆØ³Ù„Ù…/g, 'وسلم'],
  [/Ø¨Ù†/g, 'بن'],
  [/Ø¹Ø¨Ø¯/g, 'عبد'],

  // Inverted / misplaced punctuation inside Arabic passages (same line only)
  [/([\u0621-\u064A])[ \t]*\?[ \t]*([\u0621-\u064A])/g, '$1؟ $2'],
  [/([\u0621-\u064A])[ \t]*;([\u0621-\u064A])/g, '$1؛ $2'],
  [/([\u0621-\u064A])[ \t]*,([\u0621-\u064A])/g, '$1، $2'],
  [/([\u0621-\u064A])[ \t]*\?$/gm, '$1؟'],
  [/([\u0621-\u064A])[ \t]*;$/gm, '$1؛'],
  [/([\u0621-\u064A])[ \t]*,$/gm, '$1،'],

  // Common broken OCR character confusions strictly inside Arabic words (never across spaces or Markdown table pipes)
  [/([\u0621-\u064A])l([\u0621-\u064A])/g, '$1ا$2'],
  [/([\u0621-\u064A])1([\u0621-\u064A])/g, '$1ا$2'],
  [/([\u0621-\u064A])0([\u0621-\u064A])/g, '$1ه$2'],
  [/([\u0621-\u064A])\|([\u0621-\u064A])/g, '$1ا$2'],

  // Excessive kashida / stretching
  [/ـ{2,}/g, 'ـ'],

  // Orphaned Arabic diacritics floating on horizontal whitespace (never delete newlines after ---PAGE_BREAK---)
  [/[ \t]+([\u064B-\u065F\u0670])/g, '$1'],

  // Repair inverted RTL text-layer choice parentheses like )أ( or )1( BEFORE collapsing inner bracket spaces
  [/(^|[\s.،؟:])\)\s*(هـ|[أابجدهوزحط]|[٠-٩\d]{1,2}|[a-dA-D])\s*\((?=\s|$)/gm, '$1($2)'],

  // Spacing inside quotes & brackets
  [/«\s+/g, '«'],
  [/\s+»/g, '»'],
  [/\(\s+/g, '('],
  [/\s+\)/g, ')'],

  // Clean zero-width, BIDI isolate/override controls, and replacement glyphs
  [/[\u200B\u200C\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\uFFFD]/g, ''],

  // Collapse accidentally stacked duplicate Arabic diacritics (e.g. double fatha/kasra/damma/shadda)
  [/([\u064B-\u0652\u0670])\1+/g, '$1'],

  // Repeated garbage punctuation
  [/\?{2,}/g, '؟'],
  [/؛{2,}/g, '؛'],
  [/،{2,}/g, '،'],
  [/_{3,}/g, '___'],
  [/\.{6,}/g, '...'],
];

const COMPATIBILITY_LIGATURES_AND_FULLWIDTH = /[\uFB00-\uFB06\uFF01-\uFF5E]/g;
const RESIDUAL_PUA_GLYPHS = /[\uE000-\uF8FF]/g;

export function toStandardArabicCore(text) {
  if (!text) return text || '';
  const { masked, vault } = protectDiagramBlocks(text);
  let cleaned = masked
    .replace(ARABIC_PRESENTATION_FORMS, (char) => char.normalize('NFKC'))
    .replace(COMPATIBILITY_LIGATURES_AND_FULLWIDTH, (char) => char.normalize('NFKC'));
  for (const [pattern, replacement] of DAMAGED_OCR_REPLACEMENTS) {
    cleaned = cleaned.replace(pattern, replacement);
  }
  // Strip any residual unmapped Private Use Area glyphs after known Microsoft honorifics (\uF072-\uF076) have been mapped
  cleaned = cleaned.replace(RESIDUAL_PUA_GLYPHS, '');
  return restoreDiagramBlocks(cleaned, vault);
}

/**
 * Deterministic Arabic & bilingual text-layer quality gate for digital PDF extraction.
 * Rejects PUA-corrupted, replacement-heavy, disconnected-letter, or reversed-Arabic text layers
 * (e.g. "ةسردملا", "باتكلا", "ا ل ك ت ا ب") so callers cleanly escalate to Vision OCR instead of
 * emitting silently garbled text.
 */
export function assessExtractedTextQualityCore(rawText) {
  const text = typeof rawText === 'string' ? rawText : '';
  const nonWsChars = text.replace(/\s+/g, '');
  const totalNonWs = nonWsChars.length;

  if (totalNonWs < 40) {
    return {
      acceptable: false,
      score: 0,
      reason: 'insufficient_text',
      metrics: {
        nonWhitespaceChars: totalNonWs,
        puaRatio: 0,
        replacementRatio: 0,
        isolatedLetterRatio: 0,
        leadingTaaMarbutaCount: 0,
        reversedAlEndingCount: 0,
        normalAlStartCount: 0,
      },
    };
  }

  // Count PUA excluding known mapped honorifics (\uF072-\uF076)
  const puaMatches = nonWsChars.match(/[\uE000-\uF071\uF077-\uF8FF]/g) || [];
  const puaRatio = puaMatches.length / totalNonWs;

  const replacementMatches = nonWsChars.match(/[\uFFFD\x00-\x08\x0B\x0C\x0E-\x1F]/g) || [];
  const replacementRatio = replacementMatches.length / totalNonWs;

  const presFormMatches = nonWsChars.match(ARABIC_PRESENTATION_FORMS) || [];
  const presFormRatio = presFormMatches.length / totalNonWs;

  // Normalize presentation forms for linguistic inspection without hiding PUA/replacement counts
  const normalized = text.replace(ARABIC_PRESENTATION_FORMS, (c) => c.normalize('NFKC'));
  const arabicChars = (normalized.match(ARABIC_LETTER_GLOBAL) || []).length;

  const tokens = normalized
    .split(/\s+/)
    .map((t) => t.replace(/^[.,:;؛،؟?!()[\]{}«»"'ـ\-–—]+|[.,:;؛،؟?!()[\]{}«»"'ـ\-–—]+$/g, ''))
    .filter(Boolean);
  const arabicTokens = tokens.filter((t) => ARABIC_LETTER.test(t));

  let isolatedLetterCount = 0;
  let leadingTaaMarbutaCount = 0;
  let reversedAlEndingCount = 0;
  let normalAlStartCount = 0;

  const VALID_LA_ENDING_WORDS = new Set([
    'فعلا', 'مثلا', 'أولا', 'ثانيا', 'قليلا', 'طويلا', 'كاملا', 'جميلا', 'فضلا', 'أصلا',
    'رجلا', 'عملا', 'رسولا', 'سبيلا', 'عاجلا', 'أهلا', 'سهلا', 'مهلا', 'ليلا', 'كلا',
    'إلا', 'لئلا', 'ألا', 'بلا', 'فلا', 'ولا', 'حلا', 'بدلا', 'مثالا', 'سؤالا', 'فعالا',
    'حالا', 'مالا', 'قالا', 'أمثالا', 'رجالا', 'أعمالا', 'أفعالا', 'أقوالا', 'طوالا',
  ]);

  for (const tok of arabicTokens) {
    const bare = tok.replace(/[\u064B-\u065F\u0670]/g, '');
    if (/^[\u0621-\u064A]$/.test(bare)) {
      isolatedLetterCount++;
    }
    if (/^ة[\u0621-\u064A]{2,}$/.test(bare)) {
      leadingTaaMarbutaCount++;
    }
    if (/^(?:و|ف|ب|ك|ل)?ال[\u0621-\u064A]{2,}/.test(bare)) {
      normalAlStartCount++;
    }
    if (/^[\u0621-\u064A]{3,}لا$/.test(bare) && !VALID_LA_ENDING_WORDS.has(bare)) {
      reversedAlEndingCount++;
    }
  }

  const isolatedLetterRatio = arabicTokens.length > 0 ? isolatedLetterCount / arabicTokens.length : 0;

  let reason = 'ok';
  let acceptable = true;
  let score = 100;

  if (puaRatio > 0.04) {
    acceptable = false;
    reason = 'pua_font_corruption';
    score = Math.max(0, Math.round((1 - puaRatio * 5) * 60));
  } else if (replacementRatio > 0.03) {
    acceptable = false;
    reason = 'replacement_or_control_corruption';
    score = Math.max(0, Math.round((1 - replacementRatio * 6) * 60));
  } else if (arabicChars >= 25 && arabicTokens.length >= 12 && isolatedLetterRatio > 0.38) {
    acceptable = false;
    reason = 'disconnected_arabic_letters';
    score = Math.max(0, Math.round((1 - isolatedLetterRatio) * 70));
  } else if (
    arabicChars >= 20 &&
    (leadingTaaMarbutaCount >= 3 ||
      (leadingTaaMarbutaCount >= 2 && arabicTokens.length >= 6 && leadingTaaMarbutaCount / arabicTokens.length >= 0.04) ||
      (reversedAlEndingCount >= 3 && reversedAlEndingCount > normalAlStartCount * 2) ||
      (presFormRatio > 0.15 && (leadingTaaMarbutaCount >= 1 || reversedAlEndingCount >= 2)))
  ) {
    acceptable = false;
    reason = 'reversed_arabic_text_layer';
    score = 15;
  }

  return {
    acceptable,
    score,
    reason,
    metrics: {
      nonWhitespaceChars: totalNonWs,
      puaRatio: Number(puaRatio.toFixed(4)),
      replacementRatio: Number(replacementRatio.toFixed(4)),
      isolatedLetterRatio: Number(isolatedLetterRatio.toFixed(4)),
      leadingTaaMarbutaCount,
      reversedAlEndingCount,
      normalAlStartCount,
    },
  };
}

export function countArabicCharactersCore(text) {
  if (!text) return 0;
  return (text.match(ARABIC_LETTER_GLOBAL) || []).length;
}

export function countLatinCharactersCore(text) {
  if (!text) return 0;
  return (text.match(/[a-zA-Z]/g) || []).length;
}

export function isRightToLeftTextCore(text) {
  if (!text) return false;
  const arabic = countArabicCharactersCore(text);
  const latin = countLatinCharactersCore(text);
  if (arabic === 0) return false;
  return arabic >= latin * 0.3;
}

export function containsArabicCore(text) {
  if (!text) return false;
  return ARABIC_LETTER.test(text);
}

const POETRY_NON_VERSE_PREFIX_RE =
  /^(?:س\s*[٠-٩\d]*[:.\-)–—]|ج\s*[٠-٩\d]*[:.\-)–—]|السؤال\b|أكمل\b|اختر\b|علل\b|بم\b|ما\s|اذكر\b|وضح\b|بين\b|ضع\b|صوب\b|أعرب\b|استخرج\b|هات\b|قارن\b|تخير\b|أجب\b|قال\s+(?:تعالى|الله|رسول|النبي|الشاعر))/;

/**
 * Single authoritative two-hemistich Arabic poetry couplet parser shared by
 * EditorialMarkdownRenderer (web preview) and typographyDocxCore (Word export).
 *
 * Supports:
 * - Explicit dividers: `***`, `◈`, `❖`, `❀`, `✦`
 * - Bolded couplets: `**صدر البيت   ***   عجز البيت**`
 * - Optional leading verse numbers: `١- صدر البيت   ***   عجز البيت`, `(١) ...`
 * - Classical dotted/dash/slash dividers (` ... `, ` .. `, ` — `, ` / `) when both
 *   sides are genuine Arabic hemistichs (strictly excluding questions, Quran, blanks, and prose)
 * - Wide tab or 5+ space hemistich separation
 */
export function parseArabicPoetryLineCore(rawLine) {
  if (!rawLine || typeof rawLine !== 'string') return null;
  const line = rawLine.trim();
  if (
    !line ||
    line.startsWith('#') ||
    line.startsWith('>') ||
    line.startsWith('|') ||
    line.startsWith('```') ||
    /^(\*{3,}|-{3,}|_{3,})$/.test(line)
  ) {
    return null;
  }

  let text = line;
  let wrappedBold = false;
  if (/^\*\*[^*]/.test(line) && /[^*]\*\*$/.test(line)) {
    text = line.slice(2, -2).trim();
    wrappedBold = true;
  }

  // Extract optional leading verse number (`١- `, `1. `, `(١) `, `[٢] `)
  let verseNumber = '';
  let body = text;
  const verseNumMatch = text.match(
    /^((?:\(\s*[٠-٩\d]{1,3}\s*\)|\[\s*[٠-٩\d]{1,3}\s*\]|[٠-٩\d]{1,3}[.\-)–—]))\s+(.+)$/
  );
  if (verseNumMatch) {
    verseNumber = verseNumMatch[1].trim();
    body = verseNumMatch[2].trim();
    if (!wrappedBold && /^\*\*[^*]/.test(body) && /[^*]\*\*$/.test(body)) {
      body = body.slice(2, -2).trim();
      wrappedBold = true;
    }
  }

  // 1. Explicit ornamental / triple-asterisk dividers (`***`, `◈`, `❖`, `❀`, `✦`)
  const explicitMatch = body.match(
    /^([^\n|]{3,240}?)\s+(\*\*\*|◈|❖|❀|✦)\s+([^\n|]{3,240}?)$/
  );
  if (
    explicitMatch &&
    ARABIC_LETTER.test(explicitMatch[1]) &&
    ARABIC_LETTER.test(explicitMatch[3]) &&
    !(!wrappedBold && /^[-*+]\s+/.test(body) && /\*/.test(explicitMatch[1] + explicitMatch[3]))
  ) {
    const rightRaw = explicitMatch[1].trim();
    const leftRaw = explicitMatch[3].trim();
    return {
      right: wrappedBold ? `**${rightRaw}**` : rightRaw,
      divider: explicitMatch[2],
      left: wrappedBold ? `**${leftRaw}**` : leftRaw,
      ...(verseNumber ? { verseNumber } : {}),
    };
  }

  // 2. Classical book separators (` ... `, ` .. `, ` — `, ` / `) with strict anti-prose & anti-header guards
  const POETRY_METADATA_OR_HEADER_RE =
    /(?:الامتحان|امتحان|اختبار|بوكليت|الدور\s+(?:الأول|الثاني)|القسم\s+(?:الأدبي|العلمي)|الشهادة\s+(?:الثانوية|الإعدادية|الابتدائية)|الثانوية\s+الأزهرية|الزمان|ساعتان|نموذج\s+(?:إجابة|امتحان|اختبار)|إجابات|مراجعة\s+نهائية|الفصل\s+الدراسي|الصف\s+(?:الأول|الثاني|الثالث)|أدب\s+ونصوص|نصوص\s+ومطالعة|التجريبي)/;
  const POETRY_PROSE_FILL_BLANK_START_RE =
    /^(?:شارك|يعد|تعد|يُعد|تُعد|يعتبر|تعتبر|حاول|انتقل|أطلق|لقب|اتخذ|كان\s+الشاعر|تأثر|اهتم|تطورت|أصلح|من\s+(?:أمثلة|خصائص|أبرز|أهم|أشهر|سمات|مظاهر|عوامل|أسباب)|الغرض\s+من|قائل\s+البيت|استعار|تأسست|أنشئت|نشأت|بدأت|ازدهر|ازدهرت|ألف|ولد|توفي|المراد\s+ب|معنى\s+كلمة|مضاد\s+كلمة|جمع\s+كلمة|مفرد\s+كلمة|في\s+قوله|علاقة\s+قوله|نوع\s+الأسلوب|الخيال\s+في|المحسن\s+البديعي)\b/;
  const POETRY_YEAR_RE = /(?:[١٢][٠-٩]{3}\s*[مهـ]|(?:19|20)\d{2}\s*[مهـ]?)/;
  const DANGLING_PREPOSITION_END_RE =
    /(?:^|\s)(?:إلى|في|من|عن|على|مع|بين|نحو|حول|عند|منذ|حتى|بـ|لـ)$/;

  if (
    !line.startsWith('-') &&
    !line.startsWith('*') &&
    !line.startsWith('+') &&
    !POETRY_NON_VERSE_PREFIX_RE.test(body) &&
    !POETRY_METADATA_OR_HEADER_RE.test(body) &&
    !POETRY_PROSE_FILL_BLANK_START_RE.test(body) &&
    !POETRY_YEAR_RE.test(body) &&
    !/:/.test(body) &&
    !/[؟?]$/.test(body) &&
    !/[﴿﴾$`()\[\]«»"“”0-9٠-٩]|https?:\/\//.test(body)
  ) {
    const softMatch = body.match(
      /^([\u0600-\u06FF<][^|\n]{7,120}?)[ \t]+(\.{2,3}|—|\/)[ \t]+([\u0600-\u06FF<][^|\n]{7,120}?)$/
    );
    if (softMatch) {
      const rightSide = softMatch[1].trim();
      const dividerToken = softMatch[2];
      const leftSide = softMatch[3].trim();
      const hasSecondaryDivider =
        /\.{2,}|—|[ \t]+\/[ \t]+/.test(rightSide) ||
        /\.{2,}|—|[ \t]+\/[ \t]+/.test(leftSide);
      const isEllipsisDivider = dividerToken === '..' || dividerToken === '...';
      const rightNoDiac = rightSide.replace(/[\u064B-\u065F\u0670]/g, '');
      const leftNoDiac = leftSide.replace(/[\u064B-\u065F\u0670]/g, '');
      const rightArabicWords = (rightNoDiac.match(/[\u0621-\u064A]{2,}/g) || []).length;
      const leftArabicWords = (leftNoDiac.match(/[\u0621-\u064A]{2,}/g) || []).length;
      const balancedLengthRatio =
        Math.max(rightNoDiac.length, leftNoDiac.length) /
        Math.max(1, Math.min(rightNoDiac.length, leftNoDiac.length));
      // Both hemistichs must be balanced multi-word Arabic verses, never exam headers or fill-in-blanks
      if (
        !hasSecondaryDivider &&
        !(isEllipsisDivider && (/\.\s*$/.test(leftSide) || DANGLING_PREPOSITION_END_RE.test(rightNoDiac))) &&
        rightArabicWords >= 2 &&
        leftArabicWords >= 2 &&
        rightNoDiac.length >= 12 &&
        leftNoDiac.length >= 12 &&
        balancedLengthRatio <= 2.15 &&
        !/\.{4,}|_{3,}/.test(body) &&
        !/[،؛.]\s*$/.test(rightSide)
      ) {
        return {
          right: wrappedBold ? `**${rightSide}**` : rightSide,
          divider: '✦',
          left: wrappedBold ? `**${leftSide}**` : leftSide,
          ...(verseNumber ? { verseNumber } : {}),
        };
      }
    }
  }

  // 3. Wide tab or 5+ space hemistich separation
  if (
    !/^[-*+>]/.test(body) &&
    !/^[سج]\s*[٠-٩\d]*[:.\-)]/.test(body) &&
    !(verseNumber === '' && /^[\d٠-٩]/.test(line))
  ) {
    const spacedMatch = body.match(
      /^([\u0600-\u06FF][^\t]{5,200}?)(?:\t|\s{5,})([\u0600-\u06FF].{5,200})$/
    );
    if (spacedMatch) {
      const rightRaw = spacedMatch[1].trim();
      const leftRaw = spacedMatch[2].trim();
      return {
        right: wrappedBold ? `**${rightRaw}**` : rightRaw,
        divider: '',
        left: wrappedBold ? `**${leftRaw}**` : leftRaw,
        ...(verseNumber ? { verseNumber } : {}),
      };
    }
  }

  return null;
}

/**
 * Normalizes Arabic & bilingual brackets, guillemets («...»), parentheses ((...)) / (...),
 * square brackets [...], ornamental Quranic brackets ﴿...﴾, and BiDi punctuation spacing.
 *
 * Strictly protects fenced code blocks, inline code, URLs, Markdown links, HTML tags,
 * KaTeX math ($...$ / $$...$$), and Markdown tables so STEM/code syntax is NEVER corrupted.
 */
export function normalizeBracketsAndPunctuationCore(markdown) {
  if (!markdown || typeof markdown !== 'string') return markdown || '';

  const held = [];
  const hold = (seg) => {
    const token = `__BRACKET_HOLD_${held.length}__`;
    held.push(seg);
    return token;
  };

  let text = markdown.replace(
    /(```[\s\S]*?```|\$\$[\s\S]*?\$\$|(?<!\$)\$(?!\$)[^\$\n]+?\$(?!\$)|`[^`\n]+`|<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s[^>]*)?>|https?:\/\/[^\s)]+|\[[^\]]+\]\([^)]+\)|\[\^[^\]]+\]|\[[ xX]\])/g,
    (m) => hold(m)
  );

  // 1. Repair mismatched ornamental Quranic brackets around Arabic text: `﴿... )` or `( ...﴾`
  text = text.replace(/﴿([^﴾\n()]{3,260}?)\)/g, (full, inner) =>
    ARABIC_LETTER.test(inner) ? `﴿${inner.trim()}﴾` : full
  );
  text = text.replace(/\(([^()\n﴿﴾]{3,260}?)﴾/g, (full, inner) =>
    ARABIC_LETTER.test(inner) ? `﴿${inner.trim()}﴾` : full
  );

  // 2. Guarded `{...}` -> `﴿...﴾` strictly for Arabic Quranic/citation text (never math/code/JSON)
  text = text.replace(/(?<!\\)\{([^{}\n$\\=;":]{3,260})\}/g, (full, inner) => {
    if (!ARABIC_LETTER.test(inner)) return full;
    if (/[A-Za-z0-9_]+\s*[:=]/.test(inner)) return full;
    return `﴿${inner.trim()}﴾`;
  });

  // 3. Remove extraneous inner spaces inside brackets, guillemets, and ornamental brackets
  text = text
    .replace(/«[ \t]+/g, '«')
    .replace(/[ \t]+»/g, '»')
    .replace(/﴿[ \t]+/g, '﴿')
    .replace(/[ \t]+﴾/g, '﴾')
    .replace(/\(\([ \t]+/g, '((')
    .replace(/[ \t]+\)\)/g, '))')
    .replace(/\([ \t]+(?=[^\s)])/g, '(')
    .replace(/(?<=[^\s(])[ \t]+\)/g, ')')
    .replace(/\[[ \t]+(?=[^\s\]])/g, '[')
    .replace(/(?<=[^\s\[])[ \t]+\]/g, ']');

  // 4. Restore missing outer space between Arabic words and opening/closing brackets
  text = text
    .replace(/([\u0621-\u064A\u0671-\u06D3])([«﴿])/g, '$1 $2')
    .replace(/([»﴾])([\u0621-\u064A\u0671-\u06D3])/g, '$1 $2')
    .replace(/([\u0621-\u064A\u0671-\u06D3])\((?=[\u0621-\u064A\u0671-\u06D3\d٠-٩])/g, '$1 (')
    .replace(/\)([\u0621-\u064A\u0671-\u06D3])/g, ') $1');

  // 5. Remove stray spaces before Arabic punctuation (never touching ellipsis `...`, tables, or horizontal rules)
  text = text
    .replace(/([\u0621-\u064A\u0671-\u06D3\u064B-\u065F\u0670»﴾)\]])[ \t]+([،؛؟!:])/g, '$1$2')
    .replace(/([\u0621-\u064A\u0671-\u06D3\u064B-\u065F\u0670»﴾)])[ \t]+\.(?!\.)/g, '$1.')
    // Ensure a single space after Arabic comma/semicolon/question mark when directly touching text or opening bracket
    .replace(/([،؛؟])(?=[\u0621-\u064A\u0671-\u06D3«(﴿])/g, '$1 ');

  return text.replace(/__BRACKET_HOLD_(\d+)__/g, (_, i) => held[Number(i)] || '');
}

/**
 * Unwraps fake math equations ($...$, \text{...}) into plain text while leaving real math intact.
 */
export function unwrapFakeMathCore(text) {
  if (!text) return '';
  let result = text
    .replace(/\\text\{([^}]+)\}/g, '$1')
    .replace(/\\mathbf\{([^}]+)\}/g, '$1')
    .replace(/\\mathrm\{([^}]+)\}/g, '$1')
    .replace(/\\underline\{([^}]+)\}/g, '<u>$1</u>')
    .replace(/(?:[^\s<>][\u064B-\u065F\u0670]*[\u0332\u0333]+[\u064B-\u065F\u0670]*)+/g, (m) => {
      const clean = m.replace(/[\u0332\u0333]/g, '');
      return clean.trim() ? `<u>${clean}</u>` : clean;
    })
    .replace(/\$([\u0600-\u06FF\s٪%٠-٩]+)\$/g, '$1');

  // Unwrap single-$ blocks that contain no mathematical operators (e.g. $أ$, $٣٤٪$, $PDF$)
  result = result.replace(/(?<!\$)\$([^\$\n]+?)\$(?!\$)/g, (full, inner) => {
    const trimmed = inner.trim();
    const hasMathOperators =
      /[\^_\\]|[\+\*\/\=<>±×÷≤≥≠≈∑∫√]|\\(?:frac|sqrt|times|pm|approx|le|ge|neq|sum|int|sin|cos|tan|pi|alpha|beta|theta|gamma|delta|sigma|infty|parallel)/.test(
        trimmed
      );
    return hasMathOperators ? full : trimmed;
  });

  return result;
}

/**
 * Removes running page headers/footers repeating across >= 50% of pages separated by ---PAGE_BREAK---.
 */
export function pruneRunningHeadersCore(markdown) {
  if (!markdown || !markdown.includes('---PAGE_BREAK---')) {
    return markdown || '';
  }

  const pages = markdown.split(/---PAGE_BREAK---/);
  if (pages.length <= 2) return markdown;

  const topCandidates = {};
  const bottomCandidates = {};

  for (const page of pages) {
    const lines = page
      .trim()
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length >= 4) {
      for (let i = 0; i < Math.min(2, lines.length); i++) {
        const norm = lines[i].replace(/[٠-٩\d\s\-_–—]/g, '');
        if (norm.length >= 6) topCandidates[norm] = (topCandidates[norm] || 0) + 1;
      }
      for (let i = Math.max(0, lines.length - 2); i < lines.length; i++) {
        const norm = lines[i].replace(/[٠-٩\d\s\-_–—]/g, '');
        if (norm.length >= 6) bottomCandidates[norm] = (bottomCandidates[norm] || 0) + 1;
      }
    }
  }

  const threshold = Math.max(2, Math.floor(pages.length * 0.5));
  const running = new Set();
  for (const [k, v] of Object.entries(topCandidates)) {
    if (v >= threshold) running.add(k);
  }
  for (const [k, v] of Object.entries(bottomCandidates)) {
    if (v >= threshold) running.add(k);
  }

  if (running.size === 0) return markdown;

  const cleanedPages = pages.map((page) => {
    const lines = page.split('\n');
    return lines
      .filter((line, idx) => {
        const norm = line.trim().replace(/[٠-٩\d\s\-_–—]/g, '');
        const nearEdge = idx < 3 || idx >= lines.length - 3;
        return !(nearEdge && running.has(norm));
      })
      .join('\n');
  });

  return cleanedPages.join('\n\n---PAGE_BREAK---\n\n');
}

/**
 * Expands glued multi-choice lines (-1 ... -2 ..., أ- ... ب- ... ج- ... د- ..., or (أ) ... (ب) ...)
 * vertically onto discrete lines in exact order.
 */
export function explodeMultipleChoicesCore(text) {
  if (!text) return '';
  const lines = text.split('\n');
  const result = [];
  const multiChoicePattern =
    /(?:^|(?<=[\s.،؟:()]))(?:[\u2460-\u2473\u2776-\u2793]\s*|-[٠-٩\d]{1,2}\s+|[٠-٩\d]{1,2}[-\)–—]\s+|\(\s*(?:هـ|[أابجدهوزحط]|[٠-٩\d]{1,2}|[a-dA-D])\s*\)\s*|(?:هـ|[أابجدهوزحط])(?:\s*[-\)–—]|\s+[-–—])\s+|[a-dA-D][-\)–—]\s+)/g;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('|') || line.startsWith('#') || /\*\*\*/.test(line)) {
      result.push(rawLine);
      continue;
    }
    const protectedSpans = [];
    for (const pm of line.matchAll(/﴿[^﴾\n]+﴾|\$\$[^$\n]+\$\$|\$[^$\n]+\$|`[^`\n]+`|\[[^\]\n]+\]|\(\s*[+-]?\s*[٠-٩\dأابجدهوسصع]+[+-]?\s*[،,]\s*[+-]?\s*[٠-٩\dأابجدهوسصع]+[+-]?(?:\s*[،,]\s*[+-]?\s*[٠-٩\dأابجدهوسصع]+[+-]?)?\s*\)|=\s*-\s*[٠-٩\d]+/g)) {
      protectedSpans.push([pm.index || 0, (pm.index || 0) + pm[0].length]);
    }
    const isInsideProtected = (idx) => protectedSpans.some(([s, e]) => idx >= s && idx < e);
    const matches = [...line.matchAll(multiChoicePattern)].filter(
      (m) => !isInsideProtected(m.index || 0)
    );
    if (matches.length >= 2) {
      let remaining = line;
      const pieces = [];
      for (let i = matches.length - 1; i >= 0; i--) {
        const matchIndex = matches[i].index || 0;
        const piece = remaining.slice(matchIndex).trim();
        remaining = remaining.slice(0, matchIndex).trim();
        pieces.unshift(piece);
      }
      if (remaining) result.push(remaining);
      for (const p of pieces) {
        if (!p) continue;
        // Preserve `- 1 ...` style specifically for legacy hyphen-prefixed numbers (`-1 ...`)
        if (/^-\s*[٠-٩\d]{1,2}\b/.test(p)) {
          result.push(`- ${p.replace(/^[-–—]\s*/, '')}`);
        } else {
          result.push(p);
        }
      }
    } else {
      result.push(rawLine);
    }
  }
  return result.join('\n');
}

const MCQ_CHOICE_LINE_RE =
  /^(?:\*\*)?(?:\(\s*(أ|ا|ب|ج|د|هـ|[a-dA-D])\s*\)|(أ|ا|ب|ج|د|هـ|[a-dA-D])\s*[)\-–—.])(?:\*\*)?\s+\S/;

function extractMcqChoiceLetter(line) {
  const trimmed = (line || '').trim();
  const m = trimmed.match(MCQ_CHOICE_LINE_RE);
  if (!m) return null;
  const raw = (m[1] || m[2] || '').trim();
  if (raw === 'ا') return 'أ';
  if (/^[A-D]$/.test(raw)) return raw.toLowerCase();
  return raw;
}

/**
 * Complete MCQ structural normalizer:
 * 1. Repairs inverted text-layer parentheses: `)أ(` -> `(أ)`, `)ب(` -> `(ب)`, `)ج(` -> `(ج)`, `)د(` -> `(د)`, `)١(` -> `(١)`
 * 2. Explodes glued single-line choices onto discrete vertical lines
 * 3. Reorders flipped 2x2 RTL/LTR choice grids `(أ) ... (ج) ... (ب) ... (د)` -> `(أ) (ب) (ج) (د)` (and a/c/b/d -> a/b/c/d)
 */
export function normalizeMcqStructureCore(markdown) {
  if (!markdown || typeof markdown !== 'string') return markdown || '';
  const { masked, vault } = protectDiagramBlocks(markdown);

  // Protect code fences, inline code, and math spans before fixing inverted text-layer choice parens
  const held = [];
  let text = masked.replace(
    /(```[\s\S]*?```|\$\$[\s\S]*?\$\$|(?<!\$)\$(?!\$)[^\$\n]+?\$(?!\$)|`[^`\n]+`)/g,
    (m) => {
      const id = `__MCQ_HOLD_${held.length}__`;
      held.push(m);
      return id;
    }
  );

  // 1. Repair inverted text-layer parentheses `)أ(` -> `(أ)`, `)١(` -> `(١)` (skipping pipe table rows)
  text = text
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('|')) return line;
      return line.replace(
        /(^|[\s.،؟:])\)\s*(هـ|[أابجدهوزحط]|[٠-٩\d]{1,2}|[a-dA-D])\s*\((?=\s|$|[أ-يA-Za-z٠-٩\d])/g,
        '$1($2)'
      );
    })
    .join('\n');

  // 2. Explode glued inline MCQ choices onto separate vertical lines
  text = explodeMultipleChoicesCore(text);

  // 3. Reorder flipped 2x2 MCQ grids: (أ) (ج) (ب) (د) -> (أ) (ب) (ج) (د), and (a) (c) (b) (d) -> (a) (b) (c) (d)
  const lines = text.split('\n');
  const nextNonEmptyIdx = (start) => {
    for (let k = start; k < lines.length; k++) {
      if (lines[k].trim()) return k;
    }
    return -1;
  };

  let idx = 0;
  while (idx < lines.length) {
    const l0 = extractMcqChoiceLetter(lines[idx]);
    if (l0 === 'أ' || l0 === 'a') {
      const i1 = nextNonEmptyIdx(idx + 1);
      const i2 = i1 >= 0 ? nextNonEmptyIdx(i1 + 1) : -1;
      const i3 = i2 >= 0 ? nextNonEmptyIdx(i2 + 1) : -1;
      if (i1 >= 0 && i2 >= 0 && i3 >= 0 && i3 - idx <= 6) {
        const l1 = extractMcqChoiceLetter(lines[i1]);
        const l2 = extractMcqChoiceLetter(lines[i2]);
        const l3 = extractMcqChoiceLetter(lines[i3]);
        const isFlippedAr = l0 === 'أ' && l1 === 'ج' && l2 === 'ب' && l3 === 'د';
        const isFlippedEn = l0 === 'a' && l1 === 'c' && l2 === 'b' && l3 === 'd';
        if (isFlippedAr || isFlippedEn) {
          const tmp = lines[i1];
          lines[i1] = lines[i2];
          lines[i2] = tmp;
          idx = i3 + 1;
          continue;
        }
      }
    }
    idx++;
  }

  text = lines.join('\n').replace(/__MCQ_HOLD_(\d+)__/g, (_, i) => held[Number(i)] || '');
  return restoreDiagramBlocks(text, vault);
}

/**
 * Audits consecutive MCQ choice blocks for duplicate labels or skipped letters (e.g. missing ب/ج/د).
 */
export function auditMcqChoicesCore(markdown) {
  if (!markdown || typeof markdown !== 'string') {
    return { totalBlocks: 0, anomaliesCount: 0, warnings: [] };
  }
  const lines = markdown.split('\n');
  const warnings = [];
  let totalBlocks = 0;
  let currentBlock = [];
  let blockStartLine = -1;
  let emptyGap = 0;

  const flushBlock = () => {
    if (currentBlock.length >= 2) {
      totalBlocks++;
      const seen = new Set();
      const duplicates = new Set();
      for (const ch of currentBlock) {
        if (seen.has(ch)) duplicates.add(ch);
        seen.add(ch);
      }
      if (duplicates.size > 0) {
        warnings.push({
          line: blockStartLine + 1,
          type: 'duplicate_choice',
          details: `خيارات مكررة (${Array.from(duplicates).join('، ')})`,
        });
      }
      const isArabic = seen.has('أ') || seen.has('ب') || seen.has('ج') || seen.has('د');
      if (isArabic) {
        const expectedOrder = ['أ', 'ب', 'ج', 'د'];
        const maxIdx = Math.max(...currentBlock.map((c) => expectedOrder.indexOf(c)));
        if (maxIdx >= 2) {
          const missing = expectedOrder.slice(0, maxIdx + 1).filter((c) => !seen.has(c));
          if (missing.length > 0) {
            warnings.push({
              line: blockStartLine + 1,
              type: 'missing_choice',
              details: `خيار ناقص في مجموعة الاختيارات (${missing.join('، ')})`,
            });
          }
        }
      }
    }
    currentBlock = [];
    blockStartLine = -1;
    emptyGap = 0;
  };

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      emptyGap++;
      if (emptyGap > 1) flushBlock();
      continue;
    }
    const letter = extractMcqChoiceLetter(trimmed);
    if (letter) {
      emptyGap = 0;
      // Starting a brand new question choice block if we already saw أ/a and now see another أ/a after at least 2 items
      if ((letter === 'أ' || letter === 'a') && currentBlock.length >= 2 && currentBlock.includes(letter)) {
        flushBlock();
      }
      if (currentBlock.length === 0) blockStartLine = i;
      currentBlock.push(letter);
    } else {
      flushBlock();
    }
  }
  flushBlock();

  return {
    totalBlocks,
    anomaliesCount: warnings.length,
    warnings,
  };
}

/**
 * Post-OCR Cleaning & Quality Gate applied per chunk and before final DOCX compilation:
 * - Strips residual PUA (\uE000-\uF8FF after mapping known honorifics) and BIDI isolates (\u2066-\u2069)
 * - Applies NFKC normalization and collapses stacked duplicate diacritics
 * - Normalizes MCQ structure (inverted parens, inline choice explosion, 2x2 grid reordering)
 * - Removes redundant/stacked `---PAGE_BREAK---` markers before/after empty headings to prevent blank Word pages
 */
export function runPostOcrCleaningGateCore(markdown) {
  if (!markdown || typeof markdown !== 'string') return markdown || '';
  const { masked, vault } = protectDiagramBlocks(markdown);

  let cleaned = toStandardArabicCore(masked);
  cleaned = normalizeMcqStructureCore(cleaned);

  // Page-break hygiene: collapse stacked/empty page breaks and prevent empty blank pages
  cleaned = cleaned
    // Collapse multiple consecutive page breaks separated only by whitespace
    .replace(/(?:---PAGE_BREAK---\s*){2,}/g, '---PAGE_BREAK---\n\n')
    // Remove leading page breaks at start of document/chunk
    .replace(/^(?:\s*---PAGE_BREAK---\s*)+/, '')
    // Remove trailing page breaks at end of document/chunk
    .replace(/(?:\s*---PAGE_BREAK---\s*)+$/, '')
    // Prevent a redundant page break immediately following a standalone heading with no body text
    .replace(/(^#{1,2}[ \t]+[^\n]+)\n{1,3}---PAGE_BREAK---\n{1,3}(?=#{1,2}[ \t]+)/gm, '$1\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return restoreDiagramBlocks(cleaned, vault);
}

const ARABIC_ORDINAL_WORDS =
  '(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الحادي\\s+عشر|الثاني\\s+عشر|الثالث\\s+عشر|الرابع\\s+عشر|الخامس\\s+عشر|السادس\\s+عشر|السابع\\s+عشر|الثامن\\s+عشر|التاسع\\s+عشر|العشرون|العشرين)';

/**
 * Strips all leading numbering prefixes from Markdown lines cleanly while preserving
 * headings, tables, Quranic verses (`﴿...﴾`), underlines (`<u>...</u>`), KaTeX math,
 * fenced code blocks, and page breaks.
 */
export function stripMarkdownNumberingCore(markdown, options = {}) {
  if (!markdown || typeof markdown !== 'string') return markdown || '';
  const {
    stripQuestionLabels = true,
    stripNumericLists = true,
    stripLetteredChoices = true,
    stripCircledNumbers = true,
    stripBullets = true,
  } = options;

  const lines = markdown.split('\n');
  const out = [];
  let inCodeFence = false;

  const qLabelRe = new RegExp(
    `^((?:\\*\\*)?)(?:\\[\\s*السؤال\\s+(?:${ARABIC_ORDINAL_WORDS}|[٠-٩\\d]+)\\s*\\]\\s*[:.\\-–—]?|(?:س|ج)\\s*[:.]?\\s*[٠-٩\\d]{1,3}\\s*[:.\\-)–—/]|(?:س|ج)\\s*[:.]\\s*[٠-٩\\d]{1,3}(?=[ \\t\\u00A0]+|$)|سؤال\\s*[٠-٩\\d]{1,3}\\s*[:.\\-)–—]|السؤال\\s+(?:${ARABIC_ORDINAL_WORDS}|[٠-٩\\d]+)\\s*[:.\\-–—]?)(?:\\*\\*)?[ \\t\\u00A0]*`
  );
  const ordinalLeadRe = /^(?:\*\*)?(?:أولاً|أولًا|أولا|ثانياً|ثانيًا|ثانيا|ثالثاً|ثالثًا|ثالثا|رابعاً|رابعًا|رابعا|خامساً|خامسًا|خامسا|سادساً|سادسًا|سادسا|سابعاً|سابعًا|سابعا|ثامناً|ثامنًا|ثامنا|تاسعاً|تاسعًا|تاسعا|عاشراً|عاشرًا|عاشرا)\s*[:.\-)–—][ \t\u00A0]*(?:\*\*)?/;
  const numericListRe = /^(?:\*\*)?(?:\(\s*[٠-٩\d]{1,3}\s*\)|\)\s*[٠-٩\d]{1,3}\s*\(|\[\s*[٠-٩\d]{1,3}\s*\]|[-–—]\s*[٠-٩\d]{1,3}|[٠-٩\d]{1,3}(?:\.[٠-٩\d]{1,2})*\s*[.\-)–—:/\]])(?:\*\*)?[ \t\u00A0]+/;
  const letterChoiceRe = /^(?:\*\*)?(?:\(\s*(?:هـ|[أابجدهوزحطي]|[a-hA-H])\s*\)|\)\s*(?:هـ|[أابجدهوزحطي])\s*\(|(?:هـ|[أابجدهوزحطي])\s*[)\-–—.:/]|[a-hA-H][)\-–—.])(?:\*\*)?[ \t\u00A0]+/;
  const circledNumRe = /^[\u2460-\u2473\u2776-\u2793][ \t\u00A0]*/;
  const bulletRe = /^[-*+•▪◦●○❖◈◆◇■□▸►◄✦➢➤][ \t\u00A0]+/;
  const bidiRe = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

  for (const rawLine of lines) {
    const trimmed = rawLine.replace(bidiRe, '').trim();
    if (trimmed.startsWith('```')) {
      inCodeFence = !inCodeFence;
      out.push(rawLine);
      continue;
    }
    if (
      inCodeFence ||
      !trimmed ||
      trimmed.startsWith('|') ||
      trimmed.startsWith('![') ||
      trimmed === '---PAGE_BREAK---' ||
      /^(\*{3,}|-{3,}|_{3,})$/.test(trimmed) ||
      /^[-–—]\s*[٠-٩\d]{1,4}\s*[-–—]\s*$/.test(trimmed) ||
      /^﴿[^﴾]+﴾\s*$/.test(trimmed)
    ) {
      out.push(rawLine);
      continue;
    }

    let line = trimmed;
    const headingMatch = line.match(/^(#{1,6}\s+)(.*)$/);
    const headingPrefix = headingMatch ? headingMatch[1] : '';
    if (headingPrefix) {
      line = headingMatch[2];
    }

    // Apply stripping iteratively up to 4 levels (e.g. `س١: ١- أ) ...`)
    for (let pass = 0; pass < 4; pass++) {
      const before = line;
      if (stripQuestionLabels && qLabelRe.test(line)) {
        const replaced = line.replace(qLabelRe, '').replace(/^\*\*\s*$/, '').trim();
        line = replaced;
      } else if (stripQuestionLabels && ordinalLeadRe.test(line)) {
        line = line.replace(ordinalLeadRe, '').trim();
      } else if (stripCircledNumbers && circledNumRe.test(line)) {
        line = line.replace(circledNumRe, '').trim();
      } else if (stripNumericLists && numericListRe.test(line)) {
        line = line.replace(numericListRe, '').trim();
      } else if (stripLetteredChoices && letterChoiceRe.test(line)) {
        line = line.replace(letterChoiceRe, '').trim();
      } else if (stripBullets && bulletRe.test(line)) {
        line = line.replace(bulletRe, '').trim();
      }
      if (line === before) break;
    }

    // Clean orphaned bold markers left if only prefix was bolded
    line = line.replace(/^\*\*\s*\*\*$/, '').trim();
    if (!line) {
      // Drop lines that were solely an invented standalone prefix (e.g. `س٥:`)
      continue;
    }

    out.push(`${headingPrefix}${line}`);
  }

  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

/**
 * Normalizes Literature, Grammar & Exam formatting across OCR and digital PDFs:
 * 1) Strips erroneous ### / #### heading prefixes from ordinary numbered questions/sub-items
 * 2) Splits inline speaker prompts glued to poetry couplets (`أ ) قال الشاعر:  صدر البيت  ***  عجز البيت`)
 * 3) Removes parentheses/brackets around Quranic ayah numbers so verse digits stand bare (e.g. `١` not `(١)`)
 * 4) Inserts `---PAGE_BREAK---` before mid-document new exam headers so each exam starts on a new page
 * 5) Ensures a blank line before every distinct main question (`[السؤال الثالث]:`, `السؤال ...`, `س١:`)
 */
export function normalizeExamPoetryAndAyahFormattingCore(markdown) {
  if (!markdown || typeof markdown !== 'string') return markdown || '';

  let text = markdown;

  // 1. De-inflate ## / ### / #### headings accidentally attached to numbered questions, compound ordinals, or lettered items
  const deinflateRe = new RegExp(
    `^#{2,4}[ \\t]+(?:\\*\\*)?((?:س\\s*[٠-٩\\d]+[:.\\-)–—]?|سؤال\\s*[٠-٩\\d]*:|\\[\\s*السؤال\\s+(?:${ARABIC_ORDINAL_WORDS}|[٠-٩\\d]+)\\s*\\][:.:\\-–—]?|(?:السؤال\\s+)?${ARABIC_ORDINAL_WORDS}[:.\\-)–—]?|السؤال\\s+[٠-٩\\d]+|\\([٠-٩\\dأ-ي]{1,3}\\)|[٠-٩\\d]+[.\\-)–—]|[أابجدهوزحط]\\s*[.\\-)–—])[ \\t]+.+?)(?:\\*\\*)?$`,
    'gm'
  );
  text = text.replace(deinflateRe, '$1');

  // 1b. Split speaker intro glued directly to a 2-hemistich poetry couplet on the same line
  //     e.g. `أ ) قال الشاعر:   ترب الفتى حتى إذا تم أمره   ***   دهته كما رب البهيمة جازر`
  text = text.replace(
    /^((?:\(?[أابجدهوزحط]\)?\s*[)\-–—.]?\s*)?(?:قال|يقول)\s+الشاعر\s*:)[ \t]+(.+\s+(?:\*\*\*|◈|❖|❀|✦)\s+.+)$/gm,
    '$1\n$2'
  );

  // 2. Unwrap brackets around Quranic ayah numbers (supports both single-line and multi-line ﴿...﴾):
  //    - Ornate end-of-ayah mark ۝(١) or ۝١ -> bare space + digits
  text = text.replace(/\u06DD\s*(?:\(\s*([٠-٩\d]{1,3})\s*\)|\[\s*([٠-٩\d]{1,3})\s*\]|([٠-٩\d]{1,3}))/g, (_, a, b, c) => ` ${a || b || c} `);

  //    - Inside ﴿...﴾, replace (١) / [١] with bare digit ١ and unwrap soft line breaks
  text = text.replace(/﴿([^﴾]+)﴾/g, (_, inner) => {
    const unwrapped = inner
      .replace(/\r?\n+/g, ' ')
      .replace(/[ \t]*(?:\(\s*([٠-٩\d]{1,3})\s*\)|\[\s*([٠-٩\d]{1,3})\s*\])/g, ' $1$2 ')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
    return `﴿${unwrapped}﴾`;
  });

  //    - Standalone bracketed ayah numbers ﴿١﴾ -> bare ١
  text = text.replace(/﴿\s*([٠-٩\d]{1,3})\s*﴾/g, '$1');

  //    - Bracketed ayah number immediately after closing ﴾ (when not a numbered footnote paragraph)
  const hasParenFootnoteDefs = /^\(\s*[٠-٩\d]{1,3}\s*\)\s+(?:أي|المراد|بمعنى|قال|انظر|في)/m.test(text);
  if (!hasParenFootnoteDefs) {
    text = text.replace(/﴾[ \t]*\(\s*([٠-٩\d]{1,3})\s*\)(?=[ \t]*(?:﴿|$|\n|[،.؛]))/g, '﴾ $1');
  }

  // 3 & 4. Line-level exam page-break & question blank-line enforcement
  const lines = text.split('\n');
  const out = [];
  let inCodeFence = false;
  let seenSubstantiveContent = false;

  const newExamHeaderRe = new RegExp(
    `^(?:#{1,4}\\s*)?(?:\\*\\*)?(?:(?:الامتحان|امتحان|اختبار|نموذج(?:\\s+امتحان|\\s+اختبار|\\s+إجابة)?)\\s+(?:${ARABIC_ORDINAL_WORDS}|الشامل|التجريبي|نهاية|نصف|شهر|محافظة|منطقة|إدارة|الدور|الفصل|عام|[٠-٩\\d\\(\\)]+)|نموذج\\s*\\(\\s*[٠-٩\\d]+\\s*\\))(?:\\*\\*)?(?:\\s*[:—\\-–].*)?$`
  );
  const mainQuestionRe = new RegExp(
    `^(?:\\*\\*)?(?:\\[\\s*السؤال\\s+(?:${ARABIC_ORDINAL_WORDS}|[٠-٩\\d]+)\\s*\\]\\s*[:.\\-–—]?|السؤال\\s+(?:${ARABIC_ORDINAL_WORDS}|[٠-٩\\d]+)(?:\\s*[:.\\-)–—]|\\s*$)|س\\s*[٠-٩\\d]+\\s*[:.\\-)–—]|سؤال\\s*[٠-٩\\d]+\\s*:)`
  );

  const hasRecentPageBreak = () => {
    let nonEmptySeen = 0;
    for (let j = out.length - 1; j >= 0 && nonEmptySeen < 2; j--) {
      const t = out[j].trim();
      if (!t) continue;
      if (/^---PAGE_BREAK---$/i.test(t)) return true;
      nonEmptySeen++;
    }
    return false;
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (trimmed.startsWith('```')) {
      inCodeFence = !inCodeFence;
      out.push(raw);
      seenSubstantiveContent = true;
      continue;
    }

    if (inCodeFence || trimmed.startsWith('|')) {
      out.push(raw);
      if (trimmed) seenSubstantiveContent = true;
      continue;
    }

    if (
      seenSubstantiveContent &&
      trimmed.length > 0 &&
      trimmed.length < 110 &&
      !/[؟.،]$/.test(trimmed) &&
      !/^[-*+>\(\[]/.test(trimmed) &&
      newExamHeaderRe.test(trimmed) &&
      !hasRecentPageBreak()
    ) {
      if (out.length > 0 && out[out.length - 1].trim() !== '') {
        out.push('');
      }
      out.push('---PAGE_BREAK---', '');
    } else if (mainQuestionRe.test(trimmed) && out.length > 0) {
      const prevTrimmed = out[out.length - 1].trim();
      if (
        prevTrimmed !== '' &&
        !/^#{1,4}\s+/.test(prevTrimmed) &&
        !/^---PAGE_BREAK---$/i.test(prevTrimmed) &&
        prevTrimmed !== '---'
      ) {
        out.push('');
      }
    }

    out.push(raw);
    if (trimmed && !/^---PAGE_BREAK---$/i.test(trimmed)) {
      seenSubstantiveContent = true;
    }
  }

  return out
    .join('\n')
    .replace(/(?:[ \t]*---PAGE_BREAK---[ \t]*\n*){2,}/g, '\n\n---PAGE_BREAK---\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Fixes glued table headers, scanner noise ('شمخ', watermarks), Azhar/fiqh/hadith typos, and Quranic OCR distortions.
 */
export function cleanKnownPatternsAndTablesCore(raw) {
  if (!raw) return '';
  let text = raw;
  let patternFixes = 0;

  // Convert HTML tables if present
  if (text.includes('<table')) {
    text = text.replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_, tableContent) => {
      const rows = [];
      const trMatches = tableContent.match(/<tr[^>]*>([\s\S]*?)<\/tr>/gi);
      if (!trMatches) return '';
      for (const tr of trMatches) {
        const cells = [];
        const cellMatches = tr.match(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi);
        if (cellMatches) {
          for (const cell of cellMatches) {
            cells.push(
              cell
                .replace(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi, '$1')
                .replace(/<[^>]+>/g, '')
                .replace(/\r?\n+/g, ' ')
                .trim()
            );
          }
        }
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length === 0) return '';
      const maxCols = Math.max(...rows.map((r) => r.length));
      const pad = (r) => {
        const copy = [...r];
        while (copy.length < maxCols) copy.push('');
        return copy;
      };
      const header = pad(rows[0]);
      const sep = Array(maxCols).fill('---');
      patternFixes++;
      return `\n\n| ${header.join(' | ')} |\n| ${sep.join(' | ')} |\n${rows
        .slice(1)
        .map((r) => `| ${pad(r).join(' | ')} |`)
        .join('\n')}\n\n`;
    });
  }

  // Strip HTML wrappers EXCEPT <mark>...</mark>, clean pagination noise & watermarks
  text = text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/br>/gi, '\n')
    .replace(/&nbsp;/gi, ' ')
    .replace(/<\/?(span|div|p|b|strong|em|i)(?=[\s/>])[^>]*>/gi, '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/(?:CamScanner|Created with Photo-to-PDF|Adobe Scan|Scanned with [^\n]+)/gi, '')
    .replace(/^[ \t]*(?:الصفحة|Page)[ \t]+\d+[ \t]*$|^[ \t]*-[ \t]*\d+[ \t]*-[ \t]*$/gim, '');

  // Glued 'ا' table headers & Azhar curriculum corrections
  const tableHeaderFixes = [
    [/خطة[ \t]*القسم[ \t]*الأدبياالفترة[ \t]*الزمنيةاالموضوعات/g, '| خطة القسم الأدبي | الفترة الزمنية | الموضوعات |'],
    [/خطة[ \t]*القسم[ \t]*العلمياالفترة[ \t]*الزمنيةاالموضوعات/g, '| خطة القسم العلمي | الفترة الزمنية | الموضوعات |'],
    [/الفهرساالموضوعارقم[ \t]*الصفحةاااالموضوعارقم[ \t]*الصفحة/g, '| الموضوع | رقم الصفحة | الموضوع | رقم الصفحة |'],
    [/الفهرساالموضوعارقم[ \t]*الصفحة/g, '| الفهرس | الموضوع | رقم الصفحة |'],
    [/الفقه[ \t]*الحنفيانوع[ \t]*الدليلاالتوضيح/g, '| الفقه الحنفي | نوع الدليل | التوضيح |'],
    [/نوع[ \t]*الدليلاالتوضيح/g, '| نوع الدليل | التوضيح |'],
    [/(?:سلاح[ \t]*الأزهر[ي]?[ \t]*ا|ما)?صاحب[ \t]*ا+الرأي[ \t]*ا+الحكم[ \t]*ا+التعليل[ \t]*ا+والدليل/g, '| صاحب الرأي | الحكم | التعليل | الدليل |'],
    [/(?:سلاح[ \t]*الأزهر[ي]?[ \t]*ا|ما)?صاحب[ \t]*ا+الرأي[ \t]*ا+الحكم[ \t]*ا+التعليل[ \t]*(?:ا+والتعليل)?/g, '| صاحب الرأي | الحكم | التعليل |'],
    [/صاحباالرأيابيانهاالتعليل/g, '| صاحب الرأي | البيان | التعليل |'],
    [/صاحب[ \t]*ا+الرأي[ \t]*ا+المدة[ \t]*ا+العلة/g, '| صاحب الرأي | المدة | العلة |'],
    [/صاحب[ \t]*ا+الرأي[ \t]*ا+الحكم[ \t]*ا+الدليل[ \t]*ا+والتعليل/g, '| صاحب الرأي | الحكم | الدليل | التعليل |'],
    [/الرأياالحكماالتعليل|الرأياالحكماالتوضيح/g, '| الرأي | الحكم | التعليل |'],
    [/المطلوباالتوضيح/g, '| المطلوب | التوضيح |'],
    [/ما[ \t]*ينعقد[ \t]*بهاالتوضيح/g, '| ما ينعقد بها | التوضيح |'],
    [/نوعاالمبيعاالحكماالتعليل/g, '| نوع المبيع | الحكم | التعليل |'],
    [/(?:سلاح[ \t]*الأزهر[ي]?[ \t]*ا|ما)?المسألة[ \t]*ا+الحكم[ \t]*والتوضيح/g, '| المسألة | الحكم والتوضيح |'],
    [/(?:سلاح[ \t]*الأزهر[ي]?[ \t]*ا|ما)?المسألة[ \t]*ا+التوضيح(?:[ \t]*والتعليل)?/g, '| المسألة | التوضيح والتعليل |'],
    [/(?:سلاح[ \t]*الأزهر[ي]?[ \t]*ا|ما)?المثال[ \t]*ا+التوضيح/g, '| المثال | التوضيح |'],
    [/(?:سلاح[ \t]*الأزهر[ي]?[ \t]*ا|ما)?المصطلح[ \t]*ا+التوضيح/g, '| المصطلح | التوضيح |'],
  ];

  for (const [pattern, replacement] of tableHeaderFixes) {
    if (pattern.test(text)) {
      text = text.replace(pattern, replacement);
      patternFixes++;
    }
  }

  // Known typos, scanner artifacts & Quranic fixes
  const curriculumAndQuranFixes = [
    [/\bشمخ\b|[ \t]+شمخ(?=[ \t،.\n]|$)/g, ''],
    [/\^?\(?\s*[٠-٩0-9]+\s*\)?\s*شمخ/g, ''],
    [/(?:^|[^\u0621-\u064A])(?:بأنًّا|بأنًا|بانًا|بأنّا|بانّا|بانّاً|بأنّاً)(?:$|[^\u0621-\u064A])/g, ' باتًّا '],
    [/البيعي[ \t]+والوزني/g, 'الكيلي والوزني'],
    [/(?:^|[^\u0621-\u064A])الكتيف(?:$|[^\u0621-\u064A])/g, ' الكنيف '],
    [/(?:^|[^\u0621-\u064A])الزعْر(?:$|[^\u0621-\u064A])/g, ' الزرع '],
    [/تريق[ \t]+الصفقة/g, 'تفريق الصفقة'],
    [/(?:^|[^\u0621-\u064A])السففل(?:$|[^\u0621-\u064A])/g, ' السُّفْل '],
    [/أجرة[ \t]+الصيغ/g, 'أجرة الصَّبْغ'],
    [/أكتوبرامن/g, 'أكتوبر من'],
    [/نوفمبرامن/g, 'نوفمبر من'],
    [/ديسمبرامن/g, 'ديسمبر من'],
    [/ينايراامتحان/g, 'يناير | امتحان'],
    [/ومصوغهما[ \t]+ومصوغهما/g, 'ومصوغهما'],
    [/وعن[ \t]+لبن[ \t]+في[ \t]+ضرع[،,\s]+وعن[ \t]+لبن[ \t]+في[ \t]+ضرع/g, 'وعن لبن في ضرع'],
    [/راوية[ \t]+ابن[ \t]+ماجه/g, 'رواية ابن ماجه'],
    [/النساء[ \t]+الرجال(?=[ \t]*[،.\n]|$)/g, 'النساء شقائق الرجال'],
    [/كفته[ \t]+نيتة/g, 'كفته نيته'],
    [/مَن[ \t]+تَقُوتُ|مِن[ \t]+تَقُوتُ/g, '﴿مِن تَفَاوُتٍ﴾'],
    [/جواب[ \t]+الأمر[:\s]+﴿?بِقَلْبٍ﴾?/g, 'جواب الأمر: ﴿يَنقَلِبْ﴾'],
    [/الْبَصَرُ[ \t]+خَاشِعًا|الْبَصَرُ[ \t]+خاشعا/g, 'الْبَصَرُ خَاسِئًا'],
    [/أَن[ \t]+يَخِيفَ/g, 'أَن يَخْسِفَ'],
    [/يَعْمَوْا[ \t]+عَمَهًا/g, 'سَمِعُوا لَهَا شَهِيقًا'],
    [/أَلَيَأْتِيكُم[ \t]+نَذِيرٌ/g, 'أَلَمْ يَأْتِكُمْ نَذِيرٌ'],
    [/معنى[ \t]+كلمة[ \t]+﴿?صَنَفَتْ﴾?/g, 'معنى كلمة ﴿صَافَّاتٍ﴾'],
    [/فِي[ \t]+مَنَاكِلِهَا/g, 'فِي مَنَاكِبِهَا'],
    [/تَمَيَّزُ[ \t]+مِنَ[ \t]+الْفَيْضِ/g, 'تَمَيَّزُ مِنَ الْغَيْظِ'],
    [/فَصُحْقًا/g, 'فَسُحْقًا'],
    [/﴿{2,}/g, '﴿'],
    [/﴾{2,}/g, '﴾'],
  ];

  for (const [pattern, replacement] of curriculumAndQuranFixes) {
    if (pattern.test(text)) {
      text = text.replace(pattern, replacement);
      patternFixes++;
    }
  }

  // Normalize exam question / answer prefixes
  text = text
    .replace(/(?:^|(?<=[\s\n]))س\s*:\s*([٠-٩\d]+)\s*[:.-]?\s*/gm, (_, num) => `س${num}: `)
    .replace(/(?:^|(?<=[\s\n]))س\s+([٠-٩\d]+)\s*[:.-]\s*/gm, (_, num) => `س${num}: `)
    .replace(/(?:^|(?<=[\s\n]))ج\s*:\s*([٠-٩\d]+)\s*[:.-]?\s*/gm, (_, num) => `ج${num}: `)
    .replace(/(?:^|(?<=[\s\n]))ج\s+([٠-٩\d]+)\s*[:.-]\s*/gm, (_, num) => `ج${num}: `);

  // Normalize page break boundaries (guarantee isolated ---PAGE_BREAK--- even when glued on either side)
  text = text
    .replace(/---PAGE[\s_]?BREAK[A-Z]*---/gi, '---PAGE_BREAK---')
    .replace(/(^[-*+]\s+.*)[ \t]*---PAGE_BREAK---[ \t]*/gm, '$1 ')
    .replace(/(^\|.*)[ \t]*---PAGE_BREAK---[ \t]*/gm, '$1 ')
    .replace(/([^\n])[ \t]*---PAGE_BREAK---/gi, '$1\n\n---PAGE_BREAK---')
    .replace(/---PAGE_BREAK---[ \t]*([^\n])/gi, '---PAGE_BREAK---\n\n$1')
    .replace(/(?:[ \t]*---PAGE_BREAK---[ \t]*\n*){2,}/gi, '\n\n---PAGE_BREAK---\n\n')
    .replace(/\n{3,}---PAGE_BREAK---/gi, '\n\n---PAGE_BREAK---')
    .replace(/---PAGE_BREAK---\n{3,}/gi, '---PAGE_BREAK---\n\n')
    .replace(/^\s*(?:---PAGE_BREAK---\s*)+/gi, '')
    .replace(/(?:\s*---PAGE_BREAK---)+\s*$/gi, '');

  // Clean English ligatures & bilingual word-gluing boundaries (protecting <mark> and code spans)
  text = polishBilingualBoundariesCore(text);

  return { text: text.trim(), patternFixes };
}

/**
 * Safely restores missing word boundaries where an Arabic word was accidentally glued
 * onto the following Arabic word without introducing false positives on valid stems.
 *
 * Strictly protected rules:
 * 1) Taa Marbuta (`ة`) + optional diacritics is exclusively word-final in Arabic;
 *    any Arabic letter immediately after `ة` gets a separating space (`مادةالنحو` -> `مادة النحو`).
 * 2) Alif Maqsura (`ى`) + optional diacritics is exclusively word-final in standard Arabic prose;
 *    any Arabic letter immediately after `ى` gets a separating space (`علىالأرض` -> `على الأرض`).
 * 3) Explicit non-ambiguous function words, demonstratives, prepositions, and academic headwords
 *    glued onto definite article `ال` (`ال[\u0621-\u064A]{2,}`), carefully excluding roots that
 *    could form single valid Arabic words (never splits words like معالجة, تحتال, منال, بلال, كلال, سؤال, شوال).
 */
export function deglueArabicBoundariesCore(markdown) {
  if (!markdown) return '';

  const held = [];
  const hold = (seg) => {
    const token = `__AR_DEGLUE_HOLD_${held.length}__`;
    held.push(seg);
    return token;
  };

  let text = markdown.replace(
    /(```[\s\S]*?```|`[^`\n]+`|<\/?(?:mark|u|ins|s|sup|sub)(?:\s[^>]*)?>|https?:\/\/[^\s)]+|\[[^\]]+\]\([^)]+\))/gi,
    (m) => hold(m)
  );

  // 1. Word-final Taa Marbuta (ة) immediately followed by another Arabic letter
  text = text.replace(
    /(\u0629[\u064B-\u065F\u0670]*)([\u0621-\u064A\u0671-\u06D3])/g,
    '$1 $2'
  );

  // 2. Word-final Alif Maqsura (ى) immediately followed by another Arabic letter
  text = text.replace(
    /(\u0649[\u064B-\u065F\u0670]*)([\u0621-\u064A\u0671-\u06D3])/g,
    '$1 $2'
  );

  // 3. Unambiguous prepositions, demonstratives, verbs, and construct headwords glued to `ال...`
  const safeAlPrefixes = [
    'في',
    'فى',
    'عن',
    'عند',
    'بين',
    'حول',
    'فوق',
    'أمام',
    'خلف',
    'قبل',
    'بعد',
    'ضد',
    'نحو',
    'غير',
    'بعض',
    'منذ',
    'حتى',
    'ليس',
    'ليست',
    'كان',
    'كانت',
    'يكون',
    'تكون',
    'هذا',
    'هذه',
    'ذلك',
    'تلك',
    'هؤلاء',
    'الذي',
    'التي',
    'الذين',
    'دون',
    'سوى',
    'عبر',
    'خلال',
    'أثناء',
    'داخل',
    'خارج',
    'جميع',
    'معظم',
    'أغلب',
    'نفس',
    'كلا',
    'كلتا',
    'فقط',
    'أيضا',
    'أيضاً',
    'كتاب',
    'سورة',
    'آية',
    'حديث',
    'باب',
    'فصل',
    'درس',
    'مبحث',
    'مطلب',
    'إعراب',
    'حكم',
    'شرط',
    'شروط',
    'أركان',
    'ركن',
    'أنواع',
    'نوع',
    'أقسام',
    'قسم',
    'تعريف',
    'مفهوم',
    'شرح',
    'تفسير',
    'بيان',
    'توضيح',
    'دليل',
    'أدلة',
    'علة',
    'سبب',
    'أسباب',
    'نتائج',
    'نتيجة',
    'فوائد',
    'فضل',
    'مثال',
    'أمثلة',
    'سؤال',
    'جواب',
    'امتحان',
    'اختبار',
    'مراجعة',
    'ملخص',
    'جدول',
    'رقم',
    'أحكام',
    'مسائل',
    'أقوال',
    'مباحث',
    'قواعد',
    'ضوابط',
    'علامات',
    'أدوات',
    'حروف',
    'أسماء',
    'أفعال',
    'تمارين',
    'تدريبات',
    'موضوع',
    'الشيخ',
    'الإمام',
    'النبي',
    'الرسول',
    'المؤلف',
    'المصنف',
    'حالات',
    'مصادر',
    'مراجع',
  ].join('|');

  const gluedAlRegex = new RegExp(
    `(?<![\\u0621-\\u064A\\u0671-\\u06D3\\u064B-\\u065F\\u0670])([وف]?(?:${safeAlPrefixes}))(ال[\\u0621-\\u064A\\u0671-\\u06D3]{2,})`,
    'g'
  );
  text = text.replace(gluedAlRegex, '$1 $2');

  // 4. Word-final standalone Hamza (ء) glued directly onto definite article `ال...` or another Arabic word (e.g. "علماءالأمة", "إنشاءالله")
  text = text.replace(
    /([\u0621-\u064A\u0671-\u06D3]\u0621[\u064B-\u065F\u0670]*)(ال[\u0621-\u064A\u0671-\u06D3]{2,})/g,
    '$1 $2'
  );

  // Also restore space where `و` / `ف` attached prefix wasn't used, or between Arabic punctuation & letter
  text = text.replace(/([،؛؟])(?=[\u0621-\u064A])/g, '$1 ');

  return text.replace(/__AR_DEGLUE_HOLD_(\d+)__/g, (_, i) => held[Number(i)] || '');
}

/**
 * Separates accidentally glued Arabic<->English boundaries (e.g. "تقنيةOCR" -> "تقنية OCR")
 * and normalizes English typographic ligatures (ﬁ, ﬂ) without altering HTML tags or code blocks.
 */
export function polishBilingualBoundariesCore(markdown) {
  if (!markdown) return '';
  const { masked: diagMasked, vault: diagVault } = protectDiagramBlocks(markdown);
  const protectedTokens = [];
  let text = diagMasked.replace(/(```[\s\S]*?```|`[^`\n]+`|<\/?(?:mark|u|ins|s|sup|sub)(?:\s[^>]*)?>|https?:\/\/[^\s)]+)/gi, (m) => {
    const id = `__BILINGUAL_HOLD_${protectedTokens.length}__`;
    protectedTokens.push(m);
    return id;
  });

  text = text
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    // Insert missing space where Arabic letter touches Latin letter directly (not tatweel ـ)
    .replace(/([\u0621-\u064A\u0671-\u06D3])([A-Za-z])/g, '$1 $2')
    .replace(/([A-Za-z])([\u0621-\u064A\u0671-\u06D3])/g, '$1 $2')
    // Ensure a space after comma/semicolon in mixed English-Arabic lines if followed directly by word
    .replace(/([a-zA-Z0-9]),([\u0600-\u06FF])/g, '$1, $2');

  text = text.replace(/__BILINGUAL_HOLD_(\d+)__/g, (_, i) => protectedTokens[Number(i)] || '');
  return restoreDiagramBlocks(deglueArabicBoundariesCore(text), diagVault);
}

const MARKDOWN_TABLE_SEP_RE = /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/;

/**
 * Strict Markdown table row heuristic that prevents false-positive tables on prose or math lines
 * containing absolute value pipes (e.g. `القيمة المطلقة |س| + |ص| = 5`).
 */
export function isLikelyMarkdownTableRowCore(trimmedLine, nextTrimmedLine = '', inTable = false) {
  if (!trimmedLine || trimmedLine.startsWith('#') || trimmedLine.startsWith('>') || trimmedLine.startsWith('```')) {
    return false;
  }
  // Explicit outer-pipe Markdown row (`| a | b |`)
  if (trimmedLine.startsWith('|') && trimmedLine.endsWith('|') && (trimmedLine.match(/(?<!\\)\|/g) || []).length >= 2) {
    return true;
  }
  if (trimmedLine.startsWith('|') && trimmedLine.includes('|', 1) && (inTable || MARKDOWN_TABLE_SEP_RE.test(nextTrimmedLine))) {
    return true;
  }

  const unescapedPipes = (trimmedLine.match(/(?<!\\)\|/g) || []).length;
  if (unescapedPipes < 2) return false;

  // Reject math / inline code / absolute value expressions like `|س| + |ص| = 5`
  if (/\$/.test(trimmedLine) || /(?<!\\)\|[^|\s][^|]{0,16}(?<!\\)\|(?:\s*[+\-×÷=<>≤≥]|\s*$)/.test(trimmedLine)) {
    return false;
  }

  // Without leading `|`, require either already being inside a table OR a valid separator / matching multi-pipe next row
  if (inTable) return true;
  if (MARKDOWN_TABLE_SEP_RE.test(nextTrimmedLine)) return true;
  if (nextTrimmedLine && !nextTrimmedLine.startsWith('#')) {
    const nextPipes = (nextTrimmedLine.match(/(?<!\\)\|/g) || []).length;
    if (nextPipes === unescapedPipes && nextPipes >= 2 && !/\$/.test(nextTrimmedLine)) {
      return true;
    }
  }
  return false;
}

/**
 * Pads ragged Markdown tables so every row matches max column count and always has a valid separator row.
 * Preserves existing column alignment markers (:---:, ---:, :---) when present.
 * Never converts standalone prose/math lines containing `|` into tables.
 */
export function normalizeMarkdownTablesCore(markdown) {
  if (!markdown || !markdown.includes('|')) return markdown || '';
  const lines = markdown.split('\n');
  const out = [];
  let tableBuf = [];
  let rawTableBuf = [];

  const splitRowCells = (rowLine) => {
    let c = rowLine.trim();
    if (c.startsWith('|')) c = c.slice(1);
    if (c.endsWith('|') && !c.endsWith('\\|')) c = c.slice(0, -1);
    return c.split(/(?<!\\)\|/).map((cell) => cell.trim());
  };

  const flush = () => {
    if (tableBuf.length === 0) return;
    // A single non-outer-piped line is never a real Markdown table
    if (
      tableBuf.length === 1 &&
      !(tableBuf[0].startsWith('|') && tableBuf[0].endsWith('|'))
    ) {
      out.push(rawTableBuf[0]);
      tableBuf = [];
      rawTableBuf = [];
      return;
    }
    const parsedRows = tableBuf.map(splitRowCells);
    let existingSep = null;
    const contentRows = [];
    for (const r of parsedRows) {
      if (r.every((cell) => /^[\s:-]+$/.test(cell))) {
        if (!existingSep) existingSep = r;
      } else {
        contentRows.push(r);
      }
    }
    if (contentRows.length > 0) {
      const maxCols = Math.max(1, ...contentRows.map((r) => r.length));
      const pad = (r) => {
        const copy = [...r];
        while (copy.length < maxCols) copy.push('');
        return copy;
      };
      const header = pad(contentRows[0]);
      const sep = Array.from({ length: maxCols }, (_, idx) => {
        const marker = existingSep?.[idx] || '';
        return /^:?-+:?$/.test(marker) ? marker : '---';
      });
      out.push(`| ${header.join(' | ')} |`);
      out.push(`| ${sep.join(' | ')} |`);
      for (let i = 1; i < contentRows.length; i++) {
        out.push(`| ${pad(contentRows[i]).join(' | ')} |`);
      }
    }
    tableBuf = [];
    rawTableBuf = [];
  };

  let inCodeFence = false;
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) {
      flush();
      inCodeFence = !inCodeFence;
      out.push(rawLine);
      continue;
    }
    if (inCodeFence) {
      out.push(rawLine);
      continue;
    }
    const nextTrimmed = i + 1 < lines.length ? lines[i + 1].trim() : '';
    const isRow = isLikelyMarkdownTableRowCore(trimmed, nextTrimmed, tableBuf.length > 0);
    if (isRow) {
      tableBuf.push(trimmed);
      rawTableBuf.push(rawLine);
    } else {
      flush();
      out.push(rawLine);
    }
  }
  flush();
  return out.join('\n');
}

/**
 * Strict QA Gates audit and repair (mirroring StrictQAGatesEngine for offline MCP/CLI parity).
 */
export function runStrictQAGatesCore(rawMarkdown) {
  if (!rawMarkdown) {
    return {
      overallPassed: false,
      qualityScore: 0,
      repairedCount: 0,
      repairedText: '',
      findings: [],
      verdictArabic: 'المستند فارغ لا يحتوي على أي نصوص للتدقيق.',
    };
  }

  let text = rawMarkdown;
  let repairedCount = 0;
  const findings = [];

  // Protect fenced code blocks, inline code, and KaTeX math ($...$ / $$...$$) before curly-brace & punctuation repairs
  const qaHeld = [];
  const qaHold = (seg) => {
    const id = `__QA_HOLD_${qaHeld.length}__`;
    qaHeld.push(seg);
    return id;
  };
  text = text.replace(
    /(```[\s\S]*?```|\$\$[\s\S]*?\$\$|(?<!\$)\$(?!\$)[^\$\n]+?\$(?!\$)|`[^`\n]+`)/g,
    (m) => qaHold(m)
  );

  // Guarded normalization of curly Quran brackets { ... } -> ﴿ ... ﴾ (strictly requires Arabic letters, never math/code/JSON)
  text = text.replace(/(?<!\\)\{([^{}\n$\\=;":]{3,250})\}/g, (full, content) => {
    if (!ARABIC_LETTER.test(content)) return full;
    if (/[A-Za-z0-9_]+\s*[:=]/.test(content)) return full;
    repairedCount++;
    findings.push({ code: 'T001', messageArabic: 'تم توحيد الأقواس القرآنية {} إلى ﴿﴾' });
    return `﴿${content.trim()}﴾`;
  });

  // Remove space before Arabic/Latin sentence punctuation (except ellipsis)
  text = text.replace(/[ \t]+([،؛!؟:])/g, (_, p) => {
    repairedCount++;
    return p;
  });

  // Ensure space after Arabic comma/semicolon/question mark when attached to next Arabic letter
  text = text.replace(/([،؛؟])(?=[\u0600-\u06FF])/g, '$1 ');

  // Normalize hamzas for core lexicon
  const hamzaDict = [
    [/(?<![\u0600-\u06FF])اي(?![\u0600-\u06FF])/g, 'أي'],
    [/(?<![\u0600-\u06FF])الي(?![\u0600-\u06FF])/g, 'إلى'],
    [/(?<![\u0600-\u06FF])ان(?![\u0600-\u06FF])/g, 'إن'],
    [/(?<![\u0600-\u06FF])اذا(?![\u0600-\u06FF])/g, 'إذا'],
    [/(?<![\u0600-\u06FF])ابو(?![\u0600-\u06FF])/g, 'أبو'],
    [/(?<![\u0600-\u06FF])احمد(?![\u0600-\u06FF])/g, 'أحمد'],
    [/(?<![\u0600-\u06FF])ازهر(?![\u0600-\u06FF])/g, 'أزهر'],
    [/(?<![\u0600-\u06FF])الازهر(?![\u0600-\u06FF])/g, 'الأزهر'],
  ];
  for (const [re, replacement] of hamzaDict) {
    if (re.test(text)) {
      text = text.replace(re, replacement);
      repairedCount++;
    }
  }

  // Ensure proper spacing around ornamental Quranic brackets ﴿...﴾ without altering tables
  text = text
    .replace(/﴿+/g, '﴿')
    .replace(/﴾+/g, '﴾')
    .replace(/([^\s\n|﴿])﴿/g, '$1 ﴿')
    .replace(/﴾([^\s\n،.؛:|»﴾)])/g, '﴾ $1');

  // Restore protected code & math segments before normalizing brackets & tables
  text = text.replace(/__QA_HOLD_(\d+)__/g, (_, i) => qaHeld[Number(i)] || '');
  text = normalizeBracketsAndPunctuationCore(text);

  // Stabilize tables & collapse excessive blank lines
  text = normalizeMarkdownTablesCore(text).replace(/\n{3,}/g, '\n\n').trim();

  // Compute quality metrics
  const lines = text.split('\n');
  const nonempty = lines.filter((l) => l.trim().length > 0);
  const punctIssues = (text.match(/\s[،؛؟!]|([،؛؟])(?=[\u0600-\u06FF])/g) || []).length;
  const hamzaRemaining = (text.match(/(?<![\u0600-\u06FF])(اي|الي|ان|ابو|احمد|اذا|ازهر)(?![\u0600-\u06FF])/g) || []).length;
  const leakedTags = (text.match(/CamScanner|<\/?(?:div|span|p)\b[^>]*>/gi) || []).length;

  let score = 100;
  if (punctIssues > 5) score -= Math.min(15, punctIssues);
  if (hamzaRemaining > 0) score -= Math.min(15, hamzaRemaining * 2);
  if (leakedTags > 0) score -= Math.min(20, leakedTags * 4);
  if (nonempty.length === 0) score = 0;
  score = Math.max(0, Math.min(100, score));

  const mcqAudit = auditMcqChoicesCore(text);

  return {
    overallPassed: score >= 85 && leakedTags === 0,
    qualityScore: score,
    repairedCount,
    repairedText: text,
    findings,
    metrics: {
      totalLines: nonempty.length,
      totalChars: text.length,
      punctIssuesRemaining: punctIssues,
      hamzaIssuesRemaining: hamzaRemaining,
      leakedTagsCount: leakedTags,
      mcqBlocksDetected: mcqAudit.totalBlocks,
      mcqAnomaliesCount: mcqAudit.anomaliesCount,
      mcqWarnings: mcqAudit.warnings,
    },
    verdictArabic:
      score >= 95
        ? 'ممتاز: اجتاز المستند كافة بوابات الجودة الصارمة بدقة كاملة.'
        : score >= 80
        ? 'جيد جداً: تم إصلاح التشكيل والتنسيق والبوابات الأساسية.'
        : 'تم تطبيق الإصلاحات المتاحة مع رصد ملاحظات بنيوية تحتاج مراجعة.',
  };
}

/**
 * Computes deterministic microscopic fidelity parity metrics between source extract and refined output
 * for shared offline MCP/CLI verification parity.
 */
export function auditTextFidelityCore(sourceText, targetMarkdown) {
  const tokenize = (s) =>
    (s || '')
      .replace(/[\r\t]/g, ' ')
      .split(/\s+/)
      .map((w) => w.trim())
      .filter((w) => w.length > 0);
  const normalize = (s) =>
    (s || '')
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/[.,:;؛،؟?()﴿﴾«»"[\]{}!ـ\-]/g, '')
      .trim();

  const srcWords = tokenize(sourceText);
  const tgtWords = tokenize(targetMarkdown);
  const normTarget = normalize(targetMarkdown);

  let valid = 0;
  let matched = 0;
  for (const w of srcWords) {
    const nw = normalize(w);
    if (nw.length > 1) {
      valid++;
      if (normTarget.includes(nw)) matched++;
    }
  }

  const wordFidelityRatio = valid > 0 ? Math.min(100, Math.round((matched / valid) * 1000) / 10) : 100;
  const quranicVersesCount = (targetMarkdown?.match(/﴿[^﴾]+﴾/g) || []).length;
  const tablesCount = (targetMarkdown?.match(/\|[\s\S]*?\n\|(?:\s*:?-+:?\s*\|)+/g) || []).length;

  return {
    sourceWords: srcWords.length,
    targetWords: tgtWords.length,
    wordFidelityRatio,
    quranicVersesCount,
    tablesCount,
  };
}

/**
 * Generates clean plain text from refined Markdown.
 */
export function markdownToPlainTextCore(markdown) {
  if (!markdown) return '';
  return stripDiagramsForPlainText(markdown)
    .replace(/---PAGE_BREAK---/g, '\n----------------------------------------\n')
    .replace(/^---\s*$/gm, '\n------------------------\n')
    .replace(/\\text\{([^}]+)\}/g, '$1')
    .replace(/^#+\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/(?<!_)_([^_\n]+)_(?!_)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/<\/?(?:mark|u|ins|s|sup|sub)(?:\s[^>]*)?>/gi, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Executes the complete multi-stage linguistic, structural, and QA refinement pipeline.
 */
export function runFullRefinementPipeline(rawMarkdown) {
  if (!rawMarkdown || typeof rawMarkdown !== 'string') {
    return {
      markdown: '',
      plainText: '',
      isRtl: true,
      detectedLanguage: 'Arabic',
      qaReport: runStrictQAGatesCore(''),
      fidelitySummary: auditTextFidelityCore('', ''),
      autoFixedCount: 0,
    };
  }

  // Protect embedded SVG diagrams & cropped raster figures across all text refinement passes
  const { masked: protectedRaw, vault } = protectDiagramBlocks(rawMarkdown);

  // Stage 1: Canonical Arabic presentation forms + PUA + BIDI + mojibake + stacked diacritics
  let step1 = toStandardArabicCore(protectedRaw);

  // Stage 2: Structural cleaning (fake math, running headers/footers, normalize exam headings/ayahs, full MCQ normalization)
  let step2 = unwrapFakeMathCore(step1);
  step2 = pruneRunningHeadersCore(step2);
  step2 = normalizeExamPoetryAndAyahFormattingCore(step2);
  step2 = normalizeMcqStructureCore(step2);

  // Stage 3: Pattern & glued table header repair + bilingual boundary polish + final exam/poetry/ayah pass
  const { text: step3, patternFixes } = cleanKnownPatternsAndTablesCore(step2);
  const step3Exam = normalizeExamPoetryAndAyahFormattingCore(step3);

  // Stage 4: Strict QA Gates audit & automated repairs + post-OCR page-break hygiene
  const qaReport = runStrictQAGatesCore(
    runPostOcrCleaningGateCore(deglueArabicBoundariesCore(toStandardArabicCore(step3Exam)))
  );
  const finalMarkdown = restoreDiagramBlocks(qaReport.repairedText, vault);
  const plainText = markdownToPlainTextCore(finalMarkdown);
  const fidelitySummary = auditTextFidelityCore(
    stripDiagramsForPlainText(rawMarkdown),
    stripDiagramsForPlainText(finalMarkdown)
  );

  const arabicCount = countArabicCharactersCore(stripDiagramsForPlainText(finalMarkdown));
  const latinCount = countLatinCharactersCore(stripDiagramsForPlainText(finalMarkdown));
  const isRtl = isRightToLeftTextCore(stripDiagramsForPlainText(finalMarkdown));
  const detectedLanguage =
    arabicCount > 10 && latinCount > 10 ? 'Arabic & English' : isRtl ? 'Arabic' : 'English';

  return {
    markdown: finalMarkdown,
    plainText,
    isRtl,
    detectedLanguage,
    qaReport,
    fidelitySummary,
    autoFixedCount: patternFixes + qaReport.repairedCount,
  };
}
