/**
 * Plain text pasted with no HTML beside it, read for the formatting it
 * writes out: Markdown's bold, italic, links, headings and lists, or, in
 * text that is not Markdown, the lists it lays out line by line.
 */

import { pastedHref, marksOfLooks, PASTE_READ_LIMITS, type PastedLine, type PastedLook } from './pasted-lines.ts';
import { createCodeSpanScanner, escapeInlineMarkdown, tokenizeInlineMarkdown, type InlineToken } from './text/inline-markdown.ts';

/* ------------------------------------------------------------------------ */
/* Is it Markdown?                                                          */
/* ------------------------------------------------------------------------ */

const isLetterOrDigit = (char: string): boolean => /^[\p{L}\p{N}]$/u.test(char);

/** Whether `**` at `at` opens a bold word: after the line's start, a space or an opening mark, before a word. */
function opensBold(line: string, at: number): boolean {
  const before = line[at - 1];
  const code = line.codePointAt(at + 2);
  const first = code === undefined ? undefined : String.fromCodePoint(code);
  const afterSpace = before === undefined || /\s/.test(before) || '(["\''.includes(before);
  return afterSpace && first !== undefined && (isLetterOrDigit(first) || '[*`"\'('.includes(first));
}

/** Whether `**` at `at` ends a bold word: before the line's end, a space or punctuation. */
function endsBold(line: string, at: number): boolean {
  const after = line[at + 2];
  return after === undefined || /\s/.test(after) || '.,:;!?)]"\''.includes(after);
}

/** Whether a line has a bold word written `**like this**` (no stars inside but its first character, no space before the end). */
function hasBoldWord(line: string): boolean {
  for (let open = line.indexOf('**'); open >= 0; open = line.indexOf('**', open + 1)) {
    if (!opensBold(line, open)) continue;
    const close = line.indexOf('*', open + 3);
    if (close < 0 || !line.startsWith('**', close)) continue;
    if ((close === open + 3 || !/\s/.test(line[close - 1]!)) && endsBold(line, close)) return true;
  }
  return false;
}

/** Whether pasted plain text writes formatting in Markdown: a bold word, or a link to a web address. */
export function looksLikeMarkdown(text: string): boolean {
  if (text.includes('](http://') || text.includes('](https://')) return true;
  return text.split(/\r\n|\r|\n/).some(hasBoldWord);
}

/* ------------------------------------------------------------------------ */
/* Tidying Markdown into lines the inline reader takes                      */
/* ------------------------------------------------------------------------ */

/** The `>` quote marks a line starts with (each with up to 3 spaces before and one after). */
function quotePrefixLength(line: string): number {
  let at = 0;
  for (;;) {
    let next = at;
    while (next - at < 3 && line[next] === ' ') next++;
    if (line[next] !== '>') return at;
    next++;
    if (line[next] === ' ') next++;
    at = next;
  }
}

/** The run of 3 or more backticks or tildes a fence line starts with. */
function fenceRun(bare: string): string | undefined {
  const mark = bare[0];
  if (mark !== '`' && mark !== '~') return undefined;
  let end = 0;
  while (bare[end] === mark) end++;
  return end >= 3 ? bare.slice(0, end) : undefined;
}

