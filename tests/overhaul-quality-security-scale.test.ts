import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import express from 'express';
import * as docx from 'docx';
import JSZip from 'jszip';
import { describe, it, expect, afterEach } from 'vitest';
import {
  parseArabicPoetryLineCore,
  normalizeBracketsAndPunctuationCore,
  runStrictQAGatesCore,
} from '../shared/arabicPipelineCore.js';
import { buildDocxBinary } from '../shared/typographyDocxCore.js';
import { AdminAuthManager } from '../server/adminAuth';
import { registerGovernanceRoutes } from '../server/governanceManager';
import { registerBackgroundJobRoutes } from '../server/backgroundJobManager';
import {
  sanitizeMarkdownOutput,
  validateUploadedFileSignature,
} from '../server/utils/errorLogger';

const tempDirs: string[] = [];

afterEach(() => {
  delete process.env.ADMIN_ACCESS_CODE;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
});

describe('Microscopic Arabic Conversion Quality: Poetry, Brackets & KaTeX Guards', () => {
  it('parses Arabic poetry couplets across separators, verse numbers, and bold wrappers while rejecting prose/questions', () => {
    const p1 = parseArabicPoetryLineCore('قِفا نَبكِ مِن ذِكرى حَبيبٍ وَمَنزِلِ *** بِسِقطِ اللِوى بَينَ الدَخولِ فَحَومَلِ');
    expect(p1).toEqual({
      right: 'قِفا نَبكِ مِن ذِكرى حَبيبٍ وَمَنزِلِ',
      left: 'بِسِقطِ اللِوى بَينَ الدَخولِ فَحَومَلِ',
      divider: '***',
      verseNumber: undefined,
    });

    const p2 = parseArabicPoetryLineCore('١- **أَلا لَيتَ الشَبابَ يَعودُ يَومًا ◈ فَأُخبِرَهُ بِما فَعَلَ المَشيبُ**');
    expect(p2).toEqual({
      right: '**أَلا لَيتَ الشَبابَ يَعودُ يَومًا**',
      left: '**فَأُخبِرَهُ بِما فَعَلَ المَشيبُ**',
      divider: '◈',
      verseNumber: '١-',
    });

    const p3 = parseArabicPoetryLineCore('(٢) وَما نَيلُ المَطالِبِ بِالتَمَنّي ... وَلَكِن تُؤخَذُ الدُنيا غِلابا');
    expect(p3).toEqual({
      right: 'وَما نَيلُ المَطالِبِ بِالتَمَنّي',
      left: 'وَلَكِن تُؤخَذُ الدُنيا غِلابا',
      divider: '✦',
      verseNumber: '(٢)',
    });

    // Must NOT misclassify exam questions, fill-in-the-blanks, or Quranic verses
    expect(parseArabicPoetryLineCore('س١: أكمل ما يلي ... ثم أعرب ما تحته خط؟')).toBeNull();
    expect(parseArabicPoetryLineCore('قال تعالى: ﴿قُلْ هُوَ اللَّهُ أَحَدٌ﴾ ... سورة الإخلاص')).toBeNull();
    expect(parseArabicPoetryLineCore('أكمل الفراغ التالي: ذهب الطالب ...... إلى المدرسة')).toBeNull();
  });

  it('renders Arabic poetry in DOCX using refined ✦ divider and verse numbers without literal *** tokens', async () => {
    const md = [
      '# قصيدة مختارة',
      '',
      '١- قِفا نَبكِ مِن ذِكرى حَبيبٍ وَمَنزِلِ *** بِسِقطِ اللِوى بَينَ الدَخولِ فَحَومَلِ',
      '٢- أَلا لَيتَ الشَبابَ يَعودُ يَومًا ◈ فَأُخبِرَهُ بِما فَعَلَ المَشيبُ',
    ].join('\n');

    const docxBuf = await buildDocxBinary(
      {
        title: 'قصيدة مختارة',
        markdown: md,
        isRtl: true,
        fontProfile: 'academic_editorial',
      },
      { docx, JSZip }
    );

    const zip = await JSZip.loadAsync(docxBuf);
    const docXml = await zip.file('word/document.xml')!.async('string');
    expect(docXml).toContain('✦');
    expect(docXml).toContain('◈');
    expect(docXml).toContain('قِفا نَبكِ');
    expect(docXml).not.toContain('***');
  });

  it('repairs mismatched brackets and Arabic {ayah} braces while preserving KaTeX math and JSON/code blocks intact', () => {
    const input = [
      'قال تعالى: {قل هو الله أحد} وقوله: ﴿الله الصمد ) في السورة .',
      '',
      'العبارة: « العلم نور » و ( النجاح ثمرة الاجتهاد ) .',
      '',
      'المعادلة الرياضية: $\\frac{x^2 + 1}{y - 3} = \\text{القيمة}$',
      '',
      '$$\\sum_{i=1}^{n} {x_i} = 100$$',
      '',
      '```json',
      '{ "العربية": "قيمة محفوظة" }',
      '```',
    ].join('\n');

    const normalized = normalizeBracketsAndPunctuationCore(input);
    expect(normalized).toContain('﴿قل هو الله أحد﴾');
    expect(normalized).toContain('﴿الله الصمد﴾');
    expect(normalized).toContain('«العلم نور»');
    expect(normalized).toContain('(النجاح ثمرة الاجتهاد)');
    expect(normalized).toContain('$\\frac{x^2 + 1}{y - 3} = \\text{القيمة}$');
    expect(normalized).toContain('$$\\sum_{i=1}^{n} {x_i} = 100$$');
    expect(normalized).toContain('{ "العربية": "قيمة محفوظة" }');

    const qa = runStrictQAGatesCore(input);
    expect(qa.repairedText).toContain('﴿قل هو الله أحد﴾');
    expect(qa.repairedText).toContain('$\\frac{x^2 + 1}{y - 3} = \\text{القيمة}$');
    expect(qa.repairedText).toContain('{ "العربية": "قيمة محفوظة" }');
  });
});

