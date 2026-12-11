/**
 * The first artboard of an empty canvas, picked by size from the start
 * card: Desktop, Phone, Square or Letter, each with a heading, a line of
 * text and (most) a button or body text, ready to be typed over.
 */

import type { Canvas } from '@openartifactsai/design-core';
import { newBoardSource } from './frame.ts';

export type StarterId = 'desktop' | 'phone' | 'square' | 'letter';

export interface StarterSize {
  id: StarterId;
  title: string;
  w: number;
  h: number;
  pad: number;
  heading: number;
  line: number;
  justify: 'center' | 'flex-start' | 'flex-end';
  button?: { size: number; align: 'flex-start' | 'stretch' };
  body?: number;
}

export const STARTER_SIZES: readonly StarterSize[] = [
  { id: 'desktop', title: 'Desktop', w: 1440, h: 1024, pad: 120, heading: 112, line: 36, justify: 'center', button: { size: 24, align: 'flex-start' } },
  { id: 'phone', title: 'Phone', w: 390, h: 844, pad: 32, heading: 48, line: 18, justify: 'flex-end', button: { size: 17, align: 'stretch' } },
  { id: 'square', title: 'Square', w: 1080, h: 1080, pad: 96, heading: 120, line: 40, justify: 'flex-end' },
  { id: 'letter', title: 'Letter', w: 816, h: 1056, pad: 96, heading: 56, line: 22, justify: 'flex-start', body: 18 },
];

export const STARTER_WORDS = {
  heading: 'Heading',
  line: 'A line of text',
  button: 'Button',
  body: 'Body text goes here. Use it for an introduction, a summary or the first paragraph of a longer piece. It wraps to the width of the page and grows as more words are added.',
} as const;

export const START_HEADING = 'Nothing here yet';
export const START_LINE = 'Choose a first artboard.';

const FACE = 'system-ui, sans-serif';
const INK = '#141414';
const MUTED = '#6b6b6b';

const px = (value: number): string => `${Math.round(value)}px`;
const css = (style: Record<string, string | number>): string =>
  Object.entries(style)
    .map(([key, value]) => `${key}: ${value};`)
    .join(' ');
const tag = (name: string, style: Record<string, string | number>, words: string): string => `<${name} style="${css(style)}">${words}</${name}>`;

/** The markup inside the artboard's root. */
export function starterContent(size: StarterSize): string {
  const parts = [
    tag('h1', { margin: 0, 'font-family': FACE, 'font-size': px(size.heading), 'font-weight': 600, 'line-height': 1.2, color: INK }, STARTER_WORDS.heading),
    tag('div', { 'font-size': px(size.line), 'line-height': 1.35, color: MUTED }, STARTER_WORDS.line),
  ];
  if (size.button) {
    parts.push(
      tag(
        'div',
        {
          'align-self': size.button.align,
          'margin-top': px(size.line * 0.9),
          padding: `${px(size.button.size * 0.8)} ${px(size.button.size * 1.5)}`,
          'border-radius': '10px',
          'background-color': INK,
          color: '#ffffff',
          'font-size': px(size.button.size),
          'font-weight': 600,
          'text-align': 'center',
        },
        STARTER_WORDS.button,
      ),
    );
  }
  if (size.body !== undefined) parts.push(tag('div', { 'margin-top': px(size.line), 'font-size': px(size.body), 'line-height': 1.6, color: INK }, STARTER_WORDS.body));
  const column = {
    'box-sizing': 'border-box',
    display: 'flex',
    'flex-direction': 'column',
    'justify-content': size.justify,
    gap: px(size.line * 0.3),
    height: '100%',
    padding: px(size.pad),
    'font-family': FACE,
  };
  return `\n<div style="${css(column)}">\n  ${parts.join('\n  ')}\n</div>\n`;
}

export const starterSource = (size: StarterSize): string => newBoardSource({ title: size.title, width: size.w, height: size.h, content: starterContent(size) });

/** Canvas entry keys a starter has; any other means it was changed. */
const STARTER_KEYS = new Set(['x', 'y', 'w', 'h', 'title', 'page']);

/**
 * Whether the canvas is still just the starter as it was added: one
 * artboard of its size and title, its file as written, nothing else on
 * the canvas and no second page.
 */
export function isUntouchedStarter(canvas: Canvas, source: string | null | undefined, started: { path: string; size: StarterSize; source: string }): boolean {
  const paths = Object.keys(canvas.boards);
  const entry = canvas.boards[started.path];
  if (paths.length !== 1 || !entry || Object.keys(canvas.notes).length > 0 || canvas.pages.length > 1) return false;
  if (entry.w !== started.size.w || entry.h !== started.size.h || entry.title !== started.size.title) return false;
  if (Object.entries(entry).some(([key, value]) => value !== undefined && !STARTER_KEYS.has(key))) return false;
  return source === started.source;
}
