/**
 * The keyboard shortcuts sheet: what is listed and whether it is open. ⌘/ and the More menu's Keyboard shortcuts row
 * open it; with single-key shortcuts off, the rows that need a plain letter leave their letter out.
 */

import { chordLabel, type KeyChord } from '@openartifactsai/ui';
import type { SheetGroup } from '@openartifactsai/editor-kit/react';
import { create } from 'zustand';

export const KEYBOARD_SHORTCUTS = 'Keyboard shortcuts';
export const HELP_CHORD: KeyChord = { mod: true, key: '/' };

export interface HelpRow {
  label: string;
  keys: readonly KeyChord[];
}

export interface HelpGroup {
  name: string;
  rows: readonly HelpRow[];
}

/** What the page offers now, which decides the rows. */
export interface HelpOffer {
  edits: boolean;
  comments: boolean;
  /** J, K and L. */
  shuttles: boolean;
  link: boolean;
  /** `objects`: the picked thing can be deleted and nudged; `arrange`: duplicated, locked and moved in front or behind. */
  tools: { title: boolean; shapes: boolean; split: boolean; objects: boolean; arrange: boolean };
}

const row = (label: string, ...keys: KeyChord[]): HelpRow => ({ label, keys });

/** The groups in order; a group left with no rows is not listed. */
export function helpGroups(offer: HelpOffer): HelpGroup[] {
  const groups: HelpGroup[] = [
    {
      name: 'General',
      rows: [
        ...(offer.edits ? [row('Undo', { mod: true, key: 'Z' }), row('Redo', { mod: true, shift: true, key: 'Z' })] : []),
        row('Find', { mod: true, key: 'F' }),
        ...(offer.comments ? [row('Comment', { mod: true, alt: true, key: 'M' }, { key: 'C' })] : []),
        ...(offer.link ? [row('Copy link', { mod: true, alt: true, key: 'L' })] : []),
        row('Show or hide panels', { mod: true, key: '\\' }),
        row(KEYBOARD_SHORTCUTS, HELP_CHORD),
      ],
    },
    {
      name: 'Playback',
      rows: [
        row('Play or pause', { key: 'Space' }),
        row('Full screen', { key: 'F' }),
        row('Back 5 seconds', { key: 'ArrowLeft' }),
        row('Forward 5 seconds', { key: 'ArrowRight' }),
        row('Back one frame', { shift: true, key: 'ArrowLeft' }),
        row('Forward one frame', { shift: true, key: 'ArrowRight' }),
        row('Go to the start', { key: 'Home' }),
        row('Go to the end', { key: 'End' }),
        ...(offer.shuttles ? [row('Pause and go back a second', { key: 'J' }), row('Pause', { key: 'K' }), row('Play, or play faster', { key: 'L' })] : []),
      ],
    },
  ];
  if (offer.edits) {
    groups.push(
      {
        name: 'Tools',
        rows: [
          ...(offer.tools.title ? [row('Text', { key: 'T' })] : []),
          ...(offer.tools.shapes
            ? [row('Rectangle', { key: 'R' }), row('Ellipse', { key: 'O' }), row('Line', { key: 'L' }), row('Arrow', { shift: true, key: 'L' })]
            : []),
          ...(offer.tools.split ? [row('Split at playhead', { key: 'S' })] : []),
        ],
      },
      {
        name: 'Objects',
        rows: [
          ...(offer.tools.arrange ? [row('Duplicate', { mod: true, key: 'D' }), row('Lock or unlock', { mod: true, shift: true, key: 'L' })] : []),
          ...(offer.tools.objects ? [row('Delete', { key: 'Backspace' })] : []),
          ...(offer.tools.arrange
            ? [
                row('Bring to front', { key: ']' }),
                row('Send to back', { key: '[' }),
                row('Bring forward', { mod: true, key: ']' }),
                row('Send backward', { mod: true, key: '[' }),
              ]
            : []),
          ...(offer.tools.objects ? [row('Move a little', { key: 'ArrowRight' }), row('Move more', { shift: true, key: 'ArrowRight' })] : []),
        ],
      },
    );
  }
  return groups.filter((group) => group.rows.length > 0);
}

/** A key that is a character alone (no ⌘, Ctrl or Alt), which the single-key switch turns off. */
export const isSingleKey = (chord: KeyChord): boolean => !chord.mod && !chord.ctrl && !chord.alt && [...chord.key].length === 1;

/** The groups as the sheet shows them: single keys left out while they are off, and rows with no key left out. */
export function sheetGroups(groups: readonly HelpGroup[], singleKeys: boolean, apple: boolean): SheetGroup[] {
  return groups
    .map((group) => ({
      title: group.name,
      rows: group.rows
        .map((each) => ({ label: each.label, keys: each.keys.filter((chord) => singleKeys || !isSingleKey(chord)).map((chord) => chordLabel(chord, apple)) }))
        .filter((each) => each.keys.length > 0),
    }))
    .filter((group) => group.rows.length > 0);
}

export const useShortcutHelp = create<{ open: boolean }>()(() => ({ open: false }));

export const setShortcutHelp = (open: boolean): void => useShortcutHelp.setState({ open });
export const toggleShortcutHelp = (): void => useShortcutHelp.setState((state) => ({ open: !state.open }));
