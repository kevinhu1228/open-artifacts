import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { isObject, type Json, type JsonObject } from '@openartifactsai/sheets-core';
import { SheetStore } from '../src/sheets/store.ts';

const folders: string[] = [];
const stores: SheetStore[] = [];
after(() => {
  for (const store of stores) store.close();
  for (const folder of folders) fs.rmSync(folder, { recursive: true, force: true });
});

function newStore(): SheetStore {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-calls-'));
  folders.push(root);
  const store = new SheetStore({ root, log: () => {}, title: 'Calls' });
  stores.push(store);
  return store;
}

/** Edits made as one revision on the revision the Sheet is at; answers the new revision. */
function edit(store: SheetStore, edits: Json[], more: JsonObject = {}): number {
  const answer = store.agentUpdate({ kind: 'applyEdits', base: store.revision, edits, ...more });
  return answer.revision as number;
}

function refusalOf(make: () => unknown): string | undefined {
  try {
    make();
  } catch (error) {
    return (error as { body?: { data?: { refusal?: string } } }).body?.data?.refusal;
  }
  return undefined;
}

const read = (store: SheetStore, payload: JsonObject): JsonObject => store.agentRead(payload) as JsonObject;
const sheetsOf = (store: SheetStore): JsonObject[] => read(store, { kind: 'readSheets' }).sheets as JsonObject[];

