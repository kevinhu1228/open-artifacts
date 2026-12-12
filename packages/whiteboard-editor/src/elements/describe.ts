/**
 * What screen readers hear about board elements: a short description of
 * each element ("Yellow sticky note, “Ship it”", "Arrow from “A” to “B”,
 * “depends on”", "Section, “Q3”, 4 items"), the attributes of a board item
 * in the list of board items, and the labels of edit actions.
 */

import { sketchNotDrawnName, sketchNotDrawnWhy, sketchWordsText } from '../lib/screen-sketch.ts';
import { colorName } from '../lib/color-names.ts';
import { textSizeName } from '../lib/text-style-chip.ts';
import { shownShapeKind } from '../lib/tools.ts';
import {
  DEFAULT_TEXT_PROFILE,
  LINE_MARKS,
  SHAPE_KIND_LABELS,
  arrowDirectedEnds,
  arrowEndIds,
  arrowHeads,
  arrowLineStyle,
  arrowRoute,
  capitalizeFirstLetter,
  describeTimer,
  elementLayoutBox,
  elementPlainText,
  elementsWithinBox,
  fillTone,
  htmlDocumentTitle,
  imageAltText,
  isSameBlockColor,
  isTimerRunning,
  linkKindLabel,
  linkCardFace,
  showsTextPlaceholder,
  stickerLabel,
  tableColumnIds,
  tableRowIds,
  textLinesWithSpans,
  textProfileForElement,
  textWithListPrefixes,
  timerRemainingMs,
  type ArrowEnd,
  type LineMark,
  type BoardElement,
  type TextElement,
  type FillTone,
  type TableAxis,
  type TableElement,
  type ElementId,
  type ElementMeasures,
  type ElementsById,
} from '@openartifactsai/whiteboard-core';

/** Name of the list of board items. */
export const BOARD_ITEMS_LIST_LABEL = 'Board items';

/** Prefix of the action that comments on an element. */
export const COMMENT_ON_PREFIX = 'Comment on ';

/** Most characters of an element's text quoted in a description. */
export const SPOKEN_QUOTE_MAX = 40;

/** "N item(s)". */
export function formatItemCount(count: number): string {
  return `${count} ${count === 1 ? 'item' : 'items'}`;
}

/** Name of the whole board region: "Whiteboard, N items". */
export function whiteboardRegionLabel(count: number): string {
  return `Whiteboard, ${formatItemCount(count)}`;
}

/** Text as one spoken line: list markers kept, marks dropped, whitespace collapsed. */
export function flattenSpokenText(text: string, element?: BoardElement): string {
  const profile = element ? textProfileForElement(element) : undefined;
  return textWithListPrefixes(text, profile).replace(/\s+/g, ' ').trim();
}

/** Text quoted for speech (“…”, at most {@link SPOKEN_QUOTE_MAX} characters); `undefined` when empty. */
export function quoteSpokenText(text: string, element?: BoardElement): string | undefined {
  return quoteWords(flattenSpokenText(text, element));
}

/** Words in speech quotes, cut to `max` characters with "…"; `undefined` when there are none. */
function quoteWords(words: string, max = SPOKEN_QUOTE_MAX): string | undefined {
  if (words === '') return undefined;
  const chars = [...words];
  return `“${chars.length > max ? `${chars.slice(0, max - 3).join('')}…` : words}”`;
}

/** A span's words as said: a page mention with the page's current name. */
function spokenSpanText(span: { kind: string; text: string; href?: string }, pageName?: (href: string) => string | undefined): string {
  if (span.kind !== 'link' || !span.text.startsWith('@') || span.href === undefined) return span.text;
  const name = pageName?.(span.href);
  return name === undefined ? span.text : `@${name}`;
}

/** The DOM id of the node saying which words of a text are struck or underlined. */
export function lineMarksHintId(id: ElementId): string {
  return `wb-${id}-lines`;
}

/**
 * Which words of a note's, shape's or free text's text are struck through
 * and which underlined ("Struck through: “old plan”. Underlined: “today”."),
 * for its description; `undefined` when none are. A page mention says the
 * page's name as it is now (`pageName` looks it up from the link address).
 */
export function describeLineMarks(element: BoardElement, pageName?: (href: string) => string | undefined): string | undefined {
  if (element.type !== 'note' && element.type !== 'shape' && element.type !== 'text') return undefined;
  if (!element.text.includes('~~') && !element.text.includes('<u>')) return undefined;
  const stretches: Record<LineMark, string[]> = { struck: [], under: [] };
  for (const line of textLinesWithSpans(element.text, textProfileForElement(element) ?? DEFAULT_TEXT_PROFILE)) {
    const running: Partial<Record<LineMark, string>> = {};
    for (const span of [...line.spans, undefined])
      for (const mark of LINE_MARKS) {
        if (span?.[mark] === true) running[mark] = (running[mark] ?? '') + spokenSpanText(span, pageName);
        else if (running[mark] !== undefined) {
          stretches[mark].push(running[mark].trim());
          delete running[mark];
        }
      }
  }
  const [struck, under] = LINE_MARKS.map((mark) => quoteWords(stretches[mark].filter((words) => words !== '').join(', '), 3 * SPOKEN_QUOTE_MAX));
  if (struck !== undefined && under !== undefined) return `Struck through: ${struck}. Underlined: ${under}.`;
  if (struck !== undefined) return `Struck through: ${struck}.`;
  return under === undefined ? undefined : `Underlined: ${under}.`;
}

