import { stripDiagramsForPlainText } from '../../shared/diagramCore';

export interface DocumentRegionBlock {
  id: string;
  index: number;
  pageNumber: number;
  text: string;
  startOffset: number;
  endOffset: number;
  wordCount: number;
  kind: 'heading' | 'table' | 'list' | 'quran' | 'paragraph';
}

export interface SelectedTextRegion {
  startOffset: number;
  endOffset: number;
  text: string;
  contextBefore: string;
  contextAfter: string;
  blockCount: number;
  wordCount: number;
}

function classifyBlockKind(text: string): DocumentRegionBlock['kind'] {
  const trimmed = text.trim();
  if (/^#{1,6}\s+/.test(trimmed) || /^\[?\s*السؤال\s+/.test(trimmed)) return 'heading';
  if (trimmed.includes('﴿') && trimmed.includes('﴾')) return 'quran';
  if (trimmed.split('\n').filter((l) => l.trim().startsWith('|')).length >= 2) return 'table';
  if (/^(?:[٠-٩\d]+[.\-)–—:]|\([٠-٩\dأ-يa-zA-Z]+\)|[①-⑳]|[-•*+]\s)/.test(trimmed)) return 'list';
  return 'paragraph';
}

export function countWordsInRegion(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

/**
 * Splits a converted Markdown document into selectable logical regions while preserving
 * exact character offsets (`startOffset`, `endOffset`) into the original string.
 */
export function parseDocumentIntoRegions(markdown: string): DocumentRegionBlock[] {
  if (!markdown) return [];

  const blocks: DocumentRegionBlock[] = [];
  const separatorRegex = /(?:\r?\n[ \t]*\r?\n+|\r?\n?[ \t]*---PAGE_BREAK---[ \t]*\r?\n?)/g;

  let currentPage = 1;
  let cursor = 0;
  let match: RegExpExecArray | null;

  const pushChunk = (rawStart: number, rawEnd: number) => {
    const slice = markdown.slice(rawStart, rawEnd);
    const leadingWs = slice.match(/^[\s\r\n]*/)?.[0].length || 0;
    const trailingWs = slice.match(/[\s\r\n]*$/)?.[0].length || 0;
    const startOffset = rawStart + leadingWs;
    const endOffset = rawEnd - trailingWs;
    if (endOffset <= startOffset) return;

    const text = markdown.slice(startOffset, endOffset);
    if (!text.trim() || text.trim() === '---PAGE_BREAK---') return;

    blocks.push({
      id: `blk_${blocks.length}_${startOffset}`,
      index: blocks.length,
      pageNumber: currentPage,
      text,
      startOffset,
      endOffset,
      wordCount: countWordsInRegion(text),
      kind: classifyBlockKind(text),
    });
  };

  while ((match = separatorRegex.exec(markdown)) !== null) {
    pushChunk(cursor, match.index);
    if (match[0].includes('---PAGE_BREAK---')) {
      currentPage++;
    }
    cursor = match.index + match[0].length;
  }

  pushChunk(cursor, markdown.length);
  return blocks;
}

/**
 * Builds a unified contiguous selection span covering the selected block IDs.
 */
export function buildRegionFromSelectedBlocks(
  markdown: string,
  blocks: DocumentRegionBlock[],
  selectedIndices: number[]
): SelectedTextRegion | null {
  if (!selectedIndices.length || !blocks.length) return null;
  const valid = selectedIndices
    .filter((i) => i >= 0 && i < blocks.length)
    .sort((a, b) => a - b);
  if (!valid.length) return null;

  const first = blocks[valid[0]];
  const last = blocks[valid[valid.length - 1]];
  const startOffset = first.startOffset;
  const endOffset = last.endOffset;
  const text = markdown.slice(startOffset, endOffset);

  return {
    startOffset,
    endOffset,
    text,
    contextBefore: markdown.slice(Math.max(0, startOffset - 900), startOffset),
    contextAfter: markdown.slice(endOffset, Math.min(markdown.length, endOffset + 900)),
    blockCount: valid[valid.length - 1] - valid[0] + 1,
    wordCount: countWordsInRegion(text),
  };
}

/**
 * Builds a SelectedTextRegion from exact character offsets captured from a free text selection.
 */
export function buildRegionFromRange(
  markdown: string,
  rawStart: number,
  rawEnd: number
): SelectedTextRegion | null {
  const startOffset = Math.max(0, Math.min(rawStart, rawEnd));
  const endOffset = Math.min(markdown.length, Math.max(rawStart, rawEnd));
  if (endOffset <= startOffset) return null;

  const text = markdown.slice(startOffset, endOffset);
  if (!text.trim()) return null;

  const approxBlocks = text.split(/\r?\n\s*\r?\n/).filter((p) => p.trim()).length;
  return {
    startOffset,
    endOffset,
    text,
    contextBefore: markdown.slice(Math.max(0, startOffset - 900), startOffset),
    contextAfter: markdown.slice(endOffset, Math.min(markdown.length, endOffset + 900)),
    blockCount: Math.max(1, approxBlocks),
    wordCount: countWordsInRegion(text),
  };
}

/**
 * Safely splices the refined text back into the exact `[startOffset, endOffset]` range
 * without altering any characters before or after the selected region.
 */
export function spliceCorrectedRegion(
  originalMarkdown: string,
  startOffset: number,
  endOffset: number,
  correctedText: string
): string {
  const safeStart = Math.max(0, Math.min(startOffset, originalMarkdown.length));
  const safeEnd = Math.max(safeStart, Math.min(endOffset, originalMarkdown.length));
  return (
    originalMarkdown.slice(0, safeStart) +
    correctedText +
    originalMarkdown.slice(safeEnd)
  );
}

/**
 * Converts refined Markdown into clean plain text consistently with OutputViewer.
 */
export function markdownToPlainTextClean(rawMarkdown: string): string {
  const markdown = stripDiagramsForPlainText(rawMarkdown);
  return markdown
    .replace(/\r?\n?[ \t]*---PAGE_BREAK---[ \t]*\r?\n?/g, '\n\n')
    .replace(/^---\s*$/gm, '\n------------------------\n')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/\\text\{([^\}]+)\}/g, '$1')
    .replace(/<\/?u>/gi, '')
    .replace(/#+\s+/g, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`{1,3}.*?`{1,3}/g, '')
    .replace(/\$\$?([^\$]+)\$\$?/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
