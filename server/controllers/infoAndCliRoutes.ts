import fs from "fs";
import path from "path";
import type { Express } from "express";
import JSZip from "jszip";
import { TYPOGRAPHY_PROFILES } from "../../shared/typographyDocxCore.js";
import { DESIGNER_STYLE_KITS } from "../../shared/docxStylingCore.js";
import { sharedModelPool } from "../modelPool.js";
import { getPublicOrigin } from "../config/runtimeConfig.js";

function injectServerOrigin(code: string, origin: string): string {
  return code
    .replace(
      /https:\/\/ais-(?:dev|pre)-wpsct27fdufcpry5x6ikjn-685461883733\.europe-west2\.run\.app/g,
      origin
    )
    .replace(
      /https:\/\/pdf-to-word-markdown-text-converter\.ai\.studio/g,
      origin
    );
}

const BUNDLE_SCRIPT_FILES: Array<{ name: string; replace: boolean }> = [
  { name: "mcp-server.js", replace: true },
  { name: "batch-runner.js", replace: true },
  { name: "setup-opencode.mjs", replace: true },
  { name: "lib/converter.js", replace: true },
  { name: "lib/docx-builder.js", replace: false },
  { name: "package.json", replace: false },
  { name: "install.sh", replace: false },
  { name: "install.bat", replace: false },
  { name: "README.md", replace: true },
  { name: "run_batch.sh", replace: true },
  { name: "run_batch.bat", replace: true },
  { name: "batch_runner.py", replace: true },
];

const BUNDLE_SHARED_SOURCES: Array<{ sourceDir: "shared" | "scripts/shared"; filename: string }> = [
  { sourceDir: "shared", filename: "arabicPipelineCore.js" },
  { sourceDir: "shared", filename: "diagramCore.js" },
  { sourceDir: "shared", filename: "typographyDocxCore.js" },
  { sourceDir: "shared", filename: "transcriptionPrompt.js" },
  { sourceDir: "scripts/shared", filename: "docxNumberingCore.js" },
  { sourceDir: "scripts/shared", filename: "docxNumberingRulesCore.js" },
  { sourceDir: "scripts/shared", filename: "semanticSearchCore.js" },
  { sourceDir: "scripts/shared", filename: "docxStylingCore.js" },
  { sourceDir: "scripts/shared", filename: "indesignIdmlCore.js" },
  { sourceDir: "scripts/shared", filename: "safeZipCore.js" },
  { sourceDir: "scripts/shared", filename: "docxPublishWorkbenchCore.js" },
  { sourceDir: "scripts/shared", filename: "printProofCore.js" },
  { sourceDir: "scripts/shared", filename: "bookFactoryCore.js" },
];

function isPathInsideBase(baseDir: string, candidatePath: string): boolean {
  const resolvedBase = path.resolve(baseDir);
  const resolvedCandidate = path.resolve(candidatePath);
  return resolvedCandidate.startsWith(resolvedBase + path.sep);
}

