/** What the cursor chat line says while it asks the agent, and how many requests it has sent. */

import { boardPointTarget, expandSelectionToGroups, type BoardElement, type ElementId, type ElementMeasures } from '@openartifactsai/whiteboard-core';
import type { Point } from './camera.ts';
import { hintKeyNames } from './item-hints.ts';

/** The items a request typed at the line is about: the selection, else the item at the line with its group. */
export function cursorAskItems(elements: readonly BoardElement[], selection: readonly ElementId[], at: Point, measures?: ElementMeasures): ElementId[] {
  if (selection.length > 0) return [...selection];
  const [hit] = boardPointTarget(at.x, at.y, elements, measures).selected;
  return hit === undefined ? [] : [...expandSelectionToGroups(elements, new Set([hit]))];
}

/** The line's placeholder while asking, by how many items the request is about. */
export function cursorAskPlaceholder(count: number): string {
  return count > 1 ? 'Ask about these' : count > 0 ? 'Ask about this' : 'Point at something and ask';
}

/** Said under the line while asking: what Return does. */
export function cursorAskSendHint(enter: string = hintKeyNames().enter): string {
  return `${enter} sends this to the agent as a comment.`;
}

const ASKS_SENT_KEY = 'open-artifacts-whiteboard-line-asks';

/** How many requests sent from the line show {@link cursorAskSendHint} under it. */
export const ASK_HINT_SHOWINGS = 2;

/** How many requests this browser has sent from the line, counted up to {@link ASK_HINT_SHOWINGS}. */
export function cursorAsksSent(): number {
  try {
    const stored = Math.floor(Number(localStorage.getItem(ASKS_SENT_KEY)));
    return Number.isFinite(stored) ? Math.min(Math.max(stored, 0), ASK_HINT_SHOWINGS) : 0;
  } catch {
    return 0;
  }
}

/** Counts a request sent from the line, up to {@link ASK_HINT_SHOWINGS}. */
export function countCursorAsk(): void {
  const sent = cursorAsksSent();
  if (sent >= ASK_HINT_SHOWINGS) return;
  try {
    localStorage.setItem(ASKS_SENT_KEY, String(sent + 1));
  } catch {
    /* storage may be unavailable */
  }
}
