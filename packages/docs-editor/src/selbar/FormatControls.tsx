/** The selection toolbar's formatting: text style and size, marks, colour and highlight, lists, spacing, alignment and indent, and link. */
import { ChromeButton, ChromeMenu, ChromeMenuItem, ChromeMenuLabel, ChromeMenuSeparator, type ChromeSide, ToolButton } from '@openartifactsai/editor-kit/react';
import {
  Bold,
  ChevronDown,
  Code,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Strikethrough,
  Underline,
} from 'lucide-react';
import type { Command } from 'prosemirror-state';
import { announce } from '@openartifactsai/editor-kit';
import { type ReactNode, useRef } from 'react';
import {
  type BlockStyle,
  type ListKind,
  indent,
  outdent,
  setBlockStyle,
  setHighlight,
  setTextColor,
  toggleBold,
  toggleCode,
  toggleItalic,
  toggleList,
  toggleStrike,
  toggleUnderline,
} from '../editor/commands.ts';
import { type FormatState, currentView, runOnEditor, useEditor } from '../editor/format.ts';
import type { HighlightColor, TextColor } from '../editor/schema.ts';
import { ColorItems } from '../tables/CellMenu.tsx';
import { openCustomFill } from '../tables/CustomFill.tsx';
import { cellMenu } from '../tables/table-menu.ts';
import { colorMenuLabel, DEFAULT_TEXT_ROW, HIGHLIGHT_OFF, HIGHLIGHT_ROWS, TEXT_COLOR_ROWS } from './colors.ts';
import { formatChord } from './chords.ts';
import { startLinkEdit } from './links.ts';
import { copyPlaceLink } from './place-link.ts';
import { AlignMenu, SpacingMenu, StyleMenu, UnderlineControls } from './StyleControls.tsx';

const ICON = { className: 'size-4', strokeWidth: 1.75 } as const;

const MARKS: ReadonlyArray<{ key: 'bold' | 'italic' | 'underline' | 'strike' | 'code'; label: string; chord: string; icon: ReactNode; command: Command }> = [
  { key: 'bold', label: 'Bold', chord: 'Mod-b', icon: <Bold {...ICON} />, command: toggleBold },
  { key: 'italic', label: 'Italic', chord: 'Mod-i', icon: <Italic {...ICON} />, command: toggleItalic },
  { key: 'underline', label: 'Underline', chord: 'Mod-u', icon: <Underline {...ICON} />, command: toggleUnderline },
  { key: 'strike', label: 'Strikethrough', chord: 'Mod-Shift-s', icon: <Strikethrough {...ICON} />, command: toggleStrike },
  { key: 'code', label: 'Code', chord: 'Mod-e', icon: <Code {...ICON} />, command: toggleCode },
];

const LISTS: ReadonlyArray<{ kind: ListKind; label: string; chord: string; Icon: typeof List }> = [
  { kind: 'bullet', label: 'Bulleted list', chord: 'Mod-Shift-8', Icon: List },
  { kind: 'ordered', label: 'Numbered list', chord: 'Mod-Shift-7', Icon: ListOrdered },
  { kind: 'check', label: 'Checklist', chord: 'Mod-Shift-9', Icon: ListTodo },
];

/** Which of the bar's menus is open, so the bar stays while the editor has lost the focus to it. */
export interface MenuHold {
  onMenu(name: string, open: boolean): void;
  side: ChromeSide;
}

const run = (command: Command) => () => void runOnEditor(command);

function ColorSwatch({ color }: { color: TextColor | null }): ReactNode {
  return (
    <span aria-hidden="true" className="text-[14px] font-semibold leading-none" style={{ color: color ? `var(--doc-text-${color})` : 'var(--doc-text)' }}>
      A
    </span>
  );
}

