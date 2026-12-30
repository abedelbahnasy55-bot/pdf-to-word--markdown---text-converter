import { sanitizeDiagramSvg, svgToSafeDataUri } from '../../shared/diagramCore.js';

/**
 * Browser-side 2x high-DPI SVG -> PNG rasterizer via offscreen HTML5 Canvas.
 * Uses the browser's full native HarfBuzz/Pango Arabic RTL font shaping engine
 * to produce crisp PNG fallbacks for Word (.docx) ImageRun embedding.
 */
export async function rasterizeSvgToPngBrowser(
  svgContent: string,
  targetWidthPx?: number,
  targetHeightPx?: number
): Promise<Uint8Array | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  const sanitized = sanitizeDiagramSvg(svgContent);
  if (!sanitized.valid) return null;

  const dataUri = svgToSafeDataUri(sanitized.svg);
  if (!dataUri) return null;

  const logicalW = Math.max(80, Math.min(900, Math.round(targetWidthPx || sanitized.width)));
  const logicalH = Math.max(60, Math.min(800, Math.round(targetHeightPx || sanitized.height)));
  const scale = 2; // 2x Retina clarity for Word / LibreOffice / Google Docs

  return new Promise<Uint8Array | null>((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (val: Uint8Array | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };

    const timer = setTimeout(() => finish(null), 5000);

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = logicalW * scale;
        canvas.height = logicalH * scale;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        canvas.toBlob(
          async (blob) => {
            if (!blob) {
              finish(null);
              return;
            }
            try {
              const ab = await blob.arrayBuffer();
              finish(new Uint8Array(ab));
            } catch {
              finish(null);
            }
          },
          'image/png'
        );
      } catch {
        finish(null);
      }
    };

    img.onerror = () => finish(null);
    img.src = dataUri;
  });
}
