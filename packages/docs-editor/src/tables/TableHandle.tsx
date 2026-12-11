/**
 * The handle left of the table under the pointer: dragged, it moves the whole table to where it is dropped (never into
 * a table); clicked, it opens the table's menu (comment on it, react to it, how it looks, delete it). Tables are the
 * only blocks with a handle, and only writers see it.
 */
import { announce } from '@openartifactsai/editor-kit';
import { ChromeMenuItem, ChromeMenuLabel, ChromeMenuSeparator, Tip } from '@openartifactsai/editor-kit/react';
import type { Node as PMNode } from 'prosemirror-model';
import { NodeSelection, Plugin } from 'prosemirror-state';
import { CellSelection, TableMap } from 'prosemirror-tables';
import type { EditorView } from 'prosemirror-view';
import { type DragEvent as ReactDragEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { type SelectionActionKey, useSelectionActions } from '../app/selection-actions.ts';
import { useEditor } from '../editor/format.ts';
import { droppingTableInTable, isTable } from '../editor/schema.ts';
import { suggestingNow } from '../suggest/mode.ts';
import { AnchoredMenu } from './AnchoredMenu.tsx';
import { type FindTable, type LookContext, tableLookRows } from './table-look.ts';

/** The handle's side, as tables.css draws it. */
const HANDLE = 26;
/** The room between the handle and the table's left edge, where the row grips sit. */
const GAP = 18;
/** How far above or below a table the pointer may be and still be on it. */
const SLACK = 6;
/** How far right of a table the pointer may be and still be on it: over the bar that adds a column. */
const BESIDE = 24;
/** Where the pointer holds the table's picture while it is dragged. */
const GRAB = 24;

interface Hover {
  bid: string | null;
  pos: number;
  left: number;
  top: number;
}

const tableOf = (dom: Node | null): HTMLTableElement | null =>
  dom instanceof HTMLTableElement ? dom : dom instanceof HTMLElement ? dom.querySelector('table') : null;

/** The table level with `y` on screen, skipping those folded away, and where its handle goes. */
function hoverAt(view: EditorView, x: number, y: number): Hover | null {
  const page = view.dom.closest('.doc-page');
  if (!page) return null;
  const pageBox = page.getBoundingClientRect();
  // The handle stays in the scrolling pane: a table across the page starts in the margin beside the text.
  const paneLeft = (page.closest('[data-doc-scroll]')?.getBoundingClientRect().left ?? pageBox.left) - pageBox.left;
  let hit: Hover | null = null;
  view.state.doc.descendants((node, pos) => {
    if (hit || node.isTextblock || node.isAtom) return false;
    if (!isTable(node)) return true;
    const dom = view.nodeDOM(pos);
    const table = tableOf(dom);
    const box = table?.getBoundingClientRect();
    if (!table || !box || box.height === 0 || y < box.top - SLACK || y > box.bottom + SLACK) return false;
    // A table scrolled sideways keeps its handle by the part of it in sight.
    const frame = dom instanceof HTMLElement ? dom.getBoundingClientRect() : box;
    const edge = Math.max(box.left, frame.left);
    // From the handle to the bar beside the table's far side, which may reach past the text into the room beside it.
    if (x < edge - GAP - HANDLE || x > Math.min(box.right, frame.right) + BESIDE) return false;
    hit = {
      bid: typeof node.attrs.bid === 'string' ? node.attrs.bid : null,
      pos,
      left: Math.max(Math.min(0, paneLeft), edge - pageBox.left - GAP - HANDLE),
      top: box.top - pageBox.top,
    };
    return false;
  });
  return hit;
}

/** The table now: by its id, else what is still at its place. */
function resolveTable(doc: PMNode, hover: Hover): { node: PMNode; pos: number } | null {
  if (hover.bid) {
    let found: { node: PMNode; pos: number } | null = null;
    doc.descendants((node, pos) => {
      if (found || node.isTextblock) return false;
      if (!isTable(node) || node.attrs.bid !== hover.bid) return true;
      found = { node, pos };
      return false;
    });
    return found;
  }
  const node = hover.pos < doc.content.size ? doc.nodeAt(hover.pos) : null;
  return node && isTable(node) ? { node, pos: hover.pos } : null;
}

function selectTable(view: EditorView, table: { node: PMNode; pos: number }): void {
  const map = TableMap.get(table.node);
  const start = table.pos + 1;
  view.dispatch(view.state.tr.setSelection(CellSelection.create(view.state.doc, start + map.map[0]!, start + map.map[map.map.length - 1]!)));
  view.focus();
}

/** Starts the editor's own drag of the table, as a drag from inside the editor would: a drop moves it there. */
function startDrag(view: EditorView, table: { node: PMNode; pos: number }, event: ReactDragEvent): void {
  const selection = NodeSelection.create(view.state.doc, table.pos);
  const slice = selection.content();
  const { dom, text } = view.serializeForClipboard(slice);
  const data = event.dataTransfer;
  data.clearData();
  data.setData('text/html', dom.innerHTML);
  data.setData('text/plain', text);
  data.effectAllowed = 'copyMove';
  const picture = tableOf(view.nodeDOM(table.pos));
  if (picture) data.setDragImage(picture, GRAB, GRAB);
  // `node` is what a move deletes; the editor's own drags set it, though its type leaves it out.
  (view as unknown as { dragging: { slice: typeof slice; move: boolean; node: NodeSelection } }).dragging = { slice, move: true, node: selection };
}

/**
 * While a table is dragged, a drag over the room beside the text (where the pointer usually is, having picked the
 * table up by its handle) is passed on to the text level with it, so the drop bar shows between the blocks there and a
 * drop lands there. The drag ends at its drop or its end, whichever comes first; `ended` hears of it once.
 */
function followDrag(view: EditorView, ended: () => void): () => void {
  const doc = view.dom.ownerDocument;
  const scroller = view.dom.closest('[data-doc-scroll]') ?? doc;
  const pass = (event: Event) => {
    const drag = event as DragEvent;
    if (!view.dragging || !(drag.target instanceof Node) || view.dom.contains(drag.target)) return;
    const box = view.dom.getBoundingClientRect();
    if (box.width < 4) return;
    drag.preventDefault();
    drag.stopPropagation();
    const passed = new DragEvent(drag.type, {
      bubbles: true,
      cancelable: true,
      clientX: Math.min(Math.max(drag.clientX, box.left + 2), box.right - 2),
      clientY: drag.clientY,
      dataTransfer: drag.dataTransfer,
    });
    view.dom.dispatchEvent(passed);
    if (drag.type === 'drop') end();
  };
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    scroller.removeEventListener('dragover', pass, true);
    scroller.removeEventListener('drop', pass, true);
    doc.removeEventListener('drop', end);
    doc.removeEventListener('dragend', end, true);
    ended();
  };
  scroller.addEventListener('dragover', pass, true);
  scroller.addEventListener('drop', pass, true);
  // A drop on the text, after the editor has taken it; and the end of a drag let go anywhere.
  doc.addEventListener('drop', end);
  doc.addEventListener('dragend', end, true);
  return end;
}

