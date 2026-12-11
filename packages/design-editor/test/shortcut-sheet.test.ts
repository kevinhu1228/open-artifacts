import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isCharacterPress, isHelpPress, shownGroups, type SheetOffer } from '../src/lib/shortcut-sheet.ts';

const all: SheetOffer = { editable: true, comments: true, steps: true, tables: true };
const titles = (groups: { title: string }[]): string[] => groups.map((group) => group.title);
const row = (groups: ReturnType<typeof shownGroups>, label: string) => groups.flatMap((group) => group.rows).find((each) => each.label === label);

describe('the keyboard shortcuts sheet', () => {
  it('lists General, Tools, Text, Objects and View while editing', () => {
    assert.deepEqual(titles(shownGroups(all, true, true)), ['General', 'Tools', 'Text', 'Objects', 'View']);
  });

  it('keeps General and View with nothing to edit', () => {
    const shown = shownGroups({ ...all, editable: false }, true, true);
    assert.deepEqual(titles(shown), ['General', 'View']);
    assert.equal(row(shown, 'Undo'), undefined);
    assert.deepEqual(row(shown, 'Keyboard shortcuts')?.keys, ['⌘/']);
  });

  it('leaves single keys out while they are off, and rows with no key left', () => {
    const shown = shownGroups(all, false, true);
    assert.equal(titles(shown).includes('Tools'), false, 'every tool key is a letter, ⇧P included');
    assert.equal(row(shown, 'Select'), undefined);
    assert.equal(row(shown, 'Comment'), undefined);
    assert.deepEqual(row(shown, 'Bring to front')?.keys, ['⌥⌘]']);
    assert.deepEqual(row(shown, 'Scale')?.keys, ['⌘K']);
  });

  it('lists the artboard steps and comments only when they are offered', () => {
    const shown = shownGroups({ ...all, steps: false, comments: false, tables: false }, true, true);
    assert.equal(row(shown, 'Next artboard'), undefined);
    assert.equal(row(shown, 'Comment'), undefined);
    assert.equal(row(shown, 'Table'), undefined);
  });

  it('writes Ctrl chords away from Apple', () => {
    assert.deepEqual(row(shownGroups(all, true, false), 'Duplicate')?.keys, ['Ctrl+D']);
  });
});

describe('single-key presses', () => {
  it('is a character with no ⌘, Ctrl or Alt; Shift may be held', () => {
    assert.equal(isCharacterPress({ key: 'v', meta: false, alt: false }), true);
    assert.equal(isCharacterPress({ key: 'N', meta: false, alt: false }), true);
    assert.equal(isCharacterPress({ key: ']', meta: false, alt: false }), true);
    assert.equal(isCharacterPress({ key: 'v', meta: true, alt: false }), false);
    assert.equal(isCharacterPress({ key: 'å', meta: false, alt: true }), false);
    assert.equal(isCharacterPress({ key: ' ', meta: false, alt: false }), false);
    assert.equal(isCharacterPress({ key: 'Escape', meta: false, alt: false }), false);
    assert.equal(isCharacterPress({ key: 'Backspace', meta: false, alt: false }), false);
  });

  it('⌘/ is the sheet', () => {
    assert.equal(isHelpPress({ key: '/', meta: true, alt: false }), true);
    assert.equal(isHelpPress({ key: '/', meta: false, alt: false }), false);
  });
});
