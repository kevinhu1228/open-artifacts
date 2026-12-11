/**
 * What is laid over the picture, as boxes a person can press, drag and resize while the film is paused: the item
 * picked shows its frame, its corner handles and sides (a line or an arrow: its two ends) and its card.
 */

import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactElement } from 'react';
import { cn } from '@openartifactsai/ui';
import {
  isStrokeShape,
  laidLineEnds,
  laidLineFrom,
  laidSpan,
  newLaidId,
  removeLaidItem,
  withLaidCopy,
  type LaidBox,
  type LaidItem,
  type LaidPart,
  type LaidXY,
} from '@openartifactsai/motion-core';
import type { StageOverlayContext } from '../player/overlays.ts';
import { usePlayback } from '../stores/playback.ts';
import { editingShown, useWorking } from '../stores/working.ts';
import { useComments } from '../comments/comments.ts';
import { LaidCard } from './LaidCard.tsx';
import { CORNERS, EDGES, moveBox, resizeFrom, type Handle } from './model.ts';
import { guidesOf, inPixels, snapHandle, snapPoint, snapRect } from '../snap/geometry.ts';
import { hideGuides, pictureGuides, showGuides, snapOff } from '../snap/guides.ts';
import { useLaidPanelRoom } from './room.ts';
import { changeItem, changeLaid, laidEndNow, laidItem, laidNow, shownLaid, previewItem, previewLaid, selectLaid, useLaidParts, useLaidRecord, useLaidUi } from './state.ts';
import { copyLaidTo, holdLocked, nameWithStates, refuseIfLocked } from '../objects/actions.ts';
import * as words from './words.ts';

const HANDLE = 10;
/** How wide the strip along a side that resizes the box is, in pixels. */
const SIDE = 8;

const shownAt = (item: LaidItem, parts: readonly LaidPart[], t: number): boolean => {
  const span = laidSpan(item, parts, laidEndNow(shownLaid(), parts));
  return span !== null && t >= span.start && t < span.end;
};

const nameOf = (item: LaidItem): string => item.name ?? words.KIND_NAMES[item.kind];

interface Picture {
  width: number;
  height: number;
  /** The film's width in its own pixels. */
  film: number;
}

type Keys = { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };

/** `box` moved by `dx`, `dy`, caught by the lines of the picture and of what else shows (not with Cmd or Ctrl); a copy (Alt) is caught by the box it copies too. */
function snappedMove(id: string, box: LaidBox, dx: number, dy: number, picture: Picture, keys: Keys): LaidBox {
  const plain = moveBox(box, dx, dy);
  if (snapOff(keys)) {
    hideGuides();
    return plain;
  }
  const lines = pictureGuides({ laid: id }, picture.width, picture.height, picture.film);
  const caught = snapRect(inPixels(plain, picture.width, picture.height), keys.altKey ? [...lines, ...guidesOf([inPixels(box, picture.width, picture.height)])] : lines);
  const next = caught.hits.length === 0 ? plain : moveBox(box, dx + caught.dx / picture.width, dy + caught.dy / picture.height);
  showGuides(caught.hits, inPixels(next, picture.width, picture.height), picture.width, picture.height);
  return next;
}

/**
 * How a resize keeps the box's shape: a photo or video keeps it unless Cmd or Ctrl is held (with a mouse or pen), a
 * shape only with Shift.
 */
function keptShape(item: LaidItem, keys: Keys, touch: boolean): boolean | 'picture' {
  if (item.kind === 'photo' || item.kind === 'video') return !touch && (keys.shiftKey || !(keys.metaKey || keys.ctrlKey)) ? 'picture' : keys.shiftKey;
  return keys.shiftKey;
}

