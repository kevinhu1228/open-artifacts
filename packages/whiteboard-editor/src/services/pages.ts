/**
 * Pages of the board: opening one, and adding, renaming, moving and
 * deleting pages. Each change of the page list is one undo step; deleting a
 * page also deletes what is on it, and undoing brings both back.
 */

import {
  FIRST_PAGE_ID,
  MAX_PAGES,
  applyBoardDiff,
  boardPages,
  cleanPageName,
  createPageId,
  diffBoardContents,
  isElementLocked,
  pageContent,
  withChangedPages,
  withPageContent,
  type BoardContent,
  type BoardPage,
  type HistoryStep,
  type ListedPage,
  type PageId,
} from '@openartifactsai/whiteboard-core';
import type { Camera } from '../lib/camera.ts';
import { changeWholeBoard, setOpenPage, useBoard } from '../state/board.ts';
import { useCamera } from '../state/camera.ts';
import { canEditBoard } from './actions.ts';
import { announce, refuse } from './announce.ts';
import { fitOpenPage } from './navigation.ts';

/** What the page list and its menus say. */
export const PAGE_MESSAGES = {
  list: 'Pages',
  tipEdit: 'Pages: switch, add, rename, or delete a page',
  tipView: 'Pages: switch pages',
  add: 'New page',
  rename: 'Rename',
  name: 'Page name',
  move: 'Move',
  moveUp: 'Move up',
  moveDown: 'Move down',
  movedUp: 'Page moved up',
  movedDown: 'Page moved down',
  remove: 'Delete',
  last: 'A board needs at least one page.',
  locked: 'Unlock the locked items on this page first.',
  full: `This board is at its page limit (${MAX_PAGES}).`,
  filled: 'The page stays, because someone has added to it.',
  confirmRemove: 'Delete page',
  button: (page: string, count: number): string => (count === 1 ? `${page}, pages` : `${page}, ${count.toLocaleString('en-US')} pages`),
  actions: (name: string): string => `Page “${name}” actions`,
  shown: (name: string): string => `Page “${name}”`,
  deleted: (name: string): string => `Page “${name}” deleted`,
  removeTitle: (name: string): string => `Delete page “${name}”?`,
  removeMessage: (items: number, keys: string): string =>
    items === 1
      ? `Its one item will be deleted too. Undo (${keys}) brings it back until the board reloads.`
      : `Its ${items.toLocaleString('en-US')} items will be deleted too. Undo (${keys}) brings them back until the board reloads.`,
  stepIsOn: (direction: 'undo' | 'redo', page: string): string =>
    direction === 'undo' ? `The change to undo is on “${page}”. Undo again to take it back.` : `The change to redo is on “${page}”. Redo again to apply it.`,
} as const;

/** Why a page cannot be deleted now. */
export type PageStays = 'last' | 'locked';

/** Where page steps are recorded (wired by the sync service). */
export interface PageHistory {
  seed(step: HistoryStep): void;
  /** Replaces what the running step announces (`null`: nothing). */
  stepSays(words: string | null): void;
}

let pageHistory: PageHistory | null = null;

/** Connects page steps to the board's history (`null` to disconnect). */
export function setPageHistory(next: PageHistory | null): void {
  pageHistory = next;
}

/** The pages as listed, in tree order. */
export function listedPages(content: BoardContent = useBoard.getState().whole.content): ListedPage[] {
  return boardPages(content);
}

function listedPage(id: PageId, content: BoardContent = useBoard.getState().whole.content): ListedPage | undefined {
  return listedPages(content).find((page) => page.id === id);
}

/** Pages that show in the list without a stored entry (the first page, pages only elements name). */
function unstoredPages(content: BoardContent): BoardPage[] {
  return listedPages(content)
    .filter((page) => !(content.pages ?? []).some((stored) => stored.id === page.id))
    .map(({ under: _under, depth: _depth, ...page }) => page);
}

/** Writes changed page entries (and any page shown but not stored yet). */
function writePages(changed: (content: BoardContent) => readonly BoardPage[]): void {
  changeWholeBoard(
    (whole) => {
      const updates = changed(whole.content);
      if (updates.length === 0) return whole;
      const ids = new Set(updates.map((page) => page.id));
      const pages = withChangedPages(whole.content.pages, [...unstoredPages(whole.content).filter((page) => !ids.has(page.id)), ...updates]);
      return { ...whole, content: { ...whole.content, pages } };
    },
    { history: false },
  );
}

