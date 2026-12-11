/**
 * Words of the pen's and arrow's tray.
 */

import { DEFAULT_INK_LABEL } from './color-rows.ts';

/**
 * Said when a color is taken off the board's colors: which one, and the
 * tool in hand that went back to the plain ink with it (`back`), if any.
 */
export function removedInkMessage(hex: string, back: 'pen' | 'arrow' | undefined): string {
  const removed = `Removed ${hex.toUpperCase()} from the board\u2019s colors.`;
  return back === undefined ? removed : `${removed} The ${back} is back to ${DEFAULT_INK_LABEL}.`;
}
