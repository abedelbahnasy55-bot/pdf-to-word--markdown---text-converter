/**
 * Unified Publication-Grade Bilingual Word (.docx) Typography & BiDi Engine.
 *
 * Provides calibrated dual-script sizing (OOXML sz for Latin vs szCs for Arabic Complex Script),
 * strict script segmentation for mixed Arabic/English prose ("الكلام المتداخل"), selectable
 * typography profiles, and complete structural richness across Browser, Server, MCP, and CLI.
 */

import {
  toStandardArabicCore,
  isRightToLeftTextCore,
  containsArabicCore as containsArabic,
  normalizeMcqStructureCore,
  normalizeExamPoetryAndAyahFormattingCore,
  parseArabicPoetryLineCore,
  stripMarkdownNumberingCore,
  isLikelyMarkdownTableRowCore,
} from './arabicPipelineCore.js';
import {
  sanitizeDiagramSvg,
  validateSafeRasterImageDataUri,
  base64ToUint8Array,
  utf8StringToUint8Array,
  parseRasterImageDimensions,
  fitDiagramDimensionsForDocx,
  MINIMAL_TRANSPARENT_PNG_BYTES,
  protectDiagramBlocks,
  restoreDiagramBlocks,
} from './diagramCore.js';

export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * Strips XML 1.0 illegal control characters and unpaired UTF-16 surrogates
 * so OOXML generation never emits corrupted XML or throws during export.
 */
export function sanitizeXmlString(input) {
  if (input === null || input === undefined) return '';
  const str = String(input);
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    // High surrogate
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 < str.length) {
        const low = str.charCodeAt(i + 1);
        if (low >= 0xdc00 && low <= 0xdfff) {
          out += str[i] + str[i + 1];
          i++;
          continue;
        }
      }
      continue;
    }
    // Lone low surrogate
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    // Allowed XML 1.0 chars: 0x09 (\t), 0x0A (\n), 0x0D (\r), >= 0x20 except 0xFFFE/0xFFFF/0x7F
    if (
      code === 0x09 ||
      code === 0x0a ||
      code === 0x0d ||
      (code >= 0x20 && code !== 0x7f && code !== 0xfffe && code !== 0xffff)
    ) {
      out += str[i];
    }
  }
  return out;
}

export const DEFAULT_FONT_PROFILE = 'bilingual_publication';

export const TYPOGRAPHY_PROFILES = {
  bilingual_publication: {
    id: 'bilingual_publication',
    labelArabic: 'خط النشر الافتراضي (Amiri 14pt)',
    arabicFont: 'Amiri',
    englishFont: 'Plus Jakarta Sans',
    codeFont: 'Consolas',
    mathFont: 'Cambria Math',
    arabicBodyPt: 14,
    englishBodyPt: 14,
    lineSpacing: 360, // Exact 1.5x line spacing (1.5 * 240 = 360 twips)
    palette: {
      title: '0F172A',
      h1Text: '0B4F2C',
      h1Bg: 'F4F8F6',
      h1Border: '0B4F2C',
      h2Text: '1E3A8A',
      h2Border: '1E3A8A',
      h3Text: '9A6B00',
      h4Text: '334155',
      bodyText: '1E293B',
      quranText: '065F46',
      questionText: '7B1E1E',
      answerText: '065F46',
      bulletText: '0284C7',
      quoteBorder: '0284C7',
      codeText: 'B91C1C',
      codeBg: 'F1F5F9',
      mathText: '1E3A8A',
      tableHeaderBg: 'EEF2FF',
      tableAltBg: 'F8FAFC',
      tableOuterBorder: '1E3A8A',
      tableSideBorder: 'CBD5E1',
      tableInnerBorder: 'E2E8F0',
    },
  },
  heritage_azhari: {
    id: 'heritage_azhari',
    labelArabic: 'خط الكتب التراثية والأزهرية (Traditional Arabic 15pt)',
    arabicFont: 'Traditional Arabic',
    englishFont: 'Calibri',
    codeFont: 'Consolas',
    mathFont: 'Cambria Math',
    arabicBodyPt: 15,
    englishBodyPt: 11.5,
    lineSpacing: 300, // 1.25x comfortable clearance for Arabic diacritics (Tashkeel)
    palette: {
      title: '1A365D',
      h1Text: '0B4F2C',
      h1Bg: 'F7F2E3',
      h1Border: 'A67C00',
      h2Text: '1F3864',
      h2Border: '1F3864',
      h3Text: 'A67C00',
      h4Text: '2E4B73',
      bodyText: '1E293B',
      quranText: '065F46',
      questionText: '7B1E1E',
      answerText: '065F46',
      bulletText: '0284C7',
      quoteBorder: '0284C7',
      codeText: 'B91C1C',
      codeBg: 'F1F5F9',
      mathText: '1E3A8A',
      tableHeaderBg: 'F7F2E3',
      tableAltBg: 'FBF9F5',
      tableOuterBorder: 'A67C00',
      tableSideBorder: 'CBD5E1',
      tableInnerBorder: 'E2E8F0',
    },
  },
  academic_editorial: {
    id: 'academic_editorial',
    labelArabic: 'خط الأبحاث والرسائل العلمية (Amiri 13.5pt)',
    arabicFont: 'Amiri',
    englishFont: 'Times New Roman',
    codeFont: 'Consolas',
    mathFont: 'Cambria Math',
    arabicBodyPt: 13.5,
    englishBodyPt: 11.5,
    lineSpacing: 300,
    palette: {
      title: '0F172A',
      h1Text: '1E3A8A',
      h1Bg: 'F8FAFC',
      h1Border: '1E3A8A',
      h2Text: '1E293B',
      h2Border: '3B82F6',
      h3Text: '334155',
      h4Text: '475569',
      bodyText: '0F172A',
      quranText: '065F46',
      questionText: '7B1E1E',
      answerText: '065F46',
      bulletText: '1D4ED8',
      quoteBorder: '3B82F6',
      codeText: 'B91C1C',
      codeBg: 'F1F5F9',
      mathText: '1E3A8A',
      tableHeaderBg: 'EEF2FF',
      tableAltBg: 'F8FAFC',
      tableOuterBorder: '1E3A8A',
      tableSideBorder: 'CBD5E1',
      tableInnerBorder: 'E2E8F0',
    },
  },
  modern_crisp: {
    id: 'modern_crisp',
    labelArabic: 'خط المذكرات والامتحانات (Sakkal Majalla 14.5pt)',
    arabicFont: 'Sakkal Majalla',
    englishFont: 'Segoe UI',
    codeFont: 'Consolas',
    mathFont: 'Cambria Math',
    arabicBodyPt: 14.5,
    englishBodyPt: 11,
    lineSpacing: 290,
    palette: {
      title: '0F172A',
      h1Text: '0F766E',
      h1Bg: 'F0FDFA',
      h1Border: '0D9488',
      h2Text: '1E293B',
      h2Border: '0D9488',
      h3Text: '0F766E',
      h4Text: '334155',
      bodyText: '1E293B',
      quranText: '065F46',
      questionText: '991B1B',
      answerText: '065F46',
      bulletText: '0D9488',
      quoteBorder: '0D9488',
      codeText: 'BE123C',
      codeBg: 'F8FAFC',
      mathText: '1E3A8A',
      tableHeaderBg: 'CCFBF1',
      tableAltBg: 'F0FDFA',
      tableOuterBorder: '0D9488',
      tableSideBorder: 'CBD5E1',
      tableInnerBorder: 'E2E8F0',
    },
  },
  cairo_modern: {
    id: 'cairo_modern',
    labelArabic: 'خط عصري واضح (Cairo 12.5pt)',
    arabicFont: 'Cairo',
    englishFont: 'Calibri',
    codeFont: 'Consolas',
    mathFont: 'Cambria Math',
    arabicBodyPt: 12.5,
    englishBodyPt: 11,
    lineSpacing: 290,
    palette: {
      title: '1E293B',
      h1Text: '1D4ED8',
      h1Bg: 'EFF6FF',
      h1Border: '2563EB',
      h2Text: '1E293B',
      h2Border: '3B82F6',
      h3Text: '2563EB',
      h4Text: '475569',
      bodyText: '1E293B',
      quranText: '065F46',
      questionText: '991B1B',
      answerText: '065F46',
      bulletText: '2563EB',
      quoteBorder: '2563EB',
      codeText: 'B91C1C',
      codeBg: 'F1F5F9',
      mathText: '1E3A8A',
      tableHeaderBg: 'DBEAFE',
      tableAltBg: 'F8FAFC',
      tableOuterBorder: '2563EB',
      tableSideBorder: 'CBD5E1',
      tableInnerBorder: 'E2E8F0',
    },
  },
};

/**
 * Resolves typography configuration with proportional dual-script half-point sizes.
 */
