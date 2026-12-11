/**
 * Ink in comment mode. A mouse or pen drag draws a freehand stroke; a short
 * while after the last one (at once when it reads as finished: a ring, a
 * box, a cross-out, an arrow with its head) the drawing becomes an area
 * comment round the ink, whose detail tells the agent what the marks are
 * and which items they are on. Strokes drawn while that comment is written
 * add to it; ⌘Z or the undo button takes the last one back, Escape gives up
 * the strokes not yet placed.
 *
 * Strokes are kept in board units, so they stay on what they mark when the
 * camera moves; they are read in screen pixels.
 */

import { create } from 'zustand';
import { awaitsHead, boundsOf, inkMarks, marksSomething, type InkMark } from '@openartifactsai/motion-core/ink';
import { elementAnchorLabel, elementBoundsWithTitle, formatAnchorRect, type Box } from '@openartifactsai/whiteboard-core';
import { surfaceRef } from '../canvas/surface.ts';
import { boardToScreen, screenToBoard, type Point } from '../lib/camera.ts';
import { useBoard } from '../state/board.ts';
import { useCamera } from '../state/camera.ts';
import { currentMeasures } from '../state/measures.ts';
import { useTool } from '../state/tool.ts';
import { areaCommentDraft, isCommentDraft, type CommentDraft } from './comment-places.ts';
import { useComments } from './comments.ts';
import { readInkDrawing, type InkItem } from './ink-words.ts';

/** Room left round a drawing for the area it comments on (screen pixels). */
export const INK_AREA_PAD_PX = 8;
/** Screen pixels between the points kept along a stroke. */
const POINT_SPACING_PX = 2;
/** Points one stroke keeps, at most. */
const MOST_POINTS = 1500;
/** Strokes one drawing keeps, at most. */
const MOST_STROKES = 40;

/** How long after a stroke the drawing is placed, when it may go on. */
const PLACE_AFTER_MS = 300;
/** …and while a comment is written and the last stroke is an arrow that may still get its head. */
const HEAD_WAIT_MS = 800;
/** Drawings placed within this long… */
const BURST_MS = 10_000;
/** …at most this many; the next one waits. */
const BURST_MOST = 4;
/** A drawing whose bottom is this near the window's bottom gets its pin at its top right instead. */
const LOW_EDGE_PX = 110;

/** The ink on the board (board units). */
export interface CommentInkState {
  /** Finished strokes. */
  strokes: Point[][];
  /** The stroke being drawn. */
  live: Point[] | null;
  /** Placing is held back: the window is not focused, or several drawings went out just now. */
  waiting: boolean;
}

export const useCommentInk = create<CommentInkState>()(() => ({ strokes: [], live: null, waiting: false }));

let timer: ReturnType<typeof setTimeout> | undefined;
/** A placement is due (on a timer, or waiting). */
let due = false;
/** How many strokes the comment being written reads. */
let placed = 0;
/** When the latest drawings were placed. */
let recent: number[] = [];

const screenStroke = (stroke: readonly Point[]): Point[] => {
  const { camera } = useCamera.getState();
  return stroke.map((point) => boardToScreen(camera, point));
};

const lastMark = (strokes: readonly Point[][]): InkMark | undefined => inkMarks(strokes.map(screenStroke)).at(-1);

const inkWritten = (): boolean => useComments.getState().draft?.inked === true;

function stopTimer(): void {
  clearTimeout(timer);
  timer = undefined;
}

function placeAfter(ms: number): void {
  stopTimer();
  due = true;
  timer = setTimeout(placeNow, ms);
}

/** Forgets every stroke. */
function clearInk(): void {
  stopTimer();
  due = false;
  placed = 0;
  useCommentInk.setState({ strokes: [], live: null, waiting: false });
}

/** The area round some strokes, with room on every side (board units). */
function inkArea(strokes: readonly Point[][]): Box {
  const pad = INK_AREA_PAD_PX / useCamera.getState().camera.zoom;
  const box = boundsOf(strokes.flat());
  return { x: box.x - pad, y: box.y - pad, w: box.w + 2 * pad, h: box.h + 2 * pad };
}

/** Where a drawing's pin goes: its bottom right, or its top right near the window's bottom. */
function pinCorner(rect: Box): Point {
  const surface = surfaceRef.current;
  const bottom = boardToScreen(useCamera.getState().camera, { x: rect.x, y: rect.y + rect.h }).y + (surface?.getBoundingClientRect().top ?? 0);
  return { x: rect.x + rect.w, y: bottom > window.innerHeight - LOW_EDGE_PX ? rect.y : rect.y + rect.h };
}

/** The comment draft for the strokes: what each mark is, and on what. */
function inkDraft(strokes: readonly Point[][]): CommentDraft {
  const { camera } = useCamera.getState();
  const elements = useBoard.getState().board.content.elements;
  const measures = currentMeasures();
  // Arrows are what marks point along, not what they are on.
  const items = elements.flatMap((element): InkItem[] => {
    const box = element.type === 'arrow' ? undefined : elementBoundsWithTitle(element, measures, false, camera.zoom);
    if (!box) return [];
    const at = boardToScreen(camera, box);
    return [{ id: element.id, name: elementAnchorLabel(element, null), box: { x: at.x, y: at.y, w: box.w * camera.zoom, h: box.h * camera.zoom } }];
  });
  const reading = readInkDrawing(inkMarks(strokes.map(screenStroke)), items, (point) => formatAnchorRect(screenToBoard(camera, point)));
  const rect = inkArea(strokes);
  return areaCommentDraft(rect, pinCorner(rect), elements, measures, camera.zoom, reading);
}

