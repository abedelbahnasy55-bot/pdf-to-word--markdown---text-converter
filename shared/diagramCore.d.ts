export const DIAGRAM_MODES: readonly ['auto', 'svg', 'crop', 'off'];
export type DiagramExtractionMode = 'auto' | 'svg' | 'crop' | 'off';
export const DEFAULT_DIAGRAM_MODE: DiagramExtractionMode;

export function normalizeDiagramMode(raw: unknown): DiagramExtractionMode;

export interface SanitizedSvgResult {
  valid: boolean;
  svg: string;
  width: number;
  height: number;
  caption?: string;
  error?: string;
}

export function sanitizeDiagramSvg(rawInput: string): SanitizedSvgResult;
export function svgToSafeDataUri(cleanSvg: string): string;

export interface ValidatedImageDataUri {
  valid: boolean;
  mime?: 'image/png' | 'image/jpeg' | 'image/webp';
  docxType?: 'png' | 'jpg';
  base64?: string;
}

export function validateSafeRasterImageDataUri(uri: string): ValidatedImageDataUri;
export function base64ToUint8Array(base64: string): Uint8Array;
export function utf8StringToUint8Array(str: string): Uint8Array;
export function parseRasterImageDimensions(bytes: Uint8Array): { width: number; height: number } | null;
export function fitDiagramDimensionsForDocx(
  naturalWidth: number,
  naturalHeight: number,
  maxWidthPx?: number,
  maxHeightPx?: number
): { width: number; height: number };

export const MINIMAL_TRANSPARENT_PNG_BYTES: Uint8Array;

export interface DiagramVault {
  entries: string[];
}

export function protectDiagramBlocks(markdown: string): { masked: string; vault: DiagramVault };
export function restoreDiagramBlocks(markdown: string, vault: DiagramVault): string;

export interface DiagramCropDirective {
  fullMatch: string;
  page: number;
  box: [number, number, number, number];
  caption: string;
}

export function extractDiagramCropDirectives(markdown: string): DiagramCropDirective[];
export function stripDiagramsForPlainText(markdown: string): string;
export function countDiagramsInMarkdown(markdown: string): {
  svgCount: number;
  imageCount: number;
  total: number;
};
