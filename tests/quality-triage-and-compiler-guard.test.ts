import { describe, it, expect } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  isPageDigitalCleanCore,
  evaluateDocumentDigitalCoverage,
  detectRepeatedPageBanners,
} from '../shared/pdfTriageCore';
import { extractDirectTextFromPdf } from '../server/services/directPdfExtractor';
import {
  buildDeterministicPlan,
  deterministicExtractFromChunk,
  assembleCompilationDocument,
  applyCompilerVerbatimGuard,
} from '../shared/smartCompilerCore';
import { StrictQAGatesEngine } from '../src/utils/strictQAGatesEngine';
import { getRecommendedPagesPerChunk } from '../src/utils/pdfChunker';

describe('PDF Triage, Watermark/Mojibake Rejection & Hybrid Page Coverage', () => {
  it('rejects 16-page archive-watermarked scanned Arabic exam PDFs so they route to Vision OCR', () => {
    const pages = Array.from({ length: 16 }, (_, i) =>
      `azhry_archive\nt.me/azhry_archive\n${i + 1}\nالنحو 2017 د1`
    );
    const coverage = evaluateDocumentDigitalCoverage(pages);
    expect(coverage.hasAnyDigitalPage).toBe(false);
    expect(coverage.isFullyDigital).toBe(false);
    expect(coverage.cleanPageNumbers).toEqual([]);
    expect(coverage.scannedPageNumbers.length).toBe(16);
  });

  it('rejects partial cover-only text in a 50-page scanned booklet (prevents silent truncation to cover-only words)', () => {
    const coverPages = [
      'بوكليت المرشد في الأدب والنصوص للصف الثالث الثانوي الأزهرية طبعة ٢٠٢٦ مراجعة نهائية شاملة',
      'فهرس المحتويات: القسم العلمي والقسم الأدبي وامتحانات الأعوام السابقة من ٢٠١٥ إلى ٢٠٢٥',
    ];
    const scannedPages = Array.from({ length: 48 }, (_, i) => `بوابة مولانا t.me/bawabtmwlana\n${i + 3}`);
    const coverage = evaluateDocumentDigitalCoverage([...coverPages, ...scannedPages]);

    expect(coverage.hasAnyDigitalPage).toBe(true);
    expect(coverage.cleanPageNumbers).toEqual([1, 2]);
    expect(coverage.scannedPageNumbers.length).toBe(48);
    expect(coverage.isFullyDigital).toBe(false);
  });

  it('detects repeated identical archive stamps, mojibake, and PUA glyph soup cleanly', () => {
    const repeated = detectRepeatedPageBanners([
      'أرشيف قناة النحو التعليمية\n1',
      'أرشيف قناة النحو التعليمية\n2',
      'أرشيف قناة النحو التعليمية\n3',
      'أرشيف قناة النحو التعليمية\n4',
    ]);
    expect(isPageDigitalCleanCore('أرشيف قناة النحو التعليمية\n3', repeated)).toBe(false);
    expect(isPageDigitalCleanCore('Ø§Ù„Ù†Ø­Ùˆ Ø§Ù„Ø¹Ø±Ø¨ÙŠ ÙˆØ§Ù„Ø£Ø¯Ø¨ Ø§Ù„Ø£Ø²Ù‡Ø±ÙŠ', repeated)).toBe(false);
    expect(isPageDigitalCleanCore('\uE001\uE002\uE003\uE004'.repeat(12))).toBe(false);
  });

  it('extractDirectTextFromPdf accurately isolates digital vs scanned pages on a hybrid PDF', async () => {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

    // Page 1: genuine digital prose
    const p1 = pdfDoc.addPage([595, 842]);
    p1.drawText('Lesson 1: Arabic Syntax and Grammar Examination Guide for High School Students.', {
      x: 50,
      y: 760,
      size: 12,
      font,
    });
    // Page 2: image/scanned blank + watermark only
    const p2 = pdfDoc.addPage([595, 842]);
    p2.drawText('CamScanner Page 2', { x: 50, y: 760, size: 10, font });

    const bytes = Buffer.from(await pdfDoc.save());
    const directRes = await extractDirectTextFromPdf(bytes);

    expect(directRes.totalPages).toBe(2);
    expect(directRes.hasDigitalText).toBe(true);
    expect(directRes.isFullyDigital).toBe(false);
    expect(directRes.cleanPageNumbers).toEqual([1]);
    expect(directRes.scannedPageNumbers).toEqual([2]);
    expect(directRes.digitalPagesByNumber[1]).toContain('Lesson 1');
    expect(directRes.digitalPagesByNumber[2]).toBeUndefined();
  });

  it('rejects scrambled legacy ToUnicode CMap Arabic text layers (extended glyphs, floating diacritics, glued digits, or cipher words)', () => {
    const scrambledWithExtGlyphs =
      '1ّ)حٌ منٛذجٞ الَتخاْات ايكسإٓ ايهسِٜ يًجا١ْٜٛ األشٖس١َٜٔ عا 2000ّ إيٞ عا 2015 2) أض١ً٦ٖا١َ عًٞ ضٛزتٞ ايبكس٠ٚآٍ عُسإ. 3)املتػابٗاتيفضٛز٠ ايبكس٠ فكط . ٚٳدٻ نځثٹريٷَٿٔٵ أٌڇځٖٵ ايهٹتٳابٹ';
    expect(isPageDigitalCleanCore(scrambledWithExtGlyphs)).toBe(false);

    const pureStandardCmapCipher =
      'حُ مُنْذَجَ التَخَالَاتِ ايكسِا إيهسِ يَجا الأَلشسِ عا إِي عا أضِلِها عَلي ضوزتي ايبكس وَآل عُسان املتغابِهات يفضوزة فكط بَنين ضوزتين يبكس أضِلِها شَول ايبكس أَلنَابُ يَسدُّونَكَ عَمَّا لَكُم قَولُكَ أَهْلِيهِمْ دَخَلُوا خَارِجُونَ';
    expect(isPageDigitalCleanCore(pureStandardCmapCipher)).toBe(false);

    const legitimateQuranAndExam =
      'السؤال الأول: قال تعالى: ﴿يَرْفَعِ اللَّهُ الَّذِينَ آمَنُوا مِنكُمْ وَالَّذِينَ أُوتُوا الْعِلْمَ دَرَجَاتٍ﴾. اختر الإجابة الصحيحة مما بين القوسين في النحو والبلاغة والتفسير.';
    expect(isPageDigitalCleanCore(legitimateQuranAndExam)).toBe(true);
  });

  it('detects and strips repeated academy/archive banners longer than 95 characters across multi-page PDFs', async () => {
    const longBanner =
      '# أكاديمية _ المصطفى _ للعلوم _ الشرعية # يلا _ نفرم _ المنهج # للتواصل _ معها \\ 01011041461 _ 01003332613';
    expect(longBanner.length).toBeGreaterThan(95);

    const pages = [
      `${longBanner}\n1`,
      `${longBanner}\n2`,
      `${longBanner}\n3`,
      `${longBanner}\n4`,
    ];
    const repeated = detectRepeatedPageBanners(pages);
    expect(repeated.size).toBe(1);
    expect(isPageDigitalCleanCore(`${longBanner}\n3`, repeated)).toBe(false);

    const { stripRepeatedBannerLines } = await import('../shared/pdfTriageCore');
    const cleaned = stripRepeatedBannerLines(`${longBanner}\nالسؤال الأول: ما حكم الصلاة؟`, repeated);
    expect(cleaned).toBe('السؤال الأول: ما حكم الصلاة؟');
  });

  it('keeps Vision OCR chunk batch size conservative even in maximum_savings mode', () => {
    expect(getRecommendedPagesPerChunk(16, 'maximum_savings')).toBeLessThanOrEqual(4);
    expect(getRecommendedPagesPerChunk(352, 'maximum_savings')).toBeLessThanOrEqual(4);
  });
});

