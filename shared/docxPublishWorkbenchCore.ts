/**
 * Unified Publishing Workbench Core (Cross-Runtime: Browser, Server, MCP, CLI)
 *
 * Composes Numbering Rules, Designer Styles, Pre-Publish QA, and Adobe InDesign IDML
 * into deterministic end-to-end publishing workflows:
 *  1. Visual Before/After Paragraph Diff
 *  2. 1-Click Pre-Publish Auto-Fix Pipeline (Numbering Hygiene + Named Styles + RTL + Re-Audit)
 *  3. Live Adobe InDesign IDML (.idml) Package & Style Inspector
 *  4. Batch Multi-File Word (.docx) + InDesign (.idml) Export Archive
 */

import JSZip from 'jszip';
import {
  analyzeDocxForStyling,
  applyDesignerStylesToDocx,
  auditDocxPrePublish,
  generateInDesignMappingGuideText,
  type ApplyDesignerStylesOptions,
  type ApplyDesignerStylesResult,
  type DocumentStyleAnalysisReport,
  type PageFormatId,
  type ParagraphStyleRole,
  type PrePublishAuditReport,
} from './docxStylingCore';
import {
  applyCustomNumberingBlueprintToDocx,
  createPresetBlueprint,
} from './docxNumberingRulesCore';
import {
  buildIdmlFromStyledDocx,
  exportDocxToInDesignIdml,
  IDML_MIMETYPE,
  type IdmlPackageStats,
} from './indesignIdmlCore';
import { loadSafeZip, readSafeZipEntryText } from './safeZipCore';

// ============================================================================
// 1. Visual Before / After Diff Types & Builder
// ============================================================================

export type DiffChangeKind = 'unchanged' | 'style_changed' | 'text_changed' | 'both_changed';

export interface ParagraphDiffEntry {
  index: number;
  kind: DiffChangeKind;
  beforeText: string;
  afterText: string;
  beforeStyleId: string | null;
  afterStyleId: string | null;
  beforeRole?: ParagraphStyleRole;
  afterRole?: ParagraphStyleRole;
  hasQuran: boolean;
  hasUnderline: boolean;
}

export interface DocumentBeforeAfterDiff {
  totalCompared: number;
  changedCount: number;
  textChangedCount: number;
  styleChangedCount: number;
  unchangedCount: number;
  truncated: boolean;
  entries: ParagraphDiffEntry[];
}

export function buildParagraphDiffFromAnalyses(
  before: DocumentStyleAnalysisReport,
  after: DocumentStyleAnalysisReport,
  maxEntries: number = 120
): DocumentBeforeAfterDiff {
  const totalCompared = Math.max(before.blocks.length, after.blocks.length);
  let changedCount = 0;
  let textChangedCount = 0;
  let styleChangedCount = 0;
  let unchangedCount = 0;

  const changedEntries: ParagraphDiffEntry[] = [];
  const sampleUnchanged: ParagraphDiffEntry[] = [];

  for (let i = 0; i < totalCompared; i++) {
    const b = before.blocks[i];
    const a = after.blocks[i];
    const beforeText = (b?.text || '').trim();
    const afterText = (a?.text || '').trim();
    const beforeStyleId = b?.existingStyleId || null;
    const afterStyleId = a?.existingStyleId || null;

    const textChanged = beforeText !== afterText;
    const styleChanged = (beforeStyleId || '') !== (afterStyleId || '');

    let kind: DiffChangeKind = 'unchanged';
    if (textChanged && styleChanged) {
      kind = 'both_changed';
      changedCount++;
      textChangedCount++;
      styleChangedCount++;
    } else if (textChanged) {
      kind = 'text_changed';
      changedCount++;
      textChangedCount++;
    } else if (styleChanged) {
      kind = 'style_changed';
      changedCount++;
      styleChangedCount++;
    } else {
      unchangedCount++;
    }

    const entry: ParagraphDiffEntry = {
      index: i,
      kind,
      beforeText: beforeText.slice(0, 320),
      afterText: afterText.slice(0, 320),
      beforeStyleId,
      afterStyleId,
      beforeRole: b?.detectedRole,
      afterRole: a?.detectedRole,
      hasQuran: Boolean(a?.hasQuran || b?.hasQuran),
      hasUnderline: Boolean(a?.hasUnderline || b?.hasUnderline),
    };

    if (kind !== 'unchanged') {
      if (changedEntries.length < maxEntries) {
        changedEntries.push(entry);
      }
    } else if (sampleUnchanged.length < 20) {
      sampleUnchanged.push(entry);
    }
  }

  const remaining = Math.max(0, maxEntries - changedEntries.length);
  const combined = [...changedEntries, ...sampleUnchanged.slice(0, remaining)].sort(
    (x, y) => x.index - y.index
  );

  return {
    totalCompared,
    changedCount,
    textChangedCount,
    styleChangedCount,
    unchangedCount,
    truncated: changedCount > maxEntries,
    entries: combined,
  };
}

