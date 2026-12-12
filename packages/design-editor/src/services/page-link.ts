/**
 * Pages in the address bar for the Design editor: the store-free mechanics
 * are @openartifactsai/editor-kit's page-link.ts (`syncPageHistory`, `pageLink`); this wires them to
 * the view and document stores. Readable links (`#artboard-<name>` and the
 * like, lib/place-link.ts) are opened here and then shown as `#page=`.
 */

import { pageOf } from '@openartifactsai/design-core';
import { useDocument } from '../state/document.ts';
import { useView } from '../state/view.ts';
import { hashForPage, pageFromHash, syncPageHistory, writeClipboardText } from '@openartifactsai/editor-kit';
import { toast } from '@openartifactsai/ui';
import { namesMissingArtboard, placeFromHash } from '../lib/place-link.ts';
import { pendingFit, zoomToBoards } from './viewport.ts';
import { openScreen } from './prototype.ts';
import { maybeSession } from './session.ts';

const exists = (page: string): boolean => useDocument.getState().canvas.pages.some((p) => p.id === page);

/** The page named in the address when it exists on the canvas. */
export function pageInAddress(): string | null {
  const page = pageFromHash(location.hash);
  return page && exists(page) ? page : null;
}

/**
 * Opens the readable place link in the address, if there is one: its page,
 * and the artboard selected (or playing) and in view. Returns whether it did.
 * A link to an artboard that is not on the canvas says so.
 */
export function openPlaceInAddress(): boolean {
  const { canvas } = useDocument.getState();
  const place = placeFromHash(location.hash, canvas);
  if (!place) {
    if (namesMissingArtboard(location.hash, canvas)) toast.add({ title: 'Couldn’t find that artboard. It may have been deleted.' });
    return false;
  }
  const view = useView.getState();
  const page = place.kind === 'page' ? place.page : pageOf(canvas, canvas.boards[place.path]!);
  try {
    history.replaceState(history.state, '', `${location.pathname}${location.search}${hashForPage('', page)}`);
  } catch {
    // Sandboxed frames may refuse history changes.
  }
  if (place.kind === 'play') {
    const entry = canvas.boards[place.path]!;
    // An interactive artboard plays as a screen of Prototype view.
    if (entry.is_interactive === true && !entry.frameless) {
      openScreen(place.path);
      return true;
    }
  }
  if (view.mode === 'focused') view.focus(null);
  view.setPage(page);
  if (place.kind === 'page') return true;
  if (place.kind === 'play') view.play(place.path);
  else view.select({ kind: 'objects', boards: [place.path], notes: [] });
  if (pendingFit.current) pendingFit.boards = [place.path];
  else zoomToBoards([place.path]);
  return true;
}

let started = false;

/** Keeps the address in step with the page shown. Call after the launch page is set. */
export function startPageHistory(): void {
  if (started) return;
  started = true;
  syncPageHistory({
    current: () => useView.getState().page,
    show: (page) => useView.getState().setPage(page),
    exists,
    fallback: () => useDocument.getState().canvas.pages[0]?.id ?? null,
    subscribe: (listener) => useView.subscribe((state, prev) => state.page !== prev.page && listener(state.page)),
  });
  window.addEventListener('hashchange', () => {
    openPlaceInAddress();
  });
}

/** The page a link can point at: the one in view, when the canvas has pages. */
export function linkablePage(): string | null {
  const page = useView.getState().page;
  return page && exists(page) ? page : null;
}

export const PAGE_LINK_COPIED = 'Link copied.';
export const PAGE_LINK_FAILED = 'The link couldn’t be copied. Try again.';

/**
 * Copies a link to a page (the one in view unless named): in the Shell, the Shell copies the link it gives out for
 * this canvas (and says so); elsewhere, this page's address with the page's place link.
 */
export async function copyPageLink(named?: string): Promise<void> {
  const page = named !== undefined && exists(named) ? named : linkablePage();
  if (!page) return;
  const shell = maybeSession()?.shell ?? null;
  if (shell?.artifactId) {
    shell.copyBoardPageLink(page);
    return;
  }
  try {
    await writeClipboardText(`${location.origin}${location.pathname}${location.search}#page-${encodeURIComponent(page)}`, shell);
    toast.add({ title: PAGE_LINK_COPIED });
  } catch {
    toast.add({ title: PAGE_LINK_FAILED });
  }
}
