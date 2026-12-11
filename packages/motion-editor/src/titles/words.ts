export const TITLES = 'Titles';
export const ADD_TITLE = 'Add title';
export const TITLE_NEEDS_SCENE = 'You can add a title once this scene plays.';
export const titleNumber = (number: number): string => `Title ${number}`;
export const deleteTitleNumber = (number: number): string => `Delete title ${number}`;
export const SIZE = 'Size';
export const COLOR = 'Color';
export const BACKGROUND = 'Background';
export const X = 'X';
export const Y = 'Y';

/** What each ink is called; a color the film writes by value is called by its value. */
export const INK_NAMES: Readonly<Record<string, string>> = {
  ground: 'Base color',
  main: 'Main color',
  second: 'Second color',
  accent: 'Accent color',
  '#ffffff': 'White',
  '#000000': 'Black',
};

export const moveTitle = (words: string): string => `${words}, move title`;
export const MOVE_TITLE_HINT = 'Drag or use the arrow keys to move. Click to edit. Press Delete to remove.';
export const MOVE_TITLE_KEYS_HINT = 'Use the arrow keys to move, Enter to edit, and Delete to remove.';
export const TITLE_ADDED = 'Title added';
export const TITLE_DELETED = 'Title deleted';
export const TITLE_CHANGED = 'Title changed';
export const titlePlace = (x: number, y: number): string => `Title at ${x}% across, ${y}% down`;
export const NO_ROOM_FOR_TITLE = 'No room for another title. Delete one first.';
export const TITLE_SCENE_GONE = 'A title’s scene is gone, so the title no longer shows.';
/** The undo history's name for a title change. */
export const TITLE_UNDO = 'Title';

export const titleTimes = (words: string, from: string, to: string): string => `${words}, ${from} to ${to}`;
export const titleStart = (words: string): string => `Start of ${words}`;
export const titleEnd = (words: string): string => `End of ${words}`;
export const STARTS_AT = 'Starts at';
export const ENDS_AT = 'Ends at';
export const MOVE_TO_PLAYHEAD = 'Move to playhead';
export const MOVE_TO_SCENE_BEFORE = 'Move to scene before';
export const MOVE_TO_SCENE_AFTER = 'Move to scene after';
export const spokenSeconds = (seconds: number): string => `${Math.round(seconds * 10) / 10} seconds`;