function resolveScriptDownloadEntry(
  projectRoot: string,
  scriptName: string
): { path: string; filename: string; mime: string } | undefined {
  const scriptsRoot = path.resolve(projectRoot, "scripts");
  const scriptMap: Record<string, { path: string; filename: string; mime: string }> = {
    "mcp-server": {
      path: path.join(scriptsRoot, "mcp-server.js"),
      filename: "mcp-server.js",
      mime: "application/javascript; charset=utf-8",
    },
    "batch-runner-js": {
      path: path.join(scriptsRoot, "batch-runner.js"),
      filename: "batch-runner.js",
      mime: "application/javascript; charset=utf-8",
    },
    "batch-runner-py": {
      path: path.join(scriptsRoot, "batch_runner.py"),
      filename: "batch_runner.py",
      mime: "text/x-python; charset=utf-8",
    },
    "run-batch-bat": {
      path: path.join(scriptsRoot, "run_batch.bat"),
      filename: "run_batch.bat",
      mime: "application/x-bat; charset=utf-8",
    },
    "run-batch-sh": {
      path: path.join(scriptsRoot, "run_batch.sh"),
      filename: "run_batch.sh",
      mime: "application/x-sh; charset=utf-8",
    },
    "package-json": {
      path: path.join(scriptsRoot, "package.json"),
      filename: "package.json",
      mime: "application/json; charset=utf-8",
    },
    "package.json": {
      path: path.join(scriptsRoot, "package.json"),
      filename: "package.json",
      mime: "application/json; charset=utf-8",
    },
    "install-sh": {
      path: path.join(scriptsRoot, "install.sh"),
      filename: "install.sh",
      mime: "application/x-sh; charset=utf-8",
    },
    "install.sh": {
      path: path.join(scriptsRoot, "install.sh"),
      filename: "install.sh",
      mime: "application/x-sh; charset=utf-8",
    },
    "install-bat": {
      path: path.join(scriptsRoot, "install.bat"),
      filename: "install.bat",
      mime: "application/x-bat; charset=utf-8",
    },
    "install.bat": {
      path: path.join(scriptsRoot, "install.bat"),
      filename: "install.bat",
      mime: "application/x-bat; charset=utf-8",
    },
    readme: {
      path: path.join(scriptsRoot, "README.md"),
      filename: "README.md",
      mime: "text/markdown; charset=utf-8",
    },
    "readme.md": {
      path: path.join(scriptsRoot, "README.md"),
      filename: "README.md",
      mime: "text/markdown; charset=utf-8",
    },
  };
  const entry = Object.prototype.hasOwnProperty.call(scriptMap, scriptName)
    ? scriptMap[scriptName]
    : undefined;
  if (!entry || !isPathInsideBase(scriptsRoot, entry.path)) {
    return undefined;
  }
  return entry;
}