/** A table dropped into a table is refused (the schema keeps the drop cursor out of tables too). */
export function tableDropPlugin(): Plugin {
  return new Plugin({
    props: {
      handleDrop(view, event) {
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        return !!at && droppingTableInTable(view, at.pos);
      },
    },
  });
}

/** Comment and React, as the selection toolbar offers them, for the whole table. */
const TABLE_ACTIONS: readonly SelectionActionKey[] = ['comment', 'react'];

/** How the table looks on the page now, for its menu's rows. */
function lookContext(view: EditorView, table: { node: PMNode; pos: number }): LookContext {
  const element = tableOf(view.nodeDOM(table.pos));
  const holder = element?.parentElement?.parentElement;
  const width = element?.getBoundingClientRect().width ?? 0;
  const text = holder?.getBoundingClientRect().width ?? 0;
  return {
    suggesting: suggestingNow(),
    topLevel: view.state.doc.resolve(table.pos).depth === 0,
    fillsText: text > 0 && width >= text - 2,
    startsRight: !!element && getComputedStyle(element).direction === 'rtl',
  };
}

/** The table's menu, opened from its handle. */
function TableMenu({ view, find, at, onClose }: { view: EditorView; find: FindTable; at: { left: number; top: number }; onClose(): void }): ReactNode {
  const actions = useSelectionActions(each => each.actions);
  useEditor(hold => hold.state);
  const table = find(view);
  if (!table) return null;
  const offered = TABLE_ACTIONS.flatMap(key => {
    const action = actions[key];
    return action ? [{ key, action }] : [];
  });
  const rows = tableLookRows(table.node, find, lookContext(view, table), announce);
  return (
    <AnchoredMenu left={at.left} top={at.top} open side="bottom" align="start" onClose={onClose}>
      {offered.map(({ key, action }) => {
        const Icon = action.icon;
        return (
          <ChromeMenuItem
            key={key}
            icon={<Icon className="size-4" />}
            onSelect={() => {
              const now = find(view);
              if (!now) return;
              selectTable(view, now);
              if (action.available()) action.run(view.dom);
            }}
          >
            {action.label}
          </ChromeMenuItem>
        );
      })}
      {rows.map(row => (
        <TableLookItem key={row.key} view={view} row={row} />
      ))}
      <ChromeMenuSeparator />
      <ChromeMenuItem
        danger
        onSelect={() => {
          const now = find(view);
          if (!now) return;
          view.dispatch(view.state.tr.delete(now.pos, now.pos + now.node.nodeSize).scrollIntoView());
          view.focus();
          announce('Table deleted');
        }}
      >
        Delete table
      </ChromeMenuItem>
    </AnchoredMenu>
  );
}

