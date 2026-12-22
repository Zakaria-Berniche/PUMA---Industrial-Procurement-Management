import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  AVATAR_ALLOWED_TYPES,
  LOGO_ALLOWED_TYPES,
  MAX_IMAGE_UPLOAD_BYTES,
  MAX_IMAGE_UPLOAD_MB,
  prepareImageDataUrl
} from '../lib/imageUpload';

function makeFile(name: string, type: string, sizeBytes: number): File {
  const buf = new Uint8Array(sizeBytes);
  buf.fill(65);
  return new File([buf], name, { type });
}

describe('imageUpload helper (5 Mo limit & smart optimization)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('accepts raster images larger than the legacy 40 Ko cap up to 5 Mo', async () => {
    const file = makeFile('avatar.png', 'image/png', 1_200_000); // 1.2 Mo
    const result = await prepareImageDataUrl(file, {
      allowedTypes: AVATAR_ALLOWED_TYPES,
      maxDimension: 512,
      invalidTypeMessage: 'Format non supporté.',
      tooLargeMessage: `L'image ne doit pas dépasser ${MAX_IMAGE_UPLOAD_MB} Mo.`
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    }
  });

  it('accepts SVG logos up to 5 Mo without rasterizing them', async () => {
    const svgContent = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/></svg>';
    const padded = svgContent + ' '.repeat(100_000);
    const file = new File([padded], 'logo.svg', { type: 'image/svg+xml' });

    const result = await prepareImageDataUrl(file, {
      allowedTypes: LOGO_ALLOWED_TYPES,
      maxDimension: 1024,
      invalidTypeMessage: 'Format non supporté.',
      tooLargeMessage: `Le logo ne doit pas dépasser ${MAX_IMAGE_UPLOAD_MB} Mo.`
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.dataUrl.startsWith('data:image/svg+xml;base64,')).toBe(true);
    }
  });

  it('rejects images larger than 5 Mo with a clear error message', async () => {
    const oversized = makeFile('huge.jpg', 'image/jpeg', MAX_IMAGE_UPLOAD_BYTES + 1);
    const result = await prepareImageDataUrl(oversized, {
      allowedTypes: AVATAR_ALLOWED_TYPES,
      invalidTypeMessage: 'Format non supporté.',
      tooLargeMessage: `L'image ne doit pas dépasser ${MAX_IMAGE_UPLOAD_MB} Mo.`
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('5 Mo');
    }
  });

  it('rejects unsupported file formats', async () => {
    const pdf = makeFile('doc.pdf', 'application/pdf', 10_000);
    const result = await prepareImageDataUrl(pdf, {
      allowedTypes: AVATAR_ALLOWED_TYPES,
      invalidTypeMessage: 'Format non supporté. Utilisez JPG, PNG ou WebP.',
      tooLargeMessage: 'Trop lourd.'
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('Format non supporté. Utilisez JPG, PNG ou WebP.');
    }
  });

  it('optimizes large raster images via canvas when smaller output is produced', async () => {
    const compactWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const fakeCtx = {
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      clearRect: vi.fn(),
      drawImage: vi.fn()
    };

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toDataURL: (mime: string) => (mime === 'image/webp' ? compactWebp : 'data:image/png;base64,AAA=')
        } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tagName);
    }) as typeof document.createElement);

    class MockImage {
      naturalWidth = 2400;
      naturalHeight = 1600;
      width = 2400;
      height = 1600;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', MockImage);

    const largePng = makeFile('big-logo.png', 'image/png', 600 * 1024);
    const result = await prepareImageDataUrl(largePng, {
      allowedTypes: LOGO_ALLOWED_TYPES,
      maxDimension: 1024,
      invalidTypeMessage: 'Format non supporté.',
      tooLargeMessage: 'Trop lourd.'
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.dataUrl).toBe(compactWebp);
    }
    expect(fakeCtx.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1024, 683);
  });
});
