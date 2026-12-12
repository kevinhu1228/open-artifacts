/**
 * Whether the board's comment pins show outside comment mode. The Shell's
 * Show / Hide comment pins changes it (`comment_pins`), and this browser
 * remembers it for the board. In comment mode every pin shows.
 */

import { create } from 'zustand';
import { boardScope } from '../services/storage-scope.ts';

/** Where the choice is kept, before the board's scope. */
const STORAGE_PREFIX = 'wb-pins-hidden:';

interface PinsChoiceState {
  hidden: boolean;
}

/** The pins choice for this board. */
export const usePinsChoice = create<PinsChoiceState>()(() => ({ hidden: false }));

function storageKey(): string {
  return STORAGE_PREFIX + boardScope();
}

/** Reads the choice this browser keeps for the board. */
export function loadPinsChoice(): void {
  let hidden = false;
  try {
    hidden = globalThis.localStorage?.getItem(storageKey()) === '1';
  } catch {
    /* Storage can be disabled. */
  }
  usePinsChoice.setState({ hidden });
}

/** The choice as the Shell is told it. */
export function pinsChoiceWord(): 'shown' | 'hidden' {
  return usePinsChoice.getState().hidden ? 'hidden' : 'shown';
}

/** Hides or shows the pins outside comment mode, and remembers it. */
export function setPinsHidden(hidden: boolean): void {
  try {
    if (hidden) globalThis.localStorage?.setItem(storageKey(), '1');
    else globalThis.localStorage?.removeItem(storageKey());
  } catch {
    /* Storage can be disabled: the choice still holds until the page reloads. */
  }
  usePinsChoice.setState({ hidden });
}
