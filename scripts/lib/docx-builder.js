/**
 * Unified Shared DOCX Builder, DOCX Reader & Dependency/Shared-Module Loader
 * consumed identically by scripts/mcp-server.js and scripts/batch-runner.js.
 *
 * Eliminates code drift between MCP Server and CLI Batch Runner while guaranteeing
 * 100% parity with the Website's calibrated RTL bilingual typography, SVG/PNG diagram
 * embedding, Smart Numbering Engine, underline preservation (<u>...</u>), and strict QA gates.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SCRIPT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CLI_SUITE_VERSION = '3.7.0';

export const DESIGNER_STYLE_KIT_IDS = [
  'editorial_book',
  'azhar_exam_booklet',
  'heritage_manuscript',
  'indesign_clean_tagger',
];

export const NUMBERING_PRESETS = [
  'exact_source',
  'fix_anomalies_only',
  'azhar_exam_clean',
  'circled_mcq_academic',
  'strip_all',
];

export const RESTYLE_TARGETS = [
  'strip',
  'flatten_auto_lists',
  'arabic_indic_dash',
  'western_dash',
  'arabic_paren',
  'circled',
  'arabic_letters_paren',
];

export const SMART_CORRECTION_MODES = [
  'numbering_and_format',
  'numbering_only',
  'arabic_poetry_tables',
  'exam_structure',
  'grammar_underlines',
  'custom_instruction',
];

export const COMPILER_ACTIONS = ['semantic_search', 'ask', 'plan', 'extract'];

/**
 * Resolves shared core modules cleanly both inside the monorepo (../shared/* or ./shared/*)
 * and inside standalone extracted ZIP bundles (./shared/*).
 */
export function resolveSharedModulePath(filename) {
  const localBundled = path.join(SCRIPT_ROOT, 'shared', filename);
  if (fs.existsSync(localBundled)) {
    return pathToFileURL(localBundled).href;
  }
  const repoShared = path.join(SCRIPT_ROOT, '..', 'shared', filename);
  if (fs.existsSync(repoShared)) {
    return pathToFileURL(repoShared).href;
  }
  throw new Error(
    `Shared pipeline module not found: ${filename}. Please re-download the complete CLI/MCP bundle.`
  );
}

let sharedModulesCache = null;

export async function ensureSharedModules() {
  if (sharedModulesCache) return sharedModulesCache;

  const [
    sharedPipeline,
    sharedDiagramCore,
    sharedTypography,
    sharedPrompt,
    sharedNumberingCore,
    sharedNumberingRules,
    sharedSemanticSearch,
    sharedStylingCore,
    sharedIndesignIdmlCore,
    sharedSafeZipCore,
    sharedWorkbenchCore,
    sharedPrintProofCore,
    sharedBookFactoryCore,
  ] = await Promise.all([
    import(resolveSharedModulePath('arabicPipelineCore.js')),
    import(resolveSharedModulePath('diagramCore.js')),
    import(resolveSharedModulePath('typographyDocxCore.js')),
    import(resolveSharedModulePath('transcriptionPrompt.js')),
    import(resolveSharedModulePath('docxNumberingCore.js')),
    import(resolveSharedModulePath('docxNumberingRulesCore.js')),
    import(resolveSharedModulePath('semanticSearchCore.js')),
    import(resolveSharedModulePath('docxStylingCore.js')),
    import(resolveSharedModulePath('indesignIdmlCore.js')),
    import(resolveSharedModulePath('safeZipCore.js')),
    import(resolveSharedModulePath('docxPublishWorkbenchCore.js')),
    import(resolveSharedModulePath('printProofCore.js')),
    import(resolveSharedModulePath('bookFactoryCore.js')),
  ]);

  sharedModulesCache = {
    sharedPipeline,
    sharedDiagramCore,
    sharedTypography,
    sharedPrompt,
    sharedNumberingCore,
    sharedNumberingRules,
    sharedSemanticSearch,
    sharedStylingCore,
    sharedIndesignIdmlCore,
    sharedSafeZipCore,
    sharedWorkbenchCore,
    sharedPrintProofCore,
    sharedBookFactoryCore,
  };
  return sharedModulesCache;
}

