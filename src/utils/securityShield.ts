/**
 * Client-side inspection deterrence shield.
 *
 * NOTE: No web application can make browser Developer Tools 100% impossible
 * to open from outside the page (that is controlled by the browser itself).
 * This utility blocks common keyboard shortcuts and context-menu inspection
 * paths outside editable inputs while suppressing verbose console logs in
 * production builds.
 */

export interface KeyEventLike {
  key?: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

export function isInspectionShortcut(event: KeyEventLike): boolean {
  const key = (event.key || '').toLowerCase();
  const code = (event.code || '').toLowerCase();
  const ctrl = Boolean(event.ctrlKey);
  const meta = Boolean(event.metaKey);
  const shift = Boolean(event.shiftKey);
  const alt = Boolean(event.altKey);

  // F12
  if (key === 'f12' || code === 'f12') return true;

  // Ctrl+Shift+I / J / C / K (Windows/Linux DevTools)
  if (ctrl && shift && ['i', 'j', 'c', 'k'].includes(key)) return true;

  // Cmd+Option+I / J / C / U (macOS DevTools / View Source)
  if (meta && alt && ['i', 'j', 'c', 'u'].includes(key)) return true;

  // Ctrl/Cmd + U (View Source) or Ctrl/Cmd + S (Save Page)
  if ((ctrl || meta) && !alt && !shift && (key === 'u' || key === 's')) return true;

  return false;
}

export function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  if (el.isContentEditable) return true;
  const tag = (el.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function installInspectionShield(enabled: boolean): () => void {
  if (!enabled || typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const handleContextMenu = (e: MouseEvent) => {
    if (isEditableElement(e.target)) return;
    e.preventDefault();
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (isInspectionShortcut(e)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleDragStart = (e: DragEvent) => {
    if (isEditableElement(e.target)) return;
    e.preventDefault();
  };

  document.addEventListener('contextmenu', handleContextMenu, true);
  document.addEventListener('keydown', handleKeyDown, true);
  document.addEventListener('dragstart', handleDragStart, true);

  // Suppress noisy console logs in production builds
  const origLog = console.log;
  const origDebug = console.debug;
  const origInfo = console.info;
  const noop = () => {};
  console.log = noop;
  console.debug = noop;
  console.info = noop;

  return () => {
    document.removeEventListener('contextmenu', handleContextMenu, true);
    document.removeEventListener('keydown', handleKeyDown, true);
    document.removeEventListener('dragstart', handleDragStart, true);
    console.log = origLog;
    console.debug = origDebug;
    console.info = origInfo;
  };
}
