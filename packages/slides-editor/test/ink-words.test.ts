import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inkMarks, type InkMark } from '@openartifactsai/motion-core/ink';
import { inkTargets, inkWords } from '../src/lib/ink-words.ts';

const slide = { x: 0, y: 0, w: 1000, h: 500 };
const targets = inkTargets(
  [
    { id: 'Title', rect: { x: 100, y: 50, w: 400, h: 40 } },
    { id: 'Chart', rect: { x: 600, y: 200, w: 300, h: 200 } },
  ],
  slide,
);

describe('ink words', () => {
  it('names what a ring goes round, and where a mark sits on nothing', () => {
    const marks: InkMark[] = [
      { kind: 'oval', box: { x: 90, y: 40, w: 420, h: 60 } },
      { kind: 'cross-out', box: { x: 10, y: 400, w: 40, h: 40 } },
    ];
    assert.equal(inkWords(marks, targets), 'drawing: oval round Title; cross-out at 3% across, 84% down slide');
  });

  it('reads a line under text and an arrow between elements', () => {
    const underline: InkMark = { kind: 'line', from: { x: 120, y: 92 }, to: { x: 300, y: 92 } };
    assert.match(inkWords([underline], targets), /^drawing: line along bottom of Title, 5% to 50% across$/);
    const arrow: InkMark = { kind: 'arrow', from: { x: 300, y: 70 }, to: { x: 700, y: 300 }, headed: true };
    assert.equal(inkWords([arrow], targets), 'drawing: arrow from Title to Chart');
  });

  it('says how many more marks there were than it names', () => {
    const many: InkMark[] = Array.from({ length: 8 }, () => ({ kind: 'scribble', box: { x: 650, y: 250, w: 10, h: 10 } }));
    const words = inkWords(many, targets);
    assert.match(words, /; \+2 more$/);
    assert.ok(new TextEncoder().encode(words).length <= 300);
  });

  it('reads a drawn ring as an oval', () => {
    const ring = Array.from({ length: 48 }, (_, i) => ({ x: 300 + 220 * Math.cos((i / 47) * Math.PI * 2), y: 70 + 40 * Math.sin((i / 47) * Math.PI * 2) }));
    const marks = inkMarks([ring]);
    assert.equal(marks[0]?.kind, 'oval');
  });
});