const depsState = {
  loaded: false,
  PDFDocument: null,
  docxLib: null,
  JSZip: null,
  PDFParseClass: null,
  GoogleGenAIClass: null,
  sharpLib: null,
};

export function getLoadedDeps() {
  return depsState;
}

export async function ensureDependencies({ autoInstall = true, log = null } = {}) {
  if (depsState.loaded) return true;

  const emitLog = (msg) => {
    if (typeof log === 'function') log(msg);
  };

  const tryLoad = async () => {
    try {
      const [pdfLibMod, docxMod, jszipMod] = await Promise.all([
        import('pdf-lib'),
        import('docx'),
        import('jszip'),
      ]);
      depsState.PDFDocument = pdfLibMod.PDFDocument;
      depsState.docxLib = docxMod;
      depsState.JSZip = jszipMod.default || jszipMod;

      try {
        const pdfParseMod = await import('pdf-parse');
        depsState.PDFParseClass = pdfParseMod.PDFParse || pdfParseMod.default?.PDFParse || null;
      } catch {
        depsState.PDFParseClass = null;
      }
      try {
        const genaiMod = await import('@google/genai');
        depsState.GoogleGenAIClass = genaiMod.GoogleGenAI || null;
      } catch {
        depsState.GoogleGenAIClass = null;
      }
      try {
        const sharpMod = await import('sharp');
        depsState.sharpLib = sharpMod.default || sharpMod || null;
      } catch {
        depsState.sharpLib = null;
      }

      await ensureSharedModules();
      depsState.loaded = true;
      return true;
    } catch {
      return false;
    }
  };

  if (await tryLoad()) return true;

  if (autoInstall) {
    emitLog('Dependencies missing. Attempting auto-installation via npm...');
    try {
      const { execSync } = await import('node:child_process');
      execSync('npm install --no-audit --no-fund', { cwd: SCRIPT_ROOT, stdio: 'ignore' });
      if (await tryLoad()) {
        emitLog('Dependencies successfully auto-installed.');
        return true;
      }
    } catch {}
  }

  emitLog('Required packages (pdf-lib, docx, jszip, pdf-parse, @google/genai) are not installed yet.');
  emitLog('Run "./install.sh" (Linux/Mac), "install.bat" (Windows), or "npm install".');
  return false;
}

export async function rasterizeSvgToPngOptional(svgContent, widthPx, heightPx) {
  const { sharpLib } = depsState;
  if (!sharpLib || !svgContent) return null;
  try {
    let pipeline = sharpLib(Buffer.from(svgContent, 'utf-8'), { density: 192 }).flatten({
      background: '#FFFFFF',
    });
    if (widthPx && heightPx) {
      pipeline = pipeline.resize({
        width: Math.min(2000, Math.max(120, Math.round(widthPx * 2))),
        height: Math.min(2000, Math.max(120, Math.round(heightPx * 2))),
        fit: 'inside',
        withoutEnlargement: false,
      });
    }
    const pngBuf = await pipeline.png({ compressionLevel: 7 }).toBuffer();
    return new Uint8Array(pngBuf);
  } catch {
    return null;
  }
}

export function extractTypographyOptions(args = {}) {
  const arabicSize =
    typeof args.arabic_font_size === 'number'
      ? args.arabic_font_size
      : typeof args.arabicSizePt === 'number'
      ? args.arabicSizePt
      : undefined;
  const englishSize =
    typeof args.english_font_size === 'number'
      ? args.english_font_size
      : typeof args.englishSizePt === 'number'
      ? args.englishSizePt
      : undefined;

  return {
    fontProfile:
      args.font_profile ||
      args.fontProfile ||
      process.env.MCP_FONT_PROFILE ||
      'bilingual_publication',
    arabicFont: args.arabic_font || args.arabicFont || process.env.MCP_ARABIC_FONT || undefined,
    englishFont: args.english_font || args.englishFont || process.env.MCP_ENGLISH_FONT || undefined,
    arabicSizePt: arabicSize,
    englishSizePt: englishSize,
    direction: args.direction || 'auto',
    numberingMode:
      args.numbering_mode && ['preserve_source', 'rebuild_clean', 'strip_all'].includes(args.numbering_mode)
        ? args.numbering_mode
        : args.numberingMode && ['preserve_source', 'rebuild_clean', 'strip_all'].includes(args.numberingMode)
        ? args.numberingMode
        : 'preserve_source',
    numberingPreset:
      args.numbering_preset && NUMBERING_PRESETS.includes(args.numbering_preset)
        ? args.numbering_preset
        : args.numberingPreset && NUMBERING_PRESETS.includes(args.numberingPreset)
        ? args.numberingPreset
        : 'exact_source',
  };
}

