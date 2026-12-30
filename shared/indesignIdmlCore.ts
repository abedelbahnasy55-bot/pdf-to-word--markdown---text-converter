/**
 * Adobe InDesign IDML (.idml) Direct Package Generator.
 *
 * Shared identically across Browser, Express Server, MCP Server, and CLI Batch Runners.
 * Converts a styled Word (.docx) document — along with its exact configured Paragraph Styles,
 * Character Styles, custom template mappings, page geometry (A4/B5), RTL World-Ready Composer
 * settings, Quranic Uthmani text ﴿...﴾, <w:u> grammar underlines, and Word tables — directly
 * into a standards-compliant Adobe InDesign Markup Language (.idml) package.
 */

import JSZip from 'jszip';
import {
  ALL_CHARACTER_STYLE_ROLES,
  ALL_PARAGRAPH_STYLE_ROLES,
  applyDesignerStylesToDocx,
  getDesignerStyleKit,
  inspectTemplateDocxStyles,
  type ApplyDesignerStylesOptions,
  type ApplyDesignerStylesResult,
  type CharacterStyleRole,
  type CharacterStyleSpec,
  type InDesignMappingManifest,
  type PageFormatId,
  type ParagraphStyleRole,
  type ParagraphStyleSpec,
  type TemplateStyleEntry,
} from './docxStylingCore';

export const IDML_MIMETYPE = 'application/vnd.adobe.indesign-idml-package';

export interface IdmlPackageStats {
  pageFormat: PageFormatId;
  pageWidthPt: number;
  pageHeightPt: number;
  paragraphStylesDefined: number;
  characterStylesDefined: number;
  colorSwatchesDefined: number;
  fontFamiliesDefined: number;
  paragraphsExported: number;
  characterRunsExported: number;
  underlineRunsExported: number;
  quranParagraphsExported: number;
  tablesExported: number;
  tableCellsExported: number;
  rtlDirection: boolean;
}

export interface ExportInDesignIdmlResult {
  idmlBuffer: Uint8Array;
  styledDocxBuffer: Uint8Array;
  stats: ApplyDesignerStylesResult['stats'];
  idmlStats: IdmlPackageStats;
  manifest: InDesignMappingManifest;
  mappingGuideText: string;
}

interface ResolvedParagraphIdmlStyle {
  styleId: string;
  styleName: string;
  idmlSelf: string;
  role: ParagraphStyleRole;
  fontArabic: string;
  fontLatin: string;
  sizePt: number;
  colorHex: string;
  bold: boolean;
  italic: boolean;
  alignment: 'right' | 'center' | 'both' | 'left';
  spaceBeforePt: number;
  spaceAfterPt: number;
  lineSpacingMultiple: number;
  shadingHex?: string;
  borderBottomHex?: string;
  indentRightPt: number;
  keepNext: boolean;
}

interface ResolvedCharacterIdmlStyle {
  styleId: string;
  styleName: string;
  idmlSelf: string;
  role: CharacterStyleRole;
  fontArabic: string;
  fontLatin: string;
  colorHex?: string;
  bold: boolean;
  underline: boolean;
  isLtrInline: boolean;
}

// ============================================================================
// XML & IDML Encoding Helpers (Pure JS, safe across Browser & Node)
// ============================================================================

const ILLEGAL_XML_10_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFE\uFFFF]/g;

function stripIllegalXmlChars(str: string): string {
  return String(str ?? '').replace(ILLEGAL_XML_10_RE, '');
}

