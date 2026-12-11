import { useCallback, useEffect, useId, useMemo, useRef, type KeyboardEvent, type ReactElement } from 'react';
import { CommentCapture, CommentPins, CommentPopover, CommentsLayer, ThreadCard, type AgentBadge, type CommentInk } from '@openartifactsai/editor-kit/react';
import { toWorldPoint, type Box, type PinPlace, type Point } from '@openartifactsai/editor-kit';
import type { CommentThread } from '@openartifactsai/runtime';
import { useFilmSize } from '../player/StageView.tsx';
import { useFilm } from '../stores/film.ts';
import { usePlayback } from '../stores/playback.ts';
import { useUi } from '../stores/ui.ts';
import { useWorking } from '../stores/working.ts';
import { anchorShowsAt, anchorWorldBox, boxAnchorAt, filmMomentOf, movedPointAnchor, pinWorldPoint, pointAnchorAt, stageCamera, type VideoAnchor } from './anchor-place.ts';
import { maybeSession } from '../host/session.ts';
import { commentHere, filmComments, toggleRangeMark, useComments, useRangeMark } from './comments.ts';
import { focusFrom, focusLater, stageActionLabel, stageKeyHelp } from './stage-focus.ts';
import { formatPlaybackTime } from '../transport/time-format.ts';
import * as words from './words.ts';
import { addInkStroke, inkNothing, inkPressed, setInkStage, startCommentInk } from './ink.ts';
import { InkMarks } from './InkMarks.tsx';
import { inCurrentView, shownInView } from './view.ts';
import { useVersions } from '../versions/store.ts';

const NO_CAMERA = { x: 0, y: 0, zoom: 1 };

/** A mouse or pen drag draws; Alt-drag (and touch) marks an area. */
const COMMENT_INK: CommentInk = {
  draws: (event) => event.pointerType !== 'touch' && !event.altKey,
  stroke: addInkStroke,
  pressed: inkPressed,
  nothing: inkNothing,
};

export function useAgentBadge(): AgentBadge {
  const available = useWorking((s) => s.available);
  const name = useWorking((s) => s.name);
  const wakesIdle = useWorking((s) => s.wakesIdle);
  return useMemo(() => ({ available, name, wakesIdle }), [available, name, wakesIdle]);
}

