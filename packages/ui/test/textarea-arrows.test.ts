/** Where Safari's arrows go astray in textareas with right-to-left text. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { arrowGoesAstray, lastWordWraps, numberEndBeforeCaret, tabbedLastLine } from '../src/textarea-arrows.ts';

describe('arrowGoesAstray', () => {
  it('flags a line of only punctuation or spaces', () => {
    assert.equal(arrowGoesAstray('...\nשלום', 2), true);
    assert.equal(arrowGoesAstray('שלום עולם', 3), false);
  });

  it('flags a last word that is one letter with its marks, once the caret reaches it', () => {
    const text = 'שלום בָּ';
    assert.equal(arrowGoesAstray(text, text.length), true);
    assert.equal(arrowGoesAstray(text, 2), false);
    assert.equal(arrowGoesAstray('ב', 0), true);
  });

  it('flags a lone Arabic digit or a direction control beside the caret', () => {
    assert.equal(arrowGoesAstray('مرحبا ٣ عالم', 7), true);
    assert.equal(arrowGoesAstray('مرحبا ٣٤ عالم', 7), false);
    assert.equal(arrowGoesAstray('abc\u202bdef', 4), true);
  });
});

describe('tabbedLastLine', () => {
  it('finds a last line that starts with a tab while the caret is on it', () => {
    const text = 'שלום\n\tcode';
    assert.equal(tabbedLastLine(text, text.length), '\tcode');
    assert.equal(tabbedLastLine(text, 2), undefined);
    assert.equal(tabbedLastLine('\tonly', 3), undefined);
    assert.equal(tabbedLastLine('a\n\t٣', 4), undefined);
  });
});

describe('lastWordWraps', () => {
  it('lays words out greedily and says whether the last starts a row', () => {
    assert.equal(lastWordWraps([40, 40], 10, 100), false);
    assert.equal(lastWordWraps([40, 40, 30], 10, 100), true);
    assert.equal(lastWordWraps([120], 10, 100), true);
  });
});

describe('numberEndBeforeCaret', () => {
  const never = (): boolean => false;
  const always = (): boolean => true;

  it('finds a line that is only an Arabic-digit number, in text with right-to-left letters', () => {
    const value = 'مرحبا\n١٢٣';
    assert.equal(numberEndBeforeCaret({ value, caret: value.length, wraps: never }, false), value.length);
    assert.equal(numberEndBeforeCaret({ value: 'abc\n١٢٣', caret: 7, wraps: never }, false), undefined);
  });

  it('needs the number’s last word to wrap when the line holds more', () => {
    const value = 'مرحبا ١٢٣';
    assert.equal(numberEndBeforeCaret({ value, caret: value.length, wraps: never }, false), undefined);
    assert.equal(numberEndBeforeCaret({ value, caret: value.length, wraps: always }, false), value.length);
  });

  it('only at a line end, and steps back over punctuation by word', () => {
    const value = 'مرحبا\n١٢٣.';
    assert.equal(numberEndBeforeCaret({ value, caret: value.length, wraps: never }, false), undefined);
    assert.equal(numberEndBeforeCaret({ value, caret: value.length, wraps: never }, true), undefined);
    const mid = 'مرحبا\n١٢٣\nx';
    assert.equal(numberEndBeforeCaret({ value: mid, caret: 9, wraps: never }, false), 9);
    assert.equal(numberEndBeforeCaret({ value: mid, caret: 8, wraps: never }, false), undefined);
  });
});
