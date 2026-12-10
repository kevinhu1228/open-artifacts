/**
 * Tidy up and Move to a page for the selected artboards and notes (the canvas
 * menu's Move submenu). Each is one undo step.
 */

import { MAX_PAGES, freshId, pageOf, unlockedObjects, type Canvas, type CanvasNote, type CanvasPage } from '@openartifactsai/design-core';
import { useDocument } from '../state/document.ts';
import { useView } from '../state/view.ts';
import { applyArrangement, canTidy, moveToPage, tidyBoards } from '../lib/board-arrange.ts';
import { noteRect } from '../lib/scene.ts';
import { measuredNoteSize } from './engine.ts';
import { toast } from '@openartifactsai/ui';
import { announce } from './announce.ts';
import { zoomToFit } from './viewport.ts';

export const TIDY_BLOCKED = 'Another artboard is in the way. Select it too, or unlock it.';
export const TOO_MANY_PAGES = `This canvas is at its page limit (${MAX_PAGES}).`;

/** A note's box as drawn, measured when it has been. */
const drawnNote = (note: CanvasNote, id: string) => noteRect(note, measuredNoteSize(id));

function selectedObjects(): { boards: string[]; notes: string[] } {
  const selection = useView.getState().selection;
  return selection.kind === 'objects' ? { boards: selection.boards, notes: selection.notes } : { boards: [], notes: [] };
}

/** Whether the selection has artboards to tidy up (two or more, framed and unlocked, on one page). */
export function tidyApplies(): boolean {
  return canTidy(useDocument.getState().canvas, selectedObjects().boards);
}

/** Why Tidy up can't run now, or `null`. */
export function tidyRefusal(): string | null {
  const { canvas } = useDocument.getState();
  return tidyBoards(canvas, selectedObjects().boards, drawnNote) === 'blocked' ? TIDY_BLOCKED : null;
}

export function tidySelection(): void {
  const doc = useDocument.getState();
  if (doc.readOnly) return;
  const arrangement = tidyBoards(doc.canvas, selectedObjects().boards, drawnNote);
  if (arrangement === 'blocked') return;
  if (arrangement === null) {
    announce('The artboards are already tidy');
    return;
  }
  doc.updateCanvas((canvas) => applyArrangement(canvas, arrangement), 'Tidy up');
  announce('Artboards tidied up');
}

/** The pages of a canvas, with the implicit first one when it has none. */
const pagesOf = (canvas: Canvas): CanvasPage[] => (canvas.pages.length ? canvas.pages : [{ id: 'p1', name: 'Page 1' }]);

/** The pages the selection can move to: every page but the current one. */
export function otherPages(): CanvasPage[] {
  const { canvas } = useDocument.getState();
  const here = useView.getState().page ?? pageOf(canvas, {}) ?? pagesOf(canvas)[0]!.id;
  return pagesOf(canvas).filter((page) => page.id !== here);
}

/** Whether the Move submenu offers pages: some unlocked artboard or note is selected. */
export function canMoveToPage(): boolean {
  const { canvas } = useDocument.getState();
  const { boards, notes } = selectedObjects();
  const free = unlockedObjects(canvas, boards, notes);
  return free.boards.length + free.notes.length > 0;
}

/** Why the selection can't go to a new page, or `null`. */
export function newPageRefusal(): string | null {
  return pagesOf(useDocument.getState().canvas).length >= MAX_PAGES ? TOO_MANY_PAGES : null;
}

/** Moves the unlocked selected artboards and notes to page `pageId`, or to a new page; then shows that page. */
export function moveSelectionToPage(pageId: string | null): void {
  const doc = useDocument.getState();
  if (doc.readOnly) return;
  const { boards, notes } = unlockedObjects(doc.canvas, selectedObjects().boards, selectedObjects().notes);
  if (!boards.length && !notes.length) return;
  const pages = pagesOf(doc.canvas);
  let target = pageId === null ? null : (pages.find((page) => page.id === pageId) ?? null);
  if (pageId !== null && !target) return;
  if (!target) {
    if (newPageRefusal()) return;
    const names = new Set(pages.map((page) => page.name));
    let n = 1;
    while (names.has(`Page ${n}`)) n++;
    target = { id: freshId('p', pages.map((page) => page.id)), name: `Page ${n}` };
  }
  const page = target;
  doc.updateCanvas((canvas) => {
    const withPage = pagesOf(canvas).some((known) => known.id === page.id) ? { ...canvas, pages: pagesOf(canvas) } : { ...canvas, pages: [...pagesOf(canvas), page] };
    return moveToPage(withPage, boards, notes, page.id, drawnNote);
  }, 'Move to page');
  const view = useView.getState();
  view.setPage(page.id);
  view.select({ kind: 'objects', boards, notes });
  zoomToFit();
  const count = boards.length + notes.length;
  toast.add({ title: `Moved ${count} ${count === 1 ? 'item' : 'items'} to “${page.name}”.` });
}
