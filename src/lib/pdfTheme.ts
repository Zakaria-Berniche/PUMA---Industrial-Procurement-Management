import jsPDF from 'jspdf';
import type { CellHookData, UserOptions } from 'jspdf-autotable';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import type { ReportConfig } from '../types';
import type { CompanyInfo } from '../store/slices/createDataSlice';
import { DEFAULT_PUMA_LOGO_DATA_URL } from './defaultLogoDataUrl';

export type Rgb = [number, number, number];
export type PdfFontFamily = 'helvetica' | 'times' | 'courier';
export type SemanticTone = 'success' | 'info' | 'warning' | 'danger' | 'purple' | 'neutral';

export interface TonePalette {
  bg: Rgb;
  border: Rgb;
  text: Rgb;
  solid: Rgb;
}

export interface PdfPalette {
  primary: Rgb;
  secondary: Rgb;
  headingInk: Rgb;
  ink: Rgb;
  inkMuted: Rgb;
  inkSoft: Rgb;
  inkFaint: Rgb;
  surface: Rgb;
  surfaceAlt: Rgb;
  border: Rgb;
  borderStrong: Rgb;
  white: Rgb;
  tones: Record<SemanticTone, TonePalette>;
}

export const TONE_PALETTES: Record<SemanticTone, TonePalette> = {
  success: {
    bg: [236, 253, 245],
    border: [167, 243, 208],
    text: [6, 95, 70],
    solid: [16, 185, 129]
  },
  info: {
    bg: [239, 246, 255],
    border: [191, 219, 254],
    text: [30, 64, 175],
    solid: [37, 99, 235]
  },
  warning: {
    bg: [255, 251, 235],
    border: [253, 230, 138],
    text: [146, 64, 14],
    solid: [217, 119, 6]
  },
  danger: {
    bg: [254, 242, 242],
    border: [254, 202, 202],
    text: [153, 27, 27],
    solid: [220, 38, 38]
  },
  purple: {
    bg: [245, 243, 255],
    border: [221, 214, 254],
    text: [91, 33, 182],
    solid: [124, 58, 237]
  },
  neutral: {
    bg: [241, 245, 249],
    border: [203, 213, 225],
    text: [51, 65, 85],
    solid: [100, 116, 139]
  }
};

// Exact Windows-1252 printable Unicode characters outside Latin-1 (0x20-0xFF)
const WIN1252_EXTRA = new Set<number>([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152,
  0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a,
  0x0153, 0x017e, 0x0178
]);

/**
 * Safely converts any string to pure WinAnsi / Windows-1252 text supported by jsPDF's built-in fonts.
 * Prevents the infamous `1 / 2 5 0 / 0 0 0` corruption caused by `\u202F` (NNBSP from fr-FR toLocaleString)
 * and garbled glyphs from arrows, checkmarks, or emojis.
 */
export function sanitizePdfText(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);

  // Normalize decomposed accents (macOS filenames, etc.) into precomposed Latin-1
  if (typeof str.normalize === 'function') {
    str = str.normalize('NFC');
  }

  str = str
    .replace(/\r\n?/g, '\n')
    // Replace all non-standard space characters (NNBSP, NBSP, thin space, etc.) with ASCII space
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000\t]/g, ' ')
    // Remove zero-width / BOM / soft hyphen
    .replace(/[\u00AD\u200B-\u200F\u2028\u2029\uFEFF]/g, '')
    // Clean transliterations for common business/math/UI symbols outside WinAnsi
    .replace(/[→➔➜➞⇒]/g, '->')
    .replace(/[←⇐]/g, '<-')
    .replace(/[↔⇔]/g, '<->')
    .replace(/[↑▲]/g, '+')
    .replace(/[↓▼]/g, '-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/≠/g, '!=')
    .replace(/≈/g, '~')
    .replace(/[✓✔✅]/g, 'OK')
    .replace(/[✗✘❌]/g, 'NOK')
    .replace(/⚠\uFE0F?/g, '[!]')
    .replace(/[★⭐]/g, '*')
    .replace(/☆/g, '-')
    .replace(/[▪▫▸▹►]/g, '-')
    .replace(/−/g, '-');

  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    // Skip UTF-16 surrogate pairs (emojis, pictographs)
    if (code >= 0xd800 && code <= 0xdfff) continue;
    if (
      code === 0x0a ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa1 && code <= 0xff) ||
      WIN1252_EXTRA.has(code)
    ) {
      out += str[i];
    }
  }

  return out;
}

/**
 * Formats numbers using regular ASCII space grouping (never `\u202F`) and French decimal comma.
 */
export function formatPdfNumber(value: number | null | undefined, maxFractionDigits = 0): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const fixed = maxFractionDigits > 0 ? abs.toFixed(maxFractionDigits) : Math.round(abs).toString();
  const [intPart, decPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  if (decPart !== undefined) {
    const trimmedDec = decPart.replace(/0+$/, '');
    return trimmedDec ? `${sign}${grouped},${trimmedDec}` : `${sign}${grouped}`;
  }
  return `${sign}${grouped}`;
}

export function formatPdfAmount(amount: number | null | undefined, currency = 'DZD'): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  return `${formatPdfNumber(amount, currency === 'DZD' ? 0 : 2)} ${sanitizePdfText(currency || 'DZD')}`;
}

export function formatPdfCompactAmount(amount: number, currency = 'DZD'): string {
  if (!Number.isFinite(amount)) return `0 ${currency}`;
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  const cur = sanitizePdfText(currency || 'DZD');
  if (abs >= 1_000_000_000) {
    return `${sign}${formatPdfNumber(abs / 1_000_000_000, 2)} Md ${cur}`;
  }
  if (abs >= 10_000_000) {
    return `${sign}${formatPdfNumber(abs / 1_000_000, 2)} M ${cur}`;
  }
  return `${sign}${formatPdfNumber(abs, 0)} ${cur}`;
}

