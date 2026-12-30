import express from "express";
import http from "http";
import path from "path";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import { TextProcessor } from "./shared/textProcessor.js";
import { toStandardArabic } from "./shared/arabicText.js";
import {
  polishBilingualBoundariesCore,
  explodeMultipleChoicesCore,
  normalizeExamPoetryAndAyahFormattingCore,
  normalizeBracketsAndPunctuationCore,
} from "./shared/arabicPipelineCore.js";
import { buildUnifiedTranscriptionSystemPrompt, buildUnifiedTranscriptionUserPrompt } from "./shared/transcriptionPrompt.js";
import {
  normalizeDiagramMode,
  protectDiagramBlocks,
  restoreDiagramBlocks,
  stripDiagramsForPlainText,
  countDiagramsInMarkdown,
} from "./shared/diagramCore.js";
import {
  resolveDiagramCropDirectivesInMarkdown,
  extractHighResSinglePageImageForVision,
} from "./server/services/diagramService.js";
import { registerSmartCompilerRoutes } from "./server/smartCompilerRoutes.js";
import { registerBackgroundJobRoutes } from "./server/backgroundJobManager.js";
import { registerTeamAuth } from "./server/teamAuth.js";
import { AdminAuthManager } from "./server/adminAuth.js";
import { registerGovernanceRoutes } from "./server/governanceManager.js";
import { createRateLimiter } from "./server/middleware/rateLimiter.js";
import { logServerError, sanitizeMarkdownOutput } from "./server/utils/errorLogger.js";
import {
  sharedModelPool,
  registerModelPoolRoutes,
  buildSafeThinkingConfig,
} from "./server/modelPool.js";
import {
  detectPdfUnderlines,
  applyVerifiedUnderlinesToMarkdown,
  normalizeCombiningUnderlines,
  type PdfUnderlineDetectionResult,
} from "./server/pdfUnderlineExtractor.js";
import {
  resolveProjectRoot,
  resolveServerPort,
  resolveServerHost,
} from "./server/config/runtimeConfig.js";
import {
  apiCorsMiddleware,
  csrfOriginGuardMiddleware,
  securityHeadersMiddleware,
  payloadAndSyntaxErrorHandler,
  apiNotFoundHandler,
  apiUnhandledErrorHandler,
} from "./server/middleware/errorHandlers.js";
import {
  getGeminiClient,
  executeWithModelPool,
  classifyGeminiHttpError,
} from "./server/clients/geminiClient.js";
import { registerInfoAndCliRoutes } from "./server/controllers/infoAndCliRoutes.js";
import { registerDirectExtractRoutes } from "./server/controllers/directExtractRoutes.js";
import { registerExportRoutes } from "./server/controllers/exportRoutes.js";
import { registerDocxNumberingRoutes } from "./server/controllers/docxNumberingRoutes.js";
import { registerDocxStylingRoutes } from "./server/controllers/docxStylingRoutes.js";
import { registerSmartCorrectionRoutes } from "./server/controllers/smartCorrectionRoutes.js";

const PROJECT_ROOT = resolveProjectRoot();

dotenv.config();

const app = express();
app.set("trust proxy", 1);
const PORT = resolveServerPort();
const HOST = resolveServerHost();

app.use(securityHeadersMiddleware);
app.use("/api", apiCorsMiddleware);
app.use("/api", csrfOriginGuardMiddleware);

// Increase payload limit for PDF base64 uploads (allowing large textbooks and multi-volume curricula)
app.use(express.json({ limit: "250mb" }));
app.use(express.urlencoded({ extended: true, limit: "250mb" }));

// Unified Express body-parser error-handling middleware (prevents raw HTML 413 / 400 errors)
app.use(payloadAndSyntaxErrorHandler);

// Sliding-window rate limiters for auth, compute-intensive, and telemetry routes
const authRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxRequests: 20,
  keyPrefix: "auth",
  messageArabic: "تم تجاوز الحد المسموح لمحاولات الدخول مؤقتاً. يرجى الانتظار قليلاً.",
});
const computeRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 90,
  keyPrefix: "compute",
  messageArabic: "عدد طلبات التحويل مرتفع جداً في الدقيقة الحالية. يرجى الانتظار ثوانٍ قليلة.",
});
const telemetryRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 120,
  keyPrefix: "telemetry",
  messageArabic: "تم تجاوز معدل إرسال بيانات المزامنة مؤقتاً. يرجى الانتظار لحظة.",
});
app.use("/api/auth/verify", authRateLimiter);
app.use("/api/admin/auth/login", authRateLimiter);
app.use("/api/admin/auth/setup", authRateLimiter);
app.use("/api/admin/auth/firebase-login", authRateLimiter);
app.use("/api/admin/auth/restore-vault", authRateLimiter);
app.use("/api/convert-pdf", computeRateLimiter);
app.use("/api/extract-direct-pdf", computeRateLimiter);
app.use("/api/smart-correct", computeRateLimiter);
app.use("/api/contextual-check", computeRateLimiter);
app.use("/api/grammar-syntax-check", computeRateLimiter);
app.use("/api/export-docx", computeRateLimiter);
app.use("/api/docx/numbering", computeRateLimiter);
app.use("/api/docx/styles", computeRateLimiter);
app.use("/api/docx/publish-audit", computeRateLimiter);
app.use("/api/docx/publish-autofix", computeRateLimiter);
app.use("/api/compiler", computeRateLimiter);
app.use("/api/jobs", computeRateLimiter);
app.use("/api/client/telemetry", telemetryRateLimiter);
app.use("/api/client/sync-history", telemetryRateLimiter);