export function registerInfoAndCliRoutes(app: Express, projectRoot: string): void {
  // Lightweight visibility heartbeat endpoint (prevents idle proxy/socket disconnects)
  app.get("/api/ping", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      ts: Date.now(),
      uptimeSec: Math.floor(process.uptime()),
    });
  });

  // API Health Check & Contract Overview
  app.get("/api/health", (_req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      mcpSupported: true,
      mcpVersion: "3.7.0",
      cliSupported: true,
      numberingEngineReady: true,
      stylingEngineReady: true,
      idmlExportReady: true,
      idmlInspectorReady: true,
      batchIdmlExportReady: true,
      autoFixReady: true,
      prePublishAuditReady: true,
      smartCorrectionReady: true,
      semanticSearchReady: true,
      diagramEngineReady: true,
      models: sharedModelPool.getCandidateModels(),
      rateLimitPolicy: "HTTP 429 with retryAfterSeconds",
      maxChunkPagesRecommended: "1-4 pages (adaptive halving 6->3->1 + per-chunk checkpoints)",
    });
  });

  // Full API Documentation & Contract Specification
  app.get("/api/info", (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    const origin = getPublicOrigin(req);

    res.json({
      name: "PDF Converter API",
      version: "3.7.0",
      serverOrigin: origin,
      endpoints: {
        health: { method: "GET", path: "/api/health" },
        ping: { method: "GET", path: "/api/ping" },
        info: { method: "GET", path: "/api/info" },
        extractDirectPdf: { method: "POST", path: "/api/extract-direct-pdf" },
        convertPdf: { method: "POST", path: "/api/convert-pdf" },
        smartCorrect: { method: "POST", path: "/api/smart-correct" },
        contextualCheck: { method: "POST", path: "/api/contextual-check" },
        grammarSyntaxCheck: { method: "POST", path: "/api/grammar-syntax-check" },
        exportDocx: { method: "POST", path: "/api/export-docx" },
        docxStylesKits: { method: "GET", path: "/api/docx/styles/kits" },
        docxStylesAnalyze: { method: "POST", path: "/api/docx/styles/analyze" },
        docxStylesInspectTemplate: { method: "POST", path: "/api/docx/styles/inspect-template" },
        docxStylesApply: { method: "POST", path: "/api/docx/styles/apply" },
        docxStylesExportIdml: { method: "POST", path: "/api/docx/styles/export-idml" },
        docxStylesInspectIdml: { method: "POST", path: "/api/docx/styles/inspect-idml" },
        docxStylesBatchExport: { method: "POST", path: "/api/docx/styles/batch-export" },
        docxPublishAudit: { method: "POST", path: "/api/docx/publish-audit" },
        docxPublishAutofix: { method: "POST", path: "/api/docx/publish-autofix" },
        studioAnalyticsSummary: { method: "GET", path: "/api/analytics/studio-summary" },
        docxNumberingScan: { method: "POST", path: "/api/docx/numbering/scan" },
        docxNumberingApplyRules: { method: "POST", path: "/api/docx/numbering/apply-rules" },
        docxNumberingStrip: { method: "POST", path: "/api/docx/numbering/strip" },
        docxNumberingSyncWithPdf: { method: "POST", path: "/api/docx/numbering/sync-with-pdf" },
        docxNumberingRestyle: { method: "POST", path: "/api/docx/numbering/restyle" },
        jobs: { method: "GET/POST", path: "/api/jobs" },
        modelsStatus: { method: "GET", path: "/api/models/status" },
        authStatus: { method: "GET", path: "/api/auth/status" },
        compiler: { method: "POST", path: "/api/compiler/*" },
        cliToolsInfo: { method: "GET", path: "/api/cli/tools-info" },
        cliDownload: { method: "GET", path: "/api/cli/download/:scriptName" },
        linksGuideDownload: { method: "GET", path: "/api/links-guide/download" },
      },
      convertPdfContract: {
        method: "POST",
        url: `${origin}/api/convert-pdf`,
        headers: { "Content-Type": "application/json" },
        timeoutSeconds: 180,
        limits: {
          maxHttpBodyPayload: "250mb",
          maxChunkBase64Size: "24mb",
          recommendedPagesPerChunk: "2-4 pages (avoids rate limits and maintains verbatim accuracy)",
          magicByteValidation: ["%PDF", "PNG", "JPEG", "WEBP"],
        },
        requestBodySchema: {
          pdfBase64: "Required string. Base64-encoded PDF or image data.",
          filename: "Optional string. Name of the book/document (e.g. 'balagha.pdf').",
          options: {
            direction: "Optional 'rtl' | 'ltr' | 'auto'. Default: 'rtl'.",
            preserveHandwriting: "Optional boolean. Default: true.",
            diagramMode: "Optional 'auto' | 'svg' | 'crop' | 'off'. Default: 'auto' (vector SVG reconstruction + precision source cropping).",
          },
        },
        responseSuccessSchema: {
          success: true,
          data: {
            title: "string",
            detectedLanguage: "string",
            textDirection: "rtl | ltr",
            pageCountEstimate: "number",
            markdown:
              "string (pristine verbatim Markdown with authentic Uthmani Quran in ﴿...﴾, underlined <u>...</u>, tables, vector SVG diagrams, and cropped figures)",
            plainText: "string",
            hasArabicText: "boolean",
            hasTables: "boolean",
            hasMathOrScience: "boolean",
            hasDiagrams: "boolean",
            diagramsCount: "number",
          },
        },
        responseErrorSchema: {
          success: false,
          error: "string",
          isRateLimit: "boolean (true on HTTP 429)",
          retryAfterSeconds: "number (seconds client should pause before retrying)",
          code: "string",
        },
        modelFallbackOrder: sharedModelPool.getCandidateModels(),
      },
    });
  });

  // Downloadable Links & Deployment Reference Guide
  app.get("/api/links-guide/download", (_req, res) => {
    const guidePath = path.resolve(projectRoot, "LINKS_GUIDE.md");
    if (!isPathInsideBase(projectRoot, guidePath) || !fs.existsSync(guidePath)) {
      return res.status(404).json({ success: false, error: "ملف دليل الروابط غير موجود." });
    }
    const content = fs.readFileSync(guidePath, "utf-8");
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="LINKS_GUIDE.md"');
    return res.send(content);
  });

  // MCP & CLI Tools Info (v3.6.0 — 22 Tools · Word/InDesign Semantic Styling + Direct IDML Export/Inspector + Batch Pack + Pre-Publish Auto-Fix)
  app.get("/api/cli/tools-info", (_req, res) => {
    res.json({
      status: "ok",
      serverVersion: "3.7.0",
      mcpProtocolVersion: "2024-11-05",
      offlineCapable: true,
      numberingEngineReady: true,
      stylingEngineReady: true,
      idmlExportReady: true,
      idmlInspectorReady: true,
      batchIdmlExportReady: true,
      autoFixReady: true,
      prePublishAuditReady: true,
      smartCorrectionReady: true,
      semanticSearchReady: true,
      diagramEngineReady: true,
      sharedModulesBundled: BUNDLE_SHARED_SOURCES.map((s) => s.filename),
      libModulesBundled: ["lib/converter.js", "lib/docx-builder.js"],
      designerStyleKits: Object.values(DESIGNER_STYLE_KITS).map((k) => ({
        id: k.id,
        nameArabic: k.nameArabic,
        descriptionArabic: k.descriptionArabic,
        targetApp: k.targetApp,
        pageFormat: k.pageFormat,
      })),
      typographyProfiles: Object.values(TYPOGRAPHY_PROFILES),
      tools: [
        {
          name: "scan_books_directory",
          category: "conversion",
          offlineCapable: true,
          description: "مسح مجلد الكتب وحساب عدد الصفحات والأحجام والمسارات النسبية (PDF / Word / Markdown / Images)",
        },
        {
          name: "convert_book_to_word",
          category: "conversion",
          offlineCapable: true,
          description:
            "تحويل كتاب إلى Word (.docx) ببوابة جودة عربي وتقطيع تكيّفي (6→3→1) ونقاط استئناف لكل قطعة مع تحويل الرسومات (SVG/Crop) وحفظ التسطير <u>",
        },
        {
          name: "batch_convert_folder",
          category: "conversion",
          offlineCapable: true,
          description:
            "تحويل مجمّع غير حاجب (Background job_id) لكامل المجلد مع حفظ هيكل المجلدات الفرعية ونقاط استئناف لكل دفعة صفحات وأرشفة ZIP مجدولة",
        },
        {
          name: "get_batch_status",
          category: "jobs",
          offlineCapable: true,
          description: "متابعة فورية لتقدم المهام الخلفية (job_id) وحالة الاستئناف الذري ونقاط التحقق (.checkpoints) وتقارير الحزم",
        },
        {
          name: "audit_and_repair_document",
          category: "conversion",
          offlineCapable: true,
          description:
            "تدقيق وإصلاح ملفات Markdown أو Word (.docx) محلياً مع حفظ الرسومات والتسطير <u> والأسطر الناعمة <w:br/> وإعادة التصدير بأعلى دقة",
        },
        {
          name: "export_markdown_to_docx",
          category: "conversion",
          offlineCapable: true,
          description: "تحويل فوري دون إنترنت من نص أو ملف Markdown إلى مستند Word (.docx) ثنائي اللغة مع دمج الرسومات المتجهية والمقتطعة",
        },
        {
          name: "check_pipeline_health",
          category: "jobs",
          offlineCapable: true,
          description: "فحص جاهزية السيرفر والوضع المحلي (Offline Fallback) ومحرك الرسومات والترقيم الذكي وأنساق الخطوط المعتمدة",
        },
        {
          name: "scan_document_numbering",
          category: "numbering",
          offlineCapable: true,
          description:
            "تحليل ترقيم ملفات Word (.docx) أو Markdown واكتشاف الترقيم المزدوج والقوائم التلقائية والاختيارات المعطوبة محلياً",
        },
        {
          name: "apply_numbering_blueprint",
          category: "numbering",
          offlineCapable: true,
          description:
            "تطبيق قوالب وقواعد الترقيم الذكي (إصلاح الشذوذ، الترقيم الأكاديمي/الأزهري، الاختيارات الدائرية) على Word أو Markdown",
        },
        {
          name: "sync_docx_numbering_with_pdf",
          category: "numbering",
          offlineCapable: true,
          description:
            "مزامنة ترقيم مستند Word (.docx) ليطابق ترقيم ملف PDF الأصلي حرفياً مع إزالة القوائم المتعارضة والترقيم المزدوج",
        },
        {
          name: "restyle_or_strip_docx_numbering",
          category: "numbering",
          offlineCapable: true,
          description:
            "توحيد نمط الترقيم أو تفكيك قوائم Word التلقائية إلى نص صريح ثابت أو تجريد الترقيم بالكامل دون المساس بالتنسيق",
        },
        {
          name: "manage_server_jobs",
          category: "jobs",
          offlineCapable: false,
          description:
            "إدارة مهام التحويل الخلفية المستمرة على الخادم (/api/jobs): سرد، إرسال ملف، متابعة، إيقاف، استئناف، وتنزيل Word",
        },
        {
          name: "smart_correct_document",
          category: "conversion",
          offlineCapable: true,
          description:
            "معالجة موضعية دقيقة للنص أو المستند (.md / .docx) لضبط الترقيم، أبيات الشعر، بنية الامتحانات، وتسطير الإعراب <u> مع وضع محلي احتياطي",
        },
        {
          name: "search_and_compile_sources",
          category: "compiler",
          offlineCapable: true,
          description:
            "البحث الدلالي واللفظي عبر الكتب والامتحانات (.md / .docx / .pdf) محلياً دون اتصال، أو الاستعلام وبناء خطط وتجميعات الكراسات عبر الخادم",
        },
        {
          name: "inspect_docx_styles",
          category: "styling",
          offlineCapable: true,
          description:
            "تحليل فقرات مستند Word (.docx) وتصنيفها تلقائياً إلى 16 دوراً دلالياً (عناوين، آيات، شعر، أسئلة، اختيارات، حواشٍ) و5 ستايلات حرفية محلياً",
        },
        {
          name: "inspect_template_styles",
          category: "styling",
          offlineCapable: true,
          description:
            "قراءة قوالب المصمم (.docx / .dotx) واستخراج جميع ستايلات الفقرات والحروف من word/styles.xml مع اقتراح خريطة ربط تلقائية",
        },
        {
          name: "apply_docx_styles",
          category: "styling",
          offlineCapable: true,
          description:
            "حقن ستايلات Word و Adobe InDesign الحقيقية (word/styles.xml و <w:pStyle> و <w:rStyle>) وتنظيف التنسيقات المباشرة وحفظ تسطير الإعراب مع إمكانية تصدير حزمة التسليم ZIP شاملة ملف .idml",
        },
        {
          name: "export_indesign_idml",
          category: "styling",
          offlineCapable: true,
          description:
            "تصدير مباشر دون اتصال إلى حزمة Adobe InDesign IDML (.idml) مطابقة 1:1 لستايلات الفقرات والحروف المعتمدة مع World-Ready Composer للغة العربية وحفظ الرسم العثماني وتسطير الإعراب والجداول",
        },
        {
          name: "audit_pre_publish",
          category: "styling",
          offlineCapable: true,
          description:
            "بوابة فحص ما قبل النشر (8 فحوصات حتمية): التغطية بالستايلات، اتجاه RTL، الرسم العثماني، التسطير، الترقيم المزدوج، وجاهزية InDesign",
        },
        {
          name: "autofix_docx_pre_publish",
          category: "styling",
          offlineCapable: true,
          description:
            "إصلاح تلقائي فوري لملفات Word (تنظيف الترقيم المزدوج، تطبيق الستايلات، تنظيف التنسيق المباشر، فرض RTL، وحماية الآيات والتسطير) مع إعادة الفحص والمقارنة قبل/بعد",
        },
        {
          name: "inspect_indesign_idml",
          category: "styling",
          offlineCapable: true,
          description:
            "فحص تفاصيل حزمة Adobe InDesign IDML قبل التنزيل: خريطة الستايلات، الخطوط، عينات الألوان، أبعاد الصفحة، محرك العربية، وإحصائيات القرآن والتسطير والجداول",
        },
        {
          name: "batch_export_styled_word_and_idml",
          category: "styling",
          offlineCapable: true,
          description:
            "تصدير مجمّع لعدة فصول Word (.docx) حتى 20 ملفاً دفعة واحدة بنفس القالب إلى حزمة ZIP منظمة تضم ملفات Word المنسّقة وملفات InDesign IDML وتقارير الجودة",
        },
        {
          name: "run_book_factory",
          category: "styling",
          offlineCapable: true,
          description:
            "مصنع الكتاب بضغطة واحدة: يشغّل إصلاح الترقيم وتطبيق الستايلات وفحص الجودة وتوليد Word و InDesign IDML وإثبات الطباعة PDF HTML في حزمة ZIP موحدة",
        },
        {
          name: "generate_print_proof",
          category: "styling",
          offlineCapable: true,
          description:
            "توليد إثبات طباعة RTL بصفحات متقابلة (A4/B5) بالهوامش المعكوسة والترويسات وترقيم الصفحات العربي وعلامات القطع للمراجعة كـ PDF",
        },
      ],
    });
  });

  // Script & Bundle Downloader endpoint with dynamic environment origin injection
  app.get("/api/cli/download/:scriptName", async (req, res) => {
    const { scriptName } = req.params;
    const currentOrigin = getPublicOrigin(req);

    if (scriptName === "bundle" || scriptName === "bundle.zip" || scriptName === "all") {
      try {
        const zip = new JSZip();
        const scriptsDir = path.resolve(projectRoot, "scripts");

        for (const f of BUNDLE_SCRIPT_FILES) {
          const fullPath = path.resolve(scriptsDir, f.name);
          if (isPathInsideBase(scriptsDir, fullPath) && fs.existsSync(fullPath)) {
            let fileData = fs.readFileSync(fullPath, "utf-8");
            if (f.replace) {
              fileData = injectServerOrigin(fileData, currentOrigin);
            }
            zip.file(f.name, fileData);
          }
        }

        for (const entry of BUNDLE_SHARED_SOURCES) {
          const baseDir = path.resolve(projectRoot, entry.sourceDir);
          const sharedPath = path.resolve(baseDir, entry.filename);
          if (isPathInsideBase(baseDir, sharedPath) && fs.existsSync(sharedPath)) {
            zip.file(`shared/${entry.filename}`, fs.readFileSync(sharedPath, "utf-8"));
          }
        }

        const zipBuffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
        res.setHeader("Content-Disposition", 'attachment; filename="books-word-converter-cli.zip"');
        res.setHeader("Content-Type", "application/zip");
        return res.send(zipBuffer);
      } catch (err: any) {
        console.error("Error creating CLI bundle ZIP:", err);
        return res.status(500).json({ success: false, error: "Failed to generate distribution bundle" });
      }
    }

    const target = resolveScriptDownloadEntry(projectRoot, scriptName);
    if (!target || !fs.existsSync(target.path)) {
      return res.status(404).json({ success: false, error: "Script not found" });
    }

    try {
      const content = injectServerOrigin(fs.readFileSync(target.path, "utf-8"), currentOrigin);
      res.setHeader("Content-Disposition", `attachment; filename="${target.filename}"`);
      res.setHeader("Content-Type", target.mime);
      return res.send(content);
    } catch {
      res.setHeader("Content-Disposition", `attachment; filename="${target.filename}"`);
      res.setHeader("Content-Type", target.mime);
      return res.sendFile(target.path);
    }
  });
}
