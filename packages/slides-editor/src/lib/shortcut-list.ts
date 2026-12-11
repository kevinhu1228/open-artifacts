/**
 * What Keyboard shortcuts lists, group by group: the keys the editor takes.
 * With single-key shortcuts off, keys of one character are left out, and
 * rows left with no key go.
 */

import { chordLabel, type KeyChord } from '@openartifactsai/ui';

/** A key of a row: a chord, or words shown as they are (`1–9`). */
export type ListedKey = KeyChord | { text: string; single: boolean };

export interface ShortcutRow {
  label: string;
  keys: ListedKey[];
}

export interface ShortcutGroup {
  name: string;
  rows: ShortcutRow[];
}

/** The groups in the order the list shows them. */
export const GROUP_ORDER = ['General', 'Tools', 'Text', 'While typing', 'Objects', 'View'] as const;

/** A key of one character, Shift allowed: what single-key shortcuts turn on and off. */
export function isSingleCharacter(key: ListedKey): boolean {
  if ('text' in key) return key.single;
  return !key.mod && !key.ctrl && !key.alt && [...key.key].length === 1;
}

const k = (key: string, more: Omit<KeyChord, 'key'> = {}): KeyChord => ({ key, ...more });
const mod = (key: string, more: Omit<KeyChord, 'key' | 'mod'> = {}): KeyChord => ({ key, mod: true, ...more });

export interface ShortcutListInput {
  readOnly: boolean;
  /** Comments can be written here. */
  comments: boolean;
  singleKeys: boolean;
  apple: boolean;
}

/** The drawing tools, as the Tools group lists them. */
const TOOL_ROWS: ShortcutRow[] = [
  { label: 'Text', keys: [k('T')] },
  { label: 'Rectangle', keys: [k('R')] },
  { label: 'Rounded rectangle', keys: [k('R', { shift: true })] },
  { label: 'Ellipse', keys: [k('O')] },
  { label: 'Diamond (decision)', keys: [k('D')] },
  { label: 'Line', keys: [k('L')] },
  { label: 'Connector', keys: [k('L', { shift: true })] },
];

