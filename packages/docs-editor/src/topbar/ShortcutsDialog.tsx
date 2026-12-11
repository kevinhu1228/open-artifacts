/** The keyboard shortcuts sheet: ⌘/ (or ?) and the More menu open it. */
import { isApplePlatform } from '@openartifactsai/editor-kit';
import { ShortcutsSheet } from '@openartifactsai/editor-kit/react';
import type { ReactNode } from 'react';
import { setDocs, useDocs } from '../app/store.ts';
import { SHORTCUT_GROUPS, keyLabel } from './shortcuts.ts';

export function ShortcutsDialog(): ReactNode {
  const open = useDocs(state => state.shortcuts);
  const apple = isApplePlatform();
  const groups = SHORTCUT_GROUPS.map(group => ({
    title: group.title,
    rows: group.rows.map(row => ({ ...row, keys: row.typed ? row.keys : row.keys.map(key => keyLabel(key, apple)) })),
  }));
  return <ShortcutsSheet open={open} onOpenChange={next => setDocs({ shortcuts: next })} groups={groups} />;
}

/** ⌘/ shows or hides the sheet. */
export function toggleShortcuts(): boolean {
  setDocs(state => ({ shortcuts: !state.shortcuts }));
  return true;
}