/** A line of a code block as inline code: a backtick run longer than any inside it, spaced where a backtick or backslash would join it. */
function asInlineCode(line: string): string {
  if (line.trim() === '') return '';
  const longest = Math.max(0, ...(line.match(/`+/g) ?? []).map((run) => run.length));
  const ticks = '`'.repeat(longest + 1);
  const edgeTick = line.trimStart().startsWith('`') || line.trimEnd().endsWith('`');
  const [before, after] = edgeTick ? [' ', ' '] : ['', line.endsWith('\\') ? ' ' : ''];
  return ticks + before + line + after + ticks;
}

/** Whether a trimmed line is a table row written with pipes. */
const isPipeRow = (trimmed: string): boolean => trimmed.length >= 2 && trimmed.startsWith('|') && trimmed.endsWith('|');

/** Whether a trimmed line is a table's separator row (`|---|:--:|`). */
function isSeparatorRow(trimmed: string): boolean {
  return isPipeRow(trimmed) && rowCells(trimmed).every((cell) => /^ *:?-+:? *$/.test(cell));
}

/** A pipe row's cells (pipes escaped with a backslash stay in their cell). */
const rowCells = (trimmed: string): string[] => trimmed.slice(1, -1).split(/(?<!\\)\|/);

/** Whether rows of pipes read as a table: a header, then a separator row with as many columns. */
function isPipeTable(rows: readonly string[]): boolean {
  const [header = '', separator = ''] = rows.map((row) => row.trim());
  return rows.length >= 2 && rows.length <= 20_000 && isSeparatorRow(separator) && rowCells(header).length === rowCells(separator).length;
}

/** Text with code spans and escaped characters blanked out, same length, for finding the stars that format. */
function starsThatCount(text: string): string {
  const unescaped = text.replace(/\\[\\*`[\]|]/g, '  ');
  const next = createCodeSpanScanner(unescaped);
  let blanked = '';
  let from = 0;
  for (let span = next(0); span !== undefined; span = next(span.end)) {
    blanked += unescaped.slice(from, span.start) + ' '.repeat(span.end - span.start);
    from = span.end;
  }
  return blanked + unescaped.slice(from);
}

const isAsciiWordChar = (char: string): boolean => /^[A-Za-z0-9]$/.test(char);
const ASCII_PUNCTUATION = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';
const isAsciiPunctuation = (char: string): boolean => char.length === 1 && ASCII_PUNCTUATION.includes(char);

/** A run of stars: where it is, how long, whether it can open or close emphasis, and how many of its stars found a partner. */
interface StarRun {
  at: number;
  size: number;
  opens: boolean;
  closes: boolean;
  paired: number;
}

/**
 * The runs of stars that can format (not in code or escaped). A run can
 * close when a visible character comes before it and open when one comes
 * after it; a single star with a letter or digit on one side and
 * punctuation on the other does neither on the punctuation side.
 */
function starRuns(text: string): StarRun[] {
  return [...starsThatCount(text).matchAll(/\*+/g)].map(({ index: at, 0: stars }) => {
    const before = text.charAt(at - 1);
    const after = text.charAt(at + stars.length);
    const single = stars.length === 1;
    const tight = (word: string, mark: string): boolean => single && isAsciiWordChar(word) && isAsciiPunctuation(mark);
    return { at, size: stars.length, closes: /\S/.test(before) && !tight(after, before), opens: /\S/.test(after) && !tight(before, after), paired: 0 };
  });
}

/** Pairs runs that close with the runs still waiting before them, nearest first, star by star. */
function pairStarRuns(runs: readonly StarRun[]): void {
  const waiting: StarRun[] = [];
  for (const run of runs) {
    while (run.closes && run.paired < run.size && waiting.length > 0) {
      const opener = waiting[waiting.length - 1]!;
      const count = Math.min(run.size - run.paired, opener.size - opener.paired);
      run.paired += count;
      opener.paired += count;
      if (opener.paired === opener.size) waiting.pop();
    }
    if (run.opens && run.paired < run.size) waiting.push(run);
  }
}

/** Stars escaped where they cannot pair up into emphasis: a run none of whose stars found a partner is escaped whole. */
function starsEscapedWhereLoose(text: string): string {
  if (!text.includes('*')) return text;
  const runs = starRuns(text);
  pairStarRuns(runs);
  const loose = new Map(runs.filter((run) => run.paired === 0).map((run) => [run.at, run.size]));
  let written = '';
  for (let at = 0; at < text.length; at++) {
    const size = loose.get(at);
    if (size === undefined) written += text[at];
    else {
      written += '\\*'.repeat(size);
      at += size - 1;
    }
  }
  return written;
}

/** `text` with `change` applied to the parts outside backtick pairs (`like this`); a backtick with no partner after it counts as text. */
function outsideBackticks(text: string, change: (part: string) => string): string {
  let written = '';
  let from = 0;
  for (;;) {
    const open = text.indexOf('`', from);
    const close = open < 0 ? -1 : text.indexOf('`', open + 1);
    if (close < 0) return written + change(text.slice(from));
    written += change(text.slice(from, open)) + text.slice(open, close + 1);
    from = close + 1;
  }
}

/** The end of a run of address characters (no spaces or parentheses) from `at`. */
function addressRunEnd(text: string, at: number): number {
  let end = at;
  while (end < text.length && !/[\s()]/.test(text[end]!)) end++;
  return end;
}

/** Link addresses with one pair of parentheses in them (`](https://x.dev/a(b))`), the parentheses percent-encoded. */
function linkParenthesesEncoded(text: string): string {
  let written = '';
  let from = 0;
  for (let at = text.indexOf('](http', from); at >= 0; at = text.indexOf('](http', at + 1)) {
    const scheme = text.startsWith('](https://', at) ? 10 : text.startsWith('](http://', at) ? 9 : 0;
    if (scheme === 0 || at < from) continue;
    const head = addressRunEnd(text, at + scheme);
    if (text[head] !== '(') continue;
    const inside = addressRunEnd(text, head + 1);
    if (text[inside] !== ')') continue;
    const tail = addressRunEnd(text, inside + 1);
    if (text[tail] !== ')') continue;
    written += `${text.slice(from, head)}%28${text.slice(head + 1, inside)}%29${text.slice(inside + 1, tail + 1)}`;
    from = tail + 1;
  }
  return written + text.slice(from);
}

/** A heading line's words (`## Plans ##` → `Plans`), or `undefined` for other lines. */
function headingWords(line: string): string | undefined {
  const rest = line.replace(/^ +/, '');
  const indent = line.length - rest.length;
  let hashes = 0;
  while (rest[hashes] === '#') hashes++;
  if (indent > 3 || hashes < 1 || hashes > 6 || rest[hashes] !== ' ') return undefined;
  const words = rest.slice(hashes).trim();
  if (words === '') return undefined;
  const closing = /(?<= )#+$/.exec(words);
  return (closing ? words.slice(0, closing.index) : words).trimEnd();
}

/** Whether a line (spaces aside) is a rule: three or more of the same `-`, `*` or `_`. */
function isRule(line: string): boolean {
  const marks = line.replaceAll(' ', '');
  return marks.length >= 3 && /^[-*_]$/.test(marks[0]!) && [...marks].every((mark) => mark === marks[0]);
}

/** Words tidied for the inline reader: loose stars escaped, pictures as links, parentheses in link addresses encoded. */
function tidiedWords(words: string): string {
  return outsideBackticks(starsEscapedWhereLoose(words), (part) => linkParenthesesEncoded(part.replaceAll('![', '[')));
}

/** One line outside code blocks and tables, tidied for the inline reader; a heading becomes bold words unless it holds a link or code. */
function tidiedLine(line: string): string {
  const trimmed = line.trimEnd();
  const unquoted = trimmed.slice(quotePrefixLength(trimmed));
  if (isRule(unquoted)) return '';
  const heading = headingWords(unquoted);
  if (heading === undefined) return tidiedWords(unquoted.replace(/^( *)[*+] /, '$1- '));
  const words = tidiedWords(heading);
  const tokens = tokenizeInlineMarkdown(words, { escapes: true });
  const plainWords = tokens.every((token) => token.kind !== 'link' && token.kind !== 'code');
  return plainWords ? `**${escapeInlineMarkdown(tokens.map((token) => token.text).join(''))}**` : words;
}

/**
 * Markdown tidied into lines: code blocks as inline code, quotes and rules
 * dropped, `*` and `+` bullets as `-`, loose stars escaped, headings bold,
 * runs of blank lines as one. `undefined` when it holds a table.
 */
function tidiedMarkdown(text: string): string | undefined {
  const source = text.replaceAll('\t', '  ').split(/\r\n|\r|\n/);
  const lines: string[] = [];
  let fence: { run: string; quoted: boolean } | undefined;
  for (let at = 0; at < source.length; at++) {
    const line = source[at]!;
    const quoted = quotePrefixLength(line) > 0;
    const bare = line.slice(quotePrefixLength(line)).trim();
    const run = fenceRun(bare);
    if (fence !== undefined) {
      const closes = run !== undefined && run.startsWith(fence.run) && bare === run && (fence.quoted || !quoted);
      lines.push(closes ? '' : asInlineCode(line));
      if (closes) fence = undefined;
      continue;
    }
    if (run !== undefined && !bare.slice(run.length).includes('`')) {
      fence = { run, quoted };
      lines.push('');
      continue;
    }
    let end = at;
    while (end < source.length && isPipeRow(source[end]!.trim())) end++;
    if (end > at && isPipeTable(source.slice(at, end))) return undefined;
    // Rows of pipes that are not a table are ordinary lines.
    for (const row of source.slice(at, Math.max(end, at + 1))) lines.push(tidiedLine(row));
    at = Math.max(end, at + 1) - 1;
  }
  return lines
    .filter((line, index) => line !== '' || (lines[index - 1] ?? '') !== '')
    .join('\n')
    .replace(/\n$/, '');
}

/* ------------------------------------------------------------------------ */
/* Lines                                                                    */
/* ------------------------------------------------------------------------ */

/** A list line's indent, number (for numbered items) and words. */
interface ListLine {
  indent: number;
  n?: number;
  words: string;
}

/** A line written as a list item (`- `, `• `, `3. ` or `3) `, indented by spaces), else `undefined`. */
function listLineOf(line: string): ListLine | undefined {
  const indent = line.length - line.replace(/^ +/, '').length;
  const rest = line.slice(indent);
  let markEnd = 0;
  let n: number | undefined;
  if (rest[0] === '-' || rest[0] === '\u2022') markEnd = 1;
  else {
    while (markEnd < 3 && /[0-9]/.test(rest[markEnd] ?? '')) markEnd++;
    if (markEnd === 0 || (rest[markEnd] !== '.' && rest[markEnd] !== ')')) return undefined;
    n = Number(rest.slice(0, markEnd));
    markEnd++;
  }
  const words = rest.slice(markEnd).replace(/^ +/, '');
  if (words.length === rest.length - markEnd || words === '' || /^\s/.test(words)) return undefined;
  return { indent, ...(n !== undefined && { n }), words };
}

type EmphasisKind = 'bold' | 'italic' | 'bolditalic';
const isEmphasis = (kind: InlineToken['kind']): kind is EmphasisKind => kind === 'bold' || kind === 'italic' || kind === 'bolditalic';

/** Bold or italic words holding a link or code, read again so the link and code come out on their own (without the emphasis) and the other words keep it. */
function emphasisSplit(token: InlineToken): InlineToken[] {
  const kind = token.kind;
  if (!isEmphasis(kind) || !(token.text.includes('[') || token.text.includes('`'))) return [token];
  const starsKept = outsideBackticks(token.text, (part) => part.replace(/[\\*]/g, (char) => `\\${char}`));
  return tokenizeInlineMarkdown(starsKept, { escapes: true }).map((piece): InlineToken => (piece.kind === 'text' ? { ...piece, kind } : piece));
}

/** A Markdown line's words and how they look. */
function markdownWords(line: string): Pick<PastedLine, 'text' | 'marks'> {
  const tokens = tokenizeInlineMarkdown(line.replace(/^( *)- /, '$1\u2022 '), { escapes: true }).flatMap(emphasisSplit);
  const looks: PastedLook[] = [];
  let text = '';
  for (const token of tokens) {
    const href = token.kind === 'link' ? pastedHref(token.href) : undefined;
    const look: PastedLook = {
      ...(token.kind.startsWith('bold') && { bold: true }),
      ...(token.kind.endsWith('italic') && { italic: true }),
      ...(href !== undefined ? { href } : token.under === true && { underline: true }),
      ...(token.struck === true && { strike: true }),
    };
    text += token.text;
    for (let index = 0; index < token.text.length; index++) looks.push(look);
  }
  return { text, marks: marksOfLooks(looks) };
}

/** A list line as a pasted line. */
function asListLine(item: ListLine, read: Pick<PastedLine, 'text' | 'marks'>): PastedLine {
  return item.n === undefined ? { ...read, list: 'bullet', level: item.indent } : { ...read, list: 'number', n: item.n, level: item.indent };
}

/** Tidied Markdown as lines: list items at any indent, the words with their formatting, blank lines left out. */
function markdownLines(rows: readonly string[]): PastedLine[] {
  const lines: PastedLine[] = [];
  for (const row of rows) {
    const item = listLineOf(row);
    const line = item === undefined ? markdownWords(row) : asListLine(item, markdownWords(item.words));
    if (line.text !== '') lines.push(line);
  }
  return lines;
}

/**
 * Plain text as lines with its lists: a list line counts when it is not
 * indented or comes right after the list (blank lines in a list keep it
 * going); a blank line between two items is left out. `undefined` unless
 * two list lines meet.
 */
function plainListLines(rows: readonly string[]): PastedLine[] | undefined {
  const read: PastedLine[] = [];
  let inList = false;
  for (const row of rows) {
    const found = listLineOf(row);
    const item = found !== undefined && (inList || found.indent === 0) ? found : undefined;
    read.push(item === undefined ? { text: row, marks: [] } : asListLine(item, { text: item.words, marks: [] }));
    if (item !== undefined) inList = true;
    else if (row !== '') inList = false;
  }
  const lines = read.filter((line, index) => line.text !== '' || read[index - 1]?.list === undefined || read[index + 1]?.list === undefined);
  return lines.some((line, index) => line.list !== undefined && lines[index + 1]?.list !== undefined) ? lines : undefined;
}

/**
 * Pasted plain text read into lines: Markdown with its formatting, or
 * other text with its lists. `undefined` when there is nothing to read
 * (text that is not Markdown with no two list lines together), it holds
 * a table, or it has too many lines.
 */
export function linesOfPastedMarkdown(text: string): PastedLine[] | undefined {
  const markdown = looksLikeMarkdown(text);
  const source = markdown ? tidiedMarkdown(text) : text.trimEnd();
  const rows = source?.split(/\r\n|\r|\n/);
  if (rows === undefined || rows.length > PASTE_READ_LIMITS.lines) return undefined;
  return markdown ? markdownLines(rows) : plainListLines(rows);
}
