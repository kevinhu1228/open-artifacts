/**
 * Comments on the film. The host keeps the threads (the `comments` capability); a thread's anchor is a moment and
 * a point (or box) of the frame, or a stretch of the timeline (`anchor-place.ts`).
 *
 * Comment mode (the Comments button, the Shell's, or C) pauses the film and makes clicks on the picture place
 * comments; R marks the start of a stretch and Enter comments on it (or on the middle of the frame). Esc leaves.
 */

import { create } from 'zustand';
import { toast } from '@openartifactsai/ui';
import { createComments, openMessageCount } from '@openartifactsai/editor-kit';
import {
  ANCHOR_ROOT,
  decodeAnimationAnchor,
  describeAnimationAnchor,
  encodeAnimationAnchor,
  decodeInk,
  inkMarks,
  inkWords,
  makeRangeCommentAnchor,
  playSeconds,
  withQuotedPart,
  type QuotedPart,
  versionOrder,
  withInkWords,
  type AnchorClock,
  type CommentAnchor,
} from '@openartifactsai/motion-core';
import { pause, seekTo } from '../engine/actions.ts';
import { maybeSession } from '../host/session.ts';
import { onShellCommand, setShellReport } from '../host/shell.ts';
import { selectDuration, useFilm } from '../stores/film.ts';
import { usePlayback } from '../stores/playback.ts';
import { useWorking } from '../stores/working.ts';
import { useVersions } from '../versions/store.ts';
import { FILM_ANCHOR, filmMomentOf, pointAnchorAt, revealTime, type VideoAnchor } from './anchor-place.ts';
import { inCurrentView, showCommentView } from './view.ts';
import * as words from './words.ts';

export const MAX_THREADS = 500;
const MODE_ATTR = 'data-video-commenting';
const HOST_MODE_ATTR = 'data-comment-mode';

const clock = (): AnchorClock => useFilm.getState().clock;
/** The most a comment's location detail holds, in UTF-8 bytes. */
const MOST_DETAIL_BYTES = 512;

/** Drafts made on part of a text: the text, and the part highlighted. */
const quotedDrafts = new WeakMap<CommentAnchor, { text: string; part: QuotedPart }>();

/** Where a comment points, as the agent reads it, with the part of a text it is on. */
function described(anchor: CommentAnchor): { label: string; detail: string } {
  const place = describedPlace(anchor);
  const quote = quotedDrafts.get(anchor);
  return quote === undefined ? place : withQuotedPart(place, quote.text, quote.part);
}

/** Where a comment points: in the version and ratio it was made in, and what was drawn. */
function describedPlace(anchor: CommentAnchor): { label: string; detail: string } {
  const said = describeAnimationAnchor(anchor, clock(), versionOrder(useVersions.getState().versions));
  if (anchor.kind !== 'point' || anchor.box === undefined || anchor.ink === undefined) return said;
  const drawn = decodeInk(anchor.ink, { x: anchor.x, y: anchor.y, w: anchor.box.w, h: anchor.box.h });
  if (drawn === null || drawn.strokes.length === 0) return said;
  const { width, height } = drawn.picture;
  const marks = inkMarks(drawn.strokes.map((stroke) => stroke.map((point) => ({ x: point.x * width, y: point.y * height }))));
  return { label: said.label, detail: withInkWords(said.detail, inkWords(marks, drawn.picture), MOST_DETAIL_BYTES) };
}

export const filmComments = createComments<VideoAnchor>({
  notify: (message) => toast.add(message),
  parse: (text) => decodeAnimationAnchor(text) ?? FILM_ANCHOR,
  serialize: (anchor) => (anchor.kind === 'film' ? ANCHOR_ROOT : encodeAnimationAnchor(anchor)),
  label: (anchor) => (anchor.kind === 'film' ? words.WHOLE_ANIMATION : described(anchor).label),
  detail: (anchor) => (anchor.kind === 'film' ? undefined : described(anchor).detail),
  location: (anchor) => ({ location: anchor.kind === 'film' ? words.WHOLE_ANIMATION : described(anchor).label }),
  state: (anchor) => {
    if (anchor.kind === 'film') return 'ok';
    const total = useFilm.getState().meta === null ? null : selectDuration(useFilm.getState());
    return total !== null && revealTime(anchor, clock()) > total + 0.05 ? 'orphaned' : 'ok';
  },
  reveal: (anchor) => {
    pause();
    showCommentView(anchor);
    seekTo(revealTime(anchor, clock()));
  },
  canComment: () => maybeSession()?.canComment ?? false,
  canSendToAgent: () => (maybeSession()?.canAsk ?? false) && maybeSession()?.agent !== null && useWorking.getState().available,
  canRemove: () => maybeSession()?.canRemoveComments ?? false,
  agentName: () => useWorking.getState().name,
  agentWakesIdle: () => useWorking.getState().wakesIdle,
  viewerName: () => maybeSession()?.viewer.name ?? words.YOU,
  onModeChange: (on) => {
    if (on) pause();
  },
  noun: 'animation',
  maxThreads: MAX_THREADS,
  // The whole animation: no pin, no moment; written from the "All comments" panel.
  wholeArtifact: () => FILM_ANCHOR,
  parksDrafts: true,
});

