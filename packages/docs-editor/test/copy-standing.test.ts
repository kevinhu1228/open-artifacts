import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Slice } from 'prosemirror-model';
import { schema } from '../src/editor/schema.ts';
import { standingCopy } from '../src/suggest/copy.ts';

const text = (words: string, ...marks: [string, Record<string, unknown>?][]) => ({ type: 'text', text: words, marks: marks.map(([type, attrs]) => ({ type, attrs })) });
const docOf = (...content: unknown[]) => schema.nodeFromJSON({ type: 'doc', content });
const words = (slice: Slice) => slice.content.textBetween(0, slice.content.size, '|');

describe('a copy of words that hold suggestions', () => {
  const doc = docOf(
    { type: 'paragraph', content: [text('We meet on '), text('Monday', ['suggestDel', { suggestId: 's1' }]), text('Tuesday', ['suggestIns', { suggestId: 's1' }]), text('.', ['bold'])] },
    { type: 'paragraph', attrs: { suggestId: 's2', suggestOp: 'ins' }, content: [text('A whole new line.', ['suggestIns', { suggestId: 's2' }])] },
    { type: 'paragraph', content: [text('The end.')] },
  );

  it('leaves out what a suggestion adds, keeps what it crosses out as plain words, and keeps other marks', () => {
    const copy = standingCopy(doc.slice(0, doc.content.size));
    assert.equal(words(copy.slice), 'We meet on Monday.|The end.');
    assert.equal(copy.leftOut, true);
    assert.equal(copy.held, true);
    const marks = new Set<string>();
    copy.slice.content.descendants(node => {
      node.marks.forEach(mark => marks.add(mark.type.name));
      assert.equal(node.attrs.suggestId ?? null, null);
    });
    assert.deepEqual([...marks], ['bold']);
  });

  it('has nothing to copy when all of it is suggested', () => {
    const start = doc.child(0).nodeSize + 1;
    const copy = standingCopy(doc.slice(start, start + 'A whole new line.'.length));
    assert.equal(copy.held, false);
    assert.equal(copy.leftOut, true);
  });

  it('is the same slice in substance when nothing is suggested', () => {
    const start = doc.child(0).nodeSize + doc.child(1).nodeSize;
    const copy = standingCopy(doc.slice(start, doc.content.size));
    assert.equal(words(copy.slice), 'The end.');
    assert.equal(copy.leftOut, false);
  });
});
