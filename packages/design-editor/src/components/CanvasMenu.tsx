/**
 * The canvas context menu (right-click): edit actions for the selected
 * elements, artboards or notes, with their shortcuts.
 */

import { ContextMenu } from '@base-ui/react/context-menu';
import { useMemo, type ReactElement } from 'react';
import { cn, toast } from '@openartifactsai/ui';
import { commitTextEdit, KEEP_TEXT_EDIT } from '../services/text-edit.ts';
import { boardsOnPage, notesOnPage, unlockedObjects } from '@openartifactsai/design-core';
import { useDocument } from '../state/document.ts';
import { useView, type Selection } from '../state/view.ts';
import {
  deleteSelection,
  detachSelection,
  detachSelectionRefusal,
  duplicateSelection,
  flipSelection,
  groupSelectedNotes,
  noteGroupingFor,
  noteGroupMenu,
  renameBoardOnCanvas,
  selectAllSiblings,
  selectionIsPositioned,
  wrapSelection,
} from '../services/commands.ts';
import { canPasteHere, copyToSystem, menuPasteRefusal, pasteFromSystem, pasteHere, pasteIntoLocked } from '../services/clipboard.ts';
import { toggleSelectionLock, useDeleteLockedWhy, useSelectionLock } from '../services/locks.ts';
import { LOCKED_REASON, UNLOCKABLE_REASON } from '../lib/locks.ts';
import { canCaptureSelection, canCopyAs, copyAs } from '../services/capture.ts';
import { armScale } from '../services/scale.ts';
import { swapSelectionPaint } from '../services/paint.ts';
import { copyProperties, copyPropertiesRefusal, pasteProperties, pastePropertiesRefusal } from '../services/properties.ts';
import { StackingItems } from './StackingItems.tsx';
import { OTHERS_CURSORS, toggleOthersCursors, useOthersCursors } from '../services/others-cursors.ts';
import { usePresence } from '../services/presence.ts';
import { TableSubmenu } from './TableMenu.tsx';
import { selectedTable } from '../services/table.ts';
import { ChromeMenuItem, ChromeMenuSeparator, ChromeSubmenu, menuFit, POPUP } from '@openartifactsai/editor-kit/react';
import { canMoveToPage, moveSelectionToPage, newPageRefusal, otherPages, tidyApplies, tidyRefusal, tidySelection } from '../services/arrange.ts';
import { groupSelection, ungroupMenuRefusal, ungroupSelection } from '../services/structure.ts';
import { resolveElement } from '@openartifactsai/dc';
import { templateOf } from '../services/agent.ts';
import { describeElement } from '../lib/outline.ts';

/** Said when Cut wrote an open text box's words instead of cutting. */
export const CUT_AGAIN = 'Text updated. Use Cut again to cut the selection.';

/** Why a piece's Rename is off. */
const LOOSE_PIECE_RENAME = 'A loose piece shows no title on the canvas. Rename it in Layers.';

