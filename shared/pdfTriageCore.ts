/**
 * Shared PDF Triage & Watermark/Mojibake Evaluation Core
 * وحدة التقييم الموحدة لكثافة النصوص الرقمية وكشف العلامات المائية والصفحات المصورة أو المشوهة الترميز
 *
 * Used identically across:
 * - server/services/pdfStructureExtractor.ts
 * - server/services/directPdfExtractor.ts
 * - server/backgroundJobManager.ts
 * - src/utils/documentConverter.ts
 */

import { toStandardArabic } from './arabicText.js';

export const WATERMARK_STRIP_RE =
  /(?:Created with Photo-to-PDF[^\n]*|https?:\/\/\S+|www\.\S+|(?:t\.me|telegram\.me|archive\.org)\/\S+|@[a-zA-Z0-9_]{3,}|Scanned\s+(?:with|by)\s+[^\n]*|CamScanner|Adobe\s+Scan|iScanner|TapScanner|ClearScanner|WPS\s+Office|vFlat|azhry_archive|azhry\b|بوابة\s+مولانا|يلا\s+نذاكر)/gi;

const STANDALONE_PAGE_NUM_LINE_RE =
  /^[-–—\s()[\]]*(?:ص(?:فحة)?\s*[:.]?\s*|page\s*)?[\d٠-٩]{1,4}[-–—\s()[\]]*$/i;

