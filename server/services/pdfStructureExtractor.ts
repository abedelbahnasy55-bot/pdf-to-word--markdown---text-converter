/**
 * Unified Coordinate-Aware Digital PDF Structure, Table & Underline Extractor.
 *
 * Performs a single `pdfjs-dist` pass per PDF to extract:
 * 1) Per-page text items with precise bounding boxes (X, Y, Width, Height)
 * 2) Geometric vector underlines, markup underline annotations, and combining low-lines
 * 3) Physical X-gap space restoration (eliminating "...ال" & word gluing at geometry level)
 * 4) Genuine Right-to-Left / Left-to-Right Markdown tables ordered by column coordinates
 */

import {
  applyVerifiedUnderlinesToPageText,
  normalizeCombiningUnderlines,
  type PageDetectedUnderlines,
} from '../pdfUnderlineExtractor.js';
import {
  containsArabicCore,
  isRightToLeftTextCore,
  deglueArabicBoundariesCore,
  polishBilingualBoundariesCore,
  explodeMultipleChoicesCore,
  normalizeExamPoetryAndAyahFormattingCore,
} from '../../shared/arabicPipelineCore.js';
import { evaluateDocumentDigitalCoverage } from '../../shared/pdfTriageCore.js';

interface Box2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

type Matrix6 = [number, number, number, number, number, number];

export interface TextRunItem {
  str: string;
  x: number;
  y: number;
  width: number;
  fontH: number;
}

export interface RowSpan {
  text: string;
  minX: number;
  maxX: number;
  centerX: number;
}

export interface PdfPageStructure {
  pageNumber: number;
  rawText: string;
  markdownText: string;
  underlinedPhrases: string[];
  tableCount: number;
}

export interface PdfStructureResult {
  pages: PdfPageStructure[];
  underlinePages: PageDetectedUnderlines[];
  totalUnderlines: number;
  totalPages: number;
  hasDigitalText: boolean;
}

