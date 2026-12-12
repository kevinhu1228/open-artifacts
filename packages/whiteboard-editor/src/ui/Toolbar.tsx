/**
 * The tool bar at the foot of the board and its trays.
 *
 * Left to right: Select, Hand, then (for editors) Text, Section, Note,
 * Draw, Shapes, Media, Stickers; the standalone comment toggle; and pinned at the right end,
 * past a divider, the "Ask <agent>" pill. A viewer gets Select and Hand only.
 *
 * Draw takes up the drawing tools, its face the pen last in hand. Shapes
 * remembers its last pick (a shape kind, the arrow, the table); with a mouse
 * it is split, its caret opening every choice, and on a touch screen a tray
 * above the bar offers them. While the pen is in hand the drawing tools' case
 * stands above the bar; while the arrow is, a tray offers its shape, ink and
 * thickness. Text, Section, Note
 * and Shapes can be dragged onto the board. Clicking the active tool again
 * puts it down.
 *
 * With a mouse, a bar too wide for the window first shortens Ask to its
 * icon, then folds tools from Stickers back to Hand into More tools. On a
 * narrow touch screen the bar scrolls instead.
 */

import { ChevronDown, Eraser, Highlighter, Images, MessageCircle, Paintbrush, PenLine, Pencil, Spline } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { shapesButtonTools, isApplePlatform, modKey, penShortcutKey, toolShortcutKey, type ToolName, type ToolPick } from '../lib/tools.ts';
import { CASE_LEAVE_MS, DRAW_DESCRIPTION, caseLeavesSlowly } from '../lib/pen-case.ts';
import { SLOT_NAMES, type PenKit } from '../lib/pen-kit.ts';
import { VIDEO_FILE_ACCEPT } from '../lib/media.ts';
import { insertFiles } from '../services/files.ts';
import { roomForNewItem } from '../services/room.ts';
import { waitForFileChoice } from '../lib/file-choice.ts';
import { useAgent } from '../services/agent.ts';
import { announce, toolNameMessage } from '../services/announce.ts';
import { maybeSession } from '../services/session.ts';
import { useAsk } from '../state/ask.ts';
import { usePreferences } from '../state/preferences.ts';
import { useTool, type StickerChoice } from '../state/tool.ts';
import { useCoarsePointer, useLingering, useMediaQuery, useNarrowTouch } from './hooks.ts';
import { TOOL_ICONS } from './icons.tsx';
import { DrawTray } from './DrawTray.tsx';
import { PencilCase } from './PencilCase.tsx';
import { focusTrayOnOpen } from './Tray.tsx';
import { JumpBack } from './JumpChrome.tsx';
import { ShapesButton, ShapesTray } from './ShapesChoices.tsx';
import { StickerPicker } from './StickerPicker.tsx';
import { FoldDivider, FoldGroup, FoldToolbar } from '@openartifactsai/editor-kit/react';
import { ChromeButton, ChromeMenu, ChromeMenuItem, ChromePopover, Tip, TipGroup, ToolButton } from './chrome.tsx';

/** File types the picture picker accepts. */
export const PICTURE_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,image/avif,image/bmp,image/heic,image/heif,image/tiff,video/mp4,video/webm,video/quicktime';

/** Picks a tool from a toolbar button: the active tool again goes back to Select. */
function pickFromButton(next: ToolPick): void {
  const state = useTool.getState();
  const shown = state.handOverride ? 'hand' : state.tool;
  if (next.tool !== 'select' && next.tool === state.tool && next.tool === shown && (next.tool !== 'shape' || next.kind === state.shapeKind) && (next.pen === undefined || next.pen === state.kit.pen)) {
    state.pick({ tool: 'select' });
    return;
  }
  state.pick(next);
}

