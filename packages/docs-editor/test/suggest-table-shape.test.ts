import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { blocksToMarkdown, committed, proposalIds, type Session } from '@openartifactsai/docs-core';
import type { Node as PMNode } from 'prosemirror-model';
import { EditorState, TextSelection, type Transaction } from 'prosemirror-state';
import { addColumnAfter, addRowAfter, deleteColumn, deleteRow } from 'prosemirror-tables';
import { pmDocOf } from '../src/editor/binding.ts';
import { describeSuggestion, sentenceText } from '../src/suggest/summary.ts';
import { COLUMN_MOVE_WAITS, columnsWait, planTableShape, ROW_MOVED_BELOW, ROWS_SORTED, ROWS_WAIT } from '../src/suggest/table-shape.ts';
import { replaceRows, rowsSortedBy, rowsWithColumnMoved, rowsWithRowMoved } from '../src/tables/table-ops.ts';
import { intentOf, type Plan, type PlanContext } from '../src/suggest/typing.ts';
import { planBlockDelete } from '../src/suggest/whole-blocks.ts';
import { type DocServer, type Page, startDocServer } from './harness.ts';

// In Suggesting, a row or column added from the table's menu, or one taken out, waits as a suggestion.

let fresh = 0;

function planOf(page: Page, started: Set<string>, cellText: string, command: (state: EditorState, dispatch: (tr: Transaction) => void) => boolean): Plan | null {
  let state = EditorState.create({ doc: pmDocOf(page.sync.shadow) });
  let at = -1;
  state.doc.descendants((node, pos) => {
    if (at < 0 && node.isTextblock && node.textContent === cellText) at = pos + 1;
    return at < 0;
  });
  assert.ok(at >= 0, `no cell ${cellText}`);
  state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)));
  let made: Transaction | null = null;
  command(state, tr => (made = tr));
  assert.ok(made, 'the command ran');
  const tr: Transaction = made;
  const session = (page.sync as unknown as { session: Session }).session;
  const ctx: PlanContext = {
    state,
    shadow: page.sync.shadow,
    mine: id => started.has(id),
    take: count => Array.from({ length: count }, (_, index) => `${session.sess}.${session.next + index}`),
    fresh: () => {
      const id = `sg_tab${++fresh}`;
      started.add(id);
      return id;
    },
  };
  const intent = intentOf(tr);
  if (intent.kind === 'remove') return planBlockDelete(ctx, intent.from, intent.to, false);
  return planTableShape(ctx, tr);
}

describe('Suggesting rows and columns', () => {
  let doc: DocServer;
  let pages: Page[] = [];
  beforeEach(async () => {
    doc = await startDocServer('| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |');
  });
  afterEach(async () => {
    for (const page of pages) await page.stop().catch(() => {});
    pages = [];
    await doc.stop();
  });
  const open = async (label: string) => {
    const page = await doc.open(label);
    pages.push(page);
    return page;
  };
  const write = (page: Page, plan: Plan | null) => {
    assert.equal(plan?.kind, 'write', JSON.stringify(plan));
    if (plan?.kind === 'write') page.sync.write(plan.ops);
    return plan?.kind === 'write' ? plan.id : '';
  };
  const md = (page: Page) => blocksToMarkdown(page.sync.shadow.blocks);

  it('Insert row below waits as an added row; accepted, the table has it', async () => {
    const page = await open('row');
    const id = write(page, planOf(page, new Set(), '1', addRowAfter));
    assert.equal(blocksToMarkdown(committed(page.sync.shadow).blocks), '| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |');
    assert.equal(sentenceText(describeSuggestion(page.sync.shadow, id)), 'Add row');
    page.sync.write([{ op: 'decide', suggestId: id, verdict: 'accept' }]);
    await doc.settle(page);
    assert.equal(md(page), '| A | B |\n| --- | --- |\n| 1 | 2 |\n|  |  |\n| 3 | 4 |');
  });

  it('Delete row strikes the row until accepted', async () => {
    const page = await open('delrow');
    const id = write(page, planOf(page, new Set(), '3', deleteRow));
    assert.match(md(page), /\| 3 \| 4 \|/);
    page.sync.write([{ op: 'decide', suggestId: id, verdict: 'accept' }]);
    await doc.settle(page);
    assert.equal(md(page), '| A | B |\n| --- | --- |\n| 1 | 2 |');
  });

  it('Insert column right adds a cell in each row as one suggestion; the table then holds column suggestions', async () => {
    const page = await open('col');
    const id = write(page, planOf(page, new Set(), '2', addColumnAfter));
    assert.equal(proposalIds(page.sync.shadow.blocks).length, 1); assert.equal(sentenceText(describeSuggestion(page.sync.shadow, id)), 'Add column');
    assert.equal(columnsWait(page.sync.shadow, page.sync.shadow.blocks[0]!.id), 'ins');
    page.sync.write([{ op: 'decide', suggestId: id, verdict: 'accept' }]);
    await doc.settle(page);
    assert.equal(md(page), '| A | B |  |\n| --- | --- | --- |\n| 1 | 2 |  |\n| 3 | 4 |  |');
  });

  it('a row added inside a merged cell goes in below it, as a full row, and that is said', async () => {
    const page = await open('merged');
    const cell = (text: string, attrs: Record<string, unknown> = {}) => ({ type: 'cell', ...(Object.keys(attrs).length ? { attrs } : {}), content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }] });
    page.sync.write([
      {
        op: 'replace',
        target: { kind: 'blocks', ids: [page.sync.shadow.blocks[0]!.id] },
        with: { as: 'blocks', from: { kind: 'blocks', content: [{ type: 'table', content: [{ type: 'tableRow', content: [cell('A'), cell('B')] }, { type: 'tableRow', content: [cell('M', { rowspan: 2 }), cell('1')] }, { type: 'tableRow', content: [cell('2')] }, { type: 'tableRow', content: [cell('x'), cell('y')] }] }] } },
      },
    ]);
    await doc.settle(page);
    const plan = planOf(page, new Set(), '1', addRowAfter);
    assert.equal(plan?.kind, 'write', JSON.stringify(plan));
    if (plan?.kind !== 'write') return;
    assert.equal(plan.told, ROW_MOVED_BELOW);
    page.sync.write(plan.ops);
    const rows = page.sync.shadow.blocks[0]!.children!;
    assert.deepEqual(rows.map(row => row.children!.length), [2, 2, 1, 2, 2]);
    assert.equal(rows[3]!.suggest?.op, 'ins');
    await doc.settle(page);
  });

  it('Delete column strikes its cells until accepted', async () => {
    const page = await open('delcol');
    const id = write(page, planOf(page, new Set(), '2', deleteColumn));
    assert.match(md(page), /\| 1 \| 2 \|/);
    assert.equal(columnsWait(page.sync.shadow, page.sync.shadow.blocks[0]!.id), 'del');
    assert.equal(sentenceText(describeSuggestion(page.sync.shadow, id)), 'Delete column');
    page.sync.write([{ op: 'decide', suggestId: id, verdict: 'accept' }]);
    await doc.settle(page);
    assert.equal(md(page), '| A |\n| --- |\n| 1 |\n| 3 |');
  });
});