export const useComments = filmComments.store;

/** Where R marked the start of a stretch (seconds as played), or `null`. */
export const useRangeMark = create<{ from: number | null }>()(() => ({ from: null }));

/** When comment mode was last turned on by the Comment button or its keys. */
let pressedOnAt = Number.NEGATIVE_INFINITY;
/** A press this recent turned comment mode on. */
const PRESS_MS = 1000;

/** Turns comment mode on or off (on only for someone who may comment); `pressed`: by the Comment button or its keys. */
export function setCommentMode(on: boolean, pressed = false): void {
  if (on && !filmComments.canComment()) return;
  if (on && pressed) pressedOnAt = performance.now();
  useComments.getState().setOn(on);
}

/** Comment mode was just turned on by the Comment button or its keys. */
export const commentPressedOn = (now: number = performance.now()): boolean => now - pressedOnAt <= PRESS_MS;

export const commenting = (): boolean => useComments.getState().on;
/** Comment mode is on with nothing open: the keys that place comments apply. */
export const placing = (): boolean => {
  const { on, draft, active } = useComments.getState();
  return on && draft === null && active === null;
};

/** Opens the composer on an anchor (comment mode on); on the whole animation, in the list. `quote`: the part of a text it is on. */
export function draftComment(anchor: VideoAnchor, quote: { text: string; part: QuotedPart } | null = null): void {
  if (!filmComments.canComment()) return;
  if (anchor.kind === 'film') {
    // The whole animation is commented on in the list.
    useComments.getState().setListOpen(true);
    filmComments.composeWhole();
    return;
  }
  setCommentMode(true);
  const state = useComments.getState();
  state.setActive(null);
  const draft = inCurrentView(anchor);
  if (quote !== null) quotedDrafts.set(draft, quote);
  state.setDraft(draft);
}

/** R: marks where a stretch starts; pressed again, forgets it. */
export function toggleRangeMark(): void {
  const { from } = useRangeMark.getState();
  useRangeMark.setState({ from: from === null ? usePlayback.getState().time : null });
}

/** Enter: comments on the marked stretch up to now, or on the middle of the frame now. */
export function commentHere(): void {
  const now = usePlayback.getState().time;
  const { from } = useRangeMark.getState();
  useRangeMark.setState({ from: null });
  if (from !== null) {
    const range = makeRangeCommentAnchor(playSeconds(from), playSeconds(now), clock());
    if (range !== null) return draftComment(range);
    toast.add({ title: words.RANGE_TOO_SHORT });
  }
  const meta = useFilm.getState().meta;
  const film = { width: meta?.width ?? 1920, height: meta?.height ?? 1080 };
  draftComment(pointAnchorAt({ x: film.width / 2, y: film.height / 2 }, film, filmMomentOf(clock(), now)));
}

/** A range comment over a stretch as played (a scene's "Ask for a change"). */
export function commentOnStretch(from: number, to: number): void {
  const range = makeRangeCommentAnchor(playSeconds(from), playSeconds(to), clock());
  draftComment(range ?? FILM_ANCHOR);
}

function reportToShell(): void {
  const { available, on, listOpen, threads } = useComments.getState();
  setShellReport({ comments: { available, on, open: listOpen, count: openMessageCount(threads), pageButton: false } });
}

/** Starts comments: loads the threads (the `?comment=` thread opens) and follows the Shell's commands. */
export function startComments(): () => void {
  const capability = maybeSession()?.comments ?? null;
  const open = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('comment');
  void filmComments.start(capability, open);
  const stops: (() => void)[] = [() => filmComments.stop()];
  stops.push(
    useComments.subscribe((state, previous) => {
      if (state.on !== previous.on) {
        document.documentElement.toggleAttribute(MODE_ATTR, state.on);
        document.documentElement.toggleAttribute(HOST_MODE_ATTR, state.on);
        if (!state.on) useRangeMark.setState({ from: null });
      }
      if (state.on !== previous.on || state.threads !== previous.threads || state.listOpen !== previous.listOpen || state.available !== previous.available)
        reportToShell();
    }),
  );
  stops.push(
    onShellCommand((command) => {
      if (command.cmd === 'comments_mode') setCommentMode(command.on ?? !useComments.getState().on);
      else if (command.cmd === 'comments_list') useComments.getState().setListOpen(command.open ?? !useComments.getState().listOpen);
    }),
  );
  reportToShell();
  return () => {
    for (const stop of stops.reverse()) stop();
    document.documentElement.removeAttribute(MODE_ATTR);
    document.documentElement.removeAttribute(HOST_MODE_ATTR);
    setShellReport({ comments: undefined });
  };
}
