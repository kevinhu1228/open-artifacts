/**
 * The drawing on the slide while it waits and while its comment is open,
 * with Undo last mark at its corner while it waits.
 */

import { useEffect, useRef, type ReactNode } from 'react';
import { Undo2 } from 'lucide-react';
import { InkPaths } from '@openartifactsai/editor-kit/react';
import { inkPath } from '@openartifactsai/motion-core/ink';
import { useComments } from '../../services/comments.ts';
import { drawingBox, undoInkStroke, useInk } from '../../services/ink.ts';

/** The drawing, on a slide drawn at `scale`. */
export function InkDrawing({ scale }: { scale: number }): ReactNode {
  const strokes = useInk((s) => s.strokes);
  const waiting = useInk((s) => s.waiting);
  const opened = useInk((s) => s.opened);
  const draft = useComments((s) => s.draft);
  const undo = useRef<HTMLButtonElement | null>(null);
  const drawing = waiting || (opened !== null && draft === opened) ? strokes : [];
  const box = waiting ? drawingBox(drawing, scale) : null;

  // The button's presses are its own: they neither draw nor end the drawing.
  useEffect(() => {
    const button = undo.current;
    if (!button) return;
    const stop = (event: Event): void => event.stopPropagation();
    for (const type of ['pointerdown', 'pointerup'] as const) button.addEventListener(type, stop);
    return () => {
      for (const type of ['pointerdown', 'pointerup'] as const) button.removeEventListener(type, stop);
    };
  }, [box !== null]);

  if (drawing.length === 0) return null;
  const d = drawing.map((stroke) => inkPath(stroke.map((p) => ({ x: p.x * scale, y: p.y * scale })))).join('');
  return (
    <div data-comment-drawing="" className="pointer-events-none absolute inset-0 z-[3]">
      <InkPaths d={d} open />
      {box === null ? null : (
        <button
          ref={undo}
          type="button"
          data-ink-undo=""
          aria-label="Undo last mark"
          title="Undo last mark"
          className="pointer-events-auto absolute flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border border-chrome-sep bg-chrome text-chrome-fg shadow-sm outline-none hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-accent"
          style={{ left: box.x * scale, top: box.y * scale }}
          onClick={(event) => {
            event.stopPropagation();
            undoInkStroke();
          }}
        >
          <Undo2 className="size-3.5" strokeWidth={1.75} />
        </button>
      )}
    </div>
  );
}