// ============================================================================
// 2. 1-Click Pre-Publish Auto-Fix Pipeline
// ============================================================================

export interface AutoFixActionSummary {
  id: string;
  labelArabic: string;
  count: number;
}

export interface AutoFixDocxResult {
  fixedDocxBuffer: Uint8Array;
  beforeAudit: PrePublishAuditReport;
  afterAudit: PrePublishAuditReport;
  beforeAnalysis: DocumentStyleAnalysisReport;
  afterAnalysis: DocumentStyleAnalysisReport;
  styleResult: ApplyDesignerStylesResult;
  diff: DocumentBeforeAfterDiff;
  actionsTaken: AutoFixActionSummary[];
  readinessDelta: number;
}

export async function autoFixDocxPrePublish(
  docxBuffer: Uint8Array,
  options: ApplyDesignerStylesOptions & { fixNumbering?: boolean } = {}
): Promise<AutoFixDocxResult> {
  // Validate archive safety up front
  await loadSafeZip(docxBuffer);

  const [beforeAudit, beforeAnalysis] = await Promise.all([
    auditDocxPrePublish(docxBuffer),
    analyzeDocxForStyling(docxBuffer),
  ]);

  const actionsTaken: AutoFixActionSummary[] = [];
  let workingBuffer: Uint8Array = docxBuffer;

  // Step A: Deterministic Numbering Hygiene (only when double numbering / broken sequences exist or explicitly enabled)
  const doubleNumberCheck = beforeAudit.checks.find((c) => c.id === 'double_numbering');
  const shouldFixNumbering =
    options.fixNumbering === true ||
    (options.fixNumbering !== false &&
      Boolean(doubleNumberCheck && doubleNumberCheck.status !== 'pass'));

  if (shouldFixNumbering) {
    try {
      const cleanBp = createPresetBlueprint('fix_anomalies_only');
      cleanBp.hygiene.fixDoublePrefixes = true;
      cleanBp.hygiene.removeFloatingOrphanQuestions = true;
      cleanBp.hygiene.repairBrokenChoiceSequences = true;
      cleanBp.hygiene.stripWordAutoLists = false;
      const numResult = await applyCustomNumberingBlueprintToDocx(workingBuffer, cleanBp);
      if (numResult && numResult.buffer && numResult.buffer.byteLength > 0) {
        workingBuffer = numResult.buffer;
        const fixedNumCount = numResult.changes?.length || 0;
        if (fixedNumCount > 0) {
          actionsTaken.push({
            id: 'numbering_hygiene',
            labelArabic: 'إصلاح الترقيم المزدوج والشواذ الرقمية',
            count: fixedNumCount,
          });
        }
      }
    } catch {
      // Non-fatal: continue with style normalization and RTL enforcement
    }
  }

  // Step B: Inject named Word/InDesign styles, strip conflicting direct overrides, enforce RTL/BiDi & preserve underlines
  const styleResult = await applyDesignerStylesToDocx(workingBuffer, {
    ...options,
    cleanDirectFormatting: options.cleanDirectFormatting !== false,
  });
  workingBuffer = styleResult.buffer;

  if (styleResult.stats.styledParagraphs > 0) {
    actionsTaken.push({
      id: 'named_styles_injected',
      labelArabic: 'تطبيق ستايلات Word و InDesign المعتمدة',
      count: styleResult.stats.styledParagraphs,
    });
  }
  if (styleResult.stats.directOverridesCleaned > 0) {
    actionsTaken.push({
      id: 'direct_overrides_cleaned',
      labelArabic: 'تنظيف التنسيقات اليدوية المتعارضة',
      count: styleResult.stats.directOverridesCleaned,
    });
  }
  if (styleResult.stats.characterRunsTagged > 0) {
    actionsTaken.push({
      id: 'character_styles_tagged',
      labelArabic: 'وسم ستايلات الحروف (العربية / الإنجليزية / التسطير)',
      count: styleResult.stats.characterRunsTagged,
    });
  }
  if (styleResult.stats.underlineRunsPreserved > 0) {
    actionsTaken.push({
      id: 'underlines_preserved',
      labelArabic: 'حماية خطوط الإعراب السفلية',
      count: styleResult.stats.underlineRunsPreserved,
    });
  }

  // Step C: Re-audit & build exact Before/After diff
  const [afterAudit, afterAnalysis] = await Promise.all([
    auditDocxPrePublish(workingBuffer),
    analyzeDocxForStyling(workingBuffer),
  ]);

  const diff = buildParagraphDiffFromAnalyses(beforeAnalysis, afterAnalysis);

  return {
    fixedDocxBuffer: workingBuffer,
    beforeAudit,
    afterAudit,
    beforeAnalysis,
    afterAnalysis,
    styleResult,
    diff,
    actionsTaken,
    readinessDelta: afterAudit.readinessPercent - beforeAudit.readinessPercent,
  };
}