/** Wraps the canvas root, which becomes the menu's trigger. */
export function CanvasMenu({ children }: { children: ReactElement<Record<string, unknown>> }) {
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger render={children} />
      <ContextMenu.Portal>
        <ContextMenu.Positioner className="z-[1000]">
          <MenuPopup />
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

function MenuPopup() {
  const selection = useView((s) => s.selection);
  // Read when it opens: the layer names come from the artboard file.
  const sources = useDocument((s) => s.boards);
  const title = useMemo(() => menuTitle(selection), [selection, sources]);
  // Opened from a layer while a text box is open, the menu keeps it open: choosing an item writes its words first.
  const writeText = (event: { target: EventTarget }) => {
    if ((event.target as Element).closest?.('[role="menuitem"]:not([aria-haspopup])')) commitTextEdit();
  };
  return (
    <ContextMenu.Popup
      className={cn(POPUP, 'min-w-[220px]')}
      style={menuFit()}
      aria-label={title}
      {...{ [KEEP_TEXT_EDIT]: '' }}
      onClickCapture={writeText}
      onKeyDownCapture={(event) => {
        if (event.key === 'Enter' || event.key === ' ') writeText(event);
      }}
    >
      <MenuItems />
    </ContextMenu.Popup>
  );
}

/** What the menu is called: the element's layer name, or what kind of thing it acts on. */
export function menuTitle(selection: Selection): string {
  if (selection.kind === 'elements' && selection.items[0]) {
    const item = selection.items[0];
    const source = useDocument.getState().boards[selection.board]?.source;
    const element = source ? resolveElement(templateOf(source), item.tid, item.path) : null;
    if (element) return `${describeElement(element).name} actions`;
  }
  return selection.kind === 'none' ? 'Canvas actions' : 'Object actions';
}

function MenuItems() {
  const selection = useView((s) => s.selection);
  // A text box open as the menu opened: its words are written as an item is chosen, and Cut waits for the next try.
  const typing = useView((s) => s.textEdit !== null);
  const readOnly = useDocument((s) => s.readOnly);
  // Other viewers here (not the agent): their cursors can be hidden.
  const othersHere = usePresence((s) => s.peers.length > 0);
  const cursorsShown = useOthersCursors((s) => s.shown);
  const elements = selection.kind === 'elements' && selection.items.length > 0;
  const objects = selection.kind === 'objects' && selection.boards.length + selection.notes.length > 0;
  const here = canPasteHere();
  const lock = useSelectionLock();
  // Changes that move, resize, delete or restructure locked things are disabled.
  const lockedWhy = lock.locked ? LOCKED_REASON : undefined;
  // Delete skips locked artboards and notes; it is off only when all are locked.
  const deleteLocked = useDeleteLockedWhy() ?? undefined;
  const pasteLocked = pasteIntoLocked();
  const pasteOff = pasteLocked ? LOCKED_REASON : menuPasteRefusal();
  const mixed = selection.kind === 'mixed';

  const selectAll = () => {
    if (elements) {
      selectAllSiblings();
      return;
    }
    const { canvas } = useDocument.getState();
    const { page, screen } = useView.getState();
    if (screen) return;
    const free = unlockedObjects(canvas, boardsOnPage(canvas, page), notesOnPage(canvas, page));
    useView.getState().select({ kind: 'objects', boards: free.boards, notes: free.notes });
  };

  const paste = (
    <>
      <ChromeMenuItem shortcut="⌘V" disabled={readOnly || Boolean(pasteOff)} title={pasteOff ?? undefined} onSelect={() => void pasteFromSystem(true)}>
        Paste
      </ChromeMenuItem>
      {here ? (
        <ChromeMenuItem disabled={readOnly} onSelect={() => void pasteHere()}>
          Paste here
        </ChromeMenuItem>
      ) : null}
    </>
  );

  const copyWhy = copyPropertiesRefusal();
  const pasteWhy = pastePropertiesRefusal();
  const propertyItems = (
    <>
      <ChromeMenuItem shortcut="⌥⌘C" disabled={readOnly || Boolean(copyWhy)} title={copyWhy ?? undefined} onSelect={copyProperties}>
        Copy properties
      </ChromeMenuItem>
      <ChromeMenuItem shortcut="⌥⌘V" disabled={readOnly || Boolean(pasteWhy)} title={pasteWhy ?? undefined} onSelect={pasteProperties}>
        Paste properties
      </ChromeMenuItem>
    </>
  );

  // Elements of several artboards with or without canvas objects: what
  // each file does for its own part, as one undo step.
  if (mixed) {
    const blockedMixed = readOnly || Boolean(lockedWhy);
    return (
      <>
        {paste}
        <ChromeMenuItem shortcut="⌘D" disabled={readOnly} onSelect={duplicateSelection}>
          Duplicate
        </ChromeMenuItem>
        <ChromeMenuItem shortcut="⌘L" disabled={readOnly || !lock.lockable} title={lock.lockable ? undefined : UNLOCKABLE_REASON} onSelect={toggleSelectionLock}>
          {lock.next === false ? 'Unlock' : 'Lock'}
        </ChromeMenuItem>
        <ChromeMenuSeparator />
        {propertyItems}
        <ChromeMenuSeparator />
        <StackingItems disabled={blockedMixed} reason={lockedWhy} />
        <ChromeMenuItem shortcut="⇧H" disabled={blockedMixed} title={lockedWhy} onSelect={() => flipSelection('x')}>
          Flip horizontal
        </ChromeMenuItem>
        <ChromeMenuItem shortcut="⇧V" disabled={blockedMixed} title={lockedWhy} onSelect={() => flipSelection('y')}>
          Flip vertical
        </ChromeMenuItem>
        <ChromeMenuSeparator />
        <ChromeMenuItem shortcut="⌫" danger disabled={readOnly || Boolean(deleteLocked)} title={deleteLocked} onSelect={deleteSelection}>
          Delete
        </ChromeMenuItem>
      </>
    );
  }

  if (!elements && !objects) {
    return (
      <>
        {paste}
        <ChromeMenuItem shortcut="⌘A" onSelect={selectAll}>
          Select all
        </ChromeMenuItem>
        {othersHere || !cursorsShown ? (
          <>
            <ChromeMenuSeparator />
            <ChromeMenuItem checked={cursorsShown} onSelect={toggleOthersCursors}>
              {OTHERS_CURSORS.item}
            </ChromeMenuItem>
          </>
        ) : null}
      </>
    );
  }

  const copyAsItems = canCopyAs() ? (
    <>
      {(['png', 'svg', 'html'] as const).map((format) => (
        <ChromeMenuItem key={format} shortcut={format === 'png' ? '⇧⌘C' : undefined} disabled={!canCaptureSelection()} onSelect={() => void copyAs(format)}>
          {`Copy as ${format.toUpperCase()}`}
        </ChromeMenuItem>
      ))}
    </>
  ) : null;

  const positioned = elements && selectionIsPositioned();
  const detachable = elements && detachSelectionRefusal() === null;
  // Canvas notes group among themselves; the menu offers only what applies.
  const noteGroup = objects ? noteGroupMenu() : { shown: false, why: null };
  const canGroupNotes = noteGroup.shown;
  const canUngroupNotes = objects && noteGroupingFor('ungroup');
  // Locked artboards and notes stay in place when restacking; with all of them locked there is nothing to do.
  const free = selection.kind === 'objects' ? unlockedObjects(useDocument.getState().canvas, selection.boards, selection.notes) : null;
  const objectsLocked = objects && free !== null && !free.boards.length && !free.notes.length;
  const blocked = readOnly || Boolean(lockedWhy);
  // One artboard: its title can be renamed in place. A piece has no title on the canvas: the layers list renames it.
  const loneBoard = selection.kind === 'objects' && selection.boards.length === 1 && selection.notes.length === 0 ? selection.boards[0]! : null;
  const loosePiece = loneBoard !== null && Boolean(useDocument.getState().canvas.boards[loneBoard]?.frameless);
  // With an unlocked artboard selected, restacking and moving to another page share a Move submenu.
  const movable = objects && !readOnly && canMoveToPage();
  const newPageWhy = movable ? newPageRefusal() : null;
  const tidyWhy = objects ? tidyRefusal() : null;
  // One table cell: its rows and columns.
  const table = elements ? selectedTable() : null;
  return (
    <>
      <ChromeMenuItem shortcut="⌘X" disabled={readOnly || Boolean(lockedWhy)} title={lockedWhy} onSelect={() => (typing ? toast.add({ title: CUT_AGAIN }) : copyToSystem(true))}>
        Cut
      </ChromeMenuItem>
      <ChromeMenuItem shortcut="⌘C" onSelect={() => copyToSystem(false)}>
        Copy
      </ChromeMenuItem>
      {paste}
      <ChromeMenuItem shortcut="⌘D" disabled={readOnly} onSelect={duplicateSelection}>
        Duplicate
      </ChromeMenuItem>
      <ChromeMenuItem shortcut="⌘L" disabled={readOnly || !lock.lockable} title={lock.lockable ? undefined : UNLOCKABLE_REASON} onSelect={toggleSelectionLock}>
        {lock.next === false ? 'Unlock' : 'Lock'}
      </ChromeMenuItem>
      {loneBoard ? (
        <>
          <ChromeMenuSeparator />
          <ChromeMenuItem disabled={readOnly || loosePiece} title={loosePiece ? LOOSE_PIECE_RENAME : undefined} onSelect={() => renameBoardOnCanvas(loneBoard)}>
            Rename
          </ChromeMenuItem>
        </>
      ) : null}
      {copyAsItems || elements ? <ChromeMenuSeparator /> : null}
      {copyAsItems}
      {objects ? (
        <>
          <ChromeMenuSeparator />
          {propertyItems}
          <ChromeMenuSeparator />
          {movable ? (
            <ChromeSubmenu label="Move">
              <StackingItems disabled={readOnly || objectsLocked} reason={objectsLocked ? LOCKED_REASON : undefined} />
              <ChromeMenuItem disabled={readOnly || Boolean(newPageWhy)} title={newPageWhy ?? undefined} onSelect={() => moveSelectionToPage(null)}>
                To a new page
              </ChromeMenuItem>
              {otherPages().map((page) => (
                <ChromeMenuItem key={page.id} disabled={readOnly} onSelect={() => moveSelectionToPage(page.id)}>
                  {`To “${page.name}”`}
                </ChromeMenuItem>
              ))}
            </ChromeSubmenu>
          ) : (
            <StackingItems disabled={readOnly || objectsLocked} reason={objectsLocked ? LOCKED_REASON : undefined} />
          )}
          {tidyApplies() ? (
            <ChromeMenuItem disabled={readOnly || Boolean(tidyWhy)} title={tidyWhy ?? undefined} onSelect={tidySelection}>
              Tidy up
            </ChromeMenuItem>
          ) : null}
          <ChromeMenuItem shortcut="⇧X" disabled={readOnly} onSelect={swapSelectionPaint}>
            Swap fill and stroke
          </ChromeMenuItem>
        </>
      ) : null}
      {objects && (canGroupNotes || canUngroupNotes) ? (
        <>
          <ChromeMenuSeparator />
          {canGroupNotes ? (
            <ChromeMenuItem shortcut="⌘G" disabled={readOnly || Boolean(lockedWhy) || noteGroup.why !== null} title={lockedWhy ?? noteGroup.why ?? undefined} onSelect={() => groupSelectedNotes('group')}>
              Group
            </ChromeMenuItem>
          ) : null}
          {canUngroupNotes ? (
            <ChromeMenuItem shortcut="⇧⌘G" disabled={readOnly || Boolean(lockedWhy)} title={lockedWhy} onSelect={() => groupSelectedNotes('ungroup')}>
              Ungroup
            </ChromeMenuItem>
          ) : null}
        </>
      ) : null}
      {elements ? (
        <>
          {propertyItems}
          {table ? (
            <>
              <ChromeMenuSeparator />
              <TableSubmenu commands={table.commands} header={table.header} disabled={blocked} />
            </>
          ) : null}
          <ChromeMenuSeparator />
          <ChromeMenuItem shortcut="⇧X" disabled={readOnly} onSelect={swapSelectionPaint}>
            Swap fill and stroke
          </ChromeMenuItem>
          <ChromeMenuSeparator />
          <StackingItems disabled={blocked} reason={lockedWhy} flow={!positioned} />
          <ChromeMenuSeparator />
          <ChromeMenuItem shortcut="⌘G" disabled={blocked} title={lockedWhy} onSelect={groupSelection}>
            Group
          </ChromeMenuItem>
          {ungroupMenuRefusal() === null ? (
            <ChromeMenuItem shortcut="⇧⌘G" disabled={blocked} title={lockedWhy} onSelect={ungroupSelection}>
              Ungroup
            </ChromeMenuItem>
          ) : null}
          <ChromeMenuItem shortcut="K" disabled={blocked} title={lockedWhy} onSelect={armScale}>
            Scale…
          </ChromeMenuItem>
          <ChromeMenuItem shortcut="⇧H" disabled={blocked} title={lockedWhy} onSelect={() => flipSelection('x')}>
            Flip horizontal
          </ChromeMenuItem>
          <ChromeMenuItem shortcut="⇧V" disabled={blocked} title={lockedWhy} onSelect={() => flipSelection('y')}>
            Flip vertical
          </ChromeMenuItem>
          <ChromeMenuSeparator />
          {detachable ? (
            <ChromeMenuItem disabled={blocked} title={lockedWhy} onSelect={() => void detachSelection()}>
              Detach instance
            </ChromeMenuItem>
          ) : null}
          <ChromeMenuItem shortcut="⇧A" disabled={blocked} title={lockedWhy} onSelect={() => wrapSelection('flex')}>
            Wrap in flex
          </ChromeMenuItem>
          <ChromeMenuItem disabled={blocked} title={lockedWhy} onSelect={() => wrapSelection('grid')}>
            Wrap in grid
          </ChromeMenuItem>
          <ChromeMenuItem shortcut="⌘A" onSelect={selectAll}>
            Select all
          </ChromeMenuItem>
        </>
      ) : null}
      <ChromeMenuSeparator />
      <ChromeMenuItem shortcut="⌫" danger disabled={readOnly || Boolean(deleteLocked)} title={deleteLocked} onSelect={deleteSelection}>
        Delete
      </ChromeMenuItem>
    </>
  );
}
