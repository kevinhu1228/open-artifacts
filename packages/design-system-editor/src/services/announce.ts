/**
 * Telling the person what an edit did. A removal they can undo shows a toast
 * with Undo on a touch screen, where no shortcut is at hand; elsewhere it is
 * only read out to screen readers.
 */

import { announce } from '@openartifactsai/editor-kit';
import { toast } from '@openartifactsai/ui';
import { useFiles } from '../state/files.ts';

const COARSE_POINTER = '(pointer: coarse)';

function touchScreen(): boolean {
  return typeof matchMedia === 'function' && matchMedia(COARSE_POINTER).matches;
}

/** `Added {name}`, read out to screen readers. */
export function announceAdded(name: string): void {
  announce(`Added ${name}`);
}

/** Reports a change the files store can undo; the toast goes once the undo history moves. */
export function announceUndoable(message: string): void {
  if (!touchScreen()) {
    announce(message);
    return;
  }
  toast.close();
  const steps = useFiles.getState().undo;
  let stop = (): void => {};
  const id = toast.add({
    title: message,
    actionProps: {
      children: 'Undo',
      onClick: () => {
        stop();
        toast.close(id);
        useFiles.getState().undoStep();
      },
    },
  });
  stop = useFiles.subscribe((state) => {
    if (state.undo === steps) return;
    stop();
    toast.close(id);
  });
}

/** Reports a removal: `Removed {name}`. One the files store cannot undo (a file moved away) is only read out. */
export function announceRemoved(name: string, undoable = true): void {
  if (undoable) announceUndoable(`Removed ${name}`);
  else announce(`Removed ${name}`);
}

/** Reports files deleted for good (the version history keeps them): by name when one, else how many. */
export function announceDeletedFiles(paths: readonly string[]): void {
  announce(paths.length === 1 ? `Deleted ${paths[0]!.split('/').pop()}` : `Deleted ${paths.length} files`);
}

/** Reports a deletion: `Deleted {name}`. */
export function announceDeleted(name: string): void {
  announceUndoable(`Deleted ${name}`);
}