/** `box` resized from `handle`, the corner or side caught by lines ahead of it. */
function snappedResize(id: string, box: LaidBox, handle: Handle, dx: number, dy: number, picture: Picture, keys: Keys, keep: boolean | 'picture'): LaidBox {
  const plain = resizeFrom(box, handle, dx, dy, keep);
  if (snapOff(keys)) {
    hideGuides();
    return plain;
  }
  const pull = { x: handle.includes('w') ? -1 : handle.includes('e') ? 1 : 0, y: handle.includes('n') ? -1 : handle.includes('s') ? 1 : 0 } as const;
  const guides = pictureGuides({ laid: id }, picture.width, picture.height, picture.film);
  const caught = snapHandle(inPixels(box, picture.width, picture.height), pull, dx * picture.width, dy * picture.height, guides, undefined, keep !== false);
  const next = caught.hits.length === 0 ? plain : resizeFrom(box, handle, caught.dx / picture.width, caught.dy / picture.height, keep);
  showGuides(caught.hits, inPixels(next, picture.width, picture.height), picture.width, picture.height);
  return next;
}

/** A line's end dragged to `at`, caught by the nearest lines. */
function snappedEnd(id: string, at: LaidXY, picture: Picture, keys: Keys): LaidXY {
  if (snapOff(keys)) {
    hideGuides();
    return at;
  }
  const caught = snapPoint({ x: at.x * picture.width, y: at.y * picture.height }, pictureGuides({ laid: id }, picture.width, picture.height, picture.film));
  showGuides(caught.hits, { x: caught.x, y: caught.y, w: 0, h: 0 }, picture.width, picture.height);
  return { x: caught.x / picture.width, y: caught.y / picture.height };
}

/**
 * Follows the pointer from `event` on, calling `move` with how far it went (fractions of the picture) and `end` when
 * let go; pressing or letting go of Alt meanwhile moves it again where it is, with the keys as they are now.
 */
function track(
  event: ReactPointerEvent<HTMLElement>,
  size: { width: number; height: number },
  move: (dx: number, dy: number, keys: Keys) => void,
  end: (dx: number, dy: number, moved: boolean, keys: Keys) => void,
): void {
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  const target = event.currentTarget;
  target.setPointerCapture(event.pointerId);
  const x0 = event.clientX;
  const y0 = event.clientY;
  let last = { dx: 0, dy: 0 };
  let keys: Keys = { metaKey: event.metaKey, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, altKey: event.altKey };
  let moved = false;
  const onMove = (e: PointerEvent): void => {
    last = { dx: (e.clientX - x0) / size.width, dy: (e.clientY - y0) / size.height };
    keys = { metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey };
    if (!moved && Math.hypot(e.clientX - x0, e.clientY - y0) < 3) return;
    moved = true;
    move(last.dx, last.dy, keys);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Alt' || e.altKey === keys.altKey) return;
    keys = { ...keys, altKey: e.altKey };
    if (moved) move(last.dx, last.dy, keys);
  };
  const stop = (e: PointerEvent): void => {
    hideGuides();
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('pointerup', stop);
    target.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKey, true);
    if (e.type === 'pointerup') end(last.dx, last.dy, moved, { metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey });
  };
  const cancel = (e: PointerEvent): void => {
    stop(e);
    previewLaid(null);
  };
  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', stop);
  target.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
}