export function formatPdfDate(iso?: string | null, pattern = 'dd/MM/yyyy'): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  try {
    return sanitizePdfText(format(parsed, pattern, { locale: fr }));
  } catch {
    return '—';
  }
}

export function formatPdfFileSize(bytes?: number | null): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} o`;
  if (bytes < 1024 * 1024) return `${formatPdfNumber(bytes / 1024, 1)} Ko`;
  return `${formatPdfNumber(bytes / (1024 * 1024), 2)} Mo`;
}

export function parseHexRgb(hex: string | undefined | null, fallback: Rgb): Rgb {
  if (typeof hex !== 'string') return fallback;
  const cleaned = hex.trim().replace(/^#/, '');
  let normalized = cleaned;
  if (/^[0-9A-Fa-f]{3}$/.test(cleaned)) {
    normalized = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9A-Fa-f]{6}$/.test(normalized)) return fallback;
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return fallback;
  return [r, g, b];
}

export function mixRgb(a: Rgb, b: Rgb, ratio: number): Rgb {
  const t = Math.max(0, Math.min(1, ratio));
  return [
    Math.round(a[0] * (1 - t) + b[0] * t),
    Math.round(a[1] * (1 - t) + b[1] * t),
    Math.round(a[2] * (1 - t) + b[2] * t)
  ];
}

export function tintRgb(color: Rgb, whiteRatio: number): Rgb {
  return mixRgb(color, [255, 255, 255], whiteRatio);
}

export function isLightRgb(bg: Rgb): boolean {
  const lum = (0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2]) / 255;
  return lum > 0.62;
}

/**
 * Returns crisp white or deep slate text color with WCAG-grade contrast against `bg`.
 */
export function contrastTextRgb(bg: Rgb): Rgb {
  return isLightRgb(bg) ? [15, 23, 42] : [255, 255, 255];
}

/**
 * Truncates text cleanly to fit within `maxWidthMm` and appends `…` without leaving dangling separators.
 */
export function truncatePdfText(doc: jsPDF, text: string, maxWidthMm: number): string {
  const clean = sanitizePdfText(text).replace(/\s+/g, ' ').trim();
  if (!clean || maxWidthMm <= 4) return clean;
  if (doc.getTextWidth(clean) <= maxWidthMm) return clean;
  const ellipsis = '…';
  const ellipsisW = doc.getTextWidth(ellipsis);
  let lo = 0;
  let hi = clean.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (doc.getTextWidth(clean.slice(0, mid)) + ellipsisW <= maxWidthMm) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  const sliced = clean.slice(0, Math.max(1, lo)).replace(/[\s·&,:;/-]+$/, '');
  return `${sliced}${ellipsis}`;
}

export function resolvePdfFont(fontFamily?: string | null): PdfFontFamily {
  if (fontFamily === 'times' || fontFamily === 'courier' || fontFamily === 'helvetica') {
    return fontFamily;
  }
  return 'helvetica';
}

export function buildPdfPalette(reportConfig?: Partial<ReportConfig>): PdfPalette {
  const primary = parseHexRgb(reportConfig?.primaryColor, [16, 185, 129]);
  const secondary = parseHexRgb(reportConfig?.secondaryColor, [15, 23, 42]);
  const ink: Rgb = [15, 23, 42];
  return {
    primary,
    secondary,
    headingInk: isLightRgb(secondary) ? ink : secondary,
    ink,
    inkMuted: [51, 65, 85],
    inkSoft: [100, 116, 139],
    inkFaint: [148, 163, 184],
    surface: [248, 250, 252],
    surfaceAlt: [241, 245, 249],
    border: [226, 232, 240],
    borderStrong: [203, 213, 225],
    white: [255, 255, 255],
    tones: TONE_PALETTES
  };
}

// ============================================================================
// LOGO RESOLUTION & PURE-JS RASTER DIMENSION EXTRACTION (PNG / JPEG)
// ============================================================================
interface ResolvedRasterLogo {
  dataUrl: string;
  format: 'PNG' | 'JPEG' | 'WEBP';
  width: number;
  height: number;
}

function decodeBase64Bytes(b64: string, maxBytes = 65536): Uint8Array | null {
  try {
    const clean = b64.replace(/\s+/g, '');
    const sliceLen = Math.min(clean.length, Math.ceil((maxBytes * 4) / 3) + 4);
    const trimmed = clean.slice(0, sliceLen - (sliceLen % 4));
    if (typeof atob === 'function') {
      const bin = atob(trimmed);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    if (typeof Buffer !== 'undefined') {
      return Uint8Array.from(Buffer.from(trimmed, 'base64'));
    }
    return null;
  } catch {
    return null;
  }
}

function parseRasterDimensions(
  bytes: Uint8Array,
  fmt: 'PNG' | 'JPEG' | 'WEBP'
): { width: number; height: number } {
  if (fmt === 'PNG' && bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const w = view.getUint32(16, false);
    const h = view.getUint32(20, false);
    if (w > 0 && h > 0) return { width: w, height: h };
  }
  if (fmt === 'JPEG' && bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = bytes[i + 1];
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        const h = (bytes[i + 5] << 8) | bytes[i + 6];
        const w = (bytes[i + 7] << 8) | bytes[i + 8];
        if (w > 0 && h > 0) return { width: w, height: h };
        break;
      }
      const segLen = (bytes[i + 2] << 8) | bytes[i + 3];
      if (segLen < 2) break;
      i += 2 + segLen;
    }
  }
  return { width: 1, height: 1 };
}

export function resolveCompanyLogo(companyInfo?: Partial<CompanyInfo>): ResolvedRasterLogo | null {
  const raw = companyInfo?.logo;
  let candidate: string | null = null;

  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed === '/logo.png' || trimmed === 'logo.png' || trimmed.endsWith('/logo.png')) {
      candidate = DEFAULT_PUMA_LOGO_DATA_URL;
    } else if (trimmed.startsWith('data:image/')) {
      candidate = trimmed;
    }
  } else if (raw === undefined) {
    // Only use default logo when caller omitted logo entirely (not when user explicitly cleared logo = null)
    candidate = DEFAULT_PUMA_LOGO_DATA_URL;
  }

  if (!candidate) return null;
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i.exec(candidate);
  if (!match) return null;

  const subtype = match[1].toLowerCase();
  const fmt: 'PNG' | 'JPEG' | 'WEBP' =
    subtype === 'png' ? 'PNG' : subtype === 'webp' ? 'WEBP' : 'JPEG';
  const bytes = decodeBase64Bytes(match[2]);
  const dims = bytes ? parseRasterDimensions(bytes, fmt) : { width: 1, height: 1 };

  return {
    dataUrl: candidate,
    format: fmt,
    width: dims.width,
    height: dims.height
  };
}

// ============================================================================
// STATUS & RISK TONE MAPPERS
// ============================================================================
export function toneForHealth(health?: string): SemanticTone {
  if (health === 'Critique') return 'danger';
  if (health === 'Attention') return 'warning';
  if (health === 'Stable') return 'success';
  return 'neutral';
}

export function toneForObjectiveStatus(status?: string): SemanticTone {
  switch (status) {
    case 'Terminé':
      return 'success';
    case 'En cours':
      return 'info';
    case 'En validation':
      return 'purple';
    case 'Bloqué':
    case 'En retard':
      return 'danger';
    case 'Nouveau':
      return 'neutral';
    case 'Annulé':
      return 'neutral';
    default:
      return 'neutral';
  }
}

export function toneForStepStatus(status?: string): SemanticTone {
  switch (status) {
    case 'Validé':
    case 'Fait':
      return 'success';
    case 'En traitement':
      return 'info';
    case 'En attente':
    case 'En attente tiers':
      return 'warning';
    case 'Bloqué':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function toneForPriority(priority?: string): SemanticTone {
  switch (priority) {
    case 'Urgent':
      return 'danger';
    case 'Haute':
      return 'warning';
    case 'Normale':
      return 'info';
    default:
      return 'neutral';
  }
}

export function toneForRiskScore(score?: number): SemanticTone {
  const s = typeof score === 'number' && Number.isFinite(score) ? score : 0;
  if (s >= 70) return 'danger';
  if (s >= 40) return 'warning';
  return 'success';
}

// ============================================================================
// LAYOUT CONTEXT & EXECUTIVE DRAWING PRIMITIVES
// ============================================================================
export interface PdfKpiCard {
  label: string;
  value: string;
  sublabel?: string;
  tone?: SemanticTone;
  accentColor?: Rgb;
}

export interface PdfSegment {
  label: string;
  count: number;
  color: Rgb;
  displayValue?: string;
}

export interface PdfKeyValueItem {
  label: string;
  value: string;
  tone?: SemanticTone;
}

export interface HeroBannerOptions {
  eyebrow: string;
  title: string;
  subtitle?: string;
  metaRight: string[];
  companyInfo?: Partial<CompanyInfo>;
}

export class PdfLayoutContext {
  readonly doc: jsPDF;
  readonly config: Partial<ReportConfig>;
  readonly palette: PdfPalette;
  readonly font: PdfFontFamily;
  readonly pageWidth: number;
  readonly pageHeight: number;
  readonly marginX: number;
  readonly contentWidth: number;
  readonly showHeader: boolean;
  readonly showFooter: boolean;
  readonly runningHeaderBottomY: number;
  readonly contentBottomY: number;
  y: number;

  constructor(
    orientation: 'p' | 'l',
    reportConfig?: Partial<ReportConfig>
  ) {
    const pageSize = reportConfig?.pageSize === 'letter' ? 'letter' : 'a4';
    this.doc = new jsPDF(orientation, 'mm', pageSize);
    this.config = reportConfig || {};
    this.palette = buildPdfPalette(reportConfig);
    this.font = resolvePdfFont(reportConfig?.fontFamily);
    this.pageWidth = this.doc.internal.pageSize.getWidth();
    this.pageHeight = this.doc.internal.pageSize.getHeight();
    this.marginX = 14;
    this.contentWidth = this.pageWidth - this.marginX * 2;
    this.showHeader = reportConfig?.showHeader !== false;
    this.showFooter = reportConfig?.showFooter !== false;
    this.runningHeaderBottomY = this.showHeader ? 20 : 14;
    this.contentBottomY = this.showFooter ? this.pageHeight - 19 : this.pageHeight - 13;
    this.y = 14;

    this.doc.setFont(this.font, 'normal');
    this.doc.setTextColor(...this.palette.ink);
  }

  /**
   * Ensures at least `neededHeight` mm remain before the footer zone; adds a page if not.
   */
  ensureSpace(neededHeight: number): boolean {
    if (this.y + neededHeight > this.contentBottomY) {
      this.doc.addPage();
      this.y = this.runningHeaderBottomY;
      return true;
    }
    return false;
  }

  getLastTableY(fallbackY?: number): number {
    const d = this.doc as jsPDF & { lastAutoTable?: { finalY: number } };
    return d.lastAutoTable?.finalY ?? fallbackY ?? this.y;
  }

  /**
   * Draws a crisp executive hero header banner (or minimal inline header if showHeader is false).
   */
  drawHeroBanner(opts: HeroBannerOptions): void {
    const { doc, palette, font, pageWidth, marginX, contentWidth } = this;
    const companyName = sanitizePdfText(opts.companyInfo?.name || 'PUMA');

    if (!this.showHeader) {
      // Minimal compact document title header (zero wasted 50mm whitespace)
      doc.setFont(font, 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...palette.primary);
      doc.text(sanitizePdfText(opts.eyebrow).toUpperCase(), marginX, 13);

      doc.setFont(font, 'bold');
      doc.setFontSize(14);
      doc.setTextColor(...palette.ink);
      const titleLines = doc.splitTextToSize(sanitizePdfText(opts.title), contentWidth - 48) as string[];
      doc.text(titleLines.slice(0, 2), marginX, 19);

      if (opts.metaRight.length > 0) {
        doc.setFont(font, 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...palette.inkSoft);
        opts.metaRight.slice(0, 2).forEach((line, idx) => {
          doc.text(sanitizePdfText(line), pageWidth - marginX, 13 + idx * 4.5, { align: 'right' });
        });
      }

      const bottomY = 19 + Math.min(2, titleLines.length) * 5.2 + 1;
      doc.setDrawColor(...palette.primary);
      doc.setLineWidth(0.7);
      doc.line(marginX, bottomY, pageWidth - marginX, bottomY);
      this.y = bottomY + 5;
      return;
    }

    // Full Executive Banner
    const bannerH = 34;
    const headerFg = contrastTextRgb(palette.secondary);
    const headerMuted = mixRgb(headerFg, palette.secondary, 0.28);

    doc.setFillColor(...palette.secondary);
    doc.rect(0, 0, pageWidth, bannerH, 'F');

    // Bottom primary accent bar
    doc.setFillColor(...palette.primary);
    doc.rect(0, bannerH, pageWidth, 1.8, 'F');

    // Logo / Brand Mark on Left
    const logoBoxSize = 21;
    const logoX = marginX;
    const logoY = (bannerH - logoBoxSize) / 2;
    const resolvedLogo = resolveCompanyLogo(opts.companyInfo);
    let logoDrawn = false;

    if (resolvedLogo) {
      try {
        // Subtle crisp frame around logo
        doc.setFillColor(17, 50, 80);
        doc.setDrawColor(...mixRgb(headerFg, palette.secondary, 0.72));
        doc.setLineWidth(0.3);
        doc.roundedRect(logoX, logoY, logoBoxSize, logoBoxSize, 2.2, 2.2, 'FD');

        const innerPad = 1.2;
        const maxSide = logoBoxSize - innerPad * 2;
        const ratio = resolvedLogo.width / Math.max(1, resolvedLogo.height);
        let drawW = maxSide;
        let drawH = maxSide;
        if (ratio > 1) {
          drawH = maxSide / ratio;
        } else if (ratio < 1) {
          drawW = maxSide * ratio;
        }
        const imgX = logoX + (logoBoxSize - drawW) / 2;
        const imgY = logoY + (logoBoxSize - drawH) / 2;

        doc.addImage(resolvedLogo.dataUrl, resolvedLogo.format, imgX, imgY, drawW, drawH, undefined, 'FAST');
        logoDrawn = true;
      } catch {
        logoDrawn = false;
      }
    }

    if (!logoDrawn) {
      doc.setFillColor(...palette.primary);
      doc.roundedRect(logoX, logoY, logoBoxSize, logoBoxSize, 2.5, 2.5, 'F');
      const initials = companyName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
        .toUpperCase()
        .slice(0, 3) || 'PM';
      doc.setTextColor(...contrastTextRgb(palette.primary));
      doc.setFont(font, 'bold');
      doc.setFontSize(12);
      doc.text(initials, logoX + logoBoxSize / 2, logoY + logoBoxSize / 2 + 1.5, { align: 'center' });
    }

    // Measure right metadata column width cleanly so title NEVER overlaps
    doc.setFont(font, 'normal');
    doc.setFontSize(7.5);
    const cleanMetaRight = opts.metaRight.map((m) => sanitizePdfText(m)).filter(Boolean);
    const maxMetaW = cleanMetaRight.reduce((max, line) => Math.max(max, doc.getTextWidth(line)), 0);
    const rightColReserve = Math.min(62, maxMetaW > 0 ? maxMetaW + 8 : 0);

    const textStartX = logoX + logoBoxSize + 6;
    const titleMaxW = Math.max(60, pageWidth - marginX - rightColReserve - textStartX);

    // Eyebrow
    doc.setFont(font, 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...mixRgb(palette.primary, [255, 255, 255], 0.35));
    const eyebrowText = doc.splitTextToSize(sanitizePdfText(opts.eyebrow).toUpperCase(), titleMaxW)[0] || '';
    doc.text(eyebrowText, textStartX, 10.2);

    // Main Document Title (auto-fit font size so 1-2 lines stay clean)
    const cleanTitle = sanitizePdfText(opts.title);
    let titleFontSize = 15.5;
    doc.setFont(font, 'bold');
    doc.setFontSize(titleFontSize);
    let titleLines = doc.splitTextToSize(cleanTitle, titleMaxW) as string[];
    if (titleLines.length > 1) {
      titleFontSize = 13;
      doc.setFontSize(titleFontSize);
      titleLines = doc.splitTextToSize(cleanTitle, titleMaxW) as string[];
    }
    if (titleLines.length > 2) {
      titleFontSize = 11.2;
      doc.setFontSize(titleFontSize);
      titleLines = (doc.splitTextToSize(cleanTitle, titleMaxW) as string[]).slice(0, 2);
      if (titleLines[1] && titleLines[1].length > 3) {
        titleLines[1] = `${titleLines[1].slice(0, -1)}…`;
      }
    }

    doc.setTextColor(...headerFg);
    const titleBaselineY = titleLines.length === 1 ? 19.2 : 16.8;
    doc.text(titleLines, textStartX, titleBaselineY, { lineHeightFactor: 1.15 });

    // Subtitle
    const subtitleRaw = opts.subtitle || `${companyName}${opts.companyInfo?.sector ? ` · ${opts.companyInfo.sector}` : ''}`;
    if (subtitleRaw) {
      doc.setFont(font, 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...headerMuted);
      const subLine = (doc.splitTextToSize(sanitizePdfText(subtitleRaw), titleMaxW) as string[])[0] || '';
      const subY = titleLines.length === 1 ? 26.8 : 29.2;
      doc.text(subLine, textStartX, subY);
    }

    // Right Metadata Stack
    if (cleanMetaRight.length > 0) {
      const startMetaY = cleanMetaRight.length <= 2 ? 14 : 11;
      cleanMetaRight.slice(0, 4).forEach((line, idx) => {
        doc.setFont(font, idx === 0 ? 'bold' : 'normal');
        doc.setFontSize(idx === 0 ? 8 : 7.3);
        doc.setTextColor(...(idx === 0 ? headerFg : headerMuted));
        doc.text(line, pageWidth - marginX, startMetaY + idx * 5.2, { align: 'right' });
      });
    }

    this.y = bannerH + 7.5;
  }

  /**
   * Draws an executive numbered section heading with left accent bar and bottom divider.
   */
  drawSectionHeading(title: string, subtitle?: string, minFollowingSpace = 18): void {
    const { doc, palette, font, marginX, contentWidth } = this;
    const headingH = subtitle ? 13 : 9;
    this.ensureSpace(headingH + minFollowingSpace);

    // Left vertical pill accent
    doc.setFillColor(...palette.primary);
    doc.roundedRect(marginX, this.y - 3.8, 2.2, 5.6, 0.8, 0.8, 'F');

    doc.setFont(font, 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...palette.headingInk);
    doc.text(sanitizePdfText(title), marginX + 4.8, this.y + 0.4);

    if (subtitle) {
      doc.setFont(font, 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(...palette.inkSoft);
      const subLines = doc.splitTextToSize(sanitizePdfText(subtitle), contentWidth - 4.8) as string[];
      doc.text(subLines.slice(0, 2), marginX + 4.8, this.y + 5.2);
      this.y += 5.2 + Math.min(2, subLines.length) * 3.4;
    } else {
      this.y += 3.6;
    }

    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.25);
    doc.line(marginX, this.y, marginX + contentWidth, this.y);
    this.y += 4.2;
  }

  /**
   * Draws a responsive row of executive KPI cards with automatic value font-size fitting.
   */
  drawKpiRow(cards: PdfKpiCard[], cardHeight = 22): void {
    if (cards.length === 0) return;
    const { doc, palette, font, marginX, contentWidth } = this;
    this.ensureSpace(cardHeight + 4);

    const gap = 3.5;
    const cardW = (contentWidth - gap * (cards.length - 1)) / cards.length;

    cards.forEach((card, idx) => {
      const x = marginX + idx * (cardW + gap);
      const tone = card.tone ? palette.tones[card.tone] : null;
      const accent = card.accentColor || tone?.solid || palette.primary;
      const bg = tone ? tone.bg : palette.surface;
      const border = tone ? tone.border : palette.border;
      const valColor = tone ? tone.text : palette.headingInk;

      // Card container
      doc.setFillColor(...bg);
      doc.setDrawColor(...border);
      doc.setLineWidth(0.3);
      doc.roundedRect(x, this.y, cardW, cardHeight, 2, 2, 'FD');

      // Top accent strip inside card
      doc.setFillColor(...accent);
      doc.roundedRect(x + 2, this.y + 1.2, Math.min(14, cardW * 0.3), 1.1, 0.5, 0.5, 'F');

      // Label
      doc.setFont(font, 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(...palette.inkSoft);
      const cleanLabel = sanitizePdfText(card.label).toUpperCase();
      doc.text(truncatePdfText(doc, cleanLabel, cardW - 6), x + 3, this.y + 6.5);

      // Value with auto-fit font scaling + clean ellipsis guard so it NEVER overflows the card
      const cleanValue = sanitizePdfText(card.value);
      let valSize = 13.5;
      doc.setFont(font, 'bold');
      doc.setFontSize(valSize);
      while (valSize > 7.4 && doc.getTextWidth(cleanValue) > cardW - 6) {
        valSize -= 0.6;
        doc.setFontSize(valSize);
      }
      doc.setTextColor(...valColor);
      doc.text(truncatePdfText(doc, cleanValue, cardW - 6), x + 3, this.y + 13.8);

      // Sublabel (clean ellipsis truncation, never abrupt cut-off)
      if (card.sublabel) {
        doc.setFont(font, 'normal');
        doc.setFontSize(6.9);
        doc.setTextColor(...palette.inkSoft);
        doc.text(truncatePdfText(doc, card.sublabel, cardW - 6), x + 3, this.y + cardHeight - 2.8);
      }
    });

    this.y += cardHeight + 5;
  }

  /**
   * Draws a soft-tinted executive callout box with a thick left accent stripe.
   */
  drawCallout(tone: SemanticTone, title: string, lines: string[]): void {
    const { doc, palette, font, marginX, contentWidth } = this;
    const tp = palette.tones[tone];
    const cleanLines = lines
      .map((l) => sanitizePdfText(l).trim())
      .filter(Boolean);

    doc.setFont(font, 'normal');
    doc.setFontSize(8.2);
    const wrapped: string[] = [];
    for (const line of cleanLines) {
      const split = doc.splitTextToSize(line, contentWidth - 11) as string[];
      wrapped.push(...split);
    }

    const boxH = Math.max(15, 8.5 + wrapped.length * 4 + 3.5);
    this.ensureSpace(boxH + 4);

    doc.setFillColor(...tp.bg);
    doc.setDrawColor(...tp.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginX, this.y, contentWidth, boxH, 2, 2, 'FD');

    // Left accent bar
    doc.setFillColor(...tp.solid);
    doc.roundedRect(marginX, this.y, 2.2, boxH, 1, 1, 'F');

    doc.setFont(font, 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(...tp.text);
    doc.text(sanitizePdfText(title), marginX + 5.5, this.y + 5.8);

    if (wrapped.length > 0) {
      doc.setFont(font, 'normal');
      doc.setFontSize(8.1);
      doc.setTextColor(...palette.inkMuted);
      doc.text(wrapped, marginX + 5.5, this.y + 10.6, { lineHeightFactor: 1.3 });
    }

    this.y += boxH + 4.5;
  }

  /**
   * Draws a compact single-strip executive summary bar (e.g., concise supporting documents mention).
   */
  drawInfoStrip(label: string, value: string, tone: SemanticTone = 'neutral'): void {
    const { doc, palette, font, marginX, contentWidth } = this;
    const cleanLabel = sanitizePdfText(label).trim();
    const cleanValue = sanitizePdfText(value).trim();
    if (!cleanLabel && !cleanValue) return;

    const tp = palette.tones[tone];
    doc.setFont(font, 'bold');
    doc.setFontSize(7.6);
    const prefixText = cleanLabel ? `${cleanLabel.toUpperCase()} :` : '';
    const prefixW = prefixText ? doc.getTextWidth(prefixText) + 1.5 : 0;

    doc.setFont(font, 'normal');
    doc.setFontSize(8.1);
    const maxFirstLineW = Math.max(30, contentWidth - 9 - prefixW);
    const wrappedVal = doc.splitTextToSize(cleanValue || '—', maxFirstLineW) as string[];
    // Re-wrap full width if multi-line so subsequent lines span nicely
    const lines =
      wrappedVal.length <= 1
        ? wrappedVal
        : [
            wrappedVal[0],
            ...(doc.splitTextToSize(
              cleanValue.slice(wrappedVal[0].length).trim(),
              contentWidth - 9
            ) as string[])
          ].filter(Boolean);

    const stripH = Math.max(9.5, 4.6 + lines.length * 4.1);
    this.ensureSpace(stripH + 5);

    doc.setFillColor(...palette.surface);
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.25);
    doc.roundedRect(marginX, this.y, contentWidth, stripH, 1.8, 1.8, 'FD');

    doc.setFillColor(...(tone === 'neutral' ? palette.primary : tp.solid));
    doc.roundedRect(marginX, this.y, 2, stripH, 0.8, 0.8, 'F');

    const firstBaselineY = this.y + 6.1;
    if (prefixText) {
      doc.setFont(font, 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(...palette.headingInk);
      doc.text(prefixText, marginX + 4.8, firstBaselineY);
    }

    doc.setFont(font, 'normal');
    doc.setFontSize(8.1);
    doc.setTextColor(...palette.inkMuted);
    if (lines[0]) {
      doc.text(lines[0], marginX + 4.8 + prefixW, firstBaselineY);
    }
    if (lines.length > 1) {
      doc.text(lines.slice(1), marginX + 4.8, firstBaselineY + 4.1, { lineHeightFactor: 1.25 });
    }

    this.y += stripH + 7;
  }

  /**
   * Draws a horizontal segmented proportion bar with legend below (like executive compliance dashboards).
   */
  drawSegmentedBar(segments: PdfSegment[], caption?: string): void {
    const { doc, palette, font, marginX, contentWidth } = this;
    const total = segments.reduce((sum, s) => sum + Math.max(0, s.count), 0);
    if (total <= 0) return;

    this.ensureSpace(17);

    const barH = 5.4;
    // Track background
    doc.setFillColor(...palette.surfaceAlt);
    doc.roundedRect(marginX, this.y, contentWidth, barH, 1.8, 1.8, 'F');

    let cursorX = marginX;
    const nonZero = segments.filter((s) => s.count > 0);
    nonZero.forEach((seg, idx) => {
      const segW = idx === nonZero.length - 1
        ? marginX + contentWidth - cursorX
        : (seg.count / total) * contentWidth;
      if (segW <= 0.4) return;
      doc.setFillColor(...seg.color);
      doc.rect(cursorX, this.y, segW, barH, 'F');

      // Show crisp label inside segment when wide enough
      const pct = Math.round((seg.count / total) * 100);
      const innerLabel = segW > 38 ? `${sanitizePdfText(seg.label)} (${pct}%)` : segW > 12 ? `${pct}%` : '';
      if (innerLabel) {
        doc.setFont(font, 'bold');
        doc.setFontSize(6.6);
        doc.setTextColor(...contrastTextRgb(seg.color));
        doc.text(innerLabel, cursorX + segW / 2, this.y + 3.8, { align: 'center' });
      }
      cursorX += segW;
    });

    // Crisp outer border around bar
    doc.setDrawColor(...palette.borderStrong);
    doc.setLineWidth(0.2);
    doc.roundedRect(marginX, this.y, contentWidth, barH, 1.5, 1.5, 'S');

    // Legend strip below bar
    let legX = marginX;
    const legY = this.y + barH + 4.2;
    doc.setFontSize(7.2);
    for (const seg of nonZero) {
      const pct = Math.round((seg.count / total) * 100);
      const valStr = seg.displayValue ? sanitizePdfText(seg.displayValue) : String(seg.count);
      const text = `${sanitizePdfText(seg.label)} : ${valStr} (${pct}%)`;
      doc.setFont(font, 'normal');
      const itemW = doc.getTextWidth(text) + 7.5;
      if (legX + itemW > marginX + contentWidth) break;

      doc.setFillColor(...seg.color);
      doc.roundedRect(legX, legY - 2.3, 2.5, 2.5, 0.5, 0.5, 'F');
      doc.setTextColor(...palette.inkMuted);
      doc.text(text, legX + 3.8, legY);
      legX += itemW;
    }

    if (caption) {
      doc.setFont(font, 'italic');
      doc.setFontSize(7);
      doc.setTextColor(...palette.inkSoft);
      doc.text(sanitizePdfText(caption), marginX + contentWidth, legY, { align: 'right' });
    }

    this.y += barH + 11.5;
  }

  /**
   * Draws a clean bordered multi-column Key-Value metadata grid with safe pagination & wrapping.
   */
  drawKeyValueGrid(items: PdfKeyValueItem[], cols = 2): void {
    if (items.length === 0) return;
    const { doc, palette, font, marginX, contentWidth } = this;
    const colW = contentWidth / cols;

    for (let i = 0; i < items.length; i += cols) {
      const rowItems = items.slice(i, i + cols);
      let maxLines = 1;
      const wrappedValues = rowItems.map((item) => {
        doc.setFont(font, 'bold');
        doc.setFontSize(8.5);
        const lines = doc.splitTextToSize(sanitizePdfText(item.value || '—'), colW - 6) as string[];
        if (lines.length > maxLines) maxLines = lines.length;
        return lines;
      });

      const rowH = Math.max(11.5, 6.2 + maxLines * 3.8 + 2.2);
      this.ensureSpace(rowH + 1);

      const isEvenRow = Math.floor(i / cols) % 2 === 0;
      doc.setFillColor(...(isEvenRow ? palette.surface : palette.white));
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(0.2);
      doc.rect(marginX, this.y, contentWidth, rowH, 'FD');

      rowItems.forEach((item, colIdx) => {
        const cellX = marginX + colIdx * colW;
        if (colIdx > 0) {
          doc.setDrawColor(...palette.border);
          doc.line(cellX, this.y, cellX, this.y + rowH);
        }

        // Micro uppercase label
        doc.setFont(font, 'bold');
        doc.setFontSize(6.6);
        doc.setTextColor(...palette.inkSoft);
        doc.text(sanitizePdfText(item.label).toUpperCase(), cellX + 3, this.y + 4.1);

        // Value
        const valColor = item.tone ? palette.tones[item.tone].text : palette.ink;
        doc.setFont(font, item.tone ? 'bold' : 'normal');
        doc.setFontSize(8.4);
        doc.setTextColor(...valColor);
        doc.text(wrappedValues[colIdx], cellX + 3, this.y + 8.6, { lineHeightFactor: 1.25 });
      });

      this.y += rowH;
    }

    this.y += 4.5;
  }

  /**
   * Draws a multi-line narrative text block with safe automatic page splitting (handles up to 4000+ chars).
   */
  drawTextBlock(text: string, label?: string): void {
    const { doc, palette, font, marginX, contentWidth } = this;
    const clean = sanitizePdfText(text || 'Aucune description renseignée.');
    doc.setFont(font, 'normal');
    doc.setFontSize(8.6);
    const allLines = doc.splitTextToSize(clean, contentWidth - 8) as string[];

    if (label) {
      this.ensureSpace(14);
      doc.setFont(font, 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(...palette.inkSoft);
      doc.text(sanitizePdfText(label).toUpperCase(), marginX, this.y);
      this.y += 3.5;
    }

    const lineH = 4.2;
    let idx = 0;
    while (idx < allLines.length) {
      const avail = this.contentBottomY - this.y - 6;
      const maxFit = Math.max(2, Math.floor(avail / lineH));
      if (avail < lineH * 2 + 4) {
        this.doc.addPage();
        this.y = this.runningHeaderBottomY;
        continue;
      }
      const chunk = allLines.slice(idx, idx + maxFit);
      const boxH = chunk.length * lineH + 5;

      doc.setFillColor(...palette.surface);
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(0.25);
      doc.roundedRect(marginX, this.y, contentWidth, boxH, 1.8, 1.8, 'FD');

      doc.setFont(font, 'normal');
      doc.setFontSize(8.6);
      doc.setTextColor(...palette.inkMuted);
      doc.text(chunk, marginX + 4, this.y + 4.8, { lineHeightFactor: 1.32 });

      this.y += boxH + 3.5;
      idx += chunk.length;
      if (idx < allLines.length) {
        this.doc.addPage();
        this.y = this.runningHeaderBottomY;
      }
    }
  }

  /**
   * Draws a 3-column signature / validation visa block for governance archiving.
   */
  drawSignatureBlock(title: string, columns: Array<{ role: string; subtitle: string }>): void {
    const { doc, palette, font, marginX, contentWidth } = this;
    const blockH = 29;
    this.ensureSpace(blockH + 4);

    // Header bar (with crisp border so even light secondary colors stay clearly framed)
    doc.setFillColor(...palette.secondary);
    doc.setDrawColor(...palette.borderStrong);
    doc.setLineWidth(0.25);
    doc.roundedRect(marginX, this.y, contentWidth, 7, 1.5, 1.5, 'FD');
    doc.setFont(font, 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...contrastTextRgb(palette.secondary));
    doc.text(sanitizePdfText(title), marginX + 3.5, this.y + 4.8);

    // Body box
    const bodyY = this.y + 7;
    const bodyH = blockH - 7;
    doc.setFillColor(...palette.surface);
    doc.setDrawColor(...palette.borderStrong);
    doc.setLineWidth(0.25);
    doc.rect(marginX, bodyY, contentWidth, bodyH, 'FD');

    const colW = contentWidth / columns.length;
    columns.forEach((col, idx) => {
      const cx = marginX + idx * colW;
      if (idx > 0) {
        doc.setDrawColor(...palette.border);
        doc.line(cx, bodyY + 2, cx, bodyY + bodyH - 2);
      }
      doc.setFont(font, 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...palette.ink);
      doc.text(sanitizePdfText(col.role), cx + 3.5, bodyY + 5.5);

      doc.setFont(font, 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(...palette.inkSoft);
      const subLine = (doc.splitTextToSize(sanitizePdfText(col.subtitle), colW - 7) as string[])[0] || '';
      doc.text(subLine, cx + 3.5, bodyY + 9.8);

      doc.setFontSize(7.2);
      doc.setTextColor(...palette.inkSoft);
      doc.text('Date & Visa :', cx + 3.5, bodyY + bodyH - 3.5);
      doc.setDrawColor(...palette.borderStrong);
      doc.setLineWidth(0.25);
      doc.line(cx + 21, bodyY + bodyH - 3.3, cx + colW - 4, bodyY + bodyH - 3.3);
    });

    this.y += blockH + 4;
  }

  /**
   * Returns standardized autoTable base options honoring font, colors, margins, and WinAnsi sanitization.
   */
  baseTableOptions(overrides?: Partial<UserOptions>): UserOptions {
    const { palette, font, marginX, runningHeaderBottomY, showFooter } = this;
    const headBg = palette.secondary;
    return {
      startY: this.y,
      theme: 'grid',
      rowPageBreak: 'avoid',
      showFoot: 'lastPage',
      margin: {
        top: runningHeaderBottomY,
        right: marginX,
        bottom: showFooter ? 19 : 14,
        left: marginX
      },
      styles: {
        font,
        fontSize: 7.8,
        textColor: palette.ink,
        lineColor: palette.border,
        lineWidth: 0.2,
        cellPadding: { top: 2.4, right: 2.5, bottom: 2.4, left: 2.5 },
        overflow: 'linebreak',
        valign: 'middle'
      },
      headStyles: {
        fillColor: headBg,
        textColor: contrastTextRgb(headBg),
        font,
        fontStyle: 'bold',
        fontSize: 7.8,
        cellPadding: { top: 2.8, right: 2.5, bottom: 2.8, left: 2.5 }
      },
      alternateRowStyles: {
        fillColor: palette.surface
      },
      ...overrides
    };
  }

  /**
   * Applies running headers on pages 2+ and paginated footers across ALL pages.
   */
  finalizeChrome(runningTitle: string, runningMetaRight: string, defaultFooterLeft: string): void {
    const { doc, palette, font, pageWidth, pageHeight, marginX, showHeader, showFooter, config } = this;
    const pageCount = doc.getNumberOfPages();
    const cleanTitle = sanitizePdfText(runningTitle);
    const cleanRight = sanitizePdfText(runningMetaRight);
    const footerLeft = sanitizePdfText(config.footerText?.trim() || defaultFooterLeft);

    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);

      // Running header on pages 2+
      if (showHeader && i > 1) {
        doc.setFillColor(...palette.primary);
        doc.rect(0, 0, pageWidth, 1.4, 'F');

        doc.setFont(font, 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...palette.headingInk);
        const leftMax = pageWidth - marginX * 2 - 58;
        doc.text(truncatePdfText(doc, cleanTitle, leftMax), marginX, 10);

        doc.setFont(font, 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...palette.inkSoft);
        doc.text(cleanRight, pageWidth - marginX, 10, { align: 'right' });

        doc.setDrawColor(...palette.borderStrong);
        doc.setLineWidth(0.25);
        doc.line(marginX, 13, pageWidth - marginX, 13);
      }

      // Footer on ALL pages
      if (showFooter) {
        const lineY = pageHeight - 13;
        doc.setDrawColor(...palette.border);
        doc.setLineWidth(0.25);
        doc.line(marginX, lineY, pageWidth - marginX, lineY);

        const pageLabel = `Page ${i} / ${pageCount}`;
        doc.setFont(font, 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...palette.inkMuted);
        doc.text(pageLabel, pageWidth - marginX, pageHeight - 8, { align: 'right' });

        const pageNumW = doc.getTextWidth(pageLabel) + 8;
        doc.setFont(font, 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(...palette.inkSoft);
        const footerLine = (doc.splitTextToSize(footerLeft, pageWidth - marginX * 2 - pageNumW) as string[])[0] || '';
        doc.text(footerLine, marginX, pageHeight - 8);
      }
    }
  }
}

// ============================================================================
// AUTOTABLE PILL BADGE RENDERER (ZERO DOUBLE-TEXT, CRISP ROUNDED PILLS)
// ============================================================================
export type CellPillResolver = (data: CellHookData) => { label: string; tone: SemanticTone } | null;

/**
 * Attaches clean rounded status pill rendering inside specific autoTable columns.
 */
export function buildPillTableHooks(
  font: PdfFontFamily,
  resolvePill: CellPillResolver
): Pick<UserOptions, 'willDrawCell' | 'didDrawCell'> {
  const hiddenTextMap = new WeakMap<object, { text: string[]; label: string; tone: SemanticTone }>();

  return {
    willDrawCell: (data) => {
      if (data.section !== 'body') return;
      const pill = resolvePill(data);
      if (!pill) return;
      hiddenTextMap.set(data.cell, {
        text: [...data.cell.text],
        label: sanitizePdfText(pill.label),
        tone: pill.tone
      });
      data.cell.text = [];
    },
    didDrawCell: (data) => {
      if (data.section !== 'body') return;
      const entry = hiddenTextMap.get(data.cell);
      if (!entry) return;
      data.cell.text = entry.text;

      const tp = TONE_PALETTES[entry.tone];
      const { doc } = data;
      const cellX = data.cell.x;
      const cellY = data.cell.y;
      const cellW = data.cell.width;
      const cellH = data.cell.height;

      const label = entry.label.toUpperCase();
      doc.setFont(font, 'bold');
      let pillFontSize = 6.5;
      doc.setFontSize(pillFontSize);
      const maxPillW = Math.max(8, cellW - 3);
      while (pillFontSize > 5.0 && doc.getTextWidth(label) + 4.4 > maxPillW) {
        pillFontSize -= 0.4;
        doc.setFontSize(pillFontSize);
      }

      const textW = doc.getTextWidth(label);
      const pillW = Math.min(maxPillW, Math.max(10, textW + 4.8));
      const pillH = Math.min(cellH - 2, 4.8);
      const pillX = cellX + (cellW - pillW) / 2;
      const pillY = cellY + (cellH - pillH) / 2;

      doc.setFillColor(...tp.bg);
      doc.setDrawColor(...tp.border);
      doc.setLineWidth(0.25);
      doc.roundedRect(pillX, pillY, pillW, pillH, 1.6, 1.6, 'FD');

      doc.setTextColor(...tp.text);
      doc.text(label, pillX + pillW / 2, pillY + pillH / 2 + pillFontSize * 0.13, { align: 'center' });
    }
  };
}