/** One page's content, read and written as the page sees it. */
function pageDocument(page: PageId): { content(): BoardContent; setContent(view: BoardContent): void } {
  return {
    content: () => pageContent(useBoard.getState().whole.content, page),
    setContent(view) {
      changeWholeBoard((whole) => ({ ...whole, content: withPageContent(whole.content, page, pageContent(whole.content, page), view) }), { history: false });
    },
  };
}

/** How many items are on a page. */
export function pageItemCount(page: PageId, content: BoardContent = useBoard.getState().whole.content): number {
  return pageContent(content, page).elements.length;
}

/** Why a page has to stay, if it does. */
export function pageStays(page: PageId, content: BoardContent = useBoard.getState().whole.content): PageStays | undefined {
  if (listedPages(content).length < 2) return 'last';
  return pageContent(content, page).elements.some(isElementLocked) ? 'locked' : undefined;
}

/** Where the view was on each page left this session. */
const cameras = new Map<PageId, Camera>();

/**
 * Opens a page here: the view goes back to where it was on that page, or
 * fits what is on it the first time. Returns whether another page opened.
 */
export function switchPage(page: PageId): boolean {
  const before = useBoard.getState().page;
  const camera = useCamera.getState().camera;
  setOpenPage(page);
  const open = useBoard.getState().page;
  if (open === before) return false;
  cameras.set(before, camera);
  const saved = cameras.get(open);
  if (saved !== undefined) useCamera.getState().setCamera(saved);
  else fitOpenPage();
  return true;
}

/** Opens a page here and says which. */
export function openPage(page: PageId): void {
  if (!switchPage(page)) return;
  const listed = listedPage(useBoard.getState().page);
  if (listed) announce(PAGE_MESSAGES.shown(listed.name));
}

function atPageLimit(content: BoardContent): boolean {
  return listedPages(content).length >= MAX_PAGES;
}

/** The next free "Page N" name. */
function nextPageName(pages: readonly ListedPage[]): string {
  let n = pages.length + 1;
  while (pages.some((page) => page.name === `Page ${n}`)) n += 1;
  return `Page ${n}`;
}

/** Adds a page after the others and opens it; returns its id. */
export function addPage(): PageId | undefined {
  if (!canEditBoard()) return undefined;
  const content = useBoard.getState().whole.content;
  if (atPageLimit(content)) {
    refuse(PAGE_MESSAGES.full);
    return undefined;
  }
  const listed = listedPages(content);
  const page: BoardPage = {
    id: createPageId([...listed.map((each) => each.id), ...(content.pages ?? []).map((each) => each.id)]),
    name: nextPageName(listed),
    at: Math.max(...listed.map((each) => each.at), ...(content.pages ?? []).map((each) => each.at)) + 1,
  };
  writePages(() => [page]);
  openPage(page.id);
  pageHistory?.seed({
    label: 'add page',
    do() {
      writePages((now) => {
        const { gone: _gone, ...entry } = (now.pages ?? []).find((each) => each.id === page.id) ?? page;
        return [entry];
      });
      openPage(page.id);
    },
    undo() {
      const now = useBoard.getState().whole.content;
      const why = pageItemCount(page.id, now) > 0 ? 'filled' : pageStays(page.id, now);
      if (why === undefined) return markGone(page.id);
      pageHistory?.stepSays(null);
      refuse(PAGE_MESSAGES[why]);
    },
    canDo: () => {
      const now = useBoard.getState().whole.content;
      return listedPage(page.id, now) !== undefined || !atPageLimit(now) || refuse(PAGE_MESSAGES.full);
    },
  });
  return page.id;
}

function markGone(page: PageId): void {
  writePages((content) => {
    const shown = listedPage(page, content);
    const stored = (content.pages ?? []).find((each) => each.id === page);
    const entry = stored ?? (shown ? { id: shown.id, name: shown.name, at: shown.at, ...(shown.parent !== undefined ? { parent: shown.parent } : {}) } : undefined);
    return entry === undefined ? [] : [{ ...entry, gone: true }];
  });
}

/** Renames a page; `false` when the name is empty or the same. */
export function renamePage(page: PageId, name: string): boolean {
  if (!canEditBoard()) return false;
  const listed = listedPage(page);
  const clean = cleanPageName(name);
  if (listed === undefined || clean === '' || clean === listed.name) return false;
  const named = (value: string) => () =>
    writePages((content) => {
      const shown = listedPage(page, content);
      if (shown === undefined) return [];
      const { under: _under, depth: _depth, ...entry } = shown;
      return [{ ...entry, name: value }];
    });
  named(clean)();
  pageHistory?.seed({ label: 'rename page', do: named(clean), undo: named(listed.name) });
  return true;
}

