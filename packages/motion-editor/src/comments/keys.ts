import type { KeyRegistry, Shortcut } from '../keyboard/registry.ts';
import { shortcuts } from '../keyboard/registry.ts';
import { commentHere, commenting, filmComments, placing, setCommentMode, toggleRangeMark, useComments } from './comments.ts';
import * as words from './words.ts';

export const COMMENT_SHORTCUTS: readonly Shortcut[] = [
  {
    id: 'comments.mode',
    keys: [{ key: 'c' }],
    label: words.TOGGLE_COMMENT_MODE,
    when: () => useComments.getState().available && filmComments.canComment() && useComments.getState().draft === null,
    run: () => setCommentMode(!commenting(), true),
  },
  { id: 'comments.leave', keys: [{ key: 'Escape' }], label: words.LEAVE_COMMENT_MODE, when: placing, run: () => setCommentMode(false) },
  { id: 'comments.mark', keys: [{ key: 'r' }, { key: 'Enter', shift: true }], label: words.MARK_STRETCH, when: placing, run: toggleRangeMark },
  { id: 'comments.here', keys: [{ key: 'Enter' }], label: words.COMMENT_HERE, when: placing, run: commentHere },
];

/** ⌥⌘M (Alt+Ctrl+M elsewhere): comment mode on or off, with single-key shortcuts off too. Told by the key's place, since ⌥ changes the letter. */
export function isCommentChord(event: Pick<KeyboardEvent, 'altKey' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'code' | 'key'>): boolean {
  if (!event.altKey || event.shiftKey || event.metaKey === event.ctrlKey) return false;
  return event.code === 'KeyM' || event.key.toLowerCase() === 'm';
}

/** Adds the comment keys; they are added after playback's, so they win while comment mode is on. */
export function registerCommentShortcuts(registry: KeyRegistry = shortcuts): () => void {
  const stops = COMMENT_SHORTCUTS.map((shortcut) => registry.register(shortcut));
  const chord = (event: KeyboardEvent): void => {
    if (!isCommentChord(event) || event.defaultPrevented) return;
    const mode = COMMENT_SHORTCUTS[0]!;
    if (mode.when?.() === false) return;
    event.preventDefault();
    if (!event.repeat) setCommentMode(!commenting(), true);
  };
  window.addEventListener('keydown', chord, true);
  return () => {
    for (const stop of stops) stop();
    window.removeEventListener('keydown', chord, true);
  };
}
