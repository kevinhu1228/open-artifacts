/**
 * The Size and rotation fields the item menu's Resize…, Rotate… and Resize
 * and rotate… open under the selection: their words, where they sit, and the
 * angle they show.
 */

import { normalizeTurnDegrees } from '@openartifactsai/whiteboard-core';

/** The words of the size fields. */
export const SIZE_FIELD_WORDS = {
  size: 'Size',
  sizeAndAngle: 'Size and rotation',
  width: 'Width',
  height: 'Height',
  angle: 'Rotation',
  angleSaid: 'Rotation, in degrees clockwise',
  angleBy: 'Rotate by',
  angleBySaid: 'Rotate by, in degrees clockwise',
  whichColumn: 'Which column',
  columnWidth: 'Column width',
} as const;

/** Said when Escape puts back what was typed in a field. */
export function unchangedMessage(value: string): string {
  return `Not changed, still ${value}`;
}

/** Said when a table's column is picked or resized in the fields. */
export function columnMessage(n: number, words: string, width: number): string {
  const px = `${width} ${width === 1 ? 'pixel' : 'pixels'} wide`;
  return words === '' ? `Column ${n}, ${px}` : `Column ${n}, “${words}”, ${px}`;
}

/** The name of the fields: what they change. */
export function sizeFieldsName(size: boolean, angle: boolean): string {
  if (!angle) return SIZE_FIELD_WORDS.size;
  return size ? SIZE_FIELD_WORDS.sizeAndAngle : SIZE_FIELD_WORDS.angle;
}

/**
 * The angle the rotation field shows: the item's own angle when it is alone;
 * for several, how far they have turned since the fields opened ("Rotate by").
 */
export function shownAngle(now: number, atOpen: number, several: boolean): number {
  return normalizeTurnDegrees(now - (several ? atOpen : 0));
}

/** Room kept between the fields and the window's edges, px. */
const EDGE_ROOM = 8;

/**
 * Where the fields open (client px): under the selection's bottom left
 * corner, past its side dots, kept inside the board (and its bars, `insets`).
 */
export function sizeFieldsAt(board: { left: number; top: number; right: number; bottom: number }, corner: { x: number; y: number }, below: number, insets: { top: number; bottom: number }): { x: number; y: number } {
  const y = corner.y + below + EDGE_ROOM;
  return {
    x: Math.max(board.left + EDGE_ROOM, Math.min(corner.x, board.right - EDGE_ROOM)),
    y: Math.max(board.top + insets.top, Math.min(y, board.bottom - insets.bottom)),
  };
}
