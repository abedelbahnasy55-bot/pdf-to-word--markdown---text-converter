import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { parseParagraphTextSpans } from '../../shared/docxNumberingCore.js';
import {
  extractDirectTextFromPdf,
  type DirectPdfExtractionResult,
} from '../../server/services/directPdfExtractor.js';

export const REAL_AZHAR_BOOKLET_PDF_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/_______________________________-___________-______-_3__f5350653.pdf'
);

export const SAMPLE_STYLES_WITH_INHERITED_LISTS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Normal">
    <w:name w:val="Normal"/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="ListNumber">
    <w:name w:val="List Number"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr>
      <w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr>
    </w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="ExamChildList">
    <w:name w:val="Exam Child List"/>
    <w:basedOn w:val="ListNumber"/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="BulletListStyle">
    <w:name w:val="Bullet List Style"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr>
      <w:numPr><w:ilvl w:val="0"/><w:numId w:val="9"/></w:numPr>
    </w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="ListNoNum">
    <w:name w:val="List No Num"/>
    <w:basedOn w:val="ListNumber"/>
    <w:pPr>
      <w:numPr><w:numId w:val="0"/></w:numPr>
    </w:pPr>
  </w:style>
</w:styles>`;

export const SAMPLE_NUMBERING_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="1">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="decimal"/>
      <w:lvlText w:val="%1-"/>
    </w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="2">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="•"/>
    </w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="3">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="arabicAlpha"/>
      <w:lvlText w:val="(%1)"/>
    </w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="4">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="lowerLetter"/>
      <w:lvlText w:val="%1)"/>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="1">
    <w:abstractNumId w:val="1"/>
  </w:num>
  <w:num w:numId="5">
    <w:abstractNumId w:val="1"/>
    <w:lvlOverride w:ilvl="0">
      <w:startOverride w:val="5"/>
    </w:lvlOverride>
  </w:num>
  <w:num w:numId="7">
    <w:abstractNumId w:val="1"/>
  </w:num>
  <w:num w:numId="9">
    <w:abstractNumId w:val="2"/>
  </w:num>
  <w:num w:numId="10">
    <w:abstractNumId w:val="3"/>
  </w:num>
  <w:num w:numId="11">
    <w:abstractNumId w:val="4"/>
  </w:num>
</w:numbering>`;

export async function buildSyntheticDocxPackage(opts: {
  bodyParagraphsXml: string;
  stylesXml?: string;
  numberingXml?: string;
}): Promise<Uint8Array> {
  const { bodyParagraphsXml, stylesXml, numberingXml } = opts;
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  ${stylesXml ? '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' : ''}
  ${numberingXml ? '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' : ''}
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParagraphsXml}
    <w:sectPr/>
  </w:body>
</w:document>`
  );
  if (stylesXml) {
    zip.file('word/styles.xml', stylesXml);
  }
  if (numberingXml) {
    zip.file('word/numbering.xml', numberingXml);
  }
  return zip.generateAsync({ type: 'uint8array' });
}

export async function readDocxParagraphs(bytes: Uint8Array): Promise<{
  docXml: string;
  paragraphs: string[];
  pXmlList: string[];
}> {
  const zip = await JSZip.loadAsync(bytes);
  const docXml = (await zip.file('word/document.xml')?.async('text')) || '';
  const pXmlList = docXml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
  const paragraphs = pXmlList
    .map((p) => parseParagraphTextSpans(p).fullText.replace(/[\u200B-\u200F\uFEFF]/g, '').trim())
    .filter(Boolean);
  return { docXml, paragraphs, pXmlList };
}

let cachedRealPdfExtraction: DirectPdfExtractionResult | null = null;

export async function loadRealAzharPdfExtraction(): Promise<DirectPdfExtractionResult> {
  if (!cachedRealPdfExtraction) {
    const buf = fs.readFileSync(REAL_AZHAR_BOOKLET_PDF_PATH);
    cachedRealPdfExtraction = await extractDirectTextFromPdf(buf);
  }
  return cachedRealPdfExtraction;
}
