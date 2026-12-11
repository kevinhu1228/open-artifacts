/** What undo and redo say beyond Undone and Redone. */

/** What an undo or redo says about the slides it left alone because they were edited elsewhere. */
export function sparedSlidesWords(direction: 'undo' | 'redo', numbers: readonly number[]): string {
  if (numbers.length === 1) {
    return direction === 'undo'
      ? `Slide ${numbers[0]} was edited elsewhere, so your earlier changes to it can’t be undone.`
      : `Slide ${numbers[0]} was edited elsewhere, so changes you undid in it can’t be redone.`;
  }
  return direction === 'undo'
    ? `${numbers.length} slides were edited elsewhere, so your earlier changes to them can’t be undone.`
    : `${numbers.length} slides were edited elsewhere, so changes you undid in them can’t be redone.`;
}

/** While typing: what undo or redo says when the text has nothing left to undo but the deck has. */
export function escapeFirstWords(direction: 'undo' | 'redo', deckCan: boolean): string {
  if (!deckCan) return direction === 'undo' ? 'Nothing to undo' : 'Nothing to redo';
  return direction === 'undo' ? 'To undo earlier changes, press Escape first' : 'To redo, press Escape first';
}