export function resolveTypographyConfig(options = {}) {
  const typo = options.typography || options || {};
  const profileKey =
    typo.fontProfile && TYPOGRAPHY_PROFILES[typo.fontProfile]
      ? typo.fontProfile
      : DEFAULT_FONT_PROFILE;
  const baseProfile = TYPOGRAPHY_PROFILES[profileKey];

  const arabicFont = typo.arabicFont || baseProfile.arabicFont;
  const englishFont = typo.englishFont || baseProfile.englishFont;
  const codeFont = typo.codeFont || baseProfile.codeFont;
  const mathFont = typo.mathFont || baseProfile.mathFont;

  const arabicBodyPt =
    typeof typo.arabicSizePt === 'number' && typo.arabicSizePt >= 9 && typo.arabicSizePt <= 28
      ? typo.arabicSizePt
      : baseProfile.arabicBodyPt;
  const englishBodyPt =
    typeof typo.englishSizePt === 'number' && typo.englishSizePt >= 8 && typo.englishSizePt <= 24
      ? typo.englishSizePt
      : baseProfile.englishBodyPt;

  const lineSpacing =
    typeof typo.lineSpacing === 'number' && typo.lineSpacing >= 220 && typo.lineSpacing <= 480
      ? typo.lineSpacing
      : baseProfile.lineSpacing;

  const arHp = (deltaPt) => Math.round((arabicBodyPt + deltaPt) * 2);
  const enHp = (deltaPt) => Math.round((englishBodyPt + deltaPt) * 2);

  return {
    profileId: profileKey,
    arabicFont,
    englishFont,
    codeFont,
    mathFont,
    lineSpacing,
    palette: baseProfile.palette,
    sizes: {
      title: { cs: arHp(2), ascii: enHp(2) },           // Calm +2pt title (16pt on default 14pt)
      h1: { cs: arHp(1.5), ascii: enHp(1.5) },          // +1.5pt H1 (15.5pt on default)
      h2: { cs: arHp(0.5), ascii: enHp(0.5) },          // +0.5pt H2 (14.5pt on default)
      h3: { cs: arHp(0), ascii: enHp(0) },              // Uniform 14pt bold
      h4: { cs: arHp(0), ascii: enHp(0) },              // Uniform 14pt bold
      body: { cs: arHp(0), ascii: enHp(0) },            // 14pt AR / 14pt EN (28 half-pts)
      examPrefix: { cs: arHp(0), ascii: enHp(0) },      // Uniform with body question text
      quran: { cs: arHp(0), ascii: enHp(0) },           // Uniform 14pt Uthmani bold (matches prose)
      tableHeader: { cs: arHp(0), ascii: enHp(0) },     // Uniform 14pt in table headers
      tableBody: { cs: arHp(0), ascii: enHp(0) },       // Uniform 14pt in table cells (fully legible)
      quote: { cs: arHp(0), ascii: enHp(0) },           // Uniform 14pt blockquotes
      footnote: { cs: Math.max(24, arHp(-2)), ascii: Math.max(22, enHp(-1.5)) }, // >= 12pt AR / 11pt EN
      code: { cs: Math.max(22, enHp(-1)), ascii: Math.max(22, enHp(-1)) },      // >= 11pt monospace
    },
  };
}

/**
 * Creates calibrated OOXML TextRun properties with separate fonts and half-point sizes
 * for Latin/ASCII vs Arabic Complex Script, plus strict run-level direction and language.
 */
export function createDualScriptRunOptions(
  text,
  typoConfig,
  runIsArabic,
  role = 'body',
  extra = {}
) {
  const roleSizes = typoConfig.sizes[role] || typoConfig.sizes.body;
  const asciiSize = extra.size ?? roleSizes.ascii;
  const csSize = extra.sizeComplexScript ?? roleSizes.cs;

  const isCodeRole = role === 'code';
  const isMathRole = role === 'math';

  const asciiFont = isCodeRole
    ? typoConfig.codeFont
    : isMathRole
    ? typoConfig.mathFont
    : extra.asciiFont || typoConfig.englishFont;

  const csFont = isCodeRole
    ? typoConfig.codeFont
    : isMathRole
    ? typoConfig.mathFont
    : extra.arabicFont || typoConfig.arabicFont;

  const safeText = sanitizeXmlString(text);

  const base = {
    text: safeText,
    font: {
      ascii: asciiFont,
      hAnsi: asciiFont,
      cs: csFont,
      eastAsia: asciiFont,
    },
    size: asciiSize,
    sizeComplexScript: csSize,
    rightToLeft: Boolean(runIsArabic),
    language: runIsArabic ? { value: 'ar-SA', bidirectional: 'ar-SA' } : { value: 'en-US' },
  };

  if (extra.bold) {
    base.bold = true;
    base.boldComplexScript = true;
  }
  if (extra.italics) {
    base.italics = true;
    base.italicsComplexScript = true;
  }
  if (extra.underline) base.underline = extra.underline;
  if (extra.strike) base.strike = true;
  if (extra.superScript) base.superScript = true;
  if (extra.subScript) base.subScript = true;
  if (extra.color) base.color = extra.color;
  if (extra.highlight) base.highlight = extra.highlight;
  if (extra.shading) base.shading = extra.shading;

  return base;
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFD3E\uFD3F]/;
const LATIN_LETTER_RE = /[A-Za-z\u00C0-\u024F]/;

/**
 * Splits mixed Arabic/Latin strings into uniform-direction segments.
 *
 * Critical guarantees for "الكلام المتداخل" (interleaved Arabic & English):
 * 1) Single-word or multi-word English phrases (e.g. "Model Context Protocol", "PDF to Word")
 *    inside an Arabic sentence are ALWAYS isolated into an LTR segment (`isArabic: false`),
 *    while spaces between English words stay inside the single LTR segment so word order never flips.
 * 2) Parenthetical Latin phrases like "(MCP Server)" keep their opening and closing parentheses
 *    together inside the LTR segment so Word never mirrors brackets into ")Server MCP(".
 * 3) Multi-part technical/date tokens like "2026-11-15" or "v2.4.5" or URLs stay together as LTR.
 * 4) Standalone Arabic prose punctuation (، ؛ ؟) and Arabic-Indic numerals stay inside Arabic RTL segments.
 */