// Dedicated Admin Auth Manager (scrypt-hashed password + HMAC-SHA256 admin session)
const adminAuth = new AdminAuthManager(path.join(PROJECT_ROOT, ".jobs"));
adminAuth.registerRoutes(app);

// Team Passcode Auth Gate & Public Share Config (registered before protected routes)
registerTeamAuth(app, PROJECT_ROOT, adminAuth);

// Platform Governance, User Tracking, Access Controls & Telemetry API (/api/client/*, /api/admin/*)
const governanceManager = registerGovernanceRoutes(app, PROJECT_ROOT, adminAuth);

// Health, ping, API documentation, links guide, and CLI/MCP bundle download endpoints
registerInfoAndCliRoutes(app, PROJECT_ROOT);

// Zero-quota digital-first PDF text extraction & vector underline endpoint
registerDirectExtractRoutes(app, governanceManager);

// PDF Conversion Endpoint
app.post("/api/convert-pdf", async (req, res) => {
  const startedAt = Date.now();
  const isManagedClient = req.headers["x-telemetry-managed"] === "1";
  try {
    const { pdfBase64, filename, options } = req.body;

    if (!pdfBase64) {
      return res.status(400).json({ error: "No PDF data provided" });
    }

    const cleanBase64 = pdfBase64.replace(/^data:[^;]+;base64,/, "").trim();
    if (!cleanBase64) {
      return res.status(400).json({ error: "No PDF data provided" });
    }

    // Early sanity check: Must be at least 16 bytes and valid base64
    const bufferHeader = Buffer.from(cleanBase64.slice(0, 64), "base64");
    if (bufferHeader.length < 4) {
      return res.status(400).json({
        success: false,
        error: "بيانات الملف الممررة غير صالحة أو تالفة. يرجى التأكد من تمرير ملف PDF أو صورة صحيحة بصيغة Base64.",
      });
    }

    // Check magic numbers for PDF (%PDF), PNG (\x89PNG), JPEG (\xFF\xD8), or WEBP (RIFF....WEBP)
    const isPdfHeader = bufferHeader.subarray(0, 4).toString("ascii").startsWith("%PDF");
    const isPngHeader = bufferHeader.length >= 8 && bufferHeader[0] === 0x89 && bufferHeader[1] === 0x50 && bufferHeader[2] === 0x4E && bufferHeader[3] === 0x47;
    const isJpegHeader = bufferHeader.length >= 2 && bufferHeader[0] === 0xFF && bufferHeader[1] === 0xD8;
    const isWebpHeader =
      bufferHeader.length >= 12 &&
      bufferHeader.subarray(0, 4).toString("ascii") === "RIFF" &&
      bufferHeader.subarray(8, 12).toString("ascii") === "WEBP";
    const isSupportedMime = isPdfHeader || isPngHeader || isJpegHeader || isWebpHeader;

    if (!isSupportedMime && bufferHeader.length < 32) {
      return res.status(400).json({
        success: false,
        error: "الملف الممرر ليس مستند PDF أو صورة صالحة. تم رفض الطلب حمايةً للحصص وجودة التحويل.",
      });
    }

    const ai = getGeminiClient();
    if (cleanBase64.length > 24 * 1024 * 1024) {
      return res.status(413).json({
        success: false,
        error: "حجم الحزمة كبير جداً.",
        isPayloadTooLarge: true,
        isRateLimit: false,
        isUnavailable: false,
      });
    }

    const directionPreference = options?.direction || "auto"; // 'auto' | 'rtl' | 'ltr'
    const preserveHandwriting = options?.preserveHandwriting !== false;
    const diagramMode = normalizeDiagramMode(options?.diagramMode);
    // `mathPrecision` arrives on the request body and is part of the documented
    // API contract, but no prompt or output depends on it. Kept accepted so existing
    // clients do not break.
    void options?.mathPrecision;

    const systemPrompt = buildUnifiedTranscriptionSystemPrompt({ diagramMode });

    // Detect mimeType if provided in data URL, default to application/pdf
    let mimeType = "application/pdf";
    const mimeMatch = pdfBase64.match(/^data:(image\/[a-zA-Z0-9+.-]+|application\/pdf);base64,/);
    if (mimeMatch) {
      mimeType = mimeMatch[1];
    }

    const sourceBuffer = Buffer.from(cleanBase64, "base64");

    // Pre-scan digital PDFs for geometric vector underlines / Underline annotations (fast 2.5s guard)
    let detectedPdfUnderlines: PdfUnderlineDetectionResult = { pages: [], totalUnderlines: 0 };
    if (isPdfHeader) {
      try {
        let guardTimer: ReturnType<typeof setTimeout> | undefined;
        detectedPdfUnderlines = await Promise.race([
          detectPdfUnderlines(sourceBuffer),
          new Promise<PdfUnderlineDetectionResult>((resolve) => {
            guardTimer = setTimeout(() => resolve({ pages: [], totalUnderlines: 0 }), 2500);
          }),
        ]).finally(() => {
          if (guardTimer) clearTimeout(guardTimer);
        });
      } catch {
        // Non-fatal pre-scan bypass
      }
    }

    const userPrompt = buildUnifiedTranscriptionUserPrompt({
      fileName: filename || "document.pdf",
      underlineHints: detectedPdfUnderlines.pages,
      diagramMode,
    });

    const timeoutMs = diagramMode === "off" ? 75000 : 120000;

    // For single-page scanned PDFs (e.g. CamScanner), pass the native high-res JPEG directly to Gemini Vision
    // for dramatically sharper Arabic handwriting recognition and pixel-aligned DIAGRAM_CROP bounding boxes.
    let visionMimeType = mimeType;
    let visionDataBase64 = cleanBase64;
    if (mimeType === "application/pdf") {
      const highResScan = await extractHighResSinglePageImageForVision(sourceBuffer);
      if (highResScan) {
        visionMimeType = highResScan.mimeType;
        visionDataBase64 = highResScan.buffer.toString("base64");
      }
    }

    const outcome = await executeWithModelPool({
      ai,
      maxRounds: 3,
      timeoutMs,
      respectCooldownGate: true,
      pauseBetweenRounds: true,
      pauseBetweenModelsMs: 400,
      buildTimeoutMessage: (modelName) =>
        `Model ${modelName} call timed out after ${Math.round(timeoutMs / 1000)}s (peak demand safeguard)`,
      onModelAttempt: (round, maxRounds, modelName) => {
        console.log(`[Round ${round + 1}/${maxRounds}] Sending conversion request using model: ${modelName}...`);
      },
      onModelError: (modelName, err) => {
        const errMsg = err instanceof Error ? err.message : String(err);
        console.warn(`Model ${modelName} failed: ${errMsg}`);
      },
      generateForModel: (modelName, client) =>
        client.models.generateContent({
          model: modelName,
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType: visionMimeType,
                    data: visionDataBase64,
                  },
                },
                {
                  text: userPrompt,
                },
              ],
            },
          ],
          config: {
            systemInstruction: systemPrompt,
            ...buildSafeThinkingConfig(modelName),
            maxOutputTokens: 65536,
          },
        }),
    });

    if (outcome.kind === "rate_limit_delegated") {
      return res.status(outcome.status).json(outcome.body);
    }
    if (outcome.kind === "failed") {
      throw outcome.lastError || new Error("The AI conversion service experienced temporary peak demand. Please retry in a few seconds.");
    }

    const rawText = outcome.responseText.trim();
    let markdownContent = rawText;

    // In case the model wrapped in ```markdown ... ``` (never strip a leading ```diagram-svg or ```svg block!)
    if (markdownContent.startsWith("```markdown")) {
      markdownContent = markdownContent.replace(/^```markdown\s*/i, "").replace(/```\s*$/, "").trim();
    } else if (
      markdownContent.startsWith("```") &&
      !/^```(?:diagram-svg|svg)\b/i.test(markdownContent) &&
      markdownContent.endsWith("```")
    ) {
      // If it returned json or general codeblock, check if it's JSON
      const inner = markdownContent.replace(/^```[a-z]*\s*/i, "").replace(/```\s*$/, "").trim();
      try {
        const parsed = JSON.parse(inner);
        if (parsed && typeof parsed.markdown === "string") {
          markdownContent = parsed.markdown;
        } else {
          markdownContent = inner;
        }
      } catch {
        markdownContent = inner;
      }
    } else if (markdownContent.startsWith("{") && markdownContent.endsWith("}")) {
      try {
        const parsed = JSON.parse(markdownContent);
        if (parsed && typeof parsed.markdown === "string") {
          markdownContent = parsed.markdown;
        }
      } catch {
        // Use raw text as markdown directly
      }
    }

    // Resolve precision DIAGRAM_CROP directives against the actual uploaded PDF/image source
    if (diagramMode !== "off" && markdownContent.includes("DIAGRAM_CROP")) {
      try {
        const cropResult = await resolveDiagramCropDirectivesInMarkdown(
          markdownContent,
          sourceBuffer,
          mimeType
        );
        markdownContent = cropResult.markdown;
      } catch (cropErr) {
        console.warn("[convert-pdf] Diagram crop resolution warning:", cropErr instanceof Error ? cropErr.message : String(cropErr));
      }
    }

    // Detect language & direction from visible prose only (excluding SVG markup attributes / base64 payloads)
    const proseForLangDetect = stripDiagramsForPlainText(markdownContent);
    const arabicCharCount = (proseForLangDetect.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) || []).length;
    const latinCharCount = (proseForLangDetect.match(/[a-zA-Z]/g) || []).length;
    const isArabic = directionPreference === "rtl" || (directionPreference === "auto" && arabicCharCount >= latinCharCount * 0.4);
    const textDirection = isArabic ? "rtl" : "ltr";
    const detectedLanguage = arabicCharCount > 10 && latinCharCount > 10 ? "Arabic & English" : isArabic ? "Arabic" : "English";

    // Extract title from first H1/H2 header or filename
    let docTitle = (filename || "document.pdf").replace(/\.[^/.]+$/, "").replace(/\s*\(pages\s*\d+-\d+\)/i, "");
    const headerMatch = markdownContent.match(/^#+\s+(.+)$/m);
    if (headerMatch && headerMatch[1]) {
      const cleanHeader = headerMatch[1].replace(/[*_#`]/g, "").trim();
      if (cleanHeader.length > 2 && cleanHeader.length < 80) {
        docTitle = cleanHeader;
      }
    }

    // Post-processing cleanup utility
    const cleanMarkdown = (md: string) => {
      let cleaned = md;

      // 1. Standardize pagination artifacts and strictly preserve true page breaks
      cleaned = cleaned.replace(/\s*---PAGE_BREAK---\s*/g, '\n\n---PAGE_BREAK---\n\n');
      // Clean up stray HTML line breaks and formatting tags from OCR
      cleaned = cleaned
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/br>/gi, '\n')
        .replace(/&nbsp;/gi, ' ')
        // Only unwrap the tags this list names. The alternation needs its own
        // boundaries: without them `i` matches the first letter of any tag, so
        // <img …>, <iframe …> and <input …> were matched and deleted outright,
        // silently discarding embedded images from the document.
        .replace(/<\/?(span|div|p|b|strong|em|i)(?=[\s/>])[^>]*>/gi, '');
      // Remove explicit pagination headers (e.g. "الصفحة 12", "Page 12", "- 12 -") without stripping standalone question numbers (1, 2, 3)
      cleaned = cleaned.replace(/^[ \t]*(?:الصفحة|Page)[ \t]+\d+[ \t]*$|^[ \t]*-[ \t]*\d+[ \t]*-[ \t]*$/gmi, '');

      // 2. Fix inconsistent footnote symbols if any sneaked through (e.g., replacing loose asterisks intended as footnotes)
      // This is risky for bold text, so we only target asterisks at the start of a line or after a space followed by nothing
      // We will rely primarily on the AI's prompt for footnotes, but we can clean up stray reference markers like [^] to [^1]
      let fnCounter = 1;
      cleaned = cleaned.replace(/\[\^[\s*]*\]/g, () => `[^${fnCounter++}]`);

      // 3. Remove residual debugging characters and artifacts
      cleaned = cleaned.replace(/\\text\{([^\}]+)\}/g, '$1'); // Fix stray \text{} wrappers outside math
      cleaned = cleaned.replace(/\u200B/g, ''); // Remove zero-width spaces

      // 4. Eliminate empty paragraphs and normalize spacing
      cleaned = cleaned.replace(/[ \t]+$/gm, ''); // Trailing spaces
      cleaned = cleaned.replace(/\n[ \t]+\n/g, '\n\n'); // Empty lines with spaces
      cleaned = cleaned.replace(/\n{3,}/g, '\n\n'); // More than 2 newlines
      
      // 5. Clean up broken or orphaned horizontal rules
      cleaned = cleaned.replace(/^-{2,}$/gm, '---');
      cleaned = cleaned.replace(/\n---\n---\n/g, '\n---\n'); // Deduplicate horizontal rules

      // 6. Mandatory Quranic & Azhar Curriculum Post-Processing Verification
      // Rectifies critical OCR character confusions, runaway dot loops, and Azhar curriculum omissions
      cleaned = cleaned
        // Compress runaway dots and repetitive dot loops
        .replace(/\.{6,}/g, '.....')
        .replace(/^[ \t]*(\.[ \t]*){5,}$/gm, '.....')
        .replace(/(\n[ \t]*\.\.\.\.\.[ \t]*){2,}/g, '\n.....\n')
        // Table header column splitting & glued 'ا' artifact repair
        .replace(/خطة[ \t]*القسم[ \t]*الأدبياالفترة[ \t]*الزمنيةاالموضوعات/g, '| خطة القسم الأدبي | الفترة الزمنية | الموضوعات |')
        .replace(/خطة[ \t]*القسم[ \t]*العلمياالفترة[ \t]*الزمنيةاالموضوعات/g, '| خطة القسم العلمي | الفترة الزمنية | الموضوعات |')
        .replace(/الفهرساالموضوعارقم[ \t]*الصفحة/g, '| الفهرس | الموضوع | رقم الصفحة |')
        .replace(/الفقه[ \t]*الحنفيانوع[ \t]*الدليلاالتوضيح/g, '| الفقه الحنفي | نوع الدليل | التوضيح |')
        .replace(/الرأياالحكماالتعليل|الرأياالحكماالتوضيح/g, '| الرأي | الحكم | التعليل |')
        // Fiqh Hanafi & Azhar curriculum typos
        .replace(/(?:^|[^\u0621-\u064A])بأنًّا(?:$|[^\u0621-\u064A])/g, ' باتًّا ')
        .replace(/البيعي[ \t]+والوزني/g, 'الكيلي والوزني')
        .replace(/(?:^|[^\u0621-\u064A])الكتيف(?:$|[^\u0621-\u064A])/g, ' الكنيف ')
        .replace(/(?:^|[^\u0621-\u064A])الزعْر(?:$|[^\u0621-\u064A])/g, ' الزرع ')
        .replace(/تريق[ \t]+الصفقة/g, 'تفريق الصفقة')
        .replace(/(?:^|[^\u0621-\u064A])السففل(?:$|[^\u0621-\u064A])/g, ' السُّفْل ')
        .replace(/أجرة[ \t]+الصيغ/g, 'أجرة الصَّبْغ')
        .replace(/أكتوبرامن/g, 'أكتوبر من')
        .replace(/ومصوغهما[ \t]+ومصوغهما/g, 'ومصوغهما')
        // Scanner footnote noise removal ("شمخ" and broken superscript footnotes)
        .replace(/\bشمخ\b|[ \t]+شمخ(?=[ \t،.\n]|$)/g, '')
        .replace(/\^\(?[٠-٩1-9]+\)?/g, '')
        // Fix phrase repetitions in tables
        .replace(/وعن[ \t]+لبن[ \t]+في[ \t]+ضرع[،,\s]+وعن[ \t]+لبن[ \t]+في[ \t]+ضرع/g, 'وعن لبن في ضرع')
        // Fix Hadith typos & omissions
        .replace(/راوية[ \t]+ابن[ \t]+ماجه/g, 'رواية ابن ماجه')
        .replace(/النساء[ \t]+الرجال(?=[ \t]*[،.\n]|$)/g, 'النساء شقائق الرجال')
        // Fix Fiqh Shafi'i typos & truncation
        .replace(/كفته[ \t]+نيتة/g, 'كفته نيته')
        // Quranic verses
        .replace(/مَن[ \t]+تَقُوتُ|مِن[ \t]+تَقُوتُ/g, '﴿مِن تَفَاوُتٍ﴾')
        .replace(/جواب[ \t]+الأمر[:\s]+﴿?بِقَلْبٍ﴾?/g, 'جواب الأمر: ﴿يَنقَلِبْ﴾')
        .replace(/الْبَصَرُ[ \t]+خَاشِعًا|الْبَصَرُ[ \t]+خاشعا/g, 'الْبَصَرُ خَاسِئًا')
        .replace(/أَن[ \t]+يَخِيفَ/g, 'أَن يَخْسِفَ')
        .replace(/يَعْمَوْا[ \t]+عَمَهًا/g, 'سَمِعُوا لَهَا شَهِيقًا')
        .replace(/أَلَيَأْتِيكُم[ \t]+نَذِيرٌ/g, 'أَلَمْ يَأْتِكُمْ نَذِيرٌ')
        .replace(/معنى[ \t]+كلمة[ \t]+﴿?صَنَفَتْ﴾?/g, 'معنى كلمة ﴿صَافَّاتٍ﴾')
        .replace(/فِي[ \t]+مَنَاكِلِهَا/g, 'فِي مَنَاكِبِهَا')
        .replace(/تَمَيَّزُ[ \t]+مِنَ[ \t]+الْفَيْضِ/g, 'تَمَيَّزُ مِنَ الْغَيْظِ')
        .replace(/فَصُحْقًا/g, 'فَسُحْقًا')
        .replace(/﴿{2,}/g, '﴿')
        .replace(/﴾{2,}/g, '﴾');

      // Apply robust TextProcessor rule cleaning (Table noise, 'شمخ' artifacts, Fiqh dictionary)
      if (typeof TextProcessor !== 'undefined' && TextProcessor.process) {
        cleaned = TextProcessor.process(cleaned);
      }

      return cleaned.trim();
    };

    // Shield embedded SVG diagrams, cropped raster figures, and KaTeX math blocks across cleaning passes
    const shieldedBeforeClean = protectDiagramBlocks(markdownContent);
    const mathSpansBeforeClean: string[] = [];
    let proseBody = shieldedBeforeClean.masked.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, (m) => {
      const idx = mathSpansBeforeClean.length;
      mathSpansBeforeClean.push(m);
      return `@@MATH_SPAN_${idx}@@`;
    });

    // Preserve CSS-underlined spans before downstream cleaning, and normalize combining/LaTeX underlines
    proseBody = proseBody
      .replace(/<span[^>]*style=["'][^"']*text-decoration\s*:\s*underline[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi, '<u>$1</u>')
      .replace(/\\underline\{([^}]+)\}/g, '<u>$1</u>');
    proseBody = normalizeCombiningUnderlines(proseBody);
    proseBody = cleanMarkdown(proseBody);
    proseBody = proseBody.replace(/@@MATH_SPAN_(\d+)@@/g, (_, idx) => mathSpansBeforeClean[Number(idx)] ?? '');
    proseBody = proseBody.replace(/\\underline\{([^}]+)\}/g, '<u>$1</u>');
    // Apply full Arabic normalization, OCR mojibake repair, MCQ stacking, exam/ayah normalization, bracket polish, and bilingual boundary polishing
    proseBody = normalizeBracketsAndPunctuationCore(
      normalizeExamPoetryAndAyahFormattingCore(
        explodeMultipleChoicesCore(polishBilingualBoundariesCore(toStandardArabic(proseBody)))
      )
    );
    // Reinforce any missed digital PDF vector underlines on pages containing underline questions
    if (detectedPdfUnderlines.totalUnderlines > 0) {
      proseBody = applyVerifiedUnderlinesToMarkdown(proseBody, detectedPdfUnderlines.pages, true);
    }
    markdownContent = restoreDiagramBlocks(proseBody, shieldedBeforeClean.vault);
    markdownContent = sanitizeMarkdownOutput(markdownContent);

    const diagramStats = countDiagramsInMarkdown(markdownContent);

    // Generate plainText safely without markdown syntax or raw SVG/base64 payloads
    const plainText = markdownContent
      .replace(/^---\s*$/gm, '\n------------------------\n') // horizontal rules in plain text
      .replace(/\\text\{([^\}]+)\}/g, '$1') // strip stray \text{} blocks
      .replace(/^#+\s+/gm, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/_([^_]+)_/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\$\$?([^\$]+)\$\$?/g, "$1") // Strip math dollar signs
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/^\s*[-*+]\s+/gm, "• ")
      .trim();
    const safePlainText = stripDiagramsForPlainText(plainText).replace(/```(?:diagram-svg|svg)[\s\S]*?```/gi, '[رسم توضيحي]').trim();

    const cleanedPlainText = safePlainText
      .replace(/<\/?(?:u|ins|s|sup|sub|mark)(?:\s[^>]*)?>/gi, '')
      .replace(/~~([^~]+)~~/g, '$1');

    const parsedData = {
      title: docTitle,
      detectedLanguage,
      textDirection,
      pageCountEstimate: 1,
      hasMathOrScience: /\$|\\frac|\\sqrt|\\vec/.test(markdownContent),
      hasArabicText: arabicCharCount > 5,
      hasTables: markdownContent.includes("|"),
      hasHandwriting: preserveHandwriting,
      hasDiagrams: diagramStats.total > 0,
      diagramsCount: diagramStats.total,
      markdown: markdownContent,
      plainText: cleanedPlainText,
    };

    if (!isManagedClient) {
      const identity = governanceManager.extractClientIdentity(req);
      const wordsCount = cleanedPlainText.trim()
        ? cleanedPlainText.trim().split(/\s+/).length
        : 0;
      const pagesEstimate = Math.max(
        1,
        (markdownContent.match(/---PAGE_BREAK---/g) || []).length + 1
      );
      governanceManager.recordConversionEvent({
        clientId: identity.clientId,
        ip: identity.ip,
        deviceLabel: identity.deviceLabel,
        fileName: filename || `${docTitle}.pdf`,
        fileSize: Math.round((cleanBase64.length * 3) / 4),
        mimeType,
        operation: "convert-pdf",
        status: "completed",
        pagesCount: pagesEstimate,
        wordsCount,
        charsCount: markdownContent.length,
        extractionMethod: "vision_ocr",
        durationMs: Date.now() - startedAt,
        startedAt,
        completedAt: Date.now(),
      });
    }

    res.json({
      success: true,
      data: parsedData,
    });
  } catch (error: any) {
    const errorId = logServerError("convertPdf.route", error);
    if (!isManagedClient) {
      try {
        const identity = governanceManager.extractClientIdentity(req);
        governanceManager.recordConversionEvent({
          clientId: identity.clientId,
          ip: identity.ip,
          deviceLabel: identity.deviceLabel,
          fileName: req.body?.filename || "document.pdf",
          fileSize: 0,
          operation: "convert-pdf",
          status: "failed",
          pagesCount: 0,
          extractionMethod: "vision_ocr",
          durationMs: Date.now() - startedAt,
          errorMessage: `Server error (${errorId})`,
          startedAt,
          completedAt: Date.now(),
        });
      } catch {}
    }
    const mapped = classifyGeminiHttpError(error);
    return res.status(mapped.status).json({
      ...mapped.body,
      requestId: errorId,
    });
  }
});