function normalizeBannerLine(line: string): string {
  return toStandardArabic(line || '')
    .replace(WATERMARK_STRIP_RE, '')
    .replace(/[\d٠-٩]+/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Detects repeated header/footer archive stamps or channel banners appearing
 * verbatim on >= 4 pages (and >= 40% of non-empty pages) in multi-page PDFs.
 */
export function detectRepeatedPageBanners(rawPages: string[]): Set<string> {
  const repeated = new Set<string>();
  if (!Array.isArray(rawPages) || rawPages.length < 4) return repeated;

  let nonEmptyPages = 0;
  const linePageCounts = new Map<string, number>();

  for (const page of rawPages) {
    const trimmedPage = (page || '').trim();
    if (!trimmedPage) continue;
    nonEmptyPages++;

    const seenInPage = new Set<string>();
    const lines = trimmedPage.split(/\r?\n/);
    for (const line of lines) {
      const t = line.trim();
      if (!t || t.length > 180) continue;
      // Only consider standalone header/footer or academy stamp lines
      const norm = normalizeBannerLine(t);
      if (norm.length < 3 || norm.length > 160) continue;
      if (seenInPage.has(norm)) continue;
      seenInPage.add(norm);
      linePageCounts.set(norm, (linePageCounts.get(norm) || 0) + 1);
    }
  }

  if (nonEmptyPages < 4) return repeated;
  const minOccurrences = Math.max(4, Math.ceil(nonEmptyPages * 0.4));
  for (const [norm, count] of linePageCounts.entries()) {
    if (count >= minOccurrences) {
      repeated.add(norm);
    }
  }
  return repeated;
}

/**
 * Removes repeated multi-page header/footer banner lines from extracted digital text
 * without disturbing Markdown tables or surrounding paragraph breaks.
 */
export function stripRepeatedBannerLines(
  text: string,
  repeatedBanners?: Set<string>
): string {
  if (!text || !repeatedBanners || repeatedBanners.size === 0) return text || '';
  return text
    .split(/\r?\n/)
    .filter((rawLine) => {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith('|')) return true;
      const norm = normalizeBannerLine(trimmed);
      return !(norm && repeatedBanners.has(norm));
    })
    .join('\n')
    .trim();
}

/**
 * Strips known watermarks, archive URLs, standalone page numbers, HTML tags,
 * page break markers, and repeated archive banners from extracted PDF text.
 */
export function stripWatermarksAndNoise(
  text: string,
  repeatedBanners?: Set<string>
): string {
  if (!text) return '';
  const cleaned = toStandardArabic(text)
    .replace(/---PAGE_BREAK---/g, '\n')
    .replace(/<\/?(?:u|ins|mark|sup|sub|s|b|strong|em|i)(?:\s[^>]*)?>/gi, '')
    .replace(WATERMARK_STRIP_RE, ' ');

  const keptLines: string[] = [];
  for (const rawLine of cleaned.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (STANDALONE_PAGE_NUM_LINE_RE.test(trimmed)) continue;
    if (repeatedBanners && repeatedBanners.size > 0) {
      const norm = normalizeBannerLine(trimmed);
      if (norm && repeatedBanners.has(norm)) continue;
    }
    keptLines.push(trimmed);
  }
  return keptLines.join('\n').trim();
}

const COMMON_ARABIC_LEXICON = new Set([
  // Prepositions, particles, conjunctions, demonstratives, pronouns & interrogatives
  'في', 'من', 'علي', 'الي', 'عن', 'مع', 'بين', 'بعد', 'قبل', 'حتي', 'منذ', 'عند', 'حيث', 'دون', 'سوي', 'غير',
  'نحو', 'ضد', 'فوق', 'تحت', 'امام', 'خلف', 'حول', 'خلال', 'عبر', 'اثناء', 'داخل', 'خارج', 'لدن', 'لدي',
  'هذا', 'هذه', 'هذان', 'هاتان', 'هؤلاء', 'ذلك', 'تلك', 'اولئك', 'الذي', 'التي', 'الذين', 'اللاتي', 'اللائي',
  'هو', 'هي', 'هم', 'هن', 'هما', 'انا', 'نحن', 'انت', 'انتم', 'انتن', 'اياك', 'اياه',
  'ان', 'لا', 'ما', 'او', 'ثم', 'قد', 'لم', 'لن', 'اذا', 'اذ', 'لو', 'لولا', 'كي', 'لكي', 'بل', 'لكن',
  'كل', 'بعض', 'جميع', 'معظم', 'اغلب', 'نفس', 'كلا', 'كلتا', 'مثل', 'كما', 'اي', 'ايضا', 'فقط', 'سواء',
  'انه', 'انها', 'انهم', 'انك', 'بانه', 'لان', 'كان', 'كانت', 'كانوا', 'يكون', 'تكون', 'ليس', 'ليست',
  'فيه', 'فيها', 'فيهم', 'منه', 'منها', 'منهم', 'منكم', 'منا', 'عليه', 'عليها', 'عليهم', 'عليكم',
  'اليه', 'اليها', 'اليهم', 'عنه', 'عنها', 'عنهم', 'له', 'لها', 'لهم', 'لنا', 'لكم', 'به', 'بها', 'بهم', 'بكم',
  // Common verbs, Quranic & Egyptian Arabic exam vocabulary
  'قال', 'قالت', 'قالوا', 'يقول', 'تقول', 'يقولون', 'قل', 'تعالي', 'سبحانه', 'صلي', 'سلم', 'رضي',
  'الله', 'رب', 'ربك', 'ربكم', 'ربنا', 'ربهم', 'رسول', 'النبي', 'الناس', 'الانسان', 'المؤمنين', 'الكافرين',
  'سورة', 'ايه', 'ايات', 'الاية', 'الايات', 'قران', 'القران', 'الكريم', 'كتاب', 'الكتاب', 'السنة', 'الحديث',
  'العالمين', 'الدنيا', 'الاخرة', 'الارض', 'السماء', 'السماوات', 'الحق', 'العلم', 'العمل', 'الحكم', 'الدليل',
  'يوم', 'عام', 'سنة', 'شهر', 'عصر', 'العصر', 'الزمان', 'المكان',
  'باب', 'فصل', 'درس', 'الدرس', 'الوحدة', 'المبحث', 'المطلب', 'الموضوع', 'القسم', 'العلمي', 'الادبي',
  'السؤال', 'سؤال', 'جواب', 'الجواب', 'اجابة', 'الاجابة', 'نموذج', 'امتحان', 'امتحانات', 'اختبار', 'مراجعة',
  'اختر', 'اجب', 'علل', 'اذكر', 'اعرب', 'وضح', 'قارن', 'استخرج', 'اكمل', 'صحح', 'صوب', 'اكتب', 'اشرح',
  'بين', 'هات', 'ضع', 'ما', 'نوع', 'حكم', 'شروط', 'اركان', 'اقسام', 'تعريف', 'اسباب', 'نتائج', 'فوائد',
  'اول', 'اولي', 'الاول', 'الاولي', 'ثاني', 'ثانية', 'الثاني', 'الثانية', 'ثالث', 'الثالث', 'رابع', 'الرابع', 'خامس', 'الخامس',
  'الصحيح', 'الصحيحة', 'الخطأ', 'العباره', 'الجملة', 'الفقرة', 'القطعة', 'النص', 'البيت', 'الشاعر',
  'المعني', 'المراد', 'المضاد', 'الجمع', 'المفرد', 'الكلمة', 'الكلمات', 'الاسلوب', 'التعبير', 'الجمال',
  'النحو', 'الصرف', 'البلاغة', 'الادب', 'النصوص', 'الفقه', 'التفسير', 'التوحيد', 'المنطق', 'الميراث',
  'الازهر', 'الازهرية', 'الثانوية', 'الصف', 'مصر', 'العربية', 'اللغة', 'طالب', 'الطالب', 'المعلم',
  'البقرة', 'عمران', 'النساء', 'المائدة', 'الانعام', 'الاعراف', 'الانفال', 'التوبة', 'يونس', 'هود', 'يوسف',
  'ابراهيم', 'الحجر', 'النحل', 'الاسراء', 'الكهف', 'مريم', 'طه', 'الانبياء', 'الحج', 'المؤمنون', 'النور',
  'الفرقان', 'الشعراء', 'النمل', 'القصص', 'العنكبوت', 'الروم', 'لقمان', 'السجدة', 'الاحزاب', 'فاطر', 'يس',
  'الصافات', 'الزمر', 'غافر', 'فصلت', 'الشوري', 'الزخرف', 'الدخان', 'الجاثية', 'الاحقاف', 'محمد', 'الفتح',
  'الحجرات', 'الذاريات', 'الطور', 'النجم', 'القمر', 'الرحمن', 'الواقعة', 'الحديد', 'المجادلة', 'الحشر',
  'الممتحنة', 'الصف', 'الجمعة', 'المنافقون', 'التغابن', 'الطلاق', 'التحريم', 'الملك', 'القلم', 'الحاقة',
  'المعارج', 'نوح', 'الجن', 'المزمل', 'المدثر', 'القيامة', 'النبا', 'النازعات', 'عبس', 'التكوير', 'الانفطار',
  'المطففين', 'الانشقاق', 'البروج', 'الطارق', 'الاعلي', 'الغاشية', 'الفجر', 'البلد', 'الشمس', 'الليل', 'الضحي',
  'التين', 'العلق', 'القدر', 'البينة', 'الزلزلة', 'العاديات', 'القارعة', 'التكاثر', 'العصر', 'الهمزة', 'الفيل',
  'قريش', 'الماعون', 'الكوثر', 'الكافرون', 'النصر', 'المسد', 'الاخلاص', 'الفلق', 'الناس',
]);

function normalizeLexiconToken(raw: string): string {
  return raw
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/^[^\u0621-\u064A]+|[^\u0621-\u064A]+$/g, '');
}