describe('Security Hardening: Admin Auth, Rate Limiting, Magic Bytes & Output Sanitization', () => {
  it('enforces dedicated AdminAuthManager on /api/admin/* with first-run setup, login lockout, and X-Admin-Session verification', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-auth-poc-'));
    tempDirs.push(tmpRoot);

    const app = express();
    app.use(express.json());
    const adminAuth = new AdminAuthManager(path.join(tmpRoot, '.jobs'));
    adminAuth.registerRoutes(app);
    registerGovernanceRoutes(app, tmpRoot, adminAuth);

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // 1. Unauthenticated /api/admin/overview is denied (401)
      const unauth = await fetch(`${baseUrl}/api/admin/overview`);
      expect(unauth.status).toBe(401);
      const unauthJson = (await unauth.json()) as any;
      expect(unauthJson.adminAuthRequired).toBe(true);

      // 2. First-run setup creates scrypt-hashed password and issues adminToken
      const setupRes = await fetch(`${baseUrl}/api/admin/auth/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'AdminStrongPassword!2026' }),
      });
      expect(setupRes.status).toBe(200);
      const setupJson = (await setupRes.json()) as any;
      expect(setupJson.authenticated).toBe(true);
      expect(typeof setupJson.adminToken).toBe('string');

      // 3. Re-calling setup when already configured is blocked (409)
      const secondSetup = await fetch(`${baseUrl}/api/admin/auth/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'AnotherPassword!2026' }),
      });
      expect(secondSetup.status).toBe(409);

      // 4. Authenticated request with X-Admin-Session succeeds on /api/admin/overview
      const okOverview = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { 'X-Admin-Session': setupJson.adminToken },
      });
      expect(okOverview.status).toBe(200);
      const overviewJson = (await okOverview.json()) as any;
      expect(overviewJson.success).toBe(true);

      // 5. Brute-force wrong login attempts lock out with 429 + Retry-After after 5 failures
      for (let i = 0; i < 5; i++) {
        const badLogin = await fetch(`${baseUrl}/api/admin/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: `wrong-pass-${i}` }),
        });
        expect(badLogin.status).toBe(401);
      }
      const lockedRes = await fetch(`${baseUrl}/api/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'AdminStrongPassword!2026' }),
      });
      expect(lockedRes.status).toBe(429);
      expect(Number(lockedRes.headers.get('retry-after'))).toBeGreaterThan(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('strips active XSS payloads from Markdown while preserving safe <u> underline tags, and validates uploaded file magic bytes', () => {
    const dirty =
      'أعرب ما تحته خط: <u>الطالب</u> مجتهد.<script>alert(1)</script><img src=x onerror=alert(2)>[link](javascript:alert(3))';
    const clean = sanitizeMarkdownOutput(dirty);
    expect(clean).toContain('<u>الطالب</u>');
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onerror=');
    expect(clean).not.toContain('javascript:');

    // Magic bytes: valid PDF vs spoofed script renamed to .pdf
    expect(
      validateUploadedFileSignature(Buffer.from('%PDF-1.7\n'), 'doc.pdf', 'application/pdf').valid
    ).toBe(true);
    expect(
      validateUploadedFileSignature(
        Buffer.from('<html><script>evil()</script></html>'),
        'fake.pdf',
        'application/pdf'
      ).valid
    ).toBe(false);
  });
});