// ============================================================================
// 3. Live Adobe InDesign IDML (.idml) Package Inspector
// ============================================================================

export interface IdmlInspectedParagraphStyle {
  name: string;
  self: string;
  fontFamily: string;
  fontStyle: string;
  pointSize: number;
  leadingPt: number | null;
  alignment: string;
  direction: string;
  fillColorHex: string | null;
  shadingHex: string | null;
  usageCount: number;
}

export interface IdmlInspectedCharacterStyle {
  name: string;
  self: string;
  fontFamily: string;
  underline: boolean;
  bold: boolean;
  direction: string;
  fillColorHex: string | null;
  usageCount: number;
}

export interface IdmlInspectedColorSwatch {
  name: string;
  space: string;
  rgbValue: string;
  hex: string | null;
}

export interface IdmlXmlIntegrityCheck {
  id: string;
  labelArabic: string;
  passed: boolean;
  detailArabic: string;
}

export interface IdmlPackageInspectionReport {
  valid: boolean;
  documentName: string;
  mimetypeValid: boolean;
  pageFormat: PageFormatId | 'custom';
  pageWidthPt: number;
  pageHeightPt: number;
  pageWidthMm: number;
  pageHeightMm: number;
  marginPt: number;
  pageBinding: string;
  storyDirection: string;
  composerVerified: boolean;
  paragraphStyles: IdmlInspectedParagraphStyle[];
  characterStyles: IdmlInspectedCharacterStyle[];
  colorSwatches: IdmlInspectedColorSwatch[];
  fontFamilies: string[];
  storyStats: {
    paragraphsCount: number;
    characterRangesCount: number;
    underlineRangesCount: number;
    quranParagraphsCount: number;
    tablesCount: number;
    tableCellsCount: number;
  };
  integrityChecks: IdmlXmlIntegrityCheck[];
  packageEntriesCount: number;
  packageSizeBytes: number;
}

