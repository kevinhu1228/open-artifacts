import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { emptyCanvas } from '@openartifactsai/design-core';
import { isUntouchedStarter, STARTER_SIZES, starterContent, starterSource } from '../src/lib/starter.ts';

const desktop = STARTER_SIZES.find((size) => size.id === 'desktop')!;
const letter = STARTER_SIZES.find((size) => size.id === 'letter')!;
const path = 'Artboard.dc.html';
const placed = () => {
  const canvas = emptyCanvas();
  return { ...canvas, boards: { [path]: { x: 0, y: 0, w: desktop.w, h: desktop.h, title: desktop.title } }, order: [path] };
};

describe('the first artboard of an empty canvas', () => {
  it('comes in four sizes', () => {
    assert.deepEqual(
      STARTER_SIZES.map((size) => `${size.title} ${size.w}×${size.h}`),
      ['Desktop 1440×1024', 'Phone 390×844', 'Square 1080×1080', 'Letter 816×1056'],
    );
  });

  it('starts with a heading and a line, a button or body text by size', () => {
    const page = starterContent(desktop);
    assert.match(page, /<h1 style="[^"]*font-size: 112px;[^"]*">Heading<\/h1>/);
    assert.match(page, />A line of text</);
    assert.match(page, />Button</);
    assert.match(page, /justify-content: center;/);
    assert.match(page, /padding: 120px;/);
    const paper = starterContent(letter);
    assert.doesNotMatch(paper, />Button</);
    assert.match(paper, />Body text goes here\./);
    assert.match(starterSource(desktop), /width: 1440px; height: 1024px;/);
  });

  it('is untouched while it is the only thing on the canvas, as it was added', () => {
    const source = starterSource(desktop);
    const started = { path, size: desktop, source };
    assert.equal(isUntouchedStarter(placed(), source, started), true);
    assert.equal(isUntouchedStarter(placed(), source.replace('>Heading<', '>Hello<'), started), false, 'its words changed');
    assert.equal(isUntouchedStarter({ ...placed(), boards: { [path]: { ...placed().boards[path]!, w: 1200 } } }, source, started), false, 'resized');
    assert.equal(isUntouchedStarter({ ...placed(), boards: { [path]: { ...placed().boards[path]!, title: 'Home' } } }, source, started), false, 'renamed');
    assert.equal(isUntouchedStarter({ ...placed(), notes: { n1: { x: 0, y: 0, text: 'hi' } } }, source, started), false, 'a note added');
    assert.equal(isUntouchedStarter({ ...placed(), boards: { ...placed().boards, 'B.dc.html': { x: 0, y: 0, w: 10, h: 10 } } }, source, started), false, 'another artboard');
  });
});