/** The siblings of a page, in list order. */
function siblingsOf(page: ListedPage, pages: readonly ListedPage[]): ListedPage[] {
  return pages.filter((each) => each.under === page.under);
}

/** Which way a page can move among its siblings. */
export function pageMoves(page: PageId, pages: readonly ListedPage[] = listedPages()): { up: boolean; down: boolean } {
  const listed = pages.find((each) => each.id === page);
  if (listed === undefined) return { up: false, down: false };
  const siblings = siblingsOf(listed, pages);
  const index = siblings.indexOf(listed);
  return { up: index > 0, down: index >= 0 && index < siblings.length - 1 };
}

/** The `at` of each sibling that must change for `page` to sit at `index` among them. */
function placeAmong(siblings: readonly ListedPage[], page: ListedPage, index: number): Array<{ id: PageId; at: number }> {
  const others = siblings.filter((each) => each.id !== page.id);
  const order = [...others.slice(0, index), page, ...others.slice(index)];
  const before = order[index - 1];
  const after = order[index + 1];
  const at = before === undefined ? (after?.at ?? 1) - 1 : after === undefined ? before.at + 1 : (before.at + after.at) / 2;
  if ((before === undefined || at > before.at) && (after === undefined || at < after.at)) return [{ id: page.id, at }];
  return order.map((each, position) => ({ id: each.id, at: position + 1 }));
}

/** Moves a page up or down among its siblings. */
export function movePage(page: PageId, direction: 'up' | 'down'): boolean {
  if (!canEditBoard()) return false;
  const pages = listedPages();
  const listed = pages.find((each) => each.id === page);
  if (listed === undefined || !pageMoves(page, pages)[direction]) return false;
  const siblings = siblingsOf(listed, pages);
  const index = siblings.indexOf(listed) + (direction === 'up' ? -1 : 1);
  const placed = placeAmong(siblings, listed, index);
  const before = placed.map(({ id }) => ({ id, at: pages.find((each) => each.id === id)!.at }));
  const place = (ats: ReadonlyArray<{ id: PageId; at: number }>) => () =>
    writePages((content) =>
      ats.flatMap(({ id, at }) => {
        const shown = listedPage(id, content);
        if (shown === undefined) return [];
        const { under: _under, depth: _depth, ...entry } = shown;
        return [{ ...entry, at }];
      }),
    );
  place(placed)();
  pageHistory?.seed({ label: 'move page', do: place(placed), undo: place(before) });
  announce(direction === 'up' ? PAGE_MESSAGES.movedUp : PAGE_MESSAGES.movedDown);
  return true;
}

/** Deletes a page and what is on it; the open page moves to a neighbour first. */
export function deletePage(page: PageId): boolean {
  if (!canEditBoard()) return false;
  const listed = listedPage(page);
  if (listed === undefined) return false;
  const why = pageStays(page);
  if (why !== undefined) return refuse(PAGE_MESSAGES[why]);
  if (useBoard.getState().page === page) {
    const pages = listedPages();
    const at = pages.findIndex((each) => each.id === page);
    const neighbour = pages[at - 1] ?? pages[at + 1];
    if (neighbour !== undefined) switchPage(neighbour.id);
  }
  const doc = pageDocument(page);
  const diff = diffBoardContents(doc.content(), { elements: [] });
  const remove = (): void => {
    if (diff !== null) doc.setContent(applyBoardDiff(doc.content(), diff, 'forward'));
    markGone(page);
  };
  remove();
  pageHistory?.seed({
    label: 'delete page',
    do: remove,
    undo() {
      writePages((content) => {
        const stored = (content.pages ?? []).find((each) => each.id === page);
        const { under: _under, depth: _depth, ...entry } = listed;
        return [stored !== undefined ? { ...stored, gone: false } : entry];
      });
      if (diff !== null) doc.setContent(applyBoardDiff(doc.content(), diff, 'back'));
      openPage(page);
    },
    canUndo: () => {
      const now = useBoard.getState().whole.content;
      return listedPage(page, now) !== undefined || !atPageLimit(now) || refuse(PAGE_MESSAGES.full);
    },
    canDo: () => {
      const now = useBoard.getState().whole.content;
      const stays = listedPage(page, now) === undefined ? undefined : pageStays(page, now);
      return stays === undefined || refuse(PAGE_MESSAGES[stays]);
    },
  });
  announce(PAGE_MESSAGES.deleted(listed.name));
  return true;
}

/** True when a page other than the first is open, or the board has more than one page. */
export function boardHasPages(content: BoardContent, open: PageId): boolean {
  return open !== FIRST_PAGE_ID || listedPages(content).length > 1;
}