export function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#([0-9]+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Pure-Node DOCX -> Structured Markdown extractor using JSZip (zero browser DOM dependency).
 * Preserves:
 * - <w:u> underlined spans as <u>...</u> ("أعرب ما تحته خط")
 * - <w:br/> / <w:cr/> soft line breaks without gluing lines
 * - Headings H1-H4, bold/italic, Markdown tables, footnotes (word/footnotes.xml)
 * - True native Word auto-list prefixes via word/numbering.xml + word/styles.xml with
 *   zero double-numbering when literal prefixes already exist
 */
export async function extractMarkdownFromDocxBuffer(docxBuffer) {
  await ensureDependencies();
  const { JSZip } = depsState;
  const { sharedNumberingCore } = await ensureSharedModules();

  const zip = await JSZip.loadAsync(docxBuffer);
  const docEntry = zip.file('word/document.xml');
  if (!docEntry) {
    throw new Error('ملف Word غير صالح (لا يحتوي على word/document.xml).');
  }
  const xmlText = await docEntry.async('text');
  const stylesXml = (await zip.file('word/styles.xml')?.async('text')) || null;
  const numberingXml = (await zip.file('word/numbering.xml')?.async('text')) || null;

  const numberedStyleMap = sharedNumberingCore.collectNumberedStyleMap(stylesXml);
  const numberingDefs = sharedNumberingCore.parseNumberingDefinitions(numberingXml);
  const autoListCounters = new Map();

  const footnotesMap = {};
  const fnEntry = zip.file('word/footnotes.xml');
  if (fnEntry) {
    const fnXml = await fnEntry.async('text');
    const fnBlocks = fnXml.match(/<w:footnote\b[^>]*>[\s\S]*?<\/w:footnote>/g) || [];
    for (const block of fnBlocks) {
      const idMatch = block.match(/w:id="([^"]+)"/);
      const typeMatch = block.match(/w:type="([^"]+)"/);
      if (typeMatch && (typeMatch[1] === 'separator' || typeMatch[1] === 'continuationSeparator')) {
        continue;
      }
      if (idMatch) {
        const texts = [...block.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) =>
          decodeXmlEntities(m[1])
        );
        footnotesMap[idMatch[1]] = texts.join('').trim();
      }
    }
  }

  const bodyMatch = xmlText.match(/<w:body[^>]*>([\s\S]*?)<\/w:body>/);
  const bodyXml = bodyMatch ? bodyMatch[1] : xmlText;

  const mdBlocks = [];
  const blockRegex = /(<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>)/g;
  let bMatch;

  const parseParagraphXml = (pXml, insideTable = false) => {
    const hasPageBreak = /<w:br[^>]*w:type="page"|<w:lastRenderedPageBreak\b/.test(pXml);
    const styleMatch = pXml.match(/<w:pStyle[^>]*w:val="([^"]+)"/i);
    let headingLevel = 0;
    if (styleMatch) {
      const s = styleMatch[1].toLowerCase();
      if (s.includes('heading1') || s === 'title' || s === 'h1') headingLevel = 1;
      else if (s.includes('heading2') || s === 'subtitle' || s === 'h2') headingLevel = 2;
      else if (s.includes('heading3') || s === 'h3') headingLevel = 3;
      else if (s.includes('heading4') || s === 'h4') headingLevel = 4;
    }

    const effectiveNum = insideTable
      ? null
      : sharedNumberingCore.resolveEffectiveNumPr(pXml, numberedStyleMap);

    const runs = pXml.match(/<w:r\b[\s\S]*?<\/w:r>/g) || [];
    let fullText = '';
    for (const run of runs) {
      const rPr = (run.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/) || [''])[0];
      const isBold = /<w:b(?:\s|\/|>)/.test(rPr) && !/<w:b\s+w:val="(?:false|0)"/.test(rPr);
      const isItalic = /<w:i(?:\s|\/|>)/.test(rPr) && !/<w:i\s+w:val="(?:false|0)"/.test(rPr);
      const uMatch = rPr.match(/<w:u\b([^>]*)\/?>/);
      const isUnderline = Boolean(uMatch && !/w:val="(?:none|false|0)"/i.test(uMatch[1] || ''));

      const tokenRe =
        /<w:t(?:\s+[^>]*?[^/])?>([\s\S]*?)<\/w:t>|<w:tab\b(?:\s+[^>]*)?\/?>|<w:(?:br|cr)\b([^>]*)\/?>|<w:footnoteReference[^>]*w:id="([^"]+)"/g;
      let tok;
      let rText = '';
      while ((tok = tokenRe.exec(run)) !== null) {
        if (tok[1] !== undefined) {
          rText += decodeXmlEntities(tok[1]);
        } else if (tok[0].startsWith('<w:tab')) {
          rText += ' ';
        } else if (tok[0].startsWith('<w:br') || tok[0].startsWith('<w:cr')) {
          if (!/\bw:type="(?:page|column)"/i.test(tok[2] || '')) {
            rText += '\n';
          }
        } else if (tok[3] !== undefined && footnotesMap[tok[3]]) {
          rText += `[^${tok[3]}]`;
        }
      }

      if (!rText) continue;
      if (headingLevel === 0 && rText.trim()) {
        let decorated = rText;
        if (isUnderline) decorated = `<u>${decorated}</u>`;
        if (isBold && isItalic) decorated = `***${decorated}***`;
        else if (isBold) decorated = `**${decorated}**`;
        else if (isItalic) decorated = `*${decorated}*`;
        fullText += decorated;
      } else {
        fullText += rText;
      }
    }

    const plainText = sharedNumberingCore.parseParagraphTextSpans(pXml).fullText.trim();
    return { text: fullText.trim(), plainText, headingLevel, effectiveNum, hasPageBreak };
  };

  while ((bMatch = blockRegex.exec(bodyXml)) !== null) {
    const token = bMatch[0];
    if (token.startsWith('<w:tbl')) {
      const trs = token.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || [];
      const tableRows = [];
      for (const tr of trs) {
        const tcs = tr.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [];
        const cells = [];
        for (const tc of tcs) {
          const ps = tc.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];
          const cellText = ps
            .map((p) => parseParagraphXml(p, true).text.replace(/\n+/g, '<br>'))
            .filter(Boolean)
            .join('<br>');
          cells.push(cellText.replace(/\|/g, '\\|'));
        }
        if (cells.length > 0) tableRows.push(cells);
      }
      if (tableRows.length > 0) {
        const cols = Math.max(...tableRows.map((r) => r.length));
        const pad = (r) => {
          const copy = [...r];
          while (copy.length < cols) copy.push('');
          return copy;
        };
        mdBlocks.push('');
        mdBlocks.push(`| ${pad(tableRows[0]).join(' | ')} |`);
        mdBlocks.push(`| ${Array(cols).fill('---').join(' | ')} |`);
        for (let r = 1; r < tableRows.length; r++) {
          mdBlocks.push(`| ${pad(tableRows[r]).join(' | ')} |`);
        }
        mdBlocks.push('');
      }
    } else {
      const parsed = parseParagraphXml(token, false);
      if (parsed.hasPageBreak && mdBlocks.length > 0) {
        mdBlocks.push('\n---PAGE_BREAK---\n');
      }
      if (!parsed.text) {
        mdBlocks.push('');
      } else if (parsed.headingLevel > 0) {
        autoListCounters.clear();
        mdBlocks.push(`${'#'.repeat(parsed.headingLevel)} ${parsed.text}`);
      } else if (parsed.effectiveNum) {
        const key = parsed.effectiveNum.key || '0:0';
        const def = numberingDefs.get(`${parsed.effectiveNum.numId}:${parsed.effectiveNum.ilvl}`);
        const baseStart = def ? Math.max(1, def.start) : 1;
        const nextVal = autoListCounters.has(key) ? autoListCounters.get(key) + 1 : baseStart;
        autoListCounters.set(key, nextVal);

        const existingChain = sharedNumberingCore.extractAllLeadingPrefixes(parsed.plainText);
        if (existingChain.prefixes.length > 0) {
          mdBlocks.push(parsed.text);
        } else {
          const pfx = sharedNumberingCore.formatFlattenedAutoListPrefix(def, nextVal);
          mdBlocks.push(`${pfx}${parsed.text}`);
        }
      } else {
        mdBlocks.push(parsed.text);
      }
    }
  }

  let markdown = mdBlocks.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const fnEntries = Object.entries(footnotesMap);
  if (fnEntries.length > 0) {
    markdown += '\n\n' + fnEntries.map(([id, text]) => `[^${id}]: ${text}`).join('\n');
  }
  return markdown;
}

