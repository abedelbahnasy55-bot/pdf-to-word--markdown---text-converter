import React, { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { remarkInlineHtmlPlugin } from '../utils/remarkInlineHtmlPlugin';
import { parseArabicPoetryLineCore, type PoetryLineMatch } from '../../shared/arabicPipelineCore.js';

export type PoetryVerseRow = PoetryLineMatch;

type ContentBlock =
  | { type: 'markdown'; content: string }
  | { type: 'poetry'; rows: PoetryVerseRow[] };

export function splitMarkdownWithPoetryBlocks(markdown: string): ContentBlock[] {
  if (!markdown) return [];
  const lines = markdown.split(/\r?\n/);
  const blocks: ContentBlock[] = [];
  let mdBuffer: string[] = [];
  let poetryBuffer: PoetryVerseRow[] = [];
  let inCodeFence = false;

  const flushMd = () => {
    if (mdBuffer.length > 0) {
      const content = mdBuffer.join('\n');
      if (content.trim().length > 0) {
        blocks.push({ type: 'markdown', content });
      }
      mdBuffer = [];
    }
  };

  const flushPoetry = () => {
    if (poetryBuffer.length > 0) {
      blocks.push({ type: 'poetry', rows: poetryBuffer });
      poetryBuffer = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (/^```/.test(trimmed)) {
      flushPoetry();
      inCodeFence = !inCodeFence;
      mdBuffer.push(rawLine);
      continue;
    }

    if (inCodeFence) {
      mdBuffer.push(rawLine);
      continue;
    }

    const poetryRow = parseArabicPoetryLineCore(rawLine);
    if (poetryRow) {
      flushMd();
      poetryBuffer.push(poetryRow);
    } else {
      flushPoetry();
      mdBuffer.push(rawLine);
    }
  }

  flushPoetry();
  flushMd();
  return blocks;
}

interface EditorialMarkdownRendererProps {
  markdown: string;
  isRtl: boolean;
}

export const EditorialMarkdownRenderer: React.FC<EditorialMarkdownRendererProps> = ({
  markdown,
  isRtl,
}) => {
  const blocks = useMemo(() => splitMarkdownWithPoetryBlocks(markdown), [markdown]);

  const sharedRemarkPlugins = [remarkGfm, remarkMath, remarkInlineHtmlPlugin];
  const sharedRehypePlugins: any[] = [[rehypeKatex, { throwOnError: false, strict: 'ignore' }]];

  return (
    <>
      {blocks.map((block, idx) => {
        if (block.type === 'poetry') {
          return (
            <div
              key={`poetry-${idx}`}
              dir="rtl"
              data-poetry-block="true"
              className="my-4 px-4 py-3.5 rounded-lg bg-[#F5F4EF]/85 dark:bg-[#141822]/90 border border-[#E5E3DC] dark:border-[#232938] space-y-2.5 font-editorial"
            >
              {block.rows.map((row, rowIdx) => (
                <div
                  key={rowIdx}
                  className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-baseline gap-x-4 gap-y-1 text-slate-900 dark:text-slate-100 leading-relaxed"
                >
                  <div className="text-right font-medium">
                    {row.verseNumber && (
                      <span className="ml-2 text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                        {row.verseNumber}
                      </span>
                    )}
                    <ReactMarkdown
                      remarkPlugins={sharedRemarkPlugins}
                      rehypePlugins={sharedRehypePlugins}
                      components={{ p: ({ children }) => <>{children}</> }}
                    >
                      {row.right}
                    </ReactMarkdown>
                  </div>
                  <div
                    aria-hidden="true"
                    className="hidden sm:flex items-center justify-center text-xs text-slate-400 dark:text-slate-500 select-none px-1.5"
                  >
                    {row.divider ? (row.divider === '***' ? '✦' : row.divider) : '\u00A0'}
                  </div>
                  <div className="text-left sm:text-right font-medium">
                    <ReactMarkdown
                      remarkPlugins={sharedRemarkPlugins}
                      rehypePlugins={sharedRehypePlugins}
                      components={{ p: ({ children }) => <>{children}</> }}
                    >
                      {row.left}
                    </ReactMarkdown>
                  </div>
                </div>
              ))}
            </div>
          );
        }

        return (
          <ReactMarkdown
            key={`md-${idx}`}
            remarkPlugins={sharedRemarkPlugins}
            rehypePlugins={sharedRehypePlugins}
            components={{
              table: ({ children: tblChildren, ...props }) => (
                <div className="w-full overflow-x-auto my-4" dir={isRtl ? 'rtl' : 'ltr'}>
                  <table dir={isRtl ? 'rtl' : 'ltr'} {...props}>
                    {tblChildren}
                  </table>
                </div>
              ),
              th: ({ children: cellChildren, style, ...props }) => {
                const centerAlign = style?.textAlign === 'center';
                return (
                  <th
                    {...props}
                    style={{
                      ...style,
                      textAlign: centerAlign ? 'center' : 'start',
                    }}
                  >
                    {cellChildren}
                  </th>
                );
              },
              td: ({ children: cellChildren, style, ...props }) => {
                const centerAlign = style?.textAlign === 'center';
                return (
                  <td
                    {...props}
                    style={{
                      ...style,
                      textAlign: centerAlign ? 'center' : 'start',
                    }}
                  >
                    {cellChildren}
                  </td>
                );
              },
            }}
          >
            {block.content}
          </ReactMarkdown>
        );
      })}
    </>
  );
};

export default EditorialMarkdownRenderer;
