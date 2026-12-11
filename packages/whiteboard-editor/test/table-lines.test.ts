/** Tests of a table's line handles: which line the pointer is on, where a drop lands, the moves it makes, picking, the handle menu and deleting picked lines. */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createCommandHistory, createTableEditor, tableColumnIds, tableFromGrid, tableRowIds, type BoardContent, type BoardElement } from '@openartifactsai/whiteboard-core';
import { deleteSelection } from '../src/services/actions.ts';
import { setTableEditor } from '../src/services/table-edits.ts';
import { EMPTY_BOARD, setBoardSink, setBoardSnapshot, useBoard } from '../src/state/board.ts';
import { useSelection } from '../src/state/selection.ts';
import { useTableLines } from '../src/state/table-lines.ts';
import {
  TABLE_LINE_WORDS,
  lineAt,
  lineCommandIndex,
  lineMoves,
  lineRuns,
  nearestLineEdge,
  pickLines,
  tableCellMenuShape,
  tableLineMenuRows,
  tableMoveTarget,
} from '../src/lib/table-lines.ts';

/** Applies `[from, to]` moves to a list the way the table editor does (each `to` counted without the moved item). */
function applyMoves(order: readonly string[], moves: readonly (readonly [number, number])[]): string[] {
  let current = [...order];
  for (const [from, to] of moves) {
    const key = order[from]!;
    const without = current.filter((item) => item !== key);
    without.splice(to, 0, key);
    current = without;
  }
  return current;
}

describe('table line handles', () => {
  it('finds the line under the pointer, held to the first and last', () => {
    const edges = [0, 30, 60, 100];
    assert.equal(lineAt(edges, -20), 0);
    assert.equal(lineAt(edges, 10), 0);
    assert.equal(lineAt(edges, 30), 1);
    assert.equal(lineAt(edges, 99), 2);
    assert.equal(lineAt(edges, 400), 2);
  });

  it('lands a dragged line on the nearest edge, never before the least one', () => {
    const edges = [0, 30, 60, 100];
    assert.equal(nearestLineEdge(edges, 40), 1);
    assert.equal(nearestLineEdge(edges, 50), 2);
    assert.equal(nearestLineEdge(edges, -5, 1), 1, 'not above the header row');
    assert.equal(nearestLineEdge(edges, 120), 3);
  });

  it('moves lines together at an edge, leaving out moves that do nothing', () => {
    const order = ['a', 'b', 'c', 'd', 'e'];
    assert.deepEqual(applyMoves(order, lineMoves([0, 2], 5)), ['b', 'd', 'e', 'a', 'c']);
    assert.deepEqual(applyMoves(order, lineMoves([3, 4], 1)), ['a', 'd', 'e', 'b', 'c']);
    assert.deepEqual(applyMoves(order, lineMoves([1, 3], 2)), ['a', 'b', 'd', 'c', 'e']);
    assert.deepEqual(lineMoves([1], 1), []);
    assert.deepEqual(lineMoves([1], 2), [], 'dropped on its own far edge');
    assert.deepEqual(lineMoves([1], 3), [[1, 2]]);
  });

  it('groups neighbouring lines into runs', () => {
    assert.deepEqual(lineRuns([4, 1, 2, 6, 5]), [
      [1, 2],
      [4, 6],
    ]);
    assert.deepEqual(lineRuns([]), []);
  });

  it('picks one line, a range from the anchor, or one more or less', () => {
    const order = ['r1', 'r2', 'r3', 'r4'];
    assert.deepEqual(pickLines(order, [], undefined, 'r2', 'only'), { keys: ['r2'], anchor: 'r2' });
    assert.deepEqual(pickLines(order, ['r2'], 'r2', 'r4', 'range'), { keys: ['r2', 'r3', 'r4'], anchor: 'r2' });
    assert.deepEqual(pickLines(order, ['r2'], 'r2', 'r1', 'range'), { keys: ['r1', 'r2'], anchor: 'r2' });
    assert.deepEqual(pickLines(order, ['r2', 'r3'], 'r2', 'r1', 'toggle'), { keys: ['r1', 'r2', 'r3'], anchor: 'r1' });
    assert.deepEqual(pickLines(order, ['r2', 'r3'], 'r2', 'r3', 'toggle'), { keys: ['r2'], anchor: 'r3' });
    assert.deepEqual(pickLines(order, [], 'gone', 'r3', 'range'), { keys: ['r3'], anchor: 'r3' });
  });

  it('says how many lines are picked, deleted or moved', () => {
    assert.equal(TABLE_LINE_WORDS.picked('rows', 1), '1 row selected');
    assert.equal(TABLE_LINE_WORDS.picked('cols', 3), '3 columns selected');
    assert.equal(TABLE_LINE_WORDS.removed('rows', 2), '2 rows deleted');
    assert.equal(TABLE_LINE_WORDS.moved('cols', 1), 'Column moved');
    assert.equal(TABLE_LINE_WORDS.moved('rows', 2), '2 rows moved');
    assert.equal(TABLE_LINE_WORDS.tip('cols', true), 'Click for column options \u00b7 drag to move');
    assert.equal(TABLE_LINE_WORDS.tip('rows', false), 'Click for row options');
  });
});