/**
 * Runs complete post-OCR cleaning gate + shared Arabic/bilingual QA refinement +
 * optional Smart Numbering blueprint + calibrated bilingual DOCX generation.
 */
export async function refineAndExportDocument({
  title,
  rawMarkdown,
  outputDir,
  baseName,
  typoOptions = {},
  deepVerify = false,
  deepVerifyFn = null,
  writeMarkdown = true,
  customDocxOutPath = null,
  author = `PDF to Word Converter v${CLI_SUITE_VERSION}`,
}) {
  await ensureDependencies();
  const { docxLib, JSZip, sharpLib } = depsState;
  const { sharedPipeline, sharedTypography, sharedNumberingRules, sharedDiagramCore } =
    await ensureSharedModules();

  const normalizedTypo = extractTypographyOptions(typoOptions);

  // Stage 0: Fast post-OCR cleaning gate (PUA, BIDI isolates, NFKC, stacked diacritics, MCQ, page-break hygiene)
  let workingMarkdown = sharedPipeline.runPostOcrCleaningGateCore(rawMarkdown || '');
  let deepVerified = false;
  if (deepVerify && typeof deepVerifyFn === 'function') {
    const check = await deepVerifyFn(workingMarkdown);
    workingMarkdown = check.markdown;
    deepVerified = Boolean(check.verified);
  }

  const refined = sharedPipeline.runFullRefinementPipeline(workingMarkdown);
  let finalMarkdown = refined.markdown;
  let numberingSummary = null;

  if (normalizedTypo.numberingPreset && normalizedTypo.numberingPreset !== 'exact_source') {
    const bp = sharedNumberingRules.createPresetBlueprint(normalizedTypo.numberingPreset);
    const applied = sharedNumberingRules.applyCustomNumberingBlueprintToMarkdown(finalMarkdown, bp);
    finalMarkdown = applied.markdown;
    numberingSummary = {
      presetId: normalizedTypo.numberingPreset,
      modifiedParagraphs: applied.stats.modifiedParagraphs,
      beforeHealthScore: applied.beforeHealthScore,
      afterHealthScore: applied.afterHealthScore,
    };
  }

  const effectiveDirection =
    normalizedTypo.direction === 'rtl'
      ? true
      : normalizedTypo.direction === 'ltr'
      ? false
      : refined.isRtl;

  let mdOutPath = null;
  if (writeMarkdown && outputDir) {
    fs.mkdirSync(outputDir, { recursive: true });
    mdOutPath = path.join(outputDir, `${baseName}.md`);
    fs.writeFileSync(mdOutPath, finalMarkdown, 'utf-8');
  }

  const diagramStats = sharedDiagramCore.countDiagramsInMarkdown(finalMarkdown);

  const docxUint8 = await sharedTypography.buildDocxBinary(
    {
      title: title || baseName,
      markdown: finalMarkdown,
      isRtl: effectiveDirection,
      direction: normalizedTypo.direction || 'auto',
      numberingMode: normalizedTypo.numberingMode || 'preserve_source',
      author,
      typography: normalizedTypo,
    },
    { docx: docxLib, JSZip, svgToPng: sharpLib ? rasterizeSvgToPngOptional : undefined }
  );

  const docxOutPath = customDocxOutPath || path.join(outputDir, `${baseName}.docx`);
  fs.mkdirSync(path.dirname(docxOutPath), { recursive: true });
  fs.writeFileSync(docxOutPath, Buffer.from(docxUint8));

  return {
    docxPath: docxOutPath,
    markdownPath: mdOutPath,
    refined: { ...refined, markdown: finalMarkdown },
    numberingSummary,
    diagramsCount: diagramStats.total,
    deepVerified,
    isRtl: effectiveDirection,
  };
}