/** The groups of the list, in display order, without the keys single-key shortcuts leave out. */
export function shortcutGroups({ readOnly, comments, singleKeys, apple }: ShortcutListInput): ShortcutGroup[] {
  // Off Apple platforms ⌥⌘ is taken: Shift with the command key moves to the front or back.
  const layerEnd = (key: string): KeyChord => mod(key, apple ? { alt: true } : { shift: true });
  const view: ShortcutGroup = {
    name: 'View',
    rows: [
      { label: 'Next slide', keys: [k('PageDown'), k('ArrowRight'), k('ArrowDown')] },
      { label: 'Previous slide', keys: [k('PageUp'), k('ArrowLeft'), k('ArrowUp')] },
      { label: 'Go to slide 1 to 9', keys: singleKeys ? [{ text: '1–9', single: true }] : [] },
      { label: 'Present', keys: [mod('Enter')] },
      { label: 'Present from the beginning', keys: [mod('Enter', { shift: true })] },
      { label: 'Canvas', keys: [mod('0', { shift: true })] },
      { label: 'Zoom in', keys: [mod('+')] },
      { label: 'Zoom out', keys: [mod('-')] },
      { label: 'Zoom to fit', keys: [mod('0')] },
      { label: 'Zoom to 100%', keys: [k('0', { shift: true })] },
      { label: 'Zoom to selection', keys: [k('2', { shift: true })] },
      { label: 'Hold to move the view', keys: [k('Space')] },
      { label: 'Show or hide panels', keys: [mod('\\')] },
    ],
  };
  const general: ShortcutRow[] = [
    { label: 'Find', keys: [mod('F')] },
    ...(comments ? [{ label: 'Comment', keys: [k('C')] }] : []),
    { label: 'Copy link to slide', keys: [mod('L', { alt: true })] },
    { label: 'Keyboard shortcuts', keys: [mod('/')] },
  ];
  const groups: ShortcutGroup[] = readOnly
    ? [{ name: 'General', rows: general }, view]
    : [
        {
          name: 'General',
          rows: [
            { label: 'Undo', keys: [mod('Z')] },
            { label: 'Redo', keys: [mod('Z', { shift: true })] },
            { label: 'Cut', keys: [mod('X')] },
            { label: 'Copy', keys: [mod('C')] },
            { label: 'Paste', keys: [mod('V')] },
            { label: 'Delete', keys: [k('Backspace')] },
            { label: 'Select all', keys: [mod('A')] },
            ...general,
          ],
        },
        { name: 'Tools', rows: [{ label: 'New slide', keys: [{ key: 'M', ctrl: true }] }, ...TOOL_ROWS] },
        view,
        {
          name: 'Text',
          rows: [
            { label: 'Bold', keys: [mod('B')] },
            { label: 'Italic', keys: [mod('I')] },
            { label: 'Underline', keys: [mod('U')] },
            { label: 'Strikethrough', keys: [mod('X', { shift: true })] },
            { label: 'Link', keys: [mod('K')] },
            { label: 'Bulleted list', keys: [mod('8', { shift: true })] },
            { label: 'Numbered list', keys: [mod('7', { shift: true })] },
            { label: 'Bigger text', keys: [mod('.', { shift: true })] },
            { label: 'Smaller text', keys: [mod(',', { shift: true })] },
          ],
        },
        {
          name: 'While typing',
          rows: [
            { label: 'Align text left', keys: [mod('L', { shift: true })] },
            { label: 'Center text', keys: [mod('E', { shift: true })] },
            { label: 'Align text right', keys: [mod('R', { shift: true })] },
          ],
        },
        {
          name: 'Objects',
          rows: [
            { label: 'Edit or open what is selected', keys: [k('Enter')] },
            { label: 'Duplicate', keys: [mod('D')] },
            { label: 'Group', keys: [mod('G')] },
            { label: 'Ungroup', keys: [mod('G', { shift: true })] },
            { label: 'Lock or unlock', keys: [mod('L', { shift: true })] },
            { label: 'Bring to front', keys: [k(']'), layerEnd(']')] },
            { label: 'Send to back', keys: [k('['), layerEnd('[')] },
            { label: 'Bring forward', keys: [mod(']')] },
            { label: 'Send backward', keys: [mod('[')] },
            { label: 'Copy properties', keys: [mod('C', { alt: true })] },
            { label: 'Paste properties', keys: [mod('V', { alt: true })] },
            { label: 'Scale', keys: [k('K')] },
            { label: 'Move a little', keys: [k('ArrowRight')] },
            { label: 'Move more', keys: [k('ArrowRight', { shift: true })] },
            { label: 'Align left', keys: [k('A', { alt: true })] },
            { label: 'Align horizontal centers', keys: [k('H', { alt: true })] },
            { label: 'Align right', keys: [k('D', { alt: true })] },
            { label: 'Align top', keys: [k('W', { alt: true })] },
            { label: 'Align vertical centers', keys: [k('V', { alt: true })] },
            { label: 'Align bottom', keys: [k('S', { alt: true })] },
          ],
        },
      ];
  const rank = (name: string): number => {
    const at = (GROUP_ORDER as readonly string[]).indexOf(name);
    return at < 0 ? GROUP_ORDER.length : at;
  };
  return [...groups]
    .sort((a, b) => rank(a.name) - rank(b.name))
    .map((group) => ({
      name: group.name,
      rows: group.rows.map((row) => ({ ...row, keys: row.keys.filter((key) => singleKeys || !isSingleCharacter(key)) })).filter((row) => row.keys.length > 0),
    }))
    .filter((group) => group.rows.length > 0);
}

/** A key as the sheet shows it. */
export function keyText(key: ListedKey, apple: boolean): string {
  return 'text' in key ? key.text : chordLabel(key, apple);
}
