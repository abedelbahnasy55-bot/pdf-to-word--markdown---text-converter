export interface QAFindingItem {
  code: string;
  messageArabic: string;
}

export interface QAReportSummary {
  overallPassed: boolean;
  qualityScore: number;
  repairedCount: number;
  repairedText: string;
  findings: QAFindingItem[];
  metrics?: {
    totalLines: number;
    totalChars: number;
    punctIssuesRemaining: number;
    hamzaIssuesRemaining: number;
    leakedTagsCount: number;
    mcqBlocksDetected?: number;
    mcqAnomaliesCount?: number;
    mcqWarnings?: Array<{ line: number; type: string; details: string }>;
  };
  verdictArabic: string;
}

export interface TextQualityAssessment {
  acceptable: boolean;
  score: number;
  reason: string;
  metrics: {
    nonWhitespaceChars: number;
    puaRatio: number;
    replacementRatio: number;
    isolatedLetterRatio: number;
    leadingTaaMarbutaCount: number;
    reversedAlEndingCount: number;
    normalAlStartCount: number;
  };
}

export interface McqAuditReport {
  totalBlocks: number;
  anomaliesCount: number;
  warnings: Array<{ line: number; type: string; details: string }>;
}

export interface FidelitySummary {
  sourceWords: number;
  targetWords: number;
  wordFidelityRatio: number;
  quranicVersesCount: number;
  tablesCount: number;
}

export interface FullRefinementResult {
  markdown: string;
  plainText: string;
  isRtl: boolean;
  detectedLanguage: string;
  qaReport: QAReportSummary;
  fidelitySummary?: FidelitySummary;
  autoFixedCount: number;
}

export interface PoetryLineMatch {
  right: string;
  divider: string;
  left: string;
  verseNumber?: string;
}

export function toStandardArabicCore(text: string): string;
export function assessExtractedTextQualityCore(rawText: string): TextQualityAssessment;
export function countArabicCharactersCore(text: string): number;
export function countLatinCharactersCore(text: string): number;
export function isRightToLeftTextCore(text: string): boolean;
export function containsArabicCore(text: string): boolean;
export function parseArabicPoetryLineCore(rawLine: string): PoetryLineMatch | null;
export function normalizeBracketsAndPunctuationCore(markdown: string): string;
export function unwrapFakeMathCore(text: string): string;
export function pruneRunningHeadersCore(markdown: string): string;
export interface StripMarkdownNumberingOptions {
  stripQuestionLabels?: boolean;
  stripNumericLists?: boolean;
  stripLetteredChoices?: boolean;
  stripCircledNumbers?: boolean;
  stripBullets?: boolean;
}

export function explodeMultipleChoicesCore(text: string): string;
export function normalizeMcqStructureCore(markdown: string): string;
export function auditMcqChoicesCore(markdown: string): McqAuditReport;
export function runPostOcrCleaningGateCore(markdown: string): string;
export function isLikelyMarkdownTableRowCore(
  trimmedLine: string,
  nextTrimmedLine?: string,
  inTable?: boolean
): boolean;
export function stripMarkdownNumberingCore(
  markdown: string,
  options?: StripMarkdownNumberingOptions
): string;
export function normalizeExamPoetryAndAyahFormattingCore(markdown: string): string;
export function cleanKnownPatternsAndTablesCore(raw: string): { text: string; patternFixes: number };
export function polishBilingualBoundariesCore(markdown: string): string;
export function deglueArabicBoundariesCore(markdown: string): string;
export function normalizeMarkdownTablesCore(markdown: string): string;
export function runStrictQAGatesCore(rawMarkdown: string): QAReportSummary;
export function auditTextFidelityCore(sourceText: string, targetMarkdown: string): FidelitySummary;
export function markdownToPlainTextCore(markdown: string): string;
export function runFullRefinementPipeline(rawMarkdown: string): FullRefinementResult;