/** The foot of the board: the tray (when a tool has one) above the tool bar. */
export function BoardFoot() {
  const tool = useTool((state) => state.tool);
  const phone = useNarrowTouch();
  const touch = useCoarsePointer() || phone;
  const canEdit = maybeSession()?.canEdit ?? false;
  const drawing = canEdit && tool === 'pen';
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const lingering = useLingering(drawing, CASE_LEAVE_MS);
  const caseShown = drawing || (lingering && canEdit && caseLeavesSlowly(tool, reducedMotion));
  const trayShapes = canEdit && touch && shapesButtonTools(phone).includes(tool);
  return (
    <div className="wb-foot" data-wb-chrome="" data-wb-region="toolbar">
      <TipGroup>
        <JumpBack />
        {caseShown ? <PencilCase leaving={!drawing} /> : null}
        {canEdit && tool === 'arrow' ? <DrawTray /> : null}
        {trayShapes ? <ShapesTray phone={phone} /> : null}
        <BoardToolbar touch={touch} phone={phone} />
      </TipGroup>
    </div>
  );
}

/** The tool bar. `touch`: a touch screen; `phone`: a narrow one (the section moves under Shapes). */
function BoardToolbar({ touch, phone }: { touch: boolean; phone: boolean }) {
  const tool = useTool((state) => state.tool);
  const handOverride = useTool((state) => state.handOverride);
  const commentMode = useTool((state) => state.commentMode);
  const kit = useTool((state) => state.kit);
  const keysOn = usePreferences((state) => state.letterKeys);
  const agent = useAgent();
  const session = maybeSession();
  const canEdit = session?.canEdit ?? false;
  const standaloneComment = !session?.shell && session?.comments && session.canComment;
  const shown: ToolName = handOverride ? 'hand' : tool;
  const fileInput = useRef<HTMLInputElement>(null);
  const picker = useFilePicker(fileInput);
  const showAsk = (session?.canAsk ?? false) && agent.available;

  return (
    <FoldToolbar aria-label="Board tools" className="wb-fbar" {...(canEdit ? { 'data-wb-editor': '' } : {})} size="xl" fold={canEdit && !touch} shortens={!touch} arrowKeys="keyboard">
      <FoldGroup>
        <ToolButton
          label="Select"
          data-fold-keep=""
          icon={<TOOL_ICONS.select aria-hidden="true" />}
          shortcut={toolShortcutKey('select', keysOn) ?? 'Esc'}
          pressed={shown === 'select' && !commentMode}
          onClick={() => pickFromButton({ tool: 'select' })}
        />
        <ToolButton label="Hand" icon={<TOOL_ICONS.hand aria-hidden="true" />} shortcut={toolShortcutKey('hand', keysOn)} pressed={shown === 'hand'} onClick={() => pickFromButton({ tool: 'hand' })} />
      </FoldGroup>
      {canEdit ? (
        <>
          <input
            ref={fileInput}
            type="file"
            accept={PICTURE_ACCEPT}
            multiple
            hidden
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = '';
              if (files.length === 0) return;
              picker.chosen();
              void insertFiles(files, undefined, roomForNewItem);
            }}
          />
          <FoldDivider className="wb-divider" />
          <FoldGroup>
            <ToolButton label="Text" data-wb-drags="text" icon={<TOOL_ICONS.text aria-hidden="true" />} shortcut={toolShortcutKey('text', keysOn)} pressed={shown === 'text'} onClick={() => pickFromButton({ tool: 'text' })} />
            {phone ? null : (
              <ToolButton
                label="Section"
                data-wb-drags="container"
                icon={<TOOL_ICONS.container aria-hidden="true" />}
                shortcut={toolShortcutKey('container', keysOn)}
                pressed={shown === 'container'}
                onClick={() => pickFromButton({ tool: 'container' })}
              />
            )}
            <ToolButton
              label="Note"
              tip="Sticky note"
              data-wb-drags="note"
              icon={<TOOL_ICONS.note aria-hidden="true" />}
              shortcut={toolShortcutKey('note', keysOn)}
              pressed={shown === 'note'}
              onClick={() => pickFromButton({ tool: 'note' })}
            />
            <ToolButton
              label="Draw"
              tip={`Draw: ${SLOT_NAMES[kit.pen]}`}
              data-wb-opener="draw"
              aria-description={DRAW_DESCRIPTION}
              icon={<DrawFace kit={kit} holding={shown === 'pen'} />}
              shortcut={penShortcutKey(kit.pen, keysOn)}
              pressed={shown === 'pen'}
              onClick={(event) => {
                if (event.detail === 0 && shown !== 'pen') focusTrayOnOpen();
                pickFromButton({ tool: 'pen', pen: kit.pen });
              }}
            />
            <ShapesButton touch={touch} phone={phone} shown={shown} onToggle={pickFromButton} />
            <MediaButton touch={touch} input={fileInput} onDirect={() => picker.open(() => undefined)} />
            <StickerButton keysOn={keysOn} />
          </FoldGroup>
        </>
      ) : null}
      {standaloneComment ? (
        <FoldGroup tail>
          <ToolButton
            label="Comment"
            tip={commentMode ? 'Comment mode is on: click the board to comment' : 'Comment'}
            icon={<MessageCircle aria-hidden="true" />}
            shortcut={keysOn ? 'C' : isApplePlatform() ? '\u2325\u2318M' : 'Ctrl+Alt+M'}
            pressed={commentMode}
            onClick={() => useTool.getState().setCommentMode(!commentMode)}
          />
        </FoldGroup>
      ) : null}
      {showAsk ? (
        <>
          <FoldDivider className="wb-divider" />
          <FoldGroup tail>
            <AskButton name={agent.name} busy={agent.busy} />
          </FoldGroup>
        </>
      ) : null}
    </FoldToolbar>
  );
}