function multiplyMatrix(m1: Matrix6, m2: Matrix6): Matrix6 {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function transformPoint(m: Matrix6, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function transformBox(m: Matrix6, minX: number, minY: number, maxX: number, maxY: number): Box2D {
  const pts = [
    transformPoint(m, minX, minY),
    transformPoint(m, maxX, minY),
    transformPoint(m, minX, maxY),
    transformPoint(m, maxX, maxY),
  ];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}

function computeOverlap(a0: number, a1: number, b0: number, b1: number): number {
  const lo = Math.max(Math.min(a0, a1), Math.min(b0, b1));
  const hi = Math.min(Math.max(a0, a1), Math.max(b0, b1));
  return Math.max(0, hi - lo);
}

function getCharVisualWeight(ch: string): number {
  if (ch === ' ') return 0.52;
  if (/[ilIjtfr1.,:;!'`|]/.test(ch)) return 0.55;
  if (/[mwMW@]/.test(ch)) return 1.42;
  if (/[A-Z]/.test(ch)) return 1.15;
  if (/[\u0627\u0623\u0625\u0622\u0644\u0631\u0632\u062F\u0630\u0648]/.test(ch)) return 0.72;
  if (/[\u0633\u0634\u0635\u0636\u0637\u0638]/.test(ch)) return 1.28;
  if (/[\u064B-\u065F\u0670]/.test(ch)) return 0;
  return 1.0;
}

function extractUnderlineHits(
  rawStr: string,
  itemX0: number,
  itemWidth: number,
  underlineBoxes: Box2D[],
  textY: number,
  fontH: number
): string[] {
  const cleanedStr = rawStr
    .replace(/[\u0331\u0332\u0333\u0640]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanedStr || itemWidth <= 0 || underlineBoxes.length === 0) return [];

  const matchingY = underlineBoxes.filter((b) => {
    const centerY = (b.minY + b.maxY) / 2;
    return centerY >= textY - fontH * 0.6 && centerY <= textY + fontH * 0.16;
  });
  if (matchingY.length === 0) return [];

  const itemX1 = itemX0 + itemWidth;
  const maxOv = matchingY.reduce(
    (acc, b) => Math.max(acc, computeOverlap(itemX0, itemX1, b.minX, b.maxX)),
    0
  );
  if (maxOv < 4) return [];

  const tokens: Array<{ word: string; startIdx: number; endIdx: number }> = [];
  const tokenRegex = /\S+/g;
  let tm: RegExpExecArray | null;
  while ((tm = tokenRegex.exec(cleanedStr)) !== null) {
    tokens.push({ word: tm[0], startIdx: tm.index, endIdx: tm.index + tm[0].length });
  }
  if (tokens.length === 0) return [];

  if (maxOv >= itemWidth * 0.78 || tokens.length === 1) {
    const whole = cleanedStr.replace(/^[.,،؛:؟!()«»"']+|[.,،؛:؟!()«»"']+$/g, '').trim();
    return whole.length >= 2 ? [whole] : [];
  }

  const isArabic = /[\u0600-\u06FF]/.test(cleanedStr);
  const cumWeights = new Array<number>(cleanedStr.length + 1).fill(0);
  for (let i = 0; i < cleanedStr.length; i++) {
    cumWeights[i + 1] = cumWeights[i] + getCharVisualWeight(cleanedStr[i]);
  }
  const totalWeight = Math.max(1, cumWeights[cleanedStr.length]);
  const hits: string[] = [];

  for (const tok of tokens) {
    const startFrac = cumWeights[tok.startIdx] / totalWeight;
    const endFrac = cumWeights[tok.endIdx] / totalWeight;
    const wX0 = isArabic ? itemX1 - endFrac * itemWidth : itemX0 + startFrac * itemWidth;
    const wX1 = isArabic ? itemX1 - startFrac * itemWidth : itemX0 + endFrac * itemWidth;
    const wLen = Math.max(1, Math.abs(wX1 - wX0));
    const ov = matchingY.reduce((acc, b) => Math.max(acc, computeOverlap(wX0, wX1, b.minX, b.maxX)), 0);
    if (ov >= Math.max(4, wLen * 0.6)) {
      const cleanWord = tok.word.replace(/^[.,،؛:؟!()«»"']+|[.,،؛:؟!()«»"']+$/g, '').trim();
      if (cleanWord.length >= 2) hits.push(cleanWord);
    }
  }
  return hits;
}

/**
 * Joins two adjacent same-line text tokens while injecting a space whenever PDF geometry
 * indicates an inter-word gap (prevents missing spaces like "مادةالنحو" / "فيالكتاب").
 */
function shouldInsertGeometricGapSpace(
  prevStr: string,
  nextStr: string,
  gap: number,
  avgFontH: number
): boolean {
  if (!prevStr || !nextStr) return false;
  if (/\s$/.test(prevStr) || /^\s/.test(nextStr)) return false;

  const firstNext = nextStr[0];
  const lastPrev = prevStr[prevStr.length - 1];

  // Never insert a space before closing/sentence punctuation or after opening brackets
  if (/^[.,،؛:؟!)\]}»]+$/.test(nextStr.trim()) || /^[.,،؛:؟!)\]}»]$/.test(firstNext)) return false;
  if (/^[(\[{«]+$/.test(prevStr.trim()) || /^[(\[{«]$/.test(lastPrev)) return false;

  // Clear geometric whitespace gap between character bounding boxes
  if (gap > avgFontH * 0.14) return true;

  // Slightly tighter threshold specifically when an Arabic boundary or `ال` begins the next glyph run
  if (gap > avgFontH * 0.075 && /^ال[\u0621-\u064A]/.test(nextStr)) return true;

  // Taa Marbuta (ة) is always word-final in Arabic; prevent run-boundary gluing onto the next Arabic word
  if (lastPrev === '\u0629' && /[\u0621-\u064A\u0671-\u06D3]/.test(firstNext) && gap > -1.0) return true;
  if (lastPrev === '\u0649' && /[\u0621-\u064A\u0671-\u06D3]/.test(firstNext) && gap > avgFontH * 0.04) return true;

  // Opposite script runs adjacent without whitespace (except punctuation)
  const prevIsAr = /[\u0621-\u064A]/.test(lastPrev);
  const nextIsLat = /[A-Za-z0-9]/.test(firstNext);
  const prevIsLat = /[A-Za-z0-9]/.test(lastPrev);
  const nextIsAr = /[\u0621-\u064A]/.test(firstNext);
  if ((prevIsAr && nextIsLat) || (prevIsLat && nextIsAr)) return true;

  return false;
}

const CONTROL_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\u007F]/g;
const PHANTOM_GLYPH_IN_MICRO_ARABIC_RE = /[a-zA-Z\u00A0-\u00FF\u0152\u0153*,†‡•¦\-)(]/g;
const ADJACENT_LATIN1_TO_ARABIC_RE =
  /(?<=[\u0600-\u06FF])[\u00C0-\u00FF\u0152\u0153†‡•¦]+|[\u00C0-\u00FF\u0152\u0153†‡•¦]+(?=[\u0600-\u06FF])/g;
const REVERSED_LEADING_DIACRITIC_RE = /([\u064B-\u065F\u0670]+)([\u0621-\u064A\u0671-\u06D3])/g;

/**
 * Cleans HarfBuzz/OpenType GPOS zero-width phantom glyphs whose ToUnicode CMap emits
 * stray Latin/Latin-1/punctuation characters or reversed diacritic-before-letter runs.
 */
function sanitizePdfTextRun(rawStr: string, width: number, fontH: number): string | null {
  let cleaned = rawStr.replace(CONTROL_CHARS_RE, '');
  const trimmed = cleaned.trim();
  if (!trimmed) return null;

  const hasArabic = /[\u0600-\u06FF]/.test(trimmed);

  // Pure zero-advance non-Arabic glyphs are HarfBuzz combining-mark artifacts (e.g. f, g, d, c, î, ð, *, 3, †)
  if (width <= 0.25 && !hasArabic) {
    return null;
  }

  // Zero/near-zero-width Arabic runs often embed a trailing phantom ASCII/Latin-1 char and reversed leading harakat
  if (width <= Math.min(1.5, fontH * 0.14) && hasArabic) {
    const baseArabicLetters = (trimmed.match(/[\u0621-\u064A\u0671-\u06D3]/g) || []).length;
    if (baseArabicLetters <= 3) {
      cleaned = trimmed
        .replace(PHANTOM_GLYPH_IN_MICRO_ARABIC_RE, '')
        .replace(REVERSED_LEADING_DIACRITIC_RE, '$2$1')
        .trim();
      if (!cleaned) return null;
      return cleaned;
    }
  }

  // Strip isolated Latin-1 CMap diacritic artifacts adjacent to Arabic letters (e.g. جÒ -> ج, سð -> س, عî -> ع)
  if (hasArabic && /[\u00C0-\u00FF\u0152\u0153†‡•¦]/.test(cleaned)) {
    cleaned = cleaned.replace(ADJACENT_LATIN1_TO_ARABIC_RE, '');
  }

  return cleaned;
}

/**
 * Estimates visual advance width strictly for zero/near-zero-width (`<= 1.5pt`) Arabic glyph runs
 * on RTL lines so sorting by right-edge (`x + effectiveWidth`) never displaces a diacritic-bearing
 * letter to the end of the line, while preserving exact widths of genuine narrow Arabic letters (أ، ب، ن).
 */
function getEffectiveItemWidth(it: TextRunItem, rowIsRtl: boolean): number {
  if (!rowIsRtl) return it.width;
  if (it.width <= Math.min(1.5, it.fontH * 0.14) && /[\u0621-\u064A\u0671-\u06D3]/.test(it.str)) {
    const baseLetters = (it.str.match(/[\u0621-\u064A\u0671-\u06D3]/g) || []).length;
    if (baseLetters >= 1 && baseLetters <= 3) {
      return Math.max(it.width, it.fontH * 0.52 * baseLetters);
    }
  }
  return it.width;
}

function buildRowSpans(
  rowItems: TextRunItem[],
  verticalRulesInBand: Box2D[],
  rowIsRtl: boolean
): RowSpan[] {
  if (rowItems.length === 0) return [];

  // Sort items in natural reading order: Right-to-Left (descending right edge) or Left-to-Right (ascending left edge)
  const sorted = [...rowItems].sort((a, b) => {
    const aAnchor = rowIsRtl ? a.x + getEffectiveItemWidth(a, true) : a.x;
    const bAnchor = rowIsRtl ? b.x + getEffectiveItemWidth(b, true) : b.x;
    return rowIsRtl ? bAnchor - aAnchor : aAnchor - bAnchor;
  });

  const spans: RowSpan[] = [];
  let curItems: TextRunItem[] = [sorted[0]];

  const flushCur = () => {
    if (curItems.length === 0) return;
    let joined = '';
    for (let i = 0; i < curItems.length; i++) {
      const it = curItems[i];
      let str = it.str.replace(/[\u0331\u0332\u0333]/g, '');
      if (!str) continue;
      // Repair micro-width HarfBuzz kashida/tatweel glyph mapped to 'k' in Arabic words
      if (rowIsRtl && str.trim() === 'k' && it.width <= it.fontH * 0.25) {
        const nextStr = i + 1 < curItems.length ? curItems[i + 1].str : '';
        // After Arabic preposition (ب/ل/بال) before blanks, colon, or parenthesis -> tatweel 'ـ'
        if (/(?:(?:^|\s)[بل]|ال)$/.test(joined) && /^\s*(?:\.{3,}|[:(«])/.test(nextStr)) {
          str = 'ـ';
        } else if (/ل$/.test(joined) && /^\s*ك/.test(nextStr)) {
          // Calligraphic 'لك' / 'الك' kashida connector -> join cleanly without inserting stray 'k' or space
          continue;
        }
      }
      if (i === 0) {
        joined = str;
      } else {
        const prev = curItems[i - 1];
        const prevWasDroppedK =
          rowIsRtl &&
          prev.str.trim() === 'k' &&
          prev.width <= prev.fontH * 0.22 &&
          /ل$/.test(joined) &&
          /^ك/.test(str);
        const prevW = getEffectiveItemWidth(prev, rowIsRtl);
        const currW = getEffectiveItemWidth(it, rowIsRtl);
        const gap = rowIsRtl
          ? prev.x - (it.x + currW)
          : it.x - (prev.x + prevW);
        const fontH = Math.max(8, (prev.fontH + it.fontH) / 2);
        if (str === 'ـ' || prevWasDroppedK) {
          joined += str;
        } else if (shouldInsertGeometricGapSpace(joined, str, gap, fontH)) {
          joined += ' ' + str;
        } else {
          joined += str;
        }
      }
    }
    const cleanText = joined.replace(/\s{2,}/g, ' ').trim();
    if (cleanText) {
      const minX = Math.min(...curItems.map((i) => i.x));
      const maxX = Math.max(...curItems.map((i) => i.x + Math.max(1, getEffectiveItemWidth(i, rowIsRtl))));
      spans.push({
        text: cleanText,
        minX,
        maxX,
        centerX: (minX + maxX) / 2,
      });
    }
    curItems = [];
  };

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const avgFontH = Math.max(8, (prev.fontH + curr.fontH) / 2);
    const prevW = getEffectiveItemWidth(prev, rowIsRtl);
    const currW = getEffectiveItemWidth(curr, rowIsRtl);
    const gap = rowIsRtl
      ? prev.x - (curr.x + currW)
      : curr.x - (prev.x + prevW);

    const spanGapLo = rowIsRtl ? curr.x + currW : prev.x + prevW;
    const spanGapHi = rowIsRtl ? prev.x : curr.x;

    const separatedByVerticalRule = verticalRulesInBand.some((vr) => {
      const ruleX = (vr.minX + vr.maxX) / 2;
      return ruleX > spanGapLo - 2 && ruleX < spanGapHi + 2;
    });

    // Use stricter column gap threshold on borderless lines so justified prose word spaces (~16-20pt) aren't split into fake table columns
    const gapMultiplier = verticalRulesInBand.length > 0 ? 1.6 : 2.2;
    const minGapPt = verticalRulesInBand.length > 0 ? 16 : 24;
    const isLargeColumnGap = gap > Math.max(minGapPt, avgFontH * gapMultiplier);

    if (separatedByVerticalRule || isLargeColumnGap) {
      flushCur();
      curItems.push(curr);
    } else {
      curItems.push(curr);
    }
  }
  flushCur();
  return spans;
}

interface LineCluster {
  y: number;
  fontH: number;
  rowIsRtl: boolean;
  spans: RowSpan[];
  hasTableGridSupport: boolean;
  centeredPoetryPair?: { right: string; left: string; gap: number } | null;
}

/**
 * Assigns multi-column spans into consistent coordinate column slots and emits valid Markdown tables.
 * RTL tables always place Column 1 = Rightmost column (highest X -> lowest X).
 */
function formatTableBlock(rows: LineCluster[]): string[] {
  const numRows = rows.length;
  if (numRows < 2) return rows.map((r) => r.spans.map((s) => s.text).join('  '));

  const totalText = rows.map((r) => r.spans.map((s) => s.text).join(' ')).join(' ');
  const tableIsRtl = isRightToLeftTextCore(totalText) || containsArabicCore(totalText);

  // Cluster column X anchors across all candidate rows
  const allCenters: number[] = [];
  for (const r of rows) {
    for (const s of r.spans) {
      allCenters.push(s.centerX);
    }
  }
  allCenters.sort((a, b) => a - b);

  const avgFontH = rows.reduce((acc, r) => acc + r.fontH, 0) / numRows;
  const colTol = Math.max(20, avgFontH * 1.9);
  const clusters: number[][] = [];

  for (const x of allCenters) {
    const last = clusters[clusters.length - 1];
    if (!last || Math.abs(x - last.reduce((a, b) => a + b, 0) / last.length) > colTol) {
      clusters.push([x]);
    } else {
      last.push(x);
    }
  }

  let colCenters = clusters.map((c) => c.reduce((a, b) => a + b, 0) / c.length);
  // Enforce logical column reading order:
  // RTL table -> descending X (Rightmost column is Col 0); LTR table -> ascending X (Leftmost is Col 0)
  colCenters.sort((a, b) => (tableIsRtl ? b - a : a - b));

  const numCols = colCenters.length;
  if (numCols < 2 || numCols > 8) {
    return rows.map((r) => r.spans.map((s) => s.text).join('  '));
  }

  const gridRows: string[][] = rows.map((r) => {
    const cells = Array<string>(numCols).fill('');
    for (const sp of r.spans) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let c = 0; c < numCols; c++) {
        const d = Math.abs(sp.centerX - colCenters[c]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = c;
        }
      }
      const cleanCell = sp.text.replace(/\|/g, '\\|').trim();
      cells[bestIdx] = cells[bestIdx] ? `${cells[bestIdx]} ${cleanCell}` : cleanCell;
    }
    return cells;
  });

  // Drop empty columns if any emerged
  const nonEmptyCols = Array.from({ length: numCols }, (_, c) => c).filter((c) =>
    gridRows.some((r) => r[c].length > 0)
  );
  if (nonEmptyCols.length < 2) {
    return rows.map((r) => r.spans.map((s) => s.text).join('  '));
  }

  // On borderless candidates, reject blocks where columns are unaligned/sparse (typical of drifted justified prose gaps)
  const hasGridSupport = rows.some((r) => r.hasTableGridSupport);
  if (!hasGridSupport) {
    const minOccupancy = Math.max(2, Math.ceil(numRows * 0.5));
    const hasGhostColumn = nonEmptyCols.some((c) => {
      const filledCount = gridRows.reduce((acc, r) => acc + (r[c].length > 0 ? 1 : 0), 0);
      return filledCount < minOccupancy;
    });
    if (hasGhostColumn) {
      return rows.map((r) => r.spans.map((s) => s.text).join('  '));
    }
  }

  const normalized = gridRows.map((r) => nonEmptyCols.map((c) => r[c] || ''));

  // On borderless 2-column exam Q&A sheets where BOTH columns start with exam/question markers, do NOT force into a table
  if (!hasGridSupport && nonEmptyCols.length === 2) {
    const examStartRe = /^(?:س\s*[٠-٩\d]+[:.\-)–—]|السؤال\b|\(\s*[٠-٩\d]+\s*\)|[٠-٩\d]{1,2}[.\-)–—]\s+|[أابجده][.\-)–—]\s+|[a-dA-D][.\-)–—]\s+)/;
    const col0Q = normalized.filter(([c0]) => examStartRe.test(c0.trim())).length;
    const col1Q = normalized.filter(([, c1]) => examStartRe.test(c1.trim())).length;
    if (col0Q >= 2 && col1Q >= 2) {
      return rows.map((r) => r.spans.map((s) => s.text).join('  '));
    }
  }

  // Detect 2-column borderless Arabic poetry stanzas (`صدر البيت` on right | `عجز البيت` on left)
  // so verses render as separated hemistich couplets rather than pipe tables
  if (!hasGridSupport && nonEmptyCols.length === 2 && tableIsRtl && normalized.length >= 2) {
    const headerRowText = `${normalized[0][0]} ${normalized[0][1]}`;
    const hasTableHeaderKeyword =
      /(?:المسألة|الحكم|الرأي|التعليل|الدليل|الكلمة|الإعراب|المصطلح|الجدول|الصفحة|البيان|النوع|العدد|المعنى|المضاد|الجمع|المفرد|السؤال|الإجابة|الفترة|الموضوع|قال\s+تعالى|قوله\s+تعالى|سورة)\b/.test(
        headerRowText
      );
    const hasQuranMarkers = /[﴿﴾]/.test(totalText);
    const avgGutterGap =
      rows.reduce((sum, r) => {
        if (r.spans.length >= 2) {
          return sum + Math.max(0, r.spans[0].minX - r.spans[1].maxX);
        }
        return sum;
      }, 0) / Math.max(1, rows.length);
    const countArabicWords = (s: string) =>
      (s.replace(/[\u064B-\u065F\u0670]/g, '').match(/[\u0621-\u064A]{2,}/g) || []).length;
    const isSerialOnly = (s: string) => /^[٠-٩\d().\-:\s]+$/.test(s.trim());

    const row0Balanced =
      countArabicWords(normalized[0][0]) >= 2 &&
      countArabicWords(normalized[0][1]) >= 2 &&
      !normalized[0][0].trim().endsWith(':');

    const poetryRows = normalized.filter(
      ([c0, c1]) =>
        !isSerialOnly(c0) &&
        !isSerialOnly(c1) &&
        countArabicWords(c0) >= 2 &&
        countArabicWords(c1) >= 2 &&
        c0.trim().length >= 8 &&
        c1.trim().length >= 8 &&
        c0.trim().length <= 72 &&
        c1.trim().length <= 72
    );

    if (
      !hasTableHeaderKeyword &&
      !hasQuranMarkers &&
      avgGutterGap >= Math.max(36, avgFontH * 3.0) &&
      row0Balanced &&
      poetryRows.length >= Math.ceil(normalized.length * 0.65)
    ) {
      return normalized.map(([c0, c1]) => `${c0}   ***   ${c1}`);
    }
  }

  const sep = Array(nonEmptyCols.length).fill('---');
  const mdOut: string[] = [];
  mdOut.push(`| ${normalized[0].join(' | ')} |`);
  mdOut.push(`| ${sep.join(' | ')} |`);
  for (let i = 1; i < normalized.length; i++) {
    mdOut.push(`| ${normalized[i].join(' | ')} |`);
  }
  return mdOut;
}

function formatMarkdownHeadingOrLine(lineText: string): string {
  const trimmed = lineText.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('|') || /\*\*\*/.test(trimmed)) return trimmed;
  if (
    /^(?:(?:الوحدة|الدرس|الباب|الفصل|المبحث|المطلب|المقدمة|سلسلة|كتاب|المذكرة)(?=\s|$|:|—|-)|(?:الامتحان|امتحان|اختبار|نموذج(?:\s+امتحان|\s+اختبار|\s+إجابة)?)\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|الشامل|التجريبي|نهاية|نصف|شهر|محافظة|[٠-٩\d\(\)]+)|(?:Unit|Chapter|Lesson|PART|MODULE)\b)/i.test(
      trimmed
    ) &&
    trimmed.length < 110 &&
    !/[؟.،]$/.test(trimmed)
  ) {
    return `## ${trimmed}`;
  }
  if (
    /^(?:س\s*[٠-٩\d]+[:.\-)]?|السؤال\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|[٠-٩\d]+))\s*/i.test(
      trimmed
    )
  ) {
    return `\n${trimmed}`;
  }
  return trimmed;
}

