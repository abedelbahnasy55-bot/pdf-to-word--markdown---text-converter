import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import JSZip from 'jszip';
import * as docxLib from 'docx';
import { buildDocxBinary } from '../shared/typographyDocxCore.js';
import {
  analyzeDocxForStyling,
  applyDesignerStylesToDocx,
  auditDocxPrePublish,
  inspectTemplateDocxStyles,
} from '../shared/docxStylingCore';
import {
  IDML_MIMETYPE,
  encodeIdmlStyleIdSegment,
  exportDocxToInDesignIdml,
} from '../shared/indesignIdmlCore';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docx-styling-mcp-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
});

const SAMPLE_ARABIC_BOOK_MARKDOWN = `# كتاب النحو والبلاغة الميسّر

## الوحدة الأولى: الجملة الاسمية وأحكامها

### أولاً: المبتدأ والخبر

الجملة الاسمية تتكون من ركنين أساسيين هما المبتدأ والخبر، ويأتي المبتدأ مرفوعاً دائماً.

قال تعالى: ﴿إِنَّ اللَّهَ مَعَ الصَّابِرِينَ﴾

أنا البحرُ في أحشائِهِ الدُّرُّ كامِنٌ *** فهل ساءَلُوا الغَوَّاصَ عَن صَدَفاتِي

س١: أعرب ما تحته خط في الجملة الآتية: جاء <u>الطالبُ المجتهدُ</u> إلى المعهد مبكراً.

أ) فاعل مرفوع وعلامة رفعه الضمة الظاهرة
ب) مفعول به منصوب وعلامة نصبه الفتحة
ج) خبر مرفوع وعلامة رفعه الضمة

الإجابة: (أ) فاعل مرفوع وعلامة رفعه الضمة الظاهرة.

ملاحظة هامة: يُراعى ضبط أواخر الكلمات بالتشكيل الكامل عند الإعراب.
`;

async function buildSampleDocx(): Promise<Uint8Array> {
  return buildDocxBinary(
    {
      title: 'كتاب النحو والبلاغة الميسّر',
      markdown: SAMPLE_ARABIC_BOOK_MARKDOWN,
      isRtl: true,
      direction: 'rtl',
    },
    { docx: docxLib, JSZip }
  );
}

async function buildCustomDesignerTemplate(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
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
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>Template</w:t></w:r></w:p></w:body>
</w:document>`
  );
  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="DesignerTitle">
    <w:name w:val="عنوان الكتاب المخصص"/>
    <w:rPr><w:rFonts w:cs="Amiri"/><w:szCs w:val="44"/><w:color w:val="1E3A8A"/><w:b/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="DesignerBody">
    <w:name w:val="متن النص الرئيسي"/>
    <w:rPr><w:rFonts w:cs="Sakkal Majalla"/><w:szCs w:val="28"/><w:color w:val="111827"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="DesignerQuestion">
    <w:name w:val="نص السؤال الامتحاني"/>
    <w:rPr><w:rFonts w:cs="Cairo"/><w:szCs w:val="26"/><w:b/></w:rPr>
  </w:style>
  <w:style w:type="character" w:styleId="DesignerUnderlineChar">
    <w:name w:val="تسطير الإعراب"/>
    <w:rPr><w:u w:val="single"/></w:rPr>
  </w:style>
</w:styles>`
  );
  const u8 = await zip.generateAsync({ type: 'uint8array' });
  return u8;
}

