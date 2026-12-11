/**
 * What a drawing on a slide says to the agent: each mark read against the
 * elements under it ("drawing: oval round Q3 revenue; arrow from Chart to
 * 80% across, 20% down slide"). Everything is in the comment layer's pixels.
 */

import { cutToBytes, type InkMark, type InkPoint } from '@openartifactsai/motion-core/ink';

type Box = { x: number; y: number; w: number; h: number };

/** An element a mark can land on: its name and its box. */
export interface InkTarget {
  id: string;
  rect: Box;
}

/** An element under a point, and where on it (fractions of its box). */
interface Hit {
  id: string;
  fx: number;
  fy: number;
}

/** The slide's elements, as the words look them up. */
interface Targets {
  /** The elements a box covers (most of each), outermost first among nested ones. */
  within(box: Box): InkTarget[];
  /** The smallest element under a point. */
  at(point: InkPoint): Hit | null;
  /** A point in words, as a place on the slide. */
  place(point: InkPoint): string;
}

/** An element is covered when this much of it lies inside the mark's box. */
const WITHIN_SHARE = 0.7;
const MOST_MARKS = 6;
const MOST_LISTED = 3;
const MOST_BYTES = 300;
/** How far above a line's middle the words look for the text it sits under. */
const LINE_PROBE_PX = 10;
/** Lines this tall at most count as text a line can underline. */
const UNDERLINE_MOST_PX = 70;
/** How far past an end an arrow may stop short of what it points at. */
const END_REACH_PX = 24;

const percent = (fraction: number): string => `${Math.round(fraction * 100)}%`;
const centerOf = (box: Box): InkPoint => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
const areaOf = (box: Box): number => box.w * box.h;
/** How much of the stretch `[start, start + size]` lies in `[from, from + length]`. */
const sharedLength = (start: number, size: number, from: number, length: number): number => Math.max(0, Math.min(start + size, from + length) - Math.max(start, from));
const overlap = (a: Box, b: Box): number => sharedLength(a.x, a.w, b.x, b.w) * sharedLength(a.y, a.h, b.y, b.h);
const within = (value: number, from: number, length: number): boolean => value - from >= 0 && value - from <= length;
const inside = (point: InkPoint, box: Box): boolean => within(point.x, box.x, box.w) && within(point.y, box.y, box.h);

/** The lookups over `targets` on a slide drawn at `slide` (the layer's box of the slide). */
export function inkTargets(targets: readonly InkTarget[], slide: Box): Targets {
  const sized = targets.filter((target) => areaOf(target.rect) > 0);
  return {
    within(box) {
      const covered = sized.filter((target) => overlap(box, target.rect) >= WITHIN_SHARE * areaOf(target.rect));
      // Of an element and one that fills it, only the outer one is named.
      return covered.filter(
        (target, index) =>
          !covered.some((other, at) => at !== index && overlap(other.rect, target.rect) >= 0.99 * areaOf(target.rect) && (areaOf(other.rect) > areaOf(target.rect) || at < index)),
      );
    },
    at(point) {
      let best: InkTarget | null = null;
      for (const target of sized) if (inside(point, target.rect) && (best === null || areaOf(target.rect) < areaOf(best.rect))) best = target;
      return best && { id: best.id, fx: (point.x - best.rect.x) / best.rect.w, fy: (point.y - best.rect.y) / best.rect.h };
    },
    place(point) {
      const fx = slide.w > 0 ? (point.x - slide.x) / slide.w : 0;
      const fy = slide.h > 0 ? (point.y - slide.y) / slide.h : 0;
      return `${percent(fx)} across, ${percent(fy)} down slide`;
    },
  };
}

interface Said {
  say: string;
  on: string[];
}

/** A box mark: what it covers, else what it sits on, else where on the slide. */
function boxWords(mark: Extract<InkMark, { box: Box }>, targets: Targets, marks: readonly InkMark[]): Said {
  const lead = `${mark.kind}${mark.kind === 'oval' || mark.kind === 'rectangle' ? ' round ' : ' over '}`;
  const covered = targets.within(mark.box);
  if (covered.length > 0) {
    const named = covered.slice(0, MOST_LISTED).map((target) => target.id);
    if (covered.length > MOST_LISTED) named.push(`+${covered.length - MOST_LISTED} more`);
    return { say: lead + named.join(', '), on: covered.map((target) => target.id) };
  }
  const center = centerOf(mark.box);
  const hit = targets.at(center);
  // A line with an elbow is read as the line it was dragged along, when that says more.
  if ('drag' in mark) {
    const along = pathWords({ kind: 'arrow', from: mark.drag.from, to: mark.drag.to }, targets, marks);
    if (hit === null || along.on.includes(hit.id)) return along;
  }
  if (hit) return { say: `${mark.kind} on ${hit.id} at ${percent(hit.fx)} across, ${percent(hit.fy)} down`, on: [hit.id] };
  return { say: `${mark.kind} at ${targets.place(center)}`, on: [] };
}