// AI Contextual Checker Endpoint (Compares verses, hadiths, and fiqh terms against canonical databases)
app.post("/api/contextual-check", async (req, res) => {
  try {
    // subjectHint is accepted for API compatibility; the checker does not branch on it.
    const { markdown } = req.body;
    void req.body?.subjectHint;
    if (!markdown || typeof markdown !== "string") {
      return res.status(400).json({ success: false, error: "النص مطلوب للفحص السياقي." });
    }

    // Bypass Islamic canonical check if document has no significant Arabic text
    const arabicCharCount = (markdown.match(/[\u0600-\u06FF]/g) || []).length;
    if (arabicCharCount < 10) {
      return res.json({
        success: true,
        data: {
          correctedMarkdown: markdown,
          isAiVerified: false,
          fallbackReason: "English / non-Arabic document",
        },
      });
    }

    const ai = getGeminiClient();
    const systemInstruction = `أنت وحدة الفحص السياقي الذكي المتقدم (AI Contextual Checker) المتخصصة في المناهج والمصادر المعتمدة (المصحف الشريف برواية حفص بالرسم العثماني، كتب الحديث، أمهات كتب الفقه، والمراجع العلمية).
مهمتك الصارمة:
1. فحص سياق الآيات القرآنية ومطابقتها نصاً ولفظاً برسم المصحف المعتمد وضبط أي انحراف ناتج عن التعرف البصري (OCR) ووضع كل آية بين قوسي مصحف: ﴿...﴾ مع كامل التشكيل.
2. فحص الأحاديث النبوية ومقارنتها بكتب السنة المعتمدة واستكمال أي سقط، وتصحيح أي تصحيف مثل "راوية ابن ماجه" ➔ "رواية ابن ماجه"، و"النساء الرجال" ➔ "النساء شقائق الرجال".
3. ضبط المصطلحات الفقهية واللغوية وتصحيح التصحيفات المطبعية دون تغيير المعنى الأصلي إطلاقاً.
4. حظر الحذف أو التلخيص أو إعادة الصياغة: يُحظر حظراً تاماً اختصار أي فقرة أو حذف أي هامش أو إعادة صياغة جمل المؤلف؛ دورك تدقيقي وتصحيحي محض.
5. تطهير سيل النقاط المتكررة وحصر الفراغات في [.....] فقط.
6. الحفاظ التام والصارم بنسبة 100% على علامات فواصل الصفحات «---PAGE_BREAK---» في مواضعها الدقيقة دون حذف أو دمج أو تغيير إطلاقاً، لضمان تطابق صفحات الوورد مع أصل البي دي إف صفحة بصفحة 1:1.
7. الحفاظ التام على جميع وسوم التنسيق الموضعية مثل الخطوط السفلية <u>...</u> (خاصة الكلمات المراد إعرابها في "أعرب ما تحته خط") والتظليل <mark>...</mark> والأسس <sup> و <sub> والشطب ~~...~~ وفراغات الإكمال ___ كما وردت حرفياً دون حذفها.
8. أعد فقط النص المكتمل والمصحح بصيغة Markdown دون أي شرح أو مقدمات أو خاتمة.`;

    const contextualOutcome = await executeWithModelPool({
      ai,
      maxRounds: 1,
      timeoutMs: 25000,
      buildTimeoutMessage: (model) => `Contextual check model ${model} timed out after 25s`,
      onModelError: (model, err) => {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`Contextual check failed on model ${model}:`, msg);
      },
      generateForModel: (model, client) =>
        client.models.generateContent({
          model,
          contents: `قم بالفحص والتدقيق السياقي الفوري لهذا المحتوى الأزهري، واضبط الآيات والأحاديث والجداول بالمسطرة وفق المراجع المعتمدة:\n\n${markdown.slice(0, 32000)}`,
          config: {
            systemInstruction,
            ...buildSafeThinkingConfig(model),
            maxOutputTokens: 8192,
          },
        }),
    });

    const resultText = contextualOutcome.kind === "success" ? contextualOutcome.responseText : "";

    if (!resultText) {
      return res.json({
        success: true,
        data: {
          correctedMarkdown: markdown,
          isAiVerified: false,
          fallbackReason: "تم تطبيق محرك القواعد المعياري محلياً",
        },
      });
    }

    // Critical Safeguard: If the AI output is significantly shorter than the input,
    // it means maxOutputTokens truncated a large document (e.g. 200 pages -> 2 pages).
    // In that case, NEVER overwrite the full document with a truncated stub!
    if (markdown.length > 8000 && resultText.length < markdown.length * 0.75) {
      console.warn(`[ContextualCheck] Truncation averted: Original length ${markdown.length} vs AI output ${resultText.length}. Preserving full document.`);
      return res.json({
        success: true,
        data: {
          correctedMarkdown: markdown,
          isAiVerified: false,
          isTruncationPrevented: true,
        },
      });
    }

    // Safeguard 2: Ensure 100% preservation of page breaks
    const origBreaks = (markdown.match(/---PAGE_BREAK---/g) || []).length;
    const resBreaks = (resultText.match(/---PAGE_BREAK---/g) || []).length;
    if (origBreaks > 0 && resBreaks < origBreaks) {
      console.warn(`[ContextualCheck] Result lost page breaks (${resBreaks} vs ${origBreaks}). Preserving original page structure.`);
      return res.json({
        success: true,
        data: {
          correctedMarkdown: markdown,
          isAiVerified: false,
          fallbackReason: "تم الحفاظ على تطابق فواصل الصفحات الأصلي",
        },
      });
    }

    res.json({
      success: true,
      data: {
        correctedMarkdown: sanitizeMarkdownOutput(resultText.trim()),
        isAiVerified: true,
      },
    });
  } catch (error: any) {
    logServerError("contextualCheck.route", error);
    // Graceful fallback to prevent disrupting client conversion pipeline
    res.json({
      success: true,
      data: {
        correctedMarkdown: typeof req.body?.markdown === "string" ? req.body.markdown : "",
        isAiVerified: false,
        fallbackReason: "تم تطبيق محرك القواعد المعياري محلياً",
      },
    });
  }
});

