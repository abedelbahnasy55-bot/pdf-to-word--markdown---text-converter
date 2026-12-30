import type { DiagramExtractionMode } from './diagramCore.js';

export const UNIFIED_TRANSCRIPTION_VERSION: string;

export interface UnderlineHintPage {
  pageNumber: number;
  underlinedPhrases: string[];
}

export interface UnifiedSystemPromptOptions {
  diagramMode?: DiagramExtractionMode;
}

export interface UnifiedUserPromptParams {
  fileName?: string;
  pageRangeLabel?: string;
  underlineHints?: UnderlineHintPage[];
  diagramMode?: DiagramExtractionMode;
}

export function buildUnifiedTranscriptionSystemPrompt(options?: UnifiedSystemPromptOptions): string;
export function buildUnifiedTranscriptionUserPrompt(params?: UnifiedUserPromptParams): string;
export function buildUnifiedCompilerExtractAdditions(): string;