function isKnownArabicWord(raw: string): boolean {
  const norm = normalizeLexiconToken(raw);
  if (norm.length < 2) return false;
  if (COMMON_ARABIC_LEXICON.has(norm)) return true;
  if (/^[وفبكل]/.test(norm) && norm.length >= 3) {
    const stem = norm.slice(1);
    if (COMMON_ARABIC_LEXICON.has(stem)) return true;
  }
  if (/^(?:وال|فال|بال|كال|لل)/.test(norm) && norm.length >= 4) {
    const bare = norm.slice(1);
    if (COMMON_ARABIC_LEXICON.has(bare)) return true;
    if (norm.startsWith('لل') && COMMON_ARABIC_LEXICON.has('ال' + norm.slice(2))) return true;
    if (norm.startsWith('لل') && COMMON_ARABIC_LEXICON.has(norm.slice(2))) return true;
  }
  return false;
}

/**
 * Returns true if a PDF page carries genuine, readable digital text rather than
 * being scanned imagery, watermark-only text, missing-ToUnicode PUA/symbol soup,
 * scrambled legacy Arabic font encodings, or broken UTF-8-as-Latin1 mojibake.
 */
export function isPageDigitalCleanCore(
  rawPageText: string,
  repeatedBanners?: Set<string>
): boolean {
  if (!rawPageText) return false;
  const cleaned = stripWatermarksAndNoise(rawPageText, repeatedBanners);
  const nonWs = cleaned.replace(/\s+/g, '');
  if (nonWs.length < 30) return false;

  // Detect replacement glyphs (\uFFFD), Private Use Area glyphs (\uE000-\uF8FF), or control chars
  const replacementCount = (nonWs.match(/\uFFFD/g) || []).length;
  if (replacementCount / nonWs.length > 0.08) return false;

  const corruptedGlyphCount = (
    nonWs.match(/[\uFFFD\uE000-\uF8FF\u0000-\u0008\u000B\u000C\u000E-\u001F]/g) || []
  ).length;
  if (corruptedGlyphCount / nonWs.length > 0.06) return false;

  // Detect common broken UTF-8-as-Latin1 Arabic mojibake sequences (Ø§Ù„...)
  const mojibakeHits = (cleaned.match(/[ØÙÛÃÂ][\u0080-\u00FFa-zA-Z\u0600-\u06FF]/g) || []).length;
  if (mojibakeHits >= 3) return false;

  // Detect non-MSA extended Arabic/Urdu/Sindhi/Azeri codepoints produced by scrambled ToUnicode CMaps
  // (legitimate MSA/Quranic text stays in \u0621-\u063A, \u0641-\u064A, and Wasla \u0671)
  const extNonMsaCount = (
    nonWs.match(/[\u063B-\u063F\u0672-\u06D3\u06EE-\u06EF\u06FA-\u06FC\u06FF]/g) || []
  ).length;
  const stdLetterCount = (nonWs.match(/[\u0621-\u063A\u0641-\u064A\u0671A-Za-z]/g) || []).length;
  if (
    extNonMsaCount >= 12 ||
    (extNonMsaCount >= 4 && extNonMsaCount / Math.max(1, stdLetterCount + extNonMsaCount) > 0.025)
  ) {
    return false;
  }

  // Detect rare non-MSA extended vowel marks (\u0656-\u065F: subscript alef, wavy hamza below, etc.)
  const rareExtDiacriticCount = (nonWs.match(/[\u0656-\u065F]/g) || []).length;
  if (
    rareExtDiacriticCount >= 12 ||
    (rareExtDiacriticCount >= 4 && rareExtDiacriticCount / nonWs.length > 0.02)
  ) {
    return false;
  }

  // Detect stacked combining diacritics (3+ in a row) or diacritics attached directly to digits
  const stackedDiacritics = (nonWs.match(/[\u064B-\u065F]{3,}/g) || []).length;
  if (stackedDiacritics >= 3) return false;

  const digitAttachedDiacritics = (cleaned.match(/[0-9\u0660-\u0669][\u064B-\u065F]/g) || []).length;
  if (digitAttachedDiacritics >= 2) return false;

  // Require real readable words and genuine MSA/Latin script characters (reject symbol & scrambled glyph soup)
  const words = cleaned
    .split(/\s+/)
    .map((w) => w.replace(/^[^\u0621-\u063A\u0641-\u064A\u0671A-Za-z0-9٠-٩]+|[^\u0621-\u063A\u0641-\u064A\u0671A-Za-z0-9٠-٩]+$/g, ''))
    .filter((w) => w.length >= 2 || /[\u0621-\u063A\u0641-\u064A\u0671A-Za-z]/.test(w));

  if (words.length < 5) return false;

  // Detect diacritics floating after whitespace/punctuation/line-start (classic legacy CMap artifact)
  const floatingDiacritics = (
    cleaned.match(/(?:^|[\s\d\u0660-\u0669/()[\]«»"'.,،؛:؟!\-_])[\u064B-\u065F\u0670]/gm) || []
  ).length;
  if (
    floatingDiacritics >= 12 ||
    (floatingDiacritics >= 4 && floatingDiacritics / Math.max(1, words.length) > 0.03)
  ) {
    return false;
  }

  // Detect Arabic-Indic digits glued inside multi-letter Arabic words (e.g. "ايبكس٠", "أض١ً٦")
  const gluedArDigitCount = (
    cleaned.match(
      /[\u0621-\u063A\u0641-\u064A]{2,}[\u0660-\u0669]|[\u0660-\u0669][\u0621-\u063A\u0641-\u064A]{2,}|[\u0621-\u063A\u0641-\u064A][\u064B-\u065F]*[\u0660-\u0669][\u064B-\u065F]*[\u0621-\u063A\u0641-\u064A]/g
    ) || []
  ).length;
  if (gluedArDigitCount >= 3 || (gluedArDigitCount >= 2 && gluedArDigitCount / words.length > 0.04)) {
    return false;
  }

  const digitCount = (nonWs.match(/[0-9٠-٩]/g) || []).length;
  if (stdLetterCount < 18) return false;
  if ((stdLetterCount + digitCount) / nonWs.length < 0.48) return false;

  // Lexical plausibility check on Arabic-dense pages: catches pure-Arabic ToUnicode substitution ciphers
  const arabicWords = words.filter((w) => /[\u0621-\u063A\u0641-\u064A\u0671]{2,}/.test(w));
  if (arabicWords.length >= 22) {
    let commonHits = 0;
    for (const w of arabicWords) {
      if (isKnownArabicWord(w)) commonHits++;
    }
    const minRequired = arabicWords.length >= 45 ? 3 : 2;
    if (commonHits < minRequired) return false;
  }

  return true;
}

export interface DocumentDigitalCoverageReport {
  totalPages: number;
  cleanPageNumbers: number[];
  scannedPageNumbers: number[];
  cleanRatio: number;
  totalSubstantiveChars: number;
  repeatedBanners: Set<string>;
  hasAnyDigitalPage: boolean;
  isFullyDigital: boolean;
}

/**
 * Evaluates page-by-page digital cleanliness across an entire PDF's raw page array
 * (1-indexed page numbers) so scanned books with stray watermarks or cover-only text
 * never masquerade as full digital extractions.
 */
export function evaluateDocumentDigitalCoverage(
  rawPages: string[]
): DocumentDigitalCoverageReport {
  const totalPages = Math.max(1, rawPages.length);
  const repeatedBanners = detectRepeatedPageBanners(rawPages);
  const cleanPageNumbers: number[] = [];
  const scannedPageNumbers: number[] = [];
  let totalSubstantiveChars = 0;

  for (let i = 0; i < rawPages.length; i++) {
    const raw = rawPages[i] || '';
    if (isPageDigitalCleanCore(raw, repeatedBanners)) {
      cleanPageNumbers.push(i + 1);
      totalSubstantiveChars += stripWatermarksAndNoise(raw, repeatedBanners).replace(/\s+/g, '').length;
    } else {
      scannedPageNumbers.push(i + 1);
    }
  }

  const cleanRatio = cleanPageNumbers.length / totalPages;
  const hasAnyDigitalPage = cleanPageNumbers.length > 0 && totalSubstantiveChars >= 30;
  // Require >= 85% page coverage (or 100% for small docs <= 6 pages) to skip OCR completely
  const isFullyDigital =
    hasAnyDigitalPage &&
    (totalPages === 1
      ? cleanPageNumbers.length === 1 && totalSubstantiveChars >= 35
      : totalPages <= 6
      ? cleanPageNumbers.length === totalPages && totalSubstantiveChars >= totalPages * 45
      : cleanRatio >= 0.85 && totalSubstantiveChars >= cleanPageNumbers.length * 45);

  return {
    totalPages,
    cleanPageNumbers,
    scannedPageNumbers,
    cleanRatio,
    totalSubstantiveChars,
    repeatedBanners,
    hasAnyDigitalPage,
    isFullyDigital,
  };
}
