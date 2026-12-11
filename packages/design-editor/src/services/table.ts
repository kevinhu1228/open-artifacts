/**
 * Rows and columns of the table a selected cell is in: the commands of
 * the selection bar's Table menu and the canvas menu's Table submenu.
 */

import { elementPath, resolveElement } from '@openartifactsai/dc';
import { toast } from '@openartifactsai/ui';
import { cellOf, editTable, hasHeaderRow, tableCommands, tableGrid, type TableCommand, type TableGrid } from '../lib/table-edit.ts';
import { elementGroupsOf } from '../lib/selection.ts';
import { useDocument } from '../state/document.ts';
import { useView } from '../state/view.ts';
import { templateOf } from './agent.ts';
import { announce } from './announce.ts';
import { edit } from './commands.ts';

/** The one selected cell (or the one element selected inside a cell) and its table, or null. */
export function selectedTable(): { board: string; grid: TableGrid; commands: TableCommand[]; header: boolean } | null {
  const groups = elementGroupsOf(useView.getState().selection);
  const only = groups.length === 1 && groups[0]!.items.length === 1 ? groups[0]! : null;
  if (!only) return null;
  const source = useDocument.getState().boards[only.board]?.source;
  if (!source) return null;
  const model = templateOf(source);
  const item = only.items[0]!;
  const cell = cellOf(resolveElement(model, item.tid, item.path));
  const grid = cell ? tableGrid(cell) : null;
  return grid ? { board: only.board, grid, commands: tableCommands(grid), header: hasHeaderRow(grid) } : null;
}

/** Runs a row or column command on the selected cell's table; the cell where the change is gets selected. */
export function runTableCommand(command: TableCommand): boolean {
  const found = selectedTable();
  const doc = useDocument.getState();
  if (!found || doc.readOnly) return false;
  const { board, grid } = found;
  const model = templateOf(doc.boards[board]!.source!);
  const result = editTable(model, grid, command);
  if ('refused' in result) {
    toast.add({ title: result.refused });
    return false;
  }
  const target = { tid: model.tidOf.get(grid.table)!, path: elementPath(model, grid.table) };
  if (!edit(board, { kind: 'replace', edits: [{ target, html: result.html }] })) return false;
  // The table is where it was: find the cell to select in the new source.
  const after = useDocument.getState().boards[board]?.source;
  const next = after ? templateOf(after) : null;
  const table = next?.elements.find((element) => element.tag === 'table' && elementPath(next, element).join('/') === target.path.join('/'));
  const firstCell = table ? next!.elements.find((element) => (element.tag === 'td' || element.tag === 'th') && tableGrid(element)?.table === table) : undefined;
  const grown = firstCell ? tableGrid(firstCell) : null;
  const cell = grown?.rows[result.focus.row]?.cells[result.focus.col];
  if (next && cell) useView.getState().select({ kind: 'elements', board, items: [{ tid: next.tidOf.get(cell)!, path: elementPath(next, cell), instance: 0 }] });
  announce(result.says);
  return true;
}
