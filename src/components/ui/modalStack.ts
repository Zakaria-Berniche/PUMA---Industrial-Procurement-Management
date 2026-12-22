/**
 * Shared modal layer stack so nested dialogs (e.g. ConfirmDialog or HelpCenterModal
 * over an XL Modal) dismiss only the topmost layer on Escape and lock body scroll cleanly.
 */
const activeModalStack: symbol[] = [];

export function isTopModalLayer(id: symbol): boolean {
  return activeModalStack.length === 0 || activeModalStack[activeModalStack.length - 1] === id;
}

export function pushModalLayer(id: symbol): () => void {
  const wasEmpty = activeModalStack.length === 0;
  activeModalStack.push(id);
  if (wasEmpty && typeof document !== 'undefined') {
    document.body.style.overflow = 'hidden';
  }
  return () => {
    const idx = activeModalStack.lastIndexOf(id);
    if (idx !== -1) activeModalStack.splice(idx, 1);
    if (activeModalStack.length === 0 && typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
  };
}