/** The Draw button's face: the pen last in hand (filled while it is in hand), the eraser by its way. */
function DrawFace({ kit, holding }: { kit: PenKit; holding: boolean }) {
  const face = kit.pen === 'eraser' ? (kit.rubs ? 'rub' : 'whole') : kit.pen;
  const Icon = { pen: PenLine, pencil: Pencil, marker: Highlighter, highlighter: Highlighter, watercolor: Paintbrush, rub: Eraser, whole: Spline }[face];
  return (
    <span key={face} className="wb-case-face">
      <Icon aria-hidden="true" {...(face === 'pen' && holding ? { fill: 'currentColor' } : {})} />
    </span>
  );
}

/** Puts the tool in hand down before a picture is chosen (saying so when it was another one). */
function putToolDownForMedia(): void {
  const state = useTool.getState();
  const was = state.tool;
  state.pick({ tool: 'select' });
  if (was !== 'select') announce(toolNameMessage('Select'));
}

/** Clicks the file input asking for `accept`, then lets it take any picture or video again. */
function chooseFiles(input: HTMLInputElement | null, accept: string): void {
  input?.setAttribute('accept', accept);
  input?.click();
  input?.setAttribute('accept', PICTURE_ACCEPT);
}

/** Media: a picture or a video from this device. With a mouse a menu asks which; on a touch screen it opens the picker at once. */
function MediaButton({ touch, input, onDirect }: { touch: boolean; input: RefObject<HTMLInputElement | null>; onDirect: () => void }) {
  if (touch) {
    return (
      <ToolButton
        label="Media"
        tip="Add a picture or a video"
        data-testid="wb-media"
        icon={<Images aria-hidden="true" />}
        onClick={() => {
          putToolDownForMedia();
          onDirect();
        }}
      />
    );
  }
  return (
    <ChromeMenu
      side="top"
      tip={{ label: 'Add a picture or a video', side: 'top' }}
      onOpenChange={(open) => {
        if (open) putToolDownForMedia();
      }}
      trigger={
        <ChromeButton size="xl" aria-label="Media" data-testid="wb-media" data-tb-media="" className="gap-0 px-1.5">
          <Images aria-hidden="true" />
          <ChevronDown aria-hidden="true" data-caret="" className="!size-3 opacity-70" />
        </ChromeButton>
      }
    >
      <ChromeMenuItem onSelect={() => chooseFiles(input.current, 'image/*')}>Image</ChromeMenuItem>
      <ChromeMenuItem onSelect={() => chooseFiles(input.current, VIDEO_FILE_ACCEPT)}>Video</ChromeMenuItem>
    </ChromeMenu>
  );
}

