/**
 * The rows or columns picked with a table's line handles. The bar's
 * alignment aligns picked columns, the bold and italic keys mark only their
 * cells, and Delete deletes them.
 */

import { create } from 'zustand';
import type { ElementId, TableAxis } from '@openartifactsai/whiteboard-core';

/** Picked lines of one table, keys in table order. */
export interface PickedTableLines {
  id: ElementId;
  axis: TableAxis;
  keys: readonly string[];
  /** Where the next Shift-click range starts. */
  anchor: string;
}

interface TableLinesState {
  picked: PickedTableLines | null;
  pick(picked: PickedTableLines | null): void;
}

/** The picked lines store. */
export const useTableLines = create<TableLinesState>()((set) => ({
  picked: null,
  pick(picked) {
    set({ picked });
  },
}));

/** The lines picked in table `id`, if any. */
export function pickedTableLines(id?: ElementId): PickedTableLines | null {
  const { picked } = useTableLines.getState();
  return picked !== null && (id === undefined || picked.id === id) ? picked : null;
}

/** Lets go of the picked lines (of table `id` only, when given). */
export function clearPickedTableLines(id?: ElementId): void {
  if (pickedTableLines(id) !== null) useTableLines.getState().pick(null);
}
