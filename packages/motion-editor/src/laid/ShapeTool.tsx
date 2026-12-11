/**
 * Add shape: a rectangle, an ellipse, a line or an arrow drawn on the picture at the playhead, or a photo or a video
 * from a file laid over it. In the editing tools under the stage; without them, on the toolbar.
 */

import { useRef, useState, type ReactElement } from 'react';
import { create } from 'zustand';
import { ArrowUpRight, ChevronDown, Circle, Image, Minus, Square, Video } from 'lucide-react';
import { Menu, MenuGrid, MenuGridItem, MenuItem, MenuSeparator } from '@openartifactsai/ui';
import { ChromeButton, ToolButton } from '@openartifactsai/editor-kit/react';
import { useLetterKeys } from '../keyboard/letter-keys.ts';
import { SHAPE_KEYS, shapeForKey } from './shape-keys.ts';
import type { LaidShape } from '@openartifactsai/motion-core';
import { useFloatingTools } from '../timeline/strip-fit.ts';
import { usePopupSide } from '../transport/placement.ts';
import { useToolbarPlace } from '../transport/Transport.tsx';
import { editingShown, useWorking } from '../stores/working.ts';
import { addMediaFile, addShape } from './add.ts';
import * as words from './words.ts';
import { addInFilm } from '../blank/blank-start.ts';

const SHAPE_ICONS: Record<LaidShape, ReactElement> = {
  rect: <Square className="size-4" />,
  oval: <Circle className="size-4" />,
  line: <Minus className="size-4" />,
  arrow: <ArrowUpRight className="size-4" />,
};
const SHAPES: readonly LaidShape[] = ['rect', 'oval', 'line', 'arrow'];

/** The shape the tool's main part adds: the one picked last. */
const useLastShape = create<{ shape: LaidShape }>()(() => ({ shape: 'rect' }));

const phoneTouch = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse) and (max-width: 639.98px)').matches;

/**
 * The tool: its main part adds the shape picked last (shown by its icon); its caret opens the shapes (a grid, rows on a
 * phone), and a photo or a video to lay over. With single-key shortcuts on, a shape's letter picks it in the open menu.
 * `off` says why it cannot be used now.
 */
export function ShapeMenu({ off, side = 'top' }: { off: string | null; side?: 'top' | 'bottom' }): ReactElement {
  const photo = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLInputElement>(null);
  const last = useLastShape((s) => s.shape);
  const letters = useLetterKeys((s) => s.on);
  const [open, setOpen] = useState(false);
  const take = (input: HTMLInputElement | null, kind: 'photo' | 'video'): void => {
    const file = input?.files?.[0];
    if (input !== null) input.value = '';
    if (file !== undefined) addInFilm(() => void addMediaFile(file, kind), 'media');
  };
  const pick = (shape: LaidShape): void => {
    useLastShape.setState({ shape });
    addInFilm(() => void addShape(shape), shape);
  };
  const keyOf = (shape: LaidShape): string | undefined => (letters ? SHAPE_KEYS[shape] : undefined);
  const disabled = off !== null;
  const lastName = words.SHAPE_NAMES[last];
  const tip = (label: string): string => (off === null ? label : `${label}. ${off}`);
  return (
    <span
      className="inline-flex shrink-0 items-center"
      data-shape-tool=""
      onKeyDownCapture={(event) => {
        if (!open || !letters) return;
        const shape = shapeForKey(event.nativeEvent);
        if (shape === null) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        pick(shape);
      }}
    >
      <ToolButton
        label={tip(lastName)}
        tip={tip(lastName)}
        shortcut={keyOf(last)}
        tipSide={side}
        size="lg"
        aria-disabled={disabled || undefined}
        className="rounded-r-none! aria-disabled:opacity-40"
        icon={SHAPE_ICONS[last]}
        data-laid-add-last={last}
        onClick={() => {
          if (!disabled) pick(last);
        }}
      />
      {disabled ? (
        <ChromeButton size="lg" square aria-label={tip(words.MORE_SHAPES)} aria-disabled className="w-4! rounded-l-none! opacity-40" data-laid-add="">
          <ChevronDown className="size-3" />
        </ChromeButton>
      ) : (
        <Menu
          side={side}
          align={phoneTouch() ? 'start' : 'center'}
          open={open}
          onOpenChange={setOpen}
          trigger={
            <ChromeButton size="lg" square aria-label={words.MORE_SHAPES} title={words.MORE_SHAPES} className="w-4! rounded-l-none!" data-laid-add="">
              <ChevronDown className="size-3" />
            </ChromeButton>
          }
        >
          {phoneTouch() ? (
            SHAPES.map((shape) => (
              <MenuItem key={shape} icon={SHAPE_ICONS[shape]} shortcut={keyOf(shape)} onSelect={() => pick(shape)}>
                {words.SHAPE_NAMES[shape]}
              </MenuItem>
            ))
          ) : (
            <MenuGrid label={words.SHAPES}>
              {SHAPES.map((shape) => (
                <MenuGridItem key={shape} label={words.SHAPE_NAMES[shape]} icon={SHAPE_ICONS[shape]} current={shape === last} shortcut={keyOf(shape)} data={{ 'data-add-shape': shape }} onSelect={() => pick(shape)} />
              ))}
            </MenuGrid>
          )}
          <MenuSeparator />
          <MenuItem icon={<Image className="size-4" />} onSelect={() => photo.current?.click()}>
            {words.ADD_PHOTO}
          </MenuItem>
          <MenuItem icon={<Video className="size-4" />} onSelect={() => video.current?.click()}>
            {words.ADD_VIDEO_OVER}
          </MenuItem>
        </Menu>
      )}
      <input ref={photo} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden data-laid-photo-file="" onChange={(event) => take(event.currentTarget, 'photo')} />
      <input ref={video} type="file" accept="video/mp4,video/webm" hidden data-laid-video-file="" onChange={(event) => take(event.currentTarget, 'video')} />
    </span>
  );
}

/** On the toolbar, while there are no editing tools under the stage. */
export function ShapeToolbarItem(): ReactElement | null {
  const writable = useWorking(editingShown);
  const side = usePopupSide();
  const floating = useFloatingTools();
  const filmMode = useToolbarPlace() === 'top' && floating;
  if (!writable || filmMode) return null;
  return <ShapeMenu off={null} side={side} />;
}
