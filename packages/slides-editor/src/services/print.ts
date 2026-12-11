/**
 * Printing the deck: every slide that is not skipped, at full size, one to a
 * page, through the browser's print dialog. Only the slides print; the editor
 * around them does not.
 */

import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { SLIDE_HEIGHT, SLIDE_WIDTH, type Slide } from '@openartifactsai/slides-core';
import { deckOrder, useDeck } from '../state/deck.ts';
import { PrintDeck } from '../components/PrintDeck.tsx';

export const PRINT_LOADING = 'This is still loading. You can print when it’s done.';
export const PRINT_NOTHING = 'This can’t be printed as it is. You may be able to export a PDF instead.';

const ROOT_ID = 'open-artifacts-print';
/** How long printing waits for pictures to load. */
const PICTURES_WAIT_MS = 5000;

const PRINT_CSS =
  `#${ROOT_ID}{position:fixed;left:-100000px;top:0;pointer-events:none}` +
  `@media print{@page{size:${SLIDE_WIDTH}px ${SLIDE_HEIGHT}px;margin:0}` +
  `html,body{margin:0!important;padding:0!important;background:#fff!important;overflow:visible!important;height:auto!important}` +
  `body>:not(#${ROOT_ID}){display:none!important}` +
  `#${ROOT_ID}{position:static!important;left:auto!important}` +
  `#${ROOT_ID}>[data-print-slide]{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`;

/** Why the deck can't be printed now, or null when it can. */
export function printRefusal(): string | null {
  const deck = useDeck.getState();
  if (deck.status !== 'ready') return PRINT_LOADING;
  return printableSlides().length === 0 ? PRINT_NOTHING : null;
}

/** The slides that print, in order. */
function printableSlides(): { id: string; slide: Slide }[] {
  const deck = useDeck.getState();
  return deckOrder(deck).flatMap((id) => {
    const entry = deck.slides[id];
    return entry && !entry.held && !entry.slide.hidden ? [{ id, slide: entry.slide }] : [];
  });
}

const frames = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

/** Waits until the pictures in `root` have loaded (or failed), for at most a few seconds. */
async function picturesLoaded(root: HTMLElement): Promise<void> {
  const pending = [...root.querySelectorAll('img')].filter((img) => !img.complete);
  const loaded = Promise.all(pending.map((img) => new Promise<void>((done) => {
    img.addEventListener('load', () => done(), { once: true });
    img.addEventListener('error', () => done(), { once: true });
  })));
  await Promise.race([loaded, new Promise((done) => setTimeout(done, PICTURES_WAIT_MS))]);
}

let printing = false;

/** Opens the print dialog with the deck's slides. Returns the reason when it can't. */
export async function printDeck(): Promise<string | null> {
  const refusal = printRefusal();
  if (refusal !== null || printing) return refusal;
  printing = true;
  const style = document.createElement('style');
  style.textContent = PRINT_CSS;
  const host = document.createElement('div');
  host.id = ROOT_ID;
  host.setAttribute('aria-hidden', 'true');
  document.head.append(style);
  document.body.append(host);
  const root = createRoot(host);
  const done = (): void => {
    root.unmount();
    host.remove();
    style.remove();
    printing = false;
  };
  try {
    root.render(createElement(PrintDeck, { slides: printableSlides() }));
    await frames();
    await document.fonts.ready;
    await picturesLoaded(host);
    await frames();
    window.addEventListener('afterprint', done, { once: true });
    window.print();
    // Some browsers return from print() before afterprint; the page is printed by then.
    setTimeout(() => {
      if (printing) {
        window.removeEventListener('afterprint', done);
        done();
      }
    }, 1000);
    return null;
  } catch (error) {
    done();
    throw error;
  }
}
