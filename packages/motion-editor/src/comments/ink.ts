/**
 * Drawing on the picture in comment mode. Strokes gather into one drawing; once the pen rests (300 ms, at once after
 * a ring, a box, a cross-out or an arrow drawn with its head, 800 ms after a headless arrow while a comment is open)
 * the composer opens on the box round them (8 px of room), and the drawing goes into the comment's anchor. Strokes
 * drawn while that comment is open add to it. Cmd/Ctrl+Z takes back the last stroke and Esc drops the drawing while it
 * waits. The composer opens at most four times in ten seconds.
 */

import { create } from 'zustand';
import { toast } from '@openartifactsai/ui';
import { toScreenPoint, toWorldPoint, type Camera, type Point } from '@openartifactsai/editor-kit';
import {
  awaitsHead,
  boundsOf,
  decodeAnimationAnchor,
  encodeAnimationAnchor,
  encodeInk,
  inkMarks,
  makePointCommentAnchor,
  marksSomething,
  type CommentAnchor,
} from '@openartifactsai/motion-core';
import { shortcuts } from '../keyboard/registry.ts';
import { useFilm } from '../stores/film.ts';
import { usePlayback } from '../stores/playback.ts';
import { filmMomentOf, type VideoAnchor } from './anchor-place.ts';
import { useComments } from './comments.ts';
import { commentView, inCurrentView } from './view.ts';
import * as words from './words.ts';

const SETTLE_MS = 300;
const HEADLESS_ARROW_SETTLE_MS = 800;
const ROOM_PX = 8;
/** Segments an anchor has for its drawing, less one for each of its version and ratio. */
const INK_SEGMENTS = 6;
const MOST_STROKES = 40;
const OPENS = { most: 4, withinMs: 10_000 };

type Box = { x: number; y: number; w: number; h: number };

/** Where the picture is: the camera from film pixels to the layer's, and the film's size. */
export interface InkStage {
  camera: Camera;
  film: { width: number; height: number };
}

interface InkState {
  /** The drawing, in film pixels. */
  strokes: Point[][];
  /** The drawing waits to become a comment (its box shows). */
  waiting: boolean;
  /** The comment the drawing opened, while its composer is open. */
  opened: VideoAnchor | null;
}

export const useInk = create<InkState>()(() => ({ strokes: [], waiting: false, opened: null }));

let stage: InkStage | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let penDown = false;
/** The strokes in the open comment's anchor. */
let openedStrokes: Point[][] = [];
const opens: number[] = [];

/** The picture as the comment layer shows it now. */
export const setInkStage = (next: InkStage | null): void => {
  stage = next;
};

const composerOnDrawing = (): boolean => {
  const { opened } = useInk.getState();
  return opened !== null && useComments.getState().draft === opened;
};

/** The strokes a new one adds to: the waiting drawing, or the open comment's. */
const drawingSoFar = (): Point[][] => (useInk.getState().waiting || composerOnDrawing() ? useInk.getState().strokes : []);

const room = (): number => {
  const view = commentView();
  return INK_SEGMENTS - (view?.version ? 1 : 0) - (view?.ratio ? 1 : 0);
};

/** The drawing's box in film pixels, with room round it, inside the picture; `null` when nothing of it is. */
export function drawingBox(strokes: readonly (readonly Point[])[], where: InkStage): Box | null {
  if (strokes.length === 0) return null;
  const pad = ROOM_PX / (where.camera.zoom || 1);
  const box = boundsOf(strokes.flat());
  const left = Math.max(0, box.x - pad);
  const top = Math.max(0, box.y - pad);
  const right = Math.min(where.film.width, box.x + box.w + pad);
  const bottom = Math.min(where.film.height, box.y + box.h + pad);
  return right > left && bottom > top ? { x: left, y: top, w: right - left, h: bottom - top } : null;
}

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

/** The pen went down for a stroke: the drawing waits for it. */
export function inkPressed(): void {
  clear();
  penDown = true;
}

/** A press drew nothing: a waiting drawing settles as before. */
export function inkNothing(): void {
  penDown = false;
  if (useInk.getState().waiting) wait(SETTLE_MS);
}

