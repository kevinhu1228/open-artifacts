/**
 * Safari moves the caret the wrong way with the Left and Right arrows in a
 * textarea that mixes right-to-left text in. Two cases are steered:
 *
 * - A left-to-right field: Left from the end of a line that ends in a number
 *   written in Arabic digits jumps over it. The last digit is selected first,
 *   so Safari's own step lands just before it.
 * - A right-to-left field that sets its direction from its text: at a few
 *   spots (a line of only punctuation, a last word that is one letter with
 *   marks, a lone Arabic digit or a direction control beside the caret, a
 *   last line that starts with a tab), and for every arrow with a modifier,
 *   the field is isolated for one frame so the caret moves the way it looks.
 */

import { isComposingKey } from './keys.ts';

const RTL_LETTER = /[\u0590-\u05ff\u0620-\u064a\u066e-\u08ff\u200f\ufb1d-\ufefc]/;
const ARABIC_DIGIT = /[\u0600-\u0605\u0660-\u066c\u06dd\u06f0-\u06f9]/;
const ARABIC_DIGIT_NO_EXTENDED = /[\u0600-\u0605\u0660-\u066c\u06dd]/;
/** A run of Arabic digits, with single separators between them. */
const ARABIC_NUMBER = /^(?:[\u0600-\u0605\u0660-\u0669\u066b\u066c\u06dd](?:[,./:\u00a0\u060c\u202f\u2044](?!$))?)+$/;
const DIRECTION_CONTROL = /[\u202a-\u202e\u2066-\u2069]/;
const LONE_MARKED_LETTER = /^.[\p{M}\p{Cf}\p{Sk}]*$/u;

/** The line around `caret`, lines ending at a newline or a tab: where it starts, and its text without trailing space. */
function segmentAt(text: string, caret: number): { start: number; text: string } {
  const before = text.slice(0, caret);
  const start = Math.max(before.lastIndexOf('\n'), before.lastIndexOf('\t')) + 1;
  const rest = text.slice(start);
  const stop = rest.search(/[\n\t]/);
  return { start, text: (stop === -1 ? rest : rest.slice(0, stop)).trimEnd() };
}

const isArabicDigitAt = (text: string, at: number): boolean => at >= 0 && ARABIC_DIGIT.test(text.charAt(at));
const loneArabicDigitAt = (text: string, at: number): boolean => isArabicDigitAt(text, at) && !isArabicDigitAt(text, at - 1) && !isArabicDigitAt(text, at + 1);

/** In a right-to-left field, a caret spot where a plain arrow goes the wrong way. */
export function arrowGoesAstray(text: string, caret: number): boolean {
  if (DIRECTION_CONTROL.test(text.charAt(caret - 1)) || DIRECTION_CONTROL.test(text.charAt(caret))) return true;
  if (loneArabicDigitAt(text, caret - 1) || loneArabicDigitAt(text, caret)) return true;
  const segment = segmentAt(text, caret);
  if (!/[\p{L}0-9]/u.test(segment.text)) return true;
  const lastWordStart = segment.text.lastIndexOf(' ') + 1;
  const onLastWord = caret - segment.start > lastWordStart || segment.text.slice(0, lastWordStart).trim() === '';
  return onLastWord && LONE_MARKED_LETTER.test(segment.text.slice(lastWordStart));
}

/** The text's last line, when the caret is on it, it starts with a tab and has no Arabic digits; it is not the only line. */
export function tabbedLastLine(text: string, caret: number): string | undefined {
  const start = text.lastIndexOf('\n') + 1;
  if (start === 0 || caret < start) return undefined;
  const line = text.slice(start);
  return line.startsWith('\t') && !ARABIC_DIGIT_NO_EXTENDED.test(line) ? line : undefined;
}

/**
 * Whether the last of `wordWidths` starts a new row when words separated by
 * spaces `spaceWidth` wide are laid out greedily in rows `room` wide.
 */
export function lastWordWraps(wordWidths: readonly number[], spaceWidth: number, room: number): boolean {
  let used = -spaceWidth;
  let wrapped = false;
  for (const width of wordWidths) {
    wrapped = used + spaceWidth + width > room;
    used = wrapped ? width % room : used + spaceWidth + width;
  }
  return wrapped;
}

/** What {@link numberEndBeforeCaret} needs of a left-to-right field. */
export interface NumberEndField {
  value: string;
  caret: number;
  /** Whether the last word of `line` is on a row of its own. */
  wraps(line: string): boolean;
}

/**
 * Where the caret sits at the end of a line that ends in an Arabic-digit
 * number, in a field with right-to-left letters; undefined elsewhere. With
 * `byWord`, punctuation just before the caret is passed over first.
 */