/** A straight line under or through text: which text, and how far along. */
function lineWords(mark: Extract<InkMark, { kind: 'line'; from: InkPoint }>, targets: Targets): Said | null {
  const middle = { x: (mark.from.x + mark.to.x) / 2, y: (mark.from.y + mark.to.y) / 2 };
  const hit = targets.at(middle);
  const above = targets.at({ x: middle.x, y: middle.y - LINE_PROBE_PX });
  // The height of the element under the middle, read from how far the probe moved through it.
  const height = hit && above?.id === hit.id && hit.fy > above.fy ? LINE_PROBE_PX / (hit.fy - above.fy) : Infinity;
  // Under a line of text the stroke sits just below it: in the lower half of what is above, or close to the bottom of what it crosses.
  const slack = height < UNDERLINE_MOST_PX ? height / 5 : 5;
  let underlined: Hit | null = null;
  if (above && above.id !== hit?.id && above.fy > 0.5) underlined = above;
  else if (hit && height * (1 - hit.fy) < slack) underlined = hit;
  const target = underlined ?? hit;
  if (!target) return null;
  const y = target === hit ? middle.y : middle.y - LINE_PROBE_PX;
  // Where each end of the stroke falls across the target; an end off it counts as that edge.
  const across = (x: number, edge: number): number => {
    const there = targets.at({ x, y });
    return there?.id === target.id ? there.fx : edge;
  };
  const left = mark.from.x < mark.to.x ? mark.from.x : mark.to.x;
  const right = mark.from.x < mark.to.x ? mark.to.x : mark.from.x;
  const start = across(left, 0);
  const end = across(right, 1);
  const span = `, ${percent(start)} to ${percent(end)} across`;
  const say = underlined ? `line along bottom of ${target.id}` : `line across ${target.id} at ${percent(target.fy)} down`;
  return { say: say + span, on: [target.id] };
}

/** A line or arrow from one place to another. */
function pathWords(mark: Extract<InkMark, { from: InkPoint }>, targets: Targets, marks: readonly InkMark[]): Said {
  const toward = (mark as { bend?: InkPoint }).bend;
  const beyond = (point: InkPoint, away: InkPoint): InkPoint => {
    const share = END_REACH_PX / (Math.hypot(point.x - away.x, point.y - away.y) || 1);
    return { x: point.x + (point.x - away.x) * share, y: point.y + (point.y - away.y) * share };
  };
  const startHit = targets.at(mark.from) ?? targets.at(beyond(mark.from, toward ?? mark.to));
  const endHit = targets.at(beyond(mark.to, toward ?? mark.from)) ?? targets.at(mark.to);
  // A ring drawn at the end names the end ("arrow from oval to …").
  const reaches = (point: InkPoint, box: Box): boolean => {
    const middle = centerOf(box);
    return Math.abs(point.x - middle.x) - box.w / 2 < END_REACH_PX && Math.abs(point.y - middle.y) - box.h / 2 < END_REACH_PX;
  };
  const shapeNear = (point: InkPoint): string | undefined => {
    for (const other of marks) {
      if ((other.kind === 'oval' || other.kind === 'rectangle') && 'box' in other && reaches(point, other.box)) return other.kind;
    }
    return undefined;
  };
  const name = (hit: Hit | null, point: InkPoint): string =>
    !hit ? (shapeNear(point) ?? targets.place(point)) : hit.id + (startHit?.id === endHit?.id ? ` at ${percent(hit.fx)} across, ${percent(hit.fy)} down` : '');
  const headed = mark.kind === 'arrow' && mark.headed === true;
  return {
    say: `${headed ? 'arrow' : 'line'} from ${name(startHit, mark.from)} to ${name(endHit, mark.to)}`,
    on: [startHit, endHit].flatMap((hit) => (hit ? [hit.id] : [])),
  };
}

/** One mark in words. */
function markWords(mark: InkMark, targets: Targets, marks: readonly InkMark[]): Said {
  if ('box' in mark) return boxWords(mark, targets, marks);
  if (mark.kind === 'line') {
    const line = lineWords(mark, targets);
    if (line) return line;
  }
  return pathWords(mark, targets, marks);
}

const utf8 = new TextEncoder();

/** The drawing in words, as many marks as fit in 300 bytes ("+2 more" for the rest). */
export function inkWords(marks: readonly InkMark[], targets: Targets): string {
  const says = marks.slice(0, MOST_MARKS).map((mark) => markWords(mark, targets, marks).say);
  const words = (count: number): string => `drawing: ${[...says.slice(0, count), ...(count < marks.length ? [`+${marks.length - count} more`] : [])].join('; ')}`;
  for (let count = says.length; count > 0; count -= 1) {
    const text = words(count);
    if (utf8.encode(text).length <= MOST_BYTES) return text;
  }
  return cutToBytes(words(1), MOST_BYTES);
}