function decodeAttr(val: string): string {
  return val
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function getAttr(tag: string, name: string): string | null {
  const re = new RegExp(`\\b${name}="([^"]*)"`);
  const m = tag.match(re);
  return m ? decodeAttr(m[1]) : null;
}

function rgbTripletToHex(rgb: string | null): string | null {
  if (!rgb) return null;
  const parts = rgb.trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return (
    '#' +
    parts
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function swatchSelfToHex(
  swatchRef: string | null,
  swatchMap: Map<string, string | null>
): string | null {
  if (!swatchRef) return null;
  if (swatchMap.has(swatchRef)) return swatchMap.get(swatchRef) || null;
  const hexMatch = swatchRef.match(/Hex_([0-9A-Fa-f]{6})$/);
  if (hexMatch) return `#${hexMatch[1].toUpperCase()}`;
  if (swatchRef === 'Color/Black') return '#000000';
  if (swatchRef === 'Color/Paper') return '#FFFFFF';
  return null;
}

export async function inspectIdmlPackage(
  idmlBuffer: Uint8Array
): Promise<IdmlPackageInspectionReport> {
  const zip = await loadSafeZip(idmlBuffer);
  const entryNames = Object.keys(zip.files).filter((n) => !zip.files[n].dir);

  const [
    mimetypeRaw,
    containerXml,
    designMapXml,
    graphicXml,
    fontsXml,
    stylesXml,
    preferencesXml,
    storyXml,
  ] = await Promise.all([
    readSafeZipEntryText(zip, 'mimetype'),
    readSafeZipEntryText(zip, 'META-INF/container.xml'),
    readSafeZipEntryText(zip, 'designmap.xml'),
    readSafeZipEntryText(zip, 'Resources/Graphic.xml'),
    readSafeZipEntryText(zip, 'Resources/Fonts.xml'),
    readSafeZipEntryText(zip, 'Resources/Styles.xml'),
    readSafeZipEntryText(zip, 'Resources/Preferences.xml'),
    readSafeZipEntryText(zip, 'Stories/Story_u200.xml'),
  ]);

  const mimetypeValid = Boolean(mimetypeRaw && mimetypeRaw.trim() === IDML_MIMETYPE);
  const documentName = designMapXml ? getAttr(designMapXml, 'Name') || 'document' : 'document';

  // Preferences & Page Geometry
  let pageWidthPt = 595.276;
  let pageHeightPt = 841.89;
  let marginPt = 56.693;
  let pageBinding = 'RightToLeft';
  let storyDirection = 'RightToLeftDirection';

  if (preferencesXml) {
    const docPref = preferencesXml.match(/<DocumentPreference\b[^>]*\/>/)?.[0] || '';
    const marginPref = preferencesXml.match(/<MarginPreference\b[^>]*\/>/)?.[0] || '';
    const storyPref = preferencesXml.match(/<StoryPreference\b[^>]*\/>/)?.[0] || '';
    pageWidthPt = Number(getAttr(docPref, 'PageWidth') || pageWidthPt);
    pageHeightPt = Number(getAttr(docPref, 'PageHeight') || pageHeightPt);
    marginPt = Number(getAttr(marginPref, 'Top') || marginPt);
    pageBinding = getAttr(docPref, 'PageBinding') || pageBinding;
    storyDirection = getAttr(storyPref, 'StoryDirection') || storyDirection;
  }

  const pageWidthMm = Math.round((pageWidthPt * 25.4) / 72);
  const pageHeightMm = Math.round((pageHeightPt * 25.4) / 72);
  const pageFormat: PageFormatId | 'custom' =
    Math.abs(pageWidthMm - 210) <= 3 && Math.abs(pageHeightMm - 297) <= 3
      ? 'A4'
      : Math.abs(pageWidthMm - 176) <= 3 && Math.abs(pageHeightMm - 250) <= 3
      ? 'B5'
      : 'custom';

  // Color swatches
  const colorSwatches: IdmlInspectedColorSwatch[] = [];
  const swatchHexMap = new Map<string, string | null>();
  if (graphicXml) {
    const colorRe = /<Color\b[^>]*\/>/g;
    let m: RegExpExecArray | null;
    while ((m = colorRe.exec(graphicXml)) !== null) {
      const tag = m[0];
      const self = getAttr(tag, 'Self') || '';
      const name = getAttr(tag, 'Name') || self;
      const space = getAttr(tag, 'Space') || 'RGB';
      const rgbValue = getAttr(tag, 'ColorValue') || '';
      const hex = space.toUpperCase() === 'RGB' ? rgbTripletToHex(rgbValue) : null;
      swatchHexMap.set(self, hex);
      colorSwatches.push({ name, space, rgbValue, hex });
    }
  }

  // Font families
  const fontFamilies: string[] = [];
  if (fontsXml) {
    const fontRe = /<FontFamily\b[^>]*>/g;
    let m: RegExpExecArray | null;
    while ((m = fontRe.exec(fontsXml)) !== null) {
      const name = getAttr(m[0], 'Name');
      if (name && !fontFamilies.includes(name)) {
        fontFamilies.push(name);
      }
    }
  }

  // Story usage counts
  const pStyleUsage = new Map<string, number>();
  const cStyleUsage = new Map<string, number>();
  let paragraphsCount = 0;
  let characterRangesCount = 0;
  let underlineRangesCount = 0;
  let quranParagraphsCount = 0;
  let tablesCount = 0;
  let tableCellsCount = 0;

  if (storyXml) {
    const pRangeRe = /<ParagraphStyleRange\b[^>]*AppliedParagraphStyle="([^"]+)"[^>]*>([\s\S]*?)<\/ParagraphStyleRange>/g;
    let pm: RegExpExecArray | null;
    while ((pm = pRangeRe.exec(storyXml)) !== null) {
      const pSelf = decodeAttr(pm[1]);
      paragraphsCount++;
      pStyleUsage.set(pSelf, (pStyleUsage.get(pSelf) || 0) + 1);
      if (/﴿[^﴾]+﴾/.test(pm[2])) {
        quranParagraphsCount++;
      }
    }

    const cRangeRe = /<CharacterStyleRange\b[^>]*AppliedCharacterStyle="([^"]+)"[^>]*>/g;
    let cm: RegExpExecArray | null;
    while ((cm = cRangeRe.exec(storyXml)) !== null) {
      const cSelf = decodeAttr(cm[1]);
      characterRangesCount++;
      cStyleUsage.set(cSelf, (cStyleUsage.get(cSelf) || 0) + 1);
    }

    tablesCount = (storyXml.match(/<Table\b[^>]*>/g) || []).length;
    tableCellsCount = (storyXml.match(/<Cell\b[^>]*>/g) || []).length;
  }

  // Paragraph styles
  const paragraphStyles: IdmlInspectedParagraphStyle[] = [];
  let composerVerified = false;
  if (stylesXml) {
    const pDefRe = /<ParagraphStyle\b([^>]*?)(?:\/>|>([\s\S]*?)<\/ParagraphStyle>)/g;
    let m: RegExpExecArray | null;
    while ((m = pDefRe.exec(stylesXml)) !== null) {
      const openTag = `<ParagraphStyle ${m[1]}>`;
      const inner = m[2] || '';
      const self = getAttr(openTag, 'Self') || '';
      const name = getAttr(openTag, 'Name') || self;
      if (name.startsWith('$ID/')) continue;
      const fontMatch = inner.match(/<AppliedFont\b[^>]*>([\s\S]*?)<\/AppliedFont>/);
      const leadingMatch = inner.match(/<Leading\b[^>]*>([\s\S]*?)<\/Leading>/);
      const composer = getAttr(openTag, 'Composer') || '';
      if (composer.includes('HL Composer')) composerVerified = true;

      paragraphStyles.push({
        name,
        self,
        fontFamily: fontMatch ? decodeAttr(fontMatch[1].trim()) : 'Amiri',
        fontStyle: getAttr(openTag, 'FontStyle') || 'Regular',
        pointSize: Number(getAttr(openTag, 'PointSize') || 12),
        leadingPt: leadingMatch ? Number(leadingMatch[1].trim()) : null,
        alignment: getAttr(openTag, 'Justification') || 'RightAlign',
        direction: getAttr(openTag, 'ParagraphDirection') || 'RightToLeftDirection',
        fillColorHex: swatchSelfToHex(getAttr(openTag, 'FillColor'), swatchHexMap),
        shadingHex: swatchSelfToHex(getAttr(openTag, 'ParagraphShadingColor'), swatchHexMap),
        usageCount: pStyleUsage.get(self) || 0,
      });
    }
  }

  // Character styles
  const characterStyles: IdmlInspectedCharacterStyle[] = [];
  if (stylesXml) {
    const cDefRe = /<CharacterStyle\b([^>]*?)(?:\/>|>([\s\S]*?)<\/CharacterStyle>)/g;
    let m: RegExpExecArray | null;
    while ((m = cDefRe.exec(stylesXml)) !== null) {
      const openTag = `<CharacterStyle ${m[1]}>`;
      const inner = m[2] || '';
      const self = getAttr(openTag, 'Self') || '';
      const name = getAttr(openTag, 'Name') || self;
      if (name.startsWith('$ID/')) continue;
      const fontMatch = inner.match(/<AppliedFont\b[^>]*>([\s\S]*?)<\/AppliedFont>/);
      const isUnderline = getAttr(openTag, 'Underline') === 'true';
      const usageCount = cStyleUsage.get(self) || 0;
      if (isUnderline) underlineRangesCount += usageCount;

      characterStyles.push({
        name,
        self,
        fontFamily: fontMatch ? decodeAttr(fontMatch[1].trim()) : 'Amiri',
        underline: isUnderline,
        bold: (getAttr(openTag, 'FontStyle') || '').includes('Bold'),
        direction: getAttr(openTag, 'CharacterDirection') || 'RightToLeftDirection',
        fillColorHex: swatchSelfToHex(getAttr(openTag, 'FillColor'), swatchHexMap),
        usageCount,
      });
    }
  }

  const integrityChecks: IdmlXmlIntegrityCheck[] = [
    {
      id: 'mimetype',
      labelArabic: 'معرّف صيغة IDML القياسي (mimetype)',
      passed: mimetypeValid,
      detailArabic: mimetypeValid
        ? 'مطابق لمعيار Adobe InDesign الرسمي بدون ضغط.'
        : 'ملف mimetype مفقود أو لا يطابق معيار IDML.',
    },
    {
      id: 'manifest_files',
      labelArabic: 'اكتمال خريطة الحزمة والملفات الأساسية',
      passed: Boolean(containerXml && designMapXml && stylesXml && preferencesXml && storyXml),
      detailArabic:
        containerXml && designMapXml && stylesXml && preferencesXml && storyXml
          ? `تم التحقق من جميع ملفات XML المطلوبة (${entryNames.length} عنصراً داخل الحزمة).`
          : 'أحد ملفات XML الأساسية مفقود داخل الحزمة.',
    },
    {
      id: 'rtl_composer',
      labelArabic: 'محرك اللغة العربية (World-Ready Composer & RTL)',
      passed: pageBinding === 'RightToLeft' && storyDirection === 'RightToLeftDirection' && composerVerified,
      detailArabic:
        pageBinding === 'RightToLeft' && composerVerified
          ? 'مفعّل بالكامل: تجليد من اليمين إلى اليسار مع HL Composer.'
          : 'تحقق من إعدادات اتجاه القصة أو محرك التشكيل.',
    },
    {
      id: 'styles_defined',
      labelArabic: 'تعريف ستايلات الفقرات والحروف المسمّاة',
      passed: paragraphStyles.length >= 1 && characterStyles.length >= 1,
      detailArabic: `${paragraphStyles.length} ستايل فقرة و ${characterStyles.length} ستايل حرف معرّف وجاهز للتحرير في InDesign.`,
    },
    {
      id: 'fonts_and_colors',
      labelArabic: 'تضمين قوائم الخطوط وعينات الألوان',
      passed: fontFamilies.length >= 1 && colorSwatches.length >= 4,
      detailArabic: `${fontFamilies.length} عائلة خط و ${colorSwatches.length} عينة لون مسجلة في Resources.`,
    },
  ];

  const valid = integrityChecks.every((c) => c.passed);

  return {
    valid,
    documentName,
    mimetypeValid,
    pageFormat,
    pageWidthPt,
    pageHeightPt,
    pageWidthMm,
    pageHeightMm,
    marginPt,
    pageBinding,
    storyDirection,
    composerVerified,
    paragraphStyles,
    characterStyles,
    colorSwatches,
    fontFamilies,
    storyStats: {
      paragraphsCount,
      characterRangesCount,
      underlineRangesCount,
      quranParagraphsCount,
      tablesCount,
      tableCellsCount,
    },
    integrityChecks,
    packageEntriesCount: entryNames.length,
    packageSizeBytes: idmlBuffer.byteLength,
  };
}

