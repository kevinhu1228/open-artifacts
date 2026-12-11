import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TextSizeStyle } from '@openartifactsai/motion-core';
import { sizeRowPreviewPx, sizeStyleChanges, sizeStyleRows, wornSizeStyle } from '../src/layers/text-size-styles.ts';

const size = (name: TextSizeStyle['name'], px: number, extra: Partial<TextSizeStyle> = {}): TextSizeStyle => ({ name, px, weight: 400, italic: 0, leading: 1.2, tracking: 0, ...extra });
const sizes = [size('body', 32), size('large', 64, { weight: 700, leading: 1.1 }), size('huge', 900)];

describe('the film’s sizes on a line of words', () => {
  it('offers those within the size field’s range, two or more, and none in an svg', () => {
    assert.deepEqual(sizeStyleRows(sizes, 'scene/title', { min: 8, max: 600 })?.map((row) => row.name), ['body', 'large']);
    assert.equal(sizeStyleRows(sizes, 'scene/title', { min: 40, max: 600 }), null);
    assert.equal(sizeStyleRows(sizes, 'scene/logo/text', { min: 8, max: 600 }), null);
  });

  it('wears a size whose size and line height it shows', () => {
    assert.equal(wornSizeStyle(sizes, { px: 64.2, leading: 1.1 }, false), 'large');
    assert.equal(wornSizeStyle(sizes, { px: 64, leading: 1.4 }, false), null);
    assert.equal(wornSizeStyle(sizes, { px: 32, leading: 'normal' }, false), 'body');
    assert.equal(wornSizeStyle(sizes, { px: 64, leading: 1.1 }, true), null);
  });

  it('sets what differs from the film and puts back what the film gives', () => {
    const film = { weight: 400, italic: 0 as const, px: 32, leading: 1.2, tracking: 0, align: 'left' as const };
    assert.deepEqual(sizeStyleChanges(sizes[1]!, film), [
      ['px', 64],
      ['weight', 700],
      ['italic', null],
      ['leading', 1.1],
      ['tracking', null],
    ]);
    assert.deepEqual(sizeStyleChanges(sizes[0]!, film), [
      ['px', null],
      ['weight', null],
      ['italic', null],
      ['leading', null],
      ['tracking', null],
    ]);
  });

  it('keeps Bold and Italic set by hand where the sizes leave them be', () => {
    const film = { weight: 400, italic: 0 as const, px: 32, leading: 1.2, tracking: 0, align: 'left' as const };
    const shown = { weight: 700, italic: true, boldFrom: 600, weightOf: (weight: number) => weight, worn: sizes[0]! };
    const picked = new Map(sizeStyleChanges(size('small', 20), film, shown));
    assert.equal(picked.get('weight'), 700, 'a bold line stays bold');
    assert.equal(picked.get('italic'), 1, 'an italic line stays italic');
    const large = new Map(sizeStyleChanges(sizes[1]!, film, { ...shown, weight: 400, italic: false }));
    assert.equal(large.get('weight'), 700, 'a bold size is bold');
    assert.equal(large.get('italic'), null);
  });

  it('draws a size’s name between 13 and 18 pixels', () => {
    assert.equal(sizeRowPreviewPx(10), 13);
    assert.equal(Math.round(sizeRowPreviewPx(96)), 18);
    assert.equal(sizeRowPreviewPx(300), 18);
  });
});