describe('the handle menu', () => {
  const labels = (rows: ReturnType<typeof tableLineMenuRows>): string[] => rows.map((row) => (row.kind === 'header' ? `Header row${row.checked ? ' (on)' : ''}` : row.label));

  it('offers the header row on the first row, without Insert row above when it is the header', () => {
    assert.deepEqual(labels(tableLineMenuRows({ axis: 'rows', line: 0, rows: 3, cols: 2, head: true })), ['Insert row below', 'Header row (on)', 'Delete row']);
    assert.deepEqual(labels(tableLineMenuRows({ axis: 'rows', line: 0, rows: 3, cols: 2, head: false })), ['Insert row above', 'Insert row below', 'Header row', 'Delete row']);
    assert.deepEqual(labels(tableLineMenuRows({ axis: 'rows', line: 1, rows: 3, cols: 2, head: true })), ['Insert row above', 'Insert row below', 'Delete row']);
  });

  it('leaves out deleting the last line or every picked line, and says why inserting is refused', () => {
    assert.deepEqual(labels(tableLineMenuRows({ axis: 'cols', line: 0, rows: 3, cols: 1, head: true })), ['Insert column left', 'Insert column right']);
    assert.deepEqual(labels(tableLineMenuRows({ axis: 'cols', line: 0, several: [0, 1], rows: 3, cols: 2, head: true })), ['Insert column left', 'Insert column right']);
    const full = tableLineMenuRows({ axis: 'rows', line: 2, rows: 3, cols: 2, head: true, fullRow: 'Full' });
    assert.deepEqual(
      full.map((row) => (row.kind === 'command' ? row.refusal : undefined)),
      ['Full', 'Full', undefined],
    );
  });

  it('deletes and inserts around several picked lines', () => {
    const rows = tableLineMenuRows({ axis: 'rows', line: 2, several: [1, 2], rows: 4, cols: 2, head: true });
    assert.deepEqual(labels(rows), ['Insert row above', 'Insert row below', 'Delete 2 rows']);
    assert.equal(lineCommandIndex('row-above', 2, [1, 2]), 1);
    assert.equal(lineCommandIndex('row-below', 1, [1, 2]), 2);
    assert.equal(lineCommandIndex('col-left', 3), 3);
  });

  it('moves a cell\u2019s row or column only within the table and below the header row', () => {
    const place = { row: 1, col: 0, rows: 3, cols: 2, head: true };
    assert.equal(tableMoveTarget('move-up', place), undefined, 'not into the header row');
    assert.deepEqual(tableMoveTarget('move-down', place), { axis: 'rows', from: 1, to: 2 });
    assert.equal(tableMoveTarget('move-left', place), undefined);
    assert.deepEqual(tableMoveTarget('move-right', place), { axis: 'cols', from: 0, to: 1 });
    assert.equal(tableMoveTarget('move-down', { ...place, row: 0 }), undefined, 'the header row stays');
    assert.deepEqual(tableMoveTarget('move-up', { ...place, head: false }), { axis: 'rows', from: 1, to: 0 });
  });
});