function TableLookItem({ view, row }: { view: EditorView; row: ReturnType<typeof tableLookRows>[number] }): ReactNode {
  return (
    <>
      {row.separated ? <ChromeMenuSeparator /> : null}
      {row.group ? <ChromeMenuLabel>{row.group}</ChromeMenuLabel> : null}
      <ChromeMenuItem checked={row.checked} disabled={row.disabledReason !== undefined} reason={row.disabledReason} onSelect={() => row.run(view)}>
        {row.label}
      </ChromeMenuItem>
    </>
  );
}

export function TableHandle(): ReactNode {
  const view = useEditor(state => state.view);
  const state = useEditor(hold => hold.state);
  const [hover, setHover] = useState<Hover | null>(null);
  const dragging = useRef(false);
  const stopPassing = useRef<(() => void) | null>(null);
  const menuOpen = useRef(false);
  const [held, setHeld] = useState(false);
  const [menu, setMenu] = useState<{ hover: Hover; left: number; top: number } | null>(null);

  useEffect(() => {
    const scroller = view?.dom.closest('[data-doc-scroll]');
    if (!view || !scroller) return undefined;
    let frame = 0;
    let pointer = { x: 0, y: 0 };
    const track = () => {
      frame = 0;
      if (!dragging.current && !menuOpen.current) setHover(hoverAt(view, pointer.x, pointer.y));
    };
    const move = (event: Event) => {
      const { clientX, clientY } = event as MouseEvent;
      pointer = { x: clientX, y: clientY };
      if (!frame) frame = requestAnimationFrame(track);
    };
    const leave = () => {
      if (!dragging.current && !menuOpen.current) setHover(null);
    };
    scroller.addEventListener('mousemove', move, { passive: true });
    scroller.addEventListener('mouseleave', leave);
    view.dom.addEventListener('keydown', leave);
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener('mousemove', move);
      scroller.removeEventListener('mouseleave', leave);
      view.dom.removeEventListener('keydown', leave);
    };
  }, [view]);

  useEffect(() => setHover(null), [view]);
  useEffect(() => () => stopPassing.current?.(), []);

  menuOpen.current = menu !== null;
  const opened = menu ? (
    <TableMenu
      view={view!}
      find={each => resolveTable(each.state.doc, menu.hover)}
      at={{ left: menu.left, top: menu.top }}
      onClose={() => {
        setMenu(null);
        requestAnimationFrame(() => {
          if (view && !view.isDestroyed && view.editable) view.focus();
        });
      }}
    />
  ) : null;
  if (!view || !state || !hover || !view.editable) return opened;
  const table = resolveTable(state.doc, hover);
  if (!table) return opened;
  return (
    <>
    <div className="absolute z-20" style={{ left: hover.left, top: hover.top }} data-table-handle="">
      <Tip label="More actions" side="left" disabled={held || menu !== null}>
        <button
          type="button"
          tabIndex={-1}
          draggable
          aria-label="More actions"
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          data-testid="table-more"
          className="table-handle"
          data-dragging={held || menu ? '' : undefined}
          onMouseDown={event => event.stopPropagation()}
          onClick={() => setMenu(menu ? null : { hover, left: hover.left, top: hover.top + 30 })}
          onDragStart={event => {
            const now = resolveTable(view.state.doc, hover);
            if (!now) {
              event.preventDefault();
              return;
            }
            dragging.current = true;
            setHeld(true);
            startDrag(view, now, event);
            stopPassing.current?.();
            stopPassing.current = followDrag(view, () => {
              stopPassing.current = null;
              dragging.current = false;
              setHeld(false);
              setHover(null);
            });
          }}
          onDragEnd={() => {
            stopPassing.current?.();
            // A drop has already cleared it; a drag let go elsewhere has not.
            view.dragging = null;
          }}
        />
      </Tip>
    </div>
    {opened}
    </>
  );
}
