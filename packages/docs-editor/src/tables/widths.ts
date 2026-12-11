/** The widths of a table's columns: as drawn, and saved on its cells. */
import type { Node as PMNode } from 'prosemirror-model';
import { TableMap } from 'prosemirror-tables';
import type { EditorView } from 'prosemirror-view';
import { isTable } from '../editor/schema.ts';
import { type DrawnCell, measureColumns } from './fit.ts';
import { releaseTableLock } from './plugin.ts';

/** Each column's width as drawn. */
export function drawnWidths(view: EditorView, pos: number, node: PMNode): number[] | null {
  const map = TableMap.get(node);
  const seen = new Set<number>();
  const cells: DrawnCell[] = [];
  for (const offset of map.map) {
    if (seen.has(offset)) continue;
    seen.add(offset);
    const dom = view.nodeDOM(pos + 1 + offset);
    const { left, right } = map.findCell(offset);
    cells.push({ left, right, width: dom instanceof HTMLElement ? dom.getBoundingClientRect().width : null });
  }
  return measureColumns(cells, map.width);
}

/** Every cell of the table at `pos` set to the widths of the columns it covers, in one change. */
export function commitWidths(view: EditorView, pos: number, widths: readonly number[]): void {
  const node = view.state.doc.nodeAt(pos);
  if (!node || !isTable(node)) return;
  const map = TableMap.get(node);
  if (map.width !== widths.length) return;
  const tr = view.state.tr;
  const seen = new Set<number>();
  for (const offset of map.map) {
    if (seen.has(offset)) continue;
    seen.add(offset);
    const cell = node.nodeAt(offset);
    if (!cell) continue;
    const { left, right } = map.findCell(offset);
    tr.setNodeMarkup(pos + 1 + offset, undefined, { ...cell.attrs, colwidth: widths.slice(left, right) });
  }
  view.dispatch(releaseTableLock(tr));
}