/** Palette colors spoken by the palette's name rather than the name they are stored by. */
const RENAMED_TONES: readonly FillTone[] = ['gray', 'orange', 'red', 'teal'];

/** The color a note or filled shape is spoken with ("orange"), or `''`: hollow shapes and colors of one's own say none. */
export function spokenFillWord(element: BoardElement): string {
  if (element.type !== 'note' && element.type !== 'shape') return '';
  if (element.type === 'shape' && element.hollow === true) return '';
  const tone = fillTone(element.color);
  return tone !== undefined && (RENAMED_TONES.includes(tone) || element.color === tone) ? tone : '';
}

/** A fill's name as a menu shows it: the palette's name, else a plain name for the color. */
export function fillColorLabel(color: string): string {
  const tone = fillTone(color);
  return tone !== undefined ? capitalizeFirstLetter(tone) : (colorName(color) ?? color.toUpperCase());
}

/** Which way a table's heat map runs (by column first), if any line has one. */
function tableHeatAxis(table: TableElement): TableAxis | undefined {
  const head = table.head ? tableRowIds(table)[0] : undefined;
  return (['cols', 'rows'] as const).find((axis) => Object.keys(table.heat?.[axis] ?? {}).some((line) => !(axis === 'rows' && line === head)));
}

/** The spoken kind of an element ("yellow sticky note", "large text", "video"…), lowercase. */
export function describeElementKind(element: BoardElement): string {
  const word = spokenFillWord(element);
  const color = word === '' ? '' : `${word} `;
  switch (element.type) {
    case 'note':
      return `${color}sticky note`;
    case 'shape':
      return `${color}${SHAPE_KIND_LABELS[shownShapeKind(element.kind)].toLowerCase()}`;
    case 'container':
      return 'section';
    case 'text':
      return element.size === 'body' || typeof element.size === 'number' ? 'text' : `${textSizeName(element.size).toLowerCase()} text`;
    case 'sticker':
      return element.art === 'face' ? 'face sticker' : `sticker ${stickerLabel(element)}`;
    case 'image':
      if (element.sketch !== undefined) return 'screen sketch';
      return element.video !== undefined ? 'video' : element.href !== undefined ? 'linked image' : 'image';
    case 'stroke':
      return 'sketch';
    case 'html':
      return 'web embed';
    case 'timer':
      return 'shared timer';
    case 'link':
      return `${linkKindLabel(element).toLowerCase()} link`;
    case 'table':
      return 'table';
    case 'arrow':
      return 'arrow';
  }
}

/** One end of an arrow, spoken: the quoted text or kind of what it points at. */
export function describeArrowEnd(end: ArrowEnd, byId: ElementsById): string {
  if (typeof end !== 'string') return 'a spot on the board';
  const target = byId.get(end);
  if (!target || target.type === 'arrow') return 'unknown';
  const text = 'text' in target && typeof target.text === 'string' ? quoteSpokenText(target.text, target) : quoteImageAlt(target);
  return text ?? describeElementKind(target);
}

/** An image's alt text quoted for speech; `undefined` for other elements and images without one. */
export function quoteImageAlt(element: BoardElement): string | undefined {
  return element.type === 'image' ? quoteSpokenText(imageAltText(element)) : undefined;
}

/** What an arrow is called from its end styles ("two-way arrow", "line with a circle at its end"…). */
function arrowKind(heads: readonly [string, string]): string {
  const arrows = heads.filter((head) => head === 'arrow').length;
  const circles = heads.filter((head) => head === 'circle').length;
  if (arrows === 2) return 'two-way arrow';
  if (arrows === 1) return circles > 0 ? 'arrow with a circle at its tail' : 'arrow';
  if (circles === 2) return 'line with circles at both ends';
  if (circles === 1) return `line with a circle at its ${heads[0] === 'circle' ? 'start' : 'end'}`;
  return 'line';
}

