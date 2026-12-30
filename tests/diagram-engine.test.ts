import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import * as docx from 'docx';
import JSZip from 'jszip';
import {
  sanitizeDiagramSvg,
  svgToSafeDataUri,
  validateSafeRasterImageDataUri,
  parseRasterImageDimensions,
  fitDiagramDimensionsForDocx,
  protectDiagramBlocks,
  restoreDiagramBlocks,
  extractDiagramCropDirectives,
  stripDiagramsForPlainText,
  countDiagramsInMarkdown,
  normalizeDiagramMode,
  base64ToUint8Array,
} from '../shared/diagramCore.js';
import {
  runFullRefinementPipeline,
  explodeMultipleChoicesCore,
  markdownToPlainTextCore,
} from '../shared/arabicPipelineCore.js';
import { buildDocxBinary } from '../shared/typographyDocxCore.js';
import { sanitizeMarkdownOutput } from '../server/utils/errorLogger';
import {
  rasterizeSvgToPngServer,
  resolveDiagramCropDirectivesInMarkdown,
  extractHighResSinglePageImageForVision,
} from '../server/services/diagramService';
import { splitMarkdownWithPoetryBlocks } from '../src/components/EditorialMarkdownRenderer';

const SAMPLE_STATICS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 180" width="360" height="180">
  <title>الشكل (١): قضيب أ ب تؤثر عليه قوتان متضادتان</title>
  <rect width="360" height="180" fill="#FFFFFF"/>
  <defs>
    <marker id="arr1" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#B91C1C"/>
    </marker>
  </defs>
  <line x1="50" y1="100" x2="310" y2="100" stroke="#0F172A" stroke-width="3"/>
  <line x1="95" y1="100" x2="95" y2="48" stroke="#B91C1C" stroke-width="2.2" marker-end="url(#arr1)"/>
  <circle cx="95" cy="26" r="12" fill="#FEF08A" stroke="#0F172A" stroke-width="1.2"/>
  <text x="95" y="31" text-anchor="middle" font-size="13" font-weight="bold" fill="#0F172A">٢٠</text>
  <text x="38" y="105" text-anchor="middle" font-size="14" font-weight="bold" fill="#0F172A">أ</text>
  <text x="322" y="105" text-anchor="middle" font-size="14" font-weight="bold" fill="#0F172A">ب</text>
