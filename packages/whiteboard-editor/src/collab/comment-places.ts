/**
 * Where comments sit, without side effects (unit-tested): the place of a
 * thread's anchor on the board now, and the draft of a new comment at a
 * clicked point or a dragged area (its anchor, label, and what the agent
 * reads about it).
 */

import {
  anchorDrawnRect,
  areaAnchorFor,
  areaCommentLabel,
  boardPointTarget,
  commentAreaCover,
  commentBoxCornerPoint,
  createAnchorIdLookup,
  decodeCommentAnchor,
  describeAnchorForAgent,
  elementBounds,
  elementPlainText,
  encodeCommentAnchor,
  nearestCommentBoxCorner,
  normalizeCommentLabelText,
  pickedWordsDetail,
  pickedWordsLabel,
  type BoardElement,
  type Box,
  type CommentAnchor,
  type ElementId,
  type ElementMeasures,
  type PickedWords,
} from '@openartifactsai/whiteboard-core';
import type { JsonRecord } from '@openartifactsai/runtime';
import type { Point } from '../lib/camera.ts';

/**
 * A comment anchor as the comments controller holds it: the encoded core
 * anchor, and for a comment being written, what its draft worked out about
 * it (a {@link CommentDraft}). Stored threads' anchors carry the encoded
 * anchor alone: the host keeps their label and location.
 */
export interface BoardAnchor {
  /** The encoded anchor. */
  anchor: string;
  label?: string;
  detail?: string;
  location?: JsonRecord;
  at?: Point | Box;
  /** A drawing's comment: the ink shows its area, so no frame is drawn round it while it is written. */
  inked?: boolean;
}

/** A comment being written: where it goes, before its first message. */
export interface CommentDraft extends BoardAnchor {
  /** The encoded anchor. */
  anchor: string;
  /** Short human label (`Note "Q3 goals"`). */
  label: string;
  /** What the agent reads about the anchor. */
  detail: string;
  /** Structured location for the agent. */
  location: JsonRecord;
  /** Where the pin sits (board units); a box for an area. */
  at: Point | Box;
}

/** True for the anchor of a comment being written (one made by {@link pointCommentDraft} or {@link areaCommentDraft}). */
export function isCommentDraft(anchor: BoardAnchor): anchor is CommentDraft {
  return anchor.label !== undefined && anchor.detail !== undefined && anchor.location !== undefined && anchor.at !== undefined;
}

/** Where a thread's pin sits now. */
export interface ThreadPlace {
  /** The pin, board units. */
  point: Point;
  /** The area, for an area comment. */
  rect?: Box;
  /** The element it is on, for a comment on an element. */
  id?: string;
}

/**
 * Where an anchor sits on the board now; `undefined` when what it was on is
 * gone (or the anchor is unreadable, or it is about the whole board).
 */
export function anchorPlace(anchor: string, elements: readonly BoardElement[], measures?: ElementMeasures, zoom?: number): ThreadPlace | undefined {
  if (anchor === '') return undefined;
  const decoded = decodeCommentAnchor(anchor, createAnchorIdLookup(elements.map((element) => element.id)));
  if (decoded === null) return undefined;
  switch (decoded.kind) {
    case 'board':
      return { point: { x: decoded.x, y: decoded.y } };
    case 'item': {
      const element = elements.find((other) => other.id === decoded.id);
      const box = element ? elementBounds(element, measures) : undefined;
      return box ? { point: { x: box.x + decoded.fx * box.w, y: box.y + decoded.fy * box.h }, id: decoded.id } : undefined;
    }
    case 'area':
    case 'item-area': {
      const rect = anchorDrawnRect(anchor, elements, measures, zoom);
      return rect ? { point: commentBoxCornerPoint(rect, decoded.corner), rect, ...(decoded.kind === 'item-area' ? { id: decoded.id } : {}) } : undefined;
    }
  }
}

/** A short human label of an element: `Note "Q3 goals"`. */
export function elementCommentLabel(element: BoardElement): string {
  const kind = element.type === 'container' ? 'Section' : element.type === 'html' ? 'Embed' : element.type === 'stroke' ? 'Drawing' : element.type.charAt(0).toUpperCase() + element.type.slice(1);
  const text = normalizeCommentLabelText(elementPlainText(element), 32);
  return text ? `${kind} "${text}"` : kind;
}