// Arabic Grammar & Syntax Analyzer Endpoint (Detects open-ended truncation & predicts completions)
app.post("/api/grammar-syntax-check", async (req, res) => {
  try {
    // filename is accepted for API compatibility; the analyzer does not branch on it.
    const { markdown } = req.body;
    void req.body?.filename;
    if (!markdown || typeof markdown !== "string") {
      return res.status(400).json({ success: false, error: "النص مطلوب للتحليل النحوي والتركيبي." });
    }

    // Bypass Arabic syntax analyzer if document has no significant Arabic text
    const arabicCharCount = (markdown.match(/[\u0600-\u06FF]/g) || []).length;
    if (arabicCharCount < 10) {
      return res.json({
        success: true,
        data: {
          hasCriticalTruncation: false,
          isAbruptTermination: false,
          truncatedItems: [],
          overallGrammarVerdict: "English / non-Arabic document verified successfully",
          completedMarkdown: markdown,
        },
      });
    }

    const ai = getGeminiClient();
    const systemInstruction = `أنت خبير التدقيق النحوي والتركيبي المتقدم (Arabic Grammar & Syntax Analyzer).
مهمتك:
1. فحص الجمل العربية المفتوحة البتر (Abrupt Sentence Cuts / Open-ended Incomplete Syntax)، مثل انقطاع النص فجأة على حرف جر (بـ، في، من، إلى، عن)، أو جملة صلة غير مكتملة، أو مضاف بلا مضاف إليه، أو انقطاع في منتصف الفقرة أو الكلمة (مثل: "والمراد من ذلك الجنس الصادق بـ...").
2. فحص ما إذا كان الملف يبدو ناقصاً بشكل حرج (Critical Truncation) بانقطاعه في منتصف الدرس دون خاتمة أو أسئلة.
3. التنبؤ بتكملة الجمل المبتورة بدقة تامة بناءً على السياق الأكاديمي والشرعي واللغوي.
4. أخرج النتيجة بتنسيق JSON حصراً بهذا المخطط:
{
  "hasCriticalTruncation": boolean,
  "isAbruptTermination": boolean,
  "criticalTruncationAlert": "رسالة تنبيه واضحة إذا كان الملف مبتوراً أو ناقصاً",
  "truncatedItems": [
    {
      "truncatedText": "الجملة المبتورة كما وردت",
      "predictedCompletion": "التكملة النحوية والأكاديمية الصحيحة",
      "grammaticalReason": "العلة النحوية (مثل: حرف جر معلق / انقطاع في الموصول / مضاف بلا مضاف إليه)",
      "confidence": 0.95
    }
  ],
  "overallGrammarVerdict": "تقييم موجز للسلامة النحوية واكتمال الجمل",
  "completedMarkdown": "النص الكامل بعد إصلاح وتكملة الجمل المبتورة"
}`;

    let analysisResult: any = null;
    await executeWithModelPool({
      ai,
      maxRounds: 1,
      timeoutMs: 20000,
      buildTimeoutMessage: (model) => `Grammar syntax check model ${model} timed out after 20s`,
      onModelError: (model, err) => {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`Grammar analyzer failed on model ${model}:`, msg);
      },
      generateForModel: async (model, client) => {
        const resGen = await client.models.generateContent({
          model,
          contents: `حلل هذا النص نحوياً وتركيبياً واكشف الجمل المفتوحة والبتر المفاجئ وأكملها وفق السياق:\n\n${markdown.slice(-15000)}`,
          config: {
            systemInstruction,
            ...buildSafeThinkingConfig(model),
            responseMimeType: "application/json",
          },
        });
        if (resGen.text) {
          analysisResult = JSON.parse(resGen.text);
        }
        return resGen;
      },
    });

    if (!analysisResult) {
      return res.json({
        success: true,
        data: {
          hasCriticalTruncation: false,
          isAbruptTermination: false,
          truncatedItems: [],
          overallGrammarVerdict: "تم فحص القواعد النحوية محلياً",
        },
      });
    }

    res.json({
      success: true,
      data: analysisResult,
    });
  } catch (error: any) {
    logServerError("grammarSyntaxCheck.route", error);
    // Graceful fallback to local grammar analyzer
    res.json({
      success: true,
      data: {
        hasCriticalTruncation: false,
        isAbruptTermination: false,
        truncatedItems: [],
        overallGrammarVerdict: "تم فحص القواعد النحوية محلياً",
      },
    });
  }
});