/** Over the picture: pins at their moment, the composer, and clicks that place comments in comment mode. */
export function CommentLayer(): ReactElement | null {
  const available = useComments((s) => s.available);
  const on = useComments((s) => s.on);
  const active = useComments((s) => s.active);
  const draft = useComments((s) => s.draft);
  const parked = useComments((s) => s.parked);
  const listOpen = useComments((s) => s.listOpen);
  const threads = useComments((s) => s.threads);
  const box = useUi((s) => s.stageBox);
  const viewport = useUi((s) => s.playerSize);
  const clock = useFilm((s) => s.clock);
  const time = usePlayback((s) => s.time);
  const film = useFilmSize();
  const agent = useAgentBadge();
  const view = useVersions((s) => s.view);
  const camera = useMemo(() => (box === null ? NO_CAMERA : stageCamera(box, film)), [box, film]);
  useEffect(() => setInkStage(box === null ? null : { camera, film }), [box, camera, film]);
  useEffect(() => startCommentInk(), []);
  const activeAnchor = useMemo(() => {
    const thread = active === null ? undefined : threads.find((t) => t.id === active);
    return thread === undefined ? null : filmComments.anchorOf(thread);
  }, [active, threads]);
  const place = useCallback(
    (anchor: VideoAnchor): PinPlace | null => {
      const world = pinWorldPoint(anchor, film);
      if (world === null) return null;
      const open = anchor === draft || anchor === parked?.anchor || anchor === activeAnchor || (activeAnchor !== null && sameAnchor(anchor, activeAnchor));
      if (!open && !shownInView(anchor, view)) return null;
      return open || anchorShowsAt(anchor, time, clock) ? { world, state: 'ok' } : null;
    },
    [film, draft, parked, activeAnchor, time, clock, view],
  );
  // A comment with a drawing shows the drawing, not its box.
  const highlight = useCallback((anchor: VideoAnchor): Box | null => (anchor.kind === 'point' && anchor.ink !== undefined ? null : anchorWorldBox(anchor, film)), [film]);
  const anchorAt = useCallback((world: Point): VideoAnchor => inCurrentView(pointAnchorAt(world, film, filmMomentOf(clock, usePlayback.getState().time))), [film, clock]);
  const areaAnchor = useCallback((a: Point, b: Point): VideoAnchor => inCurrentView(boxAnchorAt(a, b, film, filmMomentOf(clock, usePlayback.getState().time))), [film, clock]);
  const move = useCallback(
    (id: string, screen: Point): void => {
      const thread = useComments.getState().threads.find((t) => t.id === id);
      if (thread === undefined) return;
      const moved = movedPointAnchor(filmComments.anchorOf(thread), toWorldPoint(camera, screen), film);
      // Checked: a thread someone else moved, resolved or removed first stays where they left it.
      if (moved !== null) void filmComments.move(id, moved, { checked: true });
    },
    [camera, film],
  );
  const surface = useRef<HTMLDivElement>(null);
  const helpId = useId();
  const playing = usePlayback((s) => s.playing);
  const from = useRangeMark((s) => s.from);
  const fullscreen = useUi((s) => s.fullscreen);
  const wasOn = useRef(on);
  useEffect(() => {
    const turnedOn = on && !wasOn.current;
    wasOn.current = on;
    if (!turnedOn) return;
    const leaving = focusFrom(document);
    if (leaving === undefined) return;
    return focusLater(() => surface.current, () => useComments.getState().on, leaving);
  }, [on]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!on || event.target !== event.currentTarget || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const marks = !playing && ((event.key.toLowerCase() === 'r' && !event.shiftKey) || (event.key === 'Enter' && event.shiftKey));
    if (!marks && event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (event.repeat) return;
    if (marks) toggleRangeMark();
    else commentHere();
  };
  if (!available || box === null) return null;
  const found = active === null ? undefined : threads.find((t) => t.id === active);
  // One on the whole animation opens by the list (`AllComments`).
  const unplaced = found !== undefined && !filmComments.isWhole(found) && pinWorldPoint(filmComments.anchorOf(found), film) === null && !listOpen ? found : undefined;
  const close = (): void => {
    const state = useComments.getState();
    state.setDraft(null);
    state.setActive(null);
  };
  return (
    // Out of comment mode only the pins and an open thread take presses: the rest reach the words and the picture.
    <div
      ref={surface}
      className="absolute inset-0 z-[5] focus-visible:outline-none"
      style={on ? undefined : { pointerEvents: 'none' }}
      data-uncommentable=""
      {...(on ? { role: 'button', tabIndex: 0, 'aria-label': stageActionLabel(time, playing, from), 'aria-describedby': helpId } : {})}
      onKeyDown={onKeyDown}
    >
      {on ? (
        <span id={helpId} className="sr-only">
          {stageKeyHelp(playing, from !== null, !fullscreen)}
        </span>
      ) : null}
      <InkMarks camera={camera} film={film} place={place} />
      <CommentCapture comments={filmComments} enabled camera={() => camera} anchorAt={anchorAt} areaAnchor={areaAnchor} highlight={highlight} revision={time} ink={COMMENT_INK} />
      <CommentPins comments={filmComments} camera={camera} viewport={viewport} place={place} highlight={highlight} agent={agent} revision={time} movable={canMoveThread} onMove={move} piles={false} />
      <RangeMarkNote />
      {unplaced === undefined ? null : (
        <CommentsLayer mark="data-comment-layer" onEscape={() => (close(), true)}>
          <CommentPopover key={unplaced.id} corner={{ x: viewport.width / 2 - 165, y: 48 }} viewport={viewport} onEscape={close}>
            {(maxHeight) => <ThreadCard comments={filmComments} agent={agent} thread={unplaced} maxHeight={maxHeight} />}
          </CommentPopover>
        </CommentsLayer>
      )}
    </div>
  );
}

/** An open point comment moves by dragging its pin, for whoever started it or owns the animation (as the host checks). */
function canMoveThread(thread: CommentThread): boolean {
  const first = thread.messages[0];
  if (thread.status !== 'open' || filmComments.anchorOf(thread).kind !== 'point') return false;
  return maybeSession()?.viewer.role === 'owner' || (first !== undefined && filmComments.canEdit(first.author));
}

function sameAnchor(a: VideoAnchor, b: VideoAnchor): boolean {
  return filmComments.adapter.serialize(a) === filmComments.adapter.serialize(b);
}

/** While R has marked a stretch's start: where it starts, and how to comment on it. */
function RangeMarkNote(): ReactElement | null {
  const from = useRangeMark((s) => s.from);
  const on = useComments((s) => s.on);
  if (from === null || !on) return null;
  return (
    <div role="status" className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
      <span className="rounded-md bg-chrome px-2.5 py-1 text-[12px] shadow-chrome">{words.rangeFrom(formatPlaybackTime(from))}</span>
    </div>
  );
}
