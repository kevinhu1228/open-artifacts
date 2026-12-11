/**
 * Drawing on the slide in comment mode. Strokes gather into one drawing; once
 * the pen rests (300 ms; at once after a ring, a box, a cross-out or an arrow
 * drawn with its head; 800 ms after a headless arrow while its comment is
 * open) the composer opens on the box round them (8 px of room), and the
 * marks go to the agent in words with the comment. Strokes drawn while that
 * comment is open add to it. Cmd/Ctrl+Z (or Undo last mark) takes back the
 * last stroke and Esc drops the drawing while it waits. The composer opens at
 * most four times in ten seconds.
 */

import { create } from 'zustand';
import { SLIDE_HEIGHT, SLIDE_WIDTH } from '@openartifactsai/slides-core';
import { awaitsHead, boundsOf, inkMarks, marksSomething, type InkPoint } from '@openartifactsai/motion-core/ink';
import { inkTargets, inkWords, type InkTarget } from '../lib/ink-words.ts';
import { currentSlide } from './commands.ts';
import { elementAnchor, useComments, type SlideAnchor } from './comments.ts';
import { useView } from '../state/view.ts';

const SETTLE_MS = 300;
const HEADLESS_ARROW_SETTLE_MS = 800;
const ROOM_PX = 8;
const MOST_STROKES = 40;
const OPENS = { most: 4, withinMs: 10_000 };

type Box = { x: number; y: number; w: number; h: number };

/** The slide as the comment layer shows it: its scale, and its elements measured now (slide pixels). */
export interface InkStage {
  slideId: string;
  scale: number;
  targets(): InkTarget[];
}

interface InkState {
  /** The drawing, in slide pixels. */
  strokes: InkPoint[][];
  /** The drawing waits to become a comment. */
  waiting: boolean;
  /** The comment the drawing opened, while its composer is open. */
  opened: SlideAnchor | null;
}

export const useInk = create<InkState>()(() => ({ strokes: [], waiting: false, opened: null }));

/** What each drawn comment's marks say, kept until the comment is sent. */
const spoken = new WeakMap<SlideAnchor, string>();

/** The words a comment's drawing adds for the agent, if it has one. */
export const inkDetail = (anchor: SlideAnchor): string | undefined => spoken.get(anchor);

let stage: InkStage | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let penDown = false;
let openedStrokes: InkPoint[][] = [];
const opens: number[] = [];

/** The slide the comment layer shows now. */
export const setInkStage = (next: InkStage | null): void => {
  stage = next;
};

const composerOnDrawing = (): boolean => {
  const { opened } = useInk.getState();
  return opened !== null && useComments.getState().draft === opened;
};

const drawingSoFar = (): InkPoint[][] => (useInk.getState().waiting || composerOnDrawing() ? useInk.getState().strokes : []);

/** The drawing's box in slide pixels, with room round it, inside the slide; `null` when nothing of it is. */
export function drawingBox(strokes: readonly (readonly InkPoint[])[], scale: number): Box | null {
  if (strokes.length === 0) return null;
  const pad = ROOM_PX / (scale || 1);
  const box = boundsOf(strokes.flat());
  const left = Math.max(0, box.x - pad);
  const top = Math.max(0, box.y - pad);
  const right = Math.min(SLIDE_WIDTH, box.x + box.w + pad);
  const bottom = Math.min(SLIDE_HEIGHT, box.y + box.h + pad);
  return right > left && bottom > top ? { x: left, y: top, w: right - left, h: bottom - top } : null;
}

const onLayer = (strokes: readonly (readonly InkPoint[])[], scale: number): InkPoint[][] => strokes.map((stroke) => stroke.map((p) => ({ x: p.x * scale, y: p.y * scale })));

const clear = (): void => clearTimeout(timer);

function wait(ms: number): void {
  clear();
  timer = setTimeout(open, ms);
}

/** Drops the waiting drawing; an open comment keeps its own. */
export function dropDrawing(): void {
  clear();
  penDown = false;
  if (!useInk.getState().waiting) return;
  useInk.setState(composerOnDrawing() ? { waiting: false, strokes: openedStrokes } : { waiting: false, strokes: [], opened: null });
}

