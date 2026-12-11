import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyOps, blocksFromJson, blocksToMarkdown, type DocState, docToJson, docXml, parseMarkdown, Refusal, type Session } from '../src/index.ts';

const idsFor = (session: Session) => ({ take: () => `${session.sess}.${session.next++}` });

test('a <details> is a toggle: a bullet whose first line is its summary', () => {
  const session: Session = { sess: 't1', next: 1 };
  const blocks = parseMarkdown(
    '<details><summary>Risks</summary>\n\nLate **vendor**.\n\n- One\n</details>\n\n<details>\n<summary>Costs</summary>\nSmall.\n</details>\n\nAfter.',
    idsFor(session),
  );
  assert.equal(blocks.length, 2);
  const [list, after] = blocks;
  assert.equal(list!.type, 'list');
  assert.equal(list!.attrs?.kind, 'bullet');
  assert.equal(list!.children!.length, 2);
  const [risks, costs] = list!.children!;
  assert.equal(risks!.attrs?.toggle, true);
  assert.deepEqual(
    risks!.children!.map(block => block.type),
    ['paragraph', 'paragraph', 'list'],
  );
  assert.equal(costs!.children![0]!.inline!.map(item => ('ch' in item ? item.ch : '')).join(''), 'Costs');
  assert.equal(after!.type, 'paragraph');
  assert.equal(
    blocksToMarkdown(blocks),
    '<details><summary>Risks</summary>\n\nLate **vendor**.\n\n- One\n\n</details>\n<details><summary>Costs</summary>\n\nSmall.\n\n</details>\n\nAfter.',
  );
});

test('an empty toggle reads back as one, and toggles nest', () => {
  const session: Session = { sess: 't2', next: 1 };
  const blocks = parseMarkdown(
    '<details><summary>Outer</summary>\n\n<details><summary>Inner</summary>\n\nDeep.\n\n</details>\n\n</details>\n\n<details><summary>Empty</summary></details>',
    idsFor(session),
  );
  const items = blocks[0]!.children!;
  assert.equal(items.length, 2);
  const inner = items[0]!.children![1]!;
  assert.equal(inner.type, 'list');
  assert.equal(inner.children![0]!.attrs?.toggle, true);
  assert.equal(items[1]!.children!.length, 1);
  assert.equal(blocksToMarkdown([blocks[0]!]).split('\n').at(-1), '</details>');
});

test('set toggle turns a bullet into a toggle and back; only bullets take one', () => {
  const session: Session = { sess: 't3', next: 1 };
  const doc: DocState = { rev: 1, blocks: parseMarkdown('- Plan\n\n1. First', idsFor(session)) };
  const bullet = doc.blocks[0]!.children![0]!;
  const numbered = doc.blocks[1]!.children![0]!;
  const on = applyOps(doc, [{ op: 'set', target: { kind: 'blocks', ids: [bullet.id] }, attrs: { toggle: true } }], session);
  assert.match(docXml(on.doc), /<listItem id='[^']+' toggle='1'>/);
  assert.deepEqual((docToJson(on.doc).content as { content: { attrs: { toggle: boolean } }[] }[])[0]!.content[0]!.attrs.toggle, true);
  const off = applyOps(on.doc, [{ op: 'set', target: { kind: 'blocks', ids: [bullet.id] }, attrs: { toggle: null } }], session);
  assert.doesNotMatch(docXml(off.doc), /toggle=/);
  assert.throws(
    () => applyOps(doc, [{ op: 'set', target: { kind: 'blocks', ids: [numbered.id] }, attrs: { toggle: true } }], session),
    (error: Refusal) => error.code === 'bad_target',
  );
  // A list made numbered leaves no toggles in it.
  const renumbered = applyOps(on.doc, [{ op: 'set', target: { kind: 'blocks', ids: [doc.blocks[0]!.id] }, attrs: { kind: 'ordered' } }], session);
  assert.doesNotMatch(docXml(renumbered.doc), /toggle=/);
});

test('the editor JSON carries a toggle both ways', () => {
  const session: Session = { sess: 't4', next: 1 };
  const blocks = blocksFromJson(
    [
      {
        type: 'list',
        attrs: { kind: 'bullet' },
        content: [{ type: 'listItem', attrs: { toggle: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Fold' }] }] }],
      },
    ],
    idsFor(session),
  );
  assert.equal(blocks[0]!.children![0]!.attrs?.toggle, true);
});

test('a bulleted list with a toggle in it reads back as one list', () => {
  const session: Session = { sess: 't5', next: 1 };
  const blocks = parseMarkdown('- Plain\n<details><summary>Folded</summary>\n\nInside.\n\n</details>\n- After', idsFor(session));
  assert.equal(blocks.length, 1);
  assert.deepEqual(
    blocks[0]!.children!.map(item => !!item.attrs?.toggle),
    [false, true, false],
  );
  assert.equal(blocksToMarkdown(blocks), '- Plain\n<details><summary>Folded</summary>\n\nInside.\n\n</details>\n- After');
});