/** The spoken description of an element. */
export function describeElement(element: BoardElement, byId: ElementsById, measures?: ElementMeasures): string {
  const kind = capitalizeFirstLetter(describeElementKind(element));
  switch (element.type) {
    case 'note':
    case 'shape':
    case 'text': {
      if (showsTextPlaceholder(element)) return `${kind}, empty, hint ${quoteSpokenText(element.placeholder) ?? ''}`;
      const quote = quoteSpokenText(element.text, element);
      return quote ? `${kind}, ${quote}` : kind;
    }
    case 'container': {
      const box = elementLayoutBox(element, measures);
      const count = box ? elementsWithinBox(box, [...byId.values()], measures, element.id).length : 0;
      const title = quoteSpokenText(element.text, element);
      return `Section${title ? `, ${title}` : ''}, ${formatItemCount(count)}`;
    }
    case 'arrow': {
      const style = arrowLineStyle(element);
      const name = `${style === 'solid' ? '' : `${style} `}${arrowKind(arrowHeads(element))}`;
      const ends = arrowEndIds(element).length === 0 ? ', not attached' : (() => {
        const { from, to } = arrowDirectedEnds(element);
        return ` from ${describeArrowEnd(from, byId)} to ${describeArrowEnd(to, byId)}`;
      })();
      const label = element.label ? quoteSpokenText(element.label) : undefined;
      const route = arrowRoute(element);
      return `${capitalizeFirstLetter(name)}${ends}${label ? `, ${label}` : ''}${route === 'elbow' ? '' : `, ${route}`}`;
    }
    case 'timer': {
      const now = Date.now();
      return describeTimer(timerRemainingMs(element, now), isTimerRunning(element, now));
    }
    case 'html': {
      const title = htmlDocumentTitle(element.html);
      return title ? `${kind}, ${quoteSpokenText(title) ?? ''}` : kind;
    }
    case 'link':
      return `${kind}, ${quoteSpokenText(linkCardFace(element, byId).title) ?? ''}`.replace(/, $/, '');
    case 'table': {
      const rows = tableRowIds(element).length;
      const cols = tableColumnIds(element).length;
      const text = quoteSpokenText(elementPlainText(element));
      const name = `Table, ${rows} ${rows === 1 ? 'row' : 'rows'} by ${cols} ${cols === 1 ? 'column' : 'columns'}${text ? `, ${text}` : ''}`;
      const headed = element.head && !isSameBlockColor(element.color, 'white') ? `${name}, header row: ${fillColorLabel(element.color)}` : name;
      const heat = tableHeatAxis(element);
      return heat === undefined ? headed : `${headed}, with a heat map by ${heat === 'rows' ? 'row' : 'column'}`;
    }
    case 'image': {
      const alt = quoteImageAlt(element);
      if (element.sketch !== undefined) {
        const why = sketchNotDrawnWhy(element);
        if (why !== undefined) return sketchNotDrawnName(why, alt);
        const words = alt ?? quoteSpokenText(sketchWordsText(element));
        return words !== undefined ? `Screen sketch, ${words}` : 'Screen sketch';
      }
      return alt ? `${kind}, ${alt}` : kind;
    }
    case 'sticker':
    case 'stroke':
      return kind;
  }
}

/** Whether a placeholder is longer than its spoken quote (so the whole hint is given as a description). */
export function placeholderNeedsDescription(placeholder: string): boolean {
  return [...placeholder.replace(/\s+/g, ' ').trim()].length > SPOKEN_QUOTE_MAX;
}

/** The DOM id of the node holding a text's whole placeholder. */
export function placeholderHintId(id: ElementId): string {
  return `wb-${id}-hint`;
}

/**
 * What an answer in a form says about its question: the text right above
 * it in the same group, same width and same left edge, that is not an
 * answer itself. While the answer still shows its placeholder, that is the
 * agent's suggestion.
 */
export function describeAnswer(element: BoardElement, elements: readonly BoardElement[]): string | undefined {
  if (element.type !== 'text' || element.placeholder === undefined || element.groups === undefined) return undefined;
  const groups = element.groups.join();
  let question: TextElement | undefined;
  for (const other of elements) {
    if (other.type !== 'text' || other.groups?.join() !== groups || other.wrap !== element.wrap || other.y >= element.y || Math.abs(other.x - element.x) >= 1) continue;
    if (question === undefined || other.y > question.y) question = other;
  }
  const quoted = question !== undefined && question.placeholder === undefined ? quoteSpokenText(question.text) : undefined;
  if (quoted === undefined) return undefined;
  return showsTextPlaceholder(element) ? `The agent\u2019s suggested answer to ${quoted}` : `Answer to ${quoted}`;
}

/** The DOM id of the hidden line naming an answer's question. */
export function answerHintId(id: ElementId): string {
  return `wb-${id}-answers`;
}

/** The label of the action that edits an element's text. */
export function editTextActionLabel(element: Pick<BoardElement, 'type'>): string {
  switch (element.type) {
    case 'note':
      return 'Edit sticky note text';
    case 'shape':
      return 'Edit shape text';
    case 'container':
      return 'Edit section title';
    case 'arrow':
      return 'Edit arrow label';
    case 'html':
      return 'Edit embed HTML';
    default:
      return 'Edit text';
  }
}

/** Attributes of one item in the list of board items. */
export interface BoardListItemProps {
  role: 'listitem';
  'aria-label': string;
  'aria-posinset'?: number;
  'aria-setsize'?: number;
  'aria-describedby'?: string;
}

/** The list-item attributes of an element: its label, with "pos of size" when known. */
export function boardListItemProps(label: string, pos?: number, size?: number, describedBy?: string): BoardListItemProps {
  const placed = pos !== undefined && size !== undefined && size > 0;
  return {
    role: 'listitem',
    'aria-label': placed ? `${label}, ${pos} of ${size}` : label,
    ...(placed ? { 'aria-posinset': pos, 'aria-setsize': size } : {}),
    ...(describedBy !== undefined ? { 'aria-describedby': describedBy } : {}),
  };
}