function SelectedFrame({ item, size }: { item: LaidItem; size: Picture }): ReactElement {
  const box = item.box ?? { x: 0, y: 0, w: 1, h: 1 };
  const left = box.x * size.width;
  const top = box.y * size.height;
  const width = box.w * size.width;
  const height = box.h * size.height;
  const name = nameOf(item);
  const stroke = item.kind === 'shape' && isStrokeShape(item.shape);

  const onKey = (event: ReactKeyboardEvent): void => {
    if (item.locked === true && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Delete', 'Backspace'].includes(event.key)) {
      event.preventDefault();
      refuseIfLocked(item);
      return;
    }
    const step = event.shiftKey ? 0.1 : 0.01;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = event.altKey || event.ctrlKey || event.metaKey ? undefined : moves[event.key];
    if (move !== undefined) {
      event.preventDefault();
      const next = moveBox(box, move[0], move[1]);
      changeItem(item.id, words.MOVE_LAID, (now) => ({ ...now, box: next }), words.movedTo(next.x, next.y));
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      if (changeLaid(words.DELETE_LAID, (record) => removeLaidItem(record, item.id), words.deleted(item)) !== null) selectLaid(null);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      selectLaid(null);
    }
  };

  const startMove = (event: ReactPointerEvent<HTMLElement>): void => {
    if (event.button === 0 && holdLocked(event, item)) {
      event.stopPropagation();
      return;
    }
    let next = box;
    const frame = event.currentTarget;
    // Alt while dragging lays a copy where it is let go; the item itself stays.
    const base = laidNow();
    const copyId = newLaidId(base.items.map((each) => each.id));
    track(
      event,
      size,
      (dx, dy, keys) => {
        next = snappedMove(item.id, box, dx, dy, size, keys);
        frame.style.cursor = keys.altKey ? 'copy' : '';
        if (keys.altKey) previewLaid(withLaidCopy(base, { ...item, id: copyId, box: next }, item.id));
        else previewItem(item.id, (now) => ({ ...now, box: next }));
      },
      (_dx, _dy, moved, keys) => {
        frame.style.cursor = '';
        if (!moved) return;
        if (keys.altKey) {
          previewLaid(null);
          copyLaidTo(item, next);
        } else changeItem(item.id, words.MOVE_LAID, (now) => ({ ...now, box: next }), words.movedTo(next.x, next.y));
      },
    );
  };

  const startResize = (event: ReactPointerEvent<HTMLElement>, handle: Handle): void => {
    let next = box;
    const touch = event.pointerType === 'touch';
    track(
      event,
      size,
      (dx, dy, keys) => {
        next = snappedResize(item.id, box, handle, dx, dy, size, keys, keptShape(item, keys, touch));
        previewItem(item.id, (now) => ({ ...now, box: next }));
      },
      (_dx, _dy, moved) => {
        if (moved) changeItem(item.id, words.RESIZE_LAID, (now) => ({ ...now, box: next }), words.resizedTo(next.w, next.h));
      },
    );
  };

  const ends = stroke ? laidLineEnds(box, item.points ?? ['w', 'e']) : null;
  return (
    <>
      <button
        type="button"
        aria-label={item.locked === true ? nameWithStates(words.onPicture(name), item) : `${nameWithStates(words.onPicture(name), item)}. ${words.MOVE_ON_PICTURE}`}
        data-laid-box={item.id}
        data-laid-move=""
        data-hidden={item.hidden === true ? '' : undefined}
        data-locked={item.locked === true ? '' : undefined}
        className={cn(
          'absolute outline-2 outline-chrome-accent focus-visible:outline-offset-2',
          item.hidden === true ? 'outline-dashed' : 'outline-solid',
          item.locked === true ? 'cursor-default' : 'cursor-move',
        )}
        style={{ left, top, width, height, pointerEvents: 'auto', touchAction: 'none' }}
        onKeyDown={onKey}
        onPointerDown={startMove}
      />
      {item.locked === true || ends !== null
        ? null
        : EDGES.map((edge) => {
            const across = edge === 'n' || edge === 's';
            // A strip along the side, short of the corners' handles; a touch on it moves the box.
            return (
              <div
                key={edge}
                aria-hidden="true"
                data-laid-side={edge}
                className="absolute"
                style={{
                  left: across ? left + HANDLE : left + (edge === 'w' ? 0 : width) - SIDE / 2,
                  top: across ? top + (edge === 'n' ? 0 : height) - SIDE / 2 : top + HANDLE,
                  width: across ? Math.max(0, width - 2 * HANDLE) : SIDE,
                  height: across ? SIDE : Math.max(0, height - 2 * HANDLE),
                  cursor: across ? 'ns-resize' : 'ew-resize',
                  pointerEvents: 'auto',
                  touchAction: 'none',
                }}
                onPointerDown={(event) => {
                  if (event.pointerType === 'touch') startMove(event);
                  else startResize(event, edge);
                }}
                onClick={(event) => event.stopPropagation()}
              />
            );
          })}
      {item.locked === true
        ? null
        : ends === null
        ? CORNERS.map((corner) => (
            <button
              key={corner}
              type="button"
              aria-label={words.HANDLES[corner]}
              data-laid-handle={corner}
              className="absolute rounded-sm border border-chrome-accent bg-white"
              style={{
                left: left + (corner.includes('w') ? 0 : width) - HANDLE / 2,
                top: top + (corner.includes('n') ? 0 : height) - HANDLE / 2,
                width: HANDLE,
                height: HANDLE,
                cursor: corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize',
                pointerEvents: 'auto',
                touchAction: 'none',
              }}
              onPointerDown={(event) => startResize(event, corner)}
            />
          ))
        : ends.map((end, index) => (
            <button
              key={index}
              type="button"
              aria-label={index === 0 ? words.MOVE_START : words.MOVE_END}
              data-laid-end={index === 0 ? 'start' : 'end'}
              className="absolute rounded-full border border-chrome-accent bg-white"
              style={{
                left: end.x * size.width - HANDLE / 2,
                top: end.y * size.height - HANDLE / 2,
                width: HANDLE,
                height: HANDLE,
                cursor: 'crosshair',
                pointerEvents: 'auto',
                touchAction: 'none',
              }}
              onPointerDown={(event) => {
                const other = ends[1 - index]!;
                const lineTo = (at: LaidXY) => (index === 0 ? laidLineFrom(at, other) : laidLineFrom(other, at));
                let next = lineTo(end);
                track(
                  event,
                  size,
                  (dx, dy, keys) => {
                    next = lineTo(snappedEnd(item.id, { x: end.x + dx, y: end.y + dy }, size, keys));
                    previewItem(item.id, (now) => ({ ...now, ...next }));
                  },
                  (_dx, _dy, moved) => {
                    if (moved) changeItem(item.id, words.RESIZE_LAID, (now) => ({ ...now, ...next }));
                  },
                );
              }}
            />
          ))}
    </>
  );
}