/** The element a comment at a board point is on (none when `onItem` is false: on the board). */
export function commentElementAt(point: Point, elements: readonly BoardElement[], measures?: ElementMeasures, onItem = true): BoardElement | undefined {
  const hitId = onItem ? boardPointTarget(point.x, point.y, elements, measures).selected[0] : undefined;
  return hitId === undefined ? undefined : elements.find((other) => other.id === hitId);
}

/**
 * The draft for a comment at a board point: on the element under it, if any
 * (unless `onItem` is false: on the board). `picked`: the words or cell of
 * that element it is about.
 */
export function pointCommentDraft(point: Point, elements: readonly BoardElement[], measures?: ElementMeasures, zoom?: number, onItem = true, picked?: PickedWords): CommentDraft {
  return elementCommentDraft(point, commentElementAt(point, elements, measures, onItem), elements, measures, zoom, picked);
}

/**
 * The draft for a comment on an element, pinned at a board point on it
 * (`picked`: its words or cell it is about). With `selection` (several
 * items selected, this one among them) it is named for how many there are,
 * and the agent reads them all.
 */
export function itemCommentDraft(element: BoardElement, point: Point, elements: readonly BoardElement[], measures?: ElementMeasures, zoom?: number, picked?: PickedWords, selection?: ReadonlySet<ElementId>): CommentDraft {
  return elementCommentDraft(point, element, elements, measures, zoom, picked, selection && selection.size > 1 ? selection : undefined);
}

function elementCommentDraft(point: Point, element: BoardElement | undefined, elements: readonly BoardElement[], measures?: ElementMeasures, zoom?: number, picked?: PickedWords, selection?: ReadonlySet<ElementId>): CommentDraft {
  const box = element ? elementBounds(element, measures) : undefined;
  const anchor: CommentAnchor =
    element && box && box.w > 0 && box.h > 0
      ? { kind: 'item', id: element.id, fx: Math.min(1, Math.max(0, (point.x - box.x) / box.w)), fy: Math.min(1, Math.max(0, (point.y - box.y) / box.h)) }
      : { kind: 'board', x: Math.round(point.x), y: Math.round(point.y) };
  const encoded = encodeCommentAnchor(anchor);
  const on = element && anchor.kind === 'item' && picked?.id === element.id ? picked : undefined;
  const label = element ? elementCommentLabel(element) : 'Board';
  return {
    anchor: encoded,
    label: selection ? `${selection.size} items` : on && element ? pickedWordsLabel(on, element, label) : label,
    detail: describeAnchorForAgent(encoded, elements, measures, zoom, selection, false, false, false, on ? pickedWordsDetail(on) : undefined),
    location: { x: Math.round(point.x), y: Math.round(point.y), ...(selection ? { ids: [...selection] } : element ? { ids: [element.id] } : {}) },
    at: point,
  };
}

/** What was drawn on the board to comment on it: how it reads, and the items its marks are on. */
export interface CommentDrawing {
  words: string;
  ids: ReadonlySet<ElementId>;
}

/** The draft for a comment on a dragged area (`drawing`: drawn there in ink; the agent reads what its marks are on). */
export function areaCommentDraft(rect: Box, release: Point, elements: readonly BoardElement[], measures?: ElementMeasures, zoom?: number, drawing?: CommentDrawing): CommentDraft {
  const cover = commentAreaCover(rect, elements, measures, zoom);
  const corner = nearestCommentBoxCorner(rect, release);
  const encoded = encodeCommentAnchor(areaAnchorFor(rect, corner, cover));
  const marked = drawing && drawing.ids.size > 0 ? new Set(elements.filter((element) => drawing.ids.has(element.id)).map((element) => element.id)) : undefined;
  return {
    anchor: encoded,
    label: areaCommentLabel(cover, 'Area'),
    detail: describeAnchorForAgent(encoded, elements, measures, zoom, marked && marked.size > 0 ? marked : undefined, false, false, false, drawing?.words),
    location: {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      w: Math.round(rect.w),
      h: Math.round(rect.h),
      ids: cover.items.slice(0, 50).map((element) => element.id),
    },
    at: rect,
    ...(drawing ? { inked: true } : {}),
  };
}