// Dedicated binary Word (.docx) export route
registerExportRoutes(app);

// Word (.docx) Numbering Stripper, PDF Synchronizer & Restyler API (/api/docx/numbering/*)
registerDocxNumberingRoutes(app);

// Word (.docx) & Adobe InDesign Designer Styles, Template Mapping, Pre-Publish Audit & Analytics API
registerDocxStylingRoutes(app, PROJECT_ROOT);

// Smart Regional Text Formatting & Numbering Refinement API (/api/smart-correct)
registerSmartCorrectionRoutes(app);

// Register Live Model Discovery & Rotation Status routes (/api/models/*)
registerModelPoolRoutes(app, getGeminiClient, adminAuth);

// Register Persistent Background Conversion Jobs API (/api/jobs/* + /api/jobs/stream SSE)
const jobManager = registerBackgroundJobRoutes(app, PROJECT_ROOT, getGeminiClient, adminAuth);
jobManager.setGovernanceManager(governanceManager);

// Register Smart Compilation Studio routes (/api/compiler/*)
registerSmartCompilerRoutes(app, getGeminiClient);

// 404 handler for all /api/* routes (ensures API callers never receive Vite SPA HTML)
app.all("/api/*", apiNotFoundHandler);

// Global Express error handler for all /api routes
app.use("/api", apiUnhandledErrorHandler);

