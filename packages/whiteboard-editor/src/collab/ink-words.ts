/**
 * What a drawing on the board tells the agent: each mark read against the
 * items under it ("drawing: oval round elements/a note; arrow from
 * elements/b shape to elements/c note"), and which items the marks are on.
 * Marks and item boxes are in screen pixels; a mark on no item is placed
 * by its board point.
 */

import { commentLabelByteLength, truncateCommentLabelToBytes, type Box, type ElementId } from '@openartifactsai/whiteboard-core';
import type { InkMark, InkPoint } from '@openartifactsai/motion-core/ink';

/** An item a mark can be on: how the agent names it, and its box on screen. */
export interface InkItem {
  id: ElementId;
  name: string;
  box: Box;
}

/** A drawing in words, and the items its marks are on. */
export interface InkReading {
  words: string;
  ids: Set<ElementId>;
}

/** Share of an item inside a ring or box that counts it as drawn round. */
const COVERED_SHARE = 0.7;
/** Marks put into words, at most. */
const MARKS_SAID = 6;
/** Items one mark names, at most. */
const NAMES_LISTED = 3;
/** UTF-8 bytes of the words, at most. */
const WORDS_BYTES = 300;
/** How far above a line the words look for what it underlines. */
const PROBE_PX = 10;
/** Items shorter than this are lines of text a stroke can underline anywhere in their lowest fifth. */
const TEXT_LINE_PX = 70;
/** How far past an end a line may stop short of what it points at. */
const REACH_PX = 24;

/** An item under a point, and where on it (shares of its box). */
interface Spot {
  item: InkItem;
  fx: number;
  fy: number;
}

/** What one mark says, and the items it is on. */
interface Said {
  text: string;
  items: InkItem[];
}

const percent = (share: number): string => String(Math.round(share * 100)) + '%';
const sizeOf = (box: Box): number => box.w * box.h;
const middleOf = (box: Box): InkPoint => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

/** The area two boxes share. */
function sharedArea(a: Box, b: Box): number {
  const left = Math.max(a.x, b.x);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const top = Math.max(a.y, b.y);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  return right > left && bottom > top ? (right - left) * (bottom - top) : 0;
}

/** The board's items as the marks look them up. */
class InkItems {
  private readonly items: InkItem[];
  /** A point on no item, in words. */
  readonly place: (point: InkPoint) => string;

  constructor(items: readonly InkItem[], place: (point: InkPoint) => string) {
    this.items = items.filter((item) => sizeOf(item.box) > 0);
    this.place = place;
  }

  /** Items mostly inside `box`; of an item and one that fills it, only the outer one. */
  inside(box: Box): InkItem[] {
    const found = this.items.filter((item) => sharedArea(box, item.box) >= COVERED_SHARE * sizeOf(item.box));
    const filledBy = (item: InkItem, at: number): boolean =>
      found.some((other, index) => index !== at && sharedArea(other.box, item.box) >= 0.99 * sizeOf(item.box) && (sizeOf(other.box) > sizeOf(item.box) || index < at));
    return found.filter((item, at) => !filledBy(item, at));
  }

  /** The smallest item under a point. */
  under(point: InkPoint): Spot | null {
    let best: InkItem | undefined;
    for (const item of this.items) {
      const { x, y, w, h } = item.box;
      const over = point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h;
      if (over && (best === undefined || sizeOf(item.box) < sizeOf(best.box))) best = item;
    }
    return best ? { item: best, fx: (point.x - best.box.x) / best.box.w, fy: (point.y - best.box.y) / best.box.h } : null;
  }
}

function listed(items: readonly InkItem[]): string {
  const names = items.slice(0, NAMES_LISTED).map((item) => item.name);
  if (items.length > NAMES_LISTED) names.push('+' + String(items.length - NAMES_LISTED) + ' more');
  return names.join(', ');
}

/** A line or arrow from one place to another. */
function sayPath(mark: { from: InkPoint; to: InkPoint; bend?: InkPoint; headed?: boolean }, board: InkItems, marks: readonly InkMark[]): Said {
  // A little past an end, away from the other end (or the bend).
  const past = (end: InkPoint, away: InkPoint): InkPoint => {
    const length = Math.hypot(end.x - away.x, end.y - away.y) || 1;
    return { x: end.x + ((end.x - away.x) / length) * REACH_PX, y: end.y + ((end.y - away.y) / length) * REACH_PX };
  };
  const tail = board.under(mark.from) ?? board.under(past(mark.from, mark.bend ?? mark.to));
  const head = board.under(past(mark.to, mark.bend ?? mark.from)) ?? board.under(mark.to);
  // An end at a ring or box drawn in the same drawing is said to be at it.
  const ringAt = (point: InkPoint): string | undefined => {
    for (const other of marks) {
      if (other.kind !== 'oval' && other.kind !== 'rectangle') continue;
      const middle = middleOf(other.box);
      if (Math.abs(point.x - middle.x) < other.box.w / 2 + REACH_PX && Math.abs(point.y - middle.y) < other.box.h / 2 + REACH_PX) return other.kind;
    }
    return undefined;
  };
  const oneItem = tail !== null && tail.item.id === head?.item.id;
  const end = (spot: Spot | null, point: InkPoint): string => {
    if (spot === null) return ringAt(point) ?? board.place(point);
    return oneItem ? spot.item.name + ' at ' + percent(spot.fx) + ' across, ' + percent(spot.fy) + ' down' : spot.item.name;
  };
  const items = [tail, head].flatMap((spot) => (spot === null ? [] : [spot.item]));
  return { text: (mark.headed ? 'arrow' : 'line') + ' from ' + end(tail, mark.from) + ' to ' + end(head, mark.to), items };
}

