/**
 * Tests of what a drawing in comment mode tells the agent: the marks the
 * strokes make, read against the items under them.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inkMarks, type InkPoint } from '@openartifactsai/motion-core/ink';
import { readInkDrawing, type InkItem } from '../src/collab/ink-words.ts';

/** Points along a straight run. */
const run = (from: InkPoint, to: InkPoint, steps = 40): InkPoint[] =>
  Array.from({ length: steps + 1 }, (_, index) => ({ x: from.x + ((to.x - from.x) * index) / steps, y: from.y + ((to.y - from.y) * index) / steps }));

const through = (...corners: InkPoint[]): InkPoint[] => corners.slice(1).flatMap((corner, index) => run(corners[index]!, corner).slice(index === 0 ? 0 : 1));

/** A ring drawn a little past where it began. */
const ring = (cx: number, cy: number, rx: number, ry: number): InkPoint[] =>
  Array.from({ length: 90 }, (_, index) => {
    const turn = (index / 89) * Math.PI * 2.1;
    return { x: cx + rx * Math.cos(turn), y: cy + ry * Math.sin(turn) };
  });

/** A shaft and its head drawn in one go. */
const arrow = (from: InkPoint, to: InkPoint): InkPoint[] => through(from, to, { x: to.x - 20, y: to.y - 15 }, to, { x: to.x - 20, y: to.y + 15 });

const items: InkItem[] = [
  { id: 'a', name: 'elements/a note', box: { x: 150, y: 170, w: 100, h: 60 } },
  { id: 'b', name: 'elements/b shape', box: { x: 500, y: 80, w: 100, h: 60 } },
  { id: 'c', name: 'elements/c note', box: { x: 700, y: 80, w: 100, h: 60 } },
  { id: 'd', name: 'elements/d note', box: { x: 820, y: 80, w: 100, h: 60 } },
];
const place = (point: InkPoint): string => String(Math.round(point.x)) + ',' + String(Math.round(point.y));
const read = (...strokes: InkPoint[][]) => readInkDrawing(inkMarks(strokes), items, place);

describe('readInkDrawing', () => {
  it('names what a ring is drawn round', () => {
    assert.deepEqual(read(ring(200, 200, 80, 50)), { words: 'drawing: oval round elements/a note', ids: new Set(['a']) });
    assert.deepEqual(read(ring(760, 110, 280, 60)), { words: 'drawing: oval round elements/b shape, elements/c note, elements/d note', ids: new Set(['b', 'c', 'd']) });
  });

  it('names where an arrow goes from and to', () => {
    const reading = read(run({ x: 0, y: 400 }, { x: 40, y: 400 }), arrow({ x: 200, y: 200 }, { x: 520, y: 110 }));
    assert.equal(reading.words, 'drawing: line from 0,400 to 40,400; arrow from elements/a note to elements/b shape');
    assert.deepEqual(reading.ids, new Set(['a', 'b']));
  });

  it('tells a line under an item from a line through it', () => {
    assert.equal(read(run({ x: 160, y: 229 }, { x: 240, y: 230 })).words, 'drawing: line along bottom of elements/a note, 10% to 90% across');
    assert.equal(read(run({ x: 160, y: 200 }, { x: 240, y: 201 })).words, 'drawing: line across elements/a note at 51% down, 10% to 90% across');
  });

  it('places a mark on no item by its point', () => {
    assert.deepEqual(read(ring(1200, 900, 40, 30)), { words: 'drawing: oval at 1200,900', ids: new Set() });
  });

  it('says six marks at most, within 300 bytes', () => {
    const strokes = Array.from({ length: 10 }, (_, index) => ring(1200 + index * 200, 900, 40, 30));
    const { words } = read(...strokes);
    assert.ok(new TextEncoder().encode(words).length <= 300);
    assert.match(words, /; \+4 more$/);
  });
});
