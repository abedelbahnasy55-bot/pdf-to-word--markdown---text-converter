import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import {
  extractAllLeadingPrefixes,
  extractLeadingPrefix,
  stripAllNumberingFromDocx,
  syncDocxNumberingWithPdf,
  restyleDocxNumbering,
  parseParagraphTextSpans,
  collectNumberedStyleIds,
  paragraphHasActiveAutoList,
} from '../shared/docxNumberingCore.js';
import {
  scanDocxBinary,
  applyCustomNumberingBlueprintToDocx,
  createPresetBlueprint,
} from '../shared/docxNumberingRulesCore.js';
import { extractDirectTextFromPdf } from '../server/services/directPdfExtractor.js';

async function buildDocxWithStyles(
  bodyParagraphsXml: string,
  stylesXml?: string
): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  ${stylesXml ? '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' : ''}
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
  return zip.generateAsync({ type: 'uint8array' });
}

async function readParagraphTextsAndXml(bytes: Uint8Array): Promise<{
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

const SAMPLE_NUMBERED_STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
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
  <w:style w:type="paragraph" w:styleId="ListNoNum">
    <w:name w:val="List No Num"/>
    <w:basedOn w:val="ListNumber"/>
    <w:pPr>
      <w:numPr><w:numId w:val="0"/></w:numPr>
    </w:pPr>
  </w:style>
</w:styles>`;

describe('Root-Cause Double-Numbering Prevention across Sync, Strip, Restyle & Blueprint Rules', () => {
  it('resolves style-inherited <w:numPr> chains from word/styles.xml accurately', () => {
    const numbered = collectNumberedStyleIds(SAMPLE_NUMBERED_STYLES_XML);
    expect(numbered.has('ListNumber')).toBe(true);
    expect(numbered.has('ExamChildList')).toBe(true);
    expect(numbered.has('ListNoNum')).toBe(false);
    expect(numbered.has('Normal')).toBe(false);
  });

  it('prevents double numbering caused by <w:tab/>, self-closing <w:t/>, BiDi/NBSP, stacked, reversed, glued & exotic prefixes during PDF Sync', async () => {
    const messyWordBody = [
      // 1. Word <w:tab/> separator between prefix and body (`1.<w:tab/>تخيّر...`)
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>1.</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>تخيّر الإجابة الصحيحة مما يلي:</w:t></w:r></w:p>`,
      // 2. Leading invisible RLM (\u200F) + NBSP (\u00A0) + old prefix
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t xml:space="preserve">\u200F١-\u00A0أحمد شوقي</w:t></w:r></w:p>`,
      // 3. Self-closing <w:t xml:space="preserve"/> before prefix + RTL-reversed `-٢`
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t xml:space="preserve"/></w:r><w:r><w:t xml:space="preserve">-٢ أحمد محرم.</w:t></w:r></w:p>`,
      // 4. Stacked double prefix (`س١: ١- `) in Word
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>س١: ١- محمود سامي البارودي.</w:t></w:r></w:p>`,
      // 5. Stacked bullet + letter + glued choice (`• (هـ)إيليا أبو ماضي.`)
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>❖ (هـ)إيليا أبو ماضي.</w:t></w:r></w:p>`,
      // 6. Exotic custom prefix (`رقم ٣ =>`) not matching standard list regexes
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>رقم ٣ => علل ازدهار الشعر الوطني في العصر الحديث.</w:t></w:r></w:p>`,
      // 7. Style-inherited auto-numbering (NO direct <w:numPr> on <w:p>!) + underline <w:u>
      `<w:p><w:pPr><w:pStyle w:val="ExamChildList"/><w:bidi/></w:pPr><w:r><w:t>أعرب كلمة </w:t></w:r><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>النيل</w:t></w:r><w:r><w:t> في البيت السابق.</w:t></w:r></w:p>`,
      // 8. Word mistakenly added `١- ` to a plain unprefixed PDF line
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>١- انتهت الأسئلة مع أطيب التمنيات بالنجاح.</w:t></w:r></w:p>`,
      // 9. Unmatched paragraph that ALREADY has both direct <w:numPr> AND literal prefix (must strip conflicting <w:numPr>!)
      `<w:p><w:pPr><w:bidi/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="4"/></w:numPr></w:pPr><w:r><w:t>١- ملاحظة إضافية غير موجودة بالملف الأصلي.</w:t></w:r></w:p>`,
    ].join('\n');

    // PDF text WITH Markdown bold/underline wrappers (as emitted by directPdfExtractor!)
    const pdfSourceMarkdown = [
      '## **١-** تخيّر الإجابة الصحيحة مما يلي:',
      '**①** أحمد شوقي   **②** أحمد محرم.   **③** محمود سامي البارودي.   **④** إيليا أبو ماضي.',
      '**ب)** علل ازدهار الشعر الوطني في العصر الحديث.',
      '**٢-** أعرب كلمة <u>النيل</u> في البيت السابق.',
      'انتهت الأسئلة مع أطيب التمنيات بالنجاح.',
    ].join('\n');

    const inputDocx = await buildDocxWithStyles(messyWordBody, SAMPLE_NUMBERED_STYLES_XML);
    const res = await syncDocxNumberingWithPdf(inputDocx, pdfSourceMarkdown);
    const { docXml, paragraphs, pXmlList } = await readParagraphTextsAndXml(res.buffer);

    expect(paragraphs).toEqual([
      '١- تخيّر الإجابة الصحيحة مما يلي:',
      '① أحمد شوقي',
      '② أحمد محرم.',
      '③ محمود سامي البارودي.',
      '④ إيليا أبو ماضي.',
      'ب) علل ازدهار الشعر الوطني في العصر الحديث.',
      '٢- أعرب كلمة النيل في البيت السابق.',
      'انتهت الأسئلة مع أطيب التمنيات بالنجاح.',
      '١- ملاحظة إضافية غير موجودة بالملف الأصلي.',
    ]);

    // Consumed <w:tab/> must be deleted cleanly
    expect(docXml).not.toContain('<w:tab');
    // Grammar underline <w:u> preserved intact
    expect(docXml).toContain('<w:u w:val="single"/>');
    // Style-inherited auto-numbering suppressed via <w:numId w:val="0"/> in strict ECMA-376 order (before <w:bidi/>)
    const styleInheritedP = pXmlList[6];
    expect(styleInheritedP).toContain('<w:pStyle w:val="ExamChildList"/><w:numPr><w:numId w:val="0"/></w:numPr><w:bidi/>');
    // Zero active Word auto-lists remain anywhere in the document!
    const numberedStyles = collectNumberedStyleIds(SAMPLE_NUMBERED_STYLES_XML);
    for (const p of pXmlList) {
      expect(paragraphHasActiveAutoList(p, numberedStyles)).toBe(false);
    }
    expect(res.stats.autoListsRemoved).toBe(2); // p6 (style-inherited) + p8 (unmatched double auto-list)

    // Idempotency guarantee: running sync a SECOND time must produce 0 modifications and 0 double prefixes!
    const secondPass = await syncDocxNumberingWithPdf(res.buffer, pdfSourceMarkdown);
    expect(secondPass.stats.modifiedParagraphs).toBe(0);
    expect(secondPass.stats.autoListsRemoved).toBe(0);
    const afterSecond = await readParagraphTextsAndXml(secondPass.buffer);
    expect(afterSecond.paragraphs).toEqual(paragraphs);
  });

  it('guards against false positives on Quranic verses, decimals, fractions, times, year ranges, hyphenated English, and page markers', () => {
    const safeLines = [
      '﴿قُلْ هُوَ اللَّهُ أَحَدٌ ١﴾',
      '1.5 سم طول الضلع',
      '3/4 الكوب من الماء',
      '10:30 صباحاً موعد الامتحان',
      '2024-2025 العام الدراسي',
      '١٤٤٦-١٤٤٧ هجرية',
      'e-mail address is required',
      '— 83 —',
      '- 12 -',
    ];
    for (const line of safeLines) {
      expect(extractLeadingPrefix(line)).toBeNull();
      expect(extractAllLeadingPrefixes(line).prefixes).toEqual([]);
    }
  });

  it('detects and fixes ALL stacked double-prefix forms and style-inherited auto-lists in Smart Studio Scanner & Blueprint Engine', async () => {
    const body = [
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>١- ١- ما معنى كلمة الإحياء؟</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>(أ) ① أحمد شوقي</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>(ب) ② حافظ إبراهيم</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>• ٢- وضح أثر الصحافة في النهضة الأدبية.</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:pStyle w:val="ListNumber"/><w:bidi/></w:pPr><w:r><w:t>٣- اذكر خصائص مدرسة الديوان.</w:t></w:r></w:p>`,
    ].join('\n');

    const inputDocx = await buildDocxWithStyles(body, SAMPLE_NUMBERED_STYLES_XML);
    const scan = await scanDocxBinary(inputDocx);

    const doubleAnomaly = scan.anomalies.find((a) => a.code === 'double_prefix');
    expect(doubleAnomaly).toBeDefined();
    expect(doubleAnomaly!.count).toBe(4); // ١- ١-, (أ) ①, (ب) ②, • ٢-

    const autoListAnomaly = scan.anomalies.find((a) => a.code === 'word_auto_lists');
    expect(autoListAnomaly).toBeDefined();
    expect(autoListAnomaly!.count).toBe(1); // Style-inherited ListNumber!

    // Applying fix_anomalies_only must clean EVERY double prefix and suppress style-inherited <w:numPr>
    const fixed = await applyCustomNumberingBlueprintToDocx(
      inputDocx,
      createPresetBlueprint('fix_anomalies_only')
    );
    const { paragraphs, pXmlList } = await readParagraphTextsAndXml(fixed.buffer);
    expect(paragraphs).toEqual([
      '١- ما معنى كلمة الإحياء؟',
      '(أ) أحمد شوقي',
      '(ب) حافظ إبراهيم',
      '٢- وضح أثر الصحافة في النهضة الأدبية.',
      '٣- اذكر خصائص مدرسة الديوان.',
    ]);
    expect(fixed.stats.autoListsRemoved).toBe(1);
    const numberedStyles = collectNumberedStyleIds(SAMPLE_NUMBERED_STYLES_XML);
    for (const p of pXmlList) {
      expect(paragraphHasActiveAutoList(p, numberedStyles)).toBe(false);
    }

    // Re-scanning the repaired output must report ZERO double_prefix and ZERO word_auto_lists anomalies!
    const afterScan = await scanDocxBinary(fixed.buffer);
    expect(afterScan.anomalies.find((a) => a.code === 'double_prefix')).toBeUndefined();
    expect(afterScan.anomalies.find((a) => a.code === 'word_auto_lists')).toBeUndefined();
  });

  it('strips stacked prefixes, <w:tab/>, and style-inherited auto-lists cleanly in Strip & Restyle modes', async () => {
    const body = [
      `<w:p><w:pPr><w:pStyle w:val="ListNumber"/><w:bidi/></w:pPr><w:r><w:t>1.</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>(أ) أحمد شوقي</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:pStyle w:val="ListNumber"/><w:bidi/></w:pPr><w:r><w:t>س٢: ٢- حافظ إبراهيم</w:t></w:r></w:p>`,
    ].join('\n');

    const inputDocx = await buildDocxWithStyles(body, SAMPLE_NUMBERED_STYLES_XML);

    const stripped = await stripAllNumberingFromDocx(inputDocx);
    const strippedOut = await readParagraphTextsAndXml(stripped.buffer);
    expect(strippedOut.paragraphs).toEqual(['أحمد شوقي', 'حافظ إبراهيم']);
    expect(stripped.stats.autoListsRemoved).toBe(2);
    expect(strippedOut.docXml).not.toContain('<w:tab');

    const restyled = await restyleDocxNumbering(inputDocx, 'circled');
    const restyledOut = await readParagraphTextsAndXml(restyled.buffer);
    expect(restyledOut.paragraphs).toEqual(['① أحمد شوقي', '② حافظ إبراهيم']);
    expect(restyled.stats.autoListsRemoved).toBe(2);
    expect(restyledOut.docXml).not.toContain('<w:tab');
  });

  it('syncs a mismatched .docx cleanly against the real 101-page Azhar PDF booklet with zero double numbering', async () => {
    const bookletPath = path.resolve(
      process.cwd(),
      'public/assets/aistudio/_______________________________-___________-______-_3__f5350653.pdf'
    );
    expect(fs.existsSync(bookletPath)).toBe(true);

    const pdfBuf = fs.readFileSync(bookletPath);
    const extracted = await extractDirectTextFromPdf(pdfBuf);
    expect(extracted.hasDigitalText).toBe(true);

    // Pick 12 real numbered/lettered lines from the first ~250 lines of the real PDF booklet
    const realLines = extracted.markdown
      .split(/\r?\n/)
      .map((l) => l.replace(/^#{1,6}\s+/, '').replace(/\*\*(.*?)\*\*/g, '$1').trim())
      .filter((l) => {
        if (!l || l.length < 18 || l.length > 140 || /﴿/.test(l)) return false;
        const ch = extractAllLeadingPrefixes(l);
        return ch.prefixes.length === 1 && ch.body.trim().length >= 12;
      })
      .slice(0, 12);

    expect(realLines.length).toBeGreaterThanOrEqual(8);

    // Intentionally corrupt every line in a synthetic Word doc with mismatched numbering, <w:tab/>, BiDi, stacked prefixes, and style-inherited <w:numPr>
    const corruptedParagraphsXml = realLines
      .map((line, idx) => {
        const ch = extractAllLeadingPrefixes(line);
        const bodyEsc = ch.body
          .trim()
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        if (idx % 4 === 0) {
          return `<w:p><w:pPr><w:pStyle w:val="ListNumber"/><w:bidi/></w:pPr><w:r><w:t>${idx + 1}.</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>${bodyEsc}</w:t></w:r></w:p>`;
        }
        if (idx % 4 === 1) {
          return `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>س${idx + 1}: (${idx + 1}) ${bodyEsc}</w:t></w:r></w:p>`;
        }
        if (idx % 4 === 2) {
          return `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t xml:space="preserve">\u200F-${idx + 1}\u00A0${bodyEsc}</w:t></w:r></w:p>`;
        }
        return `<w:p><w:pPr><w:bidi/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>❖ ${bodyEsc}</w:t></w:r></w:p>`;
      })
      .join('\n');

    const corruptedDocx = await buildDocxWithStyles(corruptedParagraphsXml, SAMPLE_NUMBERED_STYLES_XML);
    const synced = await syncDocxNumberingWithPdf(corruptedDocx, extracted.markdown);
    const { paragraphs, pXmlList } = await readParagraphTextsAndXml(synced.buffer);

    expect(synced.stats.matchedWithPdf).toBe(realLines.length);
    // Every synced paragraph must have AT MOST 1 prefix (ZERO double prefixes!) and ZERO active Word auto-lists
    const numberedStyles = collectNumberedStyleIds(SAMPLE_NUMBERED_STYLES_XML);
    for (let i = 0; i < paragraphs.length; i++) {
      const chain = extractAllLeadingPrefixes(paragraphs[i]);
      expect(chain.prefixes.length).toBeLessThanOrEqual(1);
      expect(paragraphHasActiveAutoList(pXmlList[i], numberedStyles)).toBe(false);
    }

    // Second pass must be 100% idempotent
    const resync = await syncDocxNumberingWithPdf(synced.buffer, extracted.markdown);
    expect(resync.stats.modifiedParagraphs).toBe(0);
  });
});