function settle(strokes: Point[][], added: boolean): void {
  const where = stage;
  if (where === null || drawingBox(strokes, where) === null) return dropDrawing();
  useInk.setState({ strokes, waiting: true });
  const last = inkMarks(strokes.map((stroke) => stroke.map((point) => toScreenPoint(where.camera, point)))).at(-1);
  const delay = last === undefined ? SETTLE_MS : added && marksSomething(last) ? 0 : composerOnDrawing() && awaitsHead(last) ? HEADLESS_ARROW_SETTLE_MS : SETTLE_MS;
  wait(delay);
}

/** A stroke drawn on the comment layer (its pixels). */
export function addInkStroke(points: readonly Point[]): void {
  penDown = false;
  const where = stage;
  if (where === null || points.length < 2) return inkNothing();
  const before = drawingSoFar();
  if (before.length >= room()) {
    inkNothing();
    toast.add({ title: words.INK_ROOM_FULL });
    return;
  }
  if (before.length >= MOST_STROKES) return inkNothing();
  settle([...before, points.map((point) => toWorldPoint(where.camera, point))], true);
}

/** Takes back the last stroke of the waiting drawing. */
export function undoInkStroke(): void {
  const strokes = useInk.getState().strokes.slice(0, -1);
  if (strokes.length > 0) return settle(strokes, false);
  dropDrawing();
}

/** The comment for the drawing: a box at this moment with the strokes in it. */
export function drawingAnchor(strokes: readonly (readonly Point[])[], where: InkStage, t: number): CommentAnchor | null {
  const box = drawingBox(strokes, where);
  if (box === null) return null;
  const { width, height } = where.film;
  const plain = makePointCommentAnchor(filmMomentOf(useFilm.getState().clock, t), { x: box.x / width, y: box.y / height, w: box.w / width, h: box.h / height });
  // The box as the comment stores it, so the drawing fits the box read back.
  const kept = decodeAnimationAnchor(encodeAnimationAnchor(plain));
  if (kept === null || kept.kind !== 'point' || kept.box === undefined) return null;
  const area = { x: kept.x, y: kept.y, w: kept.box.w, h: kept.box.h };
  const fractions = strokes.map((stroke) => stroke.map((point) => ({ x: point.x / width, y: point.y / height })));
  const picture = { width: width * where.camera.zoom, height: height * where.camera.zoom };
  return inCurrentView({ ...kept, ink: encodeInk(fractions, area, room(), picture) });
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
  const anchor = drawingAnchor(strokes, where, usePlayback.getState().time);
  if (anchor === null) return dropDrawing();
  opens.push(now);
  openedStrokes = strokes;
  const comments = useComments.getState();
  comments.setActive(null);
  comments.setDraft(anchor);
  // The composer may refuse (an edit with changes, the list's composer with words): the drawing waits no more.
  useInk.setState({ waiting: false, opened: useComments.getState().draft === anchor ? anchor : null });
}

/** Follows the composer and the keys that take back or drop a waiting drawing; stops with the layer. */
export function startCommentInk(): () => void {
  const drawingWaits = (): boolean => useInk.getState().waiting && !penDown;
  // Added last, so they come before the page's undo and comment mode's Esc while a drawing waits.
  const keys = [
    shortcuts.register({ id: 'comments.ink-undo', keys: [{ key: 'z', mod: true }], label: words.INK_TAKE_BACK, when: drawingWaits, run: undoInkStroke }),
    shortcuts.register({ id: 'comments.ink-drop', keys: [{ key: 'Escape' }], label: words.INK_DROP, when: drawingWaits, run: dropDrawing }),
  ];
  const stop = useComments.subscribe((state, previous) => {
    const { opened, waiting } = useInk.getState();
    // The drawing's comment was sent, dropped or moved on: the next stroke starts a new drawing.
    if (opened !== null && state.draft !== previous.draft && state.draft !== opened) useInk.setState({ opened: null, ...(waiting ? {} : { strokes: [] }) });
    if (!state.on && previous.on) dropDrawing();
  });
  return () => {
    for (const key of keys) key();
    stop();
    clear();
    useInk.setState({ strokes: [], waiting: false, opened: null });
  };
}