/** The boxes over the picture: pressable while paused and the page may write. */
export function LaidBoxes({ context }: { context: StageOverlayContext }): ReactElement | null {
  const record = useLaidRecord();
  const parts = useLaidParts();
  const time = usePlayback((s) => s.time);
  const playing = usePlayback((s) => s.playing);
  const selected = useLaidUi((s) => s.selected);
  const inPanel = useLaidUi((s) => s.inPanel);
  const room = useLaidPanelRoom();
  const writable = useWorking(editingShown);
  const commenting = useComments((s) => s.on);
  if (playing || !writable || commenting || record.items.length === 0) return null;
  const size: Picture = { width: context.box.width, height: context.box.height, film: context.filmWidth };
  const picked = laidItem(record, selected);
  const shown = record.items.filter((item) => item.kind !== 'sound' && item.id !== selected && shownAt(item, parts, time));
  return (
    <div className="absolute inset-0" style={{ pointerEvents: 'none' }} data-laid-boxes="">
      {shown.reverse().map((item) => {
        const box = item.box ?? { x: 0, y: 0, w: 1, h: 1 };
        return (
          <button
            key={item.id}
            type="button"
            aria-label={words.select(nameOf(item))}
            data-laid-pick={item.id}
            className="absolute outline-1 outline-transparent hover:outline-chrome-accent/70 hover:outline-dashed focus-visible:outline-chrome-accent"
            style={{ left: box.x * size.width, top: box.y * size.height, width: box.w * size.width, height: box.h * size.height, pointerEvents: 'auto' }}
            onClick={(event) => {
              event.stopPropagation();
              selectLaid(item.id);
            }}
          />
        );
      })}
      {picked !== undefined && picked.kind !== 'sound' && shownAt(picked, parts, time) ? <SelectedFrame key={picked.id} item={picked} size={size} /> : null}
      {picked !== undefined && !(inPanel && room) ? <LaidCard item={picked} size={size} /> : null}
    </div>
  );
}