function HighlightSwatch({ color }: { color: HighlightColor | null }): ReactNode {
  const fill = color === null ? 'transparent' : color === 'yellow' ? 'var(--doc-mark)' : `var(--doc-mark-${color})`;
  return <span aria-hidden="true" className="block size-3.5 rounded-[3px] ring-1 ring-inset ring-chrome-line" style={{ background: fill }} />;
}

/** Runs a colour choice and says what it set; choosing what the words already have does nothing. */
const choose = (command: Command, said: string, already: boolean) => () => {
  if (!already && runOnEditor(command)) announce(said);
};

/** The cell colours, first in the menu while the selection is in a table. */
function CellColors(): ReactNode {
  const state = useEditor(hold => hold.state);
  const model = state ? cellMenu(state, announce) : null;
  if (!model) return null;
  return (
    <>
      <ChromeMenuLabel>Cell</ChromeMenuLabel>
      <ColorItems
        current={model.color.current}
        onPick={value => {
          const view = currentView();
          if (view) model.color.pick(view, value);
        }}
        onCustom={() => {
          const view = currentView();
          if (view) openCustomFill(view, null, model.color.current, value => model.color.pick(view, value));
        }}
      />
      <ChromeMenuSeparator />
    </>
  );
}

function ColorMenu({ format, hold }: { format: FormatState; hold: MenuHold }): ReactNode {
  const on = format.highlight || format.textColor !== null;
  const label = colorMenuLabel(format.inTable);
  return (
    <ChromeMenu
      tip={{ label, side: hold.side }}
      onOpenChange={open => hold.onMenu('color', open)}
      trigger={
        <ChromeButton aria-label={label} pressed={on} className="gap-0 pl-1.5 pr-0.5">
          <Highlighter {...ICON} />
          <ChevronDown className="size-3.5 shrink-0 text-chrome-muted" strokeWidth={1.5} />
        </ChromeButton>
      }
    >
      {format.inTable ? <CellColors /> : null}
      <ChromeMenuLabel>Text</ChromeMenuLabel>
      <ChromeMenuItem
        icon={<ColorSwatch color={null} />}
        checked={format.textColor === null}
        onSelect={choose(setTextColor(null), DEFAULT_TEXT_ROW.said, format.textColor === null)}
      >
        {DEFAULT_TEXT_ROW.label}
      </ChromeMenuItem>
      {TEXT_COLOR_ROWS.map(row => (
        <ChromeMenuItem key={row.key} icon={<ColorSwatch color={row.key} />} checked={format.textColor === row.key} onSelect={choose(setTextColor(row.key), row.said, format.textColor === row.key)}>
          {row.label}
        </ChromeMenuItem>
      ))}
      <ChromeMenuSeparator />
      <ChromeMenuLabel>Highlight</ChromeMenuLabel>
      <ChromeMenuItem icon={<HighlightSwatch color={null} />} checked={!format.highlight} onSelect={choose(setHighlight(null), HIGHLIGHT_OFF, !format.highlight)}>
        No highlight
      </ChromeMenuItem>
      {HIGHLIGHT_ROWS.map(row => (
        <ChromeMenuItem
          key={row.key}
          icon={<HighlightSwatch color={row.key} />}
          checked={format.highlightColor === row.key}
         
          onSelect={choose(setHighlight(row.key), row.said, format.highlightColor === row.key)}
        >
          {row.label}
        </ChromeMenuItem>
      ))}
    </ChromeMenu>
  );
}

function ListMenu({ format, hold }: { format: FormatState; hold: MenuHold }): ReactNode {
  const Icon = LISTS.find(item => item.kind === format.list)?.Icon ?? List;
  return (
    <ChromeMenu
      tip={{ label: 'List', side: hold.side }}
      onOpenChange={open => hold.onMenu('list', open)}
      trigger={
        <ChromeButton aria-label="List" pressed={format.list !== null} className="gap-0 pl-1.5 pr-0.5">
          <Icon {...ICON} />
          <ChevronDown className="size-3.5 shrink-0 text-chrome-muted" strokeWidth={1.5} />
        </ChromeButton>
      }
    >
      {LISTS.map(({ kind, label, chord, Icon: ItemIcon }) => (
        <ChromeMenuItem key={kind} icon={<ItemIcon className="size-4" strokeWidth={1.75} />} checked={format.list === kind} shortcut={formatChord(chord)} onSelect={run(toggleList(kind))}>
          {label}
        </ChromeMenuItem>
      ))}
    </ChromeMenu>
  );
}