export function segmentByScript(text) {
  if (!text) return [];

  // Fast path: purely Latin/ASCII text with zero Arabic letters -> single clean LTR run
  if (!containsArabic(text) && !/[\uFD3E\uFD3F]/.test(text)) {
    return [{ text, isArabic: false }];
  }

  const segments = [];
  let i = 0;
  const n = text.length;

  const pushSeg = (segText, isArabic) => {
    if (!segText) return;
    const prev = segments[segments.length - 1];
    if (prev && prev.isArabic === isArabic) {
      prev.text += segText;
    } else {
      segments.push({ text: segText, isArabic });
    }
  };

  // Helper: check if an opening paren/bracket at index `pos` closes a purely non-Arabic Latin span
  const matchBalancedLatinBracket = (pos) => {
    const open = text[pos];
    const close = open === '(' ? ')' : open === '[' ? ']' : null;
    if (!close) return -1;
    let depth = 0;
    let hasLatin = false;
    for (let k = pos; k < n && k - pos < 160; k++) {
      const ch = text[k];
      if (ARABIC_CHAR_RE.test(ch)) return -1;
      if (LATIN_LETTER_RE.test(ch)) hasLatin = true;
      if (ch === open) depth++;
      else if (ch === close) {
        depth--;
        if (depth === 0) {
          return hasLatin ? k : -1;
        }
      }
    }
    return -1;
  };

  // Match compound LTR numeric patterns like 2026-11-15, 192.168.1.1, 3.14.1 (without Arabic digits)
  const matchCompoundNumericLtr = (pos) => {
    const slice = text.slice(pos);
    const m = slice.match(/^https?:\/\/[^\s\u0600-\u06FF]+|^v?\d+(?:[.\-/:]\d+){1,4}(?:\.\d+)?/);
    if (m && m[0]) {
      return pos + m[0].length;
    }
    return -1;
  };

  let arabicBuf = '';
  const flushArabic = () => {
    if (arabicBuf) {
      pushSeg(arabicBuf, true);
      arabicBuf = '';
    }
  };

  while (i < n) {
    const ch = text[i];

    // Case 1: Balanced bracketed Latin expression e.g. "(MCP Server)" or "[API v2]"
    if (ch === '(' || ch === '[') {
      const endBracket = matchBalancedLatinBracket(i);
      if (endBracket !== -1) {
        // Also check if another Latin phrase continues immediately after closing bracket
        let end = endBracket + 1;
        while (end < n) {
          const rest = text.slice(end);
          const contMatch = rest.match(/^[ \t,/:\-–—+]+[A-Za-z0-9\u00C0-\u024F._+\-/@#&=:%~()[\]]*/);
          if (contMatch && LATIN_LETTER_RE.test(contMatch[0])) {
            end += contMatch[0].length;
          } else {
            break;
          }
        }
        flushArabic();
        pushSeg(text.slice(i, end), false);
        i = end;
        continue;
      }
    }

    // Case 2: URLs or compound version/date numeric tokens (e.g. https://..., 2026-11-15)
    if (ch === 'h' || /[0-9v]/.test(ch)) {
      const urlOrCompoundEnd = matchCompoundNumericLtr(i);
      if (urlOrCompoundEnd !== -1 && !LATIN_LETTER_RE.test(ch)) {
        // Starts with a digit compound (dates/versions)
        flushArabic();
        pushSeg(text.slice(i, urlOrCompoundEnd), false);
        i = urlOrCompoundEnd;
        continue;
      }
      if (ch === 'h' && text.slice(i).startsWith('http')) {
        if (urlOrCompoundEnd !== -1) {
          flushArabic();
          pushSeg(text.slice(i, urlOrCompoundEnd), false);
          i = urlOrCompoundEnd;
          continue;
        }
      }
    }

    // Case 3: Latin letter starts an LTR span (can include digits, symbols, spaces between Latin words, and trailing paired brackets with Latin)
    if (LATIN_LETTER_RE.test(ch)) {
      flushArabic();
      let end = i + 1;
      while (end < n) {
        const c = text[end];
        if (ARABIC_CHAR_RE.test(c)) break;

        // Direct Latin/digit/technical characters
        if (/[A-Za-z0-9\u00C0-\u024F._+\-/@#&=:%~]/.test(c)) {
          // Avoid swallowing trailing Arabic sentence punctuation glued to end like a stray colon unless part of URL/time
          end++;
          continue;
        }

        // Balanced bracket inside or right after Latin phrase, e.g. "React (v19)"
        if (c === '(' || c === '[') {
          const bEnd = matchBalancedLatinBracket(end);
          if (bEnd !== -1) {
            end = bEnd + 1;
            continue;
          }
        }

        // Spaces / comma / slash / ampersand / hyphen connecting to MORE Latin or balanced Latin brackets or compound digits
        if (/[ \t,/:\-–—&+]/.test(c)) {
          let look = end + 1;
          while (look < n && /[ \t,/:\-–—&+0-9]/.test(text[look])) {
            look++;
          }
          if (look < n && (LATIN_LETTER_RE.test(text[look]) || ((text[look] === '(' || text[look] === '[') && matchBalancedLatinBracket(look) !== -1))) {
            end++;
            continue;
          }
          // Check digit immediately attached to Latin e.g. "PDF 2" where '2' ends a Latin phrase? Keep "HTTP 429" together!
          if (c === ' ' && end + 1 < n && /[0-9]/.test(text[end + 1])) {
            let numEnd = end + 1;
            while (numEnd < n && /[0-9.\-/:%]/.test(text[numEnd])) numEnd++;
            // Attach number if followed by boundary/Latin (e.g. "HTTP 429" or "Node 22") rather than standalone next Arabic clause
            const afterNum = text[numEnd];
            if (!afterNum || !ARABIC_CHAR_RE.test(afterNum)) {
              // Peek past spaces after the number: only absorb number into Latin run if NO Arabic follows or if clearly version/code (e.g. after uppercase acronym or before Latin)
              const prevWord = text.slice(i, end).trim();
              if (/^[A-Za-z0-9\-]+$/.test(prevWord)) {
                end = numEnd;
                continue;
              }
            }
          }
        }

        break;
      }

      // Trim any trailing weak punctuation like '.' ',' ':' from end of LTR run when followed by Arabic prose,
      // unless inside abbreviations/dots like "e.g." inside purely technical context
      let rawLatin = text.slice(i, end);
      while (rawLatin.length > 1 && /[ \t,:;/]$/.test(rawLatin)) {
        rawLatin = rawLatin.slice(0, -1);
        end--;
      }
      // Also don't swallow trailing single period right before Arabic text
      if (rawLatin.endsWith('.') && end < n && ARABIC_CHAR_RE.test(text.slice(end).trimStart()[0] || '')) {
        rawLatin = rawLatin.slice(0, -1);
        end--;
      }

      pushSeg(rawLatin, false);
      i = end;
      continue;
    }

    // Default: Arabic or Arabic-context character
    arabicBuf += ch;
    i++;
  }

  flushArabic();
  return segments;
}

/**
 * Determines paragraph-level RTL direction cleanly.
 * Mixed Arabic+English paragraphs stay RTL (`isRtl`), while purely English/Latin lines
 * (zero Arabic characters and at least 2 Latin letters) flow cleanly LTR even inside RTL books!
 */
export function resolveParagraphDirection(lineText, documentIsRtl) {
  if (!documentIsRtl) return false;
  if (!lineText) return true;
  if (containsArabic(lineText) || /[\uFD3E\uFD3F]/.test(lineText)) return true;
  const latinCount = (lineText.match(/[A-Za-z]/g) || []).length;
  return latinCount < 2;
}

const SUB_DIGITS = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉' };
const SUP_DIGITS = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };

function cleanMathForDocx(rawMath) {
  return rawMath
    .replace(/\\overrightarrow\{(?:\\text\{([^}]+)\}|([^}]+))\}/g, '$1$2⃗')
    .replace(/\\vec\{(?:\\text\{([^}]+)\}|([^}]+))\}/g, '$1$2⃗')
    .replace(/\\overline\{(?:\\text\{([^}]+)\}|([^}]+))\}/g, '$1$2‾')
    .replace(/\\widehat\{(?:\\text\{([^}]+)\}|([^}]+))\}/g, '∠$1$2')
    .replace(/\\text\{([^}]+)\}/g, '$1')
    .replace(/\\mathrm\{([^}]+)\}/g, '$1')
    .replace(/\\mathbf\{([^}]+)\}/g, '$1')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1 ÷ $2)')
    .replace(/\\sqrt\{([^}]+)\}/g, '√($1)')
    .replace(/\^\{?\\circ\}?/g, '°')
    .replace(/\\circ/g, '°')
    .replace(/\\perp/g, '⊥')
    .replace(/\\angle/g, '∠')
    .replace(/\\triangle/g, '△')
    .replace(/\\cdot/g, '·')
    .replace(/\\equiv/g, '≡')
    .replace(/\\Rightarrow/g, '⇒')
    .replace(/\\Leftrightarrow/g, '⇔')
    .replace(/\\langle/g, '⟨')
    .replace(/\\rangle/g, '⟩')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\pm/g, '±')
    .replace(/\\le/g, '≤')
    .replace(/\\ge/g, '≥')
    .replace(/\\ne/g, '≠')
    .replace(/\\approx/g, '≈')
    .replace(/\\infty/g, '∞')
    .replace(/\\theta/g, 'θ')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\pi/g, 'π')
    .replace(/\\therefore/g, '∴')
    .replace(/\\because/g, '∵')
    .replace(/\\parallel/g, '//')
    .replace(/\\left\(/g, '(')
    .replace(/\\right\)/g, ')')
    .replace(/\\left\[/g, '[')
    .replace(/\\right\]/g, ']')
    .replace(/\\left\\{/g, '{')
    .replace(/\\right\\}/g, '}')
    .replace(/\\\|/g, '||')
    .replace(/\\cos/g, 'cos')
    .replace(/\\sin/g, 'sin')
    .replace(/\\tan/g, 'tan')
    .replace(/\\;/g, ' ')
    .replace(/\\,/g, ' ')
    .replace(/\\quad/g, '  ')
    .replace(/\\qquad/g, '   ')
    .replace(/_\{?([0-9]+)\}?/g, (_m, digits) =>
      digits
        .split('')
        .map((d) => SUB_DIGITS[d] || d)
        .join('')
    )
    .replace(/\^\{?([0-9]+)\}?/g, (_m, digits) =>
      digits
        .split('')
        .map((d) => SUP_DIGITS[d] || d)
        .join('')
    )
    .replace(/\\[a-zA-Z]+/g, '')
    .trim();
}

function convertHtmlTablesToMarkdown(text) {
  if (!text || !text.includes('<table')) return text;
  return text.replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_, tableContent) => {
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
              .replace(/<br\s*\/?>/gi, '__DOCX_CELL_BR__')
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
    const padRows = rows.map((r) => {
      const copy = [...r];
      while (copy.length < maxCols) copy.push('');
      return copy;
    });
    const header = padRows[0];
    const sep = Array(maxCols).fill('---');
    return `\n\n| ${header.join(' | ')} |\n| ${sep.join(' | ')} |\n${padRows
      .slice(1)
      .map((r) => `| ${r.join(' | ')} |`)
      .join('\n')}\n\n`;
  });
}

function prepareMarkdownForDocx(raw) {
  if (!raw) return '';
  // Protect sanitized diagram-svg fences & embedded raster data URIs before any text cleanup
  const { masked: diagMasked, vault: diagVault } = protectDiagramBlocks(raw);
  let text = toStandardArabicCore(sanitizeXmlString(diagMasked));
  text = convertHtmlTablesToMarkdown(text);

  // Protect <br> tags inside Markdown table rows so cells stay on the same row and render as multi-line paragraphs
  text = text.replace(/^([^\n]*\|[^\n]*\|[^\n]*)$/gm, (rowLine) =>
    rowLine.replace(/<br\s*\/?>|<\/br>/gi, '__DOCX_CELL_BR__')
  );

  const cleaned = sanitizeXmlString(
    text
      .replace(/---PAGE[\s_]?BREAK[A-Z]*---/gi, '\n\n---PAGE_BREAK---\n\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/br>/gi, '\n')
      .replace(/&nbsp;/gi, ' ')
      .replace(/<\/?(span|div|p|strong|em|b|i)(?=[\s/>])[^>]*>/gi, '')
      // Strip only unembedded external image links; real embedded data:image figures are protected in diagVault
      .replace(/!\[[^\]]*\]\((?!data:image\/)[^)]+\)/gi, '')
      .replace(/^\s*\|\s*[-:]+\s*\|\s*$/gm, '')
      .replace(/^([\d\u0660-\u0669]{1,3}\))(?=[\u0621-\u064A\u0671])/gm, '$1 ')
      .replace(/\u200B/g, '')
  );

  const normalized = normalizeExamPoetryAndAyahFormattingCore(
    normalizeMcqStructureCore(normalizeExamPoetryAndAyahFormattingCore(cleaned))
  )
    .replace(/(?:---PAGE_BREAK---\s*){2,}/g, '---PAGE_BREAK---\n\n')
    .replace(/^(?:\s*---PAGE_BREAK---\s*)+/, '')
    .replace(/(?:\s*---PAGE_BREAK---\s*)+$/, '');
  return restoreDiagramBlocks(normalized, diagVault);
}

