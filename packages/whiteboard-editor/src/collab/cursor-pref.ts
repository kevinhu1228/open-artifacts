/**
 * Showing or hiding other people's cursors (a preference of this viewer):
 * hidden, only the person followed still shows, and a cursor chat line
 * shows without its cursor.
 */

import { usePreferences } from '../state/preferences.ts';
import { announce } from './announce.ts';

export const CURSOR_WORDS = {
  show: 'Show others’ cursors',
  shown: 'Others’ cursors shown',
  hidden: 'Others’ cursors hidden',
} as const;

/** Shows or hides others' cursors, saying which. */
export function toggleOthersCursors(): void {
  const on = !usePreferences.getState().othersCursors;
  usePreferences.getState().setOthersCursors(on);
  announce(on ? CURSOR_WORDS.shown : CURSOR_WORDS.hidden);
}