// ============================================================================
// 4. Batch Multi-File Word (.docx) + Adobe InDesign (.idml) Delivery Pack
// ============================================================================

export const MAX_BATCH_EXPORT_FILES = 20;
export const MAX_BATCH_TOTAL_BYTES = 80 * 1024 * 1024;

export interface BatchExportInputFile {
  fileName: string;
  docxBuffer: Uint8Array;
}

export interface BatchExportChapterReport {
  fileName: string;
  styledDocxPath: string;
  idmlPath: string;
  paragraphsCount: number;
  styledParagraphs: number;
  underlineRunsPreserved: number;
  readinessPercent: number;
  readinessStatus: PrePublishAuditReport['readinessStatus'];
  idmlStats: IdmlPackageStats;
  idmlValid: boolean;
}

export interface BatchExportResult {
  zipBuffer: Uint8Array;
  fileCount: number;
  totalParagraphs: number;
  avgReadinessPercent: number;
  chapters: BatchExportChapterReport[];
  kitId: string;
  pageFormat: PageFormatId;
}

function sanitizeChapterFileBase(rawName: string, index: number): string {
  const cleaned = (rawName || `chapter_${index + 1}`)
    .replace(/\.(docx|dotx|pdf|md|txt)$/i, '')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\.{2,}/g, '_')
    .trim()
    .slice(0, 80);
  return cleaned || `chapter_${index + 1}`;
}

