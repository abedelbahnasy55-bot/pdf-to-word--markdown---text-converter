import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import express from 'express';
import { describe, it, expect, afterEach } from 'vitest';
import {
  GovernanceManager,
  registerGovernanceRoutes,
} from '../server/governanceManager';
import { registerBackgroundJobRoutes } from '../server/backgroundJobManager';
import { registerTeamAuth } from '../server/teamAuth';
import {
  apiCorsMiddleware,
  securityHeadersMiddleware,
} from '../server/middleware/errorHandlers';
import { buildDashboardMetrics } from '../src/components/admin/dashboardMetrics';
import { collectHistoricalSyncPayloads } from '../src/utils/historySyncHelper';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
});

describe('GovernanceManager Persistence, User Controls & Telemetry', () => {
  it('tracks users, updates conversion lifecycle without duplicate counts, and enforces IP-matched blocks', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-unit-'));
    tempDirs.push(tmpRoot);

    const manager = new GovernanceManager(tmpRoot);
    const userA = {
      clientId: 'usr_alpha111',
      ip: '203.0.113.10',
      userAgent: 'Mozilla/5.0 Chrome/125.0 Windows NT 10.0',
      deviceLabel: 'Chrome · Windows',
      fromExplicitHeader: true,
    };
    const userB = {
      clientId: 'usr_incognito222',
      ip: '203.0.113.10',
      userAgent: 'Mozilla/5.0 Chrome/125.0 Windows NT 10.0',
      deviceLabel: 'Chrome · Windows',
      fromExplicitHeader: true,
    };

    manager.touchUser(userA, true);

    // Lifecycle update by jobId: started -> completed updates 1 log row cleanly
    manager.recordConversionEvent({
      jobId: 'job_test_1',
      clientId: userA.clientId,
      ip: userA.ip,
      deviceLabel: userA.deviceLabel,
      fileName: 'كتاب النحو.pdf',
      fileSize: 2_048_000,
      operation: 'background-job',
      status: 'started',
      pagesCount: 0,
      startedAt: Date.now() - 3000,
    });
    manager.recordConversionEvent({
      jobId: 'job_test_1',
      clientId: userA.clientId,
      ip: userA.ip,
      deviceLabel: userA.deviceLabel,
      fileName: 'كتاب النحو.pdf',
      fileSize: 2_048_000,
      operation: 'background-job',
      status: 'completed',
      pagesCount: 42,
      wordsCount: 8500,
      charsCount: 49000,
      extractionMethod: 'direct_digital_extraction',
      durationMs: 3100,
    });

    const overview1 = manager.getAdminOverview();
    expect(overview1.logs.length).toBe(1);
    expect(overview1.summary.totalConversions).toBe(1);
    expect(overview1.summary.completedConversions).toBe(1);
    expect(overview1.summary.totalPagesConverted).toBe(42);
    expect(overview1.users[0].totalPagesConverted).toBe(42);
    expect(overview1.users[0].todayPages).toBe(42);

    // Restrict userA from site with custom message AND block matching IP
    manager.updateUserControls(userA.clientId, {
      displayName: 'مستخدم اختبار',
      accessMode: 'block_site',
      customBlockMessage: 'تم إيقاف دخولك مؤقتاً لحين مراجعة الإدارة.',
      blockMatchingIpToo: true,
    });

    // Reload fresh manager from disk to verify atomic persistence
    const reloaded = new GovernanceManager(tmpRoot);
    const policyA = reloaded.evaluatePolicy(userA);
    expect(policyA.siteEnabled).toBe(false);
    expect(policyA.conversionsEnabled).toBe(false);
    expect(policyA.siteBlockMessage).toBe('تم إيقاف دخولك مؤقتاً لحين مراجعة الإدارة.');

    // Incognito browser from same IP is also caught by blockMatchingIpToo
    const policyB = reloaded.evaluatePolicy(userB);
    expect(policyB.siteEnabled).toBe(false);
    expect(policyB.matchedByIp).toBe(true);
    expect(policyB.siteBlockMessage).toBe('تم إيقاف دخولك مؤقتاً لحين مراجعة الإدارة.');

    // Another IP remains completely unaffected
    const policyC = reloaded.evaluatePolicy({
      clientId: 'usr_other333',
      ip: '198.51.100.77',
      userAgent: 'Safari',
      deviceLabel: 'Safari · iOS',
      fromExplicitHeader: true,
    });
    expect(policyC.siteEnabled).toBe(true);
    expect(policyC.conversionsEnabled).toBe(true);
  });

  it('enforces daily page quota and supports quota reset', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-quota-'));
    tempDirs.push(tmpRoot);
    const manager = new GovernanceManager(tmpRoot);

    manager.updateSiteControls({
      globalLimits: {
        dailyPageQuotaPerUser: 50,
      },
    });

    const user = {
      clientId: 'usr_quota1',
      ip: '198.51.100.5',
      userAgent: 'Chrome',
      deviceLabel: 'Chrome · Linux',
      fromExplicitHeader: true,
    };

    manager.recordConversionEvent({
      clientId: user.clientId,
      ip: user.ip,
      deviceLabel: user.deviceLabel,
      fileName: 'part1.pdf',
      operation: 'client-pipeline',
      status: 'completed',
      pagesCount: 55,
    });

    const denied = manager.checkActionAllowed(user, 'convert', { fileName: 'part2.pdf' });
    expect(denied.allowed).toBe(false);
    expect(denied.blockScope).toBe('quota');

    manager.updateUserControls(user.clientId, { resetTodayQuota: true });
    const allowedAgain = manager.checkActionAllowed(user, 'convert', { fileName: 'part2.pdf' });
    expect(allowedAgain.allowed).toBe(true);
  });
});

