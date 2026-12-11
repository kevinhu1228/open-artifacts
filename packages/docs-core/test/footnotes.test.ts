import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyOps,
  type Block,
  blocksToMarkdown,
  type DocState,
  docToJson,
  docXml,
  footnoteNumbers,
  footnotesForPrint,
  isAtom,
  noteKeyOf,
  parseMarkdown,
  Refusal,
  type Session,
} from '../src/index.ts';

const idsFor = (session: Session) => ({ take: () => `${session.sess}.${session.next++}` });
const text = (block: Block) => (block.inline ?? []).map(item => (isAtom(item) ? (item.atom === 'footnote' ? `[${String(item.attrs?.footnote)}]` : '') : item.ch)).join('');

test('[^1] and its [^1]: line are a footnote: a number in the text and a note paragraph with the same key', () => {
  const blocks = parseMarkdown('Tea grows on hills.[^a] And rivers.[^7]\n\n[^7]: Rivers note.\n[^a]: Hills note,\n    on two lines.\n\n    A second paragraph.\n\nAfter.', idsFor({ sess: 'f1', next: 1 }));
  assert.deepEqual(
    blocks.map(block => [text(block), noteKeyOf(block)]),
    [
      [`Tea grows on hills.[${String(blocks[2]!.attrs?.footnote)}] And rivers.[7]`, null],
      ['Rivers note.', 7],
      ['Hills note, on two lines.', blocks[2]!.attrs?.footnote],
      ['A second paragraph.', blocks[2]!.attrs?.footnote],
      ['After.', null],
    ],
  );
  assert.deepEqual([...footnoteNumbers(blocks).values()], [1, 2]);
  assert.match(docXml({ rev: 1, blocks }), /<footnote id='[^']+' footnote='7'\/>/);
  assert.match(docXml({ rev: 1, blocks }), /<paragraph id='[^']+' footnote='7'><t id='[^']+'>Rivers note\.<\/t><\/paragraph>/);
  assert.equal((docToJson({ rev: 1, blocks }).content as { attrs: { footnote?: number } }[])[1]!.attrs.footnote, 7);
});

test('markdown out numbers footnotes in the order they appear and indents a note’s later paragraphs', () => {
  const blocks = parseMarkdown('One.[^b] Two.[^a]\n\n[^a]: First note.\n\n[^b]: Second note.\n\n    More of it.', idsFor({ sess: 'f2', next: 1 }));
  assert.equal(blocksToMarkdown(blocks), 'One.[^1] Two.[^2]\n\n[^2]: First note.\n\n[^1]: Second note.\n\n    More of it.');
});

test('an agent’s footnotes land at the root’s end with keys of their own', () => {
  const session: Session = { sess: 'f3', next: 1 };
  const doc: DocState = { rev: 1, blocks: parseMarkdown('Intro.[^1]\n\n## Later\n\nEnd.\n\n[^1]: Old note.', idsFor(session)) };
  const later = doc.blocks[1]!;
  const { doc: after } = applyOps(doc, [{ op: 'insert', target: { kind: 'blocks', ids: [later.id] }, side: 'after', source: { markdown: 'New words.[^1]\n\n[^1]: New note.' } }], session, { guards: true });
  const notes = after.blocks.filter(block => noteKeyOf(block) !== null);
  assert.deepEqual(after.blocks.map(text).slice(0, 4), ['Intro.[1]', 'Later', `New words.[${String(notes[1]!.attrs?.footnote)}]`, 'End.']);
  assert.deepEqual(notes.map(text), ['Old note.', 'New note.']);
  assert.notEqual(notes[1]!.attrs?.footnote, 1);
  assert.ok(after.blocks.slice(-2).every(block => noteKeyOf(block) !== null));
});

test('an agent can add a number after words and its note as two inserts, and a bad key is refused', () => {
  const session: Session = { sess: 'f4', next: 1 };
  const doc: DocState = { rev: 1, blocks: parseMarkdown('Claim here.', idsFor(session)) };
  const para = doc.blocks[0]!;
  const last = para.inline!.at(-1)!;
  const { doc: after } = applyOps(
    doc,
    [
      { op: 'insert', target: { kind: 'chars', range: [last.id, last.id] }, side: 'after', source: { as: 'inline', from: { kind: 'inline', content: [{ type: 'footnote', footnote: 42 }] } } },
      { op: 'insert', target: { kind: 'root' }, source: { as: 'blocks', from: { kind: 'blocks', content: [{ type: 'paragraph', footnote: 42, content: [{ type: 'text', text: 'Source.' }] }] } } },
    ],
    session,
    { guards: true },
  );
  assert.deepEqual(after.blocks.map(text), ['Claim here.[42]', 'Source.']);
  assert.equal(noteKeyOf(after.blocks[1]!), 42);
  assert.throws(
    () => applyOps(doc, [{ op: 'insert', target: { kind: 'chars', range: [last.id, last.id] }, side: 'after', source: { as: 'inline', from: { kind: 'inline', content: [{ type: 'footnote', footnote: 0 }] } } }], session, { guards: true }),
    (error: unknown) => error instanceof Refusal && error.code === 'bad_attr',
  );
});

test('a printed file shows raised numbers and notes that open with theirs; a note no number points to is left out', () => {
  const blocks = parseMarkdown('A.[^x] B.[^y]\n\n[^y]: Why.\n\n[^x]: Ex.\n\n[^z]: Orphan.', idsFor({ sess: 'f5', next: 1 }));
  const printed = footnotesForPrint(blocks);
  const shown = (block: Block) => (block.inline ?? []).map(item => (isAtom(item) ? '' : item.marks?.baseline === 'super' ? `^${item.ch}` : item.ch)).join('');
  assert.deepEqual(printed.map(shown), ['A.^1 B.^2', '^2 Why.', '^1 Ex.']);
  assert.ok(printed.every(block => block.attrs?.footnote === undefined));
});
