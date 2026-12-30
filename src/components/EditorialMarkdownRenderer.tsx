import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { Code2, Download, Maximize2, X } from 'lucide-react';
import { remarkInlineHtmlPlugin } from '../utils/remarkInlineHtmlPlugin';
import { parseArabicPoetryLineCore, type PoetryLineMatch } from '../../shared/arabicPipelineCore.js';
import {
  sanitizeDiagramSvg,
  svgToSafeDataUri,
  validateSafeRasterImageDataUri,
} from '../../shared/diagramCore.js';
import { safeDownloadBlob, safeDownloadText } from '../utils/fileDownloader';

export type PoetryVerseRow = PoetryLineMatch;

export type ContentBlock =
  | { type: 'markdown'; content: string }
  | { type: 'poetry'; rows: PoetryVerseRow[] }
  | {
      type: 'diagram-svg';
      svg: string;
      caption: string;
      width: number;
      height: number;
    }
  | {
      type: 'diagram-raster';
      src: string;
      alt: string;
    };

const STANDALONE_RASTER_LINE_RE =
  /^!\[([^\]]*)\]\((data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+)\)$/i;

const SHARED_REMARK_PLUGINS = [remarkGfm, remarkMath, remarkInlineHtmlPlugin];

function createQuietRehypeKatex(options: Record<string, unknown>) {
  return function quietRehypeKatexPlugin(this: any) {
    const innerTransform = (rehypeKatex as any).call(this, options);
    return (tree: any, file: any) => {
      if (typeof innerTransform !== 'function') return tree;
      const origWarn = console.warn;
      console.warn = (...args: unknown[]) => {
        if (typeof args[0] === 'string' && args[0].startsWith('No character metrics for ')) {
          return;
        }
        origWarn.apply(console, args);
      };
      try {
        return innerTransform(tree, file);
      } finally {
        console.warn = origWarn;
      }
    };
  };
}

const SHARED_REHYPE_PLUGINS: any[] = [
  createQuietRehypeKatex({ throwOnError: false, strict: 'ignore' }),
];
const INLINE_POETRY_COMPONENTS = { p: ({ children }: { children?: React.ReactNode }) => <>{children}</> };

/**
 * Custom URL sanitizer for react-markdown v10+.
 * Default react-markdown strips ALL `data:` URIs to `""`, which silently hid embedded diagram PNGs.
 * This allowlist strictly permits validated raster `data:image/(png|jpeg|jpg|webp);base64,` URIs,
 * local `/assets/...` paths, and standard safe web/anchor links while blocking `javascript:` / `vbscript:` / SVG scripts.
 */
export function safeMarkdownUrlTransform(url: string): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('data:image/')) {
    const checked = validateSafeRasterImageDataUri(trimmed);
    return checked.valid && checked.mime && checked.base64
      ? `data:${checked.mime};base64,${checked.base64}`
      : '';
  }

  if (/^\/assets\/[a-zA-Z0-9._/-]+$/.test(trimmed)) {
    return trimmed;
  }

  if (/^(?:https?:|mailto:|#|\/(?!\/))/i.test(trimmed)) {
    return trimmed;
  }

  return '';
}

