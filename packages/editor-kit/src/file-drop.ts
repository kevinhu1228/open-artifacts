/**
 * A file or link dropped where nothing takes it (a read-only canvas, panels,
 * toolbars) would make the browser open it in place of the editor. This guard
 * swallows drags that come from outside the page: a handler that takes the drop
 * has already prevented its default, an enabled file input keeps a file, and an
 * editable field keeps dropped text. Drags that start inside the page are left
 * to the page.
 */

/** Minimal shape of a drag event target, so the guard runs without a DOM. */
export interface FileDropTarget {
  readonly tagName?: string;
  readonly type?: string;
  readonly disabled?: boolean;
  readonly isContentEditable?: boolean;
  matches?(selector: string): boolean;
}

/** The parts of a drag event the guard reads. */
export interface FileDragEvent {
  readonly type: string;
  readonly defaultPrevented: boolean;
  readonly target?: EventTarget | FileDropTarget | null;
  readonly dataTransfer: { types: ArrayLike<string> | Iterable<string>; dropEffect: string } | null;
  composedPath?(): readonly unknown[];
  preventDefault(): void;
}

/** The parts of a window the guard listens on. */
export interface FileDropWindow {
  addEventListener(type: FileDragType, listener: (event: FileDragEvent) => void, capture?: boolean): void;
  removeEventListener(type: FileDragType, listener: (event: FileDragEvent) => void, capture?: boolean): void;
  /** Takes the focus for the page after it took a file drop while another window had it. */
  focus?(): void;
  readonly document?: { hasFocus(): boolean };
}

type FileDragType = 'dragover' | 'drop' | 'dragstart' | 'dragend';

/** True when the drag carries files from outside the page. */
export function carriesFiles(event: FileDragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

function isEnabledFileInput(node: unknown): boolean {
  if (typeof node !== 'object' || node === null) return false;
  const target = node as FileDropTarget;
  return typeof target.tagName === 'string' && target.tagName.toLowerCase() === 'input' && target.type === 'file' && target.disabled !== true;
}

function isEditableField(node: unknown): boolean {
  if (typeof node !== 'object' || node === null) return false;
  const target = node as FileDropTarget;
  return target.isContentEditable === true || target.matches?.('input:read-write, textarea:read-write') === true;
}

const landedOn = (event: FileDragEvent): unknown => event.composedPath?.()[0] ?? event.target ?? null;

/** Where the drop may land as the browser would have it: a file on a file input, other drags on an editable field. */
function dropKept(event: FileDragEvent): boolean {
  return carriesFiles(event) ? isEnabledFileInput(landedOn(event)) : isEditableField(landedOn(event));
}

/** Installs the guard; returns a function that removes it. */
export function guardFileDrops(win: FileDropWindow): () => void {
  let fromPage = false;
  let lastOver: FileDragEvent | null = null;
  const guard = (event: FileDragEvent): void => {
    if (fromPage || event.defaultPrevented || event.dataTransfer === null || dropKept(event)) return;
    event.preventDefault();
    if (event.type === 'dragover') event.dataTransfer.dropEffect = 'none';
  };
  const started = (): void => void (fromPage = true);
  const ended = (): void => void (fromPage = false);
  const noteOver = (event: FileDragEvent): void => void (lastOver = event);
  // Seen before the drop's own handlers: whether the last dragover was taken, so the page gets the focus to act on it.
  const dropped = (event: FileDragEvent): void => {
    const taken = lastOver !== null && lastOver.defaultPrevented && lastOver.dataTransfer?.dropEffect !== 'none';
    lastOver = null;
    if (taken && !fromPage && carriesFiles(event) && win.document?.hasFocus() === false) win.focus?.();
  };
  const settled = (): void => void (fromPage = false);
  win.addEventListener('dragstart', started, true);
  win.addEventListener('dragend', ended, true);
  win.addEventListener('dragover', noteOver);
  win.addEventListener('dragover', guard);
  win.addEventListener('drop', dropped, true);
  win.addEventListener('drop', guard);
  win.addEventListener('drop', settled);
  return () => {
    win.removeEventListener('dragstart', started, true);
    win.removeEventListener('dragend', ended, true);
    win.removeEventListener('dragover', noteOver);
    win.removeEventListener('dragover', guard);
    win.removeEventListener('drop', dropped, true);
    win.removeEventListener('drop', guard);
    win.removeEventListener('drop', settled);
  };
}
