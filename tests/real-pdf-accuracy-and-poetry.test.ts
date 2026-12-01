import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect } from 'vitest';
import * as docx from 'docx';
import JSZip from 'jszip';
import { parseArabicPoetryLineCore } from '../shared/arabicPipelineCore.js';
import { extractDirectTextFromPdf } from '../server/services/directPdfExtractor.js';
import { buildDocxBinary } from '../shared/typographyDocxCore.js';
import { GovernanceManager } from '../server/governanceManager.js';
import { AdminAuthManager } from '../server/adminAuth.js';

const REAL_AZHAR_PDF_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/_______________________________-___________-______-_3__f5350653.pdf'
);

describe('Real-world Arabic poetry detection & HarfBuzz PDF extraction regressions', () => {
  it('rejects Azhar exam headers, metadata lines, dates, and fill-in-the-blank prose in parseArabicPoetryLineCore', () => {
    const nonPoetryLines = [
      'بوكليت امتحانات السنين السابقة — أدب ونصوص ومطالعة — القسم الأدبي',
      '١- الامتحان التجريبي — القسم الأدبي — ٢٠٢٦م',
      '٢- الدور الأول — القسم الأدبي — ٢٠٢٥م (١٤٤٦هـ)',
      'الزمان: ساعتان — الشهادة الثانوية الأزهرية',
      '٢) شارك الشيخ ... محمد علي مراحل تطوير وبناء نهضة مصر الحديثة.',
      '٤) يعد الشيخ ... أحد أهم رموز التجديد ...',
      'الغرض من النداء في البيت السابق ... والغرض من الاستفهام ...',
      'حاول الإمام «محمد عبده» إصلاح أساليب ... بما كان يقدمه من نماذج وبما كان يلفت إليه',
      'انتقل البارودي بالعاطفة من البرود والجفاف إلى ... وحافظت الموسيقى عنده... على',
    ];

    for (const line of nonPoetryLines) {
      expect(parseArabicPoetryLineCore(line), `Unexpected poetry match for: ${line}`).toBeNull();
    }

    // Genuine classical poetry couplets must still match cleanly
    const validCouplet = parseArabicPoetryLineCore(
      'علقت من مدحه حبلا أعز به   ***   في يوم لا عز بالأنساب واللحم.'
    );
    expect(validCouplet).not.toBeNull();
    expect(validCouplet?.right).toBe('علقت من مدحه حبلا أعز به');
    expect(validCouplet?.left).toBe('في يوم لا عز بالأنساب واللحم.');

    const validSoftCouplet = parseArabicPoetryLineCore(
      '(٢) وَما نَيلُ المَطالِبِ بِالتَمَنّي ... وَلَكِن تُؤخَذُ الدُنيا غِلابا'
    );
    expect(validSoftCouplet).not.toBeNull();
    expect(validSoftCouplet?.verseNumber).toBe('(٢)');
  });

  it('extracts the real 101-page Azhar PDF with zero Latin-1 phantom glyphs, clean Arabic words, genuine poetry, and valid DOCX', async () => {
    if (!fs.existsSync(REAL_AZHAR_PDF_PATH)) {
      return;
    }
    const pdfBuffer = fs.readFileSync(REAL_AZHAR_PDF_PATH);
    const extracted = await extractDirectTextFromPdf(pdfBuffer);

    expect(extracted.totalPages).toBe(101);
    expect(extracted.hasDigitalText).toBe(true);
    expect(extracted.cleanPageNumbers.length).toBeGreaterThanOrEqual(99);

    const md = extracted.markdown;

    // Zero HarfBuzz Latin-1 CMap corruption artifacts across all 101 pages
    const latin1Artifacts = md.match(/[\u00C0-\u00FF\u0152\u0153†‡•¦]/g) || [];
    expect(latin1Artifacts.length).toBe(0);

    // Zero-width Arabic runs stay in exact logical RTL order without displacement or inversion
    expect(md).toContain('مبكرًا قبل العصر الحديث');
    expect(md).toContain('تَخَيَّر الإجابة الصحيحة');
    expect(md).toContain('أبرز شعراء مدرسة (الديوان)');
    expect(md).toContain('وبِم تأثروا؟');
    expect(md).toContain('كلٌّ منهما');
    expect(md).toContain('الجبرتي');
    expect(md).toContain('قدسية النغم');

    // Genuine centered poetry couplets detected with zero soft-match false positives on headers/blanks
    const lines = md.split('\n');
    let explicitPoetryCount = 0;
    const softPoetryHits: string[] = [];
    for (const line of lines) {
      const parsed = parseArabicPoetryLineCore(line);
      if (parsed) {
        if (parsed.divider === '***') explicitPoetryCount++;
        else softPoetryHits.push(line);
      }
    }
    expect(explicitPoetryCount).toBeGreaterThanOrEqual(90);
    expect(softPoetryHits).toEqual([]);
    expect(md).toContain('علقت من مدحه حبلا أعز به   ***   في يوم لا عز بالأنساب واللحم.');

    // End-to-end calibrated bilingual RTL Word (.docx) binary generation succeeds cleanly
    const docxBinary = await buildDocxBinary(
      {
        title: 'بوكليت امتحانات السنين السابقة',
        markdown: extracted.digitalPagesByNumber[10] || md.slice(0, 8000),
        isRtl: true,
      },
      { docx, JSZip }
    );
    expect(docxBinary.byteLength).toBeGreaterThan(5000);
    // Valid ZIP/DOCX magic bytes "PK"
    expect(docxBinary[0]).toBe(0x50);
    expect(docxBinary[1]).toBe(0x4b);
  }, 30_000);

  it('boots GovernanceManager and AdminAuthManager cleanly from an empty .jobs directory', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-boot-studio-'));
    try {
      const gov = new GovernanceManager(tmpRoot, { seedPrePublishArchive: false });
      const admin = new AdminAuthManager(path.join(tmpRoot, '.jobs'));

      const policy = gov.evaluatePolicy({
        clientId: 'test_client_boot',
        ip: '127.0.0.1',
        userAgent: 'Vitest',
        deviceLabel: 'Vitest',
        fromExplicitHeader: true,
      });
      expect(policy.siteEnabled).toBe(true);
      expect(policy.conversionsEnabled).toBe(true);
      expect(typeof admin.isConfigured()).toBe('boolean');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
