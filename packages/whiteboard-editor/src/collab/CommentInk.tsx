/**
 * The ink drawn in comment mode (`comment-ink.ts`), in this person's color
 * over a white edge, and a button at its top left that takes back the last
 * stroke. It fades out once the drawing is posted or dropped.
 */

import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { IconButton } from '@openartifactsai/ui';
import { boundsOf, inkPath } from '@openartifactsai/motion-core/ink';
import { boardToScreen, type Point } from '../lib/camera.ts';
import { useCamera } from '../state/camera.ts';
import { INK_AREA_PAD_PX, undoInkMark, useCommentInk } from './comment-ink.ts';
import { useMyColor } from './hooks.ts';

/** How long the ink takes to fade out. */
const INK_FADE_MS = 250;

const keepToButton = (event: ReactPointerEvent): void => event.stopPropagation();

/** The ink and its undo button (place in the screen-space overlay). */
export function CommentInk() {
  const strokes = useCommentInk((state) => state.strokes);
  const live = useCommentInk((state) => state.live);
  const waiting = useCommentInk((state) => state.waiting);
  const camera = useCamera((state) => state.camera);
  const color = useMyColor();
  // The strokes last drawn, kept while they fade out.
  const [shown, setShown] = useState(strokes);
  if (strokes.length > 0 && strokes !== shown) setShown(strokes);
  const fading = strokes.length === 0 && shown.length > 0;
  useEffect(() => {
    if (!fading) return;
    const timer = setTimeout(() => setShown([]), INK_FADE_MS);
    return () => clearTimeout(timer);
  }, [fading]);
  if (shown.length === 0 && live === null) return null;
  const onScreen = (point: Point): Point => boardToScreen(camera, point);
  const layer = (from: readonly Point[][], opacity: number) => {
    const d = from.map((stroke) => inkPath(stroke.map(onScreen))).join('');
    if (d === '') return null;
    return (
      <g className="wb-comment-ink-strokes" opacity={opacity}>
        <path d={d} stroke="#0002" strokeWidth={7} />
        <path d={d} stroke="#fff" strokeWidth={6} />
        <path d={d} stroke={color} strokeWidth={3} />
      </g>
    );
  };
  const corner = strokes.length > 0 && live === null ? onScreen(boundsOf(strokes.flat())) : null;
  return (
    <>
      <svg className="wb-comment-ink" aria-hidden width={1} height={1} fill="none" strokeLinecap="round" strokeLinejoin="round" data-testid="comment-ink">
        {layer(shown, fading ? 0 : waiting ? 0.4 : 1)}
        {live ? layer([live], 1) : null}
      </svg>
      {corner ? (
        <div
          className="wb-comment-ink-undo"
          data-wb-chrome=""
          data-ink-undo=""
          style={{ left: corner.x - INK_AREA_PAD_PX, top: corner.y - INK_AREA_PAD_PX }}
          onPointerDown={keepToButton}
          onPointerUp={keepToButton}
        >
          <IconButton
            size="sm"
            label="Undo last mark"
            icon={<RotateCcw size={14} />}
            data-testid="comment-ink-undo"
            onClick={(event) => {
              event.stopPropagation();
              undoInkMark();
            }}
          />
        </div>
      ) : null}
    </>
  );
}