/** A level line under or through an item: which, and how far along. */
function sayLevelLine(mark: { from: InkPoint; to: InkPoint }, board: InkItems): Said | null {
  const middle = { x: (mark.from.x + mark.to.x) / 2, y: (mark.from.y + mark.to.y) / 2 };
  const on = board.under(middle);
  const above = board.under({ x: middle.x, y: middle.y - PROBE_PX });
  // The item's height on screen, from how far down it the probe moved.
  const tall = on !== null && above?.item.id === on.item.id && on.fy > above.fy ? PROBE_PX / (on.fy - above.fy) : Infinity;
  let under: Spot | null = null;
  if (above !== null && above.item.id !== on?.item.id && above.fy > 0.5) under = above;
  else if (on !== null && (1 - on.fy) * tall < (tall < TEXT_LINE_PX ? tall / 5 : 5)) under = on;
  const spot = under ?? on;
  if (spot === null) return null;
  const y = spot === on ? middle.y : middle.y - PROBE_PX;
  const shareAt = (x: number, edge: number): number => {
    const there = board.under({ x, y });
    return there?.item.id === spot.item.id ? there.fx : edge;
  };
  const [left, right] = mark.from.x <= mark.to.x ? [mark.from.x, mark.to.x] : [mark.to.x, mark.from.x];
  const span = ', ' + percent(shareAt(left, 0)) + ' to ' + percent(shareAt(right, 1)) + ' across';
  const lead = under ? 'line along bottom of ' + spot.item.name : 'line across ' + spot.item.name + ' at ' + percent(spot.fy) + ' down';
  return { text: lead + span, items: [spot.item] };
}

/** A ring, box, scribble, sketch or cross-out: what it covers, else what it is on, else where. */
function sayShape(mark: Extract<InkMark, { box: unknown }>, board: InkItems, marks: readonly InkMark[]): Said {
  const covered = board.inside(mark.box);
  if (covered.length > 0) return { text: mark.kind + (mark.kind === 'oval' || mark.kind === 'rectangle' ? ' round ' : ' over ') + listed(covered), items: covered };
  const middle = middleOf(mark.box);
  const on = board.under(middle);
  // A line dragged out corner to corner reads as that line, when that names what it is on.
  if ('drag' in mark) {
    const along = sayPath(mark.drag, board, marks);
    if (on === null || along.items.some((item) => item.id === on.item.id)) return along;
  }
  if (on === null) return { text: mark.kind + ' at ' + board.place(middle), items: [] };
  return { text: mark.kind + ' on ' + on.item.name + ' at ' + percent(on.fx) + ' across, ' + percent(on.fy) + ' down', items: [on.item] };
}

function sayMark(mark: InkMark, board: InkItems, marks: readonly InkMark[]): Said {
  if ('box' in mark) return sayShape(mark, board, marks);
  if (mark.kind === 'line') return sayLevelLine(mark, board) ?? sayPath(mark, board, marks);
  return sayPath(mark, board, marks);
}

/** The marks in words (`drawing: …; …`, as many as fit in 300 bytes, the rest counted) and the items they are on. */
export function readInkDrawing(marks: readonly InkMark[], items: readonly InkItem[], place: (point: InkPoint) => string): InkReading {
  const board = new InkItems(items, place);
  const said = marks.slice(0, MARKS_SAID).map((mark) => sayMark(mark, board, marks));
  const text = (count: number): string => {
    const parts = said.slice(0, count).map((each) => each.text);
    if (count < marks.length) parts.push('+' + String(marks.length - count) + ' more');
    return 'drawing: ' + parts.join('; ');
  };
  let words: string | undefined;
  for (let count = said.length; count > 0 && words === undefined; count--) {
    if (commentLabelByteLength(text(count)) <= WORDS_BYTES) words = text(count);
  }
  return {
    words: words ?? truncateCommentLabelToBytes(text(1), WORDS_BYTES),
    ids: new Set(said.flatMap((each) => each.items.map((item) => item.id))),
  };
}