/**
 * Extracts text, coordinate-aware RTL/LTR Markdown tables, missing word boundaries, and vector underlines
 * in a single `pdfjs-dist` pass.
 */
export async function extractPdfStructure(
  pdfBuffer: Buffer | Uint8Array
): Promise<PdfStructureResult> {
  if (!pdfBuffer || pdfBuffer.byteLength < 16) {
    return { pages: [], underlinePages: [], totalUnderlines: 0, totalPages: 0, hasDigitalText: false };
  }

  let pdfDoc: any = null;
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const data = pdfBuffer instanceof Uint8Array ? new Uint8Array(pdfBuffer) : new Uint8Array(pdfBuffer);
    const loadingTask = pdfjs.getDocument({
      data,
      verbosity: 0,
      useWorkerFetch: false,
      isEvalSupported: false,
    } as any);
    pdfDoc = await loadingTask.promise;

    const OPS = pdfjs.OPS;
    const numPages = pdfDoc.numPages || 0;
    const pages: PdfPageStructure[] = [];
    const underlinePages: PageDetectedUnderlines[] = [];
    let totalUnderlines = 0;

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const pageWidth = viewport.width || 595;

      const underlineBoxes: Box2D[] = [];
      const verticalRules: Box2D[] = [];
      const horizontalRules: Box2D[] = [];

      // 1. Single operator list traversal for underlines + table grid rules
      try {
        const opList = await page.getOperatorList();
        let ctm: Matrix6 = [1, 0, 0, 1, 0, 0];
        const ctmStack: Matrix6[] = [];

        for (let i = 0; i < opList.fnArray.length; i++) {
          const fn = opList.fnArray[i];
          const args = opList.argsArray[i];

          if (fn === OPS.save) {
            ctmStack.push([...ctm] as Matrix6);
          } else if (fn === OPS.restore) {
            const popped = ctmStack.pop();
            if (popped) ctm = popped;
          } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
            ctm = multiplyMatrix(ctm, [args[0], args[1], args[2], args[3], args[4], args[5]]);
          } else if (fn === OPS.constructPath && Array.isArray(args) && args.length >= 3 && args[2]) {
            const bbox = args[2];
            const minX = Number(bbox[0]);
            const minY = Number(bbox[1]);
            const maxX = Number(bbox[2]);
            const maxY = Number(bbox[3]);
            if ([minX, minY, maxX, maxY].every(Number.isFinite)) {
              const box = transformBox(ctm, minX, minY, maxX, maxY);
              const w = box.maxX - box.minX;
              const h = box.maxY - box.minY;

              if (w >= 5 && h <= 4.5 && w <= pageWidth * 0.62) {
                underlineBoxes.push(box);
              }
              if (h <= 4.5 && w >= 40) {
                horizontalRules.push(box);
              }
              if (w <= 4.5 && h >= 16) {
                verticalRules.push(box);
              }
              // Stroked/filled cell rectangle (both wide and tall -> contribute its left & right vertical edges)
              if (w >= 35 && h >= 12 && h < 450) {
                horizontalRules.push({ minX: box.minX, minY: box.maxY - 1, maxX: box.maxX, maxY: box.maxY });
                verticalRules.push({ minX: box.minX, minY: box.minY, maxX: box.minX + 1, maxY: box.maxY });
                verticalRules.push({ minX: box.maxX - 1, minY: box.minY, maxX: box.maxX, maxY: box.maxY });
              }
            }
          }
        }
      } catch {
        // Ignore malformed operator lists cleanly
      }

      // 2. Inspect PDF Markup Underline Annotations
      try {
        const annotations = await page.getAnnotations();
        for (const annot of annotations || []) {
          if (annot?.subtype === 'Underline' && Array.isArray(annot.rect) && annot.rect.length >= 4) {
            const [rx0, ry0, rx1, ry1] = annot.rect.map(Number);
            if ([rx0, ry0, rx1, ry1].every(Number.isFinite)) {
              underlineBoxes.push({
                minX: Math.min(rx0, rx1),
                minY: Math.min(ry0, ry1),
                maxX: Math.max(rx0, rx1),
                maxY: Math.min(ry0, ry1) + 2,
              });
            }
          }
        }
      } catch {}

      // 3. Extract text items + combining underline phrases + geometry coordinates
      const phraseSet = new Set<string>();
      const textItems: TextRunItem[] = [];

      try {
        const textContent = await page.getTextContent();
        for (const rawItem of textContent.items || []) {
          const item = rawItem as any;
          if (!item || typeof item.str !== 'string') continue;

          if (/[\u0332\u0333]/.test(item.str)) {
            const normalizedWithTags = normalizeCombiningUnderlines(item.str);
            for (const m of normalizedWithTags.matchAll(/<u>([^<]+)<\/u>/gi)) {
              const clean = (m[1] || '').trim();
              if (clean.length >= 2) phraseSet.add(clean);
            }
          }

          if (!item.str.trim() && item.str !== ' ') continue;
          const x = Array.isArray(item.transform) ? Number(item.transform[4]) || 0 : 0;
          const y = Array.isArray(item.transform) ? Number(item.transform[5]) || 0 : 0;
          const fontH = Array.isArray(item.transform)
            ? Math.max(8, Math.hypot(Number(item.transform[2]) || 0, Number(item.transform[3]) || 0) || Number(item.height) || 12)
            : 12;
          const width = Math.max(0, Number(item.width) || 0);

          if (underlineBoxes.length > 0 && item.str.trim()) {
            const hits = extractUnderlineHits(item.str, x, width, underlineBoxes, y, fontH);
            for (const h of hits) phraseSet.add(h);
          }

          if (item.str.trim().length > 0) {
            const sanitized = sanitizePdfTextRun(item.str, width, fontH);
            if (sanitized) {
              textItems.push({ str: sanitized, x, y, width, fontH });
            }
          }
        }
      } catch {}

      const underlinedPhrases = Array.from(phraseSet);
      totalUnderlines += underlinedPhrases.length;
      underlinePages.push({ pageNumber: pageNum, underlinedPhrases });

      const pageHeight = viewport.height || 842;

      const processRegion = (regionItems: TextRunItem[]): { rawLines: string[]; mdLines: string[]; tableCount: number } => {
        if (regionItems.length === 0) return { rawLines: [], mdLines: [], tableCount: 0 };

        // Cluster text items into Y baselines (top-to-bottom: descending PDF Y)
        const sortedItems = [...regionItems].sort((a, b) => b.y - a.y);
        const yRows: Array<{ y: number; items: TextRunItem[] }> = [];
        for (const it of sortedItems) {
          const last = yRows[yRows.length - 1];
          const yTol = last ? Math.max(3.8, it.fontH * 0.42) : 4;
          if (!last || Math.abs(it.y - last.y) > yTol) {
            yRows.push({ y: it.y, items: [it] });
          } else {
            last.items.push(it);
          }
        }

        // Build coordinate-aware spans per line
        const lineClusters: LineCluster[] = yRows.map((row) => {
          const rowSample = row.items.map((i) => i.str).join(' ');
          const rowIsRtl = isRightToLeftTextCore(rowSample) || containsArabicCore(rowSample);
          const avgH = row.items.reduce((s, i) => s + i.fontH, 0) / Math.max(1, row.items.length);

          const vertInBand = verticalRules.filter(
            (vr) => row.y >= vr.minY - avgH && row.y <= vr.maxY + avgH
          );
          const horizNear = horizontalRules.some(
            (hr) => Math.abs(hr.minY - row.y) < avgH * 2.2
          );

          const spans = buildRowSpans(row.items, vertInBand, rowIsRtl);

          // Detect horizontally centered 2-hemistich Arabic poetry rows even when the central gutter
          // is moderately narrow (e.g. 18-45pt, typical of Azhar/school literature booklets)
          let centeredPoetryPair: { right: string; left: string; gap: number } | null = null;
          if (rowIsRtl && vertInBand.length === 0 && row.items.length >= 2) {
            const sortedRtl = [...row.items].sort(
              (a, b) => (b.x + getEffectiveItemWidth(b, true)) - (a.x + getEffectiveItemWidth(a, true))
            );
            let bestGap = 0;
            let bestSplitIdx = -1;
            for (let k = 1; k < sortedRtl.length; k++) {
              const p = sortedRtl[k - 1];
              const c = sortedRtl[k];
              const g = p.x - (c.x + getEffectiveItemWidth(c, true));
              if (g > bestGap) {
                bestGap = g;
                bestSplitIdx = k;
              }
            }
            if (bestSplitIdx > 0 && bestGap >= Math.max(18, avgH * 1.45)) {
              const rightPartSpans = buildRowSpans(sortedRtl.slice(0, bestSplitIdx), [], true);
              const leftPartSpans = buildRowSpans(sortedRtl.slice(bestSplitIdx), [], true);
              if (rightPartSpans.length === 1 && leftPartSpans.length === 1) {
                const rSpan = rightPartSpans[0];
                const lSpan = leftPartSpans[0];
                const leftMargin = lSpan.minX;
                const rightMargin = pageWidth - rSpan.maxX;
                const isCenteredOnPage =
                  leftMargin >= pageWidth * 0.11 &&
                  rightMargin >= pageWidth * 0.11 &&
                  Math.abs(leftMargin - rightMargin) <= pageWidth * 0.15;
                if (isCenteredOnPage) {
                  centeredPoetryPair = { right: rSpan.text, left: lSpan.text, gap: bestGap };
                }
              }
            }
          }

          return {
            y: row.y,
            fontH: avgH,
            rowIsRtl,
            spans,
            hasTableGridSupport: vertInBand.length >= 2 || (vertInBand.length >= 1 && horizNear),
            centeredPoetryPair,
          };
        });

        // Group contiguous tabular rows into properly ordered Markdown tables
        const rawLines: string[] = [];
        const mdLines: string[] = [];
        let tableCount = 0;

        let idx = 0;
        while (idx < lineClusters.length) {
          const cur = lineClusters[idx];
          const canStartTable =
            cur.spans.length >= 2 &&
            cur.spans.length <= 7 &&
            idx + 1 < lineClusters.length &&
            lineClusters[idx + 1].spans.length >= 2 &&
            lineClusters[idx + 1].spans.length <= 7;

          if (canStartTable) {
            let end = idx + 1;
            while (
              end + 1 < lineClusters.length &&
              ((lineClusters[end + 1].spans.length >= 2 &&
                lineClusters[end + 1].spans.length <= 7) ||
                (lineClusters[end + 1].hasTableGridSupport &&
                  lineClusters[end + 1].spans.length >= 1 &&
                  (cur.hasTableGridSupport || lineClusters[end].hasTableGridSupport))) &&
              Math.abs(lineClusters[end].y - lineClusters[end + 1].y) < Math.max(42, cur.fontH * 3.8)
            ) {
              end++;
            }
            const block = lineClusters.slice(idx, end + 1);
            const hasGridSupport = block.some((r) => r.hasTableGridSupport);
            const consistentCols =
              block.length >= 2 &&
              (hasGridSupport ||
                block.filter((r) => r.spans.length === block[0].spans.length).length >=
                  Math.ceil(block.length * 0.75));

            if (consistentCols) {
              const tableMd = formatTableBlock(block);
              if (tableMd[0]?.startsWith('|')) {
                tableCount++;
                mdLines.push('', ...tableMd, '');
                for (const r of block) {
                  rawLines.push(r.spans.map((s) => s.text).join(' '));
                }
                idx = end + 1;
                continue;
              }
            }
          }

          // Emit standalone single-line 2-hemistich Arabic poetry couplets without collapsing the middle gap
          // Supports both wide-gutter 2-span couplets (>= 46pt) and horizontally centered booklet couplets (>= 18pt)
          const poetryPair =
            cur.spans.length === 2 && !cur.hasTableGridSupport && cur.rowIsRtl
              ? {
                  right: cur.spans[0].text,
                  left: cur.spans[1].text,
                  gap: cur.spans[0].minX - cur.spans[1].maxX,
                  isCentered: Boolean(cur.centeredPoetryPair),
                }
              : cur.centeredPoetryPair && !cur.hasTableGridSupport && cur.rowIsRtl
              ? {
                  right: cur.centeredPoetryPair.right,
                  left: cur.centeredPoetryPair.left,
                  gap: cur.centeredPoetryPair.gap,
                  isCentered: true,
                }
              : null;

          if (poetryPair) {
            const rText = poetryPair.right.trim();
            const lText = poetryPair.left.trim();
            const rWords = (rText.replace(/[\u064B-\u065F\u0670]/g, '').match(/[\u0621-\u064A]{2,}/g) || []).length;
            const lWords = (lText.replace(/[\u064B-\u065F\u0670]/g, '').match(/[\u0621-\u064A]{2,}/g) || []).length;
            const nonPoetryPrefix =
              /^(?:س\s*[٠-٩\d]*[:.\-)]|السؤال|[أابجده][.\-)–—]|المسألة|الحكم|الرأي|التعليل|قال\s+تعالى|قوله\s+تعالى|سورة|أجب|اختر|اكتب|بين|علل|الامتحان|امتحان|بوكليت|الدور|القسم|الشهادة|الزمان)/;
            const hasSplitQuranOrParen =
              /[﴿﴾]/.test(rText) ||
              /[﴿﴾]/.test(lText) ||
              /(?:قال\s+تعالى|قوله\s+تعالى)/.test(rText + ' ' + lText) ||
              /\(\s*[٠-٩\d]{1,3}\s*\)/.test(rText) ||
              /[:؟?]/.test(rText) ||
              /\.{3,}|_{3,}/.test(rText + ' ' + lText);
            const balancedLengthRatio =
              Math.max(rText.length, lText.length) / Math.max(1, Math.min(rText.length, lText.length));
            const minGapForPoetry = poetryPair.isCentered
              ? Math.max(18, cur.fontH * 1.45)
              : Math.max(46, cur.fontH * 4.0);
            if (
              poetryPair.gap >= minGapForPoetry &&
              rWords >= 2 &&
              lWords >= 2 &&
              rWords <= 10 &&
              lWords <= 10 &&
              rText.length >= 10 &&
              lText.length >= 10 &&
              rText.length <= 68 &&
              lText.length <= 68 &&
              balancedLengthRatio <= 2.4 &&
              !hasSplitQuranOrParen &&
              !/[:،؛]$/.test(rText) &&
              !nonPoetryPrefix.test(rText) &&
              !nonPoetryPrefix.test(lText)
            ) {
              const couplet = `${rText}   ***   ${lText}`;
              rawLines.push(couplet);
              mdLines.push(couplet);
              idx++;
              continue;
            }
          }

          const lineJoined = cur.spans.map((s) => s.text).join(' ').trim();
          if (lineJoined) {
            rawLines.push(lineJoined);
            mdLines.push(formatMarkdownHeadingOrLine(lineJoined));
          }
          idx++;
        }

        return { rawLines, mdLines, tableCount };
      };

      // Detect tall central vertical divider rule splitting a 2-column exam/text page
      const centralDivider = verticalRules
        .filter((vr) => {
          const cx = (vr.minX + vr.maxX) / 2;
          const h = vr.maxY - vr.minY;
          return cx >= pageWidth * 0.35 && cx <= pageWidth * 0.65 && h >= pageHeight * 0.28;
        })
        .sort((a, b) => (b.maxY - b.minY) - (a.maxY - a.minY))[0];

      let rawLines: string[] = [];
      let mdLines: string[] = [];
      let tableCount = 0;

      let usedTwoColumnSplit = false;
      if (centralDivider) {
        const splitX = (centralDivider.minX + centralDivider.maxX) / 2;
        const crossingHorizCount = horizontalRules.filter(
          (hr) =>
            hr.minX < splitX - 25 &&
            hr.maxX > splitX + 25 &&
            hr.minY >= centralDivider.minY - 8 &&
            hr.maxY <= centralDivider.maxY + 8
        ).length;
        const companionVertCount = verticalRules.filter(
          (vr) =>
            vr !== centralDivider &&
            computeOverlap(vr.minY, vr.maxY, centralDivider.minY, centralDivider.maxY) >=
              (centralDivider.maxY - centralDivider.minY) * 0.65
        ).length;

        // Only treat as a 2-column layout divider (not a bordered grid table)
        if (crossingHorizCount <= 2 && companionVertCount <= 1) {
          const bandLo = centralDivider.minY - 8;
          const bandHi = centralDivider.maxY + 8;
          const topItems: TextRunItem[] = [];
          const bottomItems: TextRunItem[] = [];
          const rightItems: TextRunItem[] = [];
          const leftItems: TextRunItem[] = [];
          let crossingTextRuns = 0;

          for (const it of textItems) {
            if (it.y > bandHi) {
              topItems.push(it);
            } else if (it.y < bandLo) {
              bottomItems.push(it);
            } else {
              const cx = it.x + it.width / 2;
              if (it.x < splitX - 18 && it.x + it.width > splitX + 18) {
                crossingTextRuns++;
              }
              if (cx >= splitX) rightItems.push(it);
              else leftItems.push(it);
            }
          }

          if (rightItems.length >= 3 && leftItems.length >= 3 && crossingTextRuns <= 1) {
            usedTwoColumnSplit = true;
            const pageSample = textItems.map((i) => i.str).join(' ');
            const pageIsRtl = isRightToLeftTextCore(pageSample) || containsArabicCore(pageSample);
            const orderedRegions = pageIsRtl
              ? [topItems, rightItems, leftItems, bottomItems]
              : [topItems, leftItems, rightItems, bottomItems];

            for (const reg of orderedRegions) {
              if (reg.length === 0) continue;
              const res = processRegion(reg);
              rawLines.push(...res.rawLines);
              if (mdLines.length > 0 && res.mdLines.length > 0) mdLines.push('');
              mdLines.push(...res.mdLines);
              tableCount += res.tableCount;
            }
          }
        }
      }

      // Detect borderless whitespace-gutter 2-column exam pages (without drawn vertical divider rule)
      if (!usedTwoColumnSplit && textItems.length >= 12) {
        const yBins = new Map<number, TextRunItem[]>();
        for (const it of textItems) {
          const bucket = Math.round(it.y / 6) * 6;
          const arr = yBins.get(bucket) || [];
          arr.push(it);
          yBins.set(bucket, arr);
        }
        const multiItemYs = [...yBins.entries()].filter(([, arr]) => arr.length >= 2);
        const candidates = [0.45, 0.48, 0.5, 0.52, 0.55].map((f) => pageWidth * f);
        let bestSplit: { splitX: number; bandLo: number; bandHi: number; left: TextRunItem[]; right: TextRunItem[] } | null = null;

        for (const cxSplit of candidates) {
          const bandItems = textItems.filter((it) => {
            const overlapsGutter = it.x < cxSplit - 8 && it.x + it.width > cxSplit + 8;
            return !overlapsGutter;
          });
          if (bandItems.length < textItems.length * 0.75) continue;

          // Focus vertical band where split-side items appear
          const leftSide = bandItems.filter((it) => it.x + it.width / 2 < cxSplit);
          const rightSide = bandItems.filter((it) => it.x + it.width / 2 >= cxSplit);
          if (leftSide.length < 5 || rightSide.length < 5) continue;

          const examPrefixRe = /^(?:س\s*[٠-٩\d]+[:.\-)–—]|السؤال\b|\(\s*[٠-٩\d]+\s*\)|[٠-٩\d]{1,2}[.\-)–—]\s+|[أابجده][.\-)–—]\s+|[a-dA-D][.\-)–—]\s+)/;
          const leftExamHits = leftSide.filter((it) => examPrefixRe.test(it.str.trim())).length;
          const rightExamHits = rightSide.filter((it) => examPrefixRe.test(it.str.trim())).length;

          // Also check if multiItemYs have misaligned Y coordinates or explicit exam question prefixes in both columns
          const pairedCount = multiItemYs.filter(([, arr]) =>
            arr.some((a) => a.x + a.width / 2 < cxSplit) && arr.some((a) => a.x + a.width / 2 >= cxSplit)
          ).length;
          const pairingRatio = multiItemYs.length > 0 ? pairedCount / multiItemYs.length : 1;

          // Only treat as 2-column exam when BOTH sides carry exam numbering/options (or rows are clearly unaligned reading columns), never for borderless poems/tables
          if ((leftExamHits >= 2 && rightExamHits >= 2) || (pairingRatio < 0.45 && leftExamHits + rightExamHits >= 3)) {
            const minBothY = Math.min(...leftSide.map((i) => i.y), ...rightSide.map((i) => i.y)) - 4;
            const maxBothY = Math.max(...leftSide.map((i) => i.y), ...rightSide.map((i) => i.y)) + 4;
            bestSplit = { splitX: cxSplit, bandLo: minBothY, bandHi: maxBothY, left: leftSide, right: rightSide };
            break;
          }
        }

        if (bestSplit) {
          usedTwoColumnSplit = true;
          const topItems = textItems.filter((it) => it.y > bestSplit!.bandHi);
          const bottomItems = textItems.filter((it) => it.y < bestSplit!.bandLo);
          const middleItems = textItems.filter((it) => it.y >= bestSplit!.bandLo && it.y <= bestSplit!.bandHi);
          const rightItems = middleItems.filter((it) => it.x + it.width / 2 >= bestSplit!.splitX);
          const leftItems = middleItems.filter((it) => it.x + it.width / 2 < bestSplit!.splitX);
          const pageSample = textItems.map((i) => i.str).join(' ');
          const pageIsRtl = isRightToLeftTextCore(pageSample) || containsArabicCore(pageSample);
          const orderedRegions = pageIsRtl
            ? [topItems, rightItems, leftItems, bottomItems]
            : [topItems, leftItems, rightItems, bottomItems];

          for (const reg of orderedRegions) {
            if (reg.length === 0) continue;
            const res = processRegion(reg);
            rawLines.push(...res.rawLines);
            if (mdLines.length > 0 && res.mdLines.length > 0) mdLines.push('');
            mdLines.push(...res.mdLines);
            tableCount += res.tableCount;
          }
        }
      }

      if (!usedTwoColumnSplit) {
        const res = processRegion(textItems);
        rawLines = res.rawLines;
        mdLines = res.mdLines;
        tableCount = res.tableCount;
      }

      const pageRawText = deglueArabicBoundariesCore(rawLines.join('\n')).trim();
      let pageMd = mdLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      pageMd = normalizeExamPoetryAndAyahFormattingCore(
        explodeMultipleChoicesCore(
          polishBilingualBoundariesCore(applyVerifiedUnderlinesToPageText(pageMd, underlinedPhrases, false))
        )
      );

      pages.push({
        pageNumber: pageNum,
        rawText: pageRawText,
        markdownText: pageMd,
        underlinedPhrases,
        tableCount,
      });
    }

    const coverage = evaluateDocumentDigitalCoverage(pages.map((p) => p.rawText));
    const hasDigitalText = coverage.hasAnyDigitalPage;

    return {
      pages,
      underlinePages,
      totalUnderlines,
      totalPages: Math.max(numPages, pages.length, 1),
      hasDigitalText,
    };
  } catch (err: any) {
    console.warn('[PdfStructureExtractor] Falling back due to parse warning:', err?.message || err);
    return { pages: [], underlinePages: [], totalUnderlines: 0, totalPages: 0, hasDigitalText: false };
  } finally {
    if (pdfDoc && typeof pdfDoc.destroy === 'function') {
      try {
        await pdfDoc.destroy();
      } catch {}
    }
  }
}
