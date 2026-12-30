/**
 * Print Proof & Facing-Pages Pagination Core (Cross-Runtime: Browser, Server, MCP)
 *
 * Generates calibrated RTL facing-pages spreads (A4 / B5) with mirrored
 * inner/outer margins, running headers/footers, Arabic-Indic page numbers,
 * optional crop/bleed margin guides, Uthmani Quran brackets, and grammar underlines.
 */

import {
  getDesignerStyleKit,
  type DesignerStyleKit,
  type DocumentStyleAnalysisReport,
  type PageFormatId,
  type ParagraphStyleRole,
  type ParagraphStyleSpec,
  type StyleRoleOverrideInput,
} from './docxStylingCore';

export interface PaginatedSpreadBlock {
  index: number;
  text: string;
  role: ParagraphStyleRole;
  spec: ParagraphStyleSpec;
  hasUnderline: boolean;
  hasQuran: boolean;
  hasPoetry: boolean;
  inTable: boolean;
}

export interface PaginatedProofPage {
  pageNumber: number;
  /** In RTL books: odd pages sit on the RIGHT (recto), even pages on the LEFT (verso). */
  side: 'recto_right' | 'verso_left';
  runningHeader: string;
  blocks: PaginatedSpreadBlock[];
  estimatedFillPercent: number;
}

export interface PaginatedProofSpread {
  spreadNumber: number;
  rightPage: PaginatedProofPage;
  leftPage: PaginatedProofPage | null;
}

export interface PrintProofOptions {
  bookTitle?: string;
  chapterTitle?: string;
  authorLine?: string;
  pageFormat?: PageFormatId;
  kitId?: string;
  showMarginGuides?: boolean;
  showCropMarks?: boolean;
  startPageNumber?: number;
  roleOverrides?: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
  paragraphRoleOverrides?: Record<number, ParagraphStyleRole>;
  arabicPageNumerals?: boolean;
}

export interface PageGeometryMm {
  widthMm: number;
  heightMm: number;
  innerMarginMm: number;
  outerMarginMm: number;
  topMarginMm: number;
  bottomMarginMm: number;
  aspectRatio: number;
}

export function getPrintPageGeometry(pageFormat: PageFormatId = 'B5'): PageGeometryMm {
  if (pageFormat === 'A4') {
    return {
      widthMm: 210,
      heightMm: 297,
      innerMarginMm: 22,
      outerMarginMm: 16,
      topMarginMm: 20,
      bottomMarginMm: 20,
      aspectRatio: 210 / 297,
    };
  }
  return {
    widthMm: 176,
    heightMm: 250,
    innerMarginMm: 20,
    outerMarginMm: 14,
    topMarginMm: 18,
    bottomMarginMm: 18,
    aspectRatio: 176 / 250,
  };
}

export function toArabicIndicDigits(value: number): string {
  const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(Math.max(0, Math.round(value)))
    .split('')
    .map((ch) => {
      const n = Number(ch);
      return Number.isInteger(n) && ch >= '0' && ch <= '9' ? digits[n] : ch;
    })
    .join('');
}

