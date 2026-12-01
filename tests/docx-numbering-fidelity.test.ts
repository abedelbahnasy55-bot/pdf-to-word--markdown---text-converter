import { describe, it, expect } from 'vitest';
import * as docx from 'docx';
import JSZip from 'jszip';
import {
  explodeMultipleChoicesCore,
  normalizeExamPoetryAndAyahFormattingCore,
  stripMarkdownNumberingCore,
} from '../shared/arabicPipelineCore.js';
import { buildDocxBinary } from '../shared/typographyDocxCore.js';
import {
  stripAllNumberingFromDocx,
  syncDocxNumberingWithPdf,
  restyleDocxNumbering,
} from '../shared/docxNumberingCore.js';
import {
  buildUnifiedTranscriptionSystemPrompt,
  buildUnifiedTranscriptionUserPrompt,
} from '../shared/transcriptionPrompt.js';

async function extractDocumentXml(bytes: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file('word/document.xml')?.async('text');
  return xml || '';
}

function extractParagraphPlainTexts(docXml: string): string[] {
  const out: string[] = [];
  const pMatches = docXml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
  for (const p of pMatches) {
    const texts = [...p.matchAll(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((m) =>
      m[1]
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
    );
    const joined = texts.join('').trim();
    if (joined) out.push(joined);
  }
  return out;
}

describe('Exact PDF-to-Word Numbering Fidelity & Poetry Preservation', () => {
  it('enforces exact original numbering and separate poetry couplets in unified transcription prompts', () => {
    const sys = buildUnifiedTranscriptionSystemPrompt();
    const usr = buildUnifiedTranscriptionUserPrompt({ fileName: 'arabic_exam.pdf' });

    expect(sys).toContain('① ② ③ ④');
    expect(sys).toContain('[السؤال الثالث]:');
    expect(sys).toContain('NEVER invent');
    expect(sys).toContain('NEVER merge two poetry couplets onto one line');
    expect(usr).toContain('100% EXACT NUMBERING FIDELITY');
    expect(usr).toContain('① ② ③ ④');
  });

  it('explodes glued circled multiple-choice options vertically without mutating ① ② ③ ④ into (أ)(ب)(ج)(د)', () => {
    const input =
      '① أحمد شوقي   ② أحمد محرم.   ③ محمود سامي البارودي.   ④ إيليا أبو ماضي.';
    const exploded = explodeMultipleChoicesCore(input);
    const lines = exploded.split('\n').map((l) => l.trim()).filter(Boolean);

    expect(lines).toEqual([
      '① أحمد شوقي',
      '② أحمد محرم.',
      '③ محمود سامي البارودي.',
      '④ إيليا أبو ماضي.',
    ]);
    expect(exploded).not.toContain('(أ)');
    expect(exploded).not.toContain('(ب)');
  });

  it('splits speaker intro glued to a poetry couplet and preserves 2 separate couplets in Word DOCX', async () => {
    const examMarkdown = [
      '[السؤال الثالث]:',
      'أ ) قال الشاعر:   ترب الفتى حتى إذا تم أمره   ***   دهته كما رب البهيمة جازر',
      'لها ترة في كل حي وما لها   ***   على طول ما تجني على الخلق واتر',
      '١- تخيّر الإجابة الصحيحة مما يلي:',
      'أ ) قائل البيتين السابقين:',
      '① أحمد شوقي   ② أحمد محرم.   ③ محمود سامي البارودي.   ④ إيليا أبو ماضي.',
      'ب) معنى (ترب الفتى):',
      'أعرب ما تحته خط: <u>الفتى</u>',
    ].join('\n');

    const normalized = normalizeExamPoetryAndAyahFormattingCore(
      explodeMultipleChoicesCore(examMarkdown)
    );
    expect(normalized).toContain('أ ) قال الشاعر:\nترب الفتى حتى إذا تم أمره   ***   دهته كما رب البهيمة جازر');

    const docxBytes = await buildDocxBinary(
      {
        title: '',
        markdown: examMarkdown,
        isRtl: true,
        numberingMode: 'preserve_source',
      },
      { docx, JSZip }
    );
    const docXml = await extractDocumentXml(docxBytes);
    const paragraphs = extractParagraphPlainTexts(docXml);

    // Exact source numbering preserved verbatim (zero invented س٥:, zero (أ) substitution for ①)
    expect(paragraphs.some((p) => p.includes('[السؤال الثالث]:'))).toBe(true);
    expect(paragraphs.some((p) => p.startsWith('١-') && p.includes('تخيّر الإجابة الصحيحة'))).toBe(true);
    expect(paragraphs.some((p) => p.startsWith('①') && p.includes('أحمد شوقي'))).toBe(true);
    expect(paragraphs.some((p) => p.startsWith('②') && p.includes('أحمد محرم'))).toBe(true);
    expect(paragraphs.some((p) => p.startsWith('③') && p.includes('محمود سامي البارودي'))).toBe(true);
    expect(paragraphs.some((p) => p.startsWith('④') && p.includes('إيليا أبو ماضي'))).toBe(true);
    expect(docXml).not.toContain('س٥:');

    // Both poetry couplets rendered as 2 separate rows inside a borderless poetry table (never merged onto 1 line)
    const tableRows = docXml.match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g) || [];
    expect(tableRows.length).toBe(2);
    expect(tableRows[0]).toContain('ترب الفتى حتى إذا تم أمره');
    expect(tableRows[0]).toContain('دهته كما رب البهيمة جازر');
    expect(tableRows[1]).toContain('لها ترة في كل حي وما لها');
    expect(tableRows[1]).toContain('على طول ما تجني على الخلق واتر');

    // Grammar underline preserved as OOXML <w:u>
    expect(docXml).toMatch(/<w:u\b/);
  });

  it('supports strip_all numberingMode on buildDocxBinary while preserving Quranic verses and underlines', async () => {
    const md = [
      '[السؤال الثالث]:',
      '١- أعرب ما تحته خط في قوله تعالى: ﴿قُلْ هُوَ اللَّهُ أَحَدٌ ١﴾',
      'أ ) قائل البيتين السابقين:',
      '① أحمد شوقي',
      '② أحمد محرم.',
      '<u>الفتى</u> فاعل مرفوع',
    ].join('\n');

    const strippedMd = stripMarkdownNumberingCore(md);
    expect(strippedMd).not.toContain('١-');
    expect(strippedMd).not.toContain('①');
    expect(strippedMd).not.toContain('②');
    expect(strippedMd).toContain('﴿قُلْ هُوَ اللَّهُ أَحَدٌ ١﴾');
    expect(strippedMd).toContain('<u>الفتى</u>');

    const docxBytes = await buildDocxBinary(
      {
        title: '',
        markdown: md,
        isRtl: true,
        numberingMode: 'strip_all',
      },
      { docx, JSZip }
    );
    const docXml = await extractDocumentXml(docxBytes);
    const paragraphs = extractParagraphPlainTexts(docXml);

    expect(paragraphs.some((p) => p === 'أحمد شوقي')).toBe(true);
    expect(paragraphs.some((p) => p === 'أحمد محرم.')).toBe(true);
    expect(paragraphs.some((p) => p.includes('﴿قُلْ هُوَ اللَّهُ أَحَدٌ ١﴾'))).toBe(true);
    expect(docXml).not.toContain('①');
    expect(docXml).not.toContain('②');
    expect(docXml).toMatch(/<w:u\b/);
  });
});

describe('Direct OOXML Word (.docx) Numbering Stripper, PDF Sync & Restyler Engine', () => {
  async function createSyntheticDocx(bodyParagraphsXml: string): Promise<Uint8Array> {
    const baseBytes = await buildDocxBinary(
      {
        title: '',
        markdown: 'placeholder',
        isRtl: true,
      },
      { docx, JSZip }
    );
    const zip = await JSZip.loadAsync(baseBytes);
    const xml = await zip.file('word/document.xml')!.async('text');
    const replaced = xml.replace(
      /<w:body>[\s\S]*?<w:sectPr/,
      `<w:body>${bodyParagraphsXml}<w:sectPr`
    );
    zip.file('word/document.xml', replaced);
    return await zip.generateAsync({ type: 'uint8array' });
  }

  it('strips Word native <w:numPr> auto-numbering and split-run text prefixes while preserving underlines and Quran', async () => {
    const syntheticBody = [
      // Word auto-numbered paragraph (<w:numPr>)
      `<w:p><w:pPr><w:bidi/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>أعرب كلمة </w:t></w:r><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>الفتى</w:t></w:r></w:p>`,
      // Split-run prefix (`١` + `- ` + body)
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>١</w:t></w:r><w:r><w:t xml:space="preserve">- </w:t></w:r><w:r><w:t>تخيّر الإجابة الصحيحة مما يلي:</w:t></w:r></w:p>`,
      // Circled choice
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t xml:space="preserve">① أحمد شوقي</w:t></w:r></w:p>`,
      // Standalone orphan prefix (`س٥:`)
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>س٥:</w:t></w:r></w:p>`,
      // Standalone Quranic verse (must remain untouched!)
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>﴿قُلْ هُوَ اللَّهُ أَحَدٌ ١﴾</w:t></w:r></w:p>`,
    ].join('');

    const inputDocx = await createSyntheticDocx(syntheticBody);
    const res = await stripAllNumberingFromDocx(inputDocx);
    const outXml = await extractDocumentXml(res.buffer);
    const outParas = extractParagraphPlainTexts(outXml);

    expect(res.stats.autoListsRemoved).toBe(1);
    expect(res.stats.removedOrphans).toBe(1);
    expect(outXml).not.toContain('<w:numPr');
    expect(outXml).toContain('<w:u w:val="single"/>');
    expect(outParas).toEqual([
      'أعرب كلمة الفتى',
      'تخيّر الإجابة الصحيحة مما يلي:',
      'أحمد شوقي',
      '﴿قُلْ هُوَ اللَّهُ أَحَدٌ ١﴾',
    ]);
  });

  it('repairs a mismatched Word (.docx) file back to 100% exact PDF numbering (reproducing user screenshot case)', async () => {
    // Mismatched Word doc reproducing every single defect from the user's uploaded screenshot:
    const brokenWordBody = [
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>السؤال الثالث</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>(أ) قال الشاعر:</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>س٥:</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>تخيّر الإجابة الصحيحة مما يلي:</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>(أ) قائل البيتين السابقين:</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>(أ) أحمد شوقي</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>(ب) أحمد محرم.</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>(ج) محمود سامي البارودي.</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>(د) إيليا أبو ماضي.</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>(ب) معنى (</w:t></w:r><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>ترب الفتى</w:t></w:r><w:r><w:t>):</w:t></w:r></w:p>`,
    ].join('');

    // Exact source PDF text matching user's original PDF screenshot:
    const originalPdfText = [
      '[السؤال الثالث]:',
      'أ ) قال الشاعر:',
      '١- تخيّر الإجابة الصحيحة مما يلي:',
      'أ ) قائل البيتين السابقين:',
      '① أحمد شوقي   ② أحمد محرم.   ③ محمود سامي البارودي.   ④ إيليا أبو ماضي.',
      'ب) معنى (ترب الفتى):',
    ].join('\n');

    const inputDocx = await createSyntheticDocx(brokenWordBody);
    const res = await syncDocxNumberingWithPdf(inputDocx, originalPdfText);
    const outXml = await extractDocumentXml(res.buffer);
    const outParas = extractParagraphPlainTexts(outXml);

    expect(res.stats.removedOrphans).toBe(1); // Orphan `س٥:` deleted!
    expect(res.stats.autoListsRemoved).toBe(1); // Conflicting Word `<w:numPr>` removed!
    expect(outXml).not.toContain('س٥:');
    expect(outXml).not.toContain('<w:numPr');
    expect(outXml).toContain('<w:u w:val="single"/>'); // Underline preserved!

    expect(outParas).toEqual([
      '[السؤال الثالث]:',
      'أ ) قال الشاعر:',
      '١- تخيّر الإجابة الصحيحة مما يلي:',
      'أ ) قائل البيتين السابقين:',
      '① أحمد شوقي',
      '② أحمد محرم.',
      '③ محمود سامي البارودي.',
      '④ إيليا أبو ماضي.',
      'ب) معنى (ترب الفتى):',
    ]);
  });

  it('restyles numbering to circled digits and flattens Word <w:numPr> auto-lists into static text', async () => {
    const bodyWithAutoList = [
      `<w:p><w:pPr><w:bidi/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="5"/></w:numPr></w:pPr><w:r><w:t>أحمد شوقي</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="5"/></w:numPr></w:pPr><w:r><w:t>أحمد محرم</w:t></w:r></w:p>`,
    ].join('');

    const inputDocx = await createSyntheticDocx(bodyWithAutoList);

    const flattened = await restyleDocxNumbering(inputDocx, 'flatten_auto_lists');
    const flatXml = await extractDocumentXml(flattened.buffer);
    expect(flatXml).not.toContain('<w:numPr');
    expect(extractParagraphPlainTexts(flatXml)).toEqual(['١- أحمد شوقي', '٢- أحمد محرم']);

    const circled = await restyleDocxNumbering(flattened.buffer, 'circled');
    const circledXml = await extractDocumentXml(circled.buffer);
    expect(extractParagraphPlainTexts(circledXml)).toEqual(['① أحمد شوقي', '② أحمد محرم']);
  });
});
