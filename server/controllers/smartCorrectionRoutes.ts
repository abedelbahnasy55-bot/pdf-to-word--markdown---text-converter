import type { Express } from "express";
import { Type } from "@google/genai";
import { executeWithModelPool, getGeminiClient } from "../clients/geminiClient.js";
import { buildSafeThinkingConfig } from "../modelPool.js";
import { logServerError, sanitizeMarkdownOutput } from "../utils/errorLogger.js";
import { polishBilingualBoundariesCore } from "../../shared/arabicPipelineCore.js";

export type SmartCorrectionMode =
  | "numbering_and_format"
  | "numbering_only"
  | "arabic_poetry_tables"
  | "exam_structure"
  | "grammar_underlines"
  | "custom_instruction";

const ALLOWED_MODES = new Set<SmartCorrectionMode>([
  "numbering_and_format",
  "numbering_only",
  "arabic_poetry_tables",
  "exam_structure",
  "grammar_underlines",
  "custom_instruction",
]);

const MAX_SELECTED_TEXT_CHARS = 60_000;
const MAX_CONTEXT_CHARS = 2_000;
const MAX_INSTRUCTION_CHARS = 1_000;

function stripControlChars(input: string): string {
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

function countNormalizedWords(text: string): number {
  const cleaned = text
    .replace(/<\/?u>/gi, " ")
    .replace(/[#*_`~|>[\](){}«»﴿﴾.,،؛:؟!?\-–—]/g, " ")
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function buildModeGuidance(mode: SmartCorrectionMode): string {
  switch (mode) {
    case "numbering_only":
      return [
        "Focus strictly on repairing and standardizing numbering hierarchy and sequences:",
        "- Remove floating orphan question headers (such as standalone 'س١٤:' or 'س٥:' lines above prompts).",
        "- Remove double prefixes on the same line (e.g., 'س٢٥: ١-' -> keep one clean prefix).",
        "- Fix broken multiple-choice sequences (e.g., (أ)(ب)(أ)(ب) -> (أ)(ب)(ج)(د) or ①②③④ as consistent with context).",
        "- Fix duplicate consecutive item numbers (e.g., ٤- followed by ٤- -> ٤- then ٥-).",
        "- Remove stray empty True/False parentheses '( )' that leaked onto non-True/False questions.",
        "- Do NOT alter body wording or prose outside the numbering markers.",
      ].join("\n");
    case "arabic_poetry_tables":
      return [
        "Focus on classical Arabic poetry hemistich alignment and Markdown tables:",
        "- Align two-hemistich Arabic poetry verses cleanly (either balanced 2-column Markdown tables or clean separated hemistich lines matching the surrounding document style).",
        "- Repair malformed Markdown tables so every row has the exact same column count and valid separator row.",
        "- Keep every poetic word and diacritic 100% verbatim.",
      ].join("\n");
    case "exam_structure":
      return [
        "Focus on academic/exam structural clarity:",
        "- Clearly format exam titles, main question headings (e.g. [السؤال الأول]:), sub-sections ((أ), (ب)), numbered items (١-، ٢-), and multiple-choice options on separate clean lines.",
        "- Preserve marks/grades, footnotes, and instructions verbatim.",
      ].join("\n");
    case "grammar_underlines":
      return [
        "Focus on Arabic grammar/parsing exam formatting ('أعرب ما تحته خط'):",
        "- Keep and repair inline <u>...</u> underline HTML tags cleanly around underlined target words.",
        "- NEVER replace <u>...</u> with Markdown strikethrough (~...~) or bold/italic unless already bold.",
        "- Keep all Arabic diacritics (تشكيل) and grammatical examples 100% intact.",
      ].join("\n");
    case "custom_instruction":
      return [
        "Follow the user's explicit formatting/numbering instruction precisely while preserving every word of the source content verbatim.",
      ].join("\n");
    case "numbering_and_format":
    default:
      return [
        "Perform comprehensive formatting & numbering refinement on the selected excerpt:",
        "- Repair numbering hierarchy, orphan labels (e.g. standalone 'س١٤:'), double prefixes, broken choice sequences, and duplicate item numbers.",
        "- Improve paragraph breaks, list structure, Markdown tables, poetry hemistichs, and bilingual RTL/LTR spacing.",
        "- Preserve 100% of the factual/literary wording without omitting, summarizing, or paraphrasing anything.",
      ].join("\n");
  }
}

export function buildSmartCorrectionSystemPrompt(options: {
  mode: SmartCorrectionMode;
  preserveQuranVerses: boolean;
  preserveUnderlines: boolean;
}): string {
  return [
    "You are an expert Arabic & Bilingual Publishing Editor specializing in verbatim document formatting, exam typography, and numbering precision.",
    "",
    "ABSOLUTE INVARIANTS (NEVER VIOLATE):",
    "1. NEVER summarize, paraphrase, omit, shorten, or invent body text. Keep every sentence, question, footnote, and choice verbatim.",
    options.preserveQuranVerses
      ? "2. Keep all Quranic verses strictly in Uthmani script inside ﴿...﴾ brackets untouched."
      : "2. Preserve religious citations carefully.",
    options.preserveUnderlines
      ? "3. Preserve all underlined phrases strictly as <u>...</u> tags — NEVER convert them to ~strikethrough~ or remove the tags."
      : "3. Preserve inline HTML formatting tags cleanly.",
    "4. Preserve all KaTeX math expressions ($...$ and $$...$$) and page breaks (---PAGE_BREAK---) exactly.",
    "5. Output ONLY valid JSON matching the requested schema: { correctedText, summaryArabic, changesList }.",
    "   - correctedText: the refined replacement for the selected region ONLY (do NOT include contextBefore or contextAfter).",
    "   - summaryArabic: concise 1-sentence Arabic summary of the adjustments made.",
    "   - changesList: array of 1 to 8 short Arabic bullet descriptions of concrete formatting/numbering adjustments made.",
    "",
    "TASK MODE GUIDANCE:",
    buildModeGuidance(options.mode),
  ].join("\n");
}

export function parseSmartCorrectionModelOutput(
  rawText: string,
  fallbackSelectedText: string
): { correctedText: string; summaryArabic: string; changesList: string[] } {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) {
    return {
      correctedText: fallbackSelectedText,
      summaryArabic: "لم يتم إجراء تغييرات على النص المحدد.",
      changesList: [],
    };
  }

  const unfenced = trimmed
    .replace(/^```(?:json|markdown)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(unfenced);
    if (parsed && typeof parsed === "object" && typeof parsed.correctedText === "string") {
      const correctedText = parsed.correctedText.trim() || fallbackSelectedText;
      const summaryArabic =
        typeof parsed.summaryArabic === "string" && parsed.summaryArabic.trim()
          ? parsed.summaryArabic.trim().slice(0, 300)
          : "تمت إعادة ضبط تنسيق وترقيم المنطقة المحددة بدقة.";
      const changesList = Array.isArray(parsed.changesList)
        ? parsed.changesList
            .filter((item: unknown): item is string => typeof item === "string" && item.trim().length > 0)
            .slice(0, 10)
            .map((item: string) => item.trim().slice(0, 220))
        : [];
      return { correctedText, summaryArabic, changesList };
    }
  } catch {
    // Fallback if model returned plain refined Markdown instead of JSON
  }

  return {
    correctedText: unfenced,
    summaryArabic: "تمت إعادة معالجة المنطقة المحددة وضبط تنسيقها وترقيمها.",
    changesList: ["إعادة تنسيق وضبط الترقيم في المنطقة المحددة."],
  };
}

export function registerSmartCorrectionRoutes(app: Express): void {
  app.post("/api/smart-correct", async (req, res) => {
    try {
      const {
        selectedText,
        contextBefore,
        contextAfter,
        mode,
        customInstruction,
        preserveQuranVerses,
        preserveUnderlines,
      } = req.body || {};

      if (typeof selectedText !== "string" || !selectedText.trim()) {
        return res.status(400).json({
          success: false,
          error: "يرجى تحديد منطقة نصية غير فارغة لإعادة معالجتها.",
        });
      }

      if (selectedText.length > MAX_SELECTED_TEXT_CHARS) {
        return res.status(413).json({
          success: false,
          error: "المنطقة المحددة طويلة جداً للمعالجة الموضعية في دفعة واحدة (الحد الأقصى 60,000 حرف).",
        });
      }

      const safeMode: SmartCorrectionMode = ALLOWED_MODES.has(mode)
        ? mode
        : "numbering_and_format";
      const safeSelectedText = stripControlChars(selectedText);
      const safeBefore =
        typeof contextBefore === "string"
          ? stripControlChars(contextBefore).slice(-MAX_CONTEXT_CHARS)
          : "";
      const safeAfter =
        typeof contextAfter === "string"
          ? stripControlChars(contextAfter).slice(0, MAX_CONTEXT_CHARS)
          : "";
      const safeInstruction =
        typeof customInstruction === "string"
          ? stripControlChars(customInstruction).trim().slice(0, MAX_INSTRUCTION_CHARS)
          : "";
      const keepQuran = preserveQuranVerses !== false;
      const keepUnderlines = preserveUnderlines !== false;

      if (safeMode === "custom_instruction" && !safeInstruction) {
        return res.status(400).json({
          success: false,
          error: "يرجى كتابة تعليمات المعالجة المطلوبة عند اختيار وضع «تعليمات مخصصة».",
        });
      }

      const systemInstruction = buildSmartCorrectionSystemPrompt({
        mode: safeMode,
        preserveQuranVerses: keepQuran,
        preserveUnderlines: keepUnderlines,
      });

      const userPromptParts: string[] = [];
      if (safeInstruction) {
        userPromptParts.push(`USER EXPLICIT INSTRUCTION:\n${safeInstruction}`);
      }
      if (safeBefore.trim()) {
        userPromptParts.push(
          `SURROUNDING CONTEXT BEFORE (READ-ONLY FOR CONTINUITY — DO NOT INCLUDE IN correctedText):\n"""\n${safeBefore}\n"""`
        );
      }
      userPromptParts.push(
        `TARGET SELECTED REGION TO REFINE (RETURN ONLY THIS REGION REFINED IN correctedText):\n"""\n${safeSelectedText}\n"""`
      );
      if (safeAfter.trim()) {
        userPromptParts.push(
          `SURROUNDING CONTEXT AFTER (READ-ONLY FOR CONTINUITY — DO NOT INCLUDE IN correctedText):\n"""\n${safeAfter}\n"""`
        );
      }

      const ai = getGeminiClient();
      const outcome = await executeWithModelPool({
        ai,
        maxRounds: 2,
        timeoutMs: 65000,
        respectCooldownGate: true,
        pauseBetweenRounds: true,
        pauseBetweenModelsMs: 300,
        buildTimeoutMessage: (modelName) =>
          `Smart region correction (${modelName}) timed out after 65s`,
        generateForModel: (modelName, client) =>
          client.models.generateContent({
            model: modelName,
            contents: [{ role: "user", parts: [{ text: userPromptParts.join("\n\n") }] }],
            config: {
              systemInstruction,
              ...buildSafeThinkingConfig(modelName),
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  correctedText: {
                    type: Type.STRING,
                    description:
                      "The refined verbatim Markdown for the target selected region only.",
                  },
                  summaryArabic: {
                    type: Type.STRING,
                    description: "A concise 1-sentence Arabic summary of the refinements.",
                  },
                  changesList: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: "Short Arabic list of specific formatting/numbering fixes made.",
                  },
                },
                required: ["correctedText", "summaryArabic", "changesList"],
              },
            },
          }),
      });

      if (outcome.kind === "rate_limit_delegated") {
        return res.status(outcome.status).json(outcome.body);
      }
      if (outcome.kind === "failed") {
        const requestId = logServerError("smartCorrection.poolFailed", outcome.lastError);
        return res.status(503).json({
          success: false,
          error: "تعذر إتمام إعادة المعالجة حالياً بسبب ضغط مؤقت على الخدمة. يرجى المحاولة بعد قليل.",
          requestId,
        });
      }

      const parsed = parseSmartCorrectionModelOutput(outcome.responseText, safeSelectedText);
      const sanitizedCorrected = polishBilingualBoundariesCore(
        sanitizeMarkdownOutput(parsed.correctedText)
      );

      const originalWords = countNormalizedWords(safeSelectedText);
      const correctedWords = countNormalizedWords(sanitizedCorrected);
      const wordRetentionRatio =
        originalWords > 0
          ? Math.min(100, Math.round((correctedWords / originalWords) * 100))
          : 100;

      return res.json({
        success: true,
        correctedText: sanitizedCorrected,
        summaryArabic: parsed.summaryArabic,
        changesList: parsed.changesList,
        modelUsed: outcome.model,
        metrics: {
          originalWords,
          correctedWords,
          wordRetentionRatio,
          possibleTruncationWarning: originalWords >= 12 && wordRetentionRatio < 85,
        },
      });
    } catch (err: any) {
      const requestId = logServerError("smartCorrection.route", err);
      return res.status(500).json({
        success: false,
        error: "حدث خطأ أثناء إعادة معالجة المنطقة المحددة. يرجى المحاولة مرة أخرى.",
        requestId,
      });
    }
  });
}
