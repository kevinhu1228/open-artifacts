import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NO_SELECTION, clickSelection, draggedTiles, edgePull, moveTiles, pruneSelection } from '../src/lib/asset-selection.ts';

const ORDER = ['a', 'b', 'c', 'd', 'e'];
const plain = { shiftKey: false, metaKey: false, ctrlKey: false, altKey: false };
const shift = { ...plain, shiftKey: true };
const meta = { ...plain, metaKey: true };

describe('picking asset tiles', () => {
  it('picks one tile on a plain click', () => {
    assert.deepEqual(clickSelection({ selected: ['a', 'b'], anchor: 'a' }, ORDER, 'd', plain), { selected: ['d'], anchor: 'd' });
  });

  it('extends from the anchor with Shift, in either direction', () => {
    const from = clickSelection(NO_SELECTION, ORDER, 'b', plain);
    assert.deepEqual(clickSelection(from, ORDER, 'd', shift), { selected: ['b', 'c', 'd'], anchor: 'b' });
    assert.deepEqual(clickSelection({ selected: ['d'], anchor: 'd' }, ORDER, 'b', shift), { selected: ['d', 'c', 'b'], anchor: 'd' });
  });

  it('takes a tile out with Shift when it is one of several picked, handing the anchor to the closest', () => {
    assert.deepEqual(clickSelection({ selected: ['b', 'c', 'd'], anchor: 'b' }, ORDER, 'c', shift), { selected: ['b', 'd'], anchor: 'b' });
    assert.deepEqual(clickSelection({ selected: ['b', 'd', 'e'], anchor: 'd' }, ORDER, 'd', shift), { selected: ['b', 'e'], anchor: 'e' });
  });

  it('adds and removes tiles with a modifier', () => {
    const one = clickSelection({ selected: ['a'], anchor: 'a' }, ORDER, 'c', meta);
    assert.deepEqual(one, { selected: ['a', 'c'], anchor: 'c' });
    assert.deepEqual(clickSelection(one, ORDER, 'a', { ...plain, ctrlKey: true }), { selected: ['c'], anchor: 'c' });
  });

  it('drops tiles that are gone', () => {
    assert.deepEqual(pruneSelection({ selected: ['a', 'c'], anchor: 'c' }, ['a', 'b']), { selected: ['a'], anchor: 'a' });
    const same = { selected: ['a'], anchor: 'a' };
    assert.equal(pruneSelection(same, ORDER), same);
  });
});

describe('moving asset tiles', () => {
  it('drags every picked tile when the drag starts on one of them, else only that one', () => {
    assert.deepEqual(draggedTiles({ selected: ['d', 'b'], anchor: 'b' }, ORDER, 'd'), ['b', 'd']);
    assert.deepEqual(draggedTiles({ selected: ['d', 'b'], anchor: 'b' }, ORDER, 'a'), ['a']);
  });

  it('puts the moved tiles together before or after the one they are over', () => {
    assert.deepEqual(moveTiles(ORDER, ['b', 'd'], 'e', true), ['a', 'c', 'e', 'b', 'd']);
    assert.deepEqual(moveTiles(ORDER, ['b', 'd'], 'a', false), ['b', 'd', 'a', 'c', 'e']);
    assert.deepEqual(moveTiles(ORDER, ['b', 'd'], 'd', false), ORDER);
  });

  it('scrolls harder the nearer the pointer is to an edge', () => {
    assert.equal(edgePull(500, 0, 1000), 0);
    assert.equal(edgePull(0, 0, 1000), -1);
    assert.equal(edgePull(16, 0, 1000), -0.5);
    assert.equal(edgePull(1000, 0, 1000), 1);
    assert.equal(edgePull(5, 0, 100), 0);
  });
});
