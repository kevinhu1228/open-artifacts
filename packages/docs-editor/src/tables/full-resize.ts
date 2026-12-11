/**
 * The column edges of a table across the page. Its width is the page's, so dragging an edge trades width between the
 * two columns beside it (neither narrower than 48 px) and the table's last edge does not move. Let go, every column
 * keeps the width it is drawn at, in one change.
 */
import type { EditorState, Transaction } from 'prosemirror-state';
import { Plugin } from 'prosemirror-state';
import { TableMap, columnResizingPluginKey } from 'prosemirror-tables';
import type { EditorView } from 'prosemirror-view';
import { isTable } from '../editor/schema.ts';
import { AUTO_COLUMN } from './fit.ts';
import { commitWidths, drawnWidths } from './widths.ts';

interface Edge {
  /** The table's position. */
  pos: number;
  /** The column the edge is the right side of. */
  column: number;
  /** How many columns the table has. */
  columns: number;
}

/** The column edge whose handle is at the cell at `cellPos`, when its table is across the page. */
export function fullTableEdge(state: EditorState, cellPos: number): Edge | null {
  const { doc } = state;
  if (!Number.isInteger(cellPos) || cellPos < 0 || cellPos >= doc.content.size) return null;
  // A cell sits in a row, and the row in its table: the table opens two steps before the cell.
  const inRow = doc.resolve(cellPos);
  if (inRow.depth < 2) return null;
  const tablePos = inRow.before(inRow.depth - 1);
  const table = doc.nodeAt(tablePos);
  if (!table || !isTable(table) || table.attrs.align !== 'full') return null;
  const map = TableMap.get(table);
  const { right } = map.findCell(cellPos - tablePos - 1);
  return { pos: tablePos, column: right - 1, columns: map.width };
}

/** `widths` with the edge after `column` moved by `delta`, the width of the two columns beside it kept. */
export function tradeWidths(widths: readonly number[], column: number, delta: number): number[] {
  const left = widths[column];
  const right = widths[column + 1];
  if (left === undefined || right === undefined) return [...widths];
  const pair = left + right;
  const moved = Math.min(Math.max(left + delta, AUTO_COLUMN), pair - AUTO_COLUMN);
  return widths.map((width, index) => (index === column ? moved : index === column + 1 ? pair - moved : width));
}

const handleOf = (state: EditorState): number => columnResizingPluginKey.getState(state)?.activeHandle ?? -1;

/** Draws the table at `widths`, each column its share of the table's width as it is now. */
function drawShares(table: HTMLTableElement, widths: readonly number[]): void {
  const total = widths.reduce((all, width) => all + width, 0);
  table.querySelectorAll<HTMLElement>(':scope > colgroup > col').forEach((col, index) => {
    col.style.width = `${((widths[index] ?? 0) / total) * 100}%`;
  });
  table.setAttribute('data-resizing', '');
}

function startDrag(view: EditorView, edge: Edge, event: MouseEvent): boolean {
  const node = view.state.doc.nodeAt(edge.pos);
  const dom = view.nodeDOM(edge.pos);
  const table = dom instanceof HTMLElement ? dom.querySelector<HTMLTableElement>(':scope > table') : null;
  const drawn = node && table ? drawnWidths(view, edge.pos, node) : null;
  if (!table || !drawn || drawn.length !== edge.columns) return false;
  // The text may be drawn zoomed: widths are kept in its own pixels.
  const zoom = view.dom.offsetWidth > 0 ? view.dom.getBoundingClientRect().width / view.dom.offsetWidth : 1;
  const start = drawn.map(width => width / zoom);
  const from = event.clientX;
  let widths = start;
  const move = (next: MouseEvent) => {
    widths = tradeWidths(start, edge.column, (next.clientX - from) / zoom);
    drawShares(table, widths);
  };
  const end = () => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', end);
    table.removeAttribute('data-resizing');
    if (view.isDestroyed) return;
    commitWidths(view, edge.pos, widths.map(width => Math.max(AUTO_COLUMN, Math.round(width))));
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', end);
  return true;
}

export function fullTableResizePlugin(): Plugin {
  return new Plugin({
    // The last edge of a table across the page has no handle.
    appendTransaction(trs: readonly Transaction[], _before: EditorState, state: EditorState) {
      if (!trs.some(tr => tr.getMeta(columnResizingPluginKey) !== undefined)) return null;
      const edge = fullTableEdge(state, handleOf(state));
      return edge && edge.column >= edge.columns - 1 ? state.tr.setMeta(columnResizingPluginKey, { setHandle: -1 }) : null;
    },
    props: {
      handleDOMEvents: {
        mousedown(view, event) {
          if (!view.editable || event.button !== 0) return false;
          const edge = fullTableEdge(view.state, handleOf(view.state));
          if (!edge || edge.column >= edge.columns - 1) return false;
          if (!startDrag(view, edge, event)) return false;
          event.preventDefault();
          return true;
        },
      },
    },
  });
}
