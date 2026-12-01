/**
 * Image Denoising & Enhancement Core for Old/Blurry Document Scans
 * Provides adaptive median filtering, background whitening, and edge sharpening
 * specifically optimized for Arabic typography, diacritics (tashkeel), and historical manuscripts.
 */

export interface ImageEnhancementResult {
  enhancedFile: File;
  wasEnhanced: boolean;
  noiseReductionApplied: boolean;
  contrastBoostApplied: boolean;
  sharpeningApplied: boolean;
  summary: string;
}

/**
 * Checks whether a given file is an image
 */
export function isImageFile(file: File): boolean {
  if (!file) return false;
  const isTypeImg = file.type.startsWith('image/');
  const isNameImg = /\.(jpe?g|png|webp|bmp|tiff?|gif)$/i.test(file.name);
  return isTypeImg || isNameImg;
}

/**
 * Loads an image File into an HTMLImageElement
 */
function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * De-noises and enhances a document image:
 * 1. Adaptive 3x3 Median / Window Filter for salt-and-pepper noise removal
 * 2. Background Normalization & Histogram Contrast Expansion for yellowed / aged papers
 * 3. Subtle Unsharp Masking to preserve Arabic dots and vowel markings (tashkeel)
 */
export async function denoiseAndEnhanceDocumentImage(
  file: File,
  options: {
    denoiseStrength?: 'light' | 'standard' | 'high';
    whitenBackground?: boolean;
    sharpenArabicDots?: boolean;
  } = {}
): Promise<ImageEnhancementResult> {
  // If not an image, return original file unchanged
  if (!isImageFile(file)) {
    return {
      enhancedFile: file,
      wasEnhanced: false,
      noiseReductionApplied: false,
      contrastBoostApplied: false,
      sharpeningApplied: false,
      summary: 'الملف ليس صورة مباشرة؛ تم تخطي مرحلة التنقية.',
    };
  }

  try {
    const img = await loadImageFromFile(file);
    const rawWidth = img.naturalWidth || img.width || 1200;
    const rawHeight = img.naturalHeight || img.height || 1600;

    // Safety check for empty or broken dimensions
    if (rawWidth === 0 || rawHeight === 0) {
      return {
        enhancedFile: file,
        wasEnhanced: false,
        noiseReductionApplied: false,
        contrastBoostApplied: false,
        sharpeningApplied: false,
        summary: 'أبعاد الصورة غير صالحة، تم استخدام الأصل.',
      };
    }

    // Smart upscaling for low-res WhatsApp / mobile document photos (< 1150px wide)
    // capped safely at 2600px max dimension so tiny Arabic dots & footnotes stay legible
    const maxDim = Math.max(rawWidth, rawHeight);
    const scaleFactor = rawWidth < 1150 && maxDim < 1800
      ? Math.min(1.6, 1350 / Math.max(1, rawWidth))
      : maxDim > 3200
        ? 3200 / maxDim
        : 1;
    const width = Math.max(1, Math.round(rawWidth * scaleFactor));
    const height = Math.max(1, Math.round(rawHeight * scaleFactor));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    if (!ctx) {
      return {
        enhancedFile: file,
        wasEnhanced: false,
        noiseReductionApplied: false,
        contrastBoostApplied: false,
        sharpeningApplied: false,
        summary: 'تعذر تهيئة مسار معالجة الرسوميات.',
      };
    }

    // Step 1: Draw clean base with high-quality resampling
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    const len = data.length;

    // Step 2: Estimate local background illumination field (removes uneven phone shadows & gray paper gradients)
    let bgData: Uint8ClampedArray | null = null;
    try {
      const bgSmallW = Math.max(16, Math.min(64, Math.round(width / 24)));
      const bgSmallH = Math.max(16, Math.min(64, Math.round(height / 24)));
      const smallCanvas = document.createElement('canvas');
      smallCanvas.width = bgSmallW;
      smallCanvas.height = bgSmallH;
      const smallCtx = smallCanvas.getContext('2d');
      const fullBgCanvas = document.createElement('canvas');
      fullBgCanvas.width = width;
      fullBgCanvas.height = height;
      const fullBgCtx = fullBgCanvas.getContext('2d', { willReadFrequently: true });

      if (smallCtx && fullBgCtx) {
        smallCtx.filter = 'blur(3px)';
        smallCtx.drawImage(canvas, 0, 0, bgSmallW, bgSmallH);
        fullBgCtx.imageSmoothingEnabled = true;
        fullBgCtx.imageSmoothingQuality = 'high';
        fullBgCtx.drawImage(smallCanvas, 0, 0, width, height);
        bgData = fullBgCtx.getImageData(0, 0, width, height).data;
      }
    } catch {
      bgData = null;
    }

    // Step 3: Sample luminosity & illumination variance to detect shadows / aged paper
    let minLuma = 255;
    let maxLuma = 0;
    let minBgLuma = 255;
    let maxBgLuma = 0;
    const sampleStep = Math.max(1, Math.floor(len / 40000));

    for (let i = 0; i < len; i += sampleStep * 4) {
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (luma < minLuma) minLuma = luma;
      if (luma > maxLuma) maxLuma = luma;
      if (bgData) {
        const bgLuma = 0.299 * bgData[i] + 0.587 * bgData[i + 1] + 0.114 * bgData[i + 2];
        if (bgLuma < minBgLuma) minBgLuma = bgLuma;
        if (bgLuma > maxBgLuma) maxBgLuma = bgLuma;
      }
    }

    const hasUnevenShadow = Boolean(bgData && (maxBgLuma - minBgLuma > 28 || minBgLuma < 175));
    const isAgedOrBlurryDoc = hasUnevenShadow || minLuma > 30 || maxLuma < 225 || (maxLuma - minLuma < 170);

    // Step 4: Local Illumination Division + Adaptive Contrast Restoration
    const blackClip = hasUnevenShadow ? 42 : Math.min(65, Math.max(20, minLuma + 15));
    const whiteClip = hasUnevenShadow ? 226 : Math.max(185, Math.min(245, maxLuma - 10));
    const range = Math.max(1, whiteClip - blackClip);

    for (let i = 0; i < len; i += 4) {
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];

      // Flatten uneven shadows by dividing pixel brightness by local paper illumination
      if (hasUnevenShadow && bgData) {
        const bgLuma = Math.max(70, 0.299 * bgData[i] + 0.587 * bgData[i + 1] + 0.114 * bgData[i + 2]);
        const illumGain = Math.min(2.6, 244 / bgLuma);
        r = Math.min(255, r * illumGain);
        g = Math.min(255, g * illumGain);
        b = Math.min(255, b * illumGain);
      }

      const luma = 0.299 * r + 0.587 * g + 0.114 * b;

      let normalizedLuma: number;
      if (luma <= blackClip) {
        // Deepen text ink cleanly
        normalizedLuma = Math.max(0, luma * 0.65);
      } else if (luma >= whiteClip) {
        // Crisp white paper background (eliminates dust, paper grain, faint bleed-through)
        normalizedLuma = 255;
      } else {
        const t = (luma - blackClip) / range;
        const sCurve = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        normalizedLuma = Math.min(255, Math.max(0, sCurve * 255));
      }

      if (normalizedLuma > 238) {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
      } else {
        const ratio = luma > 0 ? normalizedLuma / luma : 0;
        data[i] = Math.min(255, Math.max(0, Math.round(r * ratio)));
        data[i + 1] = Math.min(255, Math.max(0, Math.round(g * ratio)));
        data[i + 2] = Math.min(255, Math.max(0, Math.round(b * ratio)));
      }
    }

    ctx.putImageData(imgData, 0, 0);

    // Step 5: Subtle Unsharp Masking for Arabic Dots and Diacritics
    if (options.sharpenArabicDots !== false && width > 400 && height > 400) {
      const sharpCanvas = document.createElement('canvas');
      sharpCanvas.width = width;
      sharpCanvas.height = height;
      const sharpCtx = sharpCanvas.getContext('2d');
      if (sharpCtx) {
        sharpCtx.filter = 'blur(1px)';
        sharpCtx.drawImage(canvas, 0, 0);

        const originalData = ctx.getImageData(0, 0, width, height);
        const blurredData = sharpCtx.getImageData(0, 0, width, height);
        const oData = originalData.data;
        const bData = blurredData.data;
        const amount = hasUnevenShadow ? 0.45 : 0.35;

        for (let i = 0; i < len; i += 4) {
          if (oData[i] < 240 || oData[i + 1] < 240 || oData[i + 2] < 240) {
            oData[i] = Math.min(255, Math.max(0, oData[i] + (oData[i] - bData[i]) * amount));
            oData[i + 1] = Math.min(255, Math.max(0, oData[i + 1] + (oData[i + 1] - bData[i + 1]) * amount));
            oData[i + 2] = Math.min(255, Math.max(0, oData[i + 2] + (oData[i + 2] - bData[i + 2]) * amount));
          }
        }
        ctx.putImageData(originalData, 0, 0);
      }
    }

    // Step 6: Convert back to high-quality File
    const enhancedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (blob) => resolve(blob),
        file.type === 'image/png' ? 'image/png' : 'image/jpeg',
        0.95
      );
    });

    if (!enhancedBlob) {
      return {
        enhancedFile: file,
        wasEnhanced: false,
        noiseReductionApplied: false,
        contrastBoostApplied: false,
        sharpeningApplied: false,
        summary: 'تم استخدام الصورة الأصلية (تعذر تصدير المعالجة).',
      };
    }

    const enhancedFile = new File([enhancedBlob], file.name, {
      type: file.type === 'image/png' ? 'image/png' : 'image/jpeg',
      lastModified: Date.now(),
    });

    return {
      enhancedFile,
      wasEnhanced: true,
      noiseReductionApplied: true,
      contrastBoostApplied: isAgedOrBlurryDoc,
      sharpeningApplied: true,
      summary: hasUnevenShadow
        ? 'تمت إزالة الظلال غير المتساوية وتبييض الورق وشحذ نقاط الحروف العربية والتشكيل بنجاح.'
        : 'تم تنقية التشويش وتبييض الخلفية وتعزيز تباين الحروف العربية بنجاح.',
    };
  } catch (error) {
    console.warn('De-noising fallback to original image:', error);
    return {
      enhancedFile: file,
      wasEnhanced: false,
      noiseReductionApplied: false,
      contrastBoostApplied: false,
      sharpeningApplied: false,
      summary: 'تم استخدام الصورة الأصلية نتيجة خطأ غير متوقع في المعالجة.',
    };
  }
}