/** The pen went down: the drawing waits for the stroke. */
export function inkPressed(): void {
  clear();
  penDown = true;
}

/** A press drew nothing: a waiting drawing settles as before. */
export function inkNothing(): void {
  penDown = false;
  if (useInk.getState().waiting) wait(SETTLE_MS);
}

function settle(strokes: InkPoint[][], added: boolean): void {
  const where = stage;
  if (where === null || drawingBox(strokes, where.scale) === null) return dropDrawing();
  useInk.setState({ strokes, waiting: true });
  const last = inkMarks(onLayer(strokes, where.scale)).at(-1);
  const delay = last === undefined ? SETTLE_MS : added && marksSomething(last) ? 0 : composerOnDrawing() && awaitsHead(last) ? HEADLESS_ARROW_SETTLE_MS : SETTLE_MS;
  wait(delay);
}

/** A stroke drawn on the comment layer (its pixels). */
export function addInkStroke(points: readonly InkPoint[]): void {
  penDown = false;
  const where = stage;
  if (where === null || points.length < 2) return inkNothing();
  const before = drawingSoFar();
  if (before.length >= MOST_STROKES) return inkNothing();
  settle([...before, points.map((p) => ({ x: p.x / where.scale, y: p.y / where.scale }))], true);
}

/** Takes back the last stroke of the waiting drawing. */
export function undoInkStroke(): void {
  const strokes = useInk.getState().strokes.slice(0, -1);
  if (strokes.length > 0) return settle(strokes, false);
  dropDrawing();
}

/** True while a drawing waits for the pen to rest (its keys are live). */
export const drawingWaits = (): boolean => useInk.getState().waiting && !penDown;

/** The drawing in words, read against the slide's elements. */
function drawingWords(strokes: readonly (readonly InkPoint[])[], where: InkStage): string | undefined {
  const marks = inkMarks(onLayer(strokes, where.scale));
  if (marks.length === 0) return undefined;
  const scaled = where.targets().map((target) => ({
    id: target.id,
    rect: { x: target.rect.x * where.scale, y: target.rect.y * where.scale, w: target.rect.w * where.scale, h: target.rect.h * where.scale },
  }));
  return inkWords(marks, inkTargets(scaled, { x: 0, y: 0, w: SLIDE_WIDTH * where.scale, h: SLIDE_HEIGHT * where.scale }));
}

function open(): void {
  const where = stage;
  const { strokes, waiting } = useInk.getState();
  if (!waiting || penDown || where === null) return;
  if (typeof document !== 'undefined' && !document.hasFocus()) {
    window.addEventListener('focus', () => wait(0), { once: true });
    return;
  }
  const now = Date.now();
  while (opens.length > 0 && now - opens[0]! >= OPENS.withinMs) opens.shift();
  if (opens.length >= OPENS.most) return wait(opens[0]! + OPENS.withinMs - now + 50);
  const slide = currentSlide();
  const box = drawingBox(strokes, where.scale);
  if (!slide || slide.id !== where.slideId || useView.getState().current !== where.slideId || box === null) return dropDrawing();
  const anchor = elementAnchor(slide, null, { x: box.x, y: box.y }, { w: box.w, h: box.h });
  const words = drawingWords(strokes, where);
  if (words !== undefined) spoken.set(anchor, words);
  opens.push(now);
  openedStrokes = strokes;
  const comments = useComments.getState();
  comments.setActive(null);
  comments.setDraft(anchor);
  // The composer may refuse (a reply with words in it): the drawing waits no more.
  useInk.setState({ waiting: false, opened: useComments.getState().draft === anchor ? anchor : null });
}

/** Follows the composer: a sent or dropped comment ends its drawing. Stops with the layer. */
export function startCommentInk(): () => void {
  const stop = useComments.subscribe((state, previous) => {
    const { opened, waiting } = useInk.getState();
    if (opened !== null && state.draft !== previous.draft && state.draft !== opened) useInk.setState({ opened: null, ...(waiting ? {} : { strokes: [] }) });
    if (!state.on && previous.on) dropDrawing();
  });
  return () => {
    stop();
    clear();
    useInk.setState({ strokes: [], waiting: false, opened: null });
  };
}
