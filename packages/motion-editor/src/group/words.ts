/** The words of a group of things picked on the picture together. */

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const SELECTION = 'Selection';
export const MOVE = 'Move';
export const REMOVE = 'Remove';
export const COMMENT_ON_THESE = 'Comment on these elements';
export const NOTHING_SELECTED = 'Nothing selected';
export const UPDATING_SELECTION = 'Updating the selection';
export const CANT_MOVE_THESE = 'These can’t be moved here. Ask the agent to move them.';
export const CANT_DUPLICATE_ONE = 'One of these can’t be duplicated here. Ask the agent to duplicate it.';
export const CANT_HIDE_ONE = 'One of these can’t be hidden here. Ask the agent to hide it.';
export const SAVE_FAILED_UNDONE = 'That change couldn’t be saved, so it was undone.';
export const SELECT_ALL = 'Select all';
export const ALIGN = 'Align';

export const selectedCount = (n: number): string => count(n, 'object selected', 'objects selected');
export const movedCount = (n: number): string => count(n, 'object moved', 'objects moved');
export const resizedCount = (n: number): string => count(n, 'object resized', 'objects resized');
export const duplicatedCount = (n: number): string => count(n, 'object duplicated', 'objects duplicated');
export const hiddenCount = (n: number): string => count(n, 'layer hidden', 'layers hidden');
export const deletedCount = (n: number): string => count(n, 'object deleted', 'objects deleted');
export const hiddenDeleted = (hidden: number, deleted: number): string => `${hidden} hidden, ${deleted} deleted`;
/** The menu's name says "objects" for one as well. */
export const objectActions = (n: number): string => `Actions for ${n} objects`;