describe('Multi-User Tenant Isolation, Page Range & SSE Direct Listening', () => {
  it('isolates background jobs per clientId, rejects spoofed uploads, and streams SSE snapshots on /api/jobs/stream', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'jobs-tenant-sse-'));
    tempDirs.push(tmpRoot);

    const app = express();
    app.use(express.json());
    const adminAuth = new AdminAuthManager(path.join(tmpRoot, '.jobs'));
    adminAuth.registerRoutes(app);
    const manager = registerBackgroundJobRoutes(app, tmpRoot, () => ({} as any), adminAuth);

    // Seed a completed job owned by user_alpha on disk
    const jobsDir = path.join(tmpRoot, '.jobs');
    const jobId = 'job_alpha_001';
    const jobDir = path.join(jobsDir, jobId);
    fs.mkdirSync(jobDir, { recursive: true });
    fs.writeFileSync(
      path.join(jobDir, 'meta.json'),
      JSON.stringify({
        id: jobId,
        fileName: 'alpha-book.pdf',
        title: 'كتاب ألفا',
        mimeType: 'application/pdf',
        fileSize: 2048,
        direction: 'rtl',
        pageRange: { startPage: 2, endPage: 5 },
        status: 'completed',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        totalPages: 4,
        completedPages: 4,
        digitalPages: 4,
        ocrPages: 0,
        percentage: 100,
        etaSeconds: 0,
        currentPhaseLabel: 'مكتمل',
        clientId: 'usr_alpha_tenant',
      })
    );
    fs.writeFileSync(
      path.join(jobDir, 'result.json'),
      JSON.stringify({
        title: 'كتاب ألفا',
        markdown: 'نص صفحة محمية للمستخدم ألفا.',
        plainText: 'نص صفحة محمية للمستخدم ألفا.',
        textDirection: 'rtl',
        hasArabicText: true,
        totalPages: 4,
      })
    );

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // 1. User Alpha sees their own job & pageRange
      const alphaList = await fetch(`${baseUrl}/api/jobs`, {
        headers: { 'X-Client-Id': 'usr_alpha_tenant' },
      });
      expect(alphaList.status).toBe(200);
      const alphaJson = (await alphaList.json()) as any;
      expect(alphaJson.jobs).toHaveLength(1);
      expect(alphaJson.jobs[0].id).toBe(jobId);
      expect(alphaJson.jobs[0].pageRange).toEqual({ startPage: 2, endPage: 5 });

      // 2. User Beta sees 0 jobs and gets 404 when trying to read/delete Alpha's job
      const betaList = await fetch(`${baseUrl}/api/jobs`, {
        headers: { 'X-Client-Id': 'usr_beta_tenant' },
      });
      const betaJson = (await betaList.json()) as any;
      expect(betaJson.jobs).toHaveLength(0);

      const betaDetail = await fetch(`${baseUrl}/api/jobs/${jobId}`, {
        headers: { 'X-Client-Id': 'usr_beta_tenant' },
      });
      expect(betaDetail.status).toBe(404);

      const betaDelete = await fetch(`${baseUrl}/api/jobs/${jobId}`, {
        method: 'DELETE',
        headers: { 'X-Client-Id': 'usr_beta_tenant' },
      });
      expect(betaDelete.status).toBe(404);

      // 3. Spoofed PDF upload (invalid magic bytes) is rejected with 400
      const form = new FormData();
      form.append('file', new Blob(['NOT_A_PDF_SCRIPT'], { type: 'application/pdf' }), 'spoof.pdf');
      const spoofRes = await fetch(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: { 'X-Client-Id': 'usr_alpha_tenant' },
        body: form,
      });
      expect(spoofRes.status).toBe(400);

      // 4. SSE Direct Listening (/api/jobs/stream) sends initial tenant-scoped snapshot event
      const controller = new AbortController();
      const sseRes = await fetch(`${baseUrl}/api/jobs/stream`, {
        headers: { 'X-Client-Id': 'usr_alpha_tenant' },
        signal: controller.signal,
      });
      expect(sseRes.status).toBe(200);
      expect(sseRes.headers.get('content-type')).toContain('text/event-stream');
      const reader = sseRes.body!.getReader();
      const firstChunk = await reader.read();
      const text = new TextDecoder().decode(firstChunk.value);
      expect(text).toContain('event: jobs_snapshot');
      expect(text).toContain(jobId);
      controller.abort();
      await reader.cancel().catch(() => {});
    } finally {
      manager.shutdown();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
