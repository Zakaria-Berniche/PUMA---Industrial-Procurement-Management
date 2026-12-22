export const MAX_IMAGE_UPLOAD_MB = 5;
export const MAX_IMAGE_UPLOAD_BYTES = MAX_IMAGE_UPLOAD_MB * 1024 * 1024;
export const MAX_IMAGE_DATA_URL_LENGTH = 7_000_000;

export const AVATAR_ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const LOGO_ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'] as const;

export interface PrepareImageOptions {
  allowedTypes: readonly string[];
  maxBytes?: number;
  maxDimension?: number;
  optimizeThresholdBytes?: number;
  quality?: number;
  invalidTypeMessage: string;
  tooLargeMessage: string;
}

export interface PrepareImageResult {
  ok: boolean;
  dataUrl?: string;
  error?: string;
}

function inferImageMimeType(file: File): string {
  if (file.type) return file.type.toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'svg') return 'image/svg+xml';
  return '';
}

function readFileAsDataUrl(file: File, fallbackMimeType: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Impossible de lire le fichier image.'));
        return;
      }
      if (reader.result.startsWith('data:;base64,') && fallbackMimeType) {
        resolve(`data:${fallbackMimeType};base64,${reader.result.slice('data:;base64,'.length)}`);
        return;
      }
      resolve(reader.result);
    };
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.readAsDataURL(file);
  });
}

async function optimizeRasterDataUrl(
  rawDataUrl: string,
  mimeType: string,
  maxDimension: number,
  quality: number
): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  const canvas = document.createElement('canvas');
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  } catch {
    return null;
  }
  if (!ctx) return null;

  return new Promise((resolve) => {
    const img = new Image();
    const timeoutId = setTimeout(() => resolve(null), 5000);

    img.onload = () => {
      clearTimeout(timeoutId);
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) {
          resolve(null);
          return;
        }

        const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        canvas.width = targetW;
        canvas.height = targetH;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        let candidate = '';
        if (mimeType === 'image/jpeg') {
          candidate = canvas.toDataURL('image/jpeg', quality);
        } else {
          // Preserve alpha transparency while achieving high compression for PNG/WebP
          const webpCandidate = canvas.toDataURL('image/webp', quality);
          candidate = webpCandidate.startsWith('data:image/webp')
            ? webpCandidate
            : canvas.toDataURL('image/png');
        }

        if (candidate && candidate.startsWith('data:image/')) {
          resolve(candidate);
        } else {
          resolve(null);
        }
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      clearTimeout(timeoutId);
      resolve(null);
    };

    img.src = rawDataUrl;
  });
}

/**
 * Validates and prepares an uploaded image file (up to 5 Mo) into a safe base64 Data URL.
 * Large raster images (> 300 Ko) are smoothly optimized to stay crisp while keeping
 * persistence, SSE broadcasts, and browser storage fast.
 */
export async function prepareImageDataUrl(file: File, options: PrepareImageOptions): Promise<PrepareImageResult> {
  const maxBytes = options.maxBytes ?? MAX_IMAGE_UPLOAD_BYTES;
  const maxDimension = options.maxDimension ?? 1024;
  const optimizeThresholdBytes = options.optimizeThresholdBytes ?? 300 * 1024;
  const quality = options.quality ?? 0.9;

  const mimeType = inferImageMimeType(file);
  if (!mimeType || !options.allowedTypes.includes(mimeType)) {
    return { ok: false, error: options.invalidTypeMessage };
  }

  if (file.size > maxBytes) {
    return { ok: false, error: options.tooLargeMessage };
  }

  let rawDataUrl: string;
  try {
    rawDataUrl = await readFileAsDataUrl(file, mimeType);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur lors de la lecture du fichier.' };
  }

  let finalDataUrl = rawDataUrl;
  const isRaster = mimeType === 'image/jpeg' || mimeType === 'image/png' || mimeType === 'image/webp';
  if (isRaster && file.size > optimizeThresholdBytes) {
    const optimized = await optimizeRasterDataUrl(rawDataUrl, mimeType, maxDimension, quality);
    if (optimized && optimized.length < rawDataUrl.length) {
      finalDataUrl = optimized;
    }
  }

  if (finalDataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
    return { ok: false, error: options.tooLargeMessage };
  }

  return { ok: true, dataUrl: finalDataUrl };
}
