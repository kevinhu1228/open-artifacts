/**
 * Copying words that hold pending suggestions: the clipboard gets the document as it stands until they are decided.
 * Words a suggestion adds are left out, words it crosses out go as plain words, and blocks lose the suggestion they
 * were part of. Only a copy does this; a cut or a drag takes what it holds. With nothing but suggested words selected,
 * nothing is copied.
 */
import { Fragment, type Node as PMNode, Slice } from 'prosemirror-model';
import { Plugin } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { isSuggestionMark } from '../editor/schema.ts';
import { showNotice } from './store.ts';

export const COPY_WORDS = {
  leftOut: 'Some suggested text in what you copied was left out.',
  onlySuggested: 'Nothing was copied: what you selected can\u2019t be copied until the suggestion is accepted.',
};

export interface StandingCopy {
  slice: Slice;
  /** Something a suggestion adds was left out. */
  leftOut: boolean;
  /** Anything other than space is left to copy. */
  held: boolean;
}

const adds = (node: PMNode) => node.marks.some(mark => mark.type.name === 'suggestIns');

function standing(node: PMNode, found: { leftOut: boolean; held: boolean }): PMNode | null {
  if (node.isInline) {
    if (adds(node)) {
      found.leftOut = true;
      return null;
    }
    if (!node.isText || /\S/.test(node.text ?? '')) found.held = true;
    return node.mark(node.marks.filter(mark => !isSuggestionMark(mark)));
  }
  const children: PMNode[] = [];
  node.forEach(child => {
    const kept = standing(child, found);
    if (kept) children.push(kept);
  });
  const content = Fragment.from(children);
  const added = node.attrs.suggestOp === 'ins';
  if (added && node.childCount > 0 && content.size === 0) return null;
  if (!node.type.validContent(content)) {
    found.leftOut = true;
    return null;
  }
  if (node.isLeaf && added) {
    found.leftOut = true;
    return null;
  }
  if (node.isLeaf) found.held = true;
  const attrs = 'suggestId' in node.attrs ? { ...node.attrs, suggestId: null, suggestOp: null } : node.attrs;
  return node.type.create(attrs, content, node.marks.filter(mark => !isSuggestionMark(mark)));
}

/** `slice` as it stands before its pending suggestions are decided. */
export function standingCopy(slice: Slice): StandingCopy {
  const found = { leftOut: false, held: false };
  const children: PMNode[] = [];
  slice.content.forEach(node => {
    const kept = standing(node, found);
    if (kept) children.push(kept);
  });
  const content = Fragment.from(children);
  const open = Slice.maxOpen(content);
  const trimmed = new Slice(content, Math.min(slice.openStart, open.openStart), Math.min(slice.openEnd, open.openEnd));
  return { slice: trimmed, leftOut: found.leftOut, held: found.held };
}

/** Leaves suggested words out of what a copy puts on the clipboard, and says so. */
export function copyStandingPlugin(): Plugin {
  let copying = false;
  return new Plugin({
    props: {
      handleDOMEvents: {
        copy: (view, event) => begin(view, event),
      },
      transformCopied: slice => (copying ? standingCopy(slice).slice : slice),
    },
  });

  function begin(view: EditorView, event: ClipboardEvent): boolean {
    const { selection } = view.state;
    if (selection.empty) return false;
    const copy = standingCopy(selection.content());
    if (!copy.leftOut) return false;
    if (!copy.held) {
      event.preventDefault();
      showNotice(COPY_WORDS.onlySuggested);
      return true;
    }
    copying = true;
    queueMicrotask(() => {
      copying = false;
    });
    showNotice(COPY_WORDS.leftOut);
    return false;
  }
}
