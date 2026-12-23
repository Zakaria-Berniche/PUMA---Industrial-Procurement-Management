import type jsPDF from 'jspdf';

/**
 * Sanitizes a PDF filename to prevent invalid filesystem characters across Windows/macOS/Linux.
 */
export function sanitizePdfFilename(filename: string): string {
  const trimmed = (filename || 'PUMA_RAPPORT.pdf').trim();
  const stem = trimmed.replace(/\.pdf$/i, '');
  const cleanStem = stem
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '');
  return `${cleanStem || 'PUMA_RAPPORT'}.pdf`;
}

/**
 * Opens a generated jsPDF document inside a new browser tab (default)
 * so the user previews/prints/downloads at will instead of forcing a direct download.
 * Falls back cleanly to a direct download only if explicitly configured via `openMode: 'download'`
 * or when browser DOM APIs are unavailable.
 */
export function presentPdf(
  doc: jsPDF,
  filename: string,
  openMode: 'new_tab' | 'download' = 'new_tab'
): void {
  const safeFilename = sanitizePdfFilename(filename);
  const cleanTitle = safeFilename.replace(/\.pdf$/i, '');
  doc.setProperties({ title: cleanTitle });

  if (openMode === 'download' || typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    doc.save(safeFilename);
    return;
  }

  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);

  // Use an anchor with target="_blank" to open Chrome/Edge/Firefox's native PDF viewer in a new tab
  const link = document.createElement('a');
  link.href = blobUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();

  // Keep blob URL alive long enough for the user to inspect or print the opened tab
  if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
    window.setTimeout(() => {
      URL.revokeObjectURL(blobUrl);
    }, 10 * 60 * 1000);
  }
}