describe('Governance HTTP Enforcement & Admin API', () => {
  it('enforces global pause, per-user conversion/site blocks, and feature toggles while keeping /api/admin/* open', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-http-'));
    tempDirs.push(tmpRoot);

    const app = express();
    app.use(securityHeadersMiddleware);
    app.use('/api', apiCorsMiddleware);
    app.use(express.json());
    registerTeamAuth(app, tmpRoot);
    registerGovernanceRoutes(app, tmpRoot);

    // Dummy downstream handlers matching real endpoints
    app.post('/api/convert-pdf', (_req, res) => res.json({ success: true, data: {} }));
    app.post('/api/extract-direct-pdf', (_req, res) => res.json({ success: true, data: {} }));
    app.post('/api/export-docx', (_req, res) => res.json({ success: true }));
    app.post('/api/compiler/plan', (_req, res) => res.json({ success: true }));

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // 1. Visitor checks policy and registers presence
      const policyRes1 = await fetch(`${baseUrl}/api/client/policy`, {
        headers: {
          'X-Client-Id': 'usr_student01',
          'X-Client-Device': encodeURIComponent('Chrome · Windows'),
        },
      });
      expect(policyRes1.status).toBe(200);
      const policyBody1 = (await policyRes1.json()) as any;
      expect(policyBody1.policy.siteEnabled).toBe(true);
      expect(policyBody1.policy.conversionsEnabled).toBe(true);

      // 2. Admin pauses all conversions globally with a custom message
      const pauseRes = await fetch(`${baseUrl}/api/admin/controls`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversionsEnabled: false,
          conversionsPausedMessage: 'تم إيقاف التحويل مؤقتاً بواسطة المشرف حتى الساعة 5 مساءً.',
          featureFlags: {
            allowDocxExport: false,
          },
        }),
      });
      expect(pauseRes.status).toBe(200);

      // Blocked conversion returns 403 with exact custom admin message
      const convBlocked = await fetch(`${baseUrl}/api/convert-pdf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': 'usr_student01',
        },
        body: JSON.stringify({ filename: 'test.pdf', pdfBase64: 'AAAA' }),
      });
      expect(convBlocked.status).toBe(403);
      const convBlockedJson = (await convBlocked.json()) as any;
      expect(convBlockedJson.blocked).toBe(true);
      expect(convBlockedJson.error).toBe(
        'تم إيقاف التحويل مؤقتاً بواسطة المشرف حتى الساعة 5 مساءً.'
      );

      // Blocked DOCX export returns 403
      const docxBlocked = await fetch(`${baseUrl}/api/export-docx`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': 'usr_student01',
        },
        body: JSON.stringify({ markdown: 'hi' }),
      });
      expect(docxBlocked.status).toBe(403);

      // 3. Re-enable conversions & DOCX, then block only usr_student01 from conversions
      await fetch(`${baseUrl}/api/admin/controls`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversionsEnabled: true,
          siteEnabled: false,
          siteDisabledMessage: 'الموقع مغلق للصيانة العامة.',
          featureFlags: { allowDocxExport: true },
        }),
      });

      // Even with global site lock active, /api/admin/overview & /api/admin/controls remain accessible
      const adminOverviewRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { 'X-Client-Id': 'usr_student01' },
      });
      expect(adminOverviewRes.status).toBe(200);
      const overviewJson = (await adminOverviewRes.json()) as any;
      expect(overviewJson.summary.blockedAttempts).toBeGreaterThanOrEqual(2);
      expect(overviewJson.logs.some((l: any) => l.status === 'blocked')).toBe(true);

      // Unlock site, apply block_site to usr_student01 specifically
      await fetch(`${baseUrl}/api/admin/controls`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteEnabled: true }),
      });
      await fetch(`${baseUrl}/api/admin/users/usr_student01`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessMode: 'block_site',
          customBlockMessage: 'تم إغلاق الموقع عن حسابك لمخالفة التعليمات.',
        }),
      });

      const blockedUserPolicyRes = await fetch(`${baseUrl}/api/client/policy`, {
        headers: { 'X-Client-Id': 'usr_student01' },
      });
      const blockedUserPolicy = (await blockedUserPolicyRes.json()) as any;
      expect(blockedUserPolicy.policy.siteEnabled).toBe(false);
      expect(blockedUserPolicy.policy.siteBlockMessage).toBe(
        'تم إغلاق الموقع عن حسابك لمخالفة التعليمات.'
      );

      // Different user still works normally
      const healthyRes = await fetch(`${baseUrl}/api/extract-direct-pdf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': 'usr_student02',
        },
        body: JSON.stringify({ filename: 'book.pdf', pdfBase64: 'AAAA' }),
      });
      expect(healthyRes.status).toBe(200);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('AdminDashboardTab Recharts Metrics Builder', () => {
  it('computes continuous daily series, top users ranking, and success rates accurately', () => {
    const fixedNow = new Date('2026-11-19T12:00:00.000Z').getTime();
    const oneDayMs = 86_400_000;

    const metrics = buildDashboardMetrics({
      windowDays: 7,
      topUsersSort: 'conversions',
      now: fixedNow,
      summary: {
        totalUsers: 2,
        onlineRecentlyCount: 1,
        blockedUsersCount: 0,
        totalConversions: 5,
        completedConversions: 3,
        failedConversions: 1,
        blockedAttempts: 1,
        totalPagesConverted: 45,
        todayConversions: 2,
        todayPages: 25,
      },
      users: [
        {
          clientId: 'u_top',
          displayName: 'أحمد',
          adminNote: '',
          firstSeenAt: fixedNow - 3 * oneDayMs,
          lastSeenAt: fixedNow,
          lastIp: '1.1.1.1',
          knownIps: ['1.1.1.1'],
          userAgent: 'Chrome',
          deviceLabel: 'Chrome · Windows',
          accessMode: 'active',
          customBlockMessage: '',
          customDailyPageLimit: 0,
          blockMatchingIpToo: false,
          totalConversions: 3,
          completedConversions: 2,
          failedConversions: 1,
          blockedAttempts: 0,
          totalPagesConverted: 15,
          lastFileName: 'b.pdf',
          lastActivityAt: fixedNow,
          todayConversions: 1,
          todayPages: 5,
        },
        {
          clientId: 'u_heavy_pages',
          displayName: 'فاطمة',
          adminNote: '',
          firstSeenAt: fixedNow - oneDayMs,
          lastSeenAt: fixedNow,
          lastIp: '2.2.2.2',
          knownIps: ['2.2.2.2'],
          userAgent: 'Safari',
          deviceLabel: 'Safari · macOS',
          accessMode: 'active',
          customBlockMessage: '',
          customDailyPageLimit: 0,
          blockMatchingIpToo: false,
          totalConversions: 2,
          completedConversions: 1,
          failedConversions: 0,
          blockedAttempts: 1,
          totalPagesConverted: 30,
          lastFileName: 'book.pdf',
          lastActivityAt: fixedNow,
          todayConversions: 1,
          todayPages: 20,
        },
      ],
      logs: [
        {
          id: 'l1',
          clientId: 'u_top',
          ip: '1.1.1.1',
          deviceLabel: 'Chrome · Windows',
          fileName: 'a.pdf',
          fileSize: 1000,
          mimeType: 'application/pdf',
          operation: 'direct-extract',
          status: 'completed',
          pagesCount: 10,
          wordsCount: 500,
          charsCount: 3000,
          extractionMethod: 'direct_digital_extraction',
          durationMs: 900,
          startedAt: fixedNow - 2 * oneDayMs,
        },
        {
          id: 'l2',
          clientId: 'u_top',
          ip: '1.1.1.1',
          deviceLabel: 'Chrome · Windows',
          fileName: 'b.pdf',
          fileSize: 1000,
          mimeType: 'application/pdf',
          operation: 'convert-pdf',
          status: 'failed',
          pagesCount: 0,
          wordsCount: 0,
          charsCount: 0,
          extractionMethod: 'ocr_batches',
          durationMs: 1200,
          startedAt: fixedNow - oneDayMs,
        },
        {
          id: 'l3',
          clientId: 'u_top',
          ip: '1.1.1.1',
          deviceLabel: 'Chrome · Windows',
          fileName: 'c.pdf',
          fileSize: 1000,
          mimeType: 'application/pdf',
          operation: 'convert-pdf',
          status: 'completed',
          pagesCount: 5,
          wordsCount: 200,
          charsCount: 1200,
          extractionMethod: 'ocr_batches',
          durationMs: 1500,
          startedAt: fixedNow,
        },
        {
          id: 'l4',
          clientId: 'u_heavy_pages',
          ip: '2.2.2.2',
          deviceLabel: 'Safari · macOS',
          fileName: 'book.pdf',
          fileSize: 5000,
          mimeType: 'application/pdf',
          operation: 'background-job',
          status: 'completed',
          pagesCount: 30,
          wordsCount: 4000,
          charsCount: 22000,
          extractionMethod: 'hybrid_digital_ocr',
          durationMs: 5000,
          startedAt: fixedNow,
        },
        {
          id: 'l5',
          clientId: 'u_heavy_pages',
          ip: '2.2.2.2',
          deviceLabel: 'Safari · macOS',
          fileName: 'huge.pdf',
          fileSize: 999999,
          mimeType: 'application/pdf',
          operation: 'convert-pdf',
          status: 'blocked',
          pagesCount: 0,
          wordsCount: 0,
          charsCount: 0,
          extractionMethod: '',
          durationMs: 0,
          startedAt: fixedNow,
        },
      ],
    });

    expect(metrics.dailySeries).toHaveLength(7);
    expect(metrics.overallSuccessRate).toBe(75); // 3 completed / (3 completed + 1 failed)
    expect(metrics.avgPagesPerCompleted).toBe(15); // 45 / 3
    expect(metrics.topUsers[0].clientId).toBe('u_top');
    expect(metrics.topUsers[1].clientId).toBe('u_heavy_pages');
    expect(metrics.outcomeSlices.map((s) => s.key)).toEqual(['completed', 'failed', 'blocked', 'pending']);
    expect(metrics.extractionMethods.length).toBeGreaterThanOrEqual(2);

    const byPages = buildDashboardMetrics({
      windowDays: 14,
      topUsersSort: 'pages',
      now: fixedNow,
      summary: {
        totalUsers: 2,
        onlineRecentlyCount: 1,
        blockedUsersCount: 0,
        totalConversions: 5,
        completedConversions: 3,
        failedConversions: 1,
        blockedAttempts: 1,
        totalPagesConverted: 45,
        todayConversions: 2,
        todayPages: 25,
      },
      users: [
        {
          clientId: 'u_top',
          displayName: 'أحمد',
          adminNote: '',
          firstSeenAt: fixedNow,
          lastSeenAt: fixedNow,
          lastIp: '1.1.1.1',
          knownIps: ['1.1.1.1'],
          userAgent: 'Chrome',
          deviceLabel: 'Chrome',
          accessMode: 'active',
          customBlockMessage: '',
          customDailyPageLimit: 0,
          blockMatchingIpToo: false,
          totalConversions: 3,
          completedConversions: 2,
          failedConversions: 1,
          blockedAttempts: 0,
          totalPagesConverted: 15,
          lastFileName: 'b.pdf',
          lastActivityAt: fixedNow,
          todayConversions: 0,
          todayPages: 0,
        },
        {
          clientId: 'u_heavy_pages',
          displayName: 'فاطمة',
          adminNote: '',
          firstSeenAt: fixedNow,
          lastSeenAt: fixedNow,
          lastIp: '2.2.2.2',
          knownIps: ['2.2.2.2'],
          userAgent: 'Safari',
          deviceLabel: 'Safari',
          accessMode: 'active',
          customBlockMessage: '',
          customDailyPageLimit: 0,
          blockMatchingIpToo: false,
          totalConversions: 2,
          completedConversions: 1,
          failedConversions: 0,
          blockedAttempts: 1,
          totalPagesConverted: 30,
          lastFileName: 'book.pdf',
          lastActivityAt: fixedNow,
          todayConversions: 0,
          todayPages: 0,
        },
      ],
      logs: [],
    });

    expect(byPages.dailySeries).toHaveLength(14);
    expect(byPages.topUsers[0].clientId).toBe('u_heavy_pages');
  });

  it('handles empty logs and zero users gracefully', () => {
    const empty = buildDashboardMetrics({
      windowDays: 30,
      topUsersSort: 'conversions',
      summary: {
        totalUsers: 0,
        onlineRecentlyCount: 0,
        blockedUsersCount: 0,
        totalConversions: 0,
        completedConversions: 0,
        failedConversions: 0,
        blockedAttempts: 0,
        totalPagesConverted: 0,
        todayConversions: 0,
        todayPages: 0,
      },
      users: [],
      logs: [],
    });

    expect(empty.dailySeries).toHaveLength(30);
    expect(empty.topUsers).toEqual([]);
    expect(empty.outcomeSlices).toEqual([]);
    expect(empty.overallSuccessRate).toBeNull();
  });
});

