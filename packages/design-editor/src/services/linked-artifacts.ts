/**
 * What the link cards on the canvas open, as the host says now: each card's title and kind come from here
 * (lib/link-card.ts). Every card on every page is asked about, so a card shows its title as soon as its page does.
 */

import { create } from 'zustand';
import { NO_LINKED_ARTIFACTS, watchLinkedArtifacts, type LinkedArtifacts } from '@openartifactsai/editor-kit';
import type { LinkedArtifact } from '@openartifactsai/runtime';
import type { Canvas } from '@openartifactsai/design-core';
import { useDocument } from '../state/document.ts';
import { maybeSession } from './session.ts';

export const useLinkedArtifacts = create<{ known: LinkedArtifacts }>(() => ({ known: NO_LINKED_ARTIFACTS }));

/** What the card with this address opens, when the host has said. */
export function useLinkedArtifact(href: string | undefined): LinkedArtifact | undefined {
  return useLinkedArtifacts((state) => (href ? state.known.get(href) : undefined));
}

/** The addresses of the link cards on the canvas. */
function linksOn(canvas: Canvas): string[] {
  return Object.values(canvas.notes).flatMap((note) => (note.kind === 'link' && note.href ? [note.href] : []));
}

/** Follows the canvas's link cards for as long as the page is open. */
export function startLinkedArtifacts(): () => void {
  const watcher = watchLinkedArtifacts({
    lookup: () => {
      const artifact = maybeSession()?.artifact;
      return artifact?.info ? (links) => artifact.info!(links) : null;
    },
    publish: (known) => useLinkedArtifacts.setState({ known }),
  });
  let notes = useDocument.getState().canvas.notes;
  watcher.links(linksOn(useDocument.getState().canvas));
  const off = useDocument.subscribe((state) => {
    if (state.canvas.notes === notes) return;
    notes = state.canvas.notes;
    watcher.links(linksOn(state.canvas));
  });
  const cameBack = (): void => {
    if (document.visibilityState === 'visible') watcher.cameBack();
  };
  document.addEventListener('visibilitychange', cameBack);
  return () => {
    off();
    document.removeEventListener('visibilitychange', cameBack);
  };
}