describe('the agent\'s calls on a Sheet', () => {
  it('traces what a total is worked out from and what is worked out from it, across sheets and names', () => {
    const store = newStore();
    edit(store, [
      { kind: 'writeCells', sheet: 'Sheet1', topLeft: 'A1', rows: [['Item', 'Cost'], ['Rent', 1200], ['Food', 300], ['Total', '=SUM(B2:B3)']] },
      { kind: 'writeCells', sheet: 'Sheet1', topLeft: 'C4', rows: [['=B4*2']] },
      { kind: 'writeCells', sheet: 'Sheet1', topLeft: 'E1', rows: [['=ROWS(B2:B3)']] },
      { kind: 'addSheet', name: 'Summary' },
      { kind: 'writeCells', sheet: 'Summary', topLeft: 'A1', rows: [['=Sheet1!C4']] },
    ]);
    edit(store, [{ kind: 'setNamedRange', name: 'Costs', range: 'Sheet1!B2:B3' }, { kind: 'writeCells', sheet: 'Sheet1', topLeft: 'F1', rows: [['=SUM(Costs)']] }]);

    const total = read(store, { kind: 'readTrace', sheet: 'Sheet1', range: 'B4' });
    assert.equal(total.range, 'B4');
    assert.deepEqual(total.precedents, { blocks: [{ sheet: 'Sheet1', range: 'B2:B3', steps: 1, firstCell: 1200, textToTheLeft: 'Rent', textAbove: 'Cost' }] });
    const dependents = (total.dependents as JsonObject).blocks as JsonObject[];
    assert.deepEqual(dependents.map((b) => [b.sheet, b.range, b.steps]), [['Sheet1', 'C4', 1], ['Summary', 'A1', 2]]);
    assert.equal(dependents[0]!.textToTheLeft, 'Total');

    // A named range is followed; a place function that takes the cells alone reads no value.
    const rent = read(store, { kind: 'readTrace', sheet: 'Sheet1', range: 'B2' });
    const from = ((rent.dependents as JsonObject).blocks as JsonObject[]).map((b) => `${String(b.sheet)}!${String(b.range)}`);
    assert.ok(from.includes('Sheet1!B4') && from.includes('Sheet1!F1'), JSON.stringify(from));
    assert.ok(!from.includes('Sheet1!E1'), JSON.stringify(from));
    assert.deepEqual(rent.precedents, { blocks: [] });
  });

  it('makes a pivot table, reads it back in the same words, and says it anew', () => {
    const store = newStore();
    edit(store, [{ kind: 'writeCells', sheet: 'Sheet1', topLeft: 'A1', rows: [['Region', 'Amount'], ['North', 10], ['South', 20], ['North', 5]] }]);
    edit(store, [{ kind: 'setPivotTable', sheet: 'Sheet1', topLeft: 'D1', source: { sheet: 'Sheet1', headerRow: 1 }, rows: [{ column: 'A' }], values: [{ column: 'B', total: 'sum' }] }]);
    const cells = read(store, { kind: 'readCells', sheet: 'Sheet1', range: 'D1:E4' });
    const [pivot] = cells.pivotTables as JsonObject[];
    assert.deepEqual(pivot, { sheet: 'Sheet1', topLeft: 'D1', source: { sheet: 'Sheet1', headerRow: 1 }, rows: [{ column: 'A' }], values: [{ column: 'B', total: 'sum' }] });
    const shown = JSON.stringify(cells.rows);
    assert.ok(shown.includes('North') && shown.includes('15'), shown);

    // The same topLeft says that pivot table anew.
    edit(store, [{ kind: 'setPivotTable', sheet: 'Sheet1', topLeft: 'D1', source: { sheet: 'Sheet1', headerRow: 1 }, rows: [{ column: 'A' }], values: [{ column: 'B', total: 'sum' }], filters: [{ kind: 'isOneOf', column: 'A', values: ['South'] }] }]);
    const filtered = read(store, { kind: 'readCells', sheet: 'Sheet1', range: 'D1' });
    assert.deepEqual((filtered.pivotTables as JsonObject[])[0]!.filters, [{ kind: 'isOneOf', column: 'A', values: ['South'] }]);
    assert.ok(!JSON.stringify(filtered.rows).includes('North'));

    assert.equal(refusalOf(() => edit(store, [{ kind: 'setPivotTable', sheet: 'Sheet1', topLeft: 'G1', source: { sheet: 'Sheet1', headerRow: 1 }, values: [{ column: 'B', total: 'median' }] }])), 'unreadableEdit');
    assert.equal(refusalOf(() => edit(store, [{ kind: 'setPivotTable', sheet: 'Sheet1', topLeft: 'G1:H2', source: { sheet: 'Sheet1' }, values: [{ column: 'B', total: 'sum' }] }])), 'addressNotReadable');
  });

  it('copies cells with their looks to another sheet, growing it when the block reaches past its edge', () => {
    const store = newStore();
    edit(store, [
      { kind: 'writeCells', sheet: 'Sheet1', topLeft: 'A1', rows: [['Rate', 0.05], ['Years', 10]] },
      { kind: 'formatCells', sheet: 'Sheet1', ranges: ['B1'], format: { numberFormat: { pattern: '0%' } } },
      { kind: 'addSheet', name: 'Copy' },
    ]);
    edit(store, [{ kind: 'copyCells', sheet: 'Sheet1', range: 'A1:B2', toSheet: 'Copy', toTopLeft: 'Z1' }]);
    const copy = sheetsOf(store).find((s) => s.name === 'Copy')!;
    assert.equal(copy.columnCount, 27);
    const cells = read(store, { kind: 'readCells', sheet: 'Copy', range: 'Z1:AA2' });
    assert.deepEqual(Object.values(cells.rows as Record<string, Json[]>), [['Rate', { number: 0.05, shown: '5%' }], ['Years', 10]]);
    assert.equal(refusalOf(() => edit(store, [{ kind: 'copyCells', sheet: 'Sheet1', range: 'A1', toSheet: 'Copy', toTopLeft: 'A1:B2' }])), 'addressNotReadable');
  });

  it('keeps several declared tables on a sheet, each by its cellTableId', () => {
    const store = newStore();
    edit(store, [{ kind: 'writeCells', sheet: 'Sheet1', topLeft: 'A1', rows: [['City', 'People', null, 'Fruit', 'Price'], ['Leeds', 800, null, 'Fig', 2]] }]);
    edit(store, [
      { kind: 'setCellTable', sheet: 'Sheet1', cellTable: { columns: 'A:B', headerRows: '1', footerRows: null } },
      { kind: 'setCellTable', sheet: 'Sheet1', cellTable: { columns: 'D:E', headerRows: '1', footerRows: null } },
    ]);
    const tables = sheetsOf(store)[0]!.cellTables as JsonObject[];
    assert.deepEqual(tables.map((t) => t.cellTable), [{ columns: 'A:B', headerRows: '1', footerRows: null }, { columns: 'D:E', headerRows: '1', footerRows: null }]);
    const [first, second] = tables.map((t) => t.cellTableId as string);
    edit(store, [{ kind: 'setCellTable', sheet: 'Sheet1', cellTableId: second!, cellTable: null }]);
    assert.deepEqual((sheetsOf(store)[0]!.cellTables as JsonObject[]).map((t) => t.cellTableId), [first]);
    assert.equal(refusalOf(() => edit(store, [{ kind: 'setCellTable', sheet: 'Sheet1', cellTableId: second!, cellTable: null }])), 'cellTableIsGone');
    assert.equal(refusalOf(() => edit(store, [{ kind: 'setCellTable', sheet: 'Sheet1', cellTable: null }])), 'unreadableEdit');
  });

  it('reads where a formula\'s list goes, and the widths, heights and wrapping set', () => {
    const store = newStore();
    edit(store, [
      { kind: 'writeCells', sheet: 'Sheet1', topLeft: 'A1', rows: [['=SEQUENCE(3)', '=SEQUENCE(3)']] },
      { kind: 'writeCells', sheet: 'Sheet1', topLeft: 'B2', rows: [['in the way']] },
      { kind: 'setColumnWidths', sheet: 'Sheet1', columns: 'C:D', widthInPixels: 200 },
      { kind: 'setRowHeights', sheet: 'Sheet1', rows: '2', heightInPixels: 40 },
      { kind: 'formatCells', sheet: 'Sheet1', ranges: ['C1'], format: { alignment: { wrap: 'wrap' } } },
    ]);
    const rows = Object.values(read(store, { kind: 'readCells', sheet: 'Sheet1', range: 'A1:B1' }).rows as Record<string, JsonObject[]>)[0]!;
    assert.deepEqual(rows[0]!.spill, { kind: 'fills', to: 'A3' });
    assert.deepEqual(rows[1]!.spill, { kind: 'blocked', by: { kind: 'filledCell', cell: 'B2' }, wouldFillTo: 'B3' });

    const formats = read(store, { kind: 'readCellFormats', sheet: 'Sheet1', range: 'A1:E5' });
    assert.deepEqual(formats.columnWidths, [{ columns: 'C:D', widthInPixels: 200 }]);
    assert.deepEqual(formats.rowHeights, [{ rows: '2', heightInPixels: 40 }]);
    const wrapped = (formats.formats as JsonObject[]).find((f) => (f.ranges as string[]).includes('C1'));
    assert.ok(wrapped && isObject(wrapped.format) && isObject(wrapped.format.alignment), JSON.stringify(formats));
    assert.equal(wrapped.format.alignment.wrap, 'wrap');
  });

  it('sets a time zone only as the first edit of its call, and only one the engine knows', () => {
    const store = newStore();
    edit(store, [{ kind: 'writeCells', sheet: 'Sheet1', topLeft: 'A1', rows: [['x']] }]);
    assert.equal(refusalOf(() => edit(store, [{ kind: 'writeCells', sheet: 'Sheet1', topLeft: 'A2', rows: [['y']] }, { kind: 'setTimeZone', timeZone: 'Europe/London' }])), 'timeZoneNotSetFirst');
    assert.equal(refusalOf(() => edit(store, [{ kind: 'setTimeZone', timeZone: 'Mars/Olympus' }])), 'timeZoneNotToPickFrom');
    edit(store, [{ kind: 'setTimeZone', timeZone: 'Europe/London' }]);
    assert.equal(read(store, { kind: 'readSheets' }).timeZone, 'Europe/London');
  });

  it('refuses a dropdown that takes several options', () => {
    const store = newStore();
    edit(store, [{ kind: 'writeCells', sheet: 'Sheet1', topLeft: 'A1', rows: [['x']] }]);
    assert.equal(refusalOf(() => edit(store, [{ kind: 'makeDropdown', sheet: 'Sheet1', range: 'B1', options: ['a', 'b'], allowsSeveral: true }])), 'severalOptionsNotHere');
  });
});
