/**
 * A picture or video dropped on an artboard while it plays is not placed:
 * the notice says how to place it from where the drop happened.
 */

/** Where the drop happened: a Prototype view screen, or an artboard playing on the canvas. */
export type DropPlace = 'prototype' | 'canvas';

export function mediaDropNotice(place: DropPlace, video: boolean): string {
  const what = video ? 'Video' : 'Image';
  return place === 'prototype' ? `${what} dropped — open the Properties panel to place it.` : `${what} dropped. Press Stop on that artboard to place it.`;
}

/** Notices of this kind are shown at most once in this long. */
export const MEDIA_DROP_QUIET_MS = 5000;