describe('Word & InDesign Semantic Styling Core + Pre-Publish QA', () => {
  it('detects semantic roles across titles, units, Quranic verses, poetry, questions, MCQ, answers, notes, and grammar underlines', async () => {
    const sampleBuf = await buildSampleDocx();
    const analysis = await analyzeDocxForStyling(sampleBuf);

    expect(analysis.nonEmptyParagraphs).toBeGreaterThanOrEqual(10);
    expect(analysis.underlineRunsCount).toBeGreaterThanOrEqual(1);
    expect(analysis.quranParagraphsCount).toBeGreaterThanOrEqual(1);
    expect(analysis.roleCounts.book_title + analysis.roleCounts.unit_heading).toBeGreaterThanOrEqual(1);
    expect(analysis.roleCounts.quran_verse).toBeGreaterThanOrEqual(1);
    expect(analysis.roleCounts.question_stem).toBeGreaterThanOrEqual(1);
    expect(analysis.roleCounts.mcq_option).toBeGreaterThanOrEqual(3);
    expect(analysis.roleCounts.answer_key).toBeGreaterThanOrEqual(1);
    expect(analysis.roleCounts.note_callout).toBeGreaterThanOrEqual(1);
  });

  it('injects real OOXML word/styles.xml, <w:pStyle>, <w:rStyle>, preserves <w:u> grammar underlines, and generates InDesign mapping guide', async () => {
    const sampleBuf = await buildSampleDocx();
    const applied = await applyDesignerStylesToDocx(sampleBuf, {
      kitId: 'azhar_exam_booklet',
      targetApp: 'indesign',
      pageFormat: 'B5',
      cleanDirectFormatting: true,
    });

    expect(applied.stats.styledParagraphs).toBeGreaterThanOrEqual(10);
    expect(applied.stats.underlineRunsPreserved).toBeGreaterThanOrEqual(1);
    expect(applied.mappingGuideText).toContain('InDesign');
    expect(applied.manifest.kitId).toBe('azhar_exam_booklet');
    expect(applied.manifest.pageFormat).toBe('B5');

    const zip = await JSZip.loadAsync(applied.buffer);
    const stylesXml = await zip.file('word/styles.xml')!.async('string');
    const docXml = await zip.file('word/document.xml')!.async('string');

    expect(stylesXml).toContain('w:styleId="PS_QuranVerse"');
    expect(stylesXml).toContain('w:styleId="PS_QuestionStem"');
    expect(stylesXml).toContain('w:styleId="PS_McqOption"');
    expect(stylesXml).toContain('w:styleId="CS_GrammarUnderline"');
    expect(docXml).toContain('<w:pStyle w:val="PS_QuestionStem"');
    expect(docXml).toContain('<w:pStyle w:val="PS_QuranVerse"');
    expect(docXml).toContain('<w:rStyle w:val="CS_GrammarUnderline"');
    expect(docXml).toContain('<w:u ');
    expect(docXml).toContain('﴿إِنَّ اللَّهَ مَعَ الصَّابِرِينَ﴾');
    expect(docXml).toContain('<w:bidi');
  });

  it('inspects custom designer .docx/.dotx templates and merges custom style IDs into styled output', async () => {
    const sampleBuf = await buildSampleDocx();
    const templateBuf = await buildCustomDesignerTemplate();

    const inspected = await inspectTemplateDocxStyles(templateBuf);
    expect(inspected.paragraphStyles.length).toBeGreaterThanOrEqual(3);
    expect(inspected.characterStyles.length).toBeGreaterThanOrEqual(1);
    expect(inspected.paragraphStyles.some((s) => s.styleId === 'DesignerTitle')).toBe(true);

    const applied = await applyDesignerStylesToDocx(sampleBuf, {
      kitId: 'editorial_book',
      templateBuffer: templateBuf,
      templateRoleMap: {
        book_title: 'DesignerTitle',
        body_text: 'DesignerBody',
        question_stem: 'DesignerQuestion',
      },
      templateCharRoleMap: {
        grammar_underline: 'DesignerUnderlineChar',
      },
    });

    const zip = await JSZip.loadAsync(applied.buffer);
    const stylesXml = await zip.file('word/styles.xml')!.async('string');
    const docXml = await zip.file('word/document.xml')!.async('string');

    expect(applied.manifest.usedCustomTemplate).toBe(true);
    expect(stylesXml).toContain('w:styleId="DesignerQuestion"');
    expect(stylesXml).toContain('w:styleId="DesignerUnderlineChar"');
    expect(docXml).toContain('<w:pStyle w:val="DesignerQuestion"');
    expect(docXml).toContain('<w:rStyle w:val="DesignerUnderlineChar"');
  });

  it('improves Pre-Publish QA readiness from unstyled DOCX to publication-ready styled DOCX', async () => {
    const rawBuf = await buildSampleDocx();
    const beforeAudit = await auditDocxPrePublish(rawBuf);

    const styled = await applyDesignerStylesToDocx(rawBuf, {
      kitId: 'editorial_book',
      targetApp: 'both',
      pageFormat: 'A4',
      cleanDirectFormatting: true,
    });
    const afterAudit = await auditDocxPrePublish(styled.buffer);

    expect(beforeAudit.totalChecks).toBe(8);
    expect(afterAudit.totalChecks).toBe(8);
    expect(afterAudit.readinessPercent).toBeGreaterThanOrEqual(beforeAudit.readinessPercent);
    expect(afterAudit.failedCount).toBe(0);
    expect(afterAudit.readinessStatus).toBe('ready');
  });

  it('is 100% idempotent on double-styling and safely expands self-closing <w:pPr/>, <w:rPr/>, <w:sectPr/>, and open/close <w:pStyle>', async () => {
    const z = new JSZip();
    z.file(
      '[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>'
    );
    z.file(
      'word/_rels/document.xml.rels',
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>'
    );
    z.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:pPr/><w:r><w:rPr/><w:t>الوحدة الأولى: النحو</w:t></w:r></w:p>
          <w:p><w:pPr><w:pStyle w:val="Normal"></w:pStyle></w:pPr><w:r><w:t>نص عادي للتحقق</w:t></w:r></w:p>
          <w:p><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>الطالب المجتهد</w:t></w:r></w:p>
          <w:p><w:r><w:rPr><w:u w:val="none"/></w:rPr><w:t>نص بلا تسطير</w:t></w:r></w:p>
          <w:sectPr/>
        </w:body>
      </w:document>`
    );

    const rawBuf = await z.generateAsync({ type: 'uint8array' });
    const pass1 = await applyDesignerStylesToDocx(rawBuf, {
      kitId: 'editorial_book',
      roleOverrides: {
        unit_heading: {
          styleId: 'PS_UnitHeading',
          styleName: 'عنوان الوحدة & <الدرس>',
        },
      },
    });
    const pass2 = await applyDesignerStylesToDocx(pass1.buffer, {
      kitId: 'editorial_book',
      roleOverrides: {
        unit_heading: {
          styleId: 'PS_UnitHeading',
          styleName: 'عنوان الوحدة & <الدرس>',
        },
      },
    });

    const outZip = await JSZip.loadAsync(pass2.buffer);
    const docXml = await outZip.file('word/document.xml')!.async('string');
    const stylesXml = await outZip.file('word/styles.xml')!.async('string');
    const ctXml = await outZip.file('[Content_Types].xml')!.async('string');
    const relsXml = await outZip.file('word/_rels/document.xml.rels')!.async('string');

    const paragraphs = docXml.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g) || [];
    for (const p of paragraphs) {
      expect((p.match(/<w:pPr\b/g) || []).length).toBeLessThanOrEqual(1);
      expect((p.match(/<w:pStyle\b/g) || []).length).toBeLessThanOrEqual(1);
    }
    const runs = docXml.match(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g) || [];
    for (const r of runs) {
      expect((r.match(/<w:rStyle\b/g) || []).length).toBeLessThanOrEqual(1);
    }

    expect(docXml).not.toMatch(/<w:sectPr\s*\/>/);
    expect(docXml).not.toMatch(/<w:rPr\b[^>]*>\s*<\/w:rPr>/);
    expect(pass2.stats.underlineRunsPreserved).toBe(1);
    expect(stylesXml).toContain('w:styleId="PS_UnitHeading"');
    expect(stylesXml).toContain('عنوان الوحدة &amp; &lt;الدرس&gt;');
    expect(ctXml).toContain('/word/styles.xml');
    expect(relsXml).toContain('styles.xml');

    const audit = await auditDocxPrePublish(pass2.buffer);
    expect(audit.readinessStatus).toBe('ready');
    expect(audit.readinessPercent).toBe(100);
  });

  it('blocks empty DOCX files with 0% readiness instead of a misleading high score', async () => {
    const z = new JSZip();
    z.file(
      'word/document.xml',
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p/></w:body></w:document>'
    );
    const emptyBuf = await z.generateAsync({ type: 'uint8array' });
    const audit = await auditDocxPrePublish(emptyBuf);

    expect(audit.readinessStatus).toBe('blocked');
    expect(audit.readinessPercent).toBe(0);
    expect(audit.checks.some((c) => c.id === 'document_has_content' && c.status === 'fail')).toBe(true);
  });

  it('classifies table headers/bodies and handles 600-paragraph stress documents quickly', async () => {
    const z = new JSZip();
    const rows: string[] = [
      '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>العمود الأول</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>قيمة الصف</w:t></w:r></w:p></w:tc></w:tr></w:tbl>',
    ];
    for (let i = 0; i < 600; i++) {
      rows.push(`<w:p><w:r><w:t>فقرة اختبار رقم ${i + 1} للتأكد من سرعة وثبات المعالجة.</w:t></w:r></w:p>`);
    }
    z.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${rows.join('')}<w:sectPr/></w:body></w:document>`
    );
    const bigBuf = await z.generateAsync({ type: 'uint8array' });
    const applied = await applyDesignerStylesToDocx(bigBuf, { kitId: 'editorial_book' });

    expect(applied.stats.styledParagraphs).toBe(602);
    expect(applied.stats.roleCounts.table_header).toBe(1);
    expect(applied.stats.roleCounts.table_body).toBe(1);
  });
});

