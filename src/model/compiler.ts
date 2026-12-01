import type { ConversionResult } from '../types';
import type { AnswersPlacement } from '../../shared/smartCompilerCore';

export interface BatchQueueLightItem {
  id: string;
  name: string;
  size: number;
  status: string;
  result?: ConversionResult;
  file?: File;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: number;
  metaSummary?: string;
}

export interface UnitFilterEntry {
  includeUnits: string[];
  excludeUnits: string[];
}

export interface DraftVersionSnapshot {
  id: string;
  versionNumber: number;
  label: string;
  timestamp: number;
  result: ConversionResult;
  wordCount: number;
}

export type AnswersPlacementOverride = 'auto' | AnswersPlacement;
export type TriStateToggle = 'auto' | 'on' | 'off';
export type CompilerOutputTab = 'preview' | 'organize' | 'diff' | 'edit' | 'audit';
export type StudioCanvasMode = 'split' | 'focus';
