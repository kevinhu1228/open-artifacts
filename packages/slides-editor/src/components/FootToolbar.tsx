/**
 * The toolbar floating at the bottom of the stage: the Text tool, Image or
 * video (a file from this computer), Video (a file or a link), Table, the
 * Shapes tool and its menu; Comment, which turns comment mode on with the
 * All comments panel beside the stage; and the Ask field that hands a
 * request to the agent with what this viewer is looking at.
 */

import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowUp, ChevronDown, Circle, Diamond, Image, Images, Link, Loader2, MessageCircle, Minus, MoveRight, RectangleHorizontal, Shapes, Spline, Square, Table, Type, Video } from 'lucide-react';
import { cn, isComposingKey, menuChordParts, type KeyChord } from '@openartifactsai/ui';
import { getToolbarKeyTarget, isTextField } from '@openartifactsai/editor-kit';
import { useUi } from '../state/ui.ts';
import { useView, type Tool } from '../state/view.ts';
import { sendToAgent, useAgent } from '../services/agent.ts';
import { IMAGE_ACCEPT, MEDIA_ACCEPT, VIDEO_ACCEPT, pickFiles, placeFiles } from '../services/assets.ts';
import { insertShape, type InsertShapeKind } from '../services/commands.ts';
import { canComment, setCommenting, useComments } from '../services/comments.ts';
import { useCommentPins } from '../state/comment-pins.ts';
import { Card, ChromeButton, ChromeDivider, ChromeMenu, ChromeMenuItem, ChromeMenuSeparator, Tip, TipButton } from '@openartifactsai/editor-kit/react';

const ICON = { className: 'size-5', strokeWidth: 1.5 } as const;
const SMALL = { className: 'size-4', strokeWidth: 1.5 } as const;

/** Shape tools of the Shapes menu: [tool, label, icon, keys]. */
const SHAPES: [Tool, string, ReactNode, KeyChord][] = [
  ['rect', 'Rectangle', <Square key="r" {...SMALL} />, { key: 'R' }],
  ['rounded', 'Rounded rectangle', <RectangleHorizontal key="rr" {...SMALL} />, { shift: true, key: 'R' }],
  ['ellipse', 'Ellipse', <Circle key="e" {...SMALL} />, { key: 'O' }],
  ['diamond', 'Diamond (decision)', <Diamond key="d" {...SMALL} />, { key: 'D' }],
];

/** Line tools, drawn from point to point. */
const LINES: [Tool, string, ReactNode, KeyChord][] = [
  ['line', 'Line', <Minus key="l" {...SMALL} />, { key: 'L' }],
  ['connector', 'Connector', <Spline key="c" {...SMALL} />, { shift: true, key: 'L' }],
];

/** Every drawing tool. */
const DRAW = [...SHAPES, ...LINES];

/** Arrows placed at once (no drawing tool): [kind, label, icon]. */
const ARROWS: [InsertShapeKind, string, ReactNode][] = [
  ['arrow-right', 'Arrow right', <MoveRight key="ar" {...SMALL} />],
  ['arrow-left', 'Arrow left', <MoveRight key="al" {...SMALL} className="size-4 rotate-180" />],
  ['arrow-up', 'Arrow up', <MoveRight key="au" {...SMALL} className="size-4 -rotate-90" />],
  ['arrow-down', 'Arrow down', <MoveRight key="ad" {...SMALL} className="size-4 rotate-90" />],
];

/** Picks files of `accept` and places them on the slide. */
function pickMedia(accept: string = MEDIA_ACCEPT): void {
  void pickFiles(accept, true).then((files) => {
    if (files.length) void placeFiles(files);
  });
}

/** Picks a shape tool from the menu and remembers it for the Shapes button. */
function pickShapeTool(tool: Tool): void {
  useUi.getState().setLastShape(tool);
  useView.getState().setTool(tool);
}

/** Every shape, line and arrow. */
function ShapeItems(): ReactNode {
  return (
    <>
      {SHAPES.map(([t, label, icon, keys]) => (
        <ChromeMenuItem key={t} icon={icon} keys={keys} onSelect={() => pickShapeTool(t)}>
          {label}
        </ChromeMenuItem>
      ))}
      {ARROWS.map(([kind, label, icon]) => (
        <ChromeMenuItem key={kind} icon={icon} onSelect={() => insertShape(kind)}>
          {label}
        </ChromeMenuItem>
      ))}
      <ChromeMenuSeparator />
      {LINES.map(([t, label, icon, keys]) => (
        <ChromeMenuItem key={t} icon={icon} keys={keys} onSelect={() => pickShapeTool(t)}>
          {label}
        </ChromeMenuItem>
      ))}
    </>
  );
}

/**
 * The Shapes button. Once a shape was picked from its menu, it splits: its
 * own part draws that shape again, its arrow opens More shapes.
 */