describe('Adobe InDesign IDML (.idml) Direct Package Export Engine', () => {
  it('builds a valid IDML archive with uncompressed mimetype first, exact Paragraph/Character Styles, RTL composer, Quranic script, and grammar underlines', async () => {
    const sampleBuf = await buildSampleDocx();
    const exported = await exportDocxToInDesignIdml(sampleBuf, {
      kitId: 'azhar_exam_booklet',
      pageFormat: 'B5',
      cleanDirectFormatting: true,
      documentName: 'نموذج_امتحان_أزهري',
    });

    // Verify raw ZIP local file header: first entry MUST be uncompressed (method 0x0000) "mimetype"
    const raw = Buffer.from(exported.idmlBuffer);
    expect(raw.subarray(0, 4).toString('hex')).toBe('504b0304');
    const compressionMethod = raw.readUInt16LE(8);
    const firstNameLen = raw.readUInt16LE(26);
    const firstEntryName = raw.subarray(30, 30 + firstNameLen).toString('utf8');
    expect(compressionMethod).toBe(0);
    expect(firstEntryName).toBe('mimetype');

    const idmlZip = await JSZip.loadAsync(exported.idmlBuffer);
    const files = Object.keys(idmlZip.files);
    expect(files).toContain('mimetype');
    expect(files).toContain('META-INF/container.xml');
    expect(files).toContain('designmap.xml');
    expect(files).toContain('Resources/Graphic.xml');
    expect(files).toContain('Resources/Fonts.xml');
    expect(files).toContain('Resources/Styles.xml');
    expect(files).toContain('Resources/Preferences.xml');
    expect(files).toContain('MasterSpreads/MasterSpread_u101.xml');
    expect(files).toContain('Spreads/Spread_u100.xml');
    expect(files).toContain('Stories/Story_u200.xml');
    expect(files).toContain('XML/Tags.xml');
    expect(files).toContain('XML/BackingStory.xml');

    const mimetypeText = await idmlZip.file('mimetype')!.async('string');
    expect(mimetypeText).toBe(IDML_MIMETYPE);

    const stylesXml = await idmlZip.file('Resources/Styles.xml')!.async('string');
    const prefsXml = await idmlZip.file('Resources/Preferences.xml')!.async('string');
    const storyXml = await idmlZip.file('Stories/Story_u200.xml')!.async('string');
    const graphicXml = await idmlZip.file('Resources/Graphic.xml')!.async('string');
    const fontsXml = await idmlZip.file('Resources/Fonts.xml')!.async('string');

    // Exact Paragraph & Character Style definitions with Arabic World-Ready Composer
    expect(stylesXml).toContain('Self="ParagraphStyle/PS_QuranVerse"');
    expect(stylesXml).toContain('Self="ParagraphStyle/PS_QuestionStem"');
    expect(stylesXml).toContain('Self="ParagraphStyle/PS_McqOption"');
    expect(stylesXml).toContain('Self="CharacterStyle/CS_GrammarUnderline"');
    expect(stylesXml).toContain('Underline="true"');
    expect(stylesXml).toContain('Composer="$ID/HL Composer"');
    expect(stylesXml).toContain('ParagraphDirection="RightToLeftDirection"');

    // Page geometry for B5 (498.898pt x 708.661pt) + RightToLeft page binding
    expect(prefsXml).toContain('PageWidth="498.898"');
    expect(prefsXml).toContain('PageHeight="708.661"');
    expect(prefsXml).toContain('PageBinding="RightToLeft"');

    // Story matches Paragraph & Character Styles 1:1 and preserves verbatim Quran + grammar underline
    expect(storyXml).toContain('AppliedParagraphStyle="ParagraphStyle/PS_QuranVerse"');
    expect(storyXml).toContain('AppliedParagraphStyle="ParagraphStyle/PS_QuestionStem"');
    expect(storyXml).toContain('AppliedCharacterStyle="CharacterStyle/CS_GrammarUnderline"');
    expect(storyXml).toContain('﴿إِنَّ اللَّهَ مَعَ الصَّابِرِينَ﴾');
    expect(storyXml).toContain('الطالبُ المجتهدُ');

    // Colors and Fonts are registered
    expect(graphicXml).toContain('Color/Hex_');
    expect(fontsXml).toContain('FontFamily="Amiri"');
    expect(fontsXml).toContain('FontFamily="Cairo"');

    expect(exported.idmlStats.pageFormat).toBe('B5');
    expect(exported.idmlStats.paragraphStylesDefined).toBe(16);
    expect(exported.idmlStats.characterStylesDefined).toBe(5);
    expect(exported.idmlStats.underlineRunsExported).toBeGreaterThanOrEqual(1);
    expect(exported.idmlStats.quranParagraphsExported).toBeGreaterThanOrEqual(1);
    expect(exported.idmlStats.rtlDirection).toBe(true);
  });

  it('matches custom designer template styles, encodes special XML/path characters in Arabic style names, and exports native InDesign tables', async () => {
    const z = new JSZip();
    z.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:r><w:t>الوحدة الأولى: الجداول</w:t></w:r></w:p>
          <w:p><w:r><w:t>س١: أعرب ما تحته خط: جاء </w:t></w:r><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>محمدٌ</w:t></w:r></w:p>
          <w:tbl>
            <w:tr><w:tc><w:p><w:r><w:t>المصطلح</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>الإعراب</w:t></w:r></w:p></w:tc></w:tr>
            <w:tr><w:tc><w:p><w:r><w:t>الفاعل</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>مرفوع دائماً</w:t></w:r></w:p></w:tc></w:tr>
          </w:tbl>
          <w:sectPr/>
        </w:body>
      </w:document>`
    );
    const docxWithTable = await z.generateAsync({ type: 'uint8array' });
    const templateBuf = await buildCustomDesignerTemplate();

    const exported = await exportDocxToInDesignIdml(docxWithTable, {
      kitId: 'editorial_book',
      pageFormat: 'A4',
      templateBuffer: templateBuf,
      templateRoleMap: {
        question_stem: 'DesignerQuestion',
      },
      templateCharRoleMap: {
        grammar_underline: 'DesignerUnderlineChar',
      },
      roleOverrides: {
        unit_heading: {
          styleId: 'PS_UnitHeading',
          styleName: 'عنوان: الوحدة / 1 & <جديد>',
        },
      },
    });

    const idmlZip = await JSZip.loadAsync(exported.idmlBuffer);
    const stylesXml = await idmlZip.file('Resources/Styles.xml')!.async('string');
    const storyXml = await idmlZip.file('Stories/Story_u200.xml')!.async('string');

    // Custom template styles match 1:1 in IDML Styles.xml & Story_u200.xml
    expect(stylesXml).toContain('Name="نص السؤال الامتحاني"');
    expect(storyXml).toContain('AppliedParagraphStyle="ParagraphStyle/نص السؤال الامتحاني"');
    expect(stylesXml).toContain('Name="تسطير الإعراب"');
    expect(storyXml).toContain('AppliedCharacterStyle="CharacterStyle/تسطير الإعراب"');

    // Special chars (: / & < >) are safely encoded in Self and XML-escaped in attributes
    const encodedUnitSegment = encodeIdmlStyleIdSegment('عنوان: الوحدة / 1 & <جديد>');
    expect(encodedUnitSegment).toContain('%3a');
    expect(encodedUnitSegment).toContain('%2f');
    expect(stylesXml).toContain('Name="عنوان: الوحدة / 1 &amp; &lt;جديد&gt;"');
    expect(storyXml).toContain('عنوان%3a الوحدة %2f 1 &amp; &lt;جديد&gt;');

    // Native InDesign Table & Cells exported with RTL TableDirection
    expect(exported.idmlStats.tablesExported).toBe(1);
    expect(exported.idmlStats.tableCellsExported).toBe(4);
    expect(storyXml).toContain('<Table ');
    expect(storyXml).toContain('TableDirection="RightToLeftDirection"');
    expect(storyXml).toContain('HeaderRowCount="1"');
    expect(storyXml).toContain('ColumnCount="2"');
    expect(storyXml).toContain('<Content>المصطلح</Content>');
    expect(storyXml).toContain('<Content>مرفوع دائماً</Content>');
  });
});

describe('MCP Server v3.7.0 Offline Word/InDesign Styling, Direct IDML & Pre-Publish Parity (stdio JSON-RPC)', () => {
  it('executes inspect_docx_styles, inspect_template_styles, apply_docx_styles (with .idml inside delivery ZIP), export_indesign_idml, and audit_pre_publish offline', async () => {
    const workDir = makeTempDir();
    const samplePath = path.join(workDir, 'book_raw.docx');
    const templatePath = path.join(workDir, 'designer_template.docx');
    const styledOutPath = path.join(workDir, 'book_styled.docx');
    const idmlOutPath = path.join(workDir, 'book_direct.idml');

    fs.writeFileSync(samplePath, Buffer.from(await buildSampleDocx()));
    fs.writeFileSync(templatePath, Buffer.from(await buildCustomDesignerTemplate()));

    const requests = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'inspect_docx_styles',
          arguments: { docx_path: samplePath },
        },
      },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'inspect_template_styles',
          arguments: { template_path: templatePath },
        },
      },
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'apply_docx_styles',
          arguments: {
            docx_path: samplePath,
            output_path: styledOutPath,
            kit_id: 'editorial_book',
            target_app: 'indesign',
            page_format: 'B5',
            clean_direct_formatting: true,
            create_delivery_zip: true,
          },
        },
      },
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'audit_pre_publish',
          arguments: { docx_path: styledOutPath },
        },
      },
      {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'export_indesign_idml',
          arguments: {
            docx_path: samplePath,
            output_path: idmlOutPath,
            kit_id: 'azhar_exam_booklet',
            page_format: 'B5',
            template_path: templatePath,
          },
        },
      },
    ];

    const scriptPath = path.resolve(process.cwd(), 'scripts', 'mcp-server.js');
    const child = execFile(process.execPath, [scriptPath], {
      env: {
        ...process.env,
        CONVERTER_SERVER_URL: 'http://127.0.0.1:59999',
        GEMINI_API_KEY: '',
      },
      timeout: 25000,
    });

    child.stdin!.write(requests.map((r) => JSON.stringify(r)).join('\n') + '\n');
    child.stdin!.end();

    let stdout = '';
    child.stdout!.on('data', (chunk) => {
      stdout += String(chunk);
    });

    await new Promise<void>((resolve, reject) => {
      child.on('exit', (code) => {
        if (code === 0 || code === null) resolve();
        else reject(new Error(`MCP exited with code ${code}`));
      });
      child.on('error', reject);
    });

    const responses = stdout
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => JSON.parse(l));

    const inspectResp = JSON.parse(responses.find((r) => r.id === 2).result.content[0].text);
    expect(inspectResp.nonEmptyParagraphs).toBeGreaterThanOrEqual(10);
    expect(inspectResp.underlineRunsCount).toBeGreaterThanOrEqual(1);

    const tplResp = JSON.parse(responses.find((r) => r.id === 3).result.content[0].text);
    expect(tplResp.paragraphStyles.some((s: any) => s.styleId === 'DesignerTitle')).toBe(true);

    const applyResp = JSON.parse(responses.find((r) => r.id === 4).result.content[0].text);
    expect(applyResp.status).toBe('completed');
    expect(fs.existsSync(styledOutPath)).toBe(true);
    expect(applyResp.deliveryZipPath).toBeTruthy();
    expect(fs.existsSync(applyResp.deliveryZipPath)).toBe(true);

    const deliveryZip = await JSZip.loadAsync(fs.readFileSync(applyResp.deliveryZipPath));
    expect(Object.keys(deliveryZip.files)).toContain('book_styled.docx');
    expect(Object.keys(deliveryZip.files)).toContain('book_raw_InDesign.idml');
    expect(Object.keys(deliveryZip.files)).toContain('InDesign_Style_Map.txt');
    expect(Object.keys(deliveryZip.files)).toContain('style_manifest.json');
    expect(Object.keys(deliveryZip.files)).toContain('pre_publish_qa_report.json');

    const bundledIdmlBytes = await deliveryZip.file('book_raw_InDesign.idml')!.async('uint8array');
    const bundledIdmlZip = await JSZip.loadAsync(bundledIdmlBytes);
    expect(await bundledIdmlZip.file('mimetype')!.async('string')).toBe(IDML_MIMETYPE);
    expect(await bundledIdmlZip.file('Stories/Story_u200.xml')!.async('string')).toContain(
      'AppliedParagraphStyle="ParagraphStyle/PS_QuranVerse"'
    );

    const auditResp = JSON.parse(responses.find((r) => r.id === 5).result.content[0].text);
    expect(auditResp.totalChecks).toBe(8);
    expect(auditResp.failedCount).toBe(0);
    expect(auditResp.readinessStatus).toBe('ready');

    const idmlResp = JSON.parse(responses.find((r) => r.id === 6).result.content[0].text);
    expect(idmlResp.status).toBe('completed');
    expect(fs.existsSync(idmlOutPath)).toBe(true);
    expect(idmlResp.idmlStats.pageFormat).toBe('B5');
    expect(idmlResp.idmlStats.paragraphStylesDefined).toBeGreaterThanOrEqual(10);
    const directIdmlZip = await JSZip.loadAsync(fs.readFileSync(idmlOutPath));
    expect(await directIdmlZip.file('mimetype')!.async('string')).toBe(IDML_MIMETYPE);
    expect(await directIdmlZip.file('Resources/Styles.xml')!.async('string')).toContain(
      'Name="تسطير الإعراب"'
    );
  });
});
