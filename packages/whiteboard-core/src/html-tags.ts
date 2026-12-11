/**
 * A small reader for clipboard HTML: the tags of a string in order, with
 * their attributes, and the text between them. It does not build a tree
 * and does not need a page, so the board's paste rules run anywhere.
 */

/** One tag as written: its lower-case name, whether it closes, its attributes (names lower-case). */
export interface HtmlTag {
  name: string;
  closing: boolean;
  attributes: ReadonlyMap<string, string>;
  /** Where the tag starts and ends in the string. */
  from: number;
  to: number;
}

/** A piece of clipboard HTML: a tag, a comment (its inner text in `comment`), or the text between. */
export type HtmlPiece = { tag: HtmlTag } | { comment: string; from: number; to: number } | { text: string; from: number; to: number };

/** Whether a character may be part of an attribute name. */
function isNameChar(char: string | undefined): boolean {
  return char !== undefined && char.trim() !== '' && !'"\'<>/='.includes(char);
}

/** Reads the attributes of a tag body (after its name); `undefined` when the body is malformed. */
function readAttributes(html: string, at: number): { attributes: Map<string, string>; end: number } | undefined {
  const attributes = new Map<string, string>();
  let index = at;
  for (;;) {
    while (index < html.length && /\s/.test(html[index] ?? '')) index += 1;
    const char = html[index];
    if (char === undefined) return undefined;
    if (char === '>') return { attributes, end: index + 1 };
    if (char === '/' && html[index + 1] === '>') return { attributes, end: index + 2 };
    if (!isNameChar(char)) return undefined;
    let nameEnd = index;
    while (isNameChar(html[nameEnd])) nameEnd += 1;
    const name = html.slice(index, nameEnd).toLowerCase();
    index = nameEnd;
    while (/\s/.test(html[index] ?? '')) index += 1;
    if (html[index] !== '=') {
      if (!attributes.has(name)) attributes.set(name, '');
      continue;
    }
    index += 1;
    while (/\s/.test(html[index] ?? '')) index += 1;
    const quote = html[index];
    let value: string;
    if (quote === '"' || quote === "'") {
      const close = html.indexOf(quote, index + 1);
      if (close < 0) return undefined;
      value = html.slice(index + 1, close);
      index = close + 1;
    } else {
      let valueEnd = index;
      while (valueEnd < html.length && !/[\s>]/.test(html[valueEnd] ?? '')) valueEnd += 1;
      value = html.slice(index, valueEnd);
      index = valueEnd;
    }
    if (!attributes.has(name)) attributes.set(name, decodeHtmlEntities(value));
  }
}

/** Decodes the character references clipboard HTML uses in attribute values and text. */
export function decodeHtmlEntities(text: string): string {
  if (!text.includes('&')) return text;
  const named: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
    if (ref.startsWith('#')) {
      const code = ref[1] === 'x' || ref[1] === 'X' ? Number.parseInt(ref.slice(2), 16) : Number.parseInt(ref.slice(1), 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return named[ref.toLowerCase()] ?? whole;
  });
}

/** A tag's slash (when it closes) and name, read where the tag starts. */
const TAG_START = /(\/?)([A-Za-z][\w:-]*)/y;

/**
 * The pieces of clipboard HTML in order. Stops (yielding `undefined`)
 * at a tag it cannot read, so callers can give up on broken markup.
 */
export function* htmlPieces(html: string): Generator<HtmlPiece | undefined> {
  let index = 0;
  while (index < html.length) {
    const open = html.indexOf('<', index);
    if (open < 0) {
      yield { text: html.slice(index), from: index, to: html.length };
      return;
    }
    if (open > index) yield { text: html.slice(index, open), from: index, to: open };
    if (html.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open + 4);
      const inner = end < 0 ? html.slice(open + 4) : html.slice(open + 4, end);
      index = end < 0 ? html.length : end + 3;
      yield { comment: inner, from: open, to: index };
      continue;
    }
    // Declarations and processing instructions (`<!DOCTYPE …>`, `<?xml …?>`) say nothing to a paste.
    if ('!?'.includes(html[open + 1] ?? '') && html[open + 1] !== undefined) {
      const end = html.indexOf('>', open);
      index = end < 0 ? html.length : end + 1;
      continue;
    }
    TAG_START.lastIndex = open + 1;
    const start = TAG_START.exec(html);
    if (start === null) {
      yield { text: '<', from: open, to: open + 1 };
      index = open + 1;
      continue;
    }
    const closing = start[1] === '/';
    const name = (start[2] ?? '').toLowerCase();
    const nameEnd = TAG_START.lastIndex;
    const body = readAttributes(html, nameEnd);
    if (body === undefined) {
      yield undefined;
      return;
    }
    yield { tag: { name, closing, attributes: body.attributes, from: open, to: body.end } };
    index = body.end;
  }
}
