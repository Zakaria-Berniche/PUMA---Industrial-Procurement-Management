import type jsPDF from 'jspdf';

/**
 * Opens a generated jsPDF document inside a new browser tab (default)
 * so the user previews/prints/downloads at will instead of forcing a direct download.
 * Falls back cleanly to a direct download only if explicitly configured via `openMode: 'download'`.
 */
export function presentPdf(
  doc: jsPDF,
  filename: string,
  openMode: 'new_tab' | 'download' = 'new_tab'
): void {
  const cleanTitle = filename.replace(/\.pdf$/i, '');
  doc.setProperties({ title: cleanTitle });

  if (openMode === 'download') {
    doc.save(filename);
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
  window.setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 10 * 60 * 1000);
}
