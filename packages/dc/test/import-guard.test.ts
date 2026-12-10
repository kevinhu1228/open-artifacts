import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FRESH_GUARD, guardOnProps, waitBeforeTry, type GuardState } from '../src/import-guard.ts';

const failing = (tries: number, triedAt = 0): GuardState => ({ ...FRESH_GUARD, version: 1, content: 'a', error: 'boom', tries, triedAt });

describe('import guard', () => {
  it('starts over when the owner changes', () => {
    assert.deepEqual(guardOnProps(failing(5), 2, 'a', 10), { error: null, version: 2, content: 'a', tries: 0, triedAt: 0, dueLater: false });
  });

  it('does nothing when the same content draws again', () => {
    assert.equal(guardOnProps(failing(2), 1, 'a', 10), null);
  });

  it('tries a failing component again with new props, five times in a row, then on a timer', () => {
    assert.deepEqual(guardOnProps(failing(0), 1, 'b', 10), { error: null, version: 1, content: 'b', tries: 1, triedAt: 10, dueLater: false });
    assert.deepEqual(guardOnProps(failing(4), 1, 'b', 10), { error: null, version: 1, content: 'b', tries: 5, triedAt: 10, dueLater: false });
    assert.deepEqual(guardOnProps(failing(5), 1, 'b', 10), { content: 'b', dueLater: true });
    assert.deepEqual([5, 6, 7, 9, 20].map(waitBeforeTry), [1000, 2000, 4000, 16000, 30000]);
  });

  it('forgets earlier tries once the component has drawn for a while', () => {
    const drawing = { ...failing(5, 1000), error: null };
    assert.deepEqual(guardOnProps(drawing, 1, 'b', 2000), { content: 'b', tries: 5 });
    assert.deepEqual(guardOnProps(drawing, 1, 'b', 31_001), { content: 'b', tries: 0 });
  });
});