describe('Suggesting rows moved or sorted, and a column moved', () => {
  let doc: DocServer;
  let pages: Page[] = [];
  beforeEach(async () => {
    doc = await startDocServer('| Name | N |\n| --- | --- |\n| b | 2 |\n| a | 1 |\n| d | 4 |\n| c | 3 |');
  });
  afterEach(async () => {
    for (const page of pages) await page.stop().catch(() => {});
    pages = [];
    await doc.stop();
  });
  const open = async (label: string) => {
    const page = await doc.open(label);
    pages.push(page);
    return page;
  };
  const tableCommand = (change: (table: PMNode) => PMNode[] | null, sorted = false) => (state: EditorState, dispatch: (tr: Transaction) => void) => {
    let pos = -1;
    state.doc.forEach((node, offset) => {
      if (node.type.name === 'table') pos = offset;
    });
    const rows = change(state.doc.nodeAt(pos)!);
    if (!rows) return false;
    const tr = sorted ? state.tr.setMeta(ROWS_SORTED, true) : state.tr;
    replaceRows(tr, pos, rows);
    dispatch(tr);
    return true;
  };
  const accept = async (page: Page, plan: Plan | null) => {
    assert.equal(plan?.kind, 'write', JSON.stringify(plan));
    if (plan?.kind !== 'write') return '';
    page.sync.write(plan.ops);
    const said = sentenceText(describeSuggestion(page.sync.shadow, plan.id));
    page.sync.write([{ op: 'decide', suggestId: plan.id, verdict: 'accept' }]);
    await doc.settle(page);
    return said;
  };

  it('a row moved down waits as Move row; accepted, it stands in its new place', async () => {
    const page = await open('move');
    const said = await accept(page, planOf(page, new Set(), 'b', tableCommand(table => rowsWithRowMoved(table, 1, 3))));
    assert.equal(said, 'Move row');
    assert.equal(blocksToMarkdown(page.sync.shadow.blocks), '| Name | N |\n| --- | --- |\n| a | 1 |\n| b | 2 |\n| d | 4 |\n| c | 3 |');
  });

  it('rows sorted wait as Sort rows', async () => {
    const page = await open('sort');
    const said = await accept(page, planOf(page, new Set(), 'b', tableCommand(table => rowsSortedBy(table, 1, 'asc'), true)));
    assert.equal(said, 'Sort rows');
    assert.equal(blocksToMarkdown(page.sync.shadow.blocks), '| Name | N |\n| --- | --- |\n| a | 1 |\n| b | 2 |\n| c | 3 |\n| d | 4 |');
  });

  it('a sort that puts one row first still waits as Sort rows', async () => {
    const page = await open('sort-one');
    // d then b a c: only d is out of order, but every row\u2019s place changes.
    const said = await accept(page, planOf(page, new Set(), 'b', tableCommand(table => rowsSortedBy(table, 1, 'desc'), true)));
    assert.equal(said, 'Sort rows');
    assert.equal(blocksToMarkdown(page.sync.shadow.blocks), '| Name | N |\n| --- | --- |\n| d | 4 |\n| c | 3 |\n| b | 2 |\n| a | 1 |');
  });

  it('a column moved waits as Move column; while a column waits to be added, rows and columns don\u2019t move', async () => {
    const page = await open('column');
    const said = await accept(page, planOf(page, new Set(), 'b', tableCommand(table => rowsWithColumnMoved(table, 1, 0))));
    assert.equal(said, 'Move column');
    assert.equal(blocksToMarkdown(page.sync.shadow.blocks), '| N | Name |\n| --- | --- |\n| 2 | b |\n| 1 | a |\n| 4 | d |\n| 3 | c |');
    const added = planOf(page, new Set(), 'b', addColumnAfter);
    if (added?.kind === 'write') page.sync.write(added.ops);
    await doc.settle(page);
    assert.deepEqual(planOf(page, new Set(), 'b', tableCommand(table => rowsWithRowMoved(table, 1, 3))), { kind: 'refuse', why: ROWS_WAIT });
    assert.deepEqual(planOf(page, new Set(), 'b', tableCommand(table => rowsWithColumnMoved(table, 0, 2))), { kind: 'refuse', why: COLUMN_MOVE_WAITS });
  });
});
