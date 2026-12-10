/**
 * Links that open the board at an element or a page: a page opened at
 * `#element=<id>` shows that element once the board is shown (instead of
 * the remembered view or a fit of the whole board), one opened at
 * `#page-<id>` opens that page of the board, and a later change of the
 * fragment, or the Shell's `goto_element` / `goto_board_page` command (its
 * own address changed), goes there as a link on the board does (Back returns).
 *
 * An element that is not on the board shows the whole board and says so; so
 * does a page that was deleted.
 */

import { boardPageAnchorId, elementAnchorId, type ElementId, type PageId } from '@openartifactsai/whiteboard-core';
import type { ChromeCommand } from '@openartifactsai/runtime';
import { useBoard } from '../state/board.ts';
import { announce, notify } from './announce.ts';
import { PAGE_LINK_GONE_MESSAGE } from './link-card.ts';
import { fitBoard, goToElement, goToPage, MISSING_LINK_TARGET_MESSAGE } from './navigation.ts';
import { onShellCommand } from './shell.ts';

/** The element the page was opened at (`#element=<id>`), if any. */
export function openedAtElement(): ElementId | undefined {
  return typeof location === 'undefined' ? undefined : elementAnchorId(location.hash);
}

/** The page of the board the page was opened at (`#page-<id>`), if any. */
export function openedAtPage(): PageId | undefined {
  return typeof location === 'undefined' ? undefined : boardPageAnchorId(location.hash);
}

/** Says the element a link points at is not on the board (or the page it opens was deleted). */
function sayMissing(message = MISSING_LINK_TARGET_MESSAGE): void {
  announce(message);
  notify(message);
}

/** Starts following links to elements (see the module comment); returns a function that stops. */
export function startElementDeepLinks(): () => void {
  /** An element or a page to show once the board is shown, and whether it is the first view (no glide, nothing to go back to). */
  let pending: { id: ElementId; page?: false; first: boolean } | { id: PageId; page: true; first: boolean } | undefined;
  const opened = openedAtElement();
  const openedPage = openedAtPage();
  if (opened !== undefined) pending = { id: opened, first: true };
  else if (openedPage !== undefined) pending = { id: openedPage, page: true, first: true };

  const show = (): void => {
    if (pending === undefined || !useBoard.getState().revealed) return;
    const { id, first } = pending;
    const page = pending.page === true;
    pending = undefined;
    if (page) {
      if (goToPage(id, first ? { back: false } : {})) return;
      sayMissing(PAGE_LINK_GONE_MESSAGE);
      return;
    }
    if (goToElement(id, first ? { glide: false, back: false } : {})) return;
    if (first) fitBoard();
    sayMissing();
  };
  const go = (id: ElementId): void => {
    pending = { id, first: pending?.first ?? false };
    show();
  };
  const goPage = (id: PageId): void => {
    pending = { id, page: true, first: pending?.first ?? false };
    show();
  };

  const stopBoard = useBoard.subscribe((state, previous) => {
    if (state.revealed !== previous.revealed) show();
  });
  const onHashChange = (): void => {
    const id = openedAtElement();
    if (id !== undefined) return go(id);
    const page = openedAtPage();
    if (page !== undefined) goPage(page);
  };
  window.addEventListener('hashchange', onHashChange);
  const stopShell = onShellCommand((command: ChromeCommand) => {
    if (command.cmd === 'goto_element' && elementAnchorId(`#element=${command.id}`) !== undefined) go(command.id);
    if (command.cmd === 'goto_board_page' && boardPageAnchorId(`#page-${command.page}`) !== undefined) goPage(command.page);
  });
  show();
  return () => {
    stopBoard();
    stopShell();
    window.removeEventListener('hashchange', onHashChange);
  };
}