/** "Ask <agent>": a text pill that opens the Ask panel about the board. */
function AskButton({ name, busy }: { name: string; busy: boolean }) {
  const open = useAsk((state) => state.open);
  return (
    <Tip label={busy ? `${name} is working on the board` : `Ask ${name} about the board`} shortcut={`${modKey()}K`} side="top">
      <ChromeButton size="xl" pressed={open} data-wb-ask="" className="gap-1.5 bg-chrome-hover px-[0.5625rem] hover:bg-chrome-line" onClick={() => useAsk.getState().toggle()}>
        {busy ? <span aria-hidden="true" className="size-1.5 shrink-0 animate-pulse rounded-full bg-warning" /> : null}
        <MessageCircle aria-hidden="true" className="hidden size-4 in-data-[fold-short]:block" />
        <span className="in-data-[fold-short]:sr-only">Ask {name}</span>
      </ChromeButton>
    </Tip>
  );
}

/**
 * Opens the picture file input from a panel. With a mouse the panel closes
 * (`close`) at once; on a touch screen it stays open until a file is chosen
 * or the picker is turned away (see `lib/file-choice.ts`).
 */
function useFilePicker(input: RefObject<HTMLInputElement | null>): { open: (close: () => void) => void; chosen: () => void } {
  const pending = useRef<{ close: () => void; stop: () => void } | undefined>(undefined);
  const settle = useCallback(() => {
    pending.current?.stop();
    pending.current = undefined;
  }, []);
  useEffect(() => settle, [settle]);
  const open = useCallback(
    (close: () => void) => {
      const element = input.current;
      settle();
      element?.click();
      if (!element || !window.matchMedia('(any-pointer: coarse)').matches) return close();
      const stop = waitForFileChoice({
        input: element,
        host: window,
        inPanel: (target) => target instanceof Element && target.closest('[role="dialog"]') !== null,
        tapsDismiss: CSS.supports('-webkit-touch-callout', 'none'),
        close: () => {
          pending.current = undefined;
          close();
        },
        over: () => {
          pending.current = undefined;
        },
      });
      pending.current = { close, stop };
    },
    [input, settle],
  );
  const chosen = useCallback(() => {
    const waiting = pending.current;
    settle();
    waiting?.close();
  }, [settle]);
  return { open, chosen };
}

/** The Stickers button and its picker. */
function StickerButton({ keysOn }: { keysOn: boolean }) {
  const tool = useTool((state) => state.tool);
  const sticker = useTool((state) => state.sticker);
  const [open, setOpen] = useState(false);
  const session = maybeSession();
  const on = tool === 'sticker';
  const awaiting = on && sticker === undefined;
  const me = session ? { id: session.viewer.id, name: session.viewer.name } : undefined;

  // The tool went down elsewhere (Escape, another tool): close the picker.
  useEffect(() => {
    if (!on) setOpen(false);
  }, [on]);

  const putDown = () => useTool.getState().pick({ tool: 'select' });
  const choose = (choice: StickerChoice) => {
    useTool.getState().armSticker(choice);
    setOpen(false);
  };
  const Glyph = TOOL_ICONS.sticker;

  return (
    <ChromePopover
      open={open || awaiting}
      onOpenChange={(next) => {
        if (next) {
          setOpen(true);
          if (!on) useTool.getState().armSticker(undefined);
        } else {
          setOpen(false);
          if (useTool.getState().tool === 'sticker' && useTool.getState().sticker === undefined) putDown();
        }
      }}
      side="top"
      gap={12}
      label="Stickers"
      className="p-1.5"
      anchor={() => document.querySelector('.wb-fbar')}
      trigger={
        <ToolButton
          label="Stickers"
          tip={on && !awaiting ? 'The Sticker tool is on: click the board to place one' : 'Add a sticker'}
          icon={on ? <Glyph aria-hidden="true" fill="currentColor" fillOpacity={0.25} /> : <Glyph aria-hidden="true" />}
          shortcut={toolShortcutKey('sticker', keysOn)}
          pressed={on}
          onClick={(event) => {
            // A second click on an armed tool puts it down instead of reopening the picker.
            if (on && !awaiting && !open) {
              event.preventDefault();
              putDown();
            }
          }}
        />
      }
    >
      <StickerPicker onPick={choose} me={me} />
    </ChromePopover>
  );
}