/**
 * Generates OOXML Document binary (Uint8Array) using injected `docx` and `JSZip` constructors.
 * Works identically in Node.js (MCP/CLI) and Browser bundles (via docxExporter.ts).
 */
export async function buildDocxBinary(options, deps) {
  const { docx, JSZip, svgToPng } = deps;
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    ImageRun,
    HeadingLevel,
    AlignmentType,
    Table,
    TableRow,
    TableCell,
    BorderStyle,
    WidthType,
    TableLayoutType,
    VerticalAlign,
    Footer,
    PageNumber,
    convertInchesToTwip,
    ShadingType,
    PageBreak,
    FootnoteReferenceRun,
    UnderlineType,
  } = docx;

  const typoConfig = resolveTypographyConfig(options);
  const { palette } = typoConfig;
  const numberingMode = options.numberingMode === 'strip_all' ? 'strip_all' : 'preserve_source';
  const preparedMarkdown = prepareMarkdownForDocx(options.markdown || '');
  const rawMarkdown =
    numberingMode === 'strip_all'
      ? stripMarkdownNumberingCore(preparedMarkdown)
      : preparedMarkdown;
  const isRtl =
    options.isRtl !== undefined
      ? Boolean(options.isRtl)
      : options.direction === 'ltr'
      ? false
      : options.direction === 'rtl'
      ? true
      : isRightToLeftTextCore(rawMarkdown);

  const title = sanitizeXmlString(options.title || '');
  const author = sanitizeXmlString(options.author || 'Document Publishing Studio');

  const underlineStyle = { type: UnderlineType ? UnderlineType.SINGLE : 'single' };

  // Parse inline formatting using dual-script calibrated runs (supports nested bold/italic/underline/highlight/sup/sub/strike)
  const parseInlineRuns = (text, role = 'body', footnoteIdMap = new Map(), baseExtra = {}, paraRtl = isRtl, depth = 0) => {
    const runs = [];
    if (!text) return runs;
    if (depth > 6) {
      return [new TextRun(createDualScriptRunOptions(String(text), typoConfig, paraRtl, role, baseExtra))];
    }

    const pushSegmented = (content, runRole, extra = {}) => {
      if (!content) return;
      const mergedExtra = { ...baseExtra, ...extra };
      const segments = segmentByScript(content);
      for (const segment of segments) {
        if (!segment.text) continue;
        // Treat segment as Arabic RTL if segment is Arabic (or neutral inside RTL line without Latin)
        const runIsArabic = paraRtl ? segment.isArabic : false;
        runs.push(
          new TextRun(createDualScriptRunOptions(segment.text, typoConfig, runIsArabic, runRole, mergedExtra))
        );
      }
    };

    const pushNested = (inner, extra = {}) => {
      if (!inner) return;
      if (depth >= 4 || !/[<*~`$\[﴿]/.test(inner)) {
        pushSegmented(inner, role, extra);
        return;
      }
      const nestedRuns = parseInlineRuns(
        inner,
        role,
        footnoteIdMap,
        { ...baseExtra, ...extra },
        paraRtl,
        depth + 1
      );
      runs.push(...nestedRuns);
    };

    const regex =
      /(<u(?:\s[^>]*)?>[\s\S]*?<\/u>|<ins(?:\s[^>]*)?>[\s\S]*?<\/ins>|<mark(?:\s[^>]*)?>[\s\S]*?<\/mark>|<sup(?:\s[^>]*)?>[\s\S]*?<\/sup>|<sub(?:\s[^>]*)?>[\s\S]*?<\/sub>|<s(?:\s[^>]*)?>[\s\S]*?<\/s>|~~[^~\n]+~~|﴿[^﴾]+﴾|\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$|\*\*\*[^\n]+?\*\*\*|\*\*[^\n]+?\*\*|\*(?!\*)[^\n*]+?\*(?!\*)|`.*?`|\[\^[^\]]+\]|\t|[^*`\$\[<﴿~\t]+|<(?!\/?(?:mark|u|ins|s|sup|sub)\b)[^>]*>)/gi;
    let match;
    let lastPos = -1;
    let cursor = 0;
    let loopCount = 0;
    let pendingPlain = '';
    const flushPlain = () => {
      if (pendingPlain) {
        pushSegmented(pendingPlain, role);
        pendingPlain = '';
      }
    };

    while ((match = regex.exec(text)) !== null) {
      if (match[0].length === 0 || match.index === lastPos) {
        regex.lastIndex++;
        continue;
      }
      if (match.index > cursor) {
        pendingPlain += text.slice(cursor, match.index);
      }
      lastPos = match.index;
      cursor = regex.lastIndex;
      if (++loopCount > 50000) break;

      const part = match[0];

      if (/^<u(?:\s[^>]*)?>[\s\S]*<\/u>$/i.test(part)) {
        flushPlain();
        const inner = part.replace(/^<u(?:\s[^>]*)?>|<\/u>$/gi, '');
        pushNested(inner, { underline: underlineStyle });
      } else if (/^<ins(?:\s[^>]*)?>[\s\S]*<\/ins>$/i.test(part)) {
        flushPlain();
        const inner = part.replace(/^<ins(?:\s[^>]*)?>|<\/ins>$/gi, '');
        pushNested(inner, { underline: underlineStyle });
      } else if (/^<mark(?:\s[^>]*)?>[\s\S]*<\/mark>$/i.test(part)) {
        flushPlain();
        const inner = part.replace(/^<mark(?:\s[^>]*)?>|<\/mark>$/gi, '');
        pushNested(inner, { highlight: 'yellow' });
      } else if (/^<sup(?:\s[^>]*)?>[\s\S]*<\/sup>$/i.test(part)) {
        flushPlain();
        const inner = part.replace(/^<sup(?:\s[^>]*)?>|<\/sup>$/gi, '');
        pushNested(inner, { superScript: true });
      } else if (/^<sub(?:\s[^>]*)?>[\s\S]*<\/sub>$/i.test(part)) {
        flushPlain();
        const inner = part.replace(/^<sub(?:\s[^>]*)?>|<\/sub>$/gi, '');
        pushNested(inner, { subScript: true });
      } else if (/^<s(?:\s[^>]*)?>[\s\S]*<\/s>$/i.test(part)) {
        flushPlain();
        const inner = part.replace(/^<s(?:\s[^>]*)?>|<\/s>$/gi, '');
        pushNested(inner, { strike: true });
      } else if (part.startsWith('~~') && part.endsWith('~~') && part.length >= 4) {
        flushPlain();
        pushNested(part.slice(2, -2), { strike: true });
      } else if (part.startsWith('﴿') && part.endsWith('﴾') && part.length >= 3) {
        flushPlain();
        runs.push(
          new TextRun(
            createDualScriptRunOptions(part, typoConfig, true, 'quran', {
              ...baseExtra,
              bold: true,
              color: palette.quranText,
              sizeComplexScript: Math.max(typoConfig.sizes.quran.cs, typoConfig.sizes[role]?.cs || 0),
            })
          )
        );
      } else if (part === '\t') {
        flushPlain();
        runs.push(new TextRun(createDualScriptRunOptions('\t', typoConfig, paraRtl, role, baseExtra)));
      } else if (part.startsWith('$$') && part.endsWith('$$') && part.length >= 4) {
        flushPlain();
        const cleanMath = cleanMathForDocx(part.slice(2, -2));
        if (containsArabic(cleanMath)) {
          pushSegmented(` ${cleanMath} `, 'body', { bold: true, color: palette.mathText });
        } else {
          runs.push(
            new TextRun(
              createDualScriptRunOptions(` ${cleanMath} `, typoConfig, false, 'math', {
                ...baseExtra,
                bold: true,
                color: palette.mathText,
              })
            )
          );
        }
      } else if (part.startsWith('$') && part.endsWith('$') && part.length >= 2) {
        const innerMath = part.slice(1, -1).trim();
        const isRealMath =
          /[\^_\\]|[\+\*\/\=<>±×÷≤≥≠≈∑∫√°⊥∠△]|\\(?:frac|sqrt|times|pm|approx|le|ge|neq|sum|int|sin|cos|tan|pi|alpha|beta|theta|gamma|delta|sigma|infty|parallel|vec|overrightarrow|perp|angle|circ)/.test(
            innerMath
          );
        if (isRealMath) {
          flushPlain();
          const cleanMath = cleanMathForDocx(innerMath);
          if (containsArabic(cleanMath)) {
            pushSegmented(` ${cleanMath} `, 'body', { color: palette.mathText });
          } else {
            runs.push(
              new TextRun(
                createDualScriptRunOptions(` ${cleanMath} `, typoConfig, false, 'math', {
                  ...baseExtra,
                  color: palette.mathText,
                })
              )
            );
          }
        } else {
          // Fake math wrapper (e.g. $٣٤٪$, $أ$) -> render cleanly as normal bilingual prose
          pendingPlain += innerMath;
        }
      } else if (part.startsWith('***') && part.endsWith('***') && part.length >= 6) {
        flushPlain();
        pushNested(part.slice(3, -3), { bold: true, italics: true });
      } else if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
        flushPlain();
        pushNested(part.slice(2, -2), { bold: true });
      } else if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
        flushPlain();
        pushNested(part.slice(1, -1), { italics: true });
      } else if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
        flushPlain();
        runs.push(
          new TextRun(
            createDualScriptRunOptions(part.slice(1, -1), typoConfig, false, 'code', {
              ...baseExtra,
              color: palette.codeText,
              shading: { fill: 'F3F4F6', type: ShadingType.CLEAR },
            })
          )
        );
      } else if (part.startsWith('[^') && part.endsWith(']') && FootnoteReferenceRun) {
        const fnRef = part.slice(2, -1);
        const fnId = footnoteIdMap.get(fnRef);
        if (fnId) {
          flushPlain();
          runs.push(new FootnoteReferenceRun(fnId));
        } else {
          pendingPlain += part;
        }
      } else {
        const cleanPart = part
          .replace(/\\text\{([^}]+)\}/g, '$1')
          .replace(/<(?!\/?(?:mark|u|ins|s|sup|sub)\b)[^>]*>/gi, '');
        if (cleanPart) {
          pendingPlain += cleanPart;
        }
      }
    }

    if (cursor < text.length) {
      pendingPlain += text.slice(cursor);
    }
    flushPlain();

    if (runs.length === 0) {
      pushSegmented(text, role);
    }
    return runs;
  };

  // Extract footnotes
  const footnoteRegex = /^\[\^([^\]]+)\]:\s*(.*)$/gm;
  const footnotesData = {};
  const footnoteIdMap = new Map();
  let fnCounter = 1;
  let fnMatch;

  while ((fnMatch = footnoteRegex.exec(rawMarkdown)) !== null) {
    const fnRef = fnMatch[1];
    const fnText = fnMatch[2];
    footnoteIdMap.set(fnRef, fnCounter);
    const fnRtl = resolveParagraphDirection(fnText, isRtl);

    footnotesData[fnCounter] = {
      children: [
        new Paragraph({
          alignment: fnRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: fnRtl,
          spacing: { before: 40, after: 40, line: Math.max(240, typoConfig.lineSpacing - 40) },
          children: parseInlineRuns(fnText.trim(), 'footnote', new Map(), { color: palette.bodyText }, fnRtl),
        }),
      ],
    };
    fnCounter++;
  }

  const markdown = rawMarkdown.replace(/^\[\^([^\]]+)\]:\s*(.*)$/gm, '').trim();
  const lines = markdown.split('\n');
  const children = [];

  const marginSideTwips = convertInchesToTwip(0.7);
  const a4WidthTwips = 11906;
  const printableWidthTwips = Math.max(7200, a4WidthTwips - marginSideTwips * 2);

  let lastElementType = 'start'; // 'start' | 'empty' | 'heading' | 'table' | 'pageBreak' | 'content'

  // Title paragraph
  if (title && title.trim()) {
    const titleRtl = resolveParagraphDirection(title, isRtl);
    children.push(
      new Paragraph({
        heading: HeadingLevel.TITLE,
        alignment: titleRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
        bidirectional: titleRtl,
        keepNext: true,
        spacing: { before: 80, after: 180, line: typoConfig.lineSpacing },
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: palette.tableSideBorder } },
        children: parseInlineRuns(
          title.trim(),
          'title',
          footnoteIdMap,
          { bold: true, color: palette.title },
          titleRtl
        ),
      })
    );
    lastElementType = 'heading';
  }

  let inTable = false;
  let tableRowsData = [];

  const splitMarkdownTableRow = (rowLine) => {
    let cleanLine = rowLine.trim();
    if (cleanLine.startsWith('|')) cleanLine = cleanLine.slice(1);
    if (cleanLine.endsWith('|') && !cleanLine.endsWith('\\|')) cleanLine = cleanLine.slice(0, -1);
    return cleanLine
      .split(/(?<!\\)\|/)
      .map((c) => c.replace(/\\\|/g, '|').trim());
  };

  const computeProportionalColWidths = (rows, numCols, totalTwips) => {
    if (numCols <= 1) return [totalTwips];
    const maxLens = Array(numCols).fill(2);
    for (const row of rows) {
      for (let c = 0; c < numCols; c++) {
        const plain = (row[c] || '')
          .replace(/__DOCX_CELL_BR__/g, ' ')
          .replace(/<[^>]+>/g, '')
          .replace(/\*\*|__|~~|\*/g, '')
          .trim();
        // If multi-line cell, use longest line rather than total char sum
        const longestPart = (row[c] || '')
          .split('__DOCX_CELL_BR__')
          .reduce((mx, part) => Math.max(mx, part.replace(/<[^>]+>/g, '').trim().length), 0);
        const effLen = Math.min(80, Math.max(longestPart || plain.length, 2));
        if (effLen > maxLens[c]) maxLens[c] = effLen;
      }
    }
    // Square-root weighting prevents narrow number columns from collapsing & wide paragraphs from starving siblings
    const weights = maxLens.map((len) => Math.max(2.2, Math.sqrt(len) * 2.2));
    const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
    const minColWidth = Math.min(950, Math.floor((totalTwips * 0.45) / numCols));

    const widths = weights.map((w) => Math.max(minColWidth, Math.round((w / totalWeight) * totalTwips)));
    // Normalize strictly so sum(widths) === totalTwips
    const currentSum = widths.reduce((a, b) => a + b, 0);
    let diff = totalTwips - currentSum;
    if (diff !== 0) {
      // Adjust widest column first so proportions remain crisp
      let widestIdx = 0;
      for (let c = 1; c < numCols; c++) {
        if (widths[c] > widths[widestIdx]) widestIdx = c;
      }
      widths[widestIdx] = Math.max(minColWidth, widths[widestIdx] + diff);
    }
    return widths;
  };

  const flushTable = () => {
    if (tableRowsData.length === 0) return;

    let colAlignMarkers = [];
    const validRows = [];
    for (const row of tableRowsData) {
      const isSepRow = row.every((cell) => /^[\s:-]+$/.test(cell));
      if (isSepRow) {
        if (colAlignMarkers.length === 0) {
          colAlignMarkers = row.map((cell) => {
            const c = cell.trim();
            if (c.startsWith(':') && c.endsWith(':')) return 'center';
            if (c.endsWith(':')) return 'right';
            if (c.startsWith(':')) return 'left';
            return 'auto';
          });
        }
      } else {
        validRows.push(row);
      }
    }

    if (validRows.length > 0) {
      const numCols = Math.max(1, ...validRows.map((r) => r.length));
      const colWidths = computeProportionalColWidths(validRows, numCols, printableWidthTwips);
      const tableSampleText = validRows.map((r) => r.join(' ')).join(' ');
      const tableIsRtl = resolveParagraphDirection(tableSampleText, isRtl);
      const cellLineSpacing = Math.max(240, typoConfig.lineSpacing - 40);

      const docxRows = validRows.map((row, rowIndex) => {
        const isHeader = rowIndex === 0;
        const cells = [];
        for (let colIdx = 0; colIdx < numCols; colIdx++) {
          const rawCellText = (row[colIdx] || '').trim();
          const cellLines = rawCellText.split('__DOCX_CELL_BR__');
          const cellSample = cellLines.join(' ').trim();
          const cellRtl = resolveParagraphDirection(cellSample, tableIsRtl);
          const colAlign = colAlignMarkers[colIdx] || 'auto';

          // NOTE on docx@9.7.1 OOXML BiDi: with bidirectional: true, AlignmentType.RIGHT emits <w:jc w:val="left"/> (visual RIGHT in RTL Word) and AlignmentType.LEFT emits <w:jc w:val="right"/> (visual LEFT).
          const cellAlignment =
            colAlign === 'center'
              ? AlignmentType.CENTER
              : colAlign === 'right'
              ? AlignmentType.RIGHT
              : colAlign === 'left' && !cellRtl
              ? AlignmentType.LEFT
              : cellRtl
              ? AlignmentType.RIGHT
              : AlignmentType.LEFT;

          const cellParagraphs = (cellLines.length > 0 ? cellLines : ['']).map(
            (lineContent, lIdx) =>
              new Paragraph({
                alignment: cellAlignment,
                bidirectional: cellRtl,
                spacing: {
                  before: lIdx === 0 ? 20 : 10,
                  after: lIdx === cellLines.length - 1 ? 20 : 10,
                  line: cellLineSpacing,
                },
                children: parseInlineRuns(
                  lineContent.trim(),
                  isHeader ? 'tableHeader' : 'tableBody',
                  footnoteIdMap,
                  isHeader ? { bold: true, color: palette.title } : { color: palette.bodyText },
                  cellRtl
                ),
              })
          );

          cells.push(
            new TableCell({
              width: { size: colWidths[colIdx], type: WidthType.DXA },
              ...(VerticalAlign ? { verticalAlign: VerticalAlign.CENTER } : {}),
              shading: isHeader
                ? { fill: palette.tableHeaderBg, type: ShadingType.CLEAR }
                : rowIndex % 2 === 1
                ? { fill: palette.tableAltBg, type: ShadingType.CLEAR }
                : undefined,
              margins: { top: 100, bottom: 100, left: 130, right: 130 },
              ...(isHeader
                ? {
                    borders: {
                      bottom: { style: BorderStyle.SINGLE, size: 8, color: palette.tableOuterBorder },
                    },
                  }
                : {}),
              children: cellParagraphs,
            })
          );
        }
        return new TableRow({ children: cells, tableHeader: isHeader, cantSplit: true });
      });

      children.push(
        new Table({
          columnWidths: colWidths,
          rows: docxRows,
          width: { size: printableWidthTwips, type: WidthType.DXA },
          ...(TableLayoutType ? { layout: TableLayoutType.FIXED } : {}),
          alignment: AlignmentType.CENTER,
          visuallyRightToLeft: tableIsRtl,
          borders: {
            top: { style: BorderStyle.SINGLE, size: 8, color: palette.tableOuterBorder },
            bottom: { style: BorderStyle.SINGLE, size: 8, color: palette.tableOuterBorder },
            left: { style: BorderStyle.SINGLE, size: 4, color: palette.tableSideBorder },
            right: { style: BorderStyle.SINGLE, size: 4, color: palette.tableSideBorder },
            insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: palette.tableInnerBorder },
            insideVertical: { style: BorderStyle.SINGLE, size: 4, color: palette.tableInnerBorder },
          },
        })
      );
      children.push(new Paragraph({ spacing: { before: 0, after: 100 }, bidirectional: isRtl }));
      lastElementType = 'table';
    }

    tableRowsData = [];
    inTable = false;
  };

  let poetryRowsData = [];

  const flushPoetryBlock = () => {
    if (poetryRowsData.length === 0) return;
    const gapWidth = Math.round(printableWidthTwips * 0.08);
    const halfWidth = Math.floor((printableWidthTwips - gapWidth) / 2);
    const leftRemainder = printableWidthTwips - halfWidth - gapWidth;
    const poetryColWidths = [halfWidth, gapWidth, leftRemainder];
    const noBorder = { style: BorderStyle.NONE, size: 0, color: 'auto' };

    const docxPoetryRows = poetryRowsData.map((verse) => {
      const makeHemistichCell = (content, widthTwips, prefixNum) => {
        const inlineChildren = parseInlineRuns(content, 'body', footnoteIdMap, { color: palette.bodyText }, true);
        if (prefixNum) {
          inlineChildren.unshift(
            new TextRun(
              createDualScriptRunOptions(`${prefixNum} `, typoConfig, true, 'body', {
                bold: true,
                color: palette.h2Text,
              })
            )
          );
        }
        return new TableCell({
          width: { size: widthTwips, type: WidthType.DXA },
          ...(VerticalAlign ? { verticalAlign: VerticalAlign.CENTER } : {}),
          margins: { top: 48, bottom: 48, left: 60, right: 60 },
          borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              bidirectional: true,
              keepLines: true,
              spacing: { before: 12, after: 12, line: typoConfig.lineSpacing },
              children: inlineChildren,
            }),
          ],
        });
      };

      const displayDivider =
        !verse.divider || !verse.divider.trim()
          ? ' '
          : verse.divider === '***'
            ? '✦'
            : verse.divider;

      const gutterCell = new TableCell({
        width: { size: gapWidth, type: WidthType.DXA },
        ...(VerticalAlign ? { verticalAlign: VerticalAlign.CENTER } : {}),
        margins: { top: 48, bottom: 48, left: 20, right: 20 },
        borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            bidirectional: true,
            keepLines: true,
            spacing: { before: 12, after: 12, line: typoConfig.lineSpacing },
            children: [
              new TextRun(
                createDualScriptRunOptions(displayDivider, typoConfig, false, 'body', {
                  color: '64748B',
                })
              ),
            ],
          }),
        ],
      });

      return new TableRow({
        cantSplit: true,
        children: [
          makeHemistichCell(
            verse.right,
            halfWidth,
            numberingMode === 'strip_all' ? '' : verse.verseNumber
          ),
          gutterCell,
          makeHemistichCell(verse.left, leftRemainder, ''),
        ],
      });
    });

    children.push(
      new Table({
        columnWidths: poetryColWidths,
        rows: docxPoetryRows,
        width: { size: printableWidthTwips, type: WidthType.DXA },
        ...(TableLayoutType ? { layout: TableLayoutType.FIXED } : {}),
        alignment: AlignmentType.CENTER,
        visuallyRightToLeft: true,
        borders: {
          top: noBorder,
          bottom: noBorder,
          left: noBorder,
          right: noBorder,
          insideHorizontal: noBorder,
          insideVertical: noBorder,
        },
      })
    );
    children.push(new Paragraph({ spacing: { before: 0, after: 80 }, bidirectional: isRtl }));
    poetryRowsData = [];
    lastElementType = 'table';
  };

  let inCodeBlock = false;
  let codeBlockLang = '';
  let codeBlockLines = [];

  const pushDiagramCaptionParagraph = (captionText) => {
    const cleanCaption = sanitizeXmlString(captionText || '').trim();
    if (!cleanCaption) return;
    const capRtl = resolveParagraphDirection(cleanCaption, isRtl);
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        bidirectional: capRtl,
        keepLines: true,
        spacing: { before: 30, after: 120, line: Math.max(240, typoConfig.lineSpacing - 40) },
        children: parseInlineRuns(
          cleanCaption,
          'footnote',
          footnoteIdMap,
          { italics: true, color: '475569' },
          capRtl
        ),
      })
    );
  };

  const pushSvgDiagramBlock = async (svgSource) => {
    const sanitized = sanitizeDiagramSvg(svgSource);
    if (!sanitized.valid) return;

    const dims = fitDiagramDimensionsForDocx(sanitized.width, sanitized.height, 480, 400);
    const caption = sanitized.caption || '';

    if (ImageRun) {
      let pngFallback = null;
      if (typeof svgToPng === 'function') {
        try {
          pngFallback = await svgToPng(sanitized.svg, dims.width, dims.height);
        } catch {
          pngFallback = null;
        }
      }
      const fallbackBytes =
        pngFallback && pngFallback.length > 100 ? pngFallback : MINIMAL_TRANSPARENT_PNG_BYTES;

      try {
        const imgRun = new ImageRun({
          type: 'svg',
          data: utf8StringToUint8Array(sanitized.svg),
          fallback: {
            type: 'png',
            data: fallbackBytes,
          },
          transformation: {
            width: dims.width,
            height: dims.height,
          },
          altText: {
            title: sanitizeXmlString(caption || 'رسم توضيحي'),
            description: sanitizeXmlString(caption || 'رسم هندسي توضيحي'),
            name: 'diagram',
          },
        });

        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            bidirectional: false,
            keepNext: Boolean(caption),
            keepLines: true,
            spacing: { before: 100, after: caption ? 35 : 120 },
            children: [imgRun],
          })
        );
        if (caption) pushDiagramCaptionParagraph(caption);
        lastElementType = 'content';
        return;
      } catch {
        // Fallback cleanly to PNG-only run if SVG media run fails in a partial docx mock
        if (pngFallback && pngFallback.length > 100) {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              bidirectional: false,
              keepNext: Boolean(caption),
              keepLines: true,
              spacing: { before: 100, after: caption ? 35 : 120 },
              children: [
                new ImageRun({
                  type: 'png',
                  data: pngFallback,
                  transformation: { width: dims.width, height: dims.height },
                }),
              ],
            })
          );
          if (caption) pushDiagramCaptionParagraph(caption);
          lastElementType = 'content';
          return;
        }
      }
    }

    if (caption) {
      pushDiagramCaptionParagraph(`[رسم توضيحي: ${caption}]`);
      lastElementType = 'content';
    }
  };

  const pushRasterDiagramBlock = (altText, dataUri) => {
    const check = validateSafeRasterImageDataUri(dataUri);
    if (!check.valid || !check.base64) return false;
    const caption = sanitizeXmlString(altText || '').trim();
    if (!ImageRun) {
      if (caption) pushDiagramCaptionParagraph(`[شكل: ${caption}]`);
      return true;
    }

    try {
      const bytes = base64ToUint8Array(check.base64);
      const parsedDims = parseRasterImageDimensions(bytes);
      const dims = fitDiagramDimensionsForDocx(
        parsedDims?.width || 440,
        parsedDims?.height || 260,
        480,
        420
      );

      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          bidirectional: false,
          keepNext: Boolean(caption),
          keepLines: true,
          spacing: { before: 100, after: caption ? 35 : 120 },
          children: [
            new ImageRun({
              type: check.docxType === 'jpg' ? 'jpg' : 'png',
              data: bytes,
              transformation: {
                width: dims.width,
                height: dims.height,
              },
              altText: {
                title: caption || 'شكل توضيحي',
                description: caption || 'شكل مستخرج من المستند الأصلي',
                name: 'figure',
              },
            }),
          ],
        })
      );
      if (caption) pushDiagramCaptionParagraph(caption);
      lastElementType = 'content';
      return true;
    } catch {
      return false;
    }
  };

  const flushCodeBlock = async () => {
    if (codeBlockLines.length > 0) {
      const rawBlock = codeBlockLines.join('\n');
      const isSvgDiagramFence =
        codeBlockLang === 'diagram-svg' ||
        (codeBlockLang === 'svg' && /<svg\b/i.test(rawBlock));

      if (isSvgDiagramFence) {
        await pushSvgDiagramBlock(rawBlock);
      } else {
        children.push(
          new Paragraph({
            alignment: AlignmentType.LEFT,
            bidirectional: false,
            shading: { fill: palette.codeBg, type: ShadingType.CLEAR },
            spacing: { before: 80, after: 100, line: 260 },
            children: [
              new TextRun(
                createDualScriptRunOptions(rawBlock, typoConfig, false, 'code', {
                  color: palette.bodyText,
                })
              ),
            ],
          })
        );
        lastElementType = 'content';
      }
      codeBlockLines = [];
    }
    codeBlockLang = '';
    inCodeBlock = false;
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const leadingSpaces = rawLine.match(/^ */)?.[0].length || 0;
    const indentLevel = Math.min(3, Math.floor(leadingSpaces / 2));
    const line = rawLine.trim();

    if (line.startsWith('```')) {
      if (inCodeBlock) {
        await flushCodeBlock();
      } else {
        if (inTable) flushTable();
        flushPoetryBlock();
        codeBlockLang = line.slice(3).trim().toLowerCase();
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockLines.push(rawLine);
      continue;
    }

    // Standalone embedded raster diagram/figure line: ![caption](data:image/png;base64,...)
    const rasterImgMatch = line.match(
      /^!\[([^\]]*)\]\((data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+)\)$/i
    );
    if (rasterImgMatch) {
      if (inTable) flushTable();
      flushPoetryBlock();
      pushRasterDiagramBlock(rasterImgMatch[1], rasterImgMatch[2]);
      continue;
    }

    const nextTrimmedLine = i + 1 < lines.length ? lines[i + 1].trim() : '';
    const isTableRow = isLikelyMarkdownTableRowCore(line, nextTrimmedLine, inTable);

    if (isTableRow) {
      flushPoetryBlock();
      inTable = true;
      tableRowsData.push(splitMarkdownTableRow(line));
      continue;
    } else if (inTable) {
      flushTable();
    }

    // Two-hemistich Arabic poetry couplets via unified parser (100% parity with web EditorialMarkdownRenderer)
    const parsedPoetry = parseArabicPoetryLineCore(line);
    if (parsedPoetry) {
      poetryRowsData.push(parsedPoetry);
      continue;
    } else {
      flushPoetryBlock();
    }

    if (line === '---PAGE_BREAK---' || /^(?:---PAGE[\s_]?BREAK---|<!--\s*page_?break\s*-->)$/i.test(line)) {
      if (lastElementType !== 'start' && lastElementType !== 'pageBreak') {
        children.push(new Paragraph({ bidirectional: isRtl, children: [new PageBreak()] }));
        lastElementType = 'pageBreak';
      }
      continue;
    }

    if (/---PAGE[\s_]?BREAK---/i.test(line)) {
      const cleanedInlineBreak = line.replace(/---PAGE[\s_]?BREAK---/gi, '').trim();
      if (lastElementType !== 'start' && lastElementType !== 'pageBreak') {
        children.push(new Paragraph({ bidirectional: isRtl, children: [new PageBreak()] }));
        lastElementType = 'pageBreak';
      }
      if (!cleanedInlineBreak) continue;
      children.push(
        new Paragraph({
          alignment: resolveParagraphDirection(cleanedInlineBreak, isRtl) ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: resolveParagraphDirection(cleanedInlineBreak, isRtl),
          spacing: { before: 30, after: 100, line: typoConfig.lineSpacing },
          children: parseInlineRuns(
            cleanedInlineBreak,
            'body',
            footnoteIdMap,
            { color: palette.bodyText },
            resolveParagraphDirection(cleanedInlineBreak, isRtl)
          ),
        })
      );
      lastElementType = 'content';
      continue;
    }

    if (!line) {
      // Collapse duplicate/unneeded blank lines right after headings, tables, page breaks, or other blank lines
      if (
        lastElementType === 'start' ||
        lastElementType === 'empty' ||
        lastElementType === 'heading' ||
        lastElementType === 'table' ||
        lastElementType === 'pageBreak'
      ) {
        continue;
      }
      children.push(new Paragraph({ spacing: { before: 0, after: 50 }, bidirectional: isRtl }));
      lastElementType = 'empty';
      continue;
    }

    if (/^(\*\*\*|---|___)$/.test(line)) {
      children.push(
        new Paragraph({
          bidirectional: isRtl,
          border: { bottom: { style: BorderStyle.SINGLE, size: 2, color: palette.tableSideBorder } },
          spacing: { before: 70, after: 70 },
        })
      );
      lastElementType = 'content';
      continue;
    }

    // Headings H1–H4 with calibrated sizes, keepNext orphan protection, and mixed-script support
    if (line.startsWith('# ')) {
      const hText = line.replace(/^#\s+/, '');
      if (i <= 2 && title && hText.trim() === title.trim()) {
        continue;
      }
      const hRtl = resolveParagraphDirection(hText, isRtl);
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          alignment: hRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: hRtl,
          keepNext: true,
          keepLines: true,
          spacing: { before: 220, after: 100, line: typoConfig.lineSpacing },
          shading: { fill: palette.h1Bg, type: ShadingType.CLEAR },
          border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: palette.h1Border } },
          children: parseInlineRuns(hText, 'h1', footnoteIdMap, { bold: true, color: palette.h1Text }, hRtl),
        })
      );
      lastElementType = 'heading';
      continue;
    }

    if (line.startsWith('## ')) {
      const hText = line.replace(/^##\s+/, '');
      const hRtl = resolveParagraphDirection(hText, isRtl);
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          alignment: hRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: hRtl,
          keepNext: true,
          keepLines: true,
          spacing: { before: 170, after: 80, line: typoConfig.lineSpacing },
          border: hRtl
            ? { right: { style: BorderStyle.SINGLE, size: 10, color: palette.h2Border } }
            : { left: { style: BorderStyle.SINGLE, size: 10, color: palette.h2Border } },
          indent: hRtl ? { right: 80 } : { left: 80 },
          children: parseInlineRuns(hText, 'h2', footnoteIdMap, { bold: true, color: palette.h2Text }, hRtl),
        })
      );
      lastElementType = 'heading';
      continue;
    }

    if (line.startsWith('### ')) {
      const hText = line.replace(/^###\s+/, '');
      const hRtl = resolveParagraphDirection(hText, isRtl);
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          alignment: hRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: hRtl,
          keepNext: true,
          keepLines: true,
          spacing: { before: 130, after: 60, line: typoConfig.lineSpacing },
          children: parseInlineRuns(hText, 'h3', footnoteIdMap, { bold: true, color: palette.h3Text }, hRtl),
        })
      );
      lastElementType = 'heading';
      continue;
    }

    if (line.startsWith('#### ')) {
      const hText = line.replace(/^####\s+/, '');
      const hRtl = resolveParagraphDirection(hText, isRtl);
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_4,
          alignment: hRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: hRtl,
          keepNext: true,
          keepLines: true,
          spacing: { before: 100, after: 45, line: typoConfig.lineSpacing },
          children: parseInlineRuns(hText, 'h4', footnoteIdMap, { bold: true, color: palette.h4Text }, hRtl),
        })
      );
      lastElementType = 'heading';
      continue;
    }

    // Arabic Exam Q/A pattern (س١: / **س١:** / **س١: النص** / ج١:)
    const examQMatch = line.match(/^(\s*)(\*\*)?([سج]\s*[٠-٩\d]+)\s*([:.\-)–—])(\*\*)?\s*(.*)$/);
    if (examQMatch) {
      const prefixSymbol = `${examQMatch[3]}${examQMatch[4]}`;
      let restOfText = examQMatch[6];
      if (examQMatch[2] && !examQMatch[5] && restOfText.endsWith('**')) {
        restOfText = `**${restOfText.slice(0, -2).trim()}**`;
      } else if (examQMatch[2] && !examQMatch[5] && !restOfText.includes('**')) {
        restOfText = `**${restOfText}**`;
      }
      const isQuestion = examQMatch[3].startsWith('س');
      const symbolColor = isQuestion ? palette.questionText : palette.answerText;
      const listRightTwips = 360 + indentLevel * 320;

      children.push(
        new Paragraph({
          alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: isRtl,
          indent: isRtl ? { right: listRightTwips, hanging: 340 } : { left: listRightTwips, hanging: 340 },
          spacing: { before: isQuestion ? 140 : 60, after: 55, line: typoConfig.lineSpacing },
          children: [
            new TextRun(
              createDualScriptRunOptions(`${prefixSymbol} `, typoConfig, isRtl, 'examPrefix', {
                bold: true,
                color: symbolColor,
              })
            ),
            ...parseInlineRuns(restOfText, 'body', footnoteIdMap, { color: palette.bodyText }, isRtl),
          ],
        })
      );
      lastElementType = 'content';
      continue;
    }

    // Numbered lists (supports circled "① ", standard "1. ", "١- ", "- ١ ", "أ- ", "هـ) ", "ب) " and parenthesized "(١) ", "(أ) ", "(هـ) ")
    const circledListMatch = line.match(/^(\s*)([\u2460-\u2473\u2776-\u2793])([ \t]*)(.*)$/);
    const parenListMatch = line.match(
      /^(\s*)(\(\s*(?:[\d\u0660-\u0669\u06F0-\u06F9]{1,3}|هـ|[أ-يa-zA-Z]|i{1,3}|iv|vi{0,3})\s*\))(\s*[-–—]\s+|\.\s+|\s+)(.*)$/i
    );
    const reversedHyphenNumMatch = line.match(
      /^(\s*)([-–—]\s*[\d\u0660-\u0669\u06F0-\u06F9]{1,3})([ \t]+)(.*)$/
    );
    const numberedMatch =
      circledListMatch ||
      parenListMatch ||
      reversedHyphenNumMatch ||
      line.match(
        /^(\s*)([\d\u0660-\u0669\u06F0-\u06F9]+|هـ|[أابجدهوزحطيكلمنسعفصقرشتثخذضظغ]|[a-zA-Z]\b|[٠-٩]+)(\s*[.\-)–—]\s+|\s+[-–—]\s+)(.*)$/
      );
    if (numberedMatch) {
      const rawSep = numberedMatch[3].replace(/\s+$/, '');
      const prefixSymbol = `${numberedMatch[2]}${rawSep}`;
      const restOfText = numberedMatch[4];
      const pRtl = resolveParagraphDirection(restOfText, isRtl);
      const isQuestion = /سؤال|علل|بين|ما الحكم|وضح|اذكر|قارن|ما رأي|تخيّر|تخير|اختر/i.test(restOfText);
      const symbolColor = isQuestion ? palette.questionText : palette.h2Text;
      const listRightTwips = 360 + indentLevel * 320;

      children.push(
        new Paragraph({
          alignment: pRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: pRtl,
          contextualSpacing: true,
          indent: pRtl ? { right: listRightTwips, hanging: 340 } : { left: listRightTwips, hanging: 340 },
          spacing: { before: 35, after: 45, line: typoConfig.lineSpacing },
          children: [
            new TextRun(
              createDualScriptRunOptions(`${prefixSymbol} `, typoConfig, pRtl, 'body', {
                bold: true,
                color: symbolColor,
              })
            ),
            ...parseInlineRuns(restOfText, 'body', footnoteIdMap, { color: palette.bodyText }, pRtl),
          ],
        })
      );
      lastElementType = 'content';
      continue;
    }

    // Bullet lists (never double-prefix a line that already begins with a bullet or number after `- `)
    if (/^\s*[-*+]\s+/.test(line)) {
      const itemText = line.replace(/^\s*[-*+]\s+/, '');
      const pRtl = resolveParagraphDirection(itemText, isRtl);
      const listRightTwips = 340 + indentLevel * 300;
      children.push(
        new Paragraph({
          alignment: pRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: pRtl,
          contextualSpacing: true,
          indent: pRtl ? { right: listRightTwips, hanging: 300 } : { left: listRightTwips, hanging: 300 },
          spacing: { before: 30, after: 40, line: typoConfig.lineSpacing },
          children: [
            new TextRun(
              createDualScriptRunOptions('• ', typoConfig, pRtl, 'body', {
                bold: true,
                color: palette.bulletText,
              })
            ),
            ...parseInlineRuns(itemText, 'body', footnoteIdMap, { color: palette.bodyText }, pRtl),
          ],
        })
      );
      lastElementType = 'content';
      continue;
    }

    // Blockquotes
    if (line.startsWith('> ')) {
      const quoteText = line.replace(/^>\s+/, '');
      const qRtl = resolveParagraphDirection(quoteText, isRtl);
      children.push(
        new Paragraph({
          alignment: qRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: qRtl,
          spacing: { before: 70, after: 70, line: typoConfig.lineSpacing },
          indent: qRtl ? { right: convertInchesToTwip(0.22) } : { left: convertInchesToTwip(0.22) },
          border: qRtl
            ? { right: { style: BorderStyle.SINGLE, size: 16, color: palette.quoteBorder } }
            : { left: { style: BorderStyle.SINGLE, size: 16, color: palette.quoteBorder } },
          children: parseInlineRuns(quoteText, 'quote', footnoteIdMap, { color: palette.bodyText }, qRtl),
        })
      );
      lastElementType = 'content';
      continue;
    }

    // Standalone Holy Quranic Verse block (﴿...﴾) — publication-grade centered framing with keepLines
    if (/^﴿[^﴾]+﴾\s*$/.test(line)) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          bidirectional: true,
          keepLines: true,
          widowControl: true,
          spacing: { before: 120, after: 120, line: Math.max(340, typoConfig.lineSpacing) },
          indent: { left: convertInchesToTwip(0.25), right: convertInchesToTwip(0.25) },
          children: parseInlineRuns(
            line,
            'body',
            footnoteIdMap,
            { color: palette.quranText },
            true
          ),
        })
      );
      lastElementType = 'content';
      continue;
    }

    // Standard paragraph
    let cleanParaLine = line
      .replace(/\s*(?<!\\)\|\s*$/, '')
      .replace(/\s+(?<!\\)\|\s+/g, '\t')
      .replace(/\\\|/g, '|');
    const pRtl = resolveParagraphDirection(cleanParaLine, isRtl);
    const isMainQuestionLine = /^(?:\*\*)?(?:\[\s*السؤال\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|[٠-٩\d]+)\s*\]|السؤال\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|[٠-٩\d]+)|سؤال\s*[٠-٩\d]*:)/.test(
      cleanParaLine
    );

    children.push(
      new Paragraph({
        alignment: pRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
        bidirectional: pRtl,
        widowControl: true,
        ...(isMainQuestionLine ? { keepNext: true, keepLines: true } : {}),
        spacing: {
          before: isMainQuestionLine ? 140 : 30,
          after: isMainQuestionLine ? 80 : 100,
          line: typoConfig.lineSpacing,
        },
        children: parseInlineRuns(
          cleanParaLine,
          'body',
          footnoteIdMap,
          { color: isMainQuestionLine ? palette.questionText : palette.bodyText },
          pRtl
        ),
      })
    );
    lastElementType = 'content';
  }

  flushPoetryBlock();
  if (inTable) flushTable();
  if (inCodeBlock) await flushCodeBlock();

  const defaultAlignment = isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT;

  const pageFooter =
    Footer && PageNumber
      ? {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                bidirectional: isRtl,
                spacing: { before: 40, after: 0 },
                children: isRtl
                  ? [
                      new TextRun(
                        createDualScriptRunOptions('صفحة ', typoConfig, true, 'footnote', {
                          color: '64748B',
                        })
                      ),
                      new TextRun({ children: [PageNumber.CURRENT], color: '475569', size: 22, sizeComplexScript: 22 }),
                      new TextRun(
                        createDualScriptRunOptions(' من ', typoConfig, true, 'footnote', {
                          color: '64748B',
                        })
                      ),
                      new TextRun({ children: [PageNumber.TOTAL_PAGES], color: '475569', size: 22, sizeComplexScript: 22 }),
                    ]
                  : [
                      new TextRun(
                        createDualScriptRunOptions('Page ', typoConfig, false, 'footnote', {
                          color: '64748B',
                        })
                      ),
                      new TextRun({ children: [PageNumber.CURRENT], color: '475569', size: 22 }),
                      new TextRun(
                        createDualScriptRunOptions(' of ', typoConfig, false, 'footnote', {
                          color: '64748B',
                        })
                      ),
                      new TextRun({ children: [PageNumber.TOTAL_PAGES], color: '475569', size: 22 }),
                    ],
              }),
            ],
          }),
        }
      : undefined;

  const docConfig = {
    creator: author,
    title: title || 'Converted Document',
    description: 'High-precision bilingual PDF transcription converted to DOCX with calibrated Arabic/English typography',
    styles: {
      default: {
        document: {
          run: {
            rightToLeft: isRtl,
            font: {
              ascii: typoConfig.englishFont,
              cs: typoConfig.arabicFont,
              hAnsi: typoConfig.englishFont,
              eastAsia: typoConfig.englishFont,
            },
            size: typoConfig.sizes.body.ascii,
            sizeComplexScript: typoConfig.sizes.body.cs,
          },
          paragraph: {
            alignment: defaultAlignment,
            widowControl: true,
            spacing: { line: typoConfig.lineSpacing, after: 100 },
            ...(isRtl ? { bidirectional: true } : {}),
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: a4WidthTwips, // A4 width in twips
              height: 16838, // A4 height in twips
            },
            margin: {
              top: convertInchesToTwip(0.68),
              bottom: convertInchesToTwip(0.68),
              left: marginSideTwips,
              right: marginSideTwips,
            },
          },
        },
        ...(pageFooter ? { footers: pageFooter } : {}),
        children,
      },
    ],
  };

  if (Object.keys(footnotesData).length > 0) {
    docConfig.footnotes = footnotesData;
  }

  const doc = new Document(docConfig);
  const rawUint8 = Packer.toUint8Array
    ? await Packer.toUint8Array(doc)
    : new Uint8Array(await Packer.toBuffer(doc));

  if (!isRtl || !JSZip) {
    return rawUint8;
  }

  try {
    const zip = await JSZip.loadAsync(rawUint8);
    const docXmlFile = zip.file('word/document.xml');
    if (docXmlFile) {
      let docXml = await docXmlFile.async('text');
      if (!/<w:sectPr\b[^>]*>[\s\S]*?<w:bidi\b/.test(docXml)) {
        docXml = docXml.replace(/<\/w:sectPr>/g, '<w:bidi/></w:sectPr>');
      }
      zip.file('word/document.xml', docXml);
    }
    return await zip.generateAsync({ type: 'uint8array' });
  } catch {
    return rawUint8;
  }
}