</svg>`;

describe('Diagram Core — Strict SVG Allowlist Sanitization & XSS Hardening', () => {
  it('strips scripts, event handlers, foreignObject, style, and external image URLs while preserving Arabic geometry', () => {
    const malicious = `<svg viewBox="0 0 300 150" onload="alert(1)">
      <title>مثلث قائم الزاوية</title>
      <script>window.pwned = true;</script>
      <style>text { fill: red; }</style>
      <foreignObject><div>evil</div></foreignObject>
      <image href="https://evil.example/tracker.png" width="50" height="50"/>
      <polygon points="40,120 240,120 40,30" fill="none" stroke="#0F172A" stroke-width="2" onclick="evil()"/>
      <text x="120" y="140" font-size="14" fill="#0F172A">أ ب ج</text>
    </svg>`;

    const result = sanitizeDiagramSvg(malicious);
    expect(result.valid).toBe(true);
    expect(result.width).toBe(300);
    expect(result.height).toBe(150);
    expect(result.caption).toBe('مثلث قائم الزاوية');
    expect(result.svg).not.toMatch(/<script|onload|onclick|foreignObject|<style|<image|evil\.example/i);
    expect(result.svg).toContain('fill="#FFFFFF"'); // Auto white background injected
    expect(result.svg).toContain('Noto Sans Arabic'); // Auto Arabic font family injected on <text>
    expect(result.svg).toContain('<polygon');
    expect(result.svg).toContain('أ ب ج');

    const safeDataUri = svgToSafeDataUri(malicious);
    expect(safeDataUri.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(decodeURIComponent(safeDataUri)).not.toContain('<script');
  });

  it('normalizes diagram modes safely with default auto', () => {
    expect(normalizeDiagramMode('svg')).toBe('svg');
    expect(normalizeDiagramMode('crop')).toBe('crop');
    expect(normalizeDiagramMode('off')).toBe('off');
    expect(normalizeDiagramMode('auto')).toBe('auto');
    expect(normalizeDiagramMode('invalid_mode')).toBe('auto');
    expect(normalizeDiagramMode(undefined)).toBe('auto');
  });

  it('rescues XML-style <diagram-svg> and bare <svg> blocks inside protectDiagramBlocks', () => {
    const xmlStyleMd = [
      'س١: في الشكل المقابل:',
      '<diagram-svg>',
      '  <title>مستطيل أ ب ج د</title>',
      '  <rect width="240" height="120" fill="#FFFFFF"/>',
      '  <rect x="40" y="20" width="160" height="80" fill="none" stroke="#0F172A" stroke-width="2"/>',
      '</diagram-svg>',
      'فإن ق = ---',
    ].join('\n');

    const { masked, vault } = protectDiagramBlocks(xmlStyleMd);
    expect(vault.entries.length).toBe(1);
    expect(masked).toContain('__DIAGRAM_HOLD_0__');
    const restored = restoreDiagramBlocks(masked, vault);
    expect(restored).toContain('```diagram-svg');
    expect(restored).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(countDiagramsInMarkdown(restored)).toEqual({ svgCount: 1, imageCount: 0, total: 1 });
  });

  it('preserves SVG diagrams untouched across full Arabic QA pipeline and errorLogger sanitizer', () => {
    const md = [
      '## المجموعة الثانية',
      '',
      '① في الشكل المقابل قضيب أ ب:',
      '```diagram-svg',
      SAMPLE_STATICS_SVG,
      '```',
      'القياس الجبري لعزم الازدواج [٥ ، -٥ ، ١٠ ، -١٠]',
    ].join('\n');

    const refined = runFullRefinementPipeline(md);
    const sanitized = sanitizeMarkdownOutput(refined.markdown);
    expect(countDiagramsInMarkdown(sanitized)).toEqual({ svgCount: 1, imageCount: 0, total: 1 });
    expect(sanitized).toContain('marker-end="url(#arr1)"');
    expect(sanitized).toContain('أ ب');

    const plain = markdownToPlainTextCore(sanitized);
    expect(plain).not.toContain('<svg');
    expect(plain).not.toContain('marker-end');
    expect(plain).toContain('الشكل (١): قضيب أ ب تؤثر عليه قوتان متضادتان');
  });

  it('keeps Arabic STEM math coordinates and inline choice brackets intact in explodeMultipleChoicesCore', () => {
    const line =
      '⑥ إذا كانت $\\vec{\\text{ق}}_1 = 3\\vec{\\text{س}} - \\text{أ}\\vec{\\text{ص}}$ تؤثر في أ (1- ، 4) فإن (أ، ب) = [(-3 ، -4)، (3 ، 4)، (-4 ، -3)، (4 ، 3)] [أزهر 2018]';
    const exploded = explodeMultipleChoicesCore(line);
    expect(exploded.split('\n').length).toBe(1);
    expect(exploded).toContain('(1- ، 4)');
    expect(exploded).toContain('[(-3 ، -4)، (3 ، 4)، (-4 ، -3)، (4 ، 3)]');
  });

  it('parses DIAGRAM_CROP directives and validates safe raster data URIs & dimensions', () => {
    const directives = extractDiagramCropDirectives(
      'س١:\n<!-- DIAGRAM_CROP: {"page": 2, "box": [100, 50, 400, 500], "caption": "الشكل (١)"} -->\nنهاية'
    );
    expect(directives.length).toBe(1);
    expect(directives[0].page).toBe(2);
    expect(directives[0].box).toEqual([100, 50, 400, 500]);
    expect(directives[0].caption).toBe('الشكل (١)');

    expect(validateSafeRasterImageDataUri('data:image/svg+xml;base64,PHN2Zz4=').valid).toBe(false);
    expect(validateSafeRasterImageDataUri('https://example.com/a.png').valid).toBe(false);

    const fitted = fitDiagramDimensionsForDocx(1200, 600, 490, 420);
    expect(fitted.width).toBe(490);
    expect(fitted.height).toBe(245);
  });

  it('splits diagram-svg blocks cleanly in splitMarkdownWithPoetryBlocks without mangling prose or poetry', () => {
    const md = [
      'قال الشاعر:',
      'قِفا نَبكِ مِن ذِكرى حَبيبٍ وَمَنزِلِ   ***   بِسِقطِ اللِوى بَينَ الدَخولِ فَحَومَلِ',
      '',
      '```diagram-svg',
      SAMPLE_STATICS_SVG,
      '```',
      '',
      'فقرة ختامية.',
    ].join('\n');

    const segments = splitMarkdownWithPoetryBlocks(md);
    const types = segments.map((s) => s.type);
    expect(types).toContain('poetry');
    expect(types).toContain('diagram-svg');
    expect(types).toContain('markdown');
  });
});