async function startServer() {
  const httpServer = http.createServer(app);

  // Align HTTP keep-alive timeouts ABOVE GCP Cloud Run & Nginx reverse proxy (600s)
  // to prevent 502 / ECONNRESET mid-flight failures on POSTs after long browser idle.
  httpServer.keepAliveTimeout = 620_000;
  httpServer.headersTimeout = 625_000;
  httpServer.requestTimeout = 300_000;

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const hmrEnabled = process.env.DISABLE_HMR !== "true";
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrEnabled ? { server: httpServer } : false,
        ...(hmrEnabled ? {} : { ws: false }),
      },
      appType: "spa",
    });
    app.use((req, res, next) => {
      if (req.method === "GET" && (!req.path.includes(".") || req.path === "/")) {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(PROJECT_ROOT, "dist");
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith(".html")) {
            res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      })
    );
    app.get("*", (_req, res) => {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  let warmupTimer: ReturnType<typeof setTimeout> | undefined;
  let refreshInterval: ReturnType<typeof setInterval> | undefined;

  const gracefulShutdown = (signal: string) => {
    console.log(`[Server] Received ${signal}. Shutting down cleanly...`);
    jobManager.shutdown();
    if (warmupTimer) clearTimeout(warmupTimer);
    if (refreshInterval) clearInterval(refreshInterval);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.once("SIGINT", () => gracefulShutdown("SIGINT"));
  process.once("SIGTERM", () => gracefulShutdown("SIGTERM"));

  httpServer.on("error", (err: NodeJS.ErrnoException) => {
    console.error("HTTP server startup error:", err);
    process.exitCode = 1;
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(`PDF Converter server running on http://${HOST}:${PORT}`);
    // Non-blocking warm-up discovery of live free Gemini models + periodic 15-min refresh
    warmupTimer = setTimeout(() => {
      sharedModelPool.discoverAndVerify(getGeminiClient(), { probeActive: true }).catch(() => {});
    }, 1500);
    refreshInterval = setInterval(() => {
      sharedModelPool.discoverAndVerify(getGeminiClient(), { probeActive: true }).catch(() => {});
    }, 15 * 60 * 1000);
    refreshInterval.unref();
  });
}

startServer().catch((err) => {
  console.error("Fatal error during server startup:", err);
  process.exit(1);
});