describe('a cell\u2019s table rows', () => {
  const place = { row: 1, col: 1, rows: 3, cols: 3, head: true, locked: false };

  it('inserts anywhere but above the header row, and moves only where the line can go', () => {
    assert.deepEqual(tableCellMenuShape(place), { insert: ['row-above', 'row-below', 'col-left', 'col-right'], moves: ['move-down', 'move-left', 'move-right'], remove: ['row-delete', 'col-delete'], removeTable: true });
    assert.deepEqual(tableCellMenuShape({ ...place, row: 0 }).insert, ['row-below', 'col-left', 'col-right']);
    assert.equal(tableCellMenuShape({ ...place, row: 0 }).header, true);
    assert.deepEqual(tableCellMenuShape({ ...place, row: 0, head: false }).moves, ['move-down', 'move-left', 'move-right']);
  });

  it('deletes neither the last row nor the last column, nor a locked table', () => {
    assert.deepEqual(tableCellMenuShape({ row: 0, col: 0, rows: 1, cols: 1, head: false, locked: true }), { insert: ['row-above', 'row-below', 'col-left', 'col-right'], moves: [], header: false, remove: [], removeTable: false });
  });
});

describe('deleting with lines picked', () => {
  const load = (...elements: BoardElement[]): void => {
    useBoard.setState({ board: EMPTY_BOARD, whole: EMPTY_BOARD, byId: new Map(), order: new Map() });
    setBoardSnapshot({ title: 'Board', content: { elements } }, { status: 'ready', pending: 0 });
  };
  const doc = {
    content: (): BoardContent => useBoard.getState().whole.content,
    setContent: (next: BoardContent): void => setBoardSnapshot({ ...useBoard.getState().whole, content: next }),
  };
  const grid = (): BoardElement => ({ type: 'table', id: 't', x: 0, y: 0, head: true, color: 'white', ...tableFromGrid([['A', 'B'], ['1', '2'], ['3', '4']]) });
  const note: BoardElement = { id: 'n', type: 'note', x: 400, y: 0, w: 160, h: 160, color: 'yellow', text: '', tilt: 0 };

  beforeEach(() => {
    setBoardSink((next) => setBoardSnapshot(next));
    setTableEditor(createTableEditor(doc, createCommandHistory()));
  });
  afterEach(() => {
    setBoardSink(null);
    setTableEditor(null);
    useTableLines.getState().pick(null);
    useSelection.getState().clear();
  });

  it('deletes the picked rows of a table selected alone, and lets go of them', () => {
    load(grid());
    const table = useBoard.getState().byId.get('t');
    assert.ok(table?.type === 'table');
    const [, second, third] = tableRowIds(table);
    useSelection.getState().select(['t']);
    useTableLines.getState().pick({ id: 't', axis: 'rows', keys: [second!, third!], anchor: second! });
    assert.equal(deleteSelection(), true);
    const after = useBoard.getState().byId.get('t');
    assert.ok(after?.type === 'table', 'the table stays');
    assert.equal(tableRowIds(after).length, 1);
    assert.equal(useTableLines.getState().picked, null);
  });

  it('deletes the whole table when every line is picked, and every item when more is selected', () => {
    load(grid(), note);
    const table = useBoard.getState().byId.get('t');
    assert.ok(table?.type === 'table');
    const cols = tableColumnIds(table);
    useSelection.getState().select(['t']);
    useTableLines.getState().pick({ id: 't', axis: 'cols', keys: cols, anchor: cols[0]! });
    assert.equal(deleteSelection(), true);
    assert.equal(useBoard.getState().byId.has('t'), false);

    load(grid(), note);
    const again = useBoard.getState().byId.get('t');
    assert.ok(again?.type === 'table');
    useSelection.getState().select(['t', 'n']);
    useTableLines.getState().pick({ id: 't', axis: 'rows', keys: [tableRowIds(again)[1]!], anchor: tableRowIds(again)[1]! });
    assert.equal(deleteSelection(), true);
    assert.equal(useBoard.getState().byId.has('t'), false);
    assert.equal(useBoard.getState().byId.has('n'), false);
  });
});