export async function batchExportStyledWordAndIdml(
  files: BatchExportInputFile[],
  options: ApplyDesignerStylesOptions & { packName?: string } = {}
): Promise<BatchExportResult> {
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error('يرجى إضافة ملف Word واحد على الأقل للتصدير المجمّع.');
  }
  if (files.length > MAX_BATCH_EXPORT_FILES) {
    throw new Error(`الحد الأقصى للتصدير المجمّع هو ${MAX_BATCH_EXPORT_FILES} ملفاً في الدفعة الواحدة.`);
  }

  let totalBytes = 0;
  for (const f of files) {
    totalBytes += f.docxBuffer.byteLength;
    if (totalBytes > MAX_BATCH_TOTAL_BYTES) {
      throw new Error('إجمالي حجم ملفات الدفعة يتجاوز الحد المسموح (80 ميجابايت).');
    }
  }

  const archive = new JSZip();
  const chapters: BatchExportChapterReport[] = [];
  const usedBaseNames = new Set<string>();
  let totalParagraphs = 0;
  let readinessSum = 0;
  let sharedMappingGuide = '';
  let resolvedKitId = options.kitId || 'editorial_book';
  let resolvedPageFormat: PageFormatId = options.pageFormat || 'A4';

  for (let i = 0; i < files.length; i++) {
    const item = files[i];
    await loadSafeZip(item.docxBuffer);

    let base = sanitizeChapterFileBase(item.fileName, i);
    if (usedBaseNames.has(base)) {
      base = `${base}_${i + 1}`;
    }
    usedBaseNames.add(base);

    const exported = await exportDocxToInDesignIdml(item.docxBuffer, {
      ...options,
      documentName: base,
    });
    const [prePublishAudit, idmlInspection] = await Promise.all([
      auditDocxPrePublish(exported.styledDocxBuffer),
      inspectIdmlPackage(exported.idmlBuffer),
    ]);

    resolvedKitId = exported.manifest.kitId || resolvedKitId;
    resolvedPageFormat = exported.idmlStats.pageFormat || resolvedPageFormat;
    if (!sharedMappingGuide) {
      sharedMappingGuide =
        exported.mappingGuideText || generateInDesignMappingGuideText(exported.manifest);
    }

    const styledDocxPath = `word/${base}_styled.docx`;
    const idmlPath = `indesign_idml/${base}_InDesign.idml`;
    const reportPath = `reports/${base}_qa_report.json`;

    archive.file(styledDocxPath, exported.styledDocxBuffer);
    archive.file(idmlPath, exported.idmlBuffer);
    archive.file(
      reportPath,
      JSON.stringify(
        {
          fileName: item.fileName,
          prePublishAudit,
          idmlStats: exported.idmlStats,
          idmlValid: idmlInspection.valid,
        },
        null,
        2
      )
    );

    totalParagraphs += exported.stats.totalParagraphs;
    readinessSum += prePublishAudit.readinessPercent;

    chapters.push({
      fileName: item.fileName,
      styledDocxPath,
      idmlPath,
      paragraphsCount: exported.stats.totalParagraphs,
      styledParagraphs: exported.stats.styledParagraphs,
      underlineRunsPreserved: exported.stats.underlineRunsPreserved,
      readinessPercent: prePublishAudit.readinessPercent,
      readinessStatus: prePublishAudit.readinessStatus,
      idmlStats: exported.idmlStats,
      idmlValid: idmlInspection.valid,
    });
  }

  const avgReadinessPercent =
    chapters.length > 0 ? Math.round(readinessSum / chapters.length) : 0;

  if (sharedMappingGuide) {
    archive.file('InDesign_Style_Map.txt', sharedMappingGuide);
  }
  archive.file(
    'batch_summary.json',
    JSON.stringify(
      {
        packName: options.packName || 'batch_styled_pack',
        generatedAt: new Date().toISOString(),
        kitId: resolvedKitId,
        pageFormat: resolvedPageFormat,
        fileCount: chapters.length,
        totalParagraphs,
        avgReadinessPercent,
        chapters,
      },
      null,
      2
    )
  );

  const zipBuffer = await archive.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    zipBuffer,
    fileCount: chapters.length,
    totalParagraphs,
    avgReadinessPercent,
    chapters,
    kitId: resolvedKitId,
    pageFormat: resolvedPageFormat,
  };
}

// Re-export convenience builder for callers that want styled + idml inspected together
export async function buildAndInspectIdmlFromDocx(
  docxBuffer: Uint8Array,
  options: ApplyDesignerStylesOptions & { documentName?: string } = {}
): Promise<{
  idmlBuffer: Uint8Array;
  styledDocxBuffer: Uint8Array;
  idmlStats: IdmlPackageStats;
  inspection: IdmlPackageInspectionReport;
  stats: ApplyDesignerStylesResult['stats'];
  manifest: ApplyDesignerStylesResult['manifest'];
  mappingGuideText: string;
}> {
  await loadSafeZip(docxBuffer);
  const exported = await exportDocxToInDesignIdml(docxBuffer, options);
  const inspection = await inspectIdmlPackage(exported.idmlBuffer);
  return {
    idmlBuffer: exported.idmlBuffer,
    styledDocxBuffer: exported.styledDocxBuffer,
    idmlStats: exported.idmlStats,
    inspection,
    stats: exported.stats,
    manifest: exported.manifest,
    mappingGuideText: exported.mappingGuideText,
  };
}

export { buildIdmlFromStyledDocx };