export function splitMarkdownWithPoetryBlocks(markdown: string): ContentBlock[] {
  if (!markdown) return [];
  const lines = markdown.split(/\r?\n/);
  const blocks: ContentBlock[] = [];
  let mdBuffer: string[] = [];
  let poetryBuffer: PoetryVerseRow[] = [];
  let inCodeFence = false;
  let codeFenceLang = '';
  let codeFenceBuffer: string[] = [];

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
      if (!inCodeFence) {
        flushPoetry();
        inCodeFence = true;
        codeFenceLang = trimmed.slice(3).trim().toLowerCase();
        if (codeFenceLang === 'diagram-svg' || codeFenceLang === 'svg') {
          codeFenceBuffer = [];
        } else {
          mdBuffer.push(rawLine);
        }
        continue;
      } else {
        inCodeFence = false;
        if (codeFenceLang === 'diagram-svg' || codeFenceLang === 'svg') {
          const rawSvg = codeFenceBuffer.join('\n').trim();
          const sanitized = sanitizeDiagramSvg(rawSvg);
          if (sanitized.valid && sanitized.svg) {
            flushMd();
            blocks.push({
              type: 'diagram-svg',
              svg: sanitized.svg,
              caption: sanitized.caption || '',
              width: sanitized.width,
              height: sanitized.height,
            });
          } else if (rawSvg) {
            mdBuffer.push('```' + codeFenceLang, rawSvg, '```');
          }
          codeFenceBuffer = [];
        } else {
          mdBuffer.push(rawLine);
        }
        codeFenceLang = '';
        continue;
      }
    }

    if (inCodeFence) {
      if (codeFenceLang === 'diagram-svg' || codeFenceLang === 'svg') {
        codeFenceBuffer.push(rawLine);
      } else {
        mdBuffer.push(rawLine);
      }
      continue;
    }

    // Fast O(1) prefix check: extract standalone base64 diagram images directly so
    // ReactMarkdown NEVER has to parse/tokenize megabytes of base64 image payloads.
    if (trimmed.startsWith('![') && trimmed.includes('](data:image/')) {
      const rasterMatch = trimmed.match(STANDALONE_RASTER_LINE_RE);
      if (rasterMatch) {
        const checked = validateSafeRasterImageDataUri(rasterMatch[2]);
        if (checked.valid && checked.mime && checked.base64) {
          flushPoetry();
          flushMd();
          blocks.push({
            type: 'diagram-raster',
            src: `data:${checked.mime};base64,${checked.base64}`,
            alt: (rasterMatch[1] || '').trim(),
          });
          continue;
        }
      }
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

  // Handle unclosed fence gracefully
  if (inCodeFence && (codeFenceLang === 'diagram-svg' || codeFenceLang === 'svg')) {
    const rawSvg = codeFenceBuffer.join('\n').trim();
    const sanitized = sanitizeDiagramSvg(rawSvg);
    if (sanitized.valid && sanitized.svg) {
      flushMd();
      blocks.push({
        type: 'diagram-svg',
        svg: sanitized.svg,
        caption: sanitized.caption || '',
        width: sanitized.width,
        height: sanitized.height,
      });
    }
  }

  flushPoetry();
  flushMd();
  return blocks;
}

interface LightboxState {
  src: string;
  caption: string;
  svgCode?: string;
}

interface DiagramSvgCardProps {
  svg: string;
  caption: string;
  index: number;
  onZoom: (payload: LightboxState) => void;
}