export function numberEndBeforeCaret(field: NumberEndField, byWord: boolean): number | undefined {
  const { value } = field;
  let end = field.caret;
  if (byWord) while (end > 0 && !/[\p{L}\p{N}]/u.test(value.charAt(end - 1))) end -= 1;
  if (end < value.length && value.charAt(end) !== '\n') return undefined;
  const line = value.slice(value.lastIndexOf('\n', end - 1) + 1, end);
  const word = line.slice(line.lastIndexOf(' ') + 1);
  if (!ARABIC_NUMBER.test(word) || !RTL_LETTER.test(value)) return undefined;
  return word === line || field.wraps(line) ? end : undefined;
}

function measureWraps(textarea: HTMLTextAreaElement, style: CSSStyleDeclaration): (line: string) => boolean {
  return (line) => {
    if (/[-/\t]/.test(line) || style.letterSpacing !== 'normal') return false;
    const pen = textarea.ownerDocument.createElement('canvas').getContext('2d');
    if (pen === null) return false;
    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const room = textarea.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
    return lastWordWraps(line.split(' ').map((word) => pen.measureText(word).width), pen.measureText(' ').width, room);
  };
}

/** Whether this browser is Safari. */
export function inSafari(view: Window): boolean {
  return /Apple Computer/.test(view.navigator.vendor);
}

function steerLeftOverNumber(view: Window, field: HTMLTextAreaElement, style: CSSStyleDeclaration, event: KeyboardEvent): void {
  const caret = field.selectionEnd;
  const modified = event.altKey || event.ctrlKey || event.metaKey;
  const byWord = event.altKey && !event.ctrlKey && !event.metaKey;
  const at = numberEndBeforeCaret({ value: field.value, caret, wraps: measureWraps(field, style) }, byWord);
  if (at === undefined) return;
  const lastDigit = at - 1;
  const selectedTo = modified ? lastDigit : at;
  const before = field.value.charAt(at - 2);
  field.setSelectionRange(lastDigit, selectedTo);
  view.requestAnimationFrame(() => {
    const untouched = field.selectionStart === lastDigit && field.selectionEnd === selectedTo;
    if (byWord && !event.defaultPrevented && /^[\s/:]?$/.test(before)) {
      field.setSelectionRange(lastDigit, lastDigit);
      return;
    }
    if (untouched && (event.defaultPrevented || selectedTo === at || !/^[\n ]?$/.test(before))) field.setSelectionRange(caret, caret);
  });
}

function isolateForAFrame(view: Window, field: HTMLTextAreaElement, tabbed: string | undefined): void {
  const { unicodeBidi, direction } = field.style;
  field.style.unicodeBidi = 'isolate';
  const firstLetter = tabbed === undefined ? undefined : (/\p{L}/u.exec(tabbed)?.[0] ?? '');
  if (firstLetter !== undefined && !RTL_LETTER.test(firstLetter)) field.style.direction = 'ltr';
  view.requestAnimationFrame(() => {
    field.style.unicodeBidi = unicodeBidi;
    field.style.direction = direction;
  });
}

/** Steers Safari's Left and Right arrows in the document's textareas (see the module note); returns the cleanup. */
export function watchTextareaArrows(doc: Document): () => void {
  const view = doc.defaultView;
  if (view === null) return () => undefined;
  const onKeyDown = (event: KeyboardEvent): void => {
    const field = event.target;
    const left = event.key === 'ArrowLeft' || event.code === 'ArrowLeft';
    const right = event.key === 'ArrowRight' || event.code === 'ArrowRight';
    if ((!left && !right) || !(field instanceof view.HTMLTextAreaElement)) return;
    const style = view.getComputedStyle(field);
    const collapsed = field.selectionStart === field.selectionEnd;
    const modified = event.altKey || event.ctrlKey || event.metaKey;
    if (style.direction === 'ltr') {
      if (left && collapsed && !event.shiftKey && !isComposingKey(event) && !field.readOnly) steerLeftOverNumber(view, field, style, event);
      return;
    }
    if (style.direction !== 'rtl' || style.unicodeBidi !== 'plaintext') return;
    const tabbed = modified ? undefined : tabbedLastLine(field.value, field.selectionEnd);
    const astray = !event.shiftKey && collapsed && (tabbed !== undefined || arrowGoesAstray(field.value, field.selectionEnd));
    if (modified || astray) isolateForAFrame(view, field, tabbed);
  };
  doc.addEventListener('keydown', onKeyDown, true);
  return () => doc.removeEventListener('keydown', onKeyDown, true);
}