function ShapesMenu(): ReactNode {
  const tool = useView((s) => s.tool);
  const last = useUi((s) => s.lastShape);
  const lastShape = DRAW.find(([t]) => t === last);
  const caret = <ChevronDown className="size-3.5 text-chrome-muted" strokeWidth={1.5} />;
  if (!lastShape) {
    return (
      <ChromeMenu
        side="top"
        align="center"
        tip={{ label: 'Shapes', side: 'top' }}
        trigger={
          <ChromeButton size="lg" aria-label="Shapes" className="gap-0 pl-1.5 pr-0.5">
            <Shapes {...ICON} />
            {caret}
          </ChromeButton>
        }
      >
        <ShapeItems />
      </ChromeMenu>
    );
  }
  const [t, label, icon, keys] = lastShape;
  return (
    <div className="flex items-center" data-open-artifacts-shapes="">
      <Tip label={label} shortcut={menuChordParts(keys)?.label} side="top">
        <ChromeButton size="lg" square pressed={tool === t} aria-label={label} className="rounded-r-none" onClick={() => useView.getState().setTool(tool === t ? 'select' : t)}>
          <span className="flex size-5 items-center justify-center [&>svg]:size-5">{icon}</span>
        </ChromeButton>
      </Tip>
      <ChromeMenu
        side="top"
        align="center"
        tip={{ label: 'More shapes', side: 'top' }}
        trigger={
          <ChromeButton size="lg" aria-label="More shapes" className="w-5 rounded-l-none px-0">
            {caret}
          </ChromeButton>
        }
      >
        <ShapeItems />
      </ChromeMenu>
    </div>
  );
}

/** Media: an image or a video from this computer, or a link to a video online. */
function MediaMenu(): ReactNode {
  return (
    <ChromeMenu
      side="top"
      align="center"
      tip={{ label: 'Insert an image or video', side: 'top' }}
      trigger={
        <ChromeButton size="lg" aria-label="Media" data-open-artifacts-media="" className="gap-0 pl-1.5 pr-0.5">
          <Images {...ICON} />
          <ChevronDown className="size-3.5 text-chrome-muted" strokeWidth={1.5} />
        </ChromeButton>
      }
    >
      <ChromeMenuItem icon={<Image {...SMALL} />} onSelect={() => pickMedia(IMAGE_ACCEPT)}>
        Image
      </ChromeMenuItem>
      <ChromeMenuItem icon={<Video {...SMALL} />} onSelect={() => pickMedia(VIDEO_ACCEPT)}>
        Video
      </ChromeMenuItem>
      <ChromeMenuItem icon={<Link {...SMALL} />} onSelect={() => useUi.getState().open('videoLink')}>
        Embed a video link
      </ChromeMenuItem>
    </ChromeMenu>
  );
}

const VIEW_ONLY_COMMENTS = 'Commenting isn’t available with view-only access.';

/**
 * Comment: comment mode and the All comments panel, on and off together. The
 * arrow beside it shows or hides the comments list, and the pins on the slide
 * (pins always show in comment mode).
 */
function CommentButton(): ReactNode {
  const on = useComments((s) => s.on);
  const listOpen = useComments((s) => s.listOpen);
  const open = useComments((s) => s.threads.filter((thread) => thread.status === 'open').length);
  const pinsHidden = useCommentPins((s) => s.hidden);
  const viewOnly = !canComment();
  return (
    <span data-comment-button="" className="inline-flex items-center">
      <TipButton
        tip={viewOnly ? VIEW_ONLY_COMMENTS : on ? 'Done commenting' : 'Comment'}
        shortcut={viewOnly ? undefined : 'C'}
        side="top"
        size="lg"
        square
        pressed={on}
        disabled={viewOnly}
        aria-label="Comment"
        onClick={() => setCommenting(!on)}
      >
        <MessageCircle {...ICON} fill={on ? 'currentColor' : 'none'} />
      </TipButton>
      {viewOnly ? null : (
        <ChromeMenu
          side="top"
          align="end"
          tip={{ label: 'More comment options', side: 'top' }}
          trigger={
            <ChromeButton size="lg" aria-label="More comment options" className="w-4 px-0">
              <ChevronDown className="size-3" />
            </ChromeButton>
          }
        >
          <ChromeMenuItem shortcut={!listOpen && open > 0 ? open.toLocaleString() : undefined} onSelect={() => useComments.getState().setListOpen(!listOpen)}>
            {listOpen ? 'Hide comments' : 'Show all comments'}
            {!listOpen && open > 0 ? <span className="sr-only">, {open.toLocaleString()} open</span> : null}
          </ChromeMenuItem>
          <ChromeMenuItem disabled={on} reason="Pins always show in comment mode." onSelect={() => useCommentPins.getState().setHidden(!pinsHidden)}>
            {pinsHidden && !on ? 'Show comment pins' : 'Hide comment pins'}
          </ChromeMenuItem>
        </ChromeMenu>
      )}
    </span>
  );
}