export interface FormatControlsProps {
  format: FormatState;
  hold: MenuHold;
  /** The selection touches a list item: indenting applies. */
  inList: boolean;
  canIndent: boolean;
  canOutdent: boolean;
  /** Divider drawn before each group but the first. */
  divider: ReactNode;
}

/** Text style (not in a table), the marks and colour, the list kind, spacing and alignment, and the link. */
export function FormatControls({ format, hold, inList, canIndent, canOutdent, divider }: FormatControlsProps): ReactNode {
  const mark = (key: (typeof MARKS)[number]['key']) => {
    const item = MARKS.find(each => each.key === key)!;
    return (
      <ToolButton
        key={key}
        size="md"
        tipSide={hold.side}
        label={item.label}
        shortcut={formatChord(item.chord)}
        icon={item.icon}
        pressed={format[key]}
        onClick={run(item.command)}
      />
    );
  };
  return (
    <>
      {!format.inTable ? (
        <>
          <StyleMenu format={format} hold={hold} />
          {divider}
        </>
      ) : null}
      {mark('bold')}
      {mark('italic')}
      <UnderlineControls format={format} hold={hold} />
      {mark('code')}
      <ColorMenu format={format} hold={hold} />
      {divider}
      <ListMenu format={format} hold={hold} />
      <SpacingMenu hold={hold} />
      <AlignMenu hold={hold} inList={inList} canIndent={canIndent} canOutdent={canOutdent} listIndent={indent} listOutdent={outdent} />
      {divider}
      <LinkControls format={format} hold={hold} />
    </>
  );
}

/** Link, with its options beside it: add or edit the link, or copy a link to the selected words. */
function LinkControls({ format, hold }: { format: FormatState; hold: MenuHold }): ReactNode {
  const tab = useEditor(state => state.tab);
  // The link box opens once the menu has closed: the menu would take the focus back from it.
  const openBox = useRef(false);
  const label = 'Link options';
  return (
    <span className="inline-flex items-center">
      <ToolButton size="md" tipSide={hold.side} label="Link" shortcut={formatChord('Mod-k')} icon={<Link2 {...ICON} />} pressed={format.link !== null} onClick={() => void startLinkEdit()} />
      <ChromeMenu
        tip={{ label, side: hold.side }}
        onOpenChange={open => {
          if (open) openBox.current = false;
          hold.onMenu('link', open);
        }}
        onClosed={() => {
          if (!openBox.current) return;
          openBox.current = false;
          void startLinkEdit();
        }}
        trigger={
          <ChromeButton aria-label={label} className="-ml-1 w-4 px-0" data-testid="selbar-link-options">
            <ChevronDown className="size-3.5 shrink-0 text-chrome-muted" strokeWidth={1.5} />
          </ChromeButton>
        }
      >
        <ChromeMenuItem
          icon={<Link2 {...ICON} />}
          shortcut={formatChord('Mod-k')}
          onSelect={() => {
            openBox.current = true;
          }}
        >
          {format.link !== null ? 'Edit link' : 'Add link'}
        </ChromeMenuItem>
        <ChromeMenuItem icon={<Link {...ICON} />} shortcut={formatChord('Mod-Alt-l')} disabled={!tab} onSelect={() => void copyPlaceLink()}>
          Copy link to selection
        </ChromeMenuItem>
      </ChromeMenu>
    </span>
  );
}