describe('Server Diagram Rasterizer, CamScanner PDF Cropper & Native DOCX Diagram Embedding', () => {
  it('rasterizes Arabic SVG to valid PNG bytes with sharp (Pango/HarfBuzz) and embeds both SVG & raster PNG into .docx', async () => {
    const pngBytes = await rasterizeSvgToPngServer(SAMPLE_STATICS_SVG, 360, 180);
    expect(pngBytes).not.toBeNull();
    const dims = parseRasterImageDimensions(pngBytes!);
    expect(dims).not.toBeNull();
    expect(dims!.width).toBeGreaterThan(200);
    expect(dims!.height).toBeGreaterThan(100);

    const rasterDataUri = `data:image/png;base64,${Buffer.from(pngBytes!).toString('base64')}`;
    const validUri = validateSafeRasterImageDataUri(rasterDataUri);
    expect(validUri.valid).toBe(true);
    expect(parseRasterImageDimensions(base64ToUint8Array(validUri.base64!))).toEqual(dims);

    const markdown = [
      '# تمارين الازدواج — الاستاتيكا',
      '',
      '① إذا كانت $\\vec{\\text{ق}}_1 = 6\\vec{\\text{س}} - 4\\vec{\\text{ص}}$ وقياس الزاوية $30^\\circ$:',
      '',
      '```diagram-svg',
      SAMPLE_STATICS_SVG,
      '```',
      '',
      `![الشكل (٢): صورة مقصوصة](${rasterDataUri})`,
    ].join('\n');

    const docxBinary = await buildDocxBinary(
      {
        title: 'تمارين الازدواج',
        markdown,
        isRtl: true,
        fontProfile: 'bilingual_publication',
      },
      { docx, JSZip, svgToPng: rasterizeSvgToPngServer }
    );

    const zip = await JSZip.loadAsync(docxBinary);
    const mediaFiles = Object.keys(zip.files).filter((f) => f.startsWith('word/media/'));
    expect(mediaFiles.some((f) => f.endsWith('.svg'))).toBe(true);
    expect(mediaFiles.some((f) => f.endsWith('.png'))).toBe(true);

    const docXml = await zip.file('word/document.xml')!.async('string');
    expect(docXml).toContain('svgBlip');
    expect((docXml.match(/<a:blip\b/g) || []).length).toBeGreaterThanOrEqual(2);
    expect(docXml).toMatch(/<w:sectPr>[\s\S]*?<w:bidi\b[^>]*\/>[\s\S]*?<\/w:sectPr>/);
    expect(docXml).toContain('ق');
    expect(docXml).toContain('30°');
  });

  it('extracts crisp non-blank cropped PNGs directly from the attached CamScanner statics PDF', async () => {
    const samplePdfPath = path.resolve(process.cwd(), 'public/assets/aistudio/16_-__________1d71e18f.pdf');
    if (!fs.existsSync(samplePdfPath)) return;

    const pdfBuf = fs.readFileSync(samplePdfPath);
    const inputMd = [
      '## المجموعة الثانية',
      '①',
      '<!-- DIAGRAM_CROP: {"page": 2, "box": [30, 740, 145, 975], "caption": "الشكل (١): قضيب أ ب"} -->',
      'القياس الجبري لعزم الازدواج',
    ].join('\n');

    const resolved = await resolveDiagramCropDirectivesInMarkdown(inputMd, pdfBuf, 'application/pdf');
    expect(resolved.croppedCount).toBe(1);
    expect(resolved.markdown).toContain('![الشكل (١): قضيب أ ب](data:image/png;base64,');
    expect(resolved.markdown).not.toContain('DIAGRAM_CROP');
    expect(stripDiagramsForPlainText(resolved.markdown)).toContain('[شكل: الشكل (١): قضيب أ ب]');

    // Verify compact 16-color grayscale palette PNG encoding (< 45 KB raw instead of 150-250 KB RGB PNG)
    const b64Match = resolved.markdown.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/);
    expect(b64Match).not.toBeNull();
    const rawBytes = Buffer.from(b64Match![1], 'base64');
    expect(rawBytes.length).toBeGreaterThan(1000);
    expect(rawBytes.length).toBeLessThan(45 * 1024);

    // Also verify single-page vision JPEG extractor returns null for multi-page PDFs (4 pages)
    const multiPageCheck = await extractHighResSinglePageImageForVision(pdfBuf);
    expect(multiPageCheck).toBeNull();
  });
});