/** Places the drawing as the comment being written, unless it must wait. */
function placeNow(): void {
  timer = undefined;
  const { strokes, live } = useCommentInk.getState();
  if (strokes.length === 0) return clearInk();
  // A stroke under way places the drawing when it ends.
  if (live !== null) return;
  if (!document.hasFocus()) return useCommentInk.setState({ waiting: true });
  const now = Date.now();
  recent = recent.filter((at) => now - at < BURST_MS);
  if (recent.length >= BURST_MOST) {
    useCommentInk.setState({ waiting: true });
    return placeAfter(recent[0]! + BURST_MS - now + 50);
  }
  const draft = inkDraft(strokes);
  recent.push(now);
  due = false;
  placed = strokes.length;
  useCommentInk.setState({ waiting: false });
  useComments.getState().setDraft(draft);
  // Not taken: another comment is set aside, or an edit has changes.
  if (useComments.getState().draft !== draft) clearInk();
}

/** Starts a stroke at a board point. */
export function beginInkStroke(point: Point): void {
  stopTimer();
  // A comment that is not a drawing (a pin, a dragged area) is being written: this drawing is a new one.
  if (!due && !inkWritten()) {
    placed = 0;
    useCommentInk.setState({ strokes: [] });
  }
  useCommentInk.setState({ live: [point] });
}

/** Adds a board point to the stroke being drawn (points closer than a few pixels on screen are skipped). */
export function extendInkStroke(point: Point): void {
  const { live } = useCommentInk.getState();
  const last = live?.at(-1);
  if (!live || !last || live.length >= MOST_POINTS) return;
  if (Math.hypot(point.x - last.x, point.y - last.y) * useCamera.getState().camera.zoom < POINT_SPACING_PX) return;
  useCommentInk.setState({ live: [...live, point] });
}

/** Ends the stroke being drawn and places the drawing soon. */
export function endInkStroke(): void {
  const { live, strokes } = useCommentInk.getState();
  if (live === null) return;
  if (live.length < 2 || strokes.length >= MOST_STROKES) {
    useCommentInk.setState({ live: null });
    if (due) placeAfter(PLACE_AFTER_MS);
    else if (strokes.length === 0) clearInk();
    return;
  }
  const next = [...strokes, live];
  useCommentInk.setState({ strokes: next, live: null });
  if (!document.hasFocus()) window.focus();
  const mark = lastMark(next);
  placeAfter(mark && marksSomething(mark) ? 0 : mark && awaitsHead(mark) && useComments.getState().draft !== null ? HEAD_WAIT_MS : PLACE_AFTER_MS);
}

/** Drops the drawing not yet placed (a click in comment mode); what the open comment reads stays. */
export function dropPendingInk(): void {
  if (!due) return;
  const { strokes } = useCommentInk.getState();
  stopTimer();
  due = false;
  useCommentInk.setState({ strokes: inkWritten() ? strokes.slice(0, placed) : [], live: null, waiting: false });
}

/** Takes back the last stroke: the comment then reads one mark fewer, or becomes a plain area comment when none is left. */
export function undoInkMark(): void {
  const { strokes } = useCommentInk.getState();
  if (strokes.length === 0) return;
  const rest = strokes.slice(0, -1);
  placed = Math.min(placed, rest.length);
  if (rest.length > 0) {
    useCommentInk.setState({ strokes: rest });
    const mark = lastMark(rest);
    return placeAfter(mark && awaitsHead(mark) && useComments.getState().draft !== null ? HEAD_WAIT_MS : PLACE_AFTER_MS);
  }
  const draft = useComments.getState().draft;
  clearInk();
  if (draft?.inked && isCommentDraft(draft) && 'w' in draft.at) {
    const { camera } = useCamera.getState();
    useComments.getState().setDraft(areaCommentDraft(draft.at, pinCorner(draft.at), useBoard.getState().board.content.elements, currentMeasures(), camera.zoom));
  }
}

/** The comment being written was posted, dropped or moved: strokes drawn since it was placed make a new one. */
function composerClosed(): void {
  const { strokes, live } = useCommentInk.getState();
  const since = due ? strokes.slice(placed) : [];
  placed = 0;
  if (since.length === 0 && live === null) return clearInk();
  useCommentInk.setState({ strokes: since });
  if (since.length > 0 && live === null) placeAfter(PLACE_AFTER_MS);
}

/** Where Escape and the undo key keep their own meaning: fields being typed in, and the undo button. */
const OWN_KEYS = '[contenteditable], input, textarea, [data-ink-undo]';

/** Whether a key pressed on `target` is not the ink's to take. */
function keysStayWith(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(OWN_KEYS) !== null;
}

/** Follows the comment being written, the window's focus and the keys; returns a stop function. */
export function startCommentInk(): () => void {
  const onKey = (event: KeyboardEvent): void => {
    if (!due || useCommentInk.getState().live !== null || event.defaultPrevented || keysStayWith(event.target)) return;
    const undo = (event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z';
    if (!undo && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (undo) undoInkMark();
    else dropPendingInk();
  };
  const onFocus = (): void => {
    if (due && timer === undefined) placeNow();
  };
  const stops = [
    useComments.subscribe((state, previous) => {
      if (state.draft !== previous.draft && previous.draft?.inked && !state.draft?.inked) composerClosed();
    }),
    useTool.subscribe((state, previous) => {
      if (state.commentMode !== previous.commentMode) clearInk();
    }),
  ];
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('focus', onFocus);
  return () => {
    for (const stop of stops) stop();
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('focus', onFocus);
    clearInk();
    recent = [];
  };
}
