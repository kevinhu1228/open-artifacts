import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { boardPages, createCommandHistory, isPageId, normalizePages, pageOf, type Board, type BoardElement } from '@openartifactsai/whiteboard-core';
import { PAGE_MESSAGES, addPage, deletePage, movePage, openPage, pageStays, renamePage, setPageHistory } from '../src/services/pages.ts';
import { onAnnouncement } from '../src/services/announce.ts';
import { EMPTY_BOARD, changeBoard, setBoardSink, setBoardSnapshot, useBoard } from '../src/state/board.ts';

const shape = (id: string, extra: Partial<BoardElement> = {}): BoardElement => ({ id, type: 'shape', kind: 'rect', x: 0, y: 0, w: 100, h: 60, color: 'blue', ...extra }) as BoardElement;

function start(): Board {
  return {
    title: 'Plan',
    content: {
      elements: [shape('a'), shape('b'), shape('c')],
      paged: { b: 'p2', c: 'p2' },
      pages: normalizePages([
        { id: 'p1', name: 'One', at: 1 },
        { id: 'p2', name: 'Two', at: 2 },
      ]),
    },
  };
}

const names = (): string[] => boardPages(useBoard.getState().whole.content).map((page) => page.name);

describe('page actions', () => {
  let history = createCommandHistory();
  let said: string[] = [];
  let stop = (): void => {};

  beforeEach(() => {
    history = createCommandHistory();
    said = [];
    stop = onAnnouncement((message) => void said.push(message));
    useBoard.setState({ board: EMPTY_BOARD, whole: EMPTY_BOARD, page: 'p1', byId: new Map(), order: new Map() });
    setBoardSnapshot(start());
    // The store stands in for the document: what the sink receives is what the board then holds.
    setBoardSink((next) => setBoardSnapshot(next));
    setPageHistory({ seed: (step) => history.seed(step), stepSays: () => {} });
  });
  afterEach(() => {
    stop();
    setBoardSink(null);
    setPageHistory(null);
  });

  it('adds a page named after the count, opens it, and takes it back on undo', () => {
    const id = addPage();
    assert.ok(id !== undefined && isPageId(id) && id.startsWith('p') && id.length === 10);
    assert.deepEqual(names(), ['One', 'Two', 'Page 3']);
    assert.equal(useBoard.getState().page, id);
    assert.ok(said.includes(PAGE_MESSAGES.shown('Page 3')));
    history.undo();
    assert.deepEqual(names(), ['One', 'Two']);
    assert.equal(useBoard.getState().page, 'p1', 'the open page goes away with it');
    history.redo();
    assert.deepEqual(names(), ['One', 'Two', 'Page 3']);
  });

  it('keeps a new page that has something on it when its adding is undone', () => {
    const id = addPage()!;
    changeBoard((board) => ({ ...board, content: { ...board.content, elements: [...board.content.elements, shape('n')] } }), { history: false });
    assert.equal(pageOf(useBoard.getState().whole.content, 'n'), id);
    const toasts: string[] = [];
    const listen = onAnnouncement((message) => void toasts.push(message));
    history.undo();
    listen();
    assert.deepEqual(names(), ['One', 'Two', 'Page 3']);
    assert.ok(toasts.includes(PAGE_MESSAGES.filled));
  });

  it('renames a page, ignoring an empty or unchanged name, and undoes the rename', () => {
    assert.equal(renamePage('p2', '   '), false);
    assert.equal(renamePage('p2', 'Two'), false);
    assert.equal(renamePage('p2', '  Plans\n'), true);
    assert.deepEqual(names(), ['One', 'Plans']);
    history.undo();
    assert.deepEqual(names(), ['One', 'Two']);
  });

  it('moves a page among its siblings, says so, and undoes the move', () => {
    addPage();
    assert.equal(movePage('p1', 'up'), false, 'the first page has nowhere up to go');
    assert.equal(movePage('p1', 'down'), true);
    assert.deepEqual(names(), ['Two', 'One', 'Page 3']);
    assert.ok(said.includes(PAGE_MESSAGES.movedDown));
    history.undo();
    assert.deepEqual(names(), ['One', 'Two', 'Page 3']);
  });

  it('deletes a page with what is on it, opens a neighbour, and brings both back on undo', () => {
    openPage('p2');
    assert.equal(deletePage('p2'), true);
    assert.deepEqual(names(), ['One']);
    assert.equal(useBoard.getState().page, 'p1');
    assert.deepEqual(useBoard.getState().whole.content.elements.map((element) => element.id), ['a']);
    assert.ok(said.includes(PAGE_MESSAGES.deleted('Two')));
    history.undo();
    assert.deepEqual(names(), ['One', 'Two']);
    assert.equal(useBoard.getState().page, 'p2');
    assert.deepEqual(useBoard.getState().board.content.elements.map((element) => element.id), ['b', 'c']);
  });

  it('keeps the last page and a page with locked items', () => {
    assert.equal(pageStays('p2'), undefined);
    changeBoard((board) => board, {});
    setBoardSnapshot({ ...start(), content: { ...start().content, elements: [shape('a'), shape('b', { locked: true }), shape('c')] } });
    assert.equal(pageStays('p2'), 'locked');
    assert.equal(deletePage('p2'), false);
    assert.ok(said.includes(PAGE_MESSAGES.locked));
    setBoardSnapshot({ title: 'Plan', content: { elements: [shape('a')] } });
    assert.equal(pageStays('p1'), 'last');
    assert.equal(deletePage('p1'), false);
    assert.ok(said.includes(PAGE_MESSAGES.last));
  });

  it('names the button with the open page and the count', () => {
    assert.equal(PAGE_MESSAGES.button('One', 1), 'One, pages');
    assert.equal(PAGE_MESSAGES.button('One', 3), 'One, 3 pages');
  });
});