const DiagramSvgCard: React.FC<DiagramSvgCardProps> = React.memo(({ svg, caption, index, onZoom }) => {
  const [showCode, setShowCode] = useState(false);
  const dataUri = useMemo(() => svgToSafeDataUri(svg), [svg]);
  const safeCaption = caption || `رسم توضيحي ${index + 1}`;

  if (!dataUri) return null;

  const handleDownloadSvg = () => {
    const safeName = (caption || `diagram-${index + 1}`)
      .replace(/[^\w\u0600-\u06FF\s-]/g, '')
      .trim()
      .slice(0, 60) || `diagram-${index + 1}`;
    safeDownloadText(svg, `${safeName}.svg`, 'image/svg+xml;charset=utf-8');
  };

  return (
    <figure
      dir="rtl"
      data-diagram-block="svg"
      className="my-4 rounded-xl border border-[#E5E0D8]/90 dark:border-[#232A3B] bg-[#FAF9F6] dark:bg-[#181715] overflow-hidden"
    >
      <div className="bg-white p-4 sm:p-5 flex items-center justify-center border-b border-[#EFECE5] dark:border-[#232A3B]">
        <img
          src={dataUri}
          alt={safeCaption}
          loading="lazy"
          decoding="async"
          onClick={() => onZoom({ src: dataUri, caption: safeCaption, svgCode: svg })}
          className="max-w-full max-h-[420px] h-auto object-contain cursor-zoom-in select-none"
        />
      </div>

      <figcaption className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5E584F] dark:text-[#C5BEB3]">
        <span className="font-medium truncate">{safeCaption}</span>
        <div className="flex items-center gap-3 text-[11px] text-[#7C7569] dark:text-[#968F83] shrink-0">
          <button
            type="button"
            onClick={() => onZoom({ src: dataUri, caption: safeCaption, svgCode: svg })}
            className="inline-flex items-center gap-1 hover:text-[#171614] dark:hover:text-[#F2EFE9] cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>تكبير</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="inline-flex items-center gap-1 hover:text-[#171614] dark:hover:text-[#F2EFE9] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>SVG</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCode((prev) => !prev)}
            className="inline-flex items-center gap-1 hover:text-[#171614] dark:hover:text-[#F2EFE9] cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{showCode ? 'إخفاء الكود' : 'كود SVG'}</span>
          </button>
        </div>
      </figcaption>

      {showCode && (
        <pre
          dir="ltr"
          className="m-0 p-3 bg-[#111110] text-[#E5E0D8] text-[11px] font-mono overflow-x-auto max-h-56 border-t border-[#2A2825]"
        >
          <code>{svg}</code>
        </pre>
      )}
    </figure>
  );
});

interface RasterFigureCardProps {
  src: string;
  alt: string;
  onZoom: (payload: LightboxState) => void;
}

const RasterFigureCard: React.FC<RasterFigureCardProps> = React.memo(({ src, alt, onZoom }) => {
  const safeCaption = alt?.trim() || 'شكل مقتطف من المستند';

  const handleDownloadImage = () => {
    try {
      const checked = validateSafeRasterImageDataUri(src);
      if (!checked.valid || !checked.base64 || !checked.mime) return;
      const binary = atob(checked.base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const ext = checked.mime === 'image/jpeg' ? 'jpg' : checked.mime === 'image/webp' ? 'webp' : 'png';
      const safeName =
        safeCaption
          .replace(/[^\w\u0600-\u06FF\s-]/g, '')
          .trim()
          .slice(0, 60) || 'figure';
      safeDownloadBlob(new Blob([bytes], { type: checked.mime }), `${safeName}.${ext}`);
    } catch {
      // ignore malformed image download
    }
  };

  return (
    <figure
      dir="rtl"
      data-diagram-block="raster"
      className="my-4 rounded-xl border border-[#E5E0D8]/90 dark:border-[#232A3B] bg-[#FAF9F6] dark:bg-[#181715] overflow-hidden"
    >
      <div className="bg-white p-3 sm:p-4 flex items-center justify-center border-b border-[#EFECE5] dark:border-[#232A3B]">
        <img
          src={src}
          alt={safeCaption}
          loading="lazy"
          decoding="async"
          onClick={() => onZoom({ src, caption: safeCaption })}
          className="max-w-full max-h-[380px] h-auto object-contain cursor-zoom-in select-none"
        />
      </div>
      <figcaption className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5E584F] dark:text-[#C5BEB3]">
        <span className="font-medium truncate">{safeCaption}</span>
        <div className="flex items-center gap-3 text-[11px] text-[#7C7569] dark:text-[#968F83] shrink-0">
          <button
            type="button"
            onClick={() => onZoom({ src, caption: safeCaption })}
            className="inline-flex items-center gap-1 hover:text-[#171614] dark:hover:text-[#F2EFE9] cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>تكبير</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadImage}
            className="inline-flex items-center gap-1 hover:text-[#171614] dark:hover:text-[#F2EFE9] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>حفظ الصورة</span>
          </button>
        </div>
      </figcaption>
    </figure>
  );
});

interface EditorialMarkdownRendererProps {
  markdown: string;
  isRtl: boolean;
}

export const EditorialMarkdownRenderer: React.FC<EditorialMarkdownRendererProps> = React.memo(({
  markdown,
  isRtl,
}) => {
  const blocks = useMemo(() => splitMarkdownWithPoetryBlocks(markdown), [markdown]);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const handleZoom = useCallback((payload: LightboxState) => {
    setLightbox(payload);
  }, []);

  useEffect(() => {
    if (!lightbox) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightbox]);

  const markdownComponents = useMemo(
    () => ({
      img: ({ src, alt }: { src?: string; alt?: string }) => {
        if (!src || typeof src !== 'string') return null;
        const checked = validateSafeRasterImageDataUri(src);
        if (checked.valid) {
          return <RasterFigureCard src={src} alt={alt || ''} onZoom={handleZoom} />;
        }
        if (/^\/assets\/[a-zA-Z0-9._/-]+$/.test(src)) {
          return (
            <img
              src={src}
              alt={alt || ''}
              loading="lazy"
              decoding="async"
              className="my-3 max-w-full rounded-lg border border-[#E5E0D8] dark:border-[#232A3B]"
            />
          );
        }
        return null;
      },
      table: ({ children: tblChildren, ...props }: any) => (
        <div className="w-full overflow-x-auto my-4" dir={isRtl ? 'rtl' : 'ltr'}>
          <table dir={isRtl ? 'rtl' : 'ltr'} {...props}>
            {tblChildren}
          </table>
        </div>
      ),
      th: ({ children: cellChildren, style, ...props }: any) => {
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
      td: ({ children: cellChildren, style, ...props }: any) => {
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
    }),
    [isRtl, handleZoom]
  );

  let svgCounter = 0;

  return (
    <>
      {blocks.map((block, idx) => {
        if (block.type === 'diagram-raster') {
          return (
            <RasterFigureCard
              key={`diagram-raster-${idx}`}
              src={block.src}
              alt={block.alt}
              onZoom={handleZoom}
            />
          );
        }

        if (block.type === 'diagram-svg') {
          const currentIdx = svgCounter++;
          return (
            <DiagramSvgCard
              key={`diagram-svg-${idx}`}
              svg={block.svg}
              caption={block.caption}
              index={currentIdx}
              onZoom={handleZoom}
            />
          );
        }

        if (block.type === 'poetry') {
          return (
            <div
              key={`poetry-${idx}`}
              dir="rtl"
              data-poetry-block="true"
              className="my-4 px-4 py-3.5 rounded-lg bg-[#F5F4EF]/85 dark:bg-[#141822]/90 border border-[#E5E3DC] dark:border-[#2A2825] space-y-2.5 font-editorial"
            >
              {block.rows.map((row, rowIdx) => (
                <div
                  key={rowIdx}
                  className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-baseline gap-x-4 gap-y-1 text-[#171614] dark:text-[#F2EFE9] leading-relaxed"
                >
                  <div className="text-right font-medium">
                    {row.verseNumber && (
                      <span className="ml-2 text-xs font-semibold tabular-nums text-[#7C7569] dark:text-[#968F83]">
                        {row.verseNumber}
                      </span>
                    )}
                    <ReactMarkdown
                      remarkPlugins={SHARED_REMARK_PLUGINS}
                      rehypePlugins={SHARED_REHYPE_PLUGINS}
                      urlTransform={safeMarkdownUrlTransform}
                      components={INLINE_POETRY_COMPONENTS}
                    >
                      {row.right}
                    </ReactMarkdown>
                  </div>
                  <div
                    aria-hidden="true"
                    className="hidden sm:flex items-center justify-center text-xs text-[#968F83] dark:text-[#7C7569] select-none px-1.5"
                  >
                    {row.divider ? (row.divider === '***' ? '✦' : row.divider) : '\u00A0'}
                  </div>
                  <div className="text-left sm:text-right font-medium">
                    <ReactMarkdown
                      remarkPlugins={SHARED_REMARK_PLUGINS}
                      rehypePlugins={SHARED_REHYPE_PLUGINS}
                      urlTransform={safeMarkdownUrlTransform}
                      components={INLINE_POETRY_COMPONENTS}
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
            remarkPlugins={SHARED_REMARK_PLUGINS}
            rehypePlugins={SHARED_REHYPE_PLUGINS}
            urlTransform={safeMarkdownUrlTransform}
            components={markdownComponents}
          >
            {block.content}
          </ReactMarkdown>
        );
      })}

      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.caption}
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 bg-[#111110]/75 backdrop-blur-xs flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl bg-white dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2E2C28] rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-[#EFECE5] dark:border-[#2A2825]">
              <p className="text-sm font-semibold text-[#171614] dark:text-[#F2EFE9] truncate">
                {lightbox.caption}
              </p>
              <button
                type="button"
                aria-label="إغلاق المعاينة"
                onClick={() => setLightbox(null)}
                className="p-1.5 rounded-lg text-[#7C7569] hover:text-[#171614] dark:hover:text-white hover:bg-[#EFECE5] dark:hover:bg-[#1B2232] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-white p-6 flex items-center justify-center max-h-[78vh] overflow-auto">
              <img
                src={lightbox.src}
                alt={lightbox.caption}
                className="max-w-full max-h-[70vh] h-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
});

export default EditorialMarkdownRenderer;