describe('Smart Compiler Studio Preservation & Verbatim Quality Guards', () => {
  it('preserves grammar reading passages with <u> underlines, *** poetry, and أولاً sections in questions_only & exams_only', () => {
    const examMd = `## امتحان الثانوية الأزهرية 2017 - الدور الأول علمي
أولاً: النحو
اقرأ القطعة الآتية ثم أجب:
إن <u>المعلمين</u> يبذلون جهداً عظيماً في بناء العقول، فكن <u>مخلصاً</u> في طلب العلم.
س١: أعرب ما تحته خط في القطعة السابقة؟

ثانياً: الأدب والنصوص
قال الشاعر:
قِفَا نَبْكِ مِنْ ذِكْرَى حَبِيبٍ وَمَنْزِلِ   ***   بِسِقْطِ اللِّوَى بَيْنَ الدَّخُولِ فَحَوْمَلِ
س٢: اشرح البيت السابق مبيناً جمال التعبير؟`;

    const dir = {
      sourceId: 'src-exam',
      sourceTitle: 'بوكلت النحو والأدب',
      include: true,
      extractionMode: 'questions_only' as const,
      targetKeywords: ['أسئلة'],
      targetYears: [],
      targetUnits: [],
      rationale: '',
    };

    const block = deterministicExtractFromChunk(examMd, dir, 'بوكلت النحو والأدب', 0, '');
    expect(block.markdown).toContain('أولاً: النحو');
    expect(block.markdown).toContain('<u>المعلمين</u>');
    expect(block.markdown).toContain('<u>مخلصاً</u>');
    expect(block.markdown).toContain('قِفَا نَبْكِ مِنْ ذِكْرَى حَبِيبٍ وَمَنْزِلِ   ***   بِسِقْطِ اللِّوَى بَيْنَ الدَّخُولِ فَحَوْمَلِ');
    expect(block.markdown).toContain('س١: أعرب ما تحته خط');
    expect(block.markdown).toContain('س٢: اشرح البيت السابق');
  });

  it('keeps distinct same-year exam branches (الدور الأول علمي vs الدور الثاني أدبي) separated under by_exam_year', () => {
    const bookletMd = `## امتحان النحو 2017 الدور الأول علمي
س١: ما شروط إعمال اسم الفاعل؟

## امتحان النحو 2017 الدور الثاني أدبي
س١: مثل لما يأتي في جملة مفيدة: منادى مبني على الضم.`;

    const catalog = [
      {
        id: 'booklet-1',
        title: 'بوكلت النحو',
        fileName: 'nahw_booklet.pdf',
        totalPages: 2,
        wordCount: 50,
        detectedYears: ['2017'],
        outline: [],
        sampleSnippet: '',
      },
    ];

    const plan = buildDeterministicPlan('اجمع الامتحانات مرتبة حسب السنوات', 'preserve_across_exams', catalog);
    const block = deterministicExtractFromChunk(bookletMd, plan.sourceDirectives[0], 'بوكلت النحو', 0, '');
    const assembled = assembleCompilationDocument(plan, [block]);

    expect(assembled.sectionCount).toBe(2);
    expect(assembled.markdown).toContain('امتحان النحو 2017 الدور الأول علمي');
    expect(assembled.markdown).toContain('امتحان النحو 2017 الدور الثاني أدبي');
    expect(assembled.markdown).toContain('ما شروط إعمال اسم الفاعل؟');
    expect(assembled.markdown).toContain('منادى مبني على الضم');
  });

  it('applyCompilerVerbatimGuard rejects AI outputs that drop underlines, poetry, or truncate exam text', () => {
    const fallbackBlock = {
      sourceId: 's1',
      sourceTitle: 'امتحان النحو',
      chunkIndex: 0,
      sectionLabel: 'امتحان 2017',
      yearHint: '2017',
      itemsCount: 3,
      markdown: [
        '## امتحان 2017',
        'س١: أعرب ما تحته خط: إن <u>العلم</u> نورٌ وقال تعالى ﴿وَقُل رَّبِّ زِدْنِي عِلْمًا﴾.',
        'قِفَا نَبْكِ مِنْ ذِكْرَى حَبِيبٍ   ***   بِسِقْطِ اللِّوَى بَيْنَ الدَّخُولِ',
        'س٢: بين نوع المنادى في الجملة السابقة؟',
        'س٣: استخرج بدلاً مطابقاً واضبطه بالشكل الكامل؟',
      ].join('\n'),
    };
    const directive = {
      sourceId: 's1',
      sourceTitle: 'امتحان النحو',
      include: true,
      extractionMode: 'questions_only' as const,
      targetKeywords: [],
      targetYears: [],
      targetUnits: [],
      rationale: '',
    };

    // Case 1: AI dropped <u> underline tag
    const lostUnderline = applyCompilerVerbatimGuard({
      parsed: {
        hasMatch: true,
        itemsCount: 3,
        extractedMarkdown: fallbackBlock.markdown.replace(/<\/?u>/g, ''),
      },
      fallbackBlock,
      directive,
      sourceTitle: 'امتحان النحو',
      chunkIndex: 0,
    });
    expect(lostUnderline.usedGuard).toBe(true);
    expect(lostUnderline.reason).toBe('lost_underlines');
    expect(lostUnderline.block.markdown).toContain('<u>العلم</u>');

    // Case 2: AI truncated / summarized with "... إلخ"
    const truncated = applyCompilerVerbatimGuard({
      parsed: {
        hasMatch: true,
        itemsCount: 1,
        extractedMarkdown: '## امتحان 2017\nس١: أعرب العلم... إلخ',
      },
      fallbackBlock,
      directive,
      sourceTitle: 'امتحان النحو',
      chunkIndex: 0,
    });
    expect(truncated.usedGuard).toBe(true);
    expect(truncated.block.markdown).toBe(fallbackBlock.markdown);
  });

  it('StrictQAGatesEngine leaves LaTeX math braces intact while converting Arabic {Quranic} braces', () => {
    const input = 'المعادلة $\\frac{x+1}{y+2} = 5$ وقوله تعالى {وَقُل رَّبِّ زِدْنِي عِلْمًا}.';
    const report = StrictQAGatesEngine.auditAndRepair(input);
    expect(report.repairedText).toContain('\\frac{x+1}{y+2}');
    expect(report.repairedText).toContain('﴿وَقُل رَّبِّ زِدْنِي عِلْمًا﴾');
  });
});