describe('Historical Conversion Recovery (.jobs/ Disk & Browser IndexedDB Sync)', () => {
  it('scans legacy .jobs/job_* folders idempotently and preserves historical dates on client sync', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-hist-'));
    tempDirs.push(tmpRoot);

    // Create two historical server job directories on disk prior to GovernanceManager boot
    const jobsDir = path.join(tmpRoot, '.jobs');
    fs.mkdirSync(path.join(jobsDir, 'job_legacy_001'), { recursive: true });
    fs.mkdirSync(path.join(jobsDir, 'job_user_002'), { recursive: true });

    const fiveDaysAgo = Date.now() - 5 * 86_400_000;
    const twoDaysAgo = Date.now() - 2 * 86_400_000;

    fs.writeFileSync(
      path.join(jobsDir, 'job_legacy_001', 'meta.json'),
      JSON.stringify({
        id: 'job_legacy_001',
        fileName: 'كتاب التفسير القديم.pdf',
        fileSize: 3_500_000,
        mimeType: 'application/pdf',
        status: 'completed',
        totalPages: 120,
        completedPages: 120,
        digitalPages: 120,
        ocrPages: 0,
        createdAt: fiveDaysAgo,
        updatedAt: fiveDaysAgo + 15_000,
      })
    );
    fs.writeFileSync(
      path.join(jobsDir, 'job_legacy_001', 'result.json'),
      JSON.stringify({
        totalPages: 120,
        plainText: 'بسم الله الرحمن الرحيم الحمد لله رب العالمين',
        conversionDurationMs: 14500,
      })
    );

    fs.writeFileSync(
      path.join(jobsDir, 'job_user_002', 'meta.json'),
      JSON.stringify({
        id: 'job_user_002',
        fileName: 'مذكرة الفقه.pdf',
        fileSize: 1_200_000,
        mimeType: 'application/pdf',
        status: 'failed',
        totalPages: 15,
        completedPages: 4,
        createdAt: twoDaysAgo,
        updatedAt: twoDaysAgo + 8000,
        errorMessage: 'نفاد الحصة المؤقت',
        clientId: 'usr_old_member',
        clientIp: '198.51.100.44',
        clientDevice: 'Firefox · Linux',
      })
    );

    const app = express();
    app.use(express.json());
    registerTeamAuth(app, tmpRoot);
    const gov = registerGovernanceRoutes(app, tmpRoot);

    // Boot auto-scan should recover both disk jobs cleanly without needing manual call
    const overviewAfterBoot = gov.getAdminOverview();
    expect(overviewAfterBoot.summary.totalConversions).toBe(2);
    expect(overviewAfterBoot.summary.completedConversions).toBe(1);
    expect(overviewAfterBoot.summary.failedConversions).toBe(1);
    expect(overviewAfterBoot.summary.totalPagesConverted).toBe(120);
    expect(overviewAfterBoot.users.some((u) => u.clientId === 'legacy_server_jobs')).toBe(true);
    expect(overviewAfterBoot.users.some((u) => u.clientId === 'usr_old_member')).toBe(true);

    // Repeated disk scan must NOT duplicate
    const repeatScan = gov.syncHistoricalJobsFromDisk(true);
    expect(repeatScan.scannedJobs).toBe(2);
    expect(repeatScan.importedJobs).toBe(0);

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // Configure strict daily limit of 10 pages/user and verify syncing a 10-day-old 80-page book does NOT eat today's quota
      gov.updateSiteControls({
        globalLimits: { dailyPageQuotaPerUser: 10 },
      });

      const tenDaysAgo = Date.now() - 10 * 86_400_000;
      const syncRes1 = await fetch(`${baseUrl}/api/client/sync-history`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': 'usr_returning',
          'X-Client-Device': encodeURIComponent('Edge · Windows'),
        },
        body: JSON.stringify({
          items: [
            {
              id: 'saved_conv_old_99',
              fileName: 'موسوعة الحديث.pdf',
              fileSize: 8_000_000,
              totalPages: 80,
              wordsCount: 18000,
              charsCount: 95000,
              durationMs: 42000,
              status: 'completed',
              timestamp: tenDaysAgo,
            },
          ],
        }),
      });
      expect(syncRes1.status).toBe(200);
      const syncBody1 = (await syncRes1.json()) as any;
      expect(syncBody1.importedCount).toBe(1);

      // Re-sending same item id is skipped idempotently
      const syncRes2 = await fetch(`${baseUrl}/api/client/sync-history`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': 'usr_returning',
        },
        body: JSON.stringify({
          items: [
            {
              id: 'saved_conv_old_99',
              fileName: 'موسوعة الحديث.pdf',
              totalPages: 80,
              timestamp: tenDaysAgo,
            },
          ],
        }),
      });
      const syncBody2 = (await syncRes2.json()) as any;
      expect(syncBody2.importedCount).toBe(0);
      expect(syncBody2.skippedCount).toBe(1);

      // Returning user still has full today's quota available because historical item landed on tenDaysAgo bucket
      const quotaCheck = gov.checkActionAllowed(
        {
          clientId: 'usr_returning',
          ip: '127.0.0.1',
          userAgent: 'Edge',
          deviceLabel: 'Edge · Windows',
          fromExplicitHeader: true,
        },
        'convert',
        { fileName: 'new_today.pdf' }
      );
      expect(quotaCheck.allowed).toBe(true);

      // Admin manual sync endpoint scans disk and returns full reconciled overview
      const adminSyncRes = await fetch(`${baseUrl}/api/admin/sync-history`, {
        method: 'POST',
      });
      expect(adminSyncRes.status).toBe(200);
      const adminSyncJson = (await adminSyncRes.json()) as any;
      expect(adminSyncJson.success).toBe(true);
      expect(adminSyncJson.summary.totalConversions).toBe(3);
      expect(adminSyncJson.summary.totalPagesConverted).toBe(200);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('deduplicates savedItems and persistedBatch items inside collectHistoricalSyncPayloads', () => {
    const baseTs = 1_760_000_000_000;
    const payloads = collectHistoricalSyncPayloads(
      [
        {
          id: 'conv_1',
          timestamp: baseTs,
          fileName: 'book.pdf',
          fileSize: 2048,
          totalPages: 12,
          title: 'Book',
          isDownloaded: true,
          result: {
            title: 'Book',
            detectedLanguage: 'العربية',
            textDirection: 'rtl',
            markdown: '# عنوان',
            plainText: 'عنوان الكتاب الكامل',
            totalPages: 12,
            conversionDurationMs: 2500,
          },
        },
      ],
      [
        // Same file within 1 minute should be deduplicated against savedItems
        {
          id: 'b_dup',
          name: 'book.pdf',
          size: 2048,
          status: 'done',
          lastUpdatedAt: baseTs + 5000,
        },
        // Pending items are skipped
        {
          id: 'b_pending',
          name: 'waiting.pdf',
          size: 1000,
          status: 'pending',
          lastUpdatedAt: baseTs + 90_000,
        },
        // Distinct failed item is included
        {
          id: 'b_err',
          name: 'broken.pdf',
          size: 500,
          status: 'error',
          error: 'فشل التحليل',
          lastUpdatedAt: baseTs + 300_000,
        },
      ],
      { forceAll: true }
    );

    expect(payloads).toHaveLength(2);
    expect(payloads[0].id).toBe('saved_conv_1');
    expect(payloads[0].totalPages).toBe(12);
    expect(payloads[1].id).toBe('batch_b_err');
    expect(payloads[1].status).toBe('failed');
  });

  it('enforces siteControls (pause, file size cap, user block) across /api/jobs/upload/init, chunk, and complete', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-chunk-test-'));
    tempDirs.push(tmpRoot);

    const app = express();
    app.use(express.json());
    registerTeamAuth(app, tmpRoot);
    const gov = registerGovernanceRoutes(app, tmpRoot);
    const jobMgr = registerBackgroundJobRoutes(app, tmpRoot, (() => ({})) as any);
    jobMgr.setGovernanceManager(gov);

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // 1. Oversized declared fileSize on /api/jobs/upload/init is rejected with 413
      gov.updateSiteControls({
        globalLimits: { maxFileSizeMb: 1 },
      });
      const oversizeRes = await fetch(`${baseUrl}/api/jobs/upload/init`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': 'usr_chunk_test',
        },
        body: JSON.stringify({
          fileName: 'huge.pdf',
          fileSize: 5 * 1024 * 1024,
          mimeType: 'application/pdf',
          totalChunks: 1,
        }),
      });
      expect(oversizeRes.status).toBe(403);
      const oversizeBody = (await oversizeRes.json()) as any;
      expect(oversizeBody.blocked).toBe(true);
      expect(oversizeBody.blockScope).toBe('limit');

      // 2. Global conversions pause rejects /api/jobs/upload/init with custom admin message
      gov.updateSiteControls({
        conversionsEnabled: false,
        conversionsPausedMessage: 'التحويل متوقف للصيانة حالياً.',
        globalLimits: { maxFileSizeMb: 0 },
      });
      const pausedRes = await fetch(`${baseUrl}/api/jobs/upload/init`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': 'usr_chunk_test',
        },
        body: JSON.stringify({
          fileName: 'valid.pdf',
          fileSize: 1024,
          mimeType: 'application/pdf',
          totalChunks: 1,
        }),
      });
      expect(pausedRes.status).toBe(403);
      const pausedBody = (await pausedRes.json()) as any;
      expect(pausedBody.blocked).toBe(true);
      expect(pausedBody.error).toContain('التحويل متوقف للصيانة حالياً.');

      // 3. Re-enable init -> start upload -> block user before /complete -> /complete rejects with 403
      gov.updateSiteControls({ conversionsEnabled: true });
      const initOk = await fetch(`${baseUrl}/api/jobs/upload/init`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': 'usr_chunk_test',
        },
        body: JSON.stringify({
          fileName: 'ok.pdf',
          fileSize: 32,
          mimeType: 'application/pdf',
          totalChunks: 1,
        }),
      });
      expect(initOk.status).toBe(200);
      const { uploadId } = (await initOk.json()) as { uploadId: string };

      const chunkOk = await fetch(`${baseUrl}/api/jobs/upload/chunk`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Client-Id': 'usr_chunk_test',
          'X-Upload-Id': uploadId,
          'X-Chunk-Index': '0',
          'X-Chunk-Offset': '0',
        },
        body: Buffer.from('%PDF-1.4\n%%EOF\n'),
      });
      expect(chunkOk.status).toBe(200);

      gov.updateUserControls('usr_chunk_test', {
        accessMode: 'block_conversions',
        customBlockMessage: 'تم إيقاف التحويل لهذا الحساب.',
      });
      const completeBlocked = await fetch(`${baseUrl}/api/jobs/upload/complete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': 'usr_chunk_test',
        },
        body: JSON.stringify({ uploadId }),
      });
      expect(completeBlocked.status).toBe(403);
      const completeBlockedBody = (await completeBlocked.json()) as any;
      expect(completeBlockedBody.error).toContain('تم إيقاف التحويل لهذا الحساب.');
    } finally {
      jobMgr.shutdown();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('preserves blocked attempt counts in todayBucket when reconciling summary.todayConversions', () => {
    const fixedNow = new Date(2026, 10, 24, 12, 0, 0).getTime();
    const metrics = buildDashboardMetrics({
      windowDays: 7,
      topUsersSort: 'conversions',
      now: fixedNow,
      summary: {
        totalUsers: 1,
        onlineRecentlyCount: 1,
        blockedUsersCount: 0,
        totalConversions: 5,
        completedConversions: 5,
        failedConversions: 0,
        blockedAttempts: 2,
        totalPagesConverted: 20,
        todayConversions: 5,
        todayPages: 20,
      },
      users: [],
      logs: [
        {
          id: 'l1',
          clientId: 'u1',
          ip: '127.0.0.1',
          deviceLabel: 'Chrome',
          fileName: 'a.pdf',
          fileSize: 100,
          mimeType: 'application/pdf',
          operation: 'convert',
          status: 'completed',
          pagesCount: 10,
          wordsCount: 100,
          charsCount: 500,
          extractionMethod: 'direct',
          durationMs: 1200,
          startedAt: fixedNow - 1000,
        },
        {
          id: 'l2',
          clientId: 'u1',
          ip: '127.0.0.1',
          deviceLabel: 'Chrome',
          fileName: 'b.pdf',
          fileSize: 100,
          mimeType: 'application/pdf',
          operation: 'convert',
          status: 'blocked',
          pagesCount: 0,
          wordsCount: 0,
          charsCount: 0,
          extractionMethod: 'blocked',
          durationMs: 0,
          startedAt: fixedNow - 500,
        },
        {
          id: 'l3',
          clientId: 'u1',
          ip: '127.0.0.1',
          deviceLabel: 'Chrome',
          fileName: 'c.pdf',
          fileSize: 100,
          mimeType: 'application/pdf',
          operation: 'convert',
          status: 'blocked',
          pagesCount: 0,
          wordsCount: 0,
          charsCount: 0,
          extractionMethod: 'blocked',
          durationMs: 0,
          startedAt: fixedNow - 200,
        },
      ],
    });

    const today = metrics.dailySeries[metrics.dailySeries.length - 1];
    expect(today.blocked).toBe(2);
    expect(today.total).toBe(7); // 5 non-blocked + 2 blocked preserved accurately
    expect(today.pages).toBe(20);
  });
});