function escapeXml(str: string): string {
  return stripIllegalXmlChars(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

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

/**
 * InDesign IDML encodes `%`, `/`, and `:` inside `Self` path segments (e.g. `ParagraphStyle/...`).
 */
export function encodeIdmlStyleIdSegment(name: string): string {
  return stripIllegalXmlChars(name || 'Style')
    .trim()
    .replace(/%/g, '%25')
    .replace(/\//g, '%2f')
    .replace(/:/g, '%3a');
}

function sanitizeHexColor(hex: string | undefined, fallback: string): string {
  if (!hex) return fallback;
  const clean = hex.replace(/^#/, '').trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(clean) ? clean : fallback;
}

function hexToRgbTriplet(hex: string): string {
  const clean = sanitizeHexColor(hex, '1E293B');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

function colorSelfForHex(hex: string): string {
  return `Color/Hex_${sanitizeHexColor(hex, '1E293B')}`;
}

function mapAlignmentToIdmlJustification(
  alignment: 'right' | 'center' | 'both' | 'left',
  isRtl: boolean
): string {
  switch (alignment) {
    case 'center':
      return 'CenterAlign';
    case 'left':
      return 'LeftAlign';
    case 'both':
      return isRtl ? 'RightJustified' : 'LeftJustified';
    case 'right':
    default:
      return 'RightAlign';
  }
}

function formatPt(n: number): string {
  const rounded = Math.round(n * 1000) / 1000;
  return Number.isFinite(rounded) ? String(rounded) : '0';
}

function getPageGeometryPt(pageFormat: PageFormatId): {
  width: number;
  height: number;
  margin: number;
} {
  if (pageFormat === 'B5') {
    // ISO/JIS B5 book: 176mm x 250mm -> 498.898pt x 708.661pt, 15mm margin (42.52pt)
    return { width: 498.898, height: 708.661, margin: 42.52 };
  }
  // ISO A4: 210mm x 297mm -> 595.276pt x 841.89pt, 20mm margin (56.693pt)
  return { width: 595.276, height: 841.89, margin: 56.693 };
}

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

// ============================================================================
// Resolve Configured Paragraph & Character Style Definitions
// ============================================================================

async function resolveIdmlStyles(options: ApplyDesignerStylesOptions = {}): Promise<{
  paragraphStyles: ResolvedParagraphIdmlStyle[];
  characterStyles: ResolvedCharacterIdmlStyle[];
  pStyleByWordId: Map<string, ResolvedParagraphIdmlStyle>;
  cStyleByWordId: Map<string, ResolvedCharacterIdmlStyle>;
  defaultBodyStyle: ResolvedParagraphIdmlStyle;
  underlineCharStyle: ResolvedCharacterIdmlStyle;
  pageFormat: PageFormatId;
  kitNameArabic: string;
}> {
  const baseKit = options.customKit || getDesignerStyleKit(options.kitId);
  const pageFormat = options.pageFormat || baseKit.pageFormat;

  const templateStyleById = new Map<string, TemplateStyleEntry>();
  if (options.templateBuffer && options.templateBuffer.length > 0) {
    const inspected = await inspectTemplateDocxStyles(options.templateBuffer);
    for (const s of [...inspected.paragraphStyles, ...inspected.characterStyles]) {
      templateStyleById.set(s.styleId, s);
    }
  }

  const paragraphStyles: ResolvedParagraphIdmlStyle[] = [];
  const pStyleByWordId = new Map<string, ResolvedParagraphIdmlStyle>();
  const seenPSelf = new Set<string>();

  for (const role of ALL_PARAGRAPH_STYLE_ROLES) {
    const base: ParagraphStyleSpec = baseKit.paragraphStyles[role];
    const ov = options.roleOverrides?.[role];
    const mappedTemplateId = options.templateRoleMap?.[role];
    const tpl = mappedTemplateId ? templateStyleById.get(mappedTemplateId) : undefined;

    const styleId = tpl
      ? tpl.styleId
      : ov?.styleId
        ? ov.styleId.trim().replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64) || base.styleId
        : base.styleId;

    const styleName = tpl
      ? tpl.name
      : ov?.styleName?.trim() || base.styleName;

    const fontArabic = tpl
      ? tpl.fontCs || tpl.fontAscii || base.fontArabic
      : ov?.fontArabic?.trim() || base.fontArabic;

    const fontLatin = tpl
      ? tpl.fontAscii || base.fontLatin
      : ov?.fontLatin?.trim() || base.fontLatin;

    const sizePt = tpl?.sizePt
      ? Math.max(8, Math.min(48, tpl.sizePt))
      : typeof ov?.sizePt === 'number' && ov.sizePt >= 8 && ov.sizePt <= 48
        ? ov.sizePt
        : base.sizePt;

    const colorHex = tpl?.colorHex
      ? sanitizeHexColor(tpl.colorHex, base.colorHex)
      : ov?.colorHex
        ? sanitizeHexColor(ov.colorHex, base.colorHex)
        : sanitizeHexColor(base.colorHex, '1E293B');

    const bold = tpl
      ? Boolean(tpl.bold)
      : typeof ov?.bold === 'boolean'
        ? ov.bold
        : Boolean(base.bold);

    const italic = typeof ov?.italic === 'boolean' ? ov.italic : Boolean(base.italic);
    const alignment = ov?.alignment || base.alignment;
    const spaceBeforePt =
      typeof ov?.spaceBeforePt === 'number'
        ? Math.max(0, Math.min(72, ov.spaceBeforePt))
        : base.spaceBeforePt;
    const spaceAfterPt =
      typeof ov?.spaceAfterPt === 'number'
        ? Math.max(0, Math.min(72, ov.spaceAfterPt))
        : base.spaceAfterPt;
    const lineSpacingMultiple =
      typeof ov?.lineSpacingMultiple === 'number'
        ? Math.max(1, Math.min(3, ov.lineSpacingMultiple))
        : base.lineSpacingMultiple;
    const rawShading = ov?.shadingHex !== undefined ? ov.shadingHex : base.shadingHex;
    const shadingHex = rawShading ? sanitizeHexColor(rawShading, '') || undefined : undefined;
    const borderBottomHex = base.borderBottomHex
      ? sanitizeHexColor(base.borderBottomHex, '') || undefined
      : undefined;

    const idmlSelf = `ParagraphStyle/${encodeIdmlStyleIdSegment(styleName)}`;
    const resolved: ResolvedParagraphIdmlStyle = {
      styleId,
      styleName,
      idmlSelf,
      role,
      fontArabic,
      fontLatin,
      sizePt,
      colorHex,
      bold,
      italic,
      alignment,
      spaceBeforePt,
      spaceAfterPt,
      lineSpacingMultiple,
      shadingHex,
      borderBottomHex,
      indentRightPt: base.indentRightPt || 0,
      keepNext: Boolean(base.keepNext),
    };

    pStyleByWordId.set(styleId, resolved);
    pStyleByWordId.set(styleId.toLowerCase(), resolved);
    if (!seenPSelf.has(idmlSelf)) {
      seenPSelf.add(idmlSelf);
      paragraphStyles.push(resolved);
    }
  }

  const characterStyles: ResolvedCharacterIdmlStyle[] = [];
  const cStyleByWordId = new Map<string, ResolvedCharacterIdmlStyle>();
  const seenCSelf = new Set<string>();

  for (const role of ALL_CHARACTER_STYLE_ROLES) {
    const base: CharacterStyleSpec = baseKit.characterStyles[role];
    const mappedTemplateId = options.templateCharRoleMap?.[role];
    const tpl = mappedTemplateId ? templateStyleById.get(mappedTemplateId) : undefined;

    const styleId = tpl ? tpl.styleId : base.styleId;
    const styleName = tpl ? tpl.name : base.styleName;
    const fontArabic = tpl
      ? tpl.fontCs || tpl.fontAscii || base.fontArabic
      : base.fontArabic;
    const fontLatin = tpl ? tpl.fontAscii || base.fontLatin : base.fontLatin;
    const colorHex = tpl?.colorHex
      ? sanitizeHexColor(tpl.colorHex, base.colorHex || '0F172A')
      : base.colorHex
        ? sanitizeHexColor(base.colorHex, '0F172A')
        : undefined;
    const bold = tpl ? Boolean(tpl.bold) : Boolean(base.bold);
    const underline = role === 'grammar_underline' ? true : Boolean(base.underline);
    const isLtrInline = role === 'english_inline' || role === 'math_inline';

    const idmlSelf = `CharacterStyle/${encodeIdmlStyleIdSegment(styleName)}`;
    const resolved: ResolvedCharacterIdmlStyle = {
      styleId,
      styleName,
      idmlSelf,
      role,
      fontArabic,
      fontLatin,
      colorHex,
      bold,
      underline,
      isLtrInline,
    };

    cStyleByWordId.set(styleId, resolved);
    cStyleByWordId.set(styleId.toLowerCase(), resolved);
    if (!seenCSelf.has(idmlSelf)) {
      seenCSelf.add(idmlSelf);
      characterStyles.push(resolved);
    }
  }

  const defaultBodyStyle =
    paragraphStyles.find((s) => s.role === 'body_text') || paragraphStyles[0];
  const underlineCharStyle =
    characterStyles.find((s) => s.role === 'grammar_underline') || characterStyles[0];

  return {
    paragraphStyles,
    characterStyles,
    pStyleByWordId,
    cStyleByWordId,
    defaultBodyStyle,
    underlineCharStyle,
    pageFormat,
    kitNameArabic: baseKit.nameArabic,
  };
}

// ============================================================================
// OOXML Body Parser (Top-Level Paragraphs & Tables with Exact Run Fidelity)
// ============================================================================

interface ParsedRun {
  text: string;
  rStyleId: string | null;
  hasUnderline: boolean;
  hasBold: boolean;
  hasItalic: boolean;
}

interface ParsedParagraph {
  kind: 'paragraph';
  pStyleId: string | null;
  isRtl: boolean;
  runs: ParsedRun[];
  plainText: string;
}

interface ParsedTableCell {
  paragraphs: ParsedParagraph[];
}

interface ParsedTableRow {
  isHeader: boolean;
  cells: ParsedTableCell[];
}

interface ParsedTable {
  kind: 'table';
  rows: ParsedTableRow[];
}

type BodyNode = ParsedParagraph | ParsedTable;

function parseRunXml(runXml: string): ParsedRun | null {
  let text = '';
  const tokenRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>|<w:cr\b[^>]*\/>/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(runXml)) !== null) {
    if (m[0].startsWith('<w:tab')) {
      text += '\t';
    } else if (m[0].startsWith('<w:br') || m[0].startsWith('<w:cr')) {
      // Unicode Line Separator (U+2028) = InDesign forced soft line break inside <Content>
      text += '\u2028';
    } else {
      text += decodeXmlEntities(m[1] || '');
    }
  }
  if (!text) return null;

  const rPrMatch = runXml.match(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/);
  const rPr = rPrMatch ? rPrMatch[1] : '';
  const rStyleMatch = rPr.match(/<w:rStyle\b[^>]*w:val="([^"]+)"/);
  const rStyleId = rStyleMatch ? decodeXmlEntities(rStyleMatch[1]) : null;
  const hasUnderline =
    /<w:u\b[^>]*>/.test(rPr) && !/<w:u\b[^>]*w:val="none"/i.test(rPr);
  const hasBold =
    /<w:b(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(rPr) ||
    /<w:bCs(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(rPr);
  const hasItalic =
    /<w:i(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(rPr) ||
    /<w:iCs(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(rPr);

  return { text, rStyleId, hasUnderline, hasBold, hasItalic };
}

function parseParagraphXml(pXml: string): ParsedParagraph {
  const pPrMatch = pXml.match(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/);
  const pPr = pPrMatch ? pPrMatch[1] : '';
  const pStyleMatch = pPr.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/);
  const pStyleId = pStyleMatch ? decodeXmlEntities(pStyleMatch[1]) : null;

  const runs: ParsedRun[] = [];
  const runRe = /<w:r\b[^>]*>[\s\S]*?<\/w:r>/g;
  let rMatch: RegExpExecArray | null;
  while ((rMatch = runRe.exec(pXml)) !== null) {
    const parsed = parseRunXml(rMatch[0]);
    if (parsed) runs.push(parsed);
  }

  const plainText = runs.map((r) => r.text).join('');
  const hasBidiFlag = /<w:bidi(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(pPr);
  const isRtl = hasBidiFlag || hasArabicChars(plainText);

  return {
    kind: 'paragraph',
    pStyleId,
    isRtl,
    runs,
    plainText,
  };
}

function parseTableXml(tblXml: string): ParsedTable {
  const rows: ParsedTableRow[] = [];
  const trRe = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
  let trMatch: RegExpExecArray | null;
  let rowIndex = 0;

  while ((trMatch = trRe.exec(tblXml)) !== null) {
    const trInner = trMatch[1];
    const isHeader =
      rowIndex === 0 || /<w:tblHeader(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(trInner);
    const cells: ParsedTableCell[] = [];
    const tcRe = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
    let tcMatch: RegExpExecArray | null;

    while ((tcMatch = tcRe.exec(trInner)) !== null) {
      const tcInner = tcMatch[1];
      const cellParagraphs: ParsedParagraph[] = [];
      const pRe = /<w:p\b(?:\s[^>]*)?>[\s\S]*?<\/w:p>|<w:p\b[^>]*\/>/g;
      let pMatch: RegExpExecArray | null;
      while ((pMatch = pRe.exec(tcInner)) !== null) {
        const parsedP = parseParagraphXml(pMatch[0]);
        if (parsedP.plainText.trim().length > 0) {
          cellParagraphs.push(parsedP);
        }
      }
      cells.push({ paragraphs: cellParagraphs });
    }

    if (cells.length > 0) {
      rows.push({ isHeader, cells });
      rowIndex++;
    }
  }

  return { kind: 'table', rows };
}

function parseDocumentBodyNodes(documentXml: string): BodyNode[] {
  const bodyMatch = documentXml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/);
  const bodyContent = bodyMatch ? bodyMatch[1] : documentXml;

  // Locate top-level tables first so we never double-emit paragraphs inside tables
  const tables: Array<{ start: number; end: number; xml: string }> = [];
  const tblRe = /<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/g;
  let tblMatch: RegExpExecArray | null;
  while ((tblMatch = tblRe.exec(bodyContent)) !== null) {
    tables.push({
      start: tblMatch.index,
      end: tblMatch.index + tblMatch[0].length,
      xml: tblMatch[0],
    });
  }

  const events: Array<{ pos: number; node: BodyNode }> = [];
  for (const tbl of tables) {
    const parsedTbl = parseTableXml(tbl.xml);
    if (parsedTbl.rows.length > 0) {
      events.push({ pos: tbl.start, node: parsedTbl });
    }
  }

  const pRe = /<w:p\b(?:\s[^>]*)?>[\s\S]*?<\/w:p>|<w:p\b[^>]*\/>/g;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRe.exec(bodyContent)) !== null) {
    const start = pMatch.index;
    const end = start + pMatch[0].length;
    const insideTable = tables.some((t) => start >= t.start && end <= t.end);
    if (insideTable) continue;

    const parsedP = parseParagraphXml(pMatch[0]);
    if (parsedP.plainText.trim().length > 0) {
      events.push({ pos: start, node: parsedP });
    }
  }

  events.sort((a, b) => a.pos - b.pos);
  return events.map((e) => e.node);
}

// ============================================================================
// IDML XML Part Generators
// ============================================================================

function buildContainerXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">
  <rootfiles>
    <rootfile full-path="designmap.xml" media-type="text/xml"/>
  </rootfiles>
</container>`;
}

function buildDesignMapXml(docName: string): string {
  const safeName = escapeXml(docName || 'Styled_Arabic_Document');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<?aid style="50" type="document" readerVersion="6.0" featureSet="257" product="19.0(1)" ?>
<Document xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0" Self="d" StoryList="u200 u1f0" Name="${safeName}" ZeroPoint="0 0" ActiveLayer="u102" CMYKProfile="U.S. Web Coated (SWOP) v2" RGBProfile="sRGB IEC61966-2.1" SolidColorIntent="UseColorSettings" AfterBlendingIntent="UseColorSettings" DefaultImageIntent="UseColorSettings" RGBPolicy="PreserveEmbeddedProfiles" CMYKPolicy="CombinationOfPreserveAndSafeCmyk" AccurateLABSpots="false">
  <Language Self="Language/$ID/Arabic" Name="$ID/Arabic" SingleQuotes="&#x2018;&#x2019;" DoubleQuotes="&#x201c;&#x201d;" PrimaryLanguageName="$ID/Arabic" SublanguageName="$ID/" Id="1025" HyphenationVendor="Hunspell" SpellingVendor="Hunspell"/>
  <Language Self="Language/$ID/English%3a USA" Name="$ID/English: USA" SingleQuotes="&#x2018;&#x2019;" DoubleQuotes="&#x201c;&#x201d;" PrimaryLanguageName="$ID/English" SublanguageName="$ID/USA" Id="269" HyphenationVendor="Hunspell" SpellingVendor="Hunspell"/>
  <idPkg:Graphic src="Resources/Graphic.xml"/>
  <idPkg:Fonts src="Resources/Fonts.xml"/>
  <idPkg:Styles src="Resources/Styles.xml"/>
  <NumberingList Self="NumberingList/$ID/[Default]" Name="$ID/[Default]" ContinueNumbersAcrossStories="false" ContinueNumbersAcrossDocuments="false"/>
  <idPkg:Preferences src="Resources/Preferences.xml"/>
  <idPkg:Tags src="XML/Tags.xml"/>
  <Layer Self="u102" Name="Layer 1" Visible="true" Locked="false" IgnoreWrap="false" ShowGuides="true" LockGuides="false" UI="true" Expendable="true" Printable="true">
    <Properties>
      <LayerColor type="enumeration">LightBlue</LayerColor>
    </Properties>
  </Layer>
  <idPkg:MasterSpread src="MasterSpreads/MasterSpread_u101.xml"/>
  <idPkg:Spread src="Spreads/Spread_u100.xml"/>
  <Section Self="u103" Length="1" Name="" ContinueNumbering="true" IncludeSectionPrefix="false" PageNumberStart="1" Marker="" PageStart="u105" SectionPrefix="">
    <Properties>
      <PageNumberStyle type="enumeration">Arabic</PageNumberStyle>
    </Properties>
  </Section>
  <idPkg:BackingStory src="XML/BackingStory.xml"/>
  <idPkg:Story src="Stories/Story_u200.xml"/>
</Document>`;
}

function buildGraphicXml(hexColors: Set<string>): string {
  const swatches: string[] = [
    `  <Swatch Self="Swatch/None" Name="None" ColorEditable="false" ColorRemovable="false" Visible="true" SwatchCreatorID="7937"/>`,
    `  <Color Self="Color/Black" Model="Process" Space="RGB" ColorValue="0 0 0" ColorOverride="Specialblack" AlternateSpace="NoAlternateColor" AlternateColorValue="" Name="Black" ColorEditable="false" ColorRemovable="false" Visible="true" SwatchCreatorID="7937"/>`,
    `  <Color Self="Color/Paper" Model="Process" Space="RGB" ColorValue="255 255 255" ColorOverride="Specialpaper" AlternateSpace="NoAlternateColor" AlternateColorValue="" Name="Paper" ColorEditable="true" ColorRemovable="false" Visible="true" SwatchCreatorID="7937"/>`,
    `  <Color Self="Color/Registration" Model="Registration" Space="RGB" ColorValue="0 0 0" ColorOverride="Specialregistration" AlternateSpace="NoAlternateColor" AlternateColorValue="" Name="Registration" ColorEditable="false" ColorRemovable="false" Visible="true" SwatchCreatorID="7937"/>`,
  ];

  for (const hex of Array.from(hexColors).sort()) {
    const clean = sanitizeHexColor(hex, '1E293B');
    swatches.push(
      `  <Color Self="${colorSelfForHex(clean)}" Model="Process" Space="RGB" ColorValue="${hexToRgbTriplet(clean)}" ColorOverride="Normal" AlternateSpace="NoAlternateColor" AlternateColorValue="" Name="RGB_${clean}" ColorEditable="true" ColorRemovable="true" Visible="true" SwatchCreatorID="7937"/>`
    );
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Graphic xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
${swatches.join('\n')}
</idPkg:Graphic>`;
}

function buildFontsXml(fontNames: Set<string>): string {
  const families: string[] = [];
  let idx = 1;
  for (const rawFont of Array.from(fontNames).sort()) {
    const font = escapeXml(rawFont.trim() || 'Amiri');
    const fid = `di_font_${idx++}`;
    const isArabicFont = /amiri|cairo|traditional|sakkal|simplified|tahoma|plex\s*sans\s*arabic|tajawal|scheherazade|noto\s*naskh|arial/i.test(
      rawFont
    );
    const writingScript = isArabicFont ? '4' : '0';
    families.push(`  <FontFamily Self="${fid}" Name="${font}">
    <Font Self="${fid}Regular" FontFamily="${font}" Name="${font}&#x0009;Regular" PostScriptName="${font.replace(/\s+/g, '')}-Regular" Status="Installed" FontStyleName="Regular" FontType="OpenTypeTT" WritingScript="${writingScript}" FullName="${font}" FullNameNative="${font}" FontStyleNameNative="Regular"/>
    <Font Self="${fid}Bold" FontFamily="${font}" Name="${font}&#x0009;Bold" PostScriptName="${font.replace(/\s+/g, '')}-Bold" Status="Installed" FontStyleName="Bold" FontType="OpenTypeTT" WritingScript="${writingScript}" FullName="${font} Bold" FullNameNative="${font} Bold" FontStyleNameNative="Bold"/>
    <Font Self="${fid}Italic" FontFamily="${font}" Name="${font}&#x0009;Italic" PostScriptName="${font.replace(/\s+/g, '')}-Italic" Status="Installed" FontStyleName="Italic" FontType="OpenTypeTT" WritingScript="${writingScript}" FullName="${font} Italic" FullNameNative="${font} Italic" FontStyleNameNative="Italic"/>
  </FontFamily>`);
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Fonts xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
${families.join('\n')}
</idPkg:Fonts>`;
}

function buildStylesXml(
  paragraphStyles: ResolvedParagraphIdmlStyle[],
  characterStyles: ResolvedCharacterIdmlStyle[],
  defaultBodyStyle: ResolvedParagraphIdmlStyle
): string {
  const charStyleNodes: string[] = [
    `    <CharacterStyle Self="CharacterStyle/$ID/[No character style]" Imported="false" Name="$ID/[No character style]"/>`,
  ];

  for (const cs of characterStyles) {
    const attrs: string[] = [
      `Self="${escapeXml(cs.idmlSelf)}"`,
      `Name="${escapeXml(cs.styleName)}"`,
      `Imported="false"`,
    ];
    if (cs.bold) attrs.push(`FontStyle="Bold"`);
    if (cs.underline) {
      attrs.push(`Underline="true"`);
      attrs.push(`UnderlineWeight="0.75"`);
      attrs.push(`UnderlineOffset="2.2"`);
    }
    if (cs.colorHex) {
      attrs.push(`FillColor="${colorSelfForHex(cs.colorHex)}"`);
    }
    if (cs.isLtrInline) {
      attrs.push(`CharacterDirection="LeftToRightDirection"`);
      attrs.push(`AppliedLanguage="$ID/English: USA"`);
    } else {
      attrs.push(`AppliedLanguage="$ID/Arabic"`);
    }

    const appliedFont = cs.isLtrInline ? cs.fontLatin : cs.fontArabic;
    charStyleNodes.push(`    <CharacterStyle ${attrs.join(' ')}>
      <Properties>
        <BasedOn type="string">$ID/[No character style]</BasedOn>
        <AppliedFont type="string">${escapeXml(appliedFont)}</AppliedFont>
      </Properties>
    </CharacterStyle>`);
  }

  const paraStyleNodes: string[] = [
    `    <ParagraphStyle Self="ParagraphStyle/$ID/[No paragraph style]" Name="$ID/[No paragraph style]" Imported="false"/>`,
    `    <ParagraphStyle Self="ParagraphStyle/$ID/NormalParagraphStyle" Name="$ID/NormalParagraphStyle" Imported="false" PointSize="${formatPt(defaultBodyStyle.sizePt)}" FillColor="${colorSelfForHex(defaultBodyStyle.colorHex)}" Composer="$ID/HL Composer" ParagraphDirection="RightToLeftDirection" Justification="RightAlign" AppliedLanguage="$ID/Arabic">
      <Properties>
        <BasedOn type="string">$ID/[No paragraph style]</BasedOn>
        <AppliedFont type="string">${escapeXml(defaultBodyStyle.fontArabic)}</AppliedFont>
        <Leading type="unit">${formatPt(defaultBodyStyle.sizePt * defaultBodyStyle.lineSpacingMultiple)}</Leading>
      </Properties>
    </ParagraphStyle>`,
  ];

  for (const ps of paragraphStyles) {
    const fontStyle =
      ps.bold && ps.italic
        ? 'Bold Italic'
        : ps.bold
          ? 'Bold'
          : ps.italic
            ? 'Italic'
            : 'Regular';
    const leadingPt = ps.sizePt * ps.lineSpacingMultiple;
    const justification = mapAlignmentToIdmlJustification(ps.alignment, true);

    const attrs: string[] = [
      `Self="${escapeXml(ps.idmlSelf)}"`,
      `Name="${escapeXml(ps.styleName)}"`,
      `Imported="false"`,
      `PointSize="${formatPt(ps.sizePt)}"`,
      `FontStyle="${fontStyle}"`,
      `FillColor="${colorSelfForHex(ps.colorHex)}"`,
      `Justification="${justification}"`,
      `SpaceBefore="${formatPt(ps.spaceBeforePt)}"`,
      `SpaceAfter="${formatPt(ps.spaceAfterPt)}"`,
      `Composer="$ID/HL Composer"`,
      `ParagraphDirection="RightToLeftDirection"`,
      `AppliedLanguage="$ID/Arabic"`,
    ];

    if (ps.indentRightPt > 0) {
      attrs.push(`RightIndent="${formatPt(ps.indentRightPt)}"`);
    }
    if (ps.keepNext) {
      attrs.push(`KeepWithNext="1"`);
    }
    if (ps.shadingHex) {
      attrs.push(`ParagraphShadingOn="true"`);
      attrs.push(`ParagraphShadingColor="${colorSelfForHex(ps.shadingHex)}"`);
      attrs.push(`ParagraphShadingTopOffset="3"`);
      attrs.push(`ParagraphShadingBottomOffset="3"`);
      attrs.push(`ParagraphShadingLeftOffset="4"`);
      attrs.push(`ParagraphShadingRightOffset="4"`);
    }
    if (ps.borderBottomHex) {
      attrs.push(`RuleBelow="true"`);
      attrs.push(`RuleBelowColor="${colorSelfForHex(ps.borderBottomHex)}"`);
      attrs.push(`RuleBelowLineWeight="0.75"`);
      attrs.push(`RuleBelowOffset="3"`);
    }

    paraStyleNodes.push(`    <ParagraphStyle ${attrs.join(' ')}>
      <Properties>
        <BasedOn type="string">$ID/NormalParagraphStyle</BasedOn>
        <AppliedFont type="string">${escapeXml(ps.fontArabic)}</AppliedFont>
        <Leading type="unit">${formatPt(leadingPt)}</Leading>
      </Properties>
    </ParagraphStyle>`);
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Styles xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <RootCharacterStyleGroup Self="u79">
${charStyleNodes.join('\n')}
  </RootCharacterStyleGroup>
  <RootParagraphStyleGroup Self="u7a">
${paraStyleNodes.join('\n')}
  </RootParagraphStyleGroup>
  <RootObjectStyleGroup Self="u7c">
    <ObjectStyle Self="ObjectStyle/$ID/[None]" Name="$ID/[None]"/>
    <ObjectStyle Self="ObjectStyle/$ID/[Normal Text Frame]" Name="$ID/[Normal Text Frame]" AppliedParagraphStyle="ParagraphStyle/$ID/NormalParagraphStyle"/>
  </RootObjectStyleGroup>
  <RootTableStyleGroup Self="u7d">
    <TableStyle Self="TableStyle/$ID/[No table style]" Name="$ID/[No table style]"/>
    <TableStyle Self="TableStyle/$ID/[Basic Table]" Name="$ID/[Basic Table]" TopBorderStrokeWeight="0.5" BottomBorderStrokeWeight="0.5" LeftBorderStrokeWeight="0.5" RightBorderStrokeWeight="0.5" TopBorderStrokeColor="Color/Black" BottomBorderStrokeColor="Color/Black" LeftBorderStrokeColor="Color/Black" RightBorderStrokeColor="Color/Black"/>
  </RootTableStyleGroup>
  <RootCellStyleGroup Self="u7e">
    <CellStyle Self="CellStyle/$ID/[None]" Name="$ID/[None]" TopInset="4" BottomInset="4" LeftInset="5" RightInset="5"/>
  </RootCellStyleGroup>
</idPkg:Styles>`;
}

function buildPreferencesXml(pageFormat: PageFormatId): string {
  const geom = getPageGeometryPt(pageFormat);
  const w = formatPt(geom.width);
  const h = formatPt(geom.height);
  const m = formatPt(geom.margin);

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Preferences xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <DocumentPreference PageHeight="${h}" PageWidth="${w}" PagesPerDocument="1" FacingPages="false" DocumentBleedTopOffset="0" DocumentBleedBottomOffset="0" DocumentBleedInsideOrLeftOffset="0" DocumentBleedOutsideOrRightOffset="0" PageBinding="RightToLeft" ColumnDirection="Horizontal" AllowPageShuffle="true" PreserveLayoutWhenShuffling="true"/>
  <MarginPreference ColumnCount="1" ColumnGutter="12" Top="${m}" Bottom="${m}" Left="${m}" Right="${m}" ColumnDirection="Horizontal"/>
  <TextPreference SmartTextReflow="true" LimitToMasterTextFrames="false" AddPages="EndOfStory" DeleteEmptyPages="false" TypographersQuotes="true"/>
  <StoryPreference OpticalMarginAlignment="false" OpticalMarginSize="12" FrameType="TextFrameType" StoryOrientation="Horizontal" StoryDirection="RightToLeftDirection"/>
  <ViewPreference HorizontalMeasurementUnits="Points" VerticalMeasurementUnits="Points" RulerOrigin="PageOrigin"/>
</idPkg:Preferences>`;
}

function buildMasterSpreadXml(pageFormat: PageFormatId): string {
  const geom = getPageGeometryPt(pageFormat);
  const w = formatPt(geom.width);
  const h = formatPt(geom.height);
  const m = formatPt(geom.margin);

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:MasterSpread xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <MasterSpread Self="u101" ItemTransform="1 0 0 1 0 0" Name="A-Master" NamePrefix="A" BaseName="Master" ShowMasterItems="true" PageCount="1" PrimaryTextFrame="n">
    <Page Self="u104" GeometricBounds="0 0 ${h} ${w}" ItemTransform="1 0 0 1 0 0" Name="A" AppliedTrapPreset="TrapPreset/$ID/kDefaultTrapStyleName" OverrideList="" AppliedMaster="n" MasterPageTransform="1 0 0 1 0 0" TabOrder="">
      <MarginPreference ColumnCount="1" ColumnGutter="12" Top="${m}" Bottom="${m}" Left="${m}" Right="${m}" ColumnDirection="Horizontal"/>
    </Page>
  </MasterSpread>
</idPkg:MasterSpread>`;
}

function buildSpreadXml(pageFormat: PageFormatId): string {
  const geom = getPageGeometryPt(pageFormat);
  const w = formatPt(geom.width);
  const h = formatPt(geom.height);
  const m = formatPt(geom.margin);
  const frameLeft = formatPt(geom.margin);
  const frameTop = formatPt(geom.margin);
  const frameRight = formatPt(geom.width - geom.margin);
  const frameBottom = formatPt(geom.height - geom.margin);

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Spread xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <Spread Self="u100" FlattenerOverride="Default" SpreadHidden="false" AllowPageShuffle="true" ItemTransform="1 0 0 1 0 0" ShowMasterItems="true" PageCount="1" BindingLocation="0">
    <Page Self="u105" GeometricBounds="0 0 ${h} ${w}" ItemTransform="1 0 0 1 0 0" Name="1" AppliedTrapPreset="TrapPreset/$ID/kDefaultTrapStyleName" OverrideList="" AppliedMaster="u101" MasterPageTransform="1 0 0 1 0 0" TabOrder="">
      <MarginPreference ColumnCount="1" ColumnGutter="12" Top="${m}" Bottom="${m}" Left="${m}" Right="${m}" ColumnDirection="Horizontal"/>
    </Page>
    <TextFrame Self="u201" ParentStory="u200" PreviousTextFrame="n" NextTextFrame="n" ContentType="TextType" ParentInterfaceChangeCount="" TargetInterfaceChangeCount="" LastUpdatedInterfaceChangeCount="" OverriddenPageItemProps="" HorizontalLayoutConstraints="FlexibleDimension FixedDimension FlexibleDimension" VerticalLayoutConstraints="FlexibleDimension FixedDimension FlexibleDimension" FillColor="Swatch/None" StrokeColor="Swatch/None" ItemLayer="u102" Locked="false" Visible="true" ItemTransform="1 0 0 1 0 0" AppliedObjectStyle="ObjectStyle/$ID/[Normal Text Frame]">
      <Properties>
        <PathGeometry>
          <GeometryPathType PathOpen="false">
            <PathPointArray>
              <PathPointType Anchor="${frameLeft} ${frameTop}" LeftDirection="${frameLeft} ${frameTop}" RightDirection="${frameLeft} ${frameTop}"/>
              <PathPointType Anchor="${frameLeft} ${frameBottom}" LeftDirection="${frameLeft} ${frameBottom}" RightDirection="${frameLeft} ${frameBottom}"/>
              <PathPointType Anchor="${frameRight} ${frameBottom}" LeftDirection="${frameRight} ${frameBottom}" RightDirection="${frameRight} ${frameBottom}"/>
              <PathPointType Anchor="${frameRight} ${frameTop}" LeftDirection="${frameRight} ${frameTop}" RightDirection="${frameRight} ${frameTop}"/>
            </PathPointArray>
          </GeometryPathType>
        </PathGeometry>
      </Properties>
      <TextFramePreference TextColumnCount="1" TextColumnGutter="12" FirstBaselineOffset="AscentOffset" MinimumFirstBaselineOffset="0" VerticalJustification="TopAlign"/>
    </TextFrame>
  </Spread>
</idPkg:Spread>`;
}

function buildTagsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Tags xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <XMLTag Self="XMLTag/Root" Name="Root">
    <Properties>
      <TagColor type="enumeration">LightBlue</TagColor>
    </Properties>
  </XMLTag>
</idPkg:Tags>`;
}

function buildBackingStoryXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:BackingStory xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <XmlStory Self="u1f0" AppliedTOCStyle="n" UserText="true" IsEndnoteStory="false" TrackChanges="false" StoryTitle="$ID/" AppliedNamedGrid="n">
    <StoryPreference OpticalMarginAlignment="false" OpticalMarginSize="12" FrameType="TextFrameType" StoryOrientation="Horizontal" StoryDirection="RightToLeftDirection"/>
    <ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle/$ID/NormalParagraphStyle">
      <CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]"/>
    </ParagraphStyleRange>
  </XmlStory>
</idPkg:BackingStory>`;
}

function encodeContentText(raw: string): string {
  // Preserve U+2028 (soft return) and tab as explicit XML entities for InDesign Story XML
  return escapeXml(raw)
    .replace(/\u2028/g, '&#x2028;')
    .replace(/\t/g, '&#x0009;');
}

function buildStoryXml(
  bodyNodes: BodyNode[],
  pStyleByWordId: Map<string, ResolvedParagraphIdmlStyle>,
  cStyleByWordId: Map<string, ResolvedCharacterIdmlStyle>,
  defaultBodyStyle: ResolvedParagraphIdmlStyle,
  underlineCharStyle: ResolvedCharacterIdmlStyle,
  pageFormat: PageFormatId,
  storyTitle: string
): {
  xml: string;
  paragraphsExported: number;
  characterRunsExported: number;
  underlineRunsExported: number;
  quranParagraphsExported: number;
  tablesExported: number;
  tableCellsExported: number;
  rtlDirection: boolean;
} {
  let paragraphsExported = 0;
  let characterRunsExported = 0;
  let underlineRunsExported = 0;
  let quranParagraphsExported = 0;
  let tablesExported = 0;
  let tableCellsExported = 0;
  let rtlParagraphs = 0;

  const resolveParagraphSelf = (pStyleId: string | null): string => {
    if (pStyleId) {
      const exact = pStyleByWordId.get(pStyleId) || pStyleByWordId.get(pStyleId.toLowerCase());
      if (exact) return exact.idmlSelf;
    }
    return defaultBodyStyle.idmlSelf;
  };

  const renderParagraphRange = (p: ParsedParagraph, emitTrailingBr: boolean): string => {
    paragraphsExported++;
    if (p.isRtl) rtlParagraphs++;
    if (/﴿[^﴾]+﴾/.test(p.plainText)) quranParagraphsExported++;

    const appliedPStyle = resolveParagraphSelf(p.pStyleId);
    const charRanges: string[] = [];

    for (const run of p.runs) {
      let appliedCStyle = 'CharacterStyle/$ID/[No character style]';
      let extraAttrs = '';

      if (run.rStyleId) {
        const matched =
          cStyleByWordId.get(run.rStyleId) || cStyleByWordId.get(run.rStyleId.toLowerCase());
        if (matched) {
          appliedCStyle = matched.idmlSelf;
          characterRunsExported++;
          if (matched.underline || run.hasUnderline) {
            underlineRunsExported++;
          }
        }
      } else if (run.hasUnderline) {
        appliedCStyle = underlineCharStyle.idmlSelf;
        characterRunsExported++;
        underlineRunsExported++;
      } else {
        // Preserve inline italic or bold override only if no named character style was attached
        if (run.hasBold && run.hasItalic) extraAttrs = ' FontStyle="Bold Italic"';
        else if (run.hasItalic) extraAttrs = ' FontStyle="Italic"';
      }

      const content = encodeContentText(run.text);
      if (content.length > 0) {
        charRanges.push(
          `      <CharacterStyleRange AppliedCharacterStyle="${escapeXml(appliedCStyle)}"${extraAttrs}><Content>${content}</Content></CharacterStyleRange>`
        );
      }
    }

    if (charRanges.length === 0) {
      charRanges.push(
        `      <CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]"><Content></Content></CharacterStyleRange>`
      );
    }

    if (emitTrailingBr) {
      charRanges.push(
        `      <CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]"><Br/></CharacterStyleRange>`
      );
    }

    return `    <ParagraphStyleRange AppliedParagraphStyle="${escapeXml(appliedPStyle)}">\n${charRanges.join('\n')}\n    </ParagraphStyleRange>`;
  };

  const geom = getPageGeometryPt(pageFormat);
  const contentWidthPt = Math.max(180, geom.width - geom.margin * 2);

  const renderTableBlock = (tbl: ParsedTable, tableIdx: number, emitTrailingBr: boolean): string => {
    tablesExported++;
    const colCount = Math.max(1, ...tbl.rows.map((r) => r.cells.length));
    const headerRows = tbl.rows.filter((r) => r.isHeader).length;
    const bodyRows = Math.max(0, tbl.rows.length - headerRows);
    const colWidthPt = formatPt(contentWidthPt / colCount);
    const tSelf = `u300_${tableIdx}`;

    const rowDefs: string[] = [];
    for (let r = 0; r < tbl.rows.length; r++) {
      rowDefs.push(`        <Row Self="${tSelf}Row${r}" Name="${r}" SingleRowHeight="24" AutoGrow="true"/>`);
    }

    const colDefs: string[] = [];
    for (let c = 0; c < colCount; c++) {
      colDefs.push(`        <Column Self="${tSelf}Col${c}" Name="${c}" SingleColumnWidth="${colWidthPt}"/>`);
    }

    const cellDefs: string[] = [];
    for (let r = 0; r < tbl.rows.length; r++) {
      const row = tbl.rows[r];
      for (let c = 0; c < colCount; c++) {
        tableCellsExported++;
        const cell = row.cells[c];
        const cellParas = cell && cell.paragraphs.length > 0 ? cell.paragraphs : [];
        const renderedParas =
          cellParas.length > 0
            ? cellParas
                .map((cp, idx) => renderParagraphRange(cp, idx < cellParas.length - 1))
                .join('\n')
            : `    <ParagraphStyleRange AppliedParagraphStyle="${escapeXml(
                row.isHeader
                  ? pStyleByWordId.get('PS_TableHeader')?.idmlSelf || defaultBodyStyle.idmlSelf
                  : pStyleByWordId.get('PS_TableBody')?.idmlSelf || defaultBodyStyle.idmlSelf
              )}"><CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]"><Content></Content></CharacterStyleRange></ParagraphStyleRange>`;

        cellDefs.push(
          `        <Cell Self="${tSelf}Cell_${c}_${r}" Name="${c}:${r}" RowSpan="1" ColumnSpan="1" AppliedCellStyle="CellStyle/$ID/[None]" TopInset="4" BottomInset="4" LeftInset="5" RightInset="5">\n${renderedParas}\n        </Cell>`
        );
      }
    }

    const trailing = emitTrailingBr ? '<Br/>' : '';
    return `    <ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle/$ID/NormalParagraphStyle">
      <CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]">
        <Table Self="${tSelf}" HeaderRowCount="${headerRows}" BodyRowCount="${bodyRows}" FooterRowCount="0" ColumnCount="${colCount}" AppliedTableStyle="TableStyle/$ID/[Basic Table]" TableDirection="RightToLeftDirection">
${rowDefs.join('\n')}
${colDefs.join('\n')}
${cellDefs.join('\n')}
        </Table>${trailing}
      </CharacterStyleRange>
    </ParagraphStyleRange>`;
  };

  const fragments: string[] = [];
  let tableCounter = 0;
  for (let i = 0; i < bodyNodes.length; i++) {
    const node = bodyNodes[i];
    const isLast = i === bodyNodes.length - 1;
    if (node.kind === 'paragraph') {
      fragments.push(renderParagraphRange(node, !isLast));
    } else {
      fragments.push(renderTableBlock(node, ++tableCounter, !isLast));
    }
  }

  if (fragments.length === 0) {
    fragments.push(
      `    <ParagraphStyleRange AppliedParagraphStyle="${escapeXml(defaultBodyStyle.idmlSelf)}">
      <CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]"><Content></Content></CharacterStyleRange>
    </ParagraphStyleRange>`
    );
  }

  const rtlDirection = paragraphsExported === 0 ? true : rtlParagraphs >= paragraphsExported * 0.3;
  const storyDir = rtlDirection ? 'RightToLeftDirection' : 'LeftToRightDirection';

  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Story xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <Story Self="u200" AppliedTOCStyle="n" UserText="true" IsEndnoteStory="false" TrackChanges="false" StoryTitle="${escapeXml(storyTitle || 'MainStory')}" AppliedNamedGrid="n">
    <StoryPreference OpticalMarginAlignment="false" OpticalMarginSize="12" FrameType="TextFrameType" StoryOrientation="Horizontal" StoryDirection="${storyDir}"/>
    <InCopyExportOption IncludeGraphicProxies="true" IncludeAllResources="false"/>
${fragments.join('\n')}
  </Story>
</idPkg:Story>`;

  return {
    xml,
    paragraphsExported,
    characterRunsExported,
    underlineRunsExported,
    quranParagraphsExported,
    tablesExported,
    tableCellsExported,
    rtlDirection,
  };
}

// ============================================================================
// Public Entry Points
// ============================================================================

/**
 * Fast path: Builds a complete `.idml` package directly from an already-styled DOCX buffer
 * and its styling options (ideal when bundling Delivery ZIPs without re-styling DOCX twice).
 */
export async function buildIdmlFromStyledDocx(
  styledDocxBuffer: Uint8Array,
  options: ApplyDesignerStylesOptions & { documentName?: string } = {}
): Promise<{ idmlBuffer: Uint8Array; idmlStats: IdmlPackageStats }> {
  const docxZip = await JSZip.loadAsync(styledDocxBuffer);
  const docFile = docxZip.file('word/document.xml');
  if (!docFile) {
    throw new Error('ملف Word غير صالح: تعذر العثور على word/document.xml لتصدير IDML.');
  }
  const documentXml = await docFile.async('string');

  const resolved = await resolveIdmlStyles(options);
  const bodyNodes = parseDocumentBodyNodes(documentXml);

  // Collect all unique hex colors and font families referenced by the active styles
  const colorSet = new Set<string>();
  const fontSet = new Set<string>();

  for (const ps of resolved.paragraphStyles) {
    colorSet.add(ps.colorHex);
    if (ps.shadingHex) colorSet.add(ps.shadingHex);
    if (ps.borderBottomHex) colorSet.add(ps.borderBottomHex);
    fontSet.add(ps.fontArabic);
    fontSet.add(ps.fontLatin);
  }
  for (const cs of resolved.characterStyles) {
    if (cs.colorHex) colorSet.add(cs.colorHex);
    fontSet.add(cs.fontArabic);
    fontSet.add(cs.fontLatin);
  }

  const docName = (options.documentName || 'Styled_Arabic_Document').trim();
  const storyResult = buildStoryXml(
    bodyNodes,
    resolved.pStyleByWordId,
    resolved.cStyleByWordId,
    resolved.defaultBodyStyle,
    resolved.underlineCharStyle,
    resolved.pageFormat,
    docName
  );

  // Assemble the IDML ZIP archive with uncompressed `mimetype` strictly as the FIRST entry
  const idmlZip = new JSZip();
  idmlZip.file('mimetype', IDML_MIMETYPE, { compression: 'STORE' });
  idmlZip.file('META-INF/container.xml', buildContainerXml(), { compression: 'DEFLATE' });
  idmlZip.file('designmap.xml', buildDesignMapXml(docName), { compression: 'DEFLATE' });
  idmlZip.file('Resources/Graphic.xml', buildGraphicXml(colorSet), { compression: 'DEFLATE' });
  idmlZip.file('Resources/Fonts.xml', buildFontsXml(fontSet), { compression: 'DEFLATE' });
  idmlZip.file(
    'Resources/Styles.xml',
    buildStylesXml(
      resolved.paragraphStyles,
      resolved.characterStyles,
      resolved.defaultBodyStyle
    ),
    { compression: 'DEFLATE' }
  );
  idmlZip.file('Resources/Preferences.xml', buildPreferencesXml(resolved.pageFormat), {
    compression: 'DEFLATE',
  });
  idmlZip.file('MasterSpreads/MasterSpread_u101.xml', buildMasterSpreadXml(resolved.pageFormat), {
    compression: 'DEFLATE',
  });
  idmlZip.file('Spreads/Spread_u100.xml', buildSpreadXml(resolved.pageFormat), {
    compression: 'DEFLATE',
  });
  idmlZip.file('XML/Tags.xml', buildTagsXml(), { compression: 'DEFLATE' });
  idmlZip.file('XML/BackingStory.xml', buildBackingStoryXml(), { compression: 'DEFLATE' });
  idmlZip.file('Stories/Story_u200.xml', storyResult.xml, { compression: 'DEFLATE' });

  const idmlBuffer = await idmlZip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const geom = getPageGeometryPt(resolved.pageFormat);
  const idmlStats: IdmlPackageStats = {
    pageFormat: resolved.pageFormat,
    pageWidthPt: geom.width,
    pageHeightPt: geom.height,
    paragraphStylesDefined: resolved.paragraphStyles.length,
    characterStylesDefined: resolved.characterStyles.length,
    colorSwatchesDefined: colorSet.size + 4,
    fontFamiliesDefined: fontSet.size,
    paragraphsExported: storyResult.paragraphsExported,
    characterRunsExported: storyResult.characterRunsExported,
    underlineRunsExported: storyResult.underlineRunsExported,
    quranParagraphsExported: storyResult.quranParagraphsExported,
    tablesExported: storyResult.tablesExported,
    tableCellsExported: storyResult.tableCellsExported,
    rtlDirection: storyResult.rtlDirection,
  };

  return { idmlBuffer, idmlStats };
}

/**
 * Full pipeline: Applies configured Word/InDesign semantic styles to a raw `.docx` buffer
 * and exports a 1:1 matching Adobe InDesign `.idml` package.
 */
export async function exportDocxToInDesignIdml(
  docxBuffer: Uint8Array,
  options: ApplyDesignerStylesOptions & { documentName?: string } = {}
): Promise<ExportInDesignIdmlResult> {
  const styled = await applyDesignerStylesToDocx(docxBuffer, options);
  const { idmlBuffer, idmlStats } = await buildIdmlFromStyledDocx(styled.buffer, options);

  return {
    idmlBuffer,
    styledDocxBuffer: styled.buffer,
    stats: styled.stats,
    idmlStats,
    manifest: styled.manifest,
    mappingGuideText: styled.mappingGuideText,
  };
}
