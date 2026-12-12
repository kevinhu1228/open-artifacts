/**
 * The design's keyboard shortcuts sheet (⌘/): General, Tools, Text,
 * Objects and View, each row a key this editor really has. With nothing to
 * edit (view only) it lists what still works: copying, finding, commenting
 * and the view.
 */

import { sheetGroups, type HelpGroup, type HelpRow, type ShownGroup } from '@openartifactsai/editor-kit';
import { chordLabel, type KeyChord } from '@openartifactsai/ui/key-chord';

export const KEYBOARD_SHORTCUTS = 'Keyboard shortcuts';
export const SINGLE_KEY_SHORTCUTS = 'Single-key shortcuts';
export const HELP_CHORD: KeyChord = { mod: true, key: '/' };
/** ⌥⌘M (Ctrl+Alt+M elsewhere): comment mode on or off, whether single-key shortcuts are on or off. */
export const COMMENT_CHORD: KeyChord = { mod: true, alt: true, key: 'M' };

/** What the canvas offers now, which decides some rows. */
export interface SheetOffer {
  editable: boolean;
  /** Comments can be placed (C, or ⌥⌘M). */
  comments: boolean;
  /** The page has two or more artboards to step through (N, ⇧N). */
  steps: boolean;
  /** The Table tool is in the toolbar. */
  tables: boolean;
}

const row = (label: string, ...keys: KeyChord[]): HelpRow => ({ label, keys });
const key = (name: string, more: Omit<KeyChord, 'key'> = {}): KeyChord => ({ key: name, ...more });
const mod = (name: string, more: Omit<KeyChord, 'key' | 'mod'> = {}): KeyChord => ({ key: name, mod: true, ...more });

export function designHelpGroups(offer: SheetOffer): HelpGroup[] {
  const shared: HelpRow[] = [
    row('Find', mod('F')),
    ...(offer.comments ? [row('Comment', key('C'), COMMENT_CHORD)] : []),
    row('Copy link', mod('L', { alt: true })),
    row('Copy as PNG', mod('C', { shift: true })),
    row(KEYBOARD_SHORTCUTS, HELP_CHORD),
  ];
  const view: HelpGroup = {
    name: 'View',
    rows: [
      row('Zoom in', mod('+')),
      row('Zoom out', mod('-')),
      row('Fit artboards', key('1', { shift: true })),
      row('Zoom to selection', key('2', { shift: true })),
      row('Zoom to 100%', mod('0'), key('0', { shift: true })),
      row('Hold to move the view', key('Space')),
      ...(offer.steps ? [row('Next artboard', key('N')), row('Previous artboard', key('N', { shift: true }))] : []),
      row('Show or hide panels', mod('\\')),
    ],
  };
  if (!offer.editable) return [{ name: 'General', rows: [row('Copy', mod('C')), ...shared] }, view];
  return [
    {
      name: 'General',
      rows: [
        row('Undo', mod('Z')),
        row('Redo', mod('Z', { shift: true })),
        row('Cut', mod('X')),
        row('Copy', mod('C')),
        row('Paste', mod('V')),
        row('Delete', key('Backspace')),
        row('Select all', mod('A')),
        ...shared,
        row('Ask the agent', mod('Enter')),
      ],
    },
    {
      name: 'Tools',
      rows: [
        row('Select', key('V')),
        row('Hand', key('H')),
        row('Text', key('T')),
        row('Artboard', key('A'), key('B')),
        row('Note', key('S')),
        row('Pencil', key('P')),
        row('Pen', key('P', { shift: true })),
        row('Rectangle', key('R')),
        row('Ellipse', key('O')),
        row('Line', key('L')),
        row('Arrow', key('L', { shift: true })),
        ...(offer.tables ? [row('Table', key('T', { shift: true }))] : []),
        row('Image', key('I', { shift: true })),
      ],
    },
    {
      name: 'Text',
      rows: [row('Bold', mod('B')), row('Italic', mod('I')), row('Underline', mod('U')), row('Link', mod('K'))],
    },
    {
      name: 'Objects',
      rows: [
        row('Duplicate', mod('D')),
        row('Group', mod('G')),
        row('Ungroup', mod('G', { shift: true })),
        row('Lock or unlock', mod('L'), mod('L', { shift: true })),
        row('Bring to front', key(']'), mod(']', { alt: true })),
        row('Send to back', key('['), mod('[', { alt: true })),
        row('Bring forward', mod(']')),
        row('Send backward', mod('[')),
        row('Copy properties', mod('C', { alt: true })),
        row('Paste properties', mod('V', { alt: true })),
        row('Scale', key('K'), mod('K')),
        row('Move a little', key('ArrowRight')),
        row('Move more', key('ArrowRight', { shift: true })),
        row('Wrap in flex', key('A', { shift: true })),
        row('Flip horizontal', key('H', { shift: true })),
        row('Flip vertical', key('V', { shift: true })),
        row('Swap fill and stroke', key('X', { shift: true })),
        row('Remove fill', key('X')),
        row('Align left', key('A', { alt: true })),
        row('Align horizontal centers', key('H', { alt: true })),
        row('Align right', key('D', { alt: true })),
        row('Align top', key('W', { alt: true })),
        row('Align vertical centers', key('V', { alt: true })),
        row('Align bottom', key('S', { alt: true })),
      ],
    },
    view,
  ];
}

/** The rows as the sheet shows them, single keys left out while they are off. */
export const shownGroups = (offer: SheetOffer, singleKeys: boolean, apple: boolean): ShownGroup[] =>
  sheetGroups(designHelpGroups(offer), singleKeys, (chord) => chordLabel(chord, apple));

/** A key press that is one character alone (no ⌘, Ctrl or Alt; Shift may be held), which single-key shortcuts off leaves alone. */
export function isCharacterPress(press: { key: string; meta: boolean; ctrl?: boolean; alt: boolean }): boolean {
  return [...press.key].length === 1 && press.key !== ' ' && !press.meta && !press.ctrl && !press.alt;
}

/** The press of {@link COMMENT_CHORD}. Read by the key's place too, since ⌥ turns M into another character on a Mac. */
export function isCommentChord(press: { key: string; code?: string; meta: boolean; shift: boolean; alt: boolean }): boolean {
  if (!press.meta || !press.alt || press.shift) return false;
  return press.code === 'KeyM' || press.key.toLowerCase() === 'm';
}

/** What the Comment button's tip names: C while single keys work, else the chord. */
export const commentKeyLabel = (singleKeys: boolean, apple: boolean): string => (singleKeys ? 'C' : chordLabel(COMMENT_CHORD, apple));

/** ⌘/ (Ctrl+/ elsewhere): the shortcuts sheet. */
export const isHelpPress = (press: { key: string; meta: boolean; alt: boolean }): boolean => press.meta && !press.alt && press.key === '/';
