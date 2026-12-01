export const UNIFIED_TRANSCRIPTION_VERSION: string;

export interface UnderlineHintPage {
  pageNumber: number;
  underlinedPhrases: string[];
}

export interface UnifiedUserPromptParams {
  fileName?: string;
  pageRangeLabel?: string;
  underlineHints?: UnderlineHintPage[];
}

export function buildUnifiedTranscriptionSystemPrompt(): string;
export function buildUnifiedTranscriptionUserPrompt(params?: UnifiedUserPromptParams): string;
export function buildUnifiedCompilerExtractAdditions(): string;