/** The Ask field: one line that grows into the composer while focused. */
function AskField(): ReactNode {
  const name = useAgent((s) => s.status.name);
  const busy = useAgent((s) => s.status.busy);
  const selected = useView((s) => s.selection.length);
  const onSlide = useView((s) => s.current !== null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [focused, setFocused] = useState(false);

  const send = async (): Promise<void> => {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    try {
      // The draft stays when the words are refused or the send fails, so the person can try again.
      const result = await sendToAgent(message);
      if (result && result.status !== 'failed') setText('');
    } finally {
      setSending(false);
    }
  };

  const open = focused || text.length > 0;
  return (
    <form
      className={cn('flex h-8 shrink-0 items-center gap-1 rounded-[8px] bg-chrome-field pl-2.5 pr-1 transition-[width] duration-150', open ? 'w-64' : 'w-[100px]')}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {busy ? <Loader2 className="size-4 shrink-0 animate-spin text-chrome-muted" aria-label={`${name} is working`} /> : null}
      <input
        value={text}
        aria-label={`Ask ${name}`}
        placeholder={open ? (selected ? `Ask ${name} about the selection…` : onSlide ? `Ask ${name} to change this slide…` : `Ask ${name} to make some slides…`) : `Ask ${name}`}
        className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-chrome-fg outline-none placeholder:text-chrome-muted"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !isComposingKey(event.nativeEvent)) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
      {open ? (
        <button
          type="submit"
          aria-label="Send"
          disabled={!text.trim() || sending}
          className="flex size-6 shrink-0 items-center justify-center rounded-full bg-chrome-fg text-chrome outline-none disabled:opacity-30"
        >
          {sending ? <Loader2 className="size-3.5 animate-spin" /> : <ArrowUp className="size-3.5" strokeWidth={2} />}
        </button>
      ) : null}
    </form>
  );
}

/** Props of {@link FootToolbar}. */
export interface FootToolbarProps {
  /** Show the tools that change the slide (an editor who can change it). */
  editing: boolean;
  /** Show the Ask field. */
  ask: boolean;
  /** Show Comment (this viewer may comment). */
  comment?: boolean;
  /** Why the insert tools can't be used yet (they show disabled), if they can't. */
  insertBlocked?: string;
}

/**
 * The insert tools, unavailable with the reason as their tip. They stay
 * focusable and take the pointer, so hovering or tabbing to one tells why.
 */
function BlockedInsert({ reason }: { reason: string }): ReactNode {
  const reasonId = useId();
  const tools: [string, ReactNode][] = [
    ['Text', <Type key="t" {...ICON} />],
    ['Media', <Images key="i" {...ICON} />],
    ['Table', <Table key="tb" {...ICON} />],
    ['Shapes', <Shapes key="s" {...ICON} />],
  ];
  return (
    <>
      <span id={reasonId} hidden>
        {reason}
      </span>
      {tools.map(([label, icon]) => (
        <Tip key={label} label={`${label}. ${reason}`} side="top">
          <ChromeButton
            size="lg"
            square
            aria-label={label}
            aria-disabled
            aria-describedby={reasonId}
            className="opacity-40 hover:bg-transparent"
          >
            {icon}
          </ChromeButton>
        </Tip>
      ))}
    </>
  );
}

/** The toolbar (the caller places it). */
export function FootToolbar({ editing, ask, comment = false, insertBlocked }: FootToolbarProps): ReactNode {
  const tool = useView((s) => s.tool);
  const view = useView.getState;
  if (!editing && !ask && !comment) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (isComposingKey(event.nativeEvent) || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isTextField(event.target)) return;
    if (document.querySelector('[role="menu"], [role="listbox"]')) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])')].filter(
      (button) => !button.closest('form'),
    );
    const active = document.activeElement;
    const index = active instanceof HTMLButtonElement ? buttons.indexOf(active) : -1;
    const next = getToolbarKeyTarget(event.key, index, buttons.length);
    if (next === null) return;
    event.preventDefault();
    buttons[next]?.focus();
  };

  return (
    <Card role="toolbar" aria-label={editing ? 'Insert' : ask ? 'Ask' : 'Comment'} className="max-w-full gap-1 p-1" onKeyDown={onKeyDown}>
      {editing && insertBlocked ? <BlockedInsert reason={insertBlocked} /> : null}
      {editing && !insertBlocked ? (
        <>
          <Tip label="Text" shortcut="T" side="top">
            <ChromeButton size="lg" square pressed={tool === 'text'} aria-label="Text" onClick={() => view().setTool(tool === 'text' ? 'select' : 'text')}>
              <Type {...ICON} />
            </ChromeButton>
          </Tip>
          <MediaMenu />
          <Tip label="Table" side="top">
            <ChromeButton size="lg" square aria-label="Table" onClick={() => useUi.getState().open('table')}>
              <Table {...ICON} />
            </ChromeButton>
          </Tip>
          <ShapesMenu />
        </>
      ) : null}
      {(ask || comment) && editing ? <ChromeDivider className="mx-0" /> : null}
      {comment ? <CommentButton /> : null}
      {ask ? <AskField /> : null}
    </Card>
  );
}