function sanitizeHexColor(hex: string | undefined, fallback: string): string {
  const clean = (hex || '').replace(/^#/, '').trim();
  return /^[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveEffectiveSpec(
  kit: DesignerStyleKit,
  role: ParagraphStyleRole,
  overrides?: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>
): ParagraphStyleSpec {
  const base = kit.paragraphStyles[role];
  const ov = overrides?.[role];
  if (!ov) return base;
  return {
    ...base,
    styleId: ov.styleId || base.styleId,
    styleName: ov.styleName || base.styleName,
    fontArabic: ov.fontArabic || base.fontArabic,
    fontLatin: ov.fontLatin || base.fontLatin,
    sizePt: ov.sizePt ?? base.sizePt,
    colorHex: sanitizeHexColor(ov.colorHex, base.colorHex),
    bold: ov.bold ?? base.bold,
    italic: ov.italic ?? base.italic,
    alignment: ov.alignment || base.alignment,
    spaceBeforePt: ov.spaceBeforePt ?? base.spaceBeforePt,
    spaceAfterPt: ov.spaceAfterPt ?? base.spaceAfterPt,
    lineSpacingMultiple: ov.lineSpacingMultiple ?? base.lineSpacingMultiple,
    shadingHex: ov.shadingHex !== undefined ? ov.shadingHex : base.shadingHex,
  };
}

function estimateBlockHeightPt(block: PaginatedSpreadBlock, contentWidthMm: number): number {
  const charsPerLine = Math.max(
    18,
    Math.floor((contentWidthMm * 2.835) / Math.max(5.5, block.spec.sizePt * 0.44))
  );
  const textLen = Math.max(1, block.text.trim().length);
  const lineCount = Math.max(1, Math.ceil(textLen / charsPerLine));
  const lineHeightPt = block.spec.sizePt * Math.max(1.15, block.spec.lineSpacingMultiple);
  const extraPadding = block.spec.shadingHex ? 12 : 0;
  return (
    lineCount * lineHeightPt +
    (block.spec.spaceBeforePt || 0) +
    (block.spec.spaceAfterPt || 0) +
    extraPadding
  );
}

/**
 * Deterministic RTL book pagination that flows analyzed paragraphs across
 * recto (odd / right) and verso (even / left) pages respecting geometry.
 */
export function paginateAnalysisForProof(
  analysis: DocumentStyleAnalysisReport,
  options: PrintProofOptions = {}
): {
  geometry: PageGeometryMm;
  pages: PaginatedProofPage[];
  spreads: PaginatedProofSpread[];
} {
  const pageFormat: PageFormatId = options.pageFormat || 'B5';
  const kit = getDesignerStyleKit(options.kitId);
  const geometry = getPrintPageGeometry(pageFormat);
  const contentWidthMm = geometry.widthMm - geometry.innerMarginMm - geometry.outerMarginMm;
  const contentHeightPt =
    (geometry.heightMm - geometry.topMarginMm - geometry.bottomMarginMm) * 2.835 - 32; // Reserve running header + footer

  const bookTitle = (options.bookTitle || 'مستند منسق للطباعة').trim();
  let activeChapter = (options.chapterTitle || '').trim();
  const startPage = Math.max(1, Math.round(options.startPageNumber || 1));

  const pages: PaginatedProofPage[] = [];
  let currentBlocks: PaginatedSpreadBlock[] = [];
  let usedHeightPt = 0;

  const flushPage = () => {
    if (currentBlocks.length === 0 && pages.length > 0) return;
    const pageNumber = startPage + pages.length;
    const side: PaginatedProofPage['side'] = pageNumber % 2 === 1 ? 'recto_right' : 'verso_left';
    const runningHeader =
      side === 'recto_right' ? activeChapter || bookTitle : bookTitle;
    pages.push({
      pageNumber,
      side,
      runningHeader,
      blocks: currentBlocks,
      estimatedFillPercent: Math.min(100, Math.round((usedHeightPt / Math.max(1, contentHeightPt)) * 100)),
    });
    currentBlocks = [];
    usedHeightPt = 0;
  };

  for (const blk of analysis.blocks) {
    const text = (blk.text || '').trim();
    if (!text) continue;
    const role = options.paragraphRoleOverrides?.[blk.index] || blk.detectedRole;
    const spec = resolveEffectiveSpec(kit, role, options.roleOverrides);

    if (role === 'book_title' || role === 'unit_heading') {
      activeChapter = text.slice(0, 72);
    }

    const item: PaginatedSpreadBlock = {
      index: blk.index,
      text,
      role,
      spec,
      hasUnderline: blk.hasUnderline,
      hasQuran: blk.hasQuran,
      hasPoetry: blk.hasPoetry,
      inTable: blk.inTable,
    };

    const estHeight = estimateBlockHeightPt(item, contentWidthMm);
    const isMajorHeading = role === 'unit_heading' || role === 'book_title';

    if (currentBlocks.length > 0) {
      // Avoid orphan headings at the very bottom of a page
      const minHeadingClearance = spec.keepNext ? 54 : 0;
      const shouldBreak =
        usedHeightPt + estHeight + minHeadingClearance > contentHeightPt ||
        (isMajorHeading && usedHeightPt > contentHeightPt * 0.72);
      if (shouldBreak) {
        flushPage();
      }
    }

    currentBlocks.push(item);
    usedHeightPt += estHeight;
  }

  if (currentBlocks.length > 0 || pages.length === 0) {
    flushPage();
  }

  // Group into RTL open-book spreads:
  // Spread 1 starts with page 1 on RIGHT (recto). Subsequent spreads pair even (LEFT) + odd (RIGHT) or sequential pairs.
  const spreads: PaginatedProofSpread[] = [];
  let cursor = 0;
  while (cursor < pages.length) {
    const rightPage = pages[cursor];
    const leftPage = cursor + 1 < pages.length ? pages[cursor + 1] : null;
    spreads.push({
      spreadNumber: spreads.length + 1,
      rightPage,
      leftPage,
    });
    cursor += 2;
  }

  return { geometry, pages, spreads };
}

function mapFontStackCss(fontArabic: string, fontLatin: string): string {
  const lower = (fontArabic || '').toLowerCase();
  const latin = escapeHtml(fontLatin || 'Georgia');
  if (lower.includes('amiri') || lower.includes('traditional') || lower.includes('sakkal')) {
    return `'Amiri', 'Traditional Arabic', '${latin}', serif`;
  }
  if (lower.includes('cairo')) {
    return `'Cairo', 'IBM Plex Sans Arabic', '${latin}', sans-serif`;
  }
  return `'IBM Plex Sans Arabic', 'Cairo', '${latin}', sans-serif`;
}

function renderInlineProofText(block: PaginatedSpreadBlock): string {
  const safe = escapeHtml(block.text);
  // Subtle emphasis on Quranic verses inside Uthmani brackets ﴿...﴾
  const withQuran = safe.replace(
    /﴿([^﴾]+)﴾/g,
    '<span class="quran-verse">﴿$1﴾</span>'
  );
  if (block.hasUnderline && block.role === 'question_stem') {
    return withQuran;
  }
  return withQuran;
}

/**
 * Generates a standalone print-ready RTL HTML Print Proof document calibrated
 * with exact @page mm dimensions, mirrored gutters, running headers/footers,
 * and optional margin/crop marks for pre-press PDF review.
 */
export function generatePrintProofHtml(
  analysis: DocumentStyleAnalysisReport,
  options: PrintProofOptions = {}
): { html: string; pageCount: number; spreadCount: number; pageFormat: PageFormatId } {
  const pageFormat: PageFormatId = options.pageFormat || 'B5';
  const showMarginGuides = Boolean(options.showMarginGuides);
  const showCropMarks = Boolean(options.showCropMarks);
  const useArabicDigits = options.arabicPageNumerals !== false;
  const bookTitle = (options.bookTitle || 'إثبات طباعة').trim();
  const authorLine = (options.authorLine || '').trim();

  const { geometry, pages, spreads } = paginateAnalysisForProof(analysis, options);

  const pageHtmlChunks = pages.map((page) => {
    const isRight = page.side === 'recto_right';
    const padRight = isRight ? geometry.innerMarginMm : geometry.outerMarginMm;
    const padLeft = isRight ? geometry.outerMarginMm : geometry.innerMarginMm;
    const pageNumText = useArabicDigits ? toArabicIndicDigits(page.pageNumber) : String(page.pageNumber);

    const blocksHtml = page.blocks
      .map((b) => {
        const spec = b.spec;
        const color = sanitizeHexColor(spec.colorHex, '171614');
        const bg = spec.shadingHex ? sanitizeHexColor(spec.shadingHex, '') : '';
        const borderBottom = spec.borderBottomHex
          ? `border-bottom: 1px solid #${sanitizeHexColor(spec.borderBottomHex, '1B4D3E')}; padding-bottom: 3pt;`
          : '';
        const align = spec.alignment === 'both' ? 'justify' : spec.alignment;
        const fontFamily = mapFontStackCss(spec.fontArabic, spec.fontLatin);
        const classes = ['proof-block', `role-${b.role}`];
        if (b.hasUnderline) classes.push('has-underline-marker');
        if (b.inTable) classes.push('in-table');
        const styleAttr = [
          `font-family:${fontFamily}`,
          `font-size:${spec.sizePt}pt`,
          `color:#${color}`,
          `font-weight:${spec.bold ? '700' : '400'}`,
          `font-style:${spec.italic ? 'italic' : 'normal'}`,
          `text-align:${align}`,
          `margin-top:${spec.spaceBeforePt}pt`,
          `margin-bottom:${spec.spaceAfterPt}pt`,
          `line-height:${spec.lineSpacingMultiple}`,
          bg ? `background:#${bg};padding:5pt 8pt;border-radius:2pt;` : '',
          borderBottom,
        ]
          .filter(Boolean)
          .join(';');

        return `<p class="${classes.join(' ')}" style="${styleAttr}">${renderInlineProofText(b)}</p>`;
      })
      .join('\n');

    const cropMarksHtml = showCropMarks
      ? `<span class="crop crop-tl"></span><span class="crop crop-tr"></span><span class="crop crop-bl"></span><span class="crop crop-br"></span>`
      : '';

    return `
      <section class="proof-page ${isRight ? 'recto' : 'verso'} ${showMarginGuides ? 'show-guides' : ''}"
        style="width:${geometry.widthMm}mm;height:${geometry.heightMm}mm;padding:${geometry.topMarginMm}mm ${padRight}mm ${geometry.bottomMarginMm}mm ${padLeft}mm;">
        ${cropMarksHtml}
        <header class="running-header">
          <span>${escapeHtml(page.runningHeader)}</span>
          <span class="header-meta">${escapeHtml(pageFormat)}${authorLine ? ` · ${escapeHtml(authorLine)}` : ''}</span>
        </header>
        <div class="page-body ${showMarginGuides ? 'body-guide' : ''}">
          ${blocksHtml || '<p class="empty-note">— صفحة فارغة —</p>'}
        </div>
        <footer class="running-footer">
          <span class="page-num">${pageNumText}</span>
        </footer>
      </section>`;
  });

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>إثبات طباعة — ${escapeHtml(bookTitle)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cairo:wght@400;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap');
    :root {
      color-scheme: light;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      background: #E8E3D9;
      color: #171614;
      font-family: 'Amiri', 'IBM Plex Sans Arabic', serif;
      direction: rtl;
    }
    .proof-toolbar {
      max-width: 960px;
      margin: 0 auto 18px;
      padding: 12px 18px;
      background: #171614;
      color: #F6F4EF;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-family: 'IBM Plex Sans Arabic', sans-serif;
      font-size: 13px;
    }
    .proof-toolbar button {
      background: #1B4D3E;
      color: #F6F4EF;
      border: 1px solid rgba(255,255,255,0.2);
      padding: 7px 14px;
      border-radius: 6px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .proof-stack {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 20px;
    }
    .proof-page {
      position: relative;
      background: #FFFFFF;
      box-shadow: 0 10px 30px rgba(23,22,20,0.14);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    }
    .proof-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .running-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 0.5pt solid #D8D1C6;
      padding-bottom: 4pt;
      margin-bottom: 8pt;
      font-family: 'IBM Plex Sans Arabic', sans-serif;
      font-size: 7.5pt;
      color: #6E685F;
    }
    .header-meta { font-size: 7pt; opacity: 0.8; }
    .page-body {
      flex: 1;
      overflow: hidden;
    }
    .body-guide {
      outline: 0.5pt dashed rgba(27, 77, 62, 0.45);
    }
    .proof-block {
      margin-left: 0;
      margin-right: 0;
      word-break: break-word;
    }
    .quran-verse {
      font-family: 'Amiri', 'Traditional Arabic', serif;
      color: #1B4D3E;
      font-weight: 700;
    }
    .in-table {
      border-right: 2pt solid #C8C0B4;
      padding-right: 6pt;
    }
    .has-underline-marker {
      border-bottom: 0.5pt dotted rgba(159, 43, 29, 0.45);
    }
    .running-footer {
      border-top: 0.5pt solid #D8D1C6;
      padding-top: 4pt;
      margin-top: 8pt;
      text-align: center;
      font-family: 'IBM Plex Sans Arabic', sans-serif;
      font-size: 8.5pt;
      color: #56514A;
      font-variant-numeric: tabular-nums;
    }
    .crop {
      position: absolute;
      width: 10px;
      height: 10px;
      pointer-events: none;
    }
    .crop-tl { top: 4mm; left: 4mm; border-top: 0.6pt solid #9F2B1D; border-left: 0.6pt solid #9F2B1D; }
    .crop-tr { top: 4mm; right: 4mm; border-top: 0.6pt solid #9F2B1D; border-right: 0.6pt solid #9F2B1D; }
    .crop-bl { bottom: 4mm; left: 4mm; border-bottom: 0.6pt solid #9F2B1D; border-left: 0.6pt solid #9F2B1D; }
    .crop-br { bottom: 4mm; right: 4mm; border-bottom: 0.6pt solid #9F2B1D; border-right: 0.6pt solid #9F2B1D; }
    .empty-note { color: #8A8378; text-align: center; font-size: 10pt; margin-top: 40pt; }
    @page {
      size: ${geometry.widthMm}mm ${geometry.heightMm}mm;
      margin: 0;
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .proof-toolbar { display: none !important; }
      .proof-stack { gap: 0; }
      .proof-page { box-shadow: none; margin: 0; }
    }
  </style>
</head>
<body>
  <div class="proof-toolbar">
    <div>
      <strong>${escapeHtml(bookTitle)}</strong>
      <span> · ${toArabicIndicDigits(pages.length)} صفحة (${toArabicIndicDigits(spreads.length)} مواجهة) · مقاس ${escapeHtml(pageFormat)}</span>
    </div>
    <button onclick="window.print()">طباعة / حفظ كـ PDF</button>
  </div>
  <main class="proof-stack">
    ${pageHtmlChunks.join('\n')}
  </main>
</body>
</html>`;

  return {
    html,
    pageCount: pages.length,
    spreadCount: spreads.length,
    pageFormat,
  };
}
